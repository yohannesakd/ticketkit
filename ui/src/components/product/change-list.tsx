import type { CSSProperties } from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ListIcon,
  MinusIcon,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"

export type Change = {
  label: string
  // What happened, in words. The words carry the meaning, not the mark.
  change: string
  tone?: "good" | "bad" | "neutral"
  // Defaults to up for good and down for bad.
  direction?: "up" | "down"
}

type ChangeListProps = {
  title: string
  // Small text on the right of the heading, for example "Today".
  period?: string
  icon?: LucideIcon
  changes: Change[]
  className?: string
}

const MARKS = {
  good: "bg-ready-soft text-ready",
  bad: "bg-stop-soft text-stop",
  neutral: "bg-sunken text-ink-3",
}

// What moved since the engineer last looked. One row per item, with a direction mark.
export function ChangeList({
  title,
  period,
  icon: Icon = ListIcon,
  changes,
  className,
}: ChangeListProps) {
  return (
    <section
      data-slot="change-list"
      aria-label={title}
      className={cn(
        "@container w-full max-w-120 overflow-hidden rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <div className="flex h-11 items-center justify-between gap-3 px-4">
        <span className="flex min-w-0 items-center gap-2">
          <Icon aria-hidden className="size-4 shrink-0 text-ink-3" />
          <span className="truncate font-medium" title={title}>
            {title}
          </span>
        </span>
        {period && (
          <span
            className="max-w-1/2 truncate text-small text-ink-3"
            title={period}
          >
            {period}
          </span>
        )}
      </div>
      {changes.length > 0 && (
        <dl>
          {changes.map((item, i) => {
            const tone = item.tone && item.tone in MARKS ? item.tone : "neutral"
            const direction = item.direction ?? (tone === "bad" ? "down" : "up")
            const Mark =
              tone === "neutral"
                ? MinusIcon
                : direction === "down"
                  ? ArrowDownIcon
                  : ArrowUpIcon
            return (
              <div
                key={`${i}-${item.label}`}
                // The stagger stops after twelve rows, so a long list is all there at once.
                style={
                  {
                    "--enter-delay": `${120 + Math.min(i, 12) * 70}ms`,
                  } as CSSProperties
                }
                className="grid min-h-12 animate-enter grid-cols-[0.8fr_1.2fr] items-center gap-4 border-t px-4 transition-[background-color] duration-[140ms] ease-[ease] [--enter-duration:520ms] [--enter-y:4px] hover:bg-sunken/40 @max-[25rem]:grid-cols-1 @max-[25rem]:items-start @max-[25rem]:gap-1 @max-[25rem]:px-3.5 @max-[25rem]:py-2.5 pointer-coarse:min-h-13"
              >
                <dt
                  className="truncate font-medium @max-[25rem]:whitespace-normal"
                  title={item.label}
                >
                  {item.label}
                </dt>
                <dd className="flex min-w-0 items-start gap-2 text-ink-2">
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-sm",
                      MARKS[tone]
                    )}
                  >
                    <Mark className="size-3" />
                  </span>
                  <span
                    className="line-clamp-3 whitespace-pre-line"
                    title={item.change}
                  >
                    {item.change}
                  </span>
                </dd>
              </div>
            )
          })}
        </dl>
      )}
    </section>
  )
}
