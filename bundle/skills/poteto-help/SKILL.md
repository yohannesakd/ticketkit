---
name: poteto-help
description: "Answer questions about portable pstack setup, skills, playbooks, and runtime requirements."
disable-model-invocation: true
---

# Poteto help

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Answer questions about the installed portable pstack skills.
Help questions are read-only. A request to perform work starts the relevant skill or playbook.

1. Identify whether the user needs setup, task routing, troubleshooting, or customization.
2. Read [the runtime instructions](../poteto-mode/references/runtime.md) for runtime differences.
3. Read [the playbook index](../poteto-mode/references/playbooks.md) before recommending a workflow.
4. Read the recommended skill before describing its behavior.
5. Check installed files or configuration only when the answer depends on them.
6. Distinguish installed files, validated commands, available capabilities, and tested workflows.

Use the skill syntax advertised by the current runtime.
Codex commonly exposes `$skill-name`. Claude Code commonly exposes `/skill-name`.
In T3 Code, use its skill picker or name the skill in the request.
Do not promise persistent modes or recurring execution without an available runtime mechanism.

Model configuration is optional. Missing configuration means inherited models, not an unavailable hardcoded model.
Use [setup-pstack](../setup-pstack/SKILL.md) when the user wants different role models or effort.
Use [in-your-own-words](../in-your-own-words/SKILL.md) to restate a goal and [sharpen](../sharpen/SKILL.md) to deepen a prompt.
Use [ketchup](../ketchup/SKILL.md) for progress and outstanding decisions within the current conversation.
Use [ketchup-video](../ketchup-video/SKILL.md) when the user asks for that catch-up as a video.
Use [create-verification-skill](../create-verification-skill/SKILL.md) when a project needs a repeatable real-product check.
For a material invariant or event-ordering bug, consider [create-formal-verification-skill](../create-formal-verification-skill/SKILL.md).
When covered code has changed, use [maintain-formal-verification-skill](../maintain-formal-verification-skill/SKILL.md) to reconcile coverage before trusting a pass.
Use [statechart](../statechart/SKILL.md) to draw TLA+ results and numbered invariant-failure paths.

Give a short answer and at most one example request.
Link the installed file that supports the answer.
For task wording, use [prompting](references/prompting.md) and [recipes](references/recipes.md).
