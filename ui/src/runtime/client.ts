import type { FactoryMapConfig } from "@/components/product/factory-map"
import { isActivity, validateFactoryTicket } from "./factory-model"
import type {
  ActionResult,
  AppCheck,
  ClosePreview,
  Deployments,
  ErrorPayload,
  Log,
  MutationBody,
  Prune,
  Show,
  Status,
} from "./types"

export class RequestError extends Error {
  payload?: ErrorPayload
  constructor(message: string, payload?: ErrorPayload) {
    super(message)
    this.payload = payload
  }
}
export async function requestJson<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined
  )
  let value = null
  try {
    value = await response.json()
  } catch {
    /* An empty error response uses its HTTP status. */
  }
  if (!response.ok)
    throw new RequestError(
      value?.error?.message || `Request failed (${response.status})`,
      value
    )
  return value as T
}
export function errorText(error: unknown) {
  const code = error instanceof RequestError ? error.payload?.error.code : null
  return `${code ? `${code}: ` : ""}${error instanceof Error ? error.message : String(error)}`
}
const query = (ticket: string, role?: string) =>
  `ticket=${encodeURIComponent(ticket)}${role ? `&role=${encodeURIComponent(role)}` : ""}`
export const client = {
  status: async (archived: boolean) => {
    const value = await requestJson<Status>(
      archived ? "/api/archived" : "/api/status"
    )
    return { ...value, tickets: value.tickets.map(validateFactoryTicket) }
  },
  show: async (ticket: string) => {
    const value = await requestJson<Show>(`/api/show?${query(ticket)}`)
    return { ...value, ticket: validateFactoryTicket(value.ticket) }
  },
  activity: async (ticket: string) => {
    const value = await requestJson<unknown>(`/api/activity?${query(ticket)}`)
    if (!isActivity(value))
      throw new RequestError("The runtime sent activity in an unknown format")
    return value
  },
  deployments: (ticket: string, live = false) =>
    requestJson<Deployments>(
      `/api/deployments?${query(ticket)}${live ? "&live=1" : ""}`
    ),
  logs: (ticket: string, role: string) =>
    requestJson<Log>(`/api/logs?${query(ticket, role)}&bytes=16384`),
  check: (ticket: string, role: string) =>
    requestJson<AppCheck>(`/api/check?${query(ticket, role)}`),
  closePreview: (ticket: string) =>
    requestJson<ClosePreview>(`/api/close-preview?${query(ticket)}`),
  prune: () => requestJson<Prune>("/api/prune"),
  // The runtime validates factory-map.json before it sends the map.
  factoryMap: async () =>
    (await requestJson<{ map: FactoryMapConfig }>("/api/factory-map")).map,
  action: async (body: MutationBody) => {
    const value = await requestJson<ActionResult>("/api/action", body)
    return value.ticket
      ? { ...value, ticket: validateFactoryTicket(value.ticket) }
      : value
  },
  open: (ticket: string, link: "ticket" | "docs") =>
    requestJson<{ opened: boolean }>("/api/open", { ticket, link }),
}
