// Planos (recuperados do Etnias 1.0) e verificação de perfil (missão "Conta e experiência", P2 e P4).
// O catálogo vem de planos.json; quem tinha plano no 1.0 vem de legado-planos.json (gerado do banco recuperado,
// fora do Git). Contratar só abre com OPY_PLANS_OPEN=1 (preço, moeda e meio de pagamento aprovados); confirmar um
// pagamento é ação de administração e só existe em modo de teste (OPY_PAYMENTS_TEST=1) ou com transferência manual
// aprovada (OPY_PLANS_MANUAL_PAYMENTS=1). Plano e verificação são independentes: plano nunca dá selo.
import { readFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createPayment } from './payments.mjs';
import { localDataDir } from './store.mjs';

const here = new URL('.', import.meta.url);
export const catalog = JSON.parse(readFileSync(new URL('planos.json', here), 'utf8'));
const legacyFile = new URL('legado-planos.json', here);
const legacyPlans = existsSync(legacyFile) ? new Map(JSON.parse(readFileSync(legacyFile, 'utf8')).assinantes.map(a => [a.legacyId, a])) : new Map();
const DAY = 864e5;
const PERIOD_DAYS = { mes: 30, ano: 365 };
export const planActions = ['plan_request', 'plan_request_cancel', 'plan_redeem_points', 'verification_request', 'verification_cancel'];

function fail(status, message) { throw Object.assign(new Error(message), { status }); }
const planById = id => catalog.planos.find(p => p.id === id);
const flag = (env, name) => String(env[name] || '') === '1';
export const plansOpen = env => flag(env, 'OPY_PLANS_OPEN');
export const testPayments = env => flag(env, 'OPY_PAYMENTS_TEST');
const untilOf = (plan, since) => plan.periodo === 'vitalicio' ? null : since + (PERIOD_DAYS[plan.periodo] || 30) * DAY;

// Plano vigente: o contratado na 2.0 (account.plan) ou o herdado do 1.0, pela regra do 1.0 (mensal = 30 dias; VIP vitalício).
export function planOf(account, now = Date.now()) {
  let source = null;
  if (account?.plan?.id) source = { ...account.plan };
  else if (account?.legacyId && legacyPlans.has(account.legacyId)) { const l = legacyPlans.get(account.legacyId); const p = planById(l.plan); if (p) source = { id: p.id, since: l.since, until: untilOf(p, l.since), source: 'legado' }; }
  if (!source) return { id: 'gratuito', nome: 'Gratuito', ativo: false, impulsosPublicacoes: 0, destaque: false };
  const p = planById(source.id); if (!p) return { id: 'gratuito', nome: 'Gratuito', ativo: false, impulsosPublicacoes: 0, destaque: false };
  const ativo = !source.until || source.until > now;
  return { id: p.id, nome: p.nome, cor: p.cor, since: source.since, until: source.until || null, origem: source.source, ativo, impulsosPublicacoes: ativo ? p.impulsosPublicacoes : 0, destaque: ativo };
}
// Selo público do plano (só plano ativo); o detalhe fica nas configurações da própria pessoa.
export const planBadge = account => { const p = planOf(account); return p.ativo ? { id: p.id, nome: p.nome, cor: p.cor } : null; };

export function plansView(state, account, env = process.env, now = Date.now()) {
  const mine = r => r.userId === account.id;
  return {
    current: planOf(account, now),
    contratacaoAberta: plansOpen(env),
    pagamentoTeste: testPayments(env),
    planos: catalog.planos.map(p => ({ id: p.id, nome: p.nome, cor: p.cor, periodo: p.periodo, impulsosPublicacoes: p.impulsosPublicacoes, ...(plansOpen(env) ? { preco: p.precoLegado, moeda: catalog.moedaLegado } : {}) })),
    beneficios: catalog.beneficiosNa2,
    pedidos: (state.planRequests || []).filter(mine).sort((a, b) => b.createdAt - a.createdAt).slice(0, 20).map(r => ({ id: r.id, planId: r.planId, nome: planById(r.planId)?.nome || r.planId, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt || 0, note: r.note || '', teste: !!r.test })),
    gamificacao: userGamificationView(state, account, true, now),
    verificacao: {
      verificado: !!account.verified,
      celularVerificado: !!account.phoneVerifiedAt,
      pedidos: (state.verificationRequests || []).filter(mine).sort((a, b) => b.createdAt - a.createdAt).slice(0, 5).map(r => ({ id: r.id, status: r.status, createdAt: r.createdAt, decidedAt: r.decidedAt || 0, motivo: r.reason || '' }))
    }
  };
}

export function planAction(state, account, body, env = process.env, now = Date.now()) {
  switch (body.action) {
    case 'plan_request': {
      if (!plansOpen(env)) fail(409, 'A contratação de planos ainda não está aberta. Os valores e a forma de pagamento estão em definição.');
      const plan = planById(body.planId); if (!plan) fail(400, 'Escolha um plano.');
      state.planRequests ||= [];
      if (state.planRequests.some(r => r.userId === account.id && r.status === 'aguardando_pagamento')) fail(409, 'Você já tem um pedido de plano aguardando pagamento.');
      const current = planOf(account, now); if (current.ativo && current.id === plan.id) fail(409, 'Este já é o seu plano.');
      const reqId = randomUUID();
      const priceCents = Math.max(100, Math.round((Number(plan.precoLegado) || 19.9) * 100));
      let centralPay = null;
      try {
        centralPay = createPayment({
          baseDir: localDataDir(),
          state,
          userId: account.id,
          beneficiaryId: '',
          module: 'servicos',
          referenceId: reqId,
          amountCents: priceCents,
          paymentMethod: 'pix',
          description: `Serviços Etnias · Plano ${plan.nome}`,
          metadata: { planId: plan.id, requestId: reqId, periodo: plan.periodo },
          now
        }).payment;
      } catch {}
      state.planRequests.push({
        id: reqId,
        userId: account.id,
        planId: plan.id,
        periodDays: PERIOD_DAYS[plan.periodo] || 30,
        lifetime: plan.periodo === 'vitalicio',
        paymentId: centralPay?.id || '',
        transactionCode: centralPay?.transactionCode || '',
        status: 'aguardando_pagamento',
        createdAt: now,
        test: testPayments(env)
      });
      return { payment: centralPay };
    }
    case 'plan_request_cancel': {
      const r = (state.planRequests || []).find(x => x.id === body.requestId && x.userId === account.id);
      if (!r) fail(404, 'Pedido não encontrado.');
      if (r.status !== 'aguardando_pagamento') fail(409, 'Só dá para cancelar um pedido que ainda aguarda pagamento.');
      r.status = 'cancelado'; r.decidedAt = now; return {};
    }
    case 'plan_redeem_points': {
      return redeemPlanWithPoints(state, account, body.planId, now);
    }
    case 'verification_request': {
      if (account.verified) fail(409, 'Seu perfil já é verificado.');
      state.verificationRequests ||= [];
      if (state.verificationRequests.some(r => r.userId === account.id && r.status === 'pendente')) fail(409, 'Você já tem um pedido de verificação em análise.');
      const message = String(body.message || '').trim().slice(0, 600);
      if (message.length < 20) fail(400, 'Conte em poucas linhas quem você é e por que o perfil deve ser verificado (mínimo de 20 caracteres).');
      const link = String(body.link || '').trim().slice(0, 300);
      if (link) { let ok = false; try { ok = ['https:', 'http:'].includes(new URL(link).protocol); } catch { } if (!ok) fail(400, 'O link precisa começar com https://'); }
      state.verificationRequests.push({ id: randomUUID(), userId: account.id, message, link, status: 'pendente', createdAt: now });
      return {};
    }
    case 'verification_cancel': {
      const r = (state.verificationRequests || []).find(x => x.userId === account.id && x.status === 'pendente');
      if (!r) fail(404, 'Não há pedido em análise.');
      r.status = 'cancelado'; r.decidedAt = now; return {};
    }
  }
  fail(400, 'Ação de plano desconhecida.');
}

export const planAdminActions = ['admin_plan_config_save', 'admin_plan_item_save', 'admin_boost_stop', 'admin_gamification_save'];
const DEFAULT_ICONS = { star: '⭐', hot: '🔥', ultima: '⚡', vip: '🚀' };

const DEFAULT_MISSIONS = [
  { id: 'jogar', label: 'Jogar 1 partida (Tupan ou TURIWARA)', pontos: 25, limiteDia: 2, ativo: true },
  { id: 'publicar_foto', label: 'Fazer uma publicação (foto, vídeo ou relato)', pontos: 20, limiteDia: 2, ativo: true },
  { id: 'curtir', label: 'Curtir foto, vídeo ou publicação', pontos: 5, limiteDia: 5, ativo: true },
  { id: 'visitar_pagina', label: 'Curtir ou acessar uma Página', pontos: 10, limiteDia: 3, ativo: true },
  { id: 'compartilhar_pagina', label: 'Compartilhar uma Página', pontos: 15, limiteDia: 2, ativo: true },
  { id: 'divulgar_produto', label: 'Compartilhar produto do Mercado no perfil', pontos: 20, limiteDia: 2, ativo: true },
  { id: 'compartilhar', label: 'Compartilhar postagem / fazer repost', pontos: 15, limiteDia: 3, ativo: true },
  { id: 'visualizar_story', label: 'Visualizar Stories', pontos: 5, limiteDia: 5, ativo: true },
  { id: 'comentar', label: 'Comentar em uma publicação', pontos: 10, limiteDia: 3, ativo: true },
  { id: 'guardiao', label: 'Registrar ponto, trilha ou árvore no Guardião', pontos: 30, limiteDia: 2, ativo: true }
];

const DEFAULT_REDEEM = { star: 300, hot: 600, ultima: 1800, vip: 5000 };

export function effectiveGamification(state) {
  const g = state.plansConfig?.gamificacao || {};
  const savedM = Array.isArray(g.missoes) ? new Map(g.missoes.map(m => [m.id, m])) : new Map();
  const missoes = DEFAULT_MISSIONS.map(dm => {
    const ov = savedM.get(dm.id) || {};
    return {
      id: dm.id,
      label: String(ov.label || dm.label).slice(0, 80),
      pontos: Number.isFinite(Number(ov.pontos)) ? Math.max(0, Math.min(1000, Math.floor(Number(ov.pontos)))) : dm.pontos,
      limiteDia: Number.isFinite(Number(ov.limiteDia)) ? Math.max(1, Math.min(50, Math.floor(Number(ov.limiteDia)))) : dm.limiteDia,
      ativo: ov.ativo !== false
    };
  });
  const resgatePlanos = {};
  for (const p of catalog.planos) {
    const raw = g.resgatePlanos?.[p.id];
    resgatePlanos[p.id] = Number.isFinite(Number(raw)) ? Math.max(0, Math.min(1000000, Math.floor(Number(raw)))) : (DEFAULT_REDEEM[p.id] ?? 500);
  }
  const custoImpulsoSementes = Number.isFinite(Number(g.custoImpulsoSementes))
    ? Math.max(0, Math.min(100000, Math.floor(Number(g.custoImpulsoSementes))))
    : 100;
  const duracaoImpulsoDias = Number.isFinite(Number(g.duracaoImpulsoDias))
    ? Math.max(1, Math.min(30, Math.floor(Number(g.duracaoImpulsoDias))))
    : 7;
  const duracaoImpulsoHoras = Number.isFinite(Number(g.duracaoImpulsoHoras))
    ? Math.max(1, Math.min(720, Math.floor(Number(g.duracaoImpulsoHoras))))
    : (Number.isFinite(Number(g.duracaoImpulsoDias)) ? duracaoImpulsoDias * 24 : 32);
  return {
    ativo: g.ativo !== false,
    nomeMoeda: String(g.nomeMoeda || 'Sementes').slice(0, 30),
    limiteDiario: Number.isFinite(Number(g.limiteDiario)) ? Math.max(10, Math.min(5000, Math.floor(Number(g.limiteDiario)))) : 150,
    custoImpulsoSementes,
    duracaoImpulsoDias,
    duracaoImpulsoHoras,
    missoes,
    resgatePlanos
  };
}

export function awardMissionPoints(state, userId, missionId, now = Date.now()) {
  if (!userId) return { awarded: 0, balance: 0 };
  const cfg = effectiveGamification(state);
  if (!cfg.ativo) return { awarded: 0, balance: Number(state.userPoints?.[userId]?.saldo || 0) };
  const m = cfg.missoes.find(x => x.id === missionId && x.ativo && x.pontos > 0);
  if (!m) return { awarded: 0, balance: Number(state.userPoints?.[userId]?.saldo || 0) };
  state.userPoints ||= {};
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const rec = state.userPoints[userId] || { saldo: 0, totalGanho: 0, dia: dayKey, ganhoHoje: 0, contagemHoje: {}, historico: [] };
  if (rec.dia !== dayKey) { rec.dia = dayKey; rec.ganhoHoje = 0; rec.contagemHoje = {}; }
  const usedCount = Number(rec.contagemHoje[missionId] || 0);
  if (usedCount >= m.limiteDia || rec.ganhoHoje >= cfg.limiteDiario) {
    state.userPoints[userId] = rec;
    return { awarded: 0, balance: rec.saldo, reason: 'limite_diario' };
  }
  const add = Math.min(m.pontos, cfg.limiteDiario - rec.ganhoHoje);
  rec.saldo += add;
  rec.totalGanho += add;
  rec.ganhoHoje += add;
  rec.contagemHoje[missionId] = usedCount + 1;
  rec.historico = [...(rec.historico || []).slice(-29), { at: now, missionId, label: m.label, pontos: add }];
  state.userPoints[userId] = rec;
  return { awarded: add, balance: rec.saldo };
}

export function redeemPlanWithPoints(state, account, planId, now = Date.now()) {
  const cfg = effectiveGamification(state);
  if (!cfg.ativo) fail(409, 'O sistema de pontos está pausado no momento.');
  const plan = effectivePlans(state).find(p => p.id === planId && p.ativo);
  if (!plan) fail(404, 'Plano não encontrado.');
  const cost = Number(cfg.resgatePlanos[plan.id] || 0);
  if (cost <= 0) fail(409, 'Este plano não está disponível para resgate por pontos.');
  state.userPoints ||= {};
  const rec = state.userPoints[account.id] || { saldo: 0, totalGanho: 0, historico: [] };
  if (rec.saldo < cost) fail(400, `Saldo insuficiente: você tem ${rec.saldo} ${cfg.nomeMoeda} e precisa de ${cost}.`);
  rec.saldo -= cost;
  rec.historico = [...(rec.historico || []).slice(-29), { at: now, missionId: 'resgate', label: `Resgate plano ${plan.nome}`, pontos: -cost }];
  state.userPoints[account.id] = rec;
  account.plan = { id: plan.id, since: now, until: untilOf(plan, now), source: 'pontos' };
  return { saldo: rec.saldo, plan: planOf(account, now) };
}

export function userBadgesOf(state, account, now = Date.now()) {
  if (!account?.id) return [];
  const rec = state.userPoints?.[account.id] || {};
  const hist = Array.isArray(rec.historico) ? rec.historico : [];
  const totalGanho = Number(rec.totalGanho || 0);
  const myPosts = (state.posts || []).filter(p => p.authorId === account.id).length;
  const hasGuardiao = hist.some(h => h.missionId === 'guardiao') || (state.guardiao?.pontos || []).some(p => p.userId === account.id) || (state.guardiao?.vegetacao || []).some(v => v.userId === account.id);
  const hasJogo = hist.some(h => h.missionId === 'jogar');
  const hasMercado = hist.some(h => h.missionId === 'divulgar_produto' || h.missionId === 'compartilhar' || h.missionId === 'compartilhar_pagina');
  const curPlan = planOf(account, now);
  return [
    { id: 'primeira_semente', icone: '🌱', titulo: 'Primeira Semente', desc: 'Começou a acumular pontos na rede', desbloqueada: totalGanho > 0 || myPosts > 0 },
    { id: 'voz_comunidade', icone: '💬', titulo: 'Voz da Comunidade', desc: 'Publicou ou interagiu ativamente no Feed', desbloqueada: myPosts >= 1 || totalGanho >= 50 },
    { id: 'guardiao_ativo', icone: '🌿', titulo: 'Guardião Ativo', desc: 'Registrou ponto, trilha ou planta no Guardião', desbloqueada: hasGuardiao },
    { id: 'jogador_aldeia', icone: '🎮', titulo: 'Jogador da Aldeia', desc: 'Jogou Tupan ou TURIWARA no Etnias', desbloqueada: hasJogo },
    { id: 'apoiador_mercado', icone: '🛍️', titulo: 'Apoiador do Mercado', desc: 'Divulgou produto, página ou publicação', desbloqueada: hasMercado },
    { id: 'membro_destaque', icone: '🏆', titulo: 'Membro Destaque', desc: 'Plano Etnias ativo ou 300+ pontos acumulados', desbloqueada: !!curPlan.ativo || totalGanho >= 300 }
  ];
}

export function userGamificationView(state, account, isOwn = false, now = Date.now()) {
  const cfg = effectiveGamification(state);
  const conquistas = userBadgesOf(state, account, now);
  const rec = state.userPoints?.[account.id] || {};
  const saldo = Number(rec.saldo || 0);
  const totalGanho = Number(rec.totalGanho || 0);
  if (!isOwn) {
    return {
      ativo: cfg.ativo,
      nomeMoeda: cfg.nomeMoeda,
      saldo,
      totalGanho,
      conquistas: conquistas.filter(c => c.desbloqueada)
    };
  }
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const sameDay = rec.dia === dayKey;
  const ganhoHoje = sameDay ? Number(rec.ganhoHoje || 0) : 0;
  const contagemHoje = sameDay ? (rec.contagemHoje || {}) : {};
  const cur = planOf(account, now);
  const planosResgate = effectivePlans(state)
    .filter(p => p.ativo && Number(cfg.resgatePlanos[p.id] || 0) > 0)
    .map(p => {
      const custo = Number(cfg.resgatePlanos[p.id]);
      return {
        id: p.id,
        nome: p.nome,
        cor: p.cor,
        icone: p.icone,
        periodo: p.periodo,
        custo,
        faltam: Math.max(0, custo - saldo),
        podeResgatar: cfg.ativo && saldo >= custo && !(cur.ativo && cur.id === p.id),
        atual: !!(cur.ativo && cur.id === p.id)
      };
    });
  return {
    ativo: cfg.ativo,
    nomeMoeda: cfg.nomeMoeda,
    saldo,
    totalGanho,
    ganhoHoje,
    limiteDiario: cfg.limiteDiario,
    missoes: cfg.missoes.filter(m => m.ativo).map(m => ({ ...m, feitoHoje: Number(contagemHoje[m.id] || 0) })),
    planosResgate,
    conquistas,
    historico: (rec.historico || []).slice(-12).reverse()
  };
}

export function effectivePlansConfig(state, env = process.env) {
  const cfg = state.plansConfig || {};
  return {
    aberto: typeof cfg.aberto === 'boolean' ? cfg.aberto : plansOpen(env),
    modoTeste: typeof cfg.modoTeste === 'boolean' ? cfg.modoTeste : (testPayments(env) || true),
    moeda: ['BRL', 'USD'].includes(cfg.moeda) ? cfg.moeda : 'BRL',
    cocarImpulsoLivre: cfg.cocarImpulsoLivre !== false,
    metodos: {
      pix: cfg.metodos?.pix !== false,
      transferencia: cfg.metodos?.transferencia !== false,
      cartao: !!cfg.metodos?.cartao
    },
    chavePix: String(cfg.chavePix || ''),
    instrucoes: String(cfg.instrucoes || 'Escolha o plano, realize o pagamento via Pix ou envie o comprovante para ativação.')
  };
}

export function effectivePlans(state) {
  const overrides = state.plansConfig?.planos || {};
  return catalog.planos.map(p => {
    const ov = overrides[p.id] || {};
    const ben = p.beneficiosLegado || {};
    return {
      id: p.id,
      nome: String(ov.nome || p.nome),
      cor: /^#[0-9a-fA-F]{6}$/.test(ov.cor || '') ? ov.cor : p.cor,
      icone: String(ov.icone || DEFAULT_ICONS[p.id] || '✨'),
      preco: Number.isFinite(Number(ov.preco)) ? Number(ov.preco) : Number(p.precoLegado || 0),
      periodo: ['semana', 'mes', 'ano', 'vitalicio'].includes(ov.periodo) ? ov.periodo : p.periodo,
      impulsosPublicacoes: Number.isFinite(Number(ov.impulsosPublicacoes)) ? Math.max(0, Math.floor(Number(ov.impulsosPublicacoes))) : (p.impulsosPublicacoes || 0),
      impulsosPaginas: Number.isFinite(Number(ov.impulsosPaginas)) ? Math.max(0, Math.floor(Number(ov.impulsosPaginas))) : (p.impulsosPaginas || 0),
      descontoPct: Number.isFinite(Number(ov.descontoPct)) ? Math.max(0, Math.min(100, Math.floor(Number(ov.descontoPct)))) : (p.descontoPct || 0),
      membroDestaque: typeof ov.membroDestaque === 'boolean' ? ov.membroDestaque : !!ben.membroDestaque,
      visitantesPerfil: typeof ov.visitantesPerfil === 'boolean' ? ov.visitantesPerfil : !!ben.visitantesPerfil,
      ocultarVistoPorUltimo: typeof ov.ocultarVistoPorUltimo === 'boolean' ? ov.ocultarVistoPorUltimo : !!ben.ocultarVistoPorUltimo,
      seloVerificado: typeof ov.seloVerificado === 'boolean' ? ov.seloVerificado : false,
      ativo: ov.ativo !== false
    };
  });
}

export function adminPlansView(state, env = process.env) {
  const cfg = effectivePlansConfig(state, env);
  const accById = new Map((state.accounts || []).map(a => [a.id, a]));
  const postById = new Map((state.posts || []).map(p => [p.id, p]));
  const origemOf = b => b.origem || (b.kind === 'cocar' ? 'Cocar' : b.kind === 'sementes' ? 'Sementes' : b.kind === 'plano' ? 'Plano' : 'Campanha');
  const mapBoost = b => {
    const a = accById.get(b.userId);
    const p = postById.get(b.postId);
    return {
      id: b.id,
      postId: b.postId,
      userId: b.userId,
      kind: b.kind,
      origem: origemOf(b),
      status: b.status,
      authorName: a?.name || 'Membro',
      authorVerified: !!a?.verified,
      excerpt: p ? ((p.text || '').slice(0, 90) || 'Publicação com mídia') : 'Publicação removida',
      sementesGastas: Number(b.sementesGastas || 0),
      alcance: Object.keys(b.views || {}).length,
      visualizacoes: b.impressions || 0,
      startAt: b.startAt || b.createdAt || 0,
      endAt: b.endAt || 0,
      endedAt: b.endedAt || 0,
      endReason: b.endReason || ''
    };
  };
  const ativos = (state.boosts || [])
    .filter(b => b.status === 'ativo')
    .sort((a, b) => (b.startAt || b.createdAt || 0) - (a.startAt || a.createdAt || 0))
    .slice(0, 50)
    .map(mapBoost);
  const historico = (state.boosts || [])
    .filter(b => b.status !== 'ativo')
    .sort((a, b) => (b.endedAt || b.createdAt || 0) - (a.endedAt || a.createdAt || 0))
    .slice(0, 60)
    .map(mapBoost);
  const gamificacao = effectiveGamification(state);
  const totalEmitidos = Object.values(state.userPoints || {}).reduce((s, r) => s + Number(r.totalGanho || 0), 0);
  const participantesPontos = Object.keys(state.userPoints || {}).length;
  return {
    config: cfg,
    planos: effectivePlans(state),
    impulsosAtivos: ativos,
    impulsosHistorico: historico,
    verificadosCount: (state.accounts || []).filter(a => a.verified).length,
    gamificacao: { ...gamificacao, totalEmitidos, participantesPontos }
  };
}

export function adminPlansAction(state, body, actor, now = Date.now()) {
  state.plansConfig ||= {};
  if (body.action === 'admin_plan_config_save') {
    state.plansConfig.aberto = !!body.aberto;
    state.plansConfig.modoTeste = !!body.modoTeste;
    state.plansConfig.moeda = body.moeda === 'USD' ? 'USD' : 'BRL';
    state.plansConfig.cocarImpulsoLivre = body.cocarImpulsoLivre !== false;
    state.plansConfig.metodos = {
      pix: !!body.metodos?.pix,
      transferencia: !!body.metodos?.transferencia,
      cartao: !!body.metodos?.cartao
    };
    state.plansConfig.chavePix = String(body.chavePix || '').trim().slice(0, 140);
    state.plansConfig.instrucoes = String(body.instrucoes || '').trim().slice(0, 600);
    return { label: 'Configurações de Planos e Pagamento atualizadas' };
  }
  if (body.action === 'admin_plan_item_save') {
    const id = String(body.id || '').trim();
    if (!catalog.planos.some(p => p.id === id)) fail(404, 'Plano não encontrado.');
    const nome = String(body.nome || '').trim().slice(0, 40);
    if (!nome) fail(400, 'Informe o nome do plano.');
    state.plansConfig.planos ||= {};
    state.plansConfig.planos[id] = {
      nome,
      cor: /^#[0-9a-fA-F]{6}$/.test(body.cor || '') ? body.cor : undefined,
      icone: String(body.icone || DEFAULT_ICONS[id] || '✨').slice(0, 4),
      preco: Math.max(0, Math.min(100000, Number(body.preco) || 0)),
      periodo: ['semana', 'mes', 'ano', 'vitalicio'].includes(body.periodo) ? body.periodo : 'mes',
      impulsosPublicacoes: Math.max(0, Math.min(500, Math.floor(Number(body.impulsosPublicacoes) || 0))),
      impulsosPaginas: Math.max(0, Math.min(500, Math.floor(Number(body.impulsosPaginas) || 0))),
      descontoPct: Math.max(0, Math.min(100, Math.floor(Number(body.descontoPct) || 0))),
      membroDestaque: !!body.membroDestaque,
      visitantesPerfil: !!body.visitantesPerfil,
      ocultarVistoPorUltimo: !!body.ocultarVistoPorUltimo,
      seloVerificado: !!body.seloVerificado,
      ativo: body.ativo !== false
    };
    return { label: `Plano "${nome}" atualizado` };
  }
  if (body.action === 'admin_gamification_save') {
    state.plansConfig.gamificacao = {
      ativo: !!body.ativo,
      nomeMoeda: String(body.nomeMoeda || 'Sementes').trim().slice(0, 30) || 'Sementes',
      limiteDiario: Math.max(10, Math.min(5000, Math.floor(Number(body.limiteDiario) || 150))),
      custoImpulsoSementes: Math.max(0, Math.min(100000, Math.floor(Number(body.custoImpulsoSementes ?? 100)))),
      ...(Number.isFinite(Number(body.duracaoImpulsoDias)) ? { duracaoImpulsoDias: Math.max(1, Math.min(30, Math.floor(Number(body.duracaoImpulsoDias)))) } : {}),
      duracaoImpulsoHoras: Math.max(1, Math.min(720, Math.floor(Number(body.duracaoImpulsoHoras ?? (Number.isFinite(Number(body.duracaoImpulsoDias)) ? Number(body.duracaoImpulsoDias) * 24 : 32))))),
      missoes: Array.isArray(body.missoes) ? body.missoes.slice(0, 20).map(m => ({
        id: String(m.id || '').slice(0, 40),
        label: String(m.label || '').trim().slice(0, 80),
        pontos: Math.max(0, Math.min(1000, Math.floor(Number(m.pontos) || 0))),
        limiteDia: Math.max(1, Math.min(50, Math.floor(Number(m.limiteDia) || 1))),
        ativo: !!m.ativo
      })) : [],
      resgatePlanos: body.resgatePlanos && typeof body.resgatePlanos === 'object' ? Object.fromEntries(
        catalog.planos.map(p => [p.id, Math.max(0, Math.min(1000000, Math.floor(Number(body.resgatePlanos[p.id]) || 0)))])
      ) : {}
    };
    return { label: 'Sistema de Gamificação e Pontos atualizado' };
  }
  if (body.action === 'admin_boost_stop') {
    const b = (state.boosts || []).find(x => x.id === body.boostId && x.status === 'ativo');
    if (!b) fail(404, 'Impulsionamento ativo não encontrado.');
    b.status = 'encerrado';
    b.endedAt = now;
    b.endReason = String(body.reason || 'Encerrado pela administração').slice(0, 200);
    return { label: 'Impulsionamento encerrado pela administração' };
  }
  fail(400, 'Ação administrativa de planos desconhecida.');
}

// Decisões da administração (chamadas por admin.mjs, que já confere o papel e registra no histórico).
export function decidePlanRequest(state, body, actor, env = process.env, now = Date.now()) {
  const r = (state.planRequests || []).find(x => x.id === body.requestId);
  if (!r) fail(404, 'Pedido não encontrado.');
  if (r.status !== 'aguardando_pagamento') fail(409, 'Este pedido já foi decidido.');
  const target = (state.accounts || []).find(a => a.id === r.userId); if (!target) fail(404, 'Conta não encontrada.');
  if (body.decision === 'recusar') { r.status = 'recusado'; r.decidedAt = now; r.decidedBy = actor.id; r.note = String(body.note || '').slice(0, 300); return { target, label: 'Pedido de plano recusado' }; }
  if (body.decision !== 'confirmar') fail(400, 'Escolha confirmar ou recusar.');
  if (!(r.test && testPayments(env)) && !flag(env, 'OPY_PLANS_MANUAL_PAYMENTS')) fail(409, 'Confirmação de pagamento indisponível: falta aprovar o meio de pagamento.');
  const plan = planById(r.planId);
  target.plan = { id: plan.id, since: now, until: untilOf(plan, now), source: r.test ? 'teste' : 'transferencia', requestId: r.id };
  r.status = 'ativo'; r.decidedAt = now; r.decidedBy = actor.id;
  return { target, label: (r.test ? 'Plano ativado (pagamento de teste): ' : 'Plano ativado (transferência confirmada): ') + plan.nome };
}
export function decideVerification(state, body, actor, now = Date.now()) {
  const r = (state.verificationRequests || []).find(x => x.id === body.requestId);
  if (!r) fail(404, 'Pedido não encontrado.');
  if (r.status !== 'pendente') fail(409, 'Este pedido já foi decidido.');
  const target = (state.accounts || []).find(a => a.id === r.userId); if (!target) fail(404, 'Conta não encontrada.');
  if (target.id === actor.id) fail(400, 'Você não pode decidir o próprio pedido.');
  if (body.decision === 'aprovar') { target.verified = true; r.status = 'aprovado'; }
  else if (body.decision === 'rejeitar') { const reason = String(body.reason || '').trim().slice(0, 300); if (!reason) fail(400, 'Informe o motivo da rejeição; ele é mostrado à pessoa.'); r.status = 'rejeitado'; r.reason = reason; }
  else fail(400, 'Escolha aprovar ou rejeitar.');
  r.decidedAt = now; r.decidedBy = actor.id;
  return { target, label: r.status === 'aprovado' ? 'Verificação aprovada' : 'Verificação rejeitada' };
}
export function adminQueues(state) {
  const nameOf = id => (state.accounts || []).find(a => a.id === id)?.name || 'Conta removida';
  return {
    verificacoes: (state.verificationRequests || []).filter(r => r.status === 'pendente').map(r => ({ id: r.id, userKey: 'id:' + r.userId, name: nameOf(r.userId), message: r.message, link: r.link, createdAt: r.createdAt })),
    planos: (state.planRequests || []).filter(r => r.status === 'aguardando_pagamento').map(r => ({ id: r.id, userKey: 'id:' + r.userId, name: nameOf(r.userId), plan: planById(r.planId)?.nome || r.planId, createdAt: r.createdAt, teste: !!r.test }))
  };
}
