import * as React from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { CopyButton } from "@/components/product/copy-value"
import { RowAction } from "@/components/product/row-action"

type DocumentActionsProps = {
  // The text on screen. Copy puts it on the clipboard.
  text: string
  // Spoken name, for example "plan".
  label: string
  // How many versions there are. The switcher shows from 2 on.
  versions?: number
  // The version on screen, from 0.
  version?: number
  onVersionChange?: (index: number) => void
  // The T3 thread that wrote the document.
  href?: string
  className?: string
}

const format = new Intl.NumberFormat("en-US").format

// Actions under a plan or a review: copy, step through versions, open in T3.
export function DocumentActions({
  text,
  label,
  versions = 1,
  version = versions - 1,
  onVersionChange,
  href,
  className,
}: DocumentActionsProps) {
  const go = (next: number) =>
    onVersionChange?.(Math.min(Math.max(next, 0), versions - 1))
  const open = versions > 1
  return (
    <div
      data-slot="document-actions"
      role="toolbar"
      aria-label={`${label} actions`}
      className={cn("flex items-center gap-0.5", className)}
    >
      <span className="flex items-center">
        <CopyButton value={text} label={label} size="icon-sm" />
        {/* The switcher unfolds sideways once there are two versions. */}
        <span
          inert={!open}
          className={cn(
            "grid transition-[grid-template-columns,opacity] ease-[var(--ease-out),ease]",
            open
              ? "grid-cols-[1fr] opacity-100 delay-[0ms,100ms] duration-[420ms,320ms]"
              : "grid-cols-[0fr] opacity-0 duration-[420ms,220ms]"
          )}
        >
          <span className="flex min-w-0 items-center overflow-hidden">
            <RowAction
              icon={ChevronLeftIcon}
              label="Older version"
              disabled={version <= 0}
              onClick={() => go(version - 1)}
              className="ml-0.5 duration-[160ms]"
            />
            <span
              aria-live="polite"
              className="min-w-9 text-center font-mono text-small text-ink-2"
            >
              <span className="sr-only">Version </span>
              <Swap id={String(version)}>{format(version + 1)}</Swap>
              <span aria-hidden>/</span>
              <span className="sr-only"> of </span>
              <Swap id={String(versions)}>{format(versions)}</Swap>
            </span>
            <RowAction
              icon={ChevronRightIcon}
              label="Newer version"
              disabled={version >= versions - 1}
              onClick={() => go(version + 1)}
              className="duration-[160ms]"
            />
          </span>
        </span>
      </span>
      {href && (
        <RowAction
          icon={ExternalLinkIcon}
          label={`Open the ${label} in T3`}
          href={href}
          className={PRESS}
        />
      )}
    </div>
  )
}

// The icon gives a little when pressed.
const PRESS =
  "duration-[160ms] [&_svg]:transition-transform [&_svg]:duration-[160ms] [&_svg]:ease-out [&:active_svg]:scale-90"

// Document text that crossfades when the version changes. The old text fades out underneath
// while the new one fades in, and the block glides to its new height.
export function DocumentText({
  version,
  className,
  children,
}: {
  version: string | number
  className?: string
  children: React.ReactNode
}) {
  const inner = React.useRef<HTMLDivElement>(null)
  const [height, setHeight] = React.useState<number>()
  React.useEffect(() => {
    const node = inner.current
    if (!node) return
    const observer = new ResizeObserver(() => setHeight(node.offsetHeight))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      data-slot="document-text"
      style={{ height }}
      className={cn(
        "overflow-hidden transition-[height] duration-[360ms] ease-out",
        className
      )}
    >
      <div ref={inner} className="min-w-0 [overflow-wrap:anywhere]">
        <Swap id={String(version)} block>
          {children}
        </Swap>
      </div>
    </div>
  )
}

// Content that changes without a jump: the old one fades out underneath while the new one fades in.
// Inline swaps fade in 300 ms and out 220 ms. Block swaps fade in 420 ms from a stronger blur and out 260 ms.
function Swap({
  id,
  block,
  children,
}: {
  id: string
  block?: boolean
  children: React.ReactNode
}) {
  const [shown, setShown] = React.useState({ id, node: children })
  const [leaving, setLeaving] = React.useState<typeof shown | null>(null)
  if (shown.id !== id) {
    setLeaving(shown)
    setShown({ id, node: children })
  }
  React.useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setLeaving(null), 300)
    return () => clearTimeout(timer)
  }, [leaving])
  const Tag = block ? "div" : "span"
  const item = cn(
    "min-w-0 [grid-area:1/1]",
    block ? "block" : "inline-flex items-center justify-center"
  )
  return (
    <Tag className={block ? "grid" : "inline-grid min-w-0"}>
      {leaving && (
        <Tag
          key={`out-${leaving.id}`}
          aria-hidden
          className={cn(
            item,
            "animate-exit [--exit-blur:2px] [animation-timing-function:ease]",
            block ? "[--exit-duration:260ms]" : "[--exit-duration:220ms]"
          )}
        >
          {leaving.node}
        </Tag>
      )}
      <Tag
        key={id}
        className={cn(
          item,
          "animate-enter [--enter-ease:ease] [--enter-y:0px]",
          block
            ? "[--enter-blur:3px] [--enter-duration:420ms]"
            : "[--enter-blur:2px] [--enter-duration:300ms]"
        )}
      >
        {children}
      </Tag>
    </Tag>
  )
}
