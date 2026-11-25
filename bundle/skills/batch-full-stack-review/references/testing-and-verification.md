# Testing and verification

Use this reference when judging existing tests, proposing missing coverage, or
running checks. Verification is part of the evidence for a review decision; it
does not authorize mutations outside the declared review boundary.

## What deserves a test

Keep or request tests for behavior that is durable and reachable from the
current contract. For each test, name the public behavior or invariant it
protects and the regression it would catch. This includes:

- user-visible behavior and state transitions that callers or users depend on;
- authorization, identity, tenant, and permission boundaries;
- data integrity, nullability, uniqueness, transaction, and idempotency rules;
- stable API or generated-client contracts;
- migration and rollout postconditions;
- integration, queue, job, notification, and external side-effect behavior;
- lifecycle, SSR/hydration, focus, routing, and other browser behavior; and
- measured performance properties that could regress.

Do not create a permanent test merely because an intermediate implementation
mistake once occurred. Avoid tests for unreachable states, dead-code deletion,
simple renames, private method shape, incidental call order, markup or CSS
details without a contract, generated output checked elsewhere, or speculative
compatibility paths.

A changed test is evidence to inspect, not proof that the behavior is correct.
Check what it exercises, what it fails to distinguish, and whether an existing
behavior test already protects the same regression.

## Choose the narrowest proving check

Use the smallest check that can prove the claim:

- **Source and caller inspection** for ownership, control flow, and structural
  claims.
- **Unit or service test** for local deterministic rules and durable boundary
  behavior that does not require the real stack.
- **API or contract check** for request, response, status, authorization, and
  generated-client agreement.
- **Browser or end-to-end check** for real DOM semantics, focus, routing,
  hydration, computed styles, user interaction, or cross-layer behavior.
- **Database query or plan** for current data, cardinality, constraints,
  readers/writers, and performance claims.
- **Migration rehearsal** for preflight, transaction, replay, convergence,
  old/new binary overlap, and postconditions, only on an explicitly permitted
  target.

Widen a check when multiple sections or callers depend on the behavior, or when
a failure could affect security, persisted data, or release readiness. Do not
run a broad suite just to produce a reassuring number when a focused behavior
check answers the question.

## Evidence record

Record the exact command or probe, repository and revision, target, runner,
principal, permissions, fixture or data state, configuration that can change
the result, result, and limitations. An empirical result proves only the
principal and state it used. A local fixture with no rows does not prove
behavior for a principal with rows; a unit mock does not prove database or
browser behavior.

Direct source anchors and exact check/results in the compact report suffice
for ordinary reviews. Separate evidence IDs and ledgers apply only to formal
or exhaustive records; runtime claims retain their target and state limits in
either mode.

Use these evidence levels:

- `reproduced`: fired against the permitted running system and supported by a
  transcript, assertion, query result, or artifact;
- `mechanism`: the relevant path, enabling conditions, and failure mechanism
  are established without observing the failure in execution. Source inspection
  can establish this level;
- `structural`: source-supported concern with unresolved reachability or
  enabling conditions; retain it as a candidate or gap until the mechanism is established;
- `unverified`: a named source read or probe is still required.

Do not upgrade `structural` or `mechanism` to `reproduced` because a test seems
likely to pass. Do not report runtime, browser, database, migration, or
integration evidence that was not obtained.

## Reachability check

Before asking for a test or probe, identify:

```text
entry point -> caller/auth path -> writer or state transition
             -> prerequisite data -> observable behavior -> impact
```

Confirm the identity, permissions, data, status, timing, and frequency that
make the path real. Treat domain constraints and application invariants as
facts. If no permitted path can produce the state, mark the scenario out of
scope rather than adding defensive test coverage.

For a race, retry, cache, deployment, or integration claim, name the concrete
writers, timing, queue or external boundary, and failure effect. A theoretical
interleaving without a reachable mechanism is not a test warrant.

## Frontend verification

Prefer tests through public component, route, store, composable, or API
contracts. Use the real app context needed by the behavior: router, Pinia,
provide/inject, suspense, SSR, browser, or accessibility tree. Test loading,
empty, error, forbidden, unauthenticated, and ready states when the changed
request can reach them.

Avoid snapshot-only proof and assertions that merely preserve a wrapper,
class, selector, or private component arrangement. Assert DOM structure or
classes when they are the semantic, accessibility, layout, framework, or
documented integration contract. Test request races, watcher cleanup, route
changes, and hydration only when the changed flow exposes them.

## Backend, database, and migration verification

Use service or API behavior for authorization and error contracts. Use database
queries for constraints, readers, writers, nullability, and representative
data. Use a query plan only when the query and permitted local data make the
cost uncertain. Use migration rehearsal to check schema states, ordering,
rollback or forward-fix behavior, replay, convergence, and old/new binary
compatibility.

Do not point a command at a remote or production-like target because an
environment variable supplies its URL. If the local stack or permitted data is
unavailable, record the missing evidence and its effect on the judgment.

## Reporting verification gaps

Report tests that exist, tests that are missing, and tests that assert no
durable behavior or contract separately. For each gap, state the decision it
limits, the exact missing evidence, and whether an explicit release condition
requires it. A missing browser, database, or migration probe is not a blocker
by itself. Make it a blocker only when the requested gate requires that proof
or the source establishes a reachable release risk. Otherwise record it as a
flag and leave the gate unchanged.
