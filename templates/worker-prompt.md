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

Read the coordinator's `AGENTS.md`, any ticket-root `AGENTS.md` and `CLAUDE.md`, the `Workflow` settings in `ticket.md`, and the guide of the current phase under `guidance/`. Those guides cover the four phases, scoping, planning, reviews, QA and authority gates.

For a product ticket, invoke `{{grill_invocation}}` (`{{grill_skill}}`) as `guidance/phase-1-2-scope.md` specifies.

Preparation installed or restored dependencies and checked launch prerequisites. Start services only for permitted evidence. Use `{{cli}} start <ticket-id> --json` and only its returned URLs.

User-level skills resolve from the ticket root. Keep useful records in the local-only ticket repository. Never add child worktrees, secrets, runtime data, dependencies or oversized evidence.
