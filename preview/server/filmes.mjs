// Filmes dos membros (MEGA-UTAC4, estrutura inicial). Ficam antes dos filmes recuperados do Etnias 1.0 (areas.mjs).
// Modelo: título, sinopse, ano, capa (mídia enviada, opcional) e link do vídeo (https; YouTube vira reprodutor na tela).
// Quem cadastrou edita e apaga; a equipe apaga qualquer um (com registro). Dados em state.films.
// filme_list é leitura: GET /api/community?view=filme_list (e também view=area&type=filmes, que já junta o legado).
import { randomUUID } from 'node:crypto';
import { profileAccess } from './account.mjs';
import { log } from './admin.mjs';

export const filmeActions = ['filme_save', 'filme_delete'];
const MAX_PER_USER = 50;
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function text(value, max, label, required = true) {
  if (value != null && typeof value !== 'string') fail(400, `Confira o campo ${label}.`);
  const v = (value || '').trim();
  if (required && !v) fail(400, `Preencha o campo ${label}.`);
  if (v.length > max) fail(400, `O campo ${label} aceita até ${max} caracteres.`);
  return v;
}
const listOf = state => (state.films ||= []);
const isStaff = me => me.role === 'admin' || me.role === 'moderator';
const coverUrl = x => x.cover ? `/api/media?id=${x.cover.id}` : '';
const visible = (state, me, x) => profileAccess(state, me.id, x.creatorId) !== 'none';
function person(state, id) {
  const a = (state.accounts || []).find(x => x.id === id);
  return a ? { key: 'id:' + a.id, name: a.name, avatar: a.avatarUrl || (a.avatarId ? `/api/media?id=${a.avatarId}` : '') } : null;
}
// Link do vídeo: só https, sem credenciais na URL. YouTube devolve o id para o reprodutor que a tela já usa.
export function videoLink(value) {
  const raw = text(value, 300, 'link do vídeo');
  let u; try { u = new URL(raw); } catch { fail(400, 'Cole o link completo do vídeo (https://…).'); }
  if (u.protocol !== 'https:' || u.username || u.password) fail(400, 'O link do vídeo precisa começar com https://.');
  return u.href;
}
export function youtubeOf(href) {
  try {
    const u = new URL(href), h = u.hostname.replace(/^www\.|^m\./, '');
    const id = h === 'youtu.be' ? u.pathname.slice(1) : h === 'youtube.com' ? (u.searchParams.get('v') || u.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1]) : '';
    return /^[\w-]{6,20}$/.test(id || '') ? id : '';
  } catch { return ''; }
}
function card(state, x) {
  return {
    id: x.id, memberFilm: true, title: x.title, excerpt: x.synopsis.replace(/\s+/g, ' ').slice(0, 180), description: x.synopsis, synopsis: x.synopsis,
    year: x.year, release: String(x.year), cover: coverUrl(x), videoUrl: x.videoUrl, youtube: youtubeOf(x.videoUrl), createdAt: x.createdAt, author: person(state, x.creatorId)
  };
}
export function filmeList(state, me) {
  return listOf(state).filter(x => visible(state, me, x)).sort((a, b) => b.createdAt - a.createdAt).map(x => card(state, x));
}
export function filmeDetail(state, me, id) {
  const x = typeof id === 'string' && listOf(state).find(f => f.id === id);
  if (!x || !visible(state, me, x)) fail(404, 'Este filme não existe mais ou não está disponível para você.');
  const own = x.creatorId === me.id;
  return { item: { ...card(state, x), coverId: own && x.cover ? x.cover.id : '' }, author: person(state, x.creatorId), own, canEdit: own, canRemove: own || isStaff(me) };
}
export function filmeMedia(state, me, id) {
  const x = listOf(state).find(f => f.cover?.id === id);
  return x && visible(state, me, x) ? x.cover : null;
}
// cover: capa nova já validada (imagem) e salva por community.mjs; body.removeCover tira a capa atual.
export function filmeAction(state, me, body, cover = null, now = Date.now()) {
  const removedIds = [];
  if (body.action === 'filme_save') {
    const editing = body.id ? listOf(state).find(f => f.id === body.id && visible(state, me, f)) : null;
    if (body.id && !editing) fail(404, 'Este filme não existe mais ou não está disponível para você.');
    if (editing && editing.creatorId !== me.id) fail(403, 'Somente quem cadastrou pode editar este filme.');
    if (!editing && listOf(state).filter(f => f.creatorId === me.id).length >= MAX_PER_USER) fail(409, `Cada conta cadastra até ${MAX_PER_USER} filmes.`);
    const year = Number(body.year), max = new Date(now).getFullYear() + 1;
    if (!Number.isInteger(year) || year < 1895 || year > max) fail(400, `Informe o ano com 4 dígitos (de 1895 a ${max}).`);
    const fields = { title: text(body.title, 120, 'título'), synopsis: text(body.synopsis, 2000, 'sinopse'), year, videoUrl: videoLink(body.videoUrl) };
    const newCover = cover ? { id: cover.id, kind: cover.kind, name: cover.name } : null;
    if (editing) {
      if ((newCover || body.removeCover) && editing.cover) { removedIds.push(editing.cover.id); editing.cover = null; }
      Object.assign(editing, fields, newCover ? { cover: newCover } : {}, { updatedAt: now });
      return { id: editing.id, removedIds };
    }
    const x = { id: randomUUID(), creatorId: me.id, ...fields, cover: newCover, createdAt: now, updatedAt: now };
    listOf(state).unshift(x);
    return { id: x.id, removedIds };
  }
  // filme_delete
  const x = typeof body.id === 'string' && listOf(state).find(f => f.id === body.id && visible(state, me, f));
  if (!x) fail(404, 'Este filme não existe mais ou não está disponível para você.');
  if (x.creatorId !== me.id && !isStaff(me)) fail(403, 'Somente quem cadastrou ou a equipe pode apagar este filme.');
  if (x.creatorId !== me.id) log(state, me, 'Filme removido', person(state, x.creatorId)?.name || 'Conta removida', text(body.reason, 300, 'motivo', false) || 'Moderação de filmes', { excerpt: x.title });
  state.films = listOf(state).filter(f => f !== x);
  if (x.cover) removedIds.push(x.cover.id);
  return { id: '', removedIds };
}
