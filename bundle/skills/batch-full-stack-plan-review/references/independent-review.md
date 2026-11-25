# Independent review, when requested or required

Follow the shared contract's reviewer routing for a user-requested or
workspace-required independent pass. Otherwise the coordinator evaluates the
sections and reconciles them directly. Do not create
one reviewer per section or separate FE/BE reviewers for one paired behavior.

Resolve the requested model and reasoning against the configured reviewer tools or harness. Do
not silently substitute a different configuration. If unavailable, complete
the coordinator work, identify the unavailable independent pass, and leave
that portion pending rather than claiming it occurred.

Use one reviewer for the whole review or one named bounded scope. The
coordinator remains responsible for verifying every observation, reconciling
it with source and intent, and writing the final judgment.

## Packet

Create `packets/<scope>-packet.md` containing:

- exact assignment, planning phase, approved scope/non-goals, and decision IDs;
- ticket/workspace and FE/BE roots, current revisions/worktree state, exact Git
  baselines, observed behavior baseline, and snapshot limitations;
- authoritative docs, their status, approval evidence, and supersession;
- canonical plan-unit IDs and literal excerpts, section/decision memberships,
  overlap roles, and uncovered or deferred requirements;
- raw current/baseline source evidence with paths, anchors, callers,
  readers/writers, generated contracts, schema, tests, and unchanged counterpart
  context needed to judge the proposal;
- approved and observed entry points, actors, permissions, invariants, data
  states, lifecycle, compatibility, rollout, and open product decisions;
- relevant QA cases and existing empirical artifacts, with origin, target,
  role, data, result, and limits;
- the full applicable references, supplied as text or resolvable absolute
  paths, including substantive repository guidance; and
- the same read-only permissions and assigned report destination.

For the initial assessment, do not seed the reviewer with coordinator findings, earlier reviewer
conclusions, suggested verdicts, or suspected bugs. Supply underlying decisions
and raw evidence, including prior artifacts where relevant, without presenting
another review's assessment as fact. A digest may aid navigation but must link
to exact evidence. Confirm the reviewer can read that evidence.

## Assignment and reconciliation

Ask the reviewer to assess each assigned decision, apply the relevant detailed
rubrics, distinguish intent/current/proposed behavior, establish reachability,
record lens coverage and evidence levels, and identify omissions or
cross-section dependencies. The rubrics are suggested areas of attention:
the reviewer chooses its own methods and may explore other questions, source
paths, and dependencies under the shared review contract. The packet and
initial sections do not limit discovery. A clean result is valid. Require exact plan/source
anchors and readiness effects without implementing proposed fixes.

When its harness permits report writes, the reviewer may write only its assigned
report under the review directory. Otherwise the coordinator saves its returned
report there. Keep `reports/independent/report.md` as its original result. Audit every
material observation against the raw plan/source, reject speculative states,
and record accepted, rejected, or still-unverified conclusions with reasons in
the coordinator's reports. Shared evidence does not collapse distinct decisions.
If inputs moved, refresh the affected evidence before adopting the conclusion.
