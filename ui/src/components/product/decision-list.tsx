import * as React from "react"
import { CheckIcon, CircleCheckIcon, HandIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Fold } from "@/components/product/fold"

export type Decision = {
  id: string
  title: string
  detail?: string
  // The main answer, in ink.
  primary: string
  secondary: string
  // Starts as one quiet line. Selecting it opens it.
  collapsed?: boolean
}

type Answer = "primary" | "secondary"

type DecisionListProps = {
  decisions: Decision[]
  onDecide?: (decision: Decision, answer: Answer) => void
  className?: string
}

type ItemState = {
  open: boolean
  answered?: string
  gone?: boolean
}

// The answer shows for this long before the decision folds away.
const CONFIRM_MS = 1100

// Hover glides in 140 ms. A press scales the button to 97% in 160 ms.
const PRESS =
  "transition-[color,background-color,border-color,box-shadow,opacity,scale] [transition-duration:140ms,140ms,140ms,140ms,140ms,160ms] [transition-timing-function:ease,ease,ease,ease,ease,var(--ease-out)] active:scale-97"

// Open decisions with two answers each. An answer confirms, then folds away and opens the next one.
export function DecisionList({
  decisions,
  onDecide,
  className,
}: DecisionListProps) {
  const [items, setItems] = React.useState<Record<string, ItemState>>({})
  const state = (d: Decision): ItemState =>
    items[d.id] ?? { open: !d.collapsed }
  const timers = React.useRef<number[]>([])
  const refs = React.useRef(new Map<string, HTMLElement>())
  const headerRef = React.useRef<HTMLDivElement>(null)
  // Where focus goes after a decision folds away: the next open decision, or the header.
  const focusNext = React.useRef<string | null>(null)
  React.useEffect(() => () => timers.current.forEach(clearTimeout), [])
  React.useEffect(() => {
    if (focusNext.current === null) return
    const row = refs.current.get(focusNext.current)
    focusNext.current = null
    ;(row?.querySelector("button") ?? row ?? headerRef.current)?.focus()
  }, [items])

  const waiting = decisions.filter((d) => !state(d).answered).length

  const decide = (decision: Decision, answer: Answer) => {
    setItems((all) => ({
      ...all,
      [decision.id]: { open: true, answered: decision[answer] },
    }))
    onDecide?.(decision, answer)
    // The buttons leave, so focus moves to the row that now shows the answer.
    refs.current.get(decision.id)?.focus()
    // The row folds away while the next folded decision opens.
    timers.current.push(
      window.setTimeout(() => {
        setItems((all) => {
          const next = {
            ...all,
            [decision.id]: { ...all[decision.id], gone: true },
          }
          const folded = decisions.find((d) => {
            const s = next[d.id] ?? { open: !d.collapsed }
            return !s.open && !s.answered
          })
          if (folded) next[folded.id] = { open: true }
          const after = decisions.find((d) => {
            const s = next[d.id] ?? { open: !d.collapsed }
            return !s.answered && !s.gone
          })
          focusNext.current = after?.id ?? ""
          return next
        })
      }, CONFIRM_MS)
    )
  }

  return (
    <section
      data-slot="decision-list"
      aria-label="Decisions"
      className={cn(
        "@container w-full max-w-110 overflow-hidden rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <div
        ref={headerRef}
        tabIndex={-1}
        aria-live="polite"
        className="flex h-11 items-center gap-2 border-b px-4 font-medium outline-none"
      >
        {/* The glyph pops each time it changes. The words rise once, on mount. */}
        {waiting > 0 ? (
          <>
            <HandIcon
              aria-hidden
              className="size-4 animate-enter text-gate-mark [--enter-scale:0.6] [--enter-y:0]"
            />
            <span className="animate-enter [--enter-duration:320ms] [--enter-y:3px]">
              {new Intl.NumberFormat("en").format(waiting)}{" "}
              {waiting === 1 ? "decision needs you" : "decisions need you"}
            </span>
          </>
        ) : (
          <>
            <CircleCheckIcon
              aria-hidden
              className="size-4 animate-enter text-ready [--enter-scale:0.6] [--enter-y:0]"
            />
            <span className="animate-enter [--enter-duration:320ms] [--enter-y:3px]">
              All caught up
            </span>
          </>
        )}
      </div>
      {waiting === 0 && (
        <p className="animate-enter px-4 py-3.5 text-ink-3 [--enter-delay:300ms] [--enter-duration:420ms] [--enter-y:3px]">
          Nothing waits for you. New decisions show here.
        </p>
      )}
      {decisions.length > 0 && (
        <ul>
          {decisions.map((decision, index) => {
            const s = state(decision)
            const lineAbove = decisions
              .slice(0, index)
              .some((d) => !state(d).gone)
            const setRef = (node: HTMLElement | null) => {
              if (node) refs.current.set(decision.id, node)
              else refs.current.delete(decision.id)
            }
            return (
              <li key={decision.id} inert={s.gone}>
                {/* An answered row folds away by height and fades. It stays in the page, inert. */}
                <Fold
                  open={!s.gone}
                  duration={460}
                  fade={300}
                  style={{ transitionTimingFunction: "var(--ease-out), ease" }}
                >
                  <div
                    ref={setRef}
                    tabIndex={-1}
                    className={cn(
                      "outline-none",
                      lineAbove && "border-t",
                      s.open && "px-4 pt-3.5 pb-4 @max-[21.25rem]:px-3.5"
                    )}
                  >
                    {s.open ? (
                      <p className="font-medium [overflow-wrap:anywhere]">
                        {decision.title}
                      </p>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={false}
                        title={decision.title}
                        onClick={() => {
                          setItems((all) => ({
                            ...all,
                            [decision.id]: { open: true },
                          }))
                          requestAnimationFrame(() =>
                            refs.current
                              .get(decision.id)
                              ?.querySelector("button")
                              ?.focus()
                          )
                        }}
                        className="block w-full truncate px-4 py-3.5 text-left text-ink-3 transition-[color,background-color] duration-[140ms] ease-[ease] outline-none hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset @max-[21.25rem]:px-3.5 pointer-coarse:py-4"
                      >
                        {decision.title}
                      </button>
                    )}
                    {/* The 4 px margin keeps the focus ring and shadow of the buttons out of the clip. */}
                    <Fold
                      open={s.open}
                      duration={420}
                      className="*:-mx-1 *:-mb-1"
                    >
                      <div className="px-1 pb-1">
                        {decision.detail && (
                          <p className="mt-0.5 whitespace-pre-line text-ink-2">
                            {decision.detail}
                          </p>
                        )}
                        <div className="mt-3 flex min-h-7 flex-wrap gap-2">
                          {s.answered ? (
                            <span
                              role="status"
                              className="inline-flex h-7 animate-enter items-center gap-1.5 rounded-md bg-ready-soft pr-2.5 pl-2 font-medium text-ready [--enter-y:3px]"
                            >
                              <CheckIcon aria-hidden className="size-3.5" />
                              {s.answered}
                            </span>
                          ) : (
                            <>
                              <Button
                                className={PRESS}
                                onClick={() => decide(decision, "primary")}
                              >
                                {decision.primary}
                              </Button>
                              <Button
                                variant="outline"
                                className={PRESS}
                                onClick={() => decide(decision, "secondary")}
                              >
                                {decision.secondary}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </Fold>
                  </div>
                </Fold>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
