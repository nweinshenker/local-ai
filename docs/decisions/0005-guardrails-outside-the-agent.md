---
status: accepted
date: 2026-12-13
decision-makers: nweinshenker
tags:
  - security
---

# Enforce guardrails in settings and accounts, not in the prompt

## Context and Problem Statement

The agent runs unattended with a terminal on a real Mac. New OpenBot agents start with Full access, and OpenBot's README says full local access "is an explicit current product decision, not a security boundary". How do we limit what it can do?

## Decision Drivers

* A rule in the prompt is only a request; a small model can misread or ignore it
* Nobody is there to answer approvals during unattended runs
* Mistakes should be cheap: no money, no messages to people, nothing outside its folder

## Considered Options

* Settings and accounts outside the agent
* Instructions in the routine prompt only

## Decision Outcome

We chose "settings and accounts outside the agent": a separate macOS user, OpenBot **Workspace only** access, Hermes `approvals` in [`config/hermes-approvals.yaml`](../../config/hermes-approvals.yaml) (manual mode, a deny list, `cron_mode` and `unattended_mode` at deny), no crypto wallet, no messaging channels, and a monthly cap on any cloud key. The prompt still lists the rules, but as a second layer.

We rejected "prompt only", because it fails silently the first time the model gets confused.

### Consequences

* Good, because each limit holds whatever the model decides.
* Bad, because manual approvals in the first week mean some runs stop and wait; switch to `smart` after a clean week.

### Confirmation

`bash scripts/check.sh` checks the approvals block exists. The weekly check in [docs/always-on-agent.md](../always-on-agent.md#weekly-check) reviews `NEEDS_YOU.md` and approvals.
