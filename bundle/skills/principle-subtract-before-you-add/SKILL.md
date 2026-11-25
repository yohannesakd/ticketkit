---
name: principle-subtract-before-you-add
description: "Apply when sequencing an addition, refactor, or rewrite. Remove dead code, redundant validators, and stub references first, then build on the simpler base."
disable-model-invocation: true
---

# Subtract before adding

Use this skill when requested or routed by an authorized workflow.

Remove obsolete code and duplicated responsibilities within the requested change before adding replacements.
Search for an existing equivalent. Keep uncertain or unrelated cleanup as a follow-up.

- Sequence removal before construction.
- Reach the minimum before you improve quality.
- Design for observed use, not for speculative edge cases.
- Do not add validators, parsers, or guards that the requirement does not need.
- Remove redundant instructions and templates from prompts.
- When a reference has no content of its own, delete it. Do not leave a stub.
- Leave the design a little simpler behind the same or a smaller surface.

Apply this rule only within the task's scope and current runtime permissions.
