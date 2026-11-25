---
name: principle-explain-the-number
description: "Apply before measuring, reporting, or acting on a performance or evaluation result. Identify its decision, limits, and evidence."
disable-model-invocation: true
---

# Explain the number

Use this skill when requested or routed by an authorized workflow.

Before measuring, state the decision and the result that would change it.
Estimate the noise floor. If measurement spread obscures the effect, report the limit.

Before reporting a measured number, identify what it measures and what limits the measured work.
Record the workload, method, unit, revisions, samples, and errors. Keep evidence limits beside the claim.

- Ask why the result is not twice as good. Name the resource or code path that limits it, such as a core, a lock, the disk, the network, or the load generator.
  Get the limit from a profile or from system counters taken during a run, then map it to source. A guess from reading code is not a limit.
- List what else the number can measure, and rule out each with evidence: errors, skipped or cached work, code that did not run, a side left on default settings, noise, and a part too small to matter end to end.
- Keep the run count, the spread, and the limit with the number.

For a performance number, use [benchmark-checklist](../benchmark-checklist/SKILL.md).
For an evaluation result, ask whether every run did the task, whether the difference holds across trials and models, and whether the scenario matters.

Signs that this was skipped: the evidence has no run count, no spread, or no named limit, or the time saved is larger than the time that the changed part took.

[principle-prove-it-works](../principle-prove-it-works/SKILL.md) checks that an output is real. This principle checks what a number means.

Apply this rule only within the task's scope and current runtime permissions.
