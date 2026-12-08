/* Mon Bureau — listes de suggestions maison.
   Les champs <input list="…"> (choix d'un frère, d'une assemblée…) ne passent plus par la liste
   du navigateur : Safari et Chrome y mêlent les noms déjà tapés et les contacts de l'appareil.
   Ici, seules les options du <datalist> de l'application sont proposées, filtrées pendant la frappe. */
'use strict';
(() => {
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const css = document.createElement('style');
  css.textContent = `.mb-combo{position:fixed;z-index:2147483000;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;background:var(--card,#fff);border:1px solid var(--line,#d8d8d8);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.16);max-height:280px;overflow:auto;padding:4px 0;font-size:.92rem}
.mb-combo div{padding:6px 10px;cursor:pointer;line-height:1.25}.mb-combo div small{display:block;color:var(--muted,#777);font-size:.78rem}
.mb-combo div.on,.mb-combo div:hover{background:var(--accent-soft,#e8f0fb)}`;
  document.head.appendChild(css);

  // un champ avec liste : on retire la liste du navigateur et l'autoremplissage
  function prepare(i) {
    if (!i.getAttribute('list')) return;
    i.dataset.combo = i.getAttribute('list'); i.removeAttribute('list');
    i.setAttribute('autocomplete', 'off'); i.setAttribute('autocorrect', 'off'); i.setAttribute('autocapitalize', 'off'); i.setAttribute('spellcheck', 'false');
    i.setAttribute('data-1p-ignore', ''); i.setAttribute('data-lpignore', 'true'); i.setAttribute('data-form-type', 'other');
    if (!i.name) i.name = 'search-' + Math.random().toString(36).slice(2, 8);   // Safari ne propose pas ses contacts dans un champ « search »
  }
  const scan = root => { if (root.matches?.('input[list]')) prepare(root); root.querySelectorAll?.('input[list]').forEach(prepare); };
  new MutationObserver(ms => { if (cur && !cur.isConnected) close();   // champ disparu (autre page, autre skill) : la liste part avec lui
    for (const m of ms) { if (m.type === 'attributes') prepare(m.target); else m.addedNodes.forEach(n => n.nodeType === 1 && scan(n)); } })
    .observe(document.documentElement, {childList: true, subtree: true, attributes: true, attributeFilter: ['list']});
  document.addEventListener('DOMContentLoaded', () => scan(document));

  let pop = null, cur = null, items = [], sel = -1;
  const close = () => { pop?.remove(); pop = null; cur = null; items = []; sel = -1; };
  function options(i) {
    const dl = document.getElementById(i.dataset.combo); if (!dl) return [];
    return [...dl.querySelectorAll('option')].map(o => ({value: o.value || o.textContent.trim(), label: o.value ? o.textContent.trim() : ''})).filter(o => o.value);
  }
  function open(i, tout) {
    const q = norm(i.value).split(/\s+/).filter(Boolean), all = options(i);
    items = (tout ? all : all.filter(o => { const t = norm(o.value + ' ' + o.label); return q.every(w => t.includes(w)); })).slice(0, 60);
    if (!items.length || (items.length === 1 && items[0].value === i.value)) { close(); return; }
    if (!pop || cur !== i) { pop?.remove(); pop = document.createElement('div'); pop.className = 'mb-combo'; (i.closest('dialog') || document.body).appendChild(pop); cur = i; }
    sel = -1;
    pop.innerHTML = items.map((o, k) => `<div data-k="${k}">${esc(o.value)}${o.label && o.label !== o.value ? `<small>${esc(o.label)}</small>` : ''}</div>`).join('');
    place();
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  function place() {
    if (!pop || !cur) return; if (!cur.isConnected) { close(); return; } const r = cur.getBoundingClientRect(), bas = window.innerHeight - r.bottom;
    pop.style.left = r.left + 'px'; pop.style.minWidth = Math.max(r.width, 220) + 'px';
    if (bas < 200 && r.top > bas) { pop.style.top = ''; pop.style.bottom = (window.innerHeight - r.top + 2) + 'px'; } else { pop.style.bottom = ''; pop.style.top = (r.bottom + 2) + 'px'; }
  }
  function choose(k) {
    const i = cur, o = items[k]; if (!i || !o) return; close();
    i.value = o.value;
    i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true}));
    i._mbChoisi = o.value;
  }
  document.addEventListener('input', e => { const i = e.target; if (i.dataset?.combo && e.isTrusted) open(i); }, true);
  document.addEventListener('focusin', e => { const i = e.target; if (i.dataset?.combo) { i._mbChoisi = null; if (!i.value) open(i, true); } });
  document.addEventListener('click', e => { const i = e.target; if (i.dataset?.combo && !pop) open(i, !i.value); });
  // écran tactile : faire défiler la liste ne choisit rien ; seul un appui bref sur un nom le choisit
  let touche = null, toucheLe = 0;
  document.addEventListener('touchstart', e => {
    if (pop && pop.contains(e.target)) { const t = e.touches[0]; touche = {x: t.clientX, y: t.clientY, bouge: false}; toucheLe = Date.now(); }
    else if (pop && e.target !== cur) close();   // appui ailleurs : on ferme la liste
  }, {capture: true, passive: true});
  document.addEventListener('touchmove', e => { if (touche) { const t = e.touches[0]; if (Math.abs(t.clientY - touche.y) > 8 || Math.abs(t.clientX - touche.x) > 8) touche.bouge = true; toucheLe = Date.now(); } }, {capture: true, passive: true});
  document.addEventListener('focusout', e => { if (e.target === cur) setTimeout(() => { if (document.activeElement !== cur && Date.now() - toucheLe > 700) close(); }, 150); });
  // la valeur choisie a déjà déclenché « change » : pas de second « change » à la sortie du champ
  document.addEventListener('change', e => { const i = e.target; if (i.dataset?.combo && e.isTrusted && i._mbChoisi === i.value) e.stopImmediatePropagation(); }, true);
  document.addEventListener('mousedown', e => { if (pop && pop.contains(e.target)) { e.preventDefault(); const d = e.target.closest('[data-k]'); if (d) choose(+d.dataset.k); } }, true);
  document.addEventListener('touchend', e => {
    if (!pop || !pop.contains(e.target)) { touche = null; return; }
    const tap = touche && !touche.bouge; touche = null; toucheLe = Date.now();
    e.preventDefault();   // pas de clic simulé derrière
    if (tap) { const d = e.target.closest('[data-k]'); if (d) choose(+d.dataset.k); }
  }, {capture: true, passive: false});
  document.addEventListener('keydown', e => {
    if (!pop || e.target !== cur) return;
    const n = items.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; pop.querySelectorAll('[data-k]').forEach((d, k) => d.classList.toggle('on', k === sel)); pop.children[sel]?.scrollIntoView({block: 'nearest'}); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); e.stopPropagation(); choose(sel); }
    else if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }, true);
  window.addEventListener('scroll', e => { if (pop && !pop.contains(e.target)) place(); }, true);
  window.addEventListener('resize', place);
  window.addEventListener('hashchange', () => close());   // changement de page ou de skill
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });
})();
