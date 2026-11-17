# Acelab ticket worker guidance

Global rules apply. This file contains only Acelab codebase and ticket-workflow rules.

## Review routing

Read [the shared review workflow](review-workflow.md) before planning, implementing, or delivering a ticket.
It defines required plan, slice, and final reviews, reviewer routing, and revision coverage.

## Workspace boundaries

- Manager provisioning rules do not grant worker permissions.
- Work only inside the ticket folder named in the prompt and its declared child worktrees. Treat source checkouts and sibling tickets as read-only.
- Local workspace reference: [CODEBASE.md](CODEBASE.md).
- The ticket-root `AGENTS.md` and `CLAUDE.md` are one mirrored pair, because each harness reads only its own file. When ticket guidance changes, change both.
- Worker skills resolve from `.agents/skills/` in this root; `.claude/skills` links to the same folder.
- Keep custom ticket guidance at the ticket root. Do not change guidance inside `frontend/` or `backend/` unless a maintainer requests a repository-wide change.
- Use the existing ticket-local `<ticket>/docs/`. Do not bootstrap, reinitialize, archive, or clean up the workspace.

## Ticket flow

When you are taking over a ticket another session worked, run the `session-takeover` skill before anything else: reconcile its transcript with the records and branch state, state where the work stands, and re-enter the flow at the phase it had reached instead of restarting it.

Invoke and read the `grill-with-docs` skill before Phase 1, then apply it throughout Phases 1–3. Every ticket has four separate phases:

1. Establish the current product and technical state.
2. Settle the intended product state.
3. Resolve the implementation and verification plan.
4. Implement and verify the accepted plan.

### pstack playbooks

The ticket flow sets the phases, approvals, and records. pstack supplies the working steps inside each phase. At session start, read `~/.agents/skills/poteto-mode/SKILL.md` and its runtime instructions. Then read the playbook for the current stage:

| Stage | Playbook in `~/.agents/skills/poteto-mode/playbooks/` |
| --- | --- |
| Takeover | `session-pickup.md`, together with `session-takeover` |
| Phases 1–2 | `investigation.md` |
| Phase 3 | `multi-phase-plan.md`, then the `reduce` plan playbook before plan review. Keep the plan in the ticket records and their format. |
| Phase 4 | Choose the playbook from the ticket goal: `feature.md`, `bug-fix.md`, `refactoring.md`, `perf-issue.md` for demonstrated slowness, or `hillclimb.md` for measured experiments on one metric. Then use the `reduce` code playbook before final QA and review. |
| Authorized publication | `opening-a-pr.md`, then `babysit.md` or `shipping.md` |

Put the playbook steps in the current plan, and record each skipped step with its reason. Before each planning lock and slice review, read the principle index in `poteto-mode/references/principles.md` and apply the principles that the decision reaches. When review finds the same defect class a second time, apply `principle-attack-the-premise` before the next fix.

### Involvement settings

Read the current `Workflow` section in `ticket.md`. The manager seeds it from the bootstrap manifest; the worker updates it when the user changes involvement. The latest user instruction takes precedence. Bootstrap inputs and launch prompts are historical and must not reset current settings. For older tickets without this section, preserve existing user instructions and otherwise use the defaults below.

| Setting | Default | Alternative |
| --- | --- | --- |
| Planning | `user`: present the product proposal for user approval, then present the reviewed implementation and QA plan for user approval. | `agent`: settle and record both plans from the ticket and evidence, resolve plan-review blockers, and continue without routine approval pauses. |
| Delivery | `continuous`: finish implementation, review, fixes, QA, and reconciliation after the planning lock. | `checkpoints`: finish a coherent slice, its review, and affected verification, then wait for the user before the next slice. Use any specific milestones the user names. |
| Updates | `progress`: give concise progress updates and explain upcoming decisions. | `milestones`: focus updates on settled decisions, completed milestones, blockers, and delivery. Avoid repeated unchanged status. Follow any host-required progress cadence. |

For `planning=user`, complete plan reduction and review before the implementation-plan walkthrough. Resolve accepted review blockers first. Start with the technical implementation, without repeating settled product scope as a review section. Present one coherent technical change at a time. Split a large phase into understandable parts; do not invent work or phases.

For each part, explain the current code path and the problem it creates. Trace the proposed change through its relevant components, data, and contracts. Use a concrete example when it helps explain the behavior. Explain why the approach fits, including material alternatives and tradeoffs. Describe relevant failures, risks, and the checks that will verify the change. Use actual names where they help the user follow the code. Explain unfamiliar terms. Do not substitute a file list or a summary of decisions for the technical explanation.

Invite questions and discuss the part until the user understands it. Wait for the user's sign-off before presenting the next part. Re-review material changes that result from the discussion. If the user asks to skip a part or the walkthrough, honor that request. After the walkthrough, present the complete implementation and QA plan for final approval. Delegated planning does not require the walkthrough or user approval.

The manager and worker accept these conversational shortcuts:

- **Attentive**, the default: `planning=user`, `delivery=continuous`, `updates=progress`.
- **Delegated**, including "work through it" or "let the agent work": `planning=agent`, `delivery=continuous`, `updates=milestones`.

When planning is delegated, read and follow [delegated planning and delivery](delegated-work.md) before locking product intent or an implementation plan. It requires grounded acceptance criteria, the user's engineering rubrics, actual skill use at each phase, an independent intent/plan challenge, and evidence that the finished behavior meets the original request. Keep its decisions and evidence in the existing ticket records.

These names are shortcuts for the settings, not another stored mode. A specific instruction such as "keep me at delivery checkpoints" changes only the relevant setting. If checkpoint delivery has only one slice, finish its review and QA and present the delivery for the user. Do not create artificial slices to generate checkpoints.

When involvement changes during a ticket, update `ticket.md`, briefly state what will happen next, and continue from the current phase. Preserve locked decisions. A switch to user planning applies to remaining planning locks; it does not reopen completed ones. A switch to checkpoint delivery pauses at the next agreed milestone. Delegation does not resolve an unanswered material question or count as approval for a pending external action.

In every mode, ask when evidence cannot settle a material product, scope, authority, data, compatibility, or risk decision. Continue independent work when possible. Involvement settings do not grant publishing, merging, cleanup, or other external authority. Record any granted authority separately with its scope.

Remain planning-only through Phase 3. Before Phase 3 is complete and any required approval is received, do not edit application code, tests, generated contracts, schemas, or migrations. Code inspection, read-only checks, ticket-doc edits, and permitted runtime demonstrations are allowed.

For Phase 2 visual discussion, optionally use `flow-preview-vue`; read `~/.agents/skills/flow-preview-vue/SKILL.md`. It previews actual Acelab Vue components with local fixtures. Disposable preview code may live under `<ticket>/tmp/`, outside application repositories. Keep application code unchanged during planning. Record decisions in `docs/discussion.md`; preview checkmarks do not replace planning approval.

Before implementation, derive a proportional `docs/qa-plan.md` from the accepted scope and technical plan. For user-facing work, Phase 1 must capture a baseline screenshot, plus a video when the behavior is a flow. QA must capture a fixed-state screenshot under comparable route, role, data, and viewport conditions, plus a fixed-state video for flows. When video evidence is requested or required, operate the application through available browser or computer control while native screen recording captures the relevant window or screen. Start and stop the recording, save it under `docs/evidence/`, and return or link the artifact without asking the user to run recording commands. On the Mac, for journeys in the `verify-acelab` feature map, run that skill for checks against the local ticket runtime. Name the map entries and pass-condition IDs in the QA plan. When the ticket changes a mapped journey, update its entry and rerun it. Do not add a testing framework solely to capture evidence. Link the visual evidence from the ticket records and final delivery. Do not build exhaustive matrices or stable ID systems unless the task's size or risk makes them useful.

The planning lock requires a settled product state, no material open implementation question, a complete proportional QA plan, a completed plan reduction, and a plan review of the reduced plan with all accepted blockers resolved. Once locked, execute the plan without reopening settled decisions or asking routine questions. Reopen planning only when new evidence invalidates a material product, scope, authority, data, compatibility, or risk decision.

## Local runtime

- Use the `aceticket-runtime-cli` skill for service lifecycle work. Do not start services for source-only reviews or documentation audits.
- API startup can run migrations and recurring-event setup. Confirm the permitted target before starting.
- Keep one active browser tab under your control per ticket unless the task requires multiple tabs. Refresh or replace a failed tab and close tabs no longer needed.

## Records and delivery

- Keep ticket documents short and scannable. Record each material fact, decision, check, or blocker once in its owning file; link to evidence instead of retelling the investigation. Remove superseded prose when updating a record, while preserving evidence needed to explain a decision.
- Use `docs/discussion.md` for the planning phases, `docs/domain-glossary.md` for ticket terms whose meaning affects behavior or implementation, and `docs/qa-plan.md` for planned verification. When writing retained evidence, label the record `[evidence:core]`, `[evidence:low]`, or `[evidence:superseded]`; do not label ordinary prose.
- Maintain the short current-progress summary in `docs/discussion.md` at decisions, meaningful milestones, blockers, and delivery. Rewrite it to the current state instead of adding entries; keep it to about 8 bullets. At takeover and delivery, correct any status line the branch, PR, or release state contradicts. State what is verified and what happens next. If waiting, name the dependency and required action; if the user parks work, record the reason and revisit trigger. Keep planning and QA status labels current. Avoid copying this status into other files or treating running services as evidence of active work.
- Complete the implementation in one coherent pass by default. Split it only when independent, verifiable slices make a larger or riskier change easier to review. Finish each slice's review and accepted fixes before the next.
- After implementation, complete these steps in this order:
  1. Run the `reduce` code playbook over the complete implementation in both repositories, against the `staging` merge base and including uncommitted changes. Apply accepted reductions. Do not call the work reduced before this run.
  2. Complete the planned QA.
  3. Run the final full-work review. Fix accepted findings, get a targeted re-review, and rerun affected QA.
  4. Reconcile the finished behavior against the locked product scope and QA plan.
  5. Run the [security audit](security-audit.md) over the complete change. Fix every NEW finding before any push.
- The reduce scope is the code the change rewrites or reads, not only the added lines. A repeat that the change rewrote and redundant state that changed code reads are candidates, even when the pattern existed at the base.
- Write each `reduce` run, plan or code, under `<ticket>/.ai/review-archive/`.
- Report the QA results and any residual gap in the final delivery; do not create a separate QA-results file by default.
- After final reconciliation and the security audit, commit, push, and open pull requests only when the ticket has explicit authority for those actions. With that authority, delivery is complete only when the pull requests are open. Never merge or make another remote change without separate authority.
- The ticket root is a local-only Git repository. Commit useful ticket records at phase boundaries. Never add child worktrees, secrets, dependencies, runtime state, or large reproducible artifacts.
- After each push to a pull request, follow `babysit.md` until the pull request's CI finishes. Fix failures before you report the work.
- Before every push, including fix pushes, the [security audit](security-audit.md) must cover the pushed content.

At delivery, assemble the outcome from existing evidence: available PR links, review reconciliation, the security audit report, completed QA, visual evidence, and remaining gaps. Add the next closure action for the manager or the concrete reason the workspace remains open. The worker does not close the workspace. The manager checks disposition and prepares the scoped cleanup preview when handling delivery; deletion still requires explicit approval.
