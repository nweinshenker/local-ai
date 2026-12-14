---
status: accepted
date: 2026-12-13
decision-makers: nweinshenker
---

# Use Markdown Architectural Decision Records

## Context and Problem Statement

This repo mixes several moving parts (llama.cpp, Qwen, Hermes Agent, OpenBot, guardrails), and each choice was made for reasons that are easy to forget a month later. How do we record which option was picked, and why, so a later change starts from the reasoning rather than from scratch?

## Considered Options

* MADR 4 (Markdown Architectural Decision Records)
* Notes inside the README
* No written record

## Decision Outcome

We chose "MADR 4", because it keeps one short file per decision, next to the code, with the rejected options and their reasons written down.

We rejected "Notes inside the README", because the README explains how to set things up, and mixing the history of each decision into it makes both harder to read.

### Consequences

* Good, because a later change can supersede one record without rewriting the guide.
* Bad, because each new decision is one more file to write.

### Confirmation

Each record lives in `docs/decisions/` as `NNNN-title-with-dashes.md`, uses the MADR template, and is listed in [README.md](README.md) in this folder.

## More Information

Template: [adr/madr](https://github.com/adr/madr), `template/adr-template.md`.
