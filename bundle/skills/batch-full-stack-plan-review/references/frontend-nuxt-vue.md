# Nuxt and Vue plan rubric

Use these as suggested questions under the shared review contract's scope fence
and blocker bar. Check only paths directly changed or broken by the plan. Do not
audit untouched code or block on rare retryable errors or minor UI/order races.

Read actual package/lockfile versions and reached repository guidance before
using framework assumptions. Inspect existing components, composables, stores,
routes, generated clients, and design primitives the plan proposes to use.
Do not impose a different API style, directory shape, or generic framework
preference on an established application.

Review the proposed user experience and the contracts needed to implement it.
Plans need concrete decisions where semantics, state, ownership, or layout
change behavior; they need not contain final templates or every class name.
Check existing markup and components to determine what those decisions entail.

## 1. Route, rendering, and runtime context

- Trace route, page, layout, middleware, params/query, navigation, redirects,
  and return paths. Does the plan preserve unchanged entry points and shared
  or read-only routes? Client guards cannot replace backend authorization.
- Establish server-side rendering (SSR), client rendering, or hybrid behavior
  from current configuration. What initial HTML, SEO, and interaction must
  remain? Do not infer SSR merely because the project uses Nuxt.
- Check planned browser APIs, time, randomness, locale, storage, viewport
  measurements, and third-party instances for server safety. Hydration,
  attaching client behavior to server HTML, needs consistent data, locale,
  identity, and environment on both sides.
- Is `ClientOnly` necessary, and what happens to fallback content, semantics,
  and accessibility? Does a simpler existing server-safe path meet the need?
- When only params or query change, will reuse refresh or reset state? Trace
  existing `NuxtPage`, layouts, links, transitions, teleports, and error
  boundaries where their lifecycle affects the proposal.

## 2. Data fetching and API contracts

- Trace component/composable to method, endpoint, params, headers, body,
  generated types, response mapping, errors, and backend enforcement. Does
  the plan add an endpoint or field for data already available or static
  presentation data with no server-owned meaning?
- Does it reuse the established fetching abstraction? For SSR/hybrid initial
  data, check the actual `useFetch`/`useAsyncData` or equivalent request path;
  event-driven mutations may need a different existing client path.
- Does awaiting intentionally block navigation? If work is lazy or nonblocking,
  define visible pending behavior and when data becomes safe to read.
- Check cache keys and reactive params across route, identity, tenant, filter,
  and selected resource. Which changes refresh, invalidate, cancel, or reject
  late responses? A broad reload may be avoidable when a narrower existing
  state update proves the correct outcome.
- Verify SSR cookies, headers, and request identity through actual adapters.
  Do not assume browser authorization automatically reaches a server request.
- Compare DTOs, generated types, contract helpers, nullability, empty lists,
  status meanings, validation, denied/missing results, and failures. If types
  must change, name generation/check steps and all consumers for later
  implementation; do not generate files during review.
- Keep view-only formatting and derivation near presentation when authoritative
  data suffices. Keep eligibility, authorization, tenant scope, integrity, and
  security-sensitive calculations enforceable for every backend caller.

## 3. State and reactivity

- Name the source of truth for each value. Are labels, selection, visibility,
  filters, or counts derived, or duplicated as independent mutable state?
- Does the proposal use local state, shared state, or persistence for an actual
  lifecycle need? Inspect current store persistence before adding temporary
  choices. Define initialization, reset, invalidation, and disposal across
  user, tenant, brand, project, route, and modal changes.
- Check whether planned refs, reactive objects, computed values, and watchers
  fit current patterns. Consider reactive destructuring, shallow/deep tracking,
  proxy identity, array mutation, and dynamic components where reached.
- Keep computed values and template derivation free of mutation and I/O. Does
  repeated expensive work need stable derivation, or would caching add more
  state than the real workload warrants?
- Name timer/listener/subscription cleanup, request cancellation, and handling
  of non-cancellable late results. Are hooks/watchers registered in a lifecycle
  context that will actually run?
- Check request isolation for SSR state and safe serialization. A module-level
  singleton cannot hold per-user state merely because a client prototype works.

## 4. Components, reuse, and data flow

- Name each proposed component's responsibility: route composition, feature,
  presentation, form, list/item, overlay, or shared primitive. Search existing
  equivalents and read their contract and side effects before accepting reuse.
- Reuse or extend when responsibility, lifecycle, permissions, persistence,
  and failure behavior fit. Similar markup is insufficient; an existing
  chooser that writes saved data may not fit a temporary selection flow.
- Keep a coherent single-use implementation local when extraction would only
  forward props/events. Split for a real independent responsibility, state,
  lifecycle, accessibility contract, reuse, or proving boundary. Do not set
  component-count, line-count, or CRUD-shape requirements.
- Are props read-only and typed, events explicit, and `v-model` bindings real
  two-way contracts with deliberate modifiers/update behavior? Avoid duplicated
  parent/child ownership of the same state.
- Use typed component refs with a narrow exposed API only when props/events
  cannot express the interaction. Keep provide/inject mutation with the
  provider or explicit actions; check typed keys and provider absence where
  that is actually reachable.
- Do composables own reusable state/lifecycle while pure formatting remains a
  utility? Can readers identify returned state/actions, cleanup, and requests?
- Inspect slots and fallthrough attributes: which element receives classes,
  IDs, ARIA attributes, and listeners? Would removing a wrapper break that
  contract? Do not impose `inheritAttrs: false` without a concrete need.
- Check lazy, auto-imported, client/server-only, and dynamic component choices
  against the repository's version, Nuxt config, and build behavior.

## 5. Templates, DOM, wrappers, and classes

The rendered document tree (DOM) is a contract. Audit the current structure and
the proposed changes, including reused components' actual output.

- Use semantic elements suited to the behavior: actions/buttons,
  navigation/links, headings, lists, labels, landmarks, and native table
  structure. What does the browser and accessibility tree expose?
- For every proposed or affected wrapper, identify its layout, positioning,
  semantic grouping, styling, slot/transition, accessibility, or framework
  purpose. Can it be removed? Which consumers depend on it?
- Challenge each proposed class or class family: layout, appearance, state,
  selector, or integration. Prefer inherited/default behavior and existing
  tokens where they satisfy the intended design. Check consumers before
  removing selector hooks, analytics dependencies, or documented contracts.
- Check scoped/global styles, deep selectors, slotted and teleported content,
  and primitive internals. Can narrower styling or an existing primitive avoid
  override layers? Apply reached design-system token, spacing, typography, overflow,
  table, and date conventions from current guidance.
- Define stable primitive `v-for` identities and meaningful conditional order.
  Would filtering or an outer condition clarify `v-if`/`v-for` interaction?
  Are nested reads valid in every reachable loading/error/ready state?
- Keep template-called functions free of I/O and mutations. Avoid repeated
  expensive derivation; place actions in events/lifecycle and cache derivation
  only where it helps.
- Treat `v-html` as a trust boundary requiring a known safe source or
  sanitization. Prefer escaped text when rich HTML is unnecessary; check the
  resulting semantics, accessibility, and styling when it is required.
- Select `v-if`/`v-show`, transitions, teleports, suspense, and async components
  by actual lifecycle, focus, hydration, cleanup, and wrapper requirements.
- Accept a denser local template when it removes unnecessary DOM and classes
  while keeping semantics, layout, framework behavior, and future edits clear.
  Do not replace removed markup with opaque logic or a generic abstraction.

## 6. Accessibility and interaction

- Plan keyboard/pointer behavior, focus order, visible focus, restoration,
  disabled/pending controls, and submission semantics. Reusing a primitive
  earns trust only after confirming its relevant behavior.
- Define accessible names, labels, descriptions, error associations, headings,
  landmarks, roles, link destinations, and button types. Add live status
  announcements when changed content would otherwise be inaccessible.
- Can loading, empty, error, denied, and unauthenticated states be understood
  without relying only on color, hover, a CSS class, or console output?
- For reached dialogs, menus, popovers, teleports, and overlays, establish
  focus trapping, Escape/close behavior, and whether background content must
  be inert. Avoid layering conflicting behavior over an existing primitive.
- Account for responsive layout, zoom/reflow, overflow, and fixed dimensions
  when the proposal changes those contracts. A test ID does not replace a
  semantic label or accessible name.

## 7. Loading, empty, error, and permission states

- Derive the state transitions from actual requests and approved behavior:
  idle, loading, empty/populated success, validation, denied, missing, and
  failure only where reachable. Name which backend response produces each.
- What stays visible during refresh? Is retained content explicitly stale or
  still authoritative? Avoid presenting a prior tenant's or identity's data
  as current while new access is unresolved.
- Separate a failed mutation from a successful mutation followed by a failed
  refresh. Which state can be rolled back, retried, or reconciled safely?
- Guard repeated submissions only when the lifecycle/contract needs it.
  Define cancellation and retry without hiding a completed server operation.
- Preserve safe validation/authorization feedback. Distinguish no data, no
  permission, no eligible data, and failed loading; they imply different user
  actions. Check return URLs, redirect loops, messages, and history behavior.

## 8. Performance

- Trace repeated derivation, unstable props, unbounded lists, duplicate
  requests, unnecessary hydration, and serial independent requests against a
  reachable workload. File size and component count are not performance proof.
- Does lazy loading/hydration preserve required initial content, interaction,
  focus, and loading behavior for a genuinely large, rare, or noncritical unit?
- Require a real workload and clear invalidation before proposing `v-once`,
  `v-memo`, virtualization, memoization, or a new cache. Reuse existing working
  mechanisms when their state/lifecycle contract fits.
- Name measurements needed later if current source cannot settle the tradeoff.
  Keep proposed measurements distinct from observed results.

## 9. Tests and browser evidence

- Plan checks through public component, route, store, composable, or API
  behavior. Cover visible states, events, navigation, requests, permissions,
  and lifecycle that a likely later change could break.
- Include required app/router/store/provider/suspense context rather than
  mocks that conceal the contract. Review async flush, watcher cleanup, route
  changes, response races, and error rendering where the proposal exposes them.
- Use browser evidence for actual DOM, styles, hydration, focus, layout,
  routing, and paired behavior. Specify role, route, data, viewport,
  interactions, expected result, and artifact. A unit pass cannot prove those
  boundaries on its own.
- Reject snapshot-only proof, private method assertions, incidental classes
  or wrappers, exact internal ordering, and forbidden states. Assert semantic
  relationships and behavior; judge visual layout through browser evidence.
- Record unsupported runtime claims as gaps. The future UI has not passed QA
  merely because the selected primitive or current page has existing tests.
