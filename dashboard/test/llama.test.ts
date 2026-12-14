import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { getServerStatus, type FetchLike } from '../src/core/llama';

function fakeFetch(routes: Record<string, [number, string] | Error>): FetchLike {
  return async (url) => {
    const path = new URL(url).pathname;
    const r = routes[path];
    if (!r) return { status: 404, ok: false, text: async () => 'not found' };
    if (r instanceof Error) throw r;
    return { status: r[0], ok: r[0] < 400, text: async () => r[1] };
  };
}

const PROPS = JSON.stringify({
  default_generation_settings: { n_ctx: 65536 }, total_slots: 1,
  model_path: '/Users/n/models/Qwen3.5-9B-Q4_K_M.gguf', build_info: 'b7000-abc', is_sleeping: false,
});
const SLOTS = JSON.stringify([{ id: 0, id_task: 17, n_ctx: 65536, is_processing: true, next_token: { n_decoded: 88 } }]);

test('running: reads model, context and the busy slot', async () => {
  const s = await getServerStatus('127.0.0.1', 8081, fakeFetch({
    '/health': [200, '{"status":"ok"}'], '/props': [200, PROPS], '/slots': [200, SLOTS],
    '/metrics': [501, '{"error":{"message":"This server does not support metrics endpoint."}}'],
  }));
  assert.equal(s.state, 'running');
  assert.equal(s.model, 'Qwen3.5-9B-Q4_K_M.gguf');
  assert.equal(s.nCtx, 65536);
  assert.equal(s.totalSlots, 1);
  assert.deepEqual(s.slots, [{ id: 0, idTask: 17, nCtx: 65536, processing: true, nDecoded: 88 }]);
  assert.equal(s.metrics, null, 'no --metrics flag means no averages');
});

test('takes the model name from /v1/models when /props has none', async () => {
  const s = await getServerStatus('127.0.0.1', 8081, fakeFetch({
    '/health': [200, '{"status":"ok"}'], '/props': [200, '{"total_slots":1}'], '/slots': [200, '[]'],
    '/v1/models': [200, JSON.stringify({ object: 'list', data: [{ id: 'gemma-4-12b-it-Q4_K_M.gguf', object: 'model' }] })],
  }));
  assert.equal(s.model, 'gemma-4-12b-it-Q4_K_M.gguf');
});

test('loading, stopped and someone else on the port', async () => {
  const loading = await getServerStatus('127.0.0.1', 8081, fakeFetch({ '/health': [503, '{"error":{"code":503,"message":"Loading model"}}'] }));
  assert.equal(loading.state, 'loading');
  const stopped = await getServerStatus('127.0.0.1', 8081, fakeFetch({ '/health': new TypeError('fetch failed') }));
  assert.equal(stopped.state, 'stopped');
  const other = await getServerStatus('127.0.0.1', 8080, fakeFetch({}));
  assert.equal(other.state, 'port-taken');
});

test('refuses to ask anything but this computer', async () => {
  await assert.rejects(() => getServerStatus('example.com', 80, fakeFetch({})));
});

test('talks to a real HTTP server on 127.0.0.1', async () => {
  const srv: Server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/health') return res.end('{"status":"ok"}');
    if (req.url === '/props') return res.end(PROPS);
    if (req.url === '/slots') return res.end(SLOTS.replace('true', 'false'));
    if (req.url === '/metrics') return res.end('llamacpp:predicted_tokens_seconds 14.5\n');
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const { port } = srv.address() as AddressInfo;
    const s = await getServerStatus('127.0.0.1', port);
    assert.equal(s.state, 'running');
    assert.equal(s.slots[0]?.processing, false);
    assert.equal(s.metrics?.predictedTokensPerSecond, 14.5);
  } finally {
    srv.close();
  }
});
