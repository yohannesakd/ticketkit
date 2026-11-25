---
name: setup-pstack
description: "Configure optional pstack role models and effort for Codex, Claude Code, or T3 Code."
---

# Setup pstack

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Configure optional model and effort choices without changing provider authentication or the parent chat model.
Read the [model configuration reference](../poteto-mode/references/models.md).

For a read-only configuration question, use the resolver's `show` command and report its result.
Keep the configuration unchanged for that request.

1. Detect standalone Codex, standalone Claude Code, or T3 Code from the current session.
2. Discover models through the runtime instructions. Check each provider's availability and account scope.
3. Read `~/.config/pstack/models.json` when it exists.
4. If configuration is missing, use inherited models and inherited effort.
5. Apply model or effort preferences the user already supplied.
6. Ask only for preferences that materially affect the requested configuration.
7. Store runtime-specific role overrides when runtimes expose different model identifiers.
8. Keep model identifiers separate from effort settings.
9. Validate configured choices against the live catalog before writing them.
10. For explicit unavailable choices, report the limitation without substituting another model.
11. Write the complete JSON atomically and preserve unrelated role overrides.
12. Run `python3 scripts/model_config.py validate ~/.config/pstack/models.json` from this skill directory.

Configuration applies when a skill reads it. It does not register new models, providers, agents, or recurring jobs.
Report the file, affected roles, validated runtime, and any unvalidated runtime overrides.
