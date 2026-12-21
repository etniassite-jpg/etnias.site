// UTAC 039.2: o teto de friends era 200 com slice(-200) de um lado só — a amizade mais antiga
// saía da lista de quem aceitava e ficava na lista do outro (amizade pela metade, sem aviso).
// Contrato: teto 200 dos DOIS lados, o mais antigo sai primeiro, cada corte vai para o log e
// a 80% sai um aviso (uma vez por processo). Antes da correção, o teste de simetria falha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { initialState } from '../../preview/server/store.mjs';
import { capList, capFriends, FRIENDS_MAX, FRIEND_REQUESTS_MAX, _resetCapWarns } from '../../preview/server/caps.mjs';

const quiet = () => { const lines = []; const log = l => lines.push(l); log.lines = lines; return log; };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('capFriends: a amizade mais antiga sai dos dois lados e o corte fica no log', () => {
  _resetCapWarns();
  assert.equal(FRIENDS_MAX, 200);
  const log = quiet();
  const velha = 'id:00000000-0000-0000-0000-000000000001';
  const state = {
    friends: {
      'id:a': many(200, i => (i === 0 ? velha : `id:a${i}`)),
      [velha]: ['id:a', 'id:outra']
    }
  };
  state.friends['id:a'].push('id:nova');
  capFriends(state, ['id:a', 'id:nova'], { log });
  assert.equal(state.friends['id:a'].length, 200, 'o teto continua 200');
  assert.equal(state.friends['id:a'][0], 'id:a1', 'saiu a mais antiga, não a mais nova');
  assert.equal(state.friends['id:a'].at(-1), 'id:nova', 'a amizade nova ficou');
  assert.deepEqual(state.friends[velha], ['id:outra'], 'a velha deixou de ter id:a como amigo');
  assert.match(log.lines.join('\n'), /teto de 200 atingido: 1/, 'o descarte é logado');
  assert.match(log.lines.join('\n'), /teto de 200 atingido: 1[^\n]*\(UTAC 039\.2\)\./, 'a linha do descarte nomeia o 039.2');
  assert.match(log.lines.join('\n'), /corte simétrico/, 'o corte bilateral é logado');
});

test('capFriends: a 80% avisa uma vez por processo', () => {
  _resetCapWarns();
  const log = quiet();
  const state = { friends: { 'id:b': many(160, i => `id:b${i}`) } };
  capFriends(state, ['id:b'], { log });
  capFriends(state, ['id:b'], { log });
  assert.equal(state.friends['id:b'].length, 160, 'abaixo do teto nada é descartado');
  assert.equal(log.lines.length, 1, 'um aviso só');
  assert.match(log.lines[0], /160 de 200 \(80%\)/);
  assert.match(log.lines[0], /\(UTAC 039\.2\)\.$/, 'o aviso de 80% nomeia o 039.2');
});

test('capList: o rótulo do UTAC vem do chamador (039.2 nos pedidos, 038.1b no resto)', () => {
  _resetCapWarns();
  const log = quiet();
  capList([1, 2, 3], 2, { name: 'pedidos', log, utac: '039.2' });
  assert.match(log.lines[0], /\(UTAC 039\.2\)\.$/, 'quem passa utac: 039.2 recebe 039.2 no descarte');
  const log2 = quiet();
  capList([1, 2], 2, { name: 'antigo', log: log2 });
  assert.match(log2.lines[0], /\(UTAC 038\.1b\)\.$/, 'por omissão continua 038.1b');
  const log3 = quiet();
  capList(many(160, i => i), 200, { name: 'pedidos80', log: log3, utac: '039.2' });
  assert.match(log3.lines[0], /\(UTAC 039\.2\)\.$/, 'o aviso de 80% também usa o rótulo do chamador');
  const log4 = quiet();
  capList(many(160, i => i), 200, { name: 'antigo80', log: log4 });
  assert.match(log4.lines[0], /\(UTAC 038\.1b\)\.$/, 'o aviso de 80% por omissão é 038.1b');
});

// --- o handler verdadeiro, com o estado em memória (mesmo arranjo de privacidade.mjs) ---
let state = initialState();
const media = new Map();
globalThis.opyIntegrationStore = {
  readState: async () => ({ data: structuredClone(state) }),
  transact: async update => { const draft = structuredClone(state); const result = update(draft); state = draft; return { data: structuredClone(state), result }; },
  saveMedia: async (id, bytes, type) => media.set(id, { bytes, type }),
  readMedia: async id => { const value = media.get(id); return value && { statusCode: 200, stream: new Blob([value.bytes]).stream(), blob: { contentType: value.type } }; },
  deleteMedia: async id => media.delete(id),
  archiveAvatar: post => post.avatar || ''
};
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/preview/server/community.mjs') && specifier === './store.mjs') return { url: 'opy-test:store', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'opy-test:store') return { format: 'module', source: 'export const {readState,transact,saveMedia,readMedia,deleteMedia,archiveAvatar}=globalThis.opyIntegrationStore; export const mediaFile = globalThis.opyIntegrationStore?.mediaFile || (async () => null); export const localDataDir = globalThis.opyIntegrationStore?.localDataDir || (() => ""); export const getStateVersion = globalThis.opyIntegrationStore?.getStateVersion || (() => 0); export const flushState = globalThis.opyIntegrationStore?.flushState || (async () => {});', shortCircuit: true };
    return next(url, context);
  }
});
process.env.OPY_SESSION_SECRET = 'integration-test-secret-isolated-2026-only';
const { default: handler } = await import('../../preview/server/community.mjs');
const host = '127.0.0.1:8199';
async function api(body, cookie = '') {
  const headers = {};
  const response = { statusCode: 200, setHeader: (name, value) => { headers[name.toLowerCase()] = value; }, end: value => { response.output = value; } };
  await handler({ method: body ? 'POST' : 'GET', url: '/api/community' + (body?.query || ''), headers: { cookie, origin: 'http://' + host, host }, body }, response);
  return { status: response.statusCode, cookie: headers['set-cookie']?.split(';')[0] || '', data: JSON.parse(response.output) };
}
const profile = name => ({ acceptTerms: true, action: 'register', username: name, name, password: 'Test-only-2026', googleKey: name + '@example.com', phone: '11912345678' });

test('aceitar amizade com 200 amigos corta a mais antiga dos dois lados (produção: community.mjs)', async () => {
  _resetCapWarns();
  const ana = await api(profile('ana.teto')), bia = await api(profile('bia.teto'));
  assert.equal(ana.status, 200, 'ana registada');
  assert.equal(bia.status, 200, 'bia registada');
  const anaKey = `id:${state.accounts.find(a => a.username === 'ana.teto').id}`;
  const biaKey = `id:${state.accounts.find(a => a.username === 'bia.teto').id}`;

  await api({ action: 'friend', authorKey: anaKey }, bia.cookie);

  // ana e bia já têm 200 amigos antigos; a mais antiga de cada uma tem o par na lista dela.
  const antigaKey = 'id:11111111-1111-1111-1111-111111111111';
  const penultimaKey = 'id:11111111-1111-1111-1111-111111111112';
  const antigaBia = 'id:44444444-4444-4444-4444-444444444441';
  const penultimaBia = 'id:44444444-4444-4444-4444-444444444442';
  state.friends ||= {};
  state.friends[anaKey] = many(200, i => (i === 0 ? antigaKey : i === 1 ? penultimaKey : `id:2222222${String(i).padStart(3, '0')}-2222-2222-2222-222222222222`));
  state.friends[antigaKey] = [anaKey, 'id:outra-pessoa'];
  state.friends[penultimaKey] = [anaKey];
  state.friends[biaKey] = many(200, i => (i === 0 ? antigaBia : i === 1 ? penultimaBia : `id:5555555${String(i).padStart(3, '0')}-5555-5555-5555-555555555555`));
  state.friends[antigaBia] = [biaKey, 'id:outra-pessoa'];
  state.friends[penultimaBia] = [biaKey];

  const linhas = [];
  const warnOriginal = console.warn;
  console.warn = (...args) => { linhas.push(args.join(' ')); };
  let resposta;
  try {
    resposta = await api({ action: 'friend', authorKey: biaKey }, ana.cookie);
  } finally {
    console.warn = warnOriginal;
  }
  assert.equal(resposta.status, 200, 'amizade aceita');

  const listaAna = state.friends[anaKey];
  assert.equal(listaAna.length, FRIENDS_MAX, 'ana fica em 200');
  assert.ok(listaAna.includes(biaKey), 'bia entrou na lista da ana');
  assert.equal(listaAna.at(-1), biaKey, 'a amizade nova fica no fim da lista de quem aceitou');
  assert.ok(!listaAna.includes(antigaKey), 'a amizade mais antiga saiu da ana');
  assert.ok(listaAna.includes(penultimaKey), 'a segunda mais antiga ficou (não se apaga a mais nova)');
  assert.ok(state.friends[biaKey].includes(anaKey), 'a ana entrou na lista da bia');

  const listaBia = state.friends[biaKey];
  assert.equal(listaBia.length, FRIENDS_MAX, 'bia também fica em 200 (os dois lados do handler)');
  assert.equal(listaBia.at(-1), anaKey, 'a amizade nova fica no fim da lista de quem pediu (não no início)');
  assert.ok(!listaBia.includes(antigaBia), 'a mais antiga da bia saiu');
  assert.ok(listaBia.includes(penultimaBia), 'a segunda mais antiga da bia ficou');
  assert.ok(!(state.friends[antigaBia] || []).includes(biaKey), 'a antiga da bia também perdeu a bia');

  assert.ok(!(state.friends[antigaKey] || []).includes(anaKey), 'a amizade antiga também saiu da lista da outra pessoa');
  assert.deepEqual(state.friends[antigaKey], ['id:outra-pessoa'], 'só a ana saiu; o resto da lista da antiga ficou');

  const log = linhas.join('\n');
  assert.match(log, /\[friends\] teto de 200 atingido: 1/, 'o descarte foi logado');
  assert.match(log, /\[friends\] corte simétrico/, 'o corte bilateral foi logado');
});

test('capFriends: os dois lados no teto são cortados, e cada cortada sai da lista do outro', () => {
  _resetCapWarns();
  const log = quiet();
  const a = many(200, i => `id:a${i}`), b = many(200, i => `id:b${i}`);
  const state = { friends: { 'id:ana': [...a, 'id:bia'], 'id:bia': [...b, 'id:ana'] } };
  // as duas listas antigas ficaram com o par de cada uma
  for (let i = 0; i < 200; i++) { (state.friends[`id:a${i}`] ||= []).push('id:ana'); (state.friends[`id:b${i}`] ||= []).push('id:bia'); }
  capFriends(state, ['id:ana', 'id:bia'], { log });
  const ana = state.friends['id:ana'], bia = state.friends['id:bia'];
  assert.equal(ana.length, 200, 'a lista de quem aceitou fica em 200');
  assert.equal(bia.length, 200, 'a lista de quem pediu também fica em 200 (não basta tratar o 1.º lado)');
  assert.equal(ana[0], 'id:a1', 'saiu a mais antiga de quem aceitou');
  assert.equal(bia[0], 'id:b1', 'saiu a mais antiga de quem pediu');
  assert.equal(ana.at(-1), 'id:bia'); assert.equal(bia.at(-1), 'id:ana', 'a amizade nova ficou dos dois lados');
  assert.ok(!state.friends['id:a0'].includes('id:ana'), 'a cortada de um lado perdeu a amizade');
  assert.ok(!state.friends['id:b0'].includes('id:bia'), 'a cortada do outro lado também perdeu a amizade');
  assert.match(log.lines.join('\n'), /teto de 200 atingido: 1/);
  assert.equal(log.lines.filter(l => /corte simétrico/.test(l)).length, 2, 'um corte simétrico por lado');
});

test('capFriends: acima do teto corta todos os excedentes e cada um sai do outro lado', () => {
  _resetCapWarns();
  const log = quiet();
  const state = { friends: { 'id:ca': many(230, i => `id:x${i}`) } };
  state.friends['id:ca'].push('id:nova');
  for (let i = 0; i < 230; i++) state.friends[`id:x${i}`] = ['id:ca', 'id:resto'];
  capFriends(state, ['id:ca', 'id:nova'], { log });
  assert.equal(state.friends['id:ca'].length, 200, 'fechou em 200');
  assert.equal(state.friends['id:ca'][0], 'id:x31', 'saíram as 31 mais antigas (230 + 1 - 200)');
  assert.equal(state.friends['id:ca'].at(-1), 'id:nova');
  const meias = state.friends['id:ca'].filter(k => k !== 'id:nova').filter(k => !state.friends[k].includes('id:ca'));
  assert.deepEqual(meias, [], 'nenhuma amizade pela metade');
  assert.equal(log.lines.filter(l => /corte simétrico/.test(l)).length, 31, 'uma linha por cortada');
  for (let i = 0; i < 31; i++) assert.deepEqual(state.friends[`id:x${i}`], ['id:resto'], `id:x${i} perdeu só a ca`);
  assert.deepEqual(state.friends['id:x31'], ['id:ca', 'id:resto'], 'da 32.ª em diante nada mudou');
});

test('community.mjs não corta friends nem pedidos em silêncio', async () => {
  const src = await readFile(new URL('../../preview/server/community.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\.\.\.myFriends, key\]\.slice\(-200\)/, 'friends: sem slice(-200) de um lado');
  assert.doesNotMatch(src, /\.\.\.theirFriends, myKey\]\.slice\(-200\)/, 'friends: sem slice(-200) do outro');
  assert.match(src, /capFriends\(state, \[myKey, key\]/, 'usa o teto simétrico');
  assert.equal(FRIEND_REQUESTS_MAX, 200, 'pedidos pendentes continuam limitados a 200');
  assert.doesNotMatch(src, /\.\.\.outgoing, myKey\]\.slice\(-200\)/, 'pedidos: sem corte cego');
  assert.match(src, /capList\(\[\.\.\.outgoing, myKey\], FRIEND_REQUESTS_MAX/, 'pedidos: descarte logado');
  assert.match(src, /capList\(\[\.\.\.outgoing, myKey\], FRIEND_REQUESTS_MAX, \{ name: 'friendRequests', utac: '039\.2' \}\)/, 'pedidos: o log atribui o UTAC certo');
});
