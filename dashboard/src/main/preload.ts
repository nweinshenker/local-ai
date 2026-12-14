// The only bridge between the window and the main process. The window gets these
// functions and nothing else: no Node, no file access, no network.
import { contextBridge, ipcRenderer } from 'electron';
import type { DashboardApi, LogBatch, LogSource } from '../core/types';

const api: DashboardApi & { openFolder(which: 'repo' | 'agents' | 'hermes'): Promise<string> } = {
  snapshot: () => ipcRenderer.invoke('snapshot'),
  start: () => ipcRenderer.invoke('start'),
  stop: () => ipcRenderer.invoke('stop'),
  selectAgent: (id: string) => ipcRenderer.invoke('select-agent', id),
  openWorkspace: (id: string) => ipcRenderer.invoke('open-workspace', id),
  logHistory: (source: LogSource) => ipcRenderer.invoke('log-history', source),
  openFolder: (which) => ipcRenderer.invoke('open-folder', which),
  onLog: (cb: (b: LogBatch) => void) => {
    const handler = (_e: unknown, b: LogBatch) => cb(b);
    ipcRenderer.on('log', handler);
    return () => ipcRenderer.removeListener('log', handler);
  },
};

contextBridge.exposeInMainWorld('dashboard', api);
