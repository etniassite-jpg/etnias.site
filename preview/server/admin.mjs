import { randomUUID, randomBytes } from 'node:crypto';
import { capAdminLog } from './caps.mjs';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { loadavg, totalmem, freemem, cpus } from 'node:os';
import { ownMediaIds, orphanMediaIds } from './post-media.mjs';
import { hashPassword } from './session.mjs';
import { decidePlanRequest, decideVerification, adminQueues, plansOpen, testPayments, planAdminActions, adminPlansView, adminPlansAction } from './planos.mjs';
import { decideBoost, boostQueue } from './impulsos.mjs';
import { brandingActions, adminBrandingView, brandingAction } from './auth-branding.mjs';
import { rbacActions, rbacAction, activeTeamEntry, effectiveLevel, effectivePerms, touchAdminAccess, isEnvAdmin, registrosParaLeitor, teamView } from './rbac.mjs';
import { opyPagesAdminActions, opyPagesAdminAction, opyPagesAdminView } from './opy-pages-admin.mjs';
import { opyBlogsAdminActions, opyBlogsAdminAction, opyBlogsAdminView } from './blogs-admin.mjs';
import { opyCommunitiesAdminActions, opyCommunitiesAdminAction, opyCommunitiesAdminView } from './communities-admin.mjs';
import { marketAdminActions, marketAdminAction, marketAdminView } from './market-admin.mjs';
import { momentosAdminActions, momentosAdminAction, momentosAdminView } from './momentos-admin.mjs';
import { eventsAdminActions, eventsAdminAction, eventsAdminView } from './events-admin.mjs';
import { jobsAdminActions, jobsAdminAction, jobsAdminView } from './jobs-admin.mjs';
import { coletaAdminActions, coletaAdminAction, coletaAdminView } from './coleta-admin.mjs';
import { orgActions, orgAction, orgAdminView } from './organization.mjs';
import { soundActions, soundAction, soundsAdminView } from './sounds.mjs';
import { paymentAdminActions, handlePaymentAdminAction, paymentsAdminView } from './payments.mjs';
import { shippingAdminView } from './shipping.mjs';
import { guardiaoAdminActions, guardiaoAdminAction, guardiaoAdminView } from './guardiao.mjs';
import { localDataDir } from './store.mjs';
// Prestação de contas do desenvolvimento (contrato × entregas). Só administradores veem; atualizado a cada entrega.
import development from './desenvolvimento.json' with { type: 'json' };

// Centro de gestão do Etnias: indicadores, alertas de moderação, pessoas, conteúdo, comunidades,
// OPY Páginas, OPY Blogs, Comunidades v1.2, Mercado v1.1, MOMENTOS, OPY Eventos, OPY Empregos, Etnias Pagamentos 2.0, equipe/RBAC, comunicados e registro de transparência.
export const adminActions = ['admin_suspend_space', 'admin_reactivate_space', 'admin_resolve_alert', 'admin_remove_post', 'admin_suspend', 'admin_reactivate', 'admin_role', 'admin_reset_password', 'admin_announce', 'admin_announce_end', 'admin_feed_campaign_config', 'admin_feed_campaign_save', 'admin_feed_campaign_toggle', 'admin_verify', 'admin_verification_decide', 'admin_plan_decide', 'admin_boost_decide', ...planAdminActions, ...brandingActions, ...rbacActions, ...opyPagesAdminActions, ...opyBlogsAdminActions, ...opyCommunitiesAdminActions, ...marketAdminActions, ...momentosAdminActions, ...eventsAdminActions, ...jobsAdminActions, ...coletaAdminActions, ...orgActions, ...soundActions, ...paymentAdminActions, ...guardiaoAdminActions];
const DAY = 864e5;
// Senha provisória fácil de ditar por telefone (sem 0/O/1/I); a pessoa é obrigada a trocá-la na primeira entrada.
function temporaryPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chars = Array.from(randomBytes(8), b => alphabet[b % 32]).join('');
  return `Opy-${chars.slice(0, 4)}-${chars.slice(4)}`;
}
const keyOf = a => `id:${a.id}`;
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function text(value, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400, 'Confira o texto e o limite de caracteres.');
  return value.trim();
}
// Administração fixa do servidor: decidida pelo ID da conta (OPY_ADMIN_IDS), nunca pelo @ — um @ pode ser
// trocado, liberado ou registrado por outra pessoa; o ID não. Demais papéis vêm de account.role, que só um
// admin atribui pelo painel. A decisão (ID-first, com fallback de @) vive em rbac.isEnvAdmin (UTAC 038.1a).
export function roleOf(account, env = process.env) {
  if (!account) return '';
  if (isEnvAdmin(account, env)) return 'admin';
  return ['admin', 'moderator'].includes(account.role) ? account.role : '';
}
export function isSuspended(account, now = Date.now()) {
  const s = account?.suspension;
  return !!s && (!s.until || s.until > now);
}
export function suspensionMessage(account) {
  const s = account.suspension;
  return s.until ? `Sua conta está suspensa até ${new Date(s.until).toLocaleDateString('pt-BR')}. Motivo: ${s.reason}` : `Sua conta está suspensa. Motivo: ${s.reason}`;
}
export function log(state, actor, action, target, reason = '', extra = {}) {
  state.adminLog ||= [];
  state.adminLog.push({ id: randomUUID(), at: Date.now(), by: keyOf(actor), byName: actor.name, action, target, reason, ...extra });
  capAdminLog(state);
}
const accountByKey = (state, key) => (state.accounts || []).find(a => keyOf(a) === key);
const between = (t, from, to) => t >= from && t < to;

function stateSizeKb(state) {
  const dir = localDataDir();
  if (dir) {
    for (const fname of ['community.sqlite', 'community.json']) {
      try {
        const st = statSync(join(dir, fname));
        if (st?.size > 0) return Math.round(st.size / 1024);
      } catch {}
    }
  }
  return Math.round(((state.accounts?.length || 0) * 0.5) + ((state.posts?.length || 0) * 1.1) + ((state.dms?.length || 0) * 0.4));
}

function alertsOf(state, preIdx = null) {
  const accountsByKey = preIdx?.accountsByKey || new Map((state.accounts || []).map(a => [keyOf(a), a]));
  const nameOf = key => accountsByKey.get(key)?.name || String(key || '').replace(/^(id|name):/, '') || 'Desconhecido';
  const dmsById = (state.chatReports?.length) ? new Map((state.dms || []).map(m => [m.id, m])) : null;
  const commsById = (state.communityReports?.length) ? new Map((state.communities || []).map(c => [c.id, c])) : null;
  const needPosts = !!(state.communityReports?.length || state.postReports?.length);
  const postsById = needPosts ? new Map((state.posts || []).map(p => [p.id, p])) : null;
  const out = [];
  for (const r of state.chatReports || []) {
    const m = dmsById.get(r.messageId);
    out.push({ id: 'chat:' + r.id, kind: 'Mensagem denunciada', severity: 'alta', at: r.createdAt, reason: r.reason, reporter: nameOf(r.authorKey),
      targetKey: m?.fromKey || '', targetName: m ? nameOf(m.fromKey) : 'Mensagem apagada', excerpt: m && !m.deleted ? (m.text || 'Anexo').slice(0, 280) : 'Mensagem já apagada' });
  }
  for (const r of state.communityReports || []) {
    const c = commsById.get(r.communityId);
    const p = r.postId ? postsById.get(r.postId) : null;
    out.push({ id: 'community:' + r.id, kind: p ? 'Publicação denunciada em comunidade' : 'Comunidade denunciada', severity: 'alta', at: r.createdAt, reason: r.reason, reporter: nameOf(r.authorKey),
      targetKey: p ? `id:${p.authorId}` : '', targetName: p ? p.author : (c?.name || 'Comunidade'), postId: p?.id || '', community: c?.name || '', excerpt: p ? (p.text || 'Publicação com mídia').slice(0, 280) : '' });
  }
  for (const r of state.postReports || []) {
    const p = postsById.get(r.postId);
    out.push({ id: 'post:' + r.id, kind: r.commentId ? 'Comentário denunciado' : 'Publicação denunciada', severity: 'alta', at: r.createdAt, reason: r.reason, reporter: nameOf(r.authorKey), targetKey: r.targetKey, targetName: nameOf(r.targetKey), postId: p && !r.commentId ? p.id : '', excerpt: r.excerpt || '' });
  }
  for (const r of state.storyReports || []) out.push({ id: 'story:' + r.id, kind: 'Story denunciado', severity: 'alta', at: r.createdAt, reason: r.reason, reporter: nameOf(r.authorKey), targetKey: r.targetKey, targetName: nameOf(r.targetKey), excerpt: r.excerpt || '' });
  // Sinais automáticos: pessoas bloqueadas ou recusadas por várias outras costumam indicar assédio.
  const blockedByCount = new Map();
  for (const list of Object.values(state.chatBlocks || {})) {
    for (const k of list || []) blockedByCount.set(k, (blockedByCount.get(k) || 0) + 1);
  }
  for (const [k, cnt] of blockedByCount) if (cnt >= 3) out.push({ id: 'blocks:' + k + ':' + cnt, kind: `Bloqueios de ${cnt} pessoas`, severity: 'média', at: Date.now(), reason: 'Sinal automático', reporter: 'Sistema', targetKey: k, targetName: nameOf(k), excerpt: '' });
  const declined = new Map();
  for (const [pair, c] of Object.entries(state.chatConsent || {})) if (c?.status === 'declined') { const other = pair.split('|').find(k => k !== c.by); if (other) declined.set(other, (declined.get(other) || 0) + 1); }
  for (const [k, n] of declined) if (n >= 3) out.push({ id: 'declined:' + k + ':' + n, kind: `Solicitações recusadas por ${n} pessoas`, severity: 'média', at: Date.now(), reason: 'Sinal automático', reporter: 'Sistema', targetKey: k, targetName: nameOf(k), excerpt: '' });
  // Pedidos de exclusão de conta (LGPD): a remoção definitiva é feita pela equipe depois do prazo, não automaticamente.
  for (const a of state.accounts || []) if (a.deletionRequestedAt) out.push({ id: 'deletion:' + a.id + ':' + a.deletionRequestedAt, kind: 'Pedido de exclusão de conta', severity: 'média', at: a.deletionRequestedAt, reason: 'A pessoa pediu a exclusão. Prazo de 30 dias para desistir entrando de novo.', reporter: 'Sistema', targetKey: 'id:' + a.id, targetName: a.name, excerpt: '' });
  const res = state.adminResolutions || {};
  return out.map(a => ({ ...a, status: res[a.id]?.status || 'aberto', resolvedBy: res[a.id]?.byName || '', resolvedAt: res[a.id]?.at || 0, targetSuspended: isSuspended(accountsByKey.get(a.targetKey)) }))
    .sort((a, b) => Number(a.status !== 'aberto') - Number(b.status !== 'aberto') || (a.severity === b.severity ? b.at - a.at : a.severity === 'alta' ? -1 : 1));
}

export function adminView(state, viewer, params = new URLSearchParams(), env = process.env, now = Date.now()) {
  const lite = params.get('lite') === '1';
  const reqTab = String(params.get('tab') || '');
  const teamEntry = activeTeamEntry(state, viewer, env);
  const level = teamEntry?.level || '';
  const role = level === 'superadmin' || level === 'admin' ? 'admin' : (level || roleOf(viewer, env));
  if (!role || (state.adminTeam?.[viewer?.id]?.status === 'bloqueado' && !isEnvAdmin(viewer, env))) {
    fail(403, 'Esta área é só para quem integra a equipe administrativa ou de moderação da rede.');
  }
  const perms = effectivePerms(state, viewer, env);
  const accounts = state.accounts || [], posts = state.posts || [], dms = state.dms || [];

  // Pré-indexação O(N) em passagem única: evita laços O(accounts × posts) que levavam ~11s em produção.
  const t7 = now - 7 * DAY, t14 = now - 14 * DAY, t30 = now - 30 * DAY, t60 = now - 60 * DAY, tEnd = now + 1;
  const endDay = new Date(now); endDay.setHours(24, 0, 0, 0);
  const seriesStart = endDay.getTime() - 30 * DAY;
  const seriesDays = Array.from({ length: 30 }, (_, i) => seriesStart + i * DAY);
  const seriesMembers = new Array(30).fill(0);
  const seriesPosts = new Array(30).fill(0);
  const seriesMsgs = new Array(30).fill(0);

  const act7 = new Set(), actPrev7 = new Set(), act30 = new Set(), actPrev30 = new Set();
  const markActive = (k, ts) => {
    if (!k || !ts) return;
    if (ts >= t7 && ts < tEnd) act7.add(k);
    else if (ts >= t14 && ts < t7) actPrev7.add(k);
    if (ts >= t30 && ts < tEnd) act30.add(k);
    else if (ts >= t60 && ts < t30) actPrev30.add(k);
  };

  const accountsByKey = new Map();
  const mediaSet = new Set();
  let indigena = 0, naoIndigena = 0, mem7 = 0, memPrev7 = 0, new30d = 0;
  const povoCount = new Map();
  for (const a of accounts) {
    accountsByKey.set(keyOf(a), a);
    if (a.avatarId) mediaSet.add(a.avatarId);
    if (a.coverId) mediaSet.add(a.coverId);
    if (a.belonging === 'indigena') {
      indigena++;
      if (a.povo) povoCount.set(a.povo, (povoCount.get(a.povo) || 0) + 1);
    } else if (a.belonging === 'nao_indigena') naoIndigena++;
    const ts = a.createdAt || 0;
    if (ts >= t7 && ts < tEnd) mem7++;
    else if (ts >= t14 && ts < t7) memPrev7++;
    if (ts >= t30 && ts < tEnd) new30d++;
    const bi = Math.floor((ts - seriesStart) / DAY);
    if (bi >= 0 && bi < 30) seriesMembers[bi]++;
  }
  const belonging = { indigena, naoIndigena, semInfo: accounts.length - indigena - naoIndigena };
  const povos = [...povoCount.entries()].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([name, n]) => ({ name, count: n }));

  const postsCountByAuthor = new Map();
  const postsCountByComm = new Map();
  const lastActByKey = new Map();
  const bumpLast = (k, ts) => { if (k && ts > (lastActByKey.get(k) || 0)) lastActByKey.set(k, ts); };

  const newPosts = [];
  let post7 = 0, postPrev7 = 0, commentsTotal = 0, cmt7 = 0, cmtPrev7 = 0;
  for (const p of posts) {
    for (const mid of ownMediaIds(p)) if (mid) mediaSet.add(mid);
    if (p.authorId) {
      postsCountByAuthor.set(p.authorId, (postsCountByAuthor.get(p.authorId) || 0) + 1);
      const ak = 'id:' + p.authorId;
      bumpLast(ak, p.createdAt || 0);
      markActive(ak, p.createdAt || 0);
    }
    if (p.communityId) postsCountByComm.set(p.communityId, (postsCountByComm.get(p.communityId) || 0) + 1);
    if (p.reactions) {
      const rTs = p.updatedAt || p.createdAt || 0;
      if (rTs >= t60 && rTs < tEnd) {
        for (const [rk, rv] of Object.entries(p.reactions)) if (rv) markActive(rk, rTs);
      }
    }
    if (p.comments) {
      for (const c of p.comments) {
        commentsTotal++;
        const ct = c.createdAt || 0;
        if (ct >= t7 && ct < tEnd) cmt7++;
        else if (ct >= t14 && ct < t7) cmtPrev7++;
        bumpLast(c.authorKey, ct);
        markActive(c.authorKey, ct);
      }
    }
    if (p.origin !== 'legacy') {
      newPosts.push(p);
      const pt = p.createdAt || 0;
      if (pt >= t7 && pt < tEnd) post7++;
      else if (pt >= t14 && pt < t7) postPrev7++;
      const bi = Math.floor((pt - seriesStart) / DAY);
      if (bi >= 0 && bi < 30) seriesPosts[bi]++;
    }
  }

  let msgsTotal = 0, msg7 = 0, msgPrev7 = 0, callsTotal = 0, call7 = 0, callPrev7 = 0, callsSecs = 0;
  for (const m of dms) {
    if (m.media?.id) mediaSet.add(m.media.id);
    const mt = m.createdAt || 0;
    if (m.call) {
      callsTotal++;
      callsSecs += m.call.duration || 0;
      if (mt >= t7 && mt < tEnd) call7++;
      else if (mt >= t14 && mt < t7) callPrev7++;
    } else {
      msgsTotal++;
      if (mt >= t7 && mt < tEnd) msg7++;
      else if (mt >= t14 && mt < t7) msgPrev7++;
      bumpLast(m.fromKey, mt);
      markActive(m.fromKey, mt);
      if (m.reactions && mt >= t60 && mt < tEnd) {
        for (const [rk, rv] of Object.entries(m.reactions)) if (rv) markActive(rk, mt);
      }
      const bi = Math.floor((mt - seriesStart) / DAY);
      if (bi >= 0 && bi < 30) seriesMsgs[bi]++;
    }
  }

  let activeStories = 0;
  for (const s of state.stories || []) {
    if (s.expiresAt > now) activeStories++;
    if (s.authorId) markActive('id:' + s.authorId, s.createdAt || 0);
  }

  const kpis = {
    belonging, povos,
    members: { total: accounts.length, now: mem7, before: memPrev7 },
    active: { now: act7.size, before: actPrev7.size },
    posts: { total: newPosts.length, now: post7, before: postPrev7 },
    comments: { total: commentsTotal, now: cmt7, before: cmtPrev7 },
    messages: { total: msgsTotal, now: msg7, before: msgPrev7 },
    calls: { total: callsTotal, now: call7, before: callPrev7, minutes: Math.round(callsSecs / 60) },
    communities: { total: (state.communities || []).length, members: (state.communities || []).reduce((s, c) => s + (c.members?.length || 0), 0) },
    stories: { active: activeStories }
  };
  const series = { days: seriesDays, members: seriesMembers, posts: seriesPosts, messages: seriesMsgs };
  const alerts = alertsOf(state, { accountsByKey });

  const reportsByKey = new Map();
  const reportedPosts = new Set();
  for (const a of alerts) {
    if (a.reporter !== 'Sistema' && a.targetKey) reportsByKey.set(a.targetKey, (reportsByKey.get(a.targetKey) || 0) + 1);
    if (a.postId) reportedPosts.add(a.postId);
  }
  const blockedByKey = new Map();
  for (const list of Object.values(state.chatBlocks || {})) {
    for (const k of list || []) blockedByKey.set(k, (blockedByKey.get(k) || 0) + 1);
  }

  const q = String(params.get('q') || '').trim().toLocaleLowerCase('pt-BR');
  const peopleCandidates = [];
  for (const a of accounts) {
    if (q && !(a.name + ' ' + (a.username || '')).toLocaleLowerCase('pt-BR').includes(q)) continue;
    const k = keyOf(a);
    const uname = String(a.username || '').toLowerCase();
     const isEnv = isEnvAdmin(a, env);
    peopleCandidates.push({
      key: k, name: a.name, username: a.username || '', createdAt: a.createdAt || 0,
      role: roleOf(a, env),
      envAdmin: isEnv,
      suspension: isSuspended(a, now) ? { until: a.suspension.until || 0, reason: a.suspension.reason } : null,
      verified: !!a.verified, deactivated: !!a.deactivatedAt, deletionRequestedAt: a.deletionRequestedAt || 0,
      posts: postsCountByAuthor.get(a.id) || 0,
      reports: reportsByKey.get(k) || 0,
      blockedBy: blockedByKey.get(k) || 0,
      lastActivity: lastActByKey.get(k) || 0
    });
  }
  const people = peopleCandidates.sort((a, b) => b.reports - a.reports || b.lastActivity - a.lastActivity).slice(0, 60);

  // "Somente eu" fica fora da moderação, a não ser que tenha sido denunciada.
  const content = newPosts.filter(p => !['private', 'friends'].includes(p.audience) || reportedPosts.has(p.id))
    .sort((a, b) => Number(reportedPosts.has(b.id)) - Number(reportedPosts.has(a.id)) || b.createdAt - a.createdAt).slice(0, 40)
    .map(p => ({ id: p.id, author: p.author, authorKey: 'id:' + p.authorId, text: (p.text || '').slice(0, 400), createdAt: p.createdAt, community: p.communityName || '', media: p.media?.kind || p.file?.kind || '', comments: (p.comments || []).length, reported: reportedPosts.has(p.id) }));
  const commReportsCount = new Map();
  for (const r of state.communityReports || []) commReportsCount.set(r.communityId, (commReportsCount.get(r.communityId) || 0) + 1);
  const communities = (state.communities || []).map(c => ({ id: c.id, name: c.name, category: c.category, visibility: c.visibility, members: c.members?.length || 0, pending: (c.pendingRequests || []).length,
    posts: postsCountByComm.get(c.id) || 0, reports: commReportsCount.get(c.id) || 0, suspended: c.suspended ? { reason: c.suspended.reason, at: c.suspended.at } : null }));
  const pages = (state.pages || []).map(p => ({ id: p.id, name: p.name, category: p.category, followers: (p.followers || []).length, events: (p.events || []).length, suspended: p.suspended ? { reason: p.suspended.reason, at: p.suspended.at } : null }));
  const announcements = (state.announcements || []).slice().sort((a, b) => b.createdAt - a.createdAt).map(a => ({ ...a, active: !a.endedAt && (!a.until || a.until > now) }));
  const totalMem = totalmem() || 1;
  const memUsedPct = Math.max(0, Math.min(100, Math.round(((totalMem - freemem()) / totalMem) * 100)));
  const heapMb = Math.round((process.memoryUsage?.().rss || 0) / 1048576);
  const cpuCores = cpus()?.length || 1;
  const cpuLoadPct = Math.max(0, Math.min(100, Math.round(((loadavg?.()[0] || 0) / cpuCores) * 100)));
  const health = {
    accounts: accounts.length,
    posts: posts.length,
    messages: dms.length,
    media: mediaSet.size,
    dataKb: stateSizeKb(state),
    uptimeSeconds: Math.round(process.uptime?.() || 0),
    memUsedPct,
    heapMb,
    cpuLoadPct,
    monitored: true
  };
  const sharedTeam = teamView(state, viewer, env);
  const opyPages = opyPagesAdminView(state, viewer, env, now, sharedTeam);
  const opyBlogs = opyBlogsAdminView(state, viewer, env, now);
  const opyCommunities = opyCommunitiesAdminView(state, viewer, env, now, sharedTeam);
  const marketAdmin = marketAdminView(state, viewer, env, now);
  const momentosAdmin = momentosAdminView(state, viewer, env, now);
  const eventsAdmin = eventsAdminView(state, viewer, env, now);
  const jobsAdmin = jobsAdminView(state, viewer, env, now);
  const coletaAdmin = coletaAdminView(state, viewer, env, now);
  const marketOnly = level === 'marketing_manager' && !perms.pages_view && !perms.reports_view && !perms.team_view;
  if (marketOnly) {
    return {
      role,
      level,
      perms,
      viewer: { key: keyOf(viewer), name: viewer.name },
      marketAdmin,
      opyPages: { team: opyPages.team }
    };
  }
  Object.assign(kpis, {
    active30d: { now: act30.size, before: actPrev30.size },
    new30d,
    pagesTotal: opyPages?.overview?.totalPages ?? (state.pages || []).length,
    blogsTotal: opyBlogs?.overview?.totalBlogs ?? (state.opyBlogs || []).length,
    articlesTotal: opyBlogs?.overview?.totalArticles ?? 0,
    eventsTotal: eventsAdmin?.overview?.total ?? (state.events || []).length,
    jobsTotal: jobsAdmin?.overview?.total ?? (state.jobs || []).length,
    coletasTotal: coletaAdmin?.overview?.total ?? (state.coletas || []).length,
    productsTotal: marketAdmin?.kpis?.productsTotal ?? (state.marketProducts || []).length,
    ordersTotal: marketAdmin?.kpis?.ordersTotal ?? (state.marketOrders || []).length,
    salesCents: marketAdmin?.kpis?.salesCents ?? 0
  });
  const filas = { ...adminQueues(state), campanhas: boostQueue(state), contratacaoAberta: plansOpen(env), pagamentoTeste: testPayments(env) };
  const planosAdmin = adminPlansView(state, env);
  const openAlertsCount = alerts.filter(a => a.status === 'aberto').length;
  const verifCount = (filas.verificacoes || []).length;
  const plansCount = (filas.planos || []).length;
  const boostsCount = (filas.campanhas || []).length;
  const pagesCount = (opyPages?.overview?.pending || 0) + (opyPages?.overview?.pendingReports || 0);
  const blogsCount = (opyBlogs?.overview?.pendingBlogs || 0) + (opyBlogs?.overview?.pendingArticles || 0) + (opyBlogs?.overview?.pendingRevisions || 0) + (opyBlogs?.overview?.openReports || 0);
  const commCount = (opyCommunities?.overview?.pendingCount || 0) + (opyCommunities?.overview?.correctionCount || 0) + (opyCommunities?.overview?.openReports || 0);
  const marketCount = (marketAdmin?.kpis?.storesPending || 0) + (marketAdmin?.kpis?.storesCorrection || 0) + (marketAdmin?.kpis?.commissionsPending || 0);
  const momentosCount = momentosAdmin?.overview?.reportedMoments || 0;
  const eventsCount = (eventsAdmin?.overview?.pendingApproval || 0) + (eventsAdmin?.overview?.openReports || 0);
  const jobsCount = (jobsAdmin?.overview?.pendingApproval || 0) + (jobsAdmin?.overview?.rhPending || 0) + (jobsAdmin?.overview?.openReports || 0);
  const coletaCount = (coletaAdmin?.overview?.pendingApproval || 0) + (coletaAdmin?.overview?.pendingAccountability || 0) + (coletaAdmin?.overview?.pendingPayouts || 0) + (coletaAdmin?.overview?.pendingRefunds || 0) + (coletaAdmin?.overview?.openReports || 0);
  const pendingSummary = {
    total: openAlertsCount + verifCount + plansCount + boostsCount + pagesCount + blogsCount + commCount + marketCount + momentosCount + eventsCount + jobsCount + coletaCount,
    alerts: openAlertsCount,
    verifications: verifCount,
    plans: plansCount,
    boosts: boostsCount,
    pages: pagesCount,
    blogs: blogsCount,
    communities: commCount,
    market: marketCount,
    momentos: momentosCount,
    events: eventsCount,
    jobs: jobsCount,
    coletas: coletaCount
  };
  const recentActivity = [
    ...(state.adminLog || []).slice(-12).map(l => ({ kind: 'admin', icon: '🛡️', title: l.summary || l.action || 'Ação administrativa', actor: l.actorName || 'Equipe', at: l.at || 0, tab: 'registro' })),
    ...alerts.slice(0, 6).map(a => ({ kind: 'alerta', icon: '⚠️', title: `${a.kind || 'Alerta'}: ${a.reason || a.target || 'Revisão pendente'}`, actor: a.reporter || 'Sistema', at: a.at || 0, tab: 'alertas' })),
    ...accounts.slice(-8).map(a => ({ kind: 'conta', icon: '👤', title: `Nova conta cadastrada: ${a.name || a.username || 'Membro'}`, actor: a.povo || a.city || 'Etnias.site', at: a.createdAt || 0, tab: 'pessoas' })),
    ...newPosts.slice(-8).map(p => ({ kind: 'post', icon: '📝', title: `Nova publicação${p.communityName ? ` em ${p.communityName}` : ''}`, actor: p.author || 'Membro', at: p.createdAt || 0, tab: 'conteudo' })),
    ...(state.marketOrders || []).slice(-5).map(o => ({ kind: 'mercado', icon: '🛍️', title: `Pedido #${o.code || String(o.id || '').slice(0, 6)} · ${(Number(o.totalCents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`, actor: o.buyerName || 'Cliente', at: o.createdAt || 0, tab: 'mercado' }))
  ].filter(e => e.at > 0).sort((a, b) => b.at - a.at).slice(0, 10);
  const organization = (lite && reqTab !== 'organizacao') ? (orgAdminView(state, viewer, env) ? { _lite: true } : null) : orgAdminView(state, viewer, env);
  const soundsAdmin = (lite && reqTab !== 'sons') ? (soundsAdminView(state, viewer, env) ? { _lite: true } : null) : soundsAdminView(state, viewer, env);
  const paymentsAdmin = (lite && reqTab !== 'pagamentos')
    ? (perms.payments_view ? { _lite: true, kpis: {} } : null)
    : paymentsAdminView({ baseDir: localDataDir(), state, actor: viewer, env });
  if (paymentsAdmin && !paymentsAdmin._lite) pendingSummary.payments = (paymentsAdmin.kpis?.proofsPendingCount || 0) + (paymentsAdmin.kpis?.payoutsPendingCount || 0);
  const shippingAdmin = (lite && reqTab !== 'entregas')
    ? ((perms.payments_view || role === 'admin') ? { _lite: true, kpis: {} } : null)
    : shippingAdminView(state, viewer, env, localDataDir());
  if (shippingAdmin && !shippingAdmin._lite) pendingSummary.shipping = (shippingAdmin.kpis?.pendingLabels || 0) + (shippingAdmin.kpis?.problems || 0);
  const guardiaoAdmin = (lite && reqTab !== 'guardiao')
    ? (guardiaoAdminView(state, viewer, env) ? { _lite: true, stats: { denunciasPendentes: (state.guardiao?.denuncias || []).filter(d => d.status === 'pendente').length } } : null)
    : guardiaoAdminView(state, viewer, env);
  if (guardiaoAdmin) {
    pendingSummary.guardiao = guardiaoAdmin.stats?.denunciasPendentes || 0;
    pendingSummary.total += pendingSummary.guardiao;
  }
  if (lite) {
    return {
      _lite: true,
      role,
      level: level || role,
      perms,
      viewer: { key: keyOf(viewer), name: viewer.name },
      ...(role === 'admin' ? { development, ...(reqTab === 'branding' ? { branding: adminBrandingView(state) } : {}) } : {}),
      kpis,
      series,
      openAlerts: openAlertsCount,
      health,
      pendingSummary,
      recentActivity,
      opyPages: reqTab === 'opy-paginas' ? opyPages : (opyPages ? { _lite: true, overview: opyPages.overview } : null),
      opyBlogs: reqTab === 'opy-blogs' ? opyBlogs : (opyBlogs ? { _lite: true, overview: opyBlogs.overview } : null),
      opyCommunities: reqTab === 'comunidades' ? opyCommunities : (opyCommunities ? { _lite: true, overview: opyCommunities.overview } : null),
      marketAdmin: reqTab === 'mercado' ? marketAdmin : (marketAdmin ? { _lite: true, kpis: marketAdmin.kpis } : null),
      momentosAdmin: reqTab === 'momentos' ? momentosAdmin : (momentosAdmin ? { _lite: true, overview: momentosAdmin.overview } : null),
      eventsAdmin: reqTab === 'eventos' ? eventsAdmin : (eventsAdmin ? { _lite: true, overview: eventsAdmin.overview } : null),
      jobsAdmin: reqTab === 'empregos' ? jobsAdmin : (jobsAdmin ? { _lite: true, overview: jobsAdmin.overview } : null),
      coletaAdmin: reqTab === 'coleta' ? coletaAdmin : (coletaAdmin ? { _lite: true, overview: coletaAdmin.overview } : null),
      organization,
      soundsAdmin,
      paymentsAdmin,
      shippingAdmin,
      guardiaoAdmin,
      ...(reqTab === 'pendencias' ? { filas } : {}),
      ...(reqTab === 'planos' ? { planosAdmin, filas } : {}),
      ...(reqTab === 'alertas' ? { alerts } : {}),
      ...(reqTab === 'pessoas' ? { people } : {}),
      ...(reqTab === 'conteudo' ? { content } : {}),
      ...(reqTab === 'comunicados' ? { announcements, feedCampaignsAdmin: feedCampaignsAdminView(state) } : {}),
      ...(reqTab === 'registro' ? { log: registrosParaLeitor(state, (state.adminLog || []).slice(-150).reverse(), viewer, env) } : {})
    };
  }
  return { role, level: level || role, perms, viewer: { key: keyOf(viewer), name: viewer.name }, ...(role === 'admin' ? { development, branding: adminBrandingView(state) } : {}), kpis, series, alerts, openAlerts: openAlertsCount, people, content, communities, pages, opyPages, opyBlogs, opyCommunities, marketAdmin, momentosAdmin, eventsAdmin, jobsAdmin, coletaAdmin, organization, soundsAdmin, paymentsAdmin, shippingAdmin, guardiaoAdmin, announcements, feedCampaignsAdmin: feedCampaignsAdminView(state), log: registrosParaLeitor(state, (state.adminLog || []).slice(-150).reverse(), viewer, env), health, pendingSummary, recentActivity, filas, planosAdmin };
}

export function adminAction(state, actor, body, env = process.env, now = Date.now(), upload = null) {
  const teamEntry = activeTeamEntry(state, actor, env);
  const level = teamEntry?.level || '';
  const role = level === 'superadmin' || level === 'admin' ? 'admin' : (level || roleOf(actor, env));
  if (!role || (state.adminTeam?.[actor?.id]?.status === 'bloqueado' && !isEnvAdmin(actor, env))) {
    fail(403, 'Esta ação é só para quem integra a equipe administrativa ou de moderação da rede.');
  }
  touchAdminAccess(state, actor, now);
  if (paymentAdminActions.includes(body.action)) return handlePaymentAdminAction({ baseDir: localDataDir(), state, actor, body, now });
  if (rbacActions.includes(body.action)) return rbacAction(state, actor, body, env, now);
  if (opyPagesAdminActions.includes(body.action)) return opyPagesAdminAction(state, actor, body, env, now);
  if (opyBlogsAdminActions.includes(body.action)) return opyBlogsAdminAction(state, actor, body, env, now);
  if (opyCommunitiesAdminActions.includes(body.action)) return opyCommunitiesAdminAction(state, actor, body, env, now);
  if (marketAdminActions.includes(body.action)) return marketAdminAction(state, actor, body, env, now);
  if (momentosAdminActions.includes(body.action)) return momentosAdminAction(state, actor, body, env, now);
  if (eventsAdminActions.includes(body.action)) return eventsAdminAction(state, actor, body, env, now);
  if (jobsAdminActions.includes(body.action)) return jobsAdminAction(state, actor, body, env, now);
  if (coletaAdminActions.includes(body.action)) return coletaAdminAction(state, actor, body, env, now);
  if (orgActions.includes(body.action)) return orgAction(state, actor, body, env);
  if (soundActions.includes(body.action)) return soundAction(state, actor, body, env, upload);
  if (guardiaoAdminActions.includes(body.action)) return guardiaoAdminAction(state, actor, body, env, now);
  if (!['admin', 'moderator'].includes(role)) fail(403, 'Esta ação exige nível de moderação ou administração geral.');
  const adminOnly = () => { if (role !== 'admin') fail(403, 'Só administradores podem fazer isso.'); };
  const reason = text(typeof body.reason === 'string' ? body.reason : '', 300, false);
  if (brandingActions.includes(body.action)) {
    adminOnly();
    const res = brandingAction(state, actor, body, upload, now);
    log(state, actor, res.logAction, res.target, reason);
    return { removedIds: res.removedIds || [] };
  }
  if (body.action === 'admin_resolve_alert') {
    if (!['resolvido', 'dispensado'].includes(body.status)) fail(400, 'Escolha como encerrar o alerta.');
    const alert = alertsOf(state).find(a => a.id === body.alertId); if (!alert) fail(404, 'Alerta não encontrado.');
    state.adminResolutions ||= {}; state.adminResolutions[alert.id] = { status: body.status, at: now, by: keyOf(actor), byName: actor.name };
    log(state, actor, body.status === 'resolvido' ? 'Alerta resolvido' : 'Alerta dispensado', alert.targetName, reason || alert.kind);
    return {};
  }
  // Suspender comunidade ou Página: some das listas, do feed e das ações para todos; o motivo fica no registro.
  if (body.action === 'admin_suspend_space' || body.action === 'admin_reactivate_space') {
    const list = body.kind === 'community' ? state.communities : body.kind === 'page' ? state.pages : fail(400, 'Escolha comunidade ou Página.');
    const space = (list || []).find(x => x.id === body.id); if (!space) fail(404, 'Não encontrada.');
    const label = body.kind === 'community' ? 'Comunidade' : 'Página';
    if (body.action === 'admin_suspend_space') {
      if (!reason) fail(400, 'Informe o motivo da suspensão. Ele fica no registro de transparência.');
      if (space.suspended) fail(409, `Esta ${label.toLowerCase()} já está suspensa.`);
      space.suspended = { reason, at: now, by: keyOf(actor) };
      log(state, actor, `${label} suspensa`, space.name, reason);
    } else {
      if (!space.suspended) fail(409, `Esta ${label.toLowerCase()} não está suspensa.`);
      delete space.suspended;
      log(state, actor, `${label} reativada`, space.name, reason);
    }
    return {};
  }
  if (body.action === 'admin_remove_post') {
    const post = (state.posts || []).find(p => p.id === body.postId); if (!post) fail(404, 'Publicação não encontrada.');
    if (!reason) fail(400, 'Informe o motivo da remoção. Ele fica no registro de transparência.');
    state.posts = state.posts.filter(p => p.id !== post.id);
    log(state, actor, 'Publicação removida', post.author, reason);
    const removedIds = orphanMediaIds(post, state.posts);
    return { removedIds };
  }
  const target = accountByKey(state, body.userKey);
  if (['admin_suspend', 'admin_reactivate', 'admin_role', 'admin_reset_password'].includes(body.action)) {
    if (!target) fail(404, 'Pessoa não encontrada.');
    if (target.id === actor.id) fail(400, 'Você não pode aplicar esta ação a si mesmo.');
    if (roleOf(target, env) === 'admin' && role !== 'admin') fail(403, 'Moderadores não podem agir sobre administradores.');
  }
  if (body.action === 'admin_suspend') {
    if (isEnvAdmin(target, env)) fail(403, 'Administradores definidos no servidor não podem ser suspensos pelo painel.');
    if (!reason) fail(400, 'Informe o motivo da suspensão. A pessoa verá esse motivo.');
    const days = Number(body.days);
    if (!Number.isInteger(days) || days < 0 || days > 365) fail(400, 'Escolha de 0 (sem prazo) a 365 dias.');
    if (days === 0) adminOnly();
    target.suspension = { until: days ? now + days * DAY : 0, reason, by: keyOf(actor), at: now };
    target.sessions = [];
    log(state, actor, days ? `Suspensão por ${days} dia(s)` : 'Suspensão sem prazo', target.name, reason);
    return {};
  }
  if (body.action === 'admin_reactivate') {
    if (!target.suspension) fail(409, 'Esta conta não está suspensa.');
    delete target.suspension;
    log(state, actor, 'Conta reativada', target.name, reason);
    return {};
  }
  // Filas de decisão: verificação (administração e moderação) e pagamentos de plano/campanha (só administração).
  if (body.action === 'admin_verification_decide') { const r = decideVerification(state, body, actor, now); log(state, actor, r.label, r.target.name, reason || body.reason || ''); return {}; }
  if (body.action === 'admin_plan_decide') { adminOnly(); const r = decidePlanRequest(state, body, actor, env, now); log(state, actor, r.label, r.target.name, reason); return {}; }
  if (body.action === 'admin_boost_decide') { adminOnly(); const r = decideBoost(state, body, actor, env, now); log(state, actor, r.label, '', reason); return {}; }
  if (planAdminActions.includes(body.action)) { adminOnly(); const r = adminPlansAction(state, body, actor, now); log(state, actor, r.label, String(body.nome || body.boostId || ''), reason); return {}; }
  if (body.action === 'admin_verify') {
    adminOnly();
    if (!target) fail(404, 'Pessoa não encontrada.');
    if (typeof body.verified !== 'boolean') fail(400, 'Escolha verificar ou retirar o selo.');
    if (body.verified) target.verified = true; else delete target.verified;
    log(state, actor, body.verified ? 'Selo de verificação concedido' : 'Selo de verificação retirado', target.name, reason);
    return {};
  }
  if (body.action === 'admin_role') {
    adminOnly();
    if (!['', 'moderator', 'admin'].includes(body.role)) fail(400, 'Papel inválido.');
    if (isEnvAdmin(target, env)) fail(403, 'Este administrador é definido no servidor.');
    if (body.role) target.role = body.role; else delete target.role;
    log(state, actor, body.role ? `Papel: ${body.role === 'admin' ? 'administração' : 'moderação'}` : 'Papel removido', target.name, reason);
    return {};
  }
  if (body.action === 'admin_reset_password') {
    adminOnly();
    if (isEnvAdmin(target, env)) fail(403, 'Administradores definidos no servidor trocam a senha pela própria conta.');
    if (!reason) fail(400, 'Registre como a pessoa pediu a nova senha (por exemplo, "pediu pelo WhatsApp").');
    const temporary = temporaryPassword();
    target.password = hashPassword(temporary); delete target.legacyPassword; target.mustChangePassword = true; target.tempPasswordExpiresAt = now + 48 * 3600e3; target.sessions = [];
    log(state, actor, 'Senha provisória emitida', target.name, reason);
    return { temporaryPassword: temporary, targetPhone: target.phone || '', targetName: target.name || '' };
  }
  if (body.action === 'admin_announce') {
    adminOnly();
    const title = text(body.title, 80), message = text(body.text, 600);
    const link = String(body.link || '').trim();
    if (link && !/^\/[a-z0-9/?=&._%-]*$/i.test(link)) fail(400, 'O link precisa ser um endereço interno do Etnias, como /grupos/.');
    const days = Number(body.days); if (!Number.isInteger(days) || days < 1 || days > 90) fail(400, 'Escolha de 1 a 90 dias.');
    state.announcements ||= [];
    state.announcements.push({ id: randomUUID(), title, text: message, link, createdAt: now, until: now + days * DAY, by: actor.name });
    if (state.announcements.length > 100) state.announcements = state.announcements.slice(-100);
    log(state, actor, 'Comunicado publicado', title, '');
    return {};
  }
  if (body.action === 'admin_announce_end') {
    adminOnly();
    const a = (state.announcements || []).find(x => x.id === body.id); if (!a) fail(404, 'Comunicado não encontrado.');
    a.endedAt = now; log(state, actor, 'Comunicado encerrado', a.title, '');
    return {};
  }
  if (body.action === 'admin_feed_campaign_config') {
    adminOnly();
    const n = Number(body.interval);
    if (!Number.isInteger(n) || n < 3 || n > 50) fail(400, 'Escolha uma frequência entre 3 e 50 publicações.');
    const enabled = body.enabled !== false;
    const position = body.position !== undefined ? String(body.position) : feedCampaignConfigOf(state).position;
    if (!['feed_only', 'below_stories', 'below_stories_and_feed'].includes(position)) fail(400, 'Escolha uma posição válida para o banner.');
    state.feedCampaignConfig = { interval: n, enabled, position, updatedAt: now, updatedBy: actor.name };
    const posLabel = position === 'below_stories' ? 'logo abaixo dos Stories' : position === 'below_stories_and_feed' ? 'abaixo dos Stories + feed' : 'intercalado no feed';
    log(state, actor, 'Configuração do banner de feed', `A cada ${n} publicações · ${posLabel} · ${enabled ? 'ativo' : 'pausado'}`, '');
    return { config: feedCampaignConfigOf(state) };
  }
  if (body.action === 'admin_feed_campaign_save') {
    adminOnly();
    const title = text(body.title, 80);
    const description = text(body.text || '', 240, false);
    const badge = text(body.badge || 'Campanha', 32, false) || 'Campanha';
    const cta = text(body.cta || 'Saiba mais', 32, false) || 'Saiba mais';
    const link = String(body.link || '').trim();
    if (link && !/^(\/[a-z0-9/?=&._%-]*|https:\/\/\S+)$/i.test(link)) fail(400, 'Informe um link interno (ex.: /grupos/) ou endereço https://.');
    state.feedCampaigns ||= [];
    if (state.feedCampaigns.length >= 30) fail(400, 'Limite de 30 campanhas atingido. Remova alguma antiga antes de adicionar.');
    const item = {
      id: randomUUID(),
      title,
      text: description,
      badge,
      cta,
      link,
      mediaId: upload?.id || '',
      active: body.active !== false,
      createdAt: now,
      by: actor.name
    };
    state.feedCampaigns.push(item);
    log(state, actor, 'Campanha de banner criada', title, '');
    return { campaignId: item.id };
  }
  if (body.action === 'admin_feed_campaign_toggle') {
    adminOnly();
    const list = state.feedCampaigns || [];
    const idx = list.findIndex(x => x.id === body.id);
    if (idx < 0) fail(404, 'Campanha não encontrada.');
    const item = list[idx];
    const removedIds = [];
    if (body.remove) {
      list.splice(idx, 1);
      if (item.mediaId) removedIds.push(item.mediaId);
      log(state, actor, 'Campanha de banner removida', item.title, '');
      return { removedIds };
    }
    item.active = body.active !== undefined ? !!body.active : !item.active;
    log(state, actor, item.active ? 'Campanha ativada' : 'Campanha pausada', item.title, '');
    return { active: item.active };
  }
  fail(400, 'Ação desconhecida.');
}

function feedCampaignConfigOf(state) {
  const cfg = state.feedCampaignConfig || {};
  const n = Number(cfg.interval);
  const interval = Number.isInteger(n) && n >= 3 && n <= 50 ? n : 10;
  const position = ['feed_only', 'below_stories', 'below_stories_and_feed'].includes(cfg.position) ? cfg.position : 'feed_only';
  return { interval, enabled: cfg.enabled !== false, position };
}

function feedCampaignsAdminView(state) {
  const config = feedCampaignConfigOf(state);
  const items = (state.feedCampaigns || []).map(c => ({
    id: c.id,
    title: c.title,
    text: c.text || '',
    badge: c.badge || 'Campanha',
    cta: c.cta || 'Saiba mais',
    link: c.link || '',
    mediaUrl: c.mediaId ? `/api/media?id=${c.mediaId}` : '',
    active: c.active !== false,
    createdAt: c.createdAt || 0,
    by: c.by || ''
  })).reverse();
  return { config, items };
}

// Banners rotativos ativos para exibição no feed (topo abaixo dos Stories e/ou a cada N posts).
export function feedCampaignsFor(state) {
  const config = feedCampaignConfigOf(state);
  const items = config.enabled ? (state.feedCampaigns || []).filter(c => c.active !== false).map(c => ({
    id: c.id,
    title: c.title,
    text: c.text || '',
    badge: c.badge || 'Campanha',
    cta: c.cta || 'Saiba mais',
    link: c.link || '',
    mediaUrl: c.mediaId ? `/api/media?id=${c.mediaId}` : ''
  })) : [];
  return { interval: config.interval, enabled: config.enabled, position: config.position, items };
}

// Comunicados ativos que a pessoa ainda não fechou.
export function announcementsFor(state, me, now = Date.now()) {
  const closed = new Set(state.announcementDismiss?.[me.id] || []);
  return (state.announcements || []).filter(a => !a.endedAt && a.until > now && !closed.has(a.id)).slice(-3).map(a => ({ id: a.id, title: a.title, text: a.text, link: a.link }));
}
