# Bug fix

Reproduce and fix the reported failure.
When the user asks you to add a capability, such as retries, use the [feature playbook](feature.md), even when a failure is the reason.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

Before implementation, use [design-verification](../../design-verification/SKILL.md) to select checks for the affected behavior.

1. Establish expected behavior and reproduce the symptom at its real boundary.
2. Trace the failure to its cause, including unchanged callers and persistent state.
   When repeated fixes fail at the same boundary, use [principle-attack-the-premise](../../principle-attack-the-premise/SKILL.md).
3. When a focused regression test is practical, use [tdd](../../tdd/SKILL.md). Otherwise, choose lasting tests or scratch checks by risk.
   Test observable behavior: [principle-test-behavior-not-implementation](../../principle-test-behavior-not-implementation/SKILL.md).
4. Use the bug-fix role if implementation is delegated.
5. Fix the cause within the requested scope. Fix the first incorrect operation, not its symptom: [principle-fix-root-causes](../../principle-fix-root-causes/SKILL.md).
   When the fix adds a retry or a rerun after a crash, make the operation converge: [principle-make-operations-idempotent](../../principle-make-operations-idempotent/SKILL.md).
6. Use applicable project verification workflows to verify the original failure path and required nearby behavior.
7. Apply [code-quality checks](../references/code-quality.md) to changed executable logic and inspect material test gaps.
8. Recheck the original failure path after any structural cleanup.
9. Commit the verified change locally. Publish only through the authorized PR workflow.

When an existing verification skill needs updated steps or expectations, use [maintain-verification-skill](../../maintain-verification-skill/SKILL.md).
For recurring manual application checks without reusable guidance, use [create-verification-skill](../../create-verification-skill/SKILL.md).
For existing formal coverage or material event-ordering invariants, use [formal verification](../references/formal-verification.md).

Report the result, required evidence, and material limitations.
