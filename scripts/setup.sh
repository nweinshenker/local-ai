#!/usr/bin/env bash
# One-time setup: llama.cpp, the Hugging Face downloader and the chosen model.
#
# Safe to run more than once: it checks first and skips anything already done.
# It uses no sudo, adds no API keys, and doesn't change Hermes or OpenBot
# settings. It does not install Hermes Agent (see docs/always-on-agent.md).
#
# Usage: bash scripts/setup.sh                          (model from config/local.env)
#        LOCAL_MODEL=gemma-4-e4b bash scripts/setup.sh  (another profile)
set -euo pipefail
. "$(dirname "$0")/lib.sh"

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    ok: %s\n' "$*"; }
warn() { printf '    warning: %s\n' "$*"; }

say "Checking this Mac"
[ "$(uname -s)" = "Darwin" ] || { echo "This script is for macOS."; exit 1; }
[ "$(uname -m)" = "arm64" ]  || warn "Not Apple silicon; llama.cpp will be slow."
ram_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
ok "$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo unknown), ${ram_gb} GB memory"
[ "$ram_gb" -lt 16 ] && warn "Under 16 GB: pick a small profile such as gemma-4-e4b."
free_gb=$(df -g "$HOME" | awk 'NR==2 {print $4}')
ok "${free_gb} GB free disk"

say "Checking Homebrew"
command -v brew >/dev/null || { echo "Install Homebrew first: https://brew.sh"; exit 1; }
ok "$(brew --version | head -1)"

say "llama.cpp"
if command -v llama-server >/dev/null; then
  ok "already installed: $(llama-server --version 2>&1 | head -1)"
else
  brew install llama.cpp
fi

say "Hugging Face downloader"
if command -v hf >/dev/null || command -v huggingface-cli >/dev/null; then
  ok "already installed"
else
  brew install huggingface-cli
fi
HF=$(command -v hf || command -v huggingface-cli)

say "Model: $NAME (profile $LOCAL_MODEL)"
existing=$(model_path)
if [ -n "$existing" ]; then
  ok "already downloaded: $existing ($(du -h "$existing" | cut -f1))"
else
  if [ "$free_gb" -lt 15 ]; then
    echo "Only ${free_gb} GB free. A model is 5 to 9 GB, and macOS needs room for swap. Free some space and run this again."
    exit 1
  fi
  mkdir -p "$MODEL_DIR"
  "$HF" download "$HF_REPO" --include "$HF_INCLUDE" --local-dir "$MODEL_DIR"
  existing=$(model_path)
  [ -n "$existing" ] || { echo "Nothing matching '$HF_INCLUDE' was downloaded from $HF_REPO. Check the profile."; exit 1; }
  ok "saved: $existing"
fi

free_after=$(df -g "$HOME" | awk 'NR==2 {print $4}')
[ "$free_after" -lt 15 ] && warn "Only ${free_after} GB free disk. macOS uses free space for swap, so a nearly full disk slows everything."

say "Hermes Agent"
if command -v hermes >/dev/null; then
  ok "already installed: $(hermes --version 2>&1 | head -1)"
else
  echo "    not installed. See docs/always-on-agent.md, Install step 2."
fi

say "Next"
echo "    1. Start the server:   bash scripts/start-server.sh"
echo "    2. Check everything:   bash scripts/check.sh"
echo "    3. Hermes setup:       docs/always-on-agent.md, Install step 3"
