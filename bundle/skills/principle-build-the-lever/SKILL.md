---
name: principle-build-the-lever
description: "Apply to any non-trivial work, not just bulk work: edits, migrations, analyses, checks. Build the tool that does it or proves it (codemod, script, generator, or a skill your subagents follow) instead of working by hand. The tool is the artifact a reviewer can rerun."
disable-model-invocation: true
---

# Build the lever

Use this skill when requested or routed by an authorized workflow.

For repeated or substantial work, reuse or build the smallest tool that makes the result reproducible.
Prefer existing commands and scripts. A helper must remove actual repetition or improve verification, not add another layer.

A codemod, generator, or script does the work the same way each time. A reviewer can read it and run it again.
Hand-made changes can be verified only by repeating them.

- Skip the tool for a few obvious edits that are visible at a glance.
- Do the first unit by hand to learn the procedure, then build the tool.
  Run the tool on that unit and compare the result with the hand-made version.
- Make the tool safe to run again.
- Choose the form by the work: a codemod or script for edits, a generator for repetitive files, a query over dumped data for analysis, a rerunnable check for verification.
- When one tool can process every unit in one pass, run it yourself. Do not divide that work between delegates.
- When authorized delegates share the work, give them one artifact with the procedure, the verification contract, and the files that they must not change.
  Keep that artifact outside their write scope.
- The result of this principle is a file. If the change has no codemod, script, generator, or shared procedure, the principle was not applied.
- Build a script, not a framework. Commit it when the work continues after the session.

[principle-encode-lessons-in-structure](../principle-encode-lessons-in-structure/SKILL.md) makes a recurring instruction a lasting check.
This principle is about speed and reviewability of the current work.
To script the verification itself, use [principle-prove-it-works](../principle-prove-it-works/SKILL.md).

Apply this rule only within the task's scope and current runtime permissions.
