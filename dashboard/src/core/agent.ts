// Reads an OpenBot agent's folder: GOALS.md, PROGRESS.md, NEEDS_YOU.md and journal/.
// The file layout follows docs/always-on-agent.md in the local-ai repo. Read only.
import { promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import type { AgentInfo, Goal } from './types';

const MAX_FILE = 256 * 1024;
const JOURNAL_RE = /^\d{4}-\d{2}-\d{2}\.md$/;

async function readCapped(path: string): Promise<string | null> {
  try {
    const fh = await fs.open(path, 'r');
    try {
      const { size } = await fh.stat();
      const buf = Buffer.alloc(Math.min(size, MAX_FILE));
      await fh.read(buf, 0, buf.length, 0);
      return buf.toString('utf8');
    } finally {
      await fh.close();
    }
  } catch {
    return null;
  }
}

export function safeAgentDir(agentsDir: string, id: string): string {
  if (!id || id === '.' || id === '..' || /[\\/]/.test(id) || id.includes('\0')) {
    throw new Error(`"${id}" isn't a folder name.`);
  }
  const base = resolve(agentsDir);
  const dir = resolve(base, id);
  if (!dir.startsWith(base + sep)) throw new Error('Agent folder is outside the agents folder.');
  return dir;
}

/** Agent folders, most recently active first. Hidden folders are skipped. */
export async function listAgents(agentsDir: string): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(agentsDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: Array<{ id: string; score: number; mtime: number }> = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const dir = join(agentsDir, e.name);
    let score = 0;
    let mtime = 0;
    for (const f of ['GOALS.md', 'PROGRESS.md', 'NEEDS_YOU.md']) {
      try {
        const st = await fs.stat(join(dir, f));
        score += 1;
        mtime = Math.max(mtime, st.mtimeMs);
      } catch {
        /* not there */
      }
    }
    if (!mtime) {
      try {
        mtime = (await fs.stat(dir)).mtimeMs;
      } catch {
        /* ignore */
      }
    }
    found.push({ id: e.name, score, mtime });
  }
  found.sort((a, b) => (b.score > 0 ? 1 : 0) - (a.score > 0 ? 1 : 0) || b.mtime - a.mtime);
  return found.map((f) => f.id);
}

export function parseGoals(md: string): Goal[] {
  const goals: Goal[] = [];
  const sections = md.split(/^##\s+/m).slice(1);
  for (const sec of sections) {
    const nl = sec.indexOf('\n');
    const header = (nl < 0 ? sec : sec.slice(0, nl)).trim();
    const body = (nl < 0 ? '' : sec.slice(nl + 1)).trim();
    const m = /^(?:(\d+)[.)]\s*)?(.*?)\s*(?:\(([^()]*)\))?\s*$/.exec(header);
    const goal: Goal = { title: (m?.[2] || header).trim(), body };
    if (m?.[1]) goal.number = m[1];
    for (const part of (m?.[3] ?? '').split(',')) {
      const kv = /^\s*(priority|status)\s*:\s*(.+?)\s*$/i.exec(part);
      if (kv?.[1] && kv[2]) {
        if (kv[1].toLowerCase() === 'priority') goal.priority = kv[2].toLowerCase();
        else goal.status = kv[2].toLowerCase();
      }
    }
    goals.push(goal);
  }
  return goals;
}

/** "key: value" lines. The routine also writes "starting: <step>" lines at the top; the newest wins. */
export function parseProgress(md: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of md.split('\n')) {
    const m = /^\s*[-*]?\s*([A-Za-z][A-Za-z ]{1,30}?)\s*:\s*(.+?)\s*$/.exec(raw);
    if (!m?.[1] || !m[2]) continue;
    const key = m[1].toLowerCase();
    if (!(key in out)) out[key] = m[2];
  }
  return out;
}

/** Open items in NEEDS_YOU.md: list items and "##" headings. Ticked items ("- [x]") are left out. */
export function parseNeedsYou(md: string): string[] {
  const items: string[] = [];
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (/^[-*+]\s*\[[xX]\]/.test(line)) continue;
    let m = /^[-*+]\s*(?:\[\s\]\s*)?(.+)$/.exec(line) ?? /^\d+[.)]\s+(.+)$/.exec(line);
    if (!m) m = /^##+\s+(.+)$/.exec(line);
    if (m?.[1]) items.push(m[1].trim());
  }
  return items;
}

export async function readAgent(agentsDir: string, id: string): Promise<AgentInfo> {
  const dir = safeAgentDir(agentsDir, id);
  const missing: string[] = [];
  const goalsMd = await readCapped(join(dir, 'GOALS.md'));
  const progressMd = await readCapped(join(dir, 'PROGRESS.md'));
  const needsMd = await readCapped(join(dir, 'NEEDS_YOU.md'));
  if (goalsMd === null) missing.push('GOALS.md');
  if (progressMd === null) missing.push('PROGRESS.md');
  if (needsMd === null) missing.push('NEEDS_YOU.md');

  let journal: AgentInfo['journal'] = null;
  try {
    const days = (await fs.readdir(join(dir, 'journal'))).filter((n) => JOURNAL_RE.test(n)).sort();
    const latest = days.at(-1);
    if (latest) {
      const text = (await readCapped(join(dir, 'journal', latest))) ?? '';
      journal = {
        date: latest.replace(/\.md$/, ''),
        lines: text.split('\n').map((l) => l.trim()).filter(Boolean).slice(-50),
      };
    }
  } catch {
    missing.push('journal/');
  }

  return {
    id,
    dir,
    goals: goalsMd ? parseGoals(goalsMd) : [],
    progress: progressMd ? parseProgress(progressMd) : {},
    progressRaw: progressMd ?? '',
    needsYou: needsMd ? parseNeedsYou(needsMd) : [],
    journal,
    missing,
  };
}
