{ pkgs, ... }:

{
  # https://devenv.sh/languages/
  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_22;
    npm.enable = true;
  };

  # https://devenv.sh/packages/
  packages = [ pkgs.git ];

  # https://devenv.sh/scripts/
  scripts = {
    dev.exec = "npm run dev";
    build.exec = "npm run build";
    sign.exec = "npm run sign";
    test-plugin.exec = "npm run typecheck && npm test";
  };

  # https://devenv.sh/tests/
  enterTest = ''
    npm run typecheck
    npm test
  '';
}
