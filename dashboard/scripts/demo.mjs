// Opens the dashboard with made-up data, so you can see it without llama-server running.
// A fake server answers on 127.0.0.1, a fake log grows every second, and a sample agent
// folder is made in a temp folder. Nothing outside the temp folder is touched.
//
//   npm run demo                         open the window
//   LAD_SCREENSHOT=shot.png npm run demo save a picture of it and quit
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'lad-demo-'));
const log = join(tmp, 'llama-server.log');
const agents = join(tmp, 'Agents');
const hermes = join(tmp, 'hermes-logs');
const agent = join(agents, 'hermes-qwen');
mkdirSync(join(agent, 'journal'), { recursive: true });
mkdirSync(hermes, { recursive: true });
mkdirSync(join(tmp, 'scripts'));
// Stand-in for the repo's start script. In the demo the fake server is already running, so Start stays off.
writeFileSync(join(tmp, 'scripts', 'start-server.sh'), 'echo "This is the demo; it starts nothing."\n');
mkdirSync(join(tmp, 'config', 'models'), { recursive: true });
writeFileSync(join(tmp, 'config', 'local.env.example'), 'LOCAL_MODEL=qwen3.5-9b\nPORT=8080\n');
writeFileSync(join(tmp, 'config', 'models', 'qwen3.5-9b.env'), 'NAME="Qwen3.5-9B Q4_K_M"\n');

writeFileSync(join(agent, 'GOALS.md'), `# Goals

## 1. Quantization study guide (priority: high, status: open)
Write notes/quantization.md explaining quantization, unified memory and the KV cache for a beginner.
Done when: 5 short sections, each with an example, plus a 5-question quiz with answers.

## 2. Tiny todo CLI (priority: medium, status: open)
Build projects/todo-cli in plain JavaScript on Node, no npm install, tests with node --test.
Done when: add, list and done commands work and \`node --test\` passes.

## 3. Benchmark notes (priority: low, status: done)
Summarise last week's bench runs in notes/bench.md.
`);
writeFileSync(join(agent, 'PROGRESS.md'), `starting: write section 3, "The KV cache" (21:00)
# Progress
last step: wrote section 2, "Unified memory", with an example
result: section 2 passes its check; 3 of 5 sections done
next step: section 3, then the quiz
blockers: none
`);
writeFileSync(join(agent, 'NEEDS_YOU.md'), `# Needs you

The agent writes here anything it must not do on its own.

- Install pandoc so the guide can be exported to PDF (brew install pandoc)
- [ ] Approve pending skill "markdown-section-checker"
`);
writeFileSync(join(agent, 'journal', '2026-12-13.md'), [
  '- 17:00 progress: outlined the quantization guide (5 sections)',
  '- 18:00 progress: wrote section 1, "What quantization is"',
  '- 19:00 blocked: tried pandoc for PDF export, not installed; added to NEEDS_YOU',
  '- 20:00 progress: wrote section 2, "Unified memory"',
  '- 21:00 starting: section 3, "The KV cache"',
].join('\n') + '\n');
writeFileSync(join(hermes, 'agent.log'), [
  '2026-12-13 21:00:02 INFO acp: session started (OpenBot)',
  '2026-12-13 21:00:03 INFO model: custom endpoint http://127.0.0.1:8081/v1 (Qwen3.5-9B-Q4_K_M)',
  '2026-12-13 21:00:09 INFO tool: read_file PROGRESS.md',
  '2026-12-13 21:00:15 INFO tool: write_file notes/quantization.md',
  '2026-12-13 21:00:41 WARNING approvals: "brew install pandoc" needs approval; written to NEEDS_YOU.md',
].join('\n') + '\n');

// A made-up llama-server log: start-up lines, then one request every few seconds.
writeFileSync(log, [
  'main: build = 7000 (abc1234)',
  'llama_model_loader: loaded meta data with 42 key-value pairs from /Users/you/models/Qwen3.5-9B-Q4_K_M.gguf',
  'load_tensors: offloaded 33/33 layers to GPU',
  'llama_context: n_ctx = 65536, flash_attn = enabled, type_k = q4_0, type_v = q4_0',
  'main: server is listening on http://127.0.0.1:8081 - starting the main loop',
  'srv  update_slots: all slots are idle',
].join('\n') + '\n');

let task = 100;
const timing = (t, pn, ptps, en, etps) => {
  const pms = (pn / ptps) * 1000, ems = (en / etps) * 1000;
  return [
    `srv  params_from_: Chat format: Hermes 2 Pro`,
    `slot launch_slot_: id  0 | task ${t} | processing task`,
    `slot print_timing: id  0 | task ${t} | prompt eval time = ${pms.toFixed(2).padStart(10)} ms / ${String(pn).padStart(5)} tokens (${(pms / pn).toFixed(2).padStart(8)} ms per token, ${ptps.toFixed(2).padStart(8)} tokens per second)`,
    `slot print_timing: id  0 | task ${t} |        eval time = ${ems.toFixed(2).padStart(10)} ms / ${String(en).padStart(5)} tokens (${(ems / en).toFixed(2).padStart(8)} ms per token, ${etps.toFixed(2).padStart(8)} tokens per second)`,
    `slot print_timing: id  0 | task ${t} |       total time = ${(pms + ems).toFixed(2).padStart(10)} ms / ${String(pn + en).padStart(5)} tokens`,
    `slot      release: id  0 | task ${t} | stop processing: n_tokens = ${pn + en}, truncated = 0`,
    `srv  log_server_r: request: POST /v1/chat/completions 127.0.0.1 200`,
  ];
};
const rnd = (a, b) => a + Math.random() * (b - a);
const oneRequest = () => {
  task += 1;
  const pn = Math.round(rnd(400, 9000));
  appendFileSync(log, timing(task, pn, rnd(250, 420), Math.round(rnd(60, 700)), rnd(12.5, 16.5)).join('\n') + '\n');
};
for (let i = 0; i < 24; i++) oneRequest();
appendFileSync(log, 'srv  update_slots: all slots are idle\n');

let busy = false, decoded = 0;
const timer = setInterval(() => {
  busy = !busy;
  if (busy) decoded = 0; else oneRequest();
}, 2500);
setInterval(() => { if (busy) decoded += 37; }, 1000);

const server = createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/health') return res.end('{"status":"ok"}');
  if (req.url === '/props') {
    return res.end(JSON.stringify({ default_generation_settings: { n_ctx: 65536 }, total_slots: 1, model_path: '/Users/you/models/Qwen3.5-9B-Q4_K_M.gguf', build_info: 'b7000-abc1234', is_sleeping: false }));
  }
  if (req.url === '/slots') {
    return res.end(JSON.stringify([{ id: 0, id_task: task + 1, n_ctx: 65536, is_processing: busy, next_token: { n_decoded: decoded } }]));
  }
  res.statusCode = req.url === '/metrics' ? 501 : 404;
  res.end('{}');
});

server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  const electron = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
  const extra = (process.env.LAD_ELECTRON_ARGS ?? '').split(' ').filter(Boolean);
  const child = spawn(electron, [...extra, root], {
    stdio: 'inherit',
    env: { ...process.env, LAD_CONFIG: join(tmp, 'none.json'), LAD_PORT: String(port), LAD_LOG_FILE: log, LAD_REPO_DIR: tmp, LAD_AGENTS_DIR: agents, LAD_HERMES_LOGS: hermes },
  });
  child.on('exit', (code) => { clearInterval(timer); server.close(); process.exit(code ?? 0); });
});
