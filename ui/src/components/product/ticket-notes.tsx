import * as React from "react"
import { ArrowUpIcon, BotIcon } from "lucide-react"

import { cn, initials } from "@/lib/utils"
import type { Tone } from "@/lib/model"
import { DetailFold } from "@/components/product/detail-fold"
import { RelativeTime, useNow } from "@/components/product/relative-time"
import { Button } from "@/components/ui/button"

export type NoteEntry = {
  id: string
  author: string
  // Agent entries come from the run journal. Notes from the engineer stay on this machine.
  agent?: boolean
  at: string
  text: string
  // A short status line that folds open to the steps behind it.
  status?: string
  details?: string[]
  tone?: Tone
}

type TicketNotesProps = {
  entries: NoteEntry[]
  // The engineer's name on new notes.
  author: string
  onPost?: (entry: NoteEntry) => void
  title?: string
  className?: string
}

const format = new Intl.NumberFormat("en-US").format

// Local notes on a ticket, between the entries from the agent journal. Notes never go to an agent.
export function TicketNotes({
  entries: initial,
  author,
  onPost,
  title = "Notes",
  className,
}: TicketNotesProps) {
  const now = useNow()
  const [entries, setEntries] = React.useState(initial)
  const [draft, setDraft] = React.useState("")
  const listRef = React.useRef<HTMLOListElement>(null)
  const fieldId = React.useId()

  // The field box follows the height of the field, so a new line glides in instead of jumping.
  const fieldBoxRef = React.useRef<HTMLDivElement>(null)
  const fieldRef = React.useRef<HTMLTextAreaElement>(null)
  React.useLayoutEffect(() => {
    const box = fieldBoxRef.current
    const field = fieldRef.current
    if (!box || !field) return
    const sync = () => {
      box.style.height = `${field.offsetHeight}px`
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(field)
    // The glide starts after the first measure, so the field does not grow in on load.
    const frame = requestAnimationFrame(() =>
      box.setAttribute("data-smooth", "")
    )
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  const post = () => {
    const text = draft.trim()
    if (!text) return
    const entry: NoteEntry = {
      id: `note-${now}-${entries.length}`,
      author,
      at: new Date(now).toISOString(),
      text,
    }
    setEntries((all) => [...all, entry])
    setDraft("")
    onPost?.(entry)
    requestAnimationFrame(() =>
      listRef.current?.lastElementChild?.scrollIntoView({
        block: "nearest",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      })
    )
  }

  return (
    <section
      data-slot="ticket-notes"
      aria-label={title}
      className={cn(
        "@container flex min-h-0 flex-col overflow-hidden rounded-xl bg-raised shadow-card",
        className
      )}
    >
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4 @max-[21.25rem]:px-3.5">
        <h3 className="font-semibold">{title}</h3>
        <span className="font-mono text-small text-ink-3">
          {format(entries.length)}
        </span>
        <span className="ml-auto truncate text-small text-ink-3">
          Only on this machine
        </span>
      </header>

      <ol
        ref={listRef}
        className="min-h-0 flex-1 overflow-auto overscroll-contain"
      >
        {entries.map((entry, i) => (
          <li
            key={entry.id}
            // Each entry builds up piece by piece: the name row, then the text, then the status.
            className={cn(
              "flex gap-3 px-4 py-3.5 @max-[21.25rem]:px-3.5",
              i > 0 && "border-t"
            )}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-7 shrink-0 animate-enter place-items-center rounded-full text-label font-semibold [--enter-duration:420ms]",
                entry.agent ? "bg-run-soft text-run" : "bg-sunken text-ink-2"
              )}
            >
              {entry.agent ? (
                <BotIcon className="size-4" />
              ) : (
                initials(entry.author)
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex min-w-0 animate-enter items-baseline gap-2 [--enter-duration:420ms]">
                <span className="truncate font-medium">{entry.author}</span>
                {entry.agent && (
                  <span className="shrink-0 text-small text-ink-3">
                    journal
                  </span>
                )}
                <RelativeTime
                  at={entry.at}
                  ago
                  className="ml-auto shrink-0 text-small text-ink-3"
                />
              </p>
              <p className="mt-0.5 animate-enter [overflow-wrap:anywhere] whitespace-pre-line text-ink-2 [--enter-delay:80ms] [--enter-duration:420ms]">
                {entry.text}
              </p>
              {entry.status && (
                <DetailFold
                  status={entry.status}
                  details={entry.details}
                  tone={entry.tone}
                  className="mt-1.5 -ml-1.5 animate-enter [--enter-delay:160ms] [--enter-duration:420ms]"
                />
              )}
            </div>
          </li>
        ))}
      </ol>

      <form
        className="flex shrink-0 items-end gap-2 border-t py-2 pr-2 pl-4 has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-ring has-[textarea:focus-visible]:ring-inset @max-[21.25rem]:pl-3.5"
        onSubmit={(event) => {
          event.preventDefault()
          post()
        }}
      >
        <label htmlFor={fieldId} className="sr-only">
          New note
        </label>
        <div
          ref={fieldBoxRef}
          className="min-w-0 flex-1 overflow-hidden data-smooth:transition-[height] data-smooth:duration-[380ms] data-smooth:ease-out"
        >
          <textarea
            ref={fieldRef}
            id={fieldId}
            rows={1}
            value={draft}
            placeholder="Add a note for yourself"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter posts. Shift and Enter starts a new line.
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault()
                post()
              }
            }}
            className="block field-sizing-content max-h-32 min-h-8 w-full resize-none bg-transparent py-1.5 outline-none placeholder:text-ink-3"
          />
        </div>
        <Button
          type="submit"
          size="icon"
          aria-label="Post note"
          disabled={!draft.trim()}
          className="transition-[color,background-color,border-color,scale] duration-[180ms,180ms,180ms,160ms] ease-[ease,ease,ease,var(--ease-out)] active:scale-94"
        >
          <ArrowUpIcon aria-hidden />
        </Button>
      </form>
    </section>
  )
}
