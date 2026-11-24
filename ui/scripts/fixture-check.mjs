import assert from "node:assert/strict"
import childProcess from "node:child_process"
import { syncBuiltinESMExports } from "node:module"
import { readFile } from "node:fs/promises"

let externalCalls = 0
for (const name of [
  "exec",
  "execFile",
  "spawn",
  "fork",
  "execSync",
  "execFileSync",
  "spawnSync",
])
  childProcess[name] = () => {
    externalCalls++
    throw new Error("External execution is forbidden in the fixture.")
  }
syncBuiltinESMExports()
const source = await readFile(
  new URL("./fixture-daemon.mjs", import.meta.url),
  "utf8"
)
assert(
  !/child_process|import\([^)]|fetch\(|startUiServer|ticketkit\/bin/.test(
    source
  )
)
const { startFixture } = await import("./fixture-daemon.mjs")
const fixture = await startFixture({ delay: 1 })
async function post(
  body,
  headers = { "Content-Type": "application/json" },
  route = "/api/action"
) {
  const response = await fetch(`${fixture.url}${route}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
  return { status: response.status, value: await response.json() }
}
try {
  const refusedType = await post(
    { action: "stop" },
    { "Content-Type": "text/plain" }
  )
  assert.equal(refusedType.status, 400)
  assert.equal(refusedType.value.error.code, "request-content-type-required")
  const refusedOrigin = await post(
    { action: "stop" },
    { "Content-Type": "application/json", Origin: "http://127.0.0.1:1" }
  )
  assert.equal(refusedOrigin.status, 400)
  assert.equal(refusedOrigin.value.error.code, "request-origin-refused")
  assert.equal((await post("[]")).value.error.code, "invalid-request")
  assert.equal(
    (await post({ action: "stop", ticket: "FIX-READY" })).value.error.code,
    "confirmation-required"
  )
  assert.equal(
    (await post({ action: "adopt", ticket: "FIX-UNMANAGED", confirmed: true }))
      .value.error.code,
    "confirmation-required"
  )
  assert.equal(
    (
      await post({
        action: "adopt",
        ticket: "FIX-UNMANAGED",
        confirmed: true,
        expectedProcesses: [],
      })
    ).status,
    409
  )
  assert.equal(
    (await post({ action: "stop", ticket: "missing", confirmed: true })).status,
    404
  )
  assert.equal(
    (
      await post({
        action: "stop",
        ticket: "FIX-READY",
        role: "bogus",
        confirmed: true,
      })
    ).value.error.code,
    "invalid-role"
  )
  assert.equal(
    (await post({ ticket: "FIX-READY", link: "shell" }, undefined, "/api/open"))
      .value.error.code,
    "invalid-link"
  )
  const valid = { ticket: "FIX-READY", confirmed: true }
  for (const action of [
    "start",
    "stop",
    "restart",
    "sync-staging",
    "archive",
    "restore",
  ])
    assert.equal((await post({ action, ...valid })).status, 200)
  const processes = fixture.tickets.find(
    (ticket) => ticket.id === "FIX-UNMANAGED"
  ).unmanaged
  assert.equal(
    (
      await post({
        action: "adopt",
        ticket: "FIX-UNMANAGED",
        confirmed: true,
        expectedProcesses: processes,
      })
    ).status,
    200
  )
  assert.equal((await post({ action: "prune", confirmed: true })).status, 200)
  assert.equal((await post({ action: "deploy", ...valid })).status, 200)
  assert.equal(
    (await post({ action: "deploy", ...valid })).value.error.code,
    "deploy-in-progress"
  )
  assert.equal(
    (
      await post({
        action: "undeploy",
        ticket: "FIX-DEPLOYED",
        confirmed: true,
      })
    ).status,
    200
  )
  assert.equal(
    (await post({ action: "remove", ticket: "FIX-STOPPED", confirmed: true }))
      .status,
    200
  )
  assert.equal(
    (
      await post({
        action: "close-workspace",
        ticket: "FIX-PARTIAL",
        confirmed: true,
        abandonUnmerged: false,
      })
    ).status,
    200
  )
  assert.equal(
    (await post({ ticket: "FIX-READY", link: "docs" }, undefined, "/api/open"))
      .status,
    200
  )
  const log = await (
    await fetch(
      `${fixture.url}/api/logs?ticket=FIX-READY&role=api&bytes=999999`
    )
  ).json()
  assert(log.returnedBytes <= 16384)
  assert.equal(externalCalls, 0)
  console.log(
    "✓ Fixture guards: content type, origin, JSON object, confirmation, process snapshot, role, ticket, link, deploy conflict, log limit"
  )
  console.log("✓ All mutation routes exercised; external process calls: 0")
} finally {
  await fixture.close()
}
