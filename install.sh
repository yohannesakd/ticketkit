#!/usr/bin/env bash
# Installs ticketkit for one workspace: the runtime dependencies, the CLI links in
# ~/.local/bin, the launchd daemon, the rendered worker guidance, and the links to
# the bundled skills.
#
# Usage: install.sh --config PATH [--no-load]
set -euo pipefail

kit="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cli="$kit/runtime/bin/ticketkit"
config=""
load=()

die() { echo "install.sh: $*" >&2; exit 1; }

while (($#)); do
  case "$1" in
    --config) config="${2:?--config needs a path}"; shift 2 ;;
    --no-load) load=(--no-load); shift ;;
    -h|--help) sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown argument: $1" ;;
  esac
done
[[ -n "$config" ]] || die "--config PATH is required; see docs/configuration.md"
[[ -f "$config" ]] || die "no config at $config"

# doctor checks the same commands; see WORKFLOW_COMMANDS in runtime/src/daemon.mjs.
for command in node npm git jq gh python3 rsync perl lsof uuidgen shasum tar; do
  command -v "$command" >/dev/null || die "$command is required"
done
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' || die "Node.js 20 or later is required"

# A development checkout already has its dependencies, including the desktop ones.
if ! (cd "$kit/runtime" && node -e 'require.resolve("cli-table3"); require.resolve("picocolors")' 2>/dev/null); then
  (cd "$kit/runtime" && npm ci --omit=dev --no-audit --no-fund)
fi

# The steps below prepare bundled skills, so each one skips a skill that the config excludes.
excluded="$(node "$cli" config show --config "$config" | jq -r '.guidance.skills.exclude[]')" || die "could not resolve $config"
linked() { ! grep -qxF "$1" <<< "$excluded"; }

# Only the bundled pull request watcher and bookkeeping tools need Bun. Their first run
# installs one package, so install it now while the network is expected.
if ! linked poteto-mode; then
  echo "install.sh: poteto-mode is excluded; skipped its PR watcher" >&2
elif command -v bun >/dev/null; then
  "$kit/bundle/skills/poteto-mode/scripts/watch-pr/watch-pr" --help >/dev/null \
    || echo "install.sh: the PR watcher package did not install; its first run will try again" >&2
else
  echo "install.sh: bun is not installed; the bundled PR watcher will not run" >&2
fi

# reduce starts many check subagents. With no model file, they all use the parent's model.
# Give the Claude Code subagents the version-free aliases, and keep a file that exists.
reduce_config="${XDG_CONFIG_HOME:-$HOME/.config}/reduce/config.json"
if linked reduce && [[ ! -e "$reduce_config" ]]; then
  mkdir -p "$(dirname "$reduce_config")"
  cat > "$reduce_config" <<'JSON'
{
  "models": {
    "claude-code": {"cheap": "haiku", "standard": "sonnet", "powerful": "opus"}
  }
}
JSON
  echo "install.sh: wrote $reduce_config; the reduce-setup skill changes it"
fi

node "$cli" install ${load[@]+"${load[@]}"} --config "$config"
node "$cli" render --config "$config"
