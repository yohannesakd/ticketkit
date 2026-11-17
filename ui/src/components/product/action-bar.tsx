import * as React from "react"
import type { LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command"
import { Kbd } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

const MOD_K =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.userAgent)
    ? "⌘K"
    : "Ctrl K"

export type Action = {
  id: string
  label: string
  group: string
  icon?: LucideIcon
  shortcut?: string
  // Shown instead of running when the action is unavailable now.
  unavailable?: string
  run: () => void
}

type ActionBarProps = {
  // The one main action, drawn in ink. Others stay neutral.
  main?: Action
  // At most three frequent actions next to the main one.
  frequent?: Action[]
  // Every action, frequent ones included, searchable with Command K.
  all: Action[]
}

export function ActionBar({ main, frequent = [], all }: ActionBarProps) {
  const [open, setOpen] = React.useState(false)

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const groups = Map.groupBy(all, (action) => action.group)

  return (
    <div data-slot="action-bar" className="flex flex-wrap items-center gap-1.5">
      {main && <ActionButton action={main} variant="default" />}
      {frequent.map((action) => (
        <ActionButton key={action.id} action={action} variant="outline" />
      ))}
      <Button
        variant="ghost"
        onClick={() => setOpen(true)}
        className="text-ink-2"
      >
        All actions
        <Kbd className="font-mono">{MOD_K}</Kbd>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="All actions"
        description="Search for an action"
      >
        <Command>
          <CommandInput placeholder="Search actions" />
          <CommandList>
            <CommandEmpty>No action has that name.</CommandEmpty>
            {[...groups].map(([group, actions]) => (
              <CommandGroup key={group} heading={group}>
                {actions.map(
                  ({ id, label, icon: Icon, shortcut, unavailable, run }) => (
                    <CommandItem
                      key={id}
                      value={label}
                      disabled={Boolean(unavailable)}
                      onSelect={() => {
                        setOpen(false)
                        run()
                      }}
                    >
                      {Icon && <Icon aria-hidden />}
                      <span className="flex-1">
                        {label}
                        {unavailable && (
                          <span className="ml-2 text-small text-ink-3">
                            {unavailable}
                          </span>
                        )}
                      </span>
                      {shortcut && (
                        <CommandShortcut className="font-mono">
                          {shortcut}
                        </CommandShortcut>
                      )}
                    </CommandItem>
                  )
                )}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </div>
  )
}

function ActionButton({
  action,
  variant,
}: {
  action: Action
  variant: "default" | "outline"
}) {
  const Icon = action.icon
  const button = (
    <Button
      variant={variant}
      onClick={action.run}
      disabled={Boolean(action.unavailable)}
    >
      {Icon && <Icon aria-hidden data-icon="inline-start" />}
      {action.label}
    </Button>
  )
  if (!action.unavailable) return button
  // A disabled button gets no pointer events, so the wrapper carries the reason.
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        {button}
      </TooltipTrigger>
      <TooltipContent>{action.unavailable}</TooltipContent>
    </Tooltip>
  )
}
