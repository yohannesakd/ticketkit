# Orchestrate

Coordinate a substantial program with explicit ownership and verifiable units.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

1. Define the program scope, dependency order, completion criteria, and required evidence.
2. Use a local task-specific store for briefs, unit status, results, and decision records.
3. The optional scripts/orch/orch.ts tool stores records. It does not dispatch or wake agents.
4. Give each implementation unit one owner and a separate writable checkout or directory.
   When units can write the same file, branch, or state, use [principle-separate-before-serializing-shared-state](../../principle-separate-before-serializing-shared-state/SKILL.md).
5. Use the runtime's [long-running unit contract](../references/runtime.md#long-running-units) and retain each task identity.
6. Bound concurrency by actual runtime capacity and the coordinator's ability to review results.
7. Inspect completed artifacts before accepting units or starting dependent work.
   Verify each unit before its dependents start: [principle-sequence-verifiable-units](../../principle-sequence-verifiable-units/SKILL.md).
   Keep summaries and artifact pointers, not raw outputs: [principle-guard-the-context-window](../../principle-guard-the-context-window/SKILL.md).
8. Use independent verification where required and keep explicit gaps in the program record.
9. Use authorized host watchers or schedules for continuation beyond the active turn.
10. Commit verified units locally and publish or merge only under the user's authorization.

Report the result, required evidence, and material limitations.
