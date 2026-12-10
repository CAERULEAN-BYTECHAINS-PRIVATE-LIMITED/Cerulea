import { describe, expect, it } from 'vitest';
import {
  ConfirmationPreference,
  ErrorCost,
  OperatorCount,
  RetentionNeed,
  SplitBehaviour,
  inspectClassTable,
  inspectPoint,
  maxFaulty,
  solveDcfProfiles,
} from './services/dcf-solver.js';

describe('Pure DCF Profile Solver (CHN-052..CHN-056, ACC-005)', () => {
  it('returns 3-5 valid profiles with strictly increasing class tables across all 108 declaration sets', () => {
    const confirmations: ConfirmationPreference[] = ['InstantConfirmation', 'MaximumCertainty'];
    const operators: OperatorCount[] = ['SingleOrganisation', 'SeveralOrganisations', 'ManyOrganisations'];
    const errorCosts: ErrorCost[] = ['Recoverable', 'Expensive', 'Irreversible'];
    const splits: SplitBehaviour[] = ['KeepServing', 'HaltToStayConsistent'];
    const retentions: RetentionNeed[] = ['RecentOnly', 'SeveralYears', 'Permanent'];

    let count = 0;
    for (const confirmation of confirmations) {
      for (const operator of operators) {
        for (const errorCost of errorCosts) {
          for (const split of splits) {
            for (const retention of retentions) {
              count += 1;
              const profiles = solveDcfProfiles({
                confirmation,
                operators: operator,
                errorCost,
                split,
                retention,
              });
              expect(profiles.length).toBeGreaterThanOrEqual(3);
              expect(profiles.length).toBeLessThanOrEqual(5);
              for (const profile of profiles) {
                expect(inspectPoint(profile.point).ok).toBe(true);
                expect(inspectClassTable(profile.thresholds, profile.constitutionalDelayBlocks).ok).toBe(true);
                expect(profile.consequences.length).toBeGreaterThan(0);
                expect(profile.tradeOffs.length).toBeGreaterThan(0);
              }
            }
          }
        }
      }
    }
    expect(count).toBe(108);
  });

  it('matches canonical Rust pallet-cerulea-dcf solver outputs for boundary declaration sets (CHN-055)', () => {
    const instantSingle = solveDcfProfiles({
      confirmation: 'InstantConfirmation',
      operators: 'SingleOrganisation',
      errorCost: 'Recoverable',
      split: 'HaltToStayConsistent',
      retention: 'RecentOnly',
    });
    expect(instantSingle.map((p) => p.validatorCount)).toEqual([4, 7, 10, 21, 50]);
    expect(instantSingle[0].point).toEqual({
      validatorCount: 4,
      toleratedFailures: 1,
      routinePercent: 51,
      constitutionalPercent: 80,
      partitionChoice: 'HaltToStayConsistent',
      partitionChoiceStated: true,
    });
    expect(instantSingle[0].routineFinalityBlocks).toBe(1);
    expect(instantSingle[0].constitutionalFinalityBlocks).toBe(3);
    expect(instantSingle[0].retentionBlocks).toBe(432_000);

    const maxMany = solveDcfProfiles({
      confirmation: 'MaximumCertainty',
      operators: 'ManyOrganisations',
      errorCost: 'Irreversible',
      split: 'HaltToStayConsistent',
      retention: 'Permanent',
    });
    expect(maxMany[0].point).toEqual({
      validatorCount: 50,
      toleratedFailures: 16,
      routinePercent: 67,
      constitutionalPercent: 95,
      partitionChoice: 'HaltToStayConsistent',
      partitionChoiceStated: true,
    });
    expect(maxMany[0].routineFinalityBlocks).toBe(3);
    expect(maxMany[0].constitutionalFinalityBlocks).toBe(5);
    expect(maxMany[0].retentionBlocks).toBe(0);
  });

  it('rejects fewer than 4 validators in point inspection', () => {
    const res = inspectPoint({
      validatorCount: 3,
      toleratedFailures: maxFaulty(3),
      routinePercent: 51,
      constitutionalPercent: 90,
      partitionChoice: 'HaltToStayConsistent',
      partitionChoiceStated: true,
    });
    expect(res.ok).toBe(false);
  });
});
