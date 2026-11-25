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

1. **Assignment** — review the assigned behavior and decisions, read-only,
   against the named baseline and current intent. Assess relevant rubric
   suggestions and freely explore other useful questions, sources, and
   dependencies. Explain added scope; report confirmed findings with baseline
   attribution and separate stage status, plus optional flags.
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

Apply the shared review contract's exploration, scope, and reporting policy.
The packet supplies starting evidence, not a closed list of questions or files.
The reviewer may choose its own methods, inspect additional sources, and
report new issues. Distinguish initial coverage, added investigation, confirmed
findings, their stage-blocking status, and optional flags. Respect explicit access
limits and exclusions.

## Reviewer assignment

```text
Review the assigned behavior and its decisions against the named baseline,
snapshot, and approved intent. Do not edit source, tests, docs, Git state,
databases, tickets, deployments, or providers. Inspect literal code, callers,
deleted paths, and both sides of every contract on the reached path.

Start with the hunks and affected files. Choose which file portions to read,
including unchanged code, and which related sources to explore for context.
Use the readable full-file sources supplied with the packet; name missing
access as an evidence gap. Hunk coverage alone does not establish a contextual
assessment of the behavior.

Assess relevant rubric suggestions, then freely pursue other useful questions
using your own investigation order and methods. Follow evidence beyond packet
files, section boundaries, and initial repositories as permitted, and explain
the additional coverage. Do not stop because a topic is unlisted or an issue
may be nonblocking. Report confirmed defects as findings, including nonblocking
defects. Order findings by concrete impact and state stage-blocking status
separately. Reserve `Flags (not findings)` for optional improvements and
non-required gaps; keep unproven required conditions in judgment gaps.
For each material issue, separate observed evidence,
intent, concrete impact, baseline attribution, correction or decision, evidence
strength, stage status, and validation. Attribute confirmed defects as introduced,
worsened, exposed, pre-existing, or unknown using comparison evidence under the
shared contract.
Establish practical reachability through entry points, identity, permissions,
writers, state prerequisites, frequency when it affects risk, and impact. Treat
proven domain invariants as facts. Reject structurally possible but unreachable
states.

One hunk may support more than one section or decision. Use direct source anchors
for compact records or its canonical ID for formal records and explain its role;
do not duplicate or merge findings solely because the
evidence is shared. A section reference is not decision coverage. Assess every
independently judgeable decision and end with validation gaps, cross-section
notes, and a coverage statement naming material omitted or unverified scope.
For formal records, name every hunk or decision not reached.

Do not invent requirements, broad guards, compatibility layers, abstractions,
or speculative tests. A zero-finding result is valid. A correction may be local,
shared, structural, or a FE/BE rewiring when the evidence supports it. Use exact
path:line/revision references and formal IDs when used, and never claim a runtime
result that was not obtained.
Determine blocking impact from the evidence and requested stage. Optional
preferences and non-required gaps do not change the gate.
```

## Warrant rule

A plain logic error needs no special warrant. A claim resting on a race, retry,
second writer, row count, cache invalidation, deployment overlap, unusual input,
or historical state must cite the exact mechanism that produces it. If no
mechanism exists, reject the finding as speculative.

An empirical probe proves only the tested principal, permissions, data, and
state. Always name them. If the source snapshot drifts, mark affected packet
claims stale and reassess them before accepting a conclusion.
