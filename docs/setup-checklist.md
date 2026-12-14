# Setup checklist

Tick each box as you go, so you can see where you stopped. `bash scripts/check.sh` checks the first group for you.

## Local stack ([README](../README.md#setup))

- [ ] `About This Mac` shows Apple silicon and 16 GB or more
- [ ] 15 GB or more of free disk
- [ ] Model chosen in `config/local.env` (default Qwen3.5-9B; options in `config/models/`)
- [ ] `bash scripts/setup.sh` finished: llama.cpp and the chosen model
- [ ] `bash scripts/start-server.sh` running, and `curl http://127.0.0.1:8080/v1/models` answers (or your `PORT=`)
- [ ] Hermes Agent installed (`hermes --version`)
- [ ] Hermes has the `local` option (model `local`, your port), or `hermes model` set to it
- [ ] No `fallback_providers:` in `~/.hermes/config.yaml`
- [ ] Hermes test: it lists a test folder with a real tool call

## Lock it down ([always-on-agent.md](always-on-agent.md#lock-it-down))

- [ ] OpenBot runs in a separate macOS user, or a folder with nothing important
- [ ] [`config/hermes-approvals.yaml`](../config/hermes-approvals.yaml) merged into `~/.hermes/config.yaml`
- [ ] `/skills approval on` in `hermes`
- [ ] OpenBot agent access: **Workspace only**
- [ ] OpenBot **Skill learning: Ask first**
- [ ] No crypto wallet, no Slack, Telegram or email on this agent
- [ ] Any cloud key has a monthly spending limit

## Goal loop ([always-on-agent.md](always-on-agent.md#the-goal-loop))

- [ ] Goal files copied into `~/OpenBot/Agents/<agent-id>/`
- [ ] One manual run wrote a "starting:" line and a journal entry
- [ ] Hourly routine created, 9 AM to 11 PM, test run passed
- [ ] Mac plugged in, `caffeinate -i` running
- [ ] After two good days: daily reviewer agent added
- [ ] Weekly eval routine writes to `journal/evals.md`

## Every week

- [ ] `NEEDS_YOU.md` cleared
- [ ] `/skills pending` reviewed
- [ ] `hermes curator ledger` and the eval score checked
