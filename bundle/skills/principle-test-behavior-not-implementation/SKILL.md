---
name: principle-test-behavior-not-implementation
description: "Apply when writing, changing, or keeping a test. Check observable behavior so the test fails when that behavior breaks and passes when only internals change."
disable-model-invocation: true
---

# Test behavior

Use this skill when requested or routed by an authorized workflow.

Test material user-visible behavior or shared contracts through their real public entry points.
Keep assertions independent of implementation details. Use scratch checks when focused validation settles a temporary or local-only issue.

Behavior is what the users of the code can observe through their interface: return values, errors, state that they can read back, and effects on other systems.
Such effects include a request sent, a row written, or a message emitted.
Implementation is what they cannot observe: private helpers, internal call order, intermediate data, and which internal collaborator did the work.

## Two imagined edits

- **Break the behavior.** Return an incorrect value, skip an effect, or do the effect two times. If the test still passes, it proves nothing.
  Usual causes: an assertion looser than the contract, an expected value computed by the code under test, a restated constant that does not run the code that reads it, and an assertion on data that the test built.
- **Change the internals.** Keep every observable result and restructure the code. If the test fails, it is tied to the implementation.

Keep a test that fails on the first edit and passes on the second. Rewrite or delete the others.

To write such a test, drive the code through its users' interface with a concrete input.
Derive the expected value from the requirement, not from a run of the code. Assert what the contract promises, no less and no more.

## The contract decides

- If the promise is "an empty cart never charges", an assertion that the payment client got no call is behavior. Pair it with a case where the charge occurs.
- The payload that a mocked external service receives is behavior. A call to an internal helper is implementation.
- An empty list is exact when no record matches. It is a hollow check when the test needs only some result.
- The error type that callers branch on is the contract. The exact error message usually is not.
- An invariant can be the behavior, such as a key that must exist in two tables or a compile-time type check.

Apply this rule only within the task's scope and current runtime permissions.
