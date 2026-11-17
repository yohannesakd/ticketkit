import * as React from "react"
import { ExternalLinkIcon } from "lucide-react"

import { stationName, ticketTone, type Ticket } from "@/lib/model"
import { CopyValue } from "@/components/product/copy-value"
import { RelativeTime } from "@/components/product/relative-time"
import { StateMark } from "@/components/product/state-mark"
import { Button } from "@/components/ui/button"

type TicketHeaderProps = {
  ticket: Ticket
  // Extra actions after Open in T3, for example a ticket menu.
  actions?: React.ReactNode
}

// The top of a ticket's detail view: which ticket, where it is, and the way to the thread.
export function TicketHeader({ ticket, actions }: TicketHeaderProps) {
  const { progress } = ticket
  return (
    <header data-slot="ticket-header" className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <CopyValue
          value={ticket.id}
          label="ticket number"
          className="text-ink-2"
        />
        <span className="ml-auto flex items-center gap-1">
          {ticket.threadUrl && (
            <Button
              nativeButton={false}
              render={
                <a href={ticket.threadUrl} target="_blank" rel="noreferrer" />
              }
            >
              Open in T3
              <ExternalLinkIcon aria-hidden data-icon="inline-end" />
            </Button>
          )}
          {actions}
        </span>
      </div>
      <h1 className="text-title font-semibold text-balance">{ticket.title}</h1>
      <p className="flex flex-wrap items-center gap-x-2 text-small text-ink-2">
        {typeof progress === "object" && (
          <span>{stationName(progress.station)}</span>
        )}
        <StateMark
          tone={ticketTone(ticket)}
          word={
            progress === "done"
              ? "Done"
              : progress === "not started"
                ? "Not started"
                : undefined
          }
        />
        <span>
          Updated{" "}
          <RelativeTime at={ticket.updatedAt} ago className="text-ink-2" />
        </span>
      </p>
    </header>
  )
}
