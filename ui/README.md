# aceticket UI

The React dashboard and design system for aceticket. [DESIGN.md](DESIGN.md) defines the tokens, rules, and components.

## Development

Run these commands in separate terminals:

```bash
npm install
npm run fixture
npm run dev -- --port 5181
```

Open `http://localhost:5181/` for the dashboard. Open `http://localhost:5181/gallery.html` for the gallery.

The dev proxy uses the loopback fixture daemon at port 49322. Set `ACETICKET_FIXTURE_TARGET` to change its address. The proxy checks the fixture marker before forwarding mutations. It refuses port 49321.

The dashboard follows the system theme. Press `d` in the gallery to change its theme.

The dashboard shows each ticket's factory station beside its service state.
Needs you contains recorded dependencies and open worker requests. Arrow keys follow that visible order.
The ticket pane shows original progress fields, worker facts, evidence counts, and document links.
Copy thread ID copies a registered thread identifier. Agent decisions stay in T3.
An older daemon without factory data keeps the service dashboard.

The factory check covers seven stations, five tones, unavailable worker data, old-daemon fallback, keyboard behavior, and both themes.
It saves screenshots under `docs/dashboard-evidence/factory/`.
The browser checks use isolated loopback servers. They do not operate live ticket services.

## Checks

```bash
npm run build
npm run lint
npm test
node scripts/fixture-check.mjs
node scripts/parity.cjs
node scripts/factory-check.cjs
```

The parity script uses Mac Chromium and exports the old dashboard from runtime baseline `bf4fd795f22d4451a5bb963475cd83fc7d132462`.
It runs each comparison against fresh fixtures. Set `ACETICKET_CONTROL_REF` for another baseline commit.
Set `ACETICKET_CONTROL_ROOT` to use an existing control directory.
[Dashboard rebuild](docs/dashboard-rebuild.md) records the contracts, commands, evidence, and limits.

## Runtime build

From the Mac app checkout, run:

```bash
npm run build:runtime
node scripts/real-server-check.cjs
```

The build writes only the dashboard to `../runtime/ui/`. Set `ACETICKET_RUNTIME_ROOT` for another runtime checkout.
Include these built files in the runtime repository when committing reviewed changes. The daemon needs no frontend build tools.
The build stages output, copies assets, and replaces `index.html` last. It leaves `dist/` and the gallery unchanged.
The daemon loads assets at startup. Building does not switch the running daemon.

Drag the divider to resize the ticket list. The handle also supports arrow keys and double-click reset.
The dashboard saves separate list widths and heights in local storage.

## Adding a shadcn component

```bash
npx shadcn@latest add <name>
```

Apply the base component changes in [DESIGN.md](DESIGN.md#base-layer) before use.
