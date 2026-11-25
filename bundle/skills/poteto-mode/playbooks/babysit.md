# Babysit

Check or monitor an authorized PR until the requested state.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

1. Declare check, threads-only, or monitoring scope from the user request.
2. Resolve the repository, forge, branch, account, and exact PR.
3. In T3 Code, link the PR immediately and use watch_pull_request for requested monitoring when available.
4. After arming the T3 watcher, end the turn as the host requires. Resume when its event arrives.
5. For a standalone check, use the authorized forge or bundled watcher with status-only behavior.
6. Inspect checks, merge state, conflicts, and relevant review findings.
7. Assess findings against the code before making authorized fixes or responses.
   For bot review comments, use [bot review triage](../references/bugbot-triage.md).
8. Rearm the host watcher after relevant changes when monitoring remains requested.
9. Do not merge unless the user requested merging.
10. Before handing ownership back, unwatch the PR in T3 Code and verify its thread link.

Report the result, required evidence, and material limitations.
