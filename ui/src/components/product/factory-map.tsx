import {
  CheckIcon,
  ChevronDownIcon,
  GitPullRequestIcon,
  HammerIcon,
  RulerIcon,
  type LucideIcon,
} from "lucide-react"

import * as React from "react"

import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { StationId, Tone } from "@/lib/model"
import { cn } from "@/lib/utils"

type Phase =
  "current-state" | "product" | "technical-plan" | "build" | "ship" | "done"

export type PipelineGroup = "plan" | "build" | "ship"
export type PipelineValue = {
  // 0 to 2 is the planning step; 3 means the plan is locked.
  step: number
  parts: string[]
  pr: "none" | "open" | "merged"
  history: { phase: Phase; at: string; first?: boolean }[]
}
export type FactoryMapValue = {
  station: StationId | "unknown"
  tone: Tone
  pipeline?: PipelineValue
  // Registered worker sessions.
  sessions: number
}

// The stages a ticket passes, in order. Each row of the map belongs to one stage.
// The runtime checks factory-map.json rows against these keys.
export const STAGES = [
  { key: "workspace", name: "Workspace", phase: null },
  { key: "current-state", name: "Current state", phase: "current-state" },
  { key: "product", name: "Product", phase: "product" },
  { key: "technical-plan", name: "Technical plan", phase: "technical-plan" },
  { key: "build", name: "Build and verify", phase: "build" },
  { key: "ship", name: "PR and CI", phase: "ship" },
  { key: "merged", name: "Merged", phase: "done" },
  { key: "closed", name: "Closed", phase: null },
] as const

// The stage the records place the ticket in, or -1 when no rule matched.
// Only the recorded station and pipeline decide it, so earlier stages count as passed
// in the same sense as the station list: no record proves each gate on its own.
export function factoryStage({
  station,
  pipeline,
}: Pick<FactoryMapValue, "station" | "pipeline">) {
  if (station === "unknown") return -1
  if (station === "close") return 7
  if (pipeline?.pr === "merged") return 6
  if (station === "delivery" || pipeline?.pr === "open") return 5
  if (station === "workspace") return 0
  if (pipeline) return pipeline.step + 1
  return (
    ["current-state", "product", "technical-plan", "build"].indexOf(station) + 1
  )
}

// The map the runtime reads from factory-map.json, with lane names and tile ids
// already resolved to lane and row positions.
type Detail = { detail?: string; match?: string }
export type MapTile = Detail & {
  id: string
  lane: number
  title: string
  note: string
  // A tile in the You lane where the user decides.
  gate?: boolean
  // A recorded count that replaces the note when there is one.
  count?: "sessions" | "parts"
}
export type MapCallout = Detail & {
  id: string
  lane: number
  first: number
  last: number
  title: string
  note: string
}
export type FactoryMapConfig = {
  lanes: string[]
  rows: {
    stage: (typeof STAGES)[number]["key"]
    tiles: MapTile[]
    links: [number, number][]
  }[]
  // Vertical lines inside one lane, from the first row to the last row.
  spines: { lane: number; first: number; last: number }[]
  callouts: MapCallout[]
}

type Node = "done" | "current" | "todo"

const band: Record<Tone, string> = {
  run: "bg-run-soft",
  gate: "bg-gate-soft",
  stop: "bg-stop-soft",
  ready: "bg-ready-soft",
  idle: "bg-selected",
}
const toneWord: Record<Tone, string> = {
  run: "Working",
  gate: "Needs you",
  stop: "Stopped",
  ready: "Done",
  idle: "Idle",
}
const toneText: Record<Tone, string> = {
  run: "text-run",
  gate: "text-gate",
  stop: "text-stop",
  ready: "text-ready",
  idle: "text-ink-2",
}
const nodeWord: Record<Node, string> = {
  done: "passed",
  current: "now",
  todo: "not yet",
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" })

// The day the daemon saw the ticket enter a phase.
// A first history entry only says the ticket was already in that phase, so it gives no date.
export function entered(
  history: PipelineValue["history"] | undefined,
  phase: Phase | null
) {
  const entry = history?.find((item) => !item.first && item.phase === phase)
  return entry ? day.format(new Date(entry.at)) : null
}

function boxClass(state: Node, tone: Tone, gate: boolean) {
  if (state === "done") return "border-line bg-sunken text-ink-2"
  if (state === "todo")
    return "border-dashed border-line-strong bg-raised text-ink-3"
  if (gate && tone === "gate")
    return "border-2 border-gate-mark bg-raised text-gate"
  if (tone === "run") return "border-[1.5px] border-run bg-raised text-ink"
  if (tone === "stop") return "border-[1.5px] border-stop bg-raised text-ink"
  return "border-[1.5px] border-ink bg-raised text-ink"
}

// Row r of the map sits on grid row r + 2. The lane headers use row 1.
const gridRow = (first: number, last = first) => `${first + 2} / ${last + 3}`
const gridColumn = (from: number, to = from) =>
  `${Math.min(from, to) + 1} / ${Math.max(from, to) + 2}`

// One box on the map. A box with details opens them in a popover.
function Tile({
  title,
  note,
  node,
  detail,
  className,
  style,
  children,
}: {
  title: string
  note: string
  node?: Node
  detail: React.ReactNode
  className: string
  style: React.CSSProperties
  children: React.ReactNode
}) {
  if (!detail)
    return (
      <div
        data-node={node}
        title={note ? `${title}: ${note}` : title}
        className={className}
        style={style}
      >
        {children}
      </div>
    )
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            data-node={node}
            data-tile
            className={cn(
              className,
              "cursor-pointer transition-colors duration-[160ms] ease-[ease] outline-none hover:border-ink-2 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:border-ink"
            )}
            style={style}
          />
        }
      >
        {children}
      </PopoverTrigger>
      <PopoverContent className="w-80 gap-2.5">
        <PopoverHeader>
          <PopoverTitle>{title}</PopoverTitle>
          <p className="text-ink-2">
            {[node && nodeWord[node], note].filter(Boolean).join(" · ")}
          </p>
        </PopoverHeader>
        {detail}
      </PopoverContent>
    </Popover>
  )
}

export function GroupButton({
  group,
  icon: Icon,
  label,
  count,
  open,
  controls,
  onToggle,
}: {
  group: PipelineGroup
  icon: LucideIcon
  label: string
  count?: string
  open: boolean
  controls?: string
  onToggle?: (group: PipelineGroup) => void
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={() => onToggle?.(group)}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-md px-1 text-label font-medium text-ink-2 transition-colors duration-[160ms] ease-[ease] outline-none hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-8",
        open && "text-ink"
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {label}
      {count && <span className="font-mono text-ink-3">{count}</span>}
      <ChevronDownIcon
        aria-hidden
        className={cn(
          "size-3.5 transition-[rotate] duration-[260ms] ease-out motion-reduce:transition-none",
          open && "rotate-180"
        )}
      />
    </button>
  )
}

// The ticket on the factory line: who acts at each step, and where the records place it.
// Boxes before the recorded stage count as passed. Boxes in it are now. The tone colours the band.
export function FactoryMap({
  map,
  value,
  open = null,
  controls,
  onToggle,
  detail,
  className,
}: {
  map: FactoryMapConfig
  value: FactoryMapValue
  open?: PipelineGroup | null
  // The ID of the drawer the group buttons open.
  controls?: string
  onToggle?: (group: PipelineGroup) => void
  // The popover content of a tile, or nothing for a plain tile.
  detail?: (item: MapTile | MapCallout) => React.ReactNode
  className?: string
}) {
  const { tone, pipeline, sessions } = value
  const stage = factoryStage(value)
  const current = STAGES[stage]
  const since = current && entered(pipeline?.history, current.phase)
  const rows = map.rows.map((row, index) => ({
    ...row,
    index,
    stage: STAGES.findIndex((item) => item.key === row.stage),
  }))
  const inStage = rows.filter((row) => row.stage === stage)
  const state = (row: (typeof rows)[number]): Node =>
    stage < 0 || row.stage > stage
      ? "todo"
      : row.stage < stage || stage === STAGES.length - 1
        ? "done"
        : "current"
  const counted = (tile: MapTile) =>
    tile.count === "sessions"
      ? sessions
      : tile.count === "parts"
        ? (pipeline?.parts.length ?? 0)
        : 0
  const note = (tile: MapTile) => {
    const count = counted(tile)
    if (!count) return tile.note
    return `${count} ${tile.count === "sessions" ? "registered" : "parts"}`
  }
  const label = current ? current.name : "Unknown"
  const steps = pipeline ? Math.min(pipeline.step, 3) : null
  return (
    <div
      data-slot="factory-map"
      className={cn("@container grid min-w-0 gap-2", className)}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <GroupButton
          group="plan"
          icon={RulerIcon}
          label="Plan"
          count={steps === null ? undefined : `${steps}/3`}
          open={open === "plan"}
          controls={controls}
          onToggle={onToggle}
        />
        <GroupButton
          group="build"
          icon={HammerIcon}
          label="Build"
          open={open === "build"}
          controls={controls}
          onToggle={onToggle}
        />
        <GroupButton
          group="ship"
          icon={GitPullRequestIcon}
          label="Ship"
          open={open === "ship"}
          controls={controls}
          onToggle={onToggle}
        />
        <p className="ml-auto min-w-0 truncate text-small">
          <span className="font-medium">{label}</span>
          {stage >= 0 && stage < STAGES.length - 1 && (
            <span className={toneText[tone]}> · {toneWord[tone]}</span>
          )}
          {since && <span className="text-ink-3"> · since {since}</span>}
        </p>
      </div>
      <div
        role="group"
        aria-label={`Factory line: ${label}`}
        className="relative grid [grid-auto-rows:2.75rem] [grid-template-rows:1.25rem] gap-x-2 gap-y-2"
        style={{
          gridTemplateColumns: `repeat(${map.lanes.length}, minmax(0, 1fr))`,
        }}
      >
        {map.lanes
          .flatMap((_, lane) => (lane % 2 ? [] : [lane]))
          .map((lane) => (
            <span
              key={lane}
              aria-hidden
              className="-my-1 rounded-lg bg-sunken/60"
              style={{
                gridRow: `1 / ${rows.length + 2}`,
                gridColumn: lane + 1,
              }}
            />
          ))}
        {inStage.length > 0 && stage < STAGES.length - 1 && (
          <span
            aria-hidden
            data-band
            className={cn("-mx-1 -my-1 rounded-lg", band[tone])}
            style={{
              gridRow: gridRow(inStage[0].index, inStage.at(-1)!.index),
              gridColumn: "1 / -1",
            }}
          />
        )}
        {map.lanes.map((name, lane) => (
          <span
            key={name}
            className="z-10 self-center truncate text-center text-label font-medium tracking-wide text-ink-3 uppercase"
            style={{ gridRow: 1, gridColumn: lane + 1 }}
          >
            {name}
          </span>
        ))}
        {map.spines.map(({ lane, first, last }) => (
          <span
            key={`${lane}:${first}`}
            aria-hidden
            className="relative"
            style={{ gridRow: gridRow(first, last), gridColumn: lane + 1 }}
          >
            <span className="absolute inset-y-[1.375rem] left-1/2 border-l-[1.5px] border-line-strong" />
          </span>
        ))}
        {rows.flatMap((row) =>
          row.links.map(([from, to]) => {
            const span = Math.abs(to - from) + 1
            const inset = `calc(100% / ${span * 2})`
            return (
              <span
                key={`${row.index}:${from}:${to}`}
                aria-hidden
                className="relative"
                style={{
                  gridRow: gridRow(row.index),
                  gridColumn: gridColumn(from, to),
                }}
              >
                <span
                  className="absolute top-1/2 border-t-[1.5px] border-line-strong"
                  style={{ left: inset, right: inset }}
                />
              </span>
            )
          })
        )}
        {map.callouts.map((callout) => (
          <Tile
            key={callout.id}
            title={callout.title}
            note={callout.note}
            detail={detail?.(callout)}
            className="z-10 flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border border-dashed border-line-strong bg-raised px-1.5 text-center text-ink-2"
            style={{
              gridRow: gridRow(callout.first, callout.last),
              gridColumn: callout.lane + 1,
            }}
          >
            <span className="max-w-full truncate text-label font-medium text-ink">
              {callout.title}
            </span>
            {callout.note && (
              <span className="max-w-full text-label text-ink-3">
                {callout.note}
              </span>
            )}
          </Tile>
        ))}
        {rows.flatMap((row) =>
          row.tiles.map((tile) => {
            // A registered worker session has passed, whatever the stage.
            const node =
              tile.count === "sessions" && sessions > 0 ? "done" : state(row)
            const text = note(tile)
            return (
              <Tile
                key={tile.id}
                title={tile.title}
                note={text}
                node={node}
                detail={detail?.(tile)}
                className={cn(
                  "z-10 flex min-w-0 flex-col justify-center rounded-md border px-1.5 text-center",
                  boxClass(node, tone, Boolean(tile.gate))
                )}
                style={{
                  gridRow: gridRow(row.index),
                  gridColumn: tile.lane + 1,
                }}
              >
                <span className="flex min-w-0 items-center justify-center gap-1 text-label font-medium">
                  {node === "done" && (
                    <CheckIcon
                      aria-hidden
                      className="size-3 shrink-0 text-ready @max-[34rem]:hidden"
                    />
                  )}
                  {/* Narrow panes wrap the title and drop the note. */}
                  <span className="truncate @max-[34rem]:line-clamp-2 @max-[34rem]:whitespace-normal">
                    {tile.title}
                  </span>
                  <span className="sr-only">, {nodeWord[node]}</span>
                </span>
                {text && (
                  <span className="truncate text-label text-ink-3 @max-[34rem]:hidden">
                    {text}
                  </span>
                )}
              </Tile>
            )
          })
        )}
      </div>
    </div>
  )
}
