---
name: writing-for-agents
description: Writing documents for agents. Use when creating or editing skills, or modifying AGENTS.md or CLAUDE.md.
---

# Writing for agents

Write instructions that an agent can select, execute, verify, and maintain.
Follow the global writing rules and the audience policy in [technical-writing](../technical-writing/SKILL.md).
Retain details needed for execution, verification, continuation, and recovery.

For skill metadata and invocation choices, read [SKILL-MECHANICS.md](SKILL-MECHANICS.md).

## Scope and discovery

- State the document's purpose and the tasks that require it.
- For each linked document, state when the agent needs it.
- Describe distinct trigger cases without repeating synonyms for the same case.
- Use consistent project terms and explicit references. Define unfamiliar terms instead of inventing shorthand.
- If agents miss a required reference, check its trigger and discovery path before copying its content elsewhere.

## Instructions and references

- Keep shared requirements and essential execution steps in the main file.
- Put substantial conditional procedures, examples, and templates in linked references.
- Load a reference when its stated condition applies. Keep definitions, constraints, and exceptions together.
- Preserve one authoritative source for each requirement. Point callers to it instead of maintaining competing copies.
- Use configuration, source, and command help for facts that are inexpensive to inspect.
- Record conventions, reasons, constraints, and recovery details that those sources do not explain.
- Prefer direct actions and observable conditions. Preserve explicit prohibitions where they define a real authorization or safety boundary.

## Completion and maintenance

- Give required steps observable completion criteria. Distinguish completed work from unavailable or unresolved evidence.
- Match completeness requirements to the requested scope. Do not make every task exhaustive.
- If a step ends prematurely, clarify its completion criterion before adding more steps or files.
- Split by a distinct task or substantial conditional procedure when the separation improves execution or lookup.
- Moving text into another file does not remove it from an already loaded context.
- Remove stale instructions, repeated explanations, and references without a current caller.
- Before removing a requirement as unnecessary, check its purpose and relevant task behavior.
- Verify the resulting document against a realistic task and check its local references.
