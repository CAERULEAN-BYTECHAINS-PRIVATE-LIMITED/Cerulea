import { z } from 'zod';

/**
 * Step 3: Data Schema, Access Roles, Permissions, and Logic validation.
 */

export const schemaFieldSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(64),
  type: z.string().trim().min(1).max(32).default('String'),
  storage: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .default('database'),
  onChain: z.boolean().optional(),
  required: z.boolean().optional(),
  unique: z.boolean().optional(),
  private: z.boolean().optional(),
  defaultValue: z.unknown().optional(),
});

export const schemaEntitySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(64),
  moduleId: z.string().max(128).optional(),
  description: z.string().max(512).optional(),
  fields: z.array(schemaFieldSchema).max(200).default([]),
});

export const projectSchemaPayload = z.object({
  entities: z.array(schemaEntitySchema).max(200).default([]),
  roles: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
  permissions: z.array(z.record(z.string(), z.unknown())).max(500).default([]),
  logic: z.array(z.record(z.string(), z.unknown())).max(500).default([]),
  actor: z.string().min(1).optional(),
});

export interface SchemaStorageSummary {
  entityCount: number;
  fieldCount: number;
  onChainFields: number;
  databaseFields: number;
  ipfsFields: number;
  privateFields: number;
  onChainEntities: string[];
}

export function summarizeSchemaStorage(
  entities: Array<{ name: string; fields: Array<{ storage?: string; onChain?: boolean; private?: boolean }> }>,
): SchemaStorageSummary {
  let fieldCount = 0;
  let onChainFields = 0;
  let databaseFields = 0;
  let ipfsFields = 0;
  let privateFields = 0;
  const onChainEntities: string[] = [];

  for (const entity of entities) {
    let hasOnChain = false;
    for (const f of entity.fields ?? []) {
      fieldCount++;
      const s = String(f.storage ?? 'database').toLowerCase();
      if (f.private) privateFields++;
      if (f.onChain === true || s === 'on-chain' || s === 'onchain') {
        onChainFields++;
        hasOnChain = true;
      } else if (s === 'ipfs' || s === 'decentralized') {
        ipfsFields++;
      } else {
        databaseFields++;
      }
    }
    if (hasOnChain) onChainEntities.push(entity.name);
  }

  return {
    entityCount: entities.length,
    fieldCount,
    onChainFields,
    databaseFields,
    ipfsFields,
    privateFields,
    onChainEntities,
  };
}
