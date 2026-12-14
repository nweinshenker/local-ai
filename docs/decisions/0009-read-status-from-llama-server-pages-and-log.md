---
status: proposed
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - dashboard
  - llama-server
---

# Read llama-server's status from its own pages, and per-request speed from its log

## Context and Problem Statement

The dashboard shows whether llama-server is up, which model and context it runs, what it's doing now, and prefill and decode speed per request. Where should those numbers come from without changing how [`scripts/start-server.sh`](../../scripts/start-server.sh) starts the server?

## Considered Options

* `/health`, `/props` and `/slots`, plus the timing lines llama-server writes to its log
* `/metrics` (Prometheus) only
* Send a test prompt now and then and time it

## Decision Outcome

Chosen option: "pages plus log timing lines", because they work with the server as the repo starts it today. llama.cpp's server README documents `/health` (200 when ready, 503 while loading), `/props` (model path, slots, context) and `/slots` (on by default; whether a slot is busy and how many tokens it has written). Every finished request prints `prompt eval time`, `eval time` and `total time` lines with tokens per second (`print_timings` in `tools/server/server-context.cpp`), so each request gets its own prefill and decode number.

We rejected "`/metrics` only", because it answers only when the server is started with `--metrics`, which `start-server.sh` doesn't pass, and it gives running averages, not per-request numbers. The dashboard still reads it when it's there. We rejected "test prompts", because they'd compete with the agent for the one slot and add load to a small Mac.

### Consequences

* Good, because nothing in the server's start command has to change.
* Good, because per-request numbers show slow outliers that averages hide.
* Bad, because the log format isn't a stable API. If llama.cpp rewords those lines, the speed cards go blank until the pattern in `dashboard/src/core/logParser.ts` is updated.
* Bad, because only requests logged since the log file was created show up. A new log file starts the charts over.

### Confirmation

`dashboard/test/logParser.test.ts` checks the exact line format from `server-context.cpp`, with and without timestamp prefixes. `dashboard/test/llama.test.ts` checks running, loading, stopped and "another program on the port".
