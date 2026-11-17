#!/usr/bin/env bash
set -euo pipefail

# Manager-only dependency preparation. Runs each repository's configured
# prepare steps and verifies their outputs. It does not start application
# processes or touch databases.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: prepare-ticket-workspace.sh [--dry-run] <ticket-root>

Prepare dependencies and launch prerequisites for a managed ticket workspace.
The command does not start services, a browser, a test suite, or a database.
EOF
}

die() {
  echo "prepare-ticket-workspace: $*" >&2
  exit 1
}

source "$SCRIPT_DIR/lib/ticket-workspace.sh"

if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
  shift
fi

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

command -v jq >/dev/null 2>&1 || die "jq is required"
load_workspace_config

TICKET_ROOT_INPUT="${1:-}"
[[ -n "$TICKET_ROOT_INPUT" ]] || { usage >&2; exit 2; }
[[ -d "$TICKET_ROOT_INPUT" ]] || die "ticket root not found: $TICKET_ROOT_INPUT"
TICKET_ROOT="$(cd "$TICKET_ROOT_INPUT" && pwd -P)"
[[ "$(dirname "$TICKET_ROOT")" == "$COORDINATOR_ROOT" ]] || die "ticket root must be a direct child of $COORDINATOR_ROOT"
[[ -f "$TICKET_ROOT/.ticket-workspace.json" ]] || die "missing .ticket-workspace.json: $TICKET_ROOT"
[[ -d "$TICKET_ROOT/.git" || -f "$TICKET_ROOT/.git" ]] || die "ticket root is not a Git worktree: $TICKET_ROOT"

command -v git >/dev/null 2>&1 || die "git is required"
command -v shasum >/dev/null 2>&1 || die "shasum is required"

validate_repository_targets "$TICKET_ROOT/.ticket-workspace.json"
while IFS=$'\t' read -r source target branch; do
  verify_ticket_worktree "$source" "$TICKET_ROOT/$target" "$branch"
done < <(jq -r '.repos[] | [.source, (.target // .name), .branch] | @tsv' "$TICKET_ROOT/.ticket-workspace.json")

target_for() {
  local repo_name="$1"
  jq -r --arg repo "$repo_name" '[.repos[] | select(.name == $repo) | (.target // .name)][0] // empty' "$TICKET_ROOT/.ticket-workspace.json"
}

dependency_fingerprint() {
  local root="$1"
  shift
  {
    for relative in "$@"; do
      if [[ -f "$root/$relative" ]]; then
        shasum -a 256 "$root/$relative"
      fi
    done
  } | shasum -a 256 | awk '{print $1}'
}

write_marker() {
  local marker="$1"
  local value="$2"
  local temporary
  temporary="$(mktemp "$marker.tmp.XXXXXX")"
  printf '%s\n' "$value" > "$temporary"
  mv "$temporary" "$marker"
}

prepare_dir="$TICKET_ROOT/.local/dependencies"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "+ mkdir -p $prepare_dir"
else
  mkdir -p "$prepare_dir"
fi

ready_paths_exist() {
  local root="$1" prepare="$2" pattern
  while IFS= read -r pattern; do
    compgen -G "$root/$pattern" >/dev/null || return 1
  done < <(jq -r '.ready[]' <<< "$prepare")
}

# The fingerprint keeps the earlier marker format: input file hashes, then one
# "<tool>:<output>" line for each toolchain command.
prepare_fingerprint() {
  local root="$1" prepare="$2" command_json
  {
    local inputs=()
    while IFS= read -r input; do inputs+=("$input"); done < <(jq -r '.inputs[]' <<< "$prepare")
    printf 'inputs:%s\n' "$(dependency_fingerprint "$root" "${inputs[@]}")"
    while IFS= read -r command_json; do
      json_argv "$command_json"
      printf '%s:%s\n' "${ARGV[0]}" "$("${ARGV[@]}")"
    done < <(jq -c '.toolchain[]' <<< "$prepare")
  } | shasum -a 256 | awk '{print $1}'
}

while IFS= read -r repo_name; do
  prepare="$(config_value -c --arg repo "$repo_name" '.repos[] | select(.name == $repo) | .prepare // empty')"
  [[ -n "$prepare" ]] || continue
  repo_root="$TICKET_ROOT/$(target_for "$repo_name")"
  while IFS= read -r required; do
    command -v "$required" >/dev/null 2>&1 || die "$required is required for the $repo_name worktree"
  done < <(jq -r '.commands[]' <<< "$prepare")
  while IFS= read -r required; do
    [[ -f "$repo_root/$required" ]] || die "$repo_name $required is missing: $repo_root"
  done < <(jq -r '.files[]' <<< "$prepare")

  fingerprint=""
  marker="$prepare_dir/$repo_name.sha256"
  if jq -e 'has("inputs")' <<< "$prepare" >/dev/null; then
    fingerprint="$(prepare_fingerprint "$repo_root" "$prepare")"
    if [[ -f "$marker" && "$(cat "$marker")" == "$fingerprint" ]] && ready_paths_exist "$repo_root" "$prepare"; then
      echo "$repo_name dependencies are ready: $repo_root"
      continue
    fi
  fi

  while IFS= read -r step_json; do
    json_argv "$step_json"
    if [[ "$DRY_RUN" == "1" ]]; then
      printf '+ (cd %q && %s)\n' "$repo_root" "$(printf '%q ' "${ARGV[@]}" | sed 's/ $//')"
    else
      echo "Preparing $repo_name in $repo_root: ${ARGV[*]}"
      (cd "$repo_root" && "${ARGV[@]}")
    fi
  done < <(jq -c '.steps[]' <<< "$prepare")
  if [[ "$DRY_RUN" == "1" ]]; then
    jq -r --arg root "$repo_root" '.ready[] | "+ verify \($root)/\(.)"' <<< "$prepare"
    continue
  fi
  ready_paths_exist "$repo_root" "$prepare" || die "$repo_name preparation finished without its ready outputs: $repo_root"
  [[ -z "$fingerprint" ]] || write_marker "$marker" "$fingerprint"
  echo "$repo_name dependencies are ready: $repo_root"
done < <(jq -r '.repos[].name' "$TICKET_ROOT/.ticket-workspace.json")

echo "Dependency preparation complete. Start ticket services with ticketkit after handoff."
