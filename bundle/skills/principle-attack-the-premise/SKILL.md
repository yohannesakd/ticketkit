---
name: principle-attack-the-premise
description: "Apply when repeated fixes share a premise and fail the same check. State and test that premise before attempting another fix."
disable-model-invocation: true
---

# Attack the premise

Use this skill when requested or routed by an authorized workflow.

When two or more fixes that share one premise fail the same check, examine the premise before the next fix.
Each failed fix is evidence against the belief that it assumed.

1. Write the premise as one sentence. It is the belief that every failed fix assumed.
2. Find an observation that has a different result if the premise is false, and make it.
   Examine how the failures are distributed, not only how large they are.
3. If the evidence contradicts the premise, the cause is elsewhere. Find what the failures share that the premise did not predict.
4. If the evidence confirms the premise, ask the next "why" with [principle-fix-root-causes](../principle-fix-root-causes/SKILL.md).
   The earlier fixes possibly treated a consequence.
5. Remove the condition that causes the failure. Do not add a mechanism that compensates for it on every run.

List the actual actors and state that produce the failure. Test a simpler alternative against the evidence.
Do not start the next fix before the premise is written and tested.

[principle-redesign-from-first-principles](../principle-redesign-from-first-principles/SKILL.md) changes a design for a new requirement.
This principle questions a fact that the current design assumes.

Apply this rule only within the task's scope and current runtime permissions.
