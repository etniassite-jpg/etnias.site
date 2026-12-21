// UTAC 042.7.4 — parte 2: os caminhos de #33/#34/#36/#37 que só existem dentro do handler real de /api/community.
// Mesmo arnês do comment-media.mjs (store em memória via registerHooks); o push.mjs é o REAL, só o sendPush é trocado
// por um gravador (o envio em si está coberto em utac04274-karuan.mjs). Cada teste foi visto a falhar com o código do PR
// revertido (prova em _logs/UTAC042.7.4_SEG-2_TESTES_MUTACAO.md).
//   #33 /api/media — foto de comentário gravada como OBJETO (forma antiga) é servida a quem vê a publicação e continua
//        privada em publicação privada; a mídia do story é resolvida ANTES da varredura de publicações/comentários
//        (era essa varredura que devolvia 503 ao abrir stories)
//   #34 handler — call_start / call_end do autor enquanto toca entregam o aviso ao sendPush; recusa não entrega nada
//   #36 snapshot — viewerProfiles (foto + nome de quem viu) só para quem publicou, mais recente primeiro
//   #37 contrato que a UI nova usa — community_media sem comunidade devolve o id; foto de comunidade alheia é 403;
//        community_create só guarda avatarId/coverId que sejam UUID
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initialState } from '../../preview/server/store.mjs';

let state = initialState();
const media = new Map();
const pushes = [];
globalThis.opyPushRecorder = (ids, payload) => { pushes.push({ ids: [...ids], payload }); return Promise.resolve({ sent: ids.length, removed: 0 }); };
globalThis.opyIntegrationStore = {
  readState: async () => ({ data: structuredClone(state) }),
  transact: async update => { const draft = structuredClone(state); const result = update(draft); state = draft; return { data: structuredClone(state), result }; },
  saveMedia: async (id, bytes, type) => media.set(id, { bytes, type }),
  readMedia: async id => { const value = media.get(id); return value && { statusCode: 200, stream: new Blob([value.bytes]).stream(), blob: { contentType: value.type } }; },
  deleteMedia: async id => media.delete(id),
  archiveAvatar: post => post.avatar || ''
};
const realPush = new URL('../../preview/server/push.mjs', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/preview/server/community.mjs') && specifier === './store.mjs') return { url: 'opy-test:store', shortCircuit: true };
    if (context.parentURL?.endsWith('/preview/server/community.mjs') && specifier === './push.mjs') return { url: 'opy-test:push', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'opy-test:store') return { format: 'module', source: 'export const {readState,transact,saveMedia,readMedia,deleteMedia,archiveAvatar}=globalThis.opyIntegrationStore; export const mediaFile = globalThis.opyIntegrationStore?.mediaFile || (async () => null); export const localDataDir = globalThis.opyIntegrationStore?.localDataDir || (() => ""); export const getStateVersion = globalThis.opyIntegrationStore?.getStateVersion || (() => 0); export const flushState = globalThis.opyIntegrationStore?.flushState || (async () => {});', shortCircuit: true };
    if (url === 'opy-test:push') return { format: 'module', source: `export * from ${JSON.stringify(realPush)}; export const sendPush = (store, ids, payload) => globalThis.opyPushRecorder(ids, payload);`, shortCircuit: true };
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
async function fetchMedia(id, cookie) {
  const response = { statusCode: 200, headers: {}, setHeader(n, v) { this.headers[n.toLowerCase()] = v; }, end(v) { this.output = v; }, write() { return true; }, on() {}, once() {}, emit() {} };
  await handler({ method: 'GET', url: '/api/media?id=' + id, headers: { cookie, host } }, response);
  return response.statusCode;
}
const settle = () => new Promise(r => setImmediate(() => setImmediate(r)));
const profile = name => ({ acceptTerms: true, action: 'register', username: name, name, password: 'Test-only-2026', googleKey: name + '@example.com', phone: '11912345678' });
const ana = await api(profile('ana.tupi')), bia = await api(profile('bia_guarani')), caio = await api(profile('caio'));
const idOf = async u => (await api(null, u.cookie)).data.me.id;
const [anaId, biaId, caioId] = [await idOf(ana), await idOf(bia), await idOf(caio)];
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const uuid = n => `0000000${n}-0000-4000-8000-00000000000${n}`;
const png = () => ({ bytes: Buffer.from(PNG.split(',')[1], 'base64'), type: 'image/png' });
const ok = (r, what) => assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.data).slice(0, 300)}`);

// ---------------------------------------------------------------- #33 foto de comentário gravada como objeto
const pub = await api({ action: 'publish', text: 'publicação aberta 04274', audience: 'public' }, ana.cookie); ok(pub, 'publicar');
const pubId = pub.data.posts.find(p => p.text === 'publicação aberta 04274').id;
const priv = await api({ action: 'publish', text: 'só minha 04274', audience: 'private' }, ana.cookie); ok(priv, 'publicar privada');
const privId = priv.data.posts.find(p => p.text === 'só minha 04274').id;
const legado = (postId, mediaId) => {
  const p = state.posts.find(x => x.id === postId);
  p.comments = [...(p.comments || []), { id: 'c-' + mediaId, authorKey: 'id:' + anaId, author: 'ana.tupi', authorId: anaId, text: '', createdAt: Date.now(), media: { id: mediaId, kind: 'image', name: 'legado.png' } }];
  media.set(mediaId, png());
};
legado(pubId, uuid(1));
legado(privId, uuid(2));
assert.equal(await fetchMedia(uuid(1), caio.cookie), 200, '#33: foto de comentário em objeto (não lista) é servida a quem vê a publicação — antes dava 503');
assert.equal(await fetchMedia(uuid(2), bia.cookie), 404, '#33: em publicação privada continua privada');

// ---------------------------------------------------------------- #33 story resolvido antes da varredura de publicações
const st = await api({ action: 'story_create', text: '', media: { data: PNG, name: 'story.png' } }, ana.cookie); ok(st, 'story_create');
const story = state.stories.find(s => s.authorId === anaId);
assert.ok(story?.media?.id, 'story com mídia gravado');
assert.equal(await fetchMedia(story.media.id, bia.cookie), 200, 'controlo: a mídia do story é servida a quem pode ver o story');
// Publicação com `comments` corrompido (não iterável): a varredura de comentários lança. O story não pode depender dela.
state.posts.push({ ...structuredClone(state.posts.find(p => p.id === pubId)), id: 'corrompida-04274', comments: { nao: 'lista' } });
assert.equal(await fetchMedia(story.media.id, bia.cookie), 200, '#33: mídia de story não passa pela varredura de publicações/comentários');
state.posts = state.posts.filter(p => p.id !== 'corrompida-04274');

// ---------------------------------------------------------------- #36 quem viu o story: foto + nome, só para o autor
ok(await api({ action: 'story_seen', storyId: story.id }, bia.cookie), 'bia viu');
await new Promise(r => setTimeout(r, 5));
ok(await api({ action: 'story_seen', storyId: story.id }, caio.cookie), 'caio viu');
const deAna = (await api(null, ana.cookie)).data.stories.find(s => s.id === story.id);
assert.deepEqual(deAna.viewerProfiles.map(v => [v.key, v.name]), [['id:' + caioId, 'caio'], ['id:' + biaId, 'bia_guarani']], '#36: autor vê quem viu, mais recente primeiro');
assert.ok(deAna.viewerProfiles.every(v => Object.hasOwn(v, 'avatar')), '#36: cada linha leva a foto de perfil');
// R1-A5: a foto é a do perfil de quem viu (não um campo vazio).
state.accounts.find(a => a.id === biaId).avatarUrl = '/assets/teste-04274-bia.png';
assert.equal((await api(null, ana.cookie)).data.stories.find(s => s.id === story.id).viewerProfiles.find(v => v.name === 'bia_guarani').avatar, '/assets/teste-04274-bia.png');
delete state.accounts.find(a => a.id === biaId).avatarUrl;
// R1-A1: conta desativada (ou em exclusão) sai da lista — nome e foto não voltam ao autor.
state.accounts.find(a => a.id === caioId).deactivatedAt = Date.now();
const semCaio = (await api(null, ana.cookie)).data.stories.find(s => s.id === story.id);
assert.deepEqual(semCaio.viewerProfiles.map(v => v.name), ['bia_guarani'], '#36: conta desativada não aparece em quem viu');
delete state.accounts.find(a => a.id === caioId).deactivatedAt;
const deBia = (await api(null, bia.cookie)).data.stories.find(s => s.id === story.id);
assert.deepEqual(deBia.viewerProfiles, [], '#36: quem não publicou não vê quem viu');
assert.deepEqual(deBia.viewers, []); assert.equal(deBia.views, 0);
// Limite: no máximo as 20 visualizações mais recentes (as contas extra são cópias da do caio, só para encher a lista).
const modelo = state.accounts.find(a => a.id === caioId);
const extra = Array.from({ length: 22 }, (_, n) => ({ ...structuredClone(modelo), id: `e${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`, name: `visita${n}`, username: `visita${n}`, googleKey: `visita${n}@example.com` }));
state.accounts.push(...extra);
const sv = state.stories.find(s => s.id === story.id);
extra.forEach((a, n) => { sv.views[a.id] = Date.now() + n; });
const cheio = (await api(null, ana.cookie)).data.stories.find(s => s.id === story.id);
assert.equal(cheio.views, 24, 'a contagem continua com todas');
assert.equal(cheio.viewerProfiles.length, 20, '#36: a lista leva no máximo 20 perfis');
assert.deepEqual([cheio.viewerProfiles[0].name, cheio.viewerProfiles[19].name], ['visita21', 'visita2'], '#36: as 20 mais recentes, da mais nova para a mais antiga');
state.accounts = state.accounts.filter(a => !extra.includes(a)); for (const a of extra) delete sv.views[a.id];

// ---------------------------------------------------------------- #34 o aviso de chamada chega ao sendPush
const offer = { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' };
const { randomUUID } = await import('node:crypto');
ok(await api({ action: 'dm', toKey: 'id:' + biaId, text: 'Oi', clientId: randomUUID() }, ana.cookie), 'dm ana→bia');
ok(await api({ action: 'dm', toKey: 'id:' + anaId, text: 'Oi', clientId: randomUUID() }, bia.cookie), 'dm bia→ana');
pushes.length = 0;
const call = await api({ action: 'call_start', toKey: 'id:' + biaId, kind: 'video', offer }, ana.cookie); ok(call, 'call_start');
await settle();
const toque = pushes.filter(p => p.payload?.kind === 'call');
assert.equal(toque.length, 1, '#34: call_start entrega 1 aviso de chamada');
assert.deepEqual(toque[0].ids, [biaId], 'só para quem recebe');
assert.equal(toque[0].payload.title, 'Chamada de vídeo de ana.tupi');
assert.equal(toque[0].payload.urgency, 'high'); assert.equal(toque[0].payload.ttl, 45);
const callId = toque[0].payload.callId;
pushes.length = 0;
ok(await api({ action: 'call_end', callId }, ana.cookie), 'call_end (cancelada)');
await settle();
assert.deepEqual(pushes.map(p => [p.ids, p.payload.kind, p.payload.title]), [[[biaId], 'call_missed', 'Chamada perdida']], '#34: desistir enquanto toca entrega «Chamada perdida»');
pushes.length = 0;
const call2 = await api({ action: 'call_start', toKey: 'id:' + anaId, kind: 'audio', offer }, bia.cookie); ok(call2, 'call_start 2');
await settle();
const callId2 = pushes.find(p => p.payload?.kind === 'call').payload.callId;
pushes.length = 0;
ok(await api({ action: 'call_end', callId: callId2 }, ana.cookie), 'call_end (recusada)');
await settle();
assert.equal(pushes.length, 0, '#34: recusar não entrega aviso nenhum');

// ---------------------------------------------------------------- #37 contrato do servidor que a UI de foto/capa usa
// community_create só guarda avatarId/coverId que sejam UUID (a UI nova manda o id que o upload devolveu).
media.set(uuid(3), png());
const criada = await api({ action: 'community_create', submitForApproval: true, name: 'Roda 04274', bio: 'x', description: 'Comunidade de teste do 042.7.4.', avatarId: uuid(3), coverId: 'nao-e-uuid', category: '', theme: '', visibility: 'public' }, bia.cookie);
ok(criada, 'community_create');
const comm = state.communities.find(c => c.name === 'Roda 04274');
assert.equal(comm.avatarId, uuid(3), '#37: avatarId UUID guardado');
assert.equal(comm.coverId, '', '#37: coverId que não é UUID é descartado');
const criada2 = await api({ action: 'community_create', submitForApproval: true, name: 'Roda 04274b', bio: 'x', description: 'Comunidade de teste do 042.7.4 (b).', avatarId: 'nao-e-uuid', coverId: uuid(3), category: '', theme: '', visibility: 'public' }, bia.cookie);
ok(criada2, 'community_create 2');
const comm2 = state.communities.find(c => c.name === 'Roda 04274b');
assert.equal(comm2.avatarId, '', 'R1-A5: avatarId que não é UUID é descartado');
assert.equal(comm2.coverId, uuid(3));
const alheia = await api({ action: 'community_media', kind: 'cover', communityId: comm.id, media: { name: 'c.png', data: PNG } }, caio.cookie);
assert.equal(alheia.status, 403, '#37: trocar a capa de comunidade alheia é recusado');
const doDono = await api({ action: 'community_media', kind: 'cover', communityId: comm.id, media: { name: 'c.png', data: PNG } }, bia.cookie);
ok(doDono, 'capa pelo dono');
assert.match(String(doDono.data.mediaId), /^[a-f0-9-]{36}$/, '#37: no topo da comunidade (com communityId) o id volta na resposta');
assert.equal(state.communities.find(c => c.id === comm.id).coverId, doDono.data.mediaId, '#37: e fica gravado como capa');

// DEFEITO do #37 (UTAC042.7.4, SEG-1 adenda; correção = UTAC042.7.4b). Na CRIAÇÃO da comunidade a foto/capa é enviada antes
// de a comunidade existir (community_media sem communityId). communities.mjs:664 devolve {mediaId,url,silent:true}, mas
// community.mjs:2458 responde só {"ok":true} a qualquer resultado 'silent' — o mediaId perde-se. Na UI
// (communities.js:172 `if (r?.mediaId)`): sem pré-visualização, o botão fica preso em «Enviando…», o avatarId/coverId da
// criação vai vazio e o ficheiro fica órfão no armazenamento. Não é regressão: a funcionalidade nunca funcionou.
// Quando o 042.7.4b corrigir, este teste passa a verde e o `todo` sai.
const { default: test } = await import('node:test');
test('#37 criação da comunidade: o upload da foto/capa sem communityId devolve o mediaId', {
  todo: 'UTAC042.7.4b — community.mjs:2458 corta a resposta silent ({"ok":true} sem mediaId/url); botão preso em «Enviando…»; ficheiro órfão; nunca funcionou'
}, async () => {
  const up = await api({ action: 'community_media', kind: 'avatar', media: { name: 'av.png', data: PNG } }, bia.cookie);
  ok(up, 'community_media sem comunidade');
  assert.match(String(up.data.mediaId), /^[a-f0-9-]{36}$/);
  assert.equal(up.data.url, `/api/media?id=${up.data.mediaId}`);
});
console.log('utac04274-karuan2: ok');
