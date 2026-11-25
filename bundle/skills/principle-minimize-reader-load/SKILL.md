---
name: principle-minimize-reader-load
description: "Apply when reviewing or shaping code that's hard to trace. Count layers between question and answer, and hidden state in the reader's head; collapse one-caller wrappers and shrink mutable scope."
disable-model-invocation: true
---

# Reduce reader effort

Use this skill when requested or routed by an authorized workflow.

Keep the answer to a code question close to the data and control flow that determine it.
Remove unnecessary wrappers, duplicated concepts, and hidden state. Preserve useful module boundaries and clear names.

Reader effort has two independent parts: the layers to trace between a question and its answer, and the hidden or mutable state to remember.
Line count and complexity scores are only proxies. A flat file with 50 globals can be as hard to read as six adapter layers.

- Remove layers that cost more than they save: a wrapper with one caller, an adapter with one implementation, indirection that nothing uses.
- Make adjacent layers change the abstraction. Collapse a layer that repeats the same methods and arguments.
- Prefer an interface that hides meaningful decisions. A wide interface that hides little makes the reader learn the surface and the implementation.
- Reduce state scope. Prefer return values to mutation, locals to fields, fields to module state, and module state to globals.
  Derive values instead of keeping copies in sync.
- State an invariant one time at the boundary, not in every consumer.
- Before adding a layer or state, check that it removes as much reader effort elsewhere.

Test: can a new reader find where a value comes from and what can change it in 30 seconds? If not, remove layers or state.

Apply this rule only within the task's scope and current runtime permissions.
