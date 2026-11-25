# Model configuration

The optional configuration file is `~/.config/pstack/models.json`.
Skills read it when dispatching work. It does not change the parent session's model or authentication.
No file means inherited model, effort, provider, and authorized account context.
Malformed or unsupported configuration is an error. Report it instead of silently inheriting another choice.

If `~/.config/pstack/policy.md` exists, read it before selecting a delegated model or panel.
Apply its task-dependent selection rules before using the role defaults below.
Explicit user choices, account boundaries, and current authorization still take priority.

## Shape

```json
{
  "version": 1,
  "roles": {},
  "runtimes": {
    "codex": {"roles": {}},
    "claude-code": {"roles": {}},
    "t3": {"roles": {}}
  }
}
```

Each role value is `"inherit-parent"`, one selector, or a list of selectors for a panel.
A selector contains `model` and optional `effort`.
A T3 selector can also contain `providerInstanceId`.
Use the selected runtime's override first, then the shared role, then inherited behavior.
An empty panel is invalid. Inherited panel entries remain separate seats.

Use only identities confirmed by the current runtime catalog.
Effort is a separate supported runtime option, not a suffix appended to a model identifier.
An explicit unavailable selection fails that dispatch with a reported gap.
A shared selector must work in each runtime where it is used. Prefer runtime-specific overrides for different catalogs.

## Roles

The supported role names are:

- `feature, refactoring`
- `bug-fix`
- `perf-issue`
- `hillclimb`
- `judgment and prose`
- `arena runners`
- `arena cross-judge pool`
- `swarm workers`
- `interrogate reviewers`

Scalar roles select one agent. Panel roles can select several agents.
`arena runners` and `interrogate reviewers` default to two inherited seats when a comparison is requested.
`arena cross-judge pool` selects one available configured judge.
Default inheritance does not establish model diversity or independent execution.
Honor any user-specified reviewer count, model, or evidence requirement.

## Validation

Run `python3 <setup-pstack-directory>/scripts/model_config.py validate <configuration-file>` to check the JSON contract.
Run its `show --runtime <runtime> --role <role>` command to resolve a role without starting a model request.
Schema validation does not establish model availability, supported effort, account ownership, or provider quota.
Confirm those properties through the current runtime before execution.
Write configured changes atomically after validation.
