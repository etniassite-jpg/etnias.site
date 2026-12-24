/* entrar-bundle: GERADO por scripts/gerar-entrar-bundle.mjs (UTAC 042.1); não editar à mão | preview/preview.js=c6f89bd0c43096bf preview/preview.css=2eaf3ac11b0cd7ba public_html/assets/opy/opy.css=32ce3e8e73499a89 preview/i18n.js=3eefde77f42910b7 preview/theme.js=f2a86f17473d3d9b preview/page.php#entrar=ca5cabff8d7677cb scripts/gerar-entrar-bundle.mjs=bd6b802a55f81220 scripts/gerar-entrar-bundle/package-lock.json=b7890696aa7bd26d corpo=10c5c2360e26511b */
(() => {
'use strict';
const $ = (s, root=document) => root.querySelector(s);
const all = (s, root=document) => [...root.querySelectorAll(s)];
const make = (tag, text, cls) => {const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const button=(label, fn, root)=>{const b=make('button',label,'preview-secondary');b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){showError(e.message);}finally{b.disabled=false;}});root.append(b);return b;};
let state, filter='all', view='news', videoAttachment=null, fileAttachment=null, busy=false;
const lastRead=new Map(), notModified=new WeakSet();
function showError(message){let el=$('#community-error');if(!el){el=make('p',undefined,'preview-feedback');el.id='community-error';el.setAttribute('role','alert');$('.middlecol').prepend(el);}el.textContent=message;}
async function api(body,query='',opts){try{return await apiRaw(body,query,opts);}catch(e){if(e instanceof TypeError||/failed to fetch|networkerror|load failed/i.test(e&&e.message||'')){const err=Error(navigator.onLine===false?'Você está sem internet. Confira a conexão e tente de novo. O que você escreveu continua aqui.':'Não foi possível falar com o servidor agora. Tente de novo em instantes.');err.offline=true;throw err;}throw e;}}
function postWithProgress(body,onProgress){return new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('POST','/api/community');x.withCredentials=true;x.setRequestHeader('Content-Type','application/json');
 x.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded/e.total);};x.upload.onload=()=>onProgress(1);
 x.onerror=()=>reject(new TypeError('Failed to fetch'));x.onload=()=>{let data={};try{data=JSON.parse(x.responseText);}catch{}if(x.status<200||x.status>=300){const error=Error(data.error||'Não foi possível carregar. Tente novamente.');error.status=x.status;error.data=data;return reject(error);}resolve(data);};
 x.send(JSON.stringify(body));});}
async function apiRaw(body,query='',opts){if(body&&opts?.onProgress)return postWithProgress(body,opts.onProgress);const prev=body?null:lastRead.get(query);const response=await fetch('/api/community'+query,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:prev?{'If-None-Match':prev.etag}:{},...(body?{body:JSON.stringify(body)}:{})});if(response.status===304&&prev){const copy=structuredClone(prev.data);notModified.add(copy);return copy;}const data=await response.json().catch(()=>({}));if(!body&&response.ok&&response.headers.get('ETag')){lastRead.set(query,{etag:response.headers.get('ETag'),data:structuredClone(data)});if(lastRead.size>40)lastRead.delete(lastRead.keys().next().value);}if(!response.ok){const error=Error(data.error||'Não foi possível carregar. Tente novamente.');error.status=response.status;error.data=data;throw error;}return data;}
function toast(msg){
 let host=$('#opy-toast');if(!host){host=make('div');host.id='opy-toast';host.setAttribute('role','status');host.setAttribute('aria-live','polite');document.body.append(host);}
 const t=make('div',msg,'opy-toast');host.append(t);setTimeout(()=>t.classList.add('is-out'),2600);setTimeout(()=>t.remove(),3000);
}
function labelBottomBar(){for(const a of all('.opy-bottom .opy-nav-item')){const label=(a.getAttribute('aria-label')||a.querySelector('span')?.textContent||'').trim();if(!label)continue;if(!a.hasAttribute('aria-label'))a.setAttribute('aria-label',label);a.title=label;}}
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
function safeNext(value){if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||value.includes('\\')||value.includes('://'))return '/';return value;}
function showWelcomeError(message){const el=$('#welcome-error');if(!el)return;el.hidden=false;el.textContent=message;el.focus();}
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
    // P1-2 (UTAC UX-FIX, reposto no merge 038.1a): o aviso leva os canais REAIS da equipe, definidos em
    // <meta name="opy-support" content="mailto:…|https://wa.me/…"> (page.php). Um ou mais, separados por «|»;
    // sem meta válida cai no texto de sempre, nunca fica sem destino.
    note.textContent=(ch==='email'?'O envio automático por e-mail ainda não está configurado neste servidor. Solicite uma senha provisória à equipe do Etnias.':'O envio automático por WhatsApp ainda não está configurado neste servidor. Solicite uma senha provisória à equipe do Etnias.')+' ';
    const canais=(document.querySelector('meta[name="opy-support"]')?.content||'').split('|').map(v=>v.trim())
      .filter(v=>/^(mailto:|tel:|https:\/\/wa\.me\/)/i.test(v));
    const rotulo=v=>/^mailto:/i.test(v)?'Fale com a equipe por e-mail':/^tel:/i.test(v)?'Ligue para a equipe':'Fale com a equipe pelo WhatsApp';
    if(canais.length){
      note.append('Fale com a equipe: ');
      canais.forEach((v,i)=>{
        if(i)note.append(i===canais.length-1?' ou ':', ');
        const a=make('a',rotulo(v),'welcome-link');a.href=v;
        if(/^https:/i.test(v)){a.target='_blank';a.rel='noopener';}
        note.append(a);
      });
      note.append('.');
    }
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
const rota=document.body.dataset.previewRoute;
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
bindWelcome();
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
labelBottomBar();
(function initOpeningVideo(){
 const force=new URLSearchParams(location.search).get('opening')==='1';
 if(!force&&rota&&!['home','feed'].includes(rota))return;
 // UTAC 052: uma vez por dia. Sem localStorage não há como lembrar: não abre.
 let disabled=false;
 try{disabled=localStorage.getItem('opy-opening')==='off';
  if(!force){const dia='opy-opening-dia',hoje=new Date().toDateString();if(disabled||localStorage.getItem(dia)===hoje)return;localStorage.setItem(dia,hoje);}
 }catch{if(!force)return;}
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
  const rotulo=()=>disabled?'Ativar abertura':'Não mostrar novamente';
  const prefBtn=button(rotulo(),()=>{
   disabled=!disabled;
   try{localStorage.setItem('opy-opening',disabled?'off':'on');}catch{}
   prefBtn.textContent=rotulo();
   toast(disabled?'Animação de abertura desativada. Reative em Configurações > Aparência.':'Animação de abertura ativada.');
   if(disabled)close();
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
})();
