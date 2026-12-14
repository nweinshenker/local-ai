#!/usr/bin/env bash
# Check each part of the stack and say what's missing. Changes nothing.
#
# Usage: bash scripts/check.sh            the worker agent
#        bash scripts/check.sh reviewer   another agent
#        (settings from config/local.env; PORT=, LOCAL_MODEL= and AGENTS_DIR= work too)
. "$(dirname "$0")/lib.sh"
name="${1:-worker}"
dir="${AGENTS_DIR:-$HOME/agents}/$name"
H="$dir/.hermes/config.yaml"
LA="$HOME/Library/LaunchAgents"
pass=0; fail=0
check() { if eval "$2" >/dev/null 2>&1; then echo "  [x] $1"; pass=$((pass+1)); else echo "  [ ] $1  -> $3"; fail=$((fail+1)); fi; }
agent() { (cd "$dir" && HERMES_HOME="$dir/.hermes" hermes "$@"); }

echo "Local AI stack check: $NAME on port $PORT, agent '$name'"
echo "Model server"
check "llama.cpp installed"          "command -v llama-server"                        "bash scripts/setup.sh"
check "model downloaded"             "test -n \"\$(model_path)\""                      "LOCAL_MODEL=$LOCAL_MODEL bash scripts/setup.sh"
check "llama-server answering"       "curl -sf -m 3 http://127.0.0.1:$PORT/v1/models" "bash scripts/start-server.sh, or bash scripts/install-services.sh"
check "server names the model local" "curl -sf -m 3 http://127.0.0.1:$PORT/v1/models | grep -q '\"local\"'" "restart with scripts/start-server.sh (adds --alias local)"
echo "Agent"
check "Hermes Agent installed"       "command -v hermes"                              "docs/always-on-agent.md, Install step 2"
check "agent folder and goal files"  "test -f '$dir/GOALS.md' -a -f '$dir/PROGRESS.md'" "bash scripts/setup-agent.sh $name"
if [ "$name" != reviewer ]; then
check "agent uses the local model"   "grep -Eq '(127\.0\.0\.1|localhost):$PORT' '$H'"  "set model.base_url in $H to http://127.0.0.1:$PORT/v1"
fi
check "approvals configured"         "grep -q '^approvals:' '$H'"                     "copy the approvals block from config/agent-config.yaml into $H"
check "unattended runs refuse risky commands" "grep -Eq '^ +cron_mode: deny' '$H'"    "set approvals.cron_mode: deny in $H"
check "skill changes wait for you"   "grep -A2 '^skills:' '$H' | grep -q 'write_approval: true'" "set skills.write_approval: true in $H"
check "a job is scheduled"           "grep -q '\"name\"' '$dir/.hermes/cron/jobs.json'" "bash scripts/setup-agent.sh $name"
check "scheduler is running"         "agent cron status | grep -q 'Gateway is running'" "bash scripts/install-services.sh $name"
if [ "$(uname -s)" = Darwin ]; then
echo "Always on"
check "model server restarts by itself" "test -f '$LA/local-ai.llama-server.plist'"   "bash scripts/install-services.sh $name"
check "agent restarts by itself"     "test -f '$LA/local-ai.agent-$name.plist'"       "bash scripts/install-services.sh $name"
fi

# These two are choices, not faults, so they're reported without a tick.
echo "Choices"
if grep -q "agent-sandbox-$name" "$LA/local-ai.agent-$name.plist" 2>/dev/null; then
  echo "  sandbox:  on. Test it with: agent-sandbox-$name --check"
elif command -v "agent-sandbox-$name" >/dev/null 2>&1; then
  echo "  sandbox:  built but the service isn't using it. Run: bash scripts/install-services.sh $name"
else
  echo "  sandbox:  off, so the agent can touch whatever you can. See docs/always-on-agent.md, Sandbox."
fi
if grep -Eq '^(fallback_providers|fallback_model):' "$H" 2>/dev/null; then
  echo "  fallback: on. When the local model fails, runs go to the cloud and cost money:"
  awk '/^(fallback_providers|fallback_model):/ {on=1; next} on && /^[^ #-]/ {on=0} on && /provider:|model:/ {print "             " $0}' "$H"
else
  echo "  fallback: none. Fully local: a run fails if the local model is down."
fi

if [ "$(uname -s)" = Darwin ]; then
  ram_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
  free_gb=$(df -g "$HOME" | awk 'NR==2 {print $4}')
  echo
  echo "Memory: ${ram_gb} GB. Free disk: ${free_gb} GB."
  [ "$free_gb" -lt 15 ] && echo "Under 15 GB free: macOS needs room for swap, so consider freeing space."
fi
echo "$pass passed, $fail to do."
