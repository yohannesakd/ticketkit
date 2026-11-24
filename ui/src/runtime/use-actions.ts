import { useRef, useState } from "react"
import { toast } from "sonner"
import { client, errorText } from "./client"
import type { Modal } from "./dialogs"
import type { RuntimeStore } from "./store"
import { roleNames, undeployRoles } from "./model"
import type { RuntimeAction, Ticket } from "./types"
export const notify = (message: string, bad = false) => {
  if (bad) toast.error(message, { duration: 4000 })
  else toast.success(message, { duration: 4000 })
}

export function useRuntimeActions(
  store: RuntimeStore,
  ticket: Ticket | undefined,
  focusSearch: () => void
) {
  const [modal, setModal] = useState<Modal | null>(null)
  const modalVersion = useRef(0)
  const closeModal = () => {
    modalVersion.current++
    setModal(null)
    requestAnimationFrame(focusSearch)
  }
  async function submit(text: string, operation: () => Promise<unknown>) {
    setModal({ type: "loading", text })
    try {
      await operation()
    } finally {
      closeModal()
    }
  }
  async function loadModal(text: string, load: () => Promise<Modal>) {
    const version = ++modalVersion.current
    setModal({ type: "loading", text })
    try {
      const content = await load()
      if (version === modalVersion.current) setModal(content)
    } catch (error) {
      if (version === modalVersion.current) {
        notify(errorText(error), true)
        closeModal()
      }
    }
  }
  function openPrune() {
    void loadModal("Looking for stale records…", async () => ({
      type: "prune",
      candidates: (await client.prune()).candidates || [],
      submit: () =>
        submit("Pruning stale records…", () =>
          store.mutate(
            { action: "prune", confirmed: true },
            "Stale runtime records pruned"
          )
        ),
    }))
  }
  function startDatabases() {
    void submit("Starting databases…", () =>
      store.mutate(
        { action: "databases-start", confirmed: true },
        "Databases started"
      )
    )
  }
  function openStopDatabases() {
    setModal({
      type: "confirm",
      title: "Stop the shared databases?",
      body: "Every ticket API loses Postgres and Mongo until you start them again. The APIs recover after the start.",
      label: "Stop databases",
      submit: () =>
        submit("Stopping databases…", () =>
          store.mutate(
            { action: "databases-stop", confirmed: true },
            "Databases stopped"
          )
        ),
    })
  }
  function openDialog(action: RuntimeAction, current: Ticket) {
    const id = current.id
    if (action.id === "remove")
      setModal({
        type: "confirm",
        title: `Remove ${id} from aceticket?`,
        body: "Its worktree and logs stay on disk. An explicit start or adopt can bring it back.",
        label: "Remove record",
        submit: () =>
          submit(`Removing ${id}…`, () =>
            store.mutate(
              { action: "remove", ticket: id, confirmed: true },
              `${id} removed from aceticket`
            )
          ),
      })
    if (action.id === "undeploy") {
      const { removed, kept } = undeployRoles(
        store.snapshot.deployments.get(id)
      )
      setModal({
        type: "confirm",
        title: `Delete the deployed ${roleNames(removed)} for ${id}?`,
        body: kept.length
          ? `The ${roleNames(kept)} deploy stays.`
          : "Every deploy of this ticket is deleted.",
        label: `Delete ${roleNames(removed)}`,
        submit: () => submit("Starting…", () => store.deploy(id, "undeploy")),
      })
    }
    if (action.id === "adopt")
      void loadModal("Inspecting exact process groups…", async () => {
        const { ticket: shown } = await client.show(id)
        const processes = shown.unmanaged || []
        return {
          type: "adopt",
          ticket: shown.id,
          processes,
          frontendPort:
            shown.roles.api?.state === "ready"
              ? Number(shown.ports?.frontend || 3000)
              : null,
          submit: () =>
            submit(`Adopting the services for ${shown.id}…`, () =>
              store.mutate(
                {
                  action: "adopt",
                  ticket: shown.id,
                  confirmed: true,
                  expectedProcesses: processes,
                },
                `Adoption requested for ${shown.id}`
              )
            ),
        }
      })
    if (action.id === "close")
      void loadModal("Checking the workspace and its branches…", async () => {
        const preview = await client.closePreview(id)
        return {
          type: "close",
          preview,
          submit: (abandon) =>
            submit(
              `Closing ${preview.ticket}. This archives the records and removes the worktrees…`,
              async () => {
                try {
                  const result = await client.action({
                    action: "close-workspace",
                    ticket: preview.ticket,
                    confirmed: true,
                    abandonUnmerged: abandon,
                  })
                  notify(
                    `${preview.ticket} closed${result.close?.archivePath ? `. Archive: ${result.close.archivePath}` : ""}`
                  )
                } catch (error) {
                  notify(errorText(error), true)
                }
                await store.refresh()
              }
            ),
        }
      })
  }
  async function invoke(action?: RuntimeAction) {
    if (!action || action.disabled || !ticket) return
    const current = ticket
    if (action.modal) return openDialog(action, current)
    await store.busy(current.id, action.id, async () => {
      try {
        switch (action.kind) {
          case "mutation":
            if (action.id === "deploy") await store.deploy(current.id, "deploy")
            else if (action.body)
              await store.mutate(action.body, action.success || "")
            break
          case "url":
            window.open(action.url, "_blank", "noopener")
            break
          case "copy":
            await navigator.clipboard.writeText(action.url || "")
            notify("Frontend URL copied")
            break
          case "logs":
            if (action.role) store.openLogs(current.id, action.role)
            break
          case "check":
            if (action.role) await store.check(current.id, action.role)
            break
          case "local":
            if (action.link) {
              await client.open(current.id, action.link)
              notify(
                `${action.link === "docs" ? "Docs folder" : "Ticket notes"} opened`
              )
            }
            break
        }
      } catch (error) {
        notify(
          action.kind === "copy" && error instanceof Error
            ? error.message
            : errorText(error),
          true
        )
      }
    })
  }
  return {
    modal,
    closeModal,
    openPrune,
    startDatabases,
    openStopDatabases,
    invoke,
  }
}
