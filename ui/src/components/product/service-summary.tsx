import type { Service, Tone } from "@/lib/model"
import { StateMark } from "@/components/product/state-mark"

// Worst state first: a stopped service matters more than a starting one.
const RANK: Tone[] = ["stop", "gate", "run", "idle", "ready"]

// The service state in one line, for headers and the small window.
export function ServiceSummary({ services }: { services: Service[] }) {
  const ready = services.filter((s) => s.tone === "ready").length
  const worst =
    services
      .map((s) => s.tone)
      .sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0] ?? "idle"
  const word =
    ready === services.length
      ? "All services ready"
      : `${ready} of ${services.length} ready`
  return (
    <span
      data-slot="service-summary"
      className="inline-flex min-w-0 items-center gap-2"
    >
      <StateMark tone={worst} word={word} />
      {worst === "stop" && (
        <span className="truncate text-small text-ink-2">
          {services
            .filter((s) => s.tone === "stop")
            .map((s) => s.name)
            .join(", ")}{" "}
          stopped
        </span>
      )}
    </span>
  )
}
