// Parses the Prometheus text that llama-server's /metrics page returns
// (only when the server was started with --metrics).
import type { ServerMetrics } from './types';

export function parsePrometheus(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([A-Za-z_:][A-Za-z0-9_:]*)(\{[^}]*\})?\s+(\S+)/.exec(line);
    if (!m || !m[1] || m[2]) continue; // skip labelled series; the dashboard only needs the plain ones
    const v = Number(m[3]);
    if (Number.isFinite(v)) out.set(m[1], v);
  }
  return out;
}

export function toServerMetrics(text: string): ServerMetrics {
  const m = parsePrometheus(text);
  return {
    promptTokensPerSecond: m.get('llamacpp:prompt_tokens_seconds'),
    predictedTokensPerSecond: m.get('llamacpp:predicted_tokens_seconds'),
    promptTokensTotal: m.get('llamacpp:prompt_tokens_total'),
    predictedTokensTotal: m.get('llamacpp:tokens_predicted_total'),
    requestsProcessing: m.get('llamacpp:requests_processing'),
  };
}
