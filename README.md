# ticketkit

ticketkit runs a four-phase ticket workflow for coding agents. Each ticket gets an isolated workspace, a worker session, local services, and a dashboard.

Status: in development. Provisioning, the runtime, the dashboard, and the worker guidance read `ticketkit.json`. The daemon runs on macOS only.

## Contents

| Folder | Purpose |
| --- | --- |
| `runtime/` | The `ticketkit` CLI, the daemon that runs ticket services, and the desktop view. |
| `ui/` | The dashboard source. `npm run build:runtime` builds it into `runtime/ui`. |
| `scripts/` | Workspace provisioning, session handoff, archive, and restore scripts. |
| `templates/` | The ticket bootstrap manifest, the worker prompt, and the discussion, glossary, and QA plan templates. |
| `schema/`, `defaults.json` | The config schema and the shipped defaults. |
| `docs/` | User documentation. |
| `flow/` | The worker guidance templates, their default blocks, and the factory map. |
| `skills/` | The manager skill and runtime CLI skill templates. |
| `bundle/skills/` | The skills that the worker guidance uses. [NOTICE](bundle/NOTICE.md) gives the source and license of each. |
| `tools/muxy-handoff/` | Optional Muxy extension that opens worker terminals. |

## Install

You need macOS, Node.js 20 or later, npm, Git, jq, the GitHub CLI (`gh`), Python 3, and rsync. Some bundled skills also use Bun and Java; they report when one is missing.

1. Clone this repository to a permanent folder. The installed command and the daemon run from that folder.
2. Create the workspace folder. This folder holds the ticket folders.
3. In the workspace folder, write a `ticketkit.json` file. The smallest file names one repository:

   ```json
   { "repos": [{ "name": "app", "source": "~/code/app" }] }
   ```

4. Run the installer:

   ```sh
   ./install.sh --config ~/tickets/ticketkit.json
   ```

The installer does these steps:

- It installs the runtime dependencies when they are missing.
- It links `ticketkit` and each `install.command_aliases` name into `~/.local/bin`.
- It writes the launchd daemon for the workspace and loads it. Use `--no-load` to write it only.
- It renders the worker guidance into the workspace folder and the runtime skill into `.agents/skills/` there.
- It links each bundled skill into `.agents/skills/` in the workspace folder, and links `.claude/skills` to that folder. Each ticket folder links its own `.agents/skills` and `.claude/skills` there, because Claude and Codex do not look above the ticket folder's Git repository. The links follow the kit checkout, so a kit update reaches every workspace.

The installer stops if `~/.local/bin` already has an unrelated command with the same name.

To give the manager agent its skill, set `guidance.manager_skill_dir` to the skill folder of that agent, then run `ticketkit render`. After you change `ticketkit.json` or update ticketkit, run `ticketkit render` again. Provisioning refuses to start while the rendered files differ from the templates and the config.

To install the desktop app, run `npm ci` and then `npm run desktop:install` in `runtime/`.

## Configuration

Each workspace has one `ticketkit.json` file. See [docs/configuration.md](docs/configuration.md).

## Tests

Only the checks that guard irreversible harm remain: closing a ticket, `cleanup --yes`, archive and restore, the skill links, a sync conflict, deploy module and job refusals, and the checks that keep ticketkit from stopping a process it does not own.

```sh
cd runtime && npm ci && node --test test/*.test.mjs
python3 scripts/tests/ticket-workspace.test.py
```

## License

ticketkit is under the [MIT License](LICENSE). The bundled skills keep their own licenses. [bundle/NOTICE.md](bundle/NOTICE.md) gives each source and license.
