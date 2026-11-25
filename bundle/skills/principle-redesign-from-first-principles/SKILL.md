---
name: principle-redesign-from-first-principles
description: "Apply when integrating a new requirement into an existing design. Redesign as if the requirement had been a foundational assumption from day one, instead of bolting it on."
disable-model-invocation: true
---

# Reconsider the design

Use this skill when requested or routed by an authorized workflow.

When a new requirement conflicts with the existing design, examine ownership and invariants before adding another workaround.
Preserve required behavior and contracts. Prefer a smaller coherent design when the current structure cannot express the requirement.

1. Read all affected files and understand the current design.
2. Ask what the design would be if the requirement had been there from the start.
3. Apply the change to every reference: types, documentation, examples, and rationale.
4. Plan the complete redesign, then deliver it in increments.

Apply this rule only within the task's scope and current runtime permissions.
