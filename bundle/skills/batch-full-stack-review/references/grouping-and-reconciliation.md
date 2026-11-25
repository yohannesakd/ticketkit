# Grouping and reconciliation

This reference defines the semantic grouping and progressive batching model
used by this skill. It carries the review concepts without depending on a
specific classifier application, persistence model, token ceiling, or storage
invariant.

Grouping and reconciliation apply in both record modes. Compact reviews use
an inline behavior map and direct path/line/revision evidence. Stable capture,
hunk, and decision IDs and the ledger below apply only to formal or exhaustive
records; do not create them solely to classify an ordinary review.

## Vocabulary

- A **capture** is the immutable comparison snapshot for one repository or
  source. It records the baseline, head, working-tree state, and supporting
  unchanged source used by the review.
- A **hunk** is a stable, canonical record of one captured diff region. Give it
  an opaque ID such as `H0042`; retain the literal patch, path, old and new
  anchors, source identity, change kind, and any uncertainty.
- A **section** is a navigation topic whose decisions require the same
  architecture, policy, lifecycle, domain, protocol, or validation context to
  be judged together.
- A **review decision** is a mechanism, contract, workflow, responsibility,
  lifecycle stage, or outcome that can be judged independently inside a
  section.
- A **provisional group** is a bounded-input classification result. It is
  evidence for reconciliation, not a final architectural boundary.

The same hunk can have several roles. For example, a shared schema change can
be evidence for both an authorization section and a client presentation
section. Store the hunk once and record each section or decision reference with
a short role, such as `provider-contract`, `authorization-input`, or
`presentation-input`.

## Global classification

Classify the complete captured change by the behavior the reviewer must judge:

- trace producers and consumers, APIs and clients, schemas and projections,
  authorization and presentation, and implementation and verification;
- group areas across files and repositories when they change one end-to-end
  behavior, product outcome, workflow, or shared technical context;
- treat repository, directory, file type, and application layer as provenance,
  not as automatic boundaries;
- keep parallel applications of one lifecycle, safety policy, interpretation
  model, rollout gate, or validation model together when they share the same
  acceptance questions and owner;
- split work when its architecture, control or data flow, state lifecycle,
  safety boundary, or validation model requires a separate acceptance question
  or owner; and
- do not choose boundaries to reach a target count or section size.

The classifier creates navigation and context. It does not decide that the
implementation is correct and it does not write findings.

Use hunks together with affected-file context to form and assess sections. Keep
complete files accessible through source/revision references or captures. The
reviewer decides what to read within them and which related files to explore;
hunk membership and classification do not restrict those choices.

A shared feature name, repository, directory, field, type, schema, migration
goal, or common reason for change is not enough to merge decisions with
different acceptance questions or owners.
Conversely, a different file or subject is not enough to split parallel work
that uses the same engineering model. Keep provider and consumer evidence
together when they describe one contract or acceptance boundary.

## Bounded input

Use one global classification when the complete exact patch fits the available
review context. When it does not:

1. partition complete captured areas in capture order, or another recorded
   deterministic order, without cutting a hunk or silently dropping a file;
2. classify each bounded batch using the same behavioral rules;
3. record a merge hint for each provisional group that names the behavior,
   symbols needed to trace it, subjects, and cross-file relationships;
4. preserve access to complete source evidence even when an individually
   oversized area needs a bounded technical digest; for formal records, retain
   exact captures and stable IDs; and
5. reconcile all provisional results globally before final sections or packets
   are accepted.

A digest is compressed navigation evidence, not literal source text. Preserve
its stated symbols, relationships, and uncertainty. Do not treat a failed or
unavailable digest as permission to omit its hunk; mark the affected coverage
unverified or place it in an explicitly unclassified section.

Batch boundaries must not become section boundaries. A batch may put one
contract's producer and consumer into separate provisional groups; global
reconciliation must be able to join them.

Bounded batches may contain selected file passages and references to complete
affected files. Preserve access to the full source when compressing inputs and
name unavailable file context as a gap. The reviewer chooses further reads;
fitting the packet into context does not limit the investigation to its excerpts.

## Split-capable reconciliation

The final reconciliation pass must rebuild a cross-source map before assigning
final sections. Use paths, hunk headers or enclosing symbols, line counts,
provisional titles, merge hints, and exact evidence as supporting signals.

Reconciliation can:

- merge provisional groups whose decisions need the same acceptance context;
- split an incoherent provisional group whose parts have different acceptance
  contexts;
- move a hunk or area across batch boundaries; and
- leave uncertain work with its provisional context while recording the
  uncertainty.

Do not use a whole-provisional-group merge as the only algorithm. It is a safe
optimization only after checking that the group is indivisible for the chosen
section boundary. Do not preserve arbitrary batch boundaries or merge merely to
reduce the section count.

Put parallel catalog entries, endpoint contracts, adapters, migrations, tests,
and documentation in one family section only when they repeat the same policy,
lifecycle, rollout, or validation model. Keep their subject-specific decisions
as separate review decisions. Use separate sections when their architecture,
flow, lifecycle, safety boundary, or validation method requires a different
acceptance question.

If a classifier returns invalid or incomplete references, preserve the omitted
source evidence; formal records retain every canonical hunk in the ledger.
Correct the result when possible; otherwise create an
explicit unclassified section containing the remainder. An unclassified
section is reviewable evidence, not a hidden omission. Never let a fallback
assignment make a hunk disappear or prevent a later global regrouping.

## Coverage and overlap ledger

For formal records, use a ledger with at least these relationships:

```text
capture -> hunk
hunk -> one or more section references
section -> one or more review decisions
decision -> one or more hunk references and assessments
finding -> one or more decisions and canonical evidence records
```

The ledger must distinguish:

- **unique hunk coverage:** whether every captured hunk received at least one
  section assessment or was explicitly marked deferred, excluded, or
  unclassified;
- **section coverage:** whether each section received the baseline, intent,
  flow, and contract evidence needed to judge its decisions;
- **decision coverage:** whether every independently judgeable decision received
  its own review assessment. Hunk presence alone does not prove this;
- **finding coverage:** whether every confirmed finding has a canonical decision
  and evidence link, baseline attribution, and separate stage-blocking status; and
- **gap coverage:** whether each unverified or deferred item names the missing
  probe, source, permission, or product decision.

Do not copy the same raw patch into every packet solely because it overlaps.
Give the packet stable hunk IDs and enough literal context to verify the
decision. If copying is needed for an independent reviewer, keep the ID and
canonical source reference unchanged.

When two sections produce the same finding, consolidate it only after checking
that the mechanism, impact, owner, correction, and evidence strength are the
same. Link the canonical finding to both decisions. Keep separate findings when
the shared hunk leads to different impacts, owners, corrections, or validation.

## Section-to-decision classification

After sections are accepted, classify the independently judgeable decisions
inside each section. Start from concrete entry points, state changes, persisted
contracts, and end-to-end flows.

Keep areas together when they share acceptance criteria and must be understood
together to approve the behavior. Keep production code, tests, docs, schemas,
configuration, and call sites together when they establish or verify that same
slice. Split when the evidence shows a distinct producer or consumer behavior,
read or write path, identity or authorization rule, migration or steady-state
mechanism, user workflow, rollout step, or validation decision.

Do not create one decision per file, hunk, area, or directory. Do not merge
independently reviewable consumer choices merely because they share a field,
helper, schema, or umbrella feature. Do not split a coherent contract merely
because it crosses repositories.

The boundary test is practical: approving one responsibility should imply
approving the other only when they are the same mechanism. Otherwise create
separate decisions and give each its own assessment, even when they cite the
same hunk.

## Scope

This skill is a coordinator-led review workflow. It may use shell inspection,
permitted repository reads, and bounded report artifacts. The classifier's
structured output guides navigation, but the semantic ledger deliberately
allows overlap at the section and decision levels.
