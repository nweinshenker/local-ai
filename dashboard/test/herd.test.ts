import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { deliveryChannels, findProblems, parseChannels, parseJobs, readHerd } from '../src/core/herd';
import { tempDir } from './helpers';

// Same shape as the files Hermes writes (gateway_state.json and cron/jobs.json), cut down.
const STATE = {
  pid: 1007, kind: 'hermes-gateway', gateway_state: 'running', active_agents: 0, active_work: null,
  platforms: { signal: { state: 'connected', error_code: null, error_message: null, updated_at: '2026-12-14T04:58:42.893620+00:00', needs_attention: false } },
  updated_at: '2026-12-14T05:00:44.243076+00:00',
};
const JOB = {
  id: 'f905f899195f', name: 'goal-loop', prompt: 'long text', schedule: { kind: 'cron', expr: '0 9-23 * * *', display: '0 9-23 * * *' },
  schedule_display: '0 9-23 * * *', enabled: true, state: 'scheduled', paused_at: null,
  next_run_at: '2026-12-14T09:00:00+00:00', last_run_at: '2026-12-14T00:39:03.496629+00:00', last_status: 'ok',
  last_error: null, failure_streak: 0, deliver: 'local', workdir: '/x', model: null,
};
const NOW = Date.parse('2026-12-14T05:01:00Z');

function setup() {
  const root = tempDir();
  const paths = { agentsDir: join(root, 'agents'), everydayHermesDir: join(root, '.hermes'), launchAgentsDir: join(root, 'LaunchAgents') };
  mkdirSync(paths.launchAgentsDir, { recursive: true });
  const agent = (id: string, state: unknown, jobs: unknown[]) => {
    const home = join(paths.agentsDir, id, '.hermes');
    mkdirSync(join(home, 'cron'), { recursive: true });
    if (state) writeFileSync(join(home, 'gateway_state.json'), JSON.stringify(state));
    writeFileSync(join(home, 'cron', 'jobs.json'), JSON.stringify({ jobs }));
    writeFileSync(join(paths.agentsDir, id, 'GOALS.md'), '## 1. A (priority: high, status: open)\n\n## 2. B (status: done)\n');
    return home;
  };
  return { root, paths, agent };
}

test('reads jobs and channels in the shape Hermes writes them', () => {
  const [j] = parseJobs({ jobs: [JOB, { name: 'no id' }, 'junk'] });
  assert.equal(j!.name, 'goal-loop');
  assert.equal(j!.schedule, '0 9-23 * * *');
  assert.equal(j!.paused, false);
  assert.equal(j!.nextRunAt, Date.parse('2026-12-14T09:00:00Z'));
  assert.deepEqual(j!.deliver, []);
  assert.equal(parseJobs({ jobs: [{ ...JOB, enabled: false, state: 'paused' }] })[0]!.paused, true);
  assert.deepEqual(parseJobs(null), []);
  assert.deepEqual(parseChannels(STATE), [{ name: 'signal', state: 'connected', connected: true, needsAttention: false, updatedAt: Date.parse('2026-12-14T04:58:42.893Z') }]);
});

test('delivery targets keep the service and drop the address', () => {
  assert.deepEqual(deliveryChannels('signal:+15550100'), ['signal']);
  assert.deepEqual(deliveryChannels('local, Telegram:123, origin'), ['telegram']);
  assert.deepEqual(deliveryChannels(null), []);
});

test('a live gateway is running; a dead pid is crashed; no state file is never', async () => {
  const { paths, agent } = setup();
  const home = agent('worker', STATE, [JOB]);
  mkdirSync(join(home, 'cron', 'output', JOB.id), { recursive: true });
  writeFileSync(join(home, 'cron', 'output', JOB.id, '2026-12-14_00-39-03.md'), 'x');
  writeFileSync(join(home, 'cron', 'ticker_heartbeat'), 'x');
  utimesSync(join(home, 'cron', 'ticker_heartbeat'), NOW / 1000, NOW / 1000);
  writeFileSync(join(paths.agentsDir, 'worker', 'NEEDS_YOU.md'), '- install pandoc\n- [x] done already\n');
  writeFileSync(join(paths.agentsDir, 'worker', 'PROGRESS.md'), 'starting: section 3\nlast step: section 2\n');
  writeFileSync(join(paths.launchAgentsDir, 'local-ai.agent-worker.plist'), '<string>/nix/store/abc/bin/agent-sandbox-worker</string>');
  agent('dead', { ...STATE, pid: 2000 }, [JOB]);
  agent('fresh', null, []);

  const herd = await readHerd(paths, { isAlive: (pid) => pid === 1007, now: () => NOW });
  const by = Object.fromEntries(herd.map((a) => [a.id, a]));
  assert.deepEqual(Object.keys(by).sort(), ['dead', 'fresh', 'worker']);

  const w = by.worker!;
  assert.equal(w.gateway, 'running');
  assert.equal(w.pid, 1007);
  assert.equal(w.workspace, join(paths.agentsDir, 'worker'));
  assert.equal(w.needsYou, 1);
  assert.equal(w.openGoals, 1);
  assert.equal(w.step, 'section 3');
  assert.equal(w.jobs[0]!.runs, 1);
  assert.equal(w.sandboxed, true);
  assert.equal(w.startsAtLogin, true);
  assert.deepEqual(w.problems, []);

  assert.equal(by.dead!.gateway, 'crashed');
  assert.equal(by.dead!.problems[0]!.level, 'error');
  assert.equal(by.dead!.startsAtLogin, false);
  assert.equal(by.fresh!.gateway, 'never');
  assert.deepEqual(by.fresh!.problems, []);
});

test('the everyday Hermes is one more row, and only when its folder exists', async () => {
  const { paths } = setup();
  assert.deepEqual(await readHerd(paths), []);
  mkdirSync(join(paths.everydayHermesDir, 'cron'), { recursive: true });
  writeFileSync(join(paths.everydayHermesDir, 'gateway_state.json'), JSON.stringify({ ...STATE, gateway_state: 'stopped' }));
  // Secrets sit next to the state file. They must not end up in what the window gets.
  writeFileSync(join(paths.everydayHermesDir, '.env'), 'TELEGRAM_BOT_TOKEN=123:SECRET\nSIGNAL_ACCOUNT=+15550100\n');
  const herd = await readHerd(paths, { isAlive: () => true });
  assert.equal(herd.length, 1);
  assert.equal(herd[0]!.kind, 'everyday');
  assert.equal(herd[0]!.gateway, 'stopped');
  assert.equal(herd[0]!.workspace, '');
  assert.ok(!JSON.stringify(herd).includes('SECRET') && !JSON.stringify(herd).includes('15550100'));
});

test('problems come from plain rules', async () => {
  const { paths, agent } = setup();
  agent('a', {
    ...STATE,
    platforms: { telegram: { state: 'error', error_message: 'token revoked', needs_attention: true }, signal: { state: 'connecting' } },
  }, [{ ...JOB, deliver: 'discord:42' }, { ...JOB, id: 'j2', name: 'flaky', failure_streak: 3, last_status: 'error', last_error: 'timeout' }, { ...JOB, id: 'j3', name: 'off', enabled: false, failure_streak: 9 }]);
  const home = join(paths.agentsDir, 'a', '.hermes');
  writeFileSync(join(home, 'cron', 'ticker_heartbeat'), 'x');
  utimesSync(join(home, 'cron', 'ticker_heartbeat'), NOW / 1000 - 1200, NOW / 1000 - 1200);
  const [a] = await readHerd(paths, { isAlive: () => true, now: () => NOW });
  const texts = a!.problems.map((p) => p.text);
  assert.ok(texts.some((t) => t.includes("hasn't ticked for 20 minutes")));
  assert.ok(texts.some((t) => t.startsWith('telegram needs you: token revoked')));
  assert.ok(texts.some((t) => t.startsWith('signal is connecting')));
  assert.ok(texts.some((t) => t.includes('delivers to discord')));
  assert.ok(texts.some((t) => t.includes('"flaky" failed 3 times in a row: timeout')));
  assert.ok(!texts.some((t) => t.includes('"off"')));

  // A stopped agent with a live schedule says so once, without channel noise.
  const stopped = findProblems({ ...a!, gateway: 'stopped', jobs: [a!.jobs[0]!] }, undefined, NOW);
  assert.deepEqual(stopped.map((p) => p.text), ['Not running, so "goal-loop" won\'t fire.']);
});

test('a broken state file does not break the list', async () => {
  const { paths, agent } = setup();
  const home = agent('a', null, []);
  writeFileSync(join(home, 'gateway_state.json'), '{not json');
  writeFileSync(join(home, 'cron', 'jobs.json'), '[]');
  const [a] = await readHerd(paths);
  assert.equal(a!.gateway, 'never');
  assert.deepEqual(a!.jobs, []);
});
