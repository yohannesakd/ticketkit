const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const path = require("node:path")
const { chromium } = require(
  process.env.PLAYWRIGHT_CORE ||
    "playwright-core"
)

;(async () => {
  const { startFixture } = await import("./fixture-daemon.mjs")
  const out =
    process.env.FACTORY_OUTPUT ||
    path.resolve(__dirname, "../docs/dashboard-evidence/factory")
  await fs.mkdir(out, { recursive: true })
  const fixture = await startFixture({
    dashboardRoot: path.resolve(__dirname, "../dist"),
  })
  const browser = await chromium.launch()
  const results = []
  try {
    const status = await (await fetch(`${fixture.url}/api/status`)).json()
    assert.deepEqual(
      [
        ...new Set(
          status.tickets.flatMap((ticket) =>
            ticket.factory ? [ticket.factory.station] : []
          )
        ),
      ].sort(),
      [
        "workspace",
        "current-state",
        "product",
        "technical-plan",
        "build",
        "delivery",
        "close",
        "unknown",
      ].sort()
    )
    assert.equal(
      new Set(
        status.tickets.flatMap((ticket) =>
          ticket.factory ? [ticket.factory.tone] : []
        )
      ).size,
      5
    )
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width: 720, height: 460 },
        colorScheme: theme,
      })
      const page = await context.newPage(),
        errors = []
      page.on("pageerror", (error) => errors.push(error.message))
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text())
      })
      await page.addInitScript(() => {
        window.__copied = null
        window.__violations = []
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (text) => {
              window.__copied = text
            },
          },
        })
        document.addEventListener("securitypolicyviolation", (event) =>
          window.__violations.push(event.violatedDirective)
        )
      })
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === fixture.url
          ? route.continue()
          : route.abort()
      )
      await page.goto(`${fixture.url}/?desktop=1`)
      await page.waitForSelector("[data-ticket]")
      const order = await page
        .locator("[data-ticket]")
        .evaluateAll((rows) => rows.map((row) => row.dataset.ticket))
      const needs = page.getByRole("group", { name: "Needs you", exact: true })
      assert.equal(await needs.locator("[data-ticket]").count(), 2)
      assert.deepEqual(
        await needs
          .locator("[data-ticket]")
          .evaluateAll((rows) => rows.map((row) => row.dataset.ticket)),
        order.slice(0, 2)
      )
      await page.locator("#search").focus()
      await page.keyboard.press("ArrowDown")
      assert.equal(
        await page
          .locator('[data-ticket][aria-selected="true"]')
          .getAttribute("data-ticket"),
        order[1]
      )
      await page.keyboard.press("ArrowDown")
      assert.equal(
        await page
          .locator('[data-ticket][aria-selected="true"]')
          .getAttribute("data-ticket"),
        order[2]
      )
      await page.keyboard.press("ArrowUp")
      assert.equal(
        await page
          .locator('[data-ticket][aria-selected="true"]')
          .getAttribute("data-ticket"),
        order[1]
      )
      for (const width of [460, 720, 1440]) {
        await page.setViewportSize({
          width,
          height: width === 1440 ? 900 : 460,
        })
        await page.locator("#search").fill("")
        await page.locator("#pane").evaluate((element) => {
          element.scrollTop = 0
        })
        await page.screenshot({
          path: path.join(out, `${theme}-${width}-list.png`),
        })
        const rows = await page.locator("[data-ticket]").evaluateAll((rows) =>
          rows.map((row) => ({
            id: row.dataset.ticket,
            height: row.getBoundingClientRect().height,
          }))
        )
        if (width === 460) {
          const complete = await page.locator("#list").evaluate((list) => {
            const bounds = list.getBoundingClientRect()
            return [...list.querySelectorAll("[data-ticket]")].filter((row) => {
              const box = row.getBoundingClientRect()
              return box.top >= bounds.top && box.bottom <= bounds.bottom
            }).length
          })
          assert(
            complete >= 3,
            "The compact list shows at least three complete rows"
          )
          const fallback = rows.find((row) => row.id === "FIX-STALE")
          assert(
            rows.every((row) => row.height <= fallback.height + 1),
            "Factory rows keep the compact height"
          )
        }
        await page.locator("#search").fill("FIX-RETRYING")
        await page.locator('[data-ticket="FIX-RETRYING"]').click()
        const factory = page.getByRole("region", {
          name: "Factory",
          exact: true,
        })
        await factory
          .getByRole("group", { name: "Factory line: Technical plan" })
          .waitFor()
        // The summary shows the pipeline position, the next step, and the waiting worker.
        assert.match(
          await factory.textContent(),
          /Review the recorded evidence/
        )
        assert.match(
          await factory.textContent(),
          /Asks a question\s*(?:just now|\d+[mhd] ago|on \w+)/
        )
        assert.match(await factory.textContent(), /Fixture worker/)
        assert.doesNotMatch(await factory.textContent(), /fixture-model/)
        assert.equal(
          await factory
            .getByRole("link", { name: "PR #123", exact: true })
            .getAttribute("href"),
          "https://github.com/example-org/api-service/pull/123"
        )
        // The full record opens on demand and stays open across tickets.
        const details = page.getByRole("button", { name: "Details" })
        if ((await details.getAttribute("aria-expanded")) !== "true")
          await details.click()
        const pane = page.locator("#pane")
        await pane
          .getByText("technical-plan fixture status", { exact: true })
          .waitFor()
        assert.match(await pane.textContent(), /fixture-model/)
        assert.equal(await pane.locator('[aria-label="Passed"]').count(), 3)
        assert.match(
          await pane
            .getByRole("link", { name: "discussion.md", exact: true })
            .getAttribute("href"),
          /^file:\/\/\/fixture\//
        )
        assert.equal(await page.locator('a[href*="t3/"]').count(), 0)
        await factory
          .getByRole("button", { name: "Copy thread ID", exact: true })
          .click()
        assert.equal(
          await page.evaluate(() => window.__copied),
          "fixture-thread-FIX-RETRYING"
        )
        // A map tile opens its record from the keyboard and leads to the phase activity.
        await factory.locator("[data-tile]", { hasText: "Plan review" }).focus()
        await page.keyboard.press("Enter")
        const tile = page.locator('[data-slot="popover-content"]')
        await tile.getByText("passed (fixture)", { exact: true }).waitFor()
        await tile.getByRole("button", { name: "Plan activity" }).click()
        await tile.waitFor({ state: "hidden" })
        const plan = factory.locator('button[aria-expanded="true"]', {
          hasText: "Plan",
        })
        await plan.waitFor()
        await plan.click()
        await factory.evaluate((element) => {
          const pane = document.querySelector("#pane")
          pane.scrollTop +=
            element.getBoundingClientRect().top -
            pane.getBoundingClientRect().top
        })
        await page.screenshot({
          path: path.join(out, `${theme}-${width}-factory.png`),
        })
        if (width === 460) {
          await page
            .locator('[aria-label="Worker sessions"]')
            .evaluate((element) => {
              const pane = document.querySelector("#pane")
              pane.scrollTop +=
                element.getBoundingClientRect().top -
                pane.getBoundingClientRect().top
            })
          await page.screenshot({
            path: path.join(out, `${theme}-${width}-workers.png`),
          })
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth
        )
        assert.equal(overflow, false, "No window overflow")
        await page.locator("#search").focus()
        await page.keyboard.press("Tab")
        assert(
          await page
            .locator("#pane [data-act]")
            .first()
            .evaluate((element) => element === document.activeElement)
        )
        await page.keyboard.press("Escape")
        assert(
          await page
            .locator("#search")
            .evaluate((element) => element === document.activeElement)
        )
        results.push({
          theme,
          width,
          needsYou: 2,
          compactRows: true,
          paneFacts: true,
          copyThread: true,
          keyboard: true,
        })
      }
      await page.locator("#search").fill("FIX-CONFLICT")
      await page.locator('[data-ticket="FIX-CONFLICT"]').click()
      await page
        .getByText("Unavailable: Fixture database is unavailable", {
          exact: true,
        })
        .waitFor()
      await page.locator("#search").fill("FIX-ORPHANED")
      await page.locator('[data-ticket="FIX-ORPHANED"]').click()
      await page
        .getByText("Unrecognized fixture status", { exact: true })
        .waitFor()
      await page.locator("#search").fill("FIX-STALE")
      await page.locator('[data-ticket="FIX-STALE"]').click()
      await page.waitForFunction(
        () => !document.querySelector('[aria-label="Factory"]')
      )
      assert((await page.locator("#pane [data-act]").count()) > 0)
      assert.equal(
        await page
          .locator('[data-ticket="FIX-STALE"] [data-slot="progress-meter"]')
          .count(),
        0
      )
      assert.deepEqual(errors, [])
      assert.deepEqual(await page.evaluate(() => window.__violations), [])
      await context.close()
    }
    await fs.writeFile(
      path.join(out, "browser-report.json"),
      JSON.stringify(results, null, 2)
    )
    console.log(
      "✓ Factory views: seven stations, five tones, needs-you order, pane facts, thread copy, fallback, T3 unavailable, keyboard, compact rows, themes, CSP"
    )
  } finally {
    await browser.close()
    await fixture.close()
  }
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
