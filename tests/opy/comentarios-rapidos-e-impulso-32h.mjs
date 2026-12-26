import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../../preview/server/store.mjs';
import { startServer } from './helpers-server.mjs';
import { boostAction, settleBoosts } from '../../preview/server/impulsos.mjs';

const HOUR = 3600e3;

test('Comentário rápido (commentDelta) impede duplicação por duplo clique/clientMsgId e projeta Cocar Vermelho (authorPlan)', async () => {
  const now = Date.now();
  const seed = initialState();
  const autorId = 'a1000000-0000-4000-8000-000000000011';
  seed.accounts = [
    { id: autorId, username: 'assinante_vermelho', name: 'Assinante Plano', verified: true, plan: { id: 'star', since: now - 1000, until: now + 30 * 864e5, source: 'teste' }, createdAt: now - 9e6 }
  ];
  seed.posts = [
    { id: 'p-cmt-1', authorId: autorId, author: 'Assinante Plano', text: 'Post de teste', audience: 'public', origin: 'preview', createdAt: now - 5000, reactions: {}, comments: [] }
  ];

  const s = await startServer({ seed });
  try {
    const reg = await s.api({ acceptTerms: true, action: 'register', username: 'leitor_cmt', name: 'Leitor Rápido', password: 'Senha-forte-2026', googleKey: 'leitor@example.com', phone: '11999990022' });
    assert.equal(reg.status, 200);
    const cookie = reg.cookie;

    // 1. Envio com commentDelta + clientMsgId repetido (simulando duplo clique)
    const r1 = await s.api({ action: 'comment', postId: 'p-cmt-1', text: 'Batata resistente!', clientMsgId: 'cm-dup-1', commentDelta: true }, { cookie });
    const r2 = await s.api({ action: 'comment', postId: 'p-cmt-1', text: 'Batata resistente!', clientMsgId: 'cm-dup-1', commentDelta: true }, { cookie });
    // 2. Mesmo texto em menos de 12s sem clientMsgId também não duplica
    const r3 = await s.api({ action: 'comment', postId: 'p-cmt-1', text: 'Batata resistente!', commentDelta: true }, { cookie });

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 200);
    assert.equal(r3.data.commentDelta, true);
    assert.equal(r3.data.touched.comments.length, 1, 'Duplo clique nunca pode duplicar o comentário');
    assert.equal(r3.data.touched.authorPlan?.id, 'star', 'Post de assinante deve projetar authorPlan para o Cocar Vermelho');
  } finally {
    await s.stop();
  }
});

test('Impulsionamento dura 32 horas e pode ser reativado após expirar usando créditos (Sementes)', () => {
  const u1 = { id: 'u-32h', name: 'Cacique 32h', verified: true };
  const now = Date.UTC(2026, 4, 20, 12, 0, 0);
  const state = {
    accounts: [u1],
    posts: [{ id: 'p-32h', authorId: 'u-32h', audience: 'public', text: 'Post 32h', createdAt: now - 1000 }],
    userPoints: { 'u-32h': { saldo: 200, totalGanho: 200, historico: [] } },
    boosts: []
  };

  boostAction(state, u1, u1, { action: 'boost_create', postId: 'p-32h', mode: 'cocar', duracaoHoras: 32 }, {}, now);
  assert.equal(state.boosts[0].endAt, now + 32 * HOUR);
  assert.equal(state.boosts[0].status, 'ativo');

  // Após 32h, expira automaticamente
  settleBoosts(state, now + 32 * HOUR);
  assert.equal(state.boosts[0].status, 'encerrado');

  // Pode ser reativado na mesma publicação usando créditos (Sementes) por mais 32h!
  const res = boostAction(state, u1, u1, { action: 'boost_create', postId: 'p-32h', mode: 'sementes', duracaoHoras: 32 }, {}, now + 33 * HOUR);
  assert.equal(res.saldoSementes, 100);
  assert.equal(state.boosts.length, 2);
  assert.equal(state.boosts[1].status, 'ativo');
  assert.equal(state.boosts[1].origem, 'Sementes');
  assert.equal(state.boosts[1].endAt, now + (33 + 32) * HOUR);
});
