const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const path = require("node:path")
const os = require("node:os")
const { pathToFileURL } = require("node:url")
const childProcess = require("node:child_process")
const { syncBuiltinESMExports } = require("node:module")
const checkResize = require("./resize-check.cjs")
const { chromium } = require(
  process.env.PLAYWRIGHT_CORE ||
    "playwright-core"
)

;(async () => {
  const runtime =
    process.env.TICKETKIT_RUNTIME_ROOT ||
    path.resolve(__dirname, "../../runtime")
  const out = process.env.REAL_SERVER_OUTPUT || "/tmp/ticketkit-real-server"
  await fs.mkdir(out, { recursive: true })
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ticketkit-browser-"))
  const browser = await chromium.launch()
  let ui
  const originals = new Map()
  let externalCalls = 0
  for (const name of [
    "exec",
    "execFile",
    "spawn",
    "fork",
    "execSync",
    "execFileSync",
    "spawnSync",
  ]) {
    originals.set(name, childProcess[name])
    childProcess[name] = () => {
      externalCalls++
      throw new Error("The fake manager must not launch processes.")
    }
  }
  syncBuiltinESMExports()
  try {
    const { fixtureTicket } = await import("./fixtures.mjs")
    const { startUiServer } = await import(
      pathToFileURL(path.join(runtime, "src/ui-server.mjs"))
    )
    const { loadConfig } = await import(
      pathToFileURL(path.join(runtime, "src/config.mjs"))
    )
    const { factoryMapSource } = await import(
      pathToFileURL(path.join(runtime, "src/guidance.mjs"))
    )
    const tickets = [
      fixtureTicket("stopped"),
      fixtureTicket("ready", 1),
      fixtureTicket("failed", 2),
    ]
    for (const ticket of tickets) {
      const folder = path.join(root, ticket.id)
      await fs.mkdir(folder, { recursive: true })
      await fs.writeFile(
        path.join(folder, ".ticket-workspace.json"),
        JSON.stringify({ ticket: ticket.id, title: ticket.title, repos: [] })
      )
    }
    const calls = { show: [], start: [], logs: [], bodies: [] }
    const manager = {
      observation: { at: Date.now() },
      async status() {
        return {
          generatedAt: new Date().toISOString(),
          tickets,
          dependencies: { ok: true },
        }
      },
      async show(id) {
        calls.show.push(id)
        return { ticket: tickets.find((ticket) => ticket.id === id) }
      },
      async startTicket(id) {
        calls.start.push(id)
        return tickets.find((ticket) => ticket.id === id)
      },
      async logs(id, role, bytes) {
        calls.logs.push({ id, role, bytes })
        return {
          ticket: id,
          role,
          content: `real server tail ${calls.logs.length}`,
          bytes: 100,
          truncated: false,
        }
      },
    }
    ui = await startUiServer({
      manager,
      stateDir: path.join(root, "state"),
      workspace: {
        root,
        archiveDir: "archive",
        configFile: path.join(root, "ticketkit.json"),
        factoryMap: factoryMapSource(
          loadConfig({
            configPath: path.join(
              runtime,
              "../test/fixtures/configs/single-repo/ticketkit.json"
            ),
          }).config
        ),
      },
      preferredPort: 0,
      openPath: async () => {
        throw new Error("No opener is permitted.")
      },
    })
    const context = await browser.newContext({
      viewport: { width: 720, height: 460 },
      colorScheme: "light",
    })
    const page = await context.newPage()
    const errors = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text())
    })
    page.on("request", (request) => {
      if (request.method() === "POST") calls.bodies.push(request.postDataJSON())
    })
    await page.addInitScript(() => {
      window.__violations = []
      window.__pin = true
      document.addEventListener("securitypolicyviolation", (event) =>
        window.__violations.push({
          directive: event.violatedDirective,
          blocked: event.blockedURI,
        })
      )
      window.ticketkitDesktop = {
        getAlwaysOnTop: async () => window.__pin,
        setAlwaysOnTop: async (value) => (window.__pin = value),
      }
    })
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === ui.url
        ? route.continue()
        : route.abort()
    )
    await page.goto(`${ui.url}/?desktop=1`)
    await page.waitForSelector("[data-ticket]")
    assert.equal(await page.locator("[data-ticket]").count(), 3)
    const resizing = []
    for (const width of [720, 460]) {
      await page.setViewportSize({ width, height: 460 })
      await page.waitForFunction(
        (narrow) =>
          document
            .querySelector('[role="separator"]')
            .getAttribute("aria-orientation") ===
          (narrow ? "horizontal" : "vertical"),
        width < 620
      )
      resizing.push(await checkResize(page, width))
    }
    await Promise.all([
      page.waitForResponse(
        (response) => response.url() === `${ui.url}/api/show?ticket=FIX-STOPPED`
      ),
      page.locator('[data-ticket="FIX-STOPPED"]').click(),
    ])
    await page.waitForFunction(() =>
      document.querySelector('#pane [data-act="start"]')
    )
    assert(
      calls.show.includes("FIX-STOPPED"),
      "Selection loads details through the real server"
    )
    await page
      .getByRole("region", { name: "Factory", exact: true })
      .getByText("Review the recorded evidence", { exact: true })
      .waitFor()
    const apiStatus = await (await fetch(`${ui.url}/api/status`)).json()
    assert.equal(
      apiStatus.tickets.find((ticket) => ticket.id === "FIX-STOPPED").factory
        .station,
      "current-state"
    )
    const apiShow = await (
      await fetch(`${ui.url}/api/show?ticket=FIX-STOPPED`)
    ).json()
    assert.equal(
      apiShow.ticket.factory.fields.next,
      "Review the recorded evidence"
    )
    const [started] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url() === `${ui.url}/api/action` &&
          response.request().method() === "POST"
      ),
      page.locator('#pane [data-act="start"]').click(),
    ])
    assert.equal(started.status(), 200)
    assert.deepEqual(calls.start, ["FIX-STOPPED"])
    assert.deepEqual(calls.bodies, [
      { action: "start", ticket: "FIX-STOPPED", confirmed: true },
    ])
    await page.locator('#pane [data-act="logs-api"]').click()
    await page.getByText("real server tail 1", { exact: true }).waitFor()
    await page.getByText("real server tail 2", { exact: true }).waitFor()
    const follow = page.getByRole("button", { name: "Follow new lines" })
    await follow.click()
    await page.evaluate(() => {
      window.__logBeforeResize = document.querySelector(
        '[data-slot="log-view"]'
      )
    })
    for (const width of [720, 460]) {
      await page.setViewportSize({ width, height: 460 })
      await page.waitForFunction(
        (narrow) =>
          document
            .querySelector('[role="separator"]')
            .getAttribute("aria-orientation") ===
          (narrow ? "horizontal" : "vertical"),
        width < 620
      )
      assert.equal(
        await follow.getAttribute("aria-pressed"),
        "false",
        "Breakpoint changes preserve paused log following"
      )
      assert(
        await follow.evaluate((element) => element === document.activeElement),
        "Breakpoint changes preserve log focus"
      )
      assert(
        await page.evaluate(
          () =>
            document.querySelector('[data-slot="log-view"]') ===
            window.__logBeforeResize
        )
      )
    }
    assert(
      calls.logs.every((call) => call.bytes === 16384 && call.role === "api")
    )
    await page.screenshot({
      path: path.join(out, "log-tail.png"),
      animations: "disabled",
    })
    await page.locator("[data-back]").click()
    await page.getByRole("button", { name: "Pin window", exact: true }).click()
    assert.equal(await page.evaluate(() => window.__pin), false)
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme })
      await page.waitForFunction(
        (dark) => document.documentElement.classList.contains("dark") === dark,
        theme === "dark"
      )
      for (const width of [460, 720]) {
        await page.setViewportSize({ width, height: 460 })
        await page.waitForFunction(
          (narrow) =>
            document
              .querySelector('[role="separator"]')
              .getAttribute("aria-orientation") ===
            (narrow ? "horizontal" : "vertical"),
          width < 620
        )
        await page.locator("#pane").evaluate((element) => {
          element.scrollTop = 0
        })
        await page.screenshot({
          path: path.join(out, `${theme}-${width}.png`),
          animations: "disabled",
        })
        await page.locator('[aria-label="Factory"]').evaluate((element) => {
          const pane = document.querySelector("#pane")
          pane.scrollTop +=
            element.getBoundingClientRect().top -
            pane.getBoundingClientRect().top
        })
        await page.screenshot({
          path: path.join(out, `${theme}-${width}-factory.png`),
          animations: "disabled",
        })
      }
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(await page.evaluate(() => window.__violations), [])
    assert.equal(await page.locator("style, script:not([src])").count(), 0)
    assert.equal(externalCalls, 0)
    await fs.writeFile(
      path.join(out, "report.json"),
      JSON.stringify(
        {
          result: "PASS",
          calls,
          resizing,
          errors,
          violations: [],
          externalCalls,
        },
        null,
        2
      )
    )
    console.log(
      "✓ Real startUiServer: assets, factory status/show, details, start body, log tail, pin, resizing, themes, CSP; external process calls: 0"
    )
    await context.close()
  } finally {
    if (ui) await ui.close()
    for (const [name, original] of originals) childProcess[name] = original
    syncBuiltinESMExports()
    await browser.close()
    await fs.rm(root, { recursive: true, force: true })
  }
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
