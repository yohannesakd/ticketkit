#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKTREE_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
TICKET_SESSION="$WORKTREE_ROOT/scripts/ticket-session"
TICKET_HANDOFF="$WORKTREE_ROOT/scripts/ticket-handoff.sh"
TEST_ROOT="$(cd "$(mktemp -d /tmp/ticketkit-session-test.XXXXXX)" && pwd -P)"
trap 'rm -rf "$TEST_ROOT"' EXIT
# A host T3 session must not leak into surface detection; T3 cases set these explicitly.
unset CODEX_THREAD_ID CODEX_SESSION_ID CLAUDE_CODE_SESSION_ID CLAUDE_SESSION_ID TICKETKIT_RESOLVED_CONFIG

# The workspace config names the claude-wrapper command. Each mock folder holds
# the mock under the selected name and a failing decoy under the other name.
MOCK_BIN="$TEST_ROOT/bin"
DEFAULT_BIN="$TEST_ROOT/default-bin"
mkdir -p "$MOCK_BIN" "$DEFAULT_BIN"

cat > "$TEST_ROOT/decoy" <<'MOCK_DECOY'
#!/usr/bin/env bash
echo "the handoff ran $(basename "$0"), which the config does not select" >&2
exit 1
MOCK_DECOY
cat > "$TEST_ROOT/mock-claude" <<'MOCK_CLAUDE'
#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  agents)
    if [[ -f "$MOCK_CLAUDE_AGENTS" ]]; then
      cat "$MOCK_CLAUDE_AGENTS"
    else
      printf '[]\n'
    fi
    ;;
  stop)
    printf '%s\n' "${2:-}" >> "$MOCK_CLAUDE_STOP_LOG"
    ;;
  *)
    printf '%s\n' "$@" > "$MOCK_CLAUDE_ARGS"
    if [[ " $* " != *" --bg "* ]]; then
      echo "mock expected --bg" >&2
      exit 2
    fi
    if [[ "${MOCK_CLAUDE_MODE:-ready}" == "ready" ]]; then
      jq -n --arg id "$MOCK_AGENT_ID" --arg session "$MOCK_SESSION_ID" --arg cwd "$PWD" \
        '[{id:$id,sessionId:$session,cwd:$cwd,state:"working",name:"TEST-1",kind:"background",startedAt:1}]' \
        > "$MOCK_CLAUDE_AGENTS"
    fi
    printf 'backgrounded · %s · TEST-1\n' "$MOCK_AGENT_ID"
    ;;
esac
MOCK_CLAUDE
chmod +x "$TEST_ROOT/decoy" "$TEST_ROOT/mock-claude"
ln -s "$TEST_ROOT/mock-claude" "$MOCK_BIN/claude-wrapper"
ln -s "$TEST_ROOT/decoy" "$MOCK_BIN/claude"
ln -s "$TEST_ROOT/mock-claude" "$DEFAULT_BIN/claude"
ln -s "$TEST_ROOT/decoy" "$DEFAULT_BIN/claude-wrapper"

# write_config FILE JSON: a workspace config at FILE, merged with JSON.
write_config() {
  jq -n --arg root "$TEST_ROOT" --argjson extra "$2" '{
    workspace: {root: $root},
    repos: [{name: "backend", source: ($root + "/source")}],
    harness: {
      claude: {command: "claude-wrapper", config_json: ($root + "/claude.json")},
      t3: {state_db: ($root + "/t3-state.sqlite"), provider_instance: "work_instance"}
    }
  } * $extra' > "$1"
}
write_config "$TEST_ROOT/ticketkit.json" '{}'
export TICKETKIT_CONFIG="$TEST_ROOT/ticketkit.json"

new_fixture() {
  local name="$1"
  local root="${2:-$TEST_ROOT/$name}"
  mkdir -p "$root/docs"
  cat > "$root/.ticket-workspace.json" <<'STATE_JSON'
{
  "schema_version": 2,
  "ticket_id": "TEST-1",
  "title": "Session handoff test",
  "ticket_lifecycle_id": "11111111-1111-4111-8111-111111111111",
  "generation_id": "22222222-2222-4222-8222-222222222222",
  "worker": {
    "launch_profile": {"harness":"claude","model":"opus","effort":"max"},
    "sessions": []
  }
}
STATE_JSON
  printf '# Worker prompt\n\nWait for registration.\n' > "$root/docs/worker-prompt.md"
  printf '%s\n' "$root"
}

export PATH="$MOCK_BIN:$PATH"
export MOCK_AGENT_ID="a1b2c3d4"
export MOCK_SESSION_ID="a1b2c3d4-1111-4111-8111-111111111111"
export MOCK_CLAUDE_AGENTS="$TEST_ROOT/agents.json"
export MOCK_CLAUDE_ARGS="$TEST_ROOT/claude-args.txt"
export MOCK_CLAUDE_STOP_LOG="$TEST_ROOT/stopped.txt"

preferred_t3_root="$(new_fixture preferred-t3)"
jq '.worker.launch_profile.surface = "t3"' "$preferred_t3_root/.ticket-workspace.json" \
  > "$TEST_ROOT/preferred-t3-state.json"
mv "$TEST_ROOT/preferred-t3-state.json" "$preferred_t3_root/.ticket-workspace.json"
if "$TICKET_HANDOFF" --harness claude --dry-run "$preferred_t3_root" \
  > "$TEST_ROOT/preferred-t3-provider-only.txt" 2>&1; then
  echo "Claude provider selection silently changed the preferred T3 surface" >&2
  exit 1
fi
# Options may follow the ticket, as the manager skill writes them.
"$TICKET_HANDOFF" "$preferred_t3_root" --harness claude --via native --dry-run \
  > "$TEST_ROOT/preferred-t3-explicit-native.txt"
if "$TICKET_HANDOFF" "$preferred_t3_root" extra --dry-run > /dev/null 2>&1; then
  echo "handoff accepted a second ticket argument" >&2
  exit 1
fi

ready_root="$(new_fixture ready)"
MOCK_CLAUDE_MODE=ready "$TICKET_HANDOFF" \
  --harness claude --background --no-trust "$ready_root" > "$TEST_ROOT/ready-output.txt"

jq -e --arg session "$MOCK_SESSION_ID" '
  .worker.sessions == [(.worker.sessions[0])]
  and .worker.sessions[0].ref.session_id == $session
  and .worker.sessions[0].verification.source == "claude-agents"
  and .worker.sessions[0].verification.identity_mode == "background-discovered"
' "$ready_root/.ticket-workspace.json" >/dev/null
if rg -x -- '--session-id' "$MOCK_CLAUDE_ARGS" >/dev/null; then
  echo "background launcher passed --session-id" >&2
  exit 1
fi
# The worker must be able to write its records in the ticket root.
rg -x -F -A1 -- '--settings' "$MOCK_CLAUDE_ARGS" | rg -x -F '{"worktree":{"bgIsolation":"none"}}' >/dev/null
expected_session="$(jq -r '.expected_session_id' "$ready_root"/.local/session-launches/*/attempt.json)"
[[ "$expected_session" != "$MOCK_SESSION_ID" ]]

interactive_root="$(new_fixture interactive)"
interactive_plan="$("$TICKET_SESSION" prepare "$interactive_root" --to claude)"
interactive_launch="$(jq -r '.launch_id' <<< "$interactive_plan")"
interactive_session="$(jq -r '.expected_session_id' <<< "$interactive_plan")"
jq -n --arg session "$interactive_session" --arg cwd "$(cd "$interactive_root" && pwd -P)" \
  '[{id:null,sessionId:$session,cwd:$cwd,state:null,name:"TEST-1",kind:"interactive",startedAt:1}]' \
  > "$MOCK_CLAUDE_AGENTS"
"$TICKET_SESSION" register "$interactive_root" \
  --launch-id "$interactive_launch" --harness claude --session-id "$interactive_session" \
  --verification-source claude-agents >/dev/null
jq -e '.worker.sessions[0].verification.identity_mode == "preassigned"' \
  "$interactive_root/.ticket-workspace.json" >/dev/null

# A plain claude configuration: the default command, and its own trust file.
default_root="$(new_fixture default-command)"
jq 'del(.harness.claude.command)' "$TEST_ROOT/ticketkit.json" > "$TEST_ROOT/default-config.json"
printf '{"projects":{}}\n' > "$TEST_ROOT/claude.json"
PATH="$DEFAULT_BIN:$PATH" TICKETKIT_CONFIG="$TEST_ROOT/default-config.json" MOCK_CLAUDE_MODE=ready \
  "$TICKET_HANDOFF" --harness claude --background "$default_root" > "$TEST_ROOT/default-output.txt"
jq -e --arg session "$MOCK_SESSION_ID" '.worker.sessions[0].ref.session_id == $session' \
  "$default_root/.ticket-workspace.json" >/dev/null
rg -x 'exec claude --bg .*' "$default_root/.local/start-worker.sh" >/dev/null
jq -e --arg root "$default_root" '.projects[$root].hasTrustDialogAccepted == true' "$TEST_ROOT/claude.json" >/dev/null
rg 'attach with: claude attach a1b2c3d4' "$TEST_ROOT/default-output.txt" >/dev/null
rg -x 'unset ANTHROPIC_BASE_URL .* CLAUDE_CODE_MESSAGING_TOKEN 2>/dev/null \|\| true' "$ready_root/.local/start-worker.sh" >/dev/null
rg -x 'exec claude-wrapper --bg .*' "$ready_root/.local/start-worker.sh" >/dev/null

# A ticket folder outside the workspace root is refused before any change.
outside_root="$(new_fixture outside "$TEST_ROOT/nested/outside")"
if "$TICKET_SESSION" prepare "$outside_root" --to claude > "$TEST_ROOT/outside-output.txt" 2>&1; then
  echo "ticket-session accepted a ticket outside the workspace root" >&2
  exit 1
fi
rg 'ticket root is not in the workspace root' "$TEST_ROOT/outside-output.txt" >/dev/null
[[ ! -d "$outside_root/.local" ]]

timeout_root="$(new_fixture timeout)"
rm -f "$MOCK_CLAUDE_AGENTS" "$MOCK_CLAUDE_STOP_LOG"
write_config "$TEST_ROOT/timeout.json" '{"harness":{"claude":{"ready_attempts":1,"ready_interval_ms":10}}}'
if MOCK_CLAUDE_MODE=timeout TICKETKIT_CONFIG="$TEST_ROOT/timeout.json" \
  "$TICKET_HANDOFF" --harness claude --background --no-trust "$timeout_root" \
  > "$TEST_ROOT/timeout-output.txt" 2>&1; then
  echo "timed-out background launch unexpectedly succeeded" >&2
  exit 1
fi
rg -x "$MOCK_AGENT_ID" "$MOCK_CLAUDE_STOP_LOG" >/dev/null
jq -e '.worker.sessions == []' "$timeout_root/.ticket-workspace.json" >/dev/null

lock_root="$(new_fixture lock)"
mkdir -p "$lock_root/.local"
printf '999999\n' > "$lock_root/.local/ticket-session.lock"
"$TICKET_SESSION" migrate "$lock_root" --apply >/dev/null
[[ ! -e "$lock_root/.local/ticket-session.lock" ]]

legacy_lock_root="$(new_fixture legacy-lock)"
mkdir -p "$legacy_lock_root/.local/ticket-session.lock"
touch -t 202001010000 "$legacy_lock_root/.local/ticket-session.lock"
"$TICKET_SESSION" migrate "$legacy_lock_root" --apply >/dev/null
[[ ! -e "$legacy_lock_root/.local/ticket-session.lock" ]]

guidance_root="$(new_fixture guidance)"
printf '# Ticket guidance\n' > "$guidance_root/AGENTS.md"
if "$TICKET_SESSION" prepare "$guidance_root" --to codex > "$TEST_ROOT/guidance-output.txt" 2>&1; then
  echo "Codex preparation accepted incomplete ticket guidance" >&2
  exit 1
fi
rg 'both AGENTS.md and CLAUDE.md are required' "$TEST_ROOT/guidance-output.txt" >/dev/null
[[ ! -d "$guidance_root/.local" ]]
cp "$guidance_root/AGENTS.md" "$guidance_root/CLAUDE.md"
"$TICKET_SESSION" prepare "$guidance_root" --to codex >/dev/null

legacy_root="$(new_fixture legacy)"
jq '.worker.sessions = [{harness:"claude",session_id:"a1b2c3d4"}]' "$legacy_root/.ticket-workspace.json" > "$TEST_ROOT/legacy-state.json"
cp "$TEST_ROOT/legacy-state.json" "$legacy_root/.ticket-workspace.json"
if "$TICKET_SESSION" prepare "$legacy_root" --to codex > "$TEST_ROOT/legacy-output.txt" 2>&1; then
  echo "Codex preparation accepted unresolved legacy lineage" >&2
  exit 1
fi
rg 'legacy session records need exact recovery' "$TEST_ROOT/legacy-output.txt" >/dev/null
"$TICKET_SESSION" lineage "$legacy_root" >/dev/null
cmp "$TEST_ROOT/legacy-state.json" "$legacy_root/.ticket-workspace.json"
[[ ! -d "$legacy_root/.local" ]]

t3_root="$(new_fixture t3)"
T3_STATE_DB="$TEST_ROOT/t3-state.sqlite"
t3_thread="33333333-3333-4333-8333-333333333333"
t3_project="t3-manager-project"
t3_provider_thread="44444444-4444-4444-8444-444444444444"
python3 - "$T3_STATE_DB" "$t3_thread" "$t3_project" "$t3_root" "$t3_provider_thread" <<'PY'
import json
from pathlib import Path
import sqlite3
import sys

database, thread, project, root, provider_thread = sys.argv[1:]
with sqlite3.connect(database) as connection:
    connection.executescript("""
        CREATE TABLE projection_projects (project_id TEXT, workspace_root TEXT, deleted_at TEXT);
        CREATE TABLE projection_threads (thread_id TEXT, project_id TEXT, worktree_path TEXT, latest_turn_id TEXT, model_selection_json TEXT, deleted_at TEXT);
        CREATE TABLE projection_thread_sessions (thread_id TEXT, provider_name TEXT, status TEXT);
        CREATE TABLE projection_thread_messages (thread_id TEXT, role TEXT, text TEXT, created_at TEXT, message_id TEXT);
        CREATE TABLE provider_session_runtime (thread_id TEXT, provider_name TEXT, status TEXT, resume_cursor_json TEXT);
    """)
    connection.execute("INSERT INTO projection_projects VALUES (?, ?, NULL)", (project, str(Path(root).parent)))
    connection.execute("INSERT INTO projection_threads VALUES (?, ?, NULL, 'turn-1', ?, NULL)",
                       (thread, project, json.dumps({'instanceId': 'codex', 'model': 'gpt-6-luna'})))
    connection.execute("INSERT INTO projection_thread_sessions VALUES (?, 'codex', 'ready')", (thread,))
    connection.execute("INSERT INTO provider_session_runtime VALUES (?, 'codex', 'running', ?)",
                       (thread, json.dumps({'threadId': provider_thread})))
PY

t3_plan="$("$TICKET_SESSION" prepare "$t3_root" --to codex --via t3 --model gpt-6-luna)"
t3_launch="$(jq -r '.launch_id' <<< "$t3_plan")"
python3 - "$T3_STATE_DB" "$t3_thread" "$(jq -r '.prompt_file' <<< "$t3_plan")" <<'PY'
from pathlib import Path
import sqlite3
import sys

database, thread, prompt = sys.argv[1:]
with sqlite3.connect(database) as connection:
    connection.execute("INSERT INTO projection_thread_messages VALUES (?, 'user', ?, '2026-01-01T00:00:00Z', 'message-1')",
                       (thread, Path(prompt).read_text()))
PY
jq -e '.target.surface == "t3" and .target.harness == "codex" and (.expected_session_id | not)' <<< "$t3_plan" >/dev/null
if "$TICKET_SESSION" register "$t3_root" --launch-id "$t3_launch" --harness t3 \
  --provider claude --session-id "$t3_thread" --project-id "$t3_project" \
  --verification-source t3-thread-create-result > "$TEST_ROOT/t3-wrong-provider.txt" 2>&1; then
  echo "T3 registration accepted the wrong provider" >&2
  exit 1
fi
python3 - "$T3_STATE_DB" "$t3_thread" <<'PY'
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_thread_messages SET text = 'unrelated prompt' WHERE thread_id = ?", (sys.argv[2],))
PY
if "$TICKET_SESSION" register "$t3_root" --launch-id "$t3_launch" --harness t3 \
  --provider codex --session-id "$t3_thread" --project-id "$t3_project" \
  --verification-source t3-thread-create-result > "$TEST_ROOT/t3-wrong-prompt.txt" 2>&1; then
  echo "T3 registration accepted an unrelated thread" >&2
  exit 1
fi
python3 - "$T3_STATE_DB" "$t3_thread" "$(jq -r '.prompt_file' <<< "$t3_plan")" <<'PY'
from pathlib import Path
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_thread_messages SET text = ? WHERE thread_id = ?",
                       (Path(sys.argv[3]).read_text() + "\nEdited by hand.", sys.argv[2]))
PY
if "$TICKET_SESSION" register "$t3_root" --launch-id "$t3_launch" --harness t3 \
  --provider codex --session-id "$t3_thread" --project-id "$t3_project" \
  --verification-source t3-thread-create-result > "$TEST_ROOT/t3-edited-prompt.txt" 2>&1; then
  echo "T3 registration accepted a hand-edited prompt that kept the launch ID" >&2
  exit 1
fi
python3 - "$T3_STATE_DB" "$t3_thread" "$(jq -r '.prompt_file' <<< "$t3_plan")" <<'PY'
from pathlib import Path
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_thread_messages SET text = ? WHERE thread_id = ?",
                       (Path(sys.argv[3]).read_text(), sys.argv[2]))
PY
python3 - "$T3_STATE_DB" "$t3_thread" <<'PY'
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_threads SET model_selection_json = '{\"instanceId\":\"codex\",\"model\":\"wrong-model\"}' WHERE thread_id = ?", (sys.argv[2],))
PY
if "$TICKET_SESSION" register "$t3_root" --launch-id "$t3_launch" --harness t3 \
  --provider codex --session-id "$t3_thread" --project-id "$t3_project" \
  --verification-source t3-thread-create-result > "$TEST_ROOT/t3-wrong-model.txt" 2>&1; then
  echo "T3 registration accepted the wrong model" >&2
  exit 1
fi
python3 - "$T3_STATE_DB" "$t3_thread" <<'PY'
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_threads SET model_selection_json = '{\"instanceId\":\"codex\",\"model\":\"gpt-6-luna\"}' WHERE thread_id = ?", (sys.argv[2],))
PY
python3 - "$T3_STATE_DB" "$t3_project" "$TEST_ROOT" <<'PY'
from pathlib import Path
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_projects SET workspace_root = ? WHERE project_id = ?",
                       (str(Path(sys.argv[3]).parent), sys.argv[2]))
PY
if "$TICKET_SESSION" register "$t3_root" --launch-id "$t3_launch" --harness t3 \
  --provider codex --session-id "$t3_thread" --project-id "$t3_project" \
  --verification-source t3-thread-create-result > "$TEST_ROOT/t3-parent-project.txt" 2>&1; then
  echo "T3 registration accepted the parent project of the workspace root" >&2
  exit 1
fi
python3 - "$T3_STATE_DB" "$t3_project" "$TEST_ROOT" <<'PY'
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_projects SET workspace_root = ? WHERE project_id = ?",
                       (sys.argv[3], sys.argv[2]))
PY
"$TICKET_SESSION" register "$t3_root" --launch-id "$t3_launch" --harness t3 \
  --provider codex --session-id "$t3_thread" --project-id "$t3_project" \
  --verification-source t3-thread-create-result >/dev/null
jq -e --arg id "$t3_thread" '
  .worker.sessions[0].key == ("t3:" + $id)
  and .worker.sessions[0].ref.provider == "codex"
  and .worker.sessions[0].ref.project_id == "t3-manager-project"
' "$t3_root/.ticket-workspace.json" >/dev/null
CODEX_THREAD_ID="$t3_provider_thread" "$TICKET_SESSION" detect-surface "$t3_root" \
  | jq -e --arg id "$t3_thread" '.surface == "t3" and .thread_id == $id and .model == "gpt-6-luna" and .compatible == true' >/dev/null
python3 - "$T3_STATE_DB" "$t3_project" "$t3_root" "$t3_launch" "$WORKTREE_ROOT/scripts/t3-thread-state.py" "$TEST_ROOT" <<'PY'
import json
import sqlite3
import subprocess
import sys

database, project, root, launch, helper, workspace = sys.argv[1:]
thread = '55555555-5555-4555-8555-555555555555'
with sqlite3.connect(database) as connection:
    connection.execute("INSERT INTO projection_threads VALUES (?, ?, NULL, 'turn-1', '{}', NULL)", (thread, project))
    connection.execute("INSERT INTO projection_thread_sessions VALUES (?, 'claudeAgent', 'ready')", (thread,))
    connection.execute("INSERT INTO projection_thread_messages VALUES (?, 'user', ?, '2026-01-01T00:00:00Z', 'claude-message')",
                       (thread, f'Launch ID: `{launch}`'))
command = [sys.executable, helper, '--state-db', database, 'verify', '--thread-id', thread, '--project-id', project,
           '--provider', 'claude', '--model', 'claude-opus-5-5', '--ticket-root', root, '--launch-id', launch,
           '--workspace-root', workspace]
for instance in (None, 'other_instance', 'claudeAgent', 'work_instance'):
    selection = {'model': 'claude-opus-5-5'}
    if instance is not None:
        selection['instanceId'] = instance
    with sqlite3.connect(database) as connection:
        connection.execute('UPDATE projection_threads SET model_selection_json = ? WHERE thread_id = ?',
                           (json.dumps(selection), thread))
    # Without a configured instance, any instance is accepted.
    assert subprocess.run(command, capture_output=True, text=True).returncode == 0, instance
    result = subprocess.run(command + ['--provider-instance', 'work_instance'], capture_output=True, text=True)
    if instance == 'work_instance':
        assert result.returncode == 0, result.stderr
    else:
        assert result.returncode != 0 and 'must use the work_instance' in result.stderr, (instance, result)
PY
auto_root="$(new_fixture t3-auto)"
CODEX_THREAD_ID="$t3_provider_thread" "$TICKET_SESSION" prepare "$auto_root" --to codex \
  | jq -e '.target.surface == "t3" and .target.model == "gpt-6-luna"' >/dev/null
if CODEX_THREAD_ID="$t3_provider_thread" "$TICKET_HANDOFF" --dry-run "$auto_root" \
  > "$TEST_ROOT/t3-native-handoff.txt" 2>&1; then
  echo "Claude handoff ignored the current T3 surface" >&2
  exit 1
fi
if CODEX_THREAD_ID="$t3_provider_thread" "$TICKET_HANDOFF" --harness claude --dry-run "$auto_root" \
  > "$TEST_ROOT/t3-provider-only-handoff.txt" 2>&1; then
  echo "Claude provider selection silently changed the T3 surface" >&2
  exit 1
fi
CODEX_THREAD_ID="$t3_provider_thread" "$TICKET_HANDOFF" --harness claude --via native --dry-run "$auto_root" \
  > "$TEST_ROOT/t3-explicit-native-handoff.txt"
python3 - "$T3_STATE_DB" "$t3_project" <<'PY'
import sqlite3
import sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute("UPDATE projection_projects SET workspace_root = '/tmp/unrelated-project' WHERE project_id = ?", (sys.argv[2],))
PY
CODEX_THREAD_ID="$t3_provider_thread" "$TICKET_SESSION" detect-surface "$t3_root" \
  | jq -e '.surface == "t3" and .compatible == false' >/dev/null

echo "ticket session handoff tests passed"
