# One entry per agent: what it may touch. This file is the whole policy.
# After a change:  nix profile upgrade --all   (or `nix profile install .#sandbox-<name>`
# the first time), then  bash scripts/install-services.sh  to restart the agent in it.
#
#   folder     The agent's folder, relative to your home. It holds the goal files
#              and the agent's own Hermes home (.hermes). It is the only place the
#              agent can write, apart from temporary files.
#   network    "none"   no network at all (the agent can't reach the model either;
#                       useful only for running tools)
#              "local"  this Mac only: llama-server on 127.0.0.1. Fully offline.
#              "web"    this Mac, plus HTTPS (port 443) and DNS. Needed for a cloud
#                       fallback model. It also lets the agent's own commands reach
#                       any HTTPS site, so use it knowingly.
#   tools      Programs on the agent's PATH. Anything not listed isn't found by
#              name. This is a default, not a wall: a program can still be run by
#              its full path. The folder and network rules are the wall.
#   denyRead   Folders under your home the agent can't read at all.
#   extraWrite More folders under your home it may write to. Keep this short.
#              ".local/state/hermes" is where Hermes keeps the lock that stops two
#              gateways using one messaging account.
#   lockConfig true: the agent can't change its own Hermes config.yaml or .env,
#              so it can't loosen its approval rules. You still edit them yourself.
{ pkgs }:
let
  private = [
    ".ssh"
    ".aws"
    ".gnupg"
    ".kube"
    ".netrc"
    ".config/gh"
    ".config/gcloud"
    ".docker"
    ".local/share/signal-cli"
    "Library/Keychains"
    "Library/Mail"
    "Library/Messages"
    "Library/Safari"
    "Library/Application Support/Google/Chrome"
    "Library/Application Support/Firefox"
    "Documents"
    "Desktop"
    "Downloads"
    "Pictures"
  ];
  basics = with pkgs; [
    bashInteractive
    coreutils
    findutils
    gnugrep
    gnused
    gawk
    diffutils
    less
    which
  ];
in
{
  # The hourly goal loop, on the local model with a cloud fallback.
  worker = {
    folder = "agents/worker";
    network = "web";
    tools =
      basics
      ++ (with pkgs; [
        git
        nodejs
        python3
        jq
        ripgrep
      ]);
    denyRead = private ++ [ ".hermes" ];
    extraWrite = [ ".local/state/hermes" ];
    lockConfig = true;
  };

  # The daily reviewer: reads the worker's folder, writes only its own.
  reviewer = {
    folder = "agents/reviewer";
    network = "web";
    tools = basics ++ [ pkgs.jq ];
    denyRead = private ++ [ ".hermes" ];
    extraWrite = [ ".local/state/hermes" ];
    lockConfig = true;
  };
}
