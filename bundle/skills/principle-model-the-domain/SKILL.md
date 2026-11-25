---
name: principle-model-the-domain
description: "Apply when writing stateful logic, or when code branches a lot or repeats a shape assumption across files. Encode the domain in a structure instead of scattered conditionals."
disable-model-invocation: true
---

# Model the domain

Use this skill when requested or routed by an authorized workflow.

Represent meaningful states and ownership in the data structure instead of repeated shape assumptions.
Choose the simplest existing type or collection that expresses the real invariant. Handle reachable states at the application's actual scale.

A structure that matches the domain makes invalid states unrepresentable and removes branches.
The choice is cheap when the code is written and costly later.

Consider:

- A state machine instead of separate booleans, phases, or lifecycle checks.
- A typed model instead of loose parameters or repeated shape assumptions.
- A map, registry, lookup table, or discriminated union instead of branches in several files.
- A reducer or a command and event model instead of ad hoc state mutation.
- A module for one body of domain knowledge instead of modules named after steps such as load, validate, and save.
- A queue, cache, index, graph, tree, or normalized collection when the access pattern needs it.

When no known structure fits, define what the code must never permit and how the data is read. Then choose the structure that encodes that.

Do not force an abstraction. Keep plain code when the current shape is clear, local, and unlikely to grow.
Reject an abstraction that adds indirection but removes no branch, duplicated rule, invalid state, or lifecycle risk.

Signs that this was skipped: a new feature adds one more branch to an if/else chain, a second boolean must agree with the first, or modules named after phases repeat the same domain rules.

Apply this rule only within the task's scope and current runtime permissions.
