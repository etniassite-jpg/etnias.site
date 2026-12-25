// UTAC 058 — uma trava por item do inventário. Corre no check obrigatório `unit`; tirar um assert reprova no guardiao-testes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { startServer } from './helpers-server.mjs';
import { guardiaoAction, guardiaoAdminAction, guardiaoView, guardiaoAdminView, guardiaoMedia, guardiaoVegetacaoComentarios } from '../../preview/server/guardiao.mjs';
import { purgeAccount, exportAccountData } from '../../preview/server/lgpd.mjs';
import { publicPost } from '../../preview/server/share.mjs';

const SENHA = 'Test-only-2026';
const raiz = f => new URL('../../' + f, import.meta.url);
const uuid = n => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const proibido = e => e.status === 403;
// Quadrado de 1 grau com canto em (lat, lng).
const area = (lat, lng) => [[lat, lng], [lat, lng + 1], [lat + 1, lng + 1], [lat + 1, lng]];

// Povos A e B, cada um com liderança e território aprovado; autora e comum são contas sem papel.
function mundo() {
  const conta = (id, name, extra = {}) => ({ id, name, username: `u_${id}`, createdAt: 1, sessions: [], ...extra });
  const state = { accounts: [conta('adm', 'Ana Admin', { role: 'admin' }), conta('lidA', 'Lia Lider'), conta('lidB', 'Beto Lider'), conta('autora', 'Zilda Autora', { povo: 'Povo Sigiloso' }), conta('comum', 'Caio Comum')], posts: [], dms: [], adminTeam: {} };
  const por = id => state.accounts.find(a => a.id === id);
  const env = {};
  const adm = (quem, body) => guardiaoAdminAction(state, por(quem), body, env);
  const faz = (quem, body, upload = null) => guardiaoAction(state, por(quem), body, upload, env);
  const povo = nome => adm('adm', { action: 'guardiao_admin_povo_save', nome, regiao: 'Norte' }).povo.id;
  const A = povo('Povo A'), B = povo('Povo B');
  const gestor = (id, povoId, extra = {}) => adm('adm', { action: 'guardiao_admin_gestor_save', userQuery: id, nomeCompleto: por(id).name, funcao: 'lideranca', povoId, status: 'ativo', ...extra });
  const terra = (quem, nome, povo_id, coordenadas) => adm(quem, { action: 'guardiao_admin_terra_save', nome, povo_id, status_demarcacao: 'demarcada', coordenadas }).terra;
  gestor('lidA', A); gestor('lidB', B);
  const tA = terra('adm', 'TI A', A, area(-30, -50)), tB = terra('adm', 'TI B', B, area(-20, -45));
  const ponto = (lat, lng, upload = null, quem = 'autora') => faz(quem, { action: 'guardiao_ponto_create', nome: 'Ponto sintético', categoria: 'nascente', latitude: lat, longitude: lng }, upload).pontoId;
  const trilha = (lat, lng, upload = null, quem = 'autora') => faz(quem, { action: 'guardiao_trilha_create', nome: 'Trilha sintética', pontos: [{ lat, lng }, { lat: lat + 0.01, lng: lng + 0.01 }] }, upload).trilhaId;
  const veg = (lat, lng, upload = null, quem = 'autora') => faz(quem, { action: 'guardiao_vegetacao_create', nome: 'Árvore sintética', tipo: 'arvore', latitude: lat, longitude: lng }, upload).vegetacaoId;
  const denuncia = (lat, lng) => faz('autora', { action: 'guardiao_denuncia_create', tipo: 'garimpo', descricao: 'Relato sintetico para teste.', data_ocorrencia: '2026-12-20', latitude: lat, longitude: lng, anonimo: true }).denuncia.id;
  const fila = quem => guardiaoAdminView(state, por(quem), env).denuncias.map(d => d.id);
  return { state, env, por, adm, faz, gestor, terra, A, B, tA, tB, ponto, trilha, veg, denuncia, fila };
}

// Servidor real, com sessão: uma conta comum, uma autora e a administração.
async function servidor(t) {
  let s = await startServer();
  t.after(() => s.stop());
  const conta = async n => (await s.api({ action: 'register', acceptTerms: true, username: n, name: `Nome ${n}`, password: SENHA, googleKey: `${n}@example.com`, phone: '11912345678' })).cookie;
  const ck = { adm: await conta('admsint'), autora: await conta('autorasint'), comum: await conta('comumsint') };
  const seed = JSON.parse(await s.file());
  await s.stop();
  s = await startServer({ env: { OPY_ADMIN_IDS: seed.accounts.find(a => a.username === 'admsint').id }, seed });
  return { s, ck };
}

test('UTAC058 D-057-1: histórico servido só com os campos previstos', () => {
  const m = mundo(), id = m.denuncia(-29.5, -49.5);
  m.adm('lidA', { action: 'guardiao_admin_denuncia_status', id, status: 'aprovado' });
  const d = guardiaoView(m.state, m.por('comum'), m.env).denuncias.find(x => x.id === id);
  assert.ok(d.historico.length >= 2);
  assert.ok(d.historico.every(h => !('byId' in h)));
});

test('UTAC058 D-057-2: excluir um registro de campo retira a publicação e as partilhas dela', () => {
  for (const [kind, criar, acao] of [['trilha', 'trilha', 'guardiao_trilha_delete'], ['ponto', 'ponto', 'guardiao_ponto_delete'], ['vegetacao', 'veg', 'guardiao_vegetacao_delete']]) {
    const m = mundo(), id = m[criar](-29.5, -49.5, { ids: [uuid(1)], ...(kind === 'trilha' ? {} : { audioId: uuid(2) }) });
    const post = m.state.posts.find(p => p.guardiaoCard?.id === id);
    assert.ok(post, `${kind}: controle, a publicação existe`);
    m.state.posts.push({ id: 'partilha', authorId: 'comum', author: 'Caio Comum', text: 'minha nota', audience: 'public', comments: [], reactions: {}, repostOf: { id: post.id, author: post.author, authorKey: 'id:autora', createdAt: 1, text: post.text, location: post.location, media: post.media } });
    m.state.posts.push({ id: 'alheia', authorId: 'comum', author: 'Caio Comum', text: 'outra', audience: 'public', comments: [], reactions: {} });
    const r = m.faz('autora', { action: acao, id });
    assert.deepEqual(m.state.posts.map(p => p.id).sort(), ['alheia', 'partilha'], kind);
    const partilha = m.state.posts.find(p => p.id === 'partilha');
    assert.equal(partilha.text, 'minha nota', 'a nota de quem partilhou fica');
    assert.ok(!/sintétic|-29|-49/.test(JSON.stringify({ ...partilha.repostOf, id: '' })), `${kind}: a partilha não guarda nome nem local`);
    assert.ok(r.removedIds.includes(uuid(1)), `${kind}: a foto sai do disco`);
    if (kind !== 'trilha') assert.ok(r.removedIds.includes(uuid(2)), `${kind}: o áudio sai do disco`);
  }
});

test('UTAC058 D-057-3: registro de campo só entra no feed depois da curadoria', async t => {
  const { s, ck } = await servidor(t);
  const feed = async (cookie, q = '') => (await s.get('/api/community?view=posts' + q, { cookie })).data.posts.filter(p => p.guardiaoCard);
  const criar = [
    ['trilha', { action: 'guardiao_trilha_create', nome: 'Trilha sintética', pontos: [{ lat: -3, lng: -60 }, { lat: -3.01, lng: -60.01 }] }, 'trilhaId'],
    ['ponto', { action: 'guardiao_ponto_create', nome: 'Ponto sintético', categoria: 'nascente', latitude: -3, longitude: -60 }, 'pontoId'],
    ['vegetacao', { action: 'guardiao_vegetacao_create', nome: 'Árvore sintética', tipo: 'arvore', latitude: -3, longitude: -60 }, 'vegetacaoId']
  ];
  for (const [kind, body, campo] of criar) {
    const id = (await s.api(body, { cookie: ck.autora })).data[campo];
    const meu = (await feed(ck.autora)).find(p => p.guardiaoCard.id === id);
    assert.ok(meu, `${kind}: quem registrou vê a própria publicação`);
    assert.deepEqual(await feed(ck.comum), [], `${kind}: pendente não aparece`);
    assert.deepEqual(await feed(ck.comum, `&id=${meu.id}`), [], `${kind}: nem pelo link direto`);
    assert.equal(publicPost(JSON.parse(await s.file()), meu.id), null, `${kind}: nem na página pública`);
    assert.equal((await s.api({ action: 'repost', postId: meu.id }, { cookie: ck.autora })).status, 400, `${kind}: pendente não se reposta`);
    const st = status => s.api({ action: 'guardiao_admin_campo_status', kind, id, status }, { cookie: ck.adm });
    assert.equal((await st('aprovado')).status, 200);
    assert.deepEqual((await feed(ck.comum)).map(p => p.guardiaoCard.id), [id], `${kind}: aprovado aparece`);
    assert.ok(publicPost(JSON.parse(await s.file()), meu.id), `${kind}: e abre na página pública`);
    assert.equal((await st('rejeitado')).status, 200);
    assert.deepEqual(await feed(ck.comum), [], `${kind}: rejeitado sai`);
  }
});

test('UTAC058 achado 1: mapa não mostra registros pendentes de outras contas', async () => {
  const m = mundo();
  const tipos = [['pontos', 'ponto', 'ponto'], ['trilhas', 'trilha', 'trilha'], ['vegetacao', 'veg', 'vegetacao']];
  const ids = (quem, lista, ver = guardiaoView) => ver(m.state, m.por(quem), m.env)[lista].map(x => x.id);
  for (const [lista, criar, kind] of tipos) {
    const id = m[criar](-29.5, -49.5);
    const total = quem => guardiaoView(m.state, m.por(quem), m.env).stats[lista + 'Total'];
    for (const quem of ['comum', 'lidB']) {
      assert.deepEqual(ids(quem, lista), [], `${lista}: ${quem} não vê o pendente`);
      assert.equal(total(quem), 0, `${lista}: nem na contagem`);
    }
    assert.deepEqual(ids('autora', lista), [id], `${lista}: a autora vê o seu`);
    for (const quem of ['lidA', 'adm']) assert.deepEqual(ids(quem, lista, guardiaoAdminView), [id], `${lista}: a fila de ${quem} continua a recebê-lo`);
    m.adm('lidA', { action: 'guardiao_admin_campo_status', kind, id, status: 'aprovado' });
    assert.deepEqual(ids('comum', lista), [id], `${lista}: aprovado aparece a todos`);
    m.adm('lidA', { action: 'guardiao_admin_campo_status', kind, id, status: 'rejeitado' });
    for (const quem of ['comum', 'lidB']) assert.deepEqual(ids(quem, lista), [], `${lista}: rejeitado sai`);
    delete m.state.guardiao[lista][0].status;
    assert.deepEqual(ids('comum', lista), [id], `${lista}: registro antigo, sem estado, continua público`);
  }

  // Os anexos e os comentários seguem o registro.
  const n = mundo(), foto = { ponto: uuid(1), trilha: uuid(2), veg: uuid(3) }, som = { ponto: uuid(4), veg: uuid(5) };
  for (const k of ['ponto', 'trilha', 'veg']) n[k](-29.5, -49.5, { ids: [foto[k]], ...(som[k] ? { audioId: som[k] } : {}) });
  const arquivos = [...Object.values(foto), ...Object.values(som)], abre = quem => arquivos.filter(id => guardiaoMedia(n.state, n.por(quem), id)).length;
  assert.deepEqual(['comum', 'lidB', 'autora', 'lidA', 'adm'].map(abre), [0, 0, 5, 5, 5]);
  const v = n.state.guardiao.vegetacao[0], comentarios = quem => guardiaoVegetacaoComentarios(n.state, n.por(quem), { vegetacaoId: v.id });
  assert.throws(() => comentarios('comum'), e => e.status === 404);
  assert.equal(comentarios('autora').total, 0);
  for (const x of [n.state.guardiao.pontos[0], n.state.guardiao.trilhas[0], v]) x.status = 'aprovado';
  assert.equal(abre('comum'), 5);
  assert.equal(comentarios('comum').total, 0);

  // Segunda trava, no mapa: mesmo que um pendente alheio chegue ao navegador, não é desenhado.
  const src = (await readFile(raiz('preview/guardiao-map.js'), 'utf8')).replace(/\r\n/g, '\n');
  const regra = /\nconst campoVisivel = [^\n]+\n/.exec(src)?.[0], corpo = /\n {4}setData\(next\) \{[\s\S]*?\n {4}\},/.exec(src)[0];
  assert.ok(regra, 'regra do mapa');
  const desenhar = new Function('next', `let data = {}; const fillJump = () => {}, drawData = () => {}, updateDynamicSizes = () => {}; ${regra}; ({ ${corpo} }).setData(next); return data;`);
  const itens = [{ id: 'alheio', status: 'pendente', canDelete: false }, { id: 'meu', status: 'pendente', canDelete: true }, { id: 'ok', status: 'aprovado', canDelete: false }];
  const d = desenhar({ pontos: itens, trilhas: itens, vegetacao: itens, terras: [{ id: 't', status: 'pendente' }] });
  for (const [lista] of tipos) assert.deepEqual(d[lista].map(x => x.id), ['meu', 'ok'], lista);
  assert.equal(d.terras.length, 1, 'territórios têm regra própria no servidor');
});

test('UTAC058 D-057-4: eliminação e exportação cobrem o Guardião e os jogos', () => {
  const m = mundo(), { state } = m;
  m.trilha(-29.5, -49.5, { ids: [uuid(1)] }); m.ponto(-29.5, -49.5, { ids: [uuid(2)], audioId: uuid(3) }); m.veg(-29.5, -49.5, { ids: [], audioId: uuid(4) });
  const tr = m.trilha(-29.5, -49.5, null, 'comum'), pt = m.ponto(-29.5, -49.5, null, 'comum');
  for (const quem of ['autora', 'comum']) {
    m.faz(quem, { action: 'guardiao_trilha_comment', trilhaId: tr, texto: `comentário na trilha de ${quem}` });
    m.faz(quem, { action: 'guardiao_ponto_comment', pontoId: pt, texto: `comentário no ponto de ${quem}` });
  }
  state.turiawaraRecords = { autora: { id: 'autora', name: 'Zilda Autora', score: 9 }, comum: { id: 'comum', name: 'Caio Comum', score: 5 } };
  state.posts.push({ id: 'placar', authorId: 'bot', author: 'Tupan', text: 'Partida', comments: [], reactions: {}, tupanScoreboard: { left: { userId: 'autora', name: 'Zilda Autora', avatar: '/a.png', isWinner: true }, right: { userId: 'comum', name: 'Caio Comum', avatar: '' } } });
  state.tupanNotifications = [{ id: 'n1', postId: 'placar', text: 'Zilda Autora venceu', preview: 'Zilda Autora vs Caio Comum' }];
  state.guardiao.audit.push({ id: 'a1', at: 1, actorId: 'autora', actorName: 'Zilda Autora', action: 'Cofre de curadoria desbloqueado', target: 'x' });
  Object.assign(m.tB, { responsavelId: 'autora', responsavelNome: 'Zilda Autora', aprovadoPorId: 'autora', aprovadoPorNome: 'Zilda Autora' });
  m.tB.historico.push({ at: 1, byId: 'autora', byName: 'Zilda Autora', acao: 'atualizada', resumo: 'x' });
  Object.assign(state.guardiao.gestores[0], { cadastradoPorId: 'autora', cadastradoPorNome: 'Zilda Autora' });

  const exp = exportAccountData(state, m.por('autora'));
  assert.deepEqual(exp.guardiao.comentarios.map(c => c.texto).sort(), ['comentário na trilha de autora', 'comentário no ponto de autora'].sort());
  assert.equal(exp.jogos.turiwara.score, 9);
  for (const n of [1, 2, 3, 4]) assert.ok(exp.arquivosDeMidia.includes(uuid(n)), `exporta o arquivo ${n}`);

  const { mediaIds } = purgeAccount(state, 'autora');
  for (const n of [1, 2, 3, 4]) assert.ok(mediaIds.includes(uuid(n)), `arquivo ${n} sai do disco`);
  const resto = JSON.stringify(state);
  for (const agulha of ['Zilda', '"autora"', 'id:autora', 'de autora']) assert.ok(!resto.includes(agulha), `sobra ${agulha}: ${resto.slice(Math.max(0, resto.indexOf(agulha) - 160), resto.indexOf(agulha) + 40)}`);
  assert.ok(resto.includes('comentário na trilha de comum') && resto.includes('comentário no ponto de comum'), 'o que é dos outros fica');
  assert.equal(state.turiawaraRecords.comum.score, 5);
});

test('UTAC058 D-058-1: só território aprovado encaminha ocorrências', () => {
  const m = mundo();
  const legitima = m.denuncia(-29.5, -49.5);
  assert.deepEqual(m.fila('lidA'), [legitima], 'pendente em território aprovado continua a chegar à liderança, que a analisa');
  const nova = m.terra('lidA', 'Área nova', m.A, area(-10, -40));
  assert.equal(nova.aprovacao_status, 'pendente');
  const antes = m.denuncia(-9.5, -39.5);
  assert.deepEqual(m.fila('lidA'), [legitima]);
  assert.ok(!(m.state.guardiaoNotices || []).some(n => n.userId === 'lidA' && /Área nova/.test(n.body)));
  assert.ok(m.fila('adm').includes(antes), 'a administração recebe');
  // Área pendente por cima do território de outro povo não desvia o que é dele.
  m.terra('lidA', 'Sobreposta', m.A, area(-20, -45));
  const doB = m.denuncia(-19.5, -44.5);
  assert.deepEqual(m.fila('lidB'), [doB]);
  m.adm('adm', { action: 'guardiao_admin_terra_aprovar', id: nova.id, status: 'aprovada' });
  const depois = m.denuncia(-9.5, -39.5);
  assert.ok(m.fila('lidA').includes(depois), 'aprovado passa a encaminhar');
});

test('UTAC058 D-058-2: liderança só exclui registros do próprio território', () => {
  const m = mundo();
  m.terra('lidA', 'Sobreposta', m.A, area(-20, -45)); // pendente: não dá alcance sobre o povo B
  for (const [criar, acao, lista, comentar, apagar, campo] of [
    ['ponto', 'guardiao_ponto_delete', 'pontos', 'guardiao_ponto_comment', 'guardiao_ponto_comment_delete', 'pontoId'],
    ['trilha', 'guardiao_trilha_delete', 'trilhas', 'guardiao_trilha_comment', 'guardiao_trilha_comment_delete', 'trilhaId'],
    ['veg', 'guardiao_vegetacao_delete', 'vegetacao', 'guardiao_vegetacao_comment', 'guardiao_vegetacao_comment_delete', 'vegetacaoId']]) {
    const noB = m[criar](-19.5, -44.5), noA = m[criar](-29.5, -49.5);
    m.faz('comum', { action: comentar, [campo]: noB, texto: 'comentário' });
    const item = () => m.state.guardiao[lista].find(x => x.id === noB);
    assert.throws(() => m.faz('lidA', { action: apagar, [campo]: noB, commentId: item().comentarios[0].id }), proibido, `${acao}: comentário`);
    assert.throws(() => m.faz('lidA', { action: acao, id: noB }), proibido, acao);
    m.adm('adm', { action: 'guardiao_admin_campo_status', kind: criar === 'veg' ? 'vegetacao' : criar, id: noB, status: 'aprovado' }); // aprovado: visível a todos, mas não moderável por outro povo
    const vista = guardiaoView(m.state, m.por('lidA'), m.env)[lista];
    assert.equal(vista.find(x => x.id === noB).canDelete, false);
    assert.equal(vista.find(x => x.id === noA).canDelete, true);
    assert.ok(m.faz('lidA', { action: acao, id: noA }).deleted, 'no próprio território continua a poder');
    assert.ok(m.faz('adm', { action: acao, id: noB }).deleted, 'a administração também');
  }
});

test('UTAC058 D-058-3: remover território exige a permissão de demarcar', () => {
  const m = mundo(), apagar = () => m.adm('lidA', { action: 'guardiao_admin_terra_delete', id: m.tA.id });
  m.gestor('lidA', m.A, { permissoes: { demarcacaoPropria: false } });
  assert.throws(apagar, proibido);
  m.gestor('lidA', m.A, { permissoes: { demarcacaoPropria: true } });
  assert.throws(() => m.adm('lidA', { action: 'guardiao_admin_terra_delete', id: m.tB.id }), proibido, 'nem com ela a de outro povo');
  assert.ok(apagar().deleted);
});

test('UTAC058 D-058-4: o mapa de territórios serve só os campos públicos', () => {
  const m = mundo(), ver = quem => guardiaoView(m.state, m.por(quem), m.env).terras.find(t => t.id === m.tA.id);
  for (const quem of ['comum', 'lidB']) {
    const t = ver(quem);
    assert.equal(t.nome, 'TI A'); assert.equal(t.coordenadas.length, 4);
    for (const k of ['responsavelId', 'responsavelNome', 'aprovadoPorId', 'aprovadoPorNome', 'historico']) assert.ok(!(k in t), `${quem}: ${k}`);
  }
  assert.equal(ver('lidA').responsavelNome, 'Ana Admin', 'quem gere o território vê o responsável');
  assert.equal(ver('adm').responsavelId, 'adm');
});

test('UTAC058 D-058-5: lista de contas da liderança sem dados de pertencimento', () => {
  const m = mundo();
  const lista = guardiaoAdminView(m.state, m.por('lidA'), m.env).candidateAccounts;
  assert.ok(lista.some(a => a.id === 'autora' && a.name === 'Zilda Autora'), 'a escolha de moderadores continua');
  assert.ok(lista.every(a => !('povo' in a)));
  assert.ok(!JSON.stringify(guardiaoAdminView(m.state, m.por('lidA'), m.env)).includes('Povo Sigiloso'));
});

test('UTAC058 D-055-1: o rodapé do mapa mostra o crédito do OpenStreetMap', async () => {
  const src = await readFile(raiz('preview/guardiao-map.js'), 'utf8');
  const credito = /const (\w+) = el\('span', 'Mapa © OpenStreetMap \(ODbL\)'/.exec(src);
  assert.ok(credito, 'texto do crédito');
  assert.ok(new RegExp(`footBar\\.append\\([^)]*\\b${credito[1]}\\b`).test(src), 'e está no rodapé');
});

test('UTAC058 D-057-5: a página do Guardião respeita o cofre de curadoria', async t => {
  const { s, ck } = await servidor(t);
  const id = (await s.api({ action: 'guardiao_denuncia_create', tipo: 'garimpo', descricao: 'Relato sintetico para teste.', data_ocorrencia: '2026-12-20', latitude: -3, longitude: -60, anonimo: true }, { cookie: ck.autora })).data.denuncia.id;
  const ver = async cookie => (await s.get('/api/community?view=guardiao', { cookie })).data;
  const detalhe = async cookie => (await s.get('/api/community?view=guardiao_denuncia&id=' + id, { cookie })).status;
  const trancada = await ver(ck.adm);
  assert.deepEqual(trancada.allDenuncias, []);
  assert.equal(trancada.vaultUnlocked, false);
  assert.equal(trancada.allDenunciasStatusCounts.pendente, 1, 'a contagem continua');
  assert.equal(await detalhe(ck.adm), 403);
  assert.equal(await detalhe(ck.autora), 200, 'quem relatou vê o próprio relato');
  const acao = await s.api({ action: 'guardiao_ponto_create', nome: 'Ponto', categoria: 'nascente', latitude: -3, longitude: -60 }, { cookie: ck.adm });
  assert.deepEqual(acao.data.guardiao.allDenuncias, [], 'nem na resposta de uma ação');
  assert.equal((await s.api({ action: 'guardiao_vault_unlock', password: SENHA }, { cookie: ck.adm })).status, 200);
  assert.deepEqual((await ver(ck.adm)).allDenuncias.map(d => d.id), [id]);
  assert.equal(await detalhe(ck.adm), 200);
  assert.ok(!('vaultUnlocked' in await ver(ck.comum)), 'conta comum não tem cofre');
  assert.ok(/guardiao_vault_unlock/.test(await readFile(raiz('preview/guardiao.js'), 'utf8')), 'a página deixa destrancar');
});

test('UTAC058 D-057-6: o Mercado não carrega nem chama pixel de terceiros', async () => {
  const src = (await readFile(raiz('preview/market.js'), 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(!/connect\.facebook\.net|fbevents/.test(src));
  const corpo = /\nfunction trackMarketEvent\([\s\S]*?\n}\n/.exec(src)[0];
  const chamadas = [], pedidos = [];
  const window = { fbq: (...a) => chamadas.push(a), dispatchEvent() {} };
  const rodar = new Function('window', 'CustomEvent', 'hubData', 'api', 'ensureMetaPixel', `${corpo}; return trackMarketEvent;`)(window, class {}, { marketplaceTracking: { enabled: true, metaPixelId: '123456789012345' } }, async b => { pedidos.push(b); }, x => x);
  rodar('ProductView', { productId: 'p1', tracking: { enabled: true, metaPixelId: '123456789012345' } });
  assert.deepEqual(chamadas, []);
  assert.equal(pedidos.length, 1, 'a contagem própria da loja continua');
});

test('UTAC058 D-057-7: jogo noutro domínio abre sem dados da conta', async () => {
  const src = await readFile(raiz('preview/jogos.js'), 'utf8');
  const jogos = /const GAMES=\{[\s\S]*?\n {2}\};/.exec(src)[0], url = /const buildGameUrl=[\s\S]*?\n {2}\};/.exec(src)[0];
  const montar = jogo => new Function('S', 'frame', 'location', 'currentGame', `${jogos}\n${url}\nreturn buildGameUrl;`)({ state: { me: { id: 'uid-sint', name: 'Nome Sint', avatar: '/api/media?id=x' } } }, null, { origin: 'https://etnias.site' }, jogo);
  for (const u of [montar('tupan')(''), montar('tupan')('ABCD')]) {
    assert.ok(u.startsWith('https://tupan.'), u);
    assert.equal(new URL(u).search, '', u);
  }
  assert.ok(montar('tupan')('ABCD').endsWith('/sala/ABCD'), 'o convite para a sala continua');
  assert.ok(/uid=uid-sint/.test(montar('turiawara')('')), 'o jogo da própria casa recebe a conta');
});

test('UTAC058 D-057-8: os jogos têm arquivo de licença', async () => {
  for (const jogo of ['tupan', 'turiawara']) {
    assert.ok((await stat(raiz(`games/${jogo}`))).isDirectory());
    assert.ok((await readFile(raiz(`games/${jogo}/LICENSE.txt`), 'utf8')).trim().length > 100, jogo);
  }
});
