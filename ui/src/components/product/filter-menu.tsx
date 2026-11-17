import * as React from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  CornerDownLeftIcon,
  XIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { Fold } from "@/components/product/fold"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"

export type FilterOption = { id: string; label: string }
export type FilterGroup = {
  id: string
  label: string
  options: FilterOption[]
  // Put in front of the option on its chip, for example "Station: ".
  chipPrefix?: string
}
// Picked option ids per group id.
export type FilterValue = Record<string, string[]>

type FilterMenuProps = {
  groups: FilterGroup[]
  value?: FilterValue
  defaultValue?: FilterValue
  onChange?: (value: FilterValue) => void
  // Groups that start open. By default, the first one.
  defaultOpen?: string[]
  title?: string
  hints?: boolean
  className?: string
}

type Chip = { group: string; option: string; label: string }
type Row = { group: number; option?: number }

const format = new Intl.NumberFormat("en-US").format

// A chip grows in from 90 percent as it fades in.
const CHIP_IN =
  "animate-enter [--enter-duration:260ms] [--enter-scale:0.9] [--enter-y:0px]"
// A number rolls in from below. Key it by its value so each change replays it.
const ROLL =
  "inline-block animate-enter [--enter-duration:300ms] [--enter-scale:1] [--enter-y:60%]"

// Grouped filters with removable chips, folding groups, and arrow-key control.
export function FilterMenu({
  groups,
  value,
  defaultValue = {},
  onChange,
  defaultOpen,
  title = "Filters",
  hints = true,
  className,
}: FilterMenuProps) {
  const [inner, setInner] = React.useState<FilterValue>(defaultValue)
  const current = value ?? inner
  const commit = (next: FilterValue) => {
    if (value === undefined) setInner(next)
    onChange?.(next)
  }
  const picked = (group: string) => {
    const ids = current[group]
    return Array.isArray(ids) ? ids : []
  }
  const toggle = (group: string, option: string) => {
    const ids = picked(group)
    commit({
      ...current,
      [group]: ids.includes(option)
        ? ids.filter((id) => id !== option)
        : [...ids, option],
    })
  }

  const [open, setOpen] = React.useState<ReadonlySet<string>>(
    () => new Set(defaultOpen ?? (groups[0] ? [groups[0].id] : []))
  )
  const toggleGroup = (id: string, next = !open.has(id)) =>
    setOpen((all) => {
      const set = new Set(all)
      if (next) set.add(id)
      else set.delete(id)
      return set
    })

  // Chips follow group and option order, not the order of picking.
  const chips: Chip[] = groups.flatMap((group) =>
    group.options
      .filter((option) => picked(group.id).includes(option.id))
      .map((option) => ({
        group: group.id,
        option: option.id,
        label: `${group.chipPrefix ?? ""}${option.label}`,
      }))
  )

  // Fit chips on one line. Chips that do not fit become a "+N" chip.
  const rowRef = React.useRef<HTMLDivElement>(null)
  const measureRef = React.useRef<HTMLDivElement>(null)
  const [fit, setFit] = React.useState(chips.length)
  const chipKey = chips.map((chip) => chip.label).join("\n")
  React.useLayoutEffect(() => {
    const row = rowRef.current
    const measure = measureRef.current
    if (!row || !measure) return
    const observer = new ResizeObserver(() => {
      const width = row.clientWidth
      const widths = [...measure.children].map(
        (child) => (child as HTMLElement).offsetWidth
      )
      const more = widths.pop() ?? 0
      const gap = 4
      let used = 0
      let count = 0
      for (let i = 0; i < widths.length; i++) {
        const last = i === widths.length - 1
        const need = used + (i ? gap : 0) + widths[i] + (last ? 0 : gap + more)
        if (need > width) break
        used += (i ? gap : 0) + widths[i]
        count++
      }
      setFit(count)
    })
    observer.observe(row)
    return () => observer.disconnect()
  }, [chipKey])
  const hidden = chips.slice(fit)

  // The chips box follows the height of its content. The glide starts after the first frame, so the first paint does not animate.
  const chipsBoxRef = React.useRef<HTMLDivElement>(null)
  const chipsRef = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const box = chipsBoxRef.current
    const content = chipsRef.current
    if (!box || !content) return
    const sync = () => {
      box.style.height = `${content.offsetHeight}px`
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(content)
    const frame = requestAnimationFrame(() => {
      box.dataset.smooth = ""
    })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  // One tab stop for the groups; arrows move through visible rows.
  const rows: Row[] = groups.flatMap((group, g) => [
    { group: g },
    ...(open.has(group.id)
      ? group.options.map((_, o) => ({ group: g, option: o }))
      : []),
  ])
  const [focus, setFocus] = React.useState<number | null>(null)
  const rowRefs = React.useRef<(HTMLButtonElement | null)[]>([])
  const focusRow = (index: number) => {
    const clamped = Math.min(Math.max(index, 0), rows.length - 1)
    setFocus(clamped)
    rowRefs.current[clamped]?.focus()
  }
  const onKeyDown = (event: React.KeyboardEvent) => {
    const at = focus ?? -1
    const row = rows[at]
    switch (event.key) {
      case "ArrowDown":
        focusRow(at < 0 ? 0 : at + 1)
        break
      case "ArrowUp":
        focusRow(at < 0 ? 0 : at - 1)
        break
      case "Home":
        focusRow(0)
        break
      case "End":
        focusRow(rows.length - 1)
        break
      case "ArrowRight":
        if (!row) return
        toggleGroup(groups[row.group].id, true)
        break
      case "ArrowLeft": {
        if (!row) return
        toggleGroup(groups[row.group].id, false)
        const header = rows.findIndex(
          (r) => r.group === row.group && r.option === undefined
        )
        focusRow(header)
        break
      }
      default:
        return
    }
    event.preventDefault()
  }

  let rowIndex = -1
  return (
    <section
      data-slot="filter-menu"
      aria-label={title}
      className={cn(
        "@container w-full max-w-100 overflow-hidden rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 pt-3 pr-2.5 pb-2 pl-4 @max-[20rem]:pl-3.5">
        <h3 className="truncate text-heading font-semibold">{title}</h3>
        <Button
          variant="ghost"
          className="text-ink-2 transition-[color,background-color] duration-[160ms] ease-[ease]"
          disabled={chips.length === 0}
          onClick={() => commit({})}
        >
          Clear all
        </Button>
      </div>

      <div
        ref={chipsBoxRef}
        className="overflow-hidden data-smooth:transition-[height] data-smooth:duration-[320ms] data-smooth:ease-out"
      >
        <div
          ref={chipsRef}
          aria-live="polite"
          className={cn(
            "relative px-4 @max-[20rem]:px-3.5",
            chips.length > 0 && "pb-3"
          )}
        >
          <div ref={rowRef} className="flex gap-1 overflow-hidden">
            {chips.slice(0, fit).map((chip) => (
              <ChipView
                key={`${chip.group}:${chip.option}`}
                label={chip.label}
                onRemove={() => toggle(chip.group, chip.option)}
              />
            ))}
            {hidden.length > 0 && (
              <span
                title={`${hidden.length} more: ${hidden.map((chip) => chip.label).join(", ")}`}
                aria-label={`${hidden.length} more: ${hidden.map((chip) => chip.label).join(", ")}`}
                className={cn(
                  "inline-flex h-6 shrink-0 items-center rounded-md bg-sunken px-2 font-mono text-small text-ink-2 pointer-coarse:h-8",
                  CHIP_IN
                )}
              >
                <span key={hidden.length} className={ROLL}>
                  +{hidden.length}
                </span>
              </span>
            )}
          </div>
          {/* Measures every chip and a "+99" chip at full width. */}
          <div
            ref={measureRef}
            aria-hidden
            className="invisible absolute flex gap-1"
          >
            {chips.map((chip) => (
              <ChipView
                key={`${chip.group}:${chip.option}`}
                label={chip.label}
              />
            ))}
            <span className="inline-flex h-6 items-center px-2 font-mono text-small">
              +99
            </span>
          </div>
        </div>
      </div>

      <div className="border-t p-1" onKeyDown={onKeyDown}>
        {groups.map((group, g) => {
          const isOpen = open.has(group.id)
          const count = new Set(
            picked(group.id).filter((id) =>
              group.options.some((o) => o.id === id)
            )
          ).size
          const panelId = `${group.id}-filters`
          rowIndex++
          const headerIndex = rowIndex
          return (
            <div key={`${g}-${group.id}`}>
              <button
                ref={(node) => {
                  rowRefs.current[headerIndex] = node
                }}
                type="button"
                tabIndex={
                  focus === headerIndex || (focus === null && headerIndex === 0)
                    ? 0
                    : -1
                }
                aria-expanded={isOpen}
                aria-controls={panelId}
                onFocus={() => setFocus(headerIndex)}
                onClick={() => toggleGroup(group.id)}
                className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left transition-[background-color] duration-[140ms] ease-[ease] outline-none hover:bg-sunken hover:duration-[90ms] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11"
              >
                <ChevronDownIcon
                  aria-hidden
                  className={cn(
                    "size-4 shrink-0 text-ink-3 transition-[rotate] duration-[260ms] ease-out",
                    !isOpen && "-rotate-90"
                  )}
                />
                <span className="truncate font-medium">{group.label}</span>
                <span className="font-mono text-small text-ink-3">
                  {format(group.options.length)}
                </span>
                <span
                  aria-live="polite"
                  className="ml-auto shrink-0 overflow-hidden text-small text-ink-2"
                >
                  {count > 0 && (
                    <span key={count} className={ROLL}>
                      {`${format(count)} ${count === 1 ? "filter" : "filters"}`}
                    </span>
                  )}
                </span>
              </button>
              {/* A closed group stays in the page but is inert, so its options are out of the focus order. */}
              <Fold open={isOpen} duration={320} fade={220}>
                <div
                  id={panelId}
                  role="group"
                  aria-label={group.label}
                  className={cn(
                    "max-h-80 overflow-auto overscroll-contain transition-[padding] duration-[320ms] ease-out",
                    isOpen ? "pb-1" : "pb-0"
                  )}
                >
                  {group.options.map((option) => {
                    // Only the options of an open group are rows for the arrow keys.
                    const index = isOpen ? ++rowIndex : -1
                    const checked = picked(group.id).includes(option.id)
                    return (
                      <button
                        key={option.id}
                        ref={(node) => {
                          if (index >= 0) rowRefs.current[index] = node
                        }}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        tabIndex={focus === index ? 0 : -1}
                        onFocus={() => setFocus(index)}
                        onClick={() => toggle(group.id, option.id)}
                        className="flex h-8 w-full items-center gap-2 rounded-md pr-2 pl-8 text-left transition-[background-color] duration-[140ms] ease-[ease] outline-none hover:bg-sunken hover:duration-[90ms] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "grid size-3.5 shrink-0 place-items-center rounded-sm ring-1 transition-[background-color,box-shadow] duration-[160ms] ease-[ease] ring-inset pointer-coarse:size-4.5",
                            checked
                              ? "bg-ink ring-transparent"
                              : "bg-raised ring-line-strong"
                          )}
                        >
                          {/* The check draws itself in and wipes out the same way. */}
                          <svg
                            viewBox="0 0 24 24"
                            className="size-3 fill-none stroke-current text-raised [stroke-linecap:round] [stroke-linejoin:round]"
                          >
                            <path
                              d="M4 12l5 5L20 6"
                              pathLength={1}
                              strokeWidth={3}
                              className={cn(
                                "transition-[stroke-dashoffset] duration-[240ms] ease-out [stroke-dasharray:1]",
                                checked
                                  ? "delay-[40ms] [stroke-dashoffset:0]"
                                  : "[stroke-dashoffset:1]"
                              )}
                            />
                          </svg>
                        </span>
                        <span className="truncate" title={option.label}>
                          {option.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </Fold>
            </div>
          )
        })}
      </div>

      {hints && (
        <div
          aria-hidden
          className="flex h-8 items-center justify-between border-t px-3 text-small text-ink-3 pointer-coarse:hidden"
        >
          <span className="inline-flex items-center gap-1">
            <Kbd>
              <ArrowUpIcon />
            </Kbd>
            <Kbd>
              <ArrowDownIcon />
            </Kbd>
            to move
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>
              <CornerDownLeftIcon />
            </Kbd>
            to select
          </span>
        </div>
      )}
    </section>
  )
}

function ChipView({
  label,
  onRemove,
}: {
  label: string
  onRemove?: () => void
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md bg-sunken pr-0.5 pl-2 text-small font-medium pointer-coarse:h-8",
        CHIP_IN
      )}
    >
      <span className="max-w-45 truncate @max-[20rem]:max-w-33" title={label}>
        {label}
      </span>
      <button
        type="button"
        tabIndex={onRemove ? undefined : -1}
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="grid size-4.5 place-items-center rounded-sm text-ink-3 transition-[background-color,color] duration-[140ms] ease-[ease] outline-none hover:bg-line hover:text-ink focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-6.5"
      >
        <XIcon aria-hidden className="size-3" />
      </button>
    </span>
  )
}
