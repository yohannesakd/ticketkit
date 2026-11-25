# Statechart compiler

Use the compiler to check a TLA+ model and draw its reachable states and rule failures.
Keep the model's bounds, assumptions, and excluded behavior with the result.
Follow the execution and isolation requirements in [statechart](../SKILL.md).

Run from a scratch directory with a new output directory:

```sh
<skill-directory>/scripts/compiler/statechart SPEC.tla --config SPEC.cfg --out OUTPUT
```

Set `TLA2TOOLS` to a verified TLC jar and `JAVA` to a Java executable.
If these are absent, the compiler can install its pinned tools through mise.
Use the approved setup and isolation for the host before that installation.
The launcher checks its Node, Bun, or Deno version requirements.
The launcher is a POSIX shell script. On native Windows, run `node --disable-warning=ExperimentalWarning <skill-directory>/scripts/compiler/statechart.ts` with Node 22.18 to 22.x, or Node 23.6 or later.

An optional `--view FILE` loads JavaScript from that file.
Its `state(vars)` function returns labels for flat, nested, or parallel states.
Optional `step(action, from, to)`, `group(vars)`, `colors`, and `title` exports control presentation.
Run view modules only in an isolated environment without credentials or unrelated data.
Keep each rule-breaking state and path visible when grouping or hiding transitions.

Read `report.md`, `chart.mmd`, and `tlc.out` together.
The report identifies unchecked rules and bounded runs. An unchecked rule may hold or fail.
For large graphs, the chart can show only paths to broken rules or omit the chart.
For each claimed application bug, replay the model path against the real implementation.
State model limits beside the result; a passing model does not prove the application correct.

Use the existing statechart commands for chart-to-model conversion, comparison, and PNG output.
