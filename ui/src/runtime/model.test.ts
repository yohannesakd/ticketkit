import { describe, expect, it } from "vitest"
import type { Branch, RoleState, Ticket } from "./types"
import {
  branchStatusText,
  canStart,
  deployActive,
  undeployRoles,
  deployRoles,
  deployStatusText,
  deployTone,
  invalidateApplicationChecks,
  isActive,
  isServing,
  listeningState,
  mainActionId,
  overallTicketState,
  roleRuntimeKey,
  roleStateLabel,
  roleTone,
  roleUrl,
  stateRank,
  ticketActions,
  unreachable,
  visibleTickets,
} from "./model"
const ticket = (
  api: RoleState = "ready",
  frontend: RoleState = api
): Ticket => ({
  id: "FIX",
  title: "Searchable title",
  ready:
    ["ready", "unavailable"].includes(api) &&
    ["ready", "unavailable"].includes(frontend),
  roles: {
    api: {
      state: api,
      desired: api === "stopped" ? "stopped" : "running",
      listening: api === "ready" ? "yes" : "no",
    },
    frontend: {
      state: frontend,
      desired: frontend === "stopped" ? "stopped" : "running",
      listening: frontend === "ready" ? "yes" : "no",
    },
  },
  urls: { api: "http://localhost:5100", frontend: "http://localhost:3100" },
})
const cases: [RoleState, string, string, boolean, boolean, string][] = [
  ["ready", "Ready", "ok", true, false, "ready"],
  ["stopped", "Stopped", "off", false, true, "stopped"],
  ["unavailable", "Unavailable", "off", false, true, "ready"],
  ["starting", "Starting", "warn", true, false, "starting"],
  ["retrying", "Retrying", "warn", true, false, "starting"],
  ["stopping", "Stopping", "warn", true, false, "stopping"],
  ["failed", "Failed", "bad", true, false, "failed"],
  ["orphaned", "Orphaned", "bad", true, false, "orphaned"],
  ["stale", "Stale", "bad", true, true, "stale"],
  ["conflict", "Conflict", "bad", true, false, "conflict"],
  ["unmanaged", "External", "warn", false, false, "starting"],
  [
    "dependency-unavailable",
    "Needs DB",
    "warn",
    true,
    false,
    "dependency-unavailable",
  ],
]
describe.each(["api", "frontend"])("%s role", (role) => {
  it.each(cases)(
    "preserves %s state semantics",
    (state, label, tone, active, start, overall) => {
      const value = ticket(state),
        runtime = value.roles[role]
      expect(roleStateLabel(runtime)).toBe(label)
      expect(roleTone(runtime)).toBe(tone)
      expect(isActive(runtime)).toBe(active)
      expect(canStart(runtime)).toBe(start)
      expect(overallTicketState(value)).toBe(overall)
      expect(mainActionId(value)).toBe(
        ["warn", "bad"].includes(tone)
          ? "logs-api"
          : start
            ? "start"
            : "open-frontend"
      )
      const actions = ticketActions(value, undefined, {})
      expect(actions[0].id).toBe(mainActionId(value))
      expect(new Set(actions.map((action) => action.id)).size).toBe(
        actions.length
      )
      const oneRole =
        role === "api" ? ticket(state, "ready") : ticket("ready", state)
      const oneMain = ["warn", "bad"].includes(tone)
        ? `logs-${role}`
        : start
          ? `start-${role}`
          : "open-frontend"
      expect(mainActionId(oneRole)).toBe(oneMain)
      expect(ticketActions(oneRole, undefined, {})[0].id).toBe(oneMain)
      for (const action of actions.filter((action) => action.body))
        expect(action.body).toMatchObject({ ticket: "FIX", confirmed: true })
    }
  )
})
it("preserves listener fallbacks and observed URLs", () => {
  expect(listeningState({ state: "starting", desired: "running" })).toBe(
    "waiting"
  )
  expect(
    listeningState({
      state: "ready",
      desired: "running",
      process: { pid: 1, alive: true },
      observedUrl: "http://localhost",
    })
  ).toBe("yes")
  expect(
    listeningState({
      state: "unmanaged",
      desired: null,
      observedUrl: "http://localhost",
    })
  ).toBe("external")
  expect(
    isServing({ state: "ready", desired: "running", listening: "unknown" })
  ).toBe(true)
  expect(isServing(undefined)).toBe(false)
  expect(roleTone(undefined)).toBe("none")
  const value = ticket()
  value.roles.api!.observedUrl = "http://localhost:9999"
  expect(roleUrl(value, "api")).toBe("http://localhost:9999")
})
it("preserves partial, archived, and external action contracts", () => {
  const partial = ticket("ready", "stopped")
  expect(overallTicketState(partial)).toBe("partial")
  expect(mainActionId(partial)).toBe("start-frontend")
  expect(
    ticketActions(partial, undefined, {}).map((action) => action.id)
  ).toEqual([
    "start-frontend",
    "open-api",
    "logs-api",
    "logs-frontend",
    "restart-api",
    "check-api",
    "deploy",
    "sync",
    "archive",
    "stop-api",
    "close",
    "remove",
  ])
  const archived = { ...partial, archived: true }
  expect(overallTicketState(archived)).toBe("archived")
  expect(mainActionId(archived)).toBe("restore")
  expect(ticketActions(archived).map((action) => action.id)).toEqual([
    "restore",
    "logs-api",
    "logs-frontend",
    "close",
    "remove",
  ])
  const external = {
    ...ticket("unmanaged"),
    unmanaged: [{ role: "api" as const, pid: 1 }],
  }
  expect(mainActionId(external)).toBe("adopt")
  expect(overallTicketState(external)).toBe("unmanaged")
  expect(ticketActions(external, undefined, {})[0]).toMatchObject({
    id: "adopt",
    modal: true,
  })
})
it("acts on each configured service by its name and label", () => {
  const serving = (label?: string) => ({
    label,
    state: "ready" as const,
    desired: "running",
    listening: "yes" as const,
  })
  const three: Ticket = {
    id: "FIX",
    ready: false,
    roles: {
      db: serving("Database"),
      worker: { state: "stopped", desired: "stopped", listening: "no" },
      web: serving("Website"),
    },
    urls: { db: "http://localhost:4000", web: "http://localhost:3000" },
  }
  expect(mainActionId(three)).toBe("start-worker")
  const ids = ticketActions(three, undefined, {}).map((action) => [
    action.id,
    action.label,
  ])
  expect(ids.slice(0, 7)).toEqual([
    ["start-worker", "Start worker"],
    ["open-db", "Open Database"],
    ["open-web", "Open Website"],
    ["logs-db", "Database log"],
    ["logs-worker", "worker log"],
    ["logs-web", "Website log"],
    ["restart", "Restart ticket"],
  ])
  expect(ids).toContainEqual(["copy-web", "Copy Website URL"])
  three.roles.worker = { state: "ready", desired: "running", listening: "no" }
  expect(mainActionId(three)).toBe("open-web")
  three.roles.web = { state: "ready", desired: "running", listening: "no" }
  expect(mainActionId(three)).toBe("open-db")
  expect(
    ticketActions(three, undefined, {}).some(
      (action) => action.id === "copy-db"
    )
  ).toBe(false)
  const one: Ticket = {
    id: "ONE",
    ready: true,
    roles: { app: serving() },
    urls: { app: "http://localhost:3000" },
  }
  expect(ticketActions(one, undefined, {}).map((action) => action.id)).toEqual([
    "open-app",
    "logs-app",
    "restart-app",
    "check-app",
    "copy-app",
    "deploy",
    "sync",
    "archive",
    "stop-app",
    "close",
    "remove",
  ])
})
it("keeps stable attention ordering and searches titles", () => {
  const values = [
    ticket("stopped"),
    ticket("ready"),
    ticket("failed"),
    ticket("conflict"),
    ticket("starting"),
    ticket("ready", "stopped"),
  ].map((value, i) => ({ ...value, id: `FIX-${i}` }))
  expect(visibleTickets(values).map((value) => value.id)).toEqual([
    "FIX-2",
    "FIX-3",
    "FIX-4",
    "FIX-1",
    "FIX-5",
    "FIX-0",
  ])
  expect(visibleTickets(values, " searchable ")).toHaveLength(6)
  expect(visibleTickets(values, "fix-3")).toHaveLength(1)
  expect(stateRank("archived")).toBe(5)
})
it("invalidates checks by state, PID, start time, and external groups", () => {
  const value = ticket()
  value.roles.api!.process = { pid: 10, alive: true, startedAt: "a" }
  const key = roleRuntimeKey(value, "api")
  const checks = new Map([
    [
      "FIX:api",
      {
        schemaVersion: "1" as const,
        ticket: "FIX",
        role: "api" as const,
        url: "",
        checkedAt: "",
        elapsedMs: 1,
        ok: true,
        runtimeKey: key,
      },
    ],
  ])
  invalidateApplicationChecks(checks, [value])
  expect(checks.size).toBe(1)
  value.roles.api!.process.pid = 11
  invalidateApplicationChecks(checks, [value])
  expect(checks.size).toBe(0)
  value.unmanaged = [
    { role: "api", pid: 1 },
    { role: "api", pid: 2 },
  ]
  const before = roleRuntimeKey(value, "api")
  value.unmanaged.reverse()
  expect(roleRuntimeKey(value, "api")).toBe(before)
  value.unmanaged[0].port = 3
  expect(roleRuntimeKey(value, "api")).not.toBe(before)
  value.roles.api!.process.startedAt = "b"
  expect(roleRuntimeKey(value, "api")).not.toBe(key)
})
it("preserves deploy availability and text", () => {
  const value = ticket()
  expect(
    ticketActions(value).find((action) => action.id === "deploy")?.disabled
  ).toBe(true)
  expect(
    deployActive({ job: { running: true, command: "deploy", startedAt: "" } })
  ).toBe(true)
  expect(deployActive({ roles: { api: { status: "deploying" } } })).toBe(true)
  const deployed = {
    label: "Preview",
    removable: ["frontend" as const],
    roles: {
      api: { status: "deployed" as const },
      frontend: { status: "deployed" as const },
    },
  }
  expect(
    ticketActions(value, undefined, deployed).find(
      (action) => action.id === "undeploy"
    )
  ).toMatchObject({
    label: "Delete deployed frontend…",
    modal: true,
    danger: true,
    disabled: false,
  })
  expect(undeployRoles(deployed)).toEqual({
    removed: ["frontend"],
    kept: ["api"],
  })
  // The deploy module names its roles; they need not match the services.
  expect(
    deployRoles({ configured: ["web"], roles: { docs: { status: "removed" } } })
  ).toEqual(["web", "docs"])
  expect(
    ticketActions(value, undefined, deployed).find(
      (action) => action.id === "deploy"
    )?.label
  ).toBe("Deploy to Preview")
  expect(
    ticketActions(value, undefined, { enabled: false, roles: {} }).some(
      (action) => action.id.endsWith("deploy")
    )
  ).toBe(false)
  expect(
    deployTone({ status: "deployed", live: { ok: false, status: 500 } })
  ).toBe("bad")
  expect(deployTone({ status: "removed" })).toBe("off")
  expect(deployStatusText({ status: "deploying" })).toBe("Deploying…")
  expect(
    deployStatusText({
      status: "deployed",
      commit: "123456789abc",
      finishedAt: new Date().toISOString(),
      live: { ok: true, status: 200 },
      latestPushRun: { status: "completed", conclusion: "success" },
    })
  ).toBe("123456789 · just now · HTTP 200 · push rebuild success")
  expect(
    deployStatusText({ status: "failed", finishedAt: new Date().toISOString() })
  ).toBe("Failed just now")
  expect(
    deployStatusText({
      status: "removed",
      finishedAt: new Date().toISOString(),
    })
  ).toBe("Deleted just now")
})
it.each<[Branch["status"], string]>([
  ["merged", "merged in #1"],
  ["no-changes", "no changes beyond upstream/main"],
  ["changed-after-merge", "1 commit after merged #1"],
  ["unmerged", "not merged · 1 commit · #1 open"],
  ["unknown", "merge status unknown: offline"],
])("preserves %s branch text", (status, expected) => {
  expect(
    branchStatusText({
      repo: "backend",
      branch: "feature",
      status,
      commits: 1,
      pr: { number: 1 },
      error: "offline",
      base: "upstream/main",
    })
  ).toBe(expected)
})
it("names the sync action after the ticket base branch", () => {
  const sync = (ticket: Ticket) =>
    ticketActions(ticket, undefined, {}).find((action) => action.id === "sync")
      ?.label
  expect(sync({ ...ticket(), baseRef: "develop" })).toBe("Sync develop")
  expect(sync(ticket())).toBe("Sync base branch")
})
it("names the unreachable dependencies by their configured labels", () => {
  expect(
    unreachable({
      ok: false,
      store: { label: "Postgres", reachable: false },
      cache: { reachable: false },
      queue: { label: "Queue", reachable: true },
    })
  ).toEqual(["Postgres", "cache"])
})
