import * as React from "react"

import { cn } from "@/lib/utils"

type FoldProps = Omit<React.ComponentProps<"div">, "children"> & {
  open: boolean
  // Height glide in ms. affectUI uses 320 to 460 ms.
  duration?: number
  // Fade in ms. Leave it out to keep the content opaque.
  fade?: number
  children: React.ReactNode
}

// Content that folds open and closed by height, as in affectUI.
// Closed content stays in the page but is inert, so it is out of the focus order and the accessibility tree.
export function Fold({
  open,
  duration = 380,
  fade,
  className,
  style,
  children,
  ...props
}: FoldProps) {
  return (
    <div
      data-slot="fold"
      data-open={open || undefined}
      inert={!open}
      className={cn(
        "grid ease-out",
        fade === undefined
          ? "transition-[grid-template-rows]"
          : "transition-[grid-template-rows,opacity]",
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        fade !== undefined && !open && "opacity-0",
        className
      )}
      style={{
        transitionDuration:
          fade === undefined ? `${duration}ms` : `${duration}ms, ${fade}ms`,
        // Height glides with ease-out. The fade uses plain ease, as in affectUI.
        transitionTimingFunction:
          fade === undefined ? undefined : "var(--ease-out), ease",
        ...style,
      }}
      {...props}
    >
      {/* Positioned, so hidden absolute labels inside stay clipped and add no scroll height when closed. */}
      <div className="relative min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
