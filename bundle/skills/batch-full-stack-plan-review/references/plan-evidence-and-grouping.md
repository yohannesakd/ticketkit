# Plan evidence and behavior grouping

## Sources and authority

Start from the chosen ticket scope, not every document in its parent folder.
Follow references to discussions, acceptance criteria, technical plans, QA,
decisions, migration/rollout notes, and earlier evidence. Inspect ticket records
through existing local files or demonstrably read-only access; do not invoke
tracker commands that initialize, sync, or change records.

Record each material document's path, title/heading, date or revision, status,
scope, approval evidence, and what currently gives it authority. Use content
hashes or exact captured excerpts for uncommitted documents whose content may
move. File modification time alone does not establish approval or precedence.

Parent-folder docs may be stale about implementation while still prescribing
intended behavior. Separate those claims. Identify the newer decision that
supersedes a prescription; do not discard an old requirement merely because
current code differs. If authority conflicts cannot be resolved, record the
conflict and its effect instead of choosing the convenient source.

Read repository guidance at the roots and reached paths, including linked
substantive language/framework rules. Establish versions from project files
and lockfiles. Use current source to test factual claims in plans and prior
reviews. Treat a prior review as a lead, not proof of its conclusions.

## Two baselines

The **behavior baseline** is the observed experience on a named deployment or
local target: role, route, data state, interaction, observation date, and
evidence. A historical capture can establish only what it actually recorded.

The **Git comparison baseline** is the exact named checkout or locally
available ref for each repository. Record its resolved commit, absolute
checkout path when applicable, current HEAD, and worktree state. A staging
observation does not prove these revisions, and a Git comparison does not prove
deployed behavior.

Compare the current FE worktree and current BE worktree with their respective
literal baselines. Do not use three-dot diff or a merge base in place of the
named target. Do not fetch to make a remote-tracking ref fresh; record its
locally known commit and freshness limits.

For a clean baseline checkout or exact ref, inspect raw comparisons such as:

```text
git diff <baseline-commit> HEAD     # committed difference
git diff --cached                 # current staged changes
git diff                          # current unstaged changes
git diff <baseline-commit> --      # tracked current contents versus baseline
```

These views overlap: compose current contents rather than adding the patches
or counting their hunks as independent work. Inspect relevant untracked files
separately. Use uncompressed Git output, with external diff/text conversion
disabled when needed to preserve literal evidence and avoid configured hooks.
Run status with optional index refresh writes disabled.

If a named baseline checkout is dirty and the user means its actual contents,
record and compare those contents, including relevant staged/unstaged and
untracked files on both sides. A read-only directory comparison must exclude
Git metadata, dependency/build output, secrets, and unrelated files. Do not
silently reduce that checkout to its HEAD. If the intended meaning is unclear,
state the ambiguity and limit conclusions that depend on it.

The comparison establishes existing behavior and work already present. An empty
diff does not imply an empty plan review. Do not require a hunk ledger for this
workflow. Read unchanged producers, consumers, callers, tests, and contracts
needed to evaluate proposed changes; inspect baseline versions of removed or
replaced paths when they affect the plan.

## Stable plan units

A **plan unit** is a meaningful claim, requirement, constraint, technical
choice, rollout step, or verification obligation that can be traced to a source.
Assign IDs such as `P001` and retain original requirement, decision, and QA IDs
as aliases. Do not create one unit per sentence, file, or checklist bullet.

For each unit retain:

- stable ID, kind, and concise meaning;
- exact source path, heading/line anchor, document revision, and literal excerpt;
- authority/status: approved intent, current-state claim, proposal, open
  question, superseded choice, or explicitly deferred work;
- related requirement/decision/QA IDs and dependencies;
- section and decision references with each role; and
- assessment or an explicit excluded, deferred, unclassified, or unverified
  disposition, with reason and impact.

Capture units in `plan-map.md`. For a large plan, linked exact excerpts may
live under `evidence/` within the review directory; avoid copying entire docs
when anchors and compact captures preserve the evidence. Keep raw excerpts
available when using a digest. Redact credentials without obscuring behavior.

Keep IDs stable during re-review. A changed claim retains its history and a new
revision; split/merged units retain references to their predecessors. New
requirements found during the review get IDs too. A missing technical choice
links to the requirement or contract it leaves unresolved, not invented text.

## Groups, sections, and decisions

A **group** is a provisional behavioral classification. A **section** is a
final review topic whose decisions share acceptance context. A **decision** is
an independently judgeable responsibility, contract, lifecycle, workflow,
rollout, or verification choice. A **batch** is only a bounded portion of input
read when the full proposal and evidence do not fit together.

Trace the paired flow:

```text
user/actor -> route/action -> FE state/client -> API/auth
           -> service/query -> data/effect -> response -> visible outcome
```

Group across documents and repositories when that path requires common context.
Keep the unchanged side of the contract in the assessment. Backend-only work
can form a section when it has no reached frontend consumer; state that reason.

Allow one unit to support several sections or decisions, with roles such as
`permission-owner`, `response-contract`, `UI-state`, or `rollout-precondition`.
There is no exclusive ownership rule. A primary navigation location does not
restrict semantic membership or satisfy all assessments automatically.

Split when acceptance questions, authoritative owners, lifecycle, failure,
rollout, or validation differ. Merge when those contexts are shared. A feature
name, shared field, or common file alone justifies neither. A coherent section
may contain several independently assessed decisions.

When input is large, partition by complete document areas in a recorded order,
retain stable unit IDs and raw evidence, and classify each input batch
provisionally. Record cross-source symbols, callers, dependencies, and merge
hints. Reconcile all provisional results globally before final assessment.
Reconciliation may split groups, merge parts, move units, or preserve overlap;
it must not be limited to joining whole groups. Digests and context limits
must not hide unclassified or unread units.

## Coverage and moving evidence

Track separately:

- **Unit coverage:** every captured unit has an assessment or explicit status.
- **Decision coverage:** each independent choice has its own assessment.
- **Section coverage:** every final section has a detailed report and the
  intent/current/proposed flow evidence needed to judge it.
- **QA coverage:** requirements, affected surfaces, and changed roles map to
  cases or justified exclusions governed by the ticket workflow.
- **Finding/gap coverage:** each material observation links to units,
  decisions, evidence, and any missing fact or permission.

A unit appearing in two section reports is not two unique units. Its presence
in a packet does not mean either decision was assessed. Coverage counts can
expose omissions, but must not become a quality score.

Before synthesis, compare document revisions/hashes, repository HEADs and
relevant worktree contents with the captured state. Preserve previous evidence
and mark affected decisions and dependent conclusions stale when inputs move.
Reassess only what depends on the changes. If they cannot be rechecked, state
the affected coverage and limit readiness accordingly.
