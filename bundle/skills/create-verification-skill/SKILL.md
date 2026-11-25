---
name: create-verification-skill
description: "Create and execute a project-local verification skill for real application behavior."
disable-model-invocation: true
---

# Create a verification skill

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Create a project-local skill that drives the real application and preserves evidence.

1. Trace the user-visible feature, launch command, readiness signal, and existing verification tools.
2. Reuse project browser, device, terminal, or service checks before adding another tool.
3. Use the runtime instructions for browser and device selection.
4. Identify authentication, seed data, process ownership, and cleanup requirements.
5. Keep parallel instances separate by ports, profiles, data directories, and worktrees.
6. Write `verify-<app>/SKILL.md` in the project's established skill root.
7. If no root exists, use `.agents/skills` and expose a copy in `.claude/skills` when Claude Code needs it.
8. Include launch, read-only health check, drive steps, pass conditions, evidence paths, and cleanup.
9. Include the relevant feature map from [the map reference](references/feature-map-example/README.md).
10. Execute the generated workflow against one mapped feature.
11. Verify that cleanup preserves the evidence and removes only processes this run owns.
12. If execution is unavailable, label the skill a draft and name the missing prerequisite.

Readiness means the mapped feature is usable, including required migrations and seed data, rather than merely answering a health probe.
When verifying first-run setup, use an isolated empty data directory and preserve existing user data.
If journey preconditions are missing, report the failed setup and required data instead of weakening the journey.
When using a substitute environment, identify setup steps that remain unverified on the real target.

Use the runtime's skill-authoring workflow when available.
Fix unrelated startup failures only when the user authorized them or the verification change cannot work without them.
Report the generated file, executed feature, evidence, and remaining prerequisites.
