import * as React from "react"
import { ArrowRightIcon, type LucideIcon } from "lucide-react"

import { cn, initials } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export type AppMenuItem = {
  id: string
  label: string
  icon: LucideIcon
  shortcut?: string
  // A short word after the label, for example "New".
  badge?: string
  onSelect?: () => void
}

export type AppSetup = {
  done: number
  total: number
  // The next setup step, for example "Connect GitHub".
  next?: string
  onContinue?: () => void
}

type AppMenuProps = {
  name: string
  email: string
  items: AppMenuItem[]
  setup?: AppSetup
  className?: string
}

const format = new Intl.NumberFormat("en-US").format
// The hover fill comes in fast and fades out slower. A press darkens it.
const ITEM =
  "text-ink transition-colors duration-[140ms] ease-[ease] hover:duration-[60ms] focus:bg-sunken focus:text-ink active:bg-line"

// The engineer's menu: who is signed in, app actions, and the setup that is still open.
export function AppMenu({
  name,
  email,
  items,
  setup,
  className,
}: AppMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Menu for ${name}`}
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-label font-semibold text-ink-2 transition-colors duration-150 ease-out outline-none hover:bg-line focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-line pointer-coarse:size-9",
              className
            )}
          />
        }
      >
        {initials(name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 p-0">
        <div className="flex items-center gap-2.5 px-3 pt-3 pb-2.5">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-small font-semibold text-ink-2"
          >
            {initials(name)}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-ink" title={name}>
              {name}
            </span>
            <span className="truncate text-small text-ink-3" title={email}>
              {email}
            </span>
          </span>
        </div>
        <DropdownMenuSeparator className="mx-0 my-0 bg-line" />
        <div className="p-1">
          {items.map(({ id, label, icon: Icon, shortcut, badge, onSelect }) => (
            <DropdownMenuItem
              key={id}
              onClick={onSelect}
              className={cn(ITEM, "pointer-coarse:min-h-10")}
            >
              <Icon
                aria-hidden
                className="text-ink-2 transition-colors duration-[140ms] ease-[ease]"
              />
              <span className="truncate">{label}</span>
              {badge && (
                <span className="inline-flex h-4.5 items-center rounded-sm bg-run-soft px-1.5 text-label font-medium text-run">
                  {badge}
                </span>
              )}
              {shortcut && (
                <DropdownMenuShortcut className="font-mono text-ink-3">
                  {shortcut}
                </DropdownMenuShortcut>
              )}
            </DropdownMenuItem>
          ))}
        </div>
        {setup && setup.total > 0 && (
          <>
            <DropdownMenuSeparator className="mx-0 my-0 bg-line" />
            <div className="p-1">
              <SetupItem {...setup} />
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Count, bar, and the next step. Choosing it continues the setup.
function SetupItem({ done: rawDone, total, next, onContinue }: AppSetup) {
  const done = Math.min(Math.max(rawDone, 0), total)
  const open = Boolean(next) && done < total
  // The bar fills after the menu opens.
  const [filled, setFilled] = React.useState(false)
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setFilled(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <DropdownMenuItem
      disabled={!open}
      onClick={onContinue}
      aria-label={`Setup, ${done} of ${total} done${open ? `. Next: ${next}` : ""}`}
      className={cn(
        ITEM,
        "flex-col items-stretch gap-1.5 py-2 data-disabled:text-ink"
      )}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-medium">Setup</span>
        <span className="font-mono text-small text-ink-3">
          {format(done)}/{format(total)}
        </span>
      </span>
      <span aria-hidden className="h-1 overflow-hidden rounded-full bg-sunken">
        <span
          className="block h-full origin-left rounded-full bg-run transition-transform delay-[150ms] duration-[900ms] ease-out"
          style={{ transform: `scaleX(${filled ? done / total : 0})` }}
        />
      </span>
      {open && (
        <span className="flex items-center gap-1 text-small text-ink-2">
          <span className="truncate">
            <span className="text-ink-3">Next:</span> {next}
          </span>
          <ArrowRightIcon
            aria-hidden
            className="ml-auto size-3.5 [transition:translate_200ms_var(--ease-out),color_140ms_ease] group-focus/dropdown-menu-item:translate-x-0.5 group-focus/dropdown-menu-item:text-ink"
          />
        </span>
      )}
    </DropdownMenuItem>
  )
}
