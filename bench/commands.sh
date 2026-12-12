#!/usr/bin/env bash
# Benchmark commands for the local Qwen setup. Read it, then run the pieces you need.
# Assumes llama-server is running on 127.0.0.1:8080 (see README "Setup").

MODEL_PATH="$HOME/models/Qwen3.5-9B-Q4_K_M.gguf"
MODEL_ID="Qwen3.5-9B-Q4_K_M.gguf"

# 1. Raw prefill and decode speed, 3 repeats per row, CSV output
llama-bench -m "$MODEL_PATH" \
  -p 512,4096,16384 -n 128 -d 0,16384 -r 3 -o csv > "$HOME/bench-qwen9b.csv"

# 2. Per-request timings from the server
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d "{\"model\":\"$MODEL_ID\",\"messages\":[{\"role\":\"user\",\"content\":\"Explain TypeScript discriminated unions with one example.\"}],\"max_tokens\":512}" \
  | jq '.timings | {prompt_n, prompt_per_second, predicted_n, predicted_per_second}'

# 3. TTFT and decode check through the streaming script
(cd "$(dirname "$0")" && BASE=http://127.0.0.1:8080/v1 MODEL="$MODEL_ID" npx tsx bench.ts)

# 4. Memory pressure during a run (keep it green)
memory_pressure | head -n 4

# Ollama equivalents
# ollama run qwen3.5:9b --verbose
