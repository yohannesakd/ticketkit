# Performance issue

Improve demonstrated slowness against a comparable baseline.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

Before implementation, use [design-verification](../../design-verification/SKILL.md) to select correctness checks alongside the performance measurements.

1. Define the workload, metric, unit, baseline revision, and target.
2. Use benchmark-checklist before trusting the measurement.
3. Trace the limiting resource and affected user-visible path.
4. Use the perf-issue role when delegating implementation.
5. Change the smallest supported cause.
6. Compare baseline and changed behavior with the same relevant workload and configuration.
7. Apply [code-quality checks](../references/code-quality.md) and verify correctness, failures, and resource limits before acceptance.
8. Report the measured result and its practical limits: [principle-explain-the-number](../../principle-explain-the-number/SKILL.md). Commit the verified change locally.

Report the result, required evidence, and material limitations.
