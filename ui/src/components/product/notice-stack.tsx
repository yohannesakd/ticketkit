import * as React from "react"
import { ExternalLinkIcon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

export type Notice = {
  id: string
  // A short label, for example "Update".
  badge?: string
  title: string
  text: string
  action?: {
    label: string
    href?: string
    onClick?: () => void
    external?: boolean
  }
}

type NoticeStackProps = {
  notices: Notice[]
  onDismiss?: (notice: Notice) => void
  className?: string
}

const OFFSET = 12
const SHOWN = 3
// The leaving card slides away for this long before it is removed.
const LEAVE_MS = 320

// Notices that do not describe live state, stacked one behind the other. Dismiss the front one to read the next.
export function NoticeStack({
  notices,
  onDismiss,
  className,
}: NoticeStackProps) {
  const [dismissed, setDismissed] = React.useState<ReadonlySet<string>>(
    new Set()
  )
  const [leaving, setLeaving] = React.useState<ReadonlySet<string>>(new Set())
  const [heights, setHeights] = React.useState<Record<string, number>>({})
  const nodes = React.useRef(new Map<string, HTMLElement>())
  const closeButtons = React.useRef(new Map<string, HTMLButtonElement>())
  const focusFront = React.useRef(false)

  const live = notices.filter((n) => !dismissed.has(n.id))
  const stack = live.filter((n) => !leaving.has(n.id))
  const front = stack[0]
  const frontHeight = front ? (heights[front.id] ?? 0) : 0

  // Measure before the first paint too, so the stack does not glide open on mount.
  React.useLayoutEffect(() => {
    const measure = () =>
      setHeights(
        Object.fromEntries(
          [...nodes.current].map(([id, node]) => [id, node.offsetHeight])
        )
      )
    measure()
    const observer = new ResizeObserver(measure)
    nodes.current.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [live.length])

  // After a dismiss, focus moves to the close button of the new front notice.
  React.useEffect(() => {
    if (!focusFront.current) return
    focusFront.current = false
    if (front) closeButtons.current.get(front.id)?.focus()
  }, [front])

  const dismiss = (notice: Notice) => {
    setLeaving((all) => new Set(all).add(notice.id))
    onDismiss?.(notice)
    focusFront.current = true
    window.setTimeout(() => {
      setDismissed((all) => new Set(all).add(notice.id))
      setLeaving((all) => {
        const next = new Set(all)
        next.delete(notice.id)
        return next
      })
    }, LEAVE_MS)
  }

  const height = stack.length
    ? frontHeight + Math.min(stack.length - 1, SHOWN - 1) * OFFSET
    : 0

  return (
    <section
      data-slot="notice-stack"
      aria-label="Notices"
      className={cn(
        "@container relative w-full max-w-95 transition-[height] duration-[460ms] ease-out",
        className
      )}
      style={{ height }}
    >
      {live.map((notice) => {
        const isLeaving = leaving.has(notice.id)
        const depth = isLeaving ? 0 : stack.indexOf(notice)
        if (depth > SHOWN) return null
        const own = heights[notice.id] ?? frontHeight
        const behind = depth > 0
        const y =
          frontHeight - Math.min(own, frontHeight || own) + depth * OFFSET
        return (
          <article
            key={notice.id}
            ref={(node) => {
              if (node) nodes.current.set(notice.id, node)
              else nodes.current.delete(notice.id)
            }}
            data-id={notice.id}
            aria-labelledby={`${notice.id}-title`}
            aria-hidden={behind || undefined}
            inert={behind || isLeaving}
            className={cn(
              "absolute inset-x-0 top-0 origin-bottom overflow-hidden rounded-xl bg-raised shadow-card",
              // The leaving card slides right and shrinks a little while it fades.
              isLeaving
                ? "transition-[transform,opacity] duration-[320ms,240ms] ease-[var(--ease-out),ease]"
                : "transition-[transform,opacity,box-shadow] duration-[460ms,300ms,300ms] ease-[var(--ease-out),ease,ease]",
              (isLeaving || depth === SHOWN) && "opacity-0"
            )}
            style={{
              zIndex: 10 - depth,
              transform: isLeaving
                ? "translateX(40px) scale(0.98)"
                : `translateY(${y}px) scale(${1 - Math.min(depth, SHOWN - 1) * 0.05})`,
              maxHeight: behind && frontHeight ? frontHeight : undefined,
            }}
          >
            {/* Cards behind and the leaving card show only their edge. */}
            <Orbit
              className={cn(
                "transition-[opacity] duration-[260ms] ease-[ease]",
                (behind || isLeaving) && "opacity-0"
              )}
            />
            <div
              className={cn(
                "relative pt-3 pr-3 pb-4 pl-4 transition-[opacity] duration-[260ms] ease-[ease] @max-[21.25rem]:pt-2.5 @max-[21.25rem]:pr-2.5 @max-[21.25rem]:pb-3.5 @max-[21.25rem]:pl-3.5",
                (behind || isLeaving) && "opacity-0"
              )}
            >
              <div className="mb-2 flex min-h-7 items-center justify-between gap-2">
                {notice.badge ? (
                  <Badge className="truncate">{notice.badge}</Badge>
                ) : (
                  <span />
                )}
                <Button
                  ref={(node: HTMLButtonElement | null) => {
                    if (node) closeButtons.current.set(notice.id, node)
                    else closeButtons.current.delete(notice.id)
                  }}
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Dismiss ${notice.title}`}
                  className="text-ink-3 transition-[background-color,color] duration-[140ms] ease-[ease] hover:text-ink"
                  onClick={() => dismiss(notice)}
                >
                  <XIcon aria-hidden />
                </Button>
              </div>
              <h3
                id={`${notice.id}-title`}
                className="text-heading font-semibold [overflow-wrap:anywhere]"
              >
                {notice.title}
              </h3>
              <p className="mt-0.5 max-w-[38ch] [overflow-wrap:anywhere] whitespace-pre-line text-ink-2 @max-[21.25rem]:max-w-none">
                {notice.text}
              </p>
              {notice.action && (
                <Button
                  variant="outline"
                  className="mt-3 transition-[background-color,box-shadow,scale] duration-[140ms,140ms,160ms] ease-[ease,ease,var(--ease-out)] active:scale-97"
                  onClick={notice.action.onClick}
                  {...(notice.action.href
                    ? {
                        nativeButton: false,
                        render: (
                          <a
                            href={notice.action.href}
                            {...(notice.action.external
                              ? { target: "_blank", rel: "noreferrer" }
                              : {})}
                          />
                        ),
                      }
                    : {})}
                >
                  {notice.action.label}
                  {notice.action.external && (
                    <ExternalLinkIcon aria-hidden data-icon="inline-end" />
                  )}
                </Button>
              )}
            </div>
          </article>
        )
      })}
    </section>
  )
}

// Quiet line art in the top-right corner. It fades out before it reaches the text.
function Orbit({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 220 160"
      className={cn(
        "pointer-events-none absolute top-0 right-0 h-40 w-55 [mask-image:radial-gradient(100%_100%_at_100%_0%,black_10%,transparent_55%)] fill-none stroke-line-strong/60 [stroke-width:0.75]",
        className
      )}
    >
      <circle cx="190" cy="10" r="46" />
      <circle cx="190" cy="10" r="86" />
      <circle cx="190" cy="10" r="128" />
      <path d="M60 160 220 0M0 58h220M150 0v160" />
      <circle cx="150" cy="58" r="3.5" className="fill-run stroke-none" />
    </svg>
  )
}
