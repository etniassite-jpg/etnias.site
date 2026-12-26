(() => {
'use strict';

const PERIODOS = { semana: 'Por semana', mes: 'Por mês', ano: 'Por ano', vitalicio: 'Vitalício' };
const fmtPrice = (v, cur) => {
  const sym = cur === 'USD' ? 'US$ ' : 'R$ ';
  return sym + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

let editingPlanId = '';

window.OpyAdminPlanosView = function ({ data, el, btn, pill, act }) {
  const card = (title, ...kids) => {
    const s = el('section', undefined, 'adm-card');
    s.append(el('h3', title), ...kids);
    return s;
  };
  const root = el('div', undefined, 'adm-planos-wrap');
  const pa = data.planosAdmin || { config: {}, planos: [], impulsosAtivos: [], verificadosCount: 0 };
  const cfg = pa.config || {};
  const planos = pa.planos || [];
  const ativos = pa.impulsosAtivos || [];
  const filas = data.filas || { planos: [], campanhas: [] };

  // 1. Banner estilo Etnias PRO (inspirado no modelo clássico, adaptado ao Etnias)
  const hero = el('section', undefined, 'adm-pro-hero');
  const heroTxt = el('div');
  heroTxt.append(
    el('div', undefined, 'adm-pro-badge-row')
  );
  heroTxt.firstChild.append(
    el('strong', 'Etnias PRO'),
    pill(cfg.modoTeste ? 'MODO TESTE' : 'PRODUÇÃO', cfg.modoTeste ? 'is-warn' : 'is-ok'),
    pill(cfg.aberto ? 'Contratação aberta' : 'Contratação pausada', cfg.aberto ? 'is-ok' : 'is-muted')
  );
  heroTxt.append(
    el('h2', 'Planos, Impulsionamento & Formas de Pagamento'),
    el('p', `Personalize nomes, preços, limites e benefícios de cada plano. Contas verificadas com Selo Cocar: ${pa.verificadosCount || 0} · Impulsos ativos no feed: ${ativos.length}.`)
  );
  hero.append(heroTxt);
  root.append(hero);

  // 2. Tabela Comparativa de Planos (modelo WoWonder Pro editável!)
  const tableWrap = el('div', undefined, 'adm-pro-matrix-wrap');
  const tbl = el('table', undefined, 'adm-pro-matrix');
  const thead = el('thead');
  const headTr = el('tr');
  headTr.append(el('th', 'Recursos do Plano', 'adm-pro-feat-col'));
  planos.forEach(p => {
    const th = el('th', undefined, 'adm-pro-plan-col' + (!p.ativo ? ' is-off' : ''));
    const ic = el('span', p.icone || '⭐', 'adm-pro-icon');
    ic.style.background = p.cor || '#c97a2b';
    th.append(ic, el('strong', p.nome), el('small', p.ativo ? 'Ativo' : 'Oculto', 'adm-muted'));
    headTr.append(th);
  });
  thead.append(headTr);
  tbl.append(thead);

  const tbody = el('tbody');
  const addRow = (label, fn) => {
    const tr = el('tr');
    tr.append(el('td', label, 'adm-pro-feat-lbl'));
    planos.forEach(p => {
      const td = el('td', undefined, 'adm-pro-val');
      const v = fn(p);
      if (v instanceof Node) td.append(v);
      else td.textContent = String(v);
      tr.append(td);
    });
    tbody.append(tr);
  };
  const yn = ok => el('span', ok ? '✓' : '✕', ok ? 'adm-pro-yes' : 'adm-pro-no');

  addRow('Preço', p => `${fmtPrice(p.preco, cfg.moeda)} / ${PERIODOS[p.periodo] || p.periodo}`);
  addRow('Membro em destaque', p => yn(p.membroDestaque));
  addRow('Ver visitantes do perfil', p => yn(p.visitantesPerfil));
  addRow('Mostrar / ocultar visto por último', p => yn(p.ocultarVistoPorUltimo));
  addRow('Selo Cocar / Verificado', p => yn(p.seloVerificado));
  addRow('Postagens impulsionadas', p => p.impulsosPublicacoes > 0 ? `${p.impulsosPublicacoes} posts` : yn(false));
  addRow('Promoção de páginas', p => p.impulsosPaginas > 0 ? `${p.impulsosPaginas} páginas` : yn(false));
  addRow('Desconto em serviços', p => p.descontoPct > 0 ? `${p.descontoPct}% OFF` : yn(false));
  addRow('Ação (Admin)', p => {
    const b = btn(editingPlanId === p.id ? 'Editando…' : 'Editar plano', () => {
      editingPlanId = editingPlanId === p.id ? '' : p.id;
      const ed = document.getElementById('adm-plan-editor-slot');
      if (ed) {
        renderEditor(ed);
        if (editingPlanId) ed.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 'is-primary adm-pro-edit-btn');
    b.style.background = p.cor || '#c97a2b';
    b.style.borderColor = p.cor || '#c97a2b';
    return b;
  });
  tbl.append(tbody);
  tableWrap.append(tbl);

  // Versão Mobile (cards empilhados perfeitamente alinhados para smartphone, sem tabela espremida!)
  const mobileCards = el('div', undefined, 'adm-pro-mobile-cards');
  planos.forEach(p => {
    const mc = el('article', undefined, 'adm-pro-mcard' + (!p.ativo ? ' is-off' : ''));
    mc.style.borderTopColor = p.cor || '#c97a2b';
    const mh = el('div', undefined, 'adm-pro-mcard-head');
    const ic = el('span', p.icone || '⭐', 'adm-pro-icon');
    ic.style.background = p.cor || '#c97a2b';
    const mTitle = el('div', undefined, 'adm-pro-mcard-title');
    mTitle.append(
      el('strong', p.nome),
      el('span', `${fmtPrice(p.preco, cfg.moeda)} · ${PERIODOS[p.periodo] || p.periodo}`, 'adm-pro-mcard-price')
    );
    mh.append(ic, mTitle, pill(p.ativo ? 'Ativo' : 'Oculto', p.ativo ? 'is-ok' : 'is-muted'));

    const feats = el('ul', undefined, 'adm-pro-mcard-feats');
    const addFeat = (ok, txt) => {
      const li = el('li', undefined, ok ? 'is-yes' : 'is-no');
      li.append(el('span', ok ? '✓' : '✕', ok ? 'adm-pro-yes' : 'adm-pro-no'), el('span', txt));
      feats.append(li);
    };
    addFeat(p.membroDestaque, 'Membro em destaque');
    addFeat(p.visitantesPerfil, 'Ver visitantes do perfil');
    addFeat(p.ocultarVistoPorUltimo, 'Mostrar / ocultar visto por último');
    addFeat(p.seloVerificado, 'Selo Cocar / Verificado');
    addFeat(p.impulsosPublicacoes > 0, p.impulsosPublicacoes > 0 ? `${p.impulsosPublicacoes} posts impulsionados` : 'Sem impulso de posts');
    addFeat(p.impulsosPaginas > 0, p.impulsosPaginas > 0 ? `${p.impulsosPaginas} páginas promovidas` : 'Sem promoção de páginas');
    addFeat(p.descontoPct > 0, p.descontoPct > 0 ? `${p.descontoPct}% OFF em serviços` : 'Sem desconto em serviços');

    const eb = btn(editingPlanId === p.id ? 'Editando…' : 'Editar plano', () => {
      editingPlanId = editingPlanId === p.id ? '' : p.id;
      const ed = document.getElementById('adm-plan-editor-slot');
      if (ed) {
        renderEditor(ed);
        if (editingPlanId) ed.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 'is-primary adm-pro-edit-btn');
    eb.style.background = p.cor || '#c97a2b';
    eb.style.borderColor = p.cor || '#c97a2b';

    mc.append(mh, feats, eb);
    mobileCards.append(mc);
  });

  const editorSlot = el('div');
  editorSlot.id = 'adm-plan-editor-slot';

  const renderEditor = slot => {
    slot.replaceChildren();
    const p = planos.find(x => x.id === editingPlanId);
    if (!p) return;
    const f = el('form', undefined, 'adm-form adm-plan-editor');
    f.append(el('h3', `Editando plano: ${p.icone} ${p.nome}`), el('p', 'Você pode renomear o plano, ajustar o preço, período e escolher exatamente o que ele libera (ambiente de teste).', 'adm-muted'));
    const mkField = (lbl, input) => { const w = el('label', undefined, 'adm-field'); w.append(el('span', lbl), input); return w; };
    const iNome = Object.assign(el('input'), { value: p.nome, required: true, maxLength: 40 });
    const iIcone = Object.assign(el('input'), { value: p.icone || '⭐', maxLength: 4 });
    const iCor = Object.assign(el('input'), { type: 'color', value: p.cor || '#c97a2b' });
    const iPreco = Object.assign(el('input'), { type: 'number', step: '0.01', min: '0', value: String(p.preco ?? 0) });
    const sPer = el('select');
    Object.entries(PERIODOS).forEach(([k, v]) => { const o = el('option', v); o.value = k; if (k === p.periodo) o.selected = true; sPer.append(o); });
    const iPosts = Object.assign(el('input'), { type: 'number', min: '0', max: '500', value: String(p.impulsosPublicacoes || 0) });
    const iPages = Object.assign(el('input'), { type: 'number', min: '0', max: '500', value: String(p.impulsosPaginas || 0) });
    const iDesc = Object.assign(el('input'), { type: 'number', min: '0', max: '100', value: String(p.descontoPct || 0) });

    const grid = el('div', undefined, 'adm-plan-edit-grid');
    grid.append(
      mkField('Nome do plano', iNome),
      mkField('Ícone (emoji)', iIcone),
      mkField('Cor do plano', iCor),
      mkField(`Preço (${cfg.moeda || 'BRL'})`, iPreco),
      mkField('Período', sPer),
      mkField('Postagens impulsionadas', iPosts),
      mkField('Páginas promovidas', iPages),
      mkField('Desconto (%)', iDesc)
    );

    const mkChk = (lbl, checked) => {
      const l = el('label', undefined, 'adm-check');
      const c = Object.assign(el('input'), { type: 'checkbox', checked: !!checked });
      l.append(c, el('span', lbl));
      return { l, c };
    };
    const cDest = mkChk('Membro em destaque', p.membroDestaque);
    const cVis = mkChk('Ver visitantes do perfil', p.visitantesPerfil);
    const cLast = mkChk('Mostrar / ocultar visto por último', p.ocultarVistoPorUltimo);
    const cSelo = mkChk('Incluir selo Cocar / Verificado', p.seloVerificado);
    const cAtivo = mkChk('Plano visível para contratação', p.ativo);
    const chks = el('div', undefined, 'adm-plan-checks');
    chks.append(cDest.l, cVis.l, cLast.l, cSelo.l, cAtivo.l);

    const acts = el('div', undefined, 'adm-actions');
    const saveB = el('button', 'Salvar plano', 'adm-btn is-primary'); saveB.type = 'submit';
    const cancelB = btn('Fechar editor', () => { editingPlanId = ''; renderEditor(slot); });
    acts.append(saveB, cancelB);

    f.append(grid, chks, acts);
    f.onsubmit = async ev => {
      ev.preventDefault();
      await act({
        action: 'admin_plan_item_save',
        id: p.id,
        nome: iNome.value.trim(),
        icone: iIcone.value.trim() || '⭐',
        cor: iCor.value,
        preco: Number(iPreco.value),
        periodo: sPer.value,
        impulsosPublicacoes: Number(iPosts.value),
        impulsosPaginas: Number(iPages.value),
        descontoPct: Number(iDesc.value),
        membroDestaque: cDest.c.checked,
        visitantesPerfil: cVis.c.checked,
        ocultarVistoPorUltimo: cLast.c.checked,
        seloVerificado: cSelo.c.checked,
        ativo: cAtivo.c.checked
      }, `Plano "${iNome.value.trim()}" atualizado!`);
      editingPlanId = '';
    };
    slot.append(f);
  };
  renderEditor(editorSlot);

  root.append(card('Comparativo de Planos (clique em "Editar plano" para personalizar)', tableWrap, mobileCards, editorSlot));

  // 3. Formas de Pagamento e Aquisição de Planos
  const cfgForm = el('form', undefined, 'adm-form');
  const mkC = (lbl, checked) => {
    const l = el('label', undefined, 'adm-check');
    const c = Object.assign(el('input'), { type: 'checkbox', checked: !!checked });
    l.append(c, el('span', lbl));
    return { l, c };
  };
  const cOpen = mkC('Contratação de planos aberta para usuários', cfg.aberto);
  const cTest = mkC('Modo Teste ativo (simulação sem cobrança real)', cfg.modoTeste);
  const cCocar = mkC('Selo Cocar com impulso livre (botão nos 3 pontinhos da postagem)', cfg.cocarImpulsoLivre !== false);
  const cPix = mkC('Pix (via Etnias Pagamentos)', cfg.metodos?.pix !== false);
  const cTransf = mkC('Transferência bancária / Comprovante manual', cfg.metodos?.transferencia !== false);
  const cCard = mkC('Cartão de crédito / débito', !!cfg.metodos?.cartao);

  const sMoeda = el('select');
  [['BRL', 'Real brasileiro (R$ BRL)'], ['USD', 'Dólar (US$ USD)']].forEach(([k, v]) => {
    const o = el('option', v); o.value = k; if (k === (cfg.moeda || 'BRL')) o.selected = true; sMoeda.append(o);
  });
  const iPix = Object.assign(el('input'), { value: cfg.chavePix || '', maxLength: 140, placeholder: 'Ex.: financeiro@etnias.site ou CNPJ/Chave aleatória' });
  const tInst = Object.assign(el('textarea'), { rows: 3, maxLength: 600, value: cfg.instrucoes || '', placeholder: 'Instruções exibidas ao usuário na hora de adquirir um plano…' });

  const mkF = (lbl, inp) => { const w = el('label', undefined, 'adm-field'); w.append(el('span', lbl), inp); return w; };
  const cfgChecks = el('div', undefined, 'adm-plan-checks');
  cfgChecks.append(cOpen.l, cTest.l, cCocar.l, cPix.l, cTransf.l, cCard.l);
  const cfgGrid = el('div', undefined, 'adm-plan-edit-grid');
  cfgGrid.append(mkF('Moeda dos planos', sMoeda), mkF('Chave Pix / Recebimento', iPix));
  const saveCfg = el('button', 'Salvar formas de pagamento e aquisição', 'adm-btn is-primary'); saveCfg.type = 'submit';
  cfgForm.append(cfgChecks, cfgGrid, mkF('Instruções de aquisição do plano', tInst), saveCfg);
  cfgForm.onsubmit = async ev => {
    ev.preventDefault();
    await act({
      action: 'admin_plan_config_save',
      aberto: cOpen.c.checked,
      modoTeste: cTest.c.checked,
      cocarImpulsoLivre: cCocar.c.checked,
      moeda: sMoeda.value,
      metodos: { pix: cPix.c.checked, transferencia: cTransf.c.checked, cartao: cCard.c.checked },
      chavePix: iPix.value.trim(),
      instrucoes: tInst.value.trim()
    }, 'Configurações de Planos e Pagamento salvas!');
  };
  root.append(card('Formas de Pagamento & Aquisição de Planos', el('p', 'Defina como os usuários contratam planos e quais meios de pagamento ficam disponíveis (integrado ao Etnias Pagamentos).', 'adm-muted'), cfgForm));

  // 4. Gamificação — Sistema de Pontos / Tokens & Missões (tudo na mesma aba Planos & Impulsos!)
  const gam = pa.gamificacao || { ativo: true, nomeMoeda: 'Sementes', limiteDiario: 150, missoes: [], resgatePlanos: {}, totalEmitidos: 0, participantesPontos: 0 };
  const gamForm = el('form', undefined, 'adm-form');
  const gAtivo = mkC(`Sistema de pontos ativo (${gam.participantesPontos || 0} participante(s) · ${gam.totalEmitidos || 0} ${gam.nomeMoeda || 'Sementes'} emitidas)`, gam.ativo !== false);
  const gNome = Object.assign(el('input'), { value: gam.nomeMoeda || 'Sementes', maxLength: 30, required: true, placeholder: 'Ex.: Sementes, Tokens Etnias, Pontos' });
  const gLim = Object.assign(el('input'), { type: 'number', min: '10', max: '5000', value: String(gam.limiteDiario ?? 150) });
  const gImpCusto = Object.assign(el('input'), { type: 'number', min: '0', max: '100000', value: String(gam.custoImpulsoSementes ?? 100) });
  const gImpHoras = Object.assign(el('input'), { type: 'number', min: '1', max: '720', value: String(gam.duracaoImpulsoHoras ?? 32) });
  const gTopGrid = el('div', undefined, 'adm-plan-edit-grid');
  gTopGrid.append(
    mkF('Nome do token / pontuação', gNome),
    mkF('Teto diário por usuário (anti-spam)', gLim),
    mkF(`Custo para impulsionar publicação (${gam.nomeMoeda || 'Sementes'})`, gImpCusto),
    mkF('Duração do impulsionamento (horas)', gImpHoras)
  );

  const mList = el('div', undefined, 'adm-gam-missions');
  const mInputs = [];
  (gam.missoes || []).forEach(m => {
    const row = el('div', undefined, 'adm-gam-row');
    const cOn = Object.assign(el('input'), { type: 'checkbox', checked: m.ativo !== false });
    const lblWrap = el('label', undefined, 'adm-gam-lbl');
    lblWrap.append(cOn, el('span', m.label));
    const iPts = Object.assign(el('input'), { type: 'number', min: '0', max: '1000', value: String(m.pontos ?? 10) });
    const iMax = Object.assign(el('input'), { type: 'number', min: '1', max: '50', value: String(m.limiteDia ?? 2) });
    const nums = el('div', undefined, 'adm-gam-nums');
    nums.append(mkF('Pontos', iPts), mkF('Máx./dia', iMax));
    row.append(lblWrap, nums);
    mInputs.push({ id: m.id, label: m.label, cOn, iPts, iMax });
    mList.append(row);
  });

  const redeemGrid = el('div', undefined, 'adm-plan-edit-grid');
  const rInputs = {};
  planos.forEach(p => {
    const inp = Object.assign(el('input'), { type: 'number', min: '0', max: '1000000', value: String(gam.resgatePlanos?.[p.id] ?? 300) });
    rInputs[p.id] = inp;
    redeemGrid.append(mkF(`${p.icone || '⭐'} ${p.nome} (${gam.nomeMoeda || 'Sementes'})`, inp));
  });

  const saveGam = el('button', 'Salvar sistema de pontos e missões', 'adm-btn is-primary'); saveGam.type = 'submit';
  gamForm.append(
    gAtivo.l,
    gTopGrid,
    el('h4', 'Missões que dão pontos dentro do Etnias', 'adm-gam-sub'),
    mList,
    el('h4', 'Custo em pontos para resgatar cada plano gratuitamente (0 = desativado)', 'adm-gam-sub'),
    redeemGrid,
    saveGam
  );
  gamForm.onsubmit = async ev => {
    ev.preventDefault();
    const resgatePlanos = {};
    Object.entries(rInputs).forEach(([pid, inp]) => { resgatePlanos[pid] = Number(inp.value) || 0; });
    await act({
      action: 'admin_gamification_save',
      ativo: gAtivo.c.checked,
      nomeMoeda: gNome.value.trim() || 'Sementes',
      limiteDiario: Number(gLim.value) || 150,
      custoImpulsoSementes: Math.max(0, Number(gImpCusto.value) || 0),
      duracaoImpulsoHoras: Math.max(1, Number(gImpHoras.value) || 32),
      missoes: mInputs.map(x => ({
        id: x.id, label: x.label, pontos: Number(x.iPts.value) || 0, limiteDia: Number(x.iMax.value) || 1, ativo: x.cOn.checked
      })),
      resgatePlanos
    }, 'Sistema de pontos, missões e custo de impulsionamento salvos!');
  };
  root.append(card('🎯 Gamificação — Sistema de Pontos, Missões e Resgate de Planos', el('p', 'Quem não pode pagar um plano acumula pontos cumprindo missões diárias (jogar, curtir, comentar, compartilhar, registrar no Guardião) e troca pelo plano escolhido.', 'adm-muted'), gamForm));

  // 5. Impulsionamentos Ativos no Feed (Cocar + Sementes + Planos + Campanhas)
  const fmtDt = ts => ts ? new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—';
  const kindLabelOf = b => b.kind === 'cocar' ? '🪶 Cocar' : b.kind === 'sementes' ? `🌱 Sementes (${b.sementesGastas || 0})` : b.kind === 'plano' ? '⭐ Plano' : '📢 Campanha';
  const boostList = el('div', undefined, 'adm-list');
  if (!ativos.length) {
    boostList.append(el('p', 'Nenhuma postagem impulsionada ativa no feed neste momento.', 'adm-empty'));
  } else {
    ativos.forEach(b => {
      const row = el('div', undefined, 'adm-item');
      const info = el('div');
      info.append(
        el('strong', `${b.authorName} · ${kindLabelOf(b)}`),
        el('p', b.excerpt),
        el('small', `Post: ${String(b.postId || '').slice(0, 8)} · Ativo em ${fmtDt(b.startAt)} · Expira em ${fmtDt(b.endAt)} · Alcance: ${b.alcance} · Visualizações: ${b.visualizacoes}`, 'adm-muted')
      );
      row.append(info, btn('Encerrar impulso', () => act({ action: 'admin_boost_stop', boostId: b.id, reason: 'Encerrado pelo painel de Planos & Impulsos' }, 'Impulsionamento encerrado.'), 'is-danger-ghost'));
      boostList.append(row);
    });
  }
  root.append(card(`Impulsionamentos Ativos no Feed (${ativos.length})`, el('p', 'Algoritmo Reverso: distribuição aleatória e rotativa no feed. Regras Cocar: 1/semana, 4/mês, R$ 15,00/mês (não acumulativos).', 'adm-muted'), boostList));

  // 6. Histórico de Impulsionamentos (encerrados / expirados / cancelados)
  const hist = pa.impulsosHistorico || [];
  const histList = el('div', undefined, 'adm-list');
  if (!hist.length) {
    histList.append(el('p', 'Nenhum impulsionamento encerrado no histórico ainda.', 'adm-empty'));
  } else {
    hist.slice(0, 30).forEach(b => {
      const row = el('div', undefined, 'adm-item');
      const info = el('div');
      info.append(
        el('strong', `${b.authorName} · ${kindLabelOf(b)} · ${b.status}`),
        el('p', b.excerpt),
        el('small', `Post: ${String(b.postId || '').slice(0, 8)} · Início: ${fmtDt(b.startAt)} · Fim: ${fmtDt(b.endedAt || b.endAt)} · Alcance: ${b.alcance} · Visualizações: ${b.visualizacoes}${b.endReason ? ` · ${b.endReason}` : ''}`, 'adm-muted')
      );
      row.append(info);
      histList.append(row);
    });
  }
  root.append(card(`Histórico de Impulsionamentos (${hist.length})`, el('p', 'Registro de impulsionamentos encerrados, expirados ou cancelados (Cocar, Sementes, Planos e Campanhas).', 'adm-muted'), histList));

  // 5. Resumo das filas de aprovação
  const qNote = el('p', `Pedidos de plano aguardando pagamento: ${(filas.planos || []).length} · Campanhas aguardando aprovação: ${(filas.campanhas || []).length}. Use a aba Decisões ou Etnias Pagamentos para aprovar comprovantes.`, 'adm-muted');
  root.append(card('Filas de Aquisição & Comprovantes', qNote));

  return root;
};
})();
