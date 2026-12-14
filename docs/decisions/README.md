# Decisions

Architecture decisions for this setup, one file each, in [MADR](https://github.com/adr/madr) format. A new decision gets the next number. A changed decision gets a new record, and the old one's status becomes "superseded by ADR-NNNN".

| ADR | Decision | Status |
| --- | --- | --- |
| [0000](0000-use-markdown-architectural-decision-records.md) | Use MADR for decisions | accepted |
| [0001](0001-serve-qwen-with-llama-server.md) | Serve Qwen3.5-9B Q4_K_M with llama-server, 64K, q4_0 cache | accepted; model choice superseded by 0007 |
| [0002](0002-openbot-drives-hermes-over-acp.md) | OpenBot drives Hermes over ACP, woken by a routine | accepted |
| [0003](0003-agent-state-in-files.md) | Agent state in four files | accepted |
| [0004](0004-nous-portal-and-local-qwen-side-by-side.md) | Nous Portal for everyday chats, the local model for the always-on agent | proposed |
| [0005](0005-guardrails-outside-the-agent.md) | Guardrails in settings and accounts, not the prompt | accepted |
| [0006](0006-self-improvement-through-reviewed-skills.md) | Improve through reviewed skills gated by evals | accepted |
| [0007](0007-model-agnostic-local-endpoint.md) | The local model is a setting, served as `local`; path to a coding cluster | accepted |
