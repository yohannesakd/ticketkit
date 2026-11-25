# Full-stack review report format

Write a narrative about one paired flow. Use sections for navigation and
decisions for independently judgeable questions, as defined in
[the skill](../SKILL.md). Use the evidence levels and record fields in
[Testing and verification](testing-and-verification.md). Do not score the flow
or create one disposition row per rubric category.

## Record depth

For a focused review, report the scope/baseline, material findings with direct source anchors, checks, and limits. Hunk IDs, decision IDs, capture records, and ledgers below apply only to a formal or exhaustive audit. A saved focused report can remain compact. Preserve established IDs when continuing an earlier audit.

## Scope and disposition

Apply the [shared review contract](review-contract.md) for exploration, scope,
and classification. Report material investigation beyond the initial worktrees
or rubric topics and explain its relevance. Lead with confirmed findings ordered
by concrete impact, recording baseline attribution and stage-blocking status
separately. Confirmed nonblocking defects remain findings. Reserve
`Flags (not findings)` for optional improvements and non-required gaps; keep
unproven required gate conditions in judgment gaps. Reporting categories do not
limit what may be investigated.

## Scope and judgment target

For a formal or exhaustive report, record:

- the flow, FE and BE roots, exact heads, baselines, and merge bases;
- capture IDs, working-tree scope, authority documents, exclusions, and whether
  the trees moved;
- current stage, approved unfinished work, and judgment target;
- coordinator review and, only when used, the independent model, reasoning
  effort, assigned scope, and reconciliation status;
- safety boundary, permitted targets/checks, command limitations, and time.

State whether the target is design readiness, phase acceptance, migration
readiness, release readiness, or a limited source assessment. Do not imply a
release audit when only design or phase evidence was requested.

## Flow assessment

Include the following when they add information:

1. Intended behavior and the change from baseline.
2. The reached request/data/response/UI flow; use a small diagram only when it
   makes relationships clearer.
3. Decision IDs, questions, and assessments.
4. Backend/data, frontend/state/template, unchanged callers, compatibility,
   ownership, and deletion details that control those decisions.
5. Confirmed findings with attribution and stage status, optional flags, and
   clean observations that close a meaningful question.
6. Affected-file context and additional sources that informed the assessment,
   verification performed, evidence limits, and material gaps. Summarize useful
   scope without logging every read.

A flow may have no blockers while still containing confirmed nonblocking findings.
State whether findings were found separately from stage-blocking status. Do not
create a finding for an optional flag or invent a release judgment for a source-only
review. Do not force a paragraph or diagram for
every rubric topic. A compact map may show many-to-many hunk/decision
references when it helps explain shared evidence; no exclusive primary hunk
owner is required.

## Finding card

Use this card for material confirmed findings, including nonblocking defects.
Focused records may use a shorter form retaining evidence, attribution, impact,
correction, and stage status. Optional flags may use evidence, value, and follow-up.
Keep one card for one issue. Link several decisions when they share the same
mechanism, impact, owner, correction, and evidence limits. Shared hunks alone
are not a reason to merge different issues. Retain finding anchors already used
by an existing report.

````markdown
##### F03: Short title

> **Assessment**
> The conclusion and its effect on the user or system.

- **Impact.** Concrete user, data, security, or operational effect.
- **Stage status.** `blocks` with the affected condition, `nonblocking` with the
  reason, or `not assessed` when no judgment target was established.
- **Baseline attribution.** introduced | worsened | exposed | pre-existing |
  unknown, with supporting baseline/current evidence or the missing comparison.
- **Kind.** Defect, performance concern, or rollout hazard.
- **Observed.** Literal behavior, entry point, actor, prerequisites, and impact.
- **Intent.** Current approved behavior and its authority source.
- **Correction or choice.** Sound change, decision needed, or why none is warranted.
- **Consequences.** Affected callers, contracts, ownership, schema/invariants,
  compatibility, or rollout when material.
- **Performance.** Measured cost or source-shown scaling work, only when material.
- **Evidence strength.** reproduced | mechanism | structural | unverified.
- **Status.** confirmed | rejected | product question | accepted | deferred | unresolved.
- **Follow-up.** Remaining action, or None.

**Decisions and evidence**

```text
S1-D02, S1-D04
H0042  backend/path:L42-L58  role=authorization-input  capture=C01
H0091  frontend/path:L18-L31 role=presentation-input   capture=C02
U0007  unchanged/client:L10-L25  source=C02
E0012  exact command/probe result and its limits
```

**Validation**

```text
Command/transcript, revision, permitted target, runner, principal, permissions,
fixture or data/state, relevant configuration, result, and limitations.
If not run: exact missing check and why it is unverified.
```
````

Use direct source anchors for focused records; the hunk and decision IDs above
apply only when the run uses formal records. Structural concerns and unresolved
candidates belong in gaps, or in the historical decision trail when one exists.

Omit fields that add no information; retain evidence, reachability, intent,
conclusion, baseline attribution, and stage status for a material finding. Separate code facts from
inference, and a design option from a confirmed defect.

## Flags (not findings)

Record optional design suggestions, cleanup, and non-required evidence gaps
here. Confirmed defects belong in findings regardless of blocking status.
For each flag, give the section or path, evidence, value, and any useful follow-up.
Do not assign a finding ID, require ticket work, or use a flag to change the gate.
Keep missing proof of required gate conditions in judgment gaps. Omit flags that
add no useful information.

## Append-only resolution history

Keep original finding text, IDs, and evidence. Append a dated resolution when
later authorized work resolves, rejects, accepts, or defers it:

```markdown
**Resolution — YYYY-MM-DD**

Status: resolved / rejected / accepted / deferred.
Changed or rechecked ..., final path/evidence ..., validated with ...,
and remaining work .... Earlier record retained.
```

A later resolution does not authorize this review to implement the correction.
Preserve previous resolutions and explain superseding evidence rather than
rewriting history. A summary may show current status with a link to that history.

## Coverage and final conclusion

For formal or exhaustive coverage, report these separately:

- **File context:** affected files and related sources used to assess the
  behavior, with material unread or unavailable context. Hunk counts alone do
  not establish this coverage.
- **Unique-hunk coverage:** captured total, assessed unique IDs, and explicit
  excluded, deferred, unclassified, or unverified IDs with reasons. Count each
  hunk once even when several decisions reference it.
- **Decision coverage:** each decision's assessment and evidence; a shared hunk
  assessed for one decision does not close another.
- **Finding coverage:** canonical finding-to-decision/evidence links, baseline
  attribution and stage status, merged
  duplicates, unresolved disagreement, and any requested independent pass.
- **Gap coverage:** missing source, probe, permission, or product choice and the
  judgment each gap limits.

End with confirmed findings sorted by concrete impact, baseline attribution and
stage-blocking status, flags that are explicitly
not findings, non-blocking product/rollout questions, accepted or deferred work
with reasons and owners when known, paired ownership conclusions, and the
evidence index.
A blocker must name the current-stage or release condition it violates.
Confirmed defects need reproduced or mechanism evidence; structural concerns
and unverified claims remain candidates or gaps. Missing proof of an explicit
required condition may block the judgment without confirming a defect.

State review completeness separately as complete, complete with named gaps, or
incomplete. For an established judgment target, use ready, ready with follow-up,
or blocked, with exact evidence-backed conditions. Use `ready` when no blocker
exists; nonblocking findings, flags, and non-required gaps do not by themselves
turn it into `ready with follow-up`.
A release blocker can remain a follow-up for a design review only when it does
not invalidate the design.
If no readiness target was established, state the limited conclusion and missing
conditions without manufacturing a release gate.
