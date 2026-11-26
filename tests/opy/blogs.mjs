// Suíte automatizada OPY Blogs v1.0 (§1–§20):
// Valida regra 1:1 conta pessoal, bloqueio de Páginas/Lojas, aprovação obrigatória estrita (sem autoaprovação),
// 7 status, editor estruturado + sanitização XSS, revisões com histórico de versões em artigos publicados,
// interações (curtir, comentar, favoritar, acompanhar, denunciar), RBAC 5 níveis e isolamento de rascunhos.
import assert from 'node:assert/strict';
import {
  blogAction, blogsHomeView, blogDetailView, articleDetailView, myBlogView,
  blogMedia, authorBlogForProfile, searchBlogs
} from '../../preview/server/blogs.mjs';
import {
  opyBlogsAdminAction, opyBlogsAdminView, DEFAULT_BLOG_CATEGORIES
} from '../../preview/server/blogs-admin.mjs';
import { rbacAction, hasPerm } from '../../preview/server/rbac.mjs';

const env = { OPY_ADMIN_USERNAMES: 'superchefe' };
const now = Date.now();
const state = {
  accounts: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Super Chefe', username: 'superchefe', createdAt: now - 10e6 },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Ana Analista', username: 'ana_analista', createdAt: now - 8e6 },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Karuã Autor', username: 'karua_autor', bio: 'Escritor indígena', createdAt: now - 5e6 },
    { id: '44444444-4444-4444-8444-444444444444', name: 'Vera Leitora', username: 'vera_leitora', createdAt: now - 2e6 },
    { id: '55555555-5555-4555-8555-555555555555', name: 'Suporte Etnias', username: 'suporte_etnias', createdAt: now - 1e6 }
  ],
  blogs: [],
  blogArticles: [],
  blogReports: [],
  blogNotices: [],
  blogAudit: [],
  adminLog: []
};

const [superAcc, analystAcc, authorAcc, readerAcc, supportAcc] = state.accounts;
const expectFail = (fn, status) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, `Esperava erro HTTP ${status}`);
  if (status) assert.equal(err.status, status, `Esperava ${status}, veio ${err.status}: ${err.message}`);
};

// 1. Configuração inicial com as 15 categorias e RBAC 5 níveis
rbacAction(state, superAcc, { action: 'admin_team_add', username: 'ana_analista', level: 'analyst', roleTitle: 'Analista Editorial' }, env, now);
rbacAction(state, superAcc, { action: 'admin_team_add', username: 'suporte_etnias', level: 'support', roleTitle: 'Suporte' }, env, now);
assert.equal(hasPerm(state, superAcc, 'blogs_approve', env), true);
assert.equal(hasPerm(state, analystAcc, 'blogs_request_correction', env), true);
assert.equal(hasPerm(state, analystAcc, 'blogs_approve', env), false);
assert.equal(hasPerm(state, supportAcc, 'blogs_view', env), true);
assert.equal(hasPerm(state, supportAcc, 'blogs_suspend', env), false);

// 2. Páginas/lojas bloqueadas; apenas conta pessoal cria 1 Blog
expectFail(() => blogAction(state, authorAcc, { action: 'blog_save', pageId: 'pg-1', title: 'Blog Loja', description: 'x', categories: ['Educação'] }, null, env), 403);
expectFail(() => blogAction(state, authorAcc, { action: 'blog_save', entityType: 'store', title: 'Loja', description: 'x', categories: ['Educação'] }, null, env), 403);

// 3. Aprovação obrigatória mesmo para Superadministrador (§5.1)
const superBlog = blogAction(state, superAcc, { action: 'blog_save', title: 'Notas da Maloca', description: 'Reflexões', categories: ['Cultura e Conhecimentos'] }, null, env, now);
assert.equal(superBlog.status, 'aguardando_aprovacao', 'Nem superadmin pode autoaprovar Blog');

// 4. Fluxo completo de criação, correção e aprovação de Blog do autor
const bDraft = blogAction(state, authorAcc, {
  action: 'blog_save',
  asDraft: true,
  title: 'Vozes do Território',
  description: 'Artigos e memórias sobre território e culturas.',
  authorBio: 'Pesquisador e contador de histórias.',
  categories: ['Território', 'Cultura e Conhecimentos']
}, null, env, now);
assert.equal(bDraft.status, 'rascunho');

// Enquanto não aprovado: invisível na home, na busca e em /perfil/
assert.equal(blogsHomeView(state, readerAcc).totalBlogs, 0);
expectFail(() => blogDetailView(state, readerAcc, bDraft.slug, env), 404);
assert.equal(authorBlogForProfile(state, readerAcc.id, authorAcc.id), null);

// Enviar para análise -> Analista pede correção -> Autor corrige e reenvia -> Superadmin aprova
const bSub = blogAction(state, authorAcc, { action: 'blog_submit' }, null, env, now);
assert.equal(bSub.status, 'aguardando_aprovacao');

// Autor não pode acessar painel administrativo nem se autoaprovar
expectFail(() => opyBlogsAdminAction(state, authorAcc, { action: 'opy_blog_approve', blogId: bDraft.blogId }, env), 403);

opyBlogsAdminAction(state, analystAcc, { action: 'opy_blog_start_review', blogId: bDraft.blogId }, env, now);
expectFail(() => opyBlogsAdminAction(state, analystAcc, { action: 'opy_blog_approve', blogId: bDraft.blogId }, env), 403);
opyBlogsAdminAction(state, analystAcc, { action: 'opy_blog_request_correction', blogId: bDraft.blogId, reason: 'Detalhar linha editorial.' }, env, now);
assert.equal(myBlogView(state, authorAcc).blog.status, 'correcao_solicitada');

blogAction(state, authorAcc, {
  action: 'blog_save',
  title: 'Vozes do Território',
  description: 'Espaço editorial independente sobre território, culturas e educação.',
  authorBio: 'Pesquisador e contador de histórias.',
  categories: ['Território', 'Educação']
}, null, env, now);
assert.equal(myBlogView(state, authorAcc).blog.status, 'aguardando_aprovacao');

opyBlogsAdminAction(state, superAcc, { action: 'opy_blog_approve', blogId: bDraft.blogId }, env, now);
opyBlogsAdminAction(state, superAcc, { action: 'opy_blog_feature', blogId: bDraft.blogId, featured: true }, env, now);

// Blog aprovado aparece no perfil, na home e na busca
assert.equal(blogsHomeView(state, readerAcc).featuredBlogs.length, 1);
assert.equal(authorBlogForProfile(state, readerAcc.id, authorAcc.id).title, 'Vozes do Território');

// 5. Tentativa de criar segundo Blog na mesma conta deve atualizar o único Blog, não criar um segundo (§4)
const sameBlog = blogAction(state, authorAcc, {
  action: 'blog_save',
  title: 'Vozes do Território Atualizado',
  description: 'Espaço editorial independente sobre território, culturas e educação.',
  categories: ['Território', 'Educação']
}, null, env, now);
assert.equal(sameBlog.blogId, bDraft.blogId);
assert.equal(state.blogs.filter(b => b.ownerId === authorAcc.id).length, 1);

// 6. Artigos: criação por blocos, sanitização XSS, rascunho isolado, aprovação individual obrigatória (§9–§10)
const draftCoverId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const draftImgId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const aRes = blogAction(state, authorAcc, {
  action: 'blog_article_save',
  asDraft: true,
  title: 'Memórias da Aldeia <script>alert(1)</script>',
  subtitle: 'Um relato sobre memória viva',
  contentType: 'Memória ou relato',
  coverId: draftCoverId,
  categories: ['História e Memória'],
  keywords: 'memória, aldeia',
  blocks: [
    { type: 'heading', text: 'Introdução' },
    { type: 'paragraph', text: 'Primeiro parágrafo com <b>texto</b>.' },
    { type: 'image', mediaId: draftImgId, caption: 'Foto do encontro' },
    { type: 'link', url: 'https://etnias.site/sobre/', label: 'Sobre' }
  ]
}, null, env, now);
assert.equal(aRes.status, 'rascunho');

// Rascunho e mídia de rascunho bloqueados para leitor comum; liberados para autor/admin
expectFail(() => articleDetailView(state, readerAcc, aRes.articleId, env), 404);
assert.equal(blogMedia(state, draftImgId, readerAcc, false), null);
assert.ok(blogMedia(state, draftImgId, authorAcc, false));
assert.ok(blogMedia(state, draftImgId, analystAcc, true));

// Sanitização de `<` e `>` nos textos
const myArt = myBlogView(state, authorAcc).articles.find(x => x.id === aRes.articleId);
assert.ok(!myArt.title.includes('<script>'));
assert.ok(!myArt.blocks[1].text.includes('<b>'));

// Enviar artigo -> aprovar artigo -> entra na home, busca e notifica seguidores do Blog
blogAction(state, authorAcc, { action: 'blog_follow', blogId: bDraft.blogId }, null, env, now);
blogAction(state, readerAcc, { action: 'blog_follow', blogId: bDraft.blogId }, null, env, now);
const subArt = blogAction(state, authorAcc, { action: 'blog_article_submit', articleId: aRes.articleId }, null, env, now);
assert.equal(subArt.status, 'aguardando_aprovacao');
expectFail(() => blogAction(state, authorAcc, { action: 'blog_article_like', articleId: aRes.articleId }, null, env, now), 404);

// Não se pode aprovar artigo de Blog não aprovado (testa com superBlog pendente)
const superArt = blogAction(state, superAcc, {
  action: 'blog_article_save',
  asDraft: false,
  title: 'Artigo em blog pendente',
  categories: ['Educação'],
  blocks: [{ type: 'paragraph', text: 'Conteúdo válido.' }]
}, null, env, now);
assert.equal(superArt.status, 'aguardando_aprovacao', 'Superadmin também não autoaprova artigo');
expectFail(() => opyBlogsAdminAction(state, superAcc, { action: 'opy_article_approve', articleId: superArt.articleId }, env, now), 400);

// Aprova o artigo do Blog aprovado
opyBlogsAdminAction(state, superAcc, { action: 'opy_article_approve', articleId: aRes.articleId }, env, now);
assert.equal(blogsHomeView(state, readerAcc).recentArticles.length, 1);
assert.equal(searchBlogs(state, readerAcc.id, 'Memórias').articles.length, 1);
assert.ok(blogMedia(state, draftImgId, readerAcc, false), 'Mídia de artigo publicado liberada');

// 7. Alterações em artigo publicado (§11): versão v1 fica no ar enquanto revisão aguarda aprovação
const revSave = blogAction(state, authorAcc, {
  action: 'blog_article_save',
  asDraft: false,
  articleId: aRes.articleId,
  title: 'Memórias da Aldeia — Edição Ampliada',
  subtitle: 'Nova versão revisada',
  contentType: 'Memória ou relato',
  categories: ['História e Memória'],
  revisionSummary: 'Ampliação do segundo bloco',
  blocks: [
    { type: 'heading', text: 'Introdução ampliada' },
    { type: 'paragraph', text: 'Texto atualizado aguardando aprovação.' }
  ]
}, null, env, now);
assert.equal(revSave.isRevision, true);
assert.equal(revSave.revisionStatus, 'aguardando_aprovacao');

// Leitor continua vendo título original v1 no ar!
const publicArtWhileReview = articleDetailView(state, readerAcc, aRes.articleId, env);
assert.ok(publicArtWhileReview.article.title.startsWith('Memórias da Aldeia'));
assert.ok(!publicArtWhileReview.article.title.includes('Ampliada'));

// Superadmin aprova revisão -> v2 entra no ar e v1 permanece no histórico de versões
opyBlogsAdminAction(state, superAcc, { action: 'opy_revision_approve', articleId: aRes.articleId }, env, now);
const publicArtV2 = articleDetailView(state, readerAcc, aRes.articleId, env);
assert.equal(publicArtV2.article.title, 'Memórias da Aldeia — Edição Ampliada');
assert.equal(publicArtV2.article.versionsCount, 2);

// 8. Interações (§14): curtir, favoritar, comentar, leitura, denúncia e suspensão
const likeRes = blogAction(state, readerAcc, { action: 'blog_article_like', articleId: aRes.articleId }, null, env, now);
assert.equal(likeRes.liked, true);
assert.equal(likeRes.likesCount, 1);
const favRes = blogAction(state, readerAcc, { action: 'blog_article_save_fav', articleId: aRes.articleId }, null, env, now);
assert.equal(favRes.saved, true);
assert.equal(blogsHomeView(state, readerAcc).favoriteArticles.length, 1);
blogAction(state, readerAcc, { action: 'blog_article_comment', articleId: aRes.articleId, text: 'Excelente leitura!' }, null, env, now);
blogAction(state, readerAcc, { action: 'blog_article_view', articleId: aRes.articleId }, null, env, now);
assert.equal(articleDetailView(state, readerAcc, aRes.articleId, env).article.views, 1);

// 9. Denúncia, categorias e auditoria (§16)
blogAction(state, readerAcc, { action: 'blog_report', blogId: bDraft.blogId, articleId: aRes.articleId, reason: 'Teste de moderação', details: 'Verificação' }, null, env, now);
const admView = opyBlogsAdminView(state, superAcc, env, now);
assert.equal(admView.categories.length, DEFAULT_BLOG_CATEGORIES.length);
assert.equal(admView.reports.length, 1);
assert.ok(admView.audit.length >= 5);

opyBlogsAdminAction(state, superAcc, { action: 'opy_blog_cat_save', name: 'Linguagens Indígenas' }, env, now);
assert.equal(opyBlogsAdminView(state, superAcc, env, now).categories.length, 16);

opyBlogsAdminAction(state, superAcc, {
  action: 'opy_blog_report_decide',
  reportId: admView.reports[0].id,
  decision: 'suspender_artigo',
  reason: 'Suspensão de teste'
}, env, now);
expectFail(() => articleDetailView(state, readerAcc, aRes.articleId, env), 404);
opyBlogsAdminAction(state, superAcc, { action: 'opy_article_reactivate', articleId: aRes.articleId, reason: 'Liberado após ajuste' }, env, now);
assert.equal(articleDetailView(state, readerAcc, aRes.articleId, env).isPublic, true);

console.log('OPY_BLOGS_V10_ALL_TESTS_PASS');
