# Runtime forensics

Diagnose a running-process symptom without implementing a fix.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

1. Identify the process, symptom, workload, ownership, and permitted instrumentation.
2. Reproduce the symptom and capture the smallest relevant runtime evidence.
3. Trace state, resource use, async work, and cleanup where relevant.
4. Test explanations against the actual process and captured evidence.
5. Report the supported cause, competing explanations, and evidence limits.
6. Keep implementation and unrelated process changes outside this read-only diagnosis.

Report the result, required evidence, and material limitations.
