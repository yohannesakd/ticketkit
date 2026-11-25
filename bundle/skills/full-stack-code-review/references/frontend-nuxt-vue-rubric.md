# Nuxt and Vue frontend rubric

SSR means server-side rendering. Hydration means attaching client behavior to
server-rendered HTML. DOM means the browser's document tree.

Check actual Nuxt/Vue versions and repository fetching, component, styling, and
testing conventions. Read substantive linked guidance for reached topics; do
not import a rule from another version or require a particular API or folder
shape without evidence.

Apply this reference when the flow reaches frontend code, generated clients,
templates, or browser behavior, including unchanged consumers. Use
[Simplicity and responsibility placement](simplicity-and-placement.md) for
ownership and extraction decisions and
[Testing and verification](testing-and-verification.md) for test value,
reachability, safe checks, and evidence records.

## 1. Routes, pages, and rendering boundaries

- Trace route, page, layout, middleware, params/query, navigation, redirects,
  and error boundaries from the actual user action.
- Check route validation and client guards against the intended user flow.
  Protected data and mutations still require backend authorization.
- Identify server-rendered, client-rendered, or hybrid behavior. Check initial
  HTML, navigation, search visibility, and interactivity where the flow relies
  on them.
- Inspect browser APIs, storage, viewport, time, randomness, locale, and
  third-party instances for server safety and consistent hydration.
- Compare server/client data, locale, identity, and environment. A
  `ClientOnly` boundary needs a real server-rendering limitation and an
  understandable, accessible fallback.
- Check page reuse when only route/query parameters change: refresh or reset
  state for the new resource, and do not retain the previous context by accident.
- Inspect reached `NuxtLink`, `NuxtPage`, `NuxtLayout`, transitions,
  teleports, and async/error boundaries against repository configuration.

## 2. API, generated types, and request lifecycle

- Follow component/composable/store calls to method, endpoint, params, headers,
  body, generated types, response mapping, and error handling.
- Compare identifiers, optional/null fields, collections, status values,
  validation, denial, not-found, and server errors with the exact BE producer.
  Handwritten adapters and generated clients must describe the same contract.
- Use the established request abstraction. For SSR/hybrid initial data, inspect
  whether it preserves server context and avoids duplicate hydration fetches;
  Nuxt `useFetch` or `useAsyncData` may supply that behavior. Do not require
  them for an established alternative or client-only event mutation.
- Check whether awaiting blocks navigation intentionally. Lazy requests need a
  defined rendering state before data exists.
- Inspect keys and reactive parameters for shared request/cache state. Route,
  tenant, identity, resource, and filter differences must not collide.
- Check forwarded cookies/headers and SSR request identity; do not assume browser
  credentials automatically reach a server-side request.
- Trace refresh, invalidation, cancellation, retries, and late responses when
  route, selection, filters, or identity change during a request.
- Check submit state against the operation's retry/effect contract. Do not add
  repeated-submission guards for a path that cannot produce duplicate effects.
- Keep immediate client feedback consistent with authoritative BE validation;
  client checks must not become the only enforcement.

## 3. State, composables, and stores

- Identify the source of truth and every writer. Labels, counts, filters, and
  visibility should not become separately mutable copies without a lifecycle
  reason.
- Inspect `ref`, `reactive`, `computed`, watchers, and stores for correct
  dependency tracking. Computed values should derive state without I/O or mutation.
- Check destructuring, shallow/deep tracking, proxy identity, array changes, and
  dynamic component references where the flow uses them.
- Inspect watcher/lifecycle cleanup for timers, listeners, subscriptions, and
  requests. Guard late non-cancellable results from replacing newer context.
- Check that hooks/watchers are registered where the framework actually runs
  them, including cleanup on route reuse or unmount.
- Inspect SSR state isolation and serialization. Module-level mutable state can
  cross request/user boundaries; prove request-safe ownership.
- Prefer local state for local behavior. `useState`, Pinia, provide/inject,
  or a service needs real shared scope, a mutation owner, and a reset contract.
- Check initialization, persistence, reset, and invalidation on user, tenant,
  route, or selected-resource changes.
- A composable should expose clear state/actions/cleanup for reusable stateful
  behavior; a pure formatter or calculation may be an ordinary utility.

## 4. Component reuse, placement, and data flow

- Identify each component's responsibility: page composition, feature state,
  form, list, overlay, presentation, or shared primitive.
- Search existing components, composables, stores, utilities, and design
  primitives first. Prefer reuse when contract and lifecycle match; similar
  markup alone does not prove they do.
- Keep direct one-off code when it is clearer than a new abstraction. Split
  responsibilities when independent state, lifecycle, accessibility, reuse,
  or durable public behavior justifies it; do not use line or component counts.
- Inspect typed props down and events up. Props remain read-only; `v-model`
  needs a real two-way contract with deliberate modifiers and update events.
- Use component refs for an actual imperative interaction that props/events
  cannot express; check type and exposed methods.
- Use provide/inject for deep context whose intermediate components should not
  own it. Check typed keys, provider-owned mutation/actions, and reachable
  missing-provider behavior.
- Inspect slots and fallthrough classes, IDs, accessibility attributes, and
  listeners. A wrapper must deliberately choose their receiving element;
  `inheritAttrs: false` is justified by that choice, not a universal default.
- Check auto-imported, dynamic, lazy, client-only, and server-only units against
  Nuxt build/runtime configuration.

## 5. Templates, DOM, wrappers, containers, and classes

Use the least structure that preserves semantics, accessibility, layout,
framework behavior, styling, and documented consumers.

- Inspect rendered elements: buttons for actions, links for navigation,
  headings for hierarchy, lists for collections, labels for controls, and
  landmarks for page regions.
- For each changed wrapper/container, identify its layout/positioning,
  semantic grouping, styling, slot/transition, accessibility, integration, or
  framework purpose. Recommend removal when no real consumer needs it.
- Give each class a purpose: styling, layout, visible state, or a documented
  selector/integration hook. Check consumers before removing hooks; remove
  duplicate or misleading classes when evidence supports it.
- Check stable primitive `v-for` keys, filtered collections, and condition
  order before nested property access. Combining `v-if` and `v-for` may
  hide intent when a computed filter or outer condition is clearer.
- Keep template-called functions free of I/O and mutation. Avoid repeated
  expensive derivation per render; computed state is useful when it removes
  real repeated work or clarifies dependencies.
- Treat `v-html` as a trust boundary. Prefer escaped text; required HTML
  needs an authoritative safe source or verified sanitization and suitable
  accessibility/styling.
- Choose `v-if` versus `v-show` from real lifecycle, focus, render, and
  toggle behavior. Do not optimize hypothetical activity.
- Inspect transition, teleport, suspense, and async-component effects on
  wrappers, focus, hydration, and cleanup where they occur.

## 6. Semantics, accessibility, and interaction

- Check keyboard operation, tab/focus order, focus restoration, visible focus,
  disabled/pending behavior, and pointer/keyboard parity.
- Inspect labels, descriptions, error associations, accessible names/roles,
  button type, link destinations, heading order, landmarks, and list semantics.
- Check announcements for changed dynamic status when ordinary DOM/browser
  behavior does not convey it.
- Make loading, empty, error, denied, and unauthenticated outcomes understandable
  without color, hover, a class name, or a console message.
- For reached dialogs, menus, popovers, and overlays, check the applicable focus
  management, Escape, background interaction, and accessible close contract.
- Check responsive layout and zoom/reflow when fixed sizes, wrappers, or
  conditional markup change.
- Test selectors do not replace labels, semantics, or accessible names.

## 7. Loading, error, empty, and permission states

Identify transitions the actual request and actor can reach, for example:

```text
idle -> loading -> success(empty or populated)
                -> failure(validation, denied, missing, or server)
```

This is an illustration, not a requirement to implement every state.

- Establish which outcomes the backend returns and the identity/data conditions
  that reach them before judging UI coverage.
- Check initial load, refresh, optimistic changes, submit, retry, cancellation,
  and recovery only where implemented or promised.
- Decide whether stale content remains during refresh. Do not present old
  tenant or permission data as current authority.
- Preserve client-safe validation and denial information and show a useful next
  action. An uncertain write outcome must not be displayed as definite failure.
- Inspect redirect/forbidden behavior for return URLs, loops, notifications,
  history, and flashes of protected content on reached paths.
- Distinguish no data, no permission, no eligible data, and a failed request in
  both copy and controls.

## 8. Styling and layout

- Compare changed styles with existing tokens, utilities, components, and
  conventions. Reuse a suitable primitive rather than recreating its styling
  contract; keep a clear local rule when reuse adds indirection.
- Inspect scoped/global styles, selector reach, specificity, `:deep`, slots,
  teleported content, and state classes against the actual rendered elements.
- Check whether a wrapper/class is necessary for layout or whether an existing
  container or simpler rule preserves behavior.
- Check responsive sizes, overflow, long content, localization, zoom, focus,
  disabled/loading appearance, and theme variants only where the product
  supports those conditions.
- Verify real layout/computed styles in the browser when source alone cannot
  prove the concern. Avoid cosmetic churn and selector changes unrelated to
  this behavior.

## 9. Performance

- Inspect repeated expensive derivation, unstable props, unbounded collections,
  duplicate requests, independent requests run serially, unnecessary
  hydration, and bundles loaded for rarely reached behavior.
- Tie the cost to actual route frequency, data size, and user interaction.
  File size or component count alone is not performance evidence.
- Compare lazy loading or hydration strategies with resulting wait states,
  accessibility, and invalidation. Do not introduce them without a real cost.
- Use virtualization, memoization, `v-once`, or `v-memo` only when a
  reachable workload warrants it and update rules remain correct.
- Distinguish measured timings from source-shown scaling and mark missing
  browser evidence unverified.

## 10. Browser, type, lint, and behavior verification

- Inspect existing tests through public component, route, composable, store,
  request, navigation, event, or accessibility behavior using the verification
  reference. Internal refactoring should not invalidate durable tests.
- Use the real router, store, provider, suspense, SSR, or browser context needed
  by the assertion; do not mock away the boundary being claimed correct.
- Use permitted browser checks for DOM, focus, computed styles, route reuse,
  hydration, request races, and cross-layer behavior source/unit tests cannot
  settle. Do not invent untested browser results.
- Run focused type and lint checks when permitted and material. Type/lint
  success does not prove backend authorization, data, or browser behavior.
- Inspect async flushing, cleanup, changed mocks/fixtures, and error assertions
  for what they distinguish.
- Report checks run, durable coverage missing, tests without durable value,
  and unverified runtime gaps separately, with their effect on this stage.

Apply the [shared review contract](review-contract.md) for rubric coverage,
free exploration, scope, and classification. Prioritize concrete, reachable
findings with separate stage-blocking status. Keep nonblocking defects as
findings and optional improvements or non-required gaps as flags.
