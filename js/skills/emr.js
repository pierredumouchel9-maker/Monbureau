'use strict';
/* École du ministère du Royaume (EMR) : une session pour les anciens et/ou une session pour les assistants.
   Les programmes officiels (Word) sont importés par l'utilisateur et gardés chiffrés ; le code n'en contient rien.
   Formateurs : anciens uniquement (codes A, RC, An du programme) ; parties communes aux deux sessions = mêmes formateurs.
   Sorties : programme Word complété (même document, noms remplis), lettres d'attribution PDF avec l'heure de répétition Zoom. */
App.fields.register('emr', 'École du ministère du Royaume', [
  {key: 'emr_annee', label: 'Année de l’école'}, {key: 'emr_salle', label: 'Salle du Royaume'}, {key: 'emr_lieu', label: 'Lieu (« salle du Royaume de … »)'}, {key: 'emr_adresse', label: 'Adresse de la salle'},
  {key: 'emr_dates', label: 'Dates des sessions'}, {key: 'emr_date_anciens', label: 'Date — session des anciens'}, {key: 'emr_date_assistants', label: 'Date — session des assistants'},
  {key: 'emr_parties', label: 'Parties attribuées (une ligne par partie)'}, {key: 'emr_repet_date', label: 'Date des répétitions'}, {key: 'emr_repet_heure', label: 'Heure de répétition (formateur)'},
  {key: 'emr_zoom', label: 'N° Zoom'}, {key: 'emr_code', label: 'Code secret Zoom'}
], ({emr}) => emr ? App.emr.values(emr.E, emr.f) : {});

App.emr = (() => {
  const api = App.api;
  const store = () => api.moduleData('emr', {ecoles: []});
  const PUBLIC = {anciens: 'École des anciens', assistants: 'École des assistants'};
  const N = s => api.norm(String(s || '')).replace(/[«»"“”'’.:,!?]/g, ' ').replace(/\s+/g, ' ').trim();
  // une session peut se tenir sur deux dates (même programme, mêmes formateurs)
  const datesOf = S => [S?.date, S?.date2].filter(Boolean).sort();
  function datesTxt(S, art = 'le') {
    const L = datesOf(S); if (!L.length) return ''; if (L.length === 1) return `${art} ${longDate(L[0])}`;
    const [a, b] = L.map(d => new Date(d + 'T12:00')), wd = d => d.toLocaleDateString('fr-FR', {weekday: 'long'}), mo = d => d.toLocaleDateString('fr-FR', {month: 'long'}), j = d => d.getDate() === 1 ? '1er' : d.getDate();
    if (wd(a) === wd(b) && a.getFullYear() === b.getFullYear()) return a.getMonth() === b.getMonth() ? `les ${wd(a)}s ${j(a)} et ${j(b)} ${mo(b)} ${b.getFullYear()}` : `les ${wd(a)}s ${j(a)} ${mo(a)} et ${j(b)} ${mo(b)} ${b.getFullYear()}`;
    return `${art} ${longDate(L[0])} et ${art} ${longDate(L[1])}`;
  }
  const longDate = iso => { if (!iso) return ''; const t = new Date(iso + 'T12:00').toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}); return t; };
  const hFmt = h => { const m = /(\d{1,2})\s*[.:h]\s*(\d{2})/.exec(String(h || '')); return m ? `${+m[1]}h${m[2]}` : String(h || ''); };
  const toMin = hm => { const m = /(\d{1,2})\s*[h:.]\s*(\d{0,2})/.exec(String(hm || '')); return m ? +m[1] * 60 + (+m[2] || 0) : null; };
  const fmtH = m => m == null ? '' : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
  const nomOf = p => [p.prenom, (p.nom || '').toUpperCase()].filter(Boolean).join(' ');
  const keyOf = p => N(`${p.nom} ${p.prenom}`);
  const prof = () => api.data.settings.profil || {};
  const isMe = p => { const m = prof(); return !!(m.nom && N(p.nom) === N(m.nom) && (!m.prenom || N(p.prenom) === N(m.prenom))); };
  const moi = () => { const m = prof(), code = api.data.settings.circo?.code || ''; return m.nom ? {nom: m.nom.toUpperCase(), prenom: m.prenom || '', asm: code ? `RC ${code}` : 'Responsable de circonscription'} : null; };
  const isA = (S, p) => !!(S.formateurA && p.nom && [N(`${p.prenom} ${p.nom}`), N(`${p.nom} ${p.prenom}`)].includes(N(S.formateurA)));

  /* ---------- Lecture du programme Word ---------- */
  async function parseDocx(file) {
    const z = await App.files.unzip(await file.arrayBuffer()), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const doc = new DOMParser().parseFromString(await z.text('word/document.xml'), 'application/xml');
    const txt = n => [...n.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
    const all = txt(doc), pub = /assistants/i.test(all.slice(0, 200)) ? 'assistants' : /anciens/i.test(all.slice(0, 200)) ? 'anciens' : '';
    const an = (/Royaume\s*(\d{4})/.exec(all) || [])[1] || '';
    const parts = []; let groupe = '', partie = 1, slot = 0;
    for (const tr of doc.getElementsByTagNameNS(W, 'tr')) {
      const cells = [...tr.getElementsByTagNameNS(W, 'tc')].map(txt);
      const line = cells.join(' | ');
      if (/^Heure\b/i.test(cells[0] || '') || cells.some(c => /^Partie\s*\d/i.test(c) && cells.includes('Durée'))) { const m = /Partie\s*(\d)/i.exec(line); if (m) partie = +m[1]; continue; }
      const ex = cells.find(c => /^Exposé en/i.test(c)); if (ex) { groupe = ex.replace(/^Exposé en [^:]*:\s*/i, '').trim(); parts.push({type: 'groupe', titre: ex, partie}); continue; }
      const iH = cells.findIndex(c => /^\d{1,2}[.:h]\d{2}$/.test(c)); if (iH < 0) continue;
      const n = /^\d{1,2}$/.test(cells[iH - 1] || '') ? cells[iH - 1] : '';
      if (!n) groupe = '';
      const titre = cells[iH + 1] || '', duree = +((/(\d+)\s*min/.exec(cells[iH + 2] || '') || [])[1] || 0), code = n ? (cells[iH + 3] || '') : '';
      const hasName = cells.some(c => /\[Name\]/i.test(c));
      parts.push({id: api.uid(), type: n ? 'sujet' : /pause/i.test(titre) ? 'pause' : 'cantique', n, heure: cells[iH], titre, duree, code, groupe: n ? groupe : '', partie, slot: hasName ? slot++ : null, nom: '', prenom: '', asm: ''});
    }
    return {pub, annee: an, parts};
  }
  // Programme Word complété : les « [Name] » remplacés par les formateurs, le lieu et la date de la session
  async function filledDocx(E, S) {
    const blob = await api.docs.blob(S.docId); if (!blob) throw new Error('Le programme Word de cette session n’est plus disponible : importez-le de nouveau.');
    const z = await App.files.unzip(await blob.arrayBuffer()), x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const names = []; for (const p of S.parts) if (p.slot !== null && p.slot !== undefined) names[p.slot] = p.nom ? nomOf(p) : '';
    const runRe = tag => new RegExp(`<w:r\\b[^>]*>(?:(?!</w:r>)[\\s\\S])*?\\[${tag}\\](?:(?!</w:r>)[\\s\\S])*?</w:r>`, 'g');
    const put = (run, tag, v) => v ? run.replace(/<w:color w:val="FF0000"\/>/, '').replace(`[${tag}]`, x(v)) : run;
    let k = 0, xmlS = await z.text('word/document.xml');
    // sous le titre de chaque sujet : interviews, démonstrations, vidéos, participation de l'auditoire
    const cellTxt = c => (c.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/[\u00a0\u202f\s]+/g, ' ').trim();
    const avec = S.parts.filter(p => p.type === 'sujet' && partsOf(p).length);
    if (avec.length) xmlS = xmlS.replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, row => {
      const cells = row.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || [];
      for (const c of cells) { const t = cellTxt(c), p = avec.find(q => t === q.titre.replace(/\s+/g, ' ').trim()); if (!p) continue;
        // même retrait et même police que le titre (sans la puce), petit italique gris
        const ps = c.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [], last = ps.at(-1) || '';
        let pPr = (/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(last) || ['<w:pPr></w:pPr>'])[0].replace(/<w:numPr>[\s\S]*?<\/w:numPr>/, '').replace(/<w:spacing[^>]*\/>/, '').replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, '');
        if (/<w:numPr>/.test(last)) { const ind = /<w:ind [^>]*\/>/.exec(pPr); const left = ind && /w:(?:left|start)="(\d+)"/.exec(ind[0]); pPr = pPr.replace(/<w:ind [^>]*\/>/, '').replace('<w:pPr>', `<w:pPr><w:ind w:left="${left ? left[1] : 720}"/>`); }
        pPr = pPr.replace('<w:pPr>', '<w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>');
        const fonts = (/<w:rFonts [^>]*\/>/.exec(c) || [''])[0];
        const para = `<w:p>${pPr}<w:r><w:rPr>${fonts}<w:i/><w:color w:val="555555"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr><w:t xml:space="preserve">${x(partsCourt(p))}</w:t></w:r></w:p>`;
        return row.replace(c, c.replace(/<\/w:tc>$/, para + '</w:tc>')); }
      return row; });
    xmlS = xmlS.replace(runRe('Name'), run => put(run, 'Name', names[k++]));
    xmlS = xmlS.replace(runRe('Class location'), run => put(run, 'Class location', [E.salle, E.adresse].filter(Boolean).join(' — ')));
    xmlS = xmlS.replace(runRe('Class date'), run => put(run, 'Class date', datesOf(S).map(longDate).join(' et ')));
    const entries = [];
    for (const name of z.names) entries.push({name, bytes: name === 'word/document.xml' ? new TextEncoder().encode(xmlS) : await z.bytes(name)});
    return App.files.zip(entries);
  }

  /* ---------- Formateurs, parties communes, répétitions ---------- */
  const sessions = E => (E.sessions || []).slice().sort((a, b) => (datesOf(a)[0] || '9').localeCompare(datesOf(b)[0] || '9') || a.pub.localeCompare(b.pub));
  const sujets = S => (S.parts || []).filter(p => p.type === 'sujet');
  // partie de l'autre session qui porte le même titre (parties communes)
  // même titre (guillemets, ponctuation et majuscules ignorés) ; le titre de l'exposé départage s'il y a plusieurs candidats
  // sessions reliées : celles de la même école et celles d'une autre école de la même année
  const reliees = E => [...(E.sessions || []), ...store().ecoles.filter(e => e !== E && String(e.annee || '') === String(E.annee || '')).flatMap(e => e.sessions || [])];
  const commune = (E, S, p) => { for (const o of reliees(E)) if (o !== S && o.pub !== S.pub) { const c = sujets(o).filter(x => N(x.titre) === N(p.titre));
    const q = c.find(x => N(x.groupe) === N(p.groupe)) || (c.length === 1 ? c[0] : null); if (q) return q; } return null; };
  // parties communes : un formateur (et ses participations) choisi dans une session est repris là où l'autre est vide
  function syncCommunes(E) {
    if (E.lier === false) return 0; let n = 0;
    for (const S of reliees(E)) for (const p of sujets(S)) { const q = commune(E, S, p); if (!q) continue;
      if (!p.nom && q.nom) { Object.assign(p, {nom: q.nom, prenom: q.prenom, asm: q.asm}); n++; }
      if (!(p.parts || []).length && (q.parts || []).length) p.parts = [...q.parts]; }
    return n;
  }
  // formateurs à qui écrire (ni le responsable de circonscription, ni le formateur envoyé par la filiale)
  function formateurs(E) {
    const map = new Map();
    for (const S of sessions(E)) for (const p of sujets(S)) {
      if (!p.nom || isMe(p) || isA(S, p)) continue;
      const k = keyOf(p); if (!map.has(k)) map.set(k, {key: k, nom: p.nom, prenom: p.prenom, asm: p.asm, parts: []});
      map.get(k).parts.push({S, p});
    }
    return [...map.values()];
  }
  // sujets distincts d'un formateur (une partie commune présentée aux deux sessions = un seul sujet à répéter)
  // participations (interviews, démonstrations) d'un sujet ; seuls ces sujets sont répétés par Zoom
  const partsOf = p => (p.parts ??= []);
  const AUD = 'Participation de l’auditoire';
  const PLUR = {Interview: 'interviews', 'Démonstration': 'démonstrations', 'Vidéo': 'vidéos'};
  const aRep = p => partsOf(p).filter(x => x === 'Interview' || x === 'Démonstration').length;   // vidéos et participation de l'auditoire ne se répètent pas
  const partsTxt = p => { const c = {}; for (const x of partsOf(p)) c[x] = (c[x] || 0) + 1;
    return Object.entries(c).map(([k, n]) => k === AUD ? 'participation de l’auditoire' : n > 1 ? `${n} ${PLUR[k] || k}` : `une ${k.toLowerCase()}`).join(' et '); };
  // libellé court pour le programme Word : « Interview · 2 vidéos · Participation de l’auditoire »
  const partsCourt = p => { const c = {}; for (const x of partsOf(p)) c[x] = (c[x] || 0) + 1; return Object.entries(c).map(([k, n]) => k !== AUD && n > 1 ? `${n} ${PLUR[k] || k}` : k).join(' · '); };
  // durée de répétition d'un formateur : par sujet distinct avec participation, 1 participation = durée de base, plusieurs = le double
  const repetMin = (E, f) => { const pas = Number(E.repetPas) || 10, vus = new Map();
    for (const {p} of f.parts) { const k = N(p.groupe + ' ' + p.titre), n = aRep(p); if (n) vus.set(k, Math.max(vus.get(k) || 0, n)); }
    return [...vus.values()].reduce((t, n) => t + (n > 1 ? 2 * pas : pas), 0); };
  function planRepet(E) {
    let t = toMin(E.repetDebut); if (t === null) return 0;
    E.repet ??= {}; let n = 0;
    for (const f of formateurs(E)) { const d = repetMin(E, f); if (!d) { delete E.repet[f.key]; continue; } E.repet[f.key] = fmtH(t); t += d; n++; }
    return n;
  }

  /* ---------- Lettres ---------- */
  const NEUTRE = '<p style="text-align:right">{{exp_entete}}</p><p style="text-align:right">Le {{date_jour}}</p><p>Objet : École du ministère du Royaume {{emr_annee}}</p><p>À : F. {{prenom}} {{nom}}</p><p><br></p><p>Cher {{prenom}},</p>'
    + '<p>L’École du ministère du Royaume se tiendra à la {{emr_lieu}}, {{emr_adresse}} : {{emr_dates}}.</p><p>Je te remercie de bien vouloir présenter la ou les parties suivantes :</p><p>• {{emr_parties}}</p>'
    + '<p>Une répétition par Zoom est prévue le {{emr_repet_date}} à {{emr_repet_heure}}.</p><p>• N° Zoom : {{emr_zoom}}</p><p>• Code secret : {{emr_code}}</p>'
    + '<p>Merci de me confirmer que tu acceptes cette attribution.</p><p><br></p><p>Ton frère dans la foi,</p><p>{{exp_prenom}} {{exp_nom}}</p>';
  const modele = E => E.lettre || NEUTRE;
  // « Renforcez votre amour pour Jésus » (titre d'exposé + partie) ; une partie commune présentée aux deux sessions = une seule ligne
  const sujetTxt = p => !p.groupe ? `« ${p.titre} »` : /[\p{L}]$/u.test(p.groupe.replace(/[\s\u00a0]+$/, '')) ? `« ${p.groupe} ${p.titre.replace(/^(Vos|Votre|Nos|Notre|Les|Le|La|L’|L'|Des|Ses|Son|Sa|Leurs?|Tes|Ton|Ta|Mes|Mon|Ma|Un|Une|Ceux|Celles?)\b/, w => w.toLowerCase())} »` : `${p.groupe} — « ${p.titre} »`;
  const quand = (S, p) => { const L = datesOf(S); return `${S.pub === 'anciens' ? 'école des anciens' : 'école des assistants'}${L.length === 1 ? ' du ' + longDate(L[0]) : L.length ? ' ' + datesTxt(S) : ''} à ${hFmt(p.heure)}`; };
  const lignes = f => { const out = []; for (const {S, p} of f.parts) { const k = N(p.groupe + ' ' + p.titre), o = out.find(x => x.k === k); if (o) o.q.push(quand(S, p)); else out.push({k, p, q: [quand(S, p)]}); }
    return out.map(x => `${sujetTxt(x.p)} (${x.p.duree} min)${partsOf(x.p).length ? ', avec ' + partsTxt(x.p) : ''} — ${x.q.join(' et ')}`); };
  function values(E, f) {
    const SS = sessions(E), d = pub => SS.find(s => s.pub === pub);
    const dd = S => { const L = datesOf(S); return L.length > 1 ? datesTxt(S) : L.length ? longDate(L[0]) : ''; };
    return {emr_annee: E.annee || '', emr_salle: E.salle || '', emr_lieu: !E.salle ? '' : /salle/i.test(E.salle) ? E.salle.replace(/^Salle/, 'salle') : `salle du Royaume de ${E.salle}`, emr_adresse: E.adresse || '',
      emr_dates: SS.filter(s => datesOf(s).length && (!f || f.parts.some(x => x.S === s || x.S?.id === s.id))).map(s => `${dd(s)} (${s.pub === 'anciens' ? 'anciens' : 'assistants'})`).join(' ; '),
      emr_date_anciens: dd(d('anciens')), emr_date_assistants: dd(d('assistants')),
      emr_parties: f ? lignes(f).join('\n') : '', emr_repet_date: longDate(E.repetDate),
      emr_repet_heure: f ? (E.repet || {})[f.key] || '' : '', emr_zoom: E.zoom || '', emr_code: E.code || ''};
  }
  // le paragraphe qui contient {{emr_parties}} est répété, une fois par partie attribuée
  const expandParts = (html, f, E) => html.replace(/<p([^>]*)>((?:(?!<\/p>)[\s\S])*?)\{\{\s*emr_parties\s*\}\}((?:(?!<\/p>)[\s\S])*?)<\/p>/,
    (m, at, a, b) => lignes(f).map(t => `<p${at}>${a}${api.esc(t)}${b}</p>`).join(''));
  async function lettreBytes(E, f) {
    const X = App.reunionPP, base = modele(E).replace(/<!--mf1-->/, '').replace(/ ?<img src="data:image[^>]+>/, '');
    let src = expandParts(base, f, E);
    // pas d'interview ni de démonstration : pas de répétition, les paragraphes Zoom sont retirés
    if (!(E.repet || {})[f.key]) src = src.replace(/<p[^>]*>(?:(?!<\/p>)[\s\S])*?\{\{\s*emr_(?:repet_date|repet_heure|zoom|code)\s*\}\}(?:(?!<\/p>)[\s\S])*?<\/p>/g, '');
    const html = App.pdf.merge(X.styleLetter(src, E.presentation), App.fields.values({person: {prenom: f.prenom, nom: f.nom, assemblee: f.asm, civilite: 'Frère'}, emr: {E, f}}));
    return X.onePage(html, `École du ministère du Royaume — ${nomOf(f)}`);
  }
  const lettreNom = (E, f) => App.pdf.fileName(`EMR ${E.annee || ''} - ${f.nom} ${f.prenom}`) + '.pdf';
  async function editLettre(E, redraw) {
    const chips = h => h.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (m, k) => `<span data-champ="${k}" contenteditable="false" style="background:#e7f0fd;color:#1d4f91;border-radius:4px;padding:0 4px">${api.esc(App.fields.label(k))}</span>`);
    const unchips = el => { const c = el.cloneNode(true); for (const x of c.querySelectorAll('[data-champ]')) x.replaceWith(`{{${x.dataset.champ}}}`); return c.innerHTML; };
    const flds = ['emr', 'personne', 'expediteur', 'dates'].flatMap(g => (App.fields.groups.find(x => x.id === g)?.fields || []).filter(f => g !== 'personne' || ['prenom', 'nom', 'assemblee'].includes(f.key)));
    const r = await api.modal({title: 'Lettre d’attribution aux formateurs', wide: true, body: `<div class="stack">
      <div class="row small" style="flex-wrap:wrap"><button class="btn" data-cmd="bold"><b>G</b></button><button class="btn" data-cmd="italic"><i>I</i></button><button class="btn" data-cmd="underline"><u>S</u></button>
        <button class="btn" data-cmd="justifyLeft">⟸</button><button class="btn" data-cmd="justifyCenter">≡</button><button class="btn" data-cmd="justifyRight">⟹</button><button class="btn" data-uni>Aa ✕ Uniformiser</button>
        <select id="eF" style="width:auto"><option value="">+ Insérer un champ…</option>${flds.map(f => `<option value="${f.key}">${api.esc(f.label)}</option>`).join('')}</select></div>
      <div id="eEd" contenteditable="true" style="border:1px solid var(--line);border-radius:8px;padding:18px 22px;min-height:380px;max-height:60vh;overflow:auto;background:#fff;color:#111;font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.45">${chips(modele(E).replace(/<!--mf1-->/, ''))}</div>
      <p class="small muted" style="margin:0">Les étiquettes bleues sont remplacées pour chaque formateur. Le paragraphe qui contient « Parties attribuées » est répété : une ligne par partie (session, date, heure, sujet, durée).</p></div>`,
      actions: [{label: 'Annuler', value: null}, ...(E.lettre ? [{label: 'Modèle neutre', value: 'reset'}] : []), {label: 'Enregistrer', kind: 'primary', onClick: b => unchips(api.$('#eEd', b))}],
      onMount: b => {
        b.querySelectorAll('[data-cmd]').forEach(x => x.addEventListener('mousedown', e => { e.preventDefault(); document.execCommand(x.dataset.cmd); }));
        b.querySelectorAll('[data-uni]').forEach(x => x.addEventListener('mousedown', e => { e.preventDefault(); window.uniformiser(api.$('#eEd', b)); }));
        api.$('#eF', b).addEventListener('change', e => { const k = e.target.value; if (!k) return; api.$('#eEd', b).focus(); document.execCommand('insertHTML', false, chips(`{{${k}}}`) + '&nbsp;'); e.target.value = ''; });
      }});
    if (r === null || r === undefined) return;
    if (r === 'reset') delete E.lettre; else E.lettre = r;
    api.save(); redraw();
  }
  async function importLettre(E) {
    const file = await api.pickFile('.docx'); if (!file) return false;
    try { E.lettre = await App.files.docxToHtml(file); api.save(); api.toast('Lettre importée : placez les champs (formateur, parties, répétition…) avec « Modifier la lettre »'); return true; }
    catch (e) { api.toast('Lecture impossible : ' + e.message, 'error'); return false; }
  }
  return {datesOf, datesTxt, syncCommunes, partsOf, partsTxt, partsCourt, repetMin, store, PUBLIC, parseDocx, filledDocx, sessions, sujets, commune, formateurs, planRepet, values, lettreBytes, lettreNom, editLettre, importLettre, nomOf, keyOf, isMe, isA, moi, hFmt, longDate, N};
})();

App.registerSkill({
  id: 'emr', name: 'École du ministère du Royaume', icon: '📖', group: 'metier', order: 15, version: '1.0',
  description: 'EMR des anciens et des assistants : formateurs (anciens), programmes Word complétés, lettres et répétitions Zoom.',
  mount(el, api) {
    const X = App.emr, D = X.store(), st = App.emrState ??= {id: null};
    const draw = () => this.mount(el, api), save = () => api.save();
    const E = D.ecoles.find(e => e.id === st.id) || D.ecoles.at(-1); if (E) st.id = E.id;
    // « 2027 EMR anciens », « 2027 EMR assistants » ou « 2027 EMR anciens et assistants »
    const libE = e => { const p = ['anciens', 'assistants'].filter(k => (e.sessions || []).some(s => s.pub === k)); return `${e.annee || ''} EMR${p.length ? ' ' + p.join(' et ') : ''}`.trim(); };
    const head = `<div class="page-head"><div><h1>📖 École du ministère du Royaume</h1><p>Sessions des anciens et des assistants : formateurs, programmes complétés, lettres d’attribution et répétitions Zoom.</p></div></div>`;
    const newE = from => { const an = String(new Date().getMonth() >= 8 ? new Date().getFullYear() + 1 : new Date().getFullYear());
      const e = {id: api.uid(), annee: an, salle: from?.salle || '', adresse: from?.adresse || '', zoom: from?.zoom || '', code: '', repetDate: '', repetDebut: '', repetPas: from?.repetPas || 10, lier: true,
        presentation: from?.presentation || 'officielle', lettre: from?.lettre, sessions: [], repet: {}, retours: {}};
      D.ecoles.push(e); st.id = e.id; save(); return e; };
    const importProg = async (e, pubWanted) => {
      const file = await api.pickFile('.docx'); if (!file) return;
      let r; try { r = await X.parseDocx(file); } catch (err) { return api.toast('Lecture impossible : ' + err.message, 'error'); }
      if (!r.parts.some(p => p.type === 'sujet')) return api.toast('Ce document ne ressemble pas à un programme de l’École (tableau Heure / Durée / Code / Orateur introuvable).', 'error');
      const pub = pubWanted || r.pub || 'anciens';
      let S = e.sessions.find(s => s.pub === pub);
      const old = S ? Object.fromEntries(X.sujets(S).filter(p => p.nom).map(p => [X.N(p.groupe + ' ' + p.titre), p])) : {};
      if (S?.docId) { try { await api.docs.remove(S.docId); } catch (err) { console.warn(err); } }
      const docId = await api.docs.add(file, {module: 'emr', kind: 'emr-programme'});
      if (!S) { S = {id: api.uid(), pub, date: '', formateurA: ''}; e.sessions.push(S); }
      Object.assign(S, {docId, docName: file.name, parts: r.parts});
      for (const p of X.sujets(S)) { const o = old[X.N(p.groupe + ' ' + p.titre)]; if (o) Object.assign(p, {nom: o.nom, prenom: o.prenom, asm: o.asm, parts: o.parts || []}); }
      if (r.annee) e.annee = r.annee;
      // parties communes déjà attribuées dans l'autre session : mêmes formateurs
      X.syncCommunes(e);
      save(); api.toast(`${X.PUBLIC[pub]} : ${X.sujets(S).length} sujets lus dans « ${file.name} »`); draw();
      api.toast('Le programme est gardé, chiffré, dans l’application : vous pouvez supprimer le fichier de votre ordinateur si vous le souhaitez.');
    };
    if (!E) {
      el.innerHTML = `${head}<div class="card stack" style="max-width:720px"><strong>Commencer</strong>
        <p class="small muted" style="margin:0">Importez le programme Word de chaque session (« Emploi du temps pour les formateurs ») : les sujets, horaires, durées et codes formateurs (A, RC, An) sont repris. Vous choisissez ensuite les formateurs parmi les anciens de l’annuaire ; l’application remplit le programme Word et prépare les lettres d’attribution avec les répétitions Zoom.</p>
        <div class="row"><button class="btn primary" id="eImp">Importer un programme (Word)…</button><button class="btn" id="eNew">École vide</button></div></div>`;
      api.$('#eImp', el).onclick = async () => { const e = newE(); await importProg(e); if (!e.sessions.length) { D.ecoles.splice(D.ecoles.indexOf(e), 1); save(); draw(); } };
      api.$('#eNew', el).onclick = () => { newE(); draw(); };
      return;
    }
    E.sessions ??= []; E.repet ??= {}; E.retours ??= {};
    if (X.syncCommunes(E)) save();   // parties communes restées vides (écoles déjà saisies)
    const persons = api.data.persons, me = X.moi();
    const anciens = persons.filter(p => p.fonction === 'Ancien' && p.nom).sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr'));
    const ancienOf = p => anciens.find(a => X.keyOf(a) === X.keyOf(p));
    const warn = (S, p) => p.nom && !X.isMe(p) && !X.isA(S, p) && anciens.length && !ancienOf(p);
    const SS = X.sessions(E), F = X.formateurs(E);
    // retours négatifs : frères qui ont décliné l'attribution (gardés pour ne pas les reproposer)
    const REF = E.refus ??= [], refuse = k => REF.some(r => r.key === k);
    const twin = D.ecoles.find(e => e !== E && String(e.annee) === String(E.annee) && (e.sessions || []).some(s => !E.sessions.some(t => t.pub === s.pub)));
    const codeTip = {'A/RC*': 'Formateur A (envoyé par la filiale), sinon le responsable de circonscription', 'RC/An#': 'Responsable de circonscription si la filiale a envoyé un formateur, sinon un ancien', An: 'Un ancien'};
    const orateurVal = p => [(p.nom || '').toUpperCase(), p.prenom].filter(Boolean).join(' ');
    const sessCard = S => {
      const n = X.sujets(S), faits = n.filter(p => p.nom).length;
      return `<div class="card stack" data-s="${S.id}" style="margin-bottom:14px">
        <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div><strong style="font-size:1.1rem">${X.PUBLIC[S.pub]}</strong> <span class="pill">${faits}/${n.length} formateurs</span>
          <div class="small muted">${api.esc(S.docName || '')}</div></div>
          <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" data-reimp>Réimporter le programme…</button><button class="btn primary" data-docx>Programme complété (Word)</button><button class="btn ghost" data-sdel title="Retirer cette session">🗑</button></div></div>
        <div class="row" style="gap:10px;flex-wrap:wrap;align-items:end">
          <label class="field" style="margin:0"><span>Date de la session</span><input type="date" data-sf="date" value="${S.date || ''}"></label>
          <label class="field" style="margin:0" title="Même programme et mêmes formateurs, une seconde fois"><span>2e date (facultatif)</span><input type="date" data-sf="date2" value="${S.date2 || ''}"></label>
          <label class="field" style="margin:0;flex:1;min-width:240px"><span>Formateur A envoyé par la filiale (s’il y en a un)</span><input type="text" data-sf="formateurA" value="${api.esc(S.formateurA || '')}" placeholder="Prénom NOM — laisser vide sinon"></label>
          <button class="btn" data-auto title="Remplit les codes A/RC* et RC/An# selon qu’un formateur A a été envoyé ou non">Appliquer les codes A / RC</button></div>
        <div class="table-wrap"><table class="list zebra"><thead><tr><th>Heure</th><th>N°</th><th>Sujet</th><th style="text-align:right">Durée</th><th>Code</th><th>Formateur</th></tr></thead><tbody>
        ${S.parts.map((p, i) => p.type === 'groupe' ? `<tr><td></td><td></td><td colspan="4"><strong>${api.esc(p.titre)}</strong></td></tr>`
          : p.type !== 'sujet' ? `<tr class="muted${p.type === 'pause' || /pause|repas|d[ée]jeuner/i.test(p.titre || '') ? ' pause' : ''}"><td>${X.hFmt(p.heure)}</td><td></td><td colspan="2"${p.type === 'pause' ? ' style="font-weight:600"' : ''}>${api.esc(p.titre)} · ${p.duree} min</td><td></td><td></td></tr>`
          : `<tr data-i="${i}"><td>${X.hFmt(p.heure)}</td><td>${p.n}</td><td style="${p.groupe ? 'padding-left:22px' : ''}">${api.esc(p.titre)}${X.commune(E, S, p) ? ' <span class="pill" title="Partie commune aux deux sessions" style="background:#eef4fb">commune</span>' : ''}
              <div class="row" style="gap:4px;flex-wrap:wrap;margin-top:3px">${X.partsOf(p).map((x, j) => `<span class="pill" style="background:${x === 'Vidéo' ? '#e6f0fb' : x === 'Participation de l’auditoire' ? '#e8f5e9' : '#fdf1e3'};display:inline-flex;gap:4px;align-items:center">${x === 'Vidéo' ? '▶ ' : ''}${x}<button class="btn ghost" data-prm="${j}" style="padding:0 3px;min-height:0;line-height:1" title="Retirer">✕</button></span>`).join('')}
                <select data-padd style="width:auto;padding:1px 4px;font-size:.8rem"><option value="">+ interview / démo / vidéo / auditoire</option><option>Interview</option><option>Démonstration</option><option>Vidéo</option><option>Participation de l’auditoire</option></select></div></td>
            <td style="text-align:right;white-space:nowrap">${p.duree} min</td><td title="${api.esc(codeTip[p.code] || '')}"><span class="pill">${api.esc(p.code)}</span></td>
            <td><input type="text" data-o list="ePers" value="${api.esc(orateurVal(p))}" placeholder="${p.code === 'An' ? 'Ancien : NOM Prénom' : 'NOM Prénom'}" style="min-width:170px${warn(S, p) || (p.nom && refuse(X.keyOf(p))) ? ';border-color:#c0392b' : ''}">${p.nom && refuse(X.keyOf(p)) ? '<div class="small" style="color:#c0392b">⚠ a décliné cette école</div>' : warn(S, p) ? '<div class="small" style="color:#c0392b">⚠ pas ancien dans l’annuaire</div>' : !p.nom && REF.some(r => (r.parts || []).some(x => x.s === S.id && x.i === i)) ? '<div class="small" style="color:#b35c00">à réattribuer (désistement)</div>' : p.asm ? `<div class="small muted">${api.esc(p.asm)}</div>` : ''}</td></tr>`).join('')}
        </tbody></table></div></div>`;
    };
    el.innerHTML = `${head}
      <div class="row" style="margin-bottom:12px;gap:8px;flex-wrap:wrap">
        <select id="eSel" style="width:auto;font-weight:600">${D.ecoles.map(e => `<option value="${e.id}" ${e.id === E.id ? 'selected' : ''}>${api.esc(libE(e))}</option>`).join('')}</select>
        <button class="btn" id="eNew">+ Nouvelle école</button><button class="btn" id="eImp">Importer un programme (Word)…</button>
        <span style="flex:1"></span><button class="btn primary" id="eLet">Lettres aux formateurs (ZIP)</button></div>
      ${App.attrib.bandeau(SS.flatMap(x => [x.date, x.date2]).filter(Boolean).sort()[0], E, api)}
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;align-items:start;margin-bottom:14px">
        <div class="card stack"><strong>${api.esc(libE(E))}</strong>
          ${twin ? `<div class="notice small" style="margin:0">Une autre école ${api.esc(E.annee || '')} existe (${api.esc(libE(twin))}). Les parties communes sont déjà reliées entre les deux ; regroupez-les pour tout gérer sur une seule page (formateurs, lettres et répétitions communes). <button class="btn" id="eMerge" style="margin-left:6px">Regrouper les deux écoles</button></div>` : ''}
          <div class="form-grid">
            <label class="field"><span>Année</span><input type="text" data-ef="annee" value="${api.esc(E.annee || '')}"></label>
            <label class="field"><span>Salle du Royaume</span><input type="text" data-ef="salle" value="${api.esc(E.salle || '')}"></label>
            <label class="field wide"><span>Adresse</span><input type="text" data-ef="adresse" value="${api.esc(E.adresse || '')}"></label></div>
          <div class="row small" style="gap:8px;flex-wrap:wrap;align-items:center"><label class="row small"><input type="checkbox" id="eLier" ${E.lier !== false ? 'checked' : ''}> Mêmes formateurs pour les parties communes aux deux sessions</label>
            <button class="btn" id="eSync" title="Recopie les formateurs et participations d’une session à l’autre pour les parties communes encore vides">↻ Recopier maintenant</button></div></div>
        <div class="card stack"><strong>Répétitions par Zoom</strong>
          <div class="form-grid">
            <label class="field"><span>Date des répétitions</span><input type="date" data-ef="repetDate" value="${E.repetDate || ''}"></label>
            <label class="field"><span>Heure de la 1re répétition</span><input type="time" data-ef="repetDebut" value="${E.repetDebut || ''}"></label>
            <label class="field"><span>Durée pour 1 participation (min)</span><input type="number" min="5" step="5" data-ef="repetPas" value="${E.repetPas || 10}"></label>
            <label class="field"><span>N° Zoom</span><input type="text" data-ef="zoom" value="${api.esc(E.zoom || '')}"></label>
            <label class="field"><span>Code secret</span><input type="text" data-ef="code" value="${api.esc(E.code || '')}"></label></div>
          <p class="small muted" style="margin:0">Seuls les sujets avec une interview ou une démonstration sont répétés (ajoutez-les dans le programme avec « + interview / démo / vidéo / auditoire » ; les vidéos et la participation de l’auditoire ne demandent pas de répétition). Un créneau par formateur, dans l’ordre du programme : la durée de base pour une seule participation, le double s’il y en a plusieurs ; une partie commune aux deux sessions ne compte qu’une fois. Vous n’avez pas de créneau, ni le formateur A.</p></div></div>
      ${SS.length ? '' : '<div class="notice" style="margin-bottom:14px">Aucune session : importez le programme Word de l’école des anciens et/ou de l’école des assistants.</div>'}
      ${SS.map(sessCard).join('')}
      <datalist id="ePers">${me ? `<option value="${api.esc(me.nom + ' ' + me.prenom)}">Responsable de circonscription (${api.esc(me.asm)})</option>` : ''}${anciens.filter(p => !me || X.keyOf(p) !== X.keyOf(me)).map(p => `<option value="${api.esc((p.nom || '').toUpperCase() + ' ' + (p.prenom || ''))}">${api.esc(p.assemblee || '')}</option>`).join('')}</datalist>
      <div class="card stack"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Formateurs et lettres d’attribution (${F.length})</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="eCalc">↻ Calculer les horaires de répétition</button>
          <select id="ePres" style="width:auto">${Object.entries(App.reunionPP.PRESENTATIONS).map(([k, v]) => `<option value="${k}" ${k === (E.presentation || 'officielle') ? 'selected' : ''}>Présentation : ${api.esc(v.label || k)}</option>`).join('')}</select>
          <button class="btn" id="eEdit">Modifier la lettre</button><button class="btn" id="eImpL">Importer ma lettre (Word)…</button></div></div>
        ${F.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Formateur</th><th>Sujets</th><th>Répétition</th><th>Retours</th><th></th></tr></thead><tbody>
          ${F.map((f, i) => `<tr data-f="${i}" style="${E.retours[f.key] ? 'background:#eef8ef;box-shadow:inset 4px 0 0 #2e9e44' : 'background:#fff6e8;box-shadow:inset 4px 0 0 #e08a00'}"><td><strong>${api.esc(X.nomOf(f))}</strong><div class="small muted">${api.esc(f.asm || '')}</div></td>
            <td class="small">${f.parts.map(({S, p}) => `${S.pub === 'anciens' ? 'Anc.' : 'Ass.'} ${X.hFmt(p.heure)} · ${api.esc(p.titre)} (${p.duree} min)${X.partsOf(p).length ? ` · <span style="color:#b35c00">${api.esc(X.partsTxt(p))}</span>` : ''}`).join('<br>')}</td>
            <td>${X.repetMin(E, f) ? `<input type="text" data-rep value="${api.esc(E.repet[f.key] || '')}" placeholder="ex. 19h10" style="width:90px"><div class="small muted">${X.repetMin(E, f)} min</div>` : '<span class="small muted">pas de répétition</span>'}</td>
            <td><select data-ret style="width:auto;font-weight:600;${E.retours[f.key] ? 'background:#d6f0da;color:#1e6b2c' : 'background:#ffe3b8;color:#8a4b00'}"><option value="">⏳ En attente</option><option value="ok" ${E.retours[f.key] ? 'selected' : ''}>✔ Accepte</option><option value="non">✖ Décline…</option></select></td>
            <td><button class="btn" data-pdf>Lettre PDF</button></td></tr>`).join('')}</tbody></table></div>
          <div class="row small" style="gap:8px"><span class="pill" style="background:#d6f0da;color:#1e6b2c;font-weight:600">✔ ${((n) => `${n} ${n > 1 ? 'ont' : 'a'} accepté`)(F.filter(f => E.retours[f.key]).length)}</span>${F.some(f => !E.retours[f.key]) ? `<span class="pill" style="background:#ffe3b8;color:#8a4b00;font-weight:600">⏳ ${F.filter(f => !E.retours[f.key]).length} en attente</span>` : '<span class="small" style="color:#1e6b2c">Tous les formateurs ont répondu.</span>'}${REF.length ? `<span class="pill" style="background:#fbe1e1;color:#9b1c1c;font-weight:600">✖ ${REF.length} désistement${REF.length > 1 ? 's' : ''}</span>` : ''}</div>
          ${REF.length ? `<div class="stack" style="margin-top:6px"><strong class="small">Désistements</strong><div class="table-wrap"><table class="list"><thead><tr><th>Frère</th><th>Sujets</th><th>Motif</th><th>Le</th><th>Aujourd’hui</th><th></th></tr></thead><tbody>
            ${REF.map((r, j) => { const now = [...new Set((r.parts || []).map(x => { const S = E.sessions.find(t => t.id === x.s), q = S && S.parts[x.i]; return q ? (q.nom ? X.nomOf(q) : '') : null; }).filter(v => v !== null))];
              return `<tr data-r="${j}" style="background:#fdf2f2"><td><strong>${api.esc(X.nomOf(r))}</strong><div class="small muted">${api.esc(r.asm || '')}</div></td><td class="small">${(r.sujets || []).map(api.esc).join('<br>')}</td><td class="small">${api.esc(r.motif || '')}</td><td class="small">${r.date ? new Date(r.date + 'T12:00').toLocaleDateString('fr-FR') : ''}</td>
                <td class="small">${now.length && now.every(Boolean) ? `remplacé par <strong>${now.map(api.esc).join(', ')}</strong>` : '<span style="color:#c0392b;font-weight:600">à remplacer</span>' + (now.some(Boolean) ? ` (en partie : ${now.filter(Boolean).map(api.esc).join(', ')})` : '')}</td>
                <td>${now.length && now.every(Boolean) ? '' : '<button class="btn" data-rrep>Remplacer…</button>'} <button class="btn ghost" data-rdel title="Oublier ce désistement">✕</button></td></tr>`; }).join('')}</tbody></table></div></div>` : ''}` : '<p class="small muted" style="margin:0">Les formateurs apparaissent ici dès qu’ils sont attribués dans les programmes (sauf vous et le formateur A).</p>'}</div>`;

    // ---- Retours négatifs : le frère décline, ses sujets passent à un remplaçant (ou restent à réattribuer) ----
    const dejaFormateur = key => D.ecoles.filter(e => e !== E && X.formateurs(e).some(x => x.key === key)).map(e => e.annee).filter(Boolean).sort();
    const candidats = asm => { const pris = new Set(X.formateurs(E).map(x => x.key));
      return anciens.filter(a => !pris.has(X.keyOf(a)) && !refuse(X.keyOf(a)) && !(me && X.keyOf(a) === X.keyOf(me)))
        .map(a => ({a, ans: dejaFormateur(X.keyOf(a))}))
        .sort((x, y) => x.ans.length - y.ans.length || ((y.a.assemblee || '') === asm) - ((x.a.assemblee || '') === asm) || `${x.a.nom} ${x.a.prenom}`.localeCompare(`${y.a.nom} ${y.a.prenom}`, 'fr')); };
    const choixHtml = asm => `<label class="field"><span>Remplaçant</span><select id="dRem"><option value="">— plus tard : laisser ces sujets sans formateur —</option>${candidats(asm).map(({a, ans}, i) => `<option value="${i}">${api.esc((a.nom || '').toUpperCase() + ' ' + (a.prenom || ''))} · ${api.esc(a.assemblee || '')}${ans.length ? ` · formateur en ${ans.join(', ')}` : ' · jamais formateur'}</option>`).join('')}</select></label>
      <p class="small muted" style="margin:0">Proposés en premier : les anciens qui n’ont pas encore été formateurs, puis ceux de la même assemblée. Les frères déjà formateurs de cette école et ceux qui ont décliné ne sont pas proposés.</p>`;
    const attribuer = async (cibles, oldKey, a) => {
      const slot = oldKey ? E.repet[oldKey] : '';
      for (const {S, p} of cibles) Object.assign(p, a ? {nom: (a.nom || '').toUpperCase(), prenom: a.prenom || '', asm: a.assemblee || ''} : {nom: '', prenom: '', asm: ''});
      if (oldKey) { delete E.repet[oldKey]; delete E.retours[oldKey]; }
      if (!a) return;
      const nk = X.keyOf({nom: (a.nom || '').toUpperCase(), prenom: a.prenom || ''}); if (slot && !E.repet[nk]) E.repet[nk] = slot;
      save(); draw();
      const nf = X.formateurs(E).find(x => x.key === nk);
      if (nf && await api.confirm('Lettre d’attribution', `${X.nomOf(nf)} reprend ${cibles.length > 1 ? 'ces sujets' : 'ce sujet'}${slot ? ` et le créneau de répétition (${slot})` : ''}. Télécharger sa lettre d’attribution maintenant ?`, 'Télécharger'))
        try { api.download(X.lettreNom(E, nf), new Blob([await X.lettreBytes(E, nf)], {type: 'application/pdf'})); } catch (err) { console.error(err); api.toast('Erreur PDF : ' + err.message, 'error'); }
    };
    async function desister(f) {
      const titres = [...new Set(f.parts.map(({p}) => p.titre))];
      const r = await api.modal({title: `${X.nomOf(f)} décline l’attribution`, body: `<div class="stack">
        <div class="small">${titres.map(t => '• ' + api.esc(t)).join('<br>')}</div>
        <label class="field"><span>Motif (facultatif)</span><input type="text" id="dMot" placeholder="ex. indisponible à cette date, santé…"></label>
        ${choixHtml(f.asm || '')}</div>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Enregistrer le désistement', kind: 'primary', onClick: b => ({motif: api.$('#dMot', b).value.trim(), rem: api.$('#dRem', b).value})}]});
      if (!r) return false;
      const cand = r.rem === '' ? null : candidats(f.asm || '')[+r.rem].a;
      REF.push({key: f.key, nom: f.nom, prenom: f.prenom, asm: f.asm || '', motif: r.motif, date: new Date().toISOString().slice(0, 10), sujets: titres,
        parts: f.parts.map(({S, p}) => ({s: S.id, i: S.parts.indexOf(p)}))});
      await attribuer(f.parts, f.key, cand);
      if (!cand) { save(); draw(); api.toast(`Désistement enregistré : ${titres.length > 1 ? 'les sujets restent' : 'le sujet reste'} à réattribuer.`); }
      return true;
    }
    async function remplacer(r) {
      const cibles = (r.parts || []).map(x => { const S = E.sessions.find(t => t.id === x.s); return S && S.parts[x.i] ? {S, p: S.parts[x.i]} : null; }).filter(c => c && !c.p.nom);
      if (!cibles.length) return api.toast('Ces sujets ont déjà un formateur.');
      const v = await api.modal({title: `Remplacer ${X.nomOf(r)}`, body: `<div class="stack"><div class="small">${[...new Set(cibles.map(c => c.p.titre))].map(t => '• ' + api.esc(t)).join('<br>')}</div>${choixHtml(r.asm || '')}</div>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Attribuer', kind: 'primary', onClick: b => api.$('#dRem', b).value}]});
      if (!v) return;
      await attribuer(cibles, null, candidats(r.asm || '')[+v].a);
    }

    // ---- École et sessions ----
    App.attrib.bind(el, E, api, draw);
    api.$('#eSel', el).onchange = e => { st.id = e.target.value; draw(); };
    api.$('#eNew', el).onclick = () => { newE(E); draw(); };
    api.$('#eImp', el).onclick = () => importProg(E);
    el.querySelectorAll('[data-ef]').forEach(i => i.addEventListener('change', () => { E[i.dataset.ef] = i.value.trim(); save(); if (['annee'].includes(i.dataset.ef)) draw(); }));
    if (api.$('#eMerge', el)) api.$('#eMerge', el).onclick = () => {
      for (const s2 of twin.sessions || []) if (!E.sessions.some(t => t.pub === s2.pub)) E.sessions.push(s2);
      for (const k of ['salle', 'adresse', 'zoom', 'code', 'repetDate', 'repetDebut']) if (!E[k] && twin[k]) E[k] = twin[k];
      Object.assign(E.repet, twin.repet || {}, {...E.repet}); Object.assign(E.retours, twin.retours || {}, {...E.retours}); E.refus = [...(E.refus || []), ...(twin.refus || [])];
      D.ecoles.splice(D.ecoles.indexOf(twin), 1); X.syncCommunes(E); save(); draw(); api.toast(`Écoles regroupées : ${libE(E)}`); };
    api.$('#eSync', el).onclick = () => {
      const all = X.sessions(E), pubs = new Set(D.ecoles.filter(e => String(e.annee || '') === String(E.annee || '')).flatMap(e => (e.sessions || []).map(s => s.pub)));
      if (pubs.size < 2) return api.toast('Il faut les deux programmes (anciens et assistants) pour l’année ' + (E.annee || '') + ' : importez celui qui manque.', 'error');
      const lierAvant = E.lier; E.lier = true;
      const nC = all.reduce((t, S) => t + X.sujets(S).filter(p => X.commune(E, S, p)).length, 0), n = X.syncCommunes(E);
      E.lier = lierAvant === false ? true : lierAvant; save(); draw();
      api.toast(`${nC} partie(s) commune(s) avec l’autre session · ${n} formateur(s) recopié(s)`); };
    api.$('#eLier', el).onchange = e => { E.lier = e.target.checked; save(); if (E.lier) { X.syncCommunes(E); save(); draw(); } };
    const setOrateur = (S, p, v) => {
      const w = v.trim().split(/\s+/).filter(Boolean), up = w.filter(x => x === x.toUpperCase() && /\p{L}/u.test(x));
      const nom = (up.length ? up.join(' ') : w.slice(-1).join(' ')).toUpperCase(), prenom = w.filter(x => up.length ? !up.includes(x) : x !== w.at(-1)).join(' ');
      const a = ancienOf({nom, prenom}), m = me && X.N(nom) === X.N(me.nom) ? me : null;
      const prev = {nom: p.nom, prenom: p.prenom};
      Object.assign(p, v.trim() ? {nom, prenom, asm: a?.assemblee || m?.asm || ''} : {nom: '', prenom: '', asm: ''});
      // partie commune : même formateur dans l'autre session (si elle était vide ou avait le même formateur)
      if (E.lier !== false) { const q = X.commune(E, S, p); if (q && (!q.nom || X.N(q.nom + q.prenom) === X.N(prev.nom + prev.prenom))) Object.assign(q, {nom: p.nom, prenom: p.prenom, asm: p.asm}); }
    };
    for (const card of el.querySelectorAll('[data-s]')) {
      const S = E.sessions.find(s => s.id === card.dataset.s);
      card.querySelectorAll('[data-sf]').forEach(i => i.addEventListener('change', () => { S[i.dataset.sf] = i.value.trim(); save(); draw(); }));
      card.querySelectorAll('[data-o]').forEach(i => i.addEventListener('change', () => { setOrateur(S, S.parts[+i.closest('tr').dataset.i], i.value); save(); draw(); }));
      // interviews / démonstrations (partie commune : reprises dans l'autre session si elle n'en a pas)
      const sync = p => { if (E.lier === false) return; const q = X.commune(E, S, p); if (q) q.parts = [...X.partsOf(p)]; };
      card.querySelectorAll('[data-padd]').forEach(x => x.addEventListener('change', () => { if (!x.value) return; const p = S.parts[+x.closest('tr').dataset.i]; X.partsOf(p).push(x.value); sync(p); save(); draw(); }));
      card.querySelectorAll('[data-prm]').forEach(x => x.addEventListener('click', () => { const p = S.parts[+x.closest('tr').dataset.i]; X.partsOf(p).splice(+x.dataset.prm, 1); sync(p); save(); draw(); }));
      api.$('[data-reimp]', card).onclick = () => importProg(E, S.pub);
      api.$('[data-auto]', card).onclick = () => {
        let n = 0;
        for (const p of X.sujets(S)) {
          const who = p.code === 'A/RC*' ? (S.formateurA ? 'A' : 'RC') : p.code === 'RC/An#' ? (S.formateurA ? 'RC' : '') : '';
          if (who === 'RC' && me) { setOrateur(S, p, `${me.nom} ${me.prenom}`); n++; }
          else if (who === 'A') { const w = S.formateurA.trim().split(/\s+/); Object.assign(p, {prenom: w.slice(0, -1).join(' ') || '', nom: (w.at(-1) || '').toUpperCase(), asm: 'Filiale'}); n++; }
          else if (p.code === 'RC/An#' && !S.formateurA && p.nom && X.isMe(p)) { Object.assign(p, {nom: '', prenom: '', asm: ''}); }
        }
        if (!me && X.sujets(S).some(p => p.code === 'A/RC*' && !S.formateurA)) api.toast('Renseignez votre nom dans Paramètres › Profil pour être placé sur les parties « RC ».', 'error');
        save(); draw(); api.toast(`${n} partie(s) attribuée(s) selon les codes`);
      };
      api.$('[data-sdel]', card).onclick = async () => {
        if (!await api.confirm('Retirer la session', `Retirer ${X.PUBLIC[S.pub].toLowerCase()} et ses formateurs ?`, 'Retirer', true)) return;
        if (S.docId) { try { await api.docs.remove(S.docId); } catch (err) { console.warn(err); } }
        E.sessions.splice(E.sessions.indexOf(S), 1); save(); draw(); };
      api.$('[data-docx]', card).onclick = async () => {
        const vides = X.sujets(S).filter(p => p.slot !== null && !p.nom).length;
        if (vides && !await api.confirm('Programme incomplet', `${vides} partie(s) sans formateur : « [Name] » restera écrit en rouge. Produire quand même ?`, 'Produire')) return;
        try { api.download(App.pdf.fileName(`EMR ${E.annee || ''} ${X.PUBLIC[S.pub]} - programme formateurs`) + '.docx', await X.filledDocx(E, S), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); }
        catch (err) { console.error(err); api.toast(err.message, 'error'); } };
    }
    // ---- Formateurs, répétitions, lettres ----
    api.$('#eCalc', el).onclick = () => {
      if (!E.repetDebut) return api.toast('Indiquez d’abord l’heure de la 1re répétition', 'error');
      const n = X.planRepet(E); save(); draw(); api.toast(`${n} créneau(x) de répétition calculé(s)`); };
    for (const tr of el.querySelectorAll('[data-f]')) {
      const f = F[+tr.dataset.f];
      if (api.$('[data-rep]', tr)) api.$('[data-rep]', tr).onchange = e => { E.repet[f.key] = e.target.value.trim(); save(); };
      api.$('[data-ret]', tr).onchange = async e => { const v = e.target.value;
        if (v === 'non') { if (!await desister(f)) draw(); return; }
        if (v === 'ok') E.retours[f.key] = true; else delete E.retours[f.key]; save(); draw(); };
      api.$('[data-pdf]', tr).onclick = async () => { try { api.download(X.lettreNom(E, f), new Blob([await X.lettreBytes(E, f)], {type: 'application/pdf'})); } catch (err) { console.error(err); api.toast('Erreur PDF : ' + err.message, 'error'); } };
    }
    for (const tr of el.querySelectorAll('[data-r]')) {
      const r = REF[+tr.dataset.r];
      if (api.$('[data-rrep]', tr)) api.$('[data-rrep]', tr).onclick = () => remplacer(r);
      api.$('[data-rdel]', tr).onclick = async () => { if (!await api.confirm('Oublier le désistement', `Retirer ${X.nomOf(r)} de la liste des désistements ? Il pourra de nouveau être proposé.`, 'Retirer')) return; REF.splice(REF.indexOf(r), 1); save(); draw(); };
    }
    api.$('#ePres', el).onchange = e => { E.presentation = e.target.value; save(); };
    api.$('#eEdit', el).onclick = () => X.editLettre(E, draw);
    api.$('#eImpL', el).onclick = async () => { if (await X.importLettre(E)) draw(); };
    api.$('#eLet', el).onclick = async () => {
      if (!F.length) return api.toast('Aucun formateur à qui écrire : attribuez d’abord les parties.', 'error');
      const nA = SS.flatMap(S => X.sujets(S).filter(p => warn(S, p))).length;
      if (nA && !await api.confirm('Formateurs à vérifier', `${nA} partie(s) ont un formateur qui n’est pas ancien dans l’annuaire (signalé ⚠). Produire quand même les lettres ?`, 'Produire')) return;
      const sansRep = F.filter(f => X.repetMin(E, f) && !E.repet[f.key]).length;
      if (sansRep && !await api.confirm('Répétitions', `${sansRep} formateur(s) n’ont pas d’heure de répétition. Produire quand même ?`, 'Produire')) return;
      try { const entries = []; for (const f of F) entries.push({name: X.lettreNom(E, f), bytes: new Uint8Array(await X.lettreBytes(E, f))});
        api.download(App.pdf.fileName(`EMR ${E.annee || ''} - lettres formateurs`) + '.zip', App.files.zip(entries)); api.toast(`${entries.length} lettre(s) dans le ZIP`); }
      catch (err) { console.error(err); api.toast('Erreur PDF : ' + err.message, 'error'); }
    };
  }
});
