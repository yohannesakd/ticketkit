import { ExternalLinkIcon, RotateCwIcon, SquareIcon } from "lucide-react"
import type { ReactNode } from "react"

import type { Service } from "@/lib/model"
import { InlineConfirm } from "@/components/product/inline-confirm"
import { RowAction } from "@/components/product/row-action"
import { StateMark } from "@/components/product/state-mark"

type ServiceLineProps = {
  service: Omit<Service, "port"> & { port?: number }
  onRestart?: () => void
  onStop?: () => void
  actions?: ReactNode
  children?: ReactNode
}

// One local service: name, port, state, and the actions its state allows.
export function ServiceLine({
  service,
  onRestart,
  onStop,
  actions,
  children,
}: ServiceLineProps) {
  const running = service.tone === "ready" || service.tone === "run"
  return (
    <div
      data-slot="service-line"
      className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1"
    >
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="font-medium">{service.name}</span>
        {service.port !== undefined && (
          <span className="font-mono text-small text-ink-2">
            :{service.port}
          </span>
        )}
        {service.detail && (
          <span className="truncate text-small text-ink-2">
            {service.detail}
          </span>
        )}
      </div>
      <StateMark tone={service.tone} word={service.word} />
      <div className="flex min-w-[4.5rem] shrink-0 justify-end">
        {actions ?? (
          <>
            {running && service.url && (
              <RowAction
                icon={ExternalLinkIcon}
                label={`Open ${service.name}`}
                href={service.url}
              />
            )}
            {onRestart && (
              <RowAction
                icon={RotateCwIcon}
                label={`Restart ${service.name}`}
                onClick={onRestart}
              />
            )}
            {running && onStop && (
              <InlineConfirm
                question={`Stop ${service.name}?`}
                confirm="Stop"
                onConfirm={onStop}
              >
                {(ask) => (
                  <RowAction
                    icon={SquareIcon}
                    label={`Stop ${service.name}`}
                    onClick={ask}
                  />
                )}
              </InlineConfirm>
            )}
          </>
        )}
      </div>
      {children && (
        <div className="flex w-full flex-wrap gap-x-2 gap-y-1 text-small text-ink-2">
          {children}
        </div>
      )}
    </div>
  )
}
