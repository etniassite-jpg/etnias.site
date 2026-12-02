import { randomUUID, createHash } from 'node:crypto';
import { canMessage } from './account.mjs';
import { transcoding } from './transcode.mjs';
import { stickerById } from './extras.mjs';

const MENTION_RE = /(^|[^\w@.])@([a-z0-9][a-z0-9._]{2,23})/gi;
function chatMentionsIn(state, value, authorId) {
  const names = new Set([...String(value || '').matchAll(MENTION_RE)].map(m => m[2].toLowerCase().replace(/\.+$/, '')));
  if (!names.size) return [];
  return (state.accounts || []).filter(a => a.username && names.has(a.username.toLowerCase()) && a.id !== authorId).slice(0, 10).map(a => a.id);
}
function chatMentionKeys(state, ids) {
  const out = {};
  for (const id of ids || []) {
    const a = (state.accounts || []).find(x => x.id === id);
    if (a?.username) out[a.username.toLowerCase()] = `id:${id}`;
  }
  return out;
}
export const chatActions = ['dm', 'chat_typing', 'chat_edit', 'chat_delete', 'chat_react', 'chat_read', 'chat_preferences', 'chat_block', 'chat_report', 'chat_group_create', 'chat_group_accept', 'chat_group_decline', 'chat_group_update', 'chat_group_invite', 'chat_group_remove', 'chat_group_admin', 'chat_group_leave', 'chat_request_accept', 'chat_request_decline'];
const keyOf = me => `id:${me.id}`;
const typingBucketKey = (mine, key) => key.startsWith('group:') ? key : [mine, key].sort().join('|');
// Estado efêmero de digitação em memória (TTL 6,5 s) para evitar regravações de disco; sincronizado também via Redis/Pusher.
const ephemeralTyping = new Map();
function setEphemeralTyping(bucket, mine, active, now = Date.now()) {
  const entry = ephemeralTyping.get(bucket) || {};
  if (!active) delete entry[mine];
  else entry[mine] = now;
  for (const [k, ts] of Object.entries(entry)) if (now - ts >= 6500) delete entry[k];
  if (Object.keys(entry).length) ephemeralTyping.set(bucket, entry);
  else ephemeralTyping.delete(bucket);
}
export function recordTypingEphemeral(state, me, body, now = Date.now()) {
  const mine = keyOf(me), key = body.key || body.toKey;
  const t = thread(state, me, key);
  if (!isPublicRoom(t.group) && t.members.some(k => k !== mine && blocked(state, mine, k))) fail(403, 'Conversa bloqueada.');
  if (!t.group && relationOf(state, mine, key) !== 'accepted') return { skipped: true };
  const bucket = typingBucketKey(mine, key);
  const active = body.typing !== false;
  setEphemeralTyping(bucket, mine, active, now);
  return { skipped: false, key, group: !!t.group, members: t.members, active };
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const reactions = ['👍', '❤️', '👏', '😂', '😢'];
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function text(value, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400, 'Confira o texto e o limite de caracteres.');
  return value.trim();
}
function person(state, key) {
  const account = typeof key === 'string' && key.startsWith('id:') && state.accounts?.find(a => keyOf(a) === key);
  if (!account) fail(404, 'Esta pessoa não tem conta nesta prévia.');
  return account;
}
function groupOf(state, key) { return state.chatGroups?.find(g => `group:${g.id}` === key); }
const isPublicRoom = g => !!(g?.communityId || g?.pageId || g?.conexaoRoom || g?.eventId);
function blocked(state, a, b) { return !!(state.chatBlocks?.[a]?.includes(b) || state.chatBlocks?.[b]?.includes(a)); }
const pairKey = (a, b) => [a, b].sort().join('|');
const follows = (state, who, target) => !!state.follows?.[who.slice(3)]?.includes(target);
// Mesma regra de foto de perfil de community.mjs (URL própria ou anexo enviado).
const avatarOf = a => a?.avatarUrl || (a?.avatarId ? `/api/media?id=${a.avatarId}` : '');
const friends = (state, a, b) => !!state.friends?.[a]?.includes(b);
const sentTo = (state, from, to) => (state.dms || []).some(m => m.fromKey === from && m.toKey === to && !m.call && !m.deleted);
// Modelo do Direct: amizade, seguir de volta ou aceite liberam a conversa; sem vínculo, a primeira mensagem vira solicitação.
export function relationOf(state, mine, other) {
  const consent = state.chatConsent?.[pairKey(mine, other)];
  if (consent?.status === 'accepted') return 'accepted';
  if (consent?.status === 'declined') return consent.by === mine ? 'declined_in' : 'declined_out';
  if (friends(state, mine, other) || (follows(state, mine, other) && follows(state, other, mine))) return 'accepted';
  const out = sentTo(state, mine, other), inc = sentTo(state, other, mine);
  if (out && inc) return 'accepted';
  if (inc) return follows(state, mine, other) ? 'accepted' : 'request_in';
  if (out) return follows(state, other, mine) ? 'accepted' : 'request_out';
  return follows(state, other, mine) ? 'accepted' : 'none';
}
function consent(state, mine, other, status) { state.chatConsent ||= {}; state.chatConsent[pairKey(mine, other)] = { status, by: mine, at: Date.now() }; }
function thread(state, me, key) {
  const mine = keyOf(me);
  if (typeof key !== 'string') fail(400, 'Escolha uma conversa.');
  if (key.startsWith('group:')) {
    const group = groupOf(state, key);
    if (!group?.members.includes(mine)) fail(404, 'Conversa não encontrada.');
    return { group, members: group.members, name: group.name };
  }
  const other = person(state, key);
  if (key === mine) fail(400, 'Escolha outra pessoa para conversar.');
  return { members: [mine, key], name: other.name };
}
function canRead(state, me, m) {
  const mine = keyOf(me);
  if (m.hiddenFor?.includes(mine)) return false;
  if (m.toKey.startsWith('group:')) {
    const g = groupOf(state, m.toKey);
    const boundary = g?.joinedAfter?.[mine];
    return !!g?.members.includes(mine) && (boundary ? state.dms.indexOf(m) > state.dms.findIndex(item => item.id === boundary) : m.createdAt >= (g.joinedAt?.[mine] || 0));
  }
  return m.fromKey === mine || m.toKey === mine;
}
function messageKey(me, m) { return m.toKey.startsWith('group:') || m.fromKey === keyOf(me) ? m.toKey : m.fromKey; }
function messagesOf(state, me, key) { return (state.dms || []).filter(m => canRead(state, me, m) && messageKey(me, m) === key); }
function messageOf(state, me, id) {
  const m = state.dms?.find(item => item.id === id && canRead(state, me, item));
  if (!m) fail(404, 'Mensagem não encontrada.');
  return m;
}
function project(state, me, m) {
  const reply = m.replyTo && state.dms.find(item => item.id === m.replyTo && canRead(state, me, item));
  const senderAcc = m.fromKey?.startsWith('id:') ? (state.accounts || []).find(a => keyOf(a) === m.fromKey) : null;
  return { id: m.id, fromKey: m.fromKey, fromName: m.fromName, fromVerified: !!senderAcc?.verified, own: m.fromKey === keyOf(me), text: m.deleted ? '' : m.text,
    mentions: m.deleted ? {} : chatMentionKeys(state, m.mentions),
    createdAt: m.createdAt, editedAt: m.editedAt || null, deleted: !!m.deleted,
    media: !m.deleted && m.media ? { url: `/api/media?id=${m.media.id}`, kind: m.media.kind, name: m.media.name, ...(m.media.width ? { width: m.media.width } : {}), ...(m.media.height ? { height: m.media.height } : {}), ...(m.media.orientation ? { orientation: m.media.orientation } : {}), ...(m.media.kind === 'video' && m.media.id && transcoding(m.media.id) ? { processing: true } : {}) } : null,
    sticker: !m.deleted && m.sticker ? { id: m.sticker.id, name: m.sticker.name, url: m.sticker.assetUrl || (m.sticker.id ? stickerById(state, m.sticker.id)?.assetUrl : '') || (m.sticker.mediaId ? `/api/media?id=${m.sticker.mediaId}` : '') } : null,
    reply: m.replyTo ? { text: reply && !reply.deleted ? reply.text.slice(0,160) : 'Mensagem apagada', name: reply?.fromName || '' } : null,
    reactions: m.deleted ? {} : Object.fromEntries(reactions.map(r => [r, Object.values(m.reactions || {}).filter(v => v === r).length]).filter(([,n])=>n)),
    reaction: m.deleted ? '' : m.reactions?.[keyOf(me)] || '', call: m.call ? { kind: m.call.kind, status: m.call.status, duration: m.call.duration } : null };
}
export function chatMedia(state, me, id) {
  const mine = keyOf(me);
  const msgMedia = state.dms?.find(m => !m.deleted && m.media?.id === id && canRead(state, me, m))?.media;
  if (msgMedia) return msgMedia;
  const grp = (state.chatGroups || []).find(g => g.avatarId === id && (g.members?.includes(mine) || g.invited?.includes(mine)));
  if (grp) return { id, kind: 'image', name: 'grupo.jpg' };
  return null;
}
export function chatSnapshot(state, me, params = new URLSearchParams()) {
  const mine = keyOf(me), key = params.get('key') || '';
  const others = (state.accounts || []).filter(a => a.id !== me.id);
  const card = a => ({ key:keyOf(a), name:a.name, username:a.username || '', avatar:avatarOf(a), verified:!!a.verified, blocked:!!state.chatBlocks?.[mine]?.includes(keyOf(a)), relation:relationOf(state, mine, keyOf(a)) });
  // Só contatos com conversa liberada entram em grupos e encaminhamentos; desconhecidos aparecem apenas pela busca.
  const contacts = others.map(card).filter(p => p.relation === 'accepted');
  // Caixa de entrada no padrão das grandes redes: amigos e quem a pessoa segue ficam à mão para começar a conversar.
  const people = others.filter(a => friends(state, mine, keyOf(a)) || follows(state, mine, keyOf(a)) || relationOf(state, mine, keyOf(a)) === 'accepted').map(card).filter(p => !p.blocked)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).slice(0, 60);
  const term = text(params.get('find') || '', 60, false).toLocaleLowerCase('pt-BR').replace(/^@/, '');
  const found = term.length >= 2 ? others.filter(a => (a.name + ' ' + (a.username || '')).toLocaleLowerCase('pt-BR').includes(term)).slice(0, 15).map(card) : [];
  const requests = [];
  const keys = new Set((state.dms || []).filter(m => canRead(state, me, m)).map(m => messageKey(me, m)));
  for (const g of state.chatGroups || []) if (g.members.includes(mine)) keys.add(`group:${g.id}`);
  const conversations = [...keys].flatMap(k => {
    let t; try { t = thread(state, me, k); } catch { return []; }
    const list = messagesOf(state, me, k), last = list.at(-1), p = state.chatPreferences?.[mine]?.[k] || {};
    const relation = t.group ? 'accepted' : relationOf(state, mine, k);
    if (relation === 'declined_in') return [];
    const avatar = t.group ? (t.group.avatarId ? `/api/media?id=${t.group.avatarId}` : '') : avatarOf(person(state, k));
    const verified = t.group ? false : !!person(state, k)?.verified;
    if (relation === 'request_in') { requests.push({ key:k, name:t.name, avatar, verified, last: last ? (last.deleted ? 'Mensagem apagada' : last.text || 'Anexo') : '', at:last?.createdAt || 0 }); return []; }
    const readIndex = p.readId ? (state.dms || []).findIndex(m => m.id === p.readId) : -1;
    const unread = list.filter(m => m.fromKey !== mine && (state.dms || []).indexOf(m) > readIndex).length;
    return [{ key:k, name:t.name, avatar, verified, group:!!t.group, membersCount:t.group ? t.group.members.length : 0, last: last ? (last.deleted ? 'Mensagem apagada' : last.text || 'Anexo') : '', at:last?.createdAt || 0,
      unread:p.unread ? Math.max(1, unread) : unread,
      pinned:!!p.pinned, muted:!!p.muted, archived:!!p.archived, pending: relation === 'request_out', declined: relation === 'declined_out' }];
  }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.at-a.at);
  let list = [], selected = null, hasMore = false;
  if (key) {
    const t = thread(state, me, key);
    const fullList = messagesOf(state, me, key);
    const otherAcc = !t.group ? person(state, key) : null;
    const now = Date.now();
    const bucket = typingBucketKey(mine, key);
    const mergedTyping = { ...(state.chatTyping?.[bucket] || {}), ...(ephemeralTyping.get(bucket) || {}) };
    const typing = Object.entries(mergedTyping)
      .filter(([k, ts]) => k !== mine && now - ts < 6500 && t.members.includes(k) && !blocked(state, mine, k))
      .map(([k]) => { try { return person(state, k).name; } catch { return ''; } })
      .filter(Boolean);
    const sharedMedia = fullList.filter(m => !m.deleted && m.media).slice(-12).reverse().map(m => ({ id: m.media.id, url: `/api/media?id=${m.media.id}`, kind: m.media.kind, name: m.media.name, at: m.createdAt }));
    selected = { key, name:t.name, username:otherAcc?.username || '', avatar:t.group ? (t.group.avatarId ? `/api/media?id=${t.group.avatarId}` : '') : (otherAcc ? avatarOf(otherAcc) : ''), verified:!!otherAcc?.verified, bio:otherAcc?.bio || '', affiliation:otherAcc?.affiliation || '', group:!!t.group, blocked:!isPublicRoom(t.group) && t.members.some(k=>k!==mine && blocked(state,mine,k)), admin:!!t.group?.admins.includes(mine),
      description:t.group?.description || '', typing, sharedMedia,
      relation: t.group ? 'accepted' : relationOf(state, mine, key), blockedByMe: !t.group && !!state.chatBlocks?.[mine]?.includes(key), members:t.group ? t.members.map(k => { const a=person(state,k);return {key:k,name:a.name,username:a.username||'',avatar:avatarOf(a),verified:!!a.verified,admin:t.group.admins.includes(k)}; }) : [] };
    list = fullList;
    const q = text(params.get('q') || '',100,false).toLocaleLowerCase('pt-BR');
    if(q)list=list.filter(m=>!m.deleted && m.text.toLocaleLowerCase('pt-BR').includes(q));
    const before=params.get('before');
    if(before){ const i=list.findIndex(m=>m.id===before); if(i<0)fail(400,'Atualize a conversa para carregar o histórico.'); list=list.slice(0,i); }
    hasMore=list.length>30; list=list.slice(-30).map(m=>project(state,me,m));
  }
  if (selected) {
    const r = selected.relation, isBlocked = selected.blocked;
    selected.canCall = !selected.group && !isBlocked && r === 'accepted';
    selected.canSend = !isBlocked && !['request_out', 'declined_out'].includes(r);
    selected.notice = isBlocked ? '' : r === 'request_in' ? `${selected.name} quer conversar com você. Aceite para responder e liberar chamadas.`
      : r === 'request_out' ? `Solicitação enviada. A conversa continua quando ${selected.name} aceitar.`
      : r === 'declined_out' ? `${selected.name} não aceitou a conversa.`
      : r === 'none' ? `Vocês ainda não se conectaram. Sua primeira mensagem chega como solicitação e precisa ser só texto.` : '';
  }
  requests.sort((a, b) => b.at - a.at);
  return { me:{id:me.id,name:me.name}, contacts, people, found, requests, conversations, selected, messages:list, hasMore,
    invitations:(state.chatGroups || []).filter(g=>g.invited.includes(mine)).map(g=>({key:`group:${g.id}`,name:g.name,avatar:g.avatarId?`/api/media?id=${g.avatarId}`:''})),
    reports:(state.chatReports || []).filter(r=>r.authorKey===mine).map(r=>({id:r.id,createdAt:r.createdAt,status:'Registrada; revisão humana ainda não conectada'})) };
}
export function chatAction(state, me, body, upload) {
  const mine=keyOf(me), key=body.key || body.toKey;
  state.dms ||= [];
  if(body.action==='chat_typing') {
    const t=thread(state,me,key);
    if(!isPublicRoom(t.group) && t.members.some(k=>k!==mine && blocked(state,mine,k)))fail(403,'Conversa bloqueada.');
    if(!t.group && relationOf(state,mine,key)!=='accepted')return {};
    const bucket=typingBucketKey(mine,key);
    state.chatTyping ||= {}; state.chatTyping[bucket] ||= {};
    if(body.typing===false) delete state.chatTyping[bucket][mine];
    else state.chatTyping[bucket][mine]=Date.now();
    return {};
  }
  if(body.action==='dm') {
    const t=thread(state,me,body.toKey);
    if(String(body.toKey).startsWith('id:') && !canMessage(state,me.id,body.toKey))fail(403,'Esta pessoa só recebe mensagens de amizades.');
    if(!isPublicRoom(t.group) && t.members.some(k=>k!==mine && blocked(state,mine,k)))fail(403,'Conversa bloqueada. Não é possível enviar mensagens.');
    const copy=text(body.text || '',2000,false);
    const sticker=body.stickerId?stickerById(state,String(body.stickerId)):null;
    if(body.stickerId && !sticker)fail(404,'Figurinha não encontrada.');
    if(!copy && !upload && !sticker)fail(400,'Escreva uma mensagem ou escolha um anexo.');
    if(body.clientId!==undefined && !uuid.test(body.clientId))fail(400,'Identificador de envio inválido.');
    const digest=createHash('sha256').update(JSON.stringify([body.toKey,copy,body.replyTo || '',upload?.name || '',upload?.bytes || null,sticker?.id || ''])).digest('hex');
    const previous=body.clientId && state.dms.find(m=>m.fromKey===mine && m.clientId===body.clientId);
    if(previous){if(previous.digest!==digest)fail(409,'Este envio já foi usado. Abra um novo rascunho.');return {duplicate:true};}
    if(!t.group){
      const relation=relationOf(state,mine,body.toKey);
      if(relation==='declined_out')fail(403,'Esta pessoa não aceitou a conversa.');
      if(relation==='request_out')fail(403,`Sua solicitação já foi enviada. Aguarde ${t.name} aceitar a conversa.`);
      if(relation==='none'&&upload)fail(400,'A primeira mensagem para quem ainda não aceitou a conversa precisa ser só texto.');
      // Responder a uma solicitação (ou reabrir uma recusada por você) aceita a conversa.
      if(relation==='request_in'||relation==='declined_in')consent(state,mine,body.toKey,'accepted');
    }
    // AUD-14: cota por pessoa (uma conta não esgota o chat de todos); o teto geral só protege o arquivo do banco até a migração para SQLite.
    const dayAgo=Date.now()-864e5;if(state.dms.filter(m=>m.fromKey===mine&&m.createdAt>dayAgo).length>=500)fail(429,'Você enviou muitas mensagens hoje. Tente de novo amanhã.');
    if(state.dms.length>=100000)fail(409,'O chat atingiu o limite do servidor. A equipe já foi avisada.');
    if(body.replyTo){const reply=messageOf(state,me,body.replyTo);if(reply.deleted || reply.call || messageKey(me,reply)!==body.toKey)fail(400,'Escolha uma mensagem desta conversa para responder.');}
    const bucket=typingBucketKey(mine,body.toKey);
    if(state.chatTyping?.[bucket]) delete state.chatTyping[bucket][mine];
    setEphemeralTyping(bucket, mine, false);
    const tagged = chatMentionsIn(state, copy, me.id);
    const createdMsg = {id:randomUUID(),clientId:body.clientId || randomUUID(),digest,fromKey:mine,fromName:me.name,toKey:body.toKey,toName:t.name,text:copy,...(tagged.length ? {mentions:tagged} : {}),createdAt:Date.now(),replyTo:body.replyTo || null,...(upload ? {media:{id:upload.id,name:upload.name,kind:upload.kind,...(upload.width?{width:upload.width}:{}),...(upload.height?{height:upload.height}:{}),...(upload.orientation?{orientation:upload.orientation}:{})}} : {}),...(sticker ? {sticker:{id:sticker.id,mediaId:sticker.mediaId,assetUrl:sticker.assetUrl,name:sticker.name}} : {})};
    state.dms.push(createdMsg);
    // Aviso no aparelho de quem recebe; para quem recebe, a conversa 1:1 tem a chave de quem enviou.
    const threadKey=t.group ? body.toKey : mine;
    const mentionHit = tagged.some(id => t.members.includes(`id:${id}`));
    return {
      notify:t.members.filter(k=>k!==mine && k.startsWith('id:')).map(k=>k.slice(3)),
      push:{title:t.group ? (mentionHit ? `${me.name} mencionou você · ${t.name}` : `${me.name} · ${t.name}`) : me.name, body:copy ? copy.slice(0,120) : 'Enviou um anexo', href:'/chat/?p='+encodeURIComponent(threadKey), tag:'chat-'+threadKey},
      rt:{ kind:'dm', key:body.toKey, group:!!t.group, members:t.members, message:project(state, me, createdMsg), seq:state.dms.length }
    };
  }
  if(['chat_edit','chat_delete','chat_react','chat_report'].includes(body.action)) {
    const m=messageOf(state,me,body.messageId);
    if(m.call && ['chat_edit','chat_react'].includes(body.action))fail(400,'Registros de chamada não podem ser editados.');
    if(body.action==='chat_report') {
      const reason=text(body.reason,500); state.chatReports ||= [];
      if(state.chatReports.filter(r=>r.authorKey===mine).length>=20)fail(409,'Limite de registros atingido.');
      if(!state.chatReports.some(r=>r.authorKey===mine && r.messageId===m.id))state.chatReports.push({id:randomUUID(),authorKey:mine,messageId:m.id,reason,createdAt:Date.now()});
      return {};
    }
    if(body.action==='chat_delete') {
      if(!['me','all'].includes(body.scope))fail(400,'Escolha como apagar.');
      if(body.scope==='me'){m.hiddenFor=[...new Set([...(m.hiddenFor || []),mine])];return {};}
      if(m.fromKey!==mine)fail(403,'Só quem enviou pode apagar para todos.');
      const removedId=m.media?.id; m.text='';m.deleted=true;m.reactions={};delete m.media;delete m.replyTo;
      const tDel = thread(state, me, messageKey(me, m));
      return {removedId, rt:{ kind:'chat_delete', key:messageKey(me, m), group:!!tDel.group, members:tDel.members, messageId:m.id }};
    }
    if(m.deleted)fail(409,'Esta mensagem foi apagada.');
    const t=thread(state,me,messageKey(me,m));
    if(!isPublicRoom(t.group) && t.members.some(k=>k!==mine && blocked(state,mine,k)))fail(403,'Conversa bloqueada.');
    if(body.action==='chat_edit'){if(m.fromKey!==mine)fail(403,'Só quem enviou pode editar.');m.text=text(body.text,2000);m.editedAt=Date.now();}
    else {if(!reactions.includes(body.reaction) && body.reaction!=='')fail(400,'Escolha uma reação disponível.');m.reactions ||= {};m.reactions[mine]=body.reaction;}
    return { rt:{ kind:body.action, key:messageKey(me, m), group:!!t.group, members:t.members, message:project(state, me, m) } };
  }
  if(body.action==='chat_request_accept'||body.action==='chat_request_decline') {
    person(state,key);
    if(relationOf(state,mine,key)!=='request_in')fail(409,'Não há solicitação desta pessoa.');
    consent(state,mine,key,body.action==='chat_request_accept'?'accepted':'declined');
    return { rt:{ kind:body.action, key, members:[mine, key] } };
  }
  if(body.action==='chat_block') {
    person(state,key);if(key===mine)fail(400,'Escolha outra pessoa.');if(typeof body.blocked!=='boolean')fail(400,'Escolha bloquear ou desbloquear.');
    state.chatBlocks ||= {};const set=new Set(state.chatBlocks[mine] || []);body.blocked?set.add(key):set.delete(key);state.chatBlocks[mine]=[...set];
    return { rt:{ kind:'chat_block', key, blocked:body.blocked, members:[mine, key] } };
  }
  if(['chat_read','chat_preferences'].includes(body.action)) {
    const tRead = thread(state,me,key); state.chatPreferences ||= {};state.chatPreferences[mine] ||= {};const p=state.chatPreferences[mine][key] ||= {};
    if(body.action==='chat_read'){const list=messagesOf(state,me,key);if(!list.some(m=>m.id===body.messageId))fail(404,'Mensagem não encontrada.');const i=state.dms.findIndex(m=>m.id===body.messageId),old=state.dms.findIndex(m=>m.id===p.readId);if(i>=old)p.readId=body.messageId;p.unread=false; return { rt:{ kind:'chat_read', key, group:!!tRead.group, members:tRead.members, messageId:body.messageId, readerId:me.id } };}
    else for(const field of ['pinned','muted','archived','unread'])if(body[field]!==undefined){if(typeof body[field]!=='boolean')fail(400,'Preferência inválida.');p[field]=body[field];}
    return { rt:{ kind:'chat_preferences', key, group:!!tRead.group, members:[mine] } };
  }
  if(body.action==='chat_group_create') {
    const name=text(body.name,60);state.chatGroups ||= [];
    if(state.chatGroups.filter(g=>g.createdBy===mine||(!g.createdBy&&g.admins?.[0]===mine)).length>=20)fail(409,'Você já criou 20 grupos. Saia ou apague algum para criar outro.');
    if(state.chatGroups.length>=5000)fail(409,'O chat atingiu o limite de grupos do servidor.');
    if(!Array.isArray(body.members) || body.members.length<1 || body.members.length>11)fail(400,'Convide de 1 a 11 pessoas.');
    const invited=[...new Set(body.members)];for(const k of invited){person(state,k);if(k===mine || blocked(state,mine,k))fail(403,'Não é possível convidar esta pessoa.');if(relationOf(state,mine,k)!=='accepted')fail(403,'Convide só pessoas com quem você já conversa.');}
    const createdGroup = {id:randomUUID(),createdBy:mine,name,description:text(body.description || '',500,false),...(upload?.kind==='image'?{avatarId:upload.id}:{}),members:[mine],admins:[mine],invited,joinedAt:{[mine]:Date.now()}};
    state.chatGroups.push(createdGroup);
    return { rt:{ kind:'chat_group_create', key:`group:${createdGroup.id}`, group:true, members:[mine, ...invited], groupName:name } };
  }
  const g=groupOf(state,key);
  if(!g)fail(404,'Grupo não encontrado.');
  if(['chat_group_accept','chat_group_decline'].includes(body.action)) {
    if(!g.invited.includes(mine))fail(404,'Convite não encontrado.');
    if(body.action==='chat_group_accept'){
      if(g.members.some(k=>blocked(state,mine,k)))fail(403,'Há um bloqueio entre participantes deste grupo.');
      g.joinedAfter ||= {};g.joinedAfter[mine]=state.dms.at(-1)?.id || null;
      g.members.push(mine);g.joinedAt[mine]=Date.now();
    }
    g.invited=g.invited.filter(k=>k!==mine);
    return { rt:{ kind:body.action, key, group:true, members:g.members, actorKey:mine } };
  }
  thread(state,me,key);
  if(g.communityId)fail(409,'Esta conversa segue a comunidade: entre, saia ou gerencie pela página da comunidade.');
  if(body.action==='chat_group_leave') {
    const prevMembers = [...g.members];
    if(g.pageId || g.conexaoRoom || g.eventId) { g.members=g.members.filter(k=>k!==mine); g.admins=g.admins.filter(k=>k!==mine); return { rt:{ kind:'chat_group_leave', key, group:true, members:prevMembers, removedKey:mine } }; }
    if(g.admins.includes(mine) && g.admins.length===1 && g.members.length>1)fail(409,'Defina outra pessoa administradora antes de sair.');
    g.members=g.members.filter(k=>k!==mine);g.admins=g.admins.filter(k=>k!==mine);g.invited=g.members.length ? g.invited : [];
    return { rt:{ kind:'chat_group_leave', key, group:true, members:prevMembers, removedKey:mine } };
  }
  if(g.conexaoRoom)fail(409,'A sala coletiva do Conexão é gerenciada automaticamente pela plataforma.');
  if(!g.admins.includes(mine))fail(403,'Apenas administradores podem alterar o grupo.');
  if(body.action==='chat_group_update'){
    if(body.name!==undefined)g.name=text(body.name,60);
    if(body.description!==undefined)g.description=text(body.description || '',500,false);
    let removedId;
    if(upload?.kind==='image'){if(g.avatarId)removedId=g.avatarId;g.avatarId=upload.id;}
    else if(body.removeAvatar===true&&g.avatarId){removedId=g.avatarId;g.avatarId=null;}
    return { ...(removedId?{removedId}:{}), rt:{ kind:'chat_group_update', key, group:true, members:g.members, groupName:g.name } };
  }
  const target=body.memberKey;person(state,target);
  if(body.action==='chat_group_invite'){
    if(g.members.length+g.invited.length>=12)fail(409,'Este grupo aceita até 12 pessoas nesta prévia.');
    if(g.members.some(k=>blocked(state,k,target)))fail(403,'Não é possível convidar esta pessoa.');
    if(relationOf(state,mine,target)!=='accepted')fail(403,'Convide só pessoas com quem você já conversa.');
    if(!g.members.includes(target) && !g.invited.includes(target))g.invited.push(target);
    return { rt:{ kind:'chat_group_invite', key, group:true, members:[...g.members, target], targetKey:target } };
  }
  if(body.action==='chat_group_admin'){
    if(!g.members.includes(target))fail(404,'Participante não encontrado.');
    if(!g.admins.includes(target))g.admins.push(target);
    return { rt:{ kind:'chat_group_admin', key, group:true, members:g.members, targetKey:target } };
  }
  if(body.action==='chat_group_remove') {
    if(target===mine)fail(400,'Use Sair do grupo.');
    const prevMembers = [...g.members];
    g.members=g.members.filter(k=>k!==target);g.invited=g.invited.filter(k=>k!==target);g.admins=g.admins.filter(k=>k!==target);
    return { rt:{ kind:'chat_group_remove', key, group:true, members:prevMembers, removedKey:target } };
  }
  fail(400,'Ação desconhecida.');
}
