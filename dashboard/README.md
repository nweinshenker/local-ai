# Local AI dashboard

A desktop window for your local AI stack, in place of Terminal tabs and `tail -f`. It has two views:

- **Agents**: every agent on this Mac in one list. For each one: whether it's running, the folder it works in, its schedule and next run, the messaging services it's signed in to (Signal, Telegram and any other Hermes supports), whether it's sandboxed, and anything that's wrong.
- **Model server**: llama-server's status and speed, its live log and Hermes's log. It works with any open model that llama-server loads.

![Agents view with sample data](docs/agents.png)

![Model server view with sample data](docs/screenshot.png)

*Pictures from `npm run demo`, which uses made-up data. The second is from before the two views were split; the agent panel now sits in the Agents view.*

## The Agents view

One row per folder in `~/agents/`, plus one for your everyday Hermes (`~/.hermes`) when it exists. Click a row to see that agent's goals, progress and journal on the right; the Hermes log tab then follows that agent too.

| Column | What you see | Where it comes from |
| --- | --- | --- |
| Agent | Working now, running and idle, stopped, or stopped unexpectedly; how many items need you | `.hermes/gateway_state.json` and whether that process still exists; `NEEDS_YOU.md` |
| Workspace | The folder the agent works in, its current step, a button to open it in Finder | The folder itself; `PROGRESS.md` |
| Schedule | Each scheduled job, its cron line, next run, last run and result, and how many runs are kept | `.hermes/cron/jobs.json`, file names in `.hermes/cron/output/` |
| Messaging and guard | Each service and its state; sandboxed or not; starts at login or not | `platforms` in `gateway_state.json`; `~/Library/LaunchAgents/local-ai.agent-<name>.plist` |

Below the list, **Coming up** puts every agent's next runs on one timeline, and **Messaging** lists each service with the agent that holds it and the jobs that deliver to it.

**Problems are found by fixed rules, not by a model**, so the same files always give the same list:

- The state file says running but the process is gone (it crashed or was killed).
- The agent is stopped and has a schedule that isn't paused, so that schedule won't fire.
- The gateway is running but its schedule hasn't ticked for 5 minutes.
- A messaging service isn't connected, or Hermes marked it as needing you.
- A job delivers to a service that isn't connected on that agent.
- A job's last run failed, or it failed twice or more in a row.

The view only reads. To start, stop, pause or change an agent, use the commands in [the guide](../docs/always-on-agent.md).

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
- `hermesLogsDir`: the Hermes log shown when the selected agent has no logs of its own. Defaults to the worker's.
- `everydayHermesDir`: your everyday Hermes home, shown as its own row. Defaults to `~/.hermes`.
- `launchAgentsDir`: where `scripts/install-services.sh` puts its `.plist` files. Defaults to `~/Library/LaunchAgents`.
- `host` must be `127.0.0.1` or `localhost`. Anything else is refused.

## Privacy and safety

- The only network traffic is to llama-server on 127.0.0.1. The window can't reach the network at all, and Chromium's own background checks are switched off.
- The window has no Node access. Text from logs and agent files is shown as plain text, never run as HTML.
- Log lines that look like keys or tokens are masked before they're shown.
- It never reads Hermes's `.env`, `auth.json` or `config.yaml`, so no token or phone number reaches the window. From a Hermes folder it reads `.log` files, `gateway_state.json`, `cron/jobs.json` and the file names in `cron/output/`. A job's prompt and the address after a delivery target (`signal:+1…`) are dropped.
- "Open folder" only opens a folder directly inside `agentsDir`.

## Layout

```
src/core/      pure logic, tested without Electron (log parsing, llama-server client, agent files, the agents list in herd.ts, start/stop)
src/main/      Electron main process and the preload bridge
src/renderer/  the window: HTML, CSS and plain TypeScript
test/          node:test tests
scripts/       build helper and the demo
docs/          the screenshots (decisions are ADRs 0008 to 0013 in ../docs/decisions)
```

## Sources

Checked Dec 13, 2026:
- llama.cpp server README, for `/health`, `/props`, `/slots`, `/metrics` and `/v1/models`: https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- llama.cpp `tools/server/server-context.cpp` (`print_timings`) and `server-common.h` (`SLT_INF`), for the timing line format.
- Hermes Agent `~/.hermes` layout, for `logs/`: https://mer.vin/2026/05/hermes-agent-dot-hermes-folder-layout-soul-secrets-memory-skills/
- Agent folder files: `docs/always-on-agent.md` and `templates/agent/` in the repo.
