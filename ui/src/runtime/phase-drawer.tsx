import * as React from "react"

import { formatAbsolute, formatDuration } from "@/lib/time"
import { client, errorText } from "./client"
import type { Activity, Factory, PhaseActivity, PhaseGroup } from "./types"

const REFRESH_MS = 15_000
const RUNS_SHOWN = 8
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" })

const SOURCE: Record<string, string> = {
  "plan-review": "after the last plan review",
  "lock-date": "at the end of the day the plan was locked",
  "pr-link": "when T3 first linked the PR",
}

// The activity of one phase, read on open and refreshed while open.
function useActivity(ticket: string) {
  const [value, setValue] = React.useState<Activity | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    let current = true
    const read = () =>
      client.activity(ticket).then(
        (next) => {
          if (!current) return
          setValue(next)
          setError(null)
        },
        (failure) => current && setError(errorText(failure))
      )
    read()
    const id = setInterval(read, REFRESH_MS)
    return () => {
      current = false
      clearInterval(id)
    }
  }, [ticket])
  return { value, error }
}

function Counts({ phase }: { phase: PhaseActivity }) {
  const { counts } = phase
  const parts = [
    phase.workingMs > 0 && `${formatDuration(phase.workingMs)} agent time`,
    counts.commands > 0 && `${counts.commands.toLocaleString("en")} commands`,
    counts.edits > 0 && `${counts.edits.toLocaleString("en")} edits`,
    counts.tools > 0 && `${counts.tools.toLocaleString("en")} tools`,
    counts.you > 0 &&
      `${counts.you} ${counts.you === 1 ? "message" : "messages"} from you`,
    counts.errors > 0 &&
      `${counts.errors} ${counts.errors === 1 ? "error" : "errors"}`,
  ].filter(Boolean)
  return (
    <p className="text-small text-ink-2">
      {parts.length ? parts.join(" · ") : "No agent activity recorded."}
    </p>
  )
}

function Runs({ runs }: { runs: PhaseActivity["runs"] }) {
  if (!runs.length) return null
  const shown = runs.slice(-RUNS_SHOWN).reverse()
  return (
    <ol aria-label="Agent runs" className="grid gap-1">
      {shown.map((run, index) => (
        <li
          key={`${run.startedAt}:${index}`}
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-small"
        >
          <span className="min-w-0 truncate" title={run.title ?? undefined}>
            {run.title ?? <span className="text-ink-3">Untitled run</span>}
            {run.model && <span className="text-ink-3"> · {run.model}</span>}
          </span>
          <span className="font-mono text-label text-ink-3">
            {run.startedAt && run.completedAt
              ? formatDuration(
                  Date.parse(run.completedAt) - Date.parse(run.startedAt)
                )
              : run.status}
            {run.startedAt && ` · ${day.format(new Date(run.startedAt))}`}
          </span>
        </li>
      ))}
      {runs.length > RUNS_SHOWN && (
        <li className="text-small text-ink-3">
          {runs.length - RUNS_SHOWN} earlier runs
        </li>
      )}
    </ol>
  )
}

function Window({ phase }: { phase: PhaseActivity }) {
  if (phase.whole)
    return (
      <p className="text-small text-ink-3">
        The phase times are not recorded, so this shows all activity.
      </p>
    )
  if (!phase.from || !phase.approximate || !phase.source) return null
  return (
    <p className="text-small text-ink-3">
      From {formatAbsolute(phase.from)}, approximate: {SOURCE[phase.source]}.
    </p>
  )
}

function ActivityPart({
  group,
  activity,
  error,
}: {
  group: PhaseGroup
  activity: Activity | null
  error: string | null
}) {
  if (!activity)
    return (
      <p className="text-small text-ink-3">
        {error ? `Could not read activity: ${error}` : "Reading activity…"}
      </p>
    )
  if (activity.database.state === "unavailable")
    return (
      <p className="text-small text-ink-3">
        T3 is unavailable: {activity.database.reason}
      </p>
    )
  const phase = activity.phases[group]
  if (phase.state === "not-started")
    return <p className="text-small text-ink-3">Not started.</p>
  if (!phase.recorded)
    return (
      <p className="text-small text-ink-3">
        The start of this phase is not recorded. Its activity shows under Build.
      </p>
    )
  return (
    <div className="grid gap-2">
      <Counts phase={phase} />
      <Runs runs={phase.runs} />
      <Window phase={phase} />
      {activity.limited && (
        <p className="text-small text-ink-3">
          Shows the most recent activity only.
        </p>
      )}
      {error && (
        <p className="text-small text-ink-3">Could not refresh: {error}</p>
      )}
    </div>
  )
}

function Record({ label, value }: { label: string; value: string | null }) {
  if (!value) return null
  return (
    <p className="text-small break-words">
      <span className="text-ink-2">{label}: </span>
      {value}
    </p>
  )
}

// The records the ticket keeps for the phase. They come from the ticket notes.
function Records({ group, factory }: { group: PhaseGroup; factory: Factory }) {
  const { fields, links } = factory
  if (group === "plan")
    return (
      <div className="grid gap-1">
        <Record label="Product" value={fields.product} />
        <Record label="Technical plan" value={fields.implementationPlan} />
        <Record label="Plan review" value={fields.planReview} />
      </div>
    )
  if (group === "build") {
    const parts = factory.pipeline?.parts ?? []
    return (
      <div className="grid gap-1">
        {parts.length > 0 && (
          <ol aria-label="Build parts" className="grid gap-0.5 text-small">
            {parts.map((part, index) => (
              <li key={index} className="flex min-w-0 gap-2">
                <span className="font-mono text-ink-3">{index + 1}</span>
                <span className="min-w-0 truncate" title={part}>
                  {part}
                </span>
              </li>
            ))}
          </ol>
        )}
        {fields.verified.map((value, index) => (
          <Record key={index} label="Verified" value={value} />
        ))}
      </div>
    )
  }
  return (
    <div className="grid gap-1">
      <Record label="Status" value={fields.status} />
      {links.prs.length === 0 && (
        <p className="text-small text-ink-3">No PR recorded.</p>
      )}
    </div>
  )
}

export function PhaseDrawer({
  id,
  ticket,
  group,
  factory,
}: {
  id: string
  ticket: string
  group: PhaseGroup
  factory: Factory
}) {
  const { value, error } = useActivity(ticket)
  return (
    <div
      id={id}
      role="region"
      aria-label={`${group[0].toUpperCase()}${group.slice(1)} phase`}
      className="grid gap-3 rounded-lg bg-sunken px-3 py-2.5"
    >
      <Records group={group} factory={factory} />
      <ActivityPart group={group} activity={value} error={error} />
    </div>
  )
}
