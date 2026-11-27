Load when: Starting Phase 1 or settling product intent in Phase 2.

# Scope and intent

Use the pstack `investigation.md` playbook. For a product ticket, invoke and read `{{scope_skill}}` before Phase 1. Apply it throughout Phases 1 to 3.

In Phase 1, establish the current product and technical state. For a defect, list each surface that shows the same incorrect value or result, not only the reported surface. Record what each surface shows today. In Phase 2, mark each surface as in scope, as a sibling with a reason, or as unaffected. {{baseline_evidence}}

In Phase 2, settle intended behavior. Under user planning, ask the user about intent before you propose behavior, as `{{scope_skill}}` describes. A proposal followed by a request for approval does not replace these questions. Then obtain approval for the product proposal. Under agent planning, apply the [intent and challenge requirements](../delegated-work.md).

Use `domain-modeling` in both phases. Agree on one meaning with the user for each new, ambiguous or overloaded product term. Ask the user to confirm each meaning. Record it in `docs/domain-glossary.md` immediately after the user confirms it. Under user planning, a term is resolved only when the user confirms it. A meaning that you infer from code goes in the question, not in the glossary. Under agent planning, record the meaning that the evidence supports, and mark it as an inference. With the product proposal, list each term that the scope's rules depend on, such as a category that decides who gets a behavior. For each term, link its definition in the project glossary or in `docs/domain-glossary.md`. For a term that is not settled, give the proposed meaning. Under user planning, record it after the user confirms it. A statement that no new terms exist needs this list. Challenge conflicts with the glossary or code. Use settled terms in later replies, plans and records. Keep the glossary and decision records outside the application repositories. Do not create application `GLOSSARY.md` or `docs/adr/` files.

{{visual_discussion}}

## Technical-only tickets

Classify from the request and code. An explicit user classification (“technical-only” or “full flow”) takes precedence. A technical-only change preserves product behavior. Examples include security fixes, dependency corrections, refactoring, cleanup, tests and performance improvements with the same user-visible result.

1. Scope the current code and problem with the investigation playbook. Record the target, affected code and callers, boundary and evidence in the discussion. Skip product grilling. Use domain modeling only if a term needs a definition.
2. Skip Phase 2. Record “technical-only: no product behavior change” and the reason. If scoping uncovers changed results or loss of legitimate access, stop and tell the user. Run Phase 2 for the affected part.
3. Run Phase 3 in full. Under user planning, open the walkthrough with a short scope summary. No separate product approval is needed.
4. Verify unchanged behavior at the affected boundary. For a security fix, also prove the weakness is closed. Capture visual evidence when the change reaches the UI.
