import * as React from "react"

import {
  FactoryMap,
  entered,
  type FactoryMapConfig,
  type MapCallout,
  type MapTile,
} from "@/components/product/factory-map"
import { StateMark } from "@/components/product/state-mark"
import { FactList, type Fact } from "@/components/product/fact-list"
import { CopyButton } from "@/components/product/copy-value"
import { RelativeTime } from "@/components/product/relative-time"
import { Button } from "@/components/ui/button"
import { PopoverClose } from "@/components/ui/popover"
import { STATIONS } from "@/lib/model"
import { cn } from "@/lib/utils"
import { client, errorText } from "./client"
import {
  deployRoles,
  deployStatusText,
  roleStateLabel,
  serviceLabel,
  serviceNames,
} from "./model"
import { PhaseDrawer } from "./phase-drawer"
import {
  type Deployments,
  type Factory,
  type PhaseGroup,
  type RuntimeAction,
  type ThreadFacts,
  type Ticket,
} from "./types"

type FactoryWorker = Factory["workers"][number]

// The page reads the map once. A failed read is tried again on the next mount.
let mapRequest: Promise<FactoryMapConfig> | null = null
function useFactoryMap() {
  const [state, setState] = React.useState<{
    map?: FactoryMapConfig
    error?: string
  }>({})
  React.useEffect(() => {
    let live = true
    mapRequest ??= client.factoryMap()
    mapRequest.then(
      (map) => live && setState({ map }),
      (error) => {
        mapRequest = null
        if (live) setState({ error: errorText(error) })
      }
    )
    return () => {
      live = false
    }
  }, [])
  return state
}

function workerState(thread: ThreadFacts) {
  if (thread.state === "unavailable") return "T3 unavailable"
  if (thread.state === "not-found") return "Thread not found"
  if (thread.deletedAt) return "Deleted"
  if (thread.archivedAt) return "Archived"
  if (thread.openRequests.length) return "Needs you"
  return thread.latestTurn?.working ? "Working" : "Idle"
}

const requestWord: Record<string, string> = {
  user_input: "Asks a question",
  command: "Asks to run a command",
  "file-read": "Asks to read a file",
}

// A worker is worth a visible line only while it works or waits for the engineer.
const active = (worker: FactoryWorker) =>
  worker.t3.state === "found" &&
  !worker.t3.archivedAt &&
  !worker.t3.deletedAt &&
  Boolean(worker.t3.openRequests.length || worker.t3.latestTurn?.working)

function WorkerLine({ worker }: { worker: FactoryWorker }) {
  const t3 = worker.t3
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-small">
      {t3.state === "found" && t3.openRequests.length ? (
        <StateMark
          tone="gate"
          word={requestWord[t3.openRequests[0].kind] ?? "Asks for a decision"}
        />
      ) : t3.state === "found" && t3.latestTurn?.working ? (
        <StateMark tone="run" word="Working" />
      ) : (
        <span className="text-ink-2">{workerState(t3)}</span>
      )}
      {t3.state === "found" && t3.openRequests.length > 0 && (
        <RelativeTime
          at={t3.openRequests[0].createdAt}
          ago
          className="text-ink-3"
        />
      )}
      <span className="min-w-0 truncate font-medium">
        {worker.name || worker.role || "Worker"}
      </span>
      {worker.threadId && (
        <CopyButton value={worker.threadId} label="thread ID" />
      )}
    </div>
  )
}

function PullRequests({ prs }: { prs: string[] }) {
  return (
    <nav
      aria-label="Pull requests"
      className="ml-auto flex flex-wrap gap-x-3 text-small"
    >
      {prs.map((url) => (
        <a
          key={url}
          className="text-run underline-offset-2 hover:underline"
          href={url}
          target="_blank"
          rel="noopener"
        >
          PR #{url.split("/").at(-1)}
        </a>
      ))}
    </nav>
  )
}

function Recorded({ value }: { value: string | null }) {
  return value ? (
    <p className="max-h-60 overflow-y-auto break-words whitespace-pre-wrap">
      {value}
    </p>
  ) : (
    <p className="text-ink-2">Not recorded in discussion.md.</p>
  )
}

const Facts = ({ facts }: { facts: Fact[] }) =>
  facts.length ? <FactList facts={facts} /> : null

function Actions({ children }: { children: React.ReactNode[] }) {
  const shown = children.filter(Boolean)
  return shown.length ? (
    <div className="flex flex-wrap gap-1.5">{shown}</div>
  ) : null
}

function Sessions({ workers }: { workers: FactoryWorker[] }) {
  if (!workers.length)
    return <p className="text-ink-2">No worker session is registered.</p>
  return (
    <ul className="grid gap-1.5">
      {workers.map((worker, index) => (
        <li
          key={`${worker.threadId}:${index}`}
          className="flex min-w-0 flex-wrap items-center gap-x-2 text-small"
        >
          <b className="font-medium">
            {worker.name || worker.role || "Worker"}
          </b>
          <span className="text-ink-2">
            {[worker.provider, worker.model, workerState(worker.t3)]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {worker.launchedAt && (
            <RelativeTime at={worker.launchedAt} ago className="text-ink-3" />
          )}
          {worker.threadId && (
            <CopyButton value={worker.threadId} label="thread ID" />
          )}
        </li>
      ))}
    </ul>
  )
}

function Links({ links }: { links: { label: string; url: string }[] }) {
  return (
    <nav className="flex flex-wrap gap-x-3 gap-y-1 text-small">
      {links.map((link) => (
        <a
          key={link.url}
          className="text-run underline-offset-2 hover:underline"
          href={link.url}
          target="_blank"
          rel="noopener"
        >
          {link.label}
        </a>
      ))}
    </nav>
  )
}

const prLinks = (prs: string[]) =>
  prs.map((url) => ({ label: `PR #${url.split("/").at(-1)}`, url }))

// What one tile on the factory map shows when opened: its recorded facts and the actions that act on it.
// A tile with nothing recorded stays plain.
function tileDetail(
  { detail, match }: MapTile | MapCallout,
  {
    ticket,
    factory,
    deployments,
    waiting,
    showActivity,
    act,
  }: {
    ticket: Ticket
    factory: Factory
    deployments?: Deployments
    waiting: string | null
    showActivity: (group: PhaseGroup) => void
    act: (id: string) => React.ReactNode
  }
): React.ReactNode {
  const { fields, pipeline, links } = factory
  const since = (phase: Parameters<typeof entered>[1], label = "Entered") => {
    const at = entered(pipeline?.history, phase)
    return at ? [{ label, value: at }] : []
  }
  const evidence: Fact[] =
    factory.evidence.count === null
      ? []
      : [
          {
            label: "Evidence",
            value: `${factory.evidence.count}${factory.evidence.limited ? "+" : ""} files`,
          },
        ]
  const waits: Fact[] = waiting ? [{ label: "Waiting on", value: waiting }] : []
  const activity = (group: PhaseGroup, label: string) => (
    <PopoverClose
      key={group}
      render={<Button size="sm" variant="ghost" />}
      onClick={() => showActivity(group)}
    >
      {label}
    </PopoverClose>
  )
  switch (detail) {
    case undefined:
      return null
    case "source":
      return links.source ? (
        <Links links={[{ label: "Open ticket source", url: links.source }]} />
      ) : null
    case "worktrees": {
      const facts = Object.entries(ticket.worktrees ?? {}).flatMap(
        ([name, root]) =>
          root ? [{ label: name, value: root, mono: true }] : []
      )
      return (
        <>
          <Facts facts={facts} />
          <Actions>{[act("sync-staging")]}</Actions>
        </>
      )
    }
    case "sessions":
      return <Sessions workers={factory.workers} />
    case "current-state":
      return (
        <>
          <Facts facts={[...since("current-state"), ...evidence]} />
          <Actions>{[act("notes"), act("docs")]}</Actions>
        </>
      )
    case "services":
      return (
        <>
          <FactList
            facts={serviceNames(ticket).flatMap((role) =>
              ticket.roles[role]
                ? [
                    {
                      label: serviceLabel(ticket, role),
                      value: `${roleStateLabel(ticket.roles[role])}${ticket.ports?.[role] ? ` · :${ticket.ports[role]}` : ""}`,
                    },
                  ]
                : []
            )}
          />
          <Actions>
            {[
              act(`open-${serviceNames(ticket).at(-1)}`),
              act("start"),
              ...serviceNames(ticket).map((role) => act(`start-${role}`)),
              ...serviceNames(ticket).map((role) => act(`logs-${role}`)),
            ]}
          </Actions>
        </>
      )
    case "product-approval":
    case "product":
      return (
        <>
          <Facts facts={detail === "product" ? since("product") : waits} />
          <Recorded value={fields.product} />
        </>
      )
    case "plan-approval":
    case "plan":
      return (
        <>
          <FactList
            facts={[
              ...(detail === "plan" ? since("technical-plan") : waits),
              ...(pipeline
                ? [
                    {
                      label: "Plan lock",
                      value: pipeline.step >= 3 ? "Locked" : "Not locked",
                    },
                  ]
                : []),
            ]}
          />
          <Recorded value={fields.implementationPlan} />
        </>
      )
    case "plan-review":
      return (
        <>
          <Recorded value={fields.planReview} />
          <Actions>{[activity("plan", "Plan activity")]}</Actions>
        </>
      )
    case "build":
      return (
        <>
          <Facts facts={since("build")} />
          {pipeline?.parts.length ? (
            <ol className="grid list-decimal gap-0.5 pl-5">
              {pipeline.parts.map((part) => (
                <li key={part}>{part}</li>
              ))}
            </ol>
          ) : (
            <p className="text-ink-2">No parts recorded in the plan.</p>
          )}
          <Actions>{[activity("build", "Build activity")]}</Actions>
        </>
      )
    case "review":
      return (
        <>
          <p className="text-ink-2">
            Review agent runs are listed in Build activity.
          </p>
          <Actions>{[activity("build", "Build activity")]}</Actions>
        </>
      )
    case "verify":
      return (
        <>
          <Facts facts={evidence} />
          {fields.verified.length ? (
            <ul className="grid max-h-60 list-disc gap-0.5 overflow-y-auto pl-5">
              {fields.verified.map((value, index) => (
                <li key={index} className="break-words">
                  {value}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">No verified checks recorded.</p>
          )}
          <Actions>{[act("docs")]}</Actions>
        </>
      )
    case "status":
      return <Recorded value={fields.status} />
    case "pr":
      return (
        <>
          <Facts facts={since("ship")} />
          {links.prs.length ? (
            <Links links={prLinks(links.prs)} />
          ) : (
            <p className="text-ink-2">No pull request linked.</p>
          )}
        </>
      )
    case "ci": {
      const entries = deployRoles(deployments).flatMap((role) => {
        const entry = deployments?.roles?.[role]
        return entry ? [{ role, entry }] : []
      })
      return (
        <>
          {entries.length > 0 ? (
            <FactList
              facts={entries.map(({ role, entry }) => ({
                label: role,
                value: deployStatusText(entry),
              }))}
            />
          ) : (
            <p className="text-ink-2">No deploy.</p>
          )}
          <Links
            links={entries.flatMap(({ role, entry }) => [
              ...(entry.url
                ? [{ label: `${role} site`, url: entry.url }]
                : []),
              ...(entry.runUrl
                ? [{ label: `${role} run`, url: entry.runUrl }]
                : []),
            ])}
          />
          <Actions>{[act("deploy")]}</Actions>
        </>
      )
    }
    case "merge":
      return (
        <>
          <FactList
            facts={[
              ...waits,
              ...since("done", "Merged"),
              ...(pipeline
                ? [
                    {
                      label: "Pull request",
                      value: { none: "None", open: "Open", merged: "Merged" }[
                        pipeline.pr
                      ],
                    },
                  ]
                : []),
            ]}
          />
          <Actions>{[act("close")]}</Actions>
        </>
      )
    case "doc": {
      const name = (match ?? "").toLowerCase()
      const found = links.docs.filter((doc) =>
        doc.label.toLowerCase().includes(name)
      )
      return (
        <>
          <p className={cn(!found.length && "text-ink-2")}>
            {found.length
              ? found.map((doc) => doc.label.replace(/^docs\//, "")).join(", ")
              : `No file matching “${match}” in the docs folder.`}
          </p>
          <Actions>{[act("docs")]}</Actions>
        </>
      )
    }
    default:
      return (
        <p className="text-ink-2">
          factory-map.json names an unknown detail “{detail}”.
        </p>
      )
  }
}

// The visible part: where the ticket stands and the one sentence that matters now.
// The factory map shows the ticket on the line. Plan, Build, and Ship open a drawer
// with the phase records and agent activity.
export function FactorySummary({
  ticket,
  factory,
  deployments,
  actions,
  busy,
  invoke,
}: {
  ticket: Ticket
  factory: Factory
  deployments?: Deployments
  actions: RuntimeAction[]
  busy: Set<string>
  invoke: (action: RuntimeAction) => Promise<unknown>
}) {
  const [open, setOpen] = React.useState<PhaseGroup | null>(null)
  const drawerId = React.useId()
  // The runtime keeps "none" verbatim; it does not count as waiting.
  const waiting = factory.fields.waitingOn
  const waits = Boolean(waiting && !/^none(?:\s|[.!]|$)/i.test(waiting))
  const focus = waits ? waiting : factory.fields.next
  const workers = factory.workers.filter(active)
  const { map, error } = useFactoryMap()
  return (
    <section aria-label="Factory" className="grid gap-2">
      {error && (
        <p role="alert" className="text-stop">
          Could not load the factory map. {error}
        </p>
      )}
      {map && (
        <FactoryMap
          map={map}
          value={{
            station: factory.station,
            tone: factory.tone,
            pipeline: factory.pipeline,
            sessions: factory.workers.length,
          }}
          open={open}
          controls={drawerId}
          onToggle={(group) => setOpen(open === group ? null : group)}
          detail={(item) =>
            tileDetail(item, {
              ticket,
              factory,
              deployments,
              waiting: waits ? waiting : null,
              showActivity: setOpen,
              act: (actionId) => {
                const action = actions.find((item) => item.id === actionId)
                return (
                  action && (
                    <Button
                      key={action.id}
                      size="sm"
                      variant="outline"
                      disabled={action.disabled}
                      loading={busy.has(`${ticket.id}:${action.id}`)}
                      title={action.hint}
                      className={cn(action.danger && "text-stop")}
                      onClick={() => {
                        void invoke(action)
                      }}
                    >
                      {action.label}
                    </Button>
                  )
                )
              },
            })
          }
        />
      )}
      {open && (
        <PhaseDrawer
          id={drawerId}
          ticket={ticket.id}
          group={open}
          factory={factory}
        />
      )}
      {(focus || factory.links.prs.length > 0) && (
        <div className="flex min-w-0 items-start gap-x-3">
          {focus && (
            <p
              className="line-clamp-2 min-w-0 break-words text-ink-2"
              title={focus}
            >
              {focus}
            </p>
          )}
          <PullRequests prs={factory.links.prs} />
        </div>
      )}
      {workers.map((worker, index) => (
        <WorkerLine key={`${worker.threadId}:${index}`} worker={worker} />
      ))}
    </section>
  )
}

// The full record, shown on demand inside the pane's details.
export function FactoryDetails({ factory }: { factory: Factory }) {
  const text = (value: string | null) => (
    <span className="break-words whitespace-pre-wrap">
      {value ?? "Not recorded"}
    </span>
  )
  return (
    <div className="grid gap-3">
      <ol
        aria-label="Stations"
        className="flex flex-wrap gap-x-3 gap-y-1 text-small text-ink-3"
      >
        {STATIONS.map((station) => (
          <li
            key={station.id}
            aria-current={factory.station === station.id ? "step" : undefined}
            className={cn(
              factory.station === station.id && "font-medium text-ink",
              factory.passed.includes(station.id) && "text-ready"
            )}
          >
            {factory.passed.includes(station.id) && (
              <span aria-label="Passed">✓ </span>
            )}
            {station.name}
          </li>
        ))}
      </ol>
      <FactList
        facts={[
          { label: "Status", value: text(factory.fields.status) },
          { label: "Waiting on", value: text(factory.fields.waitingOn) },
          { label: "Next", value: text(factory.fields.next) },
          { label: "Product", value: text(factory.fields.product) },
          {
            label: "Technical plan",
            value: text(factory.fields.implementationPlan),
          },
          { label: "Plan review", value: text(factory.fields.planReview) },
          ...factory.fields.verified.map((value, index) => ({
            label: `Verified ${index + 1}`,
            value: text(value),
          })),
          {
            label: "Evidence",
            value:
              factory.evidence.count === null
                ? "Unavailable"
                : `${factory.evidence.count}${factory.evidence.limited ? "+" : ""} files`,
          },
          ...(factory.database.state === "unavailable"
            ? [
                {
                  label: "T3",
                  value: `Unavailable: ${factory.database.reason}`,
                },
              ]
            : []),
          ...Object.entries(factory.sources)
            .filter(([, source]) => source.state !== "available")
            .map(([label, source]) => ({
              label,
              value: `${source.state}${source.reason ? `: ${source.reason}` : ""}`,
            })),
          { label: "Station rule", value: factory.rule, mono: true },
          { label: "State rule", value: factory.toneRule, mono: true },
        ]}
      />
      <div aria-label="Worker sessions" className="grid min-w-0 gap-1">
        {factory.workers.length === 0 ? (
          <p className="text-small text-ink-2">No worker sessions recorded.</p>
        ) : (
          factory.workers.map((worker, index) => (
            <div
              key={`${worker.threadId}:${index}`}
              className="flex min-w-0 flex-wrap items-center gap-x-2 text-small"
            >
              <b className="font-medium">
                {worker.name || worker.role || "Worker"}
              </b>
              <span className="text-ink-2">{worker.model}</span>
              <span className="text-ink-2">{workerState(worker.t3)}</span>
              {worker.threadId && (
                <span className="flex min-w-0 items-center gap-1 font-mono text-ink-3">
                  <span className="truncate">{worker.threadId}</span>
                  <CopyButton value={worker.threadId} label="thread ID" />
                </span>
              )}
              {worker.t3.state === "found" && worker.t3.requestsLimited && (
                <span className="text-ink-2">More requests in T3</span>
              )}
            </div>
          ))
        )}
        {factory.sessionsLimited && (
          <p className="text-small text-ink-2">More sessions recorded.</p>
        )}
      </div>
      {factory.links.docs.length > 0 && (
        <nav
          aria-label="Ticket documents"
          className="flex flex-wrap gap-x-3 gap-y-1 text-small"
        >
          {factory.links.docs.map((doc) => (
            <a
              key={doc.url}
              className="max-w-full break-words text-run underline-offset-2 hover:underline"
              href={doc.url}
              target="_blank"
              rel="noopener"
            >
              {doc.label.replace(/^docs\//, "")}
            </a>
          ))}
        </nav>
      )}
    </div>
  )
}
