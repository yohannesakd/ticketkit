---
name: show-me-your-work
description: "Keep and audit a task-specific decision log with evidence, actual outcomes, and remaining limits."
disable-model-invocation: true
---

# Show me your work

Use this skill when requested or routed by an authorized workflow.

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.

Keep one reviewable decision log for substantial or unattended work.

Use [the TSV template](references/decision-log-template.tsv).
Each row records timestamp, phase, decision, reason, evidence, and result.
Use `scripts/log.sh` from this skill directory to append sanitized single-line cells.

1. Choose a task-specific local log path.
2. Give the log one writer. Other agents keep separate logs or return findings to that writer.
3. Record consequential decisions, completed units, failed checks, reversals, and blockers.
4. Record unknown and inconclusive results explicitly.
5. When another run used the same log, append a `start` row identifying this run and the preceding range.
6. Correct a false row by appending a superseding row. Preserve the original history.
7. Before delivery, verify this run's rows against actual artifacts and its authorized transcript or digest.
8. If independent review is permitted and useful, give the reviewer the log and its evidence.
9. Disclose unavailable independent or cross-model review rather than claiming it happened.
10. Commit the log only when the task needs a lasting audit record.

Keep routine tool calls out of the log.
Report the log path and material flags from the audit.
Use the runtime's supported continuation mechanism for work that must resume later.
