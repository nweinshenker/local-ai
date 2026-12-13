#!/usr/bin/env bash
# One-time setup for the local stack: llama.cpp + Qwen3.5-9B Q4_K_M.
#
# Safe to run more than once: it checks first and skips anything already done.
# It uses no sudo, adds no API keys, and doesn't change Hermes or OpenBot
# settings. It does not install Hermes Agent (see docs/always-on-agent.md).
#
# Usage: bash scripts/setup.sh
set -euo pipefail

MODEL_REPO="unsloth/Qwen3.5-9B-GGUF"
MODEL_FILE="Qwen3.5-9B-Q4_K_M.gguf"
MODEL_DIR="${MODEL_DIR:-$HOME/models}"
NEED_FREE_GB=8   # 5.3 GB model plus room for the download to finish

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    ok: %s\n' "$*"; }
warn() { printf '    warning: %s\n' "$*"; }

say "Checking this Mac"
[ "$(uname -s)" = "Darwin" ] || { echo "This script is for macOS."; exit 1; }
[ "$(uname -m)" = "arm64" ]  || warn "Not Apple silicon; llama.cpp will be slow."

ram_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
chip=$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo unknown)
ok "$chip, ${ram_gb} GB memory"
if [ "$ram_gb" -lt 16 ]; then
  warn "Under 16 GB: use Qwen3.5-4B, or keep the 9B at exactly 64K context with other apps closed."
fi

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

say "Model: $MODEL_FILE"
if [ -f "$MODEL_DIR/$MODEL_FILE" ]; then
  ok "already downloaded: $(ls -lh "$MODEL_DIR/$MODEL_FILE" | awk '{print $5}') in $MODEL_DIR"
else
  if [ "$free_gb" -lt "$NEED_FREE_GB" ]; then
    echo "Only ${free_gb} GB free; the download needs about ${NEED_FREE_GB} GB. Free some space and run this again."
    exit 1
  fi
  mkdir -p "$MODEL_DIR"
  "$HF" download "$MODEL_REPO" "$MODEL_FILE" --local-dir "$MODEL_DIR"
  ok "saved to $MODEL_DIR/$MODEL_FILE"
fi

free_after=$(df -g "$HOME" | awk 'NR==2 {print $4}')
if [ "$free_after" -lt 15 ]; then
  warn "Only ${free_after} GB free disk. macOS uses free space for swap, so a nearly full disk slows everything, the model included."
fi

say "Hermes Agent"
if command -v hermes >/dev/null; then
  ok "already installed: $(hermes --version 2>&1 | head -1)"
else
  echo "    not installed. Install it from the official instructions in docs/always-on-agent.md, step 2."
fi

say "Next"
echo "    1. Start the server:   bash scripts/start-server.sh"
echo "    2. Check everything:   bash scripts/check.sh"
echo "    3. Point Hermes at it: hermes model  (Custom endpoint, base URL printed by start-server.sh)"
