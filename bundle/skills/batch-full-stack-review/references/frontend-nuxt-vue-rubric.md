# Nuxt and Vue frontend rubric

In this reference, SSR means server-side rendering, hydration means attaching
client behavior to server-rendered HTML, and DOM means the browser's document
tree.

Use this reference when frontend code, generated client contracts, browser
behavior, or templates are part of the reviewed flow. Check the repository's
actual Nuxt and Vue versions first. If the repository supplies Nuxt, Vue
best-practices, Vue-testing, or Vue-debug guidance, read the linked files that
state rules for topics used by the changed flow. Do not treat an index, a
framework default, or a rule from another version as proof about the current
application.

This rubric asks whether the frontend implements the intended behavior clearly
and accessibly. It does not require Composition API, a component extraction,
or a particular folder shape when the repository's architecture or the
evidence supports another choice.

## 1. Route, rendering, and runtime context

- Trace the actual route, page, layout, middleware, route parameters, query
  parameters, navigation, and redirect path.
- Check route validation and authorization at the correct boundary. Client
  route guards may improve user flow, but they do not replace backend
  authorization for protected data or mutations.
- Identify whether the route is server-rendered, client-rendered, or hybrid,
  and whether the change preserves the intended initial HTML, SEO, and
  interactivity.
- Check browser-only APIs, time, randomness, locale, viewport measurements,
  storage, and third-party instances for server safety.
- Check hydration with the same data, locale, identity, and environment on the
  server and client. A `ClientOnly` boundary is justified only when the content
  truly cannot render consistently on the server; inspect its fallback and
  accessibility consequences.
- Check route reuse when only params or query values change. The page must
  refresh or reset state deliberately rather than retaining data for the prior
  route.
- Check layout and built-in component behavior, including `NuxtLink`,
  `NuxtPage`, `NuxtLayout`, transitions, teleports, and error boundaries, only
  where the changed flow reaches them.

## 2. Data fetching and API contracts

- Trace the request from the component or composable to the exact endpoint,
  method, parameters, headers, body, generated types, response mapping, and
  error handling.
- Use the repository's established fetching abstraction. For an SSR or hybrid
  Nuxt page, inspect whether initial component data uses an SSR-aware
  `useFetch` or `useAsyncData` path; event-driven mutations should use the
  established client request path. Do not require those composables when the
  repository deliberately uses another established abstraction or a client-only
  flow.
- Check whether awaiting a request intentionally blocks navigation. A lazy or
  non-blocking request must define what renders while data is absent; use an
  explicit loading or placeholder state when the user can observe the wait, and
  do not dereference data before the request resolves.
- Check explicit keys and reactive parameters where Nuxt caching or shared
  data is used. A key must not cause unrelated route, tenant, identity, or
  filter data to share a cache entry.
- Check refresh, invalidation, cancellation, and stale-response behavior when
  selected context, route parameters, or filters change during a request.
- Check headers, cookies, and SSR request context. Do not assume a browser
  cookie or authorization header is forwarded through every server-side path.
- Check response nullability, empty collections, status values, validation
  errors, not-found results, forbidden results, and server failures against the
  backend contract. Generated types and handwritten adapters must agree.
- Keep presentation-only formatting in the frontend when it is derived solely
  from already-authoritative data. Keep authorization, eligibility, tenant
  scope, and other authoritative decisions enforced by the backend even if the
  frontend also presents them.

## 3. State and reactivity

- Identify the source of truth. Derived labels, filters, visibility, selection,
  and counts should not become independently mutable copies without a reason.
- Check `ref`, `reactive`, `computed`, watchers, and store state for predictable
  dependency tracking. Computed values should be side-effect free; template
  functions should not mutate state, perform I/O, or do avoidable expensive
  work on every render.
- Check destructuring of reactive state, shallow versus deep tracking, proxy
  identity comparisons, array mutation, and dynamic component references when
  those patterns occur in the diff.
- Check watchers for cleanup of timers, listeners, subscriptions, and abortable
  work. Guard non-cancellable responses so a late result cannot overwrite state
  for a newer route, search, selection, or identity. Hooks and watchers must be
  registered in the lifecycle context the framework will actually run.
- Check SSR state isolation. State created outside a request-safe composable or
  store can leak one user's data into another request. Serialized state must
  contain values the framework can safely serialize.
- Check whether shared state is truly cross-component or cross-feature. A
  local ref is clearer for local state; `useState`, Pinia, provide/inject, or a
  service needs a real shared-lifecycle reason and a clear owner for mutation.
- Check initialization, reset, persistence, and invalidation when a user,
  tenant, brand, project, or route changes.

## 4. Component boundaries, reuse, and data flow

- Name the responsibility of each changed component and identify whether it is
  a route composition surface, feature container, presentational unit, form,
  list, item, overlay, or shared primitive.
- Search existing components, composables, stores, utilities, and design
  primitives before proposing a new one. Reuse is warranted when the existing
  unit has the same contract and lifecycle; similar markup alone is not enough.
- Split a component when separate responsibilities have independent state,
  lifecycle, accessibility contract, reuse, or testing value. Keep a coherent
  local implementation when extraction would only add indirection or pass
  through props and events without reducing complexity. Do not use a fixed
  component count, line count, or CRUD shape as the decision rule.
- Prefer explicit, typed props down and events up for ordinary parent-child
  flow. Treat props as read-only. Use `v-model` only for a real two-way
  contract, and make its modifiers and update events deliberate.
- Use component refs for imperative APIs only when props and events cannot
  express the interaction. Type the ref and expose only the intended child
  methods.
- Use provide/inject when intermediate components should not own or forward
  deep-tree context. Keep mutations with the provider or expose explicit
  actions, use collision-resistant typed keys, and check fallback behavior when
  the provider is absent.
- Keep composables focused on reusable stateful behavior or lifecycle effects.
  Keep pure formatting and calculation utilities as utilities. A composable's
  returned state, actions, cleanup, and request lifecycle should be clear.
- Check slots and fallthrough attributes when a component forwards content,
  classes, IDs, ARIA attributes, or listeners. A wrapper must deliberately
  decide which element receives those attributes; `inheritAttrs: false` is a
  tool for that decision, not a default on every component.
- Check auto-imported, lazy, client-only, server-only, and dynamically resolved
  components against the repository's Nuxt configuration and build behavior.

## 5. Template and DOM semantics

Review the rendered DOM as a contract. Use the least structure that preserves
semantic meaning, accessibility, layout, framework behavior, styling, and
maintainability.

- Use the semantic element that matches the interaction: real buttons for
  actions, links for navigation, headings for hierarchy, lists for lists,
  labels for controls, and landmarks for page regions.
- For each changed wrapper, name the contract it establishes: layout or
  positioning, semantic grouping, styling, slot or transition behavior, a test
  or accessibility relationship, or a framework requirement. Remove the
  wrapper when none of those contracts needs it.
- Give every class a purpose such as layout, visual styling, state, hook, or
  integration. Remove duplicate or misleading classes when no consumer needs
  them. Do not remove a class that is a documented selector, state hook,
  analytics or test contract without checking its consumers.
- Check selector scope, scoped styles, `:deep`, global styles, generated class
  names, and styling of slotted or teleported content. A narrower selector is
  preferable when it preserves the intended descendants.
- Check `v-for` keys for stable primitive identity. Avoid `v-if` and `v-for` on
  the same element when a computed filtered collection or an outer condition
  makes intent and evaluation clearer.
- Check conditional order before nested property access. Distinguish loading,
  error, empty, permission, and ready states rather than using accidental
  `undefined` behavior as state management.
- Keep template-called functions free of I/O and mutation and avoid repeating
  expensive work on every render. Move side effects to events, watchers, or
  lifecycle hooks; use computed values when caching or stable derivation matters.
- Treat `v-html` as an explicit trust boundary. Prefer escaped interpolation;
  if HTML is required, prove its source or sanitization and review the
  resulting accessibility and styling behavior.
- Choose `v-if` versus `v-show` from lifecycle, accessibility, initial render,
  and toggle frequency. Do not optimize a hypothetical toggle without a
  reachable performance or state reason.
- Check transitions, teleports, suspense, and async components for focus,
  hydration, cleanup, and wrapper behavior when the changed template uses them.

## 6. Accessibility and interaction

- Check keyboard operation, focus order, focus restoration, visible focus,
  pointer and keyboard parity, and disabled or pending interaction states.
- Check labels, descriptions, error associations, names and roles, heading
  hierarchy, landmarks, list semantics, link destinations, and button type.
  Check live announcements when a dynamic status is not otherwise conveyed by
  the browser or the changed DOM.
- Check that loading, empty, error, forbidden, and unauthenticated states are
  understandable without relying on color, hover, a CSS class, or a console
  message.
- For each changed or reached dialog, menu, popover, teleport, or overlay,
  check focus trapping, escape behavior, inert background content, and an
  accessible close path.
- Check responsive layout and zoom/reflow behavior when wrappers, fixed sizes,
  or conditional markup changed.
- Treat test selectors as separate from semantics unless the repository has a
  documented selector contract. A test ID must not replace a label, role, or
  accessible name.

## 7. Loading, empty, error, and permission states

For each changed request or state transition, identify the reachable state
machine:

```text
idle -> loading -> success(empty | populated)
                 -> failure(validation | denied | missing | server)
```

- Confirm which states the backend can return and which identity, data, and
  permission conditions reach them.
- Check whether stale content remains visible during refresh and whether that
  is intentional. Avoid presenting old authorization or tenant data as current.
- Disable or guard repeated submissions only when the request lifecycle and
  product contract require it; check retry and cancellation behavior.
- Preserve client-safe server validation and authorization messages at the UI
  boundary, while avoiding sensitive detail.
- Check redirects and forbidden views for return URLs, route loops, flash
  messages, and history behavior.
- Check empty state copy and controls against the distinction between no data,
  no permission, no eligible data, and a failed request.

## 8. Frontend performance

- Look for repeated expensive derivation, unstable props that cause avoidable
  child updates, unbounded lists, duplicate requests, unnecessary hydration,
  and serial requests that are independent.
- Use lazy loading or hydration strategies only when the component is large,
  rare, or non-critical and the resulting loading and accessibility behavior
  remains sound.
- Use `v-once`, `v-memo`, virtualization, or memoized data only when a reachable
  workload shows repeated rendering or large collections and the invalidation
  rules are clear.
- Do not cite a performance issue from file size or component count alone.
  Provide a measured or structural mechanism tied to a reachable path.

## 9. Frontend tests and evidence

- Prefer behavior-level tests that interact through the public component,
  route, store, or API contract. Tests should survive internal refactoring.
- Test the changed user-visible state, event, navigation, request contract,
  permission boundary, or lifecycle behavior. Use browser or end-to-end checks
  when real DOM, computed styles, hydration, focus, routing, or integration is
  the behavior at issue.
- Use component or composable tests for local behavior when they exercise a
  public state, event, returned value, or DOM/accessibility behavior that could
  regress. Mount the required app, router, Pinia, provide/inject, suspense, or
  browser context rather than hiding it in brittle mocks.
- Avoid snapshot-only proof, private method tests, incidental class or wrapper
  assertions, exact internal call order, and tests for unreachable states.
  Assert classes or DOM structure only when they are the actual behavior or a
  documented contract.
- Check async flush, watcher cleanup, request races, route changes, and error
  rendering where those behaviors are in scope.
- Record the exact command, browser or runner, identity, fixture/data state,
  and result. A passing unit test does not prove SSR, browser, backend, or
  database behavior it never exercised.

## Applicability and evidence

Assess relevant suggested topics and pursue other useful questions under the
[shared review contract](../../full-stack-code-review/references/review-contract.md).
A missing framework feature is not a defect unless the intended behavior
requires it. Report concrete, reachable defects as findings with separate
baseline attribution and stage-blocking status. Reserve flags for optional
improvements and non-required gaps.

When linked repository guidance conflicts with the plan or current application
architecture, verify the framework version and concrete call path, then record
the conflict and current authority. Do not import fixed thresholds or minimum
component shapes from generic Vue guidance as universal skill requirements.
