---
status: accepted
date: 2026-12-13
decision-makers: nweinshenker
tags:
  - self-improvement
---

# Improve through reviewed Hermes skills, kept only when the eval score holds

## Context and Problem Statement

The ask is an agent that improves itself. Qwen3.5-9B's weights never change in this setup; what can change is Hermes's skills, short method files it writes after work goes well. A small model grading its own work tends to call weak work good and then copies that method into every later run. How does it improve without drifting?

## Considered Options

* Skills held for review, kept only if the weekly eval score holds or rises
* Skills written freely (Hermes's default)
* No skill learning

## Decision Outcome

We chose "reviewed skills gated by evals": `/skills approval on` holds every write in `~/.hermes/pending/skills/`, OpenBot **Skill learning** is set to Ask first, a weekly routine runs the 14-task eval set, and a change that lowers the score is undone with `hermes curator rollback`.

We rejected "written freely", because nothing outside the model checks the methods. We rejected "no skill learning", because method notes are the only improvement available without retraining.

### Consequences

* Good, because every method change is visible and reversible.
* Bad, because improvement is slower and needs a weekly review.

### Confirmation

`/skills pending` is reviewed weekly; scores are logged in `journal/evals.md`.
