import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

const script = path.resolve("skills/agent-transcript/scripts/agent-transcript");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "agent-transcript-test-"));
}

function writeJsonl(file, rows) {
  fs.writeFileSync(file, `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`);
}

function run(args, options = {}) {
  return execFileSync(process.execPath, [script, ...args], {
    cwd: path.resolve("."),
    encoding: "utf8",
    ...options,
  });
}

test("render redacts common secrets and local identifiers", () => {
  const dir = tempDir();
  const session = path.join(dir, "session.jsonl");
  writeJsonl(session, [
    {
      type: "response_item",
      payload: {
        role: "user",
        content: [
          {
            type: "text",
            text: "Use /Users/ahmed/project, email person@example.com, and header Bearer abcdefghijklmnopqrstuvwxyz123456.",
          },
        ],
      },
    },
    { type: "response_item", payload: { role: "assistant", content: [{ type: "text", text: "Done." }] } },
  ]);

  const output = run(["render", "--session", session]);
  assert.match(output, /\[LOCAL_PATH\]/);
  assert.match(output, /\[REDACTED_EMAIL\]/);
  assert.match(output, /\[REDACTED_AUTH_HEADER\]/);
  assert.doesNotMatch(output, /person@example\.com/);
  assert.doesNotMatch(output, /abcdefghijklmnopqrstuvwxyz123456/);
});

test("render drops raw tool outputs but keeps a compact tool summary", () => {
  const dir = tempDir();
  const session = path.join(dir, "session.jsonl");
  writeJsonl(session, [
    { type: "response_item", payload: { role: "user", content: [{ type: "text", text: "Run tests." }] } },
    { type: "response_item", payload: { type: "function_call", name: "exec_command", arguments: "npm test" } },
    {
      type: "response_item",
      payload: { type: "function_call_output", output: "raw output with sk-abcdefghijklmnopqrstuvwxyz123456" },
    },
  ]);

  const output = run(["render", "--session", session]);
  assert.match(output, /tool summary/);
  assert.match(output, /1 execute/);
  assert.doesNotMatch(output, /raw output/);
  assert.doesNotMatch(output, /sk-abcdefghijklmnopqrstuvwxyz123456/);
});

test("append-body replaces an existing transcript section", () => {
  const dir = tempDir();
  const session = path.join(dir, "session.jsonl");
  const body = path.join(dir, "body.md");
  writeJsonl(session, [
    { type: "response_item", payload: { role: "user", content: [{ type: "text", text: "New scoped work." }] } },
    { type: "response_item", payload: { role: "assistant", content: [{ type: "text", text: "Implemented." }] } },
  ]);
  fs.writeFileSync(
    body,
    "# PR\n\n<!-- agent-transcript:start -->\nold transcript\n<!-- agent-transcript:end -->\n"
  );

  const output = run(["append-body", "--body", body, "--session", session]);
  assert.match(output, /# PR/);
  assert.match(output, /New scoped work/);
  assert.doesNotMatch(output, /old transcript/);
  assert.equal((output.match(/agent-transcript:start/g) || []).length, 1);
});

test("resolve requires an exact canonical session id", () => {
  const dir = tempDir();
  const id = "11111111-1111-4111-8111-111111111111";
  const session = path.join(dir, `${id}.jsonl`);
  writeJsonl(session, [{ type: "user", sessionId: id, message: { role: "user", content: "Work here." } }]);

  const resolved = JSON.parse(run(["resolve", "--ref", `claude:${id}`, "--root", dir]));
  assert.equal(resolved.ref, `claude:${id}`);
  assert.equal(resolved.file, session);
  const [candidate] = JSON.parse(run(["find", "--query", "Work here", "--root", dir, "--since-days", "1"]));
  assert.equal(candidate.ref, `claude:${id}`);
  assert.throws(
    () => run(["resolve", "--ref", "claude:11111111", "--root", dir], { stdio: "pipe" }),
    /full-uuid/,
  );
});

test("T3 takeover reads exact visible dialogue and user answers from its local projection", () => {
  const dir = tempDir();
  const dbPath = path.join(dir, "state.sqlite");
  const id = "33333333-3333-4333-8333-333333333333";
  const other = "44444444-4444-4444-8444-444444444444";
  const database = new DatabaseSync(dbPath);
  database.exec(`
    CREATE TABLE projection_projects (project_id TEXT, workspace_root TEXT, deleted_at TEXT);
    CREATE TABLE projection_threads (thread_id TEXT, project_id TEXT, deleted_at TEXT);
    CREATE TABLE projection_thread_sessions (thread_id TEXT, provider_name TEXT);
    CREATE TABLE projection_thread_messages (thread_id TEXT, role TEXT, text TEXT, created_at TEXT, message_id TEXT, is_streaming INTEGER);
    CREATE TABLE projection_thread_activities (thread_id TEXT, kind TEXT, payload_json TEXT, created_at TEXT, activity_id TEXT);
  `);
  database.prepare("INSERT INTO projection_projects VALUES (?, ?, NULL)").run("project-1", dir);
  for (const thread of [id, other]) {
    database.prepare("INSERT INTO projection_threads VALUES (?, 'project-1', NULL)").run(thread);
    database.prepare("INSERT INTO projection_thread_sessions VALUES (?, 'codex')").run(thread);
  }
  const message = database.prepare("INSERT INTO projection_thread_messages VALUES (?, ?, ?, ?, ?, 0)");
  message.run(id, "user", "Keep the exact request.", "2026-01-01T00:00:00Z", "m1");
  message.run(id, "reasoning", "Private reasoning", "2026-01-01T00:00:01Z", "m2");
  message.run(id, "assistant", "I will inspect it.", "2026-01-01T00:00:02Z", "m3");
  message.run(other, "user", "Other thread secret.", "2026-01-01T00:00:03Z", "m4");
  database.prepare("INSERT INTO projection_thread_activities VALUES (?, 'user-input.resolved', ?, ?, ?)")
    .run(id, JSON.stringify({ answers: { scope: { answers: ["Use the small scope"] } } }), "2026-01-01T00:00:04Z", "a1");
  database.close();

  const resolved = JSON.parse(run(["resolve", "--ref", `t3:${id}`, "--t3-db", dbPath]));
  assert.equal(resolved.project_id, "project-1");
  const extracted = JSON.parse(run(["extract", "--ref", `t3:${id}`, "--t3-db", dbPath, "--format", "json"]));
  assert.equal(extracted.source, "t3-state");
  assert.deepEqual(extracted.turns.map(({ role, text }) => [role, text]), [
    ["user", "Keep the exact request."],
    ["assistant", "I will inspect it."],
    ["user", "scope: Use the small scope"],
  ]);
  assert.doesNotMatch(JSON.stringify(extracted), /Private reasoning|Other thread secret/);
});

test("T3 takeover reads the v2 projection and non-UUID thread IDs from the T3 home database", () => {
  const home = tempDir();
  fs.mkdirSync(path.join(home, "userdata"));
  const dbPath = path.join(home, "userdata", "statev2.sqlite");
  const id = "mcp:launch:4cf4746e67ebe9b47274ba9f14e79060832f24fdeb59a8121e6648a2a52ee34f";
  const other = "thread:delegated-task:command%3Amcp%3A47";
  const database = new DatabaseSync(dbPath);
  database.exec(`
    CREATE TABLE projection_projects (project_id TEXT, workspace_root TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, project_id TEXT, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_provider_threads (thread_id TEXT, driver TEXT, updated_at TEXT);
    CREATE TABLE orchestration_v2_projection_messages (message_id TEXT, thread_id TEXT, role TEXT, streaming INTEGER, created_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (runtime_request_id TEXT, thread_id TEXT, kind TEXT, status TEXT, resolved_at TEXT, payload_json TEXT);
  `);
  database.prepare("INSERT INTO projection_projects VALUES (?, ?, NULL)").run("project-1", home);
  for (const thread of [id, other]) {
    database.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, 'project-1', NULL)").run(thread);
    database.prepare("INSERT INTO orchestration_v2_projection_provider_threads VALUES (?, 'codex', '2026-01-01T00:00:00Z')").run(thread);
  }
  const message = database.prepare("INSERT INTO orchestration_v2_projection_messages VALUES (?, ?, ?, ?, ?, ?)");
  message.run("m1", id, "user", 0, "2026-01-01T00:00:00Z", JSON.stringify({ text: "Keep the exact request." }));
  message.run("m2", id, "assistant", 1, "2026-01-01T00:00:01Z", JSON.stringify({ text: "Half-streamed text" }));
  message.run("m3", id, "assistant", 0, "2026-01-01T00:00:02Z", JSON.stringify({ text: "I will inspect it." }));
  message.run("m4", other, "user", 0, "2026-01-01T00:00:03Z", JSON.stringify({ text: "Other thread secret." }));
  database.prepare("INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?, 'user_input', 'resolved', ?, ?)")
    .run("r1", id, "2026-01-01T00:00:04Z", JSON.stringify({ answers: { 0: "Use the small scope" } }));
  database.close();

  const env = { ...process.env, T3CODE_HOME: home, T3_STATE_DB: "", T3CODE_CLI_PATH: "" };
  const resolved = JSON.parse(run(["resolve", "--ref", `t3:${id}`], { env }));
  assert.equal(resolved.ref, `t3:${id}`);
  assert.equal(resolved.project_id, "project-1");
  assert.equal(resolved.provider, "codex");
  const extracted = JSON.parse(run(["extract", "--ref", `t3:${id}`, "--format", "json"], { env }));
  assert.deepEqual(extracted.turns.map(({ role, text }) => [role, text]), [
    ["user", "Keep the exact request."],
    ["assistant", "I will inspect it."],
    ["user", "0: Use the small scope"],
  ]);
  assert.doesNotMatch(JSON.stringify(extracted), /Half-streamed|Other thread secret/);
  assert.throws(() => run(["resolve", "--ref", "t3:has space"], { env, stdio: "pipe" }), /t3:<thread-id>/);
});

test("takeover extract keeps full visible Claude dialogue and excludes tool and metadata records", () => {
  const dir = tempDir();
  const id = "22222222-2222-4222-8222-222222222222";
  const session = path.join(dir, `${id}.jsonl`);
  const longInstruction = `Keep this exact instruction: ${"x".repeat(7000)}`;
  writeJsonl(session, [
    {
      type: "user",
      uuid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      parentUuid: null,
      sessionId: id,
      promptSource: "sdk",
      message: { role: "user", content: longInstruction },
    },
    {
      type: "assistant",
      uuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      parentUuid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      sessionId: id,
      message: { role: "assistant", content: [{ type: "thinking", thinking: "private" }, { type: "text", text: "Visible conclusion." }] },
    },
    {
      type: "user",
      uuid: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      parentUuid: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      sessionId: id,
      message: { role: "user", content: [{ type: "tool_result", content: "secret tool output" }] },
    },
    {
      type: "user",
      uuid: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      parentUuid: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      sessionId: id,
      isMeta: true,
      message: { role: "user", content: "metadata message" },
    },
  ]);

  const extracted = JSON.parse(run(["extract", "--ref", `claude:${id}`, "--root", dir, "--format", "json"]));
  assert.equal(extracted.complete, true);
  assert.equal(extracted.visible_turns, 2);
  assert.equal(extracted.turns[0].text, longInstruction);
  assert.equal(extracted.turns[1].text, "Visible conclusion.");
  assert.doesNotMatch(JSON.stringify(extracted), /secret tool output|metadata message|private/);
});

test("takeover extract preserves Claude user-question answers but excludes other tool results", () => {
  const dir = tempDir();
  const id = "44444444-4444-4444-8444-444444444444";
  const session = path.join(dir, `${id}.jsonl`);
  writeJsonl(session, [
    {
      type: "user",
      uuid: "10000000-0000-4000-8000-000000000001",
      parentUuid: null,
      sessionId: id,
      message: { role: "user", content: "Choose the ticket scope." },
    },
    {
      type: "assistant",
      uuid: "10000000-0000-4000-8000-000000000002",
      parentUuid: "10000000-0000-4000-8000-000000000001",
      sessionId: id,
      message: {
        role: "assistant",
        content: [{ type: "tool_use", name: "AskUserQuestion", id: "ask-1", input: { questions: [] } }],
      },
    },
    {
      type: "user",
      uuid: "10000000-0000-4000-8000-000000000003",
      parentUuid: "10000000-0000-4000-8000-000000000002",
      sourceToolAssistantUUID: "10000000-0000-4000-8000-000000000002",
      sessionId: id,
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "ask-1", content: "opaque" }] },
      toolUseResult: { answers: { scope: { answers: ["Both, chosen per ticket (Recommended)"], notes: "Keep history." } } },
    },
    {
      type: "assistant",
      uuid: "10000000-0000-4000-8000-000000000004",
      parentUuid: "10000000-0000-4000-8000-000000000003",
      sessionId: id,
      message: { role: "assistant", content: [{ type: "tool_use", name: "Bash", id: "bash-1", input: {} }] },
    },
    {
      type: "user",
      uuid: "10000000-0000-4000-8000-000000000005",
      parentUuid: "10000000-0000-4000-8000-000000000004",
      sourceToolAssistantUUID: "10000000-0000-4000-8000-000000000004",
      sessionId: id,
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "bash-1", content: "secret bash output" }] },
      toolUseResult: { stdout: "secret bash output" },
    },
  ]);

  const extracted = JSON.parse(run(["extract", "--ref", `claude:${id}`, "--root", dir, "--format", "json"]));
  assert.match(extracted.turns[1].text, /Both, chosen per ticket \(Recommended\)/);
  assert.match(extracted.turns[1].text, /Keep history\./);
  assert.doesNotMatch(JSON.stringify(extracted), /secret bash output|opaque/);
});

test("takeover extract reads exact local Codex dialogue without response-item duplicates", () => {
  const dir = tempDir();
  const id = "33333333-3333-4333-8333-333333333333";
  const session = path.join(dir, `rollout-2026-01-01T00-00-00-${id}.jsonl`);
  writeJsonl(session, [
    { type: "event_msg", payload: { type: "user_message", message: "Do the exact task." } },
    { type: "response_item", payload: { role: "user", content: [{ type: "text", text: "Do the exact task." }] } },
    { type: "event_msg", payload: { type: "agent_message", message: "Finished the exact task." } },
    { type: "response_item", payload: { type: "function_call_output", output: "raw output" } },
  ]);

  const extracted = JSON.parse(
    run(["extract", "--ref", `codex:${id}`, "--root", dir, "--local-only", "--format", "json"]),
  );
  assert.deepEqual(
    extracted.turns.map(({ role, text }) => ({ role, text })),
    [
      { role: "user", text: "Do the exact task." },
      { role: "assistant", text: "Finished the exact task." },
    ],
  );
});

test("takeover extract preserves Codex user-input answers but excludes other function output", () => {
  const dir = tempDir();
  const id = "55555555-5555-4555-8555-555555555555";
  const session = path.join(dir, `rollout-2026-01-01T00-00-00-${id}.jsonl`);
  writeJsonl(session, [
    { type: "event_msg", payload: { type: "user_message", message: "Choose automation scope." } },
    {
      type: "response_item",
      payload: { type: "function_call", name: "request_user_input", call_id: "input-1", arguments: "{}" },
    },
    {
      type: "response_item",
      payload: {
        type: "function_call_output",
        call_id: "input-1",
        output: JSON.stringify({ answers: { automation_scope: { answers: ["All interactive primitives (Recommended)"] } } }),
      },
    },
    {
      type: "response_item",
      payload: { type: "function_call", name: "exec_command", call_id: "shell-1", arguments: "{}" },
    },
    {
      type: "response_item",
      payload: { type: "function_call_output", call_id: "shell-1", output: "secret shell output" },
    },
    { type: "event_msg", payload: { type: "agent_message", message: "Scope recorded." } },
  ]);

  const extracted = JSON.parse(run(["extract", "--ref", `codex:${id}`, "--root", dir, "--format", "json"]));
  assert.deepEqual(
    extracted.turns.map(({ role, text }) => ({ role, text })),
    [
      { role: "user", text: "Choose automation scope." },
      { role: "user", text: "automation_scope: All interactive primitives (Recommended)" },
      { role: "assistant", text: "Scope recorded." },
    ],
  );
  assert.doesNotMatch(JSON.stringify(extracted), /secret shell output/);
});
