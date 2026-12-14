---
status: accepted
date: 2026-12-13
decision-makers: nweinshenker
tags:
  - model-serving
  - model-routing
---

# Treat the local model as a setting, served under one stable name

## Context and Problem Statement

The setup was written around Qwen3.5-9B, but open models change every few weeks, and the goal is open development on the Mac and, later, a small coding cluster that augments cloud AI use rather than replacing it. If the model's name is baked into scripts, Hermes and OpenBot, every new model means editing all three. How do we make the model swappable?

## Decision Drivers

* Swap models without touching Hermes or OpenBot
* Favor open models that are good at coding and tool calls
* Keep a record of which models fit which machine, and why
* Leave room to add more machines later without redesigning

## Considered Options

* Model profiles plus one setting, served as `local` (`llama-server --alias local`)
* Edit the scripts and Hermes config by hand for each model
* A model-switching proxy (for example llama-swap or LiteLLM) now

## Decision Outcome

We chose "model profiles plus one setting". Each model gets a small file in `config/models/` (Hugging Face repo, file pattern, context). `config/local.env` (git-ignored) names the active one, and every script reads it. `scripts/start-server.sh` serves whatever it loads under the name `local`, so Hermes's `local` alias and the OpenBot agent never change. Qwen3.5-9B stays the default because it's the best-documented all-rounder for 16 GB. `config/models/README.md` lists today's coding and tool-calling candidates that fit, with a reason and source for each.

We rejected "edit by hand", because it means three edits per model and easy mismatches. We rejected "a proxy now", because one Mac serves one model at a time (`-np 1`), so a proxy adds a moving part with nothing to route between yet.

### Consequences

* Good, because trying a new open model is `LOCAL_MODEL=<profile> bash scripts/setup.sh` and a restart.
* Good, because the eval set compares models on equal terms, since everything else stays fixed.
* Bad, because the `local` name hides which model answered; the server log and `config/local.env` say which.
* Bad, because a new model may not make tool calls through llama.cpp's `--jinja` templates; each one must pass the eval set before the always-on agent uses it.

### Confirmation

`bash scripts/check.sh` confirms the server lists a model named `local`. A swap is accepted only after the weekly eval score holds or rises.

## Path to a coding cluster

Not designed yet, only kept possible:

1. **More machines, same contract.** Each machine runs `scripts/start-server.sh` with its own profile and serves `local` on its own address. A 32 GB or larger machine can take the models listed as "too big for 16 GB" in `config/models/README.md`.
2. **One entry per machine in Hermes.** Add an alias per machine (for example `local-mini` with that machine's `base_url`), so agents choose by name.
3. **A router when there's something to route.** Once two or more machines serve models, put a router such as llama-swap or LiteLLM in front, and record that as a new decision superseding part of this one.
4. **Cloud stays in the mix.** Nous Portal and other cloud models stay available for planning and review ([0004](0004-nous-portal-and-local-qwen-side-by-side.md)); the cluster takes the unattended and high-volume work.

## More Information

Model candidates and sources: `config/models/README.md`, checked Dec 13, 2026. Supersedes the model choice part of [0001](0001-serve-qwen-with-llama-server.md): its flags and reasoning stand, and Qwen3.5-9B is now the default profile rather than the only option.
