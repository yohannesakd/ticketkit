#!/usr/bin/env python3
"""Read-only identity checks for T3 Code ticket threads."""

import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import sys
import time


def database_path() -> Path:
    configured = os.environ.get("T3_STATE_DB")
    if configured:
        return Path(configured).expanduser()
    home = os.environ.get("T3CODE_HOME")
    cli = os.environ.get("T3CODE_CLI_PATH")
    if home:
        base = Path(home).expanduser()
    elif cli:
        # T3 writes its CLI wrapper to <T3CODE_HOME>/bin/t3 and exports only the CLI path to provider sessions.
        base = Path(cli).parents[1]
    else:
        base = Path.home() / ".t3"
    return base / "userdata" / "statev2.sqlite"


def connect() -> sqlite3.Connection:
    database = database_path()
    if not database.is_file():
        raise ValueError(f"T3 state database not found: {database}; set T3_STATE_DB to the T3 server's statev2.sqlite")
    connection = sqlite3.connect(f"{database.resolve().as_uri()}?mode=ro", uri=True, timeout=2)
    connection.row_factory = sqlite3.Row
    return connection


def provider_name(value: str) -> str:
    return "claude" if value == "claudeAgent" else value


def find_current(ticket_root: Path) -> dict:
    candidates = [
        ("codex", os.environ.get("CODEX_THREAD_ID") or os.environ.get("CODEX_SESSION_ID")),
        ("claude", os.environ.get("CLAUDE_CODE_SESSION_ID") or os.environ.get("CLAUDE_SESSION_ID")),
    ]
    candidates = [(provider, session) for provider, session in candidates if session]
    if not candidates or not database_path().is_file():
        return {"surface": "unknown", "reason": "no provider session identity or T3 state database"}
    with closing(connect()) as connection:
        load = v2_sessions if has_table(connection, "orchestration_v2_projection_threads") else legacy_sessions
        matches = []
        for provider, session in candidates:
            rows = load(connection, session)
            matches.extend(
                {"surface": "t3", "thread_id": row["thread_id"], "project_id": row["project_id"],
                 "workspace_root": row["workspace_root"], "provider": provider_name(row["provider_name"]),
                 "model": json.loads(row["model_selection_json"] or "{}").get("model")}
                for row in rows if provider_name(row["provider_name"]) == provider
            )
        if len(matches) > 1:
            raise ValueError("provider session maps to multiple T3 threads")
        if not matches:
            return {"surface": "native", "reason": "provider session has no T3 thread mapping"}
        match = matches[0]
        root = Path(match["workspace_root"]).resolve()
        match["compatible"] = root == ticket_root or root in ticket_root.parents
        return match


def has_table(connection: sqlite3.Connection, name: str) -> bool:
    return connection.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (name,)).fetchone() is not None


def legacy_sessions(connection: sqlite3.Connection, session: str):
    return connection.execute(
        """SELECT r.thread_id, p.project_id, p.workspace_root, r.provider_name, t.model_selection_json
           FROM provider_session_runtime AS r
           JOIN projection_threads AS t ON t.thread_id = r.thread_id
           JOIN projection_projects AS p ON p.project_id = t.project_id
           WHERE json_extract(r.resume_cursor_json, '$.threadId') = ?
             AND r.status != 'stopped' AND t.deleted_at IS NULL AND p.deleted_at IS NULL""",
        (session,),
    ).fetchall()


def v2_sessions(connection: sqlite3.Connection, session: str):
    """Map a native Codex thread or Claude session to its T3 thread through the V2 projections."""
    return connection.execute(
        """SELECT DISTINCT t.thread_id, p.project_id, p.workspace_root, pr.driver AS provider_name,
                  json_extract(t.payload_json, '$.modelSelection') AS model_selection_json
           FROM orchestration_v2_projection_provider_threads AS pr
           JOIN orchestration_v2_projection_threads AS t ON t.thread_id = pr.thread_id
           JOIN projection_projects AS p ON p.project_id = t.project_id
           WHERE json_extract(pr.payload_json, '$.nativeThreadRef.nativeId') = ?
             AND pr.status != 'stopped' AND t.deleted_at IS NULL AND p.deleted_at IS NULL""",
        (session,),
    ).fetchall()


def legacy_thread(connection: sqlite3.Connection, thread_id: str):
    rows = connection.execute(
        """SELECT t.thread_id, t.project_id, t.worktree_path, t.latest_turn_id, t.model_selection_json,
                  p.workspace_root, s.provider_name, s.status
           FROM projection_threads AS t
           JOIN projection_projects AS p ON p.project_id = t.project_id
           LEFT JOIN projection_thread_sessions AS s ON s.thread_id = t.thread_id
           WHERE t.thread_id = ? AND t.deleted_at IS NULL AND p.deleted_at IS NULL""",
        (thread_id,),
    ).fetchall()
    first_message = connection.execute(
        """SELECT text FROM projection_thread_messages
           WHERE thread_id = ? AND role = 'user'
           ORDER BY created_at, message_id LIMIT 1""", (thread_id,)
    ).fetchone()
    return rows, first_message


def v2_thread(connection: sqlite3.Connection, thread_id: str):
    """Read the same fields from the T3 orchestration V2 projections."""
    rows = connection.execute(
        """SELECT t.thread_id, t.project_id,
                  json_extract(t.payload_json, '$.worktreePath') AS worktree_path,
                  (SELECT pt.provider_turn_id FROM orchestration_v2_projection_provider_turns AS pt
                   WHERE pt.thread_id = t.thread_id ORDER BY pt.ordinal DESC LIMIT 1) AS latest_turn_id,
                  json_extract(t.payload_json, '$.modelSelection') AS model_selection_json,
                  p.workspace_root,
                  (SELECT pr.driver FROM orchestration_v2_projection_provider_threads AS pr
                   WHERE pr.thread_id = t.thread_id ORDER BY pr.updated_at DESC LIMIT 1) AS provider_name,
                  (SELECT pr.status FROM orchestration_v2_projection_provider_threads AS pr
                   WHERE pr.thread_id = t.thread_id ORDER BY pr.updated_at DESC LIMIT 1) AS status
           FROM orchestration_v2_projection_threads AS t
           JOIN projection_projects AS p ON p.project_id = t.project_id
           WHERE t.thread_id = ? AND t.deleted_at IS NULL AND p.deleted_at IS NULL""",
        (thread_id,),
    ).fetchall()
    message = connection.execute(
        """SELECT json_extract(payload_json, '$.text') AS text FROM orchestration_v2_projection_messages
           WHERE thread_id = ? AND role = 'user'
           ORDER BY created_at, message_id LIMIT 1""", (thread_id,)
    ).fetchone()
    return rows, message


def verify(thread_id: str, project_id: str, provider: str, model: str, ticket_root: Path, launch_id: str,
           prompt_file=None) -> dict:
    expected_prompt = prompt_file.read_text().strip() if prompt_file else None
    with closing(connect()) as connection:
        load = v2_thread if has_table(connection, "orchestration_v2_projection_threads") else legacy_thread
        deadline = time.monotonic() + 30
        while True:
            rows, first_message = load(connection, thread_id)
            if len(rows) != 1:
                raise ValueError("T3 thread does not exist exactly once in the selected environment")
            row = rows[0]
            root = Path(row["workspace_root"]).resolve()
            if row["project_id"] != project_id:
                raise ValueError("T3 thread belongs to a different project")
            expected_root = Path(__file__).resolve().parent.parent
            if root != expected_root or ticket_root.parent != expected_root:
                raise ValueError("T3 worker thread must use the acelab-worktrees project")
            if row["worktree_path"]:
                raise ValueError("T3 created another worktree; ticket workers must use the prepared workspace")
            if row["provider_name"] and provider_name(row["provider_name"]) != provider:
                raise ValueError("T3 thread started with a different provider")
            selection = json.loads(row["model_selection_json"] or "{}")
            if provider == "claude" and selection.get("instanceId") != "claude_work":
                raise ValueError("Acelab Claude workers must use the claude_work provider instance")
            if selection.get("model") != model:
                raise ValueError("T3 thread started with a different model")
            if first_message and f"Launch ID: `{launch_id}`" not in first_message["text"]:
                raise ValueError("T3 thread first prompt does not match the prepared launch")
            if first_message and expected_prompt is not None and first_message["text"].strip() != expected_prompt:
                raise ValueError("T3 thread first prompt differs from the prepared launch prompt")
            if first_message and row["latest_turn_id"] and row["provider_name"] == ("claudeAgent" if provider == "claude" else provider):
                return {"thread_id": thread_id, "project_id": project_id, "provider": provider,
                        "workspace_root": str(root), "status": row["status"]}
            if time.monotonic() >= deadline:
                raise ValueError("T3 thread was created but its first provider turn did not become ready")
            time.sleep(0.25)


def main() -> None:
    parser = argparse.ArgumentParser()
    subcommands = parser.add_subparsers(dest="command", required=True)
    detect = subcommands.add_parser("detect")
    detect.add_argument("--ticket-root", type=Path, required=True)
    check = subcommands.add_parser("verify")
    check.add_argument("--thread-id", required=True)
    check.add_argument("--project-id", required=True)
    check.add_argument("--provider", choices=("codex", "claude", "antigravity"), required=True)
    check.add_argument("--model", required=True)
    check.add_argument("--ticket-root", type=Path, required=True)
    check.add_argument("--launch-id", required=True)
    check.add_argument("--prompt-file", type=Path)
    args = parser.parse_args()
    result = find_current(args.ticket_root.resolve()) if args.command == "detect" else verify(
        args.thread_id, args.project_id, args.provider, args.model, args.ticket_root.resolve(), args.launch_id,
        args.prompt_file
    )
    print(json.dumps(result))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, sqlite3.Error) as error:
        print(f"t3-thread-state: {error}", file=sys.stderr)
        sys.exit(1)
