// Suíte automatizada OPY Empregos (§§1–16):
// Valida perfil profissional + privacidade de currículo PDF, cadastro e autorização
// de empresas de RH (§9.1–§9.2), vagas pessoais/Páginas/RH com aprovação obrigatória na Maloca,
// candidaturas internas/externas com LGPD, painel do recrutador com etapas e chat,
// controle de vagas preenchidas/encerradas (§16), ATS log (§13.1), Maracá e API HTTP.
import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../../preview/server/store.mjs';
import {
  jobAction,
  jobsHomeView,
  jobDetailView,
  myJobsPortalView,
  jobsMedia,
  jobsMaracaItems,
  searchJobs,
  professionalProfileFor
} from '../../preview/server/jobs.mjs';
import { jobsAdminAction, jobsAdminView } from '../../preview/server/jobs-admin.mjs';
import { pageAction, pageView } from '../../preview/server/pages.mjs';
import { opyPagesAdminAction } from '../../preview/server/opy-pages-admin.mjs';
import { rbacAction } from '../../preview/server/rbac.mjs';
import { startServer } from './helpers-server.mjs';

const env = { OPY_ADMIN_USERNAMES: 'cacique' };
const mkAcc = (id, username, name, extra = {}) => ({
  id,
  username,
  name,
  belonging: 'indigena',
  povo: 'Terena',
  city: 'Campo Grande',
  uf: 'MS',
  createdAt: 1000,
  verified: true,
  ...extra
});

const adminAcc = mkAcc('10000000-0000-4000-8000-000000000001', 'cacique', 'Cacique Admin');
const modAcc = mkAcc('10000000-0000-4000-8000-000000000002', 'modera', 'Moderadora Yara');
const orgAcc = mkAcc('10000000-0000-4000-8000-000000000003', 'empregador', 'Empresa Yvy');
const rhAcc = mkAcc('10000000-0000-4000-8000-000000000004', 'consultoriarh', 'Consultoria RH Kunhã');
const candA = mkAcc('10000000-0000-4000-8000-000000000005', 'candidatoa', 'Kauê Candidato');
const visitorAcc = mkAcc('10000000-0000-4000-8000-000000000006', 'visitante', 'Potira Visitante');

function mkState() {
  const state = initialState();
  state.accounts = [adminAcc, modAcc, orgAcc, rhAcc, candA, visitorAcc];
  state.pages = [];
  state.jobs = [];
  state.jobApplications = [];
  state.rhAgencies = [];
  rbacAction(state, adminAcc, { action: 'admin_team_add', accountId: modAcc.id, level: 'moderator', roleTitle: 'Moderação Empregos' }, env);
  return state;
}

test('empregos: perfil profissional, privacidade de currículo PDF (§4 & §12) e acesso restrito', () => {
  const now = Date.now();
  const state = mkState();
  const cvId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  jobAction(state, candA, {
    action: 'job_profile_save',
    headline: 'Desenvolvedor Full-Stack & Mídia Indígena',
    area: 'Tecnologia e Comunicação',
    presentation: 'Experiência em sistemas comunitários e redes locais.',
    skills: 'Node.js, JavaScript, Redes',
    languages: 'Português, Terena',
    visibility: 'recruiters',
    openToWork: true,
    allowCvPublic: false
  }, { id: cvId, kind: 'file', name: 'cv-kaue.pdf' }, env, now);

  // Visitante comum NÃO vê perfil restrito a recrutadores nem baixa o CV PDF
  assert.equal(professionalProfileFor(state, visitorAcc, candA), null);
  assert.equal(jobsMedia(state, visitorAcc, cvId), null);

  // Próprio candidato vê tudo e acessa o próprio PDF com privateNoStore
  const ownProf = professionalProfileFor(state, candA, candA);
  assert.equal(ownProf.headline, 'Desenvolvedor Full-Stack & Mídia Indígena');
  assert.ok(ownProf.cvUrl.includes(cvId));
  assert.equal(jobsMedia(state, candA, cvId).privateNoStore, true);
});

test('empregos: empresas de RH exigem autorização da Maloca (§9.2) e diferenciam contratante vs recrutadora', () => {
  const now = Date.now();
  const state = mkState();

  const rhRes = jobAction(state, rhAcc, {
    action: 'job_rh_register',
    companyName: 'Kunhã Recrutamento e Seleção Ltda',
    tradeName: 'Kunhã Talents RH',
    cnpj: '12.345.678/0001-90',
    responsibleName: 'Consultoria RH Kunhã',
    email: 'contato@kunharh.test',
    description: 'Consultoria especializada em diversidade e inclusão profissional.'
  }, null, env, now);
  assert.equal(rhRes.status, 'pendente');

  // RH pendente não consegue publicar vaga vinculada -> 403
  assert.throws(
    () => jobAction(state, rhAcc, {
      action: 'job_create',
      rhAgencyId: rhRes.rhId,
      clientCompanyName: 'Banco Parceiro S/A',
      title: 'Analista de Projetos',
      description: 'Vaga afirmativa para gestão social.',
      modality: 'remoto'
    }, null, env, now),
    e => e.status === 403
  );

  // Moderador tenta autorizar empresa de RH -> 403 (§9.2 só admin)
  assert.throws(
    () => jobsAdminAction(state, modAcc, { action: 'admin_rh_decision', rhId: rhRes.rhId, decision: 'autorizar' }, env, now),
    e => e.status === 403
  );

  // Admin autoriza RH -> RH publica vaga confidencial vinculada
  jobsAdminAction(state, adminAcc, { action: 'admin_rh_decision', rhId: rhRes.rhId, decision: 'autorizar' }, env, now);
  const jRes = jobAction(state, rhAcc, {
    action: 'job_create',
    rhAgencyId: rhRes.rhId,
    clientCompanyName: 'Banco Parceiro S/A',
    rhHiddenClient: true,
    title: 'Analista de Projetos Territoriais',
    description: 'Atuação em projetos de sustentabilidade e impacto.',
    area: 'Administração e Projetos',
    modality: 'remoto',
    contractType: 'clt',
    hideSalary: true
  }, null, env, now);
  assert.equal(jRes.status, 'aguardando_aprovacao');

  jobsAdminAction(state, adminAcc, { action: 'admin_job_decision', jobId: jRes.jobId, decision: 'aprovar' }, env, now);

  // Público enxerga "Empresa confidencial (via RH)" + nome da RH e "A combinar"
  const pub = jobDetailView(state, visitorAcc, jRes.jobId, now);
  assert.equal(pub.employerName, 'Empresa confidencial (via RH)');
  assert.equal(pub.rhDetails.name, 'Kunhã Talents RH');
  assert.equal(pub.salaryLabel, 'A combinar');

  // Admin/RH dono enxerga a contratante real
  const priv = jobDetailView(state, rhAcc, jRes.jobId, now);
  assert.equal(priv.clientCompanyName, 'Banco Parceiro S/A');
});

test('empregos: integração Página do OPY, aprovação Maloca (§10.1), candidaturas LGPD, etapas, chat e vaga preenchida (§16)', () => {
  const now = Date.now();
  const state = mkState();
  const cvId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  // Cria e aprova Página do OPY
  const pgRes = pageAction(state, orgAcc, {
    action: 'page_create',
    name: 'Instituto Floresta Viva',
    tagline: 'Socioambiental e Educação',
    activityType: 'Organização indígena',
    category: 'Educação & Saberes',
    city: 'Manaus',
    about: 'Atuação na Amazônia.'
  });
  opyPagesAdminAction(state, adminAcc, { action: 'opy_page_approve', pageId: pgRes.pageId }, env, now);

  // Página divulga vaga -> começa pendente de aprovação
  const jbRes = jobAction(state, orgAcc, {
    action: 'job_create',
    pageId: pgRes.pageId,
    title: 'Educador(a) Agroecológico(a)',
    description: 'Formação prática em agrofloresta com jovens indígenas.',
    area: 'Meio Ambiente e Agroecologia',
    contractType: 'bolsa',
    modality: 'presencial',
    uf: 'AM',
    city: 'Manaus',
    vacancies: 2,
    salaryMin: 3200,
    applyMode: 'internal'
  }, null, env, now);
  assert.equal(jbRes.status, 'aguardando_aprovacao');
  assert.equal(jobsHomeView(state, candA, new URLSearchParams(), now).sections.recent.length, 0);
  assert.equal(searchJobs(state, candA, 'Agroecológico', now).length, 0);

  // Admin aprova e destaca na Maloca
  jobsAdminAction(state, adminAcc, { action: 'admin_job_decision', jobId: jbRes.jobId, decision: 'aprovar' }, env, now);
  jobsAdminAction(state, adminAcc, { action: 'admin_job_decision', jobId: jbRes.jobId, decision: 'destacar' }, env, now);

  assert.equal(jobsHomeView(state, candA, new URLSearchParams(), now).sections.featured.length, 1);
  assert.equal(searchJobs(state, candA, 'Agroecológico', now).length, 1);
  assert.equal(pageView(state, candA, pgRes.pageId).jobs.length, 1);

  // Candidatura sem consentimento LGPD -> 400
  assert.throws(
    () => jobAction(state, candA, { action: 'job_apply', jobId: jbRes.jobId, coverNote: 'Tenho interesse', consentShareCv: false }, null, env, now),
    e => e.status === 400
  );

  // Candidatura válida com CV + consentimento
  const appRes = jobAction(state, candA, {
    action: 'job_apply',
    jobId: jbRes.jobId,
    coverNote: 'Trabalho com SAFs há 5 anos.',
    consentShareCv: true
  }, { id: cvId, kind: 'file', name: 'cv-agro.pdf' }, env, now);
  assert.equal(appRes.application.status, 'recebida');

  // Recrutador da Página agora tem acesso autorizado ao CV da candidatura, terceiro NÃO
  assert.ok(jobsMedia(state, orgAcc, cvId));
  assert.equal(jobsMedia(state, visitorAcc, cvId), null);

  // Duplicada bloqueada -> 409
  assert.throws(
    () => jobAction(state, candA, { action: 'job_apply', jobId: jbRes.jobId, consentShareCv: true }, null, env, now),
    e => e.status === 409
  );

  // Recrutador avança para Entrevista + nota interna confidencial + abre chat
  jobAction(state, orgAcc, {
    action: 'job_application_status',
    jobId: jbRes.jobId,
    applicationId: appRes.application.id,
    status: 'entrevista',
    internalNotes: 'Candidato com ótimo portfólio (confidencial)',
    interviewNote: 'Quinta-feira às 14h'
  }, null, env, now);

  const chatRes = jobAction(state, orgAcc, { action: 'job_candidate_chat', jobId: jbRes.jobId, applicationId: appRes.application.id }, null, env, now);
  assert.equal(chatRes.chatKey, `id:${candA.id}`);

  // Candidato vê status Entrevista e convite, mas NÃO vê internalNotes
  const candView = jobDetailView(state, candA, jbRes.jobId, now);
  assert.equal(candView.myApplication.status, 'entrevista');
  assert.equal(candView.myApplication.internalNotes, undefined);

  // Maracá notificou candidato
  const maraca = jobsMaracaItems(state, candA);
  assert.ok(maraca.some(m => m.text.includes('Convite para entrevista')));

  // §16: Vaga marcada como Preenchida -> sai da vitrine pública, impede novas candidaturas, mas preserva histórico
  jobAction(state, orgAcc, { action: 'job_status_set', jobId: jbRes.jobId, status: 'preenchida' }, null, env, now);
  assert.equal(jobsHomeView(state, visitorAcc, new URLSearchParams(), now).sections.recent.length, 0);
  assert.equal(searchJobs(state, visitorAcc, 'Agroecológico', now).length, 0);
  assert.throws(
    () => jobAction(state, visitorAcc, { action: 'job_apply', jobId: jbRes.jobId, consentShareCv: true }, null, env, now),
    e => e.status === 404 || e.status === 409
  );
  // Portal e Admin preservam histórico
  assert.equal(myJobsPortalView(state, candA, now).myApplications.length, 1);
  assert.equal(jobsAdminView(state, adminAcc, env, now).overview.filled, 1);
});

test('empregos HTTP E2E (/api/community): criação, aprovação, candidatura com PDF, download protegido e encerramento', async () => {
  const srv = await startServer({ env: { OPY_ADMIN_USERNAMES: 'adm_jb' } });
  try {
    const adm = await srv.api({ action: 'register', name: 'Admin Empregos', username: 'adm_jb', googleKey: 'admjb@etnias.test', password: 'SenhaForte123!', acceptTerms: true });
    const emp = await srv.api({ action: 'register', name: 'Empresa E2E', username: 'emp_jb', googleKey: 'empjb@etnias.test', password: 'SenhaForte123!', acceptTerms: true });
    const cand = await srv.api({ action: 'register', name: 'Cand E2E', username: 'cand_jb', googleKey: 'candjb@etnias.test', password: 'SenhaForte123!', acceptTerms: true });
    const other = await srv.api({ action: 'register', name: 'Curioso E2E', username: 'other_jb', googleKey: 'otherjb@etnias.test', password: 'SenhaForte123!', acceptTerms: true });
    assert.equal(adm.status, 200);
    assert.equal(emp.status, 200);
    assert.equal(cand.status, 200);
    assert.equal(other.status, 200);

    // Empresa publica vaga via HTTP -> aguardando_aprovacao
    const cr = await srv.api({
      action: 'job_create',
      title: 'Coordenação Comunitária HTTP',
      description: 'Coordenação de projetos educacionais.',
      area: 'Educação e Saberes',
      modality: 'hibrido',
      uf: 'BA',
      city: 'Porto Seguro',
      contractType: 'clt'
    }, { cookie: emp.cookie });
    assert.equal(cr.status, 200);
    assert.equal(cr.data.status, 'aguardando_aprovacao');

    // Admin aprova
    const ap = await srv.api({ action: 'admin_job_decision', jobId: cr.data.jobId, decision: 'aprovar' }, { cookie: adm.cookie });
    assert.equal(ap.status, 200);

    // Vitrine lista
    const homeRes = await srv.get('/api/community?view=jobs&city=Porto', { cookie: cand.cookie });
    assert.equal(homeRes.status, 200);
    assert.equal(homeRes.data.items.length, 1);

    // Candidato envia currículo PDF válido (%PDF-1.4) + consentimento LGPD
    const pdfB64 = Buffer.from('%PDF-1.4\n% Curriculo teste Etnias\n').toString('base64');
    const appRes = await srv.api({
      action: 'job_apply',
      jobId: cr.data.jobId,
      coverNote: 'Candidatura HTTP com PDF',
      consentShareCv: true,
      cvMedia: { name: 'meu-cv.pdf', data: `data:application/pdf;base64,${pdfB64}` }
    }, { cookie: cand.cookie });
    assert.equal(appRes.status, 200);

    // Recrutador lê detalhe e obtém link do CV
    const detEmp = await srv.get(`/api/community?view=job&id=${cr.data.jobId}`, { cookie: emp.cookie });
    assert.equal(detEmp.status, 200);
    const cvUrl = detEmp.data.applications[0].cvUrl;
    assert.ok(cvUrl.startsWith('/api/media?id='));

    // Empregador baixa o PDF (200), terceiro não autorizado recebe 404 (§12)!
    const okPdf = await srv.get(cvUrl, { cookie: emp.cookie });
    assert.equal(okPdf.status, 200);
    const blockedPdf = await srv.get(cvUrl, { cookie: other.cookie });
    assert.equal(blockedPdf.status, 404);

    // Marca como preenchida
    const fillRes = await srv.api({ action: 'job_status_set', jobId: cr.data.jobId, status: 'preenchida' }, { cookie: emp.cookie });
    assert.equal(fillRes.status, 200);
    assert.equal(fillRes.data.status, 'preenchida');

    const homeAfter = await srv.get('/api/community?view=jobs', { cookie: cand.cookie });
    assert.equal(homeAfter.data.items.length, 0);
  } finally {
    await srv.stop();
  }
});
