import { z } from 'zod';

/**
 * Step 1: Foundation Zod schemas (`name`, `division`, `projectType`, `visibility`,
 * `targetMode`, `legacyMode`, template selection, and chain posture).
 */

export const foundationChainDetailsSchema = z.object({
  consensus: z.string().max(64).default('DCF'),
  blockTimeSec: z.number().min(1).max(300).default(6),
  initialValidators: z.number().int().min(1).max(100).default(1),
  region: z.string().max(64).default('local'),
  historyRetentionDays: z.number().int().min(0).max(36500).default(365),
});

export const foundationSchema = z.object({
  name: z.string().trim().min(1).max(128),
  description: z.string().trim().max(1024).default(''),
  division: z.enum(['dapp', 'enterprise', 'govt', 'blockchain']).default('dapp'),
  projectType: z.enum(['dapp', 'blockchain']).default('dapp'),
  visibility: z.enum(['public', 'private']).default('public'),
  targetMode: z.enum(['existing_network', 'local_private', 'live_host']).default('existing_network'),
  legacyMode: z.enum(['none', 'existing']).default('none'),
  selectedTemplateIds: z.array(z.string().trim().min(1).max(128)).max(20).default([]),
  chainDetails: foundationChainDetailsSchema.default({}),
  actor: z.string().min(1).optional(),
});

export type FoundationInput = z.infer<typeof foundationSchema>;
