Load when: Planning or verifying a larger logic change on a critical path.

# Formal verification

On a critical path, a wrong result corrupts or loses durable data, breaks authorization or security, mischarges money or sends wrong outbound contact. Typical causes include concurrent writers, retries, late results, partial failure and event ordering. Moving a user between organizations is one example. Model only paths the change reaches. Do not model a rare race that fails cleanly with a retryable error or causes a trivial, user-fixable UI or display-order glitch.

## Before drafting the implementation plan

1. Use `statechart` to draw current and intended states, events, guards, owners and pending effects in product terms. Record the chart in `docs/discussion.md`.
2. Name the code that writes each state and event, or record that no application code writes it. Guard all states a writer can reach. Exclude states no writer can reach.
3. Use `create-formal-verification-skill` for one named safety property per required path. Reuse existing project checks that cover the property. Keep new checks in `<ticket>/.ai/formal/verify-<area>/`, outside application repositories.
4. Run each check once on the current source. Record the check, property and rerun command in `docs/qa-plan.md`. {{model_check_rules}}
5. Draft the plan from the chart and check. Before the lock, update the model to the planned design and rerun it.

## After implementation

After code reduction, run `maintain-formal-verification-skill` for every recorded check. Update the model from implemented code. Rerun it and replay each failure against the actual call path. Rerun after every review fix touching a covered path.

Report each result as in sync, updated, model finding, confirmed application bug or blocked. Count timeouts and unfinished searches as incomplete. A finite model check cannot establish correctness beyond its coverage.
