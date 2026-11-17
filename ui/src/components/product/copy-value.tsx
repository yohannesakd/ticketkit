import * as React from "react"
import { CheckIcon, CopyIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

const LAYER =
  "grid place-items-center [grid-area:1/1] [transition:opacity_200ms_ease,transform_300ms_var(--ease-out),filter_200ms_ease]"
const LAYER_OFF = "opacity-0 [filter:blur(2px)] [transform:scale(0.6)]"

type CopyButtonProps = {
  value: string
  // Spoken name, for example "branch".
  label: string
  size?: "icon-xs" | "icon-sm"
  className?: string
}

// Copies a value. The icon turns into a check for 1.6 s.
export function CopyButton({
  value,
  label,
  size = "icon-xs",
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(id)
  }, [copied])

  return (
    <>
      <Button
        variant="ghost"
        size={size}
        aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
        title={copied ? "Copied" : `Copy ${label}`}
        className={cn(
          "shrink-0 duration-[160ms]",
          copied ? "text-ready" : "text-ink-3 hover:text-ink",
          className
        )}
        onClick={() =>
          navigator.clipboard.writeText(value).then(() => setCopied(true))
        }
      >
        {/* The icon gives a little when pressed. The copy icon blurs away while the check comes in. */}
        <span className="grid transition-transform duration-[160ms] ease-out group-active/button:scale-90">
          <span className={cn(LAYER, copied && LAYER_OFF)}>
            <CopyIcon aria-hidden />
          </span>
          <span className={cn(LAYER, !copied && LAYER_OFF)}>
            <CheckIcon aria-hidden />
          </span>
        </span>
      </Button>
      <span aria-live="polite" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </>
  )
}

// A mono value the engineer pastes elsewhere: branch, path, port, URL.
export function CopyValue({
  value,
  label,
  className,
}: {
  value: string
  label: string
  className?: string
}) {
  return (
    <span
      data-slot="copy-value"
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1",
        className
      )}
    >
      <span className="truncate font-mono text-small" title={value}>
        {value}
      </span>
      <CopyButton value={value} label={label} />
    </span>
  )
}
