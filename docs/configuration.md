# Configuration

Each workspace has one `ticketkit.json` file. It holds every project setting: repositories, branch names, paths, and the runtime installation. ticketkit ships its defaults in `defaults.json`, so the file holds only the values that differ.

The smallest config names one repository:

```json
{
  "$schema": "path/to/ticketkit/schema/config.schema.json",
  "repos": [{ "name": "app", "source": "~/code/app" }]
}
```

## How ticketkit finds the file

ticketkit uses the first match:

1. The `--config PATH` option. The CLI and the desktop installer accept it; the workspace scripts do not.
2. The `TICKETKIT_CONFIG` environment variable.
3. The nearest `ticketkit.json` in the current folder or a parent folder.

ticketkit resolves symbolic links in this path. The daemon serves one config file, and the CLI refuses a daemon that serves another file.

## How ticketkit resolves the config

1. ticketkit merges the file into `defaults.json`. Objects merge key by key. Arrays and other values replace the default.
2. ticketkit validates the result once against `schema/config.schema.json`. An unknown key is an error.
3. ticketkit fills the derived defaults in the table below.
4. ticketkit makes paths absolute. A relative path starts at the folder of the config file. A leading `~` is the home folder.

| Key | Derived default |
| --- | --- |
| `workspace.root` | The folder of the config file. |
| `workspace.id` | The name of `workspace.root` in lowercase, with characters other than letters, digits, and hyphens changed to hyphens. |
| `workspace.templates_dir` | The `templates/` folder of ticketkit. |
| `install.state_dir` | `~/Library/Application Support/ticketkit/<workspace.id>` on macOS. On other systems, `$XDG_STATE_HOME/ticketkit/<workspace.id>`, or `~/.local/state/ticketkit/<workspace.id>` when `XDG_STATE_HOME` is not set. |
| `install.launchd_label` | `dev.ticketkit.<workspace.id>` |
| `install.temp_root` | `/tmp/ticketkit-runtime` on macOS. On other systems, the system temporary folder plus `ticketkit-runtime`. |
| `repos[].short` | `repos[].name` |
| `repos[].target` | `repos[].name` |
| `services[].label` | `services[].name` |
| `services[].aliases` | `[]` |
| `services[].after` | `[]` |
| `services[].port.preferred` | `services[].port.min` |
| `services[].ready.path` | `/` |
| `services[].ready.status` | `2xx` |
| `services[].startup_deadline_ms` | `runtime.startup_deadline_ms` |
| `dependencies[].label` | `dependencies[].name` |

## See the resolved config

```sh
ticketkit config show [--config PATH]
ticketkit manifest resolve MANIFEST [--with-config] [--config PATH]
```

`config show` prints the resolved config. `manifest resolve` prints a ticket manifest with the repository sources, worktree targets, and branch names from the config. The provisioning scripts use `manifest resolve --with-config`.

## Settings

The schema describes every key. Editors that read `$schema` show these descriptions and complete the keys.

| Section | Contents |
| --- | --- |
| `install` | The runtime state directory, launchd label, temporary folder, GitHub CLI account, dashboard port, desktop app, command aliases, and container command. |
| `workspace` | The ticket folder location and names, base branch, remote, branch pattern, archive folder, and ticket repository size limits. |
| `repos` | The source repositories, their secret files, copied files, dependencies on other repositories, and dependency preparation. |
| `services` | The services that the runtime starts for each ticket: the name, the repository whose worktree the service runs in, the command, the environment, the services that must be ready first, and the port range. ticketkit starts them in that order and stops them in reverse. A ticket runs the services whose repository it includes. Each service gets a free port from its range, starting at the preferred port, and keeps it until the user changes it. The default range is 3000 to 59999. A process started outside ticketkit counts as the service when it runs in the service's worktree and listens in this range, whatever its language. See [Service commands](#service-commands). |
| `dependencies` | The services that every ticket shares, such as a database. See [Shared dependencies](#shared-dependencies). |
| `runtime` | The retry, startup, and stop timing of the runtime. See [Runtime timing](#runtime-timing). |
| `deploy` | The deploy module. See [deploy-modules.md](deploy-modules.md). |
| `records` | The manifest field that holds the ticket link, and its label. The dashboard reads the link from the line with that label in `ticket.md`. |
| `guidance` | The project facts, blocks, and table rows of the worker guidance, your own flow folder, the bundled skills to leave out, and where the skills go. See [Worker guidance](#worker-guidance) and [Your own flow](#your-own-flow). |
| `worker`, `harness`, `terminal`, `sessions` | The default worker harness, surface, model, and effort, and how the scripts start, find, and verify worker sessions. See [Worker sessions](#worker-sessions). |

For full examples, see `test/fixtures/configs/single-repo/ticketkit.json` and `test/fixtures/configs/web-and-api/ticketkit.json`.

## Service commands

`services[].run` is the command and its arguments. The service starts in its repository worktree. A command that contains a slash is a path from the folder of `ticketkit.json`; another command is found on the `PATH` of the runtime daemon. If the command is not on that `PATH`, `start` fails with `dependency-unavailable`.

`services[].env` adds environment variables. The runtime sets `PATH`, `TMPDIR`, `TMP`, `TEMP`, `TEMPDIR`, `TICKETKIT_TMPDIR` (all the temporary folder of the service), `TICKETKIT_TICKET`, `TICKETKIT_SERVICE`, and `TICKETKIT_RUNTIME_ID` after these, so the service cannot change them.

The items of `run` and the values of `env` can use these placeholders:

| Placeholder | Value |
| --- | --- |
| `{port}`, `{url}` | The port of this service, and `http://localhost:` with that port. |
| `{port:SERVICE}`, `{url:SERVICE}` | The same for another service. If the ticket does not run that service, its preferred port. |
| `{repo_root}` | The worktree of the service. |
| `{ticket}` | The ticket ID. |
| `{temp_dir}` | The temporary folder of the service for this ticket. The runtime removes it when the service stops. |
| `{diagnostics_dir}` | `logs/<ticket>/<service>-diagnostics` in the state directory. The runtime makes it before the service starts and keeps it after the service stops. |
| `{build_mode}` | `warm`, or `build` after `restart --rebuild`. Only for a service with `"rebuild": true`. |

A brace always starts a placeholder, and there is no escape. To pass text with braces, such as JSON, set it in a script that `run` calls.

For example, a web service that calls an API:

```json
{
  "name": "web",
  "repo": "web",
  "after": ["api"],
  "run": ["npm", "run", "dev", "--", "--port", "{port}"],
  "env": { "API_URL": "{url:api}" }
}
```

The dashboard shows each service by its `label`. It opens the last service in start order that serves, and copies the URL of the last service.

Commands select a service by its name or by one of its `aliases`, such as `fe` for `frontend`. `start TICKET --SERVICE-port N` sets the port of one service, for example `--fe-port 3010`.

When `start` changes the port of a service, ticketkit restarts that service and each service whose `run` or `env` reads its port. The other services continue to run.

A service with `"rebuild": true` builds from its worktree when it starts. If the HEAD of its repository moves after the start, `start` and `show` add `roles.<service>.sourceChanged`, and `doctor` reports a failed check, until the service restarts. ticketkit does not detect uncommitted edits.

`doctor` checks the worktree of each service repository and the command of each service that the ticket runs. It also checks that each `repos[].prepare.commands` entry of the ticket repositories is on the `PATH`.

## Readiness and failures

After a service listens on its port, the runtime requests `services[].ready.path` and checks the response:

- `status`: `2xx` accepts 200 to 299. `below-500` accepts every status below 500, so a redirect to a sign-in page counts as ready.
- `json_array`: the body must also be a JSON array.
- `building` and `built`: regular expressions for the service output. While the output of the current attempt matches `building` and does not match `built`, the service is not ready, even if it answers requests.

A start attempt that is not ready within `startup_deadline_ms` fails, and the runtime retries it up to `runtime.max_retries` times.

`services[].failures` lists output that shows a failed start. The runtime reads the output of the current attempt and uses the first match. It first checks for fatal startup errors, temporary socket paths that are too long, ports in use, and missing commands. Then it checks the service patterns in order. The kind is `startup-failed`, `dependency-unavailable`, or `build-failed`; the dashboard and `show` report it. Patterns match without case.

```json
{
  "name": "api",
  "repo": "api",
  "run": ["./bin/serve"],
  "ready": { "path": "/health", "json_array": false },
  "failures": [{ "kind": "build-failed", "pattern": "error CS\\d{4}" }]
}
```

## Shared dependencies

`dependencies` lists the services that all tickets share, such as a database in a container. ticketkit does not start them for a ticket, and a ticket stop never stops them.

```json
{
  "dependencies": [{
    "name": "db",
    "label": "Postgres",
    "port": 5432,
    "container": "app-db",
    "checks": [{ "name": "Postgres responds", "exec": ["pg_isready"], "match": "accepting connections" }]
  }]
}
```

- `status` and `show` report a TCP check of each `port` in `dependencies.<name>`, with its `label`. `dependencies.ok` is true when every port accepts a connection. While a port is closed, every service reports `dependency-unavailable` and waits; reconcile starts it again when the port opens. `start` launches nothing while a port is closed: it records the services as wanted and returns them as `dependency-unavailable`. `restart` refuses with `dependency-unavailable` before it stops a service. Without declared dependencies, the field is `null`. The dashboard names an unreachable dependency by its label.
- For a ticket that runs a service, `doctor` checks that each `container` exists and runs, then runs each of its `checks` in the container (`container_command exec CONTAINER ...exec`). A check passes when its output matches the regular expression `match`, without case. Checks need a `container`. To compare a value, put the comparison in the command, so the output shows the result.
- `ticketkit deps start` and `ticketkit deps stop --yes` start or stop all dependency containers. Stop always needs confirmation. A dependency without `container` has only the TCP check.
- `install.container_command` is the container CLI (default `docker`). A command with a slash is a path from the folder of `ticketkit.json`.

The names `ok` and `check` are reserved.

## Runtime timing

`runtime` sets how the runtime retries, waits for, and stops services. Most workspaces keep the defaults. The daemon reads them when it starts.

| Key | Default | Meaning |
| --- | --- | --- |
| `max_retries` | 3 | Retries after a failed start attempt. |
| `retry_initial_ms`, `retry_max_ms` | 1000, 10000 | The first wait between retries; each later wait is twice as long, up to the maximum. |
| `startup_deadline_ms` | 180000 | The time for one start attempt, for a service without its own `startup_deadline_ms`. |
| `startup_poll_interval_ms` | 1000 | How often the runtime checks a starting service. |
| `application_probe_timeout_ms` | 5000 | The time for one readiness request. |
| `unhealthy_grace_ms` | 30000 | How long a service that was ready can fail its checks before the runtime restarts it. |
| `stop_grace_ms`, `stop_kill_grace_ms` | 5000, 3000 | The wait after SIGTERM, then after SIGKILL. |
| `port_release_grace_ms`, `port_release_stable_ms` | 5000, 250 | The wait for a stopped service to release its port, and how long the port must stay free. |
| `late_port_release_stable_ms` | 4000 | How long the port must stay free after a stop that watches for a late listener. |

## Worker sessions

`ticket-handoff.sh` and `ticket-session` read these keys. They look up the config like the other workspace scripts, and they refuse a ticket folder that is not directly in `workspace.root`.

| Key | Default | Meaning |
| --- | --- | --- |
| `worker.harness` | `claude` | The harness of a new worker: `claude`, `codex`, or `antigravity`. |
| `worker.surface` | `native` | Where a new worker runs: `native` or `t3`. An `antigravity` worker needs `t3`. |
| `worker.profiles.<harness>` | `claude`: `claude-opus-5-5`, effort `high`. `codex`: `gpt-6-luna`, effort `high`. `antigravity`: no model, effort `high`. | The model and effort for each harness. A T3 worker needs a T3 model ID. |
| `harness.claude.command` | `claude` | The command that starts and lists native Claude workers. Use a wrapper to select an account. A value that contains a slash is a path from the folder of `ticketkit.json`. |
| `harness.claude.config_json` | `~/.claude.json` | The config file of that command. The handoff records workspace trust for the ticket folder in it, and keeps one backup next to it. |
| `harness.claude.unset_env` | The Anthropic gateway and Claude Code session variables | The variables that the worker launcher removes. A manager session can export variables that route the worker to another account. A list replaces the default list. |
| `harness.claude.ready_attempts`, `ready_interval_ms` | 100, 100 | How often, and how many times, the handoff reads `<command> agents` before the worker is not ready. |
| `harness.t3.state_db` | `userdata/statev2.sqlite` in `T3CODE_HOME`, else in the folder above the `bin` folder of `T3CODE_CLI_PATH`, else in `~/.t3` | The T3 server database that registration and the dashboard read. The runtime daemon has no T3 variables, so set this key for a T3 server outside `~/.t3`. |
| `harness.t3.provider_instance` | none | When set, a Claude worker in T3 must use this provider instance. |
| `terminal.muxy.enabled` | `false` | Open the worker in a Muxy tab when the handoff runs inside Muxy. Install `tools/muxy-handoff` to let the tab start the worker. |
| `sessions.takeover_skill` | `session-takeover` | The skill that the takeover prompt tells a successor to use. |
| `sessions.transcript_tool` | The bundled `agent-transcript` command | The command that `ticket-session recover` and `adopt` use to find and resolve exact sessions. |

A ticket manifest can set `worker.launch_profile`. Each field that it leaves out comes from `worker`. `ticket-handoff.sh --model` and `--effort`, and `ticket-session prepare --model` and `--effort`, replace the profile for one launch.

A T3 worker thread must belong to the T3 project of `workspace.root`.

## Worker guidance

`ticketkit render` writes the worker guidance and the skills from templates and the config:

| Templates | Rendered to |
| --- | --- |
| `flow/worker/` | `workspace.root`. `AGENTS.md` is also written as `CLAUDE.md`. |
| `skills/ticket-runtime/` | `guidance.runtime_skill_dir`. The default is `.agents/skills/<guidance.fields.runtime_skill>` in `workspace.root`. |
| `skills/ticket-manager/` | `guidance.manager_skill_dir`. ticketkit renders the manager skill only when this key is set. |
| `bundle/skills/` | Not rendered. ticketkit links each skill folder into `.agents/skills/` in `workspace.root`, and links `.claude/skills` there. It does not replace a file or folder that is not a link. |

```sh
ticketkit render [--config PATH]           # write the files that differ
ticketkit render --check [--config PATH]   # list missing or changed files and links; exit 1 if any
ticketkit render --out DIR [--config PATH] # write to DIR/worker, DIR/runtime-skill, and DIR/manager-skill
```

A template field has the form `{{name}}`. ticketkit fills it from these sources:

- `guidance.fields`: project facts, such as `project_name`, `cli`, `tracker`, and the skill names. `defaults.json` lists them. `scope_skill` is the skill that a worker uses to settle product scope in Phases 1 to 3. `scripts` is the path of the scripts folder in the guidance text. Its default is the `scripts/` folder of ticketkit.
- Blocks: a field with a file in `flow/blocks/` is a block. A file with the same name in the `blocks/` folder of `guidance.flow_dir` replaces it. That folder can also add blocks.
- Computed fields: `kit_root`, `skills_dir` (`.agents/skills` in `workspace.root`), `workspace_root`, `workspace_name`, `base_ref`, `remote`, `archive_dir`, `claude_command`, `cli_name` (the last part of `cli`), `takeover_skill`, and `worker_harness`, `worker_surface`, `worker_model`, and `worker_effort` (the profile of `worker.harness`) come from other settings. `guidance_rows` is the table that `guidance.rows` lists. `guidance.fields` cannot set these names.

When a field is empty, ticketkit also removes the space before it. When an empty field is alone on its line, ticketkit removes the line and one blank line after it. An unknown field is an error that names the template.

The dashboard map, `flow/factory-map.json`, uses the same plain fields in its text. It cannot use blocks. The daemon reads the fields when it starts, so restart it after you change them.

`guidance.rows` lists the rows of the guidance-by-action table in `AGENTS.md`. Each row has `need`, `label`, `file`, and `load_when`. A list replaces the default list, so copy the default rows that you keep.

`scripts/check-guidance-links` checks the local links in the rendered guidance. It reads `guidance.link_check`:

| Key | Meaning |
| --- | --- |
| `paths` | The files and folders to check. |
| `indexes` | Each index file and the folder whose files it must link to directly. |
| `private` | Files and folders that the guidance must not link to. |

## Your own flow

The kit's working method is in `flow/` and `bundle/skills/`. To change it, set `guidance.flow_dir` to a folder with the same layout. A relative path starts at the folder of `ticketkit.json`.

| Path in the flow folder | Effect |
| --- | --- |
| `worker/<path>` | Replaces the kit file `flow/worker/<path>`, or adds a file. |
| `blocks/<name>.md` | Replaces the kit block `<name>`, or adds a block. |
| `factory-map.json` | Replaces the dashboard map. |
| `skills/<name>/` | Is linked as the skill `<name>`. It replaces a bundled skill of the same name. |

The kit supplies each file that the flow folder does not have. Start with a copy of only the files that you change.

`guidance.skills.exclude` lists bundled skills that ticketkit does not link. `ticketkit render` removes their links, and it leaves other links and folders alone. It stops with an error when a name is not a bundled skill, or when the rendered guidance reads a file of a skill that is not linked. Guidance that only names a skill is not checked, so replace that guidance in the flow folder too. `install.sh` does not prepare an excluded `poteto-mode` or `reduce`.

ticketkit removes a link into `bundle/skills/` or into the `skills/` folder of the current flow when no skill keeps it. When you change `guidance.flow_dir`, remove the links into the old flow folder yourself.

A flow cannot change these parts of the kit:

- The dashboard stages: `workspace`, `current-state`, `product`, `technical-plan`, `build`, `ship`, `merged`, and `closed`. A map row must use one of them. A tile `detail` must be a kind that the dashboard knows.
- The format of `docs/discussion.md` that the dashboard reads.
- The worker prompt, `templates/worker-prompt.md`. To change it, set `workspace.templates_dir`. It names the four phases, `humanizer`, and `domain-modeling`.
- The manager and runtime skills in `skills/`.
- `guidance.rows` and `guidance.link_check.paths` name kit worker files. Change them when your flow adds, removes, or renames files.

## Run two workspaces on one computer

Each workspace gets its own state directory and launchd label from its `workspace.id`. Workspaces share `install.temp_root`, and each state directory gets its own folder in it. Two workspaces with different folder names do not share runtime state. If the folder names are the same, set a different `workspace.id` in one workspace.

Both workspaces use the same default dashboard port, 49331. When the port is in use, the second dashboard uses a free port. To keep a fixed dashboard address, set a different `install.ui_port` in one workspace. To install the desktop app for both workspaces, set a different `install.desktop.app_path` and `install.desktop.bundle_id` in one workspace.

The `--state-dir PATH` option replaces `install.state_dir` for one command. Use it for tests and isolated runs.
