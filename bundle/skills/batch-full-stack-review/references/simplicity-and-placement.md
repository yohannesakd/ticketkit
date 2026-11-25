# Simplicity and responsibility placement

Use this reference when the review asks whether code, a boundary, abstraction,
defensive branch, DOM structure, or FE/BE split earns its cost. It is a set of
case-specific questions. Simplicity is an outcome of clear ownership and
preserved behavior, not a rule to minimize lines or forbid structure.

## Establish the decision

Before recommending a change, write down:

- the required user or system outcome;
- the actual entry point and reachable identities, data, states, and
  permissions;
- the current owner of the rule and the source of each fact;
- the contracts crossing FE, BE, storage, jobs, and integrations;
- the concrete cost of the current shape; and
- the evidence that would show a simpler or different placement is sound.

Do not call a state defective because a type or function could represent it.
Show the writer, caller, permission gap, state transition, or external input
that can produce it. An invariant-forbidden state remains out of scope unless
the review finds a path around the invariant.

## Selected design tactics

Use these tactics only where they help decide the case:

- **Challenge the premise:** Is the behavior required by the contract, or was
  it added because the implementation made it convenient?
- **Subtract before adding:** Can an existing branch, wrapper, copy, cache,
  normalization step, endpoint, or test be removed while the real contract
  still holds?
- **Name the owner:** Which layer is authoritative for this decision and its
  data? What prevents a second layer from silently becoming authoritative?
- **Trace the smallest flow:** Can a future engineer follow the request and
  state transition without unnecessary wrappers or duplicated policy?
- **Prefer evidence over defensive imagination:** Is a guard protecting a
  reachable supported state, a demonstrated trust gap, or only a theoretical
  possibility?
- **Check both directions:** Would moving the rule improve the contract, test
  boundary, security property, or future change cost without creating a second
  source of truth?

These tactics can support adding structure as well as removing it. A local
implementation is not automatically simpler if it duplicates an authoritative
rule; a shared unit is not automatically better if it hides differences that
affect behavior or ownership.

## Placement questions

### Frontend

Keep presentation formatting, view-only derivation, and interaction state in
the frontend when they depend only on data already supplied by the contract.
Keep authorization, eligibility, tenant scope, security-sensitive calculations,
and authoritative validation enforced by the backend. Duplicate a server rule
in the frontend only to improve immediate presentation, never as the security
boundary.

### Backend and storage

Keep resource ownership, permission, lifecycle, transaction, uniqueness,
idempotency, and data-integrity decisions at the backend or storage boundary
that can enforce them for every caller. Do not move an invariant into a caller
that jobs, scripts, APIs, or other clients can bypass.

### Shared units

Consider reuse or extraction when the units have the same behavior, contract,
lifecycle, owner, and failure semantics. Keep code local when the apparent
similarity is only naming or markup, the differences are policy-significant,
or the shared unit would require flags and conditional branches that obscure
the real cases.

For a proposed shared unit, identify:

- every current and expected caller in the reviewed scope;
- the facts and decisions it owns;
- variation that changes behavior and how the contract expresses it;
- lifecycle, dependency, caching, and error behavior;
- test and observability boundaries; and
- whether total code and reasoning become clearer after extraction.

Do not infer reuse from one repeated line or from a desire for symmetry. Do not
reject reuse merely because it crosses a repository boundary when a stable
contract and owner can support it.

## Defensive code and trust gaps

Classify the issue before recommending a guard:

- **Reachable defect:** the current flow can produce the unsafe state. Fix the
  owning boundary and protect the durable behavior.
- **Safe but implicit invariant:** the state cannot currently occur, but the
  invariant is clearly established. Prefer documenting or typing the boundary
  only when it improves future safety at a cost justified by the reachable
  risk.
- **Trust gap:** callers, schema, contract, or ownership make future drift
  likely or make the invariant hard to verify. Recommend a boundary change only
  with concrete evidence and a stated future benefit.
- **Speculative state:** no permitted caller, writer, permission path, or
  external input can produce it. Do not add a guard, fallback, abstraction, or
  test for it.

When a boundary is weak, a stronger schema constraint, typed contract, single
owner, or clearer FE/BE flow may be better than several local defaults. The
recommendation must state which callers it closes and what behavior it
preserves.

## Decision outcomes

Choose the outcome that fits the evidence:

- keep the current local design;
- remove unnecessary code or a layer;
- reuse an existing unit;
- extract a genuinely shared unit;
- move responsibility to the enforcing owner;
- strengthen a contract, schema, or boundary; or
- rewire the flow across frontend, backend, and storage.

For each outcome, state the behavior risk, affected callers, migration or
rollout effect, and validation needed. A recommendation to rewire is allowed
when it improves trust, ownership, or maintainability; it must not be rejected
just because it changes the diff shape. A recommendation to keep a simple
implementation is valid when the evidence shows that added structure would not
earn its cost.

Do not turn any outcome into a universal slogan, severity, test requirement, or
fixed correction template.
