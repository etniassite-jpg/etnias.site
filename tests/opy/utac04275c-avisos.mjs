// UTAC 042.7.5c — «Avisos no aparelho»: a escolha de cada conta fica no aparelho ('opy-push-<id>') e vale nas visitas seguintes.
// Corre o CÓDIGO REAL dos dois ficheiros que têm de concordar, extraído deles e não copiado: pushCard() do preview.js (o
// botão das Configurações) e syncCallPush() do calls.js (a confirmação automática e a oferta no Chat).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const trecho = (f, re) => { const m = readFileSync(new URL('../../preview/' + f, import.meta.url), 'utf8').replace(/\r/g, '').match(re); assert.ok(m, `não encontrei em ${f}: ${re}`); return m[0]; };
const CARTAO = [/^const make = .*$/m, /^const button=.*$/m, /^let pushSub;.*$/m, /^function pushCard\(\)\{[\s\S]*?^\}/m].map(re => trecho('preview.js', re)).join('\n');
const NODE = trecho('calls.js', /^const node = .*$/m), SYNC = trecho('calls.js', /^\(function syncCallPush\(\) \{[\s\S]*?^\}\)\(\);/m);
const assentar = () => new Promise(r => setImmediate(r));

class El {
  constructor() { this.filhos = []; this.dataset = {}; this.style = {}; this.ouvintes = []; this.textContent = ''; }
  append(...c) { this.filhos.push(...c); for (const x of c) x.pai = this; }
  prepend(...c) { this.filhos.unshift(...c); for (const x of c) x.pai = this; }
  remove() { this.pai.filhos = this.pai.filhos.filter(x => x !== this); }
  setAttribute() {}
  addEventListener(_, f) { this.ouvintes.push(f); }
  botao(texto) { for (const x of this.filhos) { const b = x.textContent === texto ? x : x.botao(texto); if (b) return b; } return null; }
  clicar() { return this.onclick ? this.onclick() : Promise.all(this.ouvintes.map(f => f())); }
}

// Um aparelho: o que sobrevive entre visitas (permissão do browser, inscrição, localStorage) e as listas do servidor, por conta.
function aparelho({ permissao = 'default', inscrito = false, bloqueado = false } = {}) {
  let n = 0;
  const a = { permissao, inscricao: null, criadas: 0, listas: { ana: new Set(), bia: new Set() }, pedidos: [], semRede: false };
  const inscrever = () => { const endpoint = 'https://push.exemplo/' + ++n; return a.inscricao = { endpoint, toJSON: () => ({ endpoint }), unsubscribe: async () => { a.inscricao = null; } }; };
  if (inscrito) a.listas.ana.add(inscrever().endpoint);
  const pushManager = { getSubscription: async () => a.inscricao, subscribe: async () => { a.criadas++; return inscrever(); } };
  const pedir = async (conta, corpo) => {
    a.pedidos.push(corpo.action);
    if (a.semRede) throw Error('sem rede');
    if (corpo.action === 'push_subscribe') a.listas[conta].add(corpo.subscription.endpoint); else a.listas[conta].delete(corpo.endpoint);
  };
  const armazem = (m, nega) => { const ver = f => (...x) => { if (nega) throw Error('armazenamento bloqueado'); return f(...x); }; return { getItem: ver(k => m.get(k) ?? null), setItem: ver((k, v) => { m.set(k, String(v)); }) }; };
  const local = armazem(new Map(), bloqueado);
  // Uma visita = um separador novo: módulos carregados de novo e sessionStorage vazio.
  a.visita = (rota = 'home', conta = 'ana') => {
    const body = new El(), chat = new El(), erros = []; let cartao, corrida;
    body.dataset.previewRoute = rota; const state = { pushPublicKey: 'QUJD', me: { id: conta } };
    const g = { document: { body, createElement: () => new El(), getElementById: id => id === 'chat-workspace' ? chat : chat.filhos.find(x => x.id === id) || null },
      navigator: { userAgent: 'Android', serviceWorker: { ready: Promise.resolve({ pushManager }) } }, PushManager: class {},
      Notification: { get permission() { return a.permissao; }, requestPermission: async () => a.permissao = 'granted' },
      localStorage: local, sessionStorage: armazem(new Map()), atob, setTimeout: f => { corrida = f(); }, toast() {}, showError: m => erros.push(m),
      state, OpyShared: { state }, api: corpo => pedir(conta, corpo), fetch: (_url, o) => pedir(conta, JSON.parse(o.body)),
      render() { cartao = vm.runInContext('pushCard()', g); } };
    g.window = g; vm.createContext(g); vm.runInContext(CARTAO + '\n' + NODE, g);
    return { chat, erros,
      async sincronizar() { vm.runInContext(SYNC, g); await corrida; },
      async carregar(texto) { g.render(); await assentar(); const b = cartao.botao(texto); assert.ok(b, `falta o botão «${texto}»`); await b.clicar(); await assentar(); } };
  };
  a.visitar = async (rota, conta) => { a.pedidos.length = 0; const v = a.visita(rota, conta); await v.sincronizar(); return v; };
  return a;
}

test('«Desativar avisos» vale nas visitas seguintes: nada é inscrito nem enviado', async () => {
  const a = aparelho();
  await a.visita().carregar('Ativar avisos'); await a.visita().carregar('Desativar avisos');
  assert.equal(a.inscricao, null); assert.equal(a.listas.ana.size, 0);
  for (let i = 0; i < 2; i++) { await a.visitar(); assert.deepEqual([a.criadas, a.pedidos.length, a.listas.ana.size], [1, 0, 0]); }
});

test('sem escolha guardada, uma visita não envia nem cria nada, haja ou não inscrição no aparelho', async () => {
  for (const inscrito of [false, true]) {
    const a = aparelho({ permissao: 'granted', inscrito }), antes = a.inscricao;
    for (let i = 0; i < 2; i++) { await a.visitar(); assert.deepEqual([a.criadas, a.pedidos.length], [0, 0]); assert.equal(a.inscricao, antes); }
  }
});

test('quem ativou é confirmado no servidor, uma vez por visita, e a inscrição é refeita se o browser a perder', async () => {
  const a = aparelho(); await a.visita().carregar('Ativar avisos'); a.listas.ana.clear();
  const v = await a.visitar(); await v.sincronizar();
  assert.deepEqual(a.pedidos, ['push_subscribe']); assert.equal(a.listas.ana.size, 1); assert.equal(a.criadas, 1);
  a.inscricao = null; await a.visitar();
  assert.equal(a.criadas, 2); assert.ok(a.listas.ana.has(a.inscricao.endpoint));
});

test('aparelho partilhado: a escolha de uma conta não vale para a outra', async () => {
  const a = aparelho(); await a.visita().carregar('Ativar avisos');
  await a.visitar('home', 'bia'); assert.deepEqual([a.pedidos.length, a.listas.bia.size], [0, 0]);
  await a.visitar('messages', 'bia'); assert.deepEqual([a.pedidos.length, a.listas.bia.size], [0, 0]);
  await a.visitar(); assert.deepEqual(a.pedidos, ['push_subscribe'], 'a primeira conta continua como estava');
  await a.visita('home', 'bia').carregar('Desativar avisos'); await a.visitar('home', 'bia'); assert.equal(a.pedidos.length, 0);
});

test('ativar, desativar e voltar a ativar: manda sempre a última escolha', async () => {
  const a = aparelho();
  await a.visita().carregar('Ativar avisos'); await a.visita().carregar('Desativar avisos'); await a.visitar(); assert.equal(a.criadas, 1);
  await a.visita().carregar('Ativar avisos'); a.inscricao = null; await a.visitar(); assert.equal(a.criadas, 3);
});

test('Chat: «Ativar notificações» inscreve e conta como escolha; «Agora não» não inscreve nem volta a perguntar', async () => {
  const a = aparelho();
  const v = await a.visitar('messages'); assert.equal(a.criadas, 0);
  await v.chat.botao('Ativar notificações').clicar(); assert.equal(a.criadas, 1); assert.equal(v.chat.filhos.length, 0);
  a.inscricao = null; await a.visitar(); assert.equal(a.criadas, 2);
  const b = aparelho(); await (await b.visitar('messages')).chat.botao('Agora não').clicar();
  assert.equal((await b.visitar('messages')).chat.filhos.length, 0); assert.deepEqual([b.criadas, b.permissao], [0, 'default']);
});

test('desativar sem rede mostra o erro, e a visita seguinte não volta a enviar a inscrição', async () => {
  const a = aparelho(); await a.visita().carregar('Ativar avisos'); const v = a.visita();
  a.semRede = true; await v.carregar('Desativar avisos'); assert.deepEqual(v.erros, ['sem rede']);
  a.semRede = false; await a.visitar(); assert.deepEqual(a.pedidos, []);
});

test('armazenamento bloqueado: os botões funcionam na mesma e nada se inscreve sozinho', async () => {
  const a = aparelho({ bloqueado: true });
  await a.visita().carregar('Ativar avisos'); assert.equal(a.listas.ana.size, 1);
  await a.visitar(); assert.equal(a.pedidos.length, 0);
  const v = a.visita(); await v.carregar('Desativar avisos'); assert.deepEqual([a.listas.ana.size, v.erros.length], [0, 0]);
  await a.visitar(); assert.deepEqual([a.criadas, a.pedidos.length], [1, 0]);
});
