export const fixtureTime = "2026-10-28T12:00:00.000Z"
export const states = [
  "ready",
  "stopped",
  "partial",
  "failed",
  "retrying",
  "dependency-unavailable",
  "starting",
  "stopping",
  "orphaned",
  "stale",
  "conflict",
  "unmanaged",
  "unavailable",
  "deploying",
  "deployed",
  "deploy-failed",
  "deploy-removed",
  "close-blocked",
  "close-abandon",
  "close-unknown",
  "api-only",
  "frontend-only",
]
export function fixtureTicket(state, index = 0) {
  const id = `FIX-${state.toUpperCase()}`
  const role = (name, roleState) => ({
    label: { api: "API", frontend: "Frontend" }[name],
    state: roleState,
    desired: ["stopped", "unavailable"].includes(roleState)
      ? "stopped"
      : "running",
    next: "none",
    observed: roleState === "ready" ? "running" : "stopped",
    listening:
      roleState === "ready"
        ? "yes"
        : roleState === "unmanaged"
          ? "external"
          : ["starting", "retrying", "stopping"].includes(roleState)
            ? "waiting"
            : "no",
    ...(["ready", "unmanaged"].includes(roleState)
      ? {
          observedUrl: `http://127.0.0.1:${name === "api" ? 5100 + index : 3100 + index}`,
        }
      : {}),
    process: ["stopped", "unavailable", "unmanaged"].includes(roleState)
      ? null
      : {
          pid: 11000 + index * 2 + (name === "api" ? 0 : 1),
          groupId: 11000 + index * 2,
          startedAt: fixtureTime,
          cwd: `/fixture/${id}/${name}`,
          alive: roleState === "ready",
        },
    retry: {
      count: ["retrying", "failed"].includes(roleState) ? 2 : 0,
      max: 3,
    },
    ...([
      "failed",
      "retrying",
      "dependency-unavailable",
      "orphaned",
      "stale",
      "conflict",
    ].includes(roleState)
      ? {
          lastFailure: {
            kind: roleState,
            message: `${name} fixture failure`,
            at: fixtureTime,
          },
        }
      : {}),
  })
  const special = [
    "deploying",
    "deployed",
    "deploy-failed",
    "deploy-removed",
    "close-blocked",
    "close-abandon",
    "close-unknown",
    "api-only",
    "frontend-only",
    "archived",
  ].includes(state)
  const ticket = {
    schemaVersion: "1",
    id,
    title: `${state[0].toUpperCase()}${state.slice(1)} fixture ticket`,
    ready: special || state === "ready",
    ports: { api: 5100 + index, frontend: 3100 + index },
    urls: {
      api: `http://127.0.0.1:${5100 + index}`,
      frontend: `http://127.0.0.1:${3100 + index}`,
    },
    roles: {
      api: role(
        "api",
        state === "partial" ? "ready" : special ? "ready" : state
      ),
      frontend: role(
        "frontend",
        state === "partial" ? "stopped" : special ? "ready" : state
      ),
    },
    updatedAt: fixtureTime,
    root: `/fixture/${id}`,
    worktrees: {
      backend: `/fixture/${id}/backend`,
      frontend: `/fixture/${id}/frontend`,
    },
    links: {
      linear: `https://linear.app/example/issue/${id}`,
      ticket: `file:///fixture/${id}/ticket.md`,
      docs: `file:///fixture/${id}/docs`,
    },
  }
  if (state === "unmanaged")
    ticket.unmanaged = ["api", "frontend"].map((name, n) => ({
      role: name,
      pid: 22000 + n,
      groupId: 22000 + n,
      port: ticket.ports[name],
      addresses: [`127.0.0.1:${ticket.ports[name]}`],
      cwd: `/fixture/${id}/${name}`,
      startedAt: fixtureTime,
    }))
  if (state === "archived") {
    ticket.archived = true
    ticket.archivedAt = fixtureTime
  }
  if (state === "api-only") ticket.roles.frontend = null
  if (state === "frontend-only") ticket.roles.api = null
  ticket.ready = Object.values(ticket.roles).every((role) =>
    ["ready", "unavailable"].includes(role?.state)
  )
  const factory = fixtureFactory(state, id)
  if (factory) ticket.factory = factory
  return ticket
}
export function fixtureDeployments(ticket) {
  const entry = (status) => ({
    status,
    commit: "0123456789abcdef",
    updatedAt: fixtureTime,
    finishedAt: fixtureTime,
    url: "https://example.com/fixture-service",
    runUrl: "https://example.com/fixture-run",
    ...(status === "deployed"
      ? {
          live: { ok: true, status: 200 },
          latestPushRun: { status: "completed", conclusion: "success" },
        }
      : {}),
  })
  const status =
    ticket.id === "FIX-DEPLOYING"
      ? "deploying"
      : ticket.id === "FIX-DEPLOYED"
        ? "deployed"
        : ticket.id === "FIX-DEPLOY-FAILED"
          ? "failed"
          : ticket.id === "FIX-DEPLOY-REMOVED"
            ? "removed"
            : null
  return {
    schemaVersion: "1",
    ticket: ticket.id,
    enabled: true,
    label: "Preview",
    removable: ["frontend"],
    configured: ["api", "frontend"].filter((role) => ticket.roles[role]),
    roles: status ? { api: entry(status), frontend: entry(status) } : {},
    job:
      status === "deploying"
        ? { running: true, command: "deploy", startedAt: fixtureTime }
        : status === "failed"
          ? {
              running: false,
              command: "deploy",
              startedAt: fixtureTime,
              error: {
                code: "fixture-deploy-failed",
                message: "The fixture build failed.",
                runUrl: "https://example.com/fixture-run",
              },
            }
          : null,
  }
}
export function fixtureClose(ticket) {
  return {
    ticket: ticket.id,
    archiveDir: `/fixture/archive/${ticket.id}`,
    branches: [
      {
        repo: "backend",
        branch: "ticket/api",
        status: ticket.id.endsWith("UNKNOWN")
          ? "unknown"
          : ticket.id.endsWith("ABANDON")
            ? "changed-after-merge"
            : "merged",
        commits: 1,
        pr: { number: 123, url: "https://example.com/pull/123" },
        ...(ticket.id.endsWith("UNKNOWN")
          ? { error: "Fixture status unavailable" }
          : {}),
      },
      {
        repo: "frontend",
        branch: "ticket/frontend",
        status: ticket.id.endsWith("ABANDON") ? "unmerged" : "no-changes",
        commits: 2,
      },
    ],
    blockers: ticket.id.endsWith("BLOCKED")
      ? ["A fixture process uses the workspace."]
      : [],
    servicesToStop: Object.values(ticket.roles).some(
      (role) => role && role.state === "ready"
    ),
    plan: [
      "Archive the ticket records.",
      "Remove the ticket worktrees.",
      "Keep the source branches.",
    ],
    needsAbandon:
      ticket.id.endsWith("ABANDON") || ticket.id.endsWith("UNKNOWN"),
  }
}

const factoryStations = [
  "workspace",
  "current-state",
  "product",
  "technical-plan",
  "build",
  "delivery",
  "close",
]
export function fixtureFactory(state, id) {
  if (state === "stale") return undefined
  const samples = {
    starting: ["workspace", "run"],
    stopped: ["current-state", "idle"],
    "dependency-unavailable": ["product", "gate"],
    retrying: ["technical-plan", "gate"],
    partial: ["build", "run"],
    failed: ["build", "stop"],
    ready: ["delivery", "ready"],
    stopping: ["close", "ready"],
    orphaned: ["unknown", "idle"],
  }
  const [station, tone] = samples[state] || ["delivery", "idle"]
  const unavailable = state === "conflict"
  const request = state === "retrying"
  const threadId = `fixture-thread-${id}`
  return {
    station,
    passed: factoryStations.slice(
      0,
      Math.max(0, factoryStations.indexOf(station))
    ),
    tone,
    rule: station === "unknown" ? "unmatched" : "fixture-record",
    toneRule: request
      ? "open-request"
      : tone === "gate"
        ? "waiting-on"
        : "fixture-signal",
    fields: {
      product: "locked (fixture)",
      implementationPlan: "locked (fixture)",
      planReview: "passed (fixture)",
      status:
        station === "unknown"
          ? "Unrecognized fixture status"
          : `${station} fixture status`,
      verified: ["Fixture verification recorded"],
      waitingOn:
        state === "dependency-unavailable"
          ? "Product approval from the user"
          : "none",
      next: "Review the recorded evidence",
    },
    workers: [
      {
        threadId,
        provider: "fixture",
        role: "primary-worker",
        name: "Fixture worker",
        model: "fixture-model",
        launchedAt: fixtureTime,
        t3: unavailable
          ? { state: "unavailable", reason: "Fixture database is unavailable" }
          : {
              state: "found",
              archivedAt: null,
              deletedAt: null,
              openRequests: request
                ? [{ kind: "user_input", createdAt: fixtureTime }]
                : [],
              requestsLimited: false,
              latestTurn: {
                status:
                  tone === "run"
                    ? "running"
                    : tone === "stop"
                      ? "failed"
                      : "completed",
                startedAt: fixtureTime,
                completedAt: tone === "run" ? null : fixtureTime,
                working: tone === "run",
              },
            },
      },
    ],
    sessionsLimited: false,
    environmentId: "fixture-environment",
    database: unavailable
      ? { state: "unavailable", reason: "Fixture database is unavailable" }
      : { state: "available" },
    links: {
      linear: `https://linear.app/example/issue/${id}`,
      prs: ["https://github.com/example-org/api-service/pull/123"],
      docs: [
        {
          label: "docs/discussion.md",
          url: `file:///fixture/${id}/docs/discussion.md`,
        },
        {
          label: "docs/qa-plan.md",
          url: `file:///fixture/${id}/docs/qa-plan.md`,
        },
      ],
    },
    evidence: { count: 4, limited: false },
    sources: {
      workspace: { state: "available" },
      discussion: { state: "available" },
    },
    pipeline: fixturePipeline(station),
  }
}
const fixtureParts = ["Schema and API", "Picker UI", "Close checks"]
function fixturePipeline(station) {
  const step = { "current-state": 0, product: 1, "technical-plan": 2 }[station]
  if (step !== undefined || ["workspace", "unknown"].includes(station))
    return {
      step: step ?? 0,
      parts: [],
      pr: "none",
      history: [
        { phase: "current-state", at: "2026-10-27T09:00:00.000Z", first: true },
        ...(step ? [{ phase: "product", at: "2026-10-27T15:00:00.000Z" }] : []),
      ],
    }
  const pr =
    station === "close" ? "merged" : station === "delivery" ? "open" : "none"
  return {
    step: 3,
    parts: fixtureParts,
    pr,
    history: [
      { phase: "technical-plan", at: "2026-10-26T10:00:00.000Z", first: true },
      { phase: "build", at: "2026-10-27T11:00:00.000Z" },
      ...(pr !== "none"
        ? [{ phase: "ship", at: "2026-10-28T09:00:00.000Z" }]
        : []),
      ...(pr === "merged"
        ? [{ phase: "done", at: "2026-10-28T11:00:00.000Z" }]
        : []),
    ],
  }
}
const noCounts = {
  commands: 0,
  edits: 0,
  tools: 0,
  web: 0,
  you: 0,
  errors: 0,
  questions: 0,
  agents: 0,
}
function fixturePhase(state, from, to, counts, runs, extra = {}) {
  return {
    state,
    from,
    to,
    approximate: false,
    source: from || to ? "observed" : null,
    recorded: true,
    workingMs: (counts.commands ?? 0) * 60_000,
    counts: { ...noCounts, ...counts },
    runs,
    lastAt: to,
    ...extra,
  }
}
// Activity as GET /api/activity returns it, split at the fixture history times.
export function fixtureActivity(ticket) {
  const pipeline = ticket.factory?.pipeline
  const build = pipeline?.step === 3 ? "2026-10-27T11:00:00.000Z" : null
  const ship =
    pipeline && pipeline.pr !== "none" ? "2026-10-28T09:00:00.000Z" : null
  const run = (title, startedAt, minutes) => ({
    title,
    model: "fixture-model",
    status: "completed",
    startedAt,
    completedAt: new Date(
      Date.parse(startedAt) + minutes * 60_000
    ).toISOString(),
  })
  const planRuns = [
    run(`${ticket.id} plan review round 1`, "2026-10-27T09:30:00.000Z", 9),
    run(`${ticket.id} plan review round 2`, "2026-10-27T10:30:00.000Z", 6),
  ]
  const buildRuns = [
    run(`${ticket.id} slice review part 1`, "2026-10-27T14:00:00.000Z", 12),
    run(null, "2026-10-27T16:00:00.000Z", 3),
    run(`${ticket.id} final review`, "2026-10-28T08:00:00.000Z", 18),
  ]
  return {
    schemaVersion: "1",
    ticket: ticket.id,
    generatedAt: fixtureTime,
    database: { state: "available" },
    limited: false,
    boundaries: {
      build: build
        ? { at: build, approximate: false, source: "observed" }
        : null,
      ship: ship ? { at: ship, approximate: false, source: "observed" } : null,
    },
    phases: {
      plan: fixturePhase(
        build ? "done" : "active",
        null,
        build,
        { commands: 42, edits: 6, tools: 9, you: 3, agents: 2 },
        planRuns
      ),
      build: build
        ? fixturePhase(
            ship ? "done" : "active",
            build,
            ship,
            {
              commands: 318,
              edits: 27,
              tools: 41,
              you: 8,
              errors: 1,
              agents: 3,
            },
            buildRuns
          )
        : fixturePhase("not-started", null, null, {}, [], { recorded: false }),
      ship: ship
        ? fixturePhase(
            pipeline.pr === "merged" ? "done" : "active",
            ship,
            null,
            { commands: 12, you: 1 },
            []
          )
        : fixturePhase("not-started", null, null, {}, [], { recorded: false }),
    },
  }
}
