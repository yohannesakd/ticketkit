import {
  STATIONS,
  stationName,
  type Ticket as ProgressTicket,
} from "@/lib/model"
import {
  ACTIVITY_COUNTS,
  PIPELINE_PHASES,
  type Activity,
  type Boundary,
  type Factory,
  type PhaseActivity,
  type Pipeline,
  type ThreadFacts,
  type Ticket,
} from "./types"

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
const string = (value: unknown): value is string => typeof value === "string"
const nullable = (value: unknown) => value === null || string(value)
const strings = (value: unknown) => Array.isArray(value) && value.every(string)
const station = (value: unknown) => STATIONS.some((item) => item.id === value)
const count = (value: unknown) =>
  Number.isSafeInteger(value) && Number(value) >= 0
const url = (value: unknown, protocols: string[]) => {
  if (!string(value)) return false
  try {
    return protocols.includes(new URL(value).protocol)
  } catch {
    return false
  }
}
function thread(value: unknown): value is ThreadFacts {
  if (!object(value)) return false
  if (value.state === "not-found") return true
  if (value.state === "unavailable") return string(value.reason)
  return (
    value.state === "found" &&
    nullable(value.archivedAt) &&
    nullable(value.deletedAt) &&
    typeof value.requestsLimited === "boolean" &&
    Array.isArray(value.openRequests) &&
    value.openRequests.length <= 100 &&
    value.openRequests.every(
      (request) =>
        object(request) && string(request.kind) && string(request.createdAt)
    ) &&
    (value.latestTurn === null ||
      (object(value.latestTurn) &&
        string(value.latestTurn.status) &&
        nullable(value.latestTurn.startedAt) &&
        nullable(value.latestTurn.completedAt) &&
        typeof value.latestTurn.working === "boolean"))
  )
}
export function isFactory(value: unknown): value is Factory {
  if (
    !object(value) ||
    !object(value.fields) ||
    !object(value.links) ||
    !object(value.evidence) ||
    !object(value.database) ||
    !object(value.sources)
  )
    return false
  const fields = value.fields
  return (
    (value.station === "unknown" || station(value.station)) &&
    Array.isArray(value.passed) &&
    value.passed.every(station) &&
    string(value.tone) &&
    ["run", "ready", "gate", "stop", "idle"].includes(value.tone) &&
    string(value.rule) &&
    string(value.toneRule) &&
    [
      "product",
      "implementationPlan",
      "planReview",
      "status",
      "waitingOn",
      "next",
    ].every((key) => nullable(fields[key])) &&
    strings(value.fields.verified) &&
    Array.isArray(value.workers) &&
    value.workers.length <= 128 &&
    value.workers.every(
      (worker) =>
        object(worker) &&
        ["threadId", "provider", "role", "name", "model", "launchedAt"].every(
          (key) => nullable(worker[key])
        ) &&
        thread(worker.t3)
    ) &&
    nullable(value.environmentId) &&
    (value.sessionsLimited === undefined ||
      typeof value.sessionsLimited === "boolean") &&
    (value.database.state === "available" ||
      (value.database.state === "unavailable" &&
        string(value.database.reason))) &&
    (value.links.source === null ||
      url(value.links.source, ["https:", "http:"])) &&
    Array.isArray(value.links.prs) &&
    value.links.prs.every((link) => url(link, ["https:", "http:"])) &&
    Array.isArray(value.links.docs) &&
    value.links.docs.length <= 100 &&
    value.links.docs.every(
      (link) => object(link) && string(link.label) && url(link.url, ["file:"])
    ) &&
    (value.evidence.count === null || count(value.evidence.count)) &&
    typeof value.evidence.limited === "boolean" &&
    Object.values(value.sources).every(
      (source) =>
        object(source) &&
        string(source.state) &&
        ["available", "missing", "unavailable"].includes(source.state) &&
        (source.reason === undefined || string(source.reason)) &&
        (source.limited === undefined || typeof source.limited === "boolean")
    )
  )
}
const time = (value: unknown) =>
  string(value) && !Number.isNaN(Date.parse(value))
const nullableTime = (value: unknown) => value === null || time(value)
export function isPipeline(value: unknown): value is Pipeline {
  return (
    object(value) &&
    [0, 1, 2, 3].includes(value.step as number) &&
    strings(value.parts) &&
    (value.parts as string[]).length <= 24 &&
    ["none", "open", "merged"].includes(value.pr as string) &&
    Array.isArray(value.history) &&
    value.history.length <= 32 &&
    value.history.every(
      (entry) =>
        object(entry) &&
        PIPELINE_PHASES.includes(
          entry.phase as Pipeline["history"][0]["phase"]
        ) &&
        time(entry.at) &&
        (entry.first === undefined || entry.first === true)
    )
  )
}
// A damaged pipeline drops only the pipeline; the rest of the factory stays.
export function validateFactoryTicket(ticket: Ticket): Ticket {
  if (ticket.factory === undefined) return ticket
  if (!isFactory(ticket.factory)) {
    const result = { ...ticket }
    delete result.factory
    return result
  }
  if (
    ticket.factory.pipeline === undefined ||
    isPipeline(ticket.factory.pipeline)
  )
    return ticket
  const factory = { ...ticket.factory }
  delete factory.pipeline
  return { ...ticket, factory }
}
const boundary = (value: unknown): value is Boundary | null =>
  value === null ||
  (object(value) &&
    time(value.at) &&
    typeof value.approximate === "boolean" &&
    ["observed", "plan-review", "lock-date", "pr-link"].includes(
      value.source as string
    ))
function phaseActivity(value: unknown): value is PhaseActivity {
  return (
    object(value) &&
    ["active", "done", "not-started"].includes(value.state as string) &&
    nullableTime(value.from) &&
    nullableTime(value.to) &&
    typeof value.approximate === "boolean" &&
    (value.whole === undefined || value.whole === true) &&
    typeof value.recorded === "boolean" &&
    Number.isFinite(value.workingMs) &&
    Number(value.workingMs) >= 0 &&
    object(value.counts) &&
    ACTIVITY_COUNTS.every((key) =>
      count((value.counts as Record<string, unknown>)[key])
    ) &&
    Array.isArray(value.runs) &&
    value.runs.length <= 60 &&
    value.runs.every(
      (run) =>
        object(run) &&
        nullable(run.title) &&
        nullable(run.model) &&
        string(run.status) &&
        nullableTime(run.startedAt) &&
        nullableTime(run.completedAt)
    ) &&
    nullable(value.lastAt)
  )
}
export function isActivity(value: unknown): value is Activity {
  return (
    object(value) &&
    string(value.ticket) &&
    time(value.generatedAt) &&
    object(value.database) &&
    (value.database.state === "available" ||
      (value.database.state === "unavailable" &&
        string(value.database.reason))) &&
    typeof value.limited === "boolean" &&
    object(value.boundaries) &&
    boundary(value.boundaries.build) &&
    boundary(value.boundaries.ship) &&
    object(value.phases) &&
    phaseActivity(value.phases.plan) &&
    phaseActivity(value.phases.build) &&
    phaseActivity(value.phases.ship)
  )
}
export function factoryProgress(factory: Factory): ProgressTicket["progress"] {
  return factory.station === "unknown"
    ? "not started"
    : { station: factory.station, tone: factory.tone }
}
export function factoryStation(factory: Factory) {
  return factory.station === "unknown"
    ? "Unknown"
    : stationName(factory.station)
}
export const factoryWord = {
  gate: "Needs you",
  run: "Working",
  ready: "Done",
  stop: "Stopped",
  idle: "Idle",
}
