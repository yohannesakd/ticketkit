# Runtime instructions

These instructions support standalone Codex, standalone Claude Code, and T3 Code.
Current system, user, repository, and account instructions take priority.
A Codex or Claude harness inside T3 Code uses the T3 Code lines.

## Skills and paths

- Read a linked skill file directly when the runtime does not list the skill or has no skill tool.
- Resolve relative links against the file that contains them. Resolve `scripts/...` against the skill directory, not the project checkout.
- Skills are sibling folders of this skill. A skill named in these instructions is at `../../<name>/SKILL.md` from this file. Keep one maintained source when installation makes copies.
- When large inputs or outputs crowd the context, use [principle-guard-the-context-window](../../principle-guard-the-context-window/SKILL.md).

## Plans and questions

- Use the runtime's plan, task, and question tools. Without them, keep a Markdown checklist and ask in prose.
- A pending answer does not block independent authorized work. Complete reviewable work before you request a required final approval.

## Models and delegation

- Delegate only when the user or applicable instructions authorize delegation.
- Read [the model configuration reference](models.md) before you choose a delegate model or configure roles.
- Missing configuration means the parent model and effort. A role name selects a configured choice; it does not prove that a model exists.
- Validate an explicit model, effort, provider, and account against current capabilities. Report an unavailable choice. Do not replace it or switch accounts.
- **T3 Code:** call `orchestrator_capabilities` first. Use only providers in the task's authorized account scope. Use native same-provider delegation when it supports the selected model. Otherwise use `delegate_task`.
  Start each review round with a new `delegate_task` and a new request ID. A `childThreadId` is not a target for another round.
  If T3 tools are hidden, try the known tool name once, then a configured ACP transport. If neither works, report the missing capability.
- **Standalone Codex and Claude Code:** use the native agent tool with its registered agent types and supported models.
  When a named persona is absent, give the complete role prompt to a general-purpose agent.
  Use another named model only through a harness that the user configured. Otherwise report it as unavailable. Do not start unmanaged model CLI processes.
- Give each child the goal, scope, artifact paths, required evidence, completion criteria, the selected playbook, and these instructions.
  Give it only the data and service access that its task needs.
- Give concurrent writers separate worktrees or directories. Reviews and investigations stay read-only.
- Limit concurrency to runtime limits and useful independent work. Await the results that the task needs.
- Give a fix round, follow-up, or retry to a new agent with the original brief, later directives, and the previous report.
  Resume an agent only when the work needs state that it holds: its checkout, uncommitted changes, or a running process.
- You own delegated work. Review the diff and write your own summary.
- Timeout, cancellation, provider refusal, and incomplete work are different results. Inspect partial artifacts before you replace an interrupted writer.
- Without delegation, do the work in sequence and state the missing independence. Self-review is not an independent or multi-model verdict.

## Long-running units

- Brief each unit with input revisions, acceptance evidence, a deadline, and a return condition. Retain each task identity.
- Pass the scoped brief and artifact paths, not the coordinator transcript, when they are sufficient.
- Each rehearsal has one execution owner. Reviewers inspect fixed inputs and return a verdict.
- Use completion notifications or blocking waits. When polling is necessary, batch it in one bounded wait.
- Resume model work only for completed results, concrete failures, required decisions, or changed inputs.
- Return the tested revisions, outcome, evidence paths, and unresolved blockers. Reuse valid evidence until inputs or acceptance requirements change.
- Create a recurring schedule only when the user requests or authorizes it. Without persistent execution, report the limit and give a resume record.

## Checks at the real boundary

- **T3 Code:** call `preview_status` before browser work, then `preview_open` when no usable preview exists. For mobile, call `device_list`, then `device_open`, and use the exact launcher it returns.
- **Standalone:** use the project's browser or device workflow. For a command-line application, run the real command. For a service, check the real request and the persisted or external result.
- Report an unavailable boundary as unverified. Unit tests do not replace live behavior. Keep development servers private.

## Pull requests

- **T3 Code:** link a PR when you create it or start work on it. Use `watch_pull_request` for requested monitoring and `unwatch_pull_request` before you hand ownership back. Check linked PRs before you finish PR work.
- **Standalone:** use the bundled watcher or the authorized forge's tools.
- A watcher reads status. It does not authorize merging or posting comments. Follow the repository's publication, review, and merge rules.

## Bundled tools

- The plan checker needs Node.js. The model configuration helper needs Python 3. The watcher and bookkeeping tools need Bun, and the watcher needs authorized GitHub CLI access.
- The bookkeeping `frontier` subcommand resolves a PR base chain through `gh` or `origin` from an attached branch. It does not need Graphite. Pass `--trunk <branch>` when `origin/HEAD` is unavailable.
- Read package scripts and tool help before you run an optional command. A missing optional tool does not justify new accounts, public endpoints, or configuration changes.

## Transcripts

- Use the current conversation or an exact authorized transcript: T3 thread-reading tools, an installed transcript skill, or the runtime's session path.
- Do not search unrelated account or project histories. Without an exact transcript, use a truthful digest and state that limit.
