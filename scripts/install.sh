#!/bin/sh
set -eu

REPO_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
DRY_RUN=0
WITH_CLI_CONFIG=0
FORCE=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Install Printstream themes and the Rune Desktop GUI plugin into OpenCode's config directory.

Options:
  --dry-run          Print actions without writing files
  --with-cli-config  Also copy configs/cli.printstream.json to <config-dir>/cli.json
  --force            Allow overwriting an existing cli.json when used with --with-cli-config
  --config-dir PATH  Override config directory (default: \${XDG_CONFIG_HOME:-\$HOME/.config}/opencode)
  -h, --help         Show this help text
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      ;;
    --with-cli-config)
      WITH_CLI_CONFIG=1
      ;;
    --force)
      FORCE=1
      ;;
    --config-dir)
      shift
      if [ "$#" -eq 0 ]; then
        echo "error: --config-dir requires a path" >&2
        exit 1
      fi
      CONFIG_DIR="$1"
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "error: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

run() {
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

THEMES_DEST="$CONFIG_DIR/themes"
PLUGIN_DEST="$CONFIG_DIR/plugins/printstream-ui"

run mkdir -p "$THEMES_DEST"
run cp "$REPO_DIR/.opencode/themes/printstream.json" "$THEMES_DEST/printstream.json"
run cp "$REPO_DIR/.opencode/themes/printstream-tui.json" "$THEMES_DEST/printstream-tui.json"

run mkdir -p "$CONFIG_DIR/plugins"
if command -v rsync >/dev/null 2>&1; then
  run mkdir -p "$PLUGIN_DEST"
  run rsync -a --delete "$REPO_DIR/plugins/printstream-suite/gui/" "$PLUGIN_DEST/"
else
  run rm -rf "$PLUGIN_DEST"
  run cp -R "$REPO_DIR/plugins/printstream-suite/gui" "$PLUGIN_DEST"
fi

if [ "$WITH_CLI_CONFIG" -eq 1 ]; then
  CLI_DEST="$CONFIG_DIR/cli.json"
  if [ -e "$CLI_DEST" ] && [ "$FORCE" -ne 1 ]; then
    echo "error: $CLI_DEST already exists (pass --force to overwrite)" >&2
    exit 1
  fi
  run cp "$REPO_DIR/configs/cli.printstream.json" "$CLI_DEST"
fi

if [ "$DRY_RUN" -eq 1 ]; then
  echo "Dry run complete. Target config directory: $CONFIG_DIR"
else
  echo "Installed Printstream themes and Rune GUI plugin to $CONFIG_DIR"
fi
