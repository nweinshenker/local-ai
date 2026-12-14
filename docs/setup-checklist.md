# Setup checklist

Tick each box as you go, so you can see where you stopped. `bash scripts/check.sh` checks the first group for you.

## Local stack ([README](../README.md#setup))

- [ ] `About This Mac` shows Apple silicon and 16 GB or more
- [ ] 15 GB or more of free disk
- [ ] Model chosen in `config/local.env` (default Qwen3.5-9B; options in `config/models/`)
- [ ] `bash scripts/setup.sh` finished: llama.cpp and the chosen model
- [ ] `bash scripts/start-server.sh` running, and `curl http://127.0.0.1:8080/v1/models` answers (or your `PORT=`)
- [ ] Hermes Agent installed (`hermes --version`)
- [ ] Hermes test: it lists a test folder with a real tool call

## Agent ([always-on-agent.md](always-on-agent.md#install))

- [ ] `bash scripts/setup-agent.sh` made `~/agents/worker/` with goal files, settings and the `goal-loop` job
- [ ] One manual run wrote a "starting:" line and a journal entry
- [ ] Your own goals written in `GOALS.md`

## Keep it running ([always-on-agent.md](always-on-agent.md#keep-it-running))

- [ ] `bash scripts/install-services.sh` installed both services
- [ ] `bash scripts/agent.sh worker cron status` says the scheduler is running
- [ ] Mac plugged in, lid open; automatic login on if it should survive a reboot

## Lock it down ([always-on-agent.md](always-on-agent.md#lock-it-down))

- [ ] Sandbox installed and `agent-sandbox-worker --check` shows nothing broken, or the agent runs in a separate macOS user
- [ ] `bash scripts/check.sh` shows approvals, unattended refusal and skill review in place
- [ ] No messaging channel on this agent, or Signal limited to your own number ([signal.md](signal.md))
- [ ] Cloud fallback decided: none, or added with `fallback add` and that account has a spending limit
- [ ] `flake.lock` committed after `nix flake lock`

## Later

- [ ] After two good days: `bash scripts/setup-agent.sh reviewer`, model chosen, `daily-review` resumed
- [ ] Weekly eval run writes to `journal/evals.md`

## Every week

- [ ] `NEEDS_YOU.md` cleared
- [ ] `/skills pending` and `/memory pending` reviewed (`bash scripts/agent.sh worker`)
- [ ] `cron runs goal-loop` checked for missed or failed runs
- [ ] The eval score, and the fallback's cost if one is set
