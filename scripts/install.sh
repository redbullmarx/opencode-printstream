#!/bin/sh
set -eu

REPO_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CONFIG_DIR=""
DRY_RUN=0
WITH_CLI_CONFIG=0
FORCE=0

usage() {
  cat <<EOF
Usage: $(basename -- "$0") [options]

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
      if [ "$#" -eq 0 ] || [ -z "$1" ]; then
        printf 'error: --config-dir requires a non-empty path\n' >&2
        exit 1
      fi
      CONFIG_DIR="$1"
      ;;
    --config-dir=*)
      CONFIG_DIR="${1#--config-dir=}"
      if [ -z "$CONFIG_DIR" ]; then
        printf 'error: --config-dir requires a non-empty path\n' >&2
        exit 1
      fi
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      printf 'error: unknown option: %s\n' "$1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

if [ -z "$CONFIG_DIR" ]; then
  if [ -n "${XDG_CONFIG_HOME:-}" ]; then
    CONFIG_DIR="$XDG_CONFIG_HOME/opencode"
  elif [ -n "${HOME:-}" ]; then
    CONFIG_DIR="$HOME/.config/opencode"
  else
    printf 'error: cannot determine config directory (set --config-dir, XDG_CONFIG_HOME, or HOME)\n' >&2
    exit 1
  fi
fi

# Strip trailing slashes while preserving bare "/".
while [ "$CONFIG_DIR" != "/" ]; do
  case "$CONFIG_DIR" in
    */) CONFIG_DIR="${CONFIG_DIR%/}" ;;
    *) break ;;
  esac
done

if [ -z "$CONFIG_DIR" ] || [ "$CONFIG_DIR" = "/" ]; then
  printf 'error: refusing to install into invalid config directory: %s\n' "$CONFIG_DIR" >&2
  exit 1
fi

DESKTOP_THEME_SRC="$REPO_DIR/.opencode/themes/printstream.json"
TUI_THEME_SRC="$REPO_DIR/.opencode/themes/printstream-tui.json"
GUI_PLUGIN_SRC="$REPO_DIR/plugins/printstream-suite/gui"
CLI_CONFIG_SRC="$REPO_DIR/configs/cli.printstream.json"

for src in "$DESKTOP_THEME_SRC" "$TUI_THEME_SRC" "$GUI_PLUGIN_SRC/plugin.toml"; do
  if [ ! -f "$src" ]; then
    printf 'error: missing required source file: %s\n' "$src" >&2
    exit 1
  fi
done

if [ "$WITH_CLI_CONFIG" -eq 1 ] && [ ! -f "$CLI_CONFIG_SRC" ]; then
  printf 'error: missing required source file: %s\n' "$CLI_CONFIG_SRC" >&2
  exit 1
fi

run() {
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '[dry-run]'
    for arg in "$@"; do
      printf ' %s' "$arg"
    done
    printf '\n'
  else
    "$@"
  fi
}

THEMES_DEST="$CONFIG_DIR/themes"
PLUGIN_DEST="$CONFIG_DIR/plugins/printstream-ui"

if [ -d "$PLUGIN_DEST" ]; then
  PLUGIN_DEST_REAL=$(CDPATH= cd -- "$PLUGIN_DEST" && pwd)
  if [ "$PLUGIN_DEST_REAL" = "$GUI_PLUGIN_SRC" ]; then
    printf 'error: refusing to overwrite plugin source directory: %s\n' "$PLUGIN_DEST" >&2
    exit 1
  fi
fi

run mkdir -p -- "$THEMES_DEST"
run cp -- "$DESKTOP_THEME_SRC" "$THEMES_DEST/printstream.json"
run cp -- "$TUI_THEME_SRC" "$THEMES_DEST/printstream-tui.json"

run mkdir -p -- "$CONFIG_DIR/plugins"
if command -v rsync >/dev/null 2>&1; then
  run mkdir -p -- "$PLUGIN_DEST"
  run rsync -a --delete -- "$GUI_PLUGIN_SRC/" "$PLUGIN_DEST/"
else
  run rm -rf -- "$PLUGIN_DEST"
  run cp -R -- "$GUI_PLUGIN_SRC" "$PLUGIN_DEST"
fi

if [ "$WITH_CLI_CONFIG" -eq 1 ]; then
  CLI_DEST="$CONFIG_DIR/cli.json"
  if [ -e "$CLI_DEST" ] && [ "$FORCE" -ne 1 ]; then
    printf 'error: %s already exists (pass --force to overwrite)\n' "$CLI_DEST" >&2
    exit 1
  fi
  run cp -- "$CLI_CONFIG_SRC" "$CLI_DEST"
fi

if [ "$DRY_RUN" -eq 1 ]; then
  printf 'Dry run complete. Target config directory: %s\n' "$CONFIG_DIR"
else
  printf 'Installed Printstream themes and Rune GUI plugin to %s\n' "$CONFIG_DIR"
fi
