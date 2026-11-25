# Testing and verification

Verification supports a review decision; it does not grant implementation,
database-write, remote-access, or application-launch permission. Use the
[skill's safety boundary](../SKILL.md) before running checks.

## Establish reachability first

Before handling a scenario or requesting a test, trace:

```text
entry point -> actor/permissions -> caller/authorization path
-> writer or state transition -> prerequisite data -> observable outcome/impact
```

Confirm supported identities, data, status, timing, and frequency when they
change the risk. Treat established domain invariants and enforced constraints
as facts. A type, table, or isolated function representing a state is not
evidence that the application can produce it.

For race, retry, cache, deployment, or integration claims, identify concrete
writers, the timing or delivery boundary, and the harmful effect. If no
permitted path produces the state, exclude the scenario rather than adding
handling or coverage. Source-proven reachability remains valid even when a
local fixture lacks the needed rows.

A design recommendation can change ownership, schema, contract, or an invariant
when concrete evidence supports it. Explain the behavior and transition using
[Simplicity and responsibility placement](simplicity-and-placement.md);
do not treat a proposed future state as an existing defect.

## What deserves a durable test

Inspect existing tests first. Recommend a permanent test only when it protects
reachable, durable behavior existing tests miss and a likely later change could
break. Name the public behavior/invariant and the regression it catches.
Useful targets include:

- user-visible behavior and important state transitions;
- authorization, resource/tenant scope, identity, and permission;
- stable API and generated-client contracts;
- data integrity, transactions, concurrency, and retry safety;
- durable migration/rollout postconditions;
- jobs, queues, integrations, notifications, and external effects;
- lifecycle, rendering, hydration, focus, routing, and other browser behavior;
- material, measured performance properties.

Do not add tests merely to record an intermediate development mistake. Avoid
tests for dead code, simple renames, private method shape, incidental call order,
markup/classes without a contract, generated output checked elsewhere,
temporary wiring, hypothetical clients, or invariant-forbidden states.

Changed tests and fixtures are evidence to inspect. Check what they exercise,
what outcomes they distinguish, and whether mocks remove the real boundary.
Snapshot or unit-test success does not prove browser, database, or integration
behavior the check never reached. Internal counts or structure are appropriate
only when they express the public performance, semantic, accessibility, layout,
framework, or documented integration contract.

The review may recommend or judge tests; it does not edit them.

## Choose the smallest proving check

- Source and caller inspection settle control flow, ownership, duplication,
  invariants, and structural claims.
- Focused unit/service tests settle deterministic public boundary behavior that
  does not need the real stack.
- API/contract checks settle requests, responses, status/error mapping,
  authorization, and generated-client agreement.
- Browser/end-to-end checks settle actual DOM, focus, computed layout,
  navigation, hydration, lifecycle, and paired behavior.
- Database reads/plans settle data shape, cardinality, constraints, query
  behavior, and scaling.
- An explicitly authorized migration rehearsal settles preflight, transactions,
  replay/convergence, ordering, and postconditions.
- Focused build/type/lint checks settle language/framework integration concerns;
  they do not prove user behavior.

Widen checks when shared callers or security, persisted data, or release
conditions require it. Do not run a broad suite merely for a reassuring count.
Use the real router, store, provider, SSR, database, or browser context needed
by the claim instead of mocking away what must be proven.

## Inspect checks before execution

Confirm the exact permitted local target and side effects. Inspect scripts and
environment resolution for remote URLs, database setup, migrations, generated
source writes, automatic fixes, external calls, and notifications.

Do not run mutating setup, API operations, or database tests without explicit
permission for those operations, even against a local target. Do not use a
production-like backup as an application database. Read existing results or mark
the needed evidence unverified when the boundary prevents obtaining it.

PostgreSQL EXPLAIN ANALYZE executes the statement. Use it only for a proven
read-only statement on representative permitted local data; check functions
and triggers as well as the SQL verb. Use an enforced read-only transaction
where supported. Writes or migration rehearsal need separately scoped permission.
Plain EXPLAIN can provide an estimated plan, but it is not measured execution.

Do not use formatting/fix modes or regenerate contracts as a verification step
in this read-only review. Ordinary check outputs may be captured in the agreed
report location; they do not permit modifying reviewed files.

## Evidence levels and records

Use these levels consistently:

- `reproduced`: exercised against the permitted running system with an exact
  transcript, assertion, query result, or artifact.
- `mechanism`: the relevant path, enabling conditions, and failure mechanism
  are established without observing the failure in execution. Source inspection
  can establish this level.
- `structural`: source-supported concern with unresolved reachability or
  enabling conditions; retain it as a candidate or gap until the mechanism is established.
- `unverified`: a named source read or probe remains necessary.

A unit test may reproduce its local rule; it does not reproduce the full flow.
Do not upgrade a claim because a test should pass or because a previous reviewer
said it does.

For formal or exhaustive records, retain an evidence ID, repository
and revision/capture, path/anchor or exact command/transcript, permitted target,
runner, principal (acting user or service), permissions, fixture/data state,
relevant configuration, result, and limitations. Use not applicable where a
source-only record has no runtime actor or target. Do not store credentials.

For focused source findings, direct path/line and revision references suffice; no separate ledger is required.

For runtime claims at any depth, name the actual identity, permissions, rows/state, and
input shape. A probe proves those conditions, not every tenant or workload.
Separate observed facts, current authority, inference, and conclusion.

## Gaps and stage impact

Report existing durable coverage, missing durable coverage, tests with no lasting
behavioral value, and unavailable runtime evidence separately.

Each gap names the decision it limits, missing source/probe/permission/data or
product choice, and its effect on the invoked stage. Missing browser, database,
or migration evidence is not a blocker by itself. Make it a blocker only when
the requested gate requires that proof or the source establishes a reachable
release risk. Otherwise record it as a flag and leave the gate unchanged. Do not
claim runtime success, rollout safety, or production performance without the
corresponding evidence.
