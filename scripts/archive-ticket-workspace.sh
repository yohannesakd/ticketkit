#!/usr/bin/env bash
set -euo pipefail

# Manager-only closure helper. It snapshots tracked ticket records and the
# bootstrap manifest, preserves local Git history in a bounded bundle, removes
# clean linked worktrees, and deletes the live ticket root only with explicit
# confirmation.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COORDINATOR_ROOT="${ACELAB_WORKTREES_ROOT:-$(cd "$SCRIPT_DIR/.." && pwd)}"
COORDINATOR_ROOT="$(cd "$COORDINATOR_ROOT" && pwd -P)"
DRY_RUN=0
CONFIRM_DELETE=0

usage() {
  cat <<'EOF'
Usage: archive-ticket-workspace.sh [--dry-run] [--confirm-delete] <ticket-root>

The ticket root must be a managed local-only Git repository. The script stages
and commits ticket records, archives the tracked snapshot plus a Git bundle,
archives the required bootstrap manifest, and removes clean linked
worktrees. It deletes the live ticket root and bootstrap manifest only when
--confirm-delete is supplied.
EOF
}

die() {
  echo "archive-ticket-workspace: $*" >&2
  exit 1
}

source "$SCRIPT_DIR/lib/ticket-workspace.sh"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --confirm-delete) CONFIRM_DELETE=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) die "unknown option: $1" ;;
    *)
      [[ -z "${TICKET_ROOT:-}" ]] || die "only one ticket root may be supplied"
      TICKET_ROOT="$1"
      ;;
  esac
  shift
done

[[ -n "${TICKET_ROOT:-}" ]] || { usage >&2; exit 2; }
[[ -d "$TICKET_ROOT" ]] || die "ticket root not found: $TICKET_ROOT"
TICKET_ROOT="$(cd "$TICKET_ROOT" && pwd -P)"

[[ "$(dirname "$TICKET_ROOT")" == "$COORDINATOR_ROOT" ]] || die "ticket root must be a direct child of $COORDINATOR_ROOT"
[[ "$(basename "$TICKET_ROOT")" != "archive" ]] || die "archive is not a ticket root"
[[ -f "$TICKET_ROOT/.ticket-workspace.json" ]] || die "missing .ticket-workspace.json: $TICKET_ROOT"
[[ -d "$TICKET_ROOT/.git" ]] || die "ticket root is not a standalone Git repository: $TICKET_ROOT"
[[ -z "$(git -C "$TICKET_ROOT" remote)" ]] || die "ticket root repository has a remote; refusing local-only archive"

command -v jq >/dev/null 2>&1 || die "jq is required"
command -v git >/dev/null 2>&1 || die "git is required"
command -v tar >/dev/null 2>&1 || die "tar is required"
command -v lsof >/dev/null 2>&1 || die "lsof is required"

STATE="$TICKET_ROOT/.ticket-workspace.json"
validate_repository_targets "$STATE"
TICKET_ID="$(jq -r '.ticket_id' "$STATE")"
FOLDER_NAME="$(basename "$TICKET_ROOT")"
EXTERNAL_BOOTSTRAP_MANIFEST=""
while IFS= read -r candidate; do
  if jq -e --arg folder "$FOLDER_NAME" '.folder_name == $folder' "$candidate" >/dev/null 2>&1; then
    [[ -z "$EXTERNAL_BOOTSTRAP_MANIFEST" ]] || die "multiple bootstrap manifests claim folder $FOLDER_NAME"
    EXTERNAL_BOOTSTRAP_MANIFEST="$candidate"
  fi
done < <(find "$COORDINATOR_ROOT" -mindepth 1 -maxdepth 1 -name '*-bootstrap.json' -type f -print)
BOOTSTRAP_MANIFEST="$TICKET_ROOT/bootstrap-manifest.json"
[[ -f "$BOOTSTRAP_MANIFEST" ]] || BOOTSTRAP_MANIFEST="$EXTERNAL_BOOTSTRAP_MANIFEST"
[[ -f "$BOOTSTRAP_MANIFEST" ]] || die "bootstrap manifest is missing; recover it as $TICKET_ROOT/bootstrap-manifest.json before archiving"
if [[ -n "$EXTERNAL_BOOTSTRAP_MANIFEST" && "$BOOTSTRAP_MANIFEST" != "$EXTERNAL_BOOTSTRAP_MANIFEST" ]]; then
  cmp -s <(jq -S . "$BOOTSTRAP_MANIFEST") <(jq -S . "$EXTERNAL_BOOTSTRAP_MANIFEST") ||
    die "ticket-local and coordinator bootstrap manifests differ; reconcile them before archiving"
fi
jq -e --slurpfile state "$STATE" --arg folder "$FOLDER_NAME" '
  .ticket_id == $state[0].ticket_id and .folder_name == $folder
  and .repos == $state[0].repos
  and (.base_ref // "staging") == ($state[0].base_ref // "staging")
  and (.remote // "origin") == ($state[0].remote // "origin")
' "$BOOTSTRAP_MANIFEST" >/dev/null || die "bootstrap manifest does not match the workspace state: $BOOTSTRAP_MANIFEST"
MAX_FILE_BYTES="$(jq -r '.ticket_repo.max_tracked_file_bytes // 10485760' "$STATE")"
MAX_BUNDLE_BYTES="$(jq -r '.ticket_repo.max_tracked_total_bytes // 52428800' "$STATE")"
MAX_ARCHIVE_BYTES="$(jq -r '.ticket_repo.max_archive_bytes // 104857600' "$STATE")"
TIMESTAMP="$(date '+%Y%m%d-%H%M%S')"
ARCHIVE_ROOT="$COORDINATOR_ROOT/archive/$FOLDER_NAME-$TIMESTAMP"
PARTIAL_ROOT="$ARCHIVE_ROOT.partial"

[[ "$MAX_BUNDLE_BYTES" =~ ^[1-9][0-9]*$ ]] || die "invalid archive size limit in workspace state"
[[ "$MAX_FILE_BYTES" =~ ^[1-9][0-9]*$ ]] || die "invalid tracked file size limit in workspace state"
[[ "$MAX_ARCHIVE_BYTES" =~ ^[1-9][0-9]*$ ]] || die "invalid combined archive size limit in workspace state"
[[ ! -e "$ARCHIVE_ROOT" && ! -e "$PARTIAL_ROOT" ]] || die "archive target already exists: $ARCHIVE_ROOT"

repo_count="$(jq '.repos | length' "$STATE")"

# The ticket root is deleted as one unit, so every direct child repository must
# be declared and checked. An ignored repository is not automatically safe to
# remove.
for candidate in "$TICKET_ROOT"/*; do
  [[ -e "$candidate/.git" ]] || continue
  candidate_name="${candidate#"$TICKET_ROOT/"}"
  if ! jq -e --arg name "$candidate_name" \
    'any(.repos[]; ((.target // .name) == $name))' "$STATE" >/dev/null; then
    die "unregistered child Git repository; resolve its ownership and register it through a manager-approved workspace migration, or move it before archiving: $candidate"
  fi
done

for ((i = 0; i < repo_count; i++)); do
  source="$(jq -r ".repos[$i].source" "$STATE")"
  target_name="$(jq -r ".repos[$i].target // .repos[$i].name" "$STATE")"
  branch="$(jq -r ".repos[$i].branch" "$STATE")"
  target="$TICKET_ROOT/$target_name"

  [[ -d "$source/.git" || -f "$source/.git" ]] || die "source checkout is unavailable: $source"
  if [[ -e "$target" || -L "$target" ]]; then
    verify_ticket_worktree "$source" "$target" "$branch"
    [[ -z "$(git -C "$target" status --porcelain)" ]] || die "linked worktree is dirty: $target"
  fi
done

if [[ "$DRY_RUN" == "1" || "$CONFIRM_DELETE" == "1" ]]; then
  process_cwds="$(lsof -a -d cwd -Fn)" || die "could not inspect process working directories; cleanup is blocked"
  active_cwds="$(awk -v root="$TICKET_ROOT" '
    /^p/ { pid = substr($0, 2) }
    /^n/ {
      cwd = substr($0, 2)
      if (cwd == root || index(cwd, root "/") == 1) print pid "\t" cwd
    }
  ' <<< "$process_cwds")"
  [[ -z "$active_cwds" ]] || die "ticket-owned processes still have a working directory inside the workspace; stop them before cleanup:"$'\n'"$active_cwds"
fi

tracked_bytes=0
while IFS= read -r -d '' relative; do
  file="$TICKET_ROOT/$relative"
  if [[ -L "$file" ]]; then
    link="$(readlink "$file")"
    size="${#link}"
  elif [[ -f "$file" ]]; then
    size="$(wc -c < "$file")"
  else
    continue
  fi
  (( size <= MAX_FILE_BYTES )) || die "ticket record exceeds $MAX_FILE_BYTES bytes: $relative"
  tracked_bytes=$((tracked_bytes + size))
done < <(git -C "$TICKET_ROOT" ls-files --cached --others --exclude-standard -z)
(( tracked_bytes <= MAX_BUNDLE_BYTES )) || die "ticket records exceed $MAX_BUNDLE_BYTES bytes: $tracked_bytes"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "Would commit pending ticket-root records in $TICKET_ROOT"
  echo "Would archive tracked files and local Git history to $ARCHIVE_ROOT"
  echo "Would include $BOOTSTRAP_MANIFEST"
  echo "Ticket records: $tracked_bytes bytes. Final bundle and combined archive sizes are checked when the archive is built."
  if [[ "$CONFIRM_DELETE" == "1" ]]; then
    echo "Would remove clean linked worktrees and delete $TICKET_ROOT"
  else
    echo "Would keep the live ticket root because --confirm-delete was not supplied"
  fi
  exit 0
fi

git -C "$TICKET_ROOT" add -A
if ! git -C "$TICKET_ROOT" diff --cached --quiet; then
  git -C "$TICKET_ROOT" commit -m "Finalize $TICKET_ID ticket workspace" >/dev/null
fi
[[ -z "$(git -C "$TICKET_ROOT" status --porcelain)" ]] || die "ticket root is not clean after final commit"

mkdir -p "$PARTIAL_ROOT"
git -C "$TICKET_ROOT" archive --format=tar HEAD | tar -xf - -C "$PARTIAL_ROOT"
git -C "$TICKET_ROOT" bundle create "$PARTIAL_ROOT/ticket-history.bundle" --all
cp "$BOOTSTRAP_MANIFEST" "$PARTIAL_ROOT/bootstrap-manifest.json"

BUNDLE_BYTES="$(wc -c < "$PARTIAL_ROOT/ticket-history.bundle" | tr -d '[:space:]')"
if (( BUNDLE_BYTES > MAX_BUNDLE_BYTES )); then
  rm -rf "$PARTIAL_ROOT"
  die "Git bundle is $BUNDLE_BYTES bytes, above the $MAX_BUNDLE_BYTES-byte archive limit; live ticket root was preserved"
fi

COMMIT_SHA="$(git -C "$TICKET_ROOT" rev-parse HEAD)"
ARCHIVE_BYTES="$(( $(du -sk "$PARTIAL_ROOT" | awk '{print $1}') * 1024 ))"
if (( ARCHIVE_BYTES > MAX_ARCHIVE_BYTES )); then
  rm -rf "$PARTIAL_ROOT"
  die "combined archive is $ARCHIVE_BYTES bytes, above the $MAX_ARCHIVE_BYTES-byte limit; live ticket root was preserved"
fi
{
  printf 'ticket_id\t%s\n' "$TICKET_ID"
  printf 'source_root\t%s\n' "$TICKET_ROOT"
  printf 'archived_at\t%s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  printf 'commit\t%s\n' "$COMMIT_SHA"
  printf 'bundle_bytes\t%s\n' "$BUNDLE_BYTES"
  printf 'archive_bytes\t%s\n' "$ARCHIVE_BYTES"
  if [[ -n "$BOOTSTRAP_MANIFEST" ]]; then
    printf 'bootstrap_manifest\t%s\n' "$BOOTSTRAP_MANIFEST"
  fi
  printf 'archive_policy\ttracked ticket-root files plus bootstrap manifest; linked worktrees and ignored runtime files excluded\n'
} > "$PARTIAL_ROOT/archive-manifest.tsv"

if ! git -C "$TICKET_ROOT" bundle verify "$PARTIAL_ROOT/ticket-history.bundle" >/dev/null; then
  rm -rf "$PARTIAL_ROOT"
  die "archive verification failed: invalid Git bundle"
fi
[[ -f "$PARTIAL_ROOT/ticket.md" ]] || { rm -rf "$PARTIAL_ROOT"; die "archive verification failed: ticket.md missing"; }
[[ -f "$PARTIAL_ROOT/.ticket-workspace.json" && -d "$PARTIAL_ROOT/docs" ]] || { rm -rf "$PARTIAL_ROOT"; die "archive verification failed: workspace state or docs missing; live ticket root was preserved"; }
for guidance in AGENTS.md CLAUDE.md; do
  if [[ -f "$TICKET_ROOT/$guidance" && ! -f "$PARTIAL_ROOT/$guidance" ]]; then
    rm -rf "$PARTIAL_ROOT"
    die "archive verification failed: $guidance missing from archive"
  fi
done
mv "$PARTIAL_ROOT" "$ARCHIVE_ROOT"

if [[ "$CONFIRM_DELETE" == "1" ]]; then
  for ((i = 0; i < repo_count; i++)); do
    source="$(jq -r ".repos[$i].source" "$STATE")"
    target_name="$(jq -r ".repos[$i].target // .repos[$i].name" "$STATE")"
    target="$TICKET_ROOT/$target_name"
    if [[ -e "$target" ]]; then
      git -C "$source" worktree remove "$target"
    fi
    [[ ! -e "$target" ]] || die "linked worktree still exists after removal: $target"
    if git -C "$source" worktree list --porcelain | sed -n 's/^worktree //p' | grep -Fqx "$target"; then
      die "linked worktree is still registered after removal: $target"
    fi
  done
  rm -rf "$TICKET_ROOT"
  [[ ! -e "$TICKET_ROOT" ]] || die "live ticket root still exists after removal: $TICKET_ROOT"
  if [[ -n "$EXTERNAL_BOOTSTRAP_MANIFEST" ]]; then
    rm "$EXTERNAL_BOOTSTRAP_MANIFEST"
    [[ ! -e "$EXTERNAL_BOOTSTRAP_MANIFEST" ]] || die "bootstrap manifest still exists after removal: $EXTERNAL_BOOTSTRAP_MANIFEST"
  fi
  echo "Archived $TICKET_ID to $ARCHIVE_ROOT and removed the live ticket root."
else
  echo "Archived $TICKET_ID to $ARCHIVE_ROOT. Live ticket root retained."
  echo "Re-run with --confirm-delete after reviewing the archive to remove the live workspace."
fi

echo "Application branches and remote refs were not deleted. Handle them through the verified merged-branch cleanup workflow."
