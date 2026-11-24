Load when: Implementing the locked plan, verifying a slice or preparing delivery.

# Implementation and delivery

Select the pstack playbook by goal: `feature.md`, `bug-fix.md`, `refactoring.md`, `perf-issue.md` for demonstrated slowness, or `hillclimb.md` for measured experiments on one metric. Implement in one coherent pass unless independent, verifiable slices simplify review of larger or riskier work. Finish each slice's review and accepted fixes before the next.

After implementation, follow this order:

1. Run the `reduce` code playbook on the complete implementation in {{repo_scope}} against the `{{base_ref}}` merge base. Include uncommitted work. Inspect code the change rewrites or reads, including pre-existing repetition and redundant state in those paths. Apply accepted reductions. Save the run under `<ticket>/.ai/review-archive/`. Only then report reduction complete.
2. Run the [maintenance checks](formal-verification.md) for each recorded formal property. Skip this step only when the QA plan records that none is required.
3. {{qa_step}}
4. Obtain [final independent review](../review-workflow.md) of the complete implementation. Fix accepted findings. Obtain targeted re-review and rerun affected QA and formal checks.
5. Reconcile actual behavior with the locked scope and QA plan. Run `{{scripts}}/check-ticket-prose <ticket>/docs` and fix every finding.
6. Complete the [security audit](../security-audit.md). Resolve every NEW finding before any push.

After reconciliation and audit, follow the ticket's explicit authority for application commits, pushes and pull requests. For authorized publication, use `opening-a-pr.md` and {{pr_templates}}. Delivery with PR authority requires open PRs. Report the links and stop after pushing. {{post_push_scan}} Never watch a PR unless asked. Use `babysit.md` or `shipping.md` only on request and within separate authority for remote actions.

Report the achieved result from existing records. The delivery report contains each of these:

- PR links
- Review reconciliation
- The audit report, or the user's waiver
- QA results, with links to the visual evidence
- Remaining gaps
- The manager's next closure action, or the reason the workspace stays open

A separate QA-results file is unnecessary by default. The manager checks disposition and prepares a scoped cleanup preview. Deletion requires explicit approval.
