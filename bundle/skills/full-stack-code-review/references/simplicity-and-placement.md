# Simplicity and responsibility placement

Use this reference for ownership, calculations, validation, normalization,
static data, shared units, defensive code, and DOM/code structure. Simplicity
means clear responsibility and preserved behavior; it is not minimum line count.
The review recommends changes but does not implement them.

## Establish the actual cost

For a candidate change, identify the required outcome, reachable actor and
entry point, current owner, authoritative facts, callers/writers, crossing
contracts, and cost of the current design. Use
[Testing and verification](testing-and-verification.md) to establish reachability.
Name the evidence that would show the alternative preserves or improves behavior.

Ask of each affected branch, wrapper, container, class, component, helper,
abstraction, defensive check, compatibility layer, and test:

- What required behavior or documented consumer needs it?
- Is that behavior permitted, reachable, and enforced at the right boundary?
- Is there an existing unit with the same contract and lifecycle?
- Would removal, direct code, reuse, movement, or stronger structure make the
  whole flow clearer without losing safety or compatibility?
- Does the proposed alternative add concepts, flags, mutable copies, or layers
  whose cost exceeds the duplication it removes?

Recommend removing unnecessary complexity when evidence supports it. Do not
choose by line count, symmetry, file count, or a ban on structural rewrites.
A larger change to the affected flow can be clearer, safer, and easier to maintain.

## Choose the enforcing owner

Do not assume the current FE/BE boundary is correct. For each calculation,
validation, normalization, or rule, compare these placements:

- **FE:** presentation formatting, interaction state, and view-only derivation
  from already-authoritative contract data.
- **BE or storage:** authorization, resource scope, eligibility, authoritative
  calculations/validation, lifecycle, uniqueness, transactions, and data integrity
  that every client, job, or script must obey.
- **Shared contract or unit:** behavior that has the same meaning, owner,
  lifecycle, and failure semantics across actual consumers. A schema/type can
  express a rule without adding another runtime implementation.
- **Nowhere:** work the contract does not need, redundant normalization,
  obsolete compatibility, or state copied only to make the implementation
  convenient.

Client feedback may mirror an enforced server rule for prompt interaction.
Explain why both are needed and how drift is prevented. It must not create a
second authority or replace backend enforcement.

For normalization, identify accepted input forms, the canonical stored/returned
form, and every input path. Repeating a conversion in several layers can hide
ownership; moving it must still cover jobs, imports, and other clients.

For calculations, distinguish a display-only result from a result that affects
permission, eligibility, persisted decisions, billing, or external effects.
Trace its consumers before choosing an owner or sharing an implementation.

## Represent static data simply

Establish whether the data is actually static: identify its source, writers,
supported variation, localization, ordering, and lifecycle. Compare a literal
list, constant, enum, lookup map, or existing contract with a store, service,
component hierarchy, copied state, or runtime fetch.

Choose the representation that expresses real supported variation. Do not
invent editability to justify infrastructure or hardcode facts owned by a
changing server/external system. Keep local one-off data local when
sharing would only add indirection.

## Compare shared-unit choices

Search existing components, composables, utilities, contracts, services, and
queries before proposing another. Prefer existing components where behavior
and lifecycle fit. Direct one-off implementation is valid when a new abstraction
adds forwarding, flags, or dependencies without clarifying responsibility.

For repeated FE/BE or local work, record:

1. exact repeated behavior and supporting decisions;
2. current and reachable callers;
3. facts/rules the unit owns and dependency direction;
4. variation in permission, lifecycle, state, transactions, and error behavior;
5. public contract, cleanup, invalidation, and observability;
6. durable test boundary; and
7. total reasoning and code cost of each alternative.

Choose keep local, reuse, extract, move, strengthen the contract/schema, remove,
or rewire. Similar names or markup do not prove identical behavior. Shared code
earns its cost when it removes real duplication without hiding meaningful
differences. A cross-repository contract is acceptable when its owner, lifecycle,
and validation are clear.

## Respect invariants without freezing the design

Treat established domain rules, enforced constraints, type guarantees, and
rejected states as facts. A structurally representable but unreachable state
does not justify a guard, fallback, abstraction, compatibility path, or test.
Prove a current caller/writer or external input can bypass an invariant before
claiming a defect from that scenario.

That rule does not make today's owner, schema, contract, boundary, or invariant
untouchable. Concrete duplicated policy, a reachable bypass, an unenforced
promise, or an observed ownership cost can justify strengthening or changing it.
Label a design improvement separately from a confirmed failure.

For a boundary or invariant change, state:

- which rule changes, the approved behavior it serves, and why;
- the enforcing owner and all affected callers/consumers;
- newly permitted or rejected states and how writers transition;
- contract, schema, migration, rollout, and compatibility consequences;
- what code becomes redundant; and
- the evidence and durable checks needed to trust the new flow.

Do not silently redefine product behavior or turn a suggested scenario into a
requirement. Record unresolved product choices; continue assessing independent
decisions. Recommend the smallest sound change in concepts and ownership, even
when implementing it would require rewiring several files or layers.
