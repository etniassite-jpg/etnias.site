(() => {
  'use strict';

  let subTab = 'denuncias';
  let statusFilter = 'pendente';
  let editingTerra = null;
  let editingPovo = null;
  let editingGestor = null;
  let editingOrg = null;
  let editingDenunciaId = '';
  let orgCatFilter = '';
  let orgUfFilter = '';
  let orgStatusFilter = '';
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
    const canManageOrgs = !!ga.canManageOrgs;
    const perms = roleInfo.permissoes || {};

    const box = el('div', undefined, 'adm-guardiao');
    const st = ga.stats || {};

    const openEditForm = (card, d) => {
      const form = el('form', undefined, 'gf-admin-edit-form');
      form.append(el('h4', '✏️ Editar denúncia e anexar imagens/vídeo'));

      const g1 = el('div', undefined, 'gf-admin-edit-grid');
      const lTipo = el('label', 'Tipo da ocorrência');
      const sTipo = el('select');
      DENUNCIA_CATS.forEach(([v, lbl]) => {
        const o = new Option(lbl, v);
        if ((d.tipo || d.classificacao) === v) o.selected = true;
        sTipo.append(o);
      });
      lTipo.append(sTipo);

      const lData = el('label', 'Data da ocorrência');
      const iData = el('input');
      iData.type = 'date';
      iData.value = d.data_ocorrencia || '';
      lData.append(iData);

      const lCom = el('label', 'Comunidade / Local');
      const iCom = el('input');
      iCom.maxLength = 160;
      iCom.value = d.comunidade || '';
      iCom.placeholder = 'Ex.: Aldeia, município ou rio';
      lCom.append(iCom);

      const lCoords = el('label', 'Coordenadas (Latitude / Longitude)');
      const cRow = el('div', undefined, 'gf-admin-edit-coords');
      const iLat = el('input'); iLat.type = 'number'; iLat.step = 'any'; iLat.placeholder = 'Latitude'; iLat.value = d.latitude ?? '';
      const iLng = el('input'); iLng.type = 'number'; iLng.step = 'any'; iLng.placeholder = 'Longitude'; iLng.value = d.longitude ?? '';
      cRow.append(iLat, iLng);
      lCoords.append(cRow);
      g1.append(lTipo, lData, lCom, lCoords);

      const lDesc = el('label', 'Descrição da ocorrência');
      const tDesc = el('textarea');
      tDesc.rows = 3; tDesc.maxLength = 4000; tDesc.required = true;
      tDesc.value = d.descricao || '';
      lDesc.append(tDesc);

      const lCosmo = el('label', 'Cosmovisão / Contexto territorial (opcional)');
      const tCosmo = el('textarea');
      tCosmo.rows = 2; tCosmo.maxLength = 2000;
      tCosmo.value = d.cosmovisao || '';
      lCosmo.append(tCosmo);

      const imgSec = el('div', undefined, 'gf-admin-edit-media');
      imgSec.append(el('strong', '📷 Imagens da denúncia (até 6)'));
      const existingImgs = (d.imagens || []).map(url => {
        const m = String(url).match(/[?&]id=([^&]+)/);
        return { url, id: m ? decodeURIComponent(m[1]) : '' };
      });
      const removedImageIds = new Set();
      let newImages = [];

      const imgList = el('div', undefined, 'gf-admin-edit-thumbs');
      const paintImgs = () => {
        imgList.replaceChildren();
        existingImgs.forEach(item => {
          if (item.id && removedImageIds.has(item.id)) return;
          const w = el('div', undefined, 'gf-admin-thumb-item');
          const im = el('img'); im.src = item.url; im.alt = 'Foto atual';
          const rm = el('button', '✕', 'gf-thumb-rm');
          rm.type = 'button'; rm.title = 'Remover imagem';
          rm.onclick = () => { if (item.id) removedImageIds.add(item.id); paintImgs(); };
          w.append(im, rm);
          imgList.append(w);
        });
        newImages.forEach((imObj, idx) => {
          const w = el('div', undefined, 'gf-admin-thumb-item');
          const im = el('img'); im.src = imObj.data; im.alt = imObj.name;
          const rm = el('button', '✕', 'gf-thumb-rm');
          rm.type = 'button'; rm.title = 'Remover nova imagem';
          rm.onclick = () => { newImages.splice(idx, 1); paintImgs(); };
          w.append(im, rm);
          imgList.append(w);
        });
        if (!imgList.childNodes.length) imgList.append(el('small', 'Nenhuma imagem anexada ainda.', 'adm-muted'));
      };

      const fInp = el('input');
      fInp.type = 'file'; fInp.accept = 'image/*'; fInp.multiple = true; fInp.hidden = true;
      const addImgBtn = el('button', '📷 Subir imagens', 'adm-btn');
      addImgBtn.type = 'button';
      addImgBtn.onclick = () => fInp.click();
      fInp.onchange = async () => {
        const files = Array.from(fInp.files || []);
        fInp.value = '';
        const kept = existingImgs.filter(x => !removedImageIds.has(x.id)).length;
        const room = Math.max(0, 6 - kept - newImages.length);
        for (const f of files.slice(0, room)) {
          if (!/^image\//i.test(f.type)) continue;
          const dataUrl = await new Promise(ok => {
            const r = new FileReader();
            r.onload = () => ok(String(r.result || ''));
            r.readAsDataURL(f);
          });
          if (dataUrl) newImages.push({ name: f.name, data: dataUrl });
        }
        paintImgs();
      };
      paintImgs();
      imgSec.append(imgList, addImgBtn, fInp);

      let uploadedVideoId = '';
      let videoUploading = false;
      let removeVideo = false;
      const vidSec = el('div', undefined, 'gf-vid-box');
      const vidHead = el('div', undefined, 'gf-vid-head');
      const vidInp = el('input'); vidInp.type = 'file'; vidInp.accept = 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp'; vidInp.hidden = true;
      const vidBtn = el('button', d.video ? '🎬 Trocar vídeo (otimizado)' : '🎬 Subir vídeo (otimizado)', 'gf-vid-btn');
      vidBtn.type = 'button';
      const vidStatus = el('small', '⚡ O Etnias carrega e reduz automaticamente a qualidade do vídeo para economizar espaço.', 'gf-vid-note');
      const vidProg = el('progress', undefined, 'gf-vid-prog'); vidProg.max = 100; vidProg.value = 0; vidProg.hidden = true;
      vidHead.append(vidBtn, vidInp);
      if (d.video) {
        const rmVidBtn = el('button', '✕ Remover vídeo atual', 'adm-btn is-danger-ghost');
        rmVidBtn.type = 'button';
        rmVidBtn.onclick = () => { removeVideo = true; uploadedVideoId = ''; rmVidBtn.remove(); vidStatus.textContent = 'Vídeo atual marcado para remoção ao salvar.'; };
        vidHead.append(rmVidBtn);
      }
      vidBtn.onclick = () => {
        if (videoUploading) return;
        if (!window.OpyUploader?.uploadFile) { toast('Uploader de vídeo indisponível.', true); return; }
        vidInp.click();
      };
      vidInp.onchange = async () => {
        const file = vidInp.files?.[0];
        vidInp.value = '';
        if (!file) return;
        videoUploading = true; vidBtn.disabled = true; vidProg.hidden = false; vidProg.value = 5;
        vidStatus.textContent = 'Carregando e otimizando vídeo no Etnias…';
        try {
          const res = await window.OpyUploader.uploadFile(file, {
            kind: 'video', context: 'guardiao', waitForReady: true,
            onProgress: p => {
              vidProg.value = Math.max(0, Math.min(100, Number(p?.percent) || 0));
              vidStatus.textContent = p?.label || `Enviando vídeo… ${vidProg.value}%`;
            }
          });
          uploadedVideoId = res?.mediaId || '';
          removeVideo = false;
          vidStatus.textContent = `✓ Vídeo otimizado pronto para salvar (${file.name})`;
        } catch (err) {
          toast(err?.message || 'Erro ao enviar vídeo.', true);
          vidStatus.textContent = 'Erro ao otimizar vídeo. Tente novamente.';
        } finally {
          videoUploading = false; vidBtn.disabled = false; vidProg.hidden = true;
        }
      };
      vidSec.append(vidHead, vidStatus, vidProg);

      const foot = el('div', undefined, 'adm-actions');
      const saveBtn = el('button', '💾 Salvar alterações', 'adm-btn is-primary');
      saveBtn.type = 'submit';
      const cancelBtn = el('button', 'Cancelar', 'adm-btn');
      cancelBtn.type = 'button';
      cancelBtn.onclick = () => { editingDenunciaId = ''; render(); };
      foot.append(saveBtn, cancelBtn);

      form.append(g1, lDesc, lCosmo, imgSec, vidSec, foot);
      form.onsubmit = async ev => {
        ev.preventDefault();
        if (videoUploading) { toast('Aguarde o vídeo terminar de otimizar.', true); return; }
        saveBtn.disabled = true;
        saveBtn.textContent = 'Salvando…';
        try {
          await act({
            action: 'guardiao_admin_denuncia_edit',
            id: d.id,
            tipo: sTipo.value,
            data_ocorrencia: iData.value,
            comunidade: iCom.value.trim(),
            latitude: iLat.value,
            longitude: iLng.value,
            descricao: tDesc.value.trim(),
            cosmovisao: tCosmo.value.trim(),
            ...(newImages.length ? { images: newImages } : {}),
            ...(removedImageIds.size ? { removeImageIds: [...removedImageIds] } : {}),
            ...(uploadedVideoId ? { uploadedVideoId } : {}),
            ...(removeVideo ? { removeVideo: true } : {})
          }, 'Denúncia atualizada com sucesso!');
          editingDenunciaId = '';
        } catch {
          saveBtn.disabled = false;
          saveBtn.textContent = '💾 Salvar alterações';
        }
      };
      card.append(form);
    };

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
      ...(canManageOrgs ? [['organizacoes', `Comunidades & Organizações (${(ga.organizacoes || []).length})`]] : []),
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
      // Ferramentas exclusivas do Painel Admin (Admin Geral e Lideranças): Boletim (PDF) + Busca automatizada de focos
      const canBoletimAdmin = isGeneral || (roleInfo.isActive && roleInfo.role === 'lideranca');
      if (canBoletimAdmin) {
        const bolBtn = btn('Boletim (PDF)', async () => {
          bolBtn.disabled = true;
          const orig = bolBtn.textContent;
          bolBtn.textContent = 'Preparando…';
          try {
            let allDens = [];
            let pg = 1, guard = 0;
            while (guard < 25) {
              guard++;
              const r = await fetch(`/api/community?view=guardiao_admin&todasDenunciasPagina=${pg}&todasDenunciasPorPagina=100&todasDenunciasStatus=todas`, { credentials: 'same-origin', cache: 'no-store' });
              const j = await r.json().catch(() => ({}));
              const chunk = j.guardiaoAdmin?.denuncias || [];
              allDens = allDens.concat(chunk);
              if (!j.guardiaoAdmin?.paginacao?.allDenuncias?.hasMore || !chunk.length) break;
              pg++;
            }
            window.OpyGuardiaoBoletim?.open?.(allDens.length ? allDens : (ga.denuncias || []), {
              terras: ga.allTerras || ga.terras || [],
              roleInfo
            });
          } finally {
            bolBtn.disabled = false;
            bolBtn.textContent = orig;
          }
        }, 'is-primary');

        const searchFireBtn = btn('Captar denúncias', () => {
          const old = document.getElementById('adm-sat-fire-dlg');
          if (old) old.remove();
          const dlg = document.createElement('dialog');
          dlg.id = 'adm-sat-fire-dlg';
          dlg.className = 'gf-boletim-dlg';
          dlg.setAttribute('aria-label', 'Captação automatizada de denúncias ambientais');
          const bar = el('header', undefined, 'gf-boletim-bar');
          bar.append(el('strong', 'Captação automatizada de denúncias'));
          const closeB = btn('Fechar', () => { dlg.close(); dlg.remove(); });
          bar.append(closeB);

          const body = el('div', undefined, 'adm-sat-body');
          const ctrlRow = el('div', undefined, 'gf-boletim-controls');
          const tSel = el('select');
          tSel.setAttribute('aria-label', 'Terra demarcada');
          const terrasList = isGeneral ? (ga.allTerras || ga.terras || []) : (ga.terras || []);
          if (isGeneral) tSel.append(new Option('Todas / escolher por UF', ''));
          terrasList.forEach(t => tSel.append(new Option(`Terra: ${t.nome}`, t.id)));

          let ufSel = null, muniInp = null;
          if (isGeneral) {
            ufSel = el('select');
            ufSel.setAttribute('aria-label', 'Estado (UF)');
            ['', 'PA', 'AP', 'AM', 'MT', 'MA', 'RO', 'RR', 'TO', 'AC', 'SP', 'MG', 'BA', 'GO', 'MS'].forEach(u =>
              ufSel.append(new Option(u ? `UF: ${u}` : 'UF (automático)', u))
            );
            muniInp = el('input');
            muniInp.type = 'search';
            muniInp.placeholder = 'Município (opcional)…';
            muniInp.className = 'adm-sat-input';
          }
          const diasSel = el('select');
          diasSel.setAttribute('aria-label', 'Período');
          [[1, 'Hoje (24h)'], [3, 'Últimos 3 dias'], [7, 'Últimos 7 dias']].forEach(([v, l]) => diasSel.append(new Option(l, String(v))));
          diasSel.value = '3';

          let lastItems = [];
          const outBox = el('div', undefined, 'adm-sat-out');
          outBox.append(el('p', 'Escolha a terra demarcada ou região e clique em Pesquisar para buscar focos ativos automaticamente.', 'set-desc'));

          const runBtn = btn('Pesquisar agora', async () => {
            runBtn.disabled = true;
            runBtn.textContent = 'Pesquisando…';
            outBox.replaceChildren(el('p', 'Consultando monitoramento orbital…', 'set-desc'));
            try {
              const r = await fetch('/api/community', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'guardiao_satelite_buscar',
                  terraId: tSel.value,
                  uf: ufSel ? ufSel.value : '',
                  municipio: muniInp ? muniInp.value.trim() : '',
                  dias: Number(diasSel.value) || 3
                })
              });
              const j = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(j.error || 'Falha na pesquisa automatizada.');
              lastItems = j.itens || [];
              outBox.replaceChildren();
              if (!lastItems.length) {
                outBox.append(el('p', 'Nenhum foco de incêndio encontrado para este recorte no período selecionado.', 'set-desc'));
                return;
              }
              const topBar = el('div', undefined, 'gf-boletim-controls');
              topBar.append(el('strong', `${lastItems.length} ocorrência(s) encontrada(s)`));
              const impBtn = btn(`Importar ${lastItems.length} para o Mapa`, async () => {
                impBtn.disabled = true;
                impBtn.textContent = 'Importando…';
                try {
                  const r2 = await fetch('/api/community', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'guardiao_satelite_importar', itens: lastItems })
                  });
                  const j2 = await r2.json().catch(() => ({}));
                  if (!r2.ok) throw new Error(j2.error || 'Erro ao importar.');
                  toast(`${j2.added || 0} foco(s) adicionado(s) ao mapa (${j2.skipped || 0} já existentes).`);
                  dlg.close(); dlg.remove();
                  stSel.onchange();
                } catch (e2) { toast(e2.message, true); impBtn.disabled = false; impBtn.textContent = `Importar ${lastItems.length} para o Mapa`; }
              }, 'is-primary');
              topBar.append(impBtn);
              outBox.append(topBar);
              const ul = el('div', undefined, 'adm-sat-list');
              lastItems.slice(0, 30).forEach(it => {
                const row = el('div', undefined, 'adm-sat-item');
                const meta = [it.data_ocorrencia, it.areaKm2 > 0 ? `${it.areaKm2} km²` : '', it.focos > 1 ? `${it.focos} focos` : '', it.frp > 0 ? `${it.frp} MW` : '', `${it.latitude}, ${it.longitude}`].filter(Boolean).join(' · ');
                row.append(el('strong', it.comunidade || it.municipio || 'Território monitorado'), el('small', meta, 'set-desc'));
                ul.append(row);
              });
              outBox.append(ul);
            } catch (e) {
              outBox.replaceChildren(el('p', e.message, 'set-desc'));
            } finally {
              runBtn.disabled = false;
              runBtn.textContent = 'Pesquisar agora';
            }
          }, 'is-primary');

          ctrlRow.append(tSel);
          if (ufSel) ctrlRow.append(ufSel);
          if (muniInp) ctrlRow.append(muniInp);
          ctrlRow.append(diasSel, runBtn);
          body.append(ctrlRow, outBox);
          dlg.append(bar, body);
          document.body.append(dlg);
          dlg.showModal();
        });

        filters.append(bolBtn, searchFireBtn);
      }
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
              el('span', '🔒 Evidências protegidas (relato, fotos, vídeo, áudio e coordenadas ocultos até abertura)'),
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
              aud.className = 'gf-den-audio-player';
              card.append(aud);
            }
            if (d.video) {
              const vid = document.createElement('video');
              vid.controls = true; vid.playsInline = true; vid.preload = 'none'; vid.src = d.video;
              vid.className = 'gf-vid-player';
              card.append(vid);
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
          if (isGeneral || roleInfo.role === 'lideranca' || perms.analisarDenuncia !== false) {
            actions.append(btn(editingDenunciaId === d.id ? '✕ Fechar edição' : '✏️ Editar', () => {
              editingDenunciaId = editingDenunciaId === d.id ? '' : d.id;
              revealedIds.add(d.id);
              render();
            }));
          }
          if (isGeneral) {
            actions.append(btn('Excluir', async () => {
              const r = await ask({ title: 'Excluir denúncia definitivamente', help: 'Esta ação remove a denúncia do banco e fica registrada na auditoria.', confirm: 'Excluir', danger: true });
              if (r) act({ action: 'guardiao_admin_denuncia_delete', id: d.id, reason: r.reason }, 'Denúncia excluída.');
            }, 'is-danger'));
          }
          card.append(actions);
          if (editingDenunciaId === d.id) openEditForm(card, d);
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

      // Card: Convidar Liderança pelo WhatsApp (envia PDF + texto + link de retorno para o WhatsApp do Admin)
      const invCard = el('section', undefined, 'adm-card');
      const invHead = el('div', undefined, 'adm-card-head');
      invHead.append(el('h3', '📲 Convidar Liderança para Cadastro (WhatsApp + PDF)'));
      invCard.append(
        invHead,
        el('p', 'Informe o WhatsApp da liderança, escolha o PDF oficial e clique em Enviar. O convite vai com o PDF e um link pronto para a liderança devolver os dados direto no seu WhatsApp para você cadastrar aqui.', 'adm-muted')
      );
      const invForm = el('form', undefined, 'gf-form');
      const invGrid = el('div', undefined, 'gf-form-grid');

      const lInvPhone = el('label', 'WhatsApp da liderança (com DDD) *');
      const iInvPhone = el('input');
      iInvPhone.type = 'tel'; iInvPhone.required = true; iInvPhone.placeholder = 'Ex.: (91) 98888-7777';
      lInvPhone.append(iInvPhone);

      const lInvNome = el('label', 'Nome da liderança (opcional)');
      const iInvNome = el('input');
      iInvNome.type = 'text'; iInvNome.maxLength = 80; iInvNome.placeholder = 'Ex.: Cacique Aruã';
      lInvNome.append(iInvNome);

      const lInvTerr = el('label', 'Povo / Território / Comunidade (opcional)');
      const iInvTerr = el('input');
      iInvTerr.type = 'text'; iInvTerr.maxLength = 100; iInvTerr.placeholder = 'Ex.: TI Turiwara';
      lInvTerr.append(iInvTerr);

      const lInvPdf = el('label', 'Material em PDF enviado no convite');
      const sInvPdf = el('select');
      [
        ['guia', 'Guia Passo a Passo para Lideranças (PDF)'],
        ['apresentacao', 'Apresentação Institucional do Guardião (PDF)'],
        ['abas', 'Mapa Completo de Abas e Botões (PDF)'],
        ['todos', 'Enviar os 3 PDFs oficiais']
      ].forEach(([v, t]) => sInvPdf.append(new Option(t, v)));
      lInvPdf.append(sInvPdf);

      const lInvReply = el('label', 'Seu WhatsApp para receber os dados de volta *');
      const iInvReply = el('input');
      iInvReply.type = 'tel'; iInvReply.required = true;
      iInvReply.value = ga.adminWhatsappDefault || '+5511993252751';
      iInvReply.placeholder = 'Ex.: +55 (11) 99325-2751';
      lInvReply.append(iInvReply);

      invGrid.append(lInvPhone, lInvNome, lInvTerr, lInvPdf, lInvReply);

      const lInvDesc = el('label', 'Descrição em texto do convite (editável)');
      const tInvDesc = el('textarea');
      tInvDesc.rows = 3; tInvDesc.maxLength = 1200;
      tInvDesc.value = 'Você está sendo convidado(a) para atuar como Liderança no Guardião da Floresta do Etnias.site, com acesso ao painel exclusivo do seu território, alertas imediatos no WhatsApp e autonomia para proteger sua comunidade.';
      lInvDesc.append(tInvDesc);

      const invResultSlot = el('div');
      const invActions = el('div', undefined, 'adm-actions');
      const invSendBtn = el('button', '📲 Enviar convite no WhatsApp', 'adm-btn is-primary');
      invSendBtn.type = 'submit';
      invActions.append(invSendBtn);

      invForm.append(invGrid, lInvDesc, invActions, invResultSlot);
      invForm.onsubmit = async e => {
        e.preventDefault();
        invSendBtn.disabled = true;
        invResultSlot.replaceChildren();
        try {
          const res = await fetch('/api/community?view=admin', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'guardiao_admin_convite_lideranca',
              phone: iInvPhone.value.trim(),
              nome: iInvNome.value.trim(),
              territorio: iInvTerr.value.trim(),
              pdfKey: sInvPdf.value,
              replyWhatsapp: iInvReply.value.trim(),
              descricao: tInvDesc.value.trim()
            })
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'Não foi possível enviar o convite.');
          const ir = j.inviteResult || {};
          const box = el('div', undefined, 'adm-card');
          box.style.marginTop = '10px';
          box.append(
            el('strong', ir.sentViaServer
              ? '✅ Convite + PDF enviados automaticamente para o WhatsApp da liderança!'
              : '📲 Convite pronto! Clique abaixo para abrir e enviar pelo seu WhatsApp:')
          );
          if (ir.sentViaServer) {
            box.append(el('p', 'Quando a liderança clicar no link de retorno, os dados preenchidos chegarão direto no WhatsApp informado.', 'adm-muted'));
          } else {
            box.append(el('p', 'O WhatsApp automático do servidor não respondeu neste momento — use o botão abaixo para enviar em 1 clique pelo seu WhatsApp com o PDF e a ficha de retorno já preenchidos.', 'adm-muted'));
          }
          const row = el('div', undefined, 'adm-actions');
          if (ir.waMeUrl) {
            const a = el('a', 'Abrir no WhatsApp (wa.me) ↗', 'adm-btn is-primary');
            a.href = ir.waMeUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
            row.append(a);
          }
          if (ir.message) {
            row.append(btn('Copiar texto + link do PDF', async () => {
              try { await navigator.clipboard.writeText(ir.message); toast('Texto do convite copiado!'); }
              catch { window.prompt('Copie o convite:', ir.message); }
            }));
          }
          box.append(row);
          invResultSlot.replaceChildren(box);
          toast(ir.sentViaServer ? 'Convite enviado no WhatsApp da liderança!' : 'Convite gerado com sucesso!');
        } catch (err) {
          toast(err.message || 'Erro ao enviar convite.', true);
        } finally {
          invSendBtn.disabled = false;
        }
      };
      invCard.append(invForm);

      if ((ga.convites || []).length) {
        const recent = el('div');
        recent.style.marginTop = '10px';
        recent.append(el('h4', `Convites recentes (${ga.convites.length})`));
        const ul = el('ul', undefined, 'pf-facts');
        ga.convites.slice(0, 8).forEach(c => {
          const li = el('li');
          li.append(el('span', `${fmtDate(c.createdAt)} · ${c.nome} (${c.phone})${c.territorio ? ` · ${c.territorio}` : ''} · ${c.pdfLabel} `));
          if (c.waMeUrl) {
            const a = el('a', 'Reabrir WhatsApp ↗', 'preview-text-link');
            a.href = c.waMeUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
            li.append(a);
          }
          ul.append(li);
        });
        recent.append(ul);
        invCard.append(recent);
      }
      box.append(invCard);

      const formCard = el('section', undefined, 'adm-card');
      const fHead = el('div', undefined, 'adm-card-head');
      fHead.append(el('h3', cur.id
        ? `Editando ${cur.funcao === 'lideranca' ? 'Liderança' : 'Moderador'}: ${cur.nomeCompleto}`
        : (isGeneral ? 'Cadastrar Liderança ou Moderador Territorial' : 'Cadastrar Moderador do Seu Povo')));
      if (cur.id) fHead.append(btn('Cancelar edição', () => { editingGestor = null; render(); }));
      formCard.append(fHead);

      const form = el('form', undefined, 'gf-form');
      const grid = el('div', undefined, 'gf-form-grid');

      const lUser = el('label', 'Usuário vinculado ao Etnias (busque por nome ou @usuário) *');
      const iUser = el('input');
      iUser.type = 'text';
      iUser.required = true;
      iUser.autocomplete = 'off';
      iUser.placeholder = 'Digite nome ou @usuário para buscar…';
      iUser.value = cur.username ? `@${cur.username}` : (cur.userId || '');
      const sugList = el('div');
      sugList.style.cssText = 'display:none;max-height:180px;overflow:auto;border:1px solid var(--color-border-subtle,#d7dfd9);border-radius:10px;background:var(--color-surface,#fff);margin-top:4px;padding:4px';
      lUser.append(iUser, sugList);

      const lNome = el('label', 'Nome completo *');
      const iNome = el('input');
      iNome.type = 'text';
      iNome.required = true;
      iNome.value = cur.nomeCompleto || '';
      iNome.placeholder = 'Nome da liderança ou moderador';
      lNome.append(iNome);

      const paintUserSuggestions = () => {
        const raw = iUser.value.trim();
        const q = raw.replace(/^@/, '').toLowerCase();
        if (!q || q.length < 2) { sugList.style.display = 'none'; sugList.replaceChildren(); return; }
        const hits = [];
        for (let i = 0; i < accounts.length && hits.length < 25; i++) {
          const a = accounts[i];
          const u = (a.username || '').toLowerCase();
          const n = (a.name || '').toLowerCase();
          if (u.includes(q) || n.includes(q) || a.id === raw) hits.push(a);
        }
        sugList.replaceChildren();
        if (!hits.length) { sugList.style.display = 'none'; return; }
        hits.forEach(a => {
          const b = el('button', `${a.name || 'Sem nome'} (${a.username ? '@' + a.username : a.id})${a.povo ? ' · ' + a.povo : ''}`, 'adm-btn');
          b.type = 'button';
          b.style.cssText = 'display:block;width:100%;text-align:left;margin:2px 0;padding:6px 10px;font-size:13px';
          b.onclick = () => {
            iUser.value = a.username ? `@${a.username}` : a.id;
            if (!iNome.value.trim() || iNome.dataset.autoFilled === '1') {
              iNome.value = a.name || '';
              iNome.dataset.autoFilled = '1';
            }
            sugList.style.display = 'none';
          };
          sugList.append(b);
        });
        sugList.style.display = 'block';
      };
      iUser.oninput = paintUserSuggestions;
      iUser.onchange = () => {
        const q = iUser.value.trim().replace(/^@/, '').toLowerCase();
        const match = accounts.find(a => (a.username || '').toLowerCase() === q || a.id === iUser.value.trim());
        if (match && !iNome.value.trim()) iNome.value = match.name || '';
      };

      const funcoesCatalogo = ga.funcoesCatalogo || [
        { id: 'lideranca', label: 'Liderança do Povo ou Comunidade' },
        { id: 'coordenador_territorial', label: 'Coordenador Territorial' },
        { id: 'moderador_territorial', label: 'Moderador Territorial' },
        { id: 'moderador_denuncias', label: 'Moderador de Denúncias' },
        { id: 'agente_ambiental', label: 'Agente Ambiental' },
        { id: 'agente_demarcacao', label: 'Agente de Demarcação' },
        { id: 'observador_territorial', label: 'Observador Territorial' },
        { id: 'auditor', label: 'Auditor' },
      ];
      const allowedFuncs = isGeneral
        ? funcoesCatalogo
        : funcoesCatalogo.filter(f => !['admin_geral', 'lideranca', 'auditor'].includes(f.id));

      const lFunc = el('label', 'Função principal *');
      const sFunc = el('select');
      allowedFuncs.forEach(f => sFunc.append(new Option(f.label, f.id)));
      const curFuncVal = cur.funcao === 'moderador' ? 'moderador_territorial' : (cur.funcao || (isGeneral ? 'lideranca' : 'moderador_territorial'));
      sFunc.value = allowedFuncs.some(f => f.id === curFuncVal) ? curFuncVal : allowedFuncs[0].id;
      lFunc.append(sFunc);

      const lPovo = el('label', 'Povo indígena (opcional se vinculado a comunidade/org)');
      const sPovo = el('select');
      if (isGeneral) sPovo.append(new Option('— Nenhum povo específico —', ''));
      povos.forEach(p => {
        const o = new Option(`${p.nome} (${p.regiao})`, p.id);
        if (cur.povoId === p.id) o.selected = true;
        sPovo.append(o);
      });
      if (!isGeneral) sPovo.disabled = true;
      lPovo.append(sPovo);

      const orgsList = ga.organizacoes || [];
      const lOrg = el('label', 'Comunidade ou Organização vinculada');
      const sOrg = el('select');
      sOrg.append(new Option('— Nenhuma organização específica —', ''));
      orgsList.forEach(o => {
        const opt = new Option(`${o.nome} (${o.uf || o.categoria})`, o.id);
        if (cur.organizacaoId === o.id) opt.selected = true;
        sOrg.append(opt);
      });
      lOrg.append(sOrg);

      const lArea = el('label', 'Área de responsabilidade');
      const iArea = el('input');
      iArea.type = 'text';
      iArea.maxLength = 160;
      iArea.value = cur.areaResponsabilidade || '';
      iArea.placeholder = 'Ex.: Aldeia X, Ilha do Marajó, Setor Norte…';
      lArea.append(iArea);

      const lSt = el('label', 'Status da autorização');
      const sSt = el('select');
      [['ativo', 'Ativo'], ['suspenso', 'Suspenso'], ['revogado', 'Revogado']].forEach(([v, lbl]) => {
        const o = new Option(lbl, v);
        if ((cur.status || 'ativo') === v) o.selected = true;
        sSt.append(o);
      });
      lSt.append(sSt);

      grid.append(lUser, lNome, lFunc, lPovo, lOrg, lArea, lSt);
      form.append(grid);

      // Múltiplas funções (opcional — §6)
      const extraFuncsSet = new Set(Array.isArray(cur.funcoes) ? cur.funcoes : []);
      const extraFuncBox = el('div', undefined, 'gf-form-section');
      extraFuncBox.append(el('strong', 'Funções adicionais autorizadas (opcional)'));
      const extraFuncRow = el('div', undefined, 'adm-filter-bar');
      allowedFuncs.forEach(f => {
        const lbl = el('label', undefined, 'adm-check');
        const cb = el('input'); cb.type = 'checkbox'; cb.checked = extraFuncsSet.has(f.id);
        cb.onchange = () => { if (cb.checked) extraFuncsSet.add(f.id); else extraFuncsSet.delete(f.id); };
        lbl.append(cb, el('span', f.label));
        extraFuncRow.append(lbl);
      });
      extraFuncBox.append(extraFuncRow);
      form.append(extraFuncBox);

      // Territórios autorizados do povo / atuação territorial
      const terrBox = el('div', undefined, 'gf-form-section');
      terrBox.append(el('strong', 'Territórios de atuação autorizados (deixe todos desmarcados para todo o povo)'));
      const terrSearch = el('input');
      terrSearch.type = 'search';
      terrSearch.placeholder = 'Buscar território por nome ou povo…';
      terrSearch.style.cssText = 'max-width:340px;margin:6px 0 8px;display:block';
      const terrList = el('div', undefined, 'adm-filter-bar');
      terrList.style.cssText = 'max-height:220px;overflow:auto;padding:4px 0';
      const selectedTerrIds = new Set(cur.territoriosIds || []);
      const normStr = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      const renderTerrChecks = () => {
        terrList.replaceChildren();
        const pid = sPovo.value;
        const pObj = povos.find(p => p.id === pid);
        const pNorm = pObj ? normStr(pObj.nome) : '';
        const q = normStr(terrSearch.value);
        const matchesPovo = t => Boolean((pid && t.povo_id === pid) || (pNorm && normStr(t.povo) === pNorm));
        let avail = isGeneral
          ? terrasAll.slice().sort((a, b) => {
            const am = matchesPovo(a) ? 0 : 1;
            const bm = matchesPovo(b) ? 0 : 1;
            if (am !== bm) return am - bm;
            return (b.createdAt || 0) - (a.createdAt || 0) || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
          })
          : terrasAll.filter(t => matchesPovo(t) || selectedTerrIds.has(t.id));
        if (q) {
          avail = avail.filter(t => normStr(t.nome).includes(q) || normStr(t.povo).includes(q));
        }
        if (!avail.length) {
          terrList.append(el('span', q ? 'Nenhum território encontrado para esta busca.' : 'Nenhum território cadastrado ainda.', 'adm-muted'));
          return;
        }
        avail.forEach(t => {
          const lbl = el('label', undefined, 'adm-check');
          const cb = el('input');
          cb.type = 'checkbox';
          cb.checked = selectedTerrIds.has(t.id);
          cb.onchange = () => { if (cb.checked) selectedTerrIds.add(t.id); else selectedTerrIds.delete(t.id); };
          const tagPovo = t.povo ? ` (${t.povo})` : '';
          lbl.append(cb, el('span', `${t.nome}${isGeneral ? tagPovo : ''}`));
          terrList.append(lbl);
        });
      };
      sPovo.onchange = () => { if (!isGeneral) selectedTerrIds.clear(); renderTerrChecks(); };
      terrSearch.oninput = renderTerrChecks;
      renderTerrChecks();
      terrBox.append(terrSearch, terrList);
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
      const pDem = mkCheck('🗺️ Pode demarcar e editar territórios', cp.demarcacaoPropria === true || (cur.funcao === 'lideranca' && cp.demarcacaoPropria !== false));
      const pAmb = mkCheck('🌿 Pode registrar dados ambientais (queimadas, fauna e flora)', cp.registrarQueimadas === true || cp.cadastrarFauna === true);
      const pAud = mkCheck('📋 Pode consultar auditoria', cp.consultarAuditoria === true);
      permRow.append(pVer.lbl, pRej.lbl, pInfo.lbl, pAna.lbl, pEnc.lbl, pDem.lbl, pAmb.lbl, pAud.lbl);
      permBox.append(permRow);
      form.append(permBox);

      // Alertas territoriais por E-mail e WhatsApp (administradores, lideranças e operadores)
      const alertBox = el('div', undefined, 'gf-form-section');
      alertBox.append(
        el('strong', '🔔 Alertas de Denúncias no Território (E-mail e WhatsApp)'),
        el('small', 'Quando sair uma denúncia na região vinculada, esta pessoa receberá um aviso automático por e-mail e/ou WhatsApp.', 'adm-muted')
      );
      const alertGrid = el('div', undefined, 'adm-form-grid');
      const lAlertEm = el('label', 'E-mail para alertas (opcional — usa o da conta se vazio)');
      const iAlertEm = el('input');
      iAlertEm.type = 'email'; iAlertEm.maxLength = 120; iAlertEm.placeholder = 'operador@exemplo.org';
      iAlertEm.value = cur.alertEmail || '';
      lAlertEm.append(iAlertEm);
      const lAlertWa = el('label', 'WhatsApp para alertas com DDD (opcional — usa o da conta se vazio)');
      const iAlertWa = el('input');
      iAlertWa.type = 'tel'; iAlertWa.maxLength = 30; iAlertWa.placeholder = '(91) 98888-7777';
      iAlertWa.value = cur.alertWhatsapp || '';
      lAlertWa.append(iAlertWa);
      alertGrid.append(lAlertEm, lAlertWa);
      const alertChks = el('div', undefined, 'adm-filter-bar');
      const cNotifEm = mkCheck('📧 Receber alertas por E-mail', cur.notificarEmail !== false);
      const cNotifWa = mkCheck('💬 Receber alertas por WhatsApp', cur.notificarWhatsapp !== false);
      alertChks.append(cNotifEm.lbl, cNotifWa.lbl);
      alertBox.append(alertGrid, alertChks);
      form.append(alertBox);

      const sb = el('button', cur.id ? 'Salvar alterações' : 'Autorizar no Guardião', 'adm-btn is-primary');
      sb.type = 'submit';
      form.append(sb);

      form.onsubmit = async e => {
        e.preventDefault();
        const funcoesArr = [sFunc.value, ...[...extraFuncsSet].filter(x => x !== sFunc.value)];
        const payload = {
          action: 'guardiao_admin_gestor_save',
          userQuery: iUser.value.trim(),
          nomeCompleto: iNome.value.trim(),
          funcao: sFunc.value,
          funcoes: funcoesArr,
          povoId: sPovo.value,
          organizacaoId: sOrg.value,
          areaResponsabilidade: iArea.value.trim(),
          alertEmail: iAlertEm.value.trim(),
          alertWhatsapp: iAlertWa.value.trim(),
          notificarEmail: cNotifEm.cb.checked,
          notificarWhatsapp: cNotifWa.cb.checked,
          status: sSt.value,
          territoriosIds: [...selectedTerrIds],
          permissoes: {
            aceitarDenuncia: true,
            verificarDenuncia: pVer.cb.checked,
            rejeitarDenuncia: pRej.cb.checked,
            solicitarInfo: pInfo.cb.checked,
            analisarDenuncia: pAna.cb.checked,
            encaminharDenuncia: pEnc.cb.checked,
            demarcacaoPropria: pDem.cb.checked,
            editarDemarcacao: pDem.cb.checked,
            registrarQueimadas: pAmb.cb.checked,
            registrarDesmatamento: pAmb.cb.checked,
            cadastrarFauna: pAmb.cb.checked,
            cadastrarFlora: pAmb.cb.checked,
            consultarAuditoria: pAud.cb.checked,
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
              `${m.funcao === 'lideranca' ? 'Liderança territorial' : 'Agente territorial'}${m.notificarEmail !== false && m.alertEmail ? ' · 📧' : ''}${m.notificarWhatsapp !== false && m.alertWhatsapp ? ' · 💬' : ''}`,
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
      fPovo.inp.oninput = () => {
        if (!isGeneral) return;
        const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
        const q = norm(fPovo.inp.value);
        const match = q ? povos.find(p => norm(p.nome) === q) : null;
        if (match) sPovoRef.value = match.id;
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
        const areaTxt = polyMap?.formatPolygonArea?.() || '';
        polyInfo.textContent = `Polígono atual: ${coords.length} vértice(s)${areaTxt ? ` · ${areaTxt}` : ''} (mínimo 3). Arraste qualquer ponto numerado ou o "+" na borda para ajustar o tamanho exato.`;
      };
      sSt.onchange = () => {
        const dm = DEMARC_META[sSt.value] || DEMARC_META.demarcada;
        polyMap?.setPolygon(coords, dm.color, dm.dashed);
      };
      polyBar.append(
        btn('⛶ Tela cheia para demarcar', () => polyMap?.toggleFullscreen?.(), 'is-primary'),
        btn('〰 Suavizar curvas', () => {
          if (!polyMap?.smoothPolygon?.()) toast('Marque pelo menos 3 pontos (máx. 120) para suavizar curvas.', true);
        }),
        btn('➖ Menor (-10%)', () => polyMap?.scalePolygon?.(0.9)),
        btn('➕ Maior (+10%)', () => polyMap?.scalePolygon?.(1.1)),
        btn('🗑 Remover ponto', () => {
          if (!polyMap?.removeSelectedVertex?.()) toast('Toque primeiro em um ponto no mapa para removê-lo.', true);
        }),
        btn('↩ Desfazer último', () => {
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
          theme: 'planeta',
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
        syncInfo();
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

    // 4B. COMUNIDADES & ORGANIZAÇÕES (Guardião v2.0 — §§3, 4, 10, 16)
    if (subTab === 'organizacoes' && canManageOrgs) {
      const orgs = ga.organizacoes || [];
      const cats = ga.categoriasInstitucionais || [];
      const catLabel = id => (cats.find(c => c.id === id)?.label || id);
      const associacoes = orgs.filter(o => ['associacao_indigena', 'associacao_quilombola', 'associacao_comunitaria'].includes(o.categoria));
      const accounts = ga.candidateAccounts || [];
      const terrasAll = ga.allTerras || ga.terras || [];
      const povosAll = ga.allPovos || ga.povos || [];

      const formCard = el('section', undefined, 'adm-card');
      const cur = editingOrg || {};
      const hd = el('div', undefined, 'adm-card-head');
      hd.append(el('h3', cur.id ? `Editar cadastro · ${cur.nome}` : 'Cadastrar Comunidade ou Organização'));
      if (cur.id) hd.append(btn('Cancelar edição', () => { editingOrg = null; render(); }));
      formCard.append(
        hd,
        el('p', 'Cadastros independentes de povos, comunidades indígenas, comunidades quilombolas, associações e organizações. Não exige CNPJ ou estatuto. O vínculo com associação não transfere autoridade territorial automática.', 'adm-muted')
      );

      const form = el('form', undefined, 'adm-form');
      const mkInp = (lbl, val, ph, max = 160, req = false) => {
        const l = el('label', lbl);
        const inp = el('input'); inp.type = 'text'; inp.value = val || ''; inp.placeholder = ph || ''; inp.maxLength = max; if (req) inp.required = true;
        l.append(inp);
        return { l, inp };
      };

      const g1 = el('div', undefined, 'adm-form-grid');
      const fNome = mkInp('Nome da comunidade ou organização *', cur.nome, 'Ex.: Comunidade Quilombola do Marajó', 160, true);
      const lCat = el('label', 'Categoria de cadastro *');
      const sCat = el('select');
      cats.forEach(c => sCat.append(new Option(c.label, c.id)));
      sCat.value = cur.categoria || 'comunidade_indigena';
      lCat.append(sCat);
      const fPub = mkInp('Nome de identificação pública', cur.nomePublico, 'Como aparece no Guardião', 160);
      const fUf = mkInp('Estado (UF)', cur.uf, 'Ex.: PA, AM, BA', 4);
      const fMun = mkInp('Município', cur.municipio, 'Ex.: Soure, Breves, Manaus', 120);
      const fLoc = mkInp('Localidade / Aldeia / Rio', cur.localidade, 'Ex.: Rio Arari, Gleba Norte', 140);
      const fReg = mkInp('Região de atuação', cur.regiao, 'Ex.: Ilha do Marajó, Alto Rio Negro', 120);
      const lStA = el('label', 'Situação da autorização');
      const sStA = el('select');
      [['ativa', 'Ativa'], ['pendente', 'Pendente'], ['suspensa', 'Suspensa'], ['revogada', 'Revogada']].forEach(([v, lb]) => sStA.append(new Option(lb, v)));
      sStA.value = cur.statusAutorizacao || (isGeneral ? 'ativa' : 'pendente');
      lStA.append(sStA);
      g1.append(fNome.l, lCat, fPub.l, fUf.l, fMun.l, fLoc.l, fReg.l, lStA);
      form.append(g1);

      const g2 = el('div', undefined, 'adm-form-grid');
      const fRepNome = mkInp('Nome da liderança ou representante', cur.representanteNome, 'Nome completo', 140);
      const lRepUser = el('label', 'Usuário vinculado ao Etnias');
      const sRepUser = el('select');
      sRepUser.append(new Option('— Selecionar conta do Etnias —', ''));
      accounts.forEach(a => sRepUser.append(new Option(`${a.name}${a.username ? ` (@${a.username})` : ''}`, a.id)));
      sRepUser.value = cur.representanteUserId || '';
      lRepUser.append(sRepUser);
      const fRepCont = mkInp('E-mail ou contato', cur.representanteContato, 'E-mail ou WhatsApp', 140);
      const fRepFunc = mkInp('Função na organização', cur.representanteFuncao, 'Ex.: Cacique, Presidente, Coordenadora', 100);
      const fForma = mkInp('Forma de representação', cur.formaRepresentacao, 'Ex.: Assembleia comunitária, Indicação tradicional', 120);
      const lPovoOrg = el('label', 'Povo indígena relacionado (opcional)');
      const sPovoOrg = el('select');
      sPovoOrg.append(new Option('— Independente / Não aplicável —', ''));
      povosAll.forEach(p => sPovoOrg.append(new Option(`${p.nome} (${p.regiao})`, p.id)));
      sPovoOrg.value = cur.povoId || '';
      lPovoOrg.append(sPovoOrg);
      g2.append(fRepNome.l, lRepUser, fRepCont.l, fRepFunc.l, fForma.l, lPovoOrg);
      form.append(g2);

      const lDesc = el('label', 'Descrição institucional e áreas de uso comunitário');
      const taDesc = el('textarea'); taDesc.rows = 2; taDesc.maxLength = 1500; taDesc.value = cur.descricao || '';
      taDesc.placeholder = 'Atuação, histórico da comunidade/organização, áreas de uso comunitário…';
      lDesc.append(taDesc);
      form.append(lDesc);

      // Documentação opcional (§4.3 — sem exigir CNPJ ou estatuto)
      const fDoc = mkInp('Documentação de apoio (opcional — sem exigir CNPJ/estatuto)', cur.documentos?.[0]?.nome || '', 'Ex.: Ata de assembleia 2026, Carta de indicação, Estatuto…', 140);
      form.append(fDoc.l);

      // Territórios relacionados + Vínculo com Associações (§10)
      const selTerr = new Set(cur.territoriosIds || []);
      if (terrasAll.length) {
        const tb = el('div', undefined, 'gf-form-section');
        tb.append(el('strong', 'Territórios relacionados (opcional)'));
        const tr = el('div', undefined, 'adm-filter-bar');
        terrasAll.forEach(t => {
          const lb = el('label', undefined, 'adm-check');
          const cb = el('input'); cb.type = 'checkbox'; cb.checked = selTerr.has(t.id);
          cb.onchange = () => { if (cb.checked) selTerr.add(t.id); else selTerr.delete(t.id); };
          lb.append(cb, el('span', t.nome));
          tr.append(lb);
        });
        tb.append(tr);
        form.append(tb);
      }

      const selAssoc = new Set(cur.associacaoIds || []);
      if (associacoes.length) {
        const ab = el('div', undefined, 'gf-form-section');
        ab.append(el('strong', 'Associações vinculadas (opcional — não transfere autoridade territorial automática)'));
        const ar = el('div', undefined, 'adm-filter-bar');
        associacoes.filter(a => a.id !== cur.id).forEach(a => {
          const lb = el('label', undefined, 'adm-check');
          const cb = el('input'); cb.type = 'checkbox'; cb.checked = selAssoc.has(a.id);
          cb.onchange = () => { if (cb.checked) selAssoc.add(a.id); else selAssoc.delete(a.id); };
          lb.append(cb, el('span', `${a.nome} (${catLabel(a.categoria)})`));
          ar.append(lb);
        });
        ab.append(ar);
        form.append(ab);
      }

      const subOrg = el('button', cur.id ? 'Salvar alterações' : 'Salvar Comunidade / Organização', 'adm-btn is-primary');
      subOrg.type = 'submit';
      form.append(subOrg);

      form.onsubmit = async e => {
        e.preventDefault();
        const docs = fDoc.inp.value.trim()
          ? [{ tipo: 'Documento institucional', nome: fDoc.inp.value.trim() }]
          : (cur.documentos || []);
        const payload = {
          action: 'guardiao_admin_org_save',
          id: cur.id || undefined,
          nome: fNome.inp.value.trim(),
          categoria: sCat.value,
          nomePublico: fPub.inp.value.trim(),
          uf: fUf.inp.value.trim().toUpperCase(),
          municipio: fMun.inp.value.trim(),
          localidade: fLoc.inp.value.trim(),
          regiao: fReg.inp.value.trim(),
          statusAutorizacao: sStA.value,
          representanteNome: fRepNome.inp.value.trim(),
          representanteUserId: sRepUser.value,
          representanteContato: fRepCont.inp.value.trim(),
          representanteFuncao: fRepFunc.inp.value.trim(),
          formaRepresentacao: fForma.inp.value.trim(),
          povoId: sPovoOrg.value,
          descricao: taDesc.value.trim(),
          documentos: docs,
          territoriosIds: [...selTerr],
          associacaoIds: [...selAssoc],
        };
        editingOrg = null;
        await act(payload, cur.id ? 'Cadastro institucional atualizado.' : 'Comunidade / Organização cadastrada.');
      };
      formCard.append(form);
      box.append(formCard);

      // Filtros + Lista (§16)
      const listCard = el('section', undefined, 'adm-card');
      listCard.append(el('h3', `Comunidades, Quilombos & Organizações (${orgs.length})`));
      const fBar = el('div', undefined, 'adm-filter-bar');
      const fCatSel = el('select');
      fCatSel.append(new Option('Todas as categorias', ''));
      cats.forEach(c => fCatSel.append(new Option(c.label, c.id)));
      fCatSel.value = orgCatFilter;
      fCatSel.onchange = () => { orgCatFilter = fCatSel.value; render(); };
      const fUfInp = el('input'); fUfInp.type = 'text'; fUfInp.maxLength = 4; fUfInp.placeholder = 'UF (ex: PA)'; fUfInp.value = orgUfFilter;
      fUfInp.onchange = () => { orgUfFilter = fUfInp.value.trim().toUpperCase(); render(); };
      const fStSel = el('select');
      [['', 'Todos status'], ['ativa', 'Ativa'], ['pendente', 'Pendente'], ['suspensa', 'Suspensa'], ['revogada', 'Revogada']].forEach(([v, lb]) => fStSel.append(new Option(lb, v)));
      fStSel.value = orgStatusFilter;
      fStSel.onchange = () => { orgStatusFilter = fStSel.value; render(); };
      fBar.append(fCatSel, fUfInp, fStSel);
      listCard.append(fBar);

      const filtered = orgs.filter(o =>
        (!orgCatFilter || o.categoria === orgCatFilter) &&
        (!orgUfFilter || (o.uf || '').toUpperCase() === orgUfFilter) &&
        (!orgStatusFilter || o.statusAutorizacao === orgStatusFilter)
      );

      if (!filtered.length) {
        listCard.append(el('p', 'Nenhuma comunidade ou organização cadastrada neste filtro.', 'adm-empty'));
      } else {
        listCard.append(table(
          ['Nome / Categoria', 'Localização', 'Representante', 'Vínculos', 'Status', 'Ações'],
          filtered.map(o => {
            const stCls = o.statusAutorizacao === 'ativa' ? 'is-ok' : o.statusAutorizacao === 'pendente' ? 'is-warn' : 'is-danger';
            const acts = el('div', undefined, 'adm-actions');
            acts.append(btn('Editar', () => { editingOrg = o; render(); }));
            if (isGeneral) {
              if (o.statusAutorizacao !== 'ativa') {
                acts.append(btn('Ativar', () => act({ action: 'guardiao_admin_org_status', id: o.id, statusAutorizacao: 'ativa' }, 'Autorização ativada.'), 'is-primary'));
              } else {
                acts.append(btn('Suspender', async () => {
                  const r = await ask({ title: `Suspender ${o.nome}`, help: 'Informe o motivo da suspensão.', confirm: 'Suspender', danger: true });
                  if (r) act({ action: 'guardiao_admin_org_status', id: o.id, statusAutorizacao: 'suspensa', justificativa: r.reason }, 'Cadastro suspenso.');
                }, 'is-danger-ghost'));
              }
              acts.append(btn('Excluir', async () => {
                const r = await ask({ title: `Excluir ${o.nome}`, help: 'Remove o cadastro institucional.', confirm: 'Excluir', danger: true });
                if (r) act({ action: 'guardiao_admin_org_delete', id: o.id, justificativa: r.reason }, 'Cadastro removido.');
              }, 'is-danger-ghost'));
            }
            const nameCell = el('div');
            nameCell.append(el('strong', o.nome), el('div', catLabel(o.categoria), 'adm-muted'));
            const vincTxt = [
              o.territoriosIds?.length ? `${o.territoriosIds.length} território(s)` : '',
              o.associacaoIds?.length ? `${o.associacaoIds.length} associação(ões)` : '',
            ].filter(Boolean).join(' · ') || 'Independente';
            return [
              nameCell,
              [o.municipio, o.uf].filter(Boolean).join(' · ') || o.regiao || '—',
              o.representanteNome ? `${o.representanteNome}${o.representanteUsername ? ` (@${o.representanteUsername})` : ''}` : '—',
              vincTxt,
              pill(o.statusAutorizacao || 'pendente', stCls),
              acts,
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
      const fmtState = v => v ? (typeof v === 'string' ? v : Object.entries(v).filter(([, x]) => x !== undefined && x !== '').map(([k, x]) => `${k}: ${Array.isArray(x) ? x.join(',') : x}`).join(' · ')) : '—';
      card.append(table(
        ['Data', 'Responsável', 'Povo / Território', 'Operação', 'Estado anterior → posterior', 'Motivo / Detalhes'],
        audit.map(a => [
          fmtDate(a.at),
          a.byName || 'Equipe',
          [a.povoNome, a.terraNome].filter(Boolean).join(' · ') || '—',
          `${a.action}${a.target ? ` (${a.target})` : ''}`,
          (a.estadoAnterior || a.estadoPosterior || a.antes || a.depois)
            ? `${fmtState(a.estadoAnterior ?? a.antes)} → ${fmtState(a.estadoPosterior ?? a.depois)}`
            : '—',
          a.justificativa || a.reason || a.detail || '—'
        ])
      ));
    }
    box.append(card);
    return box;
  };
})();
