import * as React from "react"
import { InfoIcon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Tone } from "@/lib/model"
import { TONES } from "@/components/product/state-mark"
import { Button } from "@/components/ui/button"

type BannerProps = {
  // `idle` is a neutral notice, such as an update.
  tone: Tone
  title: string
  children?: React.ReactNode
  action?: React.ReactNode
  onDismiss?: () => void
  className?: string
}

// A notice about the whole view, such as the daemon being offline. One per view at most.
export function Banner({
  tone,
  title,
  children,
  action,
  onDismiss,
  className,
}: BannerProps) {
  const { icon, text, soft } = TONES[tone]
  const Icon = tone === "idle" ? InfoIcon : icon
  return (
    <div
      data-slot="banner"
      role={tone === "stop" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-lg px-3 py-2",
        soft,
        className
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "idle" ? "text-ink-2" : text
        )}
      />
      {/* The action moves under the text when both do not fit on one line. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-[1_1_14rem]">
          <p
            className={cn("font-semibold", tone === "idle" ? "text-ink" : text)}
          >
            {title}
          </p>
          {children && <div className="text-ink-2">{children}</div>}
        </div>
        {action && (
          <div className="flex shrink-0 items-center gap-1">{action}</div>
        )}
      </div>
      {onDismiss && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="-mr-1 text-ink-2"
        >
          <XIcon aria-hidden />
        </Button>
      )}
    </div>
  )
}
