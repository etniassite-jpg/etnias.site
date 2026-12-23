import test from 'node:test';
import assert from 'node:assert/strict';
import { boostAction, sponsoredFor, settleBoosts } from '../../preview/server/impulsos.mjs';

test('impulsos Cocar: somente contas verificadas impulsionam diretamente e a postagem aparece no feed', () => {
  const cocarAcc = { id: 'u1', name: 'Cacique Cocar', verified: true };
  const normalAcc = { id: 'u2', name: 'Visitante', verified: false };
  const viewer = { id: 'u3', name: 'Leitor' };
  const state = {
    accounts: [cocarAcc, normalAcc, viewer],
    posts: [
      { id: 'p1', authorId: 'u1', audience: 'public', text: 'Aviso importante da aldeia', createdAt: 1000 },
      { id: 'p2', authorId: 'u2', audience: 'public', text: 'Post normal', createdAt: 1001 }
    ],
    boosts: []
  };

  assert.throws(
    () => boostAction(state, normalAcc, normalAcc, { action: 'boost_create', postId: 'p2', mode: 'cocar' }),
    err => err.status === 403
  );

  boostAction(state, cocarAcc, cocarAcc, { action: 'boost_create', postId: 'p1', mode: 'cocar' });
  assert.equal(state.boosts.length, 1);
  assert.equal(state.boosts[0].kind, 'cocar');
  assert.equal(state.boosts[0].status, 'ativo');

  const sp = sponsoredFor(state, viewer, new Set(), () => true);
  assert.ok(sp);
  assert.equal(sp.post.id, 'p1');
  assert.equal(sp.label, 'Postagem impulsionada');

  // Mesmo após visualização, impulso Cocar continua aparecendo no feed para a comunidade
  boostAction(state, viewer, viewer, { action: 'boost_seen', boostId: sp.boostId });
  const spAgain = sponsoredFor(state, viewer, new Set(), () => true);
  assert.ok(spAgain);
  assert.equal(spAgain.post.id, 'p1');

  // Pode remover o impulso
  boostAction(state, cocarAcc, cocarAcc, { action: 'boost_cancel', boostId: sp.boostId });
  assert.equal(state.boosts[0].status, 'encerrado');

  // Se perder verificação, settleBoosts encerra
  boostAction(state, cocarAcc, cocarAcc, { action: 'boost_create', postId: 'p1', mode: 'cocar' });
  cocarAcc.verified = false;
  settleBoosts(state);
  assert.equal(state.boosts[1].status, 'encerrado');
});
