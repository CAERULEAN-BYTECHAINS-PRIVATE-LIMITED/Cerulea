'use client';

import React, { useEffect, useState } from 'react';
import { ErrorBanner, StatusBadge, statusTone } from './SharedStates';
import { fetchJson } from './api';

interface DeploymentStage {
  stage?: string;
  name?: string;
  status?: string;
  detail?: string;
}

interface DeploymentResult {
  id?: string;
  status?: string;
  blueprintHash?: string;
  stages?: DeploymentStage[];
}

interface ChainInstallResult {
  ok?: boolean;
  deploymentId?: string;
  txHash?: string;
  error?: string;
  path?: string;
}

function extractPrivateRpcUrl(stages?: DeploymentStage[]): string | undefined {
  if (!Array.isArray(stages)) return undefined;
  for (const st of stages) {
    if (st.stage === 'start' && typeof st.detail === 'string') {
      const match = st.detail.match(/http:\/\/127\.0\.0\.1:\d{2,5}/);
      if (match) return match[0];
    }
  }
  return undefined;
}

export function Step6BVerifyDeployScreen({
  projectId,
  projectName,
  division,
  portMode,
  onBeforeDeploy,
  onOpenManifest,
  onPrev,
}: {
  projectId?: string;
  projectName?: string;
  division?: string;
  portMode?: 'connect' | 'full_port';
  onBeforeDeploy?: () => Promise<boolean>;
  onOpenManifest?: () => void;
  onPrev?: () => void;
}) {
  const [environment, setEnvironment] = useState('development');
  const [deploying, setDeploying] = useState(false);
  const [result, setResult] = useState<DeploymentResult | null>(null);
  const [chainInstall, setChainInstall] = useState<ChainInstallResult | null>(null);
  const [privateRpcUrl, setPrivateRpcUrl] = useState<string | null>(null);
  const [deployedEnvs, setDeployedEnvs] = useState<Record<string, DeploymentResult>>({});
  const [chainReset, setChainReset] = useState(false);
  const [activeTierId, setActiveTierId] = useState<string | null>(null);
  const [privateChains, setPrivateChains] = useState<Array<{ id: string; label: string; deploymentId?: string; rpcUrl?: string }>>([]);
  const [selectedPrivateChain, setSelectedPrivateChain] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [billRes, chainsRes] = await Promise.all([
        fetchJson<{ subscription?: { tierId?: string; planId?: string } }>('/api/billing'),
        fetchJson<{ chains?: Array<{ id: string; label: string; kind?: string; deploymentId?: string; rpcUrl?: string }> }>('/api/explorer/chains'),
      ]);
      if (!active) return;
      if (billRes.ok) {
        const tier = billRes.data?.subscription?.tierId || billRes.data?.subscription?.planId;
        if (tier) setActiveTierId(tier.toLowerCase());
      }
      if (chainsRes.ok && Array.isArray(chainsRes.data?.chains)) {
        const priv = chainsRes.data.chains.filter((c) => c.kind === 'private');
        setPrivateChains(priv);
        if (priv.length > 0) setSelectedPrivateChain((prev) => prev || priv[0].id);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    void (async () => {
      const [depRes, projRes] = await Promise.all([
        fetchJson<{ deployments?: Array<DeploymentResult & { projectId?: string; environment?: string; target?: string }> }>(
          `/api/deployments?projectId=${encodeURIComponent(projectId)}`,
        ),
        fetchJson<{ project?: { buildStateJson?: string } }>(
          `/api/projects/${encodeURIComponent(projectId)}`,
        ),
      ]);
      if (!active) return;
      let needsRedeploy = false;
      let savedChainDep: { status?: string; deploymentId?: string; txHash?: string; rpcUrl?: string } | undefined;
      try {
        const bs = projRes.data?.project?.buildStateJson
          ? (JSON.parse(projRes.data.project.buildStateJson) as { chainDeployment?: { status?: string; deploymentId?: string; txHash?: string; rpcUrl?: string } })
          : undefined;
        savedChainDep = bs?.chainDeployment;
        needsRedeploy = savedChainDep?.status === 'needs_redeploy' || !savedChainDep?.deploymentId;
      } catch {
        needsRedeploy = false;
      }
      if (savedChainDep?.deploymentId && !needsRedeploy) {
        setChainInstall((prev) => prev ?? {
          ok: true,
          deploymentId: savedChainDep?.deploymentId,
          txHash: savedChainDep?.txHash,
        });
      }
      if (needsRedeploy) {
        setChainReset(true);
        return;
      }
      if (!depRes.ok || !Array.isArray(depRes.data?.deployments)) return;
      const existing: Record<string, DeploymentResult> = {};
      for (const dep of depRes.data.deployments) {
        if (dep.projectId && dep.projectId !== projectId) continue;
        const st = (dep.status || '').toLowerCase();
        if (st !== 'deployed' && st !== 'active') continue;
        const envKey = (dep.environment || (dep.target === 'live' ? 'production' : 'development')).toLowerCase();
        if (!existing[envKey]) {
          existing[envKey] = dep;
        }
      }
      if (Object.keys(existing).length > 0) {
        setDeployedEnvs(existing);
        const curEnv = environment.toLowerCase();
        if (existing[curEnv]) {
          setResult((prev) => prev ?? existing[curEnv]);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [projectId]);

  const currentEnvDeployed = deployedEnvs[environment.toLowerCase()];
  const isAlreadyDeployed = !chainReset && Boolean(currentEnvDeployed);

  const isPrivateDappPlan = activeTierId === 'private_dapps' || activeTierId === 'private_dapps_pro';
  const [targetMode, setTargetMode] = useState<'new_private' | 'existing_private'>('new_private');
  const useExistingPrivateChain =
    isPrivateDappPlan && division === 'dapps' && targetMode === 'existing_private' && privateChains.length > 0;
  const isPrivateChain =
    !useExistingPrivateChain &&
    (portMode === 'full_port' ||
      division === 'enterprise' ||
      division === 'govt' ||
      isPrivateDappPlan);

  async function handleDeploy() {
    if (!projectId) {
      setError('Save the project before deploying.');
      return;
    }
    if (isAlreadyDeployed) {
      setError(`This project is already deployed to ${environment}. Select another environment to promote.`);
      return;
    }
    setDeploying(true);
    setError(null);
    setChainInstall(null);
    setPrivateRpcUrl(null);

    const ts = () => new Date().toLocaleTimeString();
    if (onBeforeDeploy) {
      setLogs([`[${ts()}] Saving latest canonical Blueprint before deploy...`]);
      const savedOk = await onBeforeDeploy();
      if (!savedOk) {
        setDeploying(false);
        setLogs((prev) => [...prev, `[${ts()}] [FAILED] Could not save Blueprint before deploy.`]);
        return;
      }
    }

    if (useExistingPrivateChain) {
      const targetChain = privateChains.find((c) => c.id === selectedPrivateChain);
      if (!targetChain?.rpcUrl) {
        setError('Selected private network has no active RPC endpoint.');
        setDeploying(false);
        return;
      }
      setLogs((prev) => [
        ...prev,
        `[${ts()}] Step 1/2: Joining existing private network ${targetChain.label} (${targetChain.rpcUrl})...`,
      ]);
      const depRes = await fetchJson<{ deployment?: DeploymentResult } & DeploymentResult>('/api/deployments', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          target: 'existing',
          existingDeploymentId: targetChain.id,
          environment,
        }),
      });
      if (!depRes.ok || !depRes.data) {
        const msg = depRes.error || 'Failed to join existing private network.';
        setError(msg);
        setLogs((prev) => [...prev, `[${ts()}] [FAILED] Join private network: ${msg}`]);
        setDeploying(false);
        return;
      }
      const dep = depRes.data.deployment || depRes.data;
      setResult(dep);
      setPrivateRpcUrl(targetChain.rpcUrl);
      const stageLogs = Array.isArray(dep.stages)
        ? dep.stages.map(
            (st) => `[${ts()}] [${(st.status || '-').toUpperCase()}] ${st.stage || st.name || 'stage'}${st.detail ? `: ${st.detail}` : ''}`,
          )
        : [];
      setLogs((prev) => [
        ...prev,
        ...stageLogs,
        `[${ts()}] Step 2/2: Installing signed Blueprint onto ${targetChain.label}...`,
      ]);
      const chainRes = await fetchJson<ChainInstallResult>('/api/chain/install', {
        method: 'POST',
        body: JSON.stringify({ projectId, targetRpcUrl: targetChain.rpcUrl }),
      });
      setDeploying(false);
      if (!chainRes.ok || !chainRes.data?.deploymentId) {
        const msg = chainRes.error || chainRes.data?.error || 'On-chain Blueprint installation failed.';
        setError(msg);
        setLogs((prev) => [...prev, `[${ts()}] [FAILED] On-chain install: ${msg}`]);
        return;
      }
      setChainInstall(chainRes.data);
      setChainReset(false);
      setDeployedEnvs((prev) => ({ ...prev, [environment.toLowerCase()]: dep }));
      setLogs((prev) => [
        ...prev,
        `[${ts()}] [FINALIZED] On-chain Blueprint installed on ${targetChain.label}: ${chainRes.data?.deploymentId}${chainRes.data?.txHash ? ` (tx: ${chainRes.data.txHash})` : ''}`,
      ]);
      return;
    }

    if (isPrivateChain) {
      // SRS private-chain order: 1) Spawn isolated private cerulea-node, 2) Install Blueprint on THAT node's RPC
      setLogs((prev) => [
        ...prev,
        `[${ts()}] Step 1/2: Provisioning isolated private cerulea-node for ${projectName || projectId} (${environment})...`,
      ]);
      const depRes = await fetchJson<{ deployment?: DeploymentResult } & DeploymentResult>('/api/deployments', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          target: environment === 'production' ? 'live' : 'local',
          environment,
        }),
      });
      if (!depRes.ok || !depRes.data) {
        const msg = depRes.error || 'Private chain provisioning failed.';
        setError(msg);
        setLogs((prev) => [...prev, `[${ts()}] [FAILED] Provisioning: ${msg}`]);
        setDeploying(false);
        return;
      }
      const dep = depRes.data.deployment || depRes.data;
      setResult(dep);
      const stageLogs = Array.isArray(dep.stages)
        ? dep.stages.map(
            (st) => `[${ts()}] [${(st.status || '-').toUpperCase()}] ${st.stage || st.name || 'stage'}${st.detail ? `: ${st.detail}` : ''}`,
          )
        : [];
      const spawnedRpc = extractPrivateRpcUrl(dep.stages);
      if (spawnedRpc) setPrivateRpcUrl(spawnedRpc);

      setLogs((prev) => [
        ...prev,
        ...stageLogs,
        `[${ts()}] Step 2/2: Installing signed Blueprint onto private node${spawnedRpc ? ` (${spawnedRpc})` : ''}...`,
      ]);

      const chainRes = await fetchJson<ChainInstallResult>('/api/chain/install', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          ...(spawnedRpc ? { targetRpcUrl: spawnedRpc } : {}),
        }),
      });
      setDeploying(false);
      if (!chainRes.ok || !chainRes.data?.deploymentId) {
        const msg = chainRes.error || chainRes.data?.error || 'On-chain Blueprint installation failed.';
        setError(msg);
        setLogs((prev) => [...prev, `[${ts()}] [FAILED] On-chain install: ${msg}`]);
        return;
      }
      setChainInstall(chainRes.data);
      setDeployedEnvs((prev) => ({ ...prev, [environment.toLowerCase()]: dep }));
      setLogs((prev) => [
        ...prev,
        `[${ts()}] [FINALIZED] On-chain Blueprint installed on private chain: ${chainRes.data?.deploymentId}${chainRes.data?.txHash ? ` (tx: ${chainRes.data.txHash})` : ''}`,
      ]);
      return;
    }

    // Public chain (Connect) order: 1) Install Blueprint onto connected public chain, 2) Record control-plane rollout
    setLogs((prev) => [...prev, `[${ts()}] Step 1/2: Installing signed Blueprint on-chain for ${projectName || projectId}...`]);
    const chainRes = await fetchJson<ChainInstallResult>('/api/chain/install', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });

    if (!chainRes.ok || !chainRes.data?.deploymentId) {
      const msg = chainRes.error || chainRes.data?.error || 'On-chain Blueprint installation failed.';
      setError(msg);
      setLogs((prev) => [
        ...prev,
        `[${ts()}] [FAILED] On-chain install: ${msg}`,
        `[${ts()}] Aborting rollout so control plane and live chain stay consistent.`,
      ]);
      setDeploying(false);
      return;
    }

    setChainInstall(chainRes.data);
    setLogs((prev) => [
      ...prev,
      `[${ts()}] [FINALIZED] On-chain Blueprint installed: ${chainRes.data?.deploymentId}${chainRes.data?.txHash ? ` (tx: ${chainRes.data.txHash})` : ''}`,
      `[${ts()}] Step 2/2: Executing control-plane rollout (${environment})...`,
    ]);

    const res = await fetchJson<{ deployment?: DeploymentResult } & DeploymentResult>('/api/deployments', {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        target: environment === 'production' ? 'live' : 'local',
        environment,
      }),
    });
    setDeploying(false);
    if (!res.ok || !res.data) {
      const msg = res.error || 'Deployment request failed.';
      setError(msg);
      setLogs((prev) => [...prev, `[${ts()}] Error: ${msg}`]);
      return;
    }
    const dep = res.data.deployment || res.data;
    setResult(dep);
    setChainReset(false);
    if ((dep.status || '').toLowerCase() === 'deployed' || (dep.status || '').toLowerCase() === 'active') {
      setDeployedEnvs((prev) => ({ ...prev, [environment.toLowerCase()]: dep }));
    }
    const stageLogs = Array.isArray(dep.stages)
      ? dep.stages.map(
          (st) => `[${ts()}] [${(st.status || '-').toUpperCase()}] ${st.stage || st.name || 'stage'}${st.detail ? `: ${st.detail}` : ''}`,
        )
      : [];
    setLogs((prev) => [
      ...prev,
      ...stageLogs,
      `[${ts()}] Deployment ${dep.id || ''} finished (status: ${dep.status || '-'}).`,
    ]);
  }

  const stages = Array.isArray(result?.stages) ? result!.stages : [];

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar">
        <div className="st-studio-bar-row">
          <div>
            <h1 className="st-h2">Step 6B: Verify & Deploy Console</h1>
            <p className="cs-help">
              {isPrivateChain
                ? 'Isolated private cerulea-node provisioning followed by signed Blueprint installation.'
                : 'Signed on-chain Blueprint installation on the connected chain followed by control-plane rollout.'}
            </p>
          </div>
          <div className="cs-row">
            {result?.id && isAlreadyDeployed ? (
              <>
                <a
                  href={`${(process.env.NEXT_PUBLIC_CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '')}/api/v1/deployments/${encodeURIComponent(result.id)}/app`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="st-btn-outline"
                  style={{ textDecoration: 'none' }}
                >
                  Open Live App
                </a>
                <a
                  href={`${(process.env.NEXT_PUBLIC_CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '')}/api/v1/deployments/${encodeURIComponent(result.id)}/console`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="st-btn-outline"
                  style={{ textDecoration: 'none' }}
                >
                  API Console
                </a>
              </>
            ) : null}
            {onOpenManifest ? <button type="button" className="st-btn-outline" onClick={onOpenManifest}>View Manifest</button> : null}
            <button
              type="button"
              className="st-btn-primary"
              disabled={deploying || isAlreadyDeployed}
              title={
                isAlreadyDeployed
                  ? `Already deployed to ${environment}. Switch Target Environment to promote.`
                  : undefined
              }
              onClick={() => void handleDeploy()}
            >
              {deploying ? 'Deploying...' : isAlreadyDeployed ? `Deployed (${environment})` : 'Deploy Now'}
            </button>
          </div>
        </div>
      </section>

      <div className="st-studio-content">
        {isPrivateDappPlan && division === 'dapps' ? (
          <div
            className="cs-alert"
            style={{
              background: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
              color: 'var(--on-surface)',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div className="cs-row" style={{ gap: 8 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, color: 'var(--primary)' }}>lan</span>
              <span>
                <strong>{activeTierId === 'private_dapps_pro' ? 'Private Dapps Pro' : 'Private Dapps'}</strong>{' '}
                deploys onto a dedicated private chain ({activeTierId === 'private_dapps_pro' ? 'up to 6 validators' : 'up to 3 validators'}).
              </span>
            </div>
            {privateChains.length > 0 ? (
              <div className="cs-row" style={{ gap: 8 }}>
                <select
                  aria-label="Private chain target mode"
                  className="cs-select"
                  style={{ width: 'auto' }}
                  value={targetMode}
                  onChange={(e) => setTargetMode(e.target.value as 'new_private' | 'existing_private')}
                >
                  <option value="new_private">Provision new private chain</option>
                  <option value="existing_private">Join existing private chain</option>
                </select>
                {targetMode === 'existing_private' ? (
                  <select
                    aria-label="Target private chain"
                    className="cs-select"
                    style={{ width: 'auto', minWidth: 200 }}
                    value={selectedPrivateChain}
                    onChange={(e) => setSelectedPrivateChain(e.target.value)}
                  >
                    {privateChains.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {chainReset ? (
          <div className="cs-alert" style={{ background: 'var(--warning-container, #fff8e1)', border: '1px solid #d4a72c', color: 'var(--on-surface)' }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#9a6700' }}>warning</span>
            <span>
              This deployment is no longer on the connected chain (the chain may have been reset). Your saved Blueprint is safe — click <strong>Deploy Now</strong> to re-install it.
            </span>
          </div>
        ) : null}
        {error ? <ErrorBanner message={error} /> : null}

        <section className="st-grid-4">
          <div className="st-card" style={{ padding: 16, gap: 4 }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>Target Environment</span>
            <select className="cs-select" value={environment} onChange={(e) => setEnvironment(e.target.value)}>
              <option value="development">Development</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </select>
          </div>
          <div className="st-card" style={{ padding: 16, gap: 4 }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>On-Chain Deployment</span>
            <span className="font-mono cs-truncate" style={{ fontSize: 12, fontWeight: 600 }} title={chainInstall?.deploymentId}>
              {chainInstall?.deploymentId || '-'}
            </span>
          </div>
          <div className="st-card" style={{ padding: 16, gap: 4 }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>Rollout Status</span>
            <span><StatusBadge label={result?.status || '-'} tone={statusTone(result?.status)} /></span>
          </div>
          <div className="st-card" style={{ padding: 16, gap: 4 }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>{privateRpcUrl ? 'Private Node RPC' : 'On-Chain Tx Hash'}</span>
            <span className="font-mono cs-truncate" style={{ fontSize: 12 }} title={privateRpcUrl || chainInstall?.txHash}>
              {privateRpcUrl || chainInstall?.txHash || result?.blueprintHash || '-'}
            </span>
          </div>
        </section>

        <section className="st-grid-12">
          <div className="st-card st-col-5" style={{ gap: 10 }}>
            <h2 className="st-title-lg">Rollout Stages</h2>
            {stages.length === 0 ? (
              isAlreadyDeployed ? (
                <>
                  {chainInstall?.deploymentId ? (
                    <div className="st-card-inner" style={{ gap: 4 }}>
                      <div className="cs-between" style={{ fontSize: 13 }}>
                        <span style={{ fontWeight: 600 }}>1. On-Chain Blueprint Install</span>
                        <StatusBadge label="finalized" tone="success" />
                      </div>
                      <span className="cs-help font-mono cs-truncate">{chainInstall.deploymentId}</span>
                    </div>
                  ) : null}
                  <div className="st-card-inner" style={{ gap: 4 }}>
                    <div className="cs-between" style={{ fontSize: 13 }}>
                      <span style={{ fontWeight: 600 }}>2. Control-Plane Rollout ({environment})</span>
                      <StatusBadge label={currentEnvDeployed?.status || result?.status || 'deployed'} tone="success" />
                    </div>
                    <span className="cs-help font-mono">{currentEnvDeployed?.id || result?.id || '-'}</span>
                  </div>
                </>
              ) : (
                <p className="cs-help">Press Deploy Now to run the rollout stages and inspect real status per stage.</p>
              )
            ) : (
              stages.map((st, idx) => (
                <div key={`${st.stage || st.name || idx}`} className="st-card-inner" style={{ gap: 4 }}>
                  <div className="cs-between" style={{ fontSize: 13 }}>
                    <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>
                      {idx + 1}. {st.stage || st.name || `Stage ${idx + 1}`}
                    </span>
                    <StatusBadge label={st.status || '-'} tone={statusTone(st.status)} />
                  </div>
                  {st.detail ? <span className="cs-help">{st.detail}</span> : null}
                </div>
              ))
            )}
          </div>

          <div className="st-col-7" style={{ padding: 20, borderRadius: 12, background: '#000F1D', color: '#CDE5FF', border: '1px solid #434653', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="cs-between" style={{ paddingBottom: 8, borderBottom: '1px solid #434653' }}>
              <span className="font-mono" style={{ fontSize: 12, color: '#B0C6FF' }}>cerulea-deploy - live console</span>
              <span className="font-mono" style={{ fontSize: 12, color: '#5EE139' }}>{result?.status || 'ready'}</span>
            </div>
            <pre className="font-mono" style={{ fontSize: 12, margin: 0, whiteSpace: 'pre-wrap', minHeight: 160 }}>
              {logs.length > 0 ? logs.join('\n') : 'Press Deploy Now to submit a live signed Blueprint install and rollout.'}
            </pre>
          </div>
        </section>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onOpenManifest ? <button type="button" className="st-btn-outline" onClick={onOpenManifest}>Inspect Manifest</button> : null}
      </footer>
    </div>
  );
}
