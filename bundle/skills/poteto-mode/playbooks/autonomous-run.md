# Autonomous run

Continue an authorized task until a checkable completion condition is met.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

1. State the completion condition, scope, and evidence before the first iteration.
2. Choose supported in-turn waits for active work and an available authorized host watcher for event-driven continuation.
3. Create a persistent schedule only when the user requests or explicitly authorizes recurring work.
4. If persistence is unavailable, disclose the limit and keep a concrete resume record.
5. For each iteration, make the smallest justified change and verify its result.
   End each iteration in a state that a check can verify: [principle-sequence-verifiable-units](../../principle-sequence-verifiable-units/SKILL.md).
6. Log consequential decisions and checkpoints through show-me-your-work.
7. Keep unrelated discoveries as follow-ups unless the requested change cannot work without them.
8. Stop at completion, explicit cancellation, or a demonstrated external dependency that prevents progress.
   Do not stop to ask about reversible work within the authorization: [principle-never-block-on-the-human](../../principle-never-block-on-the-human/SKILL.md).

Report the result, required evidence, and material limitations.
