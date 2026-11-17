import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const fixtureTarget =
  process.env.ACETICKET_FIXTURE_TARGET || "http://127.0.0.1:49322"
const target = new URL(fixtureTarget)
if (
  !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
  target.protocol !== "http:" ||
  ["49321", "49331"].includes(target.port)
) {
  throw new Error("The dev proxy requires a separate loopback fixture daemon.")
}
export default defineConfig(({ mode }) => ({
  publicDir: mode === "runtime" ? false : "public",
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "sonner-external-css",
      enforce: "pre",
      transform(code, id) {
        // The same stylesheet is imported as an asset. CSP refuses injected style elements.
        if (/sonner\/dist\/index\.m?js/.test(id))
          return code.replace(/^__insertCSS\(.*$/m, "")
      },
    },
    {
      name: "fixture-proxy-guard",
      configureServer(server) {
        server.middlewares.use("/api", (request, response, next) => {
          if (request.method !== "POST") return next()
          void fetch(`${fixtureTarget}/api/health`)
            .then(async (result) => {
              const health = await result.json()
              if (
                result.headers.get("x-aceticket-fixture") !== "1" ||
                !health ||
                typeof health !== "object" ||
                !("fixture" in health) ||
                health.fixture !== true
              )
                throw new Error("The proxy target is not a fixture daemon.")
              request.headers.origin = target.origin
              next()
            })
            .catch((error) => {
              response.statusCode = 502
              response.setHeader("Content-Type", "application/json")
              response.end(
                JSON.stringify({
                  error: { code: "fixture-required", message: error.message },
                })
              )
            })
        })
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    proxy: { "/api": { target: fixtureTarget, changeOrigin: true } },
  },
  build: {
    assetsInlineLimit: mode === "runtime" ? 0 : undefined,
    rolldownOptions: {
      input: {
        dashboard: resolve(import.meta.dirname, "index.html"),
        ...(mode === "runtime"
          ? {}
          : { gallery: resolve(import.meta.dirname, "gallery.html") }),
      },
    },
  },
  resolve: { alias: { "@": resolve(import.meta.dirname, "./src") } },
}))
