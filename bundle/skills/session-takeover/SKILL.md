---
name: session-takeover
description: "Continue work from exact prior Codex, Claude, or T3 sessions. Use when the user asks to take over, pick up, replace, or move work between sessions or harnesses."
---

# Session takeover

A workspace owns durable work. A Codex task, Claude session, or T3 thread is one executor in
that workspace's history. Take over the work without treating its original
harness as its owner.

Keep the catch-up read-only until the recovered position is stated. A takeover
does not grant permission to implement, push, merge, stop another session, or
change external state.

## Inputs

Require:

- the existing workspace root;
- one or more exact predecessor refs, each in the form `codex:<full-uuid>`,
  `claude:<full-uuid>`, or `t3:<full-uuid>`; and
- for a managed ticket, a matching immutable registration in
  `.ticket-workspace.json` with role `primary-worker`.

Treat the refs in the launch prompt as the primary frontier. Resolve each one in
`.ticket-workspace.json`, recursively follow every `predecessors[].key`, and
build the complete ancestor graph. Every node must exist exactly once and have
role `primary-worker`; stop on a missing ref, duplicate identity, cycle, or a
review/probe/subagent node. Read a topological order with every parent before
its child, using `launched_at` only to order independent roots. Never substitute
a title, directory match, eight-character Claude attach handle, provisional
Codex `clientThreadId`, or fuzzy search result for an exact ref.

If a registered predecessor is still an active writer, stop and report its exact
ref. Resume it when appropriate, or wait for the manager or user to end or
replace it. Do not interrupt it yourself.

## Read each exact transcript

Use the sibling `agent-transcript` skill as the only session resolver and parser:

```bash
agent_transcript="<this-skill-directory>/../agent-transcript/scripts/agent-transcript"
"$agent_transcript" resolve --ref "codex:<full-uuid>"
"$agent_transcript" extract --ref "codex:<full-uuid>" --view takeover --format ndjson
```

For T3, use the exact registered T3 thread ref with the same commands. Its
local state database supplies visible dialogue, including resolved user-input
answers. Set `T3_STATE_DB` to the server's state database when it uses a custom
base directory. T3 and its Codex or Claude provider have separate identities;
do not substitute the provider's session ID for the registered T3 thread ID.
Compare the resolver's `project_id` and `provider` with the registered T3 ref
before extracting dialogue.

Repeat `extract` for every predecessor, oldest first. It returns only redacted,
visible user and assistant dialogue from the exact session. User answers
captured by Claude `AskUserQuestion` or Codex `request_user_input` count as
visible user dialogue. It excludes all other tool calls and output, plus system
and developer prompts, hidden reasoning, metadata, sidechains, subagents, and
unrelated sessions. Read complete user instructions; do not replace them with a
bounded recent-message digest.

If exact resolution fails, the extract is incomplete, or unsafe/unknown records
remain, stop before changing the workspace and identify the missing ref. A
docs-only recovery is allowed only when the user explicitly waives transcript
recovery, and the evidence gap must appear in the catch-up brief.

Path- or query-based discovery is only for recovering a legacy workspace with
no verified lineage. Present the candidates and require an exact ref to be
adopted before continuing. Never auto-select the most recent or longest session.

## Inspect current authority and state

After the transcripts, inspect the current workspace in this order:

1. Root guidance and the workspace's lifecycle record.
2. Ticket statement and retained decision, discussion, plan, and QA records.
3. Task-tracker and registered review state.
4. Repository branches, commits, staged, unstaged, and untracked changes.
5. Current tests, runtime evidence, and saved evidence.

Reconcile conflicts by kind:

1. Later direct user instructions own scope, authorization, and approval.
2. Retained workspace records own approved product and implementation decisions.
3. Git, source, tests, and runtime evidence own present implementation facts.
4. Assistant statements in a transcript are historical claims until current
   evidence supports them.

Do not use a blanket rule that either transcript or workspace always wins.
Preserve contradictions until the authority for that kind of fact resolves them.

## State the recovered position

Before any application change, give the user a compact catch-up brief with:

- exact predecessor refs read;
- settled decisions and their authority;
- work verified finished versus work only claimed finished;
- in-flight or uncommitted work;
- contradictions or missing evidence;
- the current workflow phase; and
- the next action.

For a managed ticket, append the same concise checkpoint to
`docs/discussion.md`, clearly marked as a session-takeover checkpoint. Do not
store raw transcripts, excerpts, local transcript paths, secrets, or hidden
harness data in workspace records.

Resume the existing phase. Do not restart product discussion, planning, review,
or delivery that the recovered evidence shows is complete. Follow the
workspace's normal approval gates and verification rules from that point.
