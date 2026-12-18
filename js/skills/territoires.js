'use strict';
/* Population et communes du territoire de chaque assemblée (modules.territoires.zones), lues dans les documents de la circonscription :
   carte des territoires (légende : habitants, km² ; villes repérées sur la carte, attribuées à l'assemblée dont la couleur les entoure)
   et analyse des territoires (habitants, km²). Les principales communes restent modifiables à la main. */
App.terr = (() => {
  const api = App.api;
  const store = () => api.moduleData('territoires', {analyses: {}});
  const K = s => api.norm(String(s || '')).replace(/\b\d{5,6}\b/g, '').replace(/\bsaint\b/g, 'st').replace(/\b(\w+?)s\b/g, '$1').replace(/\s+/g, '');
  const zones = () => (store().zones ??= {});
  const zone = asm => { const Z = zones(), k = K(asm); return Z[k] || Object.values(Z).find(z => K(z.nom) === k) || null; };
  const nombre = s => +String(s || '').replace(/[\s  ]/g, '').replace(',', '.') || 0;
  const fmt = n => Math.round(n).toLocaleString('fr-FR');
  // « 1 proclamateur pour 650 habitants »
  const ratio = (hab, procl) => hab > 0 && procl > 0 ? Math.round(hab / procl) : null;
  const ratioTxt = (hab, procl) => { const r = ratio(hab, procl); return r ? `1 proclamateur pour ${fmt(r)} habitants` : ''; };
  // proclamateurs : étude des proclamateurs de l'assemblée (Circonscription, S-21 validées sinon la liste), sinon le tableau du cycle
  function procl(asm) {
    try { const e = App.circo?.proclEtude?.(asm); if (e?.n) return e; } catch (err) { console.warn(err); }
    const C = api.data.modules.circonscription || {}, cy = [...(C.cycles || [])].sort((a, b) => String(a.code).localeCompare(String(b.code)));
    for (const c of cy.reverse()) { const k = Object.keys(c.valeurs || {}).find(a => K(a) === K(asm)); const v = k ? nombre(c.valeurs[k].procl) : 0; if (v) return {n: v, cycle: c.code, source: 'tableau'}; }
    return null;
  }
  async function lignesPdf(page) {
    const tc = await page.getTextContent(), L = [];
    for (const i of tc.items.filter(i => i.str && i.str.trim()).sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
      let l = L.find(l => Math.abs(l.y - i.transform[5]) < 2); if (!l) L.push(l = {y: i.transform[5], it: []}); l.it.push({t: i.str, x: i.transform[4], w: i.width, h: Math.hypot(i.transform[2], i.transform[3])});
    }
    // une « ligne » = morceau de texte continu : deux blocs sur la même hauteur mais éloignés (carte et légende) sont séparés
    const out = [];
    for (const l of L) { l.it.sort((a, b) => a.x - b.x); let seg = null;
      for (const i of l.it) { if (!seg || i.x - (seg.it.at(-1).x + seg.it.at(-1).w) > 30) out.push(seg = {y: l.y, it: []}); seg.it.push(i); } }
    for (const l of out) l.txt = l.it.map(i => i.t).join(' ').replace(/\s+/g, ' ').trim();
    return out.sort((a, b) => b.y - a.y || a.it[0].x - b.it[0].x);
  }
  const NB = '(\\d{1,3}(?:[\\s\\u00a0\\u202f]\\d{3})*)';
  // une ligne « 12 CHERBOURG 134 800 1 091 » (légende de la carte) ou « CHERBOURG 134 800 13,2 % 1 091 124 … » (analyse)
  function lireLegende(L0) {
    // colonnes de chiffres d'un tableau (habitants, km²…) : rattachées au nom qui les précède sur la même ligne
    const L = []; for (const l of L0) { const p = L.at(-1); if (p && Math.abs(p.y - l.y) < 2 && /^[\d\s\u00a0\u202f,.%]+$/.test(l.txt) && /[A-Z]/.test(p.txt)) { p.txt += ' ' + l.txt; p.it = p.it.concat(l.it); } else L.push({...l}); }
    const out = [];
    for (const l of L) {
      let m = new RegExp(`^(\\d{1,2}) ([A-ZÀ-Ý' -]{3,}?) ${NB} ${NB}$`).exec(l.txt);
      if (m) { out.push({num: +m[1], nom: m[2].trim(), habitants: nombre(m[3]), km2: nombre(m[4]), x: l.it[0].x, y: l.y, h: l.it[0].h}); continue; }
      m = new RegExp(`^([A-ZÀ-Ý][A-ZÀ-Ý' -]{2,}?) ${NB} [\\d,]+ % (\\d{1,3}(?:[\\s\\u00a0\\u202f]\\d{3})?) \\d+ (?:urbain|mixte|rural)\\b`).exec(l.txt);
      if (m && !/^total|^moyenne/i.test(m[1])) out.push({nom: m[1].trim(), habitants: nombre(m[2]), km2: nombre(m[3])});
    }
    return out;
  }
  // noms des assemblées connues (Circonscription, annuaire) pour lire un tableau quelconque « assemblée … habitants »
  const nomsAsm = () => [...new Set([...(api.data.modules.circonscription?.assemblees || []), ...api.data.persons.map(p => p.assemblee).filter(Boolean)])].filter(a => !/^groupe\b/i.test(a));
  function lignesPopulation(textes) {
    const noms = nomsAsm().map(n => ({n, k: api.norm(n).replace(/\bsaint\b/g, 'st')})).sort((a, b) => b.k.length - a.k.length), out = [];
    for (const t of textes) {
      const nt = api.norm(t).replace(/\bsaint\b/g, 'st'), a = noms.find(x => nt.startsWith(x.k + ' ') || nt === x.k); if (!a) continue;
      const reste = t.slice(t.length - (t.length - a.n.length)).replace(/^[^\d]*/, ''), m = new RegExp(NB).exec(reste);
      const v = m ? nombre(m[1]) : 0; if (v >= 500) out.push({nom: a.n, habitants: v});
    }
    return out;
  }
  async function lireTableur(blob, name) {
    let rows = [];
    if (/\.csv$/i.test(name || '')) rows = (await blob.text()).split(/\r?\n/).map(l => l.split(/[;\t]|,(?=\D)/));
    else for (const sh of await App.files.readXlsx(blob)) rows = rows.concat(sh.rows);
    const out = [], H = rows.findIndex(r => r.some(c => /assembl/i.test(String(c ?? ''))) && r.some(c => /habitant|population/i.test(String(c ?? ''))));
    if (H >= 0) { const h = rows[H].map(c => api.norm(String(c ?? ''))), cA = h.findIndex(c => /assembl/.test(c)), cP = h.findIndex(c => /habitant|population/.test(c)), cK = h.findIndex(c => /km|superficie|surface/.test(c));
      for (const r of rows.slice(H + 1)) { const nom = String(r[cA] ?? '').trim(), v = nombre(r[cP]); if (nom && v >= 500 && !/^total|^moyenne/i.test(nom)) out.push({nom, habitants: v, km2: cK >= 0 ? nombre(r[cK]) : 0}); } }
    return out.length ? out : lignesPopulation(rows.map(r => r.map(c => String(c ?? '').trim()).filter(Boolean).join(' ')));
  }
  async function lireDoc(blob, name) {
    if (/\.(xlsx|xlsm|xls|csv)$/i.test(name || '') || /sheet|excel|csv/.test(blob.type || '')) return {leg: await lireTableur(blob, name), villes: {}};
    const pdf = await App.files.openPdf(blob), page = await pdf.getPage(1), L = await lignesPdf(page), villes = {};
    let leg = lireLegende(L); if (!leg.length) leg = lignesPopulation(L.map(l => l.txt));
    if (leg.some(r => r.num)) {
      // carte : couleur de la case de légende de chaque assemblée, puis couleur autour de chaque ville
      const vp = page.getViewport({scale: 2}), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
      const g = cv.getContext('2d', {willReadFrequently: true}); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      await page.render({canvasContext: g, viewport: vp}).promise;
      const px = (x, y) => { const [cx, cy] = vp.convertToViewportPoint(x, y); const d = g.getImageData(Math.round(cx), Math.round(cy), 1, 1).data; return [d[0], d[1], d[2]]; };
      const clair = c => c[0] > 245 && c[1] > 245 && c[2] > 245, sombre = c => c[0] + c[1] + c[2] < 240;
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      // case de couleur à gauche du numéro : la couleur la plus fréquente (les bords adoucis sont ignorés)
      const legC = leg.filter(r => r.num).map(r => { const n = {};
        for (let dx = 5; dx <= 20; dx++) { const c = px(r.x - dx, r.y + r.h * .35); if (!clair(c) && !sombre(c)) n[c.join()] = (n[c.join()] || 0) + 1; }
        const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; return best && best[1] >= 3 ? {...r, c: best[0].split(',').map(Number)} : null; }).filter(Boolean);
      const yLeg = Math.min(...leg.filter(r => r.num).map(r => r.y)) - 20, xLeg = Math.min(...leg.filter(r => r.num).map(r => r.x)) - 30;
      for (const l of L) {
        // libellés de villes : mots en minuscules accentuées, hors légende, titres et notes
        const groupes = []; for (const it of l.it) { const gpe = groupes.at(-1); if (gpe && it.x - gpe.x2 < 6) { gpe.t += ' ' + it.t; gpe.x2 = it.x + it.w; } else groupes.push({t: it.t, x: it.x, x2: it.x + it.w}); }
        for (const gp of groupes) {
          const t = gp.t.replace(/\s+/g, ' ').trim();
          if (!/^[A-ZÀ-Ý][a-zà-ÿ'’-]/.test(t) || t.split(' ').length > 4 || /[:·()\d]/.test(t) || (gp.x >= xLeg && l.y <= yLeg + 40 && l.y >= Math.min(...leg.map(r => r.y || 0)) - 5)) continue;
          if (/^(Carte|Encart|Limites|Points|Mon Bureau|Assembl|Habitants|Circonscription|Les |Caen :)/.test(t)) continue;
          // couleurs autour du point de la ville (à gauche du nom) : la plus fréquente parmi celles de la légende
          const votes = {};
          for (const [dx, dy] of [[-4, 7], [-4, -5], [-10, 1], [2, 8], [2, -6], [-12, 7], [-12, -5], [8, 9]]) {
            const c = px(gp.x + dx, l.y + dy); if (clair(c) || sombre(c)) continue;
            const best = legC.map(r => ({r, d: dist(r.c, c)})).sort((a, b) => a.d - b.d)[0]; if (best && best.d < 40) votes[best.r.nom] = (votes[best.r.nom] || 0) + 1; }
          const gagnant = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
          if (gagnant) (villes[gagnant[0]] ??= []).includes(t) || villes[gagnant[0]].push(t);
        }
      }
    }
    return {leg, villes};
  }
  // lit tous les documents de la circonscription (Territoires S-13) et remplit les zones ; les communes saisies à la main sont gardées
  /* Document « communes par assemblée » : tableau (Assemblée | Commune | Population) ou liste par assemblée
     (le nom de l'assemblée en titre, puis ses communes, une par ligne ou séparées par des virgules, avec leur population s'il y en a une).
     Les principales communes = les plus peuplées (ou, sans population, les premières de la liste). */
  const MAXC = 8;
  function asmDe(t) {
    const noms = nomsAsm().map(n => ({n, k: K(n)})).sort((a, b) => b.k.length - a.k.length), kt = K(t);
    return noms.find(x => kt === x.k) || null;
  }
  const commune = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); const m = new RegExp(`^(.+?)\\s*[:(–-]?\\s*${NB}\\s*(?:hab\\.?|habitants)?\\)?$`, 'i').exec(t);
    return m && nombre(m[2]) >= 20 && !/^\d/.test(m[1]) ? {nom: m[1].replace(/[\s:(–-]+$/, '').trim(), pop: nombre(m[2])} : t && !/^\d+$/.test(t) ? {nom: t.replace(/^[•●\-–*]\s*/, ''), pop: 0} : null; };
  async function lireCommunes(blob, name) {
    const out = {}, add = (asm, c) => { if (!c?.nom || c.nom.length < 2 || /^(commune|communes|total|population|habitants|assembl)/i.test(c.nom)) return; (out[asm] ??= []).some(x => K(x.nom) === K(c.nom)) || out[asm].push(c); };
    let lignes = [];
    if (/\.(xlsx|xlsm|xls|csv)$/i.test(name || '') || /sheet|excel|csv/.test(blob.type || '')) {
      let sheets = /\.csv$/i.test(name || '') ? [{name: '', rows: (await blob.text()).split(/\r?\n/).map(l => l.split(/[;\t]/))}] : await App.files.readXlsx(blob);
      for (const sh of sheets) {
        const H = sh.rows.findIndex(r => r.some(c => /assembl/i.test(String(c ?? ''))) && r.some(c => /commune|ville|localit/i.test(String(c ?? ''))));
        if (H >= 0) { const h = sh.rows[H].map(c => api.norm(String(c ?? ''))), cA = h.findIndex(c => /assembl/.test(c)), cC = h.findIndex(c => /commune|ville|localit/.test(c)), cP = h.findIndex(c => /habitant|population|pop/.test(c));
          let cur = ''; for (const r of sh.rows.slice(H + 1)) { const a = String(r[cA] ?? '').trim() || cur; cur = a; const ad = asmDe(a); if (ad && r[cC]) add(ad.n, {nom: String(r[cC]).trim(), pop: cP >= 0 ? nombre(r[cP]) : 0}); }
          continue; }
        const asmSh = asmDe(sh.name);   // un onglet par assemblée
        if (asmSh) { for (const r of sh.rows) { const c = commune(r.map(x => String(x ?? '').trim()).filter(Boolean).join(' ')); if (c) add(asmSh.n, c); } continue; }
        lignes = lignes.concat(sh.rows.map(r => r.map(x => String(x ?? '').trim()).filter(Boolean)));
      }
    } else {
      const pdf = await App.files.openPdf(blob);
      // morceaux d'une même ligne (nom de la commune et population en colonnes) réunis
      for (let i = 1; i <= pdf.numPages; i++) { let prev = null;
        for (const l of await lignesPdf(await pdf.getPage(i))) { const cells = l.it.map(x => x.t.trim()).filter(Boolean);
          if (prev && Math.abs(prev.y - l.y) < 2) prev.cells.push(...cells); else { prev = {y: l.y, cells}; lignes.push(prev.cells); } } }
    }
    // liste continue : un titre d'assemblée, puis ses communes ; ou une ligne « ASSEMBLÉE  Commune  population »
    let cur = null;
    for (const cells of lignes) {
      const t = cells.join(' ').replace(/\s+/g, ' ').trim(); if (!t) continue;
      const a = asmDe(t.replace(/\s*[:(].*$/, '')) || asmDe(t);
      if (a) { cur = a.n; const reste = t.replace(/^[^:]*:\s*/, ''); if (reste !== t) for (const x of reste.split(/[,;]/)) add(cur, commune(x)); continue; }
      // « ASSEMBLÉE  Commune  population » ; mais « Saint-Lô  19 000 » sous un titre est une commune qui porte le nom de l'assemblée
      const a0 = cells.length > 1 && !/^[\d\s\u00a0\u202f.,]+$/.test(cells.slice(1).join(' ')) && asmDe(cells[0]); if (a0) { cur = a0.n; add(cur, commune(cells.slice(1).join(' '))); continue; }
      if (!cur) continue;
      if (/,|;/.test(t) && !new RegExp(`${NB}$`).test(t.split(/[,;]/)[0])) { for (const x of t.split(/[,;]/)) add(cur, commune(x)); }
      else add(cur, commune(t));
    }
    return out;
  }
  async function lireDocuments() {
    // un document « population » passe en dernier : ses chiffres l'emportent sur ceux de la carte ou de l'analyse
    const pop = d => /popul|habitant/i.test(`${d.titre || ''} ${d.name || ''}`), com = d => /commune/i.test(`${d.titre || ''} ${d.name || ''}`);
    const docs = api.docs.list({module: 'territoires', kind: 'circo-doc'}).filter(d => /pdf|sheet|excel|csv/.test(d.type || '') || /\.(pdf|xlsx|xlsm|csv)$/i.test(d.name || '')).sort((a, b) => pop(a) - pop(b));
    const Z = zones(); let n = 0;
    const zoneDe = nom => { const k = K(nom); return Z[k] ??= Object.values(Z).find(z => K(z.nom) === k) || {nom, communes: []}; };
    for (const d of docs.filter(d => !com(d))) {
      const b = await api.docs.blob(d.id); if (!b) continue;
      let r; try { r = await lireDoc(b, d.name); } catch (e) { console.warn(e); continue; }
      for (const l of r.leg) { const z = zoneDe(l.nom);
        if (l.habitants && !z.habManuel) { z.habitants = l.habitants; z.source = d.titre || d.name; } if (l.km2 && !z.kmManuel) z.km2 = l.km2; z.lu = new Date().toISOString(); n++;
        if (!z.communesManuel && !z.communesDoc && r.villes[l.nom]) z.communes = [...new Set([...(z.communes || []), ...r.villes[l.nom]])]; }
    }
    // communes par assemblée : elles remplacent les villes repérées sur la carte (pas vos corrections)
    for (const d of docs.filter(com)) {
      const b = await api.docs.blob(d.id); if (!b) continue;
      let C; try { C = await lireCommunes(b, d.name); } catch (e) { console.warn(e); continue; }
      for (const [asm, L] of Object.entries(C)) { const z = zoneDe(asm), avecPop = L.some(c => c.pop);
        const tri = avecPop ? [...L].sort((a, b) => b.pop - a.pop) : L;
        z.nbCommunes = L.length; z.communesDoc = d.titre || d.name; z.communesToutes = tri.map(c => c.nom);
        if (!z.communesManuel) z.communes = tri.slice(0, MAXC).map(c => c.nom);
        if (avecPop && !z.habManuel && !z.source?.match(/popul/i) && !z.habitants) z.habitants = L.reduce((t, c) => t + c.pop, 0);
        n++; }
    }
    remplirFiches(); api.save(); return n;
  }
  /* Fiches d'assemblée (Circonscription) : « Communes parcourues » et « Population » complétées d'après le territoire.
     Une valeur tapée à la main dans la fiche n'est jamais remplacée (seule une valeur mise par l'application est mise à jour). */
  function remplirFiches() {
    const S = api.data.modules.circonscription; if (!S?.assemblees) return 0;
    S.fiches ??= {}; const auto = S.fichesAuto ??= {}; let n = 0;
    for (const asm of S.assemblees) {
      const z = zone(asm); if (!z) continue;
      const f = S.fiches[asm] ??= {}, a = auto[asm] ??= {};
      const L = z.communesToutes?.length ? z.communesToutes : z.communes || [];
      const vals = {communes: L.length ? L.join(', ') : '', population: z.habitants ? `${fmt(z.habitants)} habitants` : ''};
      for (const [k, v] of Object.entries(vals)) {
        const cur = String(f[k] ?? '').trim();
        if (v && (!cur || cur === '-' || cur === a[k]) && cur !== v) { f[k] = v; a[k] = v; n++; }
      }
    }
    return n;
  }
  return {remplirFiches, zone, zones, K, ratio, ratioTxt, procl, fmt, lireDocuments, lireDoc, lireCommunes};
})();

/* Territoires S-13 : analyse automatique des relevés d'attribution de territoire (procédure de Pierre, voir js/s13.js).
   Le PDF importé est gardé chiffré (documents de l'assemblée, type « s13 ») ; les résultats sont dans modules.territoires. */
App.registerSkill({
  id: 'territoires', name: 'Territoires S-13', icon: '🗺️', group: 'metier', order: 13, version: '1.0', dans: 'circonscription',   // onglet de Circonscription
  description: 'Analyse automatique des formulaires S-13 : ancienneté des territoires en 6 catégories.',
  mount(el, api) {
    // ouvert seul (ancien lien #/territoires) : on passe par l'onglet de Circonscription
    if (!el.closest('.dans-circo')) { api.navigate('#/circonscription/territoires'); return; }
    const S13 = App.s13, CATS = S13.CATS;
    const store = () => api.moduleData('territoires', {analyses: {}});
    const circ = () => api.moduleData('circonscription', {cycles: [], assemblees: [], fiches: {}});
    // même assemblée écrite autrement : « CARENTAN », « Carentan (140137) », « SAINT LÖ », « Saint-Lô (500066) »
    const ckey = s => api.norm(s).replace(/\b\d{5,6}\b/g, '').replace(/\bst\b/g, 'saint').replace(/\s+/g, '');
    // analyses enregistrées sous deux écritures de la même assemblée : regroupées sous un seul nom
    { const A = store().analyses, noms = new Map();
      for (const a of [...(circ().assemblees || []), ...Object.keys(A)]) if (!noms.has(ckey(a))) noms.set(ckey(a), a);
      let fus = false;
      for (const k of Object.keys(A)) { const c = noms.get(ckey(k)); if (c && c !== k) { A[c] = [...(A[c] || []), ...A[k]].sort((x, y) => String(y.date || '').localeCompare(String(x.date || ''))).slice(0, 6); delete A[k]; fus = true; } }
      if (fus) api.save(); }
    const asmList = () => { const m = new Map(); for (const a of [...(circ().assemblees || []), ...Object.keys(store().analyses), ...api.data.persons.map(p => p.assemblee).filter(Boolean)]) if (!/^groupe\b/i.test(a) && !m.has(ckey(a))) m.set(ckey(a), a); return [...m.values()].sort((a, b) => a.localeCompare(b, 'fr')); };
    const fr = iso => iso ? new Date(iso + (iso.length === 10 ? 'T00:00' : '')).toLocaleDateString('fr-FR') : '—';
    const pc = (a, b) => b ? Math.round(a / b * 100) + ' %' : '';
    const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    const lastCycle = () => [...(circ().cycles || [])].sort((a, b) => a.code.localeCompare(b.code)).at(-1);
    let state = {asm: null, filter: null, q: ''};

    // Résultat partiel (seulement le total et les « plus de 12 mois ») : les autres catégories sont regroupées
    const REC = {k: 'rec', l: 'moins de 12 mois', e: '🔹', c: '#5b86b8'};
    const catsOf = r => r.partiel ? [REC, CATS.find(c => c.k === 'p12')] : CATS;
    const val = (r, k) => k === 'rec' ? r.total - (r.counts.p12 || 0) : r.counts[k] ?? null;
    const bar = r => { const tot = r.total || 1;
      return `<div style="display:flex;height:16px;border-radius:5px;overflow:hidden;border:1px solid var(--line,#ddd)">${catsOf(r).map(c => val(r, c.k) ? `<div title="${c.l} : ${val(r, c.k)}" style="width:${val(r, c.k) / tot * 100}%;background:${c.c}"></div>` : '').join('')}</div>`; };

    function home() {
      const A = store().analyses, list = asmList();
      el.innerHTML = `<div class="page-head"><div><h1>🗺️ Territoires S-13</h1><p>Importez le relevé S-13 d’une assemblée (PDF) : chaque territoire est classé selon sa date la plus récente.</p></div>
        <div class="row"><select id="tAsm"><option value="">Assemblée…</option>${list.map(a => `<option>${api.esc(a)}</option>`).join('')}</select>
        <button class="btn primary" id="tImp">Importer un S-13 (PDF)</button><button class="btn" id="tMan" title="S-13 remplis à la main : tapez directement le résultat de l’analyse (nombre de territoires par catégorie)">✍️ Saisir le résultat</button></div></div>
        <div class="card"><div class="table-wrap"><table class="list"><thead><tr><th>Assemblée</th><th>Analyse du</th><th style="text-align:right">Territoires</th>${CATS.map(c => `<th style="text-align:right" title="${c.l}">${c.e}</th>`).join('')}<th style="text-align:right">⚫ %</th><th style="min-width:140px"></th><th style="text-align:right" title="Population du territoire (carte ou analyse des territoires)">Habitants</th><th style="text-align:right" title="Habitants du territoire ÷ proclamateurs du dernier cycle">1 procl. pour</th></tr></thead><tbody>
        ${list.map(a => { const r = (A[a] || [])[0], z = App.terr.zone(a), pr = App.terr.procl(a), rt = z && pr ? App.terr.ratio(z.habitants, pr.n) : null;
          const popTd = `<td style="text-align:right">${z?.habitants ? App.terr.fmt(z.habitants) : '<span class="muted">—</span>'}</td><td style="text-align:right;white-space:nowrap" title="${pr ? `${pr.n} proclamateurs (cycle ${api.esc(pr.cycle)})` : 'Proclamateurs du dernier cycle inconnus'}">${rt ? `<strong>${App.terr.fmt(rt)}</strong> hab.` : '<span class="muted">—</span>'}</td>`;
          return `<tr data-open="${api.esc(a)}" style="cursor:pointer"><td><strong>${api.esc(a)}</strong></td>${r ? `<td>${fr(r.date)}</td><td style="text-align:right">${r.total}</td>${CATS.map(c => `<td style="text-align:right">${r.counts[c.k] ?? '<span class="muted">—</span>'}</td>`).join('')}<td style="text-align:right"><strong>${pc(r.counts.p12, r.total)}</strong></td><td>${bar(r)}</td>`
            : `<td colspan="${CATS.length + 4}" class="muted small">Pas encore analysé</td>`}${popTd}</tr>`; }).join('') || `<tr><td colspan="${CATS.length + 7}" class="muted">Aucune assemblée : importez d’abord les listes dans l’annuaire ou la circonscription.</td></tr>`}
        </tbody></table></div>
        <p class="small muted" style="margin:8px 0 0">Catégories : ${CATS.map(c => `${c.e} ${c.l}`).join(' · ')} (sans date : ⚫). « 1 procl. pour » : habitants du territoire divisés par le nombre de proclamateurs du dernier cycle.</p></div>
        <div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Population et principales communes du territoire</strong>
          <button class="btn" id="tPop" title="Lit la carte et l’analyse des territoires ajoutées ci-dessous">↻ Lire la carte et l’analyse</button></div>
          <p class="small muted" style="margin:6px 0">Communes : document dont le nom contient « communes » (les plus peuplées, 8 au plus), sinon villes de la carte. Population lue dans les documents ci-dessous (un document dont le nom contient « population » l’emporte : PDF, Excel ou CSV avec une colonne Assemblée et une colonne Habitants) ; proclamateurs : analyse des assemblées (étude des proclamateurs du dernier cycle, S-21 validées) ; principales communes : villes de la carte situées dans le territoire de l’assemblée. Tout reste modifiable (communes séparées par des virgules).</p>
          <div class="table-wrap"><table class="list zebra"><thead><tr><th>Assemblée</th><th style="text-align:right">Habitants</th><th style="text-align:right">km²</th><th>Principales communes</th><th style="text-align:right">1 proclamateur pour</th></tr></thead><tbody>
          ${list.map(a => { const z = App.terr.zone(a) || {}, pr = App.terr.procl(a), rt = pr ? App.terr.ratio(z.habitants, pr.n) : null;
            return `<tr data-z="${api.esc(a)}"><td><strong>${api.esc(a)}</strong></td><td style="text-align:right"><input type="text" inputmode="numeric" data-zk="habitants" value="${z.habitants ? App.terr.fmt(z.habitants) : ''}" style="width:90px;text-align:right"></td>
              <td style="text-align:right"><input type="text" inputmode="numeric" data-zk="km2" value="${z.km2 ? App.terr.fmt(z.km2) : ''}" style="width:70px;text-align:right"></td>
              <td><input type="text" data-zk="communes" value="${api.esc((z.communes || []).join(', '))}" placeholder="ex. Vire Normandie, Souleuvre-en-Bocage" style="min-width:260px;width:100%">${z.nbCommunes ? `<div class="small muted">${z.nbCommunes} communes dans « ${api.esc(z.communesDoc || '')} » : les ${Math.min(8, z.nbCommunes)} principales</div>` : ''}</td>
              <td style="text-align:right;white-space:nowrap">${rt ? `<strong>${App.terr.fmt(rt)}</strong> habitants<div class="small muted" title="${pr.source === 'S-21' ? 'S-21 validées dans l’étude des proclamateurs' : pr.source === 'liste' ? 'proclamateurs de la liste (aucune S-21 pointée)' : 'tableau du cycle'}">${pr.n} procl. · ${pr.source === 'tableau' ? 'cycle' : 'analyse'} ${api.esc(pr.cycle)}</div>` : '<span class="muted small">—</span>'}${z.source ? `<div class="small muted">pop. : ${api.esc(z.source)}</div>` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>
        <div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Documents de la circonscription</strong>
          <button class="btn" id="tDocAdd">+ Ajouter un document (PDF, image)…</button></div>
          ${cdocs().length ? `<div class="table-wrap" style="margin-top:8px"><table class="list"><tbody>${cdocs().map(d => `<tr data-cd="${d.id}"><td style="width:28px;font-size:1.2rem">${/image/.test(d.type) ? '🖼️' : '🗺️'}</td>
            <td><input type="text" data-ct value="${api.esc(d.titre || d.name)}" style="font-weight:600;min-width:240px"><div class="small muted">${api.esc(d.name)} · ajouté le ${fr(String(d.date).slice(0, 10))}</div></td>
            <td style="white-space:nowrap;text-align:right"><button class="btn primary" data-cv>Afficher</button> <button class="btn ghost" data-cdl title="Télécharger">⬇</button> <button class="btn ghost" data-cx title="Retirer">🗑</button></td></tr>`).join('')}</tbody></table></div>`
            : '<p class="small muted" style="margin:6px 0 0">Carte des territoires, analyse de la circonscription… Ajoutez-les ici pour les afficher à tout moment, même hors connexion. Ils sont chiffrés dans l’application et restent avec cette circonscription.</p>'}</div>`;
      api.$('#tPop', el).addEventListener('click', async e => { e.target.disabled = true; e.target.textContent = 'Lecture…';
        try { const n = await App.terr.lireDocuments(); api.toast(n ? `Population et communes lues pour ${n} assemblées` : 'Aucune carte ni analyse des territoires lisible dans les documents ci-dessous.', n ? undefined : 'error'); }
        catch (err) { api.toast('Lecture impossible : ' + err.message, 'error'); } home(); });
      for (const tr of api.$$('[data-z]', el)) for (const i of api.$$('[data-zk]', tr)) i.addEventListener('change', () => {
        const Z = App.terr.zones(), k = App.terr.K(tr.dataset.z), z = App.terr.zone(tr.dataset.z) || (Z[k] = {nom: tr.dataset.z, communes: []});
        if (i.dataset.zk === 'communes') { z.communes = i.value.split(/[,;]+/).map(x => x.trim()).filter(Boolean); z.communesManuel = true; }
        else { z[i.dataset.zk] = +i.value.replace(/[^\d]/g, '') || 0; z[i.dataset.zk === 'km2' ? 'kmManuel' : 'habManuel'] = !!z[i.dataset.zk]; if (i.dataset.zk === 'habitants') z.source = 'saisie'; }
        if (i.dataset.zk === 'communes') z.communesToutes = null;
        App.terr.remplirFiches(); api.save(); home(); });
      api.$('#tDocAdd', el).addEventListener('click', async () => {
        const file = await api.pickFile('.pdf,application/pdf,image/*,.xlsx,.xls,.xlsm,.csv'); if (!file) return;
        await api.docs.add(file, {module: 'territoires', kind: 'circo-doc', titre: file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')});
        api.save(); home(); api.toast('Document ajouté : vous pouvez supprimer le fichier de votre ordinateur si vous le souhaitez.');
        try { if (await App.terr.lireDocuments()) { home(); api.toast('Population et communes du territoire lues dans le document.'); } } catch (e) { console.warn(e); } });
      for (const tr of api.$$('[data-cd]', el)) { const d = cdocs().find(x => x.id === tr.dataset.cd);
        api.$('[data-ct]', tr).onchange = e => { api.data.docs[d.id].titre = e.target.value.trim() || d.name; api.save(); };
        api.$('[data-cv]', tr).onclick = async () => { if (/pdf|image/.test(d.type || '') || /\.pdf$/i.test(d.name)) return voir(d); const b = await api.docs.blob(d.id); if (b) api.download(d.name, b); };
        api.$('[data-cdl]', tr).onclick = async () => { const b = await api.docs.blob(d.id); if (b) api.download(d.name, b); else api.toast('Document pas encore reçu sur cet appareil.', 'error'); };
        api.$('[data-cx]', tr).onclick = async () => { if (!await api.confirm('Retirer', `Retirer « ${d.titre || d.name} » ?`, 'Retirer', true)) return; await api.docs.remove(d.id); home(); }; }
      api.$('#tImp', el).addEventListener('click', () => { const a = api.$('#tAsm', el).value; if (!a) return api.toast('Choisissez d’abord l’assemblée', 'error'); importS13(a); });
      api.$('#tMan', el).addEventListener('click', () => { const a = api.$('#tAsm', el).value; if (!a) return api.toast('Choisissez d’abord l’assemblée', 'error'); saisie(a); });
      for (const tr of api.$$('[data-open]', el)) tr.addEventListener('click', () => { const a = tr.dataset.open; if (!(A[a] || []).length) return importS13(a); state = {asm: a, filter: null, q: ''}; view(); });
    }

    const cdocs = () => api.docs.list({module: 'territoires', kind: 'circo-doc'});
    // Visionneuse : pages du PDF dessinées dans l'application (zoom), ou image
    async function voir(d) {
      const b = await api.docs.blob(d.id); if (!b) return api.toast('Document pas encore reçu sur cet appareil : synchronisez puis réessayez.', 'error');
      let zoom = 1, url = URL.createObjectURL(b);
      await api.modal({title: d.titre || d.name, wide: true, body: `<div class="stack" style="gap:8px">
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" data-z="-">－</button><span id="vZ" class="small" style="min-width:48px;text-align:center">100 %</span><button class="btn" data-z="+">＋</button><button class="btn" data-z="w">Ajuster</button>
          <span style="flex:1"></span><button class="btn" id="vTab">Ouvrir dans un onglet</button></div>
        <div id="vBox" style="max-height:72vh;overflow:auto;background:#e9ecef;border-radius:8px;padding:8px;text-align:center"><p class="small muted">Chargement…</p></div></div>`,
        actions: [{label: 'Fermer', value: null}],
        onMount: async box => {
          const vb = api.$('#vBox', box), pages = [];
          api.$('#vTab', box).onclick = () => window.open(url, '_blank');
          const apply = () => { api.$('#vZ', box).textContent = Math.round(zoom * 100) + ' %'; for (const c of vb.querySelectorAll('canvas,img')) c.style.width = (zoom * (vb.clientWidth - 24)) + 'px'; };
          box.querySelectorAll('[data-z]').forEach(x => x.onclick = () => { zoom = x.dataset.z === 'w' ? 1 : Math.min(4, Math.max(.5, zoom * (x.dataset.z === '+' ? 1.25 : .8))); apply(); });
          if (/image/.test(d.type)) { vb.innerHTML = `<img src="${url}" style="background:#fff">`; apply(); return; }
          try {
            const pdf = await App.files.openPdf(b); vb.innerHTML = '';
            for (let i = 1; i <= pdf.numPages; i++) {
              const pg = await pdf.getPage(i), vp1 = pg.getViewport({scale: 1}), sc = Math.min(3, 2400 / vp1.width), vp = pg.getViewport({scale: sc});
              const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; cv.style.cssText = 'display:block;margin:0 auto 10px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.2)';
              vb.appendChild(cv); await pg.render({canvasContext: cv.getContext('2d'), viewport: vp}).promise; pages.push(cv); apply();
            }
          } catch (e) { console.error(e); vb.innerHTML = '<p class="small">Affichage impossible ici : utilisez « Ouvrir dans un onglet ».</p>'; }
        }});
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    async function importS13(asm) {
      const file = await api.pickFile('.pdf,application/pdf'); if (!file) return;
      if (!/\.pdf$/i.test(file.name)) return api.toast('Choisissez le S-13 au format PDF.', 'error');
      api.toast('Analyse du S-13 en cours…');
      let res;
      try { const lay = await App.files.readLayout(file); res = S13.analyse(lay, today());
        // le S-13 porte sa date d'impression : l'âge des territoires est calculé à cette date (formulaire d'un cycle passé)
        if (res.imprime && res.imprime < S13Iso(today())) res = S13.analyse(lay, new Date(res.imprime + 'T00:00')); }
      catch (e) { return api.toast('Lecture impossible : ' + e.message, 'error'); }
      if (!res.total) return api.toast('Aucun territoire reconnu : le PDF est peut-être scanné (image). Envoyez-le pour adapter la lecture.', 'error');
      const old = api.docs.list({asm, kind: 's13'}), docId = await api.docs.add(file, {asm, kind: 's13'});
      for (const d of old) await api.docs.remove(d.id);
      const A = store().analyses; (A[asm] ??= []).unshift({id: api.uid(), docId, docName: file.name, imported: new Date().toISOString(), ...res});
      A[asm].sort((x, y) => String(y.date || '').localeCompare(String(x.date || ''))); A[asm] = A[asm].slice(0, 8); api.save(); try { App.circo?.syncS13?.(); } catch (e) { console.warn(e); }
      state = {asm, filter: null, q: ''}; view();
      api.toast(`${res.pages} pages · ${res.total} territoires analysés`);
    }

    /* Résultat saisi à la main (S-13 remplis à la main, analysés sur papier) : nombre de territoires par catégorie.
       Aucune liste de territoires : seuls les totaux sont gardés (report dans le cycle, PDF, évolution). */
    async function saisie(asm) {
      const H = store().analyses[asm] || [], r0 = H[0], c0 = r0?.counts || {}, part0 = !!r0?.partiel;
      const res = await api.modal({title: `✍️ Résultat de l’analyse S-13 — ${asm}`,
        body: `<div class="stack" style="gap:10px">
          <div class="row" style="gap:16px;flex-wrap:wrap">
            <label><input type="radio" name="rMode" value="detail" ${part0 ? '' : 'checked'}> Détail par catégorie (6 cases)</label>
            <label><input type="radio" name="rMode" value="partiel" ${part0 ? 'checked' : ''}> Seulement le total et les non parcourus depuis plus d’un an</label></div>
          <label class="field"><span>Date de l’analyse</span><input type="date" id="rDate" value="${S13Iso(today())}" style="max-width:180px"></label>
          <div id="rDetail" class="stack" style="gap:8px">
            <p class="small muted" style="margin:0">Tapez le nombre de territoires de chaque catégorie, selon la date la plus récente de chaque territoire. Le total se calcule tout seul.</p>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px">
            ${CATS.map(c => `<label class="field" style="margin:0"><span><span style="color:${c.c}">${c.e}</span> ${c.l}</span><input type="number" min="0" step="1" inputmode="numeric" data-k="${c.k}" value="${part0 ? '' : c0[c.k] ?? ''}" placeholder="0"></label>`).join('')}
            </div>
            <div style="font-size:1.05rem">Total : <strong id="rTot">0</strong> territoires</div></div>
          <div id="rPart" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px">
            <label class="field" style="margin:0"><span>Nombre total de territoires</span><input type="number" min="1" step="1" inputmode="numeric" id="rTotal" value="${r0?.total ?? ''}"></label>
            <label class="field" style="margin:0"><span>⚫ Non parcourus depuis plus d’un an</span><input type="number" min="0" step="1" inputmode="numeric" id="rP12" value="${c0.p12 ?? ''}"></label></div></div>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Enregistrer', kind: 'primary', onClick: b => {
          const date = api.$('#rDate', b).value || S13Iso(today()), num = x => Math.max(0, Math.round(+x.value || 0));
          if (date > S13Iso(today())) { api.toast('La date de l’analyse est dans le futur', 'error'); return false; }
          if (api.$('input[name=rMode]:checked', b).value === 'partiel') {
            const total = num(api.$('#rTotal', b)), p12 = num(api.$('#rP12', b));
            if (!total) { api.toast('Indiquez le nombre total de territoires', 'error'); return false; }
            if (p12 > total) { api.toast('Les non parcourus ne peuvent pas dépasser le total', 'error'); return false; }
            return {partiel: true, counts: Object.fromEntries(CATS.map(c => [c.k, c.k === 'p12' ? p12 : null])), total, date};
          }
          const counts = Object.fromEntries(CATS.map(c => [c.k, num(api.$(`[data-k=${c.k}]`, b))]));
          const total = Object.values(counts).reduce((a, x) => a + x, 0);
          if (!total) { api.toast('Indiquez au moins un territoire', 'error'); return false; }
          return {partiel: false, counts, total, date}; }}],
        onMount: b => {
          const upd = () => { api.$('#rTot', b).textContent = CATS.reduce((a, c) => a + (Math.round(+api.$(`[data-k=${c.k}]`, b).value) || 0), 0); };
          const mode = () => { const p = api.$('input[name=rMode]:checked', b).value === 'partiel'; api.$('#rDetail', b).style.display = p ? 'none' : ''; api.$('#rPart', b).style.display = p ? 'grid' : 'none';
            const f = p ? api.$('#rTotal', b) : api.$('[data-k]', b); f.focus(); f.select(); };
          b.addEventListener('input', upd); upd();
          api.$$('input[name=rMode]', b).forEach(x => x.addEventListener('change', mode));
          const chain = list => list.forEach((x, n) => x.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); (list[n + 1] || x).focus(); } }));
          chain(api.$$('[data-k]', b)); chain([api.$('#rTotal', b), api.$('#rP12', b)]);
          mode();
        }});
      if (!res) return;
      const entry = {id: api.uid(), format: 'manuel', partiel: res.partiel, docName: 'Résultat saisi à la main', imported: new Date().toISOString(), pages: 0, total: res.total, counts: res.counts, list: [], warn: [], date: res.date};
      const A = store().analyses; A[asm] ??= [];
      if (A[asm][0] && A[asm][0].format === 'manuel' && A[asm][0].date === entry.date) A[asm][0] = entry; else A[asm].unshift(entry);
      A[asm].sort((a, b) => b.date.localeCompare(a.date)); A[asm] = A[asm].slice(0, 8); api.save(); try { App.circo?.syncS13?.(); } catch (e) { console.warn(e); }
      state = {asm, filter: null, q: ''}; view();
      api.toast(`Analyse enregistrée : ${res.total} territoires`);
    }

    function view() {
      const asm = state.asm, H = store().analyses[asm] || [], r = H[0];
      if (!r) return home();
      const prev = H[1], cyc = (r.cycle && (circ().cycles || []).find(c => c.code === r.cycle)) || App.circo?.cycleDe?.(r.date) || lastCycle(), sum = r.partiel ? r.total : Object.values(r.counts).reduce((a, b) => a + b, 0);
      const rows = r.list.filter(t => (!state.filter || t.cat === state.filter) && (!state.q || api.norm(t.id).includes(api.norm(state.q))));
      el.innerHTML = `<div class="page-head"><div><h1>🗺️ ${api.esc(asm)}</h1><p>Analyse du S-13 au <strong>${fr(r.date)}</strong> · ${r.format === 'manuel' ? 'résultat saisi à la main' : api.esc(r.docName) + ' · ' +  `présentation ${r.format === 'colonnes' ? 'S-13-Z (territoires en colonnes)' : 'en tableau (un territoire par ligne)'}`}</p></div>
        <div class="row"><button class="btn" id="tBack">← Toutes les assemblées</button><button class="btn" id="tNew">Importer un nouveau S-13</button><button class="btn" id="tMan">${r.format === 'manuel' ? '✍️ Modifier le résultat' : '✍️ Saisir le résultat'}</button></div></div>
        <div class="card" style="margin-bottom:14px">
          <div style="font-size:1.05rem">${r.format === 'manuel' ? 'Résultat saisi à la main' : `<strong>${r.pages}</strong> page${r.pages > 1 ? 's' : ''}`} · <strong>${r.total}</strong> territoires
            ${r.partiel ? '<span class="pill">résultat partiel : total et non parcourus depuis plus d’un an</span>' : sum === r.total ? '<span class="pill" style="background:#e3f4ea;color:#1d5a35">✓ total des 6 catégories = nombre de territoires</span>' : `<span class="pill" style="background:#fdecec;color:#8a1f1f">⚠ total des catégories : ${sum}</span>`}</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:12px 0">
          ${catsOf(r).map(c => { const a = val(r, c.k), z = prev ? val(prev, c.k) : null, d = a !== null && z !== null ? a - z : null;
            return `<button class="card" data-cat="${c.k}" style="text-align:left;padding:8px 10px;cursor:pointer;border:2px solid ${state.filter === c.k ? c.c : 'transparent'};background:#fff">
              <div class="small muted">${c.e} ${c.l}</div><div style="font-size:1.5rem;font-weight:700;color:${c.c}">${a}</div>
              <div class="small">${pc(a, r.total)}${d !== null && d !== 0 ? ` <span class="muted">(${d > 0 ? '+' : ''}${d} vs ${fr(prev.date)})</span>` : ''}</div></button>`; }).join('')}
          </div>${bar(r)}
          ${r.warn.length ? `<div class="notice warn small" style="margin-top:10px">${r.warn.map(api.esc).join('<br>')}</div>` : ''}
          <div class="row" style="margin-top:12px;flex-wrap:wrap">
            ${cyc ? `<span class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn primary" id="tReport">Reporter dans le cycle</button><select id="tCyc" style="width:auto;font-weight:600">${[...(circ().cycles || [])].sort((a, b) => b.code.localeCompare(a.code)).map(c => `<option ${c.code === cyc.code ? 'selected' : ''}>${api.esc(c.code)}</option>`).join('')}</select><span class="small muted">Territoires ${r.total} · Non parcourus depuis 1 an ${r.counts.p12}</span></span>` : ''}
            <button class="btn" id="tPdf">PDF de l’analyse</button>${r.docId ? '<button class="btn" id="tOpen">Ouvrir le S-13</button>' : ''}
            ${r.list.length ? `<label class="row small" style="gap:6px;margin-left:auto" title="L’âge des territoires est calculé à cette date (date d’impression du S-13 par défaut)">Analyse au <input type="date" id="tDate" value="${api.esc(r.date || '')}" max="${S13Iso(today())}" style="width:auto"></label>` : ''}
            ${r.list.length && r.date !== S13Iso(today()) ? `<button class="btn" id="tToday">Recalculer à la date du jour</button>` : ''}
            <button class="btn" id="tDel" title="Supprimer cette analyse">Supprimer l’analyse</button></div>
        </div>
        ${r.list.length ? `<div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>${state.filter ? CATS.find(c => c.k === state.filter).e + ' ' + CATS.find(c => c.k === state.filter).l : 'Tous les territoires'} (${rows.length})</strong>
          <div class="row">${state.filter ? '<button class="btn" id="tAll">Tout afficher</button>' : ''}<input id="tQ" placeholder="Rechercher un n°" value="${api.esc(state.q)}" style="max-width:180px"></div></div>
          <p class="small muted" style="margin:4px 0 8px">Si une date a été mal lue, corrigez-la dans la colonne « Date la plus récente » : la catégorie et les totaux se recalculent.</p>
          <div class="table-wrap" style="max-height:60vh"><table class="list"><thead><tr><th>Territoire</th><th>Page</th><th>Date la plus récente</th><th>Catégorie</th></tr></thead><tbody>
          ${rows.map(t => { const c = CATS.find(x => x.k === t.cat); return `<tr><td><strong>${api.esc(t.id)}</strong></td><td class="small muted">${t.page}</td>
            <td><input type="date" data-fix="${api.esc(t.id)}" value="${t.last}" style="max-width:160px"></td><td><span style="color:${c.c}">${c.e}</span> ${c.l}</td></tr>`; }).join('')}
          </tbody></table></div></div>` : ''}`;
      api.$('#tBack', el).onclick = () => home();
      api.$('#tNew', el).onclick = () => importS13(asm);
      for (const b of api.$$('[data-cat]', el)) b.onclick = () => { state.filter = state.filter === b.dataset.cat ? null : b.dataset.cat; view(); };
      if (api.$('#tAll', el)) api.$('#tAll', el).onclick = () => { state.filter = null; view(); };
      const q = api.$('#tQ', el); if (q) q.oninput = () => { state.q = q.value; clearTimeout(q._t); q._t = setTimeout(() => { view(); const n = api.$('#tQ', el); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
      for (const inp of api.$$('[data-fix]', el)) inp.onchange = () => { const t = r.list.find(x => x.id === inp.dataset.fix); if (!t) return; t.last = inp.value; t.fixed = true; r.counts = S13.recount(r.list, new Date(r.date + 'T00:00')); api.save(); view(); };
      if (api.$('#tReport', el)) api.$('#tReport', el).onclick = () => {
        const code = api.$('#tCyc', el)?.value, c = (circ().cycles || []).find(x => x.code === code) || lastCycle(); if (!c) return; r.cycle = c.code;  /* le cycle choisi reste attaché à l'analyse */ const key = (circ().assemblees || []).find(a => ckey(a) === ckey(asm)) || asm;
        c.valeurs[key] ??= {}; c.valeurs[key].terr = r.total; c.valeurs[key].nonparc = r.counts.p12; api.save(); try { App.circo?.syncS13?.(); } catch (e) { console.warn(e); }
        api.toast(`Cycle ${c.code} – ${key} : ${r.total} territoires, ${r.counts.p12} non parcourus depuis 1 an`);
      };
      api.$('#tPdf', el).onclick = async () => { try { api.download(`S-13 ${asm} ${r.date}.pdf`, await pdf(asm, r)); } catch (e) { api.toast('PDF impossible : ' + e.message, 'error'); } };
      api.$('#tMan', el).onclick = () => saisie(asm);
      if (api.$('#tOpen', el)) api.$('#tOpen', el).onclick = () => { const win = window.open('about:blank', '_blank');
        api.docs.blob(r.docId).then(b => { if (!b) { win?.close(); return api.toast('S-13 pas encore reçu sur cet appareil : synchronisez puis réessayez.', 'error'); } if (win) win.location = URL.createObjectURL(b); else api.download(r.docName, b); }); };
      if (api.$('#tDate', el)) api.$('#tDate', el).onchange = e => { const v = e.target.value; if (!v || v > S13Iso(today())) { api.toast('Date invalide', 'error'); view(); return; }
        r.date = v; delete r.cycle; r.counts = S13.recount(r.list, new Date(v + 'T00:00')); H.sort((x, y) => String(y.date || '').localeCompare(String(x.date || ''))); api.save(); try { App.circo?.syncS13?.(); } catch (er) { console.warn(er); } view(); };
      if (api.$('#tToday', el)) api.$('#tToday', el).onclick = () => { r.date = S13Iso(today()); r.counts = S13.recount(r.list, today()); api.save(); view(); };
      api.$('#tDel', el).onclick = async () => { if (!(await api.confirm('Supprimer l’analyse', `Supprimer l’analyse du ${fr(r.date)} pour ${asm} ?`, 'Supprimer', true))) return;
        H.shift(); if (!H.length) { delete store().analyses[asm]; for (const d of api.docs.list({asm, kind: 's13'})) await api.docs.remove(d.id); } api.save(); view(); };
    }
    const S13Iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    // PDF : synthèse puis, par catégorie (de la plus ancienne à la plus récente), la liste des territoires
    async function pdf(asm, r) {
      const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
      const doc = await PDFDocument.create(); doc.setTitle(`Analyse S-13 ${asm}`); doc.setCreator('Mon Bureau');
      const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
      const W = 595.28, H = 841.89, M = 36, ink = rgb(.1, .1, .12), mute = rgb(.42, .45, .5), blue = rgb(.12, .25, .4);
      const hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
      let page, y;
      const newPage = () => { page = doc.addPage([W, H]); y = H - M;
        page.drawText(T(`Mon Bureau${App.circoPied()} · Analyse S-13 · ${asm} · au ${fr(r.date)}`), {x: M, y: 18, size: 7, font: R, color: mute}); };
      const txt = (t, x, yy, o = {}) => page.drawText(T(t), {x, y: yy, size: o.size || 9, font: o.bold ? B : R, color: o.color || ink});
      newPage();
      txt(`Analyse du S-13 — ${asm}`, M, y - 16, {size: 18, bold: true, color: blue}); if (App.circoNom()) txt(App.circoNom(), M, y - 30, {size: 9, color: mute}); y -= App.circoNom() ? 44 : 34;
      txt(r.format === 'manuel' ? `Au ${fr(r.date)} · ${r.total} territoires · résultat saisi à la main` : `Au ${fr(r.date)} · ${r.pages} pages · ${r.total} territoires · fichier « ${r.docName} »`, M, y, {size: 10, color: mute}); y -= 26;
      const PC = catsOf(r), bw = (W - 2 * M - 5 * 8) / 6;
      PC.forEach((c, i) => { const x = M + i * (bw + 8);
        page.drawRectangle({x, y: y - 56, width: bw, height: 56, borderColor: hex(c.c), borderWidth: 1.5, color: rgb(1, 1, 1)});
        page.drawRectangle({x, y: y - 14, width: bw, height: 14, color: hex(c.c)});
        const lab = T(c.l); page.drawText(lab, {x: x + (bw - R.widthOfTextAtSize(lab, 7.5)) / 2, y: y - 10.5, size: 7.5, font: B, color: rgb(1, 1, 1)});
        const v = String(val(r, c.k)); page.drawText(v, {x: x + (bw - B.widthOfTextAtSize(v, 20)) / 2, y: y - 38, size: 20, font: B, color: hex(c.c)});
        const p = pc(val(r, c.k), r.total); page.drawText(T(p), {x: x + (bw - R.widthOfTextAtSize(T(p), 8.5)) / 2, y: y - 51, size: 8.5, font: R, color: mute}); });
      y -= 70;
      let bx = M; for (const c of PC) { const w = r.total ? (W - 2 * M) * val(r, c.k) / r.total : 0; if (w) page.drawRectangle({x: bx, y: y - 12, width: w, height: 12, color: hex(c.c)}); bx += w; }
      y -= 30;
      const sum = r.partiel ? r.total : Object.values(r.counts).reduce((a, b) => a + b, 0);
      txt(r.partiel ? `Résultat partiel : ${r.counts.p12} territoire(s) non parcouru(s) depuis plus d’un an sur ${r.total}.` : sum === r.total ? `Contrôle : total des 6 catégories = ${sum} = nombre de territoires.` : `Attention : total des catégories ${sum} ≠ ${r.total} territoires.`, M, y, {size: 9, color: sum === r.total ? rgb(.11, .45, .25) : rgb(.8, .1, .1)}); y -= 22;
      const ncol = 5, cw = (W - 2 * M) / ncol, lh = 11;
      for (const c of [...CATS].reverse()) {
        const items = r.list.filter(t => t.cat === c.k); if (!items.length) continue;
        if (y < M + 40) newPage();
        page.drawRectangle({x: M, y: y - 3, width: 9, height: 9, color: hex(c.c)});
        txt(`${c.l[0].toUpperCase() + c.l.slice(1)} : ${items.length} territoire${items.length > 1 ? 's' : ''}`, M + 14, y - 2, {size: 11, bold: true}); y -= 16;
        for (let i = 0; i < items.length; i += ncol) {
          if (y < M + 14) newPage();
          items.slice(i, i + ncol).forEach((t, j) => { const short = api.norm(t.id).startsWith(api.norm(asm) + ' ') ? t.id.slice(asm.length).trim() : t.id; const s = `${short}  ${t.last ? fr(t.last) : 'sans date'}`; let s1 = T(s); while (s1.length > 1 && R.widthOfTextAtSize(s1, 7.5) > cw - 4) s1 = s1.slice(0, -2) + '…'; page.drawText(s1, {x: M + j * cw, y, size: 7.5, font: R, color: ink}); });
          y -= lh;
        }
        y -= 10;
      }
      return new Blob([await doc.save()], {type: 'application/pdf'});
    }

    state.asm ? view() : home();
  }
});
