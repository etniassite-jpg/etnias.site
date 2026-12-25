(() => {
'use strict';
// Centro de gestão do Etnias. Dados de GET /api/community?view=admin; ações admin_* respondem com a visão atualizada.
const root = document.getElementById('admin-app'); if (!root) return;
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined && text !== null) e.textContent = text; if (cls) e.className = cls; return e; };
const svgEl = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
const fmtDate = t => t ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(t)) : '—';
const fmtDay = t => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(new Date(t));
const rel = t => { if (!t) return 'sem atividade'; const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`; };
let data = null, tab = location.hash.replace('#', '') || 'visao', query = '', busy = false;
let dashRange = '7d', dashMetric = 'members', drawerOpen = false, pendingCat = 'todas';
const tabs = [['visao', 'Visão geral'], ['pendencias', 'Pendências'], ['planos', 'Planos & Impulsos'], ['pagamentos', 'Etnias Pagamentos'], ['entregas', 'Etnias Entregas'], ['organizacao', 'Organização Etnias'], ['opy-paginas', 'OPY Páginas'], ['opy-blogs', 'OPY Blogs'], ['comunidades', 'OPY Comunidades'], ['eventos', 'OPY Eventos'], ['empregos', 'OPY Empregos'], ['coleta', 'OPY Coleta'], ['mercado', 'Mercado'], ['momentos', 'MOMENTOS'], ['guardiao', 'Guardião da Floresta'], ['fotografos', 'Fotógrafos Indígenas'], ['decisoes', 'Decisões'], ['alertas', 'Alertas'], ['pessoas', 'Pessoas'], ['conteudo', 'Conteúdo'], ['comunicados', 'Comunicados'], ['registro', 'Registro'], ['midia', 'Reações e figurinhas'], ['sons', 'Sons e Áudios'], ['branding', 'Cadastro e login'], ['traducoes', 'Traduções'], ['desenvolvimento', 'Desenvolvimento']];
const tabMeta = {
  visao: { icon: '📊', label: 'Visão geral' },
  pendencias: { icon: '🔔', label: 'Central de pendências' },
  planos: { icon: '🚀', label: 'Planos & Impulsos' },
  pagamentos: { icon: '💳', label: 'Etnias Pagamentos' },
  entregas: { icon: '🚚', label: 'Etnias Entregas' },
  organizacao: { icon: '👥', label: 'Organização Etnias' },
  'opy-paginas': { icon: '📄', label: 'OPY Páginas' },
  'opy-blogs': { icon: '✍️', label: 'OPY Blogs' },
  comunidades: { icon: '🌿', label: 'OPY Comunidades' },
  eventos: { icon: '📅', label: 'OPY Eventos' },
  empregos: { icon: '💼', label: 'OPY Empregos' },
  coleta: { icon: '🤝', label: 'OPY Coleta' },
  mercado: { icon: '🛍️', label: 'Mercado' },
  momentos: { icon: '🎬', label: 'MOMENTOS' },
  guardiao: { icon: '🛡️', label: 'Gestão do Guardião da Floresta' },
  fotografos: { icon: '📸', label: 'Fotógrafos Indígenas' },
  decisoes: { icon: '⚖️', label: 'Decisões' },
  alertas: { icon: '🚨', label: 'Alertas' },
  pessoas: { icon: '👥', label: 'Pessoas' },
  conteudo: { icon: '📝', label: 'Conteúdo' },
  comunicados: { icon: '📢', label: 'Comunicados' },
  registro: { icon: '📜', label: 'Registro' },
  midia: { icon: '🎨', label: 'Reações e figurinhas' },
  sons: { icon: '🔊', label: 'Sons e Áudios' },
  branding: { icon: '🔐', label: 'Cadastro e login' },
  traducoes: { icon: '🌎', label: 'Traduções' },
  desenvolvimento: { icon: '🛠️', label: 'Desenvolvimento' }
};
const navGroups = [
  { id: 'principal', title: 'Principal', items: ['visao', 'pendencias', 'planos', 'pagamentos', 'entregas', 'organizacao'] },
  { id: 'ecossistema', title: 'Ecossistema Opy', items: ['opy-paginas', 'opy-blogs', 'comunidades', 'eventos', 'empregos', 'coleta', 'mercado', 'momentos', 'guardiao', 'fotografos'] },
  { id: 'moderacao', title: 'Moderação & Pessoas', items: ['decisoes', 'alertas', 'pessoas', 'conteudo', 'comunicados', 'registro'] },
  { id: 'sistema', title: 'Identidade & Sistema', items: ['midia', 'sons', 'branding', 'traducoes', 'desenvolvimento'] }
];
// Painel de traduções (GET /api/community?view=i18n). Quem só traduz entra direto nele.
let idata = null, ilang = '', ifilter = 'faltando', iquery = '', ipage = 0, translatorOnly = false, fotografosOnly = false, guardiaoOnly = false;
// Rascunhos de tradução por frase: sobrevivem ao redesenho da lista ao enviar uma sugestão ou buscar.
const idrafts = new Map();
async function api18(body) {
  const r = await fetch('/api/community?view=i18n', { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(j.error || 'Não foi possível concluir.'), { status: r.status });
  return j;
}
async function act18(body, done) { if (busy) return; busy = true; try { idata = await api18(body); render(); toast(done); } catch (e) { toast(e.message, true); } finally { busy = false; } }

let fullLoaded = false, fullPromise = null;
async function api(body, extraParams = null) {
  const params = { view: guardiaoOnly ? 'guardiao_admin' : 'admin', ...(!guardiaoOnly && query ? { q: query } : {}), ...(extraParams || {}) };
  const url = '/api/community?' + new URLSearchParams(params);
  const r = await fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/entrar/?next=/admin/'; throw Error('Entre novamente.'); }
  if (!r.ok) throw Object.assign(Error(j.error || 'Não foi possível concluir.'), { status: r.status });
  return j;
}
function toast(msg, bad) { const t = el('p', msg, 'adm-toast' + (bad ? ' is-bad' : '')); t.setAttribute('role', bad ? 'alert' : 'status'); document.body.append(t); setTimeout(() => t.remove(), 4200); }
async function act(body, done) { if (busy) return; busy = true; try { data = await api(body); fullLoaded = !data?._lite; render(); toast(done); } catch (e) { toast(e.message, true); } finally { busy = false; } }
function prefetchFull() {
  if (fullLoaded || guardiaoOnly || fotografosOnly || translatorOnly) return Promise.resolve();
  if (fullPromise) return fullPromise;
  fullPromise = api().then(res => { data = res; fullLoaded = true; render(); }).catch(() => {}).finally(() => { fullPromise = null; });
  return fullPromise;
}
async function load(forceFull = false) {
  try {
    guardiaoOnly = false;
    const useLite = !forceFull && !fullLoaded && !query;
    const liteParams = tab && tab !== 'visao' ? { lite: 1, tab } : { lite: 1 };
    data = await api(null, useLite ? liteParams : null);
    fullLoaded = !data?._lite;
    translatorOnly = false; fotografosOnly = false;
    if (tab === 'traducoes') idata = await api18();
    render();
    if (data?._lite) setTimeout(() => { if (!fullLoaded && !busy) prefetchFull(); }, 150);
  }
  catch (e) {
    // Quem tem acesso exclusivo ao Guardião, Fotógrafos ou Traduções entra direto no seu módulo, sem acesso ao resto do painel.
    if (e.status !== 403) { if (data) toast(e.message, true); else root.replaceChildren(el('div', e.message, 'adm-denied')); return; }
    const [gRes, fRes, iRes] = await Promise.allSettled([
      fetch('/api/community?view=guardiao_admin', { credentials: 'same-origin', cache: 'no-store' }).then(async r => ({ ok: r.ok, d: await r.json().catch(() => ({})) })),
      fetch('/api/community?view=fotografos', { credentials: 'same-origin', cache: 'no-store' }).then(async r => ({ ok: r.ok, d: await r.json().catch(() => ({})) })),
      api18()
    ]);
    if (gRes.status === 'fulfilled' && gRes.value.ok && gRes.value.d?.guardiaoAdmin) {
      const gd = gRes.value.d;
      guardiaoOnly = true; fotografosOnly = false; translatorOnly = false; tab = 'guardiao';
      data = { viewer: gd.viewer || { name: '' }, role: gd.role || 'guardiao', level: gd.role || 'guardiao', guardiaoAdmin: gd.guardiaoAdmin, openAlerts: 0 };
      render();
      return;
    }
    if (fRes.status === 'fulfilled' && fRes.value.ok && fRes.value.d?.isFotogravosAdmin) {
      fotografosOnly = true; translatorOnly = false; tab = 'fotografos';
      data = { viewer: { name: '' }, role: 'fotografos', openAlerts: 0 };
      render();
      return;
    }
    if (iRes.status === 'fulfilled') {
      idata = iRes.value; translatorOnly = true; tab = 'traducoes'; data = { viewer: { name: '' }, role: 'translator', openAlerts: 0 }; render();
      return;
    }
    root.replaceChildren(el('div', e.message, 'adm-denied'));
  }
}

// Diálogo único para pedir motivo (e prazo, na suspensão): toda ação fica registrada com o porquê.
function ask({ title, help, needDays = false, confirm = 'Confirmar', danger = false, allowForever = false }) {
  return new Promise(resolve => {
    const d = el('dialog', undefined, 'adm-dialog'); const f = el('form'); f.method = 'dialog';
    f.append(el('h2', title)); if (help) f.append(el('p', help, 'adm-muted'));
    let days;
    if (needDays) { const l = el('label', 'Prazo'); days = el('select'); for (const [v, t] of [[1, '1 dia'], [3, '3 dias'], [7, '7 dias'], [30, '30 dias'], ...(allowForever ? [[0, 'Sem prazo (até reativar)']] : [])]) { const o = el('option', t); o.value = v; days.append(o); } days.value = '7'; l.append(days); f.append(l); }
    const l2 = el('label', 'Motivo (fica no registro de transparência)'); const reason = el('textarea'); reason.maxLength = 300; reason.rows = 3; reason.required = true; l2.append(reason); f.append(l2);
    const row = el('div', undefined, 'adm-dialog-actions'); const cancel = el('button', 'Cancelar', 'adm-btn'); cancel.value = 'cancel'; cancel.formNoValidate = true; const ok = el('button', confirm, 'adm-btn ' + (danger ? 'is-danger' : 'is-primary')); ok.value = 'ok';
    row.append(cancel, ok); f.append(row); d.append(f); document.body.append(d);
    d.addEventListener('close', () => { const v = d.returnValue === 'ok' ? { reason: reason.value.trim(), days: days ? Number(days.value) : undefined } : null; d.remove(); resolve(v); });
    d.showModal(); reason.focus();
  });
}
function btn(label, fn, cls = '') { const b = el('button', label, 'adm-btn ' + cls); b.type = 'button'; b.onclick = fn; return b; }
function pill(text, kind) { return el('span', text, 'adm-pill ' + (kind || '')); }
function personLink(name, key) { if (!key) return el('strong', name); const a = el('a', name); a.href = '/perfil/?u=' + encodeURIComponent(key); return a; }
async function suspend(p) { const r = await ask({ title: 'Suspender ' + p.name, help: 'A sessão é encerrada na hora e o motivo aparece ao tentar entrar.', needDays: true, confirm: 'Suspender', danger: true, allowForever: data.role === 'admin' }); if (r) act({ action: 'admin_suspend', userKey: p.key, days: r.days, reason: r.reason }, 'Conta de ' + p.name + ' suspensa.'); }
// Recuperação de senha sem e-mail: a pessoa pede por um canal conhecido (WhatsApp, ligação), a administração emite uma senha
// provisória e a passa pelo mesmo canal. A senha aparece uma única vez, aqui.
async function resetPassword(p) {
  const r = await ask({ title: 'Nova senha para ' + p.name, help: 'A senha atual deixa de valer, todos os aparelhos saem e a pessoa terá de criar uma senha nova na primeira entrada. Só faça isso a pedido da própria pessoa.', confirm: 'Gerar senha provisória', danger: true });
  if (!r || busy) return; busy = true;
  try {
    data = await api({ action: 'admin_reset_password', userKey: p.key, reason: r.reason }); render();
    const d = el('dialog', undefined, 'adm-dialog'); d.append(el('h2', 'Senha provisória de ' + p.name), el('p', data.whatsappSent ? 'Senha provisória enviada automaticamente para o WhatsApp cadastrado. Também exibida abaixo (vale por 48 horas).' : 'Passe à pessoa por um canal seguro. Ela não aparece de novo e vale por 48 horas.', 'adm-muted'));
    const code = el('output', data.temporaryPassword, 'adm-code'); d.append(code);
    const row = el('div', undefined, 'adm-dialog-actions');
    row.append(btn('Copiar', async () => { try { await navigator.clipboard.writeText(data.temporaryPassword); toast('Senha copiada.'); } catch { toast('Não foi possível copiar; anote a senha.', true); } }), btn('Fechar', () => d.close(), 'is-primary'));
    d.append(row); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  } catch (e) { toast(e.message, true); } finally { busy = false; }
}
async function reactivate(p) { const r = await ask({ title: 'Reativar ' + p.name, confirm: 'Reativar' }); if (r) act({ action: 'admin_reactivate', userKey: p.key, reason: r.reason }, 'Conta de ' + p.name + ' reativada.'); }
// Suspensa: some das listas, do feed e das ações para todos até reativar. O motivo fica no Registro.
function spaceToggle(kind, item) {
  const what = kind === 'community' ? 'comunidade' : 'Página';
  const cell = el('div', undefined, 'adm-actions');
  if (item.suspended) { const p = pill('Suspensa', 'is-danger'); p.title = item.suspended.reason; cell.append(p, btn('Reativar', async () => { const r = await ask({ title: 'Reativar ' + what + ' ' + item.name, help: 'Volta a aparecer para todos.', confirm: 'Reativar' }); if (r) act({ action: 'admin_reactivate_space', kind, id: item.id, reason: r.reason }, 'Reativada.'); })); }
  else cell.append(btn('Suspender', async () => { const r = await ask({ title: 'Suspender ' + what + ' ' + item.name, help: 'Some das listas, do feed e das ações para todos até ser reativada. O motivo fica no registro.', confirm: 'Suspender', danger: true }); if (r) act({ action: 'admin_suspend_space', kind, id: item.id, reason: r.reason }, 'Suspensa.'); }, 'is-danger-ghost'));
  return cell;
}
async function removePost(id, who) { const r = await ask({ title: 'Remover publicação de ' + who, help: 'A publicação some para todos. O motivo fica registrado.', confirm: 'Remover', danger: true }); if (r) act({ action: 'admin_remove_post', postId: id, reason: r.reason }, 'Publicação removida.'); }

function kpiCard(label, value, cur, prev, note) {
  const c = el('section', undefined, 'adm-kpi'); c.append(el('h3', label), el('p', String(value), 'adm-kpi-value'));
  if (cur !== undefined) { const diff = cur - prev; const pct = prev ? Math.round(diff / prev * 100) : (cur ? 100 : 0); c.append(el('p', (diff >= 0 ? '▲ ' : '▼ ') + cur + ' em 7 dias' + (prev || cur ? ` (${diff >= 0 ? '+' : '−'}${Math.abs(pct)}% vs. semana anterior)` : ''), 'adm-delta ' + (diff > 0 ? 'is-up' : diff < 0 ? 'is-down' : ''))); }
  if (note) c.append(el('p', note, 'adm-muted')); return c;
}
function chart(title, values, days) {
  const c = el('section', undefined, 'adm-card adm-chart'); c.append(el('h3', title));
  const max = Math.max(1, ...values), total = values.reduce((a, b) => a + b, 0); c.append(el('p', total + ' nos últimos 30 dias', 'adm-muted'));
  const svg = svgEl('svg'); svg.setAttribute('viewBox', '0 0 300 90'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `${title}: ${total} nos últimos 30 dias`);
  values.forEach((v, i) => { const h = Math.max(v ? 4 : 1, Math.round(v / max * 76)); const r = svgEl('rect'); r.setAttribute('x', i * 10 + 1); r.setAttribute('y', 80 - h); r.setAttribute('width', 8); r.setAttribute('height', h); r.setAttribute('rx', 2); r.setAttribute('class', v ? 'adm-bar' : 'adm-bar is-zero'); const t = svgEl('title'); t.textContent = fmtDay(days[i]) + ': ' + v; r.append(t); svg.append(r); });
  c.append(svg); const axis = el('div', undefined, 'adm-axis'); axis.append(el('span', fmtDay(days[0])), el('span', 'hoje')); c.append(axis); return c;
}
function alertCard(a) {
  const c = el('article', undefined, 'adm-alert' + (a.status !== 'aberto' ? ' is-closed' : ''));
  const head = el('div', undefined, 'adm-alert-head'); head.append(pill(a.severity === 'alta' ? 'Prioridade alta' : 'Atenção', a.severity === 'alta' ? 'is-danger' : 'is-warn'), el('strong', a.kind), el('small', fmtDate(a.at), 'adm-muted'));
  c.append(head);
  const who = el('p'); who.append('Envolve: ', personLink(a.targetName, a.targetKey)); if (a.targetSuspended) who.append(' ', pill('conta suspensa', 'is-muted')); if (a.community) who.append(' · comunidade ' + a.community); c.append(who);
  if (a.excerpt) c.append(el('blockquote', a.excerpt));
  c.append(el('p', `Motivo: ${a.reason} · por ${a.reporter}`, 'adm-muted'));
  if (a.status !== 'aberto') { c.append(el('p', `${a.status === 'resolvido' ? 'Resolvido' : 'Dispensado'} por ${a.resolvedBy} em ${fmtDate(a.resolvedAt)}`, 'adm-muted')); return c; }
  const row = el('div', undefined, 'adm-actions');
  row.append(btn('Resolver', async () => { const r = await ask({ title: 'Resolver alerta', help: 'Descreva o que foi feito.', confirm: 'Resolver' }); if (r) act({ action: 'admin_resolve_alert', alertId: a.id, status: 'resolvido', reason: r.reason }, 'Alerta resolvido.'); }, 'is-primary'));
  row.append(btn('Dispensar', async () => { const r = await ask({ title: 'Dispensar alerta', help: 'Use quando não houver violação das regras.', confirm: 'Dispensar' }); if (r) act({ action: 'admin_resolve_alert', alertId: a.id, status: 'dispensado', reason: r.reason }, 'Alerta dispensado.'); }));
  if (a.postId) row.append(btn('Remover publicação', () => removePost(a.postId, a.targetName), 'is-danger'));
  if (a.targetKey && !a.targetSuspended && a.targetKey.startsWith('id:')) row.append(btn('Suspender pessoa', () => suspend({ key: a.targetKey, name: a.targetName }), 'is-danger-ghost'));
  c.append(row); return c;
}
function table(headers, rows) {
  const wrap = el('div', undefined, 'adm-table-wrap'); const t = el('table', undefined, 'adm-table'); const th = el('thead'); const tr = el('tr'); headers.forEach(h => tr.append(el('th', h))); th.append(tr); t.append(th);
  const tb = el('tbody'); rows.forEach(r => { const row = el('tr'); r.forEach(cell => { const td = el('td'); if (cell instanceof Node) td.append(cell); else td.textContent = String(cell); row.append(td); }); tb.append(row); }); t.append(tb); wrap.append(t); return wrap;
}
const views = {
  // Decisões que dependem da equipe: verificação de perfil (administração e moderação), pagamentos de plano e de campanha (só administração).
  decisoes() {
    const q = data.filas || { verificacoes: [], planos: [], campanhas: [] };
    const box = el('div'); box.append(el('p', 'Toda decisão fica no registro de transparência. Plano e verificação são independentes: aprovar um pagamento não dá selo.', 'adm-muted'));
    const sec = (title, items, empty, row) => { const s = el('section', undefined, 'adm-card'); s.append(el('h3', title + (items.length ? ' (' + items.length + ')' : ''))); if (!items.length) s.append(el('p', empty, 'adm-empty')); items.forEach(i => s.append(row(i))); box.append(s); };
    sec('Pedidos de verificação', q.verificacoes, 'Nenhum pedido em análise.', v => {
      const c = el('article', undefined, 'adm-alert'); c.append(personLink(v.name, v.userKey), el('p', v.message), el('small', 'Pedido em ' + fmtDay(v.createdAt), 'adm-muted'));
      if (v.link) { const a = el('a', v.link, 'adm-link'); a.href = v.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; c.append(a); }
      const row = el('div', undefined, 'adm-actions');
      row.append(btn('Aprovar', async () => { const r = await ask({ title: 'Aprovar verificação de ' + v.name, help: 'O selo aparece no perfil e nas publicações.', confirm: 'Aprovar' }); if (r) act({ action: 'admin_verification_decide', requestId: v.id, decision: 'aprovar', reason: r.reason }, 'Verificação aprovada.'); }, 'is-primary'));
      row.append(btn('Rejeitar', async () => { const r = await ask({ title: 'Rejeitar verificação de ' + v.name, help: 'O motivo é mostrado à pessoa.', confirm: 'Rejeitar', danger: true }); if (r) act({ action: 'admin_verification_decide', requestId: v.id, decision: 'rejeitar', reason: r.reason }, 'Verificação rejeitada.'); }, 'is-danger-ghost'));
      c.append(row); return c;
    });
    const payNote = q.pagamentoTeste ? 'Ambiente de teste: confirmar ativa com pagamento de TESTE.' : 'Sem meio de pagamento aprovado, confirmar fica indisponível; só é possível recusar.';
    sec('Pedidos de plano', q.planos, q.contratacaoAberta ? 'Nenhum pedido aguardando pagamento.' : 'Contratação de planos fechada até a aprovação de preços e pagamento.', r => {
      const c = el('article', undefined, 'adm-alert'); c.append(personLink(r.name, r.userKey), el('p', 'Plano ' + r.plan + (r.teste ? ' · teste' : '')), el('small', 'Pedido em ' + fmtDay(r.createdAt) + ' · ' + payNote, 'adm-muted'));
      if (data.role === 'admin') { const row = el('div', undefined, 'adm-actions');
        row.append(btn('Confirmar pagamento', async () => { const x = await ask({ title: 'Confirmar pagamento do plano ' + r.plan, help: payNote, confirm: 'Confirmar' }); if (x) act({ action: 'admin_plan_decide', requestId: r.id, decision: 'confirmar', reason: x.reason }, 'Plano ativado.'); }, 'is-primary'));
        row.append(btn('Recusar', async () => { const x = await ask({ title: 'Recusar pedido de plano', confirm: 'Recusar', danger: true }); if (x) act({ action: 'admin_plan_decide', requestId: r.id, decision: 'recusar', note: x.reason, reason: x.reason }, 'Pedido recusado.'); }, 'is-danger-ghost'));
        c.append(row); }
      return c;
    });
    sec('Campanhas aguardando pagamento', q.campanhas, 'Nenhuma campanha aguardando pagamento.', b => {
      const c = el('article', undefined, 'adm-alert'); c.append(el('strong', b.name), el('p', b.excerpt), el('small', new Intl.NumberFormat('pt-BR', { style: 'currency', currency: b.currency || 'BRL' }).format(b.budgetCents / 100) + ' · ' + b.days + ' dias' + (b.teste ? ' · teste' : '') + ' · ' + payNote, 'adm-muted'));
      if (data.role === 'admin') { const row = el('div', undefined, 'adm-actions');
        if (b.teste && q.pagamentoTeste) row.append(btn('Confirmar pagamento de teste', async () => { const x = await ask({ title: 'Ativar campanha com pagamento de teste', help: 'Nada é cobrado. A campanha aparece como Patrocinado (teste).', confirm: 'Ativar' }); if (x) act({ action: 'admin_boost_decide', boostId: b.id, decision: 'confirmar_teste', reason: x.reason }, 'Campanha ativada (teste).'); }, 'is-primary'));
        row.append(btn('Recusar', async () => { const x = await ask({ title: 'Recusar campanha', help: 'O motivo é mostrado à pessoa.', confirm: 'Recusar', danger: true }); if (x) act({ action: 'admin_boost_decide', boostId: b.id, decision: 'recusar', note: x.reason, reason: x.reason }, 'Campanha recusada.'); }, 'is-danger-ghost'));
        c.append(row); }
      return c;
    });
    return box;
  },
  visao() {
    const k = data.kpis, h = data.health || {}, ps = data.pendingSummary || {};
    const fmtN = n => new Intl.NumberFormat('pt-BR').format(Number(n || 0));
    const fmtCur = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(c || 0) / 100);
    const fmtUp = sec => { const s = Number(sec || 0); const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60); return d > 0 ? `${d}d ${hh}h` : hh > 0 ? `${hh}h ${mm}m` : `${mm}m`; };
    const deltaLabel = (nowV, prevV) => {
      if (nowV === undefined || prevV === undefined) return '';
      if (!prevV) return nowV > 0 ? `+${fmtN(nowV)} recente` : 'estável';
      const pct = Math.round(((nowV - prevV) / prevV) * 100);
      return pct === 0 ? 'estável' : `${pct > 0 ? '+' : ''}${pct}%`;
    };
    const execTile = ({ icon, label, value, sub, delta, deltaUp, targetTab }) => {
      const tile = el(targetTab ? 'button' : 'div', undefined, 'adm-kpi-tile');
      if (targetTab) { tile.type = 'button'; tile.onclick = () => go(targetTab); }
      const top = el('div', undefined, 'adm-kpi-tile-top');
      top.append(el('span', icon, 'adm-kpi-icon'));
      if (delta) top.append(el('span', delta, 'adm-kpi-delta' + (deltaUp > 0 ? ' is-up' : deltaUp < 0 ? ' is-down' : '')));
      tile.append(top, el('strong', value, 'adm-kpi-num'), el('span', label, 'adm-kpi-lbl'));
      if (sub) tile.append(el('small', sub, 'adm-muted'));
      return tile;
    };

    const box = el('div', undefined, 'adm-dash');
    const activeKpi = dashRange === '30d' && k.active30d ? k.active30d : k.active;
    const activeSub = dashRange === '30d' ? 'interagiram em 30 dias' : 'interagiram em 7 dias';

    // Banner executivo de boas-vindas
    const hero = el('section', undefined, 'adm-hero');
    const heroText = el('div', undefined, 'adm-hero-text');
    heroText.append(
      el('span', 'Centro Administrativo · Grande Aldeia Digital', 'adm-hero-eyebrow'),
      el('h2', `Boas-vindas, ${data.viewer?.name || 'Administração'}`),
      el('p', `${fmtN(activeKpi?.now)} pessoas ativas (${activeSub}) · ${fmtN(ps.total || 0)} pendências aguardando atenção · ${fmtN(k.stories?.active)} stories no ar.`)
    );
    const heroActs = el('div', undefined, 'adm-hero-actions');
    const bPend = btn(`Revisar pendências (${ps.total || 0})`, () => go('pendencias'), 'is-primary');
    const bCom = btn('Novo comunicado', () => go('comunicados'));
    const bRed = el('a', 'Ver rede pública', 'adm-btn'); bRed.href = '/';
    heroActs.append(bPend, bCom, bRed);
    hero.append(heroText, heroActs);
    box.append(hero);

    // 5 KPI cards clicáveis
    const kpiRow = el('section', undefined, 'adm-kpi-row');
    kpiRow.setAttribute('aria-label', 'Indicadores principais');
    kpiRow.append(
      execTile({ icon: '👥', label: 'Membros totais', value: fmtN(k.members?.total), sub: `+${fmtN(dashRange === '30d' ? (k.new30d ?? k.members?.now) : k.members?.now)} no período`, delta: deltaLabel(k.members?.now, k.members?.before), deltaUp: (k.members?.now || 0) - (k.members?.before || 0), targetTab: 'pessoas' }),
      execTile({ icon: '🔥', label: 'Pessoas ativas', value: fmtN(activeKpi?.now), sub: activeSub, delta: deltaLabel(activeKpi?.now, activeKpi?.before), deltaUp: (activeKpi?.now || 0) - (activeKpi?.before || 0), targetTab: 'pessoas' }),
      execTile({ icon: '📝', label: 'Publicações', value: fmtN(k.posts?.total), sub: `${fmtN(k.comments?.total)} comentários · ${fmtN(k.messages?.total)} DMs`, delta: deltaLabel(k.posts?.now, k.posts?.before), deltaUp: (k.posts?.now || 0) - (k.posts?.before || 0), targetTab: 'conteudo' }),
      execTile({ icon: '🌿', label: 'Ecossistema', value: fmtN((k.communities?.total || 0) + (k.pagesTotal || 0) + (k.blogsTotal || 0)), sub: `${fmtN(k.communities?.total)} com. · ${fmtN(k.pagesTotal)} pág. · ${fmtN(k.blogsTotal)} blogs`, delta: 'ativo', deltaUp: 1, targetTab: 'comunidades' }),
      execTile({ icon: '🛍️', label: 'Mercado & Pedidos', value: fmtN(k.productsTotal ?? data.marketAdmin?.kpis?.productsTotal ?? 0), sub: `${fmtN(k.ordersTotal || 0)} pedidos · ${fmtCur(k.salesCents)}`, delta: `${fmtN(ps.market || 0)} pend.`, deltaUp: (ps.market || 0) > 0 ? -1 : 1, targetTab: 'mercado' })
    );
    box.append(kpiRow);

    // Linha intermediária: Gráfico SVG de crescimento + Rosca do ecossistema
    const mid = el('div', undefined, 'adm-dash-mid');

    // Gráfico Área + Polyline
    const growthCard = el('section', undefined, 'adm-card adm-chart-panel');
    const gHead = el('div', undefined, 'adm-card-head');
    const gTitle = el('div'); gTitle.append(el('h3', 'Crescimento da rede'), el('p', 'Evolução diária real baseada nos registros do servidor.', 'adm-muted'));
    const gCtrls = el('div', undefined, 'adm-seg-wrap');
    const mGroup = el('div', undefined, 'adm-seg');
    [['members', 'Membros'], ['posts', 'Publicações'], ['messages', 'Mensagens']].forEach(([mKey, mLbl]) => {
      const b = btn(mLbl, () => { dashMetric = mKey; render(); }, dashMetric === mKey ? 'is-active' : '');
      mGroup.append(b);
    });
    const rGroup = el('div', undefined, 'adm-seg');
    [['7d', '7 dias'], ['30d', '30 dias']].forEach(([rKey, rLbl]) => {
      const b = btn(rLbl, () => { dashRange = rKey; render(); }, dashRange === rKey ? 'is-active' : '');
      rGroup.append(b);
    });
    gCtrls.append(mGroup, rGroup);
    gHead.append(gTitle, gCtrls);

    const allDays = data.series?.days || [];
    const allVals = data.series?.[dashMetric] || [];
    const sliceLen = dashRange === '7d' ? 7 : Math.min(30, allVals.length);
    const sDays = allDays.slice(-sliceLen);
    const sVals = allVals.slice(-sliceLen);
    const sMax = Math.max(1, ...sVals);
    const sSum = sVals.reduce((a, b) => a + b, 0);

    const svgW = 580, svgH = 175, padL = 30, padR = 12, padT = 16, padB = 26;
    const plotW = svgW - padL - padR, plotH = svgH - padT - padB;
    const svg = svgEl('svg'); svg.setAttribute('viewBox', `0 0 ${svgW} ${svgH}`); svg.classList.add('adm-area-svg');
    [0, 0.5, 1].forEach(frac => {
      const y = padT + plotH * (1 - frac);
      const gl = svgEl('line'); gl.setAttribute('x1', String(padL)); gl.setAttribute('x2', String(svgW - padR)); gl.setAttribute('y1', y.toFixed(1)); gl.setAttribute('y2', y.toFixed(1)); gl.setAttribute('class', 'adm-gridline'); svg.append(gl);
      const lbl = svgEl('text'); lbl.setAttribute('x', String(padL - 6)); lbl.setAttribute('y', (y + 3).toFixed(1)); lbl.setAttribute('text-anchor', 'end'); lbl.setAttribute('class', 'adm-axis-lbl'); lbl.textContent = String(Math.round(sMax * frac)); svg.append(lbl);
    });
    if (sVals.length) {
      const pts = sVals.map((v, idx) => {
        const x = sVals.length === 1 ? padL + plotW / 2 : padL + (idx / (sVals.length - 1)) * plotW;
        const y = padT + plotH - (v / sMax) * plotH;
        return [x, y, v, sDays[idx]];
      });
      const areaD = `M ${pts[0][0].toFixed(1)},${(padT + plotH).toFixed(1)} ` + pts.map(p => `L ${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ') + ` L ${pts[pts.length - 1][0].toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
      const area = svgEl('path'); area.setAttribute('d', areaD); area.setAttribute('class', 'adm-area-fill');
      const poly = svgEl('polyline'); poly.setAttribute('fill', 'none'); poly.setAttribute('points', pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')); poly.setAttribute('class', 'adm-area-line');
      svg.append(area, poly);
      pts.forEach(([x, y, v, dayTs]) => {
        const dot = svgEl('circle'); dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', y.toFixed(1)); dot.setAttribute('r', sVals.length <= 10 ? '4' : '2.8'); dot.setAttribute('class', 'adm-area-dot');
        const tip = svgEl('title'); tip.textContent = `${fmtDay(dayTs)} · ${v}`; dot.append(tip); svg.append(dot);
      });
      const labelIndices = sDays.length <= 7 ? sDays.map((_, i) => i) : [0, Math.floor(sDays.length / 2), sDays.length - 1];
      labelIndices.forEach(idx => {
        const tx = svgEl('text'); tx.setAttribute('x', pts[idx][0].toFixed(1)); tx.setAttribute('y', String(svgH - 6)); tx.setAttribute('text-anchor', idx === 0 ? 'start' : idx === sDays.length - 1 ? 'end' : 'middle'); tx.setAttribute('class', 'adm-axis-lbl'); tx.textContent = fmtDay(sDays[idx]); svg.append(tx);
      });
    }
    growthCard.append(gHead, el('div', `Total nos últimos ${sliceLen} dias: ${fmtN(sSum)} · pico diário: ${fmtN(sMax)}`, 'adm-chart-meta'), svg);

    // Rosca do Ecossistema
    const ecoCard = el('section', undefined, 'adm-card adm-donut-panel');
    ecoCard.append(el('h3', 'Distribuição do ecossistema'), el('p', 'Espaços e catálogos ativos no Etnias.site.', 'adm-muted'));
    const slices = [
      { label: 'Páginas', count: k.pagesTotal ?? data.pages?.length ?? 0, color: '#B84A27', tab: 'opy-paginas' },
      { label: 'Blogs & Artigos', count: (k.blogsTotal || 0) + (k.articlesTotal || 0), color: '#B07C4F', tab: 'opy-blogs' },
      { label: 'Comunidades', count: k.communities?.total || 0, color: '#2D5A3C', tab: 'comunidades' },
      { label: 'Produtos', count: k.productsTotal ?? 0, color: '#7A4E2D', tab: 'mercado' }
    ];
    const ecoTotal = slices.reduce((s, x) => s + x.count, 0);
    const donutWrap = el('div', undefined, 'adm-donut-wrap');
    const dSvg = svgEl('svg'); dSvg.setAttribute('viewBox', '0 0 120 120'); dSvg.classList.add('adm-donut-svg');
    const radius = 42, circ = 2 * Math.PI * radius;
    const bgRing = svgEl('circle'); bgRing.setAttribute('cx', '60'); bgRing.setAttribute('cy', '60'); bgRing.setAttribute('r', String(radius)); bgRing.setAttribute('fill', 'none'); bgRing.setAttribute('stroke-width', '14'); bgRing.setAttribute('class', 'adm-donut-track'); dSvg.append(bgRing);
    if (ecoTotal > 0) {
      let acc = 0;
      slices.filter(s => s.count > 0).forEach(s => {
        const len = (s.count / ecoTotal) * circ;
        const arc = svgEl('circle'); arc.setAttribute('cx', '60'); arc.setAttribute('cy', '60'); arc.setAttribute('r', String(radius)); arc.setAttribute('fill', 'none');
        arc.setAttribute('stroke', s.color); arc.setAttribute('stroke-width', '14');
        arc.setAttribute('stroke-dasharray', `${len.toFixed(2)} ${(circ - len).toFixed(2)}`);
        arc.setAttribute('stroke-dashoffset', (-acc + circ * 0.25).toFixed(2));
        dSvg.append(arc);
        acc += len;
      });
    }
    const cNum = svgEl('text'); cNum.setAttribute('x', '60'); cNum.setAttribute('y', '58'); cNum.setAttribute('text-anchor', 'middle'); cNum.setAttribute('class', 'adm-donut-num'); cNum.textContent = fmtN(ecoTotal);
    const cSub = svgEl('text'); cSub.setAttribute('x', '60'); cSub.setAttribute('y', '72'); cSub.setAttribute('text-anchor', 'middle'); cSub.setAttribute('class', 'adm-donut-sub'); cSub.textContent = 'registros';
    dSvg.append(cNum, cSub);
    const legend = el('ul', undefined, 'adm-donut-legend');
    slices.forEach(s => {
      const li = el('li');
      const b = btn('', () => go(s.tab), 'adm-legend-btn');
      const sw = el('span', '', 'adm-swatch'); sw.style.backgroundColor = s.color;
      b.append(sw, el('span', s.label, 'adm-legend-lbl'), el('strong', fmtN(s.count)));
      li.append(b); legend.append(li);
    });
    donutWrap.append(dSvg, legend);
    ecoCard.append(donutWrap);

    mid.append(growthCard, ecoCard);
    box.append(mid);

    // Linha inferior: Atividades Recentes + Pendências + Saúde Técnica
    const bot = el('div', undefined, 'adm-dash-bottom');

    const actCard = el('section', undefined, 'adm-card');
    const aHead = el('div', undefined, 'adm-card-head'); aHead.append(el('h3', 'Atividades recentes'), btn('Registro', () => go('registro')));
    actCard.append(aHead);
    const acts = (data.recentActivity || []).slice(0, 6);
    if (!acts.length) actCard.append(el('p', 'Nenhuma atividade recente registrada.', 'adm-empty'));
    else {
      const ul = el('ul', undefined, 'adm-activity-list');
      acts.forEach(a => {
        const li = el('li');
        const itemBtn = btn('', () => go(a.tab || 'registro'), 'adm-activity-item');
        const info = el('div', undefined, 'adm-activity-info');
        info.append(el('strong', a.title), el('small', `${a.actor || 'Sistema'} · ${rel(a.at)}`, 'adm-muted'));
        itemBtn.append(el('span', a.icon || '•', 'adm-activity-ico'), info);
        li.append(itemBtn); ul.append(li);
      });
      actCard.append(ul);
    }

    const pendCard = el('section', undefined, 'adm-card');
    const pHead = el('div', undefined, 'adm-card-head'); pHead.append(el('h3', 'Pendências por área'), btn('Central', () => go('pendencias'), 'is-primary'));
    pendCard.append(pHead);
    const queueRows = [
      ['Alertas de moderação', ps.alerts || 0, 'alertas', (ps.alerts || 0) > 0 ? 'is-danger' : 'is-ok'],
      ['OPY Páginas', ps.pages || 0, 'opy-paginas', (ps.pages || 0) > 0 ? 'is-warn' : 'is-ok'],
      ['OPY Blogs', ps.blogs || 0, 'opy-blogs', (ps.blogs || 0) > 0 ? 'is-warn' : 'is-ok'],
      ['OPY Comunidades', ps.communities || 0, 'comunidades', (ps.communities || 0) > 0 ? 'is-warn' : 'is-ok'],
      ['MOMENTOS (denúncias)', ps.momentos || 0, 'momentos', (ps.momentos || 0) > 0 ? 'is-warn' : 'is-ok'],
      ['Mercado (lojas/comissões)', ps.market || 0, 'mercado', (ps.market || 0) > 0 ? 'is-warn' : 'is-ok'],
      ['Decisões (selos/planos)', (ps.verifications || 0) + (ps.plans || 0) + (ps.boosts || 0), 'decisoes', ((ps.verifications || 0) + (ps.plans || 0) + (ps.boosts || 0)) > 0 ? 'is-warn' : 'is-ok'],
      ['Guardião da Floresta', ps.guardiao || 0, 'guardiao', (ps.guardiao || 0) > 0 ? 'is-warn' : 'is-ok']
    ];
    const pList = el('ul', undefined, 'adm-pending-list');
    queueRows.forEach(([qLbl, qNum, qTab, qCls]) => {
      const li = el('li');
      const qb = btn('', () => go(qTab), 'adm-pending-row');
      qb.append(el('span', qLbl), pill(String(qNum), qCls));
      li.append(qb); pList.append(li);
    });
    pendCard.append(pList);

    const hc = el('section', undefined, 'adm-card');
    hc.append(el('h3', 'Saúde técnica do servidor'), el('p', h.monitored ? `Uptime ativo: ${fmtUp(h.uptimeSeconds)} · ${fmtN(h.media)} mídias indexadas.` : 'Indicadores locais da instância.', 'adm-muted'));
    const meter = (lbl, pct, detail) => {
      const wrap = el('div', undefined, 'adm-meter');
      const top = el('div', undefined, 'adm-meter-top'); top.append(el('span', lbl), el('strong', detail));
      const track = el('div', undefined, 'adm-meter-track');
      const fill = el('div', undefined, 'adm-meter-fill' + (pct >= 85 ? ' is-danger' : pct >= 65 ? ' is-warn' : ''));
      fill.style.width = `${Math.max(4, Math.min(100, pct))}%`;
      track.append(fill); wrap.append(top, track); return wrap;
    };
    hc.append(
      meter('Memória do servidor', h.memUsedPct || 0, `${h.memUsedPct || 0}% (${h.heapMb || 0} MB RSS)`),
      meter('Carga de CPU', h.cpuLoadPct || 0, `${h.cpuLoadPct || 0}%`),
      meter('Armazenamento JSON', Math.min(100, Math.round(((h.dataKb || 0) / 10240) * 100)), `${fmtN(h.dataKb || 0)} KB`)
    );
    hc.append(el('p', `Contas: ${fmtN(h.accounts)} · Posts: ${fmtN(h.posts)} · Mensagens: ${fmtN(h.messages)} · Backup diário 03:30`, 'adm-muted adm-health-foot'));

    bot.append(actCard, pendCard, hc);
    box.append(bot);

    // Atalhos rápidos + Pertencimento / Povos preservado
    const extras = el('div', undefined, 'adm-two');
    const sc = el('section', undefined, 'adm-card');
    sc.append(el('h3', 'Atalhos rápidos da equipe'), el('p', 'Acesse diretamente as áreas de configuração e publicação.', 'adm-muted'));
    const scGrid = el('div', undefined, 'adm-shortcuts');
    [['opy-paginas', '📄 Páginas'], ['opy-blogs', '✍️ Blogs'], ['comunidades', '🌿 Comunidades'], ['mercado', '🛍️ Mercado'], ['comunicados', '📢 Comunicados'], ['branding', '🔐 Login & Cadastro'], ['traducoes', '🌎 Traduções'], ['pessoas', '👥 Pessoas']].forEach(([tId, tLbl]) => {
      if (tId === 'branding' && !data.branding) return;
      if (tId === 'mercado' && !data.marketAdmin) return;
      scGrid.append(btn(tLbl, () => go(tId), 'adm-shortcut-btn'));
    });
    sc.append(scGrid);

    const b = k.belonging || { indigena: 0, naoIndigena: 0, semInfo: 0 };
    const bc = el('section', undefined, 'adm-card'); bc.append(el('h3', 'Quem está na rede (autodeclaração no perfil)'));
    bc.append(table(['Pertencimento', 'Pessoas'], [['Indígenas', b.indigena], ['Não indígenas', b.naoIndigena], ['Não informaram', b.semInfo]]));
    if (k.povos?.length) { bc.append(el('h4', 'Povos mais presentes')); bc.append(table(['Povo / etnia', 'Pessoas'], k.povos.map(p => [p.name, p.count]))); } else bc.append(el('p', 'Ninguém informou o povo ainda. O campo está em Editar perfil → Pertencimento.', 'adm-muted'));
    extras.append(sc, bc);
    box.append(extras);
    return box;
  },
  pendencias() {
    const ps = data.pendingSummary || {};
    const box = el('div', undefined, 'adm-pendencias');
    const bar = el('div', undefined, 'adm-filter-bar');
    [['todas', `Todas (${ps.total || 0})`], ['seguranca', 'Segurança & Moderação'], ['conteudo', 'Conteúdo & Espaços'], ['comercial', 'Comercial & Mercado']].forEach(([fId, fLbl]) => {
      bar.append(btn(fLbl, () => { pendingCat = fId; render(); }, pendingCat === fId ? 'is-primary' : ''));
    });
    box.append(bar);

    const items = [
      { cat: 'seguranca', title: 'Alertas e denúncias abertas', desc: 'Denúncias de publicações, usuários ou bloqueios múltiplos.', count: ps.alerts || 0, tab: 'alertas', cta: 'Abrir Alertas' },
      { cat: 'seguranca', title: 'Guardião da Floresta', desc: 'Denúncias territoriais aguardando moderação e publicação no mapa vivo.', count: ps.guardiao || 0, tab: 'guardiao', cta: 'Abrir Guardião' },
      { cat: 'seguranca', title: 'Selos de verificação e pedidos', desc: 'Solicitações de verificação de identidade e contas especiais.', count: ps.verifications || 0, tab: 'decisoes', cta: 'Abrir Decisões' },
      { cat: 'conteudo', title: 'OPY Páginas pendentes', desc: 'Novas páginas e denúncias aguardando análise editorial.', count: ps.pages || 0, tab: 'opy-paginas', cta: 'Abrir OPY Páginas' },
      { cat: 'conteudo', title: 'OPY Blogs & Artigos', desc: 'Blogs, artigos e revisões pendentes de publicação.', count: ps.blogs || 0, tab: 'opy-blogs', cta: 'Abrir OPY Blogs' },
      { cat: 'conteudo', title: 'OPY Comunidades', desc: 'Solicitações de criação, correções e denúncias em comunidades.', count: ps.communities || 0, tab: 'comunidades', cta: 'Abrir Comunidades' },
      { cat: 'conteudo', title: 'MOMENTOS (Vídeos)', desc: 'Denúncias de momentos e moderação audiovisual.', count: ps.momentos || 0, tab: 'momentos', cta: 'Abrir MOMENTOS' },
      { cat: 'comercial', title: 'Mercado (Lojas & Comissões)', desc: 'Lojas em aprovação ou correção e comissões propostas.', count: ps.market || 0, tab: 'mercado', cta: 'Abrir Mercado' },
      { cat: 'comercial', title: 'Planos & Campanhas', desc: 'Contratações de planos e pagamentos de impulsionamento.', count: (ps.plans || 0) + (ps.boosts || 0), tab: 'decisoes', cta: 'Abrir Decisões' }
    ].filter(x => pendingCat === 'todas' || x.cat === pendingCat);

    const grid = el('div', undefined, 'adm-pend-grid');
    items.forEach(item => {
      const c = el('article', undefined, 'adm-card adm-pend-card');
      const top = el('div', undefined, 'adm-card-head');
      top.append(el('h3', item.title), pill(String(item.count), item.count > 0 ? 'is-warn' : 'is-ok'));
      c.append(top, el('p', item.desc, 'adm-muted'), btn(item.cta, () => go(item.tab), item.count > 0 ? 'is-primary' : ''));
      grid.append(c);
    });
    box.append(grid);

    if (pendingCat === 'todas' || pendingCat === 'seguranca') {
      const openAlerts = (data.alerts || []).filter(a => a.status === 'aberto').slice(0, 5);
      const sec = el('section', undefined, 'adm-card');
      sec.append(el('h3', `Últimos alertas abertos (${openAlerts.length})`));
      if (!openAlerts.length) sec.append(el('p', 'Nenhum alerta de segurança ou denúncia aberto.', 'adm-empty'));
      else openAlerts.forEach(a => sec.append(alertCard(a)));
      box.append(sec);
    }
    return box;
  },
  alertas() {
    const box = el('div'); box.append(el('p', 'Denúncias de pessoas e sinais automáticos (por exemplo, alguém bloqueado por várias pessoas). Toda decisão fica no registro.', 'adm-muted'));
    if (!data.alerts.length) box.append(el('p', 'Nenhum alerta até agora.', 'adm-empty')); data.alerts.forEach(a => box.append(alertCard(a))); return box;
  },
  pessoas() {
    const box = el('div');
    if (data.role === 'admin') {
      const waCard = el('section', undefined, 'adm-card');
      const waHead = el('div', undefined, 'adm-card-head');
      const waBadge = pill('Verificando…', 'is-muted');
      waHead.append(el('h3', 'WhatsApp · Envio automático de senha provisória'), waBadge);
      const waDesc = el('p', 'Conecte o WhatsApp oficial do Etnias por QR Code para que os usuários recebam códigos e senhas provisórias automaticamente na tela de login.', 'adm-muted');
      const waQrSlot = el('div');
      const waBtns = el('div', undefined, 'adm-actions');
      const startBtn = btn('Gerar / Atualizar QR Code', () => runWa('admin_whatsapp_start'), 'is-primary');
      const refreshBtn = btn('Atualizar status', () => runWa('admin_whatsapp_status'));
      const logoutBtn = btn('Desconectar', () => runWa('admin_whatsapp_logout'), 'is-danger-ghost');
      logoutBtn.hidden = true;
      waBtns.append(startBtn, refreshBtn, logoutBtn);

      const testForm = el('form', undefined, 'adm-inline');
      const testPhone = el('input'); testPhone.type = 'tel'; testPhone.placeholder = 'Testar número (+55 11 99999-9999)'; testPhone.maxLength = 24;
      const testSend = el('button', 'Testar envio', 'adm-btn'); testSend.type = 'submit';
      testForm.append(testPhone, testSend);
      testForm.hidden = true;
      testForm.onsubmit = async e => {
        e.preventDefault();
        if (!testPhone.value.trim()) return toast('Informe o número com DDD.', true);
        testSend.disabled = true;
        try {
          const r = await api({ action: 'admin_whatsapp_test', to: testPhone.value.trim() });
          paintWa(r.whatsapp);
          toast('Mensagem de teste enviada pelo WhatsApp!');
        } catch (err) { toast(err.message, true); } finally { testSend.disabled = false; }
      };

      const paintWa = wa => {
        waQrSlot.replaceChildren();
        if (!wa || !wa.configured) {
          waBadge.textContent = 'Não configurado'; waBadge.className = 'adm-pill is-muted';
          logoutBtn.hidden = true; testForm.hidden = true;
          return;
        }
        const st = String(wa.status || '').toUpperCase();
        if (st === 'WORKING') {
          waBadge.textContent = 'Conectado' + (wa.me?.id ? ' · ' + wa.me.id.replace(/@.*/, '') : '');
          waBadge.className = 'adm-pill is-ok';
          startBtn.textContent = 'Reconectar';
          logoutBtn.hidden = false; testForm.hidden = false;
        } else if (st === 'SCAN_QR_CODE') {
          waBadge.textContent = 'Escaneie o QR Code'; waBadge.className = 'adm-pill is-warn';
          logoutBtn.hidden = true; testForm.hidden = true;
          if (wa.qrDataUrl) {
            const img = el('img'); img.src = wa.qrDataUrl; img.alt = 'QR Code WhatsApp';
            img.style.cssText = 'display:block;width:220px;max-width:100%;height:auto;border-radius:12px;margin:10px 0;background:#fff;padding:8px';
            waQrSlot.append(el('p', 'Abra o WhatsApp no celular → Aparelhos conectados → Conectar aparelho:', 'adm-muted'), img);
          }
        } else {
          waBadge.textContent = st === 'STOPPED' ? 'Desconectado' : st;
          waBadge.className = 'adm-pill is-muted';
          logoutBtn.hidden = true; testForm.hidden = true;
        }
      };

      const runWa = async action => {
        startBtn.disabled = true; refreshBtn.disabled = true; logoutBtn.disabled = true;
        try {
          const r = await api({ action });
          paintWa(r.whatsapp);
        } catch (err) {
          waBadge.textContent = 'Indisponível'; waBadge.className = 'adm-pill is-danger';
          toast(err.message, true);
        } finally {
          startBtn.disabled = false; refreshBtn.disabled = false; logoutBtn.disabled = false;
        }
      };

      waCard.append(waHead, waDesc, waBtns, waQrSlot, testForm);
      box.append(waCard);
      api({ action: 'admin_whatsapp_status' }).then(r => paintWa(r.whatsapp)).catch(() => paintWa(null));
    }
    const f = el('form', undefined, 'adm-search'); const i = el('input'); i.type = 'search'; i.placeholder = 'Buscar por nome ou @usuário'; i.value = query; i.setAttribute('aria-label', 'Buscar pessoas'); const sb = el('button', 'Buscar', 'adm-btn is-primary'); sb.type = 'submit'; f.append(i, sb);
    f.onsubmit = async e => { e.preventDefault(); query = i.value.trim(); try { data = await api(); render(); } catch (err) { toast(err.message, true); } }; box.append(f);
    box.append(table(['Pessoa', 'Papel', 'Situação', 'Atividade', 'Publicações', 'Denúncias', 'Bloqueios', 'Ações'], data.people.map(p => {
      const who = el('div'); who.append(personLink(p.name, p.key), el('small', p.username ? ' @' + p.username : '', 'adm-muted'));
      if (p.verified) who.append(' ', pill('🪶 Cocar', 'is-ok'));
      const status = p.suspension ? pill(p.suspension.until ? 'Suspensa até ' + fmtDay(p.suspension.until) : 'Suspensa', 'is-danger') : pill('Ativa', 'is-ok');
      const actions = el('div', undefined, 'adm-actions');
      if (data.role === 'admin') {
        actions.append(btn(
          p.verified ? 'Remover Cocar' : '🪶 Dar Cocar',
          async () => {
            const next = !p.verified;
            const r = await ask({
              title: (next ? 'Conceder Selo Cocar a ' : 'Remover Selo Cocar de ') + p.name,
              help: next
                ? 'O selo Cocar aparece ao lado do perfil e libera o impulsionamento de postagens no feed.'
                : 'A conta deixa de exibir o selo Cocar e perde o botão de impulsionar postagens.',
              confirm: next ? 'Conceder Cocar' : 'Remover Cocar',
              danger: !next
            });
            if (r) act({ action: 'admin_verify', userKey: p.key, verified: next, reason: r.reason }, next ? 'Selo Cocar concedido a ' + p.name + '.' : 'Selo Cocar removido de ' + p.name + '.');
          },
          p.verified ? 'is-danger-ghost' : 'is-primary'
        ));
      }
      if (p.key !== data.viewer.key) {
        if (p.suspension) actions.append(btn('Reativar', () => reactivate(p))); else if (!p.envAdmin && !(p.role === 'admin' && data.role !== 'admin')) actions.append(btn('Suspender', () => suspend(p), 'is-danger-ghost'));
        if (data.role === 'admin' && !p.envAdmin) actions.append(btn('Nova senha', () => resetPassword(p)));
        if (data.role === 'admin' && !p.envAdmin) { const s = el('select'); s.setAttribute('aria-label', 'Papel de ' + p.name); for (const [v, t] of [['', 'Membro'], ['moderator', 'Moderação'], ['admin', 'Administração']]) { const o = el('option', t); o.value = v; s.append(o); } s.value = p.role || ''; s.onchange = async () => { const r = await ask({ title: 'Mudar papel de ' + p.name, confirm: 'Mudar papel' }); if (r) act({ action: 'admin_role', userKey: p.key, role: s.value, reason: r.reason }, 'Papel atualizado.'); else s.value = p.role || ''; }; actions.append(s); }
      }
      return [who, p.role === 'admin' ? 'Administração' : p.role === 'moderator' ? 'Moderação' : 'Membro', status, rel(p.lastActivity), p.posts, p.reports ? pill(String(p.reports), 'is-danger') : '0', p.blockedBy, actions];
    })));
    return box;
  },
  conteudo() {
    const box = el('div'); box.append(el('p', 'Publicações recentes desta versão, com as denunciadas primeiro. Publicações “Somente eu” só aparecem se forem denunciadas.', 'adm-muted'));
    if (!data.content.length) box.append(el('p', 'Nenhuma publicação ainda.', 'adm-empty'));
    data.content.forEach(p => { const c = el('article', undefined, 'adm-post'); const h = el('div', undefined, 'adm-alert-head'); h.append(personLink(p.author, p.authorKey), el('small', fmtDate(p.createdAt) + (p.community ? ' · ' + p.community : '') + (p.media ? ' · ' + p.media : '') + ' · ' + p.comments + ' comentário(s)', 'adm-muted')); if (p.reported) h.append(pill('Denunciada', 'is-danger')); c.append(h, el('p', p.text || '(sem texto)')); const row = el('div', undefined, 'adm-actions'); row.append(btn('Remover', () => removePost(p.id, p.author), 'is-danger-ghost')); c.append(row); box.append(c); });
    return box;
  },
  comunidades() {
    if (typeof window.OpyAdminCommunitiesView === 'function' && data.opyCommunities) {
      return window.OpyAdminCommunitiesView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
    }
    const box = el('div');
    box.append(table(['Comunidade', 'Tema', 'Acesso', 'Membros', 'Pedidos', 'Publicações', 'Denúncias', 'Situação'], data.communities.map(c => { const a = el('a', c.name); a.href = '/grupos/?c=' + encodeURIComponent(c.id); return [a, c.category || '—', c.visibility === 'private' ? 'Privada' : 'Pública', c.members, c.pending ? pill(String(c.pending), 'is-warn') : '0', c.posts, c.reports ? pill(String(c.reports), 'is-danger') : '0', spaceToggle('community', c)]; })));
    box.append(el('h3', 'Páginas'));
    box.append((data.pages || []).length ? table(['Página', 'Categoria', 'Seguidores', 'Eventos', 'Situação'], data.pages.map(p => { const a = el('a', p.name); a.href = '/paginas/?p=' + encodeURIComponent(p.id); return [a, p.category || '—', p.followers, p.events, spaceToggle('page', p)]; })) : el('p', 'Nenhuma Página criada ainda.', 'adm-empty'));
    return box;
  },
  comunicados() {
    const box = el('div');
    const fc = data.feedCampaignsAdmin || { config: { interval: 10, enabled: true, position: 'feed_only' }, items: [] };
    if (data.role === 'admin') {
      const cfgForm = el('form', undefined, 'adm-card adm-form');
      cfgForm.append(el('h3', 'Banner rotativo de campanhas no feed'), el('p', 'Controla onde e com que frequência as campanhas institucionais aparecem no feed (abaixo dos Stories e/ou a cada N posts).', 'adm-muted'));
      const cfgField = (label, input) => { const l = el('label', label); l.append(input); cfgForm.append(l); return input; };
      const posSel = cfgField('Posição no feed', el('select'));
      posSel.append(
        new Option('Logo abaixo dos Stories (topo do feed)', 'below_stories'),
        new Option('Logo abaixo dos Stories e também a cada N posts', 'below_stories_and_feed'),
        new Option('Apenas intercalado a cada N posts', 'feed_only')
      );
      posSel.value = ['feed_only', 'below_stories', 'below_stories_and_feed'].includes(fc.config?.position) ? fc.config.position : 'feed_only';
      const intervalInp = cfgField('Exibir banner a cada quantos posts (3 a 50)', Object.assign(el('input'), { type: 'number', min: 3, max: 50, required: true, value: String(fc.config?.interval ?? 10) }));
      const statusSel = cfgField('Exibição no feed', el('select'));
      statusSel.append(new Option('Ativo (exibir no feed)', '1'), new Option('Pausado (ocultar no feed)', '0'));
      statusSel.value = fc.config?.enabled === false ? '0' : '1';
      const saveCfg = el('button', 'Salvar configuração', 'adm-btn is-primary'); saveCfg.type = 'submit'; cfgForm.append(saveCfg);
      cfgForm.onsubmit = e => {
        e.preventDefault();
        act({ action: 'admin_feed_campaign_config', position: posSel.value, interval: Number(intervalInp.value), enabled: statusSel.value === '1' }, 'Configuração do banner atualizada.');
      };
      box.append(cfgForm);

      const campForm = el('form', undefined, 'adm-card adm-form');
      campForm.append(el('h3', 'Nova campanha do banner rotativo'), el('p', 'Adicione campanhas para rodar em carrossel nos espaços intercalados do feed.', 'adm-muted'));
      const cField = (label, input) => { const l = el('label', label); l.append(input); campForm.append(l); return input; };
      const cTitle = cField('Título da campanha', Object.assign(el('input'), { maxLength: 80, required: true, placeholder: 'Ex.: Festival de Saberes Ancestrais' }));
      const cBadge = cField('Selo (opcional)', Object.assign(el('input'), { maxLength: 32, placeholder: 'Campanha' }));
      const cText = cField('Descrição curta (opcional)', Object.assign(el('textarea'), { maxLength: 240, rows: 2, placeholder: 'Resumo breve em até 2 linhas…' }));
      const cCta = cField('Texto do botão (CTA)', Object.assign(el('input'), { maxLength: 32, placeholder: 'Saiba mais' }));
      const cLink = cField('Link de destino (opcional)', Object.assign(el('input'), { maxLength: 200, placeholder: '/grupos/ ou https://...' }));
      const cFile = cField('Imagem do banner (opcional · PNG/JPG/WebP)', Object.assign(el('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' }));
      const saveCamp = el('button', 'Adicionar campanha', 'adm-btn is-primary'); saveCamp.type = 'submit'; campForm.append(saveCamp);
      campForm.onsubmit = async e => {
        e.preventDefault();
        let media = null;
        const file = cFile.files?.[0];
        if (file) {
          if (file.size > 2 * 1024 * 1024) { toast('A imagem precisa ter no máximo 2 MB.', true); return; }
          media = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve({ name: file.name, type: file.type, data: String(r.result || '') });
            r.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
            r.readAsDataURL(file);
          }).catch(err => { toast(err.message, true); return null; });
          if (!media) return;
        }
        await act({
          action: 'admin_feed_campaign_save',
          title: cTitle.value,
          badge: cBadge.value || 'Campanha',
          text: cText.value,
          cta: cCta.value || 'Saiba mais',
          link: cLink.value,
          ...(media ? { media } : {})
        }, 'Campanha adicionada ao banner do feed.');
      };
      box.append(campForm);
    }

    if (fc.items?.length) {
      const listHead = el('h3', `Campanhas do banner rotativo (${fc.items.length})`);
      box.append(listHead);
      fc.items.forEach(c => {
        const card = el('article', undefined, 'adm-post');
        const h = el('div', undefined, 'adm-alert-head');
        h.append(el('strong', c.title), pill(c.badge || 'Campanha', 'is-muted'), pill(c.active ? 'Ativa' : 'Pausada', c.active ? 'is-ok' : 'is-warn'), el('small', `a cada ${fc.config?.interval ?? 10} posts${c.link ? ' · ' + c.link : ''}`, 'adm-muted'));
        card.append(h);
        if (c.mediaUrl) {
          const im = el('img'); im.src = c.mediaUrl; im.alt = c.title;
          im.style.cssText = 'max-width:220px;max-height:110px;border-radius:8px;object-fit:cover;margin:6px 0';
          card.append(im);
        }
        if (c.text) card.append(el('p', c.text));
        if (data.role === 'admin') {
          const row = el('div', undefined, 'adm-actions');
          row.append(btn(c.active ? 'Pausar' : 'Ativar', () => act({ action: 'admin_feed_campaign_toggle', id: c.id, active: !c.active }, c.active ? 'Campanha pausada.' : 'Campanha ativada.')));
          row.append(btn('Remover', () => act({ action: 'admin_feed_campaign_toggle', id: c.id, remove: true }, 'Campanha removida.'), 'is-danger-ghost'));
          card.append(row);
        }
        box.append(card);
      });
    } else {
      box.append(el('p', 'Nenhuma campanha cadastrada para o banner rotativo do feed.', 'adm-empty'));
    }

    if (data.role === 'admin') {
      const f = el('form', undefined, 'adm-card adm-form'); f.append(el('h3', 'Novo comunicado'), el('p', 'Aparece no topo do feed de todas as pessoas até a data de término ou até cada pessoa fechar.', 'adm-muted'));
      const field = (label, input) => { const l = el('label', label); l.append(input); f.append(l); return input; };
      const title = field('Título', Object.assign(el('input'), { maxLength: 80, required: true }));
      const body = field('Mensagem', Object.assign(el('textarea'), { maxLength: 600, rows: 3, required: true }));
      const link = field('Link interno (opcional)', Object.assign(el('input'), { maxLength: 120, placeholder: '/grupos/' }));
      const days = field('Duração', el('select')); for (const [v, t] of [[1, '1 dia'], [3, '3 dias'], [7, '7 dias'], [14, '14 dias'], [30, '30 dias']]) { const o = el('option', t); o.value = v; days.append(o); } days.value = '7';
      const send = el('button', 'Publicar comunicado', 'adm-btn is-primary'); send.type = 'submit'; f.append(send);
      f.onsubmit = e => { e.preventDefault(); act({ action: 'admin_announce', title: title.value, text: body.value, link: link.value, days: Number(days.value) }, 'Comunicado publicado.'); };
      box.append(f);
    } else box.append(el('p', 'Só a administração publica comunicados.', 'adm-muted'));
    if (!data.announcements.length) box.append(el('p', 'Nenhum comunicado publicado.', 'adm-empty'));
    data.announcements.forEach(a => { const c = el('article', undefined, 'adm-post'); const h = el('div', undefined, 'adm-alert-head'); h.append(el('strong', a.title), pill(a.active ? 'No ar' : 'Encerrado', a.active ? 'is-ok' : 'is-muted'), el('small', 'por ' + a.by + ' · até ' + fmtDate(a.endedAt || a.until), 'adm-muted')); c.append(h, el('p', a.text)); if (a.active && data.role === 'admin') { const row = el('div', undefined, 'adm-actions'); row.append(btn('Encerrar agora', () => act({ action: 'admin_announce_end', id: a.id }, 'Comunicado encerrado.'))); c.append(row); } box.append(c); });
    return box;
  },
  traducoes() {
    const box = el('div');
    if (!idata) { box.append(el('p', 'Carregando traduções…', 'adm-muted')); api18().then(d => { idata = d; render(); }).catch(e => toast(e.message, true)); return box; }
    box.append(el('p', 'O português é a base. Inglês e espanhol vêm prontos e podem ser melhorados. Línguas indígenas são traduzidas por tradutores das comunidades. Toda sugestão passa pela aprovação da gestão.', 'adm-muted'));
    if (!idata.languages.length) { box.append(el('p', 'Nenhum idioma disponível para você.', 'adm-empty')); return box; }
    if (!ilang || !idata.languages.some(l => l.code === ilang)) ilang = idata.languages[0].code;
    const langs = el('div', undefined, 'adm-langs');
    for (const l of idata.languages) {
      const card = el('button', undefined, 'adm-lang' + (l.code === ilang ? ' is-on' : '')); card.type = 'button'; card.onclick = () => { ilang = l.code; ipage = 0; render(); };
      card.dataset.noI18n = '';
      const pct = Math.round(l.done / Math.max(l.total, 1) * 100);
      const bar = el('span', undefined, 'adm-lang-bar'); const fill = el('span'); fill.style.width = pct + '%'; bar.append(fill);
      card.append(el('strong', l.name), el('small', `${l.code} · ${pct}%${l.kind === 'community' && !l.enabled ? ' · inativo' : ''}`), bar);
      langs.append(card);
    }
    box.append(langs);
    const lang = idata.languages.find(l => l.code === ilang);
    if (idata.canManage) {
      const manage = el('details', undefined, 'adm-card'); manage.append(el('summary', 'Idiomas e tradutores'));
      const add = el('form', undefined, 'adm-inline');
      const code = el('input'); code.placeholder = 'Código (ex.: gn, yrl)'; code.required = true; code.maxLength = 12; code.setAttribute('aria-label', 'Código do idioma');
      const name = el('input'); name.placeholder = 'Nome (ex.: Guarani)'; name.required = true; name.maxLength = 40; name.setAttribute('aria-label', 'Nome do idioma');
      const sub = el('button', 'Cadastrar idioma', 'adm-btn is-primary'); sub.type = 'submit';
      add.append(code, name, sub); add.onsubmit = e => { e.preventDefault(); act18({ action: 'i18n_lang_add', code: code.value.trim(), name: name.value.trim() }, 'Idioma cadastrado. Ative quando houver tradução suficiente.'); };
      manage.append(el('p', 'Línguas indígenas entram inativas: ninguém as vê até a gestão ativar.', 'adm-muted'), add);
      if (lang.kind === 'community') manage.append(btn(lang.enabled ? `Desativar ${lang.name}` : `Ativar ${lang.name} para todas as pessoas`, () => act18({ action: 'i18n_lang_toggle', code: lang.code, enabled: !lang.enabled }, lang.enabled ? 'Idioma desativado.' : 'Idioma ativado.'), lang.enabled ? '' : 'is-primary'));
      const tf = el('form', undefined, 'adm-inline');
      const who = el('input'); who.placeholder = '@usuário de quem vai traduzir'; who.required = true; who.setAttribute('aria-label', 'Usuário');
      const tsub = el('button', `Nomear para ${lang.name}`, 'adm-btn'); tsub.type = 'submit';
      tf.append(who, tsub);
      tf.onsubmit = e => { e.preventDefault(); const u = who.value.trim().replace(/^@/, '').toLowerCase(); const p = (data.people || []).find(x => (x.username || '').toLowerCase() === u); if (!p) return toast('Pessoa não encontrada. Busque na aba Pessoas para conferir o @.', true); const cur = idata.translators.find(t => t.key === p.key)?.langs || []; act18({ action: 'i18n_translator', userKey: p.key, langs: [...new Set([...cur, lang.code])] }, `${p.name} agora traduz ${lang.name}.`); };
      manage.append(el('h3', 'Tradutores'), tf);
      const ul = el('ul', undefined, 'adm-list');
      idata.translators.forEach(t => { const li = el('li'); li.append(el('span', `${t.name} (@${t.username}) · ${t.langs.join(', ')}`), btn('Remover', () => act18({ action: 'i18n_translator', userKey: t.key, langs: [] }, 'Tradutor removido.'))); ul.append(li); });
      if (!idata.translators.length) ul.append(el('li', 'Ninguém nomeado ainda.', 'adm-muted'));
      manage.append(ul); box.append(manage);
    }
    const pending = idata.suggestions.filter(s => s.status === 'pendente' && s.lang === ilang);
    if (idata.canReview && pending.length) {
      const rev = el('section', undefined, 'adm-card'); rev.append(el('h3', `Sugestões para revisar (${pending.length})`));
      pending.slice(0, 30).forEach(s => { const row = el('div', undefined, 'adm-sug'); const pt = el('p', s.source, 'adm-muted'); pt.dataset.noI18n = ''; const tr = el('p', s.text); tr.dataset.noI18n = ''; row.append(pt, tr, el('small', `${s.byName} · ${fmtDate(s.at)}`, 'adm-muted')); const acts = el('div', undefined, 'adm-actions'); acts.append(btn('Aprovar', () => act18({ action: 'i18n_review', id: s.id, decision: 'aprovar' }, 'Tradução aprovada e já em uso.'), 'is-primary'), btn('Recusar', () => act18({ action: 'i18n_review', id: s.id, decision: 'recusar' }, 'Sugestão recusada.'))); row.append(acts); rev.append(row); });
      box.append(rev);
    }
    const tr = idata.translations[ilang] || {};
    const bar = el('div', undefined, 'adm-inline');
    const search = el('input'); search.type = 'search'; search.placeholder = 'Buscar frase'; search.value = iquery; search.setAttribute('aria-label', 'Buscar frase');
    search.oninput = () => { iquery = search.value; ipage = 0; const pos = search.selectionStart; render(); const s2 = root.querySelector('.adm-i18n-search'); s2?.focus(); s2?.setSelectionRange(pos, pos); };
    search.className = 'adm-i18n-search';
    const sel = el('select'); sel.setAttribute('aria-label', 'Mostrar'); [['faltando', 'Sem tradução'], ['todas', 'Todas as frases']].forEach(([v, t]) => { const o = new Option(t, v); o.selected = v === ifilter; sel.append(o); }); sel.onchange = () => { ifilter = sel.value; ipage = 0; render(); };
    bar.append(search, sel); box.append(bar);
    const q = iquery.toLocaleLowerCase('pt-BR');
    const list = idata.source.filter(s => (ifilter === 'todas' || !tr[s]) && (!q || s.toLocaleLowerCase('pt-BR').includes(q) || (tr[s] || '').toLocaleLowerCase('pt-BR').includes(q)));
    const per = 25, pages = Math.max(1, Math.ceil(list.length / per)); ipage = Math.min(ipage, pages - 1);
    box.append(el('p', `${list.length} frase(s) · página ${ipage + 1} de ${pages}`, 'adm-muted'));
    const mine = idata.suggestions.filter(s => s.status === 'pendente' && s.lang === ilang);
    list.slice(ipage * per, ipage * per + per).forEach(src => {
      const row = el('form', undefined, 'adm-phrase'); row.dataset.noI18n = '';
      const pt = el('p', src, 'adm-phrase-src'); const ta = el('textarea'); ta.rows = 2; ta.maxLength = 600; ta.value = idrafts.get(src) ?? (mine.find(s => s.source === src)?.text || tr[src] || ''); ta.oninput = () => idrafts.set(src, ta.value); ta.setAttribute('aria-label', 'Tradução para ' + lang.name);
      const sb = el('button', mine.some(s => s.source === src) ? 'Atualizar sugestão' : 'Sugerir tradução', 'adm-btn'); sb.type = 'submit';
      row.append(pt, ta, sb); row.onsubmit = e => { e.preventDefault(); idrafts.delete(src); act18({ action: 'i18n_suggest', lang: ilang, source: src, text: ta.value }, idata.canReview ? 'Sugestão enviada. Aprove acima para usar.' : 'Sugestão enviada para a gestão revisar.'); };
      box.append(row);
    });
    const nav = el('div', undefined, 'adm-actions');
    if (ipage > 0) nav.append(btn('← Anteriores', () => { ipage--; render(); }));
    if (ipage < pages - 1) nav.append(btn('Próximas →', () => { ipage++; render(); }));
    box.append(nav);
    return box;
  },
  desenvolvimento() {
    const d = data.development; if (!d) { tab = 'visao'; return views.visao(); }
    const box = el('div'), card = (title, ...kids) => { const c = el('section', undefined, 'adm-card adm-dev'); c.append(el('h3', title), ...kids); box.append(c); return c; };
    const status = { entregue: ['Entregue', 'is-ok'], parcial: ['Parcial', 'is-warn'], andamento: ['Em andamento', 'is-warn'], pendente: ['Pendente', 'is-danger'], 'nao-iniciado': ['Não iniciado', 'is-danger'], ok: ['Em ordem', 'is-ok'], atenção: ['Atenção', 'is-danger'], confirmar: ['Confirmar', 'is-warn'], agendar: ['A agendar', 'is-warn'], prazo: ['Prazo', 'is-muted'] };
    const pillOf = s => pill(...(status[s] || [s, 'is-muted']));
    const day = iso => iso ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(new Date(iso + 'T12:00:00')) : '—';
    box.append(el('p', `${d.nota} Atualizado em ${day(d.atualizadoEm)}.`, 'adm-muted'));
    const c = d.contrato, summary = el('div', undefined, 'adm-kpis');
    const done = d.escopo.filter(x => x.status === 'entregue').length;
    summary.append(kpiCard('Escopo contratado', `${done}/${d.escopo.length}`, undefined, undefined, 'frentes entregues por completo'), kpiCard('Entregas publicadas', d.entregas.length, undefined, undefined, `desde ${day(d.entregas[0].data)}`), kpiCard('Em andamento', d.andamento.length), kpiCard('Decisões pendentes', d.pendencias.length, undefined, undefined, `${d.pendencias.filter(p => p.depende === 'contratante').length} dependem da contratante`));
    box.append(summary);
    card('Contrato', el('p', c.titulo), table(['Item', 'Valor'], [['Contratante', c.contratante], ['Contratada', c.contratada], ['Assinatura', day(c.assinatura)], ['Vigência até', day(c.vigenciaAte)], ['Remuneração', c.remuneracao]]), el('p', c.anexo, 'adm-muted'),
      el('h4', 'Marcos e prazos'), table(['Marco', 'Data', 'Relatório até', 'Estado'], c.marcos.map(m => [m.titulo, day(m.data), m.prazoRelatorio ? day(m.prazoRelatorio) : '—', pillOf(m.estado)])),
      el('h4', 'Compromissos do contrato e como estão'), table(['Cláusula', 'O que o contrato exige', 'Situação'], c.compromissos.map(x => [x.clausula, x.texto, x.estado])));
    card('Escopo contratado × entregue', el('p', 'Cada frente da cláusula primeira, com evidência verificável e o que ainda falta.', 'adm-muted'), table(['Frente', 'Estado', 'Evidência', 'O que falta'], d.escopo.map(x => [x.item, pillOf(x.status), x.evidencia, x.falta || '—'])));
    const tl = el('ol', undefined, 'adm-log'); d.entregas.forEach(e => { const li = el('li'); li.append(el('strong', e.titulo), document.createTextNode(' · ' + day(e.data)), el('small', e.detalhe)); tl.append(li); });
    card('Linha do tempo das entregas', tl);
    card('Em andamento', table(['Item', 'Detalhe'], d.andamento.map(x => [x.item, x.detalhe])));
    card('Pendências e decisões', el('p', 'O que trava ou depende de decisão. "Contratante" = precisa de resposta, acesso ou contratação da ETNIAS.SITE.', 'adm-muted'), table(['Item', 'Depende de', 'Detalhe'], d.pendencias.map(x => [x.item, pill(x.depende, x.depende === 'contratante' ? 'is-warn' : 'is-muted'), x.detalhe])));
    card('LGPD e dados (cláusula 8)', table(['Ponto', 'Estado', 'Detalhe'], d.lgpd.map(x => [x.item, pillOf(x.estado), x.detalhe])));
    card('Infraestrutura e custos', table(['Recurso', 'Uso', 'Custo'], d.infra.map(x => [x.item, x.detalhe, x.custo])));
    card('Documentação (no repositório)', table(['Arquivo', 'O que contém'], d.documentos.map(x => [el('code', x.arquivo), x.descricao])));
    const cmds = el('ul', undefined, 'adm-dev-list'); d.testes.comandos.forEach(x => cmds.append(el('li', x)));
    card('Testes e validação', el('p', d.testes.resumo, 'adm-muted'), cmds);
    card('Acessos e titularidade (cláusula 5.2)', table(['Recurso', 'Situação'], d.acessos.map(x => [x.item, x.estado])));
    return box;
  },
  registro() {
    const box = el('div'); box.append(el('p', 'Tudo o que a administração e a moderação fizeram, com motivo. Transparência para a comunidade.', 'adm-muted'));
    if (!data.log.length) box.append(el('p', 'Nenhuma ação registrada ainda.', 'adm-empty'));
    const ul = el('ol', undefined, 'adm-log'); data.log.forEach(l => { const li = el('li'); li.append(el('strong', l.action), document.createTextNode(' · ' + l.target + ' · por ' + l.byName), el('small', fmtDate(l.at), 'adm-muted')); if (l.reason) li.append(el('p', l.reason)); ul.append(li); }); box.append(ul); return box;
  }
};

// Reações (até 6 ícones ativos) e figurinhas: tudo enviado pelo painel, sem mexer em código.
const BUILTIN_GLYPH = { like: '🪘', heart: '❤️', laugh: '😂', wow: '😮', sad: '😢' };
const readDataUrl = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(Error('Não foi possível ler o arquivo.')); r.readAsDataURL(file); });
async function post(body) {
  const r = await fetch('/api/community', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Error(j.error || 'Não foi possível concluir.'); return j;
}
async function getx(qs) { const r = await fetch('/api/community?' + qs, { credentials: 'same-origin', cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw Error(j.error || 'Não foi possível carregar.'); return j; }
async function fileBody(file) { const url = await readDataUrl(file); return /svg/i.test(file.type) || /\.svg$/i.test(file.name) ? { svg: { name: file.name, data: url.replace(/^data:[^;,]*/, 'data:image/svg+xml') } } : { media: { name: file.name, data: url } }; }
views.midia = function () {
  const box = el('div', undefined, 'adm-midia');
  const reactCard = el('section', undefined, 'adm-card'), stickCard = el('section', undefined, 'adm-card');
  box.append(reactCard, stickCard);
  const run = async (fn, ok) => { try { await fn(); toast(ok); await paint(); } catch (e) { toast(e.message, true); } };
  let selectedEmojiCat = 'Todas';
  async function paint() {
    const [ex, st] = await Promise.all([getx('view=extras'), getx('view=stickers&all=1')]);
    const emojiCats = ex.emojiCategories || ['Etnias', 'Pessoas', 'Natureza', 'Comida', 'Atividades', 'Viagens', 'Objetos', 'Símbolos', 'Bandeiras'];
    const items = (ex.reactions || []).slice().sort((a, b) => a.order - b.order);
    const active = items.filter(r => r.active).length;
    const h = el('h2', 'Ícones de reação e emojis por categoria'); const p = el('p', `Escolha a categoria onde deseja cadastrar ou organizar cada emoji (${active} ativo(s) · ${items.length} total). SVG, PNG, WebP ou GIF de até 512 KB.`, 'adm-muted');
    const byCat = new Map(emojiCats.map(c => [c, []]));
    for (const r of items) {
      const c = emojiCats.includes(r.category) ? r.category : 'Etnias';
      byCat.get(c).push(r);
    }
    if (selectedEmojiCat !== 'Todas' && !emojiCats.includes(selectedEmojiCat)) selectedEmojiCat = 'Todas';
    const tabsBar = el('div', undefined, 'adm-emoji-tabs');
    tabsBar.setAttribute('role', 'group');
    tabsBar.setAttribute('aria-label', 'Filtrar emojis por categoria');
    const addTab = (catName, count) => {
      const b = el('button', `${catName} (${count})`, 'adm-emoji-tab');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(selectedEmojiCat === catName));
      b.onclick = () => { selectedEmojiCat = catName; paint(); };
      tabsBar.append(b);
    };
    addTab('Todas', items.length);
    for (const c of emojiCats) addTab(c, byCat.get(c).length);
    const catsWrap = el('div', undefined, 'adm-emoji-cats');
    const catsToShow = selectedEmojiCat === 'Todas' ? emojiCats : [selectedEmojiCat];
    for (const cat of catsToShow) {
      const catItems = byCat.get(cat) || [];
      const catActive = catItems.filter(r => r.active).length;
      const sec = el('section', undefined, 'adm-emoji-cat');
      sec.dataset.emojiCat = cat;
      const head = el('div', undefined, 'adm-emoji-cat-head');
      head.append(el('h3', cat), el('span', catItems.length ? `${catActive} ativo(s) · ${catItems.length} total` : 'Em aberto · 0 emojis', 'adm-emoji-badge'));
      sec.append(head);
      if (catItems.length) {
        const list = el('ol', undefined, 'adm-react-list');
        catItems.forEach((r, ci) => {
          const li = el('li'); const thumb = el('span', undefined, 'adm-react-thumb');
          if (r.mediaId || r.assetUrl) { const im = el('img'); im.src = r.mediaId ? '/api/media?id=' + r.mediaId : r.assetUrl; im.alt = ''; im.width = 32; im.height = 32; thumb.append(im); } else thumb.textContent = BUILTIN_GLYPH[r.id] || '⭐';
          const name = el('input'); name.value = r.label; name.maxLength = 24; name.setAttribute('aria-label', 'Nome do ícone ' + r.label);
          const catSel = el('select'); catSel.setAttribute('aria-label', 'Categoria do emoji ' + r.label); emojiCats.forEach(c => catSel.append(new Option(c, c))); catSel.value = cat;
          name.onchange = () => run(() => post({ action: 'reaction_save', id: r.id, label: name.value, category: catSel.value }), 'Nome salvo.');
          catSel.onchange = () => run(() => post({ action: 'reaction_save', id: r.id, label: name.value, category: catSel.value }), `Movido para ${catSel.value}.`);
          const on = el('input'); on.type = 'checkbox'; on.checked = r.active; const lab = el('label', undefined, 'adm-check'); lab.append(on, document.createTextNode(' Ativo'));
          on.onchange = () => run(() => post({ action: 'reaction_save', id: r.id, label: name.value, category: catSel.value, active: on.checked }), on.checked ? 'Ícone ativado.' : 'Ícone desativado.').then(() => {}, () => {});
          const move = dir => () => {
            const partner = catItems[ci + dir]; if (!partner) return;
            const ids = items.map(x => x.id);
            const i1 = ids.indexOf(r.id), i2 = ids.indexOf(partner.id);
            if (i1 < 0 || i2 < 0) return;
            [ids[i1], ids[i2]] = [ids[i2], ids[i1]];
            run(() => post({ action: 'reaction_reorder', ids }), 'Ordem salva.');
          };
          const up = btn('↑', move(-1)); up.setAttribute('aria-label', 'Subir ' + r.label); const down = btn('↓', move(1)); down.setAttribute('aria-label', 'Descer ' + r.label);
          li.append(thumb, name, catSel, lab, up, down);
          if (!r.builtin) { const del = btn('Apagar', () => { if (confirm('Apagar este ícone? Quem reagiu com ele passa a ter a reação Curti.')) run(() => post({ action: 'reaction_delete', id: r.id }), 'Ícone apagado.'); }); li.append(del); }
          list.append(li);
        });
        sec.append(list);
      } else {
        sec.append(el('p', `Nenhum emoji cadastrado em ${cat} ainda. Envie abaixo para adicionar direto nesta categoria.`, 'adm-empty'));
      }
      const form = el('form', undefined, 'adm-inline-form');
      const label = el('input'); label.placeholder = `Nome (opcional se enviar vários)`; label.maxLength = 24; label.setAttribute('aria-label', `Nome do novo emoji em ${cat}`);
      const file = el('input'); file.type = 'file'; file.multiple = true; file.accept = '.svg,image/svg+xml,image/png,image/webp,image/gif'; file.required = true; file.setAttribute('aria-label', `Arquivos de emoji em ${cat}`);
      const actOn = el('input'); actOn.type = 'checkbox'; actOn.checked = true;
      const actLab = el('label', undefined, 'adm-check'); actLab.append(actOn, document.createTextNode(' Ativar ao enviar'));
      const addBtn = btn(`Adicionar em ${cat}`, () => {}, 'adm-primary'); addBtn.type = 'submit';
      form.append(label, file, actLab, addBtn);
      form.onsubmit = e => {
        e.preventDefault();
        run(async () => {
          const files = [...file.files];
          for (const f of files) {
            const nm = (files.length > 1 || !label.value.trim()) ? f.name.replace(/\.[^.]+$/, '').slice(0, 24) : label.value.trim();
            await post({ action: 'reaction_save', label: nm || cat, category: cat, active: actOn.checked, ...(await fileBody(f)) });
          }
        }, `Emoji(s) adicionado(s) em ${cat}.`);
      };
      sec.append(form);
      catsWrap.append(sec);
    }
    reactCard.replaceChildren(h, p, tabsBar, catsWrap);
    // figurinhas
    const h2 = el('h2', 'Figurinhas'); const p2 = el('p', 'Pacotes por categoria. Aparecem no botão de figurinhas dos comentários e do chat. PNG, WebP, GIF ou SVG de até 512 KB (PNG com fundo transparente).', 'adm-muted');
    const packForm = el('form', undefined, 'adm-inline-form');
    const pn = el('input'); pn.placeholder = 'Novo pacote (ex.: Zé Monge)'; pn.maxLength = 40; pn.required = true; pn.setAttribute('aria-label', 'Nome do pacote');
    const pc = el('select'); pc.setAttribute('aria-label', 'Categoria'); (st.categories || []).forEach(c => pc.append(new Option(c, c)));
    packForm.append(pn, pc, btn('Criar pacote', () => {}, 'adm-primary')); packForm.lastChild.type = 'submit';
    packForm.onsubmit = e => { e.preventDefault(); run(() => post({ action: 'sticker_pack_save', name: pn.value, category: pc.value }), 'Pacote criado.'); };
    const packs = el('div', undefined, 'adm-packs');
    for (const pack of st.packs) {
      const c = el('div', undefined, 'adm-pack'); const head = el('div', undefined, 'adm-pack-head'); head.append(el('strong', pack.name), el('small', pack.category, 'adm-muted'));
      const on = el('input'); on.type = 'checkbox'; on.checked = pack.active; const lab = el('label', undefined, 'adm-check'); lab.append(on, document.createTextNode(' Ativo'));
      on.onchange = () => run(() => post({ action: 'sticker_pack_save', id: pack.id, name: pack.name, category: pack.category, active: on.checked }), 'Pacote atualizado.');
      head.append(lab);
      if (!pack.builtin) head.append(btn('Apagar pacote', () => { if (confirm('Apagar o pacote e as figurinhas dele?')) run(() => post({ action: 'sticker_pack_delete', id: pack.id }), 'Pacote apagado.'); }));
      const grid = el('div', undefined, 'adm-sticker-grid');
      pack.items.forEach(it => { const f = el('figure'); const im = el('img'); im.src = it.assetUrl || ('/api/media?id=' + it.mediaId); im.alt = it.name; im.width = 64; im.height = 64; f.append(im, el('figcaption', it.name)); if (!pack.builtin) { const x = btn('Remover', () => run(() => post({ action: 'sticker_delete', id: it.id }), 'Figurinha removida.')); x.setAttribute('aria-label', 'Remover figurinha ' + it.name); f.append(x); } grid.append(f); });
      const add = el('form', undefined, 'adm-inline-form'); const nm = el('input'); nm.placeholder = 'Nome'; nm.maxLength = 40; nm.setAttribute('aria-label', 'Nome da figurinha'); const fl = el('input'); fl.type = 'file'; fl.multiple = true; fl.accept = '.svg,image/svg+xml,image/png,image/webp,image/gif'; fl.required = true; fl.setAttribute('aria-label', 'Arquivos das figurinhas');
      add.append(nm, fl, btn('Adicionar', () => {}, 'adm-primary')); add.lastChild.type = 'submit';
      add.onsubmit = e => { e.preventDefault(); run(async () => { for (const file of fl.files) await post({ action: 'sticker_add', packId: pack.id, name: (fl.files.length > 1 || !nm.value) ? file.name.replace(/\.[^.]+$/, '') : nm.value, ...(await fileBody(file)) }); }, 'Figurinhas enviadas.'); };
      c.append(head, grid, add); packs.append(c);
    }
    if (!st.packs.length) packs.append(el('p', 'Nenhum pacote ainda. Crie o primeiro acima.', 'adm-empty'));
    stickCard.replaceChildren(h2, p2, packForm, packs);
  }
  paint().catch(e => box.prepend(el('p', e.message, 'adm-denied')));
  return box;
};
// Personalização de Cadastro e Login (ADMIN-LOGIN-001..004): textos por idioma, cores + WCAG, imagens, prévia e histórico.
let brandDraft = null, brandLang = 'pt-BR', brandPreviewMode = 'desktop', brandSyncVer = '';
const BRAND_COLOR_FIELDS = [
  ['pageBg', 'Fundo da página'], ['formBg', 'Fundo do formulário'], ['inputBg', 'Fundo dos campos'],
  ['buttonBg', 'Cor do botão principal'], ['buttonText', 'Texto do botão principal'], ['titleColor', 'Cor do título'],
  ['textColor', 'Cor do texto'], ['linkColor', 'Cor dos links'], ['overlayColor', 'Cor da camada sobre imagem']
];
const BRAND_PRESETS = [
  { name: 'Identidade Etnias · Dia (Pantone 729 C / Black 4 C)', colors: { pageBg: '#f6f0e8', formBg: '#fffdf9', inputBg: '#f2eae0', buttonBg: '#b84a27', buttonText: '#ffffff', titleColor: '#31261d', textColor: '#31261d', linkColor: '#8a5d36', overlayColor: '#31261d' } },
  { name: 'Identidade Etnias · Noite (Pantone Black 4 C / 729 C)', colors: { pageBg: '#1b140f', formBg: '#261d16', inputBg: '#31261d', buttonBg: '#c85630', buttonText: '#ffffff', titleColor: '#f5efe8', textColor: '#f5efe8', linkColor: '#d4a173', overlayColor: '#1b140f' } }
];
function contrastRatioUi(a, b) {
  const lum = hex => {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex || '')) return 0;
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const l1 = lum(a), l2 = lum(b);
  return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
}
views.branding = function () {
  const b = data.branding;
  if (!b) { tab = 'visao'; return views.visao(); }
  const sig = `${b.version}:${b.draftUpdatedAt}`;
  if (!brandDraft || brandSyncVer !== sig) {
    brandDraft = JSON.parse(JSON.stringify(b.draft));
    brandSyncVer = sig;
  }
  const box = el('div');
  box.append(el('p', `Versão publicada: v${b.version || 0}${b.publishedAt ? ' · publicada em ' + fmtDate(b.publishedAt) + (b.publishedBy ? ' por ' + b.publishedBy : '') : ' (padrão oficial)'} · Rascunho ${b.draftUpdatedAt ? 'salvo em ' + fmtDate(b.draftUpdatedAt) : 'sem alterações'}.`, 'adm-muted'));
  const grid = el('div', undefined, 'adm-branding-grid');
  const left = el('div');
  const right = el('aside', undefined, 'adm-preview-wrap');

  const prevCard = el('section', undefined, 'adm-card');
  const prevHead = el('div', undefined, 'adm-actions');
  prevHead.append(el('h3', 'Prévia ao vivo'));
  const dBtn = btn('Desktop', () => { brandPreviewMode = 'desktop'; paintPreview(); }, brandPreviewMode === 'desktop' ? 'is-primary' : '');
  const mBtn = btn('Mobile 375px', () => { brandPreviewMode = 'mobile'; paintPreview(); }, brandPreviewMode === 'mobile' ? 'is-primary' : '');
  const openTab = el('a', 'Abrir rascunho em /entrar/', 'adm-btn'); openTab.href = '/entrar/?preview=draft'; openTab.target = '_blank'; openTab.rel = 'noopener';
  prevHead.append(dBtn, mBtn, openTab);
  const frame = el('div', undefined, 'adm-preview-frame');
  const overlay = el('div', undefined, 'adm-preview-overlay');
  const inner = el('div', undefined, 'adm-preview-inner');
  const introBox = el('div');
  const pLogo = el('img', undefined, 'adm-preview-logo'); pLogo.alt = 'Logo';
  const pWelcome = el('small');
  const pTitle = el('h4'); pTitle.style.margin = '4px 0';
  const pSub = el('p'); pSub.style.fontSize = '12px'; pSub.style.margin = '0';
  const pSide = el('img'); pSide.style.marginTop = '8px'; pSide.style.borderRadius = '8px'; pSide.style.maxHeight = '90px'; pSide.style.width = '100%'; pSide.style.objectFit = 'cover'; pSide.alt = '';
  introBox.append(pLogo, pWelcome, pTitle, pSub, pSide);
  const formBox = el('div', undefined, 'adm-preview-card');
  const pInput = el('div', 'usuario@exemplo.com', 'adm-preview-input');
  const pBtn = el('div', 'Entrar', 'adm-preview-btn');
  const pLink = el('small', 'Esqueceu sua senha? Recuperar');
  const pGuide = el('small');
  formBox.append(pInput, pBtn, pLink, pGuide);
  inner.append(introBox, formBox);
  frame.append(overlay, inner);
  const warnBox = el('div');
  prevCard.append(prevHead, frame, warnBox);
  right.append(prevCard);

  function paintPreview() {
    dBtn.className = 'adm-btn ' + (brandPreviewMode === 'desktop' ? 'is-primary' : '');
    mBtn.className = 'adm-btn ' + (brandPreviewMode === 'mobile' ? 'is-primary' : '');
    frame.classList.toggle('is-mobile', brandPreviewMode === 'mobile');
    const c = brandDraft.colors || {};
    const m = brandDraft.media || {};
    const tx = { ...(brandDraft.texts?.['pt-BR'] || {}), ...(brandDraft.texts?.[brandLang] || {}) };
    frame.style.backgroundColor = c.pageBg || '#f6f0e8';
    const hideMobile = brandPreviewMode === 'mobile' && m.mobileBehavior === 'hide';
    frame.style.backgroundImage = (!hideMobile && m.backgroundImageUrl) ? `url("${m.backgroundImageUrl}")` : 'none';
    frame.style.backgroundSize = m.imageFit || 'cover';
    frame.style.backgroundPosition = m.imagePosition || 'center';
    overlay.style.backgroundColor = c.overlayColor || '#31261d';
    overlay.style.opacity = (!hideMobile && m.backgroundImageUrl) ? String(m.overlayOpacity ?? 0.35) : '0';
    pLogo.src = m.logoImageUrl || '/assets/opy/etnias-logo.png';
    pWelcome.textContent = tx.welcomeMessage || '';
    pWelcome.hidden = !tx.welcomeMessage;
    pTitle.textContent = tx.title || 'Etnias';
    pTitle.style.color = c.titleColor || '#31261d';
    pSub.textContent = tx.subtitle || '';
    pSub.style.color = c.textColor || '#31261d';
    pSide.src = m.sideImageUrl || '';
    pSide.hidden = hideMobile || !m.sideImageUrl;
    formBox.style.backgroundColor = c.formBg || '#fffdf9';
    formBox.style.color = c.textColor || '#31261d';
    pInput.style.backgroundColor = c.inputBg || '#f2eae0';
    pInput.style.color = c.textColor || '#31261d';
    pBtn.style.backgroundColor = c.buttonBg || '#b84a27';
    pBtn.style.color = c.buttonText || '#ffffff';
    pBtn.textContent = tx.registerCta || 'Criar conta';
    pLink.style.color = c.linkColor || '#8a5d36';
    pGuide.textContent = tx.guidance || '';
    const checks = [
      ['Texto sobre formulário', c.textColor, c.formBg, 4.5],
      ['Título sobre fundo da página', c.titleColor, c.pageBg, 3.0],
      ['Texto do botão sobre botão', c.buttonText, c.buttonBg, 4.5],
      ['Links sobre formulário', c.linkColor, c.formBg, 4.5],
      ['Texto sobre campos', c.textColor, c.inputBg, 4.5]
    ].map(([lbl, fg, bg, min]) => { const r = contrastRatioUi(fg, bg); return r < min ? `${lbl}: contraste ${r}:1 (mínimo ${min}:1)` : null; }).filter(Boolean);
    warnBox.replaceChildren();
    if (checks.length) {
      const ul = el('ul', undefined, 'adm-warn-list');
      checks.forEach(w => ul.append(el('li', w)));
      warnBox.append(ul);
    } else {
      warnBox.append(el('p', '✓ Contraste WCAG AA adequado em todos os pares principais.', 'adm-muted'));
    }
  }

  const textSec = el('section', undefined, 'adm-card adm-branding-sec');
  textSec.append(el('h3', '1. Textos da tela /entrar/ por idioma'));
  const langRow = el('div', undefined, 'adm-inline');
  const langSel = el('select'); langSel.setAttribute('aria-label', 'Idioma dos textos');
  [['pt-BR', '🇧🇷 Português (Brasil)'], ['en', '🌐 English'], ['es', '🌐 Español']].forEach(([code, name]) => { const o = new Option(name, code); o.selected = code === brandLang; langSel.append(o); });
  langSel.onchange = () => { brandLang = langSel.value; render(); };
  langRow.append(el('span', 'Idioma:'), langSel);
  textSec.append(langRow);
  brandDraft.texts ||= {};
  brandDraft.texts[brandLang] ||= {};
  const textForm = el('div', undefined, 'adm-form');
  for (const f of b.textFields || []) {
    const lab = el('label', `${f.label} (até ${f.max} caracteres)`);
    const inp = f.max > 180 ? el('textarea') : el('input');
    if (inp.tagName === 'TEXTAREA') inp.rows = 2;
    inp.maxLength = f.max;
    inp.value = brandDraft.texts[brandLang][f.key] ?? (brandLang === 'pt-BR' ? (b.defaults?.texts?.['pt-BR']?.[f.key] || '') : '');
    inp.oninput = () => { brandDraft.texts[brandLang][f.key] = inp.value; paintPreview(); };
    lab.append(inp);
    textForm.append(lab);
  }
  textSec.append(textForm);
  left.append(textSec);

  const colorSec = el('section', undefined, 'adm-card adm-branding-sec');
  colorSec.append(el('h3', '2. Cores (Identidade Visual Pantone Black 4 C & 729 C)'));
  const presetRow = el('div', undefined, 'adm-preset-row');
  BRAND_PRESETS.forEach(pr => presetRow.append(btn(pr.name, () => { brandDraft.colors = { ...brandDraft.colors, ...pr.colors }; render(); })));
  colorSec.append(presetRow);
  const cgrid = el('div', undefined, 'adm-color-grid');
  brandDraft.colors ||= { ...b.defaults.colors };
  for (const [key, label] of BRAND_COLOR_FIELDS) {
    const item = el('div', undefined, 'adm-color-item');
    item.append(el('span', label));
    const row = el('div', undefined, 'adm-color-inputs');
    const picker = el('input'); picker.type = 'color'; picker.value = /^#[0-9a-fA-F]{6}$/.test(brandDraft.colors[key] || '') ? brandDraft.colors[key] : '#31261d';
    const hex = el('input'); hex.type = 'text'; hex.maxLength = 7; hex.value = brandDraft.colors[key] || picker.value; hex.setAttribute('aria-label', label + ' em hexadecimal');
    picker.oninput = () => { brandDraft.colors[key] = picker.value; hex.value = picker.value; paintPreview(); };
    hex.oninput = () => { const v = hex.value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(v)) { brandDraft.colors[key] = v.toLowerCase(); picker.value = v.toLowerCase(); paintPreview(); } };
    row.append(picker, hex);
    item.append(row);
    cgrid.append(item);
  }
  colorSec.append(cgrid);
  left.append(colorSec);

  const mediaSec = el('section', undefined, 'adm-card adm-branding-sec');
  mediaSec.append(el('h3', '3. Imagens, transparência e celular'));
  brandDraft.media ||= { ...b.defaults.media };
  for (const [slot, label, urlKey] of [['background', 'Imagem de fundo', 'backgroundImageUrl'], ['side', 'Imagem lateral / ilustrativa', 'sideImageUrl'], ['logo', 'Logotipo personalizado', 'logoImageUrl']]) {
    const row = el('div', undefined, 'adm-media-slot');
    if (brandDraft.media[urlKey]) { const im = el('img', undefined, 'adm-media-thumb'); im.src = brandDraft.media[urlKey]; im.alt = label; row.append(im); }
    row.append(el('strong', label));
    const fi = el('input'); fi.type = 'file'; fi.accept = 'image/png,image/jpeg,image/webp,image/gif'; fi.setAttribute('aria-label', 'Enviar ' + label);
    fi.onchange = async () => {
      const file = fi.files[0]; if (!file) return;
      try { const dataUrl = await readDataUrl(file); await act({ action: 'admin_branding_upload', slot, media: { name: file.name, data: dataUrl } }, `${label} atualizada no rascunho.`); brandDraft = null; } catch (e) { toast(e.message, true); }
    };
    row.append(fi);
    if (brandDraft.media[urlKey]) row.append(btn('Remover', async () => { await act({ action: 'admin_branding_upload', slot, remove: true }, `${label} removida do rascunho.`); brandDraft = null; }, 'is-danger-ghost'));
    mediaSec.append(row);
  }
  const mform = el('div', undefined, 'adm-inline');
  const opLab = el('label', 'Transparência da camada: ' + Math.round((brandDraft.media.overlayOpacity ?? 0.35) * 100) + '%');
  const op = el('input'); op.type = 'range'; op.min = '0'; op.max = '0.9'; op.step = '0.05'; op.value = String(brandDraft.media.overlayOpacity ?? 0.35);
  op.oninput = () => { brandDraft.media.overlayOpacity = Number(op.value); opLab.firstChild.textContent = 'Transparência da camada: ' + Math.round(brandDraft.media.overlayOpacity * 100) + '%'; paintPreview(); };
  opLab.append(op);
  const fit = el('select'); fit.setAttribute('aria-label', 'Enquadramento'); [['cover', 'Preencher (cover)'], ['contain', 'Conter inteira (contain)']].forEach(([v, t]) => { const o = new Option(t, v); o.selected = (brandDraft.media.imageFit || 'cover') === v; fit.append(o); });
  fit.onchange = () => { brandDraft.media.imageFit = fit.value; paintPreview(); };
  const pos = el('select'); pos.setAttribute('aria-label', 'Posição'); [['center', 'Centro'], ['top', 'Topo'], ['bottom', 'Base'], ['left', 'Esquerda'], ['right', 'Direita']].forEach(([v, t]) => { const o = new Option(t, v); o.selected = (brandDraft.media.imagePosition || 'center') === v; pos.append(o); });
  pos.onchange = () => { brandDraft.media.imagePosition = pos.value; paintPreview(); };
  const mob = el('select'); mob.setAttribute('aria-label', 'Comportamento no celular'); [['compact', 'Celular: imagem compacta'], ['show', 'Celular: mostrar completa'], ['hide', 'Celular: ocultar imagem']].forEach(([v, t]) => { const o = new Option(t, v); o.selected = (brandDraft.media.mobileBehavior || 'compact') === v; mob.append(o); });
  mob.onchange = () => { brandDraft.media.mobileBehavior = mob.value; paintPreview(); };
  mform.append(opLab, fit, pos, mob);
  mediaSec.append(mform);
  left.append(mediaSec);

  const actSec = el('section', undefined, 'adm-card adm-branding-sec');
  actSec.append(el('h3', '4. Salvar rascunho e publicar'));
  const acts = el('div', undefined, 'adm-actions');
  acts.append(
    btn('Salvar rascunho', async () => { await act({ action: 'admin_branding_save_draft', config: brandDraft }, 'Rascunho salvo.'); brandDraft = null; }),
    btn('Publicar agora em /entrar/', async () => {
      const r = await ask({ title: 'Publicar personalização na tela /entrar/', help: 'Salva o rascunho atual e aplica imediatamente para todas as pessoas na tela de login e cadastro.', confirm: 'Publicar agora' });
      if (!r) return;
      await act({ action: 'admin_branding_save_draft', config: brandDraft }, 'Rascunho salvo…');
      await act({ action: 'admin_branding_publish', reason: r.reason }, 'Personalização publicada em /entrar/.');
      brandDraft = null;
    }, 'is-primary'),
    btn('Restaurar padrão oficial', async () => {
      const r = await ask({ title: 'Restaurar identidade padrão do Etnias', help: 'Volta textos, cores Pantone e mídia para o padrão oficial no rascunho.', confirm: 'Restaurar padrão', danger: true });
      if (!r) return;
      await act({ action: 'admin_branding_reset', reason: r.reason }, 'Padrão restaurado no rascunho. Publique para aplicar.');
      brandDraft = null;
    }, 'is-danger-ghost')
  );
  actSec.append(acts);
  if (b.history?.length) {
    actSec.append(el('h4', 'Histórico de versões publicadas'));
    const ul = el('ol', undefined, 'adm-log');
    b.history.forEach(h => {
      const li = el('li');
      li.append(el('strong', `v${h.version}`), document.createTextNode(` · ${fmtDate(h.publishedAt)} · por ${h.byName}`), h.reason ? el('p', h.reason) : '');
      li.append(btn('Restaurar e publicar', async () => {
        const r = await ask({ title: `Restaurar versão v${h.version}`, help: 'Restaura e publica esta versão na tela /entrar/.', confirm: 'Restaurar' });
        if (!r) return;
        await act({ action: 'admin_branding_restore', historyId: h.id, reason: r.reason }, `Versão v${h.version} restaurada e publicada.`);
        brandDraft = null;
      }));
      ul.append(li);
    });
    actSec.append(ul);
  }
  left.append(actSec);

  grid.append(left, right);
  box.append(grid);
  paintPreview();
  return box;
};
views['opy-paginas'] = function () {
  if (typeof window.OpyAdminPagesView !== 'function') return el('p', 'Carregando OPY Páginas…', 'adm-muted');
  return window.OpyAdminPagesView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views['opy-blogs'] = function () {
  if (typeof window.OpyAdminBlogsView !== 'function') return el('p', 'Carregando OPY Blogs…', 'adm-muted');
  return window.OpyAdminBlogsView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.mercado = function () {
  if (typeof window.OpyAdminMarketView !== 'function') return el('p', 'Carregando Mercado…', 'adm-muted');
  return window.OpyAdminMarketView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.momentos = function () {
  if (typeof window.OpyAdminMomentosView !== 'function') return el('p', 'Carregando MOMENTOS…', 'adm-muted');
  return window.OpyAdminMomentosView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.eventos = function () {
  if (typeof window.OpyAdminEventsView !== 'function') return el('p', 'Carregando OPY Eventos…', 'adm-muted');
  return window.OpyAdminEventsView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.empregos = function () {
  if (typeof window.OpyAdminJobsView !== 'function') return el('p', 'Carregando OPY Empregos…', 'adm-muted');
  return window.OpyAdminJobsView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.coleta = function () {
  if (typeof window.OpyAdminColetaView !== 'function') return el('p', 'Carregando OPY Coleta…', 'adm-muted');
  return window.OpyAdminColetaView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.organizacao = function () {
  if (typeof window.OpyAdminOrgView !== 'function') return el('p', 'Carregando Organização Etnias…', 'adm-muted');
  return window.OpyAdminOrgView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.sons = function () {
  if (typeof window.OpyAdminSoundsView !== 'function') return el('p', 'Carregando Gerenciador de Sons…', 'adm-muted');
  return window.OpyAdminSoundsView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.planos = function () {
  if (typeof window.OpyAdminPlanosView !== 'function') return el('p', 'Carregando Planos & Impulsos…', 'adm-muted');
  return window.OpyAdminPlanosView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.pagamentos = function () {
  if (typeof window.OpyAdminPaymentsView !== 'function') return el('p', 'Carregando Etnias Pagamentos…', 'adm-muted');
  return window.OpyAdminPaymentsView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.entregas = function () {
  if (typeof window.OpyAdminShippingView !== 'function') return el('p', 'Carregando Etnias Entregas…', 'adm-muted');
  return window.OpyAdminShippingView({ data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render });
};
views.guardiao = function () {
  if (typeof window.OpyAdminGuardiaoView !== 'function') return el('p', 'Carregando Guardião da Floresta…', 'adm-muted');
  return window.OpyAdminGuardiaoView({ data, el, btn, pill, table, fmtDate, ask, act, toast, render });
};
views.fotografos = function () {
  if (typeof window.OpyAdminFotografosView !== 'function') return el('p', 'Carregando Fotógrafos Indígenas…', 'adm-muted');
  return window.OpyAdminFotografosView({ data, el, btn, pill, fmtDate, toast, render });
};
function go(next) { tab = next; drawerOpen = false; history.replaceState(null, '', '#' + next); if (data?._lite && next !== 'visao') prefetchFull(); render(); root.querySelector('.adm-main')?.focus(); }
function render() {
  if (!data) return;
  const levelNames = { superadmin: 'Superadministrador', admin: 'Administração', moderator: 'Moderação', analyst: 'Analista', marketing_manager: 'Gestor de Marketing', support: 'Suporte' };
  const marketOnly = data.level === 'marketing_manager' && !data.perms?.pages_view && !data.perms?.team_view;
  if (marketOnly) tab = 'mercado';
  const opyPending = (data.opyPages?.overview?.pending || 0) + (data.opyPages?.overview?.pendingReports || 0);
  const blogsPending = (data.opyBlogs?.overview?.pendingBlogs || 0) + (data.opyBlogs?.overview?.pendingArticles || 0) + (data.opyBlogs?.overview?.pendingRevisions || 0) + (data.opyBlogs?.overview?.openReports || 0);
  const commPending = (data.opyCommunities?.overview?.pendingCount || 0) + (data.opyCommunities?.overview?.correctionCount || 0) + (data.opyCommunities?.overview?.openReports || 0) + (data.opyCommunities?.overview?.suspendedCount || 0) + (data.opyCommunities?.overview?.blockedCount || 0);
  const mkPending = (data.marketAdmin?.kpis?.storesPending || 0) + (data.marketAdmin?.kpis?.storesCorrection || 0) + (data.marketAdmin?.kpis?.commissionsPending || 0);
  const evPending = (data.eventsAdmin?.overview?.pendingApproval || 0) + (data.eventsAdmin?.overview?.openReports || 0);
  const jbPending = (data.jobsAdmin?.overview?.pendingApproval || 0) + (data.jobsAdmin?.overview?.rhPending || 0) + (data.jobsAdmin?.overview?.openReports || 0);
  const colPending = (data.coletaAdmin?.overview?.pendingApproval || 0) + (data.coletaAdmin?.overview?.pendingAccountability || 0) + (data.coletaAdmin?.overview?.pendingPayouts || 0) + (data.coletaAdmin?.overview?.pendingRefunds || 0) + (data.coletaAdmin?.overview?.openReports || 0);
  const badgeFor = id => id === 'pendencias' ? (data.pendingSummary?.total || 0)
    : id === 'alertas' ? (data.openAlerts || 0)
    : id === 'opy-paginas' ? opyPending
    : id === 'opy-blogs' ? blogsPending
    : id === 'comunidades' ? commPending
    : id === 'eventos' ? evPending
    : id === 'empregos' ? jbPending
    : id === 'coleta' ? colPending
    : id === 'momentos' ? (data.momentosAdmin?.overview?.reportedMoments || 0)
    : id === 'pagamentos' ? (data.pendingSummary?.payments || 0)
    : id === 'entregas' ? (data.pendingSummary?.shipping || 0)
    : id === 'guardiao' ? (data.pendingSummary?.guardiao || 0)
    : id === 'mercado' ? mkPending : 0;
  const visibleIds = new Set(
    (translatorOnly ? tabs.filter(x => x[0] === 'traducoes')
      : fotografosOnly ? tabs.filter(x => x[0] === 'fotografos')
      : guardiaoOnly ? tabs.filter(x => x[0] === 'guardiao')
      : marketOnly ? tabs.filter(x => x[0] === 'mercado')
      : tabs.filter(x => (x[0] !== 'desenvolvimento' || data.development) && (x[0] !== 'branding' || data.branding) && (x[0] !== 'mercado' || data.marketAdmin) && (x[0] !== 'momentos' || data.momentosAdmin) && (x[0] !== 'eventos' || data.eventsAdmin) && (x[0] !== 'empregos' || data.jobsAdmin) && (x[0] !== 'coleta' || data.coletaAdmin) && (x[0] !== 'organizacao' || data.organization) && (x[0] !== 'sons' || data.soundsAdmin) && (x[0] !== 'pagamentos' || data.paymentsAdmin) && (x[0] !== 'entregas' || data.shippingAdmin) && (x[0] !== 'guardiao' || data.guardiaoAdmin))
    ).map(x => x[0])
  );

  const shell = el('div', undefined, 'adm-shell' + (drawerOpen ? ' is-drawer-open' : ''));
  const backdrop = el('div', undefined, 'adm-backdrop');
  backdrop.onclick = () => { drawerOpen = false; render(); };

  const sidebar = el('aside', undefined, 'adm-sidebar');
  sidebar.setAttribute('aria-label', 'Navegação administrativa');
  const sBrand = el('div', undefined, 'adm-side-brand');
  const sBrandTxt = el('div');
  sBrandTxt.append(el('strong', translatorOnly ? 'Traduções' : fotografosOnly ? 'Fotógrafos Admin' : guardiaoOnly ? 'Guardião da Floresta' : marketOnly ? 'Mercado Admin' : 'Maloca dos Caciques'), el('small', 'Etnias.site · Gestão'));
  const sClose = btn('✕', () => { drawerOpen = false; render(); }, 'adm-side-close');
  sClose.setAttribute('aria-label', 'Fechar menu');
  sBrand.append(sBrandTxt, sClose);
  sidebar.append(sBrand);

  const sNav = el('nav', undefined, 'adm-side-nav');
  navGroups.forEach(g => {
    const groupItems = g.items.filter(id => visibleIds.has(id));
    if (!groupItems.length) return;
    const gWrap = el('div', undefined, 'adm-side-group');
    gWrap.append(el('div', g.title, 'adm-side-group-title'));
    groupItems.forEach(id => {
      const m = tabMeta[id] || { icon: '•', label: id };
      const b = btn('', () => go(id), 'adm-side-btn');
      b.setAttribute('aria-current', tab === id ? 'page' : 'false');
      b.append(el('span', m.label, 'adm-side-lbl'));
      const cnt = badgeFor(id);
      if (cnt > 0) b.append(el('span', String(cnt), 'adm-count'));
      gWrap.append(b);
    });
    sNav.append(gWrap);
  });
  sidebar.append(sNav);

  const sFoot = el('div', undefined, 'adm-side-foot');
  const backLink = el('a', '← Voltar para a rede', 'adm-side-back'); backLink.href = '/';
  sFoot.append(backLink, el('small', `${data.viewer.name || 'Equipe'} · ${levelNames[data.level] || levelNames[data.role] || 'Equipe'}`, 'adm-muted'));
  sidebar.append(sFoot);

  const workspace = el('div', undefined, 'adm-workspace');
  const topbar = el('header', undefined, 'adm-topbar');
  const topLeft = el('div', undefined, 'adm-top-left');
  const burger = btn('☰', () => { drawerOpen = !drawerOpen; render(); }, 'adm-burger');
  burger.setAttribute('aria-label', 'Abrir menu administrativo');
  const activeMeta = tabMeta[tab] || { icon: '', label: 'Painel' };
  const t = el('div', undefined, 'adm-top-title');
  t.append(el('h1', translatorOnly ? 'Traduções' : guardiaoOnly ? 'Gestão do Guardião da Floresta' : marketOnly ? 'Gestão Comercial · Mercado' : activeMeta.label), el('p', translatorOnly ? 'Ajude a levar o Etnias para a sua língua.' : `${data.viewer?.name || ''} · ${guardiaoOnly ? (data.role === 'lideranca' ? 'Liderança territorial' : 'Moderador territorial') : (levelNames[data.level] || levelNames[data.role] || 'Equipe')} · ${fmtDate(Date.now())}`, 'adm-muted'));
  topLeft.append(burger, t);

  const topRight = el('div', undefined, 'adm-top-right');
  if (!translatorOnly && !marketOnly && !guardiaoOnly) {
    const sf = el('form', undefined, 'adm-top-search');
    const si = el('input'); si.type = 'search'; si.placeholder = 'Buscar pessoa…'; si.value = query; si.setAttribute('aria-label', 'Buscar pessoa na rede');
    const sb = el('button', '🔍', 'adm-btn'); sb.type = 'submit'; sb.setAttribute('aria-label', 'Buscar');
    sf.onsubmit = async e => {
      e.preventDefault();
      query = si.value.trim();
      tab = 'pessoas';
      history.replaceState(null, '', '#pessoas');
      try { data = await api(); render(); } catch (err) { toast(err.message, true); }
    };
    sf.append(si, sb);
    const bellCnt = data.pendingSummary?.total || 0;
    const bell = btn('🔔', () => go('pendencias'), 'adm-bell-btn');
    bell.setAttribute('aria-label', 'Central de pendências');
    if (bellCnt > 0) bell.append(el('span', String(bellCnt), 'adm-count'));
    topRight.append(sf, bell);
  }
  topRight.append(btn('Atualizar', () => load(true), 'is-primary'));
  topbar.append(topLeft, topRight);

  const liteMap = { 'opy-paginas': 'opyPages', 'opy-blogs': 'opyBlogs', comunidades: 'opyCommunities', mercado: 'marketAdmin', momentos: 'momentosAdmin', eventos: 'eventsAdmin', empregos: 'jobsAdmin', coleta: 'coletaAdmin', organizacao: 'organization', sons: 'soundsAdmin', pagamentos: 'paymentsAdmin', entregas: 'shippingAdmin', guardiao: 'guardiaoAdmin' };
  const tabNeedsFull = data._lite && tab !== 'visao' && tab !== 'traducoes' && tab !== 'fotografos' && (
    (liteMap[tab] && data[liteMap[tab]]?._lite) ||
    (tab === 'pendencias' && !data.filas) ||
    (tab === 'alertas' && !data.alerts) ||
    (tab === 'pessoas' && !data.people) ||
    (tab === 'conteudo' && !data.content) ||
    (tab === 'comunicados' && !data.announcements) ||
    (tab === 'registro' && !data.log) ||
    (tab === 'branding' && !data.branding)
  );
  if (tabNeedsFull) prefetchFull();

  const main = el('section', undefined, 'adm-main'); main.tabIndex = -1; main.setAttribute('aria-label', activeMeta.label);
  main.append(tabNeedsFull ? el('p', 'Carregando módulo…', 'adm-loading') : (views[tab] || views.visao)());
  workspace.append(topbar, main);
  shell.append(backdrop, sidebar, workspace);
  root.replaceChildren(shell);
}
const tabFromHash = () => { const next = location.hash.replace('#', '') || 'visao'; if (translatorOnly) return 'traducoes'; if (data?.level === 'marketing_manager' && !data?.perms?.pages_view && !data?.perms?.team_view) return 'mercado'; if (next === 'desenvolvimento' && !data?.development) return 'visao'; if (next === 'branding' && !data?.branding) return 'visao'; return views[next] ? next : 'visao'; };
window.addEventListener('hashchange', () => { tab = tabFromHash(); render(); });
// Não recarrega enquanto alguém digita (comunicado, busca, tradução, personalização, OPY Páginas, OPY Blogs, Comunidades, Mercado, MOMENTOS): o redesenho apagaria o texto.
load(); setInterval(() => { if (!document.hidden && !document.querySelector('.adm-dialog[open]') && tab !== 'pessoas' && tab !== 'traducoes' && tab !== 'comunicados' && tab !== 'branding' && tab !== 'opy-paginas' && tab !== 'opy-blogs' && tab !== 'comunidades' && tab !== 'mercado' && tab !== 'momentos' && tab !== 'pagamentos' && tab !== 'entregas' && tab !== 'guardiao' && !root.contains(document.activeElement)) load(false); }, 60000);
})();
