---
name: full-stack-code-review
description: Review one coherent frontend/backend change using suggested rubrics and independent exploration of its behavior and dependencies. Report confirmed defects, their baseline attribution and stage impact, and optional improvements separately. Use batch-full-stack-review for stage-aware audits or multiple behavior sections.
---

# Full-stack code review

Review one coherent behavior across frontend (FE) and backend (BE), including unchanged counterparts needed to trace the contract. The coordinator owns scope, evidence, and the final judgment. Use `batch-full-stack-review` for several behavior sections or a formal stage audit. Invocation is read-only review, not implementation permission.

## Start with the reached flow

Read the [shared review contract](references/review-contract.md), the request, and repository guidance for the affected paths. Establish the flow, both repository roots where applicable, intended behavior, exact baseline, current stage, and permitted checks. Infer a paired root only from workspace or caller evidence. If a missing baseline or boundary materially limits the result, name that limit and continue the independent inspection.

Apply the shared contract's scope fence and blocker bar. Stay inside the changed flow and its direct callers/contracts. Read outside code only to verify how this change interacts with it. Never block on pre-existing unrelated code, rare retryable errors, or minor recoverable UI/order races. Weigh user pain against diff cost on every finding. The sections below organize outcomes and records, not a mandatory exploration sequence.

Use the request and a first source/diff pass to determine which references are needed:

- [Full-stack rubric](references/full-stack-rubric.md): when paired contract or reconciliation questions need detail.
- [Backend rubric](references/backend-rubric.md): reached API, authorization, service, persistence, job, integration, or migration topics.
- [Frontend rubric](references/frontend-nuxt-vue-rubric.md): reached rendering, state, template, browser, or client topics. Establish the actual framework/version; use its repository guidance when it is not Nuxt/Vue.
- [Simplicity and placement](references/simplicity-and-placement.md): a material question about ownership, duplication, abstraction, or defensive code.
- [Testing and verification](references/testing-and-verification.md): judging coverage or choosing a permitted check beyond source inspection.
- [Report format](references/report-format.md): durable reports, re-review history, or exhaustive coverage.

Read relevant rubric suggestions as the investigation reaches their topics, including unchanged boundaries. Do not preload unrelated specialist rubrics or require a report template for a short response-only review. Prior reviews are leads to verify, not proof. Assess document issues by their actual impact under the shared contract.

## Choose depth and records

Accept ordinary-language input: flow and roots, baseline, intended change, current stage, approved unfinished work, optional focus, permitted local checks, output preference, and any requested independent pass.

- **Focused (default):** trace the coherent flow, verify candidate findings, and report direct source evidence and material gaps. No hunk IDs, formal capture ledger, or separate evidence file is required.
- **Thorough:** add a targeted completeness pass over reached boundaries, changed files, and unchanged paired contracts. Keep records proportional.
- **Exhaustive or explicitly formal:** retain a fixed capture and evidence ledger, assign stable hunk and decision IDs, and account for assessed, excluded, deferred, unclassified, and unverified scope. Bound additional search passes and state any remaining gaps.

Depth changes coverage, not the blocker threshold. User focus adds emphasis without limiting other useful investigation or observations. Response-only output is the default; write a durable report when requested. A request to save a focused report does not automatically make it exhaustive.

For a saved report or reviewer packet, use one named run directory in the review
archive described in the shared contract. Honor an explicit output path during
the review; if it is among source or ordinary docs, archive the completed run
and update links to it. Keep response-only reviews free of generated files.

## Inspect the composed change

Resolve exact baseline and current HEAD for each root and inspect worktree status. Inspect literal baseline-to-HEAD, staged, unstaged, and relevant untracked changes, then judge their composed current behavior. Keep the observed behavior baseline distinct from the Git comparison. Do not alter Git state to manufacture a clean baseline.

Use the hunks together with the affected files as starting evidence. Open the
files for context around the changed behavior, including unchanged code; choose
the reading depth and further exploration under the shared contract. Keep
complete file contents accessible even when only selected passages enter context.

Capture enough path, line, revision, and patch context to support material conclusions. For deletions, inspect the baseline, replacement, callers, routes, storage, jobs, scripts, tests, and generated contracts the removal can affect. Recheck relevant evidence before synthesis if the tree moved.

For formal/exhaustive records, keep one canonical capture per hunk with its repository, source identity, old/new anchors, literal patch or content, change kind, and uncertainty. Capture unchanged contracts separately. One hunk may support several decisions; its presence in a section does not prove all those decisions were assessed. Use the report reference for coverage records.

## Trace and challenge

Follow the reached path in both directions:

```text
user action -> frontend state/request -> API/authorization -> service/data/effect
            -> response/error -> client state/cache -> visible result and next action
```

Identify the actual actors, permissions, owners, writers, prerequisites, and observable outcome. Check provider and consumer agreement, current authorization, state/lifecycle, ordering and failure, data integrity, side effects/limits, compatibility, and verification where reached. Establish readers and writers before judging migration order. Check whether changed fixtures or mocks hide a contract failure.

Assess independently judgeable behavior, not one item per file or rubric bullet. Check whether the current owner and abstraction remain sufficient; do not turn a preferred design into a blocker. Use the smallest permitted check when source cannot settle a material claim.

For each candidate issue, establish its reachable path and impact, compare current code with baseline and approved intent, then try to refute it with guards, domain invariants, unchanged callers, tests, or runtime evidence. Discard unsupported scenarios. Attribute confirmed defects as introduced, worsened, exposed, pre-existing, or unknown under the shared contract. Report them as findings and decide stage-blocking status separately; reserve flags for optional improvements and non-required gaps.

Before synthesis, check relationships between the decisions: shared authorization, identifiers, response meanings, surviving readers/writers, asynchronous state, side effects, rollout, and tests. Merge findings only when mechanism, impact, owner, correction, and evidence limits match. Target a concrete gap rather than rereading the whole flow.

## Independent pass, when requested or required

Follow the shared contract's independent-review routing when the user requests a pass or workspace guidance requires it; otherwise do not launch a reviewer. Resolve any specified model and reasoning against the configured reviewer tools or harness and the task's cost rules; do not silently substitute. Prepare one paired-flow packet for the assigned flow or decision with scope, stage, both roots, exact baseline/current hunks and affected files, direct contracts, relevant references, allowed checks, and known evidence limits. Supply raw evidence without seeding the initial verdict, and enforce the shared contract's scope fence and blocker bar.

Include formal IDs and ledgers only when this review uses them. Otherwise direct path/revision/line references suffice. Treat the report as advisory and verify its claims before adopting them. Preserve an original saved report and record reconciliation separately.

## Report

Lead with confirmed findings ordered by impact, or state that none were found within the reviewed scope. Each material issue needs the required behavior, actor and reachable mechanism, concrete impact, baseline attribution, source anchors, evidence strength, correction, and stage-blocking status. Keep nonblocking defects as findings. Separate optional flags, unresolved product choices, and any unproven gate conditions. Name material investigation beyond the initial roots or rubric topics. Omit empty categories.

Name the flow, baseline, actual checks, and material limitations briefly. Use `ready`, `ready with follow-up`, or `blocked` only for an established judgment target with explicit conditions. Flags do not lower the gate. A missing runtime check blocks only when it leaves a required condition unproven or source establishes a reachable stage risk.

For formal/exhaustive audits, close unique-hunk, independent-decision, finding, and gap coverage in the durable records. For focused reviews, cite inspected scope and any omitted or unverified boundary directly. Preserve existing finding IDs and append dated resolutions during re-review. Do not claim runtime or release success from source inspection alone.
