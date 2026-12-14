# Local AI dashboard

A desktop window for your local AI stack, in place of Terminal tabs and `tail -f`. It shows llama-server's status and speed, its live log, Hermes's log, and your agent's goals, progress, journal and anything waiting on you. It works with any open model that llama-server loads.

![Dashboard with sample data](docs/screenshot.png)

*Picture from `npm run demo`, which uses made-up data.*

## What it shows

| Part | What you see | Where it comes from |
| --- | --- | --- |
| Status bar | Running, loading, stopped, or another program on the port; model, context, slots, pid | llama-server's `/health`, `/props`, `/v1/models` |
| Prefill and decode | Tokens per second for the last request, plus the average of the last 10 | The `prompt eval time` and `eval time` lines llama-server logs after each request |
| Right now | Idle, or which task is running and how many tokens it has written | `/slots` |
| Memory | How much llama-server holds, against everything in use | `ps` for the server's process; macOS totals |
| Disk free | Free space, amber under 15 GB, red under 10 GB | The disk your home folder is on |
| Speed per request | Prefill, decode and tokens for the last 30 requests | The same log lines |
| Logs | llama-server's log or the agent's newest Hermes log, live, with filters for requests or warnings and errors | `~/local-ai/llama-server.log`, `~/agents/worker/.hermes/logs/*.log` |
| Agent | Needs you, progress, goals with status, today's journal | `GOALS.md`, `PROGRESS.md`, `NEEDS_YOU.md`, `journal/` in the agent's folder |

**Why the speed comes from the log:** llama-server's `/metrics` page only answers when it's started with `--metrics`, and it gives running averages. The log has a line for every request, so slow outliers show up. If you add `--metrics`, the dashboard also reads it.

## Run it

```bash
cd ~/local-ai/dashboard     # wherever this folder lives
npm install                 # electron, typescript, @types/node; about 250 MB, mostly Electron
npm run demo                # try it with made-up data first
npm start                   # the real thing
npm test                    # 31 tests, no window needed
```

It needs Node 20 or newer. The demo runs a fake server on 127.0.0.1 and writes sample files to a temp folder only.

## Start and Stop

- **Start** runs your repo's `scripts/start-server.sh` with the dashboard's port and model profile, so the server gets the same flags as in Terminal. Output goes to the log file, which the dashboard shows. The server keeps running if you close the window.
- **Stop** asks for a second click, then sends a clean shutdown (SIGTERM) only if the process on the port is `llama-server`. Any other program on the port is never touched.
- Nothing in the dashboard deletes files.

## Settings

Everything has a default that matches the repo. The port and model profile come from the repo's `config/local.env` (or `local.env.example`), the same file its scripts read, so the dashboard starts and watches what the scripts would. To change something for the dashboard alone, create `~/.config/local-ai-dashboard/config.json` with only the keys you need:

```json
{
  "port": 8081,
  "repoDir": "~/local-ai",
  "model": "gemma-4-e4b",
  "agentsDir": "~/agents",
  "agentId": "",
  "hermesLogsDir": "~/agents/worker/.hermes/logs"
}
```

- `port`: defaults to `PORT` in `config/local.env`. Set `PORT=8081` there if another program has 8080, and the scripts and dashboard both follow.
- `model`: a profile name from [`config/models/`](../config/models/README.md), passed to the start script as `LOCAL_MODEL`. Defaults to `LOCAL_MODEL` in `config/local.env`. The status bar shows the model file that's actually loaded, since the API name is always `local`.
- `agentsDir`: the folder `scripts/setup-agent.sh` makes agents in. Each subfolder with goal files is one agent. Set it here if you used `AGENTS_DIR=`.
- `hermesLogsDir`: defaults to the worker's own Hermes logs. Point it at `~/.hermes/logs` to watch your everyday Hermes instead.
- `host` must be `127.0.0.1` or `localhost`. Anything else is refused.

## Privacy and safety

- The only network traffic is to llama-server on 127.0.0.1. The window can't reach the network at all, and Chromium's own background checks are switched off.
- The window has no Node access. Text from logs and agent files is shown as plain text, never run as HTML.
- Log lines that look like keys or tokens are masked before they're shown.
- It never reads Hermes's `.env` or `auth.json`, only `.log` files.

## Layout

```
src/core/      pure logic, tested without Electron (log parsing, llama-server client, agent files, start/stop)
src/main/      Electron main process and the preload bridge
src/renderer/  the window: HTML, CSS and plain TypeScript
test/          node:test tests
scripts/       build helper and the demo
docs/          the screenshot (decisions are ADRs 0008 to 0013 in ../docs/decisions)
```

## Sources

Checked Dec 13, 2026:
- llama.cpp server README, for `/health`, `/props`, `/slots`, `/metrics` and `/v1/models`: https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- llama.cpp `tools/server/server-context.cpp` (`print_timings`) and `server-common.h` (`SLT_INF`), for the timing line format.
- Hermes Agent `~/.hermes` layout, for `logs/`: https://mer.vin/2026/05/hermes-agent-dot-hermes-folder-layout-soul-secrets-memory-skills/
- Agent folder files: `docs/always-on-agent.md` and `templates/agent/` in the repo.
