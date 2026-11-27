/* Etnias — ajustes de navegação e usabilidade (fase 3). Carregado depois de preview.js.
   Os interruptores abaixo ocultam sem apagar código: troque para true para voltar o item. */
(function(){
'use strict';
const FLAGS={
 aldeia:false,          // "Onde publicar" (aldeia/comunidade) no compositor do feed
 barraSaberes:false,    // Saberes na barra inferior (continua no menu lateral)
 barraComunidades:false // Comunidades na barra inferior (continua no menu lateral)
};
const root=document.documentElement;
root.dataset.flagAldeia=FLAGS.aldeia?'on':'off';
root.dataset.flagBarSaberes=FLAGS.barraSaberes?'on':'off';
root.dataset.flagBarComunidades=FLAGS.barraComunidades?'on':'off';
window.OpyFlags=FLAGS;
const $=(s,r=document)=>r.querySelector(s),all=(s,r=document)=>[...r.querySelectorAll(s)];
const ns='http://www.w3.org/2000/svg';
function icon(d,fill){const s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('class','opy-mini-icon');const p=document.createElementNS(ns,'path');p.setAttribute('d',d);p.setAttribute('fill',fill?'currentColor':'none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.8');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');s.append(p);return s;}

// 11/12 — compositor no modal: quem vê em 3 opções curtas e sincroniza classe de conteúdo.
function tuneComposer(){
 const form=$('#opy-compose');if(!form||form.dataset.tuned)return;form.dataset.tuned='1';
 const aud=$('#preview-audience');
 if(aud){
  const short={public:'Público',friends:'Amigos',private:'Só eu'};
  for(const o of aud.options){o.dataset.full=o.textContent;o.textContent=short[o.value]||o.textContent;}
  aud.setAttribute('aria-label','Quem vê esta publicação');aud.title='Quem vê esta publicação';
 }
 const text=$('#preview-text');
 if(text){
  const sync=()=>{const has=text.value.trim().length>0||all('.compose-slot:not([hidden]) *',form).length>0;form.classList.toggle('has-content',has);};
  text.addEventListener('input',sync);form.addEventListener('change',sync);new MutationObserver(sync).observe(form,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});sync();
 }
}

// 13 — filtros de mídia com ícone e nome.
const CHIP_ICONS={
 following:'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M17 11.5a2.8 2.8 0 1 0 0-5.6M21.5 20a5.2 5.2 0 0 0-4-5',
 news:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
 text:'M4 7h8M8 7v11M14.5 11.5l5 6.5M19.5 11.5l-5 6.5',
 videos:'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM10 8.8l5.5 3.2-5.5 3.2z',
 files:'M3 6a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 14h6',
 archive_audio:'M3 6a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 14h6',
 location:'M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
 audio:'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8'
};
function tuneChips(){
 all('[data-feed-view]').forEach(b=>{
  if(b.dataset.iconed)return;b.dataset.iconed='1';
  const label=b.textContent.trim();b.textContent='';
  const d=CHIP_ICONS[b.dataset.feedView];if(d)b.append(icon(d));
  const t=document.createElement('span');t.textContent=label;b.append(t);
 });
}

// 8 — botão de criar flutuante: no computador sempre, no celular quando a barra inferior se esconde ao rolar.
function addFab(){
 if($('.opy-fab')||document.body.dataset.previewRoute==='entrar')return;
 const a=document.createElement('a');a.className='opy-fab';a.href='/#opy-compose';a.setAttribute('data-opy-compose','');
 a.setAttribute('aria-label','Criar publicação');a.title='Criar publicação';
 a.append(icon('M12 5v14M5 12h14'));const s=document.createElement('span');s.textContent='Criar';a.append(s);
 a.addEventListener('click',e=>{
  if(document.body.dataset.previewRoute==='home'){
   e.preventDefault();
   if(window.OpyComposer)window.OpyComposer.open('text');
  }
 });
 document.body.append(a);
}

// Figurinhas: seletor com abas por pacote. onPick recebe {id,name,url}. Usado nos comentários e no chat.
const stickerCache={at:0,data:null};
async function stickerCatalog(){
 if(stickerCache.data&&Date.now()-stickerCache.at<60000)return stickerCache.data;
 const r=await fetch('/api/community?view=stickers',{credentials:'same-origin',cache:'no-store'});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Não foi possível carregar as figurinhas.');
 stickerCache.at=Date.now();stickerCache.data=j;return j;
}
window.OpyStickers={
 open(root,onPick){
  root.classList.add('opy-stickers');root.hidden=false;
  const status=document.createElement('p');status.className='opy-stickers-status';status.textContent='Carregando figurinhas…';root.replaceChildren(status);
  stickerCatalog().then(cat=>{
   const packs=cat.packs.filter(p=>p.items.length);
   if(!packs.length){status.textContent='Ainda não há figurinhas. A equipe do Etnias está preparando os pacotes.';return;}
   let current=packs[0].id;
   const tabs=document.createElement('div');tabs.className='opy-stickers-tabs';tabs.setAttribute('role','tablist');
   const grid=document.createElement('div');grid.className='opy-stickers-grid';
   const paint=()=>{
    for(const b of tabs.children)b.setAttribute('aria-selected',String(b.dataset.pack===current));
    const pack=packs.find(p=>p.id===current);
    grid.replaceChildren(...pack.items.map(it=>{const b=document.createElement('button');b.type='button';b.className='opy-sticker-btn';b.setAttribute('aria-label',it.name);
     const im=document.createElement('img');im.src='/api/media?id='+it.mediaId;im.alt='';im.width=72;im.height=72;im.loading='lazy';im.decoding='async';b.append(im);
     b.onclick=()=>onPick({id:it.id,name:it.name,url:im.src});return b;}));
   };
   for(const p of packs){const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.dataset.pack=p.id;b.textContent=p.name;b.title=p.category;b.onclick=()=>{current=p.id;paint();};tabs.append(b);}
   root.replaceChildren(tabs,grid);paint();
  }).catch(e=>{status.textContent=e.message;});
 }
};

// Composer: botão "Usar minha localização" no painel de local (só com o toque da pessoa; guarda apenas cidade/UF).
function addGeoButton(){
 const place=document.getElementById('compose-place');if(!place||document.getElementById('compose-geo'))return;
 const b=document.createElement('button');b.type='button';b.id='compose-geo';b.className='preview-secondary compose-geo';b.textContent='Usar minha localização';
 const note=document.createElement('p');note.className='compose-geo-note';note.setAttribute('role','status');note.textContent='Opcional. Só a cidade e a UF vão para a publicação.';
 b.onclick=()=>{
  if(!navigator.geolocation){note.textContent='Este navegador não oferece localização. Digite o local.';return;}
  b.disabled=true;note.textContent='Pedindo a localização ao navegador…';
  navigator.geolocation.getCurrentPosition(async pos=>{
   try{const r=await fetch('/api/community?view=geo&lat='+pos.coords.latitude.toFixed(2)+'&lon='+pos.coords.longitude.toFixed(2),{credentials:'same-origin'});const j=await r.json();
    if(!r.ok)throw Error(j.error||'Falhou');place.value=[j.city,j.uf].filter(Boolean).join(', ');place.dispatchEvent(new Event('input',{bubbles:true}));note.textContent='Local preenchido: '+place.value+'. Você pode editar.';}
   catch(e){note.textContent=e.message||'Não foi possível descobrir a cidade agora.';}finally{b.disabled=false;}
  },err=>{b.disabled=false;note.textContent=err.code===1?'Permissão negada. Digite o local ou libere nas configurações do navegador.':'Não foi possível obter a localização agora.';},{timeout:12000,maximumAge:600000});
 };
 place.insertAdjacentElement('afterend',note);place.insertAdjacentElement('afterend',b);
}

// "Salvos" estava sem entrada no menu: a página existia (/salvos/) mas ninguém chegava nela.
function addSavedLink(){
 const cfg=document.querySelector('.opy-account-menu a[href="/configuracoes/"]');
 if(!cfg||document.querySelector('.opy-account-menu a[href="/salvos/"]'))return;
 const a=document.createElement('a');a.href='/salvos/';a.setAttribute('role','menuitem');a.textContent='Salvos';
 cfg.insertAdjacentElement('beforebegin',a);
 if(!document.querySelector('.opy-account-menu a[href="/paginas/"]')){const pg=document.createElement('a');pg.href='/paginas/';pg.setAttribute('role','menuitem');pg.textContent='Páginas';a.insertAdjacentElement('beforebegin',pg);}
}

// Gravar segurando o botão (até 4 minutos), dentro do próprio Etnias. O arquivo entra no mesmo fluxo de "anexar vídeo".
const REC_MAX_S=240,REC_MAX_BYTES=38*1024*1024;
function openRecorder(){
 if(document.getElementById('opy-recorder'))return;
 const dlg=document.createElement('dialog');dlg.id='opy-recorder';dlg.className='opy-recorder';dlg.setAttribute('aria-label','Gravar vídeo');
 const video=document.createElement('video');video.muted=true;video.playsInline=true;video.setAttribute('playsinline','');video.autoplay=true;
 const clock=document.createElement('p');clock.className='opy-rec-clock';clock.setAttribute('role','timer');clock.textContent='0:00 / 4:00';
 const hint=document.createElement('p');hint.className='opy-rec-hint';hint.setAttribute('role','status');hint.textContent='Abrindo a câmera…';
 const hold=document.createElement('button');hold.type='button';hold.className='opy-rec-btn';hold.disabled=true;hold.setAttribute('aria-label','Segure para gravar. Solte para parar.');
 const label=document.createElement('span');label.textContent='Segure para gravar';hold.append(label);
 const cancel=document.createElement('button');cancel.type='button';cancel.className='preview-secondary opy-rec-cancel';cancel.textContent='Cancelar';
 dlg.append(video,clock,hint,hold,cancel);document.body.append(dlg);dlg.showModal();
 let stream=null,rec=null,chunks=[],bytes=0,t0=0,timer=0,discard=false;
 const fmt=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
 const stopStream=()=>{clearInterval(timer);if(stream)stream.getTracks().forEach(t=>t.stop());};
 const done=()=>{stopStream();if(dlg.open)dlg.close();dlg.remove();};
 cancel.onclick=()=>{discard=true;if(rec&&rec.state==='recording')rec.stop();else done();};
 dlg.addEventListener('cancel',e=>{e.preventDefault();cancel.click();});
 const begin=()=>{
  if(rec||!stream)return;
  const type=['video/mp4;codecs=avc1','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>window.MediaRecorder.isTypeSupported(t))||'';
  try{rec=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),videoBitsPerSecond:900000,audioBitsPerSecond:64000});}catch{hint.textContent='Este aparelho não consegue gravar aqui. Use "Gravar com a câmera".';return;}
  chunks=[];bytes=0;t0=Date.now();
  rec.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);bytes+=e.data.size;if(bytes>REC_MAX_BYTES&&rec.state==='recording')rec.stop();}};
  rec.onstop=()=>{
   const secs=(Date.now()-t0)/1000;rec=null;
   if(discard){done();return;}
   if(secs<1){chunks=[];hold.classList.remove('is-rec');label.textContent='Segure para gravar';hint.textContent='Segure por mais tempo para gravar.';clock.textContent='0:00 / 4:00';return;}
   const mime=(chunks[0]?.type||type||'video/webm').split(';')[0];const ext=mime==='video/mp4'?'mp4':'webm';
   const file=new File(chunks,'gravacao-'+new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')+'.'+ext,{type:mime});
   done();
   const input=document.getElementById('publisher-video');const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  };
  rec.start(1000);hold.classList.add('is-rec');label.textContent='Gravando… solte para parar';hint.textContent='Solte o botão para terminar.';
  timer=setInterval(()=>{const s=(Date.now()-t0)/1000;clock.textContent=fmt(s)+' / 4:00';if(s>=REC_MAX_S&&rec&&rec.state==='recording'){hint.textContent='Chegou ao limite de 4 minutos.';rec.stop();}},250);
 };
 const end=()=>{if(rec&&rec.state==='recording')rec.stop();};
 hold.addEventListener('pointerdown',e=>{e.preventDefault();hold.setPointerCapture?.(e.pointerId);begin();});
 hold.addEventListener('pointerup',end);hold.addEventListener('pointercancel',end);hold.addEventListener('contextmenu',e=>e.preventDefault());
 // Teclado: Espaço/Enter começa e, ao soltar, termina (mesma lógica do toque).
 hold.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();begin();}});
 hold.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();end();}});
 navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:720},height:{ideal:1280}},audio:true}).then(st=>{stream=st;video.srcObject=st;hold.disabled=false;hold.focus();hint.textContent='Segure o botão para gravar (até 4 minutos).';})
  .catch(err=>{hint.textContent=err&&err.name==='NotAllowedError'?'Permita a câmera e o microfone no navegador para gravar. Ou use "Gravar com a câmera".':'Não foi possível abrir a câmera neste aparelho.';});
}
function addRecorder(){
 const native=document.getElementById('record-video');
 if(!native||document.getElementById('record-hold'))return;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder||!window.isSecureContext)return;
 const b=document.createElement('button');b.type='button';b.id='record-hold';b.className='preview-secondary';b.textContent='Gravar segurando';b.onclick=openRecorder;
 native.insertAdjacentElement('beforebegin',b);native.textContent='Câmera do aparelho';
}


// Acessibilidade: pontos de referência (landmarks) com nomes únicos e o botão flutuante dentro de uma região.
function tuneLandmarks(){
 const label=(el,text)=>{if(el&&!el.getAttribute('aria-label')&&!el.getAttribute('aria-labelledby'))el.setAttribute('aria-label',text);};
 const search=document.getElementById('opy-search');if(search){if(!search.getAttribute('role'))search.setAttribute('role','search');label(search,'Pesquisar no Etnias');}
 const sides=[...document.querySelectorAll('aside.opy-sidebar')];sides.forEach((a,i)=>{if(i>0&&a.getAttribute('aria-label')===sides[0].getAttribute('aria-label'))a.setAttribute('aria-label',(a.getAttribute('aria-label')||'Etnias')+' (menu '+(i+1)+')');});
 label(document.querySelector('aside.leftcol'),'Atalhos');label(document.querySelector('aside.rightcol'),'Sugestões e comunidades');
 label(document.querySelector('header.header-container'),'Cabeçalho do Etnias');
 const fab=document.querySelector('.opy-fab');if(fab&&!fab.parentElement.matches('[data-fab-region]')){const r=document.createElement('div');r.setAttribute('role','region');r.setAttribute('aria-label','Criar publicação');r.dataset.fabRegion='1';fab.replaceWith(r);r.append(fab);}
}
function init(){tuneComposer();tuneLandmarks();tuneChips();addFab();addGeoButton();addSavedLink();addRecorder();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

// U-13: indica quando a fileira de chips ainda tem o que rolar (bordas desvanecidas, ver preview.css).
(()=>{
 const update=row=>{const max=row.scrollWidth-row.clientWidth;row.dataset.atStart=row.scrollLeft>4?'0':'1';row.dataset.atEnd=max<=4||row.scrollLeft>=max-4?'1':'0';};
 const scan=()=>document.querySelectorAll('.feed-chip-row').forEach(update);
 document.addEventListener('scroll',e=>{if(e.target.classList?.contains('feed-chip-row'))update(e.target);},true);
 window.addEventListener('resize',scan,{passive:true});
 const start=()=>{new MutationObserver(()=>requestAnimationFrame(scan)).observe(document.body,{childList:true,subtree:true});scan();};
 document.body?start():document.addEventListener('DOMContentLoaded',start);
})();
