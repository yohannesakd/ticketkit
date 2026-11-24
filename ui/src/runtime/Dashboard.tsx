import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { BoxIcon, PinIcon, SearchIcon } from "lucide-react"
import { LogView } from "@/components/product/log-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { StateMark } from "@/components/product/state-mark"
import { cn } from "@/lib/utils"
import { RuntimeDialog } from "./dialogs"
import { serviceLabel, serviceNames, ticketActions, unreachable } from "./model"
import { RuntimeStore } from "./store"
import { RuntimeRow } from "./ticket-list"
import type { Ticket } from "./types"
import { ResizableLayout } from "./resizable-layout"
import { TicketPane } from "./ticket-pane"
import { notify, useRuntimeActions } from "./use-actions"
import "./dashboard.css"

declare global {
  interface Window {
    ticketkitDesktop?: {
      getAlwaysOnTop: () => Promise<boolean>
      setAlwaysOnTop: (value: boolean) => Promise<boolean>
    }
  }
}

export default function Dashboard() {
  const [store] = useState(() => new RuntimeStore(notify))
  const pane = useRef<HTMLElement>(null)
  const focusedAction = useRef<string | null>(null)
  const subscribe = useCallback(
    (listener: () => void) =>
      store.subscribe(() => {
        focusedAction.current =
          document.activeElement?.closest<HTMLElement>("#pane [data-act]")
            ?.dataset.act || null
        listener()
      }),
    [store]
  )
  const state = useSyncExternalStore(subscribe, store.getSnapshot)
  const mode = state.mode
  const logTicket =
    mode.type === "logs"
      ? state.status?.tickets.find((item) => item.id === mode.ticket)
      : undefined
  const logLabel = (role: string) =>
    logTicket ? serviceLabel(logTicket, role) : role
  useLayoutEffect(() => {
    if (focusedAction.current && document.activeElement === document.body) {
      pane.current
        ?.querySelector<HTMLButtonElement>(
          `[data-act="${CSS.escape(focusedAction.current)}"]`
        )
        ?.focus()
    }
    focusedAction.current = null
  })
  const [command, setCommand] = useState(false)
  const [pinned, setPinned] = useState<boolean | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const ticket = store.ticket()
  const tickets = store.tickets()
  const groups = [
    {
      label: "Needs you",
      tickets: tickets.filter((item) => item.factory?.tone === "gate"),
    },
    {
      label: "Other tickets",
      tickets: tickets.filter((item) => item.factory?.tone !== "gate"),
    },
  ]
  const actions = ticket
    ? ticketActions(
        ticket,
        state.details.get(ticket.id),
        state.deployments.get(ticket.id)
      )
    : []
  const main = actions.find((action) => !action.disabled)
  useEffect(() => store.start(), [store])
  useEffect(() => {
    search.current?.focus()
    const bridge = window.ticketkitDesktop
    if (bridge)
      void bridge
        .getAlwaysOnTop()
        .then((value) => setPinned(Boolean(value)))
        .catch(() => {})
  }, [])
  const {
    modal,
    closeModal,
    openPrune,
    startDependencies,
    openStopDependencies,
    invoke,
  } = useRuntimeActions(store, ticket, () => search.current?.focus())
  const back = () => {
    store.back()
    search.current?.focus()
  }
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !modal
      ) {
        event.preventDefault()
        setCommand((value) => !value)
        return
      }
      if (modal || command) return
      const key = event.key
      if (key === "Escape") {
        event.preventDefault()
        if (state.mode.type !== "preview") back()
        else if (document.activeElement !== search.current)
          search.current?.focus()
        else if (state.query) store.setQuery("")
        return
      }
      if (state.mode.type !== "preview") return
      const buttons = [
        ...(pane.current?.querySelectorAll<HTMLButtonElement>(
          "[data-act]:not(:disabled), [data-open-actions]"
        ) || []),
      ]
      if (document.activeElement === search.current) {
        if (key === "ArrowDown" || key === "ArrowUp") {
          event.preventDefault()
          store.move(key === "ArrowDown" ? 1 : -1)
        } else if (key === "Enter") {
          event.preventDefault()
          void invoke(main)
        } else if (key === "Tab" && !event.shiftKey && buttons[0]) {
          event.preventDefault()
          buttons[0].focus()
        }
        return
      }
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (index >= 0) {
        if (key === "ArrowDown" || key === "ArrowUp") {
          event.preventDefault()
          const next = index + (key === "ArrowDown" ? 1 : -1)
          if (next < 0) search.current?.focus()
          else buttons[Math.min(next, buttons.length - 1)].focus()
          return
        }
        if (key === "Tab" && event.shiftKey) {
          event.preventDefault()
          if (index === 0)
            document
              .querySelector<HTMLElement>('[data-slot="resizable-handle"]')
              ?.focus()
          else search.current?.focus()
          return
        }
      }
      if (
        key.length === 1 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !(event.target as HTMLElement)?.closest("input, textarea")
      )
        search.current?.focus()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })
  const desktop = ["desktop", "compact"].some(
    (name) => new URLSearchParams(location.search).get(name) === "1"
  )
  const observation = state.status?.observation
  return (
    <TooltipProvider>
      <div className={cn("runtime-shell", desktop && "runtime-desktop")}>
        <header className="runtime-header flex min-h-11 items-center gap-3 px-3 py-1.5">
          <h1 className="flex shrink-0 items-center">
            {!desktop && <BoxIcon aria-hidden className="size-4 text-ink-2" />}
            <span className="sr-only">ticketkit</span>
          </h1>
          <div className="relative w-full max-w-72 min-w-0">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3"
            />
            <Input
              ref={search}
              id="search"
              aria-label="Search tickets"
              placeholder="Search"
              value={state.query}
              onChange={(event) => store.setQuery(event.target.value)}
              className="pl-8"
            />
          </div>
          <div
            id="summary"
            className="ml-auto flex shrink-0 items-center gap-3"
          >
            {state.error ? (
              <StateMark tone="stop" word="Runtime unavailable" />
            ) : (
              <>
                {observation?.state === "indeterminate" && (
                  <span title={observation.reason}>
                    <StateMark tone="gate" word="Inspection unavailable" />
                  </span>
                )}
                {state.status?.dependencies?.ok === false && (
                  <span className="flex items-center gap-1">
                    <StateMark
                      tone="stop"
                      word={`${unreachable(state.status.dependencies).join(", ") || "Dependencies"} down`}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      data-app-command="dependencies-start"
                      onClick={startDependencies}
                    >
                      Start
                    </Button>
                  </span>
                )}
              </>
            )}
          </div>
          {pinned !== null && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Pin window"
              title={pinned ? "Pinned on top" : "Pin on top"}
              aria-pressed={pinned}
              className={pinned ? "text-ink" : "text-ink-3"}
              onClick={() => {
                void window.ticketkitDesktop
                  ?.setAlwaysOnTop(!pinned)
                  .then((value) => setPinned(Boolean(value)))
                  .catch((error) =>
                    notify(
                      error?.message || "Could not change the window pin",
                      true
                    )
                  )
              }}
            >
              <PinIcon aria-hidden className={cn(pinned && "fill-current")} />
            </Button>
          )}
        </header>
        <ResizableLayout>
          <aside className="runtime-sidebar min-h-0 min-w-0 bg-raised">
            {state.view === "archived" && (
              <div className="flex items-center justify-between gap-2 border-b border-line py-1 pr-1 pl-4">
                <h2 className="text-small font-medium">Archived</h2>
                <Button
                  variant="ghost"
                  size="sm"
                  data-command="active"
                  onClick={() => {
                    store.setView("active")
                    search.current?.focus()
                  }}
                >
                  Show active
                </Button>
              </div>
            )}
            <div
              id="list"
              role="listbox"
              aria-label={
                state.view === "archived" ? "Archived tickets" : "Tickets"
              }
              className="runtime-list min-h-0 overflow-y-auto px-2 pt-2 pb-4"
            >
              {state.error ? (
                <p className="p-3 text-stop">{state.error}</p>
              ) : !state.status ? (
                <p className="p-3 text-ink-2">Loading tickets…</p>
              ) : !tickets.length ? (
                <p className="p-3 text-ink-2">
                  {state.query
                    ? `No tickets match “${state.query}”.`
                    : "No tickets."}
                </p>
              ) : (
                groups
                  .filter((group) => group.tickets.length > 0)
                  .map((group, index) => (
                    <div
                      role="group"
                      aria-label={group.label}
                      key={group.label}
                      className={cn(
                        index > 0 && "mt-2 border-t border-line pt-2"
                      )}
                    >
                      {group === groups[0] && (
                        <p className="px-2 pb-1 text-label text-gate">
                          {group.label}
                        </p>
                      )}
                      {group.tickets.map((item: Ticket) => (
                        <RuntimeRow
                          key={item.id}
                          ticket={item}
                          selected={item.id === state.selected}
                          select={() => {
                            store.select(item.id)
                            search.current?.focus()
                          }}
                          run={() => {
                            void invoke(main)
                          }}
                        />
                      ))}
                    </div>
                  ))
              )}
            </div>
          </aside>
          <main
            ref={pane}
            id="pane"
            className="runtime-pane min-h-0 min-w-0 overflow-y-auto p-4 pb-8"
          >
            {state.mode.type === "logs" ? (
              <div className="flex h-full min-h-64 flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="mr-auto font-mono text-heading font-semibold">
                    {state.mode.ticket}
                  </h2>
                  {(logTicket
                    ? serviceNames(logTicket)
                    : [state.mode.role]
                  ).map((role) => (
                    <Button
                      key={role}
                      variant="outline"
                      data-log-role={role}
                      aria-pressed={
                        state.mode.type === "logs" && state.mode.role === role
                      }
                      onClick={() => {
                        if (state.mode.type === "logs")
                          store.openLogs(state.mode.ticket, role)
                      }}
                    >
                      {logLabel(role)}
                    </Button>
                  ))}
                  <Button variant="ghost" data-back onClick={back}>
                    Back<Kbd>esc</Kbd>
                  </Button>
                </div>
                <LogView
                  key={`${state.mode.ticket}:${state.mode.role}`}
                  followAtBottom
                  showTime={false}
                  title={`${logLabel(state.mode.role)} log`}
                  className="min-h-0 flex-1"
                  lines={(
                    state.log?.content ||
                    state.logError ||
                    (state.log ? "(no output)" : "Loading…")
                  )
                    .split("\n")
                    .map((text) => ({
                      time: "",
                      text,
                      level: "info" as const,
                    }))}
                />
                <p className="log-note text-small text-ink-2">
                  {state.logNote}
                </p>
              </div>
            ) : ticket ? (
              <TicketPane
                ticket={ticket}
                checks={state.checks}
                deployments={state.deployments.get(ticket.id)}
                actions={actions}
                busy={state.busy}
                invoke={invoke}
                openCommands={() => setCommand(true)}
              />
            ) : (
              <p className="text-ink-2">Select a ticket.</p>
            )}
          </main>
        </ResizableLayout>
        <RuntimeDialog modal={modal} close={closeModal} />
        <CommandDialog
          open={command}
          onOpenChange={setCommand}
          title="All actions"
          description="Search for a ticket action"
          className="top-4 max-h-[calc(100dvh-2rem)]"
        >
          <Command>
            <CommandInput placeholder="Search actions" />
            <CommandList className="min-h-0">
              <CommandEmpty>No action has that name.</CommandEmpty>
              <CommandGroup heading={ticket?.id}>
                {actions.map((action) => (
                  <CommandItem
                    key={action.id}
                    data-action-id={action.id}
                    value={action.label}
                    className={
                      action.danger
                        ? "text-stop data-selected:text-stop"
                        : undefined
                    }
                    aria-busy={
                      Boolean(
                        ticket && state.busy.has(`${ticket.id}:${action.id}`)
                      ) || undefined
                    }
                    disabled={
                      action.disabled ||
                      Boolean(
                        ticket && state.busy.has(`${ticket.id}:${action.id}`)
                      )
                    }
                    onSelect={() => {
                      setCommand(false)
                      void invoke(action)
                    }}
                  >
                    <span data-action-label>{action.label}</span>
                    {action.disabled && (
                      <span className="text-small text-ink-3">
                        Deploy status is loading or a job is running.
                      </span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
              <CommandGroup heading="Tickets">
                <CommandItem
                  data-app-command="refresh"
                  value="Refresh tickets"
                  onSelect={() => {
                    setCommand(false)
                    void store.refresh()
                  }}
                >
                  Refresh tickets
                </CommandItem>
                <CommandItem
                  data-app-command={
                    state.view === "active" ? "archived" : "active"
                  }
                  value={
                    state.view === "active"
                      ? "Show archived tickets"
                      : "Show active tickets"
                  }
                  onSelect={() => {
                    setCommand(false)
                    store.setView(
                      state.view === "active" ? "archived" : "active"
                    )
                    search.current?.focus()
                  }}
                >
                  {state.view === "active"
                    ? "Show archived tickets"
                    : "Show active tickets"}
                </CommandItem>
                <CommandItem
                  data-app-command="prune"
                  value="Prune stale records"
                  onSelect={() => {
                    setCommand(false)
                    openPrune()
                  }}
                >
                  Prune stale records…
                </CommandItem>
              </CommandGroup>
              {state.status?.dependencies && (
                <CommandGroup heading="Dependencies">
                  <CommandItem
                    data-app-command="dependencies-start"
                    value="Start dependencies"
                    onSelect={() => {
                      setCommand(false)
                      startDependencies()
                    }}
                  >
                    Start dependencies
                  </CommandItem>
                  <CommandItem
                    data-app-command="dependencies-stop"
                    value="Stop dependencies"
                    className="text-stop data-selected:text-stop"
                    onSelect={() => {
                      setCommand(false)
                      openStopDependencies()
                    }}
                  >
                    Stop dependencies…
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </CommandDialog>
        <Toaster position="bottom-right" />
      </div>
    </TooltipProvider>
  )
}
