import { expect, it } from "vitest"
import {
  isActivity,
  isFactory,
  isPipeline,
  validateFactoryTicket,
} from "./factory-model"
import { visibleTickets } from "./model"
import type { Ticket } from "./types"
// The fixture is also the HTTP contract exercised by the browser checks.
// @ts-expect-error The fixture module runs directly in Node.
import { fixtureActivity, fixtureTicket } from "../../scripts/fixtures.mjs"

it("accepts each factory fixture and preserves old-daemon tickets", () => {
  for (const state of [
    "starting",
    "stopped",
    "dependency-unavailable",
    "retrying",
    "partial",
    "failed",
    "ready",
    "stopping",
    "orphaned",
    "conflict",
  ]) {
    const ticket: Ticket = fixtureTicket(state)
    expect(isFactory(ticket.factory)).toBe(true)
    expect(validateFactoryTicket(ticket)).toBe(ticket)
  }
  const old: Ticket = fixtureTicket("stale")
  expect(validateFactoryTicket(old)).toBe(old)
  expect(old.factory).toBeUndefined()
})
it("drops malformed factory data at the response boundary", () => {
  const ticket: Ticket = fixtureTicket("ready")
  const bad = structuredClone(ticket)
  // Simulate a damaged JSON response before TypeScript owns the value.
  Object.assign(bad.factory!, { workers: [{ t3: { state: "found" } }] })
  expect(validateFactoryTicket(bad).factory).toBeUndefined()
  expect(validateFactoryTicket(bad).roles).toEqual(ticket.roles)
  for (const change of [
    { station: "invented" },
    { tone: "invented" },
    { tone: { toString: null } },
    { links: { linear: "javascript:alert(1)", prs: [], docs: [] } },
  ]) {
    const value = { ...ticket.factory, ...change }
    expect(isFactory(value)).toBe(false)
  }
})
it("keeps needs-you order identical for rows and keyboard selection", () => {
  const tickets: Ticket[] = [
    fixtureTicket("failed"),
    fixtureTicket("retrying"),
    fixtureTicket("ready"),
    fixtureTicket("dependency-unavailable"),
  ]
  const ordered = visibleTickets(tickets)
  expect(
    ordered.slice(0, 2).every((ticket) => ticket.factory?.tone === "gate")
  ).toBe(true)
  expect(ordered[2].id).toBe("FIX-FAILED")
  expect(visibleTickets(tickets, "ready").map((ticket) => ticket.id)).toEqual([
    "FIX-READY",
  ])
})
it("drops only a damaged pipeline and checks activity at the response boundary", () => {
  const ticket: Ticket = fixtureTicket("partial")
  expect(isPipeline(ticket.factory!.pipeline)).toBe(true)
  const bad = structuredClone(ticket)
  Object.assign(bad.factory!.pipeline!, { pr: "invented" })
  const result = validateFactoryTicket(bad)
  expect(result.factory?.pipeline).toBeUndefined()
  expect(result.factory?.station).toBe(ticket.factory!.station)
  for (const state of ["partial", "ready", "stopped"]) {
    const activity = fixtureActivity(fixtureTicket(state))
    expect(isActivity(activity)).toBe(true)
    const damaged = structuredClone(activity)
    damaged.phases.build.counts.commands = -1
    expect(isActivity(damaged)).toBe(false)
  }
})
