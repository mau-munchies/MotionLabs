// Motionlabs Studio — fase 1 (mock estático): ícones, tema, seções, menus, diálogo, toasts, campo numérico.
// Os comportamentos aqui são o contrato dos componentes propostos em docs/STUDIO-FASE1-PROPOSTA.md.

// ---------- ícones: os caminhos do src/editor/Icon.tsx + os novos (marcados) que trocam os glifos Unicode ----------
const ICONS = {
  chevron: 'm9 5 7 7-7 7', down: 'm6 9 6 6 6-6', plus: 'M12 5v14M5 12h14', text: 'M4 6V4h16v2M12 4v16M8 20h8',
  rect: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z', circle: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  cursor: 'm5 3 14 9-7 1-3 7Z', image: 'M4 4h16v16H4ZM4 16l5-5 4 4 3-3 4 4M8 8h.01', upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4', folder: 'M3 7V4h6l2 3h10v13H3Z', save: 'M5 3h12l4 4v14H3V3ZM7 3v6h10V3M7 21v-8h10v8',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2', redo: 'm15 5 5 5-5 5M20 10H10a6 6 0 0 0-6 6v2',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1', moon: 'M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z',
  settings: 'M4 7h16M4 17h16M8 4v6M16 14v6', play: 'm8 5 11 7-11 7Z', pause: 'M8 5v14M16 5v14', previous: 'M5 5v14m13-14-10 7 10 7Z', next: 'M19 5v14M6 5l10 7-10 7Z',
  loop: 'm17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3', layers: 'm12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  film: 'M3 4h18v16H3ZM7 4v16M17 4v16M3 8h4m-4 8h4M17 8h4m-4 8h4', diamond: 'm12 3 9 9-9 9-9-9Z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  lock: 'M6 10h12v11H6ZM8 10V6a4 4 0 0 1 8 0v4', copy: 'M8 8h13v13H8ZM16 8V3H3v13h5', trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  edit: 'm4 16-1 5 5-1L21 7l-4-4ZM14 6l4 4', close: 'm6 6 12 12M6 18 18 6', help: 'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  check: 'm5 12 4 4L19 6', camera: 'M3 7h4l2-3h6l2 3h4v12H3ZM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8', cube: 'm12 2 9 5v10l-9 5-9-5V7Zm0 10 9-5M12 12 3 7m9 5v10',
  sparkle: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6',
  // novos
  capture: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  more: 'M6 12h.01M12 12h.01M18 12h.01', search: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14ZM20 20l-4-4',
  alert: 'M12 9v4M12 17h.01M10.3 4 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0Z', info: 'M12 16v-5M12 8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0', phone: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM11 18h2',
  vector: 'M5 19c2-8 12-6 14-14M3 19h4M17 5h4', component: 'M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM16.5 13v7M13 16.5h7', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  null: 'M12 4v16M4 12h16M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', light: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3Z',
  wand: 'm15 4 1-2 1 2 2 1-2 1-1 2-1-2-2-1ZM3 21 14 10M12 8l4 4',
};
// a marca: M com o vale virando um keyframe; versões grande (≥ 24 px) e pequena (favicon 16 px, traço mais grosso, sem losango)
const MARK = '<rect width="32" height="32" rx="9" fill="var(--brand-violet)"/><path d="M8.6 22.4V10.2l7.4 7.4 7.4-7.4v12.2" fill="none" stroke="var(--brand-ink)" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/><path d="m16 18.9 2.5 2.5-2.5 2.5-2.5-2.5Z" fill="var(--brand-ink)"/>';
const MARK_SM = '<rect width="32" height="32" rx="8" fill="var(--brand-violet)"/><path d="M8 23V10l8 8 8-8v13" fill="none" stroke="var(--brand-ink)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';

(function sprite() {
  const syms = Object.entries(ICONS).map(([k, d]) => `<symbol id="i-${k}" viewBox="0 0 24 24"><path d="${d}"/></symbol>`).join('')
    + `<symbol id="mark" viewBox="0 0 32 32">${MARK}</symbol><symbol id="mark-sm" viewBox="0 0 32 32">${MARK_SM}</symbol>`;
  document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${syms}</svg>`);
  // <i data-i="nome" data-s="sm|lg"> → svg
  for (const el of document.querySelectorAll('i[data-i]')) {
    el.outerHTML = `<svg class="i ${el.dataset.s ?? ''}" aria-hidden="true"><use href="#i-${el.dataset.i}"/></svg>`;
  }
})();

// ---------- tema: ?tema=escuro|claro, lembrado; troca com um círculo que se abre a partir do botão ----------
const THEME_KEY = 'ml-mock-theme';
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  for (const b of document.querySelectorAll('[data-action="theme"]')) {
    b.querySelector('use')?.setAttribute('href', t === 'dark' ? '#i-sun' : '#i-moon');
    b.setAttribute('aria-label', t === 'dark' ? 'Tema claro' : 'Tema escuro');
    b.dataset.tip = (t === 'dark' ? 'Tema claro' : 'Tema escuro');
  }
}
(function initTheme() {
  const q = new URLSearchParams(location.search).get('tema');
  let t = q === 'escuro' ? 'dark' : q === 'claro' ? 'light' : null;
  try { t ??= localStorage.getItem(THEME_KEY); } catch { /* sem storage */ }
  setTheme(t === 'dark' || t === 'light' ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
})();
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action="theme"]');
  if (!b) return;
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch { /* sem storage */ }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce) return setTheme(next);
  const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(() => setTheme(next)).ready.then(() => {
    document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
      { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' });
  });
});

// ---------- seções recolhíveis (lembradas por chave; Alt+clique abre/fecha todas) ----------
const SEC_KEY = 'ml-mock-sections';
const secState = (() => { try { return JSON.parse(localStorage.getItem(SEC_KEY) ?? '{}'); } catch { return {}; } })();
for (const s of document.querySelectorAll('.sec[data-key]')) if (s.dataset.key in secState) s.dataset.open = String(secState[s.dataset.key]);
document.addEventListener('click', (e) => {
  const h = e.target.closest('.sec-t');
  if (!h) return;
  const sec = h.closest('.sec');
  const open = sec.dataset.open === 'false';
  const all = e.altKey ? [...sec.parentElement.querySelectorAll(':scope > .sec')] : [sec];
  for (const s of all) { s.dataset.open = String(open); s.querySelector('.sec-t').setAttribute('aria-expanded', String(open)); if (s.dataset.key) secState[s.dataset.key] = open; }
  try { localStorage.setItem(SEC_KEY, JSON.stringify(secState)); } catch { /* sem storage */ }
});

// ---------- abas, switches, segmentados ----------
document.addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (tab) for (const t of tab.parentElement.querySelectorAll('.tab')) t.setAttribute('aria-selected', String(t === tab));
  const sw = e.target.closest('.switch');
  if (sw) sw.setAttribute('aria-checked', String(sw.getAttribute('aria-checked') !== 'true'));
  const seg = e.target.closest('.seg button');
  if (seg) for (const b of seg.parentElement.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === seg));
});

// ---------- menus: abre sob o gatilho; setas, Home/End, Esc; clique fora fecha ----------
let openMenu = null;
function closeMenu() { if (!openMenu) return; openMenu.menu.hidden = true; openMenu.trigger.setAttribute('aria-expanded', 'false'); openMenu = null; }
document.addEventListener('click', (e) => {
  const trig = e.target.closest('[data-menu]');
  if (trig) {
    const menu = document.getElementById(trig.dataset.menu);
    const was = openMenu?.menu === menu;
    closeMenu();
    if (was) return;
    const r = trig.getBoundingClientRect();
    menu.hidden = false;
    const left = Math.min(r.left, innerWidth - menu.offsetWidth - 8);
    menu.style.left = `${Math.max(8, trig.dataset.align === 'end' ? r.right - menu.offsetWidth : left) + scrollX}px`;
    menu.style.top = `${r.bottom + 6 + scrollY}px`;
    trig.setAttribute('aria-expanded', 'true');
    openMenu = { menu, trigger: trig };
    menu.querySelector('.mi')?.focus();
    return;
  }
  if (openMenu && !e.target.closest('.menu, .popover')) closeMenu();
  if (e.target.closest('.menu .mi')) closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeMenu(); closeDialog(); return; }
  if (!openMenu) return;
  const items = [...openMenu.menu.querySelectorAll('.mi')];
  const i = items.indexOf(document.activeElement);
  const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
  if (go !== undefined) { e.preventDefault(); items[(go + items.length) % items.length].focus(); }
});

// ---------- diálogo (substitui confirm/prompt/alert): foco preso, Esc cancela, Enter confirma ----------
let lastFocus = null;
function closeDialog() { for (const d of document.querySelectorAll('.scrim:not([hidden])')) d.hidden = true; lastFocus?.focus(); }
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-dialog]');
  if (o) { lastFocus = o; const d = document.getElementById(o.dataset.dialog); d.hidden = false; (d.querySelector('input') ?? d.querySelector('.btn.primary, .btn.danger'))?.focus(); return; }
  if (e.target.closest('[data-close]') || e.target.classList.contains('scrim')) {
    const t = e.target.closest('[data-close]')?.dataset.close;
    closeDialog();
    if (t) toast(t, 'ok');
  }
});
document.addEventListener('keydown', (e) => {
  const d = document.querySelector('.scrim:not([hidden])');
  if (!d || e.key !== 'Tab') return;
  const f = [...d.querySelectorAll('button, input')];
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
});

// ---------- toasts: some sozinho em 5 s (erro fica até fechar); ação opcional ----------
function toast(msg, kind = 'info', action) {
  let box = document.querySelector('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const icon = { ok: 'check', err: 'alert', info: 'info' }[kind];
  const [title, sub] = msg.split('|');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<span class="ti"><svg class="i"><use href="#i-${icon}"/></svg></span><span class="tx"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</span>${action ? `<button class="btn sm">${action}</button>` : ''}<button class="ibtn sm" aria-label="Fechar"><svg class="i sm"><use href="#i-close"/></svg></button>`;
  el.addEventListener('click', (ev) => { if (ev.target.closest('button')) el.remove(); });
  box.append(el);
  if (kind !== 'err') setTimeout(() => el.remove(), 5000);
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-toast]');
  if (t) toast(t.dataset.toast, t.dataset.kind ?? 'info', t.dataset.action);
});

// ---------- campo numérico: arraste o rótulo (Shift ×10, Alt ×0,1); ↑/↓ no campo; Enter/blur confirma ----------
for (const nf of document.querySelectorAll('.nf')) {
  const input = nf.querySelector('input'), lbl = nf.querySelector('.lbl');
  const step = Number(nf.dataset.step ?? 1);
  const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  const val = () => Number(input.value.replace(',', '.')) || 0;
  lbl?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    lbl.setPointerCapture(e.pointerId);
    const x0 = e.clientX, v0 = val();
    nf.classList.add('is-scrub');
    const move = (m) => { const k = m.shiftKey ? 10 : m.altKey ? 0.1 : 1; input.value = fmt(v0 + Math.round((m.clientX - x0) / 2) * step * k); };
    const up = () => { nf.classList.remove('is-scrub'); lbl.removeEventListener('pointermove', move); lbl.removeEventListener('pointerup', up); };
    lbl.addEventListener('pointermove', move);
    lbl.addEventListener('pointerup', up);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    input.value = fmt(val() + (e.key === 'ArrowUp' ? 1 : -1) * step * k);
  });
}
