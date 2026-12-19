#!/usr/bin/env node
/**
 * SEC-011 / SEC-012 / SEC-013:
 * Runs the proving command of every control in security/controls.json,
 * writes evidence under security/evidence/<ID>/last-run.txt,
 * rewrites security/CONTROLS.md, and exits non-zero if any control holds no evidence.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const controlsPath = path.join(root, 'security', 'controls.json');
const controlsMdPath = path.join(root, 'security', 'CONTROLS.md');

const skipCargo = process.argv.includes('--skip-cargo');
const register = JSON.parse(fs.readFileSync(controlsPath, 'utf8'));
const stamp = new Date().toISOString();
let currentCommit = 'unknown';
try {
  currentCommit = execSync('git rev-parse --short HEAD', { cwd: root, encoding: 'utf8' }).trim();
} catch { /* ignore */ }

const results = [];
let missingOrFailed = 0;

for (const ctrl of register.controls) {
  const evDir = path.join(root, ctrl.evidence_dir);
  fs.mkdirSync(evDir, { recursive: true });
  const runFile = path.join(evDir, 'last-run.txt');

  const isChainOrBash = ctrl.proving_command.startsWith('cargo ') || ctrl.proving_command.startsWith('bash ');
  if (skipCargo && isChainOrBash) {
    const existing = fs.existsSync(runFile) ? fs.readFileSync(runFile, 'utf8').trim() : '';
    const status = existing ? 'PASS (cached)' : 'MISSING';
    if (!existing) missingOrFailed++;
    results.push({ ...ctrl, status });
    continue;
  }

  try {
    const output = execSync(ctrl.proving_command, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    fs.writeFileSync(
      runFile,
      `Control: ${ctrl.id}\nCommit: ${currentCommit}\nTimestamp: ${stamp}\nCommand: ${ctrl.proving_command}\nStatus: PASS\n---\n${output.slice(-2000)}\n`,
      'utf8'
    );
    results.push({ ...ctrl, status: 'PASS' });
  } catch (err) {
    const out = String(err?.stdout || '') + '\n' + String(err?.stderr || '');
    fs.writeFileSync(
      runFile,
      `Control: ${ctrl.id}\nCommit: ${currentCommit}\nTimestamp: ${stamp}\nCommand: ${ctrl.proving_command}\nStatus: FAIL\n---\n${out.slice(-2000)}\n`,
      'utf8'
    );
    missingOrFailed++;
    results.push({ ...ctrl, status: 'FAIL' });
  }
}

const lines = [
  '# Cerulea Security Controls Register',
  '',
  `> ${register.statement}`,
  `> Last evidence run: ${stamp} (commit \`${currentCommit}\`)`,
  '',
  '| ID | Title | Scope | Commit | ISO 27001 / 27017 / 27018 / NIST 800-53r5 | Proving Command | Last Run | Evidence |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...results.map((r) => {
    const stds = `${r.standards.iso_27001} / ${r.standards.iso_27017} / ${r.standards.iso_27018} / ${r.standards.sp_800_53_rev5}`;
    return `| ${r.id} | ${r.title} | ${r.scope} | \`${r.implementing_commit}\` | ${stds} | \`${r.proving_command}\` | ${r.status} | \`${r.evidence_dir}\` |`;
  }),
  '',
];

fs.writeFileSync(controlsMdPath, lines.join('\n'), 'utf8');
console.log(`Updated ${controlsMdPath} (${results.length} controls, missingOrFailed=${missingOrFailed}).`);
if (missingOrFailed > 0) {
  process.exit(1);
}
