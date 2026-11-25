#!/usr/bin/env bash
set -euo pipefail

# Restore an archived ticket as a fresh workspace generation. The application
# worktrees are always created from the latest configured base ref; archived ticket
# records are copied back into the new local-only ticket repository afterward.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INIT_SCRIPT="$SCRIPT_DIR/init-ticket-workspace.sh"
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: restore-ticket-workspace.sh [--dry-run] <archive-directory>

Restore an archived ticket into a fresh ticket workspace generation. The new child
worktrees start at the latest configured base ref commit, while the archived
ticket.md and docs are restored into the new local-only ticket repository.
EOF
}

die() {
  echo "restore-ticket-workspace: $*" >&2
  exit 1
}

source "$SCRIPT_DIR/lib/ticket-workspace.sh"
command -v jq >/dev/null 2>&1 || die "jq is required"
load_workspace_config
ARCHIVE_DIR_NAME="$(config_value '.workspace.archive_dir')"
BASE_REF="$(config_value '.workspace.base_ref')"

run() {
  if [[ "$DRY_RUN" == "1" ]]; then
    printf '+ '
    printf '%q ' "$@"
    printf '\n'
  else
    "$@"
  fi
}

if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
  shift
fi

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

ARCHIVE_DIR_INPUT="${1:-}"
[[ -n "$ARCHIVE_DIR_INPUT" ]] || { usage >&2; exit 2; }
[[ -f "$INIT_SCRIPT" ]] || die "missing bootstrap script: $INIT_SCRIPT"
command -v jq >/dev/null 2>&1 || die "jq is required"
command -v git >/dev/null 2>&1 || die "git is required"
command -v rsync >/dev/null 2>&1 || die "rsync is required"

[[ -d "$ARCHIVE_DIR_INPUT" ]] || die "archive directory not found: $ARCHIVE_DIR_INPUT"
ARCHIVE_DIR="$(cd "$ARCHIVE_DIR_INPUT" && pwd -P)"
ARCHIVE_ROOT="$(cd "$COORDINATOR_ROOT/$ARCHIVE_DIR_NAME" && pwd -P)"
case "$ARCHIVE_DIR" in
  "$ARCHIVE_ROOT"/*) ;;
  *) die "archive must be inside $ARCHIVE_ROOT" ;;
esac

ARCHIVE_MANIFEST="$ARCHIVE_DIR/bootstrap-manifest.json"
ARCHIVE_STATE="$ARCHIVE_DIR/.ticket-workspace.json"
[[ -f "$ARCHIVE_MANIFEST" ]] || die "archive is missing bootstrap-manifest.json"
[[ -f "$ARCHIVE_STATE" ]] || die "archive is missing .ticket-workspace.json"
[[ -f "$ARCHIVE_DIR/ticket.md" ]] || die "archive is missing ticket.md"
[[ -d "$ARCHIVE_DIR/docs" ]] || die "archive is missing docs/"
validate_repository_targets "$ARCHIVE_MANIFEST"

jq -e '.ticket_id | type == "string" and length > 0' "$ARCHIVE_MANIFEST" >/dev/null ||
  die "archive bootstrap manifest has no ticket_id"
jq -e '.repos | type == "array" and length > 0' "$ARCHIVE_MANIFEST" >/dev/null ||
  die "archive bootstrap manifest has no repositories"

ticket_id="$(jq -r '.ticket_id' "$ARCHIVE_MANIFEST")"
folder_name="$(jq -r '.folder_name' "$ARCHIVE_MANIFEST")"
[[ "$folder_name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || die "archive folder_name must be a single child directory name"
remote="$(jq -r '.remote // "origin"' "$ARCHIVE_MANIFEST")"
base_ref="$(jq -r '.base_ref' "$ARCHIVE_MANIFEST")"
[[ "$base_ref" == "$BASE_REF" ]] || die "restore requires an archive created from $BASE_REF; found base_ref=$base_ref"
base_branch="${BASE_REF#"$remote/"}"

ticket_root="$COORDINATOR_ROOT/$folder_name"
[[ ! -e "$ticket_root" ]] || die "live ticket root already exists: $ticket_root"
live_bootstrap_manifest="$COORDINATOR_ROOT/${folder_name}-bootstrap.json"
[[ ! -e "$live_bootstrap_manifest" ]] || die "bootstrap manifest already exists: $live_bootstrap_manifest"

restore_stamp="${TICKETKIT_RESTORE_STAMP:-$(date -u '+%Y%m%d%H%M%S')}"
[[ "$restore_stamp" =~ ^[0-9A-Za-z-]+$ ]] || die "invalid TICKETKIT_RESTORE_STAMP"

manifest_tmp="$(mktemp "${TMPDIR:-/tmp}/ticketkit-restore-manifest.XXXXXX.json")"
cleanup() {
  rm -f "$manifest_tmp"
}
trap cleanup EXIT

repo_count="$(jq '.repos | length' "$ARCHIVE_MANIFEST")"
# Init takes ticket facts; the config supplies the current repository settings.
manifest_json="$(jq \
  --arg base_ref "$BASE_REF" \
  --arg source_field "$(config_value '.records.ticket_source.field')" \
  '.repos as $repos
   | with_entries(select(.key as $key | ["ticket_id", "title", "description", "discussion_prompt", "folder_name", "remote", "worker", "workflow", $source_field] | index($key)))
   | .base_ref = $base_ref | .repos = [$repos[] | {name}]' \
  "$ARCHIVE_MANIFEST")"

# Preserve the launch preference and verified session lineage. The harness is a
# default for the next launch, not lifetime ownership of the ticket.
archived_worker="$(jq -c '.worker // empty' "$ARCHIVE_STATE" 2>/dev/null || true)"
if [[ -z "$archived_worker" ]]; then
  archived_worker="$(jq -c '.worker // empty' "$ARCHIVE_MANIFEST" 2>/dev/null || true)"
fi
if [[ -n "$archived_worker" ]]; then
  manifest_json="$(jq --argjson worker "$archived_worker" '.worker = $worker' <<< "$manifest_json")"
fi
archived_lifecycle_id="$(jq -r '.ticket_lifecycle_id // empty' "$ARCHIVE_STATE")"
if [[ -n "$archived_lifecycle_id" ]]; then
  manifest_json="$(jq --arg lifecycle "$archived_lifecycle_id" '.ticket_lifecycle_id = $lifecycle | del(.generation_id)' <<< "$manifest_json")"
fi

branch_rows=()
for ((i = 0; i < repo_count; i++)); do
  repo_name="$(jq -r ".repos[$i].name" "$ARCHIVE_MANIFEST")"
  source="$(config_value --arg repo "$repo_name" '.repos[] | select(.name == $repo) | .source')"
  [[ -n "$source" ]] || die "archived repository is not in the workspace config: $repo_name"
  old_branch="$(jq -r ".repos[$i].branch" "$ARCHIVE_MANIFEST")"
  new_branch="${old_branch}-reopen-${restore_stamp}"

  [[ -d "$source/.git" || -f "$source/.git" ]] || die "source checkout is not a Git worktree: $source"
  if git -C "$source" show-ref --verify --quiet "refs/heads/$new_branch"; then
    die "generated branch already exists locally: $new_branch"
  fi

  manifest_json="$(jq --arg branch "$new_branch" --argjson index "$i" '.repos[$index].branch = $branch' <<< "$manifest_json")"
  branch_rows+=("$repo_name|$old_branch|$new_branch|$source")
done

printf '%s\n' "$manifest_json" | jq '.' > "$manifest_tmp"

echo "Restoring $ticket_id from $ARCHIVE_DIR"
echo "Fresh base: $remote/$base_branch"
for row in "${branch_rows[@]}"; do
  IFS='|' read -r repo_name old_branch new_branch source <<< "$row"
  printf 'Branch %s: %s -> %s\n' "$repo_name" "$old_branch" "$new_branch"
done

if [[ "$DRY_RUN" == "1" ]]; then
  "$INIT_SCRIPT" --dry-run "$manifest_tmp"
else
  "$INIT_SCRIPT" "$manifest_tmp"
fi

if [[ "$DRY_RUN" == "1" ]]; then
  echo "+ restore archived ticket.md and docs into $ticket_root"
  echo "+ write $ticket_root/restore-manifest.json"
  echo "+ commit restored ticket records in $ticket_root"
  echo "Dry run complete. No files, worktrees, or archived records were changed."
  exit 0
fi

new_state="$ticket_root/.ticket-workspace.json"
[[ -f "$new_state" ]] || die "bootstrap did not create workspace state: $new_state"

# Init wrote the Worktrees section for the new branches last in its ticket.md.
generated_worktrees="$(awk '/^## Worktrees$/ { found = 1 } found' "$ticket_root/ticket.md")"
[[ -n "$generated_worktrees" ]] || die "bootstrap did not write the Worktrees section: $ticket_root/ticket.md"

# Restore only the useful ticket records. Application worktrees, secrets, build
# output, runtime state, and the archive bundle stay out of the live workspace.
run cp "$ARCHIVE_DIR/ticket.md" "$ticket_root/ticket.md"
run rsync -a --delete --exclude worker-prompt.md "$ARCHIVE_DIR/docs/" "$ticket_root/docs/"
for guidance in AGENTS.md CLAUDE.md; do
  if [[ -f "$ARCHIVE_DIR/$guidance" ]]; then
    run cp "$ARCHIVE_DIR/$guidance" "$ticket_root/$guidance"
  fi
done
# Archive compares this copy with the resolved manifest that init recorded.
run cp "$ticket_root/bootstrap-manifest.json" "$live_bootstrap_manifest"

# Restored records keep the branch names they were written with: an earlier
# authority or review names the branch it covered. Only links into a moved ticket
# root change. Init already wrote worker-prompt.md for the new generation.
old_root="$(jq -r '.folder // empty' "$ARCHIVE_STATE")"
if [[ -n "$old_root" && "$old_root" != "$ticket_root" ]]; then
  while IFS= read -r -d '' file; do
    OLD_ROOT="$old_root" NEW_ROOT="$ticket_root" perl -0pi -e 's/\Q$ENV{OLD_ROOT}\E/$ENV{NEW_ROOT}/g' "$file"
  done < <(find "$ticket_root" -type f ! -path "$ticket_root/docs/worker-prompt.md" \( -path "$ticket_root/ticket.md" -o -path "$ticket_root/docs/*" -o -path "$ticket_root/AGENTS.md" -o -path "$ticket_root/CLAUDE.md" \) -print0)
fi

perl -0pi -e 's/^- Lifecycle:.*$/- Lifecycle: reopened/m; s/^- Beads (?:prefix|epic):.*\n//mg' "$ticket_root/ticket.md"

# The Worktrees section describes the live worktrees, so it takes the new branches.
GENERATED_WORKTREES="$generated_worktrees" perl -0pi -e '
  my $section = "$ENV{GENERATED_WORKTREES}\n";
  s/^## Worktrees\n.*?(?=^## |\z)/$section\n/ms or $_ .= "\n$section";
  s/\n+\z/\n/;
' "$ticket_root/ticket.md"

restored_at="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
{
  printf '\n## Restored generation\n\n'
  printf -- '- Restored: %s from `%s`.\n' "$restored_at" "$(basename "$ARCHIVE_DIR")"
  for row in "${branch_rows[@]}"; do
    IFS='|' read -r repo_name old_branch new_branch source <<< "$row"
    printf -- '- Branch %s: `%s` → `%s`\n' "$repo_name" "$old_branch" "$new_branch"
  done
  printf -- '- Reopen request: pending. The manager records the user'"'"'s request here before a worker starts.\n\n'
  printf 'Records above this section describe earlier generations. Delivery authority recorded before this restore does not cover the branches above. Record new authority for them.\n'
} >> "$ticket_root/ticket.md"

base_heads_json='[]'
for row in "${branch_rows[@]}"; do
  IFS='|' read -r repo_name old_branch new_branch source <<< "$row"
  repo_base_sha="$(git -C "$source" rev-parse "$remote/$base_branch")"
  base_heads_json="$(jq \
    --arg name "$repo_name" \
    --arg source "$source" \
    --arg sha "$repo_base_sha" \
    '. + [{name:$name,source:$source,sha:$sha}]' \
    <<< "$base_heads_json")"
done

jq -n \
  --arg archive "$ARCHIVE_DIR" \
  --arg restored_at "$restored_at" \
  --arg base_ref "$remote/$base_branch" \
  --arg ticket_lifecycle_id "$(jq -r '.ticket_lifecycle_id // empty' "$new_state")" \
  --arg previous_generation_id "$(jq -r '.generation_id // empty' "$ARCHIVE_STATE")" \
  --arg generation_id "$(jq -r '.generation_id // empty' "$new_state")" \
  --argjson base_heads "$base_heads_json" \
  --argjson branches "$(jq '[.repos[] | {name,branch,target}]' "$new_state")" \
  '{archive:$archive,restored_at:$restored_at,base_ref:$base_ref,ticket_lifecycle_id:$ticket_lifecycle_id,previous_generation_id:$previous_generation_id,generation_id:$generation_id,base_heads:$base_heads,branches:$branches}' \
  > "$ticket_root/restore-manifest.json"

git -C "$ticket_root" add ticket.md docs restore-manifest.json
for guidance in AGENTS.md CLAUDE.md; do
  [[ -f "$ticket_root/$guidance" ]] && git -C "$ticket_root" add "$guidance"
done
git -C "$ticket_root" commit -m "Restore archived ticket records" >/dev/null

echo "Restored workspace: $ticket_root"
echo "Base commits:"
jq -r '.[] | "  \(.name): \(.sha)"' <<< "$base_heads_json"
echo "Archived ticket records restored under $ticket_root/docs"
echo "Record the user's reopen request in the Restored generation section of $ticket_root/ticket.md and commit it before a worker starts."
registered_sessions="$(jq '.worker.sessions // [] | map(select(.role == "primary-worker")) | length' "$new_state")"
restored_harness="$(jq -r '.worker.launch_profile.harness // .worker.harness // "codex"' "$new_state")"
restored_surface="$(jq -r '.worker.launch_profile.surface // "native"' "$new_state")"
if [[ "$registered_sessions" != "0" ]]; then
  echo "Inspect the verified session lineage, then resume a healthy exact worker or prepare a takeover:"
  echo "  $SCRIPT_DIR/ticket-session lineage $ticket_root"
elif [[ "$restored_surface" == "t3" ]]; then
  echo "No verified worker lineage exists. Prepare the preferred T3 worker with:"
  echo "  $SCRIPT_DIR/ticket-session prepare $ticket_root --to $restored_harness --via t3"
elif [[ "$restored_harness" == "claude" ]]; then
  echo "No verified worker lineage exists. Start the preferred Claude worker with:"
  echo "  $SCRIPT_DIR/ticket-handoff.sh $ticket_id"
else
  echo "No verified worker lineage exists. Prepare the preferred Codex worker with:"
  echo "  $SCRIPT_DIR/ticket-session prepare $ticket_root --to codex"
fi
