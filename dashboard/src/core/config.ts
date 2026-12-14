// Settings live in ~/.config/local-ai-dashboard/config.json. Every key is optional.
// The port and model profile default to the repo's own config/local.env (or
// local.env.example), the same file its scripts read, so the two never disagree.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { assertLocalHost, assertPort } from './localUrl';
import type { DashboardConfig } from './types';

export function configPath(home = homedir()): string {
  return join(home, '.config', 'local-ai-dashboard', 'config.json');
}

export function defaults(home = homedir()): DashboardConfig {
  const repoDir = join(home, 'local-ai');
  return {
    host: '127.0.0.1',
    port: 8080,
    logFile: join(repoDir, 'llama-server.log'),
    repoDir,
    startScript: join(repoDir, 'scripts', 'start-server.sh'),
    model: '',
    agentsDir: join(home, 'agents'),
    agentId: '',
    hermesLogsDir: join(home, 'agents', 'worker', '.hermes', 'logs'),
    everydayHermesDir: join(home, '.hermes'),
    launchAgentsDir: join(home, 'Library', 'LaunchAgents'),
    pollMs: 2000,
  };
}

function expand(p: string, home: string): string {
  return p === '~' ? home : p.startsWith('~/') ? join(home, p.slice(2)) : p;
}

const STRING_KEYS = ['host', 'logFile', 'repoDir', 'startScript', 'model', 'agentsDir', 'agentId', 'hermesLogsDir', 'everydayHermesDir', 'launchAgentsDir'] as const;

export function mergeConfig(base: DashboardConfig, raw: unknown, home = homedir()): DashboardConfig {
  const cfg = { ...base };
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const k of STRING_KEYS) {
    const v = o[k];
    if (typeof v === 'string') cfg[k] = k === 'host' || k === 'agentId' ? v : expand(v, home);
  }
  // When only repoDir changes, keep the log and script inside it.
  if (typeof o.repoDir === 'string') {
    if (typeof o.logFile !== 'string') cfg.logFile = join(cfg.repoDir, 'llama-server.log');
    if (typeof o.startScript !== 'string') cfg.startScript = join(cfg.repoDir, 'scripts', 'start-server.sh');
  }
  if (o.port !== undefined) cfg.port = Number(o.port);
  if (o.pollMs !== undefined) cfg.pollMs = Math.max(500, Number(o.pollMs) || base.pollMs);
  assertLocalHost(cfg.host);
  assertPort(cfg.port);
  return cfg;
}

/** Profile names are file names in config/models/, so no slashes or dots-only names. */
export function isProfileName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name);
}

/**
 * Reads PORT and LOCAL_MODEL from the repo's config/local.env, or local.env.example
 * when there's no local.env, exactly as scripts/lib.sh does. Only plain KEY=value
 * lines are read; nothing is run.
 */
export function readRepoEnv(repoDir: string): { port?: number; model?: string } {
  for (const name of ['local.env', 'local.env.example']) {
    const file = join(repoDir, 'config', name);
    if (!existsSync(file)) continue;
    const out: { port?: number; model?: string } = {};
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = /^\s*(PORT|LOCAL_MODEL)=["']?([^"'\s#]*)["']?\s*(#.*)?$/.exec(line);
      if (!m || !m[2]) continue;
      if (m[1] === 'PORT' && /^\d+$/.test(m[2])) out.port = Number(m[2]);
      if (m[1] === 'LOCAL_MODEL' && isProfileName(m[2])) out.model = m[2];
    }
    return out;
  }
  return {};
}

/** Reads the settings file, the repo's config/local.env, then LAD_* environment variables (handy for testing). */
export function loadConfig(home = homedir(), env: NodeJS.ProcessEnv = process.env): DashboardConfig {
  let cfg = defaults(home);
  const file = env.LAD_CONFIG ? expand(env.LAD_CONFIG, home) : configPath(home);
  let raw: Record<string, unknown> = {};
  if (existsSync(file)) {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object') raw = parsed as Record<string, unknown>;
  }
  cfg = mergeConfig(cfg, raw, home);
  // Port and model not set in the dashboard's own settings come from the repo.
  const repo = readRepoEnv(env.LAD_REPO_DIR ? expand(env.LAD_REPO_DIR, home) : cfg.repoDir);
  const fromRepo: Record<string, unknown> = {};
  if (raw.port === undefined && repo.port !== undefined) fromRepo.port = repo.port;
  if (typeof raw.model !== 'string' && repo.model) fromRepo.model = repo.model;
  cfg = mergeConfig(cfg, fromRepo, home);
  const fromEnv: Record<string, unknown> = {};
  if (env.LAD_PORT) fromEnv.port = env.LAD_PORT;
  if (env.LAD_MODEL) fromEnv.model = env.LAD_MODEL;
  if (env.LAD_REPO_DIR) fromEnv.repoDir = env.LAD_REPO_DIR;
  if (env.LAD_LOG_FILE) fromEnv.logFile = env.LAD_LOG_FILE;
  if (env.LAD_AGENTS_DIR) fromEnv.agentsDir = env.LAD_AGENTS_DIR;
  if (env.LAD_HERMES_LOGS) fromEnv.hermesLogsDir = env.LAD_HERMES_LOGS;
  if (env.LAD_EVERYDAY_HERMES) fromEnv.everydayHermesDir = env.LAD_EVERYDAY_HERMES;
  if (env.LAD_LAUNCH_AGENTS) fromEnv.launchAgentsDir = env.LAD_LAUNCH_AGENTS;
  return mergeConfig(cfg, fromEnv, home);
}
