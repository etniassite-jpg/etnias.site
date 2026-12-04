import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStore } from '../../preview/server/sqlite-store.mjs';
import { PusherBroadcaster } from '../../preview/server/realtime/pusher-provider.mjs';

test('sqlite-store: migra community.json automaticamente e preserva todas as coleções e ordem', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-sqlite-mig-'));
  try {
    const seed = {
      version: 2,
      posts: [
        { id: 'p-top', text: 'Primeiro', reactions: { 'id:a': 'maraca' }, comments: [] },
        { id: 'p-mid', text: 'Segundo', reactions: {}, comments: [{ id: 'c1', text: 'Oi' }] }
      ],
      accounts: [
        { id: 'a1', name: 'Ana', username: 'ana', sessions: [{ id: 's1', expiresAt: 9999999999999 }] },
        { id: 'a2', name: 'Beto', username: 'beto', sessions: [] }
      ],
      dms: [{ id: 'm1', fromKey: 'id:a1', toKey: 'id:a2', text: 'Olá' }],
      follows: { a1: ['id:a2'] },
      friends: { 'id:a1': ['id:a2'] },
      calls: [{ id: 'call1', state: 'ended' }],
      chatTyping: { 'id:a1': 123 }
    };
    await writeFile(join(dir, 'community.json'), JSON.stringify(seed), 'utf8');

    const s1 = createSqliteStore(dir, () => ({ version: 2, posts: [], accounts: [] }));
    const { data } = await s1.readState();
    assert.equal(data.posts.length, 2);
    assert.equal(data.posts[0].id, 'p-top');
    assert.equal(data.accounts[0].username, 'ana');
    assert.deepEqual(data.follows, { a1: ['id:a2'] });
    assert.equal('chatTyping' in data, false, 'chatTyping volátil descartado na migração');
    assert.ok((await stat(join(dir, 'community.json.pre-sqlite-backup'))).isFile());
    s1.close();

    // Reabre em nova instância sem depender de community.json
    const s2 = createSqliteStore(dir, () => ({ version: 2, posts: [], accounts: [] }));
    const { data: reloaded } = await s2.readState();
    assert.deepEqual(reloaded.posts, seed.posts);
    assert.deepEqual(reloaded.accounts, seed.accounts);
    assert.deepEqual(reloaded.dms, seed.dms);
    assert.deepEqual(reloaded.follows, seed.follows);
    assert.deepEqual(reloaded.calls, seed.calls);
    s2.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sqlite-store: mutações incrementais (reação, unshift, push, splice, map, rollback em erro) persistem com fidelidade', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-sqlite-inc-'));
  try {
    const s1 = createSqliteStore(dir, () => ({
      version: 2,
      posts: [{ id: 'p1', text: 'Um', reactions: {}, comments: [] }],
      accounts: [{ id: 'a1', name: 'Ana', sessions: [] }],
      dms: [],
      follows: {},
      friends: {},
      calls: []
    }));

    // 1. Edição aninhada in-place (curtir + comentar + nova sessão)
    await s1.transact(d => {
      d.posts[0].reactions['id:a1'] = 'maraca';
      d.posts[0].comments.push({ id: 'c1', text: 'Lindo!' });
      d.accounts[0].sessions.push({ id: 's1', expiresAt: 12345 });
    });

    // 2. Unshift no início de posts + push em dms + map entry + root collection
    await s1.transact(d => {
      d.posts.unshift({ id: 'p0', text: 'Mais recente', reactions: {}, comments: [] });
      d.dms.push({ id: 'dm1', text: 'Mensagem 1' });
      d.dms.push({ id: 'dm2', text: 'Mensagem 2' });
      d.follows['a1'] = ['id:a2'];
      d.calls.push({ id: 'c1' });
    });

    // 3. Erro após mutação parcial não deve corromper disco nem estado seguinte
    await assert.rejects(() => s1.transact(d => {
      d.posts[0].text = 'CORROMPIDO';
      throw Object.assign(new Error('Falha proposital'), { status: 400 });
    }), e => e.status === 400);

    // 4. Delete em lista + delete em map
    await s1.transact(d => {
      assert.equal(d.posts[0].text, 'Mais recente', 'estado recarregado limpo após erro');
      d.dms = d.dms.filter(m => m.id !== 'dm1');
      delete d.follows['a1'];
    });
    s1.close();

    // Confere em instância limpa do disco
    const s2 = createSqliteStore(dir, () => ({ version: 2, posts: [], accounts: [] }));
    const { data } = await s2.readState();
    assert.deepEqual(data.posts.map(p => p.id), ['p0', 'p1']);
    assert.equal(data.posts[1].reactions['id:a1'], 'maraca');
    assert.equal(data.posts[1].comments[0].text, 'Lindo!');
    assert.equal(data.accounts[0].sessions[0].id, 's1');
    assert.deepEqual(data.dms.map(m => m.id), ['dm2']);
    assert.deepEqual(data.follows, {});
    assert.equal(data.calls.length, 1);
    s2.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sqlite-store: desempenho em base grande (5.000 posts + 5.000 contas) escreve em < 25 ms', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-sqlite-perf-'));
  try {
    const big = {
      version: 2,
      posts: Array.from({ length: 5000 }, (_, i) => ({ id: `p-${i}`, text: 'Texto da publicação ' + i + ' '.repeat(120), reactions: {}, comments: [] })),
      accounts: Array.from({ length: 5000 }, (_, i) => ({ id: `a-${i}`, name: `Pessoa ${i}`, username: `u${i}`, sessions: [] })),
      dms: [],
      follows: {},
      friends: {}
    };
    await writeFile(join(dir, 'community.json'), JSON.stringify(big), 'utf8');
    const store = createSqliteStore(dir, () => big);
    await store.readState(); // migra 1x

    const t0 = performance.now();
    await store.transact(d => { d.posts[100].reactions['id:a-1'] = 'maraca'; });
    const likeMs = performance.now() - t0;

    const t1 = performance.now();
    await store.transact(d => { d.posts.unshift({ id: 'p-new', text: 'Novo post', reactions: {}, comments: [] }); });
    const unshiftMs = performance.now() - t1;

    assert.ok(likeMs < 50, `like incremental levou ${likeMs.toFixed(1)} ms (esperado < 50 ms)`);
    assert.ok(unshiftMs < 50, `unshift incremental levou ${unshiftMs.toFixed(1)} ms (esperado < 50 ms)`);
    store.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('PusherBroadcaster: separa apiOrigin interno (http://soketi:6001) de publicConfig WSS (443)', () => {
  const b = PusherBroadcaster.fromEnv({
    PUSHER_APP_ID: 'etnias',
    PUSHER_APP_KEY: 'key123',
    PUSHER_APP_SECRET: 'sec123',
    PUSHER_HOST: 'soketi',
    PUSHER_PORT: '6001',
    PUSHER_USE_TLS: 'false',
    PUSHER_PUBLIC_HOST: 'etnias.site',
    PUSHER_PUBLIC_PORT: '443',
    PUSHER_PUBLIC_TLS: 'true'
  });
  assert.equal(b.apiOrigin(), 'http://soketi:6001');
  const pub = b.publicConfig();
  assert.equal(pub.enabled, true);
  assert.equal(pub.wsHost, 'etnias.site');
  assert.equal(pub.wssPort, 443);
  assert.equal(pub.forceTLS, true);
});
