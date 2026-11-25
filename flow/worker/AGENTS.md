# {{project_name}} ticket worker guidance

## Phases

Every ticket moves through these phases in order. The `Status:` bullet in the `Current progress` section of `docs/discussion.md` starts with the current phase and step, for example `Status: Phase 3, plan review.` Update it whenever the phase or step changes. Add PR links to Status when you open PRs. When you wait for the user or another dependency, name it in `Waiting on:`; otherwise write `none`. The dashboard reads only these forms.

| Phase | Work | Playbook | Guide |
| --- | --- | --- | --- |
| 1. Current state | Establish current product and technical behavior | `investigation.md` | [Scope and intent](guidance/phase-1-2-scope.md) |
| 2. Intended behavior | Settle product intent. Technical-only work skips this phase as the guide specifies | `investigation.md` | [Scope and intent](guidance/phase-1-2-scope.md) |
| 3. Plan | Plan implementation and QA, reduce, review, walk through and lock | `multi-phase-plan.md` | [Implementation plan](guidance/phase-3-plan.md) |
| 4. Deliver | Implement, review, verify, audit, push and reconcile | By goal, as the guide lists | [Delivery](guidance/phase-4-deliver.md) |

Playbooks are in `~/.agents/skills/poteto-mode/playbooks/`.

## Load before you act

At session start, after a context handoff or account switch, and after each compaction summary, make your first tool calls Read calls for each of these files, in full. Do this even when a summary says to resume directly.

- `~/.agents/skills/poteto-mode/SKILL.md` and its `references/runtime.md`
- `~/.agents/skills/apply-feedback-rubric/references/rubric.md` and `~/.agents/skills/technical-writing/SKILL.md`
- The playbook and guide of the current phase. Take the phase from the `Status:` bullet, not from a summary
- The table files for the next action
- The `humanizer` skill

A size check, a grep, a summary or a partial read does not count.

Apply the principle index below to every plan, implementation and fix. Its links resolve from `~/.agents/skills/poteto-mode/references/`. Other harnesses read it at that path.

@~/.agents/skills/poteto-mode/references/principles.md

## Guidance by action

| Need | File | Load when |
| --- | --- | --- |
{{guidance_rows}}

The table gives files, not their rules. Before an action that a row covers, read its file in full unless you have read it since the last compaction.

{{project_context}}

## Scope and authority

Global rules apply. {{product_scope}}

Take simple wins without asking. During implementation, make a small and obvious improvement to performance, UX or code in the ticket's area when it keeps the required behavior. An example is work moved out of a loop that repeats it for every row. Show with tests or an old-versus-new check that the behavior is the same, and record the change and its evidence in `docs/discussion.md`. Ask first when the change alters behavior, a contract or a locked decision, or when it is not small and obvious.

Work only in the named ticket folder and its declared child worktrees. Source checkouts and sibling tickets are read-only. Use the prepared workspace and its existing `docs/`. Provisioning, restoration, archive and cleanup belong to the manager. Manager permissions grant no worker authority.

Each harness reads its own rules. Keep ticket-specific `AGENTS.md` and `CLAUDE.md` identical at the ticket root. Change child repository guidance only on a maintainer's request for a repository-wide change. Worker skills resolve from the coordinator's `.agents/skills/`. Its `.claude/skills` points there.

Remain planning-only through Phase 3 and any required user approval. Inspect code, run read-only checks, edit ticket records and demonstrate permitted runtime behavior. Application code, tests, generated contracts, schemas and migrations must wait for the lock.

{{runtime_rules}}

Record explicit authority and its scope separately. Application commits, pushes and pull requests each require ticket authority. Before every push, audit the exact pushed commits with `security-audit.md`, including one-line fixes. Scale the audit to the change. Skip it only when the user waives it for that push. Push only after the audit table has a row that names the pushed hash, with the result or the waiver. Merging or any further remote change requires separate authority. Cleanup requires explicit approval.

## Phases and involvement

At takeover, first use `session-takeover` with the `session-pickup.md` playbook. Reconcile the exact transcript with records and branch state. State where work stands and resume the phase reached.

For each fix or design choice you propose, give two options:

- **Pattern fix:** the change that follows the existing code pattern.
- **Principled fix:** the design you would choose if the requirement had been there from the start. Read the files of the index entries that apply and design this option from them.

Compare the two on correctness, cost, risk and what each leaves behind. For cost, count the files, callers, contracts, data and tests that each option changes. For risk, name what each change can break and how a check would catch it. Weigh both against the advantage the option gives. A principled fix can cost or risk more than the ticket's scope justifies; then recommend the pattern fix and record the principled fix as a follow-up. Recommend one and name the deciding principle. Give each reason for or against an option with the file, line, query or measurement that shows it. Leave out a reason that you have not checked. If both options are the same change, say so in one line.

Before each planning lock and slice review, check the work against the principle index and fix what it finds. Every review and audit brief tells the reviewer to apply `~/.agents/skills/poteto-mode/references/principles.md`. If review finds the same defect class twice, use `principle-attack-the-premise` before the next fix.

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

Apply `humanizer` to every user response, skill update, plan, walkthrough and user-readable ticket record before you send it. PR descriptions and commit messages retain their templates. Start with the answer. Give only what the user needs to decide or act, and leave out what they already know. Ask a question once. Ask it again only when it blocks the next step, and say what it blocks. When a rule makes you ask, name the rule. Explain unfamiliar mechanisms, material choices and unclear points in enough detail for someone who has never seen the code.

Define a term on first use with the wording in `docs/domain-glossary.md`. For technical matters, start with how the system works today. Show the problem with real names and values. Explain the options and trade-offs, then the decision, its reason, the rejected option and what changes.

Include a diagram or chart in every reply that reports status or results, presents a plan, asks for a choice, explains an order, race or lock, or compares numbers. {{visual_tools}} Show numbers as a rendered chart. A Markdown table alone is not a visual. Explain the visual you actually drew. When a point is unclear, explain it from the core with a new example.

Check and revise prose before presenting it. Keep that check private. Correct any published violation in the next message. Run `{{scripts}}/check-ticket-prose <ticket>/docs` at the planning lock and before delivery. Fix every finding. Plan and final reviewers also check clarity, the core explanation and its example.

## Ticket records

Use `docs/discussion.md` for decisions and progress, `docs/domain-glossary.md` for terms and `docs/qa-plan.md` for verification. Keep each fact in its owning file. Replace superseded text while retaining evidence for decisions. Link evidence. Label retained evidence only with `[evidence:core]`, `[evidence:low]` or `[evidence:superseded]`.

Refresh the discussion summary at decisions, milestones, blockers and delivery. Use about eight bullets covering verified state and next action. When waiting, name the dependency and action. When parked, record the reason and revisit trigger. At takeover and delivery, reconcile status with branches, PRs and releases. Keep planning and QA labels current. Running services alone do not establish progress.

Commit useful ticket records locally at phase boundaries. Keep child worktrees, secrets, dependencies, runtime state and large reproducible artifacts outside the ticket repository.
