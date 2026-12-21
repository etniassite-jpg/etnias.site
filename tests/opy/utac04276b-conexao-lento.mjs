// UTAC 042.7.6b — abrir o /conexao/ custava segundos de processador: o conexaoDiscoveryView() chamava, para cada conta,
// canMessage() (que procurava a conta outra vez em todas) e relationOf() (que percorre as mensagens diretas todas). O custo
// crescia com o quadrado do n.º de contas. Aqui contam-se as passagens, não os milissegundos, para o teste não oscilar no CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { conexaoDiscoveryView } from '../../preview/server/conexao.mjs';
import { canMessage } from '../../preview/server/account.mjs';
import { relationOf } from '../../preview/server/chat.mjs';

const AGORA = Date.UTC(2026, 11, 21, 12), id = i => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, k = i => 'id:' + id(i);
function estado(n) {
  const accounts = Array.from({ length: n }, (_, i) => ({ id: id(i), name: 'Pessoa ' + i, username: 'p' + i, createdAt: i, conexao: { interests: i % 3 ? [] : ['Tecnologia'] },
    ...(i % 4 === 1 ? { privacy: { messages: 'friends' } } : {}), ...(i % 10 === 7 ? { privacy: { profile: 'friends' } } : {}) }));
  return { accounts, communities: [], events: [], pages: [], posts: [],
    friends: { [k(0)]: [k(5), k(8)], [k(5)]: [k(0)], [k(8)]: [k(0)] }, follows: { [id(0)]: [k(2), k(3)], [id(2)]: [k(0)], [id(4)]: [k(0)] },
    dms: [{ fromKey: k(0), toKey: k(6) }, { fromKey: k(9), toKey: k(0) }, { fromKey: k(0), toKey: k(10) }, { fromKey: k(10), toKey: k(0) }],
    chatConsent: { [`${k(0)}|${k(11)}`]: { status: 'accepted', by: k(0) }, [`${k(0)}|${k(12)}`]: { status: 'declined', by: k(0) } } };
}
const ver = (s, p = {}) => conexaoDiscoveryView(s, { id: id(0) }, new URLSearchParams({ radiusKm: '50', ...p }), {}, AGORA);
// Conta as passagens por .find()/.some() sem mudar o resultado.
function contar(lista) { const n = { find: 0, some: 0 }; for (const m of ['find', 'some']) Object.defineProperty(lista, m, { value(...a) { n[m]++; return Array.prototype[m].apply(this, a); } }); return n; }

test('o n.º de passagens não cresce com o n.º de contas', () => {
  for (const n of [100, 1000]) {
    const s = estado(n), contas = contar(s.accounts), dms = contar(s.dms), r = ver(s);
    assert.equal(r.totalAvailable, n - 1);
    assert.ok(contas.find <= 3, `${n} contas: ${contas.find} procuras em accounts`);
    assert.ok(dms.some <= 2 * r.profiles.length, `${n} contas: ${dms.some} passagens pelas mensagens`);
  }
});

test('cada cartão mantém canMessage e chatRelation com o valor das funções de origem', () => {
  const s = estado(60), r = ver(s), tipos = new Set(), pode = new Set();
  assert.equal(r.profiles.length, 59);
  for (const p of r.profiles) {
    assert.equal(p.canMessage, canMessage(s, id(0), p.key), p.name); assert.equal(p.chatRelation, relationOf(s, k(0), p.key), p.name);
    tipos.add(p.chatRelation); pode.add(p.canMessage);
  }
  assert.deepEqual([...tipos].sort(), ['accepted', 'declined_in', 'none', 'request_in', 'request_out']); assert.deepEqual(pode, new Set([true, false]));
  assert.equal(r.profiles.find(p => p.key === k(5)).canMessage, true, 'amizade abre a mensagem a quem só recebe de amigos');
});

test('canMessage() com e sem a conta passada dá o mesmo, incluindo conta desativada, inexistente e grupo', () => {
  const s = estado(20); s.accounts[12].deactivatedAt = 1; // a 12 aceita mensagens de todos: só a desativação a fecha
  for (const a of s.accounts) assert.equal(canMessage(s, id(0), 'id:' + a.id, a), canMessage(s, id(0), 'id:' + a.id), a.name);
  assert.equal(s.accounts[12].privacy, undefined); assert.equal(canMessage(s, id(0), k(12), s.accounts[12]), false); assert.equal(canMessage(s, id(0), k(12)), false); assert.equal(canMessage(s, id(0), k(999)), true); assert.equal(canMessage(s, id(0), 'group:x'), true);
});

test('a resposta continua a levar 80 perfis, com o mesmo formato em todos', () => {
  const s = estado(200), r = ver(s, { sort: 'recent' });
  assert.equal(r.totalAvailable, 199); assert.equal(r.profiles.length, 80);
  for (const p of r.profiles) { assert.equal(p.chatRelation, relationOf(s, k(0), p.key), p.name); assert.deepEqual(Object.keys(p).slice(-2), ['canMessage', 'chatRelation'], p.name); }
});
