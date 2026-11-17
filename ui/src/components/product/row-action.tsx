import * as React from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

type RowActionProps = Omit<
  React.ComponentProps<typeof Button>,
  "children" | "size" | "variant"
> & {
  icon: LucideIcon
  // Spoken name and tooltip text, for example "Restart api".
  label: string
  href?: string
}

// An icon-only action in a row. It always has a name and a tooltip.
export function RowAction({
  icon: Icon,
  label,
  href,
  className,
  ...props
}: RowActionProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            // A disabled icon dims in place; it does not get the filled box.
            className={cn(
              "text-ink-2 hover:text-ink disabled:border-transparent disabled:bg-transparent",
              className
            )}
            {...(href
              ? {
                  nativeButton: false,
                  render: <a href={href} target="_blank" rel="noreferrer" />,
                }
              : {})}
            {...props}
          />
        }
      >
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
