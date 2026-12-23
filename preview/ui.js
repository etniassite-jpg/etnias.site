// Componentes globais do Etnias (MEGA-UTAC 2, feat/design-system).
// window.OpyUI: modal (confirm/alert/prompt) em <dialog>, select próprio, máscara de telefone com DDI,
// validação de links de redes sociais, mensagens de erro próprias nos formulários (novalidate) e
// figurinhas embutidas no texto ("[Maracá]" vira a imagem). Sem dependências; carregar antes de preview.js.
(() => {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let uid = 0; const nextId = p => 'opy-ui-' + p + '-' + (++uid);

  // ---------- Frente B: ModalConfirme ----------
  // Uma fila: dois pedidos seguidos não se sobrepõem. Cada chamada devolve uma Promise.
  let queue = Promise.resolve();
  function modal(kind, message, opts = {}) {
    const run = () => new Promise(resolve => {
      const d = el('dialog', 'opy-modal' + (opts.danger ? ' is-danger' : ''));
      const titleId = nextId('t'), msgId = nextId('m');
      d.setAttribute('aria-labelledby', titleId); d.setAttribute('aria-describedby', msgId);
      if (kind !== 'alert') d.setAttribute('role', 'alertdialog');
      const form = el('form', 'opy-modal-body'); form.method = 'dialog'; form.noValidate = true;
      const h = el('h2', 'opy-modal-title', opts.title || (kind === 'confirm' ? 'Confirmar' : kind === 'prompt' ? 'Informe' : 'Aviso')); h.id = titleId;
      const p = el('p', 'opy-modal-msg', message); p.id = msgId;
      form.append(h, p);
      let input = null;
      if (kind === 'prompt') {
        input = el('input', 'opy-modal-input'); input.value = opts.value ?? ''; input.setAttribute('aria-labelledby', msgId);
        if (opts.inputMode) input.inputMode = opts.inputMode; if (opts.maxLength) input.maxLength = opts.maxLength;
        if (opts.readOnly) input.readOnly = true;
        form.append(input);
      }
      const row = el('div', 'opy-modal-actions');
      const cancel = el('button', 'opy-btn opy-btn--secondary', opts.cancel || (kind === 'prompt' && opts.readOnly ? 'Fechar' : 'Cancelar')); cancel.type = 'button'; cancel.value = 'cancel';
      const ok = el('button', 'opy-btn ' + (opts.danger ? 'opy-btn--danger' : 'opy-btn--primary'), opts.ok || (kind === 'confirm' ? 'Confirmar' : kind === 'prompt' && opts.readOnly ? 'Copiar' : 'OK')); ok.type = 'submit'; ok.value = 'ok';
      if (kind !== 'alert') row.append(cancel);
      row.append(ok); form.append(row); d.append(form);
      const opener = document.activeElement;
      let result = kind === 'confirm' ? false : kind === 'prompt' ? null : undefined;
      cancel.onclick = () => d.close('cancel');
      form.onsubmit = e => {
        e.preventDefault();
        if (kind === 'confirm') result = true;
        else if (kind === 'prompt') {
          result = input.value;
          if (opts.readOnly) { input.select(); try { navigator.clipboard?.writeText(input.value); } catch {} }
        }
        d.close('ok');
      };
      // Toque no fundo escuro fecha como "Cancelar".
      d.addEventListener('click', e => { if (e.target === d) d.close('cancel'); });
      d.addEventListener('close', () => { d.remove(); try { opener?.focus?.(); } catch {} resolve(result); }, { once: true });
      document.body.append(d);
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
      (input || (kind === 'confirm' && opts.danger ? cancel : ok)).focus();
      if (input && opts.readOnly) input.select();
    });
    const p = queue.then(run, run); queue = p.catch(() => {}); return p;
  }
  // Sem opções, o verbo da pergunta vira o botão ("Excluir esta publicação?" -> [Excluir]) e ações destrutivas ficam em vermelho.
  const DESTRUCTIVE = /^(Excluir|Apagar|Remover|Bloquear|Sair|Revogar|Encerrar|Cancelar|Retirar)(?![A-Za-zÀ-ÿ])/i;
  const confirm = (message, opts = {}) => {
    const m = String(message).match(/^([A-Za-zÀ-ÿ]+)/);
    const verb = m && m[1].length > 2 && !/^(Seu|Sua|Esta|Este|Povo|Mostrar|Voc)/.test(m[1]) ? m[1] : '';
    // "Cancelar este pedido?" não pode ter dois botões "Cancelar".
    return modal('confirm', message, { danger: DESTRUCTIVE.test(message), ok: verb || undefined, cancel: verb === 'Cancelar' ? 'Voltar' : undefined, ...opts });
  };
  const alert = (message, opts) => modal('alert', message, opts);
  const prompt = (message, value, opts = {}) => modal('prompt', message, { ...opts, value });
  // Link para copiar quando a área de transferência não está disponível.
  const copyLink = (message, url) => modal('prompt', message, { title: 'Copiar link', value: url, readOnly: true });

  // ---------- Frente C: Select próprio (sem <select>) ----------
  // select({name, id, label, options:[{value,label}], value, required, placeholder, onChange})
  // Devolve {root, input, value(get/set)}. O valor vai num <input type=hidden> com o mesmo name/id,
  // então formulários e quem lê `#id.value` continuam funcionando.
  const openSelects = new Set();
  document.addEventListener('pointerdown', e => { for (const s of openSelects) if (!s.root.contains(e.target)) s.close(); }, true);
  function select(cfg) {
    const root = el('div', 'opy-select');
    const hidden = el('input'); hidden.type = 'hidden'; if (cfg.name) hidden.name = cfg.name; if (cfg.id) hidden.id = cfg.id;
    const btn = el('button', 'opy-select-trigger'); btn.type = 'button';
    btn.setAttribute('role', 'combobox'); btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    if (cfg.label) btn.setAttribute('aria-label', cfg.label);
    const text = el('span', 'opy-select-value'); const caret = el('span', 'opy-select-caret'); caret.setAttribute('aria-hidden', 'true');
    btn.append(text, caret);
    const list = el('ul', 'opy-select-list'); const listId = nextId('l'); list.id = listId; list.setAttribute('role', 'listbox'); list.hidden = true; list.tabIndex = -1;
    if (cfg.label) list.setAttribute('aria-label', cfg.label);
    btn.setAttribute('aria-controls', listId);
    root.append(btn, list, hidden);
    let options = [], active = -1, current = '';
    const paint = () => {
      const o = options.find(x => x.value === current);
      text.textContent = o ? (cfg.display ? cfg.display(o) : o.label) : (cfg.placeholder || 'Escolha');
      root.classList.toggle('is-placeholder', !o || o.value === '');
      [...list.children].forEach((li, i) => {
        const sel = options[i].value === current;
        li.setAttribute('aria-selected', String(sel)); li.classList.toggle('is-active', i === active);
      });
      if (active >= 0 && list.children[active]) { btn.setAttribute('aria-activedescendant', list.children[active].id); list.children[active].scrollIntoView({ block: 'nearest' }); }
      else btn.removeAttribute('aria-activedescendant');
    };
    const setOptions = opts => {
      options = (opts || []).map(o => typeof o === 'string' ? { value: o, label: o } : { value: String(o.value), label: String(o.label ?? o.value) });
      list.replaceChildren(...options.map((o, i) => {
        const li = el('li', 'opy-select-option', o.label); li.id = listId + '-' + i; li.setAttribute('role', 'option');
        if (o.value === '') li.classList.add('is-empty');
        li.addEventListener('pointerdown', e => e.preventDefault());
        li.onclick = () => { choose(i); close(); btn.focus(); };
        return li;
      }));
      paint();
    };
    const choose = i => {
      if (i < 0 || i >= options.length) return;
      const changed = options[i].value !== current; current = options[i].value; active = i; descriptor.set.call(hidden, current);
      root.classList.remove('is-invalid'); paint();
      if (changed) { hidden.dispatchEvent(new Event('input', { bubbles: true })); hidden.dispatchEvent(new Event('change', { bubbles: true })); cfg.onChange?.(current); }
    };
    // value programático (input.value = 'x') também atualiza o que aparece no botão.
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(hidden, 'value', { get() { return descriptor.get.call(this); }, set(v) { current = String(v ?? ''); descriptor.set.call(this, current); active = options.findIndex(o => o.value === current); paint(); }, configurable: true });
    const api = {
      root, input: hidden, setOptions,
      get value() { return current; }, set value(v) { hidden.value = v; },
      open() { if (!list.hidden) return; list.hidden = false; root.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); active = Math.max(0, options.findIndex(o => o.value === current)); openSelects.add(api); paint(); },
      close() { if (list.hidden) return; list.hidden = true; root.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); openSelects.delete(api); btn.removeAttribute('aria-activedescendant'); }
    };
    const close = () => api.close();
    let typed = '', typedAt = 0;
    btn.onclick = () => list.hidden ? api.open() : close();
    btn.addEventListener('keydown', e => {
      const isOpen = !list.hidden;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!isOpen) { api.open(); return; } active = Math.min(options.length - 1, Math.max(0, active + (e.key === 'ArrowDown' ? 1 : -1))); paint(); }
      else if (e.key === 'Home' || e.key === 'End') { if (!isOpen) return; e.preventDefault(); active = e.key === 'Home' ? 0 : options.length - 1; paint(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (isOpen) { choose(active); close(); } else api.open(); }
      else if (e.key === 'Escape') { if (isOpen) { e.preventDefault(); e.stopPropagation(); close(); } }
      else if (e.key === 'Tab') { if (isOpen) { choose(active); close(); } }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Digitar letras pula para a opção que começa com elas.
        const now = Date.now(); typed = (now - typedAt > 700 ? '' : typed) + e.key.toLocaleLowerCase('pt-BR'); typedAt = now;
        const i = options.findIndex(o => o.label.toLocaleLowerCase('pt-BR').startsWith(typed));
        if (i >= 0) { if (isOpen) { active = i; paint(); } else choose(i); }
      }
    });
    if (cfg.required) { hidden.dataset.required = 'true'; }
    setOptions(cfg.options); hidden.value = cfg.value ?? '';
    return api;
  }
  // Troca um <select> já criado pelo componente, mantendo name, id, valor, required e as opções.
  function replaceSelect(native, extra = {}) {
    if (!native || native.tagName !== 'SELECT') return null;
    const s = select({
      name: native.name, id: native.id, required: native.required, value: native.value,
      label: extra.label || native.getAttribute('aria-label') || native.closest('label')?.firstChild?.textContent?.trim() || '',
      placeholder: extra.placeholder || ([...native.options].find(o => o.value === '')?.text) || 'Escolha',
      options: [...native.options].map(o => ({ value: o.value, label: o.text })), onChange: extra.onChange
    });
    if (native.className) s.root.classList.add(...native.className.split(/\s+/).filter(Boolean).map(c => c + '-wrap'));
    native.replaceWith(s.root);
    return s;
  }

  // ---------- Frente D: telefone internacional ----------
  // Máscaras por DDI (# = dígito). O backend de hoje (phoneOf em server/community.mjs) só aceita
  // números do Brasil; os outros países mostram a máscara e um aviso claro antes de enviar.
  const COUNTRIES = [
    { code: 'BR', ddi: '55', name: 'Brasil', flag: '🇧🇷', masks: ['(##) ####-####', '(##) #####-####'], accepted: true },
    { code: 'PT', ddi: '351', name: 'Portugal', flag: '🇵🇹', masks: ['### ### ###'] },
    { code: 'US', ddi: '1', name: 'Estados Unidos / Canadá', flag: '🇺🇸', masks: ['(###) ###-####'] },
    { code: 'AR', ddi: '54', name: 'Argentina', flag: '🇦🇷', masks: ['## ####-####', '## #####-####'] },
    { code: 'BO', ddi: '591', name: 'Bolívia', flag: '🇧🇴', masks: ['########'] },
    { code: 'CO', ddi: '57', name: 'Colômbia', flag: '🇨🇴', masks: ['### ### ####'] },
    { code: 'PY', ddi: '595', name: 'Paraguai', flag: '🇵🇾', masks: ['### ### ###'] },
    { code: 'PE', ddi: '51', name: 'Peru', flag: '🇵🇪', masks: ['### ### ###'] },
    { code: 'VE', ddi: '58', name: 'Venezuela', flag: '🇻🇪', masks: ['### ###-####'] },
    { code: 'GF', ddi: '594', name: 'Guiana Francesa', flag: '🇬🇫', masks: ['### ## ## ##'] }
  ];
  const digitsOf = v => String(v || '').replace(/\D/g, '');
  function maskDigits(digits, masks) {
    const max = Math.max(...masks.map(m => (m.match(/#/g) || []).length));
    const d = digits.slice(0, max);
    const mask = masks.find(m => (m.match(/#/g) || []).length >= d.length) || masks[masks.length - 1];
    let out = '', i = 0;
    for (const ch of mask) { if (i >= d.length) break; if (ch === '#') out += d[i++]; else out += ch; }
    return out;
  }
  const looksLikePhone = v => /^[\s(+]*\d/.test(v) && !/[a-z@]/i.test(v);
  // Liga a máscara num campo existente. mode 'phone' (só telefone) ou 'contact' (e-mail OU celular:
  // o seletor de país só aparece quando o texto parece telefone).
  function phoneField(input, mode = 'contact') {
    if (!input || input.dataset.opyPhone) return null;
    input.dataset.opyPhone = mode;
    const wrap = el('div', 'opy-phone'); input.replaceWith(wrap);
    let country = COUNTRIES[0];
    const ddi = select({
      label: 'País do celular', value: 'BR',
      options: COUNTRIES.map(c => ({ value: c.code, label: c.flag + ' +' + c.ddi + ' ' + c.name })),
      // O botão mostra só bandeira + DDI; a lista mostra o nome do país.
      // (Antes era um MutationObserver que reescrevia o rótulo: entrava em loop e travava a página.)
      display: o => o.label.split(' ').slice(0, 2).join(' '),
      onChange: v => { country = COUNTRIES.find(c => c.code === v) || COUNTRIES[0]; format(); input.focus(); }
    });
    ddi.root.classList.add('opy-phone-ddi');
    wrap.append(ddi.root, input);
    // No login o campo também aceita usuário: só vira telefone com + ou ( no início, ou com 10+ dígitos.
    const sync = () => { const v = input.value; const phone = mode === 'phone' || (looksLikePhone(v) && (mode !== 'login' || /^[+(]/.test(v.trim()) || digitsOf(v).length >= 10)); wrap.classList.toggle('is-phone', phone); return phone; };
    function format() {
      if (!sync()) return;
      let d = digitsOf(input.value);
      // Quem cola "+55 11 9..." ou "5511 9..." já com o DDI não fica com 55 repetido.
      if (input.value.trim().startsWith('+') && d.startsWith(country.ddi)) d = d.slice(country.ddi.length);
      const atEnd = input.selectionStart === input.value.length;
      input.value = maskDigits(d, country.masks);
      if (atEnd) input.setSelectionRange(input.value.length, input.value.length);
    }
    input.addEventListener('input', format);
    if (mode === 'phone') { input.inputMode = 'tel'; input.autocomplete = 'tel-national'; }
    format();
    const api = {
      get country() { return country; },
      isPhone: () => sync(),
      // Valor que vai para a API: "+55 11 90000-0000" (o servidor tira os 55 e valida DDD + número).
      value() { return sync() && !api.error(true) ? '+' + country.ddi + ' ' + input.value.trim() : input.value.trim(); },
      error(strict) {
        if (!sync() || (mode === 'login' && !strict)) return '';
        const d = digitsOf(input.value);
        const need = country.masks.map(m => (m.match(/#/g) || []).length);
        if (!need.includes(d.length)) return country.code === 'BR' ? 'Informe o celular com DDD: 10 ou 11 dígitos, como (11) 90000-0000.' : 'Número incompleto para ' + country.name + '.';
        if (!country.accepted) return 'Por enquanto o Etnias só confirma celulares do Brasil (+55). Use um e-mail para criar a conta.';
        if (country.code === 'BR' && !/^[1-9][0-9]9?[0-9]{8}$/.test(d)) return 'Confira o DDD e o número do celular.';
        return '';
      }
    };
    input._opyPhone = api;
    return api;
  }

  // ---------- Frente D: links de redes sociais ----------
  const SOCIAL = {
    instagram: { name: 'Instagram', hosts: ['instagram.com'], path: /^\/[A-Za-z0-9._]{1,30}\/?$/ },
    facebook: { name: 'Facebook', hosts: ['facebook.com', 'fb.com', 'fb.me'], path: /^\/(profile\.php|people\/|pages\/|groups\/)?[^\s]{1,200}$/ },
    tiktok: { name: 'TikTok', hosts: ['tiktok.com'], path: /^\/@[A-Za-z0-9._]{2,24}\/?$/ },
    youtube: { name: 'YouTube', hosts: ['youtube.com', 'youtu.be'], path: /^\/(@[\w.-]{3,30}|c\/[\w.-]+|channel\/[\w-]+|user\/[\w.-]+|watch\?v=[\w-]{6,}|[\w-]{6,})\/?/ },
    x: { name: 'X (Twitter)', hosts: ['x.com', 'twitter.com'], path: /^\/[A-Za-z0-9_]{1,15}\/?$/ },
    linkedin: { name: 'LinkedIn', hosts: ['linkedin.com'], path: /^\/(in|company|school)\/[^\s/]{2,100}\/?$/ },
    website: { name: 'Site', hosts: null, path: null }
  };
  function socialUrlError(value, network = 'website') {
    const v = String(value || '').trim(); if (!v) return '';
    const rule = SOCIAL[network] || SOCIAL.website;
    let u; try { u = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v); } catch { return 'Cole um link completo, como https://' + (rule.hosts?.[0] || 'seusite.com.br') + '/…'; }
    if (!/^https?:$/.test(u.protocol) || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || /\s/.test(v)) return 'Isto não parece um link. Exemplo: https://' + (rule.hosts?.[0] || 'seusite.com.br') + '/…';
    if (rule.hosts) {
      const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.|web\.)/, '');
      if (!rule.hosts.includes(host)) return 'O link precisa ser do ' + rule.name + ' (' + rule.hosts[0] + ').';
      if (rule.path && !rule.path.test(u.pathname + u.search)) return 'Confira o link do ' + rule.name + ': falta o nome do perfil.';
    }
    return '';
  }
  const normalizeUrl = v => { const s = String(v || '').trim(); return !s || /^https?:\/\//i.test(s) ? s : 'https://' + s; };

  // ---------- Frente D: novalidate + mensagens próprias ----------
  function messageFor(input) {
    const v = input.validity, label = (input.closest('label')?.firstChild?.textContent || input.getAttribute('aria-label') || 'Este campo').trim();
    if (input._opyPhone) { const e = input._opyPhone.error(); if (e) return e; }
    if (input.dataset.social) { const e = socialUrlError(input.value, input.dataset.social); if (e) return e; }
    if (input.type === 'hidden' && input.dataset.required === 'true' && !input.value) return 'Escolha uma opção em ' + label + '.';
    if (!v || v.valid) return '';
    if (v.valueMissing) return input.type === 'checkbox' ? 'Marque esta opção para continuar.' : 'Preencha ' + label.toLocaleLowerCase('pt-BR') + '.';
    if (v.tooShort) return label + ': no mínimo ' + input.minLength + ' caracteres.';
    if (v.tooLong) return label + ': no máximo ' + input.maxLength + ' caracteres.';
    if (v.typeMismatch) return input.type === 'email' ? 'Informe um e-mail válido, como nome@exemplo.com.' : input.type === 'url' ? 'Cole um link completo, começando com https://' : 'Confira o formato de ' + label.toLocaleLowerCase('pt-BR') + '.';
    if (v.patternMismatch) return input.title || 'Confira o formato de ' + label.toLocaleLowerCase('pt-BR') + '.';
    if (v.rangeUnderflow) return label + ': o mínimo é ' + input.min + '.';
    if (v.rangeOverflow) return label + ': o máximo é ' + input.max + '.';
    if (v.stepMismatch || v.badInput) return 'Confira o valor de ' + label.toLocaleLowerCase('pt-BR') + '.';
    return input.validationMessage || 'Confira este campo.';
  }
  function setFieldError(input, msg) {
    const host = input.closest('.opy-select, .opy-phone') || input;
    const errId = input.dataset.errorId || (input.dataset.errorId = nextId('e'));
    let err = document.getElementById(errId);
    const focusable = input.type === 'hidden' ? host.querySelector('button') : input;
    if (!msg) { err?.remove(); host.classList.remove('is-invalid'); focusable?.removeAttribute('aria-invalid'); return; }
    if (!err) { err = el('p', 'opy-field-error'); err.id = errId; err.setAttribute('role', 'alert'); (host.closest('label') || host).after(err); }
    err.textContent = msg; host.classList.add('is-invalid');
    if (focusable) { focusable.setAttribute('aria-invalid', 'true'); const ids = new Set((focusable.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)); ids.add(errId); focusable.setAttribute('aria-describedby', [...ids].join(' ')); }
  }
  function validateForm(form) {
    let first = null;
    for (const input of form.querySelectorAll('input, textarea')) {
      if (input.disabled || input.closest('[hidden]') || (input.type === 'hidden' && input.dataset.required !== 'true')) continue;
      const msg = messageFor(input); setFieldError(input, msg);
      if (msg && !first) first = input;
    }
    if (first) { const target = first.type === 'hidden' ? first.closest('.opy-select')?.querySelector('button') : first; target?.focus(); }
    return !first;
  }
  // Todo formulário passa a ser novalidate; antes do submit do próprio formulário, a validação
  // própria corre (captura no document vem antes dos handlers do form) e barra o envio inválido.
  function adopt(root) { for (const f of (root.querySelectorAll ? root.querySelectorAll('form') : [])) if (!f.noValidate && f.method !== 'dialog') f.noValidate = true; if (root.tagName === 'FORM' && root.method !== 'dialog') root.noValidate = true; }
  document.addEventListener('submit', e => {
    const form = e.target; if (!(form instanceof HTMLFormElement) || form.method === 'dialog' || form.dataset.opyValidate === 'off') return;
    if (!validateForm(form)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // Mensagem some assim que a pessoa corrige o campo.
  document.addEventListener('input', e => { const t = e.target; if (t?.dataset?.errorId && document.getElementById(t.dataset.errorId)) setFieldError(t, messageFor(t)); }, true);
  document.addEventListener('change', e => { const t = e.target; if (t?.dataset?.errorId && document.getElementById(t.dataset.errorId)) setFieldError(t, messageFor(t)); }, true);
  const start = () => { adopt(document); new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) adopt(n); }).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // ---------- Frente E5: figurinhas no texto ("[Maracá]") ----------
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  // Ícones que já existem nos assets e servem de figurinha mesmo sem o pacote carregado.
  const BUILTIN = { maraca: '/assets/opy/icons/maraca.png' };
  let catalog = null, catalogP = null;
  function stickerMap() {
    if (catalog) return Promise.resolve(catalog);
    if (!catalogP) catalogP = fetch('/api/community?view=stickers', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => r.ok ? r.json() : { packs: [] }).catch(() => ({ packs: [] }))
      .then(j => { const m = new Map(); for (const p of j.packs || []) for (const it of p.items || []) if (it?.name && it.mediaId) m.set(fold(it.name), '/api/media?id=' + it.mediaId); catalog = m; return m; });
    return catalogP;
  }
  const TOKEN = /\[([^\[\]\n]{1,40})\]/g;
  const imgFor = (name, url, size = 48) => { const im = el('img', 'opy-inline-sticker'); im.src = url; im.alt = 'Figurinha: ' + name; im.title = name; im.width = size; im.height = size; im.loading = 'lazy'; im.decoding = 'async'; return im; };
  // Texto puro -> fragmento. Nada de innerHTML: só nós de texto e <img>.
  function richText(text, opts = {}) {
    const size = Number(opts.size) > 0 ? Number(opts.size) : 48;
    const frag = document.createDocumentFragment(); const s = String(text ?? ''); let last = 0, m, pending = false;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(s))) {
      const key = fold(m[1]); const url = catalog?.get(key) || BUILTIN[key];
      if (!url && catalog) continue;
      if (m.index > last) frag.append(s.slice(last, m.index));
      if (url) frag.append(imgFor(m[1], url, size));
      else { const span = el('span', 'opy-sticker-token', m[0]); span.dataset.sticker = m[1]; frag.append(span); pending = true; }
      last = m.index + m[0].length;
    }
    if (last < s.length) frag.append(s.slice(last));
    if (pending) stickerMap().then(map => { for (const sp of document.querySelectorAll('span.opy-sticker-token')) { const url = map.get(fold(sp.dataset.sticker)); if (url) sp.replaceWith(imgFor(sp.dataset.sticker, url, size)); else sp.replaceWith(document.createTextNode(sp.textContent)); } });
    return frag;
  }
  // Figurinhas em nós JÁ desenhados (o linkified() corre antes): troca só nós de texto, nunca innerHTML.
  // Herda do antigo OpyStickerText do UTAC3 — agora é helper interno do OpyUI (D2), sem global próprio.
  function stickerize(root, size = 48) {
    if (!root || !TOKEN.test(root.textContent || '')) { TOKEN.lastIndex = 0; return root; }
    TOKEN.lastIndex = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; let n;
    while ((n = walker.nextNode())) nodes.push(n);
    const apply = map => {
      for (const node of nodes) {
        const t = node.nodeValue || ''; const frag = document.createDocumentFragment();
        let last = 0, m; TOKEN.lastIndex = 0;
        while ((m = TOKEN.exec(t))) {
          const url = map.get(fold(m[1])) || BUILTIN[fold(m[1])];
          if (!url) continue;
          frag.append(t.slice(last, m.index), imgFor(m[1], url, size)); last = m.index + m[0].length;
        }
        if (!last) continue;
        frag.append(t.slice(last)); node.replaceWith(frag);
      }
    };
    if (catalog) { apply(catalog); return root; }
    stickerMap().then(apply);   // sem catálogo ainda: aplica quando chegar
    return root;
  }
  // Cria o elemento já com o texto rico (atalho para make('p', texto)).
  const richNode = (tag, text, cls) => { const n = el(tag, cls); n.append(richText(text)); return n; };

  // ---------- Frente E1: selo COCAR (perfil verificado) ----------
  const COCAR_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false"><g fill="currentColor"><path d="M12 2.2c.9 2.4.9 5.6 0 8.6-.9-3-.9-6.2 0-8.6z"/><path d="M7.3 3.6c1.7 1.9 2.8 4.9 3 8-1.9-2.4-3-5.4-3-8z"/><path d="M16.7 3.6c0 2.6-1.1 5.6-3 8 .2-3.1 1.3-6.1 3-8z"/><path d="M3.6 7.1c2.3 1.1 4.4 3.4 5.6 6.2-2.6-1.4-4.6-3.6-5.6-6.2z"/><path d="M20.4 7.1c-1 2.6-3 4.8-5.6 6.2 1.2-2.8 3.3-5.1 5.6-6.2z"/></g><path class="cocar-band" d="M5.2 15.2c1.9-1.6 4.3-2.4 6.8-2.4s4.9.8 6.8 2.4l-1 2.3c-1.6-1.2-3.6-1.8-5.8-1.8s-4.2.6-5.8 1.8z"/><path class="cocar-grafismo" d="M7.4 17.6h9.2" stroke-width="1" stroke-dasharray="1.4 1.2"/></svg>';
  function cocar(label = 'Perfil verificado') { const s = el('span', 'opy-verified opy-cocar'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', label); s.title = label; s.innerHTML = COCAR_SVG; return s; }

  const growBox = (t, minH = 40, maxH = 220) => {
    if (!t) return;
    const l = t.value.length, prevL = Number(t.dataset.gl || 0), pt = t.scrollTop, end = (t.selectionStart ?? l) >= l - 1;
    if (l === 0) t.style.height = minH + 'px';
    else if (l < prevL) { t.style.height = minH + 'px'; t.style.height = Math.min(maxH, Math.max(minH, t.scrollHeight)) + 'px'; t.scrollTop = end ? t.scrollHeight : pt; }
    else if (t.scrollHeight > t.clientHeight && t.clientHeight < maxH) { t.style.height = Math.min(maxH, t.scrollHeight) + 'px'; if (end) t.scrollTop = t.scrollHeight; }
    else if (end && t.scrollHeight > t.clientHeight) t.scrollTop = t.scrollHeight;
    t.dataset.gl = String(l);
  };
  window.OpyUI = { confirm, alert, prompt, copyLink, select, replaceSelect, phoneField, socialUrlError, normalizeUrl, validateForm, setFieldError, richText, richNode, stickerize, stickerMap, cocar, COUNTRIES, maskDigits, growBox };

  // ---------- Botão Voltar do Android/Samsung/PWA: fecha modais/abas antes de sair do app ----------
  const isStandalonePwa = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  let lastBackToastAt = 0;
  const closeTopOverlay = () => {
    const openDlg = [...document.querySelectorAll('dialog[open]')].pop();
    if (openDlg && !openDlg.dataset.forced) { try { openDlg.close(); } catch {} return true; }
    const storyClose = document.querySelector('.sv-close, .opy-story-close');
    if (storyClose && storyClose.offsetParent !== null) { storyClose.click(); return true; }
    const sheetClose = document.querySelector('.ig-sheet-close, .opy-comments-close, .opy-drawer-close');
    if (sheetClose && sheetClose.offsetParent !== null) { sheetClose.click(); return true; }
    const chatBack = document.querySelector('#chat-back');
    if (chatBack && chatBack.offsetParent !== null && document.querySelector('.chat-app.is-thread-open, .chat-shell.is-open')) { chatBack.click(); return true; }
    const gmFull = document.querySelector('.is-gm-full .opy-gm-ctrl[aria-pressed="true"]');
    if (gmFull) { gmFull.click(); return true; }
    return false;
  };
  if (typeof window.history?.pushState === 'function') {
    if (isStandalonePwa() && history.length <= 1) {
      try { history.pushState({ opyGuard: 1 }, '', location.href); } catch {}
    }
    window.addEventListener('popstate', () => {
      if (closeTopOverlay()) {
        try { history.pushState({ opyGuard: 1 }, '', location.href); } catch {}
        return;
      }
      if (!isStandalonePwa()) return;
      const route = document.body?.dataset?.previewRoute || '';
      if (route && route !== 'home' && route !== 'entrar') {
        location.href = '/';
        return;
      }
      if (window.scrollY > 280) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        try { history.pushState({ opyGuard: 1 }, '', location.href); } catch {}
        return;
      }
      const now = Date.now();
      if (now - lastBackToastAt > 2200) {
        lastBackToastAt = now;
        try { history.pushState({ opyGuard: 1 }, '', location.href); } catch {}
        const t = document.createElement('div');
        t.textContent = 'Toque em Voltar novamente para sair do Etnias';
        t.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:99999;background:#1c2520;color:#fff;padding:10px 16px;border-radius:999px;font-size:13px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.35);';
        document.body.append(t);
        setTimeout(() => t.remove(), 2100);
      }
    });
  }

  // ---------- Auto-sincronização Web Push (Android/Samsung/iOS) quando permissão já foi concedida ----------
  window.OpySyncPush = async (meId, pushPublicKey) => {
    if (!meId || !pushPublicKey || !('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    try { if (localStorage.getItem('opy-push-' + meId) === 'off') return; } catch {}
    const syncKey = 'opy-push-synced-' + meId;
    if (sessionStorage.getItem(syncKey)) return;
    sessionStorage.setItem(syncKey, '1');
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const b64 = pushPublicKey.replace(/-/g, '+').replace(/_/g, '/');
        const key = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      if (sub) {
        await fetch('/api/community', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'push_subscribe', subscription: sub.toJSON() })
        });
        try { localStorage.setItem('opy-push-' + meId, 'on'); } catch {}
      }
    } catch {}
  };
})();
