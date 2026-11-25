# Full-stack review rubric

Use this file as suggested questions for the paired flow and the relationships
between its decisions. Assess relevant topics and explore additional questions
using the [shared review contract](review-contract.md). Its coverage,
exploration, scope, and reporting policy applies throughout this rubric.
The questions are not an exhaustive checklist or a numerical score.

## Detailed references

- [Backend systems](backend-rubric.md): behavior, authorization, data ownership,
  transactions, failures, queries and database plans, caches, rollout,
  dependencies, runtime quality, operations, and residue.
- [Nuxt and Vue frontend](frontend-nuxt-vue-rubric.md): routes, rendering, state,
  requests, components, templates, semantics, accessibility, visible states,
  styling, performance, and browser evidence.
- [Simplicity and responsibility placement](simplicity-and-placement.md):
  whether a rule or unit should stay, be removed, reused, extracted, moved,
  or rewired across FE, BE, shared contracts, and storage.
- [Testing and verification](testing-and-verification.md): practical
  reachability, evidence levels, record fields, test value, and safe probes.

Read relevant sections of the backend, frontend, verification, or simplicity
references before judging a reached topic that needs their detail. Keep detailed
rules in those files rather than repeating them here.

## Establish one behavior

Identify the user or system outcome, entry point, actor, authority documents,
baseline behavior, intended change, and current stage. Distinguish implemented
behavior from planned work and claims of completion.

Trace the complete reached path:

```text
FE route/action -> component/store/composable -> client request/type
-> API -> resource authorization -> service/query/transaction
-> data/job/external effect -> response/error -> UI state and next action
```

FE means frontend; BE means backend. A composable is a reusable Vue function
that owns stateful behavior or lifecycle work. Mark a layer unchanged or
unreached with a reason rather than assuming it has no relevance.

## Paired contract questions

- Do method, route, identifiers, headers, payload, generated types, nullability,
  enum/status meanings, response shape, and error handling agree from producer
  to consumer? Trace each material field rather than trusting generated output.
- Does the actual actor reach the same authorization and resource scope through
  browser, API, job, and other callers on this flow? Client visibility is not
  evidence of backend enforcement.
- Does a write update authoritative state, derived responses, caches, and UI
  together as intended? Can a reachable refresh, retry, or context change leave
  the user seeing stale or misleading state?
- Do failure and cancellation leave data and external effects in a known state,
  and does the response let the UI show the correct outcome and next action?
- Are unchanged paired callers compatible with the changed contract? Inspect
  their current code and, for removals, their baseline behavior.
- Do surviving readers, writers, jobs, payloads, routes, and generated clients
  still reach removed fields or behavior? Review migration ordering only after
  this map is established.
- Did a changed fixture, mock, selector, or expected response hide a contract
  failure elsewhere in the flow?

## Responsibility and shared-unit reconciliation

Use the simplicity reference to challenge the current owner of calculations,
validation, normalization, static data, components, helpers, and queries.
Compare FE, BE, shared contract, storage, or no implementation as possible
placements. Identify duplicate work and compare keeping local code with reuse,
extraction, movement, strengthening, or removal using real callers and lifecycle.

Before final synthesis, map decision -> evidence -> owner -> consumer. Check
shared authorization inputs, identity/resource scope, transaction and side-effect
boundaries, response meanings, client state, and rollout dependencies. A similar
name alone is not a relationship; require a caller, writer, contract, or rollout
dependency.

One hunk may support several decisions. Consolidate findings only when their
mechanism, impact, owner, correction, and evidence limits match. Keep independent
assessments for decisions that share evidence but ask different questions.
If a boundary or capture changes, retain prior references, explain the change,
and reassess affected decisions and dependent conclusions.

Record the relationships checked, any ownership or shared-unit conclusions,
findings merged or kept separate, rollout interactions, and remaining gaps.
A clean result is valid; say which evidence closed the relevant question.

## Finding discipline

For each candidate issue, separate literal behavior, approved intent,
concrete impact, and conclusion with evidence. Use the evidence levels in the
verification reference. Establish a practically reachable actor and state.
Attribute confirmed defects against the baseline under the shared contract.
Determine stage-blocking status separately after investigating mechanism and impact.

Do not turn every question into a finding, invent compatibility promises, or
dismiss a proven mechanism because local fixtures lack its data. Keep confirmed
defects, measured or source-supported performance concerns, rollout hazards,
design options, product choices, accepted behavior, deferred residue, and
unverified gaps distinct. Report confirmed defects as findings even when they
are nonblocking; reserve flags for optional improvements and non-required gaps.
Judge each blocker against the invoked stage.
