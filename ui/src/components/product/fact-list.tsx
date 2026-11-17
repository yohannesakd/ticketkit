import * as React from "react"

import { cn } from "@/lib/utils"

export type Fact = {
  label: string
  value: React.ReactNode
  // Paths, ports, branches, and times read in the mono face.
  mono?: boolean
}

export function FactList({
  facts,
  className,
}: {
  facts: Fact[]
  className?: string
}) {
  return (
    <dl
      data-slot="fact-list"
      className={cn(
        "grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1",
        className
      )}
    >
      {facts.map((fact) => (
        <React.Fragment key={fact.label}>
          <dt className="text-small text-ink-2">{fact.label}</dt>
          <dd
            className={cn(
              "min-w-0 break-words",
              fact.mono ? "font-mono text-small" : "text-body"
            )}
          >
            {fact.value}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  )
}
