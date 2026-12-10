/**
 * Pure Dynamic Consensus Framework profile solver (CHN-052..CHN-056).
 *
 * Mirrors `pallet_cerulea_dcf::engines::amendment::{limits, solver}` so that
 * off-chain Studio/API queries and on-chain Amendment Engine inspection produce
 * identical valid profiles, fixed-limit checks, and trade-off explanations.
 */

export const FAULT_MULTIPLE = 3;
export const ASSUMED_MESSAGE_DELAY_BOUND_MS = 2_000;
export const MIN_VALIDATOR_SET = 4;
export const MAX_VALIDATOR_SET = 1_000;
export const MIN_THRESHOLD_PERCENT = 51;
export const MAX_THRESHOLD_PERCENT = 99;
export const MIN_PROFILES = 3;
export const MAX_PROFILES = 5;

export type ConfirmationPreference = 'InstantConfirmation' | 'MaximumCertainty';
export type OperatorCount = 'SingleOrganisation' | 'SeveralOrganisations' | 'ManyOrganisations';
export type ErrorCost = 'Recoverable' | 'Expensive' | 'Irreversible';
export type SplitBehaviour = 'KeepServing' | 'HaltToStayConsistent';
export type RetentionNeed = 'RecentOnly' | 'SeveralYears' | 'Permanent';

export interface Declarations {
  confirmation: ConfirmationPreference;
  operators: OperatorCount;
  errorCost: ErrorCost;
  split: SplitBehaviour;
  retention: RetentionNeed;
}

export interface CandidatePoint {
  validatorCount: number;
  toleratedFailures: number;
  routinePercent: number;
  constitutionalPercent: number;
  partitionChoice: SplitBehaviour;
  partitionChoiceStated: boolean;
}

export interface SolvedProfile {
  id: string;
  name: string;
  point: CandidatePoint;
  validatorCount: number;
  toleratedFailures: number;
  partitionChoice: 'availability' | 'consistency';
  thresholds: {
    routine: number;
    financial: number;
    structural: number;
    constitutional: number;
  };
  routineFinalityBlocks: number;
  constitutionalFinalityBlocks: number;
  constitutionalDelayBlocks: number;
  rankTimeoutMs: number;
  roundTimeoutBlocks: number;
  custodyChallengeInterval: number;
  retentionBlocks: number;
  consequences: string[];
  tradeOffs: string[];
}

export type LimitBreach =
  | 'FaultBoundCrossed'
  | 'SetTooSmall'
  | 'SetTooLarge'
  | 'ThresholdTooLow'
  | 'ThresholdTooHigh'
  | 'PartitionChoiceAbsent';

export function maxFaulty(validatorCount: number): number {
  return validatorCount === 0 ? 0 : Math.floor((validatorCount - 1) / FAULT_MULTIPLE);
}

export function inspectClassTable(
  thresholds: { routine: number; financial: number; structural: number; constitutional: number },
  constitutionalDelayBlocks: number
): { ok: true } | { ok: false; message: string } {
  const ordered = [
    thresholds.routine,
    thresholds.financial,
    thresholds.structural,
    thresholds.constitutional,
  ];
  for (const share of ordered) {
    if (share < MIN_THRESHOLD_PERCENT || share > MAX_THRESHOLD_PERCENT) {
      return {
        ok: false,
        message: `Class threshold ${share}% must stay between ${MIN_THRESHOLD_PERCENT}% and ${MAX_THRESHOLD_PERCENT}%.`,
      };
    }
  }
  if (
    !(
      thresholds.routine < thresholds.financial &&
      thresholds.financial < thresholds.structural &&
      thresholds.structural < thresholds.constitutional
    )
  ) {
    return {
      ok: false,
      message: `Class thresholds must be strictly increasing (got ${ordered.join(' < ')}).`,
    };
  }
  if (constitutionalDelayBlocks < 1) {
    return {
      ok: false,
      message: 'Constitutional class must carry a delay window of at least 1 block.',
    };
  }
  return { ok: true };
}

export function inspectPoint(point: CandidatePoint): { ok: true } | { ok: false; breach: LimitBreach; message: string } {
  if (!point.partitionChoiceStated) {
    return {
      ok: false,
      breach: 'PartitionChoiceAbsent',
      message: 'A profile must state whether the network keeps serving or halts to stay consistent during a split.',
    };
  }
  if (point.validatorCount < MIN_VALIDATOR_SET) {
    return {
      ok: false,
      breach: 'SetTooSmall',
      message: `A point with ${point.validatorCount} validators fails inspection. The framework requires at least ${MIN_VALIDATOR_SET} validators.`,
    };
  }
  if (point.validatorCount > MAX_VALIDATOR_SET) {
    return {
      ok: false,
      breach: 'SetTooLarge',
      message: `A point with ${point.validatorCount} validators exceeds the maximum set of ${MAX_VALIDATOR_SET}.`,
    };
  }
  if (point.validatorCount <= FAULT_MULTIPLE * point.toleratedFailures) {
    return {
      ok: false,
      breach: 'FaultBoundCrossed',
      message: 'The set would tolerate too many failures at once. Raise the participant count or lower the tolerated failures.',
    };
  }
  if (point.routinePercent < MIN_THRESHOLD_PERCENT || point.constitutionalPercent < MIN_THRESHOLD_PERCENT) {
    return {
      ok: false,
      breach: 'ThresholdTooLow',
      message: `Thresholds must exceed half the weight (at least ${MIN_THRESHOLD_PERCENT}%).`,
    };
  }
  if (
    point.routinePercent > MAX_THRESHOLD_PERCENT ||
    point.constitutionalPercent > MAX_THRESHOLD_PERCENT ||
    point.constitutionalPercent < point.routinePercent
  ) {
    return {
      ok: false,
      breach: 'ThresholdTooHigh',
      message: `Thresholds must stay at or below ${MAX_THRESHOLD_PERCENT}% and constitutional must be at least routine.`,
    };
  }
  return { ok: true };
}

const SET_SIZES = [4, 7, 10, 21, 50, 100] as const;
const ROUTINE_SHARES = [51, 60, 67] as const;
const CONSTITUTIONAL_SHARES = [80, 90, 95] as const;

function distance(point: CandidatePoint, declarations: Declarations): number {
  let score = 0;

  score +=
    declarations.confirmation === 'InstantConfirmation'
      ? (point.routinePercent - 51) * 2 + Math.floor(point.validatorCount / 4)
      : (67 - point.routinePercent) * 2 + Math.floor((100 - Math.min(point.validatorCount, 100)) / 4);

  const wantedSet =
    declarations.operators === 'SingleOrganisation'
      ? 4
      : declarations.operators === 'SeveralOrganisations'
        ? 10
        : 50;
  score += Math.floor(Math.abs(point.validatorCount - wantedSet) / 2);

  const wantedConstitutional =
    declarations.errorCost === 'Recoverable' ? 80 : declarations.errorCost === 'Expensive' ? 90 : 95;
  score += Math.abs(point.constitutionalPercent - wantedConstitutional);

  if (point.partitionChoice !== declarations.split) {
    score += 40;
  }

  return score;
}

function retentionBlocks(need: RetentionNeed): number {
  if (need === 'RecentOnly') return 432_000;
  if (need === 'SeveralYears') return 15_768_000;
  return 0;
}

function buildTradeOffs(point: CandidatePoint, declarations: Declarations): string[] {
  const notes: string[] = [];
  if (point.routinePercent <= 55) {
    notes.push('Faster confirmation lowers the weight required per routine commit, trading some margin against concurrent faults.');
  } else {
    notes.push('Higher certainty raises the weight required per commit, trading slightly longer confirmation time for stronger assurance.');
  }
  if (point.validatorCount >= 21) {
    notes.push('A wider validator set increases fault diversity, trading higher message volume and operating cost.');
  } else {
    notes.push('A compact validator set keeps operating cost and latency low, trading narrower organisational diversity.');
  }
  if (point.partitionChoice === 'KeepServing') {
    notes.push('Keeping service active across a split preserves availability, trading immediate cross-partition consistency until heal.');
  } else {
    notes.push('Halting the minority side preserves strict consistency, trading availability on the smaller partition until heal.');
  }
  if (declarations.retention === 'Permanent') {
    notes.push('Permanent history keeps every record provable from genesis, trading steadily growing archive storage.');
  }
  return notes;
}

function buildProfile(point: CandidatePoint, declarations: Declarations, index: number): SolvedProfile {
  const routineBlocks = 1 + Math.floor(point.validatorCount / 25);
  const constitutionalBlocks = routineBlocks + 2;
  const keep = retentionBlocks(declarations.retention);

  const consequences = [
    point.validatorCount <= 6
      ? 'The network runs on a small set. Operating cost stays low. The network tolerates one failure at a time.'
      : point.validatorCount <= 20
        ? 'The network runs on a moderate set. Trust spreads across several operators. Message volume stays moderate.'
        : 'The network runs on a wide set. Trust spreads widely. Message volume and operating cost rise.',
    point.routinePercent <= 55
      ? 'A routine record confirms at a simple majority of weight. Confirmation is quickest at this share.'
      : point.routinePercent <= 64
        ? 'A routine record confirms above a simple majority. Confirmation costs a little more time and carries more certainty.'
        : 'A routine record confirms at two thirds of weight. Confirmation is slowest at this share and carries the most certainty.',
    point.constitutionalPercent <= 84
      ? 'A policy change confirms at four fifths of weight. A smaller group can carry a change through.'
      : point.constitutionalPercent <= 92
        ? 'A policy change confirms at nine tenths of weight. A change needs near unanimity.'
        : 'A policy change confirms at nineteen twentieths of weight. A change needs the agreement of almost every validator.',
    point.partitionChoice === 'HaltToStayConsistent'
      ? 'A network split halts the smaller side. Every record stays consistent. Service pauses on that side until the split heals.'
      : 'A network split leaves both sides serving. Service continues. Records written on the smaller side reconcile once the split heals.',
    declarations.retention === 'RecentOnly'
      ? 'The deployment keeps roughly one month of history. Storage cost stays low. Older records leave the chain.'
      : declarations.retention === 'SeveralYears'
        ? 'The deployment keeps roughly three years of history. Storage cost is moderate. Records stay provable for that span.'
        : 'The deployment keeps every block from genesis. Storage cost rises over time. Every record stays provable.',
    'The network tolerates failures in fewer than a third of the set. Crossing that share is refused by the framework.',
  ];

  const financial = Math.min(
    point.constitutionalPercent - 2,
    Math.max(67, point.routinePercent + 8)
  );
  const structural = Math.floor((financial + point.constitutionalPercent) / 2);
  const thresholds = {
    routine: point.routinePercent,
    financial,
    structural,
    constitutional: point.constitutionalPercent,
  };
  const constitutionalDelayBlocks = 100;
  const tableCheck = inspectClassTable(thresholds, constitutionalDelayBlocks);
  if (!tableCheck.ok) {
    throw new Error(tableCheck.message);
  }

  return {
    id: `dcf-${point.validatorCount}-${point.routinePercent}-${point.constitutionalPercent}-${point.partitionChoice === 'KeepServing' ? 'avail' : 'cons'}`,
    name: index === 0 ? 'Recommended Profile' : `Profile Option ${index + 1}`,
    point,
    validatorCount: point.validatorCount,
    toleratedFailures: point.toleratedFailures,
    partitionChoice: point.partitionChoice === 'KeepServing' ? 'availability' : 'consistency',
    thresholds,
    routineFinalityBlocks: routineBlocks,
    constitutionalFinalityBlocks: constitutionalBlocks,
    constitutionalDelayBlocks,
    rankTimeoutMs: 1500,
    roundTimeoutBlocks: 20,
    custodyChallengeInterval: 10,
    retentionBlocks: keep,
    consequences,
    tradeOffs: buildTradeOffs(point, declarations),
  };
}

export function solveDcfProfiles(declarations: Declarations): SolvedProfile[] {
  const scored: Array<{ score: number; point: CandidatePoint }> = [];
  const seenKey = new Set<string>();

  for (const validatorCount of SET_SIZES) {
    for (const routinePercent of ROUTINE_SHARES) {
      for (const constitutionalPercent of CONSTITUTIONAL_SHARES) {
        const choices: SplitBehaviour[] =
          declarations.split === 'KeepServing'
            ? ['KeepServing', 'HaltToStayConsistent']
            : ['HaltToStayConsistent'];
        for (const partitionChoice of choices) {
          const point: CandidatePoint = {
            validatorCount,
            toleratedFailures: maxFaulty(validatorCount),
            routinePercent,
            constitutionalPercent,
            partitionChoice,
            partitionChoiceStated: true,
          };
          if (!inspectPoint(point).ok) continue;
          const key = `${validatorCount}:${routinePercent}:${constitutionalPercent}:${partitionChoice}`;
          if (seenKey.has(key)) continue;
          seenKey.add(key);
          scored.push({ score: distance(point, declarations), point });
        }
      }
    }
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.point.validatorCount - b.point.validatorCount ||
      a.point.routinePercent - b.point.routinePercent ||
      a.point.constitutionalPercent - b.point.constitutionalPercent
  );

  const chosen: CandidatePoint[] = [];
  const seenSizes = new Set<number>();
  for (const { point } of scored) {
    if (chosen.length >= MAX_PROFILES) break;
    if (seenSizes.has(point.validatorCount)) continue;
    seenSizes.add(point.validatorCount);
    chosen.push(point);
  }
  for (const { point } of scored) {
    if (chosen.length >= MIN_PROFILES) break;
    if (!chosen.includes(point)) chosen.push(point);
  }

  return chosen.map((point, index) => buildProfile(point, declarations, index));
}
