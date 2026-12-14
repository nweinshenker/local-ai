---
status: proposed
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - dashboard
  - llama-server
---

# Show whichever open model llama-server has loaded, and start models by profile

## Context and Problem Statement

The stack started with Qwen3.5-9B, but it should work with any current open model that runs in llama.cpp (GGUF). [0007](0007-model-agnostic-local-endpoint.md) makes the model a profile in `config/models/` and serves every model under the alias `local`. How does the dashboard show which model is running, and how does it start a different one?

## Considered Options

* Read the file name from llama-server, show the active profile beside it, and pass an optional `model` setting to the start script as `LOCAL_MODEL`
* Keep a list of known models in the dashboard

## Decision Outcome

Chosen option: "read it from the server and use the repo's profiles", because the server always knows what it loaded, and a list would go out of date with every release. `/props` gives `model_path`, so the status bar shows the real file name even though the API name is always `local`. When `/props` has none, `/v1/models` gives the id (shown only if it isn't the `local` alias). The status bar also shows the profile the Start button uses. To start another model, set `LOCAL_MODEL` in `config/local.env`, or `"model": "<profile>"` in the dashboard's settings. The dashboard checks that `config/models/<profile>.env` exists and passes the name to `scripts/start-server.sh` as `LOCAL_MODEL`, so the script keeps every other flag.

### Consequences

* Good, because the cards, charts and log work the same for any GGUF model, and a new model needs only a new profile file, no dashboard change.
* Bad, because the start script's other flags (64K context, q4_0 cache) were chosen for a 9B model on 16 GB. A bigger model may need a smaller context, which is set in its profile (`CTX`), not the dashboard.

### Confirmation

`dashboard/test/llama.test.ts` reads a non-Qwen name from `/v1/models`. `dashboard/test/server.test.ts` checks that `model` reaches the script as `LOCAL_MODEL`, and that an unknown profile or a name with a path in it is refused.
