---
name: statechart
description: "Draw TLA+ model results as state charts, explain invariant failures as numbered paths, or turn an agreed Mermaid chart into a model."
disable-model-invocation: true
---

# Statechart

Read the [runtime instructions](../poteto-mode/references/runtime.md) before choosing tools or execution placement.
Use [formal verification](../poteto-mode/references/formal-verification.md) for model fidelity and the limits of a passing result.

Draw states and events in the reader's words.
Include hidden effects when they change the meaning, such as a pending write or a second charge.
Keep code identifiers in source mappings rather than chart labels.

## Execution

Run `node <skill-directory>/scripts/statechart.mjs --help` for commands and output definitions.
Use a new scratch directory outside the application checkout.
The command writes beside its input and replaces its complete output directory.

Run dependency setup, model checking, and script suites through the host's approved computation workflow.
A job scheduler is not a sandbox.
Execute untrusted models, mapping modules, and downloaded code without host credentials or unrelated mounts.
Mapping `.mjs` files execute JavaScript.

Set `TLA2TOOLS` to a verified `tla2tools.jar` and `JAVA` to an absolute Java executable when available.
Otherwise, the helper downloads TLC 1.7.4 and Java through mise.
PNG rendering installs pinned Pele and resvg packages with npm lifecycle scripts disabled.
Keep setup within the scheduled and isolated job.
For bounded jobs, set Java's processor count and heap to fit the declared resources.
Use an external execution deadline because the CLI does not provide a search timeout.

## Model to chart

For the current upstream compiler, read [compiler guidance](references/compiler.md).
It checks a TLA+ model and reports rule failures as paths.
Use the existing `from-spec` workflow below for model comparisons and coverage views.

1. Start from a copy of an existing model when available.
2. Preserve its invariants and record finite bounds, assumptions, and excluded behavior.
3. For modeled code, map variables and actions to source revisions, files, and symbols.
4. Make each action one real atomic operation.
5. Cite each guard beside its condition, such as `\* server.py:1205`.
6. Run `from-spec`, then fill the generated mapping module with reader-facing state and event labels.
7. Use `readerActions` when the chart must distinguish user actions from background events.
8. Use `--cover` when shortest paths make an otherwise large overview readable.
9. When comparing a proposed fix, pass its model with `--fixed`.
10. Render with `--png` and inspect every chart before delivery.

Use one invariant for each required safety property.
For settled-state properties, define the actual settling condition instead of weakening the rule.
Use `--expect-broken` only for a declared failure or an explicitly named reachability probe.
A reachability probe intentionally states that its goal never happens.
Its counterexample proves a path to the goal, not an application bug.

For an implementation audit, pass the unchanged agreed model with `--against` and its passing configuration with `--against-config`.
The shared mapping must handle variables absent from either model.
Keep unchecked rules, broken temporal properties, and uncited guard conditions explicit.

## Chart to model

Use `from-chart` when behavior needs agreement before implementation.
Use Mermaid `stateDiagram-v2` and one region for each independently changing part.
Add `%% never` rules for forbidden combinations.
The command generates a TLA+ skeleton and checks reachable states and transitions.
Add actual guards and variables before claiming correspondence with code.

## Verify and deliver

Replay each claimed application bug through reachable application operations or focused implementation checks.
If reproduction fails, reconcile the model before reporting an application defect.
Keep deliberate broken variants separate from current implementation behavior.

Give the reader the PNG, Mermaid source, `stories.md`, and regeneration command.
Take reported counts from `summary.json`.
Explain each broken invariant through its numbered path and the comparison result.
For a broken temporal `PROPERTY`, provide the TLC trace; the chart has no numbered path for it.
State model bounds and implementation coverage beside the result.
A passing separate model does not prove that the application implements it.
