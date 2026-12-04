# Reviewer packet contract

Give the independent reviewer a packet for its assigned scope under the shared
contract's routing. Reuse the same reviewer session across rounds and provide
readable evidence paths. Do not seed the initial assessment with sibling review
conclusions; later rounds may reference findings and fixes. No packet is
required for coordinator-only assessment.

Match the run's record mode. Compact packets use direct path/line/revision
references and a behavior map; capture IDs, hunk/decision IDs, and coverage ledgers
are needed only for formal records. Keep the original independent report and
record reconciliation separately in either mode.

## Reference loading

Every packet includes or clearly points to the complete references required for
the section:

- [shared review contract](../../full-stack-code-review/references/review-contract.md) for scope and evidence, plus reached sections of [backend-rubric.md](backend-rubric.md) when backend behavior is involved;
- [grouping-and-reconciliation.md](grouping-and-reconciliation.md) for section, decision, and
  overlap semantics;
- [report-format.md](report-format.md) for finding and gate shape;
- [frontend-nuxt-vue-rubric.md](frontend-nuxt-vue-rubric.md) when frontend
  evidence or a generated client contract is in scope;
- [simplicity-and-placement.md](simplicity-and-placement.md) for ownership or
  design-shape questions; and
- [testing-and-verification.md](testing-and-verification.md) for the evidence
  levels and record fields in every packet, and for tests, probes, migrations,
  fixtures, or verification gaps.

If the packet is sent outside this skill directory, include the text for every
listed reference or stable absolute paths to those files. Do not assume a
reviewer can resolve a parent skill's relative links.

## Required packet sections

1. **Assignment** - review only the assigned change and the callers/contracts it
   directly changes or breaks, read-only, against the named baseline and current
   intent. Apply the shared review contract's scope fence and blocker bar. Never
   audit untouched code or block on pre-existing bugs, rare retryable errors, or
   minor user-fixable UI/order races.
2. **Run configuration** — model/agent, reasoning level, lane ID, output mode,
   and current development stage.
3. **Safety** — allowed repositories, databases, runtime checks, and prohibited
   remote or mutating actions.
4. **Section goal** — one behavior or shared-context objective and explicit
   out-of-scope surfaces.
5. **Decision map** — each independently judgeable decision, its owner, and its
   acceptance question.
6. **Domain contract** — only invariants and meanings used by the flow, with
   their current authority sources.
7. **Authority** — plan, decision, QA, migration, baseline, and repository
   guidance with exact paths or source IDs.
8. **Flow** — the reached UI, route, client, API, authorization, service, SQL,
   state, job, notification, or external side-effect path; mark each unreached
   layer and why it is out of scope.
9. **Literal scope** — exact hunks plus readable complete affected files,
   with source paths or revision-specific captures, section/decision references,
   line anchors, committed/staged/unstaged/untracked state, and deleted baseline
   content. Selected excerpts may orient the reviewer; keep access to unchanged
   portions and complete files, and name any unavailable context.
10. **Coverage** — assessed behaviors, affected-file context, overlaps, and
    material exclusions/gaps. For formal records, include the coverage ledger
    with canonical IDs and snapshot identity.
11. **Known evidence** — focused tests, API/browser probes, DB observations or
    plans labeled unverified when not run, migration checks, principal/data
    state, and explicit gaps.
12. **Questions** — concrete contracts, risks, ownership decisions, and
    validations to settle.

For a paired application behavior, include both frontend and backend evidence,
the contract boundary, and unchanged surfaces needed to understand the flow.
Do not send separate repository-only packets for one coupled decision.

Apply the shared review contract's scope fence and blocker bar. Stay inside the changed flow and its direct callers/contracts. Read outside files only to verify how the change interacts with them. Never audit untouched code or block on pre-existing unrelated bugs. Respect explicit access limits and exclusions.

## Reviewer assignment

```text
Review only the assigned change and the callers/contracts it directly changes or breaks against the named baseline and approved intent. Do not edit source, tests, docs, Git state, databases, tickets, deployments, or providers.

Read outside files only to trace how this change interacts with them. Never audit untouched code. Never block on pre-existing unrelated bugs. If you stumble on an unrelated bug, ignore it or leave one line outside findings.

Apply the scope fence and blocker bar from the shared review contract:
- Block only on: broken locked requirements, data corruption or loss, silently persisted wrong state, new or widened security/privacy holes, broken primary flows, or clear performance cliffs at real project load.
- Never block on: pre-existing or out-of-scope code, rare races that return a clean error fixed by retry, rare races with minor user-fixable UI/ordering glitches (like two concurrent rows landing 1, 2 instead of 2, 1), or theoretical edge cases whose fix adds more complexity than the bug hurts users.
- Weigh user pain against diff cost on every finding. Name what a real user hits and why the fix is cheaper than the problem.

Establish practical reachability through entry points, identity, permissions, writers, state prerequisites, real load frequency, and user impact. Treat proven domain invariants as facts. Reject speculative or disproportionate findings.

Do not invent requirements, broad guards, locks, version tokens, compatibility layers, abstractions, or speculative tests. A zero-finding result is valid. Use exact path:line/revision references and never claim a runtime result that was not obtained.
```

## Warrant rule

A plain logic bug on a normal path needs no special warrant. A claim resting on a race, retry, second writer, row count, cache invalidation, deployment overlap, unusual input, or historical state must clear ALL THREE bars or be dropped:
1. Cite the exact reachable mechanism. No mechanism = drop it.
2. Prove real user harm that is NOT self-healing. Clean error fixed by retry = handled, drop it. Trivial user-fixable UI or ordering glitch = drop it. Data corruption, data loss, silent wrong persistence, or security/privacy leak = real harm.
3. Prove the fix is simpler and cheaper than the pain at actual project concurrency. If the fix adds heavy locks, extra round-trips, or complex state for a 1-in-a-million collision, drop it.

An empirical probe proves only the tested principal, permissions, data, and
state. Always name them. If the source snapshot drifts, mark affected packet
claims stale and reassess them before accepting a conclusion.
