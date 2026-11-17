import * as React from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export type SegmentOption<T extends string = string> = {
  value: T
  label?: string
  icon?: LucideIcon
  count?: number
  // A short word after the label, for example "New".
  badge?: string
  disabled?: boolean
  // Needed when the option shows only an icon.
  ariaLabel?: string
  // Id of the panel this tab shows. Only for kind "tabs".
  controls?: string
}

type SegmentedControlProps<T extends string> = {
  options: SegmentOption<T>[]
  value?: T
  defaultValue?: T
  onChange?: (value: T) => void
  size?: "sm" | "md" | "lg"
  // buttons: separate outlined options. tray: options in a sunken track. underline: text tabs on a line.
  variant?: "buttons" | "tray" | "underline"
  fullWidth?: boolean
  // radio for a value, tabs when each option shows a panel.
  kind?: "radio" | "tabs"
  disabled?: boolean
  "aria-label"?: string
  "aria-labelledby"?: string
  className?: string
}

const HEIGHTS = { sm: "h-6", md: "h-7", lg: "h-8" }
// A mouse press becomes a drag after this distance.
const MOUSE_DRAG_PX = 3
// A touch that moves more than this is a scroll, not a tap.
const TOUCH_TAP_PX = 8

const format = new Intl.NumberFormat("en-US").format
// Soft edges only on the sides that can scroll.
const FADE_MASK =
  "linear-gradient(to right, transparent, black var(--segment-fade-l), black calc(100% - var(--segment-fade-r)), transparent)"

// One choice from a few options, with arrow keys, drag to choose, and side scroll when it does not fit.
export function SegmentedControl<T extends string = string>({
  options,
  value,
  defaultValue,
  onChange,
  size = "md",
  variant = "buttons",
  fullWidth,
  kind = "radio",
  disabled,
  className,
  ...aria
}: SegmentedControlProps<T>) {
  const [inner, setInner] = React.useState<T | undefined>(
    defaultValue ?? options[0]?.value
  )
  const current = value ?? inner
  const select = (next: T) => {
    if (next === current) return
    if (value === undefined) setInner(next)
    onChange?.(next)
  }
  const usable = (option: SegmentOption<T>) => !disabled && !option.disabled

  const rootRef = React.useRef<HTMLDivElement>(null)
  const scrollerRef = React.useRef<HTMLDivElement>(null)
  const trackRef = React.useRef<HTMLDivElement>(null)
  const pillRef = React.useRef<HTMLSpanElement>(null)
  const optionRefs = React.useRef(new Map<T, HTMLButtonElement>())
  // True while the indicator glides to a new option, so a resize does not cut the glide short.
  const gliding = React.useRef(false)
  const [fades, setFades] = React.useState({ left: false, right: false })
  const measureFades = () => {
    const node = scrollerRef.current
    if (!node) return
    const max = node.scrollWidth - node.clientWidth
    setFades({ left: node.scrollLeft > 1, right: node.scrollLeft < max - 1 })
  }
  // Each option is as wide as its content, so a changed label or count glides to the new width.
  // Full width: every segment is at least as wide as the widest content.
  const measure = () => {
    const track = trackRef.current
    if (!track) return
    const buttons = [...optionRefs.current.values()]
    const widths = buttons.map((button) => {
      const style = getComputedStyle(button)
      const content = button.firstElementChild as HTMLElement
      return (
        content.offsetWidth +
        parseFloat(style.paddingLeft) +
        parseFloat(style.paddingRight)
      )
    })
    if (fullWidth) {
      track.style.setProperty("--segment-min", `${Math.max(0, ...widths)}px`)
      buttons.forEach((button) => (button.style.width = ""))
    } else {
      track.style.removeProperty("--segment-min")
      buttons.forEach((button, i) => (button.style.width = `${widths[i]}px`))
    }
  }
  // The indicator slides under the chosen option. The edge that faces the target leads.
  const place = (animate: boolean) => {
    const track = trackRef.current
    const pill = pillRef.current
    if (!track || !pill) return
    const option = track.querySelector<HTMLElement>(":scope > [data-active]")
    if (!option?.offsetWidth) {
      pill.style.opacity = "0"
      return
    }
    const left = option.offsetLeft
    const instant =
      pill.dataset.ready === undefined || (!animate && !gliding.current)
    if (!instant && left !== parseFloat(pill.style.left))
      pill.dataset.dir = left > parseFloat(pill.style.left) ? "right" : "left"
    if (instant) pill.style.transition = "none"
    pill.style.opacity = "1"
    pill.style.left = `${left}px`
    pill.style.right = `${track.clientWidth - left - option.offsetWidth}px`
    if (instant) {
      pill.dataset.ready = ""
      void pill.offsetWidth
      pill.style.transition = ""
    }
  }
  React.useLayoutEffect(() => {
    const node = scrollerRef.current
    const track = trackRef.current
    if (!node || !track) return
    const sync = () => {
      measure()
      place(false)
      measureFades()
    }
    sync()
    // Widths glide only after the first measure, so nothing grows in on load.
    const ready = requestAnimationFrame(() =>
      rootRef.current?.setAttribute("data-ready", "")
    )
    // One frame later, so widths set by the observer do not start a loop.
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(sync)
    })
    observer.observe(node)
    observer.observe(track)
    for (const button of optionRefs.current.values()) {
      observer.observe(button)
      if (button.firstElementChild) observer.observe(button.firstElementChild)
    }
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      cancelAnimationFrame(ready)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.length, fullWidth, variant, size])
  const placed = React.useRef(current)
  React.useLayoutEffect(() => {
    if (placed.current === current) return
    placed.current = current
    gliding.current = true
    const id = setTimeout(() => (gliding.current = false), 240)
    place(true)
    return () => clearTimeout(id)
  }, [current])
  // The chosen option scrolls into view when it changes.
  React.useEffect(() => {
    if (current !== undefined)
      optionRefs.current
        .get(current)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [current])

  const move = (from: number, step: 1 | -1) => {
    for (let i = 1; i <= options.length; i++) {
      const option =
        options[(from + step * i + options.length) % options.length]
      if (usable(option)) return option
    }
  }
  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    const target =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? move(index, 1)
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? move(index, -1)
          : event.key === "Home"
            ? options.find(usable)
            : event.key === "End"
              ? options.findLast(usable)
              : undefined
    if (!target) return
    event.preventDefault()
    select(target.value)
    optionRefs.current.get(target.value)?.focus()
  }

  // Drag along the options to choose one.
  const [pressed, setPressed] = React.useState(false)
  const drag = React.useRef<{
    id: number
    x: number
    touch: boolean
    // The indicator follows the pointer. Touches that start off the chosen option only tap.
    follow: boolean
    moved: boolean
  } | null>(null)
  const optionAt = (x: number) =>
    options.find((option) => {
      const rect = optionRefs.current.get(option.value)?.getBoundingClientRect()
      return rect && usable(option) && x >= rect.left && x <= rect.right
    })
  const onPointerDown = (
    event: React.PointerEvent,
    option: SegmentOption<T>
  ) => {
    if (event.button !== 0 || !usable(option)) return
    const touch = event.pointerType !== "mouse"
    // A touch picks on lift, so a swipe that scrolls does not pick. A touch on the chosen option drags it.
    const follow = !touch || option.value === current
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      touch,
      follow,
      moved: false,
    }
    if (follow) setPressed(true)
    if (!touch) {
      select(option.value)
      // The track keeps the mouse, so a release outside the control still ends the press.
      trackRef.current?.setPointerCapture(event.pointerId)
    }
  }
  const onPointerMove = (event: React.PointerEvent) => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    const limit = state.touch ? TOUCH_TAP_PX : MOUSE_DRAG_PX
    if (!state.moved && Math.abs(event.clientX - state.x) < limit) return
    state.moved = true
    if (!state.follow) return
    const option = optionAt(event.clientX)
    if (option) select(option.value)
  }
  const endPress = () => {
    drag.current = null
    setPressed(false)
  }
  const onPointerUp = (event: React.PointerEvent) => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    if (state.touch && !state.moved) {
      const option = optionAt(event.clientX)
      if (option) select(option.value)
    }
    endPress()
  }

  return (
    <div
      ref={rootRef}
      data-slot="segmented-control"
      data-variant={variant}
      className={cn(
        "group/segmented max-w-full min-w-0",
        fullWidth ? "flex w-full" : "inline-flex",
        variant === "tray" && "rounded-lg bg-sunken",
        variant === "underline" && "shadow-[inset_0_-1px_0_var(--color-line)]",
        className
      )}
    >
      <div
        ref={scrollerRef}
        onScroll={measureFades}
        // The soft edges glide in and out. They need --segment-fade-l and --segment-fade-r registered with @property.
        style={{
          maskImage: FADE_MASK,
          WebkitMaskImage: FADE_MASK,
          transition:
            "--segment-fade-l 160ms ease, --segment-fade-r 160ms ease",
        }}
        className={cn(
          "min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto overflow-y-hidden overscroll-x-contain [&::-webkit-scrollbar]:hidden",
          fades.left ? "[--segment-fade-l:24px]" : "[--segment-fade-l:0px]",
          fades.right ? "[--segment-fade-r:24px]" : "[--segment-fade-r:0px]",
          // Room for focus rings.
          variant === "tray"
            ? "p-0.5"
            : variant === "buttons"
              ? "-m-0.5 p-0.5"
              : ""
        )}
      >
        <div
          ref={trackRef}
          role={kind === "tabs" ? "tablist" : "radiogroup"}
          aria-disabled={disabled || undefined}
          aria-orientation={kind === "tabs" ? "horizontal" : undefined}
          {...aria}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={endPress}
          onLostPointerCapture={endPress}
          className={cn(
            // Side drags choose an option. When the options scroll, side swipes scroll them instead.
            "relative flex w-max min-w-full select-none",
            fades.left || fades.right ? "touch-auto" : "touch-pan-y",
            // The minimum segment width glides too. It needs --segment-min registered with @property.
            fullWidth &&
              "grid [grid-auto-columns:minmax(var(--segment-min,0px),1fr)] grid-flow-col group-data-ready/segmented:[transition:--segment-min_200ms_var(--ease-glide)]",
            variant === "buttons" && "gap-2",
            variant === "underline" && (fullWidth ? "gap-0" : "gap-5")
          )}
        >
          <span
            ref={pillRef}
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 opacity-0 [transition:left_200ms_var(--ease-glide),right_200ms_var(--ease-glide),scale_120ms_var(--ease-glide),opacity_120ms_ease] data-[dir=left]:[transition-duration:160ms,220ms,120ms,120ms] data-[dir=right]:[transition-duration:220ms,160ms,120ms,120ms] motion-reduce:transition-none",
              variant === "buttons" && "rounded-md bg-raised shadow-card",
              variant === "tray" && "rounded-md bg-raised shadow-card",
              variant === "underline" && "top-auto h-0.5 rounded-t-sm bg-ink",
              pressed && variant !== "underline" && "scale-97"
            )}
          />
          {options.map((option, index) => {
            const active = option.value === current
            const Icon = option.icon
            const off = !usable(option)
            const focusable =
              active ||
              (current === undefined && index === options.findIndex(usable))
            return (
              <button
                key={option.value}
                ref={(node) => {
                  if (node) optionRefs.current.set(option.value, node)
                  else optionRefs.current.delete(option.value)
                }}
                type="button"
                role={kind === "tabs" ? "tab" : "radio"}
                aria-checked={kind === "radio" ? active : undefined}
                aria-selected={kind === "tabs" ? active : undefined}
                aria-controls={kind === "tabs" ? option.controls : undefined}
                aria-label={option.ariaLabel}
                disabled={off}
                data-active={active || undefined}
                tabIndex={focusable ? 0 : -1}
                onKeyDown={(event) => onKeyDown(event, index)}
                onPointerDown={(event) => onPointerDown(event, option)}
                onClick={(event) => {
                  // Keyboard and assistive clicks have no pointer press before them.
                  if (event.detail === 0) select(option.value)
                }}
                className={cn(
                  "relative flex shrink-0 items-center justify-center overflow-clip rounded-md font-medium whitespace-nowrap text-ink-2 transition-[color,background-color,box-shadow] duration-[90ms] ease-[ease] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-ink-3 pointer-coarse:h-10",
                  !fullWidth &&
                    "group-data-ready/segmented:[transition:color_90ms_ease,background-color_90ms_ease,box-shadow_90ms_ease,width_200ms_var(--ease-glide)]",
                  HEIGHTS[size],
                  size === "sm"
                    ? "px-2 text-small"
                    : size === "lg"
                      ? "px-3"
                      : "px-2.5",
                  variant === "buttons" &&
                    "shadow-[inset_0_0_0_1px_var(--color-line)] not-disabled:not-data-active:hover:bg-sunken/60 data-active:text-ink data-active:shadow-none",
                  variant === "tray" &&
                    "not-disabled:hover:text-ink data-active:text-ink",
                  variant === "tray" &&
                    (size === "sm" ? "h-5" : size === "lg" ? "h-7" : "h-6"),
                  variant === "underline" &&
                    cn(
                      "rounded-none not-disabled:hover:text-ink focus-visible:ring-inset data-active:text-ink",
                      fullWidth ? "px-2.5" : "px-0.5",
                      size === "sm"
                        ? "h-7.5"
                        : size === "lg"
                          ? "h-9.5"
                          : "h-8.5"
                    )
                )}
              >
                {/* The content sets the option width, so it is measured on its own. */}
                <span className="inline-flex shrink-0 items-center gap-1.5">
                  {Icon && (
                    <Icon
                      aria-hidden
                      className={size === "sm" ? "size-3.5" : "size-4"}
                    />
                  )}
                  {option.label && (
                    <span dir="auto" className="truncate">
                      {option.label}
                    </span>
                  )}
                  {option.count !== undefined && (
                    <span
                      // A new count comes in with a short rise.
                      key={option.count}
                      className={cn(
                        "grid h-4 min-w-4 animate-enter place-items-center rounded-sm px-1 font-mono text-label [--enter-blur:2px] [--enter-duration:200ms] [--enter-ease:var(--ease-glide)] [--enter-y:2px]",
                        // The count sits on a fill that differs from the option behind it.
                        active ? "bg-sunken text-ink" : "bg-line/60 text-ink-3"
                      )}
                    >
                      {format(option.count)}
                    </span>
                  )}
                  {option.badge && (
                    <span className="inline-flex h-4.5 items-center rounded-sm bg-run-soft px-1.5 text-label font-medium text-run">
                      {option.badge}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
