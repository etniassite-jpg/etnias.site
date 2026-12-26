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

// 13 — filtros de mídia com ícone ilustrado e nome.
const CHIP_IMG_ICONS={
 following:'/assets/opy/icons/feed-seguindo.png?v=20261129a',
 news:'/assets/opy/icons/feed-explorar.png?v=20261129a',
 text:'/assets/opy/icons/feed-textos.png?v=20261129a',
 videos:'/assets/opy/icons/feed-momentos.png?v=20261129a',
 files:'/assets/opy/icons/feed-arquivos.png?v=20261129a',
 documents:'/assets/opy/icons/feed-arquivos.png?v=20261129a',
 archive_audio:'/assets/opy/icons/feed-arquivos.png?v=20261129a',
 location:'/assets/opy/icons/feed-local.png?v=20261129a',
 audio:'/assets/opy/icons/feed-audio.png?v=20261129a'
};
function tuneChips(){
 all('[data-feed-view]').forEach(b=>{
  if(b.dataset.iconed)return;b.dataset.iconed='1';
  const label=b.textContent.trim();b.textContent='';
  const src=CHIP_IMG_ICONS[b.dataset.feedView];
  if(src){
   const im=document.createElement('img');
   im.src=src;im.alt='';im.width=24;im.height=24;im.decoding='async';
   im.className='opy-mini-icon opy-chip-img';
   b.append(im);
  }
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
     const im=document.createElement('img');im.src=it.assetUrl||('/api/media?id='+it.mediaId);im.alt='';im.width=72;im.height=72;im.loading='lazy';im.decoding='async';b.append(im);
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
 // Quando o estúdio oficial OpyCreator (modo Momento: 1 toque, segurar, alternar câmera, câmera nativa e upload fragmentado)
 // estiver presente, não injeta o botão legado "Gravar segurando" nem renomeia #record-video.
 if(window.OpyCreator||document.getElementById('opy-creator'))return;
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

// Algoritmo Reverso — Modal de confirmação para Impulsionar publicação (Cocar, Sementes ou Plano).
window.OpyBoostDialog=async function(post,{apiGet,change,toast,showError}){
 const mk=(t,txt,cls)=>{const n=document.createElement(t);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
 let p;try{p=await apiGet({view:'plans'});}catch(e){showError(e.message);return;}
 const dlg=mk('dialog',undefined,'opy-dialog live-dialog boost-dialog');
 dlg.setAttribute('aria-label','Impulsionar publicação');
 dlg.append(
  mk('h2','Impulsionar publicação'),
  mk('p',(post.text||'Publicação com mídia').slice(0,120),'chat-hint')
 );
 const fin=p.finance||{items:[],cocarCota:{}};
 const running=(fin.items||[]).find(b=>b.postId===post.id&&['ativo','aguardando_pagamento'].includes(b.status));
 const closeDlg=()=>dlg.close();
 const footRow=()=>{
  const row=mk('div',undefined,'adm-dialog-actions');
  const hist=mk('a','Ver histórico e resultados','preview-text-link');hist.href='/configuracoes/#impulsos';
  const cl=mk('button','Fechar','preview-secondary');cl.type='button';cl.onclick=closeDlg;
  row.append(hist,cl);return row;
 };
 if(running){
  dlg.append(mk('p','Esta publicação já está impulsionada ('+(running.origem||running.kind)+'). Acompanhe ou encerre no histórico.','set-desc'),footRow());
  dlg.addEventListener('close',()=>dlg.remove());document.body.append(dlg);dlg.showModal();return;
 }
 const go=async (body,okMsg)=>{
  try{await change({...body,postId:post.id});dlg.close();toast(okMsg);}
  catch(e){showError(e.message);}
 };

 // 1. Benefício Cocar (1/semana, 4/mês, R$ 15,00/mês, duração 32 horas, não acumulativo)
 const cota=fin.cocarCota||{};
 const prevBoost=(fin.items||[]).find(b=>b.postId===post.id&&b.status==='encerrado');
 const gam=p.gamificacao||{};
 const horas=Number(gam.duracaoImpulsoHoras||cota.duracaoHoras||32);
 if(prevBoost){
  dlg.append(mk('p',`Esta publicação já foi impulsionada antes e encerrou. Você pode reativar por mais ${horas} horas usando créditos (${gam.nomeMoeda||'Sementes'}).`,'set-desc'));
 }
 const cocarBox=mk('section',undefined,'boost-option');
 cocarBox.append(mk('h3','🪶 Benefício Cocar'));
 if(cota.elegivel){
  cocarBox.append(mk('p',`Disponível nesta semana: ${cota.disponivelSemana}/${cota.limiteSemana} · Neste mês: ${cota.disponivelMes}/${cota.limiteMes} (duração ${horas} horas · créditos não acumulativos).`,'set-desc'));
  const bC=mk('button',prevBoost?`Reativar com Cocar (${horas}h)`:`Confirmar com Cocar (${horas}h)`,'opy-primary');bC.type='button';bC.disabled=!cota.podeImpulsionar;
  bC.onclick=()=>go({action:'boost_create',mode:'cocar',duracaoHoras:horas},`Publicação impulsionada com Cocar por ${horas} horas!`);
  cocarBox.append(bC);
 }else{
  cocarBox.append(mk('p',`Contas com Selo Cocar (R$ 15,00/mês) recebem 1 impulsionamento por semana (até 4 por mês, ${horas} horas cada, não acumulativos).`,'set-desc'));
 }
 dlg.append(cocarBox);

 // 2. Sementes (pontos de participação — custo configurável pelo administrador, reativação por 32h)
 const moeda=gam.nomeMoeda||'Sementes';
 const custo=Number(gam.custoImpulsoSementes??100);
 const saldo=Number(gam.saldo||0);
 const semBox=mk('section',undefined,'boost-option');
 semBox.append(mk('h3',`🌱 Usar ${moeda}`));
 if(gam.ativo!==false&&custo>0){
  const okSaldo=saldo>=custo;
  semBox.append(mk('p',`Seu saldo: ${saldo} ${moeda} · Custo: ${custo} ${moeda} (${horas} horas de distribuição rotativa no feed, podendo ser reativada depois com ${moeda}).`,'set-desc'));
  const bS=mk('button',okSaldo?(prevBoost?`Reativar com ${custo} ${moeda} (${horas}h)`:`Confirmar com ${custo} ${moeda} (${horas}h)`):`Faltam ${custo-saldo} ${moeda}`,'opy-primary');
  bS.type='button';bS.disabled=!okSaldo;
  bS.onclick=()=>go({action:'boost_create',mode:'sementes',duracaoHoras:horas},`Publicação impulsionada com ${custo} ${moeda} por ${horas} horas!`);
  semBox.append(bS);
 }else{
  semBox.append(mk('p',`O impulsionamento por ${moeda} está desativado no momento.`,'set-desc'));
 }
 dlg.append(semBox);

 // 3. Plano ativo (se houver cota no plano)
 const usedPlano=(fin.items||[]).filter(b=>b.kind==='plano'&&b.status==='ativo').length;
 if(p.current?.ativo&&p.current.impulsosPublicacoes){
  const plBox=mk('section',undefined,'boost-option');
  plBox.append(mk('h3','⭐ Plano '+p.current.nome),mk('p',`Em uso: ${usedPlano} de ${p.current.impulsosPublicacoes} impulsionamentos simultâneos.`,'set-desc'));
  const bP=mk('button','Confirmar com o plano','opy-primary');bP.type='button';bP.disabled=usedPlano>=p.current.impulsosPublicacoes;
  bP.onclick=()=>go({action:'boost_create',mode:'plano'},'Publicação impulsionada pelo seu plano!');
  plBox.append(bP);dlg.append(plBox);
 }

 dlg.append(mk('p','Algoritmo Reverso: sua publicação recebe borda de destaque e circula de forma aleatória e rotativa no feed, com equilíbrio entre toda a comunidade.','set-desc'),footRow());
 dlg.addEventListener('close',()=>dlg.remove());
 document.body.append(dlg);dlg.showModal();
};
