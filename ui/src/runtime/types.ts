import type { StationId, Tone } from "@/lib/model"

// A service name from the workspace config.
export type RoleName = string
export type RoleState =
  | "ready"
  | "starting"
  | "retrying"
  | "stopped"
  | "stopping"
  | "failed"
  | "unmanaged"
  | "stale"
  | "conflict"
  | "orphaned"
  | "dependency-unavailable"
  | "unavailable"
export type Listening = "yes" | "external" | "unknown" | "waiting" | "no"
export type Process = {
  pid: number
  groupId?: number
  cwd?: string
  startedAt?: string
  alive: boolean | null
}
export type Unmanaged = {
  role: RoleName
  pid: number
  groupId?: number
  port?: number
  addresses?: string[]
  cwd?: string
  startedAt?: string
  movesTo?: number
}
export type RuntimeRole = {
  label?: string
  state: RoleState | null
  desired: string | null
  next?: string | null
  observed?: string | null
  listening?: Listening
  process?: Process | null
  observedUrl?: string
  retry?: { count: number; max: number | null; nextAt?: string }
  orphaned?: unknown
  lastFailure?: { kind?: string; message?: string; at?: string }
  lastExit?: unknown
  log?: string
}
export type Observation =
  | { state: "observed"; observedAt: string; ageMs: number }
  | { state: "indeterminate"; reason?: string }
// One entry per configured dependency, keyed by its name.
export type Dependencies = { ok: boolean } & Record<
  string,
  boolean | { label?: string; reachable: boolean }
>
export type ThreadFacts =
  | { state: "unavailable"; reason: string }
  | { state: "not-found" }
  | {
      state: "found"
      archivedAt: string | null
      deletedAt: string | null
      openRequests: { kind: string; createdAt: string }[]
      requestsLimited: boolean
      latestTurn: {
        status: string
        startedAt: string | null
        completedAt: string | null
        working: boolean
      } | null
    }
export type Factory = {
  station: StationId | "unknown"
  passed: StationId[]
  tone: Tone
  rule: string
  toneRule: string
  fields: {
    product: string | null
    implementationPlan: string | null
    planReview: string | null
    status: string | null
    verified: string[]
    waitingOn: string | null
    next: string | null
  }
  workers: {
    threadId: string | null
    provider: string | null
    role: string | null
    name: string | null
    model: string | null
    launchedAt: string | null
    t3: ThreadFacts
  }[]
  sessionsLimited?: boolean
  environmentId: string | null
  database: { state: "available" } | { state: "unavailable"; reason: string }
  links: {
    source: string | null
    prs: string[]
    docs: { label: string; url: string }[]
  }
  evidence: { count: number | null; limited: boolean }
  sources: Record<
    string,
    {
      state: "available" | "missing" | "unavailable"
      reason?: string
      limited?: boolean
    }
  >
  pipeline?: Pipeline
}
export const PIPELINE_PHASES = [
  "current-state",
  "product",
  "technical-plan",
  "build",
  "ship",
  "done",
] as const
export type PipelinePhase = (typeof PIPELINE_PHASES)[number]
// Step 0 to 2 is the planning step; 3 means the plan is locked.
export type Pipeline = {
  step: 0 | 1 | 2 | 3
  parts: string[]
  pr: "none" | "open" | "merged"
  // The phases the daemon has seen. A first entry only says the ticket was already there.
  history: { phase: PipelinePhase; at: string; first?: boolean }[]
}
export type PhaseGroup = "plan" | "build" | "ship"
export const ACTIVITY_COUNTS = [
  "commands",
  "edits",
  "tools",
  "web",
  "you",
  "errors",
  "questions",
  "agents",
] as const
export type Boundary = {
  at: string
  approximate: boolean
  source: "observed" | "plan-review" | "lock-date" | "pr-link"
}
export type AgentRun = {
  title: string | null
  model: string | null
  status: string
  startedAt: string | null
  completedAt: string | null
}
export type PhaseActivity = {
  state: "active" | "done" | "not-started"
  from: string | null
  to: string | null
  approximate: boolean
  source: Boundary["source"] | null
  // All activity sits in Build because the phase times are unknown.
  whole?: boolean
  recorded: boolean
  workingMs: number
  counts: Record<(typeof ACTIVITY_COUNTS)[number], number>
  runs: AgentRun[]
  lastAt: string | null
}
export type Activity = {
  schemaVersion: "1"
  ticket: string
  generatedAt: string
  database: { state: "available" } | { state: "unavailable"; reason: string }
  limited: boolean
  boundaries: { build: Boundary | null; ship: Boundary | null }
  phases: Record<PhaseGroup, PhaseActivity>
}
export type Ticket = {
  factory?: Factory
  schemaVersion?: "1"
  id: string
  title?: string
  baseRef?: string
  ready: boolean
  ports?: Record<RoleName, number | null>
  urls?: Record<RoleName, string | null>
  // Every configured service, in start order.
  roles: Record<RoleName, RuntimeRole | null>
  unmanaged?: Unmanaged[]
  archived?: boolean
  archivedAt?: string | null
  archivedReason?: string | null
  dependencies?: Dependencies
  observation?: Observation
  updatedAt?: string
  root?: string | null
  worktrees?: Record<string, string | null>
  links?: Partial<Record<"source" | "ticket" | "docs", string>>
}
export type Status = {
  schemaVersion: "1"
  generatedAt: string
  observation?: Observation
  dependencies?: Dependencies
  tickets: Ticket[]
}
export type Show = { schemaVersion: "1"; generatedAt: string; ticket: Ticket }
export type Log = {
  schemaVersion: "1"
  ticket: string
  role: RoleName
  content: string
  bytes: number
  returnedBytes: number
  truncated: boolean
}
export type PruneCandidate = {
  id: string
  title?: string
  root?: string
  ports?: Ticket["ports"]
  reason?: string
}
export type Prune = {
  schemaVersion: "1"
  dryRun: boolean
  candidates: PruneCandidate[]
  removed: { id: string; root?: string }[]
}
export type AppCheck = {
  schemaVersion: "1"
  ticket: string
  role: RoleName
  url: string
  checkedAt: string
  elapsedMs: number
  status?: number
  ok: boolean
  detail?: string | null
  runtimeKey?: string | null
}
export type DeployEntry = {
  status: "deployed" | "deploying" | "failed" | "removed"
  commit?: string
  finishedAt?: string
  updatedAt?: string
  startedAt?: string
  repository?: string
  branch?: string
  workflow?: string
  service?: string
  runId?: number
  check?: { ok: boolean; status?: number; pairedApi?: boolean | null }
  error?: string | null
  url?: string
  runUrl?: string
  live?: {
    ok: boolean
    status?: number
    pairedApi?: boolean | null
    detail?: string
  }
  latestPushRun?: { status: string; conclusion?: string }
}
export type DeployJob = {
  running: boolean
  command: string
  startedAt: string
  flags?: string[]
  pid?: number
  finishedAt?: string | null
  exitCode?: number | null
  logFile?: string
  error?: { code?: string; message?: string; runUrl?: string | null } | null
}
export type Deployments = {
  schemaVersion?: "1"
  ticket?: string
  enabled?: boolean
  label?: string
  removable?: string[]
  configured?: string[]
  roles?: Record<string, DeployEntry>
  job?: DeployJob | null
  error?: string
}
export type Branch = {
  // Null for the workspace state file.
  repo: string | null
  branch: string
  status:
    "merged" | "no-changes" | "changed-after-merge" | "unmerged" | "unknown"
  commits?: number | null
  pr?: { number: number; url?: string }
  error?: string
  // `<remote>/<base_ref>` for a branch with no changes.
  base?: string
}
export type ClosePreview = {
  schemaVersion?: "1"
  root?: string
  ticket: string
  archiveDir: string
  branches: Branch[]
  blockers: string[]
  servicesToStop: boolean
  plan: string[]
  needsAbandon: boolean
}
export type Sync = {
  schemaVersion?: "1"
  ticket: string
  remote: string
  baseRef: string
  status: string
  repos: {
    repo: string
    branch: string
    status: string
    commit?: string
    fetchedCommit?: string
    conflictFiles?: string[]
    files?: string[]
  }[]
}
export type MutationBody = {
  action: string
  ticket?: string
  role?: RoleName
  confirmed: true
  expectedProcesses?: Unmanaged[]
  abandonUnmerged?: boolean
}
export type ActionResult = {
  schemaVersion: "1"
  action: string
  ticket?: Ticket
  sync?: Sync
  job?: DeployJob
  prune?: Prune
  close?: { ticket: string; archivePath?: string }
}
export type ErrorPayload = {
  schemaVersion?: "1"
  error: { code: string; message: string; details?: { sync?: Sync } }
}
export type RuntimeAction = {
  id: string
  label: string
  kind: "mutation" | "url" | "logs" | "check" | "copy" | "local" | "dialog"
  danger?: boolean
  modal?: boolean
  disabled?: boolean
  hint?: string
  body?: MutationBody
  url?: string
  role?: RoleName
  link?: "ticket" | "docs"
  success?: string
}
