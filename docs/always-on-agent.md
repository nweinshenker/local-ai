# Always-on agent: OpenBot running Hermes toward your goals

OpenBot can already run Hermes Agent on a local open model, so the missing piece is a schedule and a goal file, not new software. An OpenBot routine wakes the Hermes agent every hour. The model is a setting, not part of the design: Qwen3.5-9B is the default, and any open model in [`config/models/`](../config/models/README.md) can take its place ([ADR 0007](decisions/0007-model-agnostic-local-endpoint.md)). The agent reads your goals, does one small step, writes down where it stopped, and goes back to sleep.

Why each choice was made is in [docs/decisions/](decisions/README.md), one MADR record per decision.

Read it in this order: [What runs on your Mac](#what-runs-on-your-mac), [Install](#install), [Lock it down](#lock-it-down), [The goal loop](#the-goal-loop), [Self-improvement](#self-improvement-whats-real-on-a-9b-model), [Weekly check](#weekly-check). [setup-checklist.md](setup-checklist.md) has the same steps as tick boxes.

Facts here were checked on **Dec 13, 2026** against OpenBot 0.88.0 to 0.89.0 and Hermes Agent 0.21. Menu names come from OpenBot's README and changelog, so they may read slightly differently in the app.

## What runs on your Mac

| Piece | Disk | Memory while running | Needed for |
| --- | --- | --- | --- |
| `llama-server` with the chosen model (default Qwen3.5-9B Q4_K_M), 64K context, q4_0 cache | 5 to 9 GB model file | about 7 to 10 GB | Every local run |
| Hermes Agent | under 1 GB | small | The agent itself |
| OpenBot | about 0.5 GB | an Electron app, like a browser tab or two | Schedule, approval cards, history |

You don't have to give the laptop over to it. Light apps run fine alongside. Heavy apps (a browser with many tabs, Xcode, video editing) compete for the same unified memory and slow the model down. Stop `llama-server` with Ctrl-C and its memory comes straight back.

**Keep 15 GB or more of disk free.** macOS writes swap to disk when memory gets tight. On a nearly full disk, everything slows down, the model included. `scripts/check.sh` warns when you're under 15 GB.

## Install

Every step checks first and skips what's already there.

1. **Pick a model, then install and start it.** The default is Qwen3.5-9B. To use another open model, copy `config/local.env.example` to `config/local.env` and set `LOCAL_MODEL` to a profile from [`config/models/`](../config/models/README.md), which lists today's models that fit 16 GB and why you'd pick each. Set `PORT=8081` there if another program uses 8080.
   ```bash
   bash scripts/setup.sh          # llama.cpp, the downloader, the chosen model
   bash scripts/start-server.sh   # serves it under the name "local"
   ```
   Leave that Terminal window open. Its log shows each request with its timing.
2. **Hermes Agent.** If `hermes --version` already prints a version, skip this step. Otherwise:
   ```bash
   curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
   ```
   Then open a new Terminal window so the `hermes` command is found. OpenBot uses this same copy and your `~/.hermes` folder. If Hermes is missing, OpenBot's Download button on the Hermes row runs the same official installer.
3. **Point Hermes at the local model.** The server always calls its model `local`, whichever model file it loaded, so Hermes is set up once. If you're signed in to Nous Portal and want to keep it for everyday chats, leave the portal as the default and add the local server as a second option ([ADR 0004](decisions/0004-nous-portal-and-local-qwen-side-by-side.md)). Add this to `~/.hermes/config.yaml`, with your port:
   ```yaml
   model_aliases:
     local:
       model: local
       provider: custom
       base_url: "http://127.0.0.1:8080/v1"
   ```
   In a Hermes chat, `/model local` switches to it. In OpenBot, pick the local model in the agent's model picker. If the picker doesn't list it, make it the default instead: run `hermes model`, choose **Custom endpoint**, enter that base URL, a blank API key, model name `local` and context length `65536`, and reach portal models with `/model <name> --provider nous`. Either way, run `hermes`, ask it to list a test folder, and check that it runs a real tool call.
4. **Connect OpenBot.** In **Server settings > Providers**, find the **Hermes Agent** row. Create an agent with Hermes as its provider and pick the local model. OpenBot starts Hermes with `hermes acp`.
5. **Check.** `bash scripts/check.sh` (add `PORT=8081` if you moved the port) lists what's done and what's left.

### How OpenBot and Hermes split the work

OpenBot talks to Hermes over ACP (Agent Client Protocol). ACP leaves out some Hermes features, so each job lands on one side:

| Job | Who does it | Why |
| --- | --- | --- |
| Wake the agent on a schedule | OpenBot routine | Hermes cron is left out of ACP sessions and needs `hermes gateway` running |
| Keep a standing goal | `GOALS.md` that the routine reads | Hermes `/goal` isn't implemented over ACP |
| Remember across runs | Hermes memory and skills in `~/.hermes`, plus files in the agent's folder | OpenBot applies Hermes memories, skills and `SOUL.md` to its agents |
| Ask before risky commands | Hermes asks, OpenBot shows the card | Fixed in OpenBot 0.82.0 |
| Limit where it writes | OpenBot's **Workspace only** access | Works for Hermes on macOS since 0.85.0 |

Don't run OpenBot's routine and Hermes's own `/loop` or cron at the same time on one `llama-server` started with `-np 1`. It serves one request at a time, so they'd take turns and both slow down.

## Lock it down

An agent that runs while you sleep needs limits it can't talk its way past. Each one below is set outside the agent, in a setting or a separate account, because a rule written in the prompt is only a request.

| Guardrail | Setting | Why |
| --- | --- | --- |
| Separate account | Run OpenBot in its own macOS user with no work sign-ins, SSH keys or saved passwords | OpenBot's README says full local access "is an explicit current product decision, not a security boundary" |
| Folder limit | Agent access: **Workspace only** | New agents start on Full access, so you change it yourself |
| Command approvals | Merge [`config/hermes-approvals.yaml`](../config/hermes-approvals.yaml) into `~/.hermes/config.yaml` | Manual mode asks you about every risky command for the first week |
| Hard blocks | The `deny:` list in that file (push, curl into a shell, sudo, `rm -rf`) | Refused before any other setting is checked |
| Unattended runs | `cron_mode: deny`, `unattended_mode: deny` | With nobody there to answer, a risky command is refused |
| Skills | In `hermes`, run `/skills approval on`. In OpenBot, **Server settings > Memory > Skill learning: Ask first** | You see every self-written method before it's used |
| Money | Don't connect OpenBot's crypto wallet (**Server settings > Vault > Crypto**). Give any cloud key a hard cap, such as an OpenRouter key limit of $10 a month | The wallet pays sites with real funds; a key limit makes requests fail once it's spent |
| Reaching people | Don't connect Slack, Telegram, WhatsApp or email at first | It can't send what it has no channel for; anything outward goes to `NEEDS_YOU.md` |
| No cloud fallback | No `fallback_providers:` in `~/.hermes/config.yaml` while you test | A fallback costs money and hides local failures |

OpenBot is licensed under PolyForm Noncommercial 1.0.0, which covers personal use like this. Using it in a business needs a paid licence.

## The goal loop

The agent forgets the chat between runs, so everything it needs lives in four files in its folder (`~/OpenBot/Agents/<agent-id>/`). After a crash, a reboot or a week away, the next run reads the files and carries on.

| File | Holds | Written by |
| --- | --- | --- |
| `GOALS.md` | Each goal with a "done when" test, a priority and a status | You; the reviewer may propose edits |
| `PROGRESS.md` | The checkpoint: last step, next step, blockers | The agent, every run |
| `journal/YYYY-MM-DD.md` | One line per run | The agent |
| `NEEDS_YOU.md` | Anything that needs your yes | The agent; you clear it |

**Set it up** (from your `~/local-ai` clone):

```bash
cd ~/local-ai
AGENT=~/OpenBot/Agents/<agent-id>      # the folder name is in the agent's settings
mkdir -p "$AGENT"/{journal,notes,projects}
cp -n templates/agent/{GOALS,PROGRESS,NEEDS_YOU}.md "$AGENT"/
```

`cp -n` won't overwrite files that are already there.

1. **Test one run by hand.** Paste [`templates/agent/routine-prompt.md`](../templates/agent/routine-prompt.md) into the agent's chat. It works when `PROGRESS.md` shows a new "starting:" line and `journal/` has today's file.
2. **Make the routine.** On the Schedule page, use **Create Routine**, paste the same prompt, and set it to every 60 minutes from 9 AM to 11 PM. Run its test once. Keep the Mac plugged in and awake with `caffeinate -i`.
3. **After two good days, add a reviewer.** Make a second agent on a stronger cloud model (OpenBot's Claude Code backend is the easiest) with **Ask first** access and a daily routine using [`templates/agent/reviewer-prompt.md`](../templates/agent/reviewer-prompt.md). It proposes edits and you accept them, because a reviewer that rewrites goals on its own quietly changes what the agent works toward.

**Why small steps and hourly runs:** a small local model loses the thread in long sessions, and each run starts with an empty chat. Short runs keep the context small, which keeps the model fast on 16 GB, and a bad run wastes 20 minutes, not a night. OpenBot runs a missed routine once after the Mac wakes, not once for every missed hour.

## Self-improvement: what's real on a 9B model

The realistic version is an agent that gets better at its methods, not one that makes itself smarter. Hermes improves by writing **skills**: short instruction files in `~/.hermes/skills/` that record a method that worked. A curator marks skills unused for 14 days as stale and archives them after 30, never deleting.

The model's weights never change, so the local model on day 60 is exactly as capable as on day 1. Only its notes get better. Swapping in a newer open model is the other way it improves, and the weekly eval score shows whether the swap helped. The bigger risk is a small model grading its own work: it tends to call weak work good, writes that method into a skill, and every later run copies it. Two outside checks handle that:

- **You approve skill changes.** With `/skills approval on`, every skill write waits in `~/.hermes/pending/skills/` until you run `/skills diff <id>` and then `/skills approve <id>` or `/skills reject <id>`.
- **The eval set decides what stays.** Once a week, a routine runs the [eval task set](../README.md#eval-task-set) and writes the score to `journal/evals.md`. A skill change stays only if the score holds or rises. If it drops, undo it with `hermes curator ledger` and `hermes curator rollback <entry-id>`.

## Weekly check

Ten minutes a week:

1. Read `NEEDS_YOU.md` and clear what you've decided.
2. Skim the last week of `journal/`.
3. In `hermes`, run `/skills pending` and approve or reject each one.
4. Look at `hermes curator ledger` and the eval score.
5. After the first clean week, consider switching `approvals.mode` from `manual` to `smart`.

## Sources

Read Dec 13, 2026: OpenBot README and CHANGELOG (github.com/nightly-labs/openbot, through 0.89.0); Hermes Agent docs on ACP, goals, loops, cron, skills, curator and security (hermes-agent.nousresearch.com/docs); Hermes's Mac local-models guide; OpenRouter key limits.
