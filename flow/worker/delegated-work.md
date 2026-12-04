# Delegated planning and delivery

When the user delegates planning, establish intent and challenge the plan before locking it. Use the existing ticket records.

## Ground acceptance criteria

Read the exact request, corrections, active guidance and ticket history. Use verified predecessor history on takeover. Never infer preferences from unrelated tickets. In the discussion, identify the affected user, problem, intended outcome, observable criteria, constraints and non-goals. Separate explicit requirements from supported inferences. Include the real journey, interactions and visual expectations when relevant. For technical-only work, specify the problem, affected boundary and unchanged behavior.

Compare intent with current behavior. Consider an operational or configuration correction, a smaller change, or an existing solution. Demonstrate existing behavior if it already meets the request. Ask about conflicting requirements or missing preferences that would materially change the outcome.

## Apply the engineering rubrics

Apply the active guidance, and open `{{skills_dir}}/poteto-mode/references/principles.md` when a decision needs it. Do not load the heavy review rubrics in the worker. Give their paths to the independent reviewer. Trace each material change and check to an accepted outcome. Test assumptions against real callers, reachable states, constraints and owners. Justify added complexity. Complete replacements across callers and records. Check usability and product consistency. Verify interactions and durable effects at the boundary reached.

Apply each required skill in its phase. For design, language, framework and selector work, apply the relevant specialist skills. Keep consequential decisions, alternatives, questions, review output, commands, results and artifacts in existing records. Reuse the prepared tools. Do not add infrastructure, scores or another ledger to demonstrate compliance.

## Obtain an independent challenge

Fold the intent and plan challenge into the single plan review of the [review workflow](review-workflow.md). For substantial work, the plan panel covers it. For smaller work, the one plan review covers it. Do not run a second plan review only for the challenge. Use a different model from the implementer. Prepare an isolated snapshot as [Review isolation](review-workflow.md#review-isolation) describes, so that the reviewer sees the locked spec, the plan, the QA plan, clean repository trees and the [scope fence and blocker bar](review-workflow.md#scope-fence-and-blocker-bar) without worker chatter. Have the reviewer challenge intent, omissions, complexity and acceptance criteria. Do not block on unrelated code or on rare retryable or cosmetic races.

Reconcile findings against evidence. Fix accepted blockers and recheck affected decisions in a new round with the same reviewer model. Record the plan-review synthesis link, session, outcome and material reconciliation. Lock only when intent is supported, questions are settled, accepted blockers are cleared and QA distinguishes success from failure. Delegation supplies planning authority. If a required skill or reviewer is unavailable, report the blocked gate and continue only permitted independent work.

## Prove the result

Re-read the request and corrections. Walk the actual behavior with the intended roles, data and conditions. Investigate mismatches even after passing tests. Link each accepted outcome to actual evidence. Distinguish passed, failed, blocked and unverified checks. Missing required proof blocks completion. Report incidental limits separately. Keep criteria intact and disclose unmet requirements. Explain why the delivered scope suffices and what remains for the user to judge.
