Load when: Implementing the locked plan, verifying a slice or preparing delivery.

# Implementation and delivery

Select the pstack playbook by goal: `feature.md`, `bug-fix.md`, `refactoring.md`, `perf-issue.md` for demonstrated slowness, or `hillclimb.md` for measured experiments on one metric. Implement in one coherent pass by default. Split the work into reviewed slices only when the ticket has a risky dependent boundary, such as a schema migration or a shared contract that later code builds on. Finish each slice's review and accepted fixes before the next.

After implementation, follow this order:

1. For big or substantial changes, run the full multi-agent `reduce` code playbook on the complete implementation in {{repo_scope}} against the `{{base_ref}}` merge base. Include uncommitted work. Apply accepted reductions and save the run under `<ticket>/.ai/review-archive/`. For a smaller bug fix or a light change across a few files, check the diff yourself for dead or redundant code instead.
2. Run the [maintenance checks](formal-verification.md) for each recorded formal property. Skip this step only when the QA plan records that none is required.
3. {{qa_step}}
4. Run one [final independent review](../review-workflow.md#required-checkpoints) with the [security audit](../security-audit.md) in the same brief and report. For substantial work, the [final panel](../review-workflow.md#panel-review-for-substantial-work) is this review. Apply the [scope fence and blocker bar](../review-workflow.md#scope-fence-and-blocker-bar), and reject out-of-scope and rare-race findings in one line. Fix accepted real findings and every NEW security finding. Then obtain a targeted re-review and re-audit of those fixes, and rerun affected QA and formal checks.
5. Reconcile actual behavior with the locked scope and QA plan. Save `<ticket>/docs/security-audit.md` from the audit section of the report.

After reconciliation and audit, follow the ticket's explicit authority for application commits, pushes and pull requests. For authorized publication, use `opening-a-pr.md` and {{pr_templates}}. Delivery with PR authority requires open PRs. Report the links and stop after pushing. {{post_push_scan}} Never watch a PR unless asked. Use `babysit.md` or `shipping.md` only on request and within separate authority for remote actions.

Report the achieved result from existing records. The delivery report contains each of these:

- PR links
- Review reconciliation
- The audit report, or the user's waiver
- QA results, with links to the visual evidence
- Remaining gaps
- The manager's next closure action, or the reason the workspace stays open

A separate QA-results file is unnecessary by default. The manager checks disposition and prepares a scoped cleanup preview. Deletion requires explicit approval.
