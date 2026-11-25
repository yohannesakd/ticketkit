---
name: principle-laziness-protocol
description: "Apply when refactoring, evaluating diff size, or tempted to add abstractions, layers, or signal threading. Bias toward deletion and the smallest change that solves the problem."
disable-model-invocation: true
---

# Prefer simple changes

Use this skill when requested or routed by an authorized workflow.

Choose the smallest design that preserves the required behavior and contracts.

Remove dead paths before adding abstractions. Judge complexity by concepts, branches, ownership, and layers rather than line count.

Apply this rule only within the task's scope and current runtime permissions.
