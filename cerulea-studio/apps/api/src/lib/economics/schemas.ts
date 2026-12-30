import { z } from 'zod';

/**
 * Step 4 Economics Zod schemas matched 1:1 to all 5 consumer dApp UI panels:
 *   1. Monetization / Revenue (`step3-DappRevenue.tsx`)
 *   2. Payments (`step3-DappPayments.tsx`)
 *   3. Assets (`step3-DappAssets.tsx`)
 *   4. Fees & Splits (`step3-DappFees.tsx`)
 *   5. Compliance (`step3-DappCompliance.tsx`)
 */

export const FIAT_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'INR', 'SGD', 'AED', 'JPY', 'CAD', 'AUD',
] as const;

export const DAPP_CURRENCIES = [
  ...FIAT_CURRENCIES,
  'ETH', 'USDC', 'USDT', 'DAI',
] as const;

const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

/** Disallowed chain-level token/gas/staking/slashing keys for non-dApp divisions. */
const FORBIDDEN_NON_DAPP_KEYS = new Set([
  'tokenomics',
  'nativetoken',
  'gas',
  'gasfee',
  'basefee',
  'burnpct',
  'staking',
  'slashing',
  'doublesignslash',
  'downtimeslash',
  'token',
  'tokens',
  'treasury',
  'treasurywallet',
  'walletaddress',
  'cryptotokens',
  'cryptoenabled',
  'feesplits',
  'splits',
  'erc20',
  'nft',
]);

export function findForbiddenTokenKey(value: unknown, prefix = ''): string | null {
  if (!value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findForbiddenTokenKey(value[i], `${prefix}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const norm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = prefix ? `${prefix}.${k}` : k;
    if (FORBIDDEN_NON_DAPP_KEYS.has(norm)) return path;
    const nested = findForbiddenTokenKey(v, path);
    if (nested) return nested;
  }
  return null;
}

export const revenueTierSchema = z.object({
  name: z.string().min(1).max(64),
  monthly: z.number().min(0),
  annual: z.number().min(0),
  limit: z.string().max(128).default(''),
});

export const revenueSchema = z.object({
  modes: z.array(z.string().max(32)).max(10).default([]),
  billingModel: z
    .enum(['free', 'subscription', 'usage', 'metered', 'hybrid', 'one-time', 'one_time'])
    .default('hybrid'),
  currency: z.enum(DAPP_CURRENCIES).default('USD'),
  trialDays: z.number().int().min(0).max(365).default(14),
  meteredRate: z.number().min(0).default(0),
  meteredUnit: z.string().max(64).default('request'),
  meteredCap: z.number().min(0).default(0),
  tiers: z.array(revenueTierSchema).max(12).default([]),
});

export const paymentsSchema = z
  .object({
    fiatEnabled: z.boolean().default(true),
    fiatProvider: z
      .string()
      .transform((s) => s.trim().toLowerCase())
      .pipe(z.enum(['none', 'stripe', 'razorpay', 'paddle', 'adyen']))
      .default('stripe'),
    checkoutMode: z.enum(['hosted', 'embedded', 'invoice']).default('hosted'),
    checkoutTheme: z
      .string()
      .transform((s) => s.trim().toLowerCase())
      .pipe(z.enum(['light', 'dark', 'auto']))
      .default('dark'),
    settlementWindow: z.string().max(32).default('T+2'),
    settlementTime: z.string().max(32).optional(),
    successUrl: z.string().max(512).default(''),
    cancelUrl: z.string().max(512).default(''),
    cryptoEnabled: z.boolean().default(false),
    cryptoTokens: z
      .array(z.string().trim().min(1).max(16).transform((s) => s.toUpperCase()))
      .max(20)
      .default(['USDC', 'ETH']),
    treasury: z.string().trim().max(128).default(''),
    apiKey: z.string().max(512).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.treasury && !EVM_ADDRESS_RE.test(val.treasury)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['treasury'],
        message: 'Treasury wallet address must be a valid 0x EVM address (42 characters).',
      });
    }
    if (val.cryptoEnabled && val.cryptoTokens.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['cryptoTokens'],
        message: 'Select at least one accepted crypto token when Crypto Payments is enabled.',
      });
    }
  });

export const erc20AssetSchema = z.object({
  name: z.string().trim().min(1).max(64).default('Governance Token'),
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(16)
    .transform((s) => s.toUpperCase())
    .default('GOV'),
  supply: z.number().min(0).default(10000000),
  mintable: z.boolean().default(true),
  burnable: z.boolean().default(true),
  blacklist: z.boolean().default(false),
});

export const nftAssetSchema = z.object({
  name: z.string().trim().min(1).max(64).default('Membership Pass'),
  symbol: z
    .string()
    .trim()
    .min(1)
    .max(16)
    .transform((s) => s.toUpperCase())
    .default('PASS'),
  supply: z.number().int().min(0).default(5000),
  price: z.number().min(0).default(0),
  metadataStorage: z
    .enum(['ipfs', 'arweave', 'centralized', 'onchain', 'http'])
    .default('ipfs'),
  soulbound: z.boolean().default(false),
  royaltyEnforcement: z
    .enum(['standard', 'marketplace', 'hard', 'operator_filter', 'none'])
    .default('standard'),
  reveal: z.boolean().default(false),
});

export const assetsSchema = z.object({
  erc20: erc20AssetSchema.default({}),
  nft: nftAssetSchema.default({}),
});

export const feeSplitRecipientSchema = z.object({
  label: z.string().trim().min(1).max(64),
  address: z.string().trim().max(128).default(''),
  pct: z.number().min(0).max(100),
});

export const feesSchema = z
  .object({
    platformFee: z.number().min(0).max(100).default(2.5),
    referralFee: z.number().min(0).max(100).default(1.0),
    minPayout: z.number().min(0).default(50),
    payoutSchedule: z
      .string()
      .transform((s) => s.trim().toLowerCase())
      .pipe(z.enum(['daily', 'weekly', 'biweekly', 'monthly', 'manual']))
      .default('weekly'),
    chargebackMode: z
      .string()
      .transform((s) => s.trim().toLowerCase())
      .pipe(z.enum(['manual', 'deduct', 'block', 'auto_deduct', 'hold']))
      .default('manual'),
    splits: z.array(feeSplitRecipientSchema).max(20).default([]),
  })
  .superRefine((val, ctx) => {
    if (val.platformFee + val.referralFee > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['platformFee'],
        message: 'Platform fee + referral fee cannot exceed 100%.',
      });
    }
    const totalSplitPct = val.splits.reduce((sum, s) => sum + s.pct, 0);
    if (totalSplitPct > 100.0001) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['splits'],
        message: `Split recipient percentages sum to ${totalSplitPct.toFixed(2)}%, which exceeds 100%.`,
      });
    }
    for (let i = 0; i < val.splits.length; i++) {
      const addr = val.splits[i].address;
      if (addr && !EVM_ADDRESS_RE.test(addr)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['splits', i, 'address'],
          message: `Split recipient '${val.splits[i].label}' has an invalid 0x EVM wallet address.`,
        });
      }
    }
  });

const geoBlockItemSchema = z
  .union([
    z.string().trim().length(2),
    z.object({ code: z.string().trim().length(2), label: z.string().optional() }),
  ])
  .transform((item) => (typeof item === 'string' ? item.toUpperCase() : item.code.toUpperCase()));

export const complianceSchema = z.object({
  kycProvider: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.enum(['none', 'sumsub', 'persona', 'parallel', 'onfido', 'veriff']))
    .default('none'),
  kycLevel: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.enum(['none', 'basic', 'liveness', 'strict', 'enhanced', 'institutional']))
    .default('none'),
  accessMode: z.enum(['allowlist', 'invite', 'nft-gate', 'token-gate']).optional(),
  approvalFlow: z.enum(['auto', 'manual', 'admin']).optional(),
  requireWalletSignature: z.boolean().optional(),
  geoBlock: z.array(geoBlockItemSchema).max(100).default([]),
  gdprConsent: z.boolean().default(true),
  gdprCompliant: z.boolean().optional(),
  termsUrl: z.string().max(512).default(''),
  privacyUrl: z.string().max(512).default(''),
  apiKey: z.string().max(512).optional(),
});
