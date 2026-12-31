import type { FastifyPluginAsync } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/client';
import { moduleEvents, projectEconomics, projectSecrets } from '../db/schema';
import {
  assetsSchema,
  complianceSchema,
  encryptSecret,
  feesSchema,
  FIAT_CURRENCIES,
  findForbiddenTokenKey,
  governanceQuestionsSchema,
  paymentsSchema,
  revenueSchema,
  solveGovernanceProfiles,
} from '../lib/economics';

const putEconomicsSchema = z.object({
  division: z.enum(['dapp', 'enterprise', 'govt', 'blockchain']).default('dapp'),
  profileId: z.enum(['agile', 'balanced', 'institutional', 'sovereign']).optional(),
  revenue: revenueSchema.optional(),
  payments: paymentsSchema.optional(),
  assets: assetsSchema.optional(),
  fees: feesSchema.optional(),
  compliance: complianceSchema.optional(),
  governanceAnswers: governanceQuestionsSchema.optional(),
  actor: z.string().min(1).optional(),
});

const putSecretSchema = z.object({
  provider: z.string().min(2).max(64),
  value: z.string().min(4).max(512),
  actor: z.string().min(1).optional(),
});

function defaultAssets() {
  return assetsSchema.parse({});
}

function defaultFees() {
  return feesSchema.parse({
    splits: [
      { label: 'Treasury', address: '', pct: 90 },
      { label: 'Dev Fund', address: '', pct: 10 },
    ],
  });
}

function parseJsonOr<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const economicsRoute: FastifyPluginAsync = async (app) => {
  // ── POST /v1/governance/profiles ───────────────────────────────────────────
  app.post('/v1/governance/profiles', async (req, reply) => {
    const body = (req.body ?? {}) as { division?: string; answers?: unknown };
    const parsed = governanceQuestionsSchema.safeParse(body.answers ?? body);
    if (!parsed.success) {
      return reply.status(400).send({ ok: false, error: parsed.error.flatten() });
    }
    const profiles = solveGovernanceProfiles(parsed.data, body.division ?? 'dapp');
    return {
      ok: true,
      fiatCurrencies: FIAT_CURRENCIES,
      answers: parsed.data,
      profiles,
      recommendedProfileId: profiles.find((p) => p.recommended)?.id ?? 'balanced',
    };
  });

  // ── GET /v1/projects/:projectId/economics (all 5 Step 4 tabs + governance) ─
  app.get<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/economics',
    async (req) => {
      const db = getDb();
      const { projectId } = req.params;
      const row = (await db
        .select()
        .from(projectEconomics)
        .where(eq(projectEconomics.projectId, projectId))
        )[0];
      const secrets = (await db
        .select({
          provider: projectSecrets.provider,
          last4: projectSecrets.last4,
          updatedAt: projectSecrets.updatedAt,
        })
        .from(projectSecrets)
        .where(eq(projectSecrets.projectId, projectId))
        );

      const credentials: Record<string, { configured: true; last4: string; updatedAt: number }> = {};
      for (const s of secrets) {
        credentials[s.provider] = { configured: true, last4: s.last4, updatedAt: s.updatedAt };
      }

      if (!row) {
        return {
          ok: true,
          projectId,
          configured: false,
          division: 'dapp',
          profileId: 'balanced',
          revenue: revenueSchema.parse({}),
          payments: paymentsSchema.parse({}),
          assets: defaultAssets(),
          fees: defaultFees(),
          compliance: complianceSchema.parse({}),
          governance: solveGovernanceProfiles({}, 'dapp').find((p) => p.recommended),
          credentials,
        };
      }

      return {
        ok: true,
        projectId,
        configured: true,
        division: row.division,
        profileId: row.profileId,
        revenue: parseJsonOr(row.revenueJson, revenueSchema.parse({})),
        payments: parseJsonOr(row.paymentsJson, paymentsSchema.parse({})),
        assets: parseJsonOr(row.assetsJson, defaultAssets()),
        fees: parseJsonOr(row.feesJson, defaultFees()),
        compliance: parseJsonOr(row.complianceJson, complianceSchema.parse({})),
        governance: parseJsonOr(row.governanceJson, {}),
        credentials,
        updatedAt: row.updatedAt,
      };
    },
  );

  // ── PUT /v1/projects/:projectId/economics (all 5 Step 4 tabs + governance) ─
  app.put<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/economics',
    async (req, reply) => {
      const { projectId } = req.params;
      const rawBody = (req.body ?? {}) as Record<string, unknown>;
      const division = typeof rawBody.division === 'string' ? rawBody.division : 'dapp';

      // Non-dApp divisions (enterprise/govt/blockchain) remain strictly fiat/no-token here.
      if (division !== 'dapp') {
        const forbidden = findForbiddenTokenKey(rawBody);
        if (forbidden) {
          return reply.status(400).send({
            ok: false,
            code: 'NO_TOKEN_POLICY_VIOLATION',
            error: `Step 4 forbids token, gas, staking, slashing, treasury, or wallet fields for division '${division}' (found '${forbidden}').`,
          });
        }
      }

      const parsed = putEconomicsSchema.safeParse(rawBody);
      if (!parsed.success) {
        return reply.status(400).send({
          ok: false,
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message ?? 'Invalid economics payload.',
          details: parsed.error.flatten(),
        });
      }

      const db = getDb();
      const now = Date.now();
      const data = parsed.data;
      const actor = data.actor ?? 'studio';

      // Normalize settlementTime / gdprCompliant aliases from existing UI panels
      const paymentsClean: Record<string, unknown> = { ...(data.payments ?? paymentsSchema.parse({})) };
      if (typeof paymentsClean.settlementTime === 'string' && paymentsClean.settlementTime.trim()) {
        paymentsClean.settlementWindow = paymentsClean.settlementTime.trim();
      }
      const complianceClean: Record<string, unknown> = { ...(data.compliance ?? complianceSchema.parse({})) };
      if (typeof complianceClean.gdprCompliant === 'boolean') {
        complianceClean.gdprConsent = complianceClean.gdprCompliant;
      }

      // Encrypt and strip any payment/KYC apiKey so secrets NEVER persist in plain JSON or return to browser.
      const storedSecrets: string[] = [];

      if (typeof paymentsClean.apiKey === 'string' && paymentsClean.apiKey.trim()) {
        const provider = `payments:${String(paymentsClean.fiatProvider || 'stripe')}`;
        const enc = encryptSecret(paymentsClean.apiKey.trim());
        await db.insert(projectSecrets)
          .values({ projectId, provider, ...enc, updatedAt: now })
          .onConflictDoUpdate({
            target: [projectSecrets.projectId, projectSecrets.provider],
            set: { ...enc, updatedAt: now },
          })
          ;
        storedSecrets.push(provider);
      }
      delete paymentsClean.apiKey;

      if (typeof complianceClean.apiKey === 'string' && complianceClean.apiKey.trim()) {
        const provider = `compliance:${String(complianceClean.kycProvider || 'none')}`;
        const enc = encryptSecret(complianceClean.apiKey.trim());
        await db.insert(projectSecrets)
          .values({ projectId, provider, ...enc, updatedAt: now })
          .onConflictDoUpdate({
            target: [projectSecrets.projectId, projectSecrets.provider],
            set: { ...enc, updatedAt: now },
          })
          ;
        storedSecrets.push(provider);
      }
      delete complianceClean.apiKey;

      // Solve DCF governance profile
      const profiles = solveGovernanceProfiles(data.governanceAnswers ?? {}, data.division);
      const chosenProfile =
        (data.profileId ? profiles.find((p) => p.id === data.profileId) : undefined) ??
        profiles.find((p) => p.recommended) ??
        profiles[1];

      const revenueObj = data.revenue ?? revenueSchema.parse({});
      const assetsObj = data.assets ?? defaultAssets();
      const feesObj = data.fees ?? defaultFees();
      const splitTotalPct = feesObj.splits.reduce((sum, s) => sum + s.pct, 0);

      await db.insert(projectEconomics)
        .values({
          projectId,
          division: data.division,
          profileId: chosenProfile.id,
          revenueJson: JSON.stringify(revenueObj),
          paymentsJson: JSON.stringify(paymentsClean),
          assetsJson: JSON.stringify(assetsObj),
          feesJson: JSON.stringify(feesObj),
          complianceJson: JSON.stringify(complianceClean),
          governanceJson: JSON.stringify(chosenProfile),
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: projectEconomics.projectId,
          set: {
            division: data.division,
            profileId: chosenProfile.id,
            revenueJson: JSON.stringify(revenueObj),
            paymentsJson: JSON.stringify(paymentsClean),
            assetsJson: JSON.stringify(assetsObj),
            feesJson: JSON.stringify(feesObj),
            complianceJson: JSON.stringify(complianceClean),
            governanceJson: JSON.stringify(chosenProfile),
            updatedAt: now,
          },
        })
        ;

      await db.insert(moduleEvents)
        .values({
          projectId,
          moduleId: 'economics',
          action: 'economics.updated',
          actor,
          payloadJson: JSON.stringify({
            division: data.division,
            profileId: chosenProfile.id,
            currency: revenueObj.currency,
            fiatProvider: paymentsClean.fiatProvider,
            cryptoEnabled: paymentsClean.cryptoEnabled,
            cryptoTokens: paymentsClean.cryptoTokens,
            erc20Symbol: assetsObj.erc20?.symbol,
            nftSymbol: assetsObj.nft?.symbol,
            platformFee: feesObj.platformFee,
            splitCount: feesObj.splits.length,
            splitTotalPct,
            kycProvider: complianceClean.kycProvider,
            storedSecrets,
          }),
          createdAt: now,
        })
        ;

      const secrets = (await db
        .select({
          provider: projectSecrets.provider,
          last4: projectSecrets.last4,
          updatedAt: projectSecrets.updatedAt,
        })
        .from(projectSecrets)
        .where(eq(projectSecrets.projectId, projectId))
        );
      const credentials: Record<string, { configured: true; last4: string; updatedAt: number }> = {};
      for (const s of secrets) {
        credentials[s.provider] = { configured: true, last4: s.last4, updatedAt: s.updatedAt };
      }

      return {
        ok: true,
        projectId,
        division: data.division,
        profileId: chosenProfile.id,
        revenue: revenueObj,
        payments: paymentsClean,
        assets: assetsObj,
        fees: { ...feesObj, splitTotalPct },
        compliance: complianceClean,
        governance: chosenProfile,
        credentials,
        storedSecrets,
        updatedAt: now,
      };
    },
  );

  // ── POST /v1/projects/:projectId/economics/secrets (write-only vault) ──────
  app.post<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/economics/secrets',
    async (req, reply) => {
      const { projectId } = req.params;
      const parsed = putSecretSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ ok: false, error: parsed.error.flatten() });
      }
      const db = getDb();
      const now = Date.now();
      const enc = encryptSecret(parsed.data.value);
      await db.insert(projectSecrets)
        .values({ projectId, provider: parsed.data.provider, ...enc, updatedAt: now })
        .onConflictDoUpdate({
          target: [projectSecrets.projectId, projectSecrets.provider],
          set: { ...enc, updatedAt: now },
        })
        ;
      return reply.status(201).send({
        ok: true,
        projectId,
        provider: parsed.data.provider,
        configured: true,
        last4: enc.last4,
        updatedAt: now,
      });
    },
  );

  // ── DELETE /v1/projects/:projectId/economics/secrets/:provider ─────────────
  app.delete<{ Params: { projectId: string; provider: string } }>(
    '/v1/projects/:projectId/economics/secrets/:provider',
    async (req) => {
      const db = getDb();
      await db.delete(projectSecrets)
        .where(
          and(
            eq(projectSecrets.projectId, req.params.projectId),
            eq(projectSecrets.provider, req.params.provider),
          ),
        )
        ;
      return { ok: true, deleted: true, provider: req.params.provider };
    },
  );
};

export default economicsRoute;
