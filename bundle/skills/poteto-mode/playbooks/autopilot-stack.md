# Autopilot stack

Build verified changes while leaving merge ownership with the user.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

1. Confirm the queue, base branch, dependencies, and requested publication scope.
2. Create one owner and isolated writable scope per independent implementation unit.
3. Build and verify each item through the appropriate playbook.
4. Stack a change on another only when it depends on that change. Verify dependent changes together.
5. Publish changes only when authorized. Otherwise keep coherent local commits.
6. Link every PR worked on in T3 Code.
7. Provide each change's user-visible result, validation, dependency, and remaining risk.
8. Leave merging to the user unless later authorized.

Report the result, required evidence, and material limitations.
