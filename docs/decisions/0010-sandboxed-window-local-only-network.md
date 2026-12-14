---
status: proposed
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - dashboard
  - security
---

# Keep all reading in the main process, give the window no Node access, and allow network only to 127.0.0.1

## Context and Problem Statement

The window shows text the dashboard doesn't control: log lines, agent goals, journal entries and Hermes logs, which can quote web pages or messages the agent read. How do we stop that text from running code or sending data anywhere, and keep the app off the network apart from llama-server?

## Considered Options

* Sandboxed window with a small preload bridge; the main process does all reading; requests limited to 127.0.0.1
* A window with Node access that reads files and calls llama-server itself

## Decision Outcome

Chosen option: "sandboxed window with a small bridge", because a window that can't use Node, can't fetch, and draws every value with `textContent` has nothing for hostile text to use. The window gets six functions from `preload.ts` and nothing else. Its Content-Security-Policy allows only the app's own script and style, and the main process cancels any request that isn't a local `file://` page. Every llama-server address is built by `localUrl()`, which accepts only `127.0.0.1` or `localhost`, and settings with any other host are refused. Chromium's own background requests (component updates, pings) are switched off at start-up.

### Consequences

* Good, because a link or HTML in a log line shows as text and can't open or load anything.
* Good, because the only network traffic is to llama-server on this Mac.
* Good, because Hermes log lines pass through `redact()`, which hides strings that look like keys or tokens before they reach the window.
* Bad, because every new thing the window needs means adding a function to the bridge.

### Confirmation

`dashboard/test/core.test.ts` checks that `localUrl()` and the settings loader refuse other hosts. In this environment, a demo run of the window made no outside connections.
