#!/usr/bin/env bash
# Keep the stack running: install two launchd services for your user account.
#   local-ai.llama-server     the model server, kept awake with caffeinate
#   local-ai.agent-<name>     the agent's Hermes gateway, which fires its schedule
# Both start at login and restart if they crash. No sudo: they are per-user
# LaunchAgents in ~/Library/LaunchAgents. Safe to run again after a change;
# a file it replaces is first copied to <file>.bak-<time>.
#
# If `agent-sandbox-<name>` is on your PATH (see nix/agents.nix), the agent's
# gateway runs inside that sandbox. Otherwise it runs as you, unsandboxed.
#
# Usage: bash scripts/install-services.sh              services for the worker
#        bash scripts/install-services.sh reviewer     another agent's gateway
#        DRY_RUN=1 bash scripts/install-services.sh    print the files, change nothing
#
# Stop one:   launchctl bootout gui/$(id -u)/local-ai.agent-worker
# Remove it:  stop it, then move its .plist out of ~/Library/LaunchAgents
set -euo pipefail
. "$(dirname "$0")/lib.sh"

name="${1:-worker}"
dry="${DRY_RUN:-}"
dir="${AGENTS_DIR:-$HOME/agents}/$name"
la="$HOME/Library/LaunchAgents"

[ -n "$dry" ] || [ "$(uname -s)" = "Darwin" ] || { echo "launchd is macOS only. Use DRY_RUN=1 to see the files."; exit 1; }
[ -d "$dir/.hermes" ] || { echo "No agent in $dir. Run: bash scripts/setup-agent.sh $name"; exit 1; }
hermes=$(command -v hermes) || { echo "Hermes Agent isn't installed."; exit 1; }
llama=$(command -v llama-server) || { echo "llama-server isn't installed. Run: bash scripts/setup.sh"; exit 1; }
sandbox=$(command -v "agent-sandbox-$name" || true)

# launchd starts with a bare PATH, so give it the folders the programs live in.
path="$(dirname "$llama"):$(dirname "$hermes"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

args() { for a in "$@"; do printf '    <string>%s</string>\n' "$a"; done; }

# plist <label> <working dir> <log file> <extra env key> <extra env value> <program and arguments...>
plist() {
  local label=$1 cwd=$2 log=$3 key=$4 val=$5; shift 5
  cat <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array>
$(args "$@")
  </array>
  <key>WorkingDirectory</key><string>$cwd</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$path</string>
    <key>$key</key><string>$val</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$log</string>
  <key>StandardErrorPath</key><string>$log</string>
</dict>
</plist>
XML
}

install() {
  local label=$1 body=$2 file="$la/$1.plist"
  if [ -n "$dry" ]; then printf '\n# %s\n%s\n' "$file" "$body"; return; fi
  mkdir -p "$la"
  if [ -e "$file" ] && [ "$(cat "$file")" = "$body" ] && launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1; then
    echo "    ok: $label already running with these settings, left alone"; return
  fi
  if [ -e "$file" ] && [ "$(cat "$file")" != "$body" ]; then cp "$file" "$file.bak-$(date +%Y%m%d-%H%M%S)"; fi
  printf '%s\n' "$body" > "$file"
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$file"
  echo "    ok: $label installed and started"
}

echo "==> Model server ($NAME on port $PORT)"
if [ -z "$dry" ] && ! launchctl print "gui/$(id -u)/local-ai.llama-server" >/dev/null 2>&1 \
   && lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "    Port $PORT is in use, probably by a llama-server you started by hand."
  echo "    Stop that one (Ctrl-C in its window); the service takes over within 30 seconds."
fi
# caffeinate -i keeps the Mac from idle-sleeping for as long as the server runs.
install local-ai.llama-server "$(plist local-ai.llama-server "$REPO_DIR" "$REPO_DIR/llama-server.log" \
  LOCAL_AI_SERVICE 1 /usr/bin/caffeinate -i /bin/bash "$REPO_DIR/scripts/start-server.sh")"

echo "==> Agent '$name'"
if [ -n "$sandbox" ]; then
  echo "    sandbox: $sandbox"
  set -- "$sandbox" "$hermes"
else
  echo "    sandbox: none found (agent-sandbox-$name isn't on your PATH), so it runs as you"
  set -- "$hermes"
fi
# --external-supervisor: a restart asked for from inside Hermes exits, and launchd starts it again.
install "local-ai.agent-$name" "$(plist "local-ai.agent-$name" "$dir" "$dir/.hermes/logs/service.log" \
  HERMES_HOME "$dir/.hermes" "$@" gateway run --external-supervisor)"

[ -n "$dry" ] || { echo; echo "Check in a minute:  bash scripts/agent.sh $name cron status"; }
