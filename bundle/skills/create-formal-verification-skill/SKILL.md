---
name: create-formal-verification-skill
description: "Create and execute project-local formal checks for a named invariant, event-ordering bug, or code property that ordinary tests do not adequately cover."
disable-model-invocation: true
---

# Create a formal verification skill

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.
Use the runtime's skill-authoring guidance when writing the project skill.

Create a repeatable check for one material property within the requested area.
Formal checks supplement application verification. They do not establish implementation correctness merely because a separate model passes.

## Choose the property and tool

1. Trace the affected lifecycle, state owners, writers, pending operations, and visible result.
2. State the required property and user harm in plain language, using established product requirements.
3. When requirements are unclear, separate observed behavior from intended behavior before choosing the property.
4. Reuse an existing formal suite when it covers the property.
5. Read [the integration reference](../poteto-mode/references/formal-verification.md) for selection, model fidelity, and application evidence.

For event ordering, consider a small TLA+ model and TLC.
For properties of executable code, prefer a compatible code-level verifier when available.
For existing Bend code or a selected pure Bend core or model, follow [Bend proofs](../poteto-mode/references/bend-proofs.md).
Use generated-input tests against real code when they answer the question more directly.
Label those tests accurately; do not report them as formal proof.
Explain the tool choice, required version, and remaining limits.

## Build the check

- Map each modeled action or verified operation to actual files and symbols, including unchanged callers and other writers.
- Preserve real atomic boundaries, interleavings, failures, cancellation, retries, and late results relevant to the property.
- Record bounds, assumptions, excluded behavior, and any scheduling assumptions needed for eventual progress.
- Keep model assumptions distinct from requirements checked as properties.
- Use reproducible tool versions and one bounded rerun command through the project's approved computation workflow.
- Keep product fixes outside a verification-only request. Report failures without weakening the property to obtain a pass.

## Generate and exercise the project skill

Use the project's established skill root. Otherwise, use `.agents/skills/verify-<area>/SKILL.md`.
Expose it to other harnesses through the project's existing installation convention.

Include the property, tool setup, command, pass conditions, evidence paths, and cleanup.
Record covered files and symbols, action mappings, bounds, assumptions, and the last confirmed source commit.
For uncommitted covered changes, also record their diff or file identities. Do not describe them as identical to that commit.
Require source comparison, including uncommitted changes and new writers, before trusting later reruns.
Link [maintain-formal-verification-skill](../maintain-formal-verification-skill/SKILL.md) for reconciliation after covered changes.

Run the generated workflow once on the current source and preserve its result.
For TLA+ results, use [statechart](../statechart/SKILL.md) to explain invariant failures and checked transitions.
Reference the skill by name in generated instructions instead of copying its changing command options.
In an isolated scratch copy, demonstrate each property's failure on a relevant broken variant, then restore the original variant.
For a separate model, derive its changed actions from the broken source before rerunning.
Record that manual reconciliation; a model check does not automatically detect product-code edits.
Confirm that the restored result matches the initial result, including any existing failures.
Keep unavailable execution or failure-detection evidence labeled incomplete. An unexecuted project skill is a draft.

Replay counterexamples against actual call paths or a focused application reproduction.
When implementation reachability remains unconfirmed, report a model finding rather than a confirmed application bug.

Report the property, tool, bounds, findings, failure-detection evidence, command, and coverage limits.
