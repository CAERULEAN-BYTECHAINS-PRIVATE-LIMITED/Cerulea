import { z } from 'zod';

/**
 * 5-question DCF governance profile solver (`STU-079`..`STU-081`).
 * Outputs 4 valid profiles with fixed 51/67/80/90% class thresholds.
 */

export const governanceQuestionsSchema = z.object({
  participantCount: z.enum(['small', 'medium', 'large']).default('medium'),
  changeUrgency: z.enum(['fast', 'balanced', 'deliberate']).default('balanced'),
  assetSensitivity: z.enum(['low', 'moderate', 'high']).default('moderate'),
  regulatorOversight: z.enum(['none', 'audit', 'sovereign']).default('audit'),
  multiOrgControl: z.boolean().default(false),
});

export type GovernanceAnswers = z.infer<typeof governanceQuestionsSchema>;

export interface GovernanceProfile {
  id: 'agile' | 'balanced' | 'institutional' | 'sovereign';
  label: string;
  summary: string;
  classThresholds: {
    Routine: 51;
    Financial: 67;
    Structural: 80;
    Constitutional: 90;
  };
  votingPeriodDays: number;
  quorumByClass: {
    Routine: number;
    Financial: number;
    Structural: number;
    Constitutional: number;
  };
  constitutionalDelayHours: number;
  minimumVoters: number;
  multiOrg: boolean;
  retentionDays: number;
  fixedLimits: string[];
  tradeoffs: string[];
  recommended: boolean;
}

const FIXED_LIMITS = [
  'Assurance thresholds are fixed at 51% Routine, 67% Financial, 80% Structural, and 90% Constitutional.',
  'A constitutional change cannot finalize ahead of a routine change in the same block.',
];

export function solveGovernanceProfiles(
  rawAnswers: Partial<GovernanceAnswers>,
  division: string = 'dapp',
): GovernanceProfile[] {
  const answers = governanceQuestionsSchema.parse(rawAnswers);
  const isGovt = division === 'govt' || division === 'government';

  let recommendedId: GovernanceProfile['id'] = 'balanced';
  if (isGovt || answers.regulatorOversight === 'sovereign') {
    recommendedId = 'sovereign';
  } else if (answers.assetSensitivity === 'high' || answers.multiOrgControl || answers.changeUrgency === 'deliberate') {
    recommendedId = 'institutional';
  } else if (answers.changeUrgency === 'fast' && answers.assetSensitivity === 'low' && answers.participantCount === 'small') {
    recommendedId = 'agile';
  }

  return [
    {
      id: 'agile',
      label: 'Agile Team',
      summary: 'Fast operational iteration for small trusted teams with lower-risk records.',
      classThresholds: { Routine: 51, Financial: 67, Structural: 80, Constitutional: 90 },
      votingPeriodDays: 2,
      quorumByClass: { Routine: 35, Financial: 50, Structural: 60, Constitutional: 75 },
      constitutionalDelayHours: 24,
      minimumVoters: 1,
      multiOrg: false,
      retentionDays: 365,
      fixedLimits: FIXED_LIMITS,
      tradeoffs: ['Faster approvals mean shorter review windows before structural changes take effect.'],
      recommended: recommendedId === 'agile',
    },
    {
      id: 'balanced',
      label: 'Balanced Operations',
      summary: 'Recommended default balancing operational speed with auditability.',
      classThresholds: { Routine: 51, Financial: 67, Structural: 80, Constitutional: 90 },
      votingPeriodDays: 5,
      quorumByClass: { Routine: 51, Financial: 67, Structural: 80, Constitutional: 90 },
      constitutionalDelayHours: 72,
      minimumVoters: answers.participantCount === 'small' ? 1 : 2,
      multiOrg: answers.multiOrgControl,
      retentionDays: 1095,
      fixedLimits: FIXED_LIMITS,
      tradeoffs: ['Balanced review window slows emergency policy edits compared to Agile Team.'],
      recommended: recommendedId === 'balanced',
    },
    {
      id: 'institutional',
      label: 'Institutional Consortium',
      summary: 'High-assurance multi-party governance for regulated enterprises.',
      classThresholds: { Routine: 51, Financial: 67, Structural: 80, Constitutional: 90 },
      votingPeriodDays: 7,
      quorumByClass: { Routine: 51, Financial: 67, Structural: 80, Constitutional: 90 },
      constitutionalDelayHours: 168,
      minimumVoters: answers.multiOrgControl ? 3 : 2,
      multiOrg: true,
      retentionDays: 2555,
      fixedLimits: FIXED_LIMITS,
      tradeoffs: ['Multi-organization sign-off adds coordination time for structural and constitutional changes.'],
      recommended: recommendedId === 'institutional',
    },
    {
      id: 'sovereign',
      label: 'Sovereign / Government Standard',
      summary: 'Public-sector defaults with multi-organization oversight and 10-year retention.',
      classThresholds: { Routine: 51, Financial: 67, Structural: 80, Constitutional: 90 },
      votingPeriodDays: 14,
      quorumByClass: { Routine: 51, Financial: 67, Structural: 85, Constitutional: 95 },
      constitutionalDelayHours: 336,
      minimumVoters: 3,
      multiOrg: true,
      retentionDays: 3650,
      fixedLimits: FIXED_LIMITS,
      tradeoffs: ['Longest review and constitutional delay protect public records at the cost of slower amendments.'],
      recommended: recommendedId === 'sovereign',
    },
  ];
}
