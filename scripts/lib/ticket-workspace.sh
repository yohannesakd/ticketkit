#!/usr/bin/env bash

# Shared helpers for the workspace commands. Callers set SCRIPT_DIR and provide die().

TICKETKIT_CLI="$(cd "$SCRIPT_DIR/.." && pwd -P)/runtime/bin/ticketkit"

# Resolve ticketkit.json once per command. A calling command can pass its
# resolved config in TICKETKIT_RESOLVED_CONFIG to avoid a second resolution.
load_workspace_config() {
  if [[ -z "${TICKETKIT_RESOLVED_CONFIG:-}" ]]; then
    command -v node >/dev/null 2>&1 || die "node is required"
    TICKETKIT_RESOLVED_CONFIG="$(node "$TICKETKIT_CLI" config show)" || die "could not resolve the ticketkit config"
  fi
  export TICKETKIT_RESOLVED_CONFIG
  set_workspace_root
}

# Ticket folders are direct children of the workspace root. A ticket elsewhere
# would get the harness settings of this workspace, so refuse it.
require_workspace_ticket() {
  [[ "$(dirname "$1")" == "$COORDINATOR_ROOT" ]] || die "ticket root is not in the workspace root $COORDINATOR_ROOT: $1"
}

set_workspace_root() {
  COORDINATOR_ROOT="$(config_value '.workspace.root')"
  [[ -d "$COORDINATOR_ROOT" ]] || die "workspace root does not exist: $COORDINATOR_ROOT"
  COORDINATOR_ROOT="$(cd "$COORDINATOR_ROOT" && pwd -P)"
}

config_value() {
  jq -r "$@" <<< "$TICKETKIT_RESOLVED_CONFIG"
}

# Reads a JSON array of strings into the ARGV array without splitting values.
json_argv() {
  ARGV=()
  local item
  while IFS= read -r -d '' item; do
    ARGV+=("$item")
  done < <(jq -j '.[] | ., "\u0000"' <<< "$1")
}

validate_repository_targets() {
  jq -e '
    (.repos | type == "array" and length > 0)
    and all(.repos[];
      (.name | type == "string" and length > 0)
      and (.source | type == "string" and length > 0)
      and (.branch | type == "string" and length > 0)
      and ((.target // .name) | type == "string" and test("^[A-Za-z0-9][A-Za-z0-9._-]*$")))
    and ([.repos[].name] | length == (unique | length))
    and ([.repos[] | (.target // .name)] | length == (unique | length))
  ' "$1" >/dev/null || die "repositories must have unique names and unique direct-child targets: $1"
}

verify_ticket_worktree() {
  local source="$1" target="$2" branch="$3"
  local actual_branch source_git target_git
  [[ -f "$target/.git" ]] || die "ticket child is not a linked Git worktree: $target"
  [[ "$(cd "$target" && pwd -P)" == "$target" ]] || die "ticket worktree resolves outside its declared path: $target"
  source_git="$(git -C "$source" rev-parse --path-format=absolute --git-common-dir)" || die "cannot inspect source repository: $source"
  target_git="$(git -C "$target" rev-parse --path-format=absolute --git-common-dir)" || die "cannot inspect ticket worktree: $target"
  [[ "$source_git" == "$target_git" ]] || die "ticket worktree belongs to another source repository: $target"
  actual_branch="$(git -C "$target" symbolic-ref --quiet --short HEAD)" || die "ticket worktree has a detached HEAD: $target"
  [[ "$actual_branch" == "$branch" ]] || die "branch mismatch in $target: expected $branch, found $actual_branch"
  git -C "$source" worktree list --porcelain | grep -Fx "worktree $target" >/dev/null || die "ticket worktree is not registered at its declared path: $target"
}

validate_ticket_launch() {
  local root="$1" agents="$1/AGENTS.md" claude="$1/CLAUDE.md"
  if [[ -f "$agents" || -f "$claude" ]]; then
    [[ -f "$agents" && -f "$claude" ]] || die "ticket guidance is incomplete: both AGENTS.md and CLAUDE.md are required"
    cmp -s "$agents" "$claude" || die "ticket-root AGENTS.md and CLAUDE.md differ; reconcile them before launching either harness"
  fi
  jq -e '
    ((.worker.legacy_session_hints // []) | length) == 0
    and all(.worker.sessions[]?;
      (.key | type == "string") and (.ref | type == "object")
      and (.role | type == "string") and (.launch_id | type == "string"))
  ' "$root/.ticket-workspace.json" >/dev/null || die "legacy session records need exact recovery; run ticket-session recover, then adopt the verified primary refs"
}
