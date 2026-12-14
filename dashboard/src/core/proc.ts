// Finds which process listens on a port and how much memory it uses, with macOS's
// own lsof and ps. Commands run with execFile (no shell), so nothing is interpolated.
import { execFile } from 'node:child_process';

export type Runner = (cmd: string, args: string[]) => Promise<{ stdout: string; code: number }>;

/** Apps opened from the Dock get a short PATH; add the usual Homebrew and system folders. */
export function fullPath(existing = process.env.PATH ?? ''): string {
  const extra = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'];
  const parts = existing.split(':').filter(Boolean);
  for (const p of extra) if (!parts.includes(p)) parts.push(p);
  return parts.join(':');
}

export const defaultRunner: Runner = (cmd, args) =>
  new Promise((resolve) => {
    execFile(cmd, args, { timeout: 3000, env: { ...process.env, PATH: fullPath() } }, (err, stdout) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException).code === 'number' ? Number((err as NodeJS.ErrnoException).code) : 1) : 0;
      resolve({ stdout: String(stdout ?? ''), code });
    });
  });

export interface Listener {
  pid: number;
  command: string;
}

/** Parses `lsof -F pc` output: lines starting with p (pid) and c (command). */
export function parseLsof(out: string): Listener[] {
  const res: Listener[] = [];
  let pid = 0;
  for (const line of out.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('c') && pid) {
      if (!res.some((r) => r.pid === pid)) res.push({ pid, command: line.slice(1) });
    }
  }
  return res;
}

export async function findListener(port: number, run: Runner = defaultRunner): Promise<Listener | null> {
  // +c 0 asks for the full command name; lsof cuts it to 9 characters otherwise.
  const { stdout } = await run('lsof', ['-nP', '+c', '0', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc']);
  return parseLsof(stdout)[0] ?? null;
}

export async function processCommand(pid: number, run: Runner = defaultRunner): Promise<string> {
  const { stdout } = await run('ps', ['-o', 'command=', '-p', String(pid)]);
  return stdout.trim();
}

/** Resident memory in bytes (ps reports kilobytes). */
export async function residentBytes(pid: number, run: Runner = defaultRunner): Promise<number | undefined> {
  const { stdout } = await run('ps', ['-o', 'rss=', '-p', String(pid)]);
  const kb = Number(stdout.trim());
  return Number.isFinite(kb) && kb > 0 ? kb * 1024 : undefined;
}

export function isLlamaServer(command: string): boolean {
  return /(^|\/|\s)llama-server(\s|$)/.test(command);
}
