import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendFileSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { FileTail, newestLogFile, readTail, type TailEvent } from '../src/core/tail';
import { tempDir } from './helpers';

test('follows new lines, keeps half-written lines until finished, and handles truncation', async () => {
  const f = join(tempDir(), 'llama-server.log');
  const events: TailEvent[] = [];
  const t = new FileTail(f, (e) => events.push(e), { pollMs: 10_000 });

  await t.check();
  assert.deepEqual(events.pop(), { kind: 'missing' });

  writeFileSync(f, 'one\ntwo\n');
  await t.check();
  assert.deepEqual(events.pop(), { kind: 'lines', lines: ['one', 'two'], reset: true });

  appendFileSync(f, 'three\nfou');
  await t.check();
  assert.deepEqual(events.pop(), { kind: 'lines', lines: ['three'], reset: false });
  appendFileSync(f, 'r\n');
  await t.check();
  assert.deepEqual(events.pop(), { kind: 'lines', lines: ['four'], reset: false });

  await t.check();
  assert.equal(events.length, 0, 'no event when nothing changed');

  writeFileSync(f, 'fresh\n'); // truncated, as when the log is recreated
  await t.check();
  assert.deepEqual(events.pop(), { kind: 'lines', lines: ['fresh'], reset: true });
  t.stop();
});

test('reads only the end of a big file, dropping the cut-off first line', async () => {
  const f = join(tempDir(), 'big.log');
  writeFileSync(f, 'aaaaaaaaaa\nbbbbbbbbbb\ncccccccccc\n');
  assert.deepEqual(await readTail(f, 15), ['cccccccccc']);
});

test('picks the newest .log file in a folder', async () => {
  const d = tempDir();
  writeFileSync(join(d, 'agent.log'), 'x');
  writeFileSync(join(d, 'errors.log'), 'y');
  writeFileSync(join(d, 'notes.txt'), 'z');
  utimesSync(join(d, 'agent.log'), new Date('2026-01-01'), new Date('2026-01-01'));
  assert.equal(await newestLogFile(d), join(d, 'errors.log'));
  rmSync(join(d, 'errors.log'));
  assert.equal(await newestLogFile(d), join(d, 'agent.log'));
  assert.equal(await newestLogFile(join(d, 'nope')), null);
});
