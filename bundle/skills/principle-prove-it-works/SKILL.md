---
name: principle-prove-it-works
description: "Apply after completing a task, before declaring done. Verify against the real artifact (run the feature, read the actual value, inspect the diff), not a proxy, self-report, or 'it compiles.'"
disable-model-invocation: true
---

# Prove the result

Use this skill when requested or routed by an authorized workflow.

Verify the real artifact at the strongest boundary reached by the claim before declaring completion.
Inspect actual output, interaction, persistence, or process behavior. Label unavailable or inconclusive checks instead of treating them as passes.

Indirect evidence looks cheaper than direct observation: file times, output freshness, an agent's own report, a cached screenshot, or a successful compile.
An incorrect inference costs more than the check.

- Run the feature, read the actual value, or inspect the diff. Do not use a cached or derived form.
- Check that a process is alive directly, not through state derived from it.
- When a check fails, examine the observation method before the system.
- When practical, write the check as a deterministic script and keep its output where the user can run it again.
  A script is stronger than one visual inspection.
- For large work that needs an audit trail, use [show-me-your-work](../show-me-your-work/SKILL.md).

Apply this rule only within the task's scope and current runtime permissions.
