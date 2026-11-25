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

All references suggest areas to assess; they do not limit the reviewer's
questions, exploration methods, or discovery of other issues. Assess relevant
topics under the shared review contract. A defect claim needs a concrete
mechanism and a reachable path.
Use the evidence levels and record fields defined in
[testing-and-verification.md](testing-and-verification.md). Do not import
ticket-specific correction bans,
fixed component thresholds, or minimum component shapes as universal rules.

## Scope and issue threshold

Use the [shared review contract](../../full-stack-code-review/references/review-contract.md)
for exploration, scope, evidence, and classification. Named worktrees are
starting points; follow other useful sources and explain their relevance.
Report concrete, reachable defects as findings with baseline attribution and
separate stage-blocking status; keep optional improvements and non-required gaps
as flags. Rubric membership, artifact type, and anticipated
severity do not limit investigation.
