'use strict';
/* École pour le service de pionnier (ESP) : une à trois classes par an (50 élèves au plus par classe), deux formateurs par classe.
   Liste des élèves importée de la feuille d'attributions (PDF) ou d'un classeur Excel ; répartition par assemblée, modifiable à la main ;
   invitation PDF par élève (salle du Royaume, dates, formateurs) avec un lien et un QR code vers un formulaire (esp.html) dont les
   réponses reviennent par mail : rien n'est stocké en ligne. Le code ne contient aucune donnée personnelle : tout vient des imports. */
App.fields.register('esp', 'École des pionniers', [
  {key: 'esp_annee', label: 'Année de l’école'}, {key: 'esp_classe', label: 'Classe'}, {key: 'esp_dates', label: 'Dates (du … au …)'},
  {key: 'esp_debut', label: 'Premier jour'}, {key: 'esp_fin', label: 'Dernier jour'}, {key: 'esp_lieu', label: 'Lieu (« salle du Royaume de … »)'},
  {key: 'esp_salle', label: 'Salle du Royaume'}, {key: 'esp_adresse', label: 'Adresse de la salle'}, {key: 'esp_tel', label: 'Téléphone de la salle'},
  {key: 'esp_formateurs', label: 'Formateurs de la classe'}, {key: 'esp_limite', label: 'Date limite de réponse'}, {key: 'esp_lien', label: 'Lien du formulaire'},
  {key: 'esp_qr', label: 'QR code du formulaire'}, {key: 'esp_frere_soeur', label: 'Frère / Sœur'}, {key: 'esp_cher', label: 'Cher / Chère'},
  {key: 'esp_dates_court', label: 'Dates courtes (du 10 au 15 août 2026)'}, {key: 'esp_formateurs_ab', label: 'Formateurs (formateur A – formateur B)'},
  {key: 'esp_adresse_ligne', label: 'Adresse sur une ligne (rue - CP VILLE)'}, {key: 'esp_assemblee_maj', label: 'Assemblée (en capitales)'},
  {key: 'esp_invite', label: 'invité / invitée'}, {key: 'esp_pionnier', label: 'pionnier / pionnière'}, {key: 'esp_circo', label: 'Circonscription'}
], ({esp}) => esp ? App.esp.values(esp.E, esp.p) : {});

App.esp = (() => {
  const api = App.api, MAX = 50;
  const store = () => api.moduleData('esp', {ecoles: []});
  const N = s => api.norm(String(s || '')).replace(/[«»"“”'’.:,;!?()]/g, ' ').replace(/\bsaint\b/g, 'st').replace(/\s+/g, ' ').trim();
  const isoFr = s => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  const dt = s => new Date(s + 'T12:00');
  const longDate = s => s ? dt(s).toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) : '';
  const court = s => s ? dt(s).toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit', year: 'numeric'}) : '';
  function datesTxt(a, b) {
    if (!a) return ''; if (!b || b === a) return 'le ' + longDate(a);
    const A = dt(a), B = dt(b), wd = d => d.toLocaleDateString('fr-FR', {weekday: 'long'}), mo = d => d.toLocaleDateString('fr-FR', {month: 'long'}), j = d => d.getDate() === 1 ? '1er' : d.getDate();
    if (A.getFullYear() !== B.getFullYear()) return `du ${longDate(a)} au ${longDate(b)}`;
    return A.getMonth() === B.getMonth() ? `du ${wd(A)} ${j(A)} au ${wd(B)} ${j(B)} ${mo(B)} ${B.getFullYear()}` : `du ${wd(A)} ${j(A)} ${mo(A)} au ${wd(B)} ${j(B)} ${mo(B)} ${B.getFullYear()}`;
  }
  const PETITS = /^(de|du|des|la|le|les|sur|sous|en|et|aux?|d|l)$/;
  function datesCourt(a, b) {
    if (!a) return ''; const A = dt(a), B = dt(b || a), j = d => d.getDate() === 1 ? '1er' : d.getDate(), mo = d => d.toLocaleDateString('fr-FR', {month: 'long'});
    if (!b || a === b) return `le ${j(A)} ${mo(A)} ${A.getFullYear()}`;
    return A.getMonth() === B.getMonth() && A.getFullYear() === B.getFullYear() ? `du ${j(A)} au ${j(B)} ${mo(B)} ${B.getFullYear()}` : `du ${j(A)} ${mo(A)} au ${j(B)} ${mo(B)} ${B.getFullYear()}`;
  }
  const title = s => String(s || '').toLowerCase().replace(/(^|[\s\-'’])(\p{L}+)/gu, (m, a, w, i) => a + (i && PETITS.test(w) ? w : w[0].toUpperCase() + w.slice(1)));
  const nomOf = p => [p.prenom, (p.nom || '').toUpperCase()].filter(Boolean).join(' ');
  const soeur = p => /^(mme|mlle|melle|s(œ|oe)ur|s)\b/i.test(p.civ || '');
  const lieuTxt = C => !C?.salle ? '' : /salle/i.test(C.salle) ? C.salle : `salle du Royaume de ${title(C.salle)}`;
  const classeOf = (E, p) => E.classes.find(c => c.id === p.classe);
  const actifs = E => E.eleves.filter(p => !p.exclu);
  const libC = C => C.code || 'Classe';
  const formateursTxt = C => (C?.formateurs || []).map(f => String(f).replace(/\s*\([^)]*\)\s*$/, '').trim()).filter(Boolean).join(' et ');
  const person = p => api.data.persons.find(x => N(`${x.prenom} ${x.nom}`) === N(`${p.prenom} ${p.nom}`));
  const tel = p => p.tel || person(p)?.telephone || '';
  const mail = p => p.mail || person(p)?.email || '';
  // nom d'assemblée de l'élève écrit comme dans l'application (annuaire), sinon tel que dans la liste
  function asmCanon(s) {
    s = String(s || '').trim(); if (!s || s.length <= 3) return s;
    const L = [...new Set(api.data.persons.map(p => p.assemblee).filter(Boolean))];
    return L.find(a => N(a) === N(s)) || L.find(a => N(a).replace(/ /g, '') === N(s).replace(/ /g, '')) || title(s);
  }
  // nom écrit « Prénom NOM » (le nom de famille en capitales)
  function splitNom(t) {
    const w = String(t || '').trim().split(/\s+/); let civ = '';
    if (/^(mme|mlle|melle|m\.?|mr)$/i.test(w[0] || '')) civ = w.shift();
    const up = x => x === x.toUpperCase() && /\p{Lu}/u.test(x);
    let k = w.length; while (k > 1 && up(w[k - 1])) k--;
    if (k === w.length) k = w.length - 1;
    return {civ: /^m\.?$|^mr$/i.test(civ) ? 'M.' : civ ? 'Mme' : '', prenom: w.slice(0, k).join(' '), nom: w.slice(k).join(' ').toUpperCase()};
  }
  const sameNom = (a, b) => N(`${a.prenom} ${a.nom}`) === N(`${b.prenom} ${b.nom}`) || N(`${a.nom} ${a.prenom}`) === N(`${b.prenom} ${b.nom}`);
  const estFormateur = (E, p) => E.classes.some(C => (C.formateurs || []).some(f => { const s = splitNom(String(f).replace(/\s*\([^)]*\)\s*$/, '')); return s.nom && sameNom(s, p); }));

  /* ---------- Feuille d'attributions (PDF) : classes et élèves ---------- */
  async function parsePdf(file) {
    const doc = await App.files.openPdf(file), lines = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const tc = await (await doc.getPage(n)).getTextContent();
      const its = tc.items.filter(i => i.str && i.str.trim()).map(i => ({s: i.str, x: i.transform[4], y: i.transform[5], w: i.width})).sort((a, b) => b.y - a.y || a.x - b.x);
      for (const it of its) { let L = lines.find(l => l.page === n && Math.abs(l.y - it.y) < 2.5); if (!L) lines.push(L = {page: n, y: it.y, items: []}); L.items.push(it); }
    }
    lines.sort((a, b) => a.page - b.page || b.y - a.y);
    for (const L of lines) {
      L.items.sort((a, b) => a.x - b.x); const cells = [];
      for (const it of L.items) { const c = cells.at(-1); if (c && it.x - c.x2 < 7) { c.s += (it.x - c.x2 > 1 ? ' ' : '') + it.s; c.x2 = it.x + it.w; } else cells.push({s: it.s, x: it.x, x2: it.x + it.w}); }
      L.cells = cells.map(c => ({...c, s: c.s.replace(/\s+/g, ' ').trim()})).filter(c => c.s); L.t = L.cells.map(c => c.s).join(' ');
    }
    const classes = [], eleves = []; let C = null, zone = '', nameX = null, asmX = null, annee = '';
    const ENTETE = /feuilles? d.attributions|^circonscription\s*:|nombre d.él[eè]ves|num[ée]ro d.i|dentificatio|^pionnier\b|assembl[ée]e locale|date de bapt|page\s*\d+\s*de\s*\d+/i;
    for (const L of lines) {
      const t = L.t;
      if (!annee) { const m = /^(\d{4})\s*-\s*Feuilles?/i.exec(t); if (m) annee = m[1]; }
      const kv = /^(Classe|Dates|Langue|Lieu|Formateur|Formatrice)\s*:\s*(.*)$/i.exec(t);
      if (kv) {
        const k = kv[1].toLowerCase(), v = kv[2].trim();
        if (k === 'classe') { C = {code: v, debut: '', fin: '', salle: '', adresse: [], tel: '', formateurs: []}; classes.push(C); zone = ''; }
        else if (!C) continue;
        else if (k === 'dates') { const d = [...v.matchAll(/\d{1,2}\/\d{1,2}\/\d{4}/g)].map(m => isoFr(m[0])); C.debut = d[0] || ''; C.fin = d[1] || d[0] || ''; }
        else if (k === 'lieu') { C.salle = v; zone = 'adresse'; }
        else if (k.startsWith('format')) { C.formateurs.push(v); zone = ''; }
        continue;
      }
      if (zone === 'adresse' && C) { if (/^\+?[\d\s().-]{9,}$/.test(t)) C.tel = t; else C.adresse.push(t); continue; }
      if (ENTETE.test(t) || /^\d{1,2}\s+\p{L}+\s+\d{4}\s+\d{1,2}:\d{2}/u.test(t.replace(/^\p{L}+\s+/u, ''))) continue;
      const c = L.cells, iNom = c.findIndex(x => /^(Mme|M\.|Mlle|Mr)\s/.test(x.s));
      if (iNom >= 1 && /^\d{4,9}$/.test(c[iNom - 1].s)) {
        nameX = c[iNom].x; const reste = c.slice(iNom + 1), iD = reste.findIndex(x => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(x.s));
        const asmC = (iD >= 0 ? reste.slice(0, iD) : reste); if (asmC[0]) asmX = asmC[0].x;
        const asmT = asmC.map(x => x.s).join(' '), code = (/^\((\d+)\)\s*/.exec(asmT) || [])[1] || '';
        eleves.push({...splitNom(c[iNom].s), ident: c[iNom - 1].s, asmBrut: asmT.replace(/^\(\d+\)\s*/, ''), asmCode: code, bapteme: iD >= 0 ? isoFr(reste[iD].s) : ''});
        continue;
      }
      // nom ou assemblée écrits sur deux lignes
      const last = eleves.at(-1); if (!last) continue;
      for (const x of c) {
        if (nameX !== null && Math.abs(x.x - nameX) < 25) { const s = splitNom(`${last.civ} ${last.prenom} ${last.nom}${/-$/.test(last.nom) ? '' : ' '}${x.s}`); Object.assign(last, {prenom: s.prenom, nom: s.nom}); }
        else if (asmX !== null && Math.abs(x.x - asmX) < 25) last.asmBrut += ' ' + x.s;
      }
    }
    for (const K of classes) {
      // adresse : rue et code postal (le département et le pays sont laissés de côté)
      const iCp = K.adresse.findIndex(a => /^\d{5}\b/.test(a)), keep = K.adresse.filter((a, i) => iCp < 0 || i <= iCp);
      if (iCp >= 0 && /^\d{5}$/.test(keep[iCp])) keep[iCp] += ' ' + title(K.salle);
      K.adresse = keep.map(a => /^\d{5}\s/.test(a) ? a.replace(/^(\d{5})\s+(.*)$/, (m, cp, v) => `${cp} ${title(v)}`) : a).join(', ');
    }
    return {annee, classes, eleves};
  }

  /* ---------- Classeur Excel (F/S, Nom, Prénom, Portable, Mail, Assemblée) ---------- */
  async function parseXlsx(file) {
    const sheets = await App.files.readXlsx(file);
    for (const sh of sheets) {
      // en-tête « Nom » + « Prénom », ou « Nom » seul avec le nom complet (« Alan COLE », liste des élèves de JW Hub)
      const iH = sh.rows.findIndex(r => r.some(c => N(c) === 'nom') && (r.some(c => N(c) === 'prenom') || r.some(c => /^assemb/.test(N(c))))); if (iH < 0) continue;
      const H = sh.rows[iH].map(N), col = (...k) => H.findIndex(h => k.some(x => h === x || h.startsWith(x)));
      const cNom = col('nom'), cPre = col('prenom'), cFS = col('f s', 'fs', 'civilite', 'f/s'), cTel = col('portable', 'telephone', 'tel'), cMail = col('mail', 'email', 'courriel'), cAsm = col('assemblee'), cId = col('numero', 'identifiant', 'n identification');
      const out = [];
      for (const r of sh.rows.slice(iH + 1)) {
        const v = i => i >= 0 ? String(r[i] ?? '').trim() : '';
        if (!v(cNom) && !v(cPre)) continue;
        const fs = v(cFS);
        if (cPre < 0) {   // nom complet dans une seule colonne : le nom de famille est en capitales (« Alan COLE », « Marie-Anne DE LA RUE »)
          const w = v(cNom).split(/\s+/).filter(Boolean), up = x => /\p{L}/u.test(x) && x === x.toUpperCase();
          let i = w.findIndex(up); const debut = i === 0;
          if (debut) { let j = 0; while (j < w.length && up(w[j])) j++; i = j; }   // « COLE Alan »
          if (debut && i === w.length && w.length > 1) { w[0] = w[0].charAt(0) + w[0].slice(1).toLowerCase(); i = 1; }   // tout en capitales (« CLÉMENT CASTEL ») : le premier mot est le prénom
          const toutCap = debut && i === 1 && w.length > 1 && !up(w[0]), nomF = toutCap ? w.slice(1).join(' ') : debut ? w.slice(0, i).join(' ') : i > 0 ? w.slice(i).join(' ') : w.slice(-1).join(' '), pre = toutCap ? w[0] : debut ? w.slice(i).join(' ') : i > 0 ? w.slice(0, i).join(' ') : w.slice(0, -1).join(' ');
          out.push({civ: /^(s|mme|sœur|soeur)/i.test(fs) ? 'Mme' : /^(f|m|fr)/i.test(fs) ? 'M.' : '', prenom: pre, nom: nomF.toUpperCase(), tel: v(cTel), mail: v(cMail), asmBrut: v(cAsm), ident: ''});
          continue;
        }
        out.push({civ: /^(s|mme|sœur|soeur)/i.test(fs) ? 'Mme' : /^(f|m|fr)/i.test(fs) ? 'M.' : '', prenom: v(cPre), nom: v(cNom).toUpperCase(), tel: v(cTel), mail: v(cMail), asmBrut: v(cAsm), ident: cId >= 0 ? v(cId) : ''});
      }
      if (out.length) return out;
    }
    return [];
  }

  /* ---------- Répartition ---------- */
  // Les élèves d'une même assemblée restent ensemble ; une assemblée va de préférence dans la classe que vous lui avez donnée,
  // sinon dans la classe qui se tient dans sa ville ; le reste équilibre les classes. Les élèves déplacés à la main ne bougent pas.
  /* ---------- Géographie : domicile des pionniers (annuaire), salle du Royaume de l'assemblée (fiche Circonscription),
     salle de chaque classe. Les communes sont situées une fois avec geo.api.gouv.fr (seuls le code postal et le nom de la commune
     sont envoyés, jamais un nom ni une rue) ; les coordonnées sont gardées dans l'application. ---------- */
  const NV = s => N(s).replace(/\b(cedex|france)\b.*$/, '').trim();
  const stem = s => N(s).split(' ').map(w => w.replace(/s$/, '')).join(' ');
  const cpVille = txt => { const m = /\b(\d{5})\s+([^\n,]+)/.exec(String(txt || '')); return m ? {cp: m[1], ville: m[2].trim()} : null; };
  const geoCache = () => (store().geo ??= {});
  const gKey = l => `${l.cp || ''}|${NV(l.ville)}`;
  const coord = l => l ? geoCache()[gKey(l)] || null : null;
  function ficheAsm(asm) {
    const F = api.data.modules.circonscription?.fiches || {}, k = Object.keys(F).find(x => N(x) === N(asm)) || Object.keys(F).find(x => stem(x) === stem(asm));
    return k ? F[k] : null;
  }
  const lieuSalleAsm = asm => cpVille(ficheAsm(asm)?.sdr);
  const lieuDomicile = p => { const x = person(p); return x && (x.cp || x.ville) ? {cp: (/\d{5}/.exec(x.cp || '') || [''])[0], ville: x.ville || ''} : null; };
  const lieuEleve = p => { const d = lieuDomicile(p); if (d && coord(d)) return {...d, src: 'domicile'}; const s = lieuSalleAsm(p.asm); return s ? {...s, src: 'salle'} : d ? {...d, src: 'domicile'} : null; };
  const lieuClasse = C => cpVille(C?.adresse) || (C?.salle ? {cp: '', ville: C.salle} : null);
  const km = (a, b) => { if (!a || !b) return null; const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r, h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  // communes à situer pour une école
  function aSituer(E) {
    const L = [...E.classes.map(lieuClasse), ...actifs(E).flatMap(p => [lieuDomicile(p), lieuSalleAsm(p.asm)])].filter(l => l && (l.cp || l.ville));
    const seen = new Set(); return L.filter(l => { const k = gKey(l); if (seen.has(k) || k in geoCache()) return false; seen.add(k); return true; });
  }
  async function situer(E, onStep) {
    const G = geoCache(), L = aSituer(E); let ok = 0;
    for (const [i, l] of L.entries()) {
      onStep?.(i + 1, L.length);
      const url = l.cp ? `https://geo.api.gouv.fr/communes?codePostal=${l.cp}&fields=nom,centre&format=json`
        : `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(l.ville)}&fields=nom,centre&boost=population&limit=5&format=json`;
      const r = await fetch(url); if (!r.ok) throw new Error(`service des communes indisponible (${r.status})`);
      const R = (await r.json()).filter(c => c.centre?.coordinates), v = NV(l.ville);
      const c = R.find(c => NV(c.nom) === v) || R.find(c => v && (v.startsWith(NV(c.nom)) || NV(c.nom).startsWith(v))) || (l.cp ? R[0] : null);
      G[gKey(l)] = c ? [+c.centre.coordinates[1].toFixed(4), +c.centre.coordinates[0].toFixed(4)] : null; if (c) ok++;
    }
    return {ok, n: L.length};
  }
  // position d'un groupe d'élèves : moyenne de leurs positions connues
  const centre = ps => { const P = ps.map(p => coord(lieuEleve(p))).filter(Boolean); return P.length ? [P.reduce((t, x) => t + x[0], 0) / P.length, P.reduce((t, x) => t + x[1], 0) / P.length] : null; };
  const geoPret = E => E.classes.length > 1 && E.classes.every(C => coord(lieuClasse(C))) && actifs(E).some(p => coord(lieuEleve(p)));

  /* ---------- Répartition ---------- */
  // Les élèves d'une même assemblée restent ensemble. Une classe choisie pour une assemblée est toujours respectée ; les élèves déplacés
  // à la main ne bougent pas. Communes situées : chaque assemblée va dans la classe la plus proche de ses pionniers (domicile, sinon salle
  // de l'assemblée), dans la limite de l'effectif (50, ou classes équilibrées si demandé) ; en commençant par les assemblées pour qui
  // le choix compte le plus. Sinon : assemblées d'une même ville ensemble, classe de leur ville, puis classe la moins remplie.
  function repartirBase(E) {
    const C = E.classes, L = actifs(E); if (!C.length) return 0;
    const geo = geoPret(E), max = Number(E.max) || MAX, load = Object.fromEntries(C.map(c => [c.id, 0])), groups = new Map();
    const cap = E.equilibre ? Math.min(max, Math.ceil(L.length / C.length * 1.1)) : max;
    const mot = a => N(a).split(' ')[0], nbMot = {}; for (const a of new Set(L.map(p => p.asm || '—'))) nbMot[mot(a)] = (nbMot[mot(a)] || 0) + 1;
    const cle = a => (E.prefs || {})[a] || geo ? a : nbMot[mot(a)] > 1 ? '§' + mot(a) : a;
    for (const p of L) { if (p.fixe && load[p.classe] !== undefined) { load[p.classe]++; continue; } const k = cle(p.asm || '—'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    const put = (ps, id) => { for (const p of ps) p.classe = id; load[id] += ps.length; };
    const moinsPlein = () => C.map(c => c.id).sort((a, b) => load[a] - load[b]);
    const rest = [];
    for (const [k, ps] of groups) { const id = (E.prefs || {})[k]; if (id && load[id] !== undefined) put(ps, id); else rest.push({k, ps}); }
    if (geo) {
      const pos = Object.fromEntries(C.map(c => [c.id, coord(lieuClasse(c))]));
      for (const g of rest) { g.c = centre(g.ps); g.d = C.map(c => ({id: c.id, d: g.c ? km(g.c, pos[c.id]) : null})).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9)); g.regret = g.c && g.d[1] ? g.d[1].d - g.d[0].d : -1; }
      rest.sort((a, b) => b.regret - a.regret || b.ps.length - a.ps.length);
      for (const g of rest) { const fit = g.c ? g.d.find(x => load[x.id] + g.ps.length <= cap) : null;
        if (fit) put(g.ps, fit.id); else { const f2 = moinsPlein().find(id => load[id] + g.ps.length <= max); if (f2) put(g.ps, f2); else for (const p of g.ps) put([p], moinsPlein()[0]); } }
      return L.length;
    }
    const home = k => { const v = k.startsWith('§') ? k.slice(1) : N(k), c = C.find(c => c.salle && (v === N(c.salle) || v.startsWith(N(c.salle) + ' ') || N(c.salle).startsWith(v + ' '))); return c ? c.id : null; };
    const reste2 = [];
    for (const g of rest) { const h = home(g.k); if (h && load[h] + g.ps.length <= cap) put(g.ps, h); else reste2.push(g.ps); }
    reste2.sort((a, b) => b.length - a.length);
    for (const ps of reste2) { const fit = moinsPlein().find(id => load[id] + ps.length <= cap); if (fit) put(ps, fit); else for (const p of ps) put([p], moinsPlein()[0]); }
    return L.length;
  }
  /* Anciens et assistants pionniers répartis entre les classes : tant qu'une classe en a 2 de plus qu'une autre, un frère
     (avec son épouse : même nom, même assemblée) passe dans la classe qui en a le moins — celui dont le trajet s'allonge le moins.
     Les élèves placés à la main et les assemblées dont vous avez choisi la classe ne bougent pas. */
  const fonction = p => soeur(p) ? '' : p.fonction !== undefined ? p.fonction : (person(p)?.fonction || '');
  function equilibrerFonctions(E) {
    const C = E.classes, L = actifs(E); if (C.length < 2) return 0;
    const max = Number(E.max) || MAX, cap = E.equilibre ? Math.min(max, Math.ceil(L.length / C.length * 1.1)) : max;
    let moves = 0;
    for (const f of ['Ancien', 'Assistant']) for (let it = 0; it < 60; it++) {
      const nb = id => L.filter(p => p.classe === id && fonction(p) === f).length, load = id => L.filter(p => p.classe === id).length;
      const ids = C.map(c => c.id).sort((a, b) => nb(b) - nb(a)), hi = ids[0], lo = ids.at(-1);
      if (nb(hi) - nb(lo) <= 1) break;
      const cands = L.filter(p => p.classe === hi && fonction(p) === f && !p.fixe && !(E.prefs || {})[p.asm]).map(p => {
        const unit = L.filter(x => x.classe === hi && !x.fixe && (x === p || (x.asm === p.asm && N(x.nom) === N(p.nom) && soeur(x))));
        const posL = coord(lieuClasse(C.find(c => c.id === lo))), posH = coord(lieuClasse(C.find(c => c.id === hi)));
        const cout = unit.reduce((t, x) => { const q = coord(lieuEleve(x)); return t + (q && posL && posH ? km(q, posL) - km(q, posH) : 0); }, 0);
        return {unit, cout};
      });
      const ok = cands.filter(c => load(lo) + c.unit.length <= cap).sort((a, b) => a.cout - b.cout || a.unit.length - b.unit.length);
      if (ok.length) { for (const x of ok[0].unit) x.classe = lo; moves++; continue; }
      // classe complète : échange avec un élève (ou un couple) sans fonction de l'autre classe
      const posL = coord(lieuClasse(C.find(c => c.id === lo))), posH = coord(lieuClasse(C.find(c => c.id === hi)));
      const dk = (x, from, to) => { const q = coord(lieuEleve(x)); return q && from && to ? km(q, to) - km(q, from) : 0; };
      const vus = new Set(), autres = [];
      for (const p of L.filter(p => p.classe === lo && !p.fixe && !(E.prefs || {})[p.asm])) {
        if (vus.has(p.id)) continue;
        const unit = L.filter(x => x.classe === lo && !x.fixe && x.asm === p.asm && N(x.nom) === N(p.nom)); unit.forEach(x => vus.add(x.id));
        if (unit.some(x => fonction(x))) continue;
        autres.push({unit, cout: unit.reduce((t, x) => t + dk(x, posL, posH), 0)});
      }
      let best = null;
      for (const c of cands) for (const u of autres) {
        if (load(lo) - u.unit.length + c.unit.length > cap || load(hi) - c.unit.length + u.unit.length > cap) continue;
        const t = c.cout + u.cout; if (!best || t < best.t) best = {c, u, t};
      }
      if (!best) break;
      for (const x of best.c.unit) x.classe = lo; for (const x of best.u.unit) x.classe = hi; moves++;
    }
    return moves;
  }
  function repartir(E) { const n = repartirBase(E); if (E.fonctions !== false) equilibrerFonctions(E); return n; }
  // distance d'un élève à sa classe (km, à vol d'oiseau)
  const kmEleve = (E, p) => { const C = classeOf(E, p); return C ? km(coord(lieuEleve(p)), coord(lieuClasse(C))) : null; };

  /* ---------- Lien du formulaire et QR code ---------- */
  const ymd = s => String(s || '').replace(/-/g, '');
  // mêmes choix que le formulaire en ligne (esp.html)
  const CHOIX = {presence: ['Oui, je serai présent(e)', 'Non, je ne pourrai pas être présent(e)'], manuel: ['Version papier', 'Version électronique', 'Les deux'],
    repas: ['Je prendrai le repas sur place', 'J’apporterai mon repas'], hebergement: ['Je n’ai pas besoin d’hébergement', 'J’aurais besoin d’un hébergement'],
    transport: ['Je viens par mes propres moyens', 'Je peux proposer des places en covoiturage', 'Je cherche une place en covoiturage']};
  const QUESTIONS = {m: 'Manuel (papier / électronique)', r: 'Repas de midi', g: 'Contraintes pour les repas', h: 'Hébergement', c: 'Transport / covoiturage'};
  const reponseMail = E => E.mail || api.data.settings.profil?.email || '';
  function formBase() { try { return new URL('esp.html', document.baseURI).href.replace(/[?#].*$/, ''); } catch (e) { return ''; } }
  function lien(E, p) {
    if (E.lienMode === 'perso') return (E.lienPerso || '').trim();
    const C = classeOf(E, p) || {}, q = new URLSearchParams();
    if (E.lienMode === 'sheet') q.set('w', (E.webApp || '').trim() || 'apercu');
    q.set('r', p.ident || p.id); q.set('n', nomOf(p));
    q.set('e', `École des pionniers ${E.annee || ''}`.trim()); if (C.code) q.set('c', C.code);
    if (C.debut) q.set('d', ymd(C.debut)); if (C.fin) q.set('f', ymd(C.fin));
    if (C.salle) q.set('s', title(lieuTxt(C)).replace(/^Salle Du Royaume De/, 'Salle du Royaume de')); if (C.adresse) q.set('a', C.adresse);
    if (E.limite) q.set('l', ymd(E.limite));
    if (E.lienMode !== 'sheet' && reponseMail(E)) q.set('m', reponseMail(E));
    q.set('q', E.questions ?? 'mrghc'); if (E.lienMode === 'sheet' && E.onglet) q.set('t', E.onglet);
    return `${formBase()}#${q.toString()}`;
  }

  /* ---------- Lettre d'invitation ---------- */
  const NEUTRE = '<p style="text-align:right">{{exp_entete}}</p><p style="text-align:right">Le {{date_jour}}</p><p>Objet : École pour le service de pionnier {{esp_annee}} — classe {{esp_classe}}</p>'
    + '<p>À : {{esp_frere_soeur}} {{prenom}} {{nom}}</p><p>Assemblée : {{assemblee}}</p><p><br></p><p>{{esp_cher}} {{prenom}},</p>'
    + '<p>J’ai le plaisir de t’informer que tu es {{esp_invite}} à suivre les cours de l’École pour le service de pionnier, {{esp_dates}}.</p>'
    + '<p>• Lieu : {{esp_lieu}}, {{esp_adresse}}</p><p>• Formateurs : {{esp_formateurs}}</p>'
    + '<p>Merci de confirmer ta présence et de donner les informations utiles à l’organisation des cours, avant le {{esp_limite}}, avec le formulaire accessible par ce lien ou ce QR code :</p>'
    + '<p>{{esp_lien}}</p><p>{{esp_qr}}</p><p><br></p><p>Ton frère dans la foi,</p><p>{{exp_prenom}} {{exp_nom}}</p>';
  const modele = E => E.lettre || NEUTRE;
  function values(E, p) {
    const C = p ? classeOf(E, p) : E.classes[0], s = p ? soeur(p) : false;
    return {esp_annee: E.annee || '', esp_classe: C ? libC(C) : '', esp_dates: C ? datesTxt(C.debut, C.fin) : '', esp_debut: C ? longDate(C.debut) : '', esp_fin: C ? longDate(C.fin) : '',
      esp_lieu: lieuTxt(C), esp_salle: C?.salle ? title(C.salle) : '', esp_adresse: C?.adresse || '', esp_tel: C?.tel || '', esp_formateurs: formateursTxt(C),
      esp_limite: longDate(E.limite), esp_dates_court: C ? datesCourt(C.debut, C.fin) : '',
      esp_formateurs_ab: (C?.formateurs || []).map(f => String(f).replace(/\s*\([^)]*\)\s*$/, '').trim()).filter(Boolean).map((f, i) => `${f} (formateur ${'AB'[i] || i + 1})`).join(' – '),
      esp_adresse_ligne: String(C?.adresse || '').replace(/,\s*/g, ' - ').replace(/(\d{5})\s+(.+)$/, (m, cp, v) => `${cp} ${v.toUpperCase()}`), esp_assemblee_maj: p ? String(p.asm || '').toUpperCase() : '', esp_lien: p ? lien(E, p) : '', esp_qr: '', esp_frere_soeur: s ? 'Sœur' : 'Frère', esp_cher: s ? 'Chère' : 'Cher', esp_invite: s ? 'invitée' : 'invité', esp_pionnier: s ? 'pionnière' : 'pionnier', esp_circo: App.circoNom ? App.circoNom() : ''};
  }
  const para = k => new RegExp(`<p([^>]*)>((?:(?!</p>)[\\s\\S])*?)\\{\\{\\s*${k}\\s*\\}\\}((?:(?!</p>)[\\s\\S])*?)</p>`, 'g');
  async function lettreBytes(E, p) {
    const X = App.reunionPP, url = lien(E, p);
    // modèle repris d'un PDF : sa mise en page est gardée telle quelle (pas de présentation appliquée)
    const exacte = E.lettreExacte && E.lettre;
    let src = exacte ? E.lettre : X.styleLetter(modele(E).replace(/<!--mf1-->/, '').replace(/ ?<img src="data:image[^>]+>/, ''), E.presentation || 'sobre');
    // signature seule, en grand, à la place du nom tapé sous « Ton frère dans la foi » (le nom figure déjà dans la signature)
    if (exacte) { const sig = X.signature(); if (sig) src = src.replace(/<p([^>]*)>((?:(?!<\/p>)[\s\S])*?)<!--sig-->((?:(?!<\/p>)[\s\S])*?)<\/p>/, `<p$1><img src="${sig}" style="width:${Number(E.sigTaille) || 270}pt"></p>`); else src = src.replace('<!--sig-->', ''); }
    if (!url) src = src.replace(para('esp_qr'), '').replace(para('esp_lien'), '');
    else {
      if (!exacte) src = src.replace(para('esp_lien'), (m, at, a, b) => `<p${at}>${a}<a href="{{esp_lien}}"><span style="font-size:8pt;color:#1f4e79">{{esp_lien}}</span></a>${b}</p>`);
      else if (!/href="\{\{esp_lien\}\}"/.test(src)) src = src.replace(/(<span[^>]*>)?\{\{esp_lien\}\}(<\/span>)?/, m => `<a href="{{esp_lien}}">${m}</a>`);   // modèles importés plus tôt
      let qr = ''; try { qr = App.qr.png(url, {module: 6, marge: 2, niveau: 'L'}); } catch (e) { console.warn(e); }
      src = src.replace(para('esp_qr'), qr ? `<p style="text-align:${exacte ? 'left' : 'center'}"><img src="${qr}" style="width:${exacte ? 105 : 100}pt"></p>` : '');
    }
    const prs = person(p) || {}, vals = App.fields.values({person: {...prs, prenom: p.prenom, nom: p.nom, assemblee: p.asm, civilite: soeur(p) ? 'Sœur' : 'Frère'}, esp: {E, p}});
    let bytes = await X.onePage(App.pdf.merge(src, vals), `École des pionniers — ${nomOf(p)}`);
    // toujours trop long : lignes vides retirées et QR code un peu plus petit
    if ((await window.PDFLib.PDFDocument.load(bytes)).getPageCount() > 1)
      bytes = await X.onePage(App.pdf.merge(src.replace(/<p[^>]*><br><\/p>/g, '').replace(/width:100pt/, 'width:80pt'), vals), `École des pionniers — ${nomOf(p)}`);
    return bytes;
  }
  const lettreNom = (E, p) => App.pdf.fileName(`ESP ${E.annee || ''} - ${(classeOf(E, p) || {}).code || 'sans classe'} - ${p.asm || ''} - ${p.nom} ${p.prenom}`) + '.pdf';
  /* Lettre d'invitation en PDF (par exemple exportée d'Excel) : la mise en page est reprise telle quelle — position des lignes,
     tailles, gras et italique, puces, retraits, encadré de confirmation, lien et QR code à côté de la formule de fin —
     et les informations propres à un élève ou à une classe deviennent des champs. */
  async function pdfToLettre(file) {
    const doc = await App.files.openPdf(file), page = await doc.getPage(1);
    await page.getOperatorList();
    const tc = await page.getTextContent(), {width: PW, height: PH} = page.getViewport({scale: 1});
    const fontOf = n => { try { return page.commonObjs.get(n)?.name || ''; } catch (e) { return ''; } };
    const its = tc.items.filter(i => i.str !== undefined && i.str !== '').map(i => { const f = fontOf(i.fontName);
      return {t: i.str, x: i.transform[4], y: i.transform[5], sz: Math.round(Math.hypot(i.transform[0], i.transform[1]) * 2) / 2, w: i.width, b: /bold|black|heavy|semibold/i.test(f), i: /italic|oblique/i.test(f), puce: /^[⚫●•▪]️?$/.test(i.str.trim())}; });
    const puces = its.filter(i => i.puce), mots = its.filter(i => !i.puce);
    // lignes
    const lines = [];
    for (const it of mots.sort((a, b) => b.y - a.y || a.x - b.x)) { let L = lines.find(l => Math.abs(l.y - it.y) < 2.5); if (!L) lines.push(L = {y: it.y, it: []}); L.it.push(it); }
    lines.sort((a, b) => b.y - a.y);
    for (const L of lines) {
      L.it.sort((a, b) => a.x - b.x); L.runs = [];
      for (const it of L.it) { const r = L.runs.at(-1), gap = r ? it.x - r.x2 : 0, sp = r && gap > it.sz * .15 && !/\s$/.test(r.t) && !/^\s/.test(it.t) ? ' ' : '';
        if (r && r.b === it.b && r.i === it.i && r.sz === it.sz) { r.t += sp + it.t; r.x2 = it.x + it.w; } else { if (r && sp) r.t += ' '; L.runs.push({t: it.t, b: it.b, i: it.i, sz: it.sz, x2: it.x + it.w}); } }
      L.runs = L.runs.reduce((acc, r) => { if (!r.t.trim()) { if (acc.length) acc.at(-1).t += ' '; } else acc.push(r); return acc; }, []);
      if (L.runs[0]) L.runs[0].t = L.runs[0].t.replace(/^\s+/, '');
      L.x0 = L.it.find(i => i.t.trim())?.x ?? L.it[0].x; L.x1 = Math.max(...L.it.map(i => i.x + i.w)); L.sz = Math.max(...L.it.map(i => i.sz));
      L.txt = L.runs.map(r => r.t).join('').replace(/\s+/g, ' ').trim();
      L.puce = puces.some(b => b.x < L.x0 && b.x > L.x0 - 25 && L.y - b.y >= -4.5 && L.y - b.y < 6);
    }
    const G = Math.min(...lines.map(l => l.x0)), D = Math.max(...lines.map(l => l.x1)), xPuce = Math.min(...lines.filter(l => l.puce).map(l => l.x0), 1e9);
    // paragraphes
    const paras = [];
    for (const L of lines.filter(l => l.txt)) {
      const P = paras.at(-1), prev = P?.lines.at(-1);
      const suite = P && !L.puce && prev.y - L.y < L.sz * 1.55 && prev.x1 > D - 60 && Math.abs(L.x0 - P.lines[0].x0) < 8 + (P.puce ? 0 : 70);
      if (suite) P.lines.push(L); else paras.push({lines: [L], puce: L.puce});
    }
    const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const runHtml = (r, sz) => { let h = esc(r.t); if (r.b) h = `<b>${h}</b>`; if (r.i) h = `<i>${h}</i>`; return r.sz && Math.abs(r.sz - sz) > .4 ? `<span style="font-size:${r.sz}pt">${h}</span>` : h; };
    const txtOf = P => P.lines.map(l => l.txt).join(' ').replace(/- /g, '-');
    let prevY = PH - 36, iLieu = -1, iBox = -1, iLien = -1, iFoi = -1;
    const out = paras.map((P, k) => {
      const L0 = P.lines[0], sz = L0.sz, t = txtOf(P), runs = P.lines.flatMap((l, j) => j ? [...(/-$/.test(P.lines[j - 1].txt) ? [] : [{t: ' '}]), ...l.runs] : l.runs);
      const mt = Math.max(0, (prevY - L0.y) - sz * 1.17 * (k ? 1 : 0)); prevY = P.lines.at(-1).y;
      const ind = Math.max(0, L0.x0 - G), st = [];
      let align = 'left';
      if (P.lines.length === 1 && L0.x1 > D - 4 && L0.x0 > PW / 2) align = 'right';
      else if (P.lines.length === 1 && !P.puce && xPuce < 1e9 && Math.abs((L0.x0 + L0.x1) / 2 - (xPuce + D) / 2) < 12 && L0.x0 > xPuce + 20) align = 'center';
      else if (P.lines.length > 1 && P.lines.slice(0, -1).every(l => l.x1 > D - 30)) align = 'justify';
      if (align === 'right') st.push('text-align:right'); else if (align === 'center') st.push(`text-align:center;margin-left:${(xPuce - G).toFixed(0)}pt`);
      else { if (align === 'justify') st.push('text-align:justify'); if (ind > 3) st.push(`margin-left:${(P.puce ? ind - 18 + 18 : ind).toFixed(0)}pt`); }
      if (mt > 2) st.push(`margin-top:${mt.toFixed(1)}pt`);
      if (Math.abs(sz - 11) > .4) st.push(`font-size:${sz}pt`);
      let html = runs.map(r => r.t === ' ' ? ' ' : runHtml(r, sz)).join('');
      // champs
      if (k === 0 && align === 'right') st.push('border-bottom:1px solid #000;font-weight:bold');
      if (/^Le\s+(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)?\s*\d/i.test(t)) html = 'Le {{date_jour_complet}}';
      if (/^Objet\s*:/i.test(t)) { html = html.replace(/(du|le)\s+\d{1,2}(er)?\s+(?:[a-zéû]+\s+)?(?:au\s+\d{1,2}(er)?\s+)?[a-zéû]+\s+\d{4}/i, '{{esp_dates_court}}'); st.push('color:#c00000'); }
      if (/^(A|À)\s*:\s*(Frère|Sœur|Soeur|F\.|S\.)\s/i.test(t)) html = `<b>${esc(t.match(/^(A|À)/)[0])} : {{esp_frere_soeur}} {{prenom}} {{nom}}</b>`;
      if (/^Assembl[ée]e\s*:/i.test(t)) html = '<b>Assemblée : {{esp_assemblee_maj}}</b>';
      if (/^Formateurs?\s*:/i.test(t)) html = html.replace(/(Formateurs?\s*:(?:<\/[bi]>)*\s*)([\s\S]*)$/i, (m, a, rest) => `${a}${/<b>/.test(rest) ? '<b>' : ''}${/<i>/.test(rest) ? '<i>' : ''}{{esp_formateurs_ab}}${/<i>/.test(rest) ? '</i>' : ''}${/<b>/.test(rest) ? '</b>' : ''}`);
      if (/^Les cours auront lieu/i.test(t)) { iLieu = k; html = /<b>[^<]*salle[^<]*<\/b>/i.test(html) ? html.replace(/<b>[^<]*salle[^<]*?(\s*)<\/b>/i, (m, sp) => `<b>{{esp_lieu}}</b>${sp ? ' ' : ''}`) : html.replace(/(dans la\s+)[^:]+/i, '$1{{esp_lieu}} '); }
      else if (iLieu === k - 1 && /\b\d{5}\b/.test(t)) html = '{{esp_adresse_ligne}}';
      if (/^Je te remercie de me confirmer/i.test(t)) { iBox = k; st.push('background-color:#dbe5f1;border:1px solid #000;text-align:justify'); html = html.replace(/(<b>)?[\w.+-]+@[\w-]+\.[\w.]*[\w](\s*)(<\/b>)?/, (m, a, sp) => `<span style="color:#c00000"><b>{{exp_email}}</b></span>${sp ? ' ' : ''}`); }
      if (/^https?:\/\//.test(t)) { iLien = k; html = '<a href="{{esp_lien}}"><span style="color:#1f5fbf;text-decoration:underline;font-size:8pt">{{esp_lien}}</span></a>'; }
      if (/^(Ton frère|Ta sœur) dans la foi/i.test(t)) iFoi = k;
      if (iFoi >= 0 && iFoi === k - 1 && t.length < 40) html = `<i>${esc(t)}</i><!--sig-->`;
      if (/^Au CCA\b/i.test(t)) html = html.replace(/Au CCA/, '<u>Au CCA</u>');
      return {html: `<p${st.length ? ` style="${st.join(';')}"` : ''}>${html}</p>`, x0: L0.x0, puce: P.puce};
    });
    // formule de fin décalée vers la droite après le lien : QR code à gauche
    const firstR = iLien >= 0 ? out.findIndex((o, k) => k > iLien && o.x0 > G + 60) : -1;
    let lastR = firstR < 0 ? -1 : out.findIndex((o, k) => k > firstR && o.x0 < G + 60) - 1; if (firstR >= 0 && lastR < firstR) lastR = out.length - 1;
    const html = []; let ul = null;
    out.forEach((o, k) => {
      if (k >= firstR && k <= lastR && firstR >= 0) { if (k === firstR) html.push({cote: [], w: Math.max(80, o.x0 - G - 12)}); html.at(-1).cote.push(o.html.replace(/margin-left:[\d.]+pt;?/, '')); ul = null; return; }
      if (o.puce) { if (!ul) { ul = []; html.push(ul); } ul.push(o.html.replace(/^<p([^>]*)>/, (m, at) => `<li${at.replace(/margin-left:[\d.]+pt;?/, '')}>`).replace(/<\/p>$/, '</li>')); return; }
      ul = null; html.push(o.html);
      if (k === iLien && firstR < 0) html.push('<p>{{esp_qr}}</p>');
    });
    const parts = html.map(h => Array.isArray(h) ? `<ul style="margin-left:${(xPuce - G - 18).toFixed(0)}pt">${h.join('')}</ul>`
      : h.cote ? `<div data-cote="${h.w.toFixed(0)}pt" style="margin-top:6pt"><div><p style="text-align:left">{{esp_qr}}</p></div><div>${h.cote.join('')}</div></div>` : h);
    return `<div data-serre data-marge="${G.toFixed(0)}" data-marge-haut="${(PH - lines[0].y - lines[0].sz).toFixed(0)}">${parts.join('\n')}</div>`;
  }
  // Masque d'invitation d'un classeur Excel (onglet « Masque vierge ») ou lettre Word
  function masqueToHtml(rows) {
    const out = []; let skipZoom = false;
    const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    rows.forEach((r, i) => {
      const cells = r.map(c => c instanceof Date ? 'DATE' : String(c ?? '').trim()).filter(Boolean);
      if (!cells.length) { out.push(''); return; }
      let bullet = /^[⚫●•▪]️?$/.test(cells[0]); if (bullet) cells.shift();
      let t = cells.join(' ').replace(/\s+/g, ' ');
      if (skipZoom && /^(N°|Mot de passe|Code|ID)\s*:/i.test(t)) return; skipZoom = false;
      if (/^Le( DATE| \d{5}(\.\d+)?)?$/i.test(t)) return out.push('<p style="text-align:right">Le {{date_jour}}</p>');
      if (i < 3 && /@/.test(t)) return out.push('<p>{{exp_entete}}</p>');
      if (i === 0 && /^circonscription/i.test(t)) return out.push('<p>{{esp_circo}}</p>');
      if (/^Objet\s*:/i.test(t)) return out.push('<p>Objet : École pour le service de pionnier {{esp_annee}} {{esp_dates}}</p>');
      if (/^Formateurs?\s*:/i.test(t)) return out.push('<p>• Formateurs : {{esp_formateurs}}</p>');
      if (/^Les cours auront lieu/i.test(t)) { skipZoom = true; return out.push('<p>• Les cours auront lieu {{esp_dates}} à la {{esp_lieu}}, {{esp_adresse}}.</p>'); }
      if (/^Je te remercie de me confirmer/i.test(t)) { out.push('<p>Je te remercie de confirmer ta présence et de donner les informations utiles à l’organisation des cours, avant le {{esp_limite}}, avec le formulaire accessible par ce lien ou ce QR code :</p>', '<p>{{esp_lien}}</p>', '<p>{{esp_qr}}</p>'); return; }
      if (/^Tu voudras préciser sur le mail/i.test(t)) return;
      t = esc(t).replace(/«\s*F\/S\s*»\s*«\s*Prénom\s*»\s*«\s*Nom\s*»/i, '{{esp_frere_soeur}} {{prenom}} {{nom}}').replace(/«\s*Assemblée\s*»/gi, '{{assemblee}}')
        .replace(/Cher\(e\)\s+pionnier\(e\)/i, '{{esp_cher}} {{esp_pionnier}}').replace(/invité\(e\)/gi, '{{esp_invite}}').replace(/(École des pionniers)\s+\d{4}/gi, '$1 {{esp_annee}}')
        .replace(/«\s*Prénom\s*»/gi, '{{prenom}}').replace(/«\s*Nom\s*»/gi, '{{nom}}').replace(/«\s*F\/S\s*»/gi, '{{esp_frere_soeur}}');
      // phrase coupée sur deux lignes du classeur : réunie
      const prev = out.at(-1);
      if (!bullet && prev && /^<p>/.test(prev) && !/[.:!?,]\s*<\/p>$/.test(prev) && /^\p{Ll}/u.test(t)) { out[out.length - 1] = prev.replace(/<\/p>$/, ' ' + t + '</p>'); return; }
      if (/^(Ton frère|Ta sœur) dans la foi/i.test(t)) { out.push(`<p>${t}</p>`, '<p>{{exp_prenom}} {{exp_nom}}</p>'); return; }
      out.push(`<p>${bullet ? '• ' : ''}${t}</p>`);
    });
    return out.map(h => h || '<p><br></p>').join('').replace(/(<p><br><\/p>){2,}/g, '<p><br></p>');
  }
  async function importLettre(E) {
    const file = await api.pickFile('.pdf,.xlsm,.xlsx,.docx'); if (!file) return false;
    try {
      delete E.lettreExacte;
      if (/\.pdf$/i.test(file.name)) { E.lettre = await pdfToLettre(file); E.lettreExacte = true; }
      else if (/\.docx$/i.test(file.name)) E.lettre = await App.files.docxToHtml(file);
      else {
        const sheets = await App.files.readXlsx(file), sh = sheets.find(s => /masque|invitation|lettre/i.test(s.name)) || sheets.find(s => s.rows.some(r => r.some(c => /«.*»/.test(String(c ?? '')))));
        if (!sh) { api.toast('Aucun onglet de lettre (« Masque vierge ») dans ce classeur.', 'error'); return false; }
        E.lettre = masqueToHtml(sh.rows);
      }
      api.save(); api.toast('Modèle d’invitation importé : les dates, la salle, les formateurs et le formulaire sont devenus des champs ; relisez-le avec « Modifier la lettre » (par exemple le retrait des manuels, qui garde ses anciennes date et adresse).');
      api.toast('Le modèle est gardé, chiffré, dans l’application : vous pouvez supprimer le fichier de votre ordinateur si vous le souhaitez.');
      return true;
    } catch (e) { api.toast('Lecture impossible : ' + e.message, 'error'); return false; }
  }
  async function editLettre(E, redraw) {
    const chips = h => h.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (m, k) => `<span data-champ="${k}" contenteditable="false" style="background:#e7f0fd;color:#1d4f91;border-radius:4px;padding:0 4px">${api.esc(App.fields.label(k))}</span>`);
    const unchips = el => { const c = el.cloneNode(true); for (const x of c.querySelectorAll('[data-champ]')) x.replaceWith(`{{${x.dataset.champ}}}`); return c.innerHTML; };
    const flds = ['esp', 'personne', 'expediteur', 'dates'].flatMap(g => (App.fields.groups.find(x => x.id === g)?.fields || []).filter(f => g !== 'personne' || ['prenom', 'nom', 'assemblee', 'civilite'].includes(f.key)));
    const r = await api.modal({title: 'Invitation à l’École des pionniers', wide: true, body: `<div class="stack">
      <div class="row small" style="flex-wrap:wrap"><button class="btn" data-cmd="bold"><b>G</b></button><button class="btn" data-cmd="italic"><i>I</i></button><button class="btn" data-cmd="underline"><u>S</u></button>
        <button class="btn" data-cmd="justifyLeft">⟸</button><button class="btn" data-cmd="justifyCenter">≡</button><button class="btn" data-cmd="justifyRight">⟹</button><button class="btn" data-uni>Aa ✕ Uniformiser</button>
        <select id="sF" style="width:auto"><option value="">+ Insérer un champ…</option>${flds.map(f => `<option value="${f.key}">${api.esc(f.label)}</option>`).join('')}</select></div>
      <div id="sEd" contenteditable="true" style="border:1px solid var(--line);border-radius:8px;padding:18px 22px;min-height:380px;max-height:60vh;overflow:auto;background:#fff;color:#111;font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.45">${chips(modele(E).replace(/<!--mf1-->/, ''))}</div>
      <p class="small muted" style="margin:0">Les étiquettes bleues sont remplacées pour chaque élève (classe, dates, salle, formateurs…). « QR code du formulaire » devient l’image à scanner ; sans lien, les paragraphes du lien et du QR code sont retirés.</p></div>`,
      actions: [{label: 'Annuler', value: null}, ...(E.lettre ? [{label: 'Modèle neutre', value: 'reset'}] : []), {label: 'Enregistrer', kind: 'primary', onClick: b => unchips(api.$('#sEd', b))}],
      onMount: b => {
        b.querySelectorAll('[data-cmd]').forEach(x => x.addEventListener('mousedown', e => { e.preventDefault(); document.execCommand(x.dataset.cmd); }));
        b.querySelectorAll('[data-uni]').forEach(x => x.addEventListener('mousedown', e => { e.preventDefault(); window.uniformiser(api.$('#sEd', b)); }));
        api.$('#sF', b).addEventListener('change', e => { const k = e.target.value; if (!k) return; api.$('#sEd', b).focus(); document.execCommand('insertHTML', false, chips(`{{${k}}}`) + '&nbsp;'); e.target.value = ''; });
      }});
    if (r === null || r === undefined) return;
    if (r === 'reset') { delete E.lettre; delete E.lettreExacte; } else E.lettre = r;
    api.save(); redraw();
  }

  /* ---------- Réponses reçues par mail ---------- */
  const CLES = {ref: 'ref', reference: 'ref', nom: 'nom', presence: 'presence', portable: 'portable', telephone: 'portable', mail: 'mail', email: 'mail', manuel: 'manuel', repas: 'repas',
    'contraintes repas': 'regime', hebergement: 'hebergement', transport: 'transport', remarques: 'remarques', 'raison de l absence': 'raison', 'raison absence': 'raison'};
  function lireReponses(E, txt) {
    const blocs = String(txt || '').split(/(?=^[ \t>]*R[ée]f(?:[ée]rence)?\s*:)/mi).filter(b => /:\s*/.test(b));
    let ok = 0; const inconnus = [];
    for (const b of blocs) {
      const r = {};
      for (const line of b.split(/\r?\n/)) { const m = /^[ \t>]*([^:\n]{2,30}?)\s*:\s*(.*)$/.exec(line); if (!m) continue; const k = CLES[N(m[1])]; if (k && !(k in r)) r[k] = m[2].trim(); }
      if (!r.ref && !r.nom) continue;
      if (!appliquer(E, r)) { inconnus.push(r.nom || r.ref); continue; }
      ok++;
    }
    return {ok, inconnus};
  }
  /* ---------- Réponses enregistrées dans une feuille Google Sheets (script Apps Script installé par l'utilisateur) ----------
     Le formulaire envoie les réponses au script ; le script les ajoute à la feuille « Réponses ESP ».
     L'application relit la feuille avec une clé secrète connue d'elle seule (la clé n'est jamais dans le lien des élèves). */
  // adresse et clé du script : communes à toutes les écoles (le script installé une fois sert les années suivantes)
  const web = () => (store().web ??= {});
  const cleWeb = E => { const W = web(); W.cle ??= E?.cleWeb || Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join(''); if (E) E.cleWeb = W.cle; return W.cle; };
  const script = E => `// Mon Bureau — réponses du formulaire de l'École des pionniers
// Installé dans votre feuille Google Sheets (Extensions > Apps Script). Chaque école a son onglet (« Réponses ESP 2027 »…), créé tout seul.
const CLE = '${cleWeb(E)}';   // clé de lecture : seule votre application Mon Bureau la connaît
const COLONNES = ['Reçu le', 'Réf', 'Nom', 'Classe', 'Présence', 'Portable', 'Mail', 'Manuel', 'Repas', 'Contraintes repas', 'Hébergement', 'Transport', 'Remarques', 'Raison absence'];
const CHAMPS = ['ref', 'nom', 'classe', 'presence', 'portable', 'mail', 'manuel', 'repas', 'regime', 'hebergement', 'transport', 'remarques', 'raison'];

function feuille(nom) {
  nom = String(nom || 'Réponses ESP').split('').filter(c => !'[]*?:/'.includes(c) && c.charCodeAt(0) !== 92).join('').slice(0, 90);   // caractères interdits dans un nom d'onglet
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const f = ss.getSheetByName(nom) || ss.insertSheet(nom);
  if (f.getLastRow() === 0) f.appendRow(COLONNES);
  else if (f.getLastColumn() < COLONNES.length) f.getRange(1, 1, 1, COLONNES.length).setValues([COLONNES]);   // colonne ajoutée par une nouvelle version
  return f;
}
function doPost(e) {
  const d = JSON.parse(e.postData.contents || '{}');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  // l'apostrophe garde les numéros en texte (le 0 du téléphone n'est pas effacé)
  const texte = v => { v = String(v || '').slice(0, 500); return /^[+0-9][0-9 .()+-]*$/.test(v) ? "'" + v : v; };
  try { feuille(d.onglet).appendRow([new Date()].concat(CHAMPS.map(k => texte(d[k])))); } finally { lock.releaseLock(); }
  return ContentService.createTextOutput('ok');
}
function doGet(e) {
  if (!e.parameter || e.parameter.cle !== CLE) return ContentService.createTextOutput(JSON.stringify({erreur: 'clé'})).setMimeType(ContentService.MimeType.JSON);
  const tz = Session.getScriptTimeZone();
  const v = feuille(e.parameter.onglet).getDataRange().getValues().map(r => r.map(c => c instanceof Date ? Utilities.formatDate(c, tz, 'yyyy-MM-dd HH:mm:ss') : String(c)));
  return ContentService.createTextOutput(JSON.stringify({lignes: v})).setMimeType(ContentService.MimeType.JSON);
}
`;
  // une réponse (objet) rattachée à son élève ; la plus récente l'emporte
  function trouver(E, r) {
    const parNom = () => E.eleves.find(x => r.nom && (N(nomOf(x)) === N(r.nom) || N(`${x.nom} ${x.prenom}`) === N(r.nom) || N(`${x.civ} ${nomOf(x)}`) === N(r.nom)));
    let p = E.eleves.find(x => r.ref && r.ref !== '-' && (x.ident === r.ref || x.id === r.ref));
    // nom tapé dans le formulaire différent de l'élève du lien (lien d'un autre élève réutilisé) : le nom l'emporte s'il désigne un élève
    if (p && r.nom && !N(r.nom).includes(N(p.nom))) p = parNom() || p;
    return p || parNom() || null;
  }
  function appliquer(E, r, recu) {
    const p = trouver(E, r);
    if (!p) return null;
    const parMoi = /\(réponse saisie par le responsable\)/.test(r.remarques || '');
    p.rep = {...r, remarques: String(r.remarques || '').replace(/\s*\(réponse saisie par le responsable\)/, '').trim(), recu: recu || new Date().toISOString().slice(0, 10)}; delete p.rep.saisi; delete p.rep.connues;
    if (parMoi) p.rep.par = 'moi'; else delete p.rep.par;
    if (r.portable) p.tel = r.portable; if (r.mail) p.mail = r.mail;
    return p;
  }
  // date et heure d'une ligne de la feuille, quel que soit le format d'affichage de Google (13/12/2026 10:05:33, 12/13/2026, 2026-12-13…)
  function horodatage(v) {
    const t = String(v || '').trim(); let y, mo, d, m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) [y, mo, d] = [m[1], m[2], m[3]];
    else if ((m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/.exec(t))) { let a = +m[1], b = +m[2]; if (b > 12 && a <= 12) [a, b] = [b, a]; d = a; mo = b; y = m[3].length === 2 ? '20' + m[3] : m[3]; }
    else return {jour: undefined, quand: ''};
    const h = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t.slice(m[0].length)) || [], jour = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return {jour, quand: `${jour}T${String(h[1] || 0).padStart(2, '0')}:${h[2] || '00'}:${h[3] || '00'}`};
  }
  async function recupererSheet(E) {
    if (!E.webApp) throw new Error('adresse du script manquante');
    const r = await fetch(`${E.webApp.trim()}?cle=${encodeURIComponent(cleWeb(E))}&onglet=${encodeURIComponent(E.onglet || '')}&t=${Date.now()}`, {cache: 'no-store'}); if (!r.ok) throw new Error(`réponse ${r.status}`);
    const j = await r.json(); if (j.erreur) throw new Error('clé refusée : la clé de votre script ne correspond pas (« Revoir l’installation » › « Script déjà installé ? »)');
    const [H, ...rows] = j.lignes || [], col = Object.fromEntries((H || []).map((h, i) => [N(h), i]));
    const K = {ref: 'ref', nom: 'nom', classe: 'classe', presence: 'presence', portable: 'portable', mail: 'mail', manuel: 'manuel', repas: 'repas', regime: 'contraintes repas', hebergement: 'hebergement', transport: 'transport', remarques: 'remarques', raison: 'raison absence'};
    // de la plus ancienne à la plus récente (même si la feuille a été triée autrement) : la dernière réponse de chacun l'emporte
    const L = rows.map((row, i) => ({row, i, ...horodatage(row[col['recu le']])})).sort((a, b) => (a.quand && b.quand ? a.quand.localeCompare(b.quand) : 0) || a.i - b.i);
    let ok = 0; const inconnus = [], vus = new Set(), maj = new Set();
    const vues = E.webVues ??= {};   // lignes de la feuille déjà lues, par élève
    for (const {row, jour, quand} of L) {
      const o = Object.fromEntries(Object.entries(K).map(([k, h]) => [k, String(row[col[h]] ?? '').trim().replace(/^'/, '')]));
      if (o.ref === 'TEST' || o.ref === 'ESSAI') continue;
      if (/^[1-9](\s?\d){8}$/.test(o.portable)) o.portable = '0' + o.portable;   // 0 effacé par Google Sheets (lignes enregistrées avant la mise à jour du script)
      const cle = `${row[col['recu le']] ?? ''}|${o.ref}|${o.nom}`;
      const cible = E.eleves.find(x => o.ref && (x.ident === o.ref || x.id === o.ref)) || E.eleves.find(x => o.nom && N(nomOf(x)) === N(o.nom));
      if (cible) { const v = vues[cible.id] ??= []; if (!v.includes(cle)) v.push(cle); }
      // une réponse saisie à votre place n'est remplacée que par une ligne arrivée dans la feuille après votre saisie
      // (comparaison des lignes déjà connues, et non des heures : l'horloge de Google peut être réglée sur un autre fuseau)
      if (cible?.rep?.par === 'moi' && Array.isArray(cible.rep.connues) && cible.rep.connues.includes(cle) && !/saisie par le responsable/.test(o.remarques)) { vus.add(cible.id); continue; }
      const avant = JSON.stringify(cible?.rep || {});
      const p = appliquer(E, o, jour); if (p) { if (quand) p.rep.horodatage = quand; if (!vus.has(p.id)) ok++; vus.add(p.id); if (JSON.stringify(p.rep) !== avant) maj.add(p.id); } else if (o.nom || o.ref) inconnus.push(o.nom || o.ref);
    }
    E.webLu = new Date().toISOString();
    return {ok, n: rows.length, maj: maj.size, inconnus: [...new Set(inconnus)].filter(x => !/^Essai Mon Bureau$/.test(x))};
  }
  const presence = p => !p.rep ? '' : /^non/i.test(p.rep.presence || '') ? 'non' : /^oui/i.test(p.rep.presence || '') ? 'oui' : '?';

  /* ---------- Liste des classes (PDF paysage) ---------- */
  async function classesPdf(E) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, doc = await PDFDocument.create(), R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    const T = s => App.pdf.clean(String(s ?? '')), W = 841.89, H = 595.28, M = 32;
    const fit = (s, f, sz, w) => { s = T(s); while (s.length > 1 && f.widthOfTextAtSize(s, sz) > w) s = s.slice(0, -2) + '…'; return s; };
    const cols = [['N°', 22], ['Élève', 135], ['Fonction', 52], ['Assemblée', 100], ['Portable', 72], ['Mail', 110], ['Présence', 50], ['Manuel', 62], ['Repas', 62], ['Héberg.', 46], ['Transport', 34]];
    const cw = W - 2 * M - cols.slice(0, -1).reduce((t, c) => t + c[1], 0); cols.at(-1)[1] = cw;
    const abr = s => String(s || '').replace(/^Version /, '').replace(/^Je prendrai le repas sur place$/, 'sur place').replace(/^J’apporterai mon repas$/, 'apporte').replace(/^Je n’ai pas besoin.*/, 'non').replace(/^J’aurais besoin.*/, 'OUI')
      .replace(/^Je viens par mes propres moyens$/, 'seul').replace(/^Je peux proposer.*/, 'propose covoit.').replace(/^Je cherche.*/, 'cherche covoit.');
    for (const C of E.classes) {
      const L = actifs(E).filter(p => p.classe === C.id).sort((a, b) => String(a.asm).localeCompare(String(b.asm), 'fr') || a.nom.localeCompare(b.nom, 'fr'));
      let page = doc.addPage([W, H]), y = H - M; const fr = L.filter(p => !soeur(p)).length;
      const head = () => {
        page.drawText(T(`École pour le service de pionnier ${E.annee || ''} — Classe ${libC(C)}`), {x: M, y: y - 14, size: 14, font: B, color: rgb(.12, .25, .4)}); y -= 20;
        page.drawText(T(`${datesTxt(C.debut, C.fin)} · ${lieuTxt(C)}${C.adresse ? ', ' + C.adresse : ''}`), {x: M, y: y - 10, size: 9.5, font: R}); y -= 13;
        page.drawText(T(`Formateurs : ${formateursTxt(C) || '—'} · ${L.length} élèves (${fr} frère${fr > 1 ? 's' : ''}, ${L.length - fr} sœur${L.length - fr > 1 ? 's' : ''}) · ${((a, b) => `${a} ancien${a > 1 ? 's' : ''}, ${b} assistant${b > 1 ? 's' : ''}`)(L.filter(p => fonction(p) === 'Ancien').length, L.filter(p => fonction(p) === 'Assistant').length)} · ${L.filter(p => presence(p) === 'oui').length} présences confirmées`), {x: M, y: y - 10, size: 9.5, font: R}); y -= 20;
        let x = M; for (const [h, w] of cols) { page.drawText(T(h), {x: x + 2, y: y - 9, size: 8.5, font: B}); x += w; }
        page.drawLine({start: {x: M, y: y - 13}, end: {x: W - M, y: y - 13}, thickness: .6, color: rgb(.5, .55, .6)}); y -= 17;
      };
      head();
      L.forEach((p, i) => {
        if (y < M + 14) { page = doc.addPage([W, H]); y = H - M; head(); }
        const pr0 = presence(p), xR = M + cols.slice(0, 7).reduce((t, c) => t + c[1], 0), L2 = [''];
        if (pr0 === 'non') {   // raison de l'absence : sur la même ligne (colonnes Manuel → Transport sans objet), continuée sur une 2e ligne si besoin
          const larg = W - M - xR - 4;
          for (const m of T(`Raison : ${p.rep?.raison || 'non précisée'}`).split(' ')) { const t = L2.at(-1) ? `${L2.at(-1)} ${m}` : m; if (R.widthOfTextAtSize(t, 8.5) > larg && L2.at(-1) && L2.length < 2) L2.push(m); else L2[L2.length - 1] = t; }
        }
        const hRow = 13 + (L2.length - 1) * 10.5;
        if (y - hRow < M) { page = doc.addPage([W, H]); y = H - M; head(); }
        if (i % 2) page.drawRectangle({x: M, y: y - hRow + 1.5, width: W - 2 * M, height: hRow, color: rgb(.95, .96, .98)});
        const pr = presence(p), vals = [i + 1, `${p.civ || ''} ${nomOf(p)}`.trim(), fonction(p), p.asm, tel(p), mail(p), pr === 'oui' ? 'oui' : pr === 'non' ? 'NON' : p.rep ? '?' : '—', abr(p.rep?.manuel), abr(p.rep?.repas), abr(p.rep?.hebergement), abr(p.rep?.transport)];
        // absent : la raison s'écrit sur la même ligne, à la place des colonnes Manuel → Transport (sans objet)
        const nCols = pr === 'non' ? 7 : cols.length;
        let x = M; cols.slice(0, nCols).forEach(([, w], k) => { page.drawText(fit(vals[k], R, 8.5, w - 4), {x: x + 2, y: y - 8.5, size: 8.5, font: k === 1 || (k === 2 && vals[2]) ? B : R, color: k === 6 && pr === 'non' ? rgb(.75, .1, .1) : rgb(.12, .13, .16)}); x += w; });
        if (pr === 'non') L2.forEach((t, j) => page.drawText(fit(t, R, 8.5, W - M - xR - 4), {x: xR + 2, y: y - 8.5 - j * 10.5, size: 8.5, font: R, color: rgb(.75, .1, .1)}));
        y -= hRow;
        const extra = [p.rep?.regime && `Repas : ${p.rep.regime}`, p.rep?.remarques && `Remarques : ${p.rep.remarques}`].filter(Boolean).join(' · ');
        if (extra) { page.drawText(fit(extra, R, 7.5, W - 2 * M - 30), {x: M + 24, y: y - 7, size: 7.5, font: R, color: rgb(.35, .38, .45)}); y -= 10; }
      });
    }
    return doc.save();
  }
  return {store, MAX, N, person, isoFr, longDate, court, datesTxt, title, nomOf, soeur, lieuTxt, classeOf, actifs, libC, formateursTxt, tel, mail, asmCanon, splitNom, sameNom, estFormateur,
    parsePdf, parseXlsx, repartir, situer, aSituer, geoPret, lieuEleve, lieuClasse, lieuSalleAsm, coord, km, kmEleve, centre, QUESTIONS, reponseMail, formBase, lien, values, modele, lettreBytes, lettreNom, importLettre, editLettre, lireReponses, trouver, horodatage, presence, fonction, CHOIX, equilibrerFonctions, script, cleWeb, web, recupererSheet, classesPdf, masqueToHtml};
})();

App.registerSkill({
  id: 'esp', name: 'École des pionniers', icon: '🎓', group: 'metier', order: 15.5, version: '1.0',
  description: 'Classes de l’École pour le service de pionnier : répartition des élèves, invitations avec lien et QR code, réponses.',
  mount(el, api) {
    const X = App.esp, D = X.store(), st = App.espState ??= {id: null, f: '', q: ''};
    const draw = () => this.mount(el, api), save = () => api.save();
    const E = D.ecoles.find(e => e.id === st.id) || D.ecoles.at(-1); if (E) st.id = E.id;
    const head = `<div class="page-head"><div><h1>🎓 École des pionniers</h1><p>Répartition des élèves dans les classes (50 au plus par classe, deux formateurs), invitations avec la salle, les dates et un lien vers le formulaire d’organisation.</p></div></div>`;
    const lettre = n => String.fromCharCode(65 + n);
    const newE = () => { const y = new Date().getFullYear() + (new Date().getMonth() >= 8 ? 1 : 0);
      const e = {id: api.uid(), annee: String(y), classes: [], eleves: [], prefs: {}, max: X.MAX, lienMode: X.web().url ? 'sheet' : 'monbureau', onglet: (() => { let n = `Réponses ESP ${y}`, k = 2; while (D.ecoles.some(x => x.onglet === n)) n = `Réponses ESP ${y} (${k++})`; return n; })(), questions: 'mrghc', presentation: 'sobre', limite: ''};
      D.ecoles.push(e); st.id = e.id; save(); return e; };
    const addClasse = (e, o = {}) => { const C = {id: api.uid(), code: o.code || `${api.data.settings.circo?.code || 'Classe'} ${lettre(e.classes.length)}`, debut: o.debut || '', fin: o.fin || '', salle: o.salle || '', adresse: o.adresse || '', tel: o.tel || '', formateurs: o.formateurs?.length ? o.formateurs : [X.nomOf(api.data.settings.profil || {}) || '', '']}; e.classes.push(C); return C; };
    // ajoute ou complète un élève (même numéro d'identification ou même nom)
    const merge = (e, o) => { let p = e.eleves.find(x => (o.ident && x.ident === o.ident) || X.sameNom(x, o));
      const asm = o.asmBrut !== undefined ? (/^cw$/i.test(o.asmBrut) ? 'CW' : X.asmCanon(o.asmBrut)) : undefined;
      if (!p) { p = {id: api.uid(), civ: o.civ || '', prenom: o.prenom, nom: o.nom, ident: o.ident || '', asm: asm || '', asmCode: o.asmCode || '', bapteme: o.bapteme || '', tel: o.tel || '', mail: o.mail || '', classe: null}; e.eleves.push(p); return 'add'; }
      for (const k of ['civ', 'ident', 'asmCode', 'bapteme', 'tel', 'mail']) if (o[k] && !p[k]) p[k] = o[k];
      if (asm && !p.asm) p.asm = asm; return 'maj'; };
    const exclureFormateurs = e => { let n = 0; for (const p of e.eleves) if (!p.exclu && X.estFormateur(e, p)) { p.exclu = 'formateur'; p.classe = null; n++; } return n; };
    const importPdf = async e => {
      const file = await api.pickFile('.pdf'); if (!file) return;
      let r; try { r = await X.parsePdf(file); } catch (err) { console.error(err); return api.toast('Lecture impossible : ' + err.message, 'error'); }
      if (!r.eleves.length && !r.classes.length) return api.toast('Ce PDF ne ressemble pas à une feuille d’attributions de l’école (classes et élèves introuvables).', 'error');
      if (!e) e = newE();
      if (r.annee) e.annee = r.annee;
      // onglet automatique pas encore utilisé : il prend l'année de la liste
      if (r.annee && !e.webLu && /^Réponses ESP \d{4}( \(\d+\))?$/.test(e.onglet || '')) { let n = `Réponses ESP ${r.annee}`, k = 2; while (D.ecoles.some(x => x !== e && x.onglet === n)) n = `Réponses ESP ${r.annee} (${k++})`; e.onglet = n; }
      for (const K of r.classes) { const C = e.classes.find(c => X.N(c.code) === X.N(K.code)); if (C) Object.assign(C, {debut: K.debut || C.debut, fin: K.fin || C.fin, salle: K.salle || C.salle, adresse: K.adresse || C.adresse, tel: K.tel || C.tel, formateurs: K.formateurs.length ? K.formateurs : C.formateurs}); else addClasse(e, K); }
      let a = 0; for (const o of r.eleves) if (merge(e, o) === 'add') a++;
      const f = exclureFormateurs(e);
      if (e.classes.length && e.eleves.some(p => !p.exclu && !p.classe)) X.repartir(e);
      save(); draw();
      api.toast(`${r.classes.length} classe${r.classes.length > 1 ? 's' : ''} et ${r.eleves.length} élèves lus${a < r.eleves.length ? ` (${a} nouveaux)` : ''}${f ? ` · ${f} formateur${f > 1 ? 's' : ''} retiré${f > 1 ? 's' : ''} des élèves` : ''}`);
      api.toast('La liste est gardée, chiffrée, dans l’application : vous pouvez supprimer le fichier de votre ordinateur si vous le souhaitez.');
    };
    const importXlsx = async e => {
      const file = await api.pickFile('.xlsx,.xlsm,.xls'); if (!file) return;
      let L; try { L = await X.parseXlsx(file); } catch (err) { return api.toast('Lecture impossible : ' + err.message, 'error'); }
      if (!L.length) return api.toast('Aucune liste d’élèves (colonne Nom, avec Prénom ou Assemblée) dans ce classeur.', 'error');
      if (!e) e = newE();
      let a = 0, m = 0; for (const o of L) merge(e, o) === 'add' ? a++ : m++;
      exclureFormateurs(e); save(); draw(); api.toast(`${a} élève${a > 1 ? 's' : ''} ajouté${a > 1 ? 's' : ''}, ${m} complété${m > 1 ? 's' : ''} (portable, mail)`);
    };
    if (!E) {
      el.innerHTML = `${head}<div class="card stack" style="max-width:740px"><strong>Commencer</strong>
        <p class="small muted" style="margin:0">Importez la feuille d’attributions des cours (PDF) : les classes (dates, salle, formateurs) et la liste des élèves sont reprises. Vous pouvez aussi importer une liste Excel (colonnes F/S, Nom, Prénom, Portable, Mail, Assemblée) ou commencer une école vide.</p>
        <div class="row" style="flex-wrap:wrap"><button class="btn primary" id="sPdf">Importer la feuille d’attributions (PDF)…</button><button class="btn" id="sXl">Importer une liste (Excel)…</button><button class="btn" id="sNew">École vide</button></div></div>`;
      api.$('#sPdf', el).onclick = () => importPdf(null);
      api.$('#sXl', el).onclick = () => importXlsx(null);
      api.$('#sNew', el).onclick = () => { const e = newE(); addClasse(e); save(); draw(); };
      return;
    }
    E.classes ??= []; E.eleves ??= []; E.prefs ??= {};
    E.onglet ??= 'Réponses ESP';
    if (!E.sig2) { if (E.sigTaille && E.sigTaille < 270) E.sigTaille = 270; E.sig2 = true; }   // signature agrandie (v0.44.3)   // écoles créées avant les onglets par école : l'onglet d'origine
    { const W = X.web(); if (E.webApp && !W.url) W.url = E.webApp; if (E.cleWeb && !W.cle) W.cle = E.cleWeb; if (W.url && !E.webApp) E.webApp = W.url; if (W.cle) E.cleWeb = W.cle; }
    const max = Number(E.max) || X.MAX, A = X.actifs(E), besoin = Math.max(1, Math.ceil(A.length / max));
    const nbC = C => A.filter(p => p.classe === C.id).length, sansC = A.filter(p => !E.classes.some(c => c.id === p.classe));
    const asms = [...new Set(A.map(p => p.asm || '—'))].sort((a, b) => a.localeCompare(b, 'fr'));
    const anciens = api.data.persons.filter(p => p.fonction === 'Ancien' && p.nom).sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr'));
    const rep = A.filter(p => p.rep).length, oui = A.filter(p => X.presence(p) === 'oui').length, non = A.filter(p => X.presence(p) === 'non').length;
    const base = X.formBase(), local = !/^https:/.test(base);
    const geo = X.geoPret(E), aSit = X.aSituer(E).length, loc = A.map(p => X.lieuEleve(p)).filter(l => X.coord(l)), nDom = loc.filter(l => l.src === 'domicile').length;
    const kmTxt = d => d == null ? '' : `${Math.round(d)} km`;
    const moyKm = C => { const d = A.filter(p => p.classe === C.id).map(p => X.kmEleve(E, p)).filter(x => x != null); return d.length ? Math.round(d.reduce((t, x) => t + x, 0) / d.length) : null; };
    const classeCard = (C, i) => { const n = nbC(C), fr = A.filter(p => p.classe === C.id && !X.soeur(p)).length, nA = A.filter(p => p.classe === C.id && X.fonction(p) === 'Ancien').length, nS = A.filter(p => p.classe === C.id && X.fonction(p) === 'Assistant').length;
      return `<div class="card stack" data-c="${C.id}">
        <div class="row" style="justify-content:space-between;gap:6px;flex-wrap:wrap"><strong style="font-size:1.05rem">Classe <input type="text" data-cf="code" value="${api.esc(C.code)}" style="width:130px;font-weight:600"></strong>
          <span class="stack" style="gap:3px;align-items:flex-end"><span class="pill" style="${n > max ? 'background:#fde2e1;color:#a61b1b' : ''}">${n}/${max} élèves · ${fr} fr. · ${n - fr} sœurs</span>
            <span class="pill" style="background:#eef4fb">${nA} ancien${nA > 1 ? 's' : ''} · ${nS} assistant${nS > 1 ? 's' : ''}</span></span></div>
        <div class="form-grid">
          <label class="field"><span>Premier jour (lundi)</span><input type="date" data-cf="debut" value="${C.debut || ''}"></label>
          <label class="field"><span>Dernier jour (samedi)</span><input type="date" data-cf="fin" value="${C.fin || ''}"></label>
          <label class="field"><span>Salle du Royaume (ville)</span><input type="text" data-cf="salle" value="${api.esc(C.salle || '')}"></label>
          <label class="field"><span>Téléphone de la salle</span><input type="text" data-cf="tel" value="${api.esc(C.tel || '')}"></label>
          <label class="field wide"><span>Adresse</span><input type="text" data-cf="adresse" value="${api.esc(C.adresse || '')}"></label>
          <label class="field"><span>Formateur 1</span><input type="text" data-fo="0" list="sAnc" value="${api.esc(C.formateurs?.[0] || '')}"></label>
          <label class="field"><span>Formateur 2</span><input type="text" data-fo="1" list="sAnc" value="${api.esc(C.formateurs?.[1] || '')}"></label></div>
        <div class="row" style="justify-content:space-between"><span class="small muted">${api.esc(X.datesTxt(C.debut, C.fin))}${geo && moyKm(C) != null ? ` · trajet moyen ≈ ${moyKm(C)} km` : ''}</span>${E.classes.length > 1 ? `<button class="btn ghost" data-cdel title="Retirer cette classe">🗑 Retirer</button>` : ''}</div></div>`; };
    const optC = sel => `<option value="">— sans classe —</option>${E.classes.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${api.esc(c.code)}</option>`).join('')}`;
    const q = X.N(st.q), vis = E.eleves.filter(p => (st.f === 'exclus' ? p.exclu : !p.exclu) && (!st.f || st.f === 'exclus' || (st.f === 'sans' ? !E.classes.some(c => c.id === p.classe) : st.f === 'attente' ? !p.rep : st.f === 'non' ? X.presence(p) === 'non' : p.classe === st.f))
      && (!q || X.N(`${p.prenom} ${p.nom} ${p.asm} ${p.ident}`).includes(q))).sort((a, b) => String(a.asm).localeCompare(String(b.asm), 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    const pres = p => { const r = X.presence(p), par = p.rep?.par === 'moi' ? ' <span class="small muted" title="Réponse saisie par vous">(par vous)</span>' : ''; return (r === 'oui' ? '<span class="pill" style="background:#e3f4e4;color:#1e6b25">✔ présent(e)</span>' : r === 'non' ? '<span class="pill" style="background:#fde2e1;color:#a61b1b">✖ absent(e)</span>' : r ? '<span class="pill">réponse reçue</span>' : p.envoye ? `<span class="small muted">invité le ${X.court(p.envoye)}</span>` : '<span class="small muted">—</span>') + par; };
    const repTip = p => p.rep ? (p.rep.horodatage ? `Réponse du ${new Date(p.rep.horodatage).toLocaleString('fr-FR', {dateStyle: 'short', timeStyle: 'short'})}${p.rep.par === 'moi' ? ' (saisie par vous)' : ''}\n` : '') + Object.entries({'Raison de l’absence': p.rep.raison, Manuel: p.rep.manuel, Repas: p.rep.repas, 'Contraintes repas': p.rep.regime, Hébergement: p.rep.hebergement, Transport: p.rep.transport, Remarques: p.rep.remarques}).filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`).join('\n') : '';
    const tabs = `<div class="tabs"><button data-vue="" class="${st.vue === 'at' ? '' : 'active'}">Classes et invitations</button><button data-vue="at" class="${st.vue === 'at' ? 'active' : ''}">Ateliers</button></div>`;
    const ecoleSel = `<div class="row" style="margin-bottom:12px;gap:8px;flex-wrap:wrap">`;
    if (st.vue === 'at') {
      el.innerHTML = `${head}${tabs}${D.ecoles.length > 1 ? `<div class="row" style="margin-bottom:10px"><select id="sSel" style="width:auto;font-weight:600">${D.ecoles.map(e => `<option value="${e.id}" ${e.id === E.id ? 'selected' : ''}>École des pionniers ${api.esc(e.annee || '')}</option>`).join('')}</select></div>` : ''}${App.espAteliers.view(E, st)}`;
      api.$$('[data-vue]', el).forEach(b => b.addEventListener('click', () => { st.vue = b.dataset.vue; draw(); }));
      api.$('#sSel', el)?.addEventListener('change', e => { st.id = e.target.value; draw(); });
      App.espAteliers.bind(el, E, st, draw);
      return;
    }
    el.innerHTML = `${head}${tabs}
      ${ecoleSel}
        <select id="sSel" style="width:auto;font-weight:600">${D.ecoles.map(e => `<option value="${e.id}" ${e.id === E.id ? 'selected' : ''}>École des pionniers ${api.esc(e.annee || '')}</option>`).join('')}</select>
        <button class="btn" id="sNew">+ Nouvelle école</button><button class="btn" id="sPdf">Importer la feuille d’attributions (PDF)…</button><button class="btn" id="sXl">Importer une liste (Excel)…</button>
        <span style="flex:1"></span><button class="btn ghost" id="sDel" title="Supprimer cette école">🗑</button></div>
      <div class="card" style="margin-bottom:14px"><div class="row" style="gap:14px;flex-wrap:wrap;align-items:end">
        <label class="field" style="margin:0"><span>Année</span><input type="text" id="sAn" value="${api.esc(E.annee || '')}" style="width:90px"></label>
        <label class="field" style="margin:0"><span>Élèves au plus par classe</span><input type="number" id="sMax" min="10" value="${max}" style="width:90px"></label>
        <div><strong style="font-size:1.4rem">${A.length}</strong> élèves → <strong>${besoin}</strong> classe${besoin > 1 ? 's' : ''} nécessaire${besoin > 1 ? 's' : ''}${E.eleves.length > A.length ? ` <span class="small muted">(${E.eleves.length - A.length} retiré${E.eleves.length - A.length > 1 ? 's' : ''} de la liste)</span>` : ''}</div></div>
        ${E.classes.length < besoin ? `<div class="notice warn" style="margin:10px 0 0">Avec ${A.length} élèves il faut ${besoin} classes (${max} élèves au plus par classe) : ajoutez ${besoin - E.classes.length === 1 ? 'une classe' : `${besoin - E.classes.length} classes`}. <button class="btn" id="sAddC2" style="margin-left:6px">+ Ajouter une classe</button></div>` : ''}</div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:12px;align-items:start;margin-bottom:10px">${E.classes.map(classeCard).join('')}</div>
      <div class="row" style="margin-bottom:14px"><button class="btn" id="sAddC">+ Ajouter une classe</button></div>
      <datalist id="sAnc">${anciens.map(p => `<option value="${api.esc(`${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim())}">${api.esc(p.assemblee || '')}</option>`).join('')}</datalist>

      <div class="card stack" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Répartition par assemblée</strong>
        <div class="row" style="gap:6px"><button class="btn primary" id="sAuto" ${E.classes.length ? '' : 'disabled'}>↻ Répartir automatiquement</button></div></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn" id="sGeo" ${aSit ? '' : 'disabled'} title="Situe les communes des salles et des domiciles avec le service public geo.api.gouv.fr">📍 Situer les communes${aSit ? ` (${aSit})` : ' ✔'}</button>
          <span class="small ${geo ? '' : 'muted'}">${loc.length}/${A.length} élèves situés (${nDom} par leur domicile dans l’annuaire, ${loc.length - nDom} par la salle de leur assemblée)${E.classes.length > 1 && !E.classes.every(C => X.coord(X.lieuClasse(C))) ? ' · <span style="color:#b35c00">adresse (code postal) d’une classe à compléter</span>' : ''}</span>
          <label class="row small" style="margin-left:auto"><input type="checkbox" id="sFct" ${E.fonctions !== false ? 'checked' : ''}> Répartir les anciens et les assistants</label>
          <label class="row small"><input type="checkbox" id="sEq" ${E.equilibre ? 'checked' : ''}> Classes équilibrées (±10 %)</label></div>
        <p class="small muted" style="margin:0">${geo ? 'Chaque assemblée va dans la classe la plus proche de ses pionniers (domicile dans l’annuaire, sinon salle du Royaume de l’assemblée), sans dépasser l’effectif maximum ; les assemblées pour qui le choix compte le plus passent en premier.' : 'Situez les communes pour répartir selon les distances (domiciles des pionniers dans l’annuaire, salles du Royaume des fiches d’assemblée, salles des classes). Sinon, une assemblée va dans la classe de sa ville, puis dans la moins remplie.'}
          Les élèves d’une même assemblée restent ensemble ; seuls quelques anciens ou assistants (avec leur épouse) peuvent changer de classe pour que chaque classe en ait autant (case « Répartir les anciens et les assistants »). Une classe choisie pour une assemblée est toujours respectée ; un élève déplacé à la main ne bouge plus (📌). Seuls les codes postaux et noms de communes sont envoyés au service public, jamais un nom ni une rue.</p>
        <div class="table-wrap"><table class="list zebra"><thead><tr><th>Assemblée</th><th style="text-align:right">Élèves</th>${geo ? '<th>Distance des classes</th>' : ''}<th>Classe choisie</th><th>Répartis</th></tr></thead><tbody>
          ${asms.map(a => { const L = A.filter(p => (p.asm || '—') === a), par = E.classes.map(c => [c, L.filter(p => p.classe === c.id).length]).filter(([, n]) => n);
            const cg = geo ? X.centre(L) : null, ds = cg ? E.classes.map(c => [c, X.km(cg, X.coord(X.lieuClasse(c)))]) : [], best = ds.length ? Math.min(...ds.map(x => x[1] ?? 1e9)) : null;
            return `<tr data-a="${api.esc(a)}"><td><strong>${api.esc(a)}</strong></td><td style="text-align:right">${L.length}</td>${geo ? `<td class="small">${ds.map(([c, d]) => `<span style="${d === best ? 'font-weight:600' : 'color:var(--muted,#667)'}">${api.esc(c.code)} ${kmTxt(d)}</span>`).join(' · ') || '<span class="muted">non situé</span>'}</td>` : ''}
              <td><select data-pref style="width:auto"><option value="">Automatique</option>${E.classes.map(c => `<option value="${c.id}" ${E.prefs[a] === c.id ? 'selected' : ''}>${api.esc(c.code)}</option>`).join('')}</select></td>
              <td class="small">${par.map(([c, n]) => `${api.esc(c.code)} : ${n}`).join(' · ') || '<span class="muted">—</span>'}</td></tr>`; }).join('')}</tbody></table></div>
        ${sansC.length && E.classes.length ? `<div class="notice warn small" style="margin:0">${sansC.length} élève${sansC.length > 1 ? 's' : ''} sans classe.</div>` : ''}</div>

      <div class="card stack" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Élèves (${A.length})</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap"><input type="search" id="sQ" placeholder="Rechercher…" value="${api.esc(st.q)}" style="width:170px">
          <select id="sFil" style="width:auto"><option value="">Toutes les classes</option>${E.classes.map(c => `<option value="${c.id}" ${st.f === c.id ? 'selected' : ''}>${api.esc(c.code)} (${nbC(c)})</option>`).join('')}
            <option value="sans" ${st.f === 'sans' ? 'selected' : ''}>Sans classe (${sansC.length})</option><option value="attente" ${st.f === 'attente' ? 'selected' : ''}>Sans réponse (${A.length - rep})</option><option value="non" ${st.f === 'non' ? 'selected' : ''}>Absents (${non})</option><option value="exclus" ${st.f === 'exclus' ? 'selected' : ''}>Retirés de la liste (${E.eleves.length - A.length})</option></select>
          <button class="btn" id="sAdd">+ Élève</button></div></div>
        <div class="table-wrap"><table class="list zebra"><thead><tr><th>Élève</th><th>Assemblée</th><th>Classe</th><th>Portable / mail</th><th>Réponse</th><th></th></tr></thead><tbody>
          ${vis.map(p => `<tr data-p="${p.id}"><td><strong>${api.esc(`${p.civ ? p.civ + ' ' : ''}${X.nomOf(p)}`)}</strong><div class="small muted">${p.ident ? `n° ${api.esc(p.ident)}` : ''}${p.bapteme ? ` · baptisé${X.soeur(p) ? 'e' : ''} le ${X.court(p.bapteme)}` : ''}${p.exclu === 'formateur' ? ' · <span style="color:#b35c00">formateur</span>' : ''}${p.note ? ` · 📝 ${api.esc(p.note)}` : ''}</div>${X.soeur(p) ? '' : `<select data-fct class="small" style="width:auto;padding:1px 4px;font-size:.8rem;margin-top:2px${X.fonction(p) ? ';background:#eef4fb;font-weight:600' : ''}" title="D’après l’annuaire ; modifiable ici">${['', 'Ancien', 'Assistant'].map(f => `<option value="${f}" ${X.fonction(p) === f ? 'selected' : ''}>${f || 'proclamateur'}</option>`).join('')}</select>`}</td>
            <td class="small">${api.esc(p.asm || '')}</td>
            <td>${p.exclu ? `<button class="btn" data-inc>Remettre</button>` : `<select data-cl style="width:auto">${optC(p.classe)}</select>${geo && X.kmEleve(E, p) != null ? ` <span class="small muted" title="À vol d’oiseau, depuis ${X.lieuEleve(p).src === 'domicile' ? 'son domicile' : 'la salle de son assemblée'}">≈ ${kmTxt(X.kmEleve(E, p))}</span>` : ''}${p.fixe ? ' <span title="Placé à la main : la répartition automatique ne le déplace pas. Cliquez pour libérer." data-unfix style="cursor:pointer">📌</span>' : ''}`}</td>
            <td class="small">${api.esc(X.tel(p))}${X.mail(p) ? `<div class="muted">${api.esc(X.mail(p))}</div>` : ''}</td>
            <td title="${api.esc(repTip(p))}">${pres(p)}${p.rep?.remarques || p.rep?.regime || p.rep?.raison ? ' 💬' : ''}${X.presence(p) === 'non' && p.rep?.raison ? `<div class="small muted">${api.esc(p.rep.raison)}</div>` : ''}</td>
            <td style="white-space:nowrap"><button class="btn ghost" data-mod title="Modifier ses informations (nom, assemblée, portable…)">✏️</button> ${p.exclu ? '' : `<button class="btn" data-lp ${X.classeOf(E, p) ? '' : 'disabled'}>Invitation PDF</button> <button class="btn ghost" data-lien title="Lien de son formulaire : copier, envoyer par SMS, ouvrir" ${X.classeOf(E, p) ? '' : 'disabled'}>🔗</button> <button class="btn ghost" data-rep title="Répondre à sa place (ou voir et corriger sa réponse)">✎ Répondre</button> <button class="btn ghost" data-ex title="Retirer de la liste (ne suit pas l’école)">✕</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Aucun élève.</td></tr>'}</tbody></table></div></div>

      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px;align-items:start">
        <div class="card stack"><strong>Invitation</strong>
          <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="sEdit">Modifier la lettre</button><button class="btn" id="sImpL" title="Une invitation en PDF (sa mise en page est reprise telle quelle), l’onglet « Masque vierge » de votre classeur ou une lettre Word">Importer mon modèle (PDF / Excel / Word)…</button>
            ${E.lettreExacte ? `<span class="small muted">Mise en page de votre modèle PDF</span><label class="row small" title="Largeur de la signature sous « Ton frère dans la foi »">Signature <input type="range" id="sSig" min="120" max="380" step="10" value="${Number(E.sigTaille) || 270}" style="width:110px"></label>` : ''}<select id="sPres" style="width:auto${E.lettreExacte ? ';display:none' : ''}">${Object.entries(App.reunionPP.PRESENTATIONS).map(([k, v]) => `<option value="${k}" ${k === (E.presentation || 'sobre') ? 'selected' : ''}>Présentation : ${api.esc(v.label || k)}</option>`).join('')}</select></div>
          <label class="field" style="margin:0"><span>Date limite de réponse</span><input type="date" id="sLim" value="${E.limite || ''}" style="width:auto"></label>
          <div class="field" style="margin:0"><span>Lien vers le formulaire d’organisation</span>
            <label class="row small"><input type="radio" name="sLm" value="sheet" ${E.lienMode === 'sheet' ? 'checked' : ''}> Formulaire Mon Bureau, réponses enregistrées dans votre Google Sheets : l’élève appuie sur « Enregistrer », sans mail <span class="pill">conseillé</span></label>
            <label class="row small"><input type="radio" name="sLm" value="monbureau" ${!E.lienMode || E.lienMode === 'monbureau' ? 'checked' : ''}> Formulaire Mon Bureau, réponses envoyées par mail par l’élève</label>
            <label class="row small"><input type="radio" name="sLm" value="perso" ${E.lienMode === 'perso' ? 'checked' : ''}> Mon propre formulaire (Google Forms, Microsoft Forms…)</label></div>
          ${E.lienMode === 'perso' ? `<label class="field" style="margin:0"><span>Adresse du formulaire</span><input type="url" id="sLp" value="${api.esc(E.lienPerso || '')}" placeholder="https://…"></label>`
            : `${E.lienMode === 'sheet' ? `<div class="stack" style="gap:6px"><label class="field" style="margin:0"><span>Adresse de l’application web (Apps Script)</span><input type="url" id="sWeb" value="${api.esc(E.webApp || '')}" placeholder="https://script.google.com/macros/s/…/exec"></label>
                <label class="field" style="margin:0"><span>Onglet de la feuille pour cette école</span><input type="text" id="sOng" value="${api.esc(E.onglet || '')}" placeholder="Réponses ESP ${api.esc(E.annee || '')}"></label>
                <p class="small muted" style="margin:0">Chaque nouvelle école a son propre onglet, créé tout seul dans votre feuille à la première réponse. Changez le nom pour repartir sur un onglet vide (puis reproduisez les invitations : le nom est dans leurs liens).</p>
                <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="sScript">${E.webApp ? 'Revoir l’installation' : 'Installer (une seule fois)…'}</button>${E.webApp ? '<button class="btn" id="sTest">Tester l’enregistrement</button>' : ''}</div></div>`
              : `<label class="field" style="margin:0"><span>Mail qui reçoit les réponses</span><input type="email" id="sMail" value="${api.esc(E.mail || '')}" placeholder="${api.esc(api.data.settings.profil?.email || 'votre adresse')}"></label>`}
              <div class="small"><span class="muted">Questions posées en plus de la présence, du portable et du mail :</span>
                ${Object.entries(X.QUESTIONS).map(([k, l]) => `<label class="row small"><input type="checkbox" data-qq="${k}" ${(E.questions ?? 'mrghc').includes(k) ? 'checked' : ''}> ${api.esc(l)}</label>`).join('')}</div>
              ${local ? '<div class="notice warn small" style="margin:0">L’application n’est pas ouverte depuis son adresse en ligne (GitHub Pages) : le lien des invitations ne fonctionnera pas pour les élèves. Produisez les invitations depuis l’application en ligne.</div>' : ''}`}
          <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="sPrev" ${A.some(p => X.classeOf(E, p)) ? '' : 'disabled'}>Aperçu</button>${E.lienMode !== 'perso' ? `<button class="btn" id="sForm" ${A.some(p => X.classeOf(E, p)) ? '' : 'disabled'}>Voir le formulaire</button>` : ''}
            <button class="btn primary" id="sZip" ${A.some(p => X.classeOf(E, p)) ? '' : 'disabled'}>Invitations (ZIP)</button><button class="btn" id="sPrint" ${A.some(p => X.classeOf(E, p)) ? '' : 'disabled'} title="Un seul PDF par classe, trié par assemblée, pour imprimer">Un PDF par classe</button></div>
          <p class="small muted" style="margin:0">Aucun mail n’est envoyé par l’application : vous remettez ou envoyez vous-même les invitations (par exemple aux CCA, triées par assemblée).</p></div>
        <div class="card stack"><strong>Réponses (${rep}/${A.length})</strong>
          <div class="small">${oui} présent${oui > 1 ? 's' : ''} confirmé${oui > 1 ? 's' : ''} · ${non} absent${non > 1 ? 's' : ''} · ${A.length - rep} sans réponse</div>
          ${E.lienMode === 'sheet' ? `<p class="small muted" style="margin:0">Les réponses s’enregistrent dans votre feuille Google Sheets (onglet « ${api.esc(E.onglet || 'Réponses ESP')} »). « Récupérer » les reporte ici : chaque réponse est rattachée à l’élève, son portable et son mail sont mis à jour.${E.webLu ? ` Dernière récupération : ${new Date(E.webLu).toLocaleString('fr-FR', {dateStyle: 'short', timeStyle: 'short'})}.` : ''}</p>`
            : '<p class="small muted" style="margin:0">Collez ici le texte des mails reçus (un ou plusieurs à la fois) : chaque réponse est rattachée à l’élève grâce à sa référence, et son portable et son mail sont mis à jour.</p>'}
          <div class="row" style="gap:6px;flex-wrap:wrap">${E.lienMode === 'sheet' ? `<button class="btn primary" id="sGet" ${E.webApp ? '' : 'disabled'}>↻ Récupérer les réponses</button><button class="btn" id="sDiag" ${E.webApp ? '' : 'disabled'} title="Vérifie le lien avec votre feuille Google et montre ce qu’elle contient">🔍 Diagnostic</button><button class="btn" id="sColle">Coller des réponses…</button>` : '<button class="btn primary" id="sColle">Coller des réponses…</button>'}<button class="btn" id="sList" ${E.classes.length ? '' : 'disabled'}>Listes des classes (PDF)</button></div></div></div>`;

    // ---- école ----
    api.$('#sSel', el).onchange = e => { st.id = e.target.value; draw(); };
    api.$$('[data-vue]', el).forEach(b => b.addEventListener('click', () => { st.vue = b.dataset.vue; draw(); }));
    api.$('#sNew', el).onclick = () => { const e = newE(); addClasse(e); save(); draw(); };
    api.$('#sPdf', el).onclick = () => importPdf(E);
    api.$('#sXl', el).onclick = () => importXlsx(E);
    api.$('#sDel', el).onclick = async () => { if (!await api.confirm(`Supprimer l’École des pionniers ${E.annee} (classes, élèves et réponses) ?`)) return; D.ecoles.splice(D.ecoles.indexOf(E), 1); st.id = null; save(); draw(); };
    api.$('#sAn', el).onchange = e => { E.annee = e.target.value.trim(); save(); draw(); };
    api.$('#sMax', el).onchange = e => { E.max = Math.max(10, +e.target.value || X.MAX); save(); draw(); };
    for (const id of ['#sAddC', '#sAddC2']) { const b = api.$(id, el); if (b) b.onclick = () => { const p = E.classes.at(-1); addClasse(E, {formateurs: p ? [p.formateurs?.[0] || '', ''] : undefined}); save(); draw(); }; }
    el.querySelectorAll('[data-c]').forEach(card => {
      const C = E.classes.find(c => c.id === card.dataset.c);
      card.querySelectorAll('[data-cf]').forEach(i => i.onchange = () => { C[i.dataset.cf] = i.value.trim(); if (i.dataset.cf === 'debut' && i.value && !C.fin) { const d = new Date(i.value + 'T12:00'); d.setDate(d.getDate() + 5); C.fin = d.toISOString().slice(0, 10); } save(); draw(); });
      card.querySelectorAll('[data-fo]').forEach(i => i.onchange = () => { (C.formateurs ??= ['', ''])[+i.dataset.fo] = i.value.trim(); const n = exclureFormateurs(E); save(); draw(); if (n) api.toast(`${n} formateur${n > 1 ? 's' : ''} retiré${n > 1 ? 's' : ''} de la liste des élèves`); });
      const del = card.querySelector('[data-cdel]'); if (del) del.onclick = async () => { if (!await api.confirm(`Retirer la classe ${C.code} ? Ses élèves deviennent « sans classe ».`)) return;
        E.classes.splice(E.classes.indexOf(C), 1); for (const p of E.eleves) if (p.classe === C.id) { p.classe = null; p.fixe = false; } for (const k in E.prefs) if (E.prefs[k] === C.id) delete E.prefs[k]; save(); draw(); };
    });
    // ---- répartition ----
    api.$('#sEq', el).onchange = e => { E.equilibre = e.target.checked; save(); };
    api.$('#sFct', el).onchange = e => { E.fonctions = e.target.checked; save(); };
    api.$('#sGeo', el).onclick = async e => {
      const b = e.target; b.disabled = true;
      try { const r = await X.situer(E, (i, n) => { b.textContent = `📍 ${i}/${n}…`; }); save();
        api.toast(`${r.ok} commune${r.ok > 1 ? 's' : ''} située${r.ok > 1 ? 's' : ''}${r.n - r.ok ? ` · ${r.n - r.ok} introuvable${r.n - r.ok > 1 ? 's' : ''} (vérifiez le code postal)` : ''}`);
        if (X.geoPret(E) && await api.confirm('Communes situées. Répartir maintenant les élèves selon les distances ?')) X.repartir(E); }
      catch (err) { api.toast('Impossible de joindre le service des communes (connexion internet ?) : ' + err.message, 'error'); }
      save(); draw();
    };
    api.$('#sAuto', el).onclick = () => { X.repartir(E); save(); draw(); api.toast('Élèves répartis : ' + E.classes.map(c => `${c.code} ${nbC(c)}`).join(' · ')); };
    el.querySelectorAll('tr[data-a]').forEach(tr => tr.querySelector('[data-pref]').onchange = e => { const a = tr.dataset.a, v = e.target.value;
      if (v) E.prefs[a] = v; else delete E.prefs[a];
      if (v) for (const p of A) if ((p.asm || '—') === a) { p.classe = v; p.fixe = false; }
      save(); draw(); });
    // ---- élèves ----
    api.$('#sQ', el).oninput = e => { st.q = e.target.value; clearTimeout(st.t); st.t = setTimeout(() => { draw(); const i = api.$('#sQ', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    api.$('#sFil', el).onchange = e => { st.f = e.target.value; draw(); };
    const P = tr => E.eleves.find(p => p.id === tr.dataset.p);
    el.querySelectorAll('tr[data-p]').forEach(tr => { const p = P(tr);
      tr.querySelector('[data-cl]')?.addEventListener('change', e => { p.classe = e.target.value || null; p.fixe = !!p.classe; save(); draw(); });
      tr.querySelector('[data-fct]')?.addEventListener('change', e => { p.fonction = e.target.value; save(); draw(); });
      tr.querySelector('[data-unfix]')?.addEventListener('click', () => { p.fixe = false; save(); draw(); });
      tr.querySelector('[data-inc]')?.addEventListener('click', () => { delete p.exclu; save(); draw(); });
      tr.querySelector('[data-ex]')?.addEventListener('click', () => { p.exclu = 'retire'; p.classe = null; p.fixe = false; save(); draw(); });
      tr.querySelector('[data-lp]')?.addEventListener('click', async () => { try { api.download(X.lettreNom(E, p), new Blob([await X.lettreBytes(E, p)], {type: 'application/pdf'})); } catch (err) { console.error(err); api.toast('Erreur PDF : ' + err.message, 'error'); } });
      tr.querySelector('[data-rep]')?.addEventListener('click', () => saisirRep(p));
      tr.querySelector('[data-mod]')?.addEventListener('click', () => modifier(p));
      tr.querySelector('[data-lien]')?.addEventListener('click', () => lienEleve(p));
    });
    // Lien personnel du formulaire : copier, envoyer par SMS (application Messages) ou ouvrir
    const lienEleve = async p => {
      const l = X.lien(E, p), tel = String(X.tel(p) || '').replace(/[^\d+]/g, ''), C = X.classeOf(E, p);
      const msg = `Bonjour ${p.prenom}, voici le lien pour répondre à l’invitation à l’École des pionniers${C ? ` (${X.datesTxt(C.debut, C.fin)})` : ''} : ${l}`;
      const copier = (t, quoi) => { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) { /* rien */ } ta.remove(); navigator.clipboard?.writeText(t).catch(() => {}); api.toast(`${quoi} copié : collez-le dans un SMS ou un mail`); };
      await api.modal({title: `Formulaire de ${X.nomOf(p)}`, body: `<div class="stack" style="gap:10px">
        <label class="field" style="margin:0"><span>Message prêt à envoyer</span><textarea id="lM" style="width:100%;min-height:110px">${api.esc(msg)}</textarea></label>
        <p class="small muted" style="margin:0">${tel ? `Portable : ${api.esc(X.tel(p))}. « Envoyer par SMS » ouvre l’application Messages avec ce texte (sur Mac, Messages doit être relié à votre iPhone).` : 'Pas de portable connu : copiez le message et collez-le dans votre SMS.'} Rien n’est envoyé sans votre validation.</p></div>`,
        actions: [{label: 'Ouvrir le formulaire', onClick: () => { window.open(l, '_blank'); return false; }},
          {label: 'Copier le lien seul', onClick: () => { copier(l, 'Lien'); return false; }},
          {label: 'Copier le message', onClick: b => { copier(api.$('#lM', b).value, 'Message'); return false; }},
          ...(tel ? [{label: '📱 Envoyer par SMS', kind: 'primary', onClick: b => { location.href = `sms:${tel}${/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(api.$('#lM', b).value)}`; return false; }}] : []),
          {label: 'Fermer', value: true}]});
    };
    // Corriger les informations d'un élève importé
    const modifier = async p => {
      const pr = api.data.persons.find(x => X.sameNom(x, p)), asms = [...new Set([...E.eleves.map(x => x.asm), ...api.data.persons.map(x => x.assemblee)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
      const f = (k, l, v, t = 'text', extra = '') => `<label class="field"><span>${l}</span><input type="${t}" data-k="${k}" value="${api.esc(v || '')}" ${extra}></label>`;
      const out = await api.modal({title: `Modifier — ${X.nomOf(p)}`, body: `<div class="form-grid">
        <label class="field"><span>Frère / Sœur</span><select data-k="civ"><option value="M." ${!X.soeur(p) ? 'selected' : ''}>Frère (M.)</option><option value="Mme" ${X.soeur(p) ? 'selected' : ''}>Sœur (Mme)</option></select></label>
        ${f('ident', 'Numéro d’identification', p.ident)}
        ${f('prenom', 'Prénom', p.prenom)}${f('nom', 'Nom', p.nom)}
        ${f('asm', 'Assemblée', p.asm, 'text', 'list="mAsm"')}${f('bapteme', 'Date de baptême', p.bapteme, 'date')}
        ${f('tel', 'Portable', p.tel, 'tel', `placeholder="${api.esc(pr?.telephone || '')}"`)}${f('mail', 'Mail', p.mail, 'email', `placeholder="${api.esc(pr?.email || '')}"`)}
        <label class="field wide"><span>Note (pour vous)</span><input type="text" data-k="note" value="${api.esc(p.note || '')}"></label></div>
        <datalist id="mAsm">${asms.map(a => `<option value="${api.esc(a)}">`).join('')}</datalist>
        <p class="small muted" style="margin:6px 0 0">Ces corrections ne concernent que l’École des pionniers ; l’annuaire n’est pas modifié. Portable et mail vides : ceux de l’annuaire sont utilisés.</p>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Enregistrer', kind: 'primary', onClick: b => {
          const o = Object.fromEntries([...b.querySelectorAll('[data-k]')].map(i => [i.dataset.k, i.value.trim()]));
          if (!o.nom || !o.prenom) { api.toast('Le prénom et le nom sont nécessaires', 'error'); return false; }
          if (E.eleves.some(x => x !== p && o.ident && x.ident === o.ident)) { api.toast('Ce numéro d’identification est déjà celui d’un autre élève', 'error'); return false; }
          return o; }}]});
      if (!out) return;
      const asmAvant = p.asm;
      Object.assign(p, out, {nom: out.nom.toUpperCase()});
      if (p.asm !== asmAvant && !p.fixe && E.classes.length && api.data.settings) api.toast('Assemblée modifiée : relancez « Répartir automatiquement » si l’élève doit changer de classe.');
      if (!p.exclu && X.estFormateur(E, p)) api.toast('Attention : cet élève porte le nom d’un formateur.', 'error');
      save(); draw();
    };
    // Répondre à la place d'un pionnier : les mêmes questions que le formulaire en ligne
    const saisirRep = async p => {
      const r = p.rep || {}, qs = E.questions ?? 'mrghc', C = X.classeOf(E, p);
      const radios = (k, label) => `<div class="field wide" style="margin:0"><span>${label}</span>${X.CHOIX[k].map(o => `<label class="row small" style="padding:3px 0"><input type="radio" name="r_${k}" value="${api.esc(o)}" ${r[k] === o ? 'checked' : ''}> ${api.esc(o)}</label>`).join('')}</div>`;
      const txt = (k, label, ph = '') => `<label class="field wide" style="margin:0"><span>${label}</span><input type="text" data-k="${k}" value="${api.esc(r[k] || '')}" placeholder="${api.esc(ph)}"></label>`;
      const out = await api.modal({title: `Répondre à la place de ${X.nomOf(p)}`, wide: true, body: `<div class="stack" style="gap:12px">
        <p class="small muted" style="margin:0">${api.esc(p.asm || '')}${C ? ` · classe ${api.esc(C.code)}, ${api.esc(X.datesTxt(C.debut, C.fin))}` : ''}. Notez ses réponses, par exemple après l’avoir appelé(e).${r.recu ? ` Réponse actuelle du ${X.court(r.recu)}${r.par === 'moi' ? ' (saisie par vous)' : ''}.` : ''}</p>
        ${radios('presence', 'Sera-t-il (elle) présent(e) ?')}
        <div id="rRaison" ${/^non/i.test(r.presence || '') ? '' : 'hidden'}>${txt('raison', 'Raison de l’absence')}</div>
        <div class="form-grid">${txt('portable', 'Téléphone portable', X.tel(p)).replace(' wide', '')}${txt('mail', 'Adresse mail', X.mail(p)).replace(' wide', '')}</div>
        ${qs.includes('m') ? radios('manuel', 'Manuel de l’école') : ''}${qs.includes('r') ? radios('repas', 'Repas de midi') : ''}${qs.includes('g') ? txt('regime', 'Contraintes pour les repas') : ''}
        ${qs.includes('h') ? radios('hebergement', 'Hébergement') : ''}${qs.includes('c') ? radios('transport', 'Transport') : ''}
        ${txt('remarques', 'Autres informations utiles pour l’organisation')}
        ${E.lienMode === 'sheet' && E.webApp ? '<label class="row small"><input type="checkbox" id="rSheet" checked> Ajouter aussi cette réponse dans ma feuille Google Sheets</label>' : ''}</div>`,
        actions: [{label: 'Annuler', value: null}, ...(p.rep ? [{label: 'Effacer la réponse', value: 'del'}] : []), {label: 'Enregistrer', kind: 'primary', onClick: b => {
          const o = Object.fromEntries([...b.querySelectorAll('[data-k]')].map(i => [i.dataset.k, i.value.trim()]));
          for (const k of Object.keys(X.CHOIX)) { const c = b.querySelector(`input[name=r_${k}]:checked`); o[k] = c ? c.value : (r[k] || ''); }
          if (!o.presence) { api.toast('Indiquez s’il (elle) sera présent(e)', 'error'); return false; }
          if (!/^non/i.test(o.presence)) o.raison = '';
          o.$sheet = !!b.querySelector('#rSheet')?.checked; return o; }}],
        onMount: b => b.querySelectorAll('input[name=r_presence]').forEach(x => x.addEventListener('change', () => { api.$('#rRaison', b).hidden = !/^Non/.test(x.value); }))});
      if (!out) return;
      if (out === 'del') { delete p.rep; save(); draw(); return; }
      const {$sheet, ...o} = out, now = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString();   // heure locale, comme la feuille Google
      p.rep = {...o, ref: p.ident || p.id, nom: X.nomOf(p), recu: now.slice(0, 10), par: 'moi', saisi: now, connues: [...(E.webVues?.[p.id] || [])]};
      if (o.portable) p.tel = o.portable; if (o.mail) p.mail = o.mail;
      save(); draw();
      if ($sheet) {
        try { await fetch(E.webApp, {method: 'POST', mode: 'no-cors', headers: {'Content-Type': 'text/plain;charset=utf-8'},
            body: JSON.stringify({...o, onglet: E.onglet || '', ref: p.ident || p.id, nom: X.nomOf(p), classe: C?.code || '', remarques: [o.remarques, '(réponse saisie par le responsable)'].filter(Boolean).join(' ')})});
          api.toast('Réponse enregistrée, aussi dans votre feuille Google Sheets'); }
        catch (e) { api.toast('Réponse enregistrée dans Mon Bureau (la feuille Google n’a pas pu être jointe)', 'error'); }
      } else api.toast('Réponse enregistrée');
    };
    api.$('#sAdd', el).onclick = async () => {
      const out = await api.modal({title: 'Ajouter un élève', body: `<div class="form-grid">
        <label class="field wide"><span>Prénom NOM (annuaire)</span><input type="text" id="aN" list="aPers" placeholder="Prénom NOM"></label>
        <label class="field"><span>Frère / Sœur</span><select id="aC"><option value="M.">Frère</option><option value="Mme">Sœur</option></select></label>
        <label class="field"><span>Assemblée</span><input type="text" id="aA"></label></div>
        <datalist id="aPers">${api.data.persons.filter(p => p.nom).map(p => `<option value="${api.esc(`${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim())}">${api.esc(p.assemblee || '')}</option>`).join('')}</datalist>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Ajouter', kind: 'primary', onClick: b => { const s = X.splitNom(api.$('#aN', b).value); if (!s.nom) { api.toast('Indiquez le prénom et le NOM', 'error'); return false; } return {...s, civ: api.$('#aC', b).value, asmBrut: api.$('#aA', b).value}; }}],
        onMount: b => api.$('#aN', b).addEventListener('change', e => { const s = X.splitNom(e.target.value), pr = api.data.persons.find(x => X.sameNom(x, s)); if (pr) { api.$('#aA', b).value = pr.assemblee || ''; if (pr.sexe) api.$('#aC', b).value = /^f/i.test(pr.sexe) ? 'Mme' : 'M.'; } })});
      if (!out) return;
      if (merge(E, out) !== 'add') api.toast('Cet élève est déjà dans la liste');
      save(); draw();
    };
    // ---- invitation ----
    api.$('#sEdit', el).onclick = () => X.editLettre(E, draw);
    api.$('#sImpL', el).onclick = async () => { if (await X.importLettre(E)) draw(); };
    api.$('#sPres', el).onchange = e => { E.presentation = e.target.value; save(); };
    api.$('#sSig', el)?.addEventListener('change', e => { E.sigTaille = +e.target.value; save(); api.toast(`Signature : ${E.sigTaille} pt de large (voyez le résultat avec « Aperçu »)`); });
    api.$('#sLim', el).onchange = e => { E.limite = e.target.value; save(); };
    el.querySelectorAll('[name=sLm]').forEach(r => r.onchange = () => { E.lienMode = r.value; save(); draw(); });
    api.$('#sLp', el)?.addEventListener('change', e => { E.lienPerso = e.target.value.trim(); save(); });
    api.$('#sMail', el)?.addEventListener('change', e => { E.mail = e.target.value.trim(); save(); });
    api.$('#sOng', el)?.addEventListener('change', e => { E.onglet = e.target.value.trim() || `Réponses ESP ${E.annee || ''}`.trim(); delete E.webVues; save(); draw(); api.toast(`Onglet « ${E.onglet} » : reproduisez les invitations pour que leurs liens l’utilisent.`); });
    api.$('#sWeb', el)?.addEventListener('change', e => { const v = e.target.value.trim();
      if (v && !/^https:\/\/script\.google(usercontent)?\.com\/.+\/exec$/.test(v)) api.toast('L’adresse doit commencer par https://script.google.com/macros/s/ et finir par /exec', 'error');
      E.webApp = v; X.web().url = v; save(); draw(); });
    api.$('#sScript', el)?.addEventListener('click', async () => {
      await api.modal({title: 'Enregistrer les réponses dans Google Sheets', wide: true, body: `<div class="stack small">
        <p style="margin:0">À faire une seule fois (le même script sert les années suivantes) :</p>
        <ol style="margin:0;padding-left:20px;line-height:1.6">
          <li>Ouvrez Google Sheets et créez une feuille, par exemple « École des pionniers — réponses ».</li>
          <li>Menu <b>Extensions › Apps Script</b>. Effacez le contenu affiché, puis collez le script ci-dessous (bouton « Copier le script ») et cliquez sur 💾 <b>Enregistrer</b>.</li>
          <li>Cliquez sur <b>Déployer › Nouveau déploiement</b>, roue dentée › <b>Application Web</b>. Exécuter en tant que : <b>Moi</b> ; Qui a accès : <b>Tout le monde</b>. Cliquez sur <b>Déployer</b> et acceptez les autorisations demandées par Google (c’est votre propre script).</li>
          <li>Copiez l’<b>URL de l’application Web</b> (elle finit par /exec) et collez-la dans Mon Bureau, champ « Adresse de l’application web ».</li>
          <li>Cliquez sur « Tester l’enregistrement » : une ligne de test doit apparaître dans l’onglet « ${api.esc(E.onglet || 'Réponses ESP')} » de votre feuille (vous pouvez l’effacer).</li></ol>
        <details ${E.webApp ? 'open' : ''}><summary><b>Script déjà installé ?</b> (par exemple après avoir supprimé et recréé l’école)</summary>
          <p style="margin:6px 0">Collez l’adresse /exec dans Mon Bureau. Puis, dans Apps Script, copiez la clé de la 3e ligne (<code>const CLE = '…';</code>, seulement les lettres et chiffres entre apostrophes) et collez-la ici : inutile de redéployer.</p>
          <label class="field" style="margin:0"><span>Clé de votre script</span><input type="text" id="scK" value="${api.esc(X.cleWeb(E))}" style="font-family:monospace"></label></details>
        <textarea id="scT" readonly style="width:100%;min-height:220px;font-family:monospace;font-size:12px">${api.esc(X.script(E))}</textarea>
        <p class="muted" style="margin:0">Les réponses restent dans votre compte Google : les élèves peuvent seulement ajouter une ligne, ils ne voient pas les réponses des autres. La clé de lecture du script n’est connue que de votre application ; elle n’est pas dans le lien des invitations.</p></div>`,
        actions: [{label: 'Copier le script', onClick: b => { const k = api.$('#scK', b).value.trim(); if (/^[0-9a-f]{8,64}$/i.test(k) && k !== X.cleWeb(E)) { X.web().cle = k; E.cleWeb = k; api.$('#scT', b).value = X.script(E); } const t = api.$('#scT', b); t.select(); try { document.execCommand('copy'); } catch (e) { /* rien */ } navigator.clipboard?.writeText(t.value).catch(() => {}); api.toast('Script copié : collez-le dans Apps Script'); return false; }}, {label: 'Fermer', kind: 'primary', onClick: b => { const k = api.$('#scK', b).value.trim().replace(/^['"]|['"];?$/g, '');
          if (k && k !== X.cleWeb(E)) { if (!/^[0-9a-f]{8,64}$/i.test(k)) { api.toast('Clé incorrecte : seulement les lettres et chiffres entre apostrophes', 'error'); return false; } X.web().cle = k; E.cleWeb = k; api.toast('Clé enregistrée : cliquez sur « Tester l’enregistrement »'); }
          return true; }}]});
      save();
    });
    api.$('#sTest', el)?.addEventListener('click', async () => {
      // compte les lignes avant et après l'envoi d'une ligne d'essai : seule une ligne réellement ajoutée prouve que l'enregistrement marche
      const lire = async () => { const j = await (await fetch(`${E.webApp}?cle=${encodeURIComponent(X.cleWeb(E))}&onglet=${encodeURIComponent(E.onglet || '')}&t=${Date.now()}`, {cache: 'no-store'})).json(); if (j.erreur) throw new Error('clé'); return (j.lignes || []).length; };
      try { const n1 = await lire(); let rep = '';
        try { rep = (await (await fetch(E.webApp, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({onglet: E.onglet || '', ref: 'TEST', nom: 'Essai Mon Bureau', classe: '—', presence: 'test', remarques: 'ligne de test, vous pouvez l’effacer'})})).text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140); }
        catch (e) { await fetch(E.webApp, {method: 'POST', mode: 'no-cors', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({onglet: E.onglet || '', ref: 'TEST', nom: 'Essai Mon Bureau', classe: '—', presence: 'test'})}).catch(() => {}); rep = 'réponse illisible'; }
        await new Promise(r => setTimeout(r, 1500));
        const n2 = await lire();
        if (n2 > n1) api.toast(`Tout fonctionne : une ligne de test vient d’être ajoutée à votre feuille (${n2 - 1} lignes).`);
        else api.toast(`La feuille se lit, mais la ligne de test n’a PAS été ajoutée (réponse du script : « ${rep || 'vide'} »). Mettez à jour la version déployée : Apps Script › Déployer › Gérer les déploiements › ✏️ › Nouvelle version › Déployer.`, 'error');
      } catch (err) { api.toast(err.message === 'clé' ? 'Le script répond mais la clé ne correspond pas : « Revoir l’installation » › « Script déjà installé ? ».' : 'Le script ne répond pas : vérifiez l’adresse et « Qui a accès : Tout le monde ». (' + err.message + ')', 'error'); }
    });
    api.$('#sDiag', el)?.addEventListener('click', async () => {
      const lignes = [], ok = t => lignes.push(`<li>✅ ${t}</li>`), ko = t => lignes.push(`<li>❌ ${t}</li>`), info = t => lignes.push(`<li>ℹ️ ${t}</li>`);
      const url = (E.webApp || '').trim(); let tableau = '';
      /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) ? ok('Adresse du script au bon format (…/exec)') : ko(`Adresse du script inhabituelle : « ${api.esc(url)} ». Elle doit commencer par https://script.google.com/macros/s/ et finir par /exec (pas l’adresse de la feuille, ni /dev).`);
      const ex = avecClasse()[0], l = ex ? X.lien(E, ex) : '';
      if (ex) { const w = new URLSearchParams(l.split('#')[1] || '').get('w'); w === url ? ok('Les liens des invitations envoient bien les réponses à ce script') : ko(`Les liens des invitations ne pointent pas vers ce script (${api.esc(w || 'aucun')}).`); }
      if (E.eleves.some(p => p.envoye)) info('Si des invitations ont été produites <b>avant</b> que l’adresse du script soit enregistrée, leurs QR codes ne savent pas où enregistrer : produisez-les de nouveau.');
      try {
        const r = await fetch(`${url}?cle=${encodeURIComponent(X.cleWeb(E))}&onglet=${encodeURIComponent(E.onglet || '')}&t=${Date.now()}`, {cache: 'no-store'}), txt = await r.text();
        let j = null; try { j = JSON.parse(txt); } catch (e) { /* page HTML */ }
        if (!j) ko(`Le script ne répond pas comme prévu (statut ${r.status}). Le plus souvent : déploiement avec « Qui a accès » autre que <b>Tout le monde</b>, ou script modifié sans « Nouvelle version » dans « Gérer les déploiements ».`);
        else if (j.erreur) ko('Le script répond, mais refuse la clé : la clé de Mon Bureau n’est pas celle du script. « Revoir l’installation » › « Script déjà installé ? » : collez la clé de la 3e ligne du script (const CLE = \'…\').');
        else {
          const [H, ...rows] = j.lignes || [];
          ok(`Le script répond et accepte la clé : ${rows.length} ligne${rows.length > 1 ? 's' : ''} dans l’onglet « ${api.esc(E.onglet || 'Réponses ESP')} »`);
          // essai d'écriture : une ligne « TEST » est envoyée comme le ferait un formulaire, puis la feuille est relue
          let rep = '';
          try { const pr = await fetch(url, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({onglet: E.onglet || '', ref: 'TEST', nom: 'Essai Mon Bureau', classe: '—', presence: 'test', remarques: 'diagnostic, vous pouvez effacer cette ligne'})}); rep = (await pr.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160); }
          catch (e) { rep = 'réponse illisible (' + e.message + ')'; try { await fetch(url, {method: 'POST', mode: 'no-cors', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({onglet: E.onglet || '', ref: 'TEST', nom: 'Essai Mon Bureau', classe: '—', presence: 'test', remarques: 'diagnostic'})}); } catch (e2) { /* rien */ } }
          await new Promise(res => setTimeout(res, 1500));
          const j2 = await (await fetch(`${url}?cle=${encodeURIComponent(X.cleWeb(E))}&onglet=${encodeURIComponent(E.onglet || '')}&t=${Date.now()}`, {cache: 'no-store'})).json(), n2 = (j2.lignes || []).length - 1;
          if (n2 > rows.length) ok(`Le script enregistre bien : la ligne d’essai a été ajoutée (${n2} lignes maintenant). Les formulaires des élèves peuvent donc s’enregistrer.`);
          else ko(`Le script n’a pas enregistré la ligne d’essai (réponse : « ${api.esc(rep || 'vide')} »). Le plus souvent, la version déployée n’est pas celle du script affiché : dans Apps Script, collez le script de « Revoir l’installation », enregistrez, puis Déployer › Gérer les déploiements › ✏️ › Version : <b>Nouvelle version</b> › Déployer.`);
          if (!rows.length) ko('La feuille ne contient aucune réponse : les formulaires n’arrivent pas jusqu’au script. Vérifiez « Qui a accès : Tout le monde » (et non « Tout le monde disposant d’un compte Google »), puis faites un essai avec « Voir le formulaire ».');
          const col = Object.fromEntries((H || []).map((h, i) => [X.N(h), i]));
          if (!('ref' in col) || !('nom' in col)) ko(`Colonnes inattendues : ${api.esc((H || []).join(' | '))}`);
          const der = rows.slice(-8).reverse();
          tableau = der.length ? `<table class="list small"><thead><tr><th>Reçu le</th><th>Réf</th><th>Nom</th><th>Présence</th><th>Élève trouvé ?</th></tr></thead><tbody>${der.map(r => { const ref = String(r[col.ref] ?? ''), nom = String(r[col.nom] ?? '');
            const p = X.trouver(E, {ref, nom});
            return `<tr><td>${api.esc(String(r[col['recu le']] ?? ''))}</td><td>${api.esc(ref)}</td><td>${api.esc(nom)}</td><td>${api.esc(String(r[col.presence] ?? ''))}</td><td>${ref === 'TEST' ? 'essai' : p ? '✅ ' + api.esc(X.nomOf(p)) : '❌ aucun'}</td></tr>`; }).join('')}</tbody></table>` : '';
        }
      } catch (err) { ko(`Impossible de joindre le script (${api.esc(err.message)}). Vérifiez la connexion internet et l’adresse.`); }
      await api.modal({title: 'Diagnostic — feuille Google Sheets', wide: true, body: `<ul style="list-style:none;padding:0;margin:0;line-height:1.7">${lignes.join('')}</ul>${tableau ? `<p class="small muted" style="margin:10px 0 4px">Dernières lignes de la feuille :</p>${tableau}` : ''}`, actions: [{label: 'Fermer', kind: 'primary', value: true}]});
    });
    api.$('#sGet', el)?.addEventListener('click', async () => {
      try { const r = await X.recupererSheet(E); save(); draw();
        api.toast(`${r.ok} élève${r.ok > 1 ? 's' : ''} avec une réponse (${r.n} ligne${r.n > 1 ? 's' : ''} dans la feuille) · ${r.maj} réponse${r.maj > 1 ? 's' : ''} nouvelle${r.maj > 1 ? 's' : ''} ou modifiée${r.maj > 1 ? 's' : ''}`);
        const inc = r.inconnus.filter(x => x !== 'TEST' && !/^Essai Mon Bureau$/.test(x)); if (inc.length) api.toast(`Élève introuvable : ${inc.join(', ')}`, 'error'); }
      catch (err) { api.toast('Récupération impossible : ' + err.message, 'error'); }
    });
    el.querySelectorAll('[data-qq]').forEach(c => c.onchange = () => { E.questions = [...el.querySelectorAll('[data-qq]')].filter(x => x.checked).map(x => x.dataset.qq).join(''); save(); });
    const avecClasse = () => A.filter(p => X.classeOf(E, p)).sort((a, b) => E.classes.indexOf(X.classeOf(E, a)) - E.classes.indexOf(X.classeOf(E, b)) || String(a.asm).localeCompare(String(b.asm), 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    const verifier = async () => { const manque = [];
      for (const C of E.classes.filter(c => A.some(p => p.classe === c.id))) { if (!C.debut) manque.push(`dates de ${C.code}`); if (!C.salle) manque.push(`salle de ${C.code}`); if ((C.formateurs || []).filter(Boolean).length < 2) manque.push(`2e formateur de ${C.code}`); }
      if (!E.limite) manque.push('date limite de réponse');
      if (E.lienMode === 'monbureau' && !X.reponseMail(E)) manque.push('mail qui reçoit les réponses');
      if (E.lienMode === 'sheet' && !E.webApp) manque.push('adresse de l’application web Google (installation)');
      if (E.lienMode === 'perso' && !E.lienPerso) manque.push('adresse de votre formulaire');
      return !manque.length || api.confirm(`Il manque : ${manque.join(', ')}. Produire quand même les invitations ?`); };
    api.$('#sPrev', el)?.addEventListener('click', async () => { const p = avecClasse()[0]; try { api.download('Aperçu - ' + X.lettreNom(E, p), new Blob([await X.lettreBytes(E, p)], {type: 'application/pdf'})); } catch (err) { console.error(err); api.toast('Erreur PDF : ' + err.message, 'error'); } });
    api.$('#sForm', el)?.addEventListener('click', () => { if (E.lienMode === 'sheet' && !E.webApp) api.toast('Aperçu : le script Google n’est pas encore installé (« Installer (une seule fois)… »). Le formulaire s’affiche tel que les élèves le verront, mais rien ne sera enregistré.');
      // aperçu général : ni nom ni référence d'élève (les réponses envoyées depuis l'aperçu ne sont rattachées à personne)
      const ex = avecClasse()[0]; window.open(X.lien(E, {...ex, id: 'TEST', ident: 'TEST', prenom: '', nom: ''}), '_blank');
      api.toast('Aperçu général du formulaire : une réponse envoyée d’ici n’est rattachée à aucun élève. Pour essayer avec un élève, utilisez 🔗 sur sa ligne.'); });
    const marquer = L => { const d = new Date().toISOString().slice(0, 10); for (const p of L) p.envoye = d; save(); };
    api.$('#sZip', el)?.addEventListener('click', async () => {
      if (!await verifier()) return; const L = avecClasse();
      api.toast(`Préparation de ${L.length} invitations…`);
      try { const entries = []; for (const p of L) entries.push({name: `${X.classeOf(E, p).code}/${X.lettreNom(E, p)}`.replace(/[\\:*?"<>|]/g, '-'), bytes: new Uint8Array(await X.lettreBytes(E, p))});
        api.download(App.pdf.fileName(`Invitations École des pionniers ${E.annee}`) + '.zip', new Blob([await App.files.zip(entries)], {type: 'application/zip'})); marquer(L); draw(); }
      catch (err) { console.error(err); api.toast('Erreur : ' + err.message, 'error'); }
    });
    api.$('#sPrint', el)?.addEventListener('click', async () => {
      if (!await verifier()) return;
      try { const {PDFDocument} = window.PDFLib;
        for (const C of E.classes) { const L = avecClasse().filter(p => p.classe === C.id); if (!L.length) continue;
          const out = await PDFDocument.create();
          for (const p of L) { const d = await PDFDocument.load(await X.lettreBytes(E, p)); for (const pg of await out.copyPages(d, d.getPageIndices())) out.addPage(pg); }
          api.download(App.pdf.fileName(`Invitations ${C.code} ${E.annee}`) + '.pdf', new Blob([await out.save()], {type: 'application/pdf'})); marquer(L); }
        draw(); } catch (err) { console.error(err); api.toast('Erreur : ' + err.message, 'error'); }
    });
    // ---- réponses ----
    api.$('#sColle', el).onclick = async () => {
      const t = await api.modal({title: 'Coller des réponses', body: `<p class="small muted">Copiez le texte d’un ou plusieurs mails de réponse (lignes « Réf : … », « Présence : … ») et collez-le ici.</p><textarea id="cT" style="width:100%;min-height:260px"></textarea>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Enregistrer', kind: 'primary', onClick: b => api.$('#cT', b).value}]});
      if (!t) return;
      const r = X.lireReponses(E, t); save(); draw();
      api.toast(r.ok ? `${r.ok} réponse${r.ok > 1 ? 's' : ''} enregistrée${r.ok > 1 ? 's' : ''}` : 'Aucune réponse reconnue', r.ok ? undefined : 'error');
      if (r.inconnus.length) api.toast(`Élève introuvable : ${r.inconnus.join(', ')}`, 'error');
    };
    api.$('#sList', el)?.addEventListener('click', async () => { try { api.download(App.pdf.fileName(`Classes École des pionniers ${E.annee}`) + '.pdf', new Blob([await X.classesPdf(E)], {type: 'application/pdf'})); } catch (err) { console.error(err); api.toast('Erreur PDF : ' + err.message, 'error'); } });
  }
});
