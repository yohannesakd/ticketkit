import { FactoryDetails, FactorySummary } from "./factory-pane"
import { useId, useState } from "react"
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FolderOpenIcon,
  NotebookTextIcon,
  PlayIcon,
  RotateCwIcon,
  SquareIcon,
  TicketIcon,
  UploadIcon,
  type LucideIcon,
} from "lucide-react"
import { ServiceLine } from "@/components/product/service-line"
import { RowAction } from "@/components/product/row-action"
import { Banner } from "@/components/product/banner"
import { FactList } from "@/components/product/fact-list"
import { Fold } from "@/components/product/fold"
import { StateMark, TONES } from "@/components/product/state-mark"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import type { Tone } from "@/lib/model"
import { cn } from "@/lib/utils"
import { factoryWord } from "./factory-model"
import { tone } from "./ticket-list"
import {
  ROLES,
  ROLE_LABELS,
  type Ticket,
  type AppCheck,
  type Deployments,
  type RuntimeAction,
} from "./types"
import {
  deployStatusText,
  deployTone,
  roleStateLabel,
  roleTone,
  timeAgo,
} from "./model"

const LINKS = ["linear", "notes", "docs"]

function TonePill({ tone, word }: { tone: Tone; word: string }) {
  return (
    <span className={cn("rounded-sm px-1.5 py-0.5", TONES[tone].soft)}>
      <StateMark tone={tone} word={word} />
    </span>
  )
}

export function TicketPane({
  ticket,
  checks,
  deployments,
  actions,
  busy,
  invoke,
  openCommands,
}: {
  ticket: Ticket
  checks: Map<string, AppCheck>
  deployments?: Deployments
  actions: RuntimeAction[]
  busy: Set<string>
  invoke: (action: RuntimeAction) => Promise<unknown>
  openCommands: () => void
}) {
  const main = actions.find((action) => !action.disabled)
  const [details, setDetails] = useState(false)
  const detailsId = useId()
  const processes = ROLES.flatMap((role) => {
    const process = ticket.roles[role]?.process
    return process?.pid && !ticket.archived
      ? [
          {
            label: ROLE_LABELS[role],
            mono: true,
            value: `PID ${process.pid}${process.startedAt ? `, up ${timeAgo(process.startedAt).replace(" ago", "")}` : ""}`,
          },
        ]
      : []
  })
  const deployed =
    deployments &&
    (deployments.error ||
      deployments.job?.running ||
      deployments.job?.error ||
      ROLES.some((role) => deployments.roles?.[role]))
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-small text-ink-2">{ticket.id}</span>
          {ticket.archived ? (
            <TonePill tone="idle" word="Archived" />
          ) : (
            ticket.factory && (
              <TonePill
                tone={ticket.factory.tone}
                word={factoryWord[ticket.factory.tone]}
              />
            )
          )}
        </div>
        <h2 className="mt-1 text-title">{ticket.title || ticket.id}</h2>
        <div
          className="mt-3 flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Actions"
        >
          {main && (
            <RuntimeActionButton
              key={main.id}
              action={main}
              main
              busy={busy.has(`${ticket.id}:${main.id}`)}
              invoke={invoke}
            />
          )}
          <Button data-open-actions variant="ghost" onClick={openCommands}>
            All actions<Kbd>⌘K</Kbd>
          </Button>
          <span className="flex">
            {actions
              .filter((action) => LINKS.includes(action.id) && action !== main)
              .map((action) => (
                <RuntimeRowAction
                  key={action.id}
                  action={action}
                  busy={busy.has(`${ticket.id}:${action.id}`)}
                  invoke={invoke}
                />
              ))}
          </span>
        </div>
      </header>
      <RoleFacts
        ticket={ticket}
        checks={checks}
        actions={actions.filter((action) => action !== main)}
        busy={busy}
        invoke={invoke}
      />
      {ticket.factory && (
        <FactorySummary
          key={ticket.id}
          ticket={ticket}
          factory={ticket.factory}
          deployments={deployments}
          actions={actions}
          busy={busy}
          invoke={invoke}
        />
      )}
      {!ticket.archived && deployments && deployed && (
        <CloudSection
          value={deployments}
          action={actions.find(
            (action) => action.id === "deploy" && action !== main
          )}
          busy={busy.has(`${ticket.id}:deploy`)}
          invoke={invoke}
        />
      )}
      {(ticket.factory || processes.length > 0) && (
        <div>
          <button
            type="button"
            aria-expanded={details}
            aria-controls={detailsId}
            onClick={() => setDetails(!details)}
            className="group/fold -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-small font-medium text-ink-2 transition-colors duration-[160ms] ease-[ease] outline-none hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9"
          >
            Details
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "size-4 transition-[rotate] duration-[260ms] ease-out motion-reduce:transition-none",
                details && "rotate-180"
              )}
            />
          </button>
          <Fold open={details} duration={320} id={detailsId}>
            <div className="grid gap-3 pt-2">
              {processes.length > 0 && <FactList facts={processes} />}
              {ticket.factory && <FactoryDetails factory={ticket.factory} />}
            </div>
          </Fold>
        </div>
      )}
    </div>
  )
}
function RuntimeActionButton({
  action,
  main,
  busy,
  invoke,
}: {
  action: RuntimeAction
  main?: boolean
  busy: boolean
  invoke: (action: RuntimeAction) => Promise<unknown>
}) {
  return (
    <Button
      data-act={action.id}
      variant={main ? "default" : "outline"}
      disabled={action.disabled}
      loading={busy}
      title={action.hint}
      className={cn("justify-start", action.danger && "text-stop")}
      onClick={() => {
        void invoke(action)
      }}
    >
      <span className="truncate">{action.label}</span>
      {main && <Kbd className="ml-2">⏎</Kbd>}
    </Button>
  )
}
function RoleFacts({
  ticket,
  checks,
  actions,
  busy,
  invoke,
}: {
  ticket: Ticket
  checks: Map<string, AppCheck>
  actions: RuntimeAction[]
  busy: Set<string>
  invoke: (action: RuntimeAction) => Promise<unknown>
}) {
  return (
    <section className="grid gap-2" aria-label="Local services">
      {ROLES.map((role) => {
        const value = ticket.roles[role],
          port = ticket.ports?.[role],
          check = checks.get(`${ticket.id}:${role}`),
          failure =
            value?.lastFailure && ["bad", "warn"].includes(roleTone(value))
              ? value.lastFailure
              : null
        const roleActions = actions.filter((action) =>
          ["open", "logs", "start", "restart", "stop"].some(
            (verb) => action.id === `${verb}-${role}`
          )
        )
        return (
          <ServiceLine
            key={role}
            service={{
              name: ROLE_LABELS[role],
              port: port ?? undefined,
              tone: ticket.archived ? "idle" : tone(roleTone(value)),
              word: ticket.archived
                ? "Archived"
                : value
                  ? roleStateLabel(value)
                  : "Not configured",
            }}
            actions={roleActions.map((action) => (
              <RuntimeRowAction
                key={action.id}
                action={action}
                busy={busy.has(`${ticket.id}:${action.id}`)}
                invoke={invoke}
              />
            ))}
          >
            {!ticket.archived &&
              value &&
              Boolean(failure || value.retry?.count || check) && (
                <>
                  {failure && (
                    <span className="w-full font-mono break-words text-stop">
                      {failure.message || failure.kind || "Failed"}
                    </span>
                  )}
                  {Boolean(value.retry?.count) && (
                    <span className="text-gate">
                      retries {value.retry?.count}/
                      {value.retry?.max ?? "Unavailable"}
                    </span>
                  )}
                  {check && (
                    <span className={check.ok ? "text-ready" : "text-stop"}>
                      {check.status
                        ? `HTTP ${check.status}`
                        : check.detail || "check failed"}
                    </span>
                  )}
                </>
              )}
          </ServiceLine>
        )
      })}
    </section>
  )
}
function RuntimeRowAction({
  action,
  busy,
  invoke,
}: {
  action: RuntimeAction
  busy: boolean
  invoke: (action: RuntimeAction) => Promise<unknown>
}) {
  const icons: Record<string, LucideIcon> = {
    open: ExternalLinkIcon,
    logs: FileTextIcon,
    start: PlayIcon,
    restart: RotateCwIcon,
    stop: SquareIcon,
    deploy: UploadIcon,
    linear: TicketIcon,
    notes: NotebookTextIcon,
    docs: FolderOpenIcon,
  }
  const icon = icons[action.id.split("-")[0]]
  return (
    <RowAction
      data-act={action.id}
      icon={icon}
      label={action.label}
      title={action.hint}
      disabled={action.disabled}
      loading={busy}
      className={action.danger ? "text-stop hover:text-stop" : undefined}
      onClick={() => {
        void invoke(action)
      }}
    />
  )
}
function CloudSection({
  value,
  action,
  busy,
  invoke,
}: {
  value: Deployments
  action?: RuntimeAction
  busy: boolean
  invoke: (action: RuntimeAction) => Promise<unknown>
}) {
  return (
    <section className="grid gap-2" aria-label={value.label || "Deploys"}>
      <div className="flex items-center justify-between">
        <h3 className="text-small font-medium text-ink-2">
          {value.label || "Deploys"}
        </h3>
        {action && (
          <RuntimeRowAction action={action} busy={busy} invoke={invoke} />
        )}
      </div>
      {value.error ? (
        <p className="text-stop">{value.error}</p>
      ) : (
        <>
          <FactList
            facts={ROLES.filter(
              (role) => value.configured?.[role] || value.roles?.[role]
            ).map((role) => {
              const entry = value.roles?.[role]
              return {
                label: `Cloud ${role === "frontend" ? "FE" : "API"}`,
                value: !entry ? (
                  <span className="text-ink-2">Not deployed</span>
                ) : (
                  <span className="text-small">
                    <StateMark
                      tone={tone(deployTone(entry))}
                      word={entry.status}
                    />{" "}
                    <span>{deployStatusText(entry)}</span>
                    {entry.status !== "removed" && entry.url && (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          className="text-run underline"
                          href={entry.url}
                          target="_blank"
                          rel="noopener"
                        >
                          open
                        </a>
                      </>
                    )}
                    {entry.runUrl && (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          className="text-run underline"
                          href={entry.runUrl}
                          target="_blank"
                          rel="noopener"
                        >
                          run
                        </a>
                      </>
                    )}
                  </span>
                ),
              }
            })}
          />
          {value.job?.running ? (
            <p className="text-small text-gate">
              {value.job.command === "deploy"
                ? "Deploy running"
                : "Deleting frontend"}{" "}
              · started {timeAgo(value.job.startedAt)}
            </p>
          ) : value.job?.error ? (
            <Banner tone="stop" title={value.job.error.code || "Deploy failed"}>
              {value.job.error.message}
              {value.job.error.runUrl && (
                <a
                  className="ml-2 text-run underline"
                  href={value.job.error.runUrl}
                  target="_blank"
                  rel="noopener"
                >
                  Run ↗
                </a>
              )}
            </Banner>
          ) : null}
        </>
      )}
    </section>
  )
}
