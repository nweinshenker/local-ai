# Builds `agent-sandbox-<name>`: runs a command with only the folders, network
# and tools that nix/agents.nix gives that agent.
#
#   agent-sandbox-worker hermes gateway run   run a command inside the sandbox
#   agent-sandbox-worker --check              try the rules and print what held
#   agent-sandbox-worker --show               print the rules
#
# macOS uses the built-in sandbox-exec (Seatbelt). Linux uses bubblewrap, which
# can't tell "this machine only" from "web": there, "local" and "web" both get
# the normal network and only "none" is enforced.
{
  name,
  cfg,
  lib,
  stdenv,
  buildEnv,
  writeText,
  writeShellApplication,
  coreutils,
  bashInteractive,
  cacert,
  bubblewrap ? null,
}:
let
  isDarwin = stdenv.hostPlatform.isDarwin;
  network = cfg.network or "local";
  lockConfig = cfg.lockConfig or true;
  denyRead = cfg.denyRead or [ ];
  extraWrite = cfg.extraWrite or [ ];

  tools = buildEnv {
    name = "agent-${name}-tools";
    paths = cfg.tools;
    pathsToLink = [ "/bin" ];
  };

  quote = s: ''"${lib.replaceStrings [ "\\" "\"" ] [ "\\\\" "\\\"" ] s}"'';
  homePaths = rels: lib.concatMapStringsSep "\n" (rel: "  (subpath (home-path ${quote rel}))") rels;

  # Seatbelt profile. Everything is allowed first, then narrowed: later rules win.
  # A profile that starts from "deny everything" breaks ordinary programs in ways
  # that are hard to predict, and the three limits below are the ones that matter.
  seatbelt = writeText "agent-${name}.sb" ''
    (version 1)
    (allow default)

    (define home (param "HOME"))
    (define agent (param "AGENT"))
    (define (home-path rel) (string-append home "/" rel))

    ;; 1. Private folders can't be read.
    ${lib.optionalString (denyRead != [ ]) ''
      (deny file-read*
      ${homePaths denyRead})
    ''}
    ;; 2. Writing is limited to the agent's folder and temporary files.
    (deny file-write*)
    (allow file-write*
      (subpath agent)
    ${homePaths extraWrite}
      (subpath (param "TMP"))
      (subpath "/private/tmp")
      (subpath "/private/var/tmp")
      (subpath "/private/var/folders")
      (literal "/dev/null")
      (literal "/dev/zero")
      (literal "/dev/tty")
      (literal "/dev/dtracehelper")
      (regex #"^/dev/ttys[0-9]+$")
      (regex #"^/dev/fd/[0-9]+$"))
    ${lib.optionalString lockConfig ''
      ;; The agent can't rewrite its own rules.
      (deny file-write*
        (literal (string-append agent "/.hermes/config.yaml"))
        (literal (string-append agent "/.hermes/.env")))
    ''}
    ;; 3. Network: ${network}.
    (deny network*)
    ${lib.optionalString (network != "none") ''
      (allow network* (local ip "localhost:*"))
      (allow network* (remote ip "localhost:*"))
    ''}
    ${lib.optionalString (network == "web") ''
      (allow network-outbound (remote tcp "*:443"))
      (allow network-outbound (remote tcp "*:53"))
      (allow network-outbound (remote udp "*:53"))
      (allow network-outbound (literal "/private/var/run/mDNSResponder"))
    ''}
  '';

  # Run inside the sandbox by --check. Each line tries one rule.
  probe = writeText "agent-${name}-probe.sh" ''
    pass=0; fail=0
    ok()  { echo "  [x] $1"; pass=$((pass+1)); }
    bad() { echo "  [ ] $1"; fail=$((fail+1)); }
    agent="$1"; home="$2"

    if { echo probe > "$agent/.sandbox-probe"; } 2>/dev/null; then ok "can write in its own folder"; rm -f "$agent/.sandbox-probe"
    else bad "can't write in its own folder ($agent)"; fi

    if { echo probe > "$home/.agent-sandbox-probe"; } 2>/dev/null; then bad "wrote outside its folder ($home/.agent-sandbox-probe; remove that file)"
    else ok "can't write outside its folder"; fi

    checked=0
    for rel in ${lib.escapeShellArgs denyRead}; do
      [ -e "$home/$rel" ] || continue
      checked=1
      if [ -d "$home/$rel" ]; then
        if [ -n "$(ls -A "$home/$rel" 2>/dev/null)" ]; then bad "can read ~/$rel"; else ok "can't read ~/$rel"; fi
      elif [ -s "$home/$rel" ] && [ -n "$(head -c 1 "$home/$rel" 2>/dev/null)" ]; then bad "can read ~/$rel"
      else ok "can't read ~/$rel"; fi
    done
    [ "$checked" = 1 ] || echo "  [-] none of the private folders exist here, so reading wasn't tried"

    ${lib.optionalString lockConfig ''
      if [ -e "$agent/.hermes/config.yaml" ]; then
        if { : >> "$agent/.hermes/config.yaml"; } 2>/dev/null; then bad "can change its own config.yaml"; else ok "can't change its own config.yaml"; fi
      else echo "  [-] no config.yaml yet, so the config lock wasn't tried"; fi
    ''}
    if timeout 5 bash -c 'exec 3<>/dev/tcp/1.1.1.1/443' 2>/dev/null; then
      ${if network == "web" then ''ok "can reach the web over HTTPS (network: web)"'' else ''bad "reached the web, but network is ${network}"''}
    else
      ${
        if network == "web" then
          ''echo "  [-] couldn't reach the web; fine if this machine is offline (network: web)"''
        else
          ''ok "can't reach the web (network: ${network})"''
      }
    fi

    echo "$pass held, $fail broken."
    [ "$fail" = 0 ]
  '';

  env = [
    ''HOME="$home"''
    ''USER="''${USER:-agent}"''
    ''LOGNAME="''${USER:-agent}"''
    ''TERM="''${TERM:-dumb}"''
    ''LANG="''${LANG:-en_US.UTF-8}"''
    "PATH=${tools}/bin"
    "SHELL=${bashInteractive}/bin/bash"
    "NIX_SSL_CERT_FILE=${cacert}/etc/ssl/certs/ca-bundle.crt"
    ''HERMES_HOME="$agent/.hermes"''
  ];

  darwinRun = ''
    tmp=$(cd "''${TMPDIR:-/tmp}" && pwd -P)
    exec /usr/bin/sandbox-exec -f ${seatbelt} \
      -D HOME="$home" -D AGENT="$agent" -D TMP="$tmp" \
      /usr/bin/env -i ${lib.concatStringsSep " " env} TMPDIR="$tmp" "$@"
  '';

  linuxRun = ''
    args=(--ro-bind / / --dev /dev --proc /proc --bind /tmp /tmp --bind "$agent" "$agent" --die-with-parent --clearenv)
    extra=(${lib.escapeShellArgs extraWrite})
    deny=(${lib.escapeShellArgs denyRead})
    for rel in "''${extra[@]}"; do
      [ -e "$home/$rel" ] && args+=(--bind "$home/$rel" "$home/$rel")
    done
    for rel in "''${deny[@]}"; do
      if [ -d "$home/$rel" ]; then args+=(--tmpfs "$home/$rel")
      elif [ -e "$home/$rel" ]; then args+=(--ro-bind /dev/null "$home/$rel"); fi
    done
    ${lib.optionalString lockConfig ''
      for f in config.yaml .env; do
        [ -e "$agent/.hermes/$f" ] && args+=(--ro-bind "$agent/.hermes/$f" "$agent/.hermes/$f")
      done
    ''}
    ${lib.optionalString (network == "none") "args+=(--unshare-net)"}
    for kv in ${lib.concatStringsSep " " env} TMPDIR=/tmp; do
      args+=(--setenv "''${kv%%=*}" "''${kv#*=}")
    done
    exec ${if bubblewrap == null then "bwrap" else "${bubblewrap}/bin/bwrap"} "''${args[@]}" "$@"
  '';
in
writeShellApplication {
  name = "agent-sandbox-${name}";
  runtimeInputs = [ coreutils ];
  text = ''
    home="''${HOME:?HOME is not set}"
    agent="$home/${cfg.folder}"

    if [ "''${1:-}" = "--show" ]; then
      echo "Agent:        ${name}"
      echo "Folder:       $agent (the only place it can write, apart from temporary files)"
      echo "Network:      ${network}"
      echo "Config lock:  ${if lockConfig then "on" else "off"}"
      echo "Can't read:   ${lib.concatStringsSep ", " (map (r: "~/" + r) denyRead)}"
      echo "Also writes:  ${if extraWrite == [ ] then "nothing" else lib.concatStringsSep ", " (map (r: "~/" + r) extraWrite)}"
      echo "Tools:"
      for f in ${tools}/bin/*; do printf '%s ' "''${f##*/}"; done | fold -s -w 76 | sed 's/^/  /'
      echo
      ${lib.optionalString isDarwin "echo \"Rules file:   ${seatbelt}\""}
      exit 0
    fi

    [ -d "$agent" ] || { echo "$agent doesn't exist. Run: bash scripts/setup-agent.sh ${name}" >&2; exit 1; }
    # The rules compare real paths, so resolve links such as /tmp -> /private/tmp.
    agent=$(cd "$agent" && pwd -P)
    home=$(cd "$home" && pwd -P)

    if [ "''${1:-}" = "--check" ]; then
      echo "Sandbox check for ${name} (network: ${network})"
      set -- ${bashInteractive}/bin/bash ${probe} "$agent" "$home"
    elif [ $# -eq 0 ]; then
      echo "Usage: agent-sandbox-${name} <command> [args...] | --check | --show" >&2
      exit 2
    else
      # Find the command before PATH is cut down to the agent's tools.
      cmd=$(command -v "$1") || { echo "$1: not found" >&2; exit 127; }
      shift
      set -- "$cmd" "$@"
    fi

    ${if isDarwin then darwinRun else linuxRun}
  '';
}
