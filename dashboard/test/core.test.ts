import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { localUrl } from '../src/core/localUrl';
import { parsePrometheus, toServerMetrics } from '../src/core/metrics';
import { isLlamaServer, parseLsof } from '../src/core/proc';
import { redact } from '../src/core/redact';
import { mkdirSync, writeFileSync } from 'node:fs';
import { defaults, loadConfig, mergeConfig, readRepoEnv } from '../src/core/config';
import { tempDir } from './helpers';

test('only builds addresses on this computer', () => {
  assert.equal(localUrl('127.0.0.1', 8081, '/health'), 'http://127.0.0.1:8081/health');
  assert.equal(localUrl('localhost', 8081, '/slots'), 'http://localhost:8081/slots');
  assert.throws(() => localUrl('example.com', 80, '/'));
  assert.throws(() => localUrl('192.168.1.5', 8081, '/health'));
  assert.throws(() => localUrl('127.0.0.1', 8081, '//evil.example/x'));
  assert.throws(() => localUrl('127.0.0.1', 8081, '@evil.example/'));
  assert.throws(() => localUrl('127.0.0.1', 70000, '/'));
});

test('parses /metrics text', () => {
  const text = [
    '# HELP llamacpp:prompt_tokens_seconds Average prompt throughput in tokens/s.',
    '# TYPE llamacpp:prompt_tokens_seconds gauge',
    'llamacpp:prompt_tokens_seconds 412.5',
    'llamacpp:predicted_tokens_seconds 14.2',
    'llamacpp:requests_processing 1',
    'llamacpp:spec_decode_num_accepted_tokens_per_pos_total{position="0"} 3',
  ].join('\n');
  assert.equal(parsePrometheus(text).size, 3);
  assert.deepEqual(toServerMetrics(text), {
    promptTokensPerSecond: 412.5, predictedTokensPerSecond: 14.2,
    promptTokensTotal: undefined, predictedTokensTotal: undefined, requestsProcessing: 1,
  });
});

test('reads lsof output and recognises llama-server', () => {
  assert.deepEqual(parseLsof('p4242\ncllama-server\nf7\n'), [{ pid: 4242, command: 'llama-server' }]);
  assert.deepEqual(parseLsof(''), []);
  assert.ok(isLlamaServer('/opt/homebrew/bin/llama-server -m /Users/x/models/q.gguf --port 8081'));
  assert.ok(isLlamaServer('llama-server'));
  assert.ok(!isLlamaServer('/usr/bin/python3 -m http.server 8080'));
  assert.ok(!isLlamaServer('/usr/bin/python3 fake-llama-server.py'));
});

test('hides keys and tokens in log lines', () => {
  assert.equal(redact('using key sk-abcdefghijklmnop1234'), 'using key sk-[hidden]');
  assert.equal(redact('Authorization: Bearer abcdefghijklmnopqrstuvwxyz'), 'Authorization: Bearer [hidden]');
  assert.equal(redact('api_key=supersecretvalue123'), 'api_key=[hidden]');
  assert.equal(redact('prompt eval time = 812 ms'), 'prompt eval time = 812 ms');
});

test('settings: defaults match the repo, and remote hosts are refused', () => {
  const d = defaults('/Users/n');
  assert.equal(d.port, 8080);
  assert.equal(d.logFile, '/Users/n/local-ai/llama-server.log');
  assert.equal(d.startScript, '/Users/n/local-ai/scripts/start-server.sh');
  assert.equal(d.agentsDir, '/Users/n/agents');
  assert.equal(d.hermesLogsDir, '/Users/n/agents/worker/.hermes/logs');
  assert.equal(d.everydayHermesDir, '/Users/n/.hermes');
  assert.equal(d.launchAgentsDir, '/Users/n/Library/LaunchAgents');
  assert.throws(() => mergeConfig(d, { host: '10.0.0.2' }, '/Users/n'));
  assert.throws(() => mergeConfig(d, { port: 'abc' }, '/Users/n'));
  const moved = mergeConfig(d, { repoDir: '~/code/local-ai', port: 8090 }, '/Users/n');
  assert.equal(moved.logFile, join('/Users/n/code/local-ai', 'llama-server.log'));
  assert.equal(moved.port, 8090);
  assert.equal(loadConfig('/nonexistent-home', { LAD_PORT: '9000' }).port, 9000);
});

test('settings: port and model profile come from the repo\'s config/local.env', () => {
  const home = tempDir();
  const repo = join(home, 'local-ai');
  mkdirSync(join(repo, 'config'), { recursive: true });
  writeFileSync(join(repo, 'config', 'local.env.example'), 'LOCAL_MODEL=qwen3.5-9b\nMODEL_DIR="$HOME/models"\nPORT=8080\n');
  assert.deepEqual(readRepoEnv(repo), { port: 8080, model: 'qwen3.5-9b' });
  // local.env wins over the example, as in scripts/lib.sh
  writeFileSync(join(repo, 'config', 'local.env'), '# mine\nLOCAL_MODEL="gemma-4-e4b"  # small one\nPORT=8081\n');
  const cfg = loadConfig(home, {});
  assert.equal(cfg.port, 8081);
  assert.equal(cfg.model, 'gemma-4-e4b');
  // the dashboard's own settings, then LAD_* variables, win over the repo
  const settings = join(home, 'dash.json');
  writeFileSync(settings, JSON.stringify({ port: 8090, model: 'mellum2.1-12b-a2.5b' }));
  const own = loadConfig(home, { LAD_CONFIG: settings });
  assert.equal(own.port, 8090);
  assert.equal(own.model, 'mellum2.1-12b-a2.5b');
  assert.equal(loadConfig(home, { LAD_CONFIG: settings, LAD_PORT: '9000' }).port, 9000);
  // a value that isn't a plain profile name is ignored
  writeFileSync(join(repo, 'config', 'local.env'), 'LOCAL_MODEL=../../etc/x\n');
  assert.deepEqual(readRepoEnv(repo), {});
});
