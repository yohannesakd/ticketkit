---
colors:
  canvas-light: "#F7F8F9"
  raised-light: "#FFFFFF"
  sunken-light: "#EEF0F2"
  selected-light: "#E4E9F1"
  line-light: "#E3E6E9"
  line-strong-light: "#7A838C"
  ink-light: "#171A1E"
  ink-2-light: "#4F5862"
  ink-3-light: "#59626C"
  run-light: "#2456C8"
  run-soft-light: "#E3EAFA"
  ready-light: "#136B42"
  ready-soft-light: "#E0F1E8"
  gate-light: "#8A5A00"
  gate-mark-light: "#B07A0A"
  gate-soft-light: "#FBEFD5"
  stop-light: "#B42A20"
  stop-soft-light: "#FBE6E3"
  canvas-dark: "#111316"
  raised-dark: "#181B1F"
  sunken-dark: "#0C0E10"
  selected-dark: "#222831"
  line-dark: "#262B31"
  line-strong-dark: "#5D6671"
  ink-dark: "#E6E9EC"
  ink-2-dark: "#A2AAB3"
  ink-3-dark: "#8B949E"
  run-dark: "#7EA2F7"
  run-soft-dark: "#18233A"
  ready-dark: "#4CC38A"
  ready-soft-dark: "#13271D"
  gate-dark: "#E5B24A"
  gate-mark-dark: "#E5B24A"
  gate-soft-dark: "#2A2213"
  stop-dark: "#FF8A80"
  stop-soft-dark: "#2C1817"
rounded:
  sm: 3.6px
  md: 4.8px
  lg: 6px
  xl: 8.4px
typography:
  title:
    {
      fontFamily: "Schibsted Grotesk Variable",
      fontSize: 20px,
      lineHeight: 28px,
      fontWeight: 600,
      letterSpacing: -0.01em,
    }
  heading:
    {
      fontFamily: "Schibsted Grotesk Variable",
      fontSize: 14px,
      lineHeight: 20px,
      fontWeight: 600,
    }
  body:
    {
      fontFamily: "Schibsted Grotesk Variable",
      fontSize: 13px,
      lineHeight: 20px,
      fontWeight: 400,
    }
  small:
    {
      fontFamily: "Schibsted Grotesk Variable",
      fontSize: 12px,
      lineHeight: 16px,
      fontWeight: 400,
    }
  label:
    {
      fontFamily: "Schibsted Grotesk Variable",
      fontSize: 11px,
      lineHeight: 16px,
      fontWeight: 500,
    }
  mono:
    {
      fontFamily: "Geist Mono Variable",
      fontSize: 12px,
      lineHeight: 16px,
      fontFeature: tnum,
    }
controls:
  heights: [32px, 28px, 24px, 20px]
  touch-target: 44px
motion:
  preset: reduced
  max-duration: 150ms
  easing: cubic-bezier(0.2, 0.8, 0.2, 1)
---

# ticketkit design record

This record defines the look and the components of the ticketkit dashboard. `src/index.css` holds the tokens. `src/App.tsx` and `src/gallery/` are the gallery. It shows the foundations, every component and state, and screen drafts, in both themes. Rule IDs such as LK-07 refer to `~/code/design-taste/taste/README.md`.

## Subject

ticketkit is a local workbench for one engineer. The engineer watches tickets move through the agent stations, keeps local services running, and steps in when a station waits for a decision. It runs in a small window (460 by 420 px, always on top) and in a full browser tab.

The harness does the work. T3 and the workflow skills run the agents. ticketkit shows the state and copies the registered thread ID. It does not answer agents, approve gates, or send work back. Those actions happen in T3.

## Principles

- **State first.** The first read of any screen answers: what runs, what waits for me, what failed. (IN-01, IN-05)
- **One main action.** Ink marks the one main action on a surface. All other buttons are neutral. Rare actions live in the command menu, not in a grid. (LK-04, IX-01)
- **Colour never works alone.** Each state has an icon, a word, and a colour. (AC-05, LK-16)
- **Quiet surfaces.** Use tone and space before borders. Cards rest on a soft hairline shadow; floating layers lift higher. (LK-07, LK-14)
- **Data reads as data.** IDs, ports, branches, paths, and times use Geist Mono with tabular figures. (LK-18, PR-03)
- **Readable when unavailable.** Unavailable controls keep 4.5:1 contrast and say why. (ST-01, AC-01)

## Colour

Surfaces are cool neutrals. The light canvas is near white, so white cards stand out by their shadow. Cream and beige are not used (LK-11).

| Token                                        | Use                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| `canvas`                                     | Window background                                                                    |
| `raised`                                     | Panels, popovers, inputs                                                             |
| `sunken`                                     | Hover, quiet fills, keycaps, unavailable buttons                                     |
| `selected`                                   | The selected row                                                                     |
| `line`                                       | Dividers                                                                             |
| `line-strong`                                | Input edges and non-text marks (3:1 on every surface)                                |
| `ink`, `ink-2`, `ink-3`                      | Main text and the main action; secondary text; times, placeholders, unavailable text |
| `run`                                        | Agents work. Also links and the focus ring                                           |
| `ready`                                      | Service ready, station done                                                          |
| `gate`                                       | Waits for the engineer. `gate-mark` draws non-text marks                             |
| `stop`                                       | Stopped or failed                                                                    |
| `scrim`                                      | The backdrop behind a modal                                                          |
| `code-string`, `code-number`, `code-literal` | Values in code blocks only. Keys use `ink` and punctuation uses `ink-3`              |

Each state colour has a `-soft` background. Every text pair passes 4.5:1 in both themes, checked with a script on 2026-10-28 and again after the lighter canvas. The code colours pass 5.6:1 or more on `canvas`, where code blocks sit.

The shadcn names (`primary`, `muted`, `accent`, `destructive`, and others) map onto these tokens in `index.css`. New code uses the ticketkit names. `primary` is `ink`, so the default button is the main action.

## Type

| Role           | Size           | Use                                       |
| -------------- | -------------- | ----------------------------------------- |
| `text-title`   | 20/28 semibold | One per view                              |
| `text-heading` | 14/20 semibold | Section and card headings                 |
| `text-body`    | 13/20          | Default text                              |
| `text-small`   | 12/16          | Secondary text, mono data, state words    |
| `text-label`   | 11/16 medium   | Tags, keycaps. Nothing is smaller (AC-02) |

`src/lib/utils.ts` registers these names with `cn`, so `text-label` merges as a size and not as a colour. Add new size names there.

UI text uses sentence case and no em dash (WD-01, WD-07).

## Space, shape, and controls

- Spacing uses five steps of the 4 px scale (SP-01):

  | px  | Use                                |
  | --- | ---------------------------------- |
  | 4   | Inside a control: icon and label   |
  | 8   | Related items: a mark and its word |
  | 12  | Columns in a row; panel padding    |
  | 16  | Between panels                     |
  | 32  | Between page sections              |

- Radius: `rounded-sm` for tags, `rounded-md` (6 px) for controls, `rounded-lg` for floating layers, `rounded-xl` (10 px) for cards, `rounded-full` for switches and avatars.
- Layers: canvas; card (`bg-raised`, `shadow-card`, `shadow-card-hover` on hover); floating (`shadow-pop`); modal (the `scrim`, then a floating layer). Outline buttons are white with `shadow-card`.
- Icons are Lucide at stroke 2. Use 12 px in tags, 14 px in state marks and 24 or 28 px controls, and 16 px in 32 px buttons, banners, and headings. An icon-only button always has a name and a tooltip.
- The full tab shows list and detail side by side from 48rem of its own width. Below that, it shows one pane; a row opens the detail, and All tickets returns to the list. Header labels shorten below 42rem.
- Control heights are 32, 28 (default), 24, and 20 px. With a coarse pointer, `index.css` extends each control's hit area to 44 px without changing its layout (IN-06).

## Motion

The motion matches affectUI 1:1. Each component keeps the properties, durations, delays, and curves of its affectUI original. Only the colours come from this system.

- The main curve is `ease-out`, `cubic-bezier(0.22, 1, 0.36, 1)`. `--ease-glide` moves the segmented indicator. `--ease-overshoot` lets small marks pass their size and settle.
- Hover and colour changes take 90 to 160 ms, as in the original.
- `animate-enter` and `animate-exit` take their distance, scale, blur, duration, and delay from `--enter-*` and `--exit-*` values on the element. These values apply to that element only; children do not take them. Entrances take 200 to 640 ms. The keyframes are `ace-enter` and `ace-exit`, so menus and dialogs keep the slide and zoom of `tw-animate-css`.
- `Fold` opens and closes content by height in 320 to 460 ms. Closed content stays in the page but is inert, so it is out of the focus order.
- Marks pop (`animate-bounce`, or `animate-enter` from a small scale), checks draw (`animate-draw`), numbers roll, and a bar that fills gets one `animate-shine`.
- Changed content does not jump. The copy icon, the plan text (`DocumentText`), and version numbers crossfade: the old copy fades out under the new one. The working pill label rolls up and out as the next one rolls in. A loading button dims its label and moves a band of full colour across it.
- Press feedback scales the control from 0.9 to 0.98. Nothing moves sideways on press.
- Work in progress may loop: spinners, the spokes, and the moving band (`animate-shimmer`). Nothing else loops.
- Durations stay under 1200 ms, except loops. There is no `transition: all` and no ease-in (MO-05, MO-07, MO-09).

Reduced motion removes transitions and delays and plays each animation once at its end state. Loops stop.

## Components

### Base layer

`src/components/ui` holds shadcn components on Base UI, style `base-mira`. They were changed from the shadcn defaults:

- Named transition properties replace `transition-all`.
- The button no longer moves down on press.
- Text at 10 px is 11 px (`text-label`).
- Unavailable states use `ink-3` text, not 50% opacity.
- Floating layers use `shadow-pop` and no ring.
- Dialog backdrops use `scrim` with no blur.
- The toaster follows the app theme provider.
- `Button` has `loading`. A spinner replaces the start icon. The button stays focusable, sets `aria-busy`, and ignores clicks.
- Menu radio items stay open after a choice unless they set `closeOnClick`. Set it when one choice ends the task.

When `shadcn add` brings a new component, apply the same changes before use.

### Product layer

`src/components/product` holds the ticketkit components. Screens use these first.

| Component                     | Purpose                                                                                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `StateMark`                   | Icon, word, and colour for one tone: run, ready, gate, stop, idle                                                                                                          |
| `TicketRow`                   | One ticket: ID, title, progress meter, station, state, returns, age, link to T3. Stacks into two lines below 640 px of container width                                     |
| `TicketList`                  | Ticket rows                                                                                                                                                                |
| `ProgressMeter`               | Seven segments that show how far along a ticket is. Passed stations use `ready`; the current one uses its tone. Words or a label carry the state                           |
| `TicketHeader`                | ID to copy, title, station, state, age, and Open in T3                                                                                                                     |
| `ServiceSummary`              | All services in one line. Names the worst state first                                                                                                                      |
| `ServiceLine`                 | One local service: name, optional port, state, and the actions its state allows. Optional action and detail slots preserve caller contracts.                               |
| `RowAction`                   | An icon button with a name and a tooltip                                                                                                                                   |
| `InlineConfirm`               | Replaces a control with a question for reversible risky actions. Escape cancels                                                                                            |
| `ActionBar`                   | The main action, up to three frequent actions, and the command menu (Command K) with every action                                                                          |
| `AttentionCard`               | A gate or agent question that waits for the engineer, with a link to decide in T3                                                                                          |
| `RunStory`                    | The run as chapters, oldest first, with evidence links and returns                                                                                                         |
| `FactList`                    | Label and value pairs                                                                                                                                                      |
| `LogView`                     | A log that follows new lines until the reader scrolls up                                                                                                                   |
| `StepList`                    | The steps of a local operation that takes time                                                                                                                             |
| `Banner`                      | A state message across a view, with an optional action. The action moves under the text when space is short                                                                |
| `Panel`                       | A card with an optional header and count                                                                                                                                   |
| `ViewState`                   | Loading, empty, error, and offline content for a view                                                                                                                      |
| `FilterBar`                   | Search, a segmented control with counts, and room for more controls                                                                                                        |
| `CopyValue`, `CopyButton`     | A mono value with a copy button; the button alone                                                                                                                          |
| `CallCard`, `CallGroup`       | An agent tool call or local command that opens to its arguments, result, and error. A failed call opens by itself and can offer Retry. The group folds calls into one line |
| `CodeBlock`                   | JSON or text with colour for values, copy, and Show all for long values                                                                                                    |
| `WorkingPill`                 | What a local operation does now, with a spoke spinner and a moving band, then a drawn check and the total time                                                             |
| `Checklist`                   | Steps to tick off, with a bar that turns `ready` when all are done                                                                                                         |
| `DecisionList`                | Local decisions with two answers each. An answer folds away and opens the next decision. Station gates stay in T3                                                          |
| `Suggestion`                  | One suggested local action, a signal of how sure it is, alternatives, and accept with undo                                                                                 |
| `NoticeStack`                 | Notices that do not describe live state, stacked. Dismiss the front one to read the next                                                                                   |
| `ChangeList`                  | What changed in a period, with a mark for better, worse, or neither                                                                                                        |
| `DetailFold`                  | One status line that opens to its steps. The run story uses it through `Chapter.steps`                                                                                     |
| `TipsPanel`                   | First-run tips with one action each                                                                                                                                        |
| `SegmentedControl`            | One choice from a few options: buttons, tray, or underline tabs. Arrow keys, drag to choose, and side scroll                                                               |
| `FilterMenu`                  | Filters in folding groups, chips that fit one line, and arrow-key control                                                                                                  |
| `AppMenu`                     | The engineer's menu from the header: who is signed in, app actions, and the next setup step                                                                                |
| `TicketNotes`                 | Local notes on a ticket between agent journal entries. Notes never go to an agent                                                                                          |
| `DocumentActions`             | Copy, versions, and Open in T3 under a plan or a review                                                                                                                    |
| `RelativeTime`, `NowProvider` | Ages that update every 30 seconds, with the full time in the title                                                                                                         |
| `ShortcutList`                | Keyboard shortcuts with their keys                                                                                                                                         |

`src/lib/model.ts` holds the shapes these components read. `src/lib/time.ts` formats ages (now, 4m, 2h, 3d, then 28 Oct), 24-hour clock times, and durations (`formatDuration`: 340ms, 2.4s, 1m 05s, 2h 03m). The data will come from `ticketkit status --json` and the ticket journal.

### Adapted from affectUI

The components from `CallCard` to `DocumentActions` in the table follow [affectUI](https://github.com/flohoeller/affectui) by Florian Höller (MIT License, © 2026 Florian Höller). They keep the layout, states, keyboard behaviour, and timing of the originals. The code is new; no affectUI file is copied.

They were changed to fit this system:

- Tokens replace the original colours. State colours mark state only, so the original blue check is `ready`.
- Cards, shadows, radii, and motion match the originals. See Space, shape, and controls, and Motion.
- Labels are sentence case at `text-small`, not upper case.
- The notice stack keeps only the orbit art, in the line colour with one `run` dot. The demo autoplay is gone.
- Closed panels are inert, so the focus order stays short. Focus moves to the next item after a decision or a dismiss.
- Signal bars have a word next to them.
- Decisions are local only. Gates and agent questions stay in T3.
- `AppMenu` is Profile Menu on our dropdown menu. `TicketNotes` is Comment Thread; the assistant reply became a journal entry. `DocumentActions` is Message Actions with copy, versions, and open only.

Not adapted:

- Reaction Bar: ticketkit has no social reactions.
- Email Draft: ticketkit sends no email.
- OTP Input: ticketkit has no one-time codes.
- Votes, regenerate, and read aloud in Message Actions: they would steer the agent. ticketkit only observes and links to T3.

## Runtime dashboard

The dashboard entry is `/`. The gallery stays at `/gallery.html`.
The dashboard shows a fact only when the engineer needs it now. Everything else opens on demand.
The header holds search, the pin, and a warning only when the runtime, inspection, or a shared dependency fails.
In the desktop window the header moves the window. Its controls use `-webkit-app-region: no-drag`.
Each row shows the factory state icon, the ID, the title, the station meter, and one service mark.
The service mark is a ready dot when a service runs, a stop icon on failure, and a ring while starting or external. Stopped services draw nothing.
Station and service words stay in the row tooltips and accessible names.
The factory reads existing ticket records and live worker facts. It does not control agents.
Tickets with a recorded dependency, an open worker request, or a user step appear first, under Needs you.
The same order drives list selection and arrow keys. Tickets from an older daemon keep the service dashboard.

The pane header shows the ID, a state pill in the tone's soft colour, the title, the main action, All actions, and icon links.
Under the services, the factory shows the factory map, PR links, and one sentence: Waiting on when set, otherwise Next.
The map has five lanes (You, Manager, Worker, Reviewers, Tools) and one row per workflow step, from the ticket to cleanup.
Each row belongs to one stage: Workspace, Current state, Product, Technical plan, Build and verify, PR and CI, Merged, or Closed.
The recorded station and pipeline place the ticket in one stage. Rows before it count as passed, in the same sense as the station list; no record proves each gate on its own.
Passed boxes are solid and sunken with a check. Current boxes take a solid border, and their rows take the tone's soft band. Later boxes are dashed.
A gate box in the You lane takes the gate colour when the ticket needs the engineer. Build parts and registered sessions appear as box notes.
Below 34 rem the map wraps box titles and hides notes and checks. Plain box tooltips keep the full text.
A box with recorded facts is a button. It opens a popover with the state, the note, the facts, and at most a few actions from All actions.
Examples: the plan text, build parts, verified checks, service states, deploys, PR links, and worker sessions with Copy thread ID.
Activity buttons in a popover close it and open the matching drawer. Boxes with no recorded facts, such as the reduce steps, stay plain.
The heading line names the stage, the tone word, and the date the runtime saw the ticket enter it.
Plan, Build, and Ship each open one drawer under the map: the phase records, then agent activity from T3.
Activity shows agent time, nonzero counts, and the newest eight agent runs. It is read on open and every 15 s while open.
Approximate phase times say their source. Unknown phase times say that the activity shows under Build.
An older runtime without a pipeline places the map from the station alone.
A worker appears there only while it works or waits for the engineer, with Copy thread ID.
Details opens the full record: process IDs, stations, all original fields, rules, workers, and documents.
Copy thread ID copies the registered identifier. The runtime does not construct T3 links.
The ticket source, PRs, and ticket document links use their recorded URLs.
The factory appears below local services. The main action and service controls keep their existing positions.

The runtime list sits beside the ticket pane from 620 px wide.
Below 620 px, the list sits above the pane. Both panels scroll inside the window.
The shadcn resizable separator changes list width or height. Width stays between 220 px and half the window.
The narrow list keeps 184 px. The pane keeps at least 160 px, so the main action stays visible at 460×460.
Local storage keeps each layout separately. Double-click resets its default. Focused arrow keys resize the separator.
The separator uses token colours, a run focus ring, and 120 ms colour feedback. It does not move on press.
Shift Tab from the first pane action focuses the separator. Search Tab still opens the main action.
Its resize region uses `-webkit-app-region: no-drag`. Other search and pane shortcuts keep their current behavior.
The main action sits above the facts, beside All actions.
Each service line carries its role's open, log, start or restart, and stop controls.
A main action appears once in the pane. It also stays in the complete command menu.
The ticket source, notes, and docs are icon actions beside All actions. The deploy section appears once a deploy exists; deploy sits on its row.
A service failure shows its message on its service line. Explanatory banners and the key hint footer are not used.
Refresh, archived tickets, prune, and the database actions live in the command menu.
Start dependencies runs at once. Stop dependencies asks for confirmation, because every ticket service uses them.
The `<label> down` warning has a Start button beside it. The archived view shows Show active at the top of the list.
Other ticket actions use the command menu. Danger actions keep their stop colour.
Arrow keys move between visible pane controls. The command menu keeps the complete action order.
At 460×460, 24 px ticket rows and a 184 px minimum list section show at least three complete rows.
The Needs you label stays visible in `gate`. A divider separates the other tickets, which keep their group name for assistive technology.
This preserves the current 720×460 desktop flow.

The runtime follows the system theme. The gallery keeps its manual theme controls.
Production assets must work with the daemon's Content Security Policy.
Stylesheets, scripts, and fonts use the same origin. Components must not insert style elements in the runtime.

## Adding to the system

1. Look for a product component that fits. Then look for a base component.
2. Style only with tokens. Do not use raw colours or shadcn names in new code.
3. Add the component and each of its states to the gallery, with sample data marked as sample data.
4. Run `npm run build` and `npm run lint`. Check the gallery in both themes and at 460 px and 583 px wide.

`npm run lint` also runs `scripts/check-design.mjs`. It fails on raw palette colours, hex colours in components, type sizes outside the roles, `transition-all`, ease-in, durations of 1200 ms or more, opacity for unavailable states, Tailwind shadows in place of `shadow-card` and `shadow-pop`, radii above `rounded-xl`, sideways movement on press, shadcn colour names outside `components/ui`, and em dashes in UI text.

## Writing

- Sentence case. Short literal words. No em dash.
- Buttons start with a verb: Open in T3, Restart api, Copy branch.
- Errors say what happened, then what to do.
- A confirm repeats the verb: Stop api? Stop. Keep.
- State words: Running and Starting (run); Ready and Done (ready); Needs you (gate); Stopped, Failed, and Changes asked (stop); Off, Not started, and Idle (idle).

## Factory stations

The station order is settled against the ticket workflow:
Workspace, Current state, Product, Technical plan, Build and verify, Delivery, Close.
Current state, Product, and Technical plan correspond to workflow phases 1, 2, and 3.
Build and verify and Delivery divide phase 4. The manager owns Close.

Derivation uses the first matching rule, in this order:

1. An archived runtime record or an explicit closed status selects Close.
2. A merged status selects Delivery. An initial delivered sentence followed by Merged also matches.
3. A delivered, PR open, phase 4 delivered or complete, done, or complete status selects Delivery.
4. A locked or settled implementation plan selects Build and verify.
5. A locked or settled product state selects Technical plan.
6. A prepared, investigating, or current-state status selects Current state.
7. A draft product state selects Product. Template alternatives do not count as a draft state.
8. A workspace manifest without progress or planning fields selects Workspace.
9. Other records select Unknown. The original fields remain visible.

Earlier stations count as passed by this rule order. They do not claim independently verified historical gates.
A Waiting on value other than none takes precedence over an open T3 request. Either signal gives Needs you.
An active turn gives Working. A blocked status or the latest failed turn gives Stopped.
After those signals, a Status for user review, decision, or approval gives Needs you. A Next field that names a user step does the same.
Merged, done, complete, and closed records give Done when no stronger signal applies. Other records give Idle.
Archived or deleted threads keep their facts but do not supply live signals.
The runtime README records the exact rule identifiers, limits, and source states.

## Open decisions

- The run story shows "Changes asked" as a stop. A separate tone for "sent back" is possible if returns become frequent.
