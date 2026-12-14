// Follows a growing log file, like `tail -f`, by checking its size on a timer.
// Polling works the same for files that are replaced, truncated or not there yet.
import { promises as fs } from 'node:fs';

export interface TailOptions {
  /** How much of the end of the file to read at first. */
  initialBytes?: number;
  pollMs?: number;
  /** Largest chunk read in one go, so a huge burst can't freeze the app. */
  maxChunk?: number;
}

export type TailEvent =
  | { kind: 'lines'; lines: string[]; reset: boolean }
  | { kind: 'missing' };

export async function readTail(path: string, bytes: number): Promise<string[]> {
  const fh = await fs.open(path, 'r');
  try {
    const { size } = await fh.stat();
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    await fh.read(buf, 0, buf.length, start);
    let lines = buf.toString('utf8').split(/\r?\n/);
    if (start > 0) lines = lines.slice(1); // first line is probably cut off
    return lines.filter((l) => l.length > 0);
  } finally {
    await fh.close();
  }
}

export class FileTail {
  private offset = -1;
  private partial = '';
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private wasMissing = false;
  private readonly initialBytes: number;
  private readonly pollMs: number;
  private readonly maxChunk: number;

  constructor(readonly path: string, private readonly onEvent: (e: TailEvent) => void, opts: TailOptions = {}) {
    this.initialBytes = opts.initialBytes ?? 128 * 1024;
    this.pollMs = opts.pollMs ?? 500;
    this.maxChunk = opts.maxChunk ?? 1024 * 1024;
  }

  start(): void {
    if (this.timer) return;
    void this.check();
    this.timer = setInterval(() => void this.check(), this.pollMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One check of the file. Exposed for tests. */
  async check(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      let size: number;
      try {
        size = (await fs.stat(this.path)).size;
      } catch {
        if (!this.wasMissing) this.onEvent({ kind: 'missing' });
        this.wasMissing = true;
        this.offset = -1;
        return;
      }
      if (this.offset < 0 || size < this.offset) {
        // First read, the file came back, or it was truncated or replaced.
        const lines = await readTail(this.path, this.initialBytes);
        this.offset = size;
        this.partial = '';
        this.wasMissing = false;
        this.onEvent({ kind: 'lines', lines, reset: true });
        return;
      }
      if (size === this.offset) return;
      const len = Math.min(size - this.offset, this.maxChunk);
      const fh = await fs.open(this.path, 'r');
      try {
        const buf = Buffer.alloc(len);
        await fh.read(buf, 0, len, this.offset);
        this.offset += len;
        const parts = (this.partial + buf.toString('utf8')).split(/\r?\n/);
        this.partial = parts.pop() ?? '';
        const lines = parts.filter((l) => l.length > 0);
        if (lines.length) this.onEvent({ kind: 'lines', lines, reset: false });
      } finally {
        await fh.close();
      }
    } finally {
      this.busy = false;
    }
  }
}

/** Newest file ending in .log in a folder, or null. Used for Hermes's log folder. */
export async function newestLogFile(dir: string): Promise<string | null> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return null;
  }
  let best: { path: string; mtime: number } | null = null;
  for (const name of names) {
    if (!name.endsWith('.log')) continue;
    const path = `${dir}/${name}`;
    try {
      const st = await fs.stat(path);
      if (st.isFile() && (!best || st.mtimeMs > best.mtime)) best = { path, mtime: st.mtimeMs };
    } catch {
      /* file vanished between readdir and stat */
    }
  }
  return best?.path ?? null;
}
