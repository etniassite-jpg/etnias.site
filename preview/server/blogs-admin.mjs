// Painel Administrativo Editorial — OPY Blogs v1.0 (§16–§18):
// Gestão central de Blogs pessoais, artigos, revisões de artigos publicados, categorias,
// denúncias, autores, auditoria e configurações, totalmente isolada do painel do autor.
import { randomUUID } from 'node:crypto';
import { activeTeamEntry, hasPerm, requirePerm } from './rbac.mjs';

export const opyBlogsAdminActions = [
  'opy_blog_start_review',
  'opy_blog_approve',
  'opy_blog_request_correction',
  'opy_blog_reject',
  'opy_blog_suspend',
  'opy_blog_reactivate',
  'opy_blog_feature',
  'opy_article_start_review',
  'opy_article_approve',
  'opy_article_request_correction',
  'opy_article_reject',
  'opy_article_suspend',
  'opy_article_reactivate',
  'opy_revision_approve',
  'opy_revision_request_correction',
  'opy_revision_reject',
  'opy_blog_cat_save',
  'opy_blog_cat_toggle',
  'opy_blog_report_decide',
  'opy_blogs_settings_save'
];

export const BLOG_STATUS_LABELS = {
  rascunho: 'Rascunho',
  aguardando_aprovacao: 'Aguardando aprovação',
  em_analise: 'Em análise',
  correcao_solicitada: 'Correção solicitada',
  aprovado: 'Aprovado e publicado',
  recusado: 'Recusado',
  suspenso: 'Suspenso'
};

export const DEFAULT_BLOG_CATEGORIES = [
  'Cultura e Conhecimentos',
  'Educação',
  'Literatura',
  'História e Memória',
  'Tecnologia e Inovação',
  'Meio Ambiente',
  'Território',
  'Arte e Produção Cultural',
  'Pesquisa e Estudos',
  'Sociedade',
  'Opinião e Reflexão',
  'Direitos e Cidadania',
  'Saúde e Bem-estar',
  'Notícias e Análises',
  'Outros assuntos'
];

const DEFAULT_BLOGS_SETTINGS = {
  allowComments: true,
  allowShareToFeed: true,
  allowGuestRead: false, // Na prévia/homologação respeita o middleware geral até abertura pública (§5).
  maxArticlesPerBlog: 500,
  editorialGuidelines: 'Todo Blog e todo artigo exigem análise administrativa prévia (§5.1 e §10). Alterações significativas em artigos já publicados mantêm a versão aprovada no ar até a aprovação da nova revisão.',
  moderationRules: 'Respeitar os direitos autorais, os protocolos culturais de cada povo e as normas de convivência do Etnias.site. Decisões negativas ou suspensões exigem justificativa.'
};

const DAY = 864e5;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};
const slugOf = v => clean(v, 80).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'categoria';

export function ensureBlogsConfig(state) {
  state.blogsConfig ||= {};
  if (!Array.isArray(state.blogsConfig.categories) || !state.blogsConfig.categories.length) {
    const now = Date.now();
    state.blogsConfig.categories = DEFAULT_BLOG_CATEGORIES.map((name, idx) => ({
      id: `blog-cat-${idx + 1}`,
      name,
      slug: slugOf(name),
      active: true,
      order: idx + 1,
      createdAt: now,
      updatedAt: now
    }));
  }
  state.blogsConfig.settings = { ...DEFAULT_BLOGS_SETTINGS, ...(state.blogsConfig.settings || {}) };
  return state.blogsConfig;
}

export function activeBlogCategoriesOf(state) {
  const cfg = ensureBlogsConfig(state);
  return cfg.categories
    .filter(c => c.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(c => ({ id: c.id, name: c.name, slug: c.slug || slugOf(c.name) }));
}

export const isBlogPublic = blog => !!blog && blog.status === 'aprovado' && !blog.suspended;
export const isArticlePublic = (article, blog) => !!article && article.status === 'aprovado' && !article.archived && !article.suspended && isBlogPublic(blog);

export function pushBlogNotice(state, userId, title, body, href = '/blogs/?meu=1', kind = 'blog') {
  if (!userId) return;
  state.blogNotices ||= [];
  state.blogNotices.push({ id: randomUUID(), userId, title, body, href, kind, createdAt: Date.now() });
  if (state.blogNotices.length > 500) state.blogNotices = state.blogNotices.slice(-500);
}

export function recordBlogHistory(entity, actor, action, fromStatus, toStatus, note = '', extra = {}) {
  entity.history ||= [];
  entity.history.push({
    id: randomUUID(),
    at: Date.now(),
    byKey: actor ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    fromStatus,
    toStatus,
    note,
    ...extra
  });
}

export function recordBlogAudit(state, actor, action, targetType, targetId, targetName, decision, reason = '', extra = {}) {
  state.blogAudit ||= [];
  const entry = {
    id: randomUUID(),
    at: Date.now(),
    by: `id:${actor.id}`,
    byName: actor.name,
    action,
    targetType,
    targetId,
    targetName,
    decision,
    reason,
    ...extra
  };
  state.blogAudit.push(entry);
  if (state.blogAudit.length > 2000) state.blogAudit = state.blogAudit.slice(-2000);
  state.adminLog ||= [];
  state.adminLog.push({ id: randomUUID(), at: entry.at, by: entry.by, byName: actor.name, action: `Blogs: ${action}`, target: targetName, reason, scope: 'opy_blogs' });
  if (state.adminLog.length > 2000) state.adminLog = state.adminLog.slice(-2000);
}

const blogsOf = state => (state.blogs ||= []);
const articlesOf = state => (state.blogArticles ||= []);
const accountById = (state, id) => (state.accounts || []).find(a => a.id === id);
const avatarUrl = id => id ? `/api/media?id=${id}` : '';

function authorSummary(state, accountId) {
  const a = accountById(state, accountId);
  if (!a) return { key: '', id: accountId, name: 'Autor(a) indisponível', username: '', avatar: '', bio: '', createdAt: 0 };
  return {
    key: `id:${a.id}`,
    id: a.id,
    name: a.name,
    username: a.username || '',
    avatar: a.avatarUrl || avatarUrl(a.avatarId),
    bio: a.bio || '',
    affiliation: a.affiliation || '',
    createdAt: a.createdAt || 0
  };
}

function mapAdminBlog(state, b) {
  const arts = articlesOf(state).filter(a => a.blogId === b.id);
  const views = arts.reduce((s, a) => s + Object.values(a.views || {}).reduce((x, n) => x + Number(n || 0), 0), 0);
  return {
    id: b.id,
    slug: b.slug,
    title: b.title,
    description: b.description || '',
    authorBio: b.authorBio || '',
    categories: b.categories || [],
    cover: avatarUrl(b.coverId),
    featured: !!b.featured,
    status: b.status || 'aguardando_aprovacao',
    statusLabel: BLOG_STATUS_LABELS[b.status] || b.status,
    correctionNote: b.correctionNote || '',
    rejectedReason: b.rejectedReason || '',
    suspended: b.suspended || null,
    createdAt: b.createdAt || 0,
    submittedAt: b.submittedAt || b.createdAt || 0,
    approvedAt: b.approvedAt || 0,
    approvedBy: b.approvedBy || '',
    followersCount: (b.followers || []).length,
    articlesCount: arts.length,
    publishedCount: arts.filter(a => isArticlePublic(a, b)).length,
    totalViews: views,
    author: authorSummary(state, b.ownerId),
    history: (b.history || []).slice().reverse()
  };
}

function mapAdminArticle(state, a, blogsById) {
  const blog = blogsById.get(a.blogId);
  const views = Object.values(a.views || {}).reduce((x, n) => x + Number(n || 0), 0);
  return {
    id: a.id,
    blogId: a.blogId,
    blogSlug: blog?.slug || '',
    blogTitle: blog?.title || 'Blog removido',
    blogStatus: blog?.status || 'rascunho',
    ownerId: a.ownerId,
    author: authorSummary(state, a.ownerId),
    title: a.title,
    subtitle: a.subtitle || '',
    contentType: a.contentType || 'Artigo',
    cover: avatarUrl(a.coverId),
    blocks: (a.blocks || []).map(blk => blk.type === 'image' ? { ...blk, url: avatarUrl(blk.mediaId) } : blk),
    categories: a.categories || [],
    keywords: a.keywords || [],
    shareDescription: a.shareDescription || '',
    status: a.status || 'aguardando_aprovacao',
    statusLabel: BLOG_STATUS_LABELS[a.status] || a.status,
    archived: !!a.archived,
    featuredInBlog: !!a.featuredInBlog,
    correctionNote: a.correctionNote || '',
    rejectedReason: a.rejectedReason || '',
    suspended: a.suspended || null,
    views,
    likesCount: Object.values(a.likes || {}).filter(Boolean).length,
    commentsCount: (a.comments || []).length,
    savesCount: (a.saves || []).length,
    createdAt: a.createdAt || 0,
    submittedAt: a.submittedAt || a.createdAt || 0,
    publishedAt: a.publishedAt || 0,
    updatedAt: a.updatedAt || a.createdAt || 0,
    approvedBy: a.approvedBy || '',
    versions: (a.versions || []).slice().reverse().map(v => ({
      ...v,
      cover: avatarUrl(v.coverId),
      blocks: (v.blocks || []).map(blk => blk.type === 'image' ? { ...blk, url: avatarUrl(blk.mediaId) } : blk)
    })),
    pendingRevision: a.pendingRevision ? {
      ...a.pendingRevision,
      cover: avatarUrl(a.pendingRevision.coverId),
      blocks: (a.pendingRevision.blocks || []).map(blk => blk.type === 'image' ? { ...blk, url: avatarUrl(blk.mediaId) } : blk)
    } : null,
    history: (a.history || []).slice().reverse()
  };
}

export function opyBlogsAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  const teamEntry = activeTeamEntry(state, actor, env);
  if (!teamEntry) fail(403, 'Esta área exige acesso administrativo.');
  const cfg = ensureBlogsConfig(state);
  const blogs = blogsOf(state);
  const articles = articlesOf(state);

  const findBlog = () => {
    const b = blogs.find(x => x.id === String(body.blogId || ''));
    if (!b) fail(404, 'Blog não encontrado.');
    return b;
  };
  const findArticle = () => {
    const a = articles.find(x => x.id === String(body.articleId || ''));
    if (!a) fail(404, 'Artigo não encontrado.');
    return a;
  };
  const reason = clean(body.reason, 600);

  switch (body.action) {
    case 'opy_blog_start_review': {
      if (!hasPerm(state, actor, 'blogs_approve', env) && !hasPerm(state, actor, 'blogs_request_correction', env) && !hasPerm(state, actor, 'blogs_reject', env)) {
        fail(403, 'Seu nível não permite iniciar a análise de Blogs.');
      }
      const b = findBlog();
      const prev = b.status;
      if (['aprovado', 'recusado', 'suspenso'].includes(prev)) fail(409, 'Este Blog já possui decisão final.');
      b.status = 'em_analise';
      recordBlogHistory(b, actor, 'Análise editorial iniciada', prev, 'em_analise', reason);
      recordBlogAudit(state, actor, 'Análise de Blog iniciada', 'blog', b.id, b.title, 'em_analise', reason);
      return {};
    }

    case 'opy_blog_approve': {
      requirePerm(state, actor, 'blogs_approve', env);
      const b = findBlog();
      if (b.status === 'aprovado') fail(409, 'Este Blog já está aprovado.');
      const prev = b.status;
      b.status = 'aprovado';
      b.approvedAt = now;
      b.approvedBy = actor.name;
      b.correctionNote = '';
      b.rejectedReason = '';
      delete b.suspended;
      recordBlogHistory(b, actor, 'Blog aprovado e publicado', prev, 'aprovado', reason);
      recordBlogAudit(state, actor, 'Blog aprovado', 'blog', b.id, b.title, 'aprovado', reason);
      pushBlogNotice(state, b.ownerId, 'Seu Blog foi aprovado!', `O Blog "${b.title}" já está público no Etnias.site. Agora você pode enviar artigos para análise.`, `/blogs/?b=${encodeURIComponent(b.slug)}`);
      return {};
    }

    case 'opy_blog_request_correction': {
      requirePerm(state, actor, 'blogs_request_correction', env);
      if (!reason) fail(400, 'Explique as correções necessárias para o autor.');
      const b = findBlog();
      const prev = b.status;
      b.status = 'correcao_solicitada';
      b.correctionNote = reason;
      recordBlogHistory(b, actor, 'Correção solicitada no Blog', prev, 'correcao_solicitada', reason);
      recordBlogAudit(state, actor, 'Correção solicitada em Blog', 'blog', b.id, b.title, 'correcao_solicitada', reason);
      pushBlogNotice(state, b.ownerId, `Correção solicitada em "${b.title}"`, reason, '/blogs/?meu=1&aba=blog');
      return {};
    }

    case 'opy_blog_reject': {
      requirePerm(state, actor, 'blogs_reject', env);
      if (!reason) fail(400, 'Informe o motivo da recusa.');
      const b = findBlog();
      const prev = b.status;
      b.status = 'recusado';
      b.rejectedReason = reason;
      recordBlogHistory(b, actor, 'Solicitação de Blog recusada', prev, 'recusado', reason);
      recordBlogAudit(state, actor, 'Blog recusado', 'blog', b.id, b.title, 'recusado', reason);
      pushBlogNotice(state, b.ownerId, `Solicitação de Blog recusada`, `"${b.title}": ${reason}`, '/blogs/?meu=1&aba=blog');
      return {};
    }

    case 'opy_blog_suspend': {
      requirePerm(state, actor, 'blogs_suspend', env);
      if (!reason) fail(400, 'Informe o motivo da suspensão do Blog.');
      const b = findBlog();
      const prev = b.status;
      b.prevStatus = prev !== 'suspenso' ? prev : (b.prevStatus || 'aprovado');
      b.status = 'suspenso';
      b.suspended = { at: now, by: actor.name, reason };
      recordBlogHistory(b, actor, 'Blog suspenso', prev, 'suspenso', reason);
      recordBlogAudit(state, actor, 'Blog suspenso', 'blog', b.id, b.title, 'suspenso', reason);
      pushBlogNotice(state, b.ownerId, `Seu Blog "${b.title}" foi suspenso`, reason, '/blogs/?meu=1&aba=blog');
      return {};
    }

    case 'opy_blog_reactivate': {
      requirePerm(state, actor, 'blogs_suspend', env);
      const b = findBlog();
      if (b.status !== 'suspenso') fail(409, 'Este Blog não está suspenso.');
      const next = b.prevStatus && b.prevStatus !== 'suspenso' ? b.prevStatus : 'aprovado';
      b.status = next;
      delete b.suspended;
      delete b.prevStatus;
      recordBlogHistory(b, actor, 'Blog reativado', 'suspenso', next, reason);
      recordBlogAudit(state, actor, 'Blog reativado', 'blog', b.id, b.title, next, reason);
      pushBlogNotice(state, b.ownerId, `Blog "${b.title}" reativado`, 'Seu Blog voltou a ficar disponível.', `/blogs/?b=${encodeURIComponent(b.slug)}`);
      return {};
    }

    case 'opy_blog_feature': {
      requirePerm(state, actor, 'blogs_feature', env);
      const b = findBlog();
      if (!isBlogPublic(b)) fail(400, 'Só Blogs aprovados e ativos podem ficar em destaque.');
      b.featured = typeof body.featured === 'boolean' ? body.featured : !b.featured;
      recordBlogAudit(state, actor, b.featured ? 'Blog destacado na home' : 'Destaque do Blog removido', 'blog', b.id, b.title, 'ok', reason);
      return {};
    }

    case 'opy_article_start_review': {
      if (!hasPerm(state, actor, 'blogs_approve', env) && !hasPerm(state, actor, 'blogs_request_correction', env) && !hasPerm(state, actor, 'blogs_reject', env)) {
        fail(403, 'Seu nível não permite iniciar a análise de artigos.');
      }
      const a = findArticle();
      if (a.pendingRevision && ['aguardando_aprovacao', 'correcao_solicitada'].includes(a.pendingRevision.status)) {
        a.pendingRevision.status = 'em_analise';
        recordBlogHistory(a, actor, 'Análise da revisão iniciada', 'aguardando_aprovacao', 'em_analise', reason);
        recordBlogAudit(state, actor, 'Análise de revisão iniciada', 'revision', a.id, a.title, 'em_analise', reason);
        return {};
      }
      const prev = a.status;
      if (['aprovado', 'recusado', 'suspenso'].includes(prev)) fail(409, 'Este artigo já possui decisão final.');
      a.status = 'em_analise';
      recordBlogHistory(a, actor, 'Análise do artigo iniciada', prev, 'em_analise', reason);
      recordBlogAudit(state, actor, 'Análise de artigo iniciada', 'article', a.id, a.title, 'em_analise', reason);
      return {};
    }

    case 'opy_article_approve': {
      requirePerm(state, actor, 'blogs_approve', env);
      const a = findArticle();
      const b = blogs.find(x => x.id === a.blogId);
      if (!isBlogPublic(b)) fail(400, 'Aprove primeiro o Blog do autor antes de aprovar seus artigos.');
      if (a.status === 'aprovado') fail(409, 'Este artigo já está publicado.');
      const prev = a.status;
      a.status = 'aprovado';
      a.publishedAt ||= now;
      a.approvedAt = now;
      a.approvedBy = actor.name;
      a.correctionNote = '';
      a.rejectedReason = '';
      delete a.suspended;
      if (!Array.isArray(a.versions) || !a.versions.length) {
        a.versions = [{
          version: 1,
          title: a.title,
          subtitle: a.subtitle || '',
          contentType: a.contentType || 'Artigo',
          coverId: a.coverId || '',
          blocks: a.blocks || [],
          categories: a.categories || [],
          keywords: a.keywords || [],
          shareDescription: a.shareDescription || '',
          publishedAt: a.publishedAt,
          editedAt: a.updatedAt || now,
          authorId: a.ownerId,
          authorName: authorSummary(state, a.ownerId).name,
          approvedBy: actor.name,
          approvedAt: now,
          decision: 'aprovado'
        }];
      }
      recordBlogHistory(a, actor, 'Artigo aprovado e publicado', prev, 'aprovado', reason);
      recordBlogAudit(state, actor, 'Artigo aprovado', 'article', a.id, a.title, 'aprovado', reason, { blogTitle: b.title });
      pushBlogNotice(state, a.ownerId, 'Artigo aprovado e publicado!', `"${a.title}" já pode ser lido no Blog "${b.title}".`, `/blogs/?a=${encodeURIComponent(a.id)}`);
      for (const f of b.followers || []) {
        if (f.id !== a.ownerId) {
          pushBlogNotice(state, f.id, `Novo artigo em ${b.title}`, a.title, `/blogs/?a=${encodeURIComponent(a.id)}`);
        }
      }
      return {};
    }

    case 'opy_article_request_correction': {
      requirePerm(state, actor, 'blogs_request_correction', env);
      if (!reason) fail(400, 'Informe as correções solicitadas para o autor.');
      const a = findArticle();
      const prev = a.status;
      a.status = 'correcao_solicitada';
      a.correctionNote = reason;
      recordBlogHistory(a, actor, 'Correção solicitada no artigo', prev, 'correcao_solicitada', reason);
      recordBlogAudit(state, actor, 'Correção solicitada em artigo', 'article', a.id, a.title, 'correcao_solicitada', reason);
      pushBlogNotice(state, a.ownerId, `Correção solicitada em "${a.title}"`, reason, `/blogs/?meu=1&aba=editor&editar=${encodeURIComponent(a.id)}`);
      return {};
    }

    case 'opy_article_reject': {
      requirePerm(state, actor, 'blogs_reject', env);
      if (!reason) fail(400, 'Informe o motivo da recusa do artigo.');
      const a = findArticle();
      const prev = a.status;
      a.status = 'recusado';
      a.rejectedReason = reason;
      recordBlogHistory(a, actor, 'Artigo recusado', prev, 'recusado', reason);
      recordBlogAudit(state, actor, 'Artigo recusado', 'article', a.id, a.title, 'recusado', reason);
      pushBlogNotice(state, a.ownerId, `Artigo recusado: "${a.title}"`, reason, '/blogs/?meu=1&aba=artigos');
      return {};
    }

    case 'opy_article_suspend': {
      requirePerm(state, actor, 'blogs_suspend', env);
      if (!reason) fail(400, 'Informe o motivo da suspensão.');
      const a = findArticle();
      const prev = a.status;
      a.prevStatus = prev !== 'suspenso' ? prev : (a.prevStatus || 'aprovado');
      a.status = 'suspenso';
      a.suspended = { at: now, by: actor.name, reason };
      recordBlogHistory(a, actor, 'Artigo suspenso', prev, 'suspenso', reason);
      recordBlogAudit(state, actor, 'Artigo suspenso', 'article', a.id, a.title, 'suspenso', reason);
      pushBlogNotice(state, a.ownerId, `Artigo suspenso: "${a.title}"`, reason, '/blogs/?meu=1&aba=artigos');
      return {};
    }

    case 'opy_article_reactivate': {
      requirePerm(state, actor, 'blogs_suspend', env);
      const a = findArticle();
      if (a.status !== 'suspenso') fail(409, 'Este artigo não está suspenso.');
      const next = a.prevStatus && a.prevStatus !== 'suspenso' ? a.prevStatus : 'aprovado';
      a.status = next;
      delete a.suspended;
      delete a.prevStatus;
      recordBlogHistory(a, actor, 'Artigo reativado', 'suspenso', next, reason);
      recordBlogAudit(state, actor, 'Artigo reativado', 'article', a.id, a.title, next, reason);
      pushBlogNotice(state, a.ownerId, `Artigo reativado: "${a.title}"`, 'O conteúdo voltou a ficar disponível.', `/blogs/?a=${encodeURIComponent(a.id)}`);
      return {};
    }

    case 'opy_revision_approve': {
      requirePerm(state, actor, 'blogs_approve', env);
      const a = findArticle();
      const rev = a.pendingRevision;
      if (!rev) fail(404, 'Não há revisão pendente neste artigo.');
      a.versions ||= [];
      const nextVer = (a.versions.at(-1)?.version || 1) + 1;
      a.title = rev.title;
      a.subtitle = rev.subtitle || '';
      a.contentType = rev.contentType || a.contentType || 'Artigo';
      a.coverId = rev.coverId || '';
      a.blocks = rev.blocks || [];
      a.categories = rev.categories || [];
      a.keywords = rev.keywords || [];
      a.shareDescription = rev.shareDescription || '';
      a.updatedAt = now;
      a.approvedAt = now;
      a.approvedBy = actor.name;
      a.versions.push({
        version: nextVer,
        title: a.title,
        subtitle: a.subtitle,
        contentType: a.contentType,
        coverId: a.coverId,
        blocks: a.blocks,
        categories: a.categories,
        keywords: a.keywords,
        shareDescription: a.shareDescription,
        publishedAt: a.publishedAt || now,
        editedAt: rev.editedAt || now,
        authorId: a.ownerId,
        authorName: authorSummary(state, a.ownerId).name,
        approvedBy: actor.name,
        approvedAt: now,
        decision: 'revisao_aprovada',
        summary: rev.summary || ''
      });
      delete a.pendingRevision;
      recordBlogHistory(a, actor, `Revisão v${nextVer} aprovada e publicada`, 'em_analise', 'aprovado', reason || rev.summary || '');
      recordBlogAudit(state, actor, `Revisão v${nextVer} aprovada`, 'revision', a.id, a.title, 'aprovado', reason);
      pushBlogNotice(state, a.ownerId, `Nova versão do artigo publicada!`, `A revisão v${nextVer} de "${a.title}" foi aprovada.`, `/blogs/?a=${encodeURIComponent(a.id)}`);
      return {};
    }

    case 'opy_revision_request_correction': {
      requirePerm(state, actor, 'blogs_request_correction', env);
      if (!reason) fail(400, 'Explique os ajustes necessários na revisão.');
      const a = findArticle();
      if (!a.pendingRevision) fail(404, 'Não há revisão pendente neste artigo.');
      a.pendingRevision.status = 'correcao_solicitada';
      a.pendingRevision.correctionNote = reason;
      recordBlogHistory(a, actor, 'Correção solicitada na revisão', 'aguardando_aprovacao', 'correcao_solicitada', reason);
      recordBlogAudit(state, actor, 'Correção solicitada em revisão', 'revision', a.id, a.title, 'correcao_solicitada', reason);
      pushBlogNotice(state, a.ownerId, `Ajuste solicitado na revisão de "${a.title}"`, `${reason} (a versão anterior permanece publicada)`, `/blogs/?meu=1&aba=editor&editar=${encodeURIComponent(a.id)}`);
      return {};
    }

    case 'opy_revision_reject': {
      requirePerm(state, actor, 'blogs_reject', env);
      if (!reason) fail(400, 'Informe o motivo da recusa da revisão.');
      const a = findArticle();
      if (!a.pendingRevision) fail(404, 'Não há revisão pendente neste artigo.');
      const revTitle = a.pendingRevision.title || a.title;
      delete a.pendingRevision;
      recordBlogHistory(a, actor, `Revisão recusada (versão anterior mantida): ${revTitle}`, 'em_analise', 'recusado', reason);
      recordBlogAudit(state, actor, 'Revisão recusada', 'revision', a.id, a.title, 'recusado', reason);
      pushBlogNotice(state, a.ownerId, `Revisão recusada em "${a.title}"`, `${reason} (a versão publicada anteriormente foi preservada).`, '/blogs/?meu=1&aba=artigos');
      return {};
    }

    case 'opy_blog_cat_save': {
      requirePerm(state, actor, 'blogs_categories_manage', env);
      const name = clean(body.name, 60, true, 'o nome da categoria');
      const existing = body.id ? cfg.categories.find(c => c.id === body.id) : null;
      if (cfg.categories.some(c => c.id !== existing?.id && c.name.toLowerCase() === name.toLowerCase())) {
        fail(409, 'Já existe uma categoria de Blog com esse nome.');
      }
      if (existing) {
        const oldName = existing.name;
        existing.name = name;
        existing.slug = slugOf(name);
        existing.updatedAt = now;
        blogs.forEach(b => { b.categories = (b.categories || []).map(x => x === oldName ? name : x); });
        articles.forEach(a => { a.categories = (a.categories || []).map(x => x === oldName ? name : x); });
        recordBlogAudit(state, actor, 'Categoria de Blog editada', 'category', existing.id, name, 'editada', reason);
      } else {
        const cat = { id: 'blog-cat-' + randomUUID().slice(0, 8), name, slug: slugOf(name), active: true, order: cfg.categories.length + 1, createdAt: now, updatedAt: now };
        cfg.categories.push(cat);
        recordBlogAudit(state, actor, 'Categoria de Blog criada', 'category', cat.id, name, 'criada', reason);
      }
      return {};
    }

    case 'opy_blog_cat_toggle': {
      requirePerm(state, actor, 'blogs_categories_manage', env);
      const cat = cfg.categories.find(c => c.id === body.id);
      if (!cat) fail(404, 'Categoria não encontrada.');
      cat.active = !(cat.active !== false);
      cat.updatedAt = now;
      recordBlogAudit(state, actor, cat.active ? 'Categoria ativada' : 'Categoria desativada', 'category', cat.id, cat.name, cat.active ? 'ativa' : 'inativa', reason);
      return {};
    }

    case 'opy_blog_report_decide': {
      requirePerm(state, actor, 'blogs_reports_manage', env);
      state.blogReports ||= [];
      const rep = state.blogReports.find(r => r.id === body.reportId);
      if (!rep) fail(404, 'Denúncia não encontrada.');
      const decision = String(body.decision || '');
      if (!['improcedente', 'orientacao', 'suspender_artigo', 'suspender_blog'].includes(decision)) fail(400, 'Decisão inválida.');
      if (decision !== 'improcedente' && !reason) fail(400, 'Registre a justificativa da decisão.');
      rep.status = decision === 'improcedente' ? 'arquivada' : decision;
      rep.resolvedAt = now;
      rep.resolvedBy = actor.name;
      rep.resolutionNote = reason;
      if (decision === 'suspender_artigo' && rep.articleId) {
        const a = articles.find(x => x.id === rep.articleId);
        if (a && a.status !== 'suspenso') {
          a.prevStatus = a.status;
          a.status = 'suspenso';
          a.suspended = { at: now, by: actor.name, reason };
          recordBlogHistory(a, actor, 'Artigo suspenso por denúncia', a.prevStatus, 'suspenso', reason);
          pushBlogNotice(state, a.ownerId, `Artigo suspenso: "${a.title}"`, reason, '/blogs/?meu=1&aba=artigos');
        }
      }
      if (decision === 'suspender_blog' && rep.blogId) {
        const b = blogs.find(x => x.id === rep.blogId);
        if (b && b.status !== 'suspenso') {
          b.prevStatus = b.status;
          b.status = 'suspenso';
          b.suspended = { at: now, by: actor.name, reason };
          recordBlogHistory(b, actor, 'Blog suspenso por denúncia', b.prevStatus, 'suspenso', reason);
          pushBlogNotice(state, b.ownerId, `Blog suspenso: "${b.title}"`, reason, '/blogs/?meu=1&aba=blog');
        }
      }
      recordBlogAudit(state, actor, 'Denúncia de Blog decidida', 'report', rep.id, rep.targetTitle || 'Conteúdo denunciado', decision, reason);
      return {};
    }

    case 'opy_blogs_settings_save': {
      requirePerm(state, actor, 'blogs_settings_manage', env);
      const maxA = Number(body.maxArticlesPerBlog || cfg.settings.maxArticlesPerBlog || 500);
      if (!Number.isInteger(maxA) || maxA < 10 || maxA > 5000) fail(400, 'Limite de artigos por Blog deve ficar entre 10 e 5000.');
      cfg.settings = {
        ...cfg.settings,
        allowComments: body.allowComments !== false,
        allowShareToFeed: body.allowShareToFeed !== false,
        maxArticlesPerBlog: maxA,
        editorialGuidelines: clean(body.editorialGuidelines ?? cfg.settings.editorialGuidelines, 1200),
        moderationRules: clean(body.moderationRules ?? cfg.settings.moderationRules, 1200)
      };
      recordBlogAudit(state, actor, 'Configurações de OPY Blogs atualizadas', 'settings', 'blogs', 'Módulo Blogs', 'atualizado', reason);
      return {};
    }

    default:
      fail(400, 'Ação desconhecida em OPY Blogs.');
  }
}

export function opyBlogsAdminView(state, viewer, env = process.env, now = Date.now()) {
  const cfg = ensureBlogsConfig(state);
  const blogs = blogsOf(state);
  const articles = articlesOf(state);
  const blogsById = new Map(blogs.map(b => [b.id, b]));
  const canView = hasPerm(state, viewer, 'blogs_view', env);

  const mappedBlogs = canView ? blogs.map(b => mapAdminBlog(state, b)).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)) : [];
  const mappedArticles = canView ? articles.map(a => mapAdminArticle(state, a, blogsById)).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)) : [];
  const revisions = mappedArticles.filter(a => a.pendingRevision && a.pendingRevision.status !== 'rascunho');

  const reports = canView ? (state.blogReports || []).slice().reverse().map(r => ({
    id: r.id,
    blogId: r.blogId || '',
    articleId: r.articleId || '',
    targetTitle: r.targetTitle || '',
    reason: r.reason || '',
    details: r.details || '',
    status: r.status || 'aberta',
    reporter: authorSummary(state, r.authorId),
    createdAt: r.createdAt || 0,
    resolvedAt: r.resolvedAt || 0,
    resolvedBy: r.resolvedBy || '',
    resolutionNote: r.resolutionNote || ''
  })) : [];

  const authorsMap = new Map();
  for (const b of mappedBlogs) {
    const a = b.author;
    if (!a.id) continue;
    authorsMap.set(a.id, {
      ...a,
      blogId: b.id,
      blogTitle: b.title,
      blogStatus: b.status,
      blogStatusLabel: b.statusLabel,
      articlesCount: b.articlesCount,
      publishedCount: b.publishedCount,
      totalViews: b.totalViews
    });
  }

  const pendingBlogs = blogs.filter(b => ['aguardando_aprovacao', 'em_analise'].includes(b.status)).length;
  const pendingArticles = articles.filter(a => ['aguardando_aprovacao', 'em_analise'].includes(a.status)).length;
  const pendingRevisions = articles.filter(a => a.pendingRevision && ['aguardando_aprovacao', 'em_analise'].includes(a.pendingRevision.status)).length;
  const openReports = (state.blogReports || []).filter(r => r.status === 'aberta').length;

  return {
    perms: {
      view: canView,
      approve: hasPerm(state, viewer, 'blogs_approve', env),
      requestCorrection: hasPerm(state, viewer, 'blogs_request_correction', env),
      reject: hasPerm(state, viewer, 'blogs_reject', env),
      suspend: hasPerm(state, viewer, 'blogs_suspend', env),
      feature: hasPerm(state, viewer, 'blogs_feature', env),
      categories: hasPerm(state, viewer, 'blogs_categories_manage', env),
      reports: hasPerm(state, viewer, 'blogs_reports_manage', env),
      settings: hasPerm(state, viewer, 'blogs_settings_manage', env)
    },
    overview: {
      totalBlogs: blogs.length,
      approvedBlogs: blogs.filter(b => isBlogPublic(b)).length,
      pendingBlogs,
      correctionBlogs: blogs.filter(b => b.status === 'correcao_solicitada').length,
      rejectedBlogs: blogs.filter(b => b.status === 'recusado').length,
      suspendedBlogs: blogs.filter(b => b.status === 'suspenso').length,
      totalArticles: articles.length,
      publishedArticles: articles.filter(a => isArticlePublic(a, blogsById.get(a.blogId))).length,
      pendingArticles,
      pendingRevisions,
      correctionArticles: articles.filter(a => a.status === 'correcao_solicitada' || a.pendingRevision?.status === 'correcao_solicitada').length,
      rejectedArticles: articles.filter(a => a.status === 'recusado').length,
      suspendedArticles: articles.filter(a => a.status === 'suspenso').length,
      openReports,
      authorsCount: authorsMap.size,
      totalViews: mappedBlogs.reduce((s, b) => s + b.totalViews, 0)
    },
    blogs: mappedBlogs,
    articles: mappedArticles,
    revisions,
    authors: [...authorsMap.values()],
    categories: cfg.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
    reports,
    audit: canView ? (state.blogAudit || []).slice(-200).reverse() : [],
    settings: cfg.settings
  };
}
