# Simplicity and responsibility placement

Evaluate each design choice in its own context. Neither fewest lines, smallest
diff, maximum reuse, nor one universal principle decides the outcome.

## Establish what is needed

Before recommending a guard, helper, field, endpoint, component, test, or
boundary change, identify:

- the required user/system outcome and its authoritative requirement;
- the actual or explicitly proposed entry point, identity, permissions, data,
  and state transition;
- the current and proposed owner of each fact and decision;
- the contracts crossing FE, BE, storage, jobs, and integrations;
- the concrete cost or defect of the proposed shape; and
- the evidence and later validation needed to support an alternative.

Separate a requirement from an example or a choice made for implementation
convenience. Do not turn illustrative numbers, thresholds, component shapes,
or past fixes into requirements.

## Challenge the proposal

- **Is this behavior required?** Does it follow from approved scope, an
  existing contract, or a proven constraint? If scope itself needs changing,
  raise the product choice rather than silently redefining it.
- **Can something be removed first?** Trace whether a branch, wrapper, copied
  value, endpoint, cache, normalization step, fallback, or test serves any
  current or approved future caller.
- **Who owns the rule?** Can every caller reach the enforcing owner? Does the
  proposal duplicate policy or merely provide immediate client feedback?
- **Can a reader follow the flow?** Does each layer clarify responsibility,
  lifecycle, or failure, or just forward arguments to another layer?
- **Is the protection warranted?** Which permitted writer, transition,
  external input, or caller can produce the guarded state?
- **Would moving responsibility help?** Compare both directions across FE and
  BE, and consider strengthening the contract instead of repeating checks.

View-only formatting, stable presentation choices, and derived display values
may belong in the FE when already-authoritative data suffices. Check whether
apparently static data has server-owned eligibility, localization, configuration,
or rollout meaning before replacing an endpoint with constants.

Authorization, eligibility, tenant scope, uniqueness, transactions, idempotency,
security-sensitive calculations, and data integrity need an owner that can
enforce them for all callers. UI feedback can mirror a rule without becoming
its authority. Jobs, scripts, alternative APIs, and other clients matter when
deciding where enforcement lives.

## Trust and defensive handling

Distinguish these cases:

- A reachable failure in the current flow or proposed contract needs an owning
  correction and suitable validation.
- A proven existing invariant can be trusted. Repeating its check at every
  layer may add only branches and misleading defaults.
- A concrete ownership or contract weakness may justify a stronger boundary:
  schema constraint, accurate type, shared owner, or FE/BE rewiring. Name the
  bypass or likely drift supported by the code, and the future benefit.
- A state that no permitted caller, writer, or approved new path can produce
  does not justify handling or tests merely because a type can represent it.

A proposed stronger invariant is not yet evidence. Review every affected
writer, current data assumption, compatibility step, and proving check before
recommending that later code trust it. Do not erase necessary validation at
external trust boundaries because internal callers are well behaved.

## Reuse, extraction, and removal

Search existing components, primitives, composables, stores, services, queries,
and utilities before endorsing a new unit. For a candidate shared unit, name
the real callers, owned facts, public contract, variation, lifecycle, caching,
cleanup, failure semantics, and verification boundary.

Reuse/extract when those responsibilities match and shared ownership reduces
duplicated decisions. Keep implementation local when similarity is superficial
or the shared interface would hide policy differences behind flags. Single-use
code can still warrant a boundary for independent lifecycle or accessibility;
repeated code does not automatically warrant one.

Consider keeping, removing, reusing, extracting, moving, strengthening, or
rewiring. Explain effects on behavior, callers, rollout, testing, and future
reading. Added structure is justified when it earns those costs. For templates,
challenge wrappers and classes individually using the frontend reference;
do not equate minimal DOM with compressed or unreadable logic.
