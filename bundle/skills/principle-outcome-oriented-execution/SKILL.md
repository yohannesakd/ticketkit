---
name: principle-outcome-oriented-execution
description: "Apply during planned rewrites and migrations with explicit phase boundaries. Converge on the target architecture; don't preserve smooth intermediate states with throwaway compatibility code."
disable-model-invocation: true
---

# Complete the intended outcome

Use this skill when requested or routed by an authorized workflow.

During a planned migration, preserve the intended final behavior and required phase boundaries.
Finish each verifiable unit and remove obsolete paths. Do not keep temporary compatibility merely to avoid completing the migration.

Compatibility code that keeps every intermediate step stable frequently becomes permanent.

- Give priority to the integrity of the end state over stability during the transition.
- Intermediate breakage is acceptable only when it is planned, limited, and reversible.
- Use this only for planned rewrites and migrations with explicit phase boundaries. State where temporary breakage is acceptable.
- Keep high-signal checks for the areas that the migration changes.
- Run complete static and runtime verification when the plan is complete.

Apply this rule only within the task's scope and current runtime permissions.
