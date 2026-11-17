import * as React from "react"
import { ChevronDownIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Tone } from "@/lib/model"
import { TONES } from "@/components/product/state-mark"
import { Fold } from "@/components/product/fold"

type DetailFoldProps = {
  // One line that says what happened, for example "Ran 4 checks".
  status: string
  details?: string[]
  tone?: Tone
  defaultOpen?: boolean
  className?: string
}

// A status line that folds open to the steps behind it.
export function DetailFold({
  status,
  details = [],
  tone = "ready",
  defaultOpen = false,
  className,
}: DetailFoldProps) {
  const [open, setOpen] = React.useState(defaultOpen)
  const listId = React.useId()
  const { icon: Icon, text } = TONES[tone]
  const empty = details.length === 0

  return (
    <div data-slot="detail-fold" className={cn("min-w-0", className)}>
      <button
        type="button"
        disabled={empty}
        aria-expanded={empty ? undefined : open}
        aria-controls={empty ? undefined : listId}
        onClick={() => setOpen(!open)}
        className="group/fold inline-flex h-7 max-w-full items-center gap-1.5 rounded-md pr-1 pl-1.5 font-medium transition-colors duration-[160ms] ease-[ease] outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:hover:bg-sunken pointer-coarse:h-9"
      >
        <Icon aria-hidden className={cn("size-4 shrink-0", text)} />
        <span className="truncate" title={status}>
          {status}
        </span>
        {!empty && (
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-ink-3 transition-[rotate,color] duration-[260ms,160ms] ease-[var(--ease-out),ease] group-hover/fold:text-ink motion-reduce:transition-none",
              open && "rotate-180"
            )}
          />
        )}
      </button>
      {!empty && (
        <Fold open={open} duration={320} id={listId}>
          <ul className="pl-7">
            {details.map((detail, i) => (
              <li
                key={i}
                // Closing, the lines fade out fast. Opening, they come in one after another.
                style={{
                  transitionDelay: open ? `${60 + i * 60}ms` : undefined,
                }}
                className={cn(
                  "relative mt-1 text-ink-2 transition-[opacity,translate] ease-[ease,var(--ease-out)] before:absolute before:-top-[3px] before:-left-[14.5px] before:h-[13.5px] before:w-[9px] before:rounded-bl-[5px] before:border-b before:border-l before:border-line-strong/50 before:content-[''] first:mt-0.5 first:before:-top-1.5 first:before:h-[16.5px] motion-reduce:transition-none",
                  open
                    ? "duration-[320ms,420ms]"
                    : "-translate-y-1 opacity-0 duration-[160ms,220ms]"
                )}
              >
                {detail}
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </div>
  )
}
