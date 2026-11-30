// UTAC Coordenação — integração end-to-end das 4 frentes sobre o mesmo estado.
// Não duplica os fluxos de mercado/eventos/filmes/pagamentos: esses vivem em tests/opy/mega-utac4.mjs, que corre na
// mesma suíte. Aqui o alvo é o que só existe DEPOIS do merge: as peças de UTAC1+1.1, UTAC2 e UTAC3 a coexistirem
// sobre o trabalho do UTAC4, e o purge a varrer tudo isso de uma vez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { purgeAccount } from '../../preview/server/lgpd.mjs';
import { sanitizeText, sanitizeBody } from '../../preview/server/sanitize.mjs';
import { postMediaIds, orphanMediaIds, commentMediaIds } from '../../preview/server/post-media.mjs';

const U = n => n + "-1111-4111-8111-111111111111";
const A = U('a0000000'), B = U('b0000000');
const MC = U('c0000000'), MF = U('d0000000'), MK = U('e0000000'), TR = U('f0000000'), ST = U('91000000'), LIVE = U('92000000');

const state = () => ({
  accounts: [{ id: A, name: 'Ana', username: 'ana', avatarId: U('93000000') }, { id: B, name: 'Beto', username: 'beto' }],
  posts: [
    // UTAC3: comentário dela com foto, dentro do post de outra pessoa
    { id: 'pB', authorId: B, author: 'Beto', comments: [{ id: 'cA', authorKey: `id:${A}`, text: 'oi', media: [{ id: MC, kind: 'image', name: 'a.jpg' }] }] },
    // UTAC3: live de outra pessoa em que ela é convidada/espectadora/silenciada
    { id: 'pL', authorId: B, author: 'Beto', comments: [], live: { startedAt: 1, muted: [A], watchers: { [A]: 1 }, invites: { [A]: {} },
      guest: { userId: A, name: 'Ana' }, chat: [{ authorId: A, text: 'oi' }], quick: [{ authorId: A }] } },
    // UTAC4: anúncio dela com foto + filmes/eventos/pagamentos
  ],
  market: [{ id: 'mA', sellerId: A, title: 'Cesto', photos: [{ id: MK }] }],
  events: [{ id: 'eA', creatorId: A, title: 'Roda', startsAt: 1, status: 'pendente' }],
  films: [{ id: 'fA', creatorId: A, title: 'Filme', year: 2020, cover: { id: MF } }],
  payments: [{ id: 'payA', payerId: A, amountCents: 1000, status: 'pago' }],
  planRequests: [{ id: 'rA', userId: A, status: 'aguardando_pagamento' }],
  trilhas: [{ id: 'tA', authorId: A, author: 'Ana', cover: { id: TR } }],
  saberes: { 'semente-do-cedro': [A, B] },
  stories: [{ id: 'sB', authorId: B, media: { id: ST } }],
  groupCalls: [{ id: 'g', startedBy: `id:${A}`, members: { [`id:${A}`]: { name: 'Ana' }, [`id:${B}`]: { name: 'Beto' } }, signals: [] }],
  pages: [{ id: 'pg', ownerId: B, name: 'Página', events: [{ id: 'pe', createdBy: A, going: [A] }] }],
  adminLog: [{ id: 'l', by: `id:${A}`, byName: 'Ana', target: 'Beto', action: 'Suspensão', reason: 'Ana ofendeu' }]
});
const LIVE_EXTRA = LIVE;

test('integração: o purge do UTAC1.1 apaga TUDO o que UTAC3 e UTAC4 criaram, numa só passagem', () => {
  const s = state();
  const { mediaIds } = purgeAccount(s, A);
  const dump = JSON.stringify(s);
  assert.equal(dump.includes(A), false, 'sobrou o UUID em alguma coleção (post/live/market/event/film/payment/plan/trilha/saberes/groupCall/adminLog)');
  assert.equal(dump.includes('"Ana"'), false, 'sobrou o nome dela');
  // Mídia dela recolhida: comentário, capa de filme, anúncio e capa de trilha.
  for (const id of [MC, MF, MK, TR]) assert.ok(mediaIds.includes(id), `mídia ${id} ficou órfã no disco`);
  // O que é de terceiro fica.
  assert.deepEqual(s.posts.map(p => p.id), ['pB', 'pL']);
  assert.equal(s.stories.length, 1, 'story de terceiro foi apagado');
  assert.equal(s.saberes['semente-do-cedro'].length, 1);
  assert.equal(s.pages[0].events[0].createdBy, '');
  assert.equal(LIVE_EXTRA !== undefined, true);
});

test('integração: sanitização continua no caminho único de entrada (community.mjs) depois do merge', () => {
  const src = readFileSync(new URL('../../preview/server/community.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ sanitizeBody \} from '\.\/sanitize\.mjs'/);
  assert.match(src, /sanitizeBody\(body\)/, 'o hook de sanitização desapareceu no merge');
  // E o sanitizador continua a neutralizar, nos dois contextos.
  assert.equal(sanitizeText('<script>alert(1)</script>'), '', 'o bloco sai COM o conteúdo (comportamento de sempre)');
  assert.equal(sanitizeText('<img src=x onerror=alert(1)>').includes('onerror='), false);
  assert.equal(sanitizeText('x<y', 'text'), 'x<y');
  assert.equal(sanitizeBody({ media: { name: '<script>a</script>f.jpg' } }).media.name.includes('<script'), false);
});

test('integração: foto de comentário é mídia do post (UTAC3 + UTAC1.1 post-media) e o admin a recolhe', () => {
  const post = { id: 'p', media: { id: U('94000000') }, comments: [{ media: [{ id: MC }] }] };
  assert.deepEqual(postMediaIds(post).includes(MC), true);
  assert.deepEqual(orphanMediaIds(post, []).includes(MC), true, 'apagar o post tem de recolher a foto do comentário');
  const shared = { id: 'q', comments: [{ media: [{ id: MC }] }] };
  assert.equal(orphanMediaIds(post, [shared]).includes(MC), false, 'foto usada por outro post não sai');
  assert.deepEqual(commentMediaIds([]), []);
  assert.deepEqual(commentMediaIds(undefined), []);
});

test('integração: OpyUI é o único global de figurinha (D2) e o chat usa-o com 64 px', () => {
  const ui = readFileSync(new URL('../../preview/ui.js', import.meta.url), 'utf8');
  const chat = readFileSync(new URL('../../preview/chat.js', import.meta.url), 'utf8');
  const preview = readFileSync(new URL('../../preview/preview.js', import.meta.url), 'utf8');
  assert.match(ui, /window\.OpyUI\s*=\s*\{[^}]*richText[^}]*stickerize/);
  assert.match(chat, /OpyUI\.richText\(m\.text,\s*\{\s*size:\s*64\s*\}\)/, 'o chat perdeu as figurinhas de 64 px');
  assert.match(preview, /OpyUI\?\.stickerize\(cText,\s*40\)/, 'o comentário perdeu as figurinhas de 40 px');
  for (const f of [ui, chat, preview]) assert.equal(/window\.OpyStickerText\s*=/.test(f), false);
});

test('integração (SEG4): purge limpa reviewedBy, inviteLinks.createdBy e history.who', () => {
  const s = state();
  s.events.push({ id: 'eRevisado', creatorId: B, title: 'Do Beto', startsAt: 1, status: 'aprovado', reviewedBy: A, reviewedAt: 5 });
  s.communities = [{ id: 'c1', name: 'Comunidade', members: [`id:${A}`, `id:${B}`],
    inviteLinks: [{ token: 't1', createdBy: `id:${A}`, uses: 2 }, { token: 't2', createdBy: `id:${B}` }],
    history: [{ at: 1, type: 'join_link', who: `id:${A}` }, { at: 2, type: 'join_link', who: `id:${B}` }] }];
  purgeAccount(s, A);
  assert.equal(JSON.stringify(s).includes(A), false, 'UUID sobreviveu em events.reviewedBy / inviteLinks / history');
  assert.equal(s.events.find(e => e.id === 'eRevisado').status, 'aprovado', 'a decisão de moderação tem de ficar');
  assert.equal(s.events.find(e => e.id === 'eRevisado').reviewedBy, '');
  assert.equal(s.communities[0].inviteLinks[1].createdBy, `id:${B}`, 'o link do terceiro não é tocado');
  assert.equal(s.communities[0].history[1].who, `id:${B}`, 'o histórico do terceiro não é tocado');
  assert.equal(s.communities[0].history[0].who, 'Conta excluída');
});

test('integração (SEG4-2): requestAnswers e estado da i18n também saem na purga', () => {
  const s = state();
  s.communities = [{ id: 'c1', name: 'Comu', members: [`id:${A}`, `id:${B}`], pendingRequests: [`id:${A}`],
    requestAnswers: { [`id:${A}`]: { answers: ['Sou parente da Dona Comu', 'Guarani'], at: 1 }, [`id:${B}`]: { answers: ['oi'], at: 2 } },
    inviteLinks: [], history: [] }];
  s.i18n = { approved: {}, translators: { [A]: { langs: ['gn'] }, [B]: { langs: ['en'] } },
    suggestions: [{ id: 's1', by: `id:${A}`, byName: 'Ana', reviewedBy: 'Ana', status: 'aprovada' },
                  { id: 's2', by: `id:${B}`, byName: 'Beto', reviewedBy: 'Ana', status: 'pendente' }] };
  purgeAccount(s, A);
  const dump = JSON.stringify(s);
  assert.equal(dump.includes(A), false, 'UUID sobreviveu em requestAnswers/translators/suggestions');
  assert.deepEqual(Object.keys(s.communities[0].requestAnswers), [`id:${B}`], 'respostas de entrada da pessoa ficaram (texto sensível)');
  assert.equal(s.i18n.translators[A], undefined);
  assert.equal(s.i18n.translators[B].langs[0], 'en', 'tradutor de terceiro foi apagado');
  assert.equal(s.i18n.suggestions[0].byName, 'Conta excluída');
  assert.equal(s.i18n.suggestions[1].byName, 'Beto', 'sugestão de terceiro foi reescrita');
  assert.equal(s.i18n.suggestions[0].reviewedBy, 'Conta excluída', 'nome único: a revisão fica sem autor');
});

test('integração (SEG4-2): homónimo — a purga não apaga o registo de moderação de outra pessoa', () => {
  const C = 'c2222222-1111-4111-8111-111111111111';
  const s = { accounts: [{ id: A, name: 'Ana Silva' }, { id: C, name: 'Ana Silva' }], posts: [],
    adminLog: [{ id: 'l1', by: `id:${C}`, byName: 'Ana Silva', target: 'Outra Pessoa', action: 'Suspensão', reason: 'motivo' }] };
  purgeAccount(s, A);
  assert.equal(s.adminLog[0].byName, 'Ana Silva', 'homónimo: o nome de quem moderou foi apagado por engano');
  assert.equal(s.adminLog[0].reason, 'motivo');
});
