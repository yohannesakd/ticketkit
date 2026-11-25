# QA planning and evidence

## Reachability before recommendations

Before requesting handling, a test, or a probe, establish:

```text
entry point -> caller/authorization -> writer or transition
            -> prerequisite data/state -> observable outcome -> impact
```

Name actors, permissions, data, status, and timing/frequency when they affect
the claim. Distinguish current paths from new paths explicitly introduced by
the plan. Domain invariants, constraints, and rejected states remain facts
unless a concrete path bypasses them. A representable state is not necessarily
a permitted or practically reachable state.

Races, retries, caches, historical data, deployment overlap, and integrations
need specific writers, timing, consumers, or external boundaries. An ordinary
logical contradiction can be established directly from the plan and controlling
contract. Neither case requires running future code to demonstrate that the
proposal needs correction.

## Evidence levels

Use the existing review evidence vocabulary, with the subject made explicit:

- `reproduced`: an observation from an actual permitted running system, backed
  by an assertion, transcript, query result, or artifact. Usually this supports
  a current-state fact, never the unimplemented proposal.
- `mechanism`: the caller chain and enabling data/state are established without
  executing the outcome. For proposed behavior, distinguish verified current
  facts from explicit proposed steps; this can support a predicted failure,
  not a claim that it happened.
- `structural`: reasoning from literal documents or source, with runtime or
  reachability conditions not fully established. A direct plan contradiction
  may still be confirmed at this level; do not upgrade a runtime risk.
- `unverified`: a named source read, fact, decision, or probe is still needed.

Evidence level and observation category are separate. A confirmed conflicting
requirement need not be reproduced. A proposed algorithm cannot inherit
`reproduced` from a passing current-state test. An existing defect is a baseline
fact unless the proposal introduces, depends on, or promises to fix it; record
unrelated defects separately without silently expanding scope.

Record source path/lines and revision or document hash. For empirical evidence,
also record origin/date, exact command or interaction, target, runner, role,
permissions, data/fixture state, result, and limitations. Preserve provenance
when citing evidence obtained before this review. A probe proves only the
identity, data, state, and boundary it exercised.

Review commands remain subject to the SKILL.md read-only boundary. Existing DB,
migration, browser, integration, or performance evidence may be read; future
checks can be specified without executing them. A command printed in a QA plan
is not authorization to run it.

## Audit the coverage model

Read the QA plan that governs the selected technical scope. A workspace may
retain another feature's `qa-plan.md`; resolve by scope and current decisions.

Map approved requirements and plan units to affected surfaces, changed roles,
reachable states, QA case IDs, and evidence methods. Preserve ticket scope/case
IDs and identify uncovered requirements or roles. When the workflow requires
full mapping, a missing required mapping is a planning blocker; a not-applicable role or surface needs a written
reason and the approval required by that workflow. The reviewer cannot grant
that approval.

Each case needs enough information to execute later:

- target and relevant configuration, without credentials;
- role and permission, route/endpoint, starting data/state and prerequisites;
- actions or exact focused command, with any setup effects identified;
- concrete visible, contract, data, or side-effect outcome;
- evidence to retain and how it distinguishes success from failure; and
- dependencies, authorized setup/cleanup needs, or explicit blocking gaps.

One case may cover multiple roles or surfaces when their relevant behavior is
equivalent and the matrix explains why. Do not multiply permutations from type
possibilities or require every error category for every operation.

For future checks that require writes or remote access, identify those
requirements and the later authorization needed. They are outside execution
of this review, not automatically invalid QA. Verify that proposed data setup
can create the required permitted state and that destructive setup/cleanup is
not hidden in a routine test command.

## Choose the proving boundary

- Source/caller inspection establishes ownership, control flow, existing
  enforcement, and structural feasibility.
- Unit/service checks suit local deterministic behavior and stable public
  contracts that do not depend on a real browser or database.
- API/contract checks prove request/response/status, authorization, and
  generated-client agreement at the relevant boundary.
- Browser checks prove user interaction, semantics, focus, real layout/styles,
  routing, hydration, and paired behavior. Plan a realistic browser
  case for every user-facing surface, with route, role, state, viewport,
  sequence, visible result, and relevant request/state outcome.
- Database checks prove constraints, persisted state, real query behavior,
  cardinality, and performance where mocks cannot. Specify them only when
  those boundaries are reached and for later authorized execution.
- Migration rehearsal proves preflight, failure state, transaction behavior,
  replay, convergence, old/new overlap, and postconditions. Its target and
  cleanup must be explicit; a unit test of migration text does not replace it.

For meaningful before/after comparisons, plan matched route, role, data,
viewport, and interaction against the named behavior baseline. Prefer paired
captures or recordings only where they help establish the change. A local UI
may still use remote services; verify target assumptions and plan controlled
evidence accordingly.

Use one strong proving check where possible. Broaden when multiple callers or
high-impact data/security/rollout behavior require it, not to inflate a test
count. Review fixture differences that could hide the real state.

## Which permanent tests earn their cost

For each proposed test, name the durable reachable behavior or stable contract,
the gap in existing coverage, and a likely later change that could break it.
Relevant contracts include authorization, data integrity, transaction and
idempotency, user-visible state, API semantics, integration effects, browser
lifecycle, migration postconditions, and measured performance.

Reject tests whose only purpose is preserving an intermediate development fix,
dead-code deletion, a rename, private method shape, incidental call order,
wrappers/classes, generated output already checked elsewhere, or an unreachable
state. If a development mistake also exposes a real durable contract gap,
judge that contract on its merits; the mistake itself is not the justification.

Semantic DOM relationships and documented public contracts can warrant tests.
Exact class names, design tokens, or wrapper counts are not substitutes for
behavior or browser layout evidence. A call count needs an actual protected
performance or side-effect contract. Avoid brittle snapshots and mocks that
make the decisive boundary disappear.

Separate existing adequate coverage, useful proposed tests, redundant/brittle
tests, and temporary focused validation. The review proposes changes to QA;
it does not write tests or silently revise the ticket's matrix.

## Evidence required now versus later

Design readiness needs enough current evidence to settle ownership, feasibility,
reachable behavior, and material design choices, plus an executable QA plan.
Tests of future code and future browser captures normally belong after
implementation. Their absence is not a plan defect if setup, expected outcome,
evidence method, and necessary dependencies are resolved.

A missing current contract read, unknown writer, unavailable prerequisite,
contradictory requirement, or unproven assumption that could change the design
can block readiness. For each gap, state the affected decision, what evidence
would settle it, why it matters now or later, and its effect on the judgment.
Do not claim QA passed or release readiness from a complete QA plan.
