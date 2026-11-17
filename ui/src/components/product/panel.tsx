import * as React from "react"

import { cn } from "@/lib/utils"

// The one container: a raised surface with an optional header. Panels do not nest.
export function Panel({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      data-slot="panel"
      className={cn(
        "flex min-h-0 flex-col rounded-xl bg-raised shadow-card",
        className
      )}
      {...props}
    />
  )
}

type PanelHeaderProps = {
  title: string
  count?: number
  actions?: React.ReactNode
  className?: string
}

export function PanelHeader({
  title,
  count,
  actions,
  className,
}: PanelHeaderProps) {
  return (
    <header
      data-slot="panel-header"
      className={cn(
        "flex min-h-10 items-center gap-2 border-b py-1 pr-1.5 pl-3",
        className
      )}
    >
      <h2 className="text-body font-semibold">{title}</h2>
      {count !== undefined && (
        <span className="font-mono text-small text-ink-3">{count}</span>
      )}
      {actions && (
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      )}
    </header>
  )
}

export function PanelBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-body"
      className={cn("min-h-0 flex-1 overflow-auto p-1", className)}
      {...props}
    />
  )
}
