---
name: recall
description: "Reconstruct current project work from authorized sessions, artifacts, and live state."
disable-model-invocation: true
---

# Recall

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Reconstruct the user's current working context from authorized history and live project state.

1. Pin the topic, project, and time range from the request.
2. Use a supplied state summary when it already answers the question.
3. Resolve exact transcripts through the runtime instructions or an available transcript skill.
4. Search only relevant sessions for the authorized project and account.
5. Exclude the active conversation and unrelated test sessions unless the user asks for them.
6. For a large corpus, delegate independent slices when permitted.
7. Each result names the goal, decisions, open work, corrections, and artifact references.
8. For a named subsystem, use [why](../why/SKILL.md) for relevant authorized shared evidence.
9. Verify branch, commit, pull request, and ticket status when the answer depends on them.
10. Separate historical claims from current verified state.

A request to resume one exact session uses the session-pickup playbook.
Return the current state, relevant work threads, repeated problems, and the most useful next action.
Use actual session IDs or file references. Redact private data before public output.
