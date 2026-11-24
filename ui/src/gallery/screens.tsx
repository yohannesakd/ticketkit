import * as React from "react"
import {
  BoxIcon,
  ChevronLeftIcon,
  CommandIcon,
  DatabaseIcon,
  FolderGit2Icon,
  ListFilterIcon,
  MoreHorizontalIcon,
  PlusIcon,
  RefreshCwIcon,
} from "lucide-react"

import { STATIONS, ticketTone } from "@/lib/model"
import { AppMenu } from "@/components/product/app-menu"
import { AttentionCard } from "@/components/product/attention-card"
import { Banner } from "@/components/product/banner"
import { CallGroup, type Call } from "@/components/product/call-card"
import { CopyValue } from "@/components/product/copy-value"
import { FactList } from "@/components/product/fact-list"
import { FilterBar } from "@/components/product/filter-bar"
import { FilterMenu, type FilterValue } from "@/components/product/filter-menu"
import { LogView } from "@/components/product/log-view"
import { Panel, PanelBody } from "@/components/product/panel"
import { RowAction } from "@/components/product/row-action"
import { RunStory } from "@/components/product/run-story"
import { ServiceLine } from "@/components/product/service-line"
import { ServiceSummary } from "@/components/product/service-summary"
import { StateMark } from "@/components/product/state-mark"
import { TicketHeader } from "@/components/product/ticket-header"
import { TicketList } from "@/components/product/ticket-list"
import { TicketNotes } from "@/components/product/ticket-notes"
import { ViewState } from "@/components/product/view-state"
import { WorkingPill } from "@/components/product/working-pill"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PlanDocument } from "@/gallery/adapted"
import { Draft, Group, Section } from "@/gallery/layout"
import {
  APP_MENU,
  APP_SETUP,
  LOG,
  NOTES,
  SERVICES,
  SINCE,
  STORY,
  THREAD,
  TICKETS,
} from "@/gallery/sample"

export function Screens() {
  return (
    <Group id="screens" title="Screen drafts">
      <Section
        id="small-window"
        title="Small window"
        note="460 by 420 px, always on top. Tickets with the station meter, services in one line."
      >
        <div className="flex flex-wrap gap-6">
          <Draft name="Normal" note="Words and a meter in each row.">
            <SmallWindow>
              <TicketList tickets={TICKETS.slice(0, 7)} selected="DEMO-1482" />
            </SmallWindow>
          </Draft>
          <Draft
            name="Making a workspace"
            note="Working pill and the local commands. Retry the failed copy."
          >
            <SmallWindow>
              <MakingWorkspace />
            </SmallWindow>
          </Draft>
          <Draft
            name="Daemon offline"
            note="The offline view state replaces the list."
          >
            <SmallWindow offline>
              <ViewState
                kind="offline"
                title="The ticketkit daemon is not running"
                action={
                  <CopyValue
                    value="ticketkit daemon start"
                    label="start command"
                  />
                }
              >
                Start it in a terminal. This window reconnects by itself.
              </ViewState>
            </SmallWindow>
          </Draft>
        </div>
      </Section>

      <Section
        id="full-tab"
        title="Full tab"
        note="List and detail, with filters. The detail tabs hold the story, services, and log."
      >
        <FullTab />
      </Section>
    </Group>
  )
}

function SmallWindow({
  offline,
  children,
}: {
  offline?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex h-[420px] w-[460px] max-w-full flex-col overflow-hidden rounded-xl bg-canvas shadow-card">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b bg-raised pr-1.5 pl-3">
        {offline ? (
          <StateMark tone="stop" word="Daemon offline" />
        ) : (
          <ServiceSummary services={SERVICES} />
        )}
        <span className="ml-auto flex items-center">
          <RowAction icon={RefreshCwIcon} label="Refresh status" />
          <RowAction icon={CommandIcon} label="All actions" />
        </span>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-1">{children}</div>
    </div>
  )
}

const WORKSPACE_CALLS: Call[] = [
  {
    id: "worktree",
    name: "git worktree add",
    summary: "DEMO-1491 for api and web",
    icon: FolderGit2Icon,
    status: "done",
    args: { ticket: "DEMO-1491", repos: ["api", "web"], base: "main" },
    duration: 2340,
  },
  {
    id: "install",
    name: "npm install",
    summary: "web",
    icon: BoxIcon,
    status: "done",
    result: "added 1,204 packages in 18s",
    duration: 18_400,
  },
  {
    id: "db",
    name: "copy_database",
    summary: "demo_dev to demo_1491",
    icon: DatabaseIcon,
    status: "failed",
    args: { from: "demo_dev", to: "demo_1491" },
    error: "pg_dump: connection to server failed. Is Postgres running locally?",
    duration: 410,
  },
]

function MakingWorkspace() {
  const [calls, setCalls] = React.useState(WORKSPACE_CALLS)
  const timer = React.useRef<number>(undefined)
  React.useEffect(() => () => clearTimeout(timer.current), [])
  const failed = calls.some((call) => call.status === "failed")
  const running = calls.some((call) => call.status === "running")
  const retry = (target: Call) => {
    const startedAt = Date.now()
    const update = (patch: Partial<Call>) =>
      setCalls((all) =>
        all.map((call) =>
          call.id === target.id ? { ...call, ...patch } : call
        )
      )
    update({
      status: "running",
      startedAt,
      error: undefined,
      duration: undefined,
    })
    timer.current = window.setTimeout(
      () =>
        update({
          status: "done",
          result: { tables: 86, rows: 412_908 },
          duration: Date.now() - startedAt,
        }),
      1600
    )
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex flex-col items-start gap-1.5">
        <p className="font-semibold">Making the DEMO-1491 workspace</p>
        {failed ? (
          <StateMark tone="stop" word="Stopped at the database copy" />
        ) : (
          <WorkingPill
            size="sm"
            phases={["Copying the database", "Starting services"]}
            done={!running}
            doneLabel="Workspace ready"
          />
        )}
      </div>
      <CallGroup
        calls={calls}
        runningLabel="Running local commands"
        label="Ran 3 local commands"
        defaultOpen
        onRetry={retry}
      />
    </div>
  )
}

const STATION_FILTERS = [
  {
    id: "station",
    label: "Station",
    chipPrefix: "At ",
    options: STATIONS.map((station) => ({
      id: station.id,
      label: station.name,
    })),
  },
]

function FullTab() {
  const [selected, setSelected] = React.useState("DEMO-1469")
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState("all")
  const [more, setMore] = React.useState<FilterValue>({})
  // Below 48rem the tab shows one pane at a time.
  const [view, setView] = React.useState<"list" | "detail">("list")
  const listRef = React.useRef<HTMLDivElement>(null)
  const backRef = React.useRef<HTMLButtonElement>(null)
  const show = (next: "list" | "detail") => {
    setView(next)
    // Focus follows the pane that comes into view. A hidden Back button has no offsetParent.
    requestAnimationFrame(() => {
      if (next === "detail") {
        if (backRef.current?.offsetParent) backRef.current.focus()
      } else
        listRef.current
          ?.querySelector<HTMLElement>("[aria-pressed=true]")
          ?.focus()
    })
  }
  const stations = more.station ?? []
  const ticket = TICKETS.find((t) => t.id === selected)!
  const count = (tone: string) =>
    TICKETS.filter((t) => ticketTone(t) === tone).length
  const shown = TICKETS.filter(
    (t) =>
      (filter === "all" || ticketTone(t) === filter) &&
      (stations.length === 0 ||
        (typeof t.progress === "object" &&
          stations.includes(t.progress.station))) &&
      `${t.id} ${t.title}`.toLowerCase().includes(query.toLowerCase())
  )

  return (
    <div
      data-view={view}
      className="group/tab @container/tab flex h-[720px] flex-col overflow-hidden rounded-xl bg-canvas shadow-card"
    >
      <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-raised px-3 @2xl/tab:gap-4 @2xl/tab:px-4">
        <span className="shrink-0 text-heading font-semibold">ticketkit</span>
        <ServiceSummary services={SERVICES} />
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <Button variant="ghost" className="text-ink-2 @max-2xl/tab:hidden">
            All actions
            <Kbd className="font-mono">⌘K</Kbd>
          </Button>
          <span className="@2xl/tab:hidden">
            <RowAction icon={CommandIcon} label="All actions" />
          </span>
          <Button>
            <PlusIcon aria-hidden data-icon="inline-start" />
            <span className="@max-2xl/tab:hidden">New ticket workspace</span>
            <span className="@2xl/tab:hidden">New</span>
          </Button>
          <AppMenu
            name="Sam Rivera"
            email="sam@example.com"
            items={APP_MENU}
            setup={APP_SETUP}
            className="ml-1"
          />
        </span>
      </header>
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 p-3 @3xl/tab:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] @3xl/tab:p-4">
        <div
          ref={listRef}
          className="flex min-h-0 flex-col gap-2 @max-3xl/tab:group-data-[view=detail]/tab:hidden"
        >
          <FilterBar
            query={query}
            onQueryChange={setQuery}
            filter={filter}
            onFilterChange={setFilter}
            filters={[
              { value: "all", label: "All", count: TICKETS.length },
              { value: "gate", label: "Needs you", count: count("gate") },
              { value: "stop", label: "Stopped", count: count("stop") },
            ]}
          >
            <Popover>
              <PopoverTrigger
                render={
                  <Button variant="outline">
                    <ListFilterIcon aria-hidden data-icon="inline-start" />
                    Filters
                    {stations.length > 0 && (
                      <span className="font-mono text-small text-ink-3">
                        {stations.length}
                      </span>
                    )}
                  </Button>
                }
              />
              <PopoverContent align="start" className="w-90 p-0">
                <FilterMenu
                  groups={STATION_FILTERS}
                  value={more}
                  onChange={setMore}
                  className="max-w-none bg-transparent shadow-none"
                />
              </PopoverContent>
            </Popover>
          </FilterBar>
          <Panel className="min-h-0 flex-1">
            <PanelBody>
              {shown.length > 0 ? (
                <TicketList
                  tickets={shown}
                  selected={selected}
                  onSelect={(id) => {
                    setSelected(id)
                    show("detail")
                  }}
                />
              ) : (
                <ViewState
                  kind="empty"
                  title="No ticket matches"
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setQuery("")
                        setFilter("all")
                        setMore({})
                      }}
                    >
                      Clear the filters
                    </Button>
                  }
                >
                  Search looks at ticket numbers and titles.
                </ViewState>
              )}
            </PanelBody>
          </Panel>
        </div>
        <Panel className="min-h-0 overflow-auto p-3 @max-3xl/tab:group-data-[view=list]/tab:hidden @3xl/tab:p-4">
          <div className="flex flex-col gap-4">
            <Button
              ref={backRef}
              variant="ghost"
              size="sm"
              onClick={() => show("list")}
              className="-mb-2 -ml-1.5 self-start text-ink-2 @3xl/tab:hidden"
            >
              <ChevronLeftIcon aria-hidden data-icon="inline-start" />
              All tickets
            </Button>
            <TicketHeader
              ticket={ticket}
              actions={
                <RowAction icon={MoreHorizontalIcon} label="More actions" />
              }
            />
            {typeof ticket.progress === "object" &&
              ticket.progress.tone === "gate" && (
                <AttentionCard
                  kind={
                    ticket.progress.station === "product" ? "question" : "gate"
                  }
                  ticket={ticket.id}
                  station={ticket.progress.station}
                  since={
                    ticket.progress.station === "product"
                      ? SINCE.question
                      : SINCE.gate
                  }
                  text={
                    ticket.progress.station === "product"
                      ? "Should the export include rejected submittals, or only the open and approved ones?"
                      : "Two reviewers agree on the fix. One asks whether old revisions must stay downloadable. Approve, or send it back to Build."
                  }
                  threadUrl={THREAD}
                />
              )}
            {typeof ticket.progress === "object" &&
              ticket.progress.tone === "stop" && (
                <Banner
                  tone="stop"
                  title="worker stopped"
                  action={
                    <Button size="sm" variant="outline">
                      Restart worker
                    </Button>
                  }
                >
                  It exited with code 1, so QA cannot run.
                </Banner>
              )}
            <Tabs defaultValue="story">
              <TabsList>
                <TabsTrigger value="story">Story</TabsTrigger>
                <TabsTrigger value="notes">Notes</TabsTrigger>
                <TabsTrigger value="services">Services</TabsTrigger>
                <TabsTrigger value="log">Log</TabsTrigger>
                <TabsTrigger value="details">Details</TabsTrigger>
              </TabsList>
              <TabsContent value="story" className="pt-4">
                <RunStory chapters={STORY} />
                <section className="mt-5 border-t pt-4">
                  <h3 className="mb-2 font-semibold">Plan</h3>
                  <PlanDocument />
                </section>
              </TabsContent>
              <TabsContent value="notes" className="pt-3">
                <TicketNotes
                  entries={NOTES}
                  author="Sam Rivera"
                  className="h-96"
                />
              </TabsContent>
              <TabsContent value="services" className="pt-2">
                <div className="divide-y">
                  {SERVICES.map((service) => (
                    <ServiceLine
                      key={service.name}
                      service={service}
                      onRestart={() => {}}
                      onStop={() => {}}
                    />
                  ))}
                </div>
              </TabsContent>
              <TabsContent value="log" className="pt-3">
                <LogView title="worker log" lines={LOG} className="h-64" />
              </TabsContent>
              <TabsContent value="details" className="pt-3">
                <FactList
                  facts={[
                    {
                      label: "Branch",
                      value: (
                        <CopyValue
                          value="feature/demo-1469-firm-filters"
                          label="branch"
                        />
                      ),
                    },
                    {
                      label: "Worktree",
                      value: (
                        <CopyValue
                          value="~/code/demo/tickets/DEMO-1469"
                          label="worktree path"
                        />
                      ),
                    },
                    {
                      label: "Database",
                      value: <CopyValue value="demo_1469" label="database" />,
                    },
                  ]}
                />
              </TabsContent>
            </Tabs>
          </div>
        </Panel>
      </div>
    </div>
  )
}
