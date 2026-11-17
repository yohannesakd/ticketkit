import * as React from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export type ChecklistStep = {
  id: string
  label: string
  done?: boolean
  icon?: LucideIcon
}

type ChecklistProps = {
  title: string
  steps: ChecklistStep[]
  // Called with every step and its current state after each tick.
  onChange?: (steps: ChecklistStep[]) => void
  className?: string
}

// Steps the engineer ticks off, with a count and a progress bar.
export function Checklist({
  title,
  steps,
  onChange,
  className,
}: ChecklistProps) {
  // Ticks made here. Steps not ticked here keep the done value they came with.
  const [ticked, setTicked] = React.useState<Record<string, boolean>>({})
  const isDone = (step: ChecklistStep) => ticked[step.id] ?? !!step.done
  const count = steps.filter(isDone).length
  const total = steps.length
  const complete = count === total
  const format = new Intl.NumberFormat("en").format

  const toggle = (step: ChecklistStep) => {
    const next = { ...ticked, [step.id]: !isDone(step) }
    setTicked(next)
    onChange?.(steps.map((s) => ({ ...s, done: next[s.id] ?? !!s.done })))
  }

  return (
    <section
      data-slot="checklist"
      data-complete={complete || undefined}
      aria-label={title}
      // The card settles in, then the rows fade up one after another.
      className={cn(
        "@container w-full max-w-85 animate-enter rounded-xl bg-raised px-1.5 pt-3.5 pb-1.5 shadow-card [--enter-duration:520ms] [--enter-y:8px]",
        className
      )}
    >
      <div className="flex items-baseline justify-between gap-3 px-2.5 @max-[18.75rem]:px-2">
        <h3 className="truncate text-heading font-semibold" title={title}>
          {title}
        </h3>
        <span aria-hidden className="font-mono text-small text-ink-3">
          {/* A new key rolls the number in from below each time it changes. */}
          <span
            key={count}
            className="inline-block animate-enter text-ink [--enter-duration:560ms] [--enter-y:60%]"
          >
            {format(count)}
          </span>
          /{format(total)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={count}
        aria-valuetext={`${count} of ${total} done`}
        className="relative mx-2.5 mt-2.5 mb-2 h-1 overflow-hidden rounded-full bg-line @max-[18.75rem]:mx-2"
      >
        <span
          className={cn(
            "absolute inset-0 origin-left overflow-hidden rounded-full transition-[transform,background-color] duration-[1100ms,300ms] ease-out",
            complete ? "bg-ready" : "bg-run"
          )}
          style={{ transform: `scaleX(${total ? count / total : 0})` }}
        >
          {/* A new key sweeps a light band across the bar each time the count changes. */}
          <span
            key={count}
            className="absolute inset-0 animate-shine bg-linear-to-r from-transparent from-30% via-raised/80 via-50% to-transparent to-70% bg-size-[220%_100%] bg-no-repeat dark:via-ink/90"
          />
        </span>
      </div>
      <ul className="grid grid-cols-[minmax(0,1fr)]">
        {steps.map((step, index) => {
          const done = isDone(step)
          const Icon = step.icon
          return (
            <li
              key={step.id}
              // The stagger stops after twelve rows.
              style={
                {
                  "--enter-delay": `${180 + Math.min(index, 12) * 90}ms`,
                } as React.CSSProperties
              }
              className="animate-enter [--enter-blur:3px] [--enter-duration:640ms] [--enter-y:8px]"
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                onClick={() => toggle(step)}
                className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left transition-[background-color] duration-[90ms] ease-out outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring @max-[18.75rem]:px-2 pointer-coarse:h-11"
              >
                {/* The ring fills and pops, then the check draws itself. */}
                <span
                  aria-hidden
                  className={cn(
                    "grid size-4 shrink-0 place-items-center rounded-full ring-1 transition-[background-color,box-shadow] duration-[220ms] ease-out ring-inset",
                    done
                      ? "animate-bounce bg-ready ring-transparent"
                      : "ring-line-strong"
                  )}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-3 fill-none stroke-current text-raised [stroke-linecap:round] [stroke-linejoin:round]"
                  >
                    <path
                      d="M4 12l5 5L20 6"
                      pathLength={1}
                      strokeWidth={3}
                      className={cn(
                        "transition-[stroke-dashoffset] ease-out [stroke-dasharray:1]",
                        done
                          ? "delay-[160ms] duration-[420ms] [stroke-dashoffset:0]"
                          : "duration-[120ms] [stroke-dashoffset:1]"
                      )}
                    />
                  </svg>
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate transition-[color] duration-[300ms] ease-[ease]",
                    done && "text-ink-3"
                  )}
                  title={step.label}
                >
                  {/* A thin line strikes through the label from the left. */}
                  <span
                    className={cn(
                      "bg-linear-to-r from-ink-3 to-ink-3 bg-position-[0_60%] bg-no-repeat transition-[background-size] ease-out",
                      done
                        ? "bg-size-[100%_1px] delay-[220ms] duration-[620ms]"
                        : "bg-size-[0%_1px] duration-[380ms]"
                    )}
                  >
                    {step.label || "\u00a0"}
                  </span>
                </span>
                {Icon && (
                  <Icon
                    aria-hidden
                    className={cn(
                      "size-4 shrink-0 text-ink-3 transition-[opacity] duration-[300ms] ease-[ease]",
                      done && "opacity-45"
                    )}
                  />
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
