#!/usr/bin/env node
/**
 * NFR-020: Runs platform test suites and records commit-tagged results under test-results/.
 * A failing test is recorded and exits non-zero.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const resultsDir = path.join(root, 'test-results');
fs.mkdirSync(resultsDir, { recursive: true });

let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: root, encoding: 'utf8' }).trim();
} catch { /* ignore */ }

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const suites = [
  { name: 'apis', cwd: path.join(root, 'platform', 'apps', 'apis'), cmd: 'npm run typecheck && npm test' },
  { name: 'explorer', cwd: path.join(root, 'platform', 'apps', 'explorer'), cmd: 'npm run typecheck && npm test' },
  { name: 'dashboard', cwd: path.join(root, 'platform', 'apps', 'dashboard'), cmd: 'npm run typecheck && npm test' },
];

const report = {
  commit,
  timestamp: new Date().toISOString(),
  allPassed: true,
  suites: [],
};

for (const suite of suites) {
  const startedAt = Date.now();
  try {
    const output = execSync(suite.cmd, { cwd: suite.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    report.suites.push({
      name: suite.name,
      command: suite.cmd,
      status: 'passed',
      durationMs: Date.now() - startedAt,
      tail: output.split('\n').slice(-15).join('\n'),
    });
  } catch (err) {
    report.allPassed = false;
    const output = String(err?.stdout || '') + '\n' + String(err?.stderr || '');
    report.suites.push({
      name: suite.name,
      command: suite.cmd,
      status: 'failed',
      durationMs: Date.now() - startedAt,
      tail: output.split('\n').slice(-25).join('\n'),
    });
  }
}

const outPath = path.join(resultsDir, `${commit}-${stamp}.json`);
const latestPath = path.join(resultsDir, 'latest.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
fs.writeFileSync(latestPath, JSON.stringify(report, null, 2), 'utf8');
console.log(`Recorded test results to ${outPath} (allPassed=${report.allPassed}).`);
if (!report.allPassed) {
  process.exit(1);
}
