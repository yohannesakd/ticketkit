---
name: design-verification
description: "Select executable feedback for material invariants and failure paths when planning implementation, fixing bugs, refactoring, or improving verification."
disable-model-invocation: true
---

# Design verification

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Choose the smallest effective combination of types and checks for the affected behavior.
Planning produces a verification design; implementation executes the selected checks within the authorized scope.
Existing adequate checks can satisfy this workflow without new tests or tools.

## Identify what must hold

Trace the real entry point, state owners, writers, and visible result, including relevant unchanged callers.
State material invariants and reachable failures from established requirements.
Keep uncertain requirements separate from observed behavior.
Inspect existing types, validation, tests, project commands, and verification skills before adding coverage.
Identify the specific gap each proposed check would close.

## Select the feedback

Use these criteria to select methods; a task does not require every method.

- **Types:** Encode real domain invariants when types can prevent reachable invalid states.
  Use [type system discipline](../principle-type-system-discipline/SKILL.md) when changing data shapes, signatures, or variants.
  Keep external validation at entry points and run the project's compiler or type checker.
  Runtime authorization, persistence constraints, and external effects still need checks at their owning boundary.
- **Example tests:** Use concrete cases for specific behavior, regressions, and integration contracts.
  Exercise the public entry point and observe the result or persisted effect.
- **Differential comparison:** Compare old and new behavior when a refactor has a material parity risk and existing checks leave a gap.
  Pin the baseline revision and include relevant uncommitted changes in its identity.
  Run the same scenarios against both versions, through a public boundary when practical.
  Include relevant caller sequences, downstream usage, and reachable failure paths.
  Run the baseline against itself to identify noise before comparing versions.
  Control time and randomness when practical. Mask only incidental values, without hiding meaningful differences.
  If noise remains, report which differences the comparison cannot resolve.
  Compare observable contract outcomes and effects. Investigate differences against requirements, including baseline defects.
  Demonstrate that critical checks detect a representative wrong outcome at the claimed boundary.
- **Property tests:** Generate inputs when one invariant applies across many meaningful cases.
  Derive expected results from the contract or an independent reference, rather than copying the implementation.
  Ensure generators reach relevant valid states and boundaries.
- **Fuzzing:** Explore malformed or unexpected inputs at parsers, decoders, and other untrusted entry points.
  Check explicit rejection, required output properties, and resource limits relevant to the boundary.
  A lack of crashes does not establish semantic correctness.
- **Expect tests:** Capture stable, readable output when that output expresses the contract, such as diagnostics or serialized results.
  Keep expected output small enough to review and remove incidental nondeterminism without hiding meaningful differences.
  Inspect changes against requirements before accepting updated expectations.
- **Deterministic simulation:** Control time, randomness, failures, and scheduling when correctness depends on event ordering or recovery.
  Reuse existing test seams and execute real handlers where practical.
  Start with the smallest relevant lifecycle; justify a full-system harness only when smaller checks miss material interactions.
  Record simulated dependencies and behaviors that remain untested against real services.
- **Formal checks:** Consider modeling or code-level verification when ordinary checks leave a material invariant inadequately covered.
  Follow [formal verification](../poteto-mode/references/formal-verification.md) for tool selection, creation, maintenance, and source correspondence.
  Generated tests and passing simulations do not constitute formal proof.

Prefer types or existing checks when they express the requirement directly.
Keep lasting tests for material behavior or shared contracts; use scratch checks for temporary or local-only questions.
For presentation-only work, use focused visual and interaction checks.
Preserve the real verification boundary; isolated logic checks cannot establish integration behavior.

## Make the checks repeatable

Reuse the task's plan or verification record.
For each selected check, record the property, entry point, expected result, runnable command, and material evidence limits.
During planning, record prerequisites and proposed commands without executing implementation or installing tools.
During implementation, inspect commands and hooks before executing them through the host's approved computation workflow.
Bound generated cases, input sizes, concurrency, and runtime according to the uncertainty and workload.
For generated or simulated failures, preserve the seed, input or event sequence, and a reduced reproduction when available.
Keep reproduction evidence free of credentials and unrelated private data.

Before refactoring, establish passing checks for behavior that must remain unchanged.
For a bug fix, reproduce the original failure before checking the correction when practical.
For new or uncertain coverage, demonstrate detection of a representative failure at the claimed boundary.
Use [code-quality checks](../poteto-mode/references/code-quality.md) for applicable mutation testing after implementation.
After changes, rerun affected checks against the current source, including relevant uncommitted changes.
Record commands, tested source identities, results, and remaining gaps.
Report blocked or unrun checks explicitly; a verification design alone does not establish a passing result.
