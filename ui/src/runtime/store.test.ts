import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { client } from "./client"
import { RuntimeStore } from "./store"
import type { Deployments, Show, Status } from "./types"
const status = (id: string): Status => ({
  schemaVersion: "1",
  generatedAt: "",
  tickets: [
    {
      id,
      ready: false,
      roles: { api: { state: "stopped", desired: "stopped" } },
    },
  ],
})
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})
it("polls status at five seconds and delays selected details", async () => {
  vi.useFakeTimers()
  const read = vi.spyOn(client, "status").mockResolvedValue(status("A"))
  const show = vi.spyOn(client, "show").mockResolvedValue({
    schemaVersion: "1",
    generatedAt: "",
    ticket: status("A").tickets[0],
  })
  vi.spyOn(client, "deployments").mockResolvedValue({})
  const store = new RuntimeStore(vi.fn()),
    stop = store.start()
  await vi.advanceTimersByTimeAsync(149)
  expect(show).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(show).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(4850)
  expect(read).toHaveBeenCalledTimes(2)
  stop()
  await vi.advanceTimersByTimeAsync(10000)
  expect(read).toHaveBeenCalledTimes(2)
})
it("rejects a late status response from the previous view", async () => {
  let resolve!: (value: Status) => void
  vi.spyOn(client, "status")
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    .mockResolvedValue(status("ARCHIVED"))
  const store = new RuntimeStore(vi.fn()),
    pending = store.refresh()
  store.setView("archived")
  await store.refresh()
  resolve(status("OLD"))
  await pending
  expect(store.snapshot.status?.tickets[0].id).toBe("ARCHIVED")
})
it("rejects late deployment results after selection changes", async () => {
  vi.spyOn(client, "status").mockResolvedValue({
    ...status("A"),
    tickets: [...status("A").tickets, ...status("B").tickets],
  })
  let resolve!: (value: Deployments) => void
  vi.spyOn(client, "deployments").mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      })
  )
  const store = new RuntimeStore(vi.fn())
  await store.refresh()
  const pending = store.loadDeployments("A")
  store.select("B")
  resolve({ ticket: "A" })
  await pending
  expect(store.snapshot.deployments.has("A")).toBe(false)
})
it("keeps busy state until completion and prevents duplicate requests", async () => {
  let resolve!: () => void
  const run = vi.fn(
    () =>
      new Promise<void>((done) => {
        resolve = done
      })
  )
  const store = new RuntimeStore(vi.fn()),
    pending = store.busy("A", "start", run)
  const duplicate = store.busy("A", "start", run)
  expect(run).toHaveBeenCalledTimes(1)
  expect(store.snapshot.busy.has("A:start")).toBe(true)
  resolve()
  await Promise.all([pending, duplicate])
  expect(store.snapshot.busy.size).toBe(0)
})
it("rejects late log results and polls tails at 1.5 seconds", async () => {
  vi.useFakeTimers()
  let resolve!: (value: Awaited<ReturnType<typeof client.logs>>) => void
  const logs = vi
    .spyOn(client, "logs")
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    .mockResolvedValue({
      schemaVersion: "1",
      ticket: "A",
      role: "frontend",
      content: "new",
      bytes: 3,
      returnedBytes: 3,
      truncated: false,
    })
  const store = new RuntimeStore(vi.fn())
  store.openLogs("A", "api")
  store.openLogs("A", "frontend")
  resolve({
    schemaVersion: "1",
    ticket: "A",
    role: "api",
    content: "old",
    bytes: 3,
    returnedBytes: 3,
    truncated: false,
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(store.snapshot.log?.content).toBe("new")
  await vi.advanceTimersByTimeAsync(1500)
  expect(logs).toHaveBeenCalledTimes(3)
  store.back()
  await vi.advanceTimersByTimeAsync(3000)
  expect(logs).toHaveBeenCalledTimes(3)
})
it("retains valid status while reporting an unavailable runtime", async () => {
  vi.spyOn(client, "status")
    .mockResolvedValueOnce(status("A"))
    .mockRejectedValue(new Error("offline"))
  const store = new RuntimeStore(vi.fn())
  await store.refresh()
  await store.refresh()
  expect(store.snapshot.status?.tickets[0].id).toBe("A")
  expect(store.snapshot.error).toBe("Runtime daemon unavailable: offline")
})
it("does not apply details from a previous selection", async () => {
  vi.useFakeTimers()
  vi.spyOn(client, "status").mockResolvedValue({
    ...status("A"),
    tickets: [...status("A").tickets, ...status("B").tickets],
  })
  let resolve!: (value: Show) => void
  vi.spyOn(client, "show")
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    .mockResolvedValue({
      schemaVersion: "1",
      generatedAt: "",
      ticket: status("B").tickets[0],
    })
  vi.spyOn(client, "deployments").mockResolvedValue({})
  const store = new RuntimeStore(vi.fn()),
    stop = store.start()
  await vi.advanceTimersByTimeAsync(150)
  store.select("B")
  await vi.advanceTimersByTimeAsync(150)
  resolve({
    schemaVersion: "1",
    generatedAt: "",
    ticket: status("A").tickets[0],
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(store.snapshot.details.has("A")).toBe(false)
  expect(store.snapshot.details.has("B")).toBe(true)
  stop()
})

it("clears an initial log error after a successful empty tail", async () => {
  vi.spyOn(client, "logs")
    .mockRejectedValueOnce(new Error("Fixture log failure"))
    .mockResolvedValue({
      schemaVersion: "1",
      ticket: "A",
      role: "api",
      content: "",
      bytes: 0,
      returnedBytes: 0,
      truncated: false,
    })
  const store = new RuntimeStore(vi.fn())
  store.openLogs("A", "api")
  await vi.advanceTimersByTimeAsync(0)
  expect(store.snapshot.logError).toBe("Fixture log failure")
  await vi.advanceTimersByTimeAsync(1500)
  expect(store.snapshot.log?.content).toBe("")
  expect(store.snapshot.logError).toBeNull()
  store.back()
})
