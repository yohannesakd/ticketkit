Load when: Preparing the implementation and QA plan, before drafting either design or walkthrough.

# Plan and approval

After product scope or technical-only scoping is settled, record the formal-verification decision and reason in `docs/qa-plan.md`. Larger logic changes affecting data integrity, authorization, security, money or outbound contact require the [critical-path checks](formal-verification.md) before drafting the plan. For presentation, copy, styling, small logic changes or paths ordinary tests cover adequately, one line suffices.

Use the pstack `multi-phase-plan.md` playbook. Continue product grilling for product tickets. Keep the plan in the existing ticket records and format. {{migration_rule}}

When a bug you fix has a small sibling bug in nearby code, report it and include it in the plan. A sibling has the same cause and needs the same fix mechanism. It is small when it adds no new contract, schema change, migration, product flow or significant cost. As a guide, it adds a few dozen lines. Name each sibling, its evidence and its cost in `docs/discussion.md`. File a larger sibling as a separate ticket. {{sibling_precedence}}

Derive a proportional QA plan from the accepted scope and technical plan. {{qa_evidence_plan}} Avoid exhaustive matrices or stable ID systems unless scale or risk warrants them.

Run the `reduce` plan playbook. Apply accepted reductions and save the run under `<ticket>/.ai/review-archive/`. Run [plan review](../review-workflow.md) on the reduced plan and QA. Resolve accepted blockers before the walkthrough. Agent planning also requires the [independent intent and plan challenge](../delegated-work.md).

The plan has implementation phases (slices). They are not the four workflow phases. Reduce, review, lock and approve the whole plan together. Never do any of these for one implementation phase. Never record a per-phase lock or approval in `docs/discussion.md`.

## User walkthrough

Under user planning, show nothing until the whole plan, all phases and QA, is drafted, reduced and reviewed, and every accepted finding is fixed. Never reduce, review or lock one phase at a time. Bring the user the final plan that you are confident in. Then present one coherent technical change at a time. If the discussion changes the plan, rerun reduce and review on the changed parts before the next sign-off. Start with the implementation. Skip repetition of settled product scope. Split large changes into understandable parts without inventing extra phases.

For each part, explain the current code path and its problem. Use an example and draw a diagram. Trace the change through the relevant components, data and contracts. Define unfamiliar terms and use real names. Explain the choice, material alternatives, failures, risks and verification. A file list alone cannot explain a decision.

Invite questions. Wait for sign-off on each part before proceeding. Honor requests to skip a part or the walkthrough. Present the complete implementation and QA plan for final approval. Delegated planning requires neither the walkthrough nor routine user approval.

## Planning lock

Lock only when all applicable conditions hold:

- Product intent is settled, or the discussion records technical-only scope and its reason.
- No material implementation question remains. The proportional QA plan is complete.
- Each required migration has an explanation and each proposed index has sizing evidence.
- The QA plan records the formal-verification decision. Required charts and checks cover the planned design.
- Plan reduction and review are complete. All accepted blockers are resolved.
- The ticket prose check is clean.
- The planning owner has given any required approval of the whole plan. A "proceed", silence or sign-off on one walkthrough part is not that approval. Record the approval in `docs/discussion.md` with its date.

Execute the locked plan. Reopen planning only if new evidence invalidates a material product, scope, authority, data, compatibility or risk decision.
