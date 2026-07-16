import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = join(__dirname, '..', 'output', 'cache.json');

const store = new Map();

// Seed from the last run so a Claude Desktop restart doesn't cold-start every
// TTL window (financials are cached 6h — losing that on every relaunch was
// the whole point of caching). Expired entries are dropped on load.
(function loadFromDisk() {
  try {
    const raw = JSON.parse(readFileSync(CACHE_FILE, 'utf-8'));
    const now = Date.now();
    for (const [key, entry] of Object.entries(raw)) {
      if (entry?.expiresAt > now) store.set(key, entry);
    }
  } catch {
    // No cache file yet, or it's corrupt — start empty either way.
  }
})();

let dirty = false;
let persistTimer = null;

function persist() {
  dirty = false;
  try {
    if (!existsSync(dirname(CACHE_FILE))) mkdirSync(dirname(CACHE_FILE), { recursive: true });
    writeFileSync(CACHE_FILE, JSON.stringify(Object.fromEntries(store)));
  } catch (err) {
    process.stderr.write(`[tijori-mcp] cache persist failed: ${err.message}\n`);
  }
}

// Debounced — a single tool call can fire several set()s (e.g. per-chart
// caching in getRevenueMix); no need to hit disk for each one.
function schedulePersist() {
  dirty = true;
  if (persistTimer) return;
  persistTimer = setTimeout(() => { persistTimer = null; persist(); }, 2000);
}

// Safety net for the debounce window: flush synchronously on process exit
// (covers the SIGINT/SIGTERM → process.exit(0) path in src/index.js too,
// since 'exit' fires either way).
process.on('exit', () => { if (dirty) persist(); });

export function get(key) {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { store.delete(key); schedulePersist(); return null; }
  return entry.value;
}

export function set(key, value, ttlMs) {
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  schedulePersist();
}

export const TTL = {
  FINANCIALS:    6 * 60 * 60 * 1000,
  SHAREHOLDING:  6 * 60 * 60 * 1000,
  MACRO:         1 * 60 * 60 * 1000,
  RAW_MATERIALS: 1 * 60 * 60 * 1000,
  MARKETS:       15 * 60 * 1000,
  SEARCH:         5 * 60 * 1000,
  METRICS:       30 * 60 * 1000,
};
