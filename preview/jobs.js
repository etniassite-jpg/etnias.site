(function () {
'use strict';
const S = window.OpyShared;
if (!S) return;
const { make, button, api, apiGet, change, toast, showError, emptyState, avatarNode, plural, shrinkPhoto } = S;

const MOD_LABELS = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' };
const CONTRACT_LABELS = {
  clt: 'Emprego formal (CLT)',
  temporario: 'Trabalho temporário',
  estagio: 'Estágio / Aprendizagem',
  autonomo: 'Autônomo / Serviços',
  remoto: 'Trabalho remoto',
  comunitario: 'Oportunidade comunitária',
  colaborativo: 'Projeto colaborativo',
  bolsa: 'Bolsa / Formação',
  pj: 'Prestação de serviços (PJ)'
};
const STAGE_OPTIONS = [
  ['recebida', 'Recebida'],
  ['em_analise', 'Em análise'],
  ['em_processo', 'Em processo seletivo'],
  ['entrevista', 'Entrevista'],
  ['aprovada', 'Aprovada'],
  ['nao_selecionada', 'Não selecionada'],
  ['encerrada', 'Encerrada']
];

const fmtDate = ts => ts ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(ts)) : '';
const fmtDateTime = ts => ts ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts)) : '';
const toDateInput = ts => {
  if (!ts) return '';
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function readFileAsData(file, maxMb = 5) {
  return new Promise((resolve, reject) => {
    if (file.size > maxMb * 1024 * 1024) {
      reject(new Error(`O arquivo excede o limite de ${maxMb} MB.`));
      return;
    }
    const r = new FileReader();
    r.onload = () => resolve({ name: file.name, data: r.result });
    r.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
    r.readAsDataURL(file);
  });
}

function closeAllDialogs() {
  document.querySelectorAll('dialog.jb-dialog').forEach(d => { try { d.close(); } catch {} d.remove(); });
}

function openDialog(title, subTitle) {
  closeAllDialogs();
  const dlg = make('dialog');
  dlg.className = 'opy-dialog jb-dialog';
  const hd = make('div', undefined, 'opy-dialog-heading');
  const tx = make('div');
  tx.append(make('h2', title));
  if (subTitle) tx.append(make('p', subTitle));
  const x = make('button', '✕');
  x.type = 'button';
  x.setAttribute('aria-label', 'Fechar');
  x.onclick = () => dlg.close();
  hd.append(tx, x);
  dlg.append(hd);
  document.body.append(dlg);
  dlg.onclose = () => dlg.remove();
  dlg.showModal();
  return dlg;
}

const fld = (label, el) => {
  const lb = make('label', undefined, 'ev-field');
  lb.append(make('span', label), el);
  return lb;
};

/* ---------- Modal Cadastro Empresa de RH (§9.1 & §9.2) ---------- */
function openRhModal(onSaved, existing = null) {
  const dlg = openDialog(
    existing ? 'Editar empresa de RH' : 'Cadastrar Empresa de RH / Recrutamento',
    'Empresas de RH passam por verificação e autorização administrativa na Maloca dos Caciques (§9.2).'
  );
  const form = make('form', undefined, 'ev-form');
  const iComp = Object.assign(make('input'), { required: true, maxLength: 120, value: existing?.companyName || '', placeholder: 'Razão social completa' });
  const iTrade = Object.assign(make('input'), { maxLength: 100, value: existing?.tradeName || '', placeholder: 'Nome fantasia (ex.: Talentos da Floresta RH)' });
  const iCnpj = Object.assign(make('input'), { maxLength: 24, value: existing?.cnpj || '', placeholder: '00.000.000/0001-00 (quando aplicável)' });
  const iResp = Object.assign(make('input'), { required: true, maxLength: 80, value: existing?.responsibleName || S.state?.me?.name || '' });
  const iEmail = Object.assign(make('input'), { type: 'email', required: true, maxLength: 100, value: existing?.email || S.state?.me?.googleKey || '', placeholder: 'rh@empresa.com.br' });
  const iPhone = Object.assign(make('input'), { maxLength: 32, value: existing?.phone || '', placeholder: '+55 (00) 90000-0000' });
  const iSite = Object.assign(make('input'), { type: 'url', maxLength: 200, value: existing?.site || '', placeholder: 'https://...' });
  const iAreas = Object.assign(make('input'), { maxLength: 200, value: existing?.areas || '', placeholder: 'Ex.: Tecnologia, Saúde, Educação, Projetos sociais' });
  const iDesc = Object.assign(make('textarea'), { required: true, rows: 3, maxLength: 1500, value: existing?.description || '', placeholder: 'Descreva os serviços de recrutamento e seleção…' });
  const iDoc = Object.assign(make('input'), { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,application/pdf,image/*' });

  form.append(
    fld('Razão social *', iComp),
    fld('Nome fantasia', iTrade),
    fld('CNPJ (quando aplicável)', iCnpj),
    fld('Responsável pela empresa *', iResp),
    fld('E-mail corporativo *', iEmail),
    fld('Telefone de contato', iPhone),
    fld('Site institucional', iSite),
    fld('Áreas de atuação', iAreas),
    fld('Descrição dos serviços *', iDesc),
    fld('Documento de identificação empresarial (opcional, até 5 MB)', iDoc)
  );

  const sub = make('button', existing ? 'Salvar alterações' : 'Enviar cadastro para autorização', 'opy-primary');
  sub.type = 'submit';
  form.append(sub);
  form.onsubmit = async e => {
    e.preventDefault();
    sub.disabled = true;
    try {
      const docMedia = iDoc.files?.[0] ? await readFileAsData(iDoc.files[0], 5) : undefined;
      const res = await change({
        action: 'job_rh_register',
        ...(existing ? { rhId: existing.id } : {}),
        companyName: iComp.value,
        tradeName: iTrade.value,
        cnpj: iCnpj.value,
        responsibleName: iResp.value,
        email: iEmail.value,
        phone: iPhone.value,
        site: iSite.value,
        areas: iAreas.value,
        description: iDesc.value,
        ...(docMedia ? { docMedia } : {})
      });
      dlg.close();
      toast(res?.status === 'autorizada' ? 'Empresa de RH autorizada!' : 'Cadastro de RH enviado para verificação na Maloca!');
      if (onSaved) onSaved(res);
    } catch (er) {
      showError(er.message);
      sub.disabled = false;
    }
  };
  dlg.append(form);
}

/* ---------- Modal Publicar / Editar Vaga (§5) ---------- */
async function openJobModal(opts = {}) {
  let meta = opts.meta || null;
  if (!meta) {
    try { meta = await apiGet({ view: 'jobs' }); } catch (e) { showError(e.message); return; }
  }
  const jb = opts.job || null;
  const cats = meta.categories || [];
  const myPages = meta.myPages || [];
  const myRhs = (meta.myRhAgencies || []).filter(r => r.status === 'autorizada');

  const dlg = openDialog(
    jb ? 'Editar vaga' : 'Divulgar oportunidade de trabalho',
    !jb && meta.requireApproval && !meta.canAutoApprove
      ? 'Todas as vagas passam por aprovação administrativa na Maloca dos Caciques antes da publicação (§10.1).'
      : ''
  );

  const form = make('form', undefined, 'ev-form');
  const sOrigin = make('select');
  sOrigin.append(new Option('Meu perfil pessoal / empregador direto', 'user'));
  for (const p of myPages) sOrigin.append(new Option(`Página do OPY: ${p.name}`, `page:${p.id}`));
  for (const r of myRhs) sOrigin.append(new Option(`Empresa de RH: ${r.name}`, `rh:${r.id}`));
  if (jb?.pageId) sOrigin.value = `page:${jb.pageId}`;
  else if (jb?.rhId) sOrigin.value = `rh:${jb.rhId}`;
  else if (opts.pageId) sOrigin.value = `page:${opts.pageId}`;
  if (jb) sOrigin.disabled = true;

  const iTitle = Object.assign(make('input'), { required: true, minLength: 3, maxLength: 100, value: jb?.title || '', placeholder: 'Ex.: Educador(a) Social ou Desenvolvedor(a) Web' });
  const iComp = Object.assign(make('input'), { maxLength: 100, value: jb?.clientCompanyName || jb?.companyName || '', placeholder: 'Nome da empresa ou organização contratante' });
  const cHiddenClient = Object.assign(make('input'), { type: 'checkbox', checked: !!jb?.rhHiddenClient });
  const lHidden = make('label', undefined, 'ev-check-row');
  lHidden.append(cHiddenClient, make('span', 'Empresa contratante confidencial (divulgar em nome da RH)'));

  const sArea = make('select');
  cats.forEach(c => sArea.append(new Option(c.name, c.name)));
  if (jb?.area && cats.some(c => c.name === jb.area)) sArea.value = jb.area;

  const sContract = make('select');
  for (const [k, v] of Object.entries(CONTRACT_LABELS)) sContract.append(new Option(v, k));
  sContract.value = jb?.contractType || 'clt';

  const sMod = make('select');
  for (const [k, v] of Object.entries(MOD_LABELS)) sMod.append(new Option(v, k));
  sMod.value = jb?.modality || 'presencial';

  const sEdu = make('select');
  for (const ed of (meta.educationLevels || ['Qualquer escolaridade', 'Ensino Médio', 'Superior completo'])) sEdu.append(new Option(ed, ed));
  if (jb?.educationLevel) sEdu.value = jb.educationLevel;

  const iVac = Object.assign(make('input'), { type: 'number', min: 1, max: 500, value: String(jb?.vacancies || 1) });
  const iUf = Object.assign(make('input'), { maxLength: 4, value: jb?.uf || '', placeholder: 'UF (ex.: AM, SP, MS)' });
  const iCity = Object.assign(make('input'), { maxLength: 60, value: jb?.city || '', placeholder: 'Cidade' });
  const iAddr = Object.assign(make('input'), { maxLength: 160, value: jb?.address || '', placeholder: 'Endereço ou referência (quando presencial)' });

  const cHideSal = Object.assign(make('input'), { type: 'checkbox', checked: !!jb?.hideSalary });
  const lHideSal = make('label', undefined, 'ev-check-row');
  lHideSal.append(cHideSal, make('span', 'Não divulgar faixa salarial ("A combinar")'));
  const iSalMin = Object.assign(make('input'), { type: 'number', min: 0, value: jb?.salaryMin ? String(jb.salaryMin) : '', placeholder: 'Salário mín. R$' });
  const iSalMax = Object.assign(make('input'), { type: 'number', min: 0, value: jb?.salaryMax ? String(jb.salaryMax) : '', placeholder: 'Salário máx. R$' });
  const iSalLbl = Object.assign(make('input'), { maxLength: 80, value: jb?.salaryLabel && jb.salaryLabel !== 'A combinar' ? jb.salaryLabel : '', placeholder: 'Ou texto livre (ex.: R$ 3.500 + benefícios)' });

  const iWorkload = Object.assign(make('input'), { maxLength: 80, value: jb?.workload || '', placeholder: 'Ex.: 40h semanais' });
  const iSchedule = Object.assign(make('input'), { maxLength: 80, value: jb?.schedule || '', placeholder: 'Ex.: Segunda a sexta, 8h às 17h' });
  const iDeadline = Object.assign(make('input'), { type: 'date', value: toDateInput(jb?.deadline) });

  const iDesc = Object.assign(make('textarea'), { required: true, rows: 3, maxLength: 4000, value: jb?.description || '', placeholder: 'Descreva a oportunidade, contexto e propósito…' });
  const iResp = Object.assign(make('textarea'), { rows: 2, maxLength: 2500, value: jb?.responsibilities || '', placeholder: 'Principais atividades e responsabilidades' });
  const iReq = Object.assign(make('textarea'), { rows: 2, maxLength: 2500, value: jb?.requirements || '', placeholder: 'Requisitos obrigatórios' });
  const iBen = Object.assign(make('input'), { maxLength: 800, value: jb?.benefits || '', placeholder: 'Benefícios (ex.: Vale-alimentação, auxílio internet)' });

  const sApply = make('select');
  sApply.append(
    new Option('Candidatura pela plataforma Etnias (currículo + perfil)', 'internal'),
    new Option('Link externo (site / formulário da empresa)', 'external'),
    new Option('Ambos (plataforma e link externo)', 'both')
  );
  sApply.value = jb?.applyMode || 'internal';
  const iExt = Object.assign(make('input'), { type: 'url', maxLength: 240, value: jb?.externalUrl || '', placeholder: 'https://...' });
  const iEmail = Object.assign(make('input'), { type: 'email', maxLength: 100, value: jb?.contactEmail || '', placeholder: 'E-mail para dúvidas (opcional)' });
  const iLogo = Object.assign(make('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });

  const r1 = make('div', undefined, 'ev-row-2'); r1.append(fld('Área profissional', sArea), fld('Tipo de oportunidade', sContract));
  const r2 = make('div', undefined, 'ev-row-2'); r2.append(fld('Modalidade', sMod), fld('Escolaridade', sEdu));
  const r3 = make('div', undefined, 'ev-row-2'); r3.append(fld('UF', iUf), fld('Cidade', iCity));
  const r4 = make('div', undefined, 'ev-row-2'); r4.append(fld('Salário mínimo (opcional)', iSalMin), fld('Salário máximo (opcional)', iSalMax));
  const r5 = make('div', undefined, 'ev-row-2'); r5.append(fld('Quantidade de vagas', iVac), fld('Prazo de candidatura', iDeadline));
  const r6 = make('div', undefined, 'ev-row-2'); r6.append(fld('Jornada', iWorkload), fld('Horário', iSchedule));

  form.append(
    fld('Quem divulga esta vaga', sOrigin),
    fld('Título da vaga / cargo *', iTitle),
    fld('Empresa ou organização contratante', iComp),
    lHidden,
    r1, r2, r3,
    fld('Endereço (opcional)', iAddr),
    lHideSal, r4,
    fld('Texto de remuneração (opcional)', iSalLbl),
    r5, r6,
    fld('Descrição da oportunidade *', iDesc),
    fld('Responsabilidades', iResp),
    fld('Requisitos', iReq),
    fld('Benefícios', iBen),
    fld('Forma de candidatura', sApply),
    fld('Link externo de candidatura (quando aplicável)', iExt),
    fld('E-mail de contato', iEmail),
    fld('Logotipo da empresa (opcional, até 2 MB)', iLogo)
  );

  const sub = make('button', jb ? 'Salvar alterações' : 'Publicar vaga', 'opy-primary');
  sub.type = 'submit';
  form.append(sub);

  form.onsubmit = async e => {
    e.preventDefault();
    sub.disabled = true;
    try {
      let pageId = '', rhAgencyId = '';
      if (sOrigin.value.startsWith('page:')) pageId = sOrigin.value.slice(5);
      else if (sOrigin.value.startsWith('rh:')) rhAgencyId = sOrigin.value.slice(3);
      let logoMedia = undefined;
      if (iLogo.files?.[0]) logoMedia = await shrinkPhoto(iLogo.files[0], { maxSide: 800, quality: 0.85 });

      const res = await change({
        action: jb ? 'job_update' : 'job_create',
        ...(jb ? { jobId: jb.id } : { pageId, rhAgencyId }),
        title: iTitle.value,
        companyName: iComp.value,
        clientCompanyName: iComp.value,
        rhHiddenClient: cHiddenClient.checked,
        area: sArea.value,
        contractType: sContract.value,
        modality: sMod.value,
        educationLevel: sEdu.value,
        vacancies: Number(iVac.value) || 1,
        uf: iUf.value,
        city: iCity.value,
        address: iAddr.value,
        hideSalary: cHideSal.checked,
        salaryMin: iSalMin.value ? Number(iSalMin.value) : 0,
        salaryMax: iSalMax.value ? Number(iSalMax.value) : 0,
        salaryLabel: iSalLbl.value,
        workload: iWorkload.value,
        schedule: iSchedule.value,
        deadline: iDeadline.value ? new Date(iDeadline.value + 'T23:59:59').getTime() : 0,
        description: iDesc.value,
        responsibilities: iResp.value,
        requirements: iReq.value,
        benefits: iBen.value,
        applyMode: sApply.value,
        externalUrl: iExt.value,
        contactEmail: iEmail.value,
        ...(logoMedia ? { logoMedia } : {})
      });
      dlg.close();
      toast(res?.status === 'publicada' ? 'Vaga publicada!' : 'Vaga enviada para análise da Maloca dos Caciques.');
      if (opts.onSaved) opts.onSaved(res);
    } catch (er) {
      showError(er.message);
      sub.disabled = false;
    }
  };
  dlg.append(form);
}

/* ---------- Modal Candidatura Interna (§7 & §12 LGPD) ---------- */
function openApplyModal(job, onApplied) {
  const dlg = openDialog(`Candidatar-se: ${job.title}`, `Contratante: ${job.employerName}${job.rhName ? ` · Condução: ${job.rhName}` : ''}`);
  const form = make('form', undefined, 'ev-form');
  const prof = job.myProfile;

  const profBox = make('div', undefined, 'jb-prof-preview');
  if (prof && (prof.headline || prof.hasCv)) {
    profBox.append(
      make('strong', 'Seu Perfil Profissional será incluído:'),
      make('p', `${prof.headline || 'Sem título definido'}${prof.location ? ' · ' + prof.location : ''}`),
      make('small', prof.hasCv ? `Currículo cadastrado no perfil: ${prof.cvFileName}` : 'Você pode anexar um currículo PDF abaixo.')
    );
  } else {
    profBox.append(
      make('strong', 'Dica: preencha também seu Perfil Profissional'),
      make('small', 'Você pode enviar sua candidatura agora e complementar experiências em Meu Perfil → Profissional.')
    );
  }

  const iNote = Object.assign(make('textarea'), {
    rows: 4,
    maxLength: 1500,
    placeholder: 'Escreva uma breve apresentação profissional destacando sua trajetória e interesse nesta oportunidade…'
  });
  const iCv = Object.assign(make('input'), { type: 'file', accept: '.pdf,.doc,.docx,application/pdf' });
  const cConsent = Object.assign(make('input'), { type: 'checkbox', required: true });
  const lConsent = make('label', undefined, 'ev-check-row');
  lConsent.append(cConsent, make('span', `Autorizo compartilhar meu perfil profissional e currículo com ${job.rhName || job.employerName} exclusivamente para este processo seletivo (§12 LGPD).`));

  form.append(
    profBox,
    fld('Apresentação profissional', iNote),
    fld(prof?.hasCv ? 'Substituir currículo para esta vaga (opcional, PDF até 5 MB)' : 'Anexar currículo em PDF/DOCX (até 5 MB)', iCv),
    lConsent
  );

  const sub = make('button', 'Enviar candidatura', 'opy-primary');
  sub.type = 'submit';
  form.append(sub);
  form.onsubmit = async e => {
    e.preventDefault();
    sub.disabled = true;
    try {
      const cvMedia = iCv.files?.[0] ? await readFileAsData(iCv.files[0], 5) : undefined;
      await change({
        action: 'job_apply',
        jobId: job.id,
        coverNote: iNote.value,
        consentShareCv: cConsent.checked,
        ...(cvMedia ? { cvMedia } : {})
      });
      dlg.close();
      toast('Candidatura enviada! Acompanhe o andamento aqui ou no Maracá.');
      if (onApplied) onApplied();
    } catch (er) {
      showError(er.message);
      sub.disabled = false;
    }
  };
  dlg.append(form);
}

/* ---------- Cartão de Vaga ---------- */
function jobCard(j) {
  const a = make('a', undefined, 'jb-card' + (j.featured ? ' is-featured' : ''));
  a.href = j.href;
  const top = make('div', undefined, 'jb-card-top');
  const logoWrap = make('div', undefined, 'jb-card-logo');
  if (j.logo) {
    logoWrap.append(Object.assign(make('img'), { src: j.logo, alt: j.employerName, loading: 'lazy', decoding: 'async' }));
  } else {
    logoWrap.append(make('span', (j.employerName || 'V').slice(0, 1).toUpperCase(), 'jb-logo-init'));
  }
  const headInfo = make('div', undefined, 'jb-card-head');
  const bRow = make('div', undefined, 'jb-badges-mini');
  if (j.featured) bRow.append(make('span', 'Destaque', 'ev-badge ev-badge-feat'));
  if (j.modality === 'remoto') bRow.append(make('span', 'Remoto', 'ev-badge is-free'));
  if (j.status !== 'publicada') bRow.append(make('span', j.statusLabel, 'ev-badge is-status'));
  headInfo.append(bRow, make('strong', j.title), make('small', j.employerName + (j.rhName ? ` · via ${j.rhName}` : '')));
  top.append(logoWrap, headInfo);

  const meta = make('div', undefined, 'jb-card-meta');
  meta.append(
    make('span', `${CONTRACT_LABELS[j.contractType] || j.contractType}`),
    make('span', `📍 ${j.placeLabel}`),
    make('span', `💰 ${j.salaryLabel}`)
  );
  const foot = make('div', undefined, 'jb-card-foot');
  foot.append(
    make('small', `${j.area} · ${fmtDate(j.createdAt)}`),
    make('small', j.iApplied ? `✓ ${j.myApplicationLabel}` : `${j.vacancies} ${j.vacancies === 1 ? 'vaga' : 'vagas'}`)
  );
  a.append(top, meta, foot);
  return a;
}

/* ---------- Página Individual da Vaga (§6, §7, §8, §16) ---------- */
async function renderJobDetail(root, jobId) {
  root.replaceChildren(make('p', 'Carregando vaga…', 'pf-loading'));
  let jb;
  try {
    jb = await apiGet({ view: 'job', id: jobId });
    api({ action: 'job_visit', jobId }).catch(() => {});
  } catch (e) {
    root.replaceChildren(emptyState('Vaga indisponível', e.message, [['Voltar para Empregos', '/empregos/']]));
    return;
  }

  document.title = `${jb.title} · Empregos · Etnias`;
  const wrap = make('div', undefined, 'jb-detail');
  const back = make('a', '← Voltar para Empregos', 'area-back');
  back.href = '/empregos/';
  wrap.append(back);

  const hero = make('section', undefined, 'pf-card jb-hero');
  const bRow = make('div', undefined, 'ev-badges-row');
  if (jb.featured) bRow.append(make('span', 'Vaga em destaque', 'ev-badge is-feat'));
  bRow.append(
    make('span', jb.area, 'ev-badge'),
    make('span', MOD_LABELS[jb.modality] || jb.modality, 'ev-badge'),
    make('span', CONTRACT_LABELS[jb.contractType] || jb.contractType, 'ev-badge'),
    make('span', jb.statusLabel, 'ev-badge ' + (jb.status === 'publicada' ? 'is-free' : 'is-status'))
  );

  const hTop = make('div', undefined, 'jb-hero-top');
  const logoWrap = make('div', undefined, 'jb-hero-logo');
  if (jb.logo) logoWrap.append(Object.assign(make('img'), { src: jb.logo, alt: jb.employerName }));
  else logoWrap.append(make('span', (jb.employerName || 'E').slice(0, 1).toUpperCase(), 'jb-logo-init'));
  const hTxt = make('div');
  hTxt.append(bRow, make('h1', jb.title));

  const orgBox = make('div', undefined, 'jb-org-links');
  const empLink = make('a', `Contratante: ${jb.employerName}`, 'ev-org-link');
  empLink.href = jb.employerHref;
  orgBox.append(empLink);
  if (jb.rhDetails) {
    orgBox.append(make('span', ` · Recrutamento conduzido por ${jb.rhDetails.name}`, 'jb-rh-tag'));
  }
  hTxt.append(orgBox);
  hTop.append(logoWrap, hTxt);
  hero.append(hTop);

  if (jb.correctionNote) {
    const al = make('div', undefined, 'ev-alert is-warn');
    al.append(make('strong', 'Ajuste solicitado pela Maloca: '), document.createTextNode(jb.correctionNote));
    hero.append(al);
  }
  if (jb.rejectedReason) {
    const al = make('div', undefined, 'ev-alert is-danger');
    al.append(make('strong', 'Vaga não aprovada: '), document.createTextNode(jb.rejectedReason));
    hero.append(al);
  }

  const info = make('div', undefined, 'ev-info-grid');
  const cell = (k, v) => { const d = make('div'); d.append(make('small', k), make('strong', v)); return d; };
  info.append(
    cell('Localização', jb.placeLabel + (jb.address ? ' · ' + jb.address : '')),
    cell('Remuneração', jb.salaryLabel),
    cell('Vagas', `${jb.vacancies} ${jb.vacancies === 1 ? 'oportunidade' : 'oportunidades'}`),
    cell('Escolaridade', jb.educationLevel || 'Qualquer escolaridade'),
    ...(jb.workload ? [cell('Jornada', jb.workload + (jb.schedule ? ' · ' + jb.schedule : ''))] : []),
    ...(jb.deadline ? [cell('Prazo de candidatura', fmtDate(jb.deadline))] : [])
  );
  hero.append(info);

  // Minha Candidatura (§7)
  if (jb.myApplication) {
    const ap = jb.myApplication;
    const box = make('div', undefined, 'jb-my-app');
    box.append(
      make('strong', `Sua candidatura está: ${ap.statusLabel}`),
      make('small', `Enviada em ${fmtDateTime(ap.createdAt)}${ap.interviewNote ? ' · Entrevista: ' + ap.interviewNote : ''}`)
    );
    if (['recebida', 'em_analise'].includes(ap.status)) {
      const canc = button('Cancelar minha candidatura', async () => {
        if (!confirm('Cancelar sua candidatura nesta vaga?')) return;
        await change({ action: 'job_apply_cancel', jobId: jb.id });
        toast('Candidatura cancelada.');
        renderJobDetail(root, jb.id);
      }, box);
      canc.className = 'preview-secondary';
    }
    hero.append(box);
  }

  const acts = make('div', undefined, 'ev-cta-row');
  if (jb.canApply && !jb.myApplication) {
    if (jb.applyMode !== 'external') {
      const b = button('Candidatar-se no Etnias', () => openApplyModal(jb, () => renderJobDetail(root, jb.id)), acts);
      b.className = 'opy-primary';
    }
    if (jb.externalUrl && (jb.applyMode === 'external' || jb.applyMode === 'both')) {
      const ext = make('a', 'Candidatar-se no site externo ↗', jb.applyMode === 'external' ? 'opy-primary' : 'preview-secondary');
      ext.href = jb.externalUrl; ext.target = '_blank'; ext.rel = 'noopener noreferrer';
      ext.title = 'Esta candidatura será realizada fora do Etnias.site';
      acts.append(ext);
    }
  }
  const svBtn = button(jb.iSaved ? 'Vaga salva ✓' : 'Salvar vaga', async () => {
    const r = await change({ action: 'job_save', jobId: jb.id });
    toast(r.saved ? 'Vaga salva nos seus favoritos.' : 'Removida das vagas salvas.');
    renderJobDetail(root, jb.id);
  }, acts);
  svBtn.className = 'preview-secondary';

  const shBtn = button('Compartilhar no feed', async () => {
    const txt = window.prompt('Escreva uma observação para compartilhar esta vaga no feed (opcional):', '') ?? null;
    if (txt === null) return;
    await change({ action: 'job_share', jobId: jb.id, text: txt });
    toast('Vaga compartilhada no feed!');
  }, acts);
  shBtn.className = 'preview-secondary';

  if (!jb.canManage) {
    const repBtn = button('Denunciar vaga', async () => {
      const reason = window.prompt('Motivo da denúncia (ex.: vaga falsa, golpe, dados inconsistentes):');
      if (!reason?.trim()) return;
      await change({ action: 'job_report', jobId: jb.id, reason });
      toast('Denúncia enviada à Maloca dos Caciques.');
    }, acts);
    repBtn.className = 'preview-secondary';
  }
  hero.append(acts);
  wrap.append(hero);

  // Detalhes completos (§6)
  const descCard = make('section', undefined, 'pf-card ev-section');
  descCard.append(make('h2', 'Descrição da oportunidade'), make('p', jb.description, 'ev-desc'));
  if (jb.responsibilities) descCard.append(make('h3', 'Responsabilidades'), make('p', jb.responsibilities, 'ev-desc'));
  if (jb.requirements) descCard.append(make('h3', 'Requisitos'), make('p', jb.requirements, 'ev-desc'));
  if (jb.desiredQualifications) descCard.append(make('h3', 'Qualificações desejadas'), make('p', jb.desiredQualifications, 'ev-desc'));
  if (jb.benefits) descCard.append(make('h3', 'Benefícios'), make('p', jb.benefits, 'ev-desc'));
  if (jb.requestedDocs) descCard.append(make('small', 'Documentos solicitados: ' + jb.requestedDocs));
  if (jb.contactEmail) descCard.append(make('small', 'Dúvidas sobre a vaga: ' + jb.contactEmail));
  wrap.append(descCard);

  // Painel do Empregador e Recrutador (§8 & §16)
  if (jb.canManage) {
    const panel = make('section', undefined, 'pf-card ev-section jb-recruiter-panel');
    const pHead = make('div', undefined, 'pf-card-head');
    pHead.append(make('h2', 'Painel do Empregador e Recrutador'));
    const mActs = make('div', undefined, 'ev-head-acts');
    button('Editar vaga', () => openJobModal({ job: jb, onSaved: () => renderJobDetail(root, jb.id) }), mActs).className = 'preview-secondary';
    if (jb.status === 'publicada') {
      button('Marcar como Preenchida', async () => {
        if (!confirm('Marcar vaga como Preenchida? Ela sairá da vitrine pública e encerrará novas candidaturas, mantendo todo o histórico (§16).')) return;
        await change({ action: 'job_status_set', jobId: jb.id, status: 'preenchida' });
        toast('Vaga marcada como preenchida.');
        renderJobDetail(root, jb.id);
      }, mActs).className = 'opy-primary';
      button('Encerrar vaga', async () => {
        if (!confirm('Encerrar esta vaga para novas candidaturas?')) return;
        await change({ action: 'job_status_set', jobId: jb.id, status: 'encerrada' });
        toast('Vaga encerrada.');
        renderJobDetail(root, jb.id);
      }, mActs).className = 'preview-secondary';
    }
    pHead.append(mActs);
    panel.append(pHead);

    const m = jb.metrics || { viewsTotal: 0, applicationsCount: 0, byStage: {} };
    panel.append(make('p', `${m.viewsTotal} visualizações · ${m.applicationsCount} candidaturas · ${m.byStage?.entrevista || 0} em entrevista · ${m.byStage?.aprovada || 0} aprovada(s)`, 'ev-stats-bar'));

    const apps = jb.applications || [];
    if (!apps.length) {
      panel.append(make('p', 'Nenhuma candidatura recebida nesta vaga ainda.', 'pf-empty'));
    } else {
      for (const ap of apps) {
        const card = make('article', undefined, 'jb-cand-card');
        const cTop = make('div', undefined, 'jb-cand-top');
        const who = make('div', undefined, 'jb-cand-who');
        who.append(avatarNode(ap.candidateName, ap.candidateAvatar, 40));
        const wt = make('div');
        wt.append(make('strong', ap.candidateName), make('small', [ap.headline, ap.city].filter(Boolean).join(' · ') || 'Candidato(a)'));
        who.append(wt);
        const stPill = make('span', ap.statusLabel, 'ev-badge');
        cTop.append(who, stPill);
        card.append(cTop);

        if (ap.coverNote) card.append(make('p', ap.coverNote, 'jb-cand-note'));
        if (ap.skills?.length) card.append(make('small', 'Competências: ' + ap.skills.join(', ')));

        const cActs = make('div', undefined, 'ev-cta-row');
        if (ap.cvUrl) {
          const cvA = make('a', `📄 Baixar currículo (${ap.cvFileName})`, 'preview-secondary');
          cvA.href = ap.cvUrl; cvA.target = '_blank';
          cActs.append(cvA);
        }
        button('Conversar no Chat', async () => {
          const r = await change({ action: 'job_candidate_chat', jobId: jb.id, applicationId: ap.id });
          if (r?.chatKey) location.href = '/chat/?p=' + encodeURIComponent(r.chatKey);
        }, cActs).className = 'preview-secondary';

        const selStage = make('select');
        for (const [sv, sl] of STAGE_OPTIONS) selStage.append(new Option(sl, sv));
        selStage.value = ap.status;
        const iNote = Object.assign(make('input'), { maxLength: 1500, value: ap.internalNotes || '', placeholder: 'Observação interna do recrutador' });
        const bSave = button('Atualizar etapa', async () => {
          let interviewNote = ap.interviewNote || '';
          if (selStage.value === 'entrevista') {
            const resp = window.prompt('Instruções ou data/link da entrevista para enviar ao candidato (opcional):', interviewNote);
            if (resp !== null) interviewNote = resp;
          }
          await change({
            action: 'job_application_status',
            jobId: jb.id,
            applicationId: ap.id,
            status: selStage.value,
            internalNotes: iNote.value,
            interviewNote
          });
          toast('Etapa do processo seletivo atualizada!');
          renderJobDetail(root, jb.id);
        }, cActs);
        bSave.className = 'opy-primary';
        cActs.append(selStage, iNote);
        card.append(cActs);
        panel.append(card);
      }
    }
    wrap.append(panel);
  }

  root.replaceChildren(wrap);
}

/* ---------- Portal Profissional, Candidaturas e RH (§4, §7, §8, §9.1) ---------- */
async function renderProfessionalPortal(root) {
  root.replaceChildren(make('p', 'Carregando portal profissional…', 'pf-loading'));
  let portal;
  try {
    portal = await apiGet({ view: 'jobs_portal' });
  } catch (e) {
    root.replaceChildren(emptyState('Portal Profissional', e.message, [['Voltar para Empregos', '/empregos/']]));
    return;
  }

  const wrap = make('section', undefined, 'pf-card jb-portal');
  const head = make('div', undefined, 'pf-card-head');
  head.append(make('h2', 'Perfil Profissional e Empregos'));
  const hActs = make('div', undefined, 'ev-head-acts');
  button('+ Publicar vaga', () => openJobModal({ onSaved: () => renderProfessionalPortal(root) }), hActs).className = 'opy-primary';
  button('+ Cadastrar Empresa de RH', () => openRhModal(() => renderProfessionalPortal(root)), hActs).className = 'preview-secondary';
  const empLink = make('a', 'Explorar Vagas →', 'preview-secondary'); empLink.href = '/empregos/';
  hActs.append(empLink);
  head.append(hActs);
  wrap.append(head);

  let subTab = 'perfil';
  const subNav = make('nav', undefined, 'pg-subtabs');
  const slot = make('div', undefined, 'jb-portal-body');
  const defs = [
    ['perfil', 'Perfil Profissional & CV'],
    ['candidaturas', `Minhas Candidaturas (${portal.myApplications.length})`],
    ['salvas', `Vagas Salvas (${portal.savedJobs.length})`],
    ['recrutador', `Vagas que gerencio (${portal.managingJobs.length})`],
    ['rh', `Empresas de RH (${portal.myRhAgencies.length})`]
  ];

  const paintSub = () => {
    subNav.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sub === subTab)));
    slot.replaceChildren();

    if (subTab === 'perfil') {
      const p = portal.profile || {};
      const form = make('form', undefined, 'ev-form');
      const iHead = Object.assign(make('input'), { maxLength: 100, value: p.headline || '', placeholder: 'Ex.: Professora de Língua Indígena | Gestão Ambiental' });
      const sArea = make('select');
      sArea.append(new Option('Selecione sua área profissional', ''));
      (portal.categories || []).forEach(c => sArea.append(new Option(c.name, c.name)));
      if (p.area) sArea.value = p.area;
      const iPres = Object.assign(make('textarea'), { rows: 3, maxLength: 2500, value: p.presentation || '', placeholder: 'Resumo da sua trajetória profissional, objetivos e vivências…' });
      const iCity = Object.assign(make('input'), { maxLength: 60, value: p.city || '' });
      const iUf = Object.assign(make('input'), { maxLength: 4, value: p.uf || '', placeholder: 'UF' });
      const iSkills = Object.assign(make('input'), { maxLength: 300, value: (p.skills || []).join(', '), placeholder: 'Ex.: Agroecologia, Gestão de projetos, Pacote Office' });
      const iLangs = Object.assign(make('input'), { maxLength: 200, value: (p.languages || []).join(', '), placeholder: 'Ex.: Português, Guarani, Espanhol' });
      const iExp = Object.assign(make('textarea'), { rows: 3, maxLength: 2000, value: (p.experience || []).map(x => `${x.role} | ${x.company} | ${x.period}`).join('\n'), placeholder: 'Uma por linha: Cargo | Organização | Período' });
      const iEdu = Object.assign(make('textarea'), { rows: 2, maxLength: 1500, value: (p.education || []).map(x => `${x.course} | ${x.institution} | ${x.period}`).join('\n'), placeholder: 'Uma por linha: Curso/Formação | Instituição | Ano' });
      const iCert = Object.assign(make('input'), { maxLength: 400, value: (p.certifications || []).join(', '), placeholder: 'Cursos e certificações separados por vírgula' });
      const iPort = Object.assign(make('input'), { type: 'text', inputMode: 'url', maxLength: 200, value: p.portfolioUrl || '', placeholder: 'https://... ou linkedin.com/in/...' });

      const sVis = make('select');
      sVis.append(
        new Option('Público na plataforma (empregadores e comunidade)', 'public'),
        new Option('Apenas empregadores e empresas de RH autorizadas', 'recruiters'),
        new Option('Privado (usado somente quando eu me candidatar)', 'private')
      );
      sVis.value = p.visibility || 'public';
      const cOpen = Object.assign(make('input'), { type: 'checkbox', checked: p.openToWork !== false });
      const lOpen = make('label', undefined, 'ev-check-row'); lOpen.append(cOpen, make('span', 'Disponível para trabalhar / receber oportunidades'));
      const cPubCv = Object.assign(make('input'), { type: 'checkbox', checked: !!p.allowCvPublic });
      const lPubCv = make('label', undefined, 'ev-check-row'); lPubCv.append(cPubCv, make('span', 'Permitir download do meu currículo por recrutadores autorizados'));
      const iCv = Object.assign(make('input'), { type: 'file', accept: '.pdf,.doc,.docx,application/pdf' });

      const rowLoc = make('div', undefined, 'ev-row-2');
      rowLoc.append(fld('Cidade', iCity), fld('UF', iUf));
      const rowMain = make('div', undefined, 'ev-row-2');
      rowMain.append(fld('Título / Cargo profissional', iHead), fld('Área de atuação', sArea));

      form.append(
        rowMain, rowLoc,
        fld('Apresentação profissional', iPres),
        fld('Competências e habilidades (separadas por vírgula)', iSkills),
        fld('Idiomas', iLangs),
        fld('Experiência profissional (Cargo | Empresa | Período)', iExp),
        fld('Formação acadêmica (Curso | Instituição | Período)', iEdu),
        fld('Cursos e certificações', iCert),
        fld('Link de portfólio ou projetos', iPort),
        fld('Privacidade do Perfil Profissional', sVis),
        lOpen, lPubCv,
        fld(p.hasCv ? `Atualizar currículo PDF (atual: ${p.cvFileName})` : 'Enviar currículo em PDF / DOCX (até 5 MB)', iCv)
      );
      if (p.hasCv && p.cvUrl) {
        const cvRow = make('div', undefined, 'ev-cta-row');
        const link = make('a', `📄 Abrir currículo salvo (${p.cvFileName})`, 'preview-secondary'); link.href = p.cvUrl; link.target = '_blank';
        const rem = button('Remover CV', async () => {
          await change({ action: 'job_profile_save', removeCv: true });
          toast('Currículo removido.');
          renderProfessionalPortal(root);
        }, cvRow);
        rem.className = 'preview-secondary';
        cvRow.prepend(link);
        form.append(cvRow);
      }
      const st = make('p', '', 'preview-feedback');
      const sv = make('button', 'Salvar Perfil Profissional', 'opy-primary'); sv.type = 'submit';
      form.append(st, sv);
      form.onsubmit = async e => {
        e.preventDefault(); sv.disabled = true; st.textContent = 'Salvando perfil profissional…';
        try {
          const cvMedia = iCv.files?.[0] ? await readFileAsData(iCv.files[0], 5) : undefined;
          const parseLines = (txt, keys) => txt.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
            const parts = line.split('|').map(x => x.trim());
            const obj = {};
            keys.forEach((k, idx) => { obj[k] = parts[idx] || ''; });
            return obj;
          });
          await change({
            action: 'job_profile_save',
            headline: iHead.value,
            role: iHead.value,
            area: sArea.value,
            presentation: iPres.value,
            city: iCity.value,
            uf: iUf.value,
            skills: iSkills.value,
            languages: iLangs.value,
            experience: parseLines(iExp.value, ['role', 'company', 'period']),
            education: parseLines(iEdu.value, ['course', 'institution', 'period']),
            certifications: iCert.value,
            portfolioUrl: iPort.value,
            visibility: sVis.value,
            openToWork: cOpen.checked,
            allowCvPublic: cPubCv.checked,
            ...(cvMedia ? { cvMedia } : {})
          });
          st.textContent = 'Perfil profissional salvo!';
          toast('Perfil profissional salvo!');
          renderProfessionalPortal(root);
        } catch (er) {
          st.textContent = er?.message || 'Não foi possível salvar o perfil profissional.';
          showError(st.textContent);
        } finally {
          sv.disabled = false;
        }
      };
      slot.append(form);
    } else if (subTab === 'candidaturas') {
      if (!portal.myApplications.length) slot.append(emptyState('Nenhuma candidatura enviada', 'Explore as oportunidades disponíveis e envie seu currículo.', [['Explorar vagas', '/empregos/']]));
      portal.myApplications.forEach(a => {
        const row = make('div', undefined, 'ev-agenda-row');
        const info = make('div');
        info.append(
          Object.assign(make('a', a.jobTitle, 'ev-agenda-title'), { href: a.href }),
          make('small', `${a.employerName} · Etapa: ${a.statusLabel}${a.interviewNote ? ' · Entrevista: ' + a.interviewNote : ''}`)
        );
        const rA = make('div', undefined, 'ev-agenda-acts');
        const go = make('a', 'Acompanhar', 'preview-secondary'); go.href = a.href; rA.append(go);
        row.append(info, rA);
        slot.append(row);
      });
    } else if (subTab === 'salvas') {
      if (!portal.savedJobs.length) slot.append(make('p', 'Você ainda não salvou vagas.', 'pf-empty'));
      else {
        const g = make('div', undefined, 'jb-grid');
        portal.savedJobs.forEach(j => g.append(jobCard(j)));
        slot.append(g);
      }
    } else if (subTab === 'recrutador') {
      if (!portal.managingJobs.length) slot.append(make('p', 'Você ainda não divulgou vagas.', 'pf-empty'));
      portal.managingJobs.forEach(j => {
        const row = make('div', undefined, 'ev-agenda-row');
        const info = make('div');
        info.append(
          Object.assign(make('a', j.title, 'ev-agenda-title'), { href: j.href }),
          make('small', `${j.statusLabel} · ${j.applicationsCount} candidatura(s) · ${j.employerName}`)
        );
        const rA = make('div', undefined, 'ev-agenda-acts');
        const go = make('a', 'Gerenciar candidatos', 'opy-primary'); go.href = j.href; rA.append(go);
        row.append(info, rA);
        slot.append(row);
      });
    } else if (subTab === 'rh') {
      if (!portal.myRhAgencies.length) slot.append(make('p', 'Você ainda não cadastrou nenhuma empresa de RH ou consultoria.', 'pf-empty'));
      portal.myRhAgencies.forEach(r => {
        const row = make('div', undefined, 'ev-agenda-row');
        const info = make('div');
        info.append(make('strong', r.tradeName || r.companyName), make('small', `Status: ${r.statusLabel}${r.reason ? ' · ' + r.reason : ''}`));
        const rA = make('div', undefined, 'ev-agenda-acts');
        button('Editar', () => openRhModal(() => renderProfessionalPortal(root), r), rA).className = 'preview-secondary';
        row.append(info, rA);
        slot.append(row);
      });
    }
  };

  defs.forEach(([k, l]) => {
    const b = button(l, () => { subTab = k; paintSub(); }, subNav);
    b.className = 'pg-chip'; b.dataset.sub = k;
  });
  paintSub();
  wrap.append(subNav, slot);
  root.replaceChildren(wrap);
}

/* ---------- Vitrine Principal (/empregos/) ---------- */
const filterState = { q: '', area: '', modality: '', contractType: '', city: '', uf: '', education: '', minSalary: '', posted: '', employer: '', scope: 'all' };

async function renderJobsPage(root) {
  const params = new URLSearchParams(location.search);
  const jobId = params.get('v') || '';
  if (jobId) return renderJobDetail(root, jobId);
  if (params.get('tab') === 'perfil') return renderProfessionalPortal(root);

  root.replaceChildren(make('p', 'Carregando oportunidades…', 'pf-loading'));
  let data;
  try {
    data = await apiGet({ view: 'jobs', ...Object.fromEntries(Object.entries(filterState).filter(([, v]) => v)) });
  } catch (e) {
    root.replaceChildren(emptyState('Não foi possível abrir Empregos', e.message, [['Tentar de novo', () => renderJobsPage(root)]]));
    return;
  }

  const wrap = make('div', undefined, 'jb-home');
  const head = make('header', undefined, 'ev-home-head');
  const hTxt = make('div');
  hTxt.append(make('h1', 'Empregos e Oportunidades'), make('p', 'Vagas formais, projetos comunitários, trabalho remoto, autônomos e empresas parceiras.', 'area-sub'));
  const hActs = make('div', undefined, 'ev-head-acts');
  button('+ Publicar vaga', () => openJobModal({ meta: data, onSaved: () => renderJobsPage(root) }), hActs).className = 'opy-primary';
  const profA = make('a', 'Meu Perfil Profissional', 'preview-secondary'); profA.href = '/conta/#profissional';
  const mineBtn = button(filterState.scope === 'mine' ? 'Ver todas' : 'Minhas vagas', () => {
    filterState.scope = filterState.scope === 'mine' ? 'all' : 'mine';
    renderJobsPage(root);
  }, hActs);
  mineBtn.className = 'preview-secondary';
  hActs.append(profA);
  button('Sou Empresa de RH', () => openRhModal(() => renderJobsPage(root)), hActs).className = 'preview-secondary';
  head.append(hTxt, hActs);
  wrap.append(head);

  // Pesquisa e filtros (§3)
  const fForm = make('form', undefined, 'ev-filters');
  const qIn = Object.assign(make('input'), { type: 'search', value: filterState.q, placeholder: 'Buscar cargo, palavra-chave ou empresa…' });
  const cIn = Object.assign(make('input'), { type: 'text', value: filterState.city, placeholder: 'Cidade' });
  const ufIn = Object.assign(make('input'), { type: 'text', maxLength: 4, value: filterState.uf, placeholder: 'UF', style: 'max-width:72px' });

  const sMod = make('select');
  sMod.append(new Option('Todas modalidades', ''), ...Object.entries(MOD_LABELS).map(([k, v]) => new Option(v, k)));
  sMod.value = filterState.modality;

  const sContract = make('select');
  sContract.append(new Option('Todos contratos', ''), ...Object.entries(CONTRACT_LABELS).map(([k, v]) => new Option(v, k)));
  sContract.value = filterState.contractType;

  const sEdu = make('select');
  sEdu.append(new Option('Escolaridade', ''), ...(data.educationLevels || []).map(x => new Option(x, x)));
  sEdu.value = filterState.education;

  const sPosted = make('select');
  sPosted.append(new Option('Qualquer data', ''), new Option('Últimas 24h', '24h'), new Option('Últimos 7 dias', '7d'), new Option('Últimos 30 dias', '30d'));
  sPosted.value = filterState.posted;

  const bGo = make('button', 'Filtrar', 'preview-secondary'); bGo.type = 'submit';
  fForm.append(qIn, cIn, ufIn, sMod, sContract, sEdu, sPosted, bGo);
  fForm.onsubmit = e => {
    e.preventDefault();
    filterState.q = qIn.value.trim();
    filterState.city = cIn.value.trim();
    filterState.uf = ufIn.value.trim().toUpperCase();
    filterState.modality = sMod.value;
    filterState.contractType = sContract.value;
    filterState.education = sEdu.value;
    filterState.posted = sPosted.value;
    renderJobsPage(root);
  };
  wrap.append(fForm);

  // Áreas profissionais (caixa de seleção)
  const areaBar = make('div', undefined, 'ev-cats');
  const areaSel = make('select', undefined, 'pg-cat-select');
  areaSel.setAttribute('aria-label', 'Filtrar por área profissional');
  areaSel.append(new Option('Todas as áreas profissionais', ''));
  for (const areaName of (data.categories || []).map(c => c.name)) {
    areaSel.append(new Option(areaName, areaName));
  }
  areaSel.value = filterState.area || '';
  areaSel.onchange = () => {
    filterState.area = areaSel.value;
    renderJobsPage(root);
  };
  areaBar.append(areaSel);
  wrap.append(areaBar);

  const hasFilters = Object.entries(filterState).some(([k, v]) => k !== 'scope' ? !!v : v !== 'all');
  const addSec = (title, items) => {
    if (!items?.length) return;
    const sec = make('section', undefined, 'ev-section');
    sec.append(make('h2', title));
    const grid = make('div', undefined, 'jb-grid');
    items.forEach(j => grid.append(jobCard(j)));
    sec.append(grid);
    wrap.append(sec);
  };

  if (hasFilters) {
    if (!data.items.length) wrap.append(emptyState('Nenhuma vaga encontrada', 'Ajuste os filtros ou divulgue uma nova oportunidade.', [['Limpar filtros', () => { Object.keys(filterState).forEach(k => filterState[k] = k === 'scope' ? 'all' : ''); renderJobsPage(root); }]]));
    else addSec(`Resultados (${data.total})`, data.items);
  } else {
    addSec('Vagas em destaque', data.sections.featured);
    addSec('Oportunidades recentes', data.sections.recent);
    if (data.myProfile?.area || data.myProfile?.city) addSec('Vagas recomendadas para você', data.sections.recommended);
    addSec('Trabalho remoto', data.sections.remote);
    addSec('Estágios e aprendizagem', data.sections.internships);
    addSec('Trabalhos temporários', data.sections.temporary);
    addSec('Para profissionais autônomos e projetos', data.sections.freelance);
    addSec('Oportunidades comunitárias', data.sections.community);

    if (data.employers?.length) {
      const sec = make('section', undefined, 'ev-section');
      sec.append(make('h2', 'Empresas e organizações contratantes'));
      const g = make('div', undefined, 'jb-partners-grid');
      data.employers.forEach(emp => {
        const card = make('a', undefined, 'jb-partner-card'); card.href = emp.href;
        card.append(make('strong', emp.name), make('small', `${emp.openJobs} vaga(s) aberta(s)${emp.city ? ' · ' + emp.city : ''}`));
        g.append(card);
      });
      sec.append(g);
      wrap.append(sec);
    }

    if (data.rhPartners?.length) {
      const sec = make('section', undefined, 'ev-section');
      sec.append(make('h2', 'Empresas de RH e recrutamento parceiras'));
      const g = make('div', undefined, 'jb-partners-grid');
      data.rhPartners.forEach(rh => {
        const card = make('div', undefined, 'jb-partner-card');
        card.append(make('strong', rh.name), make('small', `${rh.openJobs} vaga(s) ativa(s) · ${rh.areas || 'Multissetorial'}`));
        g.append(card);
      });
      sec.append(g);
      wrap.append(sec);
    }

    if (!data.sections.recent.length && !data.sections.featured.length) {
      wrap.append(emptyState('Nenhuma vaga publicada ainda', 'Seja a primeira pessoa ou organização a divulgar uma oportunidade.', [['+ Publicar primeira vaga', () => openJobModal({ meta: data, onSaved: () => renderJobsPage(root) })], ['Ver acervo Etnias 1.0', '/empregos/?legacy=1']]));
    }
  }

  root.replaceChildren(wrap);
}

window.OpyJobs = { renderJobsPage, openJobModal, openRhModal, renderProfessionalPortal };
})();
