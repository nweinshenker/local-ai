#!/usr/bin/env bash
# Start llama-server for the chosen model: 64K context (Hermes's minimum),
# q4_0 KV cache, one request at a time, listening only on this Mac.
# The model is always served under the name "local", so Hermes and OpenBot
# don't change when you swap models.
#
# Usage: bash scripts/start-server.sh
#        LOCAL_MODEL=gemma-4-e4b bash scripts/start-server.sh
#        PORT=8081 bash scripts/start-server.sh
#        CTX=131072 bash scripts/start-server.sh   (128K, once memory pressure stays green)
set -euo pipefail
. "$(dirname "$0")/lib.sh"

MODEL=$(model_path)
[ -n "$MODEL" ] || { echo "$NAME isn't downloaded. Run: LOCAL_MODEL=$LOCAL_MODEL bash scripts/setup.sh"; exit 1; }

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is already in use by:"
  lsof -nP -iTCP:"$PORT" -sTCP:LISTEN | tail -n +2
  echo "If that's an earlier llama-server, it's already running. Otherwise pick another port:"
  echo "  PORT=8081 bash scripts/start-server.sh"
  exit 1
fi

echo "Serving $NAME as model \"local\" on http://127.0.0.1:$PORT/v1 (${CTX}-token context)."
echo "Chat page: http://127.0.0.1:$PORT   Stop: Ctrl-C   Keep awake: caffeinate -i"
exec llama-server -m "$MODEL" --alias local \
  -ngl 99 -c "$CTX" -np 1 -fa on --jinja \
  --cache-type-k q4_0 --cache-type-v q4_0 \
  --host 127.0.0.1 --port "$PORT"
