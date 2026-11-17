import * as React from "react"
import {
  CopyIcon,
  FolderOpenIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  SquareIcon,
} from "lucide-react"
import { toast } from "sonner"

import type { Tone } from "@/lib/model"
import { ActionBar, type Action } from "@/components/product/action-bar"
import { AttentionCard } from "@/components/product/attention-card"
import { FactList } from "@/components/product/fact-list"
import { LogView } from "@/components/product/log-view"
import {
  FactoryMap,
  type FactoryMapValue,
  type PipelineGroup,
} from "@/components/product/factory-map"
import { Panel, PanelBody, PanelHeader } from "@/components/product/panel"
import { RunStory } from "@/components/product/run-story"
import { ServiceLine } from "@/components/product/service-line"
import { ServiceSummary } from "@/components/product/service-summary"
import { StateMark } from "@/components/product/state-mark"
import { StepList } from "@/components/product/step-list"
import { TicketList } from "@/components/product/ticket-list"
import { Group, Label, Section } from "@/gallery/layout"
import {
  FAILED_STEPS,
  LOG,
  READY_SERVICES,
  SERVICES,
  SINCE,
  STEPS,
  STORY,
  FACTORY_MAP,
  THREAD,
  TICKETS,
} from "@/gallery/sample"

const TONE_LIST: Tone[] = ["run", "ready", "gate", "stop", "idle"]
const PARTS = [
  "Schema and API",
  "Picker UI",
  "Retry after limit",
  "Limit in the UI",
]
const PIPELINES: [
  string,
  FactoryMapValue["pipeline"],
  Pick<FactoryMapValue, "station" | "tone">,
][] = [
  [
    "Product, waiting",
    {
      step: 1,
      parts: [],
      pr: "none",
      history: [
        { phase: "current-state", at: "2026-10-27T09:00:00Z", first: true },
        { phase: "product", at: "2026-10-28T10:00:00Z" },
      ],
    },
    { station: "product", tone: "gate" },
  ],
  [
    "Building, agent working",
    {
      step: 3,
      parts: PARTS,
      pr: "none",
      history: [
        { phase: "technical-plan", at: "2026-10-27T09:00:00Z", first: true },
        { phase: "build", at: "2026-10-29T10:00:00Z" },
      ],
    },
    { station: "build", tone: "run" },
  ],
  [
    "PR open",
    {
      step: 3,
      parts: PARTS,
      pr: "open",
      history: [
        { phase: "build", at: "2026-10-27T09:00:00Z", first: true },
        { phase: "ship", at: "2026-10-29T10:00:00Z" },
      ],
    },
    { station: "delivery", tone: "idle" },
  ],
  [
    "Merged",
    {
      step: 3,
      parts: [],
      pr: "merged",
      history: [
        { phase: "ship", at: "2026-10-27T09:00:00Z", first: true },
        { phase: "done", at: "2026-10-30T10:00:00Z" },
      ],
    },
    { station: "delivery", tone: "ready" },
  ],
]

export function Product() {
  const [selected, setSelected] = React.useState("DEMO-1477")
  const [phase, setPhase] = React.useState<PipelineGroup | null>("build")
  const say = (text: string) => () => toast(text)

  const actions: Action[] = [
    {
      id: "new",
      label: "New ticket workspace",
      group: "Tickets",
      icon: PlusIcon,
      run: say("Sample: new ticket workspace"),
    },
    {
      id: "open",
      label: "Open in Finder",
      group: "Tickets",
      icon: FolderOpenIcon,
      run: say("Sample: open in Finder"),
    },
    {
      id: "copy",
      label: "Copy ticket branch",
      group: "Tickets",
      icon: CopyIcon,
      run: say("Copied branch"),
    },
    {
      id: "start",
      label: "Start services",
      group: "Services",
      icon: PlayIcon,
      run: say("Sample: start services"),
    },
    {
      id: "restart",
      label: "Restart services",
      group: "Services",
      icon: RefreshCwIcon,
      run: say("Sample: restart services"),
    },
    {
      id: "stop",
      label: "Stop services",
      group: "Services",
      icon: SquareIcon,
      unavailable: "No service is running",
      run: say("Sample: stop"),
    },
    {
      id: "deploy",
      label: "Deploy to Cloud Run",
      group: "Deploy",
      unavailable: "Push the branch first",
      run: say("Sample: deploy"),
    },
  ]

  const list = (
    <Panel>
      <PanelBody>
        <TicketList
          tickets={TICKETS.slice(0, 6)}
          selected={selected}
          onSelect={setSelected}
        />
      </PanelBody>
    </Panel>
  )

  return (
    <Group id="product" title="aceticket components">
      <Section
        id="state"
        title="State mark"
        note="Icon, word, and colour together. The tone sets icon and colour; the word can change."
      >
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {TONE_LIST.map((tone) => (
            <StateMark key={tone} tone={tone} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          <StateMark tone="ready" word="Done" />
          <StateMark tone="stop" word="Failed" />
          <StateMark tone="run" word="Starting" />
          <StateMark tone="idle" word="Not started" />
        </div>
      </Section>

      <Section
        id="progress"
        title="Ticket progress"
        note="The meter shows how far along the ticket is. The words carry the station and its state; the returns icon counts send-backs."
      >
        {list}
        <Label className="mt-6">In the 460 px window</Label>
        <div className="w-[460px] max-w-full">{list}</div>
      </Section>

      <Section
        id="factory-map"
        title="Factory map"
        note="The ticket on the factory line: one lane per actor, one row per step. Rows before the recorded stage count as passed. The current stage takes the tone's band. Gates in the You lane take the gate colour when the ticket needs the engineer."
      >
        <div className="grid max-w-3xl gap-8">
          {PIPELINES.map(([label, pipeline, place]) => (
            <div key={label}>
              <Label>{label}</Label>
              <FactoryMap
                map={FACTORY_MAP}
                value={{ ...place, pipeline, sessions: 1 }}
                open={label === "Building, agent working" ? phase : null}
                onToggle={(group) => setPhase(phase === group ? null : group)}
              />
            </div>
          ))}
        </div>
        <Label className="mt-6">In the 460 px window</Label>
        <div className="w-[420px] max-w-full">
          <FactoryMap
            map={FACTORY_MAP}
            value={{
              ...PIPELINES[1][2],
              pipeline: PIPELINES[1][1],
              sessions: 1,
            }}
          />
        </div>
      </Section>

      <Section
        id="services"
        title="Services"
        note="The summary names the worst state first. Actions follow the state. Stop asks in place."
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <ServiceSummary services={SERVICES} />
            <ServiceSummary services={READY_SERVICES} />
          </div>
          <Panel className="max-w-xl">
            <PanelHeader title="Services" count={SERVICES.length} />
            <div className="divide-y">
              {SERVICES.map((service) => (
                <ServiceLine
                  key={service.name}
                  service={service}
                  onRestart={say(`Restarted ${service.name}`)}
                  onStop={say(`Stopped ${service.name}`)}
                />
              ))}
            </div>
          </Panel>
        </div>
      </Section>

      <Section
        id="attention"
        title="Attention"
        note="What waits for the engineer. The answer happens in the T3 thread."
      >
        <div className="grid max-w-xl gap-3">
          <AttentionCard
            kind="gate"
            ticket="DEMO-1482"
            station="build"
            since={SINCE.gate}
            text="Two reviewers agree on the fix. One asks whether old revisions must stay downloadable. Approve, or send it back to Build."
            evidence={[
              { label: "review.md", href: "#review" },
              { label: "Diff, 3 files", href: "#diff" },
            ]}
            threadUrl={THREAD}
          />
          <AttentionCard
            kind="question"
            ticket="DEMO-1455"
            station="product"
            since={SINCE.question}
            text="Should the export include rejected submittals, or only the open and approved ones?"
            threadUrl={THREAD}
          />
        </div>
      </Section>

      <Section
        id="story"
        title="Run story"
        note="Oldest first. Each chapter says what a station did and what it left."
      >
        <Panel className="max-w-2xl p-4">
          <RunStory chapters={STORY} />
        </Panel>
      </Section>

      <Section
        id="steps"
        title="Operation steps"
        note="A local operation that takes time, such as making a workspace. The spinner shows live work."
      >
        <div className="grid max-w-2xl gap-4 md:grid-cols-2">
          <Panel className="p-4">
            <Label>Running</Label>
            <StepList steps={STEPS} />
          </Panel>
          <Panel className="p-4">
            <Label>Failed</Label>
            <StepList steps={FAILED_STEPS} />
          </Panel>
        </div>
      </Section>

      <Section
        id="facts-log"
        title="Facts and log"
        note="Facts use mono for values. The log follows new lines until you scroll up."
      >
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <Panel className="p-4">
            <FactList
              facts={[
                { label: "Ticket", value: "DEMO-1469", mono: true },
                {
                  label: "Branch",
                  value: "feature/demo-1469-firm-filters",
                  mono: true,
                },
                {
                  label: "Database",
                  value: "demo_1469 on :55432",
                  mono: true,
                },
              ]}
            />
          </Panel>
          <LogView title="worker log" lines={LOG} className="h-56" />
        </div>
      </Section>

      <Section
        id="actions"
        title="Action bar"
        note="One main action in ink, up to three frequent ones, and every action in the command menu."
      >
        <ActionBar
          main={actions[0]}
          frequent={[actions[3], actions[5]]}
          all={actions}
        />
      </Section>
    </Group>
  )
}
