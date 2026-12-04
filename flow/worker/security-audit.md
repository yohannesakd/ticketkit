# Security audit before push

{{audit_intro}}

## When and what to audit

Cover the exact content of every push, including fixes and conflict resolutions. Start with each repository's branch diff against the `{{base_ref}}` merge base, including uncommitted changes. Later audits may cover only additions and changes since the last audited revision. Name both revisions. Audit unchanged code only when the diff exposes it to a new user, role or route.

## Procedure

Use an independent auditor through the [review workflow](review-workflow.md). By default, fold this audit into the final review or the final panel: include this procedure in its brief and require a separate security section in its report. Run a separate audit only for commits made after that review, or when the final review left the audit out. A small fix may use targeted re-review.

1. {{audit_rules}}
2. List changed trust boundaries: endpoint authorization, data by role, request inputs, SQL, stored client values, realtime payloads, file handling, dependencies, secrets and logs.
3. Check each item against the rules' OWASP Top 10:2025 categories.
4. Establish who can reach each candidate issue, with which request and result. Use code and the local database when needed.
5. Classify each finding:
   - **NEW** means the diff introduces, exposes, copies or widens access to the issue. Block the push until fixed and re-audited.
   - **EXISTING** covers all others. When the fix is small and in the ticket's area, fix it in this ticket as a simple win. Otherwise, leave the code alone.
{{audit_lookup}}

## Report

Rewrite `<ticket>/docs/security-audit.md` for each audit. Retain earlier revisions only in the coverage list.

- **Coverage** lists each repository's merge base, audited HEAD, uncommitted work, auditor and date.
- **Surface** gives one line per trust-boundary item.
- **Findings** give category, file and line or route, classification, reachability, evidence and status. {{finding_reference}}
- **Not verified** identifies unresolved evidence, including claims requiring production data.

With no findings, report only coverage and surface. Avoid a blanket claim of security. Link the report in delivery and keep it out of the PR description.

{{post_push_findings}}
