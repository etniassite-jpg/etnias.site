/* Guardião da Floresta — Boletim Técnico Imprimível (A4 / PDF)
   Inspirado no padrão editorial do Painel do Fogo (CENSIPAM):
   Cabeçalho institucional, resumo executivo, 6 KPIs, mapa SVG geográfico,
   gráfico de atividade por dia, rankings, áreas protegidas e fichas detalhadas. */
(() => {
'use strict';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtInt = n => new Intl.NumberFormat('pt-BR').format(Math.round(Number(n) || 0));
const fmtDec = (n, d = 1) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(n) || 0);

function fmtDateBR(v) {
  if (!v) return '—';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(v);
  if (Number.isNaN(dt.getTime())) return s;
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(dt);
}

function nowBrasilia() {
  const dt = new Date();
  const data = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(dt);
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(dt);
  return { data, hora, full: `${data} ${hora} (Brasília)` };
}

function parseMetricsFromDesc(d) {
  const txt = String(d.descricao || '');
  // Área em km² (ex.: "410,77 km²" ou "71.85 km²")
  let areaKm2 = 0;
  const mArea = txt.match(/(\d+(?:[.,]\d+)?)\s*km²/i);
  if (mArea) areaKm2 = Number(mArea[1].replace('.', '').replace(',', '.')) || Number(mArea[1].replace(',', '.')) || 0;
  // FRP em MW (ex.: "546,8 MW")
  let frp = 0;
  const mFrp = txt.match(/(\d+(?:[.,]\d+)?)\s*MW\b/i);
  if (mFrp) frp = Number(mFrp[1].replace(',', '.')) || 0;
  // Persistência em dias (ex.: "73 dia(s) ativo")
  let dias = 0;
  const mDias = txt.match(/(\d+)\s*dia\(s\)\s*ativo/i);
  if (mDias) dias = Number(mDias[1]) || 0;
  // Quantidade de focos (ex.: "254 foco(s)" ou "808 detecções")
  let focos = 1;
  const mFocos = txt.match(/(\d+)\s*(?:foco\(s\)|detecç(?:ão|ões))/i);
  if (mFocos) focos = Number(mFocos[1]) || 1;
  // Unidade de Conservação / Terra Indígena / Quilombola
  const uc = (txt.match(/Unidade de Conservação:\s*([^.]+)/i)?.[1] || '').trim();
  const ti = (txt.match(/Terra Indígena:\s*([^.]+)/i)?.[1] || d.terraNome || '').trim();
  const quil = (txt.match(/Território Quilombola:\s*([^.]+)/i)?.[1] || '').trim();
  const assent = (txt.match(/Assentamento:\s*([^.]+)/i)?.[1] || '').trim();
  // Fonte normalizada
  const autor = String(d.autor_nome || '');
  const fonte = /CENSIPAM|Painel do Fogo/i.test(autor) ? 'CENSIPAM · Painel do Fogo'
    : /INPE|BDQueimadas/i.test(autor) ? 'INPE · BDQueimadas'
    : /NASA|FIRMS/i.test(autor) ? 'NASA · FIRMS'
    : 'Comunidade Etnias';
  // Local / Município limpo
  const local = String(d.comunidade || d.terraNome || 'Território monitorado')
    .replace(/^(?:CENSIPAM|Marajó e Ilhas|Marajó|NASA FIRMS)\s*·\s*/i, '')
    .trim() || 'Território monitorado';
  // Score de gravidade (para ranking Top 10)
  const score = (areaKm2 > 0 ? areaKm2 * 10 : 0) + (frp * 2) + (focos * 0.8) + (dias * 5) + (d.tipo === 'queimada' ? 10 : 0);
  return { areaKm2, frp, dias, focos, uc, ti, quil, assent, fonte, local, score };
}

function pointInRing(lat, lon, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i][1]), yi = Number(ring[i][0]);
    const xj = Number(ring[j][1]), yj = Number(ring[j][0]);
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-9) + xi)) inside = !inside;
  }
  return inside;
}

function nearPolygon(lat, lon, ring, bufferDeg = 0.15) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  if (pointInRing(lat, lon, ring)) return true;
  let minLa = Infinity, maxLa = -Infinity, minLn = Infinity, maxLn = -Infinity;
  for (const [la, ln] of ring) {
    if (la < minLa) minLa = la; if (la > maxLa) maxLa = la;
    if (ln < minLn) minLn = ln; if (ln > maxLn) maxLn = ln;
  }
  return lat >= minLa - bufferDeg && lat <= maxLa + bufferDeg && lon >= minLn - bufferDeg && lon <= maxLn + bufferDeg;
}

function buildSvgMap(items, top10Ids, highlightPolys = []) {
  const pts = items.filter(x => Number.isFinite(Number(x.d.latitude)) && Number.isFinite(Number(x.d.longitude)));
  const geo = window.OPY_BR_GEO;
  const projectFn = window.OpyGeoMap?.project;

  // Se temos a malha oficial vetorial do Brasil (IBGE · 27 UFs), projeta no mesmo espaço Web Mercator!
  if (geo && Array.isArray(geo.states) && typeof projectFn === 'function' && (pts.length || highlightPolys.length)) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const projPts = pts.map(x => {
      const [px, py] = projectFn(Number(x.d.latitude), Number(x.d.longitude));
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
      return { x, px, py };
    });
    const projPolys = highlightPolys.map(poly => {
      const coords = (poly.coords || []).map(([la, lo]) => {
        const [px, py] = projectFn(la, lo);
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
        return [px, py];
      });
      return { nome: poly.nome, coords };
    });

    // Garante margem geográfica confortável ao redor dos pontos para o contorno dos estados aparecer bonito!
    const rawW = Math.max(85, maxX - minX);
    const rawH = Math.max(65, maxY - minY);
    const padX = Math.max(42, rawW * 0.35);
    const padY = Math.max(32, rawH * 0.35);
    let vx = Math.max(0, minX - padX);
    let vy = Math.max(0, minY - padY);
    let vw = Math.min(geo.width - vx, (maxX - minX) + padX * 2);
    let vh = Math.min(geo.height - vy, (maxY - minY) + padY * 2);
    // Ajusta proporção para ~1.55:1 (estilo mapa do boletim CENSIPAM)
    const targetRatio = 1.52;
    if (vw / vh < targetRatio) {
      const nextW = Math.min(geo.width, vh * targetRatio);
      vx = Math.max(0, Math.min(geo.width - nextW, vx - (nextW - vw) / 2));
      vw = nextW;
    } else {
      const nextH = Math.min(geo.height, vw / targetRatio);
      vy = Math.max(0, Math.min(geo.height - nextH, vy - (nextH - vh) / 2));
      vh = nextH;
    }

    const scale = vw / 440; // fator para manter strokes, raios e fontes nítidos em qualquer zoom!
    const sw = (1.1 * scale).toFixed(2);
    const fontUf = (10.5 * scale).toFixed(1);

    let statesSvg = '';
    for (const st of geo.states) {
      statesSvg += `<path d="${st.d}" fill="#f7f4ec" stroke="#475569" stroke-width="${sw}" stroke-linejoin="round"/>`;
      if (Array.isArray(st.label)) {
        const [lx, ly] = st.label;
        if (lx >= vx + 10 * scale && lx <= vx + vw - 10 * scale && ly >= vy + 10 * scale && ly <= vy + vh - 10 * scale) {
          statesSvg += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="${fontUf}" font-weight="700" fill="#64748b" opacity="0.85">${esc(st.uf)}</text>`;
        }
      }
    }

    let polysSvg = '';
    for (const poly of projPolys) {
      if (poly.coords.length < 3) continue;
      const dAttr = poly.coords.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ') + ' Z';
      polysSvg += `<path d="${dAttr}" fill="#15803d" fill-opacity="0.24" stroke="#15803d" stroke-width="${(1.8 * scale).toFixed(2)}"/>`;
    }

    let dots = '';
    const topDots = [];
    for (const { x, px, py } of projPts) {
      const rank = top10Ids.get(x.d.id);
      if (rank) {
        topDots.push({ cx: px, cy: py, rank });
      } else {
        const col = x.d.tipo === 'queimada' ? '#dc2626' : x.d.tipo === 'desmatamento' ? '#d97706' : '#2563eb';
        const r = ((x.m.areaKm2 >= 20 || x.m.focos >= 50 ? 4.4 : 3.1) * scale).toFixed(2);
        dots += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${r}" fill="${col}" fill-opacity="0.78" stroke="#fff" stroke-width="${(0.8 * scale).toFixed(2)}"/>`;
      }
    }
    topDots.sort((a, b) => b.rank - a.rank);
    const topR = (8.2 * scale).toFixed(2);
    const topFont = (8.4 * scale).toFixed(1);
    const topDy = (3.0 * scale).toFixed(1);
    for (const td of topDots) {
      const col = td.rank <= 3 ? '#b91c1c' : td.rank <= 6 ? '#ea580c' : '#d97706';
      dots += `<g><circle cx="${td.cx.toFixed(1)}" cy="${td.cy.toFixed(1)}" r="${topR}" fill="${col}" stroke="#fff" stroke-width="${(1.5 * scale).toFixed(2)}"/>`
        + `<text x="${td.cx.toFixed(1)}" y="${(td.cy + Number(topDy)).toFixed(1)}" text-anchor="middle" font-size="${topFont}" font-weight="800" fill="#fff">${td.rank}</text></g>`;
    }

    return `<svg viewBox="${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}" class="bl-svg bl-map-svg" role="img" aria-label="Mapa geográfico das ocorrências no Brasil">
      <rect x="${vx.toFixed(1)}" y="${vy.toFixed(1)}" width="${vw.toFixed(1)}" height="${vh.toFixed(1)}" fill="#e6f2fa"/>
      ${statesSvg}${polysSvg}${dots}
    </svg>`;
  }

  return '<div class="bl-empty-chart">Sem coordenadas geográficas neste recorte.</div>';
}

function buildDailyBarSvg(items) {
  const counts = new Map();
  for (const x of items) {
    const dt = String(x.d.data_ocorrencia || '').slice(0, 10) || 'Sem data';
    counts.set(dt, (counts.get(dt) || 0) + 1);
  }
  const entries = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-12);
  if (!entries.length) return '<div class="bl-empty-chart">Sem histórico diário.</div>';

  const W = 380, H = 155, M = { l: 30, r: 10, t: 18, b: 28 };
  const pw = W - M.l - M.r, ph = H - M.t - M.b;
  const maxV = Math.max(1, ...entries.map(e => e[1]));
  const bw = Math.min(28, (pw / entries.length) * 0.68);
  const step = pw / entries.length;

  let bars = '';
  for (let i = 0; i <= 3; i++) {
    const y = M.t + (ph * i) / 3;
    const val = Math.round(maxV * (1 - i / 3));
    bars += `<line x1="${M.l}" y1="${y.toFixed(1)}" x2="${W - M.r}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="0.8"/>`;
    bars += `<text x="${M.l - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="#6b7280">${val}</text>`;
  }

  entries.forEach(([dt, cnt], idx) => {
    const h = (cnt / maxV) * ph;
    const x = M.l + idx * step + (step - bw) / 2;
    const y = M.t + ph - h;
    const isLast = idx === entries.length - 1;
    const lbl = /^\d{4}-\d{2}-\d{2}$/.test(dt) ? `${dt.slice(8, 10)}/${dt.slice(5, 7)}` : dt.slice(0, 6);
    bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="2" fill="${isLast ? '#c84b1d' : '#3b82f6'}"/>`;
    bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="700" fill="#1f2937">${cnt}</text>`;
    bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="8" fill="#6b7280">${esc(lbl)}</text>`;
  });

  return `<svg viewBox="0 0 ${W} ${H}" class="bl-svg" role="img" aria-label="Ocorrências por data">${bars}</svg>`;
}

function buildBoletimDocumentHtml(rawDenuncias, { title = 'Boletim de Monitoramento', scopeLabel = 'Todas as ocorrências', includeDetails = false, highlightPolys = [] } = {}) {
  const ts = nowBrasilia();
  const enriched = (rawDenuncias || []).map(d => ({ d, m: parseMetricsFromDesc(d) }));
  const total = enriched.length;
  const queimadas = enriched.filter(x => x.d.tipo === 'queimada');
  const verificadas = enriched.filter(x => x.d.status === 'verificado');
  const totalArea = enriched.reduce((s, x) => s + x.m.areaKm2, 0);
  const maxFrp = enriched.reduce((m, x) => Math.max(m, x.m.frp), 0);
  const totalFocosSat = enriched.reduce((s, x) => s + (x.m.focos > 1 ? x.m.focos : 0), 0);

  // Ranking por local/município
  const byLocal = new Map();
  for (const x of enriched) {
    const k = x.m.local;
    const cur = byLocal.get(k) || { local: k, eventos: 0, area: 0, focos: 0, maxFrp: 0 };
    cur.eventos += 1;
    cur.area += x.m.areaKm2;
    cur.focos += x.m.focos;
    if (x.m.frp > cur.maxFrp) cur.maxFrp = x.m.frp;
    byLocal.set(k, cur);
  }
  const topLocais = [...byLocal.values()].sort((a, b) => (b.area - a.area) || (b.focos - a.focos) || (b.eventos - a.eventos));

  // Distribuição por fonte
  const byFonte = new Map();
  for (const x of enriched) byFonte.set(x.m.fonte, (byFonte.get(x.m.fonte) || 0) + 1);
  const fontes = [...byFonte.entries()].sort((a, b) => b[1] - a[1]);

  // Distribuição por tipo
  const byTipo = new Map();
  for (const x of enriched) {
    const lbl = `${x.d.tipoEmoji || '⚠️'} ${x.d.tipoLabel || x.d.tipo || 'Alerta'}`;
    byTipo.set(lbl, (byTipo.get(lbl) || 0) + 1);
  }
  const tipos = [...byTipo.entries()].sort((a, b) => b[1] - a[1]);

  // Áreas protegidas citadas
  const ucs = new Map(), tis = new Map(), quils = new Map();
  for (const x of enriched) {
    if (x.m.uc) ucs.set(x.m.uc, (ucs.get(x.m.uc) || 0) + (x.m.areaKm2 || 1));
    if (x.m.ti) tis.set(x.m.ti, (tis.get(x.m.ti) || 0) + (x.m.areaKm2 || 1));
    if (x.m.quil) quils.set(x.m.quil, (quils.get(x.m.quil) || 0) + (x.m.areaKm2 || 1));
  }

  // Top 10 eventos mais graves
  const top10 = enriched.slice().sort((a, b) => b.m.score - a.m.score).slice(0, 10);
  const top10Ids = new Map(top10.map((x, i) => [x.d.id, i + 1]));

  const origin = location.origin || 'https://etnias.site';
  const crestUrl = `${origin}/assets/opy/icons/guardiao.png`;
  const logoUrl = `${origin}/assets/opy/icon-192.png`;
  const cssUrl = `${origin}/assets/guardiao-boletim-print.css?v=20270102v1`;

  const top3Str = topLocais.slice(0, 3).map(l => `<strong>${esc(l.local)}</strong>${l.area > 0 ? ` (${fmtDec(l.area, 1)} km²)` : l.focos > 1 ? ` (${fmtInt(l.focos)} focos)` : ` (${l.eventos})`}`).join(', ');
  const fontesStr = fontes.map(([f, n]) => `<strong>${esc(f)}</strong> (${n})`).join(' · ');

  const totalPages = includeDetails ? 3 : 2;

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${esc(title)} · Guardião da Floresta (${esc(ts.data)})</title>
<link rel="stylesheet" href="${esc(cssUrl)}">
</head>
<body>
  <!-- PÁGINA 1 -->
  <section class="bl-page">
    <header class="bl-head">
      <div class="bl-head-l">
        <img class="bl-crest" src="${esc(crestUrl)}" alt="Guardião da Floresta">
        <div>
          <div class="bl-kicker">ETNIAS.SITE · GUARDIÃO DA FLORESTA · MONITORAMENTO TERRITORIAL</div>
          <h1 class="bl-title">${esc(title)} · <span>${esc(scopeLabel)}</span></h1>
        </div>
      </div>
      <div class="bl-head-r">
        <div>
          <div class="bl-date-big">${esc(ts.data)}</div>
          <div class="bl-date-sub">Data de emissão:<br>${esc(ts.full)}</div>
        </div>
        <img class="bl-logo" src="${esc(logoUrl)}" alt="Etnias.site">
      </div>
    </header>

    <div class="bl-summary">
      <ul>
        <li><strong>${fmtInt(total)} ocorrências</strong> consolidadas neste recorte, sendo <strong>${fmtInt(queimadas.length)} de queimadas/incêndios</strong> e <strong>${fmtInt(verificadas.length)} verificadas</strong>${totalFocosSat > 0 ? ` (${fmtInt(totalFocosSat)} focos/detecções de satélite agregados)` : ''}.</li>
        ${totalArea > 0 ? `<li><strong>Área estimada somada em eventos ativos/monitorados:</strong> ${fmtDec(totalArea, 1)} km²${maxFrp > 0 ? ` · Potência radiativa máxima (FRP): <strong>${fmtDec(maxFrp, 1)} MW</strong>` : ''}.</li>` : ''}
        ${top3Str ? `<li><strong>Principais municípios / territórios no recorte:</strong> ${top3Str}.</li>` : ''}
        <li><strong>Fontes consolidadas:</strong> ${fontesStr || 'Guardião da Floresta (Etnias.site)'}.</li>
      </ul>
    </div>

    <div class="bl-kpis">
      <div class="bl-kpi">
        <div class="bl-kpi-lbl">Ocorrências no recorte</div>
        <div class="bl-kpi-val">${fmtInt(total)}</div>
        <div class="bl-kpi-sub">registros consolidados</div>
      </div>
      <div class="bl-kpi is-red">
        <div class="bl-kpi-lbl">Queimadas / Incêndios</div>
        <div class="bl-kpi-val">${fmtInt(queimadas.length)}</div>
        <div class="bl-kpi-sub">${total ? Math.round((queimadas.length / total) * 100) : 0}% do recorte</div>
      </div>
      <div class="bl-kpi">
        <div class="bl-kpi-lbl">Alertas verificados</div>
        <div class="bl-kpi-val">${fmtInt(verificadas.length)}</div>
        <div class="bl-kpi-sub">curadoria / satélite</div>
      </div>
      <div class="bl-kpi is-terra">
        <div class="bl-kpi-lbl">Área estimada (eventos)</div>
        <div class="bl-kpi-val">${totalArea > 0 ? `${fmtDec(totalArea, 0)} km²` : '—'}</div>
        <div class="bl-kpi-sub">CENSIPAM / campo</div>
      </div>
      <div class="bl-kpi is-amber">
        <div class="bl-kpi-lbl">FRP máx. registrada</div>
        <div class="bl-kpi-val">${maxFrp > 0 ? `${fmtDec(maxFrp, 1)} MW` : '—'}</div>
        <div class="bl-kpi-sub">INPE / NASA FIRMS</div>
      </div>
      <div class="bl-kpi is-blue">
        <div class="bl-kpi-lbl">Locais monitorados</div>
        <div class="bl-kpi-val">${fmtInt(byLocal.size)}</div>
        <div class="bl-kpi-sub">${fmtInt(ucs.size + tis.size + quils.size)} áreas protegidas</div>
      </div>
    </div>

    <div class="bl-grid2">
      <div>
        <div class="bl-card">
          <div class="bl-card-head">
            <h3>Distribuição geográfica das ocorrências</h3>
            <span class="bl-card-note">consulta de ${esc(ts.data)} ${esc(ts.hora)}</span>
          </div>
          ${buildSvgMap(enriched, top10Ids, highlightPolys)}
          <div class="bl-legend">
            <span><i class="bl-dot bl-dot-fire"></i>Queimada (${fmtInt(queimadas.length)})</span>
            <span><i class="bl-dot bl-dot-top"></i>Top 10 críticos (nº da lista)</span>
            <span><i class="bl-dot bl-dot-other"></i>Outras ocorrências (${fmtInt(total - queimadas.length)})</span>
          </div>
          <table class="bl-tbl">
            <thead>
              <tr><th>Município / Território</th><th class="num">Registros</th><th class="num">Focos</th><th class="num">Área (km²)</th></tr>
            </thead>
            <tbody>
              ${topLocais.slice(0, 11).map(l => `<tr>
                <td><strong>${esc(l.local)}</strong></td>
                <td class="num">${fmtInt(l.eventos)}</td>
                <td class="num">${l.focos > 1 ? fmtInt(l.focos) : '—'}</td>
                <td class="num">${l.area > 0 ? fmtDec(l.area, 1) : '—'}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <div class="bl-card">
          <div class="bl-card-head">
            <h3>Atividade por data de registro</h3>
            <span class="bl-card-note">Guardião da Floresta</span>
          </div>
          ${buildDailyBarSvg(enriched)}
        </div>

        <div class="bl-card">
          <div class="bl-card-head">
            <h3>Distribuição por fonte oficial</h3>
            <span class="bl-card-note">origem dos dados</span>
          </div>
          <table class="bl-tbl">
            <thead><tr><th>Fonte</th><th class="bl-col-bar">Proporção</th><th class="num">Qtd.</th><th class="num">%</th></tr></thead>
            <tbody>
              ${fontes.map(([f, n]) => {
                const pct = total ? Math.round((n / total) * 100) : 0;
                return `<tr>
                  <td>${esc(f)}</td>
                  <td><svg viewBox="0 0 100 8" class="bl-bar-svg" aria-hidden="true"><rect x="0" y="0" width="100" height="8" rx="4" fill="#f1f5f9"/><rect x="0" y="0" width="${pct}" height="8" rx="4" fill="#c84b1d"/></svg></td>
                  <td class="num"><strong>${fmtInt(n)}</strong></td>
                  <td class="num">${pct}%</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div class="bl-card">
          <div class="bl-card-head">
            <h3>Ocorrências por categoria</h3>
            <span class="bl-card-note">classificação</span>
          </div>
          <table class="bl-tbl">
            <thead><tr><th>Categoria</th><th class="num">Registros</th><th class="num">%</th></tr></thead>
            <tbody>
              ${tipos.map(([t, n]) => `<tr>
                <td>${esc(t)}</td>
                <td class="num"><strong>${fmtInt(n)}</strong></td>
                <td class="num">${total ? Math.round((n / total) * 100) : 0}%</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <footer class="bl-foot">
      <span>Guardião da Floresta · Etnias.site (Monitoramento Territorial Soberano)</span>
      <span>Página 1 de ${totalPages} · Gerado em ${esc(ts.full)}</span>
    </footer>
  </section>

  <!-- PÁGINA 2: TOP 10 GRAVES + ÁREAS PROTEGIDAS -->
  <section class="bl-page">
    <header class="bl-head">
      <div class="bl-head-l">
        <img class="bl-crest" src="${esc(crestUrl)}" alt="Guardião da Floresta">
        <div>
          <div class="bl-kicker">GUARDIÃO DA FLORESTA · DETALHAMENTO PRIORITÁRIO</div>
          <h1 class="bl-title">Eventos mais graves e territórios · <span>${esc(scopeLabel)}</span></h1>
        </div>
      </div>
      <div class="bl-head-r">
        <div class="bl-date-sub">${esc(ts.data)} · página 2 de ${totalPages}</div>
      </div>
    </header>

    <div class="bl-card">
      <div class="bl-card-head">
        <h3>Os 10 registros prioritários do recorte</h3>
        <span class="bl-card-note">ordenados por área atingida, potência radiativa (FRP), focos e persistência</span>
      </div>
      <table class="bl-tbl">
        <thead>
          <tr><th>#</th><th>Município / Local</th><th>Data</th><th>Fonte</th><th class="num">Área / Focos</th><th class="num">FRP / Dias</th><th>Coordenadas</th><th>Territórios / Observação</th></tr>
        </thead>
        <tbody>
          ${top10.map((x, idx) => {
            const rankCls = idx < 3 ? '' : idx < 6 ? ' is-med' : ' is-low';
            const terr = [x.m.ti && `TI: ${x.m.ti}`, x.m.quil && `Quilombo: ${x.m.quil}`, x.m.uc && `UC: ${x.m.uc}`, x.m.assent && `Assent.: ${x.m.assent}`].filter(Boolean).join(' · ') || '—';
            const coord = (Number.isFinite(Number(x.d.latitude)) && Number.isFinite(Number(x.d.longitude)))
              ? `${Number(x.d.latitude).toFixed(3)}, ${Number(x.d.longitude).toFixed(3)}` : '—';
            return `<tr>
              <td><span class="bl-rank${rankCls}">${idx + 1}</span></td>
              <td><strong>${esc(x.m.local)}</strong><br><span class="bl-badge ${x.d.tipo === 'queimada' ? 'is-fire' : ''}">${esc(x.d.tipoLabel || x.d.tipo)}</span></td>
              <td class="num">${esc(fmtDateBR(x.d.data_ocorrencia))}</td>
              <td>${esc(x.m.fonte)}</td>
              <td class="num">${x.m.areaKm2 > 0 ? `<strong>${fmtDec(x.m.areaKm2, 1)} km²</strong>` : x.m.focos > 1 ? `<strong>${fmtInt(x.m.focos)} focos</strong>` : '1 reg.'}</td>
              <td class="num">${x.m.frp > 0 ? `${fmtDec(x.m.frp, 1)} MW` : x.m.dias > 0 ? `${x.m.dias} dias` : '—'}</td>
              <td class="num">${esc(coord)}</td>
              <td>${esc(terr.slice(0, 140))}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>

    <div class="bl-grid2">
      <div class="bl-card">
        <div class="bl-card-head">
          <h3>Áreas protegidas e territórios citados</h3>
          <span class="bl-card-note">Terras Indígenas, UCs e Quilombos</span>
        </div>
        ${(tis.size + ucs.size + quils.size) === 0
          ? '<p class="bl-card-note">Nenhuma Terra Indígena, Unidade de Conservação ou Território Quilombola explicitamente citado nas descrições deste recorte.</p>'
          : `<table class="bl-tbl">
              <thead><tr><th>Categoria / Território</th><th class="num">Área / Ocorr.</th></tr></thead>
              <tbody>
                ${[...tis.entries()].map(([k, v]) => `<tr><td><strong>Terra Indígena:</strong> ${esc(k)}</td><td class="num">${fmtDec(v, 1)}</td></tr>`).join('')}
                ${[...quils.entries()].map(([k, v]) => `<tr><td><strong>Quilombola:</strong> ${esc(k)}</td><td class="num">${fmtDec(v, 1)}</td></tr>`).join('')}
                ${[...ucs.entries()].slice(0, 10).map(([k, v]) => `<tr><td><strong>UC:</strong> ${esc(k)}</td><td class="num">${fmtDec(v, 1)}</td></tr>`).join('')}
              </tbody>
            </table>`
        }
      </div>

      <div class="bl-card">
        <div class="bl-card-head">
          <h3>Fontes, metodologia e encaminhamento</h3>
          <span class="bl-card-note">referências oficiais</span>
        </div>
        <p class="bl-method-p">
          Este boletim consolida os alertas territoriais registrados no <strong>Guardião da Floresta (Etnias.site)</strong>, integrando registros comunitários verificados com dados oficiais de satélite:
        </p>
        <ul class="bl-method-ul">
          <li><strong>INPE · BDQueimadas:</strong> focos de calor diários por satélite (NOAA-20, NOAA-21, GOES-19, Aqua/Terra) — <em>data.inpe.br/queimadas/bdqueimadas</em>.</li>
          <li><strong>CENSIPAM · Painel do Fogo:</strong> eventos ativos de fogo, área estimada (km²), persistência e cruzamento fundiário — <em>panorama.sipam.gov.br/painel-do-fogo</em>.</li>
          <li><strong>NASA · FIRMS:</strong> detecções térmicas VIIRS 375 m e MODIS — <em>firms.modaps.eosdis.nasa.gov</em>.</li>
        </ul>
        <p class="bl-method-note">
          Documento gerado automaticamente para apoio a lideranças indígenas, brigadas comunitárias, Defesa Civil, Corpo de Bombeiros, SEMAS, IBAMA e Ministério Público.
        </p>
      </div>
    </div>

    <footer class="bl-foot">
      <span>Guardião da Floresta · Etnias.site · https://etnias.site/guardiao/</span>
      <span>Página 2 de ${totalPages} · Gerado em ${esc(ts.full)}</span>
    </footer>
  </section>

  ${includeDetails ? `
  <!-- PÁGINA 3: FICHAS COMPLETAS -->
  <section class="bl-page">
    <header class="bl-head">
      <div class="bl-head-l">
        <div>
          <div class="bl-kicker">GUARDIÃO DA FLORESTA · ANEXO DE FICHAS</div>
          <h1 class="bl-title">Detalhamento completo das ocorrências · <span>(${fmtInt(Math.min(enriched.length, 40))} registros)</span></h1>
        </div>
      </div>
      <div class="bl-head-r"><div class="bl-date-sub">${esc(ts.data)} · página 3 de 3</div></div>
    </header>
    ${enriched.slice(0, 40).map((x, idx) => `
      <article class="bl-ficha">
        <div class="bl-ficha-top">
          <span>#${idx + 1} · ${esc(x.d.tipoEmoji || '🔥')} ${esc(x.d.tipoLabel || x.d.tipo)} — ${esc(x.m.local)}</span>
          <span class="bl-badge">${esc(x.d.status === 'verificado' ? '✓ Verificada' : (x.d.status || 'Aprovada'))}</span>
        </div>
        <div class="bl-ficha-meta">${esc(fmtDateBR(x.d.data_ocorrencia))} · Fonte: ${esc(x.m.fonte)} · Coordenadas: ${Number.isFinite(Number(x.d.latitude)) ? `${Number(x.d.latitude).toFixed(4)}, ${Number(x.d.longitude).toFixed(4)}` : '—'}</div>
        <p>${esc(x.d.descricao || '')}</p>
      </article>
    `).join('')}
    <footer class="bl-foot">
      <span>Guardião da Floresta · Etnias.site</span>
      <span>Página 3 de 3 · Gerado em ${esc(ts.full)}</span>
    </footer>
  </section>` : ''}
</body>
</html>`;
}

function open(allDenuncias, { defaultScope = 'all', title = 'Boletim de Monitoramento', terras = [], roleInfo = null } = {}) {
  const isGeneralAdmin = !!roleInfo?.isGeneralAdmin;
  const isLideranca = !isGeneralAdmin && !!roleInfo?.isActive && roleInfo?.role === 'lideranca';
  if (!isGeneralAdmin && !isLideranca) return;

  const existing = document.getElementById('gf-boletim-dialog');
  if (existing) existing.remove();

  const dlg = document.createElement('dialog');
  dlg.id = 'gf-boletim-dialog';
  dlg.className = 'gf-boletim-dlg';
  dlg.setAttribute('aria-label', 'Boletim Imprimível do Guardião da Floresta');

  // Liderança vê exclusivamente as terras demarcadas sob sua responsabilidade no Painel Admin
  const terrIds = Array.isArray(roleInfo?.territoriosIds) ? roleInfo.territoriosIds : [];
  const povoId = roleInfo?.povoId || '';
  const scopedTerras = isGeneralAdmin
    ? terras
    : terras.filter(t => terrIds.includes(t.id) || (povoId && t.povo_id === povoId));

  let region = isGeneralAdmin
    ? 'all'
    : (scopedTerras.length === 1 ? `terra:${scopedTerras[0].id}` : (scopedTerras.length > 1 ? 'my_terras' : 'none'));
  let scope = defaultScope;
  let includeDetails = false;

  const matchesTerra = (d, t) => {
    if (!t) return false;
    if (d.terraId && d.terraId === t.id) return true;
    if (t.povo_id && d.povoId && d.povoId === t.povo_id) return true;
    const la = Number(d.latitude), lo = Number(d.longitude);
    if (Number.isFinite(la) && Number.isFinite(lo) && Array.isArray(t.coordenadas) && t.coordenadas.length >= 3) {
      return nearPolygon(la, lo, t.coordenadas, 0.15);
    }
    return false;
  };

  const filterList = () => {
    let src = Array.isArray(allDenuncias) ? allDenuncias : [];
    let regLabel = '';
    const highlightPolys = [];

    if (region === 'none') {
      return { list: [], label: 'Sem terra demarcada vinculada', highlightPolys: [] };
    } else if (region === 'my_terras') {
      regLabel = roleInfo?.povoNome ? `Terras · ${roleInfo.povoNome}` : 'Minhas terras demarcadas';
      for (const t of scopedTerras) {
        if (Array.isArray(t.coordenadas) && t.coordenadas.length >= 3) highlightPolys.push({ nome: t.nome, coords: t.coordenadas });
      }
      src = src.filter(d => scopedTerras.some(t => matchesTerra(d, t)));
    } else if (region.startsWith('uf:') && isGeneralAdmin) {
      const uf = region.slice(3);
      regLabel = `Estado · ${uf}`;
      const reUf = new RegExp(`\\b${uf}\\b|\\(${uf}\\)|-\\s*${uf}\\b`, 'i');
      src = src.filter(d => reUf.test(`${d.comunidade || ''} ${d.terraNome || ''} ${d.descricao || ''}`));
    } else if (region === 'marajo' && isGeneralAdmin) {
      regLabel = 'Marajó e Ilhas';
      src = src.filter(d => {
        const la = Number(d.latitude), lo = Number(d.longitude);
        const inBox = Number.isFinite(la) && Number.isFinite(lo) && la >= -2.55 && la <= 1.10 && lo >= -52.40 && lo <= -47.60;
        return inBox || /maraj[oó]/i.test(`${d.comunidade || ''} ${d.descricao || ''}`);
      });
    } else if (region.startsWith('terra:')) {
      const tid = region.slice(6);
      const t = scopedTerras.find(x => x.id === tid);
      if (t) {
        regLabel = t.nome;
        if (Array.isArray(t.coordenadas) && t.coordenadas.length >= 3) {
          highlightPolys.push({ nome: t.nome, coords: t.coordenadas });
        }
        src = src.filter(d => matchesTerra(d, t));
      } else {
        src = [];
      }
    }

    let scopeLbl = 'Geral';
    if (scope === 'queimada') { src = src.filter(d => d.tipo === 'queimada'); scopeLbl = 'Queimadas'; }
    else if (scope === 'censipam') { src = src.filter(d => /CENSIPAM|Painel do Fogo/i.test(d.autor_nome || '')); scopeLbl = 'CENSIPAM'; }
    else if (scope === 'inpe') { src = src.filter(d => /INPE|BDQueimadas/i.test(d.autor_nome || '')); scopeLbl = 'INPE'; }
    else if (scope === 'nasa') { src = src.filter(d => /NASA|FIRMS/i.test(d.autor_nome || '')); scopeLbl = 'NASA FIRMS'; }
    else if (scope === 'comunidade') { src = src.filter(d => !/CENSIPAM|INPE|NASA|FIRMS/i.test(d.autor_nome || '')); scopeLbl = 'Comunidade'; }

    const label = regLabel ? `${regLabel} (${scopeLbl})` : (scopeLbl === 'Geral' ? 'Monitoramento Geral' : scopeLbl);
    return { list: src, label, highlightPolys };
  };

  const bar = document.createElement('header');
  bar.className = 'gf-boletim-bar';
  const titleEl = document.createElement('strong');
  titleEl.textContent = isLideranca ? 'Boletim da Liderança (A4 / PDF)' : 'Boletim Imprimível (A4 / PDF)';

  const controls = document.createElement('div');
  controls.className = 'gf-boletim-controls';

  const regSel = document.createElement('select');
  regSel.setAttribute('aria-label', 'Região ou terra demarcada');
  if (isGeneralAdmin) {
    regSel.append(new Option('Total geral (Brasil inteiro)', 'all'));
    regSel.append(new Option('Ilha do Marajó e entorno', 'marajo'));
    if (scopedTerras.length) {
      const og = document.createElement('optgroup');
      og.label = 'Terras demarcadas (Admin)';
      scopedTerras.forEach(t => og.append(new Option(`Terra: ${t.nome}`, `terra:${t.id}`)));
      regSel.append(og);
    }
    const ogUf = document.createElement('optgroup');
    ogUf.label = 'Por Estado (UF)';
    ['PA', 'AP', 'AM', 'MT', 'MA', 'RO', 'RR', 'TO', 'AC', 'SP', 'MG', 'BA', 'GO', 'MS', 'RJ', 'PR', 'SC', 'RS', 'CE', 'PE', 'PI', 'DF'].forEach(u => ogUf.append(new Option(`Estado: ${u}`, `uf:${u}`)));
    regSel.append(ogUf);
  } else {
    if (scopedTerras.length > 1) regSel.append(new Option(`Todas as minhas terras (${scopedTerras.length})`, 'my_terras'));
    if (scopedTerras.length) {
      scopedTerras.forEach(t => regSel.append(new Option(`Terra: ${t.nome}`, `terra:${t.id}`)));
    } else {
      regSel.append(new Option('Nenhuma terra demarcada vinculada', 'none'));
    }
  }
  regSel.value = region;

  const sel = document.createElement('select');
  sel.setAttribute('aria-label', 'Recorte do boletim');
  [
    ['all', 'Todas as ocorrências'],
    ['queimada', 'Só Queimadas / Incêndios'],
    ['censipam', 'Só CENSIPAM · Painel do Fogo'],
    ['inpe', 'Só INPE · BDQueimadas'],
    ['nasa', 'Só NASA · FIRMS'],
    ['comunidade', 'Só Comunidade Etnias']
  ].forEach(([v, l]) => sel.append(new Option(l, v)));
  sel.value = scope;

  const chkWrap = document.createElement('label');
  chkWrap.className = 'gf-boletim-chk';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chkWrap.append(chk, document.createTextNode(' Incluir fichas'));

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'opy-primary gf-boletim-print-btn';
  printBtn.textContent = 'Imprimir / Salvar PDF';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'preview-secondary gf-boletim-close-btn';
  closeBtn.textContent = 'Fechar';
  closeBtn.onclick = () => { dlg.close(); dlg.remove(); };

  controls.append(regSel, sel, chkWrap, printBtn, closeBtn);
  bar.append(titleEl, controls);

  const frame = document.createElement('iframe');
  frame.className = 'gf-boletim-frame';
  frame.title = 'Pré-visualização do Boletim A4';

  const refresh = () => {
    const { list, label, highlightPolys } = filterList();
    const html = buildBoletimDocumentHtml(list, { title, scopeLabel: label, includeDetails, highlightPolys });
    frame.srcdoc = html;
  };

  regSel.onchange = () => { region = regSel.value; refresh(); };
  sel.onchange = () => { scope = sel.value; refresh(); };
  chk.onchange = () => { includeDetails = chk.checked; refresh(); };
  printBtn.onclick = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      const { list, label, highlightPolys } = filterList();
      const w = window.open('', '_blank', 'width=960,height=1100');
      if (w) {
        w.document.open();
        w.document.write(buildBoletimDocumentHtml(list, { title, scopeLabel: label, includeDetails, highlightPolys }));
        w.document.close();
        setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 350);
      }
    }
  };

  dlg.append(bar, frame);
  document.body.append(dlg);
  refresh();
  dlg.showModal();
}

window.OpyGuardiaoBoletim = { open, buildBoletimDocumentHtml, parseMetricsFromDesc };
})();
