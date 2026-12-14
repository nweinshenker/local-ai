---
status: "accepted; model choice superseded by ADR-0007"
date: 2026-12-13
decision-makers: nweinshenker
tags:
  - model-serving
---

# Serve Qwen3.5-9B Q4_K_M with llama-server, 64K context, q4_0 KV cache

## Context and Problem Statement

The agent runs on a MacBook Air with 16 GB of unified memory, shared by macOS, apps, the model and its KV cache. Hermes Agent needs an OpenAI-compatible endpoint, working tool calls and at least 64K tokens of context. Which model and server fit those limits?

## Decision Drivers

* Must fit in about 10 to 11 GB, the share of 16 GB the GPU may use by default
* At least 64K context for Hermes
* Tool calls parsed by the server
* Per-request prefill and decode timings for benchmarks

## Considered Options

* llama-server (llama.cpp) with Qwen3.5-9B Q4_K_M
* Ollama with the same model
* LM Studio
* MLX (mlx-lm) with Qwen3.5-9B 4-bit
* Qwen4-35B-A3B at 2-bit on llama-server

## Decision Outcome

We chose "llama-server with Qwen3.5-9B Q4_K_M", started with `-c 65536 -np 1 -fa on --jinja --cache-type-k q4_0 --cache-type-v q4_0`, because it's the only option that fits a 64K context beside the model on 16 GB with headroom, and Hermes's own Mac guide recommends this combination for 8 to 16 GB machines.

We rejected "Ollama", because it defaults to a 4K context on Macs under 24 GB and gives less control over the KV cache. It stays useful as a two-minute smoke test.

We rejected "MLX", because Hermes's guide puts it at about 12 GB in use at 128K, against about 10 GB for llama.cpp with a quantized cache.

We rejected "Qwen4-35B-A3B at 2-bit" as the everyday model, because it needs about 12 GB before any context and leaves almost nothing for macOS. It stays in the benchmark as a contender.

### Consequences

* Good, because the 5.3 GB model plus a q4_0 cache leaves room for light apps.
* Good, because `--jinja` makes tool calls work and the server reports timings per request.
* Bad, because the server serves one request at a time (`-np 1`), so two agents sharing it take turns.
* Bad, because the port is configurable, which means Hermes's base URL must match whatever port was used. On the first Mac, 8080 was already taken and the server runs on 8081.

### Confirmation

`bash scripts/check.sh` confirms the model file and that the server answers on its port. `scripts/start-server.sh` holds the exact flags.

## More Information

See the README sections "The short version", "Setup" and "Qwen 4 on 16 GB".
