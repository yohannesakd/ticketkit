import * as React from "react"
import {
  ChevronDownIcon,
  CircleXIcon,
  RotateCcwIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatDuration } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { CodeBlock } from "@/components/product/code-block"
import { Fold } from "@/components/product/fold"

export type CallStatus = "running" | "done" | "failed"

// One call: an agent tool call or a local command.
export type Call = {
  id: string
  // As the caller names it, for example "run_tests" or "npm install".
  name: string
  summary?: string
  icon?: LucideIcon
  status: CallStatus
  args?: unknown
  result?: unknown
  error?: string
  // Milliseconds since the epoch. The live time counts from here.
  startedAt?: number
  // Final duration in milliseconds.
  duration?: number
}

// Ticks every 100 ms while running. Returns the time since `from`, or the last value after it stops.
function useElapsed(running: boolean, from: number | undefined) {
  const [elapsed, setElapsed] = React.useState<number>()
  React.useEffect(() => {
    if (!running) return
    const start = from ?? Date.now()
    const tick = () => setElapsed(Date.now() - start)
    const id = setInterval(tick, 100)
    const first = setTimeout(tick)
    return () => {
      clearInterval(id)
      clearTimeout(first)
    }
  }, [running, from])
  return elapsed
}

function useOpen(
  defaultOpen: boolean,
  open: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined
) {
  const [inner, setInner] = React.useState(defaultOpen)
  const value = open ?? inner
  const set = (next: boolean) => {
    if (open === undefined) setInner(next)
    onOpenChange?.(next)
  }
  return [value, set, setInner] as const
}

// The fold glides by height on the main curve and fades on the plain ease.
const FOLD_EASE = { transitionTimingFunction: "var(--ease-out), ease" }

function CallStatusMark({
  status,
  time,
}: {
  status: CallStatus
  time?: number
}) {
  return (
    <span
      key={status}
      className="inline-flex shrink-0 animate-enter items-center gap-1.5 [--enter-blur:2px] [--enter-y:3px]"
    >
      {status === "running" && (
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-3.5 animate-spin fill-none stroke-2 [animation-duration:800ms]"
        >
          <circle cx="12" cy="12" r="10" className="stroke-line" />
          <path
            d="M12 2a10 10 0 0 1 10 10"
            className="stroke-run [stroke-linecap:round]"
          />
        </svg>
      )}
      {status === "done" && (
        // The mark pops past its size, then the check draws itself.
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-3.5 animate-enter fill-none stroke-ready stroke-2 [--enter-blur:0px] [--enter-duration:460ms] [--enter-ease:var(--ease-overshoot)] [--enter-scale:0.6] [--enter-y:0] [stroke-linecap:round] [stroke-linejoin:round]"
        >
          <circle cx="12" cy="12" r="10" />
          <path
            d="m9 12 2 2 4-4"
            pathLength={1}
            className="animate-draw [animation-delay:160ms] [stroke-dasharray:1] [stroke-dashoffset:1] motion-reduce:[stroke-dashoffset:0]"
          />
        </svg>
      )}
      {status === "failed" && (
        <CircleXIcon aria-hidden className="size-3.5 text-stop" />
      )}
      {status === "failed" ? (
        <span className="text-small font-medium text-stop">Failed</span>
      ) : (
        time !== undefined && (
          <span className="font-mono text-small text-ink-3">
            {formatDuration(time, status === "running")}
          </span>
        )
      )}
    </span>
  )
}

type CallCardProps = Call & {
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  // Opens the card when the call fails, and closes it again when it runs, unless someone toggled it.
  openOnError?: boolean
  onRetry?: () => void
  maxCodeHeight?: number
  className?: string
}

// One call in a line: name, summary, state, and time. It opens to the arguments, result, and error.
export function CallCard({
  name,
  summary,
  icon: Icon = WrenchIcon,
  status,
  args,
  result,
  error,
  startedAt,
  duration,
  defaultOpen,
  open,
  onOpenChange,
  openOnError = true,
  onRetry,
  maxCodeHeight,
  className,
}: CallCardProps) {
  const autoOpen = openOnError && status === "failed"
  const [isOpen, setOpen, setInner] = useOpen(
    defaultOpen ?? autoOpen,
    open,
    onOpenChange
  )
  // True while the card is open only because the call failed.
  const [auto, setAuto] = React.useState(defaultOpen === undefined && autoOpen)
  const [previous, setPrevious] = React.useState(status)
  if (status !== previous) {
    setPrevious(status)
    if (openOnError && open === undefined) {
      if (status === "failed" && !isOpen) {
        setInner(true)
        setAuto(true)
      } else if (previous === "failed" && auto) {
        setInner(false)
        setAuto(false)
      }
    }
  }

  const elapsed = useElapsed(status === "running", startedAt)
  const time = status === "running" ? (elapsed ?? 0) : (duration ?? elapsed)
  const bodyId = React.useId()
  const announce =
    status === "running"
      ? `${name} running`
      : status === "done"
        ? `${name} finished`
        : `${name} failed: ${error ?? "The call failed."}`

  return (
    <div
      data-slot="call-card"
      data-status={status}
      className={cn(
        "overflow-hidden rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <span role="status" aria-live="polite" className="sr-only">
        {announce}
      </span>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={bodyId}
        onClick={() => {
          setAuto(false)
          setOpen(!isOpen)
        }}
        className="group/header flex min-h-11 w-full items-center gap-2.5 px-3.5 text-left transition-colors duration-[160ms] ease-[ease] outline-none hover:bg-sunken/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-13"
      >
        <Icon aria-hidden className="size-4 shrink-0 text-ink-3" />
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span
            className="max-w-[55%] shrink-0 truncate font-mono text-small font-medium text-ink"
            title={name}
          >
            {name}
          </span>
          {summary && (
            <span
              className="min-w-0 flex-1 truncate text-ink-2"
              title={summary}
            >
              {summary}
            </span>
          )}
        </span>
        <CallStatusMark status={status} time={time} />
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-ink-3 transition-[rotate,color] duration-[360ms,160ms] ease-[var(--ease-out),ease] group-hover/header:text-ink",
            isOpen && "rotate-180"
          )}
        />
      </button>
      <Fold
        open={isOpen}
        duration={380}
        fade={240}
        id={bodyId}
        style={FOLD_EASE}
      >
        <div className="grid gap-3.5 border-t px-3.5 pt-3 pb-3.5">
          {status === "failed" && (
            <div className="flex min-h-11 items-start gap-2 rounded-md bg-stop-soft py-2 pr-2 pl-3">
              <CircleXIcon
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-stop"
              />
              <p className="max-h-50 min-w-0 flex-1 overflow-auto whitespace-pre-line text-stop">
                {error ?? "The call failed."}
              </p>
              {onRetry && (
                <Button
                  variant="outline"
                  className="duration-[160ms] ease-[ease]"
                  onClick={onRetry}
                >
                  {/* Turns a little while pressed and springs back on release. */}
                  <RotateCcwIcon
                    aria-hidden
                    data-icon="inline-start"
                    className="group-active/button:-rotate-60 group-active/button:transition-[rotate] group-active/button:duration-[200ms] group-active/button:ease-out"
                  />
                  Retry
                </Button>
              )}
            </div>
          )}
          {args !== undefined && (
            <CodeBlock
              label="Arguments"
              value={args}
              maxHeight={maxCodeHeight}
            />
          )}
          {result !== undefined ? (
            <CodeBlock
              label="Result"
              value={result}
              maxHeight={maxCodeHeight}
            />
          ) : (
            status === "running" && (
              <div className="flex flex-col gap-1.5">
                <h4 className="flex min-h-7 items-center text-small font-medium text-ink-2">
                  Result
                </h4>
                <p className="text-ink-3">Waiting for the result</p>
              </div>
            )
          )}
          {status === "done" && args === undefined && result === undefined && (
            <p className="text-ink-3">No arguments or result.</p>
          )}
        </div>
      </Fold>
    </div>
  )
}

type CallGroupProps = {
  calls: Call[]
  // Label once every call has finished. Defaults to "Used 3 tools".
  label?: string
  runningLabel?: string
  // Total in milliseconds. Otherwise the sum of the calls.
  duration?: number
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onRetry?: (call: Call) => void
  className?: string
}

// Several calls folded into one line: "Used 3 tools · 1 failed · 2.4s".
export function CallGroup({
  calls,
  label,
  runningLabel = "Using tools",
  duration,
  defaultOpen = false,
  open,
  onOpenChange,
  onRetry,
  className,
}: CallGroupProps) {
  const [isOpen, setOpen] = useOpen(defaultOpen, open, onOpenChange)
  const running = calls.some((call) => call.status === "running")
  const failed = calls.filter((call) => call.status === "failed").length
  const starts = calls
    .filter((call) => call.status === "running" && call.startedAt !== undefined)
    .map((call) => call.startedAt!)
  const elapsed = useElapsed(
    running,
    starts.length ? Math.min(...starts) : undefined
  )
  const sum = calls.every((call) => call.duration !== undefined)
    ? calls.reduce((total, call) => total + call.duration!, 0)
    : undefined
  const time = running ? (elapsed ?? 0) : (duration ?? sum ?? elapsed)
  const count = new Intl.NumberFormat("en").format(calls.length)
  const title = running
    ? runningLabel
    : (label ?? `Used ${count} ${calls.length === 1 ? "tool" : "tools"}`)
  const listId = React.useId()

  return (
    <div data-slot="call-group" className={cn("grid", className)}>
      <span role="status" aria-live="polite" className="sr-only">
        {running
          ? runningLabel
          : `${title}${failed ? `, ${failed} failed` : ""}`}
      </span>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => setOpen(!isOpen)}
        className="group/header -ml-1.5 inline-flex min-h-8 items-center gap-2 justify-self-start rounded-md py-1 pr-2.5 pl-1.5 transition-colors duration-[160ms] ease-[ease] outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden className="flex">
          {calls.slice(-3).map((call) => {
            const CallIcon = call.icon ?? WrenchIcon
            return (
              <span
                key={call.id}
                className="-ml-1 grid size-5.5 animate-enter place-items-center rounded-md border bg-raised [--enter-duration:420ms] [--enter-scale:0.6] [--enter-y:0] first:ml-0"
              >
                <CallIcon className="size-3 text-ink-3" />
              </span>
            )
          })}
        </span>
        <span
          key={running ? "running" : "done"}
          className="flex animate-enter items-center gap-2 [--enter-blur:2px] [--enter-y:3px]"
        >
          <span
            data-text={title}
            className={cn(
              "relative font-medium",
              running
                ? "text-ink-2 after:pointer-events-none after:absolute after:inset-0 after:animate-shimmer after:truncate after:bg-[linear-gradient(90deg,transparent_38%,var(--color-ink)_50%,transparent_62%)] after:bg-size-[300%_100%] after:bg-clip-text after:bg-no-repeat after:text-transparent after:content-[attr(data-text)] after:[animation-duration:1.8s] motion-reduce:after:hidden"
                : "text-ink"
            )}
          >
            {title}
          </span>
          {!running && failed > 0 && (
            <span className="font-medium text-stop">· {failed} failed</span>
          )}
          {time !== undefined && (
            <span className="font-mono text-small text-ink-3">
              · {formatDuration(time, running)}
            </span>
          )}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3.5 text-ink-3 transition-[rotate,color] duration-[360ms,160ms] ease-[var(--ease-out),ease] group-hover/header:text-ink",
            isOpen && "rotate-180"
          )}
        />
      </button>
      <Fold
        open={isOpen}
        duration={380}
        fade={240}
        id={listId}
        style={FOLD_EASE}
      >
        <div className="flex flex-col gap-2 pt-1.5 pb-0.5">
          {calls.map((call) => (
            <CallCard
              key={call.id}
              {...call}
              onRetry={onRetry && (() => onRetry(call))}
            />
          ))}
        </div>
      </Fold>
    </div>
  )
}
