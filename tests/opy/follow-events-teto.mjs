// UTAC 037 (Frente B): o histórico de «novo seguidor» não pode perder eventos em silêncio.
// Antes: slice(-5000) em account.mjs e em community.mjs — a produção já estava em 5000 (UTAC 041.1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendFollowEvent, accountAction, FOLLOW_EVENTS_MAX, FOLLOW_EVENTS_WARN_AT, _resetFollowEventsWarn } from '../../preview/server/account.mjs';
import { createSqliteStore } from '../../preview/server/sqlite-store.mjs';

const events = n => Array.from({ length: n }, (_, i) => ({ from: 'a' + i, to: 'id:alvo', at: 1700000000000 + i }));
const quiet = () => { const lines = []; const log = line => lines.push(line); log.lines = lines; return log; };

test('o 5001.º evento não apaga o mais antigo (o slice(-5000) apagava)', () => {
  _resetFollowEventsWarn();
  const state = { followEvents: events(5000) };
  const log = quiet();
  appendFollowEvent(state, { from: 'novo', to: 'id:alvo', at: 1800000000000 }, log);
  assert.equal(state.followEvents.length, 5001);
  assert.equal(state.followEvents[0].from, 'a0', 'o evento mais antigo continua lá');
  assert.equal(state.followEvents.at(-1).from, 'novo');
  assert.deepEqual(log.lines, [], 'longe do teto não há aviso');
});

test('no teto descarta o mais antigo, mas nunca em silêncio', () => {
  _resetFollowEventsWarn();
  const state = { followEvents: events(FOLLOW_EVENTS_MAX) };
  const log = quiet();
  appendFollowEvent(state, { from: 'novo', to: 'id:alvo', at: 1800000000000 }, log);
  assert.equal(state.followEvents.length, FOLLOW_EVENTS_MAX);
  assert.equal(state.followEvents[0].from, 'a1');
  assert.equal(log.lines.length, 1);
  assert.match(log.lines[0], /teto de 50000 atingido: 1 evento\(s\) mais antigo\(s\) descartado\(s\)/);
});

test('ao cruzar 80% avisa uma vez por processo', () => {
  _resetFollowEventsWarn();
  assert.equal(FOLLOW_EVENTS_WARN_AT, 40000);
  const state = { followEvents: events(FOLLOW_EVENTS_WARN_AT - 2) };
  const log = quiet();
  appendFollowEvent(state, { from: 'x1', to: 'id:alvo', at: 1 }, log);
  assert.deepEqual(log.lines, [], 'abaixo de 80% fica calado');
  appendFollowEvent(state, { from: 'x2', to: 'id:alvo', at: 2 }, log);
  appendFollowEvent(state, { from: 'x3', to: 'id:alvo', at: 3 }, log);
  assert.equal(log.lines.length, 1);
  assert.match(log.lines[0], /40000 de 50000 \(80%\)/);
});

test('lista ausente começa vazia; lista corrompida falha com erro visível', () => {
  const vazio = {};
  appendFollowEvent(vazio, { from: 'a', to: 'id:b', at: 1 }, quiet());
  assert.deepEqual(vazio.followEvents, [{ from: 'a', to: 'id:b', at: 1 }]);
  const corrompido = { followEvents: { a: 1 } };
  assert.throws(() => appendFollowEvent(corrompido, { from: 'a', to: 'id:b', at: 1 }, quiet()), /followEvents corrompido/);
  assert.deepEqual(corrompido.followEvents, { a: 1 }, 'não troca o dado corrompido por uma lista vazia');
});

test('aceitar pedido de seguir (account.mjs) passa dos 5000 sem apagar', () => {
  _resetFollowEventsWarn();
  const account = { id: 'alvo', name: 'Alvo', sessions: [] };
  const state = { accounts: [account], followEvents: events(5000), followRequests: { 'id:alvo': ['id:fa'] }, follows: {} };
  accountAction(state, account, { action: 'follow_request_accept', key: 'id:fa' }, 's1');
  assert.equal(state.followEvents.length, 5001);
  assert.equal(state.followEvents[0].from, 'a0');
  assert.deepEqual(state.follows.fa, ['id:alvo']);
});

test('seguir direto (community.mjs) usa o mesmo caminho: nenhum escritor com slice próprio', async () => {
  for (const file of ['account.mjs', 'community.mjs']) {
    const src = await readFile(new URL(`../../preview/server/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /state\.followEvents\s*=\s*\[/, `${file} não reatribui followEvents com teto próprio`);
    // SEG4 (B-M2): nem reatribuição de qualquer forma, nem corte direto na lista — só o appendFollowEvent mexe nela.
    assert.doesNotMatch(src, /followEvents\s*(?:=(?!=)|\.\s*(?:splice|slice|shift|pop|filter|length\s*=))/, `${file} não corta followEvents por conta própria`);
  }
  const community = await readFile(new URL('../../preview/server/community.mjs', import.meta.url), 'utf8');
  assert.match(community, /appendFollowEvent\(state, \{ from: me\.id, to: key, at: Date\.now\(\) \}\)/);
});

test('sqlite-store: o push grava e volta igual depois de reabrir (5001, mesma ordem)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-u037-follow-'));
  try {
    await writeFile(join(dir, 'community.json'), JSON.stringify({ version: 2, posts: [], accounts: [], followEvents: events(5000) }), 'utf8');
    const s1 = createSqliteStore(dir, () => ({ version: 2 }));
    await s1.readState();
    await s1.transact(state => appendFollowEvent(state, { from: 'novo', to: 'id:alvo', at: 1800000000000 }, quiet()));
    await s1.flush();
    s1.close?.();
    const s2 = createSqliteStore(dir, () => ({ version: 2 }));
    const { data } = await s2.readState();
    assert.equal(data.followEvents.length, 5001);
    assert.equal(data.followEvents[0].from, 'a0');
    assert.equal(data.followEvents.at(-1).from, 'novo');
    s2.close?.();
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});
