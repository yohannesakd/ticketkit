---
name: maintain-formal-verification-skill
description: "Reconcile a project's formal checks with changed code, rerun them, and distinguish model drift from reachable implementation defects."
disable-model-invocation: true
---

# Maintain a formal verification skill

Read the [runtime instructions](../poteto-mode/references/runtime.md) before using tools, delegation, or external services.
Read [the integration reference](../poteto-mode/references/formal-verification.md) for model fidelity and evidence limits.
For Bend coverage, also read [Bend proofs](../poteto-mode/references/bend-proofs.md) before updating or rerunning the project skill.

Update verification artifacts and their project skill within the requested area.
Change product code only when the task authorizes a product fix.

1. Find the relevant project verification skill, properties, action mappings, coverage record, bounds, assumptions, and rerun command.
2. If none exists, use [create-formal-verification-skill](../create-formal-verification-skill/SKILL.md) within the authorized scope.
3. Record the initial check result using the approved computation workflow. A passing stale model does not establish current coverage.
4. Compare covered source with its last confirmed commit, including staged, unstaged, and untracked covered changes.
5. Follow moved symbols, unchanged callers, and new writers to the guarded state.
6. Compare each relevant change with the model's actions, atomic boundaries, inputs, and failure paths.
7. Update the model or harness from code evidence before judging whether a failure represents an application bug.
8. Change a property only when an intended requirement change has supporting evidence. Record the old property and the reason.
9. Preserve bounds unless a justified change requires different bounds. Report any reduction in coverage.
10. Rerun the checks. Replay failing traces against real call paths or a focused application reproduction.
11. For materially changed checks, repeat the isolated failure-detection exercise described in the creation skill, then restore the original variant.
12. Follow the updated project skill once and preserve execution, failure-detection, and cleanup evidence.

When the sync commit is missing, use source history to propose a comparison base and disclose the uncertainty.
Do not invent coverage for changes that the available history cannot establish.

Report each check as in sync, updated, model finding, confirmed application bug, or blocked.
A check can be updated and still contain a finding.
Distinguish an impossible modeled step from a reachable implementation defect.
Treat timeouts, unfinished searches, and unavailable tools as incomplete results.

Advance the source sync record only after confirming correspondence and completing the required checks.
For covered uncommitted changes, include their diff or file identities beside the base commit.
Keep the previous sync record for blocked checks and record the remaining gap.
Report covered revisions, changed assumptions, commands, results, and limits without describing a finite model check as an unrestricted proof.
