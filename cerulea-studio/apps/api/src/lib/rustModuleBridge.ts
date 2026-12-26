import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function resolveBridgeBinary(): { cmd: string; prefixArgs: string[]; target: string } | null {
  const repoRoot = path.resolve(process.cwd(), '../../..');
  const candidates = [
    path.join(repoRoot, 'target', 'release', 'cerulea-module-bridge.exe'),
    path.join(repoRoot, 'target', 'debug', 'cerulea-module-bridge.exe'),
    path.join(repoRoot, 'target', 'release', 'cerulea-module-bridge'),
    path.join(repoRoot, 'target', 'debug', 'cerulea-module-bridge'),
  ];

  for (const bin of candidates) {
    if (fs.existsSync(bin)) {
      if (process.platform === 'win32' && !bin.endsWith('.exe')) {
        const wslPath = bin.replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`).replace(/\\/g, '/');
        return { cmd: 'wsl', prefixArgs: ['-e', wslPath], target: bin };
      }
      return { cmd: bin, prefixArgs: [], target: bin };
    }
  }
  return null;
}

export async function runModuleBridge<T>(args: string[]): Promise<{ ok: true; data: T; binary: string } | { ok: false; error: string }> {
  const resolved = resolveBridgeBinary();
  if (!resolved) {
    return {
      ok: false,
      error: 'cerulea-module-bridge is not compiled yet. Run `cargo build -p cerulea-tools --bin cerulea-module-bridge` in WSL.',
    };
  }
  try {
    const { stdout } = await execFileAsync(resolved.cmd, [...resolved.prefixArgs, ...args], {
      timeout: 15_000,
    });
    const parsed = JSON.parse(stdout.trim()) as T;
    return { ok: true, data: parsed, binary: resolved.target };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? String(err) };
  }
}
