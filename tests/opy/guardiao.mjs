import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roundSafeCoord,
  ensureGuardiaoState,
  guardiaoView,
  guardiaoAdminView,
  guardiaoAction,
  guardiaoAdminAction,
  guardiaoMedia,
  guardiaoMaracaItems
} from '../../preview/server/guardiao.mjs';

function makeState() {
  return {
    accounts: [
      { id: 'u-admin', name: 'Cacique Admin', username: 'admin', role: 'admin' },
      { id: 'u-alice', name: 'Alice Guarani', username: 'alice', role: 'member' },
      { id: 'u-bob', name: 'Bob Terena', username: 'bob', role: 'member' }
    ],
    roles: { 'id:u-admin': 'admin' },
    adminLog: []
  };
}

test('guardiao: seeds 7 terras e 7 povos na inicialização e arredonda coordenadas (~1 km)', () => {
  const state = makeState();
  const g = ensureGuardiaoState(state);
  assert.equal(g.terras.length, 7);
  assert.equal(g.povos.length, 7);
  assert.equal(roundSafeCoord(-3.123456), -3.12);
  assert.equal(roundSafeCoord(-60.98765), -60.99);
});

test('guardiao: ciclo completo de denúncia, privacidade de mídia, moderação e Maracá', () => {
  const state = makeState();
  const admin = state.accounts[0];
  const alice = state.accounts[1];
  const bob = state.accounts[2];

  // Rejeita descrição muito curta
  assert.throws(() => guardiaoAction(state, alice, {
    action: 'guardiao_denuncia_create',
    tipo: 'invasao',
    descricao: 'curto',
    latitude: -3.1234,
    longitude: -60.5678
  }), /10 caracteres/);

  // Cria denúncia não-anônima com foto
  const created = guardiaoAction(state, alice, {
    action: 'guardiao_denuncia_create',
    tipo: 'desmatamento',
    descricao: 'Abertura ilegal de ramal perto do igarapé principal da aldeia.',
    cosmovisao: 'A floresta guarda a memória dos antigos.',
    comunidade: 'Aldeia Tekoa',
    data_ocorrencia: '2026-12-08',
    latitude: -3.12345,
    longitude: -60.56789,
    anonimo: false
  }, { ids: ['img-den-1'] });

  assert.ok(created.denuncia?.id);
  const denunciaId = created.denuncia.id;
  assert.equal(created.denuncia.status, 'pendente');
  assert.equal(created.denuncia.latitude, -3.12);
  assert.equal(created.denuncia.longitude, -60.57);
  assert.equal(created.denuncia.autor_nome, 'Alice Guarani');

  // Pública: invisível para Bob até aprovação; mídia bloqueada para Bob, liberada para Alice e Admin
  const bobView1 = guardiaoView(state, bob);
  assert.equal(bobView1.denuncias.length, 0);
  assert.equal(guardiaoMedia(state, bob, 'img-den-1'), null);
  assert.ok(guardiaoMedia(state, alice, 'img-den-1'));
  assert.ok(guardiaoMedia(state, admin, 'img-den-1'));

  // Admin recebeu aviso no Maracá
  const adminNotices = guardiaoMaracaItems(state, admin.id);
  assert.ok(adminNotices.length >= 1);

  // Não-admin não pode moderar
  assert.throws(() => guardiaoAdminAction(state, bob, {
    action: 'guardiao_admin_denuncia_status',
    id: denunciaId,
    status: 'aprovado'
  }), /restrito/i);

  // Admin aprova -> vira pública, mídia liberada para Bob, autora notificada no Maracá
  const approved = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_denuncia_status',
    id: denunciaId,
    status: 'verificado',
    reason: 'Confirmado com liderança local'
  });
  assert.equal(approved.denuncia.status, 'verificado');
  assert.equal(guardiaoView(state, bob).denuncias.length, 1);
  assert.ok(guardiaoMedia(state, bob, 'img-den-1'));
  assert.ok(guardiaoMaracaItems(state, alice.id).some(n => n.body.includes('Verificada')));

  // Admin exclui denúncia e registra auditoria
  const del = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_denuncia_delete',
    id: denunciaId,
    reason: 'Teste concluído'
  });
  assert.equal(del.deleted, true);
  assert.deepEqual(del.removedIds, ['img-den-1']);
  const av = guardiaoAdminView(state, admin);
  assert.equal(av.denuncias.length, 0);
  assert.ok(av.audit.length >= 2);
});

test('guardiao: coleta de campo (pontos, trilhas GPS com Haversine) e vegetação com comentários', () => {
  const state = makeState();
  const alice = state.accounts[1];
  const bob = state.accounts[2];

  // Ponto de interesse
  const pt = guardiaoAction(state, alice, {
    action: 'guardiao_ponto_create',
    nome: 'Nascente do Igarapé Azul',
    categoria: 'agua',
    descricao: 'Água limpa usada por três aldeias.',
    latitude: -2.451234,
    longitude: -54.712345,
    precisao_m: 6
  }, { ids: ['img-pt-1'] });
  assert.ok(pt.pontoId);
  assert.equal(guardiaoMedia(state, bob, 'img-pt-1'), null); // UTAC 058: em curadoria só quem registrou e quem modera veem
  const aprovar = (kind, id) => guardiaoAdminAction(state, state.accounts[0], { action: 'guardiao_admin_campo_status', kind, id, status: 'aprovado' });
  aprovar('ponto', pt.pontoId);
  assert.ok(guardiaoMedia(state, bob, 'img-pt-1'));
  assert.throws(() => guardiaoAction(state, bob, { action: 'guardiao_ponto_delete', id: pt.pontoId }), /autor/i);
  const ptDel = guardiaoAction(state, alice, { action: 'guardiao_ponto_delete', id: pt.pontoId });
  assert.equal(ptDel.deleted, true);

  // Trilha GPS (calcula distância Haversine > 0)
  const tr = guardiaoAction(state, alice, {
    action: 'guardiao_trilha_create',
    nome: 'Ronda Norte',
    descricao: 'Monitoramento da divisa norte',
    duracao_s: 900,
    pontos: [
      { lat: -3.1000, lng: -60.0000 },
      { lat: -3.1050, lng: -60.0000 },
      { lat: -3.1050, lng: -60.0050 }
    ]
  });
  assert.ok(tr.trilhaId);
  assert.equal(guardiaoView(state, bob).trilhas.length, 0);
  aprovar('trilha', tr.trilhaId);
  const viewTr = guardiaoView(state, bob).trilhas.find(x => x.id === tr.trilhaId);
  assert.ok(viewTr.distancia_m > 1000 && viewTr.distancia_m < 1300);

  // Vegetação + comentário + exclusão
  const veg = guardiaoAction(state, alice, {
    action: 'guardiao_vegetacao_create',
    tipo: 'arvore',
    nome: 'Sumaúma Ancestral',
    especie: 'Ceiba pentandra',
    descricao: 'Árvore mãe da trilha.',
    latitude: -3.11,
    longitude: -60.01
  }, { ids: ['img-veg-1'] });
  assert.ok(veg.vegetacaoId);

  const cmt = guardiaoAction(state, bob, {
    action: 'guardiao_vegetacao_comment',
    vegetacaoId: veg.vegetacaoId,
    texto: 'Visitamos esta sumaúma na lua cheia!'
  });
  assert.ok(cmt.commentId);
  assert.equal(guardiaoView(state, alice).vegetacao[0].comentarios.length, 1);

  const cmtDel = guardiaoAction(state, bob, {
    action: 'guardiao_vegetacao_comment_delete',
    vegetacaoId: veg.vegetacaoId,
    commentId: cmt.commentId
  });
  assert.equal(cmtDel.deleted, true);
  assert.equal(guardiaoView(state, alice).vegetacao[0].comentarios.length, 0);
});

test('guardiao: gestão administrativa de Terras Indígenas (polígonos) e Povos', () => {
  const state = makeState();
  const admin = state.accounts[0];

  // Exige >= 3 pontos
  assert.throws(() => guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_terra_save',
    nome: 'TI Teste',
    povo: 'Guarani',
    status_demarcacao: 'demarcada',
    coordenadas: [[-23.5, -46.6], [-23.6, -46.7]]
  }), /3 pontos/);

  // Cria terra e depois edita
  const t1 = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_terra_save',
    nome: 'TI Tekoa Porã',
    povo: 'Guarani Mbya',
    status_demarcacao: 'homologada',
    observacoes: 'Área de preservação permanente',
    coordenadas: [[-23.5, -46.6], [-23.6, -46.7], [-23.6, -46.5]]
  });
  assert.equal(t1.terra.nome, 'TI Tekoa Porã');
  assert.equal(t1.terra.status_demarcacao, 'homologada');

  const tDel = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_terra_delete',
    id: t1.terra.id,
    reason: 'Limpeza de teste'
  });
  assert.equal(tDel.deleted, true);

  // Cria e exclui povo
  const p1 = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_povo_save',
    nome: 'Pataxó',
    regiao: 'Sul da Bahia e Minas Gerais',
    populacao: 13500,
    observacoes: 'Guardiões da Mata Atlântica'
  });
  assert.equal(p1.povo.nome, 'Pataxó');
  const pDel = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_povo_delete',
    id: p1.povo.id,
    reason: 'Limpeza de teste'
  });
  assert.equal(pDel.deleted, true);
});
