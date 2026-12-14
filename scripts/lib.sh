# Shared settings for the scripts. Sourced, not run.
# Reads config/local.env if it exists, otherwise config/local.env.example,
# then the model profile it names. Environment variables set on the command
# line win, so `LOCAL_MODEL=gemma-4-e4b PORT=8081 bash scripts/...` works.

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
_env_model="${LOCAL_MODEL:-}"; _env_port="${PORT:-}"; _env_dir="${MODEL_DIR:-}"; _env_ctx="${CTX:-}"

if [ -f "$REPO_DIR/config/local.env" ]; then
  . "$REPO_DIR/config/local.env"
else
  . "$REPO_DIR/config/local.env.example"
fi
LOCAL_MODEL="${_env_model:-$LOCAL_MODEL}"
PORT="${_env_port:-${PORT:-8080}}"
MODEL_DIR="${_env_dir:-${MODEL_DIR:-$HOME/models}}"

PROFILE="$REPO_DIR/config/models/$LOCAL_MODEL.env"
if [ ! -f "$PROFILE" ]; then
  echo "No model profile named '$LOCAL_MODEL'. Choose one of:"
  ls "$REPO_DIR/config/models/" | sed -n 's/\.env$//p' | sed 's/^/  /'
  exit 1
fi
. "$PROFILE"
CTX="${_env_ctx:-${CTX:-65536}}"

# The model file on disk, or empty if it isn't downloaded yet.
# Skips vision projector files, and picks part 1 of a split model.
model_path() {
  find "$MODEL_DIR" -maxdepth 2 -type f -name "$HF_INCLUDE" ! -name '*mmproj*' 2>/dev/null | sort | head -1
}
