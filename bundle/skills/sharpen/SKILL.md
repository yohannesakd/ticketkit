---
name: sharpen
description: "Deepen a task without expanding its scope, then rewrite its prompt, when the user asks for sharpen."
disable-model-invocation: true
---

# Sharpen a prompt

Use the supplied task or current conversation to produce a deeper version of the task.

1. Explain what a skilled professional would add to the approach within the same scope.
2. Identify the original source material they would inspect.
3. Name the specific methods and tools they would use.
4. State the external evidence that would establish success.
5. Rewrite the prompt to request that work.
6. Make the prompt ask the agent to prototype each choice that an experiment can settle, and to recommend an option from the result.
   Leave product and preference choices for the user.

Return the rewritten prompt without executing it.
