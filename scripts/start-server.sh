#!/usr/bin/env bash
# Start llama-server with the settings from the README: Qwen3.5-9B Q4_K_M,
# 64K context (Hermes's minimum), q4_0 KV cache, one request at a time,
# listening only on this Mac.
#
# Usage: bash scripts/start-server.sh            (port 8080)
#        PORT=8081 bash scripts/start-server.sh  (if 8080 is taken)
#        CTX=131072 bash scripts/start-server.sh (128K, once memory pressure stays green)
set -euo pipefail

MODEL="${MODEL:-$HOME/models/Qwen3.5-9B-Q4_K_M.gguf}"
PORT="${PORT:-8080}"
CTX="${CTX:-65536}"

[ -f "$MODEL" ] || { echo "Model not found at $MODEL. Run scripts/setup.sh first."; exit 1; }

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is already in use by:"
  lsof -nP -iTCP:"$PORT" -sTCP:LISTEN | tail -n +2
  echo "If that's an earlier llama-server, you're already running. Otherwise pick another port:"
  echo "  PORT=8081 bash scripts/start-server.sh"
  exit 1
fi

echo "Starting llama-server on http://127.0.0.1:$PORT/v1 with ${CTX}-token context."
echo "Point Hermes at that URL (hermes model > Custom endpoint, blank API key)."
echo "Press Ctrl-C to stop. Keep the Mac awake for long runs with: caffeinate -i"
exec llama-server -m "$MODEL" \
  -ngl 99 -c "$CTX" -np 1 -fa on --jinja \
  --cache-type-k q4_0 --cache-type-v q4_0 \
  --host 127.0.0.1 --port "$PORT"
