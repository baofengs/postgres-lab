#!/bin/zsh
set -eu
cd "${0:A:h}"
for nodebin in "${commands[node]:-}" /opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/v*/bin/node(NOn); do
  if [[ -x "$nodebin" && -f "$nodebin" ]] && "$nodebin" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' ; then
    exec "$nodebin" src/launch.mjs "$@"
  fi
done
print '需要 Node.js 20 或更高版本。这台 Mac 上的 NVM 版本可用时会自动找到。'
exit 1
