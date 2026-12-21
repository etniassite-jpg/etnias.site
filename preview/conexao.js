(function(){
'use strict';
const S=window.OpyShared;
if(!S)return;
const{$,all,make,button,api,apiGet,change,toast,showError,emptyState,openLightbox,avatarNode,openProfile,plural,shrinkPhoto}=S;

const GEO_CONFIG={
 minUpdateIntervalMs:60000,
 minMoveMeters:1500,
 gpsTimeoutMs:15000,
 retryTimeoutMs:12000,
 retryMaxAgeMs:120000
};
const GEO_RT_SESSION_KEY='opy_cx_rt_geo_v1';

 const state={
 data:null,
 loading:false,
 filtersInitialized:false,
 fetchSeq:0,
 cityDebounce:null,
 filters:{
  radiusKm:50,
  interest:'',
  goal:'',
  country:'',
  uf:'',
  city:'',
  proximityOnly:false,
  eventId:'',
  availableOnly:false,
  favoritesOnly:false,
  whoLikedMe:false,
  includePassed:false,
  sort:'affinity'
 },
 geo:{
  watchId:null,
  liveActive:false,
  busy:false,
  lastSentAt:0,
  lastSentLat:null,
  lastSentLon:null,
  errorMsg:'',
  manualOpen:false
 },
 viewTab:'discover', // 'discover' | 'favorites' | 'likes'
 desktopMode:'grid', // 'grid' | 'cards'
 deckIdx:0,
 photoIdxMap:new Map(),
 visitedKeys:new Set(),
 mobileFiltersOpen:false
};

function localHaversineMeters(lat1,lon1,lat2,lon2){
 const R=6371000,toRad=x=>x*Math.PI/180;
 const dLat=toRad(lat2-lat1),dLon=toRad(lon2-lon1);
 const h=Math.sin(dLat/2)**2+Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
 return R*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}

const monthYear=ts=>ts?new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(new Date(ts)):'';
const shortDate=ts=>ts?new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short'}).format(new Date(ts)):'';
const isMobileViewport=()=>window.matchMedia('(max-width: 900px)').matches;

function iconSvg(pathD,label){
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('width','20');
 svg.setAttribute('height','20');
 svg.setAttribute('fill','none');
 svg.setAttribute('stroke','currentColor');
 svg.setAttribute('stroke-width','2.2');
 svg.setAttribute('stroke-linecap','round');
 svg.setAttribute('stroke-linejoin','round');
 svg.setAttribute('aria-hidden','true');
 if(label)svg.setAttribute('aria-label',label);
 const p=document.createElementNS(ns,'path');
 p.setAttribute('d',pathD);
 svg.append(p);
 return svg;
}

const preloadedUrls=new Set();
const advancingIds=new Set();

function photoSrcOf(photo){
 return photo?.thumbUrl||photo?.url||'';
}

function preloadPhotoUrl(url,highPriority=false){
 if(!url||preloadedUrls.has(url))return;
 preloadedUrls.add(url);
 if(preloadedUrls.size>120){
  const first=preloadedUrls.values().next().value;
  if(first)preloadedUrls.delete(first);
 }
 try{
  const im=new Image();
  im.decoding='async';
  if('fetchPriority' in im)im.fetchPriority=highPriority?'high':'low';
  im.src=url;
  if(typeof im.decode==='function')im.decode().catch(()=>{});
 }catch{}
}

function preloadUpcoming(profiles,idx=0){
 if(!Array.isArray(profiles)||!profiles.length)return;
 const cur=profiles[idx];
 if(cur){
  for(const ph of (cur.photos||[]))preloadPhotoUrl(photoSrcOf(ph),true);
  if(!cur.photos?.length&&cur.avatar)preloadPhotoUrl(cur.avatar,true);
 }
 for(let step=1;step<=5;step++){
  const nxt=profiles[idx+step];
  if(!nxt)break;
  const first=nxt.photos?.[0];
  preloadPhotoUrl(first?photoSrcOf(first):nxt.avatar,step<=2);
 }
}

function getPhotoIndex(person){
 const total=(person.photos||[]).length;
 if(!total)return 0;
 const cur=state.photoIdxMap.get(person.id)||0;
 return cur>=0&&cur<total?cur:0;
}
function stepPhoto(person,delta,cardEl){
 const photos=person.photos||[];
 const total=photos.length;
 if(total<=1)return;
 const next=(getPhotoIndex(person)+delta+total)%total;
 state.photoIdxMap.set(person.id,next);
 // Pré-carrega imediatamente a foto seguinte da galeria da mesma pessoa.
 preloadPhotoUrl(photoSrcOf(photos[(next+1)%total]),true);
 // Troca in-place em 0 ms (evita destruir e reconstruir a página inteira).
 if(cardEl){
  const img=cardEl.querySelector('.cx-card-photo img');
  const nextSrc=photoSrcOf(photos[next]);
  if(img&&nextSrc){
   img.src=nextSrc;
   const bars=cardEl.querySelectorAll('.cx-photo-bar');
   bars.forEach((b,k)=>b.classList.toggle('is-active',k===next));
   return;
  }
 }
 renderDeckOrPage();
}

function recordVisitOnce(key){
 if(!key||!String(key).startsWith('id:'))return;
 const myId=S.state?.me?.id;
 if(!myId||key==='id:'+myId||state.visitedKeys.has(key))return;
 state.visitedKeys.add(key);
 api({action:'profile_visit',key}).catch(()=>{});
}

async function fetchDiscovery(resetDeck=false,{preserveFilters=false}={}){
 let reqSeq=++state.fetchSeq;
 state.loading=true;
 const app=$('#conexao-app');
 if(app&&!state.data)app.setAttribute('aria-busy','true');
 try{
  const params={
   view:'conexao',
   radiusKm:state.filters.radiusKm,
   interest:state.filters.interest,
   goal:state.filters.goal,
   country:state.filters.country,
   uf:state.filters.uf,
   city:state.filters.city,
   proximityOnly:state.filters.proximityOnly?'1':'',
   eventId:state.filters.eventId,
   availableOnly:state.filters.availableOnly?'1':'',
   favoritesOnly:state.viewTab==='favorites'?'1':'',
   whoLikedMe:state.viewTab==='likes'?'1':'',
   includePassed:state.filters.includePassed||state.viewTab!=='discover'?'1':'',
   sort:state.filters.sort
  };
  const res=await apiGet(params);
  // UTAC 042.7.5 — com o ecrã ainda por desenhar não há filtros mudados: serve a primeira resposta a chegar, mesmo a de um
  // pedido já repetido. Senão, em rede lenta (resposta > 8 s), cada «Tentar novamente» deitava fora a resposta quase pronta.
  // Conta o que está desenhado (.cx-main) e não o state.data: com raio preferido ≠ 50 os dados chegam e o pedido refaz-se sem
  // desenhar nada. A resposta tem de ser do raio atual, senão via-se a lista de 50 km com o filtro nos 100, e trazer perfis:
  // cortada a meio, o apiGet() dá {} e lia-se «Nenhum perfil neste recorte» por cima da boa que vinha a caminho.
  if(reqSeq!==state.fetchSeq){if($('#conexao-app .cx-main')||!res?.profiles||params.radiusKm!==state.filters.radiusKm)return;reqSeq=++state.fetchSeq;}
  state.data=res;
  if(!state.filtersInitialized&&res?.myPrefs?.defaultRadiusKm){
   state.filtersInitialized=true;
   const prefRad=Number(res.myPrefs.defaultRadiusKm);
   if(prefRad&&prefRad!==state.filters.radiusKm){
    state.filters.radiusKm=prefRad;
    state.loading=false;
    return fetchDiscovery(resetDeck,{preserveFilters});
   }
  }
  state.filtersInitialized=true;
  if(!state.geo.manualOpen&&res?.myGeoStatus&&!res.myGeoStatus.hasCoords){
   state.geo.manualOpen=false;
  }
  if(resetDeck)state.deckIdx=0;
  else if(state.deckIdx>=(res.profiles||[]).length)state.deckIdx=0;
 }catch(e){
  if(reqSeq!==state.fetchSeq)return;
  if(app&&!state.data){
   app.replaceChildren(emptyState('Não foi possível carregar o Conexão',e.message,[['Tentar novamente',()=>fetchDiscovery(true)]]));
  }else showError(e.message);
 }finally{
  if(reqSeq!==state.fetchSeq)return;
  state.loading=false;
  app?.removeAttribute('aria-busy');
  if(preserveFilters&&$('#conexao-app .cx-main'))renderMainOnly();
  else renderConexao();
 }
}

function isDeckMode(){
 return state.viewTab==='discover'&&(isMobileViewport()||state.desktopMode==='cards');
}

function animateAndAdvance(person,dir,cardEl,immediate,onBackground){
 if(advancingIds.has(person.id))return;
 advancingIds.add(person.id);
 const finish=()=>{
  advancingIds.delete(person.id);
  advanceDeck(person.id);
  onBackground();
 };
 if(immediate||!cardEl){
  finish();
  return;
 }
 cardEl.classList.add(dir==='like'?'is-exit-like':'is-exit-pass');
 setTimeout(finish,115);
}

async function doLike(person,explicit,{cardEl=null,immediate=false,btnEl=null}={}){
 const want=explicit!==undefined?explicit:!person.liked;
 const prev=!!person.liked;
 person.liked=want;

 if(want&&isDeckMode()){
  animateAndAdvance(person,'like',cardEl,immediate,()=>{
   api({action:'conexao_like',targetKey:person.key,like:true}).catch(e=>{
    person.liked=prev;
    showError(e.message);
   });
  });
  return;
 }

 if(btnEl){
  btnEl.classList.toggle('is-on',want);
  btnEl.setAttribute('aria-pressed',String(want));
  if(btnEl.classList.contains('cx-mini-btn'))btnEl.textContent=want?'♥ Curtido':'♥ Curtir';
  else if(btnEl.classList.contains('cx-act-like'))btnEl.textContent=want?'Curtido ♥':'Curtir';
 }else renderDeckOrPage();

 try{
  const r=await api({action:'conexao_like',targetKey:person.key,like:want});
  person.liked=!!r.liked;
  toast(person.liked?'Você curtiu '+person.name+' no Conexão.':'Curtida removida de '+person.name+'.');
 }catch(e){
  person.liked=prev;
  showError(e.message);
  renderDeckOrPage();
 }
}

async function doPass(person,{cardEl=null,immediate=false}={}){
 if(isDeckMode()){
  animateAndAdvance(person,'pass',cardEl,immediate,()=>{
   api({action:'conexao_pass',targetKey:person.key}).catch(e=>{
    showError(e.message);
   });
  });
  return;
 }
 try{
  await api({action:'conexao_pass',targetKey:person.key});
  advanceDeck(person.id);
 }catch(e){
  showError(e.message);
 }
}

function advanceDeck(personId){
 if(!state.data)return;
 state.data.profiles=(state.data.profiles||[]).filter(p=>p.id!==personId);
 state.data.totalAvailable=Math.max(0,(state.data.totalAvailable||1)-1);
 state.data.passedCount=(state.data.passedCount||0)+1;
 if(state.deckIdx>=state.data.profiles.length)state.deckIdx=0;
 preloadUpcoming(state.data.profiles,state.deckIdx);
 renderDeckOrPage();
}

async function doFavorite(person,{btnEl=null}={}){
 const want=!person.favorited;
 person.favorited=want;
 if(state.data){
  const favs=Array.isArray(state.data.favorites)?state.data.favorites:[];
  state.data.favorites=want
   ?(favs.some(f=>f.id===person.id)?favs:[...favs,{id:person.id,key:person.key,name:person.name,avatar:person.avatar,city:person.city}])
   :favs.filter(f=>f.id!==person.id);
  const favTab=$('#conexao-app .cx-tab-row button:nth-child(2)');
  if(favTab)favTab.textContent=`Favoritos (${state.data.favorites.length})`;
 }
 if(btnEl){
  btnEl.classList.toggle('is-on',want);
  btnEl.setAttribute('aria-pressed',String(want));
  btnEl.setAttribute('aria-label',want?'Remover dos favoritos':'Favoritar');
  if(btnEl.classList.contains('cx-fav-btn'))btnEl.textContent=want?'★':'☆';
  else if(btnEl.classList.contains('cx-act-fav'))btnEl.textContent=want?'Favoritado ★':'Favoritar';
 }else if(state.viewTab==='favorites'){
  renderConexao();
 }
 try{
  const r=await api({action:'conexao_favorite',targetKey:person.key,favorited:want});
  person.favorited=!!r.favorited;
  toast(person.favorited?person.name+' entrou nos seus favoritos privados.':'Removido dos favoritos.');
  if(state.viewTab==='favorites'&&!want){
   state.data.profiles=(state.data.profiles||[]).filter(p=>p.id!==person.id);
   renderConexao();
  }
 }catch(e){
  person.favorited=!want;
  showError(e.message);
  renderConexao();
 }
}

async function doFollowPerson(person){
 try{
  const r=await change({action:'follow',authorKey:person.key});
  if(r){
   person.following=!!r.following;
   if(typeof person.followersCount==='number')person.followersCount+=person.following?1:-1;
  }
  toast(person.following?'Você passou a seguir '+person.name+'.':'Você deixou de seguir '+person.name+'.');
  renderConexao();
 }catch(e){
  showError(e.message);
 }
}

function openChatRequestDialog(person){
 const dlg=make('dialog',undefined,'opy-dialog cx-chat-dlg');
 dlg.append(make('h2','Conversar com '+person.name));
 const note=make('p',person.chatRelation==='blocked'?'Você bloqueou ou foi bloqueado por este perfil.':(person.canMessage?'Envie uma mensagem inicial pelo chat do Etnias.':'Este perfil restringe mensagens ou exige pedido inicial de conversa.'),'area-note');
 const form=make('form',undefined,'cx-chat-form');
 const ta=make('textarea');
 ta.rows=3;ta.maxLength=500;
 ta.value='Olá! Vi seu perfil no Conexão e gostaria de conversar.';
 ta.setAttribute('aria-label','Mensagem inicial');
 const btns=make('div',undefined,'cx-dialog-acts');
 const cancel=button('Cancelar',()=>dlg.close(),btns);cancel.type='button';cancel.className='preview-secondary';
 const send=make('button','Enviar solicitação de conversa','opy-primary');send.type='submit';
 btns.append(send);
 form.append(ta,btns);
 dlg.append(note,form);
 form.onsubmit=async e=>{
  e.preventDefault();
  send.disabled=true;
  try{
   await change({action:'conexao_chat_request',targetKey:person.key,message:ta.value});
   dlg.close();
   toast('Mensagem enviada! Abrindo conversa…');
   location.href='/chat/?p='+encodeURIComponent(person.key);
  }catch(err){
   showError(err.message);
   send.disabled=false;
  }
 };
 dlg.addEventListener('close',()=>dlg.remove());
 document.body.append(dlg);
 dlg.showModal();
 setTimeout(()=>ta.focus(),40);
}

function stopRealtimeWatch(clearFlag=false){
 if(state.geo.watchId!==null&&navigator.geolocation){
  try{navigator.geolocation.clearWatch(state.geo.watchId);}catch{}
  state.geo.watchId=null;
 }
 state.geo.liveActive=false;
 if(clearFlag){
  try{sessionStorage.removeItem(GEO_RT_SESSION_KEY);}catch{}
 }
}

function geoErrorText(err){
 if(!window.isSecureContext)return 'A geolocalização exige conexão segura (HTTPS). Use a localização manual abaixo.';
 if(!navigator.geolocation)return 'Este navegador ou dispositivo não oferece suporte a GPS. Use a localização manual abaixo.';
 const code=err?.code;
 if(code===1)return 'Permissão de localização negada no navegador. Você pode liberar nas configurações do site ou informar país, estado e cidade manualmente.';
 if(code===2)return 'Sinal de GPS indisponível neste momento. Informe sua localização manual (país, estado e cidade) para continuar buscando.';
 if(code===3)return 'Tempo esgotado ao aguardar o sinal do GPS. Tente novamente ou use a localização manual abaixo.';
 return 'Não foi possível obter sua localização agora. Você pode informar país, estado e cidade manualmente.';
}

async function sendCoordsToServer(lat,lon,{force=false,silent=false}={}){
 const now=Date.now();
 if(!force&&state.geo.lastSentLat!==null&&state.geo.lastSentLon!==null){
  const moved=localHaversineMeters(state.geo.lastSentLat,state.geo.lastSentLon,lat,lon);
  const elapsed=now-state.geo.lastSentAt;
  if(moved<GEO_CONFIG.minMoveMeters||elapsed<GEO_CONFIG.minUpdateIntervalMs){
   return {skipped:true};
  }
 }
 // 1) Envia imediatamente as coordenadas autorizadas (nunca bloqueia por falha do geocodificador externo).
 const saved=await api({action:'conexao_geo_set',lat,lon,authorized:true,force});
 state.geo.lastSentAt=now;
 state.geo.lastSentLat=lat;
 state.geo.lastSentLon=lon;
 state.geo.errorMsg='';

 // 2) Geocodificação reversa gratuita (OpenStreetMap/Nominatim) em melhor esforço — se falhar, mantém coordenadas e fallback local.
 let resolvedLabel=saved?.myGeoStatus?.label||'';
 try{
  const geo=await apiGet({view:'geo',lat:String(lat),lon:String(lon)});
  const city=(geo?.city||'').split(',')[0].trim();
  const uf=String(geo?.uf||'').trim().toUpperCase().slice(0,3);
  const country=String(geo?.country||'BR').trim().toUpperCase().slice(0,2);
  if(city&&(!resolvedLabel||resolvedLabel.toLowerCase().indexOf(city.toLowerCase())===-1)){
   const updated=await api({action:'conexao_geo_set',lat,lon,city,uf,country,authorized:true,force:true});
   resolvedLabel=updated?.myGeoStatus?.label||[city,uf].filter(Boolean).join(', ');
  }
 }catch{/* Nominatim indisponível ou área rural: coordenadas GPS já salvas com sucesso */}

 if(!silent){
  toast('Localização atualizada'+(resolvedLabel?' ('+resolvedLabel+')':'')+'. Coordenadas exatas não são exibidas.');
 }
 if($('#conexao-app'))await fetchDiscovery(force);
 return {skipped:false,label:resolvedLabel};
}

function startRealtimeWatch(){
 if(!$('#conexao-app')||document.hidden||!navigator.geolocation||!window.isSecureContext)return;
 if(state.geo.watchId!==null)return;
 state.geo.liveActive=true;
 try{sessionStorage.setItem(GEO_RT_SESSION_KEY,'1');}catch{}
 state.geo.watchId=navigator.geolocation.watchPosition(
  pos=>{
   if(!$('#conexao-app')||document.hidden){stopRealtimeWatch(false);return;}
   sendCoordsToServer(pos.coords.latitude,pos.coords.longitude,{force:false,silent:true}).catch(()=>{});
  },
  err=>{
   if(err?.code===1){
    stopRealtimeWatch(true);
    state.geo.errorMsg=geoErrorText(err);
    state.geo.manualOpen=true;
    renderConexao();
   }
  },
  {enableHighAccuracy:false,maximumAge:60000,timeout:GEO_CONFIG.gpsTimeoutMs}
 );
}

function requestPositionOnce(options){
 return new Promise((resolve,reject)=>{
  navigator.geolocation.getCurrentPosition(resolve,reject,options);
 });
}

async function detectGeolocation({enableLive=true}={}){
 if(!window.isSecureContext||!navigator.geolocation){
  state.geo.errorMsg=geoErrorText(null);
  state.geo.manualOpen=true;
  showError(state.geo.errorMsg);
  renderConexao();
  return;
 }
 state.geo.busy=true;
 state.geo.errorMsg='';
 renderConexao();
 toast('Solicitando autorização e consultando sua localização aproximada…');
 try{
  let pos;
  try{
   pos=await requestPositionOnce({enableHighAccuracy:true,maximumAge:30000,timeout:GEO_CONFIG.gpsTimeoutMs});
  }catch(firstErr){
   // Fallback suave para Android/iOS sem sinal fino de GPS (usa Wi-Fi/rede celular e cache recente).
   if(firstErr?.code===1)throw firstErr;
   pos=await requestPositionOnce({enableHighAccuracy:false,maximumAge:GEO_CONFIG.retryMaxAgeMs,timeout:GEO_CONFIG.retryTimeoutMs});
  }
  await sendCoordsToServer(pos.coords.latitude,pos.coords.longitude,{force:true,silent:false});
  if(enableLive)startRealtimeWatch();
 }catch(err){
  stopRealtimeWatch(err?.code===1);
  state.geo.errorMsg=geoErrorText(err);
  state.geo.manualOpen=true;
  showError(state.geo.errorMsg);
 }finally{
  state.geo.busy=false;
  renderConexao();
 }
}

async function disableGeolocation({clearManual=false}={}){
 stopRealtimeWatch(true);
 state.geo.lastSentAt=0;
 state.geo.lastSentLat=null;
 state.geo.lastSentLon=null;
 state.geo.errorMsg='';
 try{
  await api({action:'conexao_geo_clear',disable:true,clearManual});
  toast(clearManual?'Localização desativada e apagada da sua conta.':'Localização em tempo real desativada e coordenadas apagadas.');
  if($('#conexao-app'))await fetchDiscovery(true);
 }catch(e){showError(e.message);}
}

async function saveManualLocation(country,uf,city){
 const c=String(city||'').trim();
 if(!c){showError('Informe o nome da sua cidade.');return;}
 stopRealtimeWatch(true);
 state.geo.lastSentAt=0;
 state.geo.lastSentLat=null;
 state.geo.lastSentLon=null;
 try{
  await api({action:'conexao_manual_location_set',country:country||'BR',uf:uf||'',city:c});
  state.geo.errorMsg='';
  toast(`Localização manual salva (${[c,uf].filter(Boolean).join(', ')}).`);
  if($('#conexao-app'))await fetchDiscovery(true);
 }catch(e){showError(e.message);}
}

async function maybeResumeRealtimeWatch(){
 if(!$('#conexao-app')||document.hidden||!navigator.geolocation||!window.isSecureContext)return;
 let wanted=false;
 try{wanted=sessionStorage.getItem(GEO_RT_SESSION_KEY)==='1';}catch{}
 if(!wanted)return;
 if(state.data?.myPrefs?.privacy?.allowGeolocation===false){stopRealtimeWatch(true);return;}
 if(navigator.permissions?.query){
  try{
   const st=await navigator.permissions.query({name:'geolocation'});
   if(st.state==='granted'){startRealtimeWatch();renderConexao();}
   else if(st.state==='denied'){stopRealtimeWatch(true);}
   return;
  }catch{/* iOS/Safari pode não suportar permissions.query('geolocation') */}
 }
 // Se já há GPS ativo no servidor nessa sessão, retoma com watchPosition.
 if(state.data?.myGeoStatus?.hasGps){startRealtimeWatch();renderConexao();}
}

// Interrompe watchPosition imediatamente ao ocultar aba ou sair da página (zero rastreamento oculto em segundo plano).
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  if(state.geo.watchId!==null)stopRealtimeWatch(false);
 }else if($('#conexao-app')){
  maybeResumeRealtimeWatch();
 }
});
window.addEventListener('pagehide',()=>stopRealtimeWatch(false));
window.addEventListener('beforeunload',()=>stopRealtimeWatch(false));

function buildStoriesStrip(){
 const mainState=S.state;
 const strip=make('div',undefined,'cx-stories-bar');
 strip.setAttribute('aria-label','Stories da comunidade');
 const create=button('',()=>{
  if(window.OpyCreator?.open)window.OpyCreator.open('story');
  else location.href='/#opy-compose';
 },strip);
 create.className='story-pill story-create';
 create.setAttribute('aria-label','Criar story');
 const myRing=make('span',undefined,'story-ring');
 myRing.append(avatarNode(mainState?.me?.name||'Você',mainState?.me?.avatar||'',52),make('b','+','story-plus'));
 create.append(myRing,make('strong','Seu story'));

 const stories=Array.isArray(mainState?.stories)?mainState.stories:[];
 const byAuthor=new Map();
 for(const item of stories){
  const k=item.authorKey||item.author;
  if(!byAuthor.has(k))byAuthor.set(k,[]);
  byAuthor.get(k).push(item);
 }
 const groups=[...byAuthor.values()].map(g=>[g,g.every(x=>S.isSeen(x.id))]).sort((a,b)=>a[1]-b[1]);
 for(const [group] of groups){
  const item=group[0];
  const allSeen=group.every(s=>S.isSeen(s.id));
  const card=button('',()=>window.OpyStories?.open?.((group.find(s=>!S.isSeen(s.id))||item).id),strip);
  card.className='story-pill'+(allSeen?' is-seen':'');
  const ring=make('span',undefined,'story-ring');
  ring.append(avatarNode(item.author,item.avatar,52));
  if(group.length>1)ring.append(make('b',String(group.length),'story-count'));
  card.append(ring,make('strong',item.own?'Você':item.author.split(' ')[0]));
  card.setAttribute('aria-label',`Ver ${plural(group.length,'story','stories')} de ${item.author}`);
 }
 return strip;
}

function buildProfileModal(person){
 recordVisitOnce(person.key);
 const dlg=make('dialog',undefined,'opy-dialog cx-modal');
 dlg.setAttribute('aria-label','Perfil ampliado de '+person.name);
 const head=make('div',undefined,'cx-modal-top');
 head.append(make('span',`${person.affinityScore||0}% de afinidade`,'cx-aff-pill'));
 if(person.likedMe)head.append(make('span','Curtiu você','cx-badge-match'));
 if(person.traveling)head.append(make('span','Em viagem','cx-badge-travel'));
 const close=button('✕',()=>dlg.close(),head);
 close.className='cx-modal-close';close.setAttribute('aria-label','Fechar perfil ampliado');

 const gallery=make('div',undefined,'cx-modal-gallery');
 const photos=person.photos?.length?person.photos:(person.avatar?[{id:'av',url:person.avatar,primary:true}]:[]);
 let idx=getPhotoIndex(person);
 const stage=make('div',undefined,'cx-modal-stage');
 const thumbs=make('div',undefined,'cx-modal-thumbs');
 const paintPhoto=()=>{
  stage.replaceChildren();
  const cur=photos[idx];
  if(cur?.url){
   const im=make('img');im.src=photoSrcOf(cur);im.decoding='async';im.alt='Fotografia '+(idx+1)+' de '+person.name;
   im.onclick=()=>openLightbox?.(cur.url,'Fotografia de '+person.name);
   stage.append(im);
  }else{
   const ph=make('div',undefined,'cx-photo-fallback');ph.append(avatarNode(person.name,'',120));stage.append(ph);
  }
  if(photos.length>1){
   const prev=button('‹',()=>{idx=(idx-1+photos.length)%photos.length;paintPhoto();},stage);prev.className='cx-gal-nav prev';prev.setAttribute('aria-label','Foto anterior');
   const next=button('›',()=>{idx=(idx+1)%photos.length;paintPhoto();},stage);next.className='cx-gal-nav next';next.setAttribute('aria-label','Próxima foto');
  }
  thumbs.replaceChildren(...photos.map((p,k)=>{
   const b=button('',()=>{idx=k;paintPhoto();},thumbs);
   b.className='cx-gal-thumb'+(k===idx?' is-active':'');
   const ti=make('img');ti.src=photoSrcOf(p);ti.decoding='async';ti.alt='';b.append(ti);
   return b;
  }));
 };
 paintPhoto();
 gallery.append(stage);
 if(photos.length>1)gallery.append(thumbs);

 const body=make('div',undefined,'cx-modal-body');
 const title=make('h2',person.name);
 if(person.verified){const v=window.OpyVerifiedBadge?window.OpyVerifiedBadge('Conta verificada'):make('span','✓','opy-verified');v.title='Conta verificada';title.append(' ',v);}
 body.append(title);

 const subParts=[];
 if(person.username)subParts.push('@'+person.username);
 if(person.city)subParts.push(person.city);
 if(person.distanceLabel)subParts.push(person.distanceLabel);
 else if(person.distanceKm!==null&&person.distanceKm!==undefined)subParts.push(person.distanceKm<2?'Menos de 2 km':`~${person.distanceKm} km`);
 if(person.affiliation)subParts.push(person.affiliation);
 if(subParts.length)body.append(make('p',subParts.join(' · '),'cx-modal-meta'));

 const stats=make('div',undefined,'cx-modal-stats');
 if(person.joinedAt)stats.append(make('span','Na rede desde '+monthYear(person.joinedAt)));
 stats.append(make('span',`${person.profileVisits||0} ${(person.profileVisits||0)===1?'visita':'visitas'} ao perfil`));
 if(person.mutualFriendsCount)stats.append(make('span',plural(person.mutualFriendsCount,'amizade em comum','amizades em comum')));
 if(person.mutualCommunitiesCount)stats.append(make('span',plural(person.mutualCommunitiesCount,'comunidade em comum','comunidades em comum')));
 body.append(stats);

 if(person.bio)body.append(make('p',person.bio,'cx-modal-bio'));

 if(person.interests?.length){
  const sec=make('div',undefined,'cx-modal-sec');
  sec.append(make('h3','Interesses'));
  const tags=make('div',undefined,'cx-tags');
  const common=new Set(person.commonInterests||[]);
  for(const it of person.interests){
   tags.append(make('span',it,'cx-tag'+(common.has(it)?' is-common':'')));
  }
  sec.append(tags);body.append(sec);
 }
 if(person.goals?.length){
  const sec=make('div',undefined,'cx-modal-sec');
  sec.append(make('h3','Objetivos no Conexão'));
  const tags=make('div',undefined,'cx-tags');
  const commonG=new Set(person.commonGoals||[]);
  for(const g of person.goals){
   tags.append(make('span',g,'cx-tag is-goal'+(commonG.has(g)?' is-common':'')));
  }
  sec.append(tags);body.append(sec);
 }
 if(person.sharedEvents?.length){
  const sec=make('div',undefined,'cx-modal-sec');
  sec.append(make('h3','Eventos com presença confirmada'));
  const ul=make('ul',undefined,'cx-ev-list');
  for(const ev of person.sharedEvents){
   ul.append(make('li',`${ev.title}${ev.shared?' (em comum)':''} · ${shortDate(ev.startsAt)}`));
  }
  sec.append(ul);body.append(sec);
 }

 const acts=make('div',undefined,'cx-modal-acts');
 const likeBtn=button(person.liked?'Curtido ♥':'Curtir',async()=>{await doLike(person,undefined,{btnEl:likeBtn});likeBtn.textContent=person.liked?'Curtido ♥':'Curtir';likeBtn.setAttribute('aria-pressed',String(!!person.liked));},acts);
 likeBtn.className='cx-act-btn cx-act-like';likeBtn.setAttribute('aria-pressed',String(!!person.liked));
 const favBtn=button(person.favorited?'Favoritado ★':'Favoritar',async()=>{await doFavorite(person,{btnEl:favBtn});favBtn.textContent=person.favorited?'Favoritado ★':'Favoritar';favBtn.setAttribute('aria-pressed',String(!!person.favorited));},acts);
 favBtn.className='cx-act-btn cx-act-fav';favBtn.setAttribute('aria-pressed',String(!!person.favorited));
 const flwBtn=button(person.following?'Seguindo':'Seguir',async()=>{await doFollowPerson(person);flwBtn.textContent=person.following?'Seguindo':'Seguir';flwBtn.setAttribute('aria-pressed',String(!!person.following));},acts);
 flwBtn.className='cx-act-btn cx-act-follow';flwBtn.setAttribute('aria-pressed',String(!!person.following));
 const msgBtn=button('Conversar',()=>{dlg.close();openChatRequestDialog(person);},acts);
 msgBtn.className='opy-primary cx-act-chat';
 const profBtn=button('Abrir perfil completo',()=>{dlg.close();openProfile(person.key);},acts);
 profBtn.className='preview-secondary';
 const blkBtn=button('Bloquear',async()=>{
  if(!confirm('Bloquear '+person.name+'? Vocês deixarão de se ver na rede e no Conexão.'))return;
  try{await change({action:'block_set',key:person.key,blocked:true});dlg.close();toast(person.name+' bloqueado(a).');fetchDiscovery(true);}catch(e){showError(e.message);}
 },acts);
 blkBtn.className='preview-secondary cx-danger-btn';

 body.append(acts);
 dlg.append(head,gallery,body);
 dlg.addEventListener('close',()=>dlg.remove());
 document.body.append(dlg);
 dlg.showModal();
}

function buildSwipeCard(person,nextPerson=null){
 const wrap=make('div',undefined,'cx-deck-wrap');
 const stack=make('div',undefined,'cx-card-stack');

 // Cartão seguinte já pré-montado atrás (elimina piscar branco/atraso na transição).
 if(nextPerson){
  const under=make('div',undefined,'cx-swipe-under');
  under.setAttribute('aria-hidden','true');
  const uMedia=make('div',undefined,'cx-card-photo');
  const uPhotos=nextPerson.photos?.length?nextPerson.photos:(nextPerson.avatar?[{id:'av',url:nextPerson.avatar}]:[]);
  const uSrc=photoSrcOf(uPhotos[0]);
  if(uSrc){
   const uim=make('img');uim.src=uSrc;uim.alt='';uim.decoding='async';uim.draggable=false;
   uMedia.append(uim);
  }else{
   const uph=make('div',undefined,'cx-photo-fallback');uph.append(avatarNode(nextPerson.name,'',132));uMedia.append(uph);
  }
  const uInfo=make('div',undefined,'cx-swipe-info');
  uInfo.append(make('h2',nextPerson.name));
  under.append(uMedia,uInfo);
  stack.append(under);
 }

 const card=make('article',undefined,'cx-swipe-card');
 card.setAttribute('aria-label','Cartão de '+person.name);

 const stampLike=make('span','CURTIR','cx-stamp is-like');
 const stampPass=make('span','PASSAR','cx-stamp is-pass');
 card.append(stampLike,stampPass);

 const media=make('div',undefined,'cx-card-photo');
 const photos=person.photos?.length?person.photos:(person.avatar?[{id:'av',url:person.avatar}]:[]);
 const pIdx=getPhotoIndex(person);
 const curSrc=photoSrcOf(photos[pIdx]);
 if(curSrc){
  const im=make('img');im.src=curSrc;im.alt='Foto de '+person.name;im.draggable=false;im.decoding='async';
  if('fetchPriority' in im)im.fetchPriority='high';
  media.append(im);
 }else{
  const ph=make('div',undefined,'cx-photo-fallback');ph.append(avatarNode(person.name,'',132));media.append(ph);
 }
 if(photos.length>1){
  const bars=make('div',undefined,'cx-photo-bars');
  photos.forEach((_,k)=>bars.append(make('span',undefined,'cx-photo-bar'+(k===pIdx?' is-active':''))));
  media.append(bars);
  const tapPrev=make('button',undefined,'cx-photo-tap is-prev');tapPrev.type='button';tapPrev.setAttribute('aria-label','Foto anterior');tapPrev.onclick=e=>{e.stopPropagation();stepPhoto(person,-1,card);};
  const tapNext=make('button',undefined,'cx-photo-tap is-next');tapNext.type='button';tapNext.setAttribute('aria-label','Próxima foto');tapNext.onclick=e=>{e.stopPropagation();stepPhoto(person,1,card);};
  media.append(tapPrev,tapNext);
 }
 const topBadges=make('div',undefined,'cx-card-badges');
 topBadges.append(make('span',`${person.affinityScore||0}% afinidade`,'cx-aff-pill'));
 if(person.distanceLabel)topBadges.append(make('span',person.distanceLabel,'cx-dist-pill'));
 else if(person.distanceKm!==null&&person.distanceKm!==undefined)topBadges.append(make('span',person.distanceKm<2?'Menos de 2 km':`~${person.distanceKm} km`,'cx-dist-pill'));
 if(person.traveling)topBadges.append(make('span','Modo viagem','cx-badge-travel'));
 if(person.likedMe)topBadges.append(make('span','Curtiu você','cx-badge-match'));
 media.append(topBadges);
 card.append(media);

 const info=make('div',undefined,'cx-swipe-info');
 const title=make('h2',person.name);
 if(person.verified){const v=window.OpyVerifiedBadge?window.OpyVerifiedBadge('Conta verificada'):make('span','✓','opy-verified');v.title='Conta verificada';title.append(' ',v);}
 info.append(title);
 const locLine=[person.city,person.affiliation].filter(Boolean).join(' · ');
 if(locLine)info.append(make('p',locLine,'cx-card-loc'));
 if(person.bio)info.append(make('p',person.bio,'cx-card-bio'));
 const tags=make('div',undefined,'cx-tags');
 const commonSet=new Set(person.commonInterests||[]);
 for(const it of (person.interests||[]).slice(0,4))tags.append(make('span',it,'cx-tag'+(commonSet.has(it)?' is-common':'')));
 if(person.availableForEvents&&person.sharedEvents?.length)tags.append(make('span',plural(person.sharedEvents.length,'evento','eventos'),'cx-tag is-event'));
 if(tags.childNodes.length)info.append(tags);
 card.append(info);

 // Gestos laterais de arraste (Pointer Events — mobile swipe e modo Cartões web).
 let startX=0,dx=0,dragging=false;
 card.addEventListener('pointerdown',e=>{
  if(e.target.closest('button,a,input,select'))return;
  dragging=true;startX=e.clientX;dx=0;
  card.setPointerCapture?.(e.pointerId);
  card.classList.add('is-dragging');
 });
 card.addEventListener('pointermove',e=>{
  if(!dragging)return;
  dx=e.clientX-startX;
  const rot=Math.max(-14,Math.min(14,dx*0.045));
  card.style.transform=`translateX(${dx}px) rotate(${rot}deg)`;
  stampLike.style.opacity=dx>20?String(Math.min(1,(dx-20)/80)):'0';
  stampPass.style.opacity=dx<-20?String(Math.min(1,(-dx-20)/80)):'0';
 });
 const finishDrag=e=>{
  if(!dragging)return;
  dragging=false;
  card.classList.remove('is-dragging');
  if(dx>=80){
   card.style.transform='translateX(120%) rotate(14deg)';card.style.opacity='0';
   setTimeout(()=>doLike(person,true,{cardEl:card,immediate:true}),110);
  }else if(dx<=-80){
   card.style.transform='translateX(-120%) rotate(-14deg)';card.style.opacity='0';
   setTimeout(()=>doPass(person,{cardEl:card,immediate:true}),110);
  }else{
   card.style.transform='';stampLike.style.opacity='0';stampPass.style.opacity='0';
   if(Math.abs(dx)<6&&e.type==='pointerup'&&!e.target.closest('button'))buildProfileModal(person);
  }
 };
 card.addEventListener('pointerup',finishDrag);
 card.addEventListener('pointercancel',()=>{dragging=false;card.classList.remove('is-dragging');card.style.transform='';stampLike.style.opacity='0';stampPass.style.opacity='0';});

 const dock=make('div',undefined,'cx-swipe-dock');
 const passBtn=button('',()=>doPass(person,{cardEl:card}),dock);
 passBtn.className='cx-circle cx-circle-pass';passBtn.setAttribute('aria-label','Passar perfil');passBtn.title='Passar';
 passBtn.append(iconSvg('M18 6L6 18M6 6l12 12'));

 const favBtn=button('',()=>doFavorite(person,{btnEl:favBtn}),dock);
 favBtn.className='cx-circle cx-circle-fav'+(person.favorited?' is-on':'');
 favBtn.setAttribute('aria-label',person.favorited?'Remover dos favoritos':'Favoritar');favBtn.setAttribute('aria-pressed',String(!!person.favorited));favBtn.title='Favorito';
 favBtn.append(iconSvg('M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14 2 9.27l6.91-1.01z'));

 const likeBtn=button('',()=>doLike(person,true,{cardEl:card}),dock);
 likeBtn.className='cx-circle cx-circle-like'+(person.liked?' is-on':'');
 likeBtn.setAttribute('aria-label',person.liked?'Remover curtida':'Curtir perfil');likeBtn.setAttribute('aria-pressed',String(!!person.liked));likeBtn.title='Curtir';
 likeBtn.append(iconSvg('M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z'));

 const subDock=make('div',undefined,'cx-swipe-subdock');
 const msgBtn=button('Conversar',()=>openChatRequestDialog(person),subDock);
 msgBtn.className='opy-primary cx-sub-btn';
 const profBtn=button('Ver perfil completo',()=>buildProfileModal(person),subDock);
 profBtn.className='preview-secondary cx-sub-btn';

 stack.append(card);
 wrap.append(stack,dock,subDock);
 return wrap;
}

function buildGridCard(person){
 const card=make('article',undefined,'cx-grid-card');
 card.setAttribute('aria-label',person.name);

 const top=make('div',undefined,'cx-grid-photo');
 const photos=person.photos?.length?person.photos:(person.avatar?[{id:'av',url:person.avatar}]:[]);
 const gridSrc=photoSrcOf(photos[0]);
 if(gridSrc){
  const im=make('img');im.src=gridSrc;im.alt='Foto de '+person.name;im.loading='lazy';im.decoding='async';
  top.append(im);
 }else{
  const ph=make('div',undefined,'cx-photo-fallback');ph.append(avatarNode(person.name,'',88));top.append(ph);
 }
 const badges=make('div',undefined,'cx-card-badges');
 badges.append(make('span',`${person.affinityScore||0}%`,'cx-aff-pill'));
 if(person.distanceLabel)badges.append(make('span',person.distanceLabel,'cx-dist-pill'));
 else if(person.distanceKm!==null&&person.distanceKm!==undefined)badges.append(make('span',person.distanceKm<2?'Menos de 2 km':`~${person.distanceKm} km`,'cx-dist-pill'));
 if(person.traveling)badges.append(make('span','Viagem','cx-badge-travel'));
 top.append(badges);
 if(photos.length>1)top.append(make('span',`${photos.length} fotos`,'cx-photo-count'));
 top.onclick=()=>buildProfileModal(person);
 top.style.cursor='pointer';

 const body=make('div',undefined,'cx-grid-body');
 const headBtn=button('',()=>buildProfileModal(person),body);
 headBtn.className='cx-grid-name';
 const nm=make('strong',person.name);
 if(person.verified){const v=window.OpyVerifiedBadge?window.OpyVerifiedBadge('Conta verificada'):make('span','✓','opy-verified');v.title='Conta verificada';nm.append(' ',v);}
 headBtn.append(nm);
 if(person.likedMe)headBtn.append(make('span','Curtiu você','cx-badge-match'));

 const cityEl=make('p',person.city||'Cidade não exibida','cx-grid-city');
 body.append(cityEl);
 if(person.bio)body.append(make('p',person.bio,'cx-grid-bio'));

 const tags=make('div',undefined,'cx-tags');
 const commonSet=new Set(person.commonInterests||[]);
 for(const it of (person.interests||[]).slice(0,3))tags.append(make('span',it,'cx-tag'+(commonSet.has(it)?' is-common':'')));
 if(person.goals?.length&&tags.childNodes.length<3)tags.append(make('span',person.goals[0],'cx-tag is-goal'));
 if(tags.childNodes.length)body.append(tags);

 const mutualParts=[];
 if(person.mutualFriendsCount)mutualParts.push(plural(person.mutualFriendsCount,'amizade em comum','amizades em comum'));
 if(person.mutualCommunitiesCount)mutualParts.push(plural(person.mutualCommunitiesCount,'comunidade','comunidades'));
 if(person.sharedEvents?.length)mutualParts.push(plural(person.sharedEvents.length,'evento','eventos'));
 if(mutualParts.length)body.append(make('p',mutualParts.join(' · '),'cx-grid-mutual'));

 const foot=make('div',undefined,'cx-grid-foot');
 const likeBtn=button(person.liked?'♥ Curtido':'♥ Curtir',()=>doLike(person,undefined,{btnEl:likeBtn}),foot);
 likeBtn.className='cx-mini-btn'+(person.liked?' is-on':'');likeBtn.setAttribute('aria-pressed',String(!!person.liked));
 const flwBtn=button(person.following?'Seguindo':'Seguir',()=>doFollowPerson(person),foot);
 flwBtn.className='cx-mini-btn'+(person.following?' is-on':'');flwBtn.setAttribute('aria-pressed',String(!!person.following));
 const favBtn=button(person.favorited?'★':'☆',()=>doFavorite(person,{btnEl:favBtn}),foot);
 favBtn.className='cx-mini-btn cx-fav-btn'+(person.favorited?' is-on':'');favBtn.setAttribute('aria-label',person.favorited?'Remover favorito':'Favoritar');favBtn.setAttribute('aria-pressed',String(!!person.favorited));
 const msgBtn=button('Conversar',()=>openChatRequestDialog(person),foot);
 msgBtn.className='opy-primary cx-chat-mini';

 body.append(foot);
 card.append(top,body);
 return card;
}

function buildFilterSidebar(d){
 const aside=make('aside',undefined,'cx-filters'+(state.mobileFiltersOpen?' is-open':''));
 aside.setAttribute('aria-label','Filtros e preferências do Conexão');

 const head=make('div',undefined,'cx-filters-head');
 head.append(make('h2','Filtros'));
 if(isMobileViewport()){
  const closeF=button('Fechar',()=>{state.mobileFiltersOpen=false;renderConexao();},head);
  closeF.className='preview-secondary cx-mini-btn';
 }
 aside.append(head);

 const locCard=make('section',undefined,'cx-filter-box cx-geo-box');
 locCard.append(make('h3','Localização e proximidade'));
 const gs=d?.myGeoStatus||{};
 const geoCatalog=d?.geoCatalog||{countries:[{code:'BR',name:'Brasil'}],brStates:[],citiesByUf:{}};
 const radiusOptions=Array.isArray(d?.radiusOptions)&&d.radiusOptions.length?d.radiusOptions:[20,50,100,150,200];

 // Indicador de estado da localização (Tempo real / GPS / Manual / Desativada)
 const statusBadge=make('p',undefined,'cx-geo-status');
 const statusDot=make('span','','cx-geo-dot');
 let statusLabel='Localização desativada';
 if(d?.myPrefs?.travelMode?.active){
  statusDot.classList.add('is-travel');
  statusLabel=`Modo viagem: ${d.myPrefs.travelMode.city}${d.myPrefs.travelMode.uf?', '+d.myPrefs.travelMode.uf:''}`;
 }else if(state.geo.liveActive){
  statusDot.classList.add('is-live');
  statusLabel='Tempo real ativo'+(gs.label?' · '+gs.label:' (GPS aproximado)');
 }else if(gs.hasGps){
  statusDot.classList.add('is-gps');
  statusLabel='GPS aproximado ativo'+(gs.label?' · '+gs.label:'');
 }else if(gs.source==='manual'&&gs.label){
  statusDot.classList.add('is-manual');
  statusLabel='Localização manual · '+gs.label;
 }else if(d?.myLocation){
  statusDot.classList.add('is-manual');
  statusLabel=d.myLocation;
 }
 statusBadge.append(statusDot,make('span',statusLabel));
 locCard.append(statusBadge);

 if(state.geo.errorMsg){
  locCard.append(make('p',state.geo.errorMsg,'cx-geo-alert'));
 }

 // Botões de controle explícito da geolocalização gratuita (HTML5 Geolocation API + watchPosition)
 const geoActs=make('div',undefined,'cx-geo-acts');
 const geoBtnLabel=state.geo.busy
  ?'Consultando GPS…'
  :(state.geo.liveActive?'Atualizar localização agora':'Ativar localização em tempo real');
 const geoBtn=button(geoBtnLabel,()=>detectGeolocation({enableLive:true}),geoActs);
 geoBtn.className='opy-primary cx-full-btn';
 geoBtn.disabled=!!state.geo.busy;
 if(state.geo.liveActive||gs.hasGps){
  const offBtn=button('Desativar localização',()=>disableGeolocation({clearManual:false}),geoActs);
  offBtn.className='preview-secondary cx-full-btn';
 }
 locCard.append(geoActs);

 // Chips rápidos de distância (20, 50, 100, 150, 200 km) + controle deslizante sincronizado
 const radHeader=make('div',undefined,'cx-rad-head');
 const radSpan=make('span',`Raio de busca: ${state.filters.radiusKm} km`);
 radHeader.append(radSpan);
 locCard.append(radHeader);

 const presetRow=make('div',undefined,'cx-radius-presets');
 presetRow.setAttribute('role','group');
 presetRow.setAttribute('aria-label','Opções rápidas de distância em quilômetros');
 const radLabel=make('label',undefined,'cx-range-label');
 const radInp=make('input');
 radInp.type='range';radInp.min='20';radInp.max='200';radInp.step='10';
 radInp.value=String(state.filters.radiusKm);
 radInp.setAttribute('aria-label','Ajustar raio de alcance entre 20 e 200 km');

 const syncRadiusUi=kmVal=>{
  radSpan.textContent=`Raio de busca: ${kmVal} km`;
  radInp.value=String(kmVal);
  presetRow.querySelectorAll('.cx-rad-chip').forEach(btn=>{
   btn.setAttribute('aria-pressed',String(Number(btn.dataset.km)===Number(kmVal)));
  });
  const topSmall=$('#conexao-app .cx-loc-pill small');
  if(topSmall&&state.data){
   topSmall.textContent=state.data.myPrefs?.travelMode?.active
    ?`${state.data.myPrefs.travelMode.city} (Viagem · ${kmVal} km)`
    :`${state.data.myLocation||'Brasil'} · ${kmVal} km`;
  }
 };

 for(const km of radiusOptions){
  const pb=button(`${km} km`,()=>{
   state.filters.radiusKm=km;
   state.filtersInitialized=true;
   if(gs.hasCoords&&state.filters.sort==='affinity')state.filters.sort='distance';
   syncRadiusUi(km);
   fetchDiscovery(true,{preserveFilters:true});
  },presetRow);
  pb.className='pg-chip cx-rad-chip';
  pb.dataset.km=String(km);
  pb.setAttribute('aria-pressed',String(Number(state.filters.radiusKm)===km));
 }
 locCard.append(presetRow);

 radInp.oninput=()=>{
  const v=Number(radInp.value);
  state.filters.radiusKm=v;
  state.filtersInitialized=true;
  syncRadiusUi(v);
 };
 radInp.onchange=()=>fetchDiscovery(true,{preserveFilters:true});
 radLabel.append(radInp);
 locCard.append(radLabel);

 const proxWrap=make('label',undefined,'cx-check-row');
 const proxChk=make('input');proxChk.type='checkbox';proxChk.checked=!!state.filters.proximityOnly;
 proxChk.onchange=()=>{
  state.filters.proximityOnly=proxChk.checked;
  if(proxChk.checked)state.filters.sort='distance';
  fetchDiscovery(true,{preserveFilters:true});
 };
 proxWrap.append(proxChk,make('span','Mostrar somente pessoas próximas neste raio'));
 locCard.append(proxWrap);

 // Alternativa quando o GPS não está disponível: Localização manual (País / Estado / Cidade)
 const manualDetails=make('details',undefined,'cx-manual-box');
 manualDetails.open=!!(state.geo.manualOpen||(!gs.hasGps&&!state.geo.liveActive));
 manualDetails.ontoggle=()=>{state.geo.manualOpen=manualDetails.open;};
 manualDetails.append(make('summary','Definir minha localização manual (sem GPS)'));
 const mForm=make('form',undefined,'cx-manual-form');
 const mCountrySel=make('select');mCountrySel.setAttribute('aria-label','País da localização manual');
 for(const c of geoCatalog.countries)mCountrySel.append(new Option(c.name,c.code));
 mCountrySel.value=gs.country||'BR';

 const mStateWrap=make('div',undefined,'cx-manual-state-wrap');
 const mUfSel=make('select');mUfSel.setAttribute('aria-label','Estado (UF)');
 mUfSel.append(new Option('Selecione o estado (UF)',''));
 for(const st of geoCatalog.brStates)mUfSel.append(new Option(`${st.name} (${st.uf})`,st.uf));
 mUfSel.value=gs.uf||'';

 const mStateTxt=make('input');mStateTxt.type='text';mStateTxt.maxLength=40;mStateTxt.placeholder='Estado / Região';mStateTxt.value=gs.uf||'';mStateTxt.setAttribute('aria-label','Estado ou região');

 const mCityListId='cx-cities-datalist';
 let mDataList=document.getElementById(mCityListId);
 if(!mDataList){mDataList=make('datalist');mDataList.id=mCityListId;document.body.append(mDataList);}
 const fillCitiesDatalist=uf=>{
  mDataList.replaceChildren();
  const list=uf&&geoCatalog.citiesByUf?.[uf]?geoCatalog.citiesByUf[uf]:Object.values(geoCatalog.citiesByUf||{}).flat();
  for(const cname of list){const o=document.createElement('option');o.value=cname;mDataList.append(o);}
 };
 const syncManualStateInput=()=>{
  const isBr=mCountrySel.value==='BR';
  mStateWrap.replaceChildren(isBr?mUfSel:mStateTxt);
  fillCitiesDatalist(isBr?mUfSel.value:'');
 };
 mCountrySel.onchange=syncManualStateInput;
 mUfSel.onchange=()=>fillCitiesDatalist(mUfSel.value);
 syncManualStateInput();

 const mCityInp=make('input');mCityInp.type='text';mCityInp.maxLength=80;mCityInp.placeholder='Cidade ou município (ex.: Manaus)';
 mCityInp.value=gs.city||'';mCityInp.setAttribute('list',mCityListId);mCityInp.setAttribute('aria-label','Cidade manual');

 const mSaveBtn=make('button','Salvar localização manual','preview-secondary cx-full-btn');mSaveBtn.type='submit';
 mForm.onsubmit=async e=>{
  e.preventDefault();
  mSaveBtn.disabled=true;
  try{
   const ufVal=mCountrySel.value==='BR'?mUfSel.value:mStateTxt.value.trim();
   await saveManualLocation(mCountrySel.value,ufVal,mCityInp.value);
  }finally{mSaveBtn.disabled=false;}
 };
 mForm.append(mCountrySel,mStateWrap,mCityInp,mSaveBtn);
 manualDetails.append(mForm);
 locCard.append(manualDetails);

 // Filtros de busca geográfica (Estado e Cidade) para pesquisar pessoas em qualquer localidade
 const geoFilterRow=make('div',undefined,'cx-geo-search-row');
 const fUfSel=make('select');fUfSel.setAttribute('aria-label','Filtrar perfis por estado');
 fUfSel.append(new Option('Todos os estados',''));
 for(const st of geoCatalog.brStates)fUfSel.append(new Option(`${st.uf} — ${st.name}`,st.uf));
 fUfSel.value=state.filters.uf;
 fUfSel.onchange=()=>{state.filters.uf=fUfSel.value;fetchDiscovery(true,{preserveFilters:true});};

 const cityInp=make('input');
 cityInp.type='search';cityInp.placeholder='Pesquisar por cidade (ex.: Manaus)';cityInp.value=state.filters.city;
 cityInp.setAttribute('aria-label','Filtrar por cidade');
 const triggerCitySearch=immediate=>{
  clearTimeout(state.cityDebounce);
  const run=()=>{
   const nextCity=cityInp.value.trim();
   if(nextCity===state.filters.city&&!immediate)return;
   state.filters.city=nextCity;
   fetchDiscovery(true,{preserveFilters:true});
  };
  if(immediate)run();
  else state.cityDebounce=setTimeout(run,320);
 };
 cityInp.oninput=()=>triggerCitySearch(false);
 cityInp.onsearch=()=>triggerCitySearch(true);
 cityInp.onchange=()=>triggerCitySearch(true);
 cityInp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();triggerCitySearch(true);}};
 geoFilterRow.append(fUfSel,cityInp);
 locCard.append(geoFilterRow);

 locCard.append(make('p',`Privacidade (LGPD): coordenadas exatas nunca são exibidas. Dados de GPS expiram em até ${gs.retentionDays||30} dias.`,'cx-geo-privacy-note'));
 const travelLink=make('a','Configurar modo viagem e privacidade','cx-inline-link');
 travelLink.href='/configuracoes/#conexao-prefs';
 locCard.append(travelLink);
 aside.append(locCard);

 const prefCard=make('section',undefined,'cx-filter-box');
 prefCard.append(make('h3','Interesses e objetivos'));
 const intSel=make('select');
 intSel.setAttribute('aria-label','Filtrar por interesse');
 intSel.append(new Option('Todos os interesses',''));
 for(const it of (d?.catalog?.interests||[]))intSel.append(new Option(it,it));
 intSel.value=state.filters.interest;
 intSel.onchange=()=>{state.filters.interest=intSel.value;fetchDiscovery(true,{preserveFilters:true});};

 const goalSel=make('select');
 goalSel.setAttribute('aria-label','Filtrar por objetivo');
 goalSel.append(new Option('Todos os objetivos',''));
 for(const g of (d?.catalog?.goals||[]))goalSel.append(new Option(g,g));
 goalSel.value=state.filters.goal;
 goalSel.onchange=()=>{state.filters.goal=goalSel.value;fetchDiscovery(true,{preserveFilters:true});};

 const evSel=make('select');
 evSel.setAttribute('aria-label','Filtrar por evento');
 evSel.append(new Option('Qualquer evento',''));
 for(const ev of (d?.events||[]))evSel.append(new Option(`${ev.title} (${ev.participantsCount})`,ev.id));
 evSel.value=state.filters.eventId;
 evSel.onchange=()=>{state.filters.eventId=evSel.value;fetchDiscovery(true,{preserveFilters:true});};

 const availWrap=make('label',undefined,'cx-check-row');
 const availChk=make('input');availChk.type='checkbox';availChk.checked=state.filters.availableOnly;
 availChk.onchange=()=>{state.filters.availableOnly=availChk.checked;fetchDiscovery(true,{preserveFilters:true});};
 availWrap.append(availChk,make('span','Disponível para encontros e eventos'));

 prefCard.append(intSel,goalSel,evSel,availWrap);

 const clearBtn=button('Limpar filtros',()=>{
  clearTimeout(state.cityDebounce);
  state.filters.interest='';state.filters.goal='';state.filters.country='';state.filters.uf='';state.filters.city='';state.filters.eventId='';
  state.filters.availableOnly=false;state.filters.proximityOnly=false;state.filters.sort='affinity';
  state.filters.radiusKm=d?.myPrefs?.defaultRadiusKm||50;state.filtersInitialized=true;
  fetchDiscovery(true);
 },prefCard);
 clearBtn.className='preview-secondary cx-full-btn';
 aside.append(prefCard);

 if(d?.myPrefs){
  const partCard=make('section',undefined,'cx-filter-box');
  const partWrap=make('label',undefined,'cx-check-row');
  const partChk=make('input');partChk.type='checkbox';partChk.checked=!!d.myPrefs.participate;
  partChk.onchange=async()=>{
   try{
    await api({action:'conexao_prefs_save',participate:partChk.checked});
    toast(partChk.checked?'Seu perfil voltou a aparecer no Conexão.':'Você pausou sua aparição no Conexão.');
    fetchDiscovery(false);
   }catch(e){partChk.checked=!partChk.checked;showError(e.message);}
  };
  partWrap.append(partChk,make('span','Aparecer na descoberta do Conexão'));
  partCard.append(partWrap);
  aside.append(partCard);
 }

 return aside;
}

function buildMainSection(d,mobile,people){
 const main=make('section',undefined,'cx-main');
 const bar=make('div',undefined,'cx-main-bar');
 if(!mobile){
  const titleBox=make('div',undefined,'cx-title-box');
  titleBox.append(make('h1','Conexão'),make('p',`${d.totalAvailable||0} ${(d.totalAvailable||0)===1?'perfil disponível':'perfis disponíveis'} neste recorte`,'area-note'));
  bar.append(titleBox);
 }

 const controls=make('div',undefined,'cx-controls');
 const tabRow=make('div',undefined,'cx-tab-row');
 const favCount=(d.favorites||[]).length;
 const likeCount=d.likesReceivedCount||0;
 for(const [tk,tLabel] of [['discover','Descobrir'],['favorites',`Favoritos (${favCount})`],['likes',`Curtidas (${likeCount})`]]){
  const tb=button(tLabel,()=>{state.viewTab=tk;fetchDiscovery(true,{preserveFilters:true});},tabRow);
  tb.className='pg-chip';tb.setAttribute('aria-pressed',String(state.viewTab===tk));
 }
 controls.append(tabRow);

 if(!mobile){
  const rightCtrl=make('div',undefined,'cx-right-ctrl');
  if(state.viewTab==='discover'){
   const modeRow=make('div',undefined,'cx-mode-switch');
   const gBtn=button('Grade',()=>{state.desktopMode='grid';renderMainOnly();},modeRow);
   gBtn.className='pg-chip';gBtn.setAttribute('aria-pressed',String(state.desktopMode==='grid'));
   const cBtn=button('Cartões',()=>{state.desktopMode='cards';renderMainOnly();},modeRow);
   cBtn.className='pg-chip';cBtn.setAttribute('aria-pressed',String(state.desktopMode==='cards'));
   rightCtrl.append(modeRow);
  }
  const sortSel=make('select');
  sortSel.setAttribute('aria-label','Ordenar resultados');
  for(const [sk,sl] of [['affinity','Maior afinidade'],['distance','Mais próximos'],['mutual','Conexões em comum'],['recent','Mais recentes']]){
   sortSel.append(new Option(sl,sk));
  }
  sortSel.value=state.filters.sort;
  sortSel.onchange=()=>{state.filters.sort=sortSel.value;fetchDiscovery(true,{preserveFilters:true});};
  rightCtrl.append(sortSel);
  controls.append(rightCtrl);
 }
 bar.append(controls);
 main.append(bar);

 if(d.myPrefs&&!d.myPrefs.participate&&state.viewTab==='discover'){
  const notice=make('div',undefined,'cx-notice');
  notice.append(make('p','Sua participação no Conexão está pausada. Ative em Filtros ou Configurações para ser descoberto(a) por outras pessoas.'));
  main.append(notice);
 }

 if(!people.length){
  const emptyActions=[];
  if(state.viewTab==='discover'&&(d.passedCount||0)>0){
   emptyActions.push(['Rever perfis passados',async()=>{await api({action:'conexao_reset_passes'});fetchDiscovery(true);}]);
  }
  if(state.filters.interest||state.filters.goal||state.filters.country||state.filters.uf||state.filters.city||state.filters.eventId||state.filters.availableOnly||state.filters.proximityOnly||Number(state.filters.radiusKm)!==Number(d?.myPrefs?.defaultRadiusKm||50)){
   emptyActions.push(['Limpar filtros',()=>{clearTimeout(state.cityDebounce);state.filters.interest='';state.filters.goal='';state.filters.country='';state.filters.uf='';state.filters.city='';state.filters.eventId='';state.filters.availableOnly=false;state.filters.proximityOnly=false;state.filters.sort='affinity';state.filters.radiusKm=d?.myPrefs?.defaultRadiusKm||50;state.filtersInitialized=true;fetchDiscovery(true);}]);
  }
  const emptyMsg=state.viewTab==='favorites'
   ?'Você ainda não adicionou ninguém aos favoritos privados.'
   :state.viewTab==='likes'
    ?'Quando alguém curtir seu perfil no Conexão, ela aparece aqui e no Maracá.'
    :'Não há novos perfis neste recorte de distância e filtros.';
  main.append(emptyState('Nenhum perfil neste recorte',emptyMsg,emptyActions));
 }else if(mobile||(state.viewTab==='discover'&&state.desktopMode==='cards')){
  const slot=make('div',undefined,'cx-deck-slot');
  slot.id='cx-deck-slot';
  paintDeckSlot(slot,people,mobile);
  main.append(slot);
 }else{
  const grid=make('div',undefined,'cx-grid');
  for(const p of people)grid.append(buildGridCard(p));
  main.append(grid);
 }
 return main;
}

function renderMainOnly(){
 const d=state.data;
 const oldMain=$('#conexao-app .cx-main');
 if(!d||!oldMain){renderConexao();return;}
 const mobile=isMobileViewport();
 const people=d.profiles||[];
 const topSmall=$('#conexao-app .cx-loc-pill small');
 if(topSmall){
  topSmall.textContent=d.myPrefs?.travelMode?.active
   ?`${d.myPrefs.travelMode.city} (Viagem · ${state.filters.radiusKm} km)`
   :`${d.myLocation||'Brasil'} · ${state.filters.radiusKm} km`;
 }
 oldMain.replaceWith(buildMainSection(d,mobile,people));
 preloadUpcoming(people,state.deckIdx);
}

function renderConexao(){
 const root=$('#conexao-app');
 if(!root||!state.data)return;
 const d=state.data;
 const mobile=isMobileViewport();
 const people=d.profiles||[];

 const page=make('div',undefined,'cx-shell');

 // Versão Mobile: Barra de localização + Stories no topo + Cartões com deslize lateral (§14.1 A).
 if(mobile){
  const mHead=make('div',undefined,'cx-mobile-top');
  const locText=d.myPrefs?.travelMode?.active
   ?`${d.myPrefs.travelMode.city} (Viagem · ${state.filters.radiusKm} km)`
   :`${d.myLocation||'Brasil'} · ${state.filters.radiusKm} km`;
  const locPill=make('div',undefined,'cx-loc-pill');
  locPill.append(make('strong','Conexão'),make('small',locText));
  const fBtn=button('Filtros',()=>{state.mobileFiltersOpen=!state.mobileFiltersOpen;renderConexao();},mHead);
  fBtn.className='preview-secondary cx-mini-btn';fBtn.setAttribute('aria-expanded',String(state.mobileFiltersOpen));
  mHead.prepend(locPill);
  page.append(mHead);

  if(state.mobileFiltersOpen)page.append(buildFilterSidebar(d));
  page.append(buildStoriesStrip());
 }

 const layout=make('div',undefined,'cx-layout'+(mobile?' is-mobile':''));
 if(!mobile)layout.append(buildFilterSidebar(d));
 layout.append(buildMainSection(d,mobile,people));
 page.append(layout);
 root.replaceChildren(page);
 preloadUpcoming(people,state.deckIdx);
}

function paintDeckSlot(slot,people,mobile){
 if(!people.length){renderConexao();return;}
 const idx=Math.max(0,Math.min(state.deckIdx,people.length-1));
 const current=people[idx];
 const nextPerson=people.length>1?people[(idx+1)%people.length]:null;
 const nodes=[buildSwipeCard(current,nextPerson)];
 if(!mobile&&people.length>1){
  const kHint=make('p',`Cartão ${idx+1} de ${people.length} · Use as setas ← passar / → curtir ou arraste com o mouse`,'cx-key-hint');
  const navRow=make('div',undefined,'cx-deck-nav');
  const prevBtn=button('← Anterior',()=>{state.deckIdx=(idx-1+people.length)%people.length;renderDeckOrPage();},navRow);prevBtn.className='preview-secondary';
  const nextBtn=button('Próximo →',()=>{state.deckIdx=(idx+1)%people.length;renderDeckOrPage();},navRow);nextBtn.className='preview-secondary';
  nodes.push(kHint,navRow);
 }
 slot.replaceChildren(...nodes);
 preloadUpcoming(people,idx);
}

function renderDeckOrPage(){
 const slot=$('#cx-deck-slot');
 const d=state.data;
 if(slot&&d&&isDeckMode()){
  const people=d.profiles||[];
  const cntEl=$('#conexao-app .cx-title-box .area-note');
  if(cntEl)cntEl.textContent=`${d.totalAvailable||people.length} ${(d.totalAvailable||people.length)===1?'perfil disponível':'perfis disponíveis'} neste recorte`;
  paintDeckSlot(slot,people,isMobileViewport());
  return;
 }
 renderConexao();
}

// Navegação por teclado para o modo alternativo Cartões no computador (§14.1 C).
document.addEventListener('keydown',e=>{
 const root=$('#conexao-app');
 if(!root||!state.data||state.viewTab!=='discover'||state.desktopMode!=='cards'||isMobileViewport())return;
 if(document.querySelector('dialog[open]')||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||''))return;
 const current=(state.data.profiles||[])[state.deckIdx];
 if(!current)return;
 const cardEl=document.querySelector('#cx-deck-slot .cx-swipe-card');
 if(e.key==='ArrowLeft'){e.preventDefault();doPass(current,{cardEl});}
 else if(e.key==='ArrowRight'){e.preventDefault();doLike(current,true,{cardEl});}
 else if(e.key.toLowerCase()==='f'){e.preventDefault();doFavorite(current,{btnEl:cardEl?.querySelector('.cx-fav-btn')||null});}
});

async function toggleParticipateFromProfile(nextVal){
 try{
  await change({action:'conexao_prefs_save',participate:nextVal});
  toast(nextVal?'Você agora participa do Conexão e suas fotos de perfil aparecem nas descobertas.':'Participação no Conexão desativada. Seu perfil não aparece mais nas descobertas.');
 }catch(e){showError(e.message);}
}

async function uploadSingleProfilePhoto(file){
 if(!file)return;
 const f=await shrinkPhoto(file);
 const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('Erro ao ler imagem.'));r.readAsDataURL(f);});
 await change({action:'profile_photo_add',media:{name:f.name,data}});
 toast('Fotografia adicionada ao perfil e ao Conexão.');
}

// Helper: Galeria de até 3 fotografias no modal Editar Perfil (/conta/).
async function renderProfilePhotosManager(slot){
 if(!slot)return;
 slot.replaceChildren(make('p','Carregando fotografias do perfil…','area-note'));
 try{
  const acc=await apiGet({view:'account'});
  const photos=acc?.profilePhotos||[];
  const box=make('div',undefined,'pf-photo-mgr');
  const head=make('div',undefined,'pf-photo-mgr-head');
  head.append(make('strong',`Fotografias do perfil (${photos.length}/3)`),make('small','Essas até 3 fotos são exibidas no seu perfil e no módulo Conexão.'));
  box.append(head);

  const list=make('div',undefined,'pf-photo-mgr-grid');
  for(const ph of photos){
   const item=make('div',undefined,'pf-photo-mgr-item');
   const im=make('img');im.src=ph.url;im.alt='Fotografia do perfil';
   item.append(im);
   const acts=make('div',undefined,'pf-photo-mgr-acts');
   if(ph.primary){
    acts.append(make('span','Principal','cx-aff-pill'));
   }else{
    const setBtn=button('Definir principal',async()=>{
     try{await change({action:'profile_photo_set_primary',photoId:ph.id});toast('Fotografia principal atualizada.');renderProfilePhotosManager(slot);}catch(e){showError(e.message);}
    },acts);
    setBtn.className='preview-secondary cx-mini-btn';
   }
   const rmBtn=button('Remover',async()=>{
    try{await change({action:'profile_photo_remove',photoId:ph.id});toast('Fotografia removida.');renderProfilePhotosManager(slot);}catch(e){showError(e.message);}
   },acts);
   rmBtn.className='preview-secondary cx-mini-btn cx-danger-btn';
   item.append(acts);
   list.append(item);
  }
  box.append(list);

  if(photos.length<3){
   const lab=make('label','+ Adicionar fotografia ('+(3-photos.length)+' restante'+(3-photos.length===1?'':'s')+')','preview-secondary pf-photo-add-lbl');
   const inp=make('input');inp.type='file';inp.accept='image/png,image/jpeg,image/webp';inp.hidden=true;
   inp.onchange=async()=>{
    let f=inp.files[0];inp.value='';
    if(!f)return;
    try{await uploadSingleProfilePhoto(f);renderProfilePhotosManager(slot);}catch(e){showError(e.message);}
   };
   lab.append(inp);
   box.append(lab);
  }
  slot.replaceChildren(box);
 }catch(e){
  slot.replaceChildren(make('p',e.message,'area-note'));
 }
}

// Helper: Botões no topo de /conta/ e /perfil/
function renderProfileActions(person,own,actions){
 if(!actions)return;
 if(own){
  const participating=person.conexao?.participate!==false;
  const partBtn=button(participating?'Conexão: Ativo':'Ativar Conexão',async()=>{
   partBtn.disabled=true;
   try{await toggleParticipateFromProfile(!participating);}finally{partBtn.disabled=false;}
  },actions);
  partBtn.className=(participating?'pf-pill pf-pill-green':'pf-pill pf-pill-line')+' cx-part-toggle';
  partBtn.setAttribute('aria-pressed',String(participating));
  partBtn.title=participating?'Seu perfil aparece no Conexão. Toque para pausar sua participação.':'Toque para participar do módulo Conexão.';
  const cxLink=make('a','Conexão','pf-pill pf-pill-line');
  cxLink.href='/conexao/';
  cxLink.title='Abrir Conexão';
  actions.append(cxLink);
 }else if(person.key?.startsWith('id:')){
  const likeB=button(person.isLiked?'Curtido ♥':'Conexão ♥',async()=>{
   try{
    const r=await api({action:'conexao_like',targetKey:person.key,like:!person.isLiked});
    person.isLiked=!!r.liked;
    likeB.textContent=person.isLiked?'Curtido ♥':'Conexão ♥';
    likeB.setAttribute('aria-pressed',String(person.isLiked));
    toast(person.isLiked?'Você curtiu '+person.name+' no Conexão.':'Curtida removida.');
   }catch(e){showError(e.message);}
  },actions);
  likeB.className='pf-pill pf-pill-line';likeB.title='Curtir no Conexão';likeB.setAttribute('aria-pressed',String(!!person.isLiked));

  const favB=button(person.isFavorite?'★ Salvo':'★',async()=>{
   try{
    const r=await api({action:'conexao_favorite',targetKey:person.key,favorited:!person.isFavorite});
    person.isFavorite=!!r.favorited;
    favB.textContent=person.isFavorite?'★ Salvo':'★';
    favB.setAttribute('aria-label',person.isFavorite?'Favoritado':'Favoritar');
    favB.title=person.isFavorite?'Favoritado nos seus favoritos privados':'Favoritar';
    favB.setAttribute('aria-pressed',String(person.isFavorite));
    toast(person.isFavorite?'Salvo nos seus favoritos privados.':'Removido dos favoritos.');
   }catch(e){showError(e.message);}
  },actions);
  favB.className='pf-pill pf-pill-line';favB.setAttribute('aria-label',person.isFavorite?'Favoritado':'Favoritar');favB.title=person.isFavorite?'Favoritado':'Favoritar';favB.setAttribute('aria-pressed',String(!!person.isFavorite));
 }
}

// Helper: Cartões na lateral de /conta/ e /perfil/ (galeria 3 fotos + participação no Conexão + interesses/cidade/visitas)
function renderProfileSide(side,person,own,facts){
 const cx=person.conexao||{};
 if(facts){
  if(person.location)facts.append(make('li',`Cidade: ${person.location}${cx.traveling?' (em viagem)':''}`));
  if(typeof person.profileVisits==='number')facts.append(make('li',`Visitas ao perfil: ${person.profileVisits}`));
 }
 if(!side)return;
 const photos=person.photos||person.profilePhotos||[];
 if(own||photos.length){
  const gCard=make('section',undefined,'pf-card');
  const h=make('div',undefined,'pf-card-head');
  h.append(make('h2',own?`Fotos do perfil e do Conexão (${photos.length}/3)`:`Fotos do perfil (${photos.length}/3)`));
  gCard.append(h);
  if(own){
   gCard.append(make('p','Essas até 3 fotos são exibidas no seu perfil e no módulo Conexão.','pf-empty'));
   const slots=make('div',undefined,'pf-3slots');
   for(let i=0;i<3;i++){
    const ph=photos[i];
    if(ph){
     const slotEl=make('div',undefined,'pf-slot');
     const imgBtn=button('',()=>openLightbox?.(ph.url,'Fotografia de '+person.name),slotEl);
     imgBtn.className='pf-slot-img';
     const im=make('img');im.src=ph.url;im.alt='Fotografia '+(i+1)+' de '+person.name;
     imgBtn.append(im);
     const bar=make('div',undefined,'pf-slot-bar');
     if(ph.primary){
      bar.append(make('span','Principal','pf-slot-tag'));
     }else{
      const primB=button('Principal',async()=>{
       primB.disabled=true;
       try{await change({action:'profile_photo_set_primary',photoId:ph.id});toast('Fotografia principal atualizada.');}catch(e){showError(e.message);primB.disabled=false;}
      },bar);
      primB.className='pf-slot-btn';
     }
     const rmB=button('✕',async()=>{
      rmB.disabled=true;
      try{await change({action:'profile_photo_remove',photoId:ph.id});toast('Fotografia removida.');}catch(e){showError(e.message);rmB.disabled=false;}
     },bar);
     rmB.className='pf-slot-rm';rmB.setAttribute('aria-label','Remover fotografia '+(i+1));
     slotEl.append(bar);
     slots.append(slotEl);
    }else{
     const addLab=make('label',undefined,'pf-slot pf-slot-add');
     addLab.append(make('span',`+ Foto ${i+1}`));
     const inp=make('input');inp.type='file';inp.accept='image/png,image/jpeg,image/webp';inp.hidden=true;
     inp.onchange=async()=>{
      const f=inp.files[0];inp.value='';
      if(!f)return;
      try{await uploadSingleProfilePhoto(f);}catch(e){showError(e.message);}
     };
     addLab.append(inp);
     slots.append(addLab);
    }
   }
   gCard.append(slots);
  }else{
   const strip=make('div',undefined,'pf-3photos');
   for(const ph of photos){
    const b=button('',()=>openLightbox?.(ph.url,'Fotografia de '+person.name),strip);
    b.className='pf-3photo-btn';
    const im=make('img');im.src=ph.url;im.alt='Foto de '+person.name;
    b.append(im);
   }
   gCard.append(strip);
  }
  side.append(gCard);
 }

 const interests=cx.interests||person.interests||[];
 const goals=cx.goals||person.goals||[];
 if(own||interests.length||goals.length||cx.traveling){
  const cxCard=make('section',undefined,'pf-card');
  const ch=make('div',undefined,'pf-card-head');
  ch.append(make('h2','Conexão'));
  if(own){const cfg=make('a','Interesses e modo viagem','pf-link');cfg.href='/configuracoes/#conexao-prefs';ch.append(cfg);}
  cxCard.append(ch);
  if(own){
   const participating=cx.participate!==false;
   const sw=make('label',undefined,'set-switch pf-cx-switch');
   const chk=make('input');chk.type='checkbox';chk.checked=participating;
   chk.onchange=async()=>{
    chk.disabled=true;
    try{await toggleParticipateFromProfile(chk.checked);}
    catch{chk.checked=participating;}
    finally{chk.disabled=false;}
   };
   const txt=make('span');
   txt.append(make('strong','Participar do Conexão'),make('small',participating?'Ativo: seu perfil e até 3 fotos aparecem no Conexão.':'Pausado: seu perfil está oculto na descoberta do Conexão.'));
   sw.append(chk,txt);
   cxCard.append(sw);
  }
  if(cx.traveling&&person.location){
   cxCard.append(make('p',`Em viagem por ${person.location}`,'cx-travel-note'));
  }
  if(interests.length){
   const t=make('div',undefined,'cx-tags');
   for(const it of interests)t.append(make('span',it,'cx-tag'));
   cxCard.append(t);
  }
  if(goals.length){
   const gt=make('div',undefined,'cx-tags');
   for(const g of goals)gt.append(make('span',g,'cx-tag is-goal'));
   cxCard.append(gt);
  }
  if(own&&!interests.length&&!goals.length){
   cxCard.append(make('p','Defina interesses, objetivos e cidade em Configurações para descobrir pessoas com afinidade.','pf-empty'));
  }
  side.append(cxCard);
 }
}

// Helper: Blocos do Conexão dentro de /configuracoes/
function renderSettingsBlocks(page,d,helpers){
 const{card,accountChange,showError,toast,openProfile}=helpers;
 const prefs=d.conexao||{};
 const cat=d.conexaoCatalog||{interests:[],goals:[]};

 // 1. Conexão, Interesses, Objetivos e Modo Viagem
 const cxCard=card('Conexão e descoberta de pessoas','Defina se você aparece no Conexão, sua cidade principal, interesses e modo viagem.','conexao-prefs');
 const form=make('form',undefined,'cx-set-form');
 const partRow=make('label',undefined,'set-switch');
 const partChk=make('input');partChk.type='checkbox';partChk.checked=prefs.participate!==false;
 const pTxt=make('span');pTxt.append(make('strong','Participar da descoberta no Conexão'),make('small','Seu perfil pode ser encontrado por distância, cidade e afinidade.'));
 partRow.append(partChk,pTxt);

 const availRow=make('label',undefined,'set-switch');
 const availChk=make('input');availChk.type='checkbox';availChk.checked=prefs.availableForEvents!==false;
 const aTxt=make('span');aTxt.append(make('strong','Disponível para encontros e eventos'),make('small','Integra eventos públicos em que você confirmou presença.'));
 availRow.append(availChk,aTxt);

 const cityGrid=make('div',undefined,'cx-set-2col');
 const cityInp=make('input');cityInp.value=d.city||'';cityInp.placeholder='Cidade principal (ex.: São Paulo)';cityInp.maxLength=80;
 const ufInp=make('input');ufInp.value=d.uf||'';ufInp.placeholder='UF';ufInp.maxLength=3;
 const cityL=make('label','Cidade principal do perfil');cityL.append(cityInp);
 const ufL=make('label','UF');ufL.append(ufInp);
 cityGrid.append(cityL,ufL);

 const radL=make('label',`Raio padrão na descoberta: ${prefs.defaultRadiusKm||50} km`);
 const radInp=make('input');radInp.type='range';radInp.min='20';radInp.max='200';radInp.step='10';radInp.value=String(prefs.defaultRadiusKm||50);
 radInp.oninput=()=>{radL.firstChild.textContent=`Raio padrão na descoberta: ${radInp.value} km`;};
 radL.append(radInp);

 const intSet=new Set(prefs.interests||[]);
 const intBox=make('fieldset',undefined,'cx-set-picks');
 intBox.append(make('legend','Interesses (até 12)'));
 const intChks=[];
 for(const it of cat.interests){
  const lb=make('label',undefined,'cx-set-chip');
  const ch=make('input');ch.type='checkbox';ch.value=it;ch.checked=intSet.has(it);
  intChks.push(ch);lb.append(ch,make('span',it));intBox.append(lb);
 }

 const goalSet=new Set(prefs.goals||[]);
 const goalBox=make('fieldset',undefined,'cx-set-picks');
 goalBox.append(make('legend','Objetivos no Conexão (até 8)'));
 const goalChks=[];
 for(const g of cat.goals){
  const lb=make('label',undefined,'cx-set-chip');
  const ch=make('input');ch.type='checkbox';ch.value=g;ch.checked=goalSet.has(g);
  goalChks.push(ch);lb.append(ch,make('span',g));goalBox.append(lb);
 }

 const tm=prefs.travelMode||{};
 const tmBox=make('fieldset',undefined,'cx-travel-box');
 tmBox.append(make('legend','Modo viagem (temporário — não altera sua cidade principal)'));
 const tmRow=make('label',undefined,'set-switch');
 const tmChk=make('input');tmChk.type='checkbox';tmChk.checked=!!tm.configuredActive;
 const tmTxt=make('span');tmTxt.append(make('strong','Ativar Modo Viagem'),make('small','Aparece para pessoas na cidade de destino durante as datas escolhidas.'));
 tmRow.append(tmChk,tmTxt);
 const tmGrid=make('div',undefined,'cx-set-2col');
 const tmCity=make('input');tmCity.value=tm.city||'';tmCity.placeholder='Cidade de destino';tmCity.maxLength=80;
 const tmUf=make('input');tmUf.value=tm.uf||'';tmUf.placeholder='UF';tmUf.maxLength=3;
 const tmStart=make('input');tmStart.type='date';tmStart.value=tm.startDate||'';
 const tmEnd=make('input');tmEnd.type='date';tmEnd.value=tm.endDate||'';
 const l1=make('label','Destino');l1.append(tmCity);
 const l2=make('label','UF destino');l2.append(tmUf);
 const l3=make('label','Início');l3.append(tmStart);
 const l4=make('label','Fim (expira após esta data)');l4.append(tmEnd);
 tmGrid.append(l1,l2,l3,l4);
 const tmVis=make('label',undefined,'cx-check-row');
 const tmVisChk=make('input');tmVisChk.type='checkbox';tmVisChk.checked=tm.visible!==false;
 tmVis.append(tmVisChk,make('span','Exibir etiqueta de viagem no cartão'));
 tmBox.append(tmRow,tmGrid,tmVis);

 const saveBtn=make('button','Salvar preferências do Conexão','opy-primary');saveBtn.type='submit';
 form.onsubmit=async e=>{
  e.preventDefault();saveBtn.disabled=true;
  try{
   await accountChange({
    action:'conexao_prefs_save',
    participate:partChk.checked,
    availableForEvents:availChk.checked,
    defaultRadiusKm:Number(radInp.value),
    city:cityInp.value.trim(),
    uf:ufInp.value.trim(),
    interests:intChks.filter(c=>c.checked).map(c=>c.value),
    goals:goalChks.filter(c=>c.checked).map(c=>c.value),
    travelMode:{active:tmChk.checked,city:tmCity.value.trim(),uf:tmUf.value.trim(),startDate:tmStart.value,endDate:tmEnd.value,visible:tmVisChk.checked}
   },'Preferências do Conexão salvas.');
  }catch(err){showError(err.message);}finally{saveBtn.disabled=false;}
 };
 form.append(partRow,availRow,cityGrid,radL,intBox,goalBox,tmBox,saveBtn);
 cxCard.append(form);

 // 2. Privacidade específica do Conexão (§16)
 const pv=prefs.privacy||{};
 const pvCard=card('Privacidade do Conexão','Coordenadas exatas e endereços nunca são mostrados a outros usuários.','conexao-privacidade');
 const savePv=async(patch,msg)=>{try{await api({action:'conexao_prefs_save',privacy:patch});toast(msg||'Privacidade do Conexão atualizada.');}catch(e){showError(e.message);}};
 for(const [key,title,desc] of [
  ['allowGeolocation','Permitir cálculo por geolocalização aproximada','Você decide quando consultar a localização atual do navegador.'],
  ['showCity','Exibir sua cidade no perfil e nos cartões','Mostra apenas cidade e UF, nunca bairro ou endereço.'],
  ['useProfileCity','Usar cidade principal do perfil na descoberta','Estimativa aproximada quando não estiver usando o GPS.'],
  ['allowTravelDiscovery','Permitir descoberta durante o modo viagem','Permite que vejam você na cidade de destino dentro do prazo.']
 ]){
  const row=make('label',undefined,'set-switch');
  const ch=make('input');ch.type='checkbox';ch.checked=pv[key]!==false;
  ch.onchange=()=>savePv({[key]:ch.checked});
  const t=make('span');t.append(make('strong',title),make('small',desc));
  row.append(ch,t);
  pvCard.append(row);
 }

 const clearGeoRow=make('div',undefined,'set-actions');
 const clearGeoBtn=button('Desativar e apagar coordenadas de GPS agora',async()=>{
  clearGeoBtn.disabled=true;
  try{await disableGeolocation({clearManual:false});}finally{clearGeoBtn.disabled=false;}
 },clearGeoRow);
 clearGeoBtn.className='preview-secondary cx-danger-btn';
 pvCard.append(make('p','Retenção LGPD: coordenadas aproximadas são mantidas por até 30 dias enquanto você usa o Conexão e podem ser apagadas imediatamente abaixo.','set-desc'),clearGeoRow);

 // 3. Lista Privada de Favoritos (§8)
 const favs=d.favorites||[];
 const favCard=card('Favoritos do Conexão','Sua lista privada de perfis salvos. Ninguém é notificado quando você adiciona ou remove.','conexao-favoritos');
 if(!favs.length){
  favCard.append(make('p','Nenhum perfil favoritado ainda. Explore em /conexao/.','set-desc'));
 }else{
  const ul=make('ul',undefined,'set-blocks');
  for(const f of favs){
   const li=make('li');
   const who=button('',()=>openProfile(f.key),li);who.className='cx-fav-who';
   who.append(avatarNode(f.name,f.avatar,34),make('span',f.name+(f.city?' · '+f.city:'')));
   const rm=button('Remover',async()=>{
    await api({action:'conexao_favorite',targetKey:f.key,favorited:false});
    toast('Removido dos favoritos.');
    li.remove();
   },li);
   rm.className='preview-secondary';
   ul.append(li);
  }
  favCard.append(ul);
 }
}

function mount(){
 if($('#conexao-app')&&!state.loading&&!state.data){
  fetchDiscovery(true).then(()=>maybeResumeRealtimeWatch());
 }
}
window.matchMedia('(max-width: 900px)').addEventListener?.('change',()=>{if($('#conexao-app')&&state.data)renderConexao();});
// UTAC 042.7.5 — rede de segurança do arranque: se ao fim de STALL_MS o ecrã ainda só tiver o esqueleto (pedido pendurado,
// snapshot que falhou, erro a desenhar), a pessoa vê o que se passa e tem uma saída. Se a resposta chegar depois, o
// renderConexao() substitui este aviso.
const STALL_MS=8000;
let stallTimer=0;
function watchStall(){
 clearTimeout(stallTimer);
 stallTimer=setTimeout(()=>{
  const app=$('#conexao-app');
  if(!app?.querySelector('.pf-loading'))return;
  console.error(`[Opy] Conexão: só o esqueleto ao fim de ${STALL_MS/1000} s`);
  app.removeAttribute('aria-busy');
  app.replaceChildren(emptyState('O Conexão está demorando a abrir','Confira a sua internet e tente de novo.',[['Tentar novamente',retryStalled]]));
 },STALL_MS);
}
async function retryStalled(){
 $('#conexao-app')?.replaceChildren(make('p','Carregando Conexão…','pf-loading'));
 watchStall();
 if(S.state){fetchDiscovery(true);return;}
 await S.refresh(); // trata os próprios erros; se trouxer o snapshot, o render() já chamou mount()
 mount();
}


window.OpyConexao={
 mount,
 geoConfig:GEO_CONFIG,
 detectGeolocation,
 disableGeolocation,
 saveManualLocation,
 stopRealtimeWatch,
 renderProfilePhotosManager,
 renderProfileActions,
 renderProfileSide,
 renderSettingsBlocks,
 recordVisitOnce
};
// UTAC 042.7.5 — arranque. O preview.js chama mount() em cada render(), mas com `?.`: se desenhar antes de este ficheiro
// existir (módulo frio, API rápida), a chamada perde-se em silêncio e, como o refresh() sai no 304, ninguém volta a tentar.
// Monta quem chega em segundo: com S.state o render() já passou, monta-se aqui; sem S.state o render() ainda vem e monta ele
// (não montar antes: a faixa de stories do telemóvel desenha-se com o snapshot e mais nada a repinta).
if($('#conexao-app')){watchStall();if(S.state)mount();}
})();
