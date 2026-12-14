// The herd: every agent on this Mac in one list. For each one it answers four
// questions from files Hermes already writes: is it running, where does it work,
// when does it run next, and which messaging services is it connected to.
//
// Read only. It reads gateway_state.json, cron/jobs.json, the names of the run
// files in cron/output/, the agent's goal files and its launchd .plist. It never
// opens .env, auth.json or config.yaml, so no token or phone number is read.
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { listAgents, parseGoals, parseNeedsYou, parseProgress, readCapped, safeAgentDir } from './agent';
import type { HerdAgent, HerdChannel, HerdJob, HerdProblem } from './types';

export const EVERYDAY_ID = 'everyday';
/** The gateway ticks its schedule every 60 seconds; this long without a tick means it's stuck. */
const TICK_STALE_MS = 5 * 60 * 1000;
/** Delivery targets that aren't a messaging service. */
const NOT_A_CHANNEL = new Set(['', 'local', 'origin', 'none', 'silent']);

export interface HerdDeps {
  /** True when a process with this pid exists. */
  isAlive?: (pid: number) => boolean;
  now?: () => number;
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: it exists but belongs to someone else.
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}
function time(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : undefined;
}
async function readJson(path: string): Promise<Record<string, unknown> | null> {
  const text = await readCapped(path);
  if (text === null) return null;
  try {
    return obj(JSON.parse(text));
  } catch {
    return null;
  }
}

/** "signal:+1555…" or "telegram, local" → the services named, without the address after the colon. */
export function deliveryChannels(deliver: unknown): string[] {
  const parts = Array.isArray(deliver) ? deliver : typeof deliver === 'string' ? deliver.split(',') : [];
  const out: string[] = [];
  for (const p of parts) {
    if (typeof p !== 'string') continue;
    const name = p.trim().split(':')[0]!.trim().toLowerCase();
    if (!NOT_A_CHANNEL.has(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

export function parseChannels(state: Record<string, unknown> | null): HerdChannel[] {
  const out: HerdChannel[] = [];
  for (const [name, raw] of Object.entries(obj(state?.platforms))) {
    const p = obj(raw);
    const s = str(p.state) ?? 'unknown';
    const ch: HerdChannel = { name, state: s, connected: s === 'connected', needsAttention: p.needs_attention === true };
    const err = str(p.error_message) ?? str(p.error_code);
    if (err) ch.error = err.slice(0, 200);
    const at = time(p.updated_at);
    if (at) ch.updatedAt = at;
    out.push(ch);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function parseJobs(file: Record<string, unknown> | null): HerdJob[] {
  const jobs = Array.isArray(file?.jobs) ? file.jobs : [];
  const out: HerdJob[] = [];
  for (const raw of jobs.slice(0, 100)) {
    const j = obj(raw);
    const id = str(j.id);
    if (!id) continue;
    const state = str(j.state) ?? 'scheduled';
    const job: HerdJob = {
      id,
      name: str(j.name) ?? id,
      schedule: str(j.schedule_display) ?? str(obj(j.schedule).display) ?? '',
      paused: j.enabled === false || state === 'paused' || !!j.paused_at,
      state,
      failureStreak: typeof j.failure_streak === 'number' ? j.failure_streak : 0,
      deliver: deliveryChannels(j.deliver),
      runs: 0,
    };
    const next = time(j.next_run_at);
    if (next) job.nextRunAt = next;
    const last = time(j.last_run_at);
    if (last) job.lastRunAt = last;
    const status = str(j.last_status);
    if (status) job.lastStatus = status;
    const err = str(j.last_error) ?? str(j.last_delivery_error);
    if (err) job.lastError = err.slice(0, 200);
    const model = str(j.model);
    if (model) job.model = model;
    out.push(job);
  }
  return out;
}

async function countRuns(hermesHome: string, jobId: string): Promise<number> {
  if (!/^[A-Za-z0-9_-]+$/.test(jobId)) return 0;
  try {
    return (await fs.readdir(join(hermesHome, 'cron', 'output', jobId))).filter((n) => n.endsWith('.md')).length;
  } catch {
    return 0;
  }
}

async function mtime(path: string): Promise<number | undefined> {
  try {
    return (await fs.stat(path)).mtimeMs;
  } catch {
    return undefined;
  }
}

/** Whether install-services.sh set this agent to start at login, and whether inside its sandbox. */
async function readService(launchAgentsDir: string, id: string): Promise<Pick<HerdAgent, 'startsAtLogin' | 'sandboxed'>> {
  const text = await readCapped(join(launchAgentsDir, `local-ai.agent-${id}.plist`));
  if (text === null) return { startsAtLogin: false, sandboxed: false };
  return { startsAtLogin: true, sandboxed: text.includes(`agent-sandbox-${id}`) };
}

/** The rule checks. Each one is a plain comparison of two facts, so the same files always give the same list. */
export function findProblems(a: Omit<HerdAgent, 'problems'>, tickAt: number | undefined, now: number): HerdProblem[] {
  const out: HerdProblem[] = [];
  const active = a.jobs.filter((j) => !j.paused);
  if (a.gateway === 'crashed') {
    out.push({ level: 'error', text: 'The gateway stopped without shutting down. Its schedules and messages are off until it restarts.' });
  } else if (a.gateway !== 'running' && active.length) {
    out.push({ level: 'warn', text: `Not running, so ${active.length === 1 ? `"${active[0]!.name}" won't` : `${active.length} schedules won't`} fire.` });
  }
  if (a.gateway === 'running') {
    if (active.length && tickAt !== undefined && now - tickAt > TICK_STALE_MS) {
      out.push({ level: 'error', text: `The schedule hasn't ticked for ${Math.round((now - tickAt) / 60000)} minutes.` });
    }
    for (const c of a.channels) {
      if (c.needsAttention) out.push({ level: 'error', text: `${c.name} needs you${c.error ? `: ${c.error}` : '.'}` });
      else if (!c.connected) out.push({ level: 'warn', text: `${c.name} is ${c.state}${c.error ? `: ${c.error}` : '.'}` });
    }
    const connected = new Set(a.channels.filter((c) => c.connected).map((c) => c.name));
    for (const j of active) {
      for (const d of j.deliver) {
        if (!connected.has(d)) out.push({ level: 'warn', text: `"${j.name}" delivers to ${d}, which isn't connected here.` });
      }
    }
  }
  for (const j of active) {
    if (j.failureStreak >= 2) out.push({ level: 'error', text: `"${j.name}" failed ${j.failureStreak} times in a row${j.lastError ? `: ${j.lastError}` : '.'}` });
    else if (j.lastStatus && j.lastStatus !== 'ok') out.push({ level: 'warn', text: `"${j.name}" last ended "${j.lastStatus}"${j.lastError ? `: ${j.lastError}` : '.'}` });
  }
  return out;
}

async function readHermesHome(hermesHome: string, deps: HerdDeps) {
  const isAlive = deps.isAlive ?? pidAlive;
  const state = await readJson(join(hermesHome, 'gateway_state.json'));
  const jobs = parseJobs(await readJson(join(hermesHome, 'cron', 'jobs.json')));
  for (const j of jobs) j.runs = await countRuns(hermesHome, j.id);

  let gateway: HerdAgent['gateway'] = 'never';
  const pid = typeof state?.pid === 'number' ? state.pid : undefined;
  if (state) {
    const says = str(state.gateway_state) ?? 'stopped';
    const alive = pid !== undefined && isAlive(pid);
    gateway = says === 'running' || says === 'starting' ? (alive ? 'running' : 'crashed') : 'stopped';
  }
  const activeAgents = typeof state?.active_agents === 'number' ? state.active_agents : 0;
  return {
    hasHermes: (await mtime(hermesHome)) !== undefined,
    gateway,
    pid: gateway === 'running' ? pid : undefined,
    gatewayUpdatedAt: time(state?.updated_at),
    working: gateway === 'running' && (activeAgents > 0 || (state?.active_work !== null && state?.active_work !== undefined) || jobs.some((j) => j.state === 'running')),
    channels: parseChannels(state),
    jobs,
    tickAt: await mtime(join(hermesHome, 'cron', 'ticker_heartbeat')),
  };
}

export interface HerdPaths {
  agentsDir: string;
  /** Your everyday Hermes (~/.hermes). Shown as its own row when the folder exists. */
  everydayHermesDir: string;
  launchAgentsDir: string;
}

export async function readHerd(paths: HerdPaths, deps: HerdDeps = {}): Promise<HerdAgent[]> {
  const now = (deps.now ?? Date.now)();
  const herd: HerdAgent[] = [];

  for (const id of await listAgents(paths.agentsDir)) {
    const dir = safeAgentDir(paths.agentsDir, id);
    const hermesHome = join(dir, '.hermes');
    const h = await readHermesHome(hermesHome, deps);
    const goalsMd = await readCapped(join(dir, 'GOALS.md'));
    const progress = parseProgress((await readCapped(join(dir, 'PROGRESS.md'))) ?? '');
    const { tickAt, ...rest } = h;
    const base: Omit<HerdAgent, 'problems'> = {
      id,
      kind: 'agent',
      workspace: dir,
      hermesHome,
      ...rest,
      needsYou: parseNeedsYou((await readCapped(join(dir, 'NEEDS_YOU.md'))) ?? '').length,
      openGoals: parseGoals(goalsMd ?? '').filter((g) => g.status !== 'done').length,
      ...(await readService(paths.launchAgentsDir, id)),
    };
    const step = progress['starting'] ?? progress['next step'] ?? progress['last step'];
    if (step) base.step = step.slice(0, 160);
    herd.push({ ...base, problems: findProblems(base, tickAt, now) });
  }

  // The everyday Hermes has no workspace folder of its own: it works wherever you start it.
  const e = await readHermesHome(paths.everydayHermesDir, deps);
  if (e.hasHermes) {
    const { tickAt, ...rest } = e;
    const base: Omit<HerdAgent, 'problems'> = {
      id: EVERYDAY_ID, kind: 'everyday', workspace: '', hermesHome: paths.everydayHermesDir, ...rest,
      needsYou: 0, openGoals: 0, startsAtLogin: false, sandboxed: false,
    };
    herd.push({ ...base, problems: findProblems(base, tickAt, now) });
  }
  return herd;
}
