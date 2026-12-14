// Puts together everything the window shows in one refresh.
import { promises as fs, existsSync } from 'node:fs';
import { freemem, homedir, totalmem } from 'node:os';
import { listAgents, readAgent } from './agent';
import { readHerd } from './herd';
import { getServerStatus, type FetchLike } from './llama';
import { defaultRunner, findListener, processCommand, residentBytes, type Runner } from './proc';
import type { DashboardConfig, RequestTiming, Snapshot, SystemInfo } from './types';

export interface SnapshotDeps {
  fetchImpl?: FetchLike;
  run?: Runner;
  timings: () => RequestTiming[];
  configFile: string;
}

export async function systemInfo(): Promise<SystemInfo> {
  const info: SystemInfo = { totalMemBytes: totalmem(), freeMemBytes: freemem() };
  try {
    const s = await fs.statfs(homedir());
    info.diskFreeBytes = s.bavail * s.bsize;
    info.diskTotalBytes = s.blocks * s.bsize;
  } catch {
    /* statfs isn't available everywhere */
  }
  return info;
}

export async function buildSnapshot(cfg: DashboardConfig, agentId: string, deps: SnapshotDeps): Promise<Snapshot> {
  const run = deps.run ?? defaultRunner;
  const [server, system, agents, herd] = await Promise.all([
    getServerStatus(cfg.host, cfg.port, deps.fetchImpl),
    systemInfo(),
    listAgents(cfg.agentsDir),
    readHerd(cfg).catch(() => []),
  ]);

  // Who owns the port, and how much memory llama-server holds.
  try {
    const l = await findListener(cfg.port, run);
    if (l) {
      server.pid = l.pid;
      server.command = (await processCommand(l.pid, run)) || l.command;
      server.rssBytes = await residentBytes(l.pid, run);
      if (server.state === 'stopped') {
        server.state = 'port-taken';
        server.message = `Port ${cfg.port} is in use by ${l.command}.`;
      }
    }
  } catch {
    /* lsof or ps missing: memory just won't show */
  }

  const chosen = agents.includes(agentId) ? agentId : agents.includes(cfg.agentId) ? cfg.agentId : agents[0];
  let agent = null;
  if (chosen) {
    try {
      agent = await readAgent(cfg.agentsDir, chosen);
    } catch {
      agent = null;
    }
  }

  return {
    takenAt: Date.now(),
    server,
    timings: deps.timings(),
    system,
    agents,
    agent,
    herd,
    agentsDirExists: existsSync(cfg.agentsDir),
    config: {
      host: cfg.host,
      port: cfg.port,
      logFile: cfg.logFile,
      agentsDir: cfg.agentsDir,
      hermesLogsDir: cfg.hermesLogsDir,
      startScriptExists: existsSync(cfg.startScript),
      profile: cfg.model,
      configFile: deps.configFile,
    },
  };
}
