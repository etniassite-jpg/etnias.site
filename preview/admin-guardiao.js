(() => {
  'use strict';

  let subTab = 'denuncias';
  let statusFilter = 'pendente';
  let editingTerra = null;
  let editingPovo = null;

  const STATUS_META = {
    pendente: { label: 'Pendente', cls: 'is-warn' },
    aprovado: { label: 'Aprovada', cls: 'is-ok' },
    verificado: { label: 'Verificada', cls: 'is-ok' },
    rejeitado: { label: 'Rejeitada', cls: 'is-danger' }
  };

  const DEMARC_META = {
    demarcada: { label: 'Demarcada', cls: 'is-ok', color: '#16a34a', dashed: false },
    homologada: { label: 'Homologada', cls: 'is-warn', color: '#eab308', dashed: false },
    nao_demarcada: { label: 'Não demarcada', cls: 'is-danger', color: '#dc2626', dashed: true }
  };

  window.OpyAdminGuardiaoView = function ({ data, el, btn, pill, table, fmtDate, ask, act, toast, render }) {
    const ga = data.guardiaoAdmin;
    if (!ga) return el('p', 'Módulo Guardião da Floresta indisponível para este perfil.', 'adm-empty');

    const box = el('div', undefined, 'adm-guardiao');
    const st = ga.stats || {};

    // Resumo executivo
    const head = el('section', undefined, 'adm-card');
    const hRow = el('div', undefined, 'adm-card-head');
    const hTxt = el('div');
    hTxt.append(
      el('h3', 'Guardião da Floresta · Curadoria territorial soberana'),
      el('p', 'Aprovação de denúncias, delimitação de Terras Indígenas no mapa próprio do Etnias e cadastro de Povos.', 'adm-muted')
    );
    const openLink = el('a', 'Abrir Guardião público ↗', 'adm-btn is-primary');
    openLink.href = '/guardiao/';
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    hRow.append(hTxt, openLink);
    head.append(hRow);

    const kpis = el('div', undefined, 'adm-kpi-row');
    [
      ['🚨 Denúncias pendentes', st.denunciasPendentes || 0],
      ['✅ Denúncias públicas', st.denunciasPublicas || 0],
      ['🗺️ Terras Indígenas', st.terrasTotal || 0],
      ['🪶 Povos cadastrados', st.povosTotal || 0],
      ['📍 Pontos / Trilhas / Árvores', `${ga.pontosCount || 0} / ${ga.trilhasCount || 0} / ${ga.vegetacaoCount || 0}`]
    ].forEach(([lbl, val]) => {
      const tile = el('div', undefined, 'adm-kpi-tile');
      tile.append(el('strong', String(val), 'adm-kpi-num'), el('span', lbl, 'adm-kpi-lbl'));
      kpis.append(tile);
    });
    head.append(kpis);
    box.append(head);

    // Sub-navegação
    const nav = el('div', undefined, 'adm-filter-bar');
    [
      ['denuncias', `Denúncias (${(ga.denuncias || []).length})`],
      ['terras', `Terras Indígenas (${(ga.terras || []).length})`],
      ['povos', `Povos (${(ga.povos || []).length})`],
      ['auditoria', `Auditoria (${(ga.audit || []).length})`]
    ].forEach(([id, label]) => {
      nav.append(btn(label, () => { subTab = id; render(); }, subTab === id ? 'is-primary' : ''));
    });
    box.append(nav);

    // 1. DENÚNCIAS
    if (subTab === 'denuncias') {
      const list = ga.denuncias || [];
      const filters = el('div', undefined, 'adm-filter-bar');
      [
        ['pendente', `Pendentes (${list.filter(d => d.status === 'pendente').length})`],
        ['aprovado', `Aprovadas (${list.filter(d => d.status === 'aprovado').length})`],
        ['verificado', `Verificadas (${list.filter(d => d.status === 'verificado').length})`],
        ['rejeitado', `Rejeitadas (${list.filter(d => d.status === 'rejeitado').length})`],
        ['todas', `Todas (${list.length})`]
      ].forEach(([k, lbl]) => {
        filters.append(btn(lbl, () => { statusFilter = k; render(); }, statusFilter === k ? 'is-primary' : ''));
      });
      box.append(filters);

      const shown = statusFilter === 'todas' ? list : list.filter(d => d.status === statusFilter);
      if (!shown.length) {
        box.append(el('p', 'Nenhuma denúncia neste filtro.', 'adm-empty'));
      } else {
        shown.forEach(d => {
          const card = el('article', undefined, 'adm-alert');
          const top = el('div', undefined, 'adm-alert-head');
          const sm = STATUS_META[d.status] || { label: d.status, cls: 'is-muted' };
          top.append(
            pill(sm.label, sm.cls),
            el('strong', `${d.tipoEmoji || '⚠'} ${d.tipoLabel || d.tipo}`),
            el('small', `${d.data_ocorrencia || ''} · ${fmtDate(d.createdAt)}`, 'adm-muted')
          );
          card.append(top);
          card.append(el('p', d.descricao));
          if (d.cosmovisao) card.append(el('blockquote', `Cosmovisão: ${d.cosmovisao}`));
          card.append(el('p', `${d.comunidade || 'Comunidade não informada'} · ${d.anonimo ? 'Relato anônimo' : (d.autor_nome || 'Identificado')} · ${Number(d.latitude).toFixed(2)}, ${Number(d.longitude).toFixed(2)}`, 'adm-muted'));
          if (d.imagens?.length) {
            const gal = el('div', undefined, 'gf-photo-grid');
            d.imagens.forEach(src => {
              const a = el('a'); a.href = src; a.target = '_blank'; a.rel = 'noopener noreferrer';
              const im = el('img'); im.src = src; im.alt = 'Registro fotográfico da denúncia'; im.loading = 'lazy';
              a.append(im); gal.append(a);
            });
            card.append(gal);
          }
          if (d.moderacaoNota) card.append(el('p', `Nota da curadoria: ${d.moderacaoNota}`, 'adm-muted'));

          const actions = el('div', undefined, 'adm-actions');
          if (d.status !== 'aprovado') {
            actions.append(btn('Aprovar', () => act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'aprovado' }, 'Denúncia aprovada no mapa público.'), 'is-primary'));
          }
          if (d.status !== 'verificado') {
            actions.append(btn('Marcar verificada', () => act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'verificado' }, 'Denúncia marcada como verificada.')));
          }
          if (d.status !== 'rejeitado') {
            actions.append(btn('Rejeitar', async () => {
              const r = await ask({ title: 'Rejeitar denúncia', help: 'Informe o motivo para o registro de transparência.', confirm: 'Rejeitar', danger: true });
              if (r) act({ action: 'guardiao_admin_denuncia_status', id: d.id, status: 'rejeitado', reason: r.reason }, 'Denúncia rejeitada.');
            }, 'is-danger-ghost'));
          }
          actions.append(btn('Excluir', async () => {
            const r = await ask({ title: 'Excluir denúncia definitivamente', help: 'Esta ação remove a denúncia do banco e fica registrada na auditoria.', confirm: 'Excluir', danger: true });
            if (r) act({ action: 'guardiao_admin_denuncia_delete', id: d.id, reason: r.reason }, 'Denúncia excluída.');
          }, 'is-danger'));
          card.append(actions);
          box.append(card);
        });
      }
      return box;
    }

    // 2. TERRAS INDÍGENAS (com editor de polígonos no OpyGeoMap)
    if (subTab === 'terras') {
      const terras = ga.terras || [];
      const povos = ga.povos || [];
      const cur = editingTerra || {
        id: '', nome: '', povo: '', povo_id: '', status_demarcacao: 'demarcada', observacoes: '', coordenadas: []
      };

      const formCard = el('section', undefined, 'adm-card');
      const fHead = el('div', undefined, 'adm-card-head');
      fHead.append(el('h3', cur.id ? `Editando Terra Indígena: ${cur.nome}` : 'Nova Terra Indígena'));
      if (cur.id) fHead.append(btn('Cancelar edição', () => { editingTerra = null; render(); }));
      formCard.append(fHead);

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
      const fNome = mkField('Nome da Terra Indígena *', cur.nome, 'Ex.: TI Yanomami', true);
      const fPovo = mkField('Povo(s) *', cur.povo, 'Ex.: Yanomami, Ye\'kwana', true);

      const lPovoRef = el('label', 'Vincular povo cadastrado (opcional)');
      const sPovoRef = el('select');
      sPovoRef.append(new Option('Nenhum / livre', ''));
      povos.forEach(p => {
        const o = new Option(`${p.nome} (${p.regiao})`, p.id);
        if (cur.povo_id === p.id) o.selected = true;
        sPovoRef.append(o);
      });
      sPovoRef.onchange = () => {
        const match = povos.find(p => p.id === sPovoRef.value);
        if (match && !fPovo.inp.value.trim()) fPovo.inp.value = match.nome;
      };
      lPovoRef.append(sPovoRef);

      const lSt = el('label', 'Situação de demarcação');
      const sSt = el('select');
      [['demarcada', 'Demarcada (verde)'], ['homologada', 'Homologada (amarelo)'], ['nao_demarcada', 'Não demarcada (vermelho tracejado)']].forEach(([v, lbl]) => {
        const o = el('option', lbl); o.value = v; if ((cur.status_demarcacao || 'demarcada') === v) o.selected = true; sSt.append(o);
      });
      lSt.append(sSt);

      grid.append(fNome.l, fPovo.l, lPovoRef, lSt);
      form.append(grid);

      const lObs = el('label', 'Observações territoriais e históricas');
      const taObs = el('textarea'); taObs.rows = 2; taObs.maxLength = 1500; taObs.value = cur.observacoes || '';
      lObs.append(taObs);
      form.append(lObs);

      // Editor de polígono no mapa nativo
      let coords = Array.isArray(cur.coordenadas) ? cur.coordenadas.map(c => [Number(c[0]), Number(c[1])]) : [];
      const polyBox = el('div', undefined, 'gf-map-box');
      const polyInfo = el('p', `Clique no mapa para marcar os vértices do polígono (${coords.length} pontos; mínimo 3).`, 'adm-muted');
      const polyBar = el('div', undefined, 'adm-actions');
      const mapEl = el('div');
      mapEl.style.height = '380px';

      let polyMap = null;
      const syncInfo = () => {
        polyInfo.textContent = `Polígono atual: ${coords.length} vértice(s) (mínimo 3). Clique no mapa para adicionar pontos.`;
      };

      sSt.onchange = () => {
        const dm = DEMARC_META[sSt.value] || DEMARC_META.demarcada;
        polyMap?.setPolygon(coords, dm.color, dm.dashed);
      };

      polyBar.append(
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
          theme: 'territorial',
          polygonPts: coords,
          polygonColor: dm.color,
          polygonDashed: dm.dashed,
          onPolygonChange: next => {
            coords = next.slice();
            syncInfo();
          }
        });
        polyMap.setData({ terras: terras.filter(t => t.id !== cur.id) });
        if (coords.length >= 3) polyMap.fitCoords(coords, 1.8);
      }, 0);

      const submitBtn = el('button', cur.id ? 'Salvar alterações da Terra Indígena' : 'Cadastrar Terra Indígena', 'adm-btn is-primary');
      submitBtn.type = 'submit';
      form.append(submitBtn);

      form.onsubmit = async e => {
        e.preventDefault();
        if (coords.length < 3) { toast('Marque pelo menos 3 pontos no mapa para delimitar a Terra Indígena.', true); return; }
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
        await act(payload, cur.id ? 'Terra Indígena atualizada.' : 'Terra Indígena cadastrada.');
      };

      formCard.append(form);
      box.append(formCard);

      const listCard = el('section', undefined, 'adm-card');
      listCard.append(el('h3', `Terras Indígenas cadastradas (${terras.length})`));
      if (!terras.length) {
        listCard.append(el('p', 'Nenhuma Terra Indígena cadastrada.', 'adm-empty'));
      } else {
        listCard.append(table(
          ['Nome', 'Povo', 'Status', 'Observações', 'Vértices', 'Ações'],
          terras.map(t => {
            const stKey = t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada');
            const dm = DEMARC_META[stKey] || { label: stKey, cls: '' };
            const acts = el('div', undefined, 'adm-actions');
            acts.append(
              btn('Editar', () => { editingTerra = t; render(); }),
              btn('Excluir', async () => {
                const r = await ask({ title: `Excluir ${t.nome}`, help: 'Remove a Terra Indígena do mapa territorial.', confirm: 'Excluir', danger: true });
                if (r) {
                  if (editingTerra?.id === t.id) editingTerra = null;
                  act({ action: 'guardiao_admin_terra_delete', id: t.id, reason: r.reason }, 'Terra Indígena excluída.');
                }
              }, 'is-danger-ghost')
            );
            return [
              el('strong', t.nome),
              t.povo || '—',
              pill(dm.label, dm.cls),
              t.observacoes ? (t.observacoes.length > 70 ? t.observacoes.slice(0, 70) + '…' : t.observacoes) : '—',
              String((t.coordenadas || []).length),
              acts
            ];
          })
        ));
      }
      box.append(listCard);
      return box;
    }

    // 3. POVOS INDÍGENAS
    if (subTab === 'povos') {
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

    // 4. AUDITORIA
    const audit = ga.audit || [];
    const card = el('section', undefined, 'adm-card');
    card.append(el('h3', `Registro de transparência do Guardião (${audit.length})`));
    if (!audit.length) {
      card.append(el('p', 'Nenhuma ação administrativa registrada ainda.', 'adm-empty'));
    } else {
      card.append(table(
        ['Data', 'Responsável', 'Ação', 'Alvo', 'Motivo'],
        audit.map(a => [fmtDate(a.at), a.byName || 'Equipe', a.action, a.target || '—', a.reason || '—'])
      ));
    }
    box.append(card);
    return box;
  };
})();
