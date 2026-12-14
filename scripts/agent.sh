#!/usr/bin/env bash
# Run a Hermes command as one of the always-on agents. Each agent has its own
# Hermes home in ~/agents/<name>/.hermes, so its settings, sign-ins, memory and
# schedule are separate from your everyday ~/.hermes.
#
# Usage: bash scripts/agent.sh <name> <hermes arguments>
#        bash scripts/agent.sh worker                  chat with the agent
#        bash scripts/agent.sh worker cron list        its schedule
#        bash scripts/agent.sh worker cron status      is the scheduler alive?
#        bash scripts/agent.sh worker fallback add     choose a cloud fallback
#        AGENTS_DIR=/elsewhere bash scripts/agent.sh worker ...
set -euo pipefail
[ $# -ge 1 ] || { sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
name=$1; shift
dir="${AGENTS_DIR:-$HOME/agents}/$name"
[ -d "$dir/.hermes" ] || { echo "No agent named '$name' in ${AGENTS_DIR:-$HOME/agents}. Run: bash scripts/setup-agent.sh $name"; exit 1; }
command -v hermes >/dev/null || { echo "Hermes Agent isn't installed. See docs/always-on-agent.md, Install step 2."; exit 1; }
cd "$dir"
HERMES_HOME="$dir/.hermes" exec hermes "$@"
