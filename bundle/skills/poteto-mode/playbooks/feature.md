# Feature

Implement the requested user-visible behavior or document change.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

Before implementation, use [design-verification](../../design-verification/SKILL.md) to select checks for the affected behavior.

1. State expected behavior, scope, affected path, and completion criteria.
2. Trace state ownership, unchanged callers, and the boundaries the change reaches.
   Choose core types and data shapes before logic: [principle-foundational-thinking](../../principle-foundational-thinking/SKILL.md).
   Keep validation and adapters at system boundaries: [principle-boundary-discipline](../../principle-boundary-discipline/SKILL.md).
   Make a step that can rerun after a crash or retry converge: [principle-make-operations-idempotent](../../principle-make-operations-idempotent/SKILL.md).
3. Find the principle for each open decision in the [principle index](../references/principles.md). Use architect only for an unresolved structural decision.
   When the requirement changes an existing design, use [principle-redesign-from-first-principles](../../principle-redesign-from-first-principles/SKILL.md).
   For a user experience tradeoff, use [principle-experience-first](../../principle-experience-first/SKILL.md).
4. Choose a direct or delegated implementation through the runtime instructions and feature, refactoring role.
5. Establish a failing behavior test when practical. Implement the smallest complete change and preserve unrelated edits.
   Test observable behavior: [principle-test-behavior-not-implementation](../../principle-test-behavior-not-implementation/SKILL.md).
6. Use applicable project verification workflows to validate the real result and any material failure path.
7. Apply [code-quality checks](../references/code-quality.md) to changed executable logic after the behavior works.
8. Remove obsolete paths that belong to the replacement. Recheck affected behavior after structural changes.
   When a new internal API replaces an old one, use [principle-migrate-callers-then-delete-legacy-apis](../../principle-migrate-callers-then-delete-legacy-apis/SKILL.md).
9. Commit coherent verified chunks locally. Use the opening-a-pr playbook only when publication is authorized or needed.

When an existing verification skill needs updated steps or expectations, use [maintain-verification-skill](../../maintain-verification-skill/SKILL.md).
For recurring manual application checks without reusable guidance, use [create-verification-skill](../../create-verification-skill/SKILL.md).
For existing formal coverage or material event-ordering invariants, use [formal verification](../references/formal-verification.md).

Report the result, required evidence, and material limitations.
