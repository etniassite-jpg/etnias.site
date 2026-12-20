(() => {
'use strict';
const $ = (s, root=document) => root.querySelector(s);
const all = (s, root=document) => [...root.querySelectorAll(s)];
const make = (tag, text, cls) => {const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const COCAR_BADGE_SRC='/assets/opy/icons/cocar-verificado.png?v=20261216v1';
function verifiedBadge(label='Perfil verificado'){const s=make('span',undefined,'opy-verified');s.setAttribute('role','img');s.setAttribute('aria-label',label);s.title=label;const img=document.createElement('img');img.src=COCAR_BADGE_SRC;img.alt='';img.width=20;img.height=20;img.decoding='async';s.append(img);return s;}
window.OpyVerifiedBadge=verifiedBadge;
const button=(label, fn, root)=>{const b=make('button',label,'preview-secondary');b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){showError(e.message);}finally{b.disabled=false;}});root.append(b);return b;};
// Emojis do Etnias antigo (1.570 em 8 categorias), carregados uma vez de /assets/emojis.json (gerado por scripts/opy-emojis.mjs).
// shortcut: a busca usa as palavras-chave da base, em inglês; traduzir as palavras-chave quando houver pedido da comunidade.
let emojiData=null,emojiRecent=[];try{emojiRecent=JSON.parse(localStorage.getItem('opy-emoji-recentes')||'[]');}catch{emojiRecent=[];}
async function loadEmojis(){if(emojiData)return emojiData;const response=await fetch('/assets/emojis.json',{credentials:'same-origin'});if(!response.ok)throw Error('Não foi possível carregar os emojis.');emojiData=await response.json();return emojiData;}
function insertEmoji(target,symbol){const start=target.selectionStart??target.value.length;target.setRangeText(symbol,start,target.selectionEnd??start,'end');target.dispatchEvent(new Event('input',{bubbles:true}));target.focus();emojiRecent=[symbol,...emojiRecent.filter(s=>s!==symbol)].slice(0,24);try{localStorage.setItem('opy-emoji-recentes',JSON.stringify(emojiRecent));}catch{}}
const reactions0=[['like','👍','Maracá'],['heart','❤️','Amei'],['laugh','😂','Haha'],['wow','😮','Surpresa'],['sad','😢','Triste']];
const EMOJI_TABS=[['etnias','Etnias'],['pessoas','Pessoas'],['natureza','Natureza'],['comida','Comida'],['atividades','Atividades'],['viagens','Viagens'],['objetos','Objetos'],['simbolos','Símbolos'],['bandeiras','Bandeiras']];
const normEmojiText=v=>String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const normEmojiCat=c=>normEmojiText(c)||'etnias';
let reactions=reactions0.slice(), trayReactions=reactions0.map(r=>r.slice()), reactionUrls={like:'/assets/opy/icons/maraca-like-color.png'}, reactionCats={like:'Etnias'};
// Os ícones de reação vêm do servidor (painel admin: até 42 ativos, na ordem escolhida). Sem a lista, vale o conjunto original.
function syncReactionSet(){
 const set=state?.reactionSet;if(!Array.isArray(set))return;const all=Array.isArray(state.reactionAll)?state.reactionAll:set;
 const sig=JSON.stringify([set,all]);if(syncReactionSet.sig===sig)return;syncReactionSet.sig=sig;
 const row=r=>{reactionUrls[r.id]=r.mediaId?'/api/media?id='+r.mediaId:(r.assetUrl||(r.id==='like'?'/assets/opy/icons/maraca-like-color.png':''));reactionCats[r.id]=r.category||'Etnias';const b=reactions0.find(x=>x[0]===r.id);return [r.id,b?b[1]:'⭐',r.label];};
 reactions=all.map(row);trayReactions=set.map(row);
}
function defaultMaracaId(){
 const byMaraca=trayReactions.find(([,,label])=>normEmojiText(label)==='maraca');
 if(byMaraca)return byMaraca[0];
 const byLike=trayReactions.find(([id])=>id==='like');
 if(byLike)return byLike[0];
 return trayReactions[0]?.[0]||'like';
}
window.OpyDefaultReaction=defaultMaracaId;
let state, filter='all', view='news', videoAttachment=null, fileAttachment=null, busy=false;
// Feed, perfil, comunidade e busca vêm paginados do servidor; o cliente guarda só o que está na tela.
const feed={key:'',posts:[],hasMore:false,loading:false};
const profileData={key:'',person:null,posts:[],hasMore:false,loading:false};
const communityPosts={id:'',posts:[],hasMore:false,loading:false};
const communityAttach={communityId:'',photo:null,video:null,file:null};
const searchData={q:null,people:[],posts:[],loading:false};
const notifData={loaded:false,items:[],loading:true};
let lastNotifCount=null, maracaRingTimer=0;
function ringMaraca(el){
 if(!el)return;
 window.OpySounds?.play('maraca_new');
 el.classList.remove('is-ringing');
 void el.offsetWidth;
 el.classList.add('is-ringing');
 clearTimeout(maracaRingTimer);
 maracaRingTimer=setTimeout(()=>el.classList.remove('is-ringing'),1800);
}
const exploreData={loaded:false,posts:[]};
let suggestionsClosed=(()=>{try{return sessionStorage.getItem('opy_suggest_closed')==='1';}catch{return false;}})();
function findPost(id){return feed.posts.find(p=>p.id===id)||profileData.posts.find(p=>p.id===id)||communityPosts.posts.find(p=>p.id===id)||(searchData.posts||[]).find(p=>p.id===id)||(feed.pinned?.id===id?feed.pinned:null)||(state?.posts||[]).find(p=>p.id===id);}
function upsertPost(list,post){if(!Array.isArray(list))return;const i=list.findIndex(p=>p.id===post.id);if(i>=0)list[i]=post;}
function dropPost(id){for(const l of [feed.posts,profileData.posts,communityPosts.posts,searchData.posts||[],state?.posts||[]]){const i=l.findIndex(p=>p.id===id);if(i>=0)l.splice(i,1);}}
const byNewest=(a,b)=>b.createdAt-a.createdAt||(a.id<b.id?1:-1);
function mergePage(list,page){const seen=new Set(page.map(p=>p.id));return [...page,...list.filter(p=>!seen.has(p.id))].sort(byNewest);}
// Últimas leituras da API (em memória) para o pedido condicional; declarado antes de qualquer chamada.
const lastRead=new Map(), notModified=new WeakSet();
const apiGet=params=>api(null,'?'+new URLSearchParams(params));
const profilePrefetch=(()=>{if(document.body.dataset.previewRoute!=='profile')return null;const key=new URLSearchParams(location.search).get('u');if(!key)return null;const req=apiGet({view:'profile',key});req.catch(()=>{});return {key,req};})();
const expandedComments=new Set(), expandedReplies=new Set(), openCommentForms=new Set(), replyTargets=new Map();
let profileTab=location.hash==='#agenda'?'agenda':location.hash==='#profissional'?'profissional':'posts', dockChatKey='';
const seenStories=new Set((()=>{try{return JSON.parse(localStorage.getItem('opy_seen_stories')||'[]');}catch{return[];}})());
const markStorySeen=id=>{seenStories.add(id);try{localStorage.setItem('opy_seen_stories',JSON.stringify([...seenStories].slice(-200)));}catch{}};
const fullDate=value=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
// Tempo relativo até 7 dias, como nas redes que as pessoas já usam; depois, a data completa.
const date=value=>{const d=(Date.now()-new Date(value).getTime())/1000;if(d<45)return 'agora';if(d<3600)return `há ${Math.max(1,Math.round(d/60))} min`;if(d<86400)return `há ${Math.round(d/3600)} h`;if(d<172800)return 'ontem';if(d<604800)return `há ${Math.round(d/86400)} dias`;return fullDate(value);};
function showError(message){let el=$('#community-error');if(!el){el=make('p',undefined,'preview-feedback');el.id='community-error';el.setAttribute('role','alert');$('.middlecol').prepend(el);}el.textContent=message;}
// Sem internet o navegador diz "Failed to fetch" (em inglês): troca por uma mensagem clara e humana.
async function api(body,query='',opts){try{return await apiRaw(body,query,opts);}catch(e){if(e instanceof TypeError||/failed to fetch|networkerror|load failed/i.test(e&&e.message||'')){const err=Error(navigator.onLine===false?'Você está sem internet. Confira a conexão e tente de novo. O que você escreveu continua aqui.':'Não foi possível falar com o servidor agora. Tente de novo em instantes.');err.offline=true;throw err;}throw e;}}
// Envio com progresso real (fetch não informa o upload): usado ao publicar foto, vídeo ou arquivo.
function postWithProgress(body,onProgress){return new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('POST','/api/community');x.withCredentials=true;x.setRequestHeader('Content-Type','application/json');
 x.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded/e.total);};x.upload.onload=()=>onProgress(1);
 x.onerror=()=>reject(new TypeError('Failed to fetch'));x.onload=()=>{let data={};try{data=JSON.parse(x.responseText);}catch{}if(x.status<200||x.status>=300){const error=Error(data.error||'Não foi possível carregar. Tente novamente.');error.status=x.status;error.data=data;return reject(error);}resolve(data);};
 x.send(JSON.stringify(body));});}
async function apiRaw(body,query='',opts){if(body&&opts?.onProgress)return postWithProgress(body,opts.onProgress);const prev=body?null:lastRead.get(query);const response=await fetch('/api/community'+query,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:prev?{'If-None-Match':prev.etag}:{},...(body?{body:JSON.stringify(body)}:{})});if(response.status===304&&prev){const copy=structuredClone(prev.data);notModified.add(copy);return copy;}const data=await response.json().catch(()=>({}));if(!body&&response.ok&&response.headers.get('ETag')){lastRead.set(query,{etag:response.headers.get('ETag'),data:structuredClone(data)});if(lastRead.size>40)lastRead.delete(lastRead.keys().next().value);}if(!response.ok){const error=Error(data.error||'Não foi possível carregar. Tente novamente.');error.status=response.status;error.data=data;throw error;}return data;}
// Estado vazio com próximo passo: título, explicação e ações (href ou função).
function emptyState(title,text,actions=[]){
 const box=make('div',undefined,'opy-empty');box.append(make('strong',title),make('p',text));
 if(actions.length){const row=make('div',undefined,'opy-empty-actions');actions.forEach(([label,go],i)=>{const el=typeof go==='string'?make('a',label):make('button',label);if(typeof go==='string')el.href=go;else{el.type='button';el.onclick=go;}el.className=i?'preview-secondary':'opy-primary';row.append(el);});box.append(row);}
 return box;
}
// Aviso curto e acessível depois de uma ação concluída.
function toast(msg){
 let host=$('#opy-toast');if(!host){host=make('div');host.id='opy-toast';host.setAttribute('role','status');host.setAttribute('aria-live','polite');document.body.append(host);}
 const t=make('div',msg,'opy-toast');host.append(t);setTimeout(()=>t.classList.add('is-out'),2600);setTimeout(()=>t.remove(),3000);
}
const TOASTS={publish:'Publicado',repost:'Repostado no seu perfil',delete:'Publicação excluída',post_edit:'Alterações salvas',profile_update:'Perfil atualizado',story_create:'Story publicado por 24 horas',community_create:'Comunidade criada',community_invite:'Convite enviado',community_update:'Configurações salvas',community_approve:'Entrada aprovada',community_accept_invite:'Você entrou na comunidade'};
function toastFor(body){
 if(body.action==='save'){const p=findPost(body.postId);return p?(p.saved?'Salvo para ler depois':'Removido dos salvos'):'';}
 if(body.action==='community_join'){const c=communitiesList().find(x=>x.id===body.communityId);return !c?'':c.joined?'Você entrou em '+c.name:(c.pending||c.requested)?'Pedido enviado à coordenação':'Pedido cancelado';}
 if(body.action==='community_leave')return 'Você saiu da comunidade';
 return TOASTS[body.action]||'';
}
// Denúncia de publicação ou comentário: vai para os alertas do Centro de gestão.
async function reportContent(post,comment){const reason=prompt('O que há de errado '+(comment?'neste comentário':'nesta publicação')+'? (opcional)','');if(reason===null)return;try{await change({action:'post_report',postId:post.id,...(comment?{commentId:comment.id}:{}),reason:reason||'Conteúdo impróprio'});toast('Denúncia enviada. A equipe vai analisar.');}catch(e){showError(e.message);}}
function closePostMenus(){all('.post-menu').forEach(m=>{m.hidden=true;m.previousElementSibling?.setAttribute('aria-expanded','false');});}
document.addEventListener('click',closePostMenus);document.addEventListener('keydown',e=>{if(e.key==='Escape')closePostMenus();});
// Uma atualização periódica que começou antes de uma ação não pode sobrescrever o resultado dela.
let feedGen=0;
const reactBusy=new Set(), reactSuppressTray=new Map();
function syncStandalonePost(post){
 if(!post?.id)return;
 if(feed.pinned?.id===post.id)feed.pinned=post;
 if(feed.sponsored?.id===post.id)feed.sponsored=post;
 for(const sel of ['.pg-posts-list #post-'+post.id,'#sponsored-'+post.id]){
  const card=document.querySelector(sel);if(!card)continue;
  const fresh=renderPost(post);if(card.id.startsWith('sponsored-'))fresh.id='sponsored-'+post.id;
  card.replaceWith(fresh);
 }
}
// Reação e salvar: mostra o resultado na hora e confirma com o servidor; se falhar, volta ao estado anterior.
async function optimistic(post,patch,body){
 const isReact=body?.action==='react';
 if(isReact&&reactBusy.has(post.id))return;
 if(isReact)reactBusy.add(post.id);
 const before={reaction:post.reaction,reactions:{...post.reactions},saved:post.saved};
 Object.assign(post,patch);for(const l of [feed.posts,profileData.posts,communityPosts.posts])upsertPost(l,post);syncStandalonePost(post);render();
 try{await change(body);}catch(error){Object.assign(post,before);for(const l of [feed.posts,profileData.posts,communityPosts.posts])upsertPost(l,post);syncStandalonePost(post);render();throw error;}
 finally{if(isReact)reactBusy.delete(post.id);}
}
function reactPatch(post,next){const reactions={...post.reactions};if(post.reaction)reactions[post.reaction]=Math.max(0,(reactions[post.reaction]||1)-1);if(next)reactions[next]=(reactions[next]||0)+1;return {reaction:next,reactions};}
async function change(body,opts){const next=await api(body,'',opts);feedGen++;if(!next||!next.me){const msg=toastFor(body);if(msg)toast(msg);return next;}const touched=next.touched;delete next.touched;const followReq=next.follow;delete next.follow;state=next;
 if(touched){for(const l of [feed.posts,profileData.posts,communityPosts.posts,searchData.posts])upsertPost(l,touched);syncStandalonePost(touched);}
 else if(body.action==='delete'||body.action==='community_moderate_post'){dropPost(body.postId);if(feed.pinned?.id===body.postId)feed.pinned=null;}
 if(['friend','follow','community_accept_invite','community_decline_invite','community_approve','community_reject'].includes(body.action))notifData.loaded=false;
 // Só a publicação própria volta ao topo do feed; excluir e repostar já atualizam o que está carregado (sem perder a paginação).
 if(body.action==='publish'||body.action==='mute_set'){feed.key='';profileData.key='';communityPosts.id='';}
 // Conta que aprova seguidores: o toque vira (ou cancela) um pedido, sem seguir ainda.
 if(body.action==='follow'&&followReq){for(const l of [feed.posts,profileData.posts,communityPosts.posts])(l||[]).forEach(p=>{if(p.authorKey===body.authorKey)p.following=false;});const person=profileData.key===body.authorKey?profileData.person:null;if(person){person.following=false;person.followRequested=followReq.requested;profileSignature='';}render();toast(followReq.requested?'Pedido para seguir enviado. A pessoa precisa aprovar.':'Pedido para seguir cancelado.');return next;}
 if(body.action==='follow'){const d=(state.directory||[]).find(p=>p.key===body.authorKey);const person=profileData.key===body.authorKey?profileData.person:null;
  // A pessoa pode não estar no diretório (top 20): sem ela, a resposta do servidor é o inverso do estado anterior.
  const following=d?d.following:person?!person.following:undefined;
  if(following!==undefined){for(const l of [feed.posts,profileData.posts,communityPosts.posts])(l||[]).forEach(p=>{if(p.authorKey===body.authorKey)p.following=following;});
   if(person&&person.following!==following){person.following=following;person.followersCount=Math.max(0,(person.followersCount||0)+(following?1:-1));profileSignature='';}}}
 render();const msg=toastFor(body);if(msg)toast(msg);return next;}
// Seguir/deixar de seguir muda na tela na hora e o pedido segue em segundo plano; se falhar, volta ao que era. Um toque por pessoa de cada vez.
const followPending=new Set();
function isFollowingKey(key){const d=(state?.directory||[]).find(p=>p.key===key);if(d)return !!d.following;for(const l of [feed.posts,profileData.posts,communityPosts.posts]){const p=(l||[]).find(x=>x.authorKey===key);if(p)return !!p.following;}return profileData.key===key&&profileData.person?!!profileData.person.following:false;}
function paintFollowing(key,following){
 const d=(state?.directory||[]).find(p=>p.key===key);if(d&&d.following!==following){d.following=following;d.followersCount=Math.max(0,(d.followersCount||0)+(following?1:-1));}
 for(const l of [feed.posts,profileData.posts,communityPosts.posts])(l||[]).forEach(p=>{if(p.authorKey===key)p.following=following;});
 const person=profileData.key===key?profileData.person:null;if(person&&person.following!==following){person.following=following;person.followersCount=Math.max(0,(person.followersCount||0)+(following?1:-1));profileSignature='';}
}
// Quem reagiu: janela com foto, nome, a reação e o botão de seguir (40 por vez, "Ver mais" carrega o resto).
function openReactors(post){
 document.querySelectorAll('dialog.reactors-dialog').forEach(d=>{try{d.close();}catch{}d.remove();});
 const dlg=make('dialog');dlg.className='opy-dialog live-dialog reactors-dialog';dlg.setAttribute('aria-label','Curtidas');
 const head=make('div',undefined,'reactors-head');head.append(make('h2','Curtidas'));const x=make('button','✕','post-more-btn');x.type='button';x.setAttribute('aria-label','Fechar');x.onclick=()=>dlg.close();head.append(x);
 const list=make('ul',undefined,'reactors-list');const loadingLi=make('li','Carregando curtidas…','pf-empty');list.append(loadingLi);
 const more=make('button','Ver mais','preview-secondary');more.type='button';more.hidden=true;
 dlg.append(head,list,more);document.body.append(dlg);
 dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
 dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();
 const label=id=>(reactions.find(([r])=>r===id)||[])[2]||'Curti';
 let offset=0;
 const load=async()=>{more.disabled=true;try{
   const d=await apiGet({view:'reactors',postId:post.id,offset});
   if(loadingLi.isConnected)loadingLi.remove();
   const people=Array.isArray(d?.people)?d.people:[];
   offset+=people.length;
   for(const p of people){
    const li=make('li',undefined,'reactors-item');
    const a=make('a',undefined,'reactors-who');
    a.href=p.me?'/conta/':'/perfil/?u='+encodeURIComponent(p.key);
    a.append(avatarNode(p.name,p.avatar,40));
    const t=make('span');
    const rId=p.reaction||'like';
    const rBadge=make('small',undefined,'reactors-kind');
    const rIcon=make('span',undefined,'reactors-kind-icon');
    rIcon.innerHTML=svg(rId);
    rBadge.append(rIcon,document.createTextNode(label(rId)));
    t.append(make('strong',p.name),rBadge);
    a.append(t);li.append(a);
    if(!p.me){let on=!!p.following;const f=make('button');f.type='button';const paint=()=>{f.textContent=on?'Seguindo':'Seguir';f.className=on?'preview-secondary':'opy-primary';};paint();f.onclick=async()=>{f.disabled=true;try{await change({action:'follow',authorKey:p.key,following:!on});on=!on;paintFollowing(p.key,on);paint();}catch(e){showError(e.message);}finally{f.disabled=false;}};li.append(f);}
    list.append(li);}
   if(!list.children.length)list.append(make('li','Nenhuma curtida encontrada.','pf-empty'));
   more.hidden=!d?.hasMore;
  }catch(e){if(loadingLi.isConnected)loadingLi.remove();list.append(make('li',e.message,'pf-empty'));}finally{more.disabled=false;}};
 more.onclick=load;load();
}
function shortTime(ms){
 if(!ms)return '';
 const s=Math.max(0,Math.floor((Date.now()-ms)/1000));
 if(s<60)return 'agora';
 const m=Math.floor(s/60);if(m<60)return m+' m';
 const h=Math.floor(m/60);if(h<24)return h+' h';
 const d=Math.floor(h/24);if(d<30)return d+' d';
 return Math.floor(d/30)+' m';
}
function openCommentsSheet(initialPost, communityContext=null, highlightCommentId=''){
 document.querySelectorAll('dialog.ig-sheet-dlg').forEach(d=>{try{d.close();}catch{}d.remove();});
 let post=initialPost;
 const syncPostRef=()=>{
  const pools=[feed.posts,profileData.posts,communityPosts.posts,searchData.posts];
  for(const arr of pools){const found=Array.isArray(arr)&&arr.find(x=>x.id===post.id);if(found){post=found;break;}}
 };
 if(highlightCommentId){const target=(post.comments||[]).find(c=>c.id===highlightCommentId);if(target?.parentId)expandedReplies.add(target.parentId);}
 const dlg=make('dialog');dlg.className='ig-sheet-dlg';dlg.setAttribute('aria-label','Comentários');
 const sheet=make('div',undefined,'ig-sheet');
 const handleWrap=make('div',undefined,'ig-sheet-handle-wrap');
 handleWrap.append(make('span',undefined,'ig-sheet-handle'));
 const head=make('div',undefined,'ig-sheet-head');
 const titleEl=make('h2','Comentários');
 head.append(titleEl);
 const list=make('div',undefined,'ig-sheet-list');
 const foot=make('div',undefined,'ig-sheet-foot');
 const replyBar=make('div',undefined,'ig-reply-bar');replyBar.hidden=true;
 const quickBar=make('div',undefined,'ig-quick-emojis');quickBar.setAttribute('aria-label','Emojis rápidos');
 const inputRow=make('form',undefined,'ig-input-row');
 const stickerBox=make('div',undefined,'comment-emoji-picker ig-sticker-box');stickerBox.hidden=true;

 const closeSheet=()=>{dlg.close();};
 dlg.addEventListener('click',e=>{if(e.target===dlg)closeSheet();});
 dlg.addEventListener('close',()=>dlg.remove());

 // Puxar a barrinha de cima para baixo fecha a janela
 let dragStartY=0,dragDy=0,dragging=false;
 handleWrap.addEventListener('pointerdown',e=>{dragging=true;dragStartY=e.clientY;dragDy=0;sheet.style.transition='none';handleWrap.setPointerCapture?.(e.pointerId);});
 handleWrap.addEventListener('pointermove',e=>{if(!dragging)return;dragDy=Math.max(0,e.clientY-dragStartY);sheet.style.transform=`translateY(${dragDy}px)`;});
 const endDrag=()=>{if(!dragging)return;dragging=false;sheet.style.transition='';if(dragDy>90){closeSheet();}else{sheet.style.transform='';}};
 handleWrap.addEventListener('pointerup',endDrag);
 handleWrap.addEventListener('pointercancel',endDrag);

 const myAvatar=avatarNode(state?.me?.name||'Você',state?.me?.avatar||'',34);
 const pill=make('div',undefined,'ig-input-pill');
 const inp=make('input');inp.maxLength=500;inp.placeholder='O que você acha disso?';inp.setAttribute('aria-label','Escreva um comentário');inp.dataset.mentions='';inp.autocomplete='off';
 let pendingPhoto=null, preparingPhoto=false;
 const photoPreview=make('div',undefined,'ig-cmt-photo-preview');photoPreview.hidden=true;
 const sendBtn=make('button',undefined,'ig-send-btn');sendBtn.type='submit';sendBtn.setAttribute('aria-label','Enviar comentário');sendBtn.disabled=true;
 sendBtn.addEventListener('mousedown',e=>e.preventDefault());
 sendBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5z" fill="currentColor"/></svg>';
 const syncSendBtn=()=>{const ready=!!(inp.value.trim()||pendingPhoto)&&!preparingPhoto;sendBtn.disabled=!ready;sendBtn.classList.toggle('is-ready',ready);};
 const paintPhotoPreview=()=>{
  photoPreview.replaceChildren();
  if(preparingPhoto){photoPreview.append(make('span','Preparando foto para o comentário…'));photoPreview.hidden=false;syncSendBtn();return;}
  if(!pendingPhoto){photoPreview.hidden=true;syncSendBtn();return;}
  const im=make('img');im.src=pendingPhoto.data;im.alt='Prévia da foto';
  const nm=make('span',pendingPhoto.name||'Foto selecionada');
  const sendNow=make('button','Enviar','ig-cmt-photo-send');sendNow.type='button';sendNow.onclick=()=>inputRow.requestSubmit();
  const rm=button('×',()=>{pendingPhoto=null;paintPhotoPreview();},photoPreview);rm.className='ig-cmt-photo-rm';rm.setAttribute('aria-label','Remover foto do comentário');
  photoPreview.prepend(im,nm,sendNow);photoPreview.hidden=false;syncSendBtn();
 };
 inp.addEventListener('input',syncSendBtn);
 inp.addEventListener('keyup',syncSendBtn);
 inp.addEventListener('change',syncSendBtn);
 inp.addEventListener('compositionend',syncSendBtn);

 const photoLab=make('label',undefined,'ig-tool-btn');photoLab.title='Enviar foto no comentário';photoLab.setAttribute('aria-label','Enviar foto no comentário');
 photoLab.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.6" fill="currentColor"/><path d="M4 17l5-4 3 2 3-3 5 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
 const photoInp=make('input');photoInp.type='file';photoInp.accept='image/*';photoInp.hidden=true;photoLab.append(photoInp);

 const stickBtn=make('button',undefined,'ig-tool-btn');stickBtn.type='button';stickBtn.title='Figurinhas';stickBtn.setAttribute('aria-label','Enviar figurinha');
 stickBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 20v-5a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="9" cy="10" r="1.1" fill="currentColor"/><circle cx="14" cy="10" r="1.1" fill="currentColor"/></svg>';

 pill.append(inp,photoLab,stickBtn,sendBtn);
 inputRow.append(myAvatar,pill);

 const updateReplyBar=()=>{
  const t=replyTargets.get(post.id);
  replyBar.replaceChildren();
  if(!t){replyBar.hidden=true;inp.placeholder='O que você acha disso?';return;}
  replyBar.hidden=false;
  replyBar.append(make('span',`Respondendo a ${t.author}`));
  const cancel=button('✕',()=>{replyTargets.delete(post.id);updateReplyBar();},replyBar);
  cancel.className='ig-reply-cancel';cancel.setAttribute('aria-label','Cancelar resposta');
  inp.placeholder=`Deixe um comentário para ${t.author.split(' ')[0]}…`;
 };

 const renderList=()=>{
  syncPostRef();
  list.replaceChildren();
  const comments=post.comments||[];
  const tops=comments.filter(c=>!c.parentId);
  if(!tops.length){list.append(make('p','Ainda não há comentários. Seja a primeira pessoa a comentar!','ig-empty'));return;}

  const drawRow=(c,isReply)=>{
   const row=make('div',undefined,'ig-cmt'+(isReply?' is-reply':'')+(highlightCommentId&&c.id===highlightCommentId?' is-highlighted':''));
   row.dataset.commentId=c.id;
   const cKey=c.authorKey||`name:${c.author}`;
   const av=make('button',undefined,'author-trigger ig-cmt-av');av.type='button';av.setAttribute('aria-label','Abrir perfil de '+c.author);
   av.append(avatarNode(c.author,c.avatar,isReply?28:36),presenceDot(cKey));av.classList.add('has-presence');
   av.onclick=()=>{closeSheet();openProfile(cKey,c.author,c.avatar||'');};

   const main=make('div',undefined,'ig-cmt-main');
   const topLine=make('div',undefined,'ig-cmt-meta');
   const nameBtn=make('button',c.author,'author-name-btn ig-cmt-author');nameBtn.type='button';nameBtn.onclick=()=>{closeSheet();openProfile(cKey,c.author,c.avatar||'');};
   if(c.verified)nameBtn.append(verifiedBadge('Perfil verificado'));
   topLine.append(nameBtn,make('small',shortTime(c.createdAt),'ig-cmt-time'));
   if(c.authorLiked){
    const ab=make('span',undefined,'comment-author-liked');ab.title='Curtido por '+post.author;
    ab.append(avatarNode(post.author,post.avatar,14));
    const mi=make('span',undefined,'comment-author-liked-ic');mi.innerHTML=svg('like');ab.append(mi);
    topLine.append(ab);
   }
   main.append(topLine);
   if(c.text){const tx=make('p',undefined,'ig-cmt-text');tx.append(linkified(c.text,c.mentions));main.append(tx);}
   if(c.media?.kind==='image'){const im=make('img',undefined,'comment-photo');im.src=mediaVariantUrl(c.media.url,480);im.alt='Foto de '+c.author;im.loading='lazy';im.decoding='async';im.onclick=()=>openLightbox([c.media.url],0,c.author);main.append(im);}
   if(c.sticker){const im=make('img',undefined,'comment-sticker ig-cmt-sticker');im.src=c.sticker.url;im.alt=c.sticker.name;im.width=72;im.height=72;im.loading='lazy';main.append(im);}

   const sub=make('div',undefined,'ig-cmt-sub');
   const repB=button('Responder',()=>{
    const threadId=c.parentId||c.id;
    replyTargets.set(post.id,{id:threadId,author:c.author});
    expandedReplies.add(threadId);
    updateReplyBar();
    requestAnimationFrame(()=>{row.scrollIntoView({block:'nearest'});});
    inp.focus();
   },sub);
   repB.className='ig-cmt-rep';
   if(c.own||post.own||state.me.role){
    const delB=button('Excluir',async()=>{
     if(!confirm('Excluir este comentário?'))return;
     await change({action:'comment_delete',postId:post.id,commentId:c.id});
     syncPostRef();renderList();
    },sub);
    delB.className='ig-cmt-rep';
   }
   main.append(sub);

   const right=make('div',undefined,'ig-cmt-like-col');
   const lkBtn=make('button',undefined,'ig-cmt-like-btn'+(c.liked?' is-on':''));lkBtn.type='button';
   lkBtn.setAttribute('aria-label',c.liked?'Remover maracá':'Curtir com maracá');
   lkBtn.setAttribute('aria-pressed',String(!!c.liked));
   lkBtn.innerHTML=svg(c.liked?'like':'like-outline');
   const lkCnt=make('span',c.likes>0?String(c.likes):'','ig-cmt-like-cnt');
   lkBtn.onclick=async()=>{
    c.liked=!c.liked;
    c.likes=Math.max(0,(c.likes||0)+(c.liked?1:-1));
    if(post.own)c.authorLiked=c.liked;
    renderList();
    try{await change({action:'comment_like',postId:post.id,commentId:c.id});syncPostRef();renderList();}
    catch(err){showError(err.message);}
   };
   right.append(lkBtn,lkCnt);
   row.append(av,main,right);
   list.append(row);
  };

  for(const top of tops){
   drawRow(top,false);
   const replies=comments.filter(c=>c.parentId===top.id);
   if(replies.length){
    const isOpen=expandedReplies.has(top.id);
    if(isOpen)for(const r of replies)drawRow(r,true);
    const tog=button(isOpen?'— Ocultar respostas':`— Ver ${replies.length} ${replies.length===1?'resposta':'respostas'}`,()=>{
     if(isOpen)expandedReplies.delete(top.id);else expandedReplies.add(top.id);
     renderList();
    },list);
    tog.className='ig-replies-toggle';
   }
  }
 };

 // Fileira fixa de emojis rápidos transparentes (mesma configuração ativa em Reações e figurinhas)
 const etniaQuick=trayReactions.filter(([id])=>id!=='like'&&reactionUrls[id]);
 for(const [id,,label] of etniaQuick){
  const qb=make('button',undefined,'ig-quick-emoji-btn');qb.type='button';qb.title=label;qb.setAttribute('aria-label','Enviar '+label);
  qb.innerHTML=svg(id);
  qb.onclick=async()=>{
   const stId=id.startsWith('etnia_')?'emogismo_'+id.slice(6):'';
   if(!stId)return;
   if(inp.value.trim()){
    insertEmoji(inp,':'+id+':');
    syncSendBtn();inp.focus();return;
   }
   const replyTo=replyTargets.get(post.id)?.id;
   if(replyTo)expandedReplies.add(replyTo);
   replyTargets.delete(post.id);updateReplyBar();
   try{await change({action:'comment',postId:post.id,text:'',stickerId:stId,...(replyTo?{replyTo}:{})});syncPostRef();renderList();list.scrollTop=list.scrollHeight;}
   catch(err){showError(err.message);}
  };
  quickBar.append(qb);
 }
 quickBar.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();quickBar.scrollLeft+=e.deltaY;}},{passive:false});

 stickBtn.onclick=()=>{
  stickerBox.hidden=!stickerBox.hidden;
  if(!stickerBox.hidden)window.OpyStickers?.open(stickerBox,async st=>{
   stickerBox.hidden=true;
   const replyTo=replyTargets.get(post.id)?.id;
   if(replyTo)expandedReplies.add(replyTo);
   replyTargets.delete(post.id);updateReplyBar();
   try{await change({action:'comment',postId:post.id,text:'',stickerId:st.id,...(replyTo?{replyTo}:{})});syncPostRef();renderList();list.scrollTop=list.scrollHeight;}
   catch(err){showError(err.message);}
  });
 };

async function readCommentPhoto(file){
 if(!file)return null;
 const extImg=/\.(jpe?g|jfif|png|webp|gif|heic|heif|bmp|avif|tiff?)$/i.test(file.name||'');
 const isImg=/^image\//i.test(file.type||'')||(!file.type&&extImg);
 if(!isImg)throw Error('Escolha uma foto válida (JPG, PNG, WebP ou GIF).');
 const isGif=file.type==='image/gif'||(!file.type&&/\.gif$/i.test(file.name||''));
 let prepared=file;
 const unsupported=!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type||'');
 if(!(isGif&&file.size<=1.8*1024*1024)&&(unsupported||file.size>900*1024)){
  let img,tmpUrl='';
  try{
   if(typeof createImageBitmap==='function'){try{img=await createImageBitmap(file);}catch{img=null;}}
   if(!img){img=await new Promise((ok,no)=>{const i=new Image();tmpUrl=URL.createObjectURL(file);i.onload=()=>ok(i);i.onerror=()=>no(Error('Não foi possível abrir esta foto para o comentário. Tente JPG ou PNG.'));i.src=tmpUrl;});}
   const w=img.width||img.naturalWidth,h=img.height||img.naturalHeight;
   if(!w||!h)throw Error('Não foi possível ler as dimensões desta foto.');
   let best=null;
   for(const [side,q] of [[1280,.82],[1024,.75],[800,.68],[640,.58],[480,.5]]){
    const k=Math.min(1,side/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',q));
    if(blob&&(!best||blob.size<best.size))best=blob;
    if(blob&&blob.size<=900*1024){prepared=new File([blob],(file.name||'comentario').replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'});break;}
   }
   if(prepared===file&&best&&best.size<=1.9*1024*1024)prepared=new File([best],(file.name||'comentario').replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'});
  }finally{if(tmpUrl)URL.revokeObjectURL(tmpUrl);if(img&&typeof img.close==='function')try{img.close();}catch{}}
 }
 if(prepared.size>2*1024*1024)throw Error('A foto do comentário excede 2 MB. Escolha outra imagem menor.');
 const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Não foi possível ler a foto do comentário.'));reader.readAsDataURL(prepared);});
 return {name:prepared.name||'foto.jpg',data:typedDataUrl(prepared,data),bytes:prepared.size};
}
 photoInp.onchange=async()=>{
  const f=photoInp.files[0];photoInp.value='';if(!f)return;
  preparingPhoto=true;pendingPhoto=null;paintPhotoPreview();
  try{
   pendingPhoto=await readCommentPhoto(f);
  }catch(err){showError(err.message);}
  finally{preparingPhoto=false;paintPhotoPreview();inp.focus();}
 };

 inputRow.onsubmit=async e=>{
  e.preventDefault();
  if(preparingPhoto)return;
  const txt=inp.value.trim();if(!txt&&!pendingPhoto)return;
  sendBtn.disabled=true;
  const previewBtn=photoPreview.querySelector('.ig-cmt-photo-send');if(previewBtn)previewBtn.disabled=true;
  try{
   const replyTo=replyTargets.get(post.id)?.id;
   if(replyTo)expandedReplies.add(replyTo);
   replyTargets.delete(post.id);updateReplyBar();
   const media=pendingPhoto?{name:pendingPhoto.name,data:pendingPhoto.data}:undefined;
   await change({action:'comment',postId:post.id,text:txt,...(media?{media}:{}),...(replyTo?{replyTo}:{})});
   pendingPhoto=null;paintPhotoPreview();
   inp.value='';syncSendBtn();syncPostRef();renderList();list.scrollTop=list.scrollHeight;
  }catch(err){showError(err.message);}finally{syncSendBtn();if(previewBtn)previewBtn.disabled=false;}
 };

 const canComment=!post.commentsClosed&&!(communityContext?.commentsOff&&!communityContext.canModerate&&post.communityId===communityContext.id);
 if(canComment)foot.append(replyBar,quickBar,photoPreview,stickerBox,inputRow);
 else foot.append(make('p','Os comentários estão limitados nesta publicação.','ig-empty'));

 sheet.append(handleWrap,head,list,foot);
 dlg.append(sheet);
 document.body.append(dlg);
 renderList();updateReplyBar();
 dlg.showModal();
 if(highlightCommentId){const hi=list.querySelector('[data-comment-id="'+highlightCommentId+'"]');if(hi)requestAnimationFrame(()=>hi.scrollIntoView({block:'center',behavior:'smooth'}));}
}
// PRESENÇA-001: verde = online (automático); azul = ocupado; vermelho = não incomodar. Offline não mostra nada.
const PRESENCE_LABEL={online:'Online',busy:'Ocupado',dnd:'Não incomodar'};
function presenceDot(key){const p=state?.presence?.[key];const d=make('span',undefined,'opy-presence'+(p?' is-'+p:''));if(p){d.title=PRESENCE_LABEL[p];d.setAttribute('aria-label',PRESENCE_LABEL[p]);d.setAttribute('role','img');}else d.hidden=true;return d;}
// Na caixa de publicação: escolher online (verde), ocupado (azul) ou não incomodar (vermelho).
function paintAvailability(){const row=$('.preview-publish-selectors');if(!row||!state?.me)return;let box=$('#opy-availability');
 if(!box){box=make('div',undefined,'opy-availability');box.id='opy-availability';box.setAttribute('role','group');box.setAttribute('aria-label','Sua disponibilidade');row.append(box);
  for(const [v,label] of [['','Online'],['busy','Ocupado'],['dnd','Não incomodar']]){const b=make('button',undefined,'opy-availability-btn is-'+(v||'online'));b.type='button';b.dataset.availability=v;b.append(make('span',undefined,'opy-presence is-'+(v||'online')),document.createTextNode(label));
   b.onclick=async()=>{const next=v?(state.me.availability===v?'':v):'';if(next===(state.me.availability||''))return;try{await change({action:'availability_set',availability:next});toast('Status: '+label);}catch(e){showError(e.message);}};box.append(b);}}
 for(const b of box.querySelectorAll('button'))b.setAttribute('aria-pressed',String((state.me.availability||'')===b.dataset.availability));}
function dismissNotif(id){
 notifData.items=notifData.items.filter(x=>x.id!==id);
 if(state){const cnt=notifData.items.filter(x=>x.unread).length;state.unreadNotifications=cnt;notifData.lastCount=cnt;}
 render();
}
function notificationCard(i){
   const followBack=i.kind==='follow'&&i.canFollow&&!i.following;
   const card=make(i.href&&!i.actionable&&!followBack?'a':'div',undefined,'notification-card'+(i.unread?' is-unread':''));
   if(card.tagName==='A'){
    card.href=i.href;
    card.addEventListener('click',()=>{
     const pop=$('.opy-notifs');if(pop)pop.open=false;
     if(i.unread&&!i.actionable){
      i.unread=false;i.read_at=Date.now();
      card.classList.remove('is-unread');
      if(state)state.unreadNotifications=Math.max(0,(state.unreadNotifications||1)-1);
      change({action:'notifications_read_one',notificationId:i.id}).catch(()=>{});
     }
    });
   }
   const notifText=String(i.text||i.title||i.body||'Aviso');
   const notifPreview=i.preview||(i.title&&i.body?i.body:'');
   card.append(avatarNode(notifText.split(' ')[0]||'E',i.avatar,44));
   const body=make('div',undefined,'notification-body');
   body.append(make('p',notifText));
   if(notifPreview&&!notifText.includes(notifPreview))body.append(make('small',notifPreview,'notif-preview'));
   if(!i.actionable&&i.createdAt)body.append(make('small',date(i.createdAt)));
   if(i.kind==='friend'){const acts=make('div',undefined,'community-member-actions');const acc=button('Aceitar amizade',async()=>{await change({action:'friend',authorKey:i.key});dismissNotif(i.id);loadNotifications(true);toast('Pedido aceito: agora vocês são amigos.');},acts);acc.className='opy-primary';acc.dataset.keepOpen='1';const dec=button('Recusar',async()=>{await change({action:'friend_decline',authorKey:i.key});dismissNotif(i.id);loadNotifications(true);toast('Pedido recusado.');},acts);dec.dataset.keepOpen='1';const vp=button('Ver perfil',()=>{const pop=$('.opy-notifs');if(pop)pop.open=false;openProfile(i.key);},acts);vp.dataset.keepOpen='1';body.append(acts);}
   else if(i.kind==='invite'){const acts=make('div',undefined,'community-member-actions');const acc=button('Aceitar convite',async()=>{await change({action:'community_accept_invite',communityId:i.communityId});dismissNotif(i.id);loadNotifications(true);toast('Convite aceito.');},acts);acc.className='opy-primary';acc.dataset.keepOpen='1';const dec=button('Recusar',async()=>{await change({action:'community_decline_invite',communityId:i.communityId});dismissNotif(i.id);loadNotifications(true);toast('Convite recusado.');},acts);dec.dataset.keepOpen='1';body.append(acts);}
   else if(i.kind==='pending'||i.kind==='follow_request'){const a=make('a',i.kind==='follow_request'?'Ver pedido':'Ver pedidos','preview-text-link');a.href=i.href;a.addEventListener('click',()=>{const pop=$('.opy-notifs');if(pop)pop.open=false;});body.append(a);}
   else if(followBack){const acts=make('div',undefined,'community-member-actions');const f=button('Seguir de volta',async()=>{await change({action:'follow',authorKey:i.key});i.following=true;render();},acts);f.className='opy-primary';f.dataset.keepOpen='1';const vp=button('Ver perfil',()=>{const pop=$('.opy-notifs');if(pop)pop.open=false;openProfile(i.key);},acts);vp.dataset.keepOpen='1';body.append(acts);}
   card.append(body);
   if(i.unread){const dot=make('span',undefined,'notif-unread-dot');dot.setAttribute('aria-hidden','true');card.append(dot);}
   return card;
}
function loadNotifications(force){
 if(notifData.loaded&&!force)return;
 notifData.loaded=true;notifData.loading=true;notifData.lastCount=state?.unreadNotifications||0;
 apiGet({view:'notifications'}).then(d=>{
  notifData.items=d.items||[];notifData.loading=false;
  const hasUnseen=notifData.items.some(i=>i.unread&&!i.actionable);
  const actionableCount=notifData.items.filter(i=>i.actionable).length;
  if(state){state.unreadNotifications=actionableCount;notifData.lastCount=actionableCount;}
  render();
  if(hasUnseen)change({action:'notifications_seen'}).catch(()=>{});
 }).catch(e=>{notifData.loading=false;showError(e.message);});
}
async function toggleFollow(key){
 if(!key||followPending.has(key))return;followPending.add(key);
 const was=isFollowingKey(key);paintFollowing(key,!was);render();
 try{await change({action:'follow',authorKey:key,following:!was});}
 catch(e){paintFollowing(key,was);render();showError(e.message);}
 finally{followPending.delete(key);}
}
// Seletor de emojis exclusivo do painel admin, com busca e todas as 9 categorias abertas para novos cadastros.
function picker(root,target,onPick=()=>{root.hidden=true;}){
 root.classList.add('opy-emoji');root.replaceChildren(make('p','Carregando emojis…','opy-emoji-status'));root.hidden=false;
 apiGet({view:'stickers'}).catch(()=>({packs:[]})).then(st=>{
  const validCats=new Set(EMOJI_TABS.map(([id])=>id));
  const items=[],seenUrls=new Set();
  for(const [id,,label] of trayReactions){
   const url=reactionUrls[id];if(!url||seenUrls.has(url))continue;
   seenUrls.add(url);
   const cat=normEmojiCat(reactionCats[id]||'Etnias');
   items.push({id,label,url,cat:validCats.has(cat)?cat:'etnias'});
  }
  for(const pack of (st?.packs||[])){
   const cat=normEmojiCat(pack.category);
   if(!validCats.has(cat))continue;
   for(const it of (pack.items||[])){
    const url=it.assetUrl||(it.mediaId?'/api/media?id='+it.mediaId:'');
    if(!url||seenUrls.has(url))continue;
    seenUrls.add(url);
    items.push({id:it.id,label:it.name||'Emoji',url,cat});
   }
  }
  let cat='etnias',q='';
  const search=make('input');search.type='search';search.placeholder='Buscar emoji';search.setAttribute('aria-label','Buscar emoji');
  const tabs=make('div',undefined,'opy-emoji-tabs');tabs.setAttribute('role','tablist');const grid=make('div',undefined,'opy-emoji-grid');
  tabs.addEventListener('wheel',e=>{if(tabs.scrollWidth>tabs.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();tabs.scrollLeft+=e.deltaY;}},{passive:false});
  const paint=()=>{
   tabs.replaceChildren(...EMOJI_TABS.map(([id,label])=>{const b=make('button',label,'opy-emoji-tab');b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(cat===id&&!q));b.onclick=()=>{cat=id;q='';search.value='';paint();};return b;}));
   const nq=normEmojiText(q);
   const list=nq?items.filter(it=>normEmojiText(it.label).includes(nq)||it.cat.includes(nq)):items.filter(it=>it.cat===cat);
   if(!list.length){
    grid.replaceChildren(make('p',nq?'Nenhum emoji encontrado para essa busca.':'Nenhum emoji cadastrado nesta categoria ainda. Novos emojis podem ser cadastrados no painel admin.','opy-emoji-status'));
    return;
   }
   grid.replaceChildren(...list.map(it=>{
    const b=make('button',undefined,'opy-emoji-btn');b.type='button';b.title=it.label;b.setAttribute('aria-label',it.label);
    const im=make('img',undefined,'react-img');im.src=it.url;im.alt='';im.width=28;im.height=28;im.loading='lazy';im.decoding='async';
    b.append(im);
    b.onclick=()=>{
     const em=/^(?:etnia|emogismo)_(\d{2})$/.exec(it.id||'');
     if(em&&target){insertEmoji(target,':etnia_'+em[1]+':');target.focus();}
     else if(target?.id==='preview-text'){document.dispatchEvent(new CustomEvent('opy:attach-emoji',{detail:{url:it.url,name:it.label+'.png'}}));}
     else{insertEmoji(target,'['+it.label+']');}
     onPick();
    };
    return b;
   }));
  };
  search.addEventListener('input',()=>{q=search.value.trim();paint();});
  root.replaceChildren(search,tabs,grid);paint();
 }).catch(error=>{root.replaceChildren(make('p',error.message,'opy-emoji-status'));});
}
// Botão de emoji + caixa do seletor para um campo de texto (tela Criar, bate-papo da live). O chamador posiciona os dois.
function emojiToggle(input){
 const btn=make('button','😊','comment-emoji-btn');btn.type='button';btn.setAttribute('aria-label','Inserir emoji');btn.setAttribute('aria-expanded','false');
 const box=make('div',undefined,'comment-emoji-picker');box.hidden=true;
 btn.onclick=()=>{box.hidden=!box.hidden;btn.setAttribute('aria-expanded',String(!box.hidden));if(!box.hidden)picker(box,input,()=>{box.hidden=true;btn.setAttribute('aria-expanded','false');input.dispatchEvent(new Event('input',{bubbles:true}));});};
 return [btn,box];
}
window.OpyEmoji={open:picker,toggle:emojiToggle};
const glyph={
 like:'<path class="heart-path" d="M12 20.5s-6.8-4.4-6.8-8.8A3.8 3.8 0 0 1 12 8.6a3.8 3.8 0 0 1 6.8 3.1c0 4.4-6.8 8.8-6.8 8.8z"/>',
 heart:'<path d="M12 20s-6.4-4.1-6.4-8.2A3.6 3.6 0 0 1 12 8.6a3.6 3.6 0 0 1 6.4 3.2C18.4 15.9 12 20 12 20z"/>',
 comment:'<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
 repost:'<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
 share:'<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/>',
 save:'<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.4L6 20V5a1 1 0 0 1 1-1z"/>',
 send:'<path d="M21 4L10.5 14.5"/><path d="M21 4l-6.5 17-4-6.5L4 10.5z"/>',
 play:'<path d="M9 6.5v11l9-5.5z"/>',
 pause:'<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
 laugh:'<circle cx="12" cy="12" r="8"/><path d="M8.5 10h.01M15.5 10h.01M8.5 14.2a4 4 0 0 0 7 0"/>',
 wow:'<circle cx="12" cy="12" r="8"/><path d="M9 10h.01M15 10h.01M12 16.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/>',
 sad:'<circle cx="12" cy="12" r="8"/><path d="M9 10h.01M15 10h.01M8.5 16a4 4 0 0 1 7 0"/>',
 file:'<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>'
};
function svg(name){
 if(name==='like-outline')return '<img class="react-img react-maraca-outline" src="/assets/opy/icons/maraca-like-outline.png" alt="" width="24" height="24" loading="lazy" decoding="async">';
 if(reactionUrls[name])return '<img class="react-img" src="'+reactionUrls[name]+'" alt="" width="28" height="28" loading="lazy" decoding="async">';
 return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+glyph[name]+'</svg>';
}
function clock(seconds){if(!Number.isFinite(seconds))return '0:00';const whole=Math.max(0,Math.round(seconds));return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');}
const plural=(n,one,many)=>`${n} ${n===1?one:many}`;
// O menu vem do legado ("Grupos"); na prévia o nome é Comunidades, como no resto da tela.
document.querySelectorAll('[data-opy-destination="grupos"] span:not(.opy-pending)').forEach(el=>{el.textContent='Comunidades';});
function postAction(name, label, fn, isCount=false){const b=document.createElement('button');b.type='button';b.className='post-action';b.innerHTML=svg(name);if(label){const span=document.createElement('span');span.className=isCount?'post-act-num':'post-act-lbl';span.textContent=label;b.append(span);}b.addEventListener('click',async event=>{b.disabled=true;try{await fn(event);}catch(e){showError(e.message);}finally{b.disabled=false;}});return b;}
// Atalho do chat no cabeçalho (telas largas): painel com as conversas recentes, como o Messenger no Facebook. No celular o ícone abre /chat/.
async function openInboxPopover(event){
 if(window.innerWidth<1024||document.body.dataset.previewRoute==='messages')return;
 event.preventDefault();
 let pop=$('#opy-inbox');
 if(pop){pop.remove();return;}
 pop=make('div',undefined,'opy-inbox');pop.id='opy-inbox';pop.setAttribute('role','dialog');pop.setAttribute('aria-label','Mensagens recentes');pop.open=true;
 const head=make('div',undefined,'opy-inbox-head');head.append(make('h2','Mensagens'));const all=make('a','Ver todas','opy-inbox-all');all.href='/chat/';head.append(all);
 const list=make('ul',undefined,'opy-inbox-list');list.append(make('li','Carregando…','opy-inbox-empty'));pop.append(head,list);
 document.body.append(pop);
 const close=e=>{if(e.type==='keydown'&&e.key!=='Escape')return;if(e.type==='click'&&pop.contains(e.target))return;pop.remove();document.removeEventListener('click',close);document.removeEventListener('keydown',close);};
 setTimeout(()=>{document.addEventListener('click',close);document.addEventListener('keydown',close);});
 try{
  const inbox=await api(null,'?view=chat');const items=(inbox.conversations||[]).filter(c=>!c.archived).slice(0,8);
  list.replaceChildren();
  if(!items.length){const empty=make('li',undefined,'opy-inbox-empty');empty.append('Nenhuma conversa ainda. ',Object.assign(make('a','Encontre alguém para conversar'),{href:'/chat/'}));list.append(empty);}
  for(const c of items){
   const li=make('li');const a=make('a',undefined,'opy-inbox-item');a.href='/chat/?p='+encodeURIComponent(c.key);
   const meta=make('span',undefined,'opy-inbox-meta');meta.append(make('strong',c.name),make('small',c.last||(c.group?'Grupo privado':'Conversa privada')));
   const side=make('span',undefined,'opy-inbox-side');if(c.at)side.append(make('small',date(c.at)));if(c.unread){const u=make('span',String(c.unread),'opy-header-badge');u.setAttribute('aria-label',c.unread+' não lidas');side.append(u);}
   a.append(avatarNode(c.name,c.avatar,40),meta,side);if(c.unread)a.classList.add('is-unread');li.append(a);list.append(li);
  }
  if(inbox.requests?.length){const r=make('li');const ra=make('a',undefined,'opy-inbox-item opy-inbox-requests');ra.href='/chat/';ra.append(make('strong',inbox.requests.length===1?'1 solicitação de conversa':inbox.requests.length+' solicitações de conversa'));r.append(ra);list.append(r);}
 }catch(error){list.replaceChildren(make('li',error.message,'opy-inbox-empty'));}
}
const chatHeaderLink=()=>$('.messages-notification-container a');
// Quando só uma publicação é redesenhada (curtida, comentário), o vídeo ou áudio que estava tocando continua de onde parou.
function captureMedia(card){return all('video,audio',card).filter(m=>!m.paused&&!m.ended).map(m=>({tag:m.tagName.toLowerCase(),src:m.getAttribute('src')||m.currentSrc,time:m.currentTime,muted:m.muted,volume:m.volume}));}
function resumeMedia(card,list){for(const saved of list||[]){const twin=all(saved.tag,card).find(m=>(m.getAttribute('src')||m.currentSrc)===saved.src);if(!twin)continue;const go=()=>{try{twin.currentTime=saved.time;}catch{}twin.muted=saved.muted;twin.volume=saved.volume;twin.play().catch(()=>{});};if(twin.readyState>=1)go();else{twin.preload='auto';twin.addEventListener('loadedmetadata',go,{once:true});twin.load();}}}
// Quem ainda não tem foto recebe uma das miniaturas indígenas do projeto (em vez da inicial do nome). A escolha depende só do nome,
// então a mesma pessoa mostra sempre a mesma miniatura, em qualquer tela e aparelho.
const DEFAULT_AVATARS=['/assets/avatars/indigena-1.webp','/assets/avatars/indigena-2.webp','/assets/avatars/indigena-3.webp'];
function defaultAvatarUrl(name){let h=0;for(const ch of String(name||'?'))h=(h*31+ch.codePointAt(0))>>>0;return DEFAULT_AVATARS[h%DEFAULT_AVATARS.length];}
function defaultAvatar(name,size=42){const img=make('img',undefined,'preview-avatar preview-avatar-image preview-avatar-default');img.src=defaultAvatarUrl(name);img.alt='';img.width=size;img.height=size;img.setAttribute('aria-hidden','true');return img;}
const mediaVariantUrl=(u,w)=>typeof u==='string'&&/^\/api\/media\?id=[a-f0-9-]{36}$/.test(u)?`${u}&w=${w}`:u;
function avatarNode(name, url, size=42){
 const fallback=()=>defaultAvatar(name,size);
 if(url&&(/^\/assets\/archive\/avatar-[a-f0-9]{20}\.(jpg|jpeg|png|webp|gif)$/.test(url)||/^\/assets\/opy\/[\w.-]+\.(jpg|jpeg|png|webp|gif)$/i.test(url)||/^\/api\/media\?id=[a-f0-9-]{36}$/.test(url)||/^\/legado\/upload\/[\w./%-]+\.(jpg|jpeg|png|webp|gif)$/i.test(url))){
  const img=make('img',undefined,'preview-avatar preview-avatar-image');img.src=mediaVariantUrl(url,size<=96?128:480);img.alt='Foto de '+name;img.width=size;img.height=size;img.loading='lazy';img.decoding='async';
  img.addEventListener('error',()=>img.replaceWith(fallback()),{once:true});return img;
 }
 return fallback();
}
function friendLabel(status){return status==='friends'?'Amigos ✓':status==='incoming'?'Aceitar amizade':status==='outgoing'?'Solicitação enviada':'Adicionar amigo';}
function personByKey(key, fallbackName='', fallbackAvatar=''){
 const found=(state?.directory||[]).find(p=>p.key===key);
 if(found)return found;
 const myKey=state?.me?`id:${state.me.id}`:'';
 return {key:key||`name:${fallbackName}`,name:fallbackName||'Comunidade',username:'',avatar:fallbackAvatar||'',own:key===myKey,following:false,friendStatus:'none',followersCount:0,followingCount:0,friendsCount:0,postsCount:0};
}
function mountAudio(media, parent){const audio=document.createElement('audio');audio.preload='metadata';audio.tabIndex=-1;audio.setAttribute('aria-hidden','true');audio.setAttribute('playsinline','');audio.src=media.url;const box=make('div',undefined,'opy-player');const toggle=make('button',undefined,'opy-player-toggle');toggle.type='button';toggle.innerHTML=svg('play');toggle.setAttribute('aria-label','Reproduzir');const body=make('div',undefined,'opy-player-body');const meta=make('div',undefined,'opy-player-meta');const title=make('strong',media.name);const time=make('span','0:00 / 0:00','opy-player-time');meta.append(title,time);const range=document.createElement('input');range.type='range';range.min='0';range.max='1000';range.value='0';range.className='opy-player-range';range.setAttribute('aria-label','Avançar no áudio');range.setAttribute('aria-valuemin','0');range.setAttribute('aria-valuemax','1000');let seeking=false;const paint=()=>{const duration=Number.isFinite(audio.duration)?audio.duration:0;const ratio=duration?audio.currentTime/duration:0;if(!seeking)range.value=String(Math.round(ratio*1000));range.setAttribute('aria-valuenow',range.value);range.setAttribute('aria-valuetext',clock(audio.currentTime)+' de '+clock(duration));time.textContent=clock(audio.currentTime)+' / '+clock(duration);range.style.setProperty('--opy-progress',(ratio*100)+'%');};toggle.addEventListener('click',async()=>{if(audio.paused){all('audio').forEach(other=>{if(other!==audio)other.pause();});try{await audio.play();}catch{try{audio.load();await audio.play();}catch{showError('Não foi possível reproduzir este áudio.');}}}else audio.pause();});audio.addEventListener('play',()=>{toggle.innerHTML=svg('pause');toggle.setAttribute('aria-label','Pausar');});audio.addEventListener('pause',()=>{toggle.innerHTML=svg('play');toggle.setAttribute('aria-label','Reproduzir');});audio.addEventListener('timeupdate',paint);audio.addEventListener('loadedmetadata',paint);audio.addEventListener('durationchange',paint);audio.addEventListener('ended',()=>{audio.currentTime=0;paint();});range.addEventListener('pointerdown',()=>{seeking=true;});range.addEventListener('input',()=>{const duration=Number.isFinite(audio.duration)?audio.duration:0;const ratio=Number(range.value)/1000;range.style.setProperty('--opy-progress',(ratio*100)+'%');time.textContent=clock(ratio*duration)+' / '+clock(duration);});range.addEventListener('change',()=>{const duration=Number.isFinite(audio.duration)?audio.duration:0;if(duration)audio.currentTime=(Number(range.value)/1000)*duration;seeking=false;paint();});body.append(meta,range);box.append(toggle,body,audio);parent.append(box);}
function appendFile(media, parent){const file=document.createElement('a');file.className='post-file';file.href=media.url;file.setAttribute('download',media.name);file.innerHTML=svg('file');const label=make('span');label.append(make('strong',media.name),make('small','Baixar'));file.append(label);parent.append(file);}
// Mídia em destaque, como nos apps que as pessoas já usam: imagem de borda a borda, carrossel para álbuns,
// duplo toque curte, um toque amplia, vídeo toca sem som quando aparece na tela.
function heartBurst(box){const h=make('span',undefined,'post-heart-burst');h.innerHTML=svg(defaultMaracaId());box.append(h);h.addEventListener('animationend',()=>h.remove(),{once:true});setTimeout(()=>h.remove(),1200);}
function bindMediaTaps(box,item,onTap){
 let timer=0,last=0;
 box.addEventListener('click',e=>{
  if(e.target.closest('.post-media-counter,.post-media-arrow'))return;
  const now=Date.now();
  if(now-last<320){clearTimeout(timer);last=0;heartBurst(box);const maraca=defaultMaracaId();if(item.id&&item.reaction!==maraca)optimistic(item,reactPatch(item,maraca),{action:'react',postId:item.id,reaction:maraca}).catch(err=>showError(err.message));return;}
  last=now;timer=setTimeout(()=>{last=0;onTap();},320);
 });
}
// Fotos do feed usam miniatura otimizada (/legado/thumbs/ ou /api/media?id=...&w=960) e o visualizador (lightbox) abre o original intacto.
const thumbUrl=(u,w=960)=>u.startsWith('/legado/upload/')?u.replace('/legado/upload/','/legado/thumbs/upload/'):mediaVariantUrl(u,w);
function mediaBlock(item,urls){
 const box=make('div',undefined,'post-media');box.dataset.count=String(urls.length);
 const track=make('div',undefined,'post-media-track');
 if(urls.length>1){track.setAttribute('role','group');track.setAttribute('aria-roledescription','carrossel');track.setAttribute('aria-label',plural(urls.length,'imagem','imagens'));}
 urls.forEach((u,i)=>{const slide=make('button',undefined,'post-media-slide');slide.type='button';slide.setAttribute('aria-label',(urls.length>1?`Ampliar imagem ${i+1} de ${urls.length}`:'Ampliar imagem')+' da publicação de '+item.author);const img=make('img');img.src=thumbUrl(u);img.alt=item.alt?(urls.length>1?item.alt+' ('+(i+1)+' de '+urls.length+')':item.alt):'';img.loading='lazy';img.decoding='async';const ready=()=>img.classList.add('is-loaded');img.onload=ready;img.onerror=ready;if(img.complete&&img.naturalWidth)ready();slide.append(img);track.append(slide);});
 box.append(track);
 const current=()=>urls.length>1?Math.min(urls.length-1,Math.round(track.scrollLeft/Math.max(1,track.clientWidth))):0;
 if(urls.length>1){
  const counter=make('span','1/'+urls.length,'post-media-counter');const dots=make('div',undefined,'post-media-dots');dots.setAttribute('aria-hidden','true');urls.forEach((_,i)=>dots.append(make('i',undefined,i?'':'is-on')));box.append(counter,dots);
  // Setas no computador (como no Instagram); no toque, desliza com o dedo.
  const go=d=>track.scrollTo({left:(current()+d)*track.clientWidth,behavior:'smooth'});
  const prev=make('button','‹','post-media-arrow is-prev'),next=make('button','›','post-media-arrow is-next');
  prev.type=next.type='button';prev.setAttribute('aria-label','Foto anterior');next.setAttribute('aria-label','Próxima foto');prev.hidden=true;
  prev.onclick=e=>{e.stopPropagation();go(-1);};next.onclick=e=>{e.stopPropagation();go(1);};box.append(prev,next);
  track.addEventListener('scroll',()=>{const i=current();prev.hidden=i===0;next.hidden=i===urls.length-1;counter.textContent=(i+1)+'/'+urls.length;all('i',dots).forEach((d,j)=>d.classList.toggle('is-on',j===i));},{passive:true});
 }
 bindMediaTaps(box,item,()=>openLightbox(urls,current(),item.author));
 return box;
}
let nearObserver=null;let videoObserver=null;
function autoplayWhenVisible(video){
 if(!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.saver==='on')return;
 videoObserver||=new IntersectionObserver(entries=>{for(const e of entries){const v=e.target;if(e.intersectionRatio>=0.6){if(v.paused&&!v.dataset.userPaused)v.play().catch(()=>{});}else if(!v.paused){v.dataset.autoPaused='1';v.pause();}}},{threshold:[0,0.6]});
 videoObserver.observe(video);
 // Perto da tela, carrega só os metadados (tamanho e duração): o quadro ganha a altura certa antes de aparecer, sem baixar o vídeo inteiro.
 nearObserver||=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){e.target.preload='metadata';nearObserver.unobserve(e.target);}},{rootMargin:'900px'});
 nearObserver.observe(video);
 video.addEventListener('pause',()=>{if(video.dataset.autoPaused)delete video.dataset.autoPaused;else video.dataset.userPaused='1';});
 video.addEventListener('play',()=>{delete video.dataset.userPaused;all('video.preview-post-video').forEach(o=>{if(o!==video&&!o.paused){o.dataset.autoPaused='1';o.pause();}});});
}
// MOMENTOS: no feed o vídeo aparece como capa com botão de tocar e só carrega quando a pessoa toca (economiza dados). Quem escolhe
// "tocar automaticamente" nas configurações da conta (ou a gravação de uma live) mantém o player direto no cartão.
function videoBlock(item){
 const initOrient=item.media?.orientation||'';
 if(!item.live&&(state.me?.videoAutoplay!=='on'||document.documentElement.dataset.saver==='on')&&window.OpyVideos?.openClip){
  const box=make('div',undefined,'post-media post-media-video post-media-momentos');box.dataset.count='1';
  if(initOrient)box.dataset.orient=initOrient;
  const b=make('button',undefined,'momentos-play');b.type='button';b.setAttribute('aria-label','Assistir ao vídeo de '+item.author+' em tela cheia');
  if(item.media.poster){const img=make('img');img.src=item.media.poster;img.alt='';img.loading='lazy';img.decoding='async';img.addEventListener('load',()=>{if(!box.dataset.orient&&img.naturalWidth&&img.naturalHeight)box.dataset.orient=img.naturalHeight>img.naturalWidth?'portrait':'landscape';});b.append(img);}
  b.append(make('span','▶','momentos-icon'));
  b.onclick=()=>window.OpyVideos.openClip(item,state.posts||[]);
  box.append(b);return box;
 }
 const box=make('div',undefined,'post-media post-media-video');box.dataset.count='1';
 if(initOrient)box.dataset.orient=initOrient;
 const video=document.createElement('video');video.className='preview-post-video';video.src=item.media.url;video.controls=true;video.preload='metadata';video.muted=true;video.playsInline=true;video.setAttribute('playsinline','');video.setAttribute('aria-label','Vídeo da publicação de '+item.author);
 video.addEventListener('loadedmetadata',()=>{if(video.videoWidth&&video.videoHeight){const o=video.videoHeight>video.videoWidth?'portrait':'landscape';box.dataset.orient=o;video.dataset.orient=o;}});
 // Gravação de live (MP4 fragmentado): carrega o começo para mostrar o primeiro quadro em vez da tela preta no iPhone.
 if(item.live){video.preload='metadata';video.src=item.media.url+'#t=0.1';}
 // Live que caiu e voltou fica gravada em partes: toca a seguinte quando uma termina.
 const parts=item.media.parts||[];if(parts.length>1){let i=0;video.addEventListener('ended',()=>{if(++i>=parts.length){i=0;video.src=parts[0];return;}video.src=parts[i];video.play().catch(()=>{});});}
 box.append(video);autoplayWhenVisible(video);return box;
}
function openLightbox(urls,index,author){
 let dlg=$('#opy-lightbox');
 if(!dlg){
  dlg=make('dialog');dlg.id='opy-lightbox';dlg.className='opy-lightbox';dlg.setAttribute('aria-label','Imagem ampliada');
  const close=make('button','✕','opy-lightbox-close');close.type='button';close.setAttribute('aria-label','Fechar');close.onclick=()=>dlg.close();
  const prev=make('button','‹','opy-lightbox-nav is-prev');prev.type='button';prev.setAttribute('aria-label','Imagem anterior');
  const next=make('button','›','opy-lightbox-nav is-next');next.type='button';next.setAttribute('aria-label','Próxima imagem');
  const img=make('img');const cap=make('p',undefined,'opy-lightbox-caption');
  dlg.append(close,prev,img,next,cap);document.body.append(dlg);
  // Zoom (FOTO-001): duplo toque/clique alterna 2,5x, roda do mouse e pinça ampliam (até 4x); arrastar move a foto ampliada.
  let zs=1,zx=0,zy=0;const pts=new Map();let pinch0=0,zs0=1,pan=null;
  const apply=()=>{zs=Math.min(4,Math.max(1,zs));if(zs===1){zx=zy=0;}img.style.transform=zs===1?'':`translate(${zx}px,${zy}px) scale(${zs})`;img.style.cursor=zs>1?'grab':'zoom-in';dlg.classList.toggle('is-zoomed',zs>1);};
  dlg._resetZoom=()=>{zs=1;apply();};
  img.addEventListener('dblclick',e=>{e.preventDefault();zs=zs>1?1:2.5;apply();});
  img.addEventListener('wheel',e=>{e.preventDefault();zs*=e.deltaY<0?1.15:1/1.15;apply();},{passive:false});
  img.addEventListener('pointerdown',e=>{pts.set(e.pointerId,e);img.setPointerCapture?.(e.pointerId);if(pts.size===2){const [a,b]=[...pts.values()];pinch0=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);zs0=zs;}else if(zs>1)pan={x:e.clientX-zx,y:e.clientY-zy};});
  img.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,e);if(pts.size===2&&pinch0){const [a,b]=[...pts.values()];zs=zs0*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/pinch0;apply();}else if(pan&&zs>1){zx=e.clientX-pan.x;zy=e.clientY-pan.y;apply();}});
  const lift=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch0=0;if(!pts.size)pan=null;};img.addEventListener('pointerup',lift);img.addEventListener('pointercancel',lift);
  img.style.touchAction='none';
  dlg._show=i=>{dlg._resetZoom();const list=dlg._list;dlg._i=(i+list.length)%list.length;img.src=list[dlg._i];img.alt=`Imagem ${dlg._i+1} de ${list.length}`+(dlg._who?' de '+dlg._who:'');cap.textContent=list.length>1?`${dlg._i+1} / ${list.length}`:'';prev.hidden=next.hidden=list.length<2;};
  prev.onclick=()=>dlg._show(dlg._i-1);next.onclick=()=>dlg._show(dlg._i+1);
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
  dlg.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();prev.click();}else if(e.key==='ArrowRight'){e.preventDefault();next.click();}});
  let sx=0;dlg.addEventListener('pointerdown',e=>{sx=e.clientX;},{passive:true});dlg.addEventListener('pointerup',e=>{const dx=e.clientX-sx;if(!dlg.classList.contains('is-zoomed')&&Math.abs(dx)>60&&dlg._list.length>1)dlg._show(dlg._i+(dx<0?1:-1));},{passive:true});
 }
 dlg._list=urls;dlg._who=author;dlg._show(index);if(!dlg.open)dlg.showModal();
}
// Links no texto: só http(s), abrem em outra aba sem passar a origem; o restante continua texto puro (nada vira HTML).
const URL_RE=/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
// #tag vira busca; @usuario vira link de perfil; :etnia_01: vira emoji proporcional à escrita (ou grande se estiver sozinho).
const TAG_RE=/(^|[^\p{L}\p{N}_@#&/])([@#])([\p{L}\p{N}_][\p{L}\p{N}_.]{1,49})/gu;
const EMOGISMO_TOKEN_RE=/:etnia_(\d{2}):/g;
function appendWithEmogismo(frag,str,solo){
 if(!str)return;
 if(!/:etnia_\d{2}:/.test(str)){frag.append(str);return;}
 let last=0;
 for(const m of str.matchAll(EMOGISMO_TOKEN_RE)){
  if(m.index>last)frag.append(str.slice(last,m.index));
  const im=make('img',undefined,'opy-inline-emoji'+(solo?' is-solo':''));
  im.src=`/assets/opy/icons/emogismo/etnia-${m[1]}.png?v=20261207v2`;
  im.alt='Etnia '+m[1];im.loading='lazy';im.decoding='async';
  frag.append(im);
  last=m.index+m[0].length;
 }
 if(last<str.length)frag.append(str.slice(last));
}
function tagged(text,mentions,solo=false){
 const frag=document.createDocumentFragment();let last=0;
 for(const m of text.matchAll(TAG_RE)){
  const word=m[3].replace(/\.+$/,''),at=m.index+m[1].length;let a=null;
  if(m[2]==='#'){a=make('a','#'+word,'post-inline-link post-hashtag');a.href='/search/?query='+encodeURIComponent('#'+word);}
  else{const key=mentions&&mentions[word.toLowerCase()];if(key){a=make('a','@'+word,'post-inline-link post-mention');a.href='/perfil/?u='+encodeURIComponent(key);}}
  if(!a)continue;
  appendWithEmogismo(frag,text.slice(last,at),solo);frag.append(a);last=at+1+word.length;
 }
 appendWithEmogismo(frag,text.slice(last),solo);return frag;
}
// "@" no texto sugere pessoas da rede; escolher completa o @usuario (toque, clique, setas, Enter/Tab, Esc).
(()=>{let box=null,field=null,items=[],sel=0,timer=0,seq=0;
 const close=()=>{box?.remove();box=null;items=[];};
 const word=f=>{const m=/(?:^|[\s(])@([\p{L}\p{N}_.]{0,24})$/u.exec(f.value.slice(0,f.selectionStart||0));return m?m[1]:null;};
 const pick=p=>{if(!field)return;const pos=field.selectionStart||0;const before=field.value.slice(0,pos).replace(/@[\p{L}\p{N}_.]*$/u,'@'+p.username+' ');field.value=before+field.value.slice(pos);field.setSelectionRange(before.length,before.length);field.dispatchEvent(new Event('input',{bubbles:true}));close();field.focus();};
 const paint=()=>{if(!items.length||!field)return close();const host=field.closest('dialog')||document.body;if(!box){box=make('ul',undefined,'opy-mention-list');box.setAttribute('role','listbox');box.setAttribute('aria-label','Pessoas para mencionar');host.append(box);}else if(box.parentElement!==host){host.append(box);}
  const r=field.getBoundingClientRect(),vw=innerWidth,vh=innerHeight,w=Math.min(340,Math.max(220,vw-16,r.width));box.style.left=Math.max(8,Math.min(r.left,vw-w-8))+'px';box.style.width=w+'px';
  const needH=Math.min(260,items.length*48+10);const spaceBelow=vh-r.bottom-8,spaceAbove=r.top-8;const below=spaceBelow>=needH||spaceBelow>=spaceAbove;
  box.style.maxHeight=Math.max(120,Math.min(260,(below?spaceBelow:spaceAbove)-4))+'px';
  box.style.top=below?(r.bottom+4)+'px':'auto';box.style.bottom=below?'auto':(vh-r.top+4)+'px';
  box.replaceChildren(...items.map((p,i)=>{const li=make('li',undefined,'opy-mention-item');li.setAttribute('role','option');li.setAttribute('aria-selected',String(i===sel));li.append(avatarNode(p.name,p.avatar,28),make('span',p.name),make('small','@'+p.username));li.onpointerdown=e=>{e.preventDefault();pick(p);};li.onmousedown=e=>{e.preventDefault();};li.onclick=e=>{e.preventDefault();pick(p);};return li;}));};
 const runSearch=f=>{const q=word(f);if(q==null){if(field===f)close();return;}field=f;clearTimeout(timer);const my=++seq;timer=setTimeout(()=>apiGet({view:'search',q,mentions:'1'}).then(d=>{if(my!==seq||field!==f)return;items=(d.people||[]).filter(p=>p.username).slice(0,6);sel=0;paint();}).catch(()=>{}),q?140:40);};
 document.addEventListener('input',e=>{const f=e.target;if(f.matches?.('[data-mentions]'))runSearch(f);});
 document.addEventListener('keydown',e=>{if(!box||e.target!==field)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();sel=(sel+(e.key==='ArrowDown'?1:items.length-1))%items.length;paint();}else if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();e.stopPropagation();pick(items[sel]);}else if(e.key==='Escape'){e.stopPropagation();close();}},true);
 document.addEventListener('focusout',e=>{if(e.target===field)setTimeout(close,180);});
 addEventListener('scroll',()=>{if(box)paint();},{passive:true});
 addEventListener('resize',()=>{if(box)paint();},{passive:true});
})();
// Bandeja de reações aberta (toque longo) fecha ao tocar fora dela.
document.addEventListener('pointerdown',e=>{for(const w of document.querySelectorAll('.post-react.is-open'))if(!w.contains(e.target))w.classList.remove('is-open');},true);
// Textos antigos ou colados de outro editor chegam com <div>, <br>…: aparecem como texto, nunca como código na tela.
const MARKUP_TAG=/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/i;
function stripMarkup(t){t=String(t==null?'':t);if(!MARKUP_TAG.test(t))return t;return t.replace(/<\s*(?:br|\/p|\/div|\/li|\/h[1-6])\b[^<>]*>/gi,'\n').replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi,'').replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&').replace(/\n{3,}/g,'\n\n').trim();}
function linkified(text,mentions){
 text=stripMarkup(text);
 const solo=/^(?:\s*:etnia_\d{2}:\s*)+$/.test(text);
 const frag=document.createDocumentFragment();let last=0;
 const COMBINED_RE=new RegExp(URL_RE.source+'|\\/eventos\\/\\?e=[a-f0-9-]{36}','gi');
 for(const m of text.matchAll(COMBINED_RE)){
  if(m[0].startsWith('/eventos/')){
   frag.append(tagged(text.slice(last,m.index),mentions,solo));const a=make('a','Ver evento no Etnias →','post-inline-link');a.href=m[0];frag.append(a);last=m.index+m[0].length;continue;
  }
  let ok=false;try{ok=['http:','https:'].includes(new URL(m[0]).protocol);}catch{}
  if(!ok)continue;
  frag.append(tagged(text.slice(last,m.index),mentions,solo));const a=make('a',m[0].length>60?m[0].slice(0,57)+'…':m[0],'post-inline-link');a.href=m[0];a.target='_blank';a.rel='noopener noreferrer nofollow';frag.append(a);last=m.index+m[0].length;
 }
 frag.append(tagged(text.slice(last),mentions,solo));return frag;
}
// YouTube: o primeiro link vira cartão com a miniatura; o player (youtube-nocookie) só carrega quando a pessoa toca.
// Prévia de link externo (título, texto e imagem da página), buscada pelo servidor e guardada por endereço neste aparelho.
const linkPreviews=new Map();
function firstWebLink(text){for(const m of stripMarkup(text||'').matchAll(URL_RE)){try{if(['http:','https:'].includes(new URL(m[0]).protocol))return m[0];}catch{}}return '';}
function linkCard(p){
 const a=make('a',undefined,'post-link-card');a.href=p.url;a.target='_blank';a.rel='noopener noreferrer nofollow';
 if(p.image&&/^\/api\/link-image\?u=/.test(p.image)){const img=make('img');img.src=p.image;img.alt='';img.loading='lazy';img.decoding='async';img.addEventListener('error',()=>img.remove(),{once:true});a.append(img);}
 const body=make('span',undefined,'post-link-body');body.append(make('small',(p.site||p.host).toUpperCase()));
 if(p.title)body.append(make('strong',p.title));if(p.description)body.append(make('em',p.description));
 a.append(body);return a;
}
function appendLinkPreview(text,parent){
 const url=firstWebLink(text);if(!url)return;
 // O espaço fica reservado no lugar certo do cartão; a prévia entra nele quando chega (ou na hora, se já estiver guardada).
 const slot=make('div',undefined,'post-link-slot');parent.append(slot);
 const known=linkPreviews.has(url)?linkPreviews.get(url):null;
 if(known&&!known.then){slot.append(linkCard(known));return;}
 const req=known||apiGet({view:'link',url}).then(d=>d.preview||null).catch(()=>null);
 if(!known)linkPreviews.set(url,req);
 req.then(p=>{linkPreviews.set(url,p);if(p)slot.append(linkCard(p));});
}
function youtubeId(text){
 for(const m of String(text||'').matchAll(URL_RE)){
  let u;try{u=new URL(m[0]);}catch{continue;}
  const host=u.hostname.replace(/^(www\.|m\.|music\.)/,'');let id='';
  if(host==='youtu.be')id=u.pathname.slice(1).split('/')[0];
  else if(host==='youtube.com'||host==='youtube-nocookie.com'){id=u.searchParams.get('v')||'';const parts=u.pathname.split('/').filter(Boolean);if(!id&&['shorts','embed','live','v'].includes(parts[0]))id=parts[1]||'';}
  if(/^[A-Za-z0-9_-]{11}$/.test(id))return id;
 }
 return '';
}
function youtubeCard(id,author){
 const box=make('div',undefined,'post-youtube');
 const play=make('button',undefined,'post-youtube-play');play.type='button';play.setAttribute('aria-label','Assistir ao vídeo do YouTube compartilhado por '+author);
 const img=make('img');img.src='https://i.ytimg.com/vi/'+id+'/hqdefault.jpg';img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
 const icon=make('span',undefined,'post-youtube-icon');icon.setAttribute('aria-hidden','true');
 play.append(img,icon);
 const meta=make('a','Assistir no YouTube','post-youtube-meta');meta.href='https://www.youtube.com/watch?v='+id;meta.target='_blank';meta.rel='noopener noreferrer nofollow';
 play.onclick=()=>{const f=make('iframe');f.src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&rel=0&playsinline=1';f.title='Vídeo do YouTube compartilhado por '+author;f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';play.replaceWith(f);f.focus();};
 box.append(play,meta);return box;
}
function renderPostCopy(item,parent){
 if(!item.text||!item.text.trim())return;
 const copy=make('p',undefined,'post-copy');
 if(item.bgColor&&!hasVisualPostMedia(item)&&!item.poll&&!item.file){copy.classList.add('post-bg-card');copy.dataset.bgColor=item.bgColor;}
 copy.append(linkified(item.text,item.mentions));
 parent.append(copy);
 if(!item.bgColor&&(item.text.length>420||item.text.split('\n').length>8)){
  copy.classList.add('is-clamped');
  const more=make('button','Ver mais','post-more-text');more.type='button';more.setAttribute('aria-expanded','false');
  more.onclick=()=>{const open=copy.classList.toggle('is-clamped');more.textContent=open?'Ver mais':'Ver menos';more.setAttribute('aria-expanded',String(!open));};
  parent.append(more);
 }
}
function hasVisualPostMedia(item){
 const safeImage=u=>u&&(u.startsWith('/assets/archive/')||u.startsWith('/legado/')||u.startsWith('/api/media?id='));
 const urls=item.images&&item.images.length>1?item.images.filter(safeImage):safeImage(item.image)?[item.image]:item.media&&item.media.kind==='image'?[item.media.url]:[];
 return urls.length>0||item.media?.kind==='video'||!!item.live?.active;
}
function appendPostBody(item, parent, opts={}){
 if(item.feeling)parent.append(make('small','Sentindo-se '+item.feeling,'post-feeling'));
 if(!opts.skipText)renderPostCopy(item,parent);
 const safeImage=u=>u&&(u.startsWith('/assets/archive/')||u.startsWith('/legado/')||u.startsWith('/api/media?id='));
 const urls=item.images&&item.images.length>1?item.images.filter(safeImage):safeImage(item.image)?[item.image]:item.media&&item.media.kind==='image'?[item.media.url]:[];
 if(urls.length)parent.append(mediaBlock(item,urls));
 else if(!item.media&&!item.live){const yt=youtubeId(item.text);if(yt)parent.append(youtubeCard(yt,item.author));else if(!item.file&&!item.link)appendLinkPreview(item.text,parent);}
 if(item.link&&item.link.url){if(item.link.kind==='event'){const a=make('a',undefined,'post-link-card post-event-card');a.href=item.link.url;if(item.link.image){const img=make('img');img.src=item.link.image;img.alt=item.link.title||'Evento';img.loading='lazy';img.decoding='async';img.addEventListener('error',()=>img.remove(),{once:true});a.append(img);}const body=make('span',undefined,'post-link-body');const meta=['📅 EVENTO',item.link.when,item.link.place?'📍 '+item.link.place:''].filter(Boolean).join(' · ');body.append(make('small',meta),make('strong',item.link.title||'Evento'));if(item.link.description)body.append(make('em',item.link.description));body.append(make('span','Ver evento e participar →','post-event-cta'));a.append(body);parent.append(a);}else{const a=make('a',undefined,'post-link');a.href=item.link.url;a.target='_blank';a.rel='noopener noreferrer';let host='';try{host=new URL(item.link.url).hostname.replace(/^www\./,'');}catch{}a.append(make('strong',item.link.title||host||item.link.url),make('small',host));parent.append(a);}}
 if(item.live?.active)parent.append(liveBlock(item));
 else if(item.live&&!item.media)parent.append(make('small',item.live.recording==='none'?'A live terminou e a gravação não ficou disponível.':'A live terminou. A gravação está sendo preparada.','post-live-note'));
 if(item.media&&item.media.kind==='audio')mountAudio(item.media,parent);
 else if(item.media&&item.media.kind==='file')appendFile(item.media,parent);
 else if(item.media&&item.media.kind==='video'){if(item.live)parent.append(make('small','Gravação da live','post-live-note'));if(item.media.processing)parent.append(make('small','Processando o vídeo… já dá para assistir; a versão leve fica pronta em instantes.','post-live-note is-processing'));parent.append(videoBlock(item));}
 if(item.audio)mountAudio(item.audio,parent);
 if(item.file)appendFile(item.file,parent);
 if(item.location)parent.append(make('p','Localização · '+item.location,'post-place'));
}
function renderPost(post, communityContext=null){
 const card=make('article',undefined,'preview-post community-post');card.dataset.origin=post.origin;card.id='post-'+post.id;
 if(post.sponsored){const tag=make('p',post.sponsored.label+(post.sponsored.test?' · teste':''),'post-sponsored');card.dataset.boost=post.sponsored.boostId;card.classList.add('is-sponsored');card.append(tag);}
 const head=make('div',undefined,'preview-author');
 const pKey=post.authorKey||`name:${post.author}`;
 const pg=post.page&&!post.pageVisitorPost?post.page:null;const openAuthor=pg?()=>{location.href='/paginas/?p='+encodeURIComponent(pg.id);}:()=>openProfile(pKey,post.author,post.avatar);
 const avBtn=make('button',undefined,'author-trigger');avBtn.type='button';avBtn.setAttribute('aria-label',pg?'Abrir a Página '+pg.name:'Abrir perfil de '+post.author);avBtn.append(pg?avatarNode(pg.name,pg.avatar,42):avatarNode(post.author,post.avatar,42));if(!pg){avBtn.append(presenceDot(post.authorKey));avBtn.classList.add('has-presence');}avBtn.onclick=openAuthor;
 const who=make('div');
 const nameBtn=make('button',pg?pg.name:post.author,'author-name-btn');nameBtn.type='button';nameBtn.onclick=openAuthor;
 if(post.verified)nameBtn.append(verifiedBadge('Conta verificada'));
 if(post.page&&post.pageVisitorPost){const pLink=make('a','na página '+post.page.name,'post-community-badge');pLink.href='/paginas/?p='+encodeURIComponent(post.page.id);nameBtn.append(' ',pLink);}
 const metaLine=make('small');metaLine.title=fullDate(post.createdAt);
 if(post.origin==='legacy'&&!pKey.startsWith('id:'))metaLine.append(make('span','Acervo público'),' · ');
 const when=make('time',date(post.createdAt));when.dateTime=new Date(post.createdAt).toISOString();metaLine.append(when);
 if(post.editedAt)metaLine.append(' ',make('span','· editada'));
 if(post.audience==='private')metaLine.append(' ',make('span','· Somente eu'));else if(post.audience==='friends')metaLine.append(' ',make('span','· Amigos'));
 who.append(nameBtn);
 if(post.communityId&&post.communityName){
  const commLink=make('a','Comunidade · '+post.communityName,'post-community-badge');
  commLink.href='/grupos/?c='+encodeURIComponent(post.communityId);
  who.append(commLink);
 }
 who.append(metaLine);
 head.append(avBtn,who);
 if(pg)who.insertBefore(make('span','Página','post-community-badge'),metaLine);
 if(!pg&&!post.own&&post.authorKey){const follow=button(post.following?'Seguindo':'Seguir',()=>toggleFollow(post.authorKey),head);follow.classList.add('preview-follow');follow.setAttribute('aria-pressed',String(!!post.following));}
 card.append(head);
 const visualFirst=hasVisualPostMedia(post);
 appendPostBody(post,card,{skipText:visualFirst});
 if(post.repostOf){
  const orig=post.repostOf;const rep=make('div',undefined,'post-repost-card');
  const repHead=make('div',undefined,'post-repost-head');
  const origBtn=make('button','🔁 '+orig.author,'author-name-btn');origBtn.type='button';origBtn.onclick=()=>openProfile(orig.authorKey||`name:${orig.author}`,orig.author,orig.avatar||'');
  repHead.append(origBtn,make('small',date(orig.createdAt)));rep.append(repHead);
  appendPostBody(orig,rep);card.append(rep);
 }
 if(post.attachmentMissing)card.append(make('small','O anexo original ainda não foi recuperado.'));
 if(post.tupanScoreboard){
  const sb=post.tupanScoreboard;
  const sideCard=(p)=>{
   const box=make('div',undefined,'opy-tupan-sb-player'+(p.isWinner?' is-winner':''));
   const av=p.avatar?make('img',undefined,'opy-tupan-sb-avatar'):make('span',(p.name||'J').slice(0,1).toUpperCase(),'opy-tupan-sb-avatar opy-tupan-sb-fallback');
   if(p.avatar){av.src=p.avatar;av.alt=p.name||'Jogador';av.loading='lazy';}
   const nm=make('strong',p.name||'Jogador','opy-tupan-sb-name');
   const sd=make('small',p.side==='onca'?'🦜 Papagaio-Canindé':'🐒 Macacos','opy-tupan-sb-side');
   box.append(av,nm,sd);
   if(p.isWinner){const crown=make('span','🏆 Vencedor','opy-tupan-sb-win');box.append(crown);}
   return box;
  };
  const board=make('div',undefined,'opy-tupan-scoreboard');
  const head=make('div',undefined,'opy-tupan-sb-head');
  const headLeft=make('span');
  const tCover=make('img',undefined,'opy-tupan-sb-cover');tCover.src='/assets/opy/tupan-capa.jpg';tCover.alt='Tupan, Papagaio, Canindé';tCover.loading='lazy';
  headLeft.style.cssText='display:inline-flex;align-items:center;gap:8px';
  headLeft.append(tCover,make('span',`Tupan, Papagaio, Canindé · Sala #${sb.code||''}`));
  head.append(headLeft,make('span',sb.status==='finished'?'PLACAR FINAL':'AO VIVO','opy-tupan-sb-badge'+(sb.status==='finished'?'':' is-live')));
  const vsRow=make('div',undefined,'opy-tupan-sb-row');
  const mid=make('div',undefined,'opy-tupan-sb-mid');
  const scoreTxt=sb.status==='finished'?(sb.left?.isWinner?'1 × 0':(sb.right?.isWinner?'0 × 1':'FIM')):'VS';
  mid.append(make('div',scoreTxt,'opy-tupan-sb-score'),make('small',sb.reason||'','opy-tupan-sb-reason'));
  vsRow.append(sideCard(sb.left||{}),mid,sideCard(sb.right||{}));
  const foot=make('a',sb.status==='finished'?'🎮 Jogar Tupan no Etnias →':`🎮 Acompanhar partida #${sb.code||''} →`,'opy-tupan-sb-link');
  foot.href=sb.status==='finished'?'/jogos/':`/jogos/?sala=${encodeURIComponent(sb.code||'')}`;
  board.append(head,vsRow,foot);
  card.append(board);
 }
 if(post.turiawaraMatch){
  const tm=post.turiawaraMatch;
  const gCard=make('div',undefined,'opy-game-feed-card');
  const cov=make('img',undefined,'opy-game-feed-cover');cov.src='/assets/opy/turiawara-capa.jpg';cov.alt='TURIWARA';cov.loading='lazy';
  const body=make('div',undefined,'opy-game-feed-body');
  const hd=make('div',undefined,'opy-game-feed-head');
  const badge=make('span',tm.status==='playing'?'AO VIVO':'RECORDE · RANKING','opy-tupan-sb-badge'+(tm.status==='playing'?' is-live':''));
  hd.append(make('span','🏹 TURIWARA · Etnias'),badge);
  const rankTxt=tm.rankPos?` · Ranking: #${tm.rankPos}º`:'';
  const statsTxt=tm.status==='playing'
   ?`Jogando online agora!${tm.bestScore?` Recorde: ${tm.bestScore} pts (${tm.bestDistance||0} m)`:''}${rankTxt}`
   :`Distância: ${tm.distance||0} m · Pontos: ${tm.score||0} · Recorde: ${tm.bestScore||0} pts${rankTxt}`;
  const lnk=make('a','▶ Jogar TURIWARA →','opy-game-feed-link');lnk.href='/jogos/?jogo=turiawara';
  body.append(hd,make('div',statsTxt,'opy-game-feed-stats'),lnk);
  gCard.append(cov,body);
  card.append(gCard);
 }else if(typeof post.text==='string'&&post.text.includes('/jogos/?jogo=turiawara')&&!post.turiawaraMatch){
  const gCard=make('div',undefined,'opy-game-feed-card');
  const cov=make('img',undefined,'opy-game-feed-cover');cov.src='/assets/opy/turiawara-capa.jpg';cov.alt='TURIWARA';cov.loading='lazy';
  const body=make('div',undefined,'opy-game-feed-body');
  const hd=make('div',undefined,'opy-game-feed-head');
  hd.append(make('span','🏹 TURIWARA · Etnias'),make('span','JOGO','opy-tupan-sb-badge is-live'));
  const lnk=make('a','▶ Jogar TURIWARA →','opy-game-feed-link');lnk.href='/jogos/?jogo=turiawara';
  body.append(hd,make('div','Aventura indígena na Amazônia · Online e offline.','opy-game-feed-stats'),lnk);
  gCard.append(cov,body);
  card.append(gCard);
 }else if(typeof post.text==='string'&&(post.text.includes('/jogos/?sala=')||post.text.includes('tupan.179-66-136-125'))&&!post.tupanScoreboard){
  const mSala=post.text.match(/sala=([A-Za-z0-9]+)/);
  const gCard=make('div',undefined,'opy-game-feed-card');
  const cov=make('img',undefined,'opy-game-feed-cover');cov.src='/assets/opy/tupan-capa.jpg';cov.alt='Tupan, Papagaio, Canindé';cov.loading='lazy';
  const body=make('div',undefined,'opy-game-feed-body');
  const hd=make('div',undefined,'opy-game-feed-head');
  hd.append(make('span','🦜 Tupan, Papagaio, Canindé'),make('span','CONVITE','opy-tupan-sb-badge is-live'));
  const lnk=make('a','▶ Entrar na partida →','opy-game-feed-link');
  lnk.href=mSala?`/jogos/?sala=${encodeURIComponent(mSala[1])}`:'/jogos/';
  body.append(hd,make('div','Partida online de estratégia no Etnias.','opy-game-feed-stats'),lnk);
  gCard.append(cov,body);
  card.append(gCard);
 }
 if(post.poll){const poll=make('div',undefined,'post-poll');post.poll.options.forEach((option,i)=>{const b=button(option+' · '+post.poll.counts[i]+' voto(s)',()=>change({action:'vote',postId:post.id,option:i}),poll);b.setAttribute('aria-pressed',String(post.poll.voted===i));});card.append(poll);}
 const reacted=reactions.filter(([id])=>post.reactions[id]);
 const total=reacted.reduce((sum,[id])=>sum+post.reactions[id],0);
 const sharesCount=post.shares||0;
 const form=make('form',undefined,'preview-comment-form');form.hidden=!openCommentForms.has(post.id);form.id='comment-'+post.id;
 const input=make('input');input.required=true;input.maxLength=500;input.placeholder='Escreva um comentário…';input.setAttribute('aria-label','Seu comentário');input.dataset.mentions='';input.autocomplete='off';
 const charCount=make('small','0/500','comment-char-count');charCount.hidden=true;
 input.addEventListener('input',()=>{charCount.textContent=input.value.length+'/500';charCount.hidden=input.value.length<400;});
 // Campo no padrão das redes: pílula larga com o texto; emoji e enviar (seta) ficam dentro dela; enviar só acende com texto.
 const submit=make('button',undefined,'comment-send');submit.type='submit';submit.setAttribute('aria-label','Enviar comentário');submit.disabled=true;
 submit.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5z" fill="currentColor"/></svg>';
 input.addEventListener('input',()=>{submit.disabled=!input.value.trim();});
 const target=replyTargets.get(post.id);
 if(target){const chip=make('p',undefined,'comment-reply-chip');chip.append(make('span','Respondendo a '+target.author));const x=button('Cancelar',()=>{replyTargets.delete(post.id);render();},chip);x.className='comment-reply-cancel';x.setAttribute('aria-label','Cancelar resposta a '+target.author);form.append(chip);input.placeholder='Responder a '+target.author.split(' ')[0]+'…';}
 const emojiBtn=make('button',undefined,'comment-emoji-btn comment-sticker-btn');emojiBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 20v-5a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="9" cy="10" r="1.1" fill="currentColor"/><circle cx="14" cy="10" r="1.1" fill="currentColor"/></svg>';emojiBtn.type='button';emojiBtn.setAttribute('aria-label','Enviar figurinha');emojiBtn.title='Figurinhas';emojiBtn.setAttribute('aria-expanded','false');
 const emojiBox=make('div',undefined,'comment-emoji-picker');emojiBox.hidden=true;
 emojiBtn.onclick=()=>{emojiBox.hidden=!emojiBox.hidden;emojiBtn.setAttribute('aria-expanded',String(!emojiBox.hidden));if(!emojiBox.hidden)window.OpyStickers?.open(emojiBox,async st=>{emojiBox.hidden=true;emojiBtn.setAttribute('aria-expanded','false');try{openCommentForms.add(post.id);const replyTo=replyTargets.get(post.id)?.id;replyTargets.delete(post.id);await change({action:'comment',postId:post.id,text:'',stickerId:st.id,...(replyTo?{replyTo}:{})});}catch(err){showError(err.message);}});};
 // COMENT-003: foto no comentário/resposta, reduzida no aparelho antes de enviar (até ~900 KB).
 const photoBtn=make('label',undefined,'comment-emoji-btn comment-photo-btn');photoBtn.title='Enviar foto';photoBtn.setAttribute('aria-label','Enviar foto no comentário');photoBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.6" fill="currentColor"/><path d="M4 17l5-4 3 2 3-3 5 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
 const photoInput=make('input');photoInput.type='file';photoInput.accept='image/*';photoInput.hidden=true;photoBtn.append(photoInput);
 photoInput.onchange=async()=>{const f=photoInput.files[0];photoInput.value='';if(!f)return;try{const slot=await readCommentPhoto(f);openCommentForms.add(post.id);const replyTo=replyTargets.get(post.id)?.id;replyTargets.delete(post.id);await change({action:'comment',postId:post.id,text:input.value,media:{name:slot.name,data:slot.data},...(replyTo?{replyTo}:{})});input.value='';}catch(err){showError(err.message);}};
 const box=make('div',undefined,'comment-box');box.append(input,photoBtn,emojiBtn,submit);
 const quickBar=make('div',undefined,'comment-quick-emojis');quickBar.setAttribute('aria-label','Emojis rápidos');
 for(const qm of ['❤️','🙌','🔥','👏','😢','😍','😮','😂']){const qb=make('button',qm,'comment-quick-emoji');qb.type='button';qb.setAttribute('aria-label','Inserir '+qm);qb.onclick=()=>{insertEmoji(input,qm);submit.disabled=!input.value.trim();};quickBar.append(qb);}
 form.append(quickBar,box,charCount,emojiBox);
 form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{openCommentForms.add(post.id);const draft=input.value;const replyTo=replyTargets.get(post.id)?.id;if(replyTo)expandedReplies.add(replyTo);replyTargets.delete(post.id);try{await change({action:'comment',postId:post.id,text:draft,...(replyTo?{replyTo}:{})});}catch(error){if(replyTo)replyTargets.set(post.id,{id:replyTo,author:''});throw error;}const sent=document.getElementById('post-'+post.id)?.querySelector('.preview-comment-form input');if(sent){sent.value='';const cc=document.getElementById('post-'+post.id)?.querySelector('.comment-char-count');if(cc)cc.textContent='0/500';}}catch(err){showError(err.message);submit.disabled=false;}});
 const repostForm=make('form',undefined,'preview-repost-form');repostForm.hidden=true;
 const repostInput=make('input');repostInput.maxLength=1000;repostInput.placeholder='Adicione um comentário ao repostar (opcional)…';repostInput.setAttribute('aria-label','Comentário do repost');repostInput.dataset.mentions='';repostInput.autocomplete='off';
 const repostSubmit=make('button','Repostar agora','opy-primary');repostSubmit.type='submit';
 const shareUrl=location.origin+(post.audience==='public'?'/p/'+encodeURIComponent(post.id)+'/':'/#post-'+post.id);
 if(navigator.share){const shareNative=make('button','Enviar pelo celular…','preview-secondary');shareNative.type='button';shareNative.onclick=()=>navigator.share({title:post.author+' no Etnias',text:(post.text||'').slice(0,140),url:shareUrl}).catch(()=>{});repostForm.append(shareNative);}
 const copyLink=make('button','Copiar link','preview-secondary');copyLink.type='button';
 copyLink.onclick=async()=>{const url=shareUrl;try{await navigator.clipboard.writeText(url);copyLink.textContent='Link copiado ✓';setTimeout(()=>{copyLink.textContent='Copiar link';},1800);}catch{prompt('Link da publicação:',url);}};
 repostForm.append(repostInput,repostSubmit,copyLink);
 repostForm.addEventListener('submit',async e=>{e.preventDefault();repostSubmit.disabled=true;try{await change({action:'repost',postId:post.id,text:repostInput.value});repostInput.value='';repostForm.hidden=true;}catch(err){showError(err.message);}finally{repostSubmit.disabled=false;}});
 let summaryEl=null;
 if(total||sharesCount){
  const summary=make('div',undefined,'post-summary');
  const left=make('span');
  if(total){
   const who=(post.reactedBy||[]).slice(0,2).map((n,i)=>i===0?n.charAt(0).toLocaleUpperCase('pt-BR')+n.slice(1):n);const rest=total-who.length;
   const names=!who.length?String(total):rest>0?`${who.join(', ')} e mais ${rest}`:who.join(' e ');
   left.setAttribute('aria-label',total+(total===1?' curtida':' curtidas')+': '+reacted.map(([, ,label])=>label).join(', ')+(who.length?' · '+names:''));
   left.replaceChildren(...reacted.slice(0,3).map(([id,icon])=>{
    if(reactionUrls[id]||id==='like'){const m=make('span',undefined,'post-react-maraca');m.innerHTML=svg(id);return m;}
    return document.createTextNode(icon+' ');
   }),document.createTextNode(names));
  }
  if(total){left.classList.add('post-reactors-link');left.setAttribute('role','button');left.tabIndex=0;left.title='Ver curtidas';left.onclick=()=>openReactors(post);left.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openReactors(post);}};}
  summary.append(left);
  const right=make('div',undefined,'post-summary-right');
  if(sharesCount)right.append(make('span',sharesCount+(sharesCount===1?' compartilhamento':' compartilhamentos')));
  summary.append(right);summaryEl=summary;
 }
 const actions=make('div',undefined,'preview-post-actions');
 const reactWrap=make('div',undefined,'post-react');
 // Um toque/clique no maracá sempre curte ou desfaz na hora; parar o mouse (380 ms) ou segurar no celular (500 ms) abre as outras reações.
 const chosen=reactions.find(([id])=>id===post.reaction);
 let openTimer=0,closeTimer=0,holdTimer=0,touchStart=null;
 const clearReactTimers=()=>{clearTimeout(openTimer);clearTimeout(closeTimer);clearTimeout(holdTimer);};
 const triggerReact=next=>{
  clearReactTimers();reactWrap.classList.remove('is-open');
  reactSuppressTray.set(post.id,Date.now()+900);
  if(next)window.OpySounds?.play('feed_like');
  return optimistic(post,reactPatch(post,next),{action:'react',postId:post.id,reaction:next});
 };
 const fmtAct=n=>n>0?new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n).toLowerCase():'';
 const like=postAction(chosen?chosen[0]:'like-outline',total>0?fmtAct(total):'Curtir',()=>{
  if(like.dataset.held==='1'){like.dataset.held='';return;}
  return triggerReact(post.reaction?'':defaultMaracaId());
 },total>0);
 like.classList.add('post-react-main');if(chosen)like.classList.add('is-'+chosen[0]);else like.classList.add('is-like');
 like.setAttribute('aria-pressed',String(!!post.reaction));like.setAttribute('aria-haspopup','true');like.setAttribute('aria-label',chosen?chosen[2]:'Curtir');
 const tray=make('div',undefined,'post-react-tray');tray.setAttribute('role','group');tray.setAttribute('aria-label','Reações');
 let trayBuilt=false;
 const ensureTray=()=>{
  if(trayBuilt)return;trayBuilt=true;
  for(const [id,,label] of trayReactions){const icon=id;const choice=postAction(icon,'',()=>triggerReact(post.reaction===id?'':id));choice.classList.add('post-react-choice','is-'+id);choice.setAttribute('aria-label',label);choice.title=label;choice.setAttribute('aria-pressed',String(post.reaction===id));tray.append(choice);}
 };
 like.addEventListener('pointerdown',e=>{
  like.dataset.held='';clearTimeout(holdTimer);
  if(e.pointerType!=='touch')return;
  touchStart={x:e.clientX,y:e.clientY};
  holdTimer=setTimeout(()=>{ensureTray();like.dataset.held='1';reactWrap.classList.add('is-open');navigator.vibrate?.(10);},400);
 });
 like.addEventListener('pointermove',e=>{if(!touchStart)return;if(Math.hypot(e.clientX-touchStart.x,e.clientY-touchStart.y)>10){clearTimeout(holdTimer);touchStart=null;}});
 const endHold=()=>{clearTimeout(holdTimer);touchStart=null;};
 like.addEventListener('pointerup',endHold);like.addEventListener('pointercancel',endHold);like.addEventListener('contextmenu',event=>event.preventDefault());
 reactWrap.addEventListener('mouseenter',()=>{
  clearTimeout(closeTimer);
  if((reactSuppressTray.get(post.id)||0)>Date.now())return;
  clearTimeout(openTimer);
  openTimer=setTimeout(()=>{ensureTray();reactWrap.classList.add('is-open');},380);
 });
 reactWrap.addEventListener('focusin',()=>ensureTray());
 reactWrap.addEventListener('mouseleave',()=>{
  clearTimeout(openTimer);reactSuppressTray.delete(post.id);
  clearTimeout(closeTimer);
  closeTimer=setTimeout(()=>reactWrap.classList.remove('is-open'),260);
 });
 reactWrap.append(like,tray);
 const commentBtn=postAction('comment',post.comments.length>0?fmtAct(post.comments.length):'',()=>openCommentsSheet(post,communityContext),post.comments.length>0);
 commentBtn.setAttribute('aria-label','Comentar');commentBtn.setAttribute('aria-haspopup','dialog');
 const repostBtn=postAction('repost',sharesCount>0?fmtAct(sharesCount):'Repostar',()=>{repostForm.hidden=!repostForm.hidden;repostBtn.setAttribute('aria-expanded',String(!repostForm.hidden));if(!repostForm.hidden)repostInput.focus();},sharesCount>0);
 repostBtn.setAttribute('aria-label','Repostar');repostBtn.setAttribute('aria-expanded','false');
 const shareBtn=postAction('share','Compartilhar',async()=>{
  if(navigator.share){try{await navigator.share({title:post.author+' no Etnias',text:(post.text||'').slice(0,140),url:shareUrl});return;}catch{}}
  try{await navigator.clipboard.writeText(shareUrl);toast('Link copiado ✓');}catch{prompt('Link da publicação:',shareUrl);}
 });
 shareBtn.setAttribute('aria-label','Compartilhar');
 actions.append(reactWrap,commentBtn,repostBtn,shareBtn);
 card.append(actions,repostForm);
 if(visualFirst)renderPostCopy(post,card);
 if(summaryEl)card.append(summaryEl);
 // Salvar e ações da própria pessoa (e moderação) ficam no menu ⋯ no cabeçalho.
 const menuItems=[[post.saved?'Remover dos salvos':'Salvar publicação',()=>optimistic(post,{saved:!post.saved},{action:'save',postId:post.id})]];
 if(post.own){
  menuItems.push(['Editar',()=>{
   if(card.querySelector('.post-edit-form'))return;
   const f=make('form',undefined,'post-edit-form');const ta=make('textarea');ta.value=post.text||'';ta.maxLength=5000;ta.rows=4;ta.setAttribute('aria-label','Editar publicação');ta.dataset.mentions='';
   const save=make('button','Salvar','opy-primary');save.type='submit';const cancel=button('Cancelar',()=>f.remove(),f);f.prepend(ta);f.append(save);f.append(cancel);
   f.addEventListener('submit',async ev=>{ev.preventDefault();save.disabled=true;try{await change({action:'post_edit',postId:post.id,text:ta.value});}catch(err){showError(err.message);save.disabled=false;}});
   actions.before(f);ta.focus();
  }]);
  if(post.audience==='public'&&!post.communityId&&!post.live)menuItems.push(['Impulsionar publicação',()=>openBoostDialog(post)]);
  menuItems.push(['Excluir publicação',async()=>{if(!confirm('Excluir esta publicação?'))return;try{await change({action:'delete',postId:post.id});}catch(e){showError(e.message);}}]);
 }else{
  menuItems.push(['Denunciar publicação',()=>reportContent(post)]);
  if(state.me.role)menuItems.push(['Excluir publicação (moderação)',async()=>{const reason=prompt('Excluir esta publicação de '+post.author+'? Escreva o motivo (fica no histórico da moderação):');if(reason===null)return;try{await change({action:'delete',postId:post.id,reason});toast('Publicação excluída');}catch(e){showError(e.message);}}]);
 }
 if((communityContext?.canManage||communityContext?.myModPerms?.posts_pin)&&post.communityId===communityContext.id){const pinned=communityContext.pinnedPostId===post.id;menuItems.push([pinned?'Desafixar da comunidade':'Fixar na comunidade',async()=>{try{await change({action:'community_pin',communityId:communityContext.id,postId:pinned?'':post.id});}catch(e){showError(e.message);}}]);}
 if((communityContext?.canManage||communityContext?.myModPerms?.posts_hide)&&post.communityId===communityContext.id){menuItems.push([post.communityHidden?'Exibir publicação':'Ocultar na comunidade',async()=>{try{await change({action:'community_post_hide',communityId:communityContext.id,postId:post.id});}catch(e){showError(e.message);}}]);}
 if(!post.own&&(communityContext?.canManage||communityContext?.myModPerms?.posts_delete)&&post.communityId===communityContext.id){
  menuItems.push(['Remover da comunidade (moderação)',async()=>{if(!confirm('Remover esta publicação da comunidade?'))return;try{await change({action:'community_moderate_post',communityId:communityContext.id,postId:post.id});}catch(e){showError(e.message);}}]);
 }
 if(menuItems.length){
  const more=make('div',undefined,'post-more');const mb=make('button','⋯','post-more-btn');mb.type='button';mb.setAttribute('aria-label','Mais opções');mb.setAttribute('aria-haspopup','menu');mb.setAttribute('aria-expanded','false');
  const menu=make('div',undefined,'post-menu');menu.setAttribute('role','menu');menu.hidden=true;
  let menuBuilt=false;
  mb.onclick=e=>{
   e.stopPropagation();
   if(!menuBuilt){menuBuilt=true;for(const [label,fn] of menuItems){const it=make('button',label,'post-menu-item'+(/^(Excluir|Remover)/.test(label)?' is-danger':''));it.type='button';it.setAttribute('role','menuitem');it.onclick=()=>{closePostMenus();fn();};menu.append(it);}}
   const open=menu.hidden;closePostMenus();menu.hidden=!open;mb.setAttribute('aria-expanded',String(open));
  };
  more.append(mb,menu);head.append(more);
 }
 return card;
}
// Coluna direita (desktop): pessoas para conectar, próximos eventos das Páginas e trilhas de Saberes. Seção vazia fica escondida.
function paintRail(){
 const fill=(id,items,row)=>{const ul=$('#'+id);if(!ul)return;ul.closest('section').hidden=!items.length;ul.replaceChildren(...items.map(row));};
 const people=(state.directory||[]).filter(p=>!p.own&&!p.me&&p.key?.startsWith('id:')&&!p.following&&!['friends','outgoing'].includes(p.friendStatus)).slice(0,4);
 fill('rail-people',people,p=>{const li=make('li',undefined,'rail-item');const a=make('a',undefined,'rail-item-link');a.href='/perfil/?u='+encodeURIComponent(p.key);a.append(avatarNode(p.name,p.avatar,40));const info=make('span',undefined,'rail-item-info');info.append(make('strong',p.name),make('small',p.username?'@'+p.username:(p.povo||'')));a.append(info);li.append(a);
  const b=make('button','Conectar','rail-community-join');b.type='button';b.onclick=async()=>{b.disabled=true;try{await change({action:'friend',authorKey:p.key});toast('Pedido de amizade enviado para '+p.name+'.');}catch(e){b.disabled=false;showError(e.message);}};li.append(b);return li;});
 const day=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short'}),hour=new Intl.DateTimeFormat('pt-BR',{weekday:'short',hour:'2-digit',minute:'2-digit'});
 fill('rail-events',state.rail?.events||[],e=>{const li=make('li',undefined,'rail-item');const a=make('a',undefined,'rail-item-link');a.href=e.href;const d=new Date(e.startsAt);a.append(make('span',day.format(d).replace('.',''),'rail-date'));const info=make('span',undefined,'rail-item-info');info.append(make('strong',e.title),make('small',hour.format(d)+(e.place?' · '+e.place:' · '+e.page)));a.append(info);li.append(a);return li;});
 fill('rail-saberes',state.rail?.saberes||[],t=>{const li=make('li',undefined,'rail-item');const a=make('a',undefined,'rail-item-link');a.href='/saberes/?t='+encodeURIComponent(t.id);const img=make('span',undefined,'rail-thumb');if(t.cover)img.style.backgroundImage='url("'+t.cover+'")';a.append(img);const info=make('span',undefined,'rail-item-info');info.append(make('strong',t.title),make('small',(t.povo?t.povo+' · ':'')+plural(t.lessonsCount||0,'aula','aulas')));a.append(info);li.append(a);return li;});
}
function paintCommunity(){
 // Coluna lateral: comunidades por tema. Pessoas aparecem no contexto delas (comunidade, publicação, busca), não numa lista solta.
 const list=$('#community-people');if(!list)return;
 const all=Array.isArray(state.communities)?state.communities:[];
 const open=all.filter(c=>!c.joined).sort((a,b)=>Number(!!a.pending)-Number(!!b.pending)||(b.membersCount||0)-(a.membersCount||0)).slice(0,4);
 const joined=all.filter(c=>c.joined).slice(0,4);
 const row=c=>{
  const li=make('li',undefined,'rail-community');
  const link=make('a',undefined,'rail-community-link');link.href='/grupos/?c='+encodeURIComponent(c.id);
  link.append(make('span',(c.name||'C').slice(0,1).toLocaleUpperCase('pt-BR'),'rail-community-mark'));
  const info=make('span',undefined,'rail-community-info');
  const small=make('small',plural(c.membersCount||0,'participante','participantes'));if(c.visibility==='private')small.append(' · ',make('span','Privada'));info.append(make('strong',c.name),small);link.title=c.category?c.name+' · '+c.category:c.name;
  link.append(info);li.append(link);
  if(!c.joined){
   const join=make('button',c.pending?'Pedido enviado':c.visibility==='private'?'Pedir entrada':'Participar','rail-community-join');join.type='button';join.disabled=!!c.pending;
   join.onclick=async()=>{join.disabled=true;try{await joinCommunity(c);}catch(e){join.disabled=false;const st=$('#community-connection');if(st)st.textContent=e.message;}};
   li.append(join);
  }
  return li;
 };
 const items=[];
 if(open.length){items.push(make('li','Para participar','rail-community-group'));items.push(...open.map(row));}
 if(joined.length){items.push(make('li','Suas comunidades','rail-community-group'));items.push(...joined.map(row));}
 const more=make('li',undefined,'rail-community-more');const a=make('a','Ver todas as comunidades');a.href='/grupos/';more.append(a);items.push(more);
 list.replaceChildren(...items);
 const status=$('#community-connection');if(status)status.textContent=all.length?'':'Ainda não há comunidades. Crie a primeira em Grupos.';
}
const plain=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
const feedState=()=>feed;
// P\u00edlula "N novas publica\u00e7\u00f5es": aparece quando a atualiza\u00e7\u00e3o trouxe posts e a pessoa est\u00e1 rolada para baixo.
function paintNewPostsPill(fs){
 let pill=$('#opy-new-posts');const n=fs.pending?.length||0;
 if(!n){pill?.remove();return;}
 if(!pill){pill=make('button',undefined,'opy-new-posts');pill.id='opy-new-posts';pill.type='button';document.body.append(pill);pill.onclick=()=>{fs.posts=mergePage(fs.posts,fs.pending);fs.pending=[];window.scrollTo({top:0,behavior:'smooth'});render();};}
 pill.textContent='\u2191 '+plural(n,'nova publica\u00e7\u00e3o','novas publica\u00e7\u00f5es');
}
// "Pessoas para seguir": sugest\u00f5es com motivo (mesma comunidade, amizade em comum ou popular), entre as primeiras publica\u00e7\u00f5es.
function suggestionsRow(){
 const people=(state.directory||[]).filter(p=>p.suggested&&!p.own&&!p.following).slice(0,10);
 if(!people.length)return null;
 const sec=make('section',undefined,'opy-suggest');sec.setAttribute('aria-labelledby','opy-suggest-title');
 const head=make('div',undefined,'opy-suggest-head');const h=make('h2','Pessoas para seguir');h.id='opy-suggest-title';
 const close=make('button','\u2715','opy-suggest-close');close.type='button';close.setAttribute('aria-label','Fechar sugest\u00f5es por agora');close.onclick=()=>{suggestionsClosed=true;try{sessionStorage.setItem('opy_suggest_closed','1');}catch{}render();};
 head.append(h,close);
 const row=make('div',undefined,'opy-suggest-row');
 for(const p of people){
  const card=make('article',undefined,'opy-suggest-card');
  const who=make('button',undefined,'opy-suggest-who');who.type='button';who.onclick=()=>openProfile(p.key,p.name,p.avatar);
  who.append(avatarNode(p.name,p.avatar,64),make('strong',p.name),make('small',p.reason||''));
  card.append(who);
  const f=button('Seguir',()=>toggleFollow(p.key),card);f.className='opy-primary opy-suggest-follow';
  row.append(card);
 }
 sec.append(head,row);return sec;
}
// Publicação ou Momento aberto por link (/#post-<id>?comment=<cid> ou /#story-<id>): busca se necessário, rola até o item e abre os comentários quando aplicável.
async function openHashPost(){
 const h=location.hash||'';
 if(h.startsWith('#story-')){
  const sid=decodeURIComponent(h.slice(7));
  if(sid&&window.OpyStories)window.OpyStories.open(sid,{fromLink:true});
  return;
 }
 if(!h.startsWith('#post-')||!$('#preview-feed'))return;
 const raw=h.slice(6), qIdx=raw.indexOf('?');
 const id=decodeURIComponent(qIdx>=0?raw.slice(0,qIdx):raw);
 const qs=qIdx>=0?new URLSearchParams(raw.slice(qIdx+1)):null;
 const commentId=qs?.get('comment')||'';
 if(!id)return;
 const focusTarget=postObj=>{
  const el=document.getElementById('post-'+id);
  if(el){
   el.scrollIntoView({block:'center',behavior:'smooth'});
   el.classList.add('is-notif-target');
   setTimeout(()=>el.classList.remove('is-notif-target'),2400);
  }
  if(commentId&&postObj)openCommentsSheet(postObj,null,commentId);
 };
 const existing=findPost(id);
 if(existing&&document.getElementById('post-'+id)){focusTarget(existing);return;}
 try{
  const d=await apiGet({view:'posts',id});
  if(d.posts?.[0]){feed.pinned=d.posts[0];render();focusTarget(d.posts[0]);}
  else showError('Esta publicação não existe mais ou não está disponível para você.');
 }catch(e){showError(e.message);}
}
// Puxar para atualizar, s\u00f3 com toque e com a p\u00e1gina no topo.
function bindPullToRefresh(){
 if(!('ontouchstart' in window)||!$('#preview-feed'))return;
 let y0=0,pulling=false;
 const ind=make('div','Puxe para atualizar','opy-pull');ind.setAttribute('aria-hidden','true');document.body.append(ind);
 document.addEventListener('touchstart',e=>{pulling=window.scrollY<=0&&!busy&&!document.querySelector('dialog[open]');y0=e.touches[0].clientY;},{passive:true});
 document.addEventListener('touchmove',e=>{if(!pulling)return;const dy=e.touches[0].clientY-y0;if(dy<12){ind.classList.remove('is-on');return;}ind.classList.add('is-on');ind.style.setProperty('--pull',Math.min(80,dy*0.45)+'px');ind.textContent=dy>110?'Solte para atualizar':'Puxe para atualizar';},{passive:true});
 document.addEventListener('touchend',async e=>{if(!pulling)return;pulling=false;const dy=e.changedTouches[0].clientY-y0;if(dy>110){ind.textContent='Atualizando\u2026';ind.classList.add('is-busy');try{await refresh();toast('Feed atualizado');}finally{ind.classList.remove('is-busy','is-on');}}else ind.classList.remove('is-on');},{passive:true});
}
// Parâmetros do feed resolvidos no servidor; vazio = primeira página padrão, que já vem no snapshot.
function feedParams(saved){
 const p={};
 if(saved)p.feed='saved';else if(['following','discover','archive'].includes(view))p.feed=view;
 if(['photos','videos','audio','files','live','text','archive_audio'].includes(view))p.kind=view;
 if(view==='location')p.location=$('#feed-location-query')?.value||'';
 if(filter&&filter!=='all')p.origin=filter;
 return p;
}
async function loadMoreFeed(){
 const f=feedState();if(f.loading||!f.posts.length)return;f.loading=true;const key=f.key;const last=f.posts.at(-1);
 try{const d=await apiGet({view:'posts',...feedParams(document.body.dataset.previewRoute==='saved-posts'),before:last.createdAt,beforeId:last.id});if(f.key!==key)return;f.posts=mergePage(f.posts,d.posts);f.hasMore=d.hasMore;}
 finally{f.loading=false;}
 render();
}
// Comunicados da administração no topo do feed e atalho para o Centro de gestão de quem modera.
// Primeiros passos de quem chegou agora: some quando tudo está feito ou quando a pessoa fecha.
// Entra como primeiro cartão do feed (no lugar do esqueleto), para não empurrar a página quando os dados chegam.
function welcomeCard(){
 if(!state?.me)return null;
 const key='opy-welcome-closed-'+state.me.id;let closed=false;try{closed=localStorage.getItem(key)==='1';}catch{}
 const steps=[
  ['Coloque uma foto no perfil',!!state.me.avatar,'/perfil/'],
  ['Conte quem você é na apresentação',!!state.me.bio,'/perfil/'],
  ['Diga seu povo e sua região (opcional — só para sugerir pessoas e comunidades)',!!(state.me.povo||state.me.belonging),'/perfil/'],
  ['Entre em uma comunidade',communitiesList().some(c=>c.joined&&c.id!=='avaliacao-casa-opy'),'/grupos/'],
  ['Siga 3 pessoas',(state.directory||[]).filter(p=>p.following).length>=3,()=>$('[data-feed-view="news"]')?.click()],
  ['Faça sua primeira publicação',((state.directory||[]).find(p=>p.own)?.postsCount||0)>0||state.posts.some(p=>p.own),()=>{if(window.OpyComposer)window.OpyComposer.open('text');else{const t=$('#opy-compose textarea');t?.scrollIntoView({block:'center'});t?.focus();}}]
 ];
 const done=steps.filter(s=>s[1]).length;
 if(closed||done===steps.length)return null;
 const box=make('section',undefined,'opy-welcome');box.id='opy-welcome';box.setAttribute('aria-labelledby','opy-welcome-title');box.dataset.sig=done+'|'+steps.map(s=>Number(s[1])).join('');
 const head=make('div',undefined,'opy-welcome-head');const h=make('h2',`Boas-vindas ao Etnias, ${state.me.name.split(' ')[0]}`);h.id='opy-welcome-title';
 const close=make('button','✕','opy-welcome-close');close.type='button';close.setAttribute('aria-label','Fechar primeiros passos');close.onclick=()=>{try{localStorage.setItem(key,'1');}catch{}box.remove();};
 head.append(h,close);
 const bar=make('div',undefined,'opy-welcome-bar');bar.setAttribute('role','progressbar');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(steps.length));bar.setAttribute('aria-valuenow',String(done));bar.setAttribute('aria-label','Primeiros passos');const fill=make('span');fill.style.width=(done/steps.length*100)+'%';bar.append(fill);
 const list=make('ol',undefined,'opy-welcome-steps');
 for(const [label,ok,go] of steps){const li=make('li',undefined,ok?'is-done':'');const el=ok?make('span',label):typeof go==='string'?make('a',label):make('button',label);if(!ok){if(typeof go==='string')el.href=go;else{el.type='button';el.onclick=go;}}li.append(el);list.append(li);}
 box.replaceChildren(head,make('p','Aqui você encontra pessoas e comunidades dos povos indígenas. Nada é obrigatório: vá no seu ritmo.','opy-welcome-sub'),make('p',`${done} de ${steps.length} passos para aproveitar a rede.`,'opy-welcome-sub'),bar,list,make('p','No topo da tela: lupa = buscar · balão = mensagens · maracá = avisos e pedidos de amizade.','opy-welcome-legend'));
 return box;
}
function paintAnnouncements(){
 const staff=$('[data-opy-staff-links]');
 if(staff&&!staff.dataset.ready&&(state?.me?.role||state?.i18n?.translates?.length)){staff.dataset.ready='1';staff.hidden=false;const hr=make('hr');staff.append(hr);
  if(state.me.role){const a=make('a','Maloca dos Caciques');a.href='/admin/';a.setAttribute('role','menuitem');staff.append(a);}
  if(state.i18n?.translates?.length){const a=make('a','Traduções');a.href='/admin/#traducoes';a.setAttribute('role','menuitem');staff.append(a);}}
 const liveLink=$('[data-opy-live-link]');if(liveLink)liveLink.hidden=!state?.liveEnabled;
 for(const m of document.querySelectorAll('[data-opy-admin-link]'))m.hidden=!state?.me?.role;
 const feed=$('#preview-feed');if(!feed)return;
 let box=$('#opy-announcements');if(!box){box=make('div');box.id='opy-announcements';const host=$('.feed-chips')||feed;host.before(box);}
 box.replaceChildren(...(state.announcements||[]).map(a=>{const card=make('aside',undefined,'opy-announcement');card.setAttribute('aria-label','Comunicado');const body=make('div');body.append(make('strong',a.title),make('p',a.text));if(a.link){const l=make('a','Saiba mais');l.href=a.link;body.append(l);}const close=make('button','✕');close.type='button';close.setAttribute('aria-label','Fechar comunicado');close.onclick=()=>change({action:'announcement_dismiss',id:a.id}).catch(e=>showError(e.message));card.append(body,close);return card;}));
}
function profileKey(){
 if(document.body.dataset.previewRoute==='profile'){const u=new URLSearchParams(location.search).get('u');if(u)return u;}
 return state?.me?'id:'+state.me.id:'';
}
// Grade de fotos do perfil: tocar amplia (visualizador com navegação); a própria pessoa pode excluir cada foto, com confirmação.
function photoGrid(items,{manage=false}={}){
 const g=make('div',undefined,'pf-photos');const urls=items.map(i=>typeof i==='string'?i:i.url);
 items.forEach((it,i)=>{const item=typeof it==='string'?{url:it}:it;const cell=make('div',undefined,'pf-photo');const open=make('button',undefined,'pf-photo-open');open.type='button';open.setAttribute('aria-label','Ampliar foto '+(i+1)+' de '+items.length);
  const img=make('img');img.src=item.url;img.alt='Foto publicada';img.loading='lazy';open.append(img);open.onclick=()=>openLightbox(urls,i,item.author||'');cell.append(open);
  if(manage&&item.own&&item.postId){const del=make('button','Excluir','pf-photo-delete');del.type='button';del.setAttribute('aria-label','Excluir esta foto');del.onclick=async()=>{if(!confirm('Excluir esta foto? A publicação dela também sai do feed.'))return;del.disabled=true;try{await change({action:'delete',postId:item.postId});profileSignature='';renderProfile();}catch(e){showError(e.message);del.disabled=false;}};cell.append(del);}
  g.append(cell);});
 return g;
}
async function addProfilePhoto(input){
 let file=input.files[0];if(!file)return;
 try{file=await shrinkPhoto(file);if(file.size>2*1024*1024)throw Error('Escolha uma imagem de até 2 MB.');if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw Error('A foto precisa ser PNG, JPG, GIF ou WebP.');
  const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('Não foi possível ler a imagem.'));r.readAsDataURL(file);});
  await change({action:'publish',text:'',audience:'public',communityId:'',media:{name:file.name,data},file:null,location:''});profileData.key='';render();toast('Foto adicionada ao seu perfil.');}
 catch(e){showError(e.message);}finally{input.value='';}
}
function openProfileEdit(){const d=$('#profile-edit-dialog');if(d&&!d.open){window.OpyConexao?.renderProfilePhotosManager?.($('#profile-edit-photos-slot'));d.showModal();}}
let profileSignature='';
// Perfil no padrão de rede social: capa, foto, identidade, ações, abas e apresentação.
// Configurações da própria conta (missão "Conta e experiência", P2). Tudo o que muda aqui é aplicado no servidor;
// a acessibilidade (texto maior, menos movimento) é preferência do aparelho, aplicada antes da pintura por theme.js.
let settingsData=null,settingsLoading=false;
function prefGet(k,d){try{return localStorage.getItem(k)||d;}catch{return d;}}
// Barra inferior: cada botão tem nome acessível e dica (title) mesmo quando só o ícone aparece (Configurações > Aparência).
function labelBottomBar(){for(const a of all('.opy-bottom .opy-nav-item')){const label=(a.getAttribute('aria-label')||a.querySelector('span')?.textContent||'').trim();if(!label)continue;if(!a.hasAttribute('aria-label'))a.setAttribute('aria-label',label);a.title=label;}}
function applyA11y(){const r=document.documentElement;r.dataset.nav=prefGet('opy-nav','labels')==='icons'?'icons':'labels';labelBottomBar();r.dataset.text=prefGet('opy-text','normal');r.dataset.motion=prefGet('opy-motion','auto');{const v=prefGet('opy-saver','');r.dataset.saver=v==='on'||(v!=='off'&&navigator.connection?.saveData)?'on':'off';}}
let plansData=null,cartHubData=null,myPaymentsData=null,myDeliveriesData=null;
async function loadSettings(){settingsLoading=true;try{const [a,p,m,pay,deliv]=await Promise.all([apiGet({view:'account'}),apiGet({view:'plans'}),apiGet({view:'market_hub'}).catch(()=>null),apiGet({view:'my_payments'}).catch(()=>null),apiGet({view:'my_deliveries'}).catch(()=>null)]);settingsData=a;plansData=p;cartHubData=m;myPaymentsData=pay;myDeliveriesData=deliv;}catch(e){showError(e.message);}finally{settingsLoading=false;renderSettings();}}
async function accountChange(body,ok){try{const next=await change(body);if(next?.account)settingsData=next.account;if(next?.plans)plansData=next.plans;if(next?.payment&&window.OpyPayments?.openCheckout)window.OpyPayments.openCheckout(next.payment,{onUpdated:()=>loadSettings()});if(!next?.account&&!next?.plans)await loadSettings();if(ok)toast(ok);renderSettings();}catch(e){showError(e.message);}}
// Planos, verificação e impulsionamentos (P2/P3/P4): textos e formatos usados nas configurações e no diálogo de impulsionar.
const money=(cents,cur)=>{try{return new Intl.NumberFormat('pt-BR',{style:'currency',currency:cur||'BRL'}).format((cents||0)/100);}catch{return ((cents||0)/100).toFixed(2)+' '+(cur||'');}};
const dayBR=ts=>ts?new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium'}).format(new Date(ts)):'';
const STATUS_PT={ativo:'Ativo',aguardando_pagamento:'Aguardando pagamento',encerrado:'Encerrado',cancelado:'Cancelado',recusado:'Recusado',pendente:'Em análise',aprovado:'Aprovado',rejeitado:'Rejeitado'};
const BENEFIT_PT={ativo:'Disponível',bloqueado:'Indisponível na 2.0',pendente:'Em preparação',decisao:'Aguardando decisão',nao_se_aplica:'Não se aplica'};
function planCard(card,p){
 const c=card('Plano',undefined,'plano');const cur=p.current;
 const now=make('div',undefined,'set-plan-now');
 if(cur.id==='gratuito')now.append(make('strong','Conta gratuita'),make('small','Tudo o que a rede oferece hoje continua disponível sem custo.'));
 else{const chip=make('span',cur.nome,'pf-plan-chip');chip.style.setProperty('--plan',cur.cor||'#b84a27');now.append(chip);now.append(make('small',[cur.ativo?'Ativo':'Encerrado',cur.origem==='legado'?'herdado do Etnias 1.0':cur.origem==='teste'?'ativado em teste':'',cur.until?(cur.ativo?'válido até ':'terminou em ')+dayBR(cur.until):'vitalício'].filter(Boolean).join(' · ')));}
 c.append(now);
 const ben=make('ul',undefined,'set-benefits');for(const b of p.beneficios){const li=make('li');li.append(make('span',b.texto),make('small',BENEFIT_PT[b.estado]||b.estado,'is-'+b.estado));if(b.motivo)li.title=b.motivo;ben.append(li);}
 c.append(make('h3','Benefícios dos planos na 2.0'),ben);
 const list=make('div',undefined,'set-plans');
 for(const pl of p.planos){const box=make('div',undefined,'set-plan');box.style.setProperty('--plan',pl.cor);box.append(make('strong',pl.nome),make('small',(pl.impulsosPublicacoes?plural(pl.impulsosPublicacoes,'publicação impulsionada','publicações impulsionadas')+' ao mesmo tempo':'Sem impulsionamento de publicações')+' · '+(pl.periodo==='vitalicio'?'vitalício':'mensal')));
  if(p.contratacaoAberta){box.append(make('p',(pl.preco!=null?pl.moeda+' '+pl.preco:'')+(p.pagamentoTeste?' (ambiente de teste)':''),'set-plan-price'));const b=button('Contratar',()=>accountChange({action:'plan_request',planId:pl.id},'Pedido registrado. O plano é ativado quando o pagamento for confirmado.'),box);b.className='opy-primary';b.disabled=cur.ativo&&cur.id===pl.id||p.pedidos.some(r=>r.status==='aguardando_pagamento');}
  list.append(box);}
 c.append(make('h3','Planos do Etnias'),list);
 if(!p.contratacaoAberta)c.append(make('p','A contratação de planos está em definição: valores, moeda e forma de pagamento ainda vão ser aprovados. Nenhuma cobrança é feita pela rede neste momento.','set-desc'));
 if(p.pedidos.length){const ul=make('ul',undefined,'set-people');for(const r of p.pedidos){const li=make('li');const t=make('div');t.append(make('strong',r.nome+' · '+(STATUS_PT[r.status]||r.status)),make('small','Pedido em '+dayBR(r.createdAt)+(r.teste?' · teste':'')+(r.note?' · '+r.note:'')));li.append(t);if(r.status==='aguardando_pagamento'){const x=button('Cancelar pedido',()=>accountChange({action:'plan_request_cancel',requestId:r.id},'Pedido cancelado.'),li);x.className='preview-secondary';}ul.append(li);}c.append(make('h3','Seus pedidos'),ul);}
}
function verificationBlock(c,v){
 const vp=make('p',undefined,v.verificado?'set-verified':'set-desc');
 if(v.verificado)vp.append(verifiedBadge('Perfil verificado'),document.createTextNode(' Perfil verificado pela equipe do Etnias.'));
 else vp.textContent='Perfil ainda não verificado.';
 c.append(vp);
 c.append(make('p',v.celularVerificado?'✓ Celular verificado.':'Celular não verificado. A confirmação por SMS ainda não está disponível; seu número nunca aparece no perfil.','set-desc'));
 if(v.verificado)return;
 const last=v.pedidos[0];
 if(last?.status==='pendente'){const row=make('div',undefined,'set-actions');row.append(make('p','Pedido de verificação em análise desde '+dayBR(last.createdAt)+'.','set-desc'));const x=button('Cancelar pedido',()=>accountChange({action:'verification_cancel'},'Pedido cancelado.'),row);x.className='preview-secondary';c.append(row);return;}
 if(last?.status==='rejeitado')c.append(make('p','Seu último pedido não foi aprovado: '+last.motivo,'set-desc'));
 const f=make('form',undefined,'set-verify');const l1=make('label','Por que seu perfil deve ser verificado?');const ta=make('textarea');ta.rows=3;ta.maxLength=600;ta.required=true;ta.placeholder='Ex.: sou liderança, artista ou comunicador(a) do meu povo e…';l1.append(ta);
 const l2=make('label','Link que confirme quem você é (opcional)');const li=make('input');li.type='url';li.maxLength=300;li.placeholder='https://';l2.append(li);
 const send=make('button','Pedir verificação','opy-primary');send.type='submit';f.append(l1,l2,send);
 f.onsubmit=async e=>{e.preventDefault();send.disabled=true;await accountChange({action:'verification_request',message:ta.value,link:li.value},'Pedido enviado para análise.');send.disabled=false;};
 c.append(f);
}
function boostsCard(card,fin){
 const c=card('Impulsionamentos e histórico financeiro','Resultados vêm só do que aconteceu de verdade: pessoas que viram a publicação patrocinada e interagiram com ela.','impulsos');
 const t=fin.totais;const sum=make('div',undefined,'set-money');
 for(const [label,v] of [['Investido',t.investidoCents],['Aguardando pagamento',t.aguardandoCents],...(t.testeCents?[['Pagamentos de teste',t.testeCents]]:[])]){const b=make('div');b.append(make('small',label),make('strong',money(v,t.moeda)));sum.append(b);}
 c.append(sum);
 if(!fin.pagamentoOnline)c.append(make('p',fin.pagamentoTeste?'Ambiente de teste: a equipe pode confirmar pagamentos de teste para ativar campanhas.':'Pagamento online ainda não está disponível: campanhas ficam aguardando pagamento e não aparecem no feed até serem confirmadas.','set-desc'));
 if(!fin.items.length)c.append(make('p','Você ainda não impulsionou publicações. Use o menu ⋯ de uma publicação sua.','pf-empty'));
 const ul=make('ul',undefined,'set-boosts');
 for(const b of fin.items){const li=make('li');const top=make('div',undefined,'set-boost-top');top.append(make('strong',b.excerpt),make('span',STATUS_PT[b.status]||b.status,'set-status is-'+b.status));li.append(top);
  const meta=[b.kind==='plano'?'Crédito do plano':money(b.budgetCents,b.currency)+' · '+plural(b.days,'dia','dias'),b.startAt?'início '+dayBR(b.startAt):'pedido '+dayBR(b.createdAt),b.endAt?'fim '+dayBR(b.endAt):'',b.endReason,b.test?'teste':''].filter(Boolean).join(' · ');
  li.append(make('small',meta));
  const r=b.results;const res=make('div',undefined,'set-results');for(const [k,v] of [['Alcance',r.alcance],['Visualizações',r.visualizacoes],['Engajamento',r.engajamento]]){const x=make('span');x.append(make('strong',String(v)),make('small',k));res.append(x);}li.append(res);
  if(b.status==='aguardando_pagamento'||(b.status==='ativo'&&b.kind==='plano')){const x=button(b.status==='ativo'?'Encerrar':'Cancelar',()=>accountChange({action:'boost_cancel',boostId:b.id},'Impulsionamento encerrado.'),li);x.className='preview-secondary';}
  ul.append(li);}
 c.append(ul);
 c.append(make('p','Impulsionar páginas: '+fin.paginas.motivo,'set-desc'));
}
async function openBoostDialog(post){
 let p;try{p=await apiGet({view:'plans'});}catch(e){showError(e.message);return;}
 const dlg=make('dialog');dlg.className='opy-dialog live-dialog boost-dialog';dlg.setAttribute('aria-label','Impulsionar publicação');
 dlg.append(make('h2','Impulsionar publicação'),make('p',(post.text||'Publicação com mídia').slice(0,120),'chat-hint'));
 const used=p.finance.items.filter(b=>b.kind==='plano'&&b.status==='ativo').length;
 const running=p.finance.items.find(b=>b.postId===post.id&&['ativo','aguardando_pagamento'].includes(b.status));
 if(running){dlg.append(make('p','Esta publicação já está '+(running.status==='ativo'?'impulsionada':'com uma campanha aguardando pagamento')+'. Acompanhe ou encerre no histórico.','set-desc'));const row0=make('div',undefined,'adm-dialog-actions');const h0=make('a','Ver histórico e resultados','preview-text-link');h0.href='/configuracoes/#impulsos';const c0=make('button','Fechar','preview-secondary');c0.type='button';c0.onclick=()=>dlg.close();row0.append(h0,c0);dlg.append(row0);dlg.addEventListener('close',()=>dlg.remove());document.body.append(dlg);dlg.showModal();return;}
 const go=async body=>{try{await change({...body,postId:post.id});dlg.close();toast(body.mode==='plano'?'Publicação impulsionada.':'Campanha criada. Ela aparece no feed quando o pagamento for confirmado.');}catch(e){showError(e.message);}};
 if(p.current.ativo&&p.current.impulsosPublicacoes){const box=make('section',undefined,'boost-option');box.append(make('h3','Usar o seu plano '+p.current.nome),make('p',`Você usa ${used} de ${p.current.impulsosPublicacoes} publicações impulsionadas ao mesmo tempo. Fica no ar até você encerrar.`,'set-desc'));const b=button('Impulsionar com o plano',()=>go({action:'boost_create',mode:'plano'}),box);b.className='opy-primary';b.disabled=used>=p.current.impulsosPublicacoes;dlg.append(box);}
 const camp=make('form',undefined,'boost-option');camp.append(make('h3','Campanha patrocinada'));
 const cur=p.finance.totais.moeda;const l1=make('label','Orçamento ('+cur+')');const amount=make('input');amount.type='number';amount.min='1';amount.max='10000';amount.step='1';amount.required=true;amount.value='20';l1.append(amount);
 const l2=make('label','Duração');const sel=make('select');for(const d of p.finance.duracoes)sel.append(new Option(plural(d,'dia','dias'),String(d)));sel.value='7';l2.append(sel);
 camp.append(l1,l2,make('p',p.finance.pagamentoTeste?'Ambiente de teste: a campanha é ativada quando a equipe confirmar um pagamento de teste.':'O pagamento online ainda não está disponível. A campanha fica aguardando pagamento e só aparece no feed depois de confirmada. Nada é cobrado agora.','set-desc'));
 const send=make('button','Criar campanha','opy-primary');send.type='submit';camp.append(send);camp.onsubmit=e=>{e.preventDefault();go({action:'boost_create',mode:'campanha',budget:Number(amount.value),days:Number(sel.value)});};
 dlg.append(camp);const row=make('div',undefined,'adm-dialog-actions');const hist=make('a','Ver histórico e resultados','preview-text-link');hist.href='/configuracoes/#impulsos';const close=make('button','Fechar','preview-secondary');close.type='button';close.onclick=()=>dlg.close();row.append(hist,close);dlg.append(row);
 dlg.addEventListener('close',()=>dlg.remove());document.body.append(dlg);dlg.showModal();
}
function radioGroup(name,legend,options,value,onPick){
 const fs=make('fieldset',undefined,'set-radios');fs.append(make('legend',legend));
 for(const [v,label,hint] of options){const l=make('label',undefined,'pf-radio');const r=make('input');r.type='radio';r.name=name;r.value=v;r.checked=v===value;r.onchange=()=>onPick(v);const t=make('span',label);if(hint)t.append(make('small',hint));l.append(r,t);fs.append(l);}
 return fs;
}
function personRow(p,actionLabel,onAction){
 const li=make('li',undefined,'set-person');li.append(avatarNode(p.name,p.avatar,36));const who=make('a',p.name);who.href='/perfil/?u='+encodeURIComponent(p.key);if(p.username)who.append(make('small','@'+p.username));li.append(who);
 if(actionLabel){const b=button(actionLabel,()=>onAction(p),li);b.className='preview-secondary';b.setAttribute('aria-label',actionLabel+' '+p.name);}
 return li;
}
function peopleList(list,empty,actionLabel,onAction){const ul=make('ul',undefined,'set-people');if(!list.length)ul.append(make('li',empty,'pf-empty'));for(const p of list)ul.append(personRow(p,actionLabel,onAction));return ul;}
function confirmPasswordDialog(title,text,confirmLabel,onConfirm){
 const dlg=make('dialog');dlg.className='opy-dialog live-dialog';dlg.setAttribute('aria-label',title);
 const form=make('form');form.method='dialog';form.append(make('h2',title),make('p',text,'chat-hint'));
 const l=make('label','Sua senha atual');const inp=make('input');inp.type='password';inp.required=true;inp.autocomplete='current-password';l.append(inp);
 const status=make('p',undefined,'preview-feedback');status.setAttribute('role','status');
 const row=make('div',undefined,'adm-dialog-actions');const go=make('button',confirmLabel,'pf-danger');go.type='submit';const cancel=make('button','Cancelar','preview-secondary');cancel.type='button';cancel.onclick=()=>dlg.close();row.append(go,cancel);
 form.append(l,status,row);dlg.append(form);
 form.onsubmit=async e=>{e.preventDefault();go.disabled=true;try{await onConfirm(inp.value);}catch(err){status.textContent=err.message;go.disabled=false;}};
 dlg.addEventListener('close',()=>dlg.remove());document.body.append(dlg);dlg.showModal();inp.focus();
}
async function leaveAccount(action,password,message){
 const res=await api({action,password});if(!res?.signedOut)throw Error('Não foi possível concluir. Tente de novo.');
 try{const list=JSON.parse(localStorage.getItem('opy-accounts')||'[]').filter(a=>a.username!==state.me.username);localStorage.setItem('opy-accounts',JSON.stringify(list));}catch{}
 try{sessionStorage.setItem('opy-left',message);}catch{}
 location.replace('/entrar/');
}
function renderSettings(){
 const root=$('#profile-page');if(!root||!state)return;
 if(!settingsData){if(!settingsLoading)loadSettings();root.replaceChildren(make('p','Carregando configurações…','pf-loading'));return;}
 const d=settingsData;const page=make('div',undefined,'set-page');page.append(make('h1','Configurações'));
 {const nav=make('nav',undefined,'set-nav');nav.setAttribute('aria-label','Seções das configurações');
  for(const [id,label] of [['conta','Conta'],['privacidade','Privacidade'],['avisos','Avisos'],['seguranca','Segurança'],['idioma','Idioma e país'],['paginas','Minhas páginas'],['plano','Plano e verificação'],['pagamentos','Meus pagamentos'],['carrinho','Meu carrinho'],['aparencia','Aparência'],['dados','LGPD e dados'],['verificacao','Desativar / excluir']]){
   const a=make('a',label);a.href='#'+id;nav.append(a);
  }
  page.append(nav);
 }
 const card=(title,desc,id)=>{const c=make('section',undefined,'pf-card set-card');if(id)c.id=id;c.append(make('h2',title));if(desc)c.append(make('p',desc,'set-desc'));page.append(c);return c;};

 // Conta: @usuário (c662905) + E-mail e telefone internacional E.164 (Onda 1).
 const idc=card('Conta e contato','Seu @usuário, e-mail e telefone internacional usados para entrar e recuperar sua conta.','conta');
 {const info=state.usernameInfo||{};const inp=make('input');inp.value=state.me.username||'';inp.maxLength=25;inp.autocomplete='off';inp.autocapitalize='none';inp.spellcheck=false;inp.setAttribute('aria-label','Novo @');inp.id='set-username';
  const hint=make('p',undefined,'set-username-hint');hint.setAttribute('role','status');hint.setAttribute('aria-live','polite');
  const save=make('button','Trocar @','opy-primary');save.type='button';save.disabled=true;
  const row=make('div',undefined,'set-username-row');row.append(make('span','@','set-username-at'),inp,save);idc.append(make('h3','Seu @'),row,hint);
  if(!info.canChange){hint.textContent='Você já trocou o @ há pouco. A próxima troca é possível em '+new Date(info.nextChangeAt).toLocaleDateString('pt-BR')+'.';inp.disabled=true;}
  let timer=0,seq=0;inp.addEventListener('input',()=>{save.disabled=true;clearTimeout(timer);const v=inp.value.trim().replace(/^@+/,'');if(!v||v===state.me.username){hint.textContent='';return;}hint.textContent='Verificando…';hint.dataset.state='wait';
   timer=setTimeout(async()=>{const me=++seq;try{const r=await apiGet({view:'username_check',u:v});if(me!==seq)return;hint.textContent=r.ok?'@'+r.username+' está disponível.':r.reason;hint.dataset.state=r.ok?'ok':'bad';save.disabled=!(r.ok&&info.canChange);}catch(e){if(me===seq){hint.textContent=e.message;hint.dataset.state='bad';}}},350);});
  save.onclick=async()=>{const v=inp.value.trim().replace(/^@+/,'');if(!confirm('Trocar seu @ para @'+v.toLowerCase()+'? Você só poderá trocar de novo daqui a 15 dias.'))return;save.disabled=true;try{await change({action:'username_change',username:v});toast('Seu @ agora é @'+v.toLowerCase()+'.');settingsData=null;render();}catch(e){showError(e.message);}};
  if(info.history?.length){const h=make('p','Já usados: '+info.history.map(x=>'@'+x.username).join(', '),'set-desc');idc.append(h);}
  if(d.contact){
   const cf=make('form',undefined,'set-form');
   cf.append(make('h3','E-mail e telefone (WhatsApp)'));
   const cSel=make('select');for(const c of (d.countries||[{code:'BR',name:'Brasil',dial:'+55',flag:'🇧🇷'}])){const o=new Option((c.flag?c.flag+' ':'')+c.name+(c.dial?' ('+c.dial+')':''),c.code);o.selected=c.code===(d.contact.country||'BR');cSel.append(o);}
   const lCo=make('label','País');lCo.append(cSel);
   const em=make('input');em.type='email';em.maxLength=80;em.value=d.contact.email||'';em.placeholder='nome@exemplo.com';const lEm=make('label','E-mail');lEm.append(em);
   const ph=make('input');ph.type='tel';ph.maxLength=24;ph.value=d.contact.phone||'';ph.placeholder='+55 11 90000-0000';const lPh=make('label','Telefone / WhatsApp');lPh.append(ph);
   const pw=make('input');pw.type='password';pw.minLength=8;pw.maxLength=72;pw.required=true;pw.autocomplete='current-password';pw.placeholder='Confirme sua senha atual';const lPw=make('label','Senha atual para confirmar');lPw.append(pw);
   const sb=make('button','Salvar contato','opy-primary');sb.type='submit';
   cf.append(lCo,lEm,lPh,lPw,sb);
   cf.onsubmit=async e=>{e.preventDefault();sb.disabled=true;try{await accountChange({action:'contact_update',country:cSel.value,email:em.value.trim(),phone:ph.value.trim(),password:pw.value},'Contato atualizado.');pw.value='';}catch(err){showError(err.message);}finally{sb.disabled=false;}};
   idc.append(cf);
  }
 }
 // Localização opcional: só cidade e UF, com seu consentimento.
 const loc=card('Localização','Opcional. Mostra apenas sua cidade e UF no perfil. Pedimos a localização ao navegador só quando você tocar no botão e não guardamos o ponto exato.','localizacao');
 {const cur=make('p',state.me.location?'No perfil: '+state.me.location:'Nada aparece no perfil agora.','set-desc');cur.setAttribute('role','status');
  const use=make('button','Usar minha localização','preview-secondary');use.type='button';use.onclick=async()=>{
   if(!navigator.geolocation){showError('Este navegador não oferece localização. Digite o local ao publicar.');return;}
   use.disabled=true;cur.textContent='Pedindo a localização ao navegador…';
   navigator.geolocation.getCurrentPosition(async pos=>{try{const g=await apiGet({view:'geo',lat:pos.coords.latitude.toFixed(2),lon:pos.coords.longitude.toFixed(2)});
     if(!confirm('Mostrar “'+g.city+(g.uf?', '+g.uf:'')+'” no seu perfil? Para achar a cidade, o Etnias envia sua posição aproximada (2 casas decimais) a um serviço de mapas (OpenStreetMap/Nominatim); ela não fica guardada. Você pode apagar a cidade quando quiser nas Configurações.'))return;await change({action:'location_set',city:g.city,uf:g.uf,consent:true});toast('Localização atualizada.');}catch(e){showError(e.message);}finally{use.disabled=false;}},err=>{use.disabled=false;cur.textContent=err.code===1?'Permissão negada. Você pode liberar a localização nas configurações do navegador.':'Não foi possível obter sua localização agora.';},{enableHighAccuracy:false,timeout:12000,maximumAge:600000});
  };
  const rm=make('button','Remover do perfil','preview-secondary');rm.type='button';rm.onclick=async()=>{try{await change({action:'location_clear'});toast('Localização removida.');}catch(e){showError(e.message);}};
  const actions=make('div',undefined,'set-actions');actions.append(use,rm);loc.append(cur,actions);
 }
 const priv=card('Privacidade','Vale para todo mundo, inclusive na busca e no feed.','privacidade');
 priv.append(radioGroup('set-profile','Quem pode ver seu perfil e suas publicações',[['public','Todas as pessoas da rede'],['friends','Só amizades','Quem não é amizade vê só seu nome, foto e apresentação.']],d.privacy.profile,v=>accountChange({action:'privacy_update',profile:v},'Privacidade atualizada.')));
 priv.append(radioGroup('set-messages','Quem pode mandar mensagem',[['everyone','Todas as pessoas da rede'],['friends','Só amizades']],d.privacy.messages,v=>accountChange({action:'privacy_update',messages:v},'Privacidade atualizada.')));
 const pv=(k,label,opts)=>priv.append(radioGroup('set-'+k,label,opts,d.privacy[k],v=>accountChange({action:'privacy_update',[k]:v},'Privacidade atualizada.')));
 pv('comments','Quem pode comentar nas suas publicações',[['everyone','Todas as pessoas da rede'],['friends','Só amizades'],['off','Ninguém']]);
 pv('stories','Quem pode ver seus stories',[['everyone','Todas as pessoas da rede'],['friends','Só amizades']]);
 pv('storyReplies','Quem pode reagir e responder aos seus stories',[['everyone','Todas as pessoas da rede'],['friends','Só amizades'],['off','Ninguém']]);
 pv('follows','Quem pode seguir você',[['open','Qualquer pessoa, sem aprovação'],['approve','Eu aprovo cada pedido','Quem pedir aparece em Seguidores até você aceitar ou recusar.']]);
 const nt=card('Avisos','Escolha o que aparece no Maracá e no celular. Avisos de segurança e convites de comunidade sempre chegam.','avisos');
 {const f=make('fieldset',undefined,'set-checks');f.append(make('legend','Receber avisos de'));
  const cats=[['platform','Comunicados do Etnias'],['comments','Comentários'],['replies','Respostas aos comentários'],['reactions','Reações às publicações'],['mentions','Menções'],['follows','Novos seguidores'],['friends','Pedidos de amizade'],['stories','Reações aos Momentos'],['live_invites','Convites para lives'],['lives','Avisos de lives']];
  for(const [k,l] of cats){
   const lab=make('label');const c=make('input');c.type='checkbox';c.checked=d.notifyPrefs?.[k]!==false;c.onchange=()=>accountChange({action:'notify_prefs',prefs:{[k]:c.checked}},'Avisos atualizados.');lab.append(c,document.createTextNode(' '+l));f.append(lab);}
  const bulk=make('div',undefined,'set-actions');
  const setAll=(val,msg)=>{const prefs=Object.fromEntries(cats.map(([k])=>[k,val]));return accountChange({action:'notify_prefs',prefs},msg);};
  const bAll=button('Ativar todas',()=>setAll(true,'Todas as notificações ativadas.'),bulk);bAll.className='preview-secondary';
  const bOpt=button('Desativar opcionais',()=>setAll(false,'Notificações opcionais desativadas.'),bulk);bOpt.className='preview-secondary';
  const bDef=button('Restaurar padrão',()=>setAll(true,'Configurações padrão restauradas.'),bulk);bDef.className='preview-secondary';
  nt.append(f,bulk);
  if('serviceWorker' in navigator&&'PushManager' in window){
   if(state.pushPublicKey)nt.append(pushCard());
   else nt.append(make('p','Avisos push no aparelho ainda aguardam a ativação das chaves VAPID neste servidor.','set-desc'));
  }}
 const sess=card('Segurança','Troque a senha, ative a verificação em duas etapas e saia de aparelhos que você não reconhece ou não usa mais.','seguranca');
 const pwRow=make('div',undefined,'set-actions');const pw0=button('Alterar senha',()=>openPasswordDialog(false),pwRow);pw0.className='preview-secondary';
 {const tf=d.twoFactor||{};const b=button(tf.enabled?'Desligar duas etapas':'Ligar verificação em duas etapas',async()=>{if(!tf.enabled)return openTwoFactor();const pw=prompt('Para desligar, digite sua senha:');if(!pw)return;const c=prompt('E o código atual do app autenticador:');if(!c)return;accountChange({action:'totp_disable',password:pw,code:c},'Verificação em duas etapas desligada.');},pwRow);b.className=tf.enabled?'preview-secondary':'opy-primary';
  if(tf.enabled){
   const regen=button('Novos códigos reserva',()=>confirmPasswordDialog('Gerar novos códigos reserva','Os códigos reserva antigos deixam de valer imediatamente.','Gerar novos códigos',async pw=>{const r=await api({action:'totp_recovery_regenerate',password:pw});if(r.account)settingsData=r.account;renderSettings();if(r.totp?.backupCodes?.length){const dlg=make('dialog',undefined,'opy-dialog live-dialog');dlg.append(make('h2','Novos códigos reserva'),make('p','Guarde em local seguro; cada código funciona uma única vez.','set-desc'));const ulc=make('ul',undefined,'twofa-backup');r.totp.backupCodes.forEach(c=>ulc.append(make('li',c)));const cl=make('button','Fechar','opy-primary');cl.type='button';cl.onclick=()=>dlg.close();dlg.append(ulc,cl);dlg.addEventListener('close',()=>dlg.remove());document.body.append(dlg);dlg.showModal();}}),pwRow);regen.className='preview-secondary';
   sess.append(make('p','Duas etapas ligadas: ao entrar, pedimos o código do app autenticador. Códigos reserva restantes: '+tf.backupLeft+'.','set-desc'));
  }}
 sess.append(pwRow);
 if(d.securityLog?.length){
  sess.append(make('h3','Registro recente de segurança'));
  const sl=make('ul',undefined,'set-sec-log');
  for(const ev of d.securityLog){const li=make('li');li.append(make('span',ev.detail||ev.event),make('small',new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(ev.at))));sl.append(li);}
  sess.append(sl);
 }
 sess.append(make('h3','Aparelhos conectados'));
 const ul=make('ul',undefined,'set-sessions');
 for(const x of d.sessions){const li=make('li');const info=make('div');info.append(make('strong',x.device+(x.current?' (este aparelho)':'')));if(x.createdAt)info.append(make('small','Entrou em '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(x.createdAt))));li.append(info);
  if(!x.current){const b=button('Sair deste aparelho',()=>accountChange({action:'session_revoke',sessionId:x.id},'O aparelho saiu da conta.'),li);b.className='preview-secondary';}
  ul.append(li);}
 sess.append(ul);
 if(d.sessions.length>1){const all=button('Sair de todos os outros aparelhos',()=>{if(confirm('Sair de todos os outros aparelhos? Só este continua conectado.'))accountChange({action:'sessions_revoke_others'},'Os outros aparelhos saíram da conta.');},sess);all.className='preview-secondary';}

 // Idioma, país e línguas (IDIOMA-001)
 const langCard=card('Idioma e país','Escolha o idioma da interface (com suporte a traduções comunitárias) e informe seu país e línguas faladas.','idioma');
 {const slot=make('div',undefined,'set-lang-slot');langCard.append(slot);
  const lf=make('form',undefined,'set-form');
  const lcSel=make('select');for(const c of (d.countries||[{code:'BR',name:'Brasil',dial:'+55',flag:'🇧🇷'}])){const o=new Option((c.flag?c.flag+' ':'')+c.name,c.code);o.selected=c.code===(d.languages?.country||'BR');lcSel.append(o);}
  const l1=make('label','País de origem ou residência');l1.append(lcSel);
  const pLang=make('input');pLang.maxLength=60;pLang.value=d.languages?.primaryLanguage||'';pLang.placeholder='Ex.: Português, Guarani, Nheengatu, Espanhol';const l2=make('label','Idioma principal');l2.append(pLang);
  const oLang=make('input');oLang.maxLength=160;oLang.value=(d.languages?.otherLanguages||[]).join(', ');oLang.placeholder='Separados por vírgula (ex.: Inglês, Guarani)';const l3=make('label','Outros idiomas');l3.append(oLang);
  const sb=make('button','Salvar preferências de idioma','opy-primary');sb.type='submit';
  lf.append(l1,l2,l3,sb);
  lf.onsubmit=async e=>{e.preventDefault();sb.disabled=true;try{await accountChange({action:'language_prefs_update',country:lcSel.value,primaryLanguage:pLang.value.trim(),otherLanguages:oLang.value},'Preferências de idioma salvas.');}catch(err){showError(err.message);}finally{sb.disabled=false;}};
  langCard.append(lf);
 }

 // Minhas páginas administradas (PERFIL-002 + pages.mjs)
 const pgCard=card('Minhas páginas','Páginas de organizações, coletivos e projetos que você cria, administra ou modera.','paginas');
 {const list=d.managedPages||[];
  if(!list.length){pgCard.append(make('p','Você ainda não administra nenhuma página.','set-desc'));}
  else{
   const grid=make('div',undefined,'set-pages-grid');
   for(const p of list){
    const a=make('a',undefined,'set-page-tile');a.href='/paginas/?p='+encodeURIComponent(p.id);
    a.append(avatarNode(p.name,p.avatar,40));
    const t=make('div');t.append(make('strong',p.name),make('small',`${p.roleLabel}${p.category?' · '+p.category:''} · ${p.followers} seguidor(es)`));
    a.append(t);grid.append(a);
   }
   pgCard.append(grid);
  }
  const acts=make('div',undefined,'set-actions');
  const goP=make('a','Abrir gerenciamento de páginas','preview-secondary');goP.href='/paginas/';acts.append(goP);
  pgCard.append(acts);
 }

 const fol=card('Seguidores','Quem segue você vê suas publicações no feed de "Seguindo".');
 if(d.followRequests?.length){fol.append(make('h3','Pedidos para seguir'));const ul=make('ul',undefined,'set-people');for(const p of d.followRequests){const li=personRow(p,'Aceitar',x=>accountChange({action:'follow_request_accept',key:x.key},x.name+' agora segue você.'));li.querySelector('button').className='opy-primary';const no=button('Recusar',()=>accountChange({action:'follow_request_decline',key:p.key},'Pedido recusado. A pessoa não é avisada.'),li);no.className='preview-secondary';no.setAttribute('aria-label','Recusar '+p.name);ul.append(li);}
  fol.append(ul,make('h3','Seguidores'));}
 fol.append(peopleList(d.followers,'Ninguém segue você ainda.','Remover',p=>{if(confirm('Remover '+p.name+' dos seus seguidores? A pessoa não é avisada.'))accountChange({action:'follower_remove',key:p.key},'Seguidor removido.');}));
 const fing=card('Seguindo');
 fing.append(peopleList(d.following,'Você ainda não segue ninguém.','Deixar de seguir',p=>accountChange({action:'follow',authorKey:p.key},'Você deixou de seguir '+p.name+'.')));
 const blk=card('Pessoas bloqueadas','Quem está bloqueado não vê seu perfil nem suas publicações, não manda mensagem e não pede amizade. A pessoa não é avisada.');
 blk.append(peopleList(d.blocked,'Você não bloqueou ninguém.','Desbloquear',p=>accountChange({action:'block_set',key:p.key,blocked:false},p.name+' foi desbloqueado(a).')));
 const mut=card('Pessoas silenciadas','Quem você silenciou some do seu feed, mas continua podendo ver seu perfil e falar com você. A pessoa não é avisada.');
 mut.append(peopleList(d.muted||[],'Você não silenciou ninguém.','Reativar',p=>accountChange({action:'mute_set',key:p.key,muted:false},p.name+' voltou ao seu feed.')));
 const look=card('Aparência','Preferência deste aparelho. Identidade oficial Pantone Black 4 C & 729 C nos modos Dia e Noite.','aparencia');
 look.append(radioGroup('set-nav','Barra inferior (celular)',[['labels','Ícones com nome'],['icons','Só ícones']],prefGet('opy-nav','labels'),v=>{try{localStorage.setItem('opy-nav',v);}catch{}applyA11y();}));
 look.append(radioGroup('set-theme','Tema',[['light','Dia (modo claro)'],['dark','Noite (modo escuro)']],document.documentElement.dataset.theme==='dark'?'dark':'light',v=>applyTheme(v)));
 look.append(radioGroup('set-opening','Vídeo de abertura ao abrir o Etnias',[['on','Ativado · tocar ao abrir'],['off','Desativado']],prefGet('opy-opening','on'),v=>{try{localStorage.setItem('opy-opening',v);}catch{}toast(v==='on'?'Animação de abertura ativada.':'Animação de abertura desativada.');}));
 const vids=card('MOMENTOS','Salvo na sua conta, vale em qualquer aparelho.');
 vids.append(
  radioGroup('set-autoplay','Reprodução automática no feed',[['off','Não ativar · tocar só quando eu clicar (recomendado)'],['on','Ativar · tocar automaticamente, sem som']],state.me.videoAutoplay==='on'?'on':'off',v=>{change({action:'video_prefs',autoplay:v}).then(()=>toast('Preferência do MOMENTOS salva.')).catch(e=>showError(e.message));}),
  radioGroup('set-vquality','Qualidade preferida dos momentos',[['saver','Economia de dados (360p)'],['auto','Automático (recomendado)'],['hd','Alta qualidade (1080p)']],state.me.videoQuality||'auto',v=>{change({action:'video_prefs',quality:v}).then(()=>toast('Qualidade do MOMENTOS salva.')).catch(e=>showError(e.message));})
 );
 const saver=card('Economia de dados','Preferência deste aparelho. Ajuda quando a internet é lenta ou o pacote de dados é pequeno.');
 saver.append(radioGroup('set-saver','Modo economia de dados',[['off','Normal'],['on','Economia de dados','Vídeos só carregam quando você toca, sem reprodução automática, e o Etnias consulta novidades com menos frequência.']],document.documentElement.dataset.saver==='on'?'on':'off',v=>{try{localStorage.setItem('opy-saver',v);}catch{}applyA11y();toast(v==='on'?'Economia de dados ligada.':'Economia de dados desligada.');}));
 const a11y=card('Acessibilidade','Preferências deste aparelho.');
 a11y.append(radioGroup('set-text','Tamanho do texto',[['normal','Normal'],['large','Grande']],prefGet('opy-text','normal'),v=>{try{localStorage.setItem('opy-text',v);}catch{}applyA11y();}));
 a11y.append(radioGroup('set-motion','Animações',[['auto','Seguir o aparelho'],['reduce','Reduzir movimento']],prefGet('opy-motion','auto'),v=>{try{localStorage.setItem('opy-motion',v);}catch{}applyA11y();}));
 if(plansData){planCard(card,plansData);boostsCard(card,plansData.finance);}
 {
  const payCard=card('Meus pagamentos e histórico financeiro','Acompanhe cobranças Pix, envie comprovantes privados, consulte confirmações e acompanhe repasses em todos os módulos do Etnias.','pagamentos');
  const payHost=make('div');
  payCard.append(payHost);
  if(window.OpyPayments?.renderUserHistory)window.OpyPayments.renderUserHistory(payHost,myPaymentsData,{onReload:()=>loadSettings()});
  else payHost.append(make('p','Carregando histórico financeiro…','pf-empty'));
 }
 {
  const delCard=card('Meus pedidos · Minhas entregas','Acompanhe fretes, transportadoras, códigos de rastreamento e movimentações das suas compras dentro do Etnias.','entregas');
  const delHost=make('div');
  delCard.append(delHost);
  if(window.OpyShipping?.renderBuyerDeliveries)window.OpyShipping.renderBuyerDeliveries(delHost,myDeliveriesData?.deliveries||[],{onReload:()=>loadSettings()});
  else delHost.append(make('p','Carregando entregas…','pf-empty'));
 }
 {
  const cCard=card('Meu carrinho no Mercado','Produtos adicionados ao seu carrinho nas lojas do Etnias.','carrinho');
  const cart=cartHubData?.cart||[];
  if(!cart.length){
   cCard.append(make('p','Seu carrinho está vazio no momento.','pf-empty'));
  }else{
   let totalCents=0;
   const ul=make('ul',undefined,'set-benefits');
   for(const item of cart){
    totalCents+=item.lineCents||0;
    const li=make('li');
    li.append(make('span',`${item.qty}x ${item.product?.title||'Produto'} (${item.product?.storeName||item.product?.sellerName||'Loja'})`),make('strong',item.lineFormatted||''));
    ul.append(li);
   }
   cCard.append(ul,make('p','Subtotal do carrinho: '+money(totalCents,'BRL'),'set-plan-price'));
  }
  const acts=make('div',undefined,'set-actions');
  const goCart=make('a',cart.length?'Abrir carrinho e finalizar compra →':'Explorar produtos no Mercado →','opy-primary');
  goCart.href=cart.length?'/mercado/?tab=carrinho':'/mercado/';
  acts.append(goCart);
  cCard.append(acts);
 }
 // LGPD: acessar e levar os dados, retirar consentimentos, confirmar o contato de recuperação e ler os textos legais.
 const lgpd=card('Seus dados e privacidade (LGPD)','Você pode ver, baixar e apagar o que o Etnias guarda sobre você, e retirar consentimentos quando quiser.','dados');
 {const links=make('p',undefined,'set-desc');const a1=make('a','Política de Privacidade'),a2=make('a','Termos de Uso');a1.href='/privacidade/';a2.href='/termos/';links.append('Leia a ',a1,' e os ',a2,'.');lgpd.append(links);
  const row=make('div',undefined,'set-actions');
  const exp=button('Baixar meus dados',async()=>{exp.disabled=true;try{const r=await api({action:'data_export'});const blob=new Blob([JSON.stringify(r.export,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=make('a');a.href=url;a.download='etnias-meus-dados.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);toast('Seus dados foram baixados.');}catch(e){showError(e.message);}exp.disabled=false;},row);exp.className='preview-secondary';
  if(state.me.consent?.sensitive){const b=button('Retirar consentimento de povo e pertencimento',()=>{if(confirm('Seu povo e pertencimento serão apagados do perfil. Você pode informar de novo depois, se quiser. Continuar?'))accountChange({action:'consent_update',sensitive:false},'Povo e pertencimento apagados do perfil.');},row);b.className='preview-secondary';}
  if(state.me.location){const b=button('Apagar minha cidade do perfil',()=>accountChange({action:'consent_update',location:false},'Cidade apagada do perfil.'),row);b.className='preview-secondary';}
  lgpd.append(row);
  if(d.contact?.masked){const p=make('p',undefined,'set-desc');p.textContent='Contato para recuperar a senha: '+d.contact.masked+(d.contact.verified?' (confirmado)':' (ainda não confirmado)');lgpd.append(p);
   if(!d.contact.verified){if(d.recoveryAvailable){const r2=make('div',undefined,'set-actions');const b=button('Confirmar este contato por código',async()=>{try{await api({action:'contact_verify_request'});const code=prompt('Digite o código de 6 dígitos que enviamos.');if(code){await api({action:'contact_verify_confirm',code:code.trim()});toast('Contato confirmado.');await loadSettings();renderSettings();}}catch(e){showError(e.message);}},r2);b.className='preview-secondary';lgpd.append(r2);}else lgpd.append(make('p','O envio de códigos ainda não está ligado; sem o contato confirmado a recuperação é feita pela equipe.','set-desc'));}}}
 const acc=card('Verificação e conta',undefined,'verificacao');
 if(plansData)verificationBlock(acc,plansData.verificacao);else{const vp=make('p',undefined,'set-desc');if(d.verified)vp.append(verifiedBadge('Conta verificada'),document.createTextNode(' Conta verificada pela equipe do Etnias.'));else vp.textContent='Perfil ainda não verificado.';acc.append(vp);}
 const row=make('div',undefined,'set-actions');
 const off=button('Desativar conta',()=>confirmPasswordDialog('Desativar conta','Seu perfil, suas publicações e seus comentários somem da rede até você entrar de novo. Nada é apagado. Todos os aparelhos saem.','Desativar',p=>leaveAccount('account_deactivate',p,'Sua conta foi desativada. Para voltar, é só entrar de novo.')),row);off.className='preview-secondary';
 const del=button('Excluir conta',()=>confirmPasswordDialog('Excluir conta','A conta fica desativada agora e é apagada de vez depois de '+d.deletionGraceDays+' dias: perfil, publicações, comentários, mensagens e arquivos. Não dá para desfazer depois do prazo. Se mudar de ideia, entre de novo antes do prazo e confirme o cancelamento. Cópias de segurança são substituídas em até 14 dias.','Pedir exclusão',p=>leaveAccount('account_delete_request',p,'Pedido de exclusão registrado. Se mudar de ideia, entre de novo em até '+d.deletionGraceDays+' dias e confirme o cancelamento.')),row);del.className='pf-danger';
 acc.append(row);
 window.OpyConexao?.renderSettingsBlocks?.(page,d,{card,accountChange,showError,toast,openProfile});
 root.replaceChildren(page);
 window.OpyI18n?.mountPickers?.();
 // Vindo do menu pessoal (Privacidade, Segurança, Verificação): leva à seção pedida uma vez.
 const target=location.hash.slice(1);if(target&&!renderSettings.scrolled){const el=document.getElementById(target);if(el){renderSettings.scrolled=true;el.scrollIntoView({block:'start'});el.querySelector('input,button')?.focus({preventScroll:true});}}
}
function renderProfile(){
 if(document.body.dataset.previewRoute==='setting')return renderSettings();
 const root=$('#profile-page');if(!root||!state)return;
 const key=profileKey();if(!key)return;
 const own=key==='id:'+state.me.id;
 if(profileData.key!==key){profileData.key=key;profileData.person=null;profileData.communities=null;profileData.blog=null;profileData.posts=[];profileData.hasMore=false;profileData.loading=true;profileSignature='';
  const profileReq=profilePrefetch&&profilePrefetch.key===key&&!profilePrefetch.used?(profilePrefetch.used=true,profilePrefetch.req):apiGet({view:'profile',key});
  profileReq.then(d=>{if(profileData.key!==key)return;profileData.person=d.person;profileData.communities=d.communities||null;profileData.blog=d.blog||null;profileData.posts=d.posts;profileData.hasMore=d.hasMore;profileData.loading=false;renderProfile();}).catch(e=>{profileData.loading=false;root.replaceChildren(emptyState(e.status===404?'Pessoa não encontrada':'Não foi possível carregar o perfil',e.status===404?'Este perfil não existe ou não está disponível.':e.message,[['Voltar ao feed','/']]));});
  return;
 }
 if(profileData.loading&&!profileData.person)return;
 const base=profileData.person||personByKey(key);
 const person=own?{...base,name:state.me.name,username:state.me.username,bio:state.me.bio,affiliation:state.me.affiliation,pronouns:state.me.pronouns,belonging:state.me.belonging,povo:state.me.povo,avatar:state.me.avatar,cover:state.me.cover,photos:state.me.photos||base?.photos||[],conexao:state.me.conexao||base?.conexao||{},location:state.me.location??base?.location??'',profileVisits:state.me.profileVisits??base?.profileVisits??0,joinedAt:state.me.joinedAt,own:true}:base;
 const posts=profileData.posts;
 const photoItems=posts.flatMap(p=>[p.media?.kind==='image'?p.media.url:'',p.image||''].filter(Boolean).map(url=>({url,postId:p.id,own:p.own,author:p.author})));const photos=photoItems.map(i=>i.url);
 const comms=own?(state.communities||[]).filter(c=>c.joined):(profileData.communities||(state.communities||[]).filter(c=>(c.members||[]).some(m=>m.key===key)));
 const ea=$('#profile-edit-avatar');if(ea)ea.replaceChildren(avatarNode(state.me.name,state.me.avatar,72));
 const ec=$('#profile-edit-cover');if(ec){ec.replaceChildren();if(state.me.cover){const im=make('img');im.src=state.me.cover;im.alt='';ec.append(im);}}
 const signature=JSON.stringify([person,posts.map(p=>[p.id,p.reaction,p.reactions,p.comments?.length,p.comments?.map(c=>[c.id,c.likes,c.liked,c.text]),p.saved,p.editedAt,expandedComments.has(p.id),replyTargets.has(p.id),openCommentForms.has(p.id)]),comms.map(c=>c.id),profileData.blog?.id,profileTab,profileData.hasMore]);
 if(signature===profileSignature)return;profileSignature=signature;
 document.title=person.name+' · Etnias';
 const cover=make('div',undefined,'pf-cover');
 if(person.cover){const img=make('img');img.src=person.cover;img.alt='Capa de '+person.name;cover.append(img);}
 if(own){const b=button('Editar capa',()=>$('#profile-cover-input').click(),cover);b.className='pf-cover-btn';}
 const head=make('div',undefined,'pf-head');
 const av=make('div',undefined,'pf-avatar');av.append(avatarNode(person.name,person.avatar,168));
 if(own){const b=button('',()=>$('#profile-avatar-input').click(),av);b.className='pf-avatar-btn';b.setAttribute('aria-label','Trocar foto do perfil');b.title='Trocar foto do perfil';}
 const id=make('div',undefined,'pf-id');const h1=make('h1',person.name);if(person.verified)h1.append(' ',verifiedBadge('Conta verificada'));if(person.plan){const chip=make('span',person.plan.nome,'pf-plan-chip');chip.style.setProperty('--plan',person.plan.cor);chip.title='Plano '+person.plan.nome;h1.append(' ',chip);}if(own&&state.me?.guardiaoRole?.canModerate&&state.me.guardiaoRole.role!=='admin_geral'){const gChip=make('span',(state.me.guardiaoRole.role==='lideranca'?'Liderança':'Moderador')+(state.me.guardiaoRole.povoNome?' · '+state.me.guardiaoRole.povoNome:''),'pf-plan-chip');gChip.style.setProperty('--plan','#1d4d32');h1.append(' ',gChip);}id.append(h1);
 const blockPerson=!own&&key.startsWith('id:')?async()=>{if(!confirm('Bloquear '+person.name+'? Vocês deixam de se ver na rede, a amizade e o seguir são desfeitos. A pessoa não é avisada. Dá para desbloquear em Configurações.'))return;try{await change({action:'block_set',key,blocked:true});toast(person.name+' foi bloqueado(a).');location.href='/';}catch(e){showError(e.message);}}:null;
 const actions=make('div',undefined,'pf-actions');
 if(own){const e=button('Editar perfil',openProfileEdit,actions);e.className='pf-pill pf-pill-brown';if(state.me?.guardiaoRole?.canModerate){const gBtn=make('a','Painel do Guardião','pf-pill pf-pill-green');gBtn.href='/admin/#guardiao';gBtn.title='Acessar curadoria e auditoria do Guardião da Floresta';actions.append(gBtn);}}
 else{
  window.OpyConexao?.recordVisitOnce?.(key);
  const liveOn=(state.lives||[]).find(l=>l.authorKey===key);if(liveOn){const w=button('Assistir ao vivo',()=>openLiveViewer({id:liveOn.postId,author:person.name,avatar:person.avatar,live:{format:liveOn.format}}),actions);w.className='pf-pill pf-pill-live live-profile-btn';}
  const f=button(person.following?'Seguindo':person.followRequested?'Pedido enviado':'Seguir',()=>toggleFollow(key),actions);f.className='pf-pill pf-pill-green';f.setAttribute('aria-pressed',String(!!person.following));
  if(key.startsWith('id:')){
   const m=button('Mensagem',()=>openPrivateChat(key),actions);m.className='pf-pill pf-pill-brown';
   const fr=button(friendLabel(person.friendStatus),()=>change({action:'friend',authorKey:key}),actions);fr.className='pf-pill pf-pill-line';fr.setAttribute('aria-pressed',String(person.friendStatus==='friends'));
  }
 }
 window.OpyConexao?.renderProfileActions?.(person,own,actions);
 const info=button('',()=>{profileTab='about';renderProfile();$('.pf-tabs')?.scrollIntoView({block:'nearest'});},actions);info.className='pf-info';info.setAttribute('aria-label','Ver informações do perfil');info.title='Sobre';
 id.append(actions);
 // Linha do modelo: "● online | @usuario" (online/disponibilidade na foto e ao lado do identificador).
 const pres=person.presence||state?.presence?.[key]||(own?(state.me.availability||'online'):(person.online?'online':''));
 const presTxt=PRESENCE_LABEL[pres]||(person.online?'Online':'');
 const handle=[person.username?'@'+person.username:(key.startsWith('name:')?'Pessoa do acervo Etnias':''),person.pronouns,person.affiliation].filter(Boolean).join(' · ');
 const meta=make('p',undefined,'pf-meta');
 if(presTxt){const stSlug=pres==='busy'?'is-busy':pres==='dnd'?'is-dnd':'is-online';meta.append(make('span',presTxt.toLocaleLowerCase('pt-BR'),'pf-online '+stSlug));if(handle)meta.append(make('span','|','pf-sep'));av.classList.add(stSlug);}
 if(handle)meta.append(make('span',handle,'pf-handle'));
 const counts=make('p',undefined,'pf-counts');
 const compact=new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1});
 const count=(v,one,many)=>{const w=make('span',undefined,'pf-count');w.append(make('strong',compact.format(v||0)),make('small',(v||0)===1?one:many));return w;};
 counts.append(count(person.followersCount,'Seguidor','Seguidores'),count(person.followingCount,'Seguindo','Seguindo'),count(person.postsCount??posts.length,'Postagem','Postagens'));
 head.append(av,id);
 const tabIcons={
  posts:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></svg>',
  about:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 10v6M12 7.5h.01"/></svg>',
  photos:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.5"/><path d="m4 17 5-4 3 2.5 3-3 5 4.5"/></svg>',
  communities:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  agenda:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>',
  profissional:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/></svg>'
 };
 if(!own&&(profileTab==='agenda'||profileTab==='profissional'))profileTab='posts';
 const profTabList=[['posts','Publicações'],['about','Sobre'],['photos','Fotos'],['communities','Comunidades'],...(own?[['agenda','Agenda'],['profissional','Profissional']]:[])];
 const tabs=make('nav',undefined,'pf-tabs'+(profTabList.length>=6?' is-6':profTabList.length===5?' is-5':''));tabs.setAttribute('aria-label','Seções do perfil');
 for(const [k,label] of profTabList){
  const b=button('',()=>{profileTab=k;if(k==='agenda')history.replaceState(null,'','#agenda');else if(k==='profissional')history.replaceState(null,'','#profissional');else if(location.hash==='#agenda'||location.hash==='#profissional')history.replaceState(null,'','#');renderProfile();},tabs);b.className='pf-tab';b.setAttribute('aria-pressed',String(profileTab===k));b.setAttribute('aria-label',label);b.title=label;
  b.innerHTML=(tabIcons[k]||'')+`<span class="pf-tab-lbl">${label}</span>`;
 }
 const top=make('section',undefined,'pf-top');
 const bioStrip=person.bio?make('p',undefined,'pf-bio pf-top-bio'):null;
 if(bioStrip)bioStrip.append(linkified(person.bio,{}));
 top.append(cover,head,...(meta.childNodes.length?[meta]:[]),...(bioStrip?[bioStrip]:[]),counts,tabs);
 const side=make('aside',undefined,'pf-side');
 const intro=make('section',undefined,'pf-card pf-side-intro');intro.append(make('h2','Apresentação'));
 if(person.bio){const bp=make('p',undefined,'pf-bio');bp.append(linkified(person.bio,{}));intro.append(bp);}else intro.append(make('p',own?'Conte quem você é e como participa da rede. Toque em Editar perfil.':'Ainda sem apresentação.','pf-empty'));
 const facts=make('ul',undefined,'pf-facts');
 if(person.pronouns)facts.append(make('li','Pronomes: '+person.pronouns));
 if(person.affiliation)facts.append(make('li',person.affiliation));
 if(person.joinedAt)facts.append(make('li','Na rede desde '+new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(new Date(person.joinedAt))));
 facts.append(make('li',comms.length+(comms.length===1?' comunidade':' comunidades')));
 window.OpyConexao?.renderProfileSide?.(null,person,own,facts);
 intro.append(facts);side.append(intro);
 window.OpyConexao?.renderProfileSide?.(side,person,own,null);
 const pagesCard=window.OpyPages?.profileCard?.(key,own);if(pagesCard)side.append(pagesCard);
 if(profileData.blog){const bc=make('section',undefined,'pf-card');bc.append(make('h2','Blog pessoal'));const ba=make('a',undefined,'pf-blog-link');ba.href='/blogs/?b='+encodeURIComponent(profileData.blog.slug||profileData.blog.id);ba.append(make('strong',profileData.blog.title),make('small',`${plural(profileData.blog.articlesCount||0,'artigo','artigos')} · ${plural(profileData.blog.followersCount||0,'seguidor','seguidores')}`));bc.append(ba);side.append(bc);}
 if(photos.length){const pc=make('section',undefined,'pf-card pf-side-photos');const h=make('div',undefined,'pf-card-head');h.append(make('h2','Fotos'));const more=button('Ver todas',()=>{profileTab='photos';renderProfile();},h);more.className='pf-link';pc.append(h,photoGrid(photoItems.slice(0,9)));side.append(pc);}
 const main=make('div',undefined,'pf-main');
 if(profileTab==='posts'){
  main.append(...posts.map(p=>renderPost(p)));
  if(!posts.length)main.append(make('p',own?'Você ainda não publicou. Sua primeira publicação aparece aqui.':'Nenhuma publicação visível para você.','pf-card pf-empty'));
  if(profileData.hasMore){const more=button('Ver publicações anteriores',async()=>{const last=posts.at(-1);const d=await apiGet({view:'profile',key,before:last.createdAt,beforeId:last.id});if(profileData.key!==key)return;profileData.posts=mergePage(profileData.posts,d.posts);profileData.hasMore=d.hasMore;profileSignature='';renderProfile();},main);more.className='feed-more';}
 }else if(profileTab==='about'){
  const c=make('section',undefined,'pf-card');c.append(make('h2','Sobre'));const dl=make('dl',undefined,'pf-about');
  const row=(t,v)=>{if(v)dl.append(make('dt',t),make('dd',v));};
  row('Nome',person.name);row('Usuário',person.username?'@'+person.username:'');row('Pertencimento',person.belonging==='indigena'?'Indígena'+(person.povo?' · '+person.povo:''):person.belonging==='nao_indigena'?'Não indígena':'');row('Pronomes',person.pronouns);row('Povo, território ou organização',person.affiliation);row('Apresentação',person.bio);
  row('Na rede desde',person.joinedAt?new Intl.DateTimeFormat('pt-BR',{dateStyle:'long'}).format(new Date(person.joinedAt)):'');
  row('Amizades',person.friendsCount?String(person.friendsCount):'');
  c.append(dl);if(!own&&key.startsWith('id:')){const isMuted=(state.me.muted||[]).includes(key);const mu=button(isMuted?'Reativar no feed':'Silenciar',async()=>{try{await change({action:'mute_set',key,muted:!isMuted});toast(isMuted?person.name+' voltou ao seu feed.':person.name+' foi silenciado(a). Some do feed, sem avisar.');renderProfile();}catch(e){showError(e.message);}},c);mu.className='preview-secondary pf-block';}if(blockPerson){const bl=button('Bloquear',blockPerson,c);bl.className='preview-secondary pf-block';}main.append(c);
  if(profileData.professional){const pr=profileData.professional;const pc=make('section',undefined,'pf-card');pc.append(make('h2','Perfil Profissional'));const pdl=make('dl',undefined,'pf-about');const prow=(t,v)=>{if(v)pdl.append(make('dt',t),make('dd',v));};prow('Atuação',pr.headline);prow('Área',pr.area);prow('Localização',pr.location);prow('Competências',(pr.skills||[]).join(', '));prow('Disponibilidade',pr.openToWork?'Disponível para oportunidades':'');pc.append(pdl);if(pr.cvUrl){const cv=make('a','📄 Ver currículo (PDF)','preview-secondary');cv.href=pr.cvUrl;cv.target='_blank';pc.append(cv);}main.append(pc);}
 }else if(profileTab==='photos'){
  const c=make('section',undefined,'pf-card');const head=make('div',undefined,'pf-card-head');head.append(make('h2','Fotos'));
  if(own){const lab=make('label','Adicionar foto','preview-secondary pf-file');const inp=make('input');inp.type='file';inp.accept='image/jpeg,image/png,image/webp,image/gif';inp.hidden=true;inp.onchange=()=>addProfilePhoto(inp);lab.append(inp);head.append(lab);}
  c.append(head,photos.length?photoGrid(photoItems,{manage:own}):make('p',own?'Você ainda não publicou fotos. Toque em "Adicionar foto".':'Nenhuma foto publicada.','pf-empty'));main.append(c);
 }else if(profileTab==='agenda'&&own){
  const agSlot=make('div',undefined,'pf-tab-slot');
  if(window.OpyEvents?.renderMyAgenda)window.OpyEvents.renderMyAgenda(agSlot);
  else{const c=make('section',undefined,'pf-card');c.append(emptyState('Agenda carregando…','Abra a página de Eventos para gerenciar sua agenda.',[['Ir para Eventos','/eventos/']]));agSlot.append(c);}
  main.append(agSlot);
 }else if(profileTab==='profissional'&&own){
  const pSlot=make('div',undefined,'pf-tab-slot');
  if(window.OpyJobs?.renderProfessionalPortal)window.OpyJobs.renderProfessionalPortal(pSlot);
  else{const c=make('section',undefined,'pf-card');c.append(emptyState('Portal profissional carregando…','Abra a página de Empregos para gerenciar seu currículo e candidaturas.',[['Ir para Empregos','/empregos/']]));pSlot.append(c);}
  main.append(pSlot);
 }else{
  const c=make('section',undefined,'pf-card');c.append(make('h2','Comunidades'));
  if(!comms.length)c.append(make('p',own?'Você ainda não participa de comunidades.':'Nenhuma comunidade pública.','pf-empty'));
  const ul=make('ul',undefined,'pf-comms');for(const cm of comms){const li=make('li');const a=make('a',cm.name);a.href='/grupos/?c='+encodeURIComponent(cm.id);li.append(a,make('small',[cm.category,(cm.membersCount||0)+' participantes'].filter(Boolean).join(' · ')));ul.append(li);}c.append(ul);main.append(c);
 }
 if(person.locked){const lock=make('section',undefined,'pf-card pf-locked');lock.append(make('h2','Perfil visível só para amizades'),make('p',person.name+' mostra publicações, fotos e comunidades só para amizades. Peça amizade para ver.','pf-empty'));root.replaceChildren(top,lock);return;}
 const body=make('div',undefined,'pf-body');body.dataset.pfTab=profileTab;body.append(side,main);
 root.replaceChildren(top,body);
}
function openProfile(key){
 if(!key)return;
 location.href=state?.me&&key==='id:'+state.me.id?'/conta/':'/perfil/?u='+encodeURIComponent(key);
}
async function uploadProfileMedia(kind,input){
 let file=input.files[0];if(!file)return;const st=$('#profile-edit-status');
 try{
  file=await shrinkPhoto(file);
  if(file.size>2*1024*1024)throw Error('Escolha uma imagem de até 2 MB.');
  const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('Não foi possível ler a imagem.'));r.readAsDataURL(file);});
  if(st)st.textContent='Enviando imagem…';
  await change({action:'profile_media',kind,media:{name:file.name,data}});
  if(st)st.textContent=kind==='avatar'?'Foto do perfil atualizada.':'Capa atualizada.';
 }catch(e){if(st)st.textContent=e.message;showError(e.message);}
 finally{input.value='';}
}
function openPrivateChat(key){
 if(!key?.startsWith('id:')){showError('Esta pessoa aparece no acervo e ainda não tem conta nesta prévia.');return;}
 location.href='/chat/?p='+encodeURIComponent(key);
}
function renderDockChat(){
 const dock=$('#chat-dock');if(!dock||dock.hidden||!dockChatKey||!state)return;
 const person=personByKey(dockChatKey);
 $('#chat-dock-avatar')?.replaceChildren(avatarNode(person.name,person.avatar,32));
 $('#chat-dock-name').textContent=person.name;
 $('#chat-dock-who').onclick=()=>openProfile(person.key,person.name,person.avatar);
 const myKey=`id:${state.me.id}`;
 const thread=(state.dms||[]).filter(m=>(m.fromKey===myKey&&m.toKey===dockChatKey)||(m.fromKey===dockChatKey&&m.toKey===myKey));
 const log=$('#chat-dock-log');
 if(log){
  log.replaceChildren(...thread.map(m=>{
   const mine=m.fromKey===myKey;
   const bubble=make('div',undefined,'chat-bubble'+(mine?' is-mine':''));
   bubble.append(make('strong',mine?'Você':m.fromName),make('p',m.text),make('small',date(m.createdAt)));
   return bubble;
  }));
  if(!thread.length)log.append(make('p',`Envie a primeira mensagem privada para ${person.name}.`,'chat-empty'));
  log.scrollTop=log.scrollHeight;
 }
}
let communityCategory='', communitySearch='', activeCommunityId=new URLSearchParams(location.search).get('c')||'', activeCommunityTab='feed', communityDialogAction=null;
function openCommunityDialog(title, submitLabel, buildBody, onSubmit){
 const dlg=$('#community-dialog');if(!dlg)return;
 $('#community-dialog-title').textContent=title;
 $('#community-dialog-submit').textContent=submitLabel;
 const err=$('#community-dialog-error');err.hidden=true;err.textContent='';
 const body=$('#community-dialog-body');body.replaceChildren();
 buildBody(body);
 communityDialogAction=onSubmit;
 if(!dlg.open)dlg.showModal();
}
// Pedido de entrada: se a comunidade privada tem perguntas, abre o formulário de respostas antes de enviar.
function joinCommunity(c){
 const qs=c.entryQuestions||[];
 if(c.joined||c.pending||c.requested||!qs.length)return change({action:c.joined?'community_leave':'community_join',communityId:c.id});
 if(!$('#community-dialog')){location.href='/grupos/?c='+encodeURIComponent(c.id);return Promise.resolve();}
 openCommunityDialog('Pedir entrada em '+c.name,'Enviar pedido',body=>{
  body.append(make('p','A coordenação lê suas respostas antes de aprovar a entrada.','community-dialog-hint'));
  qs.forEach((q,i)=>{const l=make('label',q);const t=make('textarea');t.name='answer'+i;t.required=true;t.maxLength=500;t.rows=2;l.append(t);body.append(l);});
 },form=>change({action:'community_join',communityId:c.id,answers:qs.map((_,i)=>form.elements['answer'+i].value)}));
 return Promise.resolve();
}
// Até 3 perguntas de entrada, visíveis só quando a comunidade é privada.
function entryQuestionFields(select,values){
 const box=make('fieldset',undefined,'community-entry-questions');
 box.append(make('legend','Perguntas de entrada (opcional)'),make('small','Quem pedir entrada responde antes do pedido chegar à coordenação.'));
 for(let i=0;i<3;i++){const l=make('label','Pergunta '+(i+1));const inp=make('input');inp.name='entryQuestion'+i;inp.maxLength=200;inp.value=values?.[i]||'';l.append(inp);box.append(l);}
 const sync=()=>{box.hidden=select.value!=='private';};select.addEventListener('change',sync);sync();
 return box;
}
const entryQuestionsOf=form=>[0,1,2].map(i=>form.elements['entryQuestion'+i]?.value.trim()||'').filter(Boolean);
function openCommunityDetail(id){
 activeCommunityId=id||'';
 activeCommunityTab='feed';
 const url=new URL(location.href);
 if(activeCommunityId)url.searchParams.set('c',activeCommunityId);
 else url.searchParams.delete('c');
 history.replaceState(null,'',url.pathname+url.search);
 renderCommunities();
}
const DEFAULT_COMMUNITY_CATEGORIES=['Projeto & Rede','Saberes & Educação','Território & Guardiões','Cultura & Audiovisual','Economia & Articulação','Saúde & Bem-viver','Música & Artes','Línguas & Tradução','Mulheres & Juventude','Esporte & Lazer','Notícias & Eventos','Artesanato & Empreendedorismo'];
// Convite por link (/grupos/?c=…&convite=…): quem abre o link logado entra na comunidade uma única vez e o convite sai do endereço.
const inviteToken=new URLSearchParams(location.search).get('convite')||'';let inviteTried=false;
function useInviteLink(){
 if(!inviteToken||inviteTried||!state?.me)return;inviteTried=true;
 const clean=()=>{const u=new URL(location.href);u.searchParams.delete('convite');history.replaceState(history.state,'',u);};
 change({action:'community_join_link',token:inviteToken}).then(()=>{clean();toast('Você entrou na comunidade pelo convite.');}).catch(e=>{clean();showError(e.message);});
}
function communitiesList(){return Array.isArray(state?.communities)?state.communities:(state?.communities?.list||[]);}
function renderCommunities(){
 const ws=$('#communities-workspace');if(!ws||!state?.communities)return;
 if(window.OpyCommunities?.render){window.OpyCommunities.render();return;}
 useInviteLink();
 const cList=communitiesList();
 if(!communityCategory)communityCategory=ws.dataset.defaultFilter||'all';
 all('[data-community-cat]',ws).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.communityCat===communityCategory)));
 const discovery=$('#communities-discovery',ws), detail=$('#community-detail',ws);
 const current=activeCommunityId?cList.find(c=>c.id===activeCommunityId):null;
 if(activeCommunityId&&!current)activeCommunityId='';
 if(current){
  const isPrivate=(current.visibility||current.privacy)==='private';
  const isPending=!!(current.pending||current.requested);
  const canViewContent=current.canViewContent!==undefined?current.canViewContent:(!isPrivate||current.joined||current.canModerate);
  discovery.hidden=true;detail.hidden=false;
  // A atualização periódica redesenha a comunidade: o que a pessoa estava digitando (e o cursor) volta ao lugar.
  const keepDraft=(()=>{const t=$('#community-post-text',detail);if(!t||!t.value)return null;return {id:detail.dataset.draftId,value:t.value,focus:document.activeElement===t,start:t.selectionStart,end:t.selectionEnd};})();
  detail.dataset.draftId=current.id;
  detail.replaceChildren();
  const backRow=make('div',undefined,'community-detail-nav');
  const backBtn=make('button','← Todas as comunidades','preview-secondary');backBtn.type='button';
  backBtn.onclick=()=>openCommunityDetail('');
  backRow.append(backBtn);detail.append(backRow);
  const hero=make('header',undefined,'community-hero');
  const cover=make('div',undefined,'community-cover');
  const badgeRow=make('div',undefined,'community-badges');
  badgeRow.append(
   make('span',isPrivate?'Comunidade privada · Somente membros':'Comunidade pública','community-badge'+(isPrivate?' is-private':' is-public')),
   make('span',current.category,'community-badge is-category')
  );
  cover.append(badgeRow);
  const headBody=make('div',undefined,'community-hero-body');
  const titleRow=make('div',undefined,'community-hero-title-row');
  const av=make('span',current.avatar||current.name.slice(0,2).toUpperCase(),'preview-avatar community-detail-avatar');
  const titleWrap=make('div');
  const h2=make('h2',current.name);h2.id='community-detail-title';
  const statsLine=make('small',plural(current.membersCount||0,'participante','participantes')+' · '+plural(current.postsCount||0,'publicação','publicações'));
  if(current.id==='avaliacao-casa-opy')statsLine.dataset.communityMembers='';
  titleWrap.append(h2,statsLine);
  titleRow.append(av,titleWrap);
  const desc=make('p',current.description,'community-hero-desc');
  const leaders=[...(current.admins||[]),...(current.moderators||[])];
  const leaderText=make('small','Coordenação e moderação: '+(leaders.length?leaders.map(l=>`${l.name} (${l.role==='admin'?'Admin':'Mod'})`).join(', '):'Equipe Etnias'),'community-leaders');
  const actionBar=make('div',undefined,'community-hero-actions');
  const joinLabel=current.joined?'Sair da comunidade':isPending?'Cancelar solicitação (pendente)':isPrivate?'Solicitar participação':'Participar da comunidade';
  const joinBtn=button(joinLabel,()=>joinCommunity(current),actionBar);
  joinBtn.id='community-detail-join';
  joinBtn.className=current.joined||isPending?'preview-secondary':'opy-primary';
  joinBtn.setAttribute('aria-pressed',String(current.joined));
  if(current.id==='avaliacao-casa-opy')joinBtn.dataset.communityJoin='';
  // Conversa em grupo da comunidade (no chat): criada no primeiro clique, participantes = membros.
  if(current.joined)button('Conversa do grupo',async()=>{let key=current.chatKey;if(!key){await change({action:'community_chat',communityId:current.id});key=(communitiesList().find(c=>c.id===current.id)||{}).chatKey;}if(key)location.href='/chat/?p='+encodeURIComponent(key);},actionBar).className='opy-primary';
  if(current.joined&&(!isPrivate||current.canModerate)){
   button('Convidar pessoa',()=>{
    openCommunityDialog('Convidar para '+current.name,'Enviar convite',body=>{
     const lbl=make('label','Procure a pessoa pelo nome ou usuário');
     const q=make('input');q.type='search';q.name='q';q.autocomplete='off';q.placeholder='Nome, @usuário ou povo';lbl.append(q);
     const hidden=make('input');hidden.type='hidden';hidden.name='memberKey';
     const list=make('div',undefined,'invite-results');list.setAttribute('role','listbox');
     let timer;q.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(async()=>{const term=q.value.trim();if(term.length<2){list.replaceChildren();return;}try{const d=await apiGet({view:'search',q:term,excludeCommunity:current.id});list.replaceChildren(...d.people.filter(p=>!p.own).map(p=>{const b=make('button',undefined,'community-person');b.type='button';b.setAttribute('role','option');b.append(avatarNode(p.name,p.avatar,32),make('strong',p.name+(p.username?' · @'+p.username:'')));b.onclick=()=>{hidden.value=p.key;all('.community-person',list).forEach(x=>x.setAttribute('aria-selected',String(x===b)));};return b;}));if(!d.people.length)list.append(make('p','Ninguém com esse nome fora da comunidade.'));}catch(e){showError(e.message);}},250);});
     body.append(lbl,hidden,list);
    },async form=>{
     const key=form.elements.memberKey?.value;if(!key){showError('Escolha uma pessoa na lista.');return;}
     await change({action:'community_invite',communityId:current.id,memberKey:key});
    });
   },actionBar);
  }
  const reportBtn=button('Denunciar',()=>{
   openCommunityDialog('Denunciar comunidade '+current.name,'Registrar denúncia',body=>{
    const lbl=make('label','Descreva o motivo da denúncia para revisão da moderação');
    const ta=make('textarea');ta.name='reason';ta.required=true;ta.minLength=5;ta.maxLength=500;ta.rows=3;ta.placeholder='Ex.: Descumprimento das regras de convivência ou exposição indevida…';
    lbl.append(ta);body.append(lbl);
   },async form=>{
    await change({action:'community_report',communityId:current.id,reason:form.elements.reason.value});
   });
  },actionBar);reportBtn.className='post-delete';
  headBody.append(titleRow,desc,leaderText,actionBar);
  hero.append(cover,headBody);
  detail.append(hero);
  const tabs=make('nav',undefined,'feed-float community-tabs');tabs.setAttribute('aria-label','Seções da comunidade');
  const tabDefs=[['feed',`Feed (${current.postsCount||0})`],['members',`Membros (${current.membersCount||0}${(current.canModerate&&current.pendingRequests?.length)?' · '+current.pendingRequests.length+' pendente(s)':''})`],['rules','Informações e governança']];
  if(current.role==='admin'||current.canManage)tabDefs.push(['settings','Configurações']);
  for(const [id,label] of tabDefs){
   const b=make('button',label);b.type='button';b.dataset.communityTab=id;b.setAttribute('aria-pressed',String(activeCommunityTab===id));
   b.onclick=()=>{activeCommunityTab=id;renderCommunities();};
   tabs.append(b);
  }
  detail.append(tabs);
  const panel=make('div',undefined,'community-tab-panel');
  if(activeCommunityTab==='feed'){
   if(current.joined&&current.canPost===false){
    const note=make('div',undefined,'community-join-banner');note.append(make('p','Nesta comunidade só a administração e a moderação publicam no feed. Você pode ler, reagir e comentar.'));panel.append(note);
   }else if(current.joined){
    const cForm=make('form',undefined,'preview-composer community-inline-composer');cForm.id='community-post-form';
    const cLabel=make('label',`Publicar em ${current.name}`,'community-compose-label');cLabel.htmlFor='community-post-text';
    const cText=make('textarea');cText.id='community-post-text';cText.required=true;cText.maxLength=5000;cText.rows=3;cText.dataset.mentions='';
    cText.placeholder=`Compartilhe uma atualização, relato ou debate com os participantes de ${current.name}…`;
    const cRow=make('div',undefined,'preview-publish-row');
    cRow.append(make('small',isPrivate?'Visível somente para membros aprovados desta comunidade.':'Visível no feed da comunidade e no feed geral da plataforma.'));
    const cSubmit=make('button','Publicar na comunidade','opy-primary');cSubmit.type='submit';
    cRow.append(cSubmit);
    const cStatus=make('p',undefined,'preview-feedback');cStatus.setAttribute('role','status');
    // Anexos da publicação na comunidade: uma foto ou um vídeo (o último escolhido vale) e um arquivo, com os mesmos limites do compositor geral.
    if(communityAttach.communityId!==current.id)Object.assign(communityAttach,{communityId:current.id,photo:null,video:null,file:null});
    const cTools=make('div',undefined,'community-attach');cTools.setAttribute('role','group');cTools.setAttribute('aria-label','Anexar à publicação');
    const cChips=make('ul',undefined,'community-attach-chips');
    const paintAttach=()=>{cChips.replaceChildren();for(const [kind,label] of [['photo','Foto'],['video','Vídeo'],['file','Arquivo']]){const a=communityAttach[kind];if(!a)continue;const li=make('li');li.append(make('span',label+': '+a.name));const x=make('button','✕');x.type='button';x.setAttribute('aria-label','Remover '+label.toLowerCase()+' anexado');x.onclick=()=>{communityAttach[kind]=null;paintAttach();};li.append(x);cChips.append(li);}cChips.hidden=!cChips.children.length;};
    const pickFile=(kind,label,accept,icon,capture)=>{
     const input=make('input');input.type='file';input.accept=accept;input.hidden=true;if(capture)input.setAttribute('capture',capture);
     const b=make('button',icon+' '+label,'community-attach-btn');b.type='button';b.setAttribute('aria-label','Anexar '+label.toLowerCase());b.onclick=()=>input.click();
     input.onchange=async()=>{
      const file=input.files[0];input.value='';if(!file)return;cStatus.textContent='Lendo o anexo…';
      try{
       if(kind==='video'){const info=await inspectVideo(file);if(info.duration>MAX_VIDEO_SECONDS+0.5)throw Error('Este vídeo tem '+clipClock(info.duration)+'. O limite é de 4 minutos (240 segundos).');const next=await readSlot(file);if(!/^data:video\/(mp4|webm);/.test(next.data))throw Error('O vídeo precisa ser MP4, MOV ou WebM.');next.poster=info.poster;communityAttach.video=next;communityAttach.photo=null;}
       else if(kind==='photo'){const next=await readSlot(file);if(!/^data:image\/(png|jpeg|gif|webp);/.test(next.data))throw Error('A foto precisa ser PNG, JPG, GIF ou WebP.');communityAttach.photo=next;communityAttach.video=null;}
       else{if(!/\.(pdf|txt|docx|doc)$/i.test(file.name))throw Error('O arquivo precisa ser PDF, TXT, DOC ou DOCX.');communityAttach.file=await readSlot(file);}
       cStatus.textContent='';paintAttach();
      }catch(err){cStatus.textContent=err.message;}
     };
     cTools.append(b,input);
    };
    pickFile('photo','Foto','image/png,image/jpeg,image/gif,image/webp','🖼');
    pickFile('video','Vídeo','video/mp4,video/quicktime,video/webm','🎬');
    pickFile('file','Arquivo','.pdf,.txt,.doc,.docx,application/pdf,text/plain','📎');
    const cHint=make('small','Foto ou vídeo (até 40 MB e 4 minutos) e um arquivo PDF, TXT, DOC ou DOCX de até 2 MB.','community-attach-hint');
    cForm.append(cLabel,cText,cTools,cChips,cHint,cRow,cStatus);paintAttach();
    cForm.onsubmit=async e=>{
     e.preventDefault();cSubmit.disabled=true;cStatus.textContent='Publicando…';
     try{
      const m=communityAttach.video||communityAttach.photo;
      await change({action:'publish',text:cText.value,audience:'public',communityId:current.id,...(communityAttach.video?.poster?{poster:{name:'capa.jpg',data:communityAttach.video.poster}}:{}),media:m?{name:m.name,data:m.data}:null,file:communityAttach.file?{name:communityAttach.file.name,data:communityAttach.file.data}:null});
      cText.value='';Object.assign(communityAttach,{photo:null,video:null,file:null});paintAttach();cStatus.textContent='Publicação compartilhada na comunidade.';}
     catch(err){cStatus.textContent=err.message;}finally{cSubmit.disabled=false;}
    };
    if(keepDraft&&keepDraft.id===current.id){cText.value=keepDraft.value;if(keepDraft.focus)queueMicrotask(()=>{cText.focus({preventScroll:true});try{cText.setSelectionRange(keepDraft.start,keepDraft.end);}catch{}});}
    panel.append(cForm);
   }else if(isPrivate){
    const gate=make('div',undefined,'community-private-gate');
    gate.append(make('h3','Espaço restrito aos participantes'),make('p','Esta comunidade é privada e segue protocolo próprio de visibilidade. Solicite participação acima para acessar e publicar no feed interno.'));
    panel.append(gate);
   }else{
    const hint=make('div',undefined,'community-join-banner');
    hint.append(make('p','Participe desta comunidade para publicar e interagir com os membros.'));
    panel.append(hint);
   }
   if(canViewContent){
    if(communityPosts.id!==current.id){communityPosts.id=current.id;communityPosts.posts=[];communityPosts.hasMore=false;communityPosts.loading=true;apiGet({view:'posts',community:current.id}).then(d=>{if(communityPosts.id!==current.id)return;communityPosts.posts=d.posts;communityPosts.hasMore=d.hasMore;communityPosts.loading=false;renderCommunities();}).catch(e=>{communityPosts.loading=false;showError(e.message);});}
    const cPosts=current.pinnedPostId?[...communityPosts.posts].sort((a,b)=>(b.id===current.pinnedPostId)-(a.id===current.pinnedPostId)):communityPosts.posts;
    if(cPosts.length)panel.append(...cPosts.map(p=>{const el=renderPost(p,current);if(p.id===current.pinnedPostId){el.classList.add('is-pinned');el.prepend(make('p','📌 Publicação fixada','post-pinned-label'));}return el;}));
    else if(communityPosts.loading)panel.append(make('p','Carregando publicações…','pf-empty'));
    else panel.append(emptyState('Nenhuma publicação ainda','Seja a primeira pessoa a compartilhar algo com esta comunidade.'));
    if(communityPosts.hasMore){const more=button('Ver publicações anteriores',async()=>{const last=cPosts.at(-1);const d=await apiGet({view:'posts',community:current.id,before:last.createdAt,beforeId:last.id});if(communityPosts.id!==current.id)return;communityPosts.posts=mergePage(communityPosts.posts,d.posts);communityPosts.hasMore=d.hasMore;renderCommunities();},panel);more.className='feed-more';}
   }
  }else if(activeCommunityTab==='members'){
   if(current.canModerate&&current.pendingRequests?.length){
    const reqBox=make('section',undefined,'community-requests-box');
    reqBox.append(make('h3',`Solicitações de entrada pendentes (${current.pendingRequests.length})`));
    for(const req of current.pendingRequests){
     const row=make('div',undefined,'community-member-row');
     row.append(avatarNode(req.name,req.avatar,38),make('strong',req.name));
     const acts=make('div',undefined,'community-member-actions');
     const appBtn=button('Aprovar entrada',()=>change({action:'community_approve',communityId:current.id,memberKey:req.key}),acts);appBtn.className='opy-primary';
     button('Recusar',()=>change({action:'community_reject',communityId:current.id,memberKey:req.key}),acts);
     row.append(acts);reqBox.append(row);
     const answers=req.answers||[];
     if(answers.length){const dl=make('dl',undefined,'community-request-answers');answers.forEach((a,i)=>dl.append(make('dt',(current.entryQuestions||[])[i]||'Pergunta '+(i+1)),make('dd',a||'—')));reqBox.append(dl);}
    }
    panel.append(reqBox);
   }
   const memBox=make('section',undefined,'community-members-list');
   memBox.append(make('h3',`Participantes (${current.membersCount})`));
   for(const m of (current.members||[])){
    const row=make('div',undefined,'community-member-row');
    const whoBtn=make('button',undefined,'community-person');whoBtn.type='button';
    whoBtn.onclick=()=>openProfile(m.key,m.name,m.avatar);
    whoBtn.append(avatarNode(m.name,m.avatar,38),make('strong',m.name));
    const roleBadge=make('span',m.role==='admin'?'Administrador':m.role==='moderator'?'Moderador':'Membro','community-role-badge is-'+m.role);
    row.append(whoBtn,roleBadge);
    if((current.isOwner||current.canModerate)&&m.key!==`id:${state.me.id}`&&m.key!==current.ownerKey){
     const acts=make('div',undefined,'community-member-actions');
     // Só quem criou nomeia administração e moderação; a equipe remove ou remove e bloqueia.
     if(current.isOwner){const nextRole=m.role==='moderator'?'member':'moderator';button(m.role==='moderator'?'Tornar membro':'Tornar moderador',()=>change({action:'community_role',communityId:current.id,memberKey:m.key,role:nextRole}),acts);
      if(m.role!=='admin')button('Tornar administrador',()=>{if(confirm('Dar administração da comunidade a '+m.name+'?'))change({action:'community_role',communityId:current.id,memberKey:m.key,role:'admin'});},acts);}
     button('Remover',()=>{if(confirm('Remover '+m.name+' da comunidade?'))change({action:'community_remove_member',communityId:current.id,memberKey:m.key});},acts);
     button('Remover e bloquear',()=>{if(confirm(m.name+' sai e não poderá entrar de novo (nem por link ou convite). Confirmar?'))change({action:'community_remove_member',communityId:current.id,memberKey:m.key,ban:true});},acts);
     row.append(acts);
    }
    memBox.append(row);
   }
   panel.append(memBox);
   if(current.canModerate&&current.banned?.length){const bBox=make('section',undefined,'community-members');bBox.append(make('h3','Bloqueados nesta comunidade'));for(const b of current.banned){const row=make('div',undefined,'community-member-row');row.append(make('strong',b.name));const acts=make('div',undefined,'community-member-actions');button('Desbloquear',()=>change({action:'community_unban',communityId:current.id,memberKey:b.key}),acts);row.append(acts);bBox.append(row);}panel.append(bBox);}
   // Histórico da comunidade (só administração e moderação): quem fez o quê e quando.
   if(current.canModerate&&current.history?.length){const H={role:'mudou o papel de',ban:'removeu e bloqueou',remove:'removeu',unban:'desbloqueou',approve:'aprovou a entrada de',reject:'recusou a entrada de',post_removed:'removeu uma publicação de',pin:'fixou uma publicação',unpin:'desafixou a publicação',comments_off:'desligou os comentários',comments_on:'ligou os comentários',link_created:'criou um link de convite',link_revoked:'revogou um link de convite'};
    const hBox=make('details',undefined,'community-history');hBox.append(make('summary','Histórico da comunidade'));const ul=make('ul');for(const h of current.history){ul.append(make('li',`${date(h.at)} · ${h.whoName} ${H[h.type]||h.type}${h.targetName?' '+h.targetName:''}${h.role?' ('+({admin:'administração',moderator:'moderação',member:'membro'}[h.role]||h.role)+')':''}`));}hBox.append(ul);panel.append(hBox);}
  }else if(activeCommunityTab==='rules'){
   const rulesCard=make('article',undefined,'community-rules-card');
   rulesCard.append(
    make('h3','Regras de convivência e governança cultural'),
    make('p',current.rules||'Respeito mútuo, escuta ativa e proteção aos saberes tradicionais.'),
    make('h3','Princípios CARE e proteção de conhecimentos'),
    make('p','O Etnias reconhece que cada povo, organização e coletivo possui protocolos próprios de comunicação. Informações culturais sensíveis, ritos e conhecimentos tradicionais restritos não devem ser expostos sem autorização expressa de seus guardiões.'),
    make('h3','Visibilidade desta comunidade'),
    make('p',isPrivate?'Comunidade Privada: apenas membros aprovados pelos administradores ou moderadores podem ler e publicar no feed da comunidade.':'Comunidade Pública: aberta à leitura e entrada de contas autenticadas na plataforma, com moderação ativa.')
   );
   panel.append(rulesCard);
  }else if(activeCommunityTab==='settings'&&(current.role==='admin'||current.canManage)){
   const sForm=make('form',undefined,'profile-edit-form community-settings-form');
   sForm.append(make('h3','Configurações da comunidade'));
   const lName=make('label','Nome da comunidade');const iName=make('input');iName.name='name';iName.required=true;iName.maxLength=80;iName.value=current.name;lName.append(iName);
   const lCat=make('label','Categoria');const sCat=make('select');sCat.name='category';
   for(const c of DEFAULT_COMMUNITY_CATEGORIES){const o=make('option',c);o.value=c;if(c===current.category)o.selected=true;sCat.append(o);}
   lCat.append(sCat);
   const lPriv=make('label','Visibilidade e acesso');const sPriv=make('select');sPriv.name='visibility';
   for(const [val,txt] of [['public','Pública (qualquer conta entra e visualiza)'],['private','Privada (entrada mediante aprovação · feed restrito a membros)']]){const o=make('option',txt);o.value=val;if(val===(current.visibility||current.privacy))o.selected=true;sPriv.append(o);}
   lPriv.append(sPriv);
   const lPost=make('label','Quem pode publicar no feed');const sPost=make('select');sPost.name='postingMode';
   for(const [val,txt] of [['open','Abertas: qualquer participante'],['staff','Restritas: só administração e moderação']]){const o=make('option',txt);o.value=val;if(val===(current.postingMode||'open'))o.selected=true;sPost.append(o);}
   lPost.append(sPost);
   const lDesc=make('label','Descrição');const tDesc=make('textarea');tDesc.name='description';tDesc.required=true;tDesc.maxLength=600;tDesc.rows=3;tDesc.value=current.description;lDesc.append(tDesc);
   const lRules=make('label','Regras de convivência e protocolo cultural');const tRules=make('textarea');tRules.name='rules';tRules.maxLength=1000;tRules.rows=3;tRules.value=current.rules||'';lRules.append(tRules);
   const sBtn=make('button','Salvar configurações','opy-primary');sBtn.type='submit';
   const sStatus=make('p',undefined,'preview-feedback');sStatus.setAttribute('role','status');
   const qBox=entryQuestionFields(sPriv,current.entryQuestions);
   const lCom=make('label',undefined,'community-check');const cCom=make('input');cCom.type='checkbox';cCom.checked=!!current.commentsOff;lCom.append(cCom,document.createTextNode(' Desligar comentários nas publicações da comunidade'));
   cCom.onchange=async()=>{try{await change({action:'community_comments',communityId:current.id,off:cCom.checked});}catch(e){cCom.checked=!cCom.checked;showError(e.message);}};
   sForm.append(lName,lCat,lPriv,lPost,lCom,qBox,lDesc,lRules,sBtn,sStatus);
   sForm.onsubmit=async e=>{
    e.preventDefault();sBtn.disabled=true;
    try{await change({action:'community_update',communityId:current.id,name:iName.value,category:sCat.value,visibility:sPriv.value,postingMode:sPost.value,description:tDesc.value,rules:tRules.value,entryQuestions:entryQuestionsOf(sForm)});sStatus.textContent='Configurações atualizadas.';}
    catch(err){sStatus.textContent=err.message;}finally{sBtn.disabled=false;}
   };
   panel.append(sForm);
   // Convites por link: com validade, para copiar e compartilhar fora do Etnias, e revogáveis.
   const links=make('section',undefined,'community-links');links.append(make('h3','Convites por link'),make('p','Quem abrir o link estando conectado entra na comunidade, mesmo sendo privada. Escolha a validade e revogue quando quiser.','community-links-hint'));
   const lForm=make('div',undefined,'community-links-new');const lDays=make('select');lDays.setAttribute('aria-label','Validade do link');for(const [d,t] of [[1,'1 dia'],[7,'7 dias'],[30,'30 dias']]){const o=make('option',t);o.value=d;if(d===7)o.selected=true;lDays.append(o);}
   const lMake=make('button','Criar link de convite','opy-primary');lMake.type='button';lMake.onclick=async()=>{lMake.disabled=true;try{await change({action:'community_link_create',communityId:current.id,days:Number(lDays.value)});}catch(err){showError(err.message);}finally{lMake.disabled=false;}};
   lForm.append(lDays,lMake);links.append(lForm);
   const lList=make('ul',undefined,'community-links-list');
   for(const l of current.inviteLinks||[]){
    const url=location.origin+'/grupos/?c='+encodeURIComponent(current.id)+'&convite='+encodeURIComponent(l.token);
    const li=make('li');const info=make('span',`Vale até ${new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(l.expiresAt))} · ${plural(l.uses||0,'entrada','entradas')}`);
    const copy=make('button','Copiar link','preview-secondary');copy.type='button';copy.onclick=()=>navigator.clipboard?.writeText(url).then(()=>toast('Link copiado.')).catch(()=>prompt('Copie o link:',url));
    const rev=make('button','Revogar','post-delete');rev.type='button';rev.onclick=async()=>{if(!confirm('Revogar este link? Quem ainda não entrou deixa de poder usá-lo.'))return;try{await change({action:'community_link_revoke',communityId:current.id,token:l.token});toast('Link revogado.');}catch(err){showError(err.message);}};
    li.append(info,copy,rev);lList.append(li);
   }
   if(!lList.children.length)lList.append(make('li','Nenhum link ativo.','community-links-empty'));
   links.append(lList);panel.append(links);
  }
  detail.append(panel);
  return;
 }
 discovery.hidden=false;detail.hidden=true;
 const invBox=$('#communities-invitations',ws);
 const invites=cList.filter(c=>c.invited);
 if(invBox){
  invBox.hidden=!invites.length;
  invBox.replaceChildren(...invites.map(inv=>{
   const row=make('div',undefined,'community-invite-banner');
   row.append(make('p',`Você recebeu um convite para participar de "${inv.name}" (${(inv.visibility||inv.privacy)==='private'?'Privada':'Pública'}).`));
   const acts=make('div',undefined,'community-member-actions');
   const acc=button('Aceitar convite',()=>change({action:'community_accept_invite',communityId:inv.id}),acts);acc.className='opy-primary';
   button('Recusar',()=>change({action:'community_decline_invite',communityId:inv.id}),acts);
   row.append(acts);return row;
  }));
 }
 const q=communitySearch.trim().toLocaleLowerCase('pt-BR');
 const items=cList.filter(c=>{
  if(communityCategory==='joined'&&!c.joined)return false;
  if(communityCategory!=='all'&&communityCategory!=='joined'&&c.category!==communityCategory)return false;
  if(q&&!(`${c.name} ${c.description} ${c.category}`).toLocaleLowerCase('pt-BR').includes(q))return false;
  return true;
 });
 const grid=$('#communities-list',ws);
 if(grid){
  grid.replaceChildren(...items.map(c=>{
   const isPrivate=(c.visibility||c.privacy)==='private';
   const isPending=!!(c.pending||c.requested);
   const card=make('article',undefined,'community-card');card.dataset.communityId=c.id;
   const top=make('div',undefined,'community-card-top');
   const av=make('span',c.avatar||c.name.slice(0,2).toUpperCase(),'preview-avatar community-card-avatar');
   const meta=make('div',undefined,'community-card-meta');
   const badges=make('div',undefined,'community-badges');
   badges.append(
    make('span',isPrivate?'Privada':'Pública','community-badge'+(isPrivate?' is-private':' is-public')),
    make('span',c.category,'community-badge is-category')
   );
   const titleBtn=make('button',c.name,'community-card-title');titleBtn.type='button';
   titleBtn.onclick=()=>openCommunityDetail(c.id);
   const countSpan=make('small',plural(c.membersCount||0,'participante','participantes')+' · '+plural(c.postsCount||0,'publicação','publicações'));
   if(c.id==='avaliacao-casa-opy')countSpan.dataset.communityMembers='';
   meta.append(badges,titleBtn,countSpan);
   top.append(av,meta);
   const desc=make('p',c.description,'community-card-desc');
   const foot=make('div',undefined,'community-card-actions');
   const jLabel=c.joined?(c.id==='avaliacao-casa-opy'?'Sair da comunidade':'Participando ✓'):isPending?'Pedido enviado':isPrivate?'Pedir entrada':'Participar';
   const jBtn=button(jLabel,()=>joinCommunity(c),foot);
   jBtn.className=c.joined||isPending?'preview-secondary':'opy-primary';
   jBtn.setAttribute('aria-pressed',String(c.joined));
   if(c.id==='avaliacao-casa-opy')jBtn.dataset.communityJoin='';
   card.append(top,desc,foot);
   return card;
  }));
  if(!items.length)grid.append(emptyState('Nenhuma comunidade neste filtro','Tente outra categoria ou crie uma comunidade para reunir quem compartilha esse tema.',[['Criar comunidade',()=>$('#community-create-open')?.click()]]));
 }
}
// Tema claro/escuro (preferência guardada no aparelho; preview/theme.js aplica antes da pintura).
let lastAuthBranding=null;
function syncThemeButtons(theme){
 const dark=theme==='dark';
 $('#opy-theme-toggle')?.setAttribute('aria-checked',String(dark));
 const wt=$('#welcome-theme-toggle');
 if(wt){wt.setAttribute('aria-pressed',String(dark));wt.setAttribute('aria-label',dark?'Mudar para modo claro':'Mudar para modo escuro');const lbl=$('#welcome-theme-label');if(lbl)lbl.textContent=dark?'Modo claro':'Modo escuro';}
 for(const btn of document.querySelectorAll('[data-theme-toggle]')){
  btn.setAttribute('aria-pressed',String(dark));
  btn.setAttribute('aria-label',dark?'Mudar para modo claro':'Mudar para modo escuro');
  const lbl=btn.querySelector('[data-theme-label]');if(lbl)lbl.textContent=dark?'Modo claro':'Modo escuro';
 }
 $('meta[name=theme-color]')?.setAttribute('content',dark?'#1b140f':'#f6f0e8');
}
function applyTheme(theme){document.documentElement.dataset.theme=theme;try{localStorage.setItem('opy-theme',theme);}catch{}syncThemeButtons(theme);if(lastAuthBranding)applyAuthBranding(lastAuthBranding);}
$('#opy-theme-toggle')?.addEventListener('click',()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
for(const btn of document.querySelectorAll('[data-theme-toggle]'))btn.addEventListener('click',()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
syncThemeButtons(document.documentElement.dataset.theme||'light');
// Contas deste aparelho (só nome, @ e foto; nunca senha): trocar exige entrar de novo, por segurança.
const knownAccounts=()=>{try{return JSON.parse(localStorage.getItem('opy-accounts')||'[]');}catch{return [];}};
function rememberAccount(me){if(!me?.username)return;const list=knownAccounts().filter(a=>a.username!==me.username);list.unshift({username:me.username,name:me.name,avatar:me.avatar||''});try{localStorage.setItem('opy-accounts',JSON.stringify(list.slice(0,6)));}catch{}}
function openSwitchAccount(){
 const dlg=make('dialog');dlg.className='opy-dialog live-dialog';dlg.setAttribute('aria-label','Trocar de conta');
 dlg.append(make('h2','Trocar de conta'),make('p','A conta atual sai e você entra na outra com a senha dela. Nada fica misturado: cada conta tem suas mensagens e avisos.','chat-hint'));
 const list=make('ul',undefined,'opy-switch-list');const others=knownAccounts().filter(a=>a.username!==state.me.username);
 if(!others.length)list.append(make('li','Nenhuma outra conta usada neste aparelho ainda.','chat-list-empty'));
 for(const a of others){const li=make('li');li.append(avatarNode(a.name,a.avatar,36));const who=make('strong',a.name);who.append(make('small','@'+a.username));li.append(who);
  const go=button('Entrar',async()=>{await api({action:'logout'});location.replace('/entrar/?user='+encodeURIComponent(a.username));},li);go.className='opy-primary';
  const rm=button('Remover',()=>{try{localStorage.setItem('opy-accounts',JSON.stringify(knownAccounts().filter(x=>x.username!==a.username)));}catch{}li.remove();},li);rm.setAttribute('aria-label','Remover '+a.name+' deste aparelho');list.append(li);}
 dlg.append(list);const row=make('div',undefined,'adm-dialog-actions');
 const add=button('Adicionar outra conta',async()=>{await api({action:'logout'});location.replace('/entrar/');},row);add.className='opy-primary';
 const close=make('button','Fechar','preview-secondary');close.type='button';close.onclick=()=>dlg.close();row.append(close);dlg.append(row);
 dlg.addEventListener('close',()=>dlg.remove());document.body.append(dlg);dlg.showModal();
}
$('#opy-switch-account')?.addEventListener('click',openSwitchAccount);
// Atalhos que o cabeçalho abre por endereço (Recursos e menu pessoal): uma vez, depois da primeira carga; o # sai do endereço.
// Barra do rodapé ("Postagem" / "+ Criar") abre o compositor em modal/bottom-sheet organizado.
document.addEventListener('click',e=>{const link=e.target.closest('[data-opy-compose]');if(!link||document.body.dataset.previewRoute!=='home'||!window.OpyComposer)return;e.preventDefault();e.stopImmediatePropagation();window.OpyComposer.open('text');},true);
function handleHashActions(){
 const h=location.hash,route=document.body.dataset.previewRoute;let done=true;
 if(route==='home'&&(h==='#criar'||h==='#opy-compose'))window.OpyComposer?.open('text');
 else if(route==='home'&&h==='#criar-story')window.OpyCreator?window.OpyCreator.open('story'):$('#compose-story-open')?.click();
 else if(route==='home'&&h==='#criar-live')window.OpyCreator?window.OpyCreator.open('live'):$('[data-compose-tool="live"]')?.click();
 else if(route==='suggested-groups'&&h==='#criar')$('#community-create-open')?.click();
 else if(route==='account'&&h==='#editar')openProfileEdit();
 else if(h==='#avisos'){const pop=$('.opy-notifs');if(pop){pop.open=true;loadNotifications(true);}}
 else done=false;
 if(done)history.replaceState(null,'',location.pathname+location.search);
}
// Pesquisa do cabeçalho: sugestões reais do serviço de busca existente (pessoas e publicações), teclado e "ver todos".
(function(){
 const input=$('#opy-search-query'),box=$('#opy-search-results'),form=$('#opy-search');if(!input||!box||!form)return;
 let timer=0,seq=0;
 const options=()=>all('a',box);
 const hide=()=>{box.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');};
 const select=i=>{const list=options();list.forEach((a,j)=>a.setAttribute('aria-selected',String(j===i)));if(list[i]){input.setAttribute('aria-activedescendant',list[i].id);list[i].scrollIntoView({block:'nearest'});}};
 async function suggest(){
  const q=input.value.trim();if(q.length<2){hide();return;}
  const mine=++seq;let d;try{d=await apiGet({view:'search',q});}catch{return;}if(mine!==seq)return;
  const nodes=[];
  (d.people||[]).slice(0,5).forEach((p,i)=>{const a=make('a');a.id='opy-sug-'+i;a.href='/perfil/?u='+encodeURIComponent(p.key);a.setAttribute('role','option');a.append(avatarNode(p.name,p.avatar,32));const t=make('span',p.name);if(p.verified)t.append(verifiedBadge('Conta verificada'));t.append(make('small',p.username?'@'+p.username:(p.affiliation||'Pessoa')));a.append(t);nodes.push(a);});
  if(!nodes.length)nodes.push(make('p','Nenhuma pessoa com esse nome. Veja publicações e comunidades em "Ver todos os resultados".'));
  const all_=make('a','Ver todos os resultados para “'+q+'”','opy-search-all');all_.id='opy-sug-all';all_.href='#';all_.setAttribute('role','option');all_.onclick=e=>{e.preventDefault();form.requestSubmit();};nodes.push(all_);
  box.replaceChildren(...nodes);box.hidden=false;input.setAttribute('aria-expanded','true');
 }
 // Termo preservado: a página de resultados é estática, então o campo recebe o termo pelo endereço.
 const fromUrl=new URLSearchParams(location.search).get('query');if(fromUrl&&!input.value){input.value=fromUrl.slice(0,200);const c=$('.opy-search-clear');if(c)c.hidden=false;}
 input.setAttribute('role','combobox');input.setAttribute('aria-expanded','false');
 input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(suggest,300);});
 input.addEventListener('focus',()=>{if(input.value.trim().length>=2)suggest();});
 input.addEventListener('keydown',e=>{
  if(box.hidden)return;const list=options();const cur=list.findIndex(a=>a.getAttribute('aria-selected')==='true');
  if(e.key==='ArrowDown'){e.preventDefault();select((cur+1)%list.length);}
  else if(e.key==='ArrowUp'){e.preventDefault();select((cur-1+list.length)%list.length);}
  else if(e.key==='Enter'&&cur>=0){e.preventDefault();list[cur].click();}
 });
 document.addEventListener('click',e=>{if(!form.contains(e.target))hide();});
})();
// Botão de conexões no cabeçalho (AMIZADE-001): pedidos de amizade e sugestões sem fechar o pop-up ao interagir.
const requestFeedback=new Map(), requestInFlight=new Set();
function paintRequests(){
 const box=$('[data-opy-requests]'),toggle=$('.opy-requests-toggle');if(!box||!toggle||!state)return;
 const people=state.directory||[];
 const incoming=people.filter(p=>p.friendStatus==='incoming');
 const suggest=people.filter(p=>p.suggested&&!p.following&&p.friendStatus==='none').slice(0,5);
 const popOpen=!!toggle.closest('details')?.open;
 if(!popOpen&&requestFeedback.size)requestFeedback.clear();
 let badge=$('.opy-header-badge',toggle);
 if(incoming.length){if(!badge){badge=make('span',undefined,'opy-header-badge');toggle.append(badge);}badge.textContent=incoming.length>99?'99+':String(incoming.length);toggle.setAttribute('aria-label',`Solicitações e pessoas para seguir (${plural(incoming.length,'pedido','pedidos')} de amizade)`);}
 else{badge?.remove();toggle.setAttribute('aria-label','Solicitações e pessoas para seguir');}
 const fbEntries=[...requestFeedback.entries()];
 const sig=JSON.stringify([incoming.map(p=>p.key),suggest.map(p=>[p.key,p.following]),fbEntries]);
 if(box.dataset.sig===sig)return;box.dataset.sig=sig;
 const row=(p,actions)=>{const li=make('div',undefined,'opy-req-row');const who=make('a',undefined,'opy-req-who');who.href='/perfil/?u='+encodeURIComponent(p.key);who.append(avatarNode(p.name,p.avatar,40));const t=make('span');t.append(make('strong',p.name),make('small',p.reason||(p.username?'@'+p.username:p.affiliation||'')));who.append(t);li.append(who,actions);return li;};
 const act=(key,label,cls,fn)=>{const b=make('button',label,cls);b.type='button';b.dataset.keepOpen='1';b.onclick=async e=>{e.stopPropagation();if(requestInFlight.has(key))return;requestInFlight.add(key);b.disabled=true;const acts=b.closest('.opy-req-actions');if(acts)all('button',acts).forEach(x=>x.disabled=true);try{await fn();box.dataset.sig='';paintRequests();}catch(err){showError(err.message);if(acts)all('button',acts).forEach(x=>x.disabled=false);}finally{requestInFlight.delete(key);}};return b;};
 const nodes=[make('p','Pedidos de amizade','opy-pop-title')];
 const incomingDone=fbEntries.filter(([,v])=>v.kind==='friend');
 if(!incoming.length&&!incomingDone.length)nodes.push(make('p','Nenhum pedido no momento.','opy-req-empty'));
 for(const p of incoming){
  const a=make('div',undefined,'opy-req-actions');
  const bAcc=act('req:'+p.key,'Aceitar','opy-primary',async()=>{await change({action:'friend',authorKey:p.key});requestFeedback.set('req:'+p.key,{name:p.name,avatar:p.avatar,key:p.key,kind:'friend',label:'Amigos ✓'});toast('Pedido aceito: agora você e '+p.name+' são amigos.');},'Amigos ✓');bAcc.dataset.who=p.name;
  const bDec=act('req:'+p.key,'Recusar','preview-secondary',async()=>{await change({action:'friend_decline',authorKey:p.key});requestFeedback.set('req:'+p.key,{name:p.name,avatar:p.avatar,key:p.key,kind:'friend',label:'Recusado'});},'Recusado');bDec.dataset.who=p.name;
  a.append(bAcc,bDec);nodes.push(row(p,a));
 }
 for(const [,fb] of incomingDone){if(incoming.some(p=>p.key===fb.key))continue;const pill=make('span',fb.label,'opy-req-done');nodes.push(row({key:fb.key,name:fb.name,avatar:fb.avatar,reason:fb.label},pill));}
 const suggestDone=fbEntries.filter(([,v])=>v.kind==='sug');
 if(suggest.length||suggestDone.length){
  nodes.push(make('p','Pessoas para seguir','opy-pop-title'));
  for(const p of suggest){
   const a=make('div',undefined,'opy-req-actions');
   const bFol=act('sug:'+p.key,'Seguir','opy-primary',async()=>{await toggleFollow(p.key);requestFeedback.set('sug:'+p.key,{name:p.name,avatar:p.avatar,key:p.key,kind:'sug',label:'Seguindo ✓'});},'Seguindo ✓');bFol.dataset.who=p.name;
   const bDis=act('sug:'+p.key,'Agora não','preview-secondary',async()=>{await change({action:'suggestion_dismiss',authorKey:p.key});requestFeedback.set('sug:'+p.key,{name:p.name,avatar:p.avatar,key:p.key,kind:'sug',label:'Dispensado'});},'Dispensado');bDis.dataset.who=p.name;
   a.append(bFol,bDis);nodes.push(row(p,a));
  }
  for(const [,fb] of suggestDone){if(suggest.some(p=>p.key===fb.key))continue;const pill=make('span',fb.label,'opy-req-done');nodes.push(row({key:fb.key,name:fb.name,avatar:fb.avatar,reason:fb.label},pill));}
 }
 const all_=make('a','Encontrar mais pessoas','opy-req-more');all_.href='/search/';nodes.push(all_);
 box.replaceChildren(...nodes);
}
// NOTIF-001: Notificações exclusivamente em Pop-up no cabeçalho, atualizando ao vivo sem sair da tela atual.
function paintNotifsPopover(){
 const pop=$('.opy-notifs'),box=$('[data-opy-notifs]');if(!pop||!box||!state)return;
 if(!pop.dataset.bound){
  pop.dataset.bound='1';
  pop.addEventListener('toggle',()=>{if(pop.open)loadNotifications(true);});
 }
 if(!pop.open)return;
 const head=make('div',undefined,'opy-notifs-head');
 head.append(make('p','Avisos','opy-pop-title'));
 const headActs=make('div',undefined,'opy-notifs-head-acts');
 const hasUnread=notifData.items.some(i=>i.unread&&!i.actionable);
 if(hasUnread){
  const mr=make('button','Marcar todas como lidas','opy-notifs-mark');mr.type='button';mr.dataset.keepOpen='1';
  mr.onclick=async e=>{e.stopPropagation();mr.disabled=true;try{await change({action:'notifications_seen'});notifData.items.forEach(i=>{if(!i.actionable){i.unread=false;i.read_at=Date.now();}});if(state)state.unreadNotifications=notifData.items.filter(i=>i.unread).length;render();}catch(err){showError(err.message);}finally{mr.disabled=false;}};
  headActs.append(mr);
 }
 const closeBtn=make('button','✕','opy-notifs-close');closeBtn.type='button';closeBtn.setAttribute('aria-label','Fechar avisos');closeBtn.onclick=()=>{pop.open=false;};
 headActs.append(closeBtn);head.append(headActs);
 const list=make('div',undefined,'opy-notifs-list');
 if(state.pushPublicKey&&'serviceWorker' in navigator&&'PushManager' in window&&!pushSub)list.append(pushCard());
 if(notifData.loading&&!notifData.items.length){list.append(make('p','Carregando avisos…','opy-req-empty'));}
 else if(!notifData.items.length){list.append(make('p','Tudo em silêncio por aqui. Quando alguém interagir com você, o Maracá avisa aqui.','opy-req-empty'));}
 else{
  const unreadItems=notifData.items.filter(i=>i.unread);
  const readItems=notifData.items.filter(i=>!i.unread);
  if(unreadItems.length){
   if(readItems.length)list.append(make('p','Não lidas','opy-notifs-section'));
   for(const item of unreadItems)list.append(notificationCard(item));
  }
  if(readItems.length){
   if(unreadItems.length)list.append(make('p','Lidas','opy-notifs-section'));
   for(const item of readItems)list.append(notificationCard(item));
  }
 }
 box.replaceChildren(head,list);
}
const boostSeen=new Set();
const boostObserver='IntersectionObserver' in window?new IntersectionObserver(entries=>{for(const en of entries){const id=en.target.dataset.boost;if(!id||boostSeen.has(id))continue;
 if(en.isIntersecting){en.target._boostTimer=setTimeout(()=>{if(boostSeen.has(id))return;boostSeen.add(id);boostObserver.unobserve(en.target);api({action:'boost_seen',boostId:id}).catch(()=>{});},1000);}else clearTimeout(en.target._boostTimer);}},{threshold:0.5}):null;
function watchSponsored(){if(!boostObserver)return;all('[data-boost]').forEach(el=>{if(!boostSeen.has(el.dataset.boost)&&!el._boostWatched){el._boostWatched=true;boostObserver.observe(el);}});}
// Áreas do menu OPY (Blogs, Páginas, Mercado, Eventos, Filmes, Empregos, Coletas) com o conteúdo recuperado do Etnias 1.0.
// Leitura do que já existia; as ações reais (conversar com quem vende, candidatar-se, salvar na agenda) usam o que a 2.0 já tem.
const AREA_META={
 blogs:{titulo:'Blogs',sub:'Textos e artigos da comunidade',vazio:'Nenhum texto encontrado.'},
 paginas:{titulo:'Páginas',sub:'Projetos, coletivos e instituições',vazio:'Nenhuma página encontrada.'},
 mercado:{titulo:'Mercado',sub:'Artesanato, saberes e serviços da rede',vazio:'Nenhum item encontrado.'},
 eventos:{titulo:'Eventos',sub:'Agenda de encontros e atividades',vazio:'Nenhum evento encontrado.'},
 filmes:{titulo:'Filmes',sub:'Produções audiovisuais indígenas',vazio:'Nenhum filme encontrado.'},
 empregos:{titulo:'Empregos',sub:'Oportunidades de trabalho',vazio:'Nenhuma vaga encontrada.'},
 coletas:{titulo:'Coleta',sub:'Campanhas e iniciativas da comunidade',vazio:'Nenhuma campanha encontrada.'}
};
const areaDate=v=>{if(!v)return '';const d=typeof v==='number'?new Date(v):new Date(String(v).replace(' ','T'));return isNaN(d)?'':new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',...(typeof v==='string'&&/\d:\d/.test(v)&&!/00:00:00$/.test(v)?{timeStyle:'short'}:{})}).format(d);};
const areaMoney=(v,cur)=>{try{return new Intl.NumberFormat('pt-BR',{style:'currency',currency:cur||'BRL'}).format(v||0);}catch{return (v||0)+' '+(cur||'');}};
const areaCover=x=>x.cover||x.image||(x.images&&x.images[0])||x.avatar||'';
function areaLink(type,extra){const u=new URL(location.href);for(const [k,v] of Object.entries(extra)){if(v)u.searchParams.set(k,v);else u.searchParams.delete(k);}return u.pathname+u.search;}
function areaAuthor(a,label){const box=make('div',undefined,'area-author');if(!a){box.append(make('small','Publicado no Etnias 1.0'));return box;}const link=make('a',undefined,'area-author-link');link.href='/perfil/?u='+encodeURIComponent(a.key);link.append(avatarNode(a.name,a.avatar,32),make('span',(label?label+' ':'')+a.name));box.append(link);return box;}
// Títulos e textos escritos pelas pessoas não passam pela tradução automática da interface.
const noI18n=el=>{el.dataset.noI18n='';return el;};
function renderArea(root){
 const type=root.dataset.area,meta=AREA_META[type];if(!meta)return;
 const params=new URLSearchParams(location.search),id=params.get('id')||'',q=params.get('q')||'',cat=params.get('categoria')||'';
 // Mercado: ?anunciar=novo abre o formulário de anúncio; ?anunciar=ID edita um anúncio próprio.
 const sell=type==='mercado'?params.get('anunciar')||'':'',target=sell&&sell!=='novo'?sell:id;
 const key=[type,id,q,cat,sell,params.get('e')||'',params.get('v')||'',params.get('c')||'',params.get('tab')||''].join('|');if(root.dataset.key===key)return;root.dataset.key=key;
 if(type==='mercado'&&!sell&&!id&&!q&&!cat&&window.OpyMarket?.renderMarketPage){window.OpyMarket.renderMarketPage(root);return;}
 if(type==='eventos'&&!id&&!q&&!cat&&!params.get('legacy')&&window.OpyEvents?.renderEventsPage){window.OpyEvents.renderEventsPage(root);return;}
 if(type==='empregos'&&!id&&!q&&!cat&&!params.get('legacy')&&window.OpyJobs?.renderJobsPage){window.OpyJobs.renderJobsPage(root);return;}
 if(type==='coletas'&&!id&&!q&&!cat&&!params.get('legacy')&&window.OpyColeta?.renderColetaPage){window.OpyColeta.renderColetaPage(root);return;}
 apiGet({view:'area',type,...(target?{id:target}:{}),...(q?{q}:{}),...(cat?{category:cat}:{})}).then(d=>{if(root.dataset.key!==key)return;root.replaceChildren(sell?marketForm(d,sell!=='novo'):id?areaDetail(type,meta,d):areaList(type,meta,d,q,cat));if(id)document.title=d.item.title+' · Etnias';}).catch(e=>{root.replaceChildren(emptyState('Não foi possível abrir',e.message,[['Voltar para '+meta.titulo,location.pathname]]));});
}
function areaList(type,meta,d,q,cat){
 const box=make('div',undefined,'area-list');
 const head=make('header',undefined,'area-head');head.append(make('p',meta.sub+' · '+plural(d.total,'item','itens')+' recuperados do Etnias 1.0','area-sub'));
 const f=make('form',undefined,'area-search');f.setAttribute('role','search');const i=make('input');i.type='search';i.name='q';i.value=q;i.placeholder='Buscar em '+meta.titulo;i.setAttribute('aria-label','Buscar em '+meta.titulo);const b=make('button','Buscar','preview-secondary');b.type='submit';f.append(i,b);
 f.onsubmit=e=>{e.preventDefault();location.href=areaLink(type,{q:i.value.trim(),categoria:'',id:''});};head.append(f);
 if(type==='mercado'){const add=make('a','Anunciar no Mercado','opy-primary area-new');add.href=areaLink(type,{anunciar:'novo',id:'',q:'',categoria:''});head.append(add);}
 if(d.categories.length>1){const chips=make('div',undefined,'area-chips');const catSel=make('select',undefined,'pg-cat-select');catSel.setAttribute('aria-label','Filtrar por categoria');catSel.append(new Option('Todas as categorias',''));for(const c of d.categories)catSel.append(new Option(c,c));catSel.value=cat||'';catSel.onchange=()=>{location.href=areaLink(type,{categoria:catSel.value,id:''});};chips.append(catSel);head.append(chips);}
 box.append(head);
 if(!d.items.length){box.append(emptyState(meta.vazio,q?'Tente outra palavra.':'Ainda não há itens nesta área.',[]));return box;}
 const grid=make('div',undefined,'area-grid area-grid-'+type);
 for(const x of d.items){const a=make('a',undefined,'area-card');a.href=x.pageEvent&&x.href?x.href:areaLink(type,{id:String(x.id),q:'',categoria:''});
  const cover=areaCover(x);const fig=make('div',undefined,'area-card-cover');const noCover=()=>{fig.classList.add('is-empty');fig.replaceChildren(make('span',(x.title||'?').trim().slice(0,1).toLocaleUpperCase('pt-BR'),'area-card-initial'));};if(cover){const img=make('img');img.src=cover;img.alt='';img.loading='lazy';img.decoding='async';img.onerror=noCover;fig.append(img);}else noCover();
  if(type==='mercado'&&x.sold)fig.append(make('span','Vendido','area-badge'));if(type==='mercado'&&x.page)fig.append(make('span','Loja · '+x.page.name,'area-badge'));if(type==='eventos'&&x.pageEvent)fig.append(make('span','Página · '+x.pageName,'area-badge'));if(type==='empregos'&&!x.open)fig.append(make('span','Encerrada','area-badge'));
  const body=make('div',undefined,'area-card-body');
  const line=type==='mercado'?(x.member?x.price:areaMoney(x.price,x.currency)):type==='eventos'?areaDate(x.startsAt||x.start):type==='coletas'?'Meta '+areaMoney(x.goal,'BRL'):type==='filmes'?[x.genre,x.release].filter(Boolean).join(' · '):type==='empregos'?[x.type,x.location].filter(Boolean).join(' · '):[x.category,x.createdAt?areaDate(x.createdAt):''].filter(Boolean).join(' · ');
  if(line)body.append(noI18n(make('small',line,'area-card-meta')));body.append(noI18n(make('strong',x.title)));if(x.excerpt)body.append(noI18n(make('p',x.excerpt,'area-card-excerpt')));
  if(x.rating?.count)body.append(make('small',marketStars(x.rating),'area-card-rating'));
  if(x.author)body.append(make('small',x.author.name,'area-card-who'));
  a.append(fig,body);grid.append(a);}
 box.append(grid,make('p',type==='mercado'?'Anúncios dos membros aparecem primeiro; os demais foram recuperados do Etnias 1.0. Não há pagamento pelo site: combine direto com quem vende, pelo chat.':'Conteúdo recuperado do Etnias 1.0. Publicar novos itens nesta área chega numa próxima etapa da 2.0.','area-note'));
 return box;
}
function areaICS(x){
 const p=v=>{const d=new Date(String(v).replace(' ','T'));return isNaN(d)?null:d;};const s=p(x.start),e=p(x.end)||(s&&new Date(s.getTime()+2*3600e3));if(!s)return null;
 const f=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');const esc=t=>String(t||'').replace(/[\\,;]/g,m=>'\\'+m).replace(/\n/g,'\\n');
 const body=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Etnias//Eventos//PT','BEGIN:VEVENT','UID:evento-'+x.id+'@etnias.site','DTSTAMP:'+f(new Date()),'DTSTART:'+f(s),'DTEND:'+f(e),'SUMMARY:'+esc(x.title),'LOCATION:'+esc(x.location),'DESCRIPTION:'+esc(x.description.slice(0,800)),'END:VEVENT','END:VCALENDAR'].join('\r\n');
 return URL.createObjectURL(new Blob([body],{type:'text/calendar'}));
}
function areaDetail(type,meta,d){
 const x=d.item,a=d.author;const box=make('article',undefined,'area-detail area-detail-'+type);
 const back=make('a','← '+meta.titulo,'area-back');back.href=location.pathname;box.append(back);
 const cover=type==='mercado'?'':(x.cover||x.image||'');
 if(type==='filmes'&&x.youtube)box.append(youtubeCard(x.youtube,x.title));
 else if(cover){const img=make('img',undefined,'area-cover');img.src=cover;img.alt='';box.append(img);}
 if(type==='mercado'&&x.images.length){const g=make('div',undefined,'area-gallery');x.images.forEach((u,k)=>{const b=make('button',undefined,'area-thumb');b.type='button';b.setAttribute('aria-label','Ampliar foto '+(k+1)+' de '+x.images.length);const img=make('img');img.src=u;img.alt='';b.append(img);b.onclick=()=>openLightbox(x.images,k,a?.name||'');g.append(b);});box.append(g);}
 const head=make('header',undefined,'area-detail-head');
 if(type==='paginas'&&x.avatar){const av=make('img',undefined,'area-page-avatar');av.src=x.avatar;av.alt='';head.append(av);}
 const h=noI18n(make('h1',x.title));if(type==='paginas'&&x.verified)h.append(' ',verifiedBadge('Página verificada'));head.append(h);
 const facts=[];
 if(type==='blogs')facts.push(x.category,areaDate(x.createdAt),x.views?plural(x.views,'leitura','leituras'):'');
 if(type==='paginas')facts.push(x.category);
 if(type==='mercado')facts.push(x.member?x.price:areaMoney(x.price,x.currency),x.member?'':x.condition==='usado'?'Usado':'Novo',x.location,x.category,x.sold?'Vendido':'');
 if(type==='eventos')facts.push((areaDate(x.start)||'')+(x.end&&x.end!==x.start?' até '+areaDate(x.end):''),x.location);
 if(type==='filmes')facts.push(x.genre,x.release,x.duration?x.duration+' min':'',x.country);
 if(type==='empregos')facts.push(x.type,x.location,(x.minimum||x.maximum)?areaMoney(Number(x.minimum),x.currency)+' a '+areaMoney(Number(x.maximum),x.currency)+(x.salaryPer?' por '+x.salaryPer:''):'',x.open?'Vaga aberta':'Vaga encerrada');
 const ul=make('ul',undefined,'area-facts');for(const t of facts.filter(Boolean)){ul.append(make('li',t));}head.append(ul);if(x.member)head.append(make('p',d.rating.count?marketStars(d.rating):'Ainda sem avaliações','market-rating'));box.append(head);
 if(type==='coletas'){const pct=x.goal?Math.min(100,Math.round(x.raised/x.goal*100)):0;const bar=make('div',undefined,'area-progress');bar.setAttribute('role','progressbar');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');bar.setAttribute('aria-valuenow',String(pct));const fill=make('span');fill.style.width=pct+'%';bar.append(fill);box.append(bar,make('p',areaMoney(x.raised,'BRL')+' arrecadados de '+areaMoney(x.goal,'BRL')+' ('+pct+'%)','area-sub'));}
 if(type==='filmes'&&(x.stars||x.producer))box.append(make('p',[x.producer?'Produção: '+x.producer:'',x.stars?'Elenco: '+x.stars:''].filter(Boolean).join(' · '),'area-sub'));
 const text=x.content||x.description||'';if(text){const body=noI18n(make('div',undefined,'area-body'));for(const para of text.split(/\n{2,}/)){const pEl=make('p');pEl.append(linkified(para));body.append(pEl);}box.append(body);}
 if(type==='paginas'){const links=make('div',undefined,'area-links');for(const [k,label] of [['website','Site'],['instagram','Instagram'],['youtube','YouTube']])if(x[k]){const l=make('a',label,'preview-secondary');l.href=x[k];l.target='_blank';l.rel='noopener noreferrer nofollow';links.append(l);}if(links.children.length)box.append(links);}
 const actions=make('div',undefined,'area-actions');
 const chat=(label)=>{if(a&&!d.own){const b=button(label,()=>openPrivateChat(a.key),actions);b.className='opy-primary';}};
 if(type==='mercado'&&!x.sold&&a&&!d.own){const b=button(x.member?'Tenho interesse':'Falar com quem vende',()=>marketInterest(a.key,x.title),actions);b.className='opy-primary';}
 if(x.member&&d.own){const l=make('a','Editar anúncio','preview-secondary');l.href=areaLink(type,{anunciar:x.id,id:''});actions.append(l);}
 if(x.member&&d.canRemove)button(d.own?'Remover anúncio':'Remover anúncio (moderação)',async()=>{if(!confirm(d.own?'Remover este anúncio? As fotos e as avaliações também saem.':'Remover o anúncio de '+(a?.name||'outra pessoa')+'? A remoção fica no registro da gestão.'))return;await api({action:'market_delete',id:x.id});location.href=location.pathname;},actions);
 if(type==='empregos'&&x.open)chat('Candidatar-se pelo chat');
 if(type==='coletas'){chat('Falar com quem organiza');actions.append(make('p','Contribuições pela 2.0 ainda não estão disponíveis; nenhum pagamento é feito por esta tela.','area-note'));}
 if(type==='eventos'){const url=areaICS(x);if(url){const l=make('a','Adicionar à agenda','preview-secondary');l.href=url;l.download='evento-etnias-'+x.id+'.ics';actions.append(l);}}
 if(actions.children.length)box.append(actions);
 if(x.member)box.append(marketReviews(x,d,box));
 box.append(areaAuthor(a,type==='mercado'?'Vendido por':type==='paginas'?'Responsável:':type==='empregos'?'Vaga de':type==='coletas'?'Organizado por':'Por'));
 return box;
}
// Mercado dos membros: estrelas, interesse pelo chat (mensagem sugerida e editável, nada é enviado sozinho),
// avaliações (uma por conta, editável) e o formulário de anúncio. Sem carrinho nem pagamento.
const marketStars=r=>'★ '+r.avg.toLocaleString('pt-BR')+' · '+plural(r.count,'avaliação','avaliações');
function marketInterest(key,title){try{sessionStorage.setItem('opy_chat_draft',JSON.stringify({key,text:'Olá! Tenho interesse no seu anúncio "'+title+'" no Mercado do Etnias. Ainda está disponível?'}));}catch{}openPrivateChat(key);}
function marketReviews(x,d,box){
 const sec=make('section',undefined,'market-reviews');sec.setAttribute('aria-labelledby','market-reviews-title');const h=make('h2','Avaliações');h.id='market-reviews-title';sec.append(h);
 if(!d.reviews.length)sec.append(make('p',d.own?'Seu anúncio ainda não recebeu avaliações.':'Ninguém avaliou ainda. Já negociou com esta pessoa? Conte como foi.','area-sub'));
 const ul=make('ul',undefined,'market-review-list');
 for(const r of d.reviews){const li=make('li');const who=make('a',undefined,'area-author-link');who.href='/perfil/?u='+encodeURIComponent(r.key);who.append(avatarNode(r.name,r.avatar,28),make('span',r.own?'Você':r.name));const st=make('span','★'.repeat(r.stars)+'☆'.repeat(5-r.stars),'market-review-stars');st.setAttribute('role','img');st.setAttribute('aria-label',r.stars+' de 5 estrelas');li.append(who,st);if(r.text)li.append(noI18n(make('p',r.text)));li.append(make('small',date(r.at),'area-sub'));ul.append(li);}
 if(d.reviews.length)sec.append(ul);
 if(d.own)return sec;
 const f=make('form',undefined,'set-verify market-review-form');const fs=make('fieldset',undefined,'market-stars');fs.append(make('legend',d.myReview?'Sua avaliação':'Avaliar'));const row=make('div',undefined,'market-stars-row');
 for(let n=5;n>=1;n--){const i=make('input',undefined,'opy-sr-only');i.type='radio';i.name='stars';i.value=String(n);i.id='market-star-'+n;i.required=true;if(d.myReview?.stars===n)i.checked=true;const l=make('label','★');l.htmlFor=i.id;l.title=plural(n,'estrela','estrelas');l.append(make('span',plural(n,'estrela','estrelas'),'opy-sr-only'));row.append(i,l);}
 fs.append(row);const lt=make('label','Comentário (opcional)');const ta=make('textarea');ta.maxLength=300;ta.rows=2;ta.value=d.myReview?.text||'';lt.append(ta);
 const send=make('button',d.myReview?'Atualizar avaliação':'Enviar avaliação','opy-primary');send.type='submit';f.append(fs,lt,send);
 f.onsubmit=async e=>{e.preventDefault();send.disabled=true;try{const r=await api({action:'market_review',id:x.id,stars:Number(f.elements.stars.value),text:ta.value});toast('Avaliação salva');box.replaceWith(areaDetail('mercado',AREA_META.mercado,r));}catch(err){showError(err.message);}finally{send.disabled=false;}};
 sec.append(f);return sec;
}
function marketForm(d,editing){
 const x=editing?d.item:null;const back=make('a','← Mercado','area-back');back.href=location.pathname;
 if(editing&&!d.own)return emptyState('Somente quem anunciou pode editar','Este anúncio é de outra pessoa.',[['Voltar ao Mercado',location.pathname]]);
 const f=make('form',undefined,'area-detail set-verify market-form');f.append(back,make('h2',editing?'Editar anúncio':'Anunciar no Mercado'));
 const field=(label,value,max,rows,required=true)=>{const l=make('label',label);const i=make(rows?'textarea':'input');i.value=value||'';i.maxLength=max;i.required=required;if(rows)i.rows=rows;l.append(i);f.append(l);return i;};
 const title=field('Título',x?.title,100),description=field('Descrição',x?.description,2000,5),price=field('Preço',x?.price,40);price.placeholder='Ex.: R$ 80 ou A combinar';
 const lc=make('label','Categoria');const cat=make('select');cat.required=true;cat.append(new Option('Escolha uma categoria',''),...d.categoriesFixed.map(c=>new Option(c,c,false,c===x?.category)));lc.append(cat);f.append(lc);
 const place=field('Cidade/UF (opcional)',x?.location,80,0,false);place.placeholder='Ex.: Manaus/AM';
 const kept=(x?.photoIds||[]).map((id,k)=>({id,url:x.images[k]})),added=[];
 const fotos=make('div',undefined,'market-photos');const pick=make('input');pick.type='file';pick.multiple=true;pick.accept='image/png,image/jpeg,image/webp,image/gif';const lp=make('label','Fotos (até 4)');lp.append(pick);
 const paint=()=>{fotos.replaceChildren(...[...kept.map(p=>[p.url,()=>kept.splice(kept.indexOf(p),1)]),...added.map(p=>[p.data,()=>added.splice(added.indexOf(p),1)])].map(([src,drop],k)=>{const fig=make('figure');const img=make('img');img.src=src;img.alt='Foto '+(k+1);const rm=make('button','✕','market-photo-remove');rm.type='button';rm.setAttribute('aria-label','Tirar a foto '+(k+1));rm.onclick=()=>{drop();paint();pick.focus();};fig.append(img,rm);return fig;}));lp.hidden=kept.length+added.length>=4;};
 pick.onchange=async()=>{const files=[...pick.files];pick.value='';try{if(kept.length+added.length+files.length>4)throw Error('Escolha até 4 fotos por anúncio.');for(const file of files){const p=await readSlot(file,900*1024);if(!/^data:image\/(png|jpeg|gif|webp);/.test(p.data))throw Error('As fotos precisam ser PNG, JPG, GIF ou WebP.');added.push(p);}}catch(e){showError(e.message);}paint();};
 paint();f.append(lp,fotos,make('p','Sem pagamento pelo site: quem tiver interesse fala com você pelo chat.','area-note'));
 const save=make('button',editing?'Salvar alterações':'Publicar anúncio','opy-primary');save.type='submit';const st=make('p','','area-note');st.setAttribute('role','status');f.append(save,st);
 f.onsubmit=async e=>{e.preventDefault();save.disabled=true;st.textContent='Salvando…';try{const r=await api({action:'market_save',...(editing?{id:x.id,keepPhotos:kept.map(p=>p.id)}:{}),title:title.value,description:description.value,price:price.value,category:cat.value,location:place.value,photos:added.map(p=>({name:p.name,data:p.data}))});location.href=location.pathname+'?id='+encodeURIComponent(r.item.id);}catch(err){st.textContent=err.message;showError(err.message);save.disabled=false;}};
 return f;
}
function openingVariantFor(v){
 const s=String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 if(/\b(ela|dela|mulher|feminino|feminina)\b/.test(s))return 'mulher';
 if(/\b(ele|dele|homem|homen|masculino)\b/.test(s))return 'homem';
 return 'default';
}
let openingLaunched=false,openingPending=null;
function syncOpeningVariant(pronouns){
 const v=openingVariantFor(pronouns);
 try{localStorage.setItem('opy-opening-variant',v);}catch{}
 if(openingPending){const fn=openingPending;openingPending=null;fn(v);}
}
function render(){if(!state)return;syncOpeningVariant(state.me?.pronouns);syncReactionSet();setTimeout(watchSponsored,0);const areaApp=$('#area-app');if(areaApp)renderArea(areaApp);window.OpyI18n?.sync(state.i18n);liveUi(liveMode);rememberAccount(state.me);window.OpyConexao?.mount?.();
 all('[data-community-name]').forEach(el=>el.textContent=state.me.name);all('[data-community-username]').forEach(el=>el.textContent='@'+state.me.username);all('[data-community-avatar]').forEach(el=>{const avSrc=state.me.avatar?mediaVariantUrl(state.me.avatar,128):defaultAvatarUrl(state.me.name);if(el.querySelector('img')?.getAttribute('src')!==avSrc){const im=make('img');im.src=avSrc;im.alt='';im.width=36;im.height=36;im.decoding='async';el.replaceChildren(im);}el.title=state.me.name;});all('[data-community-contact]').forEach(el=>{const digits=state.me.phone||'';const phone=digits.length>=10?digits.replace(/(\d{2})(\d{4,5})(\d{4})/,'($1) $2-$3'):'não informado nesta conta';el.textContent='Chave Google: '+(state.me.googleKey||'não informada nesta conta')+' · Telefone: '+phone;});
 const pForm=$('#profile-edit-form');
 if(pForm&&!pForm.contains(document.activeElement)){
  if($('#profile-edit-name'))$('#profile-edit-name').value=state.me.name||'';
  if($('#profile-edit-povo')){const b=state.me.belonging||'';all('#profile-edit-form input[name=belonging]').forEach(r=>{r.checked=r.value===b;r.onchange=()=>{$('#profile-edit-povo-label').hidden=r.value!=='indigena';if(r.value==='indigena')$('#profile-edit-povo').focus();};});$('#profile-edit-povo').value=state.me.povo||'';$('#profile-edit-povo-label').hidden=b!=='indigena';const dl=$('#povos-list');if(dl&&dl.children.length!==(state.povos||[]).length)dl.replaceChildren(...(state.povos||[]).map(n=>new Option(n)));}
  if($('#profile-edit-affiliation'))$('#profile-edit-affiliation').value=state.me.affiliation||'';
  if($('#profile-edit-pronouns'))$('#profile-edit-pronouns').value=state.me.pronouns||'';
  if($('#profile-edit-city')&&state.me.location!==undefined){const [ct='',uf='']=String(state.me.location||'').split(',').map(s=>s.trim());$('#profile-edit-city').value=ct;if($('#profile-edit-uf'))$('#profile-edit-uf').value=uf;}
  if($('#profile-edit-bio'))$('#profile-edit-bio').value=state.me.bio||'';
 }
 const prInput=$('#profile-edit-pronouns');
 if(prInput&&!$('#profile-edit-pronouns-hint')){
  prInput.removeAttribute('list');
  prInput.placeholder='Ex.: ele, ela, homem, mulher, lgbt';
  const hint=make('p','Opcional. Digite livremente (ex.: ele, ela, homem, mulher, lgbt). Define também a variante do vídeo de abertura.','pf-hint');
  hint.id='profile-edit-pronouns-hint';
  prInput.setAttribute('aria-describedby',hint.id);
  (prInput.closest('label')||prInput).after(hint);
 }
 const cList=communitiesList();
 const commTarget=$('#preview-community-target');
 if(commTarget&&(cList.length||state.myPages?.length)){
  const prev=commTarget.value;
  const joined=cList.filter(c=>c.joined);
  commTarget.replaceChildren(new Option('Feed geral da aldeia',''),...joined.map(c=>new Option(`Comunidade: ${c.name}${(c.visibility||c.privacy)==='private'?' (Privada)':''}`,c.id)),...(state.myPages||[]).map(p=>new Option(`Como Página: ${p.name}`,'page:'+p.id)));
  if([...commTarget.options].some(o=>o.value===prev))commTarget.value=prev;
 }
 const chatHeaderLink=$('.messages-notification-container a');
 if(chatHeaderLink){
  let badge=$('.opy-header-badge',chatHeaderLink);
  const count=state.unreadChatCount||0;
  if(count>0){if(!badge){badge=make('span',undefined,'opy-header-badge');chatHeaderLink.append(badge);}badge.textContent=count>99?'99+':String(count);}
  else if(badge)badge.remove();
 }
 paintRequests();
 const notifCount=state.unreadNotifications||0;
 // Número no ícone do app instalado (avisos + conversas), onde o sistema oferece.
 {const n=notifCount+(state.unreadChatCount||0);try{if(n&&navigator.setAppBadge)navigator.setAppBadge(n).catch(()=>{});else if(!n&&navigator.clearAppBadge)navigator.clearAppBadge().catch(()=>{});}catch{}}
 const notifHeaderLink=$('.opy-notifs-toggle')||$('.notification-container a');
 if(notifHeaderLink){
  let badge=$('.opy-header-badge',notifHeaderLink);
  notifHeaderLink.classList.toggle('has-notifs',notifCount>0);
  if(notifCount>0){
   if(!badge){badge=make('span',undefined,'opy-header-badge');notifHeaderLink.append(badge);}
   badge.textContent=notifCount>99?'99+':String(notifCount);
   const lbl=`Avisos (${plural(notifCount,'não lido','não lidos')})`;notifHeaderLink.setAttribute('aria-label',lbl);notifHeaderLink.title=lbl;
   if((lastNotifCount!==null&&notifCount>lastNotifCount)||(lastNotifCount===null&&notifCount>0))ringMaraca(notifHeaderLink);
  }
  else{
   if(badge)badge.remove();
   notifHeaderLink.classList.remove('is-ringing');
   notifHeaderLink.setAttribute('aria-label','Avisos (maracá)');notifHeaderLink.title='Avisos (maracá)';
  }
  lastNotifCount=notifCount;
 }
 if($('.opy-notifs')?.open&&notifData.loaded&&notifData.lastCount!==notifCount)loadNotifications(true);
 paintNotifsPopover();
 paintCommunity();paintRail();
 paintAvailability();
 paintAnnouncements();
 renderCommunities();
 const stories=$('#story-list');if(stories&&Array.isArray(state.stories)){
  // Stories em anel: círculo com a foto, borda viva quando ainda não visto, cinza depois. A mídia aparece no visualizador.
  stories.replaceChildren();const create=button('',()=>window.OpyCreator?window.OpyCreator.open('story'):openStorySheet(),stories);create.classList.add('story-pill','story-create');
  const myRing=make('span',undefined,'story-ring');myRing.append(avatarNode(state.me.name,state.me.avatar,56),make('b','+','story-plus'));create.append(myRing,make('strong','Seu story'));create.setAttribute('aria-label','Criar story');
  // Quem está ao vivo aparece primeiro no anel, com o selo, e abre a transmissão.
  for(const l of (state.lives||[]).filter(l=>!l.own)){const card=button('',()=>openLiveViewer({id:l.postId,author:l.author,avatar:l.avatar,live:{format:l.format}}),stories);card.classList.add('story-pill','is-live');const ring=make('span',undefined,'story-ring');ring.append(avatarNode(l.author,l.avatar,56),make('b','AO VIVO','story-live'));card.append(ring,make('strong',l.author.split(' ')[0]));card.setAttribute('aria-label',`Assistir à live de ${l.author}`);}
  const byAuthor=new Map();for(const item of state.stories){const k=item.authorKey||item.author;if(!byAuthor.has(k))byAuthor.set(k,[]);byAuthor.get(k).push(item);}
  // Quem ainda tem story não visto vem primeiro; quem já foi assistido vai para o fim da fila (ordem estável dentro de cada grupo).
  const groups=[...byAuthor.values()].map(g=>[g,g.every(x=>seenStories.has(x.id))]).sort((a,b)=>a[1]-b[1]);
  for(const [group] of groups){
   const item=group[0];const allSeen=group.every(s=>seenStories.has(s.id));
   const card=button('',()=>window.OpyStories?.open((group.find(s=>!seenStories.has(s.id))||item).id),stories);card.classList.add('story-pill');if(allSeen)card.classList.add('is-seen');
   const ring=make('span',undefined,'story-ring');ring.append(avatarNode(item.author,item.avatar,56));if(group.length>1)ring.append(make('b',String(group.length),'story-count'));
   card.append(ring,make('strong',item.own?'Você':item.author.split(' ')[0]));card.setAttribute('aria-label',`Ver ${plural(group.length,'story','stories')} de ${item.author}`+(allSeen?' (já visto)':''));
  }
  if(!state.stories.length)stories.append(make('p','Compartilhe o primeiro story da comunidade.','story-empty'));
 }
 const feedEl=$('#preview-feed');if(feedEl){const fs=feedState();
  const saved=document.body.dataset.previewRoute==='saved-posts';
  const params=feedParams(saved);const key=new URLSearchParams(params).toString();
  if(fs.key!==key){
   fs.key=key;fs.hasMore=false;fs.pending=[];
   if(!key){fs.posts=state.posts;fs.hasMore=!!state.postsHasMore;fs.loading=false;}
   else{fs.posts=[];fs.loading=true;feedEl.setAttribute('aria-busy','true');apiGet({view:'posts',...params}).then(d=>{if(fs.key!==key)return;fs.posts=d.posts;fs.hasMore=d.hasMore;fs.loading=false;render();}).catch(e=>{fs.loading=false;feedEl.removeAttribute('aria-busy');showError(e.message);});}
  }else if(!key){
   // Publicações novas que chegam pela atualização periódica não empurram o que a pessoa está lendo: viram a pílula "novas publicações".
   const newest=fs.posts[0]?.createdAt||0;const fresh=state.posts.filter(p=>p.createdAt>newest&&!fs.posts.some(q=>q.id===p.id));
   if(fresh.length&&window.scrollY>400&&!fresh.some(p=>p.own)){fs.pending=fresh;}
   else{fs.pending=[];fs.posts=mergePage(fs.posts,state.posts);if(state.postsHasMore&&fs.posts.length<=state.posts.length)fs.hasMore=true;}
  }
  if(!fs.loading)feedEl.removeAttribute('aria-busy');
  paintNewPostsPill(fs);
  const posts=fs.posts;
  const locBox=$('.feed-location');if(locBox)locBox.hidden=view!=='location';
  function renderCampaignBanner(items,slotIdx=0){
 const wrap=make('aside',undefined,'opy-campaign-banner');
 wrap.setAttribute('aria-label','Campanha institucional em destaque');
 let cur=slotIdx%items.length,paused=false;
 const shell=make('div',undefined,'opy-cb-shell');
 const track=make('div',undefined,'opy-cb-stage');
 const dots=items.length>1?make('div',undefined,'opy-cb-dots'):null;
 const paint=()=>{
  const c=items[cur];
  track.replaceChildren();
  const card=c.link?make('a',undefined,'opy-cb-card'):make('div',undefined,'opy-cb-card');
  if(c.link)card.href=c.link;
  const media=make('div',undefined,'opy-cb-media');
  if(c.mediaUrl){
   const im=document.createElement('img');im.src=mediaVariantUrl(c.mediaUrl,960);im.alt=c.title;im.loading='lazy';im.decoding='async';media.append(im);
  }
  const meta=make('div',undefined,'opy-cb-meta');
  const copy=make('div',undefined,'opy-cb-copy');
  const title=make('h3',c.title,'opy-cb-title');
  const desc=c.text?make('p',c.text,'opy-cb-desc'):null;
  copy.append(title);if(desc)copy.append(desc);
  const pill=make('span',c.badge||'Destaque','opy-cb-badge');
  meta.append(copy,pill);
  const playMetric=make('span','▷ '+(c.cta||'Destaque'),'opy-cb-metric');
  media.append(playMetric);
  card.append(media,meta);
  track.append(card);
  if(dots){
   dots.replaceChildren();
   items.forEach((_,idx)=>{
    const d=button('',()=>go(idx),dots);d.type='button';d.className='opy-cb-dot'+(idx===cur?' is-on':'');
    d.setAttribute('aria-label',`Campanha ${idx+1} de ${items.length}`);
   });
  }
 };
 const go=idx=>{cur=(idx+items.length)%items.length;paint();};
 shell.append(track);
 if(items.length>1){
  const prev=button('‹',()=>go(cur-1),shell);prev.type='button';prev.className='opy-cb-nav is-prev';prev.setAttribute('aria-label','Campanha anterior');
  const next=button('›',()=>go(cur+1),shell);next.type='button';next.className='opy-cb-nav is-next';next.setAttribute('aria-label','Próxima campanha');
 }
 wrap.append(shell);
 if(dots)wrap.append(dots);
 paint();
 if(items.length>1&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
  wrap.addEventListener('mouseenter',()=>{paused=true;});
  wrap.addEventListener('mouseleave',()=>{paused=false;});
  wrap.addEventListener('focusin',()=>{paused=true;});
  wrap.addEventListener('focusout',()=>{paused=false;});
  const timer=setInterval(()=>{if(!wrap.isConnected){clearInterval(timer);return;}if(!paused)go(cur+1);},7000);
 }
 return wrap;
}
  const welcome=!key&&!saved?welcomeCard():null;
  const postSig=p=>JSON.stringify([state.presence?.[p.authorKey]||'',(p.comments||[]).map(c=>state.presence?.[c.authorKey]||'').join(),p.media?.kind==='video'||p.repostOf?.media?.kind==='video'?state.me?.videoAutoplay:'',p.sponsored?.boostId,p.reaction,p.comments?.length,p.comments?.map(c=>[c.id,c.likes,c.liked,c.text]),p.saved,p.editedAt,p.live?.active,p.live?.recording,p.following,p.shares,p.reactions,p.media?.url,p.media?.processing,p.text,p.poll?.counts,p.repostOf?.id,expandedComments.has(p.id),replyTargets.has(p.id)]);
  // O patrocinado fica o mesmo enquanto a pessoa lê: o rodízio do servidor só vale na próxima abertura do feed (sem redesenhar a lista).
  if(!key&&!saved&&fs.sponsored===undefined&&state.sponsored!==undefined)fs.sponsored=state.sponsored||null;
  const sponsoredPost=!key&&!saved?(fs.sponsored||null):null;
  const frameSig=JSON.stringify([key,saved,suggestionsClosed,fs.loading,fs.hasMore,view,fs.pinned?.id,welcome?.dataset.sig||'',posts.map(p=>p.id),sponsoredPost?.id||'',state.feedCampaigns||null]);
  const sugSig=JSON.stringify((state.directory||[]).map(p=>p.key+p.following));
  const feedSig=frameSig+sugSig+posts.map(postSig).join('');
  // Só a publicação que mudou (curtida, comentário, edição) é trocada no lugar: o resto do feed e a posição de leitura ficam como estão.
  if(feedEl.dataset.sig!==feedSig&&feedEl.dataset.frame===frameSig&&feedEl._sigs){
   for(const p of posts){const sig=postSig(p);if(feedEl._sigs.get(p.id)!==sig){const card=document.getElementById('post-'+p.id);if(card){const draft=$('.preview-comment-form input',card)?.value||'';const fresh=renderPost(p);const input=$('.preview-comment-form input',fresh);if(input&&draft&&!input.value)input.value=draft;const playing=captureMedia(card);card.replaceWith(fresh);resumeMedia(fresh,playing);}feedEl._sigs.set(p.id,sig);}}
   if(feedEl.dataset.sug!==sugSig){feedEl.dataset.sug=sugSig;const old=$('.opy-suggest',feedEl);const sug=!key&&!saved&&!suggestionsClosed?suggestionsRow():null;if(old&&sug)old.replaceWith(sug);else if(old)old.remove();}
   feedEl.dataset.sig=feedSig;
  }
  if(feedEl.dataset.sig!==feedSig){feedEl.dataset.sig=feedSig;feedEl.dataset.frame=frameSig;feedEl.dataset.sug=sugSig;feedEl._sigs=new Map(posts.map(p=>[p.id,postSig(p)]));
  const drafts=new Map(all('.community-post',feedEl).map(card=>[card.id,{text:$('.preview-comment-form input',card)?.value||'',open:!$('.preview-comment-form',card)?.hidden}]));
  const feed=feedEl;
  // Aba Vídeos: grade no formato rápido (preview/videos.js); o toque abre um vídeo por tela.
  const vgrid=view==='videos'&&!saved&&posts.length&&window.OpyVideos;
  const cards=vgrid?[window.OpyVideos.grid(posts)]:posts.map(p=>renderPost(p));
  const fc=state.feedCampaigns;
  const fcItems=!vgrid&&!saved&&fc?.enabled!==false&&Array.isArray(fc?.items)?fc.items:[];
  const fcPos=fc?.position||'feed_only';
  const fcEvery=Number(fc?.interval)>=3?Number(fc.interval):10;
  if(fcItems.length&&!key&&(fcPos==='feed_only'||fcPos==='below_stories_and_feed')&&cards.length>=fcEvery){
   const totalSlots=Math.floor(cards.length/fcEvery);
   for(let s=totalSlots;s>=1;s--)cards.splice(s*fcEvery,0,renderCampaignBanner(fcItems,fcPos==='below_stories_and_feed'?s:s-1));
  }
  if(!vgrid&&!key&&!saved&&!suggestionsClosed){const sug=suggestionsRow();if(sug)cards.splice(Math.min(2,cards.length),0,sug);}
  if(!vgrid&&sponsoredPost&&!posts.some(p=>p.id===sponsoredPost.id)){const sp=renderPost(sponsoredPost);sp.id='sponsored-'+sponsoredPost.id;cards.splice(Math.min(4,cards.length),0,sp);}
  if(welcome)cards.unshift(welcome);
  if(fcItems.length&&(fcPos==='below_stories'||fcPos==='below_stories_and_feed')&&['news','following'].includes(view)){
   const topBanner=renderCampaignBanner(fcItems,0);
   topBanner.classList.add('is-top-banner');
   cards.unshift(topBanner);
  }
  if(fs.pinned&&!posts.some(p=>p.id===fs.pinned.id)){const wrap=make('section',undefined,'opy-pinned');wrap.setAttribute('aria-label','Publicação aberta pelo link');const bar=make('div',undefined,'opy-pinned-bar');bar.append(make('strong','Publicação'));const back=button('Ver feed',()=>{fs.pinned=null;history.replaceState(null,'',location.pathname+location.search);render();},bar);back.className='pf-link';wrap.append(bar,renderPost(fs.pinned));cards.unshift(wrap);}
  feed.replaceChildren(...cards);
  if(fs.loading&&!posts.length)feed.append(make('div',undefined,'opy-skeleton'),make('div',undefined,'opy-skeleton'));
  all('.community-post',feed).forEach(card=>{const draft=drafts.get(card.id);if(draft){const di=$('.preview-comment-form input',card);if(!di)return;di.value=draft.text;di.dispatchEvent(new Event('input'));const form=$('.preview-comment-form',card);if(form)form.hidden=!draft.open;const toggle=card.querySelector('[aria-controls="'+form?.id+'"]');if(toggle)toggle.setAttribute('aria-expanded',String(!!draft.open));}});
  if(!posts.length&&!fs.loading){
   const showView=v=>$(`[data-feed-view="${v}"]`)?.click();
   feed.append(saved?emptyState('Nada salvo ainda','Toque no marcador de uma publicação para guardá-la aqui e ler depois.',[['Ir para o feed','/']])
    :view==='following'&&!(state.directory||[]).some(p=>!p.own&&(p.following||p.friendStatus==='friends'))?emptyState('Você ainda não segue ninguém','Siga pessoas para ver aqui o que elas publicam.',[['Explorar publicações',()=>showView('news')]])
    :view==='location'?emptyState('Nenhuma publicação com esse local','As pessoas informam o local ao publicar. Tente outro nome de cidade, região ou território.')
    :view==='audio'?emptyState('Nenhum áudio ainda','Quando alguém publicar cantos, relatos em voz ou áudios, eles aparecem aqui.',[['Ver tudo',()=>showView('news')]])
    :view==='files'?emptyState('Nenhum arquivo ainda','Documentos e registros do acervo aparecem aqui.',[['Ver tudo',()=>showView('news')]])
    :view==='live'?emptyState('Ninguém ao vivo agora','Lives em andamento e gravações de lives aparecem aqui.',[['Ver tudo',()=>showView('news')]])
    :emptyState('Nada neste filtro','Ainda não há publicações deste tipo.',[['Ver tudo',()=>showView('news')]]));
  }
  if(fs.restoreY){const y=fs.restoreY,anchor=fs.restoreAnchor;fs.restoreY=0;fs.restoreAnchor=null;
   // Alinha a publicação âncora e repete enquanto fotos e vídeos acima ganham altura; para se a pessoa já rolou.
   let placed=null;const align=()=>{if(placed!==null&&Math.abs(window.scrollY-placed)>2)return;const card=anchor&&document.getElementById(anchor.id);const target=card?Math.max(0,card.getBoundingClientRect().top+window.scrollY-anchor.top):y;window.scrollTo(0,target);placed=window.scrollY;};
   requestAnimationFrame(align);[400,1200,2500].forEach(ms=>setTimeout(align,ms));}
  if(posts.length&&fs.hasMore){const more=button('Ver publicações anteriores',loadMoreFeed,feed);more.className='feed-more';more.id='feed-more';if('IntersectionObserver' in window){new IntersectionObserver((entries,obs)=>{if(entries[0].isIntersecting){obs.disconnect();more.click();}},{rootMargin:'600px 0px'}).observe(more);}}
  }
 }
 renderProfile();
 renderDockChat();
 const join=$('[data-community-join]');if(join&&!$('#communities-workspace')){join.textContent=state.group.joined?'Sair do grupo':'Participar do grupo';join.setAttribute('aria-pressed',String(state.group.joined));}if($('[data-community-members]')&&!$('#communities-workspace'))$('[data-community-members]').textContent=state.group.count+' participante(s) neste ambiente.';
 const results=$('#preview-search-results');if(results){
  const rawQuery=new URLSearchParams(location.search).get('query')||'';
  if($('#search-page-input')&&document.activeElement!==$('#search-page-input'))$('#search-page-input').value=rawQuery;
  const query=rawQuery.toLocaleLowerCase('pt-BR');
  results.replaceChildren();
  if(!rawQuery.trim()){
   // Sem termo: Explorar, uma grade de fotos recentes da rede e as comunidades com mais gente.
   if(!exploreData.loaded){exploreData.loaded=true;apiGet({view:'posts',kind:'photos',limit:30}).then(d=>{exploreData.posts=d.posts;render();}).catch(e=>showError(e.message));}
   const sec=make('section',undefined,'search-result-group opy-explore');sec.append(make('h2','Explorar'));
   const grid=make('div',undefined,'opy-explore-grid');
   for(const p of exploreData.posts){const u=(p.images&&p.images[0])||p.image||(p.media?.kind==='image'?p.media.url:'');if(!u)continue;const a=make('a',undefined,'opy-explore-tile');a.href='/#post-'+p.id;a.setAttribute('aria-label','Publicação de '+p.author);const img=make('img');img.src=thumbUrl(u,480);img.alt='';img.loading='lazy';img.decoding='async';a.append(img);if(p.images&&p.images.length>1)a.append(make('span','▣','opy-explore-multi'));grid.append(a);}
   if(grid.children.length)sec.append(grid);else sec.append(make('p',exploreData.posts.length||!exploreData.loaded?'Ainda não há fotos publicadas.':'Carregando fotos…','pf-empty'));
   results.append(sec);
   const top=communitiesList().slice().sort((a,b)=>(b.membersCount||0)-(a.membersCount||0)).slice(0,6);
   if(top.length){const cs=make('section',undefined,'search-result-group');cs.append(make('h2','Comunidades com mais gente'));for(const c of top){const row=make('a',undefined,'search-community-link');row.href='/grupos/?c='+encodeURIComponent(c.id);row.append(make('strong',c.name),make('small',plural(c.membersCount||0,'participante','participantes')));cs.append(row);}results.append(cs);}
  }else{
  const matchedComms=(communitiesList()).filter(c=>(c.name+' '+c.description+' '+c.category).toLocaleLowerCase('pt-BR').includes(query));
  if(matchedComms.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Comunidades'));
   for(const c of matchedComms){
    const row=make('a',undefined,'search-community-link');row.href='/grupos/?c='+encodeURIComponent(c.id);
    row.append(make('strong',`${c.name} (${(c.visibility||c.privacy)==='private'?'Privada':'Pública'})`),make('p',c.description),make('small',`${c.category} · ${c.membersCount} participante(s)`));
    sec.append(row);
   }
   results.append(sec);
  }
  if(searchData.q!==rawQuery){searchData.q=rawQuery;searchData.people=[];searchData.posts=[];searchData.blogs=[];searchData.blogArticles=[];searchData.events=[];searchData.jobs=[];searchData.coletas=[];if(rawQuery.trim()){searchData.loading=true;apiGet({view:'search',q:rawQuery}).then(d=>{if(searchData.q!==rawQuery)return;searchData.people=d.people;searchData.posts=d.posts;searchData.blogs=d.blogs||[];searchData.blogArticles=d.blogArticles||[];searchData.events=d.events||[];searchData.jobs=d.jobs||[];searchData.coletas=d.coletas||[];searchData.loading=false;render();}).catch(e=>{searchData.loading=false;showError(e.message);});}}
  const matchedPeople=searchData.people;
  if(matchedPeople.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Pessoas na comunidade'));
   for(const p of matchedPeople){
    const row=make('div',undefined,'community-member-row');
    const b=make('button',undefined,'community-person');b.type='button';b.onclick=()=>openProfile(p.key,p.name,p.avatar);
    const lbl=make('strong',p.name+(p.username?' · @'+p.username:'')+(p.affiliation?` · ${p.affiliation}`:''));
    if(p.verified)lbl.append(' ',verifiedBadge('Conta verificada'));
    b.append(avatarNode(p.name,p.avatar,36),lbl);
    row.append(b);sec.append(row);
   }
   results.append(sec);
  }
  const matchedBlogs=searchData.blogs||[];
  if(matchedBlogs.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Blogs'));
   for(const b of matchedBlogs){const a=make('a',undefined,'search-community-link');a.href='/blogs/?b='+encodeURIComponent(b.slug||b.id);a.append(make('strong',b.title),make('p',b.description),make('small','Por '+b.author));sec.append(a);}
   results.append(sec);
  }
  const matchedArticles=searchData.blogArticles||[];
  if(matchedArticles.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Artigos de Blogs'));
   for(const aItem of matchedArticles){const a=make('a',undefined,'search-community-link');a.href='/blogs/?a='+encodeURIComponent(aItem.id);a.append(make('strong',aItem.title),aItem.subtitle?make('p',aItem.subtitle):'',make('small',`${aItem.author} · ${aItem.blogTitle}`));sec.append(a);}
   results.append(sec);
  }
  const matchedEvents=searchData.events||[];
  if(matchedEvents.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Eventos'));
   for(const ev of matchedEvents){const a=make('a',undefined,'search-community-link');a.href=ev.href||('/eventos/?e='+encodeURIComponent(ev.id));a.append(make('strong',ev.title),ev.placeLabel?make('p',ev.placeLabel):'',make('small',[ev.category,ev.organizer?.name||ev.pageName||ev.authorName].filter(Boolean).join(' · ')));sec.append(a);}
   results.append(sec);
  }
  const matchedJobs=searchData.jobs||[];
  if(matchedJobs.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Vagas de Emprego'));
   for(const jb of matchedJobs){const a=make('a',undefined,'search-community-link');a.href=jb.href||('/empregos/?v='+encodeURIComponent(jb.id));a.append(make('strong',jb.title),jb.employerName?make('p',jb.employerName):'',make('small',[jb.area,jb.placeLabel,jb.salaryLabel].filter(Boolean).join(' · ')));sec.append(a);}
   results.append(sec);
  }
  const matchedColetas=searchData.coletas||[];
  if(matchedColetas.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Campanhas do Coleta'));
   for(const col of matchedColetas){const a=make('a',undefined,'search-community-link');a.href='/coletas/?c='+encodeURIComponent(col.id);a.append(make('strong',col.title),col.objective?make('p',col.objective):'',make('small',[col.categoryName,col.pct+'% da meta',col.responsibleName].filter(Boolean).join(' · ')));sec.append(a);}
   results.append(sec);
  }
  const posts=searchData.posts;
  if(posts.length){
   const sec=make('section',undefined,'search-result-group');sec.append(make('h2','Publicações'));
   for(const p of posts){const a=make('a');a.href='/#post-'+p.id;a.append(make('strong',p.author+(p.communityName?' · '+p.communityName:'')),make('p',p.text.slice(0,240)),make('small',date(p.createdAt)));sec.append(a);}
   results.append(sec);
  }
  if(searchData.loading)results.append(make('p','Buscando…','pf-empty'));
  else if(!matchedComms.length&&!matchedPeople.length&&!posts.length&&!matchedBlogs.length&&!matchedArticles.length&&!matchedEvents.length&&!matchedJobs.length&&!matchedColetas.length)results.append(emptyState('Nada encontrado para “'+rawQuery+'”','Confira a grafia ou tente uma palavra mais curta, como o nome de uma pessoa, povo ou tema.',[['Ver comunidades','/grupos/']]));

  }
 }
 const notices=$('#community-notifications');if(notices){
  // Notificações agregadas vêm do servidor; abrir a página marca as não acionáveis como vistas e recarrega se chegarem novas.
  loadNotifications(notifData.loaded&&notifData.lastCount!==notifCount);
  const item=notificationCard;
  notices.replaceChildren(...notifData.items.map(item));
  if(state.pushPublicKey&&'serviceWorker' in navigator&&'PushManager' in window&&!pushSub)notices.prepend(pushCard());
  if(notifData.loading&&!notifData.items.length)notices.append(make('div',undefined,'opy-skeleton'),make('div',undefined,'opy-skeleton'));
  else if(!notifData.items.length)notices.append(emptyState('Tudo em silêncio por aqui','Quando alguém pedir sua amizade, convidar você para uma comunidade ou interagir com o que você publicou, o Maracá avisa aqui.',[['Encontrar pessoas','/search/'],['Ver comunidades','/grupos/']]));
 }
 if(state.saberes){let myCount=0;all('[data-saber-enroll]').forEach(b=>{const info=state.saberes[b.dataset.saberEnroll]||{enrolled:false,count:0};if(info.enrolled)myCount++;b.setAttribute('aria-pressed',String(info.enrolled));b.textContent=info.enrolled?'Inscrito na trilha (avaliação)':'Inscrever-se na trilha';const meta=$(`[data-saber-count="${b.dataset.saberEnroll}"]`);if(meta)meta.textContent=info.count?`${info.count} inscrição(ões) nesta homologação`:'Em avaliação';});if($('#opy-saberes-summary'))$('#opy-saberes-summary').textContent=myCount>0?`Você acompanha ${myCount} trilha(s) formativa(s) nesta sessão de homologação.`:'Selecione abaixo as trilhas de seu interesse para acompanhar seu painel formativo nesta sessão.';}
 if(state.music){all('[data-music-like]').forEach(b=>{const info=state.music[b.dataset.musicLike]||{liked:false,count:0};b.setAttribute('aria-pressed',String(info.liked));const span=$('span',b);if(span)span.textContent=info.liked?'Faixa apoiada':'Apoiar faixa';const meta=$(`[data-music-count="${b.dataset.musicLike}"]`);if(meta)meta.textContent=`${info.count} apoio(s) na homologação`;});}
 const etniaLog=$('#etnia-log');if(etniaLog&&Array.isArray(state.etnia)){const items=state.etnia;const signature=items.map(item=>item.role+'\n'+item.text+'\n'+(item.sourceTitle||'')).join('\u0001')||'hello';if(etniaLog.dataset.signature!==signature){const nodes=[];if(!items.length)nodes.push(etniaBubble('etnia','Olá. Pergunte como publicar, o que é o Etnias ou o que já funciona nesta prévia.',''));for(const item of items)nodes.push(etniaBubble(item.role,item.text,item.sourceTitle?`Fonte: ${item.sourceTitle}${item.revised?' · revisão '+item.revised:''}`:''));etniaLog.dataset.signature=signature;etniaLog.replaceChildren(...nodes);if(etniaLog.dataset.stick!=='0')etniaLog.scrollTop=etniaLog.scrollHeight;}}
 const tickets=$('#iara-tickets');if(tickets&&Array.isArray(state.iaraTickets)){const signature=JSON.stringify(state.iaraTickets);tickets.setAttribute('aria-busy','false');if(tickets.dataset.signature!==signature){tickets.dataset.signature=signature;tickets.replaceChildren(...state.iaraTickets.map(ticket=>{const card=make('article',undefined,'iara-ticket');card.append(make('h3',ticket.sectorTitle),make('small',ticket.protocol),make('p',ticket.status==='cancelado'?'Cancelado':'Aguardando encaminhamento à equipe'),make('p',ticket.description),make('p','Próximo passo: '+ticket.nextAction),make('small','Fonte: '+ticket.sourceTitle+' · '+date(ticket.createdAt)));const actions=make('div',undefined,'iara-ticket-actions');button('Baixar briefing',()=>{const content=[ticket.protocol,'Setor: '+ticket.sector,'Skill: '+ticket.skill,'Status: '+ticket.status,'Criado: '+date(ticket.createdAt),'',ticket.description,'','Proximo passo: '+ticket.nextAction,'','Fonte: '+ticket.sourceTitle,'Recepcao da homologacao. Sem envio ao Hermes ou publicacao externa.'].join('\n');const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=ticket.protocol+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},actions);if(ticket.status!=='cancelado')button('Cancelar pedido',async()=>{if(confirm('Cancelar este pedido?'))await change({action:'iara_cancel',ticketId:ticket.id});},actions);card.append(actions);return card;}));if(!state.iaraTickets.length)tickets.append(make('p','Você ainda não tem pedidos. Descreva o primeiro acima.'));}}
 if(state.submissions){all('[data-opy-submissions]').forEach(box=>{const mod=box.dataset.opySubmissions;const items=state.submissions.filter(s=>s.module===mod);box.replaceChildren(...items.map(s=>{const card=make('article',undefined,'opy-submission-card');card.id='submission-'+s.id;const head=make('div',undefined,'opy-submission-head');head.append(make('span','Protocolo '+s.protocol,'opy-submission-protocol'),make('small',s.category+(s.audience==='private'?' · Somente minha sessão':'')));const meta=make('div',undefined,'opy-submission-meta');meta.append(make('span',`${s.community} · ${s.author} · ${date(s.createdAt)}`));if(s.own)button('Remover registro',()=>change({action:'module_delete',submissionId:s.id}),meta);card.append(head,make('h3',s.title),make('p',s.details),meta);return card;}));if(!items.length)box.append(make('p','Nenhum registro enviado ainda nesta homologação.','opy-module-empty'));});}
 const orgRoot=$('#organization-root');if(orgRoot)renderPublicOrganization(orgRoot);
}
let orgPublicCache=null,orgPublicLoading=false,orgDeptTab='';
function renderPublicOrganization(root){
 if(!orgPublicCache){
  if(!orgPublicLoading){orgPublicLoading=true;root.replaceChildren(make('p','Carregando Organização Etnias…','pf-empty'));apiGet({view:'organization'}).then(d=>{orgPublicCache=d;orgPublicLoading=false;renderPublicOrganization(root);}).catch(e=>{orgPublicLoading=false;root.replaceChildren(make('p',e.message,'pf-empty'));});}
  return;
 }
 const d=orgPublicCache;
 if(!d.enabled){root.replaceChildren(emptyState(d.title||'Organização Etnias','A apresentação pública da organização está desativada no momento.',[['Voltar ao início','/']]));return;}
 const wrap=make('div',undefined,'org-pub-wrap');
 const hero=make('header',undefined,'org-pub-hero');
 hero.append(make('h1',d.title||'Organização Etnias'),d.subtitle?make('p',d.subtitle,'org-pub-sub'):'');
 wrap.append(hero);
 const chips=make('div',undefined,'org-pub-chips');
 const mkChip=(id,lbl)=>{const b=button(lbl,()=>{orgDeptTab=id;renderPublicOrganization(root);},chips);b.className='org-pub-chip'+(orgDeptTab===id?' is-active':'');};
 mkChip('',`Toda a equipe (${(d.members||[]).length})`);
 for(const dep of (d.departments||[]))mkChip(dep.id,`${dep.name} (${dep.membersCount})`);
 wrap.append(chips);
 const list=(d.members||[]).filter(m=>!orgDeptTab||m.departmentId===orgDeptTab);
 if(!list.length){wrap.append(emptyState('Nenhum integrante listado','Ainda não há integrantes configurados para exibição pública nesta seção.',[['Ir para o início','/']]));}
 else{
  const grid=make('div',undefined,'org-pub-grid');
  for(const m of list){
   const card=make('article',undefined,'org-pub-card');
   card.append(avatarNode(m.fullName,m.photo||'',72));
   const info=make('div',undefined,'org-pub-info');
   info.append(make('h2',m.fullName));
   if(m.role)info.append(make('strong',m.role,'org-pub-role'));
   if(m.departmentName)info.append(make('span',m.departmentName,'org-pub-dept'));
   if(m.description)info.append(make('p',m.description,'org-pub-desc'));
   if(m.profileUrl){const a=make('a','Ver perfil no Etnias','preview-text-link');a.href=m.profileUrl;info.append(a);}
   card.append(info);grid.append(card);
  }
  wrap.append(grid);
 }
 if(d.bannerText){const ban=make('footer',undefined,'org-pub-banner');ban.append(make('p',d.bannerText));wrap.append(ban);}
 root.replaceChildren(wrap);
}
function etniaBubble(role,text,source){const el=make('article',undefined,'etnia-msg'+(role==='user'?' etnia-msg-user':''));el.append(make('strong',role==='user'?'Você':'EtnIA'),make('p',text));if(source)el.append(make('small',source));return el;}
function safeNext(value){if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||value.includes('\\')||value.includes('://'))return '/';return value;}
function showWelcomeError(message){const el=$('#welcome-error');if(!el)return;el.hidden=false;el.textContent=message;el.focus();}
// Avisos no aparelho: inscrição Web Push gravada no servidor (push_subscribe). No iPhone só funciona com o site na tela de início.
let pushSub;// undefined = ainda não consultado; null = sem inscrição neste aparelho
function pushCard(){
 const card=make('section',undefined,'opy-push-card');card.setAttribute('aria-label','Avisos no aparelho');
 const body=make('div');body.append(make('strong','Avisos no aparelho'));
 const iosNoApp=/iPhone|iPad/.test(navigator.userAgent)&&!navigator.standalone;
 const denied=typeof Notification!=='undefined'&&Notification.permission==='denied';
 body.append(make('p',iosNoApp?'No iPhone, adicione o Etnias à tela de início (Compartilhar › Adicionar à Tela de Início) para receber avisos.':denied?'Os avisos estão bloqueados nas configurações do navegador para este site.':'Saiba na hora quando comentarem, pedirem sua amizade ou mandarem mensagem, mesmo com o site fechado.'));
 card.append(body);
 if(iosNoApp||denied)return card;
 if(pushSub===undefined){pushSub=null;navigator.serviceWorker.ready.then(r=>r.pushManager.getSubscription()).then(s=>{if(s){pushSub=s;render();}}).catch(()=>{});}
 const b=button(pushSub?'Desativar avisos':'Ativar avisos',async()=>{
  const reg=await navigator.serviceWorker.ready;
  if(pushSub){await api({action:'push_unsubscribe',endpoint:pushSub.endpoint});await pushSub.unsubscribe();pushSub=null;toast('Avisos desativados');}
  else{
   if(await Notification.requestPermission()!=='granted')throw Error('Permita as notificações para ativar os avisos.');
   const key=Uint8Array.from(atob(state.pushPublicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
   try{pushSub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});}
   catch{toast('Este navegador não oferece suporte ao serviço de push no momento. Use Chrome, Edge ou Safari na tela inicial.');return;}
   await api({action:'push_subscribe',subscription:pushSub.toJSON()});toast('Avisos ativados neste aparelho');
  }
  render();
 },card);
 b.dataset.keepOpen='1';
 b.className=pushSub?'preview-secondary':'opy-primary';
 return card;
}
// Troca de senha; obrigatória (sem fechar) quando a pessoa entrou com uma senha provisória emitida pela gestão.
// Verificação em duas etapas: chave para o app autenticador, confirmação com o código e códigos reserva (mostrados uma vez).
async function openTwoFactor(){
 if($('#opy-2fa-dialog'))return;
 let setup;try{setup=(await api({action:'totp_setup'})).totp;}catch(e){showError(e.message);return;}
 const dlg=make('dialog',undefined,'community-dialog');dlg.id='opy-2fa-dialog';const form=make('form');
 form.append(make('h2','Verificação em duas etapas'),make('p','1. Instale um app autenticador (Google Authenticator, Microsoft Authenticator ou Authy).'),make('p','2. No celular, toque no link abaixo. No computador, adicione a conta no app digitando a chave.'));
 const link=make('a','Abrir no app autenticador','preview-text-link');link.href=setup.uri;const key=make('code',setup.secret.replace(/(.{4})/g,'$1 ').trim(),'twofa-key');form.append(link,key);
 const l=make('label','3. Digite o código de 6 dígitos que o app mostra');const code=make('input');code.inputMode='numeric';code.autocomplete='one-time-code';code.maxLength=7;code.required=true;l.append(code);
 const err=make('p',undefined,'welcome-error');err.hidden=true;err.setAttribute('role','alert');
 const row=make('div',undefined,'set-actions');const cancel=make('button','Cancelar','preview-secondary');cancel.type='button';cancel.onclick=()=>dlg.close();const ok=make('button','Ligar','opy-primary');ok.type='submit';row.append(cancel,ok);
 form.append(l,err,row);dlg.append(form);document.body.append(dlg);
 form.onsubmit=async e=>{e.preventDefault();ok.disabled=true;try{const r=await api({action:'totp_enable',code:code.value});settingsData=null;
   form.replaceChildren(make('h2','Pronto: duas etapas ligadas'),make('p','Guarde estes códigos reserva num lugar seguro. Cada um entra uma vez, se você perder o celular. Eles não serão mostrados de novo.'));
   const ul=make('ul',undefined,'twofa-backup');for(const c of r.totp.backupCodes)ul.append(make('li',c));const copy=make('button','Copiar códigos','preview-secondary');copy.type='button';copy.onclick=()=>navigator.clipboard?.writeText(r.totp.backupCodes.join('\n')).then(()=>toast('Códigos copiados.'),()=>{});
   const done=make('button','Já guardei','opy-primary');done.type='button';done.onclick=()=>dlg.close();const r2=make('div',undefined,'set-actions');r2.append(copy,done);form.append(ul,r2);}
  catch(x){err.textContent=x.message;err.hidden=false;ok.disabled=false;}};
 dlg.addEventListener('close',()=>{dlg.remove();loadSettings().then(renderSettings);});dlg.showModal();setTimeout(()=>code.focus(),50);
}
function openPasswordDialog(forced){
 if($('#opy-password-dialog'))return;
 const dlg=make('dialog',undefined,'community-dialog');dlg.id='opy-password-dialog';
 const form=make('form');form.method='dialog';
 form.append(make('h2',forced?'Crie sua nova senha':'Alterar senha'));
 if(forced)form.append(make('p','Você entrou com uma senha provisória. Escolha agora uma senha só sua, com no mínimo 8 caracteres.'));
 const field=(label,name,auto)=>{const l=make('label',label);const i=make('input');i.type='password';i.name=name;i.required=true;i.minLength=8;i.maxLength=72;i.autocomplete=auto;l.append(i);form.append(l);return i;};
 const current=field(forced?'Senha provisória':'Senha atual','current','current-password'),next=field('Nova senha','next','new-password'),again=field('Repita a nova senha','again','new-password');
 const err=make('p',undefined,'welcome-error');err.setAttribute('role','alert');err.hidden=true;form.append(err);
 const row=make('div',undefined,'community-dialog-actions');
 if(!forced)button('Cancelar',()=>dlg.close(),row);
 const ok=make('button','Salvar senha','opy-primary');ok.type='submit';row.append(ok);form.append(row);dlg.append(form);document.body.append(dlg);
 if(forced)dlg.addEventListener('cancel',e=>e.preventDefault());
 form.onsubmit=async e=>{e.preventDefault();if(next.value!==again.value){err.textContent='As senhas não são iguais.';err.hidden=false;return;}ok.disabled=true;try{await api({action:'password_change',current:current.value,next:next.value});if(state?.me)state.me.mustChangePassword=false;dlg.close();toast('Senha atualizada.');}catch(x){err.textContent=x.message;err.hidden=false;ok.disabled=false;}};
 dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();
}
function hexLuminance(hex){
 if(!/^#[0-9a-fA-F]{6}$/.test(hex||''))return 0.5;
 const n=parseInt(hex.slice(1),16);
 const ch=[(n>>16)&255,(n>>8)&255,n&255].map(v=>{const s=v/255;return s<=0.03928?s/12.92:Math.pow((s+0.055)/1.055,2.4);});
 return 0.2126*ch[0]+0.7152*ch[1]+0.0722*ch[2];
}
function applyAuthBranding(data){
 lastAuthBranding=data;
 const cfg=data?.config;if(!cfg)return;
 const shell=$('#welcome-shell');
 const isDark=document.documentElement.dataset.theme==='dark';
 const c=cfg.colors||{};
 const m=cfg.media||{};
 const lang=window.OpyI18n?.getLocale?.()||document.documentElement.lang||'pt-BR';
 const tx={...(cfg.texts?.['pt-BR']||{}),...(cfg.texts?.[lang]||{})};
 const setText=(sel,val,hideEmpty=false)=>{const el=$(sel);if(!el)return;if(val){el.textContent=val;el.hidden=false;}else if(hideEmpty){el.hidden=true;}};
 setText('[data-auth-title]',tx.title);
 setText('[data-auth-subtitle]',tx.subtitle);
 setText('[data-auth-welcome]',tx.welcomeMessage,true);
 setText('[data-auth-institutional]',tx.institutionalText,true);
 setText('[data-auth-guidance]',tx.guidance);
 setText('[data-auth-helper-email]',tx.helperEmail);
 setText('[data-auth-helper-phone]',tx.helperPhone);
 setText('[data-auth-helper-password]',tx.helperPassword);
 setText('[data-auth-cta]',tx.registerCta);
 setText('[data-auth-recovery]',tx.recoveryInstructions);
 const logo=$('#welcome-logo');if(logo)logo.src=m.logoImageUrl||'/assets/opy/etnias-logo.png';
 const side=$('#welcome-side'),sideImg=$('#welcome-side-img');
 if(side&&sideImg){if(m.sideImageUrl){sideImg.src=m.sideImageUrl;side.hidden=false;}else side.hidden=true;}
 if(shell){
  const cfgIsDark=hexLuminance(c.formBg||c.pageBg)<0.22;
  const applyColors=isDark===cfgIsDark;
  const vars=['--auth-page-bg','--auth-form-bg','--auth-input-bg','--auth-btn-bg','--auth-btn-text','--auth-title','--auth-text','--auth-link','--auth-overlay'];
  if(applyColors){
   const map=[['--auth-page-bg',c.pageBg],['--auth-form-bg',c.formBg],['--auth-input-bg',c.inputBg],['--auth-btn-bg',c.buttonBg],['--auth-btn-text',c.buttonText],['--auth-title',c.titleColor],['--auth-text',c.textColor],['--auth-link',c.linkColor],['--auth-overlay',c.overlayColor]];
   for(const [k,v] of map)if(v)shell.style.setProperty(k,v);
  }else{
   for(const k of vars)shell.style.removeProperty(k);
  }
  if(m.backgroundImageUrl){
   shell.style.setProperty('--auth-bg-image',`url("${m.backgroundImageUrl}")`);
   shell.style.setProperty('--auth-overlay-opacity',String(m.overlayOpacity??0.35));
  }else{
   shell.style.removeProperty('--auth-bg-image');
   shell.style.setProperty('--auth-overlay-opacity','0');
  }
  shell.style.setProperty('--auth-bg-fit',m.imageFit||'cover');
  shell.style.setProperty('--auth-bg-pos',m.imagePosition||'center');
  document.body.dataset.authMobile=m.mobileBehavior||'compact';
 }
}
function bindWelcome(){
 try{navigator.serviceWorker?.controller?.postMessage('clear-private');}catch{}
 const login=$('#welcome-login'),register=$('#welcome-register'),twofa=$('#welcome-2fa'),rec=$('#welcome-recovery');
 const tabs=[$('#tab-login'),$('#tab-register')];
 let twofaChallenge='',recoveryChannels={email:false,whatsapp:false},countriesList=[];
 function show(which){
  login.hidden=which!=='login';
  register.hidden=which!=='register';
  if(twofa)twofa.hidden=which!=='2fa';
  if(rec)rec.hidden=which!=='recovery';
  tabs[0].setAttribute('aria-selected',String(which==='login'||which==='2fa'||which==='recovery'));
  tabs[1].setAttribute('aria-selected',String(which==='register'));
  $('#welcome-error').hidden=true;
 }
 tabs[0].onclick=()=>show('login');
 tabs[1].onclick=()=>show('register');
 $('#welcome-theme-toggle')?.addEventListener('click',()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
 syncThemeButtons(document.documentElement.dataset.theme||'light');
 try{const left=sessionStorage.getItem('opy-left');if(left){sessionStorage.removeItem('opy-left');toast(left);}}catch{}
 const qs=new URLSearchParams(location.search);
 const presetUser=qs.get('user');if(presetUser&&$('#login-username')){$('#login-username').value=presetUser.slice(0,80);show('login');setTimeout(()=>$('#login-password')?.focus(),50);}
 const authErr=qs.get('auth_error');
 if(authErr){
  const msgs={google_indisponivel:'O login com Google ainda não está habilitado neste servidor.',google_cancelado:'Login com Google cancelado.',google_estado_invalido:'Sessão do Google expirada. Tente novamente.',google_token_falhou:'Não foi possível validar o acesso com o Google.',google_token_invalido:'Token do Google inválido.',google_email_nao_verificado:'Sua conta Google precisa ter um e-mail verificado.',google_conexao:'Falha de conexão com o Google. Tente novamente.',conta_suspensa:'Esta conta está suspensa.',limite_contas:'Limite de contas atingido neste servidor.'};
  showWelcomeError(msgs[authErr]||'Não foi possível concluir a autenticação.');
 }
 if(qs.get('twofa')&&twofa){twofaChallenge=qs.get('twofa');show('2fa');setTimeout(()=>$('#login-2fa-code')?.focus(),50);}
 all('[data-toggle-password]').forEach(button=>button.onclick=()=>{const input=document.getElementById(button.dataset.togglePassword);const visible=input.type==='text';input.type=visible?'password':'text';button.textContent=visible?'Mostrar senha':'Ocultar senha';button.setAttribute('aria-pressed',String(!visible));});

 function fillCountrySelect(sel,dialEl){
  if(!sel||!countriesList.length)return;
  const cur=sel.value||'BR';
  sel.replaceChildren();
  for(const c of countriesList){const o=new Option((c.flag?c.flag+' ':'')+c.name+(c.dial?' ('+c.dial+')':''),c.code);o.selected=c.code===cur;sel.append(o);}
  const syncDial=()=>{const f=countriesList.find(c=>c.code===sel.value);if(dialEl)dialEl.textContent=f?.dial||'+';};
  sel.onchange=syncDial;syncDial();
 }
 {const previewQ=qs.get('preview')==='draft'?'&preview=draft':'';
  api(null,'?view=auth_branding'+previewQ).then(d=>{
   applyAuthBranding(d);
   recoveryChannels=d.recoveryChannels||{email:false,whatsapp:false};
   countriesList=d.countries||[];
   fillCountrySelect($('#register-country'),$('#register-phone-dial'));
   fillCountrySelect($('#rec-country'),$('#rec-phone-dial'));
   const gWrap=$('#welcome-google-wrap'),gBtn=$('#welcome-google-btn');
   if(gWrap&&gBtn){
    if(d.googleEnabled){const nxt=safeNext(qs.get('next'));gBtn.href='/api/auth/google/start?next='+encodeURIComponent(nxt);gWrap.hidden=false;}
    else gWrap.hidden=true;
   }
  }).catch(()=>{});
 }

 async function submit(form,action,extra={}){
  const statusButton=$('[type=submit]',form);statusButton.disabled=true;const original=statusButton.textContent;
  statusButton.textContent=action==='login'?'Entrando…':'Criando conta…';
  try{
   const payload={
    action,
    name:form.elements.name?.value,
    username:form.elements.username.value,
    password:form.elements.password.value,
    contact:form.elements.contact?.value,
    googleKey:form.elements.googleKey?.value,
    phone:form.elements.phone?.value,
    country:form.elements.country?.value||'BR',
    primaryLanguage:form.elements.primaryLanguage?.value,
    otherLanguages:form.elements.otherLanguages?.value,
    pronouns:form.elements.pronouns?.value,
    locale:window.OpyI18n?.getLocale?.()||undefined,
    acceptTerms:form.elements.acceptTerms?form.elements.acceptTerms.checked:undefined,
    ...extra
   };
   const res=await api(payload);
   if(res?.me?.pronouns!==undefined||action==='register')syncOpeningVariant(res?.me?.pronouns??form.elements.pronouns?.value??'');
   location.replace(safeNext(qs.get('next')));
  }catch(error){
   if(error.data?.needsCode){statusButton.disabled=false;statusButton.textContent=original;const c=prompt((extra.code?'Código incorreto. ':'')+'Digite o código de 6 dígitos do app autenticador (ou um código reserva):');if(c&&c.trim())return submit(form,action,{...extra,code:c.trim()});showWelcomeError('Entrada cancelada: falta o código do app autenticador.');return;}
   if(error.data?.deletionPending){const due=new Date(error.data.deletionDueAt).toLocaleDateString('pt-BR');statusButton.disabled=false;statusButton.textContent=original;if(confirm('Esta conta está marcada para ser excluída de vez em '+due+'. Se você entrar agora, a exclusão é cancelada e a conta volta ao normal. Quer cancelar a exclusão e entrar?'))return submit(form,action,{cancelDeletion:true});showWelcomeError('A exclusão continua marcada para '+due+'. Nada foi alterado.');return;}
   showWelcomeError(error.message);statusButton.disabled=false;statusButton.textContent=original;
  }
 }
 {const u=$('#register-username'),uh=$('#register-username-hint'),pw=$('#register-password'),ph=$('#register-password-hint');let ut=0,useq=0;
  if(register&&!$('#register-pronouns')){
   const pwLabel=pw?.closest('label');
   if(pwLabel){
    const lbl=make('label');lbl.setAttribute('for','register-pronouns');
    lbl.append('Pronomes ',make('span','(opcional)','pf-optional'));
    const inp=make('input');inp.id='register-pronouns';inp.name='pronouns';inp.maxLength=30;inp.placeholder='Ex.: ele, ela, homem, mulher, lgbt';
    const hint=make('p','Opcional. Digite livremente (ex.: ele, ela, homem, mulher, lgbt). O vídeo de abertura só é exibido para termos como ele/homem ou ela/mulher.','welcome-hint');
    hint.id='register-pronouns-hint';inp.setAttribute('aria-describedby',hint.id);
    lbl.append(inp);pwLabel.before(lbl,hint);
   }
  }
  if(u&&uh)u.addEventListener('input',()=>{clearTimeout(ut);const v=u.value.trim().toLowerCase().replace(/^@+/,'');if(v.length<3){uh.textContent='De 3 a 24 caracteres: letras, números, ponto ou _.';return;}uh.textContent='Verificando…';const mine=++useq;ut=setTimeout(async()=>{try{const r=await api(null,'?view=username_available&u='+encodeURIComponent(v));if(mine!==useq)return;uh.textContent=r.ok?'✓ @'+v+' está livre.':r.reason;}catch{if(mine===useq)uh.textContent='De 3 a 24 caracteres: letras, números, ponto ou _.';}},400);});
  if(pw&&ph)pw.addEventListener('input',()=>{const n=pw.value.length;ph.textContent=n<8?'Faltam '+(8-n)+' caractere'+(8-n===1?'':'s')+' (mínimo 8).':n<12?'✓ Senha aceita. Com 12 ou mais fica mais forte.':'✓ Senha forte.';});
 }
 if(twofa){
  $('#login-2fa-back')?.addEventListener('click',()=>{twofaChallenge='';show('login');});
  twofa.onsubmit=async e=>{
   e.preventDefault();const b=$('[type=submit]',twofa);b.disabled=true;
   try{await api({action:'login_2fa',challengeToken:twofaChallenge,code:$('#login-2fa-code').value.trim()});location.replace(safeNext(qs.get('next')));}
   catch(err){showWelcomeError(err.message);b.disabled=false;}
  };
 }
 if(rec){
  const forgot=$('#welcome-forgot-btn'),back=$('#rec-back-btn'),sendBtn=$('#rec-send-btn'),step2=$('#rec-step2'),emWrap=$('#rec-email-wrap'),waWrap=$('#rec-wa-wrap'),note=$('#rec-channel-note'),st=$('#rec-status');
  const getCh=()=>rec.querySelector('input[name=recChannel]:checked')?.value||'email';
  function syncRecChannel(){
   const ch=getCh();
   emWrap.hidden=ch!=='email';waWrap.hidden=ch!=='whatsapp';
   sendBtn.textContent=ch==='email'?'Enviar código por e-mail':'Enviar código por WhatsApp';
   const active=!!recoveryChannels[ch];
   if(!active){
    note.textContent=ch==='email'?'O envio automático por e-mail ainda não está configurado neste servidor. Solicite uma senha provisória à equipe do Etnias.':'O envio automático por WhatsApp ainda não está configurado neste servidor. Solicite uma senha provisória à equipe do Etnias.';
    note.hidden=false;
   }else note.hidden=true;
  }
  rec.querySelectorAll('input[name=recChannel]').forEach(r=>r.addEventListener('change',syncRecChannel));
  forgot?.addEventListener('click',()=>{show('recovery');step2.hidden=true;st.hidden=true;syncRecChannel();(getCh()==='email'?$('#rec-email'):$('#rec-phone'))?.focus();});
  back?.addEventListener('click',()=>show('login'));
  sendBtn?.addEventListener('click',async()=>{
   const ch=getCh();const target=ch==='email'?$('#rec-email').value.trim():$('#rec-phone').value.trim();
   $('#welcome-error').hidden=true;st.hidden=true;sendBtn.disabled=true;
   try{
    const r=await api({action:'recovery_request',channel:ch,target,country:$('#rec-country')?.value||'BR'});
    st.textContent=r.message||'Código enviado.';st.hidden=false;step2.hidden=false;$('#rec-code')?.focus();
   }catch(err){showWelcomeError(err.message);}
   finally{sendBtn.disabled=false;}
  });
  rec.onsubmit=async e=>{
   e.preventDefault();const ch=getCh();const target=ch==='email'?$('#rec-email').value.trim():$('#rec-phone').value.trim();
   const p1=$('#rec-new-pw').value,p2=$('#rec-new-pw2').value;
   if(p1!==p2){showWelcomeError('As duas senhas precisam ser iguais.');return;}
   const cb=$('#rec-confirm-btn');cb.disabled=true;$('#welcome-error').hidden=true;
   try{
    const r=await api({action:'recovery_confirm',channel:ch,target,country:$('#rec-country')?.value||'BR',code:$('#rec-code').value.trim(),newPassword:p1});
    show('login');toast(r.message||'Senha redefinida. Agora entre com sua nova senha.');
   }catch(err){showWelcomeError(err.message);}
   finally{cb.disabled=false;}
  };
 }
 login.onsubmit=event=>{event.preventDefault();submit(login,'login');};
 register.onsubmit=event=>{event.preventDefault();submit(register,'register');};
}
// Ao voltar de um perfil ou publicação, o feed reaparece como estava (mesmas publicações, mesma posição), sem recarregar do zero.
const FEED_RESTORE='opy_feed_restore';
if(document.body.dataset.previewRoute==='home'){
 try{history.scrollRestoration='manual';}catch{}
 // Guarda a publicação que estava no alto da tela (e não só os pixels): as imagens carregam em outra ordem na volta.
 window.addEventListener('pagehide',()=>{try{if(!feed.posts.length)return;const card=all('.community-post').find(c=>c.getBoundingClientRect().bottom>220)||null;sessionStorage.setItem(FEED_RESTORE,JSON.stringify({posts:feed.posts.slice(0,90),hasMore:feed.hasMore,y:window.scrollY,anchor:card?.id||'',anchorTop:card?card.getBoundingClientRect().top:0,view,at:Date.now()}));}catch{}});
}
function restoreFeedFromSession(){
 if(document.body.dataset.previewRoute!=='home'||feed.posts.length)return;
 try{const saved=JSON.parse(sessionStorage.getItem(FEED_RESTORE)||'null');sessionStorage.removeItem(FEED_RESTORE);
  if(!saved||Date.now()-saved.at>15*60*1000||performance.getEntriesByType('navigation')[0]?.type!=='back_forward')return;
  if(saved.view&&saved.view!==view){view=saved.view;all('[data-feed-view]').forEach(v=>v.setAttribute('aria-pressed',String(v.dataset.feedView===view)));}
  feed.posts=saved.posts;feed.hasMore=saved.hasMore;feed.restoreY=saved.y||1;feed.restoreAnchor=saved.anchor?{id:saved.anchor,top:saved.anchorTop}:null;}catch{}
}
async function refresh(){try{const g=feedGen;const next=await api();if(g!==feedGen||notModified.has(next))return;state=next;restoreFeedFromSession();if(document.body.dataset.previewRoute==='entrar'){location.replace(safeNext(new URLSearchParams(location.search).get('next')));return;}if(state.me?.mustChangePassword)openPasswordDialog(true);if(!all('#preview-feed input, #preview-feed textarea').some(el=>el.value))render();}catch(e){if(e.status===401&&document.body.dataset.previewRoute!=='entrar'){location.replace('/entrar/?next='+encodeURIComponent(location.pathname+location.search));return;}if(document.body.dataset.previewRoute==='entrar')return;showError(e.message);if($('#community-connection'))$('#community-connection').textContent='Conexão indisponível · tente atualizar';}}
const switchFeedView=v=>{if(v==='videos'){openVideosPlayer();return;}view=v;all('[data-feed-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.feedView===view)));render();};
window.OpyFeedView=switchFeedView;
all('[data-community-refresh]').forEach(b=>b.onclick=refresh);all('[data-feed-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.feedFilter;all('[data-feed-filter]').forEach(v=>v.setAttribute('aria-pressed',String(v===b)));render();});all('[data-feed-view]').forEach(b=>b.onclick=()=>{switchFeedView(b.dataset.feedView);b.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});});$('#feed-location-query')?.addEventListener('input',()=>render());
// MOMENTOS: ao clicar no chip "Momentos", abre diretamente o reprodutor vertical sem alterar os filtros do feed.
async function openVideosPlayer(){window.OpyVideos?.openTabs();}
// Barra de modalidades fixa sob o cabeçalho; ganha sombra quando os Stories saem da tela (doc. 5.1 e 6.1).
(()=>{const bar=$('.feed-chips'),stories=$('.story-section'),top=$('.opy-topbar');if(!bar)return;
 const setTop=()=>document.documentElement.style.setProperty('--opy-head',(top?top.getBoundingClientRect().height:0)+'px');
 setTop();addEventListener('resize',setTop);
 if(stories&&'IntersectionObserver' in window)new IntersectionObserver(([e])=>bar.classList.toggle('is-stuck',!e.isIntersecting),{rootMargin:'-120px 0px 0px 0px'}).observe(stories);
})();
$('[data-community-join]')?.addEventListener('click',()=>change({action:'join'}).catch(e=>showError(e.message)));
all('[data-saber-enroll]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;try{await change({action:'enroll_saber',trackId:b.dataset.saberEnroll});}catch(e){showError(e.message);}finally{b.disabled=false;}}));
all('[data-music-like]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;try{await change({action:'like_music',trackId:b.dataset.musicLike});}catch(e){showError(e.message);}finally{b.disabled=false;}}));
all('[data-opy-module-form]').forEach(form=>form.addEventListener('submit',async e=>{e.preventDefault();const submit=$('[type=submit]',form);const status=$('[data-opy-module-status]',form);submit.disabled=true;try{const mod=form.dataset.opyModuleForm;await change({action:'module_submit',module:mod,category:form.elements.category?.value||'',community:form.elements.community?.value||'',title:form.elements.title?.value||'',details:form.elements.details?.value||'',audience:form.elements.audience?.value||'public'});const created=state.submissions?.find(s=>s.module===mod&&s.own);form.reset();if(status)status.textContent='Registro salvo na homologação'+(created?' · Protocolo '+created.protocol:'');}catch(err){if(status)status.textContent=err.message;else showError(err.message);}finally{submit.disabled=false;}}));
let cameraFacing='environment',cameraMode='photo';
// O visualizador de stories vive em preview/stories.js (carregado depois deste arquivo).
let cameraStream=null,storyMedia=null,storyRecorder=null,photoAttachments=[];
// Live (Fase 4): a mídia vai por WebRTC ao MediaMTX; a sinalização WHIP (quem transmite) e WHEP (quem assiste) passa pelo app em /live/<id>/….
let liveSession=null,liveMode='idle',liveViewer=null;
// Estúdio, convidado e visualizador da live vivem em preview/live.js (carregado depois deste arquivo).
function stopCamera(){if(liveSession)return;if(liveMode==='preview')liveUi('idle');if(storyRecorder){storyRecorder.onstop=null;if(storyRecorder.state==='recording')storyRecorder.stop();storyRecorder=null;$('#story-record')&&($('#story-record').textContent='Gravar');}cameraStream?.getTracks().forEach(track=>track.stop());cameraStream=null;all('video[data-live]').forEach(video=>{video.srcObject=null;});}
async function startCamera(video,withAudio){
 if(liveSession&&video!==$('#live-preview'))throw Error('Encerre a live antes de usar a câmera em outro lugar.');
 stopCamera();
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Este navegador não abre a câmera. Use a galeria ou a câmera nativa.');
 // Sensores de celular são nativamente horizontais (width > height) e o SO rotaciona automaticamente em pé.
 // Pedir 1080×1920 invertido força recorte/zoom digital em Android/Samsung; manter 1920×1080 preserva o campo aberto natural.
 const audioOpt=withAudio?{echoCancellation:true,noiseSuppression:true,autoGainControl:true}:false;
 const attempts=[
  {video:{facingMode:{exact:cameraFacing},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:60}},audio:audioOpt},
  {video:{facingMode:{ideal:cameraFacing},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:60}},audio:audioOpt}
 ];
 // Em aparelhos com várias lentes (ex.: Galaxy S24 Ultra) onde facingMode não alterna, tenta pelo deviceId da câmera.
 try{
  const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId);
  if(devices.length>1){
   const wantFront=cameraFacing==='user';
   const match=devices.find(d=>wantFront?/front|user|selfie|facetime/i.test(d.label):/back|rear|environment|traseir/i.test(d.label));
   if(match)attempts.push({video:{deviceId:{exact:match.deviceId},width:{ideal:1920},height:{ideal:1080}},audio:audioOpt});
  }
 }catch{}
 attempts.push({video:{facingMode:cameraFacing},audio:audioOpt});
 if(withAudio)attempts.push({video:{facingMode:cameraFacing},audio:false});
 attempts.push({video:true,audio:audioOpt});
 if(withAudio)attempts.push({video:true,audio:false});
 let lastErr=null;
 for(const constraints of attempts){
  try{
   cameraStream=await navigator.mediaDevices.getUserMedia(constraints);
   break;
  }catch(err){
   lastErr=err;
   if(err.name==='NotAllowedError'||err.name==='PermissionDeniedError')throw Error('Permissão de câmera/microfone negada. Libere o acesso nas configurações do navegador ou use a galeria.');
  }
 }
 if(!cameraStream)throw Error(lastErr?.name==='NotFoundError'?'Nenhuma câmera encontrada neste aparelho. Use a galeria.':'Não foi possível abrir a câmera. Permita o acesso ou use a galeria.');
 const vTrack=cameraStream.getVideoTracks()[0];
 const actualFacing=vTrack?.getSettings?.().facingMode;
 if(actualFacing==='user'||actualFacing==='environment')cameraFacing=actualFacing;
 // Garante abertura mínima/natural da lente (sem zoom inicial excessivo) quando o aparelho suporta zoom de hardware.
 try{
  const caps=vTrack?.getCapabilities?.();
  if(caps?.zoom){
   const initialZoom=cameraFacing==='user'?caps.zoom.min:Math.max(caps.zoom.min,Math.min(1,caps.zoom.max));
   await vTrack.applyConstraints({advanced:[{zoom:initialZoom}]});
  }
 }catch{}
 video.setAttribute('playsinline','');video.playsInline=true;video.muted=true;video.srcObject=cameraStream;
 try{await video.play();}catch(error){if(video.srcObject!==cameraStream)return;throw error;}
}
function getCameraZoomInfo(){
 const vTrack=cameraStream?.getVideoTracks?.()[0];
 const caps=vTrack?.getCapabilities?.();
 const sets=vTrack?.getSettings?.();
 if(caps?.zoom&&Number.isFinite(caps.zoom.min)&&Number.isFinite(caps.zoom.max)&&caps.zoom.max>caps.zoom.min){
  return {
   supported:true,
   min:Number(caps.zoom.min),
   max:Number(Math.min(caps.zoom.max,8)),
   step:Number(caps.zoom.step)||0.1,
   value:Number.isFinite(sets?.zoom)?Number(sets.zoom):Number(caps.zoom.min)
  };
 }
 return {supported:false,min:0.8,max:3,step:0.2,value:1};
}
async function setCameraZoom(target){
 const vTrack=cameraStream?.getVideoTracks?.()[0];
 const info=getCameraZoomInfo();
 const clamped=Math.max(info.min,Math.min(info.max,Number(target)||info.min));
 if(info.supported&&vTrack?.applyConstraints){
  try{
   await vTrack.applyConstraints({advanced:[{zoom:clamped}]});
   const cur=vTrack.getSettings?.().zoom;
   return {supported:true,value:Number.isFinite(cur)?Number(cur):clamped,min:info.min,max:info.max};
  }catch{}
 }
 return {supported:false,value:clamped,min:info.min,max:info.max};
}
function snapPhoto(video){const canvas=document.createElement('canvas');const width=video.videoWidth||720,height=video.videoHeight||1280,scale=Math.min(1,1280/Math.max(width,height));canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(new File([blob],'foto.jpg',{type:'image/jpeg'})):reject(Error('Não foi possível guardar a foto.')),'image/jpeg',0.82));}
function recorderMime(){
 if(!window.MediaRecorder)return '';
 const types=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm;codecs=h264,opus','video/webm'];
 return types.find(type=>{try{return MediaRecorder.isTypeSupported(type);}catch{return false;}})||'';
}
function createVideoRecorder(stream,opts={}){
 if(!window.MediaRecorder)throw Error('Este navegador não suporta gravação de vídeo pela câmera. Use a câmera nativa ou a galeria.');
 const mime=recorderMime();
 const candidates=[];
 if(mime&&opts.videoBitsPerSecond)candidates.push({mimeType:mime,videoBitsPerSecond:opts.videoBitsPerSecond,audioBitsPerSecond:opts.audioBitsPerSecond||128000});
 if(mime)candidates.push({mimeType:mime});
 candidates.push({});
 let lastErr=null;
 for(const cfg of candidates){
  try{return {recorder:new MediaRecorder(stream,cfg),mime:cfg.mimeType||mime||''};}catch(e){lastErr=e;}
 }
 throw lastErr||Error('Não foi possível iniciar a gravação neste aparelho.');
}
function isVideoFile(file){
 if(!file)return false;
 if(/^video\//i.test(file.type||''))return true;
 return /\.(mp4|mov|m4v|webm|mkv|3gp|3g2|avi|ts|mts|m2ts|ogv|mpeg|mpg|flv|hevc)$/i.test(file.name||'');
}
function setStoryModePill(mode){all('[data-story-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.storyMode===mode)));}
function showStoryStep(step){$('#story-camera').hidden=step!=='camera';$('#story-draft').hidden=step==='camera';$('#story-form').hidden=false;}
function clearStoryMedia(){if(storyMedia?.previewUrl)try{URL.revokeObjectURL(storyMedia.previewUrl);}catch{}storyMedia=null;if($('#story-media'))$('#story-media').value='';$('#story-draft-media')?.replaceChildren();paintSlot('story-media-slot',null);$('#story-status').textContent='';}
function openStorySheet(){stopCamera();clearStoryMedia();$('#story-text').value='';setStoryModePill('write');showStoryStep('draft');$('#story-text').focus();}
async function stageStory(file){
 const isVid=isVideoFile(file);
 storyMedia=(isVid&&window.OpyUploader)?{name:file.name||'story.mp4',file,bytes:file.size,chunked:true,previewUrl:URL.createObjectURL(file)}:(await readSlot(file));
 stopCamera();
 const box=$('#story-draft-media');box.replaceChildren();
 if(file){
  const preview=document.createElement(isVid?'video':'img');
  preview.src=storyMedia.previewUrl||URL.createObjectURL(file);
  if(preview.tagName==='VIDEO'){preview.controls=true;preview.playsInline=true;preview.muted=true;preview.play().catch(()=>{});}
  else preview.alt='Prévia do story';
  box.append(preview);
 }
 paintSlot('story-media-slot',storyMedia,'Remover arquivo',clearStoryMedia);
 showStoryStep('draft');$('#story-text').focus();
}
$('#story-modes')?.addEventListener('click',async event=>{const mode=event.target.closest('[data-story-mode]')?.dataset.storyMode;if(!mode)return;$('#story-status').textContent='';setStoryModePill(mode);if(mode==='write'){stopCamera();showStoryStep('draft');$('#story-text').focus();return;}if(mode==='gallery'){$('#story-media').click();return;}cameraMode=mode;showStoryStep('camera');$('#story-shutter').hidden=mode!=='photo';$('#story-record').hidden=mode!=='film';$('#story-record').textContent='Gravar';try{await startCamera($('#story-preview'),mode==='film');}catch(error){$('#story-status').textContent=error.message;setStoryModePill('write');showStoryStep('draft');}});
$('#story-flip')?.addEventListener('click',async()=>{cameraFacing=cameraFacing==='environment'?'user':'environment';try{await startCamera($('#story-preview'),cameraMode==='film');}catch(error){$('#story-status').textContent=error.message;}});
$('#story-shutter')?.addEventListener('click',async()=>{try{await stageStory(await snapPhoto($('#story-preview')));}catch(error){$('#story-status').textContent=error.message;}});
$('#story-record')?.addEventListener('click',()=>{
 if(storyRecorder&&storyRecorder.state==='recording'){storyRecorder.stop();return;}
 if(!cameraStream){$('#story-status').textContent='Abra a câmera antes de gravar ou use a galeria.';return;}
 let recObj;
 try{recObj=createVideoRecorder(cameraStream,{videoBitsPerSecond:3_500_000,audioBitsPerSecond:128_000});}
 catch(err){$('#story-status').textContent=err.message;return;}
 const parts=[];storyRecorder=recObj.recorder;const mime=recObj.mime;
 storyRecorder.ondataavailable=event=>{if(event.data.size)parts.push(event.data);};
 storyRecorder.onstop=async()=>{
  const type=mime.startsWith('video/mp4')?'video/mp4':'video/webm';
  storyRecorder=null;$('#story-record').textContent='Gravar';
  try{await stageStory(new File([new Blob(parts,{type})],type==='video/mp4'?'filme.mp4':'filme.webm',{type}));}
  catch(error){$('#story-status').textContent=error.message;showStoryStep('draft');}
 };
 storyRecorder.start(250);$('#story-record').textContent='Parar';
 const maxMs=Math.min(maxVideoSecNow(),60)*1000;
 const stopT=setTimeout(()=>{if(storyRecorder?.state==='recording')storyRecorder.stop();},maxMs);
 storyRecorder.addEventListener('stop',()=>clearTimeout(stopT),{once:true});
});
$('#story-media')?.addEventListener('change',async()=>{const file=$('#story-media').files[0];if(!file)return;try{if(!/^image\/(png|jpeg|gif|webp)$/i.test(file.type)&&!/\.(png|jpe?g|gif|webp)$/i.test(file.name)&&!isVideoFile(file))throw Error('Escolha uma foto ou um vídeo.');await stageStory(file);}catch(error){$('#story-status').textContent=error.message;}});
$('#story-camera-back')?.addEventListener('click',()=>{stopCamera();setStoryModePill('write');showStoryStep('draft');});
$('#story-cancel')?.addEventListener('click',()=>{stopCamera();clearStoryMedia();$('#story-form').hidden=true;});
$('#story-form')?.addEventListener('submit',async event=>{
 event.preventDefault();const submit=$('[type=submit]',event.target);submit.disabled=true;
 try{
  let uploadedMediaId='';
  if(storyMedia?.chunked&&storyMedia.file&&window.OpyUploader){
   const upRes=await window.OpyUploader.uploadFile(storyMedia.file,{kind:'video',context:'story',chunkSize:state?.mediaLimits?.chunkSizeBytes,waitForReady:true,onProgress:p=>{if($('#story-status'))$('#story-status').textContent=p.label||('Enviando… '+(p.percent||0)+'%');}});
   uploadedMediaId=upRes.mediaId;
  }
  await change({action:'story_create',text:$('#story-text').value,...(uploadedMediaId?{uploadedMediaId}:{media:storyMedia})});
  stopCamera();clearStoryMedia();$('#story-text').value='';$('#story-form').hidden=true;$('.story-create')?.focus();
 }catch(error){$('#story-status').textContent=error.message;}
 finally{submit.disabled=false;}
});
const commWs=$('#communities-workspace');
if(commWs&&!window.OpyCommunities){
 $('#communities-search',commWs)?.addEventListener('input',e=>{communitySearch=e.target.value;renderCommunities();});
 all('[data-community-cat]',commWs).forEach(b=>b.addEventListener('click',()=>{communityCategory=b.dataset.communityCat||'all';renderCommunities();}));
 $('#community-dialog-cancel')?.addEventListener('click',()=>$('#community-dialog')?.close());
 $('#community-dialog-form')?.addEventListener('submit',async e=>{
  e.preventDefault();if(!communityDialogAction)return;
  const submit=$('#community-dialog-submit'),err=$('#community-dialog-error');
  submit.disabled=true;err.hidden=true;
  try{await communityDialogAction(e.target);$('#community-dialog')?.close();}
  catch(error){err.textContent=error.message;err.hidden=false;}
  finally{submit.disabled=false;}
 });
 $('#community-create-open',commWs)?.addEventListener('click',()=>{
  openCommunityDialog('Criar nova comunidade','Criar comunidade',body=>{
   const lName=make('label','Nome da comunidade');const iName=make('input');iName.name='name';iName.id='community-create-name';iName.required=true;iName.minLength=3;iName.maxLength=80;iName.placeholder='Ex.: Rede de Educadores e Saberes';lName.append(iName);
   const lCat=make('label','Categoria');const sCat=make('select');sCat.name='category';sCat.id='community-create-category';
   for(const c of (DEFAULT_COMMUNITY_CATEGORIES)){const o=make('option',c);o.value=c;sCat.append(o);}
   lCat.append(sCat);
   const lPriv=make('label','Visibilidade e governança de acesso');const sPriv=make('select');sPriv.name='visibility';sPriv.id='community-create-privacy';
   sPriv.append(new Option('Pública — leitura e participação abertas a contas autenticadas','public'),new Option('Privada — entrada mediante aprovação e feed restrito aos membros','private'));
   lPriv.append(sPriv);
   const lDesc=make('label','Descrição e propósito');const tDesc=make('textarea');tDesc.name='description';tDesc.id='community-create-description';tDesc.required=true;tDesc.minLength=10;tDesc.maxLength=600;tDesc.rows=3;tDesc.placeholder='Explique o objetivo coletivo desta comunidade…';lDesc.append(tDesc);
   const lRules=make('label','Regras de convivência e proteção cultural');const tRules=make('textarea');tRules.name='rules';tRules.id='community-create-rules';tRules.maxLength=1000;tRules.rows=2;tRules.placeholder='Ex.: Respeito mútuo, não expor conhecimentos restritos sem autorização.';lRules.append(tRules);
   const lPost=make('label','Quem pode publicar no feed');const sPost=make('select');sPost.name='postingMode';sPost.append(new Option('Abertas — qualquer participante publica','open'),new Option('Restritas — só administração e moderação publicam','staff'));lPost.append(sPost);
   body.append(lName,lCat,lPriv,lPost,entryQuestionFields(sPriv),lDesc,lRules);
  },async form=>{
   const prevIds=new Set((communitiesList()).map(c=>c.id));
   await change({
    action:'community_create',
    name:form.elements.name.value,
    category:form.elements.category.value,
    visibility:form.elements.visibility.value,
    postingMode:form.elements.postingMode?.value||'open',
    description:form.elements.description.value,
    rules:form.elements.rules.value,
    entryQuestions:entryQuestionsOf(form)
   });
   const created=(communitiesList()).find(c=>!prevIds.has(c.id));
   if(created)openCommunityDetail(created.id);
  });
 });
}
$('#profile-edit-form')?.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.target;const submit=$('[type=submit]',form);const status=$('#profile-edit-status');
 submit.disabled=true;if(status)status.textContent='Salvando perfil…';
 try{
  const belonging=$('#profile-edit-form input[name=belonging]:checked')?.value||'';
  // Povo e pertencimento revelam origem étnica (dado sensível, LGPD art. 11): pedimos o consentimento antes de guardar.
  const povoNow=belonging==='indigena'?$('#profile-edit-povo').value.trim():'';
  const changing=(belonging&&belonging!==(state.me.belonging||''))||(povoNow&&povoNow!==(state.me.povo||''));
  let consentSensitive=false;
  if(changing&&!state.me.consent?.sensitive){
   if(!confirm('Povo e pertencimento são dados pessoais sensíveis. Você concorda que o Etnias guarde e mostre essa informação no seu perfil, para quem pode ver o seu perfil? Você pode retirar esse consentimento a qualquer momento em Configurações > Seus dados.')){submit.disabled=false;if(status)status.textContent='Perfil não salvo: sem o consentimento, deixe povo e pertencimento em branco.';return;}
   consentSensitive=true;
  }
  await change({consentSensitive,action:'profile_update',name:$('#profile-edit-name').value,affiliation:$('#profile-edit-affiliation').value,pronouns:$('#profile-edit-pronouns')?.value||'',city:$('#profile-edit-city')?.value||'',uf:$('#profile-edit-uf')?.value||'',bio:$('#profile-edit-bio').value,belonging,povo:belonging==='indigena'?$('#profile-edit-povo').value:''});
  syncOpeningVariant($('#profile-edit-pronouns')?.value||'');
  if(status)status.textContent='Perfil atualizado com sucesso.';
 }catch(err){if(status)status.textContent=err.message;else showError(err.message);}
 finally{submit.disabled=false;}
});
const composeDialog=$('#opy-compose-dialog');
const publisher=$('#opy-compose');
function typedDataUrl(file, data){const ext=(file.name.split('.').pop()||'').toLowerCase();const mime={pdf:'application/pdf',txt:'text/plain',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',doc:'application/msword',mp4:'video/mp4',mov:'video/mp4',webm:'video/webm',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',wav:'audio/wav',aac:'audio/aac',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp'};let next=data.replace(/^data:(video\/webm|audio\/(?:webm|ogg));codecs=[^;]+;/,'data:$1;');next=next.replace(/^data:video\/quicktime;/,'data:video/mp4;').replace(/^data:image\/jpg;/,'data:image/jpeg;').replace(/^data:audio\/mp3;/,'data:audio/mpeg;').replace(/^data:audio\/(?:x-m4a|mp4a-latm);/,'data:audio/mp4;').replace(/^data:audio\/x-wav;/,'data:audio/wav;');if(/^data:(?:application\/octet-stream)?;base64,/.test(next)&&mime[ext])next=next.replace(/^data:[^,]*,/,'data:'+mime[ext]+';base64,');return next;}
function paintSlot(id, item, clearLabel, clear){
 const el=$('#'+id);if(!el)return;
 if(!item){el.replaceChildren();el.hidden=true;return;}
 el.hidden=false;el.replaceChildren();
 if(/^data:image\//.test(item.data||'')){
  const img=make('img',undefined,'compose-slot-preview');img.src=item.data;img.alt='Prévia da imagem '+item.name;el.append(img);
 }else if(item.chunked||/^data:video\//.test(item.data||'')){
  const vid=make('video',undefined,'compose-slot-preview');vid.src=item.previewUrl||item.data;vid.controls=true;vid.playsInline=true;vid.preload='metadata';el.append(vid);
 }
 const sz=item.bytes>=1048576&&window.OpyUploader?window.OpyUploader.fmtSize(item.bytes):Math.max(1,Math.ceil(item.bytes/1024))+' KB';
 el.append(make('p',item.name+' · '+sz));
 button(clearLabel,()=>{clear();paintSlot(id,null);},el);
}
// Fotos de celular passam de 2 MB: reduz no aparelho (lado maior 1600 px, JPEG) antes de enviar, como as redes fazem.
async function shrinkPhoto(file,limit=1.5*1024*1024){
 const isImg=/^image\/(jpe?g|png|webp|heic|heif|bmp)$/i.test(file.type)||(!file.type&&/\.(jpe?g|png|webp|heic|heif|bmp)$/i.test(file.name));
 const mustConvert=/^image\/(heic|heif|bmp)$/i.test(file.type)||/\.(heic|heif|bmp)$/i.test(file.name);
 if(!isImg||(!mustConvert&&file.size<=limit))return file;
 let img,tmpUrl='';
 try{
  if(typeof createImageBitmap==='function'){try{img=await createImageBitmap(file);}catch{img=null;}}
  if(!img){img=await new Promise((ok,no)=>{const i=new Image();tmpUrl=URL.createObjectURL(file);i.onload=()=>ok(i);i.onerror=()=>no(Error('Não foi possível abrir esta foto. Tente outra ou tire pela câmera.'));i.src=tmpUrl;});}
  const w=img.width||img.naturalWidth,h=img.height||img.naturalHeight;
  let bestBlob=null;
  for(const [side,q] of [[1600,.85],[1280,.8],[1080,.72],[960,.65],[800,.56],[640,.5]]){
   const k=Math.min(1,side/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
   const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',q));
   if(blob&&(!bestBlob||blob.size<bestBlob.size))bestBlob=blob;
   if(blob&&blob.size<=1.85*1024*1024)return new File([blob],file.name.replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'});
  }
  if(bestBlob&&bestBlob.size<=2*1024*1024)return new File([bestBlob],file.name.replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'});
  return file;
 }finally{if(tmpUrl)URL.revokeObjectURL(tmpUrl);if(img&&typeof img.close==='function')try{img.close();}catch{}}
}
const MAX_VIDEO_MB=2048;
const MAX_VIDEO_SECONDS=240;
const maxVideoMbNow=()=>Number(state?.mediaLimits?.maxVideoMb)||MAX_VIDEO_MB;
const maxVideoSecNow=()=>Number(state?.mediaLimits?.maxVideoSeconds)||MAX_VIDEO_SECONDS;
const maxImageMbNow=()=>Number(state?.mediaLimits?.maxImageMb)||30;
// Duração e capa (um quadro perto do começo) lidas no aparelho antes de enviar. Se o navegador não decodifica o arquivo, segue sem capa
// e a duração fica por conta da checagem do servidor.
function inspectVideo(file){return new Promise(resolve=>{
 const url=URL.createObjectURL(file);const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='metadata';
 let done=false,duration=0,width=0,height=0;
 const finish=poster=>{if(done)return;done=true;clearTimeout(timer);URL.revokeObjectURL(url);v.removeAttribute('src');v.load();const orientation=height>width?'portrait':width>height?'landscape':width?'square':'';resolve({duration,width,height,orientation,poster:poster||''});};
 const timer=setTimeout(()=>finish(''),8000);
 v.onerror=()=>finish('');
 v.onloadedmetadata=()=>{duration=isFinite(v.duration)?v.duration:0;width=v.videoWidth||0;height=v.videoHeight||0;try{v.currentTime=Math.min(1,(duration||2)/2);}catch{finish('');}};
 v.onseeked=()=>{try{const w=v.videoWidth,h=v.videoHeight;if(!w||!h)return finish('');width=w;height=h;const k=Math.min(1,540/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);c.getContext('2d').drawImage(v,0,0,c.width,c.height);finish(c.toDataURL('image/jpeg',0.72));}catch{finish('');}};
 v.src=url;
});}
const clipClock=sec=>Math.floor(sec/60)+' min '+String(Math.round(sec%60)).padStart(2,'0')+' s';
async function readSlot(file,limit){if(!file)return null;file=await shrinkPhoto(file,limit);const video=/^video\//.test(file.type)||/\.(mp4|mov|webm)$/i.test(file.name);if(video&&file.size>MAX_VIDEO_MB*1024*1024)throw Error('Escolha um vídeo de até '+MAX_VIDEO_MB+' MB.');if(!video&&file.size>2*1024*1024)throw Error('Escolha um arquivo de até 2 MB.');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Não foi possível ler o arquivo.'));reader.readAsDataURL(file);});return {name:file.name,data:typedDataUrl(file,data),bytes:file.size};}
// Carrossel no padrão do Instagram: até 10 fotos, reduzidas no aparelho (carrossel mais leve: acima de 900 KB vira JPEG de até 1600 px).
const MAX_PHOTOS=10,MAX_PHOTOS_BYTES=13*1024*1024;
function paintPhotos(){
 const el=$('#photo-slot'),st=$('#photo-status'),n=photoAttachments.length;if(!el)return;
 el.replaceChildren();el.hidden=!n;
 photoAttachments.forEach((p,i)=>{const fig=make('figure',undefined,'compose-thumb');const img=make('img');img.src=p.data;img.alt='Foto '+(i+1)+' de '+n;fig.append(img);if(n>1)fig.append(make('span',String(i+1),'compose-thumb-n'));const x=button('×',()=>{photoAttachments.splice(i,1);paintPhotos();},fig);x.className='compose-thumb-remove';x.setAttribute('aria-label','Remover foto '+(i+1));el.append(fig);});
 if(n&&n<MAX_PHOTOS){const add=button('+',()=>$('#publisher-photo')?.click(),el);add.className='compose-thumb-add';add.setAttribute('aria-label','Adicionar mais fotos');}
 if(st&&!$('#photo-alt-wrap')){const w=make('label',undefined,'photo-alt-wrap');w.id='photo-alt-wrap';w.append(make('span','Descreva a imagem (opcional) — ajuda quem não enxerga bem e quem está com internet lenta'));const inp=make('input');inp.id='photo-alt';inp.type='text';inp.maxLength=300;inp.placeholder='Ex.: Roda de conversa na aldeia, ao entardecer';w.append(inp);st.after(w);}
 const aw=$('#photo-alt-wrap');if(aw){aw.hidden=!n;if(!n)$('#photo-alt').value='';}
 if(st){st.hidden=!n;st.textContent=n>1?n+' fotos em carrossel. Quem vê desliza para o lado.':n?'Foto pronta. Adicione mais para virar carrossel (até '+MAX_PHOTOS+').':'';}
 if(n&&postBgColor)publisher?._applyBg?.('');
 syncComposerUi();
}
function selectFormat(tool){
 // Live abre na tela Criar em tela cheia (câmera, título e botão de transmitir no padrão do Instagram).
 if(tool==='live'&&window.OpyCreator){window.OpyComposer?.close();window.OpyCreator.open('live');tool='text';}
 const panel={photo:'compose-photo',video:'compose-video',file:'compose-file',location:'compose-location',poll:'compose-poll',live:'compose-live'}[tool];
 ['compose-photo','compose-video','compose-file','compose-location','compose-poll','compose-live'].forEach(id=>{const el=$('#'+id);if(el)el.hidden=id!==panel;});
 if(liveSession&&tool!=='live'){toast('Você está ao vivo. Encerre a live para usar outro formato.');return;}
 if(tool!=='live'&&liveMode==='preview'){stopCamera();liveUi('idle');}
 all('[data-compose-tool]').forEach(item=>{const on=item.dataset.composeTool===tool;item.setAttribute('aria-selected',String(on));item.tabIndex=on?0:-1;});
}
function selectedFormat(){return all('[data-compose-tool]').find(item=>item.getAttribute('aria-selected')==='true')?.dataset.composeTool||'text';}
let audioAttachment=null,postBgColor='',taggedUsers=[];
function syncComposerUi(){}
if(publisher){
 const composeText=$('#preview-text');
 const growCompose=()=>{if(!composeText)return;if(composeDialog?.open){composeText.style.height='';return;}composeText.style.height='auto';composeText.style.height=Math.min(220,Math.max(120,composeText.scrollHeight))+'px';};
 const openComposer=()=>{publisher.classList.add('is-open');growCompose();};
 const cleanupModalState=()=>{if(!$('#compose-camera')?.hidden){stopCamera();$('#compose-camera').hidden=true;}if($('#compose-emoji-box')){$('#compose-emoji-box').hidden=true;$('#compose-emoji')?.setAttribute('aria-expanded','false');}if(!$('#opy-creator')?.open&&!$('#story-viewer')?.open)document.documentElement.classList.remove('sv-lock');};
 const openComposerDialog=(tool='text')=>{
  openComposer();
  if(composeDialog&&!composeDialog.open){document.documentElement.classList.add('sv-lock');composeDialog.showModal();}
  if(tool&&tool!=='text')selectFormat(tool);
  composeText?.focus({preventScroll:true});
  growCompose();
  syncComposerUi();
 };
 const closeComposerDialog=()=>{cleanupModalState();if(composeDialog?.open)composeDialog.close();};
 $('#compose-modal-close')?.addEventListener('click',closeComposerDialog);
 $('#compose-modal-cancel')?.addEventListener('click',closeComposerDialog);
 composeDialog?.addEventListener('click',e=>{if(e.target===composeDialog)closeComposerDialog();});
 composeDialog?.addEventListener('close',cleanupModalState);
 window.OpyComposer={open:openComposerDialog,close:closeComposerDialog};
 openComposer();
 if(composeDialog&&!publisher.dataset.v2Layout){
  publisher.dataset.v2Layout='1';
  const head=$('.compose-modal-head',composeDialog);
  const bodyEl=$('.compose-modal-body',composeDialog);
  const footEl=$('.compose-modal-foot',composeDialog);
  const titleEl=$('#opy-compose-dialog-title',composeDialog);
  const closeBtn=$('#compose-modal-close',composeDialog);
  const submitBtn=$('.compose-modal-actions [type="submit"]',composeDialog);
  const oldActions=$('.compose-modal-actions',composeDialog);
  if(titleEl)titleEl.textContent='Novo post';
  if(head&&closeBtn&&submitBtn){
   submitBtn.id='compose-modal-submit';
   submitBtn.classList.add('compose-head-submit');
   head.prepend(closeBtn);
   head.append(submitBtn);
   if(oldActions)oldActions.hidden=true;
  }
  const svgIcon=(paths)=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');for(const d of paths){const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.9');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');s.append(p);}return s;};
  const authorRow=$('.compose-author-row',composeDialog);
  const selectors=$('.preview-publish-selectors',composeDialog);
  const editorBox=$('.compose-editor-box',composeDialog);
  // Pílulas rápidas: Música, Marcar/colaborar e Localização
  const quickPills=make('div',undefined,'compose-quick-pills');
  const pillMusic=make('button',undefined,'compose-pill-btn');pillMusic.type='button';pillMusic.id='compose-pill-music';pillMusic.setAttribute('aria-expanded','false');
  pillMusic.append(svgIcon(['M9 18V5l12-2v13','M6 18a3 3 0 1 0 6 0 3 3 0 0 0-6 0','M18 16a3 3 0 1 0 6 0 3 3 0 0 0-6 0']),make('span','Música'));
  const pillTag=make('button',undefined,'compose-pill-btn');pillTag.type='button';pillTag.id='compose-pill-tag';pillTag.setAttribute('aria-expanded','false');
  pillTag.append(svgIcon(['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2','M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8','M19 8v6','M22 11h-6']),make('span','Marcar/colaborar'));
  const pillLoc=make('button',undefined,'compose-pill-btn');pillLoc.type='button';pillLoc.id='compose-pill-location';pillLoc.setAttribute('aria-expanded','false');
  pillLoc.append(svgIcon(['M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z','M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z']),make('span','Localização'));
  quickPills.append(pillMusic,pillTag,pillLoc);
  if(authorRow)authorRow.after(quickPills);
  // Painéis inline para Música e Marcar/colaborar + chips ativos + paleta Cor de fundo
  const audioInput=make('input');audioInput.type='file';audioInput.id='publisher-audio';audioInput.accept='audio/mpeg,audio/mp4,audio/ogg,audio/webm,.mp3,.m4a,.ogg,.webm';audioInput.hidden=true;
  const musicPanel=make('div',undefined,'compose-subpanel');musicPanel.id='compose-music';musicPanel.hidden=true;
  const musicHead=make('div',undefined,'compose-panel-actions');
  const pickAudioBtn=button('Escolher áudio (MP3, M4A, OGG ou WebM)',()=>audioInput.click(),musicHead);pickAudioBtn.id='choose-audio';pickAudioBtn.className='preview-secondary';
  const audioPreviewSlot=make('div',undefined,'compose-slot');audioPreviewSlot.id='audio-slot';audioPreviewSlot.hidden=true;
  const musicNote=make('p','Até 2 MB. O áudio toca direto no card da sua postagem.','compose-note');
  musicPanel.append(musicNote,musicHead,audioPreviewSlot,audioInput);
  const tagPanel=make('div',undefined,'compose-subpanel');tagPanel.id='compose-tag';tagPanel.hidden=true;
  const tagSearch=make('input');tagSearch.id='compose-tag-search';tagSearch.type='search';tagSearch.placeholder='Buscar pessoa por nome ou @usuário…';tagSearch.autocomplete='off';
  const tagResults=make('div',undefined,'compose-tag-results');tagResults.id='compose-tag-results';
  tagPanel.append(tagSearch,tagResults);
  const activeTags=make('div',undefined,'compose-active-tags');activeTags.id='compose-active-tags';activeTags.hidden=true;
  const bgBar=make('div',undefined,'compose-bg-bar');bgBar.id='compose-bg-bar';bgBar.hidden=true;bgBar.setAttribute('aria-label','Cor de fundo do texto');
  const bgSwatches=[['','Sem cor','#d6cfc7'],['terracota','Terracota','#b84a27'],['floresta','Floresta','#2d5a3c'],['urucum','Urucum','#c93b2b'],['ocre','Ocre','#b87a27'],['noite','Noite','#261d16'],['rio','Rio','#176b87']];
  const paintActiveTags=()=>{
   activeTags.replaceChildren();
   for(const person of taggedUsers){
    const ch=make('span',undefined,'compose-active-chip');
    ch.append(make('span','@'+person.username));
    const rm=button('×',()=>{taggedUsers=taggedUsers.filter(u=>u.username!==person.username);paintActiveTags();syncComposerUi();},ch);
    rm.setAttribute('aria-label','Remover @'+person.username);
    activeTags.append(ch);
   }
   if(audioAttachment){
    const ch=make('span',undefined,'compose-active-chip');
    ch.append(make('span','🎵 '+audioAttachment.name));
    const rm=button('×',()=>{audioAttachment=null;audioInput.value='';paintAudioSlot();syncComposerUi();},ch);
    rm.setAttribute('aria-label','Remover áudio');
    activeTags.append(ch);
   }
   const placeVal=$('#compose-place')?.value.trim();
   if(placeVal){
    const ch=make('span',undefined,'compose-active-chip');
    ch.append(make('span','📍 '+placeVal));
    const rm=button('×',()=>{if($('#compose-place'))$('#compose-place').value='';paintActiveTags();syncComposerUi();},ch);
    rm.setAttribute('aria-label','Remover localização');
    activeTags.append(ch);
   }
   activeTags.hidden=!activeTags.children.length;
  };
  const paintAudioSlot=()=>{
   if(!audioAttachment){audioPreviewSlot.replaceChildren();audioPreviewSlot.hidden=true;paintActiveTags();return;}
   audioPreviewSlot.replaceChildren();audioPreviewSlot.hidden=false;
   const au=make('audio');au.controls=true;au.preload='metadata';au.src=audioAttachment.data;
   const meta=make('p',audioAttachment.name+' · '+Math.max(1,Math.ceil(audioAttachment.bytes/1024))+' KB');
   const rm=button('Remover áudio',()=>{audioAttachment=null;audioInput.value='';paintAudioSlot();syncComposerUi();},audioPreviewSlot);
   audioPreviewSlot.prepend(au,meta);
   paintActiveTags();
  };
  const applyBgColor=c=>{
   if(c&&(photoAttachments.length||videoAttachment||fileAttachment||selectedFormat()==='poll')){
    toast('Cor de fundo funciona em postagens de texto.');
    c='';
   }
   postBgColor=c||'';
   if(editorBox){if(postBgColor)editorBox.dataset.bgColor=postBgColor;else delete editorBox.dataset.bgColor;}
   all('.compose-bg-swatch',bgBar).forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.bg||'')===postBgColor)));
   syncComposerUi();
   const syncComposeViewport=()=>{
    if(!composeDialog?.open)return;
    const vv=window.visualViewport;
    if(window.innerWidth<=700&&vv){
     composeDialog.style.height=Math.round(vv.height)+'px';
     composeDialog.style.maxHeight=Math.round(vv.height)+'px';
     composeDialog.style.top=Math.round(vv.offsetTop)+'px';
     composeDialog.classList.toggle('is-kb-open',vv.height<window.innerHeight*0.8);
    }else{
     composeDialog.style.height='';composeDialog.style.maxHeight='';composeDialog.style.top='';
     composeDialog.classList.remove('is-kb-open');
    }
    requestAnimationFrame(syncDockArrows);
   };
   window.visualViewport?.addEventListener('resize',syncComposeViewport);
   window.visualViewport?.addEventListener('scroll',syncComposeViewport);
   window.addEventListener('resize',syncComposeViewport);
   composeDialog.addEventListener('close',()=>{
    composeDialog.style.height='';composeDialog.style.maxHeight='';composeDialog.style.top='';
    composeDialog.classList.remove('is-kb-open');
   });
   new MutationObserver(()=>{if(composeDialog.open)syncComposeViewport();}).observe(composeDialog,{attributes:true,attributeFilter:['open']});
   syncComposeViewport();
  };
  for(const [id,label,hex] of bgSwatches){
   const sw=make('button',undefined,'compose-bg-swatch');sw.type='button';sw.dataset.bg=id;sw.title=label;sw.setAttribute('aria-label',label);sw.setAttribute('aria-pressed',String(id===''));
   sw.style.setProperty('--swatch',hex);if(!id)sw.textContent='✕';
   sw.onclick=()=>applyBgColor(id);
   bgBar.append(sw);
  }
  if(editorBox)editorBox.after(activeTags,bgBar,musicPanel,tagPanel);
  // Debounce busca para Marcar/colaborar
  let tagTimer=0,tagSeq=0;
  tagSearch.addEventListener('input',()=>{
   clearTimeout(tagTimer);
   const q=tagSearch.value.trim();
   if(!q){tagResults.replaceChildren();return;}
   const mine=++tagSeq;
   tagTimer=setTimeout(async()=>{
    try{
     const d=await apiGet({view:'search',q});
     if(mine!==tagSeq)return;
     tagResults.replaceChildren();
     const ppl=(d.people||[]).filter(p=>p.username).slice(0,6);
     if(!ppl.length){tagResults.append(make('p','Nenhuma pessoa encontrada.','compose-note'));return;}
     for(const p of ppl){
      const rowBtn=make('button',undefined,'compose-tag-item');rowBtn.type='button';
      rowBtn.append(avatarNode(p.name,p.avatar,28),make('span',p.name+' (@'+p.username+')'));
      rowBtn.onclick=()=>{
       if(!taggedUsers.some(u=>u.username===p.username))taggedUsers.push({username:p.username,name:p.name});
       paintActiveTags();syncComposerUi();tagSearch.value='';tagResults.replaceChildren();tagPanel.hidden=true;pillTag.setAttribute('aria-expanded','false');
      };
      tagResults.append(rowBtn);
     }
    }catch{}
   },200);
  });
  audioInput.onchange=async()=>{
   const f=audioInput.files?.[0];audioInput.value='';if(!f)return;
   busy=true;
   try{
    const next=await readSlot(f);
    if(!next||!/^data:audio\//.test(next.data))throw Error('Escolha um áudio MP3, M4A, OGG ou WebM de até 2 MB.');
    audioAttachment=next;paintAudioSlot();syncComposerUi();
   }catch(err){showError(err.message);}
   finally{busy=false;}
  };
  // Eventos das pílulas rápidas
  pillMusic.onclick=()=>{const open=musicPanel.hidden;musicPanel.hidden=!open;pillMusic.setAttribute('aria-expanded',String(open));if(open){tagPanel.hidden=true;pillTag.setAttribute('aria-expanded','false');}};
  pillTag.onclick=()=>{const open=tagPanel.hidden;tagPanel.hidden=!open;pillTag.setAttribute('aria-expanded',String(open));if(open){musicPanel.hidden=true;pillMusic.setAttribute('aria-expanded','false');tagSearch.focus();}};
  pillLoc.onclick=()=>{const isOpen=selectedFormat()==='location'&&!$('#compose-location')?.hidden;selectFormat(isOpen?'text':'location');pillLoc.setAttribute('aria-expanded',String(!isOpen));if(!isOpen)$('#compose-place')?.focus();syncComposerUi();};
  $('#compose-place')?.addEventListener('input',()=>{paintActiveTags();syncComposerUi();});
  // Faixa horizontal de cartões na base + barra de audiência/destino no rodapé
  const toolsEl=$('.compose-tools',composeDialog);
  const camBtn=$('#compose-camera-open',composeDialog);
  const storyBtn=$('#compose-story-open',composeDialog);
  const liveBtn=$('#compose-tab-live',composeDialog);
  const photoTab=$('#compose-tab-photo',composeDialog);
  if(photoTab){const lbl=$('.compose-tool-label',photoTab);if(lbl)lbl.textContent='Galeria';photoTab.title='Galeria';photoTab.setAttribute('aria-label','Galeria');}
  const enableWheelScroll=el=>{
   if(!el)return;
   el.addEventListener('wheel',e=>{
    if(el.scrollWidth<=el.clientWidth)return;
    if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){
     e.preventDefault();
     el.scrollLeft+=e.deltaY;
    }
   },{passive:false});
  };
  let syncDockArrows=()=>{};
  if(toolsEl){
   toolsEl.classList.add('compose-cards-dock');
   const bgTab=make('button',undefined,'compose-card-btn');bgTab.type='button';bgTab.id='compose-tab-bg';bgTab.setAttribute('aria-expanded','false');
   bgTab.append(svgIcon(['M12 3a9 9 0 1 0 0 18 2.5 2.5 0 0 0 2.5-2.5c0-.6-.2-1.2-.6-1.6-.4-.4-.6-1-.6-1.6A2.5 2.5 0 0 1 15.8 13H17a4 4 0 0 0 4-4c0-3.3-4-6-9-6z']),make('span','Cor de fundo','compose-tool-label'));
   bgTab.onclick=()=>{const open=bgBar.hidden;bgBar.hidden=!open;bgTab.setAttribute('aria-expanded',String(open));bgTab.setAttribute('aria-selected',String(open));};
   const stickerTab=make('button',undefined,'compose-card-btn');stickerTab.type='button';stickerTab.id='compose-tab-stickers';
   stickerTab.append(svgIcon(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z','M9 10h.01','M15 10h.01','M8.5 14.5a4 4 0 0 0 7 0']),make('span','Emojis','compose-tool-label'));
   stickerTab.onclick=()=>$('#compose-emoji')?.click();
   if(liveBtn){liveBtn.className='compose-card-btn';const t=$('.compose-qf-text strong',liveBtn);const sm=$('.compose-qf-text small',liveBtn);if(sm)sm.remove();if(t){const s=make('span',t.textContent,'compose-tool-label');t.parentElement?.replaceWith(s);}}
   if(storyBtn){storyBtn.className='compose-card-btn';const t=$('.compose-qf-text strong',storyBtn);const sm=$('.compose-qf-text small',storyBtn);if(sm)sm.remove();if(t){const s=make('span',t.textContent,'compose-tool-label');t.parentElement?.replaceWith(s);}}
   const pollTab=$('#compose-tab-poll',composeDialog);
   const fileTab=$('#compose-tab-file',composeDialog);
   const vidTab=$('#compose-tab-video',composeDialog);
   for(const el of [photoTab,vidTab,liveBtn,bgTab,stickerTab,pollTab,fileTab,camBtn,storyBtn])if(el)toolsEl.append(el);
   all('.compose-sheet-group',composeDialog).forEach((g,i)=>{if(i>0)g.hidden=true;const lb=$('.compose-sheet-label',g);if(lb)lb.hidden=true;});
   const dockWrap=make('div',undefined,'compose-dock-wrap');
   const prevArrow=make('button','‹','compose-dock-arrow is-prev');prevArrow.type='button';prevArrow.setAttribute('aria-label','Rolar opções para a esquerda');prevArrow.hidden=true;
   const nextArrow=make('button','›','compose-dock-arrow is-next');nextArrow.type='button';nextArrow.setAttribute('aria-label','Rolar opções para a direita');nextArrow.hidden=true;
   prevArrow.onclick=()=>toolsEl.scrollBy({left:-160,behavior:'smooth'});
   nextArrow.onclick=()=>toolsEl.scrollBy({left:160,behavior:'smooth'});
   toolsEl.before(dockWrap);
   dockWrap.append(prevArrow,toolsEl,nextArrow);
   syncDockArrows=()=>{
    prevArrow.hidden=toolsEl.scrollLeft<=4;
    nextArrow.hidden=toolsEl.scrollLeft+toolsEl.clientWidth>=toolsEl.scrollWidth-4;
   };
   toolsEl.addEventListener('scroll',syncDockArrows,{passive:true});
   window.addEventListener('resize',syncDockArrows,{passive:true});
   enableWheelScroll(toolsEl);
   if(footEl){footEl.before(toolsEl.closest('.compose-sheet-group')||dockWrap);}
  }
  if(footEl&&selectors){
   const footerPills=make('div',undefined,'compose-footer-pills');
   footerPills.append(selectors);
   enableWheelScroll(footerPills);
   footEl.prepend(footerPills);
  }
  syncComposerUi=()=>{
   const hasPlace=!!$('#compose-place')?.value.trim();
   pillLoc.classList.toggle('is-active',hasPlace);
   pillMusic.classList.toggle('is-active',!!audioAttachment);
   pillTag.classList.toggle('is-active',taggedUsers.length>0);
   const hasPoll=all('#compose-poll input',composeDialog).some(i=>i.value.trim());
   const ready=!!(composeText?.value.trim()||photoAttachments.length||videoAttachment||audioAttachment||fileAttachment||hasPoll);
   if(submitBtn)submitBtn.classList.toggle('is-ready',ready);
   requestAnimationFrame(syncDockArrows);
  };
  publisher._resetV2=()=>{
   audioAttachment=null;taggedUsers=[];audioInput.value='';
   paintAudioSlot();applyBgColor('');
   musicPanel.hidden=true;tagPanel.hidden=true;bgBar.hidden=true;
   pillMusic.setAttribute('aria-expanded','false');pillTag.setAttribute('aria-expanded','false');pillLoc.setAttribute('aria-expanded','false');
   $('#compose-tab-bg')?.setAttribute('aria-expanded','false');$('#compose-tab-bg')?.setAttribute('aria-selected','false');
   syncComposerUi();
   const syncComposeViewport=()=>{
    if(!composeDialog?.open)return;
    const vv=window.visualViewport;
    if(window.innerWidth<=700&&vv){
     composeDialog.style.height=Math.round(vv.height)+'px';
     composeDialog.style.maxHeight=Math.round(vv.height)+'px';
     composeDialog.style.top=Math.round(vv.offsetTop)+'px';
     composeDialog.classList.toggle('is-kb-open',vv.height<window.innerHeight*0.8);
    }else{
     composeDialog.style.height='';composeDialog.style.maxHeight='';composeDialog.style.top='';
     composeDialog.classList.remove('is-kb-open');
    }
    requestAnimationFrame(syncDockArrows);
   };
   window.visualViewport?.addEventListener('resize',syncComposeViewport);
   window.visualViewport?.addEventListener('scroll',syncComposeViewport);
   window.addEventListener('resize',syncComposeViewport);
   composeDialog.addEventListener('close',()=>{
    composeDialog.style.height='';composeDialog.style.maxHeight='';composeDialog.style.top='';
    composeDialog.classList.remove('is-kb-open');
   });
   new MutationObserver(()=>{if(composeDialog.open)syncComposeViewport();}).observe(composeDialog,{attributes:true,attributeFilter:['open']});
   syncComposeViewport();
  };
  publisher._applyBg=applyBgColor;
 }
 $('#compose-story-open')?.addEventListener('click',()=>{closeComposerDialog();if(window.OpyCreator){window.OpyCreator.open('story');return;}openStorySheet();$('#story-form')?.scrollIntoView({behavior:'smooth',block:'nearest'});});
 if($('#publisher-photo'))$('#publisher-photo').onchange=async()=>{const input=$('#publisher-photo');const files=[...input.files];input.value='';if(!files.length)return;busy=true;try{if(photoAttachments.length+files.length>MAX_PHOTOS)throw Error('Escolha até '+MAX_PHOTOS+' fotos por publicação.');for(const f of files){const next=await readSlot(f,photoAttachments.length+files.length>1?900*1024:1.5*1024*1024);if(!/^data:image\/(png|jpeg|jpg|gif|webp);/.test(next.data))throw Error('A imagem precisa ser PNG, JPG, GIF ou WebP.');if(photoAttachments.reduce((t,p)=>t+p.bytes,0)+next.bytes>MAX_PHOTOS_BYTES)throw Error('As fotos passaram de 13 MB juntas. Tire alguma ou escolha fotos menores.');photoAttachments.push(next);}}catch(e){showError(e.message);}finally{busy=false;paintPhotos();}};
 let customVideoPoster='', activeVideoAbort=null;
 const takeVideo=async input=>{busy=true;try{const file=input.files[0];if(!file)return;const vs=$('#video-status');vs.classList.remove('is-error');const limMb=maxVideoMbNow(),limSec=Math.min(maxVideoSecNow(),240);if(file.size>limMb*1024*1024)throw Error('Este vídeo tem '+(file.size/1048576).toFixed(0)+' MB. O limite é de '+(limMb>=1024?(limMb/1024).toFixed(limMb%1024?1:0)+' GB':limMb+' MB')+'.');const badExt=/\.(pdf|txt|docx?|xlsx?|pptx?|zip|rar|exe|msi|apk|html?|js|css|json|svg|png|jpe?g|gif|webp|mp3|wav|ogg)$/i.test(file.name||'');if(badExt||(!isVideoFile(file)&&file.type&&file.type!=='application/octet-stream'))throw Error('Formato não suportado. Use MP4, MOV, WebM, MKV ou vídeos gravados no celular.');const info=await inspectVideo(file);if(info.duration&&info.duration>limSec+1)throw Error('Este vídeo tem '+clipClock(info.duration)+'. O limite do Momentos é de '+Math.round(limSec/60)+' minutos.');const next=window.OpyUploader?{name:file.name||'momento.mp4',file,bytes:file.size,chunked:true,orientation:info.orientation,poster:customVideoPoster||info.poster,previewUrl:URL.createObjectURL(file)}:(await readSlot(file));if(!next)return;if(!next.chunked&&!/^data:video\/(mp4|webm);/.test(next.data))throw Error('O arquivo precisa ser MP4, MOV ou WebM.');if(!next.chunked)next.poster=customVideoPoster||info.poster;const replaced=!!videoAttachment;if(videoAttachment?.previewUrl)try{URL.revokeObjectURL(videoAttachment.previewUrl);}catch{}videoAttachment=next;paintSlot('video-slot',next,'Remover vídeo',()=>{if(activeVideoAbort){try{activeVideoAbort.abort();}catch{}activeVideoAbort=null;}if(videoAttachment?.previewUrl)try{URL.revokeObjectURL(videoAttachment.previewUrl);}catch{}videoAttachment=null;customVideoPoster='';$('#publisher-video').value='';$('#publisher-video-camera').value='';if($('#publisher-video-cover'))$('#publisher-video-cover').value='';if($('#video-cover-status')){$('#video-cover-status').textContent='';$('#video-cover-status').hidden=true;}$('#video-status').textContent='';$('#video-status').hidden=true;syncComposerUi();});const slotVid=$('#video-slot video');if(slotVid&&info.orientation)slotVid.dataset.orient=info.orientation;const videoStatus=$('#video-status');videoStatus.hidden=false;const szTxt=window.OpyUploader?window.OpyUploader.fmtSize(file.size):(file.size/1048576).toFixed(1)+' MB';const orientTxt=info.orientation==='portrait'?` · Vertical 9:16 (${info.width}×${info.height})`:info.orientation==='landscape'?` · Horizontal 16:9 (${info.width}×${info.height})`:'';videoStatus.textContent=(replaced?'Vídeo anterior trocado. ':'Vídeo pronto: ')+szTxt+(info.duration?' · '+clipClock(info.duration):'')+orientTxt+' · otimização automática para até 1080p.';if(postBgColor)publisher._applyBg?.('');syncComposerUi();}catch(e){showError(e.message);const vs=$('#video-status');if(vs){vs.hidden=false;vs.classList.add('is-error');vs.textContent=e.message;}}finally{input.value='';busy=false;}};
 $('#publisher-video').onchange=()=>takeVideo($('#publisher-video'));
 $('#publisher-video-camera').onchange=()=>takeVideo($('#publisher-video-camera'));
 $('#choose-video-cover')?.addEventListener('click',()=>$('#publisher-video-cover')?.click());
 $('#publisher-video-cover')?.addEventListener('change',async e=>{
  const f=e.target.files?.[0];e.target.value='';if(!f)return;busy=true;
  try{const next=await readSlot(f,320*1024);if(!next||!/^data:image\/(png|jpeg|webp);/.test(next.data))throw Error('A capa precisa ser PNG, JPG ou WebP.');customVideoPoster=next.data;if(videoAttachment)videoAttachment.poster=next.data;const cs=$('#video-cover-status');if(cs){cs.hidden=false;cs.textContent='Capa personalizada pronta: '+f.name;}}
  catch(err){showError(err.message);}finally{busy=false;}
 });
 $('#choose-video-sub')?.addEventListener('click',()=>$('#publisher-video-sub')?.click());
 $('#publisher-video-sub')?.addEventListener('change',async e=>{
  const f=e.target.files?.[0];e.target.value='';if(!f)return;
  try{if(f.size>64*1024)throw Error('Escolha um arquivo de legenda .vtt ou .srt de até 64 KB.');const txt=await f.text();const box=$('#video-sub-text');if(box)box.value=txt.slice(0,20000);const ss=$('#video-sub-status');if(ss){ss.hidden=false;ss.textContent='Legenda carregada: '+f.name;}}
  catch(err){showError(err.message);}
 });
 $('#publisher-document').onchange=async()=>{busy=true;try{const next=await readSlot($('#publisher-document').files[0]);if(!next)return;if(!/\.(pdf|txt|docx|doc)$/i.test(next.name))throw Error('O arquivo precisa ser PDF, TXT, DOC ou DOCX.');const replaced=!!fileAttachment;fileAttachment=next;paintSlot('file-slot',next,'Remover arquivo',()=>{fileAttachment=null;$('#publisher-document').value='';$('#file-status').textContent='';$('#file-status').hidden=true;syncComposerUi();});const fileStatus=$('#file-status');fileStatus.hidden=false;fileStatus.textContent=replaced?'O arquivo anterior foi trocado. A publicação leva um único arquivo.':'Arquivo pronto. A publicação leva um único arquivo.';if(postBgColor)publisher._applyBg?.('');syncComposerUi();}catch(e){showError(e.message);$('#file-status').textContent=e.message;$('#publisher-document').value='';}finally{busy=false;}};
 selectFormat('text');all('[data-compose-tool]').forEach(b=>b.onclick=()=>selectFormat(b.getAttribute('aria-selected')==='true'&&b.dataset.composeTool!=='text'?'text':b.dataset.composeTool));
 $('#compose-emoji')?.addEventListener('click',()=>{const box=$('#compose-emoji-box'),btn=$('#compose-emoji');if(!box.hidden){box.hidden=true;btn.setAttribute('aria-expanded','false');return;}openComposer();btn.setAttribute('aria-expanded','true');picker(box,composeText,()=>{box.hidden=true;btn.setAttribute('aria-expanded','false');});});
document.addEventListener('opy:attach-emoji',async e=>{
 try{
  if(photoAttachments.length>=10)return showError('Escolha até 10 fotos.');
  const r=await fetch(e.detail.url);const blob=await r.blob();
  const data=await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(blob);});
  photoAttachments.push({name:e.detail.name||'emoji.png',data});paintPhotos();openComposer();
 }catch(err){showError(err.message||'Não foi possível anexar o emoji.');}
});
 all('[data-compose-tool]').forEach(b=>b.addEventListener('click',()=>{openComposer();if(b.dataset.composeTool==='poll'&&postBgColor)publisher._applyBg?.('');syncComposerUi();}));
 composeText?.addEventListener('input',()=>{growCompose();syncComposerUi();});
 all('#compose-poll input',publisher).forEach(i=>i.addEventListener('input',syncComposerUi));
 $('.compose-tools',publisher)?.addEventListener('keydown',event=>{const tabs=all('[data-compose-tool]',publisher);const index=tabs.indexOf(document.activeElement);if(index<0||(event.key!=='ArrowRight'&&event.key!=='ArrowLeft'))return;event.preventDefault();const next=tabs[(index+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length];selectFormat(next.dataset.composeTool);next.focus();});
 $('#choose-photo')?.addEventListener('click',()=>$('#publisher-photo')?.click());
 $('#choose-photo-camera')?.addEventListener('click',()=>$('#compose-camera-open')?.click());
 $('#choose-video').onclick=()=>$('#publisher-video').click();
 $('#record-video').onclick=()=>{if(window.OpyCreator){closeComposerDialog();window.OpyCreator.open('momento');return;}$('#publisher-video-camera').click();};
 $('#record-video-native')?.addEventListener('click',()=>$('#publisher-video-camera').click());
 $('#compose-camera-open').onclick=async()=>{$('#compose-camera-status').textContent='';$('#compose-camera').hidden=false;try{await startCamera($('#compose-preview'),false);$('#compose-preview')?.classList.toggle('is-mirror',cameraFacing==='user');}catch(error){$('#compose-camera-status').textContent=error.message;stopCamera();}};
 $('#compose-camera-flip')?.addEventListener('click',async()=>{cameraFacing=cameraFacing==='environment'?'user':'environment';$('#compose-camera-status').textContent='';try{await startCamera($('#compose-preview'),false);$('#compose-preview')?.classList.toggle('is-mirror',cameraFacing==='user');}catch(error){$('#compose-camera-status').textContent=error.message;}});
 $('#compose-camera-close').onclick=()=>{stopCamera();$('#compose-camera').hidden=true;};
 $('#compose-shutter').onclick=async()=>{try{const file=await snapPhoto($('#compose-preview'));if(photoAttachments.length>=MAX_PHOTOS)throw Error('Escolha até '+MAX_PHOTOS+' fotos por publicação.');photoAttachments.push(await readSlot(file,photoAttachments.length?900*1024:undefined));stopCamera();$('#compose-camera').hidden=true;selectFormat('text');paintPhotos();}catch(error){$('#compose-camera-status').textContent=error.message;}};
 $('#choose-file').onclick=()=>$('#publisher-document').click();
 // Botões do estúdio da live: preview/live.js (bindLiveStudio).
 publisher.onsubmit=async e=>{
  e.preventDefault();const status=$('#preview-form-status');
  if(busy){status.textContent='Aguarde o vídeo ou o arquivo terminar de entrar.';return;}
  const format=selectedFormat();
  if(format==='live'){status.textContent=liveSession?'Você está ao vivo. Toque em "Encerrar live" quando terminar.':'Para transmitir, toque em "Abrir câmera" e depois em "Começar a transmitir".';return;}
  const submit=$('[type=submit]',publisher);submit.disabled=true;
  const progress=$('#compose-upload-progress');
  try{
   const place=$('#compose-place').value.trim();
   const hasPhoto=photoAttachments.length>0;
   let finalText=$('#preview-text').value;
   for(const u of taggedUsers){if(!new RegExp('(?:^|\\s)@'+u.username+'\\b','i').test(finalText))finalText=(finalText?finalText.trimEnd()+' ':'')+'@'+u.username;}
   if(!finalText.trim()&&!hasPhoto&&!videoAttachment&&!audioAttachment&&!fileAttachment)throw Error('Escreva o que fica visível ou adicione mídia à publicação.');
   if(format==='photo'&&!photoAttachments.length)throw Error('Escolha ou capture uma foto para esta publicação.');
   if(format==='video'&&!videoAttachment)throw Error('Escolha ou grave o momento antes de publicar.');
   if(format==='file'&&!fileAttachment)throw Error('Escolha o arquivo desta publicação.');
   if(format==='location'&&place.length<2)throw Error('Escreva a localização com pelo menos 2 caracteres.');
   const poll=format==='poll'?all('#compose-poll input').map(i=>i.value.trim()).filter(Boolean):null;
   if(poll&&poll.length<2)throw Error('Preencha pelo menos duas opções da enquete.');
   if(progress){progress.hidden=false;progress.classList.add('is-busy');}
   const target=$('#preview-community-target')?.value||'';const pageId=target.startsWith('page:')?target.slice(5):'';const communityId=pageId?'':target;
   let uploadedMediaId='';
   if(videoAttachment?.chunked&&videoAttachment.file&&window.OpyUploader){
    activeVideoAbort=new AbortController();
    const cancelBtn=progress?($('#compose-upload-cancel')||Object.assign(make('button','Cancelar envio','preview-secondary'),{id:'compose-upload-cancel',type:'button'})):null;
    if(cancelBtn&&progress&&!cancelBtn.isConnected)progress.append(cancelBtn);
    if(cancelBtn){cancelBtn.hidden=false;cancelBtn.onclick=()=>{try{activeVideoAbort?.abort();}catch{}};}
    try{
     const upRes=await window.OpyUploader.uploadFile(videoAttachment.file,{
      kind:'video',
      context:'momentos',
      chunkSize:state?.mediaLimits?.chunkSizeBytes,
      waitForReady:true,
      signal:activeVideoAbort.signal,
      onProgress:p=>{
       if(!progress)return;
       progress.classList.toggle('is-busy',p.phase==='validating'||p.phase==='init'||p.phase==='reconnecting');
       if($('#compose-progress-bar'))$('#compose-progress-bar').style.width=(p.percent||0)+'%';
       if($('#compose-progress-label'))$('#compose-progress-label').textContent=p.label||('Enviando… '+(p.percent||0)+'%');
      }
     });
     uploadedMediaId=upRes.mediaId;
    }finally{
     activeVideoAbort=null;
     if(cancelBtn)cancelBtn.hidden=true;
    }
   }
   await change({
    action:'publish',
    text:finalText,
    audience:pageId?'public':$('#preview-audience').value,
    communityId,
    ...(pageId?{pageId}:{}),
    // O que foi anexado vai junto, mesmo que a pessoa tenha voltado para outra aba antes de publicar.
    ...(videoAttachment&&(customVideoPoster||videoAttachment.poster)?{poster:{name:'capa.jpg',data:customVideoPoster||videoAttachment.poster}}:{}),
    ...(videoAttachment&&$('#video-sub-text')?.value.trim()?{subtitles:[{lang:$('#video-sub-lang')?.value.trim()||'Português',label:$('#video-sub-lang')?.value.trim()||'Português',text:$('#video-sub-text').value}]}:{}),
    ...(uploadedMediaId?{uploadedMediaId}:{media:videoAttachment?{name:videoAttachment.name,data:videoAttachment.data}:photoAttachments.length===1?{name:photoAttachments[0].name,data:photoAttachments[0].data}:null}),
    ...(!videoAttachment&&photoAttachments.length>1?{photos:photoAttachments.map(p=>({name:p.name,data:p.data}))}:{}),
    file:fileAttachment?{name:fileAttachment.name,data:fileAttachment.data}:null,
    ...(audioAttachment?{audio:{name:audioAttachment.name,data:audioAttachment.data}}:{}),
    ...(postBgColor&&!hasPhoto&&!videoAttachment&&!fileAttachment&&!poll?{bgColor:postBgColor}:{}),
    ...(!videoAttachment&&photoAttachments.length&&$('#photo-alt')?.value.trim()?{alt:$('#photo-alt').value.trim()}:{}),
    location:place,
    ...(poll?{poll}:{})
   },!uploadedMediaId&&(videoAttachment||photoAttachments.length||fileAttachment||audioAttachment)?{onProgress:f=>{if(!progress)return;const pct=Math.round(f*100);progress.classList.toggle('is-busy',pct>=100);$('#compose-progress-bar').style.width=pct>=100?'':pct+'%';$('#compose-progress-label').textContent=pct>=100?'Processando no servidor…':'Enviando… '+pct+'%';}}:undefined);
   if(videoAttachment?.previewUrl)try{URL.revokeObjectURL(videoAttachment.previewUrl);}catch{}
   publisher.reset();videoAttachment=null;customVideoPoster='';fileAttachment=null;photoAttachments=[];if($('#compose-emoji-box')){$('#compose-emoji-box').hidden=true;$('#compose-emoji').setAttribute('aria-expanded','false');}
   paintSlot('video-slot',null);paintSlot('file-slot',null);paintPhotos();publisher._resetV2?.();
   $('#video-status').textContent='';$('#video-status').hidden=true;$('#file-status').textContent='';$('#file-status').hidden=true;
   if($('#video-cover-status')){$('#video-cover-status').textContent='';$('#video-cover-status').hidden=true;}
   if($('#video-sub-status')){$('#video-sub-status').textContent='';$('#video-sub-status').hidden=true;}
   selectFormat('text');$('#preview-text').style.height='';
   status.textContent='';
   if(composeDialog?.open)closeComposerDialog();
   toast('Publicação compartilhada.');
  }catch(err){status.textContent=err.message;showError(err.message);}
  finally{if(progress){progress.classList.remove('is-busy');progress.hidden=true;$('#compose-progress-bar').style.width='';$('#compose-progress-label').textContent='Enviando publicação…';}submit.disabled=false;}
 };
}
$('#chat-dock-close')?.addEventListener('click',()=>{const dock=$('#chat-dock');if(dock)dock.hidden=true;dockChatKey='';});
$('#chat-dock-form')?.addEventListener('submit',async e=>{e.preventDefault();if(!dockChatKey)return;const input=$('#chat-dock-input');const status=$('#chat-dock-status');const b=$('[type=submit]',e.target);b.disabled=true;try{await change({action:'dm',toKey:dockChatKey,text:input.value});input.value='';if(status)status.textContent='';}catch(err){if(status)status.textContent=err.message;}finally{b.disabled=false;input?.focus();}});
$('#profile-avatar-input')?.addEventListener('change',e=>uploadProfileMedia('avatar',e.target));
$('#profile-cover-input')?.addEventListener('change',e=>uploadProfileMedia('cover',e.target));
all('[data-remove-media]').forEach(b=>b.addEventListener('click',()=>change({action:'profile_media',kind:b.dataset.removeMedia,media:null}).catch(e=>showError(e.message))));
$('[data-close-edit]')?.addEventListener('click',()=>$('#profile-edit-dialog').close());
$('#iara-form')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.target;const field=$('#iara-text');const submit=$('[type=submit]',form);const status=$('#iara-status');const description=field.value;submit.disabled=true;status.textContent='Registrando pedido…';try{await change({action:'iara_request',text:description});field.value='';status.textContent='Pedido registrado. Baixe o briefing para encaminhar à equipe.';$('#iara-tickets')?.scrollIntoView({behavior:'smooth',block:'nearest'});}catch(error){status.textContent=error.message;}finally{submit.disabled=false;}});
const etniaForm=$('#etnia-form');
if(etniaForm){
 const field=$('#etnia-text');
 const log=$('#etnia-log');
 const grow=()=>{field.style.height='44px';field.style.height=Math.min(120,field.scrollHeight)+'px';};
 const follow=()=>{if(log&&log.dataset.stick!=='0')log.scrollTop=log.scrollHeight;};
 const fit=()=>{const vv=window.visualViewport;if(!vv)return;document.body.style.height=Math.round(vv.height)+'px';window.scrollTo(0,0);};
 field.addEventListener('input',grow);
 log?.addEventListener('scroll',()=>{const gap=log.scrollHeight-log.scrollTop-log.clientHeight;log.dataset.stick=gap<64?'1':'0';});
 if(window.visualViewport){window.visualViewport.addEventListener('resize',fit);window.visualViewport.addEventListener('scroll',fit);fit();}
 grow();
 etniaForm.addEventListener('submit',async e=>{e.preventDefault();const submit=$('[type=submit]',etniaForm);const status=$('#etnia-status');const text=field.value.trim();if(!text){status.textContent='Escreva a pergunta antes de enviar.';return;}submit.disabled=true;status.textContent='';field.value='';grow();if(log){log.dataset.stick='1';const mine=etniaBubble('user',text,'');const wait=etniaBubble('etnia','Consultando o material desta prévia…','');mine.dataset.pending='1';wait.dataset.pending='1';log.append(mine,wait);follow();}try{await change({action:'etnia',text});}catch(err){status.textContent=err.message;field.value=text;grow();log?.querySelectorAll('[data-pending]').forEach(node=>node.remove());}finally{submit.disabled=false;field.focus({preventScroll:true});}});
 field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();etniaForm.requestSubmit();}});
 all('[data-etnia-suggest]').forEach(b=>b.addEventListener('click',()=>{field.value=b.textContent;etniaForm.requestSubmit();}));
}
$('#preview-password')?.addEventListener('click',()=>openPasswordDialog(false));
all('#preview-logout,#opy-account-logout,[data-opy-logout]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{window.OpyRealtime?.disconnectAll();await api({action:'logout'});location.replace('/entrar/');}catch(e){showError(e.message);button.disabled=false;}}));
if(document.body.dataset.previewRoute==='entrar'){bindWelcome();}else if(document.body.dataset.previewRoute==='admin'){setTimeout(()=>{refresh().catch(()=>{});},600);}else{refresh().then(()=>{openHashPost();handleHashActions();const sid=new URLSearchParams(location.search).get('story');if(sid&&window.OpyStories)window.OpyStories.open(sid,{fromLink:true});});window.addEventListener('hashchange',handleHashActions);window.addEventListener('hashchange',openHashPost);bindPullToRefresh();}
// Tempo real (WebSockets/Pusher): atualiza Maracá, contadores de chat, presença e EtnIA sem polling contínuo.
// O intervalo abaixo atua apenas como fallback degradado quando o WebSocket não está conectado.
if(window.OpyRealtime&&document.body.dataset.previewRoute!=='entrar'){
 let rtRefreshTimer=0;
 const scheduleRtRefresh=()=>{if(rtRefreshTimer)return;rtRefreshTimer=setTimeout(()=>{rtRefreshTimer=0;if(!document.hidden&&!busy&&!$('#story-viewer')?.open&&!$('#live-viewer')?.open)refresh();},350);};
 window.OpyRealtime.on('notification.created',()=>{notifData.loaded=false;if(state){state.unreadNotifications=(state.unreadNotifications||0)+1;render();}window.OpySounds?.play('maraca_new');scheduleRtRefresh();});
 window.OpyRealtime.on('notification.unread_count.updated',env=>{notifData.loaded=false;if(state&&typeof env?.payload?.unread_count==='number'){state.unreadNotifications=env.payload.unread_count;render();}});
 window.OpyRealtime.on('notification.read',()=>{notifData.loaded=false;});
 window.OpyRealtime.on('notification.read_all',()=>{notifData.loaded=false;if(state){state.unreadNotifications=0;render();}});
 window.OpyRealtime.on('conversation.unread_count.updated',env=>{if(state&&typeof env?.payload?.unread_chat_count==='number'){state.unreadChatCount=env.payload.unread_chat_count;render();}});
 window.OpyRealtime.on('user.presence.updated',env=>{if(state?.presence&&env?.payload?.key){if(env.payload.status)state.presence[env.payload.key]=env.payload.status;else delete state.presence[env.payload.key];render();}});
 window.OpyRealtime.on('ai.response.started',env=>{const log=$('#etnia-log');if(!log)return;log.querySelectorAll('[data-pending]').forEach(n=>n.remove());const b=etniaBubble('etnia','','');b.dataset.aiResponseId=env?.payload?.response_id||'';b.dataset.streaming='1';log.append(b);if(log.dataset.stick!=='0')log.scrollTop=log.scrollHeight;});
 window.OpyRealtime.on('ai.response.delta',env=>{const log=$('#etnia-log');const rid=env?.payload?.response_id;if(!log||!rid)return;let b=log.querySelector(`[data-ai-response-id="${CSS.escape(rid)}"]`);if(!b){b=etniaBubble('etnia','','');b.dataset.aiResponseId=rid;log.append(b);}const p=b.querySelector('p');if(p)p.textContent+=(env?.payload?.delta||'');if(log.dataset.stick!=='0')log.scrollTop=log.scrollHeight;});
 window.OpyRealtime.on('ai.response.completed',()=>{scheduleRtRefresh();});
 window.OpyRealtime.on('ai.response.failed',env=>{const status=$('#etnia-status');if(status)status.textContent=env?.payload?.error||'Não foi possível concluir a resposta.';scheduleRtRefresh();});
 window.addEventListener('opy:rt-resync',()=>{notifData.loaded=false;scheduleRtRefresh();});
}
// Com o visualizador de stories ou a live abertos, a atualização periódica espera: redesenhar a página atrás deles só trava a animação.
if(!['entrar','messages','admin'].includes(document.body.dataset.previewRoute))setInterval(()=>{if(window.OpyRealtime?.isConnected())return;if(!document.hidden&&!busy&&!$('#story-viewer')?.open&&!$('#live-viewer')?.open)refresh();},document.body.dataset.previewRoute==='messages'?4000:30000);
function offerInstall(){
  const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
  const OFFICIAL_ORIGIN='https://etnias.site';
  const isOfficialProd=location.hostname==='etnias.site'||location.hostname==='www.etnias.site';
  const ua=navigator.userAgent||'';
  const ios=/iphone|ipad|ipod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const iosOtherBrowser=ios&&/CriOS|FxiOS|EdgiOS|OPiOS|Instagram|FBAN|FBAV|WhatsApp/i.test(ua);
  const android=/android/i.test(ua);
  const androidInApp=android&&/Instagram|FBAN|FBAV|WhatsApp|wv\)/i.test(ua);
  let deferred=null;

  function openInstallGuide(mode){
    const isIos=mode==='ios';
    if(!isOfficialProd){location.href=OFFICIAL_ORIGIN+'/?instalar=1';return;}
    document.querySelectorAll('dialog.install-ios-dialog').forEach(d=>{try{d.close();}catch{}d.remove();});
    const dlg=make('dialog',undefined,'opy-dialog install-ios-dialog');
    dlg.setAttribute('aria-labelledby','install-ios-title');
    const head=make('div',undefined,'install-ios-head');
    const ico=document.createElement('img');
    ico.src='/assets/opy/apple-touch-icon.png?v=20261105.2';ico.alt='Etnias';ico.width=52;ico.height=52;ico.className='install-ios-icon';
    const titleWrap=make('div');
    const h2=make('h2',isIos?'Instalar Etnias no iPhone / iPad':'Instalar Etnias no Android');h2.id='install-ios-title';
    const badge=make('span','Aplicativo oficial · etnias.site','install-ios-badge');
    titleWrap.append(h2,badge);
    const xBtn=make('button','✕','install-close');xBtn.type='button';xBtn.setAttribute('aria-label','Fechar');xBtn.onclick=()=>dlg.close();
    head.append(ico,titleWrap,xBtn);
    dlg.append(head);
    if((isIos&&iosOtherBrowser)||(!isIos&&androidInApp)){
      const warn=make('div',undefined,'install-ios-warn');
      warn.append(make('p',isIos?'Para instalar o aplicativo oficial no iPhone/iPad, abra https://etnias.site no Safari.':'Para instalar o aplicativo oficial no Android, abra https://etnias.site no Google Chrome.'));
      const copyBtn=button('Copiar link etnias.site',async()=>{
        try{await navigator.clipboard.writeText(OFFICIAL_ORIGIN+'/');toast(isIos?'Link https://etnias.site copiado. Abra no Safari.':'Link https://etnias.site copiado. Abra no Chrome.');}
        catch{toast(isIos?'Abra https://etnias.site no Safari.':'Abra https://etnias.site no Chrome.');}
      },warn);
      copyBtn.className='opy-primary';
      dlg.append(warn);
    }
    const ol=make('ol',undefined,'install-ios-steps');
    if(isIos){
      const s1=make('li');
      s1.append(document.createTextNode('No Safari, toque no botão '),make('strong','Compartilhar'),' (ícone de quadrado com seta para cima na barra do navegador).');
      const s2=make('li');
      s2.append(document.createTextNode('Role as opções e toque em '),make('strong','Adicionar à Tela de Início'),'.');
      const s3=make('li');
      s3.append(document.createTextNode('Confirme tocando em '),make('strong','Adicionar'),' no canto superior direito.');
      ol.append(s1,s2,s3);
    }else{
      const s1=make('li');
      s1.append(document.createTextNode('No Chrome, toque no menu '),make('strong','⋮'),' (três pontinhos no canto superior direito).');
      const s2=make('li');
      s2.append(document.createTextNode('Toque em '),make('strong','Instalar aplicativo'),' ou ',make('strong','Adicionar à tela inicial'),'.');
      const s3=make('li');
      s3.append(document.createTextNode('Confirme tocando em '),make('strong','Instalar'),'.');
      ol.append(s1,s2,s3);
    }
    const note=make('p','O aplicativo abre em tela cheia conectado diretamente à versão oficial mais recente do Etnias.site, com login, publicações, mensagens e notificações.','install-ios-foot');
    const actions=make('div',undefined,'install-ios-actions');
    const okBtn=button('Entendi',()=>dlg.close(),actions);okBtn.className='opy-primary';
    dlg.append(ol,note,actions);
    dlg.addEventListener('close',()=>dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  async function triggerInstall(preferMode){
    if(!isOfficialProd){location.href=OFFICIAL_ORIGIN+'/?instalar=1';return;}
    if(deferred){
      try{
        deferred.prompt();
        const choice=await deferred.userChoice;
        deferred=null;
        if(choice.outcome==='accepted')hide();
      }catch{}
      return;
    }
    openInstallGuide(preferMode||(ios?'ios':'android'));
  }

  all('[data-opy-install-ios]').forEach(btn=>{
    if(btn.dataset.opyInstallBound)return;
    btn.dataset.opyInstallBound='1';
    btn.addEventListener('click',()=>openInstallGuide('ios'));
  });
  all('[data-opy-install-android]').forEach(btn=>{
    if(btn.dataset.opyInstallBound)return;
    btn.dataset.opyInstallBound='1';
    btn.addEventListener('click',()=>triggerInstall('android'));
  });

  // Dentro do app nativo (Capacitor) ou PWA já instalado não há o que instalar.
  if(standalone||window.Capacitor)return;
  const wantsInstall=new URLSearchParams(location.search).get('instalar')==='1';
  if(wantsInstall&&ios&&isOfficialProd)setTimeout(()=>openInstallGuide('ios'),350);

  const bar=make('div',undefined,'install-bar');
  bar.setAttribute('role','region');
  bar.setAttribute('aria-label','Instalar o aplicativo oficial Etnias');
  const mark=document.createElement('img');
  mark.className='install-mark';
  mark.src='/assets/opy/apple-touch-icon.png?v=20261105.2';
  mark.alt='';
  mark.width=44;
  mark.height=44;
  const install=make('button',ios?'Instalar no iPhone (iOS)':android?'Instalar no Android':'Instalar aplicativo','opy-primary');
  install.type='button';
  const steps=document.createElement('p');
  steps.className='install-note';
  steps.hidden=true;
  steps.textContent=isOfficialProd
    ?(ios?'No iPhone/iPad, toque em Compartilhar no Safari e depois em Adicionar à Tela de Início.':'No Android, toque em Instalar aplicativo no menu do Chrome.')
    :'Este é um ambiente de homologação. A instalação abre a versão oficial em https://etnias.site.';
  const hide=()=>{bar.remove();document.body.classList.remove('has-install');};
  const panel=document.querySelector('.welcome-panel');
  const closedKey='opy-install-fechado';
  if(!panel&&!wantsInstall){try{if(Date.now()-Number(localStorage.getItem(closedKey)||0)<30*864e5)return;}catch{}}
  const close=make('button','✕','install-close');
  close.type='button';
  close.setAttribute('aria-label','Fechar');
  close.addEventListener('click',()=>{try{localStorage.setItem(closedKey,String(Date.now()));}catch{}hide();});
  const mount=()=>{
    const showInstallBtn=(isOfficialProd&&(deferred||ios||android))||(!isOfficialProd&&(ios||android));
    if(!showInstallBtn)return;
    bar.replaceChildren(mark,install,...(panel?[]:[close]),steps);
    document.body.classList.add('has-install');
    if(!bar.isConnected){
      const notice=document.querySelector('.preview-notice');
      if(panel)panel.prepend(bar);
      else if(notice)notice.insertAdjacentElement('afterend',bar);
      else (document.querySelector('#conteudo')||document.body).prepend(bar);
    }
  };
  install.addEventListener('click',async()=>{
    install.disabled=true;
    try{await triggerInstall(ios?'ios':'android');}
    finally{install.disabled=false;}
  });
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    if(!isOfficialProd)return;
    deferred=event;steps.hidden=true;mount();
  });
  window.addEventListener('appinstalled',hide);
  if(ios||android||wantsInstall)mount();
}
offerInstall();
if(!window.__opyPressBound){
  window.__opyPressBound=true;
  let pressed=null,timer=0;
  const release=()=>{const node=pressed;pressed=null;if(!node)return;clearTimeout(timer);timer=setTimeout(()=>node.classList.remove('opy-pressed'),220);};
  document.addEventListener('pointerdown',event=>{
    if(event.target.closest('input, textarea, select'))return;
    const control=event.target.closest('a, button, label, summary, [role="button"]');
    if(!control||control.disabled)return;
    clearTimeout(timer);
    if(pressed&&pressed!==control)pressed.classList.remove('opy-pressed');
    pressed=control;
    control.classList.add('opy-pressed');
  },{passive:true});
  document.addEventListener('pointerup',release,{passive:true});
  document.addEventListener('pointercancel',release,{passive:true});
}
// Ponte para preview/live.js (estúdio, convidado e visualizador da live), que vive fora deste escopo.
labelBottomBar();
(function initOpeningVideo(){
 const r=document.body.dataset.previewRoute||'';
 const force=new URLSearchParams(location.search).get('opening')==='1';
 if(!force&&!['home','feed',''].includes(r))return;
 let disabled=false;
 try{disabled=localStorage.getItem('opy-opening')==='off';}catch{}
 if(!force&&disabled)return;
 const launch=(chosen)=>{
  if(openingLaunched)return;
  openingLaunched=true;
  openingPending=null;
  let variant=chosen||'default';
  if(state?.me?.pronouns!==undefined)variant=openingVariantFor(state.me.pronouns);
  const wrap=make('div',undefined,'opy-opening-splash');wrap.id='opy-opening-splash';wrap.setAttribute('role','dialog');wrap.setAttribute('aria-label','Abertura do Etnias');
  // UTAC 042.2 — on-tap (R18-1/R18-2): antes do toque não há <video> no DOM nem bytes de mp4.
  const stage=make('div',undefined,'opy-opening-stage');
  stage.append(make('p','Abertura Etnias','opy-opening-title'));
  const cta=button('Ver a abertura',()=>start(),stage);cta.className='opy-opening-cta';
  const bar=make('div',undefined,'opy-opening-bar');
  let vid=null;
  const soundBtn=button('🔊 Ativar som',()=>{
   if(!vid)return;
   vid.muted=false;vid.defaultMuted=false;vid.removeAttribute('muted');vid.volume=1;
   soundBtn.hidden=true;
   try{const rp=vid.play();if(rp&&typeof rp.catch==='function')rp.catch(()=>{});}catch{}
  },bar);soundBtn.className='opy-opening-btn';soundBtn.hidden=true;
  const prefBtn=button(disabled?'Ativar abertura':'Desativar abertura',()=>{
   const nextOff=!disabled;
   disabled=nextOff;
   try{localStorage.setItem('opy-opening',nextOff?'off':'on');}catch{}
   prefBtn.textContent=nextOff?'Ativar abertura':'Desativar abertura';
   toast(nextOff?'Animação de abertura desativada. Reative em Configurações > Aparência.':'Animação de abertura ativada.');
   if(nextOff)close();
  },bar);prefBtn.className='opy-opening-btn';
  const skipBtn=button('Pular ✕',()=>close(),bar);skipBtn.className='opy-opening-btn';
  let closed=false,timer=0;
  const close=()=>{if(closed)return;closed=true;clearTimeout(timer);document.removeEventListener('keydown',onEsc);document.body.classList.add('opy-opening-reveal');wrap.classList.add('is-closing');setTimeout(()=>{try{if(vid)vid.pause();}catch{}wrap.remove();document.body.classList.remove('opy-opening-reveal');},880);};
  const onEsc=e=>{if(e.key==='Escape')close();};
  document.addEventListener('keydown',onEsc);
  wrap.addEventListener('click',e=>{if(e.target===wrap)close();});
  function start(){
   if(closed||vid)return;
   clearTimeout(timer);
   const v=document.createElement('video');
   v.muted=false;v.volume=1;v.playsInline=true;v.setAttribute('playsinline','');v.preload='auto';
   v.addEventListener('click',()=>{if(v.muted){v.muted=false;v.defaultMuted=false;v.removeAttribute('muted');soundBtn.hidden=true;}});
   v.addEventListener('ended',close);
   v.addEventListener('error',close);
   vid=v;
   v.src=variant==='mulher'?'/assets/opy/opening-etnias-mulher.mp4?v=20261201a':'/assets/opy/opening-etnias.mp4?v=20261201a';
   wrap.replaceChildren(v,bar);  // vídeo a ecrã inteiro, como antes (a barra é position:fixed)
   timer=setTimeout(close,14000);
   const p=v.play();
   if(p&&typeof p.catch==='function'){
    p.catch(()=>{
     v.muted=true;v.defaultMuted=true;v.setAttribute('muted','');
     soundBtn.hidden=false;
     const p2=v.play();if(p2&&typeof p2.catch==='function')p2.catch(()=>{});
    });
   }
  }
  timer=setTimeout(close,8000);
  wrap.append(stage,bar);document.body.append(wrap);
 };
 let saved='';
 try{saved=localStorage.getItem('opy-opening-variant')||'';}catch{}
 if(force||state?.me?.pronouns!==undefined){
  launch(state?.me?.pronouns!==undefined?openingVariantFor(state.me.pronouns):(saved||'default'));
 }else if(saved==='mulher'||saved==='homem'||saved==='default'){
  launch(saved);
 }else{
  openingPending=v=>launch(v);
  setTimeout(()=>{if(!openingLaunched)launch('default');},1200);
 }
})();
(()=>{
 const swapRecursosIcon=()=>{
  document.querySelectorAll('summary.opy-tools-toggle').forEach(el=>{
   if(el.querySelector('img.opy-tools-icon'))return;
   const img=document.createElement('img');
   img.className='opy-tools-icon';
   img.src='/assets/opy/icons/nav-recursos.png?v=20261129a';
   img.alt='';
   img.width=32;img.height=32;
   img.decoding='async';
   el.replaceChildren(img);
  });
  document.querySelectorAll('aside.opy-sidebar').forEach(sidebar=>{
   if(sidebar.querySelector('a[data-opy-destination="jogos"]'))return;
   const coleta=sidebar.querySelector('a[data-opy-destination="coletas"]');
   if(!coleta)return;
   const a=document.createElement('a');
   a.className='opy-nav-item';
   a.setAttribute('data-opy-destination','jogos');
   a.href='/jogos/';
   if(location.pathname.startsWith('/jogos'))a.setAttribute('aria-current','page');
   a.innerHTML='<img class="opy-icon opy-picture" src="/assets/opy/icons/jogos.png?v=20261110.1" alt="" width="64" height="64" loading="lazy" decoding="async"><span>Jogos</span>';
   coleta.insertAdjacentElement('afterend',a);
  });
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',swapRecursosIcon,{once:true});
 else swapRecursosIcon();
})();
window.OpyShared={renderPost,$,all,make,button,api,apiGet,change,toast,showError,emptyState,youtubeCard,linkified,openLightbox,avatarNode,openProfile,plural,startCamera,stopCamera,getCameraZoomInfo,setCameraZoom,render:()=>render(),refresh:()=>refresh(),isSeen:id=>seenStories.has(id),markSeen:id=>markStorySeen(id),snapPhoto,shrinkPhoto,recorderMime,createVideoRecorder,isVideoFile,inspectVideo,clipClock,maxVideoMbNow,maxVideoSecNow,readSlot,verifiedBadge,
 get state(){return state;},get cameraStream(){return cameraStream;},get cameraFacing(){return cameraFacing;},set cameraFacing(v){cameraFacing=v;},
 get liveSession(){return liveSession;},set liveSession(v){liveSession=v;},get liveMode(){return liveMode;},set liveMode(v){liveMode=v;},get liveViewer(){return liveViewer;},set liveViewer(v){liveViewer=v;}};
(()=>{
 const shell=document.querySelector('.opy-game-shell');
 if(!shell)return;
 const splash=shell.querySelector('.opy-game-splash');
 const frame=shell.querySelector('.opy-game-frame');
 const fullBtn=shell.querySelector('#opy-game-full-link')||shell.querySelector('.opy-game-head a[target="_blank"]');
 const thumbEl=shell.querySelector('#opy-game-active-thumb');
 const titleEl=shell.querySelector('#opy-game-active-title');
 const descEl=shell.querySelector('#opy-game-active-desc');
 const posterEl=shell.querySelector('#opy-game-active-poster');
 const GAMES={
  tupan:{
   title:'Tupan, Papagaio, Canindé',
   desc:'Exclusivo em Etnias On-line · 2 jogadores (1v1) ou contra a máquina.',
   img:'/assets/opy/tupan-capa.jpg',
   url:'https://tupan.179-66-136-125.sslip.io/'
  },
  turiawara:{
   title:'TURIWARA',
   desc:'Jogo indígena de aventura e corrida infinita · Online e offline.',
   img:'/assets/opy/turiawara-capa.jpg',
   url:'/jogos/turiawara/?v=20261219j'
  }
 };
 let currentGame='tupan';
 const selectGame=(key)=>{
  if(!GAMES[key])return;
  currentGame=key;
  const g=GAMES[key];
  shell.querySelectorAll('[data-opy-game-select]').forEach(btn=>{
   const active=btn.getAttribute('data-opy-game-select')===key;
   btn.classList.toggle('is-active',active);
   btn.setAttribute('aria-selected',active?'true':'false');
  });
  if(thumbEl){thumbEl.src=g.img;thumbEl.alt=g.title;}
  if(titleEl)titleEl.textContent=g.title;
  if(descEl)descEl.textContent=g.desc;
  if(posterEl){posterEl.src=g.img;posterEl.alt='Abertura de '+g.title;}
  if(fullBtn)fullBtn.href=g.url;
  if(frame){frame.dataset.src=g.url;frame.title=g.title;frame.removeAttribute('src');frame.hidden=true;}
  if(splash)splash.hidden=false;
 };
 const buildGameUrl=(salaCode)=>{
  const g=GAMES[currentGame]||GAMES.tupan;
  const base=(frame?.dataset.src||g.url).replace(/\/$/,'');
  const q=new URLSearchParams();
  if(state?.me?.name)q.set(currentGame==='turiawara'?'player':'name',state.me.name);
  if(state?.me?.id)q.set('uid',state.me.id);
  if(currentGame==='tupan'&&state?.me?.avatar)q.set('avatar',state.me.avatar);
  const qs=q.toString()?('?'+q.toString()):'';
  return (currentGame==='tupan'&&salaCode)?`${base}/sala/${encodeURIComponent(salaCode)}${qs}`:`${base}/${qs}`;
 };
 const openGame=(salaCode)=>{
  if(frame&&!frame.getAttribute('src'))frame.src=buildGameUrl(salaCode);
  if(splash)splash.hidden=true;
  if(frame)frame.hidden=false;
 };
 shell.querySelectorAll('[data-opy-game-select]').forEach(btn=>{
  btn.addEventListener('click',()=>selectGame(btn.getAttribute('data-opy-game-select')));
 });
 const qsParams=new URLSearchParams(location.search);
 const salaParam=qsParams.get('sala');
 const jogoParam=qsParams.get('jogo');
 if(salaParam){selectGame('tupan');openGame(salaParam.trim().toUpperCase());}
 else if(jogoParam==='turiawara'){selectGame('turiawara');openGame('');}
 else{selectGame('tupan');}
 shell.querySelector('[data-opy-game-start]')?.addEventListener('click',()=>openGame(''));
 window.addEventListener('message',ev=>{
  if(ev?.data?.type==='turiawara_back'){
   if(frame){frame.removeAttribute('src');frame.hidden=true;}
   if(splash)splash.hidden=false;
  }
 });
 const openDmPicker=(shareText)=>{
  document.querySelector('.opy-tupan-dm-modal')?.remove();
  const members=(state?.members||[]).filter(m=>m&&m.id&&m.id!==state?.me?.id);
  const modal=make('div','opy-tupan-dm-modal');
  modal.style.cssText='position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:12px;';
  const box=make('div','preview-card');
  box.style.cssText='width:100%;max-width:400px;max-height:80vh;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:16px;';
  const head=make('div');
  head.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;';
  head.innerHTML='<strong>Enviar convite por mensagem</strong>';
  const closeBtn=button('Fechar','preview-secondary',()=>modal.remove());
  head.append(closeBtn);
  const search=make('input');
  search.type='search';
  search.placeholder='Buscar pessoa no Etnias...';
  search.style.cssText='width:100%;padding:8px 12px;border-radius:10px;border:1px solid var(--color-border-subtle);background:var(--color-bg-input);color:inherit;';
  const list=make('div');
  list.style.cssText='display:flex;flex-direction:column;gap:6px;overflow-y:auto;max-height:280px;';
  const renderList=(q='')=>{
   list.innerHTML='';
   const term=q.trim().toLowerCase();
   const filtered=members.filter(m=>!term||(m.name||'').toLowerCase().includes(term)||(m.handle||'').toLowerCase().includes(term)).slice(0,25);
   if(!filtered.length){list.innerHTML='<p class="pf-empty" style="margin:8px 0">Nenhuma pessoa encontrada.</p>';return;}
   filtered.forEach(m=>{
    const row=make('div');
    row.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,.04);';
    const info=make('span');
    info.textContent=m.name||m.handle||'Membro';
    info.style.cssText='font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    const sendBtn=button('Enviar','opy-primary',async()=>{
     sendBtn.disabled=true;sendBtn.textContent='Enviando...';
     try{
      await api({action:'dm',toId:m.id,text:shareText});
      toast('Convite enviado por mensagem!');
      modal.remove();
     }catch(err){showError(err);sendBtn.disabled=false;sendBtn.textContent='Enviar';}
    });
    sendBtn.style.cssText='padding:4px 12px;font-size:12px;min-height:30px;';
    row.append(info,sendBtn);
    list.append(row);
   });
  };
  search.addEventListener('input',()=>renderList(search.value));
  renderList('');
  modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
  box.append(head,search,list);
  modal.append(box);
  document.body.append(modal);
 };
 window.addEventListener('message',async ev=>{
  if(ev.origin!=='https://tupan.179-66-136-125.sslip.io')return;
  const msg=ev.data||{};
  if(msg.type==='etnias:tupan-share'&&msg.code){
   const link=`${location.origin}/jogos/?sala=${encodeURIComponent(msg.code)}`;
   const sideTxt=msg.side==='onca'?'com o Papagaio-Canindé 🦜':'com os Macacos 🐒';
   const who=msg.hostName?`${msg.hostName} está te esperando`:'Estou esperando';
   const inviteText=`🦜 Convite para jogar Tupan, Papagaio, Canindé x1!\n${who} na sala #${msg.code} (${sideTxt}).\nAceite o desafio e entre direto na partida: ${link}`;
   if(msg.mode==='copy'){
    try{
     await navigator.clipboard.writeText(inviteText);
     toast('Mensagem de convite e link copiados!');
    }catch(_){
     window.prompt('Copie a mensagem de convite para jogar:',inviteText);
    }
    return;
   }
   if(msg.mode==='dm'){openDmPicker(inviteText);return;}
   try{
    await change({action:'publish',text:inviteText,audience:'public',communityId:''});
    toast('Desafio publicado no seu perfil e no feed! A sala continua aberta.');
   }catch(err){showError(err?.message||err);}
  }else if(msg.type==='etnias:tupan-watch'&&msg.code){
   if(msg.status==='finished')localStorage.removeItem('etnias:tupan-watch');
   else if(msg.mySide&&msg.mySide!=='spectator'){
    localStorage.setItem('etnias:tupan-watch',JSON.stringify({code:msg.code,mySide:msg.mySide,opponentName:msg.opponentName||'Oponente',moveKey:msg.moveKey||''}));
   }
  }else if(msg.type==='etnias:tupan-turn'&&msg.code){
   toast(msg.message||`🎯 ${msg.opponentName||'Seu oponente'} jogou na sala #${msg.code} — é a sua vez!`);
  }else if(msg.type==='etnias:tupan-started'&&msg.code){
   const key=`tupan:started:${msg.code}`;
   if(sessionStorage.getItem(key))return;
   sessionStorage.setItem(key,'1');
   const hostSide=msg.hostSide==='cachorros'?'cachorros':'onca';
   const guestSide=hostSide==='onca'?'cachorros':'onca';
   const startText=`🦜 Partida ao vivo de Tupan, Papagaio, Canindé!\n${msg.hostName||'Jogador 1'} vs ${msg.guestName||'Jogador 2'} estão jogando agora na sala #${msg.code}!`;
   try{
    await change({
     action:'tupan_announce',
     dedupKey:`start-${msg.code}`,
     text:startText,
     notifText:`🦜 ${msg.hostName||'Jogador 1'} e ${msg.guestName||'Jogador 2'} estão jogando Tupan, Papagaio, Canindé agora!`,
     scoreboard:{
      code:msg.code,
      status:'playing',
      reason:'Em andamento',
      left:{name:msg.hostName||'Jogador 1',side:hostSide,userId:msg.hostUserId||'',avatar:msg.hostAvatar||'',isWinner:false},
      right:{name:msg.guestName||'Jogador 2',side:guestSide,userId:msg.guestUserId||'',avatar:msg.guestAvatar||'',isWinner:false}
     }
    });
   }catch(_){}
  }else if(msg.type==='etnias:tupan-result'&&msg.code&&msg.winnerName){
   const key=`tupan:announced:${msg.code}`;
   if(sessionStorage.getItem(key))return;
   sessionStorage.setItem(key,'1');
   const reason=msg.forfeitBy?'por desistência':(msg.winnerSide==='onca'?`capturando ${msg.captured||5} macacos`:'encurralando o Papagaio-Canindé');
   const hostSide=msg.hostSide==='cachorros'?'cachorros':'onca';
   const guestSide=hostSide==='onca'?'cachorros':'onca';
   const resultText=`🏆 Competição de Tupan, Papagaio, Canindé (Sala #${msg.code}):\n${msg.winnerName} venceu ${msg.loserName} (${reason})!`;
   try{
    await change({
     action:'tupan_announce',
     dedupKey:`end-${msg.code}`,
     text:resultText,
     notifText:`🏆 ${msg.winnerName} venceu ${msg.loserName} no Tupan, Papagaio, Canindé!`,
     scoreboard:{
      code:msg.code,
      status:'finished',
      reason:msg.forfeitBy?'Desistência':(msg.winnerSide==='onca'?`${msg.captured||5} capturas`:'Encurralado'),
      left:{name:msg.hostName||msg.winnerName,side:hostSide,userId:msg.hostUserId||'',avatar:msg.hostAvatar||'',isWinner:msg.winnerSide===hostSide},
      right:{name:msg.guestName||msg.loserName,side:guestSide,userId:msg.guestUserId||'',avatar:msg.guestAvatar||'',isWinner:msg.winnerSide===guestSide}
     }
    });
    toast('Placar da partida publicado no feed!');
   }catch(_){}
  }
 });
})();
(()=>{
 const WATCH_KEY='etnias:tupan-watch';
 const showTurnBanner=(code,text)=>{
  document.querySelector('.opy-tupan-turn-toast')?.remove();
  const bar=make('div','opy-tupan-turn-toast');
  bar.style.cssText='position:fixed;right:14px;bottom:76px;z-index:9998;max-width:340px;padding:12px 14px;border-radius:14px;background:var(--color-bg-card,#1b241d);border:1px solid rgba(250,204,21,.55);box-shadow:0 12px 30px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:8px;';
  const p=make('div');
  p.textContent=text;
  p.style.cssText='font-size:13px;font-weight:600;line-height:1.35;';
  const row=make('div');
  row.style.cssText='display:flex;align-items:center;gap:8px;';
  const go=make('a','Jogar agora →');
  go.href='/jogos/?sala='+encodeURIComponent(code);
  go.className='opy-primary';
  go.style.cssText='padding:5px 12px;font-size:12px;min-height:30px;text-decoration:none;border-radius:999px;';
  const close=button('Fechar','preview-secondary',()=>bar.remove());
  close.style.cssText='padding:5px 10px;font-size:12px;min-height:30px;';
  row.append(go,close);
  bar.append(p,row);
  document.body.append(bar);
 };
 const checkTurn=async()=>{
  if(location.pathname.startsWith('/jogos'))return;
  let watch=null;
  try{watch=JSON.parse(localStorage.getItem(WATCH_KEY)||'null');}catch{}
  if(!watch||!watch.code||!watch.mySide)return;
  try{
   const res=await fetch('https://tupan.179-66-136-125.sslip.io/api/rooms/'+encodeURIComponent(watch.code),{cache:'no-store'});
   if(!res.ok){if(res.status===404)localStorage.removeItem(WATCH_KEY);return;}
   const room=await res.json();
   if(!room||room.status==='finished'||room.winner){localStorage.removeItem(WATCH_KEY);return;}
   const moveKey=room.state?.lastMove?`${room.state.lastMove.from}-${room.state.lastMove.to}-${room.state.captured}-${room.state.turn}`:`start-${room.state?.turn}`;
   if(room.status==='playing'&&room.state?.turn===watch.mySide&&moveKey!==watch.moveKey){
    watch.moveKey=moveKey;
    localStorage.setItem(WATCH_KEY,JSON.stringify(watch));
    const opp=watch.opponentName||(watch.mySide==='onca'?(room.guest_name||room.host_name||'Macacos'):(room.host_name||room.guest_name||'Papagaio-Canindé'));
    const txt=`🎯 ${opp} fez um movimento na sala #${watch.code} — é a sua vez!`;
    toast(txt);
    showTurnBanner(watch.code,txt);
   }
  }catch(_){}
 };
 setTimeout(checkTurn,2500);
 setInterval(checkTurn,12000);
})();
})();
