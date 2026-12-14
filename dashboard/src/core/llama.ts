// Asks llama-server how it's doing, using the pages its README documents:
//   GET /health   200 {"status":"ok"} when ready, 503 while the model loads
//   GET /props    model_path, total_slots, default_generation_settings.n_ctx, build_info, is_sleeping
//   GET /slots    per slot: id, id_task, n_ctx, is_processing, next_token.n_decoded (on by default)
//   GET /metrics  Prometheus text, only when started with --metrics
//   GET /v1/models  OpenAI-style model list; used for the name when /props has none (e.g. router mode)
// Source: github.com/ggml-org/llama.cpp, tools/server/README.md.
import { assertLocalHost, assertPort, localUrl } from './localUrl';
import { toServerMetrics } from './metrics';
import type { ServerStatus, SlotInfo } from './types';

export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{
  status: number;
  ok: boolean;
  text(): Promise<string>;
}>;

async function get(fetchImpl: FetchLike, url: string, timeoutMs: number): Promise<{ status: number; body: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal });
    return { status: res.status, body: await res.text() };
  } finally {
    clearTimeout(t);
  }
}

function tryJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function n(v: unknown, d = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

export function parseSlots(body: unknown): SlotInfo[] {
  if (!Array.isArray(body)) return [];
  return body.map((s) => {
    const o = obj(s);
    return {
      id: n(o.id),
      idTask: n(o.id_task, -1),
      nCtx: n(o.n_ctx),
      processing: o.is_processing === true,
      nDecoded: n(obj(o.next_token).n_decoded),
    };
  });
}

export function basename(p: string): string {
  return p.split(/[\\/]/).pop() ?? p;
}

export async function getServerStatus(
  host: string,
  port: number,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = 1500,
): Promise<ServerStatus> {
  // Checked before any request, so a bad setting is an error and never a fetch.
  assertLocalHost(host);
  assertPort(port);
  const url = (p: string) => localUrl(host, port, p);
  let health: { status: number; body: string };
  try {
    health = await get(fetchImpl, url('/health'), timeoutMs);
  } catch {
    return { state: 'stopped', port, slots: [], metrics: null, message: `Nothing answers on port ${port}.` };
  }
  const hb = obj(tryJson(health.body));
  if (health.status === 503) {
    return { state: 'loading', port, slots: [], metrics: null, message: 'Loading the model.' };
  }
  if (health.status !== 200 || hb.status !== 'ok') {
    return {
      state: 'port-taken',
      port,
      slots: [],
      metrics: null,
      message: `Port ${port} answers, but not like llama-server (status ${health.status}).`,
    };
  }

  const status: ServerStatus = { state: 'running', port, slots: [], metrics: null };
  const [props, slots, metrics] = await Promise.allSettled([
    get(fetchImpl, url('/props'), timeoutMs),
    get(fetchImpl, url('/slots'), timeoutMs),
    get(fetchImpl, url('/metrics'), timeoutMs),
  ]);
  if (props.status === 'fulfilled' && props.value.status === 200) {
    const p = obj(tryJson(props.value.body));
    if (typeof p.model_path === 'string') status.model = basename(p.model_path);
    status.totalSlots = n(p.total_slots) || undefined;
    status.nCtx = n(obj(p.default_generation_settings).n_ctx) || undefined;
    if (typeof p.build_info === 'string') status.build = p.build_info;
    status.sleeping = p.is_sleeping === true;
  }
  if (slots.status === 'fulfilled' && slots.value.status === 200) {
    status.slots = parseSlots(tryJson(slots.value.body));
    if (!status.nCtx && status.slots[0]) status.nCtx = status.slots[0].nCtx;
  }
  if (metrics.status === 'fulfilled' && metrics.value.status === 200) {
    status.metrics = toServerMetrics(metrics.value.body);
  }
  if (!status.model) {
    // Whatever model is loaded, by name; the dashboard never assumes a particular one.
    try {
      const r = await get(fetchImpl, url('/v1/models'), timeoutMs);
      const first = (obj(tryJson(r.body)).data as unknown[] | undefined)?.[0];
      const id = obj(first).id;
      if (r.status === 200 && typeof id === 'string') status.model = basename(id);
    } catch {
      /* leave the name blank */
    }
  }
  return status;
}
