import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../../preview/server/store.mjs';
import { startServer } from './helpers-server.mjs';

test('Filtros rápidos do feed: Seguindo, Geral, Textos/Links, Documentos (sem vazar texto/#), Lugares e Música', async () => {
  const now = Date.now();
  const seed = initialState();
  const betoId = 'b2000000-0000-4000-8000-000000000002';
  const caioId = 'b3000000-0000-4000-8000-000000000003';
  seed.accounts = [
    { id: betoId, username: 'beto_teste', name: 'Beto', createdAt: now - 9e6 },
    { id: caioId, username: 'caio_teste', name: 'Caio', createdAt: now - 9e6 }
  ];
  seed.posts = [
    { id: 'p-text-hash', origin: 'legacy', authorId: betoId, author: 'Beto', text: 'Texto antigo com #hashtag', audience: 'public', createdAt: now - 50000, reactions: {}, comments: [] },
    { id: 'p-link', origin: 'preview', authorId: caioId, author: 'Caio', text: 'Veja este link https://etnias.site', link: { url: 'https://etnias.site', title: 'Etnias' }, audience: 'public', createdAt: now - 40000, reactions: {}, comments: [] },
    { id: 'p-doc', origin: 'preview', authorId: caioId, author: 'Caio', text: 'Estatuto PDF', file: { id: 'f1', kind: 'file', type: 'application/pdf', name: 'estatuto.pdf' }, audience: 'public', createdAt: now - 30000, reactions: {}, comments: [] },
    { id: 'p-loc', origin: 'preview', authorId: caioId, author: 'Caio', text: 'Chegamos na aldeia', location: 'Aldeia Boa Vista · AM', audience: 'public', createdAt: now - 20000, reactions: {}, comments: [] },
    { id: 'p-music', origin: 'preview', authorId: caioId, author: 'Caio', text: 'Canto tradicional', audio: { id: 'a1', kind: 'audio', type: 'audio/mpeg', name: 'canto.mp3' }, audience: 'public', createdAt: now - 10000, reactions: {}, comments: [] }
  ];

  const s = await startServer({ seed });
  try {
    const reg = await s.api({ acceptTerms: true, action: 'register', username: 'ana_filtros', name: 'Ana', password: 'Senha-forte-2026', googleKey: 'ana@example.com', phone: '11999990011' });
    assert.equal(reg.status, 200);
    const cookie = reg.cookie;

    const fol = await s.api({ action: 'follow', authorKey: `id:${betoId}`, following: true }, { cookie });
    assert.equal(fol.status, 200);

    // 1. Seguindo: apenas posts de quem segue (Beto)
    const rFollowing = await s.get('/api/community?view=posts&feed=following', { cookie });
    assert.equal(rFollowing.status, 200);
    assert.deepEqual(rFollowing.data.posts.map(p => p.id), ['p-text-hash']);

    // 2. Geral (news): todos os posts públicos da plataforma
    const rNews = await s.get('/api/community?view=posts&feed=news', { cookie });
    assert.equal(rNews.status, 200);
    assert.equal(rNews.data.posts.length, 5);

    // 3. Textos e links: textos e links, sem documentos nem música
    const rText = await s.get('/api/community?view=posts&kind=text', { cookie });
    assert.equal(rText.status, 200);
    assert.deepEqual(rText.data.posts.map(p => p.id).sort(), ['p-link', 'p-loc', 'p-text-hash']);

    // 4. Documentos: SOMENTE posts com arquivo/documento anexado (nunca texto/hashtag legado!)
    const rDocs = await s.get('/api/community?view=posts&kind=documents', { cookie });
    assert.equal(rDocs.status, 200);
    assert.deepEqual(rDocs.data.posts.map(p => p.id), ['p-doc']);

    // 5. Lugares / Localização: somente posts com location
    const rLoc = await s.get('/api/community?view=posts&location=', { cookie });
    assert.equal(rLoc.status, 200);
    assert.deepEqual(rLoc.data.posts.map(p => p.id), ['p-loc']);

    // 6. Música: somente posts com áudio/música
    const rMusic = await s.get('/api/community?view=posts&kind=audio', { cookie });
    assert.equal(rMusic.status, 200);
    assert.deepEqual(rMusic.data.posts.map(p => p.id), ['p-music']);
  } finally {
    await s.stop();
  }
});
