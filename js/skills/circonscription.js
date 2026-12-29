'use strict';
/* Skill Circonscription : analyse par cycle (tableau de bord, comparaison, graphiques),
   fiches d'assemblée, préparation des visites. Import depuis le classeur d'analyse (NM-01_Analyse). */
App.circo = (() => {
  const api = App.api;

  /* ---------- Indicateurs (libellés repris du classeur d'analyse) ---------- */
  const IND = [
    {k: 'a', l: 'A', g: 'Effectifs', t: 'Anciens'}, {k: 'ass', l: 'Ass.', g: 'Effectifs', t: 'Assistants'},
    {k: 'procl', l: 'Procl.', g: 'Effectifs', t: 'Total des proclamateurs (PP, PS, PAP et PNB compris)'}, {k: 'ir', l: 'IR', g: 'Effectifs'},
    {k: 'in', l: 'IN', g: 'Effectifs'}, {k: 'totalin', l: 'Total IN', g: 'Effectifs'}, {k: 'nvpro', l: 'Nv.pro', g: 'Effectifs'}, {k: 'redact', l: 'red.act.', g: 'Effectifs'},
    {k: 'eb', l: 'E.B.', g: 'Activité'}, {k: 'pp', l: 'PP', g: 'Activité'}, {k: 'ebpp', l: 'EB PP', g: 'Activité'},
    {k: 'ps', l: 'PS', g: 'Activité'}, {k: 'ebps', l: 'EB PS', g: 'Activité'}, {k: 'pa', l: 'PA', g: 'Activité'},
    {k: 'sem', l: 'SEM.', g: 'Assistance'}, {k: 'we', l: 'WE', g: 'Assistance'}, {k: 'vsem', l: 'Visite SEM.', g: 'Assistance'},
    {k: 'vwe', l: 'Visite WE', g: 'Assistance'}, {k: 'memorial', l: 'Mémorial', g: 'Assistance'},
    {k: 'terr', l: 'Territoires', g: 'Territoires'}, {k: 'nonparc', l: 'Non parcourus', g: 'Territoires'},
    {k: 'renv', l: 'Renv.', g: 'Comité', t: 'Renv. / Exco.'}, {k: 'retr', l: 'Retr.', g: 'Comité'}, {k: 'reint', l: 'Réint.', g: 'Comité'},
    {k: 'reprim', l: 'Réprim.', g: 'Comité', t: 'Réprim. / Blâ.'},
    {k: 'oints', l: 'Oints', g: 'Divers'}, {k: 'bapt', l: 'Bapt.', g: 'Divers'}
  ];
  const GROUPS = [...new Set(IND.map(i => i.g))];
  // Pourcentages affichés sous les totaux : indicateur → dénominateur
  const RATIO = {ir: 'procl', pp: 'procl', ps: 'procl', pa: 'procl', sem: 'procl', we: 'procl', vsem: 'procl', vwe: 'procl', memorial: 'procl', nonparc: 'terr', in: 'procl'};
  // Correspondance des titres de colonnes du classeur
  const HEAD = {'a': 'a', 'ass': 'ass', 'procl pp': 'procl', 'ir': 'ir', 'e b': 'eb', 'pp': 'pp', 'eb pp': 'ebpp', 'ps': 'ps', 'eb ps': 'ebps',
    'nv pro': 'nvpro', 'in': 'in', 'red act': 'redact', 'pa': 'pa', 'renv': 'renv', 'exco': 'renv', 'retr': 'retr', 'reint': 'reint',
    'reprim': 'reprim', 'bla': 'reprim', 'sem': 'sem', 'we': 'we', 'visite sem': 'vsem', 'visite we': 'vwe', 'territoires': 'terr',
    'non parcourus': 'nonparc', 'non parcouru': 'nonparc', 'total in': 'totalin', 'oints': 'oints', 'assistance': 'memorial', 'bapt': 'bapt'};
  const FICHE = [
    {k: 'points', l: 'Points pour la prochaine visite', long: true}, {k: 'routiers', l: 'Routiers'}, {k: 'laveries', l: 'Laveries'},
    {k: 'boites', l: 'Boîtes à livres'}, {k: 'tpl', l: 'TPL'}, {k: 'tps', l: 'TPS'}, {k: 'aumonerie', l: 'Aumônerie'},
    {k: 'numero', l: 'N°'}, {k: 'sdr', l: 'Salle du Royaume', long: true}, {k: 'places', l: 'Places assises', long: true},
    {k: 'communes', l: 'Communes parcourues', long: true}, {k: 'population', l: 'Population'}, {k: 'cca', l: 'CCA'},
    {k: 'remarques', l: 'Remarques', long: true}
  ];

  const hn = s => api.norm(s).replace(/[.@]/g, ' ').replace(/\s+/g, ' ').trim();
  // champs toujours présents, même si un autre module a créé la zone de données avant la Circonscription
  const store = () => { const S = api.moduleData('circonscription', {cycles: [], assemblees: [], fiches: {}}); S.cycles ??= []; S.assemblees ??= []; S.fiches ??= {}; return S; };
  const n = v => (v === '' || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v);
  const fmt = v => v === null || v === undefined ? '' : Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');
  const pct = (a, b) => (a === null || !b) ? '' : Math.round(a / b * 100) + ' %';
  const isGroup = name => /^groupe\b/i.test(name);
  // Rapprochement des noms d'assemblée (« ST LO » = « SAINT-LÔ »)
  const ckey = s => api.norm(s).replace(/\bst\b/g, 'saint').replace(/\brive\b/g, 'rives').replace(/\s+/g, '');

  function sortedCycles() { return [...store().cycles].sort((a, b) => a.code.localeCompare(b.code)); }
  function prevCycle(c) { const cs = sortedCycles(); const i = cs.findIndex(x => x.id === c.id); return i > 0 ? cs[i - 1] : null; }
  const counted = () => store().assemblees.filter(a => !isGroup(a) || App.circo.state?.groups);
  // Totaux : somme des assemblées renseignées ; t.$n[k] = nombre d'assemblées renseignées
  function totals(c, only) {
    const t = {$n: {}};
    for (const i of IND) {
      let s = null, cnt = 0;
      for (const a of counted()) { if (only && !only(a, i.k)) continue; const v = n(c.valeurs[a]?.[i.k]); if (v !== null) { s = (s || 0) + v; cnt++; } }
      t[i.k] = s; t.$n[i.k] = cnt;
    }
    return t;
  }
  // Écart entre deux cycles calculé seulement sur les assemblées renseignées dans les deux
  function commonDelta(c, p, k) {
    if (!p) return null;
    let a = 0, b = 0, cnt = 0;
    for (const x of counted()) { const v = n(c.valeurs[x]?.[k]), w = n(p.valeurs[x]?.[k]); if (v !== null && w !== null) { a += v; b += w; cnt++; } }
    return cnt ? {d: a - b, cnt} : null;
  }
  function members(asm) { return api.data.persons.filter(p => ckey(p.assemblee) === ckey(asm)); }

  /* ---------- Graphiques SVG ---------- */
  function lineChart(labels, series, {height = 220, title = ''} = {}) {
    const W = 720, H = height + (series.length > 1 ? 18 : 0), L = 48, R = 56, T = series.length > 1 ? 50 : 30, B = 34;
    const all = series.flatMap(s => s.values).filter(v => v !== null);
    if (!all.length) return '<p class="muted small">Pas de données pour ce graphique.</p>';
    let max = Math.max(...all), min = Math.min(0, ...all);
    if (series.length > 1) { const lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(5, (hi - lo) * 0.25); min = Math.max(0, Math.floor((lo - pad) / 10) * 10); max = hi + pad; }
    if (max === min) max = min + 1;
    const step = Math.pow(10, Math.floor(Math.log10(max - min))) * ([1, 2, 5].find(m => (max - min) / (Math.pow(10, Math.floor(Math.log10(max - min))) * m) <= 6) || 10);
    max = Math.ceil(max / step) * step;
    const X = i => labels.length === 1 ? L + (W - L - R) / 2 : L + i * (W - L - R) / (labels.length - 1);
    const Y = v => T + (H - T - B) * (1 - (v - min) / (max - min));
    const colors = ['var(--accent)', '#c2410c', '#15803d', '#7c3aed'];
    let g = '';
    for (let v = min; v <= max + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(v)}</text>`;
    labels.forEach((lb, i) => { g += `<text x="${X(i)}" y="${H - 12}" text-anchor="middle" font-size="11.5" fill="var(--muted)">${api.esc(lb)}</text>`; });
    const ends = [];
    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => v === null ? null : [X(i), Y(v), v]).filter(Boolean);
      if (pts.length > 1) g += `<polyline fill="none" stroke="${colors[si % 4]}" stroke-width="2.25" points="${pts.map(p => p[0] + ',' + p[1]).join(' ')}"/>`;
      pts.forEach((p, pi) => {
        g += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${colors[si % 4]}"><title>${api.esc(s.name)} : ${fmt(p[2])}</title></circle>`;
        if (series.length === 1) g += `<text x="${p[0]}" y="${p[1] - 9}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ink)">${fmt(p[2])}</text>`;
        else if (pi === pts.length - 1) ends.push({x: p[0], y: p[1], v: p[2], c: colors[si % 4]});
      });
    });
    // Plusieurs courbes : valeur finale à droite, étiquettes écartées pour ne pas se chevaucher
    ends.sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { e.ly = i && e.y - ends[i - 1].ly < 13 ? ends[i - 1].ly + 13 : e.y; });
    ends.forEach(e => { g += `<text x="${e.x + 8}" y="${(e.ly ?? e.y) + 4}" font-size="11.5" font-weight="600" fill="${e.c}">${fmt(e.v)}</text>`; });
    const legend = series.length > 1 ? series.map((s, si) => `<tspan fill="${colors[si % 4]}">● </tspan><tspan fill="var(--ink)">${api.esc(s.name)}   </tspan>`).join('') : '';
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;height:auto" role="img" aria-label="${api.esc(title)}">
      <text x="${L}" y="16" font-size="13" font-weight="600" fill="var(--ink)">${api.esc(title)}</text>
      ${legend ? `<text x="${L}" y="36" font-size="12">${legend}</text>` : ''}${g}</svg>`;
  }
  function barChart(rows, {title = '', ratio = false} = {}) { // rows: [{label, value, prev}]
    const data = rows.filter(r => r.value !== null);
    if (!data.length) return '<p class="muted small">Pas de données pour ce graphique.</p>';
    const W = 720, rowH = 22, L = 190, R = 70, T = 28, H = T + data.length * rowH + 8;
    const max = Math.max(...data.map(r => Math.max(r.value, r.prev ?? 0))) || 1;
    const X = v => L + (W - L - R) * v / max;
    let g = '';
    data.forEach((r, i) => {
      const y = T + i * rowH;
      g += `<text x="${L - 8}" y="${y + 14}" text-anchor="end" font-size="11.5" fill="var(--ink)">${api.esc(r.label)}</text>
        <rect x="${L}" y="${y + 3}" width="${Math.max(1, X(r.value) - L)}" height="${rowH - 8}" rx="3" fill="var(--accent)" opacity=".85"/>
        ${r.prev !== null && r.prev !== undefined ? `<line x1="${X(r.prev)}" x2="${X(r.prev)}" y1="${y + 1}" y2="${y + rowH - 3}" stroke="var(--ink)" stroke-width="2"/>` : ''}
        <text x="${Math.max(X(r.value), r.prev !== null && r.prev !== undefined ? X(r.prev) : 0) + 6}" y="${y + 14}" font-size="11.5" font-weight="600" fill="var(--ink)">${ratio ? r.value + ' %' : fmt(r.value)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;height:auto" role="img" aria-label="${api.esc(title)}">
      <text x="0" y="16" font-size="13" font-weight="600" fill="var(--ink)">${api.esc(title)}</text>
      <text x="${W}" y="16" text-anchor="end" font-size="11.5" fill="var(--muted)">trait noir = cycle précédent</text>${g}</svg>`;
  }

  /* ---------- Import du classeur d'analyse ---------- */
  async function importFlow(onDone) {
    const file = await api.pickFile('.xlsx,.xls,.xlsm'); if (!file) return;
    let sheets;
    try { sheets = await App.files.readXlsx(file); } catch (e) { return api.toast('Lecture impossible : ' + e.message, 'error'); }
    const cycles = [], order = [], ccas = {};
    for (const sh of sheets) {
      const m = /analyse\s*(\d{4}\s*[ab])/i.exec(sh.name); if (!m) continue;
      const hi = sh.rows.findIndex(r => hn(r[0]) === 'assemblees'); if (hi < 0) continue;
      const head = sh.rows[hi], cols = {};
      head.forEach((h, i) => { const k = HEAD[hn(h)]; if (k && !(k in cols)) cols[k] = i; });
      const lastNum = Math.max(...Object.values(cols));
      const c = {id: api.uid(), code: m[1].replace(/\s/g, '').toUpperCase(), libelle: String(sh.rows[0]?.[1] || '').trim(), valeurs: {}, notes: {}};
      for (const r of sh.rows.slice(hi + 1)) {
        const name = String(r[0] ?? '').trim();
        if (!name) continue;
        if (/^totaux/i.test(name)) break;
        if (!order.includes(name)) order.push(name);
        const v = {}; for (const [k, i] of Object.entries(cols)) { const x = n(r[i]); if (x !== null) v[k] = x; }
        c.valeurs[name] = v;
        const txt = r.slice(lastNum + 1, lastNum + 3).map(x => String(x ?? '').trim()).filter(x => x && isNaN(Number(x)) && !/\(\d{5,6}\)/.test(x) && x !== 'CCA');
        if (txt.length) c.notes[name] = txt.join(' — ');
      }
      // Tableau annexe « Assemblée (n°) | CCA | CCA »
      for (const r of sh.rows) r.forEach((x, i) => {
        if (String(x).trim() === 'CCA' && i >= 2 && /\(\d{5,6}\)/.test(String(r[i - 2]))) ccas[String(r[i - 2]).replace(/\s*\(.*$/, '').trim()] = String(r[i - 1]).trim();
      });
      cycles.push(c);
    }
    const fichesSheet = sheets.find(s => /^assembl/i.test(s.name.trim()) && hn(s.rows[0]?.[0]).startsWith('assemblees'));
    const fiches = {};
    let codesSkipped = 0;
    if (fichesSheet) {
      const head = fichesSheet.rows[0].map(h => hn(h));
      const col = re => head.findIndex(h => re.test(h));
      const map = {points: col(/^points/), routiers: col(/^routiers/), laveries: col(/^laveries/), boites: col(/^boites/), tpl: col(/^tpl$/), tps: col(/^tps$/),
        aumonerie: col(/^aumonerie/), numero: col(/^n$/), sdr: col(/^sdr$/), places: col(/^sdr places/), communes: col(/^communes/), population: col(/^population/)};
      const infos = col(/^infos utiles/);
      for (const r of fichesSheet.rows.slice(1)) {
        const name = String(r[0] ?? '').trim(); if (!name) continue;
        const f = {}; for (const [k, i] of Object.entries(map)) if (i >= 0 && r[i] !== '' && r[i] !== undefined) f[k] = String(r[i]).trim();
        if (infos >= 0 && String(r[infos] ?? '').trim()) codesSkipped++;
        fiches[name] = f;
      }
    }
    if (!cycles.length && !Object.keys(fiches).length) return api.toast('Aucun onglet « ANALYSE … » ni « Assemblées » trouvé dans ce fichier.', 'error');
    const S = store();
    const exist = new Set(S.cycles.map(c => c.code));
    const ok = await api.modal({title: 'Importer le classeur d’analyse', body: `<div class="stack">
      <p style="margin:0">Fichier : <strong>${api.esc(file.name)}</strong></p>
      <ul style="margin:0">${cycles.map(c => `<li>Cycle <strong>${c.code}</strong> : ${Object.keys(c.valeurs).length} assemblées${exist.has(c.code) ? ' <span class="pill warn">remplacera le cycle existant</span>' : ''}</li>`).join('')}
      ${Object.keys(fiches).length ? `<li>Fiches de ${Object.keys(fiches).length} assemblées (points de visite, témoignage public, Salle du Royaume…)</li>` : ''}</ul>
      ${codesSkipped ? `<div class="notice small">La colonne « Infos utiles » (codes d’alarme, Wi-Fi, Zoom) n’est <strong>pas importée</strong> ici : ces codes ont leur place dans le <strong>Coffre</strong>, chiffré à part.</div>` : ''}</div>`,
      actions: [{label: 'Annuler', value: false}, {label: 'Importer', kind: 'primary', value: true}]});
    if (!ok) return;
    for (const c of cycles) { S.cycles = S.cycles.filter(x => x.code !== c.code); S.cycles.push(c); }
    for (const name of [...order, ...Object.keys(fiches)]) if (!S.assemblees.some(a => ckey(a) === ckey(name))) S.assemblees.push(name);
    for (const [name, cca] of Object.entries(ccas)) { const key = S.assemblees.find(a => ckey(a) === ckey(name)); if (key) (fiches[key] ??= {}).cca ??= cca; }
    for (const [name, f] of Object.entries(fiches)) {
      const key = S.assemblees.find(a => ckey(a) === ckey(name)) || name;
      S.fiches[key] = {...(S.fiches[key] || {}), ...f};
    }
    api.save(); api.toast(`${cycles.length} cycle(s) et ${Object.keys(fiches).length} fiche(s) importés`);
    onDone && onDone();
  }

  /* ---------- Saisie d'un cycle ---------- */
  async function newCycle(onDone) {
    const S = store(), last = sortedCycles().at(-1);
    const guess = last ? (/A$/.test(last.code) ? last.code.slice(0, 4) + 'B' : (Number(last.code.slice(0, 4)) + 1) + 'A') : new Date().getFullYear() + 'A';
    const r = await api.modal({title: 'Nouveau cycle', body: `<form class="form-grid" onsubmit="return false">
      <label class="field"><span>Code (ex. 2027B)</span><input type="text" name="code" value="${guess}"></label>
      <label class="field wide"><span>Libellé</span><input type="text" name="lib" placeholder="Cycle de mars à août…"></label>
      ${last ? `<label class="row small wide"><input type="checkbox" name="copy" checked> Reprendre les anciens, assistants et territoires du cycle ${last.code}</label>` : ''}</form>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Créer', kind: 'primary', onClick: b => {
        const f = api.$('form', b), code = f.code.value.trim().toUpperCase();
        if (!/^\d{4}[AB]$/.test(code)) { api.toast('Code attendu : année + A ou B (ex. 2027B)', 'error'); return false; }
        if (S.cycles.some(c => c.code === code)) { api.toast('Ce cycle existe déjà', 'error'); return false; }
        return {code, lib: f.lib.value.trim(), copy: f.copy?.checked}; }}]});
    if (!r) return;
    const c = {id: api.uid(), code: r.code, libelle: r.lib, valeurs: {}, notes: {}, cree: new Date().toISOString().slice(0, 10)};
    for (const a of S.assemblees) {
      c.valeurs[a] = {};
      if (r.copy && last) for (const k of ['a', 'ass', 'terr']) if (n(last.valeurs[a]?.[k]) !== null) c.valeurs[a][k] = last.valeurs[a][k];
    }
    if (last) for (const p of api.data.persons) { const e = suivi(last)[p.id]; if (e && e.fct === undefined) e.fct = p.fonction || ''; }
    // Déménagements et décès notés au cycle précédent : retirés de l'annuaire, avec une trace dans le cycle
    const partis = last ? api.data.persons.filter(p => DEPARTS.includes(suivi(last)[p.id]?.evt)) : [];
    if (partis.length && await api.modal({title: 'Départs du cycle ' + last.code, actions: [{label: 'Les garder', value: false}, {label: 'Retirer', value: true, kind: 'danger'}], body: `<p>Ces personnes notées « Déménagement » ou « Décédé(e) » au cycle ${last.code} vont être retirées de la liste et de l'annuaire :</p><ul>${partis.map(p => `<li>${api.esc((p.nom || '').toUpperCase() + ' ' + (p.prenom || ''))} — ${api.esc(suivi(last)[p.id].evt)} (${api.esc(p.assemblee || '')})</li>`).join('')}</ul><p class="small muted">Leur trace reste dans le cycle ${last.code}.</p>`})) {
      last.partis ??= [];
      for (const p of partis) {
        last.partis.push({nom: (p.nom || '').toUpperCase(), prenom: p.prenom || '', asm: p.assemblee || '', motif: suivi(last)[p.id].evt, entry: {...suivi(last)[p.id]}});
        (last.mouvements ??= []).push({type: 'retrait', date: new Date().toISOString(), fichier: suivi(last)[p.id].evt, nom: (p.nom || '').toUpperCase(), prenom: p.prenom || '', asm: p.assemblee || ''});
      }
      const ids = new Set(partis.map(p => p.id));
      api.data.persons = api.data.persons.filter(p => !ids.has(p.id));
    }
    S.cycles.push(c);
    const nb = marquerBaptises(c, last);
    api.save(); api.toast(`Cycle ${c.code} créé${partis.length ? ` · ${partis.length} départ(s) retiré(s)` : ''}${nb ? ` · ${nb} baptisé(s) noté(s) dans l’évolution` : ''}`);
    onDone && onDone(c);
  }

  /* ---------- Tableau de bord ---------- */
  /* ---------- Bilan PDF du cycle pour toute la circonscription : 1 page A4 paysage ----------
     Chiffres clés, tableau de tous les indicateurs par assemblée (écart avec le cycle précédent),
     totaux, pourcentages, moyennes, remarques et baptêmes de l'année de service. */
  /* Baptêmes de l'onglet Baptêmes rattachés à un cycle : assemblées de circonscription tenues pendant le cycle.
     Période lue dans le libellé (« de septembre 2026 à mars 2027 »), sinon A = septembre → février, B = mars → août. */
  const MOISN = {janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12};
  function cyclePeriode(c) {
    const m = /de\s+([a-zéû]+)\s+(\d{4})\s+(?:a|à)\s+([a-zéû]+)\s+(\d{4})/i.exec(api.norm(c.libelle || ''));
    if (m && MOISN[m[1]] && MOISN[m[3]]) return [`${m[2]}-${String(MOISN[m[1]]).padStart(2, '0')}-01`, `${m[4]}-${String(MOISN[m[3]]).padStart(2, '0')}-31`];
    const y = +(/(\d{4})/.exec(c.code || '') || [])[1]; if (!y) return null;
    return /B/i.test(c.code.replace(/\d{4}/, '')) ? [`${y}-03-01`, `${y}-08-31`] : [`${y - 1}-09-01`, `${y}-02-29`];
  }
  function baptCycle(c) {
    const per = cyclePeriode(c); if (!per) return null;
    let acs = (store().baptemes || []).filter(a => a.date && a.date >= per[0] && a.date <= per[1]);
    // aucune assemblée de circonscription dans la période du cycle : celles de son année de service
    if (!acs.length) { const yc = +(/(\d{4})/.exec(c.code || c.libelle || '') || [])[1]; if (yc) acs = (store().baptemes || []).filter(a => a.date && anneeServ(a.date) === yc - 1); }
    if (!acs.length) return null;
    const par = {}, sexe = {}; for (const x of acs.flatMap(a => a.baptises || [])) { const k = store().assemblees.find(a => ckey(a) === ckey(x.asm || '')) || x.asm || '—'; par[k] = (par[k] || 0) + 1;
      const sx = sexe[k] ??= {f: 0, s: 0}; if (x.sexe === 'Frère') sx.f++; else if (x.sexe === 'Sœur') sx.s++; }
    return {acs, par, sexe, total: acs.reduce((t, a) => t + (a.baptises || []).length, 0)};
  }
  // colonne « Bapt. » : si le cycle n'a aucun chiffre de baptêmes, on prend ceux de l'onglet Baptêmes (assemblées de circonscription)
  function withBapt(cy) { if (!cy) return cy; const bc = baptCycle(cy); if (!bc || counted().some(a => n(cy.valeurs[a]?.bapt) !== null)) return cy;
    const v = {}; for (const a of Object.keys(cy.valeurs || {})) v[a] = {...cy.valeurs[a]}; for (const a of store().assemblees.filter(x => !isGroup(x))) { v[a] ??= {}; v[a].bapt = bc.par[a] || 0; } return {...cy, valeurs: v, $ac: bc}; }
  // population d'une assemblée : Territoires S-13 (zone), sinon le champ « Population » de la fiche
  function popOf(a) {
    try { const z = App.terr?.zone(a); if (z?.habitants) return z.habitants; } catch (e) { console.warn(e); }
    const t = String(store().fiches?.[a]?.population || '').replace(/[\s\u00a0\u202f.]/g, ''), m = /\d{3,}/.exec(t); return m ? +m[0] : null;
  }
  const milliers = v => Math.round(v).toLocaleString('fr-FR');
  const unPour = (hab, pr) => hab > 0 && pr > 0 ? Math.round(hab / pr) : null;

  async function cyclePdf(c, withGroups) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    let prev = prevCycle(c); const S = store(), asmsAll = S.assemblees, asmsN = asmsAll.filter(a => !isGroup(a));
    // colonne « Bapt. » : si le cycle n'a aucun chiffre de baptêmes, on prend ceux de l'onglet Baptêmes (assemblées de circonscription du cycle)
    const withAC = withBapt;
    c = withAC(c); prev = withAC(prev); const tot = totals(c);
    const doc = await PDFDocument.create(), R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold), I = await doc.embedFont(StandardFonts.HelveticaOblique);
    doc.setTitle(T(`Bilan du cycle ${c.code}`));
    const W = 841.89, H = 595.28, M = 22, page = doc.addPage([W, H]);
    const hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
    const ink = hex('#1f2328'), mute = hex('#6b7280'), blue = hex('#1f3f66'), line = hex('#d0d7de'), zebra = hex('#f3f5f8'), green = hex('#1a7f37'), red = hex('#c0392b'), head = hex('#e4ebf3');
    const tw = (t, f, z) => f.widthOfTextAtSize(T(t), z);
    const fit = (t, f, z, w) => { t = T(t); if (f.widthOfTextAtSize(t, z) <= w) return t; while (t.length > 1 && f.widthOfTextAtSize(t + '…', z) > w) t = t.slice(0, -1); return t + '…'; };
    const txt = (t, x, y, o = {}) => page.drawText(o.w ? fit(t, o.font || R, o.size || 8, o.w) : T(t), {x, y, size: o.size || 8, font: o.font || R, color: o.color || ink});
    const right = (t, xr, y, o = {}) => txt(t, xr - tw(t, o.font || R, o.size || 8), y, o);
    const dTxt = d => `${d > 0 ? '+' : ''}${fmt(d)}`;
    // en-tête
    let y = H - M - 14;
    txt(`Bilan du cycle ${c.code}`, M, y, {font: B, size: 15, color: blue});
    txt(c.libelle || '', M + tw(`Bilan du cycle ${c.code}`, B, 15) + 10, y + 1, {size: 9, color: mute, w: 330});
    if (App.circoNom()) right(App.circoNom(), W - M, y + 1, {font: B, size: 10, color: blue});
    y -= 6; page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: 1, color: blue});
    // année de service du cycle (2027A ou 2027B → 2026-2027) ; sans assemblée de circonscription saisie pour cette année,
    // on reprend la dernière année qui en a (les baptêmes les plus récents)
    const sy = iso => { const [yy, mm] = iso.split('-').map(Number); return mm >= 9 ? yy : yy - 1; };
    const yc = +(/(\d{4})/.exec(c.code || c.libelle || '') || [])[1], anC = yc ? yc - 1 : sy(new Date().toISOString().slice(0, 10));
    const ansB = [...new Set((S.baptemes || []).filter(a => a.date).map(a => sy(a.date)))].sort((x, y2) => y2 - x);
    const an = ansB.includes(anC) ? anC : (ansB.find(x => x < anC) ?? ansB[0] ?? anC);
    const acs = (S.baptemes || []).filter(a => a.date && sy(a.date) === an).sort((a, b) => a.date.localeCompare(b.date));
    const nbAC = acs.reduce((t, a) => t + (a.baptises || []).length, 0);
    // chiffres clés
    const kpi = [['Proclamateurs', 'procl'], ['Pionniers permanents', 'pp', 'procl'], ['Pionniers auxiliaires', 'pa', 'procl'], ['Études bibliques', 'eb'], ['Assistance semaine', 'sem', 'procl'], ['Assistance week-end', 'we', 'procl'], ['Non parcourus', 'nonparc', 'terr'], ['Baptêmes', 'bapt']];
    const kw = (W - 2 * M - (kpi.length - 1) * 6) / kpi.length, kh = 40; y -= 6 + kh;
    kpi.forEach(([lab, k, of], i) => {
      const x = M + i * (kw + 6), ac = k === 'bapt' && c.$ac, v = tot[k], cd = commonDelta(c, prev, k);
      page.drawRectangle({x, y, width: kw, height: kh, color: hex('#f6f8fb'), borderColor: line, borderWidth: .6});
      txt(lab, x + 6, y + kh - 11, {size: 7, color: mute, w: kw - 12});
      txt(v === null ? '—' : fmt(v), x + 6, y + 9, {font: B, size: 15, color: blue});
      const sub = [ac ? 'selon les AC' : '', of && v !== null && tot[of] ? `${Math.round(v / tot[of] * 100)} % ${of === 'terr' ? 'des terr.' : 'des procl.'}` : '', cd && cd.d ? `${dTxt(cd.d)} / ${prev.code}` : ''].filter(Boolean);
      sub.forEach((t, j) => right(t, x + kw - 5, y + 18 - j * 9, {size: 6.5, color: t.includes(' / ') ? (cd.d > 0 ? green : red) : mute}));
    });
    // bas de page : baptêmes de l'année de service et remarques
    const notes = asmsAll.filter(a => (c.notes || {})[a]).map(a => [a, c.notes[a]]);
    const bottomH = (acs.length || notes.length) ? 16 + Math.max(acs.length ? acs.length * 2 + 1 : 0, Math.min(notes.length, 7)) * 9 + 6 : 0;
    // tableau des indicateurs
    const rowsA = asmsAll, nameW = 120, colW = (W - 2 * M - nameW) / IND.length;
    const tableTop = y - 10, tableBottom = M + 14 + bottomH + 28;
    const nRows = rowsA.length + 3, rowH = Math.max(10, Math.min(prev ? 17 : 13, (tableTop - tableBottom - 26) / nRows));
    const vz = Math.min(8, rowH * .55), dz = Math.min(5.8, rowH * .38);
    y = tableTop;
    // ligne des groupes
    let gx = M + nameW;
    for (const g of GROUPS) { const k = IND.filter(i => i.g === g).length, w = k * colW;
      page.drawRectangle({x: gx, y: y - 11, width: w - 1, height: 11, color: blue});
      const t = fit(g, B, 6.8, w - 4); txt(t, gx + (w - tw(t, B, 6.8)) / 2, y - 8.5, {font: B, size: 6.8, color: rgb(1, 1, 1)}); gx += w; }
    y -= 11;
    page.drawRectangle({x: M, y: y - 13, width: W - 2 * M, height: 13, color: head});
    txt('Assemblée', M + 3, y - 9.5, {font: B, size: 7});
    const ABRV = {vsem: 'V. sem', vwe: 'V. WE', memorial: 'Mémo.', terr: 'Terr.', nonparc: 'N. parc.', totalin: 'Tot. IN', redact: 'R. act.', reprim: 'Répr.', reint: 'Réint.'};
    IND.forEach((ind, j) => { const t = fit(ABRV[ind.k] || ind.l, B, 6.3, colW - 2); right(t, M + nameW + (j + 1) * colW - 2, y - 9.5, {font: B, size: 6.3}); });
    y -= 13;
    const valCell = (x, v, p, bold, col) => {
      const yy = y - rowH / 2 - (prev && p !== null && v !== null && v !== p ? 0 : vz * .35);
      if (v !== null) right(fmt(v), x - 2, prev && p !== null && v !== p ? y - rowH * .48 : yy, {size: vz, font: bold ? B : R, color: col || ink});
      if (prev && v !== null && p !== null && v !== p) right(dTxt(v - p), x - 2, y - rowH * .48 - dz - 1, {size: dz, color: v > p ? green : red});
    };
    rowsA.forEach((a, r) => {
      if (r % 2) page.drawRectangle({x: M, y: y - rowH, width: W - 2 * M, height: rowH, color: zebra});
      const g = isGroup(a);
      txt((g ? '  ↳ ' : '') + a, M + 3, y - rowH / 2 - vz * .35, {size: Math.min(vz, 7.4), font: g ? I : B, color: g ? mute : ink, w: nameW - 5});
      IND.forEach((ind, j) => valCell(M + nameW + (j + 1) * colW, n(c.valeurs[a]?.[ind.k]), prev ? n(prev.valeurs[a]?.[ind.k]) : null, false, g ? mute : null));
      y -= rowH;
    });
    // total, pourcentages, moyennes
    page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: 1, color: blue});
    page.drawRectangle({x: M, y: y - rowH, width: W - 2 * M, height: rowH, color: head});
    txt(withGroups ? 'Total (groupes compris)' : 'Total circonscription', M + 3, y - rowH / 2 - vz * .35, {size: vz, font: B, w: nameW - 5});
    IND.forEach((ind, j) => { const x = M + nameW + (j + 1) * colW, v = tot[ind.k], cd = commonDelta(c, prev, ind.k);
      if (v !== null) right(fmt(v), x - 2, cd && cd.d ? y - rowH * .48 : y - rowH / 2 - vz * .35, {size: vz, font: B, color: blue});
      if (cd && cd.d) right(dTxt(cd.d), x - 2, y - rowH * .48 - dz - 1, {size: dz, color: cd.d > 0 ? green : red}); });
    y -= rowH;
    const small = Math.min(9.5, rowH * .75), sz = Math.min(6.5, vz - .5);
    txt('% procl. / territoires', M + 3, y - small + 2.5, {size: sz, color: mute, w: nameW - 5});
    IND.forEach((ind, j) => { if (!RATIO[ind.k]) return; let a = 0, b = 0; for (const x of counted()) { const v = n(c.valeurs[x]?.[ind.k]), d = n(c.valeurs[x]?.[RATIO[ind.k]]); if (v !== null && d) { a += v; b += d; } }
      if (b) right(Math.round(a / b * 100) + ' %', M + nameW + (j + 1) * colW - 2, y - small + 2.5, {size: sz, color: mute}); });
    y -= small;
    txt('Moyenne par assemblée', M + 3, y - small + 2.5, {size: sz, color: mute, w: nameW - 5});
    IND.forEach((ind, j) => { const vals = asmsN.map(a => n(c.valeurs[a]?.[ind.k])).filter(v => v !== null);
      if (vals.length) right(fmt(Math.round(vals.reduce((x, v) => x + v, 0) / vals.length * 10) / 10), M + nameW + (j + 1) * colW - 2, y - small + 2.5, {size: sz, color: mute}); });
    y -= small;
    txt(prev ? `Sous chaque chiffre : écart avec le cycle ${prev.code} (vert : hausse, rouge : baisse). Écarts des totaux calculés sur les assemblées renseignées aux deux cycles.` : 'Pas de cycle précédent pour comparer.', M, y - 8, {size: 6, color: mute});
    if (c.$ac) { const hors = Object.entries(c.$ac.par).filter(([a]) => !asmsN.includes(a)); if (hors.length) txt(`Colonne Bapt. d’après l’onglet Baptêmes. Assemblée non reconnue : ${hors.map(([a, v]) => `${a === '—' ? 'sans assemblée' : a} (${v})`).join(', ')} — à corriger dans l’onglet Baptêmes.`, M, y - 22, {size: 6, color: red, w: W - 2 * M}); }
    txt('V. sem / V. WE : assistance aux réunions de la visite · Mémo. : Mémorial · Terr. : territoires · N. parc. : non parcourus depuis 1 an · R. act. : redevenus actifs · AC : assemblées de circonscription', M, y - 15, {size: 6, color: mute});
    // bloc du bas
    if (bottomH) {
      let by = M + 14 + bottomH - 10; const colA = acs.length ? (notes.length ? (W - 2 * M) * .45 : W - 2 * M) : 0;
      if (acs.length) {
        const all = acs.flatMap(a => a.baptises || []), f = all.filter(x => x.sexe === 'Frère').length, s2 = all.filter(x => x.sexe === 'Sœur').length;
        txt(`Baptêmes aux assemblées de circonscription ${an}-${an + 1} : ${all.length} (${f} frère${f > 1 ? 's' : ''}, ${s2} sœur${s2 > 1 ? 's' : ''})`, M, by, {font: B, size: 8, color: blue, w: colA - 8});
        let yy = by - 10;
        for (const a of acs) { const l = a.baptises || [], ff = l.filter(x => x.sexe === 'Frère').length, ss = l.filter(x => x.sexe === 'Sœur').length;
          txt(`${a.type} du ${new Date(a.date + 'T12:00').toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'})}${a.lieu ? ' (' + a.lieu + ')' : ''} : ${l.length} baptême${l.length > 1 ? 's' : ''} — ${ff} F, ${ss} S`, M, yy, {font: B, size: 7, w: colA - 8});
          txt(l.map(x => { const ag = ageOf(x, a); return `${(x.nom || '').toUpperCase()} ${x.prenom || ''} (${[x.asm, ansTxt(ag)].filter(Boolean).join(', ')})`.replace(' ()', '').trim(); }).join(', ') || '—', M + 8, yy - 9, {size: 6.5, color: mute, w: colA - 16}); yy -= 18; }
      }
      if (notes.length) { const x0 = M + colA + (colA ? 10 : 0), w = W - M - x0;
        txt(`Remarques du cycle ${c.code}`, x0, by, {font: B, size: 8, color: blue}); let yy = by - 10;
        notes.slice(0, 7).forEach(([a, t], k) => { const lab = a + ' : '; txt(lab, x0, yy, {font: B, size: 6.8}); txt(k === 6 && notes.length > 7 ? `… et ${notes.length - 6} autre(s) remarque(s)` : t, x0 + tw(lab, B, 6.8), yy, {size: 6.8, w: w - tw(lab, B, 6.8)}); yy -= 9; });
      }
    }
    page.drawText(T(`Mon Bureau${App.circoPied()} · bilan du cycle ${c.code} · ${asmsN.length} assemblées · imprimé le ${api.dateLongue()}`), {x: M, y: 10, size: 6.5, font: R, color: mute});
    return doc.save();
  }

  // Territoires et Non parcourus du dernier cycle : repris de la dernière étude S-13 de chaque assemblée
  // (Non parcourus = territoires non parcourus depuis plus de 12 mois ou sans date, ⚫)
  // cycle qui contient une date (aaaa-mm-jj) ; après la fin du dernier cycle : le dernier cycle
  function cycleDe(date) {
    if (!date) return null; const cs = sortedCycles();
    const c = cs.find(x => { const p = cyclePeriode(x); return p && date >= p[0] && date <= p[1]; }); if (c) return c;
    const last = cs.at(-1), p = last && cyclePeriode(last); return p && date > p[1] ? last : null;
  }
  const etudesS13 = a => { const A = api.data.modules.territoires?.analyses || {}, K = App.terr?.K || ckey, k = Object.keys(A).find(x => K(x) === K(a)); return k ? (A[k] || []) : []; };
  // chaque étude S-13 va dans le cycle de sa date ; le cycle garde la plus récente de sa période
  function syncS13() {
    let n2 = 0; const cs = sortedCycles();
    for (const a of store().assemblees.filter(x => !isGroup(x))) {
      const parCycle = new Map();
      for (const r of etudesS13(a)) { if (!r || !(r.total >= 0) || !r.date) continue; const c = (r.cycle && cs.find(x => x.code === r.cycle)) || cycleDe(r.date); if (c && (!parCycle.has(c) || r.date > parCycle.get(c).date)) parCycle.set(c, r); }
      for (const c of cs) {
        c.valeurs ??= {}; const v = c.valeurs[a] ??= {}, r = parCycle.get(c);
        if (r) {
          c.s13 ??= {}; c.s13av ??= {};
          if (c.s13[a] === undefined && !c.s13av[a]) c.s13av[a] = {terr: v.terr ?? null, nonparc: v.nonparc ?? null};   // chiffre du classeur, rendu si l'étude change de cycle
          const np = r.counts?.p12 ?? null;
          if (n(v.terr) !== r.total || (np !== null && n(v.nonparc) !== np) || c.s13[a] !== r.date) { v.terr = r.total; if (np !== null) v.nonparc = np; c.s13[a] = r.date; n2++; }
        } else if (c.s13?.[a] !== undefined) {   // plus d'étude dans ce cycle : on rend le chiffre du classeur s'il est connu
          const av = c.s13av?.[a]; if (av) { v.terr = av.terr; v.nonparc = av.nonparc; delete c.s13av[a]; }
          delete c.s13[a]; n2++;
        }
      }
    }
    if (n2) api.save(); return n2;
  }
  function dashboard(el, state) {
    try { syncS13(); } catch (e) { console.warn(e); }
    const S = store(), cycles = sortedCycles();
    syncNvpro(cycles); syncFonctions();
    if (!cycles.length) {
      el.innerHTML = `<div class="page-head"><div><h1>📊 Circonscription</h1><p>Analyse par cycle, fiches d'assemblée et préparation des visites.</p></div></div>
        <div class="card stack" style="max-width:640px"><strong>Commencer</strong>
        <p class="small muted" style="margin:0">Importez votre classeur d'analyse (NM-01_Analyse.xlsx) : les onglets « ANALYSE 2026A, 2026B… » deviennent des cycles, et l'onglet « Assemblées » remplit les fiches.</p>
        <div class="row"><button class="btn primary" id="cImp">Importer le classeur d'analyse</button><button class="btn" id="cNew">Créer un cycle vide</button></div></div>`;
      api.$('#cImp', el).addEventListener('click', () => importFlow(() => dashboard(el, state)));
      api.$('#cNew', el).addEventListener('click', () => { if (!S.assemblees.length) S.assemblees = api.data.congregations.map(c => c.nom); newCycle(() => dashboard(el, state)); });
      return;
    }
    const c = cycles.find(x => x.id === state.cycle) || cycles.at(-1); state.cycle = c.id;
    const prev = prevCycle(c), tot = totals(c), ptot = prev ? totals(prev) : null;
    // Effectifs : la colonne PP (groupe Activité) y est aussi affichée, juste après Procl.
    const inds = IND.filter(i => i.g === state.group).flatMap(i => state.group === 'Effectifs' && i.k === 'procl' ? [i, IND.find(x => x.k === 'pp')] : [i]);
    // tableau : baptêmes repris de l'onglet Baptêmes quand le cycle n'en a pas (hors saisie)
    const cT = state.edit ? c : withBapt(c), pT = state.edit || !prev ? prev : withBapt(prev), totT = state.edit ? tot : totals(cT);
    const terr = state.group === 'Territoires', prOf = a => { const pc = proclCount(c, a); return pc.liste ? pc.n : n(c.valeurs[a]?.procl); };   // comme l'onglet Proclamateurs et Territoires S-13 : S-21 validées, sinon la liste, sinon le classeur

    const popTd = a => { const h = popOf(a), r = unPour(h, prOf(a)); return `<td style="text-align:right;white-space:nowrap">${h ? milliers(h) : '<span class="muted">—</span>'}</td><td style="text-align:right;white-space:nowrap">${r ? `1 pour <strong>${milliers(r)}</strong>` : '<span class="muted">—</span>'}</td>`; };
    const delta = (v, p) => {
      if (v === null || p === null || p === undefined || v === p) return '';
      const d = v - p; return `<span class="small" style="color:${d > 0 ? 'var(--ok)' : 'var(--danger)'};margin-left:3px">${d > 0 ? '+' : ''}${fmt(d)}</span>`;
    };
    // baptêmes : nombre de frères et de sœurs (onglet Baptêmes), quand il correspond au chiffre affiché
    const bcC = baptCycle(c);
    const frSo = (sx, ok) => { if (!sx || !ok || !(sx.f + sx.s)) return ''; const t = [sx.f ? `${sx.f} frère${sx.f > 1 ? 's' : ''}` : '', sx.s ? `${sx.s} sœur${sx.s > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
      return `<div class="small muted" style="font-weight:400">${t}</div>`; };
    const cell = (a, i) => {
      const v = n(cT.valeurs[a]?.[i.k]), p = pT ? n(pT.valeurs[a]?.[i.k]) : null;
      if (state.edit) return `<td><input type="number" min="0" step="1" data-a="${api.esc(a)}" data-k="${i.k}" value="${v ?? ''}" style="width:72px;padding:4px 6px"></td>`;
      const d13 = (i.k === 'terr' || i.k === 'nonparc') && c.s13?.[a] !== undefined ? c.s13[a] : null;
      const fs = i.k === 'bapt' && v ? frSo(bcC?.sexe?.[a], bcC?.par?.[a] === v) : '';
      return `<td style="text-align:right;white-space:nowrap"${d13 !== null ? ` title="Repris du S-13 étudié${d13 ? ' le ' + api.esc(new Date(d13 + 'T12:00').toLocaleDateString('fr-FR')) : ''} (onglet Territoires S-13)"` : ''}>${fmt(v)}${d13 !== null ? ' <span class="small muted">S-13</span>' : ''}${state.compare ? delta(v, p) : ''}${fs}</td>`;
    };
    el.innerHTML = `${header('dashboard')}<div class="page-head"><div><p style="margin:0" class="muted">${api.esc(c.libelle || 'Cycle ' + c.code)}</p></div>
      <div class="row"><select id="cCycle" style="width:auto">${cycles.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>Cycle ${x.code}</option>`).join('')}</select>
        <button class="btn" id="cNew">+ Cycle</button><button class="btn" id="cImp">Importer</button><button class="btn" id="cCsv">Exporter (CSV)</button><button class="btn" id="cPdf" title="Tous les indicateurs du cycle, par assemblée, sur une page A4 paysage">Bilan PDF du cycle</button><button class="btn" id="cFiches" title="La fiche de chaque assemblée (indicateurs du dernier cycle et fiche) dans un seul PDF">Fiches assemblées (PDF)</button>
        <button class="btn ${state.edit ? 'primary' : ''}" id="cEdit">${state.edit ? 'Terminer la saisie' : 'Saisir / corriger'}</button></div></div>
      <div class="grid" style="margin-bottom:16px">
        ${[['procl', 'Proclamateurs'], ['pp', 'Pionniers permanents'], ['sem', 'Assistance semaine'], ['bapt', 'Baptêmes']].map(([k, lab]) => `
          ${k === 'bapt' && tot.bapt === null && baptCycle(c) ? `<div class="card"><div class="muted small">${lab}</div><div class="stat">${baptCycle(c).total}</div><div class="small muted">d’après les assemblées de circonscription du cycle</div></div>` : `<div class="card"><div class="muted small">${lab}</div><div class="stat">${fmt(tot[k]) || '—'}</div>
          <div class="small muted">${tot.$n[k]}/${counted().length} assemblées renseignées${(() => { const cd = commonDelta(c, prev, k); return cd ? `<br>${cd.d >= 0 ? '+' : ''}${fmt(cd.d)} par rapport à ${prev.code} (sur ${cd.cnt} assemblée${cd.cnt > 1 ? 's' : ''} comparable${cd.cnt > 1 ? 's' : ''})` : ''; })()}</div></div>`}`).join('')}
      </div>
      ${(() => {   // baptêmes des deux assemblées de circonscription de l'année de service du cycle
        const B0 = S.baptemes || [], yc = +(/(\d{4})/.exec(c.code || c.libelle || '') || [])[1], anC = yc ? yc - 1 : anneeServ(new Date().toISOString().slice(0, 10));
        const L = B0.filter(a => a.date && anneeServ(a.date) === anC).sort((a, b) => a.date.localeCompare(b.date));
        const fsx = l => { const f = l.filter(x => x.sexe === 'Frère').length, s2 = l.filter(x => x.sexe === 'Sœur').length; return `${f} frère${f > 1 ? 's' : ''} · ${s2} sœur${s2 > 1 ? 's' : ''}`; };
        const all = L.flatMap(a => a.baptises || []), manque = Object.keys(AC_TYPES).filter(t => !L.some(a => a.type === t));
        const prevN = B0.filter(a => a.date && anneeServ(a.date) === anC - 1).reduce((t, a) => t + (a.baptises || []).length, 0);
        const asmL = [...new Set(all.map(x => S.assemblees.find(a => ckey(a) === ckey(x.asm || '')) || x.asm || '—'))].sort((a, b) => a.localeCompare(b, 'fr'));
        const nb = (a, asm) => (a.baptises || []).filter(x => (S.assemblees.find(q => ckey(q) === ckey(x.asm || '')) || x.asm || '—') === asm).length;
        return `<div class="card stack" style="margin-bottom:16px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Baptêmes aux assemblées de circonscription — année de service ${anLib(anC)}</strong><a href="#/circonscription/baptemes" class="small">Saisir dans l’onglet Baptêmes →</a></div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px">
            <div class="card" style="padding:10px 14px;background:#eef4fb"><div class="small muted">Total ${anLib(anC)}</div><div style="font-size:1.6rem;font-weight:700">${all.length}</div><div class="small muted">${fsx(all)}${prevN ? `<br>${anLib(anC - 1)} : ${prevN}` : ''}</div></div>
            ${[...L.map(a => a.type), ...manque].filter((t, i, z) => z.indexOf(t) === i).map(t => { const a = L.find(x => x.type === t); return a ? `<div class="card" style="padding:10px 14px"><div class="small muted" title="${api.esc(AC_TYPES[t])}">${t} · ${api.esc(jourCourt(a.date))}${a.lieu ? ' · ' + api.esc(a.lieu) : ''}</div><div style="font-size:1.6rem;font-weight:700">${(a.baptises || []).length}</div><div class="small muted">${fsx(a.baptises || [])}</div></div>`
              : `<div class="card" style="padding:10px 14px"><div class="small muted" title="${api.esc(AC_TYPES[t])}">${t}</div><div class="small muted" style="margin-top:8px">Pas encore saisie</div></div>`; }).join('')}</div>
          ${asmL.length ? `<div class="table-wrap"><table class="list zebra"><thead><tr><th>Assemblée</th>${L.map(a => `<th style="text-align:right">${a.type}</th>`).join('')}<th style="text-align:right">Total</th></tr></thead><tbody>
            ${asmL.map(asm => `<tr><td>${api.esc(asm)}</td>${L.map(a => `<td style="text-align:right">${nb(a, asm) || ''}</td>`).join('')}<td style="text-align:right;font-weight:600">${L.reduce((t, a) => t + nb(a, asm), 0)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${manque.length && L.length ? `<p class="small muted" style="margin:0">${manque.join(' et ')} : pas encore enregistrée pour ${anLib(anC)}.</p>` : !L.length ? `<p class="small muted" style="margin:0">Aucune assemblée de circonscription enregistrée pour ${anLib(anC)}.</p>` : ''}</div>`;
      })()}
      <div class="tabs">${GROUPS.map(g => `<button data-g="${g}" class="${g === state.group ? 'active' : ''}">${g}</button>`).join('')}
        <label class="row small" style="margin-left:auto;padding:0 8px"><input type="checkbox" id="cGrp" ${state.groups ? 'checked' : ''}> Compter les groupes dans les totaux</label>
        <label class="row small" style="padding:0 8px"><input type="checkbox" id="cCmp" ${state.compare ? 'checked' : ''} ${prev ? '' : 'disabled'}> Écart avec ${prev ? prev.code : 'le cycle précédent'}</label></div>
      <div class="table-wrap"><table class="list zebra"><thead><tr><th>Assemblée</th>${inds.map(i => `<th style="text-align:right" title="${api.esc(i.t || i.l)}">${api.esc(i.l)}</th>`).join('')}${terr ? '<th style="text-align:right" title="Habitants du territoire (Territoires S-13, sinon fiche de l’assemblée)">Population</th><th style="text-align:right" title="Habitants divisés par le nombre de proclamateurs du cycle">1 procl. pour</th>' : ''}${terr ? '' : '<th>Remarques</th>'}</tr></thead><tbody>
        ${S.assemblees.map(a => `<tr><td style="white-space:nowrap">${isGroup(a) ? '<span class="muted">↳ </span>' : ''}<a href="#/circonscription/assemblee/${encodeURIComponent(a)}">${api.esc(a)}</a>${badges(a) ? '<div style="margin-top:2px;white-space:normal">' + badges(a) + '</div>' : ''}</td>${inds.map(i => cell(a, i)).join('')}${terr ? (isGroup(a) ? '<td></td><td></td>' : popTd(a)) : ''}
          ${terr ? '' : `<td class="small muted">${state.edit ? `<input type="text" data-note="${api.esc(a)}" value="${api.esc(c.notes[a] || '')}" style="min-width:200px;padding:4px 6px">` : api.esc(c.notes[a] || '')}</td>`}</tr>`).join('')}
        <tr style="font-weight:700;background:var(--bg)"><td>Total circonscription</td>${inds.map(i => { const cd = state.compare ? commonDelta(c, prev, i.k) : null; const full = tot.$n[i.k] === counted().length;
          return `<td style="text-align:right;white-space:nowrap">${fmt(totT[i.k])}${cd && cd.d ? `<span class="small" style="color:${cd.d > 0 ? 'var(--ok)' : 'var(--danger)'};margin-left:3px">${cd.d > 0 ? '+' : ''}${fmt(cd.d)}</span>` : ''}${totT[i.k] !== null && totT.$n[i.k] !== counted().length ? `<div class="small muted" style="font-weight:400">${totT.$n[i.k]}/${counted().length}</div>` : ''}${i.k === 'bapt' && totT[i.k] && bcC ? (() => { const t = Object.values(bcC.sexe || {}).reduce((o, x) => ({f: o.f + x.f, s: o.s + x.s}), {f: 0, s: 0}); return frSo(t, bcC.total === totT[i.k]); })() : ''}</td>`; }).join('')}${terr ? (() => { let h = 0, pr = 0, k = 0; for (const a of counted().filter(x => !isGroup(x))) { const v = popOf(a), q = prOf(a); if (v && q) { h += v; pr += q; k++; } } const r = unPour(h, pr);
            return `<td style="text-align:right;white-space:nowrap">${h ? milliers(h) : ''}${h && k < counted().filter(x => !isGroup(x)).length ? `<div class="small muted" style="font-weight:400">${k} assemblées</div>` : ''}</td><td style="text-align:right;white-space:nowrap">${r ? `1 pour ${milliers(r)}` : ''}</td>`; })() : ''}
          ${terr ? '' : `<td class="small muted" style="font-weight:400">${state.groups ? 'groupes compris' : 'hors groupes'} · écarts calculés sur les assemblées renseignées aux deux cycles</td>`}</tr>
        <tr class="small muted"><td>% des proclamateurs / territoires</td>${inds.map(i => `<td style="text-align:right">${RATIO[i.k] ? (() => { let a = 0, b = 0; for (const x of counted()) { const v = n(c.valeurs[x]?.[i.k]), d = n(c.valeurs[x]?.[RATIO[i.k]]); if (v !== null && d) { a += v; b += d; } } return b ? pct(a, b) : ''; })() : ''}</td>`).join('')}${terr ? '<td></td><td></td>' : '<td></td>'}</tr>
        <tr class="small muted"><td>Moyenne par assemblée</td>${inds.map(i => { const vals = S.assemblees.filter(a => !isGroup(a)).map(a => n(cT.valeurs[a]?.[i.k])).filter(v => v !== null); return `<td style="text-align:right">${vals.length ? fmt(vals.reduce((s, v) => s + v, 0) / vals.length) : ''}</td>`; }).join('')}${terr ? '<td></td><td></td>' : '<td></td>'}</tr>
      </tbody></table></div>
      <div class="stack" style="margin-top:20px">
        <div class="card stack"><div class="row" style="justify-content:space-between"><strong>Évolution de la circonscription</strong>
          <select id="cEvo" style="width:auto">${IND.map(i => `<option value="${i.k}" ${i.k === state.evo ? 'selected' : ''}>${api.esc(i.t || i.l)}</option>`).join('')}</select></div>
          ${(() => {
            const k = state.evo, lab = IND.find(i => i.k === k).t || IND.find(i => i.k === k).l;
            const common = counted().filter(a => cycles.every(x => n(x.valeurs[a]?.[k]) !== null));
            const series = [{name: 'Total des assemblées renseignées', values: cycles.map(x => totals(x)[k])}];
            if (common.length && common.length < counted().length) series.push({name: `Mêmes ${common.length} assemblées à chaque cycle`, values: cycles.map(x => totals(x, a => common.includes(a))[k])});
            return lineChart(cycles.map(x => `${x.code} (${totals(x).$n[k]}/${counted().length})`), series, {title: `${lab} — par cycle (entre parenthèses : assemblées renseignées)`});
          })()}</div>
        <div class="card stack"><div class="row" style="justify-content:space-between"><strong>Comparaison des assemblées (${c.code})</strong>
          <select id="cBar" style="width:auto">${IND.map(i => `<option value="${i.k}" ${i.k === state.bar ? 'selected' : ''}>${api.esc(i.t || i.l)}</option>`).join('')}
            <option value="%sem" ${state.bar === '%sem' ? 'selected' : ''}>Assistance semaine en % des proclamateurs</option>
            <option value="%pp" ${state.bar === '%pp' ? 'selected' : ''}>Pionniers permanents en % des proclamateurs</option></select></div>
          ${(() => {
            const asm = S.assemblees.filter(a => !isGroup(a));
            if (state.bar.startsWith('%')) {
              const k = state.bar.slice(1), r = (cy, a) => { const v = n(cy?.valeurs[a]?.[k]), d = n(cy?.valeurs[a]?.procl); return v !== null && d ? Math.round(v / d * 100) : null; };
              return barChart(asm.map(a => ({label: a, value: r(c, a), prev: prev ? r(prev, a) : null})).sort((x, y) => (y.value ?? -1) - (x.value ?? -1)), {title: state.bar === '%sem' ? 'Assistance semaine / proclamateurs' : 'PP / proclamateurs', ratio: true});
            }
            return barChart(asm.map(a => ({label: a, value: n(c.valeurs[a]?.[state.bar]), prev: prev ? n(prev.valeurs[a]?.[state.bar]) : null})).sort((x, y) => (y.value ?? -1) - (x.value ?? -1)), {title: IND.find(i => i.k === state.bar).t || IND.find(i => i.k === state.bar).l});
          })()}</div>
      </div>
      <div class="row" style="margin-top:16px"><button class="btn small danger" id="cDel">Supprimer le cycle ${c.code}</button></div>`;
    const redraw = () => dashboard(el, state);
    bindHeader(el);
    api.$('#cCycle', el).addEventListener('change', e => { state.cycle = e.target.value; redraw(); });
    api.$$('[data-g]', el).forEach(b => b.addEventListener('click', () => { state.group = b.dataset.g; redraw(); }));
    api.$('#cCmp', el).addEventListener('change', e => { state.compare = e.target.checked; redraw(); });
    api.$('#cGrp', el).addEventListener('change', e => { state.groups = e.target.checked; redraw(); });
    api.$('#cEvo', el).addEventListener('change', e => { state.evo = e.target.value; redraw(); });
    api.$('#cBar', el).addEventListener('change', e => { state.bar = e.target.value; redraw(); });
    api.$('#cImp', el).addEventListener('click', () => importFlow(redraw));
    api.$('#cNew', el).addEventListener('click', () => newCycle(nc => { state.cycle = nc.id; state.edit = true; redraw(); }));
    api.$('#cEdit', el).addEventListener('click', () => { state.edit = !state.edit; if (!state.edit) api.toast('Saisie enregistrée'); redraw(); });
    api.$('#cFiches', el).addEventListener('click', async () => {
      try { const {PDFDocument} = window.PDFLib, out = await PDFDocument.create();
        for (const a of store().assemblees.filter(x => !isGroup(x))) { const src = await PDFDocument.load(await ficheAsmPdf(a)); for (const pg of await out.copyPages(src, src.getPageIndices())) out.addPage(pg); }
        out.setTitle('Fiches assemblées'); api.download(App.pdf.fileName('Fiches assemblées') + '.pdf', await out.save(), 'application/pdf'); }
      catch (e) { console.error(e); api.toast('PDF impossible : ' + e.message, 'error'); } });
    api.$('#cPdf', el).addEventListener('click', async () => {
      try { api.download(App.pdf.fileName(`Bilan circonscription ${c.code}`) + '.pdf', await cyclePdf(c, state.groups), 'application/pdf'); }
      catch (e) { console.error(e); api.toast('PDF impossible : ' + e.message, 'error'); }
    });
    api.$('#cCsv', el).addEventListener('click', () => {
      const rows = [['Assemblée', ...IND.map(i => i.t || i.l), 'Remarques']];
      for (const a of S.assemblees) rows.push([a, ...IND.map(i => fmt(n(c.valeurs[a]?.[i.k]))), c.notes[a] || '']);
      rows.push(['Total (hors groupes)', ...IND.map(i => fmt(tot[i.k])), '']);
      const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
      api.download(`Analyse circonscription ${c.code}.csv`, new Blob([csv], {type: 'text/csv'}));
    });
    api.$('#cDel', el).addEventListener('click', async () => {
      if (!await api.confirm('Supprimer le cycle', `Supprimer définitivement le cycle ${c.code} et toutes ses valeurs ?`, 'Supprimer', true)) return;
      S.cycles = S.cycles.filter(x => x.id !== c.id); state.cycle = null; api.save(); redraw();
    });
    el.onchange = null;
    if (state.edit) {
      el.onchange = (e => {
        const t = e.target;
        if (t.dataset.k) { const v = t.value === '' ? null : Number(t.value); c.valeurs[t.dataset.a] ??= {}; if (v === null) delete c.valeurs[t.dataset.a][t.dataset.k]; else c.valeurs[t.dataset.a][t.dataset.k] = v; api.save(); }
        if (t.dataset.note !== undefined) { const v = t.value.trim(); if (v) c.notes[t.dataset.note] = v; else delete c.notes[t.dataset.note]; api.save(); }
      });
    }
  }

  /* ---------- Fiche d'assemblée ---------- */
  // Particularités d'une assemblée : référente aumônerie en prison, groupes d'expression étrangère
  // « aumRef » est distinct du champ texte « aumonerie » de la fiche (importé du classeur, souvent « - ») ;
  // tant qu'il n'est pas réglé, on le déduit de la mention « Ass. Référente » dans ce texte
  function particul(name) {
    const f = store().fiches?.[name] || {}, txt = String(f.aumonerie || '');
    const auto = /r[ée]f[ée]rente/i.test(txt);
    const lieuAuto = auto ? (txt.split(/\n/).map(x => x.trim()).find(x => /(centre|maison|prison|p[ée]nitentiaire)/i.test(x)) || '') : '';
    return {aum: f.aumRef ?? auto, lieu: f.aumLieu ?? lieuAuto, groupes: f.groupes || []};
  }
  function badges(name) {
    const x = particul(name), b = [];
    if (x.aum) b.push(`<span class="pill" style="background:#efe3ff;color:#4b2a7a;border-color:#c9b0ec" title="Assemblée référente pour l’aumônerie en prison${x.lieu ? ' : ' + api.esc(x.lieu) : ''}">Aumônerie${x.lieu ? ' · ' + api.esc(x.lieu) : ''}</span>`);
    for (const g of x.groupes) b.push(`<span class="pill" style="background:#e3f4ea;color:#1d5a35;border-color:#a9d5b8" title="Groupe d’expression étrangère">${api.esc(g)}</span>`);
    return b.join(' ');
  }
  function particulCard(name) {
    const x = particul(name);
    return `<div class="card" style="margin-bottom:16px"><strong>Particularités de l’assemblée</strong>
      <div class="row" style="margin-top:10px;gap:16px;align-items:center">
        <label class="row small" style="gap:6px"><input type="checkbox" id="pcAum" ${x.aum ? 'checked' : ''}> Assemblée référente pour l’aumônerie en prison</label>
        <input id="pcLieu" placeholder="Établissement (ex. centre pénitentiaire…)" value="${api.esc(x.lieu)}" style="max-width:300px;${x.aum ? '' : 'display:none'}">
      </div>
      <div style="margin-top:10px"><div class="small muted" style="margin-bottom:4px">Groupes d’expression étrangère</div>
        <div class="row" style="gap:6px;flex-wrap:wrap">${x.groupes.map(g => `<span class="pill" style="background:#e3f4ea;color:#1d5a35">${api.esc(g)} <a href="#" data-delgrp="${api.esc(g)}" style="color:#c00;text-decoration:none" title="Retirer">×</a></span>`).join('')}
          <input id="pcGrp" placeholder="Ajouter un groupe (ex. anglais, roumain, LSF…)" style="max-width:260px"><button class="btn" id="pcGrpAdd">Ajouter</button></div></div></div>`;
  }
  function bindParticul(el, name, redraw) {
    const f = () => store().fiches[name] ??= {};
    api.$('#pcAum', el).onchange = e => { f().aumRef = e.target.checked; api.save(); redraw(); };
    api.$('#pcLieu', el).onchange = e => { f().aumLieu = e.target.value.trim(); api.save(); redraw(); };
    const add = () => { const v = api.$('#pcGrp', el).value.trim(); if (!v) return; const g = /^groupe/i.test(v) ? v : 'Groupe ' + v; f().groupes = [...new Set([...(f().groupes || []), g])]; api.save(); redraw(); };
    api.$('#pcGrpAdd', el).onclick = add;
    api.$('#pcGrp', el).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    for (const a of api.$$('[data-delgrp]', el)) a.onclick = e => { e.preventDefault(); f().groupes = (f().groupes || []).filter(g => g !== a.dataset.delgrp); api.save(); redraw(); };
  }

  // Documents joints à une assemblée (une seule version gardée par type ; stockés chiffrés à part, synchronisés un par un)
  const docKinds = () => { const pr = api.data.settings.profil || {};
    return [{k: 'organigramme', l: 'Organigramme'}, {k: 'groupes', l: 'Groupes de prédication', pl: true},
      {k: 'progMoi', l: `Programme de prédication — ${pr.prenom || 'moi'}`, mail: true}, {k: 'progEpouse', l: `Programme de prédication — ${pr.epouse || 'mon épouse'}`, mail: true},
      {k: 'semaine', l: 'Programme de la semaine spéciale', mail: true}]; };
  const DOC_ACCEPT = '.pdf,.xlsx,.xls,.docx,.doc,application/pdf';
  const kSize = b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(b / 1024)) + ' Ko';
  const docIcon = d => /pdf/.test(d.type) || /\.pdf$/i.test(d.name) ? '📕' : /sheet|excel/.test(d.type) || /\.xlsx?$/i.test(d.name) ? '📗' : /word/.test(d.type) || /\.docx?$/i.test(d.name) ? '📘' : '📄';
  function docsCard(name) {
    const row = kd => {
      const d = api.docs.list({asm: name, kind: kd.k}).sort((a, b) => b.date.localeCompare(a.date))[0];
      return `<div class="row" style="gap:10px;align-items:center;padding:6px 0;border-top:1px solid var(--line, #e5e5e5)">
        <div style="min-width:190px"><strong>${kd.l}</strong></div>
        ${d ? `<div style="flex:1;min-width:0">${docIcon(d)} <span title="${api.esc(d.name)}">${api.esc(d.name)}</span> <span class="small muted">· ${kSize(d.size)} · importé le ${api.dateCourte(d.date)}</span> <span class="small muted" data-docwait="${d.id}"></span></div>
          <button class="btn" data-docopen="${d.id}">Ouvrir</button>${kd.k === 'organigramme' ? `<button class="btn primary" data-docread="${d.id}">Lire les responsabilités</button>` : ''}<button class="btn${kd.mail ? ' primary' : ''}" data-docmail="${d.id}" title="Envoyer par mail">✉︎ Envoyer</button><button class="btn" data-docadd="${kd.k}">Remplacer</button><button class="btn" data-docdel="${d.id}" title="Retirer ce document">✕</button>`
          : `<div style="flex:1" class="small muted">Aucun document</div><button class="btn" data-docadd="${kd.k}">Ajouter (PDF, Excel, Word)</button>`}
      </div>`;
    };
    return `<div class="card" style="margin-bottom:16px"><strong>Documents de l’assemblée</strong>
      <div style="margin-top:8px">${docKinds().map(row).join('')}</div>
      <p class="small muted" style="margin:6px 0 0">Seule la dernière version est gardée. Les documents sont chiffrés sur l’appareil et inclus dans les sauvegardes et la synchronisation.</p></div>`;
  }
  // Document importé sur un autre appareil : on tente une synchronisation avant d'abandonner
  async function docBlob(id) {
    let blob = await api.docs.blob(id);
    if (!blob && App.dropbox && await App.dropbox.connected()) { api.toast('Récupération du document depuis Dropbox…'); await App.dropbox.sync({quiet: true}); blob = await api.docs.blob(id); }
    return blob;
  }
  const NOT_HERE = 'Document pas encore dans Dropbox : il a été importé sur un autre appareil. Ouvrez Mon Bureau sur cet appareil-là (Paramètres › Synchroniser maintenant), puis réessayez ici — ou importez de nouveau le fichier ici avec « Remplacer ».';
  function bindDocs(el, name, redraw) {
    for (const b of api.$$('[data-docadd]', el)) b.addEventListener('click', async () => {
      const kind = b.dataset.docadd, file = await api.pickFile(DOC_ACCEPT); if (!file) return;
      if (!/\.(pdf|xlsx?|docx?)$/i.test(file.name)) return api.toast('Choisissez un fichier PDF, Excel ou Word.', 'error');
      if (file.size > 15 * 1048576) return api.toast(`Fichier trop volumineux (${kSize(file.size)}) : 15 Mo au maximum.`, 'error');
      const old = api.docs.list({asm: name, kind});
      await api.docs.add(file, {asm: name, kind});
      for (const d of old) await api.docs.remove(d.id);
      const kl = docKinds().find(x => x.k === kind); api.toast(`${kl.l} enregistré${kl.pl ? 's' : ''}`); redraw();
      if (kind === 'organigramme' && /\.(pdf|xlsx|docx)$/i.test(file.name)) { const nd = api.docs.list({asm: name, kind})[0]; if (nd) readOrganigramme(name, nd.id, redraw); }
    });
    for (const b of api.$$('[data-docopen]', el)) b.addEventListener('click', () => {
      const d = api.docs.list().find(x => x.id === b.dataset.docopen); if (!d) return;
      const isPdf = /pdf/.test(d.type), win = isPdf ? window.open('about:blank', '_blank') : null;   // ouvert pendant le clic (Safari)
      docBlob(d.id).then(blob => {
        if (!blob) { if (win) win.close(); return api.toast(NOT_HERE, 'error'); }
        if (win) win.location = URL.createObjectURL(blob); else api.download(d.name, blob);
      }).catch(e => { if (win) win.close(); api.toast('Ouverture impossible : ' + e.message, 'error'); });
    });
    for (const b of api.$$('[data-docdel]', el)) b.addEventListener('click', async () => {
      const d = api.docs.list().find(x => x.id === b.dataset.docdel); if (!d) return;
      if (!(await api.confirm('Retirer le document', `Retirer « ${d.name} » de ${name} ?`, 'Retirer', true))) return;
      await api.docs.remove(d.id); redraw();
    });
    for (const b of api.$$('[data-docread]', el)) b.addEventListener('click', () => readOrganigramme(name, b.dataset.docread, redraw));
    for (const b of api.$$('[data-docmail]', el)) b.addEventListener('click', () => mailDoc(name, b.dataset.docmail));
    for (const s of api.$$('[data-docwait]', el)) api.docs.available(s.dataset.docwait).then(ok => { if (!ok) s.textContent = '· en attente de synchronisation'; });
  }

  // Organigramme : le Comité de service et les services que chacun supervise
  const SUPERVISION = [
    {chef: 'CCA', titre: 'Coordinateur du collège des anciens', services: [['Accueil', 'Préposés à l’accueil'], ['Discours publics', 'Programme des discours publics'], ['Audio/vidéo', 'Équipe audio-vidéo', [['Micros', 'Micros'], ['Scène', 'Scène']]]],
      aussi: 'Présidents du discours public et lecteurs de La Tour de Garde · communications à l’assemblée · audits des comptes'},
    {chef: 'Secrétaire', titre: 'Secrétaire', services: [['Comptes', 'Préposé aux comptes']], aussi: 'Questions liées aux assemblées régionales'},
    {chef: 'Resp. Prédication', titre: 'Responsable de la prédication', services: [['Publications', 'Préposé aux publications'], ['Territoires', 'Préposé aux territoires']], aussi: ''}];
  const AUTRES_RESP = ['TG', 'VCM', 'Conseiller adj.', 'Aumônier', 'CLH', 'Comité de gestion', 'Entretien', 'LDC', 'Télévolontaire'];
  function organi(asm) {
    const mem = members(asm).filter(p => !['Radié', 'Démission'].includes(p.fonction));
    const who = r => ({main: mem.filter(p => (p.resp || []).includes(r)), adj: mem.filter(p => (p.resp || []).includes(r + ' adj.'))});
    const blocks = SUPERVISION.map(b => ({...b, chefs: who(b.chef), svc: b.services.map(([r, l, sub]) => ({r, l, ...who(r), sub: (sub || []).map(([r2, l2]) => ({r: r2, l: l2, ...who(r2)}))}))}));
    const autres = AUTRES_RESP.map(r => ({r, ...who(r)})).filter(x => x.main.length || x.adj.length);
    const manque = [...blocks.filter(b => !b.chefs.main.length).map(b => b.titre), ...blocks.flatMap(b => b.svc.filter(x => !x.main.length).map(x => x.l))];
    const doublons = [...blocks.filter(b => b.chefs.main.length > 1).map(b => b.titre), ...['TG', 'VCM'].filter(r => who(r).main.length > 1)];
    return {blocks, autres, manque, doublons, any: mem.some(p => (p.resp || []).length)};
  }
  function organiCard(name) {
    const od = api.docs.list({asm: name, kind: 'organigramme'})[0];
    const readBtn = od ? `<div style="margin-top:8px"><button class="btn primary" data-docread="${od.id}">Mettre à jour d’après l’organigramme importé (${api.esc(od.name)})</button></div>` : '';
    const o = organi(name), fn = p => `${api.esc(p.prenom || '')} ${api.esc((p.nom || '').toUpperCase())}`;
    const who = x => [...x.main.map(fn), ...x.adj.map(p => `<span class="muted">${fn(p)} (adj.)</span>`)].join(', ') || '<span style="color:var(--danger,#c00)">à pourvoir</span>';
    if (!o.any) return `<div class="card" style="margin-bottom:16px"><strong>Organigramme — Comité de service</strong>
      <p class="small muted" style="margin:6px 0 0">Aucune responsabilité notée pour cette assemblée. Importez l’organigramme ci-dessus puis « Lire les responsabilités », ou ajoutez-les dans l’étude des proclamateurs.</p>${readBtn}</div>`;
    return `<div class="card" style="margin-bottom:16px"><strong>Organigramme — Comité de service</strong>
      ${o.manque.length ? `<div class="notice warn small" style="margin-top:8px">À pourvoir ou non renseigné : <strong>${o.manque.map(api.esc).join(', ')}</strong></div>` : '<div class="small" style="margin-top:6px;color:#1d5a35">✓ Comité de service et services supervisés tous renseignés</div>'}
      ${o.doublons.length ? `<div class="notice danger small" style="margin-top:6px">Plusieurs frères notés comme : <strong>${o.doublons.map(api.esc).join(', ')}</strong> (vérifiez)</div>` : ''}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin-top:10px">
      ${o.blocks.map(b => `<div style="border:1px solid var(--line,#e2e4e8);border-radius:8px;padding:8px 10px;background:#f7fafd">
        <div class="small muted">${api.esc(b.titre)}</div><div style="font-weight:600;margin-bottom:6px">${who(b.chefs)}</div>
        <div class="small" style="margin-bottom:2px">Supervise :</div>
        <ul class="small" style="margin:0 0 4px 16px;padding:0">${b.svc.map(x => `<li><span class="muted">${api.esc(x.l)} :</span> ${who(x)}${x.sub.length ? `<ul style="margin:0 0 0 14px;padding:0">${x.sub.map(y => `<li><span class="muted">${api.esc(y.l)} :</span> ${y.main.length || y.adj.length ? who(y) : '<span class="muted">non renseigné</span>'}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>
        ${b.aussi ? `<div class="small muted">Aussi : ${api.esc(b.aussi)}</div>` : ''}</div>`).join('')}
      </div>
      ${o.autres.length ? `<div class="small" style="margin-top:8px"><span class="muted">Autres responsabilités :</span> ${o.autres.map(x => `<strong>${api.esc(x.r)}</strong> ${who(x)}`).join(' · ')}</div>` : ''}${o.manque.length || o.doublons.length ? readBtn : ''}</div>`;
  }

  // Envoi d'un document par mail : rien ne part sans vous — l'application prépare le message, vous l'envoyez depuis votre messagerie
  async function mailDoc(name, docId) {
    const d = api.docs.list().find(x => x.id === docId); if (!d) return;
    const blob = await docBlob(docId); if (!blob) return api.toast(NOT_HERE, 'error');
    const kl = docKinds().find(x => x.k === d.kind) || {l: 'Document'}, pr = api.data.settings.profil || {};
    const fn = p => `${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim();
    const mem = members(name).filter(p => p.email);
    const DEF = d.kind?.startsWith('prog') ? ['CCA', 'Resp. Prédication'] : ['CCA'];
    const KEY = ['CCA', 'Secrétaire', 'Resp. Prédication'];
    const rank = p => { const i = KEY.findIndex(r => (p.resp || []).includes(r)); return i < 0 ? 9 : i; };
    const cand = mem.filter(p => rank(p) < 9 || p.fonction === 'Ancien').sort((a, b) => rank(a) - rank(b) || String(a.nom).localeCompare(String(b.nom), 'fr'));
    const qui = d.kind === 'progMoi' ? pr.prenom : d.kind === 'progEpouse' ? pr.epouse : '';
    const sujet = d.kind?.startsWith('prog') ? `Programme de prédication${qui ? ' de ' + qui : ''} — ${name}` : `${kl.l} — ${name}`;
    const quoi = d.kind === 'progMoi' ? 'mon programme de prédication' : d.kind === 'progEpouse' ? `le programme de prédication${qui ? ' de ' + qui : ' de mon épouse'}`
      : d.kind === 'semaine' ? 'le programme de la semaine spéciale' : `le document « ${kl.l} »`;
    const corps = `Bonjour,\n\nVeuillez trouver ci-joint ${quoi} pour l’assemblée de ${name}.\n\nFraternellement,\n${[pr.prenom, pr.nom].filter(Boolean).join(' ')}`;
    const mk = 'circo-' + (d.kind || 'doc'), mvars = {assemblee: name, quoi, qui, signature: [pr.prenom, pr.nom].filter(Boolean).join(' ')}, origine = {subj: sujet, body: corps};
    const ap = App.mailer.appliquer(mk, sujet, corps, mvars);
    const canShare = !!(navigator.canShare && navigator.canShare({files: [new File([blob], d.name, {type: blob.type})]}));
    const body = `<p class="small muted" style="margin-top:0">${docIcon(d)} <strong>${api.esc(d.name)}</strong> · ${kSize(d.size)}</p>
      <div class="small" style="margin-bottom:4px"><strong>Destinataires</strong> (adresses de l’annuaire)</div>
      ${cand.length ? `<div style="max-height:180px;overflow:auto;border:1px solid var(--line,#e2e4e8);border-radius:6px;padding:4px 8px">${cand.map(p => `<label class="row small" style="gap:6px;padding:2px 0"><input type="checkbox" data-to="${api.esc(p.email)}" ${(p.resp || []).some(r => DEF.includes(r)) ? 'checked' : ''}> ${api.esc(fn(p))} <span class="muted">${api.esc((p.resp || []).filter(r => KEY.includes(r)).join(', ') || p.fonction || '')} · ${api.esc(p.email)}</span></label>`).join('')}</div>`
        : `<p class="small muted">Aucun ancien de ${api.esc(name)} n’a d’adresse mail dans l’annuaire.</p>`}
      <label class="field" style="margin-top:8px"><span>Autres adresses (séparées par des virgules)</span><input type="text" id="mOther" placeholder="ex. : prenom.nom@exemple.fr"></label>
      <label class="field"><span>Objet</span><input type="text" id="mSubj" value="${api.esc(ap.subj)}"></label>
      <label class="field"><span>Message</span><textarea id="mBody" rows="7">${api.esc(ap.body)}</textarea></label>${App.mailer.noteRetenu(ap)}
      <p class="small muted" style="margin:6px 0 0">${canShare ? '« Partager avec la pièce jointe » ouvre le choix de l’application (Mail, Gmail…) avec le PDF déjà joint ; les adresses sont copiées : collez-les dans « À ». ' : ''}« ${App.mailer.libelle()} » prépare le mail avec les destinataires et télécharge le fichier : joignez-le avant d’envoyer.</p>`;
    const read = el => ({to: [...api.$$('input[data-to]:checked', el).map(i => i.dataset.to), ...api.$('#mOther', el).value.split(/[,;\s]+/).filter(x => /@/.test(x))],
      subj: api.$('#mSubj', el).value, body: api.$('#mBody', el).value});
    await api.modal({title: 'Envoyer par mail', body, wide: true, actions: [
      {label: 'Annuler', value: null},
      App.mailer.actionOrigine(mk, origine),
      {label: App.mailer.libelle(), onClick: el => { const m = read(el); App.mailer.retenir(mk, m.subj, m.body, mvars, origine); return App.mailer.envoyer({to: m.to, subj: m.subj, body: m.body, blob, fileName: d.name}); }},
      ...(canShare ? [{label: 'Partager avec la pièce jointe', kind: 'primary', onClick: el => { const m = read(el); App.mailer.retenir(mk, m.subj, m.body, mvars, origine);
        if (m.to.length && navigator.clipboard) navigator.clipboard.writeText(m.to.join(', ')).catch(() => {});
        navigator.share({files: [new File([blob], d.name, {type: blob.type || 'application/pdf'})], title: m.subj, text: m.body})
          .then(() => api.toast(m.to.length ? 'Adresses copiées : collez-les dans « À » avant d’envoyer.' : 'Partage ouvert'))
          .catch(e => { if (e.name !== 'AbortError') api.toast('Partage impossible : ' + e.message, 'error'); });
        return 'share'; }}] : [])]});
  }

  // Lecture d'un organigramme : propose les responsabilités trouvées, à valider frère par frère
  async function readOrganigramme(name, docId, redraw) {
    const d = api.docs.list().find(x => x.id === docId); if (!d) return;
    let res, freres;
    try {
      const blob = await docBlob(docId); if (!blob) return api.toast(NOT_HERE, 'error');
      if (/\.(xls|doc)$/i.test(d.name)) return api.toast('Ancien format Excel/Word (.xls/.doc) : enregistrez-le en .xlsx ou .docx, ou en PDF.', 'error');
      freres = members(name).filter(p => p.civilite !== 'Sœur');
      if (!freres.length) return api.toast(`Aucun frère de ${name} dans l’annuaire : importez d’abord la liste de l’assemblée.`, 'error');
      res = App.organigramme.parse(await App.files.readLayout(new File([blob], d.name, {type: d.type})), freres);
    } catch (e) { return api.toast('Lecture impossible : ' + e.message, 'error'); }
    const ROLESET = new Set(App.organigramme.ROLES.flatMap(r => [r, r + ' adj.']));
    const found = new Map(res.result.map(r => [r.pid, r.roles]));
    const fullName = p => `${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim();
    const rows = freres.filter(p => found.has(p.id) || (p.resp || []).some(r => ROLESET.has(r)))
      .sort((a, b) => (found.has(b.id) - found.has(a.id)) || String(a.nom).localeCompare(String(b.nom), 'fr'));
    let nNew = 0;
    const html = rows.map(p => {
      const cur = p.resp || [], f = found.get(p.id) || [];
      const add = f.filter(r => !cur.includes(r)), keep = f.filter(r => cur.includes(r));
      // à retirer : absentes de l'organigramme (une « adj. » remplacée par la responsabilité principale part toute seule)
      const gone = cur.filter(r => ROLESET.has(r) && !f.includes(r) && !(r.endsWith(' adj.') && f.includes(r.slice(0, -5))));
      nNew += add.length;
      return `<tr data-pid="${p.id}"><td style="white-space:nowrap"><strong>${api.esc(fullName(p))}</strong>${p.fonction ? `<div class="small muted">${api.esc(p.fonction)}</div>` : ''}</td>
        <td>${add.map(r => `<label class="pill" style="background:#e3f4ea;color:#1d5a35;border-color:#a9d5b8;margin:1px;cursor:pointer"><input type="checkbox" data-add="${api.esc(r)}" checked> ${api.esc(r)}</label>`).join('')}
          ${keep.map(r => `<span class="pill" style="background:#fff;margin:1px" title="Déjà noté">${api.esc(r)} ✓</span>`).join('')}
          ${!f.length ? '<span class="small muted">Absent de l’organigramme</span>' : ''}</td>
        <td>${gone.map(r => `<label class="pill" style="background:#fdecec;color:#8a1f1f;border-color:#f0b4b4;margin:1px;cursor:pointer" title="Cocher pour retirer"><input type="checkbox" data-del="${api.esc(r)}" ${f.includes(r + ' adj.') ? 'checked' : ''}> ${api.esc(r)}${f.includes(r + ' adj.') ? ' (adjoint d’après l’organigramme)' : ''}</label>`).join('')}</td></tr>`;
    }).join('');
    const body = `<p class="small" style="margin-top:0">D’après <strong>${api.esc(d.name)}</strong>. En vert, les responsabilités à ajouter (décochez celles qui sont fausses). En rouge, celles notées dans l’application mais absentes de l’organigramme : cochez-les pour les retirer.</p>
      ${res.warn.length ? `<div class="notice warn small">Plusieurs frères trouvés pour : <strong>${res.warn.map(api.esc).join(', ')}</strong>. Vérifiez avant de valider.</div>` : ''}
      ${rows.length ? `<div class="table-wrap" style="max-height:55vh"><table class="list"><thead><tr><th>Frère</th><th>Dans l’organigramme</th><th>À retirer ?</th></tr></thead><tbody>${html}</tbody></table></div>`
        : '<div class="notice">Aucune responsabilité reconnue. Le document est peut-être scanné (image) ou sa présentation est inhabituelle : envoyez-le pour adapter la lecture.</div>'}
      ${res.unknown.length ? `<p class="small muted">Noms non retrouvés parmi les frères de ${api.esc(name)} : ${res.unknown.map(api.esc).join(', ')}. Vérifiez l’orthographe dans l’annuaire.</p>` : ''}`;
    const ok = await api.modal({title: `Responsabilités — ${name}`, body, wide: true,
      actions: [{label: 'Annuler', value: null}, ...(rows.length ? [{label: 'Valider', kind: 'primary', onClick: bodyEl => {
        let n = 0;
        for (const tr of api.$$('tr[data-pid]', bodyEl)) {
          const p = api.data.persons.find(x => x.id === tr.dataset.pid); if (!p) continue;
          const add = api.$$('input[data-add]:checked', tr).map(i => i.dataset.add), del = new Set(api.$$('input[data-del]:checked', tr).map(i => i.dataset.del));
          if (!add.length && !del.size) continue;
          p.resp = [...(p.resp || []).filter(r => !del.has(r) && !add.some(a => a === r + ' adj.' || r === a + ' adj.')), ...add];
          n += add.length + del.size;
        }
        api.save(); return n;
      }}] : [])]});
    if (ok !== null && ok !== undefined) { api.toast(ok ? `${ok} modification${ok > 1 ? 's' : ''} enregistrée${ok > 1 ? 's' : ''}` : 'Aucune modification'); redraw(); }
  }

  // Trombinoscope d'une assemblée : A4 paysage, 8 × 3 vignettes par page (photo ou initiales, nom, fonction et statut)
  async function trombiPdf(c, asm, rows) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    const doc = await PDFDocument.create(); doc.setTitle(`Trombinoscope ${asm} ${c.code}`); doc.setCreator('Mon Bureau');
    const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    const W = 841.89, H = 595.28, M = 28, COLS = 8, ROWS = 3, gap = 8, cw = (W - 2 * M - gap * (COLS - 1)) / COLS, top = 72, ch = (H - top - M - 14 - gap * (ROWS - 1)) / ROWS;
    const ink = rgb(.12, .14, .16), mute = rgb(.42, .45, .5), line = rgb(.82, .84, .87), blue = rgb(.12, .25, .4);
    const fct = p => fonctionAt(c, p) ?? p.fonction;
    const rank = r => fct(r.p) === 'Ancien' ? 0 : fct(r.p) === 'Assistant' ? 1 : 2;
    const list = [...rows].sort((a, b) => rank(a) - rank(b) || (a.p.nom || '').localeCompare(b.p.nom || '', 'fr') || (a.p.prenom || '').localeCompare(b.p.prenom || '', 'fr'));
    const fit = (t, f, size, w) => { t = T(t); while (t.length > 1 && f.widthOfTextAtSize(t, size) > w) t = t.slice(0, -2) + '…'; return t; };
    const per = COLS * ROWS, pages = Math.max(1, Math.ceil(list.length / per));
    const nbPhotos = list.filter(r => api.photos.get(r.p.id)).length;
    for (let pg = 0; pg < pages; pg++) {
      const page = doc.addPage([W, H]);
      page.drawText(T(`Trombinoscope — ${asm} — cycle ${c.code}`), {x: M, y: H - M - 14, size: 15, font: B, color: ink});
      page.drawText(T(`${list.length} proclamateurs · ${nbPhotos} photo(s) · page ${pg + 1}/${pages}`), {x: M, y: H - M - 28, size: 8.5, font: R, color: mute});
      page.drawText(T(`Mon Bureau${App.circoPied()} · document confidentiel · imprimé le ${api.dateLongue()}`), {x: M, y: 12, size: 7, font: R, color: mute});
      for (let i = 0; i < per; i++) {
        const r = list[pg * per + i]; if (!r) break;
        const col = i % COLS, row = Math.floor(i / COLS), x = M + col * (cw + gap), yTop = H - top - row * (ch + gap);
        const ph = ch - 34, pw = cw;
        page.drawRectangle({x, y: yTop - ch, width: cw, height: ch, borderColor: line, borderWidth: .7});
        const src = api.photos.get(r.p.id);
        if (src) {
          const img = await doc.embedJpg(Uint8Array.from(atob(src.split(',')[1]), ch2 => ch2.charCodeAt(0)));
          const sc = Math.min(pw / img.width, ph / img.height), w = img.width * sc, h = img.height * sc;
          page.drawImage(img, {x: x + (pw - w) / 2, y: yTop - ph + (ph - h) / 2, width: w, height: h});
        } else {
          page.drawRectangle({x: x + 1, y: yTop - ph, width: pw - 2, height: ph - 1, color: rgb(.93, .94, .96)});
          const ini = T(((r.p.prenom || '')[0] || '') + ((r.p.nom || '')[0] || '')).toUpperCase();
          page.drawText(ini, {x: x + (pw - B.widthOfTextAtSize(ini, 26)) / 2, y: yTop - ph / 2 - 9, size: 26, font: B, color: rgb(.7, .73, .78)});
        }
        const f = fct(r.p), info = [f && !['Radié'].includes(f) ? f : '', ['PP', 'PS', 'PAP', 'PNB', 'IN'].includes(r.e.statut) ? r.e.statut : ''].filter(Boolean).join(' · ');
        page.drawText(fit((r.p.nom || '').toUpperCase(), B, 8.5, cw - 6), {x: x + 3, y: yTop - ph - 11, size: 8.5, font: B, color: f === 'Ancien' || f === 'Assistant' ? blue : ink});
        page.drawText(fit(r.p.prenom || '', R, 8, cw - 6), {x: x + 3, y: yTop - ph - 21, size: 8, font: R, color: ink});
        if (info) page.drawText(fit(info, R, 7, cw - 6), {x: x + 3, y: yTop - ph - 30, size: 7, font: R, color: mute});
      }
    }
    return new Blob([await doc.save()], {type: 'application/pdf'});
  }

  // Bilan imprimable d'une assemblée pour un cycle — une page A4 paysage (la taille du texte s'adapte pour tenir)
  // Photo en médaillon : image recadrée au centre et découpée en cercle, avec un fin liseré
  function medal(page, im, x, y, d) {
    const L = window.PDFLib, r = d / 2, cx = x + r, cy = y + r, k = 0.5523 * r;
    page.pushOperators(L.pushGraphicsState(), L.moveTo(cx + r, cy),
      L.appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r), L.appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
      L.appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r), L.appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
      L.closePath(), L.clip(), L.endPath());
    const sc = d / Math.min(im.width, im.height), w = im.width * sc, h = im.height * sc;
    page.drawImage(im, {x: cx - w / 2, y: cy - h / 2, width: w, height: h});
    page.pushOperators(L.popGraphicsState());
    page.drawCircle({x: cx, y: cy, size: r, borderColor: L.rgb(.75, .78, .82), borderWidth: .6});
  }
  async function bilanPdf(c, asm, statItems, rows, allRows = rows) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    const plain = h => String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').trim();
    const nm = p => `${(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim();
    const fct = p => fonctionAt(c, p) ?? p.fonction;
    const eb = r => Number(r.e.eb) || 0, pa = r => Number(r.e.pa) || 0;

    // Territoires et assistances : valeur du cycle, sinon du dernier cycle renseigné
    const cycUp = sortedCycles().filter(x => x.code <= c.code).reverse();
    const lastVal = k => { for (const x of cycUp) { const v = n(x.valeurs[asm]?.[k]); if (v !== null) return {v, code: x.code}; } return null; };
    const prevOf = (k, code) => { const l = cycUp.filter(x => x.code < code); for (const x of l) { const v = n(x.valeurs[asm]?.[k]); if (v !== null) return {v, code: x.code}; } return null; };
    const extra = [];
    const addExtra = (lab, k, pctOf) => {
      const cur = lastVal(k); if (!cur) return extra.push({lab, v: '—', subs: []});
      const subs = [];
      if (pctOf) { const t = lastVal(pctOf); if (t && t.v) subs.push(`${Math.round(cur.v / t.v * 100)} % des territoires`); }
      if (cur.code !== c.code) subs.push(`chiffre de ${cur.code}`);
      const pr = prevOf(k, cur.code); if (pr) subs.push(`${pr.code} : ${pr.v}`);
      extra.push({lab, v: String(cur.v), subs});
    };
    addExtra('Assistance semaine', 'sem'); addExtra('Assistance week-end', 'we');
    addExtra('Territoires', 'terr'); addExtra('Non parcourus depuis 1 an', 'nonparc', 'terr');
    extra.forEach((x, i) => x.bg = i < 2 ? 'ciel' : 'orange');

    const groups = [
      ['Anciens', rows.filter(r => fct(r.p) === 'Ancien'), true],
      ['Assistants', rows.filter(r => fct(r.p) === 'Assistant'), true],
      ['Pionniers permanents (PP)', rows.filter(r => r.e.statut === 'PP'), false],
      ['Pionniers spéciaux (PS)', rows.filter(r => r.e.statut === 'PS'), false]];
    const objectif = monthsElapsed(c) * HEURES_MOIS;
    const heures = r => { const h = r.e.heures, t = totPP(r.e); if (t === null) return ''; return r.e.credit ? `${Number(h) || 0} h + ${r.e.credit} h crédit (${Math.round(t / objectif * 100)} %)` : `${h} h (${Math.round(Number(h) / objectif * 100)} %)`; };
    const activite = r => { const b = [];
      if (['PP', 'PS', 'PAP', 'IN', 'PNB'].includes(r.e.statut)) b.push(r.e.statut); else if (pa(r)) b.push(`PA ${pa(r)}×`);
      if (r.e.statut === 'PP' && heures(r)) b.push(heures(r));
      if (eb(r)) b.push(`${eb(r)} EB`);
      return b; };
    // Responsabilités abrégées pour le bilan PDF, dans l'ordre de la liste
    const ABR = {'Comité de gestion': 'CG', 'Resp. Prédication': 'Prédication', 'Discours publics': 'DP', 'Audio/vidéo': 'Audio/Vidéo', 'Président (assoc.)': 'Prés. assoc.', 'Secrétaire (assoc.)': 'Secr. assoc.', 'Trésorier (assoc.)': 'Trés. assoc.', 'Administrateur (assoc.)': 'Admin. assoc.'};
    const respAbr = p => [...(p.resp || [])].sort((a, b) => ((RESPS.indexOf(a.replace(/ adj\.$/, '')) + 1) || 99) - ((RESPS.indexOf(b.replace(/ adj\.$/, '')) + 1) || 99))
      .map(x => { const adj = / adj\.$/.test(x), b = x.replace(/ adj\.$/, ''); return (ABR[b] || b) + (adj ? ' adj.' : ''); }).join(', ');
    const detail = (r, nomme) => {
      const bits = [];
      // frères nommés : responsabilités sur leur propre ligne (dans la colonne des pionniers, seulement pour les non-nommés : LDC, télévolontaire…)
      if (!nomme && !['Ancien', 'Assistant'].includes(fct(r.p)) && respAbr(r.p)) bits.push(respAbr(r.p));
      if (!nomme && fct(r.p) && !['Radié', 'Démission'].includes(fct(r.p))) bits.push(fct(r.p));
      if (nomme) bits.push(...activite(r));
      else { if (heures(r)) bits.push(heures(r)); if (eb(r)) bits.push(`${eb(r)} EB`); }
      return bits.join(' · ');
    };
    const rowOf = q => rows.find(r => r.p.id === q.id) || {p: q, e: entry(c, q)};
    const jauneOf = r => { const ps = prevStatut(c, r.p), ev = evtDe(r.e, ps); return sigList(c, r.p, r.e, ps, ev).some(x => SIG_JAUNE.includes(x)); };
    // Un bloc par frère (avec son épouse sur la 2e ligne du même bloc) ou par pionnier
    const blocksOf = (l, nomme) => l.map((r, bi) => {
      const sp = nomme ? spouseOf(r.p) : null;
      return {name: nm(r.p), d: detail(r, nomme), resp: nomme ? respAbr(r.p) : '', bi, hi: jauneOf(r), pid: r.p.id, sub: sp ? {name: `Épouse : ${sp.prenom || ''}`, d: activite(rowOf(sp)).join(' · '), pid: sp.id} : null};
    });
    const linesOf = (l, nomme) => l.flatMap((r, bi) => {
      const out = [{name: nm(r.p), d: detail(r, nomme), bi, hi: jauneOf(r), pid: r.p.id}];
      const sp = nomme ? spouseOf(r.p) : null;
      if (sp) { const sr = rowOf(sp); out.push({name: `Épouse : ${sp.prenom || ''}`, d: activite(sr).join(' · '), sub: true, bi, pid: sp.id}); }
      return out;
    });
    // Signalements : lignes surlignées et évolutions depuis le cycle précédent, regroupées par motif
    const ORDRE = ['Proposition ancien', 'Proposition assistant', 'Sous restrictions', 'Blâme', 'Démission', 'Baptême', 'Réintégration', 'Nouveau PNB', 'Nouveau PP', 'Nouveau PAP', 'Nouveau PS', 'Arrêt PP', 'AE', 'Radié', 'De nouveau actif', 'Nouvelle IN', 'Emménagement', 'Nouveau dans la liste', 'Déménagement', 'Décédé(e)', 'Surligné'];
    const sigGroups = {};
    for (const r of allRows) {
      const ps = prevStatut(c, r.p), ev = evtDe(r.e, ps);
      const motifs = [...sigList(c, r.p, r.e, ps, ev), ev, ...(r.e.plus || [])].filter(Boolean).map(x => x === 'Sans raison' ? 'Surligné' : (SHORT[x] || x));
      for (const m of new Set(motifs)) (sigGroups[m] ??= []).push(nm(r.p));
    }
    const sigOrder = Object.keys(sigGroups).sort((a, b) => ((ORDRE.indexOf(a) + 1) || 99) - ((ORDRE.indexOf(b) + 1) || 99));
    const ir = rows.filter(r => r.e.ir > 0).sort((a, b) => b.e.ir - a.e.ir || nm(a.p).localeCompare(nm(b.p), 'fr'));

    async function build(k, kc = k, paging = false) {
      const doc = await PDFDocument.create(); doc.setTitle(`Bilan ${asm} ${c.code}`); doc.setCreator('Mon Bureau');
      const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
      const W = 841.89, H = 595.28, M = 26, ink = rgb(.12, .14, .16), mute = rgb(.42, .45, .5), line = rgb(.82, .84, .87), blue = rgb(.12, .25, .4);
      const jaune2 = rgb(1, .91, .4), jaune = rgb(1, .97, .78), ciel = rgb(.86, .93, .99), orange = rgb(1, .92, .82), red = rgb(.78, .1, .1);
      let page = doc.addPage([W, H]), y = H - M, over = false;
      const S = v => v * k, Sc = v => v * kc;   // Sc : bilan chiffré, réduit en premier pour tenir sur une page
      const txt = (t, x, yy, o = {}) => page.drawText(T(t), {x, y: yy, size: o.size || S(9.5), font: o.bold ? B : R, color: o.color || ink});
      const fit = (t, f, size, w) => { t = T(t); while (t.length > 1 && f.widthOfTextAtSize(t, size) > w) t = t.slice(0, -2) + '…'; return t; };
      const footer = () => page.drawText(T(`Mon Bureau${App.circoPied()} · ${asm} · cycle ${c.code} · imprimé le ${api.dateLongue()}`), {x: M, y: 12, size: 7, font: R, color: mute});
      const need = h => { if (y - h < M + 10) { if (paging) { page = doc.addPage([W, H]); y = H - M; footer(); } else over = true; } };
      const section = t => { y -= S(4); txt(t, M, y - S(11), {bold: true, size: S(12), color: blue}); y -= S(16); page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: .7, color: blue}); y -= S(6); };
      footer();

      const x0 = particul(asm), tags = [x0.aum ? `Assemblée référente aumônerie en prison${x0.lieu ? ' (' + x0.lieu + ')' : ''}` : '', ...x0.groupes].filter(Boolean).join(' · ');
      txt(`Bilan du cycle ${c.code} — ${asm}`, M, y - S(15), {bold: true, size: S(16)});
      if (tags) txt(tags, M + B.widthOfTextAtSize(T(`Bilan du cycle ${c.code} — ${asm}`), S(16)) + 14, y - S(14), {size: S(8.5), color: mute});
      if (App.circoNom()) txt(App.circoNom(), W - M - B.widthOfTextAtSize(T(App.circoNom()), S(9)), y - S(13), {bold: true, size: S(9), color: blue});
      y -= S(20);

      // Chiffres : cases sur 2 lignes
      section('Chiffres du bilan');
      const items = [...statItems.map(s => ({lab: s.lab, v: String(s.v), subs: plain(s.sub).split(/\n| · /).map(l => l.trim()).filter(Boolean), red: s.red})), ...extra];
      // 1re ligne : les chiffres principaux (jusqu'à IN) ; 2e ligne : les autres
      const mainN = statItems.findIndex(s => s.lab === 'IN') + 1 || Math.ceil(items.length / 2);
      const rowsIt = [items.slice(0, mainN), items.slice(mainN)].filter(r => r.length);
      const cols = Math.max(...rowsIt.map(r => r.length)), gap = 4, bw = (W - 2 * M - gap * (cols - 1)) / cols;
      const wrap = (t, w, size) => { const out = []; let cur = ''; for (const wd of T(t).split(' ')) { const nx = cur ? cur + ' ' + wd : wd; if (R.widthOfTextAtSize(nx, size) > w && cur) { out.push(cur); cur = wd; } else cur = nx; } if (cur) out.push(cur); return out; };
      for (const it of items) { it.labL = wrap(it.lab, bw - 8, Sc(8)); it.subL = it.subs.flatMap(l => wrap(l, bw - 8, Sc(7.5))); }
      for (const rowIt of rowsIt) {
        const bh = Sc(5) + Sc(9.2) * Math.max(...rowIt.map(s => s.labL.length)) + Sc(18) + Sc(8.6) * Math.max(0, ...rowIt.map(s => s.subL.length)) + Sc(4);
        need(bh + gap);
        rowIt.forEach((s, j) => {
          const bx = M + j * (bw + gap);
          page.drawRectangle({x: bx, y: y - bh, width: bw, height: bh, borderColor: line, borderWidth: .7, color: s.bg === 'ciel' ? ciel : s.bg === 'orange' ? orange : s.red ? jaune : rgb(1, 1, 1)});
          let yy = y - Sc(10);
          s.labL.forEach((l, li) => txt(l, bx + 4, yy - li * Sc(9.2), {size: Sc(8), color: mute}));
          yy -= Sc(9.2) * Math.max(...rowIt.map(x => x.labL.length));   // chiffres alignés sur la même ligne
          txt(s.v, bx + (bw - B.widthOfTextAtSize(T(s.v), Sc(15))) / 2, yy - Sc(10), {bold: true, size: Sc(15), color: s.red ? red : ink}); yy -= Sc(20);
          s.subL.forEach(l => { txt(l, bx + 4, yy, {size: Sc(7.5), color: mute}); yy -= Sc(8.6); });
        });
        y -= bh + gap;
      }

      // Frères nommés et pionniers : 4 colonnes. Sans PS, les PP occupent les deux dernières colonnes.
      section('Frères nommés et pionniers');
      const cw = (W - 2 * M - 3 * 10) / 4, lh = S(11.5), fs = S(9.5), fd = S(8.3);
      const cols4 = groups.map(([, l, nomme]) => blocksOf(l, nomme));
      const hdrY = y; y -= S(13);   // titres des colonnes écrits plus bas, une fois la mise en page connue
      // Photos (trombinoscope) alignées à gauche ; le frère et son épouse partagent le même bloc
      const all = cols4.flat(), withPhoto = all.some(bk => api.photos.get(bk.pid) || (bk.sub && api.photos.get(bk.sub.pid)));
      const twoPh = withPhoto && all.some(bk => bk.sub && api.photos.get(bk.sub.pid));
      const phS = S(24), imgs = {};
      const photoOf = async pid => { const src = api.photos.get(pid); if (!src) return null; return imgs[pid] ??= await doc.embedJpg(Uint8Array.from(atob(src.split(',')[1]), ch => ch.charCodeAt(0))); };
      const txOff = withPhoto ? (twoPh ? 2 * phS + S(6) : phS + S(4)) : 0, rl = S(9), wmax = cw - txOff - 2;
      // Détail (heures, %, EB…) à côté du nom s'il tient, sinon sur la ligne suivante : jamais coupé
      for (const bk of all) {
        bk.respL = bk.resp ? wrap(bk.resp, wmax - 2, fd) : [];
        const nameW = B.widthOfTextAtSize(fit(bk.name, B, fs, wmax), fs);
        bk.inline = !bk.d || R.widthOfTextAtSize(T(bk.d), fd) <= wmax - nameW - 5;
        bk.dL = bk.inline ? [] : wrap(bk.d, wmax - 2, fd);
        bk.subDL = bk.sub && bk.sub.d && R.widthOfTextAtSize(T(bk.sub.d), fd) > wmax - R.widthOfTextAtSize(T(bk.sub.name), fd) - 5 ? wrap(bk.sub.d, wmax - 2, fd) : [];
      }
      const hOf = bk => { if (!bk) return 0; const n = bk.respL.length + bk.dL.length + bk.subDL.length;
        if (!n) return withPhoto ? Math.max(phS, bk.sub ? S(23) : 0) + S(3) : (bk.sub ? S(22) : lh);
        const content = S(12) + n * rl + (bk.sub ? S(10) : 0); return (withPhoto ? Math.max(phS, content) : content) + S(3); };
      // Colonnes à dessiner. Sans PS, et seulement si la liste des PP serait la plus longue de la page,
      // les PP continuent dans la 4e colonne, titrée « PP (suite) » pour ne pas la confondre avec les PS.
      const lay = [0, 1].map(gi => ({x: M + gi * (cw + 10), list: cols4[gi]}));
      const hList = l => l.reduce((t, bk) => t + hOf(bk), 0);
      const split = !cols4[3].length && hList(cols4[2]) > Math.max(hList(cols4[0]), hList(cols4[1])) && cols4[2].length > 3;
      const head = (t, gi, sub) => { txt(t, M + gi * (cw + 10), hdrY - S(10), {bold: true, size: S(10)}); if (sub) txt(sub, M + gi * (cw + 10) + B.widthOfTextAtSize(T(t), S(10)) + 5, hdrY - S(10), {size: S(8.5), color: mute}); };
      head(`${groups[0][0]} (${groups[0][1].length})`, 0); head(`${groups[1][0]} (${groups[1][1].length})`, 1);
      if (split) { head(`${groups[2][0]} (${groups[2][1].length})`, 2, 'PS : aucun'); head('Pionniers permanents (suite)', 3); }
      else { head(`${groups[2][0]} (${groups[2][1].length})`, 2); head(`${groups[3][0]} (${groups[3][1].length})`, 3, groups[3][1].length ? '' : 'aucun'); }
      if (split) {
        const pp = cols4[2], tot = pp.reduce((t, bk) => t + hOf(bk), 0); let acc = 0, cut = pp.length;
        for (let i2 = 0; i2 < pp.length; i2++) { if (acc + hOf(pp[i2]) / 2 > tot / 2) { cut = i2; break; } acc += hOf(pp[i2]); }
        lay.push({x: M + 2 * (cw + 10), list: pp.slice(0, cut)}, {x: M + 3 * (cw + 10), list: pp.slice(cut)});
      } else lay.push({x: M + 2 * (cw + 10), list: cols4[2]}, {x: M + 3 * (cw + 10), list: cols4[3]});
      const colH = lay.map(c2 => hList(c2.list)), totH = Math.max(lh, ...colH);
      need(totH);
      const y0 = y;
      for (const col of lay) {
        let yc = y0;
        for (const bk of col.list) {
          const hR = hOf(bk), x0 = col.x;
          if (bk.hi) page.drawRectangle({x: x0 - 2, y: yc - hR, width: cw + 4, height: hR, color: jaune2});
          else if (bk.bi % 2 === 0) page.drawRectangle({x: x0 - 2, y: yc - hR, width: cw + 4, height: hR, color: ciel});
          let tx = x0;
          if (withPhoto) {
            const im = await photoOf(bk.pid); if (im) medal(page, im, x0, yc - phS - S(1.5), phS);
            if (twoPh) { const im2 = bk.sub ? await photoOf(bk.sub.pid) : null; if (im2) medal(page, im2, x0 + phS + S(2), yc - phS - S(1.5), phS); }
            tx = x0 + txOff;
          }
          const line = (t, d, yb, bold) => { const f1 = bold ? B : R, s1 = bold ? fs : fd; const n1 = fit(t, f1, s1, d ? Math.max(wmax * .6, wmax - R.widthOfTextAtSize(T(d), fd) - 5) : wmax), w1 = f1.widthOfTextAtSize(n1, s1);
            txt(n1, tx, yb, {size: s1, bold, color: bold ? ink : mute}); if (d) txt(fit(d, R, fd, wmax - w1 - 5), tx + w1 + 4, yb, {size: fd, color: mute}); };
          const extraL = bk.dL.length + bk.respL.length + bk.subDL.length;
          if (extraL) {
            if (bk.inline) line(bk.name, bk.d, yc - S(10), true); else txt(fit(bk.name, B, fs, wmax), tx, yc - S(10), {size: fs, bold: true});
            let yb = yc - S(10);
            for (const l of bk.dL) { yb -= rl; txt(l, tx, yb, {size: fd, color: mute}); }
            for (const l of bk.respL) { yb -= rl; txt(l, tx, yb, {size: fd, color: blue}); }
            if (bk.sub) { yb -= S(10); line(bk.sub.name, bk.subDL.length ? '' : bk.sub.d, yb, false); for (const l of bk.subDL) { yb -= rl; txt(l, tx, yb, {size: fd, color: mute}); } }
          } else if (bk.sub) { line(bk.name, bk.d, yc - S(10), true); line(bk.sub.name, bk.sub.d, yc - S(20), false); }
          else line(bk.name, bk.d, withPhoto ? yc - hR / 2 - S(3) : yc - S(9), true);
          yc -= hR;
        }
      }
      y = y0 - totH;

      // Irréguliers : colonnes
      section(`Proclamateurs irréguliers (IR) — ${ir.length}`);
      if (!ir.length) { txt('Aucun', M, y - S(9), {color: mute, size: S(9)}); y -= lh; }
      const icol = 5, iw = (W - 2 * M) / icol, per = Math.ceil(ir.length / icol);
      if (!paging) need(per * lh);
      for (let kk = 0; kk < per; kk++) {
        if (paging) need(lh);
        for (let j = 0; j < icol; j++) { const r = ir[j * per + kk]; if (!r) continue; const cx = M + j * iw, tail = `${r.e.ir}×${r.e.statut === 'PNB' ? ' PNB' : ''}`;
          txt(fit(nm(r.p), R, fs, iw - S(52)), cx, y - S(9), {size: fs}); txt(tail, cx + iw - S(48), y - S(9), {size: fd, color: mute}); }
        y -= lh;
      }
      // Signalements
      if (sigOrder.length) {
        section(`Signalements — ${new Set(Object.values(sigGroups).flat()).size} proclamateur(s)`);
        const wmax = W - 2 * M;
        for (const m of sigOrder) {
          const lab = `${m} (${sigGroups[m].length}) : `, lw = B.widthOfTextAtSize(T(lab), fs);
          const words = sigGroups[m].join(', ').split(' '), out = []; let cur = '';
          for (const w of words) { const nx = cur ? cur + ' ' + w : w; if (R.widthOfTextAtSize(T(nx), fs) > wmax - lw && cur) { out.push(cur); cur = w; } else cur = nx; }
          if (cur) out.push(cur);
          need(out.length * lh);
          if (SIG_JAUNE.includes(m)) page.drawRectangle({x: M - 2, y: y - out.length * lh - S(1), width: lw + Math.max(...out.map(l => R.widthOfTextAtSize(T(l), fs))) + 6, height: out.length * lh, color: jaune2});
          txt(lab, M, y - S(9), {bold: true, size: fs, color: m === 'AE' || m === 'Radié' ? rgb(.78, .1, .1) : ink});
          out.forEach((l, i) => { txt(l, M + lw, y - S(9), {size: fs}); y -= lh; });
        }
      }
      return {doc, over};
    }
    let res;
    // Une page si possible sans descendre sous une taille lisible ; sinon le bilan continue sur une 2e page
    // Toujours une seule page : on réduit d'abord le bilan chiffré, puis, si besoin, le reste
    for (const [k, kc] of [[1, .9], [1, .8], [.95, .78], [.9, .76], [.85, .74], [.8, .72], [.76, .7], [.72, .68], [.68, .65], [.64, .62], [.6, .58], [.55, .55], [.5, .5]]) { res = await build(k, kc); if (!res.over) break; }
    if (organi(asm).any) await orgPage(res.doc, c, asm);   // verso : organigramme
    await groupesPages(res.doc, c, asm);                    // page 3 : groupes de prédication (document importé)
    return new Blob([await res.doc.save()], {type: 'application/pdf'});
  }
  // Page 3 du bilan : le document « Groupes de prédication » de l'assemblée.
  // PDF : ses pages sont reprises telles quelles (réduites pour tenir sur une page A4 paysage) ;
  // Excel / Word : le tableau est redessiné.
  async function groupesPages(doc, c, asm) {
    const d = api.docs.list({asm, kind: 'groupes'}).sort((a, b) => b.date.localeCompare(a.date))[0]; if (!d) return;
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    const blob = await docBlob(d.id);
    const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    // orientation choisie page par page : celle où le contenu est le plus grand (portrait pour un document en hauteur, paysage pour un tableau large)
    const L = 841.89, P = 595.28, M = 26, dims = land => land ? {W: L, H: P} : {W: P, H: L},
      zone = land => { const {W, H} = dims(land), top = H - M - 28; return {W, H, top, areaW: W - 2 * M, areaH: top - 26}; },
      mieux = fit => fit(zone(true)) >= fit(zone(false)) * 1.04;   // à égalité : paysage, comme avant
    const ink = rgb(.12, .14, .16), mute = rgb(.42, .45, .5), blue = rgb(.12, .25, .4), grid = rgb(.78, .8, .84), head = rgb(.86, .93, .99);
    const newPage = (n, tot, land = true) => { const {W, H} = dims(land), pg = doc.addPage([W, H]);
      pg.drawText(T(`Groupes de prédication — ${asm}${tot > 1 ? ` (${n}/${tot})` : ''}`), {x: M, y: H - M - 12, size: 15, font: B, color: blue});
      pg.drawLine({start: {x: M, y: H - M - 19}, end: {x: W - M, y: H - M - 19}, thickness: .8, color: blue});
      pg.drawText(T(`Mon Bureau${App.circoPied()} · ${asm} · cycle ${c.code} · d’après « ${d.name} » (importé le ${api.dateCourte(d.date)})`), {x: M, y: 12, size: 7, font: R, color: mute});
      return pg; };
    const {top} = zone(true);
    if (!blob) { const pg = newPage(1, 1); pg.drawText(T('Document pas encore reçu sur cet appareil : synchronisez puis générez de nouveau le bilan.'), {x: M, y: top - 20, size: 10, font: R, color: mute}); return; }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (/pdf/.test(d.type) || /\.pdf$/i.test(d.name)) {
      let emb = null;
      try { const src = await PDFDocument.load(bytes, {ignoreEncryption: true}); emb = await doc.embedPdf(src, src.getPageIndices()); } catch { emb = null; }
      if (emb) { emb.forEach((ep, i) => { const sc = z => Math.min(z.areaW / ep.width, z.areaH / ep.height, 1.6), land = mieux(sc), z = zone(land), k = sc(z), pg = newPage(i + 1, emb.length, land);
        pg.drawPage(ep, {x: M + (z.areaW - ep.width * k) / 2, y: 26 + (z.areaH - ep.height * k) / 2, xScale: k, yScale: k}); }); return; }
      // PDF protégé : image de chaque page
      const base = document.baseURI, pdfjs = await import(new URL('lib/pdfjs/pdf.min.mjs', base).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('lib/pdfjs/pdf.worker.min.mjs', base).href;
      const src = await pdfjs.getDocument({data: bytes, isEvalSupported: false}).promise;
      for (let n = 1; n <= src.numPages; n++) {
        const page = await src.getPage(n), vp = page.getViewport({scale: 2}), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
        await page.render({canvasContext: cv.getContext('2d'), viewport: vp}).promise;
        const jpg = await doc.embedJpg(Uint8Array.from(atob(cv.toDataURL('image/jpeg', .9).split(',')[1]), ch => ch.charCodeAt(0)));
        const sc = z => Math.min(z.areaW / jpg.width, z.areaH / jpg.height), land = mieux(sc), z = zone(land), k = sc(z), pg = newPage(n, src.numPages, land);
        pg.drawImage(jpg, {x: M + (z.areaW - jpg.width * k) / 2, y: 26 + (z.areaH - jpg.height * k) / 2, width: jpg.width * k, height: jpg.height * k});
      }
      return;
    }
    // Excel / Word : tableau redessiné à partir des cases
    let cells = [];
    try { cells = (await App.files.readLayout(new File([blob], d.name, {type: d.type}))).flat(); } catch (e) { cells = []; }
    if (!cells.length) { const pg = newPage(1, 1); pg.drawText(T('Lecture impossible de ce document (enregistrez-le en PDF, .xlsx ou .docx).'), {x: M, y: top - 20, size: 10, font: R, color: mute}); return; }
    const ys = [...new Set(cells.map(x => x.y))].sort((a, b) => a - b), xs = [...new Set(cells.map(x => x.x))].sort((a, b) => a - b);
    const tab = ys.map(y => xs.map(x => (cells.find(cc => cc.y === y && cc.x === x) || {}).text || ''));
    const single = r => r.filter(Boolean).length <= 1;   // ligne de titre : déborde librement, n'élargit pas les colonnes
    const colW1 = xs.map((_, j) => Math.max(14, ...tab.filter(r => !single(r)).map(r => R.widthOfTextAtSize(T(r[j]), 1))));   // largeur à la taille 1
    const pad = 6, sumW = colW1.reduce((a, b) => a + b, 0);
    // tableau large : paysage (texte plus grand) ; si le portrait permet déjà la même taille, portrait (plus de lignes par page)
    const larg = z => Math.min(10, (z.areaW - pad * xs.length) / sumW), land = larg(zone(true)) > larg(zone(false)) * 1.04, {areaW, areaH} = zone(land);
    const rowsPer = Math.ceil(ys.length / Math.max(1, Math.ceil(ys.length * 1.35 * 5 / areaH)));   // au moins 5 pt
    const chunks = []; for (let i = 0; i < tab.length; i += rowsPer) chunks.push(tab.slice(i, i + rowsPer));
    chunks.forEach((rows, ci) => {
      const pg = newPage(ci + 1, chunks.length, land), top = zone(land).top;
      const f = Math.max(4.5, Math.min(10, (areaW - pad * xs.length) / colW1.reduce((a, b) => a + b, 0), areaH / (rows.length * 1.45)));
      let cw = colW1.map(w => w * f + pad); const tot = cw.reduce((a, b) => a + b, 0); if (tot > areaW) cw = cw.map(w => w * areaW / tot);
      const rh = f * 1.45; let y = top;
      rows.forEach((r, ri) => {
        let x = M; const first = ci === 0 && ri === 0;
        if (first) pg.drawRectangle({x: M, y: y - rh, width: cw.reduce((a, b) => a + b, 0), height: rh, color: head});
        const sg = single(r) && !!r[0];   // titre en première colonne
        r.forEach((t, j) => { let s1 = T(t); const fnt = first || sg ? B : R;
          let room = cw[j]; for (let k = j + 1; k < r.length && !r[k]; k++) room += cw[k];   // déborde sur les cases vides à droite
          while (s1.length > 1 && fnt.widthOfTextAtSize(s1, f) > room - 3) s1 = s1.slice(0, -2) + '…';
          if (s1) pg.drawText(s1, {x: x + 2, y: y - rh + f * .4, size: f, font: fnt, color: ink}); x += cw[j]; });
        pg.drawLine({start: {x: M, y: y - rh}, end: {x: x, y: y - rh}, thickness: .4, color: grid}); y -= rh;
      });
    });
  }

  // Verso du bilan : organigramme en cases reliées (Collège des anciens → Comité de service → services supervisés)
  async function orgPage(doc, c, asm) {
    const {StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold), I = await doc.embedFont(StandardFonts.HelveticaOblique);
    const W = 841.89, H = 595.28, M = 30, page = doc.addPage([W, H]);
    const ink = rgb(.1, .1, .12), mute = rgb(.42, .45, .5), red = rgb(.85, .1, .1), white = rgb(1, 1, 1);
    const COL = {vert: rgb(.1, .75, .55), orange: rgb(.93, .49, .19), bleu: rgb(.04, .56, 1), violet: rgb(.47, .36, .68), gris: rgb(.38, .44, .52)};
    const o = organi(asm), nm = p => `${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim();
    const Y = t => H - t;   // coordonnées depuis le haut
    const width = (t, f, sz) => f.widthOfTextAtSize(T(t), sz);
    const center = (t, f, sz, cx, top, color) => page.drawText(T(t), {x: cx - width(t, f, sz) / 2, y: Y(top), size: sz, font: f, color});
    const fitT = (t, f, sz, w) => { t = T(t); while (t.length > 1 && f.widthOfTextAtSize(t, sz) > w) t = t.slice(0, -2) + '…'; return t; };
    const wrapT = (t, f, sz, w) => { const out = []; let cur = ''; for (const wd of T(t).split(' ')) { const nx = cur ? cur + ' ' + wd : wd; if (f.widthOfTextAtSize(nx, sz) > w && cur) { out.push(cur); cur = wd; } else cur = nx; } if (cur) out.push(cur); return out; };
    const line = (x1, t1, x2, t2, color) => page.drawLine({start: {x: x1, y: Y(t1)}, end: {x: x2, y: Y(t2)}, thickness: 1.2, color});
    const MAXN = 6, HL = 10.5, NL = 12;
    const peopleOf = x => { const l = [...(!x.main.length && x.adj.length ? [{t: 'à pourvoir', miss: true}] : []), ...x.main.map(p => ({t: nm(p), b: true})), ...x.adj.map(p => ({t: nm(p) + ' (adj.)', b: false}))];
      return l.length > MAXN ? [...l.slice(0, MAXN - 1), {t: `+ ${l.length - MAXN + 1} autres`, b: false}] : l; };
    const measure = (title, w, x, note, body) => { const tl = wrapT(title.toUpperCase(), B, 8.5, w - 8); const pl = body ? [body] : peopleOf(x); const nl = note ? wrapT(note, I, 6.8, w - 8) : [];
      return {tl, pl, nl, th: 7 + tl.length * HL, bh: 5 + Math.max(1, pl.length) * NL + nl.length * 8.5 + 2}; };
    function box(x, top, w, title, color, who, note, body) {
      const m = measure(title, w, who, note, body), cx = x + w / 2;
      page.drawRectangle({x, y: Y(top + m.th), width: w, height: m.th, color});
      m.tl.forEach((l, i) => center(l, B, 8.5, cx, top + 4 + (i + 1) * HL - 2.5, white));
      page.drawRectangle({x, y: Y(top + m.th + m.bh), width: w, height: m.bh, color: white, borderColor: color, borderWidth: 1});
      let yy = top + m.th + 3;
      if (body) { yy += NL; center(fitT(body, R, 8, w - 6), R, 8, cx, yy - 3, mute); }
      else if (!m.pl.length) { yy += NL; center('à pourvoir', I, 8, cx, yy - 3, red); }
      else for (const pp of m.pl) { yy += NL; const f = pp.miss ? I : pp.b ? B : R; center(fitT(pp.t, f, 8, w - 6), f, 8, cx, yy - 3, pp.miss ? red : ink); }
      for (const l of m.nl) { yy += 8.5; center(l, I, 6.8, cx, yy - 1.5, mute); }
      return {cx, top, bottom: top + m.th + m.bh};
    }
    // Titre
    center(`ORGANIGRAMME — ASSEMBLÉE ${asm.toUpperCase()}`, B, 15, W / 2, 38, ink);
    center(`Cycle ${c.code} · d’après les responsabilités notées dans Mon Bureau`, R, 8.5, W / 2, 52, mute);
    if (o.manque.length || o.doublons.length) center(fitT([o.manque.length ? 'À pourvoir ou non renseigné : ' + o.manque.join(', ') : '', o.doublons.length ? 'À vérifier : ' + o.doublons.join(', ') : ''].filter(Boolean).join('   ·   '), R, 8, W - 2 * M), R, 8, W / 2, 65, red);
    // Collège des anciens
    const mem = membersAt(asm, c), fct = p => fonctionAt(c, p) ?? p.fonction;
    const nA = mem.filter(p => fct(p) === 'Ancien').length, nS = mem.filter(p => fct(p) === 'Assistant').length;
    const head = box(W / 2 - 120, 76, 240, 'Comité de service', COL.vert, null, null, `Frères nommés : ${nA} ancien${nA > 1 ? 's' : ''} · ${nS} assistant${nS > 1 ? 's' : ''}`);
    // Comité de service (3 cases) au-dessus de leurs services (6 colonnes)
    const g = 12, sw = (W - 2 * M - 5 * g) / 6, slotX = i => M + i * (sw + g);
    const colors = [COL.orange, COL.bleu, COL.violet], spans = [[0, 3], [3, 1], [4, 2]];
    const chefTop = head.bottom + 34;
    const chefs = o.blocks.map((b, i) => { const [a, n] = spans[i], gx = slotX(a), gw = n * sw + (n - 1) * g, w = Math.min(gw, n > 1 ? 210 : sw);
      return {b, i, x: gx + (gw - w) / 2, w}; });
    const drawn = chefs.map(ch => box(ch.x, chefTop, ch.w, ch.b.titre, colors[ch.i], ch.b.chefs, ch.b.aussi ? 'Aussi : ' + ch.b.aussi : ''));
    const bar1 = head.bottom + 17;
    line(head.cx, head.bottom, head.cx, bar1, COL.vert); line(drawn[0].cx, bar1, drawn[2].cx, bar1, COL.vert);
    drawn.forEach(d => line(d.cx, bar1, d.cx, chefTop, COL.vert));
    const svcTop = Math.max(...drawn.map(d => d.bottom)) + 34;
    let svcBottom = svcTop;
    chefs.forEach((ch, i) => {
      const [a] = spans[i], d = drawn[i], bar = svcTop - 15;
      const sv = ch.b.svc.map((x, k) => box(slotX(a + k), svcTop, sw, x.l.replace(/^Préposés? (aux?|à l’) ?/i, '').replace(/^Programme des /, ''), colors[i], x));
      svcBottom = Math.max(svcBottom, ...sv.map(v => v.bottom));
      // sous-services (Micros, Scène sous l'équipe audio-vidéo) : en retrait, reliés par un rail
      ch.b.svc.forEach((x, k) => { if (!x.sub.length) return;
        const rx = slotX(a + k) + 8; let t = sv[k].bottom + 10, last = t;
        for (const y2 of x.sub) { const sb = box(rx + 10, t, sw - 18, y2.l, colors[i], y2.main.length || y2.adj.length ? y2 : null, null, y2.main.length || y2.adj.length ? null : 'non renseigné');
          line(rx, t + 9, rx + 10, t + 9, colors[i]); last = t + 9; t = sb.bottom + 8; svcBottom = Math.max(svcBottom, sb.bottom); }
        line(rx, sv[k].bottom, rx, last, colors[i]); });
      line(d.cx, d.bottom, d.cx, bar, colors[i]);
      if (sv.length > 1) line(sv[0].cx, bar, sv.at(-1).cx, bar, colors[i]);
      sv.forEach(v => { line(v.cx, bar, v.cx, svcTop, colors[i]); if (sv.length === 1) line(d.cx, bar, v.cx, bar, colors[i]); });
    });
    // Autres responsabilités (TG et VCM toujours présents)
    const autres = [...new Set(['TG', 'VCM', ...o.autres.map(x => x.r)])].map(r => ({r, ...(o.autres.find(x => x.r === r) || {main: [], adj: []})}));
    const grp = (() => { const l = mem.filter(p => !['Radié', 'Démission'].includes(p.fonction)); return {main: l.filter(p => (p.resp || []).includes('Resp. de groupe')), adj: l.filter(p => (p.resp || []).includes('Resp. de groupe adj.'))}; })();
    if (grp.main.length || grp.adj.length) autres.push({r: 'Resp. de groupe', ...grp});
    const LBL = {TG: 'Conducteur Tour de Garde', VCM: 'Réunion Vie et ministère', 'Conseiller adj.': 'Conseiller adjoint', 'Comité de gestion': 'Comité de gestion', 'Resp. de groupe': 'Responsables de groupe', LDC: 'LDC', CLH: 'CLH'};
    let top = svcBottom + 30;
    page.drawText(T('AUTRES RESPONSABILITÉS'), {x: M, y: Y(top - 8), size: 8.5, font: B, color: COL.gris}); top += 2;
    for (let i = 0; i < autres.length; i += 6) {
      const row = autres.slice(i, i + 6).map((x, k) => box(slotX(k), top, sw, LBL[x.r] || x.r, COL.gris, x));
      top = Math.max(...row.map(v => v.bottom)) + 12;
    }
    // Association locale : président, secrétaire, trésorier, administrateurs
    { const who = r => mem.filter(p => (p.resp || []).includes(r)).map(nm), pr = who('Président (assoc.)'), se = who('Secrétaire (assoc.)'), tr = who('Trésorier (assoc.)'), ad = who('Administrateur (assoc.)');
      const parts = [['Président', pr], ['Secrétaire', se], ['Trésorier', tr]].map(([l, v]) => `${l} : ${v.length ? v.join(', ') : 'non renseigné'}`);
      if (ad.length) parts.push(`Administrateur${ad.length > 1 ? 's' : ''} : ${ad.join(', ')}`);
      const aw = W - 2 * M, lines = wrapT(parts.join('   ·   '), R, 8.5, aw - 120), ah = Math.max(18, 6 + lines.length * 11);
      if (top + ah > H - 22) top = H - 22 - ah;   // reste sur la page
      const teal = rgb(.05, .45, .48);
      page.drawRectangle({x: M, y: Y(top + ah), width: 110, height: ah, color: teal});
      page.drawText(T('ASSOCIATION'), {x: M + 55 - width('ASSOCIATION', B, 8.5) / 2, y: Y(top + ah / 2 + 3), size: 8.5, font: B, color: white});
      page.drawRectangle({x: M + 110, y: Y(top + ah), width: aw - 110, height: ah, color: white, borderColor: teal, borderWidth: 1});
      lines.forEach((l, i) => page.drawText(l, {x: M + 118, y: Y(top + 6 + (i + 1) * 11 - 3.5 + (ah - 6 - lines.length * 11) / 2), size: 8.5, font: R, color: ink}));
      top += ah + 12; }
    page.drawText(T(`Mon Bureau${App.circoPied()} · ${asm} · cycle ${c.code} · imprimé le ${api.dateLongue()}`), {x: M, y: 12, size: 7, font: R, color: mute});
  }
  /* ---------- Fiche assemblée (PDF, A4 portrait) : indicateurs du dernier cycle (écart avec le précédent),
     responsables, puis la fiche de l'assemblée (salle, places, communes, témoignage public…) ---------- */
  // Nouveaux proclamateurs (Nv.pro) = nouveaux PNB du cycle (un nouveau proclamateur n'est pas encore baptisé), d'après la liste des proclamateurs
  function nvproCount(c, asm) {
    const rows = membersAt(asm, c).map(p => ({p, e: entry(c, p)})).filter(r => !DEPARTS.includes(r.e.evt));
    if (!rows.some(r => !r.e.$new)) return null;   // liste des proclamateurs pas encore tenue pour ce cycle
    return rows.filter(r => { const pv = prevStatut(c, r.p), ev = evtDe(r.e, pv); return ev === 'Nouveau PNB' || (r.e.plus || []).includes('Nouveau PNB') || sigList(c, r.p, r.e, pv, ev).includes('Nouveau PNB'); }).length;
  }
  // Tableau de bord : Nv.pro rempli d'après la liste des proclamateurs (case vide, ou valeur déjà mise automatiquement ;
  // une valeur tapée à la main n'est jamais remplacée)
  function syncNvpro(cs) {
    let n2 = 0;
    for (const c of cs) for (const a of store().assemblees.filter(x => !isGroup(x))) {
      const v = nvproCount(c, a); if (v === null) continue;
      c.valeurs[a] ??= {}; c.autoNv ??= {};
      const cur = n(c.valeurs[a].nvpro), auto = c.autoNv[a];
      if ((cur === null || (auto !== undefined && cur === auto)) && cur !== v) { c.valeurs[a].nvpro = v; c.autoNv[a] = v; n2++; }
    }
    if (n2) api.save();
    return n2;
  }
  async function ficheAsmPdf(name) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    const S = store(), f = S.fiches[name] || {}, cy = sortedCycles(), c = cy.at(-1), pv = c ? prevCycle(c) : null;
    const doc = await PDFDocument.create(), R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    doc.setTitle(T(`Fiche assemblée ${name}`));
    const W = 595.28, H = 841.89, M = 40, hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
    const ink = hex('#1f2328'), mute = hex('#6b7280'), blue = hex('#1f3f66'), line = hex('#d0d7de'), soft = hex('#f6f8fb'), green = hex('#1a7f37'), red = hex('#c0392b');
    let page = doc.addPage([W, H]), y = H - M;
    const tw = (t, fo, z) => fo.widthOfTextAtSize(T(t), z);
    const fit = (t, fo, z, w) => { t = T(t); if (fo.widthOfTextAtSize(t, z) <= w) return t; while (t.length > 1 && fo.widthOfTextAtSize(t + '…', z) > w) t = t.slice(0, -1); return t + '…'; };
    const wrap = (t, fo, z, w) => { const out = []; for (const para of String(t ?? '').split(/\r?\n/).map(T)) { let cur = ''; for (const wd of para.split(/\s+/)) { const nx = cur ? cur + ' ' + wd : wd; if (fo.widthOfTextAtSize(nx, z) <= w) cur = nx; else { if (cur) out.push(cur); cur = wd; } } out.push(cur); } return out; };
    const txt = (t, x, yy, o = {}) => page.drawText(o.w ? fit(t, o.font || R, o.size || 9, o.w) : T(t), {x, y: yy, size: o.size || 9, font: o.font || R, color: o.color || ink});
    const right = (t, xr, yy, o = {}) => txt(t, xr - tw(t, o.font || R, o.size || 9), yy, o);
    const need = h => { if (y - h < M + 16) { page = doc.addPage([W, H]); y = H - M; } };
    const titre = (t) => { need(30); y -= 8; txt(t, M, y - 10, {font: B, size: 11.5, color: blue}); y -= 15; page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: .6, color: line}); y -= 8; };
    // en-tête
    if (App.circoNom()) { txt(App.circoNom().toUpperCase(), M, y - 9, {font: B, size: 8.5, color: mute}); y -= 14; }
    txt(name, M, y - 20, {font: B, size: 22, color: blue}); right(c ? `Cycle ${c.code}` : 'Aucun cycle', W - M, y - 18, {font: B, size: 12, color: blue}); y -= 28;
    txt(`Fiche assemblée${f.numero ? ' · n° ' + f.numero : ''}${c && c.libelle ? ' · ' + c.libelle : ''}`, M, y - 8, {size: 9, color: mute, w: W - 2 * M}); y -= 12;
    page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: 1, color: blue}); y -= 4;
    // indicateurs du dernier cycle, groupe par groupe
    titre(c ? `Indicateurs du cycle ${c.code}${pv ? ` (écart avec ${pv.code})` : ''}` : 'Indicateurs');
    if (!c) { txt('Aucun cycle importé.', M, y - 8, {color: mute}); y -= 18; }
    else {
      const cols = 4, gap = 5, bw = (W - 2 * M - (cols - 1) * gap) / cols, bh = 26;
      for (const g of GROUPS) {
        const inds = IND.filter(i => i.g === g); need(14 + Math.ceil(inds.length / cols) * (bh + gap));
        txt(g, M, y - 8, {font: B, size: 8, color: mute}); y -= 11;
        inds.forEach((ind, k) => { const col = k % cols, x = M + col * (bw + gap); if (col === 0 && k) y -= bh + gap;
          const val = (cy2, k) => { const x = n(cy2.valeurs[name]?.[k]); return x === null && k === 'nvpro' ? nvproCount(cy2, name) : x; };
          const v = val(c, ind.k), p = pv ? val(pv, ind.k) : null, ratio = RATIO[ind.k] ? n(c.valeurs[name]?.[RATIO[ind.k]]) : null;
          page.drawRectangle({x, y: y - bh, width: bw, height: bh, color: soft, borderColor: line, borderWidth: .5});
          txt(ind.t || ind.l, x + 5, y - 10, {size: 7, color: mute, w: bw - 10});
          txt(v === null ? '—' : fmt(v), x + 5, y - 22, {font: B, size: 12, color: v === null ? mute : blue});
          const sub = [ratio && v !== null ? Math.round(v / ratio * 100) + ' %' : '', v !== null && p !== null && v !== p ? `${v > p ? '+' : ''}${fmt(v - p)}` : ''].filter(Boolean);
          let xr = x + bw - 5; for (const t of sub.reverse()) { right(t, xr, y - 21, {size: 7.5, font: /^[+-]/.test(t) ? B : R, color: /^\+/.test(t) ? green : /^-/.test(t) ? red : mute}); xr -= tw(t, R, 7.5) + 8; } });
        y -= bh + 6;
      }
      if (c.notes?.[name]) { need(30); txt('Remarque du cycle :', M, y - 8, {font: B, size: 8.5}); const ls = wrap(c.notes[name], R, 8.5, W - 2 * M - 90); ls.forEach((l, i) => txt(l, M + 90, y - 8 - i * 11, {size: 8.5})); y -= 10 + ls.length * 11; }
    }
    // territoire : population, principales communes, proclamateurs par habitant (Territoires S-13)
    const z = App.terr?.zone(name), prz = App.terr?.procl(name);
    if (z && (z.habitants || (z.communes || []).length)) {
      titre('Territoire de l’assemblée');
      const rt = z.habitants && prz ? App.terr.ratio(z.habitants, prz.n) : null;
      const cases = [['Population du territoire', z.habitants ? `${App.terr.fmt(z.habitants)} habitants` : '—'], ['Superficie', z.km2 ? `${App.terr.fmt(z.km2)} km²${z.habitants ? ` · ${App.terr.fmt(z.habitants / z.km2)} hab./km²` : ''}` : '—'],
        ['Proclamateurs par habitant', rt ? `1 proclamateur pour ${App.terr.fmt(rt)} habitants` : '—']];
      const cw = (W - 2 * M - 10) / 3; need(36);
      cases.forEach(([l, v], i) => { const x = M + i * (cw + 5); page.drawRectangle({x, y: y - 30, width: cw, height: 30, color: soft, borderColor: line, borderWidth: .5});
        txt(l, x + 6, y - 10, {size: 7.5, color: mute, w: cw - 12}); txt(v, x + 6, y - 24, {font: B, size: i === 2 ? 9.5 : 10.5, color: blue, w: cw - 12}); });
      y -= 36;
      if (rt) { txt(`(${App.terr.fmt(z.habitants)} habitants ÷ ${prz.n} proclamateurs${prz.source === 'S-21' ? ' (S-21 validées)' : prz.source === 'liste' ? ' (liste)' : ''}, analyse du cycle ${prz.cycle})`, M, y - 7, {size: 7.5, color: mute}); y -= 12; }
      if ((z.communes || []).length) { const ls = wrap(z.communes.join(', '), R, 8.8, W - 2 * M - 135); need(6 + Math.max(2, ls.length) * 11);
        txt('Principales communes', M, y - 8, {font: B, size: 8.8}); if (z.nbCommunes > (z.communes || []).length) txt(`(sur ${z.nbCommunes} communes)`, M, y - 19, {size: 7.5, color: mute}); ls.forEach((l, i) => txt(l, M + 135, y - 8 - i * 11, {size: 8.8})); y -= 6 + Math.max(z.nbCommunes > z.communes.length ? 2 : 1, ls.length) * 11; }
    }
    // responsables (annuaire)
    const mem = members(name), resp = r => mem.filter(p => (p.resp || []).includes(r)).map(p => `${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim()).join(', ');
    const anc = mem.filter(p => p.fonction === 'Ancien').length, ass = mem.filter(p => p.fonction === 'Assistant').length;
    const R0 = [['CCA', resp('CCA') || f.cca || ''], ['Secrétaire', resp('Secrétaire')], ['Resp. prédication', resp('Resp. Prédication')], ['Dans l’annuaire', `${mem.length} personnes · ${anc} anciens · ${ass} assistants`]].filter(([, v]) => v);
    if (R0.length) { titre('Responsables');
      for (const [l, v] of R0) { need(13); txt(l, M, y - 8, {font: B, size: 9}); txt(v, M + 120, y - 8, {size: 9, w: W - 2 * M - 120}); y -= 13; } }
    // fiche de l'assemblée
    // communes et population reprises du territoire : déjà dans la rubrique « Territoire de l'assemblée »
    const dejaTerr = k => z && ['communes', 'population'].includes(k) && String(f[k]).trim() === String(S.fichesAuto?.[name]?.[k] ?? '').trim();
    const champs = FICHE.filter(x => String(f[x.k] || '').trim() && String(f[x.k]).trim() !== '-' && x.k !== 'cca' && x.k !== 'numero' && !dejaTerr(x.k));
    titre('Fiche de l’assemblée');
    if (!champs.length) { txt('Fiche non renseignée.', M, y - 8, {color: mute}); y -= 18; }
    for (const x of champs) { const lw = 135, ls = wrap(f[x.k], R, 8.8, W - 2 * M - lw).filter((l, i, a) => l || (i && i < a.length - 1)); need(5 + ls.length * 11);
      const ll = wrap(x.l, B, 8.8, lw - 8); ll.forEach((l, i) => txt(l, M, y - 8 - i * 11, {font: B, size: 8.8}));
      ls.forEach((l, i) => txt(l, M + lw, y - 8 - i * 11, {size: 8.8})); y -= 5 + Math.max(ls.length, ll.length) * 11; }
    const pages = doc.getPages();
    pages.forEach((pg, i) => pg.drawText(T(`Mon Bureau${App.circoPied()} · fiche ${name}${pages.length > 1 ? ` · page ${i + 1}/${pages.length}` : ''} · imprimé le ${api.dateLongue()}`), {x: M, y: 18, size: 7, font: R, color: mute}));
    return doc.save();
  }
  function assembleeView(el, name) {
    if (App.terr?.remplirFiches()) api.save();   // communes et population du territoire (Territoires S-13)
    const S = store(), cycles = sortedCycles();
    const f = S.fiches[name] ??= {};
    const mem = members(name), last = cycles.at(-1);
    const anc = mem.filter(p => p.fonction === 'Ancien').length, ass = mem.filter(p => p.fonction === 'Assistant').length;
    const keyInds = IND.filter(i => ['a', 'ass', 'procl', 'ir', 'eb', 'pp', 'pa', 'sem', 'we', 'vsem', 'vwe', 'memorial', 'terr', 'nonparc', 'bapt'].includes(i.k));
    el.innerHTML = `<div class="page-head"><div><h1>${api.esc(name)} <span style="font-size:14px;vertical-align:middle">${badges(name)}</span></h1><p><a href="#/circonscription">← Tableau de bord</a> · <a href="#/circonscription/proclamateurs/${encodeURIComponent(name)}">Étude des proclamateurs</a></p></div>
      <div class="row"><button class="btn" id="fAsm" title="Indicateurs du dernier cycle et fiche de l’assemblée">Fiche assemblée (PDF)</button><button class="btn" id="fPdf">Fiche de préparation de visite (PDF)</button><button class="btn primary" id="fSave">Enregistrer la fiche</button></div></div>
      ${particulCard(name)}
      ${docsCard(name)}
      ${organiCard(name)}
      <div class="grid" style="margin-bottom:16px">
        <div class="card"><div class="muted small">Dans l'annuaire</div><div class="stat">${mem.length}</div><div class="small muted">${anc} anciens · ${ass} assistants</div></div>
        ${last ? ['procl', 'pp', 'sem'].map(k => { const v = n(last.valeurs[name]?.[k]); const pv = prevCycle(last) ? n(prevCycle(last).valeurs[name]?.[k]) : null;
          return `<div class="card"><div class="muted small">${IND.find(i => i.k === k).t || IND.find(i => i.k === k).l} (${last.code})</div><div class="stat">${fmt(v) || '—'}</div><div class="small muted">${v !== null && pv !== null ? `${v - pv >= 0 ? '+' : ''}${fmt(v - pv)} par rapport à ${prevCycle(last).code}` : ''}</div></div>`; }).join('') : ''}
      </div>
      <div class="card stack" style="margin-bottom:16px"><strong>Indicateurs par cycle</strong>
        <div class="table-wrap"><table class="list"><thead><tr><th>Cycle</th>${keyInds.map(i => `<th style="text-align:right" title="${api.esc(i.t || i.l)}">${api.esc(i.l)}</th>`).join('')}</tr></thead><tbody>
        ${cycles.map(c => `<tr><td><strong>${c.code}</strong></td>${keyInds.map(i => `<td style="text-align:right">${fmt(n(c.valeurs[name]?.[i.k]))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${keyInds.length + 1}" class="muted">Aucun cycle.</td></tr>`}</tbody></table></div>
        ${cycles.length ? lineChart(cycles.map(c => c.code), [
          {name: 'Proclamateurs', values: cycles.map(c => n(c.valeurs[name]?.procl))}, {name: 'Assistance semaine', values: cycles.map(c => n(c.valeurs[name]?.sem))},
          {name: 'Assistance WE', values: cycles.map(c => n(c.valeurs[name]?.we))}], {title: 'Proclamateurs et assistance'}) : ''}
        ${cycles.some(c => c.notes[name]) ? `<div class="small"><strong>Remarques des cycles :</strong><ul style="margin:4px 0">${cycles.filter(c => c.notes[name]).map(c => `<li>${c.code} : ${api.esc(c.notes[name])}</li>`).join('')}</ul></div>` : ''}
      </div>
      <form class="card stack" id="fForm" onsubmit="return false"><strong>Fiche de l'assemblée</strong>
        <div class="form-grid">${FICHE.map(x => `<label class="field ${x.long ? 'wide' : ''}"><span>${x.l}</span>${x.long ? `<textarea name="${x.k}" rows="${x.k === 'points' ? 5 : 2}">${api.esc(f[x.k] || '')}</textarea>` : `<input type="text" name="${x.k}" value="${api.esc(f[x.k] || '')}">`}</label>`).join('')}</div>
        <p class="small muted" style="margin:0">Les codes (alarme, Wi-Fi, Zoom) se rangent dans le <a href="#/coffre">Coffre</a>.</p></form>`;
    const saveForm = () => { const fm = api.$('#fForm', el); for (const x of FICHE) f[x.k] = fm[x.k].value.trim(); api.save(); };
    api.$('#fSave', el).addEventListener('click', () => { saveForm(); api.toast('Fiche enregistrée'); });
    bindParticul(el, name, () => { saveForm(); assembleeView(el, name); });
    bindDocs(el, name, () => { saveForm(); assembleeView(el, name); });
    api.$('#fAsm', el).addEventListener('click', async () => { saveForm();
      try { api.download(App.pdf.fileName(`Fiche ${name}`) + '.pdf', await ficheAsmPdf(name), 'application/pdf'); } catch (e) { console.error(e); api.toast('PDF impossible : ' + e.message, 'error'); } });
    api.$('#fPdf', el).addEventListener('click', async () => {
      saveForm();
      const prof = api.data.settings.profil, prev = last ? prevCycle(last) : null;
      const line = i => { const v = last ? n(last.valeurs[name]?.[i.k]) : null, p = prev ? n(prev.valeurs[name]?.[i.k]) : null;
        return v === null ? '' : `<li><b>${api.esc(i.t || i.l)}</b> : ${fmt(v)}${p !== null ? ` (${prev.code} : ${fmt(p)})` : ''}</li>`; };
      const html = `<h2>Préparation de visite — ${api.esc(name)}</h2><p>${api.esc(api.dateLongue())}${prof.nom ? ' · ' + api.esc(prof.prenom + ' ' + prof.nom) : ''}</p>
        <h3>Points pour la visite</h3>${(f.points || '—').split('\n').map(l => `<p>${api.esc(l)}</p>`).join('')}
        ${last ? `<h3>Indicateurs du cycle ${last.code}</h3><ul>${keyInds.map(line).join('')}</ul>` : ''}
        ${last?.notes[name] ? `<p><b>Remarque :</b> ${api.esc(last.notes[name])}</p>` : ''}
        <h3>Annuaire</h3><p>${mem.length} personnes, dont ${anc} anciens et ${ass} assistants.</p>
        ${mem.filter(p => p.fonction).length ? `<ul>${mem.filter(p => p.fonction).sort((a, b) => a.fonction.localeCompare(b.fonction) || a.nom.localeCompare(b.nom)).map(p => `<li>${api.esc(p.fonction)} : ${api.esc(p.prenom + ' ' + p.nom)}${p.telephone ? ' — ' + api.esc(p.telephone) : ''}</li>`).join('')}</ul>` : ''}
        <h3>Témoignage et salle</h3><ul>${FICHE.filter(x => !['points', 'remarques'].includes(x.k) && f[x.k]).map(x => `<li><b>${x.l}</b> : ${api.esc(f[x.k]).replace(/\n/g, ' ; ')}</li>`).join('')}</ul>
        ${f.remarques ? `<h3>Remarques</h3><p>${api.esc(f.remarques)}</p>` : ''}`;
      api.download(App.pdf.fileName(`Préparation visite - ${name}`) + '.pdf', await App.pdf.render(html, {title: `Préparation de visite — ${name}`}), 'application/pdf');
    });
  }


  /* ---------- Étude proclamateur par proclamateur ---------- */
  // « NP » : inscrit dans l'annuaire sans être proclamateur ni PNB (un proclamateur est nécessairement baptisé)
  const STATUTS = [{v: '', l: 'Proclamateur'}, {v: 'PNB', l: 'PNB'}, {v: 'IN', l: 'IN'}, {v: 'PP', l: 'PP'}, {v: 'PAP', l: 'PAP'}, {v: 'PS', l: 'PS'}, {v: 'NP', l: 'Non proclamateur'}];
  const ACTIF = st => st === '' || st === 'PP' || st === 'PAP' || st === 'PS' || st === undefined;   // baptisé et actif
  const EVTS = ['Nouveau dans la liste', 'Emménagement', 'De nouveau actif', 'Réintégration', 'Devenu inactif', 'Baptisé', 'Nouveau PNB', 'Déménagement', 'Décédé(e)'];
  const DEPARTS = ['Déménagement', 'Décédé(e)'];   // retirés de la liste et de l'annuaire au cycle suivant
  const SHORT = {'Devenu inactif': 'Nouvelle IN', 'Baptisé': 'Baptême'};
  const EVT_STYLE = {'Nouveau dans la liste': 'ok', 'Emménagement': 'ok', 'De nouveau actif': 'ok', 'Réintégration': 'ok', 'Baptisé': 'ok', 'Nouveau PNB': 'ok', 'Devenu inactif': 'warn', 'Déménagement': 'warn', 'Décédé(e)': 'warn'};
  // Évolution déduite du statut au cycle précédent
  // nouveau cycle : les personnes baptisées depuis le cycle précédent ont « Baptisé » dans Évolution (et ne sont plus PNB)
  function marquerBaptises(c, last) {
    reporterBaptemes();
    const today = new Date().toISOString().slice(0, 10), depuis = last ? (last.cree || cyclePeriode(last)?.[0] || '') : '';
    let k = 0; const S2 = suivi(c);
    for (const p of api.data.persons) {
      if (!p.bapteme || p.bapteme > today || (depuis && p.bapteme <= depuis) || (!depuis && !last)) continue;
      if (S2[p.id]?.evt || (last && suivi(last)[p.id]?.evt === 'Baptisé')) continue;   // déjà noté au cycle précédent
      const e = {...entry(c, p)}; delete e.$new; if (e.statut === 'PNB' || e.statut === 'NP') e.statut = ''; e.evt = 'Baptisé';
      S2[p.id] = e; k++;
    }
    return k;
  }
  // « Aucune » choisi : le repérage automatique (évolution et surlignage auto) est annulé pour ce cycle
  const evtDe = (e, ps) => e.evt === 'Aucune' ? '' : e.evt || autoEvt(ps, e.statut);
  function autoEvt(prevSt, st) {
    if (prevSt === undefined) return '';
    if (prevSt === 'IN' && ACTIF(st)) return 'De nouveau actif';
    if (ACTIF(prevSt) && st === 'IN') return 'Devenu inactif';
    if (prevSt === 'PNB' && ACTIF(st)) return 'Baptisé';
    if (prevSt === 'NP' && st === 'PNB') return 'Nouveau PNB';
    return '';
  }
  // Ligne à surligner : nouveau PNB, baptême, nouveau PP, nouveau PAP, proposition comme ancien ou assistant
  const SIGNALS = ['Nouveau PNB', 'Baptême', 'Réintégration', 'Nouveau PP', 'Nouveau PAP', 'Proposition ancien', 'Proposition assistant'];
  const SIG_ONLY = ['Nouveau PP', 'Nouveau PAP', 'Nouveau PS', 'Arrêt PP', 'Proposition ancien', 'Proposition assistant', 'Sous restrictions', 'Blâme', 'Sans raison'];
  const SIG_JAUNE = ['Proposition ancien', 'Proposition assistant', 'Sous restrictions', 'Blâme', 'Démission', 'Nouveau PP'];   // surlignés en jaune dans le bilan PDF
  const SIG_LABEL = x => x === 'Sans raison' ? 'Surligner sans raison' : x;
  const hasAE = t => /(^|[^A-Za-zÀ-ÿ])AE([^A-Za-zÀ-ÿ]|$)/.test(t || '');
  // Texte du suivi avec « AE » en gras rouge surligné
  const fmtSuivi = t => api.esc(t || '').replace(/(^|[^A-Za-zÀ-ÿ])AE(?=[^A-Za-zÀ-ÿ]|$)/g, '$1<b style="color:#c00;background:#ffe866;padding:0 2px">AE</b>');
  // Premier cycle (jusqu'à c) où la personne est notée radiée
  function radieDepuis(c, p) {
    let first = '';
    for (const x of sortedCycles()) { if (x.code > c.code) break; const f = fonctionAt(x, p); if (f === 'Radié') { if (!first) first = x.code; } else if (f !== undefined) first = ''; }
    return first;
  }
  // Visite pastorale : notée dans le suivi du cycle (date) ; dans les cycles suivants, la dernière visite est rappelée
  function visitePrec(c, p) {
    for (const x of sortedCycles().filter(y => y.code < c.code).reverse()) { const v = store().suivi?.[x.id]?.[p.id]?.vp; if (v) return {code: x.code, date: v === true ? '' : v}; }
    return null;
  }
  const dateFr = d => d ? new Date(d + 'T12:00').toLocaleDateString('fr-FR') : '';
  // Toutes les raisons de surligner une ligne pour le cycle c
  function sigList(c, p, e, ps, ev) {
    if (e.signal === 'Aucun') return [];
    const out = [];
    if (e.signal) out.push(e.signal);
    for (const x of e.plus || []) if (SIG_ONLY.includes(x) || SIGNALS.includes(x)) out.push(x);   // autres points ajoutés à la main
    const a = e.evt === 'Aucune' ? '' : autoSignal(ps, e.statut, ev); if (a) out.push(a);
    if (hasAE(suiviOf(c, p, e).txt)) out.push('AE');
    if (radieDepuis(c, p) === c.code) out.push('Radié');
    // Démission d'un ancien ou d'un assistant : signalée le cycle où elle est notée
    { const pc = prevCycle(c), fp = pc ? fonctionAt(pc, p) : undefined; if (fonctionAt(c, p) === 'Démission' && fp !== undefined && fp !== 'Démission') out.push('Démission'); }
    return out.filter((x, i, l) => l.indexOf(x) === i);
  }
  function autoSignal(prevSt, st, evt) {
    // un proclamateur est baptisé : il ne peut pas « redevenir » PNB, seul un non-proclamateur devient PNB
    if (evt === 'Nouveau PNB' || (prevSt === 'NP' && st === 'PNB')) return 'Nouveau PNB';
    if (evt === 'Baptisé') return 'Baptême';
    if (evt === 'Réintégration') return 'Réintégration';   // réintégré : ligne surlignée
    if (prevSt !== undefined && prevSt !== 'PP' && st === 'PP') return 'Nouveau PP';
    if (prevSt !== undefined && prevSt !== 'PAP' && st === 'PAP') return 'Nouveau PAP';
    if (prevSt !== undefined && prevSt !== 'PS' && st === 'PS') return 'Nouveau PS';
    if (prevSt === 'PP' && st !== undefined && st !== 'PP') return 'Arrêt PP';
    return '';
  }
  // Fonction au moment du cycle : instantané enregistré (fct), sinon la fonction actuelle pour le dernier cycle
  /* Annuaire : la fonction de chaque personne suit le cycle le plus récent où elle a été notée lors de l'étude
     (Ancien, Assistant, aucune ; « Radié » ou « Démission » = plus de fonction). */
  function syncFonctions() {
    const cs = sortedCycles().reverse(), sv = store().suivi || {}; let n2 = 0;
    for (const p of api.data.persons) {
      const c = cs.find(x => sv[x.id]?.[p.id]?.fct !== undefined); if (!c) continue;
      if (p.fctAt && !(sv[c.id][p.id].fctAt > p.fctAt)) continue;   // changée dans l'annuaire après l'étude : l'annuaire garde sa valeur
      const f = sv[c.id][p.id].fct, v = ['Ancien', 'Assistant'].includes(f) ? f : ['', 'Radié', 'Démission'].includes(f) ? '' : null;
      if (v !== null && (p.fonction || '') !== v) { p.fonction = v; n2++; }
    }
    if (n2) api.save();
    return n2;
  }
  App.circoSyncFonctions = syncFonctions;
  function fonctionAt(c, p) {
    const e = store().suivi?.[c.id]?.[p.id];
    if (e && e.fct !== undefined) return e.fct;
    return sortedCycles().at(-1)?.id === c.id ? (p.fonction || '') : undefined;
  }
  // Dernière fiche enregistrée avant le cycle c (on remonte les cycles : un statut non retouché se prolonge)
  // Parti (déménagement, décès) lors d'un cycle précédent, sans retour noté depuis : ne figure plus dans les cycles suivants
  const RETOURS = ['Emménagement', 'Nouveau dans la liste', 'De nouveau actif', 'Réintégration'];
  function partiAvant(c, p) {
    if (RETOURS.includes(store().suivi?.[c.id]?.[p.id]?.evt)) return null;
    for (const x of sortedCycles().filter(y => y.code < c.code).reverse()) {
      const ev = store().suivi?.[x.id]?.[p.id]?.evt;
      if (DEPARTS.includes(ev)) return {cycle: x, motif: ev};
      if (RETOURS.includes(ev)) return null;
    }
    return null;
  }
  const membersAt = (asm, c) => members(asm).filter(p => !partiAvant(c, p));
  function lastStored(c, p) { for (const x of sortedCycles().filter(y => y.code < c.code).reverse()) { const pe = store().suivi?.[x.id]?.[p.id]; if (pe) return pe; } return null; }
  function prevStatut(c, p) { const pe = lastStored(c, p); return pe ? (pe.statut || '') : undefined; }
  // Couleur de ligne : IN gris, ancien bleu foncé, assistant bleu clair, PP orange
  function rowStyle(p, e, f = p.fonction) {
    if (e.statut === 'IN') return 'background:#e3e3e3;color:#555';
    p = {...p, fonction: f};   // fonction du cycle affiché (un radié n'est plus ancien ni assistant)
    if (p.fonction === 'Ancien') return 'background:#1f3f66;color:#fff';
    if (p.fonction === 'Assistant') return 'background:#d6e6f7;color:#1f2328';
    if (e.statut === 'PP') return 'background:#fbd9b5;color:#1f2328';
    if (e.statut === 'PAP') return 'background:#fdeedd;color:#1f2328';   // orange plus léger que les PP
    if (e.statut === 'PS') return 'background:#f8cfcf;color:#1f2328';
    return '';
  }
  const HEURES_MOIS = 50;
  const RESPS = ['CCA', 'Secrétaire', 'Resp. Prédication', 'TG', 'VCM', 'Conseiller adj.', 'Resp. de groupe', 'Aumônier', 'CLH', 'LDC', 'Télévolontaire',
    'Comité de gestion', 'Comptes', 'Territoires', 'Publications', 'Discours publics', 'Accueil', 'Audio/vidéo', 'Micros', 'Scène', 'Entretien',
    'Président (assoc.)', 'Secrétaire (assoc.)', 'Trésorier (assoc.)', 'Administrateur (assoc.)'];
  const suivi = c => (store().suivi ??= {})[c.id] ??= {};
  // Mois du cycle : A = septembre → février, B = mars → août
  function cycleStart(code) { const y = Number(code.slice(0, 4)); return /A$/.test(code) ? new Date(y - 1, 8, 1) : new Date(y, 2, 1); }
  // Épouse d'un frère nommé : choix enregistré (p.epouse = id, ou 'aucune'), sinon déduction :
  // même nom, même assemblée, même adresse ou même téléphone, pas un frère, écart d'âge raisonnable
  const sameTxt = (a, b) => a && b && api.norm(a) === api.norm(b);
  function spouseCandidates(p) {
    return api.data.persons.filter(q => q.id !== p.id && sameTxt(q.assemblee, p.assemblee) && q.civilite !== 'Frère' && !['Ancien', 'Assistant'].includes(q.fonction) && sameTxt(q.nom, p.nom));
  }
  function spouseOf(p) {
    if (p.epouse === 'aucune') return null;
    if (p.epouse) return api.data.persons.find(q => q.id === p.epouse) || null;
    let l = spouseCandidates(p).filter(q => sameTxt(q.adresse, p.adresse) || sameTxt((q.telephone || '').replace(/\D/g, ''), (p.telephone || '').replace(/\D/g, '')) || !q.adresse || !p.adresse);
    const age = x => x.naissance ? App.annuaire.yearsSince(x.naissance) : null;
    if (age(p) !== null) l = l.filter(q => age(q) === null || Math.abs(age(q) - age(p)) <= 15);
    return l.length === 1 ? l[0] : null;
  }
  // Heures PP : cumul depuis le début de l'année de service (1er septembre), objectif 50 h × mois écoulés.
  // Réglable par cycle (1 à 12 mois), par exemple 12 pour le total d'une année de service complète.
  // PA du tableau du cycle : cycle A = campagne mondiale (septembre), cycle B = période du Mémorial.
  // On affiche celui du cycle et le plus récent de l'autre type.
  // PA de la campagne de septembre et du Mémorial : saisis dans l'onglet Proclamateurs (paCamp / paMem) ;
  // à défaut, la colonne PA du tableau du cycle (cycle A = campagne, cycle B = Mémorial).
  function paCampagne(x, asm, kind) {
    const v = x.valeurs?.[asm] || {};
    if (kind === 'camp') return n(v.paCamp) ?? (/A$/.test(x.code) ? n(v.pa) : null);
    return n(v.paMem) ?? (/B$/.test(x.code) ? n(v.pa) : null);
  }
  function campagnesPA(c, asm) {
    const out = [], cs = sortedCycles().filter(x => x.code <= c.code).reverse();
    for (const [kind, lab] of [['camp', 'Campagne de septembre'], ['mem', 'Mémorial']]) {
      const x = cs.find(y => paCampagne(y, asm, kind) !== null);
      if (x) out.push(`${lab}${x.id === c.id ? '' : ' (' + x.code + ')'} : ${paCampagne(x, asm, kind)}`);
    }
    return out;
  }
  function monthsElapsed(c) {
    if (c.mois) return c.mois;
    const now = new Date(), sy = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    const m = (now.getFullYear() - sy) * 12 + now.getMonth() - 8;   // mois terminés depuis septembre
    return Math.max(1, Math.min(12, m));
  }
  // PP : heures de prédication + crédit d'heures (accordé quand l'objectif n'est pas atteint) — total comparé à l'objectif
  const totPP = e => (e.heures === null || e.heures === undefined || e.heures === '') && !e.credit ? null : (Number(e.heures) || 0) + (Number(e.credit) || 0);
  function entry(c, p) {
    const S = suivi(c);
    if (!S[p.id]) {
      const pe = lastStored(c, p);
      // sans cycle précédent : le statut de la fiche de l'annuaire (PNB, PP, PS lus sur les S-21)
      return {statut: pe ? pe.statut || '' : (['PNB', 'PP', 'PS'].includes(p.statut) ? p.statut : ''), heures: null, eb: null, pa: null, ir: null, $new: true};
    }
    if (S[p.id].evt === 'Réactivé') S[p.id].evt = 'De nouveau actif';   // ancien intitulé
    return S[p.id];
  }
  // Suivi : repris du dernier cycle précédent qui en a un, tant qu'il n'est pas modifié pour ce cycle
  // ('' enregistré = suivi effacé volontairement, il n'est plus repris).
  function suiviOf(c, p, e) {
    if (e && e.suivi !== undefined) return {txt: e.suivi, from: ''};
    for (const x of sortedCycles().filter(y => y.code < c.code).reverse()) {
      const pe = store().suivi?.[x.id]?.[p.id];
      if (pe && pe.suivi !== undefined) return {txt: pe.suivi, from: pe.suivi ? x.code : ''};
    }
    return {txt: '', from: ''};
  }
  function setEntry(c, p, k, v) {
    const S = suivi(c), e = S[p.id] ??= {...entry(c, p)}; delete e.$new;
    if (k === 'suivi') { e.suivi = v; api.save(); return; }
    const avant = e.statut || '';
    if (v === '' || v === null || (typeof v === 'number' && isNaN(v))) delete e[k]; else e[k] = v;
    // statut changé sur un cycle passé : les cycles suivants qui avaient encore l'ancien statut le reprennent,
    // jusqu'au premier cycle où un autre statut a été choisi
    if (k === 'statut' && (v || '') !== avant) {
      let n = 0;
      for (const x of sortedCycles().filter(y => y.code > c.code)) {
        const pe = store().suivi?.[x.id]?.[p.id]; if (!pe) continue;
        if ((pe.statut || '') !== avant) break;
        if (v) pe.statut = v; else pe.statut = '';
        if (v === 'PP' || v === 'PAP' || v === 'PS') delete pe.pa;
        if (v !== 'PP') { delete pe.heures; delete pe.credit; }
        n++;
      }
      if (n) api.toast(`Statut repris aussi dans ${n} cycle${n > 1 ? 's' : ''} suivant${n > 1 ? 's' : ''}.`);
    }
    if (k === 'statut' && (v === 'PP' || v === 'PAP' || v === 'PS')) delete e.pa;
    if (k === 'statut' && v !== 'PP') { delete e.heures; delete e.credit; }
    if (k === 'statut' && v === 'NP') { delete e.eb; delete e.pa; delete e.ir; }
    api.save();
  }

  // Notation du classeur : « x2 », « PAx1 », « IRx3 », « 1EB », « 198h », « IN », « PNB », « PAP »…, combinées avec « / »
  function parseCell(raw) {
    const out = {}; if (raw === null || raw === undefined || raw === '') return out;
    for (let t of String(raw).split('/')) {
      t = t.trim(); const u = api.norm(t).replace(/\s+/g, '');
      if (!u) continue; let m;
      if (/^(nvelle|nv|nouvelle?)in$/.test(u)) { out.statut = 'IN'; out.evt = 'Devenu inactif'; }
      else if (/^in$/.test(u)) out.statut = 'IN';
      else if (/^(nvelle|nv|nouvelle?|nouveau)pnb/.test(u)) { out.statut = 'PNB'; out.evt = 'Nouveau PNB'; }
      else if (/pnb/.test(u)) out.statut = 'PNB';
      else if (/bapt/.test(u)) out.evt = 'Baptisé';
      else if (/reintegr/.test(u)) out.evt = 'Réintégration';
      else if (/emmenag|arrivee/.test(u)) out.evt = 'Emménagement';
      else if (/(nvelle|nv|nouvelle?|nouveau)pap/.test(u)) { out.statut = 'PAP'; out.signal = 'Nouveau PAP'; }
      else if (/pap/.test(u)) out.statut = 'PAP';
      else if (/(nvelle|nv|nouvelle?|nouveau)pp/.test(u)) { out.statut = 'PP'; out.signal = 'Nouveau PP'; }
      else if ((m = /^(\d+)h/.exec(u))) out.heures = Number(m[1]);
      else if ((m = /^(\d+)eb$/.exec(u))) out.eb = (out.eb || 0) + Number(m[1]);
      else if ((m = /^irx?(\d+)?$/.exec(u))) out.ir = (out.ir || 0) + Number(m[1] || 1);
      else if ((m = /^(pa)?x(\d+)$/.exec(u)) || (m = /^pa(x)?(\d+)?$/.exec(u))) out.pa = (out.pa || 0) + Number(m[2] || 1);
    }
    return out;
  }

  async function importSuiviFlow(onDone) {
    const S = store();
    if (!S.cycles.length) return api.toast('Importez d’abord les cycles (bouton Importer du tableau de bord).', 'error');
    const file = await api.pickFile('.xlsx,.xls,.xlsm'); if (!file) return;
    let sheets; try { sheets = await App.files.readXlsx(file); } catch (e) { return api.toast('Lecture impossible : ' + e.message, 'error'); }
    const plan = []; // {asm, rows:[{nom, prenom, naissance, bapteme, fonction, cycles:{code: parsed}}]}
    for (const sh of sheets) {
      const asm = S.assemblees.find(a => ckey(a) === ckey(sh.name)); if (!asm || isGroup(asm)) continue;
      const hi = sh.rows.findIndex(r => r.some(c => /nom\s*\/\s*pr/i.test(String(c)))); if (hi < 0) continue;
      const head = sh.rows[hi].map(h => String(h ?? '').trim());
      const ci = lab => head.findIndex(h => h.toLowerCase().startsWith(lab.toLowerCase()));
      const cSuivi = ci('Suivi'), cRq = ci('Rq'), cName = ci('Nom / Pr'), cFct = ci('A/Ass'), cPP = head.findIndex(h => /^pp\b/i.test(h)), cN = ci('Naissance'), cB = ci('Jour bapt');
      const cyc = S.cycles.map(c => ({c, i: head.findIndex(h => h.toUpperCase() === c.code)})).filter(x => x.i >= 0);
      const rows = [];
      for (const r of sh.rows.slice(hi + 1)) {
        const name = String(r[cName] ?? '').replace(/\s*\([^)]*\)/g, '').replace(/\s+-\s+/g, ' ').trim();
        if (!name || name.split(' ').length < 2 || /^(total|assistance)/i.test(name)) continue;
        const toks = name.split(' '), up = toks.filter(t => t === t.toUpperCase() && /[A-ZÀ-Þ]/.test(t) && t.length > 1);
        const nom = up.length && up.length < toks.length ? up.join(' ') : toks[0], prenom = toks.filter(t => !up.includes(t)).join(' ') || toks.slice(1).join(' ');
        const pp = String(r[cPP] ?? '').trim().toUpperCase();
        const fct = {A: 'Ancien', ASS: 'Assistant'}[String(r[cFct] ?? '').trim().toUpperCase()] || '';
        const cycles = {};
        for (const {c, i} of cyc) {
          const v = parseCell(r[i]);
          if (!v.statut) { if (pp === 'PP') v.statut = 'PP'; else if (pp === 'PS') v.statut = 'PS'; else if (pp === 'PAP') v.statut = 'PAP'; }
          if (['PP', 'PAP', 'PS'].includes(v.statut)) delete v.pa;
          cycles[c.code] = v;
        }
        const txt = [cSuivi, cRq].filter(i => i >= 0).map(i => String(r[i] ?? '').trim()).filter(Boolean).join(' — ');
        if (txt && cyc.length) { const lastCode = cyc.map(x => x.c.code).sort().at(-1); cycles[lastCode].suivi = txt; }
        // Un PNB d'un cycle l'était déjà au cycle d'avant si rien n'y est noté (un baptisé ne redevient pas PNB)
        const codes = cyc.map(x => x.c.code).sort();
        for (let i = codes.length - 1; i > 0; i--) if (cycles[codes[i]]?.statut === 'PNB' && !cycles[codes[i - 1]]?.statut && !cycles[codes[i]].evt) cycles[codes[i - 1]].statut = 'PNB';
        rows.push({nom, prenom, fonction: fct, naissance: App.annuaire.parseDate(r[cN]), bapteme: App.annuaire.parseDate(r[cB]), cycles});
      }
      if (rows.length) plan.push({asm, rows});
    }
    if (!plan.length) return api.toast('Aucun onglet d’assemblée reconnu dans ce fichier.', 'error');
    // Rapprochement avec l'annuaire
    let found = 0, missing = 0;
    for (const g of plan) for (const r of g.rows) {
      r.person = members(g.asm).find(p => api.norm(p.nom + ' ' + p.prenom).split(' ').sort().join(' ') === api.norm(r.nom + ' ' + r.prenom).split(' ').sort().join(' '))
        || api.data.persons.find(p => api.norm(p.nom) === api.norm(r.nom) && api.norm(p.prenom).split(' ')[0] === api.norm(r.prenom).split(' ')[0] && ckey(p.assemblee) === ckey(g.asm));
      r.person ? found++ : missing++;
    }
    const ok = await api.modal({title: 'Importer le suivi des proclamateurs', body: `<div class="stack">
      <p style="margin:0">${plan.length} assemblées, ${found + missing} proclamateurs lus dans <strong>${api.esc(file.name)}</strong> (cycles ${S.cycles.map(c => c.code).join(', ')}).</p>
      <p class="small muted" style="margin:0">Notation reconnue : IN, PNB, PAP, PP, « 198h » (heures), « 1EB », « x2 » ou « PAx2 » (pionnier auxiliaire), « IRx3 ».</p>
      <ul style="margin:0"><li>${found} retrouvés dans l’annuaire</li>${missing ? `<li>${missing} absents de l’annuaire</li>` : ''}</ul>
      ${missing ? `<label class="row small"><input type="checkbox" id="addMissing" checked> Ajouter ces ${missing} proclamateurs à l’annuaire (nom, assemblée, dates, fonction)</label>` : ''}
      <label class="row small"><input type="checkbox" id="setFct" checked> Reporter la fonction (Ancien / Assistant) dans l’annuaire quand elle y manque</label>
      <div class="notice warn small">Les saisies déjà faites dans l’onglet Proclamateurs pour ces cycles seront remplacées par celles du classeur.</div></div>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Importer', kind: 'primary', onClick: b => ({add: api.$('#addMissing', b)?.checked, fct: api.$('#setFct', b).checked})}]});
    if (!ok) return;
    let added = 0;
    for (const g of plan) for (const r of g.rows) {
      if (!r.person) {
        if (!ok.add) continue;
        r.person = {id: api.uid(), civilite: '', prenom: r.prenom, nom: r.nom.toUpperCase(), naissance: r.naissance, bapteme: r.bapteme, fonction: r.fonction, assemblee: App.annuaire.ensureCongregation(g.asm), notes: 'Ajouté depuis le classeur d’analyse'};
        api.data.persons.push(r.person); added++;
      } else if (ok.fct && r.fonction && !r.person.fonction) r.person.fonction = r.fonction;
      for (const c of S.cycles) { const v = r.cycles[c.code]; if (v) suivi(c)[r.person.id] = {...v, fct: r.fonction || r.person.fonction || ''}; }
    }
    api.save(); api.toast(`Suivi importé${added ? ` · ${added} proclamateur(s) ajouté(s) à l’annuaire` : ''}`);
    onDone && onDone();
  }

  // Filtres de la liste des proclamateurs, par groupe
  const PF = [
    {g: 'Statut', items: [['ACTIF', 'Actifs'], ['PNB', 'PNB'], ['IN', 'IN'], ['PP', 'PP'], ['PAP', 'PAP'], ['PS', 'PS'], ['NP', 'Non proclamateurs']]},
    {g: 'Fonction', items: [['Ancien', 'Anciens'], ['Assistant', 'Assistants']]},
    {g: 'Tranche d’âge', items: [['AGE:0-19', 'Moins de 20 ans'], ['AGE:20-29', '20 à 29 ans'], ['AGE:30-39', '30 à 39 ans'], ['AGE:40-49', '40 à 49 ans'], ['AGE:50-59', '50 à 59 ans'], ['AGE:60-69', '60 à 69 ans'], ['AGE:70-79', '70 à 79 ans'], ['AGE:80-200', '80 ans et plus'], ['AGE:?', 'Âge inconnu']]},
    {g: 'Suivi', items: [['EVT', 'Avec une évolution'], ['SIG', 'Lignes surlignées'], ['S21', 'S-21 non pointées'], ['VP', 'Visite pastorale ce cycle'], ['VPP', 'Déjà visités (cycles précédents)'], ['VPN', 'Jamais visités']]}];
  const PF_GROUP = k => PF.find(x => x.items.some(i => i[0] === k))?.g || 'Statut';
  const PF_LIB = k => PF.flatMap(x => x.items).find(i => i[0] === k)?.[1] || k;

  function proclamateursView(el, state) {
    const S = store(), cycles = sortedCycles();
    const asms = S.assemblees.filter(a => !isGroup(a));
    if (!cycles.length || !asms.length) {
      el.innerHTML = `${header('proclamateurs')}<div class="notice">Importez d’abord le classeur d’analyse depuis le tableau de bord : il crée les cycles et la liste des assemblées.</div>`;
      bindHeader(el); return;
    }
    if (!api.photos.ready) api.photos.load().then(() => { if (el.isConnected && api.photos.count()) proclamateursView(el, state); });
    const c = cycles.find(x => x.id === state.cycle) || cycles.at(-1); state.cycle = c.id;
    const asm = asms.find(a => a === state.asm) || asms[0]; state.asm = asm;
    const mois = monthsElapsed(c), objectif = mois * HEURES_MOIS;
    const partis = members(asm).filter(p => partiAvant(c, p));
    const people = membersAt(asm, c).sort((a, b) => (a.nom || '').localeCompare(b.nom || '', 'fr') || (a.prenom || '').localeCompare(b.prenom || '', 'fr'));
    const rows = people.map(p => ({p, e: entry(c, p)}));
    const evtOf = r => evtDe(r.e, prevStatut(c, r.p));
    const evtCount = ev => rows.filter(r => evtOf(r) === ev || (r.e.plus || []).includes(ev)).length;
    const sigsOf = r => sigList(c, r.p, r.e, prevStatut(c, r.p), evtOf(r));
    const sigOf = r => sigsOf(r)[0] || '';
    const sigHas = (r, x) => sigsOf(r).includes(x);
    // filtres cumulables : dans un même groupe = « ou », entre groupes = « et »
    if (state.filt && !state.filts) state.filts = [state.filt];
    const fset = new Set(state.filts || []);
    const ageOf = p => { const a = p.naissance ? App.annuaire.yearsSince(p.naissance) : null; return a === null || a === undefined || isNaN(a) ? null : a; };
    const trancheOk = (p, k) => { const a = ageOf(p); if (k === 'AGE:?') return a === null; const [lo, hi] = k.slice(4).split('-').map(Number); return a !== null && a >= lo && a <= hi; };
    const hit = ({p, e}, k) => k.startsWith('AGE:') ? trancheOk(p, k) : k === 'Ancien' || k === 'Assistant' ? (fonctionAt(c, p) ?? p.fonction) === k : k === 'ACTIF' ? ACTIF(e.statut) : k === 'EVT' ? !!evtDe(e, prevStatut(c, p)) || !!(e.plus || []).length : k === 'SIG' ? !!sigOf({p, e}) : k === 'S21' ? !e.s21 && !DEPARTS.includes(e.evt) && (ACTIF(e.statut) || e.statut === 'PNB') : k === 'VP' ? !!e.vp : k === 'VPP' ? !e.vp && !!visitePrec(c, p) : k === 'VPN' ? !e.vp && !visitePrec(c, p) : e.statut === k;
    const fgroups = {}; for (const k of fset) (fgroups[PF_GROUP(k)] ??= []).push(k);
    const shown = rows.filter(r => Object.values(fgroups).every(ks => ks.some(k => hit(r, k))))
      .filter(({p, e}) => true
      && (!state.q || api.norm(p.nom + ' ' + p.prenom).includes(api.norm(state.q))));
    // tri par âge (clic sur l'en-tête « Âge ») : âges inconnus en bas
    if (state.ptri === 'age') shown.sort((a, b) => { const x = ageOf(a.p), y = ageOf(b.p); return (x === null) - (y === null) || state.pdir * ((x ?? 0) - (y ?? 0)); });
    // un radié reste proclamateur (compté selon son statut) ; un déménagement ou un décès n'est plus compté
    const departs = rows.filter(r => DEPARTS.includes(r.e.evt)), live = rows.filter(r => !DEPARTS.includes(r.e.evt));
    const cnt = st => live.filter(r => r.e.statut === st).length;
    const sum = k => live.reduce((s, r) => s + (Number(r.e[k]) || 0), 0);
    const ppLow = rows.filter(r => r.e.statut === 'PP' && totPP(r.e) !== null && totPP(r.e) < objectif).length;
    const statItems = [];
    const stat = (lab, v, sub = '', red = false) => (statItems.push({lab, v, sub, red}), '') + `<div class="card" style="padding:10px 10px"><div class="muted small" style="min-height:2.6em;line-height:1.3;hyphens:auto;overflow-wrap:anywhere" lang="fr">${lab}</div><div class="stat" style="font-size:22px;text-align:center${red ? ';color:#c81a1a' : ''}">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
    el.innerHTML = `${header('proclamateurs')}
      ${partis.length ? `<div class="notice small row" style="margin-bottom:12px;align-items:center">
        <span style="flex:1">${partis.length} personne(s) partie(s) lors d’un cycle précédent ne figure(nt) plus dans la liste du cycle ${api.esc(c.code)} :
        ${partis.map(p => { const x = partiAvant(c, p); return `<strong>${api.esc((p.nom || '').toUpperCase())} ${api.esc(p.prenom || '')}</strong> (${api.esc(x.motif.toLowerCase())}, cycle ${api.esc(x.cycle.code)})`; }).join(', ')}.</span>
        <button class="btn" id="pPartis">Retirer de l’annuaire…</button></div>` : ''}
      <div class="row" style="margin-bottom:14px">
        <select id="pAsm" style="width:auto;font-weight:600">${asms.map(a => `<option ${a === asm ? 'selected' : ''}>${api.esc(a)}</option>`).join('')}</select>
        <select id="pCyc" style="width:auto">${cycles.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>Cycle ${x.code}</option>`).join('')}</select>
        <label class="row small" title="Mois de l’année de service (depuis le 1er septembre) couverts par les heures PP saisies ; 12 pour une année complète">Mois depuis septembre <input type="number" id="pMois" min="1" max="12" value="${mois}" style="width:64px;padding:4px 6px"></label>
        <label class="row small" title="Nombre de pionniers auxiliaires pendant la campagne de septembre">PA campagne sept. <input type="number" min="0" id="pPaCamp" value="${paCampagne(c, asm, 'camp') ?? ''}" style="width:64px;padding:4px 6px"></label>
        <label class="row small" title="Nombre de pionniers auxiliaires à l’occasion du Mémorial (mars-avril)">PA Mémorial <input type="number" min="0" id="pPaMem" value="${paCampagne(c, asm, 'mem') ?? ''}" style="width:64px;padding:4px 6px"></label>
        ${badges(asm) ? `<span>${badges(asm)}</span>` : ''}
        <span class="small muted">Objectif PP : ${objectif} h (${HEURES_MOIS} h × ${mois} mois)</span>
        <span style="flex:1"></span>
        <button class="btn" id="pImp">Importer le suivi du classeur</button>
        <button class="btn" id="pAdd">+ Proclamateur</button>
        <button class="btn" id="pTrombi" title="Photos et noms des proclamateurs de l’assemblée">Trombinoscope PDF</button>
        <button class="btn" id="pPdf">Bilan PDF (1 page A4 paysage)</button>
        <button class="btn primary" id="pRep">Reporter dans le tableau du cycle</button>
      </div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(max(80px,calc((100% - 70px) / 8)),1fr));gap:10px;margin-bottom:14px">
        ${(() => {
          const pc = prevCycle(c);
          const fNow = r => fonctionAt(c, r.p) ?? r.p.fonction ?? '', fPrev = r => pc ? fonctionAt(pc, r.p) : undefined;
          const newF = f => live.filter(r => fNow(r) === f && fPrev(r) !== undefined && fPrev(r) !== f).length;
          const sigCount = x => live.filter(r => sigHas(r, x)).length;
          const nouv = (n, lab) => n ? `<span style="color:var(--ok);font-weight:600">dont ${n} ${lab}</span>` : '';
          const actifs = live.filter(r => ACTIF(r.e.statut)).length;
          const paPers = live.filter(r => r.e.pa > 0 && !['PP', 'PAP', 'PS'].includes(r.e.statut)).length + cnt('PAP');
          const procl = live.filter(r => ACTIF(r.e.statut) || r.e.statut === 'PNB');
          // âge moyen : S-21 pointées + inactifs de l'assemblée (tant qu'aucune S-21 n'est pointée : proclamateurs de la liste + inactifs)
          const pointe = live.some(r => r.e.s21 && !DEPARTS.includes(r.e.evt));
          const pourAge = live.filter(r => !DEPARTS.includes(r.e.evt) && (r.e.statut === 'IN' || (pointe ? !!r.e.s21 : ACTIF(r.e.statut) || r.e.statut === 'PNB')));
          const nIN = pourAge.filter(r => r.e.statut === 'IN').length;
          const ages = pourAge.filter(r => r.p.naissance).map(r => App.annuaire.yearsSince(r.p.naissance)).filter(a => a !== null && a !== undefined && !isNaN(a));
          const s21 = live.filter(r => r.e.s21 && (ACTIF(r.e.statut) || r.e.statut === 'PNB')).length, tot = actifs + cnt('PNB');
          // Chiffre mis en avant : les S-21 validées (seuls les proclamateurs réellement actifs ont une fiche validée) ;
          // le total de la liste reste indiqué dessous. Tant qu'aucune fiche n'est pointée, on affiche le total de la liste.
          const grey = t => `<span style="color:#8a8f98">${t}</span>`;
          return (s21
              ? stat('Proclamateurs (S-21 validées)', s21, [grey(`sur ${tot} proclamateurs dans la liste`), s21 === tot ? '<span style="color:var(--ok);font-weight:600">toutes les fiches ✓</span>' : '', nouv(evtCount('Baptisé'), 'nouveau(x) baptisé(s)')].filter(Boolean).join('<br>'), true)
              : stat('Proclamateurs', tot, [grey('S-21 pas encore pointées'), nouv(evtCount('Baptisé'), 'nouveau(x) baptisé(s)')].filter(Boolean).join('<br>'), true))
            + stat('Âge moyen des proclamateurs', ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) + ' ans' : '—', `<span class="muted">${pointe ? 'S-21 pointées' : 'liste'}${nIN ? ' + ' + nIN + ' inactif' + (nIN > 1 ? 's' : '') : ''}${ages.length < pourAge.length ? ` · ${ages.length} date(s) connue(s) / ${pourAge.length}` : ''}</span>`, true)
            + stat('Anciens', live.filter(r => fNow(r) === 'Ancien').length, nouv(newF('Ancien'), 'nouveau(x)'))
            + stat('Assistants', live.filter(r => fNow(r) === 'Assistant').length, nouv(newF('Assistant'), 'nouveau(x)'))
            + stat('PP', cnt('PP'), [nouv(sigCount('Nouveau PP'), 'nouveau(x)'), ppLow ? `<span style="color:var(--warn)">${ppLow} sous l’objectif</span>` : ''].filter(Boolean).join('<br>'))
            + stat('PS', cnt('PS'), nouv(sigCount('Nouveau PS'), 'nouveau(x)'))
            + stat('PA', paPers, [cnt('PAP') ? `dont ${cnt('PAP')} PAP` : '', ...campagnesPA(c, asm)].filter(Boolean).join('<br>'))
            + stat('PNB', cnt('PNB'), nouv(live.filter(r => sigHas(r, 'Nouveau PNB') || evtOf(r) === 'Nouveau PNB').length, 'nouveau(x)'))
            + stat('Études bibliques', sum('eb'), (() => { const eb = st => live.filter(r => r.e.statut === st).reduce((t, r) => t + (Number(r.e.eb) || 0), 0);
              return ['PP', 'PAP', 'PS'].filter(st => eb(st) || cnt(st)).map(st => `${eb(st)} EB par ${st}`).join('<br>'); })())
            + stat('IR', live.filter(r => r.e.ir > 0).length, sum('ir') > live.filter(r => r.e.ir > 0).length ? `<span class="muted">${sum('ir')} fois au total</span>` : '')
            + stat('IN', cnt('IN'), nouv(evtCount('Devenu inactif'), 'nouveau(x)'));
        })()}
        ${stat('De nouveau actifs', evtCount('De nouveau actif'))}${evtCount('Réintégration') ? stat('Réintégrations', evtCount('Réintégration')) : ''}${departs.length ? stat('Départs (non comptés)', departs.length, [['Déménagement', 'déménagement(s)'], ['Décédé(e)', 'décès']].map(([k, l]) => { const n2 = departs.filter(r => r.e.evt === k).length; return n2 ? `${n2} ${l}` : ''; }).filter(Boolean).join('<br>')) : ''}${stat('Emménagements', evtCount('Emménagement'))}${stat('Nouveaux dans la liste', evtCount('Nouveau dans la liste'))}${stat('À signaler', rows.filter(r => sigOf(r)).length, '<span style="background:#ffe866;padding:0 4px;border-radius:3px">lignes surlignées</span>')}
        ${(() => { const pv = live.filter(r => ACTIF(r.e.statut) || r.e.statut === 'PNB'), h = popOf(asm), pr = pv.filter(r => r.e.s21).length || pv.length || n(c.valeurs[asm]?.procl), r = unPour(h, pr);
          return stat('Population', h ? milliers(h) : '—', h ? (r ? `1 proclamateur pour ${milliers(r)} habitants` : '') : '<span class="muted">à saisir dans Territoires S-13</span>'); })()}
      </div>
      ${(() => { const mv = (c.mouvements || []).filter(m => ckey(m.asm) === ckey(asm)); if (!mv.length) return '';
        const add = mv.filter(m => m.type === 'ajout'), del = mv.filter(m => m.type === 'retrait');
        return `<details class="card" style="margin-bottom:14px" ${state.openMv ? 'open' : ''}><summary style="cursor:pointer"><strong>Mises à jour de la liste pendant le cycle ${c.code}</strong> : ${add.length} nouveau(x) nom(s), ${del.length} retiré(s)</summary>
          <div class="grid" style="margin-top:10px">${[['Nouveaux dans la liste', add], ['Retirés de la liste', del]].map(([t, l]) => `<div><div class="small muted" style="margin-bottom:4px">${t}</div>${l.map(m => `<div class="small">${api.esc(m.nom)} ${api.esc(m.prenom)} <span class="muted">— ${api.esc(api.dateCourte(m.date).split(' ')[0])}, ${api.esc(m.fichier || '')}</span></div>`).join('') || '<div class="small muted">—</div>'}</div>`).join('')}</div></details>`; })()}
      <div class="row small" style="margin-bottom:10px;gap:14px"><span><span style="display:inline-block;width:12px;height:12px;background:#1f3f66;border-radius:3px;vertical-align:-2px"></span> Ancien</span>
        <span><span style="display:inline-block;width:12px;height:12px;background:#d6e6f7;border:1px solid #9bb;border-radius:3px;vertical-align:-2px"></span> Assistant</span>
        <span><span style="display:inline-block;width:12px;height:12px;background:#fbd9b5;border-radius:3px;vertical-align:-2px"></span> PP</span>
        <span><span style="display:inline-block;width:12px;height:12px;background:#fdeedd;border:1px solid #f3d3b0;border-radius:3px;vertical-align:-2px"></span> PAP</span>
        <span><span style="display:inline-block;width:12px;height:12px;background:#f8cfcf;border-radius:3px;vertical-align:-2px"></span> PS</span>
        <span><span style="display:inline-block;width:12px;height:12px;background:#e3e3e3;border-radius:3px;vertical-align:-2px"></span> IN</span>
        <span><span style="display:inline-block;width:5px;height:12px;background:#f59e0b;vertical-align:-2px"></span> trait orange : ancien ou assistant pionnier permanent</span></div>
      <div class="row" style="margin-bottom:10px"><input type="search" id="pQ" placeholder="Rechercher un nom" value="${api.esc(state.q || '')}" style="max-width:260px">
        <details class="dd" id="pDd" style="position:relative" ${state.ddOpen ? 'open' : ''}><summary class="btn">Filtres ${fset.size ? `(${fset.size})` : ''} ▾</summary>
          <div class="card" style="position:absolute;z-index:30;min-width:280px;margin-top:4px;padding:10px">
          ${PF.map(x => `<div class="small muted" style="margin:6px 0 2px;font-weight:600">${x.g}</div>${x.items.map(([k, l]) => `<label style="display:block;padding:2px 0"><input type="checkbox" data-pf="${k}" ${fset.has(k) ? 'checked' : ''}> ${l}${k.startsWith('AGE:') ? ` <span class="muted">(${live.filter(r => trancheOk(r.p, k)).length})</span>` : ''}</label>`).join('')}`).join('')}
          <p class="small muted" style="margin:8px 0 0">Plusieurs cases d’un même groupe : l’une <em>ou</em> l’autre. Cases de groupes différents : les deux à la fois (ex. PP + Anciens = anciens pionniers permanents).</p></div></details>
        ${fset.size ? `${[...fset].map(k => `<span class="pill" style="display:inline-flex;gap:6px;align-items:center">${PF_LIB(k)}<button class="btn ghost" data-unpf="${k}" style="padding:0 4px;min-height:0;line-height:1">✕</button></span>`).join('')}<button class="btn ghost" id="pRaz">✕ Effacer</button>` : ''}
        <span class="small muted">${shown.length} affiché(s) · <strong>S-21 validées : ${live.filter(r => r.e.s21 && (ACTIF(r.e.statut) || r.e.statut === 'PNB')).length} / ${live.filter(r => ACTIF(r.e.statut) || r.e.statut === 'PNB').length} proclamateurs</strong> · les saisies sont enregistrées automatiquement</span></div>
      <details class="small muted" style="margin-bottom:8px"><summary style="cursor:pointer">Aide sur les statuts, les surlignages et le suivi</summary><p style="margin:6px 0 0">Un proclamateur est nécessairement baptisé : « Non proclamateur » désigne une personne de l’annuaire qui n’est ni proclamateur ni PNB. Une ligne est surlignée en jaune pour un nouveau PNB, un baptême, un nouveau PP, un nouveau PAP ou une proposition comme ancien ou assistant : les quatre premiers cas sont repérés automatiquement (« auto »), les propositions se choisissent dans la colonne « Évolution / à signaler ». La colonne « Suivi » accepte vos notes libres pour le cycle. L’évolution est déduite du statut au cycle précédent (« auto ») ; vous pouvez aussi la choisir vous-même, par exemple « Emménagement » pour un nouveau proclamateur arrivé dans l’assemblée.<br>PNB : proclamateur non baptisé · IN : inactif · PP : pionnier permanent (objectif ${HEURES_MOIS} h/mois) · PAP : pionnier auxiliaire permanent · PS : pionnier spécial · PA : nombre de fois pionnier auxiliaire dans le cycle (sans objet pour les PP et PAP) ; le bilan compte les proclamateurs qui ont été PA, une seule fois chacun · IR : nombre de fois irrégulier.</p></details>
      <div class="table-wrap sticky"><table class="list" id="pTab"><thead><tr><th class="s21" title="Fiche d’activité (S-21) vérifiée pour ce cycle">S-21</th><th>Proclamateur · fonction</th><th>Statut</th><th style="text-align:right;cursor:pointer;white-space:nowrap;user-select:none" id="pTriAge" title="Trier par âge (cliquer encore pour inverser, une 3e fois pour revenir à l’ordre alphabétique)">Âge ${state.ptri === 'age' ? (state.pdir > 0 ? '▲' : '▼') : '<span class="muted">⇅</span>'}</th><th style="text-align:right;white-space:nowrap" title="Nombre d’années depuis le baptême">Baptême</th><th>Évolution / à signaler</th><th style="width:1%;white-space:nowrap">Heures PP</th><th style="text-align:center">Études bibliques</th><th style="text-align:center">PA</th><th style="text-align:center">IR</th><th style="min-width:220px">Suivi</th></tr></thead><tbody>
      ${shown.map(({p, e}) => {
        const isP = ['PP', 'PAP', 'PS'].includes(e.statut);
        const h = e.heures, tot = totPP(e), ratio = tot !== null ? tot / objectif : null;
        const ps = prevStatut(c, p), auto = e.evt === 'Aucune' ? '' : autoEvt(ps, e.statut), ev = evtDe(e, ps);
        const isP2 = e.statut === 'NP';
        const aSig = e.evt === 'Aucune' ? '' : autoSignal(ps, e.statut, ev), sigs = sigList(c, p, e, ps, ev), sig = sigs[0] || '', radie = radieDepuis(c, p);
        return `<tr data-id="${p.id}" style="${DEPARTS.includes(e.evt) ? 'opacity:.55;' : ''}${rowStyle(p, e, fonctionAt(c, p) ?? p.fonction)}${sig ? ';outline:3px solid #f5c400;outline-offset:-3px' : ''}">
          <td class="s21"><input type="checkbox" data-f="s21" title="S-21 vérifiée" ${e.s21 ? 'checked' : ''}></td><td style="${e.statut === 'PP' && p.fonction ? 'box-shadow:inset 6px 0 0 #f59e0b;' : ''}${sig ? 'background:#ffe866;color:#1f2328' : ''}">${api.photos.get(p.id) ? `<img src="${api.photos.get(p.id)}" alt="" style="width:34px;height:34px;object-fit:cover;border-radius:50%;float:left;margin:0 8px 4px 0">` : ''}<strong>${api.esc((p.nom || '').toUpperCase())}</strong> ${api.esc(p.prenom)}${(() => {
            const why = [...sigs, ev].filter(x => x && x !== 'Sans raison').map(x => SHORT[x] || x).filter((x, i, a) => a.indexOf(x) === i);
            if (why.length) return `<div class="small" style="opacity:.85;font-weight:600">${c.code} : ${why.join(' · ')}</div>`;
            if (e.$new && ps === undefined) return '<div class="small" style="opacity:.75">pas encore de suivi</div>';
            if (ps !== undefined && ps !== (e.statut || '')) return `<div class="small" style="opacity:.75">${prevCycle(c).code} : ${ps || 'Proclamateur'}</div>`;
            return '';
          })()}
            <div class="fct-box"><select data-f="fonction" style="width:auto;padding:4px 6px"><option value="">Fonction : —</option><option ${(fonctionAt(c, p) ?? p.fonction) === 'Ancien' ? 'selected' : ''}>Ancien</option><option ${(fonctionAt(c, p) ?? p.fonction) === 'Assistant' ? 'selected' : ''}>Assistant</option><option ${(fonctionAt(c, p) ?? p.fonction) === 'Démission' ? 'selected' : ''}>Démission</option><option ${(fonctionAt(c, p) ?? p.fonction) === 'Radié' ? 'selected' : ''}>Radié</option></select>
            ${['Ancien', 'Assistant'].includes(fonctionAt(c, p) ?? p.fonction) ? (() => { const sp = spouseOf(p), auto = !p.epouse && sp;
              const cands = [...new Set([...spouseCandidates(p), ...people.filter(q => q.id !== p.id && q.civilite === 'Sœur')])];
              return `<div style="margin-top:4px"><select data-f="epouse" title="Épouse" style="width:auto;max-width:190px;padding:2px 4px;font-size:12px">
                <option value="">${auto ? 'Épouse : ' + api.esc(sp.prenom || '') + ' (auto)' : 'Épouse : —'}</option>
                ${cands.map(q => `<option value="${q.id}" ${p.epouse === q.id ? 'selected' : ''}>Épouse : ${api.esc((q.prenom || '') + ' ' + (q.nom || '').toUpperCase())}</option>`).join('')}
                <option value="aucune" ${p.epouse === 'aucune' ? 'selected' : ''}>Pas d’épouse</option></select></div>`; })() : ''}
            ${(() => { const vp = e.vp, pr = vp ? null : visitePrec(c, p);
              return `<div class="row small" style="gap:6px;margin-top:4px;flex-wrap:wrap;align-items:center;max-width:220px"><label class="row" style="gap:4px;cursor:pointer" title="Visite pastorale faite pendant ce cycle"><input type="checkbox" data-f="vp" ${vp ? 'checked' : ''}> Visite pastorale</label>${vp ? `<input type="date" data-f="vpdate" value="${vp === true ? '' : api.esc(vp)}" style="width:auto;padding:1px 4px;font-size:12px">` : ''}
                ${pr ? `<span class="pill" style="background:#e7f1fb;color:#1f4e79" title="Visite pastorale déjà faite : à refaire seulement si nécessaire">déjà visité en ${api.esc(pr.code)}${pr.date ? ' (' + dateFr(pr.date) + ')' : ''}</span>` : ''}</div>`; })()}
            <div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:3px;max-width:190px">${(p.resp || []).map(r => `<span class="pill" style="background:#fff;color:#1f2328;padding:0 6px">${api.esc(r)} <a href="#" data-delresp="${api.esc(r)}" title="Retirer" style="color:#c00;text-decoration:none">×</a></span>`).join('')}
            ${RESPS.some(r => !(p.resp || []).includes(r)) ? `<select data-f="resp" style="width:auto;padding:2px 4px;font-size:12px"><option value="">+ responsabilité</option>${RESPS.filter(r => !(p.resp || []).includes(r)).map(r => `<option>${r}</option>`).join('')}</select>` : ''}</div></div></td>
          <td><select data-f="statut" style="width:auto;padding:4px 6px">${STATUTS.map(s => `<option value="${s.v}" ${e.statut === s.v ? 'selected' : ''}>${s.v === 'NP' ? 'Non procl.' : s.v || 'Proclamateur'}</option>`).join('')}</select></td>
          <td style="text-align:right;white-space:nowrap">${p.naissance ? App.annuaire.yearsSince(p.naissance) + ' ans' : ''}</td>
          <td style="text-align:right;white-space:nowrap">${p.bapteme ? App.annuaire.yearsSince(p.bapteme) + ' ans' : ''}</td>
          <td><select data-f="mix" style="width:auto;max-width:210px;padding:4px 6px">
              <option value="">${[auto, aSig].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && !(x === 'Baptême' && auto === 'Baptisé')).map(x => x + ' (auto)').join(' · ') || '—'}</option>
              ${e.evt || e.signal ? '<option value="__annuler">↺ Annuler ma modification</option>' : ''}
              ${(auto || aSig) && e.evt !== 'Aucune' ? '<option value="Aucune">✕ Annuler l’auto (rien à signaler)</option>' : ''}
              ${e.evt === 'Aucune' ? '<option value="Aucune" selected>Auto annulé — rien à signaler</option>' : ''}
              <optgroup label="Évolution">${EVTS.map(x => `<option ${!SIG_ONLY.includes(e.signal) && e.signal !== 'Aucun' && e.evt === x ? 'selected' : ''}>${x}</option>`).join('')}</optgroup>
              <optgroup label="À surligner">${SIG_ONLY.map(x => `<option value="${x}" ${e.signal === x ? 'selected' : ''}>${SIG_LABEL(x)}</option>`).join('')}<option value="Aucun" ${e.signal === 'Aucun' ? 'selected' : ''}>Ne pas surligner</option></optgroup></select>
            ${(() => { const pl = e.plus || [], deja = [ev, e.signal, aSig, ...pl].filter(Boolean), dispo = l => l.filter(x => !deja.includes(x));
              return `<div style="margin-top:3px;display:flex;flex-wrap:wrap;gap:3px;max-width:210px;align-items:center">${pl.map(x => `<span class="pill ${EVT_STYLE[x] || ''}" style="background:${SIG_JAUNE.includes(x) ? '#ffe866' : '#fff'};padding:0 6px">${api.esc(SIG_LABEL(x))} <a href="#" data-delplus="${api.esc(x)}" title="Retirer ce point" style="color:#c00;text-decoration:none">×</a></span>`).join('')}
                ${ev || e.signal || aSig || pl.length ? `<select data-f="plus" title="Ajouter un autre point à signaler pour ce cycle" style="width:auto;padding:2px 4px;font-size:12px"><option value="">+ autre point</option><optgroup label="Évolution">${dispo(EVTS.filter(x => !DEPARTS.includes(x))).map(x => `<option>${x}</option>`).join('')}</optgroup><optgroup label="À surligner">${dispo(SIG_ONLY.filter(x => x !== 'Sans raison')).map(x => `<option>${x}</option>`).join('')}</optgroup></select>` : ''}</div>`; })()}
            <div style="margin-top:3px">${ev ? `<span class="pill ${EVT_STYLE[ev]}" style="background:#fff">${ev}</span> ` : ''}${DEPARTS.includes(e.evt) ? '<div class="small" style="opacity:.8;margin-top:2px">sera retiré(e) au cycle suivant</div>' : ''}${sigs.filter(x => !(x === 'Baptême' && ev === 'Baptisé') && x !== ev && !(e.plus || []).includes(x)).map(x => `<span class="pill" style="background:#ffe866;color:${x === 'AE' ? '#c00;font-weight:700' : '#1f2328'};border-color:#e0b800">${x === 'Sans raison' ? 'surligné' : x}</span>`).join(' ')}</div></td>
          <td style="white-space:nowrap">${e.statut === 'PP' ? `<input type="number" min="0" data-f="heures" value="${h ?? ''}" title="Heures de prédication" style="width:58px;padding:4px 5px">
            ${(h !== null && h !== undefined && h < objectif) || e.credit ? `<div class="small row" style="gap:3px;margin-top:3px;align-items:center" title="Crédit d’heures accordé (s’ajoute aux heures pour l’objectif)">+ crédit <input type="number" min="0" data-f="credit" value="${e.credit ?? ''}" style="width:50px;padding:2px 4px;font-size:12px"></div>` : ''}
            ${ratio !== null ? `<div class="small" style="margin-top:2px"><span class="pill ${ratio >= 1 ? 'ok' : 'warn'}" style="background:#fff;padding:0 6px" title="${e.credit ? `${h || 0} h + ${e.credit} h de crédit = ${tot} h · ` : ''}Moyenne : ${Math.round(tot / mois)} h/mois sur ${mois} mois (objectif ${objectif} h)">${Math.round(ratio * 100)} %${e.credit ? ' <span class="muted">dont crédit</span>' : ''}</span></div>` : ''}` : '<span class="muted small">—</span>'}</td>
          <td style="text-align:center">${isP2 ? '' : `<input type="number" min="0" data-f="eb" value="${e.eb ?? ''}" style="width:64px;padding:4px 6px">`}</td>
          <td style="text-align:center">${isP || isP2 ? '<span class="muted small">—</span>' : `<input type="number" min="0" data-f="pa" value="${e.pa ?? ''}" style="width:64px;padding:4px 6px">`}</td>
          <td style="text-align:center">${isP2 ? '' : `<input type="number" min="0" data-f="ir" value="${e.ir ?? ''}" style="width:64px;padding:4px 6px">`}</td>
          <td style="min-width:220px">${radie ? `<div class="small" style="font-weight:700;color:#c00;margin-bottom:3px">Radié ${radie}</div>` : ''}${(() => { const sv = suiviOf(c, p, e);
              return sv.txt
              ? `<div class="suivi-view small" title="Cliquer pour modifier" style="cursor:text;white-space:pre-wrap;background:#fff;color:#1f2328;border:1px solid var(--line);border-radius:6px;padding:4px 6px">${fmtSuivi(sv.txt)}${sv.from ? `<div class="muted" style="font-size:11px;margin-top:2px">repris de ${sv.from}</div>` : ''}</div><textarea data-f="suivi" rows="2" style="display:none;min-width:220px;padding:4px 6px;resize:vertical;font-size:13px">${api.esc(sv.txt)}</textarea>`
              : `<textarea data-f="suivi" rows="1" style="min-width:220px;padding:4px 6px;resize:vertical;font-size:13px"></textarea>`; })()}</td></tr>`;
      }).join('') || `<tr><td colspan="11" class="muted">Aucun proclamateur ${rows.length ? 'pour ce filtre' : 'rattaché à cette assemblée dans l’annuaire'}.</td></tr>`}
      </tbody></table></div>`;
    bindHeader(el);
    // Redessiner sans perdre sa place : position de défilement (tableau et page) et champ en cours de saisie
    const redraw = () => {
      const w = api.$('.table-wrap.sticky', el), pos = w ? [w.scrollTop, w.scrollLeft] : null;
      const scrollers = [document.scrollingElement, el, el.parentElement].filter(Boolean).map(x => [x, x.scrollTop]);
      const a = document.activeElement, tr = a && a.closest ? a.closest('tr[data-id]') : null;
      const focus = tr && a.dataset.f ? [tr.dataset.id, a.dataset.f] : null;
      proclamateursView(el, state);
      const w2 = api.$('.table-wrap.sticky', el); if (w2 && pos) { w2.scrollTop = pos[0]; w2.scrollLeft = pos[1]; }
      for (const [x, t] of scrollers) x.scrollTop = t;
      if (focus) { const f = el.querySelector(`tr[data-id="${focus[0]}"] [data-f="${focus[1]}"]`); if (f && f.offsetParent) f.focus({preventScroll: true}); }
    };
    api.$('#pAsm', el).addEventListener('change', e => { state.asm = e.target.value; redraw(); });
    api.$('#pCyc', el).addEventListener('change', e => { state.cycle = e.target.value; redraw(); });
    // champs à flèches (PA campagne, PA Mémorial, mois) : chaque clic sur une flèche est enregistré tout de suite,
    // mais la page n'est redessinée qu'après une courte pause, en gardant le champ actif et la position à l'écran
    const plusTard = id => { clearTimeout(state.tNum); state.tNum = setTimeout(() => {
      const y = window.scrollY, actif = document.activeElement?.id === id.slice(1);
      redraw(); window.scrollTo(0, y); if (actif) { const i = api.$(id, el); if (i) i.focus({preventScroll: true}); } }, 800); };
    for (const [id, k] of [['#pPaCamp', 'paCamp'], ['#pPaMem', 'paMem']]) for (const ev of ['input', 'change']) api.$(id, el).addEventListener(ev, e => {
      const v = e.target.value.trim(), vals = c.valeurs[asm] ??= {};
      if (v === '') delete vals[k]; else if (!Number.isNaN(Number(v))) vals[k] = Math.max(0, Math.round(Number(v))); else return;
      api.save(); plusTard(id);
    });
    for (const ev of ['input', 'change']) api.$('#pMois', el).addEventListener(ev, e => { const v = Number(e.target.value); if (!e.target.value.trim()) return; c.mois = v >= 1 && v <= 12 ? v : undefined; api.save(); plusTard('#pMois'); });
    api.$('#pQ', el).addEventListener('input', e => { state.q = e.target.value; clearTimeout(state.t); state.t = setTimeout(() => { redraw(); const i = api.$('#pQ', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); });
    // filtres cumulables (le menu reste ouvert pendant qu'on coche)
    const setF = (k, on) => { const f = new Set(state.filts || []); on ? f.add(k) : f.delete(k); state.filts = [...f]; state.filt = ''; redraw(); };
    api.$('#pTriAge', el)?.addEventListener('click', () => { if (state.ptri !== 'age') { state.ptri = 'age'; state.pdir = 1; } else if (state.pdir > 0) state.pdir = -1; else state.ptri = ''; proclamateursView(el, state); });
    el.querySelectorAll('[data-pf]').forEach(x => x.addEventListener('change', () => { state.ddOpen = true; setF(x.dataset.pf, x.checked); }));
    el.querySelectorAll('[data-unpf]').forEach(x => x.addEventListener('click', () => setF(x.dataset.unpf, false)));
    api.$('#pRaz', el)?.addEventListener('click', () => { state.filts = []; state.filt = ''; redraw(); });
    const dd = api.$('#pDd', el); dd.addEventListener('toggle', () => { state.ddOpen = dd.open; });
    if (el._pdOut) document.removeEventListener('click', el._pdOut);
    el._pdOut = e => { if (!el.isConnected) return document.removeEventListener('click', el._pdOut); const d2 = api.$('#pDd', el); if (d2 && !e.target.closest('#pDd')) { d2.open = false; state.ddOpen = false; } };
    document.addEventListener('click', el._pdOut);
    api.$('#pImp', el).addEventListener('click', () => importSuiviFlow(redraw));
    api.$('#pPartis', el)?.addEventListener('click', async () => {
      if (!await api.confirm('Retirer de l’annuaire', `${partis.length} personne(s) vont être retirées de l’annuaire. Leur trace reste dans le cycle où le départ a été noté. Continuer ?`, 'Retirer', true)) return;
      for (const p of partis) {
        const x = partiAvant(c, p), e = suivi(x.cycle)[p.id];
        (x.cycle.partis ??= []).push({nom: (p.nom || '').toUpperCase(), prenom: p.prenom || '', asm: p.assemblee || '', motif: x.motif, entry: {...e}});
        (x.cycle.mouvements ??= []).push({type: 'retrait', date: new Date().toISOString(), fichier: x.motif, nom: (p.nom || '').toUpperCase(), prenom: p.prenom || '', asm: p.assemblee || ''});
      }
      const ids = new Set(partis.map(p => p.id));
      api.data.persons = api.data.persons.filter(p => !ids.has(p.id));
      api.save(); api.toast(`${ids.size} personne(s) retirée(s) de l’annuaire`); redraw();
    });
    api.$('#pAdd', el).addEventListener('click', async () => {
      const r = await App.annuaire.editPerson(); if (!r) return;
      const p = api.data.persons.at(-1); if (p && !p.assemblee) { p.assemblee = App.annuaire.ensureCongregation(asm); api.save(); }
      redraw();
    });
    api.$('#pTab', el).addEventListener('click', e => {
      const dp = e.target.closest('[data-delplus]');
      if (dp) { e.preventDefault(); const p = api.data.persons.find(x => x.id === dp.closest('tr').dataset.id), e2 = suivi(c)[p.id]; if (e2) { e2.plus = (e2.plus || []).filter(x => x !== dp.dataset.delplus); if (!e2.plus.length) delete e2.plus; api.save(); } redraw(); return; }
      const d = e.target.closest('[data-delresp]');
      if (d) { e.preventDefault(); const p = api.data.persons.find(x => x.id === d.closest('tr').dataset.id); p.resp = (p.resp || []).filter(r => r !== d.dataset.delresp); api.save(); redraw(); return; }
      const v = e.target.closest('.suivi-view'); if (!v) return;
      const ta = v.nextElementSibling; v.style.display = 'none'; ta.style.display = ''; ta.focus();
      ta.addEventListener('blur', () => redraw(), {once: true});
    });
    api.$('#pTab', el).addEventListener('change', e => {
      const t = e.target, tr = t.closest('tr[data-id]'); if (!tr || !t.dataset.f) return;
      const p = api.data.persons.find(x => x.id === tr.dataset.id);
      if (t.dataset.f === 'fonction') {
        const e = suivi(c)[p.id] ??= {...entry(c, p)}; delete e.$new; e.fct = t.value; e.fctAt = Date.now();
        syncFonctions();   // l'annuaire suit le cycle le plus récent où la fonction est notée
        api.save();
      }
      else if (t.dataset.f === 's21') { setEntry(c, p, 's21', t.checked ? true : ''); redraw(); return; }
      else if (t.dataset.f === 'vp') { setEntry(c, p, 'vp', t.checked ? new Date().toISOString().slice(0, 10) : ''); redraw(); return; }
      else if (t.dataset.f === 'vpdate') { setEntry(c, p, 'vp', t.value || true); return; }
      else if (t.dataset.f === 'epouse') { if (t.value) p.epouse = t.value; else delete p.epouse; api.save(); redraw(); return; }
      else if (t.dataset.f === 'resp') { if (t.value) { p.resp = [...(p.resp || []), t.value]; api.save(); } redraw(); return; }
      else if (t.dataset.f === 'plus') { if (t.value) { const S = suivi(c), e2 = S[p.id] ??= {...entry(c, p)}; delete e2.$new; e2.plus = [...new Set([...(e2.plus || []), t.value])]; api.save(); } redraw(); return; }
      else if (t.dataset.f === 'mix') {
        const v = t.value, cur = suivi(c)[p.id];
        // annuler : retour au repérage automatique, et au statut d'avant si un « Nouveau PP/PAP/PS » ou « Arrêt PP » l'avait changé
        if (v === '__annuler' || !v) {
          setEntry(c, p, 'evt', ''); setEntry(c, p, 'signal', '');
          if (cur && cur.stAv !== undefined) { const before = cur.stAv; delete cur.stAv; setEntry(c, p, 'statut', before); }
          redraw(); return;
        }
        else if (v === 'Aucune') { setEntry(c, p, 'evt', 'Aucune'); setEntry(c, p, 'signal', ''); }
        else if (EVTS.includes(v)) { setEntry(c, p, 'evt', v); setEntry(c, p, 'signal', ''); }
        else {
          setEntry(c, p, 'signal', v); setEntry(c, p, 'evt', '');
          // « Nouveau PP / PAP / PS » change aussi le statut (la case des heures apparaît pour un PP) ; « Arrêt PP » le remet à Proclamateur
          const st = {'Nouveau PP': 'PP', 'Nouveau PAP': 'PAP', 'Nouveau PS': 'PS'}[v] ?? (v === 'Arrêt PP' && entry(c, p).statut === 'PP' ? '' : undefined);
          if (st !== undefined) { const e2 = suivi(c)[p.id]; if (e2.stAv === undefined) e2.stAv = e2.statut || ''; setEntry(c, p, 'statut', st); }
        }
      }
      else if (t.dataset.f === 'statut') {
        setEntry(c, p, 'statut', t.value);
        // statut changé à la main : rien n'est signalé automatiquement dans « Évolution / à signaler » (un choix fait dans ce menu est gardé)
        const e2 = suivi(c)[p.id], ps = prevStatut(c, p);
        if (!e2.evt || e2.evt === 'Aucune') { if (autoEvt(ps, e2.statut) || autoSignal(ps, e2.statut, '')) e2.evt = 'Aucune'; else delete e2.evt; }
        delete e2.stAv; api.save();
      }
      else setEntry(c, p, t.dataset.f, ['statut', 'evt', 'signal'].includes(t.dataset.f) ? t.value : t.dataset.f === 'suivi' ? t.value.trim() : (t.value === '' ? '' : Math.max(0, Number(t.value))));
      if (['statut', 'heures', 'credit', 'fonction', 'mix', 'suivi'].includes(t.dataset.f)) redraw();
    });
    api.$('#pTrombi', el).addEventListener('click', async () => {
      try { await api.photos.load(); api.download(App.pdf.fileName(`Trombinoscope ${asm} ${c.code}`) + '.pdf', await trombiPdf(c, asm, rows.filter(r => !DEPARTS.includes(r.e.evt))), 'application/pdf'); }
      catch (err) { console.error(err); api.toast('Erreur lors de la création du PDF : ' + err.message); }
    });
    api.$('#pPdf', el).addEventListener('click', async () => {
      try { await api.photos.load(); api.download(App.pdf.fileName(`Bilan ${asm} ${c.code}`) + '.pdf', await bilanPdf(c, asm, statItems, live, rows), 'application/pdf'); }
      catch (err) { console.error(err); api.toast('Erreur lors de la création du PDF : ' + err.message); }
    });
    api.$('#pRep', el).addEventListener('click', async () => {
      // Mêmes calculs que les cases du bilan : départs (déménagement, décès) exclus, fonction du cycle
      const fNow = r => fonctionAt(c, r.p) ?? r.p.fonction ?? '';
      // Total des proclamateurs = fiches S-21 pointées (proclamateurs, PP, PS, PAP et PNB) ; tant qu'aucune n'est pointée, le total de la liste
      const tot = live.filter(r => ACTIF(r.e.statut) || r.e.statut === 'PNB').length;
      const s21 = live.filter(r => r.e.s21 && (ACTIF(r.e.statut) || r.e.statut === 'PNB')).length, totP = s21 || tot;
      const vals = [
        ['a', 'Anciens (A)', live.filter(r => fNow(r) === 'Ancien').length], ['ass', 'Assistants (Ass.)', live.filter(r => fNow(r) === 'Assistant').length],
        ['procl', s21 ? 'Total des proclamateurs = S-21 pointées (PP et PNB compris)' : 'Total des proclamateurs (aucune S-21 pointée : total de la liste)', totP], ['totalin', 'Inactifs (Total IN)', cnt('IN')], ['pp', 'Pionniers permanents (PP)', cnt('PP')],
        ['eb', 'Études bibliques (E.B.)', sum('eb')], ['ebpp', 'Études bibliques des PP (EB PP)', rows.filter(r => r.e.statut === 'PP').reduce((s, r) => s + (Number(r.e.eb) || 0), 0)],
        ['ir', 'Proclamateurs irréguliers (IR)', live.filter(r => r.e.ir > 0).length], ['pa', 'Pionniers auxiliaires (PA, PAP compris)', live.filter(r => r.e.pa > 0 && !['PP', 'PAP', 'PS'].includes(r.e.statut)).length + cnt('PAP')],
        ['nvpro', 'Nouveaux proclamateurs = nouveaux PNB (Nv.pro)', nvproCount(c, asm) ?? 0], ['redact', 'De nouveau actifs (red.act.)', evtCount('De nouveau actif')]];
      const sel = await api.modal({title: `Reporter ${asm} dans le cycle ${c.code}`, body: `<div class="stack"><p class="small muted" style="margin:0">Cochez les valeurs à écrire dans le tableau de bord (les autres ne changent pas). Les chiffres sont ceux du bilan : déménagements et décès ne sont pas comptés.</p>
        ${s21 && s21 !== tot ? `<div class="notice small">Total reporté : les <strong>${s21}</strong> fiches S-21 pointées, comme sur le bilan. ${tot - s21} personne(s) de la liste n’ont pas de S-21 pointée et ne sont pas comptées.</div>` : ''}
        <table class="list"><tr><th></th><th>Indicateur</th><th style="text-align:right">Actuel</th><th style="text-align:right">D’après la liste</th></tr>
        ${vals.map(([k, l, v]) => { const cur = n(c.valeurs[asm]?.[k]); return `<tr><td><input type="checkbox" data-k="${k}" ${(cur === null && !['redact'].includes(k)) || (cur !== null && cur !== v && !['redact'].includes(k)) ? 'checked' : ''}></td><td>${l}</td><td style="text-align:right">${fmt(cur)}</td><td style="text-align:right"><strong>${v}</strong></td></tr>`; }).join('')}</table></div>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Reporter', kind: 'primary', onClick: b => api.$$('input[data-k]:checked', b).map(i => i.dataset.k)}]});
      if (!sel || !sel.length) return;
      c.valeurs[asm] ??= {};
      for (const [k, , v] of vals) if (sel.includes(k)) c.valeurs[asm][k] = v;
      if (sel.includes('nvpro')) (c.autoNv ??= {})[asm] = c.valeurs[asm].nvpro;   // reste calculé automatiquement ensuite
      api.save(); api.toast(`${sel.length} valeur(s) reportée(s) dans le cycle ${c.code}`);
    });
  }


  /* ---------- Comptabilité : résolution pour soutenir l'œuvre mondiale ----------
     Résolution = quote-part × nombre de proclamateurs (total des S-21 validées du cycle ;
     tant qu'aucune S-21 n'est pointée, le nombre de proclamateurs de la liste). */
  const euro = v => (Math.round(v * 100) / 100).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';
  const num = v => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(x) ? null : x; };
  function proclCount(c, asm) {
    const procl = membersAt(asm, c).map(p => entry(c, p)).filter(e => !DEPARTS.includes(e.evt) && (ACTIF(e.statut) || e.statut === 'PNB'));
    const s21 = procl.filter(e => e.s21).length;
    return {liste: procl.length, s21, n: s21 || procl.length, source: s21 ? 'S-21' : 'liste'};
  }
  function comptaView(el, state) {
    const S = store(), cycles = sortedCycles(), asms = S.assemblees.filter(a => !isGroup(a));
    if (!cycles.length || !asms.length) { el.innerHTML = `${header('comptabilite')}<div class="notice">Importez d’abord le classeur d’analyse depuis le tableau de bord.</div>`; bindHeader(el); return; }
    const C = S.compta ??= {quote: null, asm: {}};
    const c = cycles.find(x => x.id === state.cycle) || cycles.at(-1); state.cycle = c.id;
    let tN = 0, tR = 0, tS = 0, tV = 0;
    const lines = asms.map(a => {
      const pc = proclCount(c, a), cfg = C.asm[a] || {}, q = num(cfg.quote) ?? num(C.quote), res = q === null ? null : q * pc.n, sm = num(cfg.soldeMax);
      const vot = num(cfg.resolution); tN += pc.n; if (res !== null) tR += res; if (sm !== null) tS += sm; if (vot !== null) tV += vot;
      return `<tr data-asm="${api.esc(a)}"><td><strong>${api.esc(a)}</strong></td>
        <td style="text-align:right"><strong>${pc.n}</strong><div class="small muted">${pc.source === 'S-21' ? `S-21 validées · ${pc.liste} dans la liste` : 'S-21 non pointées : liste'}</div></td>
        <td style="text-align:right"><input data-k="quote" inputmode="decimal" placeholder="${num(C.quote) === null ? '' : String(num(C.quote)).replace('.', ',')}" value="${cfg.quote === undefined ? '' : String(cfg.quote).replace('.', ',')}" style="width:90px;text-align:right;padding:4px 6px"></td>
        <td style="text-align:right">${res === null ? '<span class="muted">—</span>' : euro(res)}</td>
        <td style="text-align:right"><input data-k="resolution" inputmode="decimal" placeholder="${res === null ? '' : Math.round(res)}" value="${cfg.resolution === undefined ? '' : String(cfg.resolution).replace('.', ',')}" style="width:110px;text-align:right;padding:4px 6px;font-weight:700"></td>
        <td style="text-align:right"><input data-k="soldeMax" inputmode="decimal" value="${cfg.soldeMax === undefined ? '' : String(cfg.soldeMax).replace('.', ',')}" style="width:110px;text-align:right;padding:4px 6px"></td></tr>`;
    }).join('');
    el.innerHTML = `${header('comptabilite')}
      <div class="row" style="gap:14px;margin-bottom:14px;flex-wrap:wrap;align-items:center">
        <select id="kCyc" style="width:auto">${cycles.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>Cycle ${x.code}</option>`).join('')}</select>
        <label class="row small">Quote-part par proclamateur (€) <input id="kQuote" inputmode="decimal" value="${C.quote === null || C.quote === undefined ? '' : String(C.quote).replace('.', ',')}" style="width:90px;text-align:right;padding:4px 6px"></label>
        <span class="small muted">Montant calculé = quote-part × nombre de proclamateurs (total des S-21 validées du cycle) ; la résolution retenue, souvent arrondie, se saisit à côté</span></div>
      <div class="table-wrap"><table class="list zebra"><thead><tr><th>Assemblée</th><th style="text-align:right">Proclamateurs</th><th style="text-align:right">Quote-part (€)</th><th style="text-align:right">Montant calculé de la résolution</th><th style="text-align:right">Résolution pour soutenir l’œuvre mondiale (€)</th><th style="text-align:right">Solde maximal (€)</th></tr></thead>
      <tbody>${lines}</tbody>
      <tfoot><tr style="font-weight:700"><td>Total circonscription</td><td style="text-align:right">${tN}</td><td></td><td style="text-align:right">${euro(tR)}</td><td style="text-align:right">${tV ? euro(tV) : ''}</td><td style="text-align:right">${tS ? euro(tS) : ''}</td></tr></tfoot></table></div>
      <p class="small muted" style="margin-top:10px">La quote-part générale s’applique à toutes les assemblées ; saisissez une quote-part dans la ligne d’une assemblée pour la remplacer. Tant qu’aucune S-21 n’est pointée pour une assemblée, le calcul utilise le nombre de proclamateurs de la liste (actifs, PP, PAP, PS et PNB).</p>`;
    bindHeader(el);
    const redraw = () => comptaView(el, state);
    api.$('#kCyc', el).onchange = e => { state.cycle = e.target.value; redraw(); };
    api.$('#kQuote', el).onchange = e => { const v = num(e.target.value); C.quote = v; api.save(); redraw(); };
    for (const inp of api.$$('tbody input[data-k]', el)) inp.onchange = e => {
      const a = e.target.closest('tr').dataset.asm, v = num(e.target.value), cfg = C.asm[a] ??= {};
      if (v === null) delete cfg[e.target.dataset.k]; else cfg[e.target.dataset.k] = v;
      api.save(); redraw();
    };
  }

  /* ---------- Baptêmes : assemblées de circonscription AC-RC (responsable de circonscription) et AC-RF (représentant de la filiale) ----------
     Deux assemblées par année de service (septembre → août), dans un ordre qui varie d'une année à l'autre.
     Pour chacune : la liste des baptisés (nom, prénom, frère ou sœur, assemblée), avec les totaux. */
  const AC_TYPES = {'AC-RC': 'Assemblée de circonscription avec le responsable de circonscription', 'AC-RF': 'Assemblée de circonscription avec le représentant de la filiale'};
  const anneeServ = iso => { const [y, m] = iso.split('-').map(Number); return m >= 9 ? y : y - 1; };   // 2026-2027 → 2026
  const anLib = y => `${y}-${y + 1}`;
  const jourLong = iso => { const d = new Date(iso + 'T12:00'); return d.toLocaleDateString('fr-FR', {weekday: 'long'}) + ' ' + api.dateLongue(d); };
  const jourCourt = iso => new Date(iso + 'T12:00').toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', year: 'numeric'});
  // âge au jour du baptême : saisi, sinon calculé avec la date de naissance de l'annuaire
  const ageAt = (naiss, iso) => { if (!naiss || !iso) return null; const [y, m, d] = naiss.split('-').map(Number), [Y, M, D2] = iso.split('-').map(Number); if (!y) return null; return Y - y - ((M < m || (M === m && D2 < (d || 1))) ? 1 : 0); };
  const ageOf = (x, a) => { if (x.age !== undefined && x.age !== '' && x.age !== null) return +x.age; const p = x.pid && api.data.persons.find(q => q.id === x.pid); return p ? ageAt(p.naissance, a.date) : null; };
  const ansTxt = n => n === null || isNaN(n) ? '' : `${n} an${n > 1 ? 's' : ''}`;
  /* Annuaire : la date de baptême (et le statut PNB retiré) suit la liste des baptisés.
     L'ancienne valeur est gardée pour être remise si le baptisé est retiré de la liste. */
  function baptAnnuaire(x, a) {
    let p = x.pid && api.data.persons.find(q => q.id === x.pid);
    if (!p && x.nom) { const N = v => api.norm(v || '').replace(/[\s'’-]+/g, ' ').trim(), A = v => ckey(App.annuaire?.correspondance?.(v) || v || '');
      const memeAsm = q => !x.asm || !q.assemblee || A(q.assemblee) === A(x.asm);
      let c = api.data.persons.filter(q => N(q.nom) === N(x.nom) && N(q.prenom) === N(x.prenom) && memeAsm(q));
      if (!c.length) c = api.data.persons.filter(q => N(q.nom) === N(x.prenom) && N(q.prenom) === N(x.nom) && memeAsm(q));   // nom et prénom inversés
      if (c.length === 1) { p = c[0]; x.pid = p.id; } }
    if (p && !p.civilite && ['Frère', 'Sœur'].includes(x.sexe)) p.civilite = x.sexe;
    if (!p || !a.date || p.bapteme === a.date) return null;
    if (!x.prev) x.prev = {bapteme: p.bapteme || '', statut: p.statut || '', fonction: p.fonction || ''};
    const avant = p.bapteme; p.bapteme = a.date; if (p.statut === 'PNB') p.statut = '';
    if (/\bPNB\b|non[\s-]?baptis/i.test(p.fonction || '')) p.fonction = '';   // baptisé : plus PNB dans la fonction non plus
    return {p, avant};
  }
  // baptisés qui n'ont pas (encore) de fiche dans l'annuaire
  const baptSansFiche = () => (store().baptemes || []).flatMap(a => (a.baptises || []).filter(x => x.nom && !(x.pid && api.data.persons.some(q => q.id === x.pid))).map(x => ({x, a})));
  function creerFichesBapt(L) {
    let k = 0;
    for (const {x, a} of L) {
      const asm = x.asm ? (App.annuaire?.ensureCongregation?.(x.asm) || x.asm) : '';
      const p = {id: api.uid(), civilite: ['Frère', 'Sœur'].includes(x.sexe) ? x.sexe : '', nom: (x.nom || '').toUpperCase(), prenom: x.prenom || '', assemblee: asm, bapteme: a.date || '', statut: ''};
      api.data.persons.push(p); x.pid = p.id; x.prev = {bapteme: '', statut: 'PNB'}; k++;
    }
    if (k) api.save(); return k;
  }
  function reporterBaptemes() {
    const res = (store().baptemes || []).flatMap(a => (a.baptises || []).map(x => baptAnnuaire(x, a)));
    let k = 0; for (const p of api.data.persons) if (p.bapteme && (/\bPNB\b|non[\s-]?baptis/i.test(p.fonction || '') || p.statut === 'PNB')) { if (/\bPNB\b|non[\s-]?baptis/i.test(p.fonction || '')) p.fonction = ''; if (p.statut === 'PNB') p.statut = ''; k++; }
    if (k || res.some(Boolean)) api.save(); return res.filter(Boolean); }
  function baptRetire(x, a) {
    const p = x.pid && api.data.persons.find(q => q.id === x.pid);
    if (!p || !x.prev || p.bapteme !== a.date) return null;
    p.bapteme = x.prev.bapteme; if (!p.bapteme && x.prev.statut === 'PNB') p.statut = 'PNB'; if (!p.bapteme && x.prev.fonction && !p.fonction) p.fonction = x.prev.fonction;
    return p;
  }
  const majToast = res => { const r = res.filter(Boolean); if (!r.length) return;
    api.toast(`Annuaire mis à jour : date de baptême de ${r.map(({p, avant}) => `${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim() + (avant ? ` (remplace le ${avant.split('-').reverse().join('/')})` : '')).join(', ')}`); };
  /* ---------- Bilan PDF des baptêmes d'une année de service (A4 portrait) ---------- */
  async function baptemesPdf(an) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    const B0 = store().baptemes || [], inAn = y => B0.filter(a => a.date && anneeServ(a.date) === y).sort((a, b) => a.date.localeCompare(b.date));
    const L = inAn(an), all = L.flatMap(a => (a.baptises || []).map(x => ({x, a}))), prevAll = inAn(an - 1).flatMap(a => (a.baptises || []).map(x => ({x, a})));
    const doc = await PDFDocument.create(), R = await doc.embedFont(StandardFonts.Helvetica), Bd = await doc.embedFont(StandardFonts.HelveticaBold);
    doc.setTitle(T(`Baptêmes ${anLib(an)}`));
    const W = 595.28, H = 841.89, M = 40, hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
    const ink = hex('#1f2328'), mute = hex('#6b7280'), blue = hex('#1f3f66'), line = hex('#d0d7de'), zebra = hex('#f3f5f8'), head = hex('#e4ebf3'), green = hex('#1a7f37'), red = hex('#c0392b');
    let page = doc.addPage([W, H]), y = H - M;
    const tw = (t, f, z) => f.widthOfTextAtSize(T(t), z);
    const fit = (t, f, z, w) => { t = T(t); if (f.widthOfTextAtSize(t, z) <= w) return t; while (t.length > 1 && f.widthOfTextAtSize(t + '…', z) > w) t = t.slice(0, -1); return t + '…'; };
    const txt = (t, x, yy, o = {}) => page.drawText(o.w ? fit(t, o.font || R, o.size || 9, o.w) : T(t), {x, y: yy, size: o.size || 9, font: o.font || R, color: o.color || ink});
    const right = (t, xr, yy, o = {}) => txt(t, xr - tw(t, o.font || R, o.size || 9), yy, o);
    const need = h => { if (y - h < M + 20) { page = doc.addPage([W, H]); y = H - M; } };
    const cnt = l => ({t: l.length, f: l.filter(o => o.x.sexe === 'Frère').length, s: l.filter(o => o.x.sexe === 'Sœur').length});
    const ages = l => l.map(o => ageOf(o.x, o.a)).filter(v => v !== null && !isNaN(v));
    const C = cnt(all), Cp = cnt(prevAll), A = ages(all);
    // en-tête
    // en-tête sur trois lignes : circonscription, titre, année de service et assemblées
    const cn = App.circoNom() || '';
    if (cn) { txt(cn.toUpperCase(), M, y - 9, {font: Bd, size: 8.5, color: mute}); y -= 14; }
    txt('Bilan des baptêmes', M, y - 18, {font: Bd, size: 20, color: blue});
    right(`Année de service ${anLib(an)}`, W - M, y - 17, {font: Bd, size: 12, color: blue});
    y -= 26;
    txt(L.length ? `Assemblées de circonscription : ${L.map(a => `${a.type} du ${jourLong(a.date).replace(/^\S+ /, '')}`).join(' et ')}` : 'Aucune assemblée de circonscription enregistrée', M, y - 8, {size: 9, color: mute, w: W - 2 * M});
    y -= 14; page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: 1, color: blue}); y -= 12;
    // chiffres clés
    const d = (v, p) => prevAll.length ? `${v - p > 0 ? '+' : ''}${v - p} / ${anLib(an - 1)}` : '';
    const kp = [['Baptêmes', C.t, d(C.t, Cp.t)], ['Frères', C.f, d(C.f, Cp.f)], ['Sœurs', C.s, d(C.s, Cp.s)],
      ['Âge moyen', A.length ? `${Math.round(A.reduce((t, v) => t + v, 0) / A.length)} ans` : '—', A.length ? `de ${Math.min(...A)} à ${Math.max(...A)} ans` : '']];
    const kw = (W - 2 * M - 3 * 8) / 4, kh = 48; y -= kh;
    kp.forEach(([l, v, sub], i) => { const x = M + i * (kw + 8);
      page.drawRectangle({x, y, width: kw, height: kh, color: hex('#f6f8fb'), borderColor: line, borderWidth: .6});
      txt(l, x + 8, y + kh - 13, {size: 8, color: mute}); txt(String(v), x + 8, y + 13, {font: Bd, size: 18, color: blue});
      if (sub) right(sub, x + kw - 6, y + 6, {size: 7, color: /^\+/.test(sub) ? green : /^-/.test(sub) ? red : mute}); });
    y -= 16;
    // répartition par âge
    if (A.length) { const T4 = [['moins de 18 ans', v => v < 18], ['18 à 29 ans', v => v >= 18 && v < 30], ['30 à 49 ans', v => v >= 30 && v < 50], ['50 ans et plus', v => v >= 50]];
      txt('Par âge : ' + T4.map(([l, f]) => `${l} : ${A.filter(f).length}`).join(' · ') + (A.length < C.t ? ` · âge non renseigné : ${C.t - A.length}` : ''), M, y, {size: 8.5, color: mute, w: W - 2 * M}); y -= 18; }
    // tableau d'une liste de baptisés
    const cols = [['#', 18], ['Nom', 150], ['Prénom', 110], ['Frère / sœur', 70], ['Âge', 40], ['Assemblée', 0]];
    cols[5][1] = W - 2 * M - cols.slice(0, 5).reduce((t, c) => t + c[1], 0);
    const table = rows => {
      need(34); page.drawRectangle({x: M, y: y - 14, width: W - 2 * M, height: 14, color: head});
      let x = M; for (const [l, w] of cols) { txt(l, x + 4, y - 10, {font: Bd, size: 8}); x += w; } y -= 14;
      rows.forEach((o, i) => { need(14); if (i % 2) page.drawRectangle({x: M, y: y - 13, width: W - 2 * M, height: 13, color: zebra});
        const ag = ageOf(o.x, o.a), v = [String(i + 1), (o.x.nom || '').toUpperCase(), o.x.prenom || '', o.x.sexe || '—', ag === null || isNaN(ag) ? '—' : `${ag} ans`, o.x.asm || '—'];
        let xx = M; cols.forEach(([, w], j) => { txt(v[j], xx + 4, y - 9.5, {size: 8.5, font: j === 1 ? Bd : R, color: j === 0 ? mute : ink, w: w - 6}); xx += w; }); y -= 13; });
      y -= 22; };
    // une section par assemblée de circonscription
    for (const a of L) { const l = (a.baptises || []).map(x => ({x, a})), c = cnt(l);
      need(60); y -= 4; txt(`${a.type} — ${jourLong(a.date)}${a.lieu ? ' · ' + a.lieu : ''}`, M, y - 2, {font: Bd, size: 11, color: blue, w: W - 2 * M - 150});
      right(`${c.t} baptême${c.t > 1 ? 's' : ''} · ${c.f} F · ${c.s} S`, W - M, y - 2, {size: 9, color: mute}); y -= 8;
      txt(AC_TYPES[a.type] || '', M, y - 6, {size: 7.5, color: mute}); y -= 12;
      if (l.length) table(l); else { txt('Aucun baptisé saisi.', M, y - 8, {size: 8.5, color: mute}); y -= 22; } }
    if (!L.length) { txt('Aucune assemblée de circonscription enregistrée pour cette année de service.', M, y - 8, {color: mute}); y -= 24; }
    // par assemblée locale
    if (all.length) { need(50); y -= 4; txt('Par assemblée', M, y - 2, {font: Bd, size: 11, color: blue}); y -= 10;
      const PA = {}; for (const o of all) (PA[o.x.asm || '—'] ??= []).push(o);
      const cw = [130, 52, 44, 44], nw = W - 2 * M - cw.reduce((t, v) => t + v, 0);
      page.drawRectangle({x: M, y: y - 14, width: W - 2 * M, height: 14, color: head});
      [['Assemblée', M + 4, 0], ['Baptêmes', M + cw[0] + cw[1] - 4, 1], ['Frères', M + cw[0] + cw[1] + cw[2] - 4, 1], ['Sœurs', M + cw[0] + cw[1] + cw[2] + cw[3] - 4, 1], ['Noms', M + cw[0] + cw[1] + cw[2] + cw[3] + 6, 0]]
        .forEach(([l, x, r]) => r ? right(l, x, y - 10, {font: Bd, size: 8}) : txt(l, x, y - 10, {font: Bd, size: 8})); y -= 14;
      Object.keys(PA).sort((a, b) => a.localeCompare(b, 'fr')).forEach((k, i) => { const c = cnt(PA[k]); need(14); if (i % 2) page.drawRectangle({x: M, y: y - 13, width: W - 2 * M, height: 13, color: zebra});
        txt(k, M + 4, y - 9.5, {font: Bd, size: 8.5, w: cw[0] - 8}); right(String(c.t), M + cw[0] + cw[1] - 4, y - 9.5, {size: 8.5}); right(String(c.f), M + cw[0] + cw[1] + cw[2] - 4, y - 9.5, {size: 8.5}); right(String(c.s), M + cw[0] + cw[1] + cw[2] + cw[3] - 4, y - 9.5, {size: 8.5});
        txt(PA[k].map(o => `${(o.x.nom || '').toUpperCase()} ${o.x.prenom || ''}`.trim()).join(', '), M + cw[0] + cw[1] + cw[2] + cw[3] + 6, y - 9.5, {size: 7.5, color: mute, w: nw - 8}); y -= 13; });
      page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: .8, color: blue});
      txt('Total', M + 4, y - 10, {font: Bd, size: 8.5}); right(String(C.t), M + cw[0] + cw[1] - 4, y - 10, {font: Bd, size: 8.5}); right(String(C.f), M + cw[0] + cw[1] + cw[2] - 4, y - 10, {font: Bd, size: 8.5}); right(String(C.s), M + cw[0] + cw[1] + cw[2] + cw[3] - 4, y - 10, {font: Bd, size: 8.5}); y -= 20; }
    const pages = doc.getPages();
    pages.forEach((pg, i) => pg.drawText(T(`Mon Bureau${App.circoPied()} · baptêmes ${anLib(an)} · page ${i + 1}/${pages.length} · imprimé le ${api.dateLongue()}`), {x: M, y: 20, size: 7, font: R, color: mute}));
    return doc.save();
  }

  function baptemesView(el, state) {
    const S = store(), B = S.baptemes ??= [], asms = S.assemblees.filter(a => !isGroup(a));
    { const res = reporterBaptemes(); if (res.length) majToast(res); }
    const sansFiche = baptSansFiche();
    const ans = [...new Set(B.map(a => anneeServ(a.date)))].sort((a, b) => b - a), cur = anneeServ(new Date().toISOString().slice(0, 10));
    if (!ans.includes(cur)) ans.unshift(cur);
    ans.sort((a, b) => b - a);
    const an = state.an ?? (B.length ? anneeServ([...B].sort((a, b) => b.date.localeCompare(a.date))[0].date) : cur); state.an = an;
    const L = B.filter(a => anneeServ(a.date) === an).sort((a, b) => a.date.localeCompare(b.date));
    const cnt = list => ({t: list.length, f: list.filter(x => x.sexe === 'Frère').length, s: list.filter(x => x.sexe === 'Sœur').length});
    const all = L.flatMap(a => a.baptises || []), T = cnt(all);
    const box = (lib, v, sub) => `<div class="card" style="padding:10px 14px"><div class="small muted">${lib}</div><div style="font-size:1.6rem;font-weight:700">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
    const fs = c => `${c.f} frère${c.f > 1 ? 's' : ''} · ${c.s} sœur${c.s > 1 ? 's' : ''}${c.t - c.f - c.s ? ` · ${c.t - c.f - c.s} à préciser` : ''}`;
    // personnes de l'annuaire pour la saisie rapide (PNB d'abord)
    const pers = api.data.persons.filter(p => p.nom).sort((a, b) => (b.statut === 'PNB') - (a.statut === 'PNB') || (a.nom || '').localeCompare(b.nom || '', 'fr'));
    const lab = p => `${(p.nom || '').toUpperCase()} ${p.prenom || ''} — ${p.assemblee || ''}`.trim();
    for (const a of L) for (const x of a.baptises || []) Object.defineProperty(x, '$ac', {value: a, enumerable: false, configurable: true});
    const PA = {}; for (const x of all) (PA[x.asm || '—'] ??= []).push(x);
    const ages = all.map(x => ageOf(x, x.$ac)).filter(v => v !== null && !isNaN(v)), ageTxtShort = v => `${v} ans`;
    const ageSub = ages.length ? `âge moyen ${Math.round(ages.reduce((t, v) => t + v, 0) / ages.length)} ans · de ${Math.min(...ages)} à ${Math.max(...ages)} ans` : '';
    el.innerHTML = `${header('baptemes')}
      ${sansFiche.length ? `<div class="notice warn small" style="margin-bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${sansFiche.length} baptisé${sansFiche.length > 1 ? 's n’ont' : ' n’a'} pas de fiche dans l’annuaire, la date de baptême n’y est donc pas reportée : ${sansFiche.slice(0, 4).map(({x}) => api.esc(`${x.prenom || ''} ${x.nom}`.trim())).join(', ')}${sansFiche.length > 4 ? '…' : ''}.</span><button class="btn" id="bFiches">Créer ${sansFiche.length > 1 ? 'les fiches' : 'la fiche'}</button></div>` : ''}
      <div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:14px;align-items:center">
        <select id="bAn" style="width:auto;font-weight:600">${ans.map(y => `<option value="${y}" ${y === an ? 'selected' : ''}>Année de service ${anLib(y)}</option>`).join('')}</select>
        <button class="btn primary" id="bNew">+ Assemblée de circonscription</button><button class="btn" id="bPdf" title="Bilan des baptêmes de l’année de service affichée">Bilan PDF de l’année</button>
        <span class="small muted">AC-RC : avec le responsable de circonscription · AC-RF : avec le représentant de la filiale · l’ordre peut changer d’une année à l’autre</span></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:14px">
        ${box(`Baptêmes ${anLib(an)}`, T.t, fs(T) + (ageSub ? '<br>' + ageSub : ''))}
        ${L.map(a => box(`${a.type} · ${jourCourt(a.date)}`, cnt(a.baptises || []).t, fs(cnt(a.baptises || [])))).join('')}
        ${(() => { const p = B.filter(a => anneeServ(a.date) === an - 1).flatMap(a => a.baptises || []); return p.length ? box(`Rappel ${anLib(an - 1)}`, p.length, fs(cnt(p))) : ''; })()}</div>
      ${L.length ? '' : `<div class="notice" style="margin-bottom:14px">Aucune assemblée de circonscription enregistrée pour ${anLib(an)}. Cliquez sur « + Assemblée de circonscription ».</div>`}
      <datalist id="bPers">${pers.map(p => `<option value="${api.esc(lab(p))}">`).join('')}</datalist>
      ${L.map(a => { const c = cnt(a.baptises || []);
        return `<div class="card" data-ac="${a.id}" style="margin-bottom:14px">
        <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <div><strong style="font-size:1.1rem">${a.type}</strong> <span class="muted">— ${api.esc(jourLong(a.date))}${a.lieu ? ' · ' + api.esc(a.lieu) : ''}</span>
            <div class="small muted">${AC_TYPES[a.type] || ''}</div></div>
          <div class="row" style="gap:6px;align-items:center"><span class="pill">${c.t} baptême${c.t > 1 ? 's' : ''} · ${fs(c)}</span>
            <button class="btn" data-edit>Modifier</button><button class="btn ghost" data-del title="Supprimer cette assemblée">🗑</button></div></div>
        <div class="table-wrap"><table class="list"><thead><tr><th>#</th><th>Nom</th><th>Prénom</th><th>Frère / sœur</th><th>Âge</th><th>Assemblée</th><th></th></tr></thead><tbody>
          ${(a.baptises || []).map((x, i) => `<tr data-i="${i}"><td class="muted small">${i + 1}</td>
            <td><input data-k="nom" value="${api.esc(x.nom || '')}" style="max-width:170px;padding:4px 6px"></td>
            <td><input data-k="prenom" value="${api.esc(x.prenom || '')}" style="max-width:150px;padding:4px 6px"></td>
            <td><select data-k="sexe" style="width:auto;padding:4px 6px"><option value="">—</option>${['Frère', 'Sœur'].map(v => `<option ${x.sexe === v ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
            <td><input type="number" min="5" max="110" data-k="age" value="${ageOf(x, a) ?? ''}" placeholder="—" title="${x.age === undefined && ageOf(x, a) !== null ? 'Calculé avec la date de naissance de l’annuaire' : 'Âge au jour du baptême'}" style="width:62px;padding:4px 6px"></td>
            <td><select data-k="asm" style="width:auto;padding:4px 6px"><option value="">—</option>${[...new Set([...asms, x.asm].filter(Boolean))].map(v => `<option ${x.asm === v ? 'selected' : ''}>${api.esc(v)}</option>`).join('')}</select></td>
            <td><button class="btn ghost" data-rm title="Retirer">✕</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted small">Aucun baptisé saisi.</td></tr>'}
        </tbody></table></div>
        <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><input list="bPers" data-add placeholder="Ajouter : tapez un nom (annuaire) ou « NOM Prénom »" style="max-width:380px">
          <button class="btn" data-addb>+ Ajouter</button></div></div>`; }).join('')}
      ${all.length ? `<div class="card"><strong>Par assemblée — ${anLib(an)}</strong>
        <div class="table-wrap" style="margin-top:8px"><table class="list"><thead><tr><th>Assemblée</th><th style="text-align:right">Baptêmes</th><th style="text-align:right">Frères</th><th style="text-align:right">Sœurs</th><th>Noms</th></tr></thead><tbody>
        ${Object.keys(PA).sort((a, b) => a.localeCompare(b, 'fr')).map(k => { const c = cnt(PA[k]); return `<tr><td><strong>${api.esc(k)}</strong></td><td style="text-align:right">${c.t}</td><td style="text-align:right">${c.f}</td><td style="text-align:right">${c.s}</td>
          <td class="small">${PA[k].map(x => api.esc(`${(x.nom || '').toUpperCase()} ${x.prenom || ''}`.trim() + (ageOf(x, x.$ac) !== null ? ` (${ageTxtShort(ageOf(x, x.$ac))})` : ''))).join(', ')}</td></tr>`; }).join('')}</tbody>
        <tfoot><tr style="font-weight:700"><td>Total</td><td style="text-align:right">${T.t}</td><td style="text-align:right">${T.f}</td><td style="text-align:right">${T.s}</td><td></td></tr></tfoot></table></div></div>` : ''}`;
    if (api.$('#bFiches', el)) api.$('#bFiches', el).onclick = async () => {
      if (!await api.confirm('Créer les fiches', `${sansFiche.map(({x, a}) => `${x.prenom || ''} ${x.nom}`.trim() + (x.asm ? ` (${x.asm})` : '')).join(', ')} : fiche créée dans l’annuaire avec la date de baptême, l’assemblée et frère / sœur.`, 'Créer')) return;
      const k = creerFichesBapt(sansFiche); api.toast(`${k} fiche${k > 1 ? 's' : ''} créée${k > 1 ? 's' : ''} dans l’annuaire`); baptemesView(el, state); };
    bindHeader(el);
    const redraw = () => baptemesView(el, state);
    const edit = async a => {
      const r = await api.modal({title: a ? 'Modifier l’assemblée de circonscription' : 'Nouvelle assemblée de circonscription',
        body: `<div class="stack" style="gap:10px">
          ${Object.entries(AC_TYPES).map(([k, l]) => `<label><input type="radio" name="acT" value="${k}" ${(a ? a.type : (L.some(x => x.type === 'AC-RC') ? 'AC-RF' : 'AC-RC')) === k ? 'checked' : ''}> <strong>${k}</strong> — ${l}</label>`).join('')}
          <label class="field"><span>Date</span><input type="date" id="acD" value="${a ? a.date : ''}" style="max-width:180px"></label>
          <label class="field"><span>Lieu (facultatif)</span><input id="acL" value="${api.esc(a?.lieu || '')}"></label></div>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Enregistrer', kind: 'primary', onClick: b => {
          const date = api.$('#acD', b).value; if (!date) { api.toast('Indiquez la date', 'error'); return false; }
          return {type: api.$('input[name=acT]:checked', b).value, date, lieu: api.$('#acL', b).value.trim()}; }}]});
      if (!r) return;
      if (a && a.date !== r.date) for (const x of a.baptises || []) { const p = x.pid && api.data.persons.find(q => q.id === x.pid); if (p && p.bapteme === a.date) p.bapteme = r.date; }
      if (a) Object.assign(a, r); else B.push({id: api.uid(), ...r, baptises: []});
      state.an = anneeServ(r.date); api.save(); redraw();
    };
    api.$('#bAn', el).onchange = e => { state.an = +e.target.value; redraw(); };
    api.$('#bNew', el).onclick = () => edit(null);
    api.$('#bPdf', el).onclick = async () => { try { api.download(App.pdf.fileName(`Baptêmes ${anLib(an)}`) + '.pdf', await baptemesPdf(an), 'application/pdf'); } catch (e) { console.error(e); api.toast('PDF impossible : ' + e.message, 'error'); } };
    for (const card of api.$$('[data-ac]', el)) {
      const a = B.find(x => x.id === card.dataset.ac); a.baptises ??= [];
      api.$('[data-edit]', card).onclick = () => edit(a);
      api.$('[data-del]', card).onclick = async () => {
        if (!await api.confirm('Supprimer', `Supprimer l’${a.type} du ${jourCourt(a.date)} et ses ${a.baptises.length} baptisé(s) ?`, 'Supprimer', true)) return;
        for (const x of a.baptises) baptRetire(x, a); B.splice(B.indexOf(a), 1); api.save(); redraw(); };
      card.querySelectorAll('tbody [data-k]').forEach(x => x.addEventListener('change', () => {
        const b = a.baptises[+x.closest('tr').dataset.i]; b[x.dataset.k] = x.dataset.k === 'nom' ? x.value.trim().toUpperCase() : x.dataset.k === 'age' ? (x.value === '' ? '' : Math.round(+x.value)) : x.value.trim(); api.save(); redraw(); }));
      card.querySelectorAll('[data-rm]').forEach(x => x.addEventListener('click', () => { const [b] = a.baptises.splice(+x.closest('tr').dataset.i, 1); const p = baptRetire(b, a); api.save(); redraw(); if (p) api.toast(`Annuaire : date de baptême de ${p.prenom || ''} ${(p.nom || '').toUpperCase()} remise comme avant`); }));
      const inp = api.$('[data-add]', card);
      const add = () => {
        const v = inp.value.trim(); if (!v) return; inp.value = '';
        const p = pers.find(q => lab(q) === v);
        if (p && B.some(x => (x.baptises || []).some(y => y.pid === p.id))) return api.toast(`${lab(p)} figure déjà parmi les baptisés`, 'error');
        if (p) a.baptises.push({pid: p.id, nom: (p.nom || '').toUpperCase(), prenom: p.prenom || '', sexe: ['Frère', 'Sœur'].includes(p.civilite) ? p.civilite : '', asm: p.assemblee || ''});
        else { const w = v.split(/\s+/), up = w.filter(x => x === x.toUpperCase() && /\p{L}/u.test(x));
          const nom = up.length ? up.join(' ') : w[0], prenom = w.filter(x => !up.length ? x !== w[0] : !up.includes(x)).join(' ');
          a.baptises.push({nom: nom.toUpperCase(), prenom, sexe: '', asm: ''}); }
        api.save(); state.focus = a.id; redraw(); };
      api.$('[data-addb]', card).onclick = add;
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      inp.addEventListener('change', () => { if (pers.some(q => lab(q) === inp.value.trim())) add(); });
      if (state.focus === a.id) { inp.focus(); state.focus = null; }
    }
  }

  // En-tête commun : Tableau de bord | Proclamateurs | Comptabilité
  function header(active) {
    return `<div class="page-head" style="margin-bottom:8px"><div><h1>📊 Circonscription</h1></div></div>
      <div class="tabs" style="margin-bottom:16px"><button data-view="dashboard" class="${active === 'dashboard' ? 'active' : ''}">Tableau de bord</button>
      <button data-view="proclamateurs" class="${active === 'proclamateurs' ? 'active' : ''}">Proclamateurs</button>
      <button data-view="comptabilite" class="${active === 'comptabilite' ? 'active' : ''}">Comptabilité</button>
      <button data-view="baptemes" class="${active === 'baptemes' ? 'active' : ''}">Baptêmes</button>
      <button data-view="territoires" class="${active === 'territoires' ? 'active' : ''}">Territoires S-13</button></div>`;
  }
  function bindHeader(el) {
    api.$$('[data-view]', el).forEach(b => b.addEventListener('click', () => api.navigate(b.dataset.view === 'dashboard' ? '#/circonscription' : '#/circonscription/' + b.dataset.view)));
  }

  function mount(el, _api, rest) {
    if (rest[0] === 'assemblee' && rest[1]) return assembleeView(el, decodeURIComponent(rest.slice(1).join('/')));
    if (rest[0] === 'territoires') {   // le skill Territoires S-13 s'affiche dans cet onglet
      el.innerHTML = `${header('territoires')}<style>.dans-circo>.page-head h1{font-size:1.3rem}</style><div class="dans-circo"></div>`; bindHeader(el);
      const T = App.skill('territoires'), box = api.$('.dans-circo', el);
      try { T.mount(box, api, rest.slice(1)); } catch (e) { console.error(e); box.innerHTML = `<div class="notice danger">Erreur dans Territoires S-13 : ${api.esc(e.message)}</div>`; }
      return;
    }
    if (rest[0] === 'baptemes') { App.circo.bstate ??= {}; return baptemesView(el, App.circo.bstate); }
    if (rest[0] === 'comptabilite') { App.circo.cstate ??= {}; return comptaView(el, App.circo.cstate); }
    if (rest[0] === 'proclamateurs') { App.circo.pstate ??= {}; if (rest[1]) App.circo.pstate.asm = decodeURIComponent(rest[1]); return proclamateursView(el, App.circo.pstate); }
    App.circo.state ??= {group: 'Effectifs', compare: true, evo: 'procl', bar: 'procl', edit: false, cycle: null};
    App.circo.state.edit = false;
    dashboard(el, App.circo.state);
  }
  // Appelé par l'annuaire après une mise à jour depuis un fichier : trace dans le dernier cycle
  function noteListChanges(added, removed, fichier) {
    const S = api.data.modules.circonscription; if (!S || !S.cycles?.length) return 0;
    const c = sortedCycles().at(-1), date = new Date().toISOString();
    c.mouvements ??= [];
    for (const p of added) {
      c.mouvements.push({type: 'ajout', date, fichier, nom: (p.nom || '').toUpperCase(), prenom: p.prenom || '', asm: p.assemblee || ''});
      const e = suivi(c)[p.id] ??= {}; if (!e.evt) e.evt = 'Nouveau dans la liste';
    }
    for (const p of removed) c.mouvements.push({type: 'retrait', date, fichier, nom: (p.nom || '').toUpperCase(), prenom: p.prenom || '', asm: p.assemblee || ''});
    return c.code;
  }
  // Fonctions changées dans l'annuaire : notées aussi dans le cycle le plus récent de l'étude des assemblées
  function setFonctions(list) {
    const c = sortedCycles().at(-1); if (!c) return null;
    for (const {p, v} of list) { const e = suivi(c)[p.id] ??= {...entry(c, p)}; delete e.$new; e.fct = v || ''; e.fctAt = Date.now(); }
    api.save(); return c.code;
  }
  const dernierCycle = () => sortedCycles().at(-1)?.code || null;
  // nombre de proclamateurs d'après l'étude des proclamateurs du cycle le plus récent qui en a une (S-21 validées, sinon la liste)
  function proclEtude(asm) {
    const S = store(), k = S.assemblees.find(a => api.norm(a).replace(/\bsaint\b/g, 'st').replace(/\s+/g, '') === api.norm(asm).replace(/\bsaint\b/g, 'st').replace(/\s+/g, '')) || asm;
    for (const c of sortedCycles().reverse()) { const pc = proclCount(c, k); if (pc.liste) return {...pc, cycle: c.code}; }
    return null;
  }
  return {mount, syncS13, cycleDe, cyclePeriode, IND, importFlow, parseCell, noteListChanges, setFonctions, dernierCycle, proclEtude};
})();

App.registerSkill({
  id: 'circonscription', name: 'Circonscription', icon: '📊', order: 12, version: '1.0',
  description: 'Analyse par cycle, comparaisons, graphiques, fiches d’assemblée et préparation des visites.',
  mount: (el, api, rest) => App.circo.mount(el, api, rest)
});
