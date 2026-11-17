// Sample data for the gallery. Ticket numbers, ports, times, and text are illustrative.
import {
  BookOpenIcon,
  KeyboardIcon,
  LogOutIcon,
  SettingsIcon,
  TerminalIcon,
} from "lucide-react"
import { toast } from "sonner"

import type { Chapter, LogLine, Service, Ticket } from "@/lib/model"
import type { AppMenuItem } from "@/components/product/app-menu"
import type { FactoryMapConfig } from "@/components/product/factory-map"
import type { Step } from "@/components/product/step-list"
import type { Shortcut } from "@/components/product/shortcut-list"
import type { NoteEntry } from "@/components/product/ticket-notes"

// Local time without an offset, so the gallery reads the same in every time zone.
export const NOW = new Date("2026-10-28T10:46:00").getTime()
export const ago = (minutes: number) => {
  const d = new Date(NOW - minutes * 60_000)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
}

export const THREAD = "https://example.invalid/t3/thread"

export const TICKETS: Ticket[] = [
  {
    id: "DEMO-1482",
    title: "Spec sheet upload keeps the old revision",
    progress: { station: "build", tone: "gate" },
    updatedAt: ago(4),
    threadUrl: THREAD,
  },
  {
    id: "DEMO-1477",
    title: "Product search ranks discontinued items first",
    progress: { station: "build", tone: "run", returns: 1 },
    updatedAt: ago(1),
    threadUrl: THREAD,
  },
  {
    id: "DEMO-1469",
    title: "Firm profile page loses filters on back navigation",
    progress: { station: "build", tone: "stop", returns: 3 },
    updatedAt: ago(18),
    threadUrl: THREAD,
  },
  {
    id: "DEMO-1455",
    title: "Add submittal export to the project view",
    progress: { station: "product", tone: "gate" },
    updatedAt: ago(12),
    threadUrl: THREAD,
  },
  {
    id: "DEMO-1460",
    title: "Cache manufacturer logos on the product page",
    progress: { station: "technical-plan", tone: "run" },
    updatedAt: ago(0),
    threadUrl: THREAD,
  },
  {
    id: "DEMO-1431",
    title: "Fix date format in the weekly digest email",
    progress: "done",
    updatedAt: ago(130),
  },
  {
    id: "DEMO-1490",
    title: "Investigate slow manufacturer sync",
    progress: "not started",
    updatedAt: ago(60 * 26),
  },
  {
    id: "DEMO-1402",
    title: "Remove the legacy spec comparison table",
    progress: "done",
    updatedAt: ago(60 * 24 * 9),
  },
]

export const SERVICES: Service[] = [
  { name: "api", port: 8040, tone: "ready", url: "http://127.0.0.1:8040" },
  {
    name: "web",
    port: 3040,
    tone: "run",
    word: "Starting",
    detail: "Waiting for api",
  },
  {
    name: "worker",
    port: 8041,
    tone: "stop",
    word: "Failed",
    detail: "Exited with code 1",
  },
  { name: "search", port: 9240, tone: "idle", word: "Off" },
]

export const READY_SERVICES: Service[] = SERVICES.map((s) => ({
  ...s,
  tone: "ready",
  word: undefined,
  detail: undefined,
}))

export const LOG: LogLine[] = [
  {
    time: "10:42:01",
    level: "info",
    text: "Starting uvicorn on 127.0.0.1:8041",
  },
  {
    time: "10:42:02",
    level: "info",
    text: "Connected to postgres at 127.0.0.1:55432/demo_1469",
  },
  {
    time: "10:42:02",
    level: "warn",
    text: "Search index is 3 days old. Results can be stale.",
  },
  {
    time: "10:42:03",
    level: "error",
    text: "ImportError: cannot import name 'FirmFilter' from 'catalog.filters'",
  },
  { time: "10:42:03", level: "info", text: "Worker exited with code 1" },
]

export const STORY: Chapter[] = [
  {
    station: "workspace",
    tone: "ready",
    word: "Done",
    started: ago(94),
    duration: "3m",
    summary: "Created the worktrees for api and web and started both services.",
  },
  {
    station: "product",
    tone: "ready",
    word: "Done",
    started: ago(91),
    duration: "14m",
    summary:
      "Planned the filter state in the URL so back navigation restores it.",
    evidence: [{ label: "plan.md", href: "#plan" }],
  },
  {
    station: "build",
    tone: "ready",
    word: "Done",
    started: ago(77),
    duration: "41m",
    summary:
      "Moved filters to the query string and added a restore step on load.",
    evidence: [{ label: "Diff, 6 files", href: "#diff" }],
  },
  {
    station: "build",
    tone: "stop",
    word: "Changes asked",
    started: ago(36),
    duration: "9m",
    summary:
      "The reviewer found that clearing all filters leaves an empty query string.",
    sentBackTo: "build",
    evidence: [{ label: "review.md", href: "#review" }],
  },
  {
    station: "build",
    tone: "ready",
    word: "Done",
    started: ago(27),
    duration: "12m",
    summary: "Removed the empty query string and added a test for it.",
    steps: {
      label: "Ran 4 checks",
      items: [
        "Type check passed",
        "Lint passed",
        "Unit tests passed, 212 tests",
        "Added a test for an empty filter set",
      ],
    },
  },
  {
    station: "build",
    tone: "stop",
    word: "Failed",
    started: ago(15),
    duration: "11m",
    summary: "The worker does not start, so the filter sync check cannot run.",
    steps: {
      label: "Stopped at step 2 of 3",
      items: [
        "Started api and web",
        "Worker exited with code 1 after 4 seconds",
        "Filter sync check did not run",
      ],
    },
    evidence: [{ label: "worker.log", href: "#log" }],
  },
]

export const STEPS: Step[] = [
  { label: "Create worktrees for api and web", state: "done" },
  {
    label: "Copy the database",
    state: "done",
    detail: "demo_1491 from the shared copy",
  },
  {
    label: "Install packages",
    state: "run",
    detail: "web: 412 of 1,240 packages",
  },
  { label: "Start services", state: "todo" },
  { label: "Write the ticket journal", state: "todo" },
]

export const FAILED_STEPS: Step[] = [
  { label: "Create worktrees for api and web", state: "done" },
  {
    label: "Copy the database",
    state: "stop",
    detail: "Postgres is not running on port 55432. Start it, then retry.",
  },
  { label: "Install packages", state: "todo" },
]

export const SHORTCUTS: Shortcut[] = [
  { keys: ["⌘", "K"], label: "All actions" },
  { keys: ["/"], label: "Search tickets" },
  { keys: ["J"], label: "Next ticket" },
  { keys: ["K"], label: "Previous ticket" },
  { keys: ["O"], label: "Open the ticket in T3" },
  { keys: ["R"], label: "Refresh status" },
  { keys: ["D"], label: "Switch light and dark" },
  { keys: ["?"], label: "Show shortcuts" },
]

export const SINCE = { gate: ago(4), question: ago(12) }

export const NOTES: NoteEntry[] = [
  {
    id: "n1",
    author: "Sam Rivera",
    at: ago(140),
    text: "Firm filters must keep the old query string, so saved links still work.",
  },
  {
    id: "n2",
    author: "Build agent",
    agent: true,
    at: ago(95),
    text: "Kept the old firm query parameter and added the new filter keys next to it.",
    status: "Ran 4 checks",
    details: [
      "Type check passed",
      "Unit tests passed, 212 of 212",
      "Lint passed",
      "Old links open the same results",
    ],
    tone: "ready",
  },
  {
    id: "n3",
    author: "Sam Rivera",
    at: ago(20),
    text: "Ask in review whether rejected submittals stay in the export.",
  },
]

// Versions of the plan, oldest first.
export const PLAN_VERSIONS = [
  "1. Add firm filters to the submittal list.\n2. Keep the old query string.\n3. Test with saved links.",
  "1. Add firm and status filters to the submittal list.\n2. Keep the old query string and map it to the new keys.\n3. Test with saved links and the export.",
  "1. Add firm and status filters to the submittal list.\n2. Keep the old query string and map it to the new keys.\n3. Leave the export as it is. Review asks about rejected submittals.\n4. Test with saved links and the export.",
]

export const APP_MENU: AppMenuItem[] = [
  {
    id: "settings",
    label: "Settings",
    icon: SettingsIcon,
    shortcut: "⌘,",
    onSelect: () => toast("Sample: settings"),
  },
  {
    id: "keys",
    label: "Keyboard shortcuts",
    icon: KeyboardIcon,
    shortcut: "?",
    onSelect: () => toast("Sample: shortcuts"),
  },
  {
    id: "log",
    label: "Daemon log",
    icon: TerminalIcon,
    onSelect: () => toast("Sample: daemon log"),
  },
  {
    id: "guide",
    label: "Guide",
    icon: BookOpenIcon,
    badge: "New",
    onSelect: () => toast("Sample: guide"),
  },
  {
    id: "quit",
    label: "Quit aceticket",
    icon: LogOutIcon,
    shortcut: "⌘Q",
    onSelect: () => toast("Sample: quit"),
  },
]

export const APP_SETUP = {
  done: 2,
  total: 4,
  next: "Connect GitHub",
  onContinue: () => toast("Sample: connect GitHub"),
}

// A short factory map in the resolved shape the runtime sends. The real one is factory-map.json.
const tile = (id: string, lane: number, title: string, note = "") => ({
  id,
  lane,
  title,
  note,
})
export const FACTORY_MAP: FactoryMapConfig = {
  lanes: ["You", "Manager", "Worker", "Reviewers", "Tools"],
  rows: [
    {
      stage: "workspace",
      tiles: [tile("linear", 0, "Linear ticket")],
      links: [],
    },
    {
      stage: "workspace",
      tiles: [
        tile("launch", 1, "Prepare + launch"),
        {
          ...tile("session", 2, "Worker session", "not registered"),
          count: "sessions",
        },
      ],
      links: [
        [0, 1],
        [1, 2],
      ],
    },
    {
      stage: "current-state",
      tiles: [tile("current", 2, "1 · Current state")],
      links: [],
    },
    {
      stage: "product",
      tiles: [
        { ...tile("approve", 0, "Approve product"), gate: true },
        tile("product", 2, "2 · Product state"),
      ],
      links: [[0, 2]],
    },
    {
      stage: "technical-plan",
      tiles: [
        tile("plan", 2, "3 · Plan"),
        tile("plan-review", 3, "Plan review"),
      ],
      links: [[2, 3]],
    },
    {
      stage: "build",
      tiles: [
        { ...tile("build", 2, "4 · Build", "pstack playbook"), count: "parts" },
        tile("verify", 4, "verify-app"),
      ],
      links: [[2, 4]],
    },
    {
      stage: "build",
      tiles: [tile("security", 3, "Security audit", "before every push")],
      links: [[2, 3]],
    },
    {
      stage: "ship",
      tiles: [tile("pr", 2, "Commit · PR"), tile("ci", 4, "GitHub CI")],
      links: [[2, 4]],
    },
    {
      stage: "merged",
      tiles: [
        { ...tile("merge", 0, "Merge · cleanup", "approval"), gate: true },
      ],
      links: [[0, 2]],
    },
  ],
  spines: [
    { lane: 0, first: 0, last: 1 },
    { lane: 2, first: 1, last: 8 },
  ],
  callouts: [
    {
      id: "shift",
      lane: 1,
      first: 4,
      last: 6,
      title: "Shift change",
      note: "session-takeover resumes the same phase",
    },
  ],
}
