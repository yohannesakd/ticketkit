---
name: principle-foundational-thinking
description: "Apply before writing logic: choosing core types and data structures, sequencing scaffold-vs-feature work, asking what concurrent actors share. Get the data structures right so downstream code becomes obvious."
disable-model-invocation: true
---

# Foundational thinking

Use this skill when requested or routed by an authorized workflow.

Before writing logic, identify the data shape, owner, lifecycle, and shared boundaries.
Choose existing structures that express the invariant. Sequence changes so intermediate states remain valid where required.

- **Data first.** Define the core types early. Trace each access pattern and choose structures that match the most frequent paths.
- **Share structure, not lines.** Types and data models must converge. Three similar statements are better than an early abstraction. Prefer explicit code to clever code.
- **Concurrency.** Before actors share state, ask what occurs if a second actor changes it at the same time. If the answer is not "nothing", isolate the state.
- **Order.** Within the requested scope, remove obsolete code first. Then add what every later step needs, such as shared types and test setup. Then add the features.
- **Increments.** Each increment adds one coherent abstraction or extends an existing one. Do not spread a new capability across callers as special cases.

Apply this rule only within the task's scope and current runtime permissions.
