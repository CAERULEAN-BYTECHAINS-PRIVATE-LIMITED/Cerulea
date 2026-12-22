// dcf-solver.ts
// Pure-function Dynamic Consensus Framework profile solver (CHN-052 - CHN-056, STU-079 - STU-081).

export interface DcfDeclarations {
  confirmationVsCertainty: 'instant' | 'balanced' | 'maximum';
  organisationsCount: 'single' | 'few' | 'many';
  wrongRecordCost: 'low' | 'high' | 'critical';
  partitionBehaviour: 'keep-serving' | 'halt-for-safety';
  provabilitySpan: 'standard' | 'extended' | 'archival';
}

export interface DcfProfileOption {
  id: string;
  name: string;
  summary: string;
  partitionChoice: string;
  recedesNotice: string;
  votingPeriodDays: number;
  constitutionalDelayBlocks: number;
  custodyIntervalBlocks: number;
  minValidators: number;
  classTable: Array<{
    txClass: 'Routine' | 'Financial' | 'Structural' | 'Constitutional';
    thresholdPct: 51 | 67 | 80 | 90;
    quorumPct: number;
    delayBlocks: number;
  }>;
}

export const FIXED_SAFETY_LIMITS = [
  'Fault bound: safety holds while total validator count exceeds three times the faulty count (minimum 4 validators).',
  'Financial class threshold: stays at 67 percent of Trust Score weight or higher.',
  'Timing assumption: message delay is bounded and the bound eventually holds.',
  'Partition choice: every profile explicitly declares whether it pauses commitment or keeps serving during a split.',
] as const;

export const GOVERNMENT_POSTURE_DEFAULTS = {
  multiOrgGovernance: true,
  defaultRetentionDays: 3650,
  grievanceRetentionYears: 10,
  legalAuditRetentionYears: 30,
  residencyLockRequired: true,
  airGapSupported: true,
} as const;

export function solveDcfProfiles(answers: DcfDeclarations): DcfProfileOption[] {
  const baseMinValidators =
    answers.organisationsCount === 'many' ? 9 : answers.organisationsCount === 'few' ? 5 : 4;

  const custodyInterval =
    answers.provabilitySpan === 'archival' ? 5 : answers.provabilitySpan === 'extended' ? 10 : 20;

  const partitionText =
    answers.partitionBehaviour === 'halt-for-safety'
      ? 'Halt commitment on minority partition to guarantee zero conflicting records.'
      : 'Keep serving routine reads while pausing irreversible commitment until quorum heals.';

  const recedesText =
    answers.confirmationVsCertainty === 'instant'
      ? 'Moving toward instant confirmation reduces the assurance margin on routine actions.'
      : answers.confirmationVsCertainty === 'maximum'
      ? 'Moving toward maximum certainty increases voting and constitutional delay.'
      : 'Balanced latency keeps routine finality fast while preserving strict structural thresholds.';

  const makeClassTable = (quorumBase: number, constDelay: number): DcfProfileOption['classTable'] => [
    { txClass: 'Routine', thresholdPct: 51, quorumPct: quorumBase, delayBlocks: 0 },
    { txClass: 'Financial', thresholdPct: 67, quorumPct: Math.min(90, quorumBase + 10), delayBlocks: 0 },
    { txClass: 'Structural', thresholdPct: 80, quorumPct: Math.min(95, quorumBase + 15), delayBlocks: 0 },
    { txClass: 'Constitutional', thresholdPct: 90, quorumPct: 90, delayBlocks: constDelay },
  ];

  return [
    {
      id: 'dcf-balanced',
      name: 'Balanced Operational',
      summary: 'Balances sub-second routine confirmation with 67% financial assurance and 100-block constitutional delay.',
      partitionChoice: partitionText,
      recedesNotice: recedesText,
      votingPeriodDays: 5,
      constitutionalDelayBlocks: 100,
      custodyIntervalBlocks: custodyInterval,
      minValidators: baseMinValidators,
      classTable: makeClassTable(60, 100),
    },
    {
      id: 'dcf-fast-routine',
      name: 'Low-Latency Operational',
      summary: 'Optimises routine confirmation speed while keeping financial (67%) and constitutional (90%) bounds intact.',
      partitionChoice: partitionText,
      recedesNotice: 'Faster routine turnaround reduces the time window for pre-commit review.',
      votingPeriodDays: 3,
      constitutionalDelayBlocks: 100,
      custodyIntervalBlocks: custodyInterval,
      minValidators: Math.max(4, baseMinValidators),
      classTable: makeClassTable(55, 100),
    },
    {
      id: 'dcf-high-audit',
      name: 'High-Audit Institutional',
      summary: 'Raises quorum across all classes, shortens custody challenge intervals, and extends constitutional delay.',
      partitionChoice: 'Halt commitment on minority partition; no unverified branch ever commits.',
      recedesNotice: 'Higher quorum and longer constitutional delay slow down governance upgrades.',
      votingPeriodDays: 7,
      constitutionalDelayBlocks: 200,
      custodyIntervalBlocks: Math.min(10, custodyInterval),
      minValidators: Math.max(5, baseMinValidators),
      classTable: makeClassTable(70, 200),
    },
    {
      id: 'dcf-sovereign-council',
      name: 'Sovereign Multi-Organisation',
      summary: 'Designed for multi-department and regulated networks requiring explicit cross-organisation agreement.',
      partitionChoice: 'Halt commitment on split; resume automatically after quorum heals.',
      recedesNotice: 'Multi-organisation agreement requires every named body to sign structural changes.',
      votingPeriodDays: 10,
      constitutionalDelayBlocks: 300,
      custodyIntervalBlocks: 5,
      minValidators: Math.max(7, baseMinValidators),
      classTable: makeClassTable(75, 300),
    },
  ];
}
