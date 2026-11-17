import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { T3Threads, MAX_THREADS } from './t3-threads.mjs';

export const STATIONS = ['workspace', 'current-state', 'product', 'technical-plan', 'build', 'delivery', 'close'];
const FILE_LIMIT = 1024 * 1024;
const ENTRY_LIMIT = 2_000;
const CACHE_LIMIT = 512;
const inside = (root, file) => file === root || file.startsWith(`${root}${path.sep}`);
const text = (value) => typeof value === 'string' ? value : null;
const absent = (error) => ({ state: error.code === 'ENOENT' ? 'missing' : 'unavailable', reason: String(error.message).slice(0, 512) });

export function discussionFields(content) {
  const fields = { product: null, implementationPlan: null, planReview: null, status: null, verified: [], waitingOn: null, next: null };
  const names = { 'product state': 'product', 'implementation plan': 'implementationPlan', 'plan review': 'planReview', status: 'status', verified: 'verified', 'waiting on': 'waitingOn', next: 'next' };
  let section = '', fence = false;
  for (const line of content.replace(/<!--[\s\S]*?(?:-->|$)/g, '').split(/\r?\n/)) {
    if (/^\s*```|^\s*~~~/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const heading = line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (heading) { section = heading[1].toLowerCase(); continue; }
    const match = line.match(/^- (Product state|Implementation plan|Plan review|Status|Verified(?: [^:]+)?|Waiting on|Next)(?:\s+\([^)]*\))?:[ \t]*(.*)$/i);
    if (!match) continue;
    const key = names[match[1].toLowerCase().startsWith('verified') ? 'verified' : match[1].toLowerCase()];
    const context = ['product', 'implementationPlan', 'planReview'].includes(key);
    if (section !== (context ? 'context' : 'current progress')) continue;
    if (key === 'verified') fields.verified.push(match[2]);
    else if (fields[key] === null) fields[key] = match[2];
  }
  return fields;
}

const PART_LIMIT = 24;

// Build parts are the level-4 headings of the Technical plan section, such as "#### Phase 1: ...".
export function planParts(content) {
  const parts = [];
  let top = '', fence = false;
  for (const line of content.replace(/<!--[\s\S]*?(?:-->|$)/g, '').split(/\r?\n/)) {
    if (/^\s*```|^\s*~~~/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (!heading) continue;
    if (heading[1].length <= 2) top = heading[2].toLowerCase();
    else if (heading[1].length === 4 && top === 'technical plan' && parts.length < PART_LIMIT) {
      const name = heading[2].replace(/^(?:(?:phase|part|slice|step)\s*)?\d+[.)]?\s*(?:[—–:.-]\s*)?/i, '').trim();
      parts.push((name || heading[2]).slice(0, 160));
    }
  }
  return parts;
}

// The day a lock line names, such as "locked (user approved 2026-10-27)".
export function lockDay(value) {
  return /^(?:locked|settled)\b/i.test(value || '') ? value.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1] || null : null;
}

const STEP = { unknown: 0, workspace: 0, 'current-state': 0, product: 1, 'technical-plan': 2 };
export const PLAN_PHASES = ['current-state', 'product', 'technical-plan'];

// Where a ticket stands on the line: planning step (0-2, or 3 once the plan is locked), build parts, and PR state.
export function derivePipeline({ station, rule }, prs, parts) {
  return { step: STEP[station] ?? 3, parts, pr: prs.length === 0 ? 'none' : rule === 'status-merged' ? 'merged' : 'open' };
}

// The phase recorded in the history: a planning step, build, ship, or done.
export function phaseOf({ station }, pipeline) {
  if (pipeline.step < 3) return PLAN_PHASES[pipeline.step];
  if (station === 'close' || pipeline.pr === 'merged') return 'done';
  return station === 'delivery' || pipeline.pr === 'open' ? 'ship' : 'build';
}

const GROUP = { 'current-state': 'plan', product: 'plan', 'technical-plan': 'plan', build: 'build', ship: 'ship', done: 'ship' };
const PLAN_REVIEW = /\bplan\b[^\n]*\b(?:review|challenge|recheck)\b|\b(?:review|challenge)\b[^\n]*\bplan\b/i;
const endOfDay = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d + 1).toISOString(); };

// When the ticket left planning and when it reached a PR. Observed history is exact; other sources are approximate.
export function phaseBoundaries({ pipeline, fields, history = [], runs = [], prLinks = [] }) {
  const observed = (groups) => history.find((entry, index) => !entry.first && groups.includes(GROUP[entry.phase]) && history.slice(0, index).some((before) => !groups.includes(GROUP[before.phase])));
  let build = null, ship = null;
  if (pipeline.step === 3) {
    const seen = observed(['build', 'ship']);
    if (seen) build = { at: seen.at, approximate: false, source: 'observed' };
    else {
      const day = lockDay(fields.implementationPlan);
      const reviews = runs.filter((run) => PLAN_REVIEW.test(run.title || '') && run.completedAt && (!day || run.startedAt < endOfDay(day)));
      const last = reviews.map((run) => run.completedAt).sort().at(-1);
      if (last) build = { at: last, approximate: true, source: 'plan-review' };
      else if (day) build = { at: endOfDay(day), approximate: true, source: 'lock-date' };
    }
  }
  if (pipeline.pr !== 'none') {
    const seen = observed(['ship']);
    const linked = prLinks.map((link) => link.linkedAt).filter(Boolean).sort()[0];
    if (seen) ship = { at: seen.at, approximate: false, source: 'observed' };
    else if (linked) ship = { at: linked, approximate: true, source: 'pr-link' };
    if (ship && build && ship.at < build.at) ship = { ...ship, at: build.at };
  }
  return { build, ship };
}

const COUNTS = { command_execution: 'commands', file_change: 'edits', dynamic_tool: 'tools', file_search: 'tools', web_search: 'web', user_message: 'you', error: 'errors', user_input_request: 'questions', approval_request: 'questions', subagent: 'agents' };
const RUN_LIMIT = 60;

// Splits T3 activity into the Plan, Build, and Ship windows. Times are ISO strings, so they compare as text.
export function phaseActivity({ pipeline, boundaries, items = [], turns = [], runs = [], now = new Date().toISOString() }) {
  const { build, ship } = boundaries;
  const split = pipeline.step < 3 || build;
  const window = (group) => {
    if (!split) return group === 'build' ? { from: null, to: null, whole: true } : null;
    if (group === 'plan') return { from: null, to: build?.at ?? null };
    if (group === 'build') return pipeline.step < 3 ? null : { from: build.at, to: ship?.at ?? null };
    return ship ? { from: ship.at, to: null } : null;
  };
  const within = (time, { from, to }) => Boolean(time) && (!from || time >= from) && (!to || time < to);
  const phases = {};
  for (const group of ['plan', 'build', 'ship']) {
    const range = window(group);
    const state = pipeline.step < 3
      ? (group === 'plan' ? 'active' : 'not-started')
      : group === 'plan' ? 'done'
        : group === 'build' ? (pipeline.pr === 'none' ? 'active' : 'done')
          : pipeline.pr === 'none' ? 'not-started' : pipeline.pr === 'merged' ? 'done' : 'active';
    const boundary = group === 'plan' ? build : group === 'build' ? build : ship;
    const phase = { state, from: range?.from ?? null, to: range?.to ?? null, approximate: Boolean(boundary?.approximate), source: boundary?.source ?? null, ...(range?.whole ? { whole: true } : {}), recorded: Boolean(range), workingMs: 0, counts: Object.fromEntries([...new Set(Object.values(COUNTS))].map((key) => [key, 0])), runs: [], lastAt: null };
    if (range) {
      for (const item of items) {
        if (!within(item.minute, range)) continue;
        phase.counts[COUNTS[item.type]] += item.count;
        if (!phase.lastAt || item.minute > phase.lastAt) phase.lastAt = item.minute;
      }
      for (const turn of turns) {
        const start = turn.startedAt, end = turn.completedAt || (turn.working ? now : null);
        if (!start || !end) continue;
        const from = range.from && range.from > start ? range.from : start;
        const to = range.to && range.to < end ? range.to : end;
        if (to > from) phase.workingMs += Date.parse(to) - Date.parse(from);
      }
      phase.runs = runs.filter((run) => within(run.startedAt, range)).slice(-RUN_LIMIT);
    }
    phases[group] = phase;
  }
  return phases;
}

// Text that hands the next step to the user. Status can also report past user steps, so it needs "for".
const STATUS_NAMES_USER = /\bfor (?:the )?user (?:review|decision|approval)\b/i;
const NEXT_NAMES_USER = /\buser (?:review|decision|approval)\b|\bby the user\b/i;

export function deriveFactory(fields, workers, { workspace = false, archived = false } = {}) {
  const status = fields.status || '';
  let station = 'unknown', rule = 'unmatched';
  if (archived || /^(?:workspace\s+)?(?:closed|archived)\b/i.test(status)) { station = 'close'; rule = 'workspace-closed'; }
  else if (/^(?:merged\b|delivered\.\s+merged\b)/i.test(status)) { station = 'delivery'; rule = 'status-merged'; }
  else if (/^(?:phase 4 (?:delivered|complete)\b|delivered\b|PRs? (?:open|opened)\b|done\b|complete\b)/i.test(status)) { station = 'delivery'; rule = 'status-delivered'; }
  else if (/^(?:locked|settled)\b/i.test(fields.implementationPlan || '')) { station = 'build'; rule = 'plan-locked'; }
  else if (/^(?:locked|settled)\b/i.test(fields.product || '')) { station = 'technical-plan'; rule = 'product-settled'; }
  else if (/^(?:prepared for investigation|investigating|current state)\b/i.test(status)) { station = 'current-state'; rule = 'current-state'; }
  else if (/^draft\b(?!\s*\|)/i.test(fields.product || '')) { station = 'product'; rule = 'product-draft'; }
  else if (!status && !fields.product && !fields.implementationPlan && workspace) { station = 'workspace'; rule = 'workspace-record'; }
  const active = workers.map((worker) => worker.t3).filter((thread) => thread.state === 'found' && !thread.archivedAt && !thread.deletedAt);
  const latest = active.map((thread) => thread.latestTurn).filter(Boolean).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))[0];
  const waiting = fields.waitingOn?.trim();
  let tone = 'idle', toneRule = 'no-live-signal';
  if (waiting && !/^none(?:\s|[.!]|$)/i.test(waiting)) { tone = 'gate'; toneRule = 'waiting-on'; }
  else if (active.some((thread) => thread.openRequests.length)) { tone = 'gate'; toneRule = 'open-request'; }
  else if (active.some((thread) => thread.latestTurn?.working)) { tone = 'run'; toneRule = 'active-turn'; }
  else if (/^(?:phase 4\s+)?(?:blocked|failed)\b/i.test(status)) { tone = 'stop'; toneRule = 'status-blocked'; }
  else if (latest?.status === 'failed') { tone = 'stop'; toneRule = 'failed-turn'; }
  else if (STATUS_NAMES_USER.test(status) || NEXT_NAMES_USER.test(fields.next || '')) { tone = 'gate'; toneRule = 'names-user'; }
  else if (rule === 'status-merged' || rule === 'workspace-closed' || /^(?:done|complete)\b/i.test(status)) { tone = 'ready'; toneRule = 'records-complete'; }
  return { station, passed: station === 'unknown' ? [] : STATIONS.slice(0, STATIONS.indexOf(station)), tone, rule, toneRule };
}

export class FactoryReader {
  constructor({ t3 = new T3Threads(), history = null, cacheLimit = CACHE_LIMIT } = {}) {
    this.t3 = t3;
    this.history = history;
    this.cache = new Map();
    this.cacheLimit = cacheLimit;
  }

  async file(root, relative, parse = (value) => value) {
    let handle;
    try {
      const file = await fs.realpath(path.join(root, relative));
      if (!inside(root, file)) throw new Error('Path is outside the ticket folder');
      handle = await fs.open(file, constants.O_RDONLY | constants.O_NONBLOCK);
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > FILE_LIMIT) throw new Error('File is not regular or exceeds 1 MiB');
      const key = `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
      const cached = this.cache.get(file);
      if (cached?.key === key) return cached.value;
      const buffer = Buffer.alloc(FILE_LIMIT + 1);
      let bytesRead = 0;
      while (bytesRead < buffer.length) {
        const result = await handle.read(buffer, bytesRead, buffer.length - bytesRead, bytesRead);
        if (!result.bytesRead) break;
        bytesRead += result.bytesRead;
      }
      if (bytesRead > FILE_LIMIT) throw new Error('File exceeds 1 MiB');
      let value;
      try { value = { state: 'available', value: parse(buffer.subarray(0, bytesRead).toString('utf8')) }; }
      catch (error) { value = absent(error); }
      this.cache.delete(file);
      this.cache.set(file, { key, value });
      if (this.cache.size > this.cacheLimit) this.cache.delete(this.cache.keys().next().value);
      return value;
    } catch (error) { return absent(error); }
    finally { await handle?.close(); }
  }

  async directory(root, relative, { recursive = false } = {}) {
    try {
      const directory = await fs.realpath(path.join(root, relative));
      if (!inside(root, directory)) throw new Error('Path is outside the ticket folder');
      const files = [];
      let visited = 0, limited = false;
      const walk = async (folder, depth) => {
        const handle = await fs.opendir(folder);
        for await (const entry of handle) {
          if (++visited > ENTRY_LIMIT) { limited = true; break; }
          const file = path.join(folder, entry.name);
          if (entry.isFile()) files.push(file);
          else if (recursive && entry.isDirectory()) {
            if (depth < 8) await walk(file, depth + 1);
            else limited = true;
          }
          if (visited > ENTRY_LIMIT) break;
        }
      };
      await walk(directory, 0);
      return { state: 'available', files, limited };
    } catch (error) { return absent(error); }
  }

  async records(record) {
    let root;
    try { root = await fs.realpath(record.root); }
    catch (error) { return { fields: discussionFields(''), parts: [], sessions: [], links: { linear: null, prs: [], docs: [] }, evidence: { count: null, limited: false }, sources: { workspace: absent(error) } }; }
    const [metadata, discussion, ticket, evidence, docs, decisions] = await Promise.all([
      this.file(root, '.ticket-workspace.json', (value) => {
        const parsed = JSON.parse(value);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid workspace record');
        return parsed;
      }),
      this.file(root, 'docs/discussion.md', (value) => ({ fields: discussionFields(value), parts: planParts(value) })),
      this.file(root, 'ticket.md'),
      this.directory(root, 'docs/evidence', { recursive: true }),
      this.directory(root, 'docs'),
      this.directory(root, 'docs/decisions'),
    ]);
    const fields = discussion.value?.fields || discussionFields('');
    const rawSessions = metadata.value?.worker?.sessions;
    const sessions = (Array.isArray(rawSessions) ? rawSessions : []).slice(0, MAX_THREADS).filter((session) => session && typeof session === 'object').map((session) => ({
      threadId: text(session.ref?.thread_id), provider: text(session.provider) || text(session.ref?.provider), role: text(session.role), name: text(session.display_name), model: text(session.model), launchedAt: text(session.launched_at),
    }));
    const linearText = ticket.value?.match(/^- Linear:[ \t]*(\S+)/m)?.[1];
    let linear = null;
    try { const url = new URL(linearText); if (['https:', 'http:'].includes(url.protocol)) linear = url.href; } catch { /* No valid Linear link. */ }
    const prs = [...new Set((fields.status || '').match(/https?:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g) || [])];
    const docFiles = [...(docs.files || []), ...(decisions.files || [])].filter((file) => /\.(?:md|pdf)$/i.test(file)).sort().slice(0, 100);
    return {
      fields, parts: discussion.value?.parts || [], sessions,
      sessionsLimited: Array.isArray(rawSessions) && rawSessions.length > MAX_THREADS,
      links: { linear, prs, docs: docFiles.map((file) => ({ label: path.relative(root, file), url: pathToFileURL(file).href })) },
      evidence: { count: evidence.state === 'available' ? evidence.files.length : null, limited: evidence.limited || false },
      sources: Object.fromEntries(Object.entries({ workspace: metadata, discussion, ticket, evidence, docs, decisions }).map(([key, value]) => [key, { state: value.state, ...(value.reason ? { reason: value.reason } : {}), ...(value.limited ? { limited: true } : {}) }])),
    };
  }

  async readAll(records) {
    const values = [];
    for (const record of records) values.push(await this.records(record));
    const facts = await this.t3.read(values.flatMap((value) => value.sessions.map((session) => session.threadId).filter(Boolean)));
    await this.history?.ready();
    return values.map((value, index) => {
      const workers = value.sessions.map((session) => ({ ...session, t3: session.threadId ? facts.threads[session.threadId] || { state: 'unavailable', reason: 'Thread limit reached' } : { state: 'unavailable', reason: 'No registered T3 thread ID' } }));
      const { sessions, parts, ...rest } = value;
      const derived = deriveFactory(value.fields, workers, { workspace: value.sources.workspace.state === 'available', archived: Boolean(records[index].archivedAt) });
      const pipeline = derivePipeline(derived, value.links.prs, parts);
      // Archived records keep their history but do not add to it.
      const history = this.history ? (records[index].archivedAt ? this.history.entries(records[index].id) : this.history.observe(records[index].id, phaseOf(derived, pipeline))) : [];
      return { ...rest, workers, environmentId: facts.environmentId, database: facts.database, ...derived, pipeline: { ...pipeline, history } };
    });
  }

  // T3 activity for one ticket, split into the Plan, Build, and Ship windows. Read on demand, not on every status poll.
  async activity(record) {
    const [factory] = await this.readAll([record]);
    const threads = factory.workers.map((worker) => worker.threadId).filter(Boolean);
    const facts = await this.t3.activity(threads);
    const boundaries = phaseBoundaries({ pipeline: factory.pipeline, fields: factory.fields, history: factory.pipeline.history, runs: facts.runs, prLinks: facts.prLinks });
    return {
      database: facts.database,
      limited: facts.limited,
      boundaries,
      phases: phaseActivity({ pipeline: factory.pipeline, boundaries, items: facts.items, turns: facts.turns, runs: facts.runs }),
    };
  }
}
