import test from 'node:test';
import assert from 'node:assert/strict';
import { guardiaoAction, guardiaoAdminAction, guardiaoAdminView } from '../../preview/server/guardiao.mjs';
import { adminView } from '../../preview/server/admin.mjs';

test('guardião isolamento: liderança vê e modera APENAS coleta/vegetação do território demarcado do seu povo e nunca acessa o painel admin geral do Etnias', () => {
  const admin = { id: 'adm-1', username: 'admin', name: 'Admin Etnias', role: 'admin' };
  const lidA = { id: 'lid-a', username: 'lideranca_a', name: 'Cacique Povo A' };
  const lidB = { id: 'lid-b', username: 'lideranca_b', name: 'Cacique Povo B' };
  const user = { id: 'usr-1', username: 'membro', name: 'Membro Comunidade' };
  const state = { accounts: [admin, lidA, lidB, user], posts: [] };
  const env = { OPY_ADMIN_IDS: 'adm-1' };

  // 1. Admin cria Povo A e Povo B
  const pA = guardiaoAdminAction(state, admin, { action: 'guardiao_admin_povo_save', nome: 'Povo A', regiao: 'Norte' }, env).povo.id;
  const pB = guardiaoAdminAction(state, admin, { action: 'guardiao_admin_povo_save', nome: 'Povo B', regiao: 'Nordeste' }, env).povo.id;

  // 2. Admin cadastra Liderança A (no Povo A) e Liderança B (no Povo B)
  guardiaoAdminAction(state, admin, { action: 'guardiao_admin_gestor_save', userQuery: 'lideranca_a', nomeCompleto: 'Cacique Povo A', funcao: 'lideranca', povoId: pA, status: 'ativo' }, env);
  guardiaoAdminAction(state, admin, { action: 'guardiao_admin_gestor_save', userQuery: 'lideranca_b', nomeCompleto: 'Cacique Povo B', funcao: 'lideranca', povoId: pB, status: 'ativo' }, env);

  // 3. Liderança A demarca Território A (quadrado -3..-2 lat, -61..-60 lng)
  guardiaoAdminAction(state, lidA, {
    action: 'guardiao_admin_terra_save',
    nome: 'TI Povo A',
    povo: 'Povo A',
    status_demarcacao: 'demarcada',
    coordenadas: [[-3.0, -61.0], [-3.0, -60.0], [-2.0, -60.0], [-2.0, -61.0]]
  }, env);

  // 4. Liderança B demarca Território B (quadrado -16..-15 lat, -40..-39 lng)
  guardiaoAdminAction(state, lidB, {
    action: 'guardiao_admin_terra_save',
    nome: 'TI Povo B',
    povo: 'Povo B',
    status_demarcacao: 'demarcada',
    coordenadas: [[-16.0, -40.0], [-16.0, -39.0], [-15.0, -39.0], [-15.0, -40.0]]
  }, env);

  // UTAC 058: demarcação de liderança só dá alcance de curadoria depois de aprovada pela administração.
  for (const t of state.guardiao.terras.filter(t => t.aprovacao_status === 'pendente')) {
    guardiaoAdminAction(state, admin, { action: 'guardiao_admin_terra_aprovar', id: t.id, status: 'aprovada' }, env);
  }

  // 5. Membro registra vegetação + ponto em 3 locais: dentro de TI A, dentro de TI B, e fora de qualquer TI
  guardiaoAction(state, user, { action: 'guardiao_vegetacao_create', nome: 'Castanheira TI A', tipo: 'arvore', latitude: -2.5, longitude: -60.5 }, null, env);
  guardiaoAction(state, user, { action: 'guardiao_vegetacao_create', nome: 'Jatobá TI B', tipo: 'arvore', latitude: -15.5, longitude: -39.5 }, null, env);
  guardiaoAction(state, user, { action: 'guardiao_vegetacao_create', nome: 'Ipê Fora de TI', tipo: 'arvore', latitude: -23.5, longitude: -46.6 }, null, env);

  guardiaoAction(state, user, { action: 'guardiao_ponto_create', nome: 'Nascente TI A', categoria: 'nascente', latitude: -2.4, longitude: -60.4 }, null, env);
  guardiaoAction(state, user, { action: 'guardiao_ponto_create', nome: 'Nascente TI B', categoria: 'nascente', latitude: -15.4, longitude: -39.4 }, null, env);

  const vegA = state.guardiao.vegetacao.find(v => v.nome === 'Castanheira TI A').id;
  const vegB = state.guardiao.vegetacao.find(v => v.nome === 'Jatobá TI B').id;
  const vegFora = state.guardiao.vegetacao.find(v => v.nome === 'Ipê Fora de TI').id;
  const ptA = state.guardiao.pontos.find(p => p.nome === 'Nascente TI A').id;
  const ptB = state.guardiao.pontos.find(p => p.nome === 'Nascente TI B').id;

  // 6. Liderança A só vê dados de TI A (não vê TI B nem fora de TI)
  const viewA = guardiaoAdminView(state, lidA, env);
  assert.deepEqual(viewA.vegetacao.map(v => v.id), [vegA]);
  assert.deepEqual(viewA.pontos.map(p => p.id), [ptA]);
  assert.equal(viewA.terras.every(t => t.povo_id === pA), true);
  assert.equal(viewA.allTerras.every(t => t.povo_id === pA), true);

  // 7. Liderança A pode moderar vegetação de TI A, mas recebe 403 ao tentar moderar TI B ou fora de TI
  guardiaoAdminAction(state, lidA, { action: 'guardiao_admin_campo_status', kind: 'vegetacao', id: vegA, status: 'aprovado' }, env);
  assert.throws(() => guardiaoAdminAction(state, lidA, { action: 'guardiao_admin_campo_status', kind: 'vegetacao', id: vegB, status: 'aprovado' }, env), e => e.status === 403);
  assert.throws(() => guardiaoAdminAction(state, lidA, { action: 'guardiao_admin_campo_status', kind: 'vegetacao', id: vegFora, status: 'aprovado' }, env), e => e.status === 403);
  assert.throws(() => guardiaoAdminAction(state, lidA, { action: 'guardiao_admin_campo_status', kind: 'ponto', id: ptB, status: 'aprovado' }, env), e => e.status === 403);

  // 8. Liderança A NÃO tem acesso ao Painel Admin geral do Etnias (Pessoas, Planos, Pagamentos, Mercado...)
  assert.throws(() => adminView(state, lidA, new URLSearchParams(), env), e => e.status === 403);

  // 9. Admin Geral do Etnias vê tudo (TI A, TI B e fora de TI) e modera livremente o que está fora de território
  const viewAdmin = guardiaoAdminView(state, admin, env);
  const adminVegIds = viewAdmin.vegetacao.map(v => v.id);
  assert.ok(adminVegIds.includes(vegA) && adminVegIds.includes(vegB) && adminVegIds.includes(vegFora));
  guardiaoAdminAction(state, admin, { action: 'guardiao_admin_campo_status', kind: 'vegetacao', id: vegFora, status: 'aprovado' }, env);
});
