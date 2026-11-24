import {
  type Ticket,
  type RoleName,
  type RuntimeRole,
  type Deployments,
  type DeployEntry,
  type RuntimeAction,
  type AppCheck,
  type Branch,
  type Dependencies,
} from "./types"

export const ATTENTION_STATES = [
  "failed",
  "orphaned",
  "stale",
  "conflict",
  "unmanaged",
  "dependency-unavailable",
]

// The configured services of a ticket, in start order.
// The configured labels of the dependencies that do not accept connections.
export function unreachable(dependencies: Dependencies) {
  return Object.entries(dependencies).flatMap(([name, entry]) =>
    typeof entry === "object" && !entry.reachable ? [entry.label ?? name] : []
  )
}
export function serviceNames(ticket: Ticket) {
  return Object.keys(ticket.roles || {})
}

export function serviceLabel(ticket: Ticket, roleName: RoleName) {
  return ticket.roles?.[roleName]?.label || roleName
}

// The last service in start order usually faces the user, so the dashboard
// opens the last serving service and copies the URL of the last service.
export function openService(ticket: Ticket) {
  const names = serviceNames(ticket)
  return names.findLast((name) => isServing(ticket.roles[name])) ?? names[0]
}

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
  const names = serviceNames(ticket)
  const failing = names.find((roleName) => roleTone(roles[roleName]) === "bad")
  if (failing) return `logs-${failing}`
  const waiting = names.find((roleName) => roleTone(roles[roleName]) === "warn")
  if (waiting) return `logs-${waiting}`
  if (names.every((roleName) => !roles[roleName] || canStart(roles[roleName])))
    return "start"
  const stopped = names.find((roleName) => canStart(roles[roleName]))
  if (stopped) return `start-${stopped}`
  return `open-${openService(ticket)}`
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
      check.runtimeKey !== roleRuntimeKey(ticket, key.slice(separator + 1))
    )
      checks.delete(key)
  }
}
export function branchStatusText(branch: Branch) {
  switch (branch.status) {
    case "merged":
      return `merged in #${branch.pr?.number}`
    case "no-changes":
      return `no changes beyond ${branch.base ?? "the base branch"}`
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
  const names = serviceNames(ticket)
  const label = (role: RoleName) => serviceLabel(ticket, role)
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
    success: `${({ start: "Start", stop: "Stop", restart: "Restart", archive: "Archive", restore: "Restore", sync: "Sync" } as Record<string, string>)[action]} requested for ${role ? `${label(role)} for ${ticket.id}` : ticket.id}`,
  })
  const logs = (role: RoleName) =>
    add(`logs-${role}`, `${label(role)} log`, "logs", { role })
  const close = () =>
    add("close", "Close workspace…", "dialog", { danger: true, modal: true })
  const remove = () =>
    add("remove", "Remove record…", "dialog", { danger: true, modal: true })
  if (ticket.archived) {
    add("restore", "Restore ticket", "mutation", lifecycle("restore"))
    names.forEach(logs)
    close()
    remove()
    return actions
  }
  const roles = ticket.roles || {}
  if (ticket.unmanaged?.length)
    add("adopt", "Adopt external services…", "dialog", { modal: true })
  for (const role of names) {
    const url = roleUrl(ticket, role)
    if (url && isServing(roles[role]))
      add(`open-${role}`, `Open ${label(role)}`, "url", {
        url,
        hint: shortUrl(url),
      })
  }
  const startable = names.filter((role) => canStart(roles[role]))
  const active = names.filter((role) => isActive(roles[role]))
  if (
    startable.length &&
    startable.length === names.filter((role) => roles[role]).length
  )
    add("start", "Start ticket", "mutation", lifecycle("start"))
  else
    for (const role of startable)
      add(
        `start-${role}`,
        `Start ${label(role)}`,
        "mutation",
        lifecycle("start", role)
      )
  for (const role of names) if (roles[role]) logs(role)
  if (active.length > 1)
    add("restart", "Restart ticket", "mutation", lifecycle("restart"))
  for (const role of active)
    add(
      `restart-${role}`,
      `Restart ${label(role)}`,
      "mutation",
      lifecycle("restart", role)
    )
  for (const role of names)
    if (isActive(roles[role]) || roles[role]?.state === "unmanaged")
      add(`check-${role}`, `Check ${label(role)}`, "check", { role })
  const last = names.at(-1)
  const lastUrl = last && roleUrl(ticket, last)
  if (last && lastUrl && isServing(roles[last]))
    add(`copy-${last}`, `Copy ${label(last)} URL`, "copy", { url: lastUrl })
  if (details?.links?.source)
    add("source", "Ticket source", "url", { url: details.links.source })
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
  add(
    "sync",
    ticket.baseRef ? `Sync ${ticket.baseRef}` : "Sync base branch",
    "mutation",
    lifecycle("sync")
  )
  add("archive", "Archive", "mutation", lifecycle("archive"))
  if (active.length > 1)
    add("stop", "Stop ticket", "mutation", {
      ...lifecycle("stop"),
      danger: true,
    })
  for (const role of active)
    add(`stop-${role}`, `Stop ${label(role)}`, "mutation", {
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
