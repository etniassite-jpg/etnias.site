// Monetização & Algoritmo Reverso (Cocar / Sementes / Planos / Campanhas):
// Impulsionamento de publicações com distribuição aleatória, rotativa e equilibrada no feed.
// Regras:
//  - Cocar: 1 impulsionamento por semana, limite de 4 por mês, R$ 15,00/mês, não acumulativo, reinicia a cada ciclo mensal.
//  - Sementes: adquirido com pontos (custo configurável pelo Admin), desconto automático e histórico registrado.
//  - Plano / Campanha: compatibilidade mantida com os planos e campanhas de teste.
//  - Algoritmo Reverso: alterna entre diferentes usuários e publicações, controla repetição por pessoa e evita dominação do feed.
import { randomUUID } from 'node:crypto';
import { effectiveGamification, planOf, testPayments } from './planos.mjs';

export const boostActions = ['boost_create', 'boost_cancel', 'boost_seen'];
const DAY = 864e5;
const HOUR = 3600e3;
const WEEK = 7 * DAY;
const DURATIONS = [1, 3, 7, 14, 30];
const MAX_VIEWS_PER_USER_ROTATIVE = 5;
const CURRENCY = env => String(env.OPY_BOOST_CURRENCY || 'BRL').slice(0, 3).toUpperCase();
function fail(status, message) { throw Object.assign(new Error(message), { status }); }

export const COCAR_RULES = Object.freeze({
  porSemana: 1,
  porMes: 4,
  precoMensalCents: 1500,
  duracaoDias: 7,
  duracaoHoras: 32,
  acumulativo: false
});

const monthKeyOf = ts => new Date(ts).toISOString().slice(0, 7);
const origemOf = b => b.origem || (b.kind === 'cocar' ? 'Cocar' : b.kind === 'sementes' ? 'Sementes' : b.kind === 'plano' ? 'Plano' : 'Campanha');

// Cota Cocar: 1 por semana, limite de 4 por mês, créditos não acumulativos, reinicia a cada ciclo mensal.
export function cocarQuotaOf(state, account, now = Date.now()) {
  const elegivel = !!account?.verified;
  const cicloMes = monthKeyOf(now);
  const weekStart = now - WEEK;
  const cocarBoosts = (state.boosts || []).filter(b =>
    b.userId === account?.id &&
    b.kind === 'cocar' &&
    b.status !== 'cancelado' &&
    !(b.status === 'encerrado' && b.endReason === 'Encerrado por você')
  );
  const usadosMes = cocarBoosts.filter(b => monthKeyOf(b.createdAt || b.startAt || 0) === cicloMes).length;
  const usadosSemana = cocarBoosts.filter(b => (b.createdAt || b.startAt || 0) > weekStart).length;
  const disponivelMes = Math.max(0, COCAR_RULES.porMes - usadosMes);
  const disponivelSemana = Math.max(0, Math.min(COCAR_RULES.porSemana - usadosSemana, disponivelMes));
  return {
    elegivel,
    usadosSemana,
    limiteSemana: COCAR_RULES.porSemana,
    disponivelSemana,
    usadosMes,
    limiteMes: COCAR_RULES.porMes,
    disponivelMes,
    cicloMes,
    precoMensalCents: COCAR_RULES.precoMensalCents,
    duracaoDias: COCAR_RULES.duracaoDias,
    duracaoHoras: COCAR_RULES.duracaoHoras,
    acumulativo: false,
    podeImpulsionar: elegivel && disponivelSemana > 0 && disponivelMes > 0
  };
}

// Encerra o que venceu: campanha, Cocar e Sementes no fim da duração; plano quando expira; Cocar se perder verificação.
export function settleBoosts(state, now = Date.now()) {
  for (const b of state.boosts || []) {
    if (b.status !== 'ativo') continue;
    const post = (state.posts || []).find(p => p.id === b.postId);
    const owner = (state.accounts || []).find(a => a.id === b.userId);
    if (!post) { b.status = 'encerrado'; b.endedAt = now; b.endReason = 'Publicação excluída'; continue; }
    if ((b.kind === 'campanha' || b.kind === 'cocar' || b.kind === 'sementes') && b.endAt && b.endAt <= now) {
      b.status = 'encerrado';
      b.endedAt = b.endAt;
      b.endReason = 'Duração concluída';
      continue;
    }
    if (b.kind === 'plano' && !planOf(owner, now).ativo) { b.status = 'encerrado'; b.endedAt = now; b.endReason = 'Plano encerrado'; continue; }
    if (b.kind === 'cocar' && !owner?.verified) { b.status = 'encerrado'; b.endedAt = now; b.endReason = 'Verificação encerrada'; }
  }
}

const eligiblePost = (post, me) => post && post.authorId === me.id && post.audience === 'public' && !post.communityId && !post.live;

function viewerStatsOf(b, viewerId) {
  const raw = b.views?.[viewerId];
  if (!raw) return { count: 0, firstAt: 0, lastAt: 0 };
  if (typeof raw === 'number') return { count: 1, firstAt: raw, lastAt: raw };
  return { count: Number(raw.count || 1), firstAt: Number(raw.firstAt || 0), lastAt: Number(raw.lastAt || raw.firstAt || 0) };
}

export function boostAction(state, me, account, body, env = process.env, now = Date.now()) {
  settleBoosts(state, now);
  state.boosts ||= [];
  switch (body.action) {
    case 'boost_create': {
      const post = (state.posts || []).find(p => p.id === body.postId);
      if (!post || post.authorId !== me.id) fail(404, 'Publicação não encontrada.');
      if (!eligiblePost(post, me)) fail(400, 'Só publicações públicas do seu feed podem ser impulsionadas (não de comunidades, para amizades ou lives).');
      if (state.boosts.some(b => b.postId === post.id && ['ativo', 'aguardando_pagamento'].includes(b.status))) {
        fail(409, 'Esta publicação já tem um impulsionamento em andamento.');
      }
      if (body.mode === 'cocar') {
        if (!account?.verified) fail(403, 'Somente contas verificadas (selo Cocar) podem impulsionar com benefício Cocar.');
        const cota = cocarQuotaOf(state, account, now);
        if (cota.usadosMes >= cota.limiteMes) {
          fail(409, `Limite mensal do Cocar atingido (${cota.limiteMes} por mês). Os créditos não acumulam e reiniciam no próximo mês.`);
        }
        if (cota.usadosSemana >= cota.limiteSemana) {
          fail(409, `Você já usou seu impulsionamento semanal do Cocar (${cota.limiteSemana} por semana). Aguarde o próximo ciclo ou use Sementes.`);
        }
        const cocarDurMs = Number.isFinite(Number(body.duracaoHoras))
          ? Math.max(1, Math.min(720, Math.floor(Number(body.duracaoHoras)))) * HOUR
          : (Number.isFinite(Number(state.plansConfig?.gamificacao?.duracaoImpulsoHoras))
            ? Math.max(1, Math.min(720, Math.floor(Number(state.plansConfig.gamificacao.duracaoImpulsoHoras)))) * HOUR
            : COCAR_RULES.duracaoDias * DAY);
        state.boosts.push({
          id: randomUUID(),
          postId: post.id,
          userId: me.id,
          kind: 'cocar',
          origem: 'Cocar',
          status: 'ativo',
          createdAt: now,
          startAt: now,
          endAt: now + cocarDurMs,
          views: {},
          impressions: 0
        });
        return {};
      }
      if (body.mode === 'sementes') {
        const cfg = effectiveGamification(state);
        if (!cfg.ativo || cfg.custoImpulsoSementes <= 0) {
          fail(409, `O impulsionamento por ${cfg.nomeMoeda} está desativado no momento.`);
        }
        state.userPoints ||= {};
        const rec = state.userPoints[me.id] || { saldo: 0, totalGanho: 0, historico: [] };
        const cost = cfg.custoImpulsoSementes;
        if (Number(rec.saldo || 0) < cost) {
          fail(400, `Saldo insuficiente: você tem ${Number(rec.saldo || 0)} ${cfg.nomeMoeda} e precisa de ${cost}.`);
        }
        rec.saldo -= cost;
        rec.historico = [...(rec.historico || []).slice(-29), {
          at: now,
          missionId: 'impulso_post',
          label: 'Impulsionar publicação',
          pontos: -cost,
          postId: post.id
        }];
        state.userPoints[me.id] = rec;
        const semDurMs = Number.isFinite(Number(body.duracaoHoras))
          ? Math.max(1, Math.min(720, Math.floor(Number(body.duracaoHoras)))) * HOUR
          : (cfg.duracaoImpulsoHoras || 32) * HOUR;
        state.boosts.push({
          id: randomUUID(),
          postId: post.id,
          userId: me.id,
          kind: 'sementes',
          origem: 'Sementes',
          sementesGastas: cost,
          status: 'ativo',
          createdAt: now,
          startAt: now,
          endAt: now + semDurMs,
          views: {},
          impressions: 0
        });
        return { saldoSementes: rec.saldo };
      }
      if (body.mode === 'plano') {
        const plan = planOf(account, now);
        const used = state.boosts.filter(b => b.userId === me.id && b.kind === 'plano' && b.status === 'ativo').length;
        if (!plan.ativo || !plan.impulsosPublicacoes) fail(403, 'Seu plano não inclui impulsionamento de publicações.');
        if (used >= plan.impulsosPublicacoes) fail(409, `Você já usa os ${plan.impulsosPublicacoes} impulsionamentos do seu plano. Encerre um para impulsionar outra publicação.`);
        state.boosts.push({ id: randomUUID(), postId: post.id, userId: me.id, kind: 'plano', origem: 'Plano', planId: plan.id, status: 'ativo', createdAt: now, startAt: now, views: {}, impressions: 0 });
        return {};
      }
      if (body.mode !== 'campanha') fail(400, 'Escolha como impulsionar (Cocar, Sementes, Plano ou Campanha).');
      const days = Number(body.days);
      if (!DURATIONS.includes(days)) fail(400, 'Escolha a duração: 1, 3, 7, 14 ou 30 dias.');
      const budget = Math.round(Number(body.budget) * 100);
      if (!Number.isFinite(budget) || budget < 100 || budget > 1000000) fail(400, 'Informe um orçamento entre 1 e 10.000.');
      if (state.boosts.filter(b => b.userId === me.id && b.status === 'aguardando_pagamento').length >= 5) fail(409, 'Você já tem 5 campanhas aguardando pagamento.');
      state.boosts.push({ id: randomUUID(), postId: post.id, userId: me.id, kind: 'campanha', origem: 'Campanha', status: 'aguardando_pagamento', budgetCents: budget, currency: CURRENCY(env), days, createdAt: now, test: testPayments(env), views: {}, impressions: 0 });
      return {};
    }
    case 'boost_cancel': {
      const b = state.boosts.find(x => x.id === body.boostId && x.userId === me.id);
      if (!b) fail(404, 'Impulsionamento não encontrado.');
      if (b.status === 'aguardando_pagamento') { b.status = 'cancelado'; b.endedAt = now; return {}; }
      if (b.status === 'ativo' && (b.kind === 'plano' || b.kind === 'cocar' || b.kind === 'sementes')) {
        b.status = 'encerrado'; b.endedAt = now; b.endReason = 'Encerrado por você';
        return {};
      }
      if (b.status === 'ativo') fail(409, 'Campanhas pagas seguem até o fim da duração. Fale com a equipe para interromper.');
      fail(409, 'Este impulsionamento já terminou.');
    }
    case 'boost_seen': {
      // Visualização real: o card impulsionado ficou na tela de outra pessoa.
      const b = state.boosts.find(x => x.id === body.boostId && x.status === 'ativo');
      if (!b || b.userId === me.id) return { silent: true };
      b.views ||= {};
      const prev = viewerStatsOf(b, me.id);
      b.views[me.id] = { firstAt: prev.firstAt || now, lastAt: now, count: prev.count + 1 };
      b.impressions = (b.impressions || 0) + 1;
      return { silent: true };
    }
  }
  fail(400, 'Ação de impulsionamento desconhecida.');
}

// Memória leve da última exibição por leitor para garantir rotatividade entre diferentes autores a cada atualização do feed.
const lastServedByViewer = new Map();
function rememberServed(viewerId, boostId, authorId) {
  if (!viewerId) return;
  if (lastServedByViewer.size > 2000) lastServedByViewer.clear();
  lastServedByViewer.set(viewerId, { boostId, authorId });
}

// Algoritmo Reverso: distribuição aleatória, rotativa e equilibrada entre usuários,
// controlando repetição por pessoa, respeitando permissões/privacidade e evitando dominação do feed.
export function sponsoredFor(state, me, pageIds, canSee, now = Date.now(), opts = {}) {
  settleBoosts(state, now);
  const rand = typeof opts.rand === 'function' ? opts.rand : Math.random;
  const rotative = kind => kind === 'cocar' || kind === 'sementes';

  const candidates = (state.boosts || [])
    .filter(b => b.status === 'ativo' && b.userId !== me.id)
    .map(b => {
      const post = (state.posts || []).find(p => p.id === b.postId);
      const vs = viewerStatsOf(b, me.id);
      return { b, post, vs };
    })
    .filter(({ b, post, vs }) => {
      if (!post || !canSee(post)) return false;
      if (rotative(b.kind)) return vs.count < MAX_VIEWS_PER_USER_ROTATIVE;
      return vs.count === 0;
    });

  if (!candidates.length) return null;

  // Agrupa por autor para que nenhum usuário com vários posts domine a distribuição.
  const byAuthor = new Map();
  for (const c of candidates) {
    const list = byAuthor.get(c.b.userId) || [];
    list.push(c);
    byAuthor.set(c.b.userId, list);
  }

  const prevServed = lastServedByViewer.get(me.id);
  let authorGroups = [...byAuthor.entries()].map(([authorId, list]) => {
    list.sort((a, b) => a.vs.count - b.vs.count || a.vs.lastAt - b.vs.lastAt || (a.b.impressions || 0) - (b.b.impressions || 0));
    const best = list[0];
    return { authorId, list, bestCount: best.vs.count, bestLastAt: best.vs.lastAt, minImpressions: best.b.impressions || 0 };
  });

  // Evita repetir o mesmo autor em atualizações consecutivas quando há outros autores disponíveis.
  if (prevServed?.authorId && authorGroups.length > 1) {
    const others = authorGroups.filter(g => g.authorId !== prevServed.authorId);
    if (others.length) authorGroups = others;
  }

  // Prioriza quem o leitor menos viu; dentro dessa faixa justa, escolhe aleatoriamente entre os autores.
  const minViewerCount = Math.min(...authorGroups.map(g => g.bestCount));
  let fairAuthors = authorGroups.filter(g => g.bestCount <= minViewerCount + 1);
  if (!fairAuthors.length) fairAuthors = authorGroups;

  const chosenAuthor = fairAuthors[Math.floor(rand() * fairAuthors.length)] || fairAuthors[0];
  let authorPosts = chosenAuthor.list;
  if (prevServed?.boostId && authorPosts.length > 1) {
    const diff = authorPosts.filter(c => c.b.id !== prevServed.boostId);
    if (diff.length) authorPosts = diff;
  }
  const minPostCount = Math.min(...authorPosts.map(c => c.vs.count));
  const topPosts = authorPosts.filter(c => c.vs.count === minPostCount);
  const pick = topPosts[Math.floor(rand() * topPosts.length)] || topPosts[0];
  if (!pick) return null;

  rememberServed(me.id, pick.b.id, pick.b.userId);
  const label = (pick.b.kind === 'cocar' || pick.b.kind === 'sementes')
    ? 'Postagem impulsionada'
    : (pick.b.kind === 'plano' ? 'Impulsionado' : 'Patrocinado');
  return {
    boostId: pick.b.id,
    post: pick.post,
    inPage: pageIds.has(pick.post.id),
    label,
    origem: origemOf(pick.b),
    test: !!pick.b.test
  };
}

function results(state, b) {
  const post = (state.posts || []).find(p => p.id === b.postId);
  const reached = new Set(Object.keys(b.views || {}));
  const start = b.startAt || 0;
  const reactions = post ? Object.entries(post.reactions || {}).filter(([id, r]) => r && reached.has(id)).length : 0;
  const comments = post ? (post.comments || []).filter(c => c.createdAt >= start && reached.has(String(c.authorKey || '').replace(/^id:/, ''))).length : 0;
  return { alcance: reached.size, visualizacoes: b.impressions || 0, engajamento: reactions + comments, reacoes: reactions, comentarios: comments };
}

export function financeView(state, me, env = process.env, now = Date.now()) {
  settleBoosts(state, now);
  const acc = (state.accounts || []).find(a => a.id === me.id) || me;
  const mine = (state.boosts || []).filter(b => b.userId === me.id).sort((a, b) => b.createdAt - a.createdAt);
  const items = mine.map(b => {
    const post = (state.posts || []).find(p => p.id === b.postId);
    return {
      id: b.id,
      postId: b.postId,
      excerpt: post ? ((post.text || '').slice(0, 80) || 'Publicação com mídia') : 'Publicação excluída',
      kind: b.kind,
      origem: origemOf(b),
      sementesGastas: Number(b.sementesGastas || 0),
      status: b.status,
      createdAt: b.createdAt,
      startAt: b.startAt || 0,
      endAt: b.endAt || 0,
      endedAt: b.endedAt || 0,
      endReason: b.endReason || '',
      days: b.days || 0,
      budgetCents: b.budgetCents || 0,
      currency: b.currency || '',
      test: !!b.test,
      payment: b.payment || null,
      results: results(state, b)
    };
  });
  const paid = mine.filter(b => b.payment?.status === 'confirmado');
  const sum = list => list.reduce((s, b) => s + (b.budgetCents || 0), 0);
  return {
    items,
    cocarCota: cocarQuotaOf(state, acc, now),
    totais: { investidoCents: sum(paid.filter(b => !b.payment.test)), testeCents: sum(paid.filter(b => b.payment.test)), aguardandoCents: sum(mine.filter(b => b.status === 'aguardando_pagamento')), moeda: CURRENCY(env) },
    pagamentoOnline: false, pagamentoTeste: testPayments(env),
    paginas: { disponivel: false, motivo: 'Páginas ainda não existem na 2.0; o impulsionamento de páginas fica para quando elas existirem.' },
    duracoes: DURATIONS
  };
}

// Administração: confirmar pagamento de TESTE (ativa a campanha) ou recusar. Chamado por admin.mjs.
export function decideBoost(state, body, actor, env = process.env, now = Date.now()) {
  const b = (state.boosts || []).find(x => x.id === body.boostId);
  if (!b) fail(404, 'Campanha não encontrada.');
  if (b.status !== 'aguardando_pagamento') fail(409, 'Esta campanha já foi decidida.');
  if (body.decision === 'recusar') { b.status = 'recusado'; b.endedAt = now; b.endReason = String(body.note || 'Recusada pela moderação').slice(0, 300); return { label: 'Campanha recusada' }; }
  if (body.decision !== 'confirmar_teste') fail(400, 'Escolha confirmar o pagamento de teste ou recusar.');
  if (!b.test || !testPayments(env)) fail(409, 'Pagamento real ainda não está disponível: falta configurar o meio de pagamento e aprovar as regras comerciais.');
  b.payment = { status: 'confirmado', test: true, at: now, by: actor.id };
  b.status = 'ativo'; b.startAt = now; b.endAt = now + b.days * DAY;
  return { label: 'Campanha ativada com pagamento de teste' };
}

export const boostQueue = state => (state.boosts || []).filter(b => b.kind === 'campanha' && b.status === 'aguardando_pagamento').map(b => {
  const post = (state.posts || []).find(p => p.id === b.postId); const owner = (state.accounts || []).find(a => a.id === b.userId);
  return { id: b.id, name: owner?.name || 'Conta removida', excerpt: post ? ((post.text || '').slice(0, 120) || 'Publicação com mídia') : 'Publicação excluída', budgetCents: b.budgetCents, currency: b.currency, days: b.days, createdAt: b.createdAt, teste: !!b.test };
});
