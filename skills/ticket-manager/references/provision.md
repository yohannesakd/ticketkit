# Provision a workspace

{{ticket_intake}} Read the ticket only far enough to select repositories. Leave feature investigation, reproduction, code tracing, product conclusions, discussion and QA to the worker.

1. Prepare a manifest from `templates/ticket-bootstrap.json`. Preserve the exact ticket text and any explicit technical-only or full-flow instruction. For delegated planning include the original request, constraints and corrections. Leave unclassified tickets for the worker to classify.
2. Unless requested otherwise, select `worker.launch_profile.harness: {{worker_harness}}`, model `{{worker_model}}` and effort `{{worker_effort}}`. Set `surface` to the requested `native` or `t3`. Fields that a manifest leaves out come from the config's `worker` defaults. The profile selects the next launch. The workspace owns durable work.
3. Set optional `workflow.planning`, `workflow.delivery` and `workflow.updates` from the user's choice. Use “Involvement settings” in the coordinator's `AGENTS.md` for defaults and shortcuts. Skip routine intake questions when these settle the choice. Bootstrap seeds `ticket.md`. Update current settings there and leave existing tickets alone unless requested.
4. {{workspace_layout}}
5. From the coordinator, run `{{scripts}}/init-ticket-workspace.sh /path/to/ticket-bootstrap.json`.

Bootstrap fetches the latest `{{remote}}/{{base_ref}}`, creates the local-only ticket repository and declared child worktrees, copies only listed local files and scaffolds docs. It retains the input in `bootstrap-manifest.json`. Workspace commands reject duplicate or escaping targets and verify existing worktree source and branch.

Prepare dependencies before handoff. {{dependency_prep}} Preparation writes only ignored markers and dependency/build output. A preparation failure blocks handoff. Bootstrap starts no application, browser, test, database, QA or worker. The worker starts services only for permitted evidence.

For ticket-specific rules, add an optional byte-identical `AGENTS.md` and `CLAUDE.md` pair at the ticket root before launch. Either missing peer or a mismatch blocks both harnesses until reconciled. Keep custom rules outside child repositories. They supplement shared and repository guidance and cannot weaken safety, system or user instructions. Archive and restore preserve the tracked pair.
