---
status: accepted
date: 2026-12-13
decision-makers: nweinshenker
tags:
  - agent-runtime
---

# Keep the agent's goals and checkpoints in four files in its folder

## Context and Problem Statement

Each routine run starts with an empty chat, and a 9B model loses the thread in long sessions. Where does the agent keep what it's working on, so any run, including one after a crash or a week away, can pick up?

## Considered Options

* Four files in the agent's folder: `GOALS.md`, `PROGRESS.md`, `journal/YYYY-MM-DD.md`, `NEEDS_YOU.md`
* One long-running chat session
* Hermes memory only

## Decision Outcome

We chose "four files", because they survive restarts, a person can read and edit them, and a small context keeps Qwen fast. Each run does one step of about 20 minutes, writes "starting:" before acting, and writes anything that needs a person's yes to `NEEDS_YOU.md` instead of doing it.

We rejected "one long chat", because context grows until the model slows and drifts. We rejected "Hermes memory only", because it isn't meant for step-by-step checkpoints and is harder to review.

### Consequences

* Good, because a crash mid-step is visible as a "starting:" line with no result.
* Good, because the reviewer agent and the weekly check read the same files.
* Bad, because the agent can edit its own files, so the folder limit in [0005](0005-guardrails-outside-the-agent.md) matters.

### Confirmation

Templates are in `templates/agent/`. A manual run of `templates/agent/routine-prompt.md` must write a "starting:" line and a journal entry.
