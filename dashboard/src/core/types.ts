// Shared shapes. The renderer imports these as types only.

export interface DashboardConfig {
  /** Only 127.0.0.1 or localhost are accepted. */
  host: string;
  port: number;
  /** llama-server's log file, which the dashboard tails. */
  logFile: string;
  /** Your local-ai repo, used as the working folder when starting the server. */
  repoDir: string;
  /** Script that starts llama-server (scripts/start-server.sh in the repo). */
  startScript: string;
  /** Model profile in the repo's config/models/ (file name without .env), passed to the start script as LOCAL_MODEL. Empty uses the repo's config/local.env. */
  model: string;
  /** Folder that holds one subfolder per agent (~/agents). */
  agentsDir: string;
  /** Agent to show first. Empty means the most recently active one. */
  agentId: string;
  /** The agent's Hermes log folder (~/agents/worker/.hermes/logs). */
  hermesLogsDir: string;
  /** Your everyday Hermes home (~/.hermes), shown as one more row in the agents view. */
  everydayHermesDir: string;
  /** Where install-services.sh puts its .plist files (~/Library/LaunchAgents). */
  launchAgentsDir: string;
  /** How often the window refreshes, in milliseconds. */
  pollMs: number;
}

export type ServerState = 'running' | 'loading' | 'stopped' | 'port-taken';

export interface SlotInfo {
  id: number;
  idTask: number;
  nCtx: number;
  processing: boolean;
  nDecoded: number;
}

export interface ServerStatus {
  state: ServerState;
  port: number;
  message?: string;
  model?: string;
  nCtx?: number;
  totalSlots?: number;
  build?: string;
  sleeping?: boolean;
  slots: SlotInfo[];
  /** Averages from /metrics, or null when the server runs without --metrics. */
  metrics: ServerMetrics | null;
  pid?: number;
  command?: string;
  rssBytes?: number;
}

export interface ServerMetrics {
  promptTokensPerSecond?: number;
  predictedTokensPerSecond?: number;
  promptTokensTotal?: number;
  predictedTokensTotal?: number;
  requestsProcessing?: number;
}

export interface RequestTiming {
  task: number;
  slot: number;
  promptMs: number;
  promptTokens: number;
  promptTps: number;
  evalMs: number;
  evalTokens: number;
  evalTps: number;
  totalMs?: number;
  totalTokens?: number;
  /** When the dashboard read the line (ms since epoch). */
  seenAt: number;
}

export type LogLevel = 'info' | 'warn' | 'error' | 'timing' | 'request';
export type LogSource = 'llama' | 'hermes';

export interface LogLine {
  text: string;
  level: LogLevel;
}

export interface LogBatch {
  source: LogSource;
  file: string | null;
  lines: LogLine[];
  /** True when the batch replaces what the window shows (first read or a new file). */
  reset: boolean;
  note?: string;
}

export interface Goal {
  number?: string;
  title: string;
  priority?: string;
  status?: string;
  body: string;
}

export interface AgentInfo {
  id: string;
  dir: string;
  goals: Goal[];
  progress: Record<string, string>;
  progressRaw: string;
  needsYou: string[];
  journal: { date: string; lines: string[] } | null;
  missing: string[];
}

/** One messaging service an agent's gateway is signed in to (Signal, Telegram, ...). */
export interface HerdChannel {
  name: string;
  /** Hermes's own word: connected, connecting, error, ... */
  state: string;
  connected: boolean;
  needsAttention: boolean;
  error?: string;
  updatedAt?: number;
}

/** One scheduled job (hermes cron). */
export interface HerdJob {
  id: string;
  name: string;
  schedule: string;
  paused: boolean;
  state: string;
  nextRunAt?: number;
  lastRunAt?: number;
  lastStatus?: string;
  lastError?: string;
  failureStreak: number;
  /** Messaging services the result is sent to. Empty means it stays in the agent's folder. */
  deliver: string[];
  /** Set when the job is pinned to a model; pinned jobs don't use the fallback chain. */
  model?: string;
  /** Run files kept in cron/output/. */
  runs: number;
}

export interface HerdProblem {
  level: 'warn' | 'error';
  text: string;
}

/** running: the gateway process is alive. crashed: its state file says running but the process is gone. never: it has not been started. */
export type GatewayState = 'running' | 'stopped' | 'crashed' | 'never';

export interface HerdAgent {
  id: string;
  kind: 'agent' | 'everyday';
  /** The folder the agent works in. Empty for the everyday Hermes. */
  workspace: string;
  hermesHome: string;
  hasHermes: boolean;
  gateway: GatewayState;
  pid?: number;
  gatewayUpdatedAt?: number;
  /** A turn or a scheduled run is in progress right now. */
  working: boolean;
  /** The step from PROGRESS.md. */
  step?: string;
  channels: HerdChannel[];
  jobs: HerdJob[];
  needsYou: number;
  openGoals: number;
  startsAtLogin: boolean;
  sandboxed: boolean;
  problems: HerdProblem[];
}

export interface SystemInfo {
  totalMemBytes: number;
  freeMemBytes: number;
  diskFreeBytes?: number;
  diskTotalBytes?: number;
}

export interface Snapshot {
  takenAt: number;
  server: ServerStatus;
  timings: RequestTiming[];
  system: SystemInfo;
  agents: string[];
  agent: AgentInfo | null;
  herd: HerdAgent[];
  agentsDirExists: boolean;
  config: {
    host: string;
    port: number;
    logFile: string;
    agentsDir: string;
    hermesLogsDir: string;
    startScriptExists: boolean;
    /** Model profile the Start button uses (from settings or the repo's config/local.env). */
    profile: string;
    configFile: string;
  };
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

/** What the preload script exposes to the window as window.dashboard. */
export interface DashboardApi {
  snapshot(): Promise<Snapshot>;
  start(): Promise<ActionResult>;
  stop(): Promise<ActionResult>;
  selectAgent(id: string): Promise<void>;
  /** Opens one agent's folder in Finder. */
  openWorkspace(id: string): Promise<string>;
  logHistory(source: LogSource): Promise<LogBatch>;
  onLog(cb: (batch: LogBatch) => void): () => void;
}
