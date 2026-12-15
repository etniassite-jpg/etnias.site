// OPY Blogs v1.0 (§1–§15, §18–§19):
// Espaço editorial para Blogs pessoais (1 por conta pessoal), fluxo obrigatório de aprovação,
// editor estruturado por blocos, revisões com histórico de versões em artigos publicados,
// home editorial, leitura, interações (curtir, comentar, favoritar, acompanhar, denunciar) e painel Meu Blog.
import { randomUUID } from 'node:crypto';
import { activeTeamEntry, hasPerm } from './rbac.mjs';
import { profileAccess } from './account.mjs';
import {
  ensureBlogsConfig,
  activeBlogCategoriesOf,
  isBlogPublic,
  isArticlePublic,
  BLOG_STATUS_LABELS,
  pushBlogNotice,
  recordBlogHistory
} from './blogs-admin.mjs';

export const ARTICLE_TYPES = [
  'Artigo',
  'Artigo científico',
  'Revista científica',
  'Revista histórica',
  'Livro',
  'Documento',
  'Texto de opinião',
  'História ou narrativa',
  'Memória ou relato',
  'Pesquisa ou estudo',
  'Texto educativo',
  'Crônica',
  'Ensaio',
  'Entrevista',
  'Análise',
  'Produção literária'
];

export const blogActions = [
  'blog_save',
  'blog_submit',
  'blog_media_upload',
  'blog_follow',
  'blog_settings',
  'blog_article_save',
  'blog_article_submit',
  'blog_article_archive',
  'blog_article_feature',
  'blog_article_delete',
  'blog_article_like',
  'blog_article_save_fav',
  'blog_article_comment',
  'blog_article_comment_delete',
  'blog_article_view',
  'blog_report'
];

export const blogUploadActions = ['blog_media_upload'];

const DAY = 864e5;
const UUID_RE = /^[a-f0-9-]{36}$/;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};
const cleanBodyText = (value, max) => {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/\r\n/g, '\n').trim().slice(0, max);
};
const plain = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const slugify = v => plain(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'blog';
const urlOf = value => {
  const v = clean(value, 300);
  if (!v) return '';
  let u;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v); } catch { fail(400, 'Link inválido.'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) fail(400, 'Use um link http:// ou https:// válido.');
  return u.href.slice(0, 300);
};

const blogsOf = state => (state.blogs ||= []);
const articlesOf = state => (state.blogArticles ||= []);
const accountById = (state, id) => (state.accounts || []).find(a => a.id === id);
const avatarUrl = id => id ? `/api/media?id=${id}` : '';
const todayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

function sumViews(map, days = 0, now = Date.now()) {
  if (!map) return 0;
  if (!days) return Object.values(map).reduce((s, n) => s + Number(n || 0), 0);
  let total = 0;
  for (let i = 0; i < days; i++) total += Number(map[todayKey(now - i * DAY)] || 0);
  return total;
}

function personInfo(state, accountId) {
  const a = accountById(state, accountId);
  if (!a) return { key: '', name: 'Autor(a) do Etnias', username: '', avatar: '', bio: '', affiliation: '' };
  return {
    key: `id:${a.id}`,
    name: a.name,
    username: a.username || '',
    avatar: a.avatarUrl || avatarUrl(a.avatarId),
    bio: a.bio || '',
    affiliation: a.affiliation || '',
    verified: !!a.verified
  };
}

function uniqueSlug(blogs, title, excludeId = '') {
  const base = slugify(title);
  let candidate = base;
  let i = 2;
  while (blogs.some(b => b.id !== excludeId && b.slug === candidate)) {
    candidate = `${base.slice(0, 52)}-${i++}`;
  }
  return candidate;
}

function cleanCategories(raw, validNames, max = 3) {
  const arr = Array.isArray(raw) ? raw : (typeof raw === 'string' ? [raw] : []);
  const out = [];
  for (const item of arr) {
    const name = clean(String(item || ''), 60);
    if (name && validNames.has(name) && !out.includes(name)) out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

function cleanKeywords(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const out = [];
  for (const item of arr) {
    const k = clean(String(item || ''), 40);
    if (k && !out.includes(k)) out.push(k);
    if (out.length >= 10) break;
  }
  return out;
}

function cleanBlocks(raw, { requireContent = false } = {}) {
  const list = Array.isArray(raw) ? raw : [];
  if (list.length > 1000) fail(400, 'Use até 1000 blocos editoriais por publicação.');
  const out = [];
  for (const b of list) {
    if (!b || typeof b !== 'object') continue;
    const type = String(b.type || '');
    if (!['heading', 'subheading', 'paragraph', 'quote', 'image', 'link', 'pagebreak'].includes(type)) continue;
    if (type === 'pagebreak') {
      out.push({ id: clean(b.id, 40) || randomUUID().slice(0, 8), type: 'pagebreak', text: clean(b.text || '', 120) });
    } else if (type === 'image') {
      const mediaId = UUID_RE.test(String(b.mediaId || '')) ? String(b.mediaId) : '';
      if (!mediaId) continue;
      out.push({ id: clean(b.id, 40) || randomUUID().slice(0, 8), type: 'image', mediaId, caption: clean(b.caption, 200) });
    } else if (type === 'link') {
      const url = urlOf(b.url || '');
      if (!url) continue;
      out.push({ id: clean(b.id, 40) || randomUUID().slice(0, 8), type: 'link', url, label: clean(b.label, 120) || url });
    } else {
      const text = cleanBodyText(b.text || '', (type === 'paragraph' || type === 'quote') ? 200000 : 600);
      if (!text) continue;
      out.push({ id: clean(b.id, 40) || randomUUID().slice(0, 8), type, text });
    }
  }
  if (requireContent && !out.some(b => b.type !== 'pagebreak')) fail(400, 'Escreva o conteúdo do artigo antes de enviar para aprovação.');
  return out;
}

function articleExcerpt(article) {
  if (article.shareDescription) return article.shareDescription;
  if (article.subtitle) return article.subtitle;
  const p = (article.blocks || []).find(b => b.type === 'paragraph' || b.type === 'quote');
  return p ? p.text.slice(0, 220) : '';
}

function readingMinutes(blocks) {
  const words = (blocks || []).reduce((n, b) => n + String(b.text || '').trim().split(/\s+/).filter(Boolean).length, 0);
  return Math.max(1, Math.round(words / 180));
}

function articleCard(state, a, blog, meId) {
  const author = personInfo(state, a.ownerId);
  const views = sumViews(a.views);
  const likesCount = Object.values(a.likes || {}).filter(Boolean).length;
  const commentsCount = (a.comments || []).length;
  return {
    id: a.id,
    blogId: blog?.id || a.blogId,
    blogSlug: blog?.slug || '',
    blogTitle: blog?.title || '',
    title: a.title,
    subtitle: a.subtitle || '',
    contentType: a.contentType || 'Artigo',
    excerpt: articleExcerpt(a),
    cover: avatarUrl(a.coverId),
    categories: a.categories || [],
    keywords: a.keywords || [],
    readingMinutes: readingMinutes(a.blocks),
    featuredInBlog: !!a.featuredInBlog,
    publishedAt: a.publishedAt || a.createdAt || 0,
    updatedAt: a.updatedAt || a.createdAt || 0,
    views,
    likesCount,
    liked: !!a.likes?.[meId],
    saved: (a.saves || []).includes(meId),
    commentsCount,
    author
  };
}

function blogCard(state, b, articles, meId) {
  const pubArts = articles.filter(a => a.blogId === b.id && isArticlePublic(a, b));
  const totalViews = pubArts.reduce((s, a) => s + sumViews(a.views), 0);
  return {
    id: b.id,
    slug: b.slug,
    title: b.title,
    description: b.description || '',
    cover: avatarUrl(b.coverId),
    categories: b.categories || [],
    featured: !!b.featured,
    createdAt: b.createdAt || 0,
    approvedAt: b.approvedAt || 0,
    followersCount: (b.followers || []).length,
    following: (b.followers || []).some(f => f.id === meId),
    articlesCount: pubArts.length,
    totalViews,
    author: personInfo(state, b.ownerId)
  };
}

export async function blogsPrepareUpload(body, account, { mediaInput, saveMedia }) {
  if (!account) fail(401, 'Entre para enviar imagens.');
  if (body.pageId || body.asPage) fail(403, 'Páginas e lojas não podem enviar mídia para Blogs.');
  const upload = mediaInput(body.media);
  if (!upload || upload.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp'].includes(upload.type)) {
    fail(400, 'Escolha uma imagem PNG, JPG ou WebP de até 2 MB.');
  }
  await saveMedia(upload.id, upload.bytes, upload.type);
  return upload;
}

// Autoriza leitura de mídias de Blogs em /api/media: mídias só de rascunho/revisão pendente ficam restritas ao autor e à moderação.
export function blogMedia(state, id, me, isStaff = false) {
  if (!UUID_RE.test(String(id || ''))) return null;
  const blogs = blogsOf(state);
  const articles = articlesOf(state);
  const blogsById = new Map(blogs.map(b => [b.id, b]));
  for (const b of blogs) {
    if (b.coverId !== id) continue;
    if (isBlogPublic(b) || b.ownerId === me?.id || isStaff) return { kind: 'image', name: 'blog-capa.jpg' };
    return null;
  }
  for (const a of articles) {
    const blog = blogsById.get(a.blogId);
    const inLive = a.coverId === id || (a.blocks || []).some(blk => blk.mediaId === id)
      || (a.versions || []).some(v => v.coverId === id || (v.blocks || []).some(blk => blk.mediaId === id));
    const inPending = a.pendingRevision && (a.pendingRevision.coverId === id || (a.pendingRevision.blocks || []).some(blk => blk.mediaId === id));
    if (!inLive && !inPending) continue;
    const isOwnerOrStaff = a.ownerId === me?.id || isStaff;
    if (inLive && isArticlePublic(a, blog)) return { kind: 'image', name: 'artigo-imagem.jpg' };
    if (isOwnerOrStaff) return { kind: 'image', name: 'artigo-imagem.jpg' };
    return null;
  }
  return null;
}

export function blogAction(state, account, body, upload = null, env = process.env, now = Date.now()) {
  if (!account) fail(401, 'Entre na sua conta pessoal para continuar.');
  // §2.1: apenas contas pessoais criam e administram Blogs (nunca páginas institucionais, lojas ou organizações).
  if (body.pageId || body.asPage || body.entityType === 'page' || body.entityType === 'store' || body.entityType === 'organization') {
    fail(403, 'Páginas institucionais, lojas e organizações não podem criar Blogs próprios. Apenas contas pessoais.');
  }
  const cfg = ensureBlogsConfig(state);
  const validCats = new Set(activeBlogCategoriesOf(state).map(c => c.name));
  const blogs = blogsOf(state);
  const articles = articlesOf(state);
  const myBlog = blogs.find(b => b.ownerId === account.id) || null;

  switch (body.action) {
    case 'blog_media_upload': {
      if (!upload) fail(400, 'Selecione uma imagem para enviar.');
      return { mediaId: upload.id, url: `/api/media?id=${upload.id}`, silent: true };
    }

    case 'blog_save': {
      const title = clean(body.title, 80, true, 'o nome ou título do Blog');
      if (title.length < 3) fail(400, 'O título do Blog precisa de pelo menos 3 caracteres.');
      const description = clean(body.description, 600, !body.asDraft, 'a apresentação do Blog');
      const authorBio = clean(body.authorBio, 600);
      const categories = cleanCategories(body.categories, validCats, 3);
      if (!body.asDraft && !categories.length) fail(400, 'Escolha pelo menos uma categoria para o Blog.');
      const coverId = body.coverId === '' ? '' : (UUID_RE.test(String(body.coverId || '')) ? String(body.coverId) : (myBlog?.coverId || ''));

      if (!myBlog) {
        // §4: somente 1 Blog por conta pessoal; §5.1: nunca autoaprova.
        const asDraft = !!body.asDraft;
        const status = asDraft ? 'rascunho' : 'aguardando_aprovacao';
        const blog = {
          id: randomUUID(),
          ownerId: account.id,
          slug: uniqueSlug(blogs, title),
          title,
          description,
          authorBio,
          categories,
          coverId,
          featured: false,
          allowComments: true,
          followers: [],
          views: {},
          status,
          createdAt: now,
          submittedAt: asDraft ? 0 : now,
          history: [{
            id: randomUUID(),
            at: now,
            byKey: `id:${account.id}`,
            byName: account.name,
            action: asDraft ? 'Rascunho do Blog criado' : 'Solicitação de Blog enviada para análise',
            fromStatus: '',
            toStatus: status,
            note: ''
          }]
        };
        blogs.push(blog);
        return { blogId: blog.id, slug: blog.slug, status };
      }

      if (myBlog.status === 'suspenso') fail(403, 'Seu Blog está suspenso no momento e não pode ser editado.');
      myBlog.title = title;
      myBlog.slug = uniqueSlug(blogs, title, myBlog.id);
      myBlog.description = description;
      myBlog.authorBio = authorBio;
      myBlog.categories = categories.length ? categories : myBlog.categories;
      myBlog.coverId = coverId;
      myBlog.updatedAt = now;

      const prev = myBlog.status;
      if (['rascunho', 'correcao_solicitada', 'recusado'].includes(prev) && !body.asDraft) {
        myBlog.status = 'aguardando_aprovacao';
        myBlog.submittedAt = now;
        myBlog.correctionNote = '';
        myBlog.rejectedReason = '';
        recordBlogHistory(myBlog, account, 'Blog reenviado para aprovação', prev, 'aguardando_aprovacao');
      } else {
        recordBlogHistory(myBlog, account, 'Apresentação do Blog atualizada', prev, myBlog.status);
      }
      return { blogId: myBlog.id, slug: myBlog.slug, status: myBlog.status };
    }

    case 'blog_submit': {
      if (!myBlog) fail(404, 'Crie primeiro os dados do seu Blog.');
      if (myBlog.status === 'suspenso') fail(403, 'Blog suspenso.');
      if (myBlog.status === 'aprovado') fail(409, 'Seu Blog já está aprovado.');
      if (['aguardando_aprovacao', 'em_analise'].includes(myBlog.status)) fail(409, 'Seu Blog já está em fila de análise.');
      if (!myBlog.title || !myBlog.description || !(myBlog.categories || []).length) {
        fail(400, 'Preencha título, apresentação e categoria antes de enviar.');
      }
      const prev = myBlog.status;
      myBlog.status = 'aguardando_aprovacao';
      myBlog.submittedAt = now;
      myBlog.correctionNote = '';
      myBlog.rejectedReason = '';
      recordBlogHistory(myBlog, account, 'Solicitação enviada para aprovação', prev, 'aguardando_aprovacao');
      return { blogId: myBlog.id, status: myBlog.status };
    }

    case 'blog_settings': {
      if (!myBlog) fail(404, 'Blog não encontrado.');
      myBlog.allowComments = body.allowComments !== false;
      myBlog.updatedAt = now;
      return { blogId: myBlog.id };
    }

    case 'blog_follow': {
      const blog = blogs.find(b => b.id === String(body.blogId || '') || b.slug === String(body.blogId || ''));
      if (!isBlogPublic(blog)) fail(404, 'Blog não encontrado.');
      if (profileAccess(state, account.id, blog.ownerId) === 'none') fail(403, 'Conteúdo indisponível.');
      blog.followers ||= [];
      const idx = blog.followers.findIndex(f => f.id === account.id);
      const following = idx < 0;
      if (following) {
        blog.followers.push({ id: account.id, at: now });
        if (blog.ownerId !== account.id) {
          pushBlogNotice(state, blog.ownerId, 'Novo seguidor no seu Blog', `${account.name} começou a acompanhar "${blog.title}".`, `/blogs/?b=${encodeURIComponent(blog.slug)}`);
        }
      } else {
        blog.followers.splice(idx, 1);
      }
      return { blogId: blog.id, following, followersCount: blog.followers.length };
    }

    case 'blog_article_save': {
      if (!myBlog) fail(400, 'Crie primeiro o seu Blog pessoal em "Meu Blog".');
      if (myBlog.status === 'suspenso' || myBlog.status === 'recusado') fail(403, 'Seu Blog não está ativo para receber novos artigos.');
      const asDraft = !!body.asDraft;
      const title = clean(body.title, 140, true, 'o título do artigo');
      if (title.length < 3) fail(400, 'O título do artigo precisa de pelo menos 3 caracteres.');
      const subtitle = clean(body.subtitle, 240);
      const contentType = ARTICLE_TYPES.includes(body.contentType) ? body.contentType : 'Artigo';
      const categories = cleanCategories(body.categories, validCats, 3);
      if (!asDraft && !categories.length) fail(400, 'Escolha pelo menos uma categoria para o artigo.');
      const keywords = cleanKeywords(body.keywords);
      const shareDescription = clean(body.shareDescription, 300);
      const blocks = cleanBlocks(body.blocks, { requireContent: !asDraft });

      const existing = body.articleId ? articles.find(a => a.id === String(body.articleId)) : null;
      if (body.articleId && !existing) fail(404, 'Artigo não encontrado.');
      if (existing && existing.ownerId !== account.id) fail(403, 'Você só pode editar artigos do seu próprio Blog.');
      if (existing && existing.status === 'suspenso') fail(403, 'Artigo suspenso pela moderação não pode ser editado.');

      const coverId = body.coverId === '' ? '' : (UUID_RE.test(String(body.coverId || '')) ? String(body.coverId) : (existing?.coverId || ''));

      // §11: alteração em artigo já publicado gera revisão pendente e preserva a versão aprovada no ar até aprovação.
      if (existing && existing.status === 'aprovado') {
        const revStatus = asDraft ? 'rascunho' : 'aguardando_aprovacao';
        existing.pendingRevision = {
          id: existing.pendingRevision?.id || randomUUID(),
          status: revStatus,
          title,
          subtitle,
          contentType,
          coverId,
          blocks,
          categories: categories.length ? categories : existing.categories,
          keywords,
          shareDescription,
          summary: clean(body.revisionSummary, 240),
          editedAt: now,
          correctionNote: ''
        };
        recordBlogHistory(existing, account, asDraft ? 'Rascunho de revisão salvo' : 'Revisão enviada para aprovação (versão anterior mantida no ar)', 'aprovado', revStatus);
        return { articleId: existing.id, status: existing.status, revisionStatus: revStatus, isRevision: true };
      }

      if (existing) {
        const prev = existing.status;
        const nextStatus = asDraft ? 'rascunho' : 'aguardando_aprovacao';
        existing.title = title;
        existing.subtitle = subtitle;
        existing.contentType = contentType;
        existing.coverId = coverId;
        existing.blocks = blocks;
        existing.categories = categories.length ? categories : existing.categories;
        existing.keywords = keywords;
        existing.shareDescription = shareDescription;
        existing.status = nextStatus;
        existing.updatedAt = now;
        if (!asDraft) {
          existing.submittedAt = now;
          existing.correctionNote = '';
          existing.rejectedReason = '';
        }
        recordBlogHistory(existing, account, asDraft ? 'Rascunho atualizado' : 'Artigo enviado para aprovação', prev, nextStatus);
        return { articleId: existing.id, status: existing.status };
      }

      const maxArticles = Number(cfg.settings.maxArticlesPerBlog || 500);
      if (articles.filter(a => a.blogId === myBlog.id).length >= maxArticles) {
        fail(429, `Limite de ${maxArticles} artigos atingido neste Blog.`);
      }

      // §10: aprovação individual obrigatória para TODOS os artigos (sem exceção).
      const initialStatus = asDraft ? 'rascunho' : 'aguardando_aprovacao';
      const article = {
        id: randomUUID(),
        blogId: myBlog.id,
        ownerId: account.id,
        title,
        subtitle,
        contentType,
        coverId,
        blocks,
        categories,
        keywords,
        shareDescription,
        status: initialStatus,
        archived: false,
        featuredInBlog: false,
        likes: {},
        saves: [],
        comments: [],
        views: {},
        versions: [],
        createdAt: now,
        updatedAt: now,
        submittedAt: asDraft ? 0 : now,
        history: [{
          id: randomUUID(),
          at: now,
          byKey: `id:${account.id}`,
          byName: account.name,
          action: asDraft ? 'Rascunho criado' : 'Artigo enviado para aprovação',
          fromStatus: '',
          toStatus: initialStatus,
          note: ''
        }]
      };
      articles.push(article);
      return { articleId: article.id, status: initialStatus };
    }

    case 'blog_article_submit': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      if (!a) fail(404, 'Artigo não encontrado.');
      if (a.ownerId !== account.id) fail(403, 'Acesso negado.');
      if (a.status === 'aprovado') {
        if (!a.pendingRevision) fail(409, 'Este artigo já está publicado.');
        a.pendingRevision.status = 'aguardando_aprovacao';
        a.pendingRevision.editedAt = now;
        recordBlogHistory(a, account, 'Revisão enviada para aprovação', 'rascunho', 'aguardando_aprovacao');
        return { articleId: a.id, revisionStatus: 'aguardando_aprovacao', isRevision: true };
      }
      if (['aguardando_aprovacao', 'em_analise'].includes(a.status)) fail(409, 'Este artigo já está em análise.');
      if (a.status === 'suspenso') fail(403, 'Artigo suspenso.');
      if (!(a.blocks || []).length || !(a.categories || []).length) fail(400, 'Complete o texto e escolha uma categoria antes de enviar.');
      const prev = a.status;
      a.status = 'aguardando_aprovacao';
      a.submittedAt = now;
      a.correctionNote = '';
      a.rejectedReason = '';
      recordBlogHistory(a, account, 'Artigo enviado para análise', prev, 'aguardando_aprovacao');
      return { articleId: a.id, status: a.status };
    }

    case 'blog_article_archive': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      if (!a) fail(404, 'Artigo não encontrado.');
      if (a.ownerId !== account.id) fail(403, 'Só o autor pode arquivar seus artigos.');
      a.archived = !a.archived;
      recordBlogHistory(a, account, a.archived ? 'Artigo arquivado pelo autor' : 'Artigo restaurado do arquivo', a.status, a.status);
      return { articleId: a.id, archived: a.archived };
    }

    case 'blog_article_feature': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      if (!a) fail(404, 'Artigo não encontrado.');
      if (a.ownerId !== account.id) fail(403, 'Só o autor pode destacar artigos no próprio Blog.');
      a.featuredInBlog = !a.featuredInBlog;
      return { articleId: a.id, featuredInBlog: a.featuredInBlog };
    }

    case 'blog_article_delete': {
      const idx = articles.findIndex(x => x.id === String(body.articleId || ''));
      if (idx < 0) fail(404, 'Artigo não encontrado.');
      const a = articles[idx];
      if (a.ownerId !== account.id) fail(403, 'Só o autor pode excluir este rascunho.');
      if (a.status === 'aprovado') fail(400, 'Artigos já publicados não podem ser apagados diretamente (para preservar versões); utilize Arquivar.');
      articles.splice(idx, 1);
      return { deleted: true };
    }

    case 'blog_article_like': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      const blog = a ? blogs.find(b => b.id === a.blogId) : null;
      if (!isArticlePublic(a, blog)) fail(404, 'Artigo indisponível.');
      if (profileAccess(state, account.id, a.ownerId) === 'none') fail(403, 'Conteúdo indisponível.');
      a.likes ||= {};
      const liked = !a.likes[account.id];
      if (liked) a.likes[account.id] = true; else delete a.likes[account.id];
      return { articleId: a.id, liked, likesCount: Object.values(a.likes).filter(Boolean).length };
    }

    case 'blog_article_save_fav': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      const blog = a ? blogs.find(b => b.id === a.blogId) : null;
      if (!isArticlePublic(a, blog)) fail(404, 'Artigo indisponível.');
      a.saves ||= [];
      const idx = a.saves.indexOf(account.id);
      const saved = idx < 0;
      if (saved) a.saves.push(account.id); else a.saves.splice(idx, 1);
      return { articleId: a.id, saved };
    }

    case 'blog_article_comment': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      const blog = a ? blogs.find(b => b.id === a.blogId) : null;
      if (!isArticlePublic(a, blog)) fail(404, 'Artigo indisponível.');
      if (cfg.settings.allowComments === false || blog.allowComments === false) fail(403, 'Os comentários estão desativados neste Blog.');
      if (profileAccess(state, account.id, a.ownerId) === 'none') fail(403, 'Não é possível comentar neste conteúdo.');
      const text = clean(body.text, 800, true, 'o comentário');
      a.comments ||= [];
      const comment = { id: randomUUID(), authorId: account.id, text, createdAt: now };
      a.comments.push(comment);
      if (a.ownerId !== account.id) {
        pushBlogNotice(state, a.ownerId, `Novo comentário em "${a.title}"`, `${account.name}: "${text.slice(0, 80)}"`, `/blogs/?a=${encodeURIComponent(a.id)}`);
      }
      return { articleId: a.id, comment: { ...comment, own: true, author: personInfo(state, account.id) } };
    }

    case 'blog_article_comment_delete': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      if (!a) fail(404, 'Artigo não encontrado.');
      const idx = (a.comments || []).findIndex(c => c.id === String(body.commentId || ''));
      if (idx < 0) fail(404, 'Comentário não encontrado.');
      const c = a.comments[idx];
      const isMod = hasPerm(state, account, 'blogs_reports_manage', env) || hasPerm(state, account, 'blogs_suspend', env);
      if (c.authorId !== account.id && a.ownerId !== account.id && !isMod) fail(403, 'Sem permissão para excluir este comentário.');
      a.comments.splice(idx, 1);
      return { articleId: a.id, commentId: c.id };
    }

    case 'blog_article_view': {
      const a = articles.find(x => x.id === String(body.articleId || ''));
      const blog = a ? blogs.find(b => b.id === a.blogId) : null;
      if (!isArticlePublic(a, blog)) return { silent: true };
      const k = todayKey(now);
      a.views ||= {}; a.views[k] = Number(a.views[k] || 0) + 1;
      blog.views ||= {}; blog.views[k] = Number(blog.views[k] || 0) + 1;
      return { silent: true };
    }

    case 'blog_report': {
      const blog = body.blogId ? blogs.find(b => b.id === String(body.blogId)) : null;
      const article = body.articleId ? articles.find(a => a.id === String(body.articleId)) : null;
      if (!blog && !article) fail(404, 'Conteúdo não encontrado.');
      const reason = clean(body.reason, 120, true, 'o motivo da denúncia');
      const details = clean(body.details, 600);
      state.blogReports ||= [];
      if (state.blogReports.some(r => r.authorId === account.id && r.blogId === (blog?.id || article?.blogId) && r.articleId === (article?.id || '') && r.status === 'aberta')) {
        fail(409, 'Você já enviou uma denúncia para este conteúdo e ela está em análise.');
      }
      state.blogReports.push({
        id: randomUUID(),
        blogId: blog?.id || article?.blogId || '',
        articleId: article?.id || '',
        targetTitle: article ? `Artigo: ${article.title}` : `Blog: ${blog.title}`,
        authorId: account.id,
        reason,
        details,
        status: 'aberta',
        createdAt: now
      });
      return { reported: true };
    }

    default:
      fail(400, 'Ação de Blog desconhecida.');
  }
}

export function blogsHomeView(state, me, params = new URLSearchParams()) {
  const cfg = ensureBlogsConfig(state);
  const blogs = blogsOf(state);
  const articles = articlesOf(state);
  const blogsById = new Map(blogs.map(b => [b.id, b]));
  const cats = activeBlogCategoriesOf(state);

  const visibleBlog = b => isBlogPublic(b) && profileAccess(state, me.id, b.ownerId) !== 'none';
  const visibleArticle = a => {
    const b = blogsById.get(a.blogId);
    return isArticlePublic(a, b) && profileAccess(state, me.id, a.ownerId) !== 'none';
  };

  const publicBlogs = blogs.filter(visibleBlog);
  const publicArticles = articles.filter(visibleArticle);

  const q = plain(params.get('q') || '').slice(0, 80);
  const cat = String(params.get('category') || '').trim();

  const matchesQ = (text) => !q || plain(text).includes(q);
  const filteredArticles = publicArticles.filter(a => {
    const b = blogsById.get(a.blogId);
    const author = personInfo(state, a.ownerId);
    const hitCat = !cat || (a.categories || []).includes(cat);
    const hitQ = matchesQ(`${a.title} ${a.subtitle || ''} ${(a.keywords || []).join(' ')} ${(a.categories || []).join(' ')} ${b?.title || ''} ${author.name}`);
    return hitCat && hitQ;
  });

  const mappedArticles = filteredArticles.map(a => articleCard(state, a, blogsById.get(a.blogId), me.id));
  const recentArticles = [...mappedArticles].sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
  const popularArticles = [...mappedArticles].sort((a, b) => (b.views + b.likesCount * 3) - (a.views + a.likesCount * 3));
  const recommendedArticles = [...mappedArticles].sort((a, b) => ((b.featuredInBlog ? 20 : 0) + b.likesCount * 2 + b.commentsCount * 2 + b.views) - ((a.featuredInBlog ? 20 : 0) + a.likesCount * 2 + a.commentsCount * 2 + a.views)).slice(0, 6);

  const mappedBlogs = publicBlogs
    .filter(b => (!cat || (b.categories || []).includes(cat)) && matchesQ(`${b.title} ${b.description || ''} ${(b.categories || []).join(' ')} ${personInfo(state, b.ownerId).name}`))
    .map(b => blogCard(state, b, publicArticles, me.id));

  const featuredBlogs = [...mappedBlogs].sort((a, b) => Number(b.featured) - Number(a.featured) || b.followersCount - a.followersCount || b.totalViews - a.totalViews).slice(0, 8);
  const followedBlogs = mappedBlogs.filter(b => b.following);
  const favoriteArticles = publicArticles.filter(a => (a.saves || []).includes(me.id)).map(a => articleCard(state, a, blogsById.get(a.blogId), me.id));
  const authors = mappedBlogs.map(b => ({ ...b.author, blogId: b.id, blogSlug: b.slug, blogTitle: b.title, articlesCount: b.articlesCount, followersCount: b.followersCount }));

  const myBlog = blogs.find(b => b.ownerId === me.id) || null;
  const myBlogSummary = myBlog ? {
    id: myBlog.id,
    slug: myBlog.slug,
    title: myBlog.title,
    status: myBlog.status,
    statusLabel: BLOG_STATUS_LABELS[myBlog.status] || myBlog.status
  } : null;

  return {
    query: String(params.get('q') || '').trim(),
    category: cat,
    categories: cats.map(c => c.name),
    articleTypes: ARTICLE_TYPES,
    totalBlogs: publicBlogs.length,
    totalArticles: publicArticles.length,
    featuredBlogs,
    recentArticles: recentArticles.slice(0, 24),
    popularArticles: popularArticles.slice(0, 12),
    recommendedArticles,
    followedBlogs,
    favoriteArticles,
    authors,
    myBlogSummary,
    settings: { allowComments: cfg.settings.allowComments !== false, allowShareToFeed: cfg.settings.allowShareToFeed !== false }
  };
}

export function blogDetailView(state, me, slugOrId, env = process.env) {
  const blogs = blogsOf(state);
  const articles = articlesOf(state);
  const b = blogs.find(x => x.slug === slugOrId || x.id === slugOrId);
  if (!b) fail(404, 'Blog não encontrado.');
  const viewerAcc = accountById(state, me.id);
  const isStaff = !!activeTeamEntry(state, viewerAcc, env) && hasPerm(state, viewerAcc, 'blogs_view', env);
  const own = b.ownerId === me.id;
  if (!isBlogPublic(b) && !own && !isStaff) fail(404, 'Este Blog não está disponível publicamente.');
  if (!own && !isStaff && profileAccess(state, me.id, b.ownerId) === 'none') fail(404, 'Blog indisponível.');

  const pubArts = articles
    .filter(a => a.blogId === b.id && (isArticlePublic(a, b) || (own && !a.archived && a.status === 'aprovado')))
    .sort((x, y) => (y.publishedAt || y.createdAt) - (x.publishedAt || x.createdAt))
    .map(a => articleCard(state, a, b, me.id));

  return {
    own,
    isPublic: isBlogPublic(b),
    blog: {
      id: b.id,
      slug: b.slug,
      title: b.title,
      description: b.description || '',
      authorBio: b.authorBio || '',
      cover: avatarUrl(b.coverId),
      categories: b.categories || [],
      status: b.status,
      statusLabel: BLOG_STATUS_LABELS[b.status] || b.status,
      featured: !!b.featured,
      allowComments: b.allowComments !== false,
      createdAt: b.createdAt || 0,
      approvedAt: b.approvedAt || 0,
      followersCount: (b.followers || []).length,
      following: (b.followers || []).some(f => f.id === me.id),
      author: personInfo(state, b.ownerId)
    },
    featuredArticles: pubArts.filter(a => a.featuredInBlog),
    articles: pubArts
  };
}

export function articleDetailView(state, me, articleId, env = process.env) {
  const cfg = ensureBlogsConfig(state);
  const blogs = blogsOf(state);
  const articles = articlesOf(state);
  const a = articles.find(x => x.id === articleId);
  if (!a) fail(404, 'Artigo não encontrado.');
  const b = blogs.find(x => x.id === a.blogId);
  const viewerAcc = accountById(state, me.id);
  const isStaff = !!activeTeamEntry(state, viewerAcc, env) && hasPerm(state, viewerAcc, 'blogs_view', env);
  const own = a.ownerId === me.id;
  const pub = isArticlePublic(a, b);
  if (!pub && !own && !isStaff) fail(404, 'Este artigo não está disponível publicamente.');
  if (!own && !isStaff && profileAccess(state, me.id, a.ownerId) === 'none') fail(404, 'Artigo indisponível.');

  const otherArticles = articles
    .filter(x => x.id !== a.id && x.ownerId === a.ownerId && isArticlePublic(x, b))
    .sort((x, y) => (y.publishedAt || y.createdAt) - (x.publishedAt || x.createdAt))
    .slice(0, 6)
    .map(x => articleCard(state, x, b, me.id));

  const comments = (a.comments || [])
    .filter(c => profileAccess(state, me.id, c.authorId) !== 'none')
    .map(c => ({
      id: c.id,
      text: c.text,
      createdAt: c.createdAt,
      own: c.authorId === me.id,
      canDelete: c.authorId === me.id || own || isStaff,
      author: personInfo(state, c.authorId)
    }));

  return {
    own,
    isPublic: pub,
    allowComments: cfg.settings.allowComments !== false && b?.allowComments !== false,
    allowShareToFeed: cfg.settings.allowShareToFeed !== false,
    article: {
      ...articleCard(state, a, b, me.id),
      shareDescription: a.shareDescription || '',
      status: a.status,
      statusLabel: BLOG_STATUS_LABELS[a.status] || a.status,
      archived: !!a.archived,
      blocks: (a.blocks || []).map(blk => blk.type === 'image' ? { ...blk, url: avatarUrl(blk.mediaId) } : blk),
      versionsCount: (a.versions || []).length,
      hasPendingRevision: own && !!a.pendingRevision
    },
    blog: b ? {
      id: b.id,
      slug: b.slug,
      title: b.title,
      description: b.description || '',
      cover: avatarUrl(b.coverId),
      followersCount: (b.followers || []).length,
      following: (b.followers || []).some(f => f.id === me.id)
    } : null,
    comments,
    otherArticles
  };
}

export function myBlogView(state, me, now = Date.now()) {
  const cfg = ensureBlogsConfig(state);
  const blogs = blogsOf(state);
  const articles = articlesOf(state);
  const b = blogs.find(x => x.ownerId === me.id) || null;
  const myArts = b
    ? articles.filter(a => a.blogId === b.id).sort((x, y) => (y.updatedAt || y.createdAt) - (x.updatedAt || x.createdAt))
    : [];

  const series = Array.from({ length: 14 }, (_, i) => {
    const start = new Date(now - (13 - i) * DAY);
    start.setHours(0, 0, 0, 0);
    const k = start.toISOString().slice(0, 10);
    const n = myArts.reduce((s, a) => s + Number(a.views?.[k] || 0), 0);
    return { day: start.getTime(), n };
  });

  const totalViews = myArts.reduce((s, a) => s + sumViews(a.views), 0);
  const views7d = myArts.reduce((s, a) => s + sumViews(a.views, 7, now), 0);
  const views30d = myArts.reduce((s, a) => s + sumViews(a.views, 30, now), 0);
  const totalLikes = myArts.reduce((s, a) => s + Object.values(a.likes || {}).filter(Boolean).length, 0);
  const totalComments = myArts.reduce((s, a) => s + (a.comments || []).length, 0);
  const totalSaves = myArts.reduce((s, a) => s + (a.saves || []).length, 0);

  return {
    categories: activeBlogCategoriesOf(state).map(c => c.name),
    articleTypes: ARTICLE_TYPES,
    settings: { maxArticlesPerBlog: cfg.settings.maxArticlesPerBlog || 500 },
    blog: b ? {
      id: b.id,
      slug: b.slug,
      title: b.title,
      description: b.description || '',
      authorBio: b.authorBio || '',
      categories: b.categories || [],
      coverId: b.coverId || '',
      cover: avatarUrl(b.coverId),
      status: b.status,
      statusLabel: BLOG_STATUS_LABELS[b.status] || b.status,
      correctionNote: b.correctionNote || '',
      rejectedReason: b.rejectedReason || '',
      suspended: b.suspended || null,
      allowComments: b.allowComments !== false,
      followersCount: (b.followers || []).length,
      createdAt: b.createdAt || 0,
      approvedAt: b.approvedAt || 0,
      history: (b.history || []).slice().reverse()
    } : null,
    articles: myArts.map(a => ({
      ...articleCard(state, a, b, me.id),
      coverId: a.coverId || '',
      shareDescription: a.shareDescription || '',
      status: a.status,
      statusLabel: BLOG_STATUS_LABELS[a.status] || a.status,
      archived: !!a.archived,
      correctionNote: a.correctionNote || '',
      rejectedReason: a.rejectedReason || '',
      suspended: a.suspended || null,
      blocks: (a.blocks || []).map(blk => blk.type === 'image' ? { ...blk, url: avatarUrl(blk.mediaId) } : blk),
      versions: (a.versions || []).slice().reverse().map(v => ({ version: v.version, title: v.title, approvedAt: v.approvedAt, approvedBy: v.approvedBy, decision: v.decision })),
      pendingRevision: a.pendingRevision ? {
        ...a.pendingRevision,
        cover: avatarUrl(a.pendingRevision.coverId),
        blocks: (a.pendingRevision.blocks || []).map(blk => blk.type === 'image' ? { ...blk, url: avatarUrl(blk.mediaId) } : blk)
      } : null,
      history: (a.history || []).slice().reverse()
    })),
    stats: b ? {
      followersCount: (b.followers || []).length,
      articlesTotal: myArts.length,
      draftsCount: myArts.filter(a => a.status === 'rascunho').length,
      pendingCount: myArts.filter(a => ['aguardando_aprovacao', 'em_analise'].includes(a.status) || ['aguardando_aprovacao', 'em_analise'].includes(a.pendingRevision?.status)).length,
      correctionsCount: myArts.filter(a => a.status === 'correcao_solicitada' || a.pendingRevision?.status === 'correcao_solicitada').length,
      publishedCount: myArts.filter(a => a.status === 'aprovado' && !a.archived).length,
      totalViews,
      views7d,
      views30d,
      totalLikes,
      totalComments,
      totalSaves,
      series
    } : null
  };
}

export function authorBlogForProfile(state, viewerId, accountId) {
  if (!accountId || profileAccess(state, viewerId, accountId) === 'none') return null;
  const b = blogsOf(state).find(x => x.ownerId === accountId && isBlogPublic(x));
  if (!b) return null;
  const arts = articlesOf(state).filter(a => a.blogId === b.id && isArticlePublic(a, b));
  return {
    id: b.id,
    slug: b.slug,
    title: b.title,
    description: b.description || '',
    articlesCount: arts.length,
    followersCount: (b.followers || []).length
  };
}

export function searchBlogs(state, viewerId, rawQuery) {
  const q = plain(rawQuery).slice(0, 80);
  if (!q) return { blogs: [], articles: [] };
  const blogs = blogsOf(state).filter(b => isBlogPublic(b) && profileAccess(state, viewerId, b.ownerId) !== 'none');
  const blogsById = new Map(blogs.map(b => [b.id, b]));
  const arts = articlesOf(state).filter(a => isArticlePublic(a, blogsById.get(a.blogId)) && profileAccess(state, viewerId, a.ownerId) !== 'none');
  const matchBlogs = blogs.filter(b => plain(`${b.title} ${b.description || ''} ${(b.categories || []).join(' ')}`).includes(q)).slice(0, 8)
    .map(b => ({ id: b.id, slug: b.slug, title: b.title, description: (b.description || '').slice(0, 140), author: personInfo(state, b.ownerId).name }));
  const matchArticles = arts.filter(a => plain(`${a.title} ${a.subtitle || ''} ${(a.keywords || []).join(' ')} ${(a.categories || []).join(' ')}`).includes(q)).slice(0, 12)
    .map(a => {
      const b = blogsById.get(a.blogId);
      return { id: a.id, title: a.title, subtitle: a.subtitle || '', blogTitle: b?.title || '', author: personInfo(state, a.ownerId).name, publishedAt: a.publishedAt || a.createdAt };
    });
  return { blogs: matchBlogs, articles: matchArticles };
}
