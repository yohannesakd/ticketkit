import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { FactoryReader, phaseBoundaries } from '../src/factory.mjs';

test('takes build parts from the locked plan and falls back to the discussion', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ticketkit-factory-'));
  try {
    await fs.mkdir(path.join(root, 'docs'));
    const reader = new FactoryReader({ t3: null });
    await fs.writeFile(path.join(root, 'docs/discussion.md'), '## Technical plan\n#### 1. Old part\n## Current progress\n- Next: user review');
    let value = await reader.records({ root });
    assert.deepEqual(value.parts, ['Old part']);
    assert.equal(value.sources.plan.state, 'missing');
    await fs.writeFile(path.join(root, 'docs/implementation-plan.md'), '# Plan\n## Goal\n### Not a part\n## Phases\n### Phase 1: Schema and API\n#### Detail\n### 2. Picker UI\n## Verification');
    value = await reader.records({ root });
    assert.deepEqual(value.parts, ['Schema and API', 'Picker UI']);
    assert.equal(value.sources.plan.state, 'available');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('counts a plan panel run as plan review when it places the build boundary', () => {
  const runs = [
    { title: 'plan review round 1', startedAt: '2026-10-27T10:00:00.000Z', completedAt: '2026-10-27T11:00:00.000Z' },
    { title: 'plan panel seat 2', startedAt: '2026-10-27T10:30:00.000Z', completedAt: '2026-10-27T11:30:00.000Z' },
    { title: 'slice review', startedAt: '2026-10-28T10:00:00.000Z', completedAt: '2026-10-28T11:00:00.000Z' },
  ];
  const { build } = phaseBoundaries({ pipeline: { step: 3, parts: [], pr: 'none' }, fields: { implementationPlan: 'locked on 2026-10-27' }, runs });
  assert.deepEqual(build, { at: '2026-10-27T11:30:00.000Z', approximate: true, source: 'plan-review' });
});
