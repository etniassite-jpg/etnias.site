import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const chat = await import('../../preview/server/chat.mjs').catch(() => ({}));
const alice = { id: '11111111-1111-4111-8111-111111111111', name: 'Ana' };
const bob = { id: '22222222-2222-4222-8222-222222222222', name: 'Beto' };
const outsider = { id: '33333333-3333-4333-8333-333333333333', name: 'Caio' };
const key = p => 'id:' + p.id;
// Estes testes cobrem a mecânica entre contatos já conectados (amizade); as regras de solicitação têm teste próprio no fim.
const fresh = () => ({ accounts: [alice, bob, outsider], dms: [], friends: { [key(alice)]: [key(bob), key(outsider)], [key(bob)]: [key(alice), key(outsider)], [key(outsider)]: [key(alice), key(bob)] } });
const act = (s, who, body, media) => chat.chatAction(s, who, body, media);
const send = (s, who=alice, to=bob, extra={}) => act(s, who, { action:'dm', toKey:key(to), text:'Olá', clientId:randomUUID(), ...extra });
const view = (s, who=alice, other=bob, extra={}) => chat.chatSnapshot(s, who, new URLSearchParams({ key:key(other), ...extra }));
const rejects = (fn, code) => assert.throws(fn, e => e.status === code);

test('destinatários precisam existir e remetente nunca é confiado ao cliente', () => {
 const s=fresh(); assert.equal(typeof chat.chatAction,'function');
 rejects(()=>send(s,alice,bob,{toKey:'name:Acervo'}),404);
 rejects(()=>send(s,alice,bob,{toKey:'id:'+randomUUID()}),404);
 rejects(()=>send(s,alice,alice),400);
 send(s,alice,bob,{fromKey:key(outsider)}); assert.equal(s.dms[0].fromKey,key(alice));
 assert.equal(view(s,outsider,bob).messages.length,0);
});
test('reenvio após perda de resposta não duplica e limite preserva histórico',()=>{
 const s=fresh(), clientId=randomUUID(); send(s,alice,bob,{clientId}); send(s,alice,bob,{clientId});
 assert.equal(s.dms.length,1);
 rejects(()=>send(s,alice,bob,{clientId,text:'Outro texto'}),409);
 // Cota por pessoa: 500 mensagens em 24 h; recusar não apaga nada do histórico.
 s.dms=Array.from({length:500},(_,i)=>({...s.dms[0],id:String(i),clientId:String(i),createdAt:Date.now()}));
 rejects(()=>send(s),429); assert.equal(s.dms.length,500); assert.equal(s.dms[0].id,'0');
 // Teto geral do servidor (mensagens antigas de outras pessoas): 409.
 s.dms=Array.from({length:100000},(_,i)=>({...s.dms[0],id:String(i),clientId:String(i),fromKey:'id:outra',createdAt:1}));
 rejects(()=>send(s),409); assert.equal(s.dms.length,100000);
});
test('paginação, busca, preferências e leitura são privadas por conta',()=>{
 const s=fresh(); for(let i=0;i<35;i++)send(s,alice,bob,{text:'mensagem '+i});
 const page=view(s,bob,alice); assert.equal(page.messages.length,30); assert.equal(page.hasMore,true);
 assert.equal(view(s,bob,alice,{before:page.messages[0].id}).messages.length,5);
 assert.equal(view(s,bob,alice,{q:'mensagem 34'}).messages.length,1);
 assert.equal(page.conversations[0].unread,35);
 act(s,bob,{action:'chat_read',key:key(alice),messageId:s.dms[34].id});
 assert.equal(view(s,bob,alice).conversations[0].unread,0);
 act(s,bob,{action:'chat_preferences',key:key(alice),pinned:true,muted:true,archived:true,unread:true});
 assert.equal(view(s,bob,alice).conversations[0].muted,true);
 assert.equal(view(s,alice,bob).conversations[0].muted,false);
});
test('edição, resposta, reações, apagar para mim/todos e IDOR',()=>{
 const s=fresh(); send(s); const id=s.dms[0].id;
 rejects(()=>act(s,bob,{action:'chat_edit',messageId:id,text:'fraude'}),403);
 rejects(()=>act(s,outsider,{action:'chat_react',messageId:id,reaction:'❤️'}),404);
 act(s,alice,{action:'chat_edit',messageId:id,text:'Corrigida'});
 send(s,bob,alice,{replyTo:id}); assert.equal(view(s).messages[1].reply.text,'Corrigida');
 act(s,bob,{action:'chat_react',messageId:id,reaction:'❤️'});
 assert.equal(view(s).messages[0].reactions['❤️'],1);
 rejects(()=>act(s,bob,{action:'chat_react',messageId:id,reaction:'<script>'}),400);
 act(s,bob,{action:'chat_delete',messageId:id,scope:'me'});
 assert.equal(view(s,bob,alice).messages.length,1); assert.equal(view(s).messages.length,2);
 act(s,alice,{action:'chat_delete',messageId:id,scope:'all'});
 assert.equal(view(s).messages[0].text,''); assert.equal(view(s).messages[1].reply.text,'Mensagem apagada');
 assert.equal(view(s).messages[0].deleted,true);
 rejects(()=>act(s,alice,{action:'chat_edit',messageId:id,text:'restaurar'}),409);
});
test('bloqueio bilateral impede mensagens e denúncias não vazam',()=>{
 const s=fresh(); send(s); const id=s.dms[0].id;
 act(s,bob,{action:'chat_block',key:key(alice),blocked:true});
 rejects(()=>send(s),403); rejects(()=>send(s,bob,alice),403);
 act(s,bob,{action:'chat_report',messageId:id,reason:'Assédio'});
 assert.equal(chat.chatSnapshot(s,bob,new URLSearchParams()).reports.length,1);
 assert.equal(chat.chatSnapshot(s,alice,new URLSearchParams()).reports.length,0);
 rejects(()=>act(s,outsider,{action:'chat_report',messageId:id,reason:'Teste'}),404);
});
test('anexos só pertencem aos participantes e deixam de estar acessíveis após exclusão',()=>{
 const s=fresh(), media={id:randomUUID(),kind:'file',name:'aviso.pdf'};
 act(s,alice,{action:'dm',toKey:key(bob),text:'',clientId:randomUUID()},media);
 assert.equal(chat.chatMedia(s,bob,media.id).name,'aviso.pdf');
 assert.equal(chat.chatMedia(s,outsider,media.id),null);
 const id=s.dms[0].id; act(s,bob,{action:'chat_delete',messageId:id,scope:'me'});
 assert.equal(chat.chatMedia(s,bob,media.id),null);
 act(s,alice,{action:'chat_delete',messageId:id,scope:'all'});
 assert.equal(chat.chatMedia(s,alice,media.id),null);
});
// UTAC 037: desde 91d2e84d (16/12) quem é escolhido na criação entra logo no grupo (sem convite a aceitar).
test('grupos formalizam o membro na criação, restringem administração e revogam leitura',()=>{
 const s=fresh(); act(s,alice,{action:'chat_group_create',name:'Organização',members:[key(bob)]});
 const group=s.chatGroups[0], k='group:'+group.id;
 assert.deepEqual(group.members,[key(alice),key(bob)]); assert.deepEqual(group.invited,[]);
 act(s,alice,{action:'dm',toKey:k,text:'Reunião',clientId:randomUUID()});
 assert.equal(chat.chatSnapshot(s,bob,new URLSearchParams({key:k})).messages.length,1);
 rejects(()=>act(s,bob,{action:'chat_group_update',key:k,name:'Invadido'}),403);
 rejects(()=>chat.chatSnapshot(s,outsider,new URLSearchParams({key:k})),404);
 act(s,alice,{action:'chat_group_remove',key:k,memberKey:key(bob)});
 rejects(()=>chat.chatSnapshot(s,bob,new URLSearchParams({key:k})),404);
});
// UTAC 037: o aceite deixou de existir (91d2e84d); a mesma garantia vale para quem é adicionado depois (chat_group_invite).
// UTAC 038.1c: o chat_group_invite volta a gravar a fronteira joinedAfter; estes testes eram a pendência 1 do UTAC 037.
test('entrar no grupo no mesmo milissegundo não revela mensagem anterior',()=>{
 const s=fresh(),now=Date.now;Date.now=()=>1700000000000;
 try{
  act(s,alice,{action:'chat_group_create',name:'Restrito',members:[key(bob)]});const k='group:'+s.chatGroups[0].id;
  act(s,alice,{action:'dm',toKey:k,text:'Antes de entrar',clientId:randomUUID()});
  act(s,alice,{action:'chat_group_invite',key:k,memberKey:key(outsider)});
  assert.equal(chat.chatSnapshot(s,outsider,new URLSearchParams({key:k})).messages.length,0);
  rejects(()=>act(s,outsider,{action:'chat_react',messageId:s.dms[0].id,emoji:'❤️'}),404);
  act(s,alice,{action:'dm',toKey:k,text:'Depois de entrar',clientId:randomUUID()});
  assert.equal(chat.chatSnapshot(s,outsider,new URLSearchParams({key:k})).messages[0].text,'Depois de entrar');
 }finally{Date.now=now;}
});
// Lê pelos três caminhos do servidor: conversa aberta, lista de conversas (última mensagem) e contador de não lidas.
const groupReads=(s,who,k)=>{
 const snap=chat.chatSnapshot(s,who,new URLSearchParams({key:k})), row=snap.conversations.find(c=>c.key===k);
 return { texts:snap.messages.map(m=>m.text), unread:row?.unread||0, total:chat.chatUnreadCount(s,who) };
};
test('quem sai e volta ao grupo não lê o que foi escrito enquanto esteve fora, mesmo com fronteira antiga',()=>{
 const s=fresh(),now=Date.now;let t=1700000000000;Date.now=()=>t;
 try{
  act(s,alice,{action:'chat_group_create',name:'Restrito',members:[key(bob)]});const g=s.chatGroups[0],k='group:'+g.id;
  act(s,alice,{action:'dm',toKey:k,text:'Fronteira antiga',clientId:randomUUID()});
  // Estado real de quem entrou pelo aceite antigo: tem joinedAfter da primeira entrada.
  g.members.push(key(outsider));g.joinedAt[key(outsider)]=t;g.joinedAfter={[key(outsider)]:s.dms.at(-1).id};
  t+=1000;act(s,alice,{action:'chat_group_remove',key:k,memberKey:key(outsider)});
  t+=1000;act(s,alice,{action:'dm',toKey:k,text:'Escrito na ausência',clientId:randomUUID()});
  t+=1000;act(s,alice,{action:'chat_group_invite',key:k,memberKey:key(outsider)});
  assert.deepEqual(groupReads(s,outsider,k).texts,[]);
  assert.equal(groupReads(s,outsider,k).unread,0); assert.equal(groupReads(s,outsider,k).total,0);
  t+=1000;act(s,alice,{action:'dm',toKey:k,text:'Depois de voltar',clientId:randomUUID()});
  assert.deepEqual(groupReads(s,outsider,k).texts,['Depois de voltar']);
  assert.equal(groupReads(s,outsider,k).unread,1); assert.equal(groupReads(s,outsider,k).total,1);
 }finally{Date.now=now;}
});
test('fronteira apagada pela LGPD não abre o histórico anterior à entrada',()=>{
 const s=fresh(),now=Date.now;let t=1700000000000;Date.now=()=>t;
 try{
  act(s,alice,{action:'chat_group_create',name:'Restrito',members:[key(bob)]});const k='group:'+s.chatGroups[0].id;
  act(s,alice,{action:'dm',toKey:k,text:'Histórico privado',clientId:randomUUID()});
  t+=1000;act(s,bob,{action:'dm',toKey:k,text:'Fronteira',clientId:randomUUID()});
  t+=1000;act(s,alice,{action:'chat_group_invite',key:k,memberKey:key(outsider)});
  assert.equal(s.chatGroups[0].joinedAfter[key(outsider)],s.dms.at(-1).id);
  s.dms=s.dms.filter(m=>m.fromKey!==key(bob)); // efeito do purgeAccount (lgpd.mjs) sobre as mensagens de quem exclui a conta
  assert.deepEqual(groupReads(s,outsider,k).texts,[]);
  assert.equal(groupReads(s,outsider,k).unread,0); assert.equal(groupReads(s,outsider,k).total,0);
  t+=1000;act(s,alice,{action:'dm',toKey:k,text:'Depois de entrar',clientId:randomUUID()});
  assert.deepEqual(groupReads(s,outsider,k).texts,['Depois de entrar']);
 }finally{Date.now=now;}
});
test('mensagem e anexo anteriores à entrada não abrem pelo id (reagir, media), com fronteira ou só com joinedAt',()=>{
 const s=fresh(),now=Date.now;let t=1700000000000;Date.now=()=>t;
 try{
  act(s,alice,{action:'chat_group_create',name:'Restrito',members:[key(bob)]});const g=s.chatGroups[0],k='group:'+g.id;
  const media={id:randomUUID(),kind:'file',name:'ata.pdf'};
  act(s,alice,{action:'dm',toKey:k,text:'',clientId:randomUUID()},media);const antiga=s.dms.at(-1).id;
  t+=1000;act(s,bob,{action:'dm',toKey:k,text:'Fronteira',clientId:randomUUID()});
  t+=1000;act(s,alice,{action:'chat_group_invite',key:k,memberKey:key(outsider)});
  const fechado=msg=>{assert.equal(chat.chatMedia(s,outsider,media.id),null,msg);rejects(()=>act(s,outsider,{action:'chat_react',messageId:antiga,emoji:'❤️'}),404);};
  fechado('com fronteira');
  s.dms=s.dms.filter(m=>m.fromKey!==key(bob));fechado('fronteira apagada pela LGPD');
  delete g.joinedAfter;fechado('membro adicionado antes desta correção: só joinedAt');
  assert.equal(chat.chatMedia(s,bob,media.id).name,'ata.pdf','quem já estava continua a abrir');
 }finally{Date.now=now;}
});
test('marcar como lida num grupo com fronteira não varre o histórico uma vez por mensagem',()=>{
 const s=fresh();act(s,alice,{action:'chat_group_create',name:'Cheio',members:[key(bob)]});const k='group:'+s.chatGroups[0].id;
 act(s,alice,{action:'dm',toKey:k,text:'Antes de entrar',clientId:randomUUID()});const antes=s.dms[0].id;
 act(s,alice,{action:'chat_group_invite',key:k,memberKey:key(outsider)});
 const base=Date.now();for(let i=0;i<300;i++)s.dms.push({...s.dms[0],id:'m'+i,clientId:'c'+i,createdAt:base+i});
 let varridas=0;for(const f of ['findIndex','indexOf']){const nativo=s.dms[f];s.dms[f]=function(...a){varridas++;return nativo.apply(this,a);};}
 act(s,outsider,{action:'chat_read',key:k,messageId:'m299'});
 assert.equal(s.chatPreferences[key(outsider)][k].readId,'m299');
 assert.ok(varridas<=5,`${varridas} varreduras para 300 mensagens`);
 rejects(()=>act(s,outsider,{action:'chat_read',key:k,messageId:antes}),404);
});
test('apagar marcador para mim não torna mensagens antigas não lidas',()=>{
 const s=fresh();send(s);send(s);const last=s.dms.at(-1).id;
 act(s,bob,{action:'chat_read',key:key(alice),messageId:last});
 act(s,bob,{action:'chat_delete',messageId:last,scope:'me'});
 assert.equal(view(s,bob,alice).conversations[0].unread,0);
});
test('indicador de digitação aparece para o destinatário e limpa ao enviar mensagem',()=>{
 const s=fresh();
 act(s,alice,{action:'chat_typing',key:key(bob),typing:true});
 assert.deepEqual(view(s,bob,alice).selected.typing,['Ana']);
 assert.deepEqual(view(s,alice,bob).selected.typing,[]);
 send(s,alice,bob,{text:'Mensagem enviada'});
 assert.deepEqual(view(s,bob,alice).selected.typing,[]);
});

test('Direct: sem vínculo a primeira mensagem vira solicitação de texto que só o destinatário libera', () => {
 const s={ accounts:[alice,bob,outsider], dms:[] };
 rejects(()=>send(s,alice,outsider,{media:undefined,text:''}),400);
 // anexo na primeira mensagem para desconhecido é recusado
 rejects(()=>act(s,alice,{action:'dm',toKey:key(outsider),text:'foto',clientId:randomUUID()},{id:randomUUID(),name:'a.png',kind:'image',bytes:Buffer.from('x')}),400);
 send(s,alice,outsider);
 rejects(()=>send(s,alice,outsider),403);
 const inbox=chat.chatSnapshot(s,outsider,new URLSearchParams({key:key(alice)}));
 assert.deepEqual(inbox.requests.map(r=>r.key),[key(alice)]);
 assert.equal(inbox.conversations.length,0,'solicitação não entra na caixa principal');
 assert.equal(inbox.selected.relation,'request_in'); assert.equal(inbox.selected.canCall,false);
 assert.equal(inbox.contacts.length,0,'desconhecidos não aparecem como contatos');
 const sent=chat.chatSnapshot(s,alice,new URLSearchParams({key:key(outsider)}));
 assert.equal(sent.conversations[0].pending,true); assert.equal(sent.selected.canSend,false);
 // digitação de quem não foi aceito não chega
 act(s,alice,{action:'chat_typing',key:key(outsider),typing:true});
 assert.deepEqual(chat.chatSnapshot(s,outsider,new URLSearchParams({key:key(alice)})).selected.typing,[]);
 // (a regra «grupo só com contatos» passou para um teste todo próprio, no fim: UTAC 037)
 // recusar: some da caixa de quem recusou e bloqueia novas mensagens de quem pediu
 act(s,outsider,{action:'chat_request_decline',key:key(alice)});
 assert.equal(chat.chatSnapshot(s,outsider).requests.length,0);
 assert.equal(chat.chatSnapshot(s,alice,new URLSearchParams({key:key(outsider)})).selected.relation,'declined_out');
 rejects(()=>send(s,alice,outsider),403);
 rejects(()=>act(s,bob,{action:'chat_request_accept',key:key(alice)}),409);
 // busca encontra a pessoa pelo nome ou @usuário
 assert.deepEqual(chat.chatSnapshot(s,alice,new URLSearchParams({find:'cai'})).found.map(p=>p.key),[key(outsider)]);
});

test('Direct: aceitar, responder ou ser seguido libera a conversa', () => {
 const s={ accounts:[alice,bob,outsider], dms:[] };
 send(s,alice,bob); act(s,bob,{action:'chat_request_accept',key:key(alice)});
 assert.doesNotThrow(()=>send(s,alice,bob));
 assert.equal(chat.chatSnapshot(s,alice,new URLSearchParams({key:key(bob)})).selected.canCall,true);
 send(s,outsider,bob); send(s,bob,outsider);
 assert.equal(chat.chatSnapshot(s,outsider,new URLSearchParams({key:key(bob)})).selected.relation,'accepted','responder aceita');
 const t={ accounts:[alice,bob,outsider], dms:[], follows:{ [bob.id]:[key(alice)] } };
 send(t,alice,bob); assert.doesNotThrow(()=>send(t,alice,bob),'quem a pessoa segue fala direto');
 assert.equal(chat.chatSnapshot(t,bob).requests.length,0);
});

test('caixa de entrada traz fotos e as pessoas com quem dá para começar a conversar', () => {
 const s=fresh(); s.accounts[1].avatarId='11111111-1111-4111-8111-111111111111'; s.follows={ [alice.id]: ['id:'+randomUUID()] };
 const v=chat.chatSnapshot(s, alice, new URLSearchParams());
 assert.deepEqual(v.people.map(p=>p.name).sort(), [bob.name, outsider.name].sort(), 'amigos entram em Pessoas; quem não existe mais não entra');
 assert.equal(v.people.find(p=>p.key===key(bob)).avatar, '/api/media?id=11111111-1111-4111-8111-111111111111');
 send(s, bob, alice);
 const after=chat.chatSnapshot(s, alice, new URLSearchParams({ key:key(bob) }));
 assert.equal(after.conversations[0].avatar, '/api/media?id=11111111-1111-4111-8111-111111111111', 'a conversa leva a foto da outra pessoa');
 assert.equal(after.selected.avatar, '/api/media?id=11111111-1111-4111-8111-111111111111');
 s.chatBlocks={ [key(alice)]: [key(outsider)] };
 assert.ok(!chat.chatSnapshot(s, alice, new URLSearchParams()).people.some(p=>p.key===key(outsider)), 'bloqueados ficam fora');
});

test('grupos privados aceitam imagem, atualizacao, remocao e protegem acesso ao avatar contra nao membros', () => {
 const s=fresh();
 const av1={ id:randomUUID(), kind:'image', name:'grupo.png' };
 act(s, alice, { action:'chat_group_create', name:'Grupo Territorio', description:'Organizacao local', members:[key(bob)] }, av1);
 const g=s.chatGroups[0], k='group:'+g.id;
 assert.equal(g.avatarId, av1.id);
 assert.equal(g.description, 'Organizacao local');
 assert.equal(chat.chatMedia(s, alice, av1.id)?.id, av1.id, 'criador acessa imagem do grupo');
 assert.equal(chat.chatMedia(s, bob, av1.id)?.id, av1.id, 'membro acessa imagem do grupo');
 assert.equal(chat.chatMedia(s, outsider, av1.id), null, 'nao participante nao acessa imagem do grupo');
 const snapAlice=chat.chatSnapshot(s, alice, new URLSearchParams({ key:k }));
 assert.equal(snapAlice.selected.avatar, '/api/media?id='+av1.id);
 assert.equal(snapAlice.conversations.find(c=>c.key===k).avatar, '/api/media?id='+av1.id);
 const snapBob=chat.chatSnapshot(s, bob, new URLSearchParams());
 assert.equal(snapBob.conversations.find(c=>c.key===k).avatar, '/api/media?id='+av1.id);
 const av2={ id:randomUUID(), kind:'image', name:'grupo2.png' };
 const up=act(s, alice, { action:'chat_group_update', key:k, name:'Grupo Atualizado', description:'Nova desc' }, av2);
 assert.equal(up.removedId, av1.id);
 assert.equal(g.avatarId, av2.id);
 assert.equal(chat.chatMedia(s, alice, av2.id)?.id, av2.id);
 const rm=act(s, alice, { action:'chat_group_update', key:k, removeAvatar:true });
 assert.equal(rm.removedId, av2.id);
 assert.equal(g.avatarId, null);
 assert.equal(chat.chatMedia(s, alice, av2.id), null);
});

// UTAC 037 — PENDÊNCIA (R18-C): até 91d2e84d (16/12) só se convidava para grupo quem já era contato, e com aceite.
// O commit passou a adicionar qualquer pessoa, na hora. É decisão de produto/privacidade, não teste velho: fica todo até decidir.
test('grupo: quem não é contato não pode ser adicionado (regra anterior a 91d2e84d)', { todo: 'UTAC 037: decidir se a regra «só contatos» volta (privacidade)' }, () => {
 const s={ accounts:[alice,bob,outsider], dms:[] };
 rejects(()=>act(s,alice,{action:'chat_group_create',name:'G',members:[key(outsider)]}),403);
});
