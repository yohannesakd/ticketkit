import * as React from "react"

import { cn } from "@/lib/utils"
import { formatAbsolute, formatAge } from "@/lib/time"

// The clock every RelativeTime reads. The app root mounts NowProvider; the gallery fixes the time.
const NowContext = React.createContext(Date.now())

export function NowProvider({
  now,
  children,
}: {
  now?: number
  children: React.ReactNode
}) {
  const [tick, setTick] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (now !== undefined) return
    const id = setInterval(() => setTick(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [now])
  return (
    <NowContext.Provider value={now ?? tick}>{children}</NowContext.Provider>
  )
}

// The current time from the nearest NowProvider.
export function useNow() {
  return React.useContext(NowContext)
}

type RelativeTimeProps = {
  at: string
  // For sentences: "4m ago" instead of "4m".
  ago?: boolean
  className?: string
}

export function RelativeTime({ at, ago, className }: RelativeTimeProps) {
  const now = React.useContext(NowContext)
  const time = new Date(at).getTime()
  return (
    <time
      dateTime={at}
      title={formatAbsolute(time)}
      className={cn(
        ago ? "tabular-nums" : "font-mono text-small",
        "text-ink-3",
        className
      )}
    >
      {formatAge(time, now, ago)}
    </time>
  )
}
