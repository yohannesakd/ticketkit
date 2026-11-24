import { useSyncExternalStore, type ReactNode } from "react"
import { useDefaultLayout } from "react-resizable-panels"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"

const narrowQuery = "(max-width: 619px)"
const subscribe = (listener: () => void) => {
  const media = matchMedia(narrowQuery)
  media.addEventListener("change", listener)
  return () => media.removeEventListener("change", listener)
}
const getNarrow = () => matchMedia(narrowQuery).matches

export function ResizableLayout({ children }: { children: ReactNode[] }) {
  const narrow = useSyncExternalStore(subscribe, getNarrow)
  const panelIds = narrow
    ? ["tickets-height", "details-height"]
    : ["tickets-width", "details-width"]
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: narrow ? "ticketkit-list-height" : "ticketkit-list-width",
    panelIds,
  })
  return (
    <ResizablePanelGroup
      className="runtime-body"
      orientation={narrow ? "vertical" : "horizontal"}
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
      resizeTargetMinimumSize={{ fine: 8, coarse: 44 }}
      disableCursor
    >
      <ResizablePanel
        id={panelIds[0]}
        defaultSize={narrow ? 184 : "30%"}
        minSize={narrow ? 184 : 220}
        maxSize={narrow ? undefined : "50%"}
      >
        {children[0]}
      </ResizablePanel>
      <ResizableHandle
        aria-label={narrow ? "Ticket list height" : "Ticket list width"}
        title="Drag or use arrow keys to resize. Double-click to reset."
      />
      <ResizablePanel id={panelIds[1]} minSize={narrow ? 160 : 0}>
        {children[1]}
      </ResizablePanel>
    </ResizablePanelGroup>
  )
}
