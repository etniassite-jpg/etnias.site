// Pesquisa automatizada de focos de incêndio para o Painel Administrativo do Guardião da Floresta.
// Restrita a Admin Geral e Lideranças ativas; nunca expõe nomes de portais externos na interface.

const UF_LIST = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];
const UF_NAMES = {
  AC: 'ACRE', AL: 'ALAGOAS', AM: 'AMAZONAS', AP: 'AMAPA', BA: 'BAHIA', CE: 'CEARA',
  DF: 'DISTRITO FEDERAL', ES: 'ESPIRITO SANTO', GO: 'GOIAS', MA: 'MARANHAO', MG: 'MINAS GERAIS',
  MS: 'MATO GROSSO DO SUL', MT: 'MATO GROSSO', PA: 'PARA', PB: 'PARAIBA', PE: 'PERNAMBUCO',
  PI: 'PIAUI', PR: 'PARANA', RJ: 'RIO DE JANEIRO', RN: 'RIO GRANDE DO NORTE', RO: 'RONDONIA',
  RR: 'RORAIMA', RS: 'RIO GRANDE DO SUL', SC: 'SANTA CATARINA', SE: 'SERGIPE', SP: 'SAO PAULO', TO: 'TOCANTINS'
};

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const dedupCsv = s => [...new Set(String(s || '').split(',').map(x => x.trim()).filter(Boolean))].join(', ');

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

function ringBounds(ring, bufferDeg = 0.12) {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const [la, lo] of ring || []) {
    if (la < minLat) minLat = la; if (la > maxLat) maxLat = la;
    if (lo < minLon) minLon = lo; if (lo > maxLon) maxLon = lo;
  }
  if (!Number.isFinite(minLat)) return null;
  return { minLat: minLat - bufferDeg, maxLat: maxLat + bufferDeg, minLon: minLon - bufferDeg, maxLon: maxLon + bufferDeg };
}

function matchTerra(lat, lon, terra) {
  if (!terra || !Array.isArray(terra.coordenadas) || terra.coordenadas.length < 3) return false;
  if (pointInRing(lat, lon, terra.coordenadas)) return true;
  const b = ringBounds(terra.coordenadas, 0.15);
  return !!b && lat >= b.minLat && lat <= b.maxLat && lon >= b.minLon && lon <= b.maxLon;
}

async function fetchEventsForUf(uf, fetchImpl) {
  const url = `https://panorama.sipam.gov.br/painel-do-fogo/api/v1/eventos?sigla_estado=${encodeURIComponent(uf)}`;
  try {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(12000), headers: { accept: 'application/json' } });
    if (!r.ok) return [];
    const arr = await r.json();
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function fetchDailyHotspots(dias, fetchImpl) {
  const base = 'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/';
  try {
    const idxRes = await fetchImpl(base, { signal: AbortSignal.timeout(10000) });
    if (!idxRes.ok) return [];
    const html = await idxRes.text();
    const files = [...html.matchAll(/href="(focos_diario_br_\d{8}\.csv)"/gi)].map(m => m[1]).sort().slice(-dias);
    const texts = await Promise.all(files.map(async f => {
      try {
        const r = await fetchImpl(base + f, { signal: AbortSignal.timeout(12000) });
        return r.ok ? r.text() : '';
      } catch { return ''; }
    }));
    const rows = [];
    for (const txt of texts) {
      const lines = txt.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) continue;
      const h = lines[0].split(',').map(x => x.trim().toLowerCase());
      const iLat = h.indexOf('lat'), iLon = h.indexOf('lon'), iDt = h.indexOf('data_hora_gmt');
      const iMuni = h.indexOf('municipio'), iEst = h.indexOf('estado'), iMid = h.indexOf('municipio_id');
      const iFrp = h.indexOf('frp'), iRisco = h.indexOf('risco_fogo');
      if (iLat < 0 || iLon < 0) continue;
      for (let i = 1; i < lines.length; i++) {
        const p = lines[i].split(',');
        const lat = Number(p[iLat]), lon = Number(p[iLon]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        rows.push({
          lat, lon,
          dt: String(p[iDt] || '').slice(0, 10),
          muni: String(p[iMuni] || '').trim(),
          est: String(p[iEst] || '').trim(),
          mid: String(p[iMid] || '').trim(),
          frp: Number(p[iFrp]) || 0,
          risco: p[iRisco] !== '' && p[iRisco] != null ? Number(p[iRisco]) : null
        });
      }
    }
    return rows;
  } catch {
    return [];
  }
}

async function fetchThermalClusters(dias, fetchImpl) {
  const url = dias <= 1
    ? 'https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_South_America_24h.csv'
    : 'https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_South_America_7d.csv';
  try {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return [];
    const lines = (await r.text()).split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return [];
    const h = lines[0].split(',').map(x => x.trim().toLowerCase());
    const iLat = h.indexOf('latitude'), iLon = h.indexOf('longitude');
    const iDt = h.indexOf('acq_date'), iFrp = h.indexOf('frp');
    if (iLat < 0 || iLon < 0) return [];
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const p = lines[i].split(',');
      const lat = Number(p[iLat]), lon = Number(p[iLon]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      rows.push({ lat, lon, dt: String(p[iDt] || '').slice(0, 10), frp: Number(p[iFrp]) || 0 });
    }
    return rows;
  } catch {
    return [];
  }
}

export async function searchSatelliteFires({ terra = null, uf = '', municipio = '', dias = 3 } = {}, { fetchImpl = fetch } = {}) {
  const cleanUf = UF_LIST.includes(String(uf || '').toUpperCase()) ? String(uf).toUpperCase() : '';
  const cleanMuni = norm(municipio);
  const safeDias = Math.max(1, Math.min(7, Number(dias) || 3));
  const terraUf = terra?.uf && UF_LIST.includes(String(terra.uf).toUpperCase()) ? String(terra.uf).toUpperCase() : '';
  const ufsToQuery = cleanUf ? [cleanUf] : (terraUf ? [terraUf] : (terra ? ['PA', 'AP', 'AM', 'MT', 'MA', 'RO', 'RR', 'TO', 'SP'] : ['PA']));

  const [evLists, dailyRows, thermalRows] = await Promise.all([
    Promise.all(ufsToQuery.slice(0, 4).map(u => fetchEventsForUf(u, fetchImpl))),
    fetchDailyHotspots(safeDias, fetchImpl),
    terra ? fetchThermalClusters(safeDias, fetchImpl) : Promise.resolve([])
  ]);

  const results = [];

  // 1. Eventos consolidados (com área e persistência)
  for (const list of evLists) {
    for (const p of list) {
      const lat = Number(p.latitude), lon = Number(p.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const muniStr = dedupCsv(p.municipio);
      if (terra && !matchTerra(lat, lon, terra)) continue;
      if (cleanMuni && !norm(muniStr).includes(cleanMuni)) continue;
      const areaKm2 = Number(p.area_total_evento) || 0;
      const diasAtivo = Number(p.persistencia_dias) || 0;
      const statusEv = p.status_evento || 'Ativo';
      const uc = dedupCsv(p.unidade_conservacao);
      const ti = dedupCsv(p.terra_indigena);
      const quil = dedupCsv(p.quilombola);
      const dt = String(p.dt_ultima_visao || p.dt_maxima || new Date().toISOString()).slice(0, 10);

      const parts = [`Evento de incêndio (${statusEv}) detectado por monitoramento orbital em ${muniStr || (terra?.nome || 'região monitorada')}.`];
      if (areaKm2 > 0) parts.push(`Área estimada: ${areaKm2.toFixed(2).replace('.', ',')} km².`);
      if (diasAtivo > 0) parts.push(`Persistência: ${diasAtivo} dia(s) ativo.`);
      if (ti) parts.push(`Terra Indígena: ${ti}.`);
      if (quil) parts.push(`Território Quilombola: ${quil}.`);
      if (uc) parts.push(`Unidade de Conservação: ${uc}.`);

      results.push({
        id: `sat-ev-${p.id_evento || `${lat.toFixed(3)}-${lon.toFixed(3)}`}`,
        comunidade: terra ? `${terra.nome} · ${muniStr || terra.uf || ''}`.replace(/ · $/, '') : (muniStr || 'Região monitorada'),
        municipio: muniStr || '',
        data_ocorrencia: /^\d{4}-\d{2}-\d{2}$/.test(dt) ? dt : new Date().toISOString().slice(0, 10),
        latitude: Math.round(lat * 10000) / 10000,
        longitude: Math.round(lon * 10000) / 10000,
        areaKm2: Math.round(areaKm2 * 100) / 100,
        diasAtivo,
        focos: 1,
        frp: 0,
        terraId: terra?.id || '',
        terraNome: terra?.nome || '',
        descricao: parts.join(' '),
        score: (statusEv === 'Ativo' ? 1000 : 0) + areaKm2 * 10 + diasAtivo * 5
      });
    }
  }

  // 2. Focos de calor agrupados por município
  const byMuni = new Map();
  const ufFullName = cleanUf ? UF_NAMES[cleanUf] : '';
  for (const r of dailyRows) {
    if (terra) {
      if (!matchTerra(r.lat, r.lon, terra)) continue;
    } else if (ufFullName && norm(r.est) !== ufFullName) {
      continue;
    }
    if (cleanMuni && !norm(r.muni).includes(cleanMuni)) continue;
    const key = r.mid || `${norm(r.muni)}-${norm(r.est)}`;
    let g = byMuni.get(key);
    if (!g) {
      const cleanName = r.muni.toLowerCase().replace(/(^|\s|-)([a-zà-ú])/g, x => x.toUpperCase()).replace(/\b(Do|Da|Dos|Das|De)\b/g, w => w.toLowerCase());
      g = { key, nome: cleanName, est: r.est, total: 0, maxFrp: 0, maxRisco: null, lat: r.lat, lon: r.lon, dt: r.dt };
      byMuni.set(key, g);
    }
    g.total += 1;
    if (r.frp >= g.maxFrp) { g.maxFrp = r.frp; g.lat = r.lat; g.lon = r.lon; }
    if (r.risco != null && (g.maxRisco == null || r.risco > g.maxRisco)) g.maxRisco = r.risco;
    if (r.dt > g.dt) g.dt = r.dt;
  }

  for (const g of byMuni.values()) {
    const dt = /^\d{4}-\d{2}-\d{2}$/.test(g.dt) ? g.dt : new Date().toISOString().slice(0, 10);
    const riscoTxt = g.maxRisco != null ? ` · Risco de fogo: ${g.maxRisco.toFixed(2).replace('.', ',')}` : '';
    const descricao = `${g.total} foco(s) de incêndio/queimada detectado(s) nos últimos ${safeDias} dia(s) em ${g.nome} (${g.est}). Potência radiativa máxima (FRP): ${g.maxFrp.toFixed(1).replace('.', ',')} MW${riscoTxt}. Registro consolidado pelo monitoramento automatizado do Guardião da Floresta.`;
    results.push({
      id: `sat-fc-${g.key}-${dt}`,
      comunidade: terra ? `${terra.nome} · ${g.nome}` : `${g.nome} (${g.est})`,
      municipio: g.nome,
      data_ocorrencia: dt,
      latitude: Math.round(g.lat * 10000) / 10000,
      longitude: Math.round(g.lon * 10000) / 10000,
      areaKm2: 0,
      diasAtivo: 0,
      focos: g.total,
      frp: Math.round(g.maxFrp * 10) / 10,
      terraId: terra?.id || '',
      terraNome: terra?.nome || '',
      descricao,
      score: g.total * 2 + g.maxFrp * 1.5
    });
  }

  // 3. Núcleos térmicos de alta resolução dentro da terra demarcada
  if (terra && thermalRows.length) {
    const tClusters = new Map();
    for (const r of thermalRows) {
      if (!matchTerra(r.lat, r.lon, terra)) continue;
      const key = `${Math.round(r.lat / 0.15)}:${Math.round(r.lon / 0.15)}`;
      let c = tClusters.get(key);
      if (!c) { c = { key, total: 0, maxFrp: 0, lat: r.lat, lon: r.lon, dt: r.dt }; tClusters.set(key, c); }
      c.total += 1;
      if (r.frp >= c.maxFrp) { c.maxFrp = r.frp; c.lat = r.lat; c.lon = r.lon; }
      if (r.dt > c.dt) c.dt = r.dt;
    }
    for (const c of [...tClusters.values()].sort((a, b) => b.maxFrp - a.maxFrp).slice(0, 12)) {
      const dt = /^\d{4}-\d{2}-\d{2}$/.test(c.dt) ? c.dt : new Date().toISOString().slice(0, 10);
      results.push({
        id: `sat-th-${terra.id}-${c.key}-${dt}`,
        comunidade: `${terra.nome} · Núcleo térmico`,
        municipio: terra.nome,
        data_ocorrencia: dt,
        latitude: Math.round(c.lat * 10000) / 10000,
        longitude: Math.round(c.lon * 10000) / 10000,
        areaKm2: 0,
        diasAtivo: 0,
        focos: c.total,
        frp: Math.round(c.maxFrp * 10) / 10,
        terraId: terra.id,
        terraNome: terra.nome,
        descricao: `Núcleo térmico de alta resolução com ${c.total} detecção(ões) em ${terra.nome}. Potência radiativa máxima (FRP): ${c.maxFrp.toFixed(1).replace('.', ',')} MW. Registro consolidado pelo monitoramento automatizado do Guardião da Floresta.`,
        score: c.maxFrp * 2 + c.total
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return {
    totalEncontrados: results.length,
    itens: results.slice(0, 60)
  };
}

export function importSatelliteFiresToState(state, actor, itens = [], now = Date.now()) {
  state.guardiao ||= {};
  state.guardiao.denuncias ||= [];
  const existingIds = new Set(state.guardiao.denuncias.map(d => d.id));
  let added = 0;
  let skipped = 0;

  for (let i = 0; i < Math.min(itens.length, 60); i++) {
    const it = itens[i];
    const id = String(it?.id || '').trim().slice(0, 90);
    const lat = Number(it?.latitude), lon = Number(it?.longitude);
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (existingIds.has(id)) { skipped += 1; continue; }
    existingIds.add(id);
    added += 1;
    state.guardiao.denuncias.unshift({
      id,
      tipo: 'queimada',
      classificacao: 'queimada',
      descricao: String(it.descricao || 'Foco de incêndio identificado por monitoramento automatizado.').slice(0, 2000),
      cosmovisao: '',
      comunidade: String(it.comunidade || it.municipio || 'Território monitorado').slice(0, 140),
      data_ocorrencia: /^\d{4}-\d{2}-\d{2}$/.test(String(it.data_ocorrencia || '')) ? it.data_ocorrencia : new Date(now).toISOString().slice(0, 10),
      latitude: Math.round(lat * 10000) / 10000,
      longitude: Math.round(lon * 10000) / 10000,
      imageIds: [],
      audioId: '',
      videoId: '',
      anonimo: false,
      authorId: actor?.id || '',
      autor_nome: 'Monitoramento Automatizado · Guardião',
      status: 'verificado',
      terraId: String(it.terraId || '').slice(0, 80),
      terraNome: String(it.terraNome || '').slice(0, 120),
      moderacaoNota: 'Registro validado via pesquisa automatizada no Painel Administrativo.',
      createdAt: now - i * 1000,
      updatedAt: now - i * 1000,
      historico: [{ at: now - i * 1000, acao: 'importado_monitoramento', por: actor?.name || 'Administração', nota: 'Foco importado via pesquisa automatizada.' }]
    });
  }
  return { added, skipped, totalDenuncias: state.guardiao.denuncias.length };
}
