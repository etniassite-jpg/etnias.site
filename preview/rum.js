// UTAC 042.6 — Medição de desempenho (RUM) só com consentimento (opt-in, LGPD art. 7, I e art. 8). Sem consentimento nada
// é medido nem enviado. Guarda no aparelho só a escolha ('opy-rum') e a data do último envio ('opy-rum-dia', para o DAU);
// nenhum identificador sai do aparelho. Envia 1 vez por página, ao sair dela, para /api/rum (sendBeacon, não bloqueia a UI).
(() => {
  'use strict';
  const CHAVE = 'opy-rum', DIA = 'opy-rum-dia', SAIDA = 'opy-rum-saida', VERSAO = 'rum-v1';
  const ler = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const gravar = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
  const consentiu = () => ler(CHAVE) === 'sim:' + VERSAO;
  const hoje = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const m = { lcp: null, fcp: null, inp: null, cls: 0, ttfb: null, nav: null };
  let ativo = false, enviado = false, invocador = null; // invocador: o controlo que reabriu o aviso (o foco volta para lá)

  function medir() {
    if (ativo || !('PerformanceObserver' in window)) return; ativo = true;
    const obs = (type, fn, extra) => { try { new PerformanceObserver(l => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch {} };
    obs('largest-contentful-paint', e => { m.lcp = e.startTime; });
    obs('paint', e => { if (e.name === 'first-contentful-paint') m.fcp = e.startTime; });
    let janela = 0, ini = -1, ult = -1; // CLS = maior janela de sessão (1 s de intervalo, 5 s no máximo)
    obs('layout-shift', e => { if (e.hadRecentInput) return; if (ini < 0 || e.startTime - ult > 1000 || e.startTime - ini > 5000) { janela = 0; ini = e.startTime; } janela += e.value; ult = e.startTime; m.cls = Math.max(m.cls, janela); });
    obs('event', e => { if (e.interactionId) m.inp = Math.max(m.inp || 0, e.duration); }, { durationThreshold: 40 });
    obs('first-input', e => { m.inp = Math.max(m.inp || 0, e.duration); });
    const n = performance.getEntriesByType?.('navigation')?.[0]; if (n) m.ttfb = n.responseStart;
    // Tempo de navegação (pedido do operador): saída da página anterior, no mesmo separador, até ao LCP (ou FCP) desta.
    let saida = null; try { saida = Number(sessionStorage.getItem(SAIDA)); sessionStorage.removeItem(SAIDA); } catch {}
    if (saida > 0) addEventListener('load', () => setTimeout(() => { const fim = m.lcp ?? m.fcp; const v = fim != null ? performance.timeOrigin + fim - saida : NaN; if (v >= 0 && v < 60000) m.nav = v; }, 3000), { once: true });
  }
  function enviar() {
    if (enviado || !consentiu()) return; enviado = true;
    try { sessionStorage.setItem(SAIDA, String(Date.now())); } catch {}
    const midia = performance.getEntriesByType?.('resource')?.filter(e => /\/api\/media\b|\/legado\//.test(e.name)) || [];
    const primeira = ler(DIA) !== hoje(); gravar(DIA, hoje());
    const r = v => v == null ? null : Math.round(v * 1000) / 1000;
    const corpo = JSON.stringify({ consentimento: VERSAO, rota: document.body?.dataset.previewRoute || '', primeiraDoDia: primeira,
      metricas: { lcp: r(m.lcp), fcp: r(m.fcp), inp: r(m.inp), cls: r(m.cls), ttfb: r(m.ttfb), nav: r(m.nav) },
      midia: { pedidos: midia.length, cache: midia.filter(e => e.transferSize === 0 && e.decodedBodySize > 0).length } }); // só contagens: o id na URL é a chave da mídia
    try { navigator.sendBeacon?.('/api/rum', corpo); } catch {}
  }
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') enviar(); });
  addEventListener('pagehide', enviar);

  function escolher(sim) {
    if (sim) { gravar(CHAVE, 'sim:' + VERSAO); medir(); }
    else { gravar(CHAVE, 'nao'); gravar(DIA, null); try { sessionStorage.removeItem(SAIDA); } catch {} enviado = true; }
    // Validador R4 (teclado): o aviso reaberto pelo rodapé sai com o foco dentro → o foco volta ao rodapé (que já diz o estado
    // novo), em vez de cair no <body> e obrigar a recomeçar do topo. Só para quem o reabriu: o 1.º aviso não puxa a página para baixo.
    const b = document.getElementById('opy-rum-banner'), comFoco = !!b?.contains?.(document.activeElement);
    // Validador R5: com rato/toque o foco volta ao rodapé sem deslocar a página (preventScroll); só com teclado (:focus-visible)
    // o rodapé vem para a vista. Antes: reabrir no rodapé, subir com o aviso aberto e tocar numa opção fazia a página saltar.
    let teclado = false; try { teclado = !!document.activeElement?.matches?.(':focus-visible'); } catch {}
    b?.remove();
    sincronizar();
    if (comFoco) invocador?.focus?.({ preventScroll: !teclado });
    invocador = null;
  }
  // Validador R3 (L6): os controlos (rodapé do /entrar/ e Configurações) mostram sempre o estado real, também depois de
  // uma escolha feita no aviso na mesma página (antes: «Permitir» no aviso e o rodapé continuava «desligada (ligar)»).
  function sincronizar() {
    const x = document.getElementById('opy-rum-rodape'); if (x) x.textContent = consentiu() ? 'Medição de desempenho: ligada (desligar)' : 'Medição de desempenho: desligada (ligar)';
    const c = document.getElementById('opy-rum-toggle'); if (c) c.checked = consentiu();
  }
  function banner(deNovo) {
    if ((ler(CHAVE) !== null && !deNovo) || document.getElementById('opy-rum-banner')) return;
    const b = document.createElement('section'); b.id = 'opy-rum-banner'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Medição de desempenho');
    // Fixo no rodapé (position: fixed): não empurra o conteúdo, CLS 0. Estilo por CSSOM, permitido pela CSP (style-src 'self').
    b.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483000;max-width:560px;margin:0 auto;padding:12px 14px;border-radius:12px;background:#2b2320;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)';
    const p = document.createElement('p'); p.id = 'opy-rum-aviso-texto'; p.style.margin = '0 0 10px';
    p.append('Podemos medir a velocidade do Etnias neste aparelho? Só tempos de carregamento e de resposta, sem conta e sem guardar IP ou identificador. Apagamos em 90 dias. ');
    const a = document.createElement('a'); a.href = '/privacidade/#desempenho'; a.textContent = 'Saiba mais'; a.style.color = '#ffd9a8'; p.append(a);
    const fila = document.createElement('div'); fila.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end';
    // O texto do aviso descreve os 2 botões: o leitor de ecrã lê-o ao chegar a «Agora não» (o foco vai para lá ao reabrir).
    const botao = (txt, sim, forte) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = txt; x.dataset.rum = sim ? 'sim' : 'nao'; x.setAttribute('aria-describedby', p.id);
      x.style.cssText = 'min-height:40px;padding:8px 14px;border-radius:999px;font:inherit;cursor:pointer;' + (forte ? 'border:0;background:#ffd9a8;color:#2b2320;font-weight:600' : 'border:1px solid #ffd9a8;background:transparent;color:#fff');
      x.addEventListener('click', () => escolher(sim)); return x; };
    fila.append(botao('Agora não', false, false), botao('Permitir', true, true)); b.append(p, fila); document.body.append(b);
  }
  // Interruptor em Configurações > Seus dados e privacidade (o preview.js chama isto dentro do card da LGPD).
  function renderSettings(card) {
    if (!card) return;
    const l = document.createElement('label'); l.className = 'set-desc'; l.style.cssText = 'display:flex;gap:8px;align-items:flex-start';
    const c = document.createElement('input'); c.type = 'checkbox'; c.id = 'opy-rum-toggle'; c.checked = consentiu();
    c.addEventListener('change', () => escolher(c.checked));
    l.append(c, 'Medir a velocidade do Etnias neste aparelho (sem conta e sem guardar IP ou identificador; apagado em 90 dias). Desligar para o envio na hora.');
    card.append(l);
  }
  // Validador R2 (LGPD art. 8 § 5): sem conta não há Configurações (/configuracoes/ manda para /entrar/); quem disse «Permitir»
  // no /entrar/ retira aqui, no rodapé. Fica no fim da página (não desloca nada acima: CLS 0).
  function rodape() {
    const p = document.querySelector?.('.landing-footer p'); if (!p || document.getElementById('opy-rum-rodape')) return;
    const x = document.createElement('button'); x.type = 'button'; x.id = 'opy-rum-rodape';
    x.style.cssText = 'border:0;background:none;padding:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer';
    // Desligar é direto (LGPD art. 8 § 5). Ligar volta a mostrar o aviso, com a informação completa: só «Permitir» consente
    // (é o caminho que a /privacidade/ descreve), e não um botão de rodapé sem explicação.
    // O foco (teclado, leitor de ecrã) vai para o aviso.
    x.addEventListener('click', () => { if (consentiu()) return escolher(false); banner(true); invocador = x; document.getElementById('opy-rum-banner')?.querySelector?.('button')?.focus?.(); });
    p.append(' · ', x); sincronizar();
  }
  window.OpyRum = { consentiu, permitir: () => escolher(true), recusar: () => escolher(false), renderSettings };
  if (consentiu()) medir();
  const iniciar = () => { banner(); rodape(); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', iniciar, { once: true }); else iniciar();
})();
