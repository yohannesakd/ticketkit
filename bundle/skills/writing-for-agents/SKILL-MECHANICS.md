# Skill mechanics

Use the current harness's skill-authoring instructions for supported frontmatter, resources, and invocation metadata.

## Invocation and references

- Keep the skill's description specific to its purpose and trigger cases.
- Preserve its invocation policy unless the requested change requires a different policy.
- Distinguish automatic selection, explicit invocation, and direct reading of a linked file.
- Do not assume an invocation flag prevents another skill from reading a linked reference.
- Confirm discovery in each supported harness before relying on it.

## Separate skills and routers

Create a separate skill when it needs independent selection for a distinct task.
Use a plain reference for detail that callers need only within an existing workflow.
Add a router only when it makes several substantial workflows easier to select.
Keep shared requirements in one maintained source and state when each caller needs them.
