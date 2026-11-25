---
name: tdd
description: "Use a failing-before check and passing-after validation when requested or when a practical material regression test exists."
disable-model-invocation: true
---

# Test-driven bug fix

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Use this workflow when the user requests it or the bug has a practical focused regression check.

1. Identify expected behavior, the affected path, and the smallest observable reproduction.
2. Choose an existing check at the boundary the bug reaches.
3. Write the smallest test that captures material behavior or a shared contract.
4. Run it before implementation and verify that it fails for the reported reason.
5. Fix the root cause within the requested scope.
6. Rerun the check and the necessary nearby validation.

If a lasting test requires disproportionate infrastructure, use a focused scratch check or real-product reproduction.
State when failing-before evidence is unavailable.
Keep existing assertions unless the intended behavior changed.
Report the failing result, passing result, and remaining evidence limits.
