import * as React from "react"
import {
  ArrowUpDownIcon,
  CheckIcon,
  ChevronDownIcon,
  LightbulbIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Fold } from "@/components/product/fold"

export type SignalLevel = 0 | 1 | 2 | 3

export type SuggestionOption = {
  id: string
  // Short name, used in the accept button.
  label: string
  // One sentence that says why.
  reason: React.ReactNode
  signal: SignalLevel
}

const SIGNAL_WORDS = [
  "No signal",
  "Weak signal",
  "Good signal",
  "Strong signal",
]
const SIGNAL_COLOURS = ["", "bg-gate-mark", "bg-run", "bg-ready"]
const BAR_HEIGHTS = ["h-[5px]", "h-2", "h-[11px]"]

// Hover glides in 140 ms. A press scales the button to 97% in 160 ms.
const PRESS =
  "transition-[color,background-color,border-color,box-shadow,opacity,scale] [transition-duration:140ms,140ms,140ms,140ms,140ms,160ms] [transition-timing-function:ease,ease,ease,ease,ease,var(--ease-out)] active:scale-97"

function level(signal: number): SignalLevel {
  const value = Math.round(signal)
  return (
    Number.isFinite(value) ? Math.min(Math.max(value, 0), 3) : 0
  ) as SignalLevel
}

// Three bars for how sure aceticket is. The word next to them carries the meaning.
export function SignalBars({
  signal,
  className,
}: {
  signal: number
  className?: string
}) {
  const value = level(signal)
  return (
    <span
      aria-hidden
      className={cn("inline-flex items-end gap-0.5", className)}
    >
      {BAR_HEIGHTS.map((height, i) => (
        <span
          key={height}
          className={cn(
            "w-[3px] rounded-[1px] transition-[background-color] duration-[260ms] ease-[ease]",
            height,
            i < value ? SIGNAL_COLOURS[value] : "bg-line"
          )}
        />
      ))}
    </span>
  )
}

// "Refresh changed tables" reads "Accept refresh changed tables". Acronyms keep their capitals.
function acceptLabel(label: string) {
  return /^[A-Z][a-z]/.test(label)
    ? `Accept ${label[0].toLowerCase()}${label.slice(1)}`
    : `Accept ${label}`
}

type SuggestionProps = {
  title: string
  // The first option is the suggestion. The others are alternatives.
  options: SuggestionOption[]
  onAccept?: (option: SuggestionOption) => void
  onUndo?: (option: SuggestionOption) => void
  defaultOpen?: boolean
  className?: string
}

// One suggested local action, with how sure it is, alternatives, and accept with undo.
export function Suggestion({
  title,
  options,
  onAccept,
  onUndo,
  defaultOpen = true,
  className,
}: SuggestionProps) {
  const [chosen, setChosen] = React.useState(0)
  const [accepted, setAccepted] = React.useState<number | null>(null)
  const [open, setOpen] = React.useState(defaultOpen)
  const actionsRef = React.useRef<HTMLDivElement>(null)
  const bodyId = React.useId()
  if (options.length === 0) return null

  const at = chosen < options.length ? chosen : 0
  const current = options[at]
  const isAccepted = accepted === at
  // The accept and undo buttons swap, so focus moves to the one that remains.
  const focusAction = () =>
    requestAnimationFrame(() =>
      actionsRef.current
        ?.querySelector<HTMLButtonElement>("button:last-of-type")
        ?.focus()
    )

  return (
    <section
      data-slot="suggestion"
      data-accepted={isAccepted || undefined}
      aria-label={title}
      className={cn(
        "@container w-full max-w-110 rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(!open)}
        className="group/header flex h-11 w-full items-center gap-2 rounded-t-lg pr-3 pl-4 text-left transition-[background-color] duration-[140ms] ease-[ease] outline-none hover:bg-sunken/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset @max-[21.25rem]:pl-3.5 pointer-coarse:h-12"
      >
        <LightbulbIcon aria-hidden className="size-4 shrink-0 text-run" />
        <span className="min-w-0 truncate font-medium">{title}</span>
        {at > 0 && (
          <Badge className="animate-enter [--enter-duration:300ms] [--enter-y:2px]">
            Alternative
          </Badge>
        )}
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "ml-auto size-4 shrink-0 text-ink-3 transition-[rotate,color] [transition-duration:280ms,140ms] [transition-timing-function:var(--ease-out),ease] group-hover/header:text-ink",
            !open && "-rotate-90"
          )}
        />
      </button>
      <Fold id={bodyId} open={open} duration={340}>
        <p
          key={at}
          className="animate-enter px-4 pb-3.5 whitespace-pre-line text-ink-2 [--enter-y:2px] @max-[21.25rem]:px-3.5 [&_strong]:font-medium [&_strong]:text-ink"
        >
          {current.reason}
        </p>
      </Fold>
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-2.5 gap-y-2 border-t py-2.5 pr-2.5 pl-4 @max-[21.25rem]:pl-3.5">
        <span
          className="inline-flex items-center gap-2 text-small text-ink-2"
          title={SIGNAL_WORDS[level(current.signal)]}
        >
          <SignalBars signal={current.signal} />
          {SIGNAL_WORDS[level(current.signal)]}
        </span>
        <div
          ref={actionsRef}
          className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2"
        >
          {isAccepted ? (
            <>
              <span
                role="status"
                className="inline-flex h-7 min-w-0 animate-enter items-center gap-1.5 rounded-md bg-ready-soft pr-2.5 pl-2 font-medium text-ready [--enter-duration:300ms] [--enter-y:2px]"
              >
                <CheckIcon aria-hidden className="size-3.5 shrink-0" />
                <span className="truncate">
                  <bdi>{current.label}</bdi> accepted
                </span>
              </span>
              <Button
                variant="outline"
                className={PRESS}
                onClick={() => {
                  setAccepted(null)
                  onUndo?.(current)
                  focusAction()
                }}
              >
                Undo
              </Button>
            </>
          ) : (
            <>
              {options.length > 1 && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button variant="outline" className={PRESS}>
                        <ArrowUpDownIcon aria-hidden data-icon="inline-start" />
                        Alternatives
                      </Button>
                    }
                  />
                  <DropdownMenuContent
                    align="end"
                    side="top"
                    // Drops in from 4 px below at 98% in 180 ms. It closes at once.
                    className="w-62 max-w-[calc(100vw-1.25rem)] origin-center [--enter-duration:180ms] [--enter-scale:0.98] [--enter-y:4px] data-open:animate-enter! data-closed:animate-none!"
                  >
                    <DropdownMenuRadioGroup
                      value={current.id}
                      onValueChange={(id) => {
                        setChosen(options.findIndex((o) => o.id === id))
                        setOpen(true)
                      }}
                    >
                      {options.map((option, i) => (
                        <DropdownMenuRadioItem
                          closeOnClick
                          key={option.id}
                          value={option.id}
                          className="min-h-8 transition-[background-color] duration-[90ms] ease-[ease-out] pointer-coarse:min-h-10"
                        >
                          <span className="min-w-0 flex-1 truncate">
                            {option.label}
                          </span>
                          {i === 0 && (
                            <Badge variant="run" className="shrink-0">
                              Suggested
                            </Badge>
                          )}
                          <SignalBars
                            signal={option.signal}
                            className="shrink-0"
                          />
                          <span className="sr-only">
                            {SIGNAL_WORDS[level(option.signal)]}
                          </span>
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <Button
                className={cn("max-w-full min-w-0", PRESS)}
                onClick={() => {
                  setAccepted(at)
                  onAccept?.(current)
                  focusAction()
                }}
              >
                <span className="truncate">{acceptLabel(current.label)}</span>
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
