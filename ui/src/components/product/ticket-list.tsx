import type { Ticket } from "@/lib/model"
import { TicketRow } from "@/components/product/ticket-row"

type TicketListProps = {
  tickets: Ticket[]
  selected?: string
  onSelect?: (id: string) => void
}

export function TicketList({ tickets, selected, onSelect }: TicketListProps) {
  return (
    <div data-slot="ticket-list">
      {tickets.map((ticket) => (
        <TicketRow
          key={ticket.id}
          ticket={ticket}
          selected={ticket.id === selected}
          onSelect={() => onSelect?.(ticket.id)}
        />
      ))}
    </div>
  )
}
