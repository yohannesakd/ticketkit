#!/usr/bin/env bash
set -euo pipefail

# Manager-only bootstrap. The manager/agent prepares the JSON manifest; this
# script creates the ticket folder, its local-only Git repository, worktrees,
# copied local files, docs, and ready-to-run dependencies.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PREPARE_SCRIPT="$SCRIPT_DIR/prepare-ticket-workspace.sh"
TICKET_SESSION_SCRIPT="$SCRIPT_DIR/ticket-session"
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: init-ticket-workspace.sh [--dry-run] <manifest.json>

The manifest is prepared by the manager/agent. This command performs workspace
setup and dependency preparation. It does not start a worker session,
application process, browser, test suite, database, or QA process.
EOF
}

die() {
  echo "init-ticket-workspace: $*" >&2
  exit 1
}

source "$SCRIPT_DIR/lib/ticket-workspace.sh"
source "$SCRIPT_DIR/lib/state-lock.sh"

secret_files_for() {
  config_value --arg repo "$1" '.repos[] | select(.name == $repo) | .secret_files[]'
}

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

MANIFEST="${1:-}"
[[ -n "$MANIFEST" ]] || { usage >&2; exit 2; }
[[ -f "$MANIFEST" ]] || die "manifest not found: $MANIFEST"
command -v jq >/dev/null 2>&1 || die "jq is required"
command -v git >/dev/null 2>&1 || die "git is required"
command -v rsync >/dev/null 2>&1 || die "rsync is required"
command -v uuidgen >/dev/null 2>&1 || die "uuidgen is required"
[[ -f "$PREPARE_SCRIPT" ]] || die "missing dependency preparation script: $PREPARE_SCRIPT"
[[ -x "$TICKET_SESSION_SCRIPT" ]] || die "missing ticket session helper: $TICKET_SESSION_SCRIPT"
command -v node >/dev/null 2>&1 || die "node is required"

# The input manifest holds ticket facts. The config supplies repository
# sources, targets, branches, copies, and limits; the full manifest is recorded.
INPUT_MANIFEST="$MANIFEST"
resolution="$(node "$TICKETKIT_CLI" manifest resolve --with-config "$INPUT_MANIFEST")" || die "could not resolve manifest: $INPUT_MANIFEST"
TICKETKIT_RESOLVED_CONFIG="$(jq '.config' <<< "$resolution")"
set_workspace_root
# Workers read the rendered guidance; a hand edit or a changed setting must not go unnoticed.
node "$TICKETKIT_CLI" render --check >&2 || die "the worker guidance differs from the templates and config; review the files above, then run ticketkit render"
TEMPLATES_DIR="$(config_value '.workspace.templates_dir')"
SOURCE_FIELD="$(config_value '.records.ticket_source.field')"
SOURCE_LABEL="$(config_value '.records.ticket_source.label')"
MANIFEST="$(mktemp "${TMPDIR:-/tmp}/ticketkit-manifest.XXXXXX")"
trap 'rm -f "$MANIFEST"' EXIT
jq '.manifest' <<< "$resolution" > "$MANIFEST"

jq -e '
  (.ticket_id | type == "string" and length > 0)
  and (.title | type == "string" and length > 0)
  and (.folder_name | type == "string" and length > 0)
  and (.base_ref | type == "string" and length > 0)
  and (.repos | type == "array" and length > 0)
  and all(.repos[];
    (.name | type == "string" and length > 0)
    and (.source | type == "string" and length > 0)
    and (.branch | type == "string" and length > 0)
    and ((.copy // []) | type == "array")
  )
' "$MANIFEST" >/dev/null || die "invalid manifest; see templates/ticket-bootstrap.json"
validate_repository_targets "$MANIFEST"
jq -e '
  (if has("workflow") then .workflow else {} end)
  | type == "object"
    and (keys - ["planning", "delivery", "updates"] | length == 0)
    and ((has("planning") | not) or .planning == "user" or .planning == "agent")
    and ((has("delivery") | not) or .delivery == "continuous" or .delivery == "checkpoints")
    and ((has("updates") | not) or .updates == "progress" or .updates == "milestones")
' "$MANIFEST" >/dev/null || die "invalid workflow; use planning=user|agent, delivery=continuous|checkpoints, updates=progress|milestones"

ticket_id="$(jq -r '.ticket_id' "$MANIFEST")"
title="$(jq -r '.title' "$MANIFEST")"
description="$(jq -r '.description // empty' "$MANIFEST")"
source_url="$(jq -r --arg field "$SOURCE_FIELD" '.[$field] // empty' "$MANIFEST")"
discussion_prompt="$(jq -r '.discussion_prompt // "We are working on this ticket. Here are the details. Let\u0027s plan it out."' "$MANIFEST")"
folder_name="$(jq -r '.folder_name' "$MANIFEST")"
planning="$(jq -r '.workflow.planning // "user"' "$MANIFEST")"
delivery="$(jq -r '.workflow.delivery // "continuous"' "$MANIFEST")"
updates="$(jq -r '.workflow.updates // "progress"' "$MANIFEST")"
base_ref="$(jq -r '.base_ref' "$MANIFEST")"
remote="$(jq -r '.remote // "origin"' "$MANIFEST")"
worker_harness="$(jq -r --arg default "$(config_value '.worker.harness')" '.worker.launch_profile.harness // .worker.harness // $default' "$MANIFEST")"
worker_surface="$(jq -r --arg default "$(config_value '.worker.surface')" '.worker.launch_profile.surface // $default' "$MANIFEST")"
worker_model="$(jq -r '.worker.launch_profile.model // .worker.model // empty' "$MANIFEST")"
worker_effort="$(jq -r '.worker.launch_profile.effort // .worker.effort // empty' "$MANIFEST")"
# A profile field that the manifest leaves out comes from the config's worker defaults.
[[ -n "$worker_model" ]] || worker_model="$(config_value --arg harness "$worker_harness" '.worker.profiles[$harness].model // empty')"
[[ -n "$worker_effort" ]] || worker_effort="$(config_value --arg harness "$worker_harness" '.worker.profiles[$harness].effort // empty')"
worker_permission_mode="$(jq -r '.worker.launch_profile.permission_mode // .worker.permission_mode // empty' "$MANIFEST")"
worker_sessions_json="$(jq -c '.worker.sessions // []' "$MANIFEST")"

if [[ "$worker_surface" == "t3" && -z "$worker_model" ]]; then
  die "worker.launch_profile.model must be a T3 model ID when surface is t3"
fi
case "$worker_harness" in
  claude|codex) [[ -n "$worker_model" ]] || die "worker.profiles.$worker_harness.model in the config, or worker.launch_profile.model, must name a model" ;;
  antigravity) [[ "$worker_surface" == "t3" ]] || die "antigravity workers require worker.launch_profile.surface t3" ;;
  *) die "worker.launch_profile.harness must be claude, codex, or antigravity: $worker_harness" ;;
esac
case "$worker_surface" in
  native|t3) ;;
  *) die "worker.launch_profile.surface must be native or t3: $worker_surface" ;;
esac
max_tracked_file_bytes="$(jq -r '.ticket_repo.max_tracked_file_bytes // 10485760' "$MANIFEST")"
max_tracked_total_bytes="$(jq -r '.ticket_repo.max_tracked_total_bytes // 52428800' "$MANIFEST")"
max_archive_bytes="$(jq -r '.ticket_repo.max_archive_bytes // 104857600' "$MANIFEST")"

[[ "$max_tracked_file_bytes" =~ ^[1-9][0-9]*$ ]] || die "ticket_repo.max_tracked_file_bytes must be a positive integer"
[[ "$max_tracked_total_bytes" =~ ^[1-9][0-9]*$ ]] || die "ticket_repo.max_tracked_total_bytes must be a positive integer"
[[ "$max_archive_bytes" =~ ^[1-9][0-9]*$ ]] || die "ticket_repo.max_archive_bytes must be a positive integer"

case "$folder_name" in
  /*|*/*|*..*) die "folder_name must be a single child directory name: $folder_name" ;;
esac

ticket_root="$COORDINATOR_ROOT/$folder_name"
[[ ! -L "$ticket_root" ]] || die "ticket root must not be a symbolic link: $ticket_root"
workspace_state="$ticket_root/.ticket-workspace.json"
bootstrap_state="$ticket_root/.ticket-bootstrap-in-progress.json"

if [[ -e "$ticket_root" && ! -f "$workspace_state" && ! -f "$bootstrap_state" ]]; then
  unexpected_entry="$(find "$ticket_root" -mindepth 1 \
    ! -path "$ticket_root/docs" \
    ! -path "$ticket_root/docs/decisions" \
    ! -path "$ticket_root/docs/evidence" \
    ! -path "$ticket_root/AGENTS.md" \
    ! -path "$ticket_root/CLAUDE.md" \
    -print -quit)"
  [[ -z "$unexpected_entry" ]] || die "target already exists without .ticket-workspace.json: $ticket_root"
fi

echo "Preparing $ticket_id in $ticket_root"

base_branch="$base_ref"
if [[ "$base_branch" == "$remote/"* ]]; then
  base_branch="${base_branch#"$remote/"}"
fi
[[ -n "$base_branch" ]] || die "base_ref must name a remote branch"
git check-ref-format --branch "$base_branch" >/dev/null 2>&1 || die "base_ref is not a valid branch name: $base_ref"
start_point="$remote/$base_branch"
managed_resume=0
resume_state=""
if [[ -f "$workspace_state" ]]; then
  managed_resume=1
  resume_state="$workspace_state"
elif [[ -f "$bootstrap_state" ]]; then
  managed_resume=1
  resume_state="$bootstrap_state"
fi

ticket_lifecycle_id="$(jq -r '.ticket_lifecycle_id // empty' "$MANIFEST")"
generation_id="$(jq -r '.generation_id // empty' "$MANIFEST")"
if [[ -f "$workspace_state" ]]; then
  [[ -n "$ticket_lifecycle_id" ]] || ticket_lifecycle_id="$(jq -r '.ticket_lifecycle_id // empty' "$workspace_state")"
  [[ -n "$generation_id" ]] || generation_id="$(jq -r '.generation_id // empty' "$workspace_state")"
fi
[[ -n "$ticket_lifecycle_id" ]] || ticket_lifecycle_id="$(uuidgen | tr '[:upper:]' '[:lower:]')"
[[ -n "$generation_id" ]] || generation_id="$(uuidgen | tr '[:upper:]' '[:lower:]')"

if [[ -f "$workspace_state" ]]; then
  repos_json="$(jq -c '.repos' "$MANIFEST")"
  jq -e \
    --arg ticket_id "$ticket_id" \
    --arg title "$title" \
    --arg folder "$ticket_root" \
    --arg base_ref "$base_ref" \
    --arg remote "$remote" \
    --argjson repos "$repos_json" \
    '.ticket_id == $ticket_id
      and .title == $title
      and .folder == $folder
      and .base_ref == $base_ref
      and ((.remote // "origin") == $remote)
      and .repos == $repos' \
    "$workspace_state" >/dev/null || die "manifest does not match the managed workspace state: $workspace_state"
elif [[ -f "$bootstrap_state" ]]; then
  cmp -s <(jq -S . "$MANIFEST") <(jq -S . "$bootstrap_state") || \
    die "manifest does not match the interrupted bootstrap state: $bootstrap_state"
fi

for template in discussion.md domain-glossary.md qa-plan.md worker-prompt.md; do
  [[ -f "$TEMPLATES_DIR/$template" ]] || die "missing workspace template: $TEMPLATES_DIR/$template"
done

# Resolve every source and copy path before creating any worktree so a bad
# manifest fails before it leaves a partial workspace behind.
repo_count="$(jq '.repos | length' "$MANIFEST")"
for ((i = 0; i < repo_count; i++)); do
  repo_name="$(jq -r ".repos[$i].name" "$MANIFEST")"
  source="$(jq -r ".repos[$i].source" "$MANIFEST")"
  branch="$(jq -r ".repos[$i].branch" "$MANIFEST")"
  target_name="$(jq -r ".repos[$i].target // .repos[$i].name" "$MANIFEST")"
  [[ -d "$source/.git" || -f "$source/.git" ]] || die "source checkout is not a Git worktree: $source"
  git check-ref-format --branch "$branch" >/dev/null || die "invalid worktree branch: $branch"
  if [[ -e "$ticket_root/$target_name" || -L "$ticket_root/$target_name" ]]; then
    verify_ticket_worktree "$source" "$ticket_root/$target_name" "$branch"
  fi
  if [[ "$managed_resume" != "1" ]] && git -C "$source" show-ref --verify --quiet "refs/heads/$branch"; then
    die "local branch already exists outside this managed ticket: $branch"
  fi
  while IFS= read -r secret; do
    git -C "$source" check-ignore -q "$secret" || die "$repo_name source checkout must ignore $secret before it can be copied: $source"
  done < <(secret_files_for "$repo_name")
  copy_count="$(jq ".repos[$i].copy // [] | length" "$MANIFEST")"
  for ((j = 0; j < copy_count; j++)); do
    relative="$(jq -r ".repos[$i].copy[$j]" "$MANIFEST")"
    [[ "$relative" != /* && "$relative" != *..* ]] || die "copy path escapes source checkout: $relative"
    [[ -e "$source/$relative" ]] || die "copy source does not exist: $source/$relative"
  done
  run git -C "$source" fetch --no-tags "$remote" "+refs/heads/$base_branch:refs/remotes/$remote/$base_branch"
  if [[ "$DRY_RUN" != "1" ]]; then
    git -C "$source" rev-parse --verify "$start_point^{commit}" >/dev/null || die "fetched base is not a commit: $start_point"
  fi
done

run mkdir -p "$ticket_root/docs/decisions" "$ticket_root/docs/evidence"

if [[ "$DRY_RUN" == "1" && -z "$resume_state" ]]; then
  echo "+ record recoverable bootstrap state in $bootstrap_state"
elif [[ "$DRY_RUN" != "1" && -z "$resume_state" ]]; then
  jq '.' "$MANIFEST" > "$bootstrap_state"
  resume_state="$bootstrap_state"
fi

worktree_rows=()
worktree_targets=()

for ((i = 0; i < repo_count; i++)); do
  repo_name="$(jq -r ".repos[$i].name" "$MANIFEST")"
  source="$(jq -r ".repos[$i].source" "$MANIFEST")"
  branch="$(jq -r ".repos[$i].branch" "$MANIFEST")"
  target_name="$(jq -r ".repos[$i].target // .repos[$i].name" "$MANIFEST")"
  target="$ticket_root/$target_name"

  if [[ -e "$target" ]]; then
    [[ -e "$target/.git" ]] || die "target exists but is not a Git worktree: $target"
  else
    if git -C "$source" show-ref --verify --quiet "refs/heads/$branch"; then
      die "recorded worktree target is missing but its local branch exists; refusing to adopt it automatically: $branch"
    fi
    run git -C "$source" worktree add -b "$branch" "$target" "$start_point"
    if [[ "$DRY_RUN" != "1" ]]; then
      target_commit="$(git -C "$target" rev-parse HEAD)"
      base_commit="$(git -C "$source" rev-parse "$start_point^{commit}")"
      [[ "$target_commit" == "$base_commit" ]] || die "new worktree did not start at latest $start_point: $target"
    fi
  fi

  if [[ "$DRY_RUN" != "1" ]]; then
    while IFS= read -r secret; do
      git -C "$target" check-ignore -q "$secret" || die "$repo_name worktree must ignore $secret before it can be copied: $target"
    done < <(secret_files_for "$repo_name")
  fi

  copy_count="$(jq ".repos[$i].copy // [] | length" "$MANIFEST")"
  for ((j = 0; j < copy_count; j++)); do
    relative="$(jq -r ".repos[$i].copy[$j]" "$MANIFEST")"
    source_file="$source/$relative"
    target_file="$target/$relative"
    if [[ "$managed_resume" == "1" && -e "$target_file" ]]; then
      continue
    fi
    run mkdir -p "$(dirname "$target_file")"
    run rsync -a "$source_file" "$target_file"
  done

  worktree_rows+=("$(printf -- '- %s: `%s` (`%s`)' "$repo_name" "$target" "$branch")")
  worktree_targets+=("$target_name")
done

ticket_gitignore="$ticket_root/.gitignore"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "+ reconcile ticket-root ignore rules in $ticket_gitignore"
else
  touch "$ticket_gitignore"

  ensure_ignore_rule() {
    local rule="$1"
    grep -Fqx -- "$rule" "$ticket_gitignore" || printf '%s\n' "$rule" >> "$ticket_gitignore"
  }

  ensure_ignore_rule '# Ticket-local runtime files'
  ensure_ignore_rule '/.local/'
  ensure_ignore_rule '/.DS_Store'
  ensure_ignore_rule '*.log'
  ensure_ignore_rule '*.tmp'
  ensure_ignore_rule '# Links to the workspace skills'
  ensure_ignore_rule '/.agents/skills'
  ensure_ignore_rule '/.claude/skills'
  ensure_ignore_rule '# Child application repositories are tracked separately'

  # Manifest worktrees are always separate repositories. Also protect direct
  # child repositories that predate the manifest or were added by hand.
  for target_name in "${worktree_targets[@]}"; do
    ensure_ignore_rule "/$target_name/"
  done
  for candidate in "$ticket_root"/*; do
    [[ -e "$candidate/.git" ]] || continue
    candidate_name="${candidate#"$ticket_root/"}"
    ensure_ignore_rule "/$candidate_name/"
  done
fi

# Claude and Codex look for skills only up to the ticket root's Git repository,
# so the ticket root links its own skill folders to the workspace skills.
for skill_link in .agents/skills .claude/skills; do
  if [[ -e "$ticket_root/$skill_link" && ! -L "$ticket_root/$skill_link" ]]; then
    die "not a link, so ticketkit will not replace it: $ticket_root/$skill_link"
  fi
  run mkdir -p "$ticket_root/$(dirname "$skill_link")"
  run ln -sfn "$COORDINATOR_ROOT/.agents/skills" "$ticket_root/$skill_link"
done

if [[ ! -f "$ticket_root/ticket.md" ]]; then
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "+ create $ticket_root/ticket.md"
  else
    {
      printf '# %s\n\n' "$title"
      printf -- '- Ticket: `%s`\n' "$ticket_id"
      printf -- '- %s: %s\n' "$SOURCE_LABEL" "${source_url:-not provided}"
      printf -- '- Folder: `%s`\n' "$ticket_root"
      printf -- '- Base ref: `%s`\n' "$base_ref"
      printf -- '- Ticket repository: local-only Git repository with no remote\n'
      printf -- '- Docs: `%s/docs`\n\n' "$ticket_root"
      printf '## Workflow\n\n'
      printf -- '- Planning: `%s`\n- Delivery: `%s`\n- Updates: `%s`\n\n' "$planning" "$delivery" "$updates"
      printf 'These are the current involvement settings. Follow the shared worker guidance for their meaning. Record user-requested changes here; bootstrap inputs and launch prompts are historical. Current progress belongs in `docs/discussion.md`; verified worker sessions belong in `.ticket-workspace.json`.\n\n'
      printf '## Description\n\n%s\n\n' "${description:-Pending discussion prompt.}"
      printf '## Worktrees\n\n'
      printf '%s\n' "${worktree_rows[@]}"
    } > "$ticket_root/ticket.md"
  fi
fi

for template in discussion.md domain-glossary.md qa-plan.md; do
  destination="$ticket_root/docs/$template"
  if [[ ! -f "$destination" ]]; then
    run cp "$TEMPLATES_DIR/$template" "$destination"
  fi
done

if [[ "$DRY_RUN" != "1" && ! -f "$workspace_state" ]]; then
  jq -n \
    --arg ticket_id "$ticket_id" \
    --arg title "$title" \
    --arg folder "$ticket_root" \
    --arg ticket_lifecycle_id "$ticket_lifecycle_id" \
    --arg generation_id "$generation_id" \
    --arg base_ref "$base_ref" \
    --arg remote "$remote" \
    --arg worker_harness "$worker_harness" \
    --arg worker_surface "$worker_surface" \
    --arg worker_model "$worker_model" \
    --arg worker_effort "$worker_effort" \
    --arg worker_permission_mode "$worker_permission_mode" \
    --argjson worker_sessions "$worker_sessions_json" \
    --argjson max_tracked_file_bytes "$max_tracked_file_bytes" \
    --argjson max_tracked_total_bytes "$max_tracked_total_bytes" \
    --argjson max_archive_bytes "$max_archive_bytes" \
    --argjson repos "$(jq '.repos' "$MANIFEST")" \
    '{schema_version:2,ticket_id:$ticket_id,ticket_lifecycle_id:$ticket_lifecycle_id,generation_id:$generation_id,title:$title,folder:$folder,base_ref:$base_ref,remote:$remote,ticket_repo:{local_only:true,max_tracked_file_bytes:$max_tracked_file_bytes,max_tracked_total_bytes:$max_tracked_total_bytes,max_archive_bytes:$max_archive_bytes},worker:{launch_profile:({harness:$worker_harness,surface:$worker_surface,model:$worker_model,effort:$worker_effort} + (if $worker_permission_mode == "" then {} else {permission_mode:$worker_permission_mode} end)),sessions:$worker_sessions},repos:$repos}' \
    > "$workspace_state"

  rm -f "$bootstrap_state"
fi

write_launch_profile_locked() {
  # Upgrade managed roots created before ticket-root Git repositories existed.
  local workspace_state_tmp
  workspace_state_tmp="$(mktemp "$ticket_root/.ticket-workspace.json.tmp.XXXXXX")"
  jq \
    --argjson max_tracked_file_bytes "$max_tracked_file_bytes" \
    --argjson max_tracked_total_bytes "$max_tracked_total_bytes" \
    --argjson max_archive_bytes "$max_archive_bytes" \
    --arg worker_harness "$worker_harness" \
    --arg worker_surface "$worker_surface" \
    --arg worker_model "$worker_model" \
    --arg worker_effort "$worker_effort" \
    --arg worker_permission_mode "$worker_permission_mode" \
    '.ticket_repo = {
      local_only: true,
      max_tracked_file_bytes: $max_tracked_file_bytes,
      max_tracked_total_bytes: $max_tracked_total_bytes,
      max_archive_bytes: $max_archive_bytes
    }
    | .worker.launch_profile = ({harness: $worker_harness, surface: $worker_surface, model: $worker_model, effort: $worker_effort}
      + (if $worker_permission_mode == "" then {} else {permission_mode: $worker_permission_mode} end))
    | .worker.sessions = (.worker.sessions // [])' \
    "$workspace_state" > "$workspace_state_tmp"
  if cmp -s "$workspace_state" "$workspace_state_tmp"; then
    rm "$workspace_state_tmp"
  else
    mv "$workspace_state_tmp" "$workspace_state"
  fi
}

if [[ "$DRY_RUN" != "1" ]]; then
  "$TICKET_SESSION_SCRIPT" migrate "$ticket_root" --apply >/dev/null

  # Keep the input with the ticket so archiving does not depend on its original location.
  if [[ ! -f "$ticket_root/bootstrap-manifest.json" ]]; then
    jq '.' "$MANIFEST" > "$ticket_root/bootstrap-manifest.json"
  fi

  with_state_lock "$ticket_root" write_launch_profile_locked
fi

scope_skill="$(config_value '.guidance.fields.scope_skill')"
if [[ "$worker_harness" == "claude" ]]; then
  grill_invocation="/$scope_skill"
elif [[ "$worker_harness" == "antigravity" ]]; then
  grill_invocation="the $scope_skill skill (read its file directly if no skill tool is exposed)"
else
  grill_invocation="\$$scope_skill"
fi
grill_skill="$COORDINATOR_ROOT/.agents/skills/$scope_skill/SKILL.md"

worker_prompt="$ticket_root/docs/worker-prompt.md"
# The guidance render uses the same value: guidance.fields.scripts, else this folder.
scripts_path="$(config_value '.guidance.fields.scripts // empty')"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "+ regenerate $worker_prompt"
else
  mkdir -p "$ticket_root/.local"
  worker_prompt_tmp="$(mktemp "$ticket_root/.local/worker-prompt.XXXXXX")"
  jq -n \
    --arg discussion_prompt "$discussion_prompt" --arg title "$title" --arg description "$description" \
    --arg ticket_id "$ticket_id" --arg source_label "$SOURCE_LABEL" --arg source_url "${source_url:-not provided}" \
    --arg ticket_root "$ticket_root" --arg worktrees "$(printf '%s\n' "${worktree_rows[@]}")" \
    --arg grill_invocation "$grill_invocation" --arg grill_skill "$grill_skill" --arg cli "$(config_value '.guidance.fields.cli')" --arg scripts "${scripts_path:-$SCRIPT_DIR}" '$ARGS.named' \
    | node "$TICKETKIT_CLI" render --template "$TEMPLATES_DIR/worker-prompt.md" --fields /dev/stdin > "$worker_prompt_tmp"
  mv "$worker_prompt_tmp" "$worker_prompt"
fi

ticket_hook="$ticket_root/.githooks/pre-commit"
if [[ ! -f "$ticket_hook" ]]; then
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "+ create $ticket_hook"
  else
    mkdir -p "$(dirname "$ticket_hook")"
    {
      printf '#!/usr/bin/env bash\n'
      printf 'set -euo pipefail\n\n'
      printf 'max_file="$(git config --get ticket.maxTrackedFileBytes || printf %s 10485760)"\n'
      printf 'max_total="$(git config --get ticket.maxTrackedTotalBytes || printf %s 52428800)"\n'
      printf 'total=0\n'
      printf 'failed=0\n\n'
      printf 'while IFS= read -r -d "" path; do\n'
      printf '  size="$(git cat-file -s ":$path")"\n'
      printf '  total=$((total + size))\n'
      printf '  if (( size > max_file )); then\n'
      printf '    printf "ticket repo: staged file exceeds %%s bytes: %%s (%%s bytes)\\n" "$max_file" "$path" "$size" >&2\n'
      printf '    failed=1\n'
      printf '  fi\n'
      printf 'done < <(git ls-files -z)\n\n'
      printf 'if (( total > max_total )); then\n'
      printf '  printf "ticket repo: tracked content exceeds %%s bytes (%%s bytes)\\n" "$max_total" "$total" >&2\n'
      printf '  failed=1\n'
      printf 'fi\n\n'
      printf 'exit "$failed"\n'
    } > "$ticket_hook"
    chmod +x "$ticket_hook"
  fi
fi

if [[ "$DRY_RUN" == "1" ]]; then
  if [[ ! -d "$ticket_root/.git" ]]; then
    echo "+ initialize local-only Git repository in $ticket_root"
    echo "+ commit initial ticket workspace"
  fi
  echo "+ prepare repository dependencies and verify launch prerequisites"
else
  if [[ ! -d "$ticket_root/.git" ]]; then
    git init -b main "$ticket_root" >/dev/null
    git -C "$ticket_root" add -A
    git -C "$ticket_root" commit -m "Initialize $ticket_id ticket workspace" >/dev/null
  fi

  git -C "$ticket_root" config core.hooksPath .githooks
  git -C "$ticket_root" config ticket.maxTrackedFileBytes "$max_tracked_file_bytes"
  git -C "$ticket_root" config ticket.maxTrackedTotalBytes "$max_tracked_total_bytes"

  if [[ -n "$(git -C "$ticket_root" remote)" ]]; then
    die "ticket root repository must remain local-only and have no remotes: $ticket_root"
  fi
  TICKETKIT_RESOLVED_CONFIG="$TICKETKIT_RESOLVED_CONFIG" "$PREPARE_SCRIPT" "$ticket_root"
fi

if [[ "$DRY_RUN" == "1" ]]; then
  echo "Dry run complete. No files or worktrees were changed."
else
  echo "Workspace ready: $ticket_root"
  echo "Ticket repository initialized and committed locally with no remote."
  echo "Next step: the manager creates the worker thread using $worker_prompt."
  echo "No thread, application process, browser, tests, database, or QA checks were started by this script."
fi
