import * as React from "react"
import { CircleXIcon, PlugZapIcon, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type ViewStateProps =
  | { kind: "loading"; rows?: number; className?: string }
  | {
      kind: "empty" | "error" | "offline"
      title: string
      // What happened and what to do next, in one or two sentences.
      children: React.ReactNode
      action?: React.ReactNode
      icon?: LucideIcon
      className?: string
    }

const ICONS: Record<"error" | "offline", LucideIcon> = {
  error: CircleXIcon,
  offline: PlugZapIcon,
}

// Every view that loads data has these four states besides its content.
export function ViewState(props: ViewStateProps) {
  if (props.kind === "loading") {
    return (
      <div
        data-slot="view-state"
        aria-busy
        className={cn("flex flex-col gap-1 p-1", props.className)}
      >
        <span className="sr-only">Loading</span>
        {Array.from({ length: props.rows ?? 3 }, (_, i) => (
          <div key={i} aria-hidden className="flex h-8 items-center gap-3 px-2">
            <span className="h-2.5 w-14 rounded-sm bg-sunken" />
            <span
              className="h-2.5 flex-1 rounded-sm bg-sunken"
              style={{ maxWidth: `${60 - i * 12}%` }}
            />
          </div>
        ))}
      </div>
    )
  }
  const { kind, title, children, action, className } = props
  const Icon = props.icon ?? (kind === "empty" ? null : ICONS[kind])
  return (
    <div
      data-slot="view-state"
      role={kind === "error" ? "alert" : undefined}
      className={cn(
        "flex flex-col items-center gap-1 px-6 py-8 text-center",
        className
      )}
    >
      {Icon && (
        <Icon
          aria-hidden
          className={cn(
            "mb-1 size-5",
            kind === "error" ? "text-stop" : "text-ink-3"
          )}
        />
      )}
      <p className="font-semibold">{title}</p>
      <div className="max-w-xs text-pretty text-ink-2">{children}</div>
      {action && <div className="mt-3 flex items-center gap-2">{action}</div>}
    </div>
  )
}
