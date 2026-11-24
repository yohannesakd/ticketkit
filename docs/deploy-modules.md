# Deploy modules

A deploy module publishes a ticket's branches to a remote environment. ticketkit has no deploy code of its own. It runs the `deploy`, `deployments`, and `undeploy` commands and the dashboard deploy actions through the module that `deploy.module` names in `ticketkit.json`. Without a module, these commands fail with `deploy-not-configured`, and the dashboard shows no deploy actions.

```json
{
  "deploy": { "module": "deploy/preview.mjs" }
}
```

A relative path starts at the folder of `ticketkit.json`. ticketkit imports the module when a deploy command or dashboard deploy request first needs it. Node keeps the imported code, so the daemon uses a changed module only after it restarts; each CLI command imports the current file. If the module does not load, the deploy commands fail with `deploy-module-failed`, and the other commands continue to work.

## Interface

The module exports `createDeployer(context)`. The context has these fields:

| Field | Contents |
| --- | --- |
| `store` | The deploy records of this workspace. `read(ticketId)` returns `{ ticket, roles, history }`. `update(ticketId, role, fields)` merges `fields` into the role entry. An entry with status `deployed`, `failed`, or `removed` also goes into `history`, which keeps the last 20 entries. `list()` returns every record. |
| `gh` | `gh(args, { maxBuffer, timeout })` runs the GitHub CLI and returns its output. It uses `install.gh_config_dir` when the environment has no `GH_CONFIG_DIR`. |
| `git` | `git(cwd, args)` runs git and returns its trimmed output. |

`createDeployer` returns an object with these members:

| Member | Contents |
| --- | --- |
| `label` | The name of the deploy target, for example `Preview`. The CLI confirmation and the dashboard use it. |
| `removableRoles` | The roles that `undeploy` can delete. The dashboard offers to delete these roles when they are deployed. |
| `options` | Optional. Extra `deploy` options, as `{ "--flag": { key, type } }`. `type` is `string` or `boolean`. The CLI passes the values to `plan` under `key`. |
| `normalizeRoles(only)` | Returns the roles to deploy, in order, for an `--only` value. `only` is null when the option is absent. |
| `configuredRoles(ticket)` | Optional. Returns the roles that this ticket can deploy, in order. The dashboard lists these roles and the roles that have records. Default: `normalizeRoles(null)`. |
| `plan(ticket, roles, options)` | Checks the ticket and returns a plan without side effects. The plan has `ticket` (the ticket ID) and `warnings` (an array of strings). With `--json` and without `--yes`, the CLI returns the plan in a `confirmation-required` error. |
| `confirmation(plan)` | Returns the lines that the CLI shows before it asks for confirmation. |
| `run(plan, { timeoutMs, onProgress })` | Deploys and returns `{ ticket, roles }`. Each role entry has `url` and `runUrl`, and can have a `check` with `ok`, `status`, and `detail`. `timeoutMs` is undefined unless the user sets `--timeout`. |
| `undeploy(ticketId, roles, { onProgress })` | Deletes the deployed roles and returns the result. |
| `describe({ ticketId, live })` | Returns `{ tickets: [{ ticket, roles }] }` from the records. When `live` is true, the module can add a live check. |

`onProgress(event)` takes `{ role, stage }` and the fields of that stage. The CLI shows these stages:

| Stage | Fields |
| --- | --- |
| `dispatching` | `workflow` |
| `dispatched` | `runUrl` |
| `running` | `jobs`: an array of `{ name, status, conclusion }` |
| `checking` | `url` |
| `deployed` | `url`, `check` |

For other stages, the CLI shows `event.message`.

## Errors

To report an expected failure, throw an `Error` with `name` set to `DeployError`, a string `code`, and optional `details`. ticketkit reports it like its own errors, with the same code. The dashboard answers a `DeployError` from `plan` with HTTP 409, or 400 for the request errors `invalid-role`, `invalid-option`, and `invalid-git-ref`. The dashboard runs deploys as CLI jobs and shows the code and message of a failed job.

## Example

`runtime/fixtures/deploy-module.mjs` is a small module that the tests use. It records deploys and contacts no service.
