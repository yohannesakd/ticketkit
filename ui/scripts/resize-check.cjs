const assert = require("node:assert/strict")

module.exports = async function checkResize(page, width) {
  const narrow = width < 620
  const axis = narrow ? "height" : "width"
  const handle = page.getByRole("separator")
  const size = async () =>
    (await page.locator(".runtime-sidebar").boundingBox())[axis]
  const settled = async (expected) => {
    await page.waitForFunction(
      ({ axis, expected }) =>
        Math.abs(
          document.querySelector(".runtime-sidebar").getBoundingClientRect()[
            axis
          ] - expected
        ) < 2,
      { axis, expected }
    )
  }
  assert.equal(
    await handle.getAttribute("aria-orientation"),
    narrow ? "horizontal" : "vertical"
  )
  assert(Number.isFinite(Number(await handle.getAttribute("aria-valuenow"))))
  await page.locator("#search").focus()
  await page.keyboard.press("Tab")
  assert(
    await page
      .locator("#pane [data-act]")
      .first()
      .evaluate((element) => element === document.activeElement)
  )
  await page.keyboard.press("Shift+Tab")
  assert(
    await handle.evaluate((element) => element === document.activeElement),
    "The separator is reachable with the keyboard"
  )
  const initial = await size()
  const box = await handle.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + (narrow ? 0 : 35), y + (narrow ? 20 : 0), {
    steps: 6,
  })
  await page.mouse.up()
  const dragged = await size()
  assert(dragged > initial + 10, "Dragging increases the ticket list size")
  await page.reload()
  await page.waitForSelector("[data-ticket]")
  await settled(dragged)
  await handle.focus()
  await page.keyboard.press(narrow ? "ArrowUp" : "ArrowLeft")
  const keyed = await size()
  assert(keyed < dragged - 3, "Arrow keys resize the focused separator")
  assert(await handle.evaluate((element) => element === document.activeElement))
  await page.reload()
  await page.waitForSelector("[data-ticket]")
  await settled(keyed)
  await handle.focus()
  await page.keyboard.press("End")
  const maximum = await size()
  const pane = await page.locator("#pane").boundingBox()
  assert(narrow ? pane.height >= 159 : maximum <= width / 2 + 1)
  const main = await page.locator("#pane [data-act]").first().boundingBox()
  assert(
    main.y >= pane.y && main.y + main.height <= pane.y + pane.height,
    "The main action remains visible at the maximum list size"
  )
  await page.keyboard.press("Home")
  assert(Math.abs((await size()) - (narrow ? 184 : 220)) < 2)
  await page.keyboard.press(narrow ? "ArrowDown" : "ArrowRight")
  await handle.dblclick()
  await settled(initial)
  await page.reload()
  await page.waitForSelector("[data-ticket]")
  await settled(initial)
  await page.locator("#search").focus()
  const selected = () =>
    page.locator('#list [aria-selected="true"]').getAttribute("data-ticket")
  const before = await selected()
  await page.keyboard.press("ArrowDown")
  assert.notEqual(await selected(), before, "List keys still select tickets")
  assert(
    Math.abs((await size()) - initial) < 2,
    "List keys do not resize panels"
  )
  return { width, initial, dragged, keyed, maximum }
}
