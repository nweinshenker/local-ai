---
status: accepted
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - model-routing
  - agent-runtime
---

# One folder and one Hermes home per agent; local model first, cloud fallback by choice

Supersedes [0004](0004-nous-portal-and-local-qwen-side-by-side.md).

## Context and Problem Statement

[0004](0004-nous-portal-and-local-qwen-side-by-side.md) kept Nous Portal as Hermes's default and had the OpenBot agent pick the local model in OpenBot's model picker. With OpenBot gone ([0014](0014-hermes-cron-replaces-openbot.md)) there is no picker. 0004 also ruled out any cloud fallback while the local model was being evaluated. The owner now wants a fallback available, so a dead local server doesn't stop the agent for a day. Where do the always-on agent's settings live, and how do the local model, the portal and a fallback fit together?

## Decision Drivers

* Everyday Hermes chats keep their own default model and aren't changed by the agent
* The agent's runs are local and free unless the local model fails
* A fallback must be a visible choice with a known cost, not something that happens silently
* Each agent should be one thing that can be sandboxed, backed up or thrown away
* Hermes's supported way of running should be used, not a workaround

## Considered Options

* A separate Hermes home inside each agent's folder (`~/agents/<name>/.hermes`)
* A Hermes profile per agent (`hermes profile create worker`), served by one shared gateway
* One Hermes home for everything, with each scheduled job pinned to the local model

## Decision Outcome

We chose "a separate Hermes home inside each agent's folder". The agent's folder holds its goal files and its own `.hermes` with its settings, sign-ins, memory, skills, schedule and logs. `scripts/agent.sh <name> ...` runs any Hermes command as that agent by setting `HERMES_HOME`. Its main model is the local endpoint (`provider: custom`, model `local`, written by `scripts/setup-agent.sh` from [`config/agent-config.yaml`](../../config/agent-config.yaml)). A cloud fallback is added on purpose with `bash scripts/agent.sh <name> fallback add`, which writes `fallback_providers` in that agent's settings only. The scheduled job is left unpinned, because Hermes only applies the fallback chain to unpinned jobs.

We rejected "a profile per agent", because Hermes now serves every profile from one shared gateway process and refuses a gateway per profile except as a temporary shim. One shared process can't be put in a different sandbox for each agent ([0016](0016-nix-defined-sandbox-per-agent.md)). A Hermes home outside `~/.hermes/profiles/` is the case Hermes's docs name as a real boundary for a separate gateway.

We rejected "one home with pinned jobs", because a pinned job never uses the fallback chain, and because the agent would share memory, skills and sign-ins with everyday chats.

### Consequences

* Good, because nothing the agent learns, breaks or signs in to reaches `~/.hermes`, and removing an agent is moving one folder.
* Good, because the fallback is one command to add, list, test and clear, and `scripts/check.sh` reports whether one is set.
* Bad, because a fallback can hide local failures: if the server is down, runs quietly go to the cloud. This is what 0004 wanted to avoid. Clear the fallback while benchmarking the local model, and read the llama-server log to see which runs were local.
* Bad, because a fallback run costs money and sends the agent's files to the provider. The account needs a spending limit, and the sandbox needs `network: web`.
* Bad, because skills and memory don't carry between the agent and everyday chats, and the agent needs its own provider sign-in for a fallback.

### Confirmation

`bash scripts/check.sh` checks the agent's settings point at the local port and prints the fallback chain or "none". `bash scripts/agent.sh worker fallback check` tests the chain without starting a run. On Dec 14, 2026, Hermes built from source read these settings from a separate home, answered a one-shot chat from the local endpoint, and ran its gateway and a scheduled job there.

## More Information

Hermes Agent docs, read Dec 14, 2026: fallback providers ("a job pinned to its own provider, model or endpoint does not" fall back), agents (profiles), running many gateways ("No new per-agent gateways"). Revisit after a month of runs with the fallback's real cost, or if Hermes adds per-site network rules or per-agent sandboxes of its own.
