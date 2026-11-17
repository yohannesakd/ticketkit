import * as React from "react"
import {
  ArrowDownToLineIcon,
  CircleXIcon,
  TriangleAlertIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import type { LogLine } from "@/lib/model"
import { Toggle } from "@/components/ui/toggle"

type LogViewProps = {
  title: string
  lines: LogLine[]
  className?: string
  showTime?: boolean
  followAtBottom?: boolean
}

// A service or run log. It follows new lines until the reader scrolls up.
export function LogView({
  title,
  lines,
  className,
  followAtBottom = false,
  showTime = true,
}: LogViewProps) {
  const [follow, setFollow] = React.useState(true)
  const scroller = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const el = scroller.current
    if (follow && el) el.scrollTop = el.scrollHeight
  }, [follow, lines])

  return (
    <section
      data-slot="log-view"
      aria-label={title}
      className={cn(
        "flex min-h-0 flex-col rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <header className="flex items-center justify-between border-b py-1 pr-1 pl-3">
        <h3 className="text-small font-medium text-ink-2">{title}</h3>
        <Toggle
          size="sm"
          pressed={follow}
          onPressedChange={setFollow}
          aria-label="Follow new lines"
        >
          <ArrowDownToLineIcon aria-hidden />
          Follow
        </Toggle>
      </header>
      <div
        ref={scroller}
        tabIndex={0}
        onScroll={(event) => {
          if (followAtBottom) {
            const content = event.currentTarget
            setFollow(
              content.scrollHeight - content.scrollTop - content.clientHeight <
                16
            )
          }
        }}
        onWheel={(event) => {
          if (!followAtBottom && event.deltaY < 0) setFollow(false)
        }}
        className="min-h-0 flex-1 overflow-auto py-1 font-mono text-small outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {lines.map((line, i) => (
          <div
            key={i}
            className={cn(
              "px-3 py-px",
              showTime && "grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2",
              line.level === "error" && "bg-stop-soft",
              line.level === "warn" && "bg-gate-soft"
            )}
          >
            {showTime && <span className="text-ink-3">{line.time}</span>}
            <span className="break-words whitespace-pre-wrap">
              {line.level === "error" && (
                <span className="mr-1.5 inline-flex items-center gap-1 align-[-2px] font-sans font-medium text-stop">
                  <CircleXIcon aria-hidden className="size-3.5" />
                  Error
                </span>
              )}
              {line.level === "warn" && (
                <span className="mr-1.5 inline-flex items-center gap-1 align-[-2px] font-sans font-medium text-gate">
                  <TriangleAlertIcon aria-hidden className="size-3.5" />
                  Warning
                </span>
              )}
              {line.text}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
