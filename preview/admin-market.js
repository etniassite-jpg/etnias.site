(() => {
'use strict';
// Painel Administrativo do Módulo Mercado v1.1 + Área do Gestor de Marketing (Atualização 1.3).
// Apresenta apenas as áreas autorizadas ao funcionário (menu dinâmico por RBAC).
// Documentação inclui Carteira Nacional do Artesão (número SICAB com UF + até 13 dígitos), opcional.
let sub = 'visao';
let selectedStoreId = '';
let storeFilterStatus = '';
let storeQuery = '';
let logFilter = '';
let prodFilterCat = '';
let prodQuery = '';

const ALL_SUBTABS = [
  ['visao', 'Visão geral'],
  ['lojas', 'Lojas'],
  ['logistica', 'Lojas · Logística'],
  ['solicitacoes', 'Solicitações comerciais'],
  ['produtos', 'Produtos'],
  ['categorias', 'Categorias e classificações'],
  ['divulgadores', 'Divulgadores'],
  ['comissoes', 'Comissões'],
  ['campanhas', 'Impulsionamento e campanhas'],
  ['relatorios', 'Relatórios'],
  ['equipe', 'Equipe e permissões'],
  ['auditoria', 'Histórico e auditoria'],
  ['configuracoes', 'Configurações administrativas']
];

const COMM_KIND = {
  nao_solicitada: 'is-muted',
  aguardando_analise: 'is-warn',
  em_analise: 'is-warn',
  com_pendencias: 'is-warn',
  aprovada: 'is-ok',
  recusada: 'is-danger',
  suspensa: 'is-danger'
};

window.OpyAdminMarketView = function renderOpyAdminMarket(ctx) {
  const { data, el, btn, pill, table, fmtDate, personLink, ask, act, toast, render } = ctx;
  const mk = data.marketAdmin;
  const perms = data.perms || {};
  const can = p => data.level === 'superadmin' || !!perms[p];

  const root = el('div', undefined, 'opy-adm admk-root');
  if (!mk) {
    root.append(el('p', 'Você não possui permissão para acessar o Painel Administrativo do Mercado.', 'adm-empty'));
    return root;
  }

  const allowed = new Set(mk.allowedSections || ['visao']);
  if (!allowed.has(sub)) sub = 'visao';

  if (data.level === 'marketing_manager') {
    const banner = el('div', undefined, 'adm-card admk-role-banner');
    banner.append(
      el('strong', 'Área do Gestor de Marketing — Organização Etnias.site'),
      el('p', 'Ambiente dedicado à gestão comercial do Mercado (lojas, produtos, divulgadores, comissões, campanhas e relatórios). Configurações técnicas da plataforma e gestão da equipe permanecem restritas à administração responsável.', 'adm-muted')
    );
    root.append(banner);
  }

  const subnav = el('nav', undefined, 'opy-adm-subnav');
  subnav.setAttribute('aria-label', 'Menu do Mercado');
  for (const [id, label] of ALL_SUBTABS) {
    if (!allowed.has(id)) continue;
    const b = btn(label, () => { sub = id; if (id !== 'solicitacoes') selectedStoreId = ''; render(); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(sub === id));
    if (id === 'solicitacoes' && (mk.kpis.storesPending + mk.kpis.storesCorrection) > 0) {
      b.append(el('span', String(mk.kpis.storesPending + mk.kpis.storesCorrection), 'adm-count'));
    }
    if (id === 'comissoes' && mk.kpis.commissionsPending > 0) {
      b.append(el('span', String(mk.kpis.commissionsPending), 'adm-count'));
    }
    subnav.append(b);
  }
  root.append(subnav);

  const openStoreAnalysis = store => {
    selectedStoreId = store.pageId;
    sub = 'solicitacoes';
    render();
  };

  if (sub === 'visao') {
    const k = mk.kpis;
    const grid = el('div', undefined, 'adm-kpis');
    const addKpi = (title, val, note) => {
      const c = el('section', undefined, 'adm-kpi');
      c.append(el('h3', title), el('p', String(val), 'adm-kpi-value'));
      if (note) c.append(el('p', note, 'adm-muted'));
      grid.append(c);
    };
    addKpi('Lojas cadastradas', k.storesTotal, `${k.storesApproved} aprovadas · ${k.storesPending} em análise`);
    addKpi('Pendências / Recusas', k.storesCorrection + k.storesRejected, `${k.storesCorrection} com pendências · ${k.storesSuspended} suspensas`);
    addKpi('Produtos', k.productsTotal, `${k.productsPublished} publicados · ${k.productsSuspended} suspensos`);
    addKpi('Divulgadores ativos', k.affiliatesActive, `${k.campaignsActive} campanhas ativas`);
    addKpi('Vendas registradas', k.ordersCount, `${k.commissionsPending} comissões pendentes`);
    addKpi('Comissões', k.commissionsApproved + k.commissionsPaid, `${k.commissionsApproved} aprovadas · ${k.commissionsPaid} pagas`);
    root.append(grid);

    const sepCard = el('section', undefined, 'adm-card');
    sepCard.append(
      el('h3', 'Organização Administrativa do Mercado'),
      el('p', 'Controles independentes: a Página de Loja pode continuar visível como presença institucional mesmo antes da aprovação comercial ou durante suspensão comercial. Todas as operações de produto e campanha são validadas no servidor.', 'adm-muted')
    );
    root.append(sepCard);
    return root;
  }

  if (sub === 'lojas') {
    const filters = el('div', undefined, 'opy-adm-filters');
    const qInp = el('input'); qInp.type = 'search'; qInp.placeholder = 'Pesquisar por nome da loja ou responsável…'; qInp.value = storeQuery;
    qInp.oninput = () => { storeQuery = qInp.value; render(); };
    const stSel = el('select');
    stSel.append(new Option('Todas as situações comerciais', ''));
    for (const [k, v] of Object.entries(mk.commercialStatuses || {})) stSel.append(new Option(v, k));
    stSel.value = storeFilterStatus;
    stSel.onchange = () => { storeFilterStatus = stSel.value; render(); };
    filters.append(qInp, stSel);
    root.append(filters);

    const list = (mk.stores || []).filter(s => {
      if (storeFilterStatus && s.commercialStatus !== storeFilterStatus) return false;
      if (storeQuery.trim()) {
        const hay = `${s.pageName} ${s.ownerName} ${s.responsible?.fullName || ''} ${s.responsible?.sicabNumber || ''}`.toLowerCase();
        if (!hay.includes(storeQuery.trim().toLowerCase())) return false;
      }
      return true;
    });

    if (!list.length) {
      root.append(el('p', 'Nenhuma loja encontrada neste filtro.', 'adm-empty'));
      return root;
    }

    const rows = list.map(s => {
      const nameBox = el('div');
      const link = el('a', s.pageName, 'adm-link'); link.href = '/paginas/?p=' + encodeURIComponent(s.pageId); link.target = '_blank';
      nameBox.append(link, el('small', s.responsible?.category || 'Loja', 'adm-muted'));
      const ownerCell = el('div');
      ownerCell.append(personLink(s.ownerName, s.ownerKey), el('small', s.responsible?.sicabNumber ? `SICAB ${s.responsible.sicabNumber}` : (s.responsible?.cpf || 'CPF não informado'), 'adm-muted'));
      const acts = el('div', undefined, 'adm-actions');
      acts.append(btn('Analisar loja', () => openStoreAnalysis(s), 'is-primary'));
      if (can('market_stores_approve')) {
        if (s.commercialStatus === 'aprovada') {
          acts.append(btn('Suspender comercial', async () => {
            const r = await ask({ title: 'Suspender autorização comercial de ' + s.pageName, help: 'Bloqueia cadastro/edição de produtos e campanhas sem despublicar automaticamente a Página institucional.', confirm: 'Suspender', danger: true });
            if (r) act({ action: 'market_admin_store_decide', pageId: s.pageId, decision: 'suspender', reason: r.reason }, 'Autorização comercial suspensa.');
          }, 'is-danger-ghost'));
        } else if (s.commercialStatus === 'suspensa') {
          acts.append(btn('Reativar comercial', async () => {
            const r = await ask({ title: 'Reativar autorização comercial de ' + s.pageName, confirm: 'Reativar' });
            if (r) act({ action: 'market_admin_store_decide', pageId: s.pageId, decision: 'reativar', reason: r.reason }, 'Autorização comercial reativada.');
          }));
        }
        acts.append(btn('Excluir loja', async () => {
          const r = await ask({
            title: 'Excluir loja ' + s.pageName,
            help: 'Remove todos os produtos desta loja, desconecta o Melhor Envio e encerra o espaço comercial (mantendo a Página institucional e o histórico de pedidos já concluídos). Bloqueado se houver pedidos em andamento.',
            confirm: 'Excluir loja',
            danger: true
          });
          if (r) act({ action: 'market_admin_store_delete', pageId: s.pageId, reason: r.reason }, 'Loja excluída com sucesso.');
        }, 'is-danger-ghost'));
      }
      const meLog = s.logistics || null;
      const meBadge = !meLog
        ? pill('Sem integração', 'is-muted')
        : meLog.melhorEnvioConnected
          ? pill('Conectado', 'is-ok')
          : meLog.melhorEnvioStatus === 'disconnected'
            ? pill('Sem integração', 'is-warn')
            : pill(meLog.melhorEnvioStatus === 'token_expired' ? 'Token expirado' : 'Erro', 'is-danger');
      return [
        nameBox,
        ownerCell,
        pill(s.pagePublic ? 'Página publicada' : `Página: ${s.pageStatus}`, s.pagePublic ? 'is-ok' : 'is-muted'),
        pill(s.commercialLabel, COMM_KIND[s.commercialStatus] || 'is-muted'),
        meBadge,
        String(s.productsCount || 0),
        acts
      ];
    });
    root.append(table(['Loja', 'Responsável / SICAB', 'Status da Página', 'Status Comercial', 'Melhor Envio', 'Produtos', 'Ações'], rows));
    return root;
  }

  // Administração → Mercado → Lojas → Logística (§8)
  if (sub === 'logistica') {
    const sl = mk.storeLogistics;
    if (!sl) {
      root.append(el('p', 'Resumo logístico das lojas indisponível no momento.', 'adm-empty'));
      return root;
    }
    const lk = sl.kpis || {};
    const kGrid = el('div', undefined, 'adm-kpis');
    const addK = (t, v, n) => {
      const c = el('section', undefined, 'adm-kpi');
      c.append(el('h3', t), el('p', String(v), 'adm-kpi-value'));
      if (n) c.append(el('p', n, 'adm-muted'));
      kGrid.append(c);
    };
    addK('Lojas aprovadas', lk.storesApproved || 0, `${lk.storesEnabledForSale || 0} habilitadas para venda`);
    addK('Conectadas ao Melhor Envio', lk.storesConnected || 0, `Ambiente: ${sl.environment === 'production' ? 'Produção' : 'Sandbox'}`);
    addK('Lojas sem integração', lk.storesWithoutIntegration || 0, `${lk.storesWithError || 0} com erro ou token expirado`);
    addK('Pedidos aguardando envio', lk.pendingShipment || 0, 'Em preparo, etiqueta ou postagem');
    addK('Pedidos em trânsito', lk.inTransit || 0, 'Postados ou em rota');
    addK('Entregas concluídas', lk.delivered || 0, `${lk.problems || 0} problema(s) logístico(s)`);
    root.append(kGrid);

    const filters = el('div', undefined, 'opy-adm-filters');
    const qInp = el('input'); qInp.type = 'search'; qInp.placeholder = 'Filtrar por loja, responsável ou e-mail Melhor Envio…'; qInp.value = storeQuery;
    qInp.oninput = () => { storeQuery = qInp.value; render(); };
    const fSel = el('select');
    for (const [v, l] of [
      ['', 'Todas as lojas'],
      ['connected', 'Conectadas ao Melhor Envio'],
      ['disconnected', 'Sem integração'],
      ['error', 'Com erro / token expirado'],
      ['pending', 'Com pedidos aguardando envio'],
      ['problems', 'Com problemas logísticos']
    ]) fSel.append(new Option(l, v));
    fSel.value = logFilter;
    fSel.onchange = () => { logFilter = fSel.value; render(); };
    filters.append(qInp, fSel);
    root.append(filters);

    const list = (sl.stores || []).filter(s => {
      if (logFilter === 'connected' && !s.melhorEnvioConnected) return false;
      if (logFilter === 'disconnected' && s.melhorEnvioStatus !== 'disconnected') return false;
      if (logFilter === 'error' && !['error', 'token_expired'].includes(s.melhorEnvioStatus)) return false;
      if (logFilter === 'pending' && !(s.pendingCount > 0)) return false;
      if (logFilter === 'problems' && !(s.problemCount > 0)) return false;
      if (storeQuery.trim()) {
        const hay = `${s.storeName} ${s.sellerName} ${s.sellerUsername} ${s.melhorEnvioAccount}`.toLowerCase();
        if (!hay.includes(storeQuery.trim().toLowerCase())) return false;
      }
      return true;
    });

    if (!list.length) {
      root.append(el('p', 'Nenhuma loja encontrada neste filtro logístico.', 'adm-empty'));
      return root;
    }

    const rows = list.map(s => {
      const nameBox = el('div');
      const link = el('a', s.storeName, 'adm-link'); link.href = '/paginas/?p=' + encodeURIComponent(s.pageId) + '#loja'; link.target = '_blank';
      nameBox.append(link, el('small', `${s.sellerName}${s.sellerUsername ? ` (@${s.sellerUsername})` : ''}`, 'adm-muted'));
      const meCell = el('div');
      meCell.append(
        pill(
          s.melhorEnvioConnected ? 'Conectado' : s.melhorEnvioStatus === 'disconnected' ? 'Sem integração' : (s.melhorEnvioStatus === 'token_expired' ? 'Token expirado' : 'Erro'),
          s.melhorEnvioConnected ? 'is-ok' : (s.melhorEnvioStatus === 'disconnected' ? 'is-warn' : 'is-danger')
        )
      );
      if (s.melhorEnvioAccount) meCell.append(el('div', s.melhorEnvioAccount, 'adm-muted'));
      if (s.melhorEnvioLastError) meCell.append(el('div', s.melhorEnvioLastError, 'adm-danger-text'));
      const acts = el('div', undefined, 'adm-actions');
      if (can('shipping_settings') && s.melhorEnvioStatus !== 'disconnected') {
        acts.append(btn('Desconectar', () => {
          if (window.confirm(`Desconectar a conta Melhor Envio da loja ${s.storeName}?`)) {
            act({ action: 'shipping_admin_seller_disconnect', sellerId: s.sellerId, pageId: s.pageId }, 'Conexão Melhor Envio da loja revogada.');
          }
        }, 'is-danger-ghost'));
      }
      return [
        nameBox,
        pill(s.enabledForSale ? 'Habilitada' : (s.pageApproved ? `Comercial: ${s.commercialStatus}` : `Página: ${s.pageStatus}`), s.enabledForSale ? 'is-ok' : 'is-warn'),
        meCell,
        `${s.addressesCount} origem(ns) · +${s.extraHandlingDays || 0}d preparo`,
        `Aguardando: ${s.pendingCount} · Trânsito: ${s.inTransitCount} · Entregues: ${s.deliveredCount}${s.problemCount ? ` · Problemas: ${s.problemCount}` : ''}`,
        acts
      ];
    });
    root.append(table(['Loja / Proprietário', 'Habilitação', 'Melhor Envio', 'Configuração', 'Envios', 'Ações'], rows));
    return root;
  }

  if (sub === 'solicitacoes') {
    const selected = (mk.stores || []).find(s => s.pageId === selectedStoreId);
    if (selected) {
      const backBar = el('div', undefined, 'adm-actions');
      backBar.append(btn('← Voltar às solicitações', () => { selectedStoreId = ''; render(); }));
      const pubLink = el('a', 'Visualizar Página pública ↗', 'adm-btn'); pubLink.href = '/paginas/?p=' + encodeURIComponent(selected.pageId); pubLink.target = '_blank';
      backBar.append(pubLink);
      root.append(backBar);

      const grid = el('div', undefined, 'admk-review-grid');
      const infoCard = el('section', undefined, 'adm-card');
      infoCard.append(el('h3', '1. Identificação da loja e dados do responsável'));
      const dl = el('dl', undefined, 'opy-dl');
      const addDl = (k, v) => { const d = el('div'); d.append(el('dt', k), el('dd', v || '—')); dl.append(d); };
      addDl('Nome da Loja', selected.pageName);
      addDl('ID da Loja', selected.pageId);
      addDl('Status da Página', selected.pagePublic ? 'Publicada (independente)' : selected.pageStatus);
      addDl('Status Comercial', selected.commercialLabel);
      addDl('Solicitada em', fmtDate(selected.submittedAt));
      addDl('Responsável', selected.responsible?.fullName || selected.ownerName);
      addDl('Perfil no Etnias', '@' + (selected.ownerUsername || '—'));
      addDl('Tipo de responsável', (mk.responsibleTypes || []).find(t => t.id === selected.responsible?.type)?.label || selected.responsible?.type);
      addDl('E-mail', selected.responsible?.email);
      addDl('Telefone / WhatsApp', selected.responsible?.phone);
      addDl('Cidade / UF', [selected.responsible?.city, selected.responsible?.uf].filter(Boolean).join(' / '));
      addDl('CPF', selected.responsible?.cpf || 'Não informado');
      addDl('CNPJ', selected.responsible?.cnpj || 'Não aplicável');
      addDl('Carteira Nacional do Artesão (SICAB)', selected.responsible?.sicabNumber || 'Não informada (opcional)');
      addDl('Categoria comercial', selected.responsible?.category);
      addDl('Atividade declarada', selected.responsible?.activityDescription);
      infoCard.append(dl);
      grid.append(infoCard);

      const docCard = el('section', undefined, 'adm-card');
      docCard.append(
        el('h3', '2. Documentação enviada'),
        el('p', 'Acesso restrito com registro automático de visualização. A Carteira Nacional do Artesão (SICAB) é opcional e sua ausência não impede a participação comercial.', 'adm-muted')
      );
      if (!(selected.documents || []).length) {
        docCard.append(el('p', 'Nenhum arquivo documental anexado até o momento.', 'adm-empty'));
      } else {
        const docRows = selected.documents.map(doc => {
          const actions = el('div', undefined, 'adm-actions');
          if (doc.url) {
            const viewA = el('a', 'Visualizar', 'adm-btn'); viewA.href = doc.url; viewA.target = '_blank'; viewA.rel = 'noopener noreferrer';
            actions.append(viewA);
          }
          if (can('market_stores_analyze')) {
            actions.append(
              btn('Conferido', () => act({ action: 'market_admin_store_review', pageId: selected.pageId, docId: doc.id, docStatus: 'conferido', docNotes: 'Documento conferido.' }, 'Documento marcado como conferido.'), 'is-primary'),
              btn('Pendência', async () => {
                const r = await ask({ title: 'Observação no documento ' + doc.label, confirm: 'Registrar pendência' });
                if (r) act({ action: 'market_admin_store_review', pageId: selected.pageId, docId: doc.id, docStatus: 'pendente', docNotes: r.reason }, 'Pendência registrada no documento.');
              })
            );
          }
          return [doc.label, doc.name, fmtDate(doc.uploadedAt), pill(doc.status, doc.status === 'conferido' ? 'is-ok' : doc.status === 'pendente' || doc.status === 'rejeitado' ? 'is-danger' : 'is-warn'), doc.notes || '—', actions];
        });
        docCard.append(table(['Tipo', 'Arquivo', 'Envio', 'Situação', 'Observação', 'Conferência'], docRows));
      }
      grid.append(docCard);

      const decCard = el('section', undefined, 'adm-card');
      decCard.append(el('h3', '3. Conferência da Página e decisão comercial'));
      if (can('market_stores_analyze')) {
        const noteTa = el('textarea'); noteTa.rows = 2; noteTa.placeholder = 'Parecer da conferência institucional (identidade visual, BIO, coerência comercial)…'; noteTa.value = selected.pageReview?.notes || '';
        const revBtn = btn('Salvar conferência / Manter em análise', () => act({ action: 'market_admin_store_review', pageId: selected.pageId, pageReview: { checked: true, notes: noteTa.value } }, 'Conferência salva.'));
        decCard.append(noteTa, el('div', undefined, 'adm-actions'));
        decCard.lastChild.append(revBtn);
      }
      if (can('market_stores_approve')) {
        const dActs = el('div', undefined, 'adm-actions admk-dec-bar');
        dActs.append(
          btn('Aprovar comercialmente', async () => {
            const r = await ask({ title: 'Aprovar loja ' + selected.pageName, help: 'Libera cadastro/edição de produtos e campanhas sem alterar o status institucional da Página.', confirm: 'Aprovar loja' });
            if (r) act({ action: 'market_admin_store_decide', pageId: selected.pageId, decision: 'aprovar', reason: r.reason }, 'Loja aprovada comercialmente.');
          }, 'is-primary'),
          btn('Solicitar correção', async () => {
            const r = await ask({ title: 'Solicitar correção para ' + selected.pageName, help: 'O responsável receberá notificação no Maracá com as orientações de correção.', confirm: 'Enviar pendências' });
            if (r) act({ action: 'market_admin_store_decide', pageId: selected.pageId, decision: 'solicitar_correcao', message: r.reason, pendingDocs: (selected.documents || []).filter(d => d.status === 'pendente').map(d => d.label) }, 'Correção solicitada ao responsável.');
          }),
          btn('Recusar solicitação', async () => {
            const r = await ask({ title: 'Recusar solicitação comercial de ' + selected.pageName, help: 'Exige justificativa obrigatória. Mantém vendas bloqueadas.', confirm: 'Recusar', danger: true });
            if (r) act({ action: 'market_admin_store_decide', pageId: selected.pageId, decision: 'recusar', reason: r.reason }, 'Solicitação comercial recusada.');
          }, 'is-danger'),
          btn('Manter em análise', () => act({ action: 'market_admin_store_decide', pageId: selected.pageId, decision: 'manter_analise' }, 'Solicitação mantida em análise.'))
        );
        decCard.append(dActs);
      }
      grid.append(decCard);

      const histCard = el('section', undefined, 'adm-card');
      histCard.append(el('h3', '4. Histórico da solicitação'));
      if (!(selected.history || []).length) {
        histCard.append(el('p', 'Sem eventos registrados.', 'adm-empty'));
      } else {
        const ol = el('ol', undefined, 'adm-log');
        selected.history.forEach(h => {
          const li = el('li');
          li.append(el('strong', h.action), document.createTextNode(` · ${fmtDate(h.at)} · por ${h.byName}`), h.note ? el('p', h.note) : '');
          ol.append(li);
        });
        histCard.append(ol);
      }
      grid.append(histCard);
      root.append(grid);
      return root;
    }

    const queue = (mk.stores || []).filter(s => ['aguardando_analise', 'em_analise', 'com_pendencias'].includes(s.commercialStatus));
    const headCard = el('section', undefined, 'adm-card');
    headCard.append(el('h3', `Fila de solicitações comerciais (${queue.length})`), el('p', 'Selecione uma loja para conferir os dados do responsável, documentos enviados (incluindo Carteira Nacional do Artesão / SICAB, quando informada) e decidir a liberação comercial.', 'adm-muted'));
    root.append(headCard);
    if (!queue.length) {
      root.append(el('p', 'Nenhuma solicitação comercial pendente no momento. Você também pode inspecionar todas as lojas na aba Lojas.', 'adm-empty'));
    } else {
      root.append(table(['Loja', 'Responsável', 'SICAB', 'Docs', 'Situação', 'Ação'], queue.map(s => [
        s.pageName,
        s.responsible?.fullName || s.ownerName,
        s.responsible?.sicabNumber || 'Opcional',
        String((s.documents || []).length),
        pill(s.commercialLabel, COMM_KIND[s.commercialStatus]),
        btn('Abrir análise', () => openStoreAnalysis(s), 'is-primary')
      ])));
    }
    return root;
  }

  if (sub === 'produtos') {
    const f = el('div', undefined, 'opy-adm-filters');
    const qi = el('input'); qi.type = 'search'; qi.placeholder = 'Buscar produto…'; qi.value = prodQuery; qi.oninput = () => { prodQuery = qi.value; render(); };
    const sc = el('select'); sc.append(new Option('Todas as categorias', ''));
    [...new Set((mk.products || []).map(p => p.category))].forEach(c => sc.append(new Option(c, c)));
    sc.value = prodFilterCat; sc.onchange = () => { prodFilterCat = sc.value; render(); };
    f.append(qi, sc);
    root.append(f);

    const list = (mk.products || []).filter(p => (!prodFilterCat || p.category === prodFilterCat) && (!prodQuery.trim() || `${p.title} ${p.storeName}`.toLowerCase().includes(prodQuery.trim().toLowerCase())));
    if (!list.length) { root.append(el('p', 'Nenhum produto encontrado.', 'adm-empty')); return root; }
    root.append(table(['Produto', 'Loja', 'Categoria', 'Preço / Estoque', 'Comissão', 'Status', 'Moderação'], list.map(p => {
      const acts = el('div', undefined, 'adm-actions');
      if (can('market_products_moderate')) {
        if (p.suspended) acts.append(btn('Reativar', () => act({ action: 'market_admin_product_moderate', productId: p.id, decision: 'reativar' }, 'Produto reativado.'), 'is-primary'));
        else acts.append(btn('Suspender', async () => {
          const r = await ask({ title: 'Suspender produto ' + p.title, confirm: 'Suspender', danger: true });
          if (r) act({ action: 'market_admin_product_moderate', productId: p.id, decision: 'suspender', reason: r.reason }, 'Produto suspenso.');
        }, 'is-danger-ghost'));
      }
      return [p.title, p.storeName, p.category, `${p.price} · Estoque: ${p.stock}`, p.commissionPct ? `${p.commissionPct}% (${p.commissionStatus})` : '—', pill(p.suspended ? 'Suspenso' : 'Publicado', p.suspended ? 'is-danger' : 'is-ok'), acts];
    })));
    return root;
  }

  if (sub === 'categorias') {
    const form = el('form', undefined, 'adm-card adm-inline');
    const inp = el('input'); inp.placeholder = 'Nova categoria do Mercado…'; inp.maxLength = 60; inp.required = true;
    const addB = el('button', 'Adicionar categoria', 'adm-btn is-primary'); addB.type = 'submit';
    form.onsubmit = async e => { e.preventDefault(); await act({ action: 'market_admin_category_save', name: inp.value }, 'Categoria criada.'); inp.value = ''; };
    form.append(inp, addB);
    root.append(form);
    root.append(table(['Categoria', 'Situação', 'Ação'], (mk.categories || []).map(c => [
      c.name,
      pill(c.active !== false ? 'Ativa' : 'Inativa', c.active !== false ? 'is-ok' : 'is-muted'),
      btn(c.active !== false ? 'Desativar' : 'Ativar', () => act({ action: 'market_admin_category_toggle', categoryId: c.id }, 'Categoria atualizada.'))
    ])));
    return root;
  }

  if (sub === 'divulgadores') {
    const form = el('form', undefined, 'adm-card adm-inline');
    const uInp = el('input'); uInp.placeholder = '@usuario para habilitar como divulgador…'; uInp.required = true;
    const nInp = el('input'); nInp.placeholder = 'Observação comercial (opcional)';
    const sBtn = el('button', 'Habilitar divulgador', 'adm-btn is-primary'); sBtn.type = 'submit';
    form.onsubmit = async e => { e.preventDefault(); await act({ action: 'market_admin_affiliate_set', username: uInp.value, status: 'ativo', note: nInp.value }, 'Divulgador habilitado.'); uInp.value = ''; nInp.value = ''; };
    form.append(uInp, nInp, sBtn);
    root.append(form);
    if (!(mk.affiliates || []).length) root.append(el('p', 'Nenhum divulgador cadastrado ainda.', 'adm-empty'));
    else root.append(table(['Divulgador', 'Código', 'Status', 'Observação', 'Ações'], mk.affiliates.map(a => {
      const acts = el('div', undefined, 'adm-actions');
      if (a.status !== 'ativo') acts.append(btn('Ativar', () => act({ action: 'market_admin_affiliate_set', userId: a.userId, status: 'ativo' }, 'Divulgador ativado.'), 'is-primary'));
      if (a.status !== 'suspenso') acts.append(btn('Suspender', () => act({ action: 'market_admin_affiliate_set', userId: a.userId, status: 'suspenso' }, 'Divulgador suspenso.'), 'is-danger-ghost'));
      return [`${a.userName} (@${a.username})`, a.code, pill(a.status, a.status === 'ativo' ? 'is-ok' : a.status === 'suspenso' ? 'is-danger' : 'is-warn'), a.note || '—', acts];
    })));
    return root;
  }

  if (sub === 'comissoes') {
    const c1 = el('section', undefined, 'adm-card');
    c1.append(el('h3', 'Propostas de percentual de comissão por produto'));
    const props = mk.commissions?.productProposals || [];
    if (!props.length) c1.append(el('p', 'Nenhuma proposta de comissão cadastrada por lojas.', 'adm-empty'));
    else c1.append(table(['Produto', 'Loja', 'Percentual', 'Status', 'Decisão'], props.map(p => {
      const acts = el('div', undefined, 'adm-actions');
      acts.append(
        btn('Aprovar', () => act({ action: 'market_admin_commission_decide', kind: 'product', productId: p.productId, decision: 'aprovar', commissionPct: p.commissionPct }, 'Comissão aprovada.'), 'is-primary'),
        btn('Recusar', () => act({ action: 'market_admin_commission_decide', kind: 'product', productId: p.productId, decision: 'recusar' }, 'Comissão recusada.'), 'is-danger-ghost')
      );
      return [p.title, p.storeName, `${p.commissionPct}%`, pill(p.status, p.status === 'aprovada' ? 'is-ok' : p.status === 'recusada' ? 'is-danger' : 'is-warn'), acts];
    })));
    root.append(c1);

    const c2 = el('section', undefined, 'adm-card');
    c2.append(el('h3', 'Comissões de vendas atribuídas a divulgadores'));
    const pays = mk.commissions?.orderPayouts || [];
    if (!pays.length) c2.append(el('p', 'Nenhuma venda com comissão registrada ainda.', 'adm-empty'));
    else c2.append(table(['Pedido', 'Produto / Loja', 'Divulgador', 'Valor', 'Status', 'Ações'], pays.map(o => {
      const acts = el('div', undefined, 'adm-actions');
      if (o.status === 'pendente') acts.append(btn('Aprovar', () => act({ action: 'market_admin_commission_decide', kind: 'order', orderId: o.orderId, status: 'aprovada' }, 'Comissão aprovada.'), 'is-primary'));
      if (o.status !== 'paga') acts.append(btn('Marcar paga', () => act({ action: 'market_admin_commission_decide', kind: 'order', orderId: o.orderId, status: 'paga' }, 'Comissão marcada como paga.')));
      return [o.orderId.slice(0, 8), `${o.productTitle} · ${o.storeName}`, o.affiliateName, `${o.commissionFormatted} (${o.commissionPct}%)`, pill(o.status, o.status === 'paga' || o.status === 'aprovada' ? 'is-ok' : 'is-warn'), acts];
    })));
    root.append(c2);
    return root;
  }

  if (sub === 'campanhas') {
    const form = el('form', undefined, 'adm-card adm-inline');
    const tInp = el('input'); tInp.placeholder = 'Nova campanha comercial do Mercado…'; tInp.required = true;
    const dInp = el('input'); dInp.type = 'number'; dInp.min = '1'; dInp.max = '90'; dInp.value = '14';
    const bBtn = el('button', 'Criar campanha', 'adm-btn is-primary'); bBtn.type = 'submit';
    form.onsubmit = async e => { e.preventDefault(); await act({ action: 'market_admin_campaign_decide', createGlobal: true, title: tInp.value, days: Number(dInp.value) }, 'Campanha criada.'); tInp.value = ''; };
    form.append(tInp, dInp, bBtn);
    root.append(form);
    if (!(mk.campaigns || []).length) root.append(el('p', 'Nenhuma campanha comercial cadastrada.', 'adm-empty'));
    else root.append(table(['Campanha', 'Origem', 'Duração / Orçamento', 'Status', 'Ações'], mk.campaigns.map(c => {
      const acts = el('div', undefined, 'adm-actions');
      if (c.status !== 'ativa') acts.append(btn('Ativar', () => act({ action: 'market_admin_campaign_decide', campaignId: c.id, status: 'ativa' }, 'Campanha ativada.'), 'is-primary'));
      if (c.status === 'ativa') acts.append(btn('Pausar', () => act({ action: 'market_admin_campaign_decide', campaignId: c.id, status: 'pausada' }, 'Campanha pausada.')));
      acts.append(btn('Encerrar', () => act({ action: 'market_admin_campaign_decide', campaignId: c.id, status: 'encerrada' }, 'Campanha encerrada.'), 'is-danger-ghost'));
      return [c.title, c.storeName, `${c.days}d · ${c.budgetFormatted}`, pill(c.status, c.status === 'ativa' ? 'is-ok' : c.status === 'encerrada' || c.status === 'recusada' ? 'is-danger' : 'is-warn'), acts];
    })));
    return root;
  }

  if (sub === 'relatorios') {
    const rep = mk.reports || { totalSalesFormatted: 'R$ 0,00', ordersCount: 0, ordersRecent: [] };
    const card = el('section', undefined, 'adm-card');
    card.append(el('h3', 'Relatório comercial do Mercado'), el('p', `Total em vendas registradas: ${rep.totalSalesFormatted} · ${rep.ordersCount} pedido(s).`));
    const expBtn = btn('Exportar vendas (CSV)', () => {
      const lines = [['Pedido', 'Loja', 'Comprador', 'Total', 'Status', 'Data'].join(';'), ...(rep.ordersRecent || []).map(o => [o.id, o.storeName, o.buyerName, o.totalFormatted, o.statusLabel, fmtDate(o.createdAt)].map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'))];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      const a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'relatorio-mercado-etnias.csv'; a.click();
      toast('Relatório CSV gerado.');
    });
    card.append(expBtn);
    root.append(card);
    if (rep.ordersRecent?.length) {
      root.append(table(['Pedido', 'Loja', 'Comprador', 'Total', 'Status', 'Data'], rep.ordersRecent.map(o => [o.id.slice(0, 8), o.storeName, o.buyerName, o.totalFormatted, o.statusLabel, fmtDate(o.createdAt)])));
    }
    return root;
  }

  if (sub === 'equipe') {
    const team = data.opyPages?.team?.members || [];
    const card = el('section', undefined, 'adm-card');
    card.append(
      el('h3', 'Equipe administrativa e Gestores de Marketing'),
      el('p', 'Para cadastrar ou ajustar níveis (incluindo Gestor de Marketing) e permissões individuais do grupo H. Mercado, use o gerenciamento central em OPY Páginas > Equipe e Permissões.', 'adm-muted')
    );
    root.append(card);
    if (team.length) {
      root.append(table(['Integrante', 'Nível / Função', 'Status', 'Permissões ativas'], team.map(m => [m.name + (m.username ? ` (@${m.username})` : ''), `${m.levelLabel} · ${m.roleTitle}`, pill(m.status, m.status === 'ativo' ? 'is-ok' : 'is-danger'), String(m.enabledCount || 0)])));
    }
    return root;
  }

  if (sub === 'auditoria') {
    const list = mk.audit || [];
    if (!list.length) { root.append(el('p', 'Nenhuma atividade registrada na auditoria do Mercado.', 'adm-empty')); return root; }
    root.append(table(['Data', 'Responsável', 'Ação', 'Alvo', 'Detalhes'], list.map(a => [fmtDate(a.at), a.byName, a.action, a.target, a.detail || '—'])));
    return root;
  }

  if (sub === 'configuracoes' && mk.settings) {
    const s = mk.settings;
    const form = el('form', undefined, 'adm-card adm-form');
    form.append(el('h3', 'Configurações gerais do módulo Mercado'));
    const mkInp = (label, type, val) => { const l = el('label', label); const i = el('input'); i.type = type; i.value = String(val ?? ''); l.append(i); return [l, i]; };
    const [lMin, iMin] = mkInp('Comissão mínima para divulgadores (%)', 'number', s.minCommissionPct);
    const [lMax, iMax] = mkInp('Comissão máxima para divulgadores (%)', 'number', s.maxCommissionPct);
    const [lDays, iDays] = mkInp('Janela de atribuição de indicação (dias)', 'number', s.attributionDays);
    const lPers = el('label', undefined, 'opy-perm-item'); const cPers = el('input'); cPers.type = 'checkbox'; cPers.checked = !!s.allowPersonalListings; lPers.append(cPers, el('span', 'Permitir anúncios comunitários simples de membros fora de Lojas'));
    const lPxOn = el('label', undefined, 'opy-perm-item'); const cPxOn = el('input'); cPxOn.type = 'checkbox'; cPxOn.checked = !!s.metaPixelEnabled; lPxOn.append(cPxOn, el('span', 'Ativar Meta Pixel oficial do Mercado Etnias (restrito apenas às rotas do Mercado; respeita também o pixel de cada loja)'));
    const [lPxId, iPxId] = mkInp('Meta Pixel ID do Mercado (10 a 20 dígitos — opcional, também aceita OPY_MARKET_META_PIXEL_ID)', 'text', s.metaPixelId || '');
    iPxId.maxLength = 20; iPxId.placeholder = 'Ex.: 123456789012345';
    const lGuide = el('label', 'Diretrizes de análise comercial e documental'); const tGuide = el('textarea'); tGuide.rows = 3; tGuide.value = s.guidelines || ''; lGuide.append(tGuide);
    const save = el('button', 'Salvar configurações do Mercado', 'adm-btn is-primary'); save.type = 'submit';
    form.onsubmit = async e => {
      e.preventDefault();
      await act({ action: 'market_admin_settings_save', minCommissionPct: Number(iMin.value), maxCommissionPct: Number(iMax.value), attributionDays: Number(iDays.value), allowPersonalListings: cPers.checked, metaPixelEnabled: cPxOn.checked, metaPixelId: iPxId.value.trim(), guidelines: tGuide.value }, 'Configurações do Mercado salvas.');
    };
    form.append(lMin, lMax, lDays, lPers, lPxOn, lPxId, lGuide, save);
    root.append(form);
    return root;
  }

  return root;
};
})();
