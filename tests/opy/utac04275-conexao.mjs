// UTAC 042.7.5 — corrida de arranque do /conexao/ (preview.js desenha antes de o conexao.js existir) e detetor de paragem.
// Corre o CÓDIGO REAL: preview/conexao.js inteiro num vm com um DOM mínimo, e a chamada de mount() tal como está escrita
// dentro do render() do preview.js (extraída do ficheiro, não copiada). O CI não tem browser: a prova no Chrome, com o módulo
// atrasado na rede, está em _logs/UTAC042.7.5_SEG-2_EXECUCAO.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ler = f => readFileSync(new URL('../../preview/' + f, import.meta.url), 'utf8').replace(/\r/g, '');
const CONEXAO = ler('conexao.js'), PREVIEW = ler('preview.js');
const linha = re => { const m = PREVIEW.match(re); assert.ok(m, `não encontrei em preview.js: ${re}`); return m[0]; };
// A chamada real, dentro da linha do render().
const CHAMADA_RENDER = linha(/^function render\(\)\{.*$/m).match(/window\.OpyConexao\?\.mount\?\.\(\);/)?.[0];
// Os ajudantes reais que o módulo recebe pela ponte OpyShared.
const AJUDANTES = [linha(/^const make = .*$/m), linha(/^const button=.*$/m), linha(/^function emptyState\([\s\S]*?^\}/m)].join('\n');

class El {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.childNodes = []; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {} }; this.ouvintes = {}; this.className = ''; this.id = ''; this.parentNode = null; }
  get children() { return this.childNodes.filter(n => n instanceof El); }
  get firstChild() { return this.childNodes[0] || null; }
  get classList() { const el = this, l = () => el.className.split(/\s+/).filter(Boolean); return { contains: c => l().includes(c), add: (...c) => { el.className = [...new Set([...l(), ...c])].join(' '); }, remove: (...c) => { el.className = l().filter(x => !c.includes(x)).join(' '); }, toggle: (c, on = !l().includes(c)) => { el.className = on ? [...new Set([...l(), c])].join(' ') : l().filter(x => x !== c).join(' '); return on; } }; }
  get textContent() { return this.childNodes.map(n => n instanceof El ? n.textContent : String(n)).join(''); }
  set textContent(v) { this.childNodes = v === '' || v == null ? [] : [String(v)]; }
  #entra(c) { if (c instanceof El) { c.remove(); c.parentNode = this; } return c; }
  append(...cs) { for (const c of cs) this.childNodes.push(this.#entra(c)); }
  prepend(...cs) { this.childNodes.unshift(...cs.map(c => this.#entra(c))); }
  replaceChildren(...cs) { this.childNodes = []; this.append(...cs); }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter(n => n !== this); this.parentNode = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.ouvintes[t] ||= []).push(f); }
  contains(x) { return x === this || this.children.some(c => c.contains(x)); }
  #casa(s) { return s.split(',').some(p => { const m = /^([a-z]*)(#[\w-]+)?((?:\.[\w-]+)*)$/i.exec(p.trim().split(/\s+/).pop()); return m && (!m[1] || this.tagName === m[1].toUpperCase()) && (!m[2] || this.id === m[2].slice(1)) && m[3].split('.').filter(Boolean).every(c => this.classList.contains(c)) && !!(m[1] || m[2] || m[3]); }); }
  querySelectorAll(s) { return this.children.flatMap(c => [...(c.#casa(s) ? [c] : []), ...c.querySelectorAll(s)]); }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  clicar() { return this.onclick ? this.onclick() : Promise.all((this.ouvintes.click || []).map(f => f({}))); }
}

// Forma copiada da resposta real de /api/community?view=conexao no servidor local (dados sintéticos).
const DADOS = (n = 3) => ({ totalAvailable: n, events: [], myLocation: 'Manaus, AM', myPhotos: [], favorites: [], likesReceivedCount: 0, passedCount: 0, radiusOptions: [20, 50, 100],
  myPrefs: { participate: true, interests: ['Música'], goals: ['Amizade'], availableForEvents: true, defaultRadiusKm: 50, travelMode: { active: false, configuredActive: false, city: '', uf: '', startDate: '', endDate: '', visible: true }, privacy: { allowGeolocation: true, showCity: true, useProfileCity: true, allowTravelDiscovery: true } },
  myGeoStatus: { allowGeolocation: true, hasGps: false, hasCoords: true, source: 'manual', city: 'Manaus', uf: 'AM', country: 'BR', label: 'Manaus, AM', updatedAt: 1, expiresAt: 0, retentionDays: 30 },
  geoCatalog: { countries: [{ code: 'BR', name: 'Brasil' }], brStates: [{ uf: 'AM', name: 'Amazonas' }], citiesByUf: { AM: ['Manaus'] } }, catalog: { interests: ['Música'], goals: ['Fazer novas amizades'] },
  profiles: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, key: 'id:p' + i, name: 'Pessoa Teste ' + i, username: 'teste' + i, verified: false, locked: false, photos: [], avatar: '', bio: '', affiliation: '', city: 'Manaus, AM', cityName: 'Manaus', uf: 'AM', country: 'BR', traveling: false, distanceKm: 0, distanceLabel: 'Menos de 2 km', joinedAt: 1, profileVisits: 0, interests: [], goals: [], availableForEvents: true, commonInterests: [], commonGoals: [], affinityScore: 37, following: false, followedBy: false, friendStatus: 'none', mutualFriendsCount: 0, mutualCommunitiesCount: 0, sharedEvents: [], followersCount: 0, liked: false, likedMe: false, favorited: false, canMessage: true, chatRelation: 'none' })) });
const SNAPSHOT = { me: { id: 'eu', name: 'Pessoa Teste', avatar: '' }, stories: [{ id: 's1', authorKey: 'id:p1', author: 'Pessoa Teste 1' }] };

// Uma página: relógio manual, rede manual (cada pedido fica à espera de responder()/falhar()) e a ponte OpyShared.
function pagina({ comApp = true, movel = false, refresh } = {}) {
  let agora = 0, seq = 0; const relogios = new Map(), pedidos = [], erros = [], avisos = [];
  const body = new El('body'), app = new El('div');
  if (comApp) { app.id = 'conexao-app'; const p = new El('p'); p.className = 'pf-loading'; p.textContent = 'Carregando Conexão…'; app.append(p); body.append(app); }
  const document = { body, hidden: false, activeElement: null, addEventListener() {}, createElement: t => new El(t), createElementNS: (_, t) => new El(t), getElementById: id => body.querySelector('#' + id), querySelector: s => body.querySelector(s), querySelectorAll: s => body.querySelectorAll(s) };
  const ponte = { state: undefined };
  const g = { document, navigator: {}, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Image: class {}, Option: class extends El { constructor(t, v) { super('option'); this.textContent = t; this.value = v; } }, URLSearchParams, Intl, console: { error: (...a) => erros.push(a.join(' ')), warn() {}, log() {} },
    setTimeout: (f, ms = 0) => { relogios.set(++seq, { f, em: agora + ms }); return seq; }, clearTimeout: id => relogios.delete(id), setInterval: () => 0, clearInterval() {},
    matchMedia: () => ({ matches: movel, addEventListener() {} }), addEventListener() {}, location: { href: '/', search: '' }, showError: m => avisos.push(m), ponte };
  g.window = g; vm.createContext(g);
  vm.runInContext(`const $=(s,r=document)=>r.querySelector(s);const all=(s,r=document)=>[...r.querySelectorAll(s)];\n${AJUDANTES}\nObject.assign(ponte,{$,all,make,button,emptyState});`, g);
  Object.assign(ponte, { api: async () => ({}), change: async () => ({}), toast() {}, showError: g.showError, openLightbox() {}, openProfile() {}, isSeen: () => false, shrinkPhoto: async f => f, plural: (n, a, b) => `${n} ${n === 1 ? a : b}`, avatarNode: () => new El('span'), verifiedBadge: () => new El('span'),
    apiGet: q => new Promise((ok, mal) => pedidos.push({ q, responder: ok, falhar: mal })), refresh: async () => { await refresh?.(p); } });
  g.OpyShared = ponte;
  const vez = () => new Promise(r => setImmediate(r));
  const p = { app, pedidos, erros, avisos, ponte, g, vez,
    carregarModulo: () => vm.runInContext(CONEXAO, g),
    // o que o preview.js faz quando o snapshot chega: preenche o estado e desenha, na mesma tarefa
    chegaSnapshot: () => { ponte.state = SNAPSHOT; vm.runInContext(CHAMADA_RENDER, g); },
    render: () => vm.runInContext(CHAMADA_RENDER, g),
    responder: async (i, d = DADOS()) => { pedidos[i].responder(d); await vez(); await vez(); },
    passar: async ms => { const ate = agora + ms; for (;;) { const prox = [...relogios].filter(([, r]) => r.em <= ate).sort((a, b) => a[1].em - b[1].em)[0]; if (!prox) break; relogios.delete(prox[0]); agora = prox[1].em; prox[1].f(); } agora = ate; await vez(); },
    cartoes: () => app.querySelectorAll('article').length, esqueleto: () => !!app.querySelector('.pf-loading'),
    botaoRepetir: () => app.querySelectorAll('button').find(b => b.textContent === 'Tentar novamente') };
  return p;
}

test('a chamada do render() continua a ser a que este teste simula', () => {
  assert.equal(CHAMADA_RENDER, 'window.OpyConexao?.mount?.();', 'o render() do preview.js deixou de chamar OpyConexao.mount: rever o arranque');
});

test('corrida perdida (o render() correu antes de o módulo existir): o módulo monta-se sozinho, com 1 só pedido', async () => {
  const p = pagina();
  p.chegaSnapshot();                       // OpyConexao ainda não existe: a chamada perde-se em silêncio
  assert.equal(p.pedidos.length, 0);
  p.carregarModulo();
  assert.equal(p.pedidos.length, 1, 'sem self-init o /conexao/ fica no esqueleto para sempre');
  assert.equal(p.pedidos[0].q.view, 'conexao');
  p.render(); p.render();                  // renders seguintes (tempo real, 30 s) não duplicam o pedido
  await p.responder(0);
  p.render();
  assert.equal(p.pedidos.length, 1, 'sem pedido duplicado');
  assert.equal(p.cartoes(), 3);
  assert.equal(p.esqueleto(), false);
});

test('ordem normal (módulo antes do snapshot): quem monta é o render(), com 1 só pedido', async () => {
  const p = pagina();
  p.carregarModulo();
  assert.equal(p.pedidos.length, 0, 'sem snapshot ainda não se monta');
  p.chegaSnapshot();
  assert.equal(p.pedidos.length, 1);
  await p.responder(0);
  assert.equal(p.cartoes(), 3);
});

test('telemóvel: a faixa de stories nunca é desenhada sem o snapshot (nada a repintaria)', async () => {
  for (const ordem of [['carregarModulo', 'chegaSnapshot'], ['chegaSnapshot', 'carregarModulo']]) {
    const p = pagina({ movel: true });
    p[ordem[0]](); if (p.pedidos[0]) await p.responder(0);   // a API do Conexão pode responder antes do snapshot
    p[ordem[1]](); if (p.pedidos[0]) await p.responder(0);
    const faixa = p.app.querySelector('.cx-stories-bar');
    assert.ok(faixa, ordem.join(' → '));
    assert.equal(faixa.querySelectorAll('.story-pill').length, 2, `«Seu story» + 1 autor (${ordem.join(' → ')})`);
  }
});

test('noutras páginas que carregam o conexao.js (perfil, configurações) nada arranca', async () => {
  const p = pagina({ comApp: false });
  p.chegaSnapshot(); p.carregarModulo(); p.render();
  await p.passar(20000);
  assert.equal(p.pedidos.length, 0);
  assert.deepEqual(p.erros, []);
});

test('detetor de paragem: pedido pendurado → aviso aos 8 s com «Tentar novamente», que funciona; a resposta velha é ignorada', async () => {
  const p = pagina();
  p.chegaSnapshot(); p.carregarModulo();
  await p.passar(7900);
  assert.equal(p.esqueleto(), true, 'antes dos 8 s não se mexe no ecrã');
  assert.equal(p.erros.length, 0);
  await p.passar(200);
  assert.equal(p.esqueleto(), false);
  assert.match(p.app.textContent, /demorando a abrir/);
  assert.equal(p.app.getAttribute('aria-busy'), null, 'com aria-busy o leitor de ecrã não anunciava o aviso');
  assert.equal(p.erros.length, 1);
  assert.match(p.erros[0], /\[Opy\] Conexão/);
  await p.botaoRepetir().clicar();
  assert.equal(p.esqueleto(), true, 'volta a mostrar que está a carregar');
  assert.equal(p.pedidos.length, 2);
  await p.responder(1, DADOS(5));
  assert.equal(p.cartoes(), 5);
  await p.responder(0, DADOS(1));
  assert.equal(p.cartoes(), 5, 'a resposta do 1.º pedido, que chegou tarde, não substitui a nova');
  await p.passar(20000);
  assert.equal(p.cartoes(), 5); assert.equal(p.erros.length, 1);
});

test('detetor de paragem: repetir e voltar a parar mostra o aviso outra vez; uma resposta tardia substitui o aviso', async () => {
  const p = pagina();
  p.chegaSnapshot(); p.carregarModulo();
  await p.passar(8000); await p.botaoRepetir().clicar(); await p.passar(8000);
  assert.ok(p.botaoRepetir(), '2.º aviso');
  assert.equal(p.erros.length, 2);
  await p.responder(1);
  assert.equal(p.cartoes(), 3); assert.equal(p.botaoRepetir(), undefined);
});

test('detetor de paragem: em rede lenta, repetir não deita fora a resposta do 1.º pedido; serve a primeira a chegar', async () => {
  const p = pagina();
  p.chegaSnapshot(); p.carregarModulo();
  await p.passar(8000); await p.botaoRepetir().clicar();
  assert.equal(p.pedidos.length, 2);
  await p.responder(0, DADOS(3));           // a resposta do 1.º pedido chega logo a seguir ao clique
  assert.equal(p.cartoes(), 3, 'senão, numa rede com respostas > 8 s, quem clica a cada aviso nunca vê o conteúdo');
  await p.responder(1, DADOS(5)); p.render();
  assert.equal(p.cartoes(), 3, 'a 2.ª resposta já não troca o que se está a ver'); assert.equal(p.pedidos.length, 2);
});

test('detetor de paragem: a resposta do 1.º pedido chega cortada a meio → não tapa a boa do 2.º', async () => {
  const p = pagina();
  p.chegaSnapshot(); p.carregarModulo();
  await p.passar(8000); await p.botaoRepetir().clicar();
  await p.responder(0, {});                 // a ligação caiu a meio do corpo: o apiGet() do preview.js devolve {} em vez de falhar
  assert.ok(p.esqueleto(), 'senão lia-se «Nenhum perfil neste recorte» com a resposta boa a caminho, que depois era ignorada');
  await p.responder(1, DADOS(5));
  assert.equal(p.cartoes(), 5);
});

test('detetor de paragem: não dispara em uso normal nem por cima do erro que já se mostra', async () => {
  const bom = pagina();
  bom.chegaSnapshot(); bom.carregarModulo(); await bom.passar(3000); await bom.responder(0); await bom.passar(20000);
  assert.equal(bom.cartoes(), 3); assert.deepEqual(bom.erros, []);
  const mau = pagina();
  mau.chegaSnapshot(); mau.carregarModulo(); mau.pedidos[0].falhar(Error('Você está sem internet.')); await mau.vez(); await mau.vez();
  assert.match(mau.app.textContent, /Você está sem internet/);
  await mau.passar(20000);
  assert.match(mau.app.textContent, /Você está sem internet/, 'o erro concreto fica'); assert.deepEqual(mau.erros, []);
});

test('detetor de paragem: o snapshot principal nunca chegou → aviso; repetir pede o snapshot e monta, com 1 só pedido', async () => {
  // o snapshot chega pela rede (noutra tarefa): até lá o Conexão não pede nada, senão a faixa do telemóvel saía sem stories
  const p = pagina({ refresh: async x => { await x.vez(); assert.equal(x.pedidos.length, 0, 'pediu antes do snapshot'); x.chegaSnapshot(); } });
  p.carregarModulo();
  await p.passar(8000);
  assert.ok(p.botaoRepetir());
  assert.equal(p.pedidos.length, 0);
  await p.botaoRepetir().clicar(); await p.vez();
  assert.equal(p.ponte.state, SNAPSHOT, 'sem o snapshot o resto da página (nome, contadores, stories) continuava vazio');
  assert.equal(p.pedidos.length, 1);
  await p.responder(0);
  assert.equal(p.cartoes(), 3);
  // e se o snapshot voltar a falhar, o Conexão tenta à mesma em vez de ficar parado
  const q = pagina();
  q.carregarModulo(); await q.passar(8000); await q.botaoRepetir().clicar(); await q.vez();
  assert.equal(q.pedidos.length, 1);
});

test('detetor de paragem: com raio preferido diferente (pedido refeito), repetir também não deita fora a resposta quase pronta', async () => {
  const p = pagina(); p.carregarModulo(); p.chegaSnapshot();
  const pref100 = n => { const d = DADOS(n); d.myPrefs = { ...d.myPrefs, defaultRadiusKm: 100 }; return d; };
  await p.passar(8000); await p.botaoRepetir().clicar();
  await p.responder(0, pref100(3));
  assert.deepEqual(p.pedidos.map(x => Number(x.q.radiusKm)), [50, 50, 100], 'a preferência chegou: refaz o pedido com o raio da pessoa');
  await p.responder(1, pref100(9));
  assert.equal(p.cartoes(), 0, 'a resposta com o raio antigo não se desenha por baixo do filtro de 100 km');
  await p.passar(8000); await p.botaoRepetir().clicar();
  assert.equal(p.pedidos.length, 4);
  await p.responder(2, pref100(5));
  assert.equal(p.cartoes(), 5, 'serve a primeira resposta com o raio certo, mesmo a de um pedido já repetido');
  await p.responder(3, pref100(7));
  assert.equal(p.cartoes(), 5, 'a outra, mais tarde, não mexe no ecrã');
});

test('detetor de paragem: os dados chegam mas o desenho falha → aviso aos 8 s, com saída', async () => {
  const p = pagina(); p.carregarModulo();
  // Pela função pública que espera pelo pedido e apanha a exceção do desenho (no mount() ela ficaria solta e o node:test acusava).
  const pedido = p.g.OpyConexao.disableGeolocation(); await p.vez();
  p.ponte.state = SNAPSHOT;
  const partido = DADOS(1); partido.profiles = [null];
  await p.responder(0, partido); await pedido;
  assert.match(p.avisos.join('|'), /null/, 'o desenho rebentou mesmo');
  assert.ok(p.esqueleto(), 'o desenho falhou: o ecrã ainda só tem o esqueleto');
  await p.passar(8000);
  assert.ok(p.botaoRepetir(), 'a pessoa vê o aviso e o botão');
  await p.botaoRepetir().clicar(); await p.responder(1, DADOS(4));
  assert.equal(p.cartoes(), 4, 'repetir com dados bons desenha');
});

test('detetor de paragem: um pedido falha com o outro ainda à espera → o velho não tapa a espera; o que chegar desenha', async () => {
  const abrir = async () => { const p = pagina(); p.chegaSnapshot(); p.carregarModulo(); await p.passar(8000); await p.botaoRepetir().clicar(); return p; };
  const falhar = async (p, i) => { p.pedidos[i].falhar(new Error('Falha simulada')); await p.vez(); await p.vez(); };
  const a = await abrir(); await falhar(a, 0);
  assert.ok(a.esqueleto(), 'falhou o 1.º, já repetido: continua à espera do 2.º, sem mensagem de erro'); assert.doesNotMatch(a.app.textContent, /Falha simulada/);
  await a.responder(1, DADOS(4)); assert.equal(a.cartoes(), 4);
  const b = await abrir(); await falhar(b, 1);
  assert.match(b.app.textContent, /Falha simulada/, 'falhou o 2.º, o atual: diz o que se passa');
  await b.responder(0, DADOS(4)); assert.equal(b.cartoes(), 4, 'e o 1.º, ao chegar, substitui o erro');
});
