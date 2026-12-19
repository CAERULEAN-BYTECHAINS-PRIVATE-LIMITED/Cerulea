import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('BLP-024: Blueprint schema parity across Studio, APIs, and Chain crate', () => {
  it('ships byte-identical blueprint.schema.json copies in all three locations', () => {
    const frontendDir = process.cwd();
    const repoRoot = path.resolve(frontendDir, '..', '..', '..');

    const studioSchema = fs.readFileSync(
      path.join(repoRoot, 'platform', 'apps', 'frontend', 'src', 'schema', 'blueprint.schema.json'),
      'utf8',
    );
    const apisSchema = fs.readFileSync(
      path.join(repoRoot, 'platform', 'apps', 'apis', 'src', 'schema', 'blueprint.schema.json'),
      'utf8',
    );
    const chainSchema = fs.readFileSync(
      path.join(repoRoot, 'cerulea-blueprint', 'schema', 'blueprint.schema.json'),
      'utf8',
    );

    expect(studioSchema.length).toBeGreaterThan(1000);
    expect(studioSchema).toBe(apisSchema);
    expect(studioSchema).toBe(chainSchema);
  });
});
