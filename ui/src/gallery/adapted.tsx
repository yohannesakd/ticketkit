import * as React from "react"
import {
  BoxIcon,
  DatabaseIcon,
  FileSearchIcon,
  FolderGit2Icon,
  GitBranchIcon,
  GitPullRequestIcon,
  KeyRoundIcon,
  LayoutListIcon,
  PlayIcon,
  RotateCwIcon,
  ServerIcon,
  TerminalIcon,
  TestTubeIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { AppMenu } from "@/components/product/app-menu"
import {
  DocumentActions,
  DocumentText,
} from "@/components/product/document-actions"
import { TicketNotes } from "@/components/product/ticket-notes"
import { CallCard, CallGroup, type Call } from "@/components/product/call-card"
import { ChangeList, type Change } from "@/components/product/change-list"
import { Checklist, type ChecklistStep } from "@/components/product/checklist"
import { CodeBlock } from "@/components/product/code-block"
import { DecisionList, type Decision } from "@/components/product/decision-list"
import { DetailFold } from "@/components/product/detail-fold"
import { FilterMenu, type FilterGroup } from "@/components/product/filter-menu"
import { NoticeStack, type Notice } from "@/components/product/notice-stack"
import {
  SegmentedControl,
  type SegmentOption,
} from "@/components/product/segmented-control"
import {
  Suggestion,
  type SuggestionOption,
} from "@/components/product/suggestion"
import { TipsPanel, type Tip } from "@/components/product/tips-panel"
import { WorkingPill } from "@/components/product/working-pill"
import { Group, Label, Section } from "@/gallery/layout"
import {
  APP_MENU,
  APP_SETUP,
  NOTES,
  PLAN_VERSIONS,
  THREAD,
} from "@/gallery/sample"

// Live samples count from the moment the gallery loads.
const LOADED = Date.now()

const CALLS: Call[] = [
  {
    id: "worktree",
    name: "git worktree add",
    summary: "DEMO-1477 for api and web",
    icon: FolderGit2Icon,
    status: "done",
    args: { ticket: "DEMO-1477", repos: ["api", "web"], base: "main" },
    result: {
      api: "../worktrees/DEMO-1477/api",
      web: "../worktrees/DEMO-1477/web",
    },
    duration: 2340,
  },
  {
    id: "install",
    name: "npm install",
    summary: "web",
    icon: BoxIcon,
    status: "done",
    args: { cwd: "web", frozenLockfile: true },
    result: "added 1,204 packages in 18s",
    duration: 18_400,
  },
  {
    id: "db",
    name: "copy_database",
    summary: "demo_dev to demo_1477",
    icon: DatabaseIcon,
    status: "failed",
    args: { from: "demo_dev", to: "demo_1477" },
    error:
      'pg_dump: error: connection to server on socket "/tmp/.s.PGSQL.5432" failed: No such file or directory\nIs the server running locally?',
    duration: 410,
  },
]

const RUNNING: Call = {
  id: "start",
  name: "start_services",
  summary: "api on 8041, web on 5174",
  icon: ServerIcon,
  status: "running",
  args: { services: ["api", "web"], ports: { api: 8041, web: 5174 } },
  startedAt: LOADED,
}

const LONG_RESULT = {
  ticket: "DEMO-1477",
  branch: "demo-1477-keep-filters-in-url",
  services: [
    { name: "api", port: 8041, ready: true, pid: 48211 },
    { name: "web", port: 5174, ready: true, pid: 48230 },
    { name: "worker", port: null, ready: false, pid: null },
  ],
  database: { name: "demo_1477", copiedFrom: "demo_dev", tables: 86 },
  env: { NODE_ENV: "development", API_URL: "http://localhost:8041" },
  checks: { types: "passed", lint: "passed", unit: { passed: 212, failed: 0 } },
}

const PHASES = [
  "Reading the ticket",
  "Making worktrees",
  "Installing packages",
  "Starting services",
]

const BEFORE_APPROVE: ChecklistStep[] = [
  { id: "diff", label: "Read the diff", icon: FileSearchIcon, done: true },
  {
    id: "tests",
    label: "Run the filter tests",
    icon: TestTubeIcon,
    done: true,
  },
  { id: "app", label: "Try it in the local app", icon: PlayIcon },
  { id: "back", label: "Check back navigation", icon: RotateCwIcon },
  { id: "pr", label: "Open the pull request", icon: GitPullRequestIcon },
]

const DECISIONS: Decision[] = [
  {
    id: "port",
    title: "Port 8040 is in use",
    detail: "Another api runs there. Start DEMO-1477 on 8041?",
    primary: "Use 8041",
    secondary: "Stop the other api",
  },
  {
    id: "worktree",
    title: "Remove the DEMO-1402 worktree?",
    detail: "Its pull request merged 3 days ago. Nothing is uncommitted.",
    primary: "Remove",
    secondary: "Keep",
    collapsed: true,
  },
  {
    id: "db",
    title: "Refresh the database copy?",
    detail: "demo_1477 is 6 days older than demo_dev.",
    primary: "Refresh",
    secondary: "Not now",
    collapsed: true,
  },
]

const SUGGESTION: SuggestionOption[] = [
  {
    id: "refresh",
    label: "Refresh changed tables",
    reason: (
      <>
        Only <strong>3 tables</strong> changed since the copy. A partial refresh
        takes about 20 seconds and keeps your test rows.
      </>
    ),
    signal: 3,
  },
  {
    id: "full",
    label: "Copy the full database",
    reason:
      "A full copy takes about 4 minutes and removes the rows you added for testing.",
    signal: 2,
  },
  {
    id: "keep",
    label: "Keep the old copy",
    reason:
      "The filter change does not read the tables that changed, but the worker might.",
    signal: 1,
  },
]

const NOTICES: Notice[] = [
  {
    id: "update",
    badge: "Update",
    title: "ticketkit 0.9 is ready",
    text: "Restart to get the new small window and faster service checks.",
    action: { label: "Restart now", onClick: () => toast("Sample: restart") },
  },
  {
    id: "merged",
    badge: "Merged",
    title: "DEMO-1431 merged",
    text: "You can remove its worktrees and database copy.",
    action: { label: "Open pull request", href: "#merged", external: true },
  },
  {
    id: "doctor",
    title: "Run the doctor once a week",
    text: "It finds stale worktrees, ports in use, and old database copies.",
  },
]

const SINCE_NINE: Change[] = [
  {
    label: "DEMO-1477",
    change: "Moved from Build to Review",
    tone: "good",
    direction: "up",
  },
  {
    label: "DEMO-1490",
    change: "QA failed: the worker does not start",
    tone: "bad",
    direction: "down",
  },
  {
    label: "DEMO-1462",
    change: "Waits for your answer on the plan",
    tone: "neutral",
  },
  {
    label: "Services",
    change: "web restarted twice after a port clash on 5173",
    tone: "bad",
    direction: "down",
  },
  {
    label: "DEMO-1431",
    change: "Merged and ready to clean up",
    tone: "good",
    direction: "up",
  },
]

const TIPS: Tip[] = [
  {
    id: "window",
    title: "Keep the small window open",
    description: "It stays on top and shows the tickets that need you.",
    action: "Open small window",
    doneLabel: "Opened",
    primary: true,
  },
  {
    id: "keys",
    title: "Learn the keys",
    description: "Press ? to see every shortcut.",
    action: "Show keys",
    doneLabel: "Shown",
  },
  {
    id: "token",
    title: "Connect the ticket tracker",
    description: "ticketkit reads ticket titles and states. It never writes.",
    action: "Connect",
    doneLabel: "Connected",
  },
]

const FILTER_GROUPS: FilterGroup[] = [
  {
    id: "needs",
    label: "Needs",
    options: [
      { id: "you", label: "Needs you" },
      { id: "running", label: "Running" },
      { id: "broken", label: "Broken" },
      { id: "idle", label: "Idle" },
    ],
  },
  {
    id: "station",
    label: "Station",
    chipPrefix: "At ",
    options: [
      { id: "workspace", label: "Workspace" },
      { id: "current-state", label: "Current state" },
      { id: "product", label: "Product" },
      { id: "technical-plan", label: "Technical plan" },
      { id: "build", label: "Build and verify" },
      { id: "delivery", label: "Delivery" },
      { id: "close", label: "Close" },
    ],
  },
  {
    id: "repo",
    label: "Repository",
    options: [
      { id: "api", label: "demo-api" },
      { id: "web", label: "demo-web" },
      { id: "worker", label: "demo-worker" },
    ],
  },
]

const VIEWS: SegmentOption[] = [
  { value: "all", label: "All", count: 14 },
  { value: "you", label: "Needs you", count: 3 },
  { value: "running", label: "Running", count: 5 },
  { value: "broken", label: "Broken", count: 1 },
]

const ICON_VIEWS: SegmentOption[] = [
  { value: "list", icon: LayoutListIcon, ariaLabel: "List" },
  { value: "branch", icon: GitBranchIcon, ariaLabel: "By branch" },
  { value: "terminal", icon: TerminalIcon, ariaLabel: "Log" },
]

const TABS: SegmentOption[] = [
  { value: "story", label: "Run story" },
  { value: "services", label: "Services", count: 3 },
  { value: "log", label: "Log" },
  { value: "keys", label: "Keys", badge: "New" },
  { value: "settings", label: "Settings", disabled: true },
]

// Runs a sample call: running, then failed the first time and done after Retry.
function useSampleCall() {
  const [call, setCall] = React.useState<Call>({
    id: "migrate",
    name: "run_migrations",
    summary: "demo_1477",
    icon: DatabaseIcon,
    status: "done",
    args: { database: "demo_1477", to: "latest" },
    result: { applied: 4, latest: "0087_filters_in_url" },
    duration: 1830,
  })
  const tries = React.useRef(0)
  const timer = React.useRef<number>(undefined)
  React.useEffect(() => () => clearTimeout(timer.current), [])
  const run = () => {
    tries.current++
    const fail = tries.current % 2 === 1
    const startedAt = Date.now()
    setCall((c) => ({
      ...c,
      status: "running",
      startedAt,
      result: undefined,
      error: undefined,
      duration: undefined,
    }))
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setCall((c) =>
        fail
          ? {
              ...c,
              status: "failed",
              error: 'Migration 0086 failed: column "filters" already exists.',
              duration: Date.now() - startedAt,
            }
          : {
              ...c,
              status: "done",
              result: { applied: 4, latest: "0087_filters_in_url" },
              duration: Date.now() - startedAt,
            }
      )
    }, 1600)
  }
  return [call, run] as const
}

// A plan with its versions. The new text fades in over the old one when the version changes.
export function PlanDocument({ className }: { className?: string }) {
  const [version, setVersion] = React.useState(PLAN_VERSIONS.length - 1)
  const text = PLAN_VERSIONS[version]
  return (
    <div className={className}>
      <DocumentText
        version={version}
        className="whitespace-pre-line text-ink-2"
      >
        {text}
      </DocumentText>
      <DocumentActions
        text={text}
        label="plan"
        versions={PLAN_VERSIONS.length}
        version={version}
        onVersionChange={setVersion}
        href={THREAD}
        className="mt-2 -ml-1"
      />
    </div>
  )
}

function Note({ from, children }: { from: string; children: React.ReactNode }) {
  return (
    <p className="mb-4 max-w-prose text-small text-ink-3">
      From {from}. {children}
    </p>
  )
}

export function Adapted() {
  const [call, runCall] = useSampleCall()
  const [working, setWorking] = React.useState(true)
  const [view, setView] = React.useState("you")
  const [saving, setSaving] = React.useState(false)
  const saveTimer = React.useRef<number>(undefined)
  React.useEffect(() => () => clearTimeout(saveTimer.current), [])
  const [round, setRound] = React.useState(0)

  return (
    <Group id="adapted" title="Adapted from affectUI">
      <p className="mt-3 max-w-prose text-ink-2">
        These components follow affectUI by Florian Höller (MIT). Each keeps the
        original layout, behaviour, and motion. Colour, type, and words come
        from this system, and state colours mark only state.
      </p>

      <Section
        id="calls"
        title="Call card and call group"
        note="One agent tool call or local command per line. It opens to the arguments, the result, and any error. A failed call opens by itself."
      >
        <Note from="Tool Call Card and Tool Call Group">
          The status uses our state marks. The live time is mono. Retry is an
          outline button in the error panel.
        </Note>
        <div className="grid max-w-xl gap-6">
          <div className="grid gap-2">
            <Label>Single calls</Label>
            <CallCard {...RUNNING} />
            <CallCard {...CALLS[0]} defaultOpen />
            <div className="flex flex-col gap-2">
              <CallCard {...call} onRetry={runCall} />
              <Button
                variant="outline"
                className="self-start"
                onClick={runCall}
                loading={call.status === "running"}
              >
                <PlayIcon aria-hidden data-icon="inline-start" />
                Run the migration
              </Button>
            </div>
          </div>
          <div>
            <Label>Group</Label>
            <CallGroup
              calls={CALLS}
              onRetry={(c) => toast(`Sample: retry ${c.name}`)}
            />
          </div>
          <div>
            <Label>Group while running</Label>
            <CallGroup
              calls={[CALLS[0], CALLS[1], RUNNING]}
              runningLabel="Making the workspace"
              defaultOpen
            />
          </div>
        </div>
      </Section>

      <Section
        id="code"
        title="Code block"
        note="Arguments and results as indented JSON, with copy. Long values show the first part and a Show all button."
      >
        <Note from="the Tool Call Card body">
          Keys use ink, values use the three code colours, and punctuation uses
          ink-3.
        </Note>
        <div className="grid max-w-xl gap-4">
          <CodeBlock label="Result" value={LONG_RESULT} />
          <CodeBlock label="Output" value="added 1,204 packages in 18s" />
        </div>
      </Section>

      <Section
        id="working"
        title="Working pill"
        note="Says what a local operation does now, with the time. It names each phase in turn and ends with the total time."
      >
        <Note from="Working Indicator">
          The spokes fade in turn and a darker band moves across the label. The
          check draws itself at the end.
        </Note>
        <div className="flex flex-wrap items-center gap-4">
          <WorkingPill key={round} phases={PHASES} done={!working} />
          <WorkingPill phases={["Starting services"]} size="sm" />
          <WorkingPill phases={["Copying the database"]} variant="plain" />
          <WorkingPill done doneLabel="Ready" size="sm" />
          <Button
            variant="outline"
            onClick={() => {
              if (!working) setRound((r) => r + 1)
              setWorking(!working)
            }}
          >
            {working ? "Finish" : "Start again"}
          </Button>
        </div>
      </Section>

      <Section
        id="checklist"
        title="Checklist"
        note="Steps the engineer ticks off. The bar fills as steps finish and turns green when all are done."
      >
        <Note from="Progress Checklist">
          The demo autoplay is gone. Rows are 32 px, 44 px on touch screens.
        </Note>
        <Checklist title="Before you approve" steps={BEFORE_APPROVE} />
      </Section>

      <Section
        id="decisions"
        title="Decision list"
        note="Local decisions that ticketkit can act on. An answer shows for a moment, folds away, and opens the next one."
      >
        <Note from="Decision Inbox">
          Station gates stay in T3. Focus moves to the next decision after each
          answer.
        </Note>
        <DecisionList
          decisions={DECISIONS}
          onDecide={(d, a) => toast(`Sample: ${d[a]}`)}
        />
      </Section>

      <Section
        id="suggestion"
        title="Suggestion"
        note="One suggested local action, how sure ticketkit is, and the alternatives. Accept can be undone."
      >
        <Note from="Smart Suggest">
          The signal has a word next to the bars. Alternatives open in our menu
          with arrow keys.
        </Note>
        <Suggestion
          title="The database copy is 6 days old"
          options={SUGGESTION}
          onAccept={(o) => toast(`Sample: ${o.label}`)}
        />
      </Section>

      <Section
        id="notices"
        title="Notice stack"
        note="Notices that do not describe live state, one behind the other. Dismiss the front one to read the next."
      >
        <Note from="Announcement Stack">
          The orbit art uses the line colour, with one run dot. Cards behind the
          front card show only their edges.
        </Note>
        <NoticeStack notices={NOTICES} />
      </Section>

      <Section
        id="changes"
        title="Change list"
        note="What changed in a period, one row per thing, with a mark for better, worse, or neither."
      >
        <Note from="Change Summary">Rows stack below 400 px.</Note>
        <ChangeList title="Since 09:00" period="Today" changes={SINCE_NINE} />
      </Section>

      <Section
        id="detail-fold"
        title="Detail fold"
        note="One status line that opens to the steps behind it. The run story uses it for each station's checks."
      >
        <Note from="Status Collapse">The tone comes from the state marks.</Note>
        <div className="grid max-w-sm gap-2">
          <DetailFold
            status="Ran 4 checks"
            details={[
              "Type check passed",
              "Lint passed",
              "Unit tests passed, 212 tests",
              "Added a test for an empty filter set",
            ]}
            defaultOpen
          />
          <DetailFold
            tone="stop"
            status="Stopped at step 2 of 3"
            details={["Started api and web", "Worker exited with code 1"]}
          />
          <DetailFold tone="idle" status="No checks ran" />
        </div>
      </Section>

      <Section
        id="tips"
        title="Tips panel"
        note="First-run tips with one action each. A done tip keeps its place and shows what happened."
      >
        <Note from="Onboarding Tips">
          Three columns, two below 560 px, and one below 380 px.
        </Note>
        <TipsPanel tips={TIPS} onClose={() => toast("Sample: close tips")} />
      </Section>

      <Section
        id="segmented"
        title="Segmented control"
        note="One choice from a few options. Use arrow keys, or drag along the options. It scrolls sideways when it does not fit."
      >
        <Note from="Segmented Control">
          The indicator slides to the chosen option. The edge that faces it
          leads, and it gives a little while you press.
        </Note>
        <div className="grid max-w-xl gap-5">
          <div>
            <Label>Buttons</Label>
            <SegmentedControl
              aria-label="Show"
              options={VIEWS}
              value={view}
              onChange={setView}
            />
          </div>
          <div>
            <Label>Tray, three sizes</Label>
            <div className="flex flex-wrap items-center gap-3">
              <SegmentedControl
                aria-label="Small"
                variant="tray"
                size="sm"
                options={VIEWS}
                defaultValue="all"
              />
              <SegmentedControl
                aria-label="Layout"
                variant="tray"
                options={ICON_VIEWS}
              />
              <SegmentedControl
                aria-label="Large"
                variant="tray"
                size="lg"
                options={VIEWS.slice(0, 2)}
              />
            </div>
          </div>
          <div>
            <Label>Underline tabs</Label>
            <SegmentedControl
              aria-label="Ticket"
              variant="underline"
              kind="tabs"
              options={TABS}
            />
          </div>
          <div className="max-w-72">
            <Label>Full width, in a narrow space</Label>
            <SegmentedControl
              aria-label="Show"
              variant="tray"
              fullWidth
              options={VIEWS}
            />
          </div>
        </div>
      </Section>

      <Section
        id="filter-menu"
        title="Filter menu"
        note="Filters in groups. Picked filters show as chips that fit one line. Use arrow keys to move, and Right and Left to open and close a group."
      >
        <Note from="Filter Menu">
          Checked boxes fill with ink. Closed groups are not in the page, so the
          focus order stays short.
        </Note>
        <FilterMenu
          groups={FILTER_GROUPS}
          defaultValue={{
            needs: ["you", "broken"],
            station: ["technical-plan"],
          }}
        />
      </Section>

      <Section
        id="loading"
        title="Button while loading"
        note="A spinner replaces the start icon. The button keeps its width and focus and ignores more clicks."
      >
        <Note from="Button">
          While it loads, the label dims and a band of its full colour moves
          across it, next to the spinner.
        </Note>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            loading={saving}
            onClick={() => {
              setSaving(true)
              saveTimer.current = window.setTimeout(
                () => setSaving(false),
                1600
              )
            }}
          >
            <KeyRoundIcon aria-hidden data-icon="inline-start" />
            Save token
          </Button>
          <Button variant="outline" loading>
            Restarting
          </Button>
          <span className="text-small text-ink-3">
            Spinners show only for local operations.
          </span>
        </div>
      </Section>

      <Section
        id="app-menu"
        title="App menu"
        note="Who is signed in, app actions, and the setup that is still open. Arrow keys move, and Enter chooses."
      >
        <Note from="Profile Menu">
          It opens from the initials in the header. Setup is the last row; it
          names the next step and continues it.
        </Note>
        <AppMenu
          name="Sam Rivera"
          email="sam@example.com"
          items={APP_MENU}
          setup={APP_SETUP}
        />
      </Section>

      <Section
        id="notes"
        title="Ticket notes"
        note="Notes for yourself, between the entries from the agent journal. Enter posts, and Shift and Enter starts a new line."
      >
        <Note from="Comment Thread">
          Notes stay on this machine and never go to an agent. The assistant
          reply became a journal entry, with its checks in a detail fold.
        </Note>
        <TicketNotes
          entries={NOTES}
          author="Sam Rivera"
          className="h-96 max-w-xl"
        />
      </Section>

      <Section
        id="document-actions"
        title="Document actions"
        note="Copy the version on screen, step through older versions, or open the thread in T3."
      >
        <Note from="Message Actions">
          Only copy, versions, and open stay. Votes, regenerate, and read aloud
          would steer the agent, so they are gone.
        </Note>
        <PlanDocument className="max-w-xl" />
      </Section>
    </Group>
  )
}
