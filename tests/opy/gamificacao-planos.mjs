import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveGamification, awardMissionPoints, redeemPlanWithPoints, adminPlansAction } from '../../preview/server/planos.mjs';

test('gamificação: acumula pontos com limite diário, permite editar no admin e resgatar plano gratuitamente', () => {
  const state = { accounts: [], posts: [], boosts: [] };
  const acc = { id: 'u1', name: 'Aline Guarani' };

  const cfg0 = effectiveGamification(state);
  assert.equal(cfg0.ativo, true);
  assert.equal(cfg0.nomeMoeda, 'Sementes');
  assert.equal(cfg0.missoes.length, 10);

  // Ganha pontos jogando (limite 2x/dia = 50 pts)
  const r1 = awardMissionPoints(state, acc.id, 'jogar', Date.UTC(2026, 11, 23, 12, 0));
  const r2 = awardMissionPoints(state, acc.id, 'jogar', Date.UTC(2026, 11, 23, 12, 5));
  const r3 = awardMissionPoints(state, acc.id, 'jogar', Date.UTC(2026, 11, 23, 12, 10));
  assert.equal(r1.awarded, 25);
  assert.equal(r2.awarded, 25);
  assert.equal(r3.awarded, 0);
  assert.equal(r3.balance, 50);

  // Admin personaliza custo do plano Star para 50 pontos
  adminPlansAction(state, {
    action: 'admin_gamification_save',
    ativo: true,
    nomeMoeda: 'Sementes',
    limiteDiario: 200,
    missoes: cfg0.missoes,
    resgatePlanos: { star: 50, hot: 600, ultima: 1800, vip: 5000 }
  }, { id: 'adm' });

  // Resgata plano Star com 50 Sementes
  const red = redeemPlanWithPoints(state, acc, 'star', Date.UTC(2026, 11, 23, 13, 0));
  assert.equal(red.saldo, 0);
  assert.equal(red.plan.ativo, true);
  assert.equal(red.plan.id, 'star');
});
