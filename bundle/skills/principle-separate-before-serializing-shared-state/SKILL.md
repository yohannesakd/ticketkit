---
name: principle-separate-before-serializing-shared-state
description: "Apply when concurrent actors might write to the same file, branch, key, or state object. Eliminate the sharing first; serialize structurally only when one shared writer is a real invariant."
disable-model-invocation: true
---

# Separate concurrent writes

Use this skill when requested or routed by an authorized workflow.

Give concurrent writers separate files, worktrees, keys, or state ownership before coordinating their work.
Serialize only the shared effect that remains necessary. Inspect partial changes and cleanup before replacing a failed writer.

Concurrent writes to shared state cause races that are intermittent and hard to reproduce.
Instructions and conventions are not concurrency control.

1. Identify shared mutable state: files that two actors read and write, branches that two actors push, APIs that one actor defines and a second consumes.
2. Ask whether the actors need one canonical object or publish independent facts.
   For independent facts, give each actor its own file, key, branch, or state directory. Merge at the read or report boundary.
   Two workers that each write a field into one `state.json` still share mutation. `indexer-state.json` and `metrics-state.json` do not.
3. Only when one shared write target is a real invariant, serialize access in structure: a lockfile, sequential phases, one writer, or an atomic compare-and-swap.

Treat "we need a lock" as a reason to check the design, not as the default answer.

Apply this rule only within the task's scope and current runtime permissions.
