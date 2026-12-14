#!/usr/bin/env bash
# Check each part of the stack and say what's missing. Changes nothing.
#
# Usage: bash scripts/check.sh   (settings from config/local.env; PORT= and LOCAL_MODEL= work too)
. "$(dirname "$0")/lib.sh"
pass=0; fail=0
check() { if eval "$2" >/dev/null 2>&1; then echo "  [x] $1"; pass=$((pass+1)); else echo "  [ ] $1  -> $3"; fail=$((fail+1)); fi; }
H=~/.hermes/config.yaml

echo "Local AI stack check: $NAME on port $PORT"
check "llama.cpp installed"          "command -v llama-server"                        "bash scripts/setup.sh"
check "model downloaded"             "test -n \"\$(model_path)\""                      "LOCAL_MODEL=$LOCAL_MODEL bash scripts/setup.sh"
check "llama-server answering"       "curl -sf -m 3 http://127.0.0.1:$PORT/v1/models" "bash scripts/start-server.sh"
check "server names the model local" "curl -sf -m 3 http://127.0.0.1:$PORT/v1/models | grep -q '\"local\"'" "restart with scripts/start-server.sh (adds --alias local)"
check "Hermes Agent installed"       "command -v hermes"                              "docs/always-on-agent.md, Install step 2"
check "Hermes knows the local URL"   "grep -Eq '127\.0\.0\.1:$PORT|localhost:$PORT' $H" "docs/always-on-agent.md, Install step 3"
check "Hermes approvals configured"  "grep -q '^approvals:' $H"                       "merge config/hermes-approvals.yaml into $H"
check "no cloud fallback configured" "! grep -q '^fallback_providers:' $H"            "remove fallback_providers while you test"
check "OpenBot installed"            "test -d /Applications/OpenBot.app"              "optional; see docs/always-on-agent.md"

ram_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
free_gb=$(df -g "$HOME" | awk 'NR==2 {print $4}')
echo
echo "Memory: ${ram_gb} GB. Free disk: ${free_gb} GB."
[ "$free_gb" -lt 15 ] && echo "Under 15 GB free: macOS needs room for swap, so consider freeing space."
echo "$pass passed, $fail to do."
