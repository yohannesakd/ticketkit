---
name: swarm
description: "Partition independent work or compare attempts through available delegation, then return one evidence-based report."
disable-model-invocation: true
---

# Swarm

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Partition work into independent slices, or compare attempts at one brief.

1. State the completion condition and required artifact.
2. Choose coverage, a race, or a comparison.
3. For a race, declare the selection rule before dispatch.
4. Use the requested worker count, bounded by the runtime's actual concurrency.
5. Select `swarm workers` through the runtime instructions.
6. Give every writer a separate directory or worktree before dispatch.
7. Each brief names the goal, scope, revision, verification, and required result.
8. Measurement briefs also name the method and what one sample represents.
9. Dispatch independent work concurrently where supported. Queue remaining work without losing task identities.
10. Read terminal results and inspect the referenced artifacts.
11. Record missing, failed, or incomplete slices as gaps.
12. If delegation is unavailable, execute independent slices sequentially and disclose that change.

Workers report PASS, ISSUES, or BLOCKED with evidence.
A gap is not a pass. A timeout does not prove the worker failed or stopped.
Return one consolidated report with covered slices, defects, gaps, and the race result where applicable.
