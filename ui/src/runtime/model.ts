import {
  ROLES,
  ROLE_LABELS,
  type Ticket,
  type RoleName,
  type RuntimeRole,
  type Deployments,
  type DeployEntry,
  type RuntimeAction,
  type AppCheck,
  type Branch,
} from "./types"

export const ATTENTION_STATES = [
  "failed",
  "orphaned",
  "stale",
  "conflict",
  "unmanaged",
  "dependency-unavailable",
]

export function roleUrl(ticket: Ticket, roleName: RoleName) {
  return (
    ticket.roles?.[roleName]?.observedUrl || ticket.urls?.[roleName] || null
  )
}

export function listeningState(role?: RuntimeRole | null) {
  if (role?.listening) return role.listening
  if (role?.process?.alive === true && role?.observedUrl) return "yes"
  if (role?.observedUrl) return "external"
  if (["starting", "retrying", "stopping"].includes(role?.state || ""))
    return "waiting"
  return "no"
}

export function isServing(role?: RuntimeRole | null) {
  return ["yes", "external", "unknown"].includes(listeningState(role))
}

export function isActive(role?: RuntimeRole | null) {
  return (
    !!role &&
    !["stopped", "unavailable", "unmanaged"].includes(role.state || "")
  )
}

export function canStart(role?: RuntimeRole | null) {
  return (
    !!role &&
    (["stopped", "unavailable", "stale"].includes(role.state || "") ||
      role.desired === "stopped")
  )
}

export function roleRuntimeKey(ticket: Ticket, roleName: RoleName) {
  const role = ticket.roles?.[roleName]
  const process = role?.process
  const external = (ticket.unmanaged || [])
    .filter((item) => item.role === roleName)
    .map((item) => [
      item.pid || null,
      item.groupId || null,
      item.port || null,
      item.startedAt || null,
      item.cwd || null,
    ])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  return JSON.stringify([
    role?.state || null,
    process?.pid || null,
    process?.startedAt || null,
    external,
  ])
}

export function overallTicketState(ticket: Ticket) {
  if (ticket.archived) return "archived"
  if (ticket.unmanaged?.length) return "unmanaged"
  const roleStates: (string | null | undefined)[] = Object.values(
    ticket.roles || {}
  ).map((role) => role?.state)
  for (const value of [
    "failed",
    "orphaned",
    "stale",
    "conflict",
    "dependency-unavailable",
    "stopping",
  ]) {
    if (roleStates.includes(value)) return value
  }
  if (roleStates.includes("stopped") && roleStates.includes("ready"))
    return "partial"
  if (ticket.ready) return "ready"
  if (
    roleStates.every((value) =>
      ["stopped", "unavailable"].includes(value || "")
    )
  )
    return "stopped"
  return "starting"
}

export function stateRank(overall: string) {
  if (ATTENTION_STATES.includes(overall)) return 0
  if (["starting", "stopping"].includes(overall)) return 1
  return (
    ({ ready: 2, partial: 3, stopped: 4 } as Record<string, number>)[overall] ??
    5
  )
}

export function roleStateLabel(role?: RuntimeRole | null) {
  const labels: Record<string, string> = {
    ready: "Ready",
    starting: "Starting",
    retrying: "Retrying",
    stopped: "Stopped",
    stopping: "Stopping",
    failed: "Failed",
    unmanaged: "External",
    stale: "Stale",
    conflict: "Conflict",
    orphaned: "Orphaned",
    "dependency-unavailable": "Needs DB",
    unavailable: "Unavailable",
  }
  return (
    labels[role?.state || ""] ||
    String(role?.state || "unknown").replaceAll("-", " ")
  )
}

export function roleTone(role?: RuntimeRole | null) {
  if (!role) return "none"
  if (["stopped", "unavailable"].includes(role.state || "")) return "off"
  if (role.state === "ready" && listeningState(role) === "yes") return "ok"
  if (["failed", "orphaned", "stale", "conflict"].includes(role.state || ""))
    return "bad"
  if (
    [
      "starting",
      "retrying",
      "stopping",
      "unmanaged",
      "dependency-unavailable",
    ].includes(role.state || "")
  )
    return "warn"
  return "muted"
}

export function mainActionId(ticket: Ticket) {
  if (ticket.archived) return "restore"
  if (ticket.unmanaged?.length) return "adopt"
  const roles = ticket.roles || {}
  const failing = ROLES.find((roleName) => roleTone(roles[roleName]) === "bad")
  if (failing) return `logs-${failing}`
  const waiting = ROLES.find((roleName) => roleTone(roles[roleName]) === "warn")
  if (waiting) return `logs-${waiting}`
  if (ROLES.every((roleName) => !roles[roleName] || canStart(roles[roleName])))
    return "start"
  const stopped = ROLES.find((roleName) => canStart(roles[roleName]))
  if (stopped) return `start-${stopped}`
  return isServing(roles.frontend) ? "open-frontend" : "open-api"
}

export function roleNames(roles: string[]) {
  return roles.join(" and ")
}

// The deploy module's roles for a ticket: the roles it can deploy, then any
// other role with a record.
export function deployRoles(value?: Deployments) {
  return [
    ...new Set([
      ...(value?.configured || []),
      ...Object.keys(value?.roles || {}),
    ]),
  ]
}

// Deployed roles that undeploy deletes, and deployed roles it keeps.
export function undeployRoles(value?: Deployments) {
  const deployed = deployRoles(value).filter(
    (role) => value?.roles?.[role]?.status === "deployed"
  )
  const removable = value?.removable || []
  return {
    removed: deployed.filter((role) => removable.includes(role)),
    kept: deployed.filter((role) => !removable.includes(role)),
  }
}

export function deployActive(value?: Deployments) {
  return Boolean(
    value?.job?.running ||
    Object.values(value?.roles || {}).some(
      (entry) => entry.status === "deploying"
    )
  )
}

export function deployTone(entry: DeployEntry) {
  if (entry.status === "deployed")
    return entry.live && !entry.live.ok ? "bad" : "ok"
  if (entry.status === "deploying") return "warn"
  if (entry.status === "failed") return "bad"
  return "off"
}

export function deployStatusText(entry: DeployEntry) {
  if (entry.status === "deploying") return "Deploying…"
  if (entry.status === "failed")
    return `Failed ${timeAgo(entry.finishedAt || entry.updatedAt)}`
  if (entry.status === "removed")
    return `Deleted ${timeAgo(entry.finishedAt || entry.updatedAt)}`
  const parts = [
    `${String(entry.commit || "").slice(0, 9)} · ${timeAgo(entry.finishedAt || entry.updatedAt)}`,
  ]
  if (entry.live)
    parts.push(
      entry.live.ok
        ? `HTTP ${entry.live.status}`
        : `not responding${entry.live.status ? ` (HTTP ${entry.live.status})` : ""}`
    )
  const push = entry.latestPushRun
  if (push)
    parts.push(
      push.status === "completed"
        ? `push rebuild ${push.conclusion}`
        : "rebuilding after push"
    )
  return parts.join(" · ")
}

export function timeAgo(iso?: string | null) {
  const ms = Date.now() - Date.parse(iso || "")
  if (!Number.isFinite(ms)) return ""
  if (ms < 60_000) return "just now"
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)}h ago`
  return `${Math.round(ms / 86_400_000)}d ago`
}

export function shortUrl(url: string) {
  try {
    const parsed = new URL(url)
    return parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname
  } catch {
    return url || "—"
  }
}

export function visibleTickets(tickets: Ticket[], query = "") {
  const search = query.trim().toLowerCase()
  return tickets
    .map((ticket, index) => ({
      ticket,
      index,
      rank: stateRank(overallTicketState(ticket)),
      gate: ticket.factory?.tone === "gate" ? 0 : 1,
    }))
    .filter(({ ticket }) =>
      `${ticket.id} ${ticket.title || ""}`.toLowerCase().includes(search)
    )
    .sort((a, b) => a.gate - b.gate || a.rank - b.rank || a.index - b.index)
    .map(({ ticket }) => ticket)
}
export function invalidateApplicationChecks(
  checks: Map<string, AppCheck>,
  tickets: Ticket[]
) {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]))
  for (const [key, check] of checks) {
    const separator = key.lastIndexOf(":")
    const ticket = byId.get(key.slice(0, separator))
    if (
      !ticket ||
      check.runtimeKey !==
        roleRuntimeKey(ticket, key.slice(separator + 1) as RoleName)
    )
      checks.delete(key)
  }
}
export function branchStatusText(branch: Branch) {
  switch (branch.status) {
    case "merged":
      return `merged in #${branch.pr?.number}`
    case "no-changes":
      return "no changes beyond staging"
    case "changed-after-merge":
      return `${branch.commits ?? "some"} commit${branch.commits === 1 ? "" : "s"} after merged #${branch.pr?.number}`
    case "unmerged":
      return `not merged · ${branch.commits} commit${branch.commits === 1 ? "" : "s"}${branch.pr ? ` · #${branch.pr.number} open` : " · no PR"}`
    case "unknown":
      return `merge status unknown: ${branch.error}`
  }
}
export function ticketActions(
  ticket: Ticket,
  details?: Ticket,
  deploys?: Deployments
): RuntimeAction[] {
  const actions: RuntimeAction[] = []
  const add = (
    id: string,
    label: string,
    kind: RuntimeAction["kind"],
    extra: Partial<RuntimeAction> = {}
  ) => actions.push({ id, label, kind, ...extra })
  const lifecycle = (action: string, role?: RoleName) => ({
    body: {
      action,
      ticket: ticket.id,
      ...(role ? { role } : {}),
      confirmed: true as const,
    },
    success: `${({ start: "Start", stop: "Stop", restart: "Restart", archive: "Archive", restore: "Restore", "sync-staging": "Sync staging" } as Record<string, string>)[action]} requested for ${role ? `${ROLE_LABELS[role]} for ${ticket.id}` : ticket.id}`,
  })
  const logs = (role: RoleName) =>
    add(`logs-${role}`, `${ROLE_LABELS[role]} log`, "logs", { role })
  const close = () =>
    add("close", "Close workspace…", "dialog", { danger: true, modal: true })
  const remove = () =>
    add("remove", "Remove record…", "dialog", { danger: true, modal: true })
  if (ticket.archived) {
    add("restore", "Restore ticket", "mutation", lifecycle("restore"))
    ROLES.forEach(logs)
    close()
    remove()
    return actions
  }
  const roles = ticket.roles || {}
  if (ticket.unmanaged?.length)
    add("adopt", "Adopt external services…", "dialog", { modal: true })
  for (const role of ROLES) {
    const url = roleUrl(ticket, role)
    if (url && isServing(roles[role]))
      add(`open-${role}`, `Open ${ROLE_LABELS[role]}`, "url", {
        url,
        hint: shortUrl(url),
      })
  }
  const startable = ROLES.filter((role) => canStart(roles[role]))
  const active = ROLES.filter((role) => isActive(roles[role]))
  if (
    startable.length &&
    startable.length === ROLES.filter((role) => roles[role]).length
  )
    add("start", "Start ticket", "mutation", lifecycle("start"))
  else
    for (const role of startable)
      add(
        `start-${role}`,
        `Start ${ROLE_LABELS[role]}`,
        "mutation",
        lifecycle("start", role)
      )
  for (const role of ROLES) if (roles[role]) logs(role)
  if (active.length > 1)
    add("restart", "Restart ticket", "mutation", lifecycle("restart"))
  for (const role of active)
    add(
      `restart-${role}`,
      `Restart ${ROLE_LABELS[role]}`,
      "mutation",
      lifecycle("restart", role)
    )
  for (const role of ROLES)
    if (isActive(roles[role]) || roles[role]?.state === "unmanaged")
      add(`check-${role}`, `Check ${ROLE_LABELS[role]}`, "check", { role })
  const frontendUrl = roleUrl(ticket, "frontend")
  if (frontendUrl && isServing(roles.frontend))
    add("copy-frontend", "Copy frontend URL", "copy", { url: frontendUrl })
  if (details?.links?.linear)
    add("linear", "Linear issue", "url", { url: details.links.linear })
  if (details?.links?.ticket)
    add("notes", "Ticket notes", "local", { link: "ticket" })
  if (details?.links?.docs)
    add("docs", "Docs folder", "local", { link: "docs" })
  const deployBusy = !deploys || deployActive(deploys)
  const removed = undeployRoles(deploys).removed
  if (deploys?.enabled !== false)
    add(
      "deploy",
      deploys?.label ? `Deploy to ${deploys.label}` : "Deploy",
      "mutation",
      {
        body: { action: "deploy", ticket: ticket.id, confirmed: true },
        disabled: deployBusy,
      }
    )
  if (removed.length)
    add("undeploy", `Delete deployed ${roleNames(removed)}…`, "dialog", {
      danger: true,
      modal: true,
      disabled: deployBusy,
    })
  add("sync-staging", "Sync staging", "mutation", lifecycle("sync-staging"))
  add("archive", "Archive", "mutation", lifecycle("archive"))
  if (active.length > 1)
    add("stop", "Stop ticket", "mutation", {
      ...lifecycle("stop"),
      danger: true,
    })
  for (const role of active)
    add(`stop-${role}`, `Stop ${ROLE_LABELS[role]}`, "mutation", {
      ...lifecycle("stop", role),
      danger: true,
    })
  close()
  remove()
  const main = actions.find(
    (action) => action.id === mainActionId(ticket) && !action.disabled
  )
  return main ? [main, ...actions.filter((action) => action !== main)] : actions
}
