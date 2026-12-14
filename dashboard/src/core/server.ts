// Start and stop llama-server. Start runs your repo's scripts/start-server.sh with
// the dashboard's port and model profile, sending its output to the log file. Stop only ever signals a
// process whose command is llama-server, so the other program on port 8080 is safe.
import { spawn } from 'node:child_process';
import { promises as fs, constants as fsc } from 'node:fs';
import { join } from 'node:path';
import { isProfileName } from './config';
import { assertPort } from './localUrl';
import { defaultRunner, findListener, fullPath, isLlamaServer, processCommand, type Runner } from './proc';
import type { ActionResult, DashboardConfig } from './types';

export interface ControlDeps {
  run?: Runner;
  spawnImpl?: typeof spawn;
  kill?: (pid: number, signal: NodeJS.Signals) => void;
  sleep?: (ms: number) => Promise<void>;
  isAlive?: (pid: number) => boolean;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const realAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export async function startServer(cfg: DashboardConfig, deps: ControlDeps = {}): Promise<ActionResult> {
  assertPort(cfg.port);
  const run = deps.run ?? defaultRunner;
  const existing = await findListener(cfg.port, run);
  if (existing) {
    const cmd = (await processCommand(existing.pid, run)) || existing.command;
    return isLlamaServer(cmd)
      ? { ok: true, message: `llama-server is already running on port ${cfg.port}.` }
      : { ok: false, message: `Port ${cfg.port} is in use by ${existing.command} (pid ${existing.pid}). Pick another port in the settings file.` };
  }
  try {
    await fs.access(cfg.startScript, fsc.R_OK);
  } catch {
    return { ok: false, message: `Couldn't find ${cfg.startScript}. Run git pull in your local-ai repo, or set startScript in the settings file.` };
  }

  if (cfg.model) {
    const known = isProfileName(cfg.model)
      ? await fs.access(join(cfg.repoDir, 'config', 'models', `${cfg.model}.env`), fsc.R_OK).then(() => true, () => false)
      : false;
    if (!known) {
      return { ok: false, message: `There's no model profile named "${cfg.model}" in config/models/. Check "model" in the settings file.` };
    }
  }

  const fh = await fs.open(cfg.logFile, 'a');
  try {
    await fh.write(`\n=== llama-server started from the dashboard at ${new Date().toISOString()} on port ${cfg.port}${cfg.model ? ` with ${cfg.model}` : ''} ===\n`);
    const child = (deps.spawnImpl ?? spawn)('/bin/bash', [cfg.startScript], {
      cwd: cfg.repoDir,
      // LOCAL_MODEL picks a profile from config/models/; without it the script uses config/local.env.
      env: { ...process.env, PATH: fullPath(), PORT: String(cfg.port), ...(cfg.model ? { LOCAL_MODEL: cfg.model } : {}) },
      detached: true, // keeps running if you close the dashboard
      stdio: ['ignore', fh.fd, fh.fd],
    });
    child.on('error', () => undefined);
    child.unref();
    return { ok: true, message: `Starting llama-server on port ${cfg.port}. Loading the model takes a few seconds.` };
  } finally {
    await fh.close();
  }
}

export async function stopServer(cfg: DashboardConfig, deps: ControlDeps = {}): Promise<ActionResult> {
  assertPort(cfg.port);
  const run = deps.run ?? defaultRunner;
  const kill = deps.kill ?? ((pid, sig) => process.kill(pid, sig));
  const sleep = deps.sleep ?? realSleep;
  const alive = deps.isAlive ?? realAlive;

  const listener = await findListener(cfg.port, run);
  if (!listener) return { ok: true, message: `Nothing is listening on port ${cfg.port}, so there's nothing to stop.` };
  const cmd = await processCommand(listener.pid, run);
  if (!isLlamaServer(cmd)) {
    return { ok: false, message: `Port ${cfg.port} belongs to ${listener.command} (pid ${listener.pid}), not llama-server, so I left it alone.` };
  }
  // SIGTERM is what Ctrl-C's cousin sends: llama-server shuts down cleanly and frees its memory.
  kill(listener.pid, 'SIGTERM');
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    if (!alive(listener.pid)) return { ok: true, message: 'llama-server stopped, and its memory is free again.' };
  }
  return { ok: false, message: `llama-server (pid ${listener.pid}) is still shutting down. Check again in a few seconds.` };
}
