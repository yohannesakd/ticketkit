# Refactoring

Change structure while preserving required behavior.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

Before establishing baseline checks, use [design-verification](../../design-verification/SKILL.md) to select coverage for required unchanged behavior.
Select differential comparison when existing checks leave material uncertainty about preserved behavior.

1. State the structural goal and behavior that must remain unchanged.
2. Trace affected callers, contracts, configuration, documentation, and prompts.
3. Search for existing responsibilities before adding helpers or layers.
   Remove dead and redundant code first: [principle-subtract-before-you-add](../../principle-subtract-before-you-add/SKILL.md).
   Prefer deletion and the smallest change: [principle-laziness-protocol](../../principle-laziness-protocol/SKILL.md).
   When code is hard to trace, use [principle-minimize-reader-load](../../principle-minimize-reader-load/SKILL.md).
4. Use architect only when the replacement structure is unresolved.
5. Use the feature, refactoring role when delegating implementation.
6. Establish passing behavior checks before changing structure.
7. Complete caller migration and remove the obsolete version unless a concrete compatibility contract remains.
   For a replaced internal API, use [principle-migrate-callers-then-delete-legacy-apis](../../principle-migrate-callers-then-delete-legacy-apis/SKILL.md).
   For a planned migration, use [principle-outcome-oriented-execution](../../principle-outcome-oriented-execution/SKILL.md).
8. Apply [code-quality checks](../references/code-quality.md) to changed logic and compare relevant baseline findings.
9. Use applicable project verification workflows to validate unchanged behavior at the boundary the change reaches.
10. Commit coherent verified units locally.

When an existing verification skill needs updated steps or expectations, use [maintain-verification-skill](../../maintain-verification-skill/SKILL.md).
For recurring manual application checks without reusable guidance, use [create-verification-skill](../../create-verification-skill/SKILL.md).
When changed source has formal coverage, reconcile and rerun it through [formal verification](../references/formal-verification.md).

Report the result, required evidence, and material limitations.
