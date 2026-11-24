# QA plan

## Context

- Ticket: <ID and original name>
- Ticket source: <URL>
- Discussion record: `docs/discussion.md`
- Status: draft | ready

## Target and setup

- Baseline: <when comparison is needed>
- Fixed target: <local URL, branch, or deployment>
- Account/role: <reference the project's account guidance without copying credentials>
- Preconditions: <route, data, browser, or service state>
- Viewport: <match the baseline when comparison matters>

## Checks

Tie each accepted outcome to the strongest practical check that distinguishes success from failure. Add rows only for reached roles and boundaries. Include relevant interaction and visual expectations for user-facing work. During delivery, recheck these outcomes against the original request and corrections; do not weaken them to fit the implementation. Report actual results and evidence in this record or the final delivery.

| Behavior to prove | Role or boundary | Check | Expected result | Required evidence |
| --- | --- | --- | --- | --- |
|  |  |  |  | Screenshot; video for a flow |

## Formal verification

- Decision: required | not required
- Reason: <critical path and why a model adds value, or why ordinary checks suffice>
- Checks: <for each required path: property, check location, rerun command; otherwise "None">

## Visual evidence

- Baseline screenshot: `docs/evidence/<path>`
- Fixed-state screenshot: `docs/evidence/<path>`
- Flow recordings when applicable: `docs/evidence/<baseline-path>` and `docs/evidence/<fixed-path>`

Capture baseline and fixed evidence under comparable route, role, data, and viewport conditions. Do not capture credentials or secrets.

## Known gaps

- None.

## Evidence notes

<!-- Add retained evidence only when useful. Label each record [evidence:core], [evidence:low], or [evidence:superseded]. -->
