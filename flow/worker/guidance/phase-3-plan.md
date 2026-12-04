Load when: Preparing the implementation and QA plan, before drafting either design or walkthrough.

# Plan and approval

After product scope or technical-only scoping is settled, record the formal-verification decision and reason in `docs/qa-plan.md`. Larger logic changes affecting data integrity, authorization, security, money or outbound contact require the [critical-path checks](formal-verification.md) before drafting the plan. For presentation, copy, styling, small logic changes or paths ordinary tests cover adequately, one line suffices.

Use the pstack `multi-phase-plan.md` playbook. Continue product grilling for product tickets. Write the technical plan in `docs/implementation-plan.md`, with each implementation phase as a level-three heading under `## Phases`. Keep running decisions and progress in `docs/discussion.md`. The review snapshot reads the plan file and leaves the discussion out. {{migration_rule}}

When a bug you fix has a small sibling bug in the exact code you already change, report it and include it in the plan. A sibling has the same cause and needs the same fix mechanism. It is small when it adds no new contract, schema change, migration, product flow or significant cost. As a guide, it adds a few dozen lines. Name each sibling, its evidence and its cost in `docs/discussion.md`. Do not search unrelated files for siblings. Ignore unrelated pre-existing bugs, or file a larger sibling as a separate ticket. {{sibling_precedence}}

Derive a proportional QA plan from the accepted scope and technical plan. {{qa_evidence_plan}} Avoid exhaustive matrices or stable ID systems unless scale or risk warrants them.

Run the full multi-agent `reduce` plan playbook only for big or substantial changes. Apply accepted reductions and save the run under `<ticket>/.ai/review-archive/`. For a smaller bug fix or a light change across a few files, check the plan yourself for redundant steps instead. Then run one plan review: the [plan panel](../review-workflow.md#panel-review-for-substantial-work) for substantial work, or one [plan review](../review-workflow.md#required-checkpoints) for smaller work. Apply the [scope fence and blocker bar](../review-workflow.md#scope-fence-and-blocker-bar). Reject out-of-scope and rare-race findings instead of growing the plan. Resolve only accepted real blockers before the walkthrough. Under agent planning, that review includes the [intent and plan challenge](../delegated-work.md).

The plan has implementation phases (slices). They are not the four workflow phases. Reduce, review, lock and approve the whole plan together. Never do any of these for one implementation phase. Never record a per-phase lock or approval in `docs/discussion.md`.

## User walkthrough

Under user planning, show nothing until the whole plan, all phases and QA, is drafted, reduced when that applies and reviewed, and every accepted real blocker is fixed. Never reduce, review or lock one phase at a time. Bring the user the final plan that you are confident in.

By default, present one walkthrough of the whole plan with a clear visual. Start with the implementation and skip repetition of settled product scope. Explain the current code path and its problem. Trace the change through the relevant components, data and contracts with real names and an example. Include a diagram. State the main choice, material alternatives, risks and the QA plan. Define unfamiliar terms. A file list alone cannot explain a decision.

Split the walkthrough into parts, and wait for sign-off on each part, only for a very large change across several boundaries or when the user asks. Honor requests to skip the walkthrough. If the discussion changes the plan materially, rerun review on the changed parts before the lock. Present the complete implementation and QA plan for final approval. Delegated planning requires neither the walkthrough nor routine user approval.

## Planning lock

Lock only when all applicable conditions hold:

- Product intent is settled, or the discussion records technical-only scope and its reason.
- No material implementation question remains. The proportional QA plan is complete.
- Each required migration has an explanation and each proposed index has sizing evidence.
- The QA plan records the formal-verification decision. Required charts and checks cover the planned design.
- Plan reduction, when it applies, and review are complete. All accepted real blockers are resolved.
- The planning owner has given any required approval of the whole plan. A "proceed", silence or sign-off on one walkthrough part is not that approval. Record the approval in `docs/discussion.md` with its date.

Execute the locked plan. Reopen planning only if new evidence invalidates a material product, scope, authority, data, compatibility or risk decision.
