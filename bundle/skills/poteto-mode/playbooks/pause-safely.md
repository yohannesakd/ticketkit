# Pause safely

Stop at the user's request while preserving a usable resume record.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

1. Identify live writers, delegated tasks, watchers, owned processes, and partial changes.
2. Cancel or detach only the work that the pause request covers.
3. Verify task settlement and preserve partial artifacts with their actual state.
4. Commit coherent verified changes locally when appropriate. Preserve unverified changes without claiming completion.
5. Record the objective, scope, branch, task IDs, evidence, failures, and exact next step.
6. Give the user the resume record and the status of any work still running.

Report the result, required evidence, and material limitations.
