import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { listAgents, parseGoals, parseNeedsYou, parseProgress, readAgent, safeAgentDir } from '../src/core/agent';
import { tempDir } from './helpers';

// Same shape as templates/agent/GOALS.md in the local-ai repo.
const GOALS = `# Goals

Each goal has a priority, a status (open, blocked, done) and a "done when" test.

## 1. Quantization study guide (priority: high, status: open)
Write notes/quantization.md explaining quantization.
Done when: 5 short sections.

## 2. Tiny todo CLI (priority: medium, status: done)
Build projects/todo-cli in plain JavaScript.
`;

test('parses goals with priority and status', () => {
  const g = parseGoals(GOALS);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0], {
    number: '1', title: 'Quantization study guide', priority: 'high', status: 'open',
    body: 'Write notes/quantization.md explaining quantization.\nDone when: 5 short sections.',
  });
  assert.equal(g[1]!.status, 'done');
  assert.deepEqual(parseGoals('## Just a heading'), [{ title: 'Just a heading', body: '' }]);
});

test('parses progress; the newest "starting" line wins', () => {
  const p = parseProgress('starting: write section 2 (14:00)\nstarting: write section 1 (13:00)\n# Progress\nlast step: wrote section 1\nnext step: section 2\nblockers: none\n');
  assert.equal(p.starting, 'write section 2 (14:00)');
  assert.equal(p['last step'], 'wrote section 1');
  assert.equal(p.blockers, 'none');
});

test('needs-you items: open list items and headings, not the intro or ticked items', () => {
  const md = `# Needs you

The agent writes here anything it must not do on its own.

- Install pandoc to build the PDF (brew install pandoc)
- [ ] Approve the new skill "summarise-journal"
- [x] Sign in to GitHub
## Delete old notes folder?
`;
  assert.deepEqual(parseNeedsYou(md), [
    'Install pandoc to build the PDF (brew install pandoc)',
    'Approve the new skill "summarise-journal"',
    'Delete old notes folder?',
  ]);
  assert.deepEqual(parseNeedsYou('# Needs you\n\nNothing yet.\n'), []);
});

test('reads an agent folder and its newest journal', async () => {
  const root = tempDir();
  const a = join(root, 'hermes-qwen');
  mkdirSync(join(a, 'journal'), { recursive: true });
  writeFileSync(join(a, 'GOALS.md'), GOALS);
  writeFileSync(join(a, 'PROGRESS.md'), 'last step: none\nnext step: start goal 1\n');
  writeFileSync(join(a, 'journal', '2026-12-12.md'), '- old run\n');
  writeFileSync(join(a, 'journal', '2026-12-13.md'), '- 13:00 progress: outlined guide\n- 14:00 done: section 1\n');
  writeFileSync(join(a, 'journal', 'notes.txt'), 'not a journal day');
  const info = await readAgent(root, 'hermes-qwen');
  assert.equal(info.goals.length, 2);
  assert.equal(info.progress['next step'], 'start goal 1');
  assert.deepEqual(info.needsYou, []);
  assert.deepEqual(info.missing, ['NEEDS_YOU.md']);
  assert.equal(info.journal?.date, '2026-12-13');
  assert.equal(info.journal?.lines.length, 2);
});

test('lists agents with goal files first, newest first, and refuses odd names', async () => {
  const root = tempDir();
  for (const id of ['old', 'new', 'empty', '.hidden']) mkdirSync(join(root, id));
  writeFileSync(join(root, 'old', 'GOALS.md'), '');
  writeFileSync(join(root, 'new', 'PROGRESS.md'), '');
  utimesSync(join(root, 'old', 'GOALS.md'), new Date('2026-01-01'), new Date('2026-01-01'));
  assert.deepEqual(await listAgents(root), ['new', 'old', 'empty']);
  assert.deepEqual(await listAgents(join(root, 'missing')), []);
  for (const bad of ['..', '../x', 'a/b', '', '.']) assert.throws(() => safeAgentDir(root, bad));
});
