---
name: benchmark-checklist
description: "Evaluate measured performance claims for comparable work, correctness, limiting resources, and evidence quality."
disable-model-invocation: true
---

# Benchmark checklist

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Evaluate a measured performance claim before reporting or acting on it.
Use [explain-the-number](../principle-explain-the-number/SKILL.md) for the interpretation rule.

1. State the exact claim, workload, revision, metric, and unit.
2. Read the measurement code and identify what it measures and excludes.
3. Confirm that the intended work actually occurred and the result is correct.
4. Identify the limiting resource with a separate profiling run when necessary.
5. Compare equivalent work with the same relevant configuration.
6. Interleave baseline and changed runs when machine noise matters.
7. Record sample count, warmup, errors, limits, and relevant workload variation.
8. Check repeatability before making a consequential comparison.
9. Keep profiler overhead out of reported benchmark samples.
10. Describe the evidence limits beside the claim.

Use operating-system commands available on this host.
For a requested rough estimate, disclose the small sample and avoid implying statistical confidence.
A faster failed or skipped operation is not an improvement.
