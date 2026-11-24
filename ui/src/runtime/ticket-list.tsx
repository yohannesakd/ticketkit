import { ProgressMeter } from "@/components/product/progress-meter"
import { factoryProgress, factoryStation, factoryWord } from "./factory-model"
import { useEffect, useRef } from "react"
import { CircleXIcon } from "lucide-react"
import { TONES } from "@/components/product/state-mark"
import type { Tone } from "@/lib/model"
import { cn } from "@/lib/utils"
import { ATTENTION_STATES, overallTicketState, serviceNames } from "./model"
import type { Ticket } from "./types"
export const tone = (value: string): Tone =>
  (({ ok: "ready", bad: "stop", warn: "gate" })[value] as Tone | undefined) ||
  "idle"

// One mark for all local services. Stopped services draw nothing.
function ServiceMark({ ticket, overall }: { ticket: Ticket; overall: string }) {
  const port = serviceNames(ticket)
    .map((name) => ticket.ports?.[name])
    .findLast(Boolean)
  const label =
    overall === "ready"
      ? `Services ready${port ? ` on :${port}` : ""}`
      : `Services ${overall.replaceAll("-", " ")}`
  if (["stopped", "archived"].includes(overall)) return null
  return (
    <span title={label} className="grid size-3 place-items-center">
      <span className="sr-only">{label}</span>
      {ATTENTION_STATES.includes(overall) && overall !== "unmanaged" ? (
        <CircleXIcon aria-hidden className="size-3 text-stop" />
      ) : (
        <span
          aria-hidden
          className={cn(
            "size-2 rounded-full",
            ["ready", "partial"].includes(overall)
              ? "bg-ready"
              : overall === "unmanaged"
                ? "border-2 border-gate-mark"
                : "border-2 border-run"
          )}
        />
      )}
    </span>
  )
}

const serviceTone = (overall: string): Tone =>
  ["ready", "partial"].includes(overall)
    ? "ready"
    : ATTENTION_STATES.includes(overall)
      ? overall === "unmanaged"
        ? "gate"
        : "stop"
      : ["starting", "stopping"].includes(overall)
        ? "run"
        : "idle"

export function RuntimeRow({
  ticket,
  selected,
  select,
  run,
}: {
  ticket: Ticket
  selected: boolean
  select: () => void
  run: () => void
}) {
  const overall = overallTicketState(ticket)
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" })
  }, [selected])
  const factory = ticket.archived ? undefined : ticket.factory
  const mark = factory ? factory.tone : serviceTone(overall)
  const { icon: Icon, text } = TONES[mark]
  const word = factory ? factoryWord[factory.tone] : TONES[mark].word
  return (
    <div
      ref={row}
      role="option"
      aria-selected={selected}
      data-ticket={ticket.id}
      onClick={select}
      onDoubleClick={run}
      className={cn(
        "runtime-row cursor-pointer rounded-md px-2 py-1.5",
        selected ? "bg-selected" : "hover:bg-sunken"
      )}
    >
      <span className="runtime-row-mark grid place-items-center" title={word}>
        <Icon aria-hidden className={cn("size-3.5", text)} />
        <span className="sr-only">{word}</span>
      </span>
      <b
        className="runtime-row-id min-w-0 truncate font-mono text-small"
        title={ticket.id}
      >
        {ticket.id}
      </b>
      {ticket.title && ticket.title !== ticket.id && (
        <p
          className="runtime-row-title truncate text-small text-ink-2"
          title={ticket.title}
        >
          {ticket.title}
        </p>
      )}
      <span className="runtime-row-side flex items-center gap-2">
        {factory && (
          <span className="flex" title={factoryStation(factory)}>
            <ProgressMeter
              progress={factoryProgress(factory)}
              className="w-12"
            />
            <span className="sr-only">{factoryStation(factory)}</span>
          </span>
        )}
        <ServiceMark ticket={ticket} overall={overall} />
      </span>
    </div>
  )
}
