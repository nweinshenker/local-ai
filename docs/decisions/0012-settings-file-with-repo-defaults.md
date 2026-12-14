---
status: proposed
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - dashboard
---

# Use one optional settings file, with the port and model taken from the repo's own config

## Context and Problem Statement

The dashboard needs the port, the model profile, the log path, the repo folder, the OpenBot agents folder and Hermes's log folder. The repo's scripts already read the port and model profile from `config/local.env` ([0007](0007-model-agnostic-local-endpoint.md)). Where should the dashboard get its settings so the two never disagree?

## Considered Options

* Defaults in code, the port and model profile read from `config/local.env` (or `local.env.example`), and an optional `~/.config/local-ai-dashboard/config.json` to override anything
* A settings screen inside the app
* Command-line flags only

## Decision Outcome

Chosen option: "defaults, the repo's config, and an optional JSON file", because with the repo's setup the app works with no file at all, and it starts and watches the same port and model the scripts use. The dashboard reads only plain `PORT=` and `LOCAL_MODEL=` lines and runs nothing. Its own file wins over the repo's config, and `LAD_*` environment variables win over both; the demo and tests use those.

We rejected "a settings screen", because it would let the window change paths and the host, which [0010](0010-sandboxed-window-local-only-network.md) keeps out of the window's reach. We rejected "flags only", because an app opened from the Dock gets no flags.

### Consequences

* Good, because changing the port or model in `config/local.env` changes it for the scripts and the dashboard at once.
* Good, because changing `repoDir` moves the log and script paths with it.
* Bad, because the OpenBot agents folder (`~/OpenBot/Agents`) comes from `docs/always-on-agent.md`, not from OpenBot's own docs. If OpenBot keeps agents elsewhere, `agentsDir` has to be set by hand. The agent panel says so when the folder is missing.

### Confirmation

`dashboard/test/core.test.ts` checks the defaults, that `local.env` wins over `local.env.example`, that the dashboard's own settings and `LAD_*` variables win over both, that a value that isn't a plain profile name is ignored, `~` expansion, and that a non-local host or bad port is refused.
