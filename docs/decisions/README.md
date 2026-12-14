# Decisions

Architecture decisions for this setup, one file each, in [MADR](https://github.com/adr/madr) format. A new decision gets the next number. A changed decision gets a new record, and the old one's status becomes "superseded by ADR-NNNN".

| ADR | Decision | Status |
| --- | --- | --- |
| [0000](0000-use-markdown-architectural-decision-records.md) | Use MADR for decisions | accepted |
| [0001](0001-serve-qwen-with-llama-server.md) | Serve Qwen3.5-9B Q4_K_M with llama-server, 64K, q4_0 cache | accepted; model choice superseded by 0007 |
| [0002](0002-openbot-drives-hermes-over-acp.md) | OpenBot drives Hermes over ACP, woken by a routine | superseded by 0014 |
| [0003](0003-agent-state-in-files.md) | Agent state in four files | accepted |
| [0004](0004-nous-portal-and-local-qwen-side-by-side.md) | Nous Portal for everyday chats, the local model for the always-on agent | superseded by 0015 |
| [0005](0005-guardrails-outside-the-agent.md) | Guardrails in settings and accounts, not the prompt | accepted; folder limit now from 0016 |
| [0006](0006-self-improvement-through-reviewed-skills.md) | Improve through reviewed skills gated by evals | accepted |
| [0007](0007-model-agnostic-local-endpoint.md) | The local model is a setting, served as `local`; path to a coding cluster | accepted |
| [0008](0008-electron-with-plain-typescript.md) | Dashboard: Electron in plain TypeScript, no UI framework or bundler | proposed |
| [0009](0009-read-status-from-llama-server-pages-and-log.md) | Dashboard: status from llama-server's pages, per-request speed from its log | proposed |
| [0010](0010-sandboxed-window-local-only-network.md) | Dashboard: sandboxed window, network only to 127.0.0.1 | proposed |
| [0011](0011-start-stop-through-repo-script-only-llama-server.md) | Dashboard: start through the repo script; stop only llama-server | proposed |
| [0012](0012-settings-file-with-repo-defaults.md) | Dashboard: port and model from `config/local.env`, optional settings file | proposed |
| [0013](0013-model-agnostic-dashboard.md) | Dashboard: show whichever model is loaded; start models by profile | proposed |
| [0014](0014-hermes-cron-replaces-openbot.md) | Hermes's own scheduler replaces OpenBot, so every piece can be used commercially | accepted |
| [0015](0015-one-folder-per-agent-local-model-cloud-fallback.md) | One folder and Hermes home per agent; local model first, cloud fallback by choice | accepted |
| [0016](0016-nix-defined-sandbox-per-agent.md) | Each agent's sandbox defined in Nix, enforced by the operating system | proposed |
