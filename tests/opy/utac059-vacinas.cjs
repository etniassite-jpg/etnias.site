// UTAC 059 — avisos do Guardião: curadoria antes do aviso. O CI corre-o por utac059-vacinas.mjs (o `unit` só apanha *.mjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { createRequire } = require('node:module');

const SENHA = 'Test-only-2026';
const TITULO = 'Nova ocorrência registrada no Guardião';
const RELATO = 'Sou a Maria do povo Xis e vi o garimpo atras da minha casa.';
const IDENTIFICA = /Maria|povo Xis|garimpo|minha casa|Zilda|Aldeia Sigilosa|-29|-49/i;
const area = (lat, lng) => [[lat, lng], [lat, lng + 1], [lat + 1, lng + 1], [lat + 1, lng]];
const CAMPO = {
  ponto: { action: 'guardiao_ponto_create', categoria: 'nascente', latitude: -29.5, longitude: -49.5 },
  trilha: { action: 'guardiao_trilha_create', pontos: [{ lat: -29.5, lng: -49.5 }, { lat: -29.49, lng: -49.49 }] },
  vegetacao: { action: 'guardiao_vegetacao_create', tipo: 'arvore', latitude: -29.5, longitude: -49.5 }
};
const APAGAR = { ponto: 'guardiao_ponto_delete', trilha: 'guardiao_trilha_delete', vegetacao: 'guardiao_vegetacao_delete' };

// Povos A e B com liderança e território aprovado; autora e comum são contas sem papel.
async function mundo() {
  const g = await import('../../preview/server/guardiao.mjs');
  const conta = (id, name, extra = {}) => ({ id, name, username: `u_${id}`, createdAt: 1, sessions: [], ...extra });
  const state = { accounts: [conta('adm', 'Ana Admin', { role: 'admin' }), conta('adm2', 'Eva Admin', { role: 'admin' }), conta('lidA', 'Lia Lider'), conta('lidB', 'Beto Lider'), conta('autora', 'Zilda Autora'), conta('comum', 'Caio Comum')], posts: [], adminLog: [] };
  const por = id => state.accounts.find(a => a.id === id), env = {};
  const adm = (quem, body) => g.guardiaoAdminAction(state, por(quem), body, env);
  const faz = (quem, body) => g.guardiaoAction(state, por(quem), body, null, env);
  for (const [lid, nome, lat, lng] of [['lidA', 'Povo A', -30, -50], ['lidB', 'Povo B', -20, -45]]) {
    const povoId = adm('adm', { action: 'guardiao_admin_povo_save', nome, regiao: 'Norte' }).povo.id;
    adm('adm', { action: 'guardiao_admin_gestor_save', userQuery: lid, nomeCompleto: por(lid).name, funcao: 'lideranca', povoId, status: 'ativo' });
    adm('adm', { action: 'guardiao_admin_terra_save', nome: `TI ${nome}`, povo_id: povoId, status_demarcacao: 'demarcada', coordenadas: area(lat, lng) });
  }
  const criar = (kind, quem = 'autora') => { const r = faz(quem, { ...CAMPO[kind], nome: 'Registro sintético', shareFeed: true }); return { id: r.pontoId || r.trilhaId || r.vegetacaoId, r }; };
  const curar = (kind, id, status) => adm('adm', { action: 'guardiao_admin_campo_status', kind, id, status });
  const denuncia = (quem = 'autora', extra = {}) => faz(quem, { action: 'guardiao_denuncia_create', tipo: 'garimpo', descricao: RELATO, comunidade: 'Aldeia Sigilosa', data_ocorrencia: '2026-12-20', latitude: -29.5, longitude: -49.5, anonimo: true, ...extra });
  const situar = (id, status) => adm('adm', { action: 'guardiao_admin_denuncia_status', id, status, reason: 'motivo sintético' });
  // Só os avisos gerais: os pessoais («Nova denúncia no território») já existiam e não mudam.
  const sino = quem => g.guardiaoMaracaItems(state, quem, Date.now(), env).filter(n => n.id.startsWith('guardiao-global:') && !/Demarcação/.test(n.title));
  const gravados = id => (state.guardiaoGlobalNotices || []).filter(n => n.itemId === id);
  return { state, faz, adm, criar, curar, denuncia, situar, sino, gravados };
}

// Servidor real com o envio de push trocado por uma gravação em arquivo: mede quem recebe e o que recebe.
async function servidorComPush(t) {
  const { startServer } = await import('./helpers-server.mjs');
  const push = join(__dirname, '../../preview/server/push.mjs'), saida = join(tmpdir(), `utac059-${process.pid}-${Date.now()}.jsonl`);
  const chaves = createRequire(push)('web-push').generateVAPIDKeys();
  const grava = `import{createRequire}from'node:module';import{appendFileSync}from'node:fs';const w=createRequire(${JSON.stringify(push)})('web-push');w.sendNotification=async(s,p)=>{appendFileSync(${JSON.stringify(saida)},JSON.stringify({para:s.endpoint.split('/').pop(),...JSON.parse(p)})+'\\n')};`;
  const env = { OPY_VAPID_PUBLIC_KEY: chaves.publicKey, OPY_VAPID_PRIVATE_KEY: chaves.privateKey, NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(grava)}` };
  let s = await startServer({ env });
  t.after(async () => { await s.stop(); await rm(saida, { force: true }); });
  const ck = {};
  for (const n of ['admsint', 'curasint', 'autorasint', 'comumsint']) {
    ck[n] = (await s.api({ action: 'register', acceptTerms: true, username: n, name: `Nome ${n}`, password: SENHA, googleKey: `${n}@example.com`, phone: '11912345678' })).cookie;
    assert.equal((await s.api({ action: 'push_subscribe', subscription: { endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: 'x', auth: 'y' } } }, { cookie: ck[n] })).status, 200);
  }
  const seed = JSON.parse(await s.file());
  await s.stop();
  const ids = seed.accounts.filter(a => ['admsint', 'curasint'].includes(a.username)).map(a => a.id).join(',');
  s = await startServer({ env: { ...env, OPY_ADMIN_IDS: ids }, seed });
  const enviados = async (n = 0) => {
    for (let i = 0; ; i++) {
      const l = (await readFile(saida, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(x => JSON.parse(x));
      if ((n && l.length >= n) || i >= (n ? 40 : 6)) return l;
      await new Promise(r => setTimeout(r, 50));
    }
  };
  return { s, ck, enviados, limpa: () => rm(saida, { force: true }), pede: (quem, body) => s.api(body, { cookie: ck[quem] }) };
}

test('UTAC059 D-059-1: o aviso de um registro de campo só sai depois da curadoria', async t => {
  for (const kind of Object.keys(CAMPO)) {
    const m = await mundo(), { id, r } = m.criar(kind);
    assert.equal(r.broadcastPush, undefined, `${kind}: criar não manda push`);
    assert.equal(m.gravados(id).length, 0, `${kind}: criar não grava aviso`);
    assert.equal(m.sino('comum').length, 0, `${kind}: ninguém vê aviso antes da curadoria`);
    const a = m.curar(kind, id, 'aprovado');
    assert.ok(a.broadcastPush, `${kind}: aprovar manda push`);
    assert.equal(m.sino('comum').length, 1, `${kind}: aprovar avisa`);
    assert.equal(m.curar(kind, id, 'aprovado').broadcastPush, undefined, `${kind}: aprovar de novo não repete`);
    assert.equal(m.sino('comum').length, 1);
    // Quem já publica aprovado não passa pela curadoria: o aviso sai na criação.
    const direto = m.criar(kind, 'adm');
    assert.ok(direto.r.broadcastPush, `${kind}: registro que nasce aprovado avisa`);
  }
  const p = await servidorComPush(t);
  const criado = await p.pede('autorasint', { ...CAMPO.ponto, nome: 'Registro sintético', shareFeed: true });
  assert.equal(criado.status, 200);
  assert.deepEqual(await p.enviados(), [], 'servidor: nenhum push na criação');
  const id = JSON.parse(await p.s.file()).guardiao.pontos[0].id;
  assert.equal((await p.pede('admsint', { action: 'guardiao_admin_campo_status', kind: 'ponto', id, status: 'aprovado' })).status, 200);
  const l = await p.enviados(3);
  assert.deepEqual(l.map(x => x.para).sort(), ['autorasint', 'comumsint', 'curasint'], 'servidor: push depois da aprovação');
  assert.ok(l.every(x => x.href?.startsWith('/#post-')), 'servidor: o link vai no campo que o service worker lê');
});

test('UTAC059 D-059-2: o aviso de ocorrência aprovada é genérico e só chega à curadoria', async t => {
  const confere = (n, onde) => {
    assert.equal(n.title, TITULO, onde);
    assert.ok(!IDENTIFICA.test(JSON.stringify([n.title, n.body, n.text, n.preview, n.href, n.url])), `${onde}: sem relato, autor, comunidade nem local`);
  };
  for (const [nome, abre] of [
    ['aprovada', m => { const id = m.denuncia().denuncia.id; return { id, r: m.situar(id, 'aprovado') }; }],
    ['verificada', m => { const id = m.denuncia('autora', { anonimo: false }).denuncia.id; return { id, r: m.situar(id, 'verificado') }; }],
    ['publicada pela administração', m => { const r = m.denuncia('adm', { publishNow: true }); return { id: r.denuncia.id, r }; }]
  ]) {
    const m = await mundo(), { id, r } = abre(m);
    confere(r.broadcastPush, `${nome}: push`);
    assert.equal(r.broadcastPush.url, '/guardiao/', nome);
    assert.equal(m.gravados(id).length, 1);
    confere(m.gravados(id)[0], `${nome}: gravado`);
    for (const quem of ['adm2', 'lidA']) { assert.equal(m.sino(quem).length, 1, `${nome}: ${quem} é curadoria`); confere(m.sino(quem)[0], `${nome}: sino`); assert.equal(m.sino(quem)[0].href, '/guardiao/'); }
    for (const quem of ['comum', 'autora', 'lidB']) assert.equal(m.sino(quem).length, 0, `${nome}: ${quem} não é avisado`);
    assert.deepEqual([...r.broadcastPush.to].sort(), ['adm2', 'lidA'], nome);
    // Aviso gravado pela versão anterior, com o relato dentro: a leitura não o serve.
    Object.assign(m.gravados(id)[0], { title: '⚠️ Alerta aprovado: Garimpo', body: `TI Povo A · ${RELATO}`, href: `/guardiao/#denuncia=${id}` });
    confere(m.sino('adm2')[0], `${nome}: aviso antigo`);
    assert.equal(m.sino('comum').length, 0);
  }
  const p = await servidorComPush(t);
  assert.equal((await p.pede('autorasint', { action: 'guardiao_denuncia_create', tipo: 'garimpo', descricao: RELATO, comunidade: 'Aldeia Sigilosa', data_ocorrencia: '2026-12-20', latitude: -29.5, longitude: -49.5, anonimo: true })).status, 200);
  const id = JSON.parse(await p.s.file()).guardiao.denuncias[0].id;
  assert.equal((await p.pede('admsint', { action: 'guardiao_admin_denuncia_status', id, status: 'aprovado' })).status, 200);
  await p.enviados(1);
  const l = await p.enviados();
  assert.deepEqual(l.map(x => x.para), ['curasint'], 'servidor: só a curadoria recebe o push');
  confere(l[0], 'servidor: push');
  assert.equal(l[0].href, '/guardiao/');
});

test('UTAC059 D-059-3: o aviso sai quando o registro deixa de estar aprovado', async () => {
  for (const status of ['rejeitado', 'em_analise', 'apagada']) {
    const m = await mundo(), id = m.denuncia().denuncia.id;
    m.situar(id, 'aprovado');
    assert.equal(m.sino('adm2').length, 1, 'controle: havia aviso');
    const antigo = structuredClone(m.gravados(id));
    if (status === 'apagada') m.adm('adm', { action: 'guardiao_admin_denuncia_delete', id }); else m.situar(id, status);
    assert.equal(m.gravados(id).length, 0, `denúncia ${status}: sai do estado`);
    m.state.guardiaoGlobalNotices.push(...antigo);
    assert.equal(m.sino('adm2').length, 0, `denúncia ${status}: o que ficou gravado não é servido`);
  }
  for (const kind of Object.keys(CAMPO)) for (const fim of ['rejeitado', 'apagado']) {
    const m = await mundo(), { id } = m.criar(kind);
    m.curar(kind, id, 'aprovado');
    assert.equal(m.sino('comum').length, 1, 'controle: havia aviso');
    const antigo = structuredClone(m.gravados(id));
    if (fim === 'apagado') m.faz('autora', { action: APAGAR[kind], id }); else m.curar(kind, id, 'rejeitado');
    assert.equal(m.gravados(id).length, 0, `${kind} ${fim}: sai do estado`);
    m.state.guardiaoGlobalNotices.push(...antigo);
    assert.equal(m.sino('comum').length, 0, `${kind} ${fim}: o que ficou gravado não é servido`);
  }
  // Excluir a conta de quem registrou leva também o aviso da aprovação: ele tem o título e a descrição que a pessoa escreveu.
  const { purgeAccount } = await import('../../preview/server/lgpd.mjs');
  for (const kind of Object.keys(CAMPO)) {
    const m = await mundo(), { id } = m.criar(kind);
    m.curar(kind, id, 'aprovado');
    assert.equal(m.gravados(id).length, 1, 'controle: havia aviso');
    purgeAccount(m.state, 'autora');
    assert.equal(m.gravados(id).length, 0, `${kind}: a exclusão da conta apaga o aviso do estado`);
  }
  // Aviso gravado na criação pela versão anterior: escondido enquanto pendente; aprovar troca-o pelo novo e avisa.
  const m = await mundo(), { id } = m.criar('ponto');
  m.state.guardiaoGlobalNotices = [...(m.state.guardiaoGlobalNotices || []).filter(n => n.itemId !== id), { id: 'antigo', dedupeKey: `campo:ponto:${id}`, kind: 'ponto', itemId: id, title: '📍 Novo ponto no Guardião: x', body: 'Zilda Autora compartilhou', href: '/', excludeUserId: 'autora', authorId: 'autora', createdAt: Date.now() }];
  assert.equal(m.sino('comum').length, 0, 'aviso antigo de registro pendente não é servido');
  assert.ok(m.curar('ponto', id, 'aprovado').broadcastPush, 'aprovar avisa mesmo com um aviso antigo gravado');
  assert.deepEqual(m.gravados(id).map(n => n.id === 'antigo'), [false]);
});
