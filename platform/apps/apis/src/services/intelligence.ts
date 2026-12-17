import { nanoid } from 'nanoid';
import type { ApisStore, ProjectRow } from '../db/store.js';
import { ApiError } from '../errors.js';
import { validateBlueprintDocument, type BlueprintValidationFault } from '../schema/blueprint-schema.js';
import { canonicalHash } from '../security/crypto.js';
import { compileBlueprint } from './compiler.js';
import type { KnowledgeHit, KnowledgeIndexService } from './knowledge-index.js';

/**
 * Cerulea Intelligence Service (API-098).
 *
 * Assembles context from four feeds:
 *  1. Blueprint & build state feed
 *  2. Knowledge index feed (shared platform corpus + project partition)
 *  3. Compiler diagnostics feed
 *  4. Project intelligence turn history feed
 *
 * Calls the serving control, validates every proposed patch against the Blueprint
 * schema before presentation, supports apply (with checkpoint) and discard, and
 * records every turn, prompt, artefact, and operation per project.
 */

export interface BlueprintPatch {
  summary: string;
  section: string;
  merge: Record<string, unknown>;
}

export interface ServingControlResult {
  reply: string;
  track: 'dapp' | 'blockchain';
  suggestedTemplate: string;
  outcomes: string[];
  patch?: BlueprintPatch;
}

export interface ServingControl {
  generate(input: {
    prompt: string;
    division: 'dapps' | 'enterprise' | 'govt';
    feeds: {
      blueprint: Record<string, unknown>;
      knowledge: KnowledgeHit[];
      diagnostics: Array<{ path: string; message: string; fix: string }>;
      history: IntelligenceTurnRecord[];
    };
  }): Promise<ServingControlResult>;
}

export interface IntelligenceTurnRecord {
  turnId: string;
  projectId: string;
  accountId: string;
  prompt: string;
  operation: 'propose' | 'apply' | 'discard';
  status: 'pending' | 'applied' | 'discarded' | 'rejected_invalid';
  feedsSummary: {
    blueprintVersion: number;
    knowledgeHits: number;
    diagnosticsCount: number;
    priorTurns: number;
  };
  artefact: {
    reply: string;
    patch: BlueprintPatch | null;
    patchValid: boolean;
    validationFaults: BlueprintValidationFault[];
    checkpointId?: string;
  };
  createdAt: string;
}

export class LocalServingControl implements ServingControl {
  async generate(input: {
    prompt: string;
    division: 'dapps' | 'enterprise' | 'govt';
    feeds: {
      blueprint: Record<string, unknown>;
      knowledge: KnowledgeHit[];
      diagnostics: Array<{ path: string; message: string; fix: string }>;
      history: IntelligenceTurnRecord[];
    };
  }): Promise<ServingControlResult> {
    const track = input.division === 'dapps' ? 'dapp' : 'blockchain';
    const lower = input.prompt.toLowerCase();
    const currentCollections = Array.isArray(input.feeds.blueprint.collections)
      ? (input.feeds.blueprint.collections as Array<{ name?: string }>)
      : [];

    let patch: BlueprintPatch | undefined;
    if (lower.includes('collection') || lower.includes('record') || lower.includes('entity') || lower.includes('add ')) {
      const colName = lower.includes('invoice')
        ? 'invoices'
        : lower.includes('shipment')
          ? 'shipments'
          : 'records_item';
      if (!currentCollections.some((c) => c.name === colName)) {
        patch = {
          section: 'collections',
          summary: `Add collection '${colName}' with id and status fields.`,
          merge: {
            collections: [
              ...currentCollections,
              {
                name: colName,
                primaryKey: 'id',
                privacyClass: 'open',
                fields: [
                  { name: 'id', kind: 'text', required: true },
                  { name: 'status', kind: 'text', required: true },
                ],
              },
            ],
          },
        };
      }
    }

    return {
      reply:
        input.division === 'govt'
          ? 'Government deployments run on a private Blockchain with residency lock and multi-organisation governance.'
          : input.division === 'enterprise'
            ? 'Enterprise deployments default to a private Blockchain with selective record publication.'
            : 'Dapps deployments default to the public-access chain with an option for a private chain.',
      track,
      suggestedTemplate: input.division === 'govt' ? 'gov-procurement' : 'supply-chain-ledger',
      outcomes: ['Verify record authenticity with inclusion proofs', 'Enforce role-based permissions'],
      patch,
    };
  }
}

export function applyPatchToBlueprint(
  blueprint: Record<string, unknown>,
  patch: BlueprintPatch
): Record<string, unknown> {
  return {
    ...blueprint,
    ...patch.merge,
  };
}

export class IntelligenceService {
  private turnsByProject = new Map<string, IntelligenceTurnRecord[]>();

  constructor(
    private readonly store: ApisStore,
    private readonly knowledge: KnowledgeIndexService,
    private readonly serving: ServingControl = new LocalServingControl()
  ) {}

  private storageKey(projectId: string): string {
    return `intelligence:turns:${projectId}`;
  }

  async listProjectHistory(projectId: string): Promise<IntelligenceTurnRecord[]> {
    const cached = this.turnsByProject.get(projectId);
    if (cached) return [...cached];
    const persisted = await this.store.getStateJson<IntelligenceTurnRecord[]>(this.storageKey(projectId));
    const list = Array.isArray(persisted) ? persisted : [];
    this.turnsByProject.set(projectId, list);
    return [...list];
  }

  private async saveTurn(projectId: string, turn: IntelligenceTurnRecord): Promise<void> {
    const history = await this.listProjectHistory(projectId);
    const next = [turn, ...history].slice(0, 200);
    this.turnsByProject.set(projectId, next);
    await this.store.setStateJson(this.storageKey(projectId), next);
  }

  async proposeTurn(params: {
    accountId: string;
    project?: ProjectRow;
    prompt: string;
    division: 'dapps' | 'enterprise' | 'govt';
    candidatePatchOverride?: BlueprintPatch;
  }): Promise<{ turn: IntelligenceTurnRecord; proposal: ServingControlResult }> {
    const blueprint: Record<string, unknown> = params.project
      ? (JSON.parse(params.project.blueprintJson) as Record<string, unknown>)
      : {};
    const projectId = params.project?.id;

    // 4-feed assembly
    const knowledgeResult = this.knowledge.query({
      accountId: params.accountId,
      projectId,
      query: params.prompt,
      limit: 6,
    });
    const compiled = params.project ? compileBlueprint(blueprint) : { diagnostics: [] };
    const history = projectId ? await this.listProjectHistory(projectId) : [];

    const servingResult = await this.serving.generate({
      prompt: params.prompt,
      division: params.division,
      feeds: {
        blueprint,
        knowledge: knowledgeResult.combined,
        diagnostics: compiled.diagnostics.map((d) => ({ path: d.path, message: d.message, fix: d.fix })),
        history: history.slice(0, 10),
      },
    });

    const patch = params.candidatePatchOverride ?? servingResult.patch ?? null;
    let patchValid = true;
    let validationFaults: BlueprintValidationFault[] = [];

    // Validate every patch against the Blueprint schema before presentation
    if (patch && params.project) {
      const candidate = applyPatchToBlueprint(blueprint, patch);
      validationFaults = validateBlueprintDocument(candidate);
      patchValid = validationFaults.length === 0;
    }

    const turn: IntelligenceTurnRecord = {
      turnId: `turn_${nanoid(12)}`,
      projectId: projectId ?? 'unscoped',
      accountId: params.accountId,
      prompt: params.prompt,
      operation: 'propose',
      status: patch ? (patchValid ? 'pending' : 'rejected_invalid') : 'pending',
      feedsSummary: {
        blueprintVersion: params.project?.blueprintVersion ?? 0,
        knowledgeHits: knowledgeResult.combined.length,
        diagnosticsCount: compiled.diagnostics.length,
        priorTurns: history.length,
      },
      artefact: {
        reply: servingResult.reply,
        patch: patchValid ? patch : null,
        patchValid,
        validationFaults,
      },
      createdAt: new Date().toISOString(),
    };

    if (projectId) {
      await this.saveTurn(projectId, turn);
    }

    return { turn, proposal: servingResult };
  }

  async applyTurnPatch(params: {
    accountId: string;
    project: ProjectRow;
    turnId: string;
  }): Promise<{ turn: IntelligenceTurnRecord; project: ProjectRow; checkpointId: string }> {
    const history = await this.listProjectHistory(params.project.id);
    const target = history.find((t) => t.turnId === params.turnId && t.accountId === params.accountId);
    if (!target || !target.artefact.patch || !target.artefact.patchValid) {
      throw new ApiError(
        400,
        'INTELLIGENCE_PATCH_UNAVAILABLE',
        'No valid pending patch was found for that intelligence turn.',
        'Generate a valid Blueprint patch before applying it.'
      );
    }

    const currentBp = JSON.parse(params.project.blueprintJson) as Record<string, unknown>;
    const updatedBp = applyPatchToBlueprint(currentBp, target.artefact.patch);
    const faults = validateBlueprintDocument(updatedBp);
    if (faults.length > 0) {
      throw new ApiError(
        400,
        'BLUEPRINT_SCHEMA_INVALID',
        faults[0].message,
        faults[0].fix,
        { faults }
      );
    }

    const bpJson = JSON.stringify(updatedBp);
    const bpHash = canonicalHash(updatedBp);
    const checkpointId = `cp_${nanoid(12)}`;

    const saved = await this.store.saveBlueprintVersion(
      params.project.id,
      params.project.blueprintVersion,
      bpJson,
      bpHash,
      {
        id: checkpointId,
        projectId: params.project.id,
        contentAddress: bpHash,
        blueprintJson: bpJson,
        patchJson: JSON.stringify(target.artefact.patch),
        cause: `Cerulea Intelligence: ${target.artefact.patch.summary}`,
        authorId: params.accountId,
        authorKind: 'cerulea_ai',
        label: `AI: ${target.artefact.patch.section}`,
      }
    );
    if (!saved.updated || !saved.project) {
      throw new ApiError(409, 'BLUEPRINT_VERSION_CONFLICT', 'Project Blueprint changed before the patch was applied.', 'Reload the Blueprint and retry.');
    }

    const appliedTurn: IntelligenceTurnRecord = {
      turnId: `turn_${nanoid(12)}`,
      projectId: params.project.id,
      accountId: params.accountId,
      prompt: target.prompt,
      operation: 'apply',
      status: 'applied',
      feedsSummary: target.feedsSummary,
      artefact: {
        ...target.artefact,
        checkpointId,
      },
      createdAt: new Date().toISOString(),
    };
    await this.saveTurn(params.project.id, appliedTurn);

    return { turn: appliedTurn, project: saved.project, checkpointId };
  }

  async discardTurnPatch(params: {
    accountId: string;
    project: ProjectRow;
    turnId: string;
  }): Promise<IntelligenceTurnRecord> {
    const history = await this.listProjectHistory(params.project.id);
    const target = history.find((t) => t.turnId === params.turnId && t.accountId === params.accountId);
    if (!target) {
      throw new ApiError(404, 'INTELLIGENCE_TURN_NOT_FOUND', 'Intelligence turn not found.', 'Check the turn identifier.');
    }
    const discardedTurn: IntelligenceTurnRecord = {
      turnId: `turn_${nanoid(12)}`,
      projectId: params.project.id,
      accountId: params.accountId,
      prompt: target.prompt,
      operation: 'discard',
      status: 'discarded',
      feedsSummary: target.feedsSummary,
      artefact: target.artefact,
      createdAt: new Date().toISOString(),
    };
    await this.saveTurn(params.project.id, discardedTurn);
    return discardedTurn;
  }
}
