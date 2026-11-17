import * as React from "react"
import { cn } from "@/lib/utils"
import { formatDuration } from "@/lib/time"

type WorkingPillProps = {
  // The phases of a local operation, shown one after the other.
  phases?: string[]
  // Milliseconds between phases when `phase` is not set.
  interval?: number
  // Shows this phase and stops the automatic steps.
  phase?: number
  loop?: boolean
  done?: boolean
  doneLabel?: string | ((ms: number) => string)
  size?: "sm" | "md"
  variant?: "pill" | "plain"
  className?: string
}

const SPOKES = [0, 1, 2, 3, 4, 5, 6, 7]

// A running local operation in one line. The label steps through phases and ends on a check.
export function WorkingPill({
  phases = ["Working"],
  interval = 2200,
  phase,
  loop = false,
  done = false,
  doneLabel = (ms) => `Done in ${formatDuration(ms)}`,
  size = "md",
  variant = "pill",
  className,
}: WorkingPillProps) {
  const list = phases.length ? phases : ["Working"]
  const step =
    Number.isFinite(interval) && interval > 0 ? Math.max(200, interval) : 2200
  const [index, setIndex] = React.useState(0)
  const [elapsed, setElapsed] = React.useState(0)
  const [wasDone, setWasDone] = React.useState(done)
  if (done !== wasDone) {
    setWasDone(done)
    if (!done) setIndex(0)
  }

  React.useEffect(() => {
    if (done) return
    const start = Date.now()
    const id = setInterval(() => setElapsed(Date.now() - start), 100)
    return () => clearInterval(id)
  }, [done])

  const controlled = phase !== undefined && Number.isFinite(phase)
  React.useEffect(() => {
    if (done || controlled || list.length < 2) return
    const id = setInterval(
      () => setIndex((i) => (i + 1 < list.length ? i + 1 : loop ? 0 : i)),
      step
    )
    return () => clearInterval(id)
  }, [done, controlled, list.length, loop, step])

  const current = controlled
    ? Math.min(Math.max(Math.floor(phase), 0), list.length - 1)
    : Math.min(index, list.length - 1)
  const label = done
    ? typeof doneLabel === "function"
      ? doneLabel(Math.max(elapsed, 1))
      : doneLabel
    : String(list[current])

  // The label on screen and the one rolling out. Both change in one render, so they animate in the same frame.
  const [shown, setShown] = React.useState({ key: 0, text: label })
  const [leaving, setLeaving] = React.useState<typeof shown | null>(null)
  if (label !== shown.text) {
    setLeaving(shown)
    setShown({ key: shown.key + 1, text: label })
  }

  // The text box takes the width of the incoming label, so the pill glides to its new size.
  // A label wider than the room next to the spinner ends in an ellipsis.
  const root = React.useRef<HTMLSpanElement>(null)
  const box = React.useRef<HTMLSpanElement>(null)
  const incoming = React.useRef<HTMLSpanElement>(null)
  const measured = React.useRef(false)
  const fit = React.useCallback(() => {
    const r = root.current
    const b = box.current
    const c = incoming.current
    if (!r || !b || !c) return
    const full = c.scrollWidth + 1
    const parent = r.parentElement
    // Measure with the box at full width and no transition, then put it back so the glide starts where it was.
    const was = { width: b.style.width, transition: b.style.transition }
    b.style.transition = "none"
    b.style.width = `${full}px`
    const pad = parent ? getComputedStyle(parent) : null
    const inner =
      parent && pad
        ? parent.clientWidth -
          parseFloat(pad.paddingLeft) -
          parseFloat(pad.paddingRight)
        : 0
    const room = parent
      ? Math.floor(inner - (r.offsetWidth - b.offsetWidth))
      : full
    b.style.width = was.width
    b.getBoundingClientRect()
    b.style.transition = was.transition
    const cut = room > 0 && full > room
    r.toggleAttribute("data-cut", cut)
    b.style.width = `${cut ? room : full}px`
  }, [])
  React.useLayoutEffect(() => {
    const b = box.current
    if (!b) return
    if (!measured.current) b.style.transition = "none"
    fit()
    if (!measured.current) {
      b.getBoundingClientRect()
      b.style.transition = ""
      measured.current = true
    }
  }, [shown.key, fit])
  React.useEffect(() => {
    const parent = root.current?.parentElement
    if (!parent || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(fit)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [fit])

  return (
    <span
      ref={root}
      data-slot="working-pill"
      data-done={done || undefined}
      role="status"
      aria-live="polite"
      className={cn(
        "group/working inline-flex max-w-full min-w-0 items-center font-medium",
        variant === "pill" && "rounded-md bg-raised shadow-card",
        size === "md" ? "gap-1.5 text-body" : "gap-1.5 text-small",
        variant === "pill" &&
          (size === "md" ? "h-8 pr-2.5 pl-2" : "h-6 pr-2 pl-1.5"),
        done ? "text-ink" : "text-ink-2",
        className
      )}
    >
      {/* The spinner and the check share one square and swap with a small scale. */}
      <span
        aria-hidden
        className={cn(
          "relative shrink-0",
          size === "md" ? "size-4" : "size-3.5"
        )}
      >
        <svg
          viewBox="0 0 16 16"
          className={cn(
            "absolute inset-0 size-full overflow-visible fill-none stroke-current text-run [stroke-linecap:round] [transition:opacity_240ms_ease,transform_420ms_var(--ease-out)]",
            done && "[transform:scale(0.6)_rotate(-45deg)] opacity-0"
          )}
        >
          {SPOKES.map((i) => (
            <line
              key={i}
              x1="8"
              y1="1.75"
              x2="8"
              y2="4.75"
              strokeWidth={1.4}
              transform={`rotate(${i * 45} 8 8)`}
              // Each spoke fades 100 ms after the one before, so the spinner turns without rotating.
              style={{
                animationDelay: `${(i - 8) * 100}ms`,
                opacity: 0.2 + i * 0.1,
              }}
              className="animate-spoke motion-reduce:animate-none"
            />
          ))}
        </svg>
        <svg
          viewBox="0 0 16 16"
          className={cn(
            "absolute inset-0 size-full overflow-visible fill-none stroke-current text-ready [stroke-linecap:round] [transition:opacity_240ms_ease,transform_420ms_var(--ease-out)]",
            !done && "[transform:scale(0.6)] opacity-0"
          )}
        >
          <path
            d="M3.5 8.4 6.6 11.3 12.5 4.9"
            pathLength={1}
            strokeWidth={1.6}
            strokeLinejoin="round"
            className={cn(
              "[stroke-dasharray:1] [stroke-dashoffset:1] motion-reduce:[stroke-dashoffset:0]",
              done && "animate-draw"
            )}
          />
        </svg>
      </span>
      <span
        ref={box}
        className={cn(
          "relative block min-w-0 overflow-hidden transition-[width] duration-[460ms] ease-out",
          size === "md" ? "h-5" : "h-4"
        )}
      >
        {leaving && (
          <span
            key={leaving.key}
            aria-hidden
            onAnimationEnd={() => setLeaving(null)}
            className="absolute top-0 left-0 animate-exit whitespace-nowrap [--exit-blur:3px] [--exit-duration:320ms] [--exit-y:-70%] group-data-cut/working:max-w-full group-data-cut/working:truncate"
          >
            {leaving.text}
          </span>
        )}
        <span
          key={shown.key}
          ref={incoming}
          data-text={shown.text}
          title={shown.text}
          className={cn(
            "absolute top-0 left-0 whitespace-nowrap group-data-cut/working:max-w-full group-data-cut/working:truncate",
            shown.key > 0 &&
              "animate-enter [--enter-blur:3px] [--enter-duration:460ms] [--enter-y:70%]",
            // A darker band sweeps through the label while the work runs.
            !done &&
              "after:pointer-events-none after:absolute after:inset-0 after:animate-shimmer after:truncate after:bg-[linear-gradient(90deg,transparent_38%,var(--color-ink)_50%,transparent_62%)] after:bg-size-[300%_100%] after:bg-clip-text after:bg-no-repeat after:text-transparent after:content-[attr(data-text)] motion-reduce:after:hidden"
          )}
        >
          {shown.text}
        </span>
      </span>
    </span>
  )
}
