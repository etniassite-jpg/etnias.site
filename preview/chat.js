(() => {
'use strict';
const $ = selector => document.querySelector(selector);
const node = (tag, value, cls) => { const el=document.createElement(tag); if(value!==undefined)el.textContent=value; if(cls)el.className=cls; return el; };
const status = message => { const el=$('#chat-status'); if(el)el.textContent=message; };
const appendVerified = (el, ok, label='Conta verificada') => {
 if(!ok||!el)return;
 if(window.OpyVerifiedBadge)el.append(' ',window.OpyVerifiedBadge(label));
};
// Foto de perfil quando existe (mesmas origens aceitas em preview.js), miniatura padrão quando não.
const avatarOk = url => !!url && (/^\/api\/media\?id=[a-f0-9-]{36}$/.test(url) || /^\/assets\/archive\/avatar-[a-f0-9]{20}\.(jpg|jpeg|png|webp|gif)$/.test(url) || /^\/legado\/upload\/[\w./%-]+\.(jpg|jpeg|png|webp|gif)$/i.test(url));
const chatAvatarSrc = url => /^\/api\/media\?id=[a-f0-9-]{36}$/.test(url||'') ? `${url}&w=128` : url;
function avatarEl(name, url) {
 if (avatarOk(url)) { const img=node('img',undefined,'preview-avatar preview-avatar-image'); img.src=chatAvatarSrc(url); img.alt=''; img.width=48; img.height=48; img.loading='lazy'; img.decoding='async'; return img; }
 let h=0; for (const ch of String(name||'?')) h=(h*31+ch.codePointAt(0))>>>0;
 const el=node('img',undefined,'preview-avatar preview-avatar-image preview-avatar-default'); el.src=`/assets/avatars/indigena-${h%3+1}.webp`; el.alt=''; el.width=48; el.height=48; el.setAttribute('aria-hidden','true'); return el;
}
function groupAvatarEl(name, url) {
 if (avatarOk(url)) { const img=node('img',undefined,'preview-avatar preview-avatar-image chat-group-avatar'); img.src=chatAvatarSrc(url); img.alt=''; img.width=48; img.height=48; img.loading='lazy'; img.decoding='async'; return img; }
 const el=node('span',undefined,'preview-avatar chat-group-avatar');
 el.setAttribute('aria-hidden','true');
 el.innerHTML='<svg class="opy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 10 0v2"/><circle cx="17" cy="9" r="2.5"/><path d="M16 15a4 4 0 0 1 5 4v1"/></svg>';
 return el;
}
const time = value => new Intl.DateTimeFormat('pt-BR',{timeStyle:'short'}).format(new Date(value));
const dayKey = value => new Date(value).toDateString();
function dayLabel(value) {
 const d=new Date(value),today=new Date(),yesterday=new Date(Date.now()-864e5);
 if(d.toDateString()===today.toDateString())return 'Hoje';
 if(d.toDateString()===yesterday.toDateString())return 'Ontem';
 return new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long',...(d.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})}).format(d);
}
function shortWhen(value) {
 const label=dayLabel(value);
 if(label==='Hoje')return time(value);
 if(label==='Ontem')return label;
 if(Date.now()-value>6*864e5)return new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit'}).format(new Date(value));
 return new Intl.DateTimeFormat('pt-BR',{weekday:'long'}).format(new Date(value));
}

const MAX_VIDEO_BYTES=2*1024*1024*1024;
const MAX_IMAGE_BYTES=30*1024*1024;
const MAX_AUDIO_BYTES=8*1024*1024;
const MAX_FILE_BYTES=2*1024*1024;
const accepts={
 document:'application/pdf,text/plain,.pdf,.txt,.doc,.docx',
 camera:'image/*,video/*',
 photo:'image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif',
 video:'video/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp,.avi',
 gallery:'image/*,video/*,video/mp4,video/webm,video/quicktime,.mov,.mkv,.m4v',
 audio:'audio/*,.mp3,.m4a,.ogg,.webm,.wav,.aac'
};

let data, key=new URLSearchParams(location.search).get('p') || '', query='', loading=false, sending=false, older=false, reply=null, attachment=null, recorder=null, stream=null, timer, showContext=false, lastTypingSent=0, recTick, recStart=0, recordingDiscard=0, pushed=!!history.state?.chat;
const drafts=new Map(), pending=new Map(), sendQueues=new Map(), optimisticJobs=new Map(), typingTimers=new Map(), seenRtMsgIds=new Set();
let generation=0, reading=false, recordingGeneration=0, fileGeneration=0, box=key.startsWith('group:')||key.startsWith('room:')||key.startsWith('community:')||key.startsWith('page:')||key.startsWith('blog:')||key.startsWith('market:')?'groups':'main';
let attachMenuOpen=false, stickerTrayOpen=false, optionsMenuOpen=false, progressHideTimer=0;
let mentionCandidates=[], mentionActive=0, mentionSeq=0, mentionTimer=0;

const isGroupConv=c=>!!(c&&(c.group||String(c.key||'').startsWith('group:')||String(c.key||'').startsWith('room:')||String(c.key||'').startsWith('community:')||String(c.key||'').startsWith('page:')||String(c.key||'').startsWith('blog:')||String(c.key||'').startsWith('market:')||c.communityId||c.pageId||c.blogId||c.marketId||(c.kind&&c.kind!=='dm')));
const relationLabel={accepted:'Contato',request_out:'Solicitação enviada',request_in:'Quer conversar com você',declined_out:'Não aceitou a conversa',declined_in:'Você recusou',none:'Ainda não conectados'};

function revokePreview(att) {
 if(att?.previewUrl)try{URL.revokeObjectURL(att.previewUrl);}catch{}
}
function closeInlineMenus() {
 setAttachMenu(false);
 setStickerTray(false);
 setOptionsMenu(false);
 hideMentionPop();
}
function setAttachMenu(open) {
 attachMenuOpen=!!open;
 const el=$('#chat-attach-menu'), btn=$('#chat-plus');
 if(el)el.hidden=!attachMenuOpen;
 if(btn)btn.setAttribute('aria-expanded',String(attachMenuOpen));
 if(attachMenuOpen){setStickerTray(false);setOptionsMenu(false);hideMentionPop();}
}
function setStickerTray(open) {
 stickerTrayOpen=!!open;
 const tray=$('#chat-stickers-tray'), btn=$('#chat-emoji');
 if(btn)btn.setAttribute('aria-expanded',String(stickerTrayOpen));
 if(!tray)return;
 tray.hidden=!stickerTrayOpen;
 if(stickerTrayOpen){
  setAttachMenu(false);setOptionsMenu(false);hideMentionPop();
  if(!window.OpyStickers){tray.replaceChildren(node('p','As figurinhas não carregaram. Recarregue a página.','chat-hint'));return;}
  window.OpyStickers.open(tray,async st=>{
   setStickerTray(false);
   const current=key;
   if(!current||data?.selected?.key!==current)return;
   const clientId=crypto.randomUUID();
   const job={action:'dm',toKey:current,text:'',stickerId:st.id,clientId};
   sendOptimisticText(job,{sticker:st});
  });
 }
}
function setOptionsMenu(open) {
 const menu=$('#chat-options-menu'), btn=$('#chat-options');
 optionsMenuOpen=!!open && !!data?.selected;
 if(menu){menu.hidden=!optionsMenuOpen;if(!optionsMenuOpen)menu.replaceChildren();}
 if(btn)btn.setAttribute('aria-expanded',String(optionsMenuOpen));
}
function hideMentionPop() {
 mentionCandidates=[];mentionActive=0;
 const pop=$('#chat-mention-pop');
 if(pop){pop.hidden=true;pop.replaceChildren();}
}
function setUploadProgress(pct, label, tone='') {
 clearTimeout(progressHideTimer);
 const boxEl=$('#chat-upload-progress'), bar=$('#chat-upload-bar'), lbl=$('#chat-upload-label'), pctEl=$('#chat-upload-pct');
 if(!boxEl||!bar||!lbl||!pctEl)return;
 if(pct===null){boxEl.hidden=true;boxEl.className='chat-upload-progress';bar.style.width='0%';return;}
 const clamped=Math.max(0,Math.min(100,Math.round(pct)));
 boxEl.hidden=false;
 boxEl.className='chat-upload-progress'+(tone?' is-'+tone:'');
 lbl.textContent=label||'Enviando…';
 pctEl.textContent=clamped+'%';
 bar.style.width=clamped+'%';
 if(tone==='done')progressHideTimer=setTimeout(()=>setUploadProgress(null),1800);
}

function syncMobileView() {
 const ws=$('#chat-workspace');
 if(ws&&ws.dataset)ws.dataset.mobileView=key?'thread':'list';
 fitMessenger();
}
function fitMessenger() {
 const m=document.querySelector('#chat-workspace .chat-messenger');if(!m?.getBoundingClientRect||typeof innerWidth!=='number')return;
 if(innerWidth>700){m.style.height='';m.style.minHeight='';return;}
 const bar=document.querySelector('.opy-bottom'),barH=bar&&getComputedStyle(bar).display!=='none'?bar.getBoundingClientRect().height:0;
 const vv=window.visualViewport,full=vv?Math.min(vv.height,innerHeight):innerHeight,tight=innerHeight-full>160||document.body.classList.contains('opy-keyboard-open');
 m.style.minHeight=tight?'0':'';
 m.style.height=Math.max(tight?200:320,Math.floor(full-(m.getBoundingClientRect().top+scrollY)-barH-(tight?4:22)))+'px';
}
const logElInit=$('#chat-log');
let pinBottom=true;
function syncPinBottom(){const log=$('#chat-log');if(!log)return;pinBottom=log.scrollHeight-log.scrollTop-log.clientHeight<60;}
function keepLogPinned(){const log=$('#chat-log');if(!log||!pinBottom)return;log.scrollTop=log.scrollHeight;}
if(logElInit){
 logElInit.addEventListener('scroll',syncPinBottom,{passive:true});
 logElInit.addEventListener('load',()=>keepLogPinned(),true);
 logElInit.addEventListener('loadedmetadata',()=>keepLogPinned(),true);
 if(typeof ResizeObserver==='function'){new ResizeObserver(()=>keepLogPinned()).observe(logElInit);}
}
window.addEventListener('resize',()=>{fitMessenger();keepLogPinned();});
window.visualViewport?.addEventListener('resize',()=>{fitMessenger();keepLogPinned();setTimeout(()=>{fitMessenger();keepLogPinned();},120);if(document.body.classList.contains('opy-keyboard-open')||innerHeight-window.visualViewport.height>160){scrollTo(0,0);const log=$('#chat-log');log.scrollTop=log.scrollHeight;}});
syncMobileView();

function button(label, fn, parent) {
 const b=node('button',label,'preview-secondary');b.type='button';
 b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){status(e.message);if($('#chat-dialog').open)$('#chat-dialog-error').textContent=e.message;}finally{b.disabled=false;}};
 parent.append(b);return b;
}

async function request(body, params={}) {
 const url='/api/community?'+new URLSearchParams({view:'chat',key,...params});
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),25000);
 try {
  const response=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,chatView:true,viewKey:key})}:{})});
  const json=await response.json().catch(()=>({}));
  if(response.status===401){location.href='/entrar/?next='+encodeURIComponent(location.pathname+location.search);throw Error('Entre novamente.');}
  if(!response.ok)throw Error(json.error || 'Não foi possível concluir. Tente novamente.');
  return json;
 } catch(e) { if(e.name==='AbortError'||e instanceof TypeError)throw Error('Sem resposta da conexão. Seu rascunho continua aqui.');throw e; }
 finally {clearTimeout(timeout);}
}

function uploadRequest(body, onProgress) {
 const url='/api/community?'+new URLSearchParams({view:'chat',key});
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open('POST',url);
  xhr.withCredentials=true;
  xhr.timeout=180000;
  xhr.setRequestHeader('Content-Type','application/json');
  xhr.upload.onprogress=e=>{
   if(e.lengthComputable&&e.total>0){
    const ratio=Math.min(.99,e.loaded/e.total);
    onProgress?.(Math.round(ratio*100),'upload');
   }
  };
  xhr.upload.onload=()=>onProgress?.(100,'processing');
  xhr.onerror=()=>reject(Error('Sem resposta da conexão. Seu anexo continua pronto para tentar de novo.'));
  xhr.ontimeout=()=>reject(Error('O envio demorou além do esperado. Seu anexo continua aqui para tentar novamente.'));
  xhr.onload=()=>{
   let json={};try{json=JSON.parse(xhr.responseText);}catch{}
   if(xhr.status===401){location.href='/entrar/?next='+encodeURIComponent(location.pathname+location.search);return reject(Error('Entre novamente.'));}
   if(xhr.status<200||xhr.status>=300)return reject(Error(json.error||'Não foi possível concluir o envio.'));
   resolve(json);
  };
  xhr.send(JSON.stringify({...body,chatView:true,viewKey:key}));
 });
}

async function requestDelta(body, timeoutMs=20000) {
 const url='/api/community?'+new URLSearchParams({view:'chat',key});
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),timeoutMs);
 try {
  const response=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,chatDelta:true,viewKey:key})});
  const json=await response.json().catch(()=>({}));
  if(response.status===401){location.href='/entrar/?next='+encodeURIComponent(location.pathname+location.search);throw Error('Entre novamente.');}
  if(!response.ok)throw Error(json.error || 'Não foi possível concluir. Tente novamente.');
  return json;
 } catch(e) { if(e.name==='AbortError'||e instanceof TypeError)throw Error('Sem resposta da conexão. Toque em Reenviar para tentar novamente.');throw e; }
 finally {clearTimeout(timeout);}
}

function updateHeaderBadge() {
 if(!data)return;
 const headerBadge=document.querySelector('.messages-notification-container a');
 if(!headerBadge)return;
 const unread=(data.conversations||[]).reduce((s,c)=>s+(c.unread||0),0)+(data.requests||[]).length+(data.invitations||[]).length;
 let b=headerBadge.querySelector('.opy-header-badge');
 if(unread>0){if(!b){b=node('span',undefined,'opy-header-badge');headerBadge.append(b);}b.textContent=unread>99?'99+':String(unread);}
 else if(b)b.remove();
}

function upsertConversationPreview(threadKey, previewText, at, { incrementUnread=false }={}) {
 if(!data||!threadKey)return;
 data.conversations=data.conversations||[];
 let conv=data.conversations.find(c=>c.key===threadKey);
 const ts=at||Date.now();
 if(conv){
  if(previewText!==undefined)conv.last=String(previewText||'').slice(0,90);
  conv.at=Math.max(conv.at||0,ts);
  if(incrementUnread&&threadKey!==key)conv.unread=(conv.unread||0)+1;
 }else if(data.selected&&data.selected.key===threadKey){
  conv={
   key:threadKey,
   name:data.selected.name,
   username:data.selected.username||'',
   avatar:data.selected.avatar||'',
   verified:!!data.selected.verified,
   group:!!data.selected.group,
   membersCount:data.selected.members?.length||0,
   last:String(previewText||'').slice(0,90),
   at:ts,
   unread:0,
   pinned:false,
   muted:false,
   archived:false,
   pending:data.selected.relation==='none'||data.selected.relation==='request_out',
   declined:false
  };
  data.conversations.unshift(conv);
 }
 data.conversations.sort((a,b)=>(Number(!!b.pinned)-Number(!!a.pinned))||((b.at||0)-(a.at||0)));
 updateHeaderBadge();
}

function reconcileMessage(serverMsg, threadKey) {
 if(!data||!serverMsg)return false;
 if(serverMsg.id){
  seenRtMsgIds.add(serverMsg.id);
  if(seenRtMsgIds.size>300){const first=seenRtMsgIds.values().next().value;seenRtMsgIds.delete(first);}
 }
 if(serverMsg.clientId)optimisticJobs.delete(serverMsg.clientId);
 const previewText=serverMsg.deleted?'Mensagem apagada':(serverMsg.text||(serverMsg.sticker?'Figurinha':serverMsg.media?(serverMsg.media.kind==='image'?'Imagem':serverMsg.media.kind==='audio'?'Áudio':serverMsg.media.kind==='video'?'Vídeo':'Anexo'):''));
 const isOpen=threadKey===key;
 if(isOpen&&Array.isArray(data.messages)){
  const idx=data.messages.findIndex(m=>m.id===serverMsg.id||(serverMsg.clientId&&m.clientId===serverMsg.clientId));
  const clean={...serverMsg,_status:'sent'};
  if(idx>=0)data.messages[idx]=clean;
  else data.messages.push(clean);
 }
 upsertConversationPreview(threadKey,previewText,serverMsg.createdAt,{incrementUnread:!isOpen&&!serverMsg.own});
 return isOpen;
}

function preserveOptimistic(nextMessages, threadKey) {
 if(!optimisticJobs.size)return nextMessages;
 const byClientId=new Set(nextMessages.map(m=>m.clientId).filter(Boolean));
 const extras=[];
 for(const [cid,entry] of optimisticJobs){
  if(byClientId.has(cid)){optimisticJobs.delete(cid);continue;}
  if(entry.destination===threadKey&&entry.msg)extras.push(entry.msg);
 }
 return extras.length?[...nextMessages,...extras]:nextMessages;
}

function updateChatSubtitle() {
 const selected=data?.selected;
 const el=$('#chat-subtitle');
 if(!el)return;
 const typingNames=selected?.typing||[];
 el.textContent=selected ? (selected.blocked?'Envio bloqueado.':typingNames.length?typingNames.join(', ')+' está digitando…':selected.group?selected.members.length+(selected.members.length===1?' participante':' participantes'):(selected.username?'@'+selected.username:'Conversa privada')) : 'Encontre alguém pelo nome ou crie um grupo.';
}

async function action(body) { const current=key,version=++generation;loading=true;try{const next=await request(body);if(current===key&&version===generation){next.messages=preserveOptimistic(next.messages||[],current);data=next;older=false;render();}}finally{if(version===generation)loading=false;} }
function dialog(title, build) { closeInlineMenus();$('#chat-dialog-title').textContent=title;const boxEl=$('#chat-dialog-body');boxEl.replaceChildren();boxEl.className='';$('#chat-dialog-error').textContent='';build(boxEl);if(!$('#chat-dialog').open)$('#chat-dialog').showModal(); }
function field(parent,label,value='',multiline=false) { const wrap=node('label',label);const input=node(multiline?'textarea':'input');input.value=value;input.maxLength=multiline?2000:60;wrap.append(input);parent.append(wrap);return input; }
function selectPerson(parent,label,people=data.contacts) { const wrap=node('label',label),select=node('select'); for(const p of people){const option=node('option',p.name+(p.username?' (@'+p.username+')':''));option.value=p.key;select.append(option);}wrap.append(select);parent.append(wrap);return select; }

function recTime() { const s=Math.floor((Date.now()-recStart)/1000);$('#chat-rec-time').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');recTick=setTimeout(recTime,500); }
function setRecording(on) {
 for(const b of [$('#chat-voice'),$('#chat-btn-audio')]){
  if(!b)continue;
  b.setAttribute('aria-pressed',String(on));
  b.setAttribute('aria-label',on?'Parar gravação':'Gravar áudio');
  b.classList.toggle('is-recording',on);
 }
 if($('#chat-recording'))$('#chat-recording').hidden=!on;
 clearTimeout(recTick);
 if(on){recStart=Date.now();recTime();}
}
function stopRecording() { recordingGeneration++; if(recorder?.state==='recording')recorder.stop();stream?.getTracks().forEach(t=>t.stop());stream=null;clearTimeout(timer);setRecording(false); }
function stash() { if(key)drafts.set(key,{text:$('#chat-text').value,reply,attachment}); }
let lastChatLen=0;
function grow() {
 const t=$('#chat-text');if(!t)return;
 const len=t.value.length;
 const prevTop=t.scrollTop;
 const atEnd=(t.selectionStart??len)>=len-1;
 if(len===0){
  t.style.height='40px';
 }else if(len<lastChatLen){
  t.style.height='40px';
  t.style.height=Math.min(140,Math.max(40,t.scrollHeight))+'px';
  t.scrollTop=atEnd?t.scrollHeight:prevTop;
 }else if(t.scrollHeight>t.clientHeight&&t.clientHeight<140){
  t.style.height=Math.min(140,t.scrollHeight)+'px';
  if(atEnd)t.scrollTop=t.scrollHeight;
 }else if(atEnd&&t.scrollHeight>t.clientHeight){
  t.scrollTop=t.scrollHeight;
 }
 lastChatLen=len;
}

async function choose(next, fromPop) {
 if(sending){status('Aguarde o envio terminar.');return;}stopRecording();fileGeneration++;closeInlineMenus();setUploadProgress(null);stash();const previous=key;key=next;query='';$('#chat-search').value='';$('#chat-search-form').hidden=true;older=false;reply=null;attachment=null;
 syncMobileView();
 const saved=drafts.get(key);$('#chat-text').value=saved?.text || '';reply=saved?.reply || null;attachment=saved?.attachment || null;grow();
 const url='/chat/'+(key?'?p='+encodeURIComponent(key):'');
 if(!fromPop){if(key&&!previous&&history.pushState){history.pushState({chat:1},'',url);pushed=true;}else if(!key&&pushed){pushed=false;history.back();}else history.replaceState(history.state||null,'',url);}
 $('#chat-form').hidden=true;$('#chat-send').disabled=true;$('#chat-name').textContent=key?'Carregando conversa…':'Escolha uma conversa';$('#chat-log').replaceChildren();$('#chat-log').dataset.signature='';pinBottom=true;
 syncChatRtSubscription();
 await refresh(true);if(key)$('#chat-text').focus();
}

function media(item,parent) {
 if(!item)return;
 if(item.kind==='file'){const a=node('a','Baixar '+item.name,'chat-file-link');a.href=item.url;a.download=item.name;parent.append(a);return;}
 if(item.kind==='image'){
  const b=button('',()=>dialog(item.name,boxEl=>{const img=node('img');img.src=item.url;img.alt=item.name;boxEl.append(img);}),parent);b.className='chat-image-btn';b.setAttribute('aria-label','Abrir imagem '+item.name);
  const img=node('img',undefined,'chat-image');img.src=item.url;img.alt=item.name;img.loading='lazy';b.append(img);
  return;
 }
 if(item.kind==='audio'){
  const wrap=node('div',undefined,'chat-audio-wrap');
  const el=node('audio');el.src=item.url;el.controls=true;el.preload='metadata';el.setAttribute('playsinline','');el.setAttribute('aria-label',item.name||'Mensagem de áudio');
  const errRow=node('div',undefined,'chat-media-retry');errRow.hidden=true;
  const reloadBtn=node('button','Recarregar áudio','preview-secondary');reloadBtn.type='button';
  reloadBtn.onclick=()=>{errRow.hidden=true;el.src=item.url+(item.url.includes('?')?'&':'?')+'t='+Date.now();el.load();};
  errRow.append(node('small','Não foi possível carregar o áudio.'),reloadBtn);
  el.addEventListener('error',()=>{errRow.hidden=false;});
  el.addEventListener('canplay',()=>{errRow.hidden=true;});
  wrap.append(el,errRow);
  parent.append(wrap);
  return;
 }
 const wrap=node('div',undefined,'chat-video-wrap');
 if(item.orientation)wrap.dataset.orient=item.orientation;
 if(item.processing)wrap.append(node('small','Otimizando vídeo para reprodução rápida…','chat-video-note'));
 const el=node('video',undefined,'chat-video');el.src=item.url;el.controls=true;el.preload='metadata';el.setAttribute('playsinline','');el.setAttribute('aria-label',item.name||'Vídeo');
 el.addEventListener('loadedmetadata',()=>{if(el.videoWidth&&el.videoHeight){const o=el.videoHeight>el.videoWidth?'portrait':'landscape';wrap.dataset.orient=o;el.dataset.orient=o;}});
 const errRow=node('div',undefined,'chat-media-retry');errRow.hidden=true;
 const reloadBtn=node('button','Recarregar vídeo','preview-secondary');reloadBtn.type='button';
 reloadBtn.onclick=()=>{errRow.hidden=true;el.src=item.url+(item.url.includes('?')?'&':'?')+'t='+Date.now();el.load();};
 errRow.append(node('small','Não foi possível carregar o vídeo agora.'),reloadBtn);
 el.addEventListener('error',()=>{errRow.hidden=false;});
 el.addEventListener('canplay',()=>{errRow.hidden=true;});
 wrap.append(el,errRow);
 parent.append(wrap);
}

function renderChatText(textValue, mentions) {
 const p=node('p');
 const str=String(textValue||'');
 const map=mentions||{};
 const knownByUsername=new Map();
 for(const cand of mentionPool()){if(cand.username)knownByUsername.set(cand.username.toLowerCase(),cand.key);}
 const re=/(^|[^\w@.])@([a-z0-9][a-z0-9._]{2,23})/gi;
 let last=0;
 for(const match of str.matchAll(re)){
  const rawUser=match[2].replace(/\.+$/,'');
  const lower=rawUser.toLowerCase();
  const targetKey=map[lower]||knownByUsername.get(lower);
  const start=match.index+match[1].length;
  if(!targetKey)continue;
  if(start>last)p.append(document.createTextNode(str.slice(last,start)));
  const a=node('a','@'+rawUser,'opy-mention');
  a.href='/perfil/?u='+encodeURIComponent(targetKey);
  p.append(a);
  last=start+1+rawUser.length;
 }
 if(last<str.length)p.append(document.createTextNode(str.slice(last)));
 return p;
}

function mentionPool() {
 const out=[], seen=new Set();
 const myKey='id:'+data?.me?.id;
 const add=p=>{
  if(!p||!p.username||p.key===myKey)return;
  const u=String(p.username).toLowerCase();
  if(seen.has(u))return;
  seen.add(u);
  out.push({key:p.key,name:p.name,username:p.username,avatar:p.avatar||'',verified:!!p.verified});
 };
 if(data?.selected?.members?.length)for(const m of data.selected.members)add(m);
 if(data?.selected&&!data.selected.group)add(data.selected);
 for(const p of data?.contacts||[])add(p);
 for(const p of data?.people||[])add(p);
 return out;
}

function checkMentionTrigger() {
 const ta=$('#chat-text');if(!ta||!data?.selected){hideMentionPop();return;}
 const pos=ta.selectionStart??ta.value.length;
 const before=ta.value.slice(0,pos);
 const m=/(^|\s)@([a-z0-9._]{0,24})$/i.exec(before);
 if(!m){hideMentionPop();return;}
 const q=m[2].toLowerCase();
 const pool=mentionPool();
 const hits=pool.filter(p=>p.username.toLowerCase().includes(q)||p.name.toLocaleLowerCase('pt-BR').includes(q)).slice(0,6);
 mentionCandidates=hits;
 if(mentionActive>=Math.max(1,hits.length))mentionActive=0;
 if(hits.length)paintMentionPop();else hideMentionPop();
 clearTimeout(mentionTimer);
 if(q.length>=2&&hits.length<4){
  const seq=++mentionSeq;
  mentionTimer=setTimeout(async()=>{
   try{
    const res=await request(null,{find:q});
    if(seq!==mentionSeq)return;
    const merged=[...hits];const seen=new Set(merged.map(x=>x.username.toLowerCase()));
    for(const f of res.found||[]){
     if(!f.username||seen.has(f.username.toLowerCase()))continue;
     seen.add(f.username.toLowerCase());
     merged.push({key:f.key,name:f.name,username:f.username,avatar:f.avatar||'',verified:!!f.verified});
    }
    mentionCandidates=merged.slice(0,6);mentionActive=0;
    if(mentionCandidates.length)paintMentionPop();
   }catch{}
  },180);
 }
}

function paintMentionPop() {
 const pop=$('#chat-mention-pop');if(!pop)return;
 if(!mentionCandidates.length){pop.hidden=true;pop.replaceChildren();return;}
 pop.hidden=false;
 pop.replaceChildren();
 mentionCandidates.forEach((p,idx)=>{
  const li=node('li');li.setAttribute('role','option');li.setAttribute('aria-selected',String(idx===mentionActive));
  const b=node('button',undefined,'chat-mention-item'+(idx===mentionActive?' is-active':''));b.type='button';
  b.append(avatarEl(p.name,p.avatar));
  const meta=node('span',undefined,'chat-mention-meta');
  const nm=node('strong',p.name);appendVerified(nm,p.verified);
  meta.append(nm,node('small','@'+p.username));
  b.append(meta);
  b.onmousedown=e=>{e.preventDefault();applyMention(p);};
  b.onclick=()=>applyMention(p);
  li.append(b);
  pop.append(li);
 });
}

function applyMention(p) {
 const ta=$('#chat-text');if(!ta||!p?.username)return;
 const pos=ta.selectionStart??ta.value.length;
 const before=ta.value.slice(0,pos);
 const after=ta.value.slice(pos);
 const replaced=before.replace(/(^|\s)@[a-z0-9._]*$/i,`$1@${p.username} `);
 ta.value=replaced+after;
 ta.setSelectionRange(replaced.length,replaced.length);
 hideMentionPop();
 grow();ready();ta.focus();
}

function messageActions(m) {
 dialog('Ações da mensagem',actions=>{
  actions.className='chat-menu';
  if(!m.deleted){
   const react=node('div',undefined,'chat-react-row');react.setAttribute('aria-label','Reações');actions.append(react);
   for(const symbol of ['👍','❤️','👏','😂','😢']){const b=button(symbol,async()=>{const nextReact=m.reaction===symbol?'':symbol;const res=await requestDelta({action:'chat_react',messageId:m.id,reaction:nextReact});if(res.message)reconcileMessage(res.message,key);render();$('#chat-dialog').close();},react);b.setAttribute('aria-label','Reagir com '+symbol);b.setAttribute('aria-pressed',String(m.reaction===symbol));}
   button('Responder',()=>{reply=m;paintDraft();$('#chat-dialog').close();$('#chat-text').focus();},actions);
   button('Copiar',async()=>{await navigator.clipboard.writeText(m.text);$('#chat-dialog').close();status('Texto copiado.');},actions);
   button('Encaminhar texto',()=>dialog('Encaminhar texto',boxEl=>{boxEl.append(node('p','Confirme que você tem permissão para compartilhar este texto em outra conversa. Anexos não serão copiados.'));const target=selectPerson(boxEl,'Para quem?');button('Encaminhar',async()=>{const res=await requestDelta({action:'dm',toKey:target.value,text:m.text,clientId:crypto.randomUUID()});if(res.message)reconcileMessage(res.message,target.value);render();$('#chat-dialog').close();status('Texto encaminhado.');},boxEl);}),actions);
   if(data?.selected?.group&&!m.own&&m.fromKey?.startsWith('id:')){
    button('Mensagem privada para '+(m.fromName||'participante'),async()=>{$('#chat-dialog').close();box='main';await choose(m.fromKey);},actions);
   }
   if(m.own)button('Editar',()=>dialog('Editar mensagem',boxEl=>{const input=field(boxEl,'Texto',m.text,true);button('Salvar',async()=>{const res=await requestDelta({action:'chat_edit',messageId:m.id,text:input.value});if(res.message)reconcileMessage(res.message,key);render();$('#chat-dialog').close();},boxEl);}),actions);
  }
  button('Apagar para mim',async()=>{await requestDelta({action:'chat_delete',messageId:m.id,scope:'me'});if(Array.isArray(data?.messages))data.messages=data.messages.filter(x=>x.id!==m.id);render();$('#chat-dialog').close();},actions);
  if(m.own&&!m.deleted)button('Apagar para todos',()=>dialog('Apagar mensagem',boxEl=>{boxEl.append(node('p','O texto e o anexo deixam de estar disponíveis nesta conversa. Cópias feitas fora da plataforma não podem ser removidas.'));button('Confirmar exclusão',async()=>{await requestDelta({action:'chat_delete',messageId:m.id,scope:'all'});const targetMsg=(data?.messages||[]).find(x=>x.id===m.id);if(targetMsg){targetMsg.deleted=true;targetMsg.text='';targetMsg.media=null;targetMsg.sticker=null;targetMsg.reactions={};}render();$('#chat-dialog').close();},boxEl);}),actions);
  if(!m.own)button('Registrar denúncia',()=>dialog('Registrar denúncia',boxEl=>{boxEl.append(node('p','O registro fica salvo, mas a equipe de revisão ainda não está conectada nesta prévia. Bloqueie a pessoa para impedir novas mensagens. Não use este canal para emergências.'));const input=field(boxEl,'Motivo','',true);input.maxLength=500;button('Registrar',async()=>{await action({action:'chat_report',messageId:m.id,reason:input.value});$('#chat-dialog').close();status('Registro salvo. Revisão humana ainda não conectada.');},boxEl);}),actions);
 });
}

function message(m, showDay) {
 const article=node('article',undefined,'chat-row'+(m.own?' is-mine':'')+(m.call?' is-call':''));article.dataset.message=m.id;
 if(showDay)article.append(node('p',dayLabel(m.createdAt),'chat-day'));
 if(m.call){
  const pill=node('p',undefined,'chat-call-pill'+(['missed','declined','failed'].includes(m.call.status)?' is-missed':''));
  pill.append(node('span',m.text),node('small',time(m.createdAt)));article.append(pill);return article;
 }
 const line=node('div',undefined,'chat-row-line');
 const meInfo=window.OpyShared?.state?.me||data?.me||{};
 const meAv=data?.me?.avatar||window.OpyShared?.state?.me?.avatar||document.querySelector('[data-community-avatar] img')?.getAttribute('src')||'';
 const senderName=m.own?(meInfo.name||'Você'):(m.fromName||data?.selected?.name||'Pessoa');
 const senderAv=m.own?(m.fromAvatar||meAv):(m.fromAvatar||data?.selected?.members?.find(x=>x.key===m.fromKey)?.avatar||data?.selected?.avatar||'');
 const av=avatarEl(senderName,senderAv);av.classList.add('chat-msg-av');
 const bodyWrap=node('div',undefined,'chat-row-body');
 const bubble=node('div',undefined,'chat-bubble'+(m.own?' is-mine':'')+(m.sticker&&!m.text&&!m.deleted?' is-sticker':'')+(m._status==='sending'?' is-sending':'')+(m._status==='failed'?' is-failed':''));
 if(data?.selected?.group&&!m.own){const senderHdr=node('strong',m.fromName,'chat-author');appendVerified(senderHdr,m.fromVerified);bubble.append(senderHdr);}
 if(m.reply)bubble.append(node('blockquote',(m.reply.name?m.reply.name+': ':'')+m.reply.text));
  if(m.deleted)bubble.append(node('p','Mensagem apagada','is-deleted'));
  else if(m.text){const p=node('p');bubble.append(p);if(window.OpyUI)p.append(OpyUI.richText(m.text,{size:64}));else{const t=renderChatText(m.text,m.mentions);if(t&&t.nodeType)bubble.append(t);else{p.textContent=m.text;}}}
 if(m.sticker){const im=node('img',undefined,'chat-sticker');im.src=m.sticker.url;im.alt='Figurinha: '+m.sticker.name;im.width=128;im.height=128;im.loading='lazy';bubble.append(im);}
 media(m.media,bubble);bodyWrap.append(bubble);
 const meta=node('div',undefined,'chat-meta');
 const when=node('small',time(m.createdAt)+(m.editedAt?' · editada':''));when.title=new Date(m.createdAt).toLocaleString('pt-BR');meta.append(when);
 if(m.own){
  if(m._status==='sending'){
   const tick=node('small','◷','chat-tick is-sending');tick.title='Enviando…';tick.setAttribute('aria-label','Enviando');meta.append(tick);
  }else if(m._status==='failed'){
   const retryBtn=node('button','Falhou · Reenviar','chat-retry-inline');retryBtn.type='button';
   retryBtn.onclick=()=>retryOptimistic(m.clientId);
   meta.append(retryBtn);
  }else if(m.read){
   const tick=node('small','✓✓','chat-tick is-read');tick.title='Lida';tick.setAttribute('aria-label','Lida');meta.append(tick);
  }else{
   const tick=node('small','✓','chat-tick');tick.title='Entregue';tick.setAttribute('aria-label','Entregue');meta.append(tick);
  }
 }
 if(Object.keys(m.reactions||{}).length)meta.append(node('span',Object.entries(m.reactions).map(([r,n])=>r+(n>1?' '+n:'')).join(' '),'chat-reactions'));
 if(m._status!=='sending'&&m._status!=='failed'){
  const more=button('⋯',()=>messageActions(m),meta);more.className='chat-bubble-more';more.setAttribute('aria-label','Ações da mensagem');
 }
 bodyWrap.append(meta);
 line.append(av,bodyWrap);
 article.append(line);
 return article;
}

function paintNotice(selected) {
 const notice=$('#chat-notice'),actions=$('#chat-notice-actions');actions.replaceChildren();
 notice.hidden=!selected?.notice;if(!selected?.notice)return;
 $('#chat-notice-text').textContent=selected.notice;
 if(selected.relation==='request_in'){
  const ok=button('Aceitar',async()=>{await action({action:'chat_request_accept',key});box='main';render();status('Conversa aceita.');},actions);ok.className='opy-primary';
  button('Recusar',async()=>{const old=key;await action({action:'chat_request_decline',key:old});await choose('');status('Solicitação recusada.');},actions);
  button('Bloquear',async()=>{const old=key;await action({action:'chat_block',key:old,blocked:true});await choose('');status('Pessoa bloqueada.');},actions);
 }
}

function paintContext() {
 const panel=$('#chat-context'),toggle=$('#chat-info-toggle');
 if(!panel||!toggle)return;
 const selected=data?.selected;
 toggle.hidden=!selected;
 toggle.setAttribute('aria-expanded',String(!!(selected&&showContext)));
 if(!selected||!showContext){panel.hidden=true;panel.replaceChildren();return;}
 panel.hidden=false;panel.replaceChildren();
 const head=node('div',undefined,'chat-context-head');
 const titleWrap=node('div');
 const h3=node('h3',selected.name);appendVerified(h3,selected.verified);
 titleWrap.append(h3);
 if(selected.username)titleWrap.append(node('small','@'+selected.username));
 if(selected.affiliation)titleWrap.append(node('small',selected.affiliation));
 head.append(titleWrap);
 const closeBtn=button('Fechar',()=>{showContext=false;paintContext();},head);
 closeBtn.id='chat-context-close';
 panel.append(head);
 if(selected.bio||selected.description)panel.append(node('p',selected.bio||selected.description,'chat-context-bio'));
 panel.append(node('p',selected.group?'Grupo privado com convite. Mensagens anteriores à sua entrada não são exibidas.':'Conversa direta privada entre contas autenticadas do Etnias.','chat-context-note'));
 if(selected.group&&selected.members?.length){
  const sec=node('section',undefined,'chat-context-section');
  sec.append(node('h4','Participantes ('+selected.members.length+')'));
  for(const m of selected.members){
   const row=node('div',undefined,'chat-context-member');
   const who=node('div',undefined,'chat-context-member-who');
   const item=node('span',m.name+(m.username?' @'+m.username:'')+(m.admin?' · administração':''));
   appendVerified(item,m.verified);
   who.append(avatarEl(m.name,m.avatar),item);
   row.append(who);
   if(m.key!=='id:'+data.me.id){
    const acts=node('div',undefined,'chat-context-member-acts');
    const dmBtn=button('Mensagem',async()=>{showContext=false;paintContext();box='main';await choose(m.key);},acts);
    dmBtn.className='preview-secondary chat-member-dm-btn';
    dmBtn.setAttribute('aria-label','Enviar mensagem privada para '+m.name);
    row.append(acts);
   }
   sec.append(row);
  }
  if(selected.admin){
   const admRow=node('div',undefined,'chat-context-actions');
   button('Editar grupo',()=>openEditGroupDialog(selected),admRow);
   const invitable=data.contacts.filter(c=>!selected.members.some(m=>m.key===c.key));
   button('Adicionar pessoa',()=>openInviteGroupDialog(selected,invitable),admRow);
   sec.append(admRow);
  }
  panel.append(sec);
 }
 if(selected.sharedMedia?.length){
  const sec=node('section',undefined,'chat-context-section');
  sec.append(node('h4','Anexos compartilhados ('+selected.sharedMedia.length+')'));
  for(const item of selected.sharedMedia){
   const a=node('a',item.name,'preview-text-link');a.href=item.url;if(item.kind==='file')a.download=item.name;
   sec.append(a);
  }
  panel.append(sec);
 }
}

function paintDraft() {
 const area=$('#chat-reply');area.replaceChildren();if(reply){area.append(node('p','Respondendo: '+reply.text.slice(0,100)));button('Cancelar resposta',()=>{reply=null;paintDraft();},area);}
 const slot=$('#chat-attachment');slot.replaceChildren();
 if(attachment){
  const wrap=node('div',undefined,'chat-attachment-preview');
  if(attachment.kind==='image'&&attachment.previewUrl){const im=node('img');im.src=attachment.previewUrl;im.alt=attachment.name;wrap.append(im);}
  else if(attachment.kind==='audio'&&attachment.previewUrl){const au=node('audio');au.src=attachment.previewUrl;au.controls=true;au.preload='metadata';au.setAttribute('playsinline','');wrap.append(au);}
  else if(attachment.kind==='video'&&attachment.previewUrl){const vd=node('video');vd.src=attachment.previewUrl;vd.muted=true;vd.controls=true;vd.preload='metadata';vd.setAttribute('playsinline','');wrap.append(vd);}
  const kb=attachment.size?` (${attachment.size>1048576?(attachment.size/1048576).toFixed(1).replace('.',',')+' MB':Math.max(1,Math.round(attachment.size/1024))+' KB'})`:'';
  wrap.append(node('span',attachment.name+kb));
  button('Remover anexo',()=>{revokePreview(attachment);attachment=null;$('#chat-file').value='';setUploadProgress(null);paintDraft();},wrap);
  slot.append(wrap);
 }
 const retry=$('#chat-retry');retry.replaceChildren();const job=pending.get(key);
 if(job&&!sending){
  retry.append(node('p','Envio sem confirmação. Tentar novamente não duplica a mensagem.'));
  button('Tentar novamente',()=>send(job),retry).className='opy-primary';
  button('Cancelar tentativa',()=>{pending.delete(key);paintDraft();},retry);
 }
 $('#chat-send').disabled=sending||!!job||!!data?.selected?.blocked||data?.selected?.key!==key;ready();
 if(pinBottom)requestAnimationFrame(keepLogPinned);
}

function ready() { const b=$('#chat-send');b.classList.toggle('is-ready',!!$('#chat-text').value.trim()||!!attachment);b.classList.toggle('is-sending',sending); }

function render() {
 if(!data)return;
 syncMobileView();
 const filter=$('#chat-find').value.trim().toLocaleLowerCase('pt-BR'),showArchived=$('#chat-archives').checked;
 const list=$('#chat-list');
 const source=box==='requests'?data.requests:box==='groups'?data.conversations.filter(isGroupConv):data.conversations.filter(c=>!isGroupConv(c));
 const entries=source.filter(p=>!p.archived||showArchived).filter(p=>p.name.toLocaleLowerCase('pt-BR').includes(filter));
 updateHeaderBadge();
 const open=new Set(data.conversations.map(c=>c.key));
 const people=box==='main'?(data.people||[]).filter(p=>!open.has(p.key)).filter(p=>p.name.toLocaleLowerCase('pt-BR').includes(filter)||(p.username||'').toLocaleLowerCase('pt-BR').includes(filter)):[];
 const listSig=JSON.stringify([box,filter,showArchived,key,entries,people,data.invitations]);
 if(list.dataset.sig!==listSig){list.dataset.sig=listSig;list.replaceChildren();
 for(const b of document.querySelectorAll('[data-box]'))b.setAttribute('aria-pressed',String(b.dataset.box===box));
 const gc=$('#chat-groups-count');if(gc){const gu=data.conversations.filter(isGroupConv).reduce((s,c)=>s+(c.unread||0),0);gc.hidden=!gu;gc.textContent=String(gu);}
 const rc=$('#chat-requests-count');rc.hidden=!data.requests.length;rc.textContent=String(data.requests.length);
 for(const p of entries){
  const li=node('li');const b=button('',()=>choose(p.key),li);b.className='chat-person-btn'+(p.group?' is-group':'');b.setAttribute('aria-pressed',String(key===p.key));
  const av=p.group?groupAvatarEl(p.name,p.avatar):avatarEl(p.name,p.avatar);
  const meta=node('span',undefined,'chat-person-meta');
  const titleLine=node('span',undefined,'chat-person-title');
  const nm=node('strong',p.name);appendVerified(nm,p.verified);
  titleLine.append(nm);
  if(p.group)titleLine.append(node('span','Grupo','chat-kind-badge is-group'));
  meta.append(titleLine,node('small',p.declined?'Não aceitou a conversa':p.pending?'Solicitação enviada · '+(p.last||''):(p.pinned?'Fixada · ':'')+(p.last || (p.group?((p.membersCount||1)+' participante'+(p.membersCount===1?'':'s')+' · Grupo privado'):'Conversa privada'))));
  const side=node('span',undefined,'chat-person-side');if(p.at)side.append(node('small',shortWhen(p.at)));if(p.unread){const u=node('span',String(p.unread),'chat-unread');u.setAttribute('aria-label',p.unread+' não lidas');side.append(u);}
  b.append(av,meta,side);list.append(li);
 }
 if(!entries.length)list.append(node('li',box==='requests'?'Nenhuma solicitação. Quando alguém sem vínculo com você mandar mensagem, ela aparece aqui para você aceitar ou recusar.':box==='groups'?'Nenhum grupo privado ainda. Toque em Grupo para criar o seu.':filter&&!people.length?'Ninguém com esse nome nas suas conversas. Use Conversar para procurar outras pessoas.':people.length?'Nenhuma conversa ainda. Comece com alguém que você já conhece:':'Nenhuma conversa ainda. Toque em Conversar ou Grupo para começar.','chat-list-empty'));
 if(people.length){
  if(entries.length)list.append(node('li','Pessoas','chat-list-heading'));
  for(const p of people){
   const li=node('li');const b=button('',()=>choose(p.key),li);b.className='chat-person-btn';b.setAttribute('aria-pressed',String(key===p.key));
   const meta=node('span',undefined,'chat-person-meta');
   const nm=node('strong',p.name);appendVerified(nm,p.verified);
   meta.append(nm,node('small',(p.username?'@'+p.username+' · ':'')+(p.relation==='accepted'?'Toque para conversar':p.relation==='declined_in'?'Você recusou antes · enviar reabre a conversa':'Você segue · a primeira mensagem vai como solicitação')));
   b.append(avatarEl(p.name,p.avatar),meta);list.append(li);
  }
 }
 }
 const invites=$('#chat-invitations');invites.replaceChildren();for(const invite of data.invitations){const card=node('div',undefined,'chat-invite');card.append(node('p','Convite: '+invite.name));button('Aceitar',()=>action({action:'chat_group_accept',key:invite.key}),card);button('Recusar',()=>action({action:'chat_group_decline',key:invite.key}),card);invites.append(card);}
 const selected=data.selected;
 const nameEl=$('#chat-name');
 if(nameEl){nameEl.textContent=selected?.name || 'Escolha uma conversa';if(selected?.verified)appendVerified(nameEl,true);}
 const kindBadge=$('#chat-kind-badge');
 if(kindBadge){
  kindBadge.hidden=!selected;
  if(selected){
   kindBadge.textContent=selected.group?'Grupo privado':'Privado';
   kindBadge.className='chat-kind-badge '+(selected.group?'is-group':'is-dm');
  }
 }
 const avEl=$('#chat-avatar');
 if(avEl){
  const nextAv=selected?.group?groupAvatarEl(selected.name,selected.avatar):avatarEl(selected?.name||'C',selected?.avatar);
  nextAv.id='chat-avatar';
  avEl.replaceWith(nextAv);
 }
 updateChatSubtitle();
 $('#chat-call-audio').hidden=!selected;$('#chat-call-video').hidden=!selected;
 $('#chat-options').hidden=!selected;$('#chat-older').hidden=!data.hasMore;
 if(!selected)setOptionsMenu(false);
 paintNotice(selected);
 $('#chat-form').hidden=!selected||!selected.canSend||selected.relation==='request_in';
 const textOnly=selected?.relation==='none';
 if($('#chat-plus'))$('#chat-plus').hidden=textOnly;
 if($('#chat-main-toolbar'))$('#chat-main-toolbar').hidden=textOnly;
 if($('#chat-voice'))$('#chat-voice').hidden=textOnly;
 const log=$('#chat-log');const signature=JSON.stringify(data.messages);
 const shouldScrollBottom=pinBottom||(log.scrollHeight-log.scrollTop-log.clientHeight<60);
 const scroll=log.scrollTop,height=log.scrollHeight;
 paintContext();
 paintDraft();
 if(log.dataset.signature!==signature){log.dataset.signature=signature;const existing=new Map([...document.querySelectorAll('#chat-log [data-message]')].map(el=>[el.dataset.message,el]));
 const ids=new Set(data.messages.map(m=>m.id));for(const [id,el] of existing)if(!ids.has(id))el.remove();
 for(const empty of document.querySelectorAll('#chat-log .chat-empty'))empty.remove();
 data.messages.forEach((m,index)=>{const showDay=index===0||dayKey(data.messages[index-1].createdAt)!==dayKey(m.createdAt);let el=existing.get(m.id);const value=JSON.stringify([m,showDay,!!selected?.group]);if(!el||el.dataset.value!==value){const next=message(m,showDay);next.dataset.value=value;if(el){const playing=el.querySelector('audio,video'),replacement=next.querySelector('audio,video');if(playing&&replacement&&playing.src===replacement.src)replacement.replaceWith(playing);el.replaceWith(next);}el=next;}if(log.children[index]!==el)log.insertBefore(el,log.children[index]||null);});
 if(!data.messages.length)log.append(node('p',query?'Nenhuma mensagem encontrada.':data.selected?'A conversa começa com sua primeira mensagem.':'Escolha uma conversa ao lado ou toque em Conversar ou Grupo para começar.','chat-empty'));
 if(older)log.scrollTop=scroll+log.scrollHeight-height;
 else if(shouldScrollBottom){pinBottom=true;log.scrollTop=log.scrollHeight;requestAnimationFrame(keepLogPinned);}
 }
}

async function markRead(){
 if(!key||!data?.selected||data.selected.key!==key||document.hidden||query||loading||sending||reading)return;
 const log=$('#chat-log');if(log.scrollHeight-log.scrollTop-log.clientHeight>60)return;
 const conv=data.conversations.find(c=>c.key===key);
 const last=[...(data.messages||[])].reverse().find(m=>m.id&&!String(m.id).startsWith('opt:'));
 if(!conv?.unread||!last)return;
 const targetKey=key, prevUnread=conv.unread;
 conv.unread=0;
 updateHeaderBadge();
 render();
 reading=true;
 try{await requestDelta({action:'chat_read',key:targetKey,messageId:last.id});}
 catch{conv.unread=prevUnread;updateHeaderBadge();}
 finally{reading=false;}
}
async function refresh(force=false){if((loading&&!force)||sending)return;loading=true;const current=key,version=++generation;try{const next=await request(null,{q:query});if(current!==key||version!==generation)return;if(older){const ids=new Set(next.messages.map(m=>m.id));next.messages=[...data.messages.filter(m=>!ids.has(m.id)),...next.messages];next.hasMore=data.hasMore;}next.messages=preserveOptimistic(next.messages||[],current);data=next;render();status(navigator.onLine?'':'Sem conexão.');}catch(e){if(version===generation)status(e.message);}finally{if(version===generation)loading=false;}await markRead().catch(()=>{});}

function enqueueThreadSend(destination, fn) {
 const prev=sendQueues.get(destination)||Promise.resolve();
 const next=prev.catch(()=>{}).then(fn);
 sendQueues.set(destination,next);
 next.finally(()=>{if(sendQueues.get(destination)===next)sendQueues.delete(destination);});
 return next;
}

function sendOptimisticText(job, extra={}) {
 const destination=job.toKey;
 if(!destination||!data?.me)return;
 const wasUnconnected=data?.selected?.key===destination&&data.selected.relation==='none';
 const optMsg={
  id:'opt:'+job.clientId,
  clientId:job.clientId,
  fromKey:'id:'+data.me.id,
  fromName:data.me.name,
  fromAvatar:data.me.avatar||'',
  own:true,
  text:String(job.text||'').trim(),
  mentions:{},
  createdAt:Date.now(),
  editedAt:0,
  deleted:false,
  reply:extra.reply?{id:extra.reply.id,name:extra.reply.fromName||'',text:String(extra.reply.text||'').slice(0,160)}:null,
  media:null,
  sticker:extra.sticker||null,
  reactions:{},
  reaction:'',
  read:false,
  _status:'sending'
 };
 optimisticJobs.set(job.clientId,{destination,job,msg:optMsg,wasUnconnected});
 if(destination===key){
  data.messages=data.messages||[];
  data.messages.push(optMsg);
  older=false;
 }
 upsertConversationPreview(destination,optMsg.text||(optMsg.sticker?'Figurinha':''),optMsg.createdAt);
 render();
 if(destination===key){const log=$('#chat-log');if(log)log.scrollTop=log.scrollHeight;}
 status('');
 const sentBtn=$('#chat-send');
 if(sentBtn){sentBtn.classList.add('is-sent');setTimeout(()=>sentBtn.classList.remove('is-sent'),450);}
 enqueueThreadSend(destination,()=>dispatchOptimisticJob(job.clientId));
}

async function dispatchOptimisticJob(clientId) {
 const entry=optimisticJobs.get(clientId);
 if(!entry)return;
 const {destination,job,msg,wasUnconnected}=entry;
 try{
  const res=await requestDelta(job);
  if(res?.message){
   reconcileMessage(res.message,destination);
   render();
   if(destination===key){const log=$('#chat-log');if(log&&log.scrollHeight-log.scrollTop-log.clientHeight<120)log.scrollTop=log.scrollHeight;}
  }else{
   optimisticJobs.delete(clientId);
   if(msg)msg._status='sent';
   render();
  }
  if(wasUnconnected&&destination===key)refresh(true).catch(()=>{});
 }catch(e){
  if(msg){msg._status='failed';msg._error=e.message;}
  if(destination===key)status(e.message);
  render();
 }
}

function retryOptimistic(clientId) {
 const entry=optimisticJobs.get(clientId);
 if(!entry||entry.msg._status==='sending')return;
 entry.msg._status='sending';
 status('');
 render();
 enqueueThreadSend(entry.destination,()=>dispatchOptimisticJob(clientId));
}

async function send(job){
 if(data?.selected?.key!==key)return;
 const destination=key;
 const submittedText=$('#chat-text').value,submittedAttachment=attachment,submittedReply=reply;
 const isMediaJob=job?!!(job.media||job.chunkedFile):!!attachment;
 // Caminho instantâneo (0 ms) para mensagens de texto sem anexo: não trava o campo nem aguarda round-trip.
 if(!isMediaJob&&!job){
  if(!submittedText.trim())return;
  closeInlineMenus();
  const nextJob={action:'dm',toKey:destination,text:submittedText,clientId:crypto.randomUUID(),replyTo:submittedReply?.id || null};
  $('#chat-text').value='';grow();
  reply=null;
  drafts.delete(destination);
  paintDraft();
  $('#chat-text').focus();
  sendOptimisticText(nextJob,{reply:submittedReply});
  return;
 }
 if(sending)return;
 if(!job&&pending.get(key))return;
 if(!job){
  if(!submittedText.trim()&&!attachment)return;
  job={action:'dm',toKey:key,text:submittedText,clientId:crypto.randomUUID(),replyTo:reply?.id || null,...(attachment?.chunked?{chunkedFile:attachment.file,chunkedKind:attachment.kind,chunkedName:attachment.name}:{media:attachment?{name:attachment.name,data:attachment.data}:null})};
  window.OpySounds?.play('chat_send');
 }
 closeInlineMenus();
 generation++;loading=false;pending.set(destination,job);sending=true;paintDraft();
 const hasMedia=!!(job.media||job.chunkedFile);
 if(hasMedia){
  setUploadProgress(4,'Iniciando envio…','busy');
  status('Enviando anexo…');
 }else status('Enviando…');
 try{
  let next;
  if(job.chunkedFile&&window.OpyUploader){
   const ac=new AbortController();
   const progHost=$('#chat-upload-progress');
   const cancelBtn=progHost?($('#chat-upload-cancel')||Object.assign(node('button','Cancelar','preview-secondary'),{id:'chat-upload-cancel',type:'button'})):null;
   if(cancelBtn&&progHost&&!cancelBtn.isConnected)progHost.append(cancelBtn);
   if(cancelBtn){cancelBtn.hidden=false;cancelBtn.onclick=()=>{try{ac.abort();}catch{}};}
   try{
    const upRes=await window.OpyUploader.uploadFile(job.chunkedFile,{
     kind:job.chunkedKind||'video',
     waitForReady:true,
     signal:ac.signal,
     onProgress:p=>{
      if(key!==destination)return;
      setUploadProgress(p.percent||0,p.label||'Enviando…',p.phase==='ready'?'done':'busy');
      status(p.label||'Enviando…');
     }
    });
    next=await request({action:'dm',toKey:destination,text:job.text,clientId:job.clientId,replyTo:job.replyTo,uploadedMediaId:upRes.mediaId});
   }finally{
    if(cancelBtn)cancelBtn.hidden=true;
   }
  }else{
   next=hasMedia
    ? await uploadRequest(job,(pct,phase)=>{
       if(key!==destination)return;
       if(phase==='processing')setUploadProgress(100,'Processando no servidor…','busy');
       else setUploadProgress(pct,'Enviando arquivo…','busy');
      })
    : await request(job);
  }
  next.messages=preserveOptimistic(next.messages||[],destination);
  data=next;
  pending.delete(destination);drafts.delete(destination);
  if(key===destination){
   if($('#chat-text').value===submittedText&&submittedText===job.text){$('#chat-text').value='';grow();}
   if(attachment===submittedAttachment&&(attachment?.data===job.media?.data||attachment?.file===job.chunkedFile)){revokePreview(attachment);attachment=null;$('#chat-file').value='';}
   if(reply===submittedReply&&reply?.id===job.replyTo)reply=null;
   older=false;render();$('#chat-log').scrollTop=$('#chat-log').scrollHeight;
  }
  if(hasMedia)setUploadProgress(100,'Enviado com sucesso','done');
  status('');
  const sent=$('#chat-send');sent.classList.add('is-sent');setTimeout(()=>sent.classList.remove('is-sent'),1200);
 }catch(e){
  if(hasMedia)setUploadProgress(0,e.message,'error');
  status(e.message);
 }finally{sending=false;paintDraft();}
}

function normalizeMime(file){
 const raw=(file.type||'').split(';')[0].trim().toLowerCase();
 const ext=(file.name||'').split('.').pop().toLowerCase();
 if(raw==='video/quicktime')return 'video/mp4';
 if(raw==='image/jpg')return 'image/jpeg';
 if(raw==='audio/mp3')return 'audio/mpeg';
 if(raw==='audio/x-m4a'||raw==='audio/mp4a-latm')return 'audio/mp4';
 if(raw==='audio/x-wav')return 'audio/wav';
 if(raw==='audio/x-aac')return 'audio/aac';
 if(raw&&raw!=='application/octet-stream')return raw;
 const byExt={mp4:'video/mp4',mov:'video/mp4',webm:'video/webm',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',wav:'audio/wav',aac:'audio/aac',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',pdf:'application/pdf',txt:'text/plain',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
 return byExt[ext]||'';
}

async function fileData(file){
 const isVideo=/^video\//i.test(file.type)||/\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(file.name||'');
 const isAudio=!isVideo&&(/^audio\//i.test(file.type)||/\.(mp3|m4a|ogg|wav|aac)$/i.test(file.name||''));
 const isImage=!isVideo&&!isAudio&&(/^image\//i.test(file.type)||/\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(file.name||''));
 if(isVideo&&file.size>MAX_VIDEO_BYTES)throw Error('Escolha um vídeo de até 2 GB.');
 if(isVideo&&window.OpyUploader){
  return {name:file.name,kind:'video',file,size:file.size,chunked:true,previewUrl:URL.createObjectURL(file)};
 }
 if(isImage){
  if(file.size>MAX_IMAGE_BYTES)throw Error('Escolha uma imagem de até 30 MB.');
  if(file.size>2*1024*1024&&window.OpyUploader){
   return {name:file.name,kind:'image',file,size:file.size,chunked:true,previewUrl:URL.createObjectURL(file)};
  }
  file=await (window.OpyShared?.shrinkPhoto||(f=>f))(file,1.5*1024*1024);
 }
 if(isVideo&&file.size>40*1024*1024)throw Error('Escolha um vídeo de até 40 MB.');
 if(isAudio&&file.size>MAX_AUDIO_BYTES)throw Error('Escolha um áudio de até 8 MB.');
 if(!isVideo&&!isAudio&&!isImage&&file.size>MAX_FILE_BYTES)throw Error('Escolha um anexo de até 2 MB.');
 const mime=normalizeMime(file);
 const content=await new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onprogress=e=>{if(e.lengthComputable&&e.total>0)setUploadProgress(Math.round((e.loaded/e.total)*100),'Preparando arquivo…','prep');};
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(Error('Não foi possível ler o anexo.'));
  reader.readAsDataURL(file);
 });
 const normalized=mime?content.replace(/^data:[^;,]*(?:;[^;,]*)*;base64,/,'data:'+mime+';base64,'):content;
 const kind=isVideo?'video':isAudio?'audio':isImage?'image':'file';
 return {
  name:file.name||'anexo',
  kind,
  size:file.size,
  previewUrl:(isImage||isAudio||isVideo)?URL.createObjectURL(file):'',
  data:normalized
 };
}

function call(kind){
 const selected=data?.selected;if(!selected)return;
 if(selected.group){if(!window.OpyCalls?.startGroup){status('As chamadas não carregaram. Recarregue a página.');return;}window.OpyCalls.startGroup({groupKey:selected.key,name:selected.name,kind}).catch(e=>status(e.message));return;}
 if(!selected.canCall){status('Você poderá ligar quando a conversa com '+selected.name+' estiver aceita.');return;}
 if(!window.OpyCalls){status('As chamadas não carregaram. Recarregue a página.');return;}
 window.OpyCalls.start({key:selected.key,name:selected.name,kind}).catch(e=>status(e.message));
}

function groupAvatarPicker(parent, currentUrl='') {
 const wrap=node('div',undefined,'chat-group-avatar-picker');
 let chosen=null, removeFlag=false;
 const previewWrap=node('span',undefined,'chat-group-avatar-prev');
 const paintPrev=src=>{previewWrap.replaceChildren(src?Object.assign(node('img',undefined,'preview-avatar preview-avatar-image chat-group-avatar'),{src,alt:'Imagem do grupo'}):groupAvatarEl('Grupo',''));};
 paintPrev(currentUrl);
 const inp=node('input');inp.type='file';inp.accept='image/jpeg,image/png,image/webp,image/gif';inp.hidden=true;
 const pickBtn=node('button',currentUrl?'Trocar imagem do grupo':'Escolher imagem do grupo','preview-secondary');pickBtn.type='button';
 pickBtn.onclick=()=>inp.click();
 const rmBtn=node('button','Remover imagem','preview-secondary');rmBtn.type='button';rmBtn.hidden=!currentUrl;
 rmBtn.onclick=()=>{chosen=null;removeFlag=true;inp.value='';rmBtn.hidden=true;paintPrev('');};
 inp.onchange=async()=>{
  const f=inp.files?.[0];inp.value='';if(!f)return;
  try{
   const shrunk=await (window.OpyShared?.shrinkPhoto||(x=>x))(f,1.4*1024*1024);
   const dataUrl=await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=()=>rej(Error('Não foi possível ler a imagem.'));fr.readAsDataURL(shrunk);});
   if(!/^data:image\/(png|jpeg|jpg|webp|gif);/i.test(dataUrl))throw Error('Escolha uma imagem PNG, JPG, WebP ou GIF.');
   chosen={name:shrunk.name||'grupo.jpg',data:dataUrl.replace(/^data:image\/jpg;/,'data:image/jpeg;')};
   removeFlag=false;rmBtn.hidden=false;paintPrev(chosen.data);
  }catch(err){if($('#chat-dialog-error'))$('#chat-dialog-error').textContent=err.message;}
 };
 const ctrls=node('div',undefined,'chat-group-avatar-ctrls');
 ctrls.append(pickBtn,rmBtn);
 wrap.append(previewWrap,ctrls,inp);
 parent.append(wrap);
 return {getAvatar:()=>chosen,shouldRemove:()=>removeFlag};
}

function openEditGroupDialog(selected) {
 dialog('Editar grupo',form=>{
  const av=groupAvatarPicker(form,selected.avatar||'');
  const name=field(form,'Nome do grupo',selected.name);
  const description=field(form,'Descrição',selected.description,true);description.maxLength=500;
  button('Salvar grupo',async()=>{
   await action({
    action:'chat_group_update',
    key:selected.key,
    name:name.value,
    description:description.value,
    ...(av.getAvatar()?{avatar:av.getAvatar()}:{}),
    ...(av.shouldRemove()?{removeAvatar:true}:{})
   });
   $('#chat-dialog').close();
   status('Grupo atualizado.');
  },form).className='opy-primary';
 });
}

function openInviteGroupDialog(selected, invitable) {
 dialog('Adicionar participante ao grupo',form=>{
  const existingKeys=new Set((selected.members||[]).map(m=>m.key));
  const find=node('input');find.type='search';find.placeholder='Buscar por nome ou @usuário…';find.setAttribute('aria-label','Buscar pessoa por nome');
  form.append(find);
  const results=node('ul',undefined,'chat-people chat-found');
  form.append(results);
  const paint=items=>{
   results.replaceChildren();
   const list=(items||[]).filter(p=>!p.blocked&&!existingKeys.has(p.key));
   if(!list.length){results.append(node('li',find.value.trim().length>=2?'Ninguém disponível encontrado.':'Digite ao menos 2 letras para buscar qualquer pessoa na rede.','chat-list-empty'));return;}
   for(const p of list){
    const li=node('li');
    const b=button('',async()=>{
     b.disabled=true;
     try{
      await action({action:'chat_group_invite',key:selected.key,memberKey:p.key});
      $('#chat-dialog').close();
      status(p.name+' adicionado(a) ao grupo.');
     }catch(err){status(err.message);b.disabled=false;}
    },li);
    b.className='chat-person-btn';
    const meta=node('span',undefined,'chat-person-meta');
    const nm=node('strong',p.name);appendVerified(nm,p.verified);
    meta.append(nm,node('small',p.username?'@'+p.username:''));
    b.append(avatarEl(p.name,p.avatar),meta);
    results.append(li);
   }
  };
  paint(invitable);
  let wait=0,ask=0;
  find.oninput=()=>{
   clearTimeout(wait);
   const term=find.value.trim();
   if(term.length<2){paint(invitable);return;}
   wait=setTimeout(async()=>{
    const mine=++ask;
    try{
     const page=await request(null,{find:term,findOnly:1});
     if(mine===ask)paint(page.found||[]);
    }catch{}
   },220);
  };
  setTimeout(()=>find.focus(),50);
 });
}

function openMembersDialog(selected) {
 dialog('Participantes do grupo',boxEl=>{
  if(selected.description)boxEl.append(node('p',selected.description,'chat-hint'));
  for(const member of selected.members){
   const row=node('div',undefined,'chat-member-row');
   const nm=node('span',member.name+(member.admin?' · administração':''),'chat-member-name');appendVerified(nm,member.verified);
   row.append(avatarEl(member.name,member.avatar),nm);
   if(member.key!=='id:'+data.me.id){
    button('Mensagem',async()=>{$('#chat-dialog').close();box='main';await choose(member.key);},row);
    if(selected.admin){
     button('Remover',()=>action({action:'chat_group_remove',key:selected.key,memberKey:member.key}).then(()=>$('#chat-dialog').close()),row);
     if(!member.admin)button('Tornar admin',()=>action({action:'chat_group_admin',key:selected.key,memberKey:member.key}).then(()=>$('#chat-dialog').close()),row);
    }
   }
   boxEl.append(row);
  }
 });
}

function buildOptionsMenu(){
 const menu=$('#chat-options-menu');if(!menu)return;
 const selected=data?.selected, p=data?.conversations?.find(c=>c.key===key)||{};
 if(!selected){setOptionsMenu(false);return;}
 menu.replaceChildren();
 const addItem=(label,fn,danger=false)=>{
  const b=node('button',label,'chat-inline-menu-item'+(danger?' is-danger':''));b.type='button';b.setAttribute('role','menuitem');
  b.onclick=async()=>{
   setOptionsMenu(false);
   try{await fn();}catch(e){status(e.message);}
  };
  menu.append(b);
 };
 addItem('Buscar nesta conversa',()=>{$('#chat-search-form').hidden=false;$('#chat-search').focus();});
 addItem(showContext?'Ocultar informações':'Informações da conversa',()=>{showContext=!showContext;paintContext();});
 for(const [pref,label,undo] of [['pinned','Fixar conversa','Desafixar conversa'],['muted','Silenciar avisos','Reativar avisos'],['archived','Arquivar conversa','Desarquivar conversa'],['unread','Marcar como não lida','Marcar como lida']]){
  if(pref==='archived'&&!selected.group&&!p.archived)continue;
  addItem(p[pref]?undo:label,async()=>{await action({action:'chat_preferences',key,[pref]:!p[pref]});if(pref==='unread'&&!p[pref])await choose('');});
 }
 if(!selected.group){
  const ownBlock=selected.blockedByMe;
  addItem(ownBlock?'Desbloquear pessoa':'Bloquear pessoa',()=>action({action:'chat_block',key,blocked:!ownBlock}),!ownBlock);
  if(!p.archived)addItem('Sair da conversa',async()=>{if(!confirm('Sair desta conversa? Ela vai para as arquivadas; para voltar, marque "Mostrar arquivadas" na lista.'))return;await action({action:'chat_preferences',key,archived:true});await choose('');},true);
 }else{
  if(selected.admin){
   addItem('Editar grupo (nome e imagem)',()=>openEditGroupDialog(selected));
   const invitable=data.contacts.filter(c=>!selected.members.some(m=>m.key===c.key));
   addItem('Adicionar participante',()=>openInviteGroupDialog(selected,invitable));
  }
  addItem('Participantes ('+selected.members.length+')',()=>openMembersDialog(selected));
  addItem('Sair do grupo',async()=>{if(!confirm('Sair do grupo "'+selected.name+'"? Você deixa de receber as mensagens.'))return;await action({action:'chat_group_leave',key});await choose('');},true);
 }
}

$('#chat-back').onclick=()=>choose('');
window.addEventListener('popstate',()=>{const next=new URLSearchParams(location.search).get('p')||'';pushed=!!history.state?.chat;if($('#chat-dialog').open)$('#chat-dialog').close();closeInlineMenus();if(next!==key)choose(next,true);});
$('#chat-send').addEventListener('mousedown',e=>e.preventDefault());
$('#chat-text').addEventListener('input',ready);
$('#chat-rec-cancel').onclick=()=>{recordingDiscard=recordingGeneration;stopRecording();status('Gravação descartada.');};
if($('#chat-rec-stop'))$('#chat-rec-stop').onclick=()=>stopRecording();
$('#chat-info-toggle').onclick=()=>{showContext=!showContext;paintContext();};
$('#chat-call-audio').onclick=()=>call('audio');
$('#chat-call-video').onclick=()=>call('video');
$('#chat-text').addEventListener('input',()=>{
 grow();
 checkMentionTrigger();
 const now=Date.now();
 if(key&&data?.selected?.key===key&&!data.selected.blocked&&$('#chat-text').value.trim()&&now-lastTypingSent>2500){
  lastTypingSent=now;
  requestDelta({action:'chat_typing',key,typing:true},8000).catch(()=>{});
 }
});
$('#chat-text').addEventListener('click',checkMentionTrigger);
$('#chat-text').addEventListener('keydown',e=>{
 if(mentionCandidates.length){
  if(e.key==='ArrowDown'){e.preventDefault();mentionActive=(mentionActive+1)%mentionCandidates.length;paintMentionPop();return;}
  if(e.key==='ArrowUp'){e.preventDefault();mentionActive=(mentionActive-1+mentionCandidates.length)%mentionCandidates.length;paintMentionPop();return;}
  if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();e.stopPropagation();applyMention(mentionCandidates[mentionActive]);return;}
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hideMentionPop();return;}
 }
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){e.preventDefault();send();}
});

$('#chat-form').onsubmit=e=>{e.preventDefault();send();};
$('#chat-find').oninput=render;$('#chat-archives').onchange=render;
$('#chat-search-form').onsubmit=async e=>{e.preventDefault();query=$('#chat-search').value;older=false;await refresh(true);};

async function attachPickedFile(file) {
 if(!file)return;
 const current=key,version=++fileGeneration;
 try{
  setUploadProgress(5,'Preparando arquivo…','prep');
  const result=await fileData(file);
  if(current!==key||version!==fileGeneration){revokePreview(result);return;}
  revokePreview(attachment);
  attachment=result;
  setUploadProgress(null);
  status('Anexo pronto. Confira a prévia e toque em Enviar.');
  paintDraft();
 }catch(error){
  setUploadProgress(0,error.message,'error');
  if(current===key)status(error.message);
 }
}

// Câmera integrada diretamente a partir da barra principal do Chat (foto, vídeo com 1 toque, troca de câmera e fallback nativo).
let chatCamRec=null, chatCamTick=0, chatCamStart=0;
function closeChatCamera() {
 clearInterval(chatCamTick);chatCamTick=0;
 if(chatCamRec&&chatCamRec.state==='recording'){try{chatCamRec.onstop=null;chatCamRec.stop();}catch{}}
 chatCamRec=null;
 if($('#chat-cam-rec')){$('#chat-cam-rec').textContent='Gravar vídeo';$('#chat-cam-rec').classList.remove('is-recording');}
 if($('#chat-cam-timer'))$('#chat-cam-timer').hidden=true;
 window.OpyShared?.stopCamera?.();
 const dlg=$('#chat-camera-dialog');
 if(dlg?.open)dlg.close();
}
async function openChatCamera() {
 closeInlineMenus();
 const dlg=$('#chat-camera-dialog'), prev=$('#chat-cam-preview'), st=$('#chat-cam-status');
 if(!dlg||!prev||!window.OpyShared?.startCamera){
  const input=$('#chat-file');input.accept=accepts.camera;input.setAttribute('capture','environment');input.click();
  return;
 }
 st.textContent='Abrindo câmera…';
 if(!dlg.open)dlg.showModal();
 try{
  await window.OpyShared.startCamera(prev,true);
  prev.classList.toggle('is-mirror',window.OpyShared.cameraFacing==='user');
  st.textContent='Tire uma foto ou grave um vídeo para enviar nesta conversa.';
 }catch(err){
  st.textContent=(err?.message||'Não foi possível abrir a câmera.')+' Você pode usar "Câmera nativa" abaixo.';
 }
}
$('#chat-cam-close')?.addEventListener('click',closeChatCamera);
$('#chat-camera-dialog')?.addEventListener('cancel',e=>{e.preventDefault();closeChatCamera();});
$('#chat-cam-flip')?.addEventListener('click',async()=>{
 if(chatCamRec&&chatCamRec.state==='recording')return;
 if(!window.OpyShared?.startCamera)return;
 window.OpyShared.cameraFacing=window.OpyShared.cameraFacing==='environment'?'user':'environment';
 try{
  await window.OpyShared.startCamera($('#chat-cam-preview'),true);
  $('#chat-cam-preview')?.classList.toggle('is-mirror',window.OpyShared.cameraFacing==='user');
 }catch(err){if($('#chat-cam-status'))$('#chat-cam-status').textContent=err.message;}
});
$('#chat-cam-snap')?.addEventListener('click',async()=>{
 if(!window.OpyShared?.snapPhoto||!window.OpyShared?.cameraStream){$('#chat-cam-native')?.click();return;}
 try{
  const photo=await window.OpyShared.snapPhoto($('#chat-cam-preview'));
  closeChatCamera();
  await attachPickedFile(photo);
 }catch(err){if($('#chat-cam-status'))$('#chat-cam-status').textContent=err.message;}
});
$('#chat-cam-rec')?.addEventListener('click',()=>{
 const btn=$('#chat-cam-rec'), tEl=$('#chat-cam-timer'), st=$('#chat-cam-status');
 if(chatCamRec&&chatCamRec.state==='recording'){chatCamRec.stop();return;}
 if(!window.OpyShared?.cameraStream||!window.OpyShared?.createVideoRecorder){$('#chat-cam-native')?.click();return;}
 let recObj;
 try{recObj=window.OpyShared.createVideoRecorder(window.OpyShared.cameraStream,{videoBitsPerSecond:3_500_000,audioBitsPerSecond:128_000});}
 catch(err){if(st)st.textContent=err.message;return;}
 const parts=[];chatCamRec=recObj.recorder;const mime=recObj.mime||'video/webm';
 chatCamRec.ondataavailable=e=>{if(e.data?.size)parts.push(e.data);};
 chatCamRec.onstop=async()=>{
  clearInterval(chatCamTick);chatCamTick=0;
  const isMp4=(chatCamRec?.mimeType||mime).toLowerCase().startsWith('video/mp4');
  const type=isMp4?'video/mp4':'video/webm';
  chatCamRec=null;
  closeChatCamera();
  const f=new File(parts,`chat-video-${Date.now()}.${isMp4?'mp4':'webm'}`,{type});
  if(f.size>64)await attachPickedFile(f);
 };
 chatCamRec.start(500);
 chatCamStart=Date.now();
 if(btn){btn.textContent='Parar vídeo';btn.classList.add('is-recording');}
 if(tEl){tEl.hidden=false;tEl.textContent='● 00:00';}
 chatCamTick=setInterval(()=>{
  const s=Math.floor((Date.now()-chatCamStart)/1000);
  if(tEl)tEl.textContent='● '+String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
  if(s>=240&&chatCamRec?.state==='recording')chatCamRec.stop();
 },250);
});
$('#chat-cam-native')?.addEventListener('click',()=>{
 closeChatCamera();
 const input=$('#chat-file');input.accept=accepts.camera;input.setAttribute('capture','environment');input.click();
});

if($('#chat-plus'))$('#chat-plus').onclick=e=>{e.stopPropagation();setAttachMenu(!attachMenuOpen);};
$('#chat-btn-camera')?.addEventListener('click',()=>openChatCamera());
for(const b of document.querySelectorAll('#chat-main-toolbar [data-pick], #chat-attach-menu [data-pick]'))b.onclick=()=>{
 const pick=b.dataset.pick;
 const input=$('#chat-file');input.accept=accepts[pick]||accepts.gallery;
 if(pick==='camera')input.setAttribute('capture','environment');else input.removeAttribute('capture');
 setAttachMenu(false);input.click();
};
$('#chat-emoji')?.addEventListener('click',e=>{e.stopPropagation();setStickerTray(!stickerTrayOpen);});
$('#chat-options').onclick=e=>{
 e.stopPropagation();
 if(!optionsMenuOpen){buildOptionsMenu();setOptionsMenu(true);}else setOptionsMenu(false);
};
document.addEventListener('click',e=>{
 const t=e.target;
 if(optionsMenuOpen&&!$('#chat-options-menu')?.contains(t)&&!$('#chat-options')?.contains(t))setOptionsMenu(false);
 if(attachMenuOpen&&!$('#chat-attach-menu')?.contains(t)&&!$('#chat-plus')?.contains(t))setAttachMenu(false);
 if(stickerTrayOpen&&!$('#chat-stickers-tray')?.contains(t)&&!$('#chat-emoji')?.contains(t))setStickerTray(false);
 if(mentionCandidates.length&&!$('#chat-mention-pop')?.contains(t)&&t!==$('#chat-text'))hideMentionPop();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeInlineMenus();});

$('#chat-file').onchange=async e=>{
 const file=e.target.files[0];
 e.target.value='';
 await attachPickedFile(file);
};

$('#chat-older').onclick=async()=>{if(loading||!data.messages.length)return;loading=true;const current=key,version=++generation;try{const page=await request(null,{before:data.messages[0].id,q:query});if(current!==key||version!==generation)return;data.messages=[...page.messages,...data.messages];data.hasMore=page.hasMore;older=true;render();}catch(e){status(e.message);}finally{if(version===generation)loading=false;}};
$('#chat-log').addEventListener('scroll',()=>{markRead().catch(()=>{});},{passive:true});
for(const b of document.querySelectorAll('[data-box]'))b.onclick=()=>{box=b.dataset.box;render();};
if($('#chat-main-btn'))$('#chat-main-btn').onclick=()=>{box='main';render();};
$('#chat-new').onclick=()=>dialog('Nova mensagem',panel=>{
 const wrap=node('label','Para');const input=node('input');input.type='search';input.maxLength=60;input.placeholder='Nome ou @usuário';wrap.append(input);panel.append(wrap);
 const results=node('ul',undefined,'chat-people chat-found');panel.append(results);
 const hint=node('p','Digite pelo menos 2 letras do nome ou @usuário.','chat-hint');panel.append(hint);
 let wait=0,ask=0;
 input.oninput=()=>{clearTimeout(wait);const term=input.value.trim();results.replaceChildren();hint.hidden=term.length>=2;if(term.length<2)return;
  wait=setTimeout(async()=>{const mine=++ask;try{const page=await request(null,{find:term});if(mine!==ask)return;
   if(!page.found.length){results.append(node('li','Ninguém encontrado com esse nome.','chat-list-empty'));return;}
   for(const p of page.found){const li=node('li');const b=button('',async()=>{$('#chat-dialog').close();box='main';await choose(p.key);},li);b.className='chat-person-btn';
    const av=avatarEl(p.name,p.avatar);
    const meta=node('span',undefined,'chat-person-meta');
    const nm=node('strong',p.name);appendVerified(nm,p.verified);
    meta.append(nm,node('small',(p.username?'@'+p.username+' · ':'')+(p.blocked?'Bloqueado':relationLabel[p.relation]||'')));
    b.append(av,meta);results.append(li);}
  }catch(e){if(mine===ask)hint.hidden=false,hint.textContent=e.message;}},300);};
 setTimeout(()=>input.focus(),50);
});
$('#chat-new-group').onclick=()=>dialog('Novo grupo e reunião',boxEl=>{
 const contacts=(data.contacts||[]).filter(p=>!p.blocked);
 const av=groupAvatarPicker(boxEl,'');
 const name=field(boxEl,'Nome do grupo ou reunião');
 const description=field(boxEl,'Descrição (opcional)','',true);description.maxLength=500;
 boxEl.append(node('p','Pesquise por nome ou @usuário, marque as pessoas e formalize o grupo para iniciar a reunião. Até 11 convidados.','chat-hint'));
 const find=node('input');find.type='search';find.placeholder='Pesquisar pessoa por nome ou @usuário…';find.setAttribute('aria-label','Pesquisar pessoa');boxEl.append(find);
 const pickedBar=node('div',undefined,'chat-pick-chips');
 pickedBar.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:6px 0';
 boxEl.append(pickedBar);
 const list=node('div',undefined,'chat-pick');
 boxEl.append(list);

 const selectedMap=new Map();
 let currentItems=contacts;
 const paintPicked=()=>{
  pickedBar.replaceChildren();
  for(const [k,p] of selectedMap.entries()){
   const chip=button(`${p.name} ✕`,()=>{selectedMap.delete(k);paintPicked();paintList(currentItems);},pickedBar);
   chip.className='preview-secondary';
   chip.style.cssText='min-height:26px;padding:2px 10px;border-radius:999px;font-size:12px';
  }
 };
 const paintList=items=>{
  currentItems=items||[];
  list.replaceChildren();
  const q=find.value.trim().toLocaleLowerCase('pt-BR').replace(/^@/,'');
  const shown=currentItems.filter(p=>!p.blocked&&(!q||(p.name+' '+(p.username||'')).toLocaleLowerCase('pt-BR').includes(q)));
  if(!shown.length){
   list.append(node('p',q.length>=2?'Nenhuma pessoa encontrada com esse nome.':'Digite ao menos 2 letras para buscar pessoas na rede.','chat-hint'));
   return;
  }
  for(const p of shown){
   const label=node('label'),check=node('input');
   check.type='checkbox';check.value=p.key;check.checked=selectedMap.has(p.key);
   check.onchange=()=>{
    if(check.checked){
     if(selectedMap.size>=11){check.checked=false;status('Máximo de 11 pessoas por grupo.');return;}
     selectedMap.set(p.key,p);
    }else selectedMap.delete(p.key);
    paintPicked();
   };
   label.append(check,avatarEl(p.name,p.avatar),node('span',p.name+(p.username?' · @'+p.username:'')));
   list.append(label);
  }
 };
 paintList(contacts);
 let wait=0,ask=0;
 find.oninput=()=>{
  clearTimeout(wait);
  const term=find.value.trim();
  paintList(contacts);
  if(term.length<2)return;
  wait=setTimeout(async()=>{
   const mine=++ask;
   try{
    const page=await request(null,{find:term,findOnly:1});
    if(mine===ask)paintList(page.found||[]);
   }catch{}
  },220);
 };

 const actRow=node('div',undefined,'chat-context-actions');
 actRow.style.marginTop='10px';
 const createGroup=async startMeeting=>{
  if(!selectedMap.size)return status('Marque pelo menos 1 pessoa para formar o grupo.');
  const prevKeys=new Set((data.conversations||[]).map(c=>c.key));
  await action({
   action:'chat_group_create',
   name:name.value,
   description:description.value,
   members:[...selectedMap.keys()],
   ...(av.getAvatar()?{avatar:av.getAvatar()}:{})
  });
  $('#chat-dialog').close();
  box='groups';
  const created=(data.conversations||[]).find(c=>c.group&&!prevKeys.has(c.key));
  if(created)await choose(created.key);
  else render();
  status('Grupo formalizado com '+selectedMap.size+' participante(s).');
  if(startMeeting&&created&&window.OpyCalls?.startGroup){
   window.OpyCalls.startGroup({groupKey:created.key,name:created.name,kind:'video'});
  }
 };
 button('Criar grupo',()=>createGroup(false),actRow).className='preview-secondary';
 button('Criar e iniciar reunião',()=>createGroup(true),actRow).className='opy-primary';
 boxEl.append(actRow);
 setTimeout(()=>find.focus(),50);
});

async function toggleVoiceRecording(){
 if(recorder?.state==='recording'){stopRecording();return;}
 closeInlineMenus();
 try {
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Este navegador não grava áudio.');
  const recordingKey=key,version=++recordingGeneration;const acquired=await navigator.mediaDevices.getUserMedia({audio:true});if(key!==recordingKey||document.hidden||version!==recordingGeneration){acquired.getTracks().forEach(t=>t.stop());return;}stream=acquired;
  const mime=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t));if(!mime)throw Error('Formato de áudio indisponível neste navegador.');
  recorder=new MediaRecorder(stream,{mimeType:mime});const parts=[];let size=0;
  recorder.ondataavailable=e=>{parts.push(e.data);size+=e.data.size;if(size>7500000)stopRecording();};
  recorder.onstop=async()=>{
   stream?.getTracks().forEach(t=>t.stop());stream=null;clearTimeout(timer);setRecording(false);
   if(recordingDiscard===version)return;
   try{
    const baseMime=mime.split(';')[0];
    const ext=baseMime==='audio/mp4'?'m4a':baseMime.split('/')[1]||'webm';
    const file=new File(parts,'audio.'+ext,{type:baseMime});
    if(key===recordingKey){
     const result=await fileData(file);
     if(key!==recordingKey){revokePreview(result);return;}
     revokePreview(attachment);
     attachment=result;paintDraft();
     status('Áudio pronto. Ouça a prévia ou toque em Enviar.');
    }
   }catch(e){status(e.message);}
  };
  recorder.start(250);timer=setTimeout(stopRecording,120000);setRecording(true);status('Gravando áudio… Toque em "Usar áudio" para anexar.');
 }catch(e){stopRecording();status(e.name==='NotAllowedError'?'Permita o microfone no navegador para gravar mensagens de voz.':e.message);}
}
$('#chat-voice')?.addEventListener('click',toggleVoiceRecording);
$('#chat-btn-audio')?.addEventListener('click',toggleVoiceRecording);

window.addEventListener('pagehide',stopRecording);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopRecording();else refresh();});
window.addEventListener('offline',()=>status('Sem conexão. Escreva e tente enviar quando a internet voltar.'));
window.addEventListener('online',refresh);
window.addEventListener('opy:call-ended',()=>refresh());
// Integração WebSockets / Pusher para Chat: assina a conversa aberta e substitui o polling contínuo.
let activeRtConvId='';
function syncChatRtSubscription(){
 if(!window.OpyRealtime||!data?.me?.id)return;
 const nextConvId=key?window.OpyRealtime.conversationIdFromKey(data.me.id,key):'';
 if(nextConvId===activeRtConvId)return;
 if(activeRtConvId)window.OpyRealtime.unsubscribeChat(activeRtConvId);
 activeRtConvId=nextConvId;
 if(activeRtConvId)window.OpyRealtime.subscribeChat(activeRtConvId);
}
if(window.OpyRealtime){
 let rtChatTimer=0;
 const scheduleChatRt=()=>{if(rtChatTimer)return;rtChatTimer=setTimeout(()=>{rtChatTimer=0;if(!$('#chat-dialog').open&&!optionsMenuOpen&&!attachMenuOpen&&!stickerTrayOpen)refresh();},180);};
 window.OpyRealtime.on('message.created',env=>{
  const p=env?.payload||env||{};
  const msg=p.message;
  if(!data||!msg||!data.me?.id){scheduleChatRt();return;}
  const myKey='id:'+data.me.id;
  const own=msg.fromKey===myKey;
  if(!own)window.OpySounds?.play(msg.audioUrl||msg.audioId?'chat_audio_receive':'chat_receive');
  const targetKey=p.group?p.key:(own?p.key:msg.fromKey);
  if(!targetKey){scheduleChatRt();return;}
  const patched={...msg,own,...(own?{}:{reaction:''})};
  const knownConv=(data.conversations||[]).some(c=>c.key===targetKey);
  if(targetKey===key){
   reconcileMessage(patched,targetKey);
   render();
   const log=$('#chat-log');
   if(log&&log.scrollHeight-log.scrollTop-log.clientHeight<120)log.scrollTop=log.scrollHeight;
   if(!own)markRead().catch(()=>{});
  }else if(knownConv){
   if(!seenRtMsgIds.has(msg.id)){
    reconcileMessage(patched,targetKey);
    render();
   }
  }else{
   scheduleChatRt();
  }
 });
 window.OpyRealtime.on('message.updated',env=>{
  const p=env?.payload||env||{};
  const msg=p.message;
  if(!data||!msg||!Array.isArray(data.messages))return;
  const idx=data.messages.findIndex(m=>m.id===msg.id);
  if(idx<0)return;
  const cur=data.messages[idx];
  const own=cur.own;
  data.messages[idx]={...cur,text:msg.text,editedAt:msg.editedAt,mentions:msg.mentions||cur.mentions,reactions:msg.reactions||{},...(own?{reaction:msg.reaction||''}:{})};
  render();
 });
 window.OpyRealtime.on('message.deleted',env=>{
  const p=env?.payload||env||{};
  const mid=p.message_id||p.messageId;
  if(!data||!mid||!Array.isArray(data.messages))return;
  const cur=data.messages.find(m=>m.id===mid);
  if(!cur)return;
  cur.deleted=true;cur.text='';cur.media=null;cur.sticker=null;cur.reactions={};
  render();
 });
 window.OpyRealtime.on('message.read',env=>{
  const p=env?.payload||env||{};
  if(!data||!data.me?.id||p.reader_id===data.me.id)return;
  if(activeRtConvId&&p.conversation_id&&p.conversation_id!==activeRtConvId)return;
  if(!Array.isArray(data.messages)||!data.messages.length)return;
  const readIdx=p.message_id?data.messages.findIndex(m=>m.id===p.message_id):data.messages.length-1;
  const limit=readIdx>=0?readIdx:data.messages.length-1;
  let changed=false;
  for(let i=0;i<=limit;i++){
   if(data.messages[i].own&&!data.messages[i].read){data.messages[i].read=true;changed=true;}
  }
  if(changed)render();
 });
 window.OpyRealtime.on('conversation.updated',env=>{
  const p=env?.payload||env||{};
  if(!data)return;
  if(p.reason){scheduleChatRt();return;}
  if(!p.key){scheduleChatRt();return;}
  if(p.last_message_id&&seenRtMsgIds.has(p.last_message_id))return;
  if(p.key===key){
   if(p.last_message_id&&Array.isArray(data.messages)&&data.messages.some(m=>m.id===p.last_message_id))return;
   scheduleChatRt();
   return;
  }
  const conv=(data.conversations||[]).find(c=>c.key===p.key);
  if(conv){
   if(p.last_message_id)seenRtMsgIds.add(p.last_message_id);
   upsertConversationPreview(p.key,p.last_text||'',p.at||Date.now(),{incrementUnread:true});
   render();
  }else{
   scheduleChatRt();
  }
 });
 const handleTyping=(env,active)=>{
  const p=env?.payload||env||{};
  if(!data?.selected||!p.user_id||p.user_id===data.me?.id)return;
  if(activeRtConvId&&p.conversation_id&&p.conversation_id!==activeRtConvId)return;
  const name=String(p.user_name||'Alguém');
  data.selected.typing=Array.isArray(data.selected.typing)?data.selected.typing.filter(n=>n!==name):[];
  clearTimeout(typingTimers.get(p.user_id));
  typingTimers.delete(p.user_id);
  if(active){
   data.selected.typing.push(name);
   typingTimers.set(p.user_id,setTimeout(()=>{
    typingTimers.delete(p.user_id);
    if(data?.selected?.typing){data.selected.typing=data.selected.typing.filter(n=>n!==name);updateChatSubtitle();}
   },6500));
  }
  updateChatSubtitle();
 };
 window.OpyRealtime.on('typing.started',env=>handleTyping(env,true));
 window.OpyRealtime.on('typing.stopped',env=>handleTyping(env,false));
 ['conversation.created','channel.access.revoked'].forEach(ev=>{
  window.OpyRealtime.on(ev,()=>scheduleChatRt());
 });
 window.addEventListener('opy:rt-resync',()=>scheduleChatRt());
 window.addEventListener('opy:rt-state',e=>{if(e?.detail?.connected){activeRtConvId='';syncChatRtSubscription();}});
 window.addEventListener('pagehide',()=>{if(activeRtConvId){window.OpyRealtime.unsubscribeChat(activeRtConvId);activeRtConvId='';}});
}
const opyEvery=(fn,ms)=>{let act=Date.now(),n=0;['pointerdown','keydown','touchstart'].forEach(ev=>addEventListener(ev,()=>{act=Date.now();},{passive:true}));return setInterval(()=>{if(document.hidden||window.OpyRealtime?.isConnected()){syncChatRtSubscription();return;}const idle=Date.now()-act,every=(idle<60000?1:idle<300000?2:4)*(document.documentElement.dataset.saver==='on'?2:1);if(++n%every===0||every===1)fn();},ms);};
opyEvery(()=>{if(!$('#chat-dialog').open&&!optionsMenuOpen&&!attachMenuOpen&&!stickerTrayOpen)refresh();},4000);
try{const d=JSON.parse(sessionStorage.getItem('opy_chat_draft')||'null');sessionStorage.removeItem('opy_chat_draft');if(d&&d.key===key&&typeof d.text==='string'){$('#chat-text').value=d.text.slice(0,1000);grow();}}catch{}
Promise.resolve(refresh()).then(()=>syncChatRtSubscription());
// Garante sincronização de canal quando a pessoa troca de conversa sem esperar o intervalo.
window.addEventListener('popstate',()=>setTimeout(syncChatRtSubscription,100));
$('#chat-list')?.addEventListener('click',()=>setTimeout(syncChatRtSubscription,150));
})();
