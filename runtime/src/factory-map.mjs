import fs from 'node:fs/promises';
import path from 'node:path';
import { RuntimeError, runtimeRoot } from './common.mjs';

// The stage keys the dashboard places a ticket on. The dashboard owns their order and names.
export const STAGE_KEYS = ['workspace', 'current-state', 'product', 'technical-plan', 'build', 'ship', 'merged', 'closed'];
const COUNTS = ['sessions', 'parts'];
const FILE_LIMIT = 256 * 1024;

export const FACTORY_MAP_PATH = path.join(runtimeRoot(), '..', 'flow', 'factory-map.json');

const fail = (where, message) => {
  throw new RuntimeError('factory-map-invalid', `factory-map.json ${where}: ${message}`, { where });
};
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const list = (value, where) => Array.isArray(value) ? value : fail(where, 'must be a list');
const optionalText = (value, where) => {
  if (value === undefined) return undefined;
  return isText(value) ? value : fail(where, 'must be text');
};

// Fills each {{name}} in the map's text from the guidance fields.
function fillFields(value, fields, where = '') {
  if (typeof value === 'string') {
    return value.replace(/\{\{([a-z_]+)\}\}/g, (_, name) => typeof fields[name] === 'string' ? fields[name] : fail(where, `uses unknown field {{${name}}}`));
  }
  if (Array.isArray(value)) return value.map((item, index) => fillFields(item, fields, `${where}[${index}]`));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillFields(item, fields, where ? `${where}.${key}` : key)]));
  return value;
}

// Reads the map the dashboard draws, fills its fields, and resolves its names
// to lane and row positions. Each request reads the file again, so an edit
// shows on the next page load.
export async function loadFactoryMap({ file = FACTORY_MAP_PATH, fields = {} } = {}) {
  let content;
  try {
    const handle = await fs.open(file, 'r');
    try {
      if ((await handle.stat()).size > FILE_LIMIT) fail('', `is larger than ${FILE_LIMIT} bytes`);
      content = await handle.readFile('utf8');
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof RuntimeError) throw error;
    throw new RuntimeError(error.code === 'ENOENT' ? 'factory-map-missing' : 'factory-map-invalid', `Could not read ${file}: ${error.message}`, { file });
  }
  let value;
  try { value = JSON.parse(content); } catch (error) { fail('', `is not valid JSON: ${error.message}`); }
  return parseFactoryMap(fillFields(value, fields));
}

export function parseFactoryMap(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('', 'must be an object');
  const lanes = list(value.lanes, 'lanes');
  if (lanes.length === 0) fail('lanes', 'must name at least one lane');
  lanes.forEach((name, index) => { if (!isText(name)) fail(`lanes[${index}]`, 'must be text'); });
  if (new Set(lanes).size !== lanes.length) fail('lanes', 'must not repeat a name');
  const lane = (name, where) => {
    const index = lanes.indexOf(name);
    return index >= 0 ? index : fail(where, `names unknown lane ${JSON.stringify(name)}`);
  };

  const ids = new Set();
  const rowOf = new Map();
  const claim = (id, where) => {
    if (!isText(id)) fail(where, 'must be text');
    if (ids.has(id)) fail(where, `repeats id ${JSON.stringify(id)}`);
    ids.add(id);
  };
  const detail = (item, where) => {
    const kind = optionalText(item.detail, `${where}.detail`);
    const match = optionalText(item.match, `${where}.match`);
    if (kind === 'doc' && !match) fail(`${where}.match`, 'is required for the doc detail');
    if (match && kind !== 'doc') fail(`${where}.match`, 'is used only with the doc detail');
    return { ...(kind ? { detail: kind } : {}), ...(match ? { match } : {}) };
  };

  let lastStage = 0;
  const rows = list(value.rows, 'rows').map((row, rowIndex) => {
    const where = `rows[${rowIndex}]`;
    const stage = STAGE_KEYS.indexOf(row?.stage);
    if (stage < 0) fail(`${where}.stage`, `must be one of ${STAGE_KEYS.join(', ')}`);
    if (stage < lastStage) fail(`${where}.stage`, 'must not come before the stage of the row above');
    lastStage = stage;
    const used = new Set();
    const tiles = list(row.tiles, `${where}.tiles`).map((tile, tileIndex) => {
      const at = `${where}.tiles[${tileIndex}]`;
      claim(tile?.id, `${at}.id`);
      rowOf.set(tile.id, rowIndex);
      const position = lane(tile.lane, `${at}.lane`);
      if (used.has(position)) fail(`${at}.lane`, 'already has a tile in this row');
      used.add(position);
      if (!isText(tile.title)) fail(`${at}.title`, 'must be text');
      if (tile.note !== undefined && typeof tile.note !== 'string') fail(`${at}.note`, 'must be text');
      if (tile.gate !== undefined && typeof tile.gate !== 'boolean') fail(`${at}.gate`, 'must be true or false');
      if (tile.count !== undefined && !COUNTS.includes(tile.count)) fail(`${at}.count`, `must be one of ${COUNTS.join(', ')}`);
      return {
        id: tile.id,
        lane: position,
        title: tile.title,
        note: tile.note ?? '',
        ...(tile.gate ? { gate: true } : {}),
        ...(tile.count ? { count: tile.count } : {}),
        ...detail(tile, at),
      };
    });
    const links = list(row.links ?? [], `${where}.links`).map((link, linkIndex) => {
      const at = `${where}.links[${linkIndex}]`;
      if (!Array.isArray(link) || link.length !== 2) fail(at, 'must be a pair of lane names');
      const [from, to] = [lane(link[0], at), lane(link[1], at)];
      if (from === to) fail(at, 'must join two different lanes');
      return [from, to];
    });
    return { stage: row.stage, tiles, links };
  });
  if (rows.length === 0) fail('rows', 'must have at least one row');

  // A span runs down one lane from the row of one tile to the row of another.
  const span = (item, where) => {
    const [first, last] = ['from', 'to'].map((key) => {
      const row = rowOf.get(item?.[key]);
      return row === undefined ? fail(`${where}.${key}`, `names unknown tile ${JSON.stringify(item?.[key])}`) : row;
    });
    if (last < first) fail(where, 'must not end above where it starts');
    return { lane: lane(item.lane, `${where}.lane`), first, last };
  };
  const spines = list(value.spines ?? [], 'spines').map((spine, index) => span(spine, `spines[${index}]`));
  const callouts = list(value.callouts ?? [], 'callouts').map((callout, index) => {
    const where = `callouts[${index}]`;
    const placed = span(callout, where);
    claim(callout.id, `${where}.id`);
    if (!isText(callout.title)) fail(`${where}.title`, 'must be text');
    if (callout.note !== undefined && typeof callout.note !== 'string') fail(`${where}.note`, 'must be text');
    return { id: callout.id, ...placed, title: callout.title, note: callout.note ?? '', ...detail(callout, where) };
  });
  return { lanes, rows, spines, callouts };
}
