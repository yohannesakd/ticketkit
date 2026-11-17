import * as React from "react"
import { CircleCheckIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

export type Tip = {
  id: string
  title: string
  // Can contain a Kbd.
  description: React.ReactNode
  // Button text. It starts with a verb.
  action: string
  // Shown after the action, for example "Pinned".
  doneLabel?: string
  // The one main action of the panel.
  primary?: boolean
  onAction?: () => void
}

// Hover glides in 140 ms. A press scales the button to 98% in 160 ms.
const PRESS =
  "transition-[color,background-color,border-color,box-shadow,opacity,scale] [transition-duration:140ms,140ms,140ms,140ms,140ms,160ms] [transition-timing-function:ease,ease,ease,ease,ease,var(--ease-out)] active:scale-98"

type TipsPanelProps = {
  title?: string
  tips: Tip[]
  // Shows a close button in the footer.
  onClose?: () => void
  closeLabel?: string
  className?: string
}

// Short tips with one action each. A taken tip shows that it is done.
export function TipsPanel({
  title = "Tips",
  tips,
  onClose,
  closeLabel = "Close",
  className,
}: TipsPanelProps) {
  const [done, setDone] = React.useState<ReadonlySet<string>>(new Set())
  const statusRefs = React.useRef(new Map<string, HTMLElement>())
  const count = tips.filter((tip) => done.has(tip.id)).length

  return (
    <section
      data-slot="tips-panel"
      aria-label={title}
      className={cn(
        "@container w-full max-w-190 overflow-hidden rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <div className="flex items-baseline justify-between gap-3 border-b px-4 py-3">
        <h3 className="text-heading font-semibold">{title}</h3>
        <span aria-live="polite" className="text-small text-ink-3">
          <span className="font-mono">
            {count}/{tips.length}
          </span>{" "}
          done
        </span>
      </div>
      <ul className="grid max-h-105 grid-cols-3 gap-2 overflow-auto p-3 @max-[35rem]:grid-cols-2 @max-[23.75rem]:grid-cols-1">
        {tips.map((tip, i) => {
          const isDone = done.has(tip.id)
          return (
            <li
              key={tip.id}
              // Tips rise one after another, 50 ms apart. The 13th and later rise together.
              style={
                {
                  "--enter-delay": `${80 + Math.min(i, 12) * 50}ms`,
                } as React.CSSProperties
              }
              className={cn(
                "flex animate-enter flex-col rounded-md border p-3 transition-[background-color] duration-[260ms] ease-[ease] [--enter-duration:480ms]",
                isDone && "bg-sunken/40"
              )}
            >
              <h4 className="font-medium">{tip.title}</h4>
              <div className="mt-0.5 mb-3 flex-1 whitespace-pre-line text-ink-2">
                {tip.description}
              </div>
              {isDone ? (
                <span
                  ref={(node) => {
                    if (node) statusRefs.current.set(tip.id, node)
                    else statusRefs.current.delete(tip.id)
                  }}
                  role="status"
                  tabIndex={-1}
                  className="inline-flex min-h-7 animate-enter items-center gap-1.5 font-medium text-ready outline-none [--enter-scale:0.94] [--enter-y:0]"
                >
                  <CircleCheckIcon aria-hidden className="size-4" />
                  {tip.doneLabel ?? "Done"}
                </span>
              ) : (
                <Button
                  variant={tip.primary ? "default" : "outline"}
                  className={cn(
                    "h-auto min-h-7 self-start py-1 whitespace-normal",
                    PRESS
                  )}
                  onClick={() => {
                    setDone((all) => new Set(all).add(tip.id))
                    tip.onAction?.()
                    // The button leaves, so focus moves to the done label.
                    requestAnimationFrame(() =>
                      statusRefs.current.get(tip.id)?.focus()
                    )
                  }}
                >
                  {tip.action}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {onClose && (
        <div className="flex justify-end border-t p-2">
          <Button variant="outline" className={PRESS} onClick={onClose}>
            {closeLabel}
          </Button>
        </div>
      )}
    </section>
  )
}
