// Shapes the dashboard reads from `ticketkit status --json` and the ticket journal.

export type Tone = "run" | "ready" | "gate" | "stop" | "idle"

export const STATIONS = [
  { id: "workspace", name: "Workspace" },
  { id: "current-state", name: "Current state" },
  { id: "product", name: "Product" },
  { id: "technical-plan", name: "Technical plan" },
  { id: "build", name: "Build and verify" },
  { id: "delivery", name: "Delivery" },
  { id: "close", name: "Close" },
] as const

export type StationId = (typeof STATIONS)[number]["id"]

export type StationProgress = {
  station: StationId
  tone: Tone
  // Times a later station sent the run back to an earlier one.
  returns?: number
}

export type Ticket = {
  id: string
  title: string
  progress: StationProgress | "done" | "not started"
  // ISO 8601. RelativeTime formats it.
  updatedAt: string
  threadUrl?: string
}

export type Service = {
  name: string
  port: number
  tone: Tone
  word?: string
  url?: string
  detail?: string
}

export type LogLine = {
  time: string
  level: "info" | "warn" | "error"
  text: string
}

export type Chapter = {
  station: StationId
  tone: Tone
  word?: string
  // ISO 8601.
  started: string
  duration?: string
  summary: string
  evidence?: { label: string; href: string }[]
  sentBackTo?: StationId
  // What the station did, one line each. Folded under the label.
  steps?: { label: string; items: string[] }
}

export function stationName(id: StationId) {
  return STATIONS.find((s) => s.id === id)!.name
}

export function stationIndex(id: StationId) {
  return STATIONS.findIndex((s) => s.id === id)
}

// The one tone a ticket shows, used for marks, filters, and groups.
export function ticketTone(ticket: Ticket): Tone {
  const { progress } = ticket
  if (progress === "done") return "ready"
  if (progress === "not started") return "idle"
  return progress.tone
}
