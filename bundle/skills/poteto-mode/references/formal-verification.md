# Formal verification in a task

Use this reference when a task reaches an existing formal suite or a material property that ordinary checks cannot adequately cover.

## Select proportionate verification

Start with the real call path and the failure that matters to users.
Reuse application checks and existing formal checks before creating another suite.

Consider modeling when correctness depends on interleavings, retries, cancellation, recovery, or several actors writing shared state.
Prefer a focused application test when it adequately checks the required behavior at lower cost.
Simple presentation changes do not need formal verification.

Use [create-formal-verification-skill](../../create-formal-verification-skill/SKILL.md) to establish a reusable formal check.
Use [maintain-formal-verification-skill](../../maintain-formal-verification-skill/SKILL.md) when covered source has changed or correspondence is uncertain.
For existing coverage, compare source and rerun the affected project skill before accepting its result.
Do not add formal checks to unrelated parts of the repository merely because a task touches state.

For existing Bend code or a selected pure Bend core or model, read [Bend proofs](bend-proofs.md) before creating or maintaining checks.
Keep established project verification skills in the affected task's verification plan and run them after covered source changes.

## Explain and model the behavior

When a diagram clarifies the flow, show states, events, guards, owners, and relevant pending effects in product terms.
Distinguish current behavior, required behavior, and an explored alternative.
A user-flow diagram helps discussion; a formal model must also represent relevant concurrency and atomic boundaries.
Creating a model does not require replacing the application's design with a runtime state machine.

Define safety properties as outcomes that must never occur.
If eventual progress matters, state the progress property and the scheduling or availability assumptions it requires.
Keep unknown product choices explicit instead of encoding them as facts.

For a separate model, map actions and state to source files, symbols, and the actual owners of each write.
Include relevant unchanged callers, other writers, late completions, and non-atomic operations.
Record finite bounds, failure assumptions, excluded behavior, and tool versions.
Check reachability so an assumed precondition does not silently exclude the failure under investigation.

## Establish what the result means

A completed model check establishes only the checked properties within the recorded model, assumptions, and bounds.
It does not establish that the implementation matches that model.
Before relying on a pass, reconcile covered source changes, including uncommitted changes and new writers.
Keep that reconciliation separate from the checker result.

Show that each property can detect a relevant broken variant in an isolated scratch copy.
For a separate model, reconcile that variant with the model before checking it.
Report this manual step instead of claiming that a detached model automatically checks product code.

Translate a counterexample into a short sequence using actual application operations.
Use [statechart](../../statechart/SKILL.md) when a TLA+ chart or numbered failure path helps explain the result.
Confirm each step against implementation paths and, when practical, reproduce the sequence against the application.
If reachability is unconfirmed, preserve it as a model finding.
For an authorized fix, verify the original application failure and the corrected formal check.

Run checks and dependency setup under the host's computation policy.
Preserve the command, source revision and dirty-source identities, model identity, tool version, bounds, and result.
Report incomplete searches, timeouts, and unavailable checks as incomplete evidence.
Keep reusable checks for material behavior; temporary modeling can remain scratch work when no lasting suite is justified.
