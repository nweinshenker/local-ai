#!/usr/bin/env bash
# Check each part of the stack and say what's missing. Changes nothing.
#
# Usage: bash scripts/check.sh            (server on port 8080)
#        PORT=8081 bash scripts/check.sh
PORT="${PORT:-8080}"
MODEL="${MODEL:-$HOME/models/Qwen3.5-9B-Q4_K_M.gguf}"
pass=0; fail=0
check() { if eval "$2" >/dev/null 2>&1; then echo "  [x] $1"; pass=$((pass+1)); else echo "  [ ] $1  -> $3"; fail=$((fail+1)); fi; }

echo "Local AI stack check (port $PORT)"
check "llama.cpp installed"          "command -v llama-server"                 "bash scripts/setup.sh"
check "model downloaded"             "test -f '$MODEL'"                        "bash scripts/setup.sh"
check "llama-server answering"       "curl -sf -m 3 http://127.0.0.1:$PORT/v1/models" "bash scripts/start-server.sh (or set PORT=)"
check "Hermes Agent installed"       "command -v hermes"                       "see docs/always-on-agent.md, step 2"
check "Hermes approvals configured"  "grep -q '^approvals:' ~/.hermes/config.yaml" "merge config/hermes-approvals.yaml into ~/.hermes/config.yaml"
check "Hermes pointed at local URL"  "grep -Eq '127\.0\.0\.1:$PORT|localhost:$PORT' ~/.hermes/config.yaml" "hermes model > Custom endpoint > http://127.0.0.1:$PORT/v1"
check "no cloud fallback configured" "! grep -q '^fallback_providers:' ~/.hermes/config.yaml" "remove fallback_providers while you test (README, Hermes section)"
check "OpenBot installed"            "test -d /Applications/OpenBot.app"       "optional; see docs/always-on-agent.md"

ram_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
free_gb=$(df -g "$HOME" | awk 'NR==2 {print $4}')
echo
echo "Memory: ${ram_gb} GB. Free disk: ${free_gb} GB."
[ "$free_gb" -lt 15 ] && echo "Under 15 GB free: macOS needs room for swap, so consider freeing space."
echo "$pass passed, $fail to do."
