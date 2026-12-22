# Fork-only tooling (vhespanha/redwoodjs-sdk). Never include in upstream PRs.
# See docs/fork/README.md.
{
  description = "Dev shell for working on RedwoodSDK (rwsdk) on NixOS";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAll = f: nixpkgs.lib.genAttrs systems (s: f nixpkgs.legacyPackages.${s});
    in
    {
      devShells = forAll (pkgs: {
        default = pkgs.mkShell {
          packages = with pkgs; [
            nodejs_24 # engines: node >=24.14
            pnpm_11 # engines: pnpm >=11; pnpm self-switches to packageManager's exact version
            chromium # e2e tests: used via CHROME_PATH instead of a downloaded Chrome
            gh
            git
            jq
            ripgrep
            podman # docker-compatible client for agent-ci
          ];

          shellHook = ''
            export CHROME_PATH="${pkgs.chromium}/bin/chromium"
            export PUPPETEER_SKIP_DOWNLOAD=1
            # Local CI (run-local-ci, formerly @redwoodjs/agent-ci) talks to the Docker API and
            # refuses DOCKER_HOST; it reads LOCAL_CI_DOCKER_HOST. Point it at rootless podman.
            _sock="''${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/podman/podman.sock"
            if [ -z "''${LOCAL_CI_DOCKER_HOST:-}" ]; then
              if [ -n "''${DOCKER_HOST:-}" ]; then
                export LOCAL_CI_DOCKER_HOST="$DOCKER_HOST"
              elif [ -S "$_sock" ]; then
                export LOCAL_CI_DOCKER_HOST="unix://$_sock"
              fi
            fi
            unset _sock DOCKER_HOST
            # npm-shipped binaries (workerd, esbuild, pnpm self-switch) need nix-ld on NixOS.
            if [ -z "''${NIX_LD:-}" ]; then
              echo "warning: NIX_LD unset; workerd from npm will not run. Enable programs.nix-ld." >&2
            fi
          '';
        };
      });
    };
}
