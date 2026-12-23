// UTAC 042: a página inicial faz menos contas, mas responde o mesmo. Estes testes fixam o comportamento que as
// otimizações não podem mudar: ordem das sugestões, contas escondidas no chat e contagens por pessoa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initialState } from '../../preview/server/store.mjs';

let state = { ...initialState(), posts: [] }, versao = 1;
globalThis.opyInicioStore = {
  readState: async () => ({ data: state, etag: null }),
  transact: async update => { const result = update(state); versao++; return { data: state, result }; },
  getStateVersion: () => versao
};
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/preview/server/community.mjs') && specifier === './store.mjs') return { url: 'opy-test:inicio', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'opy-test:inicio') return { format: 'module', shortCircuit: true, source: 'export const { readState, transact, getStateVersion } = globalThis.opyInicioStore; const nada = async () => null; export const saveMedia = nada, readMedia = nada, deleteMedia = nada, mediaFile = nada, flushState = nada; export const localDataDir = () => "", archiveAvatar = p => p.avatar || "";' };
    return next(url, context);
  }
});
process.env.OPY_SESSION_SECRET = 'integration-test-secret-isolated-2026-only';
const { default: handler } = await import('../../preview/server/community.mjs');
const host = '127.0.0.1:8198';
async function api({ query = '', body } = {}, cookie = '') {
  const headers = {}, res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; }, end: v => { res.out = v; } };
  await handler({ method: body ? 'POST' : 'GET', url: '/api/community' + query, headers: { cookie, origin: 'http://' + host, host }, body }, res);
  return { status: res.statusCode, cookie: headers['set-cookie']?.split(';')[0] || '', data: JSON.parse(res.out) };
}
const regista = async nome => (await api({ body: { acceptTerms: true, action: 'register', username: nome, name: nome, password: 'Test-only-2026', googleKey: nome + '@example.com', phone: '11912345678' } })).cookie;
const ana = await regista('ana.inicio'), bia = await regista('bia.inicio');
const conta = nome => state.accounts.find(a => a.username === nome);
const anaKey = 'id:' + conta('ana.inicio').id, biaKey = 'id:' + conta('bia.inicio').id;
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const extra = (n, campos = {}) => ({ id: uid(n), username: 'p' + n, name: 'Pessoa ' + n, avatarUrl: `/assets/p${n}.jpg`, createdAt: n, ...campos });
const base = [...state.accounts];
const monta = campos => { state = { ...state, accounts: [...base], posts: [], follows: {}, friends: {}, friendRequests: {}, dms: [], ...campos }; versao++; };

test('sugestões: destaque, depois motivo, depois seguidores; empates ficam na ordem das contas', async () => {
  const plano = { id: 'star', since: 1, until: Date.now() + 1e9 };
  monta({
    // 1–4 sem motivo; 5 e 6 são amizade da bia, que é amiga da ana; 7 tem plano; 8 tem plano vencido; 9 sem foto.
    accounts: [...base, extra(1), extra(2), extra(3), extra(4), extra(5), extra(6), extra(7, { plan: plano }), extra(8, { plan: { ...plano, until: 1 } }), extra(9, { avatarUrl: '' })],
    friends: { [anaKey]: [biaKey], [biaKey]: [anaKey, 'id:' + uid(5), 'id:' + uid(6)] },
    follows: { x1: ['id:' + uid(3), 'id:' + uid(6)], x2: ['id:' + uid(3), 'id:' + uid(2)] }
  });
  const { data } = await api({}, ana);
  const sugeridas = data.directory.filter(p => p.suggested);
  assert.deepEqual(sugeridas.map(p => p.name), [7, 6, 5, 3, 2, 1, 4, 8].map(n => 'Pessoa ' + n));
  assert.deepEqual(sugeridas.slice(0, 4).map(p => p.reason), ['Membro em destaque', 'Amizade de bia.inicio', 'Amizade de bia.inicio', 'Popular na rede']);
});

test('chat: conta que sai da rede some logo, mesmo trocada por outro objeto; a equipa continua a vê-la', async () => {
  const dm = (n, de, para, text) => ({ id: uid(900 + n), fromKey: de, fromName: 'x', toKey: para, text, createdAt: n });
  const p1 = 'id:' + uid(1), p2 = 'id:' + uid(2), grupo = 'group:' + uid(700);
  monta({ accounts: [...base, extra(1), extra(2)], dms: [dm(1, anaKey, p1, 'minha-pergunta'), dm(2, p2, anaKey, 'texto-dois'), dm(3, p1, anaKey, 'segredo-um'), dm(4, p1, grupo, 'segredo-grupo')],
    chatGroups: [{ id: uid(700), name: 'Grupo', members: [anaKey, p1, p2], admins: [anaKey], createdBy: anaKey, createdAt: 1 }] });
  // A lista de conversas, a conversa de grupo e a conversa direta aberta pelo endereço.
  const abre = async key => JSON.stringify((await api({ query: '?view=chat&key=' + encodeURIComponent(key) }, ana)).data);
  const chat = async () => JSON.stringify((await api({ query: '?view=chat' }, ana)).data) + await abre(grupo) + await abre(p1);
  const antes = await chat();
  for (const t of [/Pessoa 1/, /segredo-um/, /segredo-grupo/]) assert.match(antes, t, 'controlo: antes de sair, aparece');
  for (const campo of ['deactivatedAt', 'deletionRequestedAt']) {
    const i = state.accounts.findIndex(a => a.id === uid(1));
    state.accounts[i] = extra(1, { [campo]: 5 }); versao++;
    const visto = await chat();
    assert.doesNotMatch(visto, /segredo-/, `${campo}: as mensagens de quem saiu não chegam`);
    assert.match(visto, /texto-dois/, 'as outras mensagens continuam');
    conta('ana.inicio').role = 'moderator';
    try { assert.match(await chat(), /segredo-grupo/, 'a equipa continua a ver'); } finally { delete conta('ana.inicio').role; }
    state.accounts[i] = extra(1); versao++;
    assert.match(await chat(), /segredo-grupo/, 'de volta à rede, volta a aparecer');
  }
});
