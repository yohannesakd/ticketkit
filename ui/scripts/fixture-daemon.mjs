import http from "node:http"
import { readFile, appendFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  fixtureActivity,
  fixtureClose,
  fixtureDeployments,
  fixtureTicket,
  fixtureTime,
  states,
} from "./fixtures.mjs"
import { loadFactoryMap } from "../../runtime/src/factory-map.mjs"
import { loadConfig } from "../../runtime/src/config.mjs"
import { factoryMapSource } from "../../runtime/src/guidance.mjs"

// The map as the single-repo example workspace renders it.
const mapSource = factoryMapSource(
  loadConfig({
    configPath: fileURLToPath(
      new URL(
        "../../test/fixtures/configs/single-repo/ticketkit.json",
        import.meta.url
      )
    ),
  }).config
)

export const CSP =
  "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'"
const roles = ["api", "frontend"]
const mutations = [
  "start",
  "stop",
  "restart",
  "adopt",
  "sync",
  "archive",
  "restore",
  "remove",
  "prune",
  "deploy",
  "undeploy",
  "close-workspace",
  "dependencies-start",
  "dependencies-stop",
]
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
}
const compact = (ticket) => {
  const { root, links, worktrees, ...value } = ticket
  void root
  void links
  void worktrees
  return value
}
export async function startFixture({
  port = 0,
  dashboardRoot,
  control = false,
  recordFile,
  delay = 180,
} = {}) {
  const tickets = [...states.map(fixtureTicket), fixtureTicket("archived", 30)]
  const deployments = new Map(
    tickets.map((ticket) => [ticket.id, fixtureDeployments(ticket)])
  )
  let dependenciesUp = true
  const dependencies = () => ({
    ok: dependenciesUp,
    postgres: { label: "Postgres", reachable: dependenciesUp },
    mongo: { label: "MongoDB", reachable: dependenciesUp },
  })
  const requests = [],
    records = [],
    timers = new Set()
  let actualPort
  const later = (run, ms) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      run()
    }, ms)
    timers.add(timer)
  }
  const wait = (ms) => new Promise((resolve) => later(resolve, ms))
  const fail = (code, message, status = 400) => {
    throw Object.assign(new Error(message), { code, status })
  }
  const ticketFrom = (input) => {
    const id = String(input || "").trim()
    if (!id || id.length > 160) fail("ticket-required", "A ticket is required")
    const ticket = tickets.find((item) => item.id === id)
    if (!ticket) fail("ticket-not-found", `Ticket ${id} was not found`, 404)
    return ticket
  }
  const roleFrom = (input) => {
    const role =
      input === "fe" ? "frontend" : input === "backend" ? "api" : input
    if (role && !roles.includes(role))
      fail("invalid-role", "Use api or frontend")
    return role
  }
  const json = (response, status, value) => {
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Ticketkit-Fixture": "1",
      "X-Content-Type-Options": "nosniff",
    })
    response.end(JSON.stringify({ schemaVersion: "1", ...value }))
  }
  const local = (value, host = false) => {
    try {
      const url = new URL(host ? `http://${value}` : value)
      return (
        url.protocol === "http:" &&
        ["127.0.0.1", "localhost", "::1"].includes(
          url.hostname.replace(/^\[|\]$/g, "")
        ) &&
        Number(url.port || 80) === actualPort &&
        !url.username &&
        !url.password &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash
      )
    } catch {
      return false
    }
  }
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1")
    requests.push({
      method: request.method,
      path: url.pathname,
      query: url.search,
      at: Date.now(),
    })
    try {
      if (request.method === "GET") {
        const route = url.pathname
        if (route === "/api/health")
          return json(response, 200, {
            ok: true,
            fixture: true,
            manager: { state: "ready", ready: true },
          })
        if (route === "/api/factory-map")
          return json(response, 200, { map: await loadFactoryMap(mapSource) })
        if (["/api/status", "/api/archived"].includes(route))
          return json(response, 200, {
            generatedAt: fixtureTime,
            observation: {
              state: "observed",
              observedAt: fixtureTime,
              ageMs: 2000,
            },
            dependencies: dependencies(),
            tickets: tickets
              .filter(
                (ticket) =>
                  Boolean(ticket.archived) === (route === "/api/archived")
              )
              .map(compact),
          })
        if (route === "/api/prune")
          return json(response, 200, {
            dryRun: true,
            candidates: [
              {
                id: "FIX-STALE-RECORD",
                root: "/fixture/missing",
                ports: { api: 5199, frontend: 3199 },
                reason: "worktree-missing",
              },
            ],
            removed: [],
          })
        if (route.startsWith("/api/")) {
          const ticket = ticketFrom(url.searchParams.get("ticket"))
          if (route === "/api/show")
            return json(response, 200, { generatedAt: fixtureTime, ticket })
          if (route === "/api/activity")
            return json(response, 200, fixtureActivity(ticket))
          if (route === "/api/close-preview")
            return json(response, 200, fixtureClose(ticket))
          if (route === "/api/deployments")
            return json(response, 200, deployments.get(ticket.id))
          if (route === "/api/check") {
            const role = roleFrom(url.searchParams.get("role"))
            if (!role)
              fail("invalid-role", "Application checks require api or frontend")
            return json(response, 200, {
              ticket: ticket.id,
              role,
              url: ticket.urls[role],
              checkedAt: fixtureTime,
              elapsedMs: 3,
              status: ticket.id === "FIX-FAILED" ? 503 : 200,
              ok: ticket.id !== "FIX-FAILED",
              detail:
                ticket.id === "FIX-FAILED"
                  ? "application returned a server error"
                  : null,
            })
          }
          if (route === "/api/logs") {
            const role = roleFrom(url.searchParams.get("role") || "api")
            const input = Number(url.searchParams.get("bytes") || 16384),
              max = Number.isInteger(input)
                ? Math.min(Math.max(input, 1), 16384)
                : 16384
            const full = `${ticket.id} ${role}: fixture live tail\nListening on the fixture port.\n`
            const content = Buffer.from(full).subarray(-max).toString()
            return json(response, 200, {
              ticket: ticket.id,
              role,
              content,
              bytes: Buffer.byteLength(full),
              returnedBytes: Buffer.byteLength(content),
              truncated: Buffer.byteLength(full) > max,
            })
          }
          return json(response, 404, {
            error: { code: "not-found", message: "UI route not found" },
          })
        }
        if (dashboardRoot) {
          const name = route === "/" ? "index.html" : route.slice(1)
          const allowed = control
            ? ["index.html", "app.js", "styles.css"].includes(name)
            : name === "index.html" ||
              name === "gallery.html" ||
              name.startsWith("assets/")
          const target = path.resolve(dashboardRoot, name)
          if (
            allowed &&
            target.startsWith(`${path.resolve(dashboardRoot)}${path.sep}`)
          ) {
            const body = await readFile(target)
            response.writeHead(200, {
              "Content-Type":
                types[path.extname(name)] || "application/octet-stream",
              "Content-Security-Policy": CSP,
              "Cache-Control": "no-store",
            })
            return response.end(body)
          }
        }
      }
      if (
        request.method === "POST" &&
        ["/api/action", "/api/open"].includes(url.pathname)
      ) {
        if (
          String(request.headers["content-type"] || "")
            .split(";", 1)[0]
            .trim()
            .toLowerCase() !== "application/json"
        )
          fail(
            "request-content-type-required",
            "Lifecycle requests must use application/json"
          )
        if (!local(request.headers.host, true))
          fail(
            "request-origin-refused",
            "Lifecycle requests must target this loopback dashboard"
          )
        if (request.headers.origin && !local(request.headers.origin))
          fail(
            "request-origin-refused",
            "Lifecycle requests must come from this loopback dashboard"
          )
        const chunks = []
        let size = 0
        for await (const chunk of request) {
          size += Buffer.byteLength(chunk)
          if (size > 65536)
            fail("request-too-large", "Request body exceeds 65536 bytes", 500)
          chunks.push(chunk)
        }
        let body
        try {
          body = chunks.length
            ? JSON.parse(Buffer.concat(chunks).toString())
            : {}
          if (!body || typeof body !== "object" || Array.isArray(body))
            throw new Error("JSON body must be an object")
        } catch (error) {
          fail(
            "invalid-request",
            `Request body was not valid JSON: ${error.message}`
          )
        }
        records.push({ path: url.pathname, body })
        if (recordFile)
          await appendFile(recordFile, `${JSON.stringify(records.at(-1))}\n`)
        await wait(delay)
        if (url.pathname === "/api/open") {
          const ticket = ticketFrom(body.ticket)
          if (!["ticket", "docs"].includes(body.link))
            fail(
              "invalid-link",
              "Only ticket notes and the docs folder can be opened locally"
            )
          return json(response, 200, {
            opened: true,
            ticket: ticket.id,
            link: body.link,
          })
        }
        const action = String(body.action || "").trim()
        if (!mutations.includes(action))
          fail(
            "invalid-request",
            action ? `Unknown UI action ${action}` : "An action is required"
          )
        if (action !== "start" && body.confirmed !== true)
          fail(
            "confirmation-required",
            `Confirm ${action} before changing the ticket`
          )
        if (action === "adopt" && !Array.isArray(body.expectedProcesses))
          fail(
            "confirmation-required",
            "Review the exact external process groups before adopting them"
          )
        if (action === "dependencies-start" || action === "dependencies-stop") {
          dependenciesUp = action === "dependencies-start"
          return json(response, 200, {
            action,
            settled: true,
            dependencies: dependencies(),
          })
        }
        if (action === "prune")
          return json(response, 200, {
            action,
            prune: {
              schemaVersion: "1",
              dryRun: false,
              candidates: [],
              removed: [{ id: "FIX-STALE-RECORD", root: "/fixture/missing" }],
            },
          })
        const ticket = ticketFrom(body.ticket),
          selectedRoles =
            body.role && action !== "start" ? [roleFrom(body.role)] : roles
        if (["start", "restart", "adopt"].includes(action)) {
          if (
            action === "adopt" &&
            JSON.stringify(body.expectedProcesses) !==
              JSON.stringify(ticket.unmanaged || [])
          )
            fail(
              "adoption-changed",
              "The external process snapshot changed",
              409
            )
          ticket.unmanaged = []
          for (const role of selectedRoles)
            if (ticket.roles[role]) {
              ticket.roles[role].state = "starting"
              ticket.roles[role].desired = "running"
              ticket.roles[role].listening = "waiting"
            }
          ticket.ready = false
          later(() => {
            for (const role of selectedRoles)
              if (ticket.roles[role]) {
                ticket.roles[role].state = "ready"
                ticket.roles[role].listening = "yes"
                ticket.roles[role].observedUrl = ticket.urls[role]
                ticket.roles[role].process = {
                  pid: 33000,
                  alive: true,
                  startedAt: new Date().toISOString(),
                }
              }
            ticket.ready = roles.every(
              (role) =>
                !ticket.roles[role] || ticket.roles[role].state === "ready"
            )
          }, 500)
        }
        if (action === "stop") {
          for (const role of selectedRoles)
            if (ticket.roles[role]) {
              ticket.roles[role].state = "stopped"
              ticket.roles[role].desired = "stopped"
              ticket.roles[role].listening = "no"
              ticket.roles[role].process = null
              delete ticket.roles[role].observedUrl
            }
          ticket.ready = false
        }
        if (action === "archive") {
          ticket.archived = true
          ticket.archivedAt = fixtureTime
        }
        if (action === "restore") ticket.archived = false
        if (action === "remove" || action === "close-workspace") {
          const preview = fixtureClose(ticket)
          if (
            action === "close-workspace" &&
            (preview.blockers.length ||
              (preview.needsAbandon && !body.abandonUnmerged))
          )
            fail("close-blocked", "Review the fixture close blockers", 500)
          tickets.splice(tickets.indexOf(ticket), 1)
          if (action === "close-workspace")
            return json(response, 200, {
              action,
              close: { ticket: ticket.id, archivePath: preview.archiveDir },
            })
        }
        if (action === "sync")
          return json(response, 200, {
            action,
            sync: {
              schemaVersion: "1",
              ticket: ticket.id,
              remote: "origin",
              baseRef: "staging",
              status: "merged",
              repos: ["backend", "frontend"].map((repo) => ({
                repo,
                branch: `ticket/${repo}`,
                status: repo === "backend" ? "merged" : "up-to-date",
                commit: "fixture-commit",
              })),
            },
          })
        if (action === "deploy" || action === "undeploy") {
          const value = deployments.get(ticket.id)
          if (value.job?.running)
            fail("deploy-in-progress", "A deploy job is running", 409)
          if (
            action === "undeploy" &&
            value.roles.frontend?.status !== "deployed"
          )
            fail(
              "not-deployed",
              `No deployed frontend is recorded for ${ticket.id}`,
              409
            )
          value.job = { running: true, command: action, startedAt: fixtureTime }
          later(() => {
            value.job.running = false
            for (const role of action === "undeploy" ? ["frontend"] : roles)
              value.roles[role] = {
                status: action === "undeploy" ? "removed" : "deployed",
                commit: "fixture-commit",
                updatedAt: fixtureTime,
                finishedAt: fixtureTime,
                url: "https://example.com/fixture-service",
                runUrl: "https://example.com/fixture-run",
              }
          }, 600)
          return json(response, 200, { action, job: value.job })
        }
        return json(response, 200, { action, ticket })
      }
      return json(response, 404, {
        error: { code: "not-found", message: "UI route not found" },
      })
    } catch (error) {
      if (!response.headersSent)
        json(response, error.status || 500, {
          error: {
            code: error.code || "runtime-error",
            message: error.message,
          },
        })
      else response.destroy()
    }
  })
  await new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", resolve)
  })
  actualPort = server.address().port
  return {
    url: `http://127.0.0.1:${actualPort}`,
    port: actualPort,
    records,
    requests,
    tickets,
    deployments,
    async close() {
      timers.forEach(clearTimeout)
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const fixture = await startFixture({
    port: Number(process.env.FIXTURE_PORT || 49322),
    dashboardRoot: process.env.FIXTURE_ASSETS,
    control: process.env.FIXTURE_CONTROL === "1",
    recordFile: process.env.FIXTURE_RECORD_FILE,
  })
  console.log(`Fixture daemon: ${fixture.url}`)
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      void fixture.close().then(() => process.exit())
    })
}
