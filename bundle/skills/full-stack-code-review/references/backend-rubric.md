# Backend systems rubric

Apply sections that contain code or contracts on the reached path. A clean
observation is valid. Do not create a finding merely to fill a category.
Use [Testing and verification](testing-and-verification.md) for reachability,
evidence strength, probe records, and test value. Use
[Simplicity and responsibility placement](simplicity-and-placement.md) for
ownership and code-shape decisions.

## 1. Behavior and contracts

- Trace the endpoint, command, job, or event to its actual callers and response.
  Compare before/after behavior with current intent and the invoked stage.
- Check names, identifiers, request/response shapes, validation, status codes,
  errors, DTOs (data transfer objects), API schema, generated clients, and FE
  interpretation as one contract.
- Check the intended meanings of null, empty, absent, inactive, historical, and
  status-bearing values where writers and callers can produce them.
- Distinguish historical records from eligibility for new work; a retained
  record need not confer a current capability.
- Inspect old links, issued tokens, clients, and serialized payloads only when
  they remain reachable or compatibility was explicitly promised.
- Verify that any newly authoritative result is available at the public
  boundary and that unchanged consumers interpret it correctly.

## 2. Authorization and trust boundaries

- Identify the acting identity, requested resource, and authoritative owner of
  permission facts. Check enforcement at the boundary every caller reaches.
- Authorize each read and mutation for that resource and tenant; a broad role,
  route guard, hidden control, or caller-supplied scope is not enough.
- Check missing, stale, historical, soft-deleted, or cross-tenant facts only
  where the actual lifecycle can supply them. Deny access when the contract
  requires current authority.
- Check that authorization precedes mutation, sensitive reads, and external
  effects. Follow background and service callers as well as interactive ones.
- Use current authoritative facts when roles, membership, ownership, or status
  can change during a session. Verify refresh before trusting copied claims.
- Check administrative and service bypasses for explicit scope and visibility.
  A shared helper must preserve differences between capabilities.
- Check input parsing, file/URL handling, raw SQL, HTML, and external payloads
  where untrusted input reaches interpretation or execution. Name the source
  and sanitization, parameterization, or constraint that makes the use safe.

## 3. Data ownership and invariants

- Identify the table, aggregate, service, or external system that owns each
  fact, then inspect every reached reader and writer.
- Look for duplicate writers, copied status, shadow fields, and projections
  that can disagree. Distinguish derived display data from authority.
- Check nullability, uniqueness, foreign keys, cascades, check constraints,
  each fact's source, and lifecycle against the rule they enforce.
- Trace where each relied-on invariant is established and which caller, job,
  import, or script could bypass it. Do not invent a bypass without evidence.
- Keep acting-user, resource, tenant, organization, and external-system IDs
  distinct. Check conversions and joins that could confuse them.
- Verify that not-found, null, empty collection, and invalid state are returned
  according to the contract rather than incidental storage shape.
- If a stronger schema, contract, or owner is warranted, explain affected
  callers and migration consequences rather than adding several local defaults.

## 4. Transactions, concurrency, and idempotency

Idempotency means that retrying an operation does not repeat a harmful effect.

- Identify which writes and decisions must commit or roll back together.
  Check the transaction boundary at the owner of that decision.
- For a concurrency claim, name actual concurrent writers, the timing window,
  prerequisites, and user/data impact. Check lost updates, duplicate work,
  uniqueness, status transitions, and last-owner rules only on those paths.
- For read-check-write logic, compare constraints, conditional updates, locks,
  isolation level, or moving the decision to a stronger owner.
- Inspect lock ordering, transaction duration, timeout, deadlock handling, and
  retries when the reached writers can contend. Do not require stronger
  isolation for an interleaving the application cannot produce.
- Trace API, job, event, and integration retries through their duplicate-detection
  or effect contract. A request ID alone does not prove safe repetition.
- Check cancellation and timeout before, during, and after commit so callers
  can tell whether to retry or reconcile.
- Check whether an external effect can be atomic with local state. If not,
  inspect the existing delivery/reconciliation mechanism before proposing one.

## 5. Failure behavior and external effects

- Trace failure if local SQL succeeds but storage, email, queue, CRM, realtime,
  or another remote operation fails, and the reverse ordering when present.
- Check when notifications/events are emitted relative to commit, their
  duplicate-delivery contract, and how a partial effect is retried or reconciled.
- Inspect validation, authentication, authorization, not-found, conflict,
  inconsistency, cancellation, timeout, and external-error translation at the
  boundary that owns it. Preserve useful client-safe detail.
- Check that expected client errors do not become generic server errors and
  that error payloads do not expose secrets or unnecessary personal data.
- Inspect optional dependencies and fallback paths for reachable obsolete
  behavior or silently lost effects.
- Propagate cancellation through cancellable work; check command, HTTP, and
  queue timeouts against the retry and effect contract.
- Verify that the response and persisted state let the frontend distinguish
  success, failure, and an uncertain outcome requiring reconciliation.

## 6. Data access and performance

- Count database, network, and external calls on a real entry path. Inspect
  loops for N+1 work, meaning one initial read followed by a call per item.
- Check filtering, projection, pagination, stable ordering, parameterization,
  row counts, join multiplication, materialization, and repeated enumeration.
- Inspect duplicate fetches, per-row service calls, unbounded reads, large
  payloads, and independent calls awaited serially. Explain cost using reachable
  input size and call frequency.
- Compare predicates and ordering with indexes the query can use. An index or
  cache needs query evidence, selectivity (the fraction of rows matching a
  condition), write cost, and rollout analysis.
- Check zero, one, many, and representative large inputs only where those
  sizes are reachable; an empty fixture does not establish scaling.
- Separate measured cost from source-shown scaling. Do not label a call-count
  estimate a benchmark or propose optimization from file size alone.

### PostgreSQL execution plans and physical design

- When plan choice or cost is material and uncertain, inspect
  `EXPLAIN (ANALYZE, BUFFERS, SETTINGS)` on representative, permitted local
  data. ANALYZE executes the statement; follow the verification safety rules.
- Record query/parameters, database/schema revision, data size and distribution,
  estimated versus actual rows, join choices, loops, scans, buffer reads/hits,
  sort or hash spills, planning time, and execution time where relevant.
- Inspect correlated subqueries, CTEs (named query expressions) and their
  materialization, DISTINCT/GROUP BY, accidental join multiplication, and
  expressions or casts that prevent index use.
- For a proposed index, check column order, selectivity, partial predicates,
  columns included to avoid table reads, duplicate indexes, storage, write
  overhead, and deployment locks. `CREATE INDEX CONCURRENTLY` cannot run
  inside a normal transaction.
- Check child-side foreign-key indexes when parent updates/deletes reach them,
  cascade breadth, unique-null semantics, and CHECK/NOT NULL/foreign-key
  validation and lock cost at the actual rollout size.
- Check timezone/date handling, enum mappings, identifier/email normalization,
  and NULL versus empty collection behavior against both callers and storage.
- If permitted data is unrepresentative or plans are unavailable, state the
  limitation; do not claim measured production performance.

## 7. Caching and state coherence

- Identify the cached value, authority, key, scope, lifetime, and invalidation
  owner. Is the fact stable enough for that lifetime?
- Trace every reached write, direct SQL path, job, import, retry, and other
  service that can refresh or bypass invalidation.
- Check authorization, tenant, ownership, and status facts copied into tokens
  or caches against their current-authority requirement.
- Inspect cache keys for identity/resource/filter collisions and invalidation
  order relative to commit and external effects.
- Check whether an old response or stale projection can overwrite a newer
  client context. Follow the result through the FE state and rendering rules.
- Verify that service results distinguish absent data, an empty collection,
  denial, and failure according to the contract.

## 8. Migrations and rollout

- Map application readers and writers before judging schema changes. Include
  scheduled jobs, queues, imports, issued data, and unchanged clients.
- Check each schema state in the actual deployment sequence, including old/new
  binary overlap only when the rollout permits it.
- Move readers before destructive removal and writers before reconciliation
  or backfill where the contract requires that ordering.
- Inspect preflight conditions (checks before changing state), transaction
  boundaries, alignment with the journal of executed migration steps, replay,
  convergence (repeated runs reach the same intended state), duplicate effects,
  constraints, foreign keys, cascades, and postconditions.
- Check that failure leaves a known state and names the unsupported condition;
  do not add defensive branches for invariant-forbidden data.
- State rollback or forward-fix assumptions for irreversible steps, including
  data preservation and compatibility promises.
- Use only explicitly authorized rehearsal evidence. In a read-only review,
  inspect scripts and existing results and name unverified postconditions.

## 9. Dependencies and integrations

- Trace each changed dependency or external API from its actual caller. Check
  installed versions, public contract, request mapping, authentication, and
  response/error handling using local code or authoritative versioned docs.
- Verify resource and acting-principal identity mappings in CRM, analytics,
  notification, storage, and other reached systems.
- Check client lifetime, connection reuse, timeouts, cancellation, rate limits,
  retries, payload size, and duplicate delivery at the integration boundary.
- Inspect dependency injection and fallbacks: required behavior needs required
  dependencies; optional behavior needs a visible, intended absence outcome.
- Compare adapters and shared helpers with the placement reference. Reuse must
  preserve authorization, lifecycle, transaction, and failure differences.
- Do not add a compatibility layer for a hypothetical client or upgrade an
  unrelated package as part of the review recommendation.

## 10. Backend language and framework quality

- Use the actual runtime/framework version and repository architecture to judge
  request scope, worker scope, serialization, validation, and error handling.
- Check asynchronous I/O, blocking calls, avoidable serial waits, cancellation,
  disposal, connection/transaction lifetime, and mutable shared state.
- Check collection choice and repeated evaluation where lookup cost, ordering,
  or repeated I/O matters. Do not optimize trivial enumeration without impact.
- Check mapping, parsing, normalization, and validation at their enforcing owner
  rather than repeating them in controllers and callers.
- Check nullability, type casts, compiler suppressions, culture, and timezone
  against actual runtime behavior. A type annotation is not proof of a writer
  invariant, and a representable state is not proof of reachability.
- For .NET paths, inspect `.Result`, `.Wait()`, `Task.Run` around I/O,
  cancellation tokens, dependency-injection lifetimes, disposables, LINQ
  (language-integrated query) evaluation, and DTO mapping where they occur.
- Assess helpers, wrappers, and layers by the ownership and flow they clarify;
  a larger structural recommendation can be simpler than duplicated local fixes.

## 11. Operations and observability

- Can logs and metrics distinguish denial, validation, data inconsistency,
  cancellation, timeout, and external failure on this flow?
- Check stable diagnostic/resource IDs and correlation across request, job,
  query, and external effect without logging credentials or needless personal
  data.
- Trace scheduled, background, replay, and interactive paths to the same owner
  and policy when they implement the same rule.
- Inspect retries, rate limits, queue visibility, dead-letter handling, and
  alerts changed by this flow. State what an operator can detect and recover.
- Check that partial external effects can be found and reconciled. Do not
  recommend generic logging volume or new dashboards without a diagnostic gap.

## 12. Verification and residue

- Use the verification reference to judge tests, integration checks, and gaps;
  mocks do not prove database, browser, or remote-delivery behavior.
- Inspect altered fixtures and assertions for real behavior they no longer
  distinguish. A passing changed test is evidence to examine, not automatic proof.
- Search old callers, routes, writers, role strings, payloads, generated
  contracts, comments, and storage paths affected by removals or renames.
- Classify remaining material as current work, explicitly deferred with reason,
  or proven dead. Recommend removing obsolete code only within this change.
- Check debug output, local shims, secrets, fixture data, generated drift, and
  formatter/package-manager artifacts that do not belong to the behavior.
- Report evidence gaps and their stage impact. A source-level design assessment
  may be supportable while runtime or release claims remain unverified.

Apply the [shared review contract](review-contract.md) for rubric coverage,
free exploration, scope, and classification. Prioritize concrete, reachable
findings with separate stage-blocking status. Keep nonblocking defects as
findings and optional improvements or non-required gaps as flags.
