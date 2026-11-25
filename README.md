# ticketkit

A ticket workflow for coding agents. Each ticket gets an isolated workspace, a worker session, local services, and a dashboard.

In development. macOS only.

## Install

Needs Node.js 20+, Git, jq, the GitHub CLI, Python 3 and rsync.

```sh
./install.sh --config ~/tickets/ticketkit.json
```

See [docs/configuration.md](docs/configuration.md) for `ticketkit.json`.

Optional macOS app: run `npm ci && npm run desktop:install` in `runtime/`.

## License

[MIT](LICENSE). Bundled skills keep their own licenses; see [bundle/NOTICE.md](bundle/NOTICE.md).
