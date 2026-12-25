// UTAC 058 — projeção de denúncias e registros por papel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers-server.mjs';
import { guardiaoAction, guardiaoView, guardiaoDenunciaDetalhe, guardiaoAdminView } from '../../preview/server/guardiao.mjs';
import { adminView } from '../../preview/server/admin.mjs';

const SENHA = 'Test-only-2026';
const contem = (valor, ...agulhas) => { const t = JSON.stringify(valor); return agulhas.filter(a => t.includes(a)); };

// Servidor real: autora comum, conta curiosa e administração; relato anônimo aprovado.
async function cenario(t) {
  let s = await startServer();
  t.after(() => s.stop());
  const conta = async n => (await s.api({ action: 'register', acceptTerms: true, username: n, name: `Nome ${n}`, password: SENHA, googleKey: `${n}@example.com`, phone: '11912345678' })).cookie;
  const ck = { adm: await conta('admsint'), autora: await conta('autorasint'), curiosa: await conta('curiosasint') };
  const criada = await s.api({ action: 'guardiao_denuncia_create', tipo: 'garimpo', descricao: 'Relato sintetico para teste.', data_ocorrencia: '2026-12-20', latitude: -3, longitude: -60, anonimo: true }, { cookie: ck.autora });
  assert.equal(criada.status, 200);
  const seed = JSON.parse(await s.file());
  const idDe = u => seed.accounts.find(a => a.username === u).id;
  await s.stop();
  s = await startServer({ env: { OPY_ADMIN_IDS: idDe('admsint') }, seed });
  const id = criada.data.denuncia.id;
  assert.equal((await s.api({ action: 'guardiao_admin_denuncia_status', id, status: 'aprovado', reason: 'ok' }, { cookie: ck.adm })).status, 200);
  return { s, ck, id, autora: idDe('autorasint') };
}

// Estado em memória: papéis da equipe e das lideranças sem depender de convites.
function estado() {
  const conta = (id, name, extra = {}) => ({ id, name, username: id, createdAt: 1, sessions: [], ...extra });
  const state = {
    accounts: [conta('adm', 'Ana Admin', { role: 'admin' }), conta('modsite', 'Mario Moderador', { role: 'moderator' }), conta('lider', 'Lia Lider'), conta('autora', 'Zilda Autora'), conta('comum', 'Caio Comum')],
    posts: [], dms: [], adminTeam: {}
  };
  const env = {};
  const criar = anonimo => guardiaoAction(state, state.accounts[3], { action: 'guardiao_denuncia_create', tipo: 'garimpo', descricao: 'Relato sintetico para teste.', data_ocorrencia: '2026-12-20', latitude: -3, longitude: -60, anonimo }, null, env, 1000).denuncia.id;
  const id = criar(true);
  const g = state.guardiao, d = g.denuncias[0];
  Object.assign(d, { povoId: 'povo-x', povoNome: 'Povo X', roteamentoStatus: 'encaminhada_povo', status: 'aprovado' });
  g.audit.find(a => a.denunciaId === id).povoId = 'povo-x';
  g.gestores = [{ id: 'g1', userId: 'lider', funcao: 'lideranca', status: 'ativo', povoId: 'povo-x', territoriosIds: [], permissoes: {} }];
  return { state, env, id, criar, por: id => state.accounts.find(a => a.id === id) };
}

test('UTAC058 projeção 1: detalhe e lista servem os campos previstos', async t => {
  const { s, ck, id, autora } = await cenario(t);
  for (const [quem, cookie] of Object.entries({ curiosa: ck.curiosa, adm: ck.adm })) {
    for (const q of ['view=guardiao', `view=guardiao_denuncia&id=${id}`]) {
      const r = await s.get('/api/community?' + q, { cookie });
      const d = r.data.denuncia || r.data.denuncias.find(x => x.id === id);
      assert.ok(d, `${quem} vê a denúncia em ${q}`);
      assert.ok(d.historico.length >= 2, 'o histórico continua a existir');
      assert.ok(d.historico.every(h => !('byId' in h)), `${quem} ${q}: histórico sem ids`);
      assert.deepEqual(contem(d, autora, 'autorasint'), [], `${quem} ${q}`);
    }
  }
  // Nada na resposta inteira da conta comum liga ao autor.
  const tudo = await s.get('/api/community?view=guardiao', { cookie: ck.curiosa });
  assert.deepEqual(contem(tudo.data, autora, 'autorasint'), []);
});

test('UTAC058 projeção 2: painel e registros respeitam o papel de quem lê', () => {
  const { state, env, id, por } = estado();
  assert.equal(guardiaoAdminView(state, por('comum'), env), null, 'conta comum não abre o painel');
  assert.deepEqual(contem(guardiaoView(state, por('comum'), env), 'Zilda Autora', '"autora"', 'id:autora'), []);
  for (const quem of ['lider', 'modsite']) {
    const v = guardiaoAdminView(state, por(quem), env);
    const reg = v.audit.find(a => a.denunciaId === id);
    assert.equal(reg?.byName, 'Relato anônimo', `${quem}: a entrada continua no painel, sem nome`);
    assert.equal(reg.by, '');
    assert.deepEqual(contem(v.audit, 'Zilda Autora', 'id:autora'), [], quem);
  }
  const equipe = adminView(state, por('modsite'), new URLSearchParams(), env);
  assert.ok(equipe.log.some(l => l.denunciaId === id), 'a cópia continua no registro geral');
  assert.deepEqual(contem(equipe.log, 'Zilda Autora', 'id:autora'), [], 'registro geral');
});

test('UTAC058 projeção 2b: histórico individual da equipe segue a mesma projeção', () => {
  const { state, env, id, por } = estado();
  Object.assign(por('autora'), { role: 'moderator' });
  const v = adminView(state, por('modsite'), new URLSearchParams(), env);
  const historias = JSON.stringify(v, (k, x) => (k === 'log' || k === 'guardiaoAdmin' ? undefined : x));
  assert.ok(historias.includes('Zilda Autora'), 'controle: a pessoa aparece como membro da equipe');
  assert.ok(!historias.includes(id), 'nada liga a pessoa à denúncia');
});

test('UTAC058 projeção 2c: registro antigo sem denúncia correspondente', () => {
  const { state, env, id, por } = estado();
  state.guardiao.denuncias = [];
  const reg = guardiaoAdminView(state, por('lider'), env).audit.find(a => a.denunciaId === id);
  assert.equal(reg?.byName, 'Relato anônimo');
});

test('UTAC058 projeção 2d: relato assinado mantém os campos', () => {
  const { state, env, criar, por } = estado();
  const id = criar(false);
  state.guardiao.audit.find(a => a.denunciaId === id).povoId = 'povo-x';
  assert.equal(guardiaoAdminView(state, por('lider'), env).audit.find(a => a.denunciaId === id).byName, 'Zilda Autora');
  state.guardiao.denuncias.find(d => d.id === id).status = 'aprovado';
  assert.equal(guardiaoDenunciaDetalhe(state, por('comum'), { id }).denuncia.autor_nome, 'Zilda Autora');
});

test('UTAC058 projeção 3: administração mantém o comportamento', async t => {
  const { s, ck, id, autora } = await cenario(t);
  const abrir = async () => (await s.get('/api/community?view=guardiao_admin', { cookie: ck.adm })).data.guardiaoAdmin;
  assert.deepEqual((await abrir()).audit, [], 'cofre trancado: sem auditoria');
  assert.equal((await s.api({ action: 'guardiao_vault_unlock', password: SENHA }, { cookie: ck.adm })).status, 200);
  const reg = (await abrir()).audit.find(a => a.denunciaId === id && a.action === 'Denúncia registrada');
  assert.equal(reg?.by, `id:${autora}`);
  assert.equal((await s.get('/api/community?view=guardiao_admin', { cookie: ck.curiosa })).status, 403);
  const banco = JSON.parse(await s.file());
  assert.equal(banco.guardiao.denuncias.find(d => d.id === id).authorId, autora, 'o banco guarda o id');
});
