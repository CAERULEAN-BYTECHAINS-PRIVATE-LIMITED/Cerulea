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
});
