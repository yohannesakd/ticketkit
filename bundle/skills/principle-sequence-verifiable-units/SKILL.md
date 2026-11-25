---
name: principle-sequence-verifiable-units
description: "Apply to multi-step work (sweeps, migrations, runs of similar edits) and to how you stack commits and PRs. Break work into small units that each end in a verifiable state, check each before the next, and order delivery so the sequence proves itself to a reviewer."
disable-model-invocation: true
---

# Sequence verified units

Use this skill when requested or routed by an authorized workflow.

Divide substantial work into units that each produce a checkable useful result.
Verify each unit before starting dependent work. Commit coherent verified chunks with only their intended files.

A failure found at the unit that caused it is easy to locate. A failure found after a batch is hidden under later work.

## Execution

- In a sweep, migration, or series of similar edits, each unit is: known-good state, one change, the check, then the next unit.
- Start from a clean, current base so that each check measures the real baseline.
- Run the check for each unit also when a tool makes the edits.

## Delivery

- Order commits so that the sequence proves the work: the failing test before the fix, the removal before the reshape, the baseline before the treatment, the scaffold before the feature.
- Make each commit valid alone.

[principle-prove-it-works](../principle-prove-it-works/SKILL.md) keeps each check real.
[principle-build-the-lever](../principle-build-the-lever/SKILL.md) makes each check cheap.

Apply this rule only within the task's scope and current runtime permissions.
