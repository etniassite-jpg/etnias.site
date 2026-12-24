import test from 'node:test';
import assert from 'node:assert/strict';
import { guardiaoAdminAction, guardiaoAdminView } from '../../preview/server/guardiao.mjs';

test('guardião: gestor autorizado (função + povo + permissão demarcacaoPropria) pode demarcar território do seu povo', () => {
  const admin = { id: 'adm-1', username: 'admin', name: 'Admin Geral', role: 'admin' };
  const mod = { id: 'mod-1', username: 'cacique_mod', name: 'Raoni Mod' };
  const state = { accounts: [admin, mod], posts: [] };
  const env = { OPY_ADMIN_IDS: 'adm-1' };

  // 1. Admin cria um povo
  const povoRes = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_povo_save',
    nome: 'Povo Kayapó',
    regiao: 'Norte'
  }, env);
  const povoId = povoRes.povo?.id || state.guardiao.povos[0].id;

  // 2. Admin cadastra o gestor (moderador) vinculado ao povo COM autoridade de demarcação
  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_gestor_save',
    userQuery: 'cacique_mod',
    nomeCompleto: 'Raoni Mod',
    funcao: 'moderador',
    povoId,
    status: 'ativo',
    permissoes: { demarcacaoPropria: true }
  }, env);

  const viewMod = guardiaoAdminView(state, mod, env);
  assert.equal(viewMod.canManageTerras, true);

  // 3. O gestor autorizado consegue demarcar território do próprio povo
  guardiaoAdminAction(state, mod, {
    action: 'guardiao_admin_terra_save',
    nome: 'TI Kayapó Norte',
    povo: 'Povo Kayapó',
    status_demarcacao: 'demarcada',
    coordenadas: [[-7.1, -51.2], [-7.2, -51.1], [-7.3, -51.3]]
  }, env);

  const created = state.guardiao.terras.find(t => t.nome === 'TI Kayapó Norte');
  assert.ok(created, 'território demarcado pelo gestor autorizado deve existir');
  assert.equal(created.povo_id, povoId);
  assert.equal(created.coordenadas.length, 3);
});
