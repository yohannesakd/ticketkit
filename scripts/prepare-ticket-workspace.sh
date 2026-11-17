#!/usr/bin/env bash
set -euo pipefail

# Manager-only dependency preparation. This installs the frontend lockfile
# dependencies, restores/builds the backend, and verifies the launch inputs.
# It does not start application processes or touch databases.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COORDINATOR_ROOT="${ACELAB_WORKTREES_ROOT:-$(cd "$SCRIPT_DIR/.." && pwd)}"
COORDINATOR_ROOT="$(cd "$COORDINATOR_ROOT" && pwd -P)"
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: prepare-ticket-workspace.sh [--dry-run] <ticket-root>

Prepare dependencies and launch prerequisites for a managed ticket workspace.
The command does not start an API, frontend, browser, test suite, or database.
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

TICKET_ROOT_INPUT="${1:-}"
[[ -n "$TICKET_ROOT_INPUT" ]] || { usage >&2; exit 2; }
[[ -d "$TICKET_ROOT_INPUT" ]] || die "ticket root not found: $TICKET_ROOT_INPUT"
TICKET_ROOT="$(cd "$TICKET_ROOT_INPUT" && pwd -P)"
[[ "$(dirname "$TICKET_ROOT")" == "$COORDINATOR_ROOT" ]] || die "ticket root must be a direct child of $COORDINATOR_ROOT"
[[ -f "$TICKET_ROOT/.ticket-workspace.json" ]] || die "missing .ticket-workspace.json: $TICKET_ROOT"
[[ -d "$TICKET_ROOT/.git" || -f "$TICKET_ROOT/.git" ]] || die "ticket root is not a Git worktree: $TICKET_ROOT"

command -v jq >/dev/null 2>&1 || die "jq is required"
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

frontend_target="$(target_for frontend)"
if [[ -n "$frontend_target" ]]; then
  command -v node >/dev/null 2>&1 || die "node is required for the frontend worktree"
  command -v npm >/dev/null 2>&1 || die "npm is required for the frontend worktree"
  frontend_root="$TICKET_ROOT/$frontend_target"
  [[ -f "$frontend_root/package.json" ]] || die "frontend package.json is missing: $frontend_root"
  [[ -f "$frontend_root/package-lock.json" ]] || die "frontend package-lock.json is missing: $frontend_root"

  frontend_fingerprint="$({
    printf 'inputs:%s\n' "$(dependency_fingerprint "$frontend_root" package.json package-lock.json .npmrc)"
    printf 'node:%s\n' "$(node --version)"
    printf 'npm:%s\n' "$(npm --version)"
  } | shasum -a 256 | awk '{print $1}')"
  frontend_marker="$prepare_dir/frontend.sha256"
  frontend_ready=0
  if [[ -f "$frontend_marker" && -d "$frontend_root/node_modules" && -x "$frontend_root/node_modules/.bin/nuxt" ]] &&
    [[ "$(cat "$frontend_marker")" == "$frontend_fingerprint" ]]; then
    frontend_ready=1
  fi

  if [[ "$frontend_ready" == "1" ]]; then
    echo "Frontend dependencies are ready: $frontend_root"
  elif [[ "$DRY_RUN" == "1" ]]; then
    printf '+ (cd %q && npm ci --include=dev --no-audit --no-fund)\n' "$frontend_root"
    echo "+ verify $frontend_root/node_modules/.bin/nuxt"
  else
    echo "Installing frontend dependencies in $frontend_root"
    (cd "$frontend_root" && npm ci --include=dev --no-audit --no-fund)
    [[ -x "$frontend_root/node_modules/.bin/nuxt" ]] || die "Nuxt executable missing after npm ci: $frontend_root/node_modules/.bin/nuxt"
    write_marker "$frontend_marker" "$frontend_fingerprint"
    echo "Frontend dependencies are ready: $frontend_root"
  fi
fi

backend_target="$(target_for backend)"
if [[ -n "$backend_target" ]]; then
  command -v dotnet >/dev/null 2>&1 || die "dotnet is required for the backend worktree"
  backend_root="$TICKET_ROOT/$backend_target"
  [[ -f "$backend_root/ApiSite/ApiSite.csproj" ]] || die "backend ApiSite project is missing: $backend_root"

  if [[ "$DRY_RUN" == "1" ]]; then
    printf '+ (cd %q && dotnet restore ApiSite/ApiSite.csproj --disable-parallel)\n' "$backend_root"
    printf '+ (cd %q && dotnet build ApiSite/ApiSite.csproj --configuration Debug --no-restore --disable-build-servers -m:1 -nr:false -p:BuildInParallel=false -p:UseSharedCompilation=false -p:EnforceCodeStyleInBuild=false)\n' "$backend_root"
    echo "+ verify $backend_root/ApiSite/bin/Debug/net*/ApiSite.dll"
  else
    echo "Restoring backend dependencies in $backend_root"
    (cd "$backend_root" && dotnet restore ApiSite/ApiSite.csproj --disable-parallel)
    echo "Building backend in $backend_root"
    (cd "$backend_root" && dotnet build ApiSite/ApiSite.csproj --configuration Debug --no-restore --disable-build-servers -m:1 -nr:false -p:BuildInParallel=false -p:UseSharedCompilation=false -p:EnforceCodeStyleInBuild=false)
    shopt -s nullglob
    backend_outputs=("$backend_root"/ApiSite/bin/Debug/net*/ApiSite.dll)
    shopt -u nullglob
    [[ "${#backend_outputs[@]}" -gt 0 ]] || die "backend build completed without ApiSite.dll: $backend_root"
    echo "Backend build is ready: $backend_root"
  fi
fi

echo "Dependency preparation complete. Start the ticket API/frontend with aceticket after handoff."
