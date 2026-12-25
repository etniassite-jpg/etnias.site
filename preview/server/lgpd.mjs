// LGPD (art. 18): exportação dos dados da própria pessoa, consentimentos e eliminação definitiva da conta.
// RASCUNHO técnico: os textos jurídicos e os prazos precisam de revisão de advogado antes de valerem como compromisso.
import { ownMediaIds, commentMediaIds } from './post-media.mjs';
import { markStaffUsername } from './extras.mjs';

export const TERMS_VERSION = '2026-11-rascunho';
const key = id => `id:${id}`;
const UUID = /^[a-f0-9-]{36}$/;
const withoutId = (list, id) => Array.isArray(list) ? list.filter(x => x !== id) : list;

// ----- Guardião da Floresta (UTAC 038 — C6) -----
const guardiaoMediaIds = item => [...(item?.imageIds || []), item?.audioId].filter(Boolean);
function guardiaoExport(state, account) {
  const g = state.guardiao;
  if (!g || typeof g !== 'object') return null;
  const id = account.id;
  const comentarios = [];
  for (const v of g.vegetacao || []) {
    for (const c of v.comentarios || []) {
      if (c.authorId === id) comentarios.push({ vegetacaoId: v.id, id: c.id, texto: c.texto, createdAt: c.createdAt });
    }
  }
  for (const [campo, lista] of [['trilhaId', g.trilhas], ['pontoId', g.pontos]]) for (const x of lista || []) for (const c of x.comentarios || []) {
    if (c.authorId === id) comentarios.push({ [campo]: x.id, id: c.id, texto: c.texto, createdAt: c.createdAt });
  }
  return {
    denuncias: (g.denuncias || []).filter(d => d.authorId === id).map(d => ({
      id: d.id, tipo: d.tipo, descricao: d.descricao, cosmovisao: d.cosmovisao || '', comunidade: d.comunidade || '',
      data_ocorrencia: d.data_ocorrencia, latitude: d.latitude, longitude: d.longitude, anonimo: !!d.anonimo,
      autor_nome: d.anonimo ? '' : (d.autor_nome || ''), status: d.status, moderacaoNota: d.moderacaoNota || '',
      historico: d.historico || [], criadaEm: d.createdAt, atualizadaEm: d.updatedAt || d.createdAt
    })),
    pontos: (g.pontos || []).filter(p => p.authorId === id).map(p => ({
      id: p.id, nome: p.nome, categoria: p.categoria, descricao: p.descricao || '', latitude: p.latitude, longitude: p.longitude,
      precisao_m: p.precisao_m ?? null, altitude_m: p.altitude_m ?? null, criadoEm: p.createdAt
    })),
    trilhas: (g.trilhas || []).filter(t => t.authorId === id).map(t => ({
      id: t.id, nome: t.nome, descricao: t.descricao || '', pontos: t.pontos || [], distancia_m: t.distancia_m || 0,
      duracao_s: t.duracao_s || 0, criadaEm: t.createdAt
    })),
    vegetacao: (g.vegetacao || []).filter(v => v.authorId === id).map(v => ({
      id: v.id, tipo: v.tipo, nome: v.nome, especie: v.especie || '', descricao: v.descricao || '',
      latitude: v.latitude, longitude: v.longitude, criadaEm: v.createdAt
    })),
    comentarios,
    gestor: (g.gestores || []).filter(m => m.userId === id).map(m => ({ ...m })),
    avisos: (state.guardiaoNotices || []).filter(n => n.userId === id).map(n => ({ id: n.id, titulo: n.title, texto: n.body, criadoEm: n.createdAt })),
    auditoria: (g.audit || []).filter(a => a.by === `id:${id}` || a.by === id).map(a => ({ em: a.at, acao: a.action, alvo: a.target, motivo: a.reason }))
  };
}

// ----- Exportação -----
export function exportAccountData(state, account, now = Date.now()) {
  const id = account.id, me = key(id);
  const byKey = new Map((state.accounts || []).map(a => [key(a.id), a]));
  const who = k => { const a = byKey.get(k); return a ? { key: k, name: a.name, username: a.username || '' } : { key: k }; };
  const mine = (state.posts || []).filter(p => p.authorId === id);
  const comments = [];
  const reactions = [];
  const saved = [];
  for (const p of state.posts || []) {
    for (const c of p.comments || []) if (c.authorKey === me) comments.push({ postId: p.id, id: c.id, text: c.text, createdAt: c.createdAt });
    if (p.reactions?.[id]) reactions.push({ postId: p.id, reaction: p.reactions[id] });
    if (Array.isArray(p.saves) && p.saves.includes(id)) saved.push(p.id);
  }
  const mediaIds = new Set([...mine.flatMap(ownMediaIds), account.avatarId, account.coverId].filter(Boolean));
  for (const lista of ['denuncias', 'pontos', 'trilhas', 'vegetacao']) for (const x of state.guardiao?.[lista] || []) if (x.authorId === id) guardiaoMediaIds(x).forEach(m => mediaIds.add(m));
  const { password, legacyPassword, sessions, codes, totp, totpPending, ...profile } = account;
  return {
    formato: 'etnias-meus-dados-v1',
    geradoEm: new Date(now).toISOString(),
    aviso: 'Estes são os dados que o Etnias guarda sobre a sua conta. Fotos, vídeos e arquivos podem ser baixados em /api/media?id=<código> enquanto você estiver conectado(a).',
    conta: profile,
    consentimentos: account.consent || {},
    aparelhos: (sessions || []).map(s => ({ aparelho: s.device || '', criadoEm: s.createdAt || 0, expiraEm: s.expiresAt || 0 })),
    publicacoes: mine.map(p => ({ id: p.id, texto: p.text, criadaEm: p.createdAt, audiencia: p.audience, comunidade: p.communityName || '', local: p.location || '', midias: ownMediaIds(p), comentarios: (p.comments || []).length })),
    comentarios: comments,
    reacoes: reactions,
    salvos: saved,
    stories: (state.stories || []).filter(s => s.authorId === id).map(s => ({ id: s.id, texto: s.text, criadoEm: s.createdAt, midia: s.media?.id || '' })),
    mensagensDiretas: (state.dms || []).filter(m => m.fromKey === me || m.toKey === me).map(m => ({ id: m.id, de: m.fromKey === me ? 'você' : who(m.fromKey), para: m.toKey === me ? 'você' : who(m.toKey), texto: m.text, em: m.createdAt, midia: m.media?.id || '' })),
    amizades: (state.friends?.[me] || []).map(who),
    seguindo: (state.follows?.[id] || []).map(who),
    seguidores: Object.entries(state.follows || {}).filter(([, l]) => Array.isArray(l) && l.includes(me)).map(([k]) => who(key(k))),
    bloqueios: (state.chatBlocks?.[me] || []).map(who),
    comunidades: (state.communities || []).filter(c => (c.members || []).includes(me)).map(c => ({ id: c.id, nome: c.name })),
    anuncios: (state.market || []).filter(m => m.sellerId === id).map(m => ({ id: m.id, titulo: m.title, descricao: m.description, preco: m.price, fotos: m.photos || [] })),
    conversaComIara: state.etnia?.[id] || [],
    interesses: state.interests?.[id] ?? null,
    pedidosDeVerificacao: (state.verificationRequests || []).filter(v => v.userId === id),
    avisosNoAparelho: (state.pushSubscriptions?.[id] || []).length,
    arquivosDeMidia: [...mediaIds],
    guardiao: guardiaoExport(state, account),
    jogos: { turiwara: state.turiawaraRecords?.[id] || null }
  };
}

// ----- Consentimentos -----
export function recordConsent(account, kind, value, now = Date.now()) {
  account.consent ||= {};
  if (value) account.consent[kind] = kind === 'terms' ? { version: TERMS_VERSION, at: now } : { at: now };
  else delete account.consent[kind];
}
// Povo e pertencimento revelam origem étnica (dado sensível, art. 11): exigem consentimento específico, registrado e revogável.
export function sensitiveChange(account, nextBelonging, nextPovo) {
  const belongingChanged = nextBelonging !== undefined && nextBelonging !== (account.belonging || '') && nextBelonging !== '';
  const povoChanged = !!nextPovo && nextPovo !== (account.povo || '');
  return belongingChanged || povoChanged;
}

// ----- Eliminação -----
export const DELETION_GRACE_DAYS = 30;
// Pedidos antigos (feitos antes de existir a rotina) não têm prazo: ganham 30 dias novos a partir da primeira execução, nunca são apagados de surpresa.
export const dueForPurge = (account, now = Date.now()) => !!account.deletionRequestedAt && !!account.deletionDueAt && now >= account.deletionDueAt;

// Apaga a conta e tudo o que for dela; devolve os arquivos de mídia a remover do disco. Mensagens, comentários e reações vão embora;
// reposts de terceiros mantêm só um aviso de "conta excluída". O registro de moderação é mantido sem nome (prestação de contas).
export function purgeAccount(state, accountId) {
  const account = (state.accounts || []).find(a => a.id === accountId);
  if (!account) return { mediaIds: [], recordingPostIds: [] };
  const me = key(accountId);
  const media = new Set([account.avatarId, account.coverId].filter(Boolean));
  const name = account.name;
  // SEG4-2: campos que guardam NOME (não ID) só podem ser reescritos se o nome identificar uma única conta — senão a
  // purga apagava o registo de moderação de um homónimo.
  const uniqueName = (state.accounts || []).filter(a => a.name === name).length <= 1;

  const gone = new Set(), recordings = [];
  // Fotos de comentário que saem: só vão para a remoção se nenhuma outra publicação continuar a usá-las (SEG4: foto
  // reutilizada pelo post de outra pessoa era mandada apagar e quebrava a imagem de quem ficou).
  const commentGone = new Set();
  const removedPosts = [];
  state.posts = (state.posts || []).filter(p => {
    if (p.authorId !== accountId) return true;
    removedPosts.push(p);
    // As fotos dos comentários da publicação vão com ela: sem post não há comentário, logo não há a quem servir o arquivo.
    gone.add(p.id); if (p.live) recordings.push(p.id); ownMediaIds(p).forEach(m => media.add(m)); commentMediaIds(p.comments).forEach(m => commentGone.add(m)); return false;
  });
  for (const p of state.posts) {
    if (p.repostOf && (gone.has(p.repostOf.id) || p.repostOf.authorKey === me)) p.repostOf = { id: p.repostOf.id, author: 'Conta excluída', authorKey: '', createdAt: p.repostOf.createdAt, text: '', removed: true };
    if (p.comments) {
      // O comentário que sai leva a foto dele (MEGA-UTAC3: c.media[{id,kind,name}]) — fica sem dono depois da exclusão.
      p.comments = p.comments.filter(c => {
        if (c.authorKey !== me) return true;
        commentMediaIds([c]).forEach(m => commentGone.add(m));
        return false;
      });
      for (const c of p.comments) if (Array.isArray(c.likes)) c.likes = withoutId(c.likes, me);
    }
    // Live de outra pessoa (MEGA-UTAC3): o post fica, mas ela não. Seis sítios guardam o ID: convidado, inscrições,
    // espectadores, silenciados, chat e fila rápida.
    const lv = p.live;
    if (lv) {
      if (lv.guest && (lv.guest.userId === accountId || lv.guest.userId === me)) lv.guest = null;
      for (const holder of [lv.watchers, lv.invites]) if (holder) { delete holder[accountId]; delete holder[me]; }
      if (Array.isArray(lv.muted)) lv.muted = lv.muted.filter(x => x !== accountId && x !== me);
      if (Array.isArray(lv.chat)) lv.chat = lv.chat.filter(m => m.authorId !== accountId && m.authorKey !== me);
      if (Array.isArray(lv.quick)) lv.quick = lv.quick.filter(q => q?.authorId !== accountId && q?.authorKey !== me);
    }
    if (p.reactions) delete p.reactions[accountId];
    if (p.saves) p.saves = withoutId(p.saves, accountId);
    if (p.poll?.votes) delete p.poll.votes[accountId];
    if (p.mentions) p.mentions = withoutId(p.mentions, accountId);
  }
  for (const s of state.stories || []) {
    if (s.authorId === accountId && s.media?.id) media.add(s.media.id);
    // SEG4-2 do UTAC5: story_seen grava views[me.id] = Date.now() — mapa, não array (o filtro abaixo era no-op).
    if (s.views && !Array.isArray(s.views)) { delete s.views[accountId]; delete s.views[me]; }
    if (Array.isArray(s.views)) s.views = withoutId(s.views, accountId);
    if (s.reactions && !Array.isArray(s.reactions)) delete s.reactions[accountId];
  }
  state.stories = (state.stories || []).filter(s => s.authorId !== accountId);
  state.dms = (state.dms || []).filter(m => {
    const mineMsg = m.fromKey === me;
    if (mineMsg && m.media?.id) media.add(m.media.id);
    return !mineMsg && m.toKey !== me;
  });
  state.calls = (state.calls || []).filter(c => c.fromKey !== me && c.toKey !== me);
  // Chamadas em grupo (MEGA-UTAC3): members é OBJETO chaveado por "id:<uuid>" — o sem-filtro anterior tratava-o como
  // array e deixava lá o ID e o nome. startedBy e signals[] também apontam para a pessoa (SEG4).
  for (const c of state.groupCalls || []) {
    if (c.members && !Array.isArray(c.members)) {
      delete c.members[me]; delete c.members[accountId];
      // SEG4-2: só por IDENTIDADE. Filtrar por nome expulsava um homónimo ("outra Ana") da chamada.
      for (const [k, m] of Object.entries(c.members)) if (m?.userId === accountId) delete c.members[k];
    } else if (Array.isArray(c.members)) c.members = withoutId(c.members, me);
    if (Array.isArray(c.signals)) c.signals = c.signals.filter(s => s.from !== me && s.to !== me);
    if (c.startedBy === me || c.startedBy === accountId) c.startedBy = '';
  }
  for (const [k] of Object.entries(state.chatConsent || {})) if (k.split('|').includes(me)) delete state.chatConsent[k];
  for (const holder of [state.chatPreferences, state.chatTyping, state.interests, state.saberes, state.musicLikes, state.limits, state.i18n, state.etnia, state.pushSubscriptions, state.announcementDismiss]) if (holder) delete holder[accountId];
  for (const c of state.communities || []) {
    for (const f of ['members', 'admins', 'moderators', 'pendingRequests', 'invited']) if (Array.isArray(c[f])) c[f] = withoutId(c[f], me);
    // SEG4 da integração: o link de convite guarda quem o criou (createdBy = "id:<uuid>") e o histórico guarda quem entrou.
    // O registo da comunidade fica; a pessoa deixa de estar identificada.
    for (const l of c.inviteLinks || []) if (l.createdBy === me || l.createdBy === accountId) l.createdBy = '';
    for (const h of c.history || []) if (h.who === me || h.who === accountId) h.who = 'Conta excluída';
    // SEG4-2: as respostas ao pedido de entrada (communities.mjs:385) são texto livre — povo, aldeia, parentesco —
    // e ficam chaveadas pelo "id:<uuid>". Só eram apagadas se o pedido fosse aprovado/recusado, nunca na purga.
    if (c.requestAnswers) { delete c.requestAnswers[me]; delete c.requestAnswers[accountId]; }
  }
  for (const g of state.chatGroups || []) {
    for (const f of ['members', 'admins', 'invited']) if (Array.isArray(g[f])) g[f] = withoutId(g[f], me);
    for (const f of ['joinedAt', 'joinedAfter']) if (g[f]) delete g[f][me];
  }
  // Relações nos dois sentidos.
  for (const holder of [state.follows, state.friends, state.friendRequests, state.chatBlocks]) {
    if (!holder) continue;
    delete holder[accountId]; delete holder[me];
    for (const k of Object.keys(holder)) if (Array.isArray(holder[k])) holder[k] = holder[k].filter(x => x !== me && x !== accountId);
  }
  state.followEvents = (state.followEvents || []).filter(e => e.from !== accountId && e.to !== me && e.from !== me && e.to !== accountId);
  // Anúncios: da pessoa saem com as fotos; avaliações dela em anúncios de outros saem.
  state.market = (state.market || []).filter(m => {
    if (m.sellerId !== accountId) { if (m.reviews && !Array.isArray(m.reviews)) delete m.reviews[accountId]; return true; }
    for (const ph of m.photos || []) { const id = typeof ph === 'string' ? ph : ph?.id; if (UUID.test(id || '')) media.add(id); }
    return false;
  });
  state.verificationRequests = (state.verificationRequests || []).filter(v => v.userId !== accountId);
  for (const v of state.verificationRequests) if (v.decidedBy === accountId || v.decidedBy === me) v.decidedBy = '';
  for (const b of state.boosts || []) {
    if (b.userId === accountId) b.userId = '';
    // SEG4 do UTAC5: views é um mapa { "<uuid>": instante } — o alcance conta-se por Object.keys, mas o ID não pode
    // ficar (identificador persistente de quem foi apagado). impressions é o contador sem identidade que resta.
    if (b.views) { delete b.views[accountId]; delete b.views[me]; }
    if (b.payment && (b.payment.by === accountId || b.payment.by === me)) b.payment.by = '';
  }
  // Páginas: as da pessoa saem com avatar e capa; nas dos outros ela deixa de seguir, de ter papel e de constar nos eventos.
  state.pages = (state.pages || []).filter(pg => {
    if (pg.ownerId === accountId) { if (pg.avatarId) media.add(pg.avatarId); if (pg.coverId) media.add(pg.coverId); return false; }
    if (Array.isArray(pg.followers)) pg.followers = pg.followers.filter(f => f?.id !== accountId);
    if (pg.roles && typeof pg.roles === 'object') delete pg.roles[accountId];
    for (const ev of pg.events || []) { if (Array.isArray(ev.going)) ev.going = ev.going.filter(id => id !== accountId); if (ev.createdBy === accountId) ev.createdBy = ''; }
    return true;
  });
  // Registros de homologação, pedidos à IARA e histórico de @ guardam o ID (e o nome) da pessoa: saem inteiros.
  state.submissions = (state.submissions || []).filter(s => s.authorId !== accountId);
  state.iaraTickets = (state.iaraTickets || []).filter(t => t.ownerId !== accountId);
  state.usernameHistory = (state.usernameHistory || []).filter(h => h.accountId !== accountId);
  // SEG4-2: traduções. O estado da i18n é chaveado por ID (translators) e as sugestões guardam by/byName e o nome de
  // quem revisou (i18n.mjs:109). O `delete holder[accountId]` de baixo apagava state.i18n[uuid], que nunca existe.
  if (state.i18n) {
    if (state.i18n.translators) delete state.i18n.translators[accountId];
    // languages[].by guarda "id:<uuid>" de quem criou o idioma (i18n.mjs).
    for (const lang of state.i18n.languages || []) if (lang.by === me || lang.by === accountId) lang.by = '';
    for (const sug of state.i18n.suggestions || []) {
      if (sug.by === me || sug.by === accountId) { sug.by = ''; sug.byName = 'Conta excluída'; }
      if (sug.reviewedBy === name && uniqueName) sug.reviewedBy = 'Conta excluída';
    }
  }
  // Eventos e filmes de membro (MEGA-UTAC4). Saem os que a pessoa criou; eventos não têm capa hoje (só texto, local e datas —
  // por isso a coleta de capa é defensiva), filmes têm cover {id,kind,name}. Nas listas dos outros ela deixa de constar.
  state.events = (state.events || []).filter(x => {
    // SEG4 da integração: reviewedBy (events.mjs:99) guarda quem aprovou/recusou — a decisão fica, o autor não.
    if (x.reviewedBy === accountId || x.reviewedBy === me) { x.reviewedBy = ''; x.reviewedByFormer = true; }
    if (x.creatorId !== accountId) { if (Array.isArray(x.going)) x.going = withoutId(x.going, accountId); return true; }
    for (const id of [x.cover?.id, x.coverId, x.media?.id]) if (id) media.add(id);
    return false;
  });
  state.films = (state.films || []).filter(x => {
    if (x.creatorId !== accountId) return true;
    for (const id of [x.cover?.id, x.coverId, x.poster?.id]) if (id) media.add(id);
    return false;
  });
  // Pagamentos (MEGA-UTAC4): os que a pessoa fez saem. O agregado arrecadado (coletasArrecadado/mercadoPago) é valor por
  // campanha/anúncio, não dado pessoal, e fica — mas a cobrança em si carrega payerId, método e histórico: vai inteira.
  state.payments = (state.payments || []).filter(p => p.payerId !== accountId);
  // Pedidos de plano (planos.mjs): userId é o dono do pedido. Saem inteiros; nos pedidos de TERCEIROS que esta
  // pessoa decidiu, o decidedBy (UUID cru do admin) é anonimizado — a decisão fica, o autor não (igual ao adminLog).
  state.planRequests = (state.planRequests || []).filter(r => r.userId !== accountId);
  for (const r of state.planRequests) if (r.decidedBy === accountId || r.decidedBy === me) r.decidedBy = '';
  // Trilhas de Saberes (saberes.mjs): authorId/author e a capa. Saem com a capa; o progresso dos outros já é limpo abaixo.
  state.trilhas = (state.trilhas || []).filter(t => {
    if (t.authorId !== accountId) return true;
    for (const id of [t.cover?.id]) if (id) media.add(id);
    return false;
  });
  // state.saberes é chaveado por SLUG de trilha (community.mjs:422) e o valor é a lista de IDs inscritos — não é chaveado
  // por conta, ao contrário do que o delete holder[accountId] de baixo supõe. A pessoa sai de todas as listas.
  for (const [slug, list] of Object.entries(state.saberes || {})) if (Array.isArray(list)) state.saberes[slug] = list.filter(x => x !== accountId && x !== me);
  // SEG4-2: snapshot repostado por ela cujo original já não existe é a única cópia — recolhe também.
  for (const p of removedPosts) { const rp = p.repostOf; if (rp && !(state.posts || []).some(q => q.id === rp.id)) ownMediaIds(rp).forEach(m => media.add(m)); }
  // Comunicados (admin.mjs) guardam o NOME de quem publicou, não o ID.
  for (const a of state.announcements || []) if (uniqueName && a.by === name) a.by = 'Conta excluída';
  // O log de moderação grava o autor como chave "id:<uuid>" (keyOf em admin.mjs), não como o ID puro.
  for (const e of state.adminLog || []) {
    if (e.by === me || e.by === accountId) { e.by = ''; e.byName = 'Conta excluída'; }
    if (e.target === name) e.target = 'Conta excluída';
    // SEG4-2: excerpt (excerto do texto moderado) e reason citam o nome e às vezes o ID. A moderação continua registada,
    // mas sem identificar a pessoa.
    for (const f of ['byName', 'target', 'excerpt', 'reason']) {
      if (typeof e[f] !== 'string' || !e[f]) continue;
      // target/byName são nomes de OUTRAS pessoas quando o autor é terceiro — só se tocam se o nome for inequívoco.
      if ((f === 'target' || f === 'byName') && !uniqueName) continue;
      let v = e[f];
      if (name.length > 1 && uniqueName) v = v.split(name).join('Conta excluída');
      v = v.split(accountId).join('').split(accountId.toUpperCase()).join('');
      e[f] = v;
    }
  }
  // SEG4: o que ainda guardava o ID. Progresso de trilhas e sugestões dispensadas (por ID), silenciados (por chave) — os da pessoa
  // saem e ela sai das listas dos outros. Denúncias feitas por ela ficam para a moderação, sem o autor; denúncias sobre story dela
  // (com o excerto do texto) saem, porque o story já saiu. Resoluções de alerta: a de quem moderou fica sem nome; as de alertas
  // sobre a pessoa ("blocks:id:<uuid>:N") saem.
  for (const holder of [state.trilhaProgress, state.dismissedSuggestions, state.mutes]) {
    if (!holder) continue;
    delete holder[accountId]; delete holder[me];
    for (const k of Object.keys(holder)) if (Array.isArray(holder[k])) holder[k] = holder[k].filter(x => x !== me && x !== accountId);
  }
  for (const list of [state.chatReports, state.communityReports, state.storyReports]) for (const r of list || []) if (r.authorKey === me) r.authorKey = '';
  if (Array.isArray(state.storyReports)) state.storyReports = state.storyReports.filter(r => r.targetKey !== me);
  for (const [id, r] of Object.entries(state.adminResolutions || {})) {
    if (id.includes(me)) { delete state.adminResolutions[id]; continue; }
    if (r && (r.by === me || r.by === accountId)) { r.by = ''; r.byName = 'Conta excluída'; }
  }
  // SEG4-2: as fotos de comentário que saíram só vão para a remoção se NINGUÉM as usa — post, repost, comentário,
  // story, mensagem, anúncio, capa de filme, avatar/capa de página ou de conta, capa de trilha. A 1.ª versão só olhava
  // para posts e mandava apagar a foto que outra pessoa tinha no story, no avatar ou num anúncio.
  const stillUsed = new Set();
  const mark = vals => { for (const v of vals) if (v) stillUsed.add(v); };
  for (const p of state.posts || []) { mark(ownMediaIds(p)); mark(ownMediaIds(p.repostOf)); mark(commentMediaIds(p.comments)); }
  for (const s of state.stories || []) mark([s.media?.id, s.sticker?.mediaId]);
  for (const m of state.dms || []) mark([m.media?.id]);
  for (const m of state.market || []) for (const ph of m.photos || []) mark([typeof ph === 'string' ? ph : ph?.id]);
  for (const f of state.films || []) mark([f.cover?.id]);
  for (const g of state.pages || []) mark([g.avatarId, g.coverId]);
  for (const a of state.accounts || []) if (a.id !== accountId) mark([a.avatarId, a.coverId]);
  for (const t of state.trilhas || []) mark([t.cover?.id]);
  for (const id of commentGone) if (!stillUsed.has(id)) media.add(id);
  // SEG4-2 do UTAC5: a suspensão de OUTRA pessoa guarda quem a aplicou (admin.mjs:167, "id:<uuid>"). O motivo e o
  // prazo ficam (é o que a pessoa lê); o autor da decisão sai. O texto livre de `reason` NÃO é reescrito por nome —
  // reescrever prosa por nome foi o que apagou o registo de um homónimo no UTAC Coordenação.
  for (const a of state.accounts || []) if (a.suspension && (a.suspension.by === me || a.suspension.by === accountId)) a.suspension.by = '';
  // Jogos: o recorde sai; no placar publicado fica só o adversário, sem o texto e o aviso que citam o nome.
  if (state.turiawaraRecords) delete state.turiawaraRecords[accountId];
  const placares = new Set();
  for (const p of state.posts || []) for (const lado of [p.tupanScoreboard?.left, p.tupanScoreboard?.right]) {
    if (lado?.userId !== accountId) continue;
    Object.assign(lado, { userId: '', name: 'Conta excluída', avatar: '' }); p.text = 'Partida de Tupan'; placares.add(p.id);
  }
  if (placares.size) state.tupanNotifications = (state.tupanNotifications || []).filter(n => !placares.has(n.postId));
  // Guardião da Floresta (UTAC 038 — C6): conteúdo da pessoa sai; registos de curadoria ficam sem nome.
  const gg = state.guardiao;
  if (gg && typeof gg === 'object') {
    const addMedia = item => { for (const m of guardiaoMediaIds(item)) media.add(m); };
    const semAutor = (o, ...pares) => { for (const [campo, nome] of pares) if (o[campo] === accountId || o[campo] === me) { o[campo] = ''; o[nome] = 'Conta excluída'; } };
    const citaGestor = alvo => !!account.username && typeof alvo === 'string' && alvo.includes(`(@${account.username})`);
    for (const d of gg.denuncias || []) if (d.authorId === accountId) addMedia(d);
    gg.denuncias = (gg.denuncias || []).filter(d => d.authorId !== accountId);
    for (const p of gg.pontos || []) if (p.authorId === accountId) addMedia(p);
    gg.pontos = (gg.pontos || []).filter(p => p.authorId !== accountId);
    for (const t of gg.trilhas || []) if (t.authorId === accountId) addMedia(t);
    gg.trilhas = (gg.trilhas || []).filter(t => t.authorId !== accountId);
    for (const x of [...gg.pontos, ...gg.trilhas]) if (x.comentarios) x.comentarios = x.comentarios.filter(c => c.authorId !== accountId);
    for (const t of gg.terras || []) {
      semAutor(t, ['responsavelId', 'responsavelNome'], ['aprovadoPorId', 'aprovadoPorNome']);
      for (const h of t.historico || []) semAutor(h, ['byId', 'byName']);
    }
    for (const v of gg.vegetacao || []) if (v.authorId === accountId) addMedia(v);
    gg.vegetacao = (gg.vegetacao || [])
      .filter(v => v.authorId !== accountId)
      .map(v => { v.comentarios = (v.comentarios || []).filter(c => c.authorId !== accountId); return v; });
    for (const d of gg.denuncias || []) {
      for (const h of d.historico || []) if (h.byId === accountId) { h.byId = ''; h.byName = 'Conta excluída'; }
    }
    gg.gestores = (gg.gestores || []).filter(m => m.userId !== accountId);
    for (const m of gg.gestores) semAutor(m, ['cadastradoPorId', 'cadastradoPorNome'], ['responsavelAutorizacaoId', 'responsavelAutorizacaoNome']);
    state.guardiaoNotices = (state.guardiaoNotices || []).filter(n => n.userId !== accountId);
    state.guardiaoGlobalNotices = (state.guardiaoGlobalNotices || []).filter(n => n.excludeUserId !== accountId && n.authorId !== accountId);
    for (const a of gg.audit || []) {
      semAutor(a, ['actorId', 'actorName']);
      if (a.by === accountId || a.by === me) { a.by = ''; a.byName = 'Conta excluída'; }
      if (a.target === name || citaGestor(a.target)) a.target = 'Conta excluída';
    }
    for (const a of state.adminLog || []) {
      if (a.scope !== 'guardiao') continue;
      if (a.by === accountId || a.by === me) { a.by = ''; a.byName = 'Conta excluída'; }
      if (a.target === name || citaGestor(a.target)) a.target = 'Conta excluída';
    }
  }
  const purged = state.accounts.find(a => a.id === accountId);
  if (purged?.username) markStaffUsername(state, purged.username);
  state.accounts = state.accounts.filter(a => a.id !== accountId);
  return { mediaIds: [...media].filter(id => UUID.test(id)), recordingPostIds: recordings.filter(id => UUID.test(id)) };
}
