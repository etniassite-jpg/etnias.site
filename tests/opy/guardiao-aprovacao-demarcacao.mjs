import test from 'node:test';
import assert from 'node:assert/strict';
import { guardiaoAdminAction, guardiaoView } from '../../preview/server/guardiao.mjs';

test('guardião aprovação: demarcação feita por liderança fica pendente até aprovação do Admin Geral do Etnias', () => {
  const admin = { id: 'adm-1', username: 'admin', name: 'Admin Etnias', role: 'admin' };
  const lid = { id: 'lid-1', username: 'lideranca_x', name: 'Cacique X' };
  const membro = { id: 'usr-1', username: 'membro_comum', name: 'Membro Comum' };
  const state = { accounts: [admin, lid, membro], posts: [] };
  const env = { OPY_ADMIN_IDS: 'adm-1' };

  const povoId = guardiaoAdminAction(state, admin, { action: 'guardiao_admin_povo_save', nome: 'Povo X', regiao: 'Norte' }, env).povo.id;
  guardiaoAdminAction(state, admin, { action: 'guardiao_admin_gestor_save', userQuery: 'lideranca_x', nomeCompleto: 'Cacique X', funcao: 'lideranca', povoId, status: 'ativo' }, env);

  // 1. Liderança demarca território -> entra como 'pendente'
  const res = guardiaoAdminAction(state, lid, {
    action: 'guardiao_admin_terra_save',
    nome: 'TI Povo X',
    povo: 'Povo X',
    status_demarcacao: 'demarcada',
    coordenadas: [[-4.0, -62.0], [-4.0, -61.0], [-3.0, -61.0]]
  }, env);
  assert.equal(res.terra.aprovacao_status, 'pendente');

  // 2. Público (membro comum) NÃO vê a terra antes da aprovação do Admin Geral
  const pubBefore = guardiaoView(state, membro, env);
  assert.equal(pubBefore.terras.some(t => t.id === res.terra.id), false);

  // 3. Liderança NÃO pode se auto-aprovar (403)
  assert.throws(() => guardiaoAdminAction(state, lid, {
    action: 'guardiao_admin_terra_aprovar',
    id: res.terra.id,
    status: 'aprovada'
  }, env), e => e.status === 403);

  // 4. Admin Geral do Etnias aprova -> passa a aparecer no mapa público
  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_terra_aprovar',
    id: res.terra.id,
    status: 'aprovada'
  }, env);
  assert.equal(res.terra.aprovacao_status, 'aprovada');

  const pubAfter = guardiaoView(state, membro, env);
  assert.equal(pubAfter.terras.some(t => t.id === res.terra.id), true);
});
