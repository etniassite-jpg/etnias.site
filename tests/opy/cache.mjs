import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLruCache, cachePolicyForCommunityGet } from '../../preview/server/cache.mjs';
import { createLocalStore } from '../../preview/server/local-store.mjs';
import { sessionAccount } from '../../preview/server/session.mjs';

test('LRU cache: respeita TTL, stateVersion, maxEntries, maxBytes e estatísticas', () => {
  const c = createLruCache({ maxEntries: 2, maxBytes: 100 });
  const t0 = 1_000_000;
  assert.equal(c.set('a', 'val-a', { bytes: 20, ttlMs: 5000, version: 1, now: t0 }), true);
  assert.equal(c.set('b', 'val-b', { bytes: 20, ttlMs: 5000, version: 1, now: t0 }), true);
  assert.equal(c.get('a', { version: 1, now: t0 + 100 }), 'val-a');
  // 'b' é agora LRU e deve ser removido ao inserir 'c'
  assert.equal(c.set('c', 'val-c', { bytes: 20, ttlMs: 5000, version: 1, now: t0 + 200 }), true);
  assert.equal(c.get('b', { version: 1, now: t0 + 250 }), null);
  assert.equal(c.get('a', { version: 1, now: t0 + 250 }), 'val-a');
  // Invalidação instantânea quando stateVersion avança
  assert.equal(c.get('a', { version: 2, now: t0 + 250 }), null);
  // Expiração por TTL
  assert.equal(c.get('c', { version: 1, now: t0 + 6000 }), null);
  // Item maior que maxBytes/3 é ignorado sem esvaziar o cache
  assert.equal(c.set('huge', 'x', { bytes: 50, ttlMs: 5000, version: 1, now: t0 }), false);
  const st = c.stats();
  assert.ok(st.hits >= 2 && st.misses >= 3 && st.evictions >= 1);
});

test('cachePolicyForCommunityGet: views dinâmicas e rate-limited ficam fora do cache', () => {
  assert.equal(cachePolicyForCommunityGet(new URLSearchParams()).cacheable, true);
  assert.equal(cachePolicyForCommunityGet(new URLSearchParams({ view: 'calls' })).ttlMs, 4000);
  assert.equal(cachePolicyForCommunityGet(new URLSearchParams({ view: 'auth_branding' })).shared, true);
  assert.equal(cachePolicyForCommunityGet(new URLSearchParams({ view: 'auth_branding', draft: '1' })).shared, false);
  for (const uncached of ['search', 'admin', 'username_check', 'username_available', 'realtime_health', 'geo', 'link']) {
    assert.equal(cachePolicyForCommunityGet(new URLSearchParams({ view: uncached })).cacheable, false, uncached);
  }
});

test('local-store: coalescing de escritas, flush seguro, stateVersion e limpeza de chatTyping', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-cache-store-'));
  const prevFlush = process.env.OPY_STORE_FLUSH_MS;
  process.env.OPY_STORE_FLUSH_MS = '250';
  try {
    const store = createLocalStore(dir, () => ({ posts: [], accounts: [], chatTyping: { k: 1 } }));
    const v0 = store.getStateVersion();
    await store.transact(d => { d.posts.push({ id: 'p1' }); d.chatTyping = { a: 1 }; });
    await store.transact(d => { d.posts.push({ id: 'p2' }); });
    assert.ok(store.getStateVersion() >= v0 + 2);
    // Erro de validação 4xx não descarta escritas pendentes em memória
    await assert.rejects(() => store.transact(() => { throw Object.assign(new Error('bad'), { status: 400 }); }), e => e.status === 400);
    await store.flush();
    const disk = JSON.parse(await readFile(join(dir, 'community.json'), 'utf8'));
    assert.equal(disk.posts.length, 2);
    assert.equal('chatTyping' in disk, false, 'chatTyping volátil não é gravado em disco');
  } finally {
    if (prevFlush === undefined) delete process.env.OPY_STORE_FLUSH_MS;
    else process.env.OPY_STORE_FLUSH_MS = prevFlush;
    await rm(dir, { recursive: true, force: true });
  }
});

test('sessionAccount: índice O(1) encontra conta ativa e acompanha novas contas adicionadas', () => {
  const future = Date.now() + 60_000;
  const a1 = { id: '11111111-1111-4111-8111-111111111111', sessions: [{ id: 's1', expiresAt: future }] };
  const a2 = { id: '22222222-2222-4222-8222-222222222222', sessions: [{ id: 's2', expiresAt: future }] };
  const state = { accounts: [a1] };
  assert.equal(sessionAccount(state, { accountId: a1.id, id: 's1', expiresAt: future }), a1);
  assert.equal(sessionAccount(state, { accountId: a2.id, id: 's2', expiresAt: future }), null);
  state.accounts.push(a2);
  assert.equal(sessionAccount(state, { accountId: a2.id, id: 's2', expiresAt: future }), a2);
  assert.equal(sessionAccount(state, { accountId: a2.id, id: 'wrong', expiresAt: future }), null);
});
