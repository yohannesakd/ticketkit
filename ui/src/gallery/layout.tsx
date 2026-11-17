import * as React from "react"

import { cn } from "@/lib/utils"

export function Section({
  id,
  title,
  note,
  children,
}: {
  id: string
  title: string
  note: string
  children: React.ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-6 border-b py-8 last:border-b-0"
    >
      <h2 id={`${id}-title`} className="text-heading font-semibold">
        {title}
      </h2>
      <p className="mt-0.5 mb-4 max-w-prose text-ink-2">{note}</p>
      {children}
    </section>
  )
}

export function Group({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: React.ReactNode
}) {
  return (
    <div id={id} className="scroll-mt-6 pt-10 first:pt-0">
      <h2 className="border-b pb-2 text-title font-semibold">{title}</h2>
      {children}
    </div>
  )
}

export function Label({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <h3 className={cn("mb-2 text-small font-medium text-ink-2", className)}>
      {children}
    </h3>
  )
}

// A draft the owner still has to choose. Drafts sit side by side under one question.
export function Draft({
  name,
  note,
  children,
}: {
  name: string
  note: string
  children: React.ReactNode
}) {
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption>
        <span className="font-semibold">{name}</span>
        <span className="block text-small text-ink-2">{note}</span>
      </figcaption>
      {children}
    </figure>
  )
}

export function Swatch({
  name,
  role,
  theme,
}: {
  name: string
  role: string
  theme: string
}) {
  // ThemeProvider sets the theme class in its own effect, after this one, so read on the next frame.
  const valueRef = React.useRef<HTMLSpanElement>(null)
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      valueRef.current!.textContent = getComputedStyle(document.documentElement)
        .getPropertyValue(`--${name}`)
        .trim()
    })
    return () => cancelAnimationFrame(frame)
  }, [name, theme])
  const soft = ["run", "ready", "gate", "stop"].includes(name)
  return (
    <li className="flex items-center gap-3">
      <span className="flex shrink-0">
        <span
          aria-hidden
          className={cn("size-7 border", soft ? "rounded-l-md" : "rounded-md")}
          style={{ background: `var(--${name})` }}
        />
        {soft && (
          <span
            aria-hidden
            className="size-7 rounded-r-md border border-l-0"
            style={{ background: `var(--${name}-soft)` }}
          />
        )}
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="font-medium">{name}</span>
          <span ref={valueRef} className="font-mono text-small text-ink-3" />
        </span>
        <span className="block text-small text-ink-2">{role}</span>
      </span>
    </li>
  )
}
