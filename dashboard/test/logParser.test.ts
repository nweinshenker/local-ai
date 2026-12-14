import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TimingCollector, classify } from '../src/core/logParser';
import { timingLines } from './helpers';

test('reads prefill and decode speed from a finished request', () => {
  const c = new TimingCollector(10, () => 123);
  const lines = timingLines(42, { ms: 812.4, n: 1530, tps: 1883.27 }, { ms: 9120.11, n: 140, tps: 15.35 });
  assert.equal(c.feed(lines[0]!), null);
  assert.equal(c.feed(lines[1]!), null);
  const t = c.feed(lines[2]!);
  assert.deepEqual(t, {
    slot: 0, task: 42, promptMs: 812.4, promptTokens: 1530, promptTps: 1883.27,
    evalMs: 9120.11, evalTokens: 140, evalTps: 15.35, totalMs: 9932.51, totalTokens: 1670, seenAt: 123,
  });
  assert.equal(c.history().length, 1);
});

test('works with timestamp and level prefixes, and ignores other lines', () => {
  const c = new TimingCollector();
  const lines = [
    'srv  log_server_r: request: POST /v1/chat/completions 127.0.0.1 200',
    ...timingLines(7, { ms: 30.9, n: 1, tps: 32.3 }, { ms: 661, n: 35, tps: 52.9 }, '0.12.345.678 I '),
  ];
  const out = lines.map((l) => c.feed(l)).filter(Boolean);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.evalTps, 52.9);
});

test('keeps only the newest requests', () => {
  const c = new TimingCollector(3);
  for (let i = 0; i < 5; i++) for (const l of timingLines(i, { ms: 1, n: 1, tps: 1 }, { ms: 1, n: 1, tps: i })) c.feed(l);
  assert.deepEqual(c.history().map((t) => t.task), [2, 3, 4]);
});

test('a total line without its eval line is skipped', () => {
  const c = new TimingCollector();
  const [, , total] = timingLines(9, { ms: 1, n: 1, tps: 1 }, { ms: 1, n: 1, tps: 1 });
  assert.equal(c.feed(total!), null);
});

test('labels lines for the log filter', () => {
  assert.equal(classify('slot print_timing: id  0 | task 3 | prompt eval time = 1 ms / 1 tokens (1 ms per token, 1 tokens per second)'), 'timing');
  assert.equal(classify('srv  log_server_r: request: POST /v1/chat/completions 127.0.0.1 200'), 'request');
  assert.equal(classify('main: error: failed to load model'), 'error');
  assert.equal(classify('W warning: not compiled with GPU offload support'), 'warn');
  assert.equal(classify('llama_model_loader: loaded meta data'), 'info');
});
