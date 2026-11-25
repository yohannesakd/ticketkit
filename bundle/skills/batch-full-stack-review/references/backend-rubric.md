# Backend systems rubric

Apply the sections containing code or contracts on the reached path. This is a
question set, not a scorecard. Do not create a finding, test, abstraction, or
paragraph merely to fill a category. Apply the frontend, contract, and
cross-section references when the flow crosses those boundaries.

## Grounding and reachability

Keep these separate in every observation that could change a decision or gate:

1. **Observed code:** the literal request, query, state transition, side
   effect, test, or migration behavior.
2. **Intent:** the approved product behavior, plan, decision, or compatibility
   promise. Treat stale documents as context and identify the current
   authority.
3. **Risk or question:** the concrete mismatch, missing caller, data hazard,
   ownership issue, rollout concern, or unresolved product choice.
4. **Decision and evidence:** the conclusion after checking callers,
   permissions, writers, prerequisites, baseline behavior, tests, and permitted
   runtime evidence.

A backend finding must name an entry point and actor path that the application
can actually use. Trace the caller chain, authorization boundary, writers, data
prerequisites, and state transitions. Record call frequency or workload when it
changes the risk, and state the impact. Structural possibility alone is not
evidence. Treat established domain invariants, type guarantees, constraints,
and rejected states as facts unless the review proves a reachable way around
them.

Use the smallest sound correction for the actual ownership boundary. The
correction may be local, shared, structural, or a cross-layer redesign when
the evidence supports it. Do not import a correction shape from a ticket or
prior review as a universal rule.

## 1. Behavior and contracts

- Does the implementation preserve the approved behavior and the meanings of
  null, empty, inactive, historical, and status values?
- Do endpoint names, identifiers, request and response shapes, errors, DTOs,
  generated types, and frontend use describe one contract?
- Are historical records handled separately from eligibility for new work?
- Are old links, clients, serialized payloads, and compatibility promises
  included only when they are reachable or explicitly promised?
- Does the change preserve the before behavior where the stage does not claim a
  change, and is the after behavior visible at the actual boundary?

## 2. Authorization and trust boundaries

- Is identity loaded from the canonical owner at the actual authorization
  boundary?
- Does every read and mutation authorize the requested resource, rather than
  only the caller's broad persona or organization?
- Are missing, stale, cross-organization, unactivated, or historical facts
  denied when the product contract requires current authorization?
- Does authorization happen before data mutation, external side effects, or
  sensitive work?
- Are current database facts used when roles, membership, ownership, or status
  can change?
- Are admin or service bypasses intentional, narrow, and observable?
- Does a shared authorization helper actually cover all its callers and
  preserve capability-specific differences?

## 3. Data ownership and invariants

- Which table, aggregate, service, or external system owns each fact?
- Are duplicate writers, shadow fields, copied status, or conflicting sources
  of truth introduced or left behind?
- Are nullability, uniqueness, foreign keys, cascades, check constraints,
  provenance, and lifecycle rules consistent?
- Can a partial, historical, soft-deleted, or stale row be mistaken for active
  authority?
- Are identifiers for the resource, acting user, company, organization, brand,
  tenant, and supplier kept distinct?
- If the change relies on an invariant, where is it established and which
  callers can bypass that boundary?
- Does the data shape return null, an empty collection, a not-found result, or
  an error according to the contract?

## 4. Transactions, concurrency, and idempotency

- Do related writes commit or roll back together when partial state would be
  harmful?
- Can concrete concurrent writers create duplicates, lose updates, select the
  same work, bypass a last-owner or status check, or emit duplicate effects?
- Are retries safe for API commands, background jobs, events, handlers, and
  migration steps?
- Does a read-check-write sequence need a constraint, lock, conditional update,
  or a different owner?
- Are transaction boundaries visible at the service or repository that owns
  the business decision?
- Does cancellation or timeout leave a safe state and a clear retry outcome?

Consider a race only when the code exposes concurrent writers, timing, a path
the application can use, and an impact on data or user behavior. Do not add
locking or stronger isolation for an interleaving that the actual flow cannot
produce.

## 5. Failure behavior and side effects

- What happens if SQL succeeds but email, storage, CRM, realtime, queue, event,
  or another external call fails?
- Are events and notifications emitted after commit and no more than once where
  the contract requires it?
- Are validation, authentication, authorization, not-found, conflict, timeout,
  inconsistency, and external failures translated at the owning boundary?
- Do errors preserve client-safe diagnostic information without exposing
  secrets or turning
  expected client errors into generic 500 responses?
- Do optional dependencies or fallbacks silently execute an obsolete path?
- Are partial external effects recoverable, reconciled, or clearly surfaced?
- Does costly work propagate cancellation through cancellable calls and use
  timeouts that match the dependency and retry contract?

## 6. Data access and performance

- Count database, network, and external calls, especially inside loops.
- Check query cardinality, join multiplication, filtering, pagination, ordering,
  parameterization, projection, materialization, and repeated enumeration.
- Look for N+1 calls, duplicate fetches, per-row service calls, unbounded reads,
  oversized payloads, and unsafe serial fan-out.
- Confirm that predicates and ordering match indexes that support the query and
  that the query can use them under representative permitted data.
- Use `EXPLAIN (ANALYZE, BUFFERS, SETTINGS)` only on representative permitted
  local data when the plan or cost is uncertain.
- Do not propose an index or cache without query evidence, selectivity,
  invalidation or duplicate-index analysis, write cost, and migration impact.
- Check case normalization, timezone semantics, enum mappings, and NULL versus
  empty collection behavior.

Report a performance issue only when the cost is measured or the source shows
work that scales with reachable input on the affected path. Do not turn a call
count estimate into a finding without showing the query or loop and the
expected data shape.

## 7. Cache and state coherence

- Is cached data stable enough to cache for the stated lifetime?
- Which writes invalidate, refresh, or bypass the cache?
- Can direct SQL, jobs, Data Ops, retries, or another service bypass the
  invalidation path?
- Are dynamic authorization, status, tenant, firm-scope, and ownership facts
  calculated from current authority rather than copied into a token or cache
  with no clear refresh path?
- Can stale request responses overwrite newer state?
- Are loading, empty, error, and permission outcomes represented consistently
  at the service contract? Use the frontend rubric for rendering consequences.

## 8. Deployment and migration compatibility

- Can old and new binaries run against every schema state in the actual rollout
  sequence?
- Are readers moved before destructive schema changes and writers moved before
  reconciliation or backfill?
- Are queued payloads, scheduled jobs, serialized role strings, old links,
  tokens, generated contracts, and already-issued data compatible across
  overlap?
- Does migration failure leave the database in a known state and produce an
  actionable preflight error?
- Are transaction boundaries, journal alignment, replay, convergence,
  idempotency, constraints, foreign keys, cascades, and postconditions checked?
- Are rollback or forward-fix assumptions explicit for irreversible steps?
- Is migration evidence run only against an explicitly permitted local or
  authorized rehearsal target? Production-like backups remain read-only except
  for that explicit authorization.

Review application readers and writers before judging a migration. A migration
that is locally valid can still be unsafe when an old binary, queue, job, or
generated client reaches the old shape.

## 9. Ownership, dependency direction, and code shape

- Does one component clearly own each rule, or do controllers, SQL, services,
  and callers recreate it with drift?
- Is a helper extracting genuinely identical behavior, or hiding capability-
  specific differences and making ownership harder to trace?
- Are dependencies required when the behavior cannot function without them, and
  are optional dependencies truly optional?
- Are wrappers, normalizers, fallbacks, compatibility layers, and defensive
  branches protecting an observed contract or only a hypothetical state?
- Is the dependency direction clear across API, service, repository, and data
  layers?
- Would moving responsibility, strengthening a boundary, or removing an
  intermediate layer make the actual flow more trustworthy? Use the placement
  reference for that decision rather than assuming the current owner is right.

## 10. Runtime and language quality

- Are asynchronous paths asynchronous throughout, with cancellation propagated
  through each cancellable call?
- Do dependency-injection lifetimes, disposable resources, mutable singleton
  state, exception types, and request scope match the request or worker
  lifetime?
- Are LINQ or collection queries enumerated once when repeated enumeration can
  repeat I/O or nontrivial work, and are collections chosen for their lookup
  and ordering behavior?
- Are DTO mapping, validation, parsing, and normalization performed at the
  boundary that owns them rather than repeated across controllers or callers?
- Do nullable or compiler changes alter runtime behavior, or merely make an
  existing invariant explicit?
- Are logging, serialization, and culture or timezone choices stable under the
  supported runtime?

## 11. Operations and integrations

- Can logs and metrics distinguish validation failure, authorization denial,
  data inconsistency, timeout, cancellation, and external-service failure?
- Do logs contain stable diagnostic IDs without tokens, passwords, or
  unnecessary personal data?
- Can scheduled, background, and replay paths be traced to the same owner and
  policy as interactive behavior?
- Are retries, queues, rate limits, dead letters, and duplicate delivery safe
  where this change reaches them?
- Are CRM, analytics, notification, and integration identities mapped to the
  correct resource and acting principal?
- Are external side effects observable and reconciled when the local transaction
  and remote operation cannot be atomic?

## 12. Verification and residue

- Does each new or changed test protect durable behavior, a stable contract, a
  state transition that callers or users depend on, an authorization boundary,
  data integrity, or a measured performance property?
- Would an existing behavioral test already catch the same regression?
- Does the test assert behavior observable at the public boundary rather than private
  method shape, incidental call order, markup, or temporary migration wiring?
- If a test checks a call count or internal detail, does that detail represent
  the contract being protected?
- Are API, database, browser, migration, or integration checks used when unit
  mocks cannot prove the behavior under review?
- Have old callers, routes, writers, role strings, job payloads, generated
  contracts, comments, and deleted storage paths been assigned to current
  work, deferred cleanup, or proven dead?
- Are debug output, local fixtures, secrets, generated drift, and formatter
  artifacts excluded or resolved?

Do not add a permanent test for dead-code deletion, a simple rename, generated
output already checked elsewhere, an accepted one-off residual, or a state the
actual application cannot produce. See
[testing-and-verification.md](testing-and-verification.md) for evidence levels
and probe discipline.

## Evidence and finding discipline

Use the evidence levels and record fields defined in
[testing-and-verification.md](testing-and-verification.md). A backend
`reproduced` claim must include the permitted target, principal, permissions,
data/state, command or transcript, and result.

An empirical probe proves only the principal, permissions, data, and state it
used. State those conditions. A previous review, fixture, or model suggestion
is context until independently checked. A zero-finding section is valid.

For each confirmed finding, cite the minimum literal paths and anchors needed to verify
it, the baseline behavior or current intent that controls the decision, the
concrete impact, the sound correction or decision, and the evidence level.
Use the [shared review contract](../../full-stack-code-review/references/review-contract.md)
for rubric coverage, free exploration, scope, and classification. Separate
confirmed findings with separate baseline attribution and stage-blocking status
from optional flags. Do not force a result
into every section or stop investigating because an issue may be nonblocking.
