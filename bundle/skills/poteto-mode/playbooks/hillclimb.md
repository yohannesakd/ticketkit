# Hillclimb

Improve one defined metric through measured experiments.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

Before experiments, use [design-verification](../../design-verification/SKILL.md) to select correctness checks that constrain accepted improvements.

1. State the metric, workload, validity checks, scope, and completion condition.
2. Establish a repeatable baseline through benchmark-checklist.
3. Keep a decision log through show-me-your-work.
4. Use the hillclimb role for delegated experiments.
5. Run one supported hypothesis at a time, or isolate genuinely independent experiments.
6. Keep improvements that preserve correctness and remove failed experimental changes.
7. Verify each accepted result before starting dependent work.
   Apply [code-quality checks](../references/code-quality.md) to accepted code changes.
   Recheck the target metric and required behavior after any cleanup.
8. Stop at the requested condition, an explicit cancellation, or a demonstrated dependency limit.

Report the result, required evidence, and material limitations.
