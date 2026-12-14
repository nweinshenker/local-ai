---
status: accepted
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - agent-runtime
  - licensing
---

# Hermes's own scheduler replaces OpenBot

Supersedes [0002](0002-openbot-drives-hermes-over-acp.md).

## Context and Problem Statement

[0002](0002-openbot-drives-hermes-over-acp.md) put OpenBot on top of Hermes for the schedule, approval cards and history. OpenBot is licensed under PolyForm Noncommercial 1.0.0, which allows personal use and forks but not commercial use. The setup is meant to grow into a one-person company, where that licence would stop it. What wakes the agent and shows what it did, under a licence that allows business use?

## Decision Drivers

* Every piece must be usable commercially
* The principles that made OpenBot attractive should stay: runs on this Mac, each agent has its own folder and memory, works on a schedule, asks before risky actions
* Few moving parts, and nothing to build that Hermes already has
* Restarts after sleep, crashes and reboots

## Considered Options

* Hermes cron, run by the agent's gateway as a launchd service
* Buy a commercial OpenBot licence
* Reverse engineer OpenBot and rebuild it
* Another desktop app on Hermes (Hermes Desktop, or the community Hermes One)

## Decision Outcome

We chose "Hermes cron, run by the agent's gateway", because Hermes Agent is MIT-licensed and already has what OpenBot was doing here. Its gateway checks the schedule every 60 seconds and runs due jobs in fresh sessions; a job can run in a set folder (`--workdir`); a missed run fires once when the Mac is back; and `approvals.cron_mode: deny` refuses risky commands when nobody is there. The job is `goal-loop`, hourly from 9 AM to 11 PM, with the prompt in [`templates/agent/routine-prompt.md`](../../templates/agent/routine-prompt.md). `scripts/install-services.sh` keeps the model server and the gateway running with launchd.

What each OpenBot job became:

| OpenBot did | Now |
| --- | --- |
| Hourly routine | Hermes cron job `goal-loop` |
| Approval cards | Hermes approvals; unattended runs refuse, and anything needing a yes goes to `NEEDS_YOU.md` |
| Workspace only access | The Nix-defined sandbox ([0016](0016-nix-defined-sandbox-per-agent.md)) |
| Skill learning: Ask first | `skills.write_approval: true` and `memory.write_approval: true` |
| History | `hermes cron runs`, the journal, and the [dashboard](../../dashboard/README.md) |

We rejected "buy a licence" for now: the price and terms are unknown, and nothing here needs OpenBot once Hermes schedules itself. It stays open if its window turns out to be missed.

We rejected "reverse engineer and rebuild": OpenBot's source is already public, so there's nothing to uncover, and anything rebuilt from its code carries the same noncommercial limit. The barrier is the licence, not secrecy.

We rejected "another desktop app" as the base: a window is optional, and this repo's dashboard already shows status. Either app can be added later without changing the design, since both sit on the same Hermes.

### Consequences

* Good, because every piece (llama.cpp, Hermes Agent, this repo) is MIT-licensed. The chosen model's own licence still has to be checked.
* Good, because there's one less app, and Hermes's `/goal`, cron and memory all work, which they didn't over ACP.
* Bad, because there are no approval cards. An unattended run can't ask, so it refuses and writes to `NEEDS_YOU.md`, and you answer on your next visit.
* Bad, because the schedule lives in a background service, which is easier to forget than an app window. `scripts/check.sh` and `hermes cron status` cover that.

### Confirmation

`bash scripts/check.sh` shows a scheduled job and a running scheduler. `bash scripts/agent.sh worker cron runs goal-loop` lists every run, late run and missed run. On Dec 14, 2026 the scripts were run on Linux against Hermes built from source and a stand-in model server: the job was created once, the gateway fired it, and the reply came from the local endpoint. The launchd part has not been run on a Mac yet.

## More Information

PolyForm Noncommercial 1.0.0 text (polyformproject.org). Hermes Agent docs, read Dec 14, 2026: scheduled tasks (cron), security, CLI reference. Revisit if a job needs someone to answer approvals in real time, which is when a messaging channel or a desktop app earns its place.
