import { cn } from "@/lib/utils"
import { STATIONS, stationIndex, type Ticket } from "@/lib/model"

const CURRENT = {
  run: "bg-run",
  gate: "bg-gate-mark",
  stop: "bg-stop",
  ready: "bg-ready",
  idle: "bg-ink-3",
} as const

// A meter of the stations: passed ones in ready, the current one in its tone. Words or a label carry the state.
export function ProgressMeter({
  progress,
  className,
}: {
  progress: Ticket["progress"]
  className?: string
}) {
  const current =
    progress === "done"
      ? STATIONS.length
      : progress === "not started"
        ? -1
        : stationIndex(progress.station)
  return (
    <span
      aria-hidden
      data-slot="progress-meter"
      className={cn("flex w-16 shrink-0 gap-0.5", className)}
    >
      {STATIONS.map((station, i) => (
        <span
          key={station.id}
          className={cn(
            "h-1 flex-1 rounded-[1px]",
            i < current
              ? "bg-ready"
              : i === current && typeof progress === "object"
                ? CURRENT[progress.tone]
                : "bg-line"
          )}
        />
      ))}
    </span>
  )
}
