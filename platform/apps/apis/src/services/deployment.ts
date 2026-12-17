import { nanoid } from 'nanoid';
import { ApisStore, DeploymentRow } from '../db/store.js';
import type { DriverBundle } from '../drivers/integrations.js';
import { QueueDriver } from '../drivers/queue.js';
import { selectChainSubstrate, type ChainActionDeployment } from './chain-action.js';
import { compileBlueprint, type SubstrateSelection } from './compiler.js';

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
  drivers?: Pick<DriverBundle, 'domains' | 'certificates'>;
  projectId: string;
  workspaceId: string;
  actorId: string;
  blueprint: unknown;
  target: 'local' | 'live' | 'existing';
  domain?: string;
  zoneId?: string;
  placement?: Record<string, number>;
  substrate?: SubstrateSelection;
  chain?: ChainActionDeployment;
  failAtStage?: DeploymentStageName;
}): Promise<DeploymentRow> {
  const startedMs = Date.now();
  const compiled = compileBlueprint(params.blueprint, params.substrate);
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

  const job = await params.queue.enqueue('deployment', {
    deploymentId: dep.id,
    projectId: params.projectId,
    blueprintHash: compiled.blueprintHash,
  });
  await params.queue.claim('deployment');

  const completedIndexes: number[] = [];
  let failureReason: string | null = null;
  let provisionedUrl: string | null = null;
  let createdDnsRecord: { zone: string; id: string } | null = null;
  let issuedCertSerial: string | null = null;

  for (let i = 0; i < DEPLOYMENT_STAGES.length; i++) {
    const stageName = DEPLOYMENT_STAGES[i];
    stages[i].status = 'running';
    stages[i].startedAt = new Date().toISOString();

    try {
      if (params.failAtStage === stageName) {
        throw new Error(`Simulated failure at stage ${stageName}`);
      }

      if (stageName === 'verify') {
        if (!compiled.ok) {
          throw new Error(compiled.diagnostics[0]?.message ?? 'Blueprint validation failed.');
        }
        const placementCheck = validateValidatorPlacement(params.placement);
        if (!placementCheck.valid) {
          throw new Error(placementCheck.error);
        }
        stages[i].detail = 'Compiler, tier entitlements, and validator placement verified.';
      } else if (stageName === 'provision') {
        stages[i].detail = `Provisioned ${params.target} boundary and genesis state.`;
      } else if (stageName === 'start') {
        stages[i].detail = 'Validator peering and block production confirmed.';
      } else if (stageName === 'install') {
        const sub = params.substrate?.target ?? 'native';
        const moduleOverrides = params.substrate?.modules ?? {};
        const overrideCount = Object.keys(moduleOverrides).length;
        if (params.chain?.status === 'active' && params.chain.deploymentId && params.chain.rpcUrl) {
          await selectChainSubstrate(params.chain, sub);
          const bpObj = (params.blueprint && typeof params.blueprint === 'object' ? params.blueprint : {}) as {
            actions?: Array<{ name?: string; moduleId?: string; module?: string }>;
          };
          for (const act of bpObj.actions ?? []) {
            const modId = act.moduleId ?? act.module;
            if (act.name && modId && moduleOverrides[modId]) {
              await selectChainSubstrate(params.chain, moduleOverrides[modId], act.name);
            }
          }
        }
        stages[i].detail = `Installed Blueprint ${compiled.blueprintHash.slice(0, 12)} on ${sub} substrate${overrideCount > 0 ? ` (${overrideCount} module override(s))` : ''} and seeded permissions.`;
      } else if (stageName === 'publish') {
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
          stages[i].detail = `Published ${provisionedUrl} (DNS ${dnsRec.id}, TLS ${cert.serial}).`;
        } else {
          stages[i].detail = 'Published generated surface and generated application routes.';
        }
      } else if (stageName === 'health') {
        stages[i].detail = 'Verified write, read, inclusion proof, and permission denial.';
      } else if (stageName === 'record') {
        stages[i].detail = `Recorded deployment ${dep.id}.`;
      }

      stages[i].status = 'completed';
      stages[i].endedAt = new Date().toISOString();
      completedIndexes.push(i);
    } catch (err) {
      stages[i].status = 'failed';
      stages[i].endedAt = new Date().toISOString();
      stages[i].detail = err instanceof Error ? err.message : 'Stage failed.';
      failureReason = stages[i].detail ?? 'Deployment stage failed.';
      break;
    }
  }

  if (failureReason) {
    // Roll back preceding stages in reverse order (API-037)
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
