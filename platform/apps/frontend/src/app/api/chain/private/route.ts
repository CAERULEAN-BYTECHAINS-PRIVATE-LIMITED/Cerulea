import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import net from 'net';
import path from 'path';
import { spawn } from 'child_process';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';
import { generateChainDeploymentBundle } from '@/lib/pallet-generator';
import { runCeruleaBridge, toBridgePosixPath } from '@/lib/chain-bridge';
import { validateBlueprintDocument } from '@/lib/blueprint-schema';
import { studioToChainBlueprint } from '@/lib/studio-to-chain-blueprint';

export const dynamic = 'force-dynamic';

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });
}

async function findAvailablePort(startPort: number, maxTries = 50): Promise<number> {
  for (let i = 0; i < maxTries; i++) {
    const candidate = startPort + i;
    if (await isPortFree(candidate)) return candidate;
  }
  return startPort;
}

async function checkRpcHealth(rpcUrl: string): Promise<{ online: boolean; chain?: string; peers?: number }> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'system_health', params: [] }),
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return { online: false };
    const data = await res.json();
    if (data?.result) {
      return { online: true, peers: data.result.peers ?? 0 };
    }
    return { online: false };
  } catch {
    return { online: false };
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id || !session?.accessToken) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const resolvedProjectId = typeof body?.projectId === 'string' && body.projectId ? body.projectId : null;
    if (!resolvedProjectId) {
      return NextResponse.json(
        { ok: false, error: 'projectId is required to provision a private chain.' },
        { status: 400 }
      );
    }

    const authHeaders = {
      Authorization: `Bearer ${session.accessToken}`,
      'x-cerulea-device': session.deviceId || 'web-browser',
    };

    const projectRes = await proxyToCeruleaApis<{ ok?: boolean; project?: any }>(
      `/api/projects/${encodeURIComponent(resolvedProjectId)}`,
      { method: 'GET', headers: authHeaders }
    );
    if (!projectRes.proxied) {
      return NextResponse.json(
        { ok: false, error: projectRes.error || 'Cerulea APIs unreachable' },
        { status: projectRes.status }
      );
    }

    let row = projectRes.ok ? projectRes.data?.project : null;
    if (!row && body?.projectName) {
      const candidateSlug = String(body.projectName).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
      if (candidateSlug) {
        const listRes = await proxyToCeruleaApis<{ ok?: boolean; projects?: any[] }>(
          '/api/projects',
          { method: 'GET', headers: authHeaders }
        );
        if (listRes.ok && Array.isArray(listRes.data?.projects)) {
          row = listRes.data.projects.find((p) => p?.slug === candidateSlug) ?? null;
        }
      }
    }

    if (!row) {
      return NextResponse.json({ ok: false, error: 'Project not found.' }, { status: 404 });
    }
    if (typeof row.blueprintHash !== 'string' || !/^[0-9a-f]{64}$/i.test(row.blueprintHash)) {
      return NextResponse.json({ ok: false, error: 'The saved Blueprint content address is missing.' }, { status: 422 });
    }
    const activeProjectId = String(row.id);
    const savedBuildState = typeof row.buildStateJson === 'string'
      ? JSON.parse(row.buildStateJson)
      : row.buildStateJson && typeof row.buildStateJson === 'object' ? row.buildStateJson : {};
    const selectedTarget = typeof savedBuildState.substrate === 'string'
      ? savedBuildState.substrate
      : savedBuildState.substrate?.target;
    const substrate = selectedTarget ?? 'native';
    if (!['native', 'wasm', 'evm'].includes(substrate)) {
      return NextResponse.json({ ok: false, error: 'Saved substrate selection must be native, wasm, or evm.' }, { status: 422 });
    }

    let existingBlueprint: Record<string, any> = {};
    try {
      existingBlueprint =
        typeof row.blueprintJson === 'string'
          ? JSON.parse(row.blueprintJson)
          : row.blueprintJson && typeof row.blueprintJson === 'object'
            ? row.blueprintJson
            : {};
    } catch {}
    const blueprintFaults = validateBlueprintDocument(existingBlueprint);
    if (blueprintFaults.length > 0) {
      return NextResponse.json({ ok: false, error: 'Saved Blueprint has validation faults.', faults: blueprintFaults }, { status: 422 });
    }

    const projectName = String(row.name || body?.projectName || 'Cerulea Private Chain');
    const selectedModules = Array.isArray(existingBlueprint.modules) ? existingBlueprint.modules : [];
    const chainConfig = body?.chainConfig && typeof body.chainConfig === 'object' ? body.chainConfig : {
      blockIntervalMs: 6000,
      historyRetentionBlocks: 256,
      initialValidators: 4,
      region: 'us-east-1',
    };
    if (chainConfig.chainSpec === 'private' && !process.env.CERULEA_CONTROL_PLANE_KEY) {
      return NextResponse.json({ ok: false, error: 'CERULEA_CONTROL_PLANE_KEY is required for a private chain specification.' }, { status: 400 });
    }

    const privateTrustProfile = {
      mode: 'private-chain',
      admission: 'governance',
      weights: {
        roleWeight: 35,
        credentialAttestation: 25,
        operationalPerformance: 25,
        custodyProof: 15,
      },
    };

    const generated = generateChainDeploymentBundle({
      projectName,
      slug: (row as any).slug || undefined,
      selectedModules,
      blueprint: existingBlueprint,
      substrate,
    });

    const dataDir = path.join(process.cwd(), '.data', 'private-chains', generated.projectSlug);
    await fs.mkdir(dataDir, { recursive: true });

    for (const file of generated.files) {
      const target = path.join(dataDir, file.path);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content, 'utf8');
    }

    const rpcPort = Number(
      body?.rpcPort || existingBlueprint?.rpcPort || (await findAvailablePort(9955))
    );
    const p2pPort = Number(
      body?.p2pPort || existingBlueprint?.p2pPort || (await findAvailablePort(30345))
    );
    const prometheusPort = Number(
      body?.prometheusPort || existingBlueprint?.prometheusPort || (await findAvailablePort(9625))
    );
    const rpcUrl = `http://127.0.0.1:${rpcPort}`;
    const repoRoot = path.resolve(process.cwd(), '..', '..', '..');
    const posixRoot = toBridgePosixPath(repoRoot);
    const posixDataDir = toBridgePosixPath(dataDir);

    await fs.writeFile(
      path.join(dataDir, 'blueprint.json'),
      JSON.stringify(existingBlueprint, null, 2),
      'utf8'
    );
    await fs.writeFile(
      path.join(dataDir, 'chain-config.json'),
      JSON.stringify(
        {
          projectId: resolvedProjectId,
          projectSlug: generated.projectSlug,
          projectName,
          rpcPort,
          p2pPort,
          rpcUrl,
          chainConfig,
          corePallets: generated.corePallets.map((p) => p.crateName),
          optionalPallets: generated.optionalPallets.map((p) => p.crateName),
          excludedPallets: generated.excludedPallets,
        },
        null,
        2
      ).replace(resolvedProjectId, activeProjectId),
      'utf8'
    );

    const usePrivateSpec = chainConfig?.chainSpec === 'private';
    const chainFlag = usePrivateSpec ? '--chain=private' : '--dev';
    const keyGuard = usePrivateSpec
      ? ': "${CERULEA_CONTROL_PLANE_KEY:?Set CERULEA_CONTROL_PLANE_KEY before starting this private chain}"'
      : '';
    const validatorCount = Math.max(1, Math.min(16, Number(chainConfig?.initialValidators || 1)));
    const wellKnownKeys = ['--alice', '--bob', '--charlie', '--dave', '--eve', '--ferdie'];

    const startSh = `#!/usr/bin/env bash
set -euo pipefail
NODE_BIN="${posixRoot}/target/release/cerulea-node"
if [ ! -x "$NODE_BIN" ]; then
  NODE_BIN="${posixRoot}/target/debug/cerulea-node"
fi
${keyGuard}
exec "$NODE_BIN" \\
  ${chainFlag} ${usePrivateSpec ? '' : '--alice'} \\
  --enable-cerulea-extensions \\
  --base-path="${posixDataDir}/node-data" \\
  --name="${generated.projectSlug}" \\
  --validator \\
  --listen-addr=/ip4/127.0.0.1/tcp/${p2pPort} \\
  --no-mdns \\
  --rpc-port=${rpcPort} \\
  --prometheus-port=${prometheusPort} \\
  --rpc-cors=all \\
  --rpc-methods=unsafe
`;
    await fs.writeFile(path.join(dataDir, 'start-private-chain.sh'), startSh, { mode: 0o755 });

    for (let i = 0; i < validatorCount; i++) {
      const keyFlag = usePrivateSpec ? '' : (wellKnownKeys[i] || '');
      const vScript = `#!/usr/bin/env bash
set -euo pipefail
NODE_BIN="${posixRoot}/target/release/cerulea-node"
[ -x "$NODE_BIN" ] || NODE_BIN="${posixRoot}/target/debug/cerulea-node"
${keyGuard}
exec "$NODE_BIN" ${usePrivateSpec ? '--chain=private' : '--chain=local'} ${keyFlag} --enable-cerulea-extensions --base-path="${posixDataDir}/validator-${i + 1}" --name="${generated.projectSlug}-val-${i + 1}" --validator --listen-addr=/ip4/127.0.0.1/tcp/${p2pPort + i} --rpc-port=${rpcPort + i} --prometheus-port=${prometheusPort + i} --rpc-cors=all --rpc-methods=unsafe
`;
      await fs.writeFile(path.join(dataDir, `start-validator-${i + 1}.sh`), vScript, { mode: 0o755 });
    }

    const startPs1 = `${usePrivateSpec ? '$env:WSLENV = (($env:WSLENV, "CERULEA_CONTROL_PLANE_KEY/u") | Where-Object { $_ }) -join ":"' : ''}
$script = "${posixDataDir}/start-private-chain.sh"
wsl -e bash -lc "chmod +x '$script' && '$script'"
`;
    await fs.writeFile(path.join(dataDir, 'start-private-chain.ps1'), startPs1, 'utf8');

    let health = await checkRpcHealth(rpcUrl);
    let nodeStarted = false;

    if (!health.online && body?.startNode !== false) {
      const logPath = `${posixDataDir}/node.log`;
      const launchCmd = `chmod +x '${posixDataDir}/start-private-chain.sh' && exec '${posixDataDir}/start-private-chain.sh' > '${logPath}' 2>&1`;
      try {
        const nodeEnv = { ...process.env };
        if (process.platform === 'win32' && usePrivateSpec) {
          const entries = (nodeEnv.WSLENV || '').split(':').filter(Boolean);
          if (!entries.some((entry) => entry.split('/')[0] === 'CERULEA_CONTROL_PLANE_KEY')) {
            entries.push('CERULEA_CONTROL_PLANE_KEY/u');
          }
          nodeEnv.WSLENV = entries.join(':');
        }
        const child =
          process.platform === 'win32'
            ? spawn('wsl', ['-e', 'bash', '-lc', launchCmd], { detached: true, stdio: 'ignore', windowsHide: true, env: nodeEnv })
            : spawn('bash', ['-lc', launchCmd], { detached: true, stdio: 'ignore', env: nodeEnv });
        child.unref();

        for (let i = 0; i < 12; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          health = await checkRpcHealth(rpcUrl);
          if (health.online) {
            nodeStarted = true;
            break;
          }
        }
      } catch {
        // Node binary may not be runnable in sandboxed environments; artifacts are still generated.
      }
    }

    let deploymentId: string | null = null;
    let txHash: string | null = null;
    let installError: string | null = null;

    if (health.online && Array.isArray(existingBlueprint.collections) && existingBlueprint.collections.length > 0) {
      try {
        const chainBlueprint = studioToChainBlueprint(existingBlueprint, {
          name: String(row.name || row.slug || activeProjectId),
          summary: String(row.description || row.name || row.slug || activeProjectId),
          owner: String(row.ownerId || session.user.id),
          revision: Number(row.blueprintVersion || 1),
        });
        const chainBlueprintFile = path.join(dataDir, 'blueprint.chain.json');
        await fs.writeFile(chainBlueprintFile, JSON.stringify(chainBlueprint), 'utf8');
        const bpInput = toBridgePosixPath(chainBlueprintFile);
        const { parsed } = await runCeruleaBridge([
          'install-blueprint',
          '--rpc',
          rpcUrl,
          '--input',
          bpInput,
          '--substrate',
          substrate,
        ]);
        if (parsed?.deploymentId) {
          deploymentId = String(parsed.deploymentId);
          txHash = parsed.txHash ? String(parsed.txHash) : null;
        }
      } catch (e: any) {
        installError = e?.message || String(e);
      }
    }

    const saved = await proxyToCeruleaApis(
      `/api/projects/${encodeURIComponent(activeProjectId)}/build-state`,
      {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          expectedVersion: Number(row.blueprintVersion || 1),
          chainDeployment: {
            status: deploymentId ? 'active' : 'draft',
            substrate,
            mode: 'private-chain',
            chainSlug: generated.projectSlug,
            chainDir: dataDir,
            rpcUrl,
            rpcPort,
            p2pPort,
            chainConfig,
            privateTrustProfile,
            deploymentId,
            txHash,
            sourceBlueprintHash: row.blueprintHash,
            sourceBlueprintVersion: row.blueprintVersion,
            corePallets: generated.corePallets.map((p) => p.crateName),
            optionalPallets: generated.optionalPallets.map((p) => p.crateName),
          },
        }),
      }
    );
    if (!saved.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Private-chain artifacts were generated, but the project version changed before the chain reference could be saved.',
          chainDir: dataDir,
          deploymentId,
          txHash,
        },
        { status: saved.status === 409 ? 409 : 502 }
      );
    }

    if (installError) {
      return NextResponse.json({
        ok: false,
        error: installError,
        chainDir: dataDir,
        rpcUrl,
        nodeOnline: health.online,
        deploymentId: null,
      }, { status: 422 });
    }

    return NextResponse.json({
      ok: true,
      mode: 'private-chain',
      projectId: activeProjectId,
      projectSlug: (row as any).slug || generated.projectSlug,
      chainSlug: generated.projectSlug,
      chainDir: dataDir,
      rpcUrl,
      rpcPort,
      p2pPort,
      nodeOnline: health.online,
      nodeStarted,
      peers: health.peers ?? 0,
      deploymentId,
      txHash,
      installError,
      corePallets: generated.corePallets,
      optionalPallets: generated.optionalPallets,
      excludedPallets: generated.excludedPallets,
      filesCount: generated.files.length + validatorCount + 3,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
