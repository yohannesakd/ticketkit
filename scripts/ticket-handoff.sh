#!/usr/bin/env bash
set -euo pipefail

# Manager-only worker handoff. Starts a standalone, user-visible worker session
# for an already prepared ticket workspace and hands it the generated
# per-launch prompt. It never creates a subagent, never edits product or planning
# records, and never starts application services; it only appends verified
# lifecycle identity after the worker is ready.
#
# With terminal.muxy.enabled, Muxy is driven directly, because its control
# socket can open a tab in the ticket's own project. Every other terminal gets a
# detached session to attach to, which works the same whether the manager runs
# under iTerm, Ghostty, Terminal, a multiplexer, or an editor's terminal pane.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KIT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TICKET_SESSION_SCRIPT="$SCRIPT_DIR/ticket-session"
DRY_RUN=0
PRINT_ONLY=0
BACKGROUND=0
PRE_TRUST=1
harness=""
surface_override=""
model=""
effort=""
permission_mode=""
session_name=""
prompt_file=""
purpose=""
TAKEOVER=0
predecessors_inactive_at=""
target=""

usage() {
  cat <<'USAGE_EOF'
Usage: ticket-handoff.sh [options] <ticket-id-or-root>

Starts a native Claude worker session for a prepared ticket workspace and hands
it the verified per-launch prompt prepared by ticket-session. Codex workers and
T3 threads do not use this script; see ticket-session prepare.

Under Muxy, with terminal.muxy.enabled, the session opens as a tab in the
ticket's own project. Under any other terminal it starts detached, and the
command that attaches to it is printed.

Options:
  --harness claude          Worker harness (default: workspace launch profile). A
                            codex profile stops with the Codex handoff route
  --via native             Explicitly use native Claude when the ticket prefers T3
                           or the manager is running in T3
  --model <name>            Worker model (default: workspace launch profile)
  --effort <level>          Worker effort (default: workspace state, else the config's worker profile)
  --permission-mode <mode>  Claude permission mode (default: workspace state, else
                            the worker's own settings)
  --name <name>             Session display name (default: ticket id)
  --takeover                Create a successor instead of resuming registered work
  --purpose <restored-continuation>
                            Record that this successor continues a restored workspace
  --predecessors-inactive-at <ISO-8601>
                            Evidence time from the manager's live-writer check
  --background              Start detached even under Muxy
  --no-trust                Do not pre-record workspace trust for the ticket root
  --print                   Write the launcher and print the command; start nothing
  --dry-run                 Report the planned actions only
USAGE_EOF
}

die() {
  echo "ticket-handoff: $*" >&2
  exit 1
}

source "$SCRIPT_DIR/lib/ticket-workspace.sh"

note() {
  echo "ticket-handoff: $*"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --harness) harness="${2:-}"; shift 2 ;;
    --via) surface_override="${2:-}"; shift 2 ;;
    --model) model="${2:-}"; shift 2 ;;
    --effort) effort="${2:-}"; shift 2 ;;
    --permission-mode) permission_mode="${2:-}"; shift 2 ;;
    --name) session_name="${2:-}"; shift 2 ;;
    --takeover) TAKEOVER=1; shift ;;
    --purpose) purpose="${2:-}"; shift 2 ;;
    --predecessors-inactive-at) predecessors_inactive_at="${2:-}"; shift 2 ;;
    --background|--bg) BACKGROUND=1; shift ;;
    --no-trust) PRE_TRUST=0; shift ;;
    --print) PRINT_ONLY=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    --*) die "unknown option: $1" ;;
    *) [[ -z "$target" ]] || die "unexpected argument: $1"; target="$1"; shift ;;
  esac
done

[[ -n "$target" ]] || { usage >&2; exit 2; }
command -v jq >/dev/null 2>&1 || die "jq is required"
command -v shasum >/dev/null 2>&1 || die "shasum is required"
[[ -x "$TICKET_SESSION_SCRIPT" ]] || die "missing ticket session helper: $TICKET_SESSION_SCRIPT"
load_workspace_config
CLAUDE_COMMAND="$(config_value '.harness.claude.command')"
CLAUDE_CONFIG_JSON="$(config_value '.harness.claude.config_json')"
CLAUDE_READY_ATTEMPTS="$(config_value '.harness.claude.ready_attempts')"
CLAUDE_READY_INTERVAL="$(config_value '.harness.claude.ready_interval_ms / 1000')"
MUXY_ENABLED="$(config_value '.terminal.muxy.enabled')"

if [[ "$target" == */* || "$target" == /* ]]; then
  ticket_root="$(cd "$target" 2>/dev/null && pwd -P)" || die "ticket root not found: $target"
else
  ticket_root="$COORDINATOR_ROOT/$target"
fi
[[ -d "$ticket_root" ]] || die "ticket root not found: $ticket_root"
ticket_root="$(cd "$ticket_root" && pwd -P)"
require_workspace_ticket "$ticket_root"

workspace_state="$ticket_root/.ticket-workspace.json"
[[ -f "$workspace_state" ]] || die "not a prepared ticket workspace (no .ticket-workspace.json): $ticket_root"

ticket_id="$(jq -r '.ticket_id' "$workspace_state")"
preferred_surface="$(jq -r '.worker.launch_profile.surface // "native"' "$workspace_state")"
current_surface="$("$TICKET_SESSION_SCRIPT" detect-surface "$ticket_root" | jq -r '.surface')" || die "could not detect current thread surface"
[[ -z "$surface_override" || "$surface_override" == "native" ]] || die "this launcher only starts native Claude; use ticket-session prepare --via t3 and the T3 thread tool for T3"
[[ "$preferred_surface" != "t3" && "$current_surface" != "t3" || "$surface_override" == "native" ]] || die "ticket prefers or runs in T3; use ticket-session prepare --via t3 and the T3 thread tool, or pass --via native to choose native Claude explicitly"
[[ -n "$harness" ]] || harness="$(jq -r '.worker.launch_profile.harness // .worker.harness // "codex"' "$workspace_state")"
[[ -n "$model" ]] || model="$(jq -r --arg harness "$harness" --arg default "$(config_value --arg harness "$harness" '.worker.profiles[$harness].model // empty')" '(.worker.launch_profile // .worker // {}) as $profile | if ($profile.harness // "codex") == $harness and ($profile.model // "") != "" then $profile.model else $default end' "$workspace_state")"
[[ -n "$effort" ]] || effort="$(jq -r --arg default "$(config_value --arg harness "$harness" '.worker.profiles[$harness].effort')" '.worker.launch_profile.effort // .worker.effort // $default' "$workspace_state")"
[[ -n "$permission_mode" ]] || permission_mode="$(jq -r '.worker.launch_profile.permission_mode // .worker.permission_mode // empty' "$workspace_state")"
[[ -n "$session_name" ]] || session_name="$ticket_id"
[[ -n "$prompt_file" ]] || prompt_file="$ticket_root/docs/worker-prompt.md"

case "$harness" in
  claude) ;;
  codex)
    die "codex workers are handed off as a standalone Codex task in the workspace root project, not by this script; no session was started"
    ;;
  *) die "unsupported harness: $harness" ;;
esac

[[ -f "$prompt_file" ]] || die "prompt file not found: $prompt_file"
[[ -s "$prompt_file" ]] || die "prompt file is empty: $prompt_file"

validate_ticket_launch "$ticket_root"

# Claude asks the worker to confirm trust the first time a session starts in a
# new directory, which stalls an unattended handoff. The manager prepared this
# workspace from its own checkouts, so record the answer here instead. The
# workspace guidance imports the principle index through the link to the
# bundled skills, which Claude treats as an external import that needs the same
# one-time approval. Other
# sessions write harness.claude.config_json too, so only install the update when
# the file has not changed while it was being built.

ensure_workspace_trust() {
  local config="$CLAUDE_CONFIG_JSON"
  [[ "$PRE_TRUST" == "1" ]] || return 0
  [[ "$PRINT_ONLY" != "1" ]] || return 0
  if [[ ! -f "$config" ]]; then
    note "no $config yet; the worker will answer the trust prompt itself"
    return 0
  fi
  local approve='.projects[$path] = ((.projects[$path] // {}) + {hasTrustDialogAccepted: true, hasClaudeMdExternalIncludesApproved: true, hasClaudeMdExternalIncludesWarningShown: true})'
  if jq -e --arg path "$ticket_root" '.projects[$path] | .hasTrustDialogAccepted == true and .hasClaudeMdExternalIncludesApproved == true' "$config" >/dev/null 2>&1; then
    return 0
  fi
  if [[ "$DRY_RUN" == "1" ]]; then
    note "+ record workspace trust for $ticket_root in $config"
    return 0
  fi

  local lock="$config.ticketkit-handoff.lock" lock_attempt lock_acquired=0
  for lock_attempt in {1..100}; do
    if mkdir "$lock" 2>/dev/null; then
      lock_acquired=1
      break
    fi
    sleep 0.05
  done
  [[ "$lock_acquired" == "1" ]] || die "timed out waiting for the Claude config lock"
  trap 'rmdir "$lock" 2>/dev/null || true' RETURN EXIT

  local backup="$config.ticketkit-handoff-backup"
  [[ -f "$backup" ]] || cp "$config" "$backup"

  local attempt before after tmp
  for attempt in 1 2 3 4 5; do
    before="$(shasum -a 256 "$config" | awk '{print $1}')"
    tmp="$(mktemp "$config.ticketkit.XXXXXX")"
    if ! jq --arg path "$ticket_root" "$approve" "$config" > "$tmp"; then
      rm -f "$tmp"
      note "warning: could not update $config; the worker will answer the trust prompt"
      return 0
    fi
    if ! jq -e 'type == "object" and (.projects | type == "object")' "$tmp" >/dev/null 2>&1; then
      rm -f "$tmp"
      note "warning: refusing to install an unexpected $config shape"
      return 0
    fi
    after="$(shasum -a 256 "$config" | awk '{print $1}')"
    if [[ "$before" == "$after" ]]; then
      chmod "$(stat -f '%Lp' "$config")" "$tmp"
      mv "$tmp" "$config"
      note "recorded workspace trust for the ticket root (backup: $(basename "$backup"))"
      return 0
    fi
    rm -f "$tmp"
    sleep 0.3
  done
  note "warning: $config kept changing under another session; left it unchanged"
}

if [[ "$DRY_RUN" != "1" ]]; then
  "$TICKET_SESSION_SCRIPT" migrate "$ticket_root" --apply >/dev/null
fi

primary_count="$(jq '[.worker.sessions // [] | .[] | select(.role == "primary-worker")] | length' "$workspace_state")"
if [[ "$primary_count" != "0" && "$TAKEOVER" != "1" ]]; then
  frontier="$(jq -r '.worker.sessions[]? | select(.role == "primary-worker") | .key' "$workspace_state" | paste -sd ', ' -)"
  die "registered work already exists (${frontier:-primary session}); resume it, or use --takeover after verifying every predecessor is inactive"
fi
if [[ "$primary_count" != "0" && -z "$predecessors_inactive_at" ]]; then
  die "takeover requires --predecessors-inactive-at from a live-writer check"
fi
if [[ -n "$purpose" && "$purpose" != "restored-continuation" ]]; then
  die "--purpose only accepts restored-continuation"
fi
if [[ "$purpose" == "restored-continuation" && "$primary_count" == "0" ]]; then
  die "restored-continuation requires existing registered primary-worker history"
fi
plan_json=""
launch_id=""
session_id=""
if [[ "$DRY_RUN" != "1" ]]; then
  plan_args=(prepare "$ticket_root" --to claude --via native --model "$model" --effort "$effort" --name "$session_name")
  [[ -n "$permission_mode" ]] && plan_args+=(--permission-mode "$permission_mode")
  [[ -n "$purpose" ]] && plan_args+=(--purpose "$purpose")
  plan_json="$("$TICKET_SESSION_SCRIPT" "${plan_args[@]}")"
  launch_id="$(jq -r '.launch_id' <<< "$plan_json")"
  session_id="$(jq -r '.expected_session_id' <<< "$plan_json")"
  prompt_file="$(jq -r '.prompt_file' <<< "$plan_json")"
fi

ensure_workspace_trust
trap - RETURN EXIT

launcher="$ticket_root/.local/start-worker.sh"

write_launcher() {
  local detached="$1"
  local bg_flag=""
  local session_flag=""
  local command unset_line=""
  # A background Claude session refuses edits outside a linked Git worktree. The
  # ticket root is already the worker's own isolated checkout, so lift that guard.
  [[ "$detached" == "1" ]] && bg_flag=" --bg --settings '{\"worktree\":{\"bgIsolation\":\"none\"}}'"
  [[ "$detached" != "1" ]] && session_flag=" --session-id \"$session_id\""
  command="$(printf '%q' "$CLAUDE_COMMAND")"
  # The config schema limits these to variable names.
  unset_line="$(config_value '.harness.claude.unset_env | if length == 0 then empty else "unset " + join(" ") + " 2>/dev/null || true" end')"

  mkdir -p "$ticket_root/.local"
  cat > "$launcher" <<LAUNCHER_EOF
#!/usr/bin/env bash
set -euo pipefail

# Generated by ticket-handoff.sh. Starts the worker session for $ticket_id.
cd "$ticket_root"

# A manager session can export gateway, account, and session variables that
# route the worker to another provider or account. harness.claude.unset_env
# lists the variables to remove.
$unset_line

exec $command${bg_flag}${session_flag} --name "$session_name" --model "$model" --effort "$effort"${permission_mode:+ --permission-mode \"$permission_mode\"} "\$(cat "$prompt_file")"
LAUNCHER_EOF
  chmod +x "$launcher"
}

# --- Muxy -------------------------------------------------------------------
#
# Muxy has no CLI, but its control socket takes `open-tab|<json>` from any local
# process. A directory-only tab needs no consent; a startup command does, and
# Muxy only asks for consent on behalf of an installed extension, so the
# ticketkit-handoff extension (tools/muxy-handoff) carries that request when it
# is installed.

MUXY_SUPPORT_DIR="$HOME/Library/Application Support/Muxy"
MUXY_EXTENSION_DIR="$HOME/.config/muxy/extensions/ticketkit-handoff"
muxy_tab_only=0
muxy_project_name=""

muxy_available() {
  [[ "$MUXY_ENABLED" == "true" && -n "${MUXY_SOCKET_PATH:-}" && -S "${MUXY_SOCKET_PATH:-}" ]] && command -v nc >/dev/null 2>&1
}

muxy_send() {
  printf '%s\n' "$1" | nc -U "$MUXY_SOCKET_PATH" 2>/dev/null | tr -d '\0' | head -1
}

muxy_worktree_root() {
  local record="$MUXY_SUPPORT_DIR/worktrees/${MUXY_PROJECT_ID:-}.json"
  [[ -n "${MUXY_PROJECT_ID:-}" && -n "${MUXY_WORKTREE_ID:-}" && -f "$record" ]] || return 1
  jq -r --arg id "$MUXY_WORKTREE_ID" \
    '[.. | objects | select(.id? == $id and (.path? | type == "string")) | .path] | .[0] // empty' \
    "$record"
}

# A tab always opens into the active workspace, so a ticket that lives inside a
# registered project belongs under that project, not under whichever one happens
# to be in front. Pick the deepest worktree that contains the ticket root, so a
# ticket lands in the workspace project rather than in a project that contains it.
muxy_resolve_project() {
  local projects="$MUXY_SUPPORT_DIR/projects.json"
  [[ -f "$projects" ]] || return 1

  local best_path="" best_project="" best_worktree="" best_count=0
  local project_id project_path record worktrees count index worktree_id worktree_path
  while IFS='|' read -r project_id project_path; do
    [[ -n "$project_id" ]] || continue
    record="$MUXY_SUPPORT_DIR/worktrees/$project_id.json"
    if [[ -f "$record" ]]; then
      worktrees="$(jq -c '[.[] | select(.path | type == "string") | {id, path}]' "$record" 2>/dev/null || echo '[]')"
    else
      worktrees="[]"
    fi
    if [[ "$worktrees" == "[]" ]]; then
      worktrees="$(jq -cn --arg path "$project_path" '[{id:"",path:$path}]')"
    fi
    count="$(jq 'length' <<< "$worktrees")"
    for ((index = 0; index < count; index++)); do
      worktree_id="$(jq -r ".[$index].id" <<< "$worktrees")"
      worktree_path="$(jq -r ".[$index].path" <<< "$worktrees")"
      [[ -n "$worktree_path" && "$worktree_path" != "null" ]] || continue
      if [[ "$ticket_root" == "$worktree_path" || "$ticket_root" == "$worktree_path"/* ]]; then
        if (( ${#worktree_path} > ${#best_path} )); then
          best_path="$worktree_path"
          best_project="$project_id"
          best_worktree="$worktree_id"
          best_count="$count"
        fi
      fi
    done
  done < <(jq -r '.[] | select(.path | type == "string") | "\(.id)|\(.path)"' "$projects")

  [[ -n "$best_path" ]] || return 1
  printf '%s|%s|%s|%s\n' "$best_project" "$best_worktree" "$best_path" "$best_count"
}

muxy_open_via_extension() {
  local relative="$1"
  [[ -d "$MUXY_EXTENSION_DIR" ]] || return 1

  local bridge="$COORDINATOR_ROOT/tools/muxy-ticketkit-handoff/requests"
  local request="$bridge/request.json"
  local result="$bridge/result.json"
  local request_id="$$-$(date +%s)"
  mkdir -p "$bridge"
  rm -f "$result"
  jq -n \
    --arg id "$request_id" \
    --argjson createdAt "$(( $(date +%s) * 1000 ))" \
    --arg directory "$relative" \
    --arg command "$launcher" \
    '{id:$id,createdAt:$createdAt,directory:$directory,command:$command}' > "$request"

  local waited=0
  while (( waited < 50 )); do
    if [[ -f "$result" ]]; then
      local ok
      ok="$(jq -r --arg id "$request_id" 'if .id == $id then (.ok // false) else "stale" end' "$result" 2>/dev/null || echo false)"
      if [[ "$ok" == "true" ]]; then
        rm -f "$request" "$result"
        return 0
      fi
      if [[ "$ok" != "stale" ]]; then
        note "muxy extension declined: $(jq -r '.error // "unknown error"' "$result" 2>/dev/null)"
      fi
      rm -f "$request" "$result"
      return 1
    fi
    sleep 0.1
    waited=$((waited + 1))
  done
  rm -f "$request"
  note "the muxy extension did not answer; restart Muxy after installing it"
  return 1
}

open_muxy_tab() {
  local worktree relative response target project_id worktree_id worktree_count
  target="$(muxy_resolve_project || true)"
  if [[ -n "$target" ]]; then
    IFS='|' read -r project_id worktree_id worktree worktree_count <<< "$target"
    worktree_count="${worktree_count:-0}"
    # The tab opens into the active workspace, so make the ticket's own project
    # active first. Switching to the project already in front is a no-op.
    muxy_send "switch-project|$project_id" >/dev/null
    if [[ -n "$worktree_id" && "$worktree_count" -gt 1 ]]; then
      muxy_send "switch-worktree|$worktree_id|$project_id" >/dev/null
    fi
    muxy_project_name="$(jq -r --arg id "$project_id" '[.[] | select(.id == $id) | .name] | .[0] // empty' \
      "$MUXY_SUPPORT_DIR/projects.json" 2>/dev/null || true)"
  else
    worktree="$(muxy_worktree_root || true)"
  fi
  [[ -n "$worktree" ]] || return 1
  case "$ticket_root" in
    "$worktree") relative="." ;;
    "$worktree"/*) relative="${ticket_root#"$worktree"/}" ;;
    *)
      note "the ticket root is outside this Muxy worktree ($worktree), which only opens tabs inside it"
      return 1
      ;;
  esac

  muxy_open_via_extension "$relative" && return 0

  # No extension, or it refused: a directory-only tab still needs no consent.
  response="$(muxy_send "open-tab|$(jq -cn --arg directory "$relative" '{kind:"terminal",directory:$directory}')")"
  case "$response" in
    ""|error:*)
      [[ -n "$response" ]] && note "muxy ${response#error:}"
      return 1
      ;;
  esac
  muxy_tab_only=1
  return 0
}

wait_for_claude_ready() {
  local expected_session="${1:-}" expected_agent="${2:-}"
  local attempt agents_json match
  for ((attempt = 1; attempt <= CLAUDE_READY_ATTEMPTS; attempt++)); do
    agents_json="$("$CLAUDE_COMMAND" agents --json --all 2>/dev/null || echo '[]')"
    match="$(jq -c --arg session "$expected_session" --arg agent "$expected_agent" --arg root "$ticket_root" \
      '[.[] | select(.cwd == $root) | select(if $session != "" then .sessionId == $session else ((.id // "") | ascii_downcase) == ($agent | ascii_downcase) end)] | if length == 1 then {session_id:.[0].sessionId,agent_id:(.[0].id // "")} else empty end' \
      <<< "$agents_json")"
    if [[ -n "$match" ]]; then
      printf '%s\n' "$match"
      return 0
    fi
    sleep "$CLAUDE_READY_INTERVAL"
  done
  return 1
}

background_agent_id() {
  local output="$1" ids count
  ids="$(printf '%s\n' "$output" \
    | sed $'s/\033\\[[0-9;]*[[:alpha:]]//g' \
    | awk 'tolower($0) ~ /backgrounded/ { print }' \
    | grep -Eo '[0-9a-fA-F]{8}' \
    | tr '[:upper:]' '[:lower:]' \
    | sort -u || true)"
  count="$(printf '%s\n' "$ids" | awk 'NF { count++ } END { print count + 0 }')"
  [[ "$count" == "1" ]] || return 1
  printf '%s\n' "$ids"
}

stop_failed_background() {
  local agent_id="$1"
  if "$CLAUDE_COMMAND" stop "$agent_id" >/dev/null 2>&1; then
    note "stopped unregistered background worker $agent_id"
  else
    note "warning: could not stop unregistered background worker $agent_id; run: $CLAUDE_COMMAND stop $agent_id"
  fi
}

register_verified_session() {
  local agent_id="$1"
  local args=(register "$ticket_root" --launch-id "$launch_id" --harness claude --session-id "$session_id" --verification-source claude-agents)
  [[ -n "$agent_id" ]] && args+=(--agent-id "$agent_id")
  [[ -n "$predecessors_inactive_at" ]] && args+=(--predecessors-inactive-at "$predecessors_inactive_at")
  "$TICKET_SESSION_SCRIPT" "${args[@]}" >/dev/null
}

# --- start ------------------------------------------------------------------

summary() {
  cat <<SUMMARY_EOF

  ticket:   $ticket_id
  root:     $ticket_root
  prompt:   $prompt_file
  session:  $session_name ($model, effort $effort${permission_mode:+, $permission_mode})
  launch:   ${launch_id:-pending dry run}
  canonical session: ${session_id:-pending dry run}

The canonical full session ID is the durable identity. Any eight-character
Claude agent ID printed for attach is only a presentation handle.
SUMMARY_EOF
}

start_background() {
  local bg_output agent_id ready
  write_launcher 1
  bg_output="$("$launcher" 2>&1)" || { printf '%s\n' "$bg_output" >&2; die "the detached session did not start"; }
  printf '%s\n' "$bg_output"
  agent_id="$(background_agent_id "$bg_output")" || die "Claude started a background session but its exact agent ID could not be read; inspect $CLAUDE_COMMAND agents before starting another worker"
  if ! ready="$(wait_for_claude_ready "" "$agent_id")"; then
    stop_failed_background "$agent_id"
    die "Claude did not report background worker $agent_id ready for $ticket_root; launch attempt $launch_id remains recoverable and unregistered"
  fi
  session_id="$(jq -r '.session_id' <<< "$ready")"
  [[ "$session_id" == "$agent_id"-* ]] || { stop_failed_background "$agent_id"; die "Claude reported an invalid canonical session ID for background worker $agent_id"; }
  if ! register_verified_session "$agent_id"; then
    stop_failed_background "$agent_id"
    die "Claude is ready as $session_id but ticket registration failed; launch attempt $launch_id remains recoverable"
  fi
  echo
  if [[ -n "$agent_id" ]]; then
    note "verified worker $session_id; attach with: $CLAUDE_COMMAND attach $agent_id"
  else
    note "verified worker $session_id; find it with: $CLAUDE_COMMAND agents"
  fi
  summary
}

if [[ "$DRY_RUN" == "1" ]]; then
  if [[ "$BACKGROUND" == "0" ]] && muxy_available; then
    note "+ open a Muxy tab for '$session_name' ($model, effort $effort) in $ticket_root"
  else
    note "+ start a detached session '$session_name' ($model, effort $effort) in $ticket_root"
  fi
  note "+ write $launcher"
  exit 0
fi

if [[ "$PRINT_ONLY" == "1" ]]; then
  write_launcher "$BACKGROUND"
  note "launcher written; nothing was started"
  command -v pbcopy >/dev/null 2>&1 && printf '%s' "$launcher" | pbcopy && note "clipboard: $launcher"
  echo
  echo "  $launcher"
  summary
  exit 0
fi

if [[ "$BACKGROUND" == "0" ]] && muxy_available; then
  write_launcher 0
  if open_muxy_tab; then
    echo
    if [[ "$muxy_tab_only" == "0" ]]; then
      ready="$(wait_for_claude_ready "$session_id" "")" || die "Muxy opened the launch tab, but Claude did not report the preassigned session $session_id ready; launch attempt $launch_id remains unregistered"
      agent_id="$(jq -r '.agent_id' <<< "$ready")"
      register_verified_session "$agent_id" || die "Claude is ready as $session_id but ticket registration failed; recover launch attempt $launch_id before starting another worker"
      note "verified worker session $session_id in a new Muxy tab${muxy_project_name:+ under the $muxy_project_name project}"
    else
      note "opened a Muxy tab in the ticket root${muxy_project_name:+ under the $muxy_project_name project}; tab creation is not worker readiness"
      if [[ -d "$MUXY_EXTENSION_DIR" ]]; then
        note "restart Muxy so the ticketkit-handoff extension can start workers in the tab"
      else
        note "run $KIT_ROOT/tools/muxy-handoff/install.sh to start workers directly in the tab"
      fi
      note "starting a background session and resolving its harness-assigned canonical ID"
      start_background
      exit 0
    fi
    summary
    exit 0
  fi
  note "could not open a Muxy tab; starting a detached session instead"
fi

start_background
