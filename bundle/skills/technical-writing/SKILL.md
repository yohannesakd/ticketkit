---
name: technical-writing
description: "Layered technical-writing standard: Diátaxis structure, Google developer style sentences, STE instruction rules, Global English syntax. Use for /technical-writing or when writing or reviewing docs, RFCs, readmes, PR descriptions, or commit messages."
disable-model-invocation: true
---

# Technical writing

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Write documents for their actual audience. Apply [unslop](../unslop/SKILL.md) to the prose.

## Audience

- **User-facing:** include only what the user needs to understand, decide, or act. Default requested documents to this audience.
- **Agent-facing:** retain execution, verification, continuation, recovery, sources, evidence, constraints, and failure details. Organize for lookup.
- This audience policy takes priority over conflicting guidance in other skills.
- Reuse suitable records before you write a new document.

## Procedure

1. Decide whether the document teaches, instructs, explains, or provides reference information.
2. State the main point before supporting detail.
3. Use active verbs, familiar and literal words, consistent names, and complete sentences.
4. Avoid contractions, filler, praise, metaphors, and jargon.
5. Define unfamiliar terms and preserve identifiers. Identify ambiguous accounts, machines, folders, services, and actors.
6. Limit instructions to 20 words per sentence and explanations to 25.
7. Put conditions before instructions and evidence limits beside claims.
8. Keep one topic per paragraph and one instruction per sentence, except simultaneous actions.
9. Preserve exact paths, commands, field names, and relevant source attribution.
10. Use lists only for parallel items or ordered steps.
11. Review the final document for audience, accuracy, completeness, and unnecessary repetition.

For pull requests, follow the description rules in [file-pr](../file-pr/SKILL.md).
For skill files, use the runtime's skill-authoring workflow and validate references and metadata.
Do not turn illustrative examples into requirements without authorization.
