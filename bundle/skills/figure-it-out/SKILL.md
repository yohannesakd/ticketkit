---
name: figure-it-out
description: "Design and execute an evidence-based workflow for substantial work that no existing playbook covers."
disable-model-invocation: true
---

# Figure it out

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Design a task-specific workflow when no existing playbook fits.

1. State the requested result, scope, known constraints, and a checkable completion condition.
2. Trace the relevant lifecycle before choosing implementation phases.
3. Classify risk by the boundaries the change reaches.
4. For high-risk work, define failure, recovery, rollback, and safe intermediate states before implementation.
5. Sequence units so each produces useful verified behavior.
6. Establish a baseline before changing measured behavior.
7. Use [architect](../architect/SKILL.md) for unresolved structural decisions.
8. Delegate independent units only when permitted and supported.
9. Give every writer separate ownership before concurrent work starts.
10. Record the workflow and apply [show-me-your-work](../show-me-your-work/SKILL.md) during execution.
11. For each unit, state the hypothesis, make the smallest justified change, and verify the real result.
12. Keep supported changes and remove failed experimental code within the task's scope.
13. Inspect the whole result against the original completion condition.

A complex task does not authorize unrelated fixes or external actions.
Report the workflow, chosen risk level, decision log, verification, and remaining work.
