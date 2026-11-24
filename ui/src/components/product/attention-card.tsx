import {
  ExternalLinkIcon,
  FileTextIcon,
  HandIcon,
  MessageCircleQuestionIcon,
} from "lucide-react"

import { stationName, type StationId } from "@/lib/model"
import { Button } from "@/components/ui/button"
import { RelativeTime } from "@/components/product/relative-time"

type AttentionCardProps = {
  // A question from an agent, or a gate that waits for the engineer's decision.
  kind: "question" | "gate"
  ticket: string
  station: StationId
  // ISO 8601: when the wait began.
  since: string
  text: string
  evidence?: { label: string; href: string }[]
  threadUrl: string
}

// ticketkit shows what waits for the engineer. The answer happens in the T3 thread.
export function AttentionCard({
  kind,
  ticket,
  station,
  since,
  text,
  evidence,
  threadUrl,
}: AttentionCardProps) {
  const Icon = kind === "question" ? MessageCircleQuestionIcon : HandIcon
  return (
    <article
      data-slot="attention-card"
      className="rounded-xl border border-gate-mark/50 bg-gate-soft p-3"
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <Icon aria-hidden className="size-4 shrink-0 text-gate" />
        <h3 className="font-semibold text-gate">
          {kind === "question"
            ? "Agent question"
            : `${stationName(station)} needs your decision`}
        </h3>
        <span className="ml-auto text-small text-ink-2">
          <span className="font-mono">{ticket}</span>, waiting{" "}
          <RelativeTime at={since} className="text-ink-2" />
        </span>
      </header>
      <p className="mt-1.5 text-pretty">{text}</p>
      {evidence && evidence.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {evidence.map((item) => (
            <li key={item.href}>
              <a
                href={item.href}
                className="inline-flex items-center gap-1 text-small text-run underline-offset-2 hover:underline"
              >
                <FileTextIcon aria-hidden className="size-3.5" />
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          nativeButton={false}
          render={<a href={threadUrl} target="_blank" rel="noreferrer" />}
        >
          {kind === "question" ? "Answer in T3" : "Decide in T3"}
          <ExternalLinkIcon aria-hidden data-icon="inline-end" />
        </Button>
      </div>
    </article>
  )
}
