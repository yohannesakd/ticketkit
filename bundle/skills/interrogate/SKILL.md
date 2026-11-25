---
name: interrogate
description: "Review a named change from independent perspectives and return a verdict without automatically applying fixes."
disable-model-invocation: true
---

# Interrogate

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Review the named change from independent perspectives. The deliverable is a verdict, not an automatic patch.

1. Identify the exact diff, base revision, user intent, and relevant callers.
2. Use [the reviewer prompt](references/reviewer-prompt.md), [rubric](references/rubric.md), and [quality reference](references/code-quality-review.md).
3. Select reviewers through the `interrogate reviewers` role and runtime instructions.
4. Give every reviewer the same intent and evidence, with read-only scope.
5. Use distinct models when the user requested multi-model review and those models are available.
6. If a requested model is unavailable, report the gap without replacing it.
7. If independent delegation is unavailable, perform a direct review and label that limitation.
8. Inspect every finding against reachable call paths, actual scale, and required behavior.
9. Reproduce material behavioral findings when practical. Record the command and observed result.
10. Deduplicate findings while preserving model attribution and disagreements.
11. Apply [the lead judgment reference](references/lead-judgment.md).

Classify findings as Act on, Consider, Noted, or Dismissed.
For each finding, give the location, evidence, practical effect, and reason for the classification.
Distinguish reproduced findings from findings supported by source analysis alone.
Report actual reviewers, incomplete coverage, and the resulting verdict.
Keep review scope read-only unless the user separately authorized fixes.
