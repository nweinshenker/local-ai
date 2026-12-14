---
status: superseded by ADR-0014
date: 2026-12-13
decision-makers: nweinshenker
tags:
  - agent-runtime
---

# OpenBot drives Hermes over ACP, woken by an OpenBot routine

## Context and Problem Statement

The goal is one agent that keeps working toward goals for days, on local Qwen, with someone able to see and approve what it does. OpenBot can run Hermes Agent over ACP (Agent Client Protocol) by starting `hermes acp`, and Hermes can also run on its own with `/goal`, `/loop` and cron. Which one keeps the agent going?

## Decision Drivers

* Approval cards and a readable history while trust is being built
* Restarts after sleep, crashes or reboots
* Hermes memory and skills shared, whichever runs it
* Only one client on a `-np 1` server at a time

## Considered Options

* OpenBot drives Hermes; an OpenBot routine wakes it on a schedule
* Hermes alone with `/goal`, `/loop` and `hermes gateway` cron

## Decision Outcome

We chose "OpenBot drives Hermes", because it gives approval cards, routine history and a queue, and it's what was asked for. Over ACP, Hermes's cron and `/goal` aren't available, so the schedule is an OpenBot routine (minimum interval 3 minutes; a missed run fires once after wake) and the goal lives in a file (see [0003](0003-agent-state-in-files.md)).

We rejected "Hermes alone" for now, because it needs `hermes gateway` running all the time and has no approval interface beyond the terminal. Its `/goal` judge is the better "is it done?" check, so it's worth trying later on one goal.

### Consequences

* Good, because both read the same `~/.hermes`, so a skill learned in one shows up in the other.
* Bad, because there's no built-in judge; the goal file's "done when" tests and a daily reviewer do that job.
* Bad, because running both at once on one `-np 1` server makes them take turns.

### Confirmation

After a routine run, `PROGRESS.md` shows a new "starting:" line and the llama-server log shows the requests. `hermes cron list` stays empty for this agent.

## More Information

OpenBot README and CHANGELOG through 0.89.0; Hermes ACP, goals, loops and cron docs, read Dec 13, 2026. Details in [docs/always-on-agent.md](../always-on-agent.md).
