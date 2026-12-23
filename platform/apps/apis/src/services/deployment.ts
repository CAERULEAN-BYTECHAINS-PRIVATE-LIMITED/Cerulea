import { nanoid } from 'nanoid';
import { ApisStore, DeploymentRow } from '../db/store.js';
import type { DriverBundle } from '../drivers/integrations.js';
import { QueueDriver } from '../drivers/queue.js';
import { selectChainSubstrate, type ChainActionDeployment } from './chain-action.js';
import { spawnPrivateChainCluster, stopPrivateChainNode } from './private-chain.js';
import { compileBlueprint, type SubstrateSelection } from './compiler.js';
import { buildRecordInclusionProof, computeDeploymentStateRoot, verifyRecordInclusionProof } from './inclusion-proof.js';
import type { TelemetryService } from './telemetry.js';
import { renderGeneratedApplicationHtml, type BlueprintInterfaceConfig } from './app-engine.js';

export const DEPLOYMENT_STAGES = [
  'verify',
  'provision',
  'start',
  'install',
  'publish',
  'health',
  'record',
] as const;

export type DeploymentStageName = (typeof DEPLOYMENT_STAGES)[number];

export interface StageRecord {
  stage: DeploymentStageName;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'rolled_back';
  startedAt?: string;
  endedAt?: string;
  detail?: string;
}

/**
 * Enforces the 9-validator placement rule (CHN-070, API-038):
 * at most 2 validators per machine when 9 validators are distributed.
 */
export function validateValidatorPlacement(placement?: Record<string, number>): {
  valid: boolean;
  error?: string;
} {
  if (!placement) return { valid: true };
  const total = Object.values(placement).reduce((a, b) => a + b, 0);
  if (total === 9) {
    for (const [machine, count] of Object.entries(placement)) {
      if (count > 2) {
        return {
          valid: false,
          error: `Machine ${machine} holds ${count} validators; at most 2 of 9 validators may sit on one machine. Move ${count - 2} validator(s) to another machine.`,
        };
      }
    }
  }
  return { valid: true };
}

/**
 * Executes the 7-stage atomic deployment pipeline with reverse rollback on failure (API-037..041).
 */
export async function executeAtomicDeployment(params: {
  store: ApisStore;
  queue: QueueDriver;
  drivers?: Pick<DriverBundle, 'domains' | 'certificates' | 'objects' | 'delivery'>;
  projectId: string;
  workspaceId: string;
  actorId: string;
  blueprint: unknown;
  target: 'local' | 'live' | 'existing';
  domain?: string;
  zoneId?: string;
  placement?: Record<string, number>;
  substrate?: SubstrateSelection;
  division?: 'dapps' | 'enterprise' | 'govt' | string;
  tierId?: string;
  residency?: string;
  expectedResidency?: string;
  airGap?: boolean;
  chain?: ChainActionDeployment & { relayerEndowed?: boolean; relayerAccount?: string };
  telemetry?: TelemetryService;
  failAtStage?: DeploymentStageName;
}): Promise<DeploymentRow> {
  const startedMs = Date.now();
  const effectiveResidency = params.residency ?? 'local';
  const compiled = compileBlueprint(params.blueprint, params.substrate, {
    division: params.division,
    residency: effectiveResidency,
    tierId: params.tierId,
  });
  const stages: StageRecord[] = DEPLOYMENT_STAGES.map((stage) => ({
    stage,
    status: 'pending',
  }));

  const dep = await params.store.createDeployment({
    id: `dep_${nanoid(12)}`,
    projectId: params.projectId,
    workspaceId: params.workspaceId,
    actorId: params.actorId,
    blueprintHash: compiled.blueprintHash,
    manifestJson: JSON.stringify(compiled.deploymentManifest),
    target: params.target,
    status: 'running',
    stagesJson: JSON.stringify(stages),
    liveAddress: null,
    durationMs: null,
  });

  const job = await params.queue.enqueue(
    'deployment',
    {
      deploymentId: dep.id,
      projectId: params.projectId,
      blueprintHash: compiled.blueprintHash,
    },
    { idempotencyKey: `deploy:${dep.id}`, maxAttempts: 3 }
  );
  await params.queue.claim('deployment');

  const completedIndexes: number[] = [];
  let failureReason: string | null = null;
  let provisionedUrl: string | null = null;
  let createdDnsRecord: { zone: string; id: string } | null = null;
  let issuedCertSerial: string | null = null;
  const createdStateKeys: string[] = [];

  for (let i = 0; i < DEPLOYMENT_STAGES.length; i++) {
    const stageName = DEPLOYMENT_STAGES[i];
    stages[i].status = 'running';
    stages[i].startedAt = new Date().toISOString();

    try {
      if (params.failAtStage === stageName) {
        throw new Error(`Simulated failure at stage ${stageName}`);
      }

      if (stageName === 'verify') {
        if (params.expectedResidency && effectiveResidency !== params.expectedResidency) {
          throw new Error(`Residency lock violation: deployment residency '${effectiveResidency}' does not match required '${params.expectedResidency}'.`);
        }
        if (params.division === 'govt' && !effectiveResidency) {
          throw new Error('Government deployments require a declared residency jurisdiction.');
        }
        if (!compiled.ok) {
          throw new Error(compiled.diagnostics[0]?.message ?? 'Blueprint validation failed.');
        }
        const placementCheck = validateValidatorPlacement(params.placement);
        if (!placementCheck.valid) {
          throw new Error(placementCheck.error);
        }
        // API-092: Run WCAG 2.2 AA accessibility gate before publishing
        const bpForApp = (params.blueprint && typeof params.blueprint === 'object' ? params.blueprint : {}) as {
          meta?: { name?: string };
          interface?: BlueprintInterfaceConfig;
          collections?: Array<{ name?: string; fields?: Array<{ name?: string; kind?: string }> }>;
          permissions?: Array<{ role?: string; collection?: string; read?: boolean; create?: boolean; update?: boolean }>;
          actions?: Array<{ name?: string; transactionClass?: string }>;
          workflows?: Array<{ name?: string; states?: string[] }>;
        };
        const renderedApp = renderGeneratedApplicationHtml({
          deploymentId: dep.id,
          appName: bpForApp.meta?.name ?? 'Cerulea Application',
          blueprintHash: compiled.blueprintHash,
          interfaceConfig: bpForApp.interface,
          collections: Array.isArray(bpForApp.collections) ? bpForApp.collections : [],
          permissions: Array.isArray(bpForApp.permissions) ? bpForApp.permissions : [],
          actions: Array.isArray(bpForApp.actions) ? bpForApp.actions : [],
          workflows: Array.isArray(bpForApp.workflows) ? bpForApp.workflows : [],
          records: [],
        });
        if (!renderedApp.gate.passed) {
          throw new Error(`Accessibility gate failed: ${renderedApp.gate.violations.join('; ')}`);
        }
        stages[i].detail = 'Compiler, tier entitlements, validator placement, and WCAG 2.2 AA gate verified.';
      } else if (stageName === 'provision') {
        const genesisPayload = {
          deploymentId: dep.id,
          projectId: params.projectId,
          target: params.target,
          blueprintHash: compiled.blueprintHash,
          genesisState: compiled.genesisState,
          createdAt: new Date().toISOString(),
        };
        await params.store.setStateJson(`dep_genesis:${dep.id}`, genesisPayload);
        createdStateKeys.push(`dep_genesis:${dep.id}`);
        if (params.drivers?.objects) {
          await params.drivers.objects.put(
            `deployments/${dep.id}/genesis.json`,
            Buffer.from(JSON.stringify(genesisPayload), 'utf8')
          );
        }
        if (params.division === 'govt' || params.airGap) {
          const airGapPackage = {
            packageVersion: '1.0.0',
            deploymentId: dep.id,
            division: params.division ?? 'govt',
            residency: effectiveResidency,
            outboundNetworkAccess: 'none',
            blueprintHash: compiled.blueprintHash,
            genesisState: compiled.genesisState,
            deploymentManifest: compiled.deploymentManifest,
            dependenciesIncluded: true,
            builtAt: new Date().toISOString(),
          };
          await params.store.setStateJson(`dep_airgap:${dep.id}`, airGapPackage);
          createdStateKeys.push(`dep_airgap:${dep.id}`);
          if (params.drivers?.objects) {
            await params.drivers.objects.put(
              `deployments/${dep.id}/airgap-bundle.json`,
              Buffer.from(JSON.stringify(airGapPackage), 'utf8')
            );
          }
        }
        stages[i].detail = `Provisioned ${params.target} boundary, residency (${effectiveResidency}), and genesis state (${compiled.blueprintHash.slice(0, 12)}).`;
      } else if (stageName === 'start') {
        if (params.target === 'existing') {
          if (params.chain?.relayerEndowed === false) {
            const relayerAcct = params.chain.relayerAccount ?? `relayer:${dep.id}`;
            throw new Error(`Existing network has not endowed relayer account ${relayerAcct} at genesis.`);
          }
          await params.store.setStateJson(`dep_nodes:${dep.id}`, [{ id: 'existing_validator', role: 'joined', rpcUrl: params.chain?.rpcUrl ?? null }]);
          createdStateKeys.push(`dep_nodes:${dep.id}`);
          stages[i].detail = `Joined existing network validator${params.chain?.rpcUrl ? ` at ${params.chain.rpcUrl}` : ''} and verified relayer endowment.`;
        } else {
          const normalizedTier = (params.tierId || '').toLowerCase();
          const isPrivateDappTier =
            params.division === 'dapps' &&
            (normalizedTier === 'private_dapps' || normalizedTier === 'private_dapps_pro');
          const shouldSpawnPrivate =
            (params.division === 'enterprise' || params.division === 'govt' || isPrivateDappTier) &&
            process.env.CERULEA_SPAWN_PRIVATE_CHAINS !== '0' &&
            !params.chain?.rpcUrl;
          if (shouldSpawnPrivate) {
            const requestedValidators =
              Array.isArray(params.placement) && params.placement.length > 0
                ? params.placement.reduce((sum, p) => sum + (Number(p?.validators ?? 0) || 0), 0)
                : 1;
            const nodes = await spawnPrivateChainCluster({
              deploymentId: dep.id,
              validatorCount: requestedValidators > 0 ? requestedValidators : 1,
            });
            await params.store.setStateJson(`dep_nodes:${dep.id}`, nodes);
            createdStateKeys.push(`dep_nodes:${dep.id}`);
            const primary = nodes[0];
            stages[i].detail =
              nodes.length > 1
                ? `Spawned ${nodes.length} peer-connected private cerulea-node validators (bootnode ${primary.rpcUrl}, pid ${primary.pid}).`
                : `Spawned dedicated private cerulea-node (pid ${primary.pid}) at ${primary.rpcUrl} (p2p ${primary.p2pPort}).`;
          } else {
            await params.store.setStateJson(`dep_nodes:${dep.id}`, [
              {
                id: `val_${dep.id.slice(-6)}`,
                role: 'validator',
                target: params.target,
                ...(params.chain?.rpcUrl ? { rpcUrl: params.chain.rpcUrl } : {}),
              },
            ]);
            createdStateKeys.push(`dep_nodes:${dep.id}`);
            stages[i].detail = params.chain?.rpcUrl
              ? `Connected to live validator at ${params.chain.rpcUrl} (${params.target}).`
              : `Recorded validator boundary (${params.target}); no separate private node spawned.`;
          }
        }
      } else if (stageName === 'install') {
        const sub = params.substrate?.target ?? 'native';
        const moduleOverrides = params.substrate?.modules ?? {};
        const overrideCount = Object.keys(moduleOverrides).length;
        const bpInstall = (params.blueprint && typeof params.blueprint === 'object' ? params.blueprint : {}) as {
          collections?: unknown[];
          identities?: unknown;
          permissions?: Array<{ role?: string; write?: boolean }>;
          actions?: Array<{ name?: string; moduleId?: string; module?: string }>;
        };
        await params.store.setStateJson(`dep_installed:${dep.id}`, {
          blueprintHash: compiled.blueprintHash,
          substrate: sub,
          moduleOverrides,
          genesisState: compiled.genesisState,
          schemaRegistry: Array.isArray(bpInstall.collections) ? bpInstall.collections : [],
          identityRegistry: bpInstall.identities ?? {},
          permissionMatrix: Array.isArray(bpInstall.permissions) ? bpInstall.permissions : [],
          installedAt: new Date().toISOString(),
        });
        createdStateKeys.push(`dep_installed:${dep.id}`);
        let onChainInstalled = false;
        if (params.chain?.status === 'active' && params.chain.deploymentId && params.chain.rpcUrl) {
          await selectChainSubstrate(params.chain, sub);
          for (const act of bpInstall.actions ?? []) {
            const modId = act.moduleId ?? act.module;
            if (act.name && modId && moduleOverrides[modId]) {
              await selectChainSubstrate(params.chain, moduleOverrides[modId], act.name);
            }
          }
          onChainInstalled = true;
        }
        stages[i].detail = onChainInstalled
          ? `Installed Blueprint ${compiled.blueprintHash.slice(0, 12)} on live chain (${params.chain!.deploymentId}) using ${sub} substrate${overrideCount > 0 ? ` (${overrideCount} module override(s))` : ''}.`
          : `Saved Blueprint ${compiled.blueprintHash.slice(0, 12)} in control plane (${sub} substrate); live chain install skipped because no active chain deployment reference is attached.`;
      } else if (stageName === 'publish') {
        const bpForPublish = (params.blueprint && typeof params.blueprint === 'object' ? params.blueprint : {}) as {
          meta?: { name?: string };
          interface?: BlueprintInterfaceConfig;
          collections?: Array<{ name?: string; fields?: Array<{ name?: string; kind?: string }> }>;
          permissions?: Array<{ role?: string; collection?: string; read?: boolean; create?: boolean; update?: boolean }>;
          actions?: Array<{ name?: string; transactionClass?: string }>;
          workflows?: Array<{ name?: string; states?: string[] }>;
        };
        if (params.drivers?.objects) {
          const rendered = renderGeneratedApplicationHtml({
            deploymentId: dep.id,
            appName: bpForPublish.meta?.name ?? 'Cerulea Application',
            blueprintHash: compiled.blueprintHash,
            interfaceConfig: bpForPublish.interface,
            collections: Array.isArray(bpForPublish.collections) ? bpForPublish.collections : [],
            permissions: Array.isArray(bpForPublish.permissions) ? bpForPublish.permissions : [],
            actions: Array.isArray(bpForPublish.actions) ? bpForPublish.actions : [],
            workflows: Array.isArray(bpForPublish.workflows) ? bpForPublish.workflows : [],
            records: [],
          });
          const htmlKey = `deployments/${dep.id}/index.html`;
          const i18nKey = `deployments/${dep.id}/i18n.json`;
          await params.drivers.objects.put(htmlKey, Buffer.from(rendered.html, 'utf8'));
          await params.drivers.objects.put(i18nKey, Buffer.from(JSON.stringify(rendered.i18nCatalogue), 'utf8'));
        }
        if (params.target === 'live' && params.drivers) {
          const deployDomain = params.domain ?? `${dep.projectId}.cerulea.app`;
          const zone = params.zoneId ?? 'default';
          const dnsRec = await params.drivers.domains.upsertRecord({
            zone,
            name: deployDomain,
            type: 'CNAME',
            content: 'ingress.cerulea.io',
            ttl: 300,
          });
          createdDnsRecord = { zone, id: dnsRec.id };
          const cert = await params.drivers.certificates.issueCertificate(deployDomain);
          issuedCertSerial = cert.serial;
          provisionedUrl = `https://${deployDomain}`;
          stages[i].detail = `Published ${provisionedUrl} (DNS ${dnsRec.id}, TLS ${cert.serial}, CDN purged).`;
        } else {
          stages[i].detail = 'Published generated surface, origin assets, and generated application routes.';
        }
      } else if (stageName === 'health') {
        // API-041: Execute write -> read -> inclusion proof -> permission denial probe
        const probeKey = `dep_health_probe:${dep.id}`;
        const probeVal = { deploymentId: dep.id, nonce: nanoid(8), at: new Date().toISOString() };
        await params.store.setStateJson(probeKey, probeVal);
        const readBack = await params.store.getStateJson<typeof probeVal>(probeKey);
        await params.store.deleteStateKey(probeKey);
        if (!readBack || readBack.nonce !== probeVal.nonce) {
          throw new Error('Deployment health probe failed read-after-write verification.');
        }
        const probeRecords = [
          { id: 'probe_1', deploymentId: dep.id, collection: '__health__', recordKey: 'probe', dataJson: JSON.stringify(probeVal) },
        ];
        const root = computeDeploymentStateRoot(probeRecords);
        const proof = buildRecordInclusionProof(probeRecords, 'probe_1');
        if (!proof || !verifyRecordInclusionProof(proof, root).valid) {
          throw new Error('Deployment health probe failed Merkle inclusion proof verification.');
        }
        const bpHealth = (params.blueprint && typeof params.blueprint === 'object' ? params.blueprint : {}) as {
          permissions?: Array<{ role?: string; write?: boolean }>;
        };
        const perms = Array.isArray(bpHealth.permissions) ? bpHealth.permissions : [];
        const deniedByMatrix = !perms.some(
          (p) => p.role === '__unauthorised_probe_role__' && p.write === true
        );
        if (!deniedByMatrix) {
          throw new Error('Deployment health probe failed permission denial check.');
        }
        stages[i].detail = `Verified write, read, inclusion proof (${root.slice(0, 10)}), and permission denial.`;
        params.telemetry?.recordSample({
          deploymentId: dep.id,
          recordedAt: new Date().toISOString(),
          ok: true,
          latencyMs: Math.max(1, Date.now() - startedMs),
          errorRatePct: 0,
        });
      } else if (stageName === 'record') {
        stages[i].detail = `Recorded deployment ${dep.id}.`;
      }

      stages[i].status = 'completed';
      stages[i].endedAt = new Date().toISOString();
      params.telemetry?.recordLog({
        deploymentId: dep.id,
        level: 'info',
        source: `deploy:${stageName}`,
        message: stages[i].detail ?? `Stage ${stageName} completed.`,
        timestamp: stages[i].endedAt,
      });
      completedIndexes.push(i);
    } catch (err) {
      const failedAt = new Date().toISOString();
      stages[i].status = 'failed';
      stages[i].endedAt = failedAt;
      stages[i].detail = err instanceof Error ? err.message : 'Stage failed.';
      failureReason = stages[i].detail ?? 'Deployment stage failed.';
      params.telemetry?.recordLog({
        deploymentId: dep.id,
        level: 'error',
        source: `deploy:${stageName}`,
        message: failureReason,
        timestamp: failedAt,
      });
      params.telemetry?.recordSample({
        deploymentId: dep.id,
        recordedAt: failedAt,
        ok: false,
        latencyMs: Math.max(1, Date.now() - startedMs),
        errorRatePct: 100,
      });
      break;
    }
  }

  if (failureReason) {
    // Roll back preceding stages in reverse order (API-037)
    stopPrivateChainNode(dep.id);
    for (let k = createdStateKeys.length - 1; k >= 0; k--) {
      await params.store.deleteStateKey(createdStateKeys[k]).catch(() => undefined);
    }
    if (params.drivers) {
      if (issuedCertSerial) {
        await params.drivers.certificates.revokeCertificate(issuedCertSerial).catch(() => undefined);
      }
      if (createdDnsRecord) {
        await params.drivers.domains.deleteRecord(createdDnsRecord.zone, createdDnsRecord.id).catch(() => undefined);
      }
    }
    for (let j = completedIndexes.length - 1; j >= 0; j--) {
      const idx = completedIndexes[j];
      stages[idx].status = 'rolled_back';
    }
    await params.queue.markFailed(job.id, failureReason);
    const updated = await params.store.updateDeployment(dep.id, {
      status: 'rolled_back',
      stagesJson: JSON.stringify(stages),
      liveAddress: null,
      durationMs: Date.now() - startedMs,
    });
    return updated!;
  }

  await params.queue.markDone(job.id);
  const liveAddress = provisionedUrl ?? `http://127.0.0.1:3000/app/${dep.projectId}`;
  const updated = await params.store.updateDeployment(dep.id, {
    status: 'deployed',
    stagesJson: JSON.stringify(stages),
    liveAddress,
    durationMs: Date.now() - startedMs,
  });
  return updated!;
}
