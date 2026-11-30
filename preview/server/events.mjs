// Eventos dos membros (MEGA-UTAC4). Ficam ao lado dos eventos recuperados do Etnias 1.0 (areas.mjs) e dos eventos
// de Página (pages.mjs). Membro cria → "pendente" até a equipe aprovar; administração/moderação publica direto.
// Quem criou edita e APAGA o próprio evento em qualquer estado, inclusive pendente (correção pedida pela Larissa).
// Compartilhar só existe para evento aprovado (canShare), regra decidida aqui e repetida na tela.
// Pendente e recusado só aparecem para quem criou e para a equipe. Dados em state.events.
import { randomUUID } from 'node:crypto';
import { profileAccess } from './account.mjs';
import { log } from './admin.mjs';

export const eventActions = ['event_save', 'event_delete', 'event_review'];
export const EVENT_STATUS = ['pendente', 'aprovado', 'recusado'];
const MAX_PENDING_PER_USER = 10, MAX_STORED_PER_USER = 50;
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function text(value, max, label, required = true) {
  if (value != null && typeof value !== 'string') fail(400, `Confira o campo ${label}.`);
  const v = (value || '').trim();
  if (required && !v) fail(400, `Preencha o campo ${label}.`);
  if (v.length > max) fail(400, `O campo ${label} aceita até ${max} caracteres.`);
  return v;
}
const listOf = state => (state.events ||= []);
const isStaff = me => me.role === 'admin' || me.role === 'moderator';
const iso = ms => ms ? new Date(ms).toISOString() : '';
export const canShareEvent = x => x.status === 'aprovado';
function person(state, id) {
  const a = (state.accounts || []).find(x => x.id === id);
  return a ? { key: 'id:' + a.id, name: a.name, avatar: a.avatarUrl || (a.avatarId ? `/api/media?id=${a.avatarId}` : '') } : null;
}
function visible(state, me, x) {
  if (profileAccess(state, me.id, x.creatorId) === 'none') return false;
  return x.status === 'aprovado' || x.creatorId === me.id || isStaff(me);
}
function findVisible(state, me, id) {
  const x = typeof id === 'string' && listOf(state).find(e => e.id === id);
  if (!x || !visible(state, me, x)) fail(404, 'Este evento não existe mais ou não está disponível para você.');
  return x;
}
function card(state, me, x) {
  return {
    id: x.id, memberEvent: true, title: x.title, excerpt: x.description.replace(/\s+/g, ' ').slice(0, 180), description: x.description,
    start: iso(x.startsAt), end: iso(x.endsAt), location: x.location, status: x.status, canShare: canShareEvent(x),
    createdAt: x.createdAt, author: person(state, x.creatorId)
  };
}
// Lista no formato das áreas do 1.0: aprovados para todos; pendentes/recusados só para quem criou e para a equipe.
export function eventList(state, me) {
  return listOf(state).filter(x => visible(state, me, x)).sort((a, b) => a.startsAt - b.startsAt).map(x => card(state, me, x));
}
export function eventDetail(state, me, id) {
  const x = findVisible(state, me, id);
  const own = x.creatorId === me.id;
  return {
    item: { ...card(state, me, x), startsAt: x.startsAt, endsAt: x.endsAt || 0, reviewNote: own || isStaff(me) ? x.reviewNote || '' : '' },
    author: person(state, x.creatorId), own, canEdit: own, canRemove: own || isStaff(me), canReview: isStaff(me) && x.status === 'pendente',
    canShare: canShareEvent(x)
  };
}
function when(value, label, required = true) {
  if ((value == null || value === '') && !required) return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) fail(400, `Confira a data de ${label}.`);
  return Math.round(n);
}
export function eventAction(state, me, body, now = Date.now()) {
  if (body.action === 'event_save') {
    const editing = body.id ? findVisible(state, me, body.id) : null;
    if (editing && editing.creatorId !== me.id) fail(403, 'Somente quem criou pode editar este evento.');
    const mine = listOf(state).filter(x => x.creatorId === me.id);
    if (!editing && mine.length >= MAX_STORED_PER_USER) fail(409, `Cada conta mantém até ${MAX_STORED_PER_USER} eventos. Apague um antigo para criar outro.`);
    if (!editing && !isStaff(me) && mine.filter(x => x.status === 'pendente').length >= MAX_PENDING_PER_USER) fail(409, `Você já tem ${MAX_PENDING_PER_USER} eventos aguardando aprovação.`);
    const startsAt = when(body.startsAt, 'início'), endsAt = when(body.endsAt, 'término', false);
    if (endsAt && endsAt < startsAt) fail(400, 'O término precisa ser depois do início.');
    if (!editing && startsAt < now - 864e5) fail(400, 'Escolha uma data de início a partir de hoje.');
    const fields = {
      title: text(body.title, 120, 'título'), description: text(body.description, 3000, 'descrição'),
      location: text(body.location, 160, 'local'), startsAt, endsAt
    };
    // Edição de membro volta para a fila: o texto aprovado não muda sem a equipe ver.
    const status = isStaff(me) ? 'aprovado' : 'pendente';
    if (editing) { Object.assign(editing, fields, { status, updatedAt: now }); delete editing.reviewNote; return { id: editing.id }; }
    const x = { id: randomUUID(), creatorId: me.id, ...fields, status, createdAt: now, updatedAt: now };
    listOf(state).push(x);
    return { id: x.id };
  }
  const x = findVisible(state, me, body.id);
  if (body.action === 'event_delete') {
    // Quem criou apaga em qualquer estado (pendente, aprovado ou recusado); a equipe apaga qualquer um, com registro.
    if (x.creatorId !== me.id && !isStaff(me)) fail(403, 'Somente quem criou ou a equipe pode apagar este evento.');
    if (x.creatorId !== me.id) log(state, me, 'Evento removido', person(state, x.creatorId)?.name || 'Conta removida', text(body.reason, 300, 'motivo', false) || 'Moderação de eventos', { excerpt: x.title });
    state.events = listOf(state).filter(e => e !== x);
    return { id: '' };
  }
  // event_review
  if (!isStaff(me)) fail(403, 'Somente a equipe aprova eventos.');
  if (x.status !== 'pendente') fail(409, 'Este evento já foi decidido.');
  if (!['aprovar', 'recusar'].includes(body.decision)) fail(400, 'Escolha aprovar ou recusar.');
  x.status = body.decision === 'aprovar' ? 'aprovado' : 'recusado';
  x.reviewNote = text(body.note, 300, 'motivo', body.decision === 'recusar');
  x.reviewedBy = me.id; x.reviewedAt = now; x.updatedAt = now;
  log(state, me, x.status === 'aprovado' ? 'Evento aprovado' : 'Evento recusado', person(state, x.creatorId)?.name || 'Conta removida', x.reviewNote, { excerpt: x.title });
  return { id: x.id };
}
