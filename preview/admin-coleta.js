// Painel Administrativo do Módulo Coleta — Maloca dos Caciques
(() => {
  let subtab = 'pendencias';

  window.OpyAdminColetaView = function ({ data, el, btn, pill, table, fmtDate, ask, act, toast, render }) {
    const col = data.coletaAdmin;
    if (!col) return el('p', 'Dados do Coleta indisponíveis.', 'adm-muted');
    const ov = col.overview || {};
    const money = v => `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const wrap = el('div', '', 'adm-coleta');
    const kpis = el('div', '', 'adm-kpis');
    const addKpi = (label, val) => {
      const c = el('div', '', 'adm-kpi');
      c.append(el('span', label, 'adm-kpi-l'), el('strong', String(val), 'adm-kpi-v'));
      kpis.append(c);
    };
    addKpi('Campanhas', ov.total || 0);
    addKpi('Aguardando aprovação', ov.pendingApproval || 0);
    addKpi('Arrecadado (Bruto)', money(ov.totalGross));
    addKpi('Saldo disponível', money(ov.totalAvailable));
    addKpi('Repassado', money(ov.totalTransferred));
    addKpi('Repasses pendentes', ov.pendingPayouts || 0);
    addKpi('Prestações pendentes', ov.pendingAccountability || 0);
    wrap.append(kpis);

    const nav = el('div', '', 'adm-subtabs');
    const subs = [
      ['pendencias', `Pendências (${(ov.pendingApproval || 0) + (ov.pendingPayouts || 0) + (ov.pendingAccountability || 0) + (ov.pendingRefunds || 0)})`],
      ['campanhas', `Campanhas (${ov.total || 0})`],
      ['financeiro', 'Financeiro & Transações'],
      ['repasses', `Repasses (${(col.payouts || []).length})`],
      ['prestacao', 'Prestação de Contas'],
      ['estornos', `Estornos (${(col.refunds || []).length})`],
      ['categorias', 'Categorias'],
      ...(col.paymentConfig ? [['pagamentos', 'Config. Pagamentos (PIX/Cartão)']] : []),
      ['log', 'Auditoria']
    ];
    for (const [id, label] of subs) {
      const b = btn(label, () => { subtab = id; render(); }, id === subtab ? 'opy-primary' : 'preview-secondary');
      nav.append(b);
    }
    wrap.append(nav);

    const doDecision = async (campaignId, decision, needReason = false) => {
      let reason = '';
      if (needReason) {
        reason = await ask('Informe o motivo / observação:');
        if (!reason) return;
      }
      await act({ action: 'admin_coleta_decision', campaignId, decision, reason });
      toast('Decisão registrada.');
    };

    if (subtab === 'pendencias') {
      const pending = (col.campaigns || []).filter(c => ['pendente_aprovacao', 'em_analise', 'necessita_correcao'].includes(c.status));
      wrap.append(el('h3', `Campanhas aguardando aprovação (${pending.length})`));
      if (!pending.length) wrap.append(el('p', 'Nenhuma campanha pendente.', 'adm-muted'));
      else {
        wrap.append(table(['Campanha', 'Categoria', 'Meta', 'Responsável', 'Status', 'Ações'], pending.map(c => [
          c.emergencial ? `🚨 ${c.title}` : c.title,
          c.category,
          money(c.goalAmount),
          `${c.responsibleName} → ${c.beneficiaryName}`,
          pill(c.statusLabel),
          (() => {
            const row = el('div', '', 'adm-row-acts');
            row.append(
              btn('Aprovar', () => doDecision(c.id, 'approve'), 'opy-primary'),
              btn('Solicitar correção', () => doDecision(c.id, 'request_fix', true), 'preview-secondary'),
              btn('Reprovar', () => doDecision(c.id, 'reject', true), 'preview-secondary')
            );
            return row;
          })()
        ])));
      }
    } else if (subtab === 'campanhas') {
      wrap.append(table(['Campanha', 'Arrecadado', 'Meta', 'Status', 'Prestação', 'Ações'], (col.campaigns || []).map(c => [
        c.emergencial ? `🚨 ${c.title}` : c.title,
        money(c.grossRaised),
        money(c.goalAmount),
        pill(c.statusLabel),
        pill(c.accountabilityLabel),
        (() => {
          const row = el('div', '', 'adm-row-acts');
          if (c.status === 'aprovada') {
            row.append(
              btn(c.featured ? 'Remover destaque' : 'Destacar', () => doDecision(c.id, c.featured ? 'unfeature' : 'feature'), 'preview-secondary'),
              btn('Suspender', () => doDecision(c.id, 'suspend', true), 'preview-secondary'),
              btn('Encerrar', () => doDecision(c.id, 'close', true), 'preview-secondary')
            );
          } else if (['pendente_aprovacao', 'em_analise', 'suspensa'].includes(c.status)) {
            row.append(btn('Aprovar / Reativar', () => doDecision(c.id, 'approve'), 'opy-primary'));
          }
          return row;
        })()
      ])));
    } else if (subtab === 'financeiro') {
      wrap.append(el('p', `Bruto: ${money(ov.totalGross)} · Taxas: ${money(ov.totalFees)} · Líquido: ${money(ov.totalNet)} · Ticket médio: ${money(ov.avgContribution)}`));
      wrap.append(table(['TX ID', 'Campanha', 'Apoiador', 'Meio', 'Valor', 'Líquido', 'Status'], (col.contributions || []).map(ct => [
        ct.txId,
        ct.campaignTitle,
        ct.anonymous ? `${ct.contributorName} (anônimo no site)` : ct.contributorName,
        ct.method.toUpperCase(),
        money(ct.amount),
        money(ct.netAmount),
        pill(ct.status)
      ])));
    } else if (subtab === 'repasses') {
      wrap.append(table(['Campanha', 'Beneficiário', 'Valor', 'Destino', 'Status', 'Ações'], (col.payouts || []).map(p => [
        p.campaignTitle,
        p.beneficiaryName,
        money(p.amount),
        p.destinationInfo,
        pill(p.status),
        p.status === 'pendente' || p.status === 'autorizado' ? (() => {
          const row = el('div', '', 'adm-row-acts');
          row.append(
            btn('Marcar pago', () => act({ action: 'admin_coleta_payout_decision', payoutId: p.id, decision: 'mark_paid', receiptRef: 'PIX-MALOCA' }), 'opy-primary'),
            btn('Recusar', async () => { const r = await ask('Motivo da recusa:'); if (r) await act({ action: 'admin_coleta_payout_decision', payoutId: p.id, decision: 'reject', reason: r }); }, 'preview-secondary')
          );
          return row;
        })() : '—'
      ])));
    } else if (subtab === 'prestacao') {
      const list = (col.campaigns || []).filter(c => c.accountabilityStatus !== 'nao_iniciada');
      wrap.append(table(['Campanha', 'Arrecadado', 'Utilizado', 'Status', 'Ações'], list.map(c => [
        c.title,
        money(c.grossRaised),
        money(c.accountabilitySummary?.amountUsed || 0),
        pill(c.accountabilityLabel),
        (() => {
          const row = el('div', '', 'adm-row-acts');
          row.append(
            btn('Aprovar', () => act({ action: 'admin_coleta_accountability_decision', campaignId: c.id, decision: 'approve' }), 'opy-primary'),
            btn('Pedir complemento', async () => { const r = await ask('O que falta complementar?'); if (r) await act({ action: 'admin_coleta_accountability_decision', campaignId: c.id, decision: 'request_complement', reason: r }); }, 'preview-secondary'),
            btn('Reprovar', async () => { const r = await ask('Motivo da reprovação:'); if (r) await act({ action: 'admin_coleta_accountability_decision', campaignId: c.id, decision: 'reject', reason: r }); }, 'preview-secondary')
          );
          return row;
        })()
      ])));
    } else if (subtab === 'estornos') {
      wrap.append(table(['Campanha', 'Solicitante', 'Valor', 'Motivo', 'Status', 'Ações'], (col.refunds || []).map(r => [
        r.campaignTitle,
        r.requesterName,
        money(r.amount),
        r.reason,
        pill(r.status),
        r.status === 'solicitado' ? (() => {
          const row = el('div', '', 'adm-row-acts');
          row.append(
            btn('Processar estorno', () => act({ action: 'admin_coleta_refund_decision', refundId: r.id, decision: 'process' }), 'opy-primary'),
            btn('Recusar', async () => { const rs = await ask('Motivo:'); if (rs) await act({ action: 'admin_coleta_refund_decision', refundId: r.id, decision: 'reject', reason: rs }); }, 'preview-secondary')
          );
          return row;
        })() : '—'
      ])));
    } else if (subtab === 'categorias') {
      wrap.append(table(['ID', 'Nome', 'Emergencial', 'Ativa'], (col.categories || []).map(cat => [
        cat.id, cat.name, cat.emergencial ? 'Sim' : 'Não', cat.active !== false ? 'Sim' : 'Não'
      ])));
    } else if (subtab === 'pagamentos' && col.paymentConfig) {
      const pc = col.paymentConfig;
      const form = el('form', '', 'adm-form');
      form.innerHTML = `
        <h3>Conta Recebedora Oficial & Gateway (§21)</h3>
        <div class="col-grid-2">
          <label>Ambiente<select name="environment"><option value="sandbox" ${pc.environment === 'sandbox' ? 'selected' : ''}>Testes / Sandbox</option><option value="production" ${pc.environment === 'production' ? 'selected' : ''}>Produção</option></select></label>
          <label>Parceiro financeiro<input name="partnerName" value="${pc.partnerName || ''}" required></label>
          <label>Instituição financeira<input name="institution" value="${pc.account?.institution || ''}" required></label>
          <label>Titular / Razão Social<input name="holderName" value="${pc.account?.holderName || ''}" required></label>
          <label>CNPJ / CPF<input name="holderDoc" value="${pc.account?.holderDoc || ''}" required></label>
          <label>Conta / Agência<input name="accountId" value="${pc.account?.accountId || ''}" required></label>
          <label>Chave PIX oficial<input name="pixKey" value="${pc.account?.pixKey || ''}" required></label>
          <label>Chave secreta Produção (mascarada)<input name="secretKeyProd" type="password" placeholder="${pc.credentials?.secretKeyProdMasked || 'Não configurada'}"></label>
        </div>
        <label><input type="checkbox" name="pixEnabled" ${pc.pixEnabled ? 'checked' : ''}> PIX ativo</label>
        <label><input type="checkbox" name="creditCardEnabled" ${pc.creditCardEnabled ? 'checked' : ''}> Cartão de crédito ativo</label>
        <label><input type="checkbox" name="confirmChange" required> Confirmo a alteração dos dados financeiros oficiais (gera registro de auditoria)</label>
        <div class="adm-row-acts">
          <button type="submit" class="opy-primary">Salvar configuração de pagamentos</button>
        </div>
      `;
      const testBtn = btn('Testar comunicação com parceiro', async () => {
        await act({ action: 'admin_coleta_payment_config', testConnection: true });
        toast('Teste de conexão registrado.');
      }, 'preview-secondary');
      form.querySelector('.adm-row-acts').append(testBtn);
      form.onsubmit = async e => {
        e.preventDefault();
        await act({
          action: 'admin_coleta_payment_config',
          environment: form.environment.value,
          partnerName: form.partnerName.value,
          pixEnabled: !!form.pixEnabled.checked,
          creditCardEnabled: !!form.creditCardEnabled.checked,
          confirmChange: !!form.confirmChange.checked,
          account: {
            institution: form.institution.value,
            holderName: form.holderName.value,
            holderDoc: form.holderDoc.value,
            accountId: form.accountId.value,
            pixKey: form.pixKey.value
          },
          credentials: form.secretKeyProd.value ? { secretKeyProd: form.secretKeyProd.value } : undefined
        });
        toast('Configuração de pagamentos atualizada.');
      };
      wrap.append(form);
    } else if (subtab === 'log') {
      wrap.append(table(['Data', 'Responsável', 'Ação', 'Alvo', 'Motivo'], (col.log || []).map(l => [
        fmtDate(l.at), l.byName, l.action, l.targetTitle || l.targetId, l.reason || '—'
      ])));
    }

    return wrap;
  };
})();
