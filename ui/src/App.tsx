import { MoonIcon, SunIcon } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { NowProvider } from "@/components/product/relative-time"
import { Toaster } from "@/components/ui/sonner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Adapted } from "@/gallery/adapted"
import { Components } from "@/gallery/components"
import { Foundations } from "@/gallery/foundations"
import { Product } from "@/gallery/product"
import { NOW } from "@/gallery/sample"
import { Screens } from "@/gallery/screens"

const NAV = [
  {
    href: "#foundations",
    title: "Foundations",
    items: [
      ["#colour", "Colour"],
      ["#type", "Type"],
      ["#icons", "Icons"],
      ["#space", "Space"],
      ["#layers", "Shape and layers"],
      ["#motion", "Motion"],
      ["#writing", "Writing"],
    ],
  },
  {
    href: "#components",
    title: "Components",
    items: [
      ["#buttons", "Buttons"],
      ["#tags", "Tags"],
      ["#inputs", "Inputs"],
      ["#panels", "Panels"],
      ["#view-states", "View states"],
      ["#banners", "Banners"],
      ["#values", "Values and times"],
      ["#overlays", "Menus and overlays"],
    ],
  },
  {
    href: "#product",
    title: "ticketkit components",
    items: [
      ["#state", "State mark"],
      ["#progress", "Ticket progress"],
      ["#services", "Services"],
      ["#attention", "Attention"],
      ["#story", "Run story"],
      ["#steps", "Operation steps"],
      ["#facts-log", "Facts and log"],
      ["#actions", "Action bar"],
    ],
  },
  {
    href: "#adapted",
    title: "Adapted from affectUI",
    items: [
      ["#calls", "Calls"],
      ["#code", "Code block"],
      ["#working", "Working pill"],
      ["#checklist", "Checklist"],
      ["#decisions", "Decisions"],
      ["#suggestion", "Suggestion"],
      ["#notices", "Notices"],
      ["#changes", "Change list"],
      ["#detail-fold", "Detail fold"],
      ["#tips", "Tips"],
      ["#segmented", "Segmented control"],
      ["#filter-menu", "Filter menu"],
      ["#loading", "Loading button"],
      ["#app-menu", "App menu"],
      ["#notes", "Ticket notes"],
      ["#document-actions", "Document actions"],
    ],
  },
  {
    href: "#screens",
    title: "Screen drafts",
    items: [
      ["#small-window", "Small window"],
      ["#full-tab", "Full tab"],
    ],
  },
] as const

export default function App() {
  const { theme, setTheme } = useTheme()
  const resolved =
    theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme

  return (
    <NowProvider now={NOW}>
      <TooltipProvider>
        <div className="mx-auto grid max-w-7xl gap-10 px-6 lg:grid-cols-[11rem_minmax(0,1fr)]">
          <nav aria-label="Sections" className="hidden lg:block">
            <div className="sticky top-0 flex max-h-screen flex-col gap-4 overflow-auto py-8">
              {NAV.map((group) => (
                <div key={group.href}>
                  <a
                    href={group.href}
                    className="font-semibold hover:underline"
                  >
                    {group.title}
                  </a>
                  <ul className="mt-1 flex flex-col">
                    {group.items.map(([href, label]) => (
                      <li key={href}>
                        <a
                          href={href}
                          className="block py-0.5 text-ink-2 hover:text-ink"
                        >
                          {label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </nav>
          <main className="min-w-0 pt-8 pb-24">
            <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-title font-semibold">
                  ticketkit design system
                </h1>
                <p className="mt-1 max-w-prose text-ink-2">
                  Foundations, components, and screen drafts for the ticketkit
                  dashboard. Ticket numbers, ports, times, and text are sample
                  data.
                </p>
              </div>
              <ToggleGroup
                value={[resolved]}
                onValueChange={(value) =>
                  value[0] && setTheme(value[0] as "light" | "dark")
                }
                variant="outline"
                aria-label="Theme"
              >
                <ToggleGroupItem value="light">
                  <SunIcon aria-hidden data-icon="inline-start" />
                  Light
                </ToggleGroupItem>
                <ToggleGroupItem value="dark">
                  <MoonIcon aria-hidden data-icon="inline-start" />
                  Dark
                </ToggleGroupItem>
              </ToggleGroup>
            </header>
            <Foundations theme={resolved} />
            <Components />
            <Product />
            <Adapted />
            <Screens />
          </main>
        </div>
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </NowProvider>
  )
}
