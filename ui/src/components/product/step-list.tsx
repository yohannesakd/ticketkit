import {
  CircleCheckIcon,
  CircleIcon,
  CircleXIcon,
  LoaderCircleIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"

export type Step = {
  label: string
  state: "done" | "run" | "todo" | "stop"
  detail?: string
}

const MARK = {
  done: { icon: CircleCheckIcon, className: "text-ready", word: "done" },
  // A spinner only while a local operation runs: it is live work, so the loop is allowed.
  run: {
    icon: LoaderCircleIcon,
    className: "animate-spin text-run",
    word: "in progress",
  },
  todo: { icon: CircleIcon, className: "text-line-strong", word: "to do" },
  stop: { icon: CircleXIcon, className: "text-stop", word: "failed" },
}

// Steps of one local operation, such as creating a ticket workspace.
export function StepList({
  steps,
  className,
}: {
  steps: Step[]
  className?: string
}) {
  return (
    <ol
      data-slot="step-list"
      className={cn("flex flex-col gap-1.5", className)}
    >
      {steps.map((step) => {
        const { icon: Icon, className: mark, word } = MARK[step.state]
        return (
          <li
            key={step.label}
            className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2"
          >
            <Icon aria-hidden className={cn("mt-0.5 size-4", mark)} />
            <span
              className={cn(
                step.state === "todo" ? "text-ink-3" : "text-ink",
                step.state === "run" && "font-medium"
              )}
            >
              {step.label}
              <span className="sr-only">, {word}</span>
            </span>
            {step.detail && (
              <span
                className={cn(
                  "col-start-2 text-small",
                  step.state === "stop" ? "text-stop" : "text-ink-2"
                )}
              >
                {step.detail}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
