# Multi-phase plan

Write a reviewable implementation and verification plan without implementing it.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

Use [design-verification](../../design-verification/SKILL.md) in planning mode to select each phase's checks without executing implementation steps.

1. State the requested outcome, scope, non-goals, and known constraints.
2. Trace the affected lifecycle and current behavior before defining phases.
3. Use independent exploration through the runtime instructions when permitted and useful.
   Settle open questions with the [prototype playbook](prototype.md) before writing. Ask the user only about product or preference decisions that no run can settle.
4. For each phase, name its owned files, dependencies, visible result, and completion check.
   End each phase in a state that a check can verify: [principle-sequence-verifiable-units](../../principle-sequence-verifiable-units/SKILL.md).
   When phases can run concurrently, use [principle-separate-before-serializing-shared-state](../../principle-separate-before-serializing-shared-state/SKILL.md).
5. Choose lasting tests only for material behavior or contracts that need protection.
6. Name the strongest real verification boundary reached by each phase.
7. Include performance checks only where performance requirements or evidence justify them.
8. Select applicable [code-quality checks](../references/code-quality.md), affected paths, tool prerequisites, and resource limits for implementation phases.
9. Define failure, recovery, and rollback for high-risk phases.
10. Use [the plan format](../references/plan-format.md) and run scripts/check-plan.mjs on the actual plan.
11. Present the plan and unresolved decisions. Keep implementation outside this planning request.

For existing formal coverage or material event-ordering invariants, consult [formal verification](../references/formal-verification.md).
Include justified model checks and implementation reproductions in the verification plan. Do not execute implementation steps during planning.

Report the result, required evidence, and material limitations.
