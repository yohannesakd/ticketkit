import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { FactList } from "@/components/product/fact-list"
import { Banner } from "@/components/product/banner"
import { branchStatusText } from "./model"
import type { ClosePreview, PruneCandidate, Unmanaged } from "./types"

export type Modal =
  | { type: "loading"; text: string }
  | {
      type: "confirm"
      title: string
      body: string
      label: string
      submit: () => Promise<unknown>
    }
  | {
      type: "adopt"
      ticket: string
      processes: Unmanaged[]
      frontendPort: number | null
      submit: () => Promise<unknown>
    }
  | {
      type: "prune"
      candidates: PruneCandidate[]
      submit: () => Promise<unknown>
    }
  | {
      type: "close"
      preview: ClosePreview
      submit: (abandon: boolean) => Promise<unknown>
    }

export function RuntimeDialog({
  modal,
  close,
}: {
  modal: Modal | null
  close: () => void
}) {
  return (
    <Dialog
      disablePointerDismissal
      open={Boolean(modal)}
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      {modal && (
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl"
          showCloseButton={false}
          finalFocus={false}
        >
          <DialogBody key={modal.type} modal={modal} close={close} />
        </DialogContent>
      )}
    </Dialog>
  )
}
function DialogBody({ modal, close }: { modal: Modal; close: () => void }) {
  const [review, setReview] = useState(false)
  const [abandon, setAbandon] = useState(false)
  const focus = useRef<HTMLDivElement>(null)
  useEffect(() => {
    focus.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus()
  }, [modal.type])
  if (modal.type === "loading")
    return (
      <>
        <DialogTitle>{modal.text}</DialogTitle>
        <DialogDescription>Wait for the operation to finish.</DialogDescription>
      </>
    )
  const preview = modal.type === "close" ? modal.preview : null
  const rows =
    modal.type === "adopt"
      ? modal.processes.length
      : modal.type === "prune"
        ? modal.candidates.length
        : 1
  const blocked = Boolean(preview?.blockers.length)
  const submit = !blocked && rows > 0
  const title =
    modal.type === "confirm"
      ? modal.title
      : modal.type === "adopt"
        ? `Adopt external services for ${modal.ticket}?`
        : modal.type === "prune"
          ? "Prune stale records"
          : `Close ${preview?.ticket}?`
  const body =
    modal.type === "confirm"
      ? modal.body
      : modal.type === "adopt"
        ? "aceticket stops these exact process groups and starts the ticket through its own launchers."
        : modal.type === "prune"
          ? "Only inactive records with missing worktrees are removed. Files and logs stay untouched."
          : `This archives ticket.md, docs/, and the ticket history to ${preview?.archiveDir}. Then it removes the worktrees and the ticket folder. The branches stay in the source repositories.`
  const label =
    modal.type === "confirm"
      ? modal.label
      : modal.type === "adopt"
        ? "Adopt groups"
        : modal.type === "prune"
          ? "Prune records"
          : "Close workspace"
  return (
    <div ref={focus} className="grid gap-4" id="modal-body">
      <div className="grid gap-1">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{body}</DialogDescription>
      </div>
      {modal.type === "adopt" && (
        <div className="grid gap-2">
          {modal.processes.map((item, index) => (
            <div key={index} className="rounded-md bg-sunken p-3 text-small">
              <p>
                <b>{item.role}</b> · PID {item.pid} · PGID{" "}
                {item.groupId || "Unavailable"} · port{" "}
                {item.port || "Unavailable"}
                {item.role === "frontend" &&
                modal.frontendPort &&
                Number(item.port) !== modal.frontendPort
                  ? ` → :${modal.frontendPort}`
                  : ""}
              </p>
              <p className="font-mono break-all text-ink-2">
                {item.cwd || "CWD unavailable"}
              </p>
            </div>
          ))}
          {!rows && (
            <p>No external services were found. Refresh and review again.</p>
          )}
        </div>
      )}
      {modal.type === "prune" && (
        <div className="grid gap-2">
          {modal.candidates.map((item) => (
            <div key={item.id} className="rounded-md bg-sunken p-3 text-small">
              <b className="font-mono">{item.id}</b>
              <p className="font-mono break-all text-ink-2">
                {item.root || "worktree root unavailable"}
                {item.ports ? ` · ports ${JSON.stringify(item.ports)}` : ""}
              </p>
            </div>
          ))}
          {!rows && <p>No stale runtime records found.</p>}
        </div>
      )}
      {preview && (
        <>
          <FactList
            facts={preview.branches.map((branch) => ({
              label: branch.role === "api" ? "Backend" : "Frontend",
              value: (
                <>
                  <span className="font-mono">{branch.branch}</span> ·{" "}
                  {branch.pr?.url ? (
                    <a
                      className="text-run underline"
                      href={branch.pr.url}
                      target="_blank"
                      rel="noopener"
                    >
                      {branchStatusText(branch)}
                    </a>
                  ) : (
                    branchStatusText(branch)
                  )}
                </>
              ),
            }))}
          />
          {preview.blockers.map((blocker) => (
            <Banner key={blocker} tone="stop" title="Blocked">
              <span className="font-mono">{blocker}</span>
            </Banner>
          ))}
          {preview.servicesToStop && (
            <Banner tone="gate" title="The ticket services stop first.">
              The remaining checks run after they stop.
            </Banner>
          )}
          {preview.plan.length > 0 && (
            <ul className="list-disc pl-4 text-ink-2">
              {preview.plan.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </>
      )}
      {submit && modal.type !== "confirm" && (
        <div className="grid gap-2">
          {preview?.needsAbandon && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                data-review
                data-abandon
                data-autofocus
                checked={abandon}
                onChange={(event) => setAbandon(event.target.checked)}
                className="mt-1 accent-ink"
              />
              Abandon the unmerged work. The branches are not deleted.
            </label>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              data-review
              data-autofocus={preview?.needsAbandon ? undefined : ""}
              checked={review}
              onChange={(event) => setReview(event.target.checked)}
              className="mt-1 accent-ink"
            />
            {modal.type === "adopt"
              ? "I reviewed the PIDs, groups, ports, and paths."
              : modal.type === "prune"
                ? "I reviewed the stale records."
                : "I reviewed what will be archived and deleted."}
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {submit && (
          <Button
            variant="outline"
            className="text-stop"
            data-submit={modal.type !== "confirm" ? "" : undefined}
            data-confirm={modal.type === "confirm" ? "" : undefined}
            data-autofocus={modal.type === "confirm" ? "" : undefined}
            disabled={
              modal.type !== "confirm" &&
              (!review || Boolean(preview?.needsAbandon && !abandon))
            }
            onClick={() => {
              void (modal.type === "close"
                ? modal.submit(abandon)
                : modal.submit())
            }}
          >
            {label}
          </Button>
        )}
        <Button
          variant="ghost"
          data-cancel
          data-autofocus={!submit ? "" : undefined}
          onClick={close}
        >
          {submit ? "Cancel" : "Close"}
          <kbd>esc</kbd>
        </Button>
      </div>
    </div>
  )
}
