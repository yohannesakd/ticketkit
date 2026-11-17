# Security audit before push

Audit the security of a ticket's changes before you push them. Veria reviews each pull request after the push. This audit finds problems before the code leaves the Mac.

## When to audit

- Before the first push of a ticket branch.
- Before each later push, including review fixes and merge conflict resolutions.
- A later audit can cover only the content added since the last audited revision. Name both revisions in the report.

Do not push until the audit covers the exact content you push and no NEW finding is open.

## Scope

- Audit the branch diff in each repository against the `staging` merge base, plus uncommitted changes.
- Audit the diff, not the repository. Code outside the diff is in scope only when the diff makes it reachable by a new user, role, or route.

## How to audit

1. Read the security rules in each repository you changed:
   - Backend: `backend/.claude/rules/security-owasp.md`, especially the per-category checklist in §6 and the known-accepted list in §7.
   - Frontend: section 5 of `frontend/.claude/CLAUDE.md`.
2. List what the diff changes at a trust boundary: endpoints and their authorization gates, data returned to each role, request inputs, SQL text, stored client values, realtime payloads, file handling, new dependencies, secrets, and logs.
3. Check each listed item against the OWASP Top 10:2025 categories in those rules.
4. For each candidate finding, establish reachability: who can reach it, with what request, and what they get. Use the code and, when needed, the local database.
5. Classify each finding with the rules' two-track test:
   - **NEW**: the diff introduces it, makes it reachable, copies it, or widens who can reach it. It blocks the push. Fix it, then audit the fix.
   - **EXISTING**: everything else. Do not fix it or widen the diff. File the `SECURITY VULNERABILITY:` Linear ticket that the backend rule's §3 describes, and name it in the report.

Run the audit as an independent review through the reviewer routing in [the review workflow](review-workflow.md). The final full-work review can include it when its brief includes this procedure and its report has a separate security section. A later audit of a small fix can run in the targeted re-review.

## Report

Write `<ticket>/docs/security-audit.md` and keep it current. Rewrite it for each audit; keep earlier revisions only in its coverage list.

- **Coverage:** each repository's merge base, audited HEAD, and uncommitted content; the auditor; the date.
- **Surface:** the trust-boundary items from step 2, one line each.
- **Findings:** for each finding, the OWASP category, file and line or route, NEW or EXISTING, reachability, evidence, and status (fixed with the fixing revision, or the Linear ticket).
- **Not verified:** anything the audit could not establish, such as reachability that needs production data.

With no findings, report the coverage and surface only. Do not claim that the change is secure.

Link the report in the final delivery. Do not add it to the pull request description.

## After the pull request opens

Read Veria's result on the pull request. Before you change code for a Veria finding, classify it with step 5 and the report:

- **NEW**: handle it as a review finding. Fix it, audit the fix, and add it to the report with the reason the audit missed it.
- **EXISTING**: do not change code unless the user asks. Reply on the finding's thread with the evidence, follow step 5, and record the classification in the report.

A finding is EXISTING when a path that the diff does not change already gives the same access or load to the same users. A fix on one route then adds code and no protection.
