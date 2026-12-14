#!/usr/bin/env bash
# Let a Hermes agent talk to you on Signal, in place of (or beside) Telegram.
#
# Hermes speaks to Signal through signal-cli running as a small local HTTP
# service. It does NOT use the bbernhard/signal-cli-rest-api Docker container:
# that container offers a different API (/v1, /v2) and Hermes needs signal-cli's
# own (/api/v1/check, /events, /rpc). See docs/signal.md.
#
# What this does, each step skipped if already done:
#   1. installs signal-cli and qrencode with Homebrew (no sudo)
#   2. links signal-cli to your Signal account as a second device (you scan a QR code)
#   3. keeps signal-cli running with a launchd service, on this Mac only
#   4. writes the SIGNAL_* settings into the chosen Hermes home's .env (backed up first)
#   5. with --disable-telegram, turns the Telegram bot off by commenting out its
#      token line. Nothing is deleted, and removing the "#" turns it back on.
#
# Usage: bash scripts/setup-signal.sh                      your everyday Hermes (~/.hermes)
#        bash scripts/setup-signal.sh worker               an always-on agent (~/agents/worker)
#        bash scripts/setup-signal.sh --disable-telegram   also turn Telegram off there
#        SIGNAL_NUMBER=+15551234567 bash scripts/setup-signal.sh   skip the number question
#        SIGNAL_PORT=8090 ...                              port for signal-cli (default 8090)
#        DRY_RUN=1 ...                                     print what would change, change nothing
#
# One Signal account can serve one Hermes home. Run it for the home whose bot
# you want to reach; run it again with another name to move it.
set -euo pipefail

target=everyday; drop_telegram=""
for a in "$@"; do
  case "$a" in
    --disable-telegram) drop_telegram=1 ;;
    -h|--help) sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "Unknown option: $a"; exit 2 ;;
    *) target=$a ;;
  esac
done
dry="${DRY_RUN:-}"
port="${SIGNAL_PORT:-8090}"
url="http://127.0.0.1:$port"
label=local-ai.signal-cli
la="$HOME/Library/LaunchAgents"

if [ "$target" = everyday ]; then
  hh="${HERMES_HOME:-$HOME/.hermes}"; what="your everyday Hermes"
else
  hh="${AGENTS_DIR:-$HOME/agents}/$target/.hermes"; what="the agent '$target'"
fi
[ -d "$hh" ] || { echo "$hh doesn't exist. For an agent, run: bash scripts/setup-agent.sh $target"; exit 1; }
command -v hermes >/dev/null || { echo "Hermes Agent isn't installed."; exit 1; }
hermes_in() { HERMES_HOME="$hh" hermes "$@"; }

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    ok: %s\n' "$*"; }
would() { printf '    would: %s\n' "$*"; }

echo "Signal for $what ($hh)"

say "signal-cli"
for tool in signal-cli qrencode; do
  if command -v "$tool" >/dev/null; then ok "$tool installed"
  elif [ -n "$dry" ]; then would "brew install $tool"
  else
    command -v brew >/dev/null || { echo "Install Homebrew first: https://brew.sh"; exit 1; }
    brew install "$tool"
  fi
done

say "Your Signal number"
num="${SIGNAL_NUMBER:-}"
if [ -z "$num" ]; then
  num=$(grep -E '^SIGNAL_ACCOUNT=' "$hh/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d "\"'" || true)
fi
if [ -z "$num" ]; then
  printf '    Phone number of your Signal account, with country code (like +15551234567): '
  read -r num
fi
case "$num" in
  +[1-9][0-9][0-9][0-9][0-9][0-9][0-9]*) : ;;
  *) echo "That doesn't look like a number with a country code (+15551234567)."; exit 1 ;;
esac
shown="${num:0:4}****${num: -4}"
ok "$shown"

say "Link signal-cli to your account"
if [ -n "$dry" ]; then
  would "check signal-cli's accounts, and link with a QR code if $shown isn't there"
elif signal-cli listAccounts 2>/dev/null | grep -qF "$num"; then
  ok "already linked"
else
  echo "    A QR code appears below. On your phone: Signal > Settings > Linked devices >"
  echo "    Link new device, and scan it. This waits until you do."
  # signal-cli prints the link first and then waits for the scan, so draw the QR as soon as the link appears.
  signal-cli link -n "Hermes" | while IFS= read -r line; do
    case "$line" in
      sgnl://*|tsdevice:*) qrencode -t ANSIUTF8 "$line" ;;
      *) echo "    $line" ;;
    esac
  done
  signal-cli listAccounts 2>/dev/null | grep -qF "$num" \
    || { echo "    Linking finished, but $shown isn't among signal-cli's accounts. Check the number and run this again."; exit 1; }
  ok "linked"
fi

say "Keep signal-cli running (launchd service $label, port $port, this Mac only)"
sc=$(command -v signal-cli || echo signal-cli)
plist="<?xml version=\"1.0\" encoding=\"UTF-8\"?>
<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">
<plist version=\"1.0\">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array>
    <string>$sc</string>
    <string>--account</string>
    <string>$num</string>
    <string>daemon</string>
    <string>--http</string>
    <string>127.0.0.1:$port</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$(dirname "$sc"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/local-ai-signal-cli.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/local-ai-signal-cli.log</string>
</dict>
</plist>"
file="$la/$label.plist"
if [ -n "$dry" ]; then
  would "write $file and start it:"; printf '%s\n' "$plist" | sed "s/$num/$shown/; s/^/      /"
elif [ "$(uname -s)" != Darwin ]; then
  echo "    launchd is macOS only. Start it yourself:  signal-cli --account <number> daemon --http 127.0.0.1:$port"
elif [ -e "$file" ] && [ "$(cat "$file")" = "$plist" ] && launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1; then
  ok "already running with these settings"
else
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1 && ! launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1; then
    echo "    Port $port is in use by another program. Pick another: SIGNAL_PORT=8091 bash scripts/setup-signal.sh"; exit 1
  fi
  mkdir -p "$la" "$HOME/Library/Logs"
  if [ -e "$file" ]; then cp "$file" "$file.bak-$(date +%Y%m%d-%H%M%S)"; fi
  printf '%s\n' "$plist" > "$file"; chmod 600 "$file"
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$file"
  ok "installed and started"
fi
if [ -z "$dry" ]; then
  printf '    waiting for signal-cli to answer'
  up=""
  for _ in $(seq 1 30); do
    if curl -sf -m 3 "$url/api/v1/check" >/dev/null 2>&1; then up=1; break; fi
    printf '.'; sleep 2
  done
  echo
  if [ -n "$up" ]; then ok "signal-cli answers on $url"
  else echo "    It isn't answering yet. Look at ~/Library/Logs/local-ai-signal-cli.log, then run this again."; exit 1; fi
fi

say "Hermes settings ($hh/.env)"
set_env() { # name value
  if [ -n "$dry" ]; then would "set $1"; else hermes_in config set "$1" "$2" >/dev/null && ok "$1 set"; fi
}
if [ -z "$dry" ] && [ -e "$hh/.env" ]; then
  bak="$hh/.env.bak-$(date +%Y%m%d-%H%M%S)"; cp -p "$hh/.env" "$bak"; ok "backup: $bak"
fi
set_env SIGNAL_HTTP_URL "$url"
set_env SIGNAL_ACCOUNT "$num"
# Only you can talk to it, and scheduled jobs that deliver to "signal" message you.
grep -q '^SIGNAL_ALLOWED_USERS=' "$hh/.env" 2>/dev/null && ok "SIGNAL_ALLOWED_USERS already set, left alone" || set_env SIGNAL_ALLOWED_USERS "$num"
grep -q '^SIGNAL_HOME_CHANNEL=' "$hh/.env" 2>/dev/null && ok "SIGNAL_HOME_CHANNEL already set, left alone" || set_env SIGNAL_HOME_CHANNEL "$num"

say "Telegram"
if ! grep -q '^TELEGRAM_BOT_TOKEN=' "$hh/.env" 2>/dev/null; then
  ok "no Telegram bot is switched on in this Hermes home"
elif [ -z "$drop_telegram" ]; then
  echo "    A Telegram bot is still switched on here, so both will answer."
  echo "    To turn it off:  bash scripts/setup-signal.sh $([ "$target" = everyday ] || echo "$target ")--disable-telegram"
elif [ -n "$dry" ]; then
  would "comment out the TELEGRAM_BOT_TOKEN line in $hh/.env"
else
  # The token line is what switches the Telegram bot on. It is kept, as a comment.
  awk '/^TELEGRAM_BOT_TOKEN=/ {print "# off, replaced by Signal: " $0; next} {print}' "$hh/.env" > "$hh/.env.tmp"
  chmod 600 "$hh/.env.tmp"; mv "$hh/.env.tmp" "$hh/.env"
  ok "Telegram bot switched off (token line kept as a comment)"
fi
if [ -z "$dry" ]; then
  moved=$(hermes_in cron list 2>/dev/null | grep -B6 -E 'Deliver: +telegram' | grep -E 'Name:' | sed 's/.*Name: *//' || true)
  if [ -n "$moved" ]; then
    echo "    These scheduled jobs still deliver to Telegram. Move each one with:"
    while IFS= read -r j; do echo "      hermes cron edit \"$j\" --deliver signal"; done <<<"$moved"
  fi
fi

say "Next"
if [ "$target" = everyday ]; then
  echo "    1. Restart Hermes's gateway so it picks this up:   hermes gateway restart"
  echo "       (first time: hermes gateway install)"
else
  echo "    1. Restart the agent so it picks this up:          bash scripts/install-services.sh $target"
  echo "       (if it's already running: launchctl kickstart -k gui/\$(id -u)/local-ai.agent-$target)"
fi
echo "    2. On your phone, open Signal's \"Note to Self\" and send: hello"
echo "    3. It should answer there within a minute or two on a local model."
