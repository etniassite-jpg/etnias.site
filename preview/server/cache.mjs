// Bounded in-memory LRU cache with TTL and stateVersion invalidation.
// Zero external dependencies; used for API response caching (including fast 304 ETag) and hot static files.

export function createLruCache({ maxEntries = 256, maxBytes = 32 * 1024 * 1024 } = {}) {
  const store = new Map();
  let currentBytes = 0;
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  function removeEntry(key) {
    const entry = store.get(key);
    if (!entry) return;
    store.delete(key);
    currentBytes = Math.max(0, currentBytes - entry.bytes);
  }

  function get(key, { version = null, now = Date.now() } = {}) {
    const entry = store.get(key);
    if (!entry) {
      misses++;
      return null;
    }
    if ((entry.expiresAt && entry.expiresAt <= now) || (version !== null && entry.version !== version)) {
      removeEntry(key);
      misses++;
      return null;
    }
    // Promote to most-recently-used.
    store.delete(key);
    store.set(key, entry);
    hits++;
    return entry.value;
  }

  function set(key, value, { bytes = 0, ttlMs = 0, version = null, now = Date.now() } = {}) {
    const size = Math.max(0, Number(bytes) || 0);
    // Avoid letting a single huge payload flush the entire cache.
    if (size > Math.floor(maxBytes / 3)) return false;
    removeEntry(key);
    while ((store.size >= maxEntries || currentBytes + size > maxBytes) && store.size > 0) {
      const oldestKey = store.keys().next().value;
      removeEntry(oldestKey);
      evictions++;
    }
    store.set(key, {
      value,
      bytes: size,
      version,
      expiresAt: ttlMs > 0 ? now + ttlMs : 0
    });
    currentBytes += size;
    return true;
  }

  function clear() {
    store.clear();
    currentBytes = 0;
  }

  function stats() {
    return {
      entries: store.size,
      bytes: currentBytes,
      maxEntries,
      maxBytes,
      hits,
      misses,
      evictions,
      hitRate: hits + misses > 0 ? Number((hits / (hits + misses)).toFixed(4)) : 0
    };
  }

  return { get, set, delete: removeEntry, clear, stats };
}

const SHARED_LONG_VIEWS = new Set(['auth_branding', 'organization']);
const USER_LONG_VIEWS = new Set(['realtime_config', 'stickers', 'sounds', 'i18n', 'community_meta']);
const FAST_POLL_VIEWS = new Set(['calls', 'gcalls']);
const USER_STANDARD_VIEWS = new Set([
  '',
  'chat', 'notifications', 'posts', 'profile',
  'pages', 'page', 'blogs', 'blog', 'blog_article', 'my_blog',
  'events', 'event', 'my_agenda', 'jobs', 'job', 'jobs_portal',
  'coletas', 'coleta', 'coleta_portal', 'market_hub', 'conexao',
  'area', 'saberes', 'plans', 'account', 'extras', 'reactors', 'live'
]);

export function cachePolicyForCommunityGet(searchParams) {
  const view = String(searchParams.get('view') || '');
  if (view === 'auth_branding' && searchParams.get('draft') === '1') {
    return { cacheable: true, ttlMs: 15_000, shared: false };
  }
  if (SHARED_LONG_VIEWS.has(view)) {
    return { cacheable: true, ttlMs: 60_000, shared: true };
  }
  if (USER_LONG_VIEWS.has(view)) {
    return { cacheable: true, ttlMs: 60_000, shared: false };
  }
  if (FAST_POLL_VIEWS.has(view)) {
    return { cacheable: true, ttlMs: 4_000, shared: false };
  }
  if (USER_STANDARD_VIEWS.has(view)) {
    return { cacheable: true, ttlMs: 12_000, shared: false };
  }
  // search, username_check, username_available, admin, realtime_health, geo, link remain uncached.
  return { cacheable: false, ttlMs: 0, shared: false };
}
