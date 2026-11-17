// Time formats for the whole UI. Times use 24-hour clocks and day-month dates.

const absolute = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" })
const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
})

// One format for ages everywhere: now, 4m, 2h, 3d, then 28 Oct.
// In sentences, `ago` gives "just now", "4m ago", and "on 28 Oct".
export function formatAge(at: number, now: number, ago = false) {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return ago ? "just now" : "now"
  let age: string
  if (minutes < 60) age = `${minutes}m`
  else if (minutes < 24 * 60) age = `${Math.floor(minutes / 60)}h`
  else if (minutes < 7 * 24 * 60) age = `${Math.floor(minutes / (24 * 60))}d`
  else return ago ? `on ${day.format(at)}` : day.format(at)
  return ago ? `${age} ago` : age
}

export function formatClock(at: string | number) {
  return clock.format(new Date(at))
}

export function formatAbsolute(at: string | number) {
  return absolute.format(new Date(at))
}

// One format for durations: 340ms, 2.4s, 2m 05s, 3h 12m, 2d 4h.
// A live value never shows milliseconds, so it does not flicker below a second.
export function formatDuration(ms: number, live = false) {
  if (ms < 1000 && !live) return `${Math.max(1, Math.round(ms))}ms`
  if (ms < 60_000) return `${(Math.floor(ms / 100) / 10).toFixed(1)}s`
  const seconds = Math.floor(ms / 1000)
  if (seconds < 3600)
    return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 24 * 60)
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`
  return `${Math.floor(minutes / (24 * 60))}d ${Math.floor(minutes / 60) % 24}h`
}
