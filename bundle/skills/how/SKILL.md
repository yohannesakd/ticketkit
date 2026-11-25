---
name: how
description: "Explain current code behavior, ownership, callers, and visible results through read-only investigation."
disable-model-invocation: true
---

# How

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Explain the current behavior of the named code or subsystem. Keep the investigation read-only.

1. Identify the question, entry point, relevant files, and expected visible result.
2. Trace callers, state owners, external effects, failure paths, and cleanup where relevant.
3. For a narrow question, investigate and explain directly.
4. For a broad question, when delegation is permitted, give one read-only agent the question and this brief:
   explore the code and write an explanation that gives a senior engineer who does not know the area a correct model of it.
5. Verify material claims against source files or a permitted read-only runtime check.

Lead with the answer. Explain the path and ownership with file links.
Include limitations where the evidence ends. Use diagrams only when they improve understanding.
A delegated summary does not replace source evidence.
