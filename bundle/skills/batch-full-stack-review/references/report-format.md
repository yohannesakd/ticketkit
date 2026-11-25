# Report format

Write a narrative report, not a numerical scorecard. Use the terminology
`section` and `decision`; use the evidence levels defined in
[testing-and-verification.md](testing-and-verification.md). Retain existing
`G#-F###` anchors when an existing review already uses them.

## Scope and disposition

Apply the [shared review contract](../../full-stack-code-review/references/review-contract.md)
for exploration, scope, and classification. Report material investigation
beyond the initial worktrees or rubric topics and explain its relevance.
Lead with confirmed findings ordered by concrete impact. Record baseline
attribution and stage-blocking status separately; confirmed nonblocking defects
remain findings. Reserve `Flags (not findings)` for optional improvements and
non-required gaps. Report unproven required gate conditions as judgment gaps.
Reporting categories do not limit what may be investigated.

## Record mode

For compact reviews, write one `synthesis.md` containing scope/stage and exact
baselines/heads, a behavior map with affected files and key decisions, section
assessments, findings, cross-section conclusions, actual checks/results, and
material gaps. Direct path/line/revision references suffice. Do not generate
separate manifests, section files, or ledgers. Link any independent report.

For formal or exhaustive audits, use the separate documents and coverage records
below. Saving a report, standard/thorough depth, or a readiness judgment alone
does not require formal records. Preserve established references on re-review.

## Header

For formal records, record repositories and worktrees, exact heads, the exact
baseline used for each diff, and merge bases as comparison context only,
capture or snapshot ID, current stage, judgment target, reviewer lanes and
model/reasoning configuration, safety boundary, database and runtime limits,
report time, and whether the trees moved during review.

## Section report

Assess each section in the compact report. For formal records, write one detailed
document at `sections/<section-id>-review.md` for each final section; the
consolidated synthesis links to it rather than repeating it.

Include the following when they explain the reviewed change; omit an item that
adds no information:

1. behavior summary;
2. high-level FE/BE flow when the relationship is nontrivial;
3. decisions and questions that mattered;
4. backend/data, frontend/caller, contract, compatibility, and template
   mechanics that the evidence reaches;
5. confirmed findings with attribution and stage status, optional flags, and
   clean observations that explain why an expected risk is absent;
6. affected-file context and additional sources that informed the assessment,
   validation, and material gaps; summarize useful scope without logging every read;
7. for formal records, unique hunk, decision, and finding coverage; and
8. for formal records, every relevant review lens marked `assessed`, `not reached`
   with a reason, or `unverified` with the missing evidence and stage effect.

Do not force a paragraph, diagram, table, or rubric disposition. A section may
have no blocker while still containing confirmed nonblocking findings. State
whether findings were found separately from stage-blocking status. Do not create
a finding for an optional flag or invent a release judgment for a source-only review.

## Finding card

Use this card for material confirmed findings, including nonblocking defects.
Compact records may use a shorter form retaining evidence, attribution, impact,
correction, and stage status. Optional flags may use evidence, value, and follow-up.
Use one card for one issue. A shared hunk may support multiple cards only
when the decisions, impacts, owners, corrections, or validation differ. If the
mechanism and correction are the same across sections, keep one canonical card
and link all supporting section and decision IDs.

````markdown
##### S2-D03: Short title

> **Assessment**
> Plain-language conclusion and why it matters.

- **Impact.** Concrete user, data, security, or operational effect.
- **Stage status.** `blocks` with the affected condition, `nonblocking` with the
  reason, or `not assessed` when no judgment target was established.
- **Baseline attribution.** introduced | worsened | exposed | pre-existing |
  unknown, with supporting baseline/current evidence or the missing comparison.
- **Observed.** Literal request, query, state transition, migration, or UI behavior.
- **Intent.** Approved product or engineering behavior.
- **Correction.** Smallest sound correction, design choice, or why none is warranted.
- **Behavior risk.** Risk to a reachable caller, user, persisted data, or
  release if the correction is applied incorrectly.
- **Performance.** Only a measured cost or source-shown work that scales with
  reachable input.
- **Evidence strength.** reproduced | mechanism | structural | unverified.
- **Decision.** confirmed | rejected | product question | accepted | deferred | unresolved.
- **Follow-up.** Smallest remaining action, or `None`.

```text
FE action -> API -> authorization -> SQL/transaction -> state/side effect
```

**Sections and decisions**

```text
S2-D03, S4-D01  # include only when the same finding spans both
```

**Diff evidence**

```text
H0042  path/to/file.cs:L42-L58  role=authorization-input
H0091  frontend/path.vue:L18-L31 role=presentation-input
```

**Validation**

```text
Exact focused test, API probe, browser check, DB query/plan, or migration
rehearsal with command, target, principal, permissions, data/state, and result
```
````

Use direct source anchors in compact records; the hunk and decision IDs above
apply only when the run uses formal records. Structural concerns and unresolved
candidates belong in gaps, or in the historical decision trail when one exists.

When fixed, retain the original finding and append:

```markdown
**Resolution — YYYY-MM-DD**

Implemented ..., validated with ..., and left ... intentionally deferred.
```

## Flags (not findings)

Record optional design suggestions, cleanup, and non-required evidence gaps
here. Confirmed defects belong in findings regardless of blocking status.
For each flag, give the section or path, evidence, value, and any useful follow-up.
Do not assign a finding ID, require ticket work, or use a flag to change the gate.
Keep missing proof of required gate conditions in judgment gaps. Omit flags that
add no useful information.

## Coverage and final synthesis

For compact records, `synthesis.md` is the complete report described above. Name
assessed behaviors, relevant file context, material exclusions/gaps, and any
independent reconciliation without requiring hunk IDs or counts.

For formal records, write `synthesis.md` as the consolidated summary. Link to
`manifest.md`, `group-map.md`, every section document, `cross-section-reconciliation.md`, the
evidence ledger, the decision trail when present, and any independent report. It should
summarize the conclusions and gate without replacing the detailed documents.

For formal records, end with:

- confirmed findings, sorted by concrete impact, with baseline attribution and
  stage-blocking status;
- flags that are explicitly not findings;
- product and deployment choices separate from defects;
- accepted behavior and deferred cleanup with reasons;
- cross-section conclusions and shared-unit decisions;
- evidence index and unverified gaps;
- unique captured hunk coverage;
- affected-file context used and material context gaps, separate from hunk counts;
- section and independent decision coverage;
- canonical finding coverage and reviewer-lane coverage; and
- for an established judgment target, one gate: `ready`, `ready with follow-up`,
  or `blocked`, with exact predicates; otherwise a limited source conclusion.

State completeness separately, for example `complete`, `complete with named
gaps`, or `incomplete`. Do not silently promote a reviewer suggestion into a
finding or dismiss a concrete mechanism because the local fixture lacks the
data. Confirmed defects need reproduced or mechanism evidence; structural
concerns and unverified claims remain candidates or gaps. A gap blocks the
judgment only when it leaves an explicit required condition unproven. Nonblocking
findings and optional flags do not by themselves lower the gate.
