---
name: ketchup
description: "Summarize this conversation's progress and outstanding user decisions when the user asks for ketchup or a catch-up."
disable-model-invocation: true
---

# Catch up

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools or external services.

Keep this request read-only. Use this conversation and current state for work it already touched.
Explain what changed since the user's last message before the catch-up request.
Distinguish completed, running, failed, and unverified work. Include any earlier user decisions that remain unresolved.

State whether anything needs the user's decision.
For each real decision, identify the item, options, available evidence, recommendation, and material risk.
Do not describe work the agent can complete as a decision for the user.
Use existing screenshots or a small explanatory visual when they materially improve understanding.
Link only inspected sources and existing artifacts. Report unknown facts without inventing them.

Keep the reply short while retaining each outstanding decision and the facts needed to make it.
