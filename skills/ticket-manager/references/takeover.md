# Take over a ticket

When the worker is unavailable, stuck, out of budget or changing harnesses, keep the workspace, branches, review state, records and evidence.

Read the verified `primary-worker` history in `.ticket-workspace.json`. Use `ticket-session lineage` for a read-only view. Resume the exact latest session when healthy. A resume adds no history. Before creating a successor, verify inactivity for every primary session without a registered successor. Never interrupt an active writer as part of takeover.

Use `{{scripts}}/ticket-session prepare` to name the exact predecessors in the successor prompt. Before ticket work, run `session-takeover`. Read each registered Codex, Claude or T3 session's complete visible dialogue, oldest first. For T3, `agent-transcript` reads the T3 thread ID. Reconcile the transcripts with records and implementation. State the recovered position before application writes and continue the phase reached. Keep raw transcripts out of ticket docs.

## Legacy recovery

Use workspace-path discovery only when verified lineage is absent. `recover` is read-only. Present the candidates and inspect the exact transcript and local session evidence. Verify both the ticket association and primary-worker role before adopting a full reference. Titles, recency, turn counts, short Claude attach IDs and provisional Codex IDs cannot identify a predecessor.

```sh
{{scripts}}/ticket-session recover <ticket-root>
{{scripts}}/ticket-session adopt <ticket-root> \
  --ref claude:<full-session-uuid> \
  --launched-at <observed-iso-time> \
  --ticket-root-at-launch <observed-root>
```
