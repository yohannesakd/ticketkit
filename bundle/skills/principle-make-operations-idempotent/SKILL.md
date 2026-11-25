---
name: principle-make-operations-idempotent
description: "Apply when designing commands, lifecycle steps, or processing loops that run amid crashes, restarts, and retries. Converge to the same end state regardless of partial prior runs."
disable-model-invocation: true
---

# Make operations repeatable

Use this skill when requested or routed by an authorized workflow.

For operations that can retry or resume, define how repeated execution reaches the same valid result.
Commands, lifecycle steps, and processing loops run where crashes, restarts, and retries are normal.

Preserve operation identity and partial-failure evidence. Enforce external side effects at the layer that owns authority.

- Derive the next step from observed state, not from the intent of the previous run.
  Read the current state, compare it with the goal, and apply only the difference. A repeat then finds nothing to do.
- Make everything that a run leaves behind recognizable as stale by the next run: a lock, a temporary file, a partial record, or a claimed job.
- When recovery uses a marker, define the evidence that distinguishes stale work from live work after each possible interruption.
  A marker that the next run cannot judge makes every crash a manual cleanup.
- For example, write to a temporary path and rename it into place, or compare artifacts by content, not by creation order.

## Test

1. What occurs if this runs two times in sequence?
2. What occurs if the previous run stopped at each possible point?
3. Does a repeated run reach the same end state?

If an answer depends on the state that a run left behind, add a reconciliation step.

Apply this rule only within the task's scope and current runtime permissions.
