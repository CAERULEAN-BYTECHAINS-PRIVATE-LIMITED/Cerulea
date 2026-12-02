import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';

const execFileAsync = promisify(execFile);

export function toBridgePosixPath(targetPath: string): string {
  if (process.platform === 'win32') {
    return '/mnt/' + targetPath[0].toLowerCase() + targetPath.slice(2).replace(/\\/g, '/');
  }
  return targetPath;
}

export function getBridgeRunner(args: string[]): { cmd: string; cmdArgs: string[]; cwd: string } {
  const repoRoot = path.resolve(process.cwd(), '..', '..', '..');
  const explicitBin = process.env.CERULEA_API_BRIDGE_BIN;
  if (explicitBin) {
    return { cmd: explicitBin, cmdArgs: args, cwd: repoRoot };
  }

  const posixRoot = toBridgePosixPath(repoRoot);
  const quoted = args.map((a) => `'${a.replace(/'/g, "'\\''")}'`).join(' ');
  const releaseBin = `${posixRoot}/target/release/cerulea-api-bridge`;
  const debugBin = `${posixRoot}/target/debug/cerulea-api-bridge`;
  const script = `cd '${posixRoot}' && if [ -x '${releaseBin}' ]; then '${releaseBin}' ${quoted}; elif [ -x '${debugBin}' ]; then '${debugBin}' ${quoted}; else cargo run -q -p cerulea-tools --bin cerulea-api-bridge -- ${quoted}; fi`;

  if (process.platform === 'win32') {
    return { cmd: 'wsl', cmdArgs: ['-e', 'bash', '-lc', script], cwd: repoRoot };
  }
  return { cmd: 'bash', cmdArgs: ['-lc', script], cwd: repoRoot };
}

export async function runCeruleaBridge<T = Record<string, any>>(
  args: string[],
  timeoutMs = 120_000
): Promise<{ parsed: T; stderr?: string }> {
  const { cmd, cmdArgs, cwd } = getBridgeRunner(args);
  const { stdout, stderr } = await execFileAsync(cmd, cmdArgs, { cwd, timeout: timeoutMs });
  const line = stdout.trim().split('\n').pop() || '';
  const parsed = JSON.parse(line) as T;
  return { parsed, stderr: stderr?.trim() || undefined };
}
