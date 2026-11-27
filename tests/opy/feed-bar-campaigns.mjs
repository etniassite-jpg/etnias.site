import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../../preview/server/store.mjs';
import { adminAction, adminView, feedCampaignsFor } from '../../preview/server/admin.mjs';
import { startServer } from './helpers-server.mjs';

const env = { OPY_ADMIN_USERNAMES: 'cacique' };
const mk = (id, username, extra = {}) => ({ id, username, name: username, createdAt: 1000, ...extra });

test('campanhas rotativas no feed: padrão a cada 10 posts, RBAC admin, CRUD e frequência configurável', () => {
  const adminAcc = mk('a1000000-0000-4000-8000-000000000001', 'cacique');
  const modAcc = mk('a2000000-0000-4000-8000-000000000002', 'mod', { role: 'moderator' });
  const userAcc = mk('a3000000-0000-4000-8000-000000000003', 'membro');
  const state = { accounts: [adminAcc, modAcc, userAcc], posts: [], dms: [], communities: [], adminLog: [] };

  const def = feedCampaignsFor(state);
  assert.equal(def.interval, 10);
  assert.equal(def.enabled, true);
  assert.equal(def.position, 'feed_only');
  assert.deepEqual(def.items, []);

  assert.throws(() => adminAction(state, userAcc, { action: 'admin_feed_campaign_config', interval: 5 }, env), e => e.status === 403);
  assert.throws(() => adminAction(state, modAcc, { action: 'admin_feed_campaign_config', interval: 5 }, env), e => e.status === 403);
  assert.throws(() => adminAction(state, modAcc, { action: 'admin_feed_campaign_save', title: 'X' }, env), e => e.status === 403);

  assert.throws(() => adminAction(state, adminAcc, { action: 'admin_feed_campaign_config', interval: 2 }, env), e => e.status === 400);
  assert.throws(() => adminAction(state, adminAcc, { action: 'admin_feed_campaign_config', interval: 51 }, env), e => e.status === 400);
  assert.throws(() => adminAction(state, adminAcc, { action: 'admin_feed_campaign_config', interval: 10, position: 'rodape' }, env), e => e.status === 400);
  assert.throws(() => adminAction(state, adminAcc, { action: 'admin_feed_campaign_save', title: 'Ruim', link: 'http://inseguro.test' }, env), e => e.status === 400);

  const c1 = adminAction(
    state,
    adminAcc,
    { action: 'admin_feed_campaign_save', title: 'Festival Cultural', badge: 'Evento', text: 'Participe dos encontros.', cta: 'Ver grupos', link: '/grupos/' },
    env,
    5000,
    { id: 'camp-img-1' }
  );
  assert.ok(c1.campaignId);
  assert.equal(feedCampaignsFor(state).items.length, 1);
  assert.equal(feedCampaignsFor(state).items[0].mediaUrl, '/api/media?id=camp-img-1');

  adminAction(state, adminAcc, { action: 'admin_feed_campaign_config', interval: 6, enabled: true, position: 'below_stories' }, env, 6000);
  assert.equal(feedCampaignsFor(state).interval, 6);
  assert.equal(feedCampaignsFor(state).position, 'below_stories');

  adminAction(state, adminAcc, { action: 'admin_feed_campaign_config', interval: 10, enabled: true, position: 'below_stories_and_feed' }, env, 6500);
  assert.equal(feedCampaignsFor(state).position, 'below_stories_and_feed');

  const av = adminView(state, adminAcc, undefined, env, 7000);
  assert.equal(av.feedCampaignsAdmin.config.interval, 10);
  assert.equal(av.feedCampaignsAdmin.config.position, 'below_stories_and_feed');
  assert.equal(av.feedCampaignsAdmin.items.length, 1);

  adminAction(state, adminAcc, { action: 'admin_feed_campaign_toggle', id: c1.campaignId, active: false }, env, 8000);
  assert.equal(feedCampaignsFor(state).items.length, 0);

  adminAction(state, adminAcc, { action: 'admin_feed_campaign_toggle', id: c1.campaignId, active: true }, env, 9000);
  assert.equal(feedCampaignsFor(state).items.length, 1);

  const rem = adminAction(state, adminAcc, { action: 'admin_feed_campaign_toggle', id: c1.campaignId, remove: true }, env, 10000);
  assert.deepEqual(rem.removedIds, ['camp-img-1']);
  assert.equal(feedCampaignsFor(state).items.length, 0);
});

test('servidor: filtros Textos/Menções (text) e Arquivados/Áudio (archive_audio) e snapshot com campanhas', async () => {
  const now = Date.now();
  const seed = initialState();
  const legacyAuthorId = 'b1000000-0000-4000-8000-000000000001';
  seed.accounts = [{ id: legacyAuthorId, username: 'taina', name: 'Tainá', createdAt: now - 9e6 }];
  seed.posts = [
    { id: 'p-text-long', authorId: legacyAuthorId, author: 'Tainá', text: 'Relato sobre #territorio com @cacique e mais de quinhentos caracteres. '.repeat(12), createdAt: now - 50000, audience: 'public', origin: 'preview', comments: [] },
    { id: 'p-audio', authorId: legacyAuthorId, author: 'Tainá', text: 'Canto ancestral em áudio', createdAt: now - 40000, audience: 'public', origin: 'preview', media: { id: 'aud-1', kind: 'audio', name: 'canto.ogg', bytes: 100 }, comments: [] },
    { id: 'p-file', authorId: legacyAuthorId, author: 'Tainá', text: 'Ata comunitária em PDF', createdAt: now - 35000, audience: 'public', origin: 'preview', media: { id: 'doc-1', kind: 'file', name: 'ata.pdf', bytes: 200 }, comments: [] },
    { id: 'p-legacy', authorId: legacyAuthorId, author: 'Tainá', text: 'Registro do acervo com imagem', createdAt: now - 30000, audience: 'public', origin: 'legacy', image: '/legacy/a.jpg', comments: [] },
    { id: 'p-photo', authorId: legacyAuthorId, author: 'Tainá', text: 'Foto recente #arte', createdAt: now - 20000, audience: 'public', origin: 'preview', image: '/preview/foto.jpg', comments: [] }
  ];

  const s = await startServer({ env: { OPY_ADMIN_USERNAMES: 'cacique' }, seed });
  try {
    const regAdmin = await s.api({ acceptTerms: true, action: 'register', username: 'cacique', name: 'Cacique', password: 'Senha-forte-2026', googleKey: 'cacique@example.com', phone: '11999990001' });
    assert.equal(regAdmin.status, 200);
    const cookie = regAdmin.cookie;

    const rText = await s.get('/api/community?view=posts&kind=text', { cookie });
    assert.equal(rText.status, 200);
    assert.deepEqual(rText.data.posts.map(p => p.id), ['p-text-long']);

    const rArchiveAudio = await s.get('/api/community?view=posts&kind=archive_audio', { cookie });
    assert.equal(rArchiveAudio.status, 200);
    assert.deepEqual(rArchiveAudio.data.posts.map(p => p.id), ['p-legacy', 'p-audio']);

    const rFiles = await s.get('/api/community?view=posts&kind=files', { cookie });
    assert.equal(rFiles.status, 200);
    assert.deepEqual(rFiles.data.posts.map(p => p.id), ['p-legacy', 'p-file']);

    const rAudio = await s.get('/api/community?view=posts&kind=audio', { cookie });
    assert.equal(rAudio.status, 200);
    assert.deepEqual(rAudio.data.posts.map(p => p.id), ['p-audio']);

    const add = await s.api({
      action: 'admin_feed_campaign_save',
      title: 'Semana dos Povos',
      text: 'Programação cultural.',
      link: '/grupos/',
      media: {
        name: 'banner.png',
        type: 'image/png',
        data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X8sAAAAASUVORK5CYII='
      }
    }, { cookie });
    assert.equal(add.status, 200);

    const snap = await s.get('/api/community', { cookie });
    assert.equal(snap.status, 200);
    assert.equal(snap.data.feedCampaigns.interval, 10);
    assert.equal(snap.data.feedCampaigns.enabled, true);
    assert.equal(snap.data.feedCampaigns.position, 'feed_only');
    assert.equal(snap.data.feedCampaigns.items.length, 1);
    assert.equal(snap.data.feedCampaigns.items[0].title, 'Semana dos Povos');
    assert.ok(snap.data.feedCampaigns.items[0].mediaUrl.startsWith('/api/media?id='));

    const mediaRes = await fetch(s.base + snap.data.feedCampaigns.items[0].mediaUrl, { headers: { cookie } });
    assert.equal(mediaRes.status, 200);
  } finally {
    await s.stop();
  }
});
