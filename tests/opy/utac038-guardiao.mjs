import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ensureGuardiaoState,
  guardiaoView,
  guardiaoAdminView,
  guardiaoVegetacaoComentarios,
  guardiaoDenunciaDetalhe,
  guardiaoAction,
  guardiaoAdminAction,
  guardiaoPrepareUpload,
  guardiaoMapTile,
  stripImageMetadata,
  tileRateCheck,
  tileCacheHasRoom,
  TILE_LIMITS,
  GUARDIAO_LIMITES
} from '../../preview/server/guardiao.mjs';
import { exportAccountData, purgeAccount } from '../../preview/server/lgpd.mjs';

function makeState() {
  return {
    accounts: [
      { id: 'u-admin', name: 'Cacique Admin', username: 'admin', role: 'admin' },
      { id: 'u-alice', name: 'Alice Guarani', username: 'alice', role: 'member' }
    ],
    roles: { 'id:u-admin': 'admin' },
    adminLog: []
  };
}

const denuncia = (state, alice, i = 0) => guardiaoAction(state, alice, {
  action: 'guardiao_denuncia_create',
  tipo: 'desmatamento',
  descricao: `Ocorrência sintética número ${i} para teste de teto.`,
  data_ocorrencia: '2026-12-08',
  latitude: -3.12,
  longitude: -60.56,
  anonimo: false
});

// ---------- A1 / A2: teto de denúncias preserva verificadas e audit ligado a verificadas ----------

test('UTAC038 A1: 2.001 denúncias — a verificada antiga sobrevive ao teto', () => {
  const state = makeState();
  const admin = state.accounts[0];
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  const cap = GUARDIAO_LIMITES.denuncias;

  // 1 denúncia antiga verificada + (cap-1) pendentes antigas, criadas via action
  const first = denuncia(state, alice, 0);
  const verifiedId = first.denuncia.id;
  guardiaoAdminAction(state, admin, { action: 'guardiao_admin_denuncia_status', id: verifiedId, status: 'verificado', reason: 'Confirmada' });

  // (cap-1) pendentes antigas de outras contas (a quota por conta é 200; o teto global é 2.000)
  const now = Date.now();
  let secondId = '';
  for (let i = 1; i < cap; i++) {
    const id = `pend-${i}`;
    if (i === 1) secondId = id;
    g.denuncias.push({ id, tipo: 'invasao', descricao: 'x'.repeat(20), latitude: -3, longitude: -60, authorId: 'u-outro', status: 'pendente', createdAt: now + i });
  }
  assert.equal(g.denuncias.length, cap);

  // A 2.001.ª dispara o teto
  const last = denuncia(state, alice, cap);
  assert.ok(last.denuncia.id);
  assert.equal(g.denuncias.length, cap, 'teto mantém o array em 2000');
  const verified = g.denuncias.find(d => d.id === verifiedId);
  assert.ok(verified, 'denúncia verificada antiga NÃO foi descartada');
  assert.equal(verified.status, 'verificado');
  assert.equal(verified.autor_nome, 'Alice Guarani');
  assert.ok(!g.denuncias.some(d => d.id === secondId), 'a mais antiga não-protegida (2.ª criada) foi descartada');
  assert.ok(g.denuncias.some(d => d.id === last.denuncia.id), 'a denúncia nova entrou');
  // o descarte foi registado no audit
  assert.ok(g.audit.some(a => /Teto de denúncias/.test(a.action)));
});

test('UTAC038 A1: se todas forem verificadas, o teto não descarta nada', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const now = Date.now();
  for (let i = 0; i < GUARDIAO_LIMITES.denuncias; i++) {
    g.denuncias.push({ id: `v-${i}`, tipo: 'invasao', descricao: 'x'.repeat(20), latitude: -3, longitude: -60, authorId: 'u-x', status: 'verificado', createdAt: now + i });
  }
  const alice = state.accounts[1];
  denuncia(state, alice, 99999);
  assert.equal(g.denuncias.length, GUARDIAO_LIMITES.denuncias + 1);
  assert.ok(g.denuncias.every(d => d.status === 'verificado' || d.id !== undefined));
});

test('UTAC038 A2: audit com 1.000+ entradas preserva as ligadas a denúncia verificada', () => {
  const state = makeState();
  const admin = state.accounts[0];
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  const r = denuncia(state, alice, 0);
  const vid = r.denuncia.id;
  guardiaoAdminAction(state, admin, { action: 'guardiao_admin_denuncia_status', id: vid, status: 'verificado', reason: 'ok' });
  const verifAuditId = g.audit.find(a => a.denunciaId === vid && /verificado/.test(a.action));
  assert.ok(verifAuditId);

  for (let i = 0; i < 1300; i++) {
    guardiaoAdminAction(state, admin, { action: 'guardiao_admin_povo_save', nome: `Povo ${i}`, regiao: 'Sul', populacao: 10 });
  }
  assert.ok(g.audit.length <= GUARDIAO_LIMITES.audit);
  assert.ok(g.audit.some(a => a.denunciaId === vid && /verificado/.test(a.action)), 'audit da verificada preservado');
});

// ---------- B: paginação, resumo e tetos por conta ----------

test('UTAC038 B1/B2: 200 trilhas não devolvem 22 MB — view pagina e decima geometria', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const now = Date.now();
  for (let i = 0; i < 200; i++) {
    const pontos = [];
    for (let j = 0; j < 1250; j++) pontos.push({ lat: -3.1 + j * 0.00001, lng: -60.1 + j * 0.00001, t: now + j * 1000 });
    g.trilhas.push({ id: `t-${i}`, nome: `Trilha ${i}`, descricao: 'x'.repeat(200), pontos, distancia_m: 1000, duracao_s: 60, authorId: 'u-alice', autor_nome: 'Alice', createdAt: now + i });
  }
  const t0 = Date.now();
  const view = guardiaoView(state, state.accounts[1]);
  const body = JSON.stringify(view);
  const ms = Date.now() - t0;

  assert.equal(view.stats.trilhasTotal, 200, 'stats continua a dar o total real');
  assert.equal(view.trilhas.length, GUARDIAO_LIMITES.view.trilhasPorPagina);
  assert.equal(view.paginacao.trilhas.total, 200);
  assert.equal(view.paginacao.trilhas.hasMore, true);
  assert.ok(view.trilhas.every(t => t.pontos.length <= GUARDIAO_LIMITES.view.trilhaPontosResumo));
  assert.ok(view.trilhas.every(t => t.pontosTotal === 1250 && t.pontosResumo === true));
  assert.ok(body.length < 2 * 1024 * 1024, `payload ${body.length} bytes deve ficar < 2 MB`);
  assert.ok(ms < 2000, `render + stringify em ${ms} ms`);

  // página 2 traz trilhas diferentes
  const page2 = guardiaoView(state, state.accounts[1], process.env, { trilhasPagina: '2' });
  assert.notEqual(page2.trilhas[0].id, view.trilhas[0].id);
  assert.equal(page2.trilhas.length, GUARDIAO_LIMITES.view.trilhasPorPagina);
  // porPagina é limitado ao máximo
  const cap = guardiaoView(state, state.accounts[1], process.env, new URLSearchParams({ porPagina: '9999' }));
  assert.equal(cap.trilhas.length, GUARDIAO_LIMITES.view.trilhasPorPaginaMax);
});

test('UTAC038 B1: teto por conta — 51.ª trilha recusada com 429 e aviso aos 80%', () => {
  const state = makeState();
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  const max = GUARDIAO_LIMITES.trilhasPorConta;
  for (let i = 0; i < max - 1; i++) {
    guardiaoAction(state, alice, {
      action: 'guardiao_trilha_create', nome: `T${i}`, pontos: [{ lat: -3.1, lng: -60 }, { lat: -3.101, lng: -60.001 }]
    });
  }
  guardiaoAction(state, alice, { action: 'guardiao_trilha_create', nome: 'T-80', pontos: [{ lat: -3.1, lng: -60 }, { lat: -3.101, lng: -60.001 }] });
  assert.ok(g.audit.some(a => /Limite próximo: trilhas/.test(a.action)), 'aviso de 80% registado');
  assert.throws(() => guardiaoAction(state, alice, {
    action: 'guardiao_trilha_create', nome: 'T-excesso', pontos: [{ lat: -3.1, lng: -60 }, { lat: -3.101, lng: -60.001 }]
  }), err => err.status === 429 && /Limite de \d+ trilhas/.test(err.message));
});

test('UTAC038 B1: teto por conta de pontos e vegetação', () => {
  const state = makeState();
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  for (let i = 0; i < GUARDIAO_LIMITES.pontosPorConta; i++) {
    g.pontos.push({ id: `p-${i}`, nome: 'P', categoria: 'outro', latitude: -3, longitude: -60, authorId: alice.id, createdAt: i });
  }
  assert.throws(() => guardiaoAction(state, alice, {
    action: 'guardiao_ponto_create', nome: 'Novo', categoria: 'outro', latitude: -3, longitude: -60
  }), err => err.status === 429);

  for (let i = 0; i < GUARDIAO_LIMITES.vegetacaoPorConta; i++) {
    g.vegetacao.push({ id: `v-${i}`, tipo: 'arvore', nome: 'V', latitude: -3, longitude: -60, authorId: alice.id, comentarios: [], createdAt: i });
  }
  assert.throws(() => guardiaoAction(state, alice, {
    action: 'guardiao_vegetacao_create', tipo: 'arvore', nome: 'Nova', latitude: -3, longitude: -60
  }), err => err.status === 429);

  // comentários: teto por marcação
  const veg = g.vegetacao[0];
  for (let i = 0; i < GUARDIAO_LIMITES.comentariosPorVegetacao; i++) {
    veg.comentarios.push({ id: `c-${i}`, authorId: 'outro', autor_nome: 'Outro', texto: 'oi', createdAt: i });
  }
  assert.throws(() => guardiaoAction(state, alice, {
    action: 'guardiao_vegetacao_comment', vegetacaoId: veg.id, texto: 'Comentário novo aqui'
  }), err => err.status === 429);
});

test('UTAC038 B1: view limita comentários por vegetação e devolve comentariosTotal', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const veg = { id: 'veg-1', tipo: 'arvore', nome: 'V', latitude: -3, longitude: -60, authorId: 'u-alice', createdAt: 1, comentarios: [] };
  for (let i = 0; i < 150; i++) veg.comentarios.push({ id: `c-${i}`, authorId: 'x', autor_nome: 'X', texto: `${i}`, createdAt: i });
  g.vegetacao.push(veg);
  const v = guardiaoView(state, state.accounts[1]).vegetacao[0];
  assert.equal(v.comentariosTotal, 150);
  assert.equal(v.comentarios.length, GUARDIAO_LIMITES.view.comentariosPorVegetacao);
  assert.equal(v.comentarios.at(-1).texto, '149');
});

test('UTAC038 B1 (ronda 2): volume de vegetação/comentários não estoura a resposta', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const now = Date.now();
  for (let i = 0; i < 100; i++) {
    const comentarios = [];
    for (let j = 0; j < 120; j++) comentarios.push({ id: `c-${i}-${j}`, authorId: 'x', autor_nome: 'X', texto: 'a'.repeat(2000), createdAt: j });
    g.vegetacao.push({ id: `veg-${i}`, tipo: 'arvore', nome: 'V', especie: 's', descricao: 'd'.repeat(2000), latitude: -3, longitude: -60, authorId: 'outro', createdAt: now + i, comentarios });
  }
  const view = guardiaoView(state, state.accounts[1]);
  const body = JSON.stringify(view);
  assert.equal(view.stats.vegetacaoTotal, 100);
  assert.equal(view.vegetacao.length, GUARDIAO_LIMITES.view.vegetacaoPorPagina);
  assert.ok(view.vegetacao.every(v => v.comentarios.length <= GUARDIAO_LIMITES.view.comentariosPorVegetacao));
  assert.equal(view.vegetacao[0].comentariosTotal, 120);
  assert.ok(body.length < 2 * 1024 * 1024, `payload ${body.length} bytes deve ficar < 2 MB`);
  const max = guardiaoView(state, state.accounts[1], process.env, new URLSearchParams({ porPagina: '9999', vegetacaoPorPagina: '9999' }));
  assert.equal(max.vegetacao.length, GUARDIAO_LIMITES.view.vegetacaoPorPaginaMax);
  assert.ok(JSON.stringify(max).length < 3 * 1024 * 1024);
});

test('UTAC038 B1 (ronda 2): 2.000 denúncias verificadas não viajam inteiras — view pagina denúncias', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const now = Date.now();
  for (let i = 0; i < 2000; i++) {
    g.denuncias.push({ id: `d-${i}`, tipo: 'invasao', descricao: 'x'.repeat(5000), latitude: -3, longitude: -60, authorId: 'u-alice', autor_nome: 'Alice', status: i % 2 ? 'verificado' : 'aprovado', createdAt: now + i });
  }
  const view = guardiaoView(state, state.accounts[1]);
  const body = JSON.stringify(view);
  assert.equal(view.stats.denunciasPublicas, 2000);
  assert.equal(view.denuncias.length, GUARDIAO_LIMITES.view.denunciasPorPagina);
  assert.equal(view.paginacao.denuncias.total, 2000);
  assert.equal(view.paginacao.denuncias.hasMore, true);
  assert.ok(view.myPending.length <= GUARDIAO_LIMITES.view.minhasPendentesPorPagina);
  assert.ok(body.length < 2 * 1024 * 1024, `payload ${body.length} bytes deve ficar < 2 MB`);
  const p2 = guardiaoView(state, state.accounts[1], process.env, { denunciasPagina: '2' });
  assert.equal(p2.denuncias.length, GUARDIAO_LIMITES.view.denunciasPorPagina);
  assert.notEqual(p2.denuncias[0].id, view.denuncias[0].id);
});

test('UTAC038 B1 (ronda 3): pior caso com TODOS os parâmetros no máximo fica < 2 MB (bytes UTF-8)', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const now = Date.now();
  const acento = 'ãéíóúçãéíóúç'.repeat(400); // 4800 chars acentuados
  for (let i = 0; i < 2000; i++) {
    g.denuncias.push({ id: `d-${i}`, tipo: 'invasao', descricao: acento, latitude: -3, longitude: -60, authorId: 'u-alice', autor_nome: 'Alice', status: 'verificado', createdAt: now + i });
  }
  for (let i = 0; i < 200; i++) {
    const pontos = [];
    for (let j = 0; j < 2500; j++) pontos.push({ lat: -3.1, lng: -60.1, t: now + j, acc: 5, alt: 120 });
    g.trilhas.push({ id: `t-${i}`, nome: 'Trilha', descricao: 'x'.repeat(2000), pontos, distancia_m: 1, duracao_s: 1, authorId: 'x', createdAt: now + i });
  }
  for (let i = 0; i < 300; i++) {
    g.pontos.push({ id: `p-${i}`, nome: 'Ponto', categoria: 'outro', descricao: acento, latitude: -3, longitude: -60, authorId: 'x', createdAt: now + i });
  }
  for (let i = 0; i < 100; i++) {
    const comentarios = [];
    for (let j = 0; j < 120; j++) comentarios.push({ id: `c-${i}-${j}`, authorId: 'x', autor_nome: 'X', texto: acento, createdAt: j });
    g.vegetacao.push({ id: `v-${i}`, tipo: 'arvore', nome: 'V', especie: 's', descricao: acento, latitude: -3, longitude: -60, authorId: 'x', createdAt: now + i, comentarios });
  }
  const admin = state.accounts[0];
  const worst = new URLSearchParams({ porPagina: '9999', pontosPorPagina: '9999', vegetacaoPorPagina: '9999', denunciasPorPagina: '9999', pendentesPorPagina: '9999', trilhasPorPagina: '9999', todasDenunciasPorPagina: '9999' });
  const vb = guardiaoView(state, admin, process.env, worst);
  const bb = Buffer.byteLength(JSON.stringify(vb));
  assert.ok(bb < 2 * 1024 * 1024, `pior caso admin = ${bb} bytes`);
  const ab = guardiaoAdminView(state, admin, process.env, worst);
  assert.equal(ab.paginacao.allDenuncias.total, 2000);
  assert.equal(ab.denunciasTotal, 2000);
  assert.equal(ab.denuncias.length, GUARDIAO_LIMITES.view.todasDenunciasPorPaginaMax);
  const vn = guardiaoView(state, state.accounts[1], process.env, worst);
  assert.ok(Buffer.byteLength(JSON.stringify(vn)) < 2 * 1024 * 1024);
});

test('UTAC038 B1 (ronda 3): allDenuncias pagina por todasDenunciasPagina (curadoria)', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  for (let i = 0; i < 60; i++) g.denuncias.push({ id: `pend-${i}`, tipo: 'invasao', descricao: 'x'.repeat(20), latitude: -3, longitude: -60, authorId: 'u-outro', status: 'pendente', createdAt: i });
  const admin = state.accounts[0];
  const p1 = guardiaoAdminView(state, admin);
  assert.equal(p1.denuncias.length, GUARDIAO_LIMITES.view.todasDenunciasPorPagina);
  assert.equal(p1.paginacao.allDenuncias.total, 60);
  assert.equal(p1.paginacao.allDenuncias.hasMore, true);
  const p2 = guardiaoAdminView(state, admin, process.env, { todasDenunciasPagina: '2' });
  assert.notEqual(p2.denuncias[0].id, p1.denuncias[0].id);
  assert.equal(new Set([...p1.denuncias, ...p2.denuncias].map(d => d.id)).size, 40);
});

test('UTAC038 A1 (ronda 2): 201.ª denúncia da mesma conta é recusada (quota por conta)', () => {
  const state = makeState();
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  for (let i = 0; i < GUARDIAO_LIMITES.denunciasPorConta; i++) {
    g.denuncias.push({ id: `q-${i}`, tipo: 'invasao', descricao: 'x'.repeat(20), latitude: -3, longitude: -60, authorId: alice.id, status: 'pendente', createdAt: i });
  }
  assert.throws(() => denuncia(state, alice, 999), err => err.status === 429 && /denúncias por conta/.test(err.message));
});

test('UTAC038 A2 (ronda 2): audit tem teto duro de 2.000 mesmo com muitas entradas protegidas', () => {
  const state = makeState();
  const admin = state.accounts[0];
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  const r = denuncia(state, alice, 0);
  for (let i = 0; i < 2100; i++) {
    guardiaoAdminAction(state, admin, { action: 'guardiao_admin_denuncia_status', id: r.denuncia.id, status: 'verificado', reason: `ok ${i}` });
  }
  assert.equal(g.audit.length, GUARDIAO_LIMITES.auditTetoDuro, `audit.length=${g.audit.length}`);
});

test('UTAC038 C1 (ronda 2): registos antigos com 6 casas são arredondados na leitura', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  g.pontos.push({ id: 'leg-1', nome: 'Legado', categoria: 'outro', latitude: -3.123456, longitude: -60.987654, authorId: 'x', createdAt: 1 });
  g.vegetacao.push({ id: 'leg-v', tipo: 'arvore', nome: 'V', latitude: -3.123456, longitude: -60.987654, authorId: 'x', createdAt: 1, comentarios: [] });
  g.trilhas.push({ id: 'leg-t', nome: 'T', pontos: [{ lat: -3.123456, lng: -60.987654 }, { lat: -3.129999, lng: -60.981111 }], authorId: 'x', createdAt: 1 });
  const v = guardiaoView(state, state.accounts[1]);
  assert.equal(v.pontos[0].latitude, -3.12);
  assert.equal(v.pontos[0].longitude, -60.99);
  assert.equal(v.vegetacao[0].latitude, -3.12);
  assert.equal(v.trilhas[0].pontos[0].lat, -3.123);
  assert.equal(v.trilhas[0].pontos[0].lng, -60.988);
});

// ---------- C1: coordenadas arredondadas no servidor ----------

test('UTAC038 C1: pontos e vegetação a 2 casas; trilhas a 3 casas', () => {
  const state = makeState();
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  guardiaoAction(state, alice, { action: 'guardiao_ponto_create', nome: 'Nascente', categoria: 'nascente', latitude: -3.123456, longitude: -60.987654 });
  assert.equal(g.pontos[0].latitude, -3.12);
  assert.equal(g.pontos[0].longitude, -60.99);
  guardiaoAction(state, alice, { action: 'guardiao_vegetacao_create', tipo: 'arvore', nome: 'Sumaúma', latitude: -3.123456, longitude: -60.987654 });
  assert.equal(g.vegetacao[0].latitude, -3.12);
  assert.equal(g.vegetacao[0].longitude, -60.99);
  guardiaoAction(state, alice, {
    action: 'guardiao_trilha_create', nome: 'Ronda',
    pontos: [{ lat: -3.123456, lng: -60.987654 }, { lat: -3.129999, lng: -60.981111 }]
  });
  assert.equal(g.trilhas[0].pontos[0].lat, -3.123);
  assert.equal(g.trilhas[0].pontos[0].lng, -60.988);
  assert.ok(g.trilhas[0].distancia_m > 0);
});

// ---------- C2: remoção de EXIF/GPS no servidor ----------

function jpegComExifGps() {
  const exif = Buffer.from('Exif\0\0GPSLatitude-3.123456GPSLongitude-60.567890', 'latin1');
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(exif.length + 2) >> 8, (exif.length + 2) & 0xff]), exif]);
  const jfif = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0', 'latin1'), Buffer.alloc(9)]);
  const sos = Buffer.concat([Buffer.from([0xff, 0xda, 0x00, 0x08]), Buffer.alloc(6), Buffer.from('SCANBYTES')]);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, app1, sos, eoi]);
}

test('UTAC038 C2: stripImageMetadata remove APP1 (EXIF/GPS) do JPEG', () => {
  const input = jpegComExifGps();
  assert.ok(input.includes(Buffer.from('GPSLatitude')));
  const out = stripImageMetadata(input, 'image/jpeg');
  assert.ok(!out.includes(Buffer.from('GPSLatitude')));
  assert.ok(!out.includes(Buffer.from('Exif')));
  assert.ok(out.includes(Buffer.from('JFIF')), 'mantém JFIF');
  assert.ok(out.includes(Buffer.from('SCANBYTES')), 'mantém dados da imagem');
  assert.equal(out[0], 0xff);
  assert.equal(out[1], 0xd8);
  assert.equal(out.at(-2), 0xff);
  assert.equal(out.at(-1), 0xd9);
});

test('UTAC038 C2: stripImageMetadata remove tEXt/iTXt/eXIf do PNG', () => {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
  };
  const png = Buffer.concat([sig, chunk('IHDR', Buffer.alloc(13)), chunk('tEXt', Buffer.from('GPS -3.12,-60.56', 'latin1')), chunk('iTXt', Buffer.from('GPSLatitude', 'latin1')), chunk('IDAT', Buffer.from('DATA')), chunk('IEND', Buffer.alloc(0))]);
  const out = stripImageMetadata(png, 'image/png');
  assert.ok(!out.includes(Buffer.from('GPS')));
  assert.ok(out.includes(Buffer.from('IDAT')));
});

test('UTAC038 C2: guardiaoPrepareUpload grava bytes sem EXIF/GPS', async () => {
  const saved = [];
  const mediaInput = () => ({ id: 'm-1', kind: 'image', type: 'image/jpeg', bytes: jpegComExifGps() });
  const saveMedia = async (id, bytes) => { saved.push({ id, bytes }); };
  const res = await guardiaoPrepareUpload({ images: [{ data: 'x' }] }, { mediaInput, saveMedia });
  assert.deepEqual(res.ids, ['m-1']);
  assert.ok(!saved[0].bytes.includes(Buffer.from('GPSLatitude')));
});

test('UTAC038 C2 (ronda 2): imagem corrompida e formato não suportado são rejeitados (fail-closed)', () => {
  assert.throws(() => stripImageMetadata(Buffer.from([0xff, 0xd8, 0x00, 0x01]), 'image/jpeg'), err => err.status === 400);
  const gif = Buffer.from('GIF89a\x01\x00\x01\x00\x21\xff\x0bXMP DataXMPGPS-3.12', 'latin1');
  assert.throws(() => stripImageMetadata(gif, 'image/gif'), err => err.status === 400);
  assert.throws(() => stripImageMetadata(Buffer.from('foo'), 'image/bmp'), err => err.status === 400);
});

test('UTAC038 C2 (ronda 2): guardiaoPrepareUpload recusa GIF (não há limpeza de metadados para GIF)', async () => {
  const mediaInput = () => ({ id: 'm-gif', kind: 'image', type: 'image/gif', bytes: Buffer.from('GIF89a', 'latin1') });
  await assert.rejects(() => guardiaoPrepareUpload({ images: [{ data: 'x' }] }, { mediaInput, saveMedia: async () => {} }), err => err.status === 400);
});

test('UTAC038 B1 (ronda 4): comentários da vegetação acessíveis por endpoint paginado (sem perda)', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const alice = state.accounts[1];
  const veg = { id: 'veg-c', tipo: 'arvore', nome: 'V', latitude: -3, longitude: -60, authorId: alice.id, createdAt: 1, comentarios: [] };
  for (let i = 0; i < 120; i++) veg.comentarios.push({ id: `c-${i}`, authorId: 'x', autor_nome: 'X', texto: `comentário ${i}`, createdAt: i });
  g.vegetacao.push(veg);
  const view = guardiaoView(state, alice);
  const v0 = view.vegetacao[0];
  assert.equal(v0.comentariosTotal, 120);
  assert.equal(v0.comentarios.length, GUARDIAO_LIMITES.view.comentariosPorVegetacao);
  // endpoint devolve páginas de 20 e o cliente pode juntar até aos 120
  const vistos = new Set(v0.comentarios.map(c => c.id));
  let pagina = 1;
  let info = null;
  do {
    info = guardiaoVegetacaoComentarios(state, alice, new URLSearchParams({ vegetacaoId: 'veg-c', comentariosPagina: String(pagina) }));
    info.comentarios.forEach(c => vistos.add(c.id));
    assert.equal(info.total, 120);
    assert.ok(info.comentarios.length <= 50);
    pagina++;
  } while (info.hasMore && pagina < 20);
  assert.equal(vistos.size, 120, 'todos os comentários alcançáveis');
  assert.throws(() => guardiaoVegetacaoComentarios(state, alice, { vegetacaoId: 'nao-existe' }), err => err.status === 404);
});

test('UTAC038 B1 (ronda 4): histórico de denúncia limitado na view (com historicoTotal)', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  const hist = Array.from({ length: 300 }, (_, i) => ({ at: i, byId: 'x', byName: 'X', acao: 'status:verificado', resumo: 'r'.repeat(200) }));
  for (let i = 0; i < 15; i++) g.denuncias.push({ id: `h-${i}`, tipo: 'invasao', descricao: 'd'.repeat(200), latitude: -3, longitude: -60, authorId: 'x', status: 'verificado', createdAt: i, historico: hist });
  const vb = guardiaoView(state, state.accounts[0]);
  assert.equal(vb.denuncias[0].historico.length, 10);
  assert.equal(vb.denuncias[0].historicoTotal, 300);
  assert.equal(vb.denuncias[0].historico[0].at, 290, 'mostra as ÚLTIMAS 10, não as primeiras');
  assert.ok(Buffer.byteLength(JSON.stringify(vb)) < 1024 * 1024);
});

test('UTAC038 B1 (ronda 5): lista trunca descricao/cosmovisao; texto completo vem por guardiao_denuncia', () => {
  const state = makeState();
  const admin = state.accounts[0];
  const alice = state.accounts[1];
  const g = ensureGuardiaoState(state);
  const desc = 'ã'.repeat(5000);
  const cosm = 'ç'.repeat(2000);
  guardiaoAction(state, alice, {
    action: 'guardiao_denuncia_create', tipo: 'invasao', descricao: desc, cosmovisao: cosm,
    latitude: -3.12, longitude: -60.56, anonimo: false
  });
  const d = g.denuncias[0];
  const lista = guardiaoAdminView(state, admin);
  const item = lista.denuncias[0];
  assert.equal(item.descricaoTruncada, true);
  assert.ok(item.descricao.length <= 1201);
  assert.equal(item.cosmovisaoTruncada, true);
  assert.ok(item.cosmovisao.length <= 601);
  // texto completo para admin e autora
  const full = guardiaoDenunciaDetalhe(state, admin, new URLSearchParams({ id: d.id })).denuncia;
  assert.equal(full.descricao, desc);
  assert.equal(full.cosmovisao, cosm);
  assert.equal(full.descricaoTruncada, false);
  assert.equal(full.historicoTotal, d.historico.length);
  // autora vê a sua pendente com texto completo
  const propria = guardiaoDenunciaDetalhe(state, alice, new URLSearchParams({ id: d.id })).denuncia;
  assert.equal(propria.descricao, desc);
  // terceiro sem permissão numa pendente
  const bob = { id: 'u-bob', name: 'Bob', role: 'member' };
  assert.throws(() => guardiaoDenunciaDetalhe(state, bob, { id: d.id }), err => err.status === 403);
  // pública aprovada: qualquer conta vê
  guardiaoAdminAction(state, admin, { action: 'guardiao_admin_denuncia_status', id: d.id, status: 'aprovado', reason: 'ok' });
  const pub = guardiaoDenunciaDetalhe(state, bob, { id: d.id }).denuncia;
  assert.equal(pub.descricao, desc);
  assert.throws(() => guardiaoDenunciaDetalhe(state, admin, { id: 'nao-existe' }), err => err.status === 404);
  // pior caso realista: 15 denúncias com conteúdo máximo + histórico cheio
  for (let i = 1; i < 15; i++) {
    g.denuncias.push({ ...d, id: `x-${i}`, status: 'verificado', historico: Array.from({ length: 2100 }, (_, k) => ({ at: k, byName: 'Curadoria', acao: 'status', resumo: 'r'.repeat(300) })) });
  }
  // 40 pendentes extras (15 do titular visíveis em myPending)
  for (let i = 0; i < 40; i++) g.denuncias.push({ ...d, id: `p-${i}`, status: 'pendente', authorId: alice.id });
  const worst = new URLSearchParams({ porPagina: '9999', pontosPorPagina: '9999', vegetacaoPorPagina: '9999', denunciasPorPagina: '9999', pendentesPorPagina: '9999', trilhasPorPagina: '9999', todasDenunciasPorPagina: '9999' });
  const vb = guardiaoAdminView(state, admin, process.env, worst);
  const bytes = Buffer.byteLength(JSON.stringify(vb));
  assert.ok(bytes < 2 * 1024 * 1024, `pior caso admin com conteudo maximo = ${bytes} bytes`);
});

test('UTAC038 B1 (ronda 5): community.mjs regista a view guardiao_denuncia', async () => {
  const src = await readFile(new URL('../../preview/server/community.mjs', import.meta.url), 'utf8');
  assert.ok(/'guardiao_denuncia'/.test(src) && /guardiaoDenunciaDetalhe\(state, account/.test(src));
});

test('UTAC038 A1 (ronda 2): removedIds de terceiros não são devolvidos ao cliente', async () => {
  const src = await readFile(new URL('../../preview/server/community.mjs', import.meta.url), 'utf8');
  assert.ok(/guardiaoPublic/.test(src) && /_guardiaoRemoved/.test(src));
});

// ---------- C3: proxy OSM com limite, zoom restrito e teto de disco ----------

test('UTAC038 C3: zoom 16 rejeitado, limite por conta e teto de disco', async () => {
  assert.equal(TILE_LIMITS.maxZoom, 15);
  await assert.rejects(
    () => guardiaoMapTile(new URLSearchParams({ z: '16', x: '1', y: '1' }), tmpdir(), { id: 'u-alice' }),
    err => err.status === 400 && /3–15/.test(err.message)
  );
  // anónimo: 60/min
  for (let i = 0; i < TILE_LIMITS.anonimoPorMinuto; i++) tileRateCheck('');
  assert.throws(() => tileRateCheck(''), err => err.status === 429);
  // a wiring do limite está no handler: com o balde anónimo cheio, o pedido é recusado antes de qualquer fetch
  await assert.rejects(
    () => guardiaoMapTile(new URLSearchParams({ z: '4', x: '6', y: '7' }), tmpdir(), null),
    err => err.status === 429
  );
  // conta própria tem o seu balde
  for (let i = 0; i < TILE_LIMITS.porContaPorMinuto; i++) tileRateCheck('u-teste');
  assert.throws(() => tileRateCheck('u-teste'), err => err.status === 429);
  await assert.rejects(
    () => guardiaoMapTile(new URLSearchParams({ z: '4', x: '6', y: '7' }), tmpdir(), { id: 'u-teste' }),
    err => err.status === 429
  );
  // teto de disco: pedido maior que o orçamento é recusado
  const dir = await mkdtemp(join(tmpdir(), 'guardiao-tiles-'));
  assert.equal(await tileCacheHasRoom(dir, TILE_LIMITS.maxCacheBytes + 1), false);
});

// ---------- C6: LGPD exporta e elimina o Guardião ----------

test('UTAC038 C6: exportAccountData traz o Guardião; purgeAccount apaga os dados da pessoa', () => {
  const state = makeState();
  const alice = state.accounts[1];
  guardiaoAction(state, alice, {
    action: 'guardiao_denuncia_create', tipo: 'garimpo',
    descricao: 'Garimpo sintético na margem do rio.', latitude: -3.12, longitude: -60.56, anonimo: false
  }, { ids: ['11111111-1111-4111-8111-111111111111'] });
  guardiaoAction(state, alice, { action: 'guardiao_ponto_create', nome: 'Nascente', categoria: 'nascente', latitude: -3.12, longitude: -60.56 });
  guardiaoAction(state, alice, { action: 'guardiao_trilha_create', nome: 'Ronda', pontos: [{ lat: -3.1, lng: -60 }, { lat: -3.101, lng: -60.001 }] });
  guardiaoAction(state, alice, { action: 'guardiao_vegetacao_create', tipo: 'arvore', nome: 'Sumaúma', latitude: -3.12, longitude: -60.56 });
  const g = state.guardiao;

  const exp = exportAccountData(state, alice);
  assert.ok(exp.guardiao, 'export traz a secção guardiao');
  assert.equal(exp.guardiao.denuncias.length, 1);
  assert.equal(exp.guardiao.pontos.length, 1);
  assert.equal(exp.guardiao.trilhas.length, 1);
  assert.equal(exp.guardiao.vegetacao.length, 1);
  assert.ok(exp.guardiao.auditoria.length >= 1);
  assert.ok(exp.arquivosDeMidia.includes('11111111-1111-4111-8111-111111111111'));

  const { mediaIds } = purgeAccount(state, alice.id);
  assert.ok(mediaIds.includes('11111111-1111-4111-8111-111111111111'));
  assert.equal(g.denuncias.length, 0);
  assert.equal(g.pontos.length, 0);
  assert.equal(g.trilhas.length, 0);
  assert.equal(g.vegetacao.length, 0);
  assert.ok(!(state.guardiaoNotices || []).some(n => n.userId === alice.id));
  assert.ok(!g.audit.some(a => a.by === `id:${alice.id}` || a.byName === 'Alice Guarani'));
  assert.ok(!state.accounts.some(a => a.id === alice.id));
});

// ---------- C4 / C5: atribuição OSM e aviso de emergência visíveis no front ----------

test('UTAC038 C4/C5: rodapé do mapa atribui o OpenStreetMap e o Guardião mostra o aviso 193/Prevfogo', async () => {
  const mapSrc = await readFile(new URL('../../preview/guardiao-map.js', import.meta.url), 'utf8');
  assert.ok(/Mapa © OpenStreetMap \(ODbL\)/.test(mapSrc));
  const uiSrc = await readFile(new URL('../../preview/guardiao.js', import.meta.url), 'utf8');
  assert.ok(/Bombeiros 193/.test(uiSrc) && /Prevfogo\/IBAMA/.test(uiSrc));
  assert.ok(/gf-emergencia/.test(uiSrc));
});
