{
  description = "Sandboxes for the always-on agents: which folders, network and tools each one gets";

  # No flake.lock is committed yet. Run `nix flake lock` on your Mac and commit the
  # file it writes, so every later build uses the same nixpkgs.
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { self, nixpkgs }:
    let
      lib = nixpkgs.lib;
      systems = [
        "aarch64-darwin"
        "x86_64-darwin"
        "aarch64-linux"
        "x86_64-linux"
      ];
      forSystems = f: lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
      sandboxes =
        pkgs:
        lib.mapAttrs' (
          name: cfg: lib.nameValuePair "sandbox-${name}" (pkgs.callPackage ./nix/sandbox.nix { inherit name cfg; })
        ) (import ./nix/agents.nix { inherit pkgs; });
    in
    {
      # nix profile install .#sandbox-worker   puts `agent-sandbox-worker` on your PATH
      # nix build .#sandbox-worker             builds it into ./result
      packages = forSystems (
        pkgs:
        let
          all = sandboxes pkgs;
        in
        all
        // {
          default = pkgs.symlinkJoin {
            name = "agent-sandboxes";
            paths = lib.attrValues all;
          };
        }
      );

      # nix flake check   builds every sandbox, which also runs shellcheck on each wrapper
      checks = forSystems sandboxes;
    };
}
