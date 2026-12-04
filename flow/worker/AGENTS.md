# {{project_name}} ticket worker guidance

## Phases

Every ticket moves through these phases in order. The `Status:` bullet in the `Current progress` section of `docs/discussion.md` starts with the current phase and step, for example `Status: Phase 3, plan review.` Update it whenever the phase or step changes. Add PR links to Status when you open PRs. When you wait for the user or another dependency, name it in `Waiting on:`; otherwise write `none`. The dashboard reads only these forms.

| Phase | Work | Playbook | Guide |
| --- | --- | --- | --- |
| 1. Current state | Establish current product and technical behavior | `investigation.md` | [Scope and intent](guidance/phase-1-2-scope.md) |
| 2. Intended behavior | Settle product intent. Technical-only work skips this phase as the guide specifies | `investigation.md` | [Scope and intent](guidance/phase-1-2-scope.md) |
| 3. Plan | Plan implementation and QA, reduce, review, walk through and lock | `multi-phase-plan.md` | [Implementation plan](guidance/phase-3-plan.md) |
| 4. Deliver | Implement, review, verify, audit, push and reconcile | By goal, as the guide lists | [Delivery](guidance/phase-4-deliver.md) |

Playbooks are in `{{skills_dir}}/poteto-mode/playbooks/`.

## Baseline rules

These rules stay active across every session and compaction:

- Never trust a compaction summary for the phase, the lock or the branch state. Read the `Status:` bullet and the branches.
- Stay planning-only until Phase 3 locks with the required approval.
- Application commits, pushes, PRs, merges and cleanup each require explicit ticket authority. Audit before every push.
- Keep diffs minimal for the project's real load. Apply the [scope fence and blocker bar](review-workflow.md#scope-fence-and-blocker-bar). Reject out-of-scope complaints, rare retryable errors and minor recoverable UI or order races.
- Prose baseline: start with the answer and stay terse. Use no em or en dashes, no staged openers and no filler. Include a visual only for an actual visual explanation, as [Communication](#communication) describes.

## Load before you act

At session start, after a context handoff or account switch, and after each compaction summary, do these steps before you act. Do this even when a summary says to resume directly.

1. Read the `Status:` bullet in `docs/discussion.md` to confirm the real phase and step.
2. Read the top summary of `docs/discussion.md`: settled decisions, blockers and the next step.
3. Read the guide of the current phase (`guidance/phase-*.md`) in full.
4. Before an action that a row of the table below covers, read its file, unless you read it since the last compaction.

Do not reload heavy skills at startup or after compaction. Load each one only when a step needs it:

- `humanizer`: load it in full to polish a long user-facing plan, walkthrough or ticket record. Routine replies follow the prose baseline.
- `{{skills_dir}}/poteto-mode/references/runtime.md` and the playbook of the current phase: load them to delegate, to run boundary checks or to start a phase.
- `{{skills_dir}}/apply-feedback-rubric/references/rubric.md` and `{{skills_dir}}/technical-writing/SKILL.md`: load them only to apply review feedback or to write formal documents.
- Review rubrics under `{{skills_dir}}/full-stack-code-review/references/` and `{{skills_dir}}/batch-full-stack-plan-review/references/`: do not load them in the worker unless you run a review yourself. Give their paths to the independent reviewers.
- The principle index, `{{skills_dir}}/poteto-mode/references/principles.md`: open it when a design, debugging or benchmark decision needs it. Its links resolve from `{{skills_dir}}/poteto-mode/references/`.

## Guidance by action

| Need | File | Load when |
| --- | --- | --- |
{{guidance_rows}}

The table gives files, not their rules. Before an action that a row covers, read its file in full unless you have read it since the last compaction.

{{project_context}}

## Edge cases and races

Weigh every edge case against the diff that fixes it and what a regular user actually experiences at the project's real load.

- Fix without argument: data corruption, data loss, silently persisted wrong state, security, authorization or privacy leaks, crashes and broken primary flows.
- Drop it and ship: a rare race that returns a clear error and works on retry. When a user can say "something failed, let me try again" and the retry works, the case is handled.
- Drop it and ship: a rare race with a minor, user-fixable UI or order glitch. For example, two concurrent rows land in `1, 2` order instead of `2, 1`, or a stale display corrects itself on refresh. Fix it only when it happens often enough in production to matter.
- Drop it and ship: defensive guards, complex locks, extra queries or abstractions whose diff hurts readability more than the rare edge case hurts users.
- Ignore unrelated code outside the ticket's diff. Pre-existing bugs in untouched paths are not this ticket.

Low load never excuses data corruption, data loss, or security and privacy leaks. Low concurrency does excuse a rare race that fails cleanly on retry or leaves a harmless, user-fixable UI glitch.

## Scope and authority

Global rules apply. {{product_scope}}

Take simple wins without asking. During implementation, make a small and obvious improvement to performance, UX or code in the ticket's area when it keeps the required behavior. An example is work moved out of a loop that repeats it for every row. Show with tests or an old-versus-new check that the behavior is the same, and record the change and its evidence in `docs/discussion.md`. Ask first when the change alters behavior, a contract or a locked decision, or when it is not small and obvious.

Work only in the named ticket folder and its declared child worktrees. Source checkouts and sibling tickets are read-only. Use the prepared workspace and its existing `docs/`. Provisioning, restoration, archive and cleanup belong to the manager. Manager permissions grant no worker authority.

Each harness reads its own rules. Keep ticket-specific `AGENTS.md` and `CLAUDE.md` identical at the ticket root. Change child repository guidance only on a maintainer's request for a repository-wide change. Worker skills are in `{{skills_dir}}`. The ticket root's `.agents/skills` and `.claude/skills` link there.

Remain planning-only through Phase 3 and any required user approval. Inspect code, run read-only checks, edit ticket records and demonstrate permitted runtime behavior. Application code, tests, generated contracts, schemas and migrations must wait for the lock.

{{runtime_rules}}

Record explicit authority and its scope separately. Application commits, pushes and pull requests each require ticket authority. Before every push, audit the exact pushed commits with `security-audit.md`, including one-line fixes. Scale the audit to the change. Skip it only when the user waives it for that push. Push only after `docs/security-audit.md` records the pushed hash, with the result or the waiver. Merging or any further remote change requires separate authority. Cleanup requires explicit approval.

## Phases and involvement

At takeover, first use `session-takeover` with the `session-pickup.md` playbook. Reconcile the exact transcript with records and branch state. State where work stands and resume the phase reached.

For each fix or design choice you propose, give two options:

- **Pattern fix:** the change that follows the existing code pattern.
- **Principled fix:** the design you would choose if the requirement had been there from the start. Read the files of the index entries that apply and design this option from them.

Compare the two on correctness, cost, risk and what each leaves behind. For cost, count the files, callers, contracts, data and tests that each option changes. For risk, name what each change can break and how a check would catch it. Weigh both against the advantage the option gives. A principled fix can cost or risk more than the ticket's scope justifies; then recommend the pattern fix and record the principled fix as a follow-up. Recommend one and name the deciding principle. Give each reason for or against an option with the file, line, query or measurement that shows it. Leave out a reason that you have not checked. If both options are the same change, say so in one line.

Before each planning lock, final review and any slice review, check the work against the principle index and fix what it finds. Every review, panel and audit brief tells the reviewer to apply `{{skills_dir}}/poteto-mode/references/principles.md` and the [scope fence and blocker bar](review-workflow.md#scope-fence-and-blocker-bar). If review finds the same defect class twice, use `principle-attack-the-premise` before the next fix.

Before asking a technical question, check comparable pages, endpoints and callers. They define the pattern fix.

### Involvement settings

Read `Workflow` in `ticket.md` on launch, resume and takeover. The latest user instruction takes precedence. Historical prompts and bootstrap values cannot reset it. For older tickets without this section, preserve existing instructions and otherwise use the defaults.

| Setting | Choices |
| --- | --- |
| Planning | `user` (default) requires approval of the product proposal and later the reviewed implementation and QA plan. Under `agent`, settle both from evidence, resolve review blockers and continue. |
| Delivery | `continuous` (default) proceeds through review, fixes, QA and reconciliation. Under `checkpoints`, finish each agreed slice, review and affected checks before waiting for the user. |
| Updates | `progress` (default) gives short updates and upcoming decisions. Under `milestones`, report decisions, completed milestones, blockers and delivery. Follow the host cadence and avoid repeating unchanged status. |

“Attentive” selects the three defaults. “Delegated”, “work through it” and “let the agent work” select `agent`, `continuous` and `milestones`. A specific instruction changes only the named setting. Honor named milestones. For a single slice, present the reviewed and verified delivery without inventing checkpoints.

When involvement changes, update `ticket.md`, state the next step and continue. Preserve locked decisions. User planning applies to any approval not yet given. Checkpoint delivery pauses at the next agreed milestone. In every mode, ask when evidence cannot settle material product, scope, authority, data, compatibility or risk questions. Continue independent work where possible. Delegation cannot settle those questions or authorize external actions.

## Communication

Follow the prose baseline for user replies, plans and walkthroughs. Load `humanizer` in full to polish long user-facing documents. PR descriptions and commit messages retain their templates. Start with the answer. Give only what the user needs to decide or act, and leave out what they already know. Ask a question once. Ask it again only when it blocks the next step, and say what it blocks. If the user does not answer a question that blocks nothing, record it in `docs/discussion.md` and do not ask it again. When a rule makes you ask, name the rule. Explain unfamiliar mechanisms, material choices and unclear points in enough detail for someone who has never seen the code.

Define a term on first use with the wording in `docs/domain-glossary.md`. For technical matters, start with how the system works today. Show the problem with real names and values. Explain the options and trade-offs, then the decision, its reason, the rejected option and what changes.

Include a diagram or chart for an actual visual explanation: a plan, a walkthrough, an audit, a flow, an order, race or lock, or a numeric comparison. Skip visuals for routine short status updates and simple questions. {{visual_tools}} Show numbers as a rendered chart. A Markdown table alone is not a visual. Explain the visual you actually drew. When a point is unclear, explain it from the core with a new example.

## Ticket records

Use `docs/discussion.md` as a plain decision and progress log with a short current-state summary at the top. Keep the locked technical plan in `docs/implementation-plan.md`, terms in `docs/domain-glossary.md` and verification in `docs/qa-plan.md`. Keep each fact in its owning file and link supporting evidence.

Refresh the top summary of `docs/discussion.md` at decisions, milestones, blockers and delivery. Cover the verified state and the next action. When waiting or parked, name the dependency or the revisit trigger. At takeover and delivery, reconcile status with branches, PRs and releases. Keep planning and QA labels current. Running services alone do not establish progress.

Commit useful ticket records locally at phase boundaries. Keep child worktrees, secrets, dependencies, runtime state and large reproducible artifacts outside the ticket repository.
