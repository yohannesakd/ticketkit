import { CornerUpLeftIcon, FileTextIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { stationName, type Chapter } from "@/lib/model"
import { formatClock } from "@/lib/time"
import { DetailFold } from "@/components/product/detail-fold"
import { TONES } from "@/components/product/state-mark"

// The run as chapters, oldest first: what each station did and what it left behind.
export function RunStory({ chapters }: { chapters: Chapter[] }) {
  return (
    <ol data-slot="run-story" className="flex flex-col">
      {chapters.map((chapter, i) => {
        const { icon: Icon, text, word } = TONES[chapter.tone]
        const last = i === chapters.length - 1
        return (
          <li
            key={i}
            className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3"
          >
            <div className="flex flex-col items-center">
              <Icon
                aria-hidden
                className={cn("mt-0.5 size-4 shrink-0", text)}
              />
              {!last && (
                <span aria-hidden className="mt-1 w-px flex-1 bg-line" />
              )}
            </div>
            <div className={cn("min-w-0", !last && "pb-4")}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h3 className="text-heading font-semibold">
                  {stationName(chapter.station)}
                </h3>
                {/* The rail carries the icon, so the word stands alone here. */}
                <span className={cn("text-small font-medium", text)}>
                  {chapter.word ?? word}
                </span>
                <span className="ml-auto text-small text-ink-3">
                  <time dateTime={chapter.started} className="font-mono">
                    {formatClock(chapter.started)}
                  </time>
                  {chapter.duration && (
                    <>
                      {" for "}
                      <span className="font-mono">{chapter.duration}</span>
                    </>
                  )}
                </span>
              </div>
              <p className="mt-0.5 text-pretty text-ink-2">{chapter.summary}</p>
              {chapter.steps && (
                <DetailFold
                  className="mt-1 -ml-1.5"
                  status={chapter.steps.label}
                  details={chapter.steps.items}
                  tone={chapter.tone}
                />
              )}
              {chapter.sentBackTo && (
                <p className="mt-1 inline-flex items-center gap-1 text-small font-medium text-ink">
                  <CornerUpLeftIcon aria-hidden className="size-3.5" />
                  Sent back to {stationName(chapter.sentBackTo)}
                </p>
              )}
              {chapter.evidence && chapter.evidence.length > 0 && (
                <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                  {chapter.evidence.map((item) => (
                    <li key={item.href}>
                      <a
                        href={item.href}
                        className="inline-flex items-center gap-1 rounded-sm text-small text-run underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <FileTextIcon aria-hidden className="size-3.5" />
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
