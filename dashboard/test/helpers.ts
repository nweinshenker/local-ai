import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tempDir(prefix = 'lad-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

// Lines in the format llama.cpp prints (server-common.h SLT_INF + print_timings).
export function timingLines(task: number, p: { ms: number; n: number; tps: number }, e: { ms: number; n: number; tps: number }, prefix = ''): string[] {
  const perTok = (ms: number, n: number) => (n ? ms / n : 0).toFixed(2);
  return [
    `${prefix}slot print_timing: id  0 | task ${task} | prompt eval time = ${p.ms.toFixed(2).padStart(10)} ms / ${String(p.n).padStart(5)} tokens (${perTok(p.ms, p.n).padStart(8)} ms per token, ${p.tps.toFixed(2).padStart(8)} tokens per second)`,
    `${prefix}slot print_timing: id  0 | task ${task} |        eval time = ${e.ms.toFixed(2).padStart(10)} ms / ${String(e.n).padStart(5)} tokens (${perTok(e.ms, e.n).padStart(8)} ms per token, ${e.tps.toFixed(2).padStart(8)} tokens per second)`,
    `${prefix}slot print_timing: id  0 | task ${task} |       total time = ${(p.ms + e.ms).toFixed(2).padStart(10)} ms / ${String(p.n + e.n).padStart(5)} tokens`,
  ];
}
