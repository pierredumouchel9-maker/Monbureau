'use strict';
/* Champs de fusion « Semaine spéciale » (S-302, lettre au CCA) : fournis par l'itinéraire. */
App.fields.register('visite', 'Semaine spéciale', [
  {key: 'v_assemblee', label: 'Assemblée visitée'}, {key: 'v_coordinateur', label: 'Coordinateur (CCA)'},
  {key: 'v_semaine', label: 'Dates de la semaine spéciale'}, {key: 'v_debut', label: 'Début (mardi)'}, {key: 'v_fin', label: 'Fin (dimanche)'}, {key: 'v_epouse', label: 'Prénom de mon épouse'}
], ({visite: v}) => v ? {v_assemblee: v.assemblee, v_coordinateur: v.coordinateur, v_semaine: v.semaine, v_debut: v.debut, v_fin: v.fin, v_epouse: App.api.data?.settings?.profil?.epouse || ''} : {});
/* Itinéraire : planning des semaines de l'année de service (visites, vacances, assemblées, semaines PP, formations…),
   avec suivi des formulaires (S-302, jw.org, courrier) et des tâches. Les dates se calculent semaine par semaine
   à partir du premier mardi : déplacer une ligne déplace la visite, les dates suivent. */
/* Rappels d'envoi : le S-302 au plus tard 4 mois avant la semaine de la visite, la lettre aux anciens (« Cour. »)
   au plus tard 6 semaines avant. Le rappel apparaît 8 jours avant la date limite et reste tant que ce n'est pas envoyé. */
App.itineraire = {
  DELAIS: {s302: {mois: 4, lib: 'S-302'}, cour: {jours: 42, lib: 'lettre aux anciens'}},
  AVANCE: 8,
  limite(s, k) { const d = new Date(s); const D = this.DELAIS[k]; if (D.mois) d.setMonth(d.getMonth() - D.mois); else d.setDate(d.getDate() - D.jours); return d; },
  alerts() {
    const api = App.api, L = api.moduleData('itineraire', {annees: []}).annees, out = [];
    const t = new Date(); t.setHours(0, 0, 0, 0);
    for (const A of L) A.semaines.forEach((r, i) => {
      if (!(r.type === 'visite' || r.type === 'src') || !(r.libelle || r.asm)) return;
      const s = new Date(A.debut + 'T00:00'); s.setDate(s.getDate() + 7 * i); const e = new Date(s); e.setDate(e.getDate() + 5);
      if (e < t) return;
      const items = [];
      for (const k of ['s302', 'cour']) { if (r[k]) continue; const lim = this.limite(s, k), av = new Date(lim); av.setDate(av.getDate() - this.AVANCE);
        if (t < av) continue;
        const j = Math.round((lim - t) / 864e5); items.push({k, lib: this.DELAIS[k].lib, lim, jours: j, retard: j < 0}); }
      if (items.length) out.push({A, i, r, s, items, manque: items.map(x => x.lib), jours: Math.round((s - t) / 864e5), retard: items.some(x => x.retard)});
    });
    return out.sort((a, b) => Math.min(...a.items.map(x => x.lim)) - Math.min(...b.items.map(x => x.lim)));
  },
  // « S-302 : à envoyer avant le 3 mars 2026 (dans 9 jours) » ou « en retard de 12 jours (limite : 3 mars 2026) »
  echeance(x) { const d = x.lim.toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});
    return x.retard ? `${x.lib} : en retard de ${-x.jours} jour${-x.jours > 1 ? 's' : ''} (limite : ${d})` : x.jours === 0 ? `${x.lib} : à envoyer aujourd’hui (date limite)` : `${x.lib} : à envoyer avant le ${d} (dans ${x.jours} jour${x.jours > 1 ? 's' : ''})`; }
};

App.registerSkill({
  id: 'itineraire', name: 'Itinéraire', icon: '🗓️', group: 'metier', order: 12, version: '1.0',
  description: 'Itinéraire de l’année de service, cycle après cycle : visites, vacances, assemblées, formulaires.',
  mount(el, api) {
    const store = () => api.moduleData('itineraire', {annees: []});
    const circ = () => api.moduleData('circonscription', {cycles: [], assemblees: [], fiches: {}});
    const ckey = s => api.norm(s).replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/[^a-z0-9]/g, '');
    // une seule écriture par assemblée : celle de la liste de la circonscription (« ST LO », « Saint-Lô » et « SAINT LO » = la même) ;
    // les assemblées de l'annuaire ne servent que si la circonscription n'a pas encore de liste
    const canon = a => { if (!a) return a; const k = ckey(a), L = (circ().assemblees || []).filter(x => !/^groupe\b/i.test(x));
      return L.find(x => ckey(x) === k) || L.find(x => { const k2 = ckey(x); return Math.min(k.length, k2.length) >= 5 && (k2.startsWith(k) || k.startsWith(k2)); }) || a; };
    const asmNames = () => { const L = (circ().assemblees || []).filter(x => !/^groupe\b/i.test(x)), m = new Map();
      for (const a of L.length ? L : api.data.persons.map(p => p.assemblee).filter(Boolean)) if (!/^groupe\b/i.test(a) && !m.has(ckey(a))) m.set(ckey(a), a);
      return [...m.values()].sort((a, b) => a.localeCompare(b, 'fr')); };
    const TYPES = {
      visite: {l: 'Visite', bg: '#ffffff'}, src: {l: 'Visite SRC', bg: '#d9d9d9'}, vacances: {l: 'Vacances', bg: '#c8f7c5'}, repos: {l: 'Repos', bg: '#c8f7c5'},
      ac: {l: 'Assemblée de circ.', bg: '#fff3a3'}, ar: {l: 'Assemblée régionale', bg: '#fff3a3'}, memorial: {l: 'Mémorial', bg: '#fff3a3'},
      pp: {l: 'Semaine PP', bg: '#dbeafe'}, reunpp: {l: 'Réunion PP/PS', bg: '#dbeafe'}, formation: {l: 'Formation / école', bg: '#dbeafe'}, autre: {l: 'Autre', bg: '#f1f2f4'}};
    const SPECIALS = ['VACANCES', 'SEMAINE DE REPOS', 'AC-RF', 'AC-RC', 'MÉMORIAL', 'Semaine PP', 'Réunion annuelle avec les PP/PS', 'ASSEMBLÉE RÉGIONALE', 'EMR Anciens', 'EMR Assistants', 'SEMAINE PRÉPARATION ESP', 'ESP'];
    // Assemblée reconnue dans un libellé (« COUTANCES * (Pas de repas vendredi midi) 31 min. » → COUTANCES)
    function asmOf(label) {
      const head = String(label || '').split(/\s[*(]|\s-\s|\s\d+\s*min|\s\?\?/)[0].trim(), k = ckey(head); if (!k) return '';
      const names = asmNames();
      const exact = names.find(a => ckey(a) === k); if (exact) return exact;
      const near = names.filter(a => { const b = ckey(a); return Math.min(b.length, k.length) >= 4 && (b.startsWith(k) || k.startsWith(b)); });   // « VILLEDIEU » = « VILLEDIEU LES POÊLES », « COUTANCE » = « COUTANCES »
      return near.length === 1 ? near[0] : '';
    }
    function typeOf(label) {
      const t = api.norm(label);
      if (/vacances/.test(t)) return 'vacances';
      if (/repos/.test(t)) return 'repos';
      if (/^ac\b|^ac-|assemblee de circonscription/.test(t)) return 'ac';
      if (/assemblee regionale|^ar\b/.test(t)) return 'ar';
      if (/memorial/.test(t)) return 'memorial';
      if (/reunion.*(\bpp\b|\bps\b|pionnier)/.test(t)) return 'reunpp';
      if (/semaine pp|\bpp\b/.test(t)) return 'pp';
      if (/\bemr\b|\besp\b|\btps\b|formation|preparation|ecole/.test(t)) return 'formation';
      if (asmOf(label)) return /\bsrc\b|suppl[ée]ant/.test(t) ? 'src' : 'visite';
      return t ? 'autre' : 'autre';
    }
    const isV = t => t === 'visite' || t === 'src';
    // Texte de la colonne « Itinéraire » : assemblées et Mémorial en rouge gras, formations en bleu foncé gras
    const TXT = {reunpp: '#1f3f66', ac: '#c00000', ar: '#c00000', memorial: '#c00000', formation: '#1f3f66'};   // visite assurée par moi ou par le suppléant (SRC)
    // Dates
    const D = iso => new Date(iso + 'T00:00');
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const add = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
    const isoWeek = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 86400000 + 1) / 7); };
    const firstTuesday = y => { const d = new Date(y, 8, 1); while (d.getDay() !== 2) d.setDate(d.getDate() + 1); return d; };
    const dd = d => d.toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit'});
    /* Vacances scolaires officielles : API ouverte du ministère de l'Éducation nationale (data.education.gouv.fr, jeu « fr-en-calendrier-scolaire »).
       Une semaine est marquée si au moins un jour du mardi au vendredi tombe pendant les vacances d'une zone. */
    const API_VAC = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records';
    const localDay = s => { const d = new Date(s); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    async function fetchVacances(y) {   // année de service sept. y → août y+1
      const years = [`${y - 1}-${y}`, `${y}-${y + 1}`], out = [];
      for (const an of years) {
        let offset = 0;
        for (;;) {
          const q = new URLSearchParams({where: `annee_scolaire="${an}" and (zones="Zone A" or zones="Zone B" or zones="Zone C")`, limit: '100', offset: String(offset), select: 'description,start_date,end_date,zones,population'});
          const r = await fetch(`${API_VAC}?${q}`); if (!r.ok) throw new Error('site de l’Éducation nationale : ' + r.status);
          const j = await r.json(); for (const x of j.results || []) if (!/enseignant/i.test(x.population || '') && x.start_date && x.end_date) out.push(x);
          offset += 100; if (offset >= (j.total_count || 0)) break;
        }
      }
      // une période par zone et par vacances (les académies d'une même zone ont les mêmes dates)
      const per = {};
      for (const x of out) { const k = x.zones + '|' + x.description + '|' + x.start_date.slice(0, 7);
        let s0 = localDay(x.start_date); if (s0.getDay() === 5) s0 = add(s0, 1);   // départ « après la classe » du vendredi
        const e0 = localDay(x.end_date); const p = per[k] ??= {zone: x.zones.replace('Zone ', ''), nom: x.description, s: s0, e: e0};
        if (s0 < p.s) p.s = s0; if (e0 > p.e) p.e = e0; }
      const res = Object.values(per);
      // gardées pour le calendrier PDF (utilisable hors connexion ensuite)
      const C = store().vacCache ??= {}; for (const p of res) { const k = `${p.zone}|${p.nom}|${iso(p.s)}`; C[k] = {zone: p.zone, nom: p.nom, s: iso(p.s), e: iso(p.e)}; } api.save();
      return res;
    }
    const zonesLabel = z => { z = [...new Set(z)].sort(); return !z.length ? '' : z.length === 1 ? `Zone ${z[0]}` : z.length === 3 ? 'Zone A, B et C' : `Zones ${z[0]} et ${z[1]}`; };
    function applyVacances(A, per) {
      let n = 0;
      A.semaines.forEach((r, i) => { const w = weekOf(A, i), days = [0, 1, 2, 3].map(k => add(w.s, k));   // mardi → vendredi
        const hit = per.filter(p => days.some(d => d >= p.s && d < p.e));
        r.zone = zonesLabel(hit.map(p => p.zone)); r.vacNom = [...new Set(hit.map(p => p.nom))].join(', '); if (r.zone) n++; });
      return n;
    }
    async function majVacances(A, quiet) {
      try {
        const per = await fetchVacances(D(A.debut).getFullYear());
        if (!per.length) { if (!quiet) api.toast('Le calendrier officiel de cette année n’est pas encore publié.', 'error'); return false; }
        const n = applyVacances(A, per); A.vacMaj = new Date().toISOString(); api.save();
        api.toast(`Vacances scolaires officielles renseignées : ${n} semaine${n > 1 ? 's' : ''} concernée${n > 1 ? 's' : ''}`); return true;
      } catch (e) { api.toast('Vacances non renseignées : impossible de joindre data.education.gouv.fr (hors connexion ?). Réessayez avec le bouton « Vacances scolaires ».', 'error'); return false; }
    }
    const weekOf = (A, i) => { const s = add(D(A.debut), 7 * i); return {s, e: add(s, 5), n: isoWeek(s)}; };
    const halfOf = d => (d.getMonth() >= 8 || d.getMonth() <= 1) ? 'A' : 'B';   // A : septembre → février ; B : mars → août
    const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    let state = {id: null};

    function current() { const L = store().annees; if (!L.length) return null; return L.find(a => a.id === state.id) || L.find(a => { const s = D(a.debut), e = add(s, 7 * a.semaines.length); return today() >= add(s, -1) && today() < e; }) || L.at(-1); }

    function render() {
      document.querySelectorAll('[data-bulle-itin]').forEach(b => b.remove());
      const L = store().annees.sort((a, b) => a.debut.localeCompare(b.debut)), A = current();
      el.innerHTML = `<div class="page-head"><div><h1>🗓️ Itinéraire</h1><p>Planning de l’année de service, semaine par semaine. Déplacez une ligne avec ↑ ↓ : les dates suivent.</p></div>
        <div class="row" style="flex-wrap:wrap"><button class="btn" id="iImp">Importer un fichier Excel</button><button class="btn" id="iLet" title="Reprendre la lettre au CCA de Publipostage.xlsm">Importer ma lettre au CCA</button><button class="btn" id="iS302" title="Formulaire S-302 officiel (PDF à remplir)">${s302Doc() ? 'S-302 officiel ✓' : 'Importer le S-302 officiel'}</button>${A ? '<button class="btn" id="iLot">S-302 en lot</button>' : ''}<button class="btn primary" id="iNew">Nouvelle année de service</button>${A ? '<button class="btn" id="iPdf">PDF</button><button class="btn" id="iCal" title="Calendrier de l’année civile : 12 mois, un jour par ligne, les semaines en blocs de couleur">Calendrier PDF</button>' : ''}</div></div>
        ${L.length ? `<div class="row" style="gap:6px;margin-bottom:12px;flex-wrap:wrap">${L.map(a => `<button class="btn${a === A ? ' primary' : ''}" data-year="${a.id}">${api.esc(a.titre)}</button>`).join('')}</div>` : ''}
        ${A ? yearView(A) : `<div class="card"><p>Aucun itinéraire. Importez votre fichier Excel (une feuille par année, comme « 2027 A et B ») ou créez une nouvelle année de service.</p></div>`}`;
      api.$('#iImp', el).onclick = importXlsx;
      api.$('#iLet', el).onclick = importLettre;
      api.$('#iS302', el).onclick = importS302Form;
      if (api.$('#iLot', el)) api.$('#iLot', el).onclick = () => lotS302(A);
      api.$('#iNew', el).onclick = newYear;
      for (const b of api.$$('[data-year]', el)) b.onclick = () => { state.id = b.dataset.year; render(); };
      if (A) bindYear(A);
    }

    function nowBanner(A) {
      const t = today(); const i = A.semaines.findIndex((_, k) => { const w = weekOf(A, k); return t >= add(w.s, -1) && t <= w.e; });
      if (i < 0) return '';
      const w = weekOf(A, i), r = A.semaines[i], nx = A.semaines[i + 1], wn = weekOf(A, i + 1);
      return `<div class="card" style="margin-bottom:12px;display:flex;gap:24px;flex-wrap:wrap"><div><div class="small muted">Cette semaine (sem. ${w.n}, du ${dd(w.s)} au ${dd(w.e)})</div><strong style="font-size:1.1rem">${api.esc(r.libelle || '—')}</strong></div>
        ${nx ? `<div><div class="small muted">Semaine prochaine (sem. ${wn.n}, du ${dd(wn.s)} au ${dd(wn.e)})</div><strong style="font-size:1.1rem">${api.esc(nx.libelle || '—')}</strong>${nx.asm && !(nx.s302 && nx.jw && nx.cour) ? ' <span class="pill warn">formulaires à faire</span>' : ''}</div>` : ''}</div>`;
    }

    function retards(A) {
      const L = App.itineraire.alerts().filter(x => x.A === A); if (!L.length) return '';
      return `<div class="notice ${L.some(x => x.retard) ? 'danger' : 'warn'}" style="margin-bottom:12px"><strong>⚠ Courriers à envoyer</strong> <span class="small">— S-302 au moins 4 mois avant la visite, lettre aux anciens au moins 6 semaines avant</span>
        <ul style="margin:6px 0 0 18px;padding:0">${L.map(x => { const w = weekOf(A, x.i);
          return `<li style="margin-bottom:4px"><strong>${api.esc(x.r.asm || x.r.libelle)}</strong> — visite sem. ${w.n}, du ${dd(w.s)} au ${dd(w.e)}
            ${x.items.map(it => `<div style="color:${it.retard ? 'var(--danger,#c00)' : '#9a5b00'}">${it.retard ? '⛔' : it.jours <= 7 ? '⏰' : '🕒'} ${api.esc(App.itineraire.echeance(it))} <button class="btn" data-goto="${x.i}" data-k="${it.k}" style="padding:1px 8px">${it.k === 's302' ? 'S-302' : 'Lettre'}</button></div>`).join('')}</li>`; }).join('')}</ul></div>`;
    }
    function controle(A) {
      const names = asmNames(), vis = {};
      A.semaines.forEach((r, i) => { if (isV(r.type) && r.asm) (vis[canon(r.asm)] ??= []).push({i, w: weekOf(A, i)}); });
      const rows = names.map(a => { const v = vis[a] || [], va = v.filter(x => halfOf(x.w.s) === 'A'), vb = v.filter(x => halfOf(x.w.s) === 'B');
        const gap = v.length >= 2 ? Math.round((v[1].w.s - v[0].w.s) / 604800000) : null;
        const ok = va.length === 1 && vb.length === 1;
        const cell = l => l.length ? l.map(x => `sem. ${x.w.n} (${dd(x.w.s)})`).join(', ') : '<span style="color:var(--danger,#c00)">aucune</span>';
        return {a, ok, html: `<tr${ok ? '' : ' style="background:#fff4f4"'}><td><strong>${api.esc(a)}</strong></td><td>${cell(va)}</td><td>${cell(vb)}</td><td style="text-align:right">${gap !== null ? gap + ' sem.' : ''}</td></tr>`}; });
      const bad = rows.filter(r => !r.ok).length, other = Object.keys(vis).filter(a => !names.includes(a));
      return `<details class="card" style="margin-bottom:12px" ${bad ? 'open' : ''}><summary style="cursor:pointer"><strong>Contrôle des visites</strong> — ${bad ? `<span style="color:var(--danger,#c00)">${bad} assemblée${bad > 1 ? 's' : ''} sans exactement une visite en A et une en B</span>` : '<span style="color:#1d5a35">✓ chaque assemblée a une visite en A (sept.–févr.) et une en B (mars–août)</span>'}</summary>
        <div class="table-wrap" style="margin-top:8px"><table class="list"><thead><tr><th>Assemblée</th><th>Visite A</th><th>Visite B</th><th style="text-align:right">Écart</th></tr></thead><tbody>${rows.map(r => r.html).join('')}</tbody></table></div>
        ${other.length ? `<p class="small muted">Libellés non rattachés à une assemblée de la liste : ${other.map(api.esc).join(', ')}</p>` : ''}</details>`;
    }

    function yearView(A) {
      const names = asmNames(), t = today();
      return `${nowBanner(A)}${retards(A)}${controle(A)}
        <div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>${api.esc(A.titre)}</strong>
          <div class="row small" style="gap:8px;flex-wrap:wrap"><label>Premier mardi : <input type="date" id="iDeb" value="${A.debut}"></label>${['A', 'B'].map(h => `<button class="btn" data-cyc="${h}" title="Lettre au CCA utilisée pour toutes les assemblées du cycle">✉︎ Lettre du cycle ${api.esc(cycleName(A, h))}${A.lettres?.[h] ? ' ✓' : ''}</button>`).join('')}<button class="btn" id="iVac" title="Dates officielles de l’Éducation nationale">Vacances scolaires${A.vacMaj ? ' ✓' : ''}</button><button class="btn" id="iAddEnd">+ Semaine à la fin</button><button class="btn" id="iDelY">Supprimer l’année</button></div></div>
          <datalist id="iAsmL">${names.map(n => `<option value="${api.esc(n)}">`).join('')}</datalist>
          <datalist id="iList">${[...names, ...SPECIALS].map(n => `<option value="${api.esc(n)}">`).join('')}</datalist>
          <div class="table-wrap sticky" style="max-height:70vh;margin-top:8px"><table class="list" style="font-size:.9rem"><thead><tr><th>Sem.</th><th>Du – au</th><th style="min-width:260px">Itinéraire</th><th>Type</th><th style="min-width:180px">Remarques</th><th>Vacances</th><th title="S-302">S-302</th><th title="jw.org">jw.org</th><th title="Courrier">Cour.</th><th style="min-width:200px">Tâche</th><th></th></tr></thead><tbody>
          ${A.semaines.map((r, i) => { const w = weekOf(A, i), now = t >= add(w.s, -1) && t <= w.e, bg = TYPES[r.type]?.bg || '#fff';
            const h = halfOf(w.s), sep = i === 0 || halfOf(weekOf(A, i - 1).s) !== h;   // séparation entre les deux cycles
            const late = isV(r.type) && w.e >= t && ((!r.s302 && t > App.itineraire.limite(w.s, 's302')) || (!r.cour && t > App.itineraire.limite(w.s, 'cour')));   // date limite dépassée
            return `${sep ? `<tr class="cyc-sep"><td colspan="11" style="background:#1f3f66;color:#fff;font-weight:600;padding:6px 10px;${i ? 'border-top:4px solid #fff' : ''}">Cycle ${api.esc(cycleName(A, h))} — ${h === 'A' ? 'septembre à février' : 'mars à août'}</td></tr>` : ''}<tr data-i="${i}" style="background:${bg};${now ? 'outline:2px solid var(--accent,#2f6fd6);' : ''}${late ? 'box-shadow:inset 5px 0 0 #d43131;' : ''}"${late ? ` title="À envoyer : ${[!r.s302 && 'S-302', !r.cour && 'lettre aux anciens'].filter(Boolean).join(', ')}"` : ''}>
              <td><strong>${w.n}</strong></td><td class="small" style="white-space:nowrap">${dd(w.s)} – ${dd(w.e)}</td>
              <td><input list="iList" data-f="libelle" value="${api.esc(r.libelle)}" style="width:100%;font-weight:${TXT[r.type] ? 700 : isV(r.type) ? 600 : 400};${TXT[r.type] ? `color:${TXT[r.type]}` : ''}">${isV(r.type) && !r.asm ? '<div class="small" style="color:var(--danger,#c00)">assemblée non reconnue</div>' : ''}</td>
              <td><select data-f="type" style="min-width:140px">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${r.type === k ? ' selected' : ''}>${v.l}</option>`).join('')}</select>${precis(r) ? `<div class="row small" style="gap:4px;margin-top:3px;flex-wrap:nowrap" title="${precis(r)}"><span class="muted">${r.type === 'ar' ? '1er jour' : isEMR(r) ? 'Du' : r.type === 'reunpp' ? 'Date' : 'Jour'}</span><input type="date" data-f="jour" value="${r.jour || (r.type === 'reunpp' ? reunPPDe(w) : '')}" min="${iso(add(w.s, -1))}" max="${iso(w.e)}" style="padding:2px 4px;width:auto">${isEMR(r) ? `<span class="muted">au</span><input type="date" data-f="jourFin" value="${r.jourFin || ''}" min="${iso(add(w.s, -1))}" max="${iso(w.e)}" style="padding:2px 4px;width:auto" title="Dernier jour de l’école (vide = un seul jour)">` : ''}</div>${isEMR(r) ? `<div class="small muted">${emrLib(r)}</div>` : ''}${r.type === 'reunpp' ? `<div class="row small" style="gap:4px;margin-top:3px;flex-wrap:nowrap"><span class="muted">Accueil</span><input list="iAsmL" data-f="accueil" value="${api.esc(r.accueil || '')}" placeholder="assemblée d’accueil" title="Assemblée qui accueille la réunion" style="padding:2px 4px;width:150px"></div><div class="row small" style="gap:4px;margin-top:3px;flex-wrap:nowrap"><span class="muted">Lieu</span><input data-f="lieu" value="${api.esc(r.lieu ?? reunPP(w)?.lieu ?? '')}" placeholder="salle, ville" title="Lieu de la réunion" style="padding:2px 4px;width:162px"></div>` : ''}` : ''}</td>
              <td><input data-f="note" value="${api.esc(r.note || '')}" style="width:100%"></td>
              <td><input data-f="zone" value="${api.esc(r.zone || '')}" title="${api.esc(r.vacNom || '')}" style="width:110px"></td>
              ${['s302', 'jw', 'cour'].map(k => `<td style="text-align:center;white-space:nowrap"><input type="checkbox" data-c="${k}"${r[k] ? ' checked' : ''}${k !== 'jw' && isV(r.type) ? ` title="À envoyer au plus tard le ${App.itineraire.limite(w.s, k).toLocaleDateString('fr-FR')}"` : ''}>${k !== 'jw' && isV(r.type) ? `<button class="btn" data-doc="${k}" title="${k === 's302' ? 'Préparer le S-302' : 'Préparer la lettre au CCA'}" style="padding:2px 6px;margin-left:3px">📄</button>${k === 'cour' && r.logement === false ? '<div class="small muted">sans logement</div>' : ''}${late && k !== 'jw' && !r[k] ? '<div class="small" style="color:#d43131;font-weight:600">à envoyer</div>' : ''}` : ''}</td>`).join('')}
              <td><div style="display:flex;gap:4px;align-items:center;flex-wrap:nowrap"><input type="checkbox" data-c="fait"${r.fait ? ' checked' : ''} title="Fait"${r.tache ? '' : ' style="visibility:hidden"'}><input data-f="tache" value="${api.esc(r.tache || '')}" style="flex:1;min-width:160px;${r.fait ? 'text-decoration:line-through;opacity:.6' : ''}"></div></td>
              <td style="white-space:nowrap"><button class="btn" data-mv="-1" title="Monter">↑</button><button class="btn" data-mv="1" title="Descendre">↓</button><button class="btn" data-ins title="Insérer une semaine avant">＋</button><button class="btn" data-del title="Supprimer la semaine">✕</button></td></tr>`; }).join('')}
          </tbody></table></div>
          <p class="small muted" style="margin:8px 0 0">Couleurs : <span style="background:#d9d9d9;padding:0 4px">visite SRC</span> <span style="background:#c8f7c5;padding:0 4px">vacances / repos</span> <span style="background:#fff3a3;padding:0 4px">assemblées, Mémorial</span> <span style="background:#dbeafe;padding:0 4px">semaines PP, formations</span>. A = septembre à février, B = mars à août.</p></div>`;
    }

    function bindYear(A) {
      const keep = () => { const w = api.$('.table-wrap[style*="70vh"]', el); return w ? w.scrollTop : 0; };
      const redraw = () => { const s = keep(); api.save(); render(); const w = api.$('.table-wrap[style*="70vh"]', el); if (w) w.scrollTop = s; };
      api.$('#iDeb', el).onchange = e => { if (e.target.value) { A.debut = e.target.value; redraw(); } };
      api.$('#iAddEnd', el).onclick = () => { A.semaines.push(blank()); redraw(); };
      for (const b of api.$$('[data-cyc]', el)) b.onclick = () => editCycleLetter(A, b.dataset.cyc);
      for (const b of api.$$('[data-goto]', el)) b.onclick = () => { const i = +b.dataset.goto; b.dataset.k === 's302' && s302Doc() ? s302Flow(A, i) : docFlow(A, i, b.dataset.k); };
      api.$('#iVac', el).onclick = async () => { if (A.semaines.some(r => r.zone) && !(await api.confirm('Vacances scolaires', 'La colonne « Vacances » sera remplacée par les dates officielles de l’Éducation nationale (data.education.gouv.fr).', 'Mettre à jour'))) return; if (await majVacances(A)) redraw(); };
      api.$('#iDelY', el).onclick = async () => { if (!(await api.confirm('Supprimer l’année', `Supprimer l’itinéraire « ${A.titre} » ?`, 'Supprimer', true))) return; store().annees.splice(store().annees.indexOf(A), 1); state.id = null; api.save(); render(); };
      if (api.$('#iCal', el)) api.$('#iCal', el).onclick = async () => {
        // années civiles couvertes par les itinéraires enregistrés
        const ys = new Set(); for (const a of store().annees) { const s0 = D(a.debut), e0 = add(s0, 7 * a.semaines.length); for (let y = s0.getFullYear(); y <= e0.getFullYear(); y++) ys.add(y); }
        const list = [...ys].sort(), def = list.includes(today().getFullYear()) ? today().getFullYear() : list.at(-1);
        const y = await api.modal({title: 'Calendrier PDF', body: `<label class="field"><span>Année civile</span><select id="cY">${list.map(v => `<option ${v === def ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label class="field"><span>Date du Mémorial</span><input type="date" id="cM" value="${memorialDe(def)}"></label>
          <p class="small muted">Janvier à décembre, à partir des semaines de tous les itinéraires enregistrés. Le Mémorial est marqué en rouge à sa date, même sans ligne « Mémorial » dans l’itinéraire ; les dates annoncées jusqu’en 2029 sont déjà connues, une autre date se corrige ici.</p>`,
          onMount: b => api.$('#cY', b).addEventListener('change', e => { api.$('#cM', b).value = memorialDe(+e.target.value); }),
          actions: [{label: 'Annuler', value: null}, {label: 'Créer le PDF', kind: 'primary', onClick: b => { const yy = +api.$('#cY', b).value, m = api.$('#cM', b).value;
            if (m && m.slice(0, 4) === String(yy) && m !== MEMORIAL[yy]) (store().memorial ??= {})[yy] = m; else if (store().memorial) delete store().memorial[yy]; api.save(); return yy; }}]});
        if (!y) return;
        try { api.download(`Calendrier ${y}.pdf`, await calendrier(y)); } catch (e) { console.error(e); api.toast('PDF impossible : ' + e.message, 'error'); } };
      if (api.$('#iPdf', el)) api.$('#iPdf', el).onclick = async () => { try { api.download(`Itinéraire ${A.titre}.pdf`, await pdf(A)); } catch (e) { api.toast('PDF impossible : ' + e.message, 'error'); } };
      for (const tr of api.$$('tr[data-i]', el)) {
        const r = A.semaines[+tr.dataset.i];
        if (isV(r.type) && r.asm) { tr.addEventListener('mouseenter', () => montrerBulle(tr, r)); tr.addEventListener('mouseleave', fermerBulle); }
        for (const inp of api.$$('[data-f]', tr)) inp.onchange = () => {
          const f = inp.dataset.f; r[f] = inp.value.trim();
          if (f === 'libelle') { r.asm = asmOf(r.libelle); r.type = typeOf(r.libelle); const m = /(\d+)\s*min/.exec(r.libelle); if (m && !r.note) r.note = m[0]; }
          if (f === 'type' && isV(r.type)) r.asm = asmOf(r.libelle);
          redraw();
        };
        for (const c of api.$$('[data-c]', tr)) c.onchange = () => { r[c.dataset.c] = c.checked; redraw(); };
        for (const b of api.$$('[data-mv]', tr)) b.onclick = () => { const i = +tr.dataset.i, j = i + Number(b.dataset.mv); if (j < 0 || j >= A.semaines.length) return; [A.semaines[i], A.semaines[j]] = [A.semaines[j], A.semaines[i]]; redraw(); };
        api.$('[data-ins]', tr).onclick = () => { A.semaines.splice(+tr.dataset.i, 0, blank()); redraw(); };
        for (const b of api.$$('[data-doc]', tr)) b.onclick = () => b.dataset.doc === 's302' && s302Doc() ? s302Flow(A, +tr.dataset.i) : docFlow(A, +tr.dataset.i, b.dataset.doc);
        api.$('[data-del]', tr).onclick = async () => { if (r.libelle && !(await api.confirm('Supprimer la semaine', `Supprimer « ${r.libelle} » ? Les semaines suivantes remontent d’une semaine.`, 'Supprimer', true))) return; A.semaines.splice(+tr.dataset.i, 1); redraw(); };
      }
    }
    const blank = () => ({libelle: '', type: 'autre', asm: '', note: '', zone: '', vacNom: '', s302: false, jw: false, cour: false, tache: '', fait: false});

    // Import du fichier Excel de travail : une feuille par année (A = n° de semaine, E = itinéraire, F = 1re date, H = vacances, I = remarques, B/C/D = formulaires, J/K = tâche)
    async function importXlsx() {
      const file = await api.pickFile('.xlsx,.xls,.xlsm'); if (!file) return;
      let sheets; try { sheets = await App.files.readXlsx(file); } catch (e) { return api.toast('Lecture impossible : ' + e.message, 'error'); }
      const found = [];
      for (const sh of sheets) {
        const rows = sh.rows, h = rows.findIndex(r => /^semaine$/i.test(String(r[0] || '').trim())); if (h < 0) continue;
        const col = re => rows[h].findIndex(v => re.test(String(v || '')));
        const cE = Math.max(0, col(/assembl/i)), cF = col(/date/i), cH = col(/A, B ou C|vacances/i), cI = col(/^RC|Rq|remarq/i);
        const title = (rows.slice(0, h).flat().find(v => /itin/i.test(String(v))) || sh.name).toString().replace(/^itin[ée]raire\s*(nm-\d+)?\s*/i, '').trim() || sh.name;
        const sem = []; let first = null;
        for (let i = h + 1; i < rows.length; i++) {
          const r = rows[i]; if (!/^\d{1,2}$/.test(String(r[0] ?? '').trim())) { if (sem.length) break; continue; }
          if (first === null && typeof r[cF] === 'number') first = r[cF];
          const lib = String(r[cE] || '').replace(/\s+/g, ' ').trim(), on = v => String(v ?? '').trim() !== '';
          const note = [String(r[cI] || '').trim(), (/(\d+)\s*min\.?/.exec(lib) || [])[0], /pas de repas vendredi midi/i.test(lib) ? 'Pas de repas vendredi midi' : ''].filter(Boolean).join(' · ');
          sem.push({libelle: lib, type: typeOf(lib), asm: asmOf(lib), note, zone: cH >= 0 ? String(r[cH] || '').trim() : '', s302: on(r[1]), jw: on(r[2]), cour: on(r[3]), tache: String(r[10] || '').trim(), fait: on(r[9]) && String(r[9]).trim() !== '>'});
          if (String(r[9] || '').trim() === '>') sem.at(-1).note = [sem.at(-1).note, String(r[10] || '').trim()].filter(Boolean).join(' · '), sem.at(-1).tache = '';
        }
        if (!sem.length) continue;
        const d0 = first ? new Date(Math.round((first - 25569) * 86400000)) : null;
        const debut = d0 ? iso(new Date(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate())) : iso(firstTuesday(new Date().getFullYear()));
        found.push({titre: title, debut, semaines: sem});
      }
      if (!found.length) return api.toast('Aucune feuille d’itinéraire reconnue (colonne « Semaine » introuvable).', 'error');
      const L = store().annees, rep = found.filter(f => L.some(a => a.titre === f.titre));
      if (rep.length && !(await api.confirm('Remplacer', `Ces années existent déjà et seront remplacées : ${rep.map(f => f.titre).join(', ')}.`, 'Remplacer'))) return;
      for (const f of found) { const old = L.findIndex(a => a.titre === f.titre); const y = {id: api.uid(), ...f}; if (old >= 0) L.splice(old, 1, y); else L.push(y); state.id = y.id; }
      api.save(); render();
      const unk = found.flatMap(f => f.semaines.filter(s => isV(s.type) && !s.asm)).length;
      api.toast(`${found.length} année${found.length > 1 ? 's' : ''} importée${found.length > 1 ? 's' : ''} (${found.map(f => f.titre + ' : ' + f.semaines.length + ' semaines').join(' ; ')})${unk ? ` · ${unk} libellé(s) à vérifier` : ''}`);
    }

    // Nouvelle année : reprend l'ordre de la dernière année (à ajuster), dates recalculées, cases décochées
    async function newYear() {
      const L = store().annees.sort((a, b) => a.debut.localeCompare(b.debut)), last = L.at(-1);
      const y = last ? D(last.debut).getFullYear() + 1 : (today().getMonth() >= 8 ? today().getFullYear() : today().getFullYear() - 1);
      const debut = firstTuesday(y), nWeeks = Math.round((firstTuesday(y + 1) - debut) / 604800000);
      const titre = `${y + 1} A et B`;
      if (L.some(a => a.titre === titre)) return api.toast(`L’année ${titre} existe déjà.`, 'error');
      const semaines = Array.from({length: nWeeks}, (_, i) => { const s = last?.semaines[i]; return s ? {...blank(), libelle: s.libelle, type: s.type, asm: s.asm, note: s.note, tache: s.tache} : blank(); });
      const A = {id: api.uid(), titre, debut: iso(debut), semaines}; L.push(A); state.id = A.id; api.save(); render();
      api.toast(`${titre} créée${last ? ' à partir de ' + last.titre + ' : ajustez l’ordre et les dates spéciales' : ''}. Recherche des vacances scolaires…`);
      if (await majVacances(A, false)) render();
    }

    /* ---------- S-302 et lettre au CCA (« Cour. ») ---------- */
    const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    const p2 = n => String(n).padStart(2, '0');
    const semaineTexte = (a, b) => a.getFullYear() !== b.getFullYear() ? `${p2(a.getDate())} ${MOIS[a.getMonth()]} ${a.getFullYear()} au ${p2(b.getDate())} ${MOIS[b.getMonth()]} ${b.getFullYear()}`
      : a.getMonth() !== b.getMonth() ? `${p2(a.getDate())} ${MOIS[a.getMonth()]} au ${p2(b.getDate())} ${MOIS[b.getMonth()]} ${b.getFullYear()}` : `${p2(a.getDate())} au ${p2(b.getDate())} ${MOIS[b.getMonth()]} ${b.getFullYear()}`;
    const titleCase = s => String(s || '').toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    function ccaOf(asm) {
      const p = api.data.persons.find(x => ckey(x.assemblee || '') === ckey(asm) && (x.resp || []).includes('CCA'));
      return p ? `frère ${p.prenom || ''} ${titleCase(p.nom)}`.replace(/\s+/g, ' ').trim() : '';
    }
    // Comité de l'assemblée visitée : coordinateur (CCA) et secrétaire, d'après l'annuaire
    const respOf = (asm, role) => api.data.persons.find(x => ckey(x.assemblee || '') === ckey(asm) && (x.resp || []).includes(role));
    let bulle = null, bulleT = null;
    function fermerBulle() { clearTimeout(bulleT); bulleT = setTimeout(() => { bulle?.remove(); bulle = null; }, 250); }
    function montrerBulle(tr, r) {
      clearTimeout(bulleT);
      bulleT = setTimeout(() => {
        bulle?.remove();
        const ligne = (role, lib) => { const p = respOf(r.asm, role); if (!p) return `<div class="small"><strong>${lib}</strong> : <span class="muted">non renseigné dans l’annuaire</span></div>`;
          const tel = p.telephone || p.fixe || '';
          return `<div style="margin:4px 0"><div class="small muted">${lib}</div><div><strong>${api.esc(`${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim())}</strong></div>
            <div class="small">${tel ? `<a href="tel:${api.esc(tel.replace(/[^+\d]/g, ''))}">${api.esc(tel)}</a>` : ''}${tel && p.email ? ' · ' : ''}${p.email ? `<a href="mailto:${api.esc(p.email)}">${api.esc(p.email)}</a>` : ''}</div></div>`; };
        bulle = document.createElement('div'); bulle.dataset.bulleItin = '1';
        bulle.style.cssText = 'position:fixed;z-index:50;background:var(--card,#fff);color:inherit;border:1px solid var(--line,#dde);border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.16);padding:8px 12px;min-width:220px;max-width:340px';
        bulle.innerHTML = `<div style="font-weight:600;margin-bottom:2px">${api.esc(r.asm)}</div>${ligne('CCA', 'Coordinateur (CCA)')}${ligne('Secrétaire', 'Secrétaire')}`;
        document.body.appendChild(bulle);
        const c = (api.$('[data-f="libelle"]', tr) || tr).getBoundingClientRect(), h = bulle.offsetHeight;
        bulle.style.left = Math.min(c.right + 8, innerWidth - bulle.offsetWidth - 8) + 'px';
        bulle.style.top = Math.max(8, Math.min(c.top - 4, innerHeight - h - 8)) + 'px';
        bulle.addEventListener('mouseenter', () => clearTimeout(bulleT)); bulle.addEventListener('mouseleave', fermerBulle);
      }, 350);
    }
    const visiteCtx = (r, w) => ({assemblee: r.asm || r.libelle, coordinateur: r.cca || ccaOf(r.asm) || 'frère …', semaine: semaineTexte(w.s, w.e), debut: w.s.toLocaleDateString('fr-FR'), fin: w.e.toLocaleDateString('fr-FR')});
    const TPL = {
      s302: {name: 'S-302 — Annonce de la visite', body: `<h2 style="text-align:center">ANNONCE DE LA VISITE DU RESPONSABLE DE CIRCONSCRIPTION</h2><p><br></p><p>Chers frères et sœurs,</p>
<p style="text-align:justify">Veuillez noter les dates de la prochaine visite du responsable de circonscription. Une fois l’assemblée locale informée, cette note sera mise au tableau d’affichage.</p><p><br></p>
<p>Assemblée locale : <b>{{v_assemblee}}</b></p><p>Responsable de circonscription : <b>{{exp_prenom}} {{exp_nom}}</b></p><p>Date de la visite : <b>{{v_semaine}}</b></p><p><br></p>
<p style="text-align:right">Votre frère,</p><p style="text-align:right">{{exp_prenom}} {{exp_nom}}</p><p><br></p><p>S-302-F</p>`},
      cour: {name: 'Lettre au CCA — semaine spéciale', body: `<p style="text-align:center"><b>{{exp_entete}}</b></p><p style="text-align:center">{{exp_prenom}} {{exp_nom}} ({{exp_fonction}}) – {{exp_telephone}} – {{exp_email}}</p><p><br></p>
<p style="text-align:right">Le {{date_jour}}</p><p><b>Objet : semaine spéciale dans l’assemblée de {{v_assemblee}}</b></p><p><br></p><p>Cher {{v_coordinateur}},</p>
<p style="text-align:justify">C’est avec beaucoup de plaisir que nous vous retrouverons lors de la semaine spéciale qui aura lieu du :</p><p style="text-align:center"><b>{{v_semaine}}</b></p>
<h3>1. Réunions pour la prédication</h3><ul><li>Mercredi : …</li><li>Jeudi : …</li><li>Vendredi : …</li><li>Samedi : …</li><li>Dimanche : …</li></ul>
<h3>2. Programme de prédication</h3><p>…</p><h3>3. Visites pastorales</h3><p>…</p><h3>4. Programme des réunions</h3><p>…</p><h3>5. Logement</h3><p>…</p><h3>6. Repas</h3><p>…</p><h3>7. Examen des dossiers</h3><p>…</p>
<p><br></p><p>Ton compagnon de service,</p><p style="text-align:right">{{exp_prenom}} {{exp_nom}}</p><p style="text-align:right">{{exp_fonction}}</p>`}};
    function ensureTpl(kind) {
      let t = api.data.templates.find(x => x.role === 'itin-' + kind);
      if (!t) { t = {id: api.uid(), role: 'itin-' + kind, name: TPL[kind].name, category: 'Semaine spéciale', body: TPL[kind].body, updated: new Date().toISOString()}; api.data.templates.push(t); api.save(); }
      return t;
    }
    // Reprend la lettre au CCA du classeur Publipostage.xlsm (onglet « Lettre_CCA ») comme modèle modifiable
    async function importLettre() {
      const file = await api.pickFile('.html,.htm,.xlsm,.xlsx,.xls'); if (!file) return;
      if (/\.html?$/i.test(file.name)) {   // modèle prêt à l'emploi (mise en forme exacte : couleurs, surlignage, signature…)
        const html = (await file.text()).replace(/<!--[\s\S]*?-->/g, '').trim();
        if (!/<p|<div/i.test(html)) return api.toast('Ce fichier ne contient pas de lettre.', 'error');
        const t = ensureTpl('cour'); t.body = html; t.updated = new Date().toISOString(); api.save();
        return api.toast('Lettre au CCA enregistrée : modifiable dans Modèles › « Lettre au CCA — semaine spéciale ».');
      }
      let sheets; try { sheets = await App.files.readXlsx(file); } catch (e) { return api.toast('Lecture impossible : ' + e.message, 'error'); }
      const sh = sheets.find(x => /lettre/i.test(x.name)); if (!sh) return api.toast('Onglet « Lettre_CCA » introuvable dans ce classeur.', 'error');
      const F = t => api.esc(String(t)).replace(/«\s*Coordinateur\s*»/gi, '{{v_coordinateur}}').replace(/«\s*SEMAINE_SPECIALE\s*»/gi, '{{v_semaine}}').replace(/«\s*ASSEMBLEES?\s*»/gi, '{{v_assemblee}}').replace(/\n/g, '<br>');
      const out = []; let ul = [], notes = [];
      const flush = () => { if (ul.length) out.push(`<ul>${ul.map(x => `<li>${x}</li>`).join('')}</ul>`); for (const n of notes) out.push(`<p><i>${n}</i></p>`); ul = []; notes = []; };
      sh.rows.forEach((row, ri) => {
        const cells = row.map(v => typeof v === 'string' ? v.trim() : v).filter(v => v !== '' && v !== null && v !== undefined);
        if (!cells.length) { flush(); return; }
        const a = String(row[0] ?? '').trim(), txt = cells.filter(v => typeof v === 'string');
        if (/^⚫|^●|^•/.test(a)) {   // puce : colonnes B-C ; une remarque placée plus à droite devient une note sous la liste
          const main = row.slice(1, 4).filter(v => String(v ?? '').trim()).map(String), rest = row.slice(4).filter(v => typeof v === 'string' && v.trim());
          ul.push(F(main.join(' '))); notes.push(...rest.map(F)); return; }
        flush();
        if (txt.length === 1 && txt[0] === 'Le') return out.push('<p style="text-align:right">Le {{date_jour}}</p>');
        if (/^\d+\.\s/.test(a)) return out.push(`<h3>${F(txt.join(' '))}</h3>`);
        if (ri < 2) return out.push(`<p style="text-align:center"><b>${F(txt.join(' '))}</b></p>`);
        if (!String(row[0] ?? '').trim() && String(row[2] ?? '').trim() && txt.length === 1) return out.push(`<p style="text-align:right">${F(txt[0])}</p>`);
        out.push(`<p style="text-align:justify">${F(txt.join(' '))}</p>`);
      });
      flush();
      if (!out.length) return api.toast('Lettre vide.', 'error');
      const t = ensureTpl('cour'); t.body = out.join('\n'); t.updated = new Date().toISOString(); api.save();
      api.toast('Lettre au CCA reprise du classeur : modifiable dans Modèles › « Lettre au CCA — semaine spéciale ».');
    }
    /* S-302 officiel : le PDF du formulaire (importé une fois par l'utilisateur, gardé chiffré) est rempli champ par champ, au format d'origine. */
    const s302Doc = () => api.docs.list({kind: 's302form'}).sort((a, b) => b.date.localeCompare(a.date))[0];
    async function importS302Form() {
      const file = await api.pickFile('.pdf,application/pdf'); if (!file) return;
      try { const d = await window.PDFLib.PDFDocument.load(new Uint8Array(await file.arrayBuffer()), {ignoreEncryption: true}); if (d.getForm().getFields().filter(f => f.constructor.name === 'PDFTextField' || f.setText).length < 3) throw new Error('ce PDF n’a pas les champs du S-302'); }
      catch (e) { return api.toast('Formulaire non reconnu : ' + e.message, 'error'); }
      const old = api.docs.list({kind: 's302form'}); await api.docs.add(file, {kind: 's302form', asm: ''}); for (const d of old) await api.docs.remove(d.id);
      api.toast('Formulaire S-302 officiel enregistré : il sera rempli automatiquement.'); render();
    }
    const s302Values = (r, w) => { const pr = api.data.settings.profil || {}, rc = [pr.prenom, (pr.nom || '').toUpperCase()].filter(Boolean).join(' ');
      return {asm: r.asm || r.libelle, rc, date: semaineTexte(w.s, w.e), sig: rc, ...(r.docs?.s302f || {})}; };
    async function fillS302(v) {
      const d = s302Doc(); const blob = d && await api.docs.blob(d.id); if (!blob) throw new Error('formulaire S-302 pas encore reçu sur cet appareil (synchronisez)');
      const {PDFDocument, StandardFonts, PDFName, rgb} = window.PDFLib, doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()), {ignoreEncryption: true});
      const helv = await doc.embedFont(StandardFonts.Helvetica), page = doc.getPage(0);
      const fields = doc.getForm().getFields().filter(f => typeof f.setText === 'function')
        .map(f => ({w: f.acroField.getWidgets()[0]})).map(x => ({r: x.w.getRectangle(), center: x.w.dict.get(PDFName.of('Q'))?.toString() === '1'}))
        .sort((a, b) => b.r.y - a.r.y);   // de haut en bas : assemblée, responsable, date, signature
      // Le texte est écrit sur les pointillés du formulaire, puis les champs sont retirés (document final, non modifiable)
      [v.asm, v.rc, v.date, v.sig].forEach((t, k) => { const x = fields[k]; if (!x) return; const txt = App.pdf.clean(String(t || '')); if (!txt) return;
        let sz = k === 3 ? 12 : 10; while (sz > 6 && helv.widthOfTextAtSize(txt, sz) > x.r.width - 6) sz -= .5;
        const tw = helv.widthOfTextAtSize(txt, sz), tx = x.center || k === 3 ? x.r.x + (x.r.width - tw) / 2 : x.r.x + 3;
        page.drawText(txt, {x: tx, y: x.r.y + (x.r.height - sz) / 2 + 1.5, size: sz, font: helv, color: rgb(0, 0, 0)}); });
      page.node.delete(PDFName.of('Annots')); doc.catalog.delete(PDFName.of('AcroForm'));
      return doc.save();
    }
    async function s302Flow(A, i) {
      const r = A.semaines[i], w = weekOf(A, i), v = s302Values(r, w);
      const fileName = App.pdf.fileName(`S-302 ${v.asm} ${w.s.toLocaleDateString('fr-FR').replace(/\//g, '-')}`) + '.pdf';
      const body = `<p class="small muted" style="margin-top:0">Formulaire S-302 officiel, rempli au format d’origine. Modifiez un champ si besoin (pour cette visite).</p>
        <label class="field"><span>Assemblée locale</span><input id="fA" value="${api.esc(v.asm)}"></label>
        <label class="field"><span>Responsable de circonscription</span><input id="fR" value="${api.esc(v.rc)}"></label>
        <label class="field"><span>Date de la visite</span><input id="fD" value="${api.esc(v.date)}"></label>
        <label class="field"><span>Signature (sous « Votre frère, »)</span><input id="fS" value="${api.esc(v.sig)}"></label>`;
      const read = el => ({asm: api.$('#fA', el).value, rc: api.$('#fR', el).value, date: api.$('#fD', el).value, sig: api.$('#fS', el).value});
      const keep = el => { const x = read(el), base = s302Values({...r, docs: {}}, w), diff = Object.fromEntries(Object.entries(x).filter(([k, val]) => val !== base[k]));
        (r.docs ??= {}).s302f = diff; api.save(); return x; };
      const blobOf = async el => new Blob([await fillS302(keep(el))], {type: 'application/pdf'});
      await api.modal({title: `S-302 — ${v.asm}`, body, actions: [
        {label: 'Fermer', value: null, onClick: el => { keep(el); }},
        {label: 'PDF', onClick: async el => { try { api.download(fileName, await blobOf(el)); } catch (e) { api.toast(e.message, 'error'); } return false; }},
        {label: 'Envoyer par mail…', onClick: async el => { let blob; try { blob = await blobOf(el); } catch (e) { api.toast(e.message, 'error'); return false; }
          const x = read(el); await App.mailer.open({asm: r.asm, blob, fileName, defaults: ['CCA', 'Secrétaire'], modele: {kind: 'itin-s302', vars: {date: x.date, assemblee: x.asm, signature: x.rc}}, subject: `Annonce de la visite du responsable de circonscription — ${x.date}`,
            body: `Bonjour,\n\nVeuillez trouver ci-joint l’annonce de la prochaine visite du responsable de circonscription (S-302), du ${x.date}.\n\nFraternellement,\n${x.rc}`});
          if (!r.s302 && await api.confirm('S-302', `Cocher « S-302 » pour ${x.asm} ?`, 'Cocher')) { r.s302 = true; api.save(); }
          return false; }},
        {label: 'Valider et cocher « S-302 »', kind: 'primary', onClick: el => { keep(el); r.s302 = true; api.save(); return 'ok'; }}]});
      render();
    }
    /* Lettre du cycle : on modifie la lettre une fois par cycle (A : sept.–févr., B : mars–août) ;
       elle sert ensuite à toutes les assemblées du cycle (objet, coordinateur et dates remplis automatiquement). */
    const fixObjet = html => String(html || '').replace(/(dans\s+l['’]assembl[ée]e)\s*(?:…|\.\.\.)/i, '$1 de {{v_assemblee}}');
    const cycleName = (A, h) => `${A.titre.replace(/\s*A et B\s*$/i, '').trim()} ${h}`;
    // Deux lettres par cycle : avec demande de logement, et la même sans (« 5. Logement : Merci de ne pas prévoir de logement pour la visite. »)
    const SANS_LOG = 'Merci de ne pas prévoir de logement pour la visite.';
    function sansLogement(html) {
      const box = document.createElement('div'); box.innerHTML = html;
      const head = [...box.querySelectorAll('p,h1,h2,h3')].find(e => /^\s*\d*\.?\s*logement\s*:?\s*$/i.test(e.textContent));
      const n = head?.nextElementSibling; if (!n) return html;
      n.innerHTML = SANS_LOG;
      for (let x = n.nextElementSibling; x && !/^\s*\d+\.\s/.test(x.textContent) && /logement|arriverons/i.test(x.textContent); x = n.nextElementSibling) x.remove();
      return box.innerHTML;
    }
    const getL = (Y, h) => { const v = Y.lettres?.[h]; return !v ? null : typeof v === 'string' ? {avec: v, sans: null} : v; };
    function cycleModel(A, h, logement = true) {   // la lettre du cycle, sinon celle du cycle précédent, sinon le modèle général
      const pick = (L, from, own) => ({html: logement ? L.avec : (L.sans || sansLogement(L.avec)), from, own, sansPerso: !!L.sans});
      if (getL(A, h)) return pick(getL(A, h), cycleName(A, h), true);
      const Ys = store().annees.slice().sort((a, b) => a.debut.localeCompare(b.debut)), k = Ys.indexOf(A);
      const prev = [...(h === 'B' ? [[A, 'A']] : []), ...Ys.slice(0, k).reverse().flatMap(Y => [[Y, 'B'], [Y, 'A']])].find(([Y, hh]) => getL(Y, hh));
      if (prev) return pick(getL(prev[0], prev[1]), cycleName(prev[0], prev[1]), false);
      return pick({avec: fixObjet(ensureTpl('cour').body), sans: null}, 'modèle général', false);
    }
    // Les champs apparaissent comme des étiquettes non modifiables dans l'éditeur
    const toChips = html => html.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (m, k) => `<span data-champ="${k}" contenteditable="false" style="background:#e7f0fd;color:#1d4f91;border-radius:4px;padding:0 4px;font-weight:600">${api.esc(App.fields.label(k))}</span>`);
    const fromChips = el => { const c = el.cloneNode(true); for (const x of c.querySelectorAll('[data-champ]')) x.replaceWith(`{{${x.dataset.champ}}}`); return c.innerHTML; };
    async function editCycleLetter(A, h) {
      const mA = cycleModel(A, h, true), mS = cycleModel(A, h, false);
      const cur = {avec: toChips(fixObjet(mA.html)), sans: toChips(fixObjet(mS.html))}; let tab = 'avec', sansTouched = mS.sansPerso;
      const body = `<p class="small muted" style="margin-top:0">Lettres au CCA du <strong>cycle ${api.esc(cycleName(A, h))}</strong> (${h === 'A' ? 'septembre à février' : 'mars à août'})${mA.own ? '' : ` — part de : ${api.esc(mA.from)}`}.
        Elles serviront pour toutes les assemblées du cycle ; les étiquettes bleues se remplissent seules (objet, coordinateur, dates, date du jour).</p>
        <div class="row" style="gap:6px;margin-bottom:8px;flex-wrap:wrap"><button class="btn primary" data-tab="avec">🏠 Avec logement</button><button class="btn" data-tab="sans">Sans logement</button><span class="small muted" id="cHint"></span></div>
        <div id="cEd" contenteditable="true" style="border:1px solid var(--line,#ddd);border-radius:8px;padding:28px 34px;background:#fff;max-height:54vh;overflow:auto;font-family:Helvetica,Arial,sans-serif;font-size:11pt;line-height:1.35">${cur.avec}</div>
        <label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="cGen" checked> Enregistrer aussi la lettre « avec logement » comme modèle général (point de départ des cycles suivants)</label>`;
      const sync = ed => { if (tab === 'avec') { if (ed.innerHTML !== cur.avec) { cur.avec = ed.innerHTML; if (!sansTouched) { const t = document.createElement('div'); t.innerHTML = cur.avec; cur.sans = toChips(sansLogement(fromChips(t))); } } }
        else { if (ed.innerHTML !== cur.sans) { cur.sans = ed.innerHTML; sansTouched = true; } } };
      const hint = d => { d.querySelector('#cHint').textContent = tab === 'avec' ? (sansTouched ? 'La lettre « sans logement » a été modifiée séparément.' : 'La lettre « sans logement » suit ce texte, avec « Merci de ne pas prévoir de logement pour la visite. »') : 'Version utilisée quand aucun logement n’est demandé.'; };
      const promise = api.modal({title: `Lettres du cycle ${cycleName(A, h)}`, body, wide: true, actions: [
        {label: 'Annuler', value: null},
        {label: 'Enregistrer pour le cycle', kind: 'primary', onClick: el => {
          sync(api.$('#cEd', el));
          const tmp = document.createElement('div'), back = html => { tmp.innerHTML = html; return fromChips(tmp); };
          const avec = back(cur.avec), sans = sansTouched ? back(cur.sans) : null;
          (A.lettres ??= {})[h] = {avec, sans};
          if (api.$('#cGen', el).checked) { const t = ensureTpl('cour'); t.body = avec; t.updated = new Date().toISOString(); }
          A.semaines.forEach((r, k) => { if (r.docs?.cour && !r.cour && halfOf(weekOf(A, k).s) === h) delete r.docs.cour; });   // les courriers non validés reprennent la nouvelle lettre
          api.save(); return 'ok'; }}]});
      setTimeout(() => { const d = [...document.querySelectorAll('dialog[open]')].find(x => x.querySelector('#cEd')); if (!d) return; hint(d);
        for (const b of d.querySelectorAll('[data-tab]')) b.addEventListener('click', () => { const ed = d.querySelector('#cEd'); sync(ed); tab = b.dataset.tab; ed.innerHTML = cur[tab];
          for (const x of d.querySelectorAll('[data-tab]')) x.classList.toggle('primary', x === b); hint(d); }); }, 0);
      const ok = await promise;
      if (ok) { api.toast(`Lettres du cycle ${cycleName(A, h)} enregistrées : elles serviront pour chaque assemblée du cycle.`); render(); }
    }
    async function docFlow(A, i, kind) {
      const r = A.semaines[i], w = weekOf(A, i), tpl = ensureTpl(kind), ctx = visiteCtx(r, w), h = halfOf(w.s);
      let cm = kind === 'cour' ? cycleModel(A, h, r.logement !== false) : null;
      const merged = () => App.pdf.merge(kind === 'cour' ? fixObjet(cm.html) : tpl.body, App.fields.values({visite: ctx}));
      const lbl = kind === 's302' ? 'S-302' : 'Lettre au CCA', flag = kind === 's302' ? 's302' : 'cour';
      const fileName = App.pdf.fileName(`${kind === 's302' ? 'S-302' : 'Lettre CCA'} ${ctx.assemblee} ${w.s.toLocaleDateString('fr-FR').replace(/\//g, '-')}`) + '.pdf';
      const body = `<p class="small muted" style="margin-top:0">${api.esc(ctx.assemblee)} · semaine du ${api.esc(ctx.semaine)}${kind === 'cour' ? ` · coordinateur : ${api.esc(ctx.coordinateur)}` : ''}${r.docs?.[kind] ? ' · <strong>version modifiée pour cette visite</strong>' : ''}</p>
        ${kind === 'cour' ? `<div class="row small" style="gap:14px;margin-bottom:6px"><label class="row" style="gap:4px"><input type="radio" name="dLog" value="1"${r.logement !== false ? ' checked' : ''}> 🏠 Avec logement</label><label class="row" style="gap:4px"><input type="radio" name="dLog" value="0"${r.logement === false ? ' checked' : ''}> Sans logement</label></div>` : ''}
        <div id="dEd" contenteditable="true" style="border:1px solid var(--line,#ddd);border-radius:8px;padding:28px 34px;background:#fff;max-height:58vh;overflow:auto;font-family:Helvetica,Arial,sans-serif;font-size:11pt;line-height:1.35">${r.docs?.[kind] || merged()}</div>
        <p class="small muted" style="margin:6px 0 0">${kind === 'cour' ? `Lettre du cycle ${api.esc(cycleName(A, h))} (${api.esc(cm.own ? 'modifiée pour ce cycle' : 'reprise de : ' + cm.from)}), remplie pour ${api.esc(ctx.assemblee)}. Pour changer la lettre de toutes les assemblées du cycle : bouton « Lettre du cycle » en haut de l’itinéraire. Une correction faite ici ne vaut que pour cette assemblée.` : `Modifiez directement le texte pour cette visite. Le modèle commun se modifie dans Modèles › « ${api.esc(tpl.name)} ».`}</p>`;
      const keep = el => { (r.docs ??= {})[kind] = api.$('#dEd', el).innerHTML; api.save(); };
      if (kind === 'cour') setTimeout(() => { const d = [...document.querySelectorAll('dialog[open]')].find(x => x.querySelector('#dEd')); if (!d) return;
        for (const rb of d.querySelectorAll('input[name=dLog]')) rb.addEventListener('change', () => { r.logement = rb.value === '1'; cm = cycleModel(A, h, r.logement);
          if (r.docs) delete r.docs.cour; d.querySelector('#dEd').innerHTML = merged(); api.save(); }); }, 0);
      const blobOf = async el => new Blob([await App.pdf.render(api.$('#dEd', el).innerHTML, {title: lbl})], {type: 'application/pdf'});
      await api.modal({title: `${lbl} — ${ctx.assemblee}`, body, wide: true, actions: [
        {label: 'Fermer', value: null, onClick: el => { if (api.$('#dEd', el).innerHTML !== (r.docs?.[kind] || merged())) keep(el); }},
        {label: kind === 'cour' ? 'Revenir à la lettre du cycle' : 'Revenir au modèle', onClick: el => { api.$('#dEd', el).innerHTML = merged(); if (r.docs) delete r.docs[kind]; api.save(); return false; }},
        {label: 'PDF', onClick: async el => { keep(el); api.download(fileName, await blobOf(el)); return false; }},
        {label: 'Envoyer par mail…', onClick: async el => { keep(el); const blob = await blobOf(el);
          await App.mailer.open({asm: r.asm, blob, fileName, defaults: kind === 's302' ? ['CCA', 'Secrétaire'] : ['CCA'],
            modele: {kind: 'itin-' + kind, vars: {semaine: ctx.semaine, assemblee: ctx.assemblee, coordinateur: ctx.coordinateur.replace(/^frère\s+/, ''), signature: [api.data.settings.profil?.prenom, api.data.settings.profil?.nom].filter(Boolean).join(' ')}},
            subject: kind === 's302' ? `Annonce de la visite du responsable de circonscription — ${ctx.semaine}` : `Semaine spéciale du ${ctx.semaine} — ${ctx.assemblee}`,
            body: `Bonjour${kind === 'cour' ? ' ' + ctx.coordinateur.replace(/^frère\s+/, '') : ''},\n\nVeuillez trouver ci-joint ${kind === 's302' ? 'l’annonce de la prochaine visite du responsable de circonscription (S-302)' : 'les informations pour l’organisation de la semaine spéciale'}.\n\nFraternellement,\n${[api.data.settings.profil?.prenom, api.data.settings.profil?.nom].filter(Boolean).join(' ')}`});
          if (!r[flag] && await api.confirm(lbl, `Cocher « ${kind === 's302' ? 'S-302' : 'Cour.'} » pour ${ctx.assemblee} ?`, 'Cocher')) { r[flag] = true; api.save(); render(); }
          return false; }},
        {label: `Valider et cocher « ${kind === 's302' ? 'S-302' : 'Cour.'} »`, kind: 'primary', onClick: el => { keep(el); r[flag] = true; api.save(); return 'ok'; }}]});
      render();
    }
    async function lotS302(A) {
      const rows = A.semaines.map((r, i) => ({r, i, w: weekOf(A, i)})).filter(x => isV(x.r.type) && x.r.asm && x.w.e >= today());
      if (!rows.length) return api.toast('Aucune visite à venir dans cette année.', 'error');
      const ids = await api.modal({title: 'S-302 en lot', body: `<p class="small muted" style="margin-top:0">Un PDF par visite, regroupés dans un ZIP. Les visites dont le S-302 n’est pas encore coché sont présélectionnées.</p>
        <div style="max-height:360px;overflow:auto">${rows.map(x => `<label class="row small" style="gap:6px;padding:2px 0"><input type="checkbox" value="${x.i}" ${x.r.s302 ? '' : 'checked'}> sem. ${x.w.n} · ${dd(x.w.s)} – ${dd(x.w.e)} · <strong>${api.esc(x.r.asm)}</strong>${x.r.s302 ? ' <span class="muted">(déjà fait)</span>' : ''}</label>`).join('')}</div>
        <label class="row small" style="margin-top:8px;gap:6px"><input type="checkbox" id="lCheck" checked> Cocher « S-302 » pour les visites générées</label>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Générer le ZIP', kind: 'primary', onClick: el => { const v = api.$$('input[value]:checked', el).map(x => +x.value); return v.length ? {v, mark: api.$('#lCheck', el).checked} : false; }}]});
      if (!ids) return;
      const tpl = ensureTpl('s302'), entries = [];
      for (const i of ids.v) { const r = A.semaines[i], w = weekOf(A, i), ctx = visiteCtx(r, w);
        let bytes;
        if (s302Doc()) { try { bytes = await fillS302(s302Values(r, w)); } catch (e) { return api.toast(e.message, 'error'); } }
        else bytes = await App.pdf.render(r.docs?.s302 || App.pdf.merge(tpl.body, App.fields.values({visite: ctx})), {title: 'S-302'});
        entries.push({name: App.pdf.fileName(`S-302 ${ctx.assemblee} ${w.s.toLocaleDateString('fr-FR').replace(/\//g, '-')}`) + '.pdf', bytes});
        if (ids.mark) r.s302 = true; }
      api.download(`S-302 ${A.titre}.zip`, App.files.zip(entries)); api.save(); render();
      api.toast(`${entries.length} S-302 générés`);
    }


    /* ---------- Calendrier de l'année civile (A4 paysage) : 12 colonnes de mois, un jour par ligne,
       chaque semaine de l'itinéraire en bloc de couleur du mardi au dimanche, week-ends grisés,
       jours fériés en rouge, numéro de semaine le lundi. */
    const paques = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da); };
    function feries(y) {
      const P = paques(y), f = {[`${y}-01-01`]: 'Jour de l’an', [`${y}-05-01`]: 'Fête du travail', [`${y}-05-08`]: 'Victoire 1945', [`${y}-07-14`]: 'Fête nationale', [`${y}-08-15`]: 'Assomption', [`${y}-11-01`]: 'Toussaint', [`${y}-11-11`]: 'Armistice 1918', [`${y}-12-25`]: 'Noël'};
      f[iso(add(P, 1))] = 'Lundi de Pâques'; f[iso(add(P, 39))] = 'Ascension'; f[iso(add(P, 50))] = 'Lundi de Pentecôte';
      return f;
    }
    // jours précis (calendrier) : Mémorial et assemblée de circonscription = 1 jour, assemblée régionale = 3 jours
    const JOUR1 = {reunpp: 'Date de la réunion annuelle avec les pionniers permanents et spéciaux', memorial: 'Jour du Mémorial (en rouge sur le calendrier)', ac: 'Jour de l’assemblée de circonscription (par défaut le dimanche)', ar: 'Premier des 3 jours de l’assemblée régionale (par défaut le vendredi)'};
    const MOISN = {janvier: 0, fevrier: 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, aout: 7, septembre: 8, octobre: 9, novembre: 10, decembre: 11};
    const isEMR = r => r.type === 'formation' && /\bemr\b|ecole du ministere/.test(api.norm(r.libelle));
    const isESP = r => r.type === 'formation' && /\besp\b|ecole des pionniers|ecole pour les pionniers/.test(api.norm(r.libelle)) && !/prepar/.test(api.norm(r.libelle));
    const isPrep = r => r.type === 'formation' && /prepar/.test(api.norm(r.libelle));
    // « EMR RC » (école pour les responsables de circonscription), « EMR anciens », « EMR assistants »
    const emrLib = r => { const t = api.norm(`${r.libelle} ${r.note}`); return /\brc\b|responsables? de circonscription/.test(t) ? 'EMR RC' : /assistant/.test(t) ? 'EMR assistants' : /ancien/.test(t) ? 'EMR anciens' : 'EMR'; };
    // date de la réunion enregistrée dans le module Réunion des pionniers, si elle tombe dans la semaine
    const reunPP = w => (api.data.modules?.reunionpp?.reunions || []).find(x => x.date && D(x.date) >= add(w.s, -1) && D(x.date) <= w.e);
    const reunPPDe = w => reunPP(w)?.date || '';
    const precis = r => JOUR1[r.type] || (isEMR(r) ? 'Jour(s) de l’école du ministère du Royaume (par défaut repris du module EMR, sinon le samedi)' : '');
    // jours de formation EMR : dates des sessions du module École du ministère du Royaume tombant dans la semaine
    function joursEMR(r, w) {
      const t = api.norm(r.libelle), want = /\brc\b|responsables? de circonscription/.test(t) ? 'rc' : /assistant/.test(t) ? 'assistants' : /ancien/.test(t) ? 'anciens' : '';
      const ds = (api.data.modules?.emr?.ecoles || []).flatMap(e => e.sessions || []).filter(x => (x.date || x.date2) && (!want || x.pub === want)).flatMap(x => [x.date, x.date2].filter(Boolean).map(D)).filter(d => d >= add(w.s, -1) && d <= w.e);
      return [...new Map(ds.map(d => [iso(d), d])).values()].sort((a, b) => a - b);
    }
    function joursPrecis(r, w) {
      if (isEMR(r) && r.jour && r.jourFin && r.jourFin > r.jour) { const out = []; for (let d = D(r.jour); d <= D(r.jourFin); d = add(d, 1)) out.push(d); return out; }
      if (isEMR(r) && !r.jour) { const e = joursEMR(r, w); if (e.length) return e; }
      let d0 = r.jour ? D(r.jour) : r.type === 'reunpp' && reunPPDe(w) ? D(reunPPDe(w)) : null;
      if (!d0) { const t = api.norm(`${r.libelle} ${r.note}`), m = /(\d{1,2})\s*(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)/.exec(t) || /(\d{1,2})\/(\d{1,2})/.exec(t);
        if (m) { const mo = isNaN(m[2]) ? MOISN[m[2]] : +m[2] - 1; for (let k = 0; k <= 5; k++) { const c = add(w.s, k); if (c.getDate() === +m[1] && c.getMonth() === mo) d0 = c; } } }
      if (!d0 && r.type === 'memorial') { for (const y of new Set([w.s.getFullYear(), w.e.getFullYear()])) { const m = memorialDe(y); if (m && D(m) >= add(w.s, -1) && D(m) <= w.e) d0 = D(m); } }   // date annoncée du Mémorial (un lundi peut précéder le mardi de la semaine)
      if (!d0) d0 = r.type === 'ar' ? add(w.s, 3) : r.type === 'ac' ? add(w.s, 5) : isEMR(r) || r.type === 'reunpp' ? add(w.s, 4) : w.s;
      return Array.from({length: r.type === 'ar' ? 3 : 1}, (_, k) => add(d0, k));
    }
    const CAL = {visite: ['#f8cbad', '#1f2328'], src: ['#d9d9d9', '#1f2328'], vacances: ['#e2efda', '#1f2328'], repos: ['#e2efda', '#1f2328'], pp: ['#fde9e1', '#1f2328'], reunpp: ['#2e75b6', '#ffffff'],
      formation: ['#2e75b6', '#ffffff'], ac: ['#ffffff', '#c00000'], ar: ['#ffffff', '#c00000'], memorial: ['#ffffff', '#c00000'], autre: ['#f2f2f2', '#1f2328']};
    // Mémorial : dates annoncées (jw.org), corrigeables pour chaque année dans la fenêtre du calendrier
    const MEMORIAL = {2025: '2025-04-12', 2026: '2026-04-02', 2027: '2027-03-22', 2028: '2028-04-09', 2029: '2029-03-29'};
    const memorialDe = y => store().memorial?.[y] || MEMORIAL[y] || '';
    async function calendrier(Y) {
      const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
      const doc = await PDFDocument.create(); doc.setTitle(`Calendrier ${Y}`); doc.setCreator('Mon Bureau');
      const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
      const W = 841.89, H = 595.28, M = 18, page = doc.addPage([W, H]);
      const hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
      const ink = hex('#1f2328'), mute = hex('#7a7f87'), grid = hex('#9aa3ad'), red = hex('#c00000'), we = hex('#dce4f2'), headBg = hex('#d9e1f2');
      // jour → semaine de l'itinéraire (mardi → dimanche)
      const byDay = {};
      const dayEv = {}, dayRed = {};   // Mémorial, AC, AR : sur leur(s) jour(s), en rouge gras, sans bloc
      for (const A of store().annees) A.semaines.forEach((r, i) => { if (!r.libelle && r.type === 'autre') return; const w = weekOf(A, i);
        // Mémorial et EMR : la semaine est une semaine pionniers (bloc « Semaine PP ») ; le ou les jours restent en rouge gras
        if (r.type === 'memorial' || isEMR(r)) { for (const d of joursPrecis(r, w)) dayRed[iso(d)] = true;
          for (let k = 0; k <= 5; k++) byDay[iso(add(w.s, k))] = {r, key: A.id + ':' + i, pp: true}; return; }
        if (precis(r)) { for (const d of joursPrecis(r, w)) dayEv[iso(d)] = r.type === 'reunpp' ? {...r, w} : r; return; }
        // école des pionniers : du lundi au samedi ; les autres semaines : du mardi au dimanche
        const [k0, k1] = isESP(r) ? [-1, 4] : [0, 5];
        for (let k = k0; k <= k1; k++) byDay[iso(add(w.s, k))] = {r, key: A.id + ':' + i}; });
      const label = r => { if (r.type === 'reunpp') { const li = String(r.lieu ?? (r.w ? reunPP(r.w)?.lieu : '') ?? '').trim().replace(/salle du royaume( de)?/i, 'Sdr'); return ['Réunion annuelle PP/PS', li || r.accueil].filter(Boolean).join(' – '); }   /* le lieu s'il est indiqué, sinon l'assemblée d'accueil */ const t = isV(r.type) && r.asm ? r.asm : String(r.libelle || '').split(/\s[*(]|\s-\s|\s\d+\s*min/)[0]; return t.trim(); };
      // Mémorial à sa date, même sans ligne dans l'itinéraire
      { const dm = memorialDe(Y); if (dm) { dayRed[dm] = true; if (!dayEv[dm] && !byDay[dm]) dayEv[dm] = {type: 'memorial', libelle: 'MÉMORIAL'}; } }
      // vacances scolaires (zones A, B, C) : site de l'Éducation nationale, sinon les périodes déjà gardées
      try { await fetchVacances(Y - 1); await fetchVacances(Y); } catch (e) { console.warn('Vacances scolaires hors connexion', e); }
      const VAC = Object.values(store().vacCache || {}).map(p => ({zone: p.zone, s: D(p.s), e: D(p.e)})).filter(p => p.s.getFullYear() <= Y && p.e.getFullYear() >= Y);
      const ZC = {A: hex('#e69138'), B: hex('#3d85c6'), C: hex('#6aa84f')};
      const F = feries(Y), JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'], MOIS = ['JANVIER', 'FÉVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUILLET', 'AOÛT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DÉCEMBRE'];
      page.drawText(String(Y), {x: M, y: H - M - 24, size: 26, font: B, color: red});
      if (App.circoNom()) { const t = T(`Itinéraire — ${App.circoNom()}`); page.drawText(t, {x: W - M - B.widthOfTextAtSize(t, 10), y: H - M - 16, size: 10, font: B, color: hex('#1f3f66')}); }
      const top = H - M - 34, headH = 16, colW = (W - 2 * M) / 12, dayW = colW * .46, evW = colW - dayW, rowH = (top - headH - M - 16) / 31;
      const fit = (t, f, z, w) => { t = T(t); while (t.length > 1 && f.widthOfTextAtSize(t, z) > w) t = t.slice(0, -1); return t; };
      const wrap = (t, f, z, w) => { const out = []; let cur = ''; for (const word of T(t).replace(/\s+([–-])\s+/g, ' $1 ').split(/\s+/).reduce((a, x) => /^[–-]$/.test(x) && a.length ? (a[a.length - 1] += ' ' + x, a) : (a.push(x), a), [])) { /* le tiret reste en fin de ligne */ const n = cur ? cur + ' ' + word : word; if (f.widthOfTextAtSize(n, z) <= w) cur = n; else { if (cur) out.push(cur); cur = f.widthOfTextAtSize(word, z) <= w ? word : fit(word, f, z, w); } } if (cur) out.push(cur); return out; };
      // texte écrit en entier, sur plusieurs lignes si besoin (taille réduite jusqu'à ce que tout tienne dans la hauteur)
      const bloc = (t, f, zMax, w, h) => { let z = zMax;
        // texte court (« AR ROUEN 1 ») : sur une seule ligne s'il y reste lisible
        let z1 = zMax; while (z1 > 4 && f.widthOfTextAtSize(T(t), z1) > w) z1 -= .2; if (f.widthOfTextAtSize(T(t), z1) <= w) return {z: z1, l: [T(t)]};
        while (z > 3 && T(t).split(/\s+/).some(w2 => f.widthOfTextAtSize(w2, z) > w)) z -= .2;
        let l = wrap(t, f, z, w); while (l.length * z * 1.12 > h - 1 && z > 3) { z -= .2; l = wrap(t, f, z, w); } return {z, l}; };
      for (let m = 0; m < 12; m++) {
        const x0 = M + m * colW, nd = new Date(Y, m + 1, 0).getDate();
        page.drawRectangle({x: x0, y: top - headH, width: colW, height: headH, color: headBg, borderColor: grid, borderWidth: .6});
        const mt = T(MOIS[m]); page.drawText(mt, {x: x0 + (colW - B.widthOfTextAtSize(mt, 7.5)) / 2, y: top - headH + 5, size: 7.5, font: B, color: ink});
        // jours
        const tard = [];
        for (let d = 1; d <= nd; d++) {
          const dt = new Date(Y, m, d), k = iso(dt), y0 = top - headH - d * rowH, wd = dt.getDay(), ev = dayEv[k], fer = F[k], blk = byDay[k];
          if (wd === 0 || wd === 6) { page.drawRectangle({x: x0, y: y0, width: dayW, height: rowH, color: we}); if (!blk) page.drawRectangle({x: x0 + dayW, y: y0, width: evW, height: rowH, color: we}); }
          const fz = Math.min(6.6, rowH * .5);
          ['A', 'B', 'C'].forEach((z, zi) => { if (VAC.some(p => p.zone === z && dt >= p.s && dt < p.e)) page.drawRectangle({x: x0 + .7 + zi * 1.9, y: y0, width: 1.3, height: rowH, color: ZC[z]}); });
          page.drawText(T(`${JOURS[wd]} ${String(d).padStart(2, '0')}`), {x: x0 + 5.8, y: y0 + (rowH - fz) / 2 + 1, size: fz, font: fer || ev || dayRed[k] ? B : R, color: fer || ev || dayRed[k] ? red : ink});
          // hauteur disponible : la case du jour, plus les jours suivants libres (au plus 2) si le texte ne tient pas
          const libre = j => { if (j > nd) return false; const k2 = iso(new Date(Y, m, j)); return !dayEv[k2] && !byDay[k2] && !F[k2]; };
          const ecrire = (t, f, z0, wMax, color) => {
            // la case du jour, puis jusqu'à 2 jours suivants libres si le texte n'y tient pas lisiblement (le lundi, place pour le n° de semaine)
            let n = 0, w1 = wMax, fit1 = bloc(t, f, z0, w1, rowH);
            while (n < 2 && fit1.z < 4 && libre(d + n + 1)) { n++; if (new Date(Y, m, d + n).getDay() === 1) w1 = Math.min(w1, evW - 11); fit1 = bloc(t, f, z0, w1, rowH * (n + 1)); }
            const {z, l} = fit1, lh = z * 1.12, y1 = y0 + rowH - (rowH - Math.min(rowH, l.length * lh)) / 2 - z * .85;
            tard.push(() => l.forEach((ln, i) => page.drawText(ln, {x: x0 + dayW + 2, y: y1 - i * lh, size: z, font: f, color}))); };   // écrit après les cases : peut déborder sur les jours libres suivants
          if (ev && !blk) { let t = label(ev); if (B.widthOfTextAtSize(T(t), 4.4) > evW - 3) t = t.replace(/assembl[ée]e\s+r[ée]gionale/i, 'AR').replace(/assembl[ée]e\s+de\s+circonscription/i, 'AC'); ecrire(t, B, 6, evW - 3, red); }
          else if (!blk) {
            if (fer) ecrire(fer, R, 4.8, evW - (wd === 1 ? 11 : 3), mute);
            if (wd === 1) { const n = String(isoWeek(dt)); page.drawText(n, {x: x0 + colW - 2 - R.widthOfTextAtSize(n, 5.2), y: y0 + (rowH - 5.2) / 2 + 1, size: 5.2, font: R, color: mute}); }
          }
          page.drawLine({start: {x: x0, y: y0}, end: {x: x0 + colW, y: y0}, thickness: .25, color: grid});
        }
        tard.forEach(f => f());
        // blocs des semaines (coupés au changement de mois)
        let d = 1;
        while (d <= nd) {
          const b = byDay[iso(new Date(Y, m, d))]; if (!b) { d++; continue; }
          let e = d; while (e < nd && byDay[iso(new Date(Y, m, e + 1))]?.key === b.key) e++;
          const [bg, fg] = b.pp ? CAL.pp : isPrep(b.r) ? ['#bdd7ee', '#1f3f66'] : CAL[b.r.type] || CAL.autre, yTop = top - headH - (d - 1) * rowH, h = (e - d + 1) * rowH;
          page.drawRectangle({x: x0 + dayW, y: yTop - h, width: evW, height: h, color: hex(bg), borderColor: grid, borderWidth: .5});
          const txt = b.pp ? 'Semaine PP' : label(b.r), extra = b.r.type === 'src' ? [b.r.note, b.r.tache].map(v => String(v || '').trim()).filter(Boolean).join(' · ') : ''; let z = 6.2;
          while (z > 3 && T(txt).split(/\s+/).some(w2 => B.widthOfTextAtSize(w2, z) > evW - 3)) z -= .2;   // le mot le plus long tient sur la largeur
          let lines = wrap(txt, B, z, evW - 3);
          while (lines.length * z * 1.15 > h - 2 && z > 3) { z -= .2; lines = wrap(txt, B, z, evW - 3); }
          lines = lines.slice(0, Math.max(1, Math.floor((h - 2) / (z * 1.15))));
          // visite SRC : raison et nom du SRC (remarque, tâche) en petit sous le nom
          let xl = []; let z2 = Math.min(4.8, z * .85);
          if (b.pp) {
            // « EMR » ou « MÉMORIAL » en rouge gras en face du ou des jours concernés ; « Semaine PP » dans la partie libre du bloc
            const ev2 = b.r.type === 'memorial' ? 'MÉMORIAL' : emrLib(b.r), rows = [];
            for (let dd2 = d; dd2 <= e; dd2++) if (dayRed[iso(new Date(Y, m, dd2))]) rows.push(dd2 - d);
            const zr = Math.min(6, rowH * .5); let zz = zr; while (zz > 3.8 && B.widthOfTextAtSize(T(ev2), zz) > evW - 3) zz -= .2;
            for (const r0 of rows) { const yy = yTop - (r0 + .5) * rowH - zz * .35; page.drawText(T(ev2), {x: x0 + dayW + (evW - B.widthOfTextAtSize(T(ev2), zz)) / 2, y: yy, size: zz, font: B, color: red}); }
            // plus grande plage de lignes libres pour « Semaine PP »
            const n = e - d + 1, used = new Set(rows); let best = [0, -1], cur = null;
            for (let r0 = 0; r0 <= n; r0++) { if (r0 < n && !used.has(r0)) { cur ??= r0; } else if (cur !== null) { if (r0 - cur > best[1] - best[0] + 1) best = [cur, r0 - 1]; cur = null; } }
            if (best[1] >= best[0]) { const hh = (best[1] - best[0] + 1) * rowH, top2 = yTop - best[0] * rowH; let z3 = 6.2, ll = wrap('Semaine PP', B, z3, evW - 3);
              while (ll.length * z3 * 1.15 > hh - 2 && z3 > 3.6) { z3 -= .2; ll = wrap('Semaine PP', B, z3, evW - 3); }
              if (ll.length * z3 * 1.15 <= hh) { const y1 = top2 - hh / 2 + (ll.length * z3 * 1.15) / 2 - z3; ll.forEach((l, jj) => page.drawText(l, {x: x0 + dayW + (evW - B.widthOfTextAtSize(l, z3)) / 2, y: y1 - jj * z3 * 1.15 + 1, size: z3, font: B, color: hex(fg)})); } }
            d = e + 1; continue; }
          if (extra) { const room = () => h - 2 - lines.length * z * 1.15; xl = wrap(extra, R, z2, evW - 3);   // remarque écrite en entier, plus petit si besoin
            while (xl.length * z2 * 1.15 > room() && z2 > 2.8) { z2 -= .2; xl = wrap(extra, R, z2, evW - 3); }
            xl = xl.slice(0, Math.max(0, Math.floor(room() / (z2 * 1.15)))); }
          const totH = lines.length * z * 1.15 + xl.length * z2 * 1.15, yc = yTop - h / 2 + totH / 2 - z;
          lines.forEach((l, j) => page.drawText(l, {x: x0 + dayW + (evW - B.widthOfTextAtSize(l, z)) / 2, y: yc - j * z * 1.15 + 1, size: z, font: B, color: hex(fg)}));
          xl.forEach((l, j) => page.drawText(l, {x: x0 + dayW + (evW - R.widthOfTextAtSize(l, z2)) / 2, y: yc - lines.length * z * 1.15 - j * z2 * 1.15 + 1, size: z2, font: R, color: hex(fg)}));
          d = e + 1;
        }
        page.drawRectangle({x: x0, y: top - headH - 31 * rowH, width: colW, height: 31 * rowH, borderColor: grid, borderWidth: .6});
        page.drawLine({start: {x: x0 + dayW, y: top - headH}, end: {x: x0 + dayW, y: top - headH - nd * rowH}, thickness: .4, color: grid});
      }
      // légende
      let lx = M; const ly = M - 2;
      for (const [k, l] of [['visite', 'Visite'], ['src', 'Visite SRC'], ['vacances', 'Vacances / repos'], ['pp', 'Semaine PP, Mémorial, EMR'], ['formation', 'École des pionniers'], ['prep', 'Préparation'], ['ac', 'AC, AR'], ['autre', 'Autre']]) {
        const [bg, fg] = k === 'prep' ? ['#bdd7ee', '#1f3f66'] : CAL[k]; page.drawRectangle({x: lx, y: ly, width: 10, height: 7, color: hex(bg), borderColor: grid, borderWidth: .4});
        page.drawText(T(l), {x: lx + 13, y: ly + 1, size: 6.2, font: R, color: k === 'ac' ? red : ink}); lx += 18 + R.widthOfTextAtSize(T(l), 6.2) + 10; }
      page.drawRectangle({x: lx, y: ly, width: 10, height: 7, color: we}); page.drawText(T('Week-end'), {x: lx + 13, y: ly + 1, size: 6.2, font: R, color: ink}); lx += 60;
      if (VAC.length) { page.drawText(T('Vacances scolaires :'), {x: lx, y: ly + 1, size: 6.2, font: R, color: ink}); lx += R.widthOfTextAtSize(T('Vacances scolaires :'), 6.2) + 4;
        for (const z of ['A', 'B', 'C']) { page.drawRectangle({x: lx, y: ly - .5, width: 1.6, height: 8, color: ZC[z]}); page.drawText(`zone ${z}`, {x: lx + 4, y: ly + 1, size: 6.2, font: R, color: ink}); lx += 34; } lx += 6; }
      page.drawText(T('Jours en rouge : fériés, Mémorial, EMR, AC, AR · école des pionniers du lundi au samedi · n° de semaine le lundi'), {x: M, y: 5, size: 5.5, font: R, color: mute});
      const pied = T(`Mon Bureau${App.circoPied()} · imprimé le ${api.dateLongue()}`); page.drawText(pied, {x: W - M - R.widthOfTextAtSize(pied, 5.5), y: 5, size: 5.5, font: R, color: mute});
      return new Blob([await doc.save()], {type: 'application/pdf'});
    }

    async function pdf(A) {
      const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
      const doc = await PDFDocument.create(); doc.setTitle('Itinéraire ' + A.titre); doc.setCreator('Mon Bureau');
      const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
      const W = 595.28, H = 841.89, M = 28, page = doc.addPage([W, H]), ink = rgb(.1, .1, .12), mute = rgb(.45, .47, .5), line = rgb(.8, .82, .85);
      const hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
      page.drawText(T('Itinéraire ' + A.titre), {x: M, y: H - M - 14, size: 16, font: B, color: rgb(.12, .25, .4)});
      if (App.circoNom()) page.drawText(T(App.circoNom()), {x: W - M - B.widthOfTextAtSize(T(App.circoNom()), 10), y: H - M - 13, size: 10, font: B, color: mute});
      const cols = [['Sem.', 24], ['Du – au', 58], ['Itinéraire', 200], ['Remarques', 125], ['Vacances', 50], ['S-302', 28], ['jw', 22], ['Cour.', 0]];
      cols[cols.length - 1][1] = W - 2 * M - cols.slice(0, -1).reduce((a, c) => a + c[1], 0);
      const nSep = A.semaines.filter((_, i) => i === 0 || halfOf(weekOf(A, i - 1).s) !== halfOf(weekOf(A, i).s)).length;
      const rh = Math.min(13.5, (H - 2 * M - 50) / (A.semaines.length + 1 + nSep)), fs = Math.min(8, rh * .62);
      let y = H - M - 34, x = M;
      for (const [l, w] of cols) { page.drawText(T(l), {x: x + 2, y: y - rh + 4, size: fs, font: B, color: ink}); x += w; }
      y -= rh; page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: .8, color: ink});
      A.semaines.forEach((r, i) => {
        const w = weekOf(A, i), bg = TYPES[r.type]?.bg || '#ffffff', h = halfOf(w.s);
        if (i === 0 || halfOf(weekOf(A, i - 1).s) !== h) {   // bandeau de séparation entre les cycles
          page.drawRectangle({x: M, y: y - rh, width: W - 2 * M, height: rh, color: rgb(.12, .25, .4)});
          page.drawText(T(`Cycle ${cycleName(A, h)} — ${h === 'A' ? 'septembre à février' : 'mars à août'}`), {x: M + 4, y: y - rh + 4, size: fs, font: B, color: rgb(1, 1, 1)});
          y -= rh;
        }
        if (bg !== '#ffffff') page.drawRectangle({x: M, y: y - rh, width: W - 2 * M, height: rh, color: hex(bg)});
        const vals = [String(w.n), `${dd(w.s)} – ${dd(w.e)}`, r.libelle, r.note, r.zone, r.s302 ? 'X' : '', r.jw ? 'X' : '', r.cour ? 'X' : ''];
        x = M; vals.forEach((v, j) => { let s = T(v); const f = j === 2 && (!isV(r.type) || TXT[r.type]) ? B : R; while (s.length > 1 && f.widthOfTextAtSize(s, fs) > cols[j][1] - 4) s = s.slice(0, -2) + '…'; if (s) page.drawText(s, {x: x + 2, y: y - rh + 4, size: fs, font: f, color: j === 3 ? mute : j === 2 && TXT[r.type] ? hex(TXT[r.type]) : ink}); x += cols[j][1]; });
        y -= rh; page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: .3, color: line});
      });
      page.drawText(T(`Mon Bureau${App.circoPied()} · imprimé le ${api.dateLongue()}`), {x: M, y: 14, size: 7, font: R, color: mute});
      return new Blob([await doc.save()], {type: 'application/pdf'});
    }

    render();
  }
});
