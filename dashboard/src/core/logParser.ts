// Reads llama-server's log lines. Each finished request prints three timing lines
// (llama.cpp tools/server/server-context.cpp, print_timings):
//   slot print_timing: id  0 | task 12 | prompt eval time =  812.40 ms /  1530 tokens (0.53 ms per token, 1883.27 tokens per second)
//   slot print_timing: id  0 | task 12 |        eval time = 9120.11 ms /   140 tokens (65.14 ms per token,   15.35 tokens per second)
//   slot print_timing: id  0 | task 12 |       total time = 9932.51 ms /  1670 tokens
import type { LogLevel, LogLine, RequestTiming } from './types';

const NUM = '([\\d.]+|nan|-?inf)';
const PREFIX = 'id\\s+(\\d+)\\s*\\|\\s*task\\s+(-?\\d+)\\s*\\|\\s*';
const PROMPT_RE = new RegExp(
  `${PREFIX}prompt eval time\\s*=\\s*${NUM}\\s*ms\\s*/\\s*(\\d+)\\s*tokens\\s*\\(\\s*${NUM}\\s*ms per token,\\s*${NUM}\\s*tokens per second\\)`,
  'i',
);
const EVAL_RE = new RegExp(
  `${PREFIX}eval time\\s*=\\s*${NUM}\\s*ms\\s*/\\s*(\\d+)\\s*tokens\\s*\\(\\s*${NUM}\\s*ms per token,\\s*${NUM}\\s*tokens per second\\)`,
  'i',
);
const TOTAL_RE = new RegExp(`${PREFIX}total time\\s*=\\s*${NUM}\\s*ms\\s*/\\s*(\\d+)\\s*tokens`, 'i');

function num(s: string | undefined): number {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

type Pending = Partial<RequestTiming> & { slot: number; task: number };

export class TimingCollector {
  private pending = new Map<string, Pending>();
  private done: RequestTiming[] = [];

  constructor(private readonly keep = 200, private readonly now: () => number = Date.now) {}

  /** Feed one log line. Returns a finished request when this line completes one. */
  feed(line: string): RequestTiming | null {
    let m = PROMPT_RE.exec(line);
    if (m) {
      const key = `${m[1]}:${m[2]}`;
      this.pending.set(key, {
        slot: num(m[1]),
        task: num(m[2]),
        promptMs: num(m[3]),
        promptTokens: num(m[4]),
        promptTps: num(m[6]),
      });
      return null;
    }
    m = EVAL_RE.exec(line);
    if (m) {
      const key = `${m[1]}:${m[2]}`;
      const p = this.pending.get(key) ?? { slot: num(m[1]), task: num(m[2]) };
      p.evalMs = num(m[3]);
      p.evalTokens = num(m[4]);
      p.evalTps = num(m[6]);
      this.pending.set(key, p);
      return null;
    }
    m = TOTAL_RE.exec(line);
    if (m) {
      const key = `${m[1]}:${m[2]}`;
      const p = this.pending.get(key);
      this.pending.delete(key);
      if (!p || p.evalMs === undefined) return null;
      const t: RequestTiming = {
        slot: p.slot,
        task: p.task,
        promptMs: p.promptMs ?? 0,
        promptTokens: p.promptTokens ?? 0,
        promptTps: p.promptTps ?? 0,
        evalMs: p.evalMs,
        evalTokens: p.evalTokens ?? 0,
        evalTps: p.evalTps ?? 0,
        totalMs: num(m[3]),
        totalTokens: num(m[4]),
        seenAt: this.now(),
      };
      this.done.push(t);
      if (this.done.length > this.keep) this.done.splice(0, this.done.length - this.keep);
      return t;
    }
    return null;
  }

  history(): RequestTiming[] {
    return [...this.done];
  }

  clear(): void {
    this.pending.clear();
    this.done = [];
  }
}

const TIMING_RE = /prompt eval time|\|\s*eval time|total time\s*=/i;
const REQUEST_RE = /\brequest:\s+(GET|POST|PUT|DELETE)\b|\blaunch_slot|\bslot release|new prompt|\bdone request\b/i;
const ERROR_RE = /(^|\s)E\s|\berror\b|\bfailed\b|\bfatal\b|\bexception\b|traceback/i;
const WARN_RE = /(^|\s)W\s|\bwarn(ing)?\b/i;

export function classify(text: string): LogLevel {
  if (TIMING_RE.test(text)) return 'timing';
  if (ERROR_RE.test(text)) return 'error';
  if (WARN_RE.test(text)) return 'warn';
  if (REQUEST_RE.test(text)) return 'request';
  return 'info';
}

export function toLogLines(texts: string[]): LogLine[] {
  return texts.map((text) => ({ text, level: classify(text) }));
}
