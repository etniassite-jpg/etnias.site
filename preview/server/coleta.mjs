import { randomUUID } from 'node:crypto';
import { createPayment } from './payments.mjs';
import { localDataDir } from './store.mjs';
import {
  ACCOUNTABILITY_STATUS_LABELS,
  COLETA_STATUS_LABELS,
  activeColetaCategories,
  ensureColetaConfig,
  isColetaPublic,
  pushColetaNotice
} from './coleta-admin.mjs';
import { readState } from './store.mjs';
import { activeTeamEntry, effectiveLevel } from './rbac.mjs';

export const coletaActions = [
  'coleta_create',
  'coleta_edit',
  'coleta_update_post',
  'coleta_contribute',
  'coleta_confirm_payment',
  'coleta_request_payout',
  'coleta_submit_accountability',
  'coleta_request_refund',
  'coleta_report',
  'coleta_notice_read'
];

export const coletaUploadActions = ['coleta_create', 'coleta_edit', 'coleta_submit_accountability'];

const DAY = 864e5;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (v, max, required = false, label = 'campo') => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !s) fail(400, `Preencha ${label}.`);
  if (s.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return s;
};
const cleanBlock = (v, max, required = false, label = 'campo') => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/\r\n?/g, '\n').trim() : '';
  if (required && !s) fail(400, `Preencha ${label}.`);
  if (s.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return s;
};
const keyOf = a => `id:${a.id}`;
const plain = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function isStaff(state, me) {
  if (!me) return false;
  if (['admin', 'moderator'].includes(me.role)) return true;
  if (activeTeamEntry(state, me.id)) return true;
  return !!effectiveLevel(state, me);
}

function accountByKey(state, key) {
  return (state.accounts || []).find(a => keyOf(a) === key);
}

function syncExpiredCampaigns(state, now = Date.now()) {
  for (const c of state.coletas || []) {
    if (c.status === 'aprovada' && c.deadline && c.deadline < now) {
      c.status = 'concluida';
      c.closedAt = now;
      c.closedReason = 'prazo_encerrado';
      c.updatedAt = now;
      pushColetaNotice(state, c.ownerKey, 'coleta_prazo_encerrado', c.id, c.title, 'O prazo da sua campanha encerrou. Envie a prestação de contas no painel do responsável.');
    }
  }
}

export async function coletaPrepareUpload(body, me, { mediaInput, saveMedia }) {
  const out = {};
  if (body.coverDataUrl) {
    const upload = mediaInput(body.coverDataUrl);
    if (!upload || upload.kind !== 'image') fail(400, 'A imagem da campanha precisa ser PNG, JPG, GIF ou WebP.');
    if (upload.bytes.length > 3 * 1024 * 1024) fail(413, 'A imagem da campanha deve ter no máximo 3 MB.');
    await saveMedia(upload.id, upload.bytes, upload.type);
    out.coverId = upload.id;
  }
  if (Array.isArray(body.documents) && body.documents.length) {
    out.documents = [];
    for (const doc of body.documents.slice(0, 6)) {
      if (!doc?.dataUrl) continue;
      const upload = mediaInput(doc.dataUrl);
      if (!upload || (upload.kind !== 'file' && upload.kind !== 'image')) {
        fail(400, 'Envie documentos em PDF, DOC, DOCX, TXT ou imagem (PNG/JPG/WebP).');
      }
      if (upload.bytes.length > 5 * 1024 * 1024) fail(413, 'Cada documento deve ter no máximo 5 MB.');
      await saveMedia(upload.id, upload.bytes, upload.type);
      out.documents.push({
        id: randomUUID(),
        mediaId: upload.id,
        docType: clean(doc.docType || 'comprovante', 40),
        name: clean(doc.name || upload.name || 'documento', 120),
        mime: upload.type,
        uploadedAt: Date.now()
      });
    }
  }
  return out;
}

function publicCampaignCard(state, c) {
  const cats = activeColetaCategories(state);
  const cat = cats.find(x => x.id === c.category);
  const raised = Number(c.ledger?.grossRaised || 0);
  const goal = Number(c.goalAmount || 0);
  const pct = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0;
  const daysLeft = c.deadline ? Math.max(0, Math.ceil((c.deadline - Date.now()) / DAY)) : null;
  const owner = accountByKey(state, c.ownerKey);
  return {
    id: c.id,
    title: c.title,
    category: c.category,
    categoryName: cat?.name || c.category,
    emergencial: !!c.emergencial,
    featured: !!c.featured,
    status: c.status,
    statusLabel: COLETA_STATUS_LABELS[c.status] || c.status,
    objective: c.objective,
    cover: c.coverId ? `/api/media?id=${c.coverId}` : '',
    goalAmount: goal,
    grossRaised: raised,
    pct,
    daysLeft,
    deadline: c.deadline,
    contributionsCount: c.contributionsCount || 0,
    responsibleName: c.responsibleName,
    beneficiaryLabel: c.beneficiaryPrivacy === 'restricted' ? 'Beneficiário protegido por privacidade' : c.beneficiaryName,
    creatorType: c.creatorType || 'pessoa',
    pageId: c.pageId || '',
    onGoalReached: c.onGoalReached || 'continue',
    accountabilityStatus: c.accountability?.status || 'nao_iniciada',
    accountabilityLabel: ACCOUNTABILITY_STATUS_LABELS[c.accountability?.status || 'nao_iniciada'],
    owner: owner ? { key: keyOf(owner), name: owner.name, avatar: owner.avatarUrl || (owner.avatarId ? `/api/media?id=${owner.avatarId}` : '') } : { key: c.ownerKey, name: c.ownerName, avatar: '' },
    createdAt: c.createdAt
  };
}

export function coletaAction(state, me, body, upload = {}, now = Date.now()) {
  ensureColetaConfig(state);
  syncExpiredCampaigns(state, now);
  const act = body.action;
  const myKey = keyOf(me);

  if (act === 'coleta_create') {
    if (!body.acceptedTerms) fail(400, 'É necessário declarar a veracidade das informações e aceitar as regras do Coleta.');
    const cats = activeColetaCategories(state);
    const catId = clean(body.category || '', 40, true, 'categoria');
    const cat = cats.find(x => x.id === catId);
    if (!cat) fail(400, 'Categoria inválida.');

    const title = clean(body.title || '', 120, true, 'título da campanha');
    const objective = clean(body.objective || '', 200, true, 'objetivo da arrecadação');
    const description = cleanBlock(body.description || '', 4000, true, 'descrição completa');
    const goalAmount = Number(body.goalAmount);
    if (!Number.isFinite(goalAmount) || goalAmount < 50 || goalAmount > 5000000) fail(400, 'Informe uma meta financeira entre R$ 50 e R$ 5.000.000.');

    const deadlineTs = body.deadline ? new Date(body.deadline).getTime() : (now + 45 * DAY);
    if (!Number.isFinite(deadlineTs) || deadlineTs <= now) fail(400, 'Informe um prazo futuro válido.');

    const responsibleName = clean(body.responsibleName || me.name, 100, true, 'identificação do responsável');
    const responsibleDoc = clean(body.responsibleDoc || '', 30);
    const beneficiaryName = clean(body.beneficiaryName || '', 120, true, 'identificação do beneficiário');
    const fundsDestination = cleanBlock(body.fundsDestination || '', 1000, true, 'destinação dos recursos');
    const pageId = clean(body.pageId || '', 80);
    if (pageId) {
      const pg = (state.pages || []).find(p => p.id === pageId);
      if (!pg) fail(404, 'Página OPY não encontrada.');
      const isPgMgr = pg.ownerKey === myKey || (pg.roles || []).some(r => r.key === myKey && ['admin', 'editor'].includes(r.role));
      if (!isPgMgr && !isStaff(state, me)) fail(403, 'Você não tem permissão para criar campanha em nome desta Página OPY.');
    }

    // Regra §4.1 e §9: Toda campanha entra como pendente_aprovacao. Nenhuma campanha é publicada automaticamente.
    const campaign = {
      id: randomUUID(),
      title,
      category: catId,
      emergencial: !!(body.emergencial || cat.emergencial),
      objective,
      description,
      goalAmount: Number(goalAmount.toFixed(2)),
      deadline: deadlineTs,
      coverId: upload.coverId || '',
      videoUrl: clean(body.videoUrl || '', 240),
      creatorType: clean(body.creatorType || 'pessoa', 30),
      pageId,
      communityId: clean(body.communityId || '', 80),
      ownerKey: myKey,
      ownerName: me.name,
      responsibleName,
      responsibleDoc,
      beneficiaryName,
      beneficiaryPrivacy: body.beneficiaryPrivacy === 'restricted' ? 'restricted' : 'public',
      fundsDestination,
      additionalInfo: cleanBlock(body.additionalInfo || '', 1000),
      onGoalReached: body.onGoalReached === 'close_early' ? 'close_early' : 'continue',
      documents: upload.documents || [],
      status: 'pendente_aprovacao',
      featured: false,
      contributionsCount: 0,
      updates: [],
      ledger: {
        grossRaised: 0,
        totalFees: 0,
        netAvailable: 0,
        transferredAmount: 0,
        pendingPayoutAmount: 0,
        refundedAmount: 0,
        availableBalance: 0,
        movements: []
      },
      accountability: {
        status: 'nao_iniciada',
        documents: [],
        history: []
      },
      createdAt: now,
      updatedAt: now
    };
    state.coletas.push(campaign);
    pushColetaNotice(state, myKey, 'coleta_enviada', campaign.id, campaign.title, 'Sua campanha foi registrada e aguarda aprovação na Maloca dos Caciques.');
    return { ok: true, campaignId: campaign.id, status: campaign.status };
  }

  if (act === 'coleta_edit') {
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    if (c.ownerKey !== myKey && !isStaff(state, me)) fail(403, 'Sem permissão para editar esta campanha.');
    if (['encerrada', 'cancelada', 'reprovada'].includes(c.status)) fail(400, 'Campanhas encerradas ou reprovadas não podem ser editadas.');

    if (body.title !== undefined) c.title = clean(body.title, 120, true, 'título');
    if (body.objective !== undefined) c.objective = clean(body.objective, 200, true, 'objetivo');
    if (body.description !== undefined) c.description = cleanBlock(body.description, 4000, true, 'descrição');
    if (body.fundsDestination !== undefined) c.fundsDestination = cleanBlock(body.fundsDestination, 1000, true, 'destinação');
    if (body.additionalInfo !== undefined) c.additionalInfo = cleanBlock(body.additionalInfo, 1000);
    if (body.videoUrl !== undefined) c.videoUrl = clean(body.videoUrl, 240);
    if (upload.coverId) c.coverId = upload.coverId;
    if (upload.documents?.length) c.documents = [...(c.documents || []), ...upload.documents];
    if (c.status === 'necessita_correcao') c.status = 'pendente_aprovacao';
    c.updatedAt = now;
    return { ok: true, status: c.status };
  }

  if (act === 'coleta_update_post') {
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    if (c.ownerKey !== myKey) fail(403, 'Apenas o responsável pode publicar atualizações.');
    const text = cleanBlock(body.text || '', 2000, true, 'texto da atualização');
    c.updates ||= [];
    c.updates.push({ id: randomUUID(), text, at: now, byName: me.name });
    c.updatedAt = now;
    return { ok: true };
  }

  if (act === 'coleta_contribute') {
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    if (c.status !== 'aprovada') fail(400, 'Esta campanha não está aberta para contribuições no momento.');
    if (c.deadline && c.deadline < now) fail(400, 'O prazo desta campanha já encerrou.');

    const cfg = ensureColetaConfig(state).payment;
    const method = body.method === 'transfer_manual'
      ? 'transfer_manual'
      : (body.method === 'international' ? 'international' : (body.method === 'cartao' ? 'cartao' : 'pix'));
    if (method === 'pix' && !cfg.pixEnabled) fail(400, 'Pagamentos por PIX estão temporariamente desativados.');
    if (method === 'transfer_manual' && cfg.bankTransferEnabled === false) fail(400, 'Pagamentos por transferência bancária estão temporariamente desativados.');
    if (method === 'international' && cfg.internationalEnabled === false) fail(400, 'Doações internacionais estão temporariamente desativadas.');
    if (method === 'cartao' && !cfg.creditCardEnabled) fail(400, 'Pagamentos por cartão de crédito estão temporariamente desativados.');

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < (cfg.minAmount || 5) || amount > (cfg.maxAmount || 50000)) {
      fail(400, `Informe um valor entre R$ ${cfg.minAmount || 5} e R$ ${cfg.maxAmount || 50000}.`);
    }

    // §14 Proteção contra contribuições duplicadas (mesmo usuário, mesma campanha, mesmo valor em < 15 segundos ou mesma idempotencyKey)
    const idemp = clean(body.idempotencyKey || '', 80);
    if (idemp && state.coletaContributions.some(x => x.idempotencyKey === idemp)) {
      fail(409, 'Contribuição duplicada detectada.');
    }
    const recentDup = state.coletaContributions.find(x =>
      x.campaignId === c.id &&
      x.contributorKey === myKey &&
      x.amount === amount &&
      (now - x.createdAt) < 15000
    );
    if (recentDup) fail(409, 'Aguarde alguns segundos antes de enviar outra contribuição idêntica.');

    // Etnias Pagamentos 2.0 (§3.2, §17.3): Coleta solicita cobrança ao núcleo financeiro central;
    // confirmação depende exclusivamente da conferência bancária na Maloca dos Caciques.
    const contribId = randomUUID();
    const beneficiaryId = String(c.ownerKey || '').replace(/^id:/, '');
    const payRes = createPayment({
      baseDir: localDataDir(),
      state,
      userId: me.id,
      beneficiaryId,
      module: 'coleta',
      referenceId: contribId,
      amountCents: Math.round(amount * 100),
      paymentMethod: method === 'transfer_manual' ? 'transfer_manual' : (method === 'international' ? 'international' : 'pix'),
      description: `Coleta · ${c.title}`,
      metadata: { campaignId: c.id, contribId, anonymous: !!body.anonymous },
      idempotencyKey: idemp || undefined,
      now
    });
    const centralPay = payRes.payment;
    const feeAmount = Number((centralPay.commissionAmount / 100).toFixed(2));
    const netAmount = Number((centralPay.netAmount / 100).toFixed(2));
    const installments = 1;

    const contrib = {
      id: contribId,
      txId: centralPay.transactionCode,
      paymentId: centralPay.id,
      idempotencyKey: idemp,
      campaignId: c.id,
      campaignTitle: c.title,
      contributorKey: myKey,
      contributorName: me.name,
      anonymous: !!body.anonymous,
      message: clean(body.message || '', 280),
      method: method === 'transfer_manual' ? 'transfer_manual' : (method === 'international' ? 'international' : 'pix'),
      installments,
      amount: Number(amount.toFixed(2)),
      feeAmount,
      netAmount,
      receivingAccount: centralPay.pix?.pixKey || cfg.account.pixKey,
      environment: cfg.environment,
      status: 'pendente',
      pixCode: centralPay.pix?.payload || '',
      refunded: false,
      createdAt: now,
      confirmedAt: 0
    };
    state.coletaContributions.push(contrib);

    return {
      ok: true,
      payment: centralPay,
      contributionId: contrib.id,
      txId: contrib.txId,
      status: contrib.status,
      pixCode: contrib.pixCode,
      amount: contrib.amount,
      campaignStatus: c.status
    };
  }

  if (act === 'coleta_confirm_payment') {
    // Regra §17.3 / §17.7: módulos de origem não podem confirmar pagamentos por conta própria.
    fail(403, 'A confirmação de pagamento é exclusiva do núcleo Etnias Pagamentos na Maloca dos Caciques após conferência do extrato bancário.');
  }

  if (act === 'coleta_request_payout') {
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    if (c.ownerKey !== myKey) fail(403, 'Apenas o responsável pela campanha pode solicitar repasse.');
    if (['reprovada', 'complementacao'].includes(c.accountability?.status)) {
      fail(400, 'Repasses bloqueados até a regularização da prestação de contas.');
    }
    const amount = Number(body.amount);
    const maxAvail = Number(c.ledger?.availableBalance || 0) - Number(c.ledger?.pendingPayoutAmount || 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > maxAvail + 0.001) {
      fail(400, `Valor inválido. Saldo disponível para solicitação: R$ ${Math.max(0, maxAvail).toFixed(2)}.`);
    }
    const destinationInfo = clean(body.destinationInfo || '', 200, true, 'dados de destino do beneficiário');
    const payout = {
      id: randomUUID(),
      campaignId: c.id,
      campaignTitle: c.title,
      requesterKey: myKey,
      requesterName: me.name,
      beneficiaryName: c.beneficiaryName,
      amount: Number(amount.toFixed(2)),
      destinationInfo,
      status: 'pendente',
      requestedAt: now
    };
    state.coletaPayouts.push(payout);
    c.ledger.pendingPayoutAmount = Number(((c.ledger.pendingPayoutAmount || 0) + payout.amount).toFixed(2));
    return { ok: true, payoutId: payout.id };
  }

  if (act === 'coleta_submit_accountability') {
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    if (c.ownerKey !== myKey) fail(403, 'Apenas o responsável pode enviar a prestação de contas.');
    const amountUsed = Number(body.amountUsed);
    if (!Number.isFinite(amountUsed) || amountUsed < 0) fail(400, 'Informe o valor utilizado.');
    const usagePurpose = cleanBlock(body.usagePurpose || '', 2000, true, 'finalidade da utilização');
    const expensesSummary = cleanBlock(body.expensesSummary || '', 3000, true, 'despesas realizadas');
    const remainingBalance = Number(body.remainingBalance ?? Math.max(0, (c.ledger?.netAvailable || 0) - amountUsed));

    c.accountability ||= { documents: [], history: [] };
    c.accountability.amountRaised = Number(c.ledger?.grossRaised || 0);
    c.accountability.amountReceived = Number(c.ledger?.transferredAmount || 0);
    c.accountability.amountUsed = Number(amountUsed.toFixed(2));
    c.accountability.usagePurpose = usagePurpose;
    c.accountability.expensesSummary = expensesSummary;
    c.accountability.remainingBalance = Number(Math.max(0, remainingBalance).toFixed(2));
    c.accountability.unusedReturned = !!body.unusedReturned;
    c.accountability.status = 'em_analise';
    c.accountability.submittedAt = now;
    if (upload.documents?.length) {
      c.accountability.documents = [...(c.accountability.documents || []), ...upload.documents];
    }
    c.accountability.history.push({ at: now, by: myKey, byName: me.name, decision: 'submitted', note: 'Prestação de contas enviada para análise' });
    return { ok: true, accountabilityStatus: c.accountability.status };
  }

  if (act === 'coleta_request_refund') {
    const contrib = state.coletaContributions.find(x => x.id === body.contributionId);
    if (!contrib) fail(404, 'Contribuição não encontrada.');
    if (contrib.contributorKey !== myKey && !isStaff(state, me)) fail(403, 'Sem permissão.');
    if (contrib.refunded) fail(409, 'Esta contribuição já foi estornada.');
    if (state.coletaRefunds.some(r => r.contributionId === contrib.id && r.status === 'solicitado')) {
      fail(409, 'Já existe uma solicitação de estorno em aberto para esta contribuição.');
    }
    const reason = clean(body.reason || '', 400, true, 'motivo da solicitação');
    const refund = {
      id: randomUUID(),
      contributionId: contrib.id,
      campaignId: contrib.campaignId,
      campaignTitle: contrib.campaignTitle,
      requesterKey: myKey,
      requesterName: me.name,
      amount: contrib.amount,
      reason,
      status: 'solicitado',
      requestedAt: now
    };
    state.coletaRefunds.push(refund);
    return { ok: true, refundId: refund.id };
  }

  if (act === 'coleta_report') {
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    const reason = clean(body.reason || '', 500, true, 'motivo da denúncia');
    state.coletaReports.push({
      id: randomUUID(),
      campaignId: c.id,
      campaignTitle: c.title,
      reporterKey: myKey,
      reporterName: me.name,
      reason,
      status: 'aberta',
      createdAt: now
    });
    return { ok: true };
  }

  if (act === 'coleta_notice_read') {
    for (const n of state.coletaNotices || []) {
      if (n.toKey === myKey && (!body.noticeId || n.id === body.noticeId)) n.read = true;
    }
    return { ok: true };
  }

  fail(400, 'Ação desconhecida no Coleta.');
}

function applyConfirmedContribution(state, c, contrib, now) {
  c.contributionsCount = (c.contributionsCount || 0) + 1;
  c.ledger.grossRaised = Number(((c.ledger.grossRaised || 0) + contrib.amount).toFixed(2));
  c.ledger.totalFees = Number(((c.ledger.totalFees || 0) + contrib.feeAmount).toFixed(2));
  c.ledger.netAvailable = Number(((c.ledger.netAvailable || 0) + contrib.netAmount).toFixed(2));
  c.ledger.availableBalance = Number(((c.ledger.availableBalance || 0) + contrib.netAmount).toFixed(2));
  c.ledger.movements ||= [];
  c.ledger.movements.push({
    id: randomUUID(),
    type: 'contribuicao',
    amount: contrib.netAmount,
    gross: contrib.amount,
    fee: contrib.feeAmount,
    at: now,
    ref: contrib.txId,
    note: `Contribuição via ${contrib.method.toUpperCase()} (${contrib.anonymous ? 'Anônimo' : contrib.contributorName})`
  });

  pushColetaNotice(state, c.ownerKey, 'coleta_contribuicao', c.id, c.title, `Nova contribuição de R$ ${contrib.amount.toFixed(2)} confirmada!`);
  pushColetaNotice(state, contrib.contributorKey, 'coleta_pagamento_confirmado', c.id, c.title, `Sua contribuição de R$ ${contrib.amount.toFixed(2)} (${contrib.txId}) foi confirmada.`);

  if (c.goalAmount > 0 && c.ledger.grossRaised >= c.goalAmount) {
    if (c.onGoalReached === 'close_early' && c.status === 'aprovada') {
      c.status = 'concluida';
      c.closedAt = now;
      c.closedReason = 'meta_atingida';
      pushColetaNotice(state, c.ownerKey, 'coleta_meta_atingida', c.id, c.title, 'Parabéns! Sua campanha atingiu 100% da meta e foi concluída.');
    } else {
      pushColetaNotice(state, c.ownerKey, 'coleta_meta_atingida', c.id, c.title, 'Parabéns! Sua campanha atingiu 100% da meta!');
    }
  }
}

export function coletaHomeView(state, me, params = new URLSearchParams()) {
  const cfg = ensureColetaConfig(state);
  syncExpiredCampaigns(state);
  const q = plain(params.get('q') || '');
  const cat = String(params.get('categoria') || '');
  const filter = String(params.get('filtro') || '');

  const pub = (state.coletas || []).filter(isColetaPublic);
  const match = c => {
    if (cat && c.category !== cat) return false;
    if (filter === 'emergencial' && !c.emergencial) return false;
    if (filter === 'destaque' && !c.featured) return false;
    if (q && !plain(`${c.title} ${c.objective} ${c.description} ${c.responsibleName} ${c.beneficiaryName}`).includes(q)) return false;
    return true;
  };
  const cards = pub.filter(match).map(c => publicCampaignCard(state, c));

  return {
    categories: activeColetaCategories(state),
    paymentInfo: {
      pixEnabled: !!cfg.payment.pixEnabled,
      creditCardEnabled: !!cfg.payment.creditCardEnabled,
      maxInstallments: cfg.payment.maxInstallments || 6,
      minAmount: cfg.payment.minAmount || 5,
      maxAmount: cfg.payment.maxAmount || 50000,
      environment: cfg.payment.environment || 'sandbox',
      officialHolder: cfg.payment.account?.holderName || 'Etnias.site'
    },
    featured: cards.filter(c => c.featured),
    emergencial: cards.filter(c => c.emergencial),
    nearGoal: cards.filter(c => c.pct >= 70 && c.pct < 100),
    recent: cards.slice().sort((a, b) => b.createdAt - a.createdAt),
    inProgress: cards,
    total: cards.length
  };
}

export function coletaDetailView(state, me, id) {
  ensureColetaConfig(state);
  syncExpiredCampaigns(state);
  const c = (state.coletas || []).find(x => x.id === id);
  if (!c) fail(404, 'Campanha não encontrada.');
  const myKey = keyOf(me);
  const own = c.ownerKey === myKey;
  const staff = isStaff(state, me);
  if (!isColetaPublic(c) && !own && !staff && !['concluida', 'encerrada'].includes(c.status)) {
    fail(403, 'Esta campanha ainda está em análise ou não está disponível publicamente.');
  }

  const card = publicCampaignCard(state, c);
  const contribs = (state.coletaContributions || [])
    .filter(x => x.campaignId === c.id && x.status === 'confirmado' && !x.refunded)
    .slice(-50)
    .reverse()
    .map(x => ({
      id: x.id,
      txId: x.txId,
      donorName: x.anonymous ? 'Apoiador anônimo' : x.contributorName,
      anonymous: !!x.anonymous,
      amount: x.amount,
      method: x.method,
      message: x.message || '',
      at: x.confirmedAt || x.createdAt
    }));

  const publicAccountability = c.accountability && c.accountability.status !== 'nao_iniciada' ? {
    status: c.accountability.status,
    statusLabel: ACCOUNTABILITY_STATUS_LABELS[c.accountability.status] || c.accountability.status,
    amountRaised: c.accountability.amountRaised || 0,
    amountReceived: c.accountability.amountReceived || 0,
    amountUsed: c.accountability.amountUsed || 0,
    usagePurpose: c.accountability.usagePurpose || '',
    expensesSummary: c.accountability.expensesSummary || '',
    remainingBalance: c.accountability.remainingBalance || 0,
    unusedReturned: !!c.accountability.unusedReturned,
    submittedAt: c.accountability.submittedAt || 0,
    reviewNote: c.accountability.reviewNote || ''
  } : null;

  const cfg = ensureColetaConfig(state).payment;
  return {
    campaign: {
      ...card,
      description: c.description,
      fundsDestination: c.fundsDestination,
      additionalInfo: c.additionalInfo || '',
      videoUrl: c.videoUrl || '',
      beneficiaryName: c.beneficiaryPrivacy === 'restricted' && !own && !staff ? 'Beneficiário protegido por privacidade' : c.beneficiaryName,
      beneficiaryPrivacy: c.beneficiaryPrivacy || 'public',
      correctionNote: own || staff ? (c.correctionNote || '') : '',
      decisionReason: own || staff ? (c.decisionReason || '') : '',
      updates: (c.updates || []).slice().reverse(),
      accountability: publicAccountability,
      ...(own || staff ? {
        ledger: c.ledger,
        payouts: (state.coletaPayouts || []).filter(p => p.campaignId === c.id).reverse(),
        documents: (c.documents || []).map(d => ({ ...d, url: `/api/media?id=${d.mediaId}` })),
        accountabilityDocuments: (c.accountability?.documents || []).map(d => ({ ...d, url: `/api/media?id=${d.mediaId}` }))
      } : {})
    },
    contributions: contribs,
    paymentInfo: {
      pixEnabled: !!cfg.pixEnabled,
      creditCardEnabled: !!cfg.creditCardEnabled,
      maxInstallments: cfg.maxInstallments || 6,
      minAmount: cfg.minAmount || 5,
      maxAmount: cfg.maxAmount || 50000,
      environment: cfg.environment || 'sandbox'
    },
    own,
    staff
  };
}

export function coletaPortalView(state, me) {
  ensureColetaConfig(state);
  syncExpiredCampaigns(state);
  const myKey = keyOf(me);
  const myCampaigns = (state.coletas || []).filter(c => c.ownerKey === myKey).map(c => ({
    ...publicCampaignCard(state, c),
    ledger: c.ledger,
    correctionNote: c.correctionNote || '',
    decisionReason: c.decisionReason || ''
  }));
  const myContributions = (state.coletaContributions || []).filter(x => x.contributorKey === myKey).slice().reverse();
  const myPayouts = (state.coletaPayouts || []).filter(p => p.requesterKey === myKey).slice().reverse();
  const myNotices = (state.coletaNotices || []).filter(n => n.toKey === myKey).slice(-40).reverse();
  return { myCampaigns, myContributions, myPayouts, myNotices };
}

export function coletaMedia(state, account, id) {
  for (const c of state.coletas || []) {
    const allDocs = [...(c.documents || []), ...(c.accountability?.documents || [])];
    if (allDocs.some(d => d.mediaId === id)) {
      if (!account) return { forbidden: true };
      const myKey = keyOf(account);
      if (c.ownerKey === myKey || isStaff(state, account)) return { privateNoStore: true };
      return { forbidden: true };
    }
  }
  return null;
}

export function coletaMaracaItems(state, me) {
  const myKey = keyOf(me);
  return (state.coletaNotices || [])
    .filter(n => n.toKey === myKey)
    .slice(-15)
    .map(n => ({
      id: `coleta-${n.id}`,
      kind: n.type || 'coleta',
      type: n.type || 'coleta',
      createdAt: n.at || Date.now(),
      at: n.at,
      read: !!n.read,
      text: `${n.title}: ${n.message}`,
      href: `/coletas/?c=${encodeURIComponent(n.campaignId)}`
    }));
}

export function searchColeta(state, me, q) {
  const term = plain(q);
  if (!term) return [];
  return (state.coletas || [])
    .filter(c => isColetaPublic(c) && plain(`${c.title} ${c.objective} ${c.responsibleName} ${c.category}`).includes(term))
    .slice(0, 12)
    .map(c => publicCampaignCard(state, c));
}

export function coletasForPage(state, pageId) {
  return (state.coletas || [])
    .filter(c => c.pageId === pageId && isColetaPublic(c))
    .map(c => publicCampaignCard(state, c));
}

export function deleteColetasOfPage(state, pageId) {
  for (const c of state.coletas || []) {
    if (c.pageId === pageId && c.status === 'aprovada') {
      c.status = 'encerrada';
      c.closedReason = 'pagina_removida';
    }
  }
}
