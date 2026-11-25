---
name: principle-guard-the-context-window
description: "Apply when context is filling up: large outputs, long files, repeated reads, fan-out planning. Route bulk to subagents; keep summaries in the main thread, not raw payloads."
disable-model-invocation: true
---

# Manage context

Use this skill when requested or routed by an authorized workflow.

Keep the active context focused on the current decision and its evidence.

Search before reading large files. Delegate bounded slices when permitted, and retain artifact pointers and task identities.

Apply this rule only within the task's scope and current runtime permissions.
