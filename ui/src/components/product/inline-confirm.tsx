import * as React from "react"

import { Button } from "@/components/ui/button"

type InlineConfirmProps = {
  // The trigger, for example a RowAction. It receives the click that asks.
  children: (ask: () => void) => React.ReactNode
  // The question in place, for example "Stop api?".
  question: string
  confirm: string
  onConfirm: () => void
}

// Replaces the control with a short question, so a reversible risky action needs no dialog.
export function InlineConfirm({
  children,
  question,
  confirm,
  onConfirm,
}: InlineConfirmProps) {
  const [asking, setAsking] = React.useState(false)
  const confirmRef = React.useRef<HTMLButtonElement>(null)

  React.useEffect(() => {
    if (asking) confirmRef.current?.focus()
  }, [asking])

  if (!asking) return children(() => setAsking(true))

  return (
    <span
      role="group"
      aria-label={question}
      className="inline-flex animate-rise items-center gap-1 rounded-md bg-stop-soft py-0.5 pr-0.5 pl-2"
      onKeyDown={(event) => {
        if (event.key === "Escape") setAsking(false)
      }}
    >
      <span className="text-small font-medium whitespace-nowrap text-stop">
        {question}
      </span>
      <Button
        ref={confirmRef}
        size="sm"
        className="bg-stop text-raised hover:bg-stop/85"
        onClick={() => {
          setAsking(false)
          onConfirm()
        }}
      >
        {confirm}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
        Keep
      </Button>
    </span>
  )
}
