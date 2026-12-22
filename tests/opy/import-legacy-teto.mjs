// UTAC 041 (dívida D-040-2): scripts/opy-import-legacy.mjs escrevia `friends` dos dois lados sem
// teto — um legado com mais de 200 amizades mútuas gravava listas acima de 200. Contrato: no fecho do
// import o mesmo `capFriends` do 039.2 corta o excedente dos DOIS lados (quem sai de uma lista sai
// também da outra) e cada corte fica no log; e o import não acrescenta amizade a quem já está no teto,
// senão cada reexecução repunha as cortadas e o import deixava de ser idempotente (achado 2 do
// validador do 041: antes da correção, o teste de >200 falha).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeLegacy, accountIdOf } from '../../scripts/opy-import-legacy.mjs';
import { FRIENDS_MAX, _resetCapWarns } from '../../preview/server/caps.mjs';

const account = (legacyId, username) => ({ legacyId, username, name: username, bio: '', googleKey: `${username}@x.com`, phone: '', avatarUrl: '', coverUrl: '', createdAt: 1000 * legacyId, lastSeenAt: 2000, verified: false, legacyPassword: '$2y$10$' + 'a'.repeat(53) });

function legadoDeAmizades(total) { // total = contas p2..pN, todas com amizade mútua com a conta 1
  const accounts = [account(1, 'central')];
  for (let i = 2; i <= total; i++) accounts.push(account(i, 'p' + i));
  const follows = [];
  for (let i = 2; i <= total; i++) { follows.push([1, i]); follows.push([i, 1]); }
  return { generatedAt: 1, accounts, communities: [], posts: [], follows };
}

test('import com mais de 200 amizades mútuas fecha em 200 dos dois lados, não acrescenta o excedente e loga', () => {
  _resetCapWarns();
  const TOTAL = 230; // 229 amizades mútuas com a conta 1
  const input = legadoDeAmizades(TOTAL);
  const state = {};
  const linhas = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => { linhas.push(args.join(' ')); };
  let report;
  try { report = mergeLegacy(state, input); } finally { console.warn = warnOriginal; }

  const central = 'id:' + accountIdOf(1);
  assert.equal(state.friends[central].length, FRIENDS_MAX, 'a conta central fecha em 200');
  assert.equal(report.friends, FRIENDS_MAX, 'entraram 200 amizades (as do legado, até ao teto)');
  assert.equal(report.friendsSkipped, TOTAL - 1 - FRIENDS_MAX, '29 ficaram de fora por o lado já estar no teto');

  // Teto simétrico: ninguém ficou com a central na lista sem a central o ter.
  const meioAMeio = state.friends[central].filter(k => !(state.friends[k] || []).includes(central));
  assert.deepEqual(meioAMeio, [], 'nenhuma amizade pela metade');
  const cortadas = [];
  for (let i = 2; i <= TOTAL; i++) {
    const k = 'id:' + accountIdOf(i);
    if (!state.friends[central].includes(k)) {
      cortadas.push(k);
      assert.ok(!(state.friends[k] || []).includes(central), 'a que ficou de fora não tem a central na lista');
    }
  }
  assert.equal(cortadas.length, TOTAL - 1 - FRIENDS_MAX, 'ficaram de fora as mais antigas, na quantidade certa');

  const log = linhas.join('\n');
  assert.match(log, /\[friends\] import: 29 amizade\(s\) do legado não entraram/, 'as que não entraram são logadas');
  assert.match(log, /teto de 200 \(UTAC 041\)/, 'a linha nomeia o 041');
  assert.doesNotMatch(log, /teto de 200 atingido/, 'não houve corte: o import não passou do teto');
});

test('import é idempotente acima de 200: a segunda execução não muda nada', () => {
  _resetCapWarns();
  const input = legadoDeAmizades(230);
  const state = {};
  const warnOriginal = console.warn;
  console.warn = () => {};
  let primeira, segunda, depoisDaPrimeira;
  try {
    primeira = mergeLegacy(state, input);
    depoisDaPrimeira = JSON.stringify(state.friends);
    segunda = mergeLegacy(state, input);
  } finally { console.warn = warnOriginal; }
  assert.equal(primeira.friends, 200, 'a 1.ª importa até ao teto');
  assert.equal(segunda.friends, 0, 'a 2.ª não importa nenhuma amizade nova');
  assert.equal(segunda.friendsSkipped, 29, 'as 29 continuam de fora');
  assert.equal(JSON.stringify(state.friends), depoisDaPrimeira, 'a lista de amigos fica exatamente igual');
});

test('lista já acima de 200 no estado: o teto simétrico do 039.2 corta e loga (quem sai de um lado sai do outro)', () => {
  _resetCapWarns();
  const central = 'id:' + accountIdOf(1);
  const antigos = Array.from({ length: 230 }, (_, i) => `id:aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`);
  const state = { friends: { [central]: [...antigos] } };
  for (const k of antigos) state.friends[k] = [central, 'id:outra'];
  const input = legadoDeAmizades(2); // a conta 2 é nova e amiga da central
  const linhas = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => { linhas.push(args.join(' ')); };
  let report;
  try { report = mergeLegacy(state, input); } finally { console.warn = warnOriginal; }

  assert.equal(state.friends[central].length, FRIENDS_MAX, 'a lista da central fecha em 200');
  assert.equal(report.friendsSkipped, 1, 'a amizade do legado ficou de fora: a central já estava no teto');
  assert.equal(report.friends, 0, 'nenhuma amizade nova');
  const nova = 'id:' + accountIdOf(2);
  assert.ok(!state.friends[central].includes(nova), 'a central não ganhou a conta 2');
  assert.ok(!(state.friends[nova] || []).includes(central), 'nem a conta 2 ganhou a central');
  const log = linhas.join('\n');
  assert.match(log, /\[friends\] teto de 200 atingido: 30/, 'o corte do excedente foi logado (230 − 200)');
  assert.match(log, /corte simétrico/, 'o corte bilateral foi logado');
  const cortadas = antigos.filter(k => !state.friends[central].includes(k));
  assert.deepEqual(cortadas, antigos.slice(0, 30), 'saíram as 30 mais antigas (230 − 200)');
  for (const k of cortadas) assert.deepEqual(state.friends[k], ['id:outra'], 'cada cortada perdeu a central e manteve o resto');
});

test('import é idempotente mesmo quando o corte de uma lista acima de 200 abre vaga noutra', () => {
  _resetCapWarns();
  const [c1, c2, c3] = [1, 2, 3].map(n => 'id:' + accountIdOf(n));
  const chaves = (letra, n) => Array.from({ length: n }, (_, i) => `id:${letra.repeat(8)}-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`);
  // A conta 1 tem 201 e a mais antiga é a 2; a 2 está cheia (200). Cortar 1–2 deixa a 2 com 199.
  const state = { friends: { [c1]: [c2, ...chaves('a', 200)], [c2]: [c1, ...chaves('b', 199)] } };
  const accounts = [account(1, 'um'), account(2, 'dois'), account(3, 'tres'), account(4, 'quatro')];
  // No legado, 2↔3 e 1↔4 são amigos.
  const input = { generatedAt: 1, accounts, communities: [], posts: [], follows: [[2, 3], [3, 2], [1, 4], [4, 1]] };
  const warnOriginal = console.warn;
  console.warn = () => {};
  let segunda, depoisDaPrimeira;
  try {
    mergeLegacy(state, input);
    depoisDaPrimeira = JSON.stringify(state.friends);
    segunda = mergeLegacy(state, input);
  } finally { console.warn = warnOriginal; }
  assert.equal(segunda.friends, 0, 'a 2.ª execução não importa nada');
  assert.equal(JSON.stringify(state.friends), depoisDaPrimeira, 'a 2.ª execução não muda as listas');
  assert.ok(state.friends[c2].includes(c3) && state.friends[c3].includes(c2), 'a vaga aberta pelo corte foi usada logo na 1.ª');
});
