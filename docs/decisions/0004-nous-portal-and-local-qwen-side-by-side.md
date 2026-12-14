---
status: superseded by ADR-0015
date: 2026-12-13
decision-makers: nweinshenker
tags:
  - model-routing
---

# Keep Nous Portal for everyday Hermes chats and pin the always-on agent to the local model

## Context and Problem Statement

Hermes is signed in to Nous Portal (`hermes setup --portal`), which gives cloud models under one account, and it's also meant to use a local open model on llama-server (Qwen3.5-9B by default; see [0007](0007-model-agnostic-local-endpoint.md)). Hermes has one default model, and OpenBot starts Hermes with whatever it's set to. How do the portal and the local model live side by side without the always-on agent quietly moving to the cloud?

## Decision Drivers

* The always-on agent's runs should stay on the Mac: free per run and private
* Local failures must be visible, not hidden by a cloud model answering instead
* Everyday chats with Hermes can use the stronger portal models
* Switching should be one command, not a config edit

## Considered Options

* Portal stays the default; the local model is added as a second endpoint, and the OpenBot agent picks it in its model picker
* The local model becomes the default; portal models are used with `/model ... --provider nous`
* A separate Hermes profile for the always-on agent
* The local model as default, with Nous Portal under `fallback_providers`

## Decision Outcome

We chose "Portal stays the default, OpenBot agent picks the local model", because it leaves everyday Hermes chats on the portal and changes only the one agent that runs unattended. Add the local server as a model alias named `local`, with model `local` (the name llama-server serves under) and its own endpoint (Hermes's `model_aliases` accept `provider: custom` with a `base_url`), and select it in the OpenBot agent's model picker.

If OpenBot's model picker doesn't list the local endpoint, use the second option instead: set the default to the local endpoint with `hermes model`, and reach portal models with `/model <name> --provider nous` (add `--once` for a single turn).

We rejected "a separate profile", because it's unclear whether OpenBot starts `hermes acp` with a chosen profile, and skills learned in one profile wouldn't carry over.

We rejected "portal as fallback", because Hermes falls back after repeated local failures, which hides exactly the failures the evaluation is meant to find, and sends the agent's goal files to the cloud without anyone deciding to.

### Consequences

* Good, because the unattended agent costs nothing per run and keeps its files on the Mac.
* Good, because portal models stay one command away for planning or review.
* Bad, because there are now two places a model is chosen (Hermes default and the OpenBot agent), so a check is needed after any `hermes model` change.

### Confirmation

During an OpenBot run, the llama-server log shows each request. With Wi-Fi off, the agent still answers. `bash scripts/check.sh` flags a `fallback_providers:` entry.

## More Information

Hermes "Configuring models" docs (Nous Portal, `/model`, `model_aliases`, fallback), read Dec 13, 2026. Revisit after a week of runs, or if OpenBot adds per-agent provider settings.
