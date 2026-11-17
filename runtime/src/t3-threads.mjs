import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const MAX_THREADS = 128;
const MAX_REQUESTS = 100;
const MAX_ACTIVITY_THREADS = 16;
const MAX_ITEM_ROWS = 20_000;
const MAX_TURNS = 5_000;
const MAX_RUNS = 200;
const ACTIVITY_TYPES = ['command_execution', 'file_change', 'dynamic_tool', 'file_search', 'web_search', 'user_message', 'error', 'user_input_request', 'approval_request', 'subagent'];
const TERMINAL = new Set(['completed', 'interrupted', 'failed', 'cancelled']);

export class T3Threads {
  constructor({ database = process.env.ACETICKET_T3_STATE_DB || path.join(os.homedir(), '.t3-stable-client/userdata/statev2.sqlite'), environmentFile = path.join(path.dirname(database), 'environment-id'), ttlMs = 2_000 } = {}) {
    this.database = database;
    this.environmentFile = environmentFile;
    this.ttlMs = ttlMs;
    this.cache = null;
    this.pending = null;
  }

  async read(ids) {
    const unique = [...new Set(ids)].slice(0, MAX_THREADS).sort();
    const key = JSON.stringify(unique);
    if (this.cache?.key === key && Date.now() - this.cache.at < this.ttlMs) return this.cache.value;
    if (this.pending) await this.pending;
    if (this.cache?.key === key && Date.now() - this.cache.at < this.ttlMs) return this.cache.value;
    this.pending = this.load(unique).then((value) => {
      this.cache = { key, at: Date.now(), value };
      return value;
    });
    try { return await this.pending; } finally { this.pending = null; }
  }

  // Activity counts per minute and type, turn times, subagent runs, and linked PRs. Read only when a phase opens.
  async activity(ids) {
    const unique = [...new Set(ids)].slice(0, MAX_ACTIVITY_THREADS);
    let db;
    try {
      const { DatabaseSync } = await import('node:sqlite');
      db = new DatabaseSync(this.database, { readOnly: true });
      db.exec('PRAGMA busy_timeout = 100');
      db.exec('BEGIN');
      // Agent-created user messages are hand-offs, not the engineer.
      const itemQuery = db.prepare(`SELECT type, substr(updated_at, 1, 16) AS minute, COUNT(*) AS count FROM orchestration_v2_projection_turn_items
        WHERE thread_id = ? AND type IN (${ACTIVITY_TYPES.map(() => '?').join(', ')})
          AND NOT (type = 'user_message' AND coalesce(json_extract(payload_json, '$.createdBy'), 'user') <> 'user')
        GROUP BY type, minute ORDER BY minute DESC LIMIT ?`);
      const turnQuery = db.prepare('SELECT status, started_at, completed_at FROM orchestration_v2_projection_provider_turns WHERE thread_id = ? ORDER BY started_at DESC LIMIT ?');
      const runQuery = db.prepare(`SELECT status, started_at, completed_at, json_extract(payload_json, '$.title') AS title, json_extract(payload_json, '$.model') AS model
        FROM orchestration_v2_projection_subagents WHERE thread_id = ? ORDER BY started_at DESC LIMIT ?`);
      const prQuery = db.prepare('SELECT repository, number, linked_at FROM projection_thread_pull_requests WHERE thread_id = ? ORDER BY linked_at LIMIT 20');
      const items = [], turns = [], runs = [], prLinks = [];
      let limited = new Set(ids).size > unique.length;
      for (const id of unique) {
        const rows = itemQuery.all(id, ...ACTIVITY_TYPES, MAX_ITEM_ROWS + 1);
        if (rows.length > MAX_ITEM_ROWS) limited = true;
        for (const row of rows.slice(0, MAX_ITEM_ROWS)) items.push({ type: row.type, minute: row.minute, count: Number(row.count) });
        const turnRows = turnQuery.all(id, MAX_TURNS + 1);
        if (turnRows.length > MAX_TURNS) limited = true;
        for (const row of turnRows.slice(0, MAX_TURNS)) turns.push({ startedAt: row.started_at, completedAt: row.completed_at, working: !TERMINAL.has(row.status) });
        const runRows = runQuery.all(id, MAX_RUNS + 1);
        if (runRows.length > MAX_RUNS) limited = true;
        for (const row of runRows.slice(0, MAX_RUNS)) runs.push({ title: typeof row.title === 'string' && row.title.trim() ? row.title.trim().slice(0, 200) : null, model: typeof row.model === 'string' ? row.model : null, status: row.status, startedAt: row.started_at, completedAt: row.completed_at });
        for (const row of prQuery.all(id)) prLinks.push({ repository: row.repository, number: Number(row.number), linkedAt: row.linked_at });
      }
      items.sort((a, b) => a.minute.localeCompare(b.minute));
      runs.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
      return { database: { state: 'available' }, limited, items, turns, runs, prLinks };
    } catch (error) {
      return { database: { state: 'unavailable', reason: String(error.message).slice(0, 512) }, limited: false, items: [], turns: [], runs: [], prLinks: [] };
    } finally { db?.close(); }
  }

  async load(ids) {
    let environmentId = null;
    try {
      const handle = await fs.open(this.environmentFile, 'r');
      try {
        const buffer = Buffer.alloc(257);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        if (bytesRead <= 256) environmentId = buffer.subarray(0, bytesRead).toString('utf8').trim() || null;
      } finally { await handle.close(); }
    } catch { /* The environment ID is optional. */ }
    let db;
    try {
      const { DatabaseSync } = await import('node:sqlite');
      db = new DatabaseSync(this.database, { readOnly: true });
      db.exec('PRAGMA busy_timeout = 100');
      db.exec('BEGIN');
      const threadQuery = db.prepare('SELECT thread_id, archived_at, deleted_at FROM orchestration_v2_projection_threads WHERE thread_id = ?');
      const requestQuery = db.prepare("SELECT kind, created_at FROM orchestration_v2_projection_runtime_requests WHERE thread_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT ?");
      const turnQuery = db.prepare('SELECT status, started_at, completed_at FROM orchestration_v2_projection_provider_turns WHERE thread_id = ? ORDER BY started_at DESC LIMIT 1');
      const threads = Object.create(null);
      for (const id of ids) {
        const thread = threadQuery.get(id);
        if (!thread) { threads[id] = { state: 'not-found' }; continue; }
        const requests = requestQuery.all(id, MAX_REQUESTS + 1);
        const turn = turnQuery.get(id);
        threads[id] = {
          state: 'found',
          archivedAt: thread.archived_at,
          deletedAt: thread.deleted_at,
          openRequests: requests.slice(0, MAX_REQUESTS).map((request) => ({ kind: request.kind, createdAt: request.created_at })),
          requestsLimited: requests.length > MAX_REQUESTS,
          latestTurn: turn ? { status: turn.status, startedAt: turn.started_at, completedAt: turn.completed_at, working: !TERMINAL.has(turn.status) } : null,
        };
      }
      return { environmentId, database: { state: 'available' }, threads };
    } catch (error) {
      const reason = String(error.message).slice(0, 512);
      return { environmentId, database: { state: 'unavailable', reason }, threads: Object.fromEntries(ids.map((id) => [id, { state: 'unavailable', reason }])) };
    } finally { db?.close(); }
  }
}
