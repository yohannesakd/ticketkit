// Run on the Mac. Each comparison uses separate loopback fixture instances.
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const path = require("node:path")
const os = require("node:os")
const { execFileSync } = require("node:child_process")
const checkResize = require("./resize-check.cjs")
const { chromium } = require(
  process.env.PLAYWRIGHT_CORE ||
    "playwright-core"
)
const root = path.resolve(__dirname, "..")
const out = process.env.PARITY_OUTPUT || "/tmp/aceticket-parity"
let controlRoot =
  process.env.TICKETKIT_CONTROL_ROOT ||
  path.resolve(__dirname, "../../runtime/ui")
const rows = []
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Intended label changes since the control. The deploy label comes from the deploy module,
// and the copy action names the service by its label.
const INTENDED_LABELS = new Map([
  ["Deploy to Preview", "Deploy to Cloud Run"],
  ["Copy Frontend URL", "Copy frontend URL"],
])
const asControl = (value) =>
  typeof value === "string"
    ? (INTENDED_LABELS.get(value) ?? value)
    : Array.isArray(value)
      ? value.map(asControl)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, asControl(item)])
          )
        : value

;(async () => {
  await fs.mkdir(out, { recursive: true })
  let exportedControl
  if (!process.env.TICKETKIT_CONTROL_ROOT) {
    const ref =
      process.env.TICKETKIT_CONTROL_REF ||
      "bf4fd795f22d4451a5bb963475cd83fc7d132462"
    assert(/^[a-f0-9]{7,40}$/.test(ref), "Control ref must be a commit hash")
    const runtime =
      process.env.TICKETKIT_RUNTIME_ROOT ||
      path.resolve(__dirname, "../../runtime")
    exportedControl = await fs.mkdtemp(
      path.join(os.tmpdir(), "aceticket-control-")
    )
    controlRoot = exportedControl
    for (const file of ["index.html", "app.js", "styles.css"])
      await fs.writeFile(
        path.join(controlRoot, file),
        execFileSync("git", ["-C", runtime, "show", `${ref}:ui/${file}`])
      )
    console.log(`Control: runtime baseline ${ref}`)
  }
  const { startFixture } = await import("./fixture-daemon.mjs")
  const { states } = await import("./fixtures.mjs")
  const browser = await chromium.launch()
  const report = (name, detail) => {
    rows.push({ check: name, result: "PASS", detail })
    console.log(`✓ ${name}: ${detail}`)
  }
  async function session(variant, run, options = {}) {
    const fixture = await startFixture({
      dashboardRoot:
        variant === "control" ? controlRoot : path.join(root, "dist"),
      control: variant === "control",
    })
    const { expectedErrors = [], ...contextOptions } = options
    const context = await browser.newContext({
      viewport: { width: 720, height: 460 },
      colorScheme: "light",
      ...contextOptions,
    })
    const page = await context.newPage(),
      errors = [],
      violations = []
    page.candidate = variant === "candidate"
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text())
    })
    await page.addInitScript(() => {
      window.__violations = []
      document.addEventListener("securitypolicyviolation", (event) =>
        window.__violations.push({
          directive: event.violatedDirective,
          blocked: event.blockedURI,
        })
      )
      window.aceticketDesktop = {
        getAlwaysOnTop: async () => true,
        setAlwaysOnTop: async (value) => Boolean(value),
      }
    })
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== fixture.url) return route.abort()
      return route.continue()
    })
    try {
      const response = await page.goto(`${fixture.url}/?desktop=1`)
      assert.equal(
        response.headers()["content-security-policy"],
        "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'"
      )
      await page.waitForSelector("[data-ticket]")
      const result = await run(page, fixture)
      violations.push(...(await page.evaluate(() => window.__violations)))
      assert.deepEqual(
        errors.filter(
          (message) =>
            !expectedErrors.some((expected) => message.includes(expected))
        ),
        [],
        `${variant}: console errors`
      )
      assert.deepEqual(violations, [], `${variant}: CSP violations`)
      return result
    } finally {
      await context.close()
      await fixture.close()
    }
  }
  async function select(page, id) {
    await page.locator("#search").fill(id)
    const row = page.locator(`[data-ticket='${id}']`)
    await row.click()
    await page.waitForFunction(
      (id) =>
        document
          .querySelector("[data-ticket][aria-selected=true]")
          ?.getAttribute("data-ticket") === id,
      id
    )
    await sleep(350)
  }
  // The control keeps list commands in the sidebar. The candidate keeps them in the command menu.
  async function listCommand(page, name) {
    if (!page.candidate) return page.locator(`[data-command="${name}"]`).click()
    await openMenu(page)
    await page.locator(`[data-app-command="${name}"]`).click()
  }
  async function openMenu(page) {
    if (!(await page.locator('[data-slot="command-input"]').isVisible())) {
      await page.locator("[data-open-actions]").click()
      await page.waitForSelector('[data-slot="command-input"]')
    }
  }
  async function closeMenu(page) {
    await page.keyboard.press("Escape")
    await page
      .locator('[data-slot="command-input"]')
      .waitFor({ state: "hidden" })
  }
  async function actionControl(page, id) {
    const direct = page.locator(`#pane [data-act='${id}']`)
    if (!page.candidate || (await direct.count())) return direct
    await openMenu(page)
    return page.locator(`[data-action-id='${id}']`)
  }
  async function clickAction(page, id) {
    await (await actionControl(page, id)).click()
  }
  async function actions(page) {
    if (!page.candidate)
      return page.locator("#pane [data-act]").evaluateAll((buttons) => ({
        ids: buttons.map((button) => button.dataset.act),
        disabled: buttons
          .filter((button) => button.disabled)
          .map((button) => button.dataset.act),
        labels: buttons.map(
          (button) =>
            button.querySelector(".label")?.textContent ||
            button.querySelector("span")?.textContent
        ),
        main: buttons.find((button) => !button.disabled)?.dataset.act,
      }))
    await openMenu(page)
    const result = await page
      .locator("[data-action-id]")
      .evaluateAll((items) => ({
        ids: items.map((item) => item.dataset.actionId),
        disabled: items
          .filter((item) => item.getAttribute("aria-disabled") === "true")
          .map((item) => item.dataset.actionId),
        labels: items.map(
          (item) => item.querySelector("[data-action-label]").textContent
        ),
        main: items.find(
          (item) => item.getAttribute("aria-disabled") !== "true"
        )?.dataset.actionId,
      }))
    await closeMenu(page)
    assert.equal(
      await page
        .locator("#pane header [data-act]")
        .first()
        .getAttribute("data-act"),
      result.main,
      "Header keeps the same main action"
    )
    const visibleIds = await page
      .locator("#pane [data-act]")
      .evaluateAll((items) => items.map((item) => item.dataset.act))
    assert.equal(
      new Set(visibleIds).size,
      visibleIds.length,
      "No duplicate pane controls"
    )
    assert(
      visibleIds.every((id) => result.ids.includes(id)),
      "Every pane control belongs to the complete menu"
    )
    assert.equal(
      await page.locator(".runtime-actions").count(),
      0,
      "No flat action grid"
    )
    return result
  }
  async function matrix(page) {
    const result = {}
    for (const state of states) {
      const id = `FIX-${state.toUpperCase()}`
      await select(page, id)
      result[state] = await actions(page)
    }
    await listCommand(page, "archived")
    await select(page, "FIX-ARCHIVED")
    result.archived = await actions(page)
    return result
  }
  try {
    const control = await session("control", matrix),
      candidate = await session("candidate", matrix)
    assert.deepEqual(
      asControl(candidate),
      control,
      "Ordered action IDs, labels, disabled states, and main actions"
    )
    report(
      "Action matrix",
      `${Object.keys(control).length} ticket states; ordered IDs, labels, disabled states, main action`
    )
    await fs.writeFile(
      path.join(out, "action-matrix.json"),
      JSON.stringify({ control, candidate }, null, 2)
    )
    const intents = [
      ["start", "FIX-STOPPED", "start"],
      ["start role", "FIX-PARTIAL", "start-frontend"],
      ["restart", "FIX-READY", "restart"],
      ["restart role", "FIX-READY", "restart-api"],
      ["restart frontend", "FIX-READY", "restart-frontend"],
      ["stop", "FIX-READY", "stop"],
      ["stop role", "FIX-READY", "stop-api"],
      ["stop frontend", "FIX-READY", "stop-frontend"],
      ["sync", "FIX-READY", "sync-staging"],
      ["archive", "FIX-READY", "archive"],
      ["deploy", "FIX-STOPPED", "deploy"],
      ["adopt", "FIX-UNMANAGED", "adopt", "review"],
      ["close safe", "FIX-STOPPED", "close", "review"],
      ["close abandon", "FIX-CLOSE-ABANDON", "close", "review"],
      ["close unknown", "FIX-CLOSE-UNKNOWN", "close", "review"],
      ["remove", "FIX-STOPPED", "remove", "confirm"],
      ["undeploy", "FIX-DEPLOYED", "undeploy", "confirm"],
      ["notes", "FIX-READY", "notes"],
      ["docs", "FIX-READY", "docs"],
      ["prune", null, null, "review"],
      ["restore", "FIX-ARCHIVED", "restore"],
    ]
    const intentResults = []
    for (const [name, id, action, dialog] of intents) {
      async function run(page, fixture) {
        if (id === "FIX-ARCHIVED") await listCommand(page, "archived")
        if (id) await select(page, id)
        if (!id) await listCommand(page, "prune")
        else await clickAction(page, action)
        if (dialog) {
          await page.waitForSelector("#modal-body")
          if (dialog === "review") {
            await page.waitForSelector("[data-review]")
            assert.equal(
              await page.locator("[data-submit]").isDisabled(),
              true,
              `${name}: requires review`
            )
            assert.equal(
              await page
                .locator("[data-review]")
                .first()
                .evaluate((element) => element === document.activeElement),
              true,
              `${name}: review autofocus`
            )
            const checks = page.locator("[data-review]")
            for (let i = 0; i < (await checks.count()); i++) {
              if (i > 0)
                assert.equal(
                  await page.locator("[data-submit]").isDisabled(),
                  true
                )
              await checks.nth(i).check()
            }
            assert.equal(await page.locator("[data-submit]").isEnabled(), true)
            await page.locator("[data-submit]").click()
          } else {
            assert.equal(
              await page
                .locator("[data-confirm]")
                .evaluate((element) => element === document.activeElement),
              true,
              `${name}: confirm autofocus`
            )
            await page.locator("[data-confirm]").click()
          }
        }
        await page.waitForFunction(
          () => document.querySelector("[aria-busy=true]") === null
        )
        for (let i = 0; i < 40 && !fixture.records.length; i++) await sleep(25)
        await sleep(250)
        return fixture.records
      }
      const old = await session("control", run),
        current = await session("candidate", run)
      assert.deepEqual(current, old, `${name}: mutation request bodies`)
      assert.equal(current.length, 1, `${name}: one mutation`)
      intentResults.push({ name, body: current[0] })
    }
    await fs.writeFile(
      path.join(out, "mutations.json"),
      JSON.stringify(intentResults, null, 2)
    )
    report(
      "Mutation intents",
      `${intents.length} intents; identical request bodies and review gates`
    )
    async function keyboard(page, fixture) {
      await select(page, "FIX-FAILED")
      await page.locator("#search").focus()
      await page.keyboard.press("Tab")
      const focused = await page.evaluate(() =>
        document.activeElement?.getAttribute("data-act")
      )
      await page.keyboard.press("ArrowDown")
      const next = await page.evaluate(
        () =>
          document.activeElement?.getAttribute("data-act") ||
          (document.activeElement?.hasAttribute("data-open-actions")
            ? "all-actions"
            : null)
      )
      await page.keyboard.press("ArrowUp")
      const previous = await page.evaluate(() =>
        document.activeElement?.getAttribute("data-act")
      )
      await page.keyboard.press("Escape")
      const returned = await page
        .locator("#search")
        .evaluate((element) => element === document.activeElement)
      await page.keyboard.press("Enter")
      await page.waitForSelector("[data-back]")
      await page.waitForFunction(() =>
        document
          .querySelector("#pane")
          ?.textContent.includes("fixture live tail")
      )
      await page.locator('[data-log-role="frontend"]').click()
      await sleep(1750)
      const logCalls = fixture.requests
        .filter((request) => request.path === "/api/logs")
        .map((request) => request.query)
      assert(logCalls.every((query) => query.includes("bytes=16384")))
      await page.keyboard.press("Escape")
      await page.waitForSelector("#pane [data-act]")
      await page.locator("#search").fill("")
      const order = await page
        .locator("[data-ticket]")
        .evaluateAll((rows) => rows.map((row) => row.dataset.ticket))
      const before = await page
        .locator('[data-ticket][aria-selected="true"]')
        .getAttribute("data-ticket")
      await page.keyboard.press("ArrowDown")
      const selected = await page
        .locator('[data-ticket][aria-selected="true"]')
        .getAttribute("data-ticket")
      assert.equal(
        selected,
        order[Math.min(order.indexOf(before) + 1, order.length - 1)],
        "ArrowDown selects the next visible row"
      )
      await page.keyboard.press("ArrowUp")
      await select(page, "FIX-STOPPED")
      await page.locator("[data-ticket='FIX-STOPPED']").dblclick()
      for (let i = 0; i < 40 && !fixture.records.length; i++) await sleep(25)
      return {
        focused,
        next,
        previous,
        returned,
        selectedNext: true,
        logRoles: [
          ...new Set(
            logCalls.map((query) => new URLSearchParams(query).get("role"))
          ),
        ],
        doubleClick: fixture.records,
      }
    }
    const candidateKeys = await session("candidate", keyboard),
      controlKeys = await session("control", keyboard)
    assert.equal(controlKeys.next, "logs-frontend")
    assert.equal(candidateKeys.next, "all-actions")
    assert.deepEqual(
      { ...candidateKeys, next: undefined },
      { ...controlKeys, next: undefined }
    )
    report(
      "Keyboard and logs",
      "Tab, arrows, Enter, Escape, role switch, live tail, double-click"
    )
    async function dialogsAndFocus(page, fixture) {
      await select(page, "FIX-CLOSE-BLOCKED")
      await clickAction(page, "close")
      await page.waitForFunction(() =>
        document.querySelector("#modal-body")?.textContent.includes("Blocked")
      )
      const blocked = await page.locator("[data-submit]").count()
      await page.mouse.click(2, 2)
      assert.equal(
        await page.locator("#modal-body").isVisible(),
        true,
        "Outside presses keep the review open"
      )
      await page.keyboard.press("Escape")
      await page.waitForFunction(() => !document.querySelector("[data-review]"))
      await select(page, "FIX-READY")
      const action = page.locator('#pane [data-act="restart-api"]')
      await action.focus()
      await sleep(5200)
      const focused = await action.evaluate(
        (element) => element === document.activeElement
      )
      await select(page, "FIX-FAILED")
      await page.locator('#pane [data-act="logs-api"]').focus()
      const changed = fixture.tickets.find(
        (ticket) => ticket.id === "FIX-FAILED"
      )
      for (const role of ["api", "frontend"]) {
        changed.roles[role].state = "ready"
        changed.roles[role].listening = "yes"
      }
      changed.ready = true
      await sleep(5200)
      const focusAfterMainChanges = await page
        .locator('#pane [data-act="logs-api"]')
        .evaluate((element) => element === document.activeElement)
      assert.equal(
        focusAfterMainChanges,
        true,
        "Focus stays on the action when the main action changes"
      )
      return { blocked, focused, focusAfterMainChanges }
    }
    assert.deepEqual(
      await session("candidate", dialogsAndFocus),
      await session("control", dialogsAndFocus)
    )
    report(
      "Dialog and focus",
      "Blocked close has no submit; Escape closes; refresh retains action focus"
    )
    async function logFollow(page) {
      await select(page, "FIX-FAILED")
      let count = 100
      await page.route("**/api/logs?**", (route) => {
        const content = Array.from(
          { length: count++ },
          (_, i) => `Fixture line ${i}`
        ).join("\n")
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            schemaVersion: "1",
            ticket: "FIX-FAILED",
            role: "api",
            content,
            bytes: content.length,
            returnedBytes: content.length,
            truncated: false,
          }),
        })
      })
      await page.locator('#pane [data-act="logs-api"]').click()
      await page.waitForFunction(() =>
        document.querySelector("#pane")?.textContent.includes("Fixture line 99")
      )
      const content = page.locator(
        '#pane .log, #pane [data-slot="log-view"] div[tabindex="0"]'
      )
      await sleep(100)
      const atBottom = () =>
        content.evaluate(
          (element) =>
            element.scrollHeight - element.scrollTop - element.clientHeight < 16
        )
      assert.equal(await atBottom(), true)
      await content.evaluate((element) => {
        element.scrollTop = 0
        element.dispatchEvent(new Event("scroll"))
      })
      await sleep(1700)
      assert.equal(await content.evaluate((element) => element.scrollTop), 0)
      await page.locator('[data-log-role="frontend"]').click()
      await page.waitForFunction(() =>
        document.querySelector("#pane")?.textContent.includes("Fixture line 99")
      )
      await sleep(100)
      assert.equal(await atBottom(), true, "Switching roles resets tail follow")
      await content.evaluate((element) => {
        element.scrollTop = element.scrollHeight
        element.dispatchEvent(new Event("scroll"))
      })
      await sleep(1700)
      assert.equal(await atBottom(), true)
      return {
        startsAtBottom: true,
        preservesScrollUp: true,
        resumesAtBottom: true,
      }
    }
    assert.deepEqual(
      await session("candidate", logFollow),
      await session("control", logFollow)
    )
    report(
      "Log scroll behavior",
      "Initial tail, scroll-up pause, and automatic follow at the bottom"
    )
    async function emptyLogRecovery(page) {
      await select(page, "FIX-FAILED")
      let count = 0
      await page.route("**/api/logs?**", (route) => {
        if (!count++)
          return route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              error: {
                code: "fixture-log-unavailable",
                message: "Fixture log failure",
              },
            }),
          })
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            schemaVersion: "1",
            ticket: "FIX-FAILED",
            role: "api",
            content: "",
            bytes: 0,
            returnedBytes: 0,
            truncated: false,
          }),
        })
      })
      await page.locator('#pane [data-act="logs-api"]').click()
      await page.waitForFunction(() =>
        document
          .querySelector("#pane")
          ?.textContent.includes("Fixture log failure")
      )
      await page.waitForFunction(
        () =>
          document
            .querySelector("#pane")
            ?.textContent.includes("(no output)") &&
          !document
            .querySelector("#pane")
            ?.textContent.includes("Fixture log failure")
      )
      return { emptyAfterFailure: true }
    }
    assert.deepEqual(
      await session("candidate", emptyLogRecovery, {
        expectedErrors: ["status of 503"],
      }),
      await session("control", emptyLogRecovery, {
        expectedErrors: ["status of 503"],
      })
    )
    report("Log recovery", "A successful empty tail clears the initial failure")
    async function deployLifecycle(page, fixture) {
      await select(page, "FIX-STOPPED")
      // The candidate shows the deploy section only once a deploy exists, so the first deploy comes from the menu.
      await clickAction(page, "deploy")
      await page.waitForFunction(() =>
        document.querySelector("#pane")?.textContent.includes("Deploy running")
      )
      assert.equal(
        await page.locator('#pane [data-act="deploy"]').isDisabled(),
        true
      )
      if (page.candidate) {
        await page.waitForFunction(
          () => !document.querySelector('#pane [data-act="deploy"]')?.disabled,
          { timeout: 12000 }
        )
        await openMenu(page)
        await page.waitForSelector('[data-action-id="undeploy"]', {
          timeout: 12000,
        })
        await closeMenu(page)
      } else
        await page.waitForSelector('#pane [data-act="undeploy"]', {
          timeout: 12000,
        })
      await page.waitForFunction(
        () => !document.querySelector('#pane [data-act="deploy"]')?.disabled
      )
      await sleep(5300)
      const polls = fixture.requests
        .filter((request) => request.path === "/api/deployments")
        .map(
          (request) => new URLSearchParams(request.query).get("live") === "1"
        )
      assert.equal(polls.at(-1), true, "One live check follows job completion")
      return { action: fixture.records[0], polls }
    }
    assert.deepEqual(
      await session("candidate", deployLifecycle),
      await session("control", deployLifecycle)
    )
    report(
      "Deployment lifecycle",
      "Running job disables deploy; completion records roles and ends with a live check"
    )
    async function readActions(page, fixture) {
      await select(page, "FIX-READY")
      await page.evaluate(() => {
        window.__opened = []
        window.__copied = []
        window.open = (...args) => {
          window.__opened.push(args)
          return null
        }
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (text) => {
              window.__copied.push(text)
            },
          },
        })
      })
      for (const id of [
        "open-api",
        "open-frontend",
        "linear",
        "copy-frontend",
        "check-api",
        "check-frontend",
      ]) {
        await clickAction(page, id)
        await sleep(100)
      }
      return {
        opened: await page.evaluate(() => window.__opened),
        copied: await page.evaluate(() => window.__copied),
        checks: fixture.requests
          .filter((request) => request.path === "/api/check")
          .map((request) => request.query),
        checkedRoles: await page
          .locator("#pane")
          .textContent()
          .then((text) => (text.match(/HTTP 200/g) || []).length),
      }
    }
    assert.deepEqual(
      await session("candidate", readActions),
      await session("control", readActions)
    )
    report(
      "Links, clipboard, and checks",
      "Same URLs, clipboard value, check requests, and HTTP results"
    )
    async function failure(page) {
      await select(page, "FIX-READY")
      await page.route("**/api/action", async (route) => {
        await sleep(900)
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            schemaVersion: "1",
            error: {
              code: "sync-staging-conflict",
              message: "The fixture merge failed.",
              details: {
                // Intended: the candidate reports sync by repository.
                sync: page.candidate
                  ? {
                      repos: [
                        {
                          repo: "api",
                          status: "conflict",
                          conflictFiles: ["one.ts", "two.ts"],
                        },
                      ],
                    }
                  : {
                      roles: [
                        {
                          role: "api",
                          status: "conflict",
                          conflictFiles: ["one.ts", "two.ts"],
                        },
                      ],
                    },
              },
            },
          }),
        })
      })
      const button = await actionControl(page, "sync-staging")
      await button.click()
      if (page.candidate) {
        await openMenu(page)
        assert.equal(
          await page
            .locator('[data-action-id="sync-staging"]')
            .getAttribute("aria-busy"),
          "true"
        )
      } else assert.equal(await button.getAttribute("aria-busy"), "true")
      await page.waitForFunction(() =>
        document.body.textContent.includes(
          "sync-staging-conflict: The fixture merge failed. (api: one.ts, two.ts)"
        )
      )
      await page.waitForFunction(
        () =>
          (
            document.querySelector('[data-action-id="sync-staging"]') ||
            document.querySelector('[data-act="sync-staging"]')
          )?.getAttribute("aria-busy") !== "true"
      )
      if (page.candidate) await closeMenu(page)
      return {
        failed: true,
        selected: await page
          .locator("[data-ticket][aria-selected=true]")
          .getAttribute("data-ticket"),
      }
    }
    assert.deepEqual(
      await session("candidate", failure, {
        expectedErrors: ["status of 409"],
      }),
      await session("control", failure, { expectedErrors: ["status of 409"] })
    )
    report(
      "Errors and progress",
      "Same conflict text and file details; busy state lasts until completion"
    )
    await session("candidate", async (page, fixture) => {
      await select(page, "FIX-READY")
      const visible = page.locator(
        "#pane [data-act]:not(:disabled), #pane [data-open-actions]"
      )
      const order = await visible.evaluateAll((items) =>
        items.map((item) => item.dataset.act || "all-actions")
      )
      await page.locator("#search").focus()
      await page.keyboard.press("Tab")
      for (let index = 0; index < order.length; index++) {
        assert.equal(
          await page.evaluate(
            () =>
              document.activeElement?.dataset.act ||
              (document.activeElement?.hasAttribute("data-open-actions")
                ? "all-actions"
                : null)
          ),
          order[index],
          "ArrowDown follows visible controls"
        )
        if (index < order.length - 1) await page.keyboard.press("ArrowDown")
      }
      for (let index = order.length - 2; index >= 0; index--) {
        await page.keyboard.press("ArrowUp")
        assert.equal(
          await page.evaluate(
            () =>
              document.activeElement?.dataset.act ||
              (document.activeElement?.hasAttribute("data-open-actions")
                ? "all-actions"
                : null)
          ),
          order[index],
          "ArrowUp follows visible controls"
        )
      }
      await page.keyboard.press("Escape")
      assert.equal(
        await page
          .locator("#search")
          .evaluate((element) => document.activeElement === element),
        true
      )
      await page.locator("[data-open-actions]").click()
      await page.waitForSelector('[data-slot="command-input"]')
      await closeMenu(page)
      await page.locator("#search").focus()
      await page.keyboard.press("Meta+k")
      await page.waitForSelector('[data-slot="command-input"]')
      const menuIds = await page
        .locator("[data-action-id]")
        .evaluateAll((items) => items.map((item) => item.dataset.actionId))
      await closeMenu(page)
      assert.deepEqual(menuIds, (await actions(page)).ids)
      const pin = page.getByRole("button", { name: "Pin window", exact: true })
      assert.equal(await pin.getAttribute("aria-pressed"), "true")
      await pin.click()
      await page.waitForFunction(
        () =>
          document
            .querySelector('[aria-label="Pin window"]')
            ?.getAttribute("aria-pressed") === "false"
      )
      await select(page, "FIX-UNMANAGED")
      await page.keyboard.press("Meta+k")
      await page.locator('[data-slot="command-input"]').fill("Adopt")
      await page.locator('[data-action-id="adopt"]').click()
      await page.waitForSelector("[data-review]")
      await sleep(250)
      assert.equal(
        await page
          .locator("[data-review]")
          .evaluate((element) => element === document.activeElement),
        true,
        "Command menu transfers focus to review"
      )
      assert.equal(await page.locator("[data-submit]").isDisabled(), true)
      await page.keyboard.press("Escape")
      await select(page, "FIX-STOPPED")
      await page.keyboard.press("Meta+k")
      await page.locator('[data-slot="command-input"]').fill("Start ticket")
      await page.keyboard.press("Enter")
      await sleep(300)
      await page.waitForFunction(
        () =>
          !document
            .querySelector('[data-act="start"]')
            ?.hasAttribute("aria-busy")
      )
      assert.deepEqual(
        fixture.records.at(-1),
        {
          path: "/api/action",
          body: { action: "start", ticket: "FIX-STOPPED", confirmed: true },
        },
        "Command menu executes the selected mutation"
      )
      await page.emulateMedia({ colorScheme: "dark" })
      await page.waitForFunction(() =>
        document.documentElement.classList.contains("dark")
      )
      await page.emulateMedia({ colorScheme: "light" })
      await page.waitForFunction(() =>
        document.documentElement.classList.contains("light")
      )
      assert.equal(
        await page.locator("style").count(),
        0,
        "No injected style elements"
      )
      assert.equal(
        await page.locator("script:not([src])").count(),
        0,
        "No inline scripts"
      )
    })
    report(
      "Command menu and pin",
      "All ordered actions reachable; preload bridge toggles pin"
    )
    const layouts = []
    for (const theme of ["light", "dark"])
      for (const width of [720, 460, 1440]) {
        for (const variant of ["control", "candidate"])
          await session(
            variant,
            async (page) => {
              await select(page, "FIX-FAILED")
              await page.locator("#search").fill("")
              await page.locator("#list").evaluate((element) => {
                element.scrollTop = 0
              })
              const metrics = await page.evaluate(() => {
                const list = document
                    .querySelector("#list")
                    .getBoundingClientRect(),
                  pane = document.querySelector("#pane"),
                  bounds = pane.getBoundingClientRect()
                const fullyVisibleRows = [
                  ...document.querySelectorAll("[data-ticket]"),
                ].filter((element) => {
                  const row = element.getBoundingClientRect()
                  return (
                    row.top >= list.top - 1 && row.bottom <= list.bottom + 1
                  )
                }).length
                const action = pane
                  .querySelector("[data-act]")
                  .getBoundingClientRect()
                return {
                  fullyVisibleRows,
                  mainVisible:
                    action.top >= bounds.top &&
                    action.bottom <= bounds.bottom &&
                    action.left >= bounds.left &&
                    action.right <= bounds.right,
                  horizontalOverflow:
                    document.documentElement.scrollWidth > innerWidth,
                  verticalOverflow:
                    document.documentElement.scrollHeight > innerHeight,
                  // Scroll height must come from visible content, not from clipped hidden labels.
                  paneExtraScroll:
                    pane.scrollHeight -
                    Math.max(
                      pane.clientHeight,
                      pane.firstElementChild.offsetHeight +
                        parseFloat(getComputedStyle(pane).paddingTop) +
                        parseFloat(getComputedStyle(pane).paddingBottom)
                    ),
                  paneOverflow: pane.scrollWidth > pane.clientWidth,
                  paneScroll: pane.scrollTop,
                }
              })
              layouts.push({ variant, theme, width, ...metrics })
              assert.equal(
                metrics.horizontalOverflow,
                false,
                `${variant}: page stays within the window`
              )
              if (variant === "candidate") {
                assert.equal(
                  metrics.verticalOverflow,
                  false,
                  "Page does not scroll; the list and pane scroll inside it"
                )
                assert(
                  metrics.paneExtraScroll <= 1,
                  "Pane scrolls only as far as its visible content"
                )
                assert.equal(
                  metrics.paneOverflow,
                  false,
                  "Pane stays within its width"
                )
                assert.equal(
                  metrics.mainVisible,
                  true,
                  "Main action is visible without scrolling"
                )
                assert.equal(metrics.paneScroll, 0)
                if (width === 460)
                  assert(
                    metrics.fullyVisibleRows >= 3,
                    "Narrow list shows three complete rows"
                  )
                await page.screenshot({
                  path: path.join(out, `${theme}-${width}.png`),
                })
                // A ready ticket exposes both service action sets and the selected open action.
                await select(page, "FIX-READY")
                const complete = await actions(page)
                assert.equal(complete.main, "open-frontend")
                await page.locator("#pane").evaluate((element) => {
                  element.scrollTop = 0
                })
                const main = await page
                  .locator('#pane [data-act="open-frontend"]')
                  .boundingBox()
                const pane = await page.locator("#pane").boundingBox()
                assert(
                  main.y >= pane.y &&
                    main.y + main.height <= pane.y + pane.height,
                  "Ready main action stays visible"
                )
                await page.locator("#search").fill("")
                await page.locator("#list").evaluate((element) => {
                  element.scrollTop = 0
                })
                await page.screenshot({
                  path: path.join(out, `${theme}-${width}-ready.png`),
                })
                await openMenu(page)
                const menu = await page
                  .locator('[data-slot="dialog-content"]')
                  .boundingBox()
                assert(
                  menu.y >= 0 &&
                    menu.y + menu.height <= (width === 1440 ? 900 : 460),
                  "Complete menu fits the window"
                )
                await closeMenu(page)
              } else
                await page.screenshot({
                  path: path.join(out, `control-${theme}-${width}.png`),
                })
            },
            {
              viewport: { width, height: width === 1440 ? 900 : 460 },
              colorScheme: theme,
            }
          )
      }
    await fs.writeFile(
      path.join(out, "layouts.json"),
      JSON.stringify(layouts, null, 2)
    )
    report(
      "CSP and responsive themes",
      "No console errors or CSP violations; 12 candidate and six control screenshots; three complete narrow rows; main action visible"
    )
    const resizing = []
    for (const width of [460, 720])
      await session(
        "candidate",
        async (page) => {
          resizing.push(await checkResize(page, width))
          await page.screenshot({ path: path.join(out, `resize-${width}.png`) })
        },
        { viewport: { width, height: 460 } }
      )
    await session("candidate", async (page) => {
      const saved = new Map()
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
        await page.getByRole("separator").focus()
        await page.keyboard.press(width < 620 ? "ArrowDown" : "ArrowRight")
        saved.set(width, await page.locator(".runtime-sidebar").boundingBox())
      }
      for (const width of [720, 460]) {
        await page.setViewportSize({ width, height: 460 })
        await page.waitForFunction(
          ({ narrow, expected }) =>
            Math.abs(
              document
                .querySelector(".runtime-sidebar")
                .getBoundingClientRect()[narrow ? "height" : "width"] - expected
            ) < 2,
          {
            narrow: width < 620,
            expected: saved.get(width)[width < 620 ? "height" : "width"],
          }
        )
      }
      for (const width of [619, 620, 460, 720]) {
        await page.locator("#search").focus()
        await page.evaluate(() => {
          window.__searchBeforeResize = document.querySelector("#search")
          window.__paneBeforeResize = document.querySelector("#pane")
        })
        await page.setViewportSize({ width, height: 460 })
        await page.waitForFunction(
          (narrow) =>
            document
              .querySelector('[role="separator"]')
              .getAttribute("aria-orientation") ===
            (narrow ? "horizontal" : "vertical"),
          width < 620
        )
        assert((await page.locator("#list [data-ticket]").count()) > 0)
        assert(
          await page.evaluate(
            () =>
              document.activeElement === window.__searchBeforeResize &&
              document.querySelector("#pane") === window.__paneBeforeResize
          ),
          "Breakpoint changes preserve focus and pane elements"
        )
      }
    })
    await fs.writeFile(
      path.join(out, "resizing.json"),
      JSON.stringify(resizing, null, 2)
    )
    report(
      "Ticket list resize",
      "Drag, arrows, per-layout storage, reload, limits, reset, breakpoint, list keys, and main action pass"
    )
    await fs.writeFile(
      path.join(out, "report.json"),
      JSON.stringify(
        {
          rows,
          differences: [
            {
              behavior: "Resizable ticket list",
              reason:
                "The separator adds a focus stop and independent saved width and height. Search Tab opens the main action. Shift Tab from the main action opens the separator. The default width at 720 px is 220 px.",
            },
            {
              behavior: "Pane actions",
              reason:
                "Role controls use service lines. Links use one quiet line. Deploy uses the deploy section row. Other actions use the complete ordered menu.",
            },
            {
              behavior: "Arrow focus order",
              reason:
                "Arrow keys follow visible pane controls, including All actions. The main action stays first; hidden actions use the menu.",
            },
            {
              behavior: "Narrow list",
              reason:
                "One-line rows and a 184 px minimum list section show three complete rows at 460 by 460.",
            },
            {
              behavior: "Command menu",
              reason:
                "Added as required; the old dashboard has no command menu.",
            },
            {
              behavior: "Busy action focus",
              reason:
                "Design-system loading buttons remain focusable and ignore clicks. The old button is disabled.",
            },
          ],
        },
        null,
        2
      )
    )
  } finally {
    await browser.close()
    if (exportedControl)
      await fs.rm(exportedControl, { recursive: true, force: true })
  }
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
