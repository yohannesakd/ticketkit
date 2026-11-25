---
name: principle-boundary-discipline
description: "Apply when wiring validation, error handling, or framework adapters. Concentrate guards at system boundaries (CLI, config, network, external APIs); trust internal types and keep business logic in pure functions."
disable-model-invocation: true
---

# Boundary discipline

Use this skill when requested or routed by an authorized workflow.

Validate external input and framework data at the boundary that owns the contract.
Keep business logic pure where practical. Trust established internal invariants instead of repeating guards throughout the call path.
Validation in many places is redundant and gives a false sense of safety.

## At the boundary

Boundaries are CLI arguments, configuration files, external APIs, and network protocols.

- Validate, narrow types, and return errors there. Validate configuration when it is parsed.
- Parse raw data into domain types.
- Expose domain concepts across the boundary. Do not re-export transport, storage, framework, or wire types.

## Inside the system

- Use typed data and propagate errors. Do not validate again.
- Do not add nil checks deep in a call chain when the boundary already validated the value.
- Keep parsing, prompt construction, scoring, and assessment as pure functions of their input.
- Keep the framework shell thin, so that logic can be tested without the framework.

## Tests

- Does this data cross a system boundary here? If not, the validation is redundant.
- Can this logic be a pure function that the shell calls? If the framework makes it hard to test, extract it.

Apply this rule only within the task's scope and current runtime permissions.
