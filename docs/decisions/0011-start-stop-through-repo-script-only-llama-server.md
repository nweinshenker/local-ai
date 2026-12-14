---
status: proposed
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - dashboard
  - llama-server
---

# Start llama-server only through the repo's script, and stop only a process that is llama-server

## Context and Problem Statement

A Start and Stop button saves a trip to Terminal. But another program on this Mac already holds port 8080, and stopping the wrong process or starting the server with different flags from the documented ones would cause confusing failures. How should the buttons work?

## Considered Options

* Start runs `scripts/start-server.sh` with `PORT` set; Stop finds the port's owner and sends SIGTERM only if its command is `llama-server`
* The dashboard runs `llama-server` with its own copy of the flags
* No buttons; show the commands to copy

## Decision Outcome

Chosen option: "repo script and checked stop", because the script stays the one place the flags live ([0001](0001-serve-qwen-with-llama-server.md), [0007](0007-model-agnostic-local-endpoint.md)), and the check means another program on the port (on his Mac, a Python process on 8080) can't be stopped by mistake. Start appends the script's output to `llama-server.log`, which the dashboard already tails, and detaches it so closing the window doesn't stop the server. Stop asks for a second click, sends SIGTERM (a clean shutdown that frees the memory), and waits up to five seconds. Nothing in the dashboard deletes files.

We rejected "own copy of the flags", because two copies drift apart. We rejected "no buttons", because starting and stopping is the main thing done in Terminal today.

### Consequences

* Good, because stopping can only ever hit a process whose command is `llama-server`.
* Good, because a server started from the dashboard keeps running after the window closes, like one started in Terminal.
* Bad, because a server started from the dashboard has no Terminal window. Its output is in the log and in the dashboard's log panel instead.
* Bad, because the dashboard needs `lsof` and `ps` to find the port's owner. Both come with macOS.

### Confirmation

`dashboard/test/server.test.ts` checks that Stop leaves a Python process on the port alone, sends SIGTERM to llama-server, and that Start refuses a busy port and passes `PORT` to the script.
