// UTAC 015 — Ronda 3: as cinco portas que a validação adversarial (Ronda 3) reabriu. Todos os testes correm
// contra o servidor REAL (HTTP + estado em disco) e cada um tem um CONTROL0 positivo antes da exclusão: sem ele
// o teste passaria mesmo que a projeção estivesse cega (foi assim que a suíte ficou verde com F1-F4 abertos).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers-server.mjs';

const SENHA = 'Test-only-2026';
async function conta(api, nome) {
  const r = await api({ action: 'register', acceptTerms: true, username: nome, name: nome, password: SENHA, googleKey: `${nome}@example.com`, phone: '11912345678' });
  assert.equal(r.status, 200, `registro de ${nome}: ${JSON.stringify(r.data)}`);
  const me = (await api(undefined, { cookie: r.cookie })).data.me;
  return { cookie: r.cookie, id: me.id, nome };
}
async function amigos(api, a, b) {
  assert.equal((await api({ action: 'friend', authorKey: 'id:' + b.id }, { cookie: a.cookie })).status, 200);
  assert.equal((await api({ action: 'friend', authorKey: 'id:' + a.id }, { cookie: b.cookie })).status, 200);
}
async function pedirExclusao(s, quem) {
  const r = await s.api({ action: 'account_delete_request', password: SENHA }, { cookie: quem.cookie });
  assert.equal(r.status, 200, JSON.stringify(r.data));
}
// O servidor cacheia o estado em memória: para testar a equipa global reinicia-se com o estado atual como seed e
// OPY_ADMIN_IDS apontado à conta (a sessão sobrevive porque o OPY_SESSION_SECRET do arnês é fixo).
async function reiniciarComAdmin(s, username) {
  const estado = JSON.parse(await s.file());
  const alvo = estado.accounts.find(a => a.username === username);
  assert.ok(alvo, `conta ${username} não existe`);
  await s.stop().catch(() => {});
  return startServer({ env: { OPY_ADMIN_IDS: alvo.id }, seed: estado });
}

// F1 — chat da live: nome e texto da conta em exclusão não chegam a terceiros (live.mjs:258 → liveView).
test('F1 (Ronda 3): o chat da live não projeta mensagem nem nome da conta em exclusão', async t => {
  const s = await startServer({ env: { OPY_LIVE_URL: 'http://127.0.0.1:9' } });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto'), carla = await conta(s.api, 'carla');
  const live = await s.api({ action: 'live_start', text: 'live do beto' }, { cookie: beto.cookie });
  assert.equal(live.status, 200, JSON.stringify(live.data).slice(0, 200));
  // A resposta do POST é o snapshot (o resultado da ação não é devolvido): a live identifica-se pela lista.
  const id = (live.data.lives || []).find(l => l.author === 'beto')?.postId || live.data.posts.find(p => p.live)?.id;
  assert.ok(id, 'a live não apareceu no snapshot');
  assert.equal((await s.api({ action: 'live_chat', postId: id, text: 'F1-MARCADOR no chat' }, { cookie: ana.cookie })).status, 200);

  // Controlo positivo: antes da exclusão, a terceira VÊ a mensagem. Sem isto, «vazio» não prova nada.
  const antes = await s.get(`/api/community?view=live&id=${id}`, { cookie: carla.cookie });
  assert.equal(antes.data.chat.some(m => m.text === 'F1-MARCADOR no chat'), true, 'controlo: a mensagem devia existir antes');

  await pedirExclusao(s, ana);
  const depois = await s.get(`/api/community?view=live&id=${id}`, { cookie: carla.cookie });
  assert.equal(depois.status, 200, 'a live do beto continua acessível');
  assert.equal(JSON.stringify(depois.data.chat).includes('F1-MARCADOR'), false, 'o texto dela continua no chat da live');
  assert.equal(depois.data.chat.some(m => m.author === 'ana'), false, 'o nome dela continua no chat da live');
});

// F2 — razão de sugestão de amizade («Amizade de X») nomeava a conta oculta (community.mjs:357 → peopleFor).
test('F2 (Ronda 3): a razão da sugestão de amizade não nomeia a conta em exclusão', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto'), carla = await conta(s.api, 'carla');
  // A sugestão de amizade só existe para quem tem foto (peopleFor filtra por avatar).
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal((await s.api({ action: 'profile_media', kind: 'avatar', media: { data: PNG, name: 'c.png' } }, { cookie: carla.cookie })).status, 200);
  await amigos(s.api, ana, beto); await amigos(s.api, ana, carla); // beto e carla NÃO são amigos: a sugestão vem da ana

  const motivo = async () => ((await s.api(undefined, { cookie: beto.cookie })).data.directory.find(p => p.key === 'id:' + carla.id) || {}).reason || '';
  assert.equal(await motivo(), 'Amizade de ana', 'controlo: a razão devia nomear a ana antes da exclusão');

  await pedirExclusao(s, ana);
  const depois = await motivo();
  assert.equal(/ana/i.test(depois), false, `a razão da sugestão continua a nomear a conta em exclusão: ${depois}`);
});

// F3 — lista de conversas + snapshot.dms levavam nome e última mensagem (chat.mjs conversations / community.mjs dms).
test('F3 (Ronda 3): conversas e snapshot.dms não projetam nome nem texto da conta em exclusão', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto');
  await amigos(s.api, ana, beto);
  const dm = await s.api({ action: 'dm', toKey: 'id:' + beto.id, text: 'F3-ULTIMA-MENSAGEM da ana' }, { cookie: ana.cookie });
  assert.equal(dm.status, 200, JSON.stringify(dm.data));

  // Controlo positivo: antes da exclusão, a conversa aparece com nome e prévia.
  const antes = await s.get('/api/community?view=chat', { cookie: beto.cookie });
  assert.equal(antes.data.conversations.some(c => c.name === 'ana' && /F3-ULTIMA-MENSAGEM/.test(c.last || '')), true, 'controlo: a conversa devia existir antes');

  await pedirExclusao(s, ana);
  const depois = await s.get('/api/community?view=chat', { cookie: beto.cookie });
  assert.equal(depois.data.conversations.some(c => c.name === 'ana'), false, 'a lista de conversas continua a nomear a conta em exclusão');
  assert.equal(JSON.stringify(depois.data.conversations).includes('F3-ULTIMA-MENSAGEM'), false, 'a última mensagem dela continua na lista');
  const snap = await s.api(undefined, { cookie: beto.cookie });
  const dms = JSON.stringify(snap.data.dms || []);
  assert.equal(/F3-ULTIMA-MENSAGEM/.test(dms), false, 'snapshot.dms continua a levar o texto dela');
  assert.equal(dms.includes('"fromName":"ana"'), false, 'snapshot.dms continua a levar o nome dela');
});

// F4 — /api/media servia a foto de um comentário que já não é projetado (community.mjs commentMedia).
test('F4 (Ronda 3): /api/media devolve 404 para a foto de um comentário de conta em exclusão', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto'), carla = await conta(s.api, 'carla');
  const post = await s.api({ action: 'publish', text: 'post do beto', audience: 'public' }, { cookie: beto.cookie });
  const postId = post.data.posts[0].id;
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const r = await s.api({ action: 'comment', postId, text: '', media: [{ data: PNG, name: 'foto.png' }] }, { cookie: ana.cookie });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const mediaId = r.data.posts.find(p => p.id === postId).comments.at(-1).media[0].id;

  assert.equal((await s.get('/api/media?id=' + mediaId, { cookie: carla.cookie })).status, 200, 'controlo: a foto era servida antes da exclusão');
  await pedirExclusao(s, ana);
  assert.equal((await s.get('/api/media?id=' + mediaId, { cookie: carla.cookie })).status, 404, 'a foto do comentário oculto continua a ser servida');
});

// F5 — staff GLOBAL via membros e pendentes de qualquer comunidade (communities.mjs:222).
test('F5 (Ronda 3): o staff global vê membros e pedidos pendentes de uma comunidade privada', async t => {
  let s = await startServer({ env: {} });
  // Registado ANTES de qualquer asserção: falhando a meio, o servidor filho não fica vivo a segurar os pipes
  // (foi assim que o `node --test` da suíte ficou pendurado, sem resumo, depois de ronda3.mjs).
  t.after(() => s.stop().catch(() => {}));
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto'), equipe = await conta(s.api, 'staff.f5');
  const criada = await s.api({ action: 'community_create', name: 'Conselho F5', category: 'Território & Guardiões', visibility: 'private', description: 'Comunidade privada do teste F5.' }, { cookie: ana.cookie });
  assert.equal(criada.status, 200, JSON.stringify(criada.data));
  const cid = criada.data.id || criada.data.communityId || (criada.data.communities || []).at(-1)?.id;
  assert.ok(cid, 'não foi possível identificar a comunidade criada');

  // Portão da main (§17, communities.mjs:706/860): comunidade nova nasce 'aguardando_aprovacao' e o join de
  // terceiro é recusado até o staff global aprovar. Controlo do portão: sem esta asserção, um 403 passaria por
  // «pedido pendente» e o teste ficaria cego.
  assert.equal((await s.api({ action: 'community_join', communityId: cid }, { cookie: beto.cookie })).status, 403,
    'controlo do portão da main: comunidade aguardando aprovação não aceita participantes');

  // O staff global aprova (opy_comm_approve, permissão communities_approve) — é o caminho que a main exige.
  s = await reiniciarComAdmin(s, 'staff.f5');
  const aprovada = await s.api({ action: 'opy_comm_approve', communityId: cid, reason: 'F5: liberar a comunidade privada do teste' }, { cookie: equipe.cookie });
  assert.equal(aprovada.status, 200, JSON.stringify(aprovada.data).slice(0, 200));

  // Já visível: privada ⇒ o join do beto entra como pedido pendente.
  assert.equal((await s.api({ action: 'community_join', communityId: cid }, { cookie: beto.cookie })).status, 200,
    'a comunidade aprovada devia aceitar o pedido de entrada');

  // Controlo positivo: a administradora da comunidade vê os dois.
  const daAna = (await s.api(undefined, { cookie: ana.cookie })).data.communities.find(c => c.id === cid);
  assert.equal(daAna.members.length, 1, 'controlo: a administradora vê os membros');
  assert.equal(daAna.pendingRequests.length, 1, 'controlo: a administradora vê os pedidos');

  const daEquipe = (await s.api(undefined, { cookie: equipe.cookie })).data.communities.find(c => c.id === cid);
  assert.ok(daEquipe, 'a equipa global devia ver a comunidade');
  assert.deepEqual(daEquipe.members.map(m => m.name), ['ana'], 'o staff global ficou cego nos membros');
  assert.deepEqual(daEquipe.pendingRequests.map(m => m.name), ['beto'], 'o staff global ficou cego nos pedidos pendentes');
});

// Ronda 4 — o que o validador adversarial levantou em cima dos fixes: o anfitrião/equipa não pode ficar cego, a
// abertura directa da conversa é a mesma porta, o histórico de grupo também é projeção, e o anexo segue a conversa.
test('F1b (Ronda 4): o anfitrião da live continua a ver o chat oculto (moderação) e não vê o nome nos painéis', async t => {
  const s = await startServer({ env: { OPY_LIVE_URL: 'http://127.0.0.1:9' } });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto');
  const live = await s.api({ action: 'live_start', text: 'live do beto' }, { cookie: beto.cookie });
  const id = (live.data.lives || []).find(l => l.author === 'beto')?.postId;
  assert.ok(id, 'a live não apareceu no snapshot');
  await s.api({ action: 'live_chat', postId: id, text: 'MARCADOR moderacao' }, { cookie: ana.cookie });
  assert.equal((await s.api({ action: 'live_watch', postId: id }, { cookie: ana.cookie })).status, 200);
  const antes = await s.get(`/api/community?view=live&id=${id}`, { cookie: beto.cookie });
  assert.equal((antes.data.audience || []).some(p => p.name === 'ana'), true, 'controlo: a ana devia estar na audiência antes');

  await pedirExclusao(s, ana);
  const depois = await s.get(`/api/community?view=live&id=${id}`, { cookie: beto.cookie });
  assert.equal(depois.data.chat.some(m => m.text === 'MARCADOR moderacao'), true, 'a moderação ficou cega no chat da live');
  assert.equal(JSON.stringify(depois.data.audience || []).includes('ana'), false, 'a audiência dela continua exposta ao anfitrião');
});

test('F3b (Ronda 4): abrir a conversa oculta pelo link directo e o histórico de grupo não projetam a conta', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto'), carla = await conta(s.api, 'carla');
  await amigos(s.api, ana, beto); await amigos(s.api, ana, carla); await amigos(s.api, beto, carla);
  assert.equal((await s.api({ action: 'dm', toKey: 'id:' + beto.id, text: 'F3B-DIRECTA da ana' }, { cookie: ana.cookie })).status, 200);
  const grupo = await s.api({ action: 'chat_group_create', name: 'Grupo F3B', members: ['id:' + ana.id, 'id:' + carla.id] }, { cookie: beto.cookie });
  assert.equal(grupo.status, 200, JSON.stringify(grupo.data).slice(0, 120));
  const g = (JSON.parse(await s.file()).chatGroups || []).find(x => x.name === 'Grupo F3B');
  assert.ok(g, 'o grupo não apareceu no snapshot');
  await s.api({ action: 'chat_group_accept', key: 'group:' + g.id }, { cookie: ana.cookie });
  await s.api({ action: 'chat_group_accept', key: 'group:' + g.id }, { cookie: carla.cookie });
  assert.equal((await s.api({ action: 'dm', toKey: 'group:' + g.id, text: 'F3B-GRUPO da ana' }, { cookie: ana.cookie })).status, 200);
  // Controlo: a conversa directa e o grupo mostram-na antes da exclusão.
  const antes = await s.get('/api/community?view=chat&key=id:' + ana.id, { cookie: beto.cookie });
  assert.equal(antes.status, 200, 'controlo: a conversa directa devia abrir antes');
  assert.equal(JSON.stringify(antes.data).includes('F3B-DIRECTA'), true, 'controlo: o histórico devia existir');

  await pedirExclusao(s, ana);
  const dir = await s.get('/api/community?view=chat&key=id:' + ana.id, { cookie: beto.cookie });
  assert.equal(dir.status, 404, 'a conversa directa continua a abrir para o contacto');
  const grupoDepois = (await s.get('/api/community?view=chat&key=group:' + g.id, { cookie: carla.cookie })).data;
  assert.equal(JSON.stringify(grupoDepois.messages || []).includes('F3B-GRUPO'), false, 'o histórico do grupo continua a levar o texto dela');
  assert.equal(JSON.stringify(grupoDepois.messages || []).includes('"fromName":"ana"'), false, 'o histórico do grupo continua a levar o nome dela');
});

test('F4b (Ronda 5): a foto de perfil de uma conta em exclusão deixa de ser servida a terceiros', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana'), beto = await conta(s.api, 'beto');
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const r = await s.api({ action: 'profile_media', kind: 'avatar', media: { data: PNG, name: 'a.png' } }, { cookie: ana.cookie });
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 120));
  const avatarId = (await s.api(undefined, { cookie: ana.cookie })).data.me.avatar.match(/id=([a-f0-9-]{36})/)?.[1];
  assert.ok(avatarId, 'a foto de perfil não foi gravada');
  assert.equal((await s.get('/api/media?id=' + avatarId, { cookie: beto.cookie })).status, 200, 'controlo: a foto era servida antes');

  await pedirExclusao(s, ana);
  assert.equal((await s.get('/api/media?id=' + avatarId, { cookie: beto.cookie })).status, 404, 'a foto de perfil dela continua exposta');
  // O pedido de exclusão desliga a sessão da própria pessoa (signedOut), por isso não há 'ela própria' a medir aqui;
  // a excepção para a equipa é a mesma do commentMedia (hiddenKeys vazio para admin/moderação).
});
