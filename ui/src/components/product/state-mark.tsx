import {
  CircleCheckIcon,
  CircleDashedIcon,
  CirclePlayIcon,
  CircleXIcon,
  HandIcon,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import type { Tone } from "@/lib/model"

// Colour never carries a state alone: each tone has an icon and a word.
export const TONES: Record<
  Tone,
  { icon: LucideIcon; word: string; text: string; soft: string }
> = {
  run: {
    icon: CirclePlayIcon,
    word: "Running",
    text: "text-run",
    soft: "bg-run-soft",
  },
  ready: {
    icon: CircleCheckIcon,
    word: "Ready",
    text: "text-ready",
    soft: "bg-ready-soft",
  },
  gate: {
    icon: HandIcon,
    word: "Needs you",
    text: "text-gate",
    soft: "bg-gate-soft",
  },
  stop: {
    icon: CircleXIcon,
    word: "Stopped",
    text: "text-stop",
    soft: "bg-stop-soft",
  },
  idle: {
    icon: CircleDashedIcon,
    word: "Idle",
    text: "text-ink-3",
    soft: "bg-sunken",
  },
}

type StateMarkProps = {
  tone: Tone
  // Replaces the tone's default word, for example "Failed" or "Done".
  word?: string
  className?: string
}

export function StateMark({ tone, word, className }: StateMarkProps) {
  const { icon: Icon, word: defaultWord, text } = TONES[tone]
  return (
    <span
      data-slot="state-mark"
      className={cn(
        "inline-flex items-center gap-1 text-small font-medium whitespace-nowrap",
        text,
        className
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {word ?? defaultWord}
    </span>
  )
}
