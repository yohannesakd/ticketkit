import { ExternalLinkIcon, RepeatIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { stationName, type Ticket } from "@/lib/model"
import { ProgressMeter } from "@/components/product/progress-meter"
import { RelativeTime } from "@/components/product/relative-time"
import { RowAction } from "@/components/product/row-action"
import { StateMark } from "@/components/product/state-mark"

type TicketRowProps = {
  ticket: Ticket
  selected?: boolean
  onSelect?: () => void
}

// One ticket in a list. `.ticket-row` in index.css stacks it in narrow windows.
export function TicketRow({ ticket, selected, onSelect }: TicketRowProps) {
  const { progress } = ticket
  const returns = typeof progress === "object" ? (progress.returns ?? 0) : 0
  return (
    <div
      data-slot="ticket-row"
      className={cn(
        "@container relative rounded-md transition-colors duration-150 hover-fine:hover:bg-sunken",
        selected && "bg-selected hover-fine:hover:bg-selected"
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${ticket.id}, ${ticket.title}`}
        onClick={onSelect}
        className="absolute inset-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="ticket-row pointer-events-none px-2 py-1.5">
        <span className="font-mono text-small text-ink-2 [grid-area:id]">
          {ticket.id}
        </span>
        <span className="truncate font-medium [grid-area:title]">
          {ticket.title}
        </span>
        <span className="flex min-w-0 items-center gap-2 [grid-area:status]">
          <ProgressMeter progress={progress} />
          {progress === "done" ? (
            <StateMark tone="ready" word="Done" />
          ) : progress === "not started" ? (
            <StateMark tone="idle" word="Not started" />
          ) : (
            <>
              <span className="text-small text-ink-2">
                {stationName(progress.station)}
              </span>
              <StateMark tone={progress.tone} />
            </>
          )}
          {returns > 0 && (
            <span
              className="inline-flex items-center gap-0.5 text-small text-ink-2"
              title={`Sent back ${returns} ${returns === 1 ? "time" : "times"}`}
            >
              <RepeatIcon aria-hidden className="size-3" />
              <span className="font-mono">{returns}</span>
              <span className="sr-only">
                {returns === 1 ? " return" : " returns"}
              </span>
            </span>
          )}
        </span>
        <RelativeTime
          at={ticket.updatedAt}
          className="text-right [grid-area:time]"
        />
        <span className="pointer-events-auto relative flex min-h-6 min-w-6 justify-end [grid-area:action]">
          {ticket.threadUrl && (
            <RowAction
              icon={ExternalLinkIcon}
              label={`Open ${ticket.id} in T3`}
              href={ticket.threadUrl}
            />
          )}
        </span>
      </div>
    </div>
  )
}
