---
name: principle-migrate-callers-then-delete-legacy-apis
description: "Apply when introducing a new internal API while old callers still exist. Migrate callers and delete the old API in the same wave instead of preserving compatibility layers."
disable-model-invocation: true
---

# Complete API migrations

Use this skill when requested or routed by an authorized workflow.

When replacing an internal API, migrate reachable callers and remove the obsolete version in the same authorized change.

Keep compatibility only for a concrete contract or explicit requirement. Update related configuration, documentation, tests, and prompts.

Apply this rule only within the task's scope and current runtime permissions.
