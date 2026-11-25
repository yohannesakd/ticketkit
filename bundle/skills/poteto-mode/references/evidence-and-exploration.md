# Evidence and exploration

Use this reference when selecting verification depth, test environments, or design alternatives.
Pursue stronger evidence and useful alternatives without waiting for repeated user prompts.
Keep the requested scope, resource constraints, account boundaries, and publication rules.

## Verify the result

Define observable acceptance criteria before choosing checks.
For integration changes, exercise the real user path through the affected boundary and inspect the resulting state.
If dependencies prevent verification, consider an isolated environment that reproduces the relevant versions, configuration, and behavior.
Provision it only within existing authorization and host scheduling rules.
Record differences from the target environment and the claims those differences leave unverified.

When correctness depends on interacting conditions, create a test matrix from reachable states, operations, failures, and timing.
Select combinations that can expose distinct failures.
For each selected case, record its setup, expected result, observed result, and evidence location.
Mark failed, blocked, and unrun cases explicitly.
Preserve the tested revision and relevant uncommitted changes with the evidence.
Use screenshots or recordings for visible behavior and logs or persisted state for effects they establish.
Keep credentials and unrelated private data out of evidence.

For intermittent failures, vary the relevant timing or workload and record the conditions and repetitions.
After a fix, rerun the original failure path and affected cases.
Once checks pass, repeat them only when changes or unresolved uncertainty justify more work.
Report what the evidence establishes and its remaining limits.

## Compare alternatives

When design uncertainty remains, compare materially different approaches against explicit criteria.
Use [arena](../../arena/SKILL.md) for competing artifacts and the applicable prototype or design workflow for implementation.
Make UI candidates inspectable at the same state and viewport.
Use an interactive comparison when interaction helps the user decide.
Explain the tradeoffs, select a base, and combine useful differences before verifying the final result.

## Choose sufficient work

Choose case counts, candidate counts, and run duration from the uncertainty being resolved.
Treat counts and production actions in the source as examples, not standing requirements or authorization.
Keep lasting tests for material behavior and shared contracts; use scratch checks for temporary investigations.
Use the existing review limit and change approach when repeated rounds do not resolve the uncertainty.

Source: [Thorsten Ball's post](https://x.com/thorstenball/status/2113647306998264109).
