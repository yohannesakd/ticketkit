---
name: architect
description: "Design types, signatures, and module ownership before implementing an unresolved structural change."
disable-model-invocation: true
---

# Architect

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Design types, signatures, and module ownership before implementation. Keep the design proportional to the uncertainty.

1. State the user's goal, expected behavior, constraints, and allowed implementation scope.
2. Trace every system that the change reaches, with its unchanged callers.
   Use [how](../how/SKILL.md) for uncertain behavior and [why](../why/SKILL.md) when existing decisions constrain the design.
3. Describe the caller's usage. Then sketch two different shapes: types, signatures, and module boundaries.
4. Select the shape where each piece of state has one owner, each task has one way to do it, and callers need to know the least.
5. For a large or contested design, use [arena](../arena/SKILL.md) instead of sketching alone.
6. If the user requested a checkpoint, present the concrete design before implementation. Otherwise implement within the existing authorization.
7. Verify the actual behavior and relevant failure paths.
8. If implementation repeatedly contradicts the design, revise the design before adding workarounds.

Use the simplest design that preserves the required behavior.
A settled mechanical change does not require a design competition.
Report the design choice and its reason, implementation, verification, and material risks.
