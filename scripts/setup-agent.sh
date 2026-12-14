#!/usr/bin/env bash
# Create one always-on agent: its folder, goal files, its own Hermes home and
# its schedule. Safe to run more than once: it never overwrites a file or
# creates a second copy of a scheduled job. It uses no sudo and adds no keys.
#
# Usage: bash scripts/setup-agent.sh             the hourly worker on the local model
#        bash scripts/setup-agent.sh reviewer    the daily reviewer (created paused)
#        AGENTS_DIR=/elsewhere bash scripts/setup-agent.sh
set -euo pipefail
. "$(dirname "$0")/lib.sh"

name="${1:-worker}"
case "$name" in
  *[!a-z0-9-]*|"") echo "Agent names use lowercase letters, digits and hyphens."; exit 1 ;;
esac
agents="${AGENTS_DIR:-$HOME/agents}"
dir="$agents/$name"
hh="$dir/.hermes"

say() { printf '\n==> %s\n' "$*"; }
ok()  { printf '    ok: %s\n' "$*"; }

say "Folder: $dir"
mkdir -p "$dir"/{journal,notes,projects} "$hh"
for f in GOALS PROGRESS NEEDS_YOU; do
  if [ -e "$dir/$f.md" ]; then ok "$f.md already there, left alone"
  else cp "$REPO_DIR/templates/agent/$f.md" "$dir/$f.md"; ok "$f.md added"; fi
done

say "Hermes settings: $hh/config.yaml"
if [ -e "$hh/config.yaml" ]; then
  ok "already there, left alone"
else
  if [ "$name" = reviewer ]; then
    # The reviewer runs on a cloud model you choose, so it gets no local model block.
    awk '/^# Ask before risky commands/ {keep=1} keep' "$REPO_DIR/config/agent-config.yaml" > "$hh/config.yaml"
  else
    sed "s/__PORT__/$PORT/" "$REPO_DIR/config/agent-config.yaml" > "$hh/config.yaml"
    ok "local model on port $PORT"
  fi
  ok "written (approvals, skill and memory review)"
fi
if [ "$name" != reviewer ] && ! grep -Eq "(127\.0\.0\.1|localhost):$PORT" "$hh/config.yaml"; then
  echo "    note: config.yaml doesn't mention port $PORT. Edit model.base_url in it if you moved the port."
fi

say "Schedule"
if ! command -v hermes >/dev/null; then
  echo "    Hermes Agent isn't installed, so no schedule was made."
  echo "    Install it (docs/always-on-agent.md, Install step 2) and run this script again."
  exit 0
fi
agent() { (cd "$dir" && HERMES_HOME="$hh" hermes "$@"); }

if [ "$name" = reviewer ]; then
  job=daily-review; when="0 8 * * *"; extra=(--paused --paused-reason "resume after two good days of the worker")
  prompt="The Hermes agent's folder is $agents/worker.
$(cat "$REPO_DIR/templates/agent/reviewer-prompt.md")
Write your proposals to $dir/notes/review-\$(date +%F).md."
else
  job=goal-loop; when="0 9-23 * * *"; extra=()
  prompt="$(cat "$REPO_DIR/templates/agent/routine-prompt.md")"
fi

jobs=$(agent cron list 2>/dev/null || true)
if grep -q "Name: *$job\$" <<<"$jobs"; then
  ok "job '$job' already there, left alone"
else
  # Not pinned to a model on purpose: an unpinned job follows this agent's main
  # model (local) and may use its fallback chain. A pinned job never falls back.
  agent cron create "$when" "$prompt" --name "$job" --workdir "$dir" --deliver local ${extra[@]+"${extra[@]}"}
  ok "job '$job' created ($when)"
  echo "    (Hermes warns that no scheduler is running yet. install-services.sh starts it.)"
fi

say "Next"
if [ "$name" = reviewer ]; then
  echo "    1. Choose its cloud model:   bash scripts/agent.sh reviewer model"
  echo "    2. Keep it running:          bash scripts/install-services.sh reviewer"
  echo "    3. After two good days:      bash scripts/agent.sh reviewer cron resume daily-review"
else
  echo "    1. Try one run by hand:      bash scripts/agent.sh $name chat -q \"\$(cat templates/agent/routine-prompt.md)\""
  echo "    2. Optional cloud fallback:  bash scripts/agent.sh $name fallback add"
  echo "    3. Keep it running:          bash scripts/install-services.sh $name"
  echo "    4. Check everything:         bash scripts/check.sh"
fi
