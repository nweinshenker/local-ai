---
status: proposed
date: 2026-12-14
decision-makers: nweinshenker
tags:
  - security
---

# Define each agent's sandbox in Nix and enforce it with the operating system

Extends [0005](0005-guardrails-outside-the-agent.md).

## Context and Problem Statement

[0005](0005-guardrails-outside-the-agent.md) put the limits outside the agent, and relied on OpenBot's **Workspace only** access for the folder limit. Without OpenBot ([0014](0014-hermes-cron-replaces-openbot.md)), a Hermes agent on the default terminal backend has the same file and network access as the account it runs in. Hermes's own write guards cover its file tools but not its terminal, and its docs call them "defense-in-depth, not a hard boundary". How is each agent limited to its own folder, network and tools, in a way that is written down and the same every time?

## Decision Drivers

* The limit must hold whatever the model decides, including in terminal commands
* What each agent may do should be readable in one place and reviewable like code
* No sudo, no Docker Desktop, little memory: this is a 16 GB laptop
* An agent must not be able to loosen its own rules
* Adding a second agent with different limits should be a few lines

## Considered Options

* A Nix flake that builds a sandbox command per agent, enforced by macOS's sandbox (and bubblewrap on Linux)
* Hermes's Docker terminal backend
* A separate macOS user account per agent
* Hermes's `HERMES_WRITE_SAFE_ROOT` and approvals only

## Decision Outcome

We chose "a Nix flake that builds a sandbox command per agent". [`nix/agents.nix`](../../nix/agents.nix) has one entry per agent: its folder, network level (`none`, `local` or `web`), the programs on its PATH, the private folders it can't read, and whether its own Hermes settings are locked. [`nix/sandbox.nix`](../../nix/sandbox.nix) turns an entry into `agent-sandbox-<name>`, which runs a command with a clean environment under those limits. `scripts/install-services.sh` runs the agent's whole gateway inside it, so the limits cover Hermes itself and every command it starts. Because each agent has its own folder and Hermes home ([0015](0015-one-folder-per-agent-local-model-cloud-fallback.md)), the write rule is one line: its folder and temporary files, nothing else.

On macOS the rules start from "allow" and then deny: all writes except the agent's folder, reads of the listed private folders, and all network except what the level allows. Starting from "deny everything" is stricter on paper, but it breaks ordinary programs in ways that can't be predicted without testing on the machine, and the three denials are the ones that matter here.

We rejected "Docker backend" as the default, because it needs Docker running on a 16 GB machine, and Hermes skips its dangerous-command checks inside a container. It remains the stronger choice if one agent ever needs to run untrusted code.

We rejected "a separate macOS user" as the only measure, because it isn't written down anywhere, limits nothing on the network, and one account can't give two agents different limits. It stays the recommended fallback when the sandbox isn't installed.

We rejected "Hermes's write guards only", because the terminal tool bypasses them.

### Consequences

* Good, because the limits are enforced by the operating system and can't be argued with.
* Good, because the policy is one reviewed file, and `agent-sandbox-<name> --show` and `--check` print and test it.
* Good, because the agent can't edit its own `config.yaml` or `.env`, so its approval rules stay as written.
* Bad, because macOS's `sandbox-exec` is marked deprecated, and its rule language has no current official reference.
* Bad, because the macOS rules have not been run on a Mac yet. Until `--check` passes there, this record stays "proposed".
* Bad, because `web` allows HTTPS to any site: the macOS sandbox filters by port, not by site name. An agent with a cloud fallback therefore can reach the web from its own commands.
* Bad, because the tool list is only a PATH, and Nix is one more thing to install.
* Bad, because on Linux `local` and `web` aren't told apart; only `none` is enforced there.

### Confirmation

`agent-sandbox-<name> --check` tries each rule from inside the sandbox and exits non-zero if one is broken. `nix flake check` builds every sandbox and runs shellcheck on the wrappers. On Dec 14, 2026, on Linux: every `--check` rule held, the Hermes gateway started inside the sandbox with its settings read-only, and a scheduled job ran there against the local endpoint.

## More Information

Hermes Agent docs, read Dec 14, 2026: security ("File Write Safety", "Terminal Backend Security Comparison"), agents ("Agents are not sandboxes"). Apple's own profiles in `/System/Library/Sandbox/Profiles` for the rule forms. Revisit when `--check` has been run on the Mac, and again if `network: web` proves too wide; a local proxy that allows only named sites would be the next step.
