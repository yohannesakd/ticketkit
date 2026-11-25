# Principle index

Each entry gives the situation and the rule. Read the linked file for a principle that you apply.

## Design

- [principle-foundational-thinking](../../principle-foundational-thinking/SKILL.md): Before writing logic. Choose core types, data shapes, and their owners first.
- [principle-model-the-domain](../../principle-model-the-domain/SKILL.md): Stateful logic branches a lot or repeats a shape assumption. Put the states in one structure.
- [principle-redesign-from-first-principles](../../principle-redesign-from-first-principles/SKILL.md): A new requirement must fit an existing design. Design as if the requirement was there from the start.
- [principle-exhaust-the-design-space](../../principle-exhaust-the-design-space/SKILL.md): An interaction or structure has no precedent in the codebase. Compare two or three candidates before committing.
- [principle-experience-first](../../principle-experience-first/SKILL.md): A product decision affects the user experience. Choose the better experience over the easier implementation.
- [principle-boundary-discipline](../../principle-boundary-discipline/SKILL.md): Validation, error handling, or an adapter is added. Guard at system boundaries and trust internal types.
- [principle-type-system-discipline](../../principle-type-system-discipline/SKILL.md): Types or signatures are designed or reviewed. Make illegal states unrepresentable.
- [principle-make-operations-idempotent](../../principle-make-operations-idempotent/SKILL.md): A command or step can run again after a crash or retry. Converge to the same end state.
- [principle-separate-before-serializing-shared-state](../../principle-separate-before-serializing-shared-state/SKILL.md): Concurrent actors can write the same file, branch, key, or state. Remove the sharing before adding coordination.

## Structure and cleanup

- [principle-laziness-protocol](../../principle-laziness-protocol/SKILL.md): A diff grows, or an abstraction or layer looks tempting. Prefer deletion and the smallest change.
- [principle-subtract-before-you-add](../../principle-subtract-before-you-add/SKILL.md): An addition, refactor, or rewrite starts. Remove dead and redundant code first.
- [principle-minimize-reader-load](../../principle-minimize-reader-load/SKILL.md): Code is hard to trace. Collapse one-caller wrappers and reduce hidden state.
- [principle-migrate-callers-then-delete-legacy-apis](../../principle-migrate-callers-then-delete-legacy-apis/SKILL.md): A new internal API replaces one that still has callers. Migrate the callers and delete the old API in the same change.
- [principle-outcome-oriented-execution](../../principle-outcome-oriented-execution/SKILL.md): A planned migration must reach its intended end state. Do not keep temporary compatibility code.

## Verification

- [principle-prove-it-works](../../principle-prove-it-works/SKILL.md): A task is about to be reported as done. Check the real artifact, not a proxy.
- [principle-fix-root-causes](../../principle-fix-root-causes/SKILL.md): Debugging. Fix the first incorrect operation, not its symptom.
- [principle-attack-the-premise](../../principle-attack-the-premise/SKILL.md): Repeated fixes fail at the same boundary. State and test the premise they share.
- [principle-test-behavior-not-implementation](../../principle-test-behavior-not-implementation/SKILL.md): A test is written, changed, or kept. Check observable behavior.
- [principle-explain-the-number](../../principle-explain-the-number/SKILL.md): A performance or evaluation result will drive a decision. State its decision, limits, and evidence.

## Execution

- [principle-sequence-verifiable-units](../../principle-sequence-verifiable-units/SKILL.md): Work has several steps, or commits and PRs form a stack. End each unit in a state that a check can verify.
- [principle-build-the-lever](../../principle-build-the-lever/SKILL.md): Repeated or substantial work may need a reusable tool. Build the tool that does or proves the work.
- [principle-encode-lessons-in-structure](../../principle-encode-lessons-in-structure/SKILL.md): The same instruction or correction appears a second time. Encode it as a check, flag, or script.
- [principle-guard-the-context-window](../../principle-guard-the-context-window/SKILL.md): Large inputs or outputs crowd the working context. Search before reading, and keep summaries, not raw payloads.
- [principle-never-block-on-the-human](../../principle-never-block-on-the-human/SKILL.md): A question about reversible work would stop progress. Proceed within the authorization and report the result.
