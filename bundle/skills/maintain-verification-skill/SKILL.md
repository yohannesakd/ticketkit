---
name: maintain-verification-skill
description: "Update and execute affected verification instructions and feature-map entries against the real application."
disable-model-invocation: true
---

# Maintain a verification skill

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Keep the project's verification skill and feature map consistent with the running application.

1. Read the existing verification skill and feature map.
2. Trace relevant code changes, routes, commands, screens, and external effects.
3. Confirm which mapped features are current, removed, renamed, or incomplete.
4. Check real launch, readiness, drive, evidence, and cleanup steps.
5. Use the runtime instructions for browser, device, and terminal verification.
6. Delegate independent feature slices when permitted and useful.
7. Update only the affected skill instructions and map entries.
8. Remove obsolete paths and replace stale selectors or commands.
9. Execute the affected workflow and preserve its evidence.
10. If a prerequisite is unavailable, record the gap rather than marking the feature verified.

Use [create-verification-skill](../create-verification-skill/SKILL.md) when no verification skill exists.
Report updated features, executed checks, evidence, and unverified entries.
