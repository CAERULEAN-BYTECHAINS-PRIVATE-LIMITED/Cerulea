import type { ApisStore, DeploymentRow } from '../db/store.js';
import { ApiError } from '../errors.js';

/** Resolve the immutable Blueprint selected when this deployment was created. */
export async function loadDeploymentBlueprint(store: ApisStore, dep: DeploymentRow): Promise<{
  project: NonNullable<Awaited<ReturnType<ApisStore['findProjectById']>>>;
  blueprint: Record<string, unknown>;
}> {
  const project = await store.findProjectById(dep.projectId);
  if (!project) {
    throw new ApiError(404, 'PROJECT_NOT_FOUND', 'The deployment project is missing.', 'Restore the project before using its generated API.');
  }
  let blueprintJson = project.blueprintJson;
  if (project.blueprintHash.toLowerCase() !== dep.blueprintHash.toLowerCase()) {
    const checkpoints = await store.listCheckpoints(project.id);
    const installed = checkpoints.find((checkpoint) =>
      checkpoint.contentAddress.toLowerCase() === dep.blueprintHash.toLowerCase());
    if (!installed) {
      throw new ApiError(409, 'DEPLOYMENT_BLUEPRINT_MISSING', 'The Blueprint version used by this deployment is missing from project history.', 'Restore its saved Blueprint checkpoint.');
    }
    blueprintJson = installed.blueprintJson;
  }
  return { project, blueprint: JSON.parse(blueprintJson) as Record<string, unknown> };
}

/** Resolve the project chain pointer only when it belongs to this deployment. */
export async function activeChainDeployment(store: ApisStore, dep: DeploymentRow): Promise<{
  status: 'active'; deploymentId: string; rpcUrl: string;
} | null> {
  const project = await store.findProjectById(dep.projectId);
  const state = project ? JSON.parse(project.buildStateJson || '{}') as {
    chainDeployment?: { status?: string; deploymentId?: string; rpcUrl?: string; sourceBlueprintHash?: string };
  } : {};
  const chain = state.chainDeployment;
  if (chain?.status !== 'active') return null;
  if (!project || (chain.sourceBlueprintHash ?? project.blueprintHash).toLowerCase() !== dep.blueprintHash.toLowerCase()) {
    throw new ApiError(409, 'DEPLOYMENT_VERSION_MISMATCH', 'The project chain reference belongs to another Blueprint version.', 'Use the matching deployment reference.');
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(chain.deploymentId || '')
    || !/^https?:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(chain.rpcUrl || '')) {
    throw new ApiError(503, 'CHAIN_DEPLOYMENT_INVALID', 'The saved on-chain deployment reference is invalid.', 'Check the project chain deployment.');
  }
  return { status: 'active', deploymentId: chain.deploymentId!, rpcUrl: chain.rpcUrl! };
}
