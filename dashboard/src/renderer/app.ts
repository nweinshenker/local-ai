// The window. It only shows data from window.dashboard (see preload.ts) and builds
// every element with textContent, so text from logs or goal files is never run as HTML.
import type { AgentInfo, DashboardApi, HerdAgent, HerdJob, LogBatch, LogLine, LogSource, RequestTiming, Snapshot } from '../core/types';

declare global {
  interface Window {
    dashboard: DashboardApi & { openFolder(which: 'repo' | 'agents' | 'hermes'): Promise<string> };
  }
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const GB = 1024 ** 3;
const MAX_SHOWN = 1500;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function fmt(n: number | undefined, digits = 1): string {
  if (n === undefined || !Number.isFinite(n)) return '–';
  return n >= 100 ? Math.round(n).toLocaleString() : n.toFixed(digits);
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

// ---------- header and cards ----------

const STATE_TEXT: Record<string, string> = {
  running: 'llama-server is running',
  loading: 'llama-server is loading the model',
  stopped: 'llama-server is stopped',
  'port-taken': 'Another program is using the port',
};

let lastSnap: Snapshot | null = null;

function renderHeader(s: Snapshot): void {
  const srv = s.server;
  $('state-dot').className = `dot ${srv.state}`;
  $('state-text').textContent = srv.state === 'running' ? STATE_TEXT.running! : srv.message ?? STATE_TEXT[srv.state] ?? '';
  const facts = $('facts');
  facts.replaceChildren();
  const add = (k: string, v: string | undefined) => {
    if (!v) return;
    const f = el('span', 'fact');
    f.append(`${k} `, el('b', undefined, v));
    facts.append(f);
  };
  add('Address', `${s.config.host}:${s.config.port}`);
  // The repo serves every model under the alias "local", so show the file name when we have it.
  add('Model', srv.model && srv.model !== 'local' ? srv.model : undefined);
  add('Profile', s.config.profile || undefined);
  add('Context', srv.nCtx ? `${(srv.nCtx / 1024).toFixed(0)}K tokens` : undefined);
  add('Slots', srv.totalSlots ? String(srv.totalSlots) : undefined);
  add('pid', srv.pid ? String(srv.pid) : undefined);
  if (srv.sleeping) add('State', 'sleeping');
  if (!s.config.startScriptExists) add('Start script', 'not found, run git pull');

  const running = srv.state === 'running' || srv.state === 'loading';
  ($('btn-start') as HTMLButtonElement).disabled = running || srv.state === 'port-taken' || !s.config.startScriptExists;
  ($('btn-start') as HTMLButtonElement).title = s.config.startScriptExists ? 'Runs scripts/start-server.sh from your local-ai repo' : 'scripts/start-server.sh not found. Run git pull in ~/local-ai.';
  ($('btn-stop') as HTMLButtonElement).disabled = !running;
}

function renderCards(s: Snapshot): void {
  const t = s.timings;
  const last = t.at(-1);
  const recent = t.slice(-10);
  const avg = (f: (x: RequestTiming) => number) => (recent.length ? recent.reduce((a, x) => a + f(x), 0) / recent.length : undefined);

  $('prefill').textContent = fmt(last?.promptTps);
  $('decode').textContent = fmt(last?.evalTps);
  if (last) {
    $('prefill-meta').textContent = `${last.promptTokens.toLocaleString()} tokens in ${(last.promptMs / 1000).toFixed(1)}s · avg ${fmt(avg((x) => x.promptTps))}`;
    $('decode-meta').textContent = `${last.evalTokens.toLocaleString()} tokens in ${(last.evalMs / 1000).toFixed(1)}s · avg ${fmt(avg((x) => x.evalTps))}`;
  } else if (s.server.metrics?.predictedTokensPerSecond) {
    $('prefill').textContent = fmt(s.server.metrics.promptTokensPerSecond);
    $('decode').textContent = fmt(s.server.metrics.predictedTokensPerSecond);
    $('prefill-meta').textContent = 'Average from /metrics';
    $('decode-meta').textContent = 'Average from /metrics';
  }

  const busy = s.server.slots.find((x) => x.processing);
  if (s.server.state !== 'running') {
    $('now').textContent = s.server.state === 'loading' ? 'Loading' : 'Off';
    $('now-meta').textContent = s.server.state === 'loading' ? 'Model is loading into memory' : '';
  } else if (busy) {
    $('now').textContent = 'Working';
    $('now-meta').textContent = `Task ${busy.idTask} · ${busy.nDecoded.toLocaleString()} tokens written so far`;
  } else {
    $('now').textContent = 'Idle';
    $('now-meta').textContent = last ? `Last request finished ${ago(last.seenAt)}` : 'Waiting for a request';
  }

  const total = s.system.totalMemBytes;
  const rss = s.server.rssBytes;
  const used = total - s.system.freeMemBytes;
  $('mem').textContent = rss ? (rss / GB).toFixed(1) : (used / GB).toFixed(1);
  $('mem-unit').textContent = rss ? `GB llama-server / ${Math.round(total / GB)} GB` : `GB used / ${Math.round(total / GB)} GB`;
  $('mem-bar').style.width = `${Math.min(100, (used / total) * 100)}%`;
  $('mem-bar-llama').style.width = rss ? `${Math.min(100, (rss / total) * 100)}%` : '0%';
  $('mem-meta').textContent = rss
    ? 'Purple: llama-server · blue: all in use'
    : s.server.state === 'running' ? "Couldn't read llama-server's memory" : 'llama-server not running';

  const free = s.system.diskFreeBytes;
  const dtotal = s.system.diskTotalBytes;
  $('disk').textContent = free !== undefined ? (free / GB).toFixed(0) : '–';
  const bar = $('disk-bar');
  if (free !== undefined && dtotal) {
    bar.style.width = `${Math.min(100, ((dtotal - free) / dtotal) * 100)}%`;
    bar.parentElement!.className = `bar ${free < 10 * GB ? 'bad' : free < 15 * GB ? 'warn' : ''}`;
    $('disk-meta').textContent = free < 15 * GB ? 'Under 15 GB: macOS needs room for swap' : `of ${Math.round(dtotal / GB)} GB`;
  }
}

// ---------- charts ----------

const NS = 'http://www.w3.org/2000/svg';
function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function lineChart(svg: SVGSVGElement, values: number[], cls: string): void {
  svg.replaceChildren();
  const W = 400, H = 110, P = 8;
  for (let i = 1; i < 4; i++) svg.append(svgEl('line', { x1: 0, x2: W, y1: (H / 4) * i, y2: (H / 4) * i, class: 'grid' }));
  if (!values.length) {
    svg.append(svgEl('text', { x: 10, y: 20 }));
    svg.lastElementChild!.textContent = 'No requests yet';
    return;
  }
  const max = Math.max(...values) * 1.15 || 1;
  const step = values.length > 1 ? (W - 2 * P) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [P + i * step, H - P - (v / max) * (H - 2 * P)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  svg.append(svgEl('path', { d: `${d} L${pts.at(-1)![0]},${H} L${pts[0]![0]},${H} Z`, class: `area ${cls}` }));
  svg.append(svgEl('path', { d, class: `line ${cls}` }));
  for (const [x, y] of pts.slice(-1)) svg.append(svgEl('circle', { cx: x, cy: y, r: 3, class: cls }));
  const label = svgEl('text', { x: W - 6, y: 14, 'text-anchor': 'end' });
  label.textContent = `max ${fmt(Math.max(...values))}`;
  svg.append(label);
}

function tokenBars(svg: SVGSVGElement, t: RequestTiming[]): void {
  svg.replaceChildren();
  const W = 400, H = 110, P = 8;
  for (let i = 1; i < 4; i++) svg.append(svgEl('line', { x1: 0, x2: W, y1: (H / 4) * i, y2: (H / 4) * i, class: 'grid' }));
  if (!t.length) return;
  const max = Math.max(...t.map((x) => x.promptTokens + x.evalTokens)) * 1.1 || 1;
  const bw = (W - 2 * P) / 30;
  t.forEach((x, i) => {
    const xp = P + i * bw;
    const hp = (x.promptTokens / max) * (H - 2 * P);
    const he = (x.evalTokens / max) * (H - 2 * P);
    svg.append(svgEl('rect', { x: xp + 1, y: H - P - hp - he, width: bw - 2, height: he, class: 'tok-e' }));
    svg.append(svgEl('rect', { x: xp + 1, y: H - P - hp, width: bw - 2, height: hp, class: 'tok-p' }));
  });
  const label = svgEl('text', { x: W - 6, y: 14, 'text-anchor': 'end' });
  label.textContent = `max ${Math.round(max / 1.1).toLocaleString()} tokens`;
  svg.append(label);
}

function renderCharts(s: Snapshot): void {
  const t = s.timings.slice(-30);
  lineChart($('chart-prefill') as unknown as SVGSVGElement, t.map((x) => x.promptTps), 'prefill');
  lineChart($('chart-decode') as unknown as SVGSVGElement, t.map((x) => x.evalTps), 'decode');
  tokenBars($('chart-tokens') as unknown as SVGSVGElement, t);
}

// ---------- agents view ----------

function until(ms: number): string {
  const s = Math.round((ms - Date.now()) / 1000);
  if (s <= 0) return 'due now';
  if (s < 3600) return `in ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `in ${Math.round(s / 3600)} h`;
  return `in ${Math.round(s / 86400)} d`;
}
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function statusOf(a: HerdAgent): { dot: string; text: string } {
  if (a.gateway === 'crashed') return { dot: 'crashed', text: 'Stopped unexpectedly' };
  if (a.gateway === 'running') return a.working ? { dot: 'working', text: 'Working now' } : { dot: 'running', text: 'Running, idle' };
  if (a.gateway === 'never') return { dot: 'stopped', text: a.hasHermes ? 'Not started yet' : 'Not set up' };
  return { dot: 'stopped', text: 'Stopped' };
}

function jobEl(j: HerdJob): HTMLElement {
  const d = el('div', 'job');
  d.append(el('span', 'job-name', j.name), el('code', undefined, j.schedule));
  if (j.paused) d.append(el('span', 'pill', 'paused'));
  if (j.model) d.append(el('span', 'pill', `pinned: ${j.model}`));
  const bits: string[] = [];
  if (!j.paused && j.nextRunAt) bits.push(`next ${clock(j.nextRunAt)} (${until(j.nextRunAt)})`);
  if (j.lastRunAt) bits.push(`last ${ago(j.lastRunAt)}${j.lastStatus ? `, ${j.lastStatus}` : ''}`);
  else bits.push('never run');
  if (j.runs) bits.push(`${j.runs} ${j.runs === 1 ? 'run' : 'runs'} kept`);
  d.append(el('span', 'when', bits.join(' · ')));
  return d;
}

function herdRow(a: HerdAgent, selected: boolean): HTMLElement {
  const row = el('div', `herd-row ${a.kind}${selected ? ' selected' : ''}`);
  row.setAttribute('role', 'listitem');
  const st = statusOf(a);

  const who = el('div', 'who');
  const whoText = el('div');
  whoText.append(el('div', 'name', a.kind === 'everyday' ? 'Everyday Hermes' : a.id), el('div', 'line2', st.text));
  if (a.needsYou) {
    const n = el('span', 'pill warn', `${a.needsYou} need${a.needsYou === 1 ? 's' : ''} you`);
    whoText.append(n);
  }
  who.append(el('span', `dot ${st.dot}`), whoText);

  const work = el('div');
  if (a.kind === 'everyday') {
    work.append(el('div', 'line2', 'No folder of its own. It works wherever you start it.'), el('div', 'path', `\u200e${a.hermesHome}`));
  } else {
    // The mark keeps the leading slash at the front while the path is cut from the left.
    const p = el('div', 'path', `\u200e${a.workspace}`);
    p.title = a.workspace;
    work.append(p);
    if (a.step) {
      const stp = el('div', 'line2', a.step);
      stp.title = a.step;
      work.append(stp);
    }
    const open = el('button', 'link', 'Open folder');
    open.addEventListener('click', (e) => {
      e.stopPropagation();
      void window.dashboard.openWorkspace(a.id);
    });
    work.append(open);
  }

  const sched = el('div');
  if (a.jobs.length) sched.append(...a.jobs.map(jobEl));
  else sched.append(el('div', 'line2', 'No schedule'));

  const chips = el('div', 'chips');
  for (const c of a.channels) {
    const live = a.gateway === 'running';
    const chip = el('span', `pill ${!live ? '' : c.needsAttention ? 'bad' : c.connected ? 'ok' : 'warn'}`, live ? `${cap(c.name)}: ${c.state}` : `${cap(c.name)}: off`);
    if (c.error) chip.title = c.error;
    chips.append(chip);
  }
  if (!a.channels.length) chips.append(el('span', 'pill', 'No messaging'));
  if (a.kind === 'agent') {
    chips.append(el('span', `pill ${a.sandboxed ? 'ok' : ''}`, a.sandboxed ? 'Sandboxed' : 'No sandbox'));
    chips.append(el('span', `pill ${a.startsAtLogin ? 'ok' : ''}`, a.startsAtLogin ? 'Starts at login' : 'Manual start'));
  }

  row.append(who, work, sched, chips);
  if (a.problems.length) {
    const ul = el('ul', 'problems');
    ul.append(...a.problems.map((p) => el('li', p.level, p.text)));
    row.append(ul);
  }
  if (a.kind === 'agent') {
    row.tabIndex = 0;
    const pick = async () => {
      await window.dashboard.selectAgent(a.id);
      void refresh();
    };
    row.addEventListener('click', () => void pick());
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        void pick();
      }
    });
  }
  return row;
}

function tallyCard(label: string, value: number, meta: string, cls = ''): HTMLElement {
  const c = el('div', `card ${cls}`);
  c.append(el('div', 'label', label), el('div', 'big', String(value)), el('div', 'meta', meta));
  return c;
}

let herdKey = '';
function renderHerd(s: Snapshot): void {
  const herd = s.herd;
  // Rebuild only when something changed, so a row you're tabbing through keeps focus.
  const key = JSON.stringify([herd, s.agent?.id, Math.floor(Date.now() / 30000)]);
  if (key === herdKey) return;
  herdKey = key;

  const running = herd.filter((a) => a.gateway === 'running');
  const problems = herd.reduce((n, a) => n + a.problems.length, 0);
  const errors = herd.some((a) => a.problems.some((p) => p.level === 'error'));
  const needs = herd.reduce((n, a) => n + a.needsYou, 0);
  const channels = new Set(running.flatMap((a) => a.channels.filter((c) => c.connected).map((c) => c.name)));
  $('tally').replaceChildren(
    tallyCard('Agents', herd.length, s.config.agentsDir),
    tallyCard('Running', running.length, `${herd.length - running.length} stopped`, running.length ? 'good' : ''),
    tallyCard('Working now', running.filter((a) => a.working).length, 'A turn or a scheduled run in progress'),
    tallyCard('Need you', needs, needs ? 'Open items in NEEDS_YOU.md' : 'Nothing waiting', needs ? 'warn' : ''),
    tallyCard('Problems', problems, problems ? 'Listed under each agent' : `${channels.size} messaging ${channels.size === 1 ? 'service' : 'services'} connected`, errors ? 'bad' : problems ? 'warn' : ''),
  );
  const alert = $('herd-alert');
  alert.hidden = !(problems + needs);
  alert.textContent = String(problems + needs);

  const list = $('herd');
  const empty = $('herd-empty');
  if (!herd.length) {
    list.replaceChildren();
    empty.style.display = 'block';
    empty.textContent = `No agents yet. Make one with: bash scripts/setup-agent.sh worker (it creates ${s.config.agentsDir}/worker).`;
  } else {
    empty.style.display = 'none';
    const head = el('div', 'herd-head');
    head.append(el('span', undefined, 'Agent'), el('span', undefined, 'Workspace'), el('span', undefined, 'Schedule'), el('span', undefined, 'Messaging and guard'));
    list.replaceChildren(head, ...herd.map((a) => herdRow(a, a.id === s.agent?.id)));
  }
  $('herd-hint').textContent = 'Click an agent to see its goals. Its log is under Model server, Hermes tab.';

  const up = herd
    .flatMap((a) => a.jobs.filter((j) => !j.paused && j.nextRunAt).map((j) => ({ a, j })))
    .sort((x, y) => x.j.nextRunAt! - y.j.nextRunAt!)
    .slice(0, 8);
  $('upcoming').replaceChildren(...up.map(({ a, j }) => {
    const li = el('li');
    li.append(el('span', 'when-col', clock(j.nextRunAt!)), el('span', 'grow', `${a.kind === 'everyday' ? 'Everyday' : a.id} · ${j.name}`));
    li.append(el('span', a.gateway === 'running' ? 'soft' : 'pill warn', a.gateway === 'running' ? until(j.nextRunAt!) : "won't fire: stopped"));
    return li;
  }));
  if (!up.length) $('upcoming').append(el('li', 'hint', 'Nothing scheduled.'));

  const msg = herd.flatMap((a) => a.channels.map((c) => ({ a, c })));
  $('messaging').replaceChildren(...msg.map(({ a, c }) => {
    const live = a.gateway === 'running';
    const li = el('li');
    const uses = a.jobs.filter((j) => j.deliver.includes(c.name)).map((j) => j.name);
    li.append(el('span', 'grow', `${cap(c.name)} · ${a.kind === 'everyday' ? 'Everyday' : a.id}${uses.length ? ` · receives ${uses.join(', ')}` : ''}`));
    li.append(el('span', `pill ${!live ? '' : c.needsAttention ? 'bad' : c.connected ? 'ok' : 'warn'}`, live ? c.state : 'agent stopped'));
    return li;
  }));
  if (!msg.length) $('messaging').append(el('li', 'hint', 'No agent has a messaging service yet. See docs/signal.md.'));
}

// ---------- agent ----------

let agentKey = '';
function renderAgent(s: Snapshot): void {
  const select = $('agent-select') as HTMLSelectElement;
  const key = s.agents.join('|');
  if (key !== agentKey) {
    agentKey = key;
    select.replaceChildren(...s.agents.map((id) => {
      const o = el('option', undefined, id);
      o.value = id;
      return o;
    }));
  }
  if (s.agent) select.value = s.agent.id;
  select.style.display = s.agents.length ? '' : 'none';

  const empty = $('agent-empty');
  const body = $('agent-body');
  if (!s.agent) {
    empty.style.display = 'block';
    body.style.display = 'none';
    empty.textContent = s.agentsDirExists
      ? `No agent folders in ${s.config.agentsDir} yet. Create one with docs/always-on-agent.md, "The goal loop".`
      : `${s.config.agentsDir} doesn't exist yet. Set agentsDir in ${s.config.configFile} if your agents live elsewhere.`;
    return;
  }
  empty.style.display = 'none';
  body.style.display = '';
  renderAgentBody(s.agent);
}

function renderAgentBody(a: AgentInfo): void {
  const needs = $('needs');
  needs.replaceChildren(...a.needsYou.map((t) => el('li', undefined, t)));
  if (!a.needsYou.length) needs.append(el('li', 'hint', 'Nothing waiting on you.'));
  $('needs-count').textContent = String(a.needsYou.length);
  $('needs-block').className = `block needs ${a.needsYou.length ? '' : 'clear'}`;

  const dl = $('progress');
  dl.replaceChildren();
  const order = ['starting', 'last step', 'result', 'next step', 'blockers'];
  const keys = [...order.filter((k) => k in a.progress), ...Object.keys(a.progress).filter((k) => !order.includes(k))];
  for (const k of keys.slice(0, 8)) dl.append(el('dt', undefined, k), el('dd', undefined, a.progress[k]));
  if (!keys.length) dl.append(el('dd', 'hint', a.missing.includes('PROGRESS.md') ? 'No PROGRESS.md yet.' : 'PROGRESS.md is empty.'));

  const goals = $('goals');
  goals.replaceChildren(...a.goals.map((g) => {
    const li = el('li');
    const title = el('span', 'goal-title', g.title);
    li.append(title);
    if (g.status) li.append(el('span', `pill ${g.status}`, g.status));
    if (g.priority) li.append(el('span', `pill ${g.priority}`, g.priority));
    if (g.body) li.append(el('div', 'goal-body', g.body.length > 280 ? `${g.body.slice(0, 280)}…` : g.body));
    return li;
  }));
  if (!a.goals.length) goals.append(el('li', 'hint', 'No goals found in GOALS.md.'));

  $('journal-date').textContent = a.journal ? a.journal.date : '';
  const j = $('journal');
  j.replaceChildren(...(a.journal?.lines.slice(-15) ?? []).map((l) => el('li', undefined, l.replace(/^[-*]\s*/, ''))));
  if (!a.journal) j.append(el('li', 'hint', 'No journal files yet.'));
}

// ---------- logs ----------

let source: LogSource = 'llama';
let filter: 'all' | 'requests' | 'problems' = 'all';
let search = '';
let paused = false;
const buffers: Record<LogSource, { lines: LogLine[]; file: string | null; note?: string }> = {
  llama: { lines: [], file: null },
  hermes: { lines: [], file: null },
};

function keep(l: LogLine): boolean {
  if (filter === 'requests' && l.level !== 'request' && l.level !== 'timing') return false;
  if (filter === 'problems' && l.level !== 'warn' && l.level !== 'error') return false;
  return !search || l.text.toLowerCase().includes(search);
}

function lineEl(l: LogLine): HTMLDivElement {
  return el('div', l.level, l.text);
}

function redrawLog(): void {
  const box = $('log');
  const b = buffers[source];
  const shown = b.lines.filter(keep).slice(-MAX_SHOWN);
  box.replaceChildren(...shown.map(lineEl));
  if (b.note && !b.lines.length) box.append(el('div', 'note', b.note));
  $('log-file').textContent = b.file ?? '';
  box.scrollTop = box.scrollHeight;
}

function onBatch(batch: LogBatch): void {
  const b = buffers[batch.source];
  b.file = batch.file;
  b.note = batch.note;
  b.lines = batch.reset ? [...batch.lines] : [...b.lines, ...batch.lines];
  if (b.lines.length > 4000) b.lines = b.lines.slice(-4000);
  if (paused || batch.source !== source) return;
  if (batch.reset) return redrawLog();
  const box = $('log');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.querySelector('.note')?.remove();
  for (const l of batch.lines.filter(keep)) box.append(lineEl(l));
  while (box.childElementCount > MAX_SHOWN) box.firstElementChild!.remove();
  if (atBottom) box.scrollTop = box.scrollHeight;
}

// ---------- wiring ----------

function flash(msg: string): void {
  const m = $('action-msg');
  m.textContent = msg;
  clearTimeout((m as unknown as { _t?: number })._t);
  (m as unknown as { _t?: number })._t = window.setTimeout(() => (m.textContent = ''), 8000);
}

async function refresh(): Promise<void> {
  try {
    const s = await window.dashboard.snapshot();
    lastSnap = s;
    renderHeader(s);
    renderCards(s);
    renderCharts(s);
    renderHerd(s);
    renderAgent(s);
    $('foot').textContent = '';
    $('foot').append(
      el('span', undefined, `Settings: ${s.config.configFile}`),
      el('span', undefined, `Updated ${new Date(s.takenAt).toLocaleTimeString()}`),
    );
  } catch (e) {
    $('state-text').textContent = `Couldn't refresh: ${(e as Error).message}`;
  }
}

function wire(): void {
  if (!window.dashboard) {
    document.body.textContent = 'Open this with Electron (npm start), not in a browser.';
    return;
  }
  document.querySelectorAll<HTMLButtonElement>('.view-tab').forEach((b) =>
    b.addEventListener('click', () => {
      document.querySelectorAll('.view-tab').forEach((x) => x.classList.toggle('active', x === b));
      $('view-herd').hidden = b.dataset.view !== 'herd';
      $('view-server').hidden = b.dataset.view !== 'server';
      if (b.dataset.view === 'server') redrawLog();
    }),
  );
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) =>
    b.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
      source = (b.dataset.source as LogSource) ?? 'llama';
      redrawLog();
    }),
  );
  document.querySelectorAll<HTMLButtonElement>('.chip[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      document.querySelectorAll('.chip[data-filter]').forEach((x) => x.classList.toggle('active', x === b));
      filter = (b.dataset.filter as typeof filter) ?? 'all';
      redrawLog();
    }),
  );
  ($('log-search') as HTMLInputElement).addEventListener('input', (e) => {
    search = (e.target as HTMLInputElement).value.trim().toLowerCase();
    redrawLog();
  });
  $('btn-pause').addEventListener('click', () => {
    paused = !paused;
    $('btn-pause').textContent = paused ? 'Resume' : 'Pause';
    $('btn-pause').classList.toggle('active', paused);
    if (!paused) redrawLog();
  });
  ($('agent-select') as HTMLSelectElement).addEventListener('change', async (e) => {
    await window.dashboard.selectAgent((e.target as HTMLSelectElement).value);
    void refresh();
  });

  $('btn-start').addEventListener('click', async () => {
    flash('Starting…');
    const r = await window.dashboard.start();
    flash(r.message);
    void refresh();
  });
  // Stop asks for a second click, so a stray click doesn't end a long agent run.
  let armed = 0;
  const stop = $('btn-stop') as HTMLButtonElement;
  stop.addEventListener('click', async () => {
    if (!armed) {
      stop.textContent = 'Click again to stop';
      stop.classList.add('confirm');
      armed = window.setTimeout(() => {
        armed = 0;
        stop.textContent = 'Stop server';
        stop.classList.remove('confirm');
      }, 3000);
      return;
    }
    clearTimeout(armed);
    armed = 0;
    stop.textContent = 'Stop server';
    stop.classList.remove('confirm');
    flash('Stopping…');
    const r = await window.dashboard.stop();
    flash(r.message);
    void refresh();
  });

  window.dashboard.onLog(onBatch);
  void Promise.all([window.dashboard.logHistory('llama'), window.dashboard.logHistory('hermes')]).then(([a, b]) => {
    onBatch({ ...a, reset: true });
    onBatch({ ...b, reset: true });
    redrawLog();
  });
  void refresh();
  setInterval(() => void refresh(), 2000);
}

wire();
export {};
