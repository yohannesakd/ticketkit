import * as React from "react"
import {
  CircleCheckIcon,
  CopyIcon,
  HandIcon,
  RefreshCwIcon,
} from "lucide-react"

import { TONES } from "@/components/product/state-mark"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { Group, Label, Section, Swatch } from "@/gallery/layout"

const COLOURS: { group: string; tokens: [string, string][] }[] = [
  {
    group: "Surfaces and lines",
    tokens: [
      ["canvas", "Window background"],
      ["raised", "Panels, popovers, inputs"],
      ["sunken", "Hover, quiet fills, unavailable controls"],
      ["selected", "The selected row"],
      ["line", "Dividers and panel edges"],
      ["line-strong", "Input edges and non-text marks"],
    ],
  },
  {
    group: "Text",
    tokens: [
      ["ink", "Main text and the main action"],
      ["ink-2", "Secondary text, labels"],
      ["ink-3", "Ages, placeholders, unavailable text"],
    ],
  },
  {
    group: "States, with their soft fills",
    tokens: [
      ["run", "Agents work. Also links and focus"],
      ["ready", "Service ready, station done"],
      ["gate", "Waits for the engineer"],
      ["stop", "Stopped or failed"],
    ],
  },
]

const TYPE_ROLES = [
  [
    "text-title",
    "20/28 semibold",
    "text-title font-semibold",
    "Spec sheet upload keeps the old revision",
  ],
  [
    "text-heading",
    "14/20 semibold",
    "text-heading font-semibold",
    "Review needs your decision",
  ],
  [
    "text-body",
    "13/20",
    "text-body",
    "The reviewer found that clearing all filters leaves an empty query string.",
  ],
  ["text-small", "12/16", "text-small", "Waiting for api"],
  ["text-label", "11/16 medium", "text-label font-medium", "Tags and keycaps"],
  [
    "font-mono",
    "12/16 tabular",
    "font-mono text-small",
    "DEMO-1477  :8040  10:42  feature/demo-1477-search-rank",
  ],
] as const

const SPACE = [
  ["4", "gap-1", "Inside a control: icon and label"],
  ["8", "gap-2", "Related items: a mark and its word"],
  ["12", "gap-3, p-3", "Columns in a row; panel padding"],
  ["16", "gap-4", "Between panels"],
  ["32", "py-8", "Between page sections"],
] as const

const WORDS: { tone: keyof typeof TONES; words: string }[] = [
  { tone: "run", words: "Running, Starting" },
  { tone: "ready", words: "Ready, Done" },
  { tone: "gate", words: "Needs you" },
  { tone: "stop", words: "Stopped, Failed, Changes asked" },
  { tone: "idle", words: "Off, Not started, Idle" },
]

export function Foundations({ theme }: { theme: string }) {
  return (
    <Group id="foundations" title="Foundations">
      <Section
        id="colour"
        title="Colour"
        note="Read from the live theme. A state colour always comes with an icon and a word."
      >
        <div className="grid gap-6 md:grid-cols-3">
          {COLOURS.map(({ group, tokens }) => (
            <div key={group}>
              <Label>{group}</Label>
              <ul className="flex flex-col gap-2">
                {tokens.map(([name, role]) => (
                  <Swatch key={name} name={name} role={role} theme={theme} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="type"
        title="Type"
        note="Five roles and one mono style. Nothing functional is smaller than 11 px."
      >
        <dl className="grid grid-cols-[9rem_minmax(0,1fr)] items-baseline gap-x-6 gap-y-3">
          {TYPE_ROLES.map(([role, spec, className, sample]) => (
            <React.Fragment key={role}>
              <dt className="text-small text-ink-2">
                <span className="block font-mono text-ink">{role}</span>
                {spec}
              </dt>
              <dd className={className}>{sample}</dd>
            </React.Fragment>
          ))}
        </dl>
      </Section>

      <Section
        id="icons"
        title="Icons"
        note="Lucide, stroke 2. The size follows the text or control next to it."
      >
        <div className="flex flex-wrap items-end gap-8">
          <div className="flex flex-col gap-2">
            <Label className="mb-0">12 px, size-3</Label>
            <Badge variant="ready">
              <CircleCheckIcon aria-hidden />
              Ready
            </Badge>
            <span className="text-small text-ink-2">Tags, counts</span>
          </div>
          <div className="flex flex-col gap-2">
            <Label className="mb-0">14 px, size-3.5</Label>
            <span className="inline-flex items-center gap-1 text-small font-medium text-gate">
              <HandIcon aria-hidden className="size-3.5" />
              Needs you
            </span>
            <span className="text-small text-ink-2">
              State marks, 24 and 28 px controls
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <Label className="mb-0">16 px, size-4</Label>
            <Button size="lg">
              <RefreshCwIcon aria-hidden data-icon="inline-start" />
              Restart
            </Button>
            <span className="text-small text-ink-2">
              32 px buttons, banners, headings
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <Label className="mb-0">Icon-only</Label>
            <Button variant="ghost" size="icon-sm" aria-label="Copy branch">
              <CopyIcon aria-hidden />
            </Button>
            <span className="text-small text-ink-2">
              Always a name and a tooltip
            </span>
          </div>
        </div>
      </Section>

      <Section
        id="space"
        title="Space"
        note="The 4 px scale, used in these five steps only."
      >
        <dl className="grid grid-cols-[3rem_6rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2">
          {SPACE.map(([px, classes, use]) => (
            <React.Fragment key={px}>
              <dt className="font-mono text-small">{px}</dt>
              <dd>
                <span
                  className="block h-3 rounded-sm bg-run"
                  style={{ width: `${px}px` }}
                />
              </dd>
              <dd className="text-ink-2">
                <span className="font-mono text-small text-ink">{classes}</span>{" "}
                {use}
              </dd>
            </React.Fragment>
          ))}
        </dl>
      </Section>

      <Section
        id="layers"
        title="Shape and layers"
        note="Four layers. Each has one radius and one edge."
      >
        <div className="grid gap-4 sm:grid-cols-4">
          <Layer name="Canvas" spec="No edge" className="bg-canvas" />
          <Layer
            name="Panel"
            spec="rounded-xl, shadow-card"
            className="rounded-xl bg-raised shadow-card"
          />
          <Layer
            name="Floating"
            spec="rounded-lg, shadow-pop"
            className="bg-raised shadow-pop"
          />
          <Layer
            name="Modal"
            spec="Scrim, then a floating layer"
            className="bg-scrim"
          />
        </div>
        <p className="mt-3 text-small text-ink-2">
          Controls use rounded-md, tags rounded-sm, and switches rounded-full.
        </p>
      </Section>

      <Section
        id="motion"
        title="Motion"
        note="The motion of affectUI, with its curves and timings. Press feedback scales."
      >
        <ul className="grid max-w-2xl gap-1 text-ink-2">
          <li>Hover and colour changes take 90 to 160 ms.</li>
          <li>
            New content enters in 200 to 640 ms, from a little lower and a light
            blur. Each component keeps its own values.
          </li>
          <li>Folds open and close by height in 320 to 460 ms.</li>
          <li>
            Marks pop, checks draw, numbers roll, and indicators slide to their
            target.
          </li>
          <li>
            Only work in progress loops: spinners and the moving band on a
            label.
          </li>
          <li>Reduced motion removes transitions and stops every loop.</li>
        </ul>
      </Section>

      <Section
        id="writing"
        title="Writing"
        note="Sentence case. Short literal words. No em dash."
      >
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <Label>State words</Label>
            <ul className="flex flex-col gap-1.5">
              {WORDS.map(({ tone, words }) => {
                const { icon: Icon, text } = TONES[tone]
                return (
                  <li key={tone} className="flex items-center gap-2">
                    <Icon aria-hidden className={`size-3.5 ${text}`} />
                    <span className="w-14 font-mono text-small text-ink-3">
                      {tone}
                    </span>
                    <span>{words}</span>
                  </li>
                )
              })}
            </ul>
          </div>
          <div>
            <Label>Rules</Label>
            <ul className="flex flex-col gap-1.5 text-ink-2">
              <li>
                Buttons start with a verb: Open in T3, Restart api, Copy branch.
              </li>
              <li>
                Errors say what happened, then what to do: Port 8040 is in use.
                Choose another port.
              </li>
              <li>
                Ages read 4m, 2h, 3d, then 28 Oct. Clock times use 24 hours.
              </li>
              <li>
                IDs, ports, branches, and paths use mono and can be copied.
              </li>
              <li>A confirm repeats the verb: Stop api? Stop. Keep.</li>
            </ul>
          </div>
        </div>
      </Section>
      <Section
        id="resizable"
        title="Resizable panels"
        note="Drag the divider or use its arrow keys. Double-click restores the default."
      >
        <div className="h-32 overflow-hidden rounded-md bg-raised shadow-card">
          <ResizablePanelGroup disableCursor>
            <ResizablePanel defaultSize="35%" minSize="20%">
              <div className="p-3 text-ink-2">Sample ticket list</div>
            </ResizablePanel>
            <ResizableHandle withHandle aria-label="Sample ticket list width" />
            <ResizablePanel minSize="30%">
              <div className="p-3 text-ink-2">Sample ticket details</div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      </Section>
    </Group>
  )
}

function Layer({
  name,
  spec,
  className,
}: {
  name: string
  spec: string
  className: string
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className={`h-20 rounded-lg ${className}`} />
      <div>
        <span className="font-medium">{name}</span>
        <span className="block text-small text-ink-2">{spec}</span>
      </div>
    </div>
  )
}
