import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { startServer, stopServer } from '../src/core/server';
import type { Runner } from '../src/core/proc';
import { defaults } from '../src/core/config';
import { tempDir } from './helpers';

function runner(listener: { pid: number; cmd: string; full: string } | null): Runner {
  return async (cmd, args) => {
    if (cmd === 'lsof') return { code: listener ? 0 : 1, stdout: listener ? `p${listener.pid}\nc${listener.cmd}\n` : '' };
    if (cmd === 'ps' && args.includes('command=')) return { code: 0, stdout: listener ? `${listener.full}\n` : '' };
    return { code: 0, stdout: '' };
  };
}

function cfgIn(dir: string) {
  const c = defaults(dir);
  c.repoDir = dir;
  c.logFile = join(dir, 'llama-server.log');
  c.startScript = join(dir, 'start-server.sh');
  return c;
}

test('stop leaves another program on the port alone', async () => {
  const kills: number[] = [];
  const r = await stopServer(cfgIn(tempDir()), {
    run: runner({ pid: 99, cmd: 'Python', full: '/usr/bin/python3 -m http.server 8081' }),
    kill: (pid) => kills.push(pid),
  });
  assert.equal(r.ok, false);
  assert.match(r.message, /not llama-server/);
  assert.deepEqual(kills, []);
});

test('stop sends SIGTERM to llama-server and waits for it to exit', async () => {
  const sent: Array<[number, string]> = [];
  let alive = true;
  const r = await stopServer(cfgIn(tempDir()), {
    run: runner({ pid: 4242, cmd: 'llama-server', full: '/opt/homebrew/bin/llama-server -m q.gguf --port 8081' }),
    kill: (pid, sig) => { sent.push([pid, sig]); alive = false; },
    sleep: async () => undefined,
    isAlive: () => alive,
  });
  assert.equal(r.ok, true);
  assert.deepEqual(sent, [[4242, 'SIGTERM']]);
});

test('stop with nothing running is a no-op', async () => {
  const r = await stopServer(cfgIn(tempDir()), { run: runner(null), kill: () => assert.fail('should not kill') });
  assert.equal(r.ok, true);
});

test('start refuses a port another program holds', async () => {
  const r = await startServer(cfgIn(tempDir()), {
    run: runner({ pid: 7, cmd: 'Python', full: 'python3 server.py' }),
    spawnImpl: (() => assert.fail('should not spawn')) as never,
  });
  assert.equal(r.ok, false);
  assert.match(r.message, /in use by Python/);
});

test('start runs the repo script with PORT set, logging to the log file', async () => {
  const dir = tempDir();
  const cfg = cfgIn(dir);
  writeFileSync(cfg.startScript, '#!/bin/bash\n');
  const calls: Array<{ cmd: string; args: string[]; opts: { env: Record<string, string>; cwd: string; detached: boolean } }> = [];
  const fakeSpawn = ((cmd: string, args: string[], opts: never) => {
    calls.push({ cmd, args, opts });
    const child = new EventEmitter() as EventEmitter & { unref(): void };
    child.unref = () => undefined;
    return child;
  }) as never;
  const r = await startServer(cfg, { run: runner(null), spawnImpl: fakeSpawn });
  assert.equal(r.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.cmd, '/bin/bash');
  assert.deepEqual(calls[0]!.args, [cfg.startScript]);
  assert.equal(calls[0]!.opts.env.PORT, '8080');
  assert.equal(calls[0]!.opts.cwd, dir);
  assert.equal(calls[0]!.opts.detached, true);
  assert.match(readFileSync(cfg.logFile, 'utf8'), /started from the dashboard/);
});

test('start passes a model profile as LOCAL_MODEL, and checks the profile exists', async () => {
  const dir = tempDir();
  const cfg = cfgIn(dir);
  writeFileSync(cfg.startScript, '#!/bin/bash\n');
  const noSpawn = (() => assert.fail('should not spawn')) as never;
  cfg.model = 'missing-model';
  assert.equal((await startServer(cfg, { run: runner(null), spawnImpl: noSpawn })).ok, false);
  cfg.model = '../outside';
  assert.equal((await startServer(cfg, { run: runner(null), spawnImpl: noSpawn })).ok, false);
  mkdirSync(join(dir, 'config', 'models'), { recursive: true });
  writeFileSync(join(dir, 'config', 'models', 'gemma-4-e4b.env'), 'NAME="Gemma"\n');
  cfg.model = 'gemma-4-e4b';
  let env: Record<string, string> = {};
  const fakeSpawn = ((_c: string, _a: string[], opts: { env: Record<string, string> }) => {
    env = opts.env;
    const child = new EventEmitter() as EventEmitter & { unref(): void };
    child.unref = () => undefined;
    return child;
  }) as never;
  assert.equal((await startServer(cfg, { run: runner(null), spawnImpl: fakeSpawn })).ok, true);
  assert.equal(env.LOCAL_MODEL, 'gemma-4-e4b');
  assert.equal(env.MODEL, process.env.MODEL);
});

test('start explains a missing script', async () => {
  const r = await startServer(cfgIn(tempDir()), { run: runner(null) });
  assert.equal(r.ok, false);
  assert.match(r.message, /git pull/);
});
