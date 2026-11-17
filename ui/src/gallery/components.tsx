import * as React from "react"
import {
  CircleCheckIcon,
  CopyIcon,
  FolderOpenIcon,
  HandIcon,
  KeyboardIcon,
  RefreshCwIcon,
  TicketIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Banner } from "@/components/product/banner"
import { CopyValue } from "@/components/product/copy-value"
import { FactList } from "@/components/product/fact-list"
import { FilterBar } from "@/components/product/filter-bar"
import { Panel, PanelBody, PanelHeader } from "@/components/product/panel"
import { RelativeTime } from "@/components/product/relative-time"
import { RowAction } from "@/components/product/row-action"
import { ShortcutList } from "@/components/product/shortcut-list"
import { ViewState } from "@/components/product/view-state"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Group, Label, Section } from "@/gallery/layout"
import { SHORTCUTS, TICKETS } from "@/gallery/sample"

const DATABASES = [
  { value: "shared", label: "Shared copy" },
  { value: "own", label: "Own copy" },
  { value: "none", label: "No database" },
]

export function Components() {
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState("all")
  const say = (text: string) => () => toast(text)

  return (
    <Group id="components" title="Components">
      <Section
        id="buttons"
        title="Buttons"
        note="Neutral by default. Ink marks the one main action on a surface."
      >
        <div className="flex flex-col gap-3">
          {(
            [
              ["default", "The main action, once per surface"],
              ["outline", "Frequent actions"],
              ["ghost", "Toolbars and rows"],
              ["destructive", "Remove and stop, after a confirm"],
              ["link", "Inline navigation"],
            ] as const
          ).map(([variant, use]) => (
            <div
              key={variant}
              className="grid items-center gap-2 md:grid-cols-[9rem_minmax(0,1fr)]"
            >
              <span className="text-small text-ink-2">
                <span className="block font-mono text-ink">{variant}</span>
                {use}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {(["lg", "default", "sm", "xs"] as const).map((size) => (
                  <Button key={size} variant={variant} size={size}>
                    {size === "lg"
                      ? "Restart, 32"
                      : size === "default"
                        ? "Restart, 28"
                        : size === "sm"
                          ? "Restart, 24"
                          : "Restart, 20"}
                  </Button>
                ))}
                <Button variant={variant} disabled>
                  Unavailable
                </Button>
              </div>
            </div>
          ))}
          <div className="grid items-center gap-2 md:grid-cols-[9rem_minmax(0,1fr)]">
            <span className="text-small text-ink-2">
              <span className="block font-mono text-ink">RowAction</span>
              Icon-only, in rows
            </span>
            <div className="flex gap-1">
              <RowAction icon={RefreshCwIcon} label="Restart api" />
              <RowAction icon={FolderOpenIcon} label="Open in Finder" />
              <RowAction icon={CopyIcon} label="Copy branch" />
            </div>
          </div>
        </div>
      </Section>

      <Section
        id="tags"
        title="Tags"
        note="Short labels and counts. Tone tags carry a word, so colour is never alone."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge>main</Badge>
          <Badge variant="outline">api</Badge>
          <Badge variant="run">Deploying</Badge>
          <Badge variant="ready">
            <CircleCheckIcon aria-hidden />
            Pushed
          </Badge>
          <Badge variant="gate">
            <HandIcon aria-hidden />2 need you
          </Badge>
          <Badge variant="stop">Push failed</Badge>
        </div>
      </Section>

      <Section
        id="inputs"
        title="Inputs"
        note="Labels above fields. Help under the field. Errors replace help and say what to do."
      >
        <div className="grid max-w-xl gap-4">
          <Field>
            <FieldLabel htmlFor="ticket">Ticket</FieldLabel>
            <Input id="ticket" placeholder="DEMO-1234" className="font-mono" />
            <FieldDescription>
              The Linear ticket for the new workspace.
            </FieldDescription>
          </Field>
          <Field data-invalid>
            <FieldLabel htmlFor="port">API port</FieldLabel>
            <Input
              id="port"
              defaultValue="8040"
              aria-invalid
              className="font-mono"
            />
            <FieldError>
              Port 8040 is in use by DEMO-1477. Choose another port.
            </FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="note">Note for the journal</FieldLabel>
            <Textarea id="note" placeholder="What changed and why" />
          </Field>
          <div className="flex flex-wrap items-end gap-6">
            <Field className="w-48">
              <FieldLabel>Database</FieldLabel>
              <Select defaultValue="shared" items={DATABASES}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATABASES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <label className="flex items-center gap-2">
              <Switch defaultChecked />
              Start services with the workspace
            </label>
          </div>
          <label className="flex items-center gap-2 text-ink-3">
            <Switch disabled />
            Deploy on push. Push the branch first.
          </label>
          <Input disabled placeholder="Unavailable input" />
        </div>
        <Label className="mt-6">Filter bar, above lists</Label>
        <FilterBar
          query={query}
          onQueryChange={setQuery}
          filter={filter}
          onFilterChange={setFilter}
          filters={[
            { value: "all", label: "All", count: TICKETS.length },
            { value: "gate", label: "Needs you", count: 2 },
            { value: "run", label: "Running", count: 2 },
            { value: "stop", label: "Stopped", count: 1 },
          ]}
        />
      </Section>

      <Section
        id="panels"
        title="Panels"
        note="The one container. A header with a title, a count, and actions. Panels do not nest."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Panel>
            <PanelHeader
              title="Services"
              count={4}
              actions={
                <RowAction icon={RefreshCwIcon} label="Restart all services" />
              }
            />
            <PanelBody className="p-3">
              <FactList
                facts={[
                  { label: "api", value: "8040", mono: true },
                  { label: "web", value: "3040", mono: true },
                ]}
              />
            </PanelBody>
          </Panel>
          <Panel>
            <PanelHeader title="Tickets" count={0} />
            <ViewState
              kind="empty"
              title="No ticket workspaces"
              icon={TicketIcon}
              action={<Button>New ticket workspace</Button>}
            >
              Start one from a Linear ticket. aceticket finds workspaces in
              acelab-worktrees.
            </ViewState>
          </Panel>
        </div>
      </Section>

      <Section
        id="view-states"
        title="View states"
        note="Every view that loads data has loading, empty, error, and offline states."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Panel>
            <PanelHeader title="Loading" />
            <ViewState kind="loading" rows={3} />
          </Panel>
          <Panel>
            <PanelHeader title="Empty, after a filter" />
            <ViewState
              kind="empty"
              title="No ticket needs you"
              action={<Button variant="outline">Show all tickets</Button>}
            >
              Agents ask here when a station waits for your decision.
            </ViewState>
          </Panel>
          <Panel>
            <PanelHeader title="Error" />
            <ViewState
              kind="error"
              title="Status did not load"
              action={<Button variant="outline">Retry</Button>}
            >
              The daemon returned an error for DEMO-1469. Retry, or read the
              daemon log.
            </ViewState>
          </Panel>
          <Panel>
            <PanelHeader title="Offline" />
            <ViewState
              kind="offline"
              title="The aceticket daemon is not running"
              action={
                <CopyValue
                  value="aceticket daemon start"
                  label="start command"
                />
              }
            >
              Start it in a terminal. This window reconnects by itself.
            </ViewState>
          </Panel>
        </div>
      </Section>

      <Section
        id="banners"
        title="Banners"
        note="One notice about the whole view, at its top. Toasts confirm actions; banners report conditions."
      >
        <div className="grid max-w-2xl gap-2">
          <Banner
            tone="stop"
            title="worker stopped"
            action={
              <Button size="sm" variant="outline">
                Restart
              </Button>
            }
          >
            It exited with code 1 at 10:42. QA for DEMO-1469 cannot run.
          </Banner>
          <Banner tone="gate" title="2 tickets need you">
            Review for DEMO-1482 and a question in Plan for DEMO-1455.
          </Banner>
          <Banner tone="run" title="Deploying DEMO-1477 to Cloud Run">
            The GitHub workflow started 2m ago.
          </Banner>
          <Banner
            tone="ready"
            title="DEMO-1431 is merged"
            onDismiss={() => {}}
          />
          <Banner
            tone="idle"
            title="aceticket 0.9 is available"
            action={
              <Button size="sm" variant="outline">
                Update
              </Button>
            }
            onDismiss={() => {}}
          >
            It adds the ticket journal.
          </Banner>
        </div>
      </Section>

      <Section
        id="values"
        title="Values and times"
        note="Mono values can be copied. Ages share one format; the full time is in the tooltip."
      >
        <div className="grid max-w-xl gap-3">
          <FactList
            facts={[
              {
                label: "Branch",
                value: (
                  <CopyValue
                    value="feature/demo-1469-firm-filters"
                    label="branch"
                  />
                ),
              },
              {
                label: "Worktree",
                value: (
                  <CopyValue
                    value="~/code/demo/tickets/DEMO-1469"
                    label="worktree path"
                  />
                ),
              },
              {
                label: "Updated",
                value: (
                  <RelativeTime
                    at={TICKETS[2].updatedAt}
                    ago
                    className="text-body text-ink"
                  />
                ),
              },
            ]}
          />
          <p className="text-small text-ink-2">
            Ages: <RelativeTime at={TICKETS[4].updatedAt} />,{" "}
            <RelativeTime at={TICKETS[1].updatedAt} />,{" "}
            <RelativeTime at={TICKETS[0].updatedAt} />,{" "}
            <RelativeTime at={TICKETS[5].updatedAt} />,{" "}
            <RelativeTime at={TICKETS[6].updatedAt} />,{" "}
            <RelativeTime at={TICKETS[7].updatedAt} />
          </p>
        </div>
      </Section>

      <Section
        id="overlays"
        title="Menus and overlays"
        note="Menus for a few related actions. Dialogs only for a choice that cannot be undone."
      >
        <div className="flex flex-col gap-5">
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="story">Story</TabsTrigger>
              <TabsTrigger value="log">Log</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="pt-2 text-ink-2">
              Tabs switch views of one ticket.
            </TabsContent>
            <TabsContent value="story" className="pt-2 text-ink-2">
              The run story view.
            </TabsContent>
            <TabsContent value="log" className="pt-2 text-ink-2">
              The log view.
            </TabsContent>
          </Tabs>
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" />}>
                Ticket menu
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>
                  <FolderOpenIcon aria-hidden />
                  Open in Finder
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <CopyIcon aria-hidden />
                  Copy branch
                  <DropdownMenuShortcut className="font-mono">
                    C
                  </DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled>
                  Deploy. Push the branch first.
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive">
                  Remove workspace
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Popover>
              <PopoverTrigger render={<Button variant="outline" />}>
                Ports
              </PopoverTrigger>
              <PopoverContent>
                <PopoverHeader>
                  <PopoverTitle>Ports for DEMO-1477</PopoverTitle>
                  <PopoverDescription>
                    Assigned when the workspace was made.
                  </PopoverDescription>
                </PopoverHeader>
                <FactList
                  facts={[
                    { label: "api", value: "8040", mono: true },
                    { label: "web", value: "3040", mono: true },
                  ]}
                />
              </PopoverContent>
            </Popover>
            <Tooltip>
              <TooltipTrigger render={<Button variant="outline" />}>
                Tooltip
              </TooltipTrigger>
              <TooltipContent>
                Refresh status <Kbd className="font-mono">R</Kbd>
              </TooltipContent>
            </Tooltip>
            <Dialog>
              <DialogTrigger render={<Button variant="outline" />}>
                <KeyboardIcon aria-hidden data-icon="inline-start" />
                Shortcuts
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Keyboard shortcuts</DialogTitle>
                </DialogHeader>
                <ShortcutList shortcuts={SHORTCUTS} />
              </DialogContent>
            </Dialog>
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="destructive" />}>
                Remove workspace
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Remove the DEMO-1431 workspace?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    This deletes both worktrees and the database copy. The
                    branches stay on GitHub.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep</AlertDialogCancel>
                  <AlertDialogAction variant="destructive">
                    Remove
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button variant="outline" onClick={say("Restarted api")}>
              Show a toast
            </Button>
          </div>
        </div>
      </Section>
    </Group>
  )
}
