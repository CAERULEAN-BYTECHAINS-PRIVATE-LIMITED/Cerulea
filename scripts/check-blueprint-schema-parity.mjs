#!/usr/bin/env node
/**
 * SRS BLP-024: Proves every copy of blueprint.schema.json across the
 * chain crate, content bundle, Cerulea APIs, and Studio frontend is
 * byte-identical.
 *
 * Exits 0 on 100% parity, 1 if any copy is missing or drifts.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const sourceRel = 'cerulea-blueprint/schema/blueprint.schema.json';
const copiesRel = [
  'content/schema/blueprint.schema.json',
  'cerulea-studio/apps/api/schema/blueprint.schema.json',
  'cerulea-studio/apps/frontend/schema/blueprint.schema.json',
];

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

const sourcePath = path.join(root, sourceRel);
if (!fs.existsSync(sourcePath)) {
  console.error(`[FAIL] Missing source schema: ${sourceRel}`);
  process.exit(1);
}

const sourceHash = sha256(sourcePath);
const sourceDoc = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const version = sourceDoc?.['x-cerulea']?.schemaVersion ?? 'unknown';

console.log(`[SOURCE] ${sourceRel} (v${version}) sha256=${sourceHash}`);

let failed = false;
for (const rel of copiesRel) {
  const fullPath = path.join(root, rel);
  if (!fs.existsSync(fullPath)) {
    console.error(`[FAIL] Missing copy: ${rel}`);
    failed = true;
    continue;
  }
  const h = sha256(fullPath);
  if (h !== sourceHash) {
    console.error(`[FAIL] Drift detected: ${rel} sha256=${h}`);
    failed = true;
  } else {
    console.log(`[PASS] ${rel} sha256=${h}`);
  }
}

if (failed) {
  console.error('\nBLP-024 parity check FAILED.');
  process.exit(1);
}

console.log(`\nBLP-024 parity check PASSED (${copiesRel.length + 1}/${copiesRel.length + 1} byte-identical, v${version}).`);
