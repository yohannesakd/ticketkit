// Fails when source code leaves the design system. DESIGN.md explains each rule.
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

const root = new URL("../src/", import.meta.url).pathname

const PALETTE =
  "black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose"

const RULES = [
  {
    id: "raw-colour",
    why: "Use a token such as ink, run, or stop, not a Tailwind palette colour.",
    test: new RegExp(
      `\\b(bg|text|border|ring|fill|stroke|outline|from|to|via|divide|shadow)-(${PALETTE})\\b`
    ),
  },
  {
    id: "hex-colour",
    why: "Colours live in index.css only.",
    test: /["'`(\s]#[0-9a-fA-F]{3,8}\b/,
    files: /\.tsx?$/,
  },
  {
    id: "type-size",
    why: "Use a type role: text-title, text-heading, text-body, text-small, or text-label.",
    test: /(?<![\w-])text-(xs|sm|base|lg|[2-9]?xl)\b|text-\[\d/,
  },
  {
    id: "transition-all",
    why: "Name the properties that change.",
    test: /\btransition-all\b/,
  },
  {
    id: "ease-in",
    why: "Use ease-out. Ease-in feels slow to start.",
    test: /\bease-in(?!-out)\b/,
  },
  {
    id: "duration",
    why: "Transitions and animations take less than 1200 ms. Write arbitrary durations in ms.",
    test: /\bduration-\[?(?:1[2-9]\d\d|[2-9]\d{3}|\d{5,})(?:ms\])?(?![\w.])|\bduration-\[[\d.]+s\]/,
  },
  {
    id: "disabled-opacity",
    why: "Unavailable controls use ink-3 text so they stay readable.",
    test: /(disabled|aria-disabled|data-disabled|data-\[disabled[^\]]*\])[\w/:\-[\]=]*:opacity-/,
  },
  {
    id: "shadow",
    why: "Cards use shadow-card. Floating layers use shadow-pop.",
    test: /\bshadow-(xs|sm|md|lg|xl|2xl)\b/,
  },
  {
    id: "radius",
    why: "Cards use rounded-xl. Radii stop there.",
    test: /\brounded-(2xl|3xl|4xl)\b/,
  },
  {
    id: "press-move",
    why: "Press feedback scales. It does not move the control.",
    test: /active:[\w:-]*translate-/,
  },
  {
    id: "shadcn-name",
    why: "Product code uses aceticket token names, not shadcn names.",
    test: /\b(bg|text|border|ring)-(primary|secondary|muted|accent|destructive|foreground|background|popover|card)\b/,
    skip: /^components\/ui\//,
  },
  {
    id: "em-dash",
    why: "UI text uses no em dash.",
    test: /—/,
    files: /\.tsx$/,
  },
]

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* files(path)
    else if (/\.(tsx?|css)$/.test(entry.name)) yield path
  }
}

let failures = 0
for (const path of files(root)) {
  const name = relative(root, path)
  const lines = readFileSync(path, "utf8").split("\n")
  for (const rule of RULES) {
    if (rule.files && !rule.files.test(name)) continue
    if (rule.skip?.test(name)) continue
    lines.forEach((line, i) => {
      if (line.trimStart().startsWith("//")) return
      const match = line.match(rule.test)
      if (!match) return
      failures++
      console.log(
        `src/${name}:${i + 1}  ${rule.id}  "${match[0]}"  ${rule.why}`
      )
    })
  }
}

if (failures > 0) {
  console.log(
    `\n${failures} design rule ${failures === 1 ? "failure" : "failures"}.`
  )
  process.exit(1)
}
console.log("Design rules pass.")
