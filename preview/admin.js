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
const tabs = [['visao', 'Visão geral'], ['opy-paginas', 'OPY Páginas'], ['opy-blogs', 'OPY Blogs'], ['comunidades', 'OPY Comunidades'], ['mercado', 'Mercado'], ['decisoes', 'Decisões'], ['alertas', 'Alertas'], ['pessoas', 'Pessoas'], ['conteudo', 'Conteúdo'], ['comunicados', 'Comunicados'], ['registro', 'Registro'], ['midia', 'Reações e figurinhas'], ['branding', 'Cadastro e login'], ['traducoes', 'Traduções'], ['desenvolvimento', 'Desenvolvimento']];
// Painel de traduções (GET /api/community?view=i18n). Quem só traduz entra direto nele.
let idata = null, ilang = '', ifilter = 'faltando', iquery = '', ipage = 0, translatorOnly = false;
// Rascunhos de tradução por frase: sobrevivem ao redesenho da lista ao enviar uma sugestão ou buscar.
const idrafts = new Map();
async function api18(body) {
  const r = await fetch('/api/community?view=i18n', { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(j.error || 'Não foi possível concluir.'), { status: r.status });
  return j;
}
async function act18(body, done) { if (busy) return; busy = true; try { idata = await api18(body); render(); toast(done); } catch (e) { toast(e.message, true); } finally { busy = false; } }

async function api(body) {
  const url = '/api/community?' + new URLSearchParams({ view: 'admin', ...(query ? { q: query } : {}) });
  const r = await fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/entrar/?next=/admin/'; throw Error('Entre novamente.'); }
  if (!r.ok) throw Object.assign(Error(j.error || 'Não foi possível concluir.'), { status: r.status });
  return j;
}
function toast(msg, bad) { const t = el('p', msg, 'adm-toast' + (bad ? ' is-bad' : '')); t.setAttribute('role', bad ? 'alert' : 'status'); document.body.append(t); setTimeout(() => t.remove(), 4200); }
async function act(body, done) { if (busy) return; busy = true; try { data = await api(body); render(); toast(done); } catch (e) { toast(e.message, true); } finally { busy = false; } }
async function load() {
  try { data = await api(); translatorOnly = false; if (tab === 'traducoes') idata = await api18(); render(); }
  catch (e) {
    // Só quem é apenas tradutor (403 no painel) cai na visão de traduções; falha de rede mantém o painel como está.
    if (e.status !== 403) { if (data) toast(e.message, true); else root.replaceChildren(el('div', e.message, 'adm-denied')); return; }
    try { idata = await api18(); translatorOnly = true; tab = 'traducoes'; data = { viewer: { name: '' }, role: 'translator', openAlerts: 0 }; render(); }
    catch { root.replaceChildren(el('div', e.message, 'adm-denied')); }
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
    const d = el('dialog', undefined, 'adm-dialog'); d.append(el('h2', 'Senha provisória de ' + p.name), el('p', 'Passe à pessoa por um canal seguro. Ela não aparece de novo e vale por 48 horas.', 'adm-muted'));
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
    const k = data.kpis, box = el('div');
    const grid = el('div', undefined, 'adm-kpis');
    grid.append(kpiCard('Membros', k.members.total, k.members.now, k.members.before), kpiCard('Pessoas ativas', k.active.now, k.active.now, k.active.before, 'publicaram, comentaram ou conversaram em 7 dias'),
      kpiCard('Publicações', k.posts.total, k.posts.now, k.posts.before), kpiCard('Comentários', k.comments.total, k.comments.now, k.comments.before),
      kpiCard('Mensagens', k.messages.total, k.messages.now, k.messages.before), kpiCard('Chamadas', k.calls.total, k.calls.now, k.calls.before, k.calls.minutes + ' min no total'),
      kpiCard('Comunidades', k.communities.total, undefined, undefined, k.communities.members + ' participações'), kpiCard('Stories no ar', k.stories.active));
    box.append(grid);
    // Quem está na rede: pertencimento autodeclarado e povos mais presentes (dado do perfil, opcional).
    const b = k.belonging || { indigena: 0, naoIndigena: 0, semInfo: 0 }; const bc = el('section', undefined, 'adm-card'); bc.append(el('h3', 'Quem está na rede (autodeclaração no perfil)'));
    bc.append(table(['Pertencimento', 'Pessoas'], [['Indígenas', b.indigena], ['Não indígenas', b.naoIndigena], ['Não informaram', b.semInfo]]));
    if (k.povos?.length) { bc.append(el('h4', 'Povos mais presentes')); bc.append(table(['Povo / etnia', 'Pessoas'], k.povos.map(p => [p.name, p.count]))); } else bc.append(el('p', 'Ninguém informou o povo ainda. O campo está em Editar perfil → Pertencimento.', 'adm-muted'));
    box.append(bc);
    const charts = el('div', undefined, 'adm-charts'); charts.append(chart('Novos membros', data.series.members, data.series.days), chart('Publicações', data.series.posts, data.series.days), chart('Mensagens', data.series.messages, data.series.days)); box.append(charts);
    const lower = el('div', undefined, 'adm-two');
    const al = el('section', undefined, 'adm-card'); al.append(el('h3', 'Alertas que pedem atenção'));
    const open = data.alerts.filter(a => a.status === 'aberto').slice(0, 3); if (!open.length) al.append(el('p', 'Nenhum alerta aberto. A comunidade está tranquila.', 'adm-empty')); open.forEach(a => al.append(alertCard(a)));
    if (data.openAlerts > 3) al.append(btn(`Ver todos os ${data.openAlerts} alertas`, () => go('alertas')));
    const h = data.health, hc = el('section', undefined, 'adm-card'); hc.append(el('h3', 'Saúde da plataforma'));
    hc.append(table(['Item', 'Valor'], [['Contas', h.accounts], ['Publicações (com acervo)', h.posts], ['Mensagens', h.messages], ['Fotos e anexos', h.media], ['Tamanho dos dados', h.dataKb + ' KB'], ['Backup', 'diário e criptografado (03:30)']]));
    lower.append(al, hc); box.append(lower); return box;
  },
  alertas() {
    const box = el('div'); box.append(el('p', 'Denúncias de pessoas e sinais automáticos (por exemplo, alguém bloqueado por várias pessoas). Toda decisão fica no registro.', 'adm-muted'));
    if (!data.alerts.length) box.append(el('p', 'Nenhum alerta até agora.', 'adm-empty')); data.alerts.forEach(a => box.append(alertCard(a))); return box;
  },
  pessoas() {
    const box = el('div'); const f = el('form', undefined, 'adm-search'); const i = el('input'); i.type = 'search'; i.placeholder = 'Buscar por nome ou @usuário'; i.value = query; i.setAttribute('aria-label', 'Buscar pessoas'); const sb = el('button', 'Buscar', 'adm-btn is-primary'); sb.type = 'submit'; f.append(i, sb);
    f.onsubmit = async e => { e.preventDefault(); query = i.value.trim(); try { data = await api(); render(); } catch (err) { toast(err.message, true); } }; box.append(f);
    box.append(table(['Pessoa', 'Papel', 'Situação', 'Atividade', 'Publicações', 'Denúncias', 'Bloqueios', 'Ações'], data.people.map(p => {
      const who = el('div'); who.append(personLink(p.name, p.key), el('small', p.username ? ' @' + p.username : '', 'adm-muted'));
      const status = p.suspension ? pill(p.suspension.until ? 'Suspensa até ' + fmtDay(p.suspension.until) : 'Suspensa', 'is-danger') : pill('Ativa', 'is-ok');
      const actions = el('div', undefined, 'adm-actions');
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
  async function paint() {
    const [ex, st] = await Promise.all([getx('view=extras'), getx('view=stickers&all=1')]);
    const items = (ex.reactions || []).slice().sort((a, b) => a.order - b.order);
    const active = items.filter(r => r.active).length;
    const h = el('h2', 'Ícones de reação (curtir)'); const p = el('p', `Aparecem na bandeja ao segurar ou passar o mouse no Curtir. Até 6 ativos (agora ${active}). SVG ou PNG de até 512 KB; o SVG é limpo antes de salvar.`, 'adm-muted');
    const list = el('ol', undefined, 'adm-react-list');
    items.forEach((r, i) => {
      const li = el('li'); const thumb = el('span', undefined, 'adm-react-thumb');
      if (r.mediaId) { const im = el('img'); im.src = '/api/media?id=' + r.mediaId; im.alt = ''; im.width = 32; im.height = 32; thumb.append(im); } else thumb.textContent = BUILTIN_GLYPH[r.id] || '⭐';
      const name = el('input'); name.value = r.label; name.maxLength = 24; name.setAttribute('aria-label', 'Nome do ícone ' + r.label);
      name.onchange = () => run(() => post({ action: 'reaction_save', id: r.id, label: name.value }), 'Nome salvo.');
      const on = el('input'); on.type = 'checkbox'; on.checked = r.active; const lab = el('label', undefined, 'adm-check'); lab.append(on, document.createTextNode(' Ativo'));
      on.onchange = () => run(() => post({ action: 'reaction_save', id: r.id, label: name.value, active: on.checked }), on.checked ? 'Ícone ativado.' : 'Ícone desativado.').then(() => {}, () => {});
      const move = dir => () => { const ids = items.map(x => x.id); const j = i + dir; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; run(() => post({ action: 'reaction_reorder', ids }), 'Ordem salva.'); };
      const up = btn('↑', move(-1)); up.setAttribute('aria-label', 'Subir ' + r.label); const down = btn('↓', move(1)); down.setAttribute('aria-label', 'Descer ' + r.label);
      li.append(thumb, name, lab, up, down);
      if (!r.builtin) { const del = btn('Apagar', () => { if (confirm('Apagar este ícone? Quem reagiu com ele passa a ter a reação Curti.')) run(() => post({ action: 'reaction_delete', id: r.id }), 'Ícone apagado.'); }); li.append(del); }
      list.append(li);
    });
    const form = el('form', undefined, 'adm-inline-form');
    const label = el('input'); label.placeholder = 'Nome (ex.: Força)'; label.maxLength = 24; label.required = true; label.setAttribute('aria-label', 'Nome do novo ícone');
    const file = el('input'); file.type = 'file'; file.accept = '.svg,image/svg+xml,image/png,image/webp,image/gif'; file.required = true; file.setAttribute('aria-label', 'Arquivo do ícone');
    form.append(label, file, btn('Adicionar ícone', () => {}, 'adm-primary')); form.lastChild.type = 'submit';
    form.onsubmit = e => { e.preventDefault(); run(async () => post({ action: 'reaction_save', label: label.value, ...(await fileBody(file.files[0])) }), 'Ícone adicionado (inativo até você ativar).'); };
    reactCard.replaceChildren(h, p, list, form);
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
      head.append(lab, btn('Apagar pacote', () => { if (confirm('Apagar o pacote e as figurinhas dele?')) run(() => post({ action: 'sticker_pack_delete', id: pack.id }), 'Pacote apagado.'); }));
      const grid = el('div', undefined, 'adm-sticker-grid');
      pack.items.forEach(it => { const f = el('figure'); const im = el('img'); im.src = '/api/media?id=' + it.mediaId; im.alt = it.name; im.width = 64; im.height = 64; const x = btn('Remover', () => run(() => post({ action: 'sticker_delete', id: it.id }), 'Figurinha removida.')); x.setAttribute('aria-label', 'Remover figurinha ' + it.name); f.append(im, el('figcaption', it.name), x); grid.append(f); });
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
function go(next) { tab = next; history.replaceState(null, '', '#' + next); render(); root.querySelector('.adm-main')?.focus(); }
function render() {
  if (!data) return;
  const levelNames = { superadmin: 'Superadministrador', admin: 'Administração', moderator: 'Moderação', analyst: 'Analista', marketing_manager: 'Gestor de Marketing', support: 'Suporte' };
  const marketOnly = data.level === 'marketing_manager' && !data.perms?.pages_view && !data.perms?.team_view;
  if (marketOnly) tab = 'mercado';
  const head = el('header', undefined, 'adm-head'); const t = el('div'); t.append(el('h1', translatorOnly ? 'Traduções' : marketOnly ? 'Gestão Comercial · Mercado' : 'Maloca dos Caciques'), el('p', translatorOnly ? 'Ajude a levar o Etnias para a sua língua.' : `${data.viewer.name} · ${levelNames[data.level] || levelNames[data.role] || 'Equipe'} · atualizado ${fmtDate(Date.now())}`, 'adm-muted'));
  head.append(t, btn('Atualizar', load));
  const nav = el('nav', undefined, 'adm-tabs'); nav.setAttribute('aria-label', 'Áreas do centro de gestão');
  const opyPending = (data.opyPages?.overview?.pending || 0) + (data.opyPages?.overview?.pendingReports || 0);
  const blogsPending = (data.opyBlogs?.overview?.pendingBlogs || 0) + (data.opyBlogs?.overview?.pendingArticles || 0) + (data.opyBlogs?.overview?.pendingRevisions || 0) + (data.opyBlogs?.overview?.openReports || 0);
  const commPending = (data.opyCommunities?.overview?.pendingCount || 0) + (data.opyCommunities?.overview?.correctionCount || 0) + (data.opyCommunities?.overview?.openReports || 0) + (data.opyCommunities?.overview?.suspendedCount || 0) + (data.opyCommunities?.overview?.blockedCount || 0);
  const mkPending = (data.marketAdmin?.kpis?.storesPending || 0) + (data.marketAdmin?.kpis?.storesCorrection || 0) + (data.marketAdmin?.kpis?.commissionsPending || 0);
  const visibleTabs = translatorOnly ? tabs.filter(x => x[0] === 'traducoes')
    : marketOnly ? tabs.filter(x => x[0] === 'mercado')
    : tabs.filter(x => (x[0] !== 'desenvolvimento' || data.development) && (x[0] !== 'branding' || data.branding) && (x[0] !== 'mercado' || data.marketAdmin));
  visibleTabs.forEach(([id, label]) => { const b = btn(label, () => go(id), 'adm-tab'); b.setAttribute('aria-current', String(tab === id)); if (id === 'alertas' && data.openAlerts) b.append(el('span', String(data.openAlerts), 'adm-count')); if (id === 'opy-paginas' && opyPending) b.append(el('span', String(opyPending), 'adm-count')); if (id === 'opy-blogs' && blogsPending) b.append(el('span', String(blogsPending), 'adm-count')); if (id === 'comunidades' && commPending) b.append(el('span', String(commPending), 'adm-count')); if (id === 'mercado' && mkPending) b.append(el('span', String(mkPending), 'adm-count')); nav.append(b); });
  const main = el('section', undefined, 'adm-main'); main.tabIndex = -1; main.setAttribute('aria-label', tabs.find(x => x[0] === tab)?.[1] || ''); main.append((views[tab] || views.visao)());
  root.replaceChildren(head, nav, main);
}
const tabFromHash = () => { const next = location.hash.replace('#', '') || 'visao'; if (translatorOnly) return 'traducoes'; if (data?.level === 'marketing_manager' && !data?.perms?.pages_view && !data?.perms?.team_view) return 'mercado'; if (next === 'desenvolvimento' && !data?.development) return 'visao'; if (next === 'branding' && !data?.branding) return 'visao'; return views[next] ? next : 'visao'; };
window.addEventListener('hashchange', () => { tab = tabFromHash(); render(); });
// Não recarrega enquanto alguém digita (comunicado, busca, tradução, personalização, OPY Páginas, OPY Blogs, Comunidades, Mercado): o redesenho apagaria o texto.
load(); setInterval(() => { if (!document.hidden && !document.querySelector('.adm-dialog[open]') && tab !== 'pessoas' && tab !== 'traducoes' && tab !== 'comunicados' && tab !== 'branding' && tab !== 'opy-paginas' && tab !== 'opy-blogs' && tab !== 'comunidades' && tab !== 'mercado' && !root.contains(document.activeElement)) load(); }, 60000);
})();
