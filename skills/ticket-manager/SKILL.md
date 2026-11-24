---
name: {{manager_skill}}
description: "Provision, hand off, and safely close isolated {{project_name}} ticket workspaces. Manager-only."
---

# {{project_name}} ticket workflow

The manager owns workspace lifecycle. The worker investigates, plans, implements and verifies. Workers never run this skill. Coordinator paths below start at `{{workspace_root}}`.

| Step | Action |
| --- | --- |
| [Provision](references/provision.md) | Route the request, prepare the manifest and create the ticket workspace. |
| [Start the worker](references/start-worker.md) | Launch the requested standalone session and register its canonical ID. Bootstrap renders the initial instructions from `templates/worker-prompt.md`. |
| [Take over](references/takeover.md) | Resume a healthy worker or verify inactivity before registering a successor. |
| [Reopen](references/reopen.md) | Restore archived records onto fresh {{base_ref}}-based worktrees before resuming. |
| [Close](references/close.md) | Verify disposition, preview the archive and obtain explicit approval before deletion. |

{{worker_account}}
