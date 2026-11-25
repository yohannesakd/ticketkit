# Cross-section reconciliation

Run this pass after individual section reviews and before the final gate. Its
purpose is to find relationships that section boundaries hide. It is a design
and evidence pass, not a second blind review of every hunk.

## Start from the behavior map or ledger

Build a map of:

```text
section -> decision -> hunk/evidence -> owner -> caller/consumer
```

Use direct path/line/revision references for compact reviews and canonical hunk
and decision IDs for formal reviews. Locate overlaps, duplicate findings,
and decisions that cite the same contract or shared unit. A shared hunk may
remain evidence for several decisions; consolidate only the findings whose
mechanism, impact, owner, correction, and evidence strength actually match.

Do not count section membership as decision coverage. Confirm that every
independently judgeable decision has its own assessment. For formal records,
also confirm that every hunk has at least one
section assessment or is explicitly deferred, excluded, unclassified, or
unverified.

## Relationships to check

Check only relationships that the changed flow can reach:

- frontend, backend, and generated-contract drift;
- a response field, enum, identifier, nullability, or status interpreted
  differently by different consumers;
- duplicated validation, authorization, normalization, formatting, or
  FE/BE calculations;
- common components, composables, stores, utilities, services, queries, or
  repositories that now carry repeated behavior;
- readers and writers of changed or removed fields, roles, routes, payloads,
  jobs, and integration messages;
- identity, tenant, organization, company, brand, and permission assumptions
  shared across sections;
- transaction, idempotency, cache, queue, notification, and external side
  effects crossing section boundaries;
- migration ordering, old/new binary overlap, generated clients, and rollout
  gates; and
- tests or fixtures changed in one section that hide a regression in another.

Do not elevate a relationship merely because names are similar. Trace a caller,
consumer, writer, contract, or rollout dependency.

## Shared-unit analysis

For every candidate shared unit, record:

1. the repeated behavior and the exact supporting decisions;
2. the current and reachable callers and consumers;
3. the facts and decisions the unit would own;
4. variation that changes authorization, lifecycle, error, or transaction
   behavior;
5. the public contract and dependency direction;
6. cache, state, cleanup, observability, and failure semantics;
7. the test boundary and durable behavior it would protect; and
8. the total complexity of reuse, extraction, movement, or removal.

Then choose among keeping local code, reusing an existing unit, extracting a
new shared unit, moving responsibility to the enforcing owner, strengthening a
contract or schema, or removing duplicated code. A shared unit earns its cost
when it reduces real duplication without hiding differences that change
behavior, ownership, lifecycle, failure, or validation. Local code is
preferable when the apparent repetition is incidental or the shared API would
need flags and conditionals that obscure ownership.

Do not use symmetry, file count, or a universal preference for fewer units as
the decision. A cross-repository unit is acceptable when its contract, owner,
lifecycle, and validation are clear. A local correction is acceptable when it
is the clearest durable owner.

## Finding consolidation

When sections report the same underlying issue:

- choose one canonical finding ID;
- link every supporting decision and hunk reference to it;
- preserve the strongest applicable evidence level and the principal,
  permissions, fixture/data, and state limitations;
- state the shared owner and correction once; and
- retain separate impact or follow-up notes when a section has a different
  impact or follow-up.

Consolidate confirmed findings separately from optional flags under the shared
review contract. Retain each finding's baseline attribution and stage-blocking
status. A shared-unit or cross-section relationship can support
a blocker when evidence shows a concrete, reachable failure or unmet stage
requirement, wherever its source lives. Optional preferences and non-required
gaps do not change the gate; they do not limit exploration either.

When two findings have different owners, evidence, corrections, or release
effects, keep them separate even if one hunk supports both.

If reconciliation changes a section or decision boundary, preserve the prior
coverage references and record the reason. Re-run only the affected assessment
and any dependent cross-section conclusion after a snapshot drift or boundary
change.

## Output

The cross-section record should name:

- shared contracts and units checked;
- duplicate or conflicting behavior found;
- consolidation, extraction, movement, or removal decisions;
- findings consolidated or kept separate;
- sections or decisions reconsidered;
- migration and deployment interactions; and
- remaining unverified or deferred relationships.

Put these conclusions in the compact report, or in the separate cross-section
document for formal records. No ledger or extra report is required for a compact pass.

An empty result is valid when the changed behavior has no cross-section
relationship that changes a decision, finding, shared-unit choice, migration,
or gate. The record must still state which relationship classes were examined,
which were not reached, and how coverage was checked.
