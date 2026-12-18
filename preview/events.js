(function () {
'use strict';
const S = window.OpyShared;
if (!S) return;
const { $, all, make, button, api, apiGet, change, toast, showError, emptyState, openLightbox, avatarNode, openProfile, plural, readSlot } = S;

const MOD_LABELS = { presencial: 'Presencial', online: 'Online', hibrido: 'Híbrido' };
const REC_LABELS = { unico: 'Evento único', diario: 'Diário', semanal: 'Semanal', mensal: 'Mensal', personalizado: 'Personalizado' };
const fmtDateTime = ts => ts ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts)) : '';
const fmtDay = ts => ts ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(ts)) : '';
const toLocalInput = ts => {
  if (!ts) return '';
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* ---------- Gerador nativo de QR Code SVG (ISO/IEC 18004 Byte Mode v1..v4, 100% compatível com CSP) ---------- */
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x; GF_LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
function rsGen(deg) {
  let p = [1];
  for (let i = 0; i < deg; i++) {
    const q = [1, GF_EXP[i]];
    const next = new Array(p.length + 1).fill(0);
    for (let j = 0; j < p.length; j++) for (let k = 0; k < q.length; k++) next[j + k] ^= gfMul(p[j], q[k]);
    p = next;
  }
  return p;
}
function rsRemainder(data, ecLen) {
  const gen = rsGen(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (!coef) continue;
    for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], coef);
  }
  return res.slice(data.length);
}
const QR_VER = [
  null,
  { size: 21, total: 26, data: 19, ec: 7, align: [] },
  { size: 25, total: 44, data: 34, ec: 10, align: [6, 18] },
  { size: 29, total: 70, data: 55, ec: 15, align: [6, 22] },
  { size: 33, total: 100, data: 80, ec: 20, align: [6, 26] }
];
function buildQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || 'ETN'));
  let v = 1;
  while (v < 4 && bytes.length + 2 > QR_VER[v].data) v++;
  const spec = QR_VER[v], sz = spec.size;
  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4);
  push(Math.min(bytes.length, spec.data - 2), 8);
  for (let i = 0; i < Math.min(bytes.length, spec.data - 2); i++) push(bytes[i], 8);
  push(0, Math.min(4, spec.data * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const cw = new Uint8Array(spec.data);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    cw[i] = b;
  }
  for (let i = bits.length / 8, p = 0; i < spec.data; i++, p++) cw[i] = p % 2 ? 0x11 : 0xec;
  const ec = rsRemainder(cw, spec.ec);
  const full = new Uint8Array(spec.total); full.set(cw); full.set(ec, cw.length);
  const m = Array.from({ length: sz }, () => new Int8Array(sz).fill(-1));
  const res = Array.from({ length: sz }, () => new Uint8Array(sz));
  const setF = (r, c, val) => { if (r >= 0 && r < sz && c >= 0 && c < sz) { m[r][c] = val; res[r][c] = 1; } };
  const finder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr, c = c0 + dc;
      if (r < 0 || r >= sz || c < 0 || c >= sz) continue;
      const inB = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inC = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      const out = dr === -1 || dr === 7 || dc === -1 || dc === 7;
      setF(r, c, !out && (inB || inC) ? 1 : 0);
    }
  };
  finder(0, 0); finder(0, sz - 7); finder(sz - 7, 0);
  for (let i = 8; i < sz - 8; i++) { setF(6, i, i % 2 ? 0 : 1); setF(i, 6, i % 2 ? 0 : 1); }
  if (spec.align.length === 2) {
    const c = spec.align[1];
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      setF(c + dr, c + dc, (Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0)) ? 1 : 0);
    }
  }
  setF(sz - 8, 8, 1);
  for (let i = 0; i < 9; i++) { if (i !== 6) { res[8][i] = 1; res[i][8] = 1; } }
  for (let i = 0; i < 8; i++) { res[8][sz - 1 - i] = 1; res[sz - 1 - i][8] = 1; }
  const bitStream = [];
  for (const byte of full) for (let b = 7; b >= 0; b--) bitStream.push((byte >> b) & 1);
  let bi = 0, up = true;
  for (let col = sz - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < sz; step++) {
      const r = up ? sz - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (res[r][c]) continue;
        const bit = bi < bitStream.length ? bitStream[bi++] : 0;
        const mask = ((r + c) % 2) === 0 ? 1 : 0; // mask 0
        m[r][c] = bit ^ mask;
      }
    }
    up = !up;
  }
  // Format info L, mask 0 => 0x77c4 (bits MSB..LSB: 111011111000100)
  const fmt = 0b111011111000100;
  const coords1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const coords2 = [[sz - 1, 8], [sz - 2, 8], [sz - 3, 8], [sz - 4, 8], [sz - 5, 8], [sz - 6, 8], [sz - 7, 8], [8, sz - 8], [8, sz - 7], [8, sz - 6], [8, sz - 5], [8, sz - 4], [8, sz - 3], [8, sz - 2], [8, sz - 1]];
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> (14 - i)) & 1;
    m[coords1[i][0]][coords1[i][1]] = bit;
    m[coords2[i][0]][coords2[i][1]] = bit;
  }
  return m;
}
function qrSvgNode(payload, sizePx = 196) {
  const m = buildQrMatrix(payload), sz = m.length;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `-2 -2 ${sz + 4} ${sz + 4}`);
  svg.setAttribute('width', String(sizePx));
  svg.setAttribute('height', String(sizePx));
  svg.setAttribute('class', 'ev-qr-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `QR Code ${payload}`);
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('x', '-2'); bg.setAttribute('y', '-2'); bg.setAttribute('width', String(sz + 4)); bg.setAttribute('height', String(sz + 4));
  bg.setAttribute('fill', '#ffffff');
  svg.append(bg);
  let d = '';
  for (let r = 0; r < sz; r++) for (let c = 0; c < sz; c++) if (m[r][c] === 1) d += `M${c},${r}h1v1h-1z`;
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('fill', '#120E0C');
  svg.append(p);
  return svg;
}

function showTicketModal(evTitle, ticket) {
  document.querySelectorAll('dialog.ev-qr-dialog').forEach(d => { try { d.close(); } catch {} d.remove(); });
  const dlg = make('dialog'); dlg.className = 'opy-dialog ev-qr-dialog';
  const hd = make('div', undefined, 'opy-dialog-heading');
  hd.append(make('h2', 'Ingresso e QR Code'));
  const cls = make('button', '✕'); cls.type = 'button'; cls.setAttribute('aria-label', 'Fechar'); cls.onclick = () => dlg.close();
  hd.append(cls);
  const body = make('div', undefined, 'ev-qr-box');
  body.append(
    make('strong', evTitle),
    make('p', ticket.checkedInAt ? `Check-in validado em ${fmtDateTime(ticket.checkedInAt)}` : 'Apresente este QR Code ao organizador na entrada do evento.', 'ev-qr-note'),
    qrSvgNode(`ETN:${ticket.shortCode}`, 210),
    make('code', ticket.shortCode, 'ev-qr-code')
  );
  const copyBtn = button('Copiar código', async () => {
    try { await navigator.clipboard.writeText(ticket.shortCode); toast('Código copiado!'); }
    catch { window.prompt('Código do ingresso:', ticket.shortCode); }
  }, body);
  copyBtn.className = 'preview-secondary';
  dlg.append(hd, body);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function downloadIcs(ev) {
  const f = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = t => String(t || '').replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Etnias//Eventos//PT', 'BEGIN:VEVENT', 'UID:ev-' + ev.id + '@etnias.site', 'DTSTAMP:' + f(Date.now()), 'DTSTART:' + f(ev.startsAt), 'DTEND:' + f(ev.endsAt || ev.startsAt + 7200e3), 'SUMMARY:' + esc(ev.title), 'LOCATION:' + esc(ev.placeLabel || ev.city || ''), 'DESCRIPTION:' + esc((ev.description || '').slice(0, 800)), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = make('a'); a.href = url; a.download = `${ev.id.slice(0, 8)}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Modal de criação / edição (§4) ---------- */
async function openCreateModal(opts = {}) {
  let meta = opts.meta || null;
  if (!meta) {
    try { meta = await apiGet({ view: 'events' }); } catch (e) { showError(e.message); return; }
  }
  const ev = opts.ev || null;
  const cats = meta.categories || [];
  const myPages = meta.myPages || [];

  document.querySelectorAll('dialog.ev-create-dialog').forEach(d => { try { d.close(); } catch {} d.remove(); });
  const dlg = make('dialog'); dlg.className = 'opy-dialog ev-create-dialog';
  const hd = make('div', undefined, 'opy-dialog-heading');
  const hdTxt = make('div');
  hdTxt.append(make('h2', ev ? 'Editar evento' : 'Criar evento'));
  if (!ev && meta.requireApproval && !meta.canAutoApprove) {
    hdTxt.append(make('p', 'Todos os eventos passam por análise administrativa na Maloca dos Caciques antes da publicação (§9.1).'));
  }
  const cls = make('button', '✕'); cls.type = 'button'; cls.setAttribute('aria-label', 'Fechar'); cls.onclick = () => dlg.close();
  hd.append(hdTxt, cls);

  const form = make('form', undefined, 'ev-form');
  const fld = (label, el) => { const lb = make('label', undefined, 'ev-field'); lb.append(make('span', label), el); return lb; };
  const iTitle = Object.assign(make('input'), { required: true, minLength: 3, maxLength: 100, value: ev?.title || '', placeholder: 'Ex.: Encontro Cultural da Aldeia' });
  const iDesc = Object.assign(make('textarea'), { required: true, rows: 3, maxLength: 3000, value: ev?.description || '', placeholder: 'Descreva a programação, orientações e público…' });

  const sCat = make('select');
  cats.forEach(c => sCat.append(new Option(c.name, c.name)));
  if (ev?.category && cats.some(c => c.name === ev.category)) sCat.value = ev.category;
  const iTheme = Object.assign(make('input'), { maxLength: 60, value: ev?.theme || '', placeholder: 'Tema (ex.: Festival, Oficina)' });

  const sOrg = make('select');
  sOrg.append(new Option('Meu perfil pessoal', ''));
  for (const p of myPages) sOrg.append(new Option(`Página: ${p.name}`, p.id));
  if (ev?.pageId) sOrg.value = ev.pageId;
  else if (opts.pageId) sOrg.value = opts.pageId;
  if (ev) sOrg.disabled = true;

  const sMod = make('select');
  for (const [k, v] of Object.entries(MOD_LABELS)) sMod.append(new Option(v, k));
  sMod.value = ev?.modality || 'presencial';

  const now = Date.now();
  const iStart = Object.assign(make('input'), { type: 'datetime-local', required: true, value: toLocalInput(ev?.startsAt || now + 86400e3) });
  const iEnd = Object.assign(make('input'), { type: 'datetime-local', required: true, value: toLocalInput(ev?.endsAt || now + 86400e3 + 3 * 3600e3) });

  const iCountry = Object.assign(make('input'), { maxLength: 60, value: ev?.country || 'Brasil' });
  const iUf = Object.assign(make('input'), { maxLength: 4, value: ev?.uf || '', placeholder: 'UF (ex.: AM, SP)' });
  const iCity = Object.assign(make('input'), { maxLength: 80, value: ev?.city || '', placeholder: 'Cidade ou território' });
  const iAddress = Object.assign(make('input'), { maxLength: 160, value: ev?.address || '', placeholder: 'Endereço completo, aldeia ou espaço' });
  const iMap = Object.assign(make('input'), { maxLength: 300, value: ev?.mapUrl || '', placeholder: 'https://maps.google.com/...' });
  const iStream = Object.assign(make('input'), { maxLength: 300, value: ev?.streamUrl || '', placeholder: 'https://... (link da transmissão online)' });

  const cbPaid = Object.assign(make('input'), { type: 'checkbox', checked: !!ev?.isPaid });
  const lPaid = make('label', undefined, 'pg-check-row'); lPaid.append(cbPaid, make('span', 'Evento pago / contribuição'));
  const iPrice = Object.assign(make('input'), { maxLength: 60, value: ev?.priceLabel || '', placeholder: 'Ex.: R$ 30,00 · pagamento via link externo' });
  const priceWrap = fld('Valor / informação de pagamento', iPrice);
  const syncPaid = () => { priceWrap.hidden = !cbPaid.checked; };
  cbPaid.onchange = syncPaid; syncPaid();

  const sRegMode = make('select');
  sRegMode.append(
    new Option('Confirmação + Inscrição formal (QR Code)', 'both'),
    new Option('Apenas confirmação de presença', 'rsvp'),
    new Option('Apenas inscrição formal (QR Code)', 'formal'),
    new Option('Inscrição por link externo', 'external')
  );
  sRegMode.value = ev?.registrationMode || 'both';
  const iExtUrl = Object.assign(make('input'), { maxLength: 300, value: ev?.externalUrl || '', placeholder: 'https://... (link externo de inscrição/pagamento)' });
  const iCap = Object.assign(make('input'), { type: 'number', min: 0, max: 50000, value: ev?.capacity ? String(ev.capacity) : '', placeholder: 'Sem limite' });

  const sRec = make('select');
  for (const [k, v] of Object.entries(REC_LABELS)) sRec.append(new Option(v, k));
  sRec.value = ev?.recurrence || 'unico';
  const iRecNote = Object.assign(make('input'), { maxLength: 140, value: ev?.recurrenceNote || '', placeholder: 'Ex.: Toda quinta às 19h (se recorrente)' });

  const cbAtt = Object.assign(make('input'), { type: 'checkbox', checked: ev ? ev.showAttendees !== false : true });
  const lAtt = make('label', undefined, 'pg-check-row'); lAtt.append(cbAtt, make('span', 'Exibir lista de participantes na página do evento'));
  const cbChat = Object.assign(make('input'), { type: 'checkbox', checked: ev ? ev.chatEnabled !== false : true });
  const lChat = make('label', undefined, 'pg-check-row'); lChat.append(cbChat, make('span', 'Exibir botão "Participar do bate-papo" do evento'));

  const iCover = Object.assign(make('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
  const row2 = (a, b) => { const d = make('div', undefined, 'ev-form-grid'); d.append(a, b); return d; };

  form.append(
    fld('Nome do evento *', iTitle),
    row2(fld('Organizador responsável', sOrg), fld('Modalidade', sMod)),
    row2(fld('Categoria', sCat), fld('Tema', iTheme)),
    row2(fld('Início *', iStart), fld('Término *', iEnd)),
    row2(fld('Cidade / Território', iCity), fld('UF', iUf)),
    row2(fld('Endereço completo / Local', iAddress), fld('País', iCountry)),
    row2(fld('Mapa (URL opcional)', iMap), fld('Link de transmissão (online/híbrido)', iStream)),
    fld('Descrição completa *', iDesc),
    lPaid,
    priceWrap,
    row2(fld('Modo de inscrição', sRegMode), fld('Limite de vagas (opcional)', iCap)),
    fld('Link externo de inscrição/ingresso (opcional)', iExtUrl),
    row2(fld('Recorrência', sRec), fld('Detalhe da recorrência', iRecNote)),
    fld('Imagem de capa (PNG/JPG/WebP, opcional)', iCover),
    lAtt,
    lChat
  );

  const formErr = make('p', undefined, 'preview-feedback');
  formErr.setAttribute('role', 'alert');
  formErr.hidden = true;
  const foot = make('div', undefined, 'ev-form-actions');
  const cancelBtn = make('button', 'Cancelar', 'preview-secondary'); cancelBtn.type = 'button'; cancelBtn.onclick = () => dlg.close();
  const submitBtn = make('button', ev ? 'Salvar alterações' : 'Publicar evento', 'opy-primary'); submitBtn.type = 'submit';
  foot.append(cancelBtn, submitBtn);
  form.append(formErr, foot);

  form.onsubmit = async e => {
    e.preventDefault();
    formErr.hidden = true;
    formErr.textContent = '';
    submitBtn.disabled = true;
    try {
      let coverId = '';
      if (iCover.files?.[0]) {
        const media = await readSlot(iCover.files[0]);
        const up = await api({ action: 'event_cover', media });
        coverId = up?.mediaId || '';
      }
      const payload = {
        action: ev ? 'event_update' : 'event_create',
        ...(ev ? { eventId: ev.id } : { pageId: sOrg.value || '' }),
        title: iTitle.value,
        description: iDesc.value,
        category: sCat.value,
        theme: iTheme.value,
        modality: sMod.value,
        startsAt: new Date(iStart.value).getTime(),
        endsAt: new Date(iEnd.value).getTime(),
        country: iCountry.value,
        uf: iUf.value,
        city: iCity.value,
        address: iAddress.value,
        mapUrl: iMap.value,
        streamUrl: iStream.value,
        isPaid: cbPaid.checked,
        priceLabel: iPrice.value,
        registrationMode: sRegMode.value,
        externalUrl: iExtUrl.value,
        capacity: Number(iCap.value || 0),
        recurrence: sRec.value,
        recurrenceNote: iRecNote.value,
        showAttendees: cbAtt.checked,
        chatEnabled: cbChat.checked,
        ...(coverId ? { coverId } : {})
      };
      const res = await change(payload);
      dlg.close();
      if (res?.status === 'aguardando_aprovacao') {
        toast('Evento enviado para aprovação na Maloca dos Caciques.');
      } else {
        toast(ev ? 'Evento atualizado!' : 'Evento criado com sucesso!');
      }
      if (typeof opts.onSaved === 'function') await opts.onSaved(res);
    } catch (err) {
      formErr.textContent = err?.message || 'Não foi possível salvar o evento.';
      formErr.hidden = false;
      formErr.scrollIntoView?.({ block: 'nearest' });
      showError(err.message);
      submitBtn.disabled = false;
    }
  };

  dlg.append(hd, form);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function renderEventCard(e) {
  const card = make('article', undefined, 'ev-card');
  const covLink = make('a', undefined, 'ev-card-cover');
  covLink.href = e.href;
  if (e.cover) {
    const img = Object.assign(make('img'), { src: e.cover, alt: e.title, loading: 'lazy' });
    covLink.append(img);
  } else {
    covLink.classList.add('is-empty');
    covLink.append(make('span', '📅', 'ev-card-ph'));
  }
  const badges = make('div', undefined, 'ev-card-badges');
  if (e.live) badges.append(make('span', 'Ao Vivo', 'ev-badge is-live'));
  if (e.featured) badges.append(make('span', 'Destaque', 'ev-badge is-feat'));
  badges.append(make('span', MOD_LABELS[e.modality] || e.modality, 'ev-badge'));
  if (e.isPaid) badges.append(make('span', e.priceLabel || 'Pago', 'ev-badge is-paid'));
  else badges.append(make('span', 'Gratuito', 'ev-badge is-free'));
  if (!['aprovado'].includes(e.status)) badges.append(make('span', e.statusLabel || e.status, 'ev-badge is-status'));
  covLink.append(badges);

  const body = make('div', undefined, 'ev-card-body');
  body.append(
    make('small', `${fmtDateTime(e.startsAt)} · ${e.category}`, 'ev-card-meta'),
    Object.assign(make('a', e.title, 'ev-card-title'), { href: e.href }),
    make('p', e.placeLabel || 'Local a definir', 'ev-card-loc'),
    make('small', `Por ${e.organizer?.name || 'Etnias'} · ${e.goingCount} confirmado(s)${e.registrationsCount ? ` · ${e.registrationsCount} inscrito(s)` : ''}`, 'ev-card-org')
  );
  card.append(covLink, body);
  return card;
}

/* ---------- Página Individual do Evento (/eventos/?e=<id>) ---------- */
async function renderEventDetail(root, eventId) {
  root.replaceChildren(make('p', 'Carregando evento…', 'pf-loading'));
  let ev;
  try {
    ev = await apiGet({ view: 'event', id: eventId });
    api({ action: 'event_visit', eventId }).catch(() => {});
  } catch (e) {
    root.replaceChildren(emptyState('Evento indisponível', e.message, [['Voltar para Eventos', '/eventos/']]));
    return;
  }

  document.title = `${ev.title} · Eventos · Etnias`;
  const wrap = make('div', undefined, 'ev-detail');
  const back = make('a', '← Voltar para Eventos', 'area-back'); back.href = '/eventos/';
  wrap.append(back);

  const hero = make('section', undefined, 'ev-hero');
  if (ev.cover) {
    const cov = make('div', undefined, 'ev-hero-cover');
    cov.append(Object.assign(make('img'), { src: ev.cover, alt: ev.title }));
    hero.append(cov);
  }
  const hBody = make('div', undefined, 'ev-hero-body');
  const bRow = make('div', undefined, 'ev-badges-row');
  if (ev.live) bRow.append(make('span', 'Ao Vivo', 'ev-badge is-live'));
  if (ev.featured) bRow.append(make('span', 'Destaque oficial', 'ev-badge is-feat'));
  bRow.append(make('span', ev.category, 'ev-badge'), make('span', MOD_LABELS[ev.modality] || ev.modality, 'ev-badge'));
  bRow.append(make('span', ev.isPaid ? (ev.priceLabel || 'Pago') : 'Gratuito', 'ev-badge ' + (ev.isPaid ? 'is-paid' : 'is-free')));
  if (ev.status !== 'aprovado') bRow.append(make('span', ev.statusLabel || ev.status, 'ev-badge is-status'));
  hBody.append(bRow, make('h1', ev.title));

  if (ev.correctionNote) {
    const note = make('div', undefined, 'ev-alert is-warn');
    note.append(make('strong', 'Ajuste solicitado pela equipe: '), document.createTextNode(ev.correctionNote));
    hBody.append(note);
  }
  if (ev.cancelReason) {
    const note = make('div', undefined, 'ev-alert is-danger');
    note.append(make('strong', 'Evento cancelado: '), document.createTextNode(ev.cancelReason));
    hBody.append(note);
  }

  const orgRow = make('a', undefined, 'ev-org-chip');
  orgRow.href = ev.organizer?.href || '/eventos/';
  orgRow.append(avatarNode(ev.organizer?.name || 'E', ev.organizer?.avatar || '', 36));
  const orgTxt = make('span');
  orgTxt.append(make('strong', ev.organizer?.name || 'Organizador'), make('small', ev.organizerType === 'page' ? 'Página do OPY' : 'Perfil pessoal'));
  orgRow.append(orgTxt);
  hBody.append(orgRow);

  const infoGrid = make('div', undefined, 'ev-meta-grid');
  infoGrid.append(
    make('p', `📅 ${fmtDateTime(ev.startsAt)} até ${fmtDateTime(ev.endsAt)}`),
    make('p', `📍 ${ev.placeLabel || 'Local a definir'}`),
    ...(ev.recurrence && ev.recurrence !== 'unico' ? [make('p', `🔁 ${REC_LABELS[ev.recurrence] || ev.recurrence}${ev.recurrenceNote ? ' · ' + ev.recurrenceNote : ''}`)] : []),
    ...(ev.capacity > 0 ? [make('p', `🎟️ ${ev.registrationsCount} de ${ev.capacity} vagas preenchidas (${ev.seatsLeft} restantes)`)] : [])
  );
  hBody.append(infoGrid);

  const acts = make('div', undefined, 'ev-actions');
  if (ev.status === 'aprovado') {
    if (ev.registrationMode !== 'formal' && ev.registrationMode !== 'external') {
      const rsvpBtn = button(ev.iGo ? 'Presença confirmada ✓' : 'Confirmar presença', async () => {
        await change({ action: 'event_rsvp', eventId: ev.id });
        toast(ev.iGo ? 'Confirmação removida.' : 'Presença confirmada!');
        renderEventDetail(root, ev.id);
      }, acts);
      rsvpBtn.className = ev.iGo ? 'preview-secondary' : 'opy-primary';
    }
    if (ev.registrationMode !== 'rsvp' && ev.registrationMode !== 'external') {
      if (ev.myRegistration) {
        const tBtn = button(`Ver meu QR Code (${ev.myRegistration.shortCode})`, () => showTicketModal(ev.title, ev.myRegistration), acts);
        tBtn.className = 'opy-primary';
      } else {
        const regBtn = button('Inscrever-se (QR Code)', async () => {
          const dlg = make('dialog'); dlg.className = 'opy-dialog';
          const hd = make('div', undefined, 'opy-dialog-heading');
          hd.append(make('h2', 'Inscrição no evento'));
          const x = make('button', '✕'); x.type = 'button'; x.onclick = () => dlg.close(); hd.append(x);
          const f = make('form', undefined, 'ev-form');
          const iName = Object.assign(make('input'), { required: true, maxLength: 80, value: S.state?.me?.name || '', placeholder: 'Nome para o ingresso' });
          const iNote = Object.assign(make('input'), { maxLength: 240, placeholder: 'Observação ou acessibilidade (opcional)' });
          const nLb = make('label', undefined, 'ev-field'); nLb.append(make('span', 'Nome completo'), iName);
          const oLb = make('label', undefined, 'ev-field'); oLb.append(make('span', 'Observação (opcional)'), iNote);
          const go = make('button', 'Confirmar inscrição e gerar QR Code', 'opy-primary'); go.type = 'submit';
          f.append(nLb, oLb, go);
          f.onsubmit = async e2 => {
            e2.preventDefault(); go.disabled = true;
            try {
              const res = await change({ action: 'event_register', eventId: ev.id, name: iName.value, note: iNote.value });
              dlg.close();
              if (res?.payment && window.OpyPayments?.openCheckout) {
                window.OpyPayments.openCheckout(res.payment, { onUpdated: () => renderEventDetail(root, ev.id) });
              } else if (res?.registration) {
                showTicketModal(ev.title, res.registration);
              }
              renderEventDetail(root, ev.id);
            } catch (err) { showError(err.message); go.disabled = false; }
          };
          dlg.append(hd, f); dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
        }, acts);
        regBtn.className = 'opy-primary';
      }
    }
  }
  if (ev.externalUrl) {
    const ext = make('a', ev.isPaid ? 'Inscrição / Pagamento externo ↗' : 'Link externo de inscrição ↗', 'preview-secondary');
    ext.href = ev.externalUrl; ext.target = '_blank'; ext.rel = 'noopener noreferrer';
    acts.append(ext);
  }
  if (ev.streamUrl && ev.status === 'aprovado') {
    const st = make('a', 'Acessar transmissão ↗', 'opy-primary');
    st.href = ev.streamUrl; st.target = '_blank'; st.rel = 'noopener noreferrer';
    acts.append(st);
  }
  if (ev.chatEnabled && (ev.status === 'aprovado' || ev.status === 'encerrado')) {
    const cBtn = button('Participar do bate-papo', async () => {
      const res = await change({ action: 'event_chat', eventId: ev.id });
      if (res?.chatKey) location.href = '/chat/?p=' + encodeURIComponent(res.chatKey);
    }, acts);
    cBtn.className = 'preview-secondary';
  }
  const saveBtn = button(ev.iSaved ? 'Salvo na agenda ✓' : 'Salvar na agenda', async () => {
    await change({ action: 'event_save', eventId: ev.id });
    renderEventDetail(root, ev.id);
  }, acts);
  saveBtn.className = 'preview-secondary';
  button('Compartilhar no feed', async () => {
    await change({ action: 'event_share', eventId: ev.id, toFeed: true });
    toast('Evento compartilhado no feed!');
    renderEventDetail(root, ev.id);
  }, acts).className = 'preview-secondary';
  button('Compartilhar fora do Etnias', async () => {
    const shareUrl = `${location.origin}/e/${encodeURIComponent(ev.id)}/`;
    const when = fmtDateTime(ev.startsAt);
    const place = ev.placeLabel || (ev.modality === 'online' ? 'Evento online' : '');
    const resumo = ev.excerpt || (ev.description || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const text = [ev.title, when ? `📅 ${when}` : '', place ? `📍 ${place}` : '', resumo].filter(Boolean).join('\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: ev.title, text, url: shareUrl });
      } else {
        await navigator.clipboard?.writeText(shareUrl).catch(() => {});
        window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${shareUrl}`)}`, '_blank', 'noopener');
        toast('Link do convite copiado para compartilhar!');
      }
      change({ action: 'event_share', eventId: ev.id, toFeed: false }).catch(() => {});
    } catch (err) {
      if (err?.name !== 'AbortError') {
        await navigator.clipboard?.writeText(shareUrl).catch(() => {});
        toast('Link do convite copiado!');
      }
    }
  }, acts).className = 'preview-secondary';
  button('Calendário (.ics)', () => downloadIcs(ev), acts).className = 'preview-secondary';

  if (ev.organizer?.key) {
    const msgOrg = make('a', 'Falar com organizador', 'preview-secondary');
    msgOrg.href = '/chat/?p=' + encodeURIComponent(ev.organizer.key);
    acts.append(msgOrg);
  }
  if (!ev.canManage) {
    button('Denunciar', async () => {
      const reason = window.prompt('Qual é o motivo da denúncia deste evento?');
      if (!reason) return;
      await change({ action: 'event_report', eventId: ev.id, reason });
      toast('Denúncia registrada para análise da Maloca dos Caciques.');
    }, acts).className = 'preview-secondary';
  }
  hBody.append(acts);
  hero.append(hBody);
  wrap.append(hero);

  // Abas internas da página do evento
  const tabs = make('nav', undefined, 'pf-tabs ev-tabs');
  const slot = make('div', undefined, 'ev-tab-slot');
  let activeTab = ev.canManage && ev.status === 'encerrado' ? 'memoria' : 'sobre';
  const tabDefs = [
    ['sobre', 'Sobre e local'],
    ['atualizacoes', `Atualizações (${ev.updates.length})`],
    ['participantes', `Participantes (${ev.attendeesCount})`],
    ['memoria', `Memória e mídia (${ev.memories.length})`],
    ['comentarios', `Comentários (${ev.comments.length})`],
    ...(ev.canManage ? [['gerenciar', 'Painel do organizador']] : [])
  ];

  const paintTab = () => {
    tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === activeTab)));
    slot.replaceChildren();

    if (activeTab === 'sobre') {
      const card = make('section', undefined, 'pf-card ev-section');
      card.append(make('h2', 'Sobre o evento'), make('p', ev.description, 'ev-desc'));
      if (ev.mapUrl) {
        const mLink = make('a', 'Abrir mapa de localização ↗', 'preview-secondary');
        mLink.href = ev.mapUrl; mLink.target = '_blank'; mLink.rel = 'noopener noreferrer';
        card.append(mLink);
      }
      if (ev.livePosts?.length) {
        const lv = make('div', undefined, 'ev-live-box');
        lv.append(make('strong', 'Transmissões conectadas no Etnias'));
        ev.livePosts.forEach(lp => {
          const a = make('a', `${lp.author}: ${lp.text || 'Ao vivo agora'} →`, 'ev-live-link'); a.href = lp.href;
          lv.append(a);
        });
        card.append(lv);
      }
      slot.append(card);
    } else if (activeTab === 'atualizacoes') {
      const card = make('section', undefined, 'pf-card ev-section');
      card.append(make('h2', 'Atualizações e avisos'));
      if (ev.canManage) {
        const uf = make('form', undefined, 'ev-inline-form');
        const inp = Object.assign(make('input'), { required: true, maxLength: 1000, placeholder: 'Publicar aviso para participantes inscritos…' });
        const b = make('button', 'Publicar aviso', 'opy-primary'); b.type = 'submit';
        uf.append(inp, b);
        uf.onsubmit = async e => { e.preventDefault(); await change({ action: 'event_update_post', eventId: ev.id, text: inp.value }); toast('Aviso enviado ao Maracá dos participantes!'); renderEventDetail(root, ev.id); };
        card.append(uf);
      }
      if (!ev.updates.length) card.append(make('p', 'Nenhuma atualização publicada ainda.', 'pf-empty'));
      ev.updates.forEach(u => {
        const row = make('article', undefined, 'ev-note-card');
        row.append(make('strong', u.authorName), make('small', fmtDateTime(u.createdAt)), make('p', u.text));
        card.append(row);
      });
      slot.append(card);
    } else if (activeTab === 'participantes') {
      const card = make('section', undefined, 'pf-card ev-section');
      card.append(make('h2', `Participantes (${ev.attendeesCount})`));
      if (!ev.showAttendees && !ev.canManage) {
        card.append(make('p', 'A lista de participantes deste evento é reservada pela organização.', 'pf-empty'));
      } else if (!ev.attendees.length) {
        card.append(make('p', 'Seja a primeira pessoa a confirmar presença!', 'pf-empty'));
      } else {
        const list = make('div', undefined, 'ev-att-grid');
        ev.attendees.forEach(a => {
          const row = make('a', undefined, 'ev-att-item');
          row.href = '/perfil/?u=' + encodeURIComponent(a.key);
          row.append(avatarNode(a.name, a.avatar, 36), make('span', a.name + (a.registered ? ' · Inscrito' : '')));
          list.append(row);
        });
        card.append(list);
      }
      slot.append(card);
    } else if (activeTab === 'memoria') {
      const card = make('section', undefined, 'pf-card ev-section');
      card.append(make('h2', 'Memória do evento, fotos e documentos (§13)'));
      if (ev.canManage) {
        const mf = make('form', undefined, 'ev-form ev-mem-form');
        const mTitle = Object.assign(make('input'), { maxLength: 120, placeholder: 'Título do registro, resultado ou relatório' });
        const mText = Object.assign(make('textarea'), { rows: 2, maxLength: 2000, placeholder: 'Resumo das atividades realizadas, resultados ou relato…' });
        const mFile = Object.assign(make('input'), { type: 'file', accept: 'image/*,video/mp4,video/webm,.pdf,.txt,.doc,.docx' });
        const mb = make('button', 'Adicionar à Memória do Evento', 'opy-primary'); mb.type = 'submit';
        mf.append(mTitle, mText, mFile, mb);
        mf.onsubmit = async e => {
          e.preventDefault(); mb.disabled = true;
          try {
            let media = null;
            if (mFile.files?.[0]) {
              const f0 = mFile.files[0];
              if (f0.type.startsWith('image/')) media = await readSlot(f0);
              else {
                const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f0); });
                media = { name: f0.name, data: dataUrl };
              }
            }
            await change({ action: 'event_memory_add', eventId: ev.id, title: mTitle.value, text: mText.value, ...(media ? { media } : {}) });
            toast('Registro adicionado à Memória do Evento!');
            renderEventDetail(root, ev.id);
          } catch (err) { showError(err.message); mb.disabled = false; }
        };
        card.append(mf);
      }
      if (!ev.memories.length) card.append(make('p', 'Ainda não há fotos, relatórios ou registros publicados.', 'pf-empty'));
      const mGrid = make('div', undefined, 'ev-mem-grid');
      ev.memories.forEach(m => {
        const item = make('article', undefined, 'ev-mem-card');
        if (m.mediaUrl && m.kind === 'image') item.append(Object.assign(make('img'), { src: m.mediaUrl, alt: m.title || 'Registro do evento', loading: 'lazy' }));
        else if (m.mediaUrl && m.kind === 'video') { const v = make('video'); v.src = m.mediaUrl; v.controls = true; v.preload = 'metadata'; item.append(v); }
        else if (m.mediaUrl) { const a = make('a', `📎 ${m.fileName || 'Documento'} · Baixar`, 'preview-secondary'); a.href = m.mediaUrl; a.download = m.fileName || 'documento'; item.append(a); }
        if (m.title) item.append(make('strong', m.title));
        if (m.text) item.append(make('p', m.text));
        item.append(make('small', `${m.authorName} · ${fmtDay(m.createdAt)}`));
        if (m.canDelete) {
          button('Remover', async () => { await change({ action: 'event_memory_delete', eventId: ev.id, memoryId: m.id }); renderEventDetail(root, ev.id); }, item).className = 'preview-secondary';
        }
        mGrid.append(item);
      });
      card.append(mGrid);
      slot.append(card);
    } else if (activeTab === 'comentarios') {
      const card = make('section', undefined, 'pf-card ev-section');
      card.append(make('h2', 'Comentários e dúvidas'));
      const cf = make('form', undefined, 'ev-inline-form');
      const ci = Object.assign(make('input'), { required: true, maxLength: 600, placeholder: 'Escreva um comentário ou dúvida sobre o evento…' });
      const cb = make('button', 'Comentar', 'opy-primary'); cb.type = 'submit';
      cf.append(ci, cb);
      cf.onsubmit = async e => { e.preventDefault(); await change({ action: 'event_comment', eventId: ev.id, text: ci.value }); renderEventDetail(root, ev.id); };
      card.append(cf);
      if (!ev.comments.length) card.append(make('p', 'Nenhum comentário ainda.', 'pf-empty'));
      ev.comments.forEach(c => {
        const row = make('div', undefined, 'ev-comment-row');
        row.append(avatarNode(c.authorName, c.authorAvatar, 34));
        const b = make('div', undefined, 'ev-comment-body');
        b.append(make('strong', c.authorName), make('p', c.text), make('small', fmtDateTime(c.createdAt)));
        if (c.canDelete) button('Apagar', async () => { await change({ action: 'event_comment_delete', eventId: ev.id, commentId: c.id }); renderEventDetail(root, ev.id); }, b).className = 'preview-secondary';
        row.append(b); card.append(row);
      });
      slot.append(card);
    } else if (activeTab === 'gerenciar' && ev.canManage) {
      const card = make('section', undefined, 'pf-card ev-section');
      card.append(make('h2', 'Painel do Organizador (§7–§8, §14)'));

      const orgActs = make('div', undefined, 'ev-actions');
      button('Editar evento', () => openCreateModal({ ev, onSaved: () => renderEventDetail(root, ev.id) }), orgActs).className = 'preview-secondary';
      if (['rascunho', 'correcao_solicitada', 'reprovado'].includes(ev.status)) {
        button('Enviar para aprovação', async () => { await change({ action: 'event_submit', eventId: ev.id }); toast('Enviado para análise na Maloca dos Caciques.'); renderEventDetail(root, ev.id); }, orgActs).className = 'opy-primary';
      }
      if (ev.status !== 'cancelado') {
        button('Cancelar evento', async () => {
          const reason = window.prompt('Informe o motivo do cancelamento (os inscritos serão notificados):');
          if (!reason) return;
          await change({ action: 'event_cancel', eventId: ev.id, reason });
          toast('Evento cancelado.'); renderEventDetail(root, ev.id);
        }, orgActs).className = 'preview-secondary pg-danger';
      }
      button('Excluir evento', async () => {
        if (!window.confirm('Excluir permanentemente este evento?')) return;
        await change({ action: 'event_delete', eventId: ev.id });
        location.href = '/eventos/';
      }, orgActs).className = 'preview-secondary pg-danger';
      card.append(orgActs);

      if (ev.metrics) {
        const m = ev.metrics;
        const mBox = make('div', undefined, 'ev-metrics-grid');
        mBox.append(
          make('div', undefined, 'ev-metric-tile'), make('div', undefined, 'ev-metric-tile'),
          make('div', undefined, 'ev-metric-tile'), make('div', undefined, 'ev-metric-tile')
        );
        const fillM = (el, val, lbl) => el.append(make('strong', String(val)), make('small', lbl));
        fillM(mBox.children[0], m.viewsTotal, 'Visualizações');
        fillM(mBox.children[1], m.registrationsCount, m.occupancyPct !== null ? `Inscrições (${m.occupancyPct}% vagas)` : 'Inscrições formais');
        fillM(mBox.children[2], m.confirmedCount, 'Presenças confirmadas');
        fillM(mBox.children[3], m.checkinsCount, `Check-ins (${m.presentFormal} presentes · ${m.absentFormal} ausentes)`);
        card.append(mBox);
      }

      // Check-in por QR Code (§7)
      const chkBox = make('div', undefined, 'ev-checkin-box');
      chkBox.append(make('h3', 'Leitor e Check-in por QR Code (§7)'));
      const chkForm = make('form', undefined, 'ev-inline-form');
      const chkInput = Object.assign(make('input'), { placeholder: 'Digite o código (ETN-XXXX-XXXX) ou cole o conteúdo do QR', required: true });
      const chkStatus = make('p', undefined, 'ev-checkin-status');
      const chkBtn = make('button', 'Validar check-in', 'opy-primary'); chkBtn.type = 'submit';
      chkForm.append(chkInput, chkBtn);
      const doCheckin = async raw => {
        const code = String(raw || '').replace(/^ETN:/i, '').trim();
        if (!code) return;
        try {
          const res = await change({ action: 'event_checkin', eventId: ev.id, code });
          chkStatus.className = 'ev-checkin-status is-ok';
          chkStatus.textContent = `✓ Check-in confirmado: ${res.checkin?.name || ''} (${res.checkin?.shortCode || code})`;
          chkInput.value = '';
          renderEventDetail(root, ev.id);
        } catch (err) {
          chkStatus.className = 'ev-checkin-status is-err';
          chkStatus.textContent = `⚠ ${err.message}`;
        }
      };
      chkForm.onsubmit = e => { e.preventDefault(); doCheckin(chkInput.value); };
      chkBox.append(chkForm);

      if ('BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia) {
        let camStream = null;
        const vid = make('video'); vid.hidden = true; vid.playsInline = true; vid.muted = true; vid.className = 'ev-qr-cam';
        const camBtn = button('Abrir câmera para ler QR Code', async () => {
          if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; vid.hidden = true; camBtn.textContent = 'Abrir câmera para ler QR Code'; return; }
          try {
            camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
            vid.srcObject = camStream; vid.hidden = false; await vid.play();
            camBtn.textContent = 'Fechar câmera';
            const det = new window.BarcodeDetector({ formats: ['qr_code'] });
            const scan = async () => {
              if (!camStream || vid.hidden) return;
              try {
                const codes = await det.detect(vid);
                if (codes?.[0]?.rawValue) {
                  camStream.getTracks().forEach(t => t.stop()); camStream = null; vid.hidden = true;
                  await doCheckin(codes[0].rawValue); return;
                }
              } catch {}
              requestAnimationFrame(scan);
            };
            requestAnimationFrame(scan);
          } catch { showError('Não foi possível abrir a câmera. Use o campo de código manual acima.'); }
        }, chkBox);
        camBtn.className = 'preview-secondary';
        chkBox.append(vid);
      }
      chkBox.append(chkStatus);
      card.append(chkBox);

      const regs = ev.registrations || [];
      card.append(make('h3', `Inscritos formais (${regs.length})`));
      if (!regs.length) card.append(make('p', 'Ainda não há inscrições formais.', 'pf-empty'));
      regs.forEach(r => {
        const row = make('div', undefined, 'ev-reg-row');
        const info = make('div');
        info.append(make('strong', `${r.name} `), make('code', r.shortCode), make('small', r.checkedInAt ? ` · Check-in feito em ${fmtDateTime(r.checkedInAt)}` : ' · Aguardando check-in'));
        row.append(info);
        if (!r.checkedInAt) {
          button('Confirmar check-in', () => doCheckin(r.shortCode), row).className = 'opy-primary';
        }
        card.append(row);
      });
      slot.append(card);
    }
  };

  for (const [k, lbl] of tabDefs) {
    const b = button(lbl, () => { activeTab = k; paintTab(); }, tabs);
    b.className = 'pf-tab'; b.dataset.tab = k;
  }
  paintTab();
  wrap.append(tabs, slot);
  root.replaceChildren(wrap);
}

/* ---------- Vitrine Principal (/eventos/) ---------- */
const homeFilterState = { q: '', category: '', modality: '', pricing: '', period: '', location: '', organizer: '', scope: 'all' };

async function renderEventsPage(root) {
  const params = new URLSearchParams(location.search);
  const eventId = params.get('e') || '';
  if (eventId) return renderEventDetail(root, eventId);

  root.replaceChildren(make('p', 'Carregando eventos…', 'pf-loading'));
  let data;
  try {
    data = await apiGet({ view: 'events', ...Object.fromEntries(Object.entries(homeFilterState).filter(([, v]) => v)) });
  } catch (e) {
    root.replaceChildren(emptyState('Não foi possível abrir Eventos', e.message, [['Tentar de novo', () => renderEventsPage(root)]]));
    return;
  }

  const wrap = make('div', undefined, 'ev-home');
  const head = make('header', undefined, 'ev-home-head');
  const hTxt = make('div');
  hTxt.append(make('h1', 'Eventos'), make('p', 'Agenda, encontros, formações e mobilizações da comunidade Etnias.', 'area-sub'));
  const hActs = make('div', undefined, 'ev-head-acts');
  const createBtn = button('+ Criar evento', () => openCreateModal({ meta: data, onSaved: () => renderEventsPage(root) }), hActs);
  createBtn.className = 'opy-primary';
  const mineBtn = button(homeFilterState.scope === 'mine' ? 'Ver todos os eventos' : 'Meus eventos', () => {
    homeFilterState.scope = homeFilterState.scope === 'mine' ? 'all' : 'mine';
    renderEventsPage(root);
  }, hActs);
  mineBtn.className = 'preview-secondary';
  const agLink = make('a', 'Minha Agenda', 'preview-secondary'); agLink.href = '/conta/#agenda';
  hActs.append(agLink);
  head.append(hTxt, hActs);
  wrap.append(head);

  // Barra completa de pesquisa e filtros (§3)
  const fBar = make('form', undefined, 'ev-filters');
  const iq = Object.assign(make('input'), { type: 'search', value: homeFilterState.q, placeholder: 'Buscar nome, tema ou palavra-chave…', 'aria-label': 'Buscar eventos' });
  const sCat = make('select'); sCat.append(new Option('Todas as categorias', ''));
  (data.categories || []).forEach(c => sCat.append(new Option(c.name, c.name))); sCat.value = homeFilterState.category;
  const sMod = make('select'); sMod.append(new Option('Qualquer modalidade', ''), new Option('Presencial', 'presencial'), new Option('Online', 'online'), new Option('Híbrido', 'hibrido')); sMod.value = homeFilterState.modality;
  const sPri = make('select'); sPri.append(new Option('Gratuito e pago', ''), new Option('Somente gratuitos', 'free'), new Option('Somente pagos', 'paid')); sPri.value = homeFilterState.pricing;
  const sPer = make('select'); sPer.append(new Option('Próximos eventos', ''), new Option('Hoje', 'today'), new Option('Esta semana', 'week'), new Option('Este mês', 'month'), new Option('Encerrados / Memória', 'past')); sPer.value = homeFilterState.period;
  const iLoc = Object.assign(make('input'), { value: homeFilterState.location, placeholder: 'Cidade, UF ou local…' });
  const iOrg = Object.assign(make('input'), { value: homeFilterState.organizer, placeholder: 'Organizador…' });
  const fSubmit = make('button', 'Filtrar', 'opy-primary'); fSubmit.type = 'submit';
  const fClear = button('Limpar', () => { Object.keys(homeFilterState).forEach(k => homeFilterState[k] = k === 'scope' ? 'all' : ''); renderEventsPage(root); }, fBar);
  fClear.className = 'preview-secondary';
  fBar.append(iq, sCat, sMod, sPri, sPer, iLoc, iOrg, fSubmit, fClear);
  fBar.onsubmit = e => {
    e.preventDefault();
    homeFilterState.q = iq.value.trim();
    homeFilterState.category = sCat.value;
    homeFilterState.modality = sMod.value;
    homeFilterState.pricing = sPri.value;
    homeFilterState.period = sPer.value;
    homeFilterState.location = iLoc.value.trim();
    homeFilterState.organizer = iOrg.value.trim();
    renderEventsPage(root);
  };
  wrap.append(fBar);

  const hasFilter = Object.entries(homeFilterState).some(([k, v]) => k === 'scope' ? v === 'mine' : !!v);
  const shownIds = new Set();
  const addSection = (title, items) => {
    const unique = (items || []).filter(item => {
      if (!item?.id || shownIds.has(item.id)) return false;
      shownIds.add(item.id);
      return true;
    });
    if (!unique.length) return;
    const sec = make('section', undefined, 'ev-shelf');
    sec.append(make('h2', title));
    const grid = make('div', undefined, 'ev-grid');
    unique.forEach(item => grid.append(renderEventCard(item)));
    sec.append(grid);
    wrap.append(sec);
  };

  if (hasFilter) {
    if (!data.items.length) wrap.append(emptyState('Nenhum evento encontrado neste filtro', 'Ajuste os filtros ou crie o primeiro evento desta categoria.', [['Limpar filtros', () => { Object.keys(homeFilterState).forEach(k => homeFilterState[k] = k === 'scope' ? 'all' : ''); renderEventsPage(root); }]]));
    else addSection(homeFilterState.scope === 'mine' ? 'Meus eventos e eventos das minhas Páginas' : `Resultados (${data.total})`, data.items);
  } else {
    const s = data.sections || {};
    addSection('Eventos em destaque', s.featured);
    addSection('Acontecendo agora', s.happeningNow);
    addSection('Eventos desta semana', s.thisWeek);
    addSection('Próximos eventos', s.upcoming);
    addSection('Eventos próximos de você', s.nearMe);
    addSection('Eventos online', s.online);
    addSection('Eventos presenciais', s.inPerson);
    addSection('Recomendados para você', s.recommended);
    addSection('Memória: eventos encerrados', s.past);
    if (!data.items.length && !s.past?.length) {
      wrap.append(emptyState('Ainda não há eventos publicados', 'Crie um evento pessoal ou vinculado à sua Página para começar a agenda da rede.', [['+ Criar primeiro evento', () => openCreateModal({ meta: data, onSaved: () => renderEventsPage(root) })]]));
    }
  }

  // Acervo histórico recuperado do Etnias 1.0 (sem misturar com eventos ativos modernos)
  const legDet = make('details', undefined, 'ev-legacy-box');
  legDet.append(make('summary', 'Ver acervo histórico de eventos (Etnias 1.0)'));
  const legBody = make('div', undefined, 'ev-legacy-slot');
  legDet.addEventListener('toggle', async () => {
    if (!legDet.open || legBody.dataset.loaded) return;
    legBody.dataset.loaded = '1';
    try {
      const ar = await apiGet({ view: 'area', type: 'eventos' });
      const legItems = (ar.items || []).filter(x => !x.modernEvent).slice(0, 24);
      if (!legItems.length) { legBody.append(make('p', 'Sem registros históricos.', 'pf-empty')); return; }
      const ul = make('div', undefined, 'ev-legacy-list');
      legItems.forEach(x => {
        const a = make('a', `${x.title}${x.category ? ' · ' + x.category : ''}`, 'search-community-link');
        a.href = `/eventos/?legacy=${encodeURIComponent(x.id)}`;
        a.onclick = ev2 => { ev2.preventDefault(); toast(x.excerpt || x.title); };
        ul.append(a);
      });
      legBody.append(ul);
    } catch { legBody.append(make('p', 'Não foi possível carregar o acervo.', 'pf-empty')); }
  });
  legDet.append(legBody);
  wrap.append(legDet);

  root.replaceChildren(wrap);
}

/* ---------- Minha Agenda (§11) em /conta/#agenda ---------- */
async function renderMyAgenda(root) {
  root.replaceChildren(make('p', 'Carregando sua agenda…', 'pf-loading'));
  let ag;
  try {
    ag = await apiGet({ view: 'my_agenda' });
  } catch (e) {
    root.replaceChildren(emptyState('Erro ao abrir Minha Agenda', e.message));
    return;
  }
  const wrap = make('section', undefined, 'pf-card ev-agenda-wrap');
  const hd = make('div', undefined, 'pf-card-head');
  hd.append(make('h2', 'Minha Agenda'));
  const add = button('+ Novo evento', () => openCreateModal({ onSaved: () => renderMyAgenda(root) }), hd);
  add.className = 'opy-primary';
  wrap.append(hd);

  const subTabs = make('nav', undefined, 'pg-subtabs');
  let cur = 'upcoming';
  const defs = [
    ['upcoming', `Próximos (${ag.upcoming.length})`],
    ['registered', `Ingressos / QR (${ag.registered.length})`],
    ['confirmed', `Confirmados (${ag.confirmed.length})`],
    ['saved', `Salvos (${ag.saved.length})`],
    ['history', `Histórico (${ag.history.length})`],
    ['organizing', `Organizando (${ag.organizing.length})`]
  ];
  const listSlot = make('div', undefined, 'ev-agenda-list');
  const paintList = () => {
    subTabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sub === cur)));
    const items = ag[cur] || [];
    listSlot.replaceChildren();
    if (!items.length) {
      listSlot.append(emptyState('Nada aqui ainda', 'Explore eventos disponíveis e confirme participação para acompanhar pela sua agenda.', [['Explorar eventos', '/eventos/']]));
      return;
    }
    items.forEach(item => {
      const row = make('div', undefined, 'ev-agenda-row');
      const info = make('div');
      info.append(
        Object.assign(make('a', item.title, 'ev-agenda-title'), { href: item.href }),
        make('small', `${fmtDateTime(item.startsAt)} · ${item.placeLabel || 'Local a definir'} · ${item.statusLabel}`)
      );
      const rActs = make('div', undefined, 'ev-agenda-acts');
      if (item.ticket || item.myTicket) {
        const tk = item.ticket || item.myTicket;
        button(`QR Code (${tk.shortCode})`, () => showTicketModal(item.title, tk), rActs).className = 'opy-primary';
      }
      const go = make('a', 'Abrir', 'preview-secondary'); go.href = item.href;
      rActs.append(go);
      row.append(info, rActs);
      listSlot.append(row);
    });
  };
  defs.forEach(([k, lbl]) => {
    const b = button(lbl, () => { cur = k; paintList(); }, subTabs);
    b.className = 'pg-chip'; b.dataset.sub = k;
  });
  paintList();
  wrap.append(subTabs, listSlot);
  root.replaceChildren(wrap);
}

window.OpyEvents = { renderEventsPage, openCreateModal, renderMyAgenda, qrSvgNode, showTicketModal };
})();
