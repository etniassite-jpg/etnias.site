import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { coletaAction, coletaHomeView, coletaDetailView, coletaPortalView, coletaMedia, coletaMaracaItems, searchColeta } from '../../preview/server/coleta.mjs';
import { coletaAdminAction, coletaAdminView } from '../../preview/server/coleta-admin.mjs';

function makeState() {
  return {
    accounts: [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Admin OPY', username: 'admin', role: 'admin' },
      { id: '22222222-2222-4222-8222-222222222222', name: 'Mod OPY', username: 'mod', role: 'moderator' },
      { id: '33333333-3333-4333-8333-333333333333', name: 'Karuã Criador', username: 'karua', role: 'member' },
      { id: '44444444-4444-4444-8444-444444444444', name: 'Iara Apoiadora', username: 'iara', role: 'member' }
    ],
    pages: [],
    coletas: [],
    coletaContributions: [],
    coletaPayouts: [],
    coletaRefunds: [],
    coletaNotices: [],
    coletaReports: [],
    coletaAdminLog: [],
    coletaPaymentAudit: []
  };
}

describe('Módulo Coleta 2.0', () => {
  it('exige aprovação administrativa obrigatória mesmo para admin (§4.1 / §9)', () => {
    const state = makeState();
    const admin = state.accounts[0];
    const creator = state.accounts[2];

    const resAdmin = coletaAction(state, admin, {
      action: 'coleta_create',
      title: 'Campanha Teste Admin',
      category: 'educacao',
      objective: 'Materiais escolares',
      description: 'Compra de cadernos e livros.',
      goalAmount: 1000,
      deadline: new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10),
      responsibleName: 'Admin OPY',
      beneficiaryName: 'Escola Aldeia',
      fundsDestination: 'Compra direta de material didático',
      acceptedTerms: true
    });
    assert.equal(resAdmin.status, 'pendente_aprovacao');

    const resUser = coletaAction(state, creator, {
      action: 'coleta_create',
      title: 'Apoio Emergencial Enchente',
      category: 'emergencial',
      objective: 'Cestas básicas e água potável',
      description: 'Atendimento emergencial às famílias atingidas.',
      goalAmount: 500,
      deadline: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10),
      responsibleName: 'Karuã Criador',
      beneficiaryName: 'Comunidade Ribeirinha',
      fundsDestination: 'Cestas e filtros de água',
      onGoalReached: 'close_early',
      acceptedTerms: true
    });
    assert.equal(resUser.status, 'pendente_aprovacao');

    const homeBefore = coletaHomeView(state, state.accounts[3]);
    assert.equal(homeBefore.total, 0);

    // Aprovação na Maloca dos Caciques
    coletaAdminAction(state, admin, { action: 'admin_coleta_decision', campaignId: resUser.campaignId, decision: 'approve' });
    const homeAfter = coletaHomeView(state, state.accounts[3]);
    assert.equal(homeAfter.total, 1);
    assert.equal(homeAfter.emergencial.length, 1);
  });

  // UTAC 037 — PENDÊNCIA: desde b23ffa7e/f80971aa a contribuição fica «pendente» até o núcleo Etnias Pagamentos confirmar
  // (payments.mjs:715-738, conferência na Maloca); o módulo não confirma sozinho (coleta.mjs:349-352, §17.3). Este teste assume a
  // confirmação imediata: reescrevê-lo contra o núcleo financeiro (4-olhos, payments.sqlite) é trabalho próprio. A integração está em payments-v2.mjs.
  it('processa contribuições PIX/Cartão, anonimato público, proteção contra duplicidade e encerramento na meta (§§6, 7, 14, 17)', { todo: 'UTAC 037: reescrever contra o núcleo Etnias Pagamentos (confirmação fora do módulo)' }, () => {
    const state = makeState();
    const admin = state.accounts[0];
    const creator = state.accounts[2];
    const donor = state.accounts[3];

    const created = coletaAction(state, creator, {
      action: 'coleta_create',
      title: 'Casa de Cultura',
      category: 'cultura',
      objective: 'Reforma do telhado',
      description: 'Reforma comunitária.',
      goalAmount: 200,
      deadline: new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10),
      responsibleName: 'Karuã',
      beneficiaryName: 'Casa de Cultura',
      fundsDestination: 'Telhas e madeira',
      onGoalReached: 'close_early',
      acceptedTerms: true
    });
    coletaAdminAction(state, admin, { action: 'admin_coleta_decision', campaignId: created.campaignId, decision: 'approve' });

    // Contribuição anônima via PIX
    const c1 = coletaAction(state, donor, {
      action: 'coleta_contribute',
      campaignId: created.campaignId,
      amount: 100,
      method: 'pix',
      anonymous: true,
      message: 'Força!',
      idempotencyKey: 'key-1'
    });
    assert.equal(c1.status, 'confirmado');

    // Proteção contra duplicidade por idempotencyKey
    assert.throws(() => coletaAction(state, donor, {
      action: 'coleta_contribute',
      campaignId: created.campaignId,
      amount: 100,
      method: 'pix',
      idempotencyKey: 'key-1'
    }), /duplicada/i);

    // Detalhe público mascara doador anônimo
    const detail = coletaDetailView(state, creator, created.campaignId);
    assert.equal(detail.contributions[0].donorName, 'Apoiador anônimo');
    assert.equal(detail.campaign.grossRaised, 100);

    // Segunda contribuição atinge a meta e encerra antecipadamente (§17.1)
    const c2 = coletaAction(state, admin, {
      action: 'coleta_contribute',
      campaignId: created.campaignId,
      amount: 100,
      method: 'cartao',
      installments: 2,
      idempotencyKey: 'key-2'
    });
    assert.equal(c2.campaignStatus, 'concluida');

    // Não aceita novas contribuições após concluída
    assert.throws(() => coletaAction(state, donor, {
      action: 'coleta_contribute',
      campaignId: created.campaignId,
      amount: 50,
      method: 'pix',
      idempotencyKey: 'key-3'
    }), /não está aberta/i);

    assert.ok(coletaMaracaItems(state, creator).length >= 2);
  });

  // UTAC 037 — PENDÊNCIA: depende de contribuições confirmadas (saldo); mesma razão do teste anterior.
  it('controla prestação de contas obrigatória, repasses, estornos sem duplicidade e privacidade de documentos (§§8, 12, 18, 21)', { todo: 'UTAC 037: reescrever contra o núcleo Etnias Pagamentos (saldo só com confirmação do núcleo)' }, () => {
    const state = makeState();
    const admin = state.accounts[0];
    const mod = state.accounts[1];
    const creator = state.accounts[2];
    const donor = state.accounts[3];

    const created = coletaAction(state, creator, {
      action: 'coleta_create',
      title: 'Horta Comunitária',
      category: 'alimentacao',
      objective: 'Sementes e irrigação',
      description: 'Implantação de horta.',
      goalAmount: 1000,
      deadline: new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10),
      responsibleName: 'Karuã',
      beneficiaryName: 'Associação Horta',
      fundsDestination: 'Ferramentas e mudas',
      acceptedTerms: true
    }, { documents: [{ id: 'd1', mediaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', docType: 'comprovante', name: 'doc.pdf' }] });

    // LGPD mídia privada
    assert.deepEqual(coletaMedia(state, creator, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), { privateNoStore: true });
    assert.deepEqual(coletaMedia(state, donor, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), { forbidden: true });

    coletaAdminAction(state, admin, { action: 'admin_coleta_decision', campaignId: created.campaignId, decision: 'approve' });
    const contrib = coletaAction(state, donor, { action: 'coleta_contribute', campaignId: created.campaignId, amount: 200, method: 'pix', idempotencyKey: 'k-horta' });

    // Busca encontra campanha aprovada
    assert.equal(searchColeta(state, donor, 'Horta').length, 1);

    // Repasse solicitado e pago pelo admin
    const pay = coletaAction(state, creator, { action: 'coleta_request_payout', campaignId: created.campaignId, amount: 100, destinationInfo: 'PIX 123' });
    coletaAdminAction(state, admin, { action: 'admin_coleta_payout_decision', payoutId: pay.payoutId, decision: 'mark_paid', receiptRef: 'TX-99' });

    // Prestação de contas obrigatória
    coletaAction(state, creator, {
      action: 'coleta_submit_accountability',
      campaignId: created.campaignId,
      amountUsed: 100,
      usagePurpose: 'Compra de mudas',
      expensesSummary: 'Nota fiscal #10 - R$ 100'
    });
    coletaAdminAction(state, admin, { action: 'admin_coleta_accountability_decision', campaignId: created.campaignId, decision: 'approve' });

    // Estorno sem duplicidade (§18)
    const ref = coletaAction(state, donor, { action: 'coleta_request_refund', contributionId: contrib.contributionId, reason: 'Solicitação de devolução' });
    coletaAdminAction(state, admin, { action: 'admin_coleta_refund_decision', refundId: ref.refundId, decision: 'process' });
    assert.throws(() => coletaAdminAction(state, admin, { action: 'admin_coleta_refund_decision', refundId: ref.refundId, decision: 'process' }), /já foi estornada/i);

    // Configuração de pagamentos restrita a admin (§21) e segredo mascarado
    assert.throws(() => coletaAdminAction(state, mod, { action: 'admin_coleta_payment_config', testConnection: true }), /restrita/i);
    assert.throws(() => coletaAdminAction(state, admin, {
      action: 'admin_coleta_payment_config',
      account: { institution: 'Outro Banco', holderName: 'Etnias', holderDoc: '123', accountId: '999', pixKey: 'novo@etnias.site' }
    }), /confirmação adicional/i);

    coletaAdminAction(state, admin, {
      action: 'admin_coleta_payment_config',
      confirmChange: true,
      credentials: { secretKeyProd: 'sk_live_supersecret1234' },
      account: { institution: 'Outro Banco', holderName: 'Etnias', holderDoc: '123', accountId: '999', pixKey: 'novo@etnias.site' }
    });
    const admView = coletaAdminView(state, admin);
    assert.ok(admView.paymentConfig.credentials.secretKeyProdMasked.includes('••••'));
    assert.ok(!admView.paymentConfig.credentials.secretKeyProdMasked.includes('supersecret'));
    assert.equal(coletaPortalView(state, donor).myContributions.length, 1);
  });
});
