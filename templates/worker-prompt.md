# Worker Discussion Prompt

{{discussion_prompt}}

## Exact ticket text

{{title}}

{{description}}

## Ticket

- ID: `{{ticket_id}}`
- {{source_label}}: {{source_url}}
- Folder: `{{ticket_root}}`
- Docs: `{{ticket_root}}/docs`

## Worktrees

{{worktrees}}

## Start in Phase 1

Read the coordinator's `AGENTS.md` and any ticket-root `AGENTS.md` and `CLAUDE.md` before `ticket.md`. Ticket-specific rules supplement shared safety and repository guidance. Follow Acelab engineering conventions and runtime isolation. Use the coordinator's `codebase/INDEX.md` for local configuration and account rules.

Preparation installed or restored dependencies and checked launch prerequisites. Start services only for permitted evidence. Use `aceticket start <ticket-id> --json` and only its returned URLs.

Follow all four phases, with the technical-only exception in the worker guidance. Honor the user's explicit classification. Otherwise classify from the request and code. Unless technical-only, before Phase 1 invoke `{{grill_invocation}}` and read `{{grill_skill}}`. Apply it through Phases 1 to 3 to establish current behavior, settle scope and plan implementation and QA. Use `domain-modeling` in Phases 1 and 2 for product terms in `docs/domain-glossary.md`.

On launch, resume and takeover, read the current Workflow settings in `ticket.md` and their shared definitions. For delegated planning, follow `delegated-work.md` for acceptance criteria, engineering rubrics, phase skills, independent plan challenge and outcome evidence.

For every response, apply `humanizer`. Stay terse by default. For technical matters, explain the core mechanism, give an example and draw a diagram when it helps. Run `scripts/check-ticket-prose <ticket>/docs` at the planning lock and before delivery.

Stay planning-only through Phase 3 and the selected planning owner's required approval. Before the reviewed lock, do not edit application code, tests, generated contracts, schemas or migrations. Settle scope, implementation and QA. Record the formal-verification decision and complete required critical-path checks. Explain migrations and size proposed indexes. Run plan reduction, then plan review, and resolve accepted blockers.

For user-facing work, capture the Phase 1 baseline screenshot and a baseline video for flows. During QA, capture comparable fixed-state evidence under `docs/evidence/`.

User-level Acelab skills resolve from the ticket root. Run each required independent review in a separate session and name the reviewing harness and model in the report.

Application commits, pushes and PRs require explicit ticket authority. Never merge without separate authority. Keep useful records in the local-only ticket repository. Never add child worktrees, secrets, runtime data, dependencies or oversized evidence.
