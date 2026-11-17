# Delegated planning and delivery

Use this when `Planning: agent` or the user otherwise delegates planning. The worker must establish why the proposed work meets the user's intent before locking the plan. Delegation changes who makes the planning decisions; all four phases, relevant skills, evidence requirements, and authority limits still apply.

## Establish intent

Read the exact request, relevant conversation and corrections, ticket records, and active guidance. Use registered predecessor history through `session-takeover` when continuing another session. Do not infer preferences from unrelated tickets or claim to know unstated preferences.

In the existing `docs/discussion.md` intended-behavior section, state the problem, who experiences it, the outcome the user wants, observable acceptance criteria, and relevant constraints and non-goals. Distinguish explicit requirements from evidence-backed inferences. For user-facing changes, include the expected journey and relevant interaction or visual expectations, not just API or code behavior.

Before choosing an implementation, compare that intent with the current behavior. Check whether the problem requires a code change, a configuration or operational correction, or no change. Demonstrate an existing solution when it already satisfies the request. Ask a focused question when a missing preference or conflicting requirement would materially change the result; do not turn an assumption into an approved requirement merely to keep moving.

## Challenge the plan

Apply the active user and repository engineering guidance and the actual `batch-full-stack-plan-review` rubrics. Read its shared review contract, simplicity/placement, and QA references, plus specialist references for the boundaries reached. Challenge the proposal against these questions:

- Does each material change serve the intended outcome, and does the plan cover every accepted behavior? What evidence connects the request, proposed behavior, and QA check?
- Is the underlying problem established? Would an existing capability or a smaller change solve it?
- Are the cases practically reachable, the constraints real, and the responsibilities at their authoritative owners? Are assumptions supported by actual callers and state transitions?
- Does added structure earn its cost? Complete an intended replacement across affected callers and records.
- Would the result make sense in the user's real workflow, including relevant interaction quality and consistency with the product? What could make technically correct work still fail the request?
- Does verification prove that result at the boundary it reaches? A build, mock, or clean review alone cannot prove an interaction or durable side effect.

Record only material decisions, rejected alternatives that explain the chosen approach, and remaining questions in the existing discussion. Keep the depth proportional to scope and consequences. Do not invent objections, alternatives, scores, or a second plan ledger.

## Use the skills at the phase that needs them

Read and apply the relevant skill when its phase starts. Naming a skill in the plan is not evidence that its work happened.

| Phase | Required work and tools |
| --- | --- |
| 1. Current state | Use `grill-with-docs` to ground the request in code and observed behavior. When permitted runtime evidence is needed, use `aceticket-runtime-cli` for ticket services and browser/computer tools for the actual journey and baseline evidence. |
| 2. Intended state | Use `grill-with-docs` to challenge the proposed behavior against the intent above. Resolve material ambiguity before locking it; use relevant design skills when the task requires design work. |
| 3. Implementation and QA plan | Continue `grill-with-docs` to settle implementation-relevant decisions and record the technical and QA plan. Run the `reduce` plan playbook and apply accepted reductions. Run `batch-full-stack-plan-review` against the request, current source, proposed behavior, reduced plan, and QA plan. Resolve its accepted blockers. Then run the independent intent and plan challenge below before locking implementation. |
| 4. Delivery | Apply the relevant language, framework, design, and selector skills to the work they govern. Use the shared review routing for independent implementation review. Run the `reduce` code playbook on the complete implementation before final QA. Execute the planned checks with the actual runtime, browser, API, or other tools needed to prove the outcome. |

Manager provisioning and closure remain manager work. Reuse the prepared workspace and existing tools. Do not install new infrastructure or add a framework merely to show that a phase was performed.

Use existing phase records to retain the relevant review output, commands/results, and artifacts. For guidance-only skills, apply their rules to the decisions they govern. Do not report a required operation as completed from a plan to run it or a claim that the skill was used.

Before the implementation lock, obtain one challenge from a reviewer whose model differs from the worker's model. Route it through the [shared review workflow](review-workflow.md): T3 orchestration in T3 Code, or `model-bridge` in a standalone harness. Give it the exact request and relevant user corrections, current evidence, active guidance, and plan/QA paths. Have it apply the plan-review rubrics and challenge intent, omissions, unnecessary complexity, and whether the proposed result would meet the acceptance criteria. Include the ticket record root in its readable scope. Let it assess the original sources before considering the worker's verdict; a summary of the plan is not a substitute for the user's request. This is one focused independent challenge, not a second formal plan audit or another set of specialist agents.

Reconcile findings against evidence, fix accepted blockers, and recheck affected decisions in a new round with the same reviewer model. Record the plan-review synthesis link, independent reviewer/session reference, outcome, and any material reconciliation in the existing discussion. The worker may lock the plan only when intent is supported, material questions are settled, both reviews have no unresolved accepted blockers, and QA can distinguish success from failure. A review result is not user approval; explicit delegation supplies the planning authority. If a required skill or reviewer is unavailable, report the blocked gate and continue only independent work that is still permitted.

## Prove the outcome before declaring completion

Re-read the original request and user corrections alongside the acceptance criteria. Walk the completed behavior as the intended user would, using the relevant roles, data, and conditions. Compare baseline and finished evidence where required. Check usability and product consistency as well as functional correctness when the task reaches them. Investigate an observed mismatch even when the planned tests pass; reopen planning only if resolving it changes a material settled decision.

Link each accepted outcome to an actual check or artifact in the existing QA record or final delivery. Distinguish passed, failed, blocked, and unverified checks. Required missing proof keeps completion blocked; incidental limitations should be reported without inventing a new gate. Do not weaken acceptance criteria to fit the implementation, quietly defer an unmet requirement, or claim satisfaction from code volume, completed tasks, a build, or a reviewer verdict.

The delivery should explain the achieved outcome, why the chosen scope was sufficient, the evidence, and any residual gap or decision. Preserve the shared completion and closure requirements. User satisfaction remains a judgment for the user; the worker supplies grounded intent, critical decisions, and observable results for that judgment.
