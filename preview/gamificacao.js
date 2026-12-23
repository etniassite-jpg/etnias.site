// Gamificação no Perfil e em Configurações -> Planos:
// Conquistas (badges) + saldo exclusivo de Pontos de Plano (separado da carteira financeira) + resgate de planos.
(function () {
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  };

  function periodPt(p) {
    return p === 'semana' ? '/sem' : p === 'ano' ? '/ano' : p === 'vitalicio' ? 'vitalício' : '/mês';
  }

  function renderBadgesGrid(conquistas, own) {
    const grid = el('div', null, 'gm-badges-grid');
    const list = own ? conquistas : conquistas.filter(c => c.desbloqueada);
    if (!list.length) {
      grid.append(el('p', 'Nenhuma conquista desbloqueada ainda.', 'gm-muted'));
      return grid;
    }
    for (const c of list) {
      const item = el('div', null, 'gm-badge-card' + (c.desbloqueada ? ' is-unlocked' : ' is-locked'));
      item.title = `${c.titulo}: ${c.desc}`;
      item.append(
        el('span', c.icone || '🏅', 'gm-badge-ic'),
        el('strong', c.titulo, 'gm-badge-title'),
        el('small', c.desbloqueada ? 'Conquistado' : c.desc, 'gm-badge-sub')
      );
      grid.append(item);
    }
    return grid;
  }

  function openGamificationModal(gam, onRedeem) {
    const old = document.getElementById('gm-redeem-dialog');
    if (old) old.remove();
    const dlg = el('dialog', null, 'gm-dialog');
    dlg.id = 'gm-redeem-dialog';
    const box = el('div', null, 'gm-dialog-box');

    const head = el('div', null, 'gm-dialog-head');
    head.append(el('h3', `🎯 ${gam.nomeMoeda} & Resgate de Planos`));
    const closeBtn = el('button', '✕', 'gm-dialog-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar');
    closeBtn.onclick = () => dlg.close();
    head.append(closeBtn);
    box.append(head);

    const notice = el('p', `Seus pontos (${gam.nomeMoeda}) são exclusivos para resgatar planos e benefícios no Etnias — não entram na carteira financeira e não podem ser sacados, garantindo segurança total.`, 'gm-safe-note');
    box.append(notice);

    const kpi = el('div', null, 'gm-kpi-row');
    kpi.append(
      Object.assign(el('div', null, 'gm-kpi'), { innerHTML: `<span>Saldo disponível</span><strong>${gam.saldo} ${gam.nomeMoeda}</strong>` }),
      Object.assign(el('div', null, 'gm-kpi'), { innerHTML: `<span>Hoje (anti-spam)</span><strong>${gam.ganhoHoje} / ${gam.limiteDiario}</strong>` }),
      Object.assign(el('div', null, 'gm-kpi'), { innerHTML: `<span>Total acumulado</span><strong>${gam.totalGanho}</strong>` })
    );
    box.append(kpi);

    // Planos resgatáveis
    box.append(el('h4', '🎁 Resgatar Plano com Pontos', 'gm-sec-title'));
    const pGrid = el('div', null, 'gm-plans-grid');
    for (const pl of (gam.planosResgate || [])) {
      const card = el('div', null, 'gm-plan-card');
      card.style.setProperty('--plan-cor', pl.cor || '#1f6f52');
      const pct = pl.custo > 0 ? Math.min(100, Math.round((gam.saldo / pl.custo) * 100)) : 0;
      const bar = el('div', null, 'gm-prog-bar');
      const fill = el('div', null, 'gm-prog-fill');
      fill.style.width = pct + '%';
      bar.append(fill);

      const actBtn = el('button', pl.atual ? 'Plano ativo' : (pl.podeResgatar ? `Resgatar (${pl.custo} ${gam.nomeMoeda})` : `Faltam ${pl.faltam} ${gam.nomeMoeda}`), 'gm-redeem-btn' + (pl.podeResgatar ? ' is-ready' : ''));
      actBtn.type = 'button';
      actBtn.disabled = !pl.podeResgatar;
      actBtn.onclick = async () => {
        actBtn.disabled = true;
        actBtn.textContent = 'Resgatando…';
        try {
          await onRedeem(pl.id, pl.nome);
          dlg.close();
        } catch {
          actBtn.disabled = false;
          actBtn.textContent = `Resgatar (${pl.custo} ${gam.nomeMoeda})`;
        }
      };

      card.append(
        el('div', `${pl.icone || '✨'} ${pl.nome}`, 'gm-plan-name'),
        el('small', `${pl.custo} ${gam.nomeMoeda} · ${periodPt(pl.periodo)}`, 'gm-plan-cost'),
        bar,
        actBtn
      );
      pGrid.append(card);
    }
    box.append(pGrid);

    // Missões diárias
    box.append(el('h4', '✨ Como ganhar mais pontos hoje', 'gm-sec-title'));
    const mList = el('ul', null, 'gm-missions-list');
    for (const m of (gam.missoes || [])) {
      const li = el('li', null, 'gm-mission-item' + (m.feitoHoje >= m.limiteDia ? ' is-done' : ''));
      const left = el('div');
      left.append(el('strong', m.label), el('small', `Hoje: ${m.feitoHoje}/${m.limiteDia}`));
      const right = el('span', `+${m.pontos} ${gam.nomeMoeda}`, 'gm-mission-pts');
      li.append(left, right);
      mList.append(li);
    }
    box.append(mList);

    dlg.append(box);
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    dlg.showModal();
  }

  window.OpyGamificacao = {
    renderProfileCard(side, gam, own, redeemFn) {
      if (!side || !gam) return;
      const unlocked = (gam.conquistas || []).filter(c => c.desbloqueada);
      const ptsPublic = Number(gam.totalGanho || gam.saldo || 0);
      if (!own && !unlocked.length && ptsPublic <= 0) return;

      const card = el('section', null, 'pf-card gm-profile-card');
      const head = el('div', null, 'pf-card-head');
      head.append(el('h2', `🏆 Conquistas & ${gam.nomeMoeda}`));
      if (gam.ativo && (own || ptsPublic > 0)) {
        head.append(el('span', `🌱 ${own ? gam.saldo : ptsPublic} ${gam.nomeMoeda}`, 'gm-saldo-pill'));
      }
      card.append(head);

      // Incentivo público para visitantes também participarem da gamificação
      if (!own && gam.ativo && (ptsPublic > 0 || unlocked.length)) {
        const promo = el('div', null, 'gm-prog-wrap');
        promo.append(el('small', `✨ Este membro já somou ${ptsPublic} ${gam.nomeMoeda} e ${unlocked.length} conquista(s). Participe da rede para ganhar ${gam.nomeMoeda} e resgatar planos grátis!`, 'gm-prog-lbl'));
        card.append(promo);
      }

      // Barra de progresso exclusiva do dono do perfil
      if (own && gam.ativo && Array.isArray(gam.planosResgate) && gam.planosResgate.length) {
        const nextPlan = gam.planosResgate.find(p => !p.atual && p.faltam > 0) || gam.planosResgate.find(p => p.podeResgatar) || gam.planosResgate[0];
        if (nextPlan) {
          const pct = nextPlan.custo > 0 ? Math.min(100, Math.round((gam.saldo / nextPlan.custo) * 100)) : 0;
          const progWrap = el('div', null, 'gm-prog-wrap');
          const lbl = nextPlan.podeResgatar
            ? `Você já pode resgatar o plano ${nextPlan.nome} grátis!`
            : `Faltam ${nextPlan.faltam} ${gam.nomeMoeda} para o plano ${nextPlan.nome}`;
          progWrap.append(el('small', lbl, 'gm-prog-lbl'));
          const bar = el('div', null, 'gm-prog-bar');
          const fill = el('div', null, 'gm-prog-fill');
          fill.style.width = pct + '%';
          bar.append(fill);
          progWrap.append(bar);

          const openBtn = el('button', '🎁 Resgatar plano e ver missões', 'gm-open-btn');
          openBtn.type = 'button';
          openBtn.onclick = () => openGamificationModal(gam, redeemFn);
          progWrap.append(openBtn);
          card.append(progWrap);
        }
      }

      card.append(renderBadgesGrid(gam.conquistas || [], own));
      side.append(card);
    },

    renderSettingsBlock(container, p, accountChange) {
      const gam = p?.gamificacao;
      if (!container || !gam || !gam.ativo) return;
      const box = el('div', null, 'gm-settings-box');
      box.append(
        el('h3', `🎯 Resgatar plano grátis com ${gam.nomeMoeda}`),
        el('p', `Saldo atual: ${gam.saldo} ${gam.nomeMoeda} (hoje: ${gam.ganhoHoje}/${gam.limiteDiario}). Pontos exclusivos para planos e benefícios, sem vínculo com carteira financeira.`, 'set-desc')
      );
      const grid = el('div', null, 'gm-plans-grid');
      for (const pl of (gam.planosResgate || [])) {
        const card = el('div', null, 'gm-plan-card');
        card.style.setProperty('--plan-cor', pl.cor || '#1f6f52');
        const pct = pl.custo > 0 ? Math.min(100, Math.round((gam.saldo / pl.custo) * 100)) : 0;
        const bar = el('div', null, 'gm-prog-bar');
        const fill = el('div', null, 'gm-prog-fill');
        fill.style.width = pct + '%';
        bar.append(fill);
        const btn = el('button', pl.atual ? 'Plano atual' : (pl.podeResgatar ? `Resgatar (${pl.custo} ${gam.nomeMoeda})` : `Faltam ${pl.faltam} ${gam.nomeMoeda}`), 'gm-redeem-btn' + (pl.podeResgatar ? ' is-ready' : ''));
        btn.type = 'button';
        btn.disabled = !pl.podeResgatar;
        btn.onclick = () => accountChange({ action: 'plan_redeem_points', planId: pl.id }, `Plano ${pl.nome} resgatado com seus pontos!`);
        card.append(
          el('div', `${pl.icone || '✨'} ${pl.nome}`, 'gm-plan-name'),
          el('small', `${pl.custo} ${gam.nomeMoeda} · ${periodPt(pl.periodo)}`, 'gm-plan-cost'),
          bar,
          btn
        );
        grid.append(card);
      }
      box.append(grid);
      const misBtn = el('button', '✨ Ver todas as missões e conquistas', 'preview-secondary gm-mis-link');
      misBtn.type = 'button';
      misBtn.onclick = () => openGamificationModal(gam, (planId, nome) => accountChange({ action: 'plan_redeem_points', planId }, `Plano ${nome} resgatado com seus pontos!`));
      box.append(misBtn);
      container.append(box);
    }
  };
})();
