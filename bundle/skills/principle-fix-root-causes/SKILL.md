---
name: principle-fix-root-causes
description: "Apply when debugging. Trace each symptom to the first incorrect operation and fix its cause. A guard is appropriate when it handles a legitimate state."
disable-model-invocation: true
---

# Fix root causes

Use this skill when requested or routed by an authorized workflow.

Reproduce the reported failure and trace its cause before implementing a fix.
The symptom is where an incorrect state became visible. The root cause is the first place where the system did an incorrect operation or did not handle a state that it must handle.
A symptom fix hides the evidence, and the fault can appear again in a different place.

- Ask "why" at each step until the answer is an incorrect decision in the code, not a result of an earlier one.
- When the trace stops, add instrumentation. Read the actual error and the actual state. Do not guess.
- Decide whether the state that caused the symptom is legitimate.
  If the system can be in that state, handle it where the code failed.
  If the state must never exist, find what produced it. A check at the failure site hides the bug.
- Guards, retries, ignored errors, clamped values, and discarded state are the usual ways to hide a bug.
- When a failure occurs only after a restart, examine persisted state first: configuration files, caches, lock files, and serialized state.
- Search for the same fault in other places. Fix the instances inside the requested scope and report the others.
- If a workaround needs a long comment to justify it, fix the code.
- If the deciding fact was hard to find, propose a low-cost signal that shows it at first look.

Verify the original failure path after the fix.

Apply this rule only within the task's scope and current runtime permissions.
