// UTAC UX-FIX — testes das frentes A (P1-2/P1-3), B (P1-1) e C (P2-2/P2-8).
// A2/B1/B2 correm contra o servidor REAL (HTTP + estado em disco). C2/C4 verificam a estrutura do ficheiro que o
// browser carrega; o comportamento de cache do service worker é exercitado no browser, à parte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { startServer } from './helpers-server.mjs';

const RAIZ = join(import.meta.dirname, '..', '..');

async function conta(api, nome, extra = {}) {
  const r = await api({ action: 'register', acceptTerms: true, username: nome, name: nome, password: 'Test-only-2026', googleKey: `${nome}@example.com`, phone: '11912345678', ...extra });
  assert.equal(r.status, 200, `registro de ${nome}: ${JSON.stringify(r.data)}`);
  return r.cookie;
}
const lerEstado = async s => JSON.parse(await s.file());
// O arnês arranca o servidor num processo FILHO e ele CACHEIA o estado em memória: escrever no community.json
// não chega. Para testar a equipe, reinicia-se o servidor com o estado atual como seed e OPY_ADMIN_IDS apontado à
// conta. A sessão sobrevive porque o OPY_SESSION_SECRET do arnês é fixo.
async function reiniciarComAdmin(s, username) {
  const estado = JSON.parse(await s.file());
  const alvo = estado.accounts.find(a => a.username === username);
  assert.ok(alvo, `conta ${username} não existe`);
  await s.stop().catch(() => {});
  return startServer({ env: { OPY_ADMIN_IDS: alvo.id }, seed: estado });
}

async function cenario(api) {
  const a = await conta(api, 'ana'), b = await conta(api, 'beto');
  const post = await api({ action: 'publish', text: 'post do beto', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  const c = await api({ action: 'comment', postId, text: 'comentario da ana' }, { cookie: a });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const feed = await api(undefined, { cookie: b });
  const comentario = feed.data.posts.find(p => p.id === postId).comments.find(x => x.text === 'comentario da ana');
  assert.ok(comentario, 'o comentário não apareceu no feed');
  return { a, b, postId, commentId: comentario.id };
}

test('A2/P1-3: comentário de conta em exclusão sai do feed na hora e volta se a exclusão for cancelada', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const { a, b, postId } = await cenario(s.api);

  const pedido = await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });
  assert.equal(pedido.status, 200, JSON.stringify(pedido.data));

  const feedB = await s.api(undefined, { cookie: b });
  const comentarios = feedB.data.posts.find(p => p.id === postId).comments;
  assert.equal(comentarios.some(x => x.text === 'comentario da ana'), false, 'o comentário continuou público na carência');
  assert.equal(/ana/i.test(JSON.stringify(comentarios)), false, 'o nome dela ainda aparece nos comentários');

  // O estado NÃO foi apagado: a carência tem de ser reversível.
  const ancora = (await lerEstado(s)).posts.find(p => p.id === postId);
  assert.ok(ancora.comments.some(x => x.text === 'comentario da ana'), 'o comentário foi apagado em vez de ocultado');

  const volta = await s.api({ action: 'login', username: 'ana', password: 'Test-only-2026', cancelDeletion: true });
  assert.equal(volta.status, 200, JSON.stringify(volta.data));
  const feedDepois = await s.api(undefined, { cookie: b });
  assert.ok(feedDepois.data.posts.find(p => p.id === postId).comments.some(x => x.text === 'comentario da ana'), 'cancelar a exclusão não devolveu o comentário');
});

test('A2/P1-3: resposta de OUTRA pessoa a um comentário oculto não desaparece (sobe para o nível do post)', async t => {
  // Efeito colateral medido: a UI só desenha respostas debaixo do pai; se o pai é ocultado, a resposta ficava
  // órfã e o texto de quem não pediu exclusão nenhuma desaparecia do ecrã.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto');
  const post = await s.api({ action: 'publish', text: 'post com resposta', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'da ana' }, { cookie: a });
  let feed = await s.api(undefined, { cookie: b });
  const pai = feed.data.posts.find(p => p.id === postId).comments.find(c => c.text === 'da ana');
  assert.ok(pai, 'o comentário da ana não apareceu');
  const resposta = await s.api({ action: 'comment', postId, text: 'resposta do beto', replyTo: pai.id }, { cookie: b });
  assert.equal(resposta.status, 200, JSON.stringify(resposta.data));
  // controlo de vitalidade: a resposta TEM de nascer presa ao pai, senão o resto do teste não mede nada
  const comResposta = (await s.api(undefined, { cookie: b })).data.posts.find(p => p.id === postId).comments;
  const criada = comResposta.find(c => c.text === 'resposta do beto');
  assert.ok(criada && criada.parentId === String(pai.id), 'a resposta não ficou presa ao comentário da ana');

  await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });
  feed = await s.api(undefined, { cookie: b });
  const comentarios = feed.data.posts.find(p => p.id === postId).comments;
  assert.equal(comentarios.some(c => c.text === 'da ana'), false, 'o comentário da conta em exclusão ficou');
  const r = comentarios.find(c => c.text === 'resposta do beto');
  assert.ok(r, 'a resposta de outra pessoa desapareceu junto com o comentário do pai');
  assert.equal(r.parentId, '', 'a resposta continua órfã — a UI não a desenha');
});

test('A2/P1-3: o nome da conta em exclusão também não aparece nas reacções de outra pessoa', async t => {
  // Achado do validador (Ronda 1): o comentário saía, mas «reactedBy: ["ana"]» continuava projectado.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto');
  const post = await s.api({ action: 'publish', text: 'post reagido', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  const r = await s.api({ action: 'react', postId, reaction: 'like' }, { cookie: a });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  let feed = await s.api(undefined, { cookie: b });
  assert.ok(feed.data.posts.find(p => p.id === postId).reactedBy.some(n => /ana/i.test(n)), 'controlo: a reacção devia aparecer antes da exclusão');

  await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });
  feed = await s.api(undefined, { cookie: b });
  const p = feed.data.posts.find(x => x.id === postId);
  assert.equal(p.reactedBy.some(n => /ana/i.test(n)), false, 'o nome da conta em exclusão continua nas reacções');
  assert.ok((p.reactions.like || 0) >= 1, 'a reacção foi apagada do estado — não era isso que se pedia');
});

test('A2/P1-3: as notificações não repetem o nome nem o texto da conta em exclusão', async t => {
  // Achado da Ronda 2: o feed já filtrava, mas o sino (GET ?view=notifications) montava os itens a partir de
  // p.comments/reactions CRUS. O nome e o texto de um comentário dela (e o nome numa reacção) continuavam a
  // chegar a terceiros — a mesma fuga que o P1-3 diz fechar, por outra porta.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto'), c = await conta(s.api, 'carla');
  const post = await s.api({ action: 'publish', text: 'post do beto', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  const cm = await s.api({ action: 'comment', postId, text: 'SEGREDO-DA-ANA' }, { cookie: a });
  assert.equal(cm.status, 200, JSON.stringify(cm.data));
  await s.api({ action: 'react', postId, reaction: 'like' }, { cookie: a });

  // Controlo de vitalidade: ANTES da exclusão o sino mostra nome e texto dela.
  const antes = JSON.stringify((await s.get('/api/community?view=notifications', { cookie: b })).data);
  assert.ok(/ana/i.test(antes), 'controlo: a notificação da ana devia existir antes da exclusão');
  assert.ok(/SEGREDO-DA-ANA/.test(antes), 'controlo: o texto dela devia aparecer antes da exclusão');

  await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });
  const depois = JSON.stringify((await s.get('/api/community?view=notifications', { cookie: b })).data);
  assert.equal(/"?ana"?/i.test(depois), false, 'o nome da conta em exclusão continua nas notificações');
  assert.equal(/SEGREDO-DA-ANA/.test(depois), false, 'o texto do comentário dela continua nas notificações');
  // Controlo de não-vacuidade: uma terceira pessoa continua a notificar normalmente.
  const cc = await s.api({ action: 'comment', postId, text: 'comentario da carla' }, { cookie: c });
  assert.equal(cc.status, 200, JSON.stringify(cc.data));
  const terceiro = JSON.stringify((await s.get('/api/community?view=notifications', { cookie: b })).data);
  assert.ok(/carla/i.test(terceiro), 'o filtro apagou notificações legítimas de terceiros');
  // E o estado dela continua reversível (a carência não apaga).
  const ancora = (await lerEstado(s)).posts.find(p => p.id === postId);
  assert.ok(ancora.comments.some(x => x.text === 'SEGREDO-DA-ANA'), 'o comentário foi apagado em vez de ocultado');
});

test('B1 (Ronda 2): apagar um comentário NÃO apaga as respostas de terceiros nem a mídia delas', async t => {
  // Achado F3 do validador: `item.parentId === c.id` arrastava as respostas de outras pessoas para o lixo em
  // silêncio, e o adminLog só registava a remoção do alvo. Moderação de um comentário não pode apagar a conversa
  // de quem não foi moderado — as respostas sobem para o nível do post (mesma regra da conta oculta).
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto'), c = await conta(s.api, 'carla'), adm = await conta(s.api, 'curadoria');
  const post = await s.api({ action: 'publish', text: 'post com conversa', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'ALVO-ADMIN' }, { cookie: a });
  const alvo = (await s.api(undefined, { cookie: b })).data.posts.find(p => p.id === postId).comments.find(x => x.text === 'ALVO-ADMIN');
  const rep = await s.api({ action: 'comment', postId, text: 'RESPOSTA-DA-CARLA', replyTo: alvo.id }, { cookie: c });
  assert.equal(rep.status, 200, JSON.stringify(rep.data));

  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));
  const r = await s2.api({ action: 'comment_delete', postId, commentId: alvo.id, reason: 'assedio' }, { cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.data));

  const estado = await lerEstado(s2);
  const comentarios = estado.posts.find(p => p.id === postId).comments;
  assert.equal(comentarios.some(x => x.text === 'ALVO-ADMIN'), false, 'o alvo não foi apagado');
  const resposta = comentarios.find(x => x.text === 'RESPOSTA-DA-CARLA');
  assert.ok(resposta, 'a resposta de terceiro foi apagada junto com o alvo');
  assert.ok(!resposta.parentId, 'a resposta ficou órfã (parentId a apontar para o alvo apagado)');
  const entrada = (estado.adminLog || []).at(-1);
  assert.equal(entrada.commentId, alvo.id);
  assert.equal('excerpt' in entrada, false, 'o TEXTO do comentário apagado ficou no registo de auditoria');
  assert.equal(entrada.repliesPromoted, 1, 'o registo não diz que promoveu uma resposta');
  // E o feed de terceiro continua a mostrar a resposta, agora no nível do post.
  const feedC = await s2.api(undefined, { cookie: c });
  const vista = feedC.data.posts.find(p => p.id === postId).comments.find(x => x.text === 'RESPOSTA-DA-CARLA');
  assert.equal(vista.parentId, '', 'a resposta não foi projectada ao nível do post');
});

test('B2 (Ronda 2): reason que não é string não vira «[object Object]» no registo', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const b = await conta(s.api, 'beto'), adm = await conta(s.api, 'curadoria');
  const post = await s.api({ action: 'publish', text: 'post do tipo', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'alvo do tipo' }, { cookie: b });
  const alvo = (await s.api(undefined, { cookie: b })).data.posts.find(p => p.id === postId).comments.find(x => x.text === 'alvo do tipo');
  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));
  const r = await s2.api({ action: 'comment_delete', postId, commentId: alvo.id, reason: { x: 1 } }, { cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const entrada = (await lerEstado(s2)).adminLog.at(-1);
  assert.equal(entrada.reason, 'Moderação de comentários', `motivo inválido foi aceite: ${JSON.stringify(entrada.reason)}`);
});

test('A2 (Ronda 2): membros da comunidade e quem viu o story não mostram a conta em exclusão', async t => {
  // Achados F1/F2: a lista de membros de uma comunidade e a lista de viewers de um story continuavam a projectar
  // o nome de quem pediu exclusão — a mesma fuga do P1-3, em duas superfícies que o feed não cobre.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto'), c = await conta(s.api, 'carla');

  // Ana entra numa comunidade pública e vê o story do Beto.
  const feedA = (await s.api(undefined, { cookie: a })).data;
  const comm = feedA.communities.find(x => x.visibility === 'public');
  assert.ok(comm, 'controlo: o servidor devia ter uma comunidade pública');
  const entra = await s.api({ action: 'community_join', communityId: comm.id }, { cookie: a });
  assert.equal(entra.status, 200, JSON.stringify(entra.data));
  const commAntes = (await s.api(undefined, { cookie: c })).data.communities.find(x => x.id === comm.id);
  assert.ok((commAntes.members || []).some(m => m.name === 'ana'), 'controlo: a ana devia estar na lista de membros antes da exclusão');
  const story = await s.api({ action: 'story_create', text: 'story do beto' }, { cookie: b });
  assert.equal(story.status, 200, JSON.stringify(story.data));
  const storyId = (await s.api(undefined, { cookie: b })).data.stories.find(x => x.text === 'story do beto').id;
  await s.api({ action: 'story_seen', storyId }, { cookie: a });

  // Controlo de vitalidade: antes da exclusão, Beto vê «ana» nos viewers.
  const antes = (await s.api(undefined, { cookie: b })).data.stories.find(x => x.id === storyId);
  assert.ok((antes.viewers || []).includes('ana'), 'controlo: o viewer devia aparecer antes da exclusão');

  await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });

  const feedC = (await s.api(undefined, { cookie: c })).data;
  const commDepois = feedC.communities.find(x => x.id === comm.id);
  assert.equal((commDepois.members || []).some(m => m.name === 'ana'), false, 'o nome da conta em exclusão continua na lista de membros');
  assert.equal(commDepois.membersCount, commAntes.membersCount - 1, 'a contagem de membros não acompanhou a lista');
  const depois = (await s.api(undefined, { cookie: b })).data.stories.find(x => x.id === storyId);
  assert.equal((depois.viewers || []).includes('ana'), false, 'o nome da conta em exclusão continua nos viewers do story');
  assert.equal(depois.views, antes.views - 1, 'a contagem de visualizações não acompanhou a lista');
});

test('A2 (Ronda 2b): pedido de amizade e live da conta em exclusão saem do sino e da descoberta', async t => {
  // Achados N1/N2 da Ronda 2: friend/live/live-invite do sino não passavam pelo filtro, e a live dela
  // continuava a ser listada em lives e acessível por link direto (?view=live&id=…).
  const s = await startServer({ env: { OPY_LIVE_URL: 'http://127.0.0.1:9' } });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto');
  const feedB0 = (await s.api(undefined, { cookie: b })).data;
  const betoId = feedB0.me.id;

  const pedido = await s.api({ action: 'friend', authorKey: `id:${betoId}` }, { cookie: a });
  assert.equal(pedido.status, 200, JSON.stringify(pedido.data));
  const live = await s.api({ action: 'live_start', text: 'live da ana' }, { cookie: a });
  assert.equal(live.status, 200, JSON.stringify(live.data));
  const livePostId = live.data.postId;

  // Controlo de vitalidade: antes da exclusão, o sino e a descoberta mostram a ana.
  const antes = JSON.stringify((await s.get('/api/community?view=notifications', { cookie: b })).data);
  assert.ok(/ana/i.test(antes), 'controlo: o pedido de amizade devia aparecer antes da exclusão');
  const feedAntes = (await s.api(undefined, { cookie: b })).data;
  assert.ok((feedAntes.lives || []).some(l => l.author === 'ana'), 'controlo: a live devia ser descoberta antes da exclusão');

  await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });

  const depois = JSON.stringify((await s.get('/api/community?view=notifications', { cookie: b })).data);
  assert.equal(/"?ana"?/i.test(depois), false, 'o sino continua a mostrar o nome da conta em exclusão (amizade/live)');
  const feedDepois = (await s.api(undefined, { cookie: b })).data;
  assert.equal((feedDepois.lives || []).some(l => l.author === 'ana'), false, 'a live dela continua a ser descoberta');
  const vista = await s.get(`/api/community?view=live&id=${encodeURIComponent(livePostId)}`, { cookie: b });
  assert.equal(vista.status, 404, 'a live dela continua acessível por link direto');
});

test('B1 (Ronda 2b): admin_remove_post não guarda o texto da publicação no registo', async t => {
  // Achado N4: o excerpt do comment_delete foi removido, mas o da publicação continuava a guardar a prosa
  // apagada — a erasure deixava o texto escrito no adminLog.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const b = await conta(s.api, 'beto'), adm = await conta(s.api, 'curadoria');
  const post = await s.api({ action: 'publish', text: 'TEXTO-QUE-DEVIA-SUMIR-DO-LOG', audience: 'public' }, { cookie: b });
  const postId = post.data.posts.find(p => p.text === 'TEXTO-QUE-DEVIA-SUMIR-DO-LOG').id;
  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));
  const r = await s2.api({ action: 'admin_remove_post', postId, reason: 'assedio' }, { cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const entrada = (await lerEstado(s2)).adminLog.at(-1);
  assert.equal(entrada.action, 'Publicação removida');
  assert.equal('excerpt' in entrada, false, 'o texto da publicação removida ficou no registo');
  assert.equal(JSON.stringify(entrada).includes('TEXTO-QUE-DEVIA-SUMIR'), false, 'a prosa apagada sobreviveu no registo');
  // Ronda 2b: motivo que não é string é recusado, em vez de gravar «[object Object]».
  const outro = await s2.api({ action: 'publish', text: 'outra publicação', audience: 'public' }, { cookie: b });
  const outroId = outro.data.posts.find(p => p.text === 'outra publicação').id;
  const invalido = await s2.api({ action: 'admin_remove_post', postId: outroId, reason: { x: 1 } }, { cookie: adm });
  assert.equal(invalido.status, 400, `motivo inválido foi aceite: ${JSON.stringify(invalido.data)}`);
  assert.equal(JSON.stringify((await lerEstado(s2)).adminLog).includes('"[object Object]"'), false, '«[object Object]» entrou no registo');
});

test('A2 (Ronda 2b): administradora de comunidade em exclusão não aparece em admins', async t => {
  // Achado N3: members/membersCount filtravam, mas o bloco admins/moderators continuava cru.
  let s = await startServer({ env: {} });
  t.after(() => s.stop().catch(() => {}));
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto');
  const criar = await s.api({ action: 'community_create', name: 'Comunidade da Ana', visibility: 'public', category: 'Projeto & Rede', description: 'x' }, { cookie: a });
  assert.equal(criar.status, 200, JSON.stringify(criar.data));
  const comm = (await s.api(undefined, { cookie: a })).data.communities.find(c => c.name === 'Comunidade da Ana');
  assert.ok(comm, 'a comunidade não foi criada');
  // Portão da main (§17): comunidade nova nasce 'aguardando_aprovacao' e não aparece a terceiros até o staff
  // global aprovar. O objeto deste teste é o filtro de exclusão em admins/members, não o portão.
  const equipa = await conta(s.api, 'staff.ux');
  s = await reiniciarComAdmin(s, 'staff.ux');
  (await s.api({ action: 'opy_comm_approve', communityId: comm.id, reason: 'UX-FIX: liberar a comunidade do teste' }, { cookie: equipa })).status === 200 || assert.fail('opy_comm_approve falhou');
  const antes = (await s.api(undefined, { cookie: b })).data.communities.find(c => c.id === comm.id);
  assert.ok((antes.admins || []).some(x => x.name === 'ana'), 'controlo: a ana devia ser admin antes da exclusão');

  await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });

  const depois = (await s.api(undefined, { cookie: b })).data.communities.find(c => c.id === comm.id);
  assert.equal((depois.admins || []).some(x => x.name === 'ana'), false, 'a admin em exclusão continua em admins');
  assert.equal((depois.members || []).some(x => x.name === 'ana'), false, 'a admin em exclusão continua em members');
});

test('A2 (Ronda 2b): roster do chat da comunidade não mostra a conta em exclusão', async t => {
  // Achado A2 da Ronda 2: o grupo da comunidade sincroniza g.members = c.members, e o roster do chat
  // (selected.members, contactos, busca) lia o nome sem filtro — a mesma lista de membros por outra porta.
  let s = await startServer({ env: {} });
  t.after(() => s.stop().catch(() => {}));
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto');
  const cr = await s.api({ action: 'community_create', name: 'Comunidade Chat', visibility: 'public', category: 'Projeto & Rede', description: 'x' }, { cookie: a });
  assert.equal(cr.status, 200, JSON.stringify(cr.data));
  const comm = (await s.api(undefined, { cookie: a })).data.communities.find(c => c.name === 'Comunidade Chat');
  assert.ok(comm, 'a comunidade não foi criada');
  // Portão da main (§17): aprovar antes de aceitar participantes (o objeto do teste é o roster, não o portão).
  const equipa = await conta(s.api, 'staff.ux');
  s = await reiniciarComAdmin(s, 'staff.ux');
  assert.equal((await s.api({ action: 'opy_comm_approve', communityId: comm.id, reason: 'UX-FIX: liberar a comunidade do teste' }, { cookie: equipa })).status, 200);
  assert.equal((await s.api({ action: 'community_join', communityId: comm.id }, { cookie: b })).status, 200);
  assert.equal((await s.api({ action: 'community_chat', communityId: comm.id }, { cookie: b })).status, 200);
  const chatKey = (await s.api(undefined, { cookie: b })).data.communities.find(c => c.id === comm.id).chatKey;
  assert.ok(chatKey, 'a conversa da comunidade não foi criada');

  const antes = (await s.get(`/api/community?view=chat&key=${encodeURIComponent(chatKey)}`, { cookie: b })).data;
  assert.ok((antes.selected?.members || []).some(m => m.name === 'ana'), 'controlo: a ana devia estar no roster antes');
  const buscaAntes = (await s.get('/api/community?view=chat&find=ana', { cookie: b })).data;
  assert.ok((buscaAntes.found || []).some(p => p.name === 'ana'), 'controlo: a busca devia encontrar a ana antes');

  await s.api({ action: 'account_delete_request', password: 'Test-only-2026' }, { cookie: a });

  const depois = (await s.get(`/api/community?view=chat&key=${encodeURIComponent(chatKey)}`, { cookie: b })).data;
  assert.equal((depois.selected?.members || []).some(m => m.name === 'ana'), false, 'a conta em exclusão continua no roster do grupo');
  const buscaDepois = (await s.get('/api/community?view=chat&find=ana', { cookie: b })).data;
  assert.equal((buscaDepois.found || []).some(p => p.name === 'ana'), false, 'a conta em exclusão continua na busca do chat');
});

test('A2/P2-9: desativar a conta esconde os comentários dela (o diálogo promete-o)', async t => {
  // O texto de «Desativar conta» diz «seus comentários somem da rede até você entrar de novo». Medido antes: ficavam.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto');
  const post = await s.api({ action: 'publish', text: 'post da desativacao', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'comentario da ana' }, { cookie: a });
  await s.api({ action: 'account_deactivate', password: 'Test-only-2026' }, { cookie: a });
  let feed = await s.api(undefined, { cookie: b });
  assert.equal(feed.data.posts.find(p => p.id === postId).comments.some(c => /ana/i.test(c.text + c.author)), false, 'a conta desativada continua com o comentário à vista');

  // Voltar atrás (entrar de novo) devolve o comentário — nada foi apagado.
  const volta = await s.api({ action: 'login', username: 'ana', password: 'Test-only-2026' });
  assert.equal(volta.status, 200, JSON.stringify(volta.data));
  feed = await s.api(undefined, { cookie: b });
  assert.ok(feed.data.posts.find(p => p.id === postId).comments.some(c => /ana/i.test(c.text)), 'entrar de novo não devolveu o comentário');
});

test('B1/A2: a equipa continua a ver e a apagar o comentário de uma conta desativada', async t => {
  // Ronda 2: ao esconder comentários de contas desativadas, o filtro apanhava também o staff — sem o comentário no
  // feed não há id nem botão, e a moderação ficava cega exactamente onde precisa de agir.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const a = await conta(s.api, 'ana'), b = await conta(s.api, 'beto'), adm = await conta(s.api, 'curadoria');
  const post = await s.api({ action: 'publish', text: 'post da moderacao', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'comentario da ana' }, { cookie: a });
  await s.api({ action: 'account_deactivate', password: 'Test-only-2026' }, { cookie: a });

  const feedB = await s.api(undefined, { cookie: b });
  assert.equal(feedB.data.posts.find(p => p.id === postId).comments.length, 0, 'o membro comum devia deixar de ver o comentário');

  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));
  const doAdm = (await s2.api(undefined, { cookie: adm })).data.posts.find(p => p.id === postId).comments;
  assert.equal(doAdm.length, 1, 'a equipa ficou cega ao comentário da conta desativada');
  const r = await s2.api({ action: 'comment_delete', postId, commentId: doAdm[0].id, reason: 'assedio' }, { cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.data));
});

test('B2: motivo com 400 caracteres e emoji não é recusado nem corta o emoji a meio', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const b = await conta(s.api, 'beto'), adm = await conta(s.api, 'curadoria');
  const post = await s.api({ action: 'publish', text: 'post do motivo', audience: 'public' }, { cookie: b });
  const postId = post.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'alvo do motivo' }, { cookie: b });
  const feed = await s.api(undefined, { cookie: b });
  const commentId = feed.data.posts.find(p => p.id === postId).comments.find(c => c.text === 'alvo do motivo').id;
  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));

  // Caso A: emoji no meio — o corte em 300 tem de o manter inteiro.
  const motivoA = 'a'.repeat(200) + '🔥' + 'b'.repeat(200);
  const ra = await s2.api({ action: 'comment_delete', postId, commentId, reason: motivoA }, { cookie: adm });
  assert.equal(ra.status, 200, 'motivo longo não pode bloquear a moderação: ' + JSON.stringify(ra.data));
  const guardadoA = (await lerEstado(s2)).adminLog.at(-1).reason;
  assert.ok(guardadoA.length <= 300, `o motivo guardado tem ${guardadoA.length} unidades`);
  assert.ok(guardadoA.includes('🔥'), 'o emoji desapareceu do motivo');
  assert.equal(/[\uD800-\uDBFF]$/.test(guardadoA), false, 'o corte deixou metade de um par surrogate');

  // Caso B: o corte cai exactamente a meio do emoji — tem de o DESCARTAR, nunca guardar metade.
  await s2.api({ action: 'comment', postId, text: 'segundo alvo' }, { cookie: b });
  const feed2 = await s2.api(undefined, { cookie: adm });
  const alvo2 = feed2.data.posts.find(p => p.id === postId).comments.find(c => c.text === 'segundo alvo').id;
  const motivoB = 'a'.repeat(299) + '🔥' + 'zzz';
  const rb = await s2.api({ action: 'comment_delete', postId, commentId: alvo2, reason: motivoB }, { cookie: adm });
  assert.equal(rb.status, 200, JSON.stringify(rb.data));
  const guardadoB = (await lerEstado(s2)).adminLog.at(-1).reason;
  assert.ok(guardadoB.length <= 300, 'o motivo do caso B passa de 300 unidades');
  assert.equal(/[\uD800-\uDBFF]$/.test(guardadoB), false, 'o caso B guardou metade de um par surrogate');
  assert.equal(guardadoB.includes('\uFFFD'), false, 'o caso B guardou um caracter inválido');
});

test('A1/P1-2: a meta traz os dois canais reais e a tela monta um link por canal', () => {
  // Decisão do operador (2026-11-30): e-mail + WhatsApp, separados por «|» na meta.
  const php = readFileSync(join(RAIZ, 'preview', 'page.php'), 'utf8');
  const meta = php.match(/<meta name="opy-support" content="([^"]*)"/);
  assert.ok(meta, 'meta[name=opy-support] ausente em page.php');
  assert.deepEqual(meta[1].split('|').map(s => s.trim()),
    ['mailto:etnias.site@gmail.com', 'https://wa.me/5511993252751'],
    'a meta não tem os dois canais da equipa');
  const js = readFileSync(join(RAIZ, 'preview', 'preview.js'), 'utf8');
  assert.match(js, /split\('\|'\)/, 'o JS não separa os canais da meta');
  assert.match(js, /Fale com a equipe por e-mail/, 'não há rótulo de e-mail');
  assert.match(js, /Fale com a equipe pelo WhatsApp/, 'não há rótulo de WhatsApp');
});

test('B1: admin apaga comentário em post PRIVADO e o registo guarda a visibilidade', async t => {
  // Decisão do operador (2026-11-30): abuso é abuso, independentemente da audiência. Só a equipa, só comment_delete.
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const b = await conta(s.api, 'beto'), adm = await conta(s.api, 'curadoria'), c = await conta(s.api, 'carla');
  const p = await s.api({ action: 'publish', text: 'post privado', audience: 'private' }, { cookie: b });
  const postId = p.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'alvo privado' }, { cookie: b });
  const commentId = (await s.api(undefined, { cookie: b })).data.posts.find(x => x.id === postId).comments.find(x => x.text === 'alvo privado').id;

  const alheio = await s.api({ action: 'comment_delete', postId, commentId }, { cookie: c });
  assert.equal(alheio.status, 404, 'um membro comum alcançou um post privado');

  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));
  const r = await s2.api({ action: 'comment_delete', postId, commentId, reason: 'assedio' }, { cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const entrada = (await lerEstado(s2)).adminLog.at(-1);
  assert.equal(entrada.postVisibility, 'private', 'o registo não guarda a visibilidade do post');
  assert.equal(entrada.postId, postId);
  assert.match(entrada.reason, /assedio/);
});

test('B1: membro comum não apaga comentário de terceiro; autor e dono do post continuam a poder', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const { a, b, postId, commentId } = await cenario(s.api);
  const c = await conta(s.api, 'carla');

  const terceiro = await s.api({ action: 'comment_delete', postId, commentId }, { cookie: c });
  assert.equal(terceiro.status, 403, 'um membro comum apagou comentário de terceiro');

  const dono = await s.api({ action: 'comment_delete', postId, commentId }, { cookie: b });
  assert.equal(dono.status, 200, 'o dono do post deixou de poder apagar');

  await s.api({ action: 'comment', postId, text: 'outro' }, { cookie: a });
  const feed = await s.api(undefined, { cookie: a });
  const id2 = feed.data.posts.find(p => p.id === postId).comments.find(x => x.text === 'outro').id;
  const autor = await s.api({ action: 'comment_delete', postId, commentId: id2 }, { cookie: a });
  assert.equal(autor.status, 200, 'o autor deixou de poder apagar o próprio comentário');
});

test('B1: admin apaga comentário de terceiro sem demolir a publicação', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const { b, postId, commentId } = await cenario(s.api);
  const adm = await conta(s.api, 'curadoria');
  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));
  const r = await s2.api({ action: 'comment_delete', postId, commentId, reason: 'ofensa' }, { cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const feed = await s2.api(undefined, { cookie: b });
  const post = feed.data.posts.find(p => p.id === postId);
  assert.ok(post, 'o post desapareceu — a moderação demoliu em vez de remover o comentário');
  assert.equal(post.comments.some(x => x.id === commentId), false, 'o comentário ficou');
});

test('B2: exclusão pela moderação grava adminLog com post, comentário e motivo; a do autor não grava', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const { a, b, postId, commentId } = await cenario(s.api);

  const antes = (await lerEstado(s)).adminLog || [];
  await s.api({ action: 'comment_delete', postId, commentId }, { cookie: a });
  const depoisAutor = (await lerEstado(s)).adminLog || [];
  assert.equal(depoisAutor.length, antes.length, 'a exclusão pelo autor gerou entrada de adminLog');

  await s.api({ action: 'comment', postId, text: 'para a moderacao' }, { cookie: a });
  const feed = await s.api(undefined, { cookie: a });
  const id2 = feed.data.posts.find(p => p.id === postId).comments.find(x => x.text === 'para a moderacao').id;

  const adm = await conta(s.api, 'curadoria');
  const s2 = await reiniciarComAdmin(s, 'curadoria');
  t.after(() => s2.stop().catch(() => {}));
  const r = await s2.api({ action: 'comment_delete', postId, commentId: id2, reason: 'linguagem abusiva' }, { cookie: adm });
  assert.equal(r.status, 200, JSON.stringify(r.data));

  const log = (await lerEstado(s2)).adminLog || [];
  assert.ok(log.length > depoisAutor.length, 'a moderação não registou nada');
  const entrada = JSON.stringify(log[log.length - 1]);
  assert.match(entrada, /linguagem abusiva/, 'o motivo não ficou no registo');
  assert.ok(entrada.includes(postId), 'o id do post não ficou no registo');
  assert.ok(entrada.includes(id2), 'o id do comentário não ficou no registo');
});

test('B2: moderador também pode, e a exclusão dele fica registada', async t => {
  const s = await startServer({ env: {} });
  t.after(() => s.stop());
  const { postId, commentId } = await cenario(s.api);
  const mod = await conta(s.api, 'moderadora');
  const s2 = await reiniciarComAdmin(s, 'moderadora');   // OPY_ADMIN_IDS dá admin; o papel de moderator vem do registo? ver nota
  t.after(() => s2.stop().catch(() => {}));
  const estado = JSON.parse(await s2.file());
  estado.accounts.find(a => a.username === 'moderadora').role = 'moderator';
  await s2.stop().catch(() => {});
  const s3 = await startServer({ env: {}, seed: estado });   // sem OPY_ADMIN_IDS: o papel tem de vir de account.role
  t.after(() => s3.stop().catch(() => {}));
  const antes = ((await lerEstado(s3)).adminLog || []).length;
  const r = await s3.api({ action: 'comment_delete', postId, commentId }, { cookie: mod });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(((await lerEstado(s3)).adminLog || []).length, antes + 1, 'moderador apagou sem registo');
});

// P2-2 — o service worker é exercitado a SÉRIO num sandbox (antes só se lia a forma do ficheiro). O defeito era
// cache-first cego: quem já tinha visto a foto continuava a vê-la depois de apagada. Aqui chama-se o handler real.
function swSandbox(fetchImpl) {
  const src = readFileSync(join(RAIZ, 'preview', 'sw.js'), 'utf8');
  const listeners = {};
  const store = new Map(); const deleted = []; const put = [];
  const keyOf = r => String(r && r.url ? r.url : r);
  const cache = {
    async match(r) { return store.get(keyOf(r)); },
    async put(r, res) { put.push(keyOf(r)); store.set(keyOf(r), res); },
    async delete(r) { deleted.push(keyOf(r)); return store.delete(keyOf(r)); },
    async keys() { return [...store.keys()].map(u => ({ url: u })); },
    async add() {}
  };
  const ctx = {
    self: { addEventListener: (t, f) => { listeners[t] = f; }, location: { origin: 'https://etnias.site' }, skipWaiting() {}, clients: { claim() {}, matchAll: async () => [], openWindow: async () => ({}) }, registration: { showNotification: async () => {} } },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    fetch: fetchImpl, Headers, Request, Response, URL, Date, Promise, Set, Map, Math, Number, String, Array, Object, JSON, console, setTimeout, clearTimeout
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const pedir = url => {
    let capturado;
    const request = { method: 'GET', url, headers: { has: () => false }, mode: 'cors' };
    listeners.fetch({ request, respondWith: p => { capturado = p; } });
    return capturado;
  };
  return { store, deleted, put, pedir };
}

test('C2/P2-2: a cópia local pinta já, o 404 revoga-a em segundo plano, offline serve, sem nada dá erro', async () => {
  const FOTO = 'https://etnias.site/api/media?id=foto1';
  const guardada = () => new Response('bytes', { status: 200, headers: { 'content-type': 'image/jpeg', 'x-opy-cached-at': String(Date.now()) } });
  const tick = () => new Promise(r => setTimeout(r, 0));

  // 1) cópia local + servidor já sem a foto: a foto aparece JÁ e a entrada é revogada nesse carregamento
  let s = swSandbox(async () => new Response('', { status: 404 }));
  s.store.set(FOTO, guardada());
  const r1 = await s.pedir(FOTO);
  assert.equal(r1.status, 200, 'a cópia local devia ser servida imediatamente');
  await tick();
  assert.deepEqual(s.deleted, [FOTO], 'o 404 não revogou a entrada do cache');
  assert.equal(s.store.has(FOTO), false, 'a foto apagada continua guardada');
  // e a chamada seguinte já não a serve: o servidor diz 404 e é isso que chega ao browser
  const r1b = await s.pedir(FOTO);
  assert.equal(r1b.status, 404, 'a foto continuou a ser servida depois da revogação');

  // 2) A REGRESSÃO MEDIDA (808 ms por imagem): com cópia local, a resposta NÃO pode esperar pela rede.
  // Aqui a rede nunca responde; se o código bloquear, este teste nunca termina.
  s = swSandbox(() => new Promise(() => {}));
  s.store.set(FOTO, guardada());
  const t0 = Date.now(); const r2 = await s.pedir(FOTO); const dt = Date.now() - t0;
  assert.equal(r2.status, 200);
  assert.ok(dt < 50, `a imagem esperou ${dt} ms pela rede com uma cópia local disponível`);

  // 3) sem cópia: espera a rede e guarda a versão actual
  s = swSandbox(async () => new Response('nova', { status: 200, headers: { 'content-type': 'image/jpeg' } }));
  const r3 = await s.pedir(FOTO);
  assert.equal(r3.status, 200);
  assert.deepEqual(s.put, [FOTO], 'não guardou a imagem que veio da rede');

  // 4) sem cópia e sem rede: erro explícito, nunca uma resposta inventada
  s = swSandbox(async () => { throw new TypeError('offline'); });
  const r4 = await s.pedir(FOTO);
  assert.equal(r4.type, 'error');

  // 5) com cópia e sem rede: o cache é a única fonte — o offline não regrediu
  s = swSandbox(async () => { throw new TypeError('offline'); });
  s.store.set(FOTO, guardada());
  const r5 = await s.pedir(FOTO);
  assert.equal(r5.status, 200, 'perdeu o fallback offline');

  // 6) RESSURREIÇÃO: um 200 em voo não pode voltar a guardar a foto que já foi revogada (corrida da Ronda 2)
  let resposta = () => new Response('', { status: 404 });
  s = swSandbox(async () => resposta());
  s.store.set(FOTO, guardada());
  await s.pedir(FOTO); await tick();
  assert.equal(s.store.has(FOTO), false, 'a foto não chegou a ser revogada');
  resposta = () => new Response('bytes', { status: 200, headers: { 'content-type': 'image/jpeg' } });
  const r6 = await s.pedir(FOTO);
  assert.equal(r6.status, 200, 'a chamada seguinte devia ir à rede');
  assert.equal(s.store.has(FOTO), false, 'a foto revogada voltou ao cache por um 200 tardio');

  // 7) EXPIRAÇÃO: o cabeçalho do sw.js promete 7 dias; o carimbo era gravado e nunca lido
  s = swSandbox(async () => new Response('nova', { status: 200, headers: { 'content-type': 'image/jpeg' } }));
  s.store.set(FOTO, new Response('velha', { status: 200, headers: { 'content-type': 'image/jpeg', 'x-opy-cached-at': String(Date.now() - 8 * 24 * 3600e3) } }));
  const r7 = await s.pedir(FOTO);
  assert.equal(r7.status, 200);
  assert.deepEqual(s.put, [FOTO], 'serviu a cópia de 8 dias em vez de ir à rede');
});

test('C4/P2-8: o nome acessível dos cartões de story/live e dos contadores contém o texto visível', () => {
  const js = readFileSync(join(RAIZ, 'preview', 'preview.js'), 'utf8');
  const live = js.match(/setAttribute\('aria-label',`([^`]*\$\{l\.author\}[^`]*)`\)/);
  assert.ok(live, 'rótulo da live não encontrado');
  assert.match(live[1], /AO VIVO/, 'o texto visível «AO VIVO» não está no nome acessível');
  // O nó que o axe realmente acusou (1 por página) é o «Seu story», não a live: o rótulo tem de conter o texto visível.
  const criar = js.match(/make\('strong','Seu story'\)\);create\.setAttribute\('aria-label',([^)]*)\)/);
  assert.ok(criar, 'rótulo do «Seu story» não encontrado');
  assert.match(criar[1], /Seu story/, 'o rótulo do «Seu story» não contém o texto visível');
  // Contadores de não-lidos: o número é texto visível dentro do link; entra no rótulo e sai da árvore de acessibilidade.
  const paint = js.match(/const paintUnread=function[\s\S]*?\n \};/);
  assert.ok(paint, 'paintUnread não encontrado');
  assert.match(paint[0], /setAttribute\('aria-hidden','true'\)/, 'o balão do contador não está escondido do leitor de tela');
  assert.match(paint[0], /sem ler/, 'a contagem não entra no nome acessível do link');
  // Cartão do PRÓPRIO autor: o texto visível é «Você» (+ número do balão). Só apareceu com conta que tem stories.
  assert.match(js, /item\.own\?`Ver \$\{quantos\} \$\{group\.length===1\?'seu':'seus'\} \(Você\)`/,
    'o cartão do próprio autor não põe «Você» no nome acessível');
  // O «+» do cartão de criar story é decorativo: tem de sair da árvore de acessibilidade, senão passa a ser texto
  // visível que o rótulo não contém (foi o que o validador mediu: visível «+ Seu story» vs rótulo «Seu story: …»).
  assert.match(js, /const mais=make\('b','\+','story-plus'\);mais\.setAttribute\('aria-hidden','true'\)/,
    'o «+» continua a contar como texto visível dentro do botão');
  // O balão com o número também é decorativo: a contagem já vai no rótulo («Ver 2 stories seus (Você)»), e o texto
  // visível «2 Você» não é uma sequência contígua do nome — o axe continua a acusar enquanto o número for texto lido.
  assert.match(js, /const balao=make\('b',String\(group\.length\),'story-count'\);balao\.setAttribute\('aria-hidden','true'\)/,
    'o balão do número continua legível como texto visível');
  // O anel inteiro (avatar + selos) é decorativo dentro do botão. Sem isto, um avatar REAL traz `alt="Foto de X"`
  // para dentro do texto visível e o nome acessível deixa de o conter (hipótese levantada na Ronda 2).
  const anel = js.match(/const ring=make\('span',undefined,'story-ring'\);[^\n]*/g) || [];
  assert.ok(anel.length >= 2, 'não encontrei os anéis dos story-pills');
  for (const linha of anel) assert.match(linha, /ring\.setAttribute\('aria-hidden','true'\)/, 'anel do story-pill sem aria-hidden');
});

test('C4/P2-8: paintUnread — 1, 99+ e volta a 0 (o balão desaparece)', () => {
  // O teste anterior lê o fonte; este EXERCITA a função que o browser corre, com um DOM mínimo. Sem isto, o caso
  // «99+» e o «volta a 0» nunca eram medidos — e é precisamente no 0 que o balão tem de sair da árvore.
  const js = readFileSync(join(RAIZ, 'preview', 'preview.js'), 'utf8');
  const fnSrc = js.match(/const paintUnread=function[\s\S]*?\n \};/)[0];
  const mkLink = () => {
    const link = { attrs: {}, _badge: null, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
    link.append = el => { link._badge = el; el._link = link; };
    return link;
  };
  const make = () => ({ textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, remove() { if (this._link) this._link._badge = null; } });
  const $ = (sel, root) => root._badge;
  const paintUnread = new Function('$', 'make', `${fnSrc}; return paintUnread;`)($, make);

  const link = mkLink();
  paintUnread(link, 'Mensagens', 0);
  assert.equal(link._badge, null, 'contador 0 desenhou um balão');
  assert.equal(link.getAttribute('aria-label'), 'Mensagens');

  paintUnread(link, 'Mensagens', 1);
  assert.equal(link._badge.textContent, '1');
  assert.equal(link._badge.getAttribute('aria-hidden'), 'true', 'o número continua exposto ao leitor de tela');
  assert.match(link.getAttribute('aria-label'), /Mensagens: 1 sem ler/);

  paintUnread(link, 'Mensagens', 100);
  assert.equal(link._badge.textContent, '99+', '100 não foi abreviado');
  assert.match(link.getAttribute('aria-label'), /Mensagens: 99\+ sem ler/);

  paintUnread(link, 'Mensagens', 0);
  assert.equal(link._badge, null, 'ao voltar a 0 o balão ficou pendurado');
  assert.equal(link.getAttribute('aria-label'), 'Mensagens', 'o rótulo ficou a dizer «sem ler» com 0');
});

test('sintaxe: todo o JS servido ao browser compila (o defeito que este UTAC quase enviou)', () => {
  // Um comentário `//` acrescentado ao fim de uma linha minificada engole o que vem depois — foi assim que a chaveta
  // de um for desapareceu e o preview.js inteiro deixou de correr. node --check apanha; o browser só mostra ecrã morto.
  const alvos = ['preview/preview.js', 'preview/preview.css'.replace('.css', '.js'), 'preview/chat.js', 'preview/ui.js', 'preview/sw.js']
    .filter(f => f.endsWith('.js'));
  for (const f of alvos.concat(['preview/calls.js', 'preview/live.js', 'preview/stories.js', 'preview/pages.js', 'preview/panels.js'])) {
    try {
      execFileSync(process.execPath, ['--check', join(RAIZ, f)], { stdio: 'pipe' });
    } catch (e) {
      assert.fail(`${f} não compila: ${String(e.stderr || e.message).split('\n').slice(0, 3).join(' ')}`);
    }
  }
});
