import { client, errorText, RequestError } from "./client"
import {
  deployActive,
  invalidateApplicationChecks,
  roleRuntimeKey,
  serviceLabel,
  visibleTickets,
} from "./model"
import type {
  AppCheck,
  Deployments,
  Log,
  MutationBody,
  RoleName,
  Status,
  Ticket,
} from "./types"

export type Mode =
  { type: "preview" } | { type: "logs"; ticket: string; role: RoleName }
type Snapshot = {
  status: Status | null
  error: string | null
  view: "active" | "archived"
  query: string
  selected: string | null
  mode: Mode
  details: Map<string, Ticket>
  deployments: Map<string, Deployments>
  checks: Map<string, AppCheck>
  busy: Set<string>
  log: Log | null
  logNote: string
  logError: string | null
}
export class RuntimeStore {
  snapshot: Snapshot = {
    status: null,
    error: null,
    view: "active",
    query: "",
    selected: null,
    mode: { type: "preview" },
    details: new Map(),
    deployments: new Map(),
    checks: new Map(),
    busy: new Set(),
    log: null,
    logNote: "Opening live tail…",
    logError: null,
  }
  private listeners = new Set<() => void>()
  private statusTimer?: ReturnType<typeof setInterval>
  private selectTimer?: ReturnType<typeof setTimeout>
  private deployTimer?: ReturnType<typeof setTimeout>
  private logTimer?: ReturnType<typeof setTimeout>
  private refreshPromise?: Promise<void>
  private generation = 0
  private selectionVersion = 0
  private logRequest = 0
  private notify: (message: string, bad?: boolean) => void
  constructor(notify: (message: string, bad?: boolean) => void) {
    this.notify = notify
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  getSnapshot = () => this.snapshot
  private update(value: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...value }
    this.listeners.forEach((listener) => listener())
  }
  start() {
    void this.refresh()
    this.statusTimer = setInterval(() => {
      void this.refresh()
    }, 5000)
    return () => {
      this.generation++
      this.selectionVersion++
      this.stopLogs()
      clearTimeout(this.selectTimer)
      clearTimeout(this.deployTimer)
      clearInterval(this.statusTimer)
      this.refreshPromise = undefined
    }
  }
  tickets() {
    return visibleTickets(
      this.snapshot.status?.tickets || [],
      this.snapshot.query
    )
  }
  ticket() {
    return this.tickets().find((ticket) => ticket.id === this.snapshot.selected)
  }
  private ensureSelection() {
    const tickets = this.tickets()
    if (tickets.some((ticket) => ticket.id === this.snapshot.selected))
      return false
    this.update({ selected: tickets[0]?.id || null })
    return true
  }
  refresh = () => {
    if (this.refreshPromise) return this.refreshPromise
    const generation = this.generation
    const promise = client
      .status(this.snapshot.view === "archived")
      .then((status) => {
        if (generation !== this.generation) return
        const checks = new Map(this.snapshot.checks)
        invalidateApplicationChecks(checks, status.tickets)
        this.update({ status, error: null, checks })
      })
      .catch((error) => {
        if (generation === this.generation)
          this.update({ error: `Runtime daemon unavailable: ${error.message}` })
      })
      .finally(() => {
        if (this.refreshPromise === promise) this.refreshPromise = undefined
        if (generation === this.generation && this.ensureSelection())
          this.loadSelected()
      })
    this.refreshPromise = promise
    return promise
  }
  setView(view: Snapshot["view"]) {
    if (view === this.snapshot.view) return
    this.generation++
    this.refreshPromise = undefined
    this.stopLogs()
    this.update({
      view,
      query: "",
      status: null,
      selected: null,
      details: new Map(),
      mode: { type: "preview" },
    })
    this.loadSelected()
    void this.refresh()
  }
  setQuery(query: string) {
    this.stopLogs()
    this.update({ query, mode: { type: "preview" } })
    if (this.ensureSelection()) this.loadSelected()
  }
  select(selected: string) {
    if (selected === this.snapshot.selected) return
    this.stopLogs()
    this.update({ selected, mode: { type: "preview" } })
    this.loadSelected()
  }
  move(delta: number) {
    const tickets = this.tickets()
    if (!tickets.length) return
    const index = tickets.findIndex(
      (ticket) => ticket.id === this.snapshot.selected
    )
    this.select(
      tickets[Math.min(tickets.length - 1, Math.max(0, index + delta))].id
    )
  }
  private loadSelected() {
    clearTimeout(this.selectTimer)
    clearTimeout(this.deployTimer)
    const version = ++this.selectionVersion
    const ticket = this.ticket()
    if (!ticket) return
    this.selectTimer = setTimeout(() => {
      void client
        .show(ticket.id)
        .then((value) => {
          if (version === this.selectionVersion)
            this.update({
              details: new Map(this.snapshot.details).set(
                ticket.id,
                value.ticket
              ),
            })
        })
        .catch(() => {
          if (version === this.selectionVersion) {
            const details = new Map(this.snapshot.details)
            details.delete(ticket.id)
            this.update({ details })
          }
        })
      if (!ticket.archived)
        void this.loadDeployments(ticket.id).then(() => {
          if (version === this.selectionVersion)
            return this.loadDeployments(ticket.id, true)
        })
    }, 150)
  }
  async loadDeployments(ticket: string, live = false) {
    clearTimeout(this.deployTimer)
    const version = this.selectionVersion
    const wasActive = deployActive(this.snapshot.deployments.get(ticket))
    let value: Deployments
    try {
      value = await client.deployments(ticket, live)
    } catch (error) {
      value = { error: error instanceof Error ? error.message : String(error) }
    }
    if (version !== this.selectionVersion || this.ticket()?.id !== ticket)
      return
    this.update({
      deployments: new Map(this.snapshot.deployments).set(ticket, value),
    })
    const active = deployActive(value)
    if (active || wasActive)
      this.deployTimer = setTimeout(() => {
        void this.loadDeployments(ticket, !active)
      }, 5000)
  }
  async check(ticket: string, role: RoleName) {
    try {
      const result = await client.check(ticket, role)
      const current = this.snapshot.status?.tickets.find(
        (item) => item.id === ticket
      )
      result.runtimeKey = current ? roleRuntimeKey(current, role) : null
      this.update({
        checks: new Map(this.snapshot.checks).set(`${ticket}:${role}`, result),
      })
      this.notify(
        `${current ? serviceLabel(current, role) : role} check: ${result.status ? `HTTP ${result.status}` : result.detail}`,
        !result.ok
      )
    } catch (error) {
      this.notify(error instanceof Error ? error.message : String(error), true)
    }
  }
  async mutate(body: MutationBody, message: string) {
    try {
      const result = await client.action(body)
      this.update({ checks: new Map() })
      if (body.action === "sync") {
        const sync = result.sync
        const changed =
          sync?.repos
            .filter((item) => item.status === "merged")
            .map((item) => `${item.repo} (${item.branch})`) || []
        const unchanged =
          sync?.repos
            .filter((item) => item.status === "up-to-date")
            .map((item) => `${item.repo} (${item.branch})`) || []
        this.notify(
          sync?.status === "up-to-date"
            ? `${sync.ticket}: ${sync.remote}/${sync.baseRef} is already up to date`
            : `${sync?.ticket}: ${sync?.remote}/${sync?.baseRef} merged into ${changed.join(" and ") || unchanged.join(" and ")}`
        )
      } else this.notify(message)
      if (body.action === "restore") {
        this.setView("active")
        this.update({ selected: body.ticket || null })
        this.loadSelected()
      }
      await this.refresh()
      return true
    } catch (error) {
      const sync =
        error instanceof RequestError
          ? error.payload?.error.details?.sync
          : null
      const conflicts = (sync?.repos || [])
        .filter(
          (item) =>
            (item.status === "conflict" && item.conflictFiles?.length) ||
            item.files?.length
        )
        .map(
          (item) =>
            `${item.repo}: ${(item.conflictFiles || item.files || []).slice(0, 4).join(", ")}`
        )
      this.notify(
        `${errorText(error)}${conflicts.length ? ` (${conflicts.join(" · ")})` : ""}`,
        true
      )
      await this.refresh()
      return false
    }
  }
  async deploy(ticket: string, action: "deploy" | "undeploy") {
    try {
      await client.action({ action, ticket, confirmed: true })
      this.notify(
        action === "deploy"
          ? `Deploy started for ${ticket}`
          : `Deleting the ${ticket} frontend`
      )
    } catch (error) {
      this.notify(errorText(error), true)
    }
    await this.loadDeployments(ticket)
  }
  async busy(
    ticket: string,
    action: string,
    run: () => Promise<unknown> | unknown
  ) {
    const key = `${ticket}:${action}`
    if (this.snapshot.busy.has(key)) return
    this.update({ busy: new Set(this.snapshot.busy).add(key) })
    try {
      await run()
    } finally {
      const busy = new Set(this.snapshot.busy)
      busy.delete(key)
      this.update({ busy })
    }
  }
  private stopLogs() {
    clearTimeout(this.logTimer)
    this.logRequest++
  }
  back() {
    this.stopLogs()
    this.update({ mode: { type: "preview" } })
  }
  openLogs(ticket: string, role: RoleName) {
    this.stopLogs()
    this.update({
      mode: { type: "logs", ticket, role },
      log: null,
      logError: null,
      logNote: "Opening live tail…",
    })
    void this.refreshLog(true)
  }
  private async refreshLog(initial = false) {
    const mode = this.snapshot.mode
    if (mode.type !== "logs") return
    const request = ++this.logRequest
    try {
      const log = await client.logs(mode.ticket, mode.role)
      if (request !== this.logRequest) return
      this.update({
        log,
        logError: null,
        logNote: `Live tail · ${log.truncated ? "latest " : ""}${log.returnedBytes ?? log.bytes} bytes`,
      })
    } catch (error) {
      if (request !== this.logRequest) return
      this.update({
        logNote: "Live tail · refresh failed; retrying",
        ...(initial
          ? { logError: error instanceof Error ? error.message : String(error) }
          : {}),
      })
    }
    if (request === this.logRequest)
      this.logTimer = setTimeout(() => {
        void this.refreshLog()
      }, 1500)
  }
}
