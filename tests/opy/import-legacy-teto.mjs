// UTAC 041 (dívida D-040-2): scripts/opy-import-legacy.mjs escrevia `friends` dos dois lados sem
// teto — um legado com mais de 200 amizades mútuas gravava listas acima de 200. Contrato: no fecho do
// import o mesmo `capFriends` do 039.2 corta o excedente dos DOIS lados (quem sai de uma lista sai
// também da outra) e cada corte fica no log. Antes da correção, o teste de >200 falha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeLegacy, accountIdOf } from '../../scripts/opy-import-legacy.mjs';
import { FRIENDS_MAX, _resetCapWarns } from '../../preview/server/caps.mjs';

const account = (legacyId, username) => ({ legacyId, username, name: username, bio: '', googleKey: `${username}@x.com`, phone: '', avatarUrl: '', coverUrl: '', createdAt: 1000 * legacyId, lastSeenAt: 2000, verified: false, legacyPassword: '$2y$10$' + 'a'.repeat(53) });

test('import com mais de 200 amizades mútuas fecha em 200 dos dois lados e loga o corte', () => {
  _resetCapWarns();
  const TOTAL = 230; // 230 amigos mútuos com a conta 1 ⇒ 231 com o próprio par (o import não cria a auto-amizade)
  const accounts = [account(1, 'central')];
  for (let i = 2; i <= TOTAL; i++) accounts.push(account(i, 'p' + i));
  const follows = [];
  for (let i = 2; i <= TOTAL; i++) { follows.push([1, i]); follows.push([i, 1]); } // amizade = follow mútuo
  const state = {};
  const linhas = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => { linhas.push(args.join(' ')); };
  let report;
  try {
    report = mergeLegacy(state, { generatedAt: 1, accounts, communities: [], posts: [], follows });
  } finally {
    console.warn = warnOriginal;
  }
  const central = 'id:' + accountIdOf(1);
  assert.equal(state.friends[central].length, FRIENDS_MAX, 'a conta central fecha em 200');
  assert.equal(report.friends, TOTAL - 1, 'o import contou as amizades novas que criou');
  assert.ok(state.friends[central].includes('id:' + accountIdOf(TOTAL)), 'ficou com a amizade mais recente do legado');

  // Teto simétrico: ninguém ficou com a central na lista sem a central o ter.
  const meioAMeio = state.friends[central].filter(k => !(state.friends[k] || []).includes(central));
  assert.deepEqual(meioAMeio, [], 'nenhuma amizade pela metade');
  // Cada cortada perdeu a central dos dois lados.
  const cortadas = [];
  for (let i = 2; i <= TOTAL; i++) {
    const k = 'id:' + accountIdOf(i);
    if (!state.friends[central].includes(k)) {
      cortadas.push(k);
      assert.ok(!(state.friends[k] || []).includes(central), 'a cortada continua com a central na lista');
    }
  }
  assert.equal(cortadas.length, TOTAL - 1 - FRIENDS_MAX, 'saíram as mais antigas, na quantidade certa');

  const log = linhas.join('\n');
  assert.match(log, new RegExp(`\\[friends\\] teto de 200 atingido: ${TOTAL - 1 - FRIENDS_MAX}`), 'o descarte foi logado');
  assert.match(log, /corte simétrico/, 'o corte bilateral foi logado');
  assert.match(log, /UTAC 039\.2/, 'a linha do teto nomeia o 039.2 (origem do teto)');
});
