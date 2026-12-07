(() => {
'use strict';
// Etnias Entregas 2.0 — Painel Administrativo Completo (Maloca dos Caciques → Etnias Entregas).
// Gerencia OAuth 2.0 Melhor Envio (Sandbox/Produção), envios, etiquetas, financeiro logístico, webhooks, fila e auditoria.
let subTab = 'visao';
let statusFilter = '';
let searchQ = '';
let walletBalance = null;

const SUB_TABS = [
  ['visao', '1. Visão geral'],
  ['lojas', '2. Lojas conectadas'],
  ['envios', '3. Envios e etiquetas'],
  ['financeiro', '4. Financeiro logístico'],
  ['webhooks', '5. Webhooks e fila'],
  ['integracao', '6. App Melhor Envio (OAuth)'],
  ['auditoria', '7. Auditoria']
];

function shipTone(st) {
  if (st === 'entregue' || st === 'connected' || st === 'processed' || st === 'done') return 'is-ok';
  if (st === 'cancelado' || st === 'problema_no_envio' || st === 'devolucao' || st === 'error' || st === 'failed' || st === 'token_expired') return 'is-danger';
  if (st === 'aguardando_preparacao' || st === 'aguardando_etiqueta' || st === 'etiqueta_gerada' || st === 'aguardando_postagem' || st === 'postado' || st === 'em_transito' || st === 'saiu_para_entrega' || st === 'tentativa_de_entrega') return 'is-warn';
  return 'is-muted';
}

window.OpyAdminShippingView = function ({ data, el, btn, pill, table, fmtDate, act, toast, render }) {
  const sh = data.shippingAdmin;
  if (!sh) return el('p', 'Sem permissão para acessar o módulo Etnias Entregas.', 'adm-denied');

  const wrap = el('section', undefined, 'adm-section pay-admin-wrap');

  const head = el('header', undefined, 'adm-sec-head');
  const titleBox = el('div');
  titleBox.append(
    el('h2', 'Etnias Entregas 2.0 · Melhor Envio Multilojista'),
    el('p', 'Marketplace multilojista: uma aplicação OAuth 2.0 da Etnias com contas, tokens e etiquetas individuais por vendedor.', 'adm-muted')
  );
  const headActions = el('div', undefined, 'adm-actions');
  const st = sh.settings || {};
  const k = sh.kpis || {};
  const connLabel = st.clientId && st.hasClientSecret
    ? `App OAuth ativo (${st.environment === 'production' ? 'Produção' : 'Sandbox'}) · ${k.connectedSellersCount || 0} loja(s)`
    : `App OAuth pendente (${st.environment === 'production' ? 'Produção' : 'Sandbox'})`;
  headActions.append(pill(connLabel, (st.clientId && st.hasClientSecret) ? 'is-ok' : 'is-warn'));
  if (sh.canManage) {
    headActions.append(btn('Sincronizar rastreamentos', () => act({ action: 'shipping_admin_track_sync' }, 'Rastreamentos sincronizados.'), 'is-primary'));
  }
  head.append(titleBox, headActions);
  wrap.append(head);

  const nav = el('nav', undefined, 'pay-subtabs');
  nav.setAttribute('aria-label', 'Seções do Etnias Entregas');
  for (const [id, label] of SUB_TABS) {
    if (id === 'auditoria' && !sh.canAudit) continue;
    const b = el('button', label, 'adm-btn' + (subTab === id ? ' is-primary' : ''));
    b.type = 'button';
    b.onclick = () => { subTab = id; render(); };
    nav.append(b);
  }
  wrap.append(nav);

  const body = el('div', undefined, 'pay-subbody');
  wrap.append(body);

  // 1. VISÃO GERAL
  if (subTab === 'visao') {
    const grid = el('div', undefined, 'adm-kpis');
    const cards = [
      ['Lojas conectadas (Melhor Envio)', String(k.connectedSellersCount || 0), 'Vendedores com OAuth individual ativo'],
      ['Total de envios', String(k.totalOrders || 0), 'Pedidos logísticos registrados'],
      ['Aguardando preparação / etiqueta', String(k.pendingLabels || 0), 'Pedidos pagos pendentes de etiqueta'],
      ['Etiquetas prontas p/ postagem', String(k.readyToPost || 0), 'Etiqueta gerada ou impressa'],
      ['Em trânsito', String(k.inTransit || 0), 'Postados, em rota ou saindo p/ entrega'],
      ['Entregues', String(k.delivered || 0), 'Entregas concluídas'],
      ['Ocorrências / Cancelados', `${k.problems || 0} / ${k.cancelled || 0}`, `Fila pendente: ${k.queuePending || 0}`],
      ['Frete cobrado (compradores)', k.totalChargedFormatted || 'R$ 0,00', 'Receita logística registrada'],
      ['Custo real das etiquetas', k.totalLabelCostFormatted || 'R$ 0,00', `Diferença: ${k.totalDifferenceFormatted || 'R$ 0,00'}`]
    ];
    for (const [label, val, note] of cards) {
      const c = el('section', undefined, 'adm-kpi');
      c.append(el('h3', label), el('p', val, 'adm-kpi-value'), el('p', note, 'adm-muted'));
      grid.append(c);
    }
    body.append(grid);

    const statusCard = el('div', undefined, 'adm-card');
    statusCard.append(el('h3', 'Saúde da integração Melhor Envio'));
    const infoList = el('ul', undefined, 'adm-list');
    infoList.append(
      el('li', `Ambiente ativo: ${st.environment === 'production' ? 'Produção (melhorenvio.com.br)' : 'Sandbox (sandbox.melhorenvio.com.br)'}`),
      el('li', `Client ID configurado: ${st.clientId ? st.clientId : 'Ainda não configurado'}`),
      el('li', `Access token: ${st.hasAccessToken ? `Ativo · vence em ${fmtDate(st.tokenExpiresAt)}` : 'Não autorizado'}`),
      el('li', `Refresh token: ${st.hasRefreshToken ? `Ativo · vence em ${fmtDate(st.refreshExpiresAt)}` : 'Ausente'}`),
      el('li', `Última sincronização: ${fmtDate(st.lastSyncAt)}`)
    );
    if (st.lastError) infoList.append(el('li', `Último erro: ${st.lastError}`, 'adm-danger-text'));
    statusCard.append(infoList);

    const quickRow = el('div', undefined, 'adm-actions');
    if (st.hasAccessToken) {
      quickRow.append(btn('Consultar saldo na carteira Melhor Envio', async () => {
        try {
          const r = await fetch('/api/community?view=admin', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'shipping_admin_balance_check' })
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || 'Falha ao consultar saldo.');
          walletBalance = j.balance;
          toast(`Saldo Melhor Envio: R$ ${Number(walletBalance?.balance ?? 0).toFixed(2).replace('.', ',')}`);
          render();
        } catch (err) { toast(err.message, true); }
      }));
    }
    if (walletBalance) {
      quickRow.append(pill(`Carteira Melhor Envio: R$ ${Number(walletBalance.balance ?? 0).toFixed(2).replace('.', ',')}`, 'is-ok'));
    }
    quickRow.append(btn('Ver lojas conectadas', () => { subTab = 'lojas'; render(); }));
    quickRow.append(btn('Configurar App OAuth 2.0', () => { subTab = 'integracao'; render(); }));
    statusCard.append(quickRow);
    body.append(statusCard);
  }

  // 2. LOJAS CONECTADAS (MULTILOJISTA — TODAS AS LOJAS: CONECTADAS, SEM INTEGRAÇÃO E COM ERRO)
  if (subTab === 'lojas') {
    const sl = sh.storeLogistics || null;
    const infoCard = el('div', undefined, 'adm-card');
    infoCard.append(
      el('h3', 'Integrações individuais por loja (Multilojista)'),
      el('p', 'Cada proprietário de loja conecta sua própria conta Melhor Envio em Minha Loja → Entregas → Melhor Envio. Os tokens ficam criptografados (AES-256-GCM) por loja e nunca são compartilhados entre lojas nem substituídos pela conta central.', 'adm-muted')
    );
    if (sl?.kpis) {
      const kp = sl.kpis;
      const sumRow = el('div', undefined, 'adm-actions');
      sumRow.append(
        pill(`Aprovadas: ${kp.storesApproved}`, 'is-ok'),
        pill(`Habilitadas: ${kp.storesEnabledForSale}`, 'is-ok'),
        pill(`Conectadas: ${kp.storesConnected}`, 'is-ok'),
        pill(`Sem integração: ${kp.storesWithoutIntegration}`, 'is-warn'),
        pill(`Com erro: ${kp.storesWithError}`, kp.storesWithError ? 'is-danger' : 'is-muted')
      );
      infoCard.append(sumRow);
    }
    if (sh.canSettings && st.hasAccessToken) {
      const migRow = el('div', undefined, 'adm-actions');
      migRow.append(btn('Migrar token legado da conta central para minha loja', () => {
        if (window.confirm('Copiar o token administrativo legado da Etnias para a sua própria conta de vendedor? Isso mantém o histórico intacto e não afeta nenhum outro vendedor.')) {
          act({ action: 'shipping_admin_migrate_central_to_seller' }, 'Token legado vinculado à sua conta de vendedor.');
        }
      }));
      infoCard.append(migRow);
    }
    body.append(infoCard);

    const storesList = sl?.stores || [];
    if (storesList.length) {
      body.append(table(
        ['Loja / Proprietário', 'Habilitação', 'Conta Melhor Envio', 'Status', 'Envios (Aguard. / Trâns. / Entreg.)', 'Ações'],
        storesList.map(s => {
          const actions = el('div', undefined, 'adm-actions');
          if (sh.canSettings && s.melhorEnvioStatus !== 'disconnected') {
            actions.append(btn('Desconectar loja', () => {
              if (window.confirm(`Revogar a conexão Melhor Envio de ${s.storeName}?`)) {
                act({ action: 'shipping_admin_seller_disconnect', sellerId: s.sellerId, pageId: s.pageId }, 'Integração da loja desconectada.');
              }
            }, 'is-danger-ghost'));
          }
          const stEl = el('div');
          stEl.append(pill(s.melhorEnvioConnected ? 'connected' : s.melhorEnvioStatus, shipTone(s.melhorEnvioStatus)));
          if (s.melhorEnvioLastError) stEl.append(el('div', s.melhorEnvioLastError, 'adm-danger-text'));
          return [
            `${s.storeName} · ${s.sellerName}${s.sellerUsername ? ` (@${s.sellerUsername})` : ''}`,
            s.enabledForSale ? 'Habilitada para venda' : `Página: ${s.pageStatus} / Comercial: ${s.commercialStatus}`,
            s.melhorEnvioAccount || '—',
            stEl,
            `${s.pendingCount} / ${s.inTransitCount} / ${s.deliveredCount}${s.problemCount ? ` (${s.problemCount} probl.)` : ''}`,
            actions
          ];
        })
      ));
    } else {
      body.append(el('p', 'Nenhuma página habilitada como loja ainda.', 'adm-muted'));
    }
  }

  // 3. ENVIOS E ETIQUETAS
  if (subTab === 'envios') {
    const bar = el('div', undefined, 'adm-toolbar');
    const qInput = el('input');
    qInput.type = 'search';
    qInput.placeholder = 'Buscar pedido, rastreio, loja ou transportadora…';
    qInput.value = searchQ;
    qInput.oninput = () => { searchQ = qInput.value; render(); };

    const stSel = el('select');
    const opts = [
      ['', 'Todos os status'],
      ['aguardando_pagamento', 'Aguardando pagamento'],
      ['aguardando_preparacao', 'Aguardando preparação'],
      ['aguardando_etiqueta', 'Aguardando etiqueta'],
      ['etiqueta_gerada', 'Etiqueta gerada'],
      ['aguardando_postagem', 'Aguardando postagem'],
      ['postado', 'Postado'],
      ['em_transito', 'Em trânsito'],
      ['saiu_para_entrega', 'Saiu para entrega'],
      ['entregue', 'Entregue'],
      ['problema_no_envio', 'Problema no envio'],
      ['cancelado', 'Cancelado']
    ];
    for (const [v, l] of opts) { const o = el('option', l); o.value = v; stSel.append(o); }
    stSel.value = statusFilter;
    stSel.onchange = () => { statusFilter = stSel.value; render(); };

    bar.append(qInput, stSel);
    body.append(bar);

    const ql = searchQ.trim().toLowerCase();
    const list = (sh.shipments || []).filter(s => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (!ql) return true;
      return [s.orderId, s.trackingCode, s.storeName, s.sellerName, s.buyerName, s.companyName, s.serviceName].join(' ').toLowerCase().includes(ql);
    });

    if (!list.length) {
      body.append(el('p', 'Nenhum envio encontrado para este filtro.', 'adm-muted'));
    } else {
      body.append(table(
        ['Pedido / Loja', 'Rota', 'Transportadora', 'Frete / Etiqueta', 'Status / Rastreio', 'Ações'],
        list.map(s => {
          const actions = el('div', undefined, 'adm-actions');
          if (sh.canManage) {
            if (['aguardando_preparacao', 'aguardando_etiqueta'].includes(s.status)) {
              actions.append(btn('Comprar e gerar etiqueta', () => act({ action: 'shipping_admin_label_buy', shippingOrderId: s.id }, 'Etiqueta gerada com sucesso.'), 'is-primary'));
            }
            if (s.label?.labelUrl && ['etiqueta_gerada', 'aguardando_postagem'].includes(s.status)) {
              actions.append(btn('Imprimir', async () => {
                await act({ action: 'shipping_admin_label_print', shippingOrderId: s.id }, 'Impressão registrada.');
                window.open(s.label.labelUrl, '_blank', 'noopener');
              }));
            }
            if (s.providerShipmentId && !['cancelado', 'entregue'].includes(s.status)) {
              actions.append(btn('Rastrear', () => act({ action: 'shipping_admin_track_sync', shippingOrderId: s.id }, 'Rastreamento atualizado.')));
            }
            if (!['postado', 'em_transito', 'saiu_para_entrega', 'entregue', 'cancelado'].includes(s.status)) {
              actions.append(btn('Cancelar', () => {
                const reason = window.prompt('Informe o motivo do cancelamento do envio:', 'Cancelamento administrativo');
                if (reason) act({ action: 'shipping_admin_order_cancel', shippingOrderId: s.id, reason }, 'Envio cancelado (histórico preservado).');
              }, 'is-danger-ghost'));
            }
          }
          if (window.OpyShipping?.openTrackingModal) {
            actions.append(btn('Detalhes', () => window.OpyShipping.openTrackingModal(s)));
          }
          const stBox = el('div');
          stBox.append(pill(s.statusLabel, shipTone(s.status)));
          if (s.trackingCode) stBox.append(el('div', s.trackingCode, 'adm-muted'));
          if (s.lastError) stBox.append(el('div', s.lastError, 'adm-danger-text'));
          return [
            `#${s.orderId.slice(0, 8)} · ${s.storeName} (${fmtDate(s.createdAt)})`,
            `${s.origin ? `${s.origin.city}/${s.origin.state}` : '—'} → ${s.destination?.city || ''}/${s.destination?.uf || ''} (${s.destination?.cep || ''})`,
            `${s.companyName} · ${s.serviceName}`,
            `Cobrado: ${s.freightFormatted} / Etiqueta: ${s.labelCostFormatted}`,
            stBox,
            actions
          ];
        })
      ));
    }
  }

  // 3. FINANCEIRO LOGÍSTICO
  if (subTab === 'financeiro') {
    const top = el('div', undefined, 'adm-actions');
    const csvLink = el('a', 'Exportar CSV financeiro logístico', 'adm-btn is-primary');
    csvLink.href = '/internal/shipping/export.csv';
    csvLink.download = 'etnias-entregas-financeiro.csv';
    top.append(csvLink);
    body.append(top);

    const txs = sh.transactions || [];
    if (!txs.length) {
      body.append(el('p', 'Nenhuma transação logística registrada ainda.', 'adm-muted'));
    } else {
      body.append(table(
        ['Envio', 'Pagamento vinculado', 'Frete cobrado', 'Custo etiqueta', 'Diferença', 'Status', 'Data'],
        txs.map(t => [
          t.shippingOrderId.slice(0, 8),
          t.paymentId ? t.paymentId.slice(0, 8) : '—',
          t.freightChargedFormatted,
          t.labelCostFormatted,
          t.differenceFormatted,
          pill(t.status, shipTone(t.status)),
          fmtDate(t.createdAt)
        ])
      ));
    }
  }

  // 4. WEBHOOKS E FILA
  if (subTab === 'webhooks') {
    const whCard = el('div', undefined, 'adm-card');
    const webhookUrl = `${location.origin}/api/webhooks/melhor-envio`;
    whCard.append(
      el('h3', 'Endpoint oficial de Webhook Melhor Envio'),
      el('p', 'Cadastre a URL abaixo no painel de desenvolvedor do Melhor Envio para receber atualizações automáticas de rastreamento:', 'adm-muted'),
      el('code', webhookUrl, 'adm-code')
    );
    body.append(whCard);

    body.append(el('h3', 'Fila de reprocessamento resiliente'));
    const q = sh.queue || [];
    if (!q.length) {
      body.append(el('p', 'Nenhuma tarefa pendente ou com erro na fila.', 'adm-muted'));
    } else {
      body.append(table(
        ['Tarefa', 'Envio', 'Tentativas', 'Status', 'Último erro', 'Ação'],
        q.map(job => [
          job.job_type,
          String(job.shipping_order_id || '').slice(0, 8),
          `${job.attempts}/${job.max_attempts}`,
          pill(job.status, shipTone(job.status)),
          job.last_error || '—',
          (sh.canManage && job.status !== 'done')
            ? btn('Reprocessar', () => act({ action: 'shipping_admin_queue_retry', jobId: job.id }, 'Tarefa reprocessada.'), 'is-primary')
            : '—'
        ])
      ));
    }

    body.append(el('h3', 'Webhooks recebidos (com deduplicação por event_id)'));
    const whs = sh.webhooks || [];
    if (!whs.length) {
      body.append(el('p', 'Nenhum evento webhook recebido ainda.', 'adm-muted'));
    } else {
      body.append(table(
        ['Evento', 'ID deduplicação', 'Status', 'Recebido', 'Observação'],
        whs.map(w => [
          w.event_type || '—',
          String(w.event_id || '').slice(0, 18),
          pill(w.processing_status, shipTone(w.processing_status)),
          fmtDate(w.received_at),
          w.error_message || 'OK'
        ])
      ));
    }
  }

  // 6. APLICAÇÃO MELHOR ENVIO (OAUTH 2.0 DO MARKETPLACE)
  if (subTab === 'integracao') {
    const card = el('div', undefined, 'adm-card');
    card.append(
      el('h3', 'Configuração OAuth 2.0 · Aplicativo Etnias no Melhor Envio (Multilojista)'),
      el('p', 'Uma única aplicação Etnias cadastrada no Melhor Envio permite que cada vendedor autorize sua própria conta individual em Minha Loja → Configurações → Entregas → Melhor Envio. Credenciais e tokens são criptografados com AES-256-GCM exclusivamente no servidor. A conta central legada nunca é usada como fallback para outros vendedores.', 'adm-muted')
    );

    const f = el('form', undefined, 'org-form');
    const mkField = (label, inputEl) => { const l = el('label', label, 'org-field'); l.append(inputEl); return l; };

    const envSel = el('select');
    for (const [v, l] of [['sandbox', 'Sandbox (https://sandbox.melhorenvio.com.br) — Recomendado para testes'], ['production', 'Produção (https://melhorenvio.com.br)']]) {
      const o = el('option', l); o.value = v; envSel.append(o);
    }
    envSel.value = st.environment || 'sandbox';

    const clientIdIn = el('input'); clientIdIn.value = st.clientId || ''; clientIdIn.placeholder = 'Ex.: 12345';
    const secretIn = el('input'); secretIn.type = 'password'; secretIn.placeholder = st.hasClientSecret ? '•••••••• (salvo criptografado — preencha só para trocar)' : 'Client Secret do aplicativo Melhor Envio';
    const defaultCb = `${location.origin}/api/shipping/oauth/callback`;
    const redirectIn = el('input'); redirectIn.value = st.redirectUri || defaultCb;
    const uaIn = el('input'); uaIn.type = 'email'; uaIn.value = st.userAgentEmail || 'contato@etnias.site';
    const whSecIn = el('input'); whSecIn.type = 'password'; whSecIn.placeholder = st.hasWebhookSecret ? '•••••••• (salvo — deixe vazio para manter)' : 'Opcional: segredo HMAC do webhook';
    const manualTokIn = el('input'); manualTokIn.type = 'password'; manualTokIn.placeholder = 'Opcional: colar token técnico direto do painel Sandbox Melhor Envio';

    const allowSellerCb = el('input'); allowSellerCb.type = 'checkbox'; allowSellerCb.checked = st.allowSellerLabelTrigger !== false;
    const allowWrap = el('label', undefined, 'org-check');
    allowWrap.append(allowSellerCb, el('span', 'Permitir que o vendedor dispare a compra/geração da etiqueta de pedidos pagos pelo painel Minha Loja'));

    f.append(
      mkField('Ambiente Melhor Envio (§15)', envSel),
      mkField('Client ID do Aplicativo', clientIdIn),
      mkField('Client Secret (criptografado AES-256-GCM)', secretIn),
      mkField('URL de Callback OAuth (configure igual no painel Melhor Envio)', redirectIn),
      mkField('E-mail técnico para cabeçalho User-Agent', uaIn),
      mkField('Segredo de assinatura de Webhook (opcional)', whSecIn),
      mkField('Token técnico manual (opcional para testes rápidos em Sandbox)', manualTokIn),
      allowWrap
    );

    const actions = el('div', undefined, 'adm-actions');
    if (sh.canSettings) {
      const saveBtn = el('button', 'Salvar configurações', 'adm-btn is-primary');
      saveBtn.type = 'submit';
      actions.append(saveBtn);

      actions.append(btn('Autorizar conta no Melhor Envio (OAuth 2.0)', async () => {
        try {
          const r = await fetch('/api/community?view=admin', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'shipping_admin_oauth_start' })
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || 'Não foi possível iniciar OAuth.');
          if (j.authorizeUrl) window.open(j.authorizeUrl, '_blank', 'noopener');
          toast('Redirecionamento OAuth gerado. Conclua a autorização na aba aberta.');
        } catch (err) { toast(err.message, true); }
      }));

      if (st.hasRefreshToken) {
        actions.append(btn('Renovar token agora', () => act({ action: 'shipping_admin_token_refresh' }, 'Token renovado com sucesso.')));
      }
      if (st.hasAccessToken) {
        actions.append(btn('Desconectar conta', () => act({ action: 'shipping_admin_disconnect' }, 'Integração desconectada.'), 'is-danger-ghost'));
      }
    }
    f.append(actions);

    f.onsubmit = async e => {
      e.preventDefault();
      await act({
        action: 'shipping_admin_settings_save',
        environment: envSel.value,
        clientId: clientIdIn.value.trim(),
        ...(secretIn.value.trim() ? { clientSecret: secretIn.value.trim() } : {}),
        redirectUri: redirectIn.value.trim(),
        userAgentEmail: uaIn.value.trim(),
        ...(whSecIn.value.trim() ? { webhookSecret: whSecIn.value.trim() } : {}),
        ...(manualTokIn.value.trim() ? { manualAccessToken: manualTokIn.value.trim() } : {}),
        allowSellerLabelTrigger: allowSellerCb.checked
      }, 'Configurações do Etnias Entregas salvas.');
    };

    card.append(f);
    body.append(card);
  }

  // 6. AUDITORIA
  if (subTab === 'auditoria' && sh.canAudit) {
    const audits = sh.audits || [];
    if (!audits.length) {
      body.append(el('p', 'Nenhum evento de auditoria logística registrado ainda.', 'adm-muted'));
    } else {
      body.append(table(
        ['Data', 'Ator', 'Ação', 'Entidade', 'Detalhes'],
        audits.map(a => [
          fmtDate(a.createdAt),
          a.actorName || a.actorId,
          a.action,
          `${a.entityType} · ${String(a.entityId || '').slice(0, 8)}`,
          String(a.detail || '').slice(0, 140)
        ])
      ));
    }
  }

  return wrap;
};
})();
