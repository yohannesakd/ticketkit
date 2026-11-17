import fs from 'node:fs/promises';
import path from 'node:path';

const TICKET_LIMIT = 512;
const ENTRY_LIMIT = 32;
const PHASES = new Set(['current-state', 'product', 'technical-plan', 'build', 'ship', 'done']);

// The phases the daemon has seen each ticket in, with the time it first saw each one.
// The first entry for a ticket is marked `first`: the ticket was already in that phase, so its start time is unknown.
export class PhaseHistory {
  constructor(file, { now = () => new Date().toISOString() } = {}) {
    this.file = file;
    this.now = now;
    this.tickets = new Map();
    this.loading = null;
    this.saving = Promise.resolve();
    this.error = null;
  }

  ready() {
    this.loading ??= this.load();
    return this.loading;
  }

  async load() {
    let value;
    try { value = JSON.parse(await fs.readFile(this.file, 'utf8')); }
    catch (error) {
      if (error?.code !== 'ENOENT') this.error = `Could not read ${this.file}: ${error.message}`;
      return;
    }
    if (value?.schemaVersion !== 1 || !value.tickets || typeof value.tickets !== 'object') { this.error = `Ignored ${this.file}: unknown format`; return; }
    for (const [id, entries] of Object.entries(value.tickets)) {
      if (!Array.isArray(entries)) continue;
      const valid = entries.filter((entry) => PHASES.has(entry?.phase) && typeof entry.at === 'string' && !Number.isNaN(Date.parse(entry.at)));
      if (valid.length) this.tickets.set(id, valid.slice(-ENTRY_LIMIT).map(({ phase, at, first }) => ({ phase, at, ...(first ? { first: true } : {}) })));
    }
  }

  entries(id) {
    return this.tickets.get(id) || [];
  }

  // Records a phase change. Saves only when the phase differs from the last one seen.
  observe(id, phase) {
    const entries = this.entries(id);
    if (entries.at(-1)?.phase === phase) return entries;
    const next = [...entries, { phase, at: this.now(), ...(entries.length ? {} : { first: true }) }].slice(-ENTRY_LIMIT);
    this.tickets.delete(id);
    this.tickets.set(id, next);
    if (this.tickets.size > TICKET_LIMIT) this.tickets.delete(this.tickets.keys().next().value);
    this.save();
    return next;
  }

  save() {
    const content = `${JSON.stringify({ schemaVersion: 1, tickets: Object.fromEntries(this.tickets) }, null, 2)}\n`;
    this.saving = this.saving.then(async () => {
      const temp = `${this.file}.${process.pid}.tmp`;
      try {
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        await fs.writeFile(temp, content);
        await fs.rename(temp, this.file);
        this.error = null;
      } catch (error) {
        this.error = `Could not save ${this.file}: ${error.message}`;
        await fs.rm(temp, { force: true });
      }
    });
    return this.saving;
  }
}
