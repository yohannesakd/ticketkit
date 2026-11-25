# Bend proofs in a task

Use Bend for existing Bend code, or when a selected pure core or model benefits from universally quantified laws.
Read this reference when creating or maintaining that coverage.
Keep the shared [formal-verification requirements](formal-verification.md) for source correspondence, failure detection, and application evidence.

## Select the verification boundary

Distinguish these cases before writing a law:

- **Production Bend code:** Laws refer to the actual functions used by the application.
- **A separate Bend model:** Laws refer to a representation of code written in another language.

For a separate model, record the source mapping and a runnable comparison against the actual implementation.
The comparison needs explicit input bounds and meaningful assertions at the mapped boundary.
Generated cases provide bounded evidence; they do not prove implementation equivalence.
When covered source changes, reconcile the mapping and comparison before accepting another proof result.

Do not port an application merely to introduce Bend verification.
Prefer existing types, focused tests, or a verifier compatible with the implementation when they adequately check the property.
Keep interleavings and external effects in a suitable model or application check instead of omitting them to obtain a Bend proof.

## Establish the toolchain

Inspect `bend version` and `bend guide` for the selected release.
Pin the Bend executable or source identity and the dependencies required by its kernel verdict.
Record the Lean version and any kernel override used by that release.
The stronger verdict may require Lean even when the ordinary Bend checker runs successfully.

Inspect setup commands before execution.
Use the task's approved scheduling and isolation workflow for installation and verification computation.
A job scheduler does not isolate untrusted compiler code from credentials or unrelated files.
During read-only planning, record prerequisites without installing or running implementation checks.

## State and prove the law

Use the project's existing layout for the verified module, `LAWS.bend`, and `PROOF.bend`.
`LAWS.bend` imports the covered module and declares the required properties.
`PROOF.bend` imports the laws and fills each declaration with its proof.
Keep the proof entry point limited to code within the kernel's supported scope.
Unsafe or foreign dependencies cannot establish the covered behavior through that verdict.

Review each law against the intended requirement, including its premises and excluded outcomes.
Confirm that meaningful inputs can satisfy its premises.
Include a case without a premise when it helps detect a law that passes because its premise can never hold.
Change a law only for a supported requirement change, rather than to repair a failed proof.

After changing covered code or proofs, run the project verification skill before accepting the task result.
For a separate model, reconcile covered implementation changes before trusting a new proof result.
Use the stronger verdict in the project skill:

```sh
bend PROOF.bend --verdict
```

Require exit code zero and `ALL PROOFS CHECK` from this command.
An ordinary checker pass without `--verdict` does not establish the stronger kernel result.
Record missing tools, unsupported translations, kernel mismatches, and timeouts separately from rejected proofs.
If the kernel cannot run, report verification as incomplete.

When reviewing the translation, emit it with a separate command:

```sh
bend PROOF.bend -o PROOF.bendtt
```

Confirm that the translated law retains its intended quantifiers, premises, result, and covered functions.
The proven kernel checks translated terms; the parser, translation, and compiled backends retain separate correctness assumptions.
Test the application's callers, conversions, and external effects at their owning boundary.

## Exercise and maintain the check

Demonstrate rejection of a relevant defect for each law in an isolated copy, then confirm the restored result.
Distinguish proof rejection from syntax errors or unavailable infrastructure.
If another law fails first, check the affected law separately so its failure-detection evidence remains specific.

For a separate model, also change the implementation while leaving the model unchanged.
Confirm that the source comparison or implementation comparison detects the divergence, even if the detached proof still passes.
Reconcile the model with that broken implementation and repeat the proof check.
Preserve the concrete input or operation sequence that exposed the difference.

Record proof status, source correspondence, and application comparison as separate results in the project skill's evidence.
Include tool identities, covered revisions and dirty changes, bounds, assumptions, commands, and diagnostics.
Reuse [maintenance](../../maintain-formal-verification-skill/SKILL.md) after covered source changes.
Installing these instructions neither installs Bend nor creates a global commit hook.

## Sources

- [Bend guide](https://github.com/bendlang/bend/blob/main/guide/GUIDE.md), including laws, proofs, and tooling.
- [Bend limitations](https://github.com/bendlang/bend#limitations), including the kernel translation and backend boundaries.
