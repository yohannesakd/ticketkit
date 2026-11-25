---
name: arena
description: "Compare independent attempts at the same task, select a base, combine useful differences, and verify the result."
disable-model-invocation: true
---

# Arena

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Compare independent attempts at the same task. Select a base and incorporate useful differences.

1. State the required artifact, allowed scope, and completion criteria.
2. Define a rubric before reviewing candidates.
3. Use `arena runners`, or the caller's configured design role, through the runtime instructions.
4. Give each candidate the same brief and its own writable directory or worktree.
5. Require at least two distinct candidates for a comparison.
6. If delegation is unavailable, produce separate candidates sequentially and disclose the lack of independent authors.
7. Read every completed candidate before selecting a base.
8. Use `arena cross-judge pool` for an independent comparison when that role is available and permitted.
9. Record the selected base, rejected alternatives, incomplete candidates, and reasons.
10. Incorporate useful differences without duplicating concepts or preserving obsolete paths.
11. Verify the combined artifact against the original completion criteria.

Default to inherited models. A same-model comparison is not a multi-model comparison.
An unavailable explicitly requested model remains a reported gap.
Report the selected artifact, synthesis decisions, validation, and remaining limitations.
