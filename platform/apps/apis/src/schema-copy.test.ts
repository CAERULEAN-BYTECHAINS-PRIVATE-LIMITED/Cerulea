import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Blueprint schema copies', () => {
  it('ships byte-identical definitions to the API and Studio', async () => {
    const packageFile = resolve(process.cwd(), '../../packages/blueprint-schema/src/index.ts');
    const apiFile = resolve(process.cwd(), 'src/schema/blueprint-schema.ts');
    const studioFile = resolve(process.cwd(), '../frontend/src/lib/blueprint-schema.ts');
    const [canonical, api, studio] = await Promise.all([
      readFile(packageFile),
      readFile(apiFile),
      readFile(studioFile),
    ]);
    expect(api.equals(canonical), 'Cerulea APIs schema differs from the shared package').toBe(true);
    expect(studio.equals(canonical), 'Studio schema differs from the shared package').toBe(true);
  });

  it('keeps the three blueprint.schema.json copies byte-identical across the chain crate, APIs, and Studio', async () => {
    const chainJsonFile = resolve(process.cwd(), '../../../cerulea-blueprint/schema/blueprint.schema.json');
    const apiJsonFile = resolve(process.cwd(), 'src/schema/blueprint.schema.json');
    const studioJsonFile = resolve(process.cwd(), '../frontend/src/schema/blueprint.schema.json');
    const [chainJson, apiJson, studioJson] = await Promise.all([
      readFile(chainJsonFile),
      readFile(apiJsonFile),
      readFile(studioJsonFile),
    ]);
    expect(apiJson.equals(chainJson), 'Cerulea APIs blueprint.schema.json differs from cerulea-blueprint/schema/blueprint.schema.json').toBe(true);
    expect(studioJson.equals(chainJson), 'Studio blueprint.schema.json differs from cerulea-blueprint/schema/blueprint.schema.json').toBe(true);
  });
});
