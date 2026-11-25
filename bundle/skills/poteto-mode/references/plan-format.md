# Plan format

Use this format when running the bundled plan checker.
The checker validates completeness. It does not prove that the proposed design or verification is adequate.

Required sections are Goal, Scope, Phases, Verification, and Risks.
Each phase is a level-three heading inside Phases.
Each phase supplies these fields with concrete values:

- `Boundary: local`, `boundary-sensitive`, or `high-risk`.
- `Dependencies: ...`.
- `Files: ...`.
- `Build: ...`.
- `Visible result: ...`.
- `Verify: ...`.

High-risk phases also supply Failure, Recovery, and Rollback fields.
Keep one field per line. Use `Dependencies: None` when the phase has no dependencies.
Name real files and commands before delivering the plan.
A phase that cannot be verified records the missing prerequisite and how that evidence will be obtained.
Performance checks apply only when performance requirements or observed risk justify them.
No fixed worker count, model, scheduler, or forge is required by the format.

Run `node <poteto-mode-directory>/scripts/check-plan.mjs <plan.md>`.
