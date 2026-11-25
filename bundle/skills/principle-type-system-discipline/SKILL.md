---
name: principle-type-system-discipline
description: "Apply when designing types, reviewing a function signature, or writing code in any statically-typed language. Make illegal states unrepresentable, brand semantic primitives, parse external data at boundaries, refuse to lie to the compiler, exhaust variants, derive from authoritative schemas."
disable-model-invocation: true
---

# Type system discipline

Use this skill when requested or routed by an authorized workflow.

Use types to express real domain invariants and prevent reachable invalid states.
Parse untrusted data at boundaries. Prefer authoritative schemas, safe narrowing, and exhaustive variants to casts that conceal errors.

Make the compiler reject impossible states, mixed primitives, and unhandled variants.
Prefer a design in which an error case cannot exist to a design with more handlers.

- **Semantic primitives.** `UserId` and `OrderId` are both strings but must not be interchangeable.
  When a mix-up is reachable, give each its own type, such as a branded type in TypeScript or a newtype in other languages.
  Validate at creation and trust the type after that.
- **External data.** RPC payloads, JSON, IPC messages, CLI arguments, configuration, environment variables, and database rows are untyped until parsed.
  Use one parse function at each boundary. See [principle-boundary-discipline](../principle-boundary-discipline/SKILL.md).
- **Authoritative schemas.** When a protocol buffer, OpenAPI specification, GraphQL schema, database migration, or other file owns a shape, derive the type from it.
  Do not write a parallel type by hand.

For TypeScript syntax, use [typescript-best-practices](../typescript-best-practices/SKILL.md).

Apply this rule only within the task's scope and current runtime permissions.
