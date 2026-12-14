---
status: proposed
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - dashboard
---

# Build the dashboard as an Electron app in plain TypeScript, with no UI framework or bundler

## Context and Problem Statement

Watching llama-server, Hermes and the OpenBot agent means several Terminal windows and `tail -f`. A desktop window should show status, speed, logs and the agent's files in one place. What should it be built with, given a 16 GB MacBook Air with little free disk and a wish for few dependencies?

## Considered Options

* Electron with plain TypeScript and hand-drawn SVG charts
* Electron with React, Vite and a chart library
* A web page served by a small local Node server, opened in a browser
* Tauri (Rust shell with the system WebView)

## Decision Outcome

Chosen option: "Electron with plain TypeScript", because it's what was asked for, and it needs only three dev dependencies (`electron`, `typescript`, `@types/node`). The window has five cards, three small charts and two lists, which is little enough to build with the DOM and SVG directly.

We rejected "React, Vite and a chart library", because it adds a build pipeline and hundreds of packages for a single screen. We rejected "a local web page", because it needs a server listening on another port and a browser tab that's easy to lose. We rejected "Tauri", because it needs a Rust toolchain on a nearly full disk.

### Consequences

* Good, because `npm install` is small and `npm test` runs with Node's own test runner.
* Good, because the pure logic in `dashboard/src/core/` has no Electron imports, so it's tested without a window.
* Bad, because Electron bundles Chromium, about 250 MB in `node_modules`, and uses roughly the memory of a browser tab or two while open.
* Bad, because charts and layout are hand-written, so bigger UI changes take more code than with a framework.

### Confirmation

`package.json` lists only those three dev dependencies and no runtime dependencies.
