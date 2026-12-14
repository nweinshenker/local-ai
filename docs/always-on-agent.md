# Always-on agent: Hermes working toward your goals on a schedule

Hermes Agent runs the whole loop by itself: its built-in scheduler wakes the agent every hour, the agent reads your goals, does one small step, writes down where it stopped, and goes back to sleep. Every piece is MIT-licensed, so it can be used in a business ([ADR 0014](decisions/0014-hermes-cron-replaces-openbot.md)). The model is a setting, not part of the design: Qwen3.5-9B is the default, and any open model in [`config/models/`](../config/models/README.md) can take its place ([ADR 0007](decisions/0007-model-agnostic-local-endpoint.md)).

Why each choice was made is in [docs/decisions/](decisions/README.md), one MADR record per decision.

Read it in this order: [What runs on your Mac](#what-runs-on-your-mac), [Install](#install), [Keep it running](#keep-it-running), [Lock it down](#lock-it-down), [Sandbox](#sandbox-what-each-agent-can-touch), [Cloud fallback](#cloud-fallback), [The goal loop](#the-goal-loop), [Self-improvement](#self-improvement-whats-real-on-a-9b-model), [Weekly check](#weekly-check). [setup-checklist.md](setup-checklist.md) has the same steps as tick boxes.

Facts here were checked on **Dec 14, 2026** against the Hermes Agent source and docs at that date. The scripts were run on Linux against that Hermes and a stand-in model server. The macOS-only parts (launchd services and the macOS sandbox rules) have **not** been run on a Mac yet, so each has a check command below.

## What runs on your Mac

| Piece | Disk | Memory while running | Needed for |
| --- | --- | --- | --- |
| `llama-server` with the chosen model (default Qwen3.5-9B Q4_K_M), 64K context, q4_0 cache | 5 to 9 GB model file | about 7 to 10 GB | Every local run |
| Hermes Agent, with its gateway running in the background | under 1 GB | small | The agent and its schedule |
| Dashboard (optional, [`dashboard/`](../dashboard/README.md)) | about 0.3 GB | an Electron app, like a browser tab or two | Seeing status, logs and the agent's files |
| Nix (optional) | 1 to 2 GB | none | The sandbox |

You don't have to give the laptop over to it. Light apps run fine alongside. Heavy apps (a browser with many tabs, Xcode, video editing) compete for the same unified memory and slow the model down.

**Keep 15 GB or more of disk free.** macOS writes swap to disk when memory gets tight. On a nearly full disk, everything slows down, the model included. `scripts/check.sh` warns when you're under 15 GB.

### One folder per agent

Each agent lives in one folder, `~/agents/<name>/`, and has its own Hermes home inside it ([ADR 0015](decisions/0015-one-folder-per-agent-local-model-cloud-fallback.md)):

```
~/agents/worker/
  GOALS.md  PROGRESS.md  NEEDS_YOU.md     what it's working on
  journal/  notes/  projects/             its work
  .hermes/                                its own Hermes: settings, sign-ins, memory, skills, schedule, logs
```

Your everyday Hermes in `~/.hermes` is not touched. It keeps its own default model (Nous Portal, for example), and nothing the agent learns or breaks reaches it. To run any Hermes command as the agent, use `bash scripts/agent.sh worker <command>`.

## Install

Every step checks first and skips what's already there. None uses sudo or adds a key.

1. **Pick a model, then install and start it.** The default is Qwen3.5-9B. To use another open model, copy `config/local.env.example` to `config/local.env` and set `LOCAL_MODEL` to a profile from [`config/models/`](../config/models/README.md). Set `PORT=8081` there if another program uses 8080.
   ```bash
   bash scripts/setup.sh          # llama.cpp, the downloader, the chosen model
   bash scripts/start-server.sh   # serves it under the name "local"
   ```
2. **Hermes Agent.** If `hermes --version` already prints a version, skip this step. Otherwise:
   ```bash
   curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
   ```
   Then open a new Terminal window so the `hermes` command is found.
3. **Create the agent.**
   ```bash
   bash scripts/setup-agent.sh
   ```
   It makes `~/agents/worker/`, copies the goal files, writes the agent's Hermes settings from [`config/agent-config.yaml`](../config/agent-config.yaml) (the local model on your port, approvals, skill and memory review), and schedules the hourly job `goal-loop` from 9 AM to 11 PM.
4. **Try one run by hand.**
   ```bash
   bash scripts/agent.sh worker chat -q "$(cat templates/agent/routine-prompt.md)"
   ```
   It works when `PROGRESS.md` shows a new "starting:" line and `journal/` has today's file. The first reply can take a minute or more while the model reads Hermes's long system prompt.
5. **Check.** `bash scripts/check.sh` lists what's done and what's left.

### Who does what

| Job | Done by | Notes |
| --- | --- | --- |
| Wake the agent on a schedule | Hermes cron, run by the agent's gateway | The gateway checks every 60 seconds. No gateway, no runs |
| Keep a standing goal | `GOALS.md`, read by the job's prompt | Each run starts with an empty chat |
| Remember across runs | Files in the agent's folder, plus Hermes memory and skills in its `.hermes` | |
| Ask before risky commands | Hermes approvals | In a scheduled run nobody can answer, so risky commands are refused |
| Limit what it can touch | The [sandbox](#sandbox-what-each-agent-can-touch) | Without it, the agent can touch whatever you can |
| Show what's happening | The [dashboard](../dashboard/README.md)'s Agents view (every agent, its folder, schedule and messaging services in one list), `hermes cron` commands, the journal | |

## Keep it running

Three things have to hold: the Mac is awake, the two programs restart themselves, and you can see a missed run.

```bash
bash scripts/install-services.sh
```

This installs two launchd services for your user account, with no sudo:

| Service | Runs | Log |
| --- | --- | --- |
| `local-ai.llama-server` | `scripts/start-server.sh`, wrapped in `caffeinate -i` so the Mac doesn't idle-sleep while it runs | `~/local-ai/llama-server.log` |
| `local-ai.agent-worker` | The agent's Hermes gateway, inside its sandbox if one is installed | `~/agents/worker/.hermes/logs/service.log` |

Both start when you log in and restart within 30 seconds if they crash. To have them come back after a reboot without you, turn on automatic login (System Settings > Users & Groups). If you had started `llama-server` by hand, stop that one first; the service takes over.

- **See the files first:** `DRY_RUN=1 bash scripts/install-services.sh` prints both and changes nothing.
- **Is it alive?** `bash scripts/agent.sh worker cron status` says whether the scheduler is ticking and when the next run is. `bash scripts/agent.sh worker cron runs goal-loop` lists past runs, including missed ones.
- **Stop it:** `launchctl bootout gui/$(id -u)/local-ai.agent-worker` (and the same with `local-ai.llama-server`). Stopping the model server gives its memory straight back.
- **Missed runs:** when the Mac was asleep or off, Hermes runs a missed job once when it's back, not once for every missed hour.

A laptop sleeps when the lid closes, whatever `caffeinate` says, so keep it open and plugged in. If the agent must run day and night, the README's Mac mini comparison is the place to look.

## Lock it down

An agent that runs while you sleep needs limits it can't talk its way past. Each one below is set outside the agent, because a rule written in the prompt is only a request ([ADR 0005](decisions/0005-guardrails-outside-the-agent.md)).

| Guardrail | Setting | Why |
| --- | --- | --- |
| Folder, network and private files | The [sandbox](#sandbox-what-each-agent-can-touch) | The operating system refuses what the rules don't allow |
| Separate account (if you skip the sandbox) | Run the agent in its own macOS user with no work sign-ins, SSH keys or saved passwords | Without a sandbox, a Hermes agent has the same access as your account |
| Command approvals | `approvals.mode: manual` in the agent's `config.yaml` | Hermes asks about every risky command for the first week |
| Hard blocks | The `deny:` list in that file (push, curl into a shell, sudo, `rm -rf`) | Refused before any other setting is checked |
| Unattended runs | `cron_mode: deny`, `unattended_mode: deny` | With nobody there to answer, a risky command is refused |
| Skills and memory | `skills.write_approval: true`, `memory.write_approval: true` | You see every self-written method and memory before it's used |
| Its own rules | The sandbox's config lock | The agent can't edit its own `config.yaml` or `.env` to loosen any of the above |
| Money | A spending limit on any cloud account the agent can use, including the [fallback](#cloud-fallback) | A limit makes requests fail once it's spent |
| Reaching people | Start with no channel. When you want one, use Signal limited to your own number ([signal.md](signal.md)) | It can't send what it has no channel for; anything outward goes to `NEEDS_YOU.md` |

`scripts/setup-agent.sh` writes the approvals and review settings for you. `bash scripts/check.sh` confirms they're still there.

## Sandbox: what each agent can touch

[`nix/agents.nix`](../nix/agents.nix) holds one short entry per agent: its folder, its network access, the programs on its PATH, and the private folders it can't read. Nix builds that into a command, `agent-sandbox-<name>`, that runs anything inside those limits. macOS enforces them with its built-in sandbox ([ADR 0016](decisions/0016-nix-defined-sandbox-per-agent.md)).

| Rule | What the worker gets |
| --- | --- |
| Write | Only `~/agents/worker/`, temporary files, and Hermes's small lock folder |
| Read | Everything except the private folders listed: `~/.ssh`, `~/.aws`, keychains, browser profiles, `~/Documents`, `~/Desktop`, `~/Downloads`, your everyday `~/.hermes`, and more |
| Network | `web`: this Mac, plus HTTPS and DNS. Set `local` for this Mac only |
| Its own rules | Can't change its own `config.yaml` or `.env` |
| Tools | git, node, python, ripgrep, jq and the usual shell tools. No curl, ssh or package managers on its PATH |

**Set it up** (once Nix is installed; see [nixos.org/download](https://nixos.org/download)):

```bash
cd ~/local-ai
nix flake lock                           # pins the package versions; commit flake.lock
nix profile install .#sandbox-worker     # puts agent-sandbox-worker on your PATH
agent-sandbox-worker --show              # print the rules
agent-sandbox-worker --check             # try each rule and print what held
bash scripts/install-services.sh         # restart the agent inside the sandbox
```

**Run `--check` before you trust it.** On Linux every rule held in testing, and the real Hermes gateway ran a scheduled job inside the sandbox. The macOS rules were written from Apple's rule language without a Mac to run them on. If `--check` reports a broken rule, or the gateway won't start (look at `~/agents/worker/.hermes/logs/service.log`), move `agent-sandbox-worker` off your PATH with `nix profile remove`, run `install-services.sh` again to go back to unsandboxed, and use a separate macOS account until the rule is fixed.

**Change what an agent can do:** edit its entry in `nix/agents.nix`, then `nix profile upgrade --all` and `bash scripts/install-services.sh`. To add an agent, add an entry and run `bash scripts/setup-agent.sh <name>`.

**What it doesn't do:**

- The tool list is a default, not a wall. A program not on the PATH can still be run by its full path. The folder and network rules are the wall.
- `network: web` allows HTTPS to any site, not just the fallback provider. macOS's sandbox filters by port, not by site name. With `local`, the agent is fully offline and the cloud fallback can't work.
- macOS's `sandbox-exec` is marked deprecated by Apple, though macOS itself still relies on the same mechanism. If a macOS update breaks it, `--check` will show it.
- Commands you run yourself with `scripts/agent.sh` are not sandboxed. Only the background service is.

## Cloud fallback

The agent's main model is the local one. A fallback is a cloud model Hermes switches to when the local model fails: the server is down, or it keeps returning errors. Without one, a run simply fails and the next hour tries again.

```bash
bash scripts/agent.sh worker fallback add     # pick a provider and model; sign in if asked
bash scripts/agent.sh worker fallback list    # what it would use
bash scripts/agent.sh worker fallback check   # is it usable right now?
bash scripts/agent.sh worker fallback clear   # back to fully local
```

What to know before turning it on:

- **It costs money and sends data out.** A fallback run sends the agent's prompt and files to the cloud provider. Give that account a spending limit.
- **It can hide local failures.** If the local server is down for a day, every run quietly goes to the cloud. `bash scripts/check.sh` shows whether a fallback is set, and the llama-server log shows which runs actually reached the local model. Turn the fallback off (`fallback clear`) while you're benchmarking the local model.
- **It needs `network: web`** in the agent's sandbox entry.
- **The job must stay unpinned.** `setup-agent.sh` creates `goal-loop` without a fixed model, so it follows the agent's main model and may fall back. A job pinned with `--model` or `--pin` never falls back.
- **The sign-in is the agent's own.** The agent's Hermes home is separate, so signing in to a provider there doesn't share your everyday Hermes login.

## The goal loop

The agent forgets the chat between runs, so everything it needs lives in files in its folder. After a crash, a reboot or a week away, the next run reads the files and carries on ([ADR 0003](decisions/0003-agent-state-in-files.md)).

| File | Holds | Written by |
| --- | --- | --- |
| `GOALS.md` | Each goal with a "done when" test, a priority and a status | You; the reviewer may propose edits |
| `PROGRESS.md` | The checkpoint: last step, next step, blockers | The agent, every run |
| `journal/YYYY-MM-DD.md` | One line per run | The agent |
| `NEEDS_YOU.md` | Anything that needs your yes | The agent; you clear it |

1. **Write your goals.** Edit `~/agents/worker/GOALS.md`. The two starter goals stay inside the folder and are easy to check.
2. **Test one run by hand** (Install step 4).
3. **Let the schedule run.** `goal-loop` fires on the hour from 9 AM to 11 PM. Change it with `bash scripts/agent.sh worker cron edit goal-loop --schedule "0 8-20 * * 1-5"`, pause it with `cron pause goal-loop`, and run it now with `cron run goal-loop`.
4. **After two good days, add a reviewer.** `bash scripts/setup-agent.sh reviewer` makes a second agent with a daily job, created paused. Choose a stronger cloud model for it (`bash scripts/agent.sh reviewer model`), install its service, then `cron resume daily-review`. It writes proposals to its own `notes/` and you accept them, because a reviewer that rewrites goals on its own quietly changes what the agent works toward.

**Why small steps and hourly runs:** a small local model loses the thread in long sessions, and each run starts with an empty chat. Short runs keep the context small, which keeps the model fast on 16 GB, and a bad run wastes 20 minutes, not a night.

**One model, one job at a time.** `llama-server` runs with `-np 1`, so it serves one request at a time. If you chat with the local model while a scheduled run is going, the two take turns and both slow down.

## Self-improvement: what's real on a 9B model

The realistic version is an agent that gets better at its methods, not one that makes itself smarter. Hermes improves by writing **skills**: short instruction files in the agent's `.hermes/skills/` that record a method that worked.

The model's weights never change, so the local model on day 60 is exactly as capable as on day 1. Only its notes get better. Swapping in a newer open model is the other way it improves, and the weekly eval score shows whether the swap helped. The bigger risk is a small model grading its own work: it tends to call weak work good, writes that method into a skill, and every later run copies it. Two outside checks handle that ([ADR 0006](decisions/0006-self-improvement-through-reviewed-skills.md)):

- **You approve skill changes.** With `skills.write_approval: true`, every skill write waits until you review it: in `bash scripts/agent.sh worker`, run `/skills pending`, `/skills diff <id>`, then `/skills approve <id>` or `/skills reject <id>`.
- **The eval set decides what stays.** Once a week, run the [eval task set](../README.md#eval-task-set) and write the score to `journal/evals.md`. A skill change stays only if the score holds or rises.

## Weekly check

Ten minutes a week:

1. Read `NEEDS_YOU.md` and clear what you've decided.
2. Skim the last week of `journal/`, and `bash scripts/agent.sh worker cron runs goal-loop` for missed or failed runs.
3. In `bash scripts/agent.sh worker`, run `/skills pending` and `/memory pending`, and approve or reject each one.
4. `bash scripts/check.sh`, and `agent-sandbox-worker --check` if you use the sandbox.
5. If a fallback is set, look at that provider's usage page for what it cost.
6. After the first clean week, consider switching `approvals.mode` from `manual` to `smart`.

## Troubleshooting

- **`cron status` says the scheduler isn't running.** The gateway is down. `launchctl print gui/$(id -u)/local-ai.agent-worker` shows its state, and `~/agents/worker/.hermes/logs/` has its logs. Run `bash scripts/install-services.sh` again.
- **Runs fail with HTTP 400 from the local server.** Some Qwen chat templates accept only some reasoning levels. In the agent's `config.yaml`, declare the levels the model accepts, as shown under "Reasoning levels a custom model accepts" in Hermes's provider docs.
- **The port changed.** Edit `model.base_url` in `~/agents/worker/.hermes/config.yaml`. If the sandbox's config lock is on, that's fine: you edit it, the agent can't.
- **A job shows `blocked_config`.** Hermes checks a job's settings before spending any tokens. `bash scripts/agent.sh worker cron doctor` says what's missing.

## Sources

Read Dec 14, 2026, from the Hermes Agent repository (github.com/NousResearch/hermes-agent, `apps/docs/content/en/`): scheduled tasks (cron), fallback providers, agents (profiles), running many gateways, security, configuration, the CLI reference, and Nix setup. The Hermes commands in the scripts were run against that source. Apple's sandbox rule language has no current official reference; the macOS rules follow the forms used in Apple's own profiles in `/System/Library/Sandbox/Profiles`.
