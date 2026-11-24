#!/usr/bin/env bash
set -euo pipefail

# Installs (or removes) the ticketkit-handoff Muxy extension. Muxy loads extensions
# from ~/.config/muxy/extensions/<id> and enables them through its own defaults
# key, so installing is a copy plus that flag. Muxy must be restarted, or the
# extension reloaded from its Extensions modal, before the change takes effect.

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXTENSION_ID="ticketkit-handoff"
TARGET_DIR="$HOME/.config/muxy/extensions/$EXTENSION_ID"
DEFAULTS_DOMAIN="com.muxy.app"
DEFAULTS_KEY="muxy.ext.enabled.$EXTENSION_ID"

if [[ "${1:-}" == "--uninstall" ]]; then
  rm -rf "$TARGET_DIR"
  defaults delete "$DEFAULTS_DOMAIN" "$DEFAULTS_KEY" 2>/dev/null || true
  echo "removed $TARGET_DIR; restart Muxy to unload it"
  exit 0
fi

if [[ "${1:-}" == "--status" ]]; then
  if [[ -d "$TARGET_DIR" ]]; then
    echo "installed: $TARGET_DIR"
  else
    echo "not installed"
  fi
  echo "enabled flag: $(defaults read "$DEFAULTS_DOMAIN" "$DEFAULTS_KEY" 2>/dev/null || echo unset)"
  exit 0
fi

mkdir -p "$TARGET_DIR"
cp "$SOURCE_DIR/package.json" "$SOURCE_DIR/background.js" "$TARGET_DIR/"
defaults write "$DEFAULTS_DOMAIN" "$DEFAULTS_KEY" -bool true

cat <<SUMMARY
installed $EXTENSION_ID to $TARGET_DIR

Next:
  1. Restart Muxy, or reload the extension from its Extensions modal.
  2. Run a handoff. The first one asks for consent to auto-run a terminal
     command; choose "Allow & remember" so later handoffs open silently.

Without this extension the handoff still opens a Muxy tab in the ticket root
and puts the launcher on the clipboard; only the auto-run is missing.
SUMMARY
