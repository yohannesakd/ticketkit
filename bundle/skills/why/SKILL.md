---
name: why
description: "Investigate design rationale through authorized history and services, with explicit findings, inference, and evidence gaps."
disable-model-invocation: true
---

# Why

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Investigate why the named code has its current shape. Keep the investigation read-only.

1. Identify the question, files, symbols, commits, and relevant pull requests.
2. Answer from the record, not from the code.
   Read the commits and PR discussions that introduced the target and each later change, through renames and reversals.
3. When that record is thin, use other sources: issue trackers, documents, chat, incident records, and telemetry.
4. Use only sources authorized for this task, and check account ownership before querying a service. Availability alone does not authorize access.
5. Record unavailable, empty, and excluded sources separately.

Cite what the authors wrote beside each material claim. Mark your own inferences as inferences.
Separate direct findings, supported inference, competing explanations, and unknowns. Say what the record does not answer.
If the investigation precedes a change, name the behavior to preserve, change, avoid, and verify.
