# Rubric compatibility entrypoint

This file keeps the original `references/rubric.md` path stable for existing
callers. The detailed backend questions now live authoritatively in
[backend-rubric.md](backend-rubric.md). Read reached sections of that file for backend behavior,
authorization, data, transactions, failure, performance, cache, migration,
runtime, operations, integration, verification, and residue review.

Use these references for the other review dimensions:

- [frontend-nuxt-vue-rubric.md](frontend-nuxt-vue-rubric.md) for Nuxt, Vue,
  templates, DOM, accessibility, state, and browser behavior;
- [simplicity-and-placement.md](simplicity-and-placement.md) for ownership,
  abstractions, defensive code, and FE/BE rewiring;
- [testing-and-verification.md](testing-and-verification.md) for tests,
  probes, runtime evidence, and reachability;
- [cross-section-reconciliation.md](cross-section-reconciliation.md) for
  shared-unit and cross-section analysis; and
- [grouping-and-reconciliation.md](grouping-and-reconciliation.md) for section, decision,
  bounded-grouping, reconciliation, and overlap coverage semantics.

All references suggest areas to assess inside the changed scope. Apply the shared
review contract's scope fence and blocker bar. A defect claim needs a reachable
mechanism, real user harm beyond a clean retry or trivial UI glitch, and a fix
cheaper than the problem.
Use the evidence levels and record fields defined in
[testing-and-verification.md](testing-and-verification.md). Do not import
ticket-specific correction bans,
fixed component thresholds, or minimum component shapes as universal rules.

## Scope and issue threshold

Use the [shared review contract](../../full-stack-code-review/references/review-contract.md)
for scope, evidence, and classification. Stay inside the diff and its direct
callers/contracts. Never audit untouched code or block on pre-existing unrelated
bugs, rare retryable errors, or trivial user-fixable UI/order races.
