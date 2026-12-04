# Backend systems plan rubric

Use these as suggested questions under the shared review contract's scope fence
and blocker bar. Check only paths directly changed or broken by the plan. Do not
audit untouched code or block on rare retryable errors or minor UI/order races.

Judge the proposed contract against current code, actual callers, and approved
intent. For every reached topic below, decide whether the plan resolves the
choice, inherits a verified existing mechanism, leaves a material decision
open, or lacks evidence. Do not require implementation syntax when an existing
pattern already settles it. Do not dismiss an omitted authorization or data
decision as an implementation detail.

Keep observed source, intended behavior, proposed mechanism, and assessment
separate. A backend concern needs a real entry point, actor, authorization
path, writer/state prerequisite, and impact. For new behavior, establish that
the approved proposal would create that path; do not require it to exist today.
Use [QA and evidence](qa-and-evidence.md) for evidence strength and limits.

## 1. Behavior and contracts

- Does each endpoint or job serve required behavior? Is an existing contract
  sufficient, or does a new endpoint, response field, or operation earn its cost?
- Do route names, identifiers, requests, responses, errors, DTOs, generated
  types, and FE use express one meaning? Trace every affected consumer,
  including unchanged clients, exports, jobs, and integrations.
- Are null, empty, missing, inactive, historical, and status values defined
  where their distinction changes behavior? Does the proposal preserve the
  repository's established meanings elsewhere?
- Does the plan distinguish historical record visibility from eligibility for
  new work? Check current readers before treating older data as invalid.
- Which behavior remains unchanged? Which old links, clients, serialized
  payloads, or compatibility promises are reachable or explicitly supported?
  Avoid inventing compatibility for unsupported callers.
- Can the acceptance criteria be observed at the actual request or user
  boundary, rather than only in an internal helper?

## 2. Authorization and trust

- Name the canonical identity and resource owner used at each read or mutation.
  Does the proposed path authorize the requested resource, not merely a broad
  persona or organization? Trace route, service, job, and alternate callers.
- Will authorization precede sensitive reads, writes, and effects? Can a
  caller bypass a check moved into a UI, controller, or shared helper?
- When membership, role, ownership, or status can change, which current facts
  establish access? Could a token, cache, copied field, or historical row be
  mistaken for current authority on the actual path?
- Where the product requires denial, account for reachable missing, stale,
  cross-organization, unactivated, or historical facts. Do not invent these
  states where writers and constraints prohibit them.
- Are admin/service bypasses deliberate, narrow, and observable? Does a
  proposed shared helper preserve capability-specific differences for every
  caller rather than silently broadening access?
- Can a stronger shared boundary make FE/BE trust explicit and remove repeated
  local checks? Name the bypass it closes and the callers it must preserve.

## 3. Data ownership and invariants

- Identify the table, aggregate, service, or external system that owns each
  fact. Does the proposal add copied status, shadow fields, duplicate writers,
  or conflicting sources of truth? Can an existing fact serve the need?
- Map all current writers and planned writers, including direct SQL, jobs,
  imports, scripts, and administrative paths. Identify which boundary enforces
  each invariant for them.
- Check nullability, uniqueness, foreign keys, cascades, checks, provenance,
  and lifecycle against actual schema and migration history. Do proposed
  model types faithfully represent that contract?
- Keep user, resource, company, organization, brand, tenant, and supplier
  identities distinct. Verify joins and mappings that translate between them.
- Could partial, historical, soft-deleted, or stale records be used as active
  authority? Establish the writer and consumer before recommending handling.
- If the plan trusts an invariant, show where it holds. If it proposes a new
  constraint or owner, account for existing data, every writer, and rollout
  before assuming that stronger invariant is already true.
- Define null, empty collection, not-found, and error outcomes at the owning
  contract. Do not add normalization solely to hide an inaccurate type.

## 4. Transactions, concurrency, and idempotency

- Which related writes must commit or roll back together? Does the plan name
  the service/repository owning that business decision and transaction?
- Trace concrete concurrent writers and timing before claiming duplicate work,
  lost updates, a last-owner/status race, or duplicate effects. Check whether
  current constraints already rule out the proposed failure.
- For a read-check-write sequence, would a constraint, conditional update,
  lock, transaction, or different owner be needed? Choose from the actual
  integrity rule and workload; stronger isolation is not a default.
- Are retries safe for API commands, jobs, events, handlers, and migration
  steps? Name the identity or persisted result that makes repeated work safe
  where the contract requires it.
- What does cancellation or timeout leave committed? Can the caller tell
  whether retrying is safe? Does the plan distinguish request cancellation
  from cancellation of work already accepted by a background owner?
- Are ordering and idempotency decisions missing, or are they already supplied
  by a verified existing mechanism the plan reuses?

## 5. Failures and side effects

- Trace write/commit/effect order for SQL, email, storage, CRM, realtime,
  queues, events, and external calls. What observable state remains if one
  succeeds and the next fails?
- Are notifications emitted after commit and no more often than the contract
  allows? Where atomicity is impossible, does an existing recovery or
  reconciliation path apply? Do not add a new delivery system without need.
- Assign validation, authentication, authorization, missing-resource, conflict,
  timeout, inconsistency, and dependency failures to the boundary that can
  translate them correctly. Preserve client-safe messages and useful
  diagnostics without exposing sensitive data or converting expected client
  errors into generic server failures.
- Could an optional dependency, fallback, catch block, or compatibility branch
  silently execute obsolete behavior or report success after partial failure?
- Do timeouts and cancellation propagate through the relevant async calls,
  with retry behavior that matches the dependency contract?
- Is the proposed failure handling necessary for a reachable path? A verified
  native framework error path may be sufficient; cleanup can still require
  `finally` without adding a catch-and-rethrow layer.

## 6. Data access and performance

- Inspect existing queries and planned query shapes: cardinality, joins,
  filters, ordering, pagination, parameterization, projection, materialization,
  and repeated enumeration. Does the proposal change the amount of work?
- Count database, network, and external calls on reachable loops. Check N+1
  queries, repeated fetches, per-row services, unbounded reads, oversized
  payloads, and unnecessary serial requests against expected input shape.
- Are calculations or formatting duplicated across FE and BE? Would moving
  presentation derivation avoid payload/query work while keeping authoritative
  decisions at an enforcing boundary?
- For proposed indexes, cite the query/predicate/order, selectivity evidence,
  existing indexes, write cost, and migration impact. For caches, also establish
  lifetime and invalidation. Do not propose either from a vague speed claim.
- Check case normalization, enum mapping, UTC/local-time behavior, NULL and
  empty-collection semantics, and how the actual database translates queries.
- Distinguish a proven scaling mechanism from an unmeasured estimate. A query
  plan or representative-data measurement may be a later QA requirement;
  this review must not access a database to obtain it. Mark any design decision
  dependent on unavailable cardinality or performance evidence unverified.

## 7. Cache and state coherence

- What is cached, under which key/scope, for how long, and by which owner?
  Is it stable enough for that lifetime? Could identities or tenants share it?
- List all writers that must invalidate, refresh, or bypass it, including jobs,
  direct SQL, data operations, retries, and other services.
- Are dynamic permission, membership, status, firm/tenant scope, or ownership
  facts read from current authority? If cached, is the refresh contract sound
  for the approved behavior?
- Can late responses overwrite newer state? Trace the FE consumer and its
  context changes along with the service cache or response generation.
- Does the contract preserve distinctions among loading, empty, error, denied,
  stale, and ready outcomes that the UI must represent?

## 8. Deployment and migration compatibility

Review application readers and writers before the migration design.

- Map actual deployment order and old/new application overlap against each
  schema state. Move readers before removing their storage; move writers
  before reconciliation/backfill when continued writes would invalidate it.
- Include queued payloads, scheduled jobs, serialized role strings, tokens,
  issued links, generated clients, and external consumers where reachable.
  Does an additive-looking change alter an existing meaning or default?
- Does the plan define preconditions, preflight failures, transaction limits,
  migration journal behavior, replay, convergence, idempotency, constraints,
  cascades, and postconditions at the relevant steps?
- What state remains after failure? Is rollback possible, or does the plan
  need a forward fix? Do not promise reversibility for irreversible data loss.
- Does proposed backfill preserve identity, provenance, historical meaning,
  and concurrent writes? Is verification strong enough to detect omissions?
- Specify later rehearsal target, authorization, representative data,
  replay/overlap checks, and cleanup ownership where needed. Do not perform
  rehearsal in this review. Local migration filenames do not prove a reserved
  migration number; record missing reservation evidence for later authorized
  confirmation without claiming a number.

## 9. Ownership and dependencies

- Does one component own each rule, or would controllers, services, SQL, and
  clients reconstruct it differently? Would removal or movement clarify it?
- Does an abstraction share behavior, contract, lifecycle, and failure
  semantics, or conceal capability-specific policy behind flags?
- Are required dependencies explicit and optional ones genuinely optional?
  Check dependency direction across API, service, repository, and storage.
- Do proposed wrappers, normalizers, fallback paths, compatibility layers,
  or defensive branches protect a demonstrated contract or only an imagined
  state? Compare reuse and direct implementation using actual callers.
- Would a stronger schema/typed contract, shared owner, or cross-layer redesign
  make future trust easier to establish? State the benefit, migration cost,
  affected callers, and verification; a larger change can be justified.

## 10. Runtime and language quality

- Check the actual language/runtime and repository practices behind the
  proposed approach. Can async remain async throughout, with cancellation
  through cancellable work and no accidental blocking?
- Do dependency-injection lifetimes, disposal, request scope, background scope,
  and mutable singleton state fit the proposed lifecycle?
- Where LINQ or collections are involved, can repeated enumeration repeat I/O
  or expensive work? Are lookup, order, and materialization choices suitable?
- Do DTO mapping, parsing, validation, and normalization belong to one owner?
  Do nullability/compiler changes describe a proven invariant or hide a real
  runtime mismatch? Avoid casts/defaults that only silence the mismatch.
- Check exception behavior, serialization, logging, culture, and timezone
  semantics for changed boundaries. Do not demand line-level implementation
  choices that the current framework and repository pattern already settle.

## 11. Operations and integrations

- Can existing diagnostics distinguish validation, denial, inconsistency,
  timeout, cancellation, and dependency failure for the new path? Add only
  diagnostics needed to operate or verify it, with stable IDs and no secrets
  or unnecessary personal data.
- Do scheduled, replay, background, and interactive paths use the same owner
  and policy where required? Check retries, queues, rate limits, dead letters,
  duplicate delivery, and failure recovery only where the design reaches them.
- Are CRM, analytics, notification, and integration identities mapped to the
  right resource and acting principal? Are payload changes compatible with
  existing consumers and delivery order?
- Can an operator detect and reconcile a partial external effect that cannot
  commit atomically with local state? Is rollout dependent on unavailable
  operational capability or external coordination?

## 12. Verification and residue

- Do planned tests protect durable public behavior, authorization, integrity,
  state transitions, stable contracts, or measured performance? Would existing
  tests catch the same regression? Apply the full QA reference.
- Do mocks omit the database, API, migration, or external boundary that must
  prove the claim? Name the appropriate later check and expected evidence.
- Does the plan assign surviving callers, routes, writers, role strings, jobs,
  generated contracts, comments, fixtures, and removed storage paths to the
  implementation, accepted deferral, or proven-dead removal?
- Does it remove obsolete handling created by its own redesign without
  absorbing unrelated cleanup? Are temporary bridges given a real owner and
  removal condition?
- Are debug output, secrets, local fixtures, generated drift, and formatter
  churn kept out of the proposed deliverable?

Record material clean decisions as well as findings. Use exact plan-unit and
source anchors, concrete impact, and a justified correction or open choice.
A lack of new backend code is not a reason to skip its reached contract.
