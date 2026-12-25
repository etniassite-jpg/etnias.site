import test from 'node:test';
import assert from 'node:assert/strict';
import { boostAction, cocarQuotaOf, sponsoredFor, settleBoosts, COCAR_RULES } from '../../preview/server/impulsos.mjs';
import { adminPlansAction, adminPlansView } from '../../preview/server/planos.mjs';

const DAY = 864e5;

test('Cocar: 1 impulsionamento por semana, limite de 4 por mês, não acumulativo e reinicia no mês seguinte', () => {
  const u1 = { id: 'u1', name: 'Cacique 1', verified: true };
  const state = {
    accounts: [u1],
    posts: [1, 2, 3, 4, 5, 6].map(i => ({ id: `p${i}`, authorId: 'u1', audience: 'public', text: `Post ${i}`, createdAt: 1000 + i })),
    boosts: []
  };
  const m1d1 = Date.UTC(2026, 4, 1, 12, 0, 0); // 01/05/2026

  assert.equal(COCAR_RULES.porSemana, 1);
  assert.equal(COCAR_RULES.porMes, 4);
  assert.equal(COCAR_RULES.precoMensalCents, 1500);
  assert.equal(COCAR_RULES.acumulativo, false);

  // Semana 1: sucesso
  boostAction(state, u1, u1, { action: 'boost_create', postId: 'p1', mode: 'cocar' }, {}, m1d1);
  assert.equal(state.boosts[0].origem, 'Cocar');
  assert.equal(state.boosts[0].endAt, m1d1 + 7 * DAY);

  // 2º na mesma semana -> bloqueado (409)
  assert.throws(
    () => boostAction(state, u1, u1, { action: 'boost_create', postId: 'p2', mode: 'cocar' }, {}, m1d1 + 2 * DAY),
    err => err.status === 409
  );

  // Semanas 2, 3 e 4 do mesmo mês (maio tem 31 dias: dias 8, 15, 22)
  boostAction(state, u1, u1, { action: 'boost_create', postId: 'p2', mode: 'cocar' }, {}, m1d1 + 7 * DAY);
  boostAction(state, u1, u1, { action: 'boost_create', postId: 'p3', mode: 'cocar' }, {}, m1d1 + 14 * DAY);
  boostAction(state, u1, u1, { action: 'boost_create', postId: 'p4', mode: 'cocar' }, {}, m1d1 + 21 * DAY);

  // 5º no mesmo mês (dia 29 de maio) -> bloqueado pelo limite mensal de 4!
  assert.throws(
    () => boostAction(state, u1, u1, { action: 'boost_create', postId: 'p5', mode: 'cocar' }, {}, m1d1 + 28 * DAY),
    err => err.status === 409
  );

  // Novo mês (02/06/2026): ciclo reinicia (não acumulativo)
  const m2d2 = Date.UTC(2026, 5, 2, 12, 0, 0);
  const qNext = cocarQuotaOf(state, u1, m2d2);
  assert.equal(qNext.usadosMes, 0);
  assert.equal(qNext.disponivelMes, 4);
  assert.equal(qNext.disponivelSemana, 1);
  boostAction(state, u1, u1, { action: 'boost_create', postId: 'p5', mode: 'cocar' }, {}, m2d2);
  assert.equal(state.boosts.filter(b => b.status === 'ativo').length, 1);
});

test('Sementes: custo configurável pelo Admin, desconto automático, histórico e consulta administrativa', () => {
  const admin = { id: 'adm', name: 'Admin', role: 'admin' };
  const user = { id: 'u2', name: 'Membro Sementes', verified: false };
  const state = {
    accounts: [admin, user],
    posts: [
      { id: 'ps1', authorId: 'u2', audience: 'public', text: 'Meu artesanato', createdAt: 1000 },
      { id: 'ps2', authorId: 'u2', audience: 'public', text: 'Outro post', createdAt: 1001 }
    ],
    userPoints: { u2: { saldo: 80, totalGanho: 80, historico: [] } },
    boosts: []
  };
  const now = Date.UTC(2026, 4, 10, 12, 0, 0);

  // Admin configura custo de 120 Sementes e duração de 5 dias
  adminPlansAction(state, { action: 'admin_gamification_save', ativo: true, nomeMoeda: 'Sementes', limiteDiario: 150, custoImpulsoSementes: 120, duracaoImpulsoDias: 5, missoes: [], resgatePlanos: {} }, admin, now);

  // Saldo insuficiente (80 < 120) -> 400
  assert.throws(
    () => boostAction(state, user, user, { action: 'boost_create', postId: 'ps1', mode: 'sementes' }, {}, now),
    err => err.status === 400
  );

  // Com 150 Sementes -> ativa e desconta automaticamente para 30
  state.userPoints.u2.saldo = 150;
  const res = boostAction(state, user, user, { action: 'boost_create', postId: 'ps1', mode: 'sementes' }, {}, now);
  assert.equal(res.saldoSementes, 30);
  assert.equal(state.userPoints.u2.saldo, 30);
  assert.equal(state.userPoints.u2.historico.at(-1).pontos, -120);
  assert.equal(state.boosts[0].origem, 'Sementes');
  assert.equal(state.boosts[0].endAt, now + 5 * DAY);

  // Admin consulta ativos e, após expirar, consulta histórico
  const viewAtivo = adminPlansView(state);
  assert.equal(viewAtivo.impulsosAtivos.length, 1);
  assert.equal(viewAtivo.impulsosAtivos[0].origem, 'Sementes');
  assert.equal(viewAtivo.impulsosAtivos[0].postId, 'ps1');

  settleBoosts(state, now + 6 * DAY);
  const viewHist = adminPlansView(state);
  assert.equal(viewHist.impulsosAtivos.length, 0);
  assert.equal(viewHist.impulsosHistorico.length, 1);
  assert.equal(viewHist.impulsosHistorico[0].status, 'encerrado');
});

test('Algoritmo Reverso: alterna entre diferentes autores, controla repetição por leitor e respeita privacidade', () => {
  const a1 = { id: 'a1', name: 'Autor 1', verified: true };
  const a2 = { id: 'a2', name: 'Autor 2', verified: true };
  const reader = { id: 'r1', name: 'Leitor' };
  const now = Date.UTC(2026, 4, 15, 12, 0, 0);
  const state = {
    accounts: [a1, a2, reader],
    posts: [
      { id: 'pa1', authorId: 'a1', audience: 'public', text: 'Post A1', createdAt: 1000 },
      { id: 'pa2', authorId: 'a2', audience: 'public', text: 'Post A2', createdAt: 1001 }
    ],
    boosts: []
  };
  boostAction(state, a1, a1, { action: 'boost_create', postId: 'pa1', mode: 'cocar' }, {}, now);
  boostAction(state, a2, a2, { action: 'boost_create', postId: 'pa2', mode: 'cocar' }, {}, now);

  // Duas atualizações seguidas devem alternar de autor (não repetir o mesmo autor quando há outro disponível)
  const first = sponsoredFor(state, reader, new Set(), () => true, now, { rand: () => 0 });
  const second = sponsoredFor(state, reader, new Set(), () => true, now + 1000, { rand: () => 0 });
  assert.ok(first && second);
  assert.notEqual(first.post.authorId, second.post.authorId, 'Deve alternar entre autores diferentes');

  // Privacidade: se canSee bloquear a1, só mostra a2
  const onlyA2 = sponsoredFor(state, reader, new Set(), p => p.authorId !== 'a1', now + 2000, { rand: () => 0 });
  assert.equal(onlyA2.post.authorId, 'a2');

  // Limite de repetição: após 5 visualizações do mesmo leitor, para de repetir aquele post para o mesmo leitor
  const bId = state.boosts[0].id;
  for (let i = 0; i < 5; i++) boostAction(state, reader, reader, { action: 'boost_seen', boostId: bId }, {}, now + 3000 + i);
  const afterCap = sponsoredFor(state, reader, new Set(), () => true, now + 4000, { rand: () => 0 });
  assert.equal(afterCap.post.id, 'pa2', 'Post que atingiu limite de exposição para o leitor não deve dominar');
});
