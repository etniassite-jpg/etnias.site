(()=>{
 const S=window.OpyShared||{};
 const {make,button,api,change,toast,showError}=S;
 const renderFeedCard=(post,card,mk)=>{
  const m=mk||make;
  if(!m||!post)return;
  if(post.tupanScoreboard){
   const sb=post.tupanScoreboard;
   const sideCard=(p)=>{
    const box=m('div',undefined,'opy-tupan-sb-player'+(p.isWinner?' is-winner':''));
    const av=p.avatar?m('img',undefined,'opy-tupan-sb-avatar'):m('span',(p.name||'J').slice(0,1).toUpperCase(),'opy-tupan-sb-avatar opy-tupan-sb-fallback');
    if(p.avatar){av.src=p.avatar;av.alt=p.name||'Jogador';av.loading='lazy';}
    const nm=m('strong',p.name||'Jogador','opy-tupan-sb-name');
    const sd=m('small',p.side==='onca'?'🦜 Papagaio-Canindé':'🐒 Macacos','opy-tupan-sb-side');
    box.append(av,nm,sd);
    if(p.isWinner){const crown=m('span','🏆 Vencedor','opy-tupan-sb-win');box.append(crown);}
    return box;
   };
   const board=m('div',undefined,'opy-tupan-scoreboard');
   const head=m('div',undefined,'opy-tupan-sb-head');
   const headLeft=m('span');
   const tCover=m('img',undefined,'opy-tupan-sb-cover');tCover.src='/assets/opy/tupan-capa.jpg';tCover.alt='Tupan, Papagaio, Canindé';tCover.loading='lazy';
   headLeft.style.cssText='display:inline-flex;align-items:center;gap:8px';
   headLeft.append(tCover,m('span',`Tupan, Papagaio, Canindé · Sala #${sb.code||''}`));
   head.append(headLeft,m('span',sb.status==='finished'?'PLACAR FINAL':'AO VIVO','opy-tupan-sb-badge'+(sb.status==='finished'?'':' is-live')));
   const vsRow=m('div',undefined,'opy-tupan-sb-row');
   const mid=m('div',undefined,'opy-tupan-sb-mid');
   const scoreTxt=sb.status==='finished'?(sb.left?.isWinner?'1 × 0':(sb.right?.isWinner?'0 × 1':'FIM')):'VS';
   mid.append(m('div',scoreTxt,'opy-tupan-sb-score'),m('small',sb.reason||'','opy-tupan-sb-reason'));
   vsRow.append(sideCard(sb.left||{}),mid,sideCard(sb.right||{}));
   const foot=m('a',sb.status==='finished'?'🎮 Jogar Tupan no Etnias →':`🎮 Acompanhar partida #${sb.code||''} →`,'opy-tupan-sb-link');
   foot.href=sb.status==='finished'?'/jogos/':`/jogos/?sala=${encodeURIComponent(sb.code||'')}`;
   board.append(head,vsRow,foot);
   card.append(board);
  }
  if(post.turiawaraMatch){
   const tm=post.turiawaraMatch;
   const gCard=m('div',undefined,'opy-game-feed-card');
   const cov=m('img',undefined,'opy-game-feed-cover');cov.src='/assets/opy/turiawara-capa.jpg';cov.alt='TURIWARA';cov.loading='lazy';
   const body=m('div',undefined,'opy-game-feed-body');
   const hd=m('div',undefined,'opy-game-feed-head');
   const badge=m('span',tm.status==='playing'?'AO VIVO':'RECORDE · RANKING','opy-tupan-sb-badge'+(tm.status==='playing'?' is-live':''));
   hd.append(m('span','🏹 TURIWARA · Etnias'),badge);
   const rankTxt=tm.rankPos?` · Ranking: #${tm.rankPos}º`:'';
   const statsTxt=tm.status==='playing'
    ?`Jogando online agora!${tm.bestScore?` Recorde: ${tm.bestScore} pts (${tm.bestDistance||0} m)`:''}${rankTxt}`
    :`Distância: ${tm.distance||0} m · Pontos: ${tm.score||0} · Recorde: ${tm.bestScore||0} pts${rankTxt}`;
   const lnk=m('a','▶ Jogar TURIWARA →','opy-game-feed-link');lnk.href='/jogos/?jogo=turiawara';
   body.append(hd,m('div',statsTxt,'opy-game-feed-stats'),lnk);
   gCard.append(cov,body);
   card.append(gCard);
  }else if(typeof post.text==='string'&&post.text.includes('/jogos/?jogo=turiawara')&&!post.turiawaraMatch){
   const gCard=m('div',undefined,'opy-game-feed-card');
   const cov=m('img',undefined,'opy-game-feed-cover');cov.src='/assets/opy/turiawara-capa.jpg';cov.alt='TURIWARA';cov.loading='lazy';
   const body=m('div',undefined,'opy-game-feed-body');
   const hd=m('div',undefined,'opy-game-feed-head');
   hd.append(m('span','🏹 TURIWARA · Etnias'),m('span','JOGO','opy-tupan-sb-badge is-live'));
   const lnk=m('a','▶ Jogar TURIWARA →','opy-game-feed-link');lnk.href='/jogos/?jogo=turiawara';
   body.append(hd,m('div','Aventura indígena na Amazônia · Online e offline.','opy-game-feed-stats'),lnk);
   gCard.append(cov,body);
   card.append(gCard);
  }else if(typeof post.text==='string'&&(post.text.includes('/jogos/?sala=')||post.text.includes('tupan.179-66-136-125'))&&!post.tupanScoreboard){
   const mSala=post.text.match(/sala=([A-Za-z0-9]+)/);
   const gCard=m('div',undefined,'opy-game-feed-card');
   const cov=m('img',undefined,'opy-game-feed-cover');cov.src='/assets/opy/tupan-capa.jpg';cov.alt='Tupan, Papagaio, Canindé';cov.loading='lazy';
   const body=m('div',undefined,'opy-game-feed-body');
   const hd=m('div',undefined,'opy-game-feed-head');
   hd.append(m('span','🦜 Tupan, Papagaio, Canindé'),m('span','CONVITE','opy-tupan-sb-badge is-live'));
   const lnk=m('a','▶ Entrar na partida →','opy-game-feed-link');
   lnk.href=mSala?`/jogos/?sala=${encodeURIComponent(mSala[1])}`:'/jogos/';
   body.append(hd,m('div','Partida online de estratégia no Etnias.','opy-game-feed-stats'),lnk);
   gCard.append(cov,body);
   card.append(gCard);
  }
 };
 window.OpyJogos={renderFeedCard};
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
   const st=S.state;
   const q=new URLSearchParams();
   if(st?.me?.name)q.set(currentGame==='turiawara'?'player':'name',st.me.name);
   if(st?.me?.id)q.set('uid',st.me.id);
   if(currentGame==='tupan'&&st?.me?.avatar)q.set('avatar',st.me.avatar);
   const qs=q.toString()?('?'+q.toString()):'';
   if(currentGame==='tupan'&&salaCode)return `${base}/sala/${encodeURIComponent(salaCode)}${qs}`;
   if(base.includes('?'))return q.toString()?`${base}&${q.toString()}`:base;
   return `${base}/${qs}`;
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
   const st=S.state;
   const members=(st?.members||[]).filter(m=>m&&m.id&&m.id!==st?.me?.id);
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
