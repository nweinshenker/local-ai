// Electron main process. It does all reading (files, lsof, 127.0.0.1) and hands
// plain data to a sandboxed window that has no Node access and can't reach the network.
import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { safeAgentDir } from '../core/agent';
import { configPath, loadConfig } from '../core/config';
import { TimingCollector, toLogLines } from '../core/logParser';
import { redact } from '../core/redact';
import { startServer, stopServer } from '../core/server';
import { buildSnapshot } from '../core/snapshot';
import { FileTail, newestLogFile } from '../core/tail';
import type { DashboardConfig, LogBatch, LogSource } from '../core/types';

let cfg: DashboardConfig;
let win: BrowserWindow | null = null;
let selectedAgent = '';
const timings = new TimingCollector(200);
const history: Record<LogSource, LogBatch> = {
  llama: { source: 'llama', file: null, lines: [], reset: true },
  hermes: { source: 'hermes', file: null, lines: [], reset: true },
};
const MAX_LINES = 2000;

function send(batch: LogBatch): void {
  const h = history[batch.source];
  h.file = batch.file;
  h.note = batch.note;
  h.lines = batch.reset ? [...batch.lines] : [...h.lines, ...batch.lines];
  if (h.lines.length > MAX_LINES) h.lines = h.lines.slice(-MAX_LINES);
  win?.webContents.send('log', batch);
}

function startLlamaTail(): FileTail {
  const tail = new FileTail(cfg.logFile, (e) => {
    if (e.kind === 'missing') {
      send({ source: 'llama', file: cfg.logFile, lines: [], reset: true, note: `No log yet at ${cfg.logFile}. It appears once llama-server starts.` });
      return;
    }
    if (e.reset) timings.clear();
    for (const l of e.lines) timings.feed(l);
    send({ source: 'llama', file: cfg.logFile, lines: toLogLines(e.lines.map(redact)), reset: e.reset });
  });
  tail.start();
  return tail;
}

/** The selected agent's own Hermes logs when it has some, otherwise the folder from settings. */
function hermesLogsDir(): string {
  try {
    const dir = join(safeAgentDir(cfg.agentsDir, selectedAgent), '.hermes', 'logs');
    if (existsSync(dir)) return dir;
  } catch {
    /* no agent selected */
  }
  return cfg.hermesLogsDir;
}

/** Hermes may start a new log file; follow whichever .log in the logs folder changed last. */
function startHermesTail(): () => void {
  let tail: FileTail | null = null;
  const pick = async () => {
    const dir = hermesLogsDir();
    const file = await newestLogFile(dir);
    if (file === tail?.path) return;
    tail?.stop();
    tail = null;
    if (!file) {
      send({ source: 'hermes', file: null, lines: [], reset: true, note: `No .log files in ${dir} yet.` });
      return;
    }
    tail = new FileTail(file, (e) => {
      if (e.kind === 'missing') return;
      send({ source: 'hermes', file, lines: toLogLines(e.lines.map(redact)), reset: e.reset });
    });
    tail.start();
  };
  void pick();
  const timer = setInterval(() => void pick(), 5000);
  return () => {
    clearInterval(timer);
    tail?.stop();
  };
}

function lockDown(): void {
  // The window may load only the app's own files. Everything else is cancelled,
  // so a link in a log line or a goal file can't open a web page inside the app.
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok = details.url.startsWith('file://') || details.url.startsWith('devtools://');
    cb({ cancel: !ok });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-navigate', (ev) => ev.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 980,
    minHeight: 640,
    title: 'Local AI',
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  void win.loadFile(join(__dirname, '..', '..', '..', 'web', 'renderer', 'index.html'));
  win.on('closed', () => (win = null));

  const shot = process.env.LAD_SCREENSHOT;
  if (shot) {
    // Used by scripts/demo.mjs to save a picture of the window, then quit.
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        if (process.env.LAD_SCREENSHOT_VIEW === 'server') {
          await win!.webContents.executeJavaScript(`document.querySelector('[data-view="server"]').click()`);
          await new Promise((r) => setTimeout(r, 300));
        }
        const img = await win!.webContents.capturePage();
        writeFileSync(shot, img.toPNG());
        app.quit();
      }, Number(process.env.LAD_SCREENSHOT_DELAY ?? 4000));
    });
  }
}

// Chromium checks Google's servers for component updates on its own. Turn that and
// other background requests off, so the only network traffic is to 127.0.0.1.
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('no-pings');

app.whenReady().then(() => {
  cfg = loadConfig();
  selectedAgent = cfg.agentId;
  lockDown();

  ipcMain.handle('snapshot', () =>
    buildSnapshot(cfg, selectedAgent, { timings: () => timings.history(), configFile: process.env.LAD_CONFIG ?? configPath() }),
  );
  ipcMain.handle('start', () => startServer(cfg));
  ipcMain.handle('stop', () => stopServer(cfg));
  ipcMain.handle('select-agent', (_e, id: unknown) => {
    if (typeof id === 'string') selectedAgent = id;
  });
  ipcMain.handle('open-workspace', (_e, id: unknown) => {
    // Only a folder directly inside the agents folder; safeAgentDir refuses anything else.
    if (typeof id !== 'string') return 'Not an agent.';
    try {
      return shell.openPath(safeAgentDir(cfg.agentsDir, id));
    } catch (e) {
      return (e as Error).message;
    }
  });
  ipcMain.handle('log-history', (_e, source: unknown) => history[source === 'hermes' ? 'hermes' : 'llama']);
  ipcMain.handle('open-folder', (_e, which: unknown) => {
    // Opens a folder in Finder. Only the configured folders, never a path from the window.
    const dir = which === 'agents' ? cfg.agentsDir : which === 'hermes' ? cfg.hermesLogsDir : cfg.repoDir;
    return shell.openPath(dir);
  });

  const llamaTail = startLlamaTail();
  const stopHermes = startHermesTail();
  app.on('before-quit', () => {
    llamaTail.stop();
    stopHermes();
  });
  createWindow();
});

app.on('window-all-closed', () => app.quit());
