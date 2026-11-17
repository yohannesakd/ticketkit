import * as React from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/product/copy-value"

const OPEN_MAX = 640

// Objects and JSON strings print with two spaces and get colour. Other text shows as it is.
export function toCodeText(value: unknown): { text: string; json: boolean } {
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return {
          text: JSON.stringify(JSON.parse(trimmed), null, 2),
          json: true,
        }
      } catch {
        return { text: value, json: false }
      }
    }
    return { text: value, json: false }
  }
  try {
    const text = JSON.stringify(value, null, 2)
    if (text !== undefined) return { text, json: true }
  } catch {
    // Circular objects and BigInt values fall through to String().
  }
  return { text: String(value), json: false }
}

const TOKEN =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g

function highlight(text: string) {
  const parts: React.ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(TOKEN)) {
    const at = match.index
    if (at > last) parts.push(text.slice(last, at))
    const [whole, string, colon, literal, number] = match
    if (string && colon) {
      parts.push(
        <span key={at} className="text-ink">
          {string}
        </span>,
        colon
      )
    } else if (string) {
      parts.push(
        <span key={at} className="text-code-string">
          {string}
        </span>
      )
    } else if (literal) {
      parts.push(
        <span key={at} className="text-code-literal">
          {literal}
        </span>
      )
    } else if (number) {
      parts.push(
        <span key={at} className="text-code-number">
          {number}
        </span>
      )
    } else parts.push(whole)
    last = at + whole.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

type CodeBlockProps = {
  label: string
  value: unknown
  // Height in px after which the block stops with a fade and "Show all".
  maxHeight?: number
  className?: string
}

// A labelled code value with copy. Long values stop at maxHeight until the reader asks for all.
export function CodeBlock({
  label,
  value,
  maxHeight = 220,
  className,
}: CodeBlockProps) {
  const { text, json } = toCodeText(value)
  const preRef = React.useRef<HTMLPreElement>(null)
  const [height, setHeight] = React.useState(0)
  const [full, setFull] = React.useState(false)
  const id = React.useId()

  // Measures before the first paint, so the cap is in place and does not glide in.
  React.useLayoutEffect(() => {
    const pre = preRef.current!
    const measure = () => setHeight(pre.scrollHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(pre)
    return () => observer.disconnect()
  }, [])

  const capped = height > maxHeight + 24
  const scroll = height + 2 > OPEN_MAX && (full || !capped)
  return (
    <section
      data-slot="code-block"
      aria-label={label}
      className={cn("flex flex-col gap-1.5", className)}
    >
      <div className="flex min-h-7 items-center justify-between">
        <h4 className="text-small font-medium text-ink-2">{label}</h4>
        <CopyButton
          value={text}
          label={label.toLowerCase()}
          size="icon-sm"
          className="duration-[160ms] ease-[ease]"
        />
      </div>
      <div
        id={id}
        className={cn(
          "relative rounded-md border bg-canvas transition-[max-height] duration-[420ms] ease-out",
          scroll ? "overflow-auto" : "overflow-hidden"
        )}
        style={{
          maxHeight: capped
            ? full
              ? Math.min(height + 2, OPEN_MAX)
              : maxHeight
            : scroll
              ? OPEN_MAX
              : undefined,
        }}
      >
        <pre
          ref={preRef}
          className="px-3 py-2.5 font-mono text-small [overflow-wrap:anywhere] whitespace-pre-wrap [tab-size:2] text-ink-3"
        >
          {json ? highlight(text) : <span className="text-ink">{text}</span>}
        </pre>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-linear-to-t from-canvas transition-opacity duration-[240ms] ease-[ease]",
            (!capped || full) && "opacity-0"
          )}
        />
      </div>
      {capped && (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={full}
          aria-controls={id}
          className="-ml-2 self-start text-ink-2 duration-[160ms] ease-[ease]"
          onClick={() => setFull(!full)}
        >
          {full ? "Show less" : "Show all"}
        </Button>
      )}
    </section>
  )
}
