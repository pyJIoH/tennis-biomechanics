#!/bin/sh
set -eu
# The macOS chat client ships a hardened Node binary that rejects native Vite plugins.
case "$(command -v node)" in
  */ChatGPT.app/*) if [ -x /opt/homebrew/bin/node ]; then PATH="/opt/homebrew/bin:$PATH"; fi ;;
esac
tsc --noEmit
vite build
