(() => {
  'use strict';

  let subTab = 'denuncias';
  let statusFilter = 'pendente';
  let editingTerra = null;
  let editingPovo = null;
  let editingGestor = null;
  const revealedIds = new Set();

  const STATUS_META = {
    pendente: { label: 'Pendente', cls: 'is-warn' },
    em_analise: { label: 'Em análise', cls: 'is-warn' },
    info_solicitada: { label: 'Info solicitada', cls: 'is-warn' },
    encaminhado: { label: 'Encaminhada', cls: 'is-ok' },
    aprovado: { label: 'Aprovada', cls: 'is-ok' },
    verificado: { label: 'Verificada', cls: 'is-ok' },
    rejeitado: { label: 'Rejeitada', cls: 'is-danger' }
  };

  const ROUTING_META = {
    encaminhada_povo: { label: 'Encaminhada ao povo', cls: 'is-ok' },
    sobreposicao: { label: 'Sobreposição territorial', cls: 'is-danger' },
    sem_lideranca: { label: 'Sem liderança ativa', cls: 'is-warn' },
    pendente_admin: { label: 'Pendente de encaminhamento', cls: 'is-muted' }
  };

  const DEMARC_META = {
    demarcada: { label: 'Demarcada', cls: 'is-ok', color: '#16a34a', dashed: false },
    homologada: { label: 'Homologada', cls: 'is-warn', color: '#eab308', dashed: false },
    nao_demarcada: { label: 'Não demarcada', cls: 'is-danger', color: '#dc2626', dashed: true }
  };

  const GESTOR_STATUS_META = {
    ativo: { label: 'Ativo', cls: 'is-ok' },
    suspenso: { label: 'Suspenso', cls: 'is-warn' },
    revogado: { label: 'Revogado', cls: 'is-danger' }
  };

  const DENUNCIA_CATS = [
    ['invasao', 'Invasão — ocupação ilegal e grilagem'],
    ['garimpo', 'Garimpo — mineração e extração ilegal'],
    ['violencia', 'Violência — ameaças e agressões'],
    ['desmatamento', 'Desmatamento — extração de madeira e destruição florestal'],
    ['contaminacao', 'Contaminação — mercúrio, agrotóxicos e poluição dos rios'],
    ['demarcacao', 'Demarcação — disputas e processos territoriais pendentes'],
    ['queimada', 'Queimada / Incêndio florestal'],
    ['poluicao_rio', 'Poluição de rio'],
    ['fauna_flora', 'Fauna / Flora'],
    ['conflito_armado', 'Conflito armado']
  ];

  window.OpyAdminGuardiaoView = function ({ data, el, btn, pill, table, fmtDate, ask, act, toast, render }) {
    const ga = data.guardiaoAdmin;
    if (!ga) return el('p', 'Módulo Guardião da Floresta indisponível para este perfil.', 'adm-empty');

    const roleInfo = ga.roleInfo || { role: 'admin_geral', isGeneralAdmin: true, permissoes: {} };
    const isGeneral = !!ga.canManageLiderancas;
    const canManageMods = !!ga.canManageModeradores;
    const canManageTerras = !!ga.canManageTerras;
    const perms = roleInfo.permissoes || {};

    const box = el('div', undefined, 'adm-guardiao');
    const st = ga.stats || {};

    // Cofre de Curadoria: exige reautenticação (senha ou 2FA) antes de exibir denúncias e auditoria
    if (ga.vaultUnlocked === false) {
      const lockCard = el('section', undefined, 'adm-card gf-vault-card');
      lockCard.append(
        el('h3', '🔒 COFRE DE CURADORIA · GUARDIÃO DA FLORESTA'),
        el('p', 'Para proteger denúncias sigilosas, áudios, fotos e dados territoriais, confirme sua senha' + (ga.hasTotp ? ' ou código 2FA' : '') + '. O acesso será trancado automaticamente após 15 minutos.', 'adm-muted')
      );
      const vForm = el('form', undefined, 'gf-vault-form');
      const passInp = el('input');
      passInp.type = 'password';
      passInp.autocomplete = 'current-password';
      passInp.placeholder = 'Digite sua senha atual do Etnias';
      vForm.append(passInp);
      let codeInp = null;
      if (ga.hasTotp) {
        codeInp = el('input');
        codeInp.type = 'text';
        codeInp.inputMode = 'numeric';
        codeInp.maxLength = 10;
        codeInp.placeholder = 'Ou código 2FA (6 dígitos)';
        vForm.append(codeInp);
      }
      const unlockBtn = el('button', '🔓 Desbloquear curadoria por 15 min', 'adm-btn is-primary');
      unlockBtn.type = 'submit';
      vForm.append(unlockBtn);
      vForm.onsubmit = async e => {
        e.preventDefault();
        const password = passInp.value;
        const code = codeInp ? codeInp.value.trim() : '';
        if (!password && !code) { toast('Informe sua senha' + (ga.hasTotp ? ' ou código 2FA.' : '.'), true); return; }
        unlockBtn.disabled = true;
        unlockBtn.textContent = 'Verificando…';
        try {
          await act({ action: 'guardiao_vault_unlock', password, code }, 'Cofre de curadoria desbloqueado por 15 minutos.');
        } finally {
          unlockBtn.disabled = false;
          unlockBtn.textContent = '🔓 Desbloquear curadoria por 15 min';
        }
      };
      lockCard.append(vForm);
      box.append(lockCard);
      return box;
    }

    // Cabeçalho executivo
    const head = el('section', undefined, 'adm-card');
    const hRow = el('div', undefined, 'adm-card-head');
    const hTxt = el('div');
    const roleLabel = roleInfo.isGeneralAdmin
      ? 'Administrador Geral do Etnias'
      : roleInfo.role === 'lideranca'
        ? `Liderança Territorial · ${roleInfo.povoNome || 'Povo vinculado'}`
        : `Moderador Territorial · ${roleInfo.povoNome || 'Povo vinculado'}`;
    hTxt.append(
      el('h3', 'GESTÃO DO GUARDIÃO DA FLORESTA'),
      el('p', `${roleLabel} — Curadoria territorial descentralizada, lideranças, moderadores e auditoria.`, 'adm-muted')
    );
    const hBtns = el('div', undefined, 'adm-actions');
    if (ga.vaultUnlocked) {
      const remMin = Math.max(1, Math.ceil((Number(ga.vaultUnlockedUntil || 0) - Date.now()) / 60000));
      hBtns.append(pill(`🔓 Cofre ativo (${remMin} min)`, 'is-ok'));
      hBtns.append(btn('🔒 Trancar painel agora', async () => {
        revealedIds.clear();
        await act({ action: 'guardiao_vault_lock' }, 'Cofre de curadoria trancado.');
      }, 'adm-btn is-danger-ghost'));
    }
    const openLink = el('a', 'Abrir Guardião público ↗', 'adm-btn is-primary');
    openLink.href = '/guardiao/';
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    hBtns.append(openLink);
    hRow.append(hTxt, hBtns);
    head.append(hRow);

    const kpis = el('div', undefined, 'adm-kpi-row');
    [
      ['🚨 Denúncias em aberto', st.denunciasPendentes || 0],
      ['✅ Denúncias públicas', st.denunciasPublicas || 0],
      ['🛡️ Lideranças & Moderadores', (ga.gestores || []).filter(g => g.status === 'ativo').length],
      ['🗺️ Territórios visíveis', (ga.terras || []).length],
      ['📜 Auditoria', (ga.audit || []).length]
    ].forEach(([lbl, val]) => {
      const tile = el('div', undefined, 'adm-kpi-tile');
      tile.append(el('strong', String(val), 'adm-kpi-num'), el('span', lbl, 'adm-kpi-lbl'));
      kpis.append(tile);
    });
    head.append(kpis);
    box.append(head);

    // Sub-navegação respeitando permissões RBAC
    const campoTotal = (ga.pontos || []).length + (ga.trilhas || []).length + (ga.vegetacao || []).length;
    const tabsAvail = [
      ['denuncias', `Denúncias (${ga.denunciasTotal ?? (ga.denuncias || []).length})`],
      ['campo', `Coleta & Vegetação (${campoTotal})`],
      ...(canManageMods ? [['gestores', `Lideranças & Moderadores (${(ga.gestores || []).length})`]] : []),
      ...(canManageTerras ? [['terras', `Demarcação Territorial (${(ga.terras || []).length})`]] : []),
      ...(isGeneral ? [['povos', `Povos (${(ga.povos || []).length})`]] : []),
      ['auditoria', `Auditoria (${(ga.audit || []).length})`]
    ];
    if (!tabsAvail.some(t => t[0] === subTab)) subTab = 'denuncias';

    const nav = el('div', undefined, 'adm-filter-bar');
    tabsAvail.forEach(([id, label]) => {
      nav.append(btn(label, () => { subTab = id; render(); }, subTab === id ? 'is-primary' : ''));
    });
    box.append(nav);

    // 1B. COLETA DE CAMPO & VEGETAÇÃO (APROVAÇÃO NO PAINEL ADMIN)
    if (subTab === 'campo') {
      const sec = el('section', undefined, 'adm-card');
      sec.append(
        el('h4', 'Curadoria de Pontos de Campo, Trilhas GPS e Vegetação & Árvores'),
        el('p', 'Aprove ou rejeite registros enviados pelos usuários nas abas Coleta de Campo e Vegetação do Guardião da Floresta.', 'adm-muted')
      );
      const allCampo = [
        ...(ga.pontos || []).map(x => ({ kind: 'ponto', label: 'Ponto', emoji: x.categoriaEmoji || '📍', item: x })),
        ...(ga.trilhas || []).map(x => ({ kind: 'trilha', label: 'Trilha GPS', emoji: x.modalidadeEmoji || '🥾', item: x })),
        ...(ga.vegetacao || []).map(x => ({ kind: 'vegetacao', label: 'Vegetação', emoji: x.tipo === 'arvore' ? '🌳' : '🌿', item: x }))
      ].sort((a, b) => (b.item.createdAt || 0) - (a.item.createdAt || 0));

      if (!allCampo.length) {
        sec.append(el('p', 'Nenhum ponto, trilha ou vegetação registrado ainda.', 'adm-empty'));
      } else {
        allCampo.forEach(({ kind, label, emoji, item }) => {
          const card = el('article', undefined, 'adm-alert');
          const top = el('div', undefined, 'adm-card-head');
          const title = el('div');
          title.append(
            el('strong', `${emoji} [${label}] ${item.nome}`),
            el('div', `Medido por: ${item.autor_nome || 'Membro'} · ${fmtDate(item.createdAt)}`, 'adm-muted')
          );
          const stKey = item.status || 'aprovado';
          top.append(title, pill(stKey === 'pendente' ? 'Pendente' : stKey === 'rejeitado' ? 'Rejeitado' : 'Aprovado', stKey === 'rejeitado' ? 'is-danger' : stKey === 'pendente' ? 'is-warn' : 'is-ok'));
          card.append(top);
          if (kind === 'trilha') {
            const dist = (item.distancia_m || 0) >= 1000 ? `${((item.distancia_m || 0) / 1000).toFixed(2)} km` : `${item.distancia_m || 0} m`;
            card.append(el('p', `${item.modalidadeLabel || 'A pé'} · Dificuldade: ${item.dificuldadeLabel || 'Moderada'} · ${dist} · ${item.pontosTotal ?? (item.pontos || []).length} pts GPS`, 'adm-muted'));
          } else if (item.latitude != null && item.longitude != null) {
            card.append(el('p', `${item.categoriaLabel || item.especie || ''} · ${Number(item.latitude).toFixed(3)}, ${Number(item.longitude).toFixed(3)}`, 'adm-muted'));
          }
          if (item.descricao) card.append(el('p', item.descricao));
          if (item.audio) {
            const aud = document.createElement('audio');
            aud.controls = true; aud.preload = 'none'; aud.src = item.audio;
            aud.style.width = '100%'; aud.style.marginTop = '6px';
            card.append(aud);
          }
          if (item.imagens?.length) {
            const gal = el('div', undefined, 'gf-photo-grid');
            item.imagens.forEach(src => {
              const a = el('a'); a.href = src; a.target = '_blank'; a.rel = 'noopener noreferrer';
              const im = el('img'); im.src = src; im.alt = item.nome; im.loading = 'lazy';
              a.append(im); gal.append(a);
            });
            card.append(gal);
          }
          const acts = el('div', undefined, 'adm-actions');
          if (stKey !== 'aprovado') {
            acts.append(btn('✅ Aprovar', async () => {
              await act({ action: 'guardiao_admin_campo_status', kind, id: item.id, status: 'aprovado' }, `${label} aprovado.`);
            }, 'adm-btn is-primary'));
          }
          if (stKey !== 'rejeitado') {
            acts.append(btn('❌ Rejeitar', async () => {
              const r = await ask({ title: `Rejeitar ${label} "${item.nome}"`, help: 'O item deixará de aparecer no mapa público.', confirm: 'Rejeitar' });
              if (!r) return;
              await act({ action: 'guardiao_admin_campo_status', kind, id: item.id, status: 'rejeitado', nota: r.reason || '' }, `${label} rejeitado.`);
            }, 'adm-btn is-danger-ghost'));
          }
          card.append(acts);
          sec.append(card);
        });
      }
      box.append(sec);
      return box;
    }

    // 1. DENÚNCIAS
    if (subTab === 'denuncias') {
      const list = ga.denuncias || [];
      const sc = ga.statusCounts || null;
      const countOf = (st) => sc ? (sc[st] || 0) : (st === 'todas' ? list.length : list.filter(d => d.status === st).length);
      if (statusFilter === 'pendente' && countOf('pendente') === 0 && (ga.denunciasTotal || list.length) > 0) {
        statusFilter = 'todas';
      }
      const filters = el('div', undefined, 'adm-filter-bar opy-adm-filters');
      const stSel = el('select', undefined, 'adm-filter-select');
      stSel.setAttribute('aria-label', 'Filtrar denúncias por status');
      [
        ['pendente', `Pendentes (${countOf('pendente')})`],
        ['em_analise', `Em análise (${countOf('em_analise')})`],
        ['info_solicitada', `Info solicitada (${countOf('info_solicitada')})`],
        ['encaminhado', `Encaminhadas (${countOf('encaminhado')})`],
        ['aprovado', `Aprovadas (${countOf('aprovado')})`],
        ['verificado', `Verificadas (${countOf('verificado')})`],
        ['rejeitado', `Rejeitadas (${countOf('rejeitado')})`],
        ['todas', `Todas (${sc ? (sc.todas || ga.denunciasTotal || list.length) : (ga.denunciasTotal || list.length)})`]
      ].forEach(([k, lbl]) => stSel.append(new Option(lbl, k)));
      stSel.value = statusFilter;
      stSel.onchange = async () => {
        statusFilter = stSel.value;
        try {
          const r = await fetch(`/api/community?view=guardiao_admin&todasDenunciasPagina=1&todasDenunciasStatus=${encodeURIComponent(statusFilter)}`, { credentials: 'same-origin', cache: 'no-store' });
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.guardiaoAdmin) {
            const ga2 = j.guardiaoAdmin;
            ga.denuncias = ga2.denuncias || [];
            ga.paginacao = ga2.paginacao || ga.paginacao;
            ga.statusCounts = ga2.statusCounts || ga.statusCounts;
          }
        } catch {}
        render();
      };
      filters.append(stSel);
      box.append(filters);

      const shown = statusFilter === 'todas' ? list : list.filter(d => d.status === statusFilter);
      if (!shown.length) {
        box.append(el('p', 'Nenhuma denúncia neste filtro para o seu escopo territorial.', 'adm-empty'));
      } else {
        shown.forEach(d => {
          const card = el('article', undefined, 'adm-alert');
          const top = el('div', undefined, 'adm-alert-head');
          const sm = STATUS_META[d.status] || { label: d.status, cls: 'is-muted' };
          const rm = ROUTING_META[d.roteamentoStatus] || null;
          top.append(
            pill(sm.label, sm.cls),
            ...(rm ? [pill(rm.label, rm.cls)] : []),
            el('strong', `${d.tipoEmoji || '⚠'} ${d.tipoLabel || d.tipo}`),
            el('small', `${d.data_ocorrencia || ''} · ${fmtDate(d.createdAt)}`, 'adm-muted')
          );
          card.append(top);
          if (d.terraNome || d.povoNome) {
            card.append(el('p', `Território: ${d.terraNome || '—'} · Povo: ${d.povoNome || '—'}`, 'adm-muted'));
          }
          if (d.roteamentoMotivo) {
            card.append(el('p', `Distribuição: ${d.roteamentoMotivo}`, 'adm-muted'));
          }
          const isRevealed = revealedIds.has(d.id);
          if (!isRevealed) {
            const shield = el('div', undefined, 'gf-evidence-shield');
            shield.append(
              el('span', '🔒 Evidências protegidas (relato, fotos, áudio e coordenadas ocultos até abertura)'),
              btn('👁️ Revelar evidência (registra na auditoria)', async () => {
                revealedIds.add(d.id);
                render();
                try {
                  await fetch('/api/community?view=guardiao_admin', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'guardiao_admin_reveal', denunciaId: d.id })
                  });
                } catch {}
              }, 'adm-btn is-primary')
            );
            card.append(shield);
          } else {
            card.append(el('p', d.descricao));
            if (d.descricaoTruncada || d.cosmovisaoTruncada) {
              card.append(btn('Ler texto completo', async () => {
                try {
                  const r = await fetch(`/api/community?view=guardiao_denuncia&id=${encodeURIComponent(d.id)}`, { credentials: 'same-origin', cache: 'no-store' });
                  const j = await r.json().catch(() => ({}));
                  if (!r.ok) throw Error(j.error || 'Não foi possível abrir a denúncia.');
                  const full = j.denuncia || {};
                  if (full.descricao) d.descricao = full.descricao;
                  d.descricaoTruncada = false;
                  if (full.cosmovisao) { d.cosmovisao = full.cosmovisao; d.cosmovisaoTruncada = false; }
                  if (Array.isArray(full.historico)) { d.historico = full.historico; d.historicoTotal = full.historicoTotal; }
                  render();
                } catch (e) { toast(e.message || 'Não foi possível abrir a denúncia.', true); }
              }, 'adm-btn'));
            }
            if (d.cosmovisao) card.append(el('blockquote', `Cosmovisão: ${d.cosmovisao}`));
            card.append(el('p', `${d.comunidade || 'Comunidade não informada'} · ${d.anonimo ? 'Relato anônimo' : (d.autor_nome || 'Identificado')} · ${Number(d.latitude).toFixed(2)}, ${Number(d.longitude).toFixed(2)}`, 'adm-muted'));
            if (d.audio) {
              const aud = document.createElement('audio');
              aud.controls = true; aud.preload = 'none'; aud.src = d.audio;
              aud.style.width = '100%'; aud.style.marginTop = '8px';
              card.append(aud);
            }
            if (d.imagens?.length) {
              const gal = el('div', undefined, 'gf-photo-grid');
              d.imagens.forEach(src => {
                const a = el('a'); a.href = src; a.target = '_blank'; a.rel = 'noopener noreferrer';
                const im = el('img'); im.src = src; im.alt = 'Registro fotográfico da denúncia'; im.loading = 'lazy';
                a.append(im); gal.append(a);
              });
              card.append(gal);
            }
          }
          if (d.moderacaoNota) card.append(el('p', `Nota da curadoria: ${d.moderacaoNota}`, 'adm-muted'));
          if (d.historico?.length) {
            const hist = el('details');
            hist.append(el('summary', `Histórico da ocorrência (${d.historicoTotal ?? d.historico.length})`));
            d.historico.slice().reverse().forEach(h => {
              hist.append(el('p', `${fmtDate(h.at)} · ${h.byName || 'Sistema'}: ${h.resumo || h.acao}`, 'adm-muted'));
            });
            card.append(hist);
          }

          const actions = el('div', undefined, 'adm-actions');
          const catSel = el('select');
          catSel.setAttribute('aria-label', 'Classificação da denúncia');
          DENUNCIA_CATS.forEach(([v, lbl]) => {
            const o = new Option(lbl, v);
            if ((d.classificacao || d.tipo) === v) o.selected = true;
            catSel.append(o);
          });
          actions.append(catSel);

          if (d.status !== 'aprovado') {
            actions.append(btn('Aceitar / Aprovar', () => act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'aprovado', classificacao: catSel.value }, 'Denúncia aprovada no mapa público.'), 'is-primary'));
          }
          if (d.status !== 'verificado' && (isGeneral || roleInfo.role === 'lideranca' || perms.verificarDenuncia === true)) {
            actions.append(btn('Verificada', () => act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'verificado', classificacao: catSel.value }, 'Denúncia marcada como verificada.')));
          }
          if (d.status !== 'em_analise' && (isGeneral || roleInfo.role === 'lideranca' || perms.analisarDenuncia !== false)) {
            actions.append(btn('Em análise', () => act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'em_analise', classificacao: catSel.value }, 'Denúncia colocada em análise.')));
          }
          if (isGeneral || roleInfo.role === 'lideranca' || perms.solicitarInfo !== false) {
            actions.append(btn('Solicitar info', async () => {
              const r = await ask({ title: 'Solicitar informações complementares', help: 'Informe o que precisa ser esclarecido ou complementado.', confirm: 'Enviar solicitação' });
              if (r) act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'info_solicitada', reason: r.reason, classificacao: catSel.value }, 'Solicitação registrada.');
            }));
          }
          if (isGeneral || roleInfo.role === 'lideranca' || perms.encaminharDenuncia !== false) {
            actions.append(btn('Encaminhar', async () => {
              const r = await ask({ title: 'Encaminhar denúncia para acompanhamento', help: 'Registre o destino ou órgão de acompanhamento.', confirm: 'Encaminhar' });
              if (r) act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'encaminhado', reason: r.reason, classificacao: catSel.value }, 'Denúncia encaminhada para acompanhamento.');
            }));
          }
          if (d.status !== 'rejeitado' && (isGeneral || roleInfo.role === 'lideranca' || perms.rejeitarDenuncia === true)) {
            actions.append(btn('Rejeitar', async () => {
              const r = await ask({ title: 'Rejeitar denúncia', help: 'Justificativa obrigatória para o registro de auditoria.', confirm: 'Rejeitar', danger: true });
              if (r) act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'rejeitado', reason: r.reason, classificacao: catSel.value }, 'Denúncia rejeitada.');
            }, 'is-danger-ghost'));
          }
          if (isGeneral && ['sobreposicao', 'sem_lideranca', 'pendente_admin'].includes(d.roteamentoStatus || 'pendente_admin')) {
            const terrasAll = ga.allTerras || ga.terras || [];
            if (terrasAll.length) {
              const rSel = el('select');
              rSel.append(new Option('Encaminhar manualmente para território…', ''));
              terrasAll.forEach(t => rSel.append(new Option(`${t.nome} (${t.povo || 'Sem povo'})`, t.id)));
              actions.append(rSel, btn('Atribuir território', () => {
                if (!rSel.value) { toast('Selecione um território de destino.', true); return; }
                act({ action: 'guardiao_admin_denuncia_rotear', id: d.id, terraId: rSel.value }, 'Denúncia encaminhada ao território selecionado.');
              }));
            }
          }
          if (isGeneral) {
            actions.append(btn('Excluir', async () => {
              const r = await ask({ title: 'Excluir denúncia definitivamente', help: 'Esta ação remove a denúncia do banco e fica registrada na auditoria.', confirm: 'Excluir', danger: true });
              if (r) act({ action: 'guardiao_admin_denuncia_delete', id: d.id, reason: r.reason }, 'Denúncia excluída.');
            }, 'is-danger'));
          }
          card.append(actions);
          box.append(card);
        });
      }
      const pgDen = ga.paginacao && ga.paginacao.allDenuncias;
      if (pgDen && pgDen.hasMore) {
        const restam = Math.max(0, (pgDen.total || 0) - ((pgDen.pagina || 1) * (pgDen.porPagina || 0)));
        box.append(btn(`Carregar mais denúncias (${restam} restantes)`, async () => {
          try {
            const r = await fetch(`/api/community?view=guardiao_admin&todasDenunciasPagina=${(pgDen.pagina || 1) + 1}&todasDenunciasStatus=${encodeURIComponent(statusFilter)}`, { credentials: 'same-origin', cache: 'no-store' });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) throw Error(j.error || 'Não foi possível carregar mais.');
            const ga2 = j.guardiaoAdmin || {};
            const cur = ga.denuncias || [];
            const seen = new Set(cur.map(d => d.id));
            ga.denuncias = [...cur, ...(ga2.denuncias || []).filter(d => !seen.has(d.id))];
            ga.paginacao = ga2.paginacao || ga.paginacao;
            ga.denunciasTotal = ga2.denunciasTotal ?? ga.denunciasTotal;
            render();
          } catch (e) { toast(e.message || 'Não foi possível carregar mais.', true); }
        }, 'adm-btn'));
      }
      return box;
    }

    // 2. LIDERANÇAS E MODERADORES
    if (subTab === 'gestores' && canManageMods) {
      const povos = isGeneral ? (ga.allPovos || ga.povos || []) : (ga.povos || []);
      const terrasAll = isGeneral ? (ga.allTerras || ga.terras || []) : (ga.terras || []);
      const accounts = ga.candidateAccounts || [];
      const cur = editingGestor || {
        id: '',
        userId: '',
        username: '',
        nomeCompleto: '',
        povoId: roleInfo.povoId || (povos[0]?.id || ''),
        territoriosIds: [],
        funcao: isGeneral ? 'lideranca' : 'moderador',
        status: 'ativo',
        permissoes: { aceitarDenuncia: true, rejeitarDenuncia: true, solicitarInfo: true, analisarDenuncia: true, encaminharDenuncia: true }
      };

      const formCard = el('section', undefined, 'adm-card');
      const fHead = el('div', undefined, 'adm-card-head');
      fHead.append(el('h3', cur.id
        ? `Editando ${cur.funcao === 'lideranca' ? 'Liderança' : 'Moderador'}: ${cur.nomeCompleto}`
        : (isGeneral ? 'Cadastrar Liderança ou Moderador Territorial' : 'Cadastrar Moderador do Seu Povo')));
      if (cur.id) fHead.append(btn('Cancelar edição', () => { editingGestor = null; render(); }));
      formCard.append(fHead);

      const form = el('form', undefined, 'gf-form');
      const grid = el('div', undefined, 'gf-form-grid');

      const lUser = el('label', 'Usuário vinculado ao Etnias (@usuário ou e-mail) *');
      const iUser = el('input');
      iUser.type = 'text';
      iUser.required = true;
      iUser.placeholder = 'Ex.: @cacique ou usuario@etnias.site';
      iUser.value = cur.username ? `@${cur.username}` : (cur.userId || '');
      iUser.setAttribute('list', 'gf-accounts-datalist');
      lUser.append(iUser);

      const dl = el('datalist');
      dl.id = 'gf-accounts-datalist';
      accounts.forEach(a => {
        const o = el('option');
        o.value = a.username ? `@${a.username}` : a.id;
        o.textContent = `${a.name}${a.povo ? ` · ${a.povo}` : ''}`;
        dl.append(o);
      });
      lUser.append(dl);

      const lNome = el('label', 'Nome completo *');
      const iNome = el('input');
      iNome.type = 'text';
      iNome.required = true;
      iNome.value = cur.nomeCompleto || '';
      iNome.placeholder = 'Nome da liderança ou moderador';
      lNome.append(iNome);

      iUser.onchange = () => {
        const q = iUser.value.trim().replace(/^@/, '').toLowerCase();
        const match = accounts.find(a => (a.username || '').toLowerCase() === q || a.id === iUser.value.trim());
        if (match && !iNome.value.trim()) iNome.value = match.name || '';
      };

      const lFunc = el('label', 'Função *');
      const sFunc = el('select');
      if (isGeneral) sFunc.append(new Option('Liderança territorial', 'lideranca'));
      sFunc.append(new Option('Moderador territorial', 'moderador'));
      sFunc.value = isGeneral ? (cur.funcao || 'lideranca') : 'moderador';
      lFunc.append(sFunc);

      const lPovo = el('label', 'Povo indígena *');
      const sPovo = el('select');
      povos.forEach(p => {
        const o = new Option(`${p.nome} (${p.regiao})`, p.id);
        if (cur.povoId === p.id) o.selected = true;
        sPovo.append(o);
      });
      if (!isGeneral) sPovo.disabled = true;
      lPovo.append(sPovo);

      const lSt = el('label', 'Status da autorização');
      const sSt = el('select');
      [['ativo', 'Ativo'], ['suspenso', 'Suspenso'], ['revogado', 'Revogado']].forEach(([v, lbl]) => {
        const o = new Option(lbl, v);
        if ((cur.status || 'ativo') === v) o.selected = true;
        sSt.append(o);
      });
      lSt.append(sSt);

      grid.append(lUser, lNome, lFunc, lPovo, lSt);
      form.append(grid);

      // Territórios autorizados do povo
      const terrBox = el('div', undefined, 'gf-form-section');
      terrBox.append(el('strong', 'Territórios de atuação autorizados (deixe todos desmarcados para todo o povo)'));
      const terrList = el('div', undefined, 'adm-filter-bar');
      const selectedTerrIds = new Set(cur.territoriosIds || []);
      const renderTerrChecks = () => {
        terrList.replaceChildren();
        const pid = sPovo.value;
        const avail = terrasAll.filter(t => t.povo_id === pid);
        if (!avail.length) {
          terrList.append(el('span', 'Nenhum território vinculado a este povo ainda.', 'adm-muted'));
          return;
        }
        avail.forEach(t => {
          const lbl = el('label', undefined, 'adm-check');
          const cb = el('input');
          cb.type = 'checkbox';
          cb.checked = selectedTerrIds.has(t.id);
          cb.onchange = () => { if (cb.checked) selectedTerrIds.add(t.id); else selectedTerrIds.delete(t.id); };
          lbl.append(cb, el('span', t.nome));
          terrList.append(lbl);
        });
      };
      sPovo.onchange = () => { selectedTerrIds.clear(); renderTerrChecks(); };
      renderTerrChecks();
      terrBox.append(terrList);
      form.append(terrBox);

      // Permissões do moderador
      const permBox = el('div', undefined, 'gf-form-section');
      permBox.append(el('strong', 'Permissões de curadoria'));
      const permRow = el('div', undefined, 'adm-filter-bar');
      const cp = cur.permissoes || {};
      const mkCheck = (label, checked) => {
        const lbl = el('label', undefined, 'adm-check');
        const cb = el('input'); cb.type = 'checkbox'; cb.checked = checked;
        lbl.append(cb, el('span', label));
        return { lbl, cb };
      };
      const pVer = mkCheck('Pode conceder selo Verificada', cp.verificarDenuncia === true);
      const pRej = mkCheck('Pode rejeitar denúncias', cp.rejeitarDenuncia === true);
      const pInfo = mkCheck('Pode solicitar informações', cp.solicitarInfo !== false);
      const pAna = mkCheck('Pode colocar em análise', cp.analisarDenuncia !== false);
      const pEnc = mkCheck('Pode encaminhar ocorrências', cp.encaminharDenuncia !== false);
      const pDem = mkCheck('🗺️ Pode demarcar e editar territórios do seu povo', cp.demarcacaoPropria === true || (cur.funcao === 'lideranca' && cp.demarcacaoPropria !== false));
      permRow.append(pVer.lbl, pRej.lbl, pInfo.lbl, pAna.lbl, pEnc.lbl, pDem.lbl);
      permBox.append(permRow);
      form.append(permBox);

      const sb = el('button', cur.id ? 'Salvar alterações' : 'Autorizar no Guardião', 'adm-btn is-primary');
      sb.type = 'submit';
      form.append(sb);

      form.onsubmit = async e => {
        e.preventDefault();
        const payload = {
          action: 'guardiao_admin_gestor_save',
          userQuery: iUser.value.trim(),
          nomeCompleto: iNome.value.trim(),
          funcao: sFunc.value,
          povoId: sPovo.value,
          status: sSt.value,
          territoriosIds: [...selectedTerrIds],
          permissoes: {
            aceitarDenuncia: true,
            verificarDenuncia: pVer.cb.checked,
            rejeitarDenuncia: pRej.cb.checked,
            solicitarInfo: pInfo.cb.checked,
            analisarDenuncia: pAna.cb.checked,
            encaminharDenuncia: pEnc.cb.checked,
            demarcacaoPropria: pDem.cb.checked
          }
        };
        editingGestor = null;
        await act(payload, cur.id ? 'Autorização atualizada.' : 'Gestor cadastrado e autorizado.');
      };
      formCard.append(form);
      box.append(formCard);

      const listCard = el('section', undefined, 'adm-card');
      const gestores = ga.gestores || [];
      listCard.append(el('h3', `Equipe cadastrada (${gestores.length})`));
      if (!gestores.length) {
        listCard.append(el('p', 'Nenhuma liderança ou moderador cadastrado ainda.', 'adm-empty'));
      } else {
        listCard.append(table(
          ['Nome / Usuário', 'Função', 'Povo', 'Territórios', 'Status', 'Autorizado por / Data', 'Ações'],
          gestores.map(m => {
            const sm = GESTOR_STATUS_META[m.status] || { label: m.status, cls: 'is-muted' };
            const tNames = (m.territoriosIds || []).length
              ? m.territoriosIds.map(tid => terrasAll.find(t => t.id === tid)?.nome || tid).join(', ')
              : 'Todos do povo';
            const canEditThis = isGeneral || (m.funcao === 'moderador' && m.povoId === roleInfo.povoId);
            const acts = el('div', undefined, 'adm-actions');
            if (canEditThis) {
              acts.append(btn('Editar', () => { editingGestor = m; render(); }));
              if (m.status === 'ativo') {
                acts.append(btn('Suspender', async () => {
                  const r = await ask({ title: `Suspender ${m.nomeCompleto}`, help: 'Bloqueia imediatamente novas operações no Guardião.', confirm: 'Suspender', danger: true });
                  if (r) act({ action: 'guardiao_admin_gestor_status', id: m.id, status: 'suspenso', reason: r.reason }, 'Acesso suspenso imediatamente.');
                }, 'is-danger-ghost'));
              } else {
                acts.append(btn('Reativar', () => act({ action: 'guardiao_admin_gestor_status', id: m.id, status: 'ativo' }, 'Acesso reativado.'), 'is-primary'));
              }
              if (m.status !== 'revogado') {
                acts.append(btn('Revogar', async () => {
                  const r = await ask({ title: `Revogar acesso de ${m.nomeCompleto}`, help: 'Revoga definitivamente a autorização no Guardião.', confirm: 'Revogar', danger: true });
                  if (r) act({ action: 'guardiao_admin_gestor_status', id: m.id, status: 'revogado', reason: r.reason }, 'Acesso revogado.');
                }, 'is-danger'));
              }
            }
            return [
              el('strong', `${m.nomeCompleto}${m.username ? ` (@${m.username})` : ''}`),
              m.funcao === 'lideranca' ? 'Liderança territorial' : 'Moderador territorial',
              m.povoNome || '—',
              tNames,
              pill(sm.label, sm.cls),
              `${m.responsavelAutorizacaoNome || '—'} · ${fmtDate(m.createdAt)}`,
              acts
            ];
          })
        ));
      }
      box.append(listCard);
      return box;
    }

    // 3. TERRAS INDÍGENAS / DEMARCAÇÃO TERRITORIAL
    if (subTab === 'terras' && canManageTerras) {
      const terras = ga.terras || [];
      const povos = ga.povos || [];
      const cur = editingTerra || {
        id: '', nome: '', povo: roleInfo.povoNome || '', povo_id: roleInfo.povoId || '', status_demarcacao: 'demarcada', observacoes: '', coordenadas: []
      };

      const formCard = el('section', undefined, 'adm-card');
      const fHead = el('div', undefined, 'adm-card-head');
      fHead.append(el('h3', cur.id ? `Editando Território: ${cur.nome}` : 'Nova Demarcação Territorial'));
      if (cur.id) fHead.append(btn('Cancelar edição', () => { editingTerra = null; render(); }));
      formCard.append(fHead);
      formCard.append(el('p', 'Aviso: a demarcação comunitária é registrada como informação territorial declarada pela comunidade e não substitui nem representa reconhecimento oficial de demarcação pelo Estado.', 'adm-muted'));

      const form = el('form', undefined, 'gf-form');
      const grid = el('div', undefined, 'gf-form-grid');
      const mkField = (label, val, ph = '', req = false) => {
        const l = el('label', label);
        const inp = el('input');
        inp.type = 'text'; inp.value = val ?? ''; inp.placeholder = ph;
        if (req) inp.required = true;
        l.append(inp);
        return { l, inp };
      };
      const fNome = mkField('Nome do Território / Terra Indígena *', cur.nome, 'Ex.: TI Yanomami', true);
      const fPovo = mkField('Povo *', cur.povo, 'Ex.: Yanomami', true);
      if (!isGeneral) fPovo.inp.readOnly = true;

      const lPovoRef = el('label', 'Povo vinculado');
      const sPovoRef = el('select');
      if (isGeneral) sPovoRef.append(new Option('Nenhum / livre', ''));
      povos.forEach(p => {
        const o = new Option(`${p.nome} (${p.regiao})`, p.id);
        if (cur.povo_id === p.id) o.selected = true;
        sPovoRef.append(o);
      });
      if (!isGeneral) sPovoRef.disabled = true;
      sPovoRef.onchange = () => {
        const match = povos.find(p => p.id === sPovoRef.value);
        if (match) fPovo.inp.value = match.nome;
      };
      lPovoRef.append(sPovoRef);

      const lSt = el('label', 'Situação de demarcação');
      const sSt = el('select');
      [['demarcada', 'Demarcada (verde)'], ['homologada', 'Homologada (amarelo)'], ['nao_demarcada', 'Não demarcada / Declarada pela comunidade (vermelho)']].forEach(([v, lbl]) => {
        const o = el('option', lbl); o.value = v; if ((cur.status_demarcacao || 'demarcada') === v) o.selected = true; sSt.append(o);
      });
      lSt.append(sSt);

      grid.append(fNome.l, fPovo.l, lPovoRef, lSt);
      form.append(grid);

      const lObs = el('label', 'Observações territoriais e históricas');
      const taObs = el('textarea'); taObs.rows = 2; taObs.maxLength = 1500; taObs.value = cur.observacoes || '';
      lObs.append(taObs);
      form.append(lObs);

      let coords = Array.isArray(cur.coordenadas) ? cur.coordenadas.map(c => [Number(c[0]), Number(c[1])]) : [];
      const polyBox = el('div', undefined, 'gf-map-box');
      const polyInfo = el('p', `Clique no mapa para marcar os vértices do polígono (${coords.length} pontos; mínimo 3).`, 'adm-muted');
      const polyBar = el('div', undefined, 'adm-actions');
      const mapEl = el('div', undefined, 'gf-picker-stage');
      mapEl.style.height = 'min(64vh, 560px)';
      mapEl.style.minHeight = '460px';

      let polyMap = null;
      const syncInfo = () => {
        polyInfo.textContent = `Polígono atual: ${coords.length} vértice(s) (mínimo 3). Clique no mapa ou abra em tela cheia para demarcar.`;
      };
      sSt.onchange = () => {
        const dm = DEMARC_META[sSt.value] || DEMARC_META.demarcada;
        polyMap?.setPolygon(coords, dm.color, dm.dashed);
      };
      polyBar.append(
        btn('⛶ Tela cheia para demarcar', () => polyMap?.toggleFullscreen?.(), 'is-primary'),
        btn('Desfazer último vértice', () => {
          if (polyMap) polyMap.undoPolygonPoint();
          else if (coords.length) { coords.pop(); syncInfo(); }
        }),
        btn('Limpar polígono', () => {
          if (polyMap) polyMap.clearPolygon();
          else { coords = []; syncInfo(); }
        }, 'is-danger-ghost')
      );
      polyBox.append(polyInfo, polyBar, mapEl);
      form.append(polyBox);

      setTimeout(() => {
        if (!mapEl.isConnected || !window.OpyGeoMap) return;
        const dm = DEMARC_META[sSt.value] || DEMARC_META.demarcada;
        polyMap = window.OpyGeoMap.create(mapEl, {
          mode: 'polygon',
          theme: 'relevo',
          polygonPts: coords,
          polygonColor: dm.color,
          polygonDashed: dm.dashed,
          onPolygonChange: next => {
            coords = next.slice();
            syncInfo();
          }
        });
        polyMap.setData({ terras: (ga.allTerras || terras).filter(t => t.id !== cur.id) });
        if (coords.length >= 3) polyMap.fitCoords(coords, 1.8);
      }, 0);

      const submitBtn = el('button', cur.id ? 'Salvar alterações do Território' : 'Salvar Demarcação Territorial', 'adm-btn is-primary');
      submitBtn.type = 'submit';
      form.append(submitBtn);

      form.onsubmit = async e => {
        e.preventDefault();
        if (coords.length < 3) { toast('Marque pelo menos 3 pontos no mapa para delimitar o território.', true); return; }
        const payload = {
          action: 'guardiao_admin_terra_save',
          id: cur.id || undefined,
          nome: fNome.inp.value.trim(),
          povo: fPovo.inp.value.trim(),
          povo_id: sPovoRef.value || '',
          status_demarcacao: sSt.value,
          observacoes: taObs.value.trim(),
          coordenadas: coords
        };
        editingTerra = null;
        await act(payload, isGeneral
          ? (cur.id ? 'Território atualizado e publicado.' : 'Território cadastrado e publicado.')
          : 'Demarcação enviada! Aguardando aprovação do Admin do Etnias para publicar no mapa.');
      };

      formCard.append(form);
      box.append(formCard);

      const listCard = el('section', undefined, 'adm-card');
      const pendTerras = terras.filter(t => t.aprovacao_status === 'pendente').length;
      listCard.append(el('h3', `Territórios cadastrados (${terras.length})${pendTerras ? ` · ⏳ ${pendTerras} aguardando aprovação` : ''}`));
      if (!terras.length) {
        listCard.append(el('p', 'Nenhum território cadastrado no seu escopo.', 'adm-empty'));
      } else {
        listCard.append(table(
          ['Nome', 'Povo', 'Status / Aprovação', 'Responsável', 'Vértices', 'Ações'],
          terras.map(t => {
            const stKey = t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada');
            const dm = DEMARC_META[stKey] || { label: stKey, cls: '' };
            const apStatus = t.aprovacao_status || 'aprovada';
            const acts = el('div', undefined, 'adm-actions');
            if (isGeneral && apStatus !== 'aprovada') {
              acts.append(
                btn('✓ Aprovar', () => act({ action: 'guardiao_admin_terra_aprovar', id: t.id, status: 'aprovada' }, `Demarcação "${t.nome}" aprovada e publicada no mapa!`), 'is-primary')
              );
            }
            if (isGeneral && apStatus === 'pendente') {
              acts.append(
                btn('✕ Rejeitar', async () => {
                  const r = await ask({ title: `Rejeitar demarcação de ${t.nome}`, help: 'Informe o motivo para a liderança ajustar:', confirm: 'Rejeitar', danger: true });
                  if (r) act({ action: 'guardiao_admin_terra_aprovar', id: t.id, status: 'rejeitada', nota: r.reason || '' }, `Demarcação "${t.nome}" rejeitada.`);
                }, 'is-danger-ghost')
              );
            }
            acts.append(
              btn('Editar', () => { editingTerra = t; render(); }),
              btn('Excluir', async () => {
                const r = await ask({ title: `Excluir ${t.nome}`, help: 'Remove o território do mapa.', confirm: 'Excluir', danger: true });
                if (r) {
                  if (editingTerra?.id === t.id) editingTerra = null;
                  act({ action: 'guardiao_admin_terra_delete', id: t.id, reason: r.reason }, 'Território excluído.');
                }
              }, 'is-danger-ghost')
            );
            const stCell = el('div');
            stCell.append(pill(dm.label, dm.cls));
            if (apStatus === 'pendente') stCell.append(el('span', ' '), pill('⏳ Aguardando Admin', 'is-warn'));
            else if (apStatus === 'rejeitada') stCell.append(el('span', ' '), pill('✕ Rejeitada', 'is-danger'));
            else stCell.append(el('span', ' '), pill('✓ Aprovada', 'is-ok'));
            if (t.declaracao_comunitaria) stCell.append(el('small', ' · Declaração comunitária', 'adm-muted'));
            return [
              el('strong', t.nome),
              t.povo || '—',
              stCell,
              t.responsavelNome || 'Etnias.site',
              String((t.coordenadas || []).length),
              acts
            ];
          })
        ));
      }
      box.append(listCard);
      return box;
    }

    // 4. POVOS INDÍGENAS (Somente Admin Geral)
    if (subTab === 'povos' && isGeneral) {
      const povos = ga.povos || [];
      const cur = editingPovo || { id: '', nome: '', regiao: '', populacao: '', observacoes: '' };

      const formCard = el('section', undefined, 'adm-card');
      const fHead = el('div', undefined, 'adm-card-head');
      fHead.append(el('h3', cur.id ? `Editando Povo: ${cur.nome}` : 'Cadastrar Povo Indígena'));
      if (cur.id) fHead.append(btn('Cancelar edição', () => { editingPovo = null; render(); }));
      formCard.append(fHead);

      const form = el('form', undefined, 'gf-form');
      const grid = el('div', undefined, 'gf-form-grid');
      const mkF = (label, val, ph = '', type = 'text', req = false) => {
        const l = el('label', label);
        const inp = el('input'); inp.type = type; inp.value = val ?? ''; inp.placeholder = ph; if (req) inp.required = true;
        l.append(inp); return { l, inp };
      };
      const pNome = mkF('Nome do Povo *', cur.nome, 'Ex.: Guarani Mbya', 'text', true);
      const pReg = mkF('Região / Estados *', cur.regiao, 'Ex.: Sul e Sudeste (SP, RJ, PR, SC, RS)', 'text', true);
      const pPop = mkF('População estimada', cur.populacao || '', 'Ex.: 8500', 'number');
      grid.append(pNome.l, pReg.l, pPop.l);
      form.append(grid);

      const lObs = el('label', 'Observações');
      const taObs = el('textarea'); taObs.rows = 2; taObs.maxLength = 1500; taObs.value = cur.observacoes || '';
      lObs.append(taObs);
      form.append(lObs);

      const sb = el('button', cur.id ? 'Salvar alterações' : 'Cadastrar Povo', 'adm-btn is-primary');
      sb.type = 'submit';
      form.append(sb);

      form.onsubmit = async e => {
        e.preventDefault();
        const payload = {
          action: 'guardiao_admin_povo_save',
          id: cur.id || undefined,
          nome: pNome.inp.value.trim(),
          regiao: pReg.inp.value.trim(),
          populacao: pPop.inp.value ? Number(pPop.inp.value) : 0,
          observacoes: taObs.value.trim()
        };
        editingPovo = null;
        await act(payload, cur.id ? 'Povo atualizado.' : 'Povo cadastrado.');
      };
      formCard.append(form);
      box.append(formCard);

      const listCard = el('section', undefined, 'adm-card');
      listCard.append(el('h3', `Povos cadastrados (${povos.length})`));
      if (!povos.length) {
        listCard.append(el('p', 'Nenhum povo cadastrado.', 'adm-empty'));
      } else {
        listCard.append(table(
          ['Povo', 'Região / Estados', 'População est.', 'Observações', 'Ações'],
          povos.map(p => {
            const acts = el('div', undefined, 'adm-actions');
            acts.append(
              btn('Editar', () => { editingPovo = p; render(); }),
              btn('Excluir', async () => {
                const r = await ask({ title: `Excluir povo ${p.nome}`, help: 'Remove o povo do cadastro do Guardião.', confirm: 'Excluir', danger: true });
                if (r) {
                  if (editingPovo?.id === p.id) editingPovo = null;
                  act({ action: 'guardiao_admin_povo_delete', id: p.id, reason: r.reason }, 'Povo excluído.');
                }
              }, 'is-danger-ghost')
            );
            return [
              el('strong', p.nome),
              p.regiao || '—',
              p.populacao ? Number(p.populacao).toLocaleString('pt-BR') : '—',
              p.observacoes ? (p.observacoes.length > 70 ? p.observacoes.slice(0, 70) + '…' : p.observacoes) : '—',
              acts
            ];
          })
        ));
      }
      box.append(listCard);
      return box;
    }

    // 5. AUDITORIA (somente leitura)
    const audit = ga.audit || [];
    const card = el('section', undefined, 'adm-card');
    card.append(el('h3', `Histórico e Auditoria do Guardião (${audit.length})`));
    card.append(el('p', 'Registros imutáveis de transparência territorial, curadoria e controle de acessos.', 'adm-muted'));
    if (!audit.length) {
      card.append(el('p', 'Nenhuma ação administrativa registrada ainda.', 'adm-empty'));
    } else {
      card.append(table(
        ['Data', 'Responsável', 'Povo / Território', 'Operação', 'Estado anterior → posterior', 'Motivo'],
        audit.map(a => [
          fmtDate(a.at),
          a.byName || 'Equipe',
          [a.povoNome, a.terraNome].filter(Boolean).join(' · ') || '—',
          `${a.action}${a.target ? ` (${a.target})` : ''}`,
          a.estadoAnterior || a.estadoPosterior ? `${a.estadoAnterior || '—'} → ${a.estadoPosterior || '—'}` : '—',
          a.reason || '—'
        ])
      ));
    }
    box.append(card);
    return box;
  };
})();
