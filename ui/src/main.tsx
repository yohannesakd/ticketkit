import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import "sonner/dist/styles.css"
import App from "./runtime/Dashboard.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { NowProvider } from "@/components/product/relative-time"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider
      systemOnly
      disableTransitionOnChange={false}
      storageKey="runtime-theme"
    >
      <NowProvider>
        <App />
      </NowProvider>
    </ThemeProvider>
  </StrictMode>
)
