---
name: typescript-best-practices
description: "TypeScript best practices. Use when reading or editing any .ts or .tsx file."
disable-model-invocation: true
---

# TypeScript best practices

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Apply [type-system-discipline](../principle-type-system-discipline/SKILL.md) before changing types or signatures.

- Represent variants with discriminated unions when branches depend on the variant.
- Parse external data as `unknown` at the boundary.
- Reuse the project's schema library before introducing handwritten validation.
- Derive types from authoritative schemas and existing contracts.
- Strengthen a collection type only where an operation is otherwise partial.
- Use branded types when identity confusion is a real risk.
- Prefer narrowing and `satisfies` to casts that conceal errors.
- Make variant handling exhaustive when the contract requires it.
- Keep business logic independent from framework validation and transport adapters.
- Use existing project telemetry and test tools.
- Test material behavior through real public calls. Mock only unavailable boundaries.

Use [the patterns](references/patterns.md) when a concrete type design needs more detail.
Run the project's relevant TypeScript checks without introducing unrelated tooling.
