/* Etnias — painéis suspensos (pop-ups) de Mensagens, Notificações e EtnIA, sem trocar de página.
   Usa window.OpyShared (preview.js). Ctrl/⌘-clique ou botão do meio ainda abre a página inteira. */
(function(){
'use strict';
// U-10: consulta periódica com freio: pausa em segundo plano e espaça as consultas quando a pessoa está parada (4x depois de 5 min; dobra no modo economia de dados).
const opyEvery=(fn,ms)=>{let act=Date.now(),n=0;['pointerdown','keydown','touchstart'].forEach(ev=>addEventListener(ev,()=>{act=Date.now();},{passive:true}));return setInterval(()=>{if(document.hidden)return;const idle=Date.now()-act,every=(idle<60000?1:idle<300000?2:4)*(document.documentElement.dataset.saver==='on'?2:1);if(++n%every===0||every===1)fn();},ms);};
const S=()=>window.OpyShared;
const $=(s,r=document)=>r.querySelector(s),all=(s,r=document)=>[...r.querySelectorAll(s)];
const mk=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined&&text!==null)e.textContent=text;if(cls)e.className=cls;return e;};
const route=document.body.dataset.previewRoute;
let current=null; // {id,el,trigger,onClose}
const ago=v=>{const d=(Date.now()-new Date(v).getTime())/1000;if(d<45)return 'agora';if(d<3600)return `há ${Math.max(1,Math.round(d/60))} min`;if(d<86400)return `há ${Math.round(d/3600)} h`;if(d<172800)return 'ontem';return new Date(v).toLocaleDateString('pt-BR');};
function closePanel(restore){
 if(!current)return;const {el,trigger,onClose}=current;current=null;
 try{onClose&&onClose();}catch{}
 el.remove();document.removeEventListener('keydown',onKey,true);document.removeEventListener('pointerdown',onOutside,true);
 if(trigger){trigger.setAttribute('aria-expanded','false');if(restore)trigger.focus({preventScroll:true});}
}
function onKey(e){
 if(!current)return;
 if(e.key==='Escape'){e.preventDefault();closePanel(true);return;}
 if(e.key==='Tab'){const f=all('a[href],button:not([disabled]),input,textarea,select,[tabindex="0"]',current.el).filter(x=>x.offsetParent!==null);if(!f.length)return;const first=f[0],last=f[f.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
}
function onOutside(e){if(!current)return;if(current.el.contains(e.target)||current.trigger?.contains(e.target))return;if(e.target.closest('dialog[open]'))return;closePanel(false);}
function openPanel(id,title,trigger,build,opts={}){
 if(current&&current.id===id){closePanel(true);return;}
 closePanel(false);
 const el=mk('div',undefined,'opy-panel opy-panel-'+id);el.id='opy-panel-'+id;el.setAttribute('role','dialog');el.setAttribute('aria-label',title);
 const head=mk('div',undefined,'opy-panel-head');
 const h=mk('h2',title);h.id='opy-panel-title-'+id;
 const tools=mk('div',undefined,'opy-panel-tools');
 if(opts.href){const a=mk('a',opts.hrefLabel||'Abrir completo','opy-panel-open');a.href=opts.href;tools.append(a);}
 const x=mk('button','','opy-panel-close');x.type='button';x.setAttribute('aria-label','Fechar '+title);x.textContent='✕';x.onclick=()=>closePanel(true);tools.append(x);
 head.append(h,tools);
 const body=mk('div',undefined,'opy-panel-body');
 el.append(head,body);document.body.append(el);
 current={id,el,trigger,onClose:null,body,head,title:h,setClose(fn){current.onClose=fn;}};
 if(trigger)trigger.setAttribute('aria-expanded','true');
 document.addEventListener('keydown',onKey,true);document.addEventListener('pointerdown',onOutside,true);
 build(body,current);
 const first=$('input,textarea,button:not(.opy-panel-close),a[href]',body)||x;setTimeout(()=>first.focus({preventScroll:true}),30);
}
const skeleton=n=>{const w=mk('div');for(let i=0;i<n;i++)w.append(mk('div',undefined,'opy-skeleton'));return w;};
const errorBox=(msg,retry)=>{const d=mk('div',undefined,'opy-panel-error');d.setAttribute('role','alert');d.append(mk('p',msg));if(retry){const b=mk('button','Tentar de novo','preview-secondary');b.type='button';b.onclick=retry;d.append(b);}return d;};
async function getJson(url){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),15000);
 try{const r=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:c.signal});const j=await r.json().catch(()=>({}));if(r.status===401){location.href='/entrar/?next='+encodeURIComponent(location.pathname);throw Error('Entre novamente.');}if(!r.ok)throw Error(j.error||'Não foi possível carregar.');return j;}
 catch(e){if(e.name==='AbortError')throw Error('Sem resposta da conexão.');throw e;}finally{clearTimeout(t);}
}
async function postJson(body){
 const r=await fetch('/api/community',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Não foi possível enviar. Tente de novo.');return j;
}
const avatar=(name,url,size)=>S()?S().avatarNode(name,url,size):mk('span');

/* ---------- Mensagens ---------- */
const isGroupConv=c=>!!(c&&(c.group||String(c.key||'').startsWith('group:')||String(c.key||'').startsWith('room:')||String(c.key||'').startsWith('community:')||String(c.key||'').startsWith('page:')||String(c.key||'').startsWith('blog:')||String(c.key||'').startsWith('market:')||c.communityId||c.pageId||c.blogId||c.marketId||(c.kind&&c.kind!=='dm')));
function chatPanel(body,ctx){
 let timer=0,openKey='',lastSig='',tab='main',stopActiveRec=null;
 const list=()=>{
  clearInterval(timer);openKey='';ctx.title.textContent='Mensagens';
  body.replaceChildren(skeleton(3));
  const load=async()=>{
   try{
    const d=await getJson('/api/community?view=chat&key=');
    const allItems=(d.conversations||[]).filter(c=>!c.archived);
    const items=(tab==='groups'?allItems.filter(isGroupConv):allItems.filter(c=>!isGroupConv(c))).slice(0,14);
    const grpUnread=allItems.filter(isGroupConv).reduce((s,c)=>s+(c.unread||0),0);
    const wrap=mk('div',undefined,'opy-inbox-wrap');
    const tabs=mk('div',undefined,'opy-inbox-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Tipo de conversa');
    const bMain=mk('button','Principal','opy-inbox-tab');bMain.type='button';bMain.setAttribute('aria-pressed',String(tab==='main'));
    const bGrp=mk('button',grpUnread?`Grupos (${grpUnread})`:'Grupos','opy-inbox-tab');bGrp.type='button';bGrp.setAttribute('aria-pressed',String(tab==='groups'));
    bMain.onclick=()=>{if(tab!=='main'){tab='main';lastSig='';load();}};
    bGrp.onclick=()=>{if(tab!=='groups'){tab='groups';lastSig='';load();}};
    tabs.append(bMain,bGrp);
    const ul=mk('ul',undefined,'opy-inbox-list');
    if(!items.length){const li=mk('li',undefined,'opy-inbox-empty');li.append(tab==='groups'?'Nenhuma conversa em grupo ou sala ainda. ':'Nenhuma conversa principal ainda. ');const a=mk('a',tab==='groups'?'Abrir grupos no chat':'Encontre alguém para conversar');a.href='/chat/';li.append(a);ul.append(li);}
    for(const c of items){
     const li=mk('li');const b=mk('button',undefined,'opy-inbox-item'+(c.unread?' is-unread':''));b.type='button';
     const meta=mk('span',undefined,'opy-inbox-meta');meta.append(mk('strong',c.name),mk('small',c.last||(c.group?'Grupo privado':'Conversa privada')));
     const side=mk('span',undefined,'opy-inbox-side');if(c.at)side.append(mk('small',ago(c.at)));if(c.unread){const u=mk('span',String(c.unread),'opy-header-badge');u.setAttribute('aria-label',c.unread+' não lidas');side.append(u);}
     b.append(avatar(c.name,c.avatar,44),meta,side);b.onclick=()=>thread(c);li.append(b);ul.append(li);
    }
    if(tab==='main'&&d.requests?.length){const li=mk('li');const a=mk('a',d.requests.length===1?'1 solicitação de conversa':d.requests.length+' solicitações de conversa','opy-inbox-item opy-inbox-requests');a.href='/chat/';li.append(a);ul.append(li);}
    wrap.append(tabs,ul);
    const sig=JSON.stringify([tab,grpUnread,items.map(c=>[c.key,c.last,c.unread])]);
    if(!openKey&&sig!==lastSig){lastSig=sig;body.replaceChildren(wrap);}else if(!openKey&&!body.firstChild)body.replaceChildren(wrap);
   }catch(e){if(!openKey)body.replaceChildren(errorBox(e.message,list));}
  };
  load();timer=opyEvery(()=>{if(!openKey)load();},15000);
 };
 const thread=c=>{
  clearInterval(timer);openKey=c.key;ctx.title.textContent=c.name;
  let peer=c,pendingAtt=null,rec=null,recStream=null,recChunks=[];
  const wrap=mk('div',undefined,'opy-thread');
  const top=mk('div',undefined,'opy-thread-top');
  const back=mk('button','←','opy-thread-back');back.type='button';back.setAttribute('aria-label','Voltar para as conversas');
  const stopRec=()=>{try{if(rec&&rec.state!=='inactive')rec.stop();}catch{}try{recStream?.getTracks().forEach(t=>t.stop());}catch{}rec=null;recStream=null;recChunks=[];};
  stopActiveRec=stopRec;
  back.onclick=()=>{stopRec();lastSig='';list();};
  const who=mk('div',undefined,'opy-thread-who');
  const topName=mk('strong',c.name);
  who.append(avatar(c.name,c.avatar,28),topName);
  const acts=mk('div',undefined,'opy-thread-acts');
  const svgIcon=(d,lbl)=>{const b=mk('button',undefined,'opy-thread-icon');b.type='button';b.setAttribute('aria-label',lbl);b.title=lbl;b.innerHTML=`<svg class="opy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;return b;};
  const startCall=kind=>{
   const grp=!!(peer.group||isGroupConv(peer));
   if(grp){
    if(!window.OpyCalls?.startGroup){status.textContent='As chamadas não carregaram. Recarregue a página.';return;}
    window.OpyCalls.startGroup({groupKey:c.key,name:peer.name||c.name,kind}).catch(e=>{status.textContent=e.message;});
    return;
   }
   if(peer.canCall===false){status.textContent='Você poderá ligar quando a conversa com '+(peer.name||c.name)+' estiver aceita.';return;}
   if(!window.OpyCalls){status.textContent='As chamadas não carregaram. Recarregue a página.';return;}
   window.OpyCalls.start({key:c.key,name:peer.name||c.name,kind}).catch(e=>{status.textContent=e.message;});
  };
  const bVid=svgIcon('<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>','Chamada de vídeo');
  bVid.onclick=()=>startCall('video');
  const bAud=svgIcon('<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>','Chamada de áudio');
  bAud.onclick=()=>startCall('audio');
  const bMore=mk('a','⋯','opy-thread-icon');bMore.href='/chat/?p='+encodeURIComponent(c.key);bMore.setAttribute('aria-label','Mais opções da conversa');bMore.title='Mais opções da conversa';
  acts.append(bVid,bAud,bMore);
  top.append(back,who,acts);
  const log=mk('div',undefined,'opy-thread-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');log.setAttribute('aria-label','Mensagens com '+c.name);
  const attBar=mk('div',undefined,'opy-thread-att');attBar.hidden=true;
  const attachMenu=mk('div',undefined,'opy-thread-attach');attachMenu.hidden=true;
  const stickerBox=mk('div',undefined,'opy-thread-sticker-box');stickerBox.hidden=true;
  const fileInp=mk('input');fileInp.type='file';fileInp.hidden=true;
  const paintAtt=()=>{
   attBar.replaceChildren();
   attBar.hidden=!pendingAtt;
   if(!pendingAtt)return;
   attBar.append(mk('span',pendingAtt.name),(()=>{const x=mk('button','✕');x.type='button';x.setAttribute('aria-label','Remover anexo');x.onclick=()=>{pendingAtt=null;fileInp.value='';paintAtt();};return x;})());
  };
  const pickOpts=[
   ['Arquivo (PDF, TXT)','application/pdf,text/plain',false],
   ['Câmera','image/jpeg,image/png,image/webp',true],
   ['Foto ou vídeo','image/jpeg,image/png,image/webp,video/mp4,video/webm',false],
   ['Áudio','audio/mpeg,audio/ogg,audio/webm,audio/mp4',false]
  ];
  for(const [lbl,acc,cap] of pickOpts){
   const pb=mk('button',lbl,'opy-chip');pb.type='button';
   pb.onclick=()=>{attachMenu.hidden=true;stickerBox.hidden=true;fileInp.accept=acc;if(cap)fileInp.setAttribute('capture','environment');else fileInp.removeAttribute('capture');fileInp.click();};
   attachMenu.append(pb);
  }
  const stBtn=mk('button','Figurinhas','opy-chip');stBtn.type='button';
  stBtn.onclick=()=>{
   attachMenu.hidden=true;
   if(!window.OpyStickers){status.textContent='As figurinhas não carregaram.';return;}
   stickerBox.hidden=!stickerBox.hidden;
   if(!stickerBox.hidden)window.OpyStickers.open(stickerBox,async st=>{
    stickerBox.hidden=true;
    try{const d=await postJson({action:'dm',toKey:c.key,text:'',stickerId:st.id,clientId:crypto.randomUUID(),chatView:true,viewKey:c.key});msgs=(d.messages||[]).slice(-40);paint();}
    catch(e){status.textContent=e.message;}
   });
  };
  attachMenu.append(stBtn);
  fileInp.onchange=async()=>{
   const f=fileInp.files?.[0];fileInp.value='';if(!f)return;
   try{
    const shrink=S()?.shrinkPhoto||(x=>x);
    const sf=await shrink(f);
    if(sf.size>2*1024*1024)throw Error('Escolha um anexo de até 2 MB.');
    const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('Erro ao ler anexo.'));r.readAsDataURL(sf);});
    pendingAtt={name:sf.name,data:String(data).replace(/^data:[^;]+(?:;codecs=[^;]+)?;base64,/,'data:'+sf.type.split(';')[0]+';base64,')};
    paintAtt();
   }catch(e){status.textContent=e.message;}
  };
  const form=mk('form',undefined,'opy-thread-form');
  const plus=mk('button','+','opy-thread-icon opy-thread-plus');plus.type='button';plus.setAttribute('aria-label','Anexos e figurinhas');plus.title='Anexos e figurinhas';
  plus.onclick=()=>{stickerBox.hidden=true;attachMenu.hidden=!attachMenu.hidden;};
  const input=mk('textarea');input.rows=1;input.maxLength=2000;input.placeholder='Mensagem';input.setAttribute('aria-label','Mensagem para '+c.name);input.enterKeyHint='send';
  const mic=svgIcon('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/>','Gravar áudio');
  mic.classList.add('opy-thread-mic');
  mic.onclick=async()=>{
   if(rec&&rec.state==='recording'){rec.stop();mic.classList.remove('is-recording');return;}
   if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){status.textContent='Gravação de áudio não disponível neste navegador.';return;}
   try{
    recStream=await navigator.mediaDevices.getUserMedia({audio:true});
    const mime=(S()?.recorderMime&&S().recorderMime('audio'))||'audio/webm';
    rec=new MediaRecorder(recStream,mime?{mimeType:mime}:undefined);recChunks=[];
    rec.ondataavailable=e=>{if(e.data?.size)recChunks.push(e.data);};
    rec.onstop=async()=>{
     const blob=new Blob(recChunks,{type:rec?.mimeType||'audio/webm'});
     const tracks=recStream;rec=null;recStream=null;recChunks=[];tracks?.getTracks().forEach(t=>t.stop());
     mic.classList.remove('is-recording');
     if(blob.size<300)return;
     if(blob.size>2*1024*1024){status.textContent='Áudio muito longo (máx. 2 MB).';return;}
     const data=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(blob);});
     const ext=blob.type.includes('mp4')?'m4a':blob.type.includes('ogg')?'ogg':'webm';
     try{const d=await postJson({action:'dm',toKey:c.key,text:'',media:{name:'audio.'+ext,data},clientId:crypto.randomUUID(),chatView:true,viewKey:c.key});msgs=(d.messages||[]).slice(-40);paint();}
     catch(e){status.textContent=e.message;}
    };
    rec.start();mic.classList.add('is-recording');status.textContent='Gravando áudio… toque no microfone para enviar.';
   }catch{status.textContent='Permita o uso do microfone para gravar áudio.';}
  };
  const send=mk('button',undefined,'opy-thread-send');send.type='submit';send.setAttribute('aria-label','Enviar');send.title='Enviar';send.innerHTML='<img class="opy-send-arrow" src="/assets/opy/icons/send-arrow.png" alt="" width="38" height="38" decoding="async">';
  const status=mk('p',undefined,'opy-thread-status');status.setAttribute('role','status');
  form.append(plus,input,mic,send);wrap.append(top,log,attBar,attachMenu,stickerBox,fileInp,status,form);body.replaceChildren(wrap);
  let msgs=[],stick=true;
  const paint=()=>{
   const sig=JSON.stringify([peer?.avatar,S()?.state?.me?.avatar,msgs.map(m=>[m.id,m.text,m.pending,m.failed])]);if(log.dataset.sig===sig)return;log.dataset.sig=sig;
   const me=S()?.state?.me||{};
   const nodes=msgs.map(m=>{
    const row=mk('div',undefined,'opy-msg'+(m.own?' is-own':'')+(m.pending?' is-pending':'')+(m.failed?' is-failed':''));
    const senderName=m.own?(me.name||'Você'):(m.fromName||peer?.name||c.name||'Pessoa');
    const senderAv=m.own?(me.avatar||''):(m.fromAvatar||peer?.avatar||'');
    const av=avatar(senderName,senderAv,26);av.classList.add('opy-msg-av');
    const box=mk('div',undefined,'opy-msg-body'+(m.sticker&&!m.text&&!m.deleted?' is-sticker':''));
    if(m.deleted||m.text){const bubble=mk('p',m.deleted?'Mensagem apagada.':m.text);if(m.media&&!m.deleted){const a=mk('a',m.media.kind==='image'?'📷 Foto':m.media.kind==='video'?'🎞️ Vídeo':'📎 '+(m.media.name||'Arquivo'));a.href='/chat/?p='+encodeURIComponent(c.key);a.className='opy-msg-media';bubble.append(' ',a);}box.append(bubble);}
    else if(m.media&&!m.deleted){const p=mk('p');const a=mk('a',m.media.kind==='image'?'📷 Foto':m.media.kind==='video'?'🎞️ Vídeo':'📎 '+(m.media.name||'Arquivo'));a.href='/chat/?p='+encodeURIComponent(c.key);a.className='opy-msg-media';p.append(a);box.append(p);}
    if(m.sticker&&!m.deleted){const im=mk('img',undefined,'opy-msg-sticker');im.src=m.sticker.url;im.alt=m.sticker.name||'Figurinha';im.width=88;im.height=88;im.loading='lazy';box.append(im);}
    const meta=mk('small',m.failed?'Não enviada · toque em Enviar para tentar de novo':m.pending?'Enviando…':ago(m.createdAt||m.at||Date.now()));
    box.append(meta);
    row.append(av,box);
    return row;
   });
   if(!nodes.length)nodes.push(mk('p','Diga olá para começar a conversa.','opy-inbox-empty'));
   log.replaceChildren(...nodes);if(stick)log.scrollTop=log.scrollHeight;
  };
  log.addEventListener('scroll',()=>{stick=log.scrollHeight-log.scrollTop-log.clientHeight<48;});
  const load=async()=>{
   try{const d=await getJson('/api/community?view=chat&key='+encodeURIComponent(c.key));
    if(openKey!==c.key)return;
    if(d.selected)peer={...peer,...d.selected};
    const server=(d.messages||[]).slice(-40);const pend=msgs.filter(m=>(m.pending||m.failed)&&!server.some(x=>x.own&&x.text===m.text&&(x.createdAt||0)>=m.at-60000));
    msgs=[...server,...pend];status.textContent='';paint();
    const last=server[server.length-1];if(last&&!last.own&&d.selected&&c.unread!==0){c.unread=0;postJson({action:'chat_read',key:c.key,messageId:last.id,chatView:true,viewKey:c.key}).catch(()=>{});}
   }catch(e){status.textContent=e.message;}
  };
  load();timer=opyEvery(load,5000);
  form.addEventListener('submit',async e=>{
   e.preventDefault();const text=input.value.trim();if((!text&&!pendingAtt)||send.disabled)return;
   const clientId=crypto.randomUUID();const att=pendingAtt;
   const temp={id:'tmp-'+clientId,own:true,text:text||(att?att.name:''),pending:true,at:Date.now()};
   msgs=msgs.filter(m=>!m.failed);msgs.push(temp);stick=true;paint();input.value='';input.style.height='';pendingAtt=null;fileInp.value='';paintAtt();send.disabled=true;
   try{const d=await postJson({action:'dm',toKey:c.key,text,clientId,...(att?{media:att}:{}),chatView:true,viewKey:c.key});
    msgs=(d.messages||[]).slice(-40);paint();
   }catch(err){temp.pending=false;temp.failed=true;input.value=text;if(att){pendingAtt=att;paintAtt();}status.textContent=err.message;paint();}
   finally{send.disabled=false;input.focus({preventScroll:true});}
  });
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
  input.addEventListener('input',()=>{input.style.height='auto';input.style.height=Math.min(110,input.scrollHeight)+'px';});
 };
 ctx.setClose(()=>{stopActiveRec?.();clearInterval(timer);});
 list();
}

/* ---------- Notificações ---------- */
function notifPanel(body,ctx){
 const load=async()=>{
  body.replaceChildren(skeleton(3));
  try{
   const d=await getJson('/api/community?view=notifications');
   const items=d.items||[];
   const paint=()=>{
    const nodes=items.slice(0,30).map(i=>{
     const followBack=i.kind==='follow'&&i.canFollow&&!i.following;
     const row=mk(i.href&&!i.actionable&&!followBack?'a':'div',undefined,'opy-notif'+(i.unread?' is-unread':''));if(row.tagName==='A')row.href=i.href;
     row.append(avatar((i.text||'?').split(' ')[0],i.avatar,40));
     const txt=mk('div',undefined,'opy-notif-body');txt.append(mk('p',i.text));if(!i.actionable&&i.createdAt)txt.append(mk('small',ago(i.createdAt)));
     const act=(label,primary,fn)=>{const b=mk('button',label,primary?'opy-primary':'preview-secondary');b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();items.splice(items.indexOf(i),1);paint();}catch(e){S().showError(e.message);b.disabled=false;}};return b;};
     const acts=mk('div',undefined,'opy-notif-actions');
     if(i.kind==='friend'){acts.append(act('Aceitar',true,async()=>{await S().change({action:'friend',authorKey:i.key});S().toast('Pedido aceito: agora vocês são amigos.');}),act('Recusar',false,()=>S().change({action:'friend_decline',authorKey:i.key})));}
     else if(i.kind==='invite'){acts.append(act('Aceitar',true,()=>S().change({action:'community_accept_invite',communityId:i.communityId})),act('Recusar',false,()=>S().change({action:'community_decline_invite',communityId:i.communityId})));}
     else if(followBack){acts.append(act('Seguir de volta',true,async()=>{await S().change({action:'follow',authorKey:i.key,following:true});}));}
     if(acts.children.length)txt.append(acts);row.append(txt);
     let dismissed=false,swiped=false,sx=0,sy=0,dx=0,lock='';
     const drop=(dir)=>{if(dismissed)return;dismissed=true;row.classList.remove('is-swiping');row.classList.add('is-dismissing');row.style.transform=dir?`translateX(${dir>0?110:-110}%)`:'translateX(28px)';row.style.opacity='0';S().change({action:'notifications_dismiss',notificationId:i.id}).catch(()=>{});setTimeout(()=>{const idx=items.indexOf(i);if(idx>=0)items.splice(idx,1);paint();},170);};
     const xBtn=mk('button','×','notif-dismiss-btn');xBtn.type='button';xBtn.title='Remover notificação';xBtn.setAttribute('aria-label','Remover notificação');xBtn.onclick=e=>{e.preventDefault();e.stopPropagation();drop(0);};row.append(xBtn);
     row.addEventListener('touchstart',e=>{if(dismissed||e.touches.length!==1||e.target.closest('button'))return;sx=e.touches[0].clientX;sy=e.touches[0].clientY;dx=0;lock='';swiped=false;},{passive:true});
     row.addEventListener('touchmove',e=>{if(dismissed||e.touches.length!==1||lock==='y')return;const cx=e.touches[0].clientX-sx,cy=e.touches[0].clientY-sy;if(!lock){if(Math.abs(cx)<8&&Math.abs(cy)<8)return;lock=Math.abs(cx)>Math.abs(cy)*1.2?'x':'y';if(lock==='y')return;row.classList.add('is-swiping');}e.preventDefault();dx=cx;swiped=true;row.style.transform=`translateX(${dx}px)`;row.style.opacity=String(Math.max(0.2,1-Math.abs(dx)/180));},{passive:false});
     const end=()=>{if(lock!=='x'||dismissed){lock='';return;}lock='';row.classList.remove('is-swiping');if(Math.abs(dx)>=72)drop(dx>0?1:-1);else{row.style.transform='';row.style.opacity='';setTimeout(()=>{swiped=false;},60);}};
     row.addEventListener('touchend',end,{passive:true});row.addEventListener('touchcancel',end,{passive:true});
     row.addEventListener('click',e=>{if(swiped){e.preventDefault();e.stopPropagation();swiped=false;}},true);
     return row;});
    if(!nodes.length){const e=mk('div',undefined,'opy-inbox-empty');e.append(mk('strong','Tudo em silêncio por aqui'),mk('p','Quando alguém pedir sua amizade, convidar você para uma comunidade ou interagir com o que você publicou, o Maracá avisa aqui.'));nodes.push(e);}
    body.replaceChildren(...nodes);
   };
   paint();
   if(items.some(i=>i.unread&&!i.actionable))S().change({action:'notifications_seen'}).catch(()=>{});
  }catch(e){body.replaceChildren(errorBox(e.message,load));}
 };
 load();
}

/* ---------- Iara ---------- */
function etniaPanel(body,ctx){
 const log=mk('div',undefined,'opy-etnia-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');log.setAttribute('aria-label','Conversa com a Iara');
 const sugg=mk('div',undefined,'opy-etnia-sugg');
 const form=mk('form',undefined,'opy-thread-form');const input=mk('textarea');input.rows=1;input.maxLength=500;input.placeholder='Pergunte sobre o Etnias…';input.setAttribute('aria-label','Pergunta para a Iara');
 const send=mk('button','Perguntar','opy-primary');send.type='submit';const status=mk('p',undefined,'opy-thread-status');status.setAttribute('role','status');
 form.append(input,send);body.append(log,sugg,status,form);
 const bubble=(role,text,src)=>{const b=mk('div',undefined,'etnia-msg'+(role==='user'?' etnia-msg-user':''));b.append(mk('strong',role==='user'?'Você':'Iara'),mk('p',text));if(src)b.append(make('small',src));return b;};
 const paint=()=>{const items=Array.isArray(S().state?.etnia)?S().state.etnia:[];const nodes=items.slice(-12).map(i=>bubble(i.role,i.text,i.sourceTitle?'Fonte: '+i.sourceTitle:''));if(!nodes.length)nodes.push(bubble('etnia','Olá! Pergunte como publicar, o que é o Etnias ou como usar cada área.',''));log.replaceChildren(...nodes);log.scrollTop=log.scrollHeight;};
 for(const q of ['Como publico uma foto?','O que é o Etnias?','Onde ficam as notificações?']){const b=mk('button',q,'opy-chip');b.type='button';b.onclick=()=>{input.value=q;form.requestSubmit();};sugg.append(b);}
 paint();
 form.addEventListener('submit',async e=>{
  e.preventDefault();const text=input.value.trim();if(!text){status.textContent='Escreva a pergunta antes de enviar.';return;}
  send.disabled=true;status.textContent='';input.value='';
  const mine=bubble('user',text,''),wait=bubble('etnia','Consultando o material do Etnias…','');wait.classList.add('is-pending');log.append(mine,wait);log.scrollTop=log.scrollHeight;
  try{await S().change({action:'etnia',text});paint();}catch(err){status.textContent=err.message;input.value=text;mine.remove();wait.remove();}
  finally{send.disabled=false;input.focus({preventScroll:true});}
 });
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
}

/* ---------- ligação com os botões ---------- */
const PANELS={
 // O ícone do Chat no topo abre diretamente a tela principal reorganizada (/chat/), sem subtela/pop-up reduzido.
 // NOTIF-001: notificações só na janela flutuante (sem "Abrir completo"); a página /notificacoes/ fica para links de push.
 notif:{title:'Notificações',href:null,build:notifPanel,page:'notifications',sel:'.notification-container a'},
 etnia:{title:'Iara',href:'/etnia/',hrefLabel:'Tela cheia',build:etniaPanel,page:'etnia',sel:'.opy-bottom [data-opy-destination=etnia]'}
};
function bind(){
 for(const [id,p] of Object.entries(PANELS)){
  for(const t of all(p.sel)){
   if(t.dataset.panel)continue;t.dataset.panel=id;
   t.setAttribute('aria-haspopup','dialog');t.setAttribute('aria-expanded','false');
   t.addEventListener('click',e=>{
    if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    if(route===p.page)return; // já está na página inteira
    e.preventDefault();e.stopImmediatePropagation();
    openPanel(id,p.title,t,p.build,{href:p.href,hrefLabel:p.hrefLabel});
   },true);
  }
 }
}
window.OpyPanels={open:(id)=>{if(id==='chat'){location.href='/chat/';return;}const p=PANELS[id];const t=p&&$(p.sel);if(p)openPanel(id,p.title,t,p.build,{href:p.href,hrefLabel:p.hrefLabel});},close:()=>closePanel(true)};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
// Troca de rota por navegação interna: fecha o painel.
window.addEventListener('pagehide',()=>closePanel(false));
})();
