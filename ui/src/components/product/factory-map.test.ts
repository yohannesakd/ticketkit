import { expect, it } from "vitest"
import { STAGES, factoryStage } from "./factory-map"

const pipeline = (step: number, pr: "none" | "open" | "merged" = "none") => ({
  step,
  parts: [],
  pr,
  history: [],
})
const stage = (...args: Parameters<typeof factoryStage>) =>
  STAGES[factoryStage(...args)]?.name ?? "none"

it("places each recorded station on its stage", () => {
  expect(stage({ station: "unknown", pipeline: pipeline(1) })).toBe("none")
  expect(stage({ station: "workspace", pipeline: pipeline(0) })).toBe(
    "Workspace"
  )
  expect(stage({ station: "current-state", pipeline: pipeline(0) })).toBe(
    "Current state"
  )
  expect(stage({ station: "product", pipeline: pipeline(1) })).toBe("Product")
  expect(stage({ station: "technical-plan", pipeline: pipeline(2) })).toBe(
    "Technical plan"
  )
  expect(stage({ station: "build", pipeline: pipeline(3) })).toBe(
    "Build and verify"
  )
  expect(stage({ station: "delivery", pipeline: pipeline(3, "open") })).toBe(
    "PR and CI"
  )
  expect(stage({ station: "delivery", pipeline: pipeline(3, "merged") })).toBe(
    "Merged"
  )
  expect(stage({ station: "close", pipeline: pipeline(3, "merged") })).toBe(
    "Closed"
  )
})

it("keeps delivery without a PR in the PR stage", () => {
  expect(stage({ station: "delivery", pipeline: pipeline(3) })).toBe(
    "PR and CI"
  )
})

it("uses the station alone for a runtime without a pipeline", () => {
  expect(stage({ station: "product" })).toBe("Product")
  expect(stage({ station: "build" })).toBe("Build and verify")
  expect(stage({ station: "delivery" })).toBe("PR and CI")
})
