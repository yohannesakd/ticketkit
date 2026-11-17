import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
} from "node:fs/promises"
import { resolve } from "node:path"
import { spawnSync } from "node:child_process"

const appRoot = resolve(import.meta.dirname, "..")
const runtimeRoot = resolve(
  process.env.ACETICKET_RUNTIME_ROOT ||
    resolve(appRoot, "../runtime")
)
const manifest = JSON.parse(
  await readFile(resolve(runtimeRoot, "package.json"))
)
if (manifest.name !== "ticketkit-runtime")
  throw new Error("ACETICKET_RUNTIME_ROOT must name the ticketkit runtime.")
await readFile(resolve(runtimeRoot, "src/ui-server.mjs"))
const staging = await mkdtemp(resolve(runtimeRoot, ".ui-build-"))
try {
  const result = spawnSync(
    process.execPath,
    [
      resolve(appRoot, "node_modules/vite/bin/vite.js"),
      "build",
      "--mode",
      "runtime",
      "--outDir",
      staging,
      "--emptyOutDir",
    ],
    { cwd: appRoot, stdio: "inherit" }
  )
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error("The runtime dashboard build failed.")
  const output = resolve(runtimeRoot, "ui")
  await mkdir(resolve(output, "assets"), { recursive: true })
  await cp(resolve(staging, "assets"), resolve(output, "assets"), {
    recursive: true,
  })
  // Publish the entry only after every referenced asset exists.
  await rename(resolve(staging, "index.html"), resolve(output, "index.html"))
  const currentAssets = new Set(await readdir(resolve(staging, "assets")))
  for (const file of await readdir(resolve(output, "assets")))
    if (!currentAssets.has(file)) await rm(resolve(output, "assets", file))
  await Promise.all(
    ["app.js", "styles.css"].map((file) =>
      rm(resolve(output, file), { force: true })
    )
  )
} finally {
  await rm(staging, { recursive: true, force: true })
}
