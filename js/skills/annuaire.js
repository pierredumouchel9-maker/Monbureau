'use strict';
/* Annuaire commun : chaque personne est enregistrée une seule fois et sert à tous les skills. */
App.annuaire = (() => {
  const api = App.api;
  const FIELDS = [
    {key: 'civilite', label: 'Civilité'}, {key: 'prenom', label: 'Prénom'}, {key: 'nom', label: 'Nom'},
    {key: 'naissance', label: 'Date de naissance'}, {key: 'bapteme', label: 'Date de baptême'}, {key: 'fonction', label: 'Fonction'}, {key: 'statut', label: 'Statut'},
    {key: 'telephone', label: 'Portable'}, {key: 'fixe', label: 'Fixe'}, {key: 'assemblee', label: 'Assemblée'}, {key: 'email', label: 'Mail'},
    {key: 'adresse', label: 'Adresse'}, {key: 'cp', label: 'Code postal'}, {key: 'ville', label: 'Ville'}, {key: 'notes', label: 'Notes'}
  ];
  const keyOf = p => api.norm(`${p.prenom || ''} ${p.nom || ''}`);
  const fullName = p => [p.prenom, (p.nom || '').toUpperCase()].filter(Boolean).join(' ');
  const emailOk = e => !e || /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i.test(e.trim());
  const FONCTIONS = ['Ancien', 'Assistant'];
  // Comité de service de chaque assemblée : coordinateur du collège des anciens, secrétaire, responsable de prédication
  const COMITE = ['CCA', 'Secrétaire', 'Resp. Prédication'], COM_LIB = {'CCA': 'CCA', 'Secrétaire': 'secrétaire', 'Resp. Prédication': 'resp. prédication'};
  const comRang = p => { const i = COMITE.findIndex(r => (p.resp || []).includes(r)); return i < 0 ? 9 : i; };
  // Statut lu sur les fiches S-21 (PNB : date de naissance sans date de baptême ; PP, PS : cases cochées)
  const STATUTS = [['', 'Proclamateur'], ['PNB', 'PNB (non baptisé)'], ['PP', 'Pionnier permanent'], ['PS', 'Pionnier spécial']];
  const fct = v => { const n = api.norm(v); if (/^(a|anc|ancien|ancienne?s?)$/.test(n)) return 'Ancien'; if (/^(ass|assist|assistant|assistants|am|sm|assistant ministeriel|serviteur ministeriel)$/.test(n)) return 'Assistant'; return ''; };
  const civ = v => { const n = api.norm(v); if (!n) return ''; if (/^(f|frere|fr|m|monsieur)$/.test(n)) return 'Frère'; if (/^(s|soeur|sr|mme|madame)$/.test(n)) return 'Sœur'; return String(v).trim(); };
  function splitName(full) {
    const toks = String(full || '').trim().split(/\s+/).filter(Boolean);
    const isUp = t => t === t.toUpperCase() && /[A-ZÀ-Þ]/.test(t) && t.replace(/[^A-Za-zÀ-ÿ]/g, '').length > 1;
    const nom = toks.filter(isUp), prenom = toks.filter(t => !isUp(t));
    if (!nom.length && toks.length > 1) return {prenom: toks.slice(0, -1).join(' '), nom: toks.at(-1)};
    return {prenom: prenom.join(' '), nom: nom.join(' ')};
  }
  /* Dates : stockées au format AAAA-MM-JJ. */
  const MOIS = ['janvier','fevrier','mars','avril','mai','juin','juillet','aout','septembre','octobre','novembre','decembre'];
  const pad = n => String(n).padStart(2, '0');
  function parseDate(v) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return '';
    if (typeof v === 'number') { // numéro de série Excel
      if (v < 1 || v > 80000) return '';
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5);
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    const t = String(v).trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/.exec(t))) { let y = Number(m[3]); if (y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
    // mois en lettres (« 2 mai 1957 », « 1er janv. 2000 », « 02-MAI-57 ») : même lecture que les fiches S-21
    { const d = App.files.datesIn(t)[0]; if (d) { const [j, mo, y] = d.split('/'); return `${y}-${mo}-${j}`; } }
    if (/^\d{4,5}(\.\d+)?$/.test(t)) return parseDate(Number(t));
    return '';
  }
  const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
  function yearsSince(iso) {
    if (!iso) return null; const [y, m, d] = iso.split('-').map(Number), now = new Date();
    let a = now.getFullYear() - y; if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a--; return a;
  }
  // Même personne : même nom et prénom, et pas deux dates de naissance différentes (homonymes).
  const sameP = (a, b) => keyOf(a) === keyOf(b) && (!a.naissance || !b.naissance || a.naissance === b.naissance);
  function indexOf(list) {
    const m = new Map();
    for (const p of list) { const k = keyOf(p); if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
    const un = q => (m.get(keyOf(q)) || []).find(x => sameP(x, q));
    // la même personne écrite à l'envers (« DUPONT Jean » / « JEAN Dupont ») est retrouvée aussi
    const find = q => un(q) || (q.nom && q.prenom ? un({...q, prenom: q.nom, nom: q.prenom}) : undefined);
    return {find, has: q => !!find(q)};
  }
  const findByName = name => { const k = api.norm(name); return api.data.persons.find(p => keyOf(p) === k || api.norm(`${p.nom} ${p.prenom}`) === k); };
  /* ---------- Orthographe des assemblées : « St Lo », « Saint-Lô », « SAINT LO » désignent la même assemblée ---------- */
  const asmKey = n => api.norm(n).replace(/\./g, ' ').replace(/^assemblee (de |d )?/, '').replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint').replace(/\s+/g, ' ').trim();
  const lev = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 9; const d = Array.from({length: a.length + 1}, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
  // la référence est l'onglet « Assemblées » : un nom d'assemblée de personne doit y figurer à l'identique
  const tabAsm = () => api.data.congregations.filter(c => c && c.nom);
  // nom enregistré dans l'onglet qui correspond à un nom écrit (« St Lo » → « SAINT-LÔ »), sinon ''
  function correspondance(name) {
    const n = String(name || '').trim(); if (!n) return '';
    const t = tabAsm(), ex = t.find(c => c.nom === n); if (ex) return ex.nom;
    const k = asmKey(n), meme = t.filter(c => asmKey(c.nom) === k);
    if (meme.length) return (meme.find(c => c.numero) || meme[0]).nom;
    const contient = k.length >= 4 ? t.filter(c => { const kk = asmKey(c.nom); return kk.includes(k) || k.includes(kk); }) : [];
    if (contient.length === 1) return contient[0].nom;
    const pr = t.map(c => [c.nom, lev(k, asmKey(c.nom))]).filter(x => x[1] <= (k.length > 5 ? 2 : 1)).sort((x, y) => x[1] - y[1]);
    return pr.length && (pr.length === 1 || pr[0][1] < pr[1][1]) ? pr[0][0] : '';
  }
  // nom de l'assemblée tel qu'il est enregistré dans l'onglet (créée seulement si creer et si aucune ne correspond)
  function ensureCongregation(name, creer = true) {
    const n = String(name || '').trim(); if (!n) return n;
    const c = correspondance(n); if (c) return c;
    if (!creer) return n;
    const nom = n.toUpperCase(); api.data.congregations.push({id: api.uid(), nom, numero: ''}); return nom;
  }
  // personnes dont l'assemblée n'est pas écrite exactement comme dans l'onglet « Assemblées »
  function ecartsAssemblees() {
    const d = api.data, noms = new Set(tabAsm().map(c => c.nom)), vus = new Map();
    for (const p of d.persons) if (p.assemblee && !noms.has(p.assemblee)) vus.set(p.assemblee, (vus.get(p.assemblee) || 0) + 1);
    return [...vus].map(([nom, nb]) => { const ref = correspondance(nom); return {nom, ref, nb, inconnue: !ref}; }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }
  async function verifierAssemblees() {
    const E = ecartsAssemblees(), d = api.data;
    if (!E.length) { api.toast('Toutes les assemblées des personnes sont écrites comme dans l’onglet « Assemblées ».'); return false; }
    const refs = [...new Set(tabAsm().map(c => c.nom))].sort((a, b) => a.localeCompare(b, 'fr'));
    const r = await api.modal({title: 'Orthographe des assemblées', wide: true, body: `<p class="small muted" style="margin-top:0">Ces assemblées de personnes ne sont pas écrites comme dans l’onglet « Assemblées ». Choisissez l’assemblée enregistrée qui correspond : la fiche des personnes est corrigée. Pour une assemblée absente de l’onglet, choisissez « Ajouter à l’onglet Assemblées ».</p>
      <div class="table-wrap"><table class="list zebra"><thead><tr><th></th><th>Écrit</th><th>Personnes</th><th>Corriger en</th></tr></thead><tbody>
      ${E.map((x, i) => `<tr><td><input type="checkbox" data-i="${i}" ${x.ref ? 'checked' : ''}></td><td><strong>${api.esc(x.nom)}</strong>${x.inconnue ? '<div class="small muted">absente de l’onglet « Assemblées »</div>' : ''}</td><td>${x.nb}</td>
        <td><select data-s="${i}" style="width:auto"><option value="">— choisir —</option>${refs.map(n => `<option ${n === x.ref ? 'selected' : ''}>${api.esc(n)}</option>`).join('')}<option value="+">➕ Ajouter « ${api.esc(x.nom.toUpperCase())} » à l’onglet Assemblées</option></select></td></tr>`).join('')}</tbody></table></div>`,
      onMount: b => b.querySelectorAll('select[data-s]').forEach(s => s.addEventListener('change', () => { api.$(`[data-i="${s.dataset.s}"]`, b).checked = !!s.value; })),
      actions: [{label: 'Annuler', value: null}, {label: 'Corriger', kind: 'primary', onClick: b => E.map((x, i) => ({...x, ok: api.$(`[data-i="${i}"]`, b).checked, vers: api.$(`[data-s="${i}"]`, b).value})).filter(x => x.ok && x.vers && x.vers !== x.nom)}]});
    if (!r || !r.length) return false;
    let np = 0, na = 0;
    for (const x of r) {
      let vers = x.vers;
      if (vers === '+') { vers = x.nom.toUpperCase(); if (!d.congregations.some(c => c.nom === vers)) { d.congregations.push({id: api.uid(), nom: vers, numero: ''}); na++; } }
      for (const p of d.persons) if (p.assemblee === x.nom) { p.assemblee = vers; np++; }
    }
    api.save(); api.toast(`${np} personne${np > 1 ? 's' : ''} corrigée${np > 1 ? 's' : ''}${na ? `, ${na} assemblée${na > 1 ? 's' : ''} ajoutée${na > 1 ? 's' : ''} à l’onglet` : ''}.`);
    return true;
  }

  /* ---------- Nom et prénom inversés (« PIERRE » en nom, « Dupont » en prénom) ---------- */
  const PRENOMS = new Set('aaron abel adele adeline adrien agathe agnes alain alban albert alberto alexandra alexandre alexandrine alexis alfred alice aline alix amandine amelie anais andre andrea angela angelique anita anna anne annick annie anthony antoine antonio armand arnaud arthur audrey augustin aurelie aurelien axel aymeric baptiste barbara basile bastien beatrice benedicte benjamin benoit bernadette bernard bertrand blaise blandine brigitte bruno camille carine carla carole caroline catherine cecile celine chantal charlene charles charlotte chloe christian christiane christine christophe claire clara claude claudette claudine clement clementine colette coralie corinne cyril cyrille damien daniel daniele danielle david deborah delphine denis denise didier dimitri dominique dorian dylan edith edouard eliane elie elisabeth elise elodie eloise elsa emeline emile emilie emma emmanuel emmanuelle enzo eric erica estelle esther etienne eugene eva evelyne fabien fabienne fabrice fanny felix fernand fernande flavie florence florent florian francine francis francisco franck francois francoise frederic frederique gabriel gabrielle gael gaelle gaetan gauthier genevieve georges gerald geraldine gerard germain germaine gilbert gilberte gilles ginette gisele gregory guillaume guy guylaine helene henri henriette herve hugo hugues ines irene isaac isabelle jacqueline jacques james jean jeanine jeanne jeannine jeremie jeremy jerome joao joel joelle johan jonathan jordan jose josee joseph josephine josiane josue judith jules julia julie julien juliette justin karine kevin laetitia laura laure laurence laurent lea leila leo leon leonard leonie liliane lina lionel lisa loic louis louise luc luca lucas lucie lucien lucienne ludovic lydie madeleine maelle manon manuel manuela marc marcel marcelle marguerite maria marianne marie marielle marine mario marion marius marlene marthe martial martin martine mathieu mathilde matthieu maud maurice maxime mehdi melanie melissa michael michel michele micheline mickael mireille monique morgane muriel myriam nadege nadia nadine natacha nathalie nathan nicolas nicole noel noemie norbert oceane odette odile olivia olivier pascal pascale patrice patricia patrick paul paule paulette pauline pedro philippe pierre pierrette quentin rachel raphael raymond raymonde rebecca regine regis remi remy renaud rene renee richard robert roger roland romain romane rosa rose sabine sabrina samuel sandra sandrine sara sarah sebastien serge severine simon simone solange sonia sophie stephane stephanie suzanne sylvain sylvie tatiana theo therese thibault thierry thomas timothee tristan valentin valerie vanessa veronique victor victoria vincent virginie vivien vivienne xavier yann yannick yolande yves yvette yvon yvonne zoe'.split(' '));
  const tete = s => api.norm(s).split(/[\s\-']+/).filter(t => t.length > 1)[0] || '';
  const estPrenom = s => PRENOMS.has(tete(s));
  const casse = s => String(s || '').toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
  const inverse = p => ({prenom: casse(p.nom), nom: String(p.prenom || '').toUpperCase()});
  // fiches dont le nom et le prénom semblent échangés : le nom est un prénom courant et pas le prénom,
  // ou le « prénom » est le nom de famille d'autres personnes de l'assemblée
  function inversions() {
    const d = api.data, nomsAsm = new Map();
    for (const q of d.persons) { const k = api.norm(q.assemblee || ''); (nomsAsm.get(k) || nomsAsm.set(k, new Map()).get(k)).set(api.norm(q.nom || ''), ((nomsAsm.get(k).get(api.norm(q.nom || ''))) || 0) + 1); }
    const out = [];
    for (const p of d.persons) {
      if (p.ordreOk || !p.nom || !p.prenom) continue;
      const a = estPrenom(p.nom), b = estPrenom(p.prenom), fam = nomsAsm.get(api.norm(p.assemblee || '')) || new Map();
      const famP = (fam.get(api.norm(p.prenom)) || 0) > 0, famN = (fam.get(api.norm(p.nom)) || 0) > 1;
      let raison = '';
      if (a && !b) raison = `« ${casse(p.nom)} » est un prénom`;
      else if (famP && !famN && (!b || a)) raison = `« ${p.prenom.toUpperCase()} » est le nom d’autres personnes de l’assemblée`;
      if (!raison) continue;
      const inv = inverse(p), double = d.persons.find(q => q !== p && keyOf(q) === keyOf(inv));
      out.push({p, inv, raison, double});
    }
    return out.sort((x, y) => (x.p.nom || '').localeCompare(y.p.nom || '', 'fr'));
  }
  async function verifierInversions() {
    const L = inversions();
    if (!L.length) { api.toast('Aucune fiche ne semble avoir le nom et le prénom inversés.'); return false; }
    const r = await api.modal({title: 'Noms et prénoms inversés ?', wide: true, body: `<p class="small muted" style="margin-top:0">Ces fiches semblent avoir le nom et le prénom échangés. Cochez celles à remettre à l’endroit ; les fiches décochées sont mémorisées comme correctes et ne seront plus proposées.</p>
      <div class="table-wrap"><table class="list zebra"><thead><tr><th></th><th>Actuellement</th><th>Après inversion</th><th>Assemblée</th><th>Pourquoi</th></tr></thead><tbody>
      ${L.map((x, i) => `<tr><td><input type="checkbox" data-v="${i}" checked></td><td>${api.esc(x.p.prenom)} <strong>${api.esc((x.p.nom || '').toUpperCase())}</strong></td><td>${api.esc(x.inv.prenom)} <strong>${api.esc(x.inv.nom)}</strong>${x.double ? '<div class="small" style="color:var(--warn)">existe déjà sous ce nom : doublon à fusionner</div>' : ''}</td><td class="small">${api.esc(x.p.assemblee || '')}</td><td class="small muted">${api.esc(x.raison)}</td></tr>`).join('')}</tbody></table></div>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Valider', kind: 'primary', onClick: b => L.map((x, i) => ({...x, ok: api.$(`[data-v="${i}"]`, b).checked}))}]});
    if (!r) return false;
    let n = 0, dbl = 0;
    for (const x of r) { if (x.ok) { Object.assign(x.p, x.inv); n++; if (x.double) dbl++; } else x.p.ordreOk = true; }
    api.save(); api.toast(`${n} fiche${n > 1 ? 's' : ''} remise${n > 1 ? 's' : ''} à l’endroit.${dbl ? ` ${dbl} doublon${dbl > 1 ? 's' : ''} à fusionner avec « Doublons ».` : ''}`);
    return true;
  }

  /* ---------- Fiche personne ---------- */
  /* ---------- Photos (trombinoscope) ---------- */
  // Réduit une image à 240 px de côté au plus, en JPEG : quelques kilo-octets par photo.
  // photos venues d'une liste importée : redimensionnées comme les autres puis enregistrées en une fois
  async function savePhotos(map) { const out = {}; for (const [id, blob] of Object.entries(map)) { try { out[id] = await resizePhoto(blob); } catch (e) { console.warn(e); } }
    if (Object.keys(out).length) await api.photos.setMany(out); return Object.keys(out).length; }
  async function resizePhoto(file, max = 240) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image illisible')); i.src = url; });
      const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * r), h = Math.round(img.naturalHeight * r);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      return cv.toDataURL('image/jpeg', 0.82);
    } finally { URL.revokeObjectURL(url); }
  }
  const pickImages = (multiple = true) => new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = multiple; i.style.display = 'none'; document.body.appendChild(i);
    const done = v => { res(v); setTimeout(() => i.remove(), 0); };
    i.addEventListener('change', async () => { const out = [];   // copie en mémoire avant de retirer le champ (Safari)
      for (const f of [...i.files]) { try { out.push(new File([await f.arrayBuffer()], f.name, {type: f.type, lastModified: f.lastModified})); } catch { /* fichier inaccessible : ignoré */ } }
      done(out); });
    i.addEventListener('cancel', () => done([])); i.click();
  });
  // Photos déposées en nombre : rattachées d'après le nom du fichier (« NOM Prénom.jpg », « Prénom_NOM.png »…)
  async function importPhotos(files) {
    if (!files.length) return;
    const tok = t => api.norm(t).replace(/[^a-z ]/g, ' ').split(' ').filter(Boolean).sort().join(' ');
    const idx = {};
    for (const p of api.data.persons) (idx[tok(`${p.nom} ${p.prenom}`)] ??= []).push(p);
    const ok = {}, sans = [], ambigus = [];
    for (const f of files) {
      const k = tok(f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_\-.]+/g, ' ').replace(/\d+/g, ' '));
      const l = idx[k] || [];
      if (l.length === 1) { try { ok[l[0].id] = await resizePhoto(f); } catch { sans.push(f.name); } }
      else (l.length ? ambigus : sans).push(f.name);
    }
    if (Object.keys(ok).length) await api.photos.setMany(ok);
    await api.modal({title: 'Photos importées', actions: [{label: 'Fermer', kind: 'primary'}], body: `<p><strong>${Object.keys(ok).length}</strong> photo(s) rattachée(s) à une fiche de l’annuaire.</p>
      ${ambigus.length ? `<p class="small">Plusieurs personnes portent ce nom (photo à ajouter depuis la bonne fiche) : ${ambigus.map(api.esc).join(', ')}</p>` : ''}
      ${sans.length ? `<p class="small">Aucune fiche trouvée pour : ${sans.map(api.esc).join(', ')}</p><p class="small muted">Nommez les fichiers « NOM Prénom » comme dans l’annuaire.</p>` : ''}`});
  }


  /* ---------- Photos depuis des captures d'écran d'un trombinoscope ----------
     Chaque capture montre une liste de cartes : photo ronde à gauche, nom à droite, dans l'ordre alphabétique.
     L'application repère les photos, écarte les silhouettes par défaut, puis propose les noms dans l'ordre
     de l'annuaire : il suffit de choisir le premier nom et de corriger ceux qui ne correspondent pas. */
  async function loadImg(file) {
    const url = URL.createObjectURL(file);
    try { return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image illisible')); i.src = url; }); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  function findAvatars(img) {
    const W = img.naturalWidth, H = img.naturalHeight, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', {willReadFrequently: true}); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, W, H).data, XL = Math.round(W * 0.31);
    const ink = (x, y) => { const i = (y * W + x) * 4; return !(d[i] > 228 && d[i + 1] > 228 && d[i + 2] > 228); };
    const counts = new Array(H).fill(0);
    for (let y = 0; y < H; y++) { let n = 0; for (let x = Math.round(W * 0.03); x < XL; x++) if (ink(x, y)) n++; counts[y] = n; }
    const minRun = W * 0.12, out = [];
    let y = 0;
    while (y < H) {
      if (counts[y] < 4) { y++; continue; }
      let y2 = y; while (y2 < H && counts[y2] >= 4) y2++;
      const hRun = y2 - y;
      if (hRun >= minRun && hRun <= W * 0.4) {
        // étendue horizontale du cercle sur la ligne du milieu : premier pixel non blanc jusqu'au premier vide
        const ym = Math.round((y + y2) / 2); let x0 = Math.round(W * 0.03); while (x0 < XL && !ink(x0, ym)) x0++;
        let x1 = x0, gap = 0; while (x1 < XL + W * 0.05 && gap < 6) { if (ink(x1, ym)) gap = 0; else gap++; x1++; }
        x1 -= gap; const cx = (x0 + x1) / 2, r = Math.max(hRun, x1 - x0) / 2;
        const size = Math.round(r * 2), sx = Math.max(0, Math.round(cx - r)), sy = Math.max(0, Math.round((y + y2) / 2 - r));
        const c2 = document.createElement('canvas'); c2.width = size; c2.height = size;
        const g = c2.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
        g.save(); g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); g.clip(); g.drawImage(cv, sx, sy, size, size, 0, 0, size, size); g.restore();
        // silhouette grise par défaut ?
        // (deux tons seulement, gris et blanc, sans aucune couleur de peau ni de vêtement)
        const px = g.getImageData(0, 0, size, size).data; let grey = 0, colour = 0, tot = 0;
        for (let i = 0; i < px.length; i += 16) { const r2 = px[i], g2 = px[i + 1], b2 = px[i + 2], mx = Math.max(r2, g2, b2), mn = Math.min(r2, g2, b2); tot++; if (mx - mn < 12 && Math.abs((r2 + g2 + b2) / 3 - 178) < 22) grey++; if (mx - mn > 25) colour++; }
        out.push({canvas: c2, silhouette: grey / tot > 0.18 && colour / tot < 0.03});
      }
      y = y2;
    }
    return out;
  }
  function photoFromCanvas(cv, rot = 0, max = 240) {
    const s = Math.min(max, cv.width), c = document.createElement('canvas'); c.width = s; c.height = s;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s, s);
    g.translate(s / 2, s / 2); g.rotate(rot * Math.PI / 180); g.drawImage(cv, -s / 2, -s / 2, s, s);
    return c.toDataURL('image/jpeg', 0.85);
  }
  async function screenshotsFlow(files, asm) {
    if (!files.length) return;
    files = [...files].sort((a, b) => a.name.localeCompare(b.name, 'fr', {numeric: true}));
    const tiles = [];
    for (const f of files) { try { tiles.push(...findAvatars(await loadImg(f))); } catch { api.toast(`${f.name} : image illisible`, 'error'); } }
    if (!tiles.length) return api.toast('Aucune photo repérée sur ces captures.', 'error');
    const people = api.data.persons.filter(p => !asm || api.norm(p.assemblee || '') === api.norm(asm))
      .sort((a, b) => (a.nom || '').localeCompare(b.nom || '', 'fr') || (a.prenom || '').localeCompare(b.prenom || '', 'fr'));
    tiles.forEach(t => { t.pid = ''; t.manual = false; t.rot = 0; t.use = !t.silhouette; });
    const chain = from => { // propose la suite alphabétique après le dernier nom choisi à la main
      let idx = -1;
      tiles.forEach((t, i) => { if (t.manual) { idx = people.findIndex(p => p.id === t.pid); } else if (i > from && idx >= 0) { idx++; t.pid = people[idx]?.id || ''; } });
    };
    const label = p => `${(p.nom || '').toUpperCase()} ${p.prenom || ''}`.trim();
    const byLabel = new Map(people.map(p => [api.norm(label(p)), p.id]));
    const grid = () => tiles.map((t, i) => `<div class="card" data-i="${i}" style="padding:8px;display:flex;flex-direction:column;gap:6px;align-items:center;${t.use ? '' : 'opacity:.55'}">
        <img src="${t.canvas.toDataURL('image/jpeg', 0.8)}" style="width:84px;height:84px;border-radius:50%;transform:rotate(${t.rot}deg)">
        <input data-k="pid" list="shNames" placeholder="Taper le nom…" value="${api.esc(t.pid ? label(people.find(p => p.id === t.pid)) : '')}" style="width:100%;font-size:12px;padding:3px 5px;${t.manual ? 'border-color:var(--accent);font-weight:600' : ''}">
        <div class="row small" style="gap:6px;justify-content:space-between;width:100%">
          <label class="row" style="gap:4px"><input type="checkbox" data-k="use" ${t.use ? 'checked' : ''}> ${t.silhouette ? 'silhouette' : 'garder'}</label>
          <button type="button" class="btn" data-k="rot" title="Tourner d'un quart de tour" style="padding:2px 8px">↻</button></div></div>`).join('');
    const res = await api.modal({title: `Photos repérées sur les captures (${tiles.length})`, wide: true,
      body: `<p class="small" style="margin-top:0">Tapez le nom de la <strong>première</strong> photo (quelques lettres suffisent, puis choisissez dans la liste) : les suivantes sont proposées dans l’ordre alphabétique de l’annuaire${asm ? ` (${api.esc(asm)})` : ''}. Corrigez celles qui ne correspondent pas, la suite se recale. Les silhouettes par défaut ne sont pas gardées, mais comptent dans l’ordre.</p>
        <datalist id="shNames">${people.map(p => `<option value="${api.esc(label(p))}">`).join('')}</datalist>
        <div id="shGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;max-height:60vh;overflow:auto">${grid()}</div>`,
      actions: [{label: 'Annuler', value: false}, {label: 'Enregistrer les photos', kind: 'primary', value: true}],
      onMount: b => {
        const g = api.$('#shGrid', b), redraw = () => { const st = g.scrollTop; g.innerHTML = grid(); g.scrollTop = st; };
        g.addEventListener('change', e => { const card = e.target.closest('[data-i]'); if (!card) return; const i = +card.dataset.i, t = tiles[i];
          if (e.target.dataset.k === 'pid') { const id = byLabel.get(api.norm(e.target.value.trim())) || ''; if (e.target.value.trim() && !id) { api.toast('Nom introuvable dans l’annuaire de cette assemblée', 'error'); return; } t.pid = id; t.manual = !!id; chain(i); }
          if (e.target.dataset.k === 'use') t.use = e.target.checked;
          redraw(); });
        g.addEventListener('click', e => { if (e.target.dataset.k !== 'rot') return; const t = tiles[+e.target.closest('[data-i]').dataset.i]; t.rot = (t.rot + 90) % 360; redraw(); });
      }});
    if (!res) return;
    const map = {}; for (const t of tiles) if (t.use && t.pid) map[t.pid] = photoFromCanvas(t.canvas, t.rot);
    if (Object.keys(map).length) await api.photos.setMany(map);
    api.toast(`${Object.keys(map).length} photo(s) enregistrée(s)`);
  }
  async function photosMenu() {
    const congs = [...new Set(api.data.congregations.map(c => c.nom).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    let done = null;
    await api.modal({title: 'Ajouter des photos', actions: [{label: 'Fermer', value: null}],
      body: `<div class="stack">
        <div class="card stack"><strong>Captures d’écran d’un trombinoscope</strong>
          <p class="small muted" style="margin:0">Sélectionnez les captures d’une assemblée : l’application découpe les photos et vous propose les noms.</p>
          <label class="field"><span>Assemblée</span><select id="phAsm"><option value="">Toutes</option>${congs.map(c => `<option>${api.esc(c)}</option>`).join('')}</select></label>
          <button class="btn primary" id="phShots">Choisir les captures d’écran</button></div>
        <div class="card stack"><strong>Photos nommées « NOM Prénom »</strong>
          <p class="small muted" style="margin:0">Chaque fichier est rattaché à la fiche qui porte son nom.</p>
          <button class="btn" id="phNamed">Choisir les photos</button></div></div>`,
      onMount: (b, close) => {
        api.$('#phShots', b).onclick = () => { const asm = api.$('#phAsm', b).value; const pr = pickImages(true); close(null); done = pr.then(f => screenshotsFlow(f, asm)); };
        api.$('#phNamed', b).onclick = () => { const pr = pickImages(true); close(null); done = pr.then(importPhotos); };
      }});
    if (done) await done;
  }

  async function editPerson(person) {
    await api.photos.load();
    const isNew = !person; const p = person ? {...person} : {id: api.uid(), civilite: '', prenom: '', nom: ''};
    const congs = api.data.congregations.map(c => `<option value="${api.esc(c.nom)}">`).join('');
    let photo = api.photos.get(p.id), photoChanged = false;
    const body = `<form class="form-grid" onsubmit="return false">
      <div class="field wide"><span>Photo</span><div class="row" style="gap:10px;align-items:center">
        <img id="pPhoto" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px;background:var(--line);${photo ? '' : 'display:none'}" src="${photo || ''}">
        <button type="button" class="btn" id="pPhotoAdd">${photo ? 'Changer la photo' : 'Ajouter une photo'}</button>
        <button type="button" class="btn" id="pPhotoDel" ${photo ? '' : 'style="display:none"'}>Retirer</button></div></div>
      <label class="field"><span>Civilité</span><select name="civilite"><option value=""></option>${['Frère', 'Sœur'].map(v => `<option ${p.civilite === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field"><span>Prénom</span><input type="text" name="prenom" value="${api.esc(p.prenom)}"></label>
      <label class="field"><span>Nom <button type="button" class="btn ghost small" id="pSwap" title="Échanger le nom et le prénom" style="padding:0 6px;margin-left:4px">⇄ inverser</button></span><input type="text" name="nom" value="${api.esc(p.nom)}"></label>
      <label class="field"><span>Date de naissance</span><span class="row" style="gap:4px;flex-wrap:nowrap"><input type="date" name="naissance" value="${api.esc(p.naissance)}" max="${new Date().toISOString().slice(0, 10)}" style="flex:1"><button type="button" class="btn ghost" data-clr="naissance" title="Effacer la date" style="padding:4px 8px">✕</button></span></label>
      <label class="field"><span>Date de baptême</span><span class="row" style="gap:4px;flex-wrap:nowrap"><input type="date" name="bapteme" value="${api.esc(p.bapteme)}" max="${new Date().toISOString().slice(0, 10)}" style="flex:1"><button type="button" class="btn ghost" data-clr="bapteme" title="Effacer la date" style="padding:4px 8px">✕</button></span></label>
      <label class="field"><span>Fonction</span><select name="fonction"><option value=""></option>${FONCTIONS.map(v => `<option ${p.fonction === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field"><span>Statut</span><select name="statut">${STATUTS.map(([v, l]) => `<option value="${v}" ${(p.statut || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Portable</span><input type="tel" name="telephone" value="${api.esc(p.telephone)}"></label>
      <label class="field"><span>Fixe</span><input type="tel" name="fixe" value="${api.esc(p.fixe)}"></label>
      <label class="field"><span>Assemblée</span><input type="text" name="assemblee" list="congList" value="${api.esc(p.assemblee)}"><datalist id="congList">${congs}</datalist></label>
      <label class="field"><span>Mail</span><input type="email" name="email" value="${api.esc(p.email)}"></label>
      <label class="field wide"><span>Adresse</span><input type="text" name="adresse" value="${api.esc(p.adresse)}"></label>
      <label class="field"><span>Code postal</span><input type="text" name="cp" value="${api.esc(p.cp)}"></label>
      <label class="field"><span>Ville</span><input type="text" name="ville" value="${api.esc(p.ville)}"></label>
      <label class="field wide"><span>Notes</span><textarea name="notes" rows="2">${api.esc(p.notes)}</textarea></label>
      <div class="notice danger small wide hidden" id="pErr"></div></form>`;
    const actions = [];
    // ne plus rien garder d'une personne qui n'est plus Témoin de Jéhovah (fiche, suivi des cycles, attributions, baptême)
    if (!isNew && App.conservation) actions.push({label: 'N’est plus Témoin de Jéhovah', kind: 'danger', onClick: async () => {
      const t = App.conservation.traces(p);
      if (!await api.confirm('N’est plus Témoin de Jéhovah', `Tout ce qui concerne ${fullName(p)} sera effacé : sa fiche, sa photo, son suivi dans tous les cycles${t.length ? ` et ${t.length} mention${t.length > 1 ? 's' : ''} ailleurs (attributions, baptême…)` : ''}. Une attribution en cours devra être confiée à un autre frère. C’est définitif.`, 'Tout effacer', true)) return false;
      await App.conservation.oublier(p); api.toast('Plus aucune donnée conservée sur cette personne'); return 'deleted';
    }});
    if (!isNew) actions.push({label: 'Supprimer', kind: 'danger', onClick: async () => {
      if (!await api.confirm('Supprimer', `Supprimer ${fullName(p)} de l’annuaire ?`, 'Supprimer', true)) return false;
      api.data.persons = api.data.persons.filter(x => x.id !== p.id); api.save(); await api.photos.set(p.id, null); api.toast('Personne supprimée'); return 'deleted';
    }});
    actions.push({label: 'Annuler', value: null}, {label: 'Enregistrer', kind: 'primary', onClick: async b => {
      const f = api.$('form', b), err = api.$('#pErr', b);
      const fAvant = p.fonction || '';
      for (const k of ['civilite', 'prenom', 'nom', 'naissance', 'bapteme', 'fonction', 'statut', 'assemblee', 'telephone', 'fixe', 'email', 'adresse', 'cp', 'ville', 'notes']) p[k] = f[k].value.trim();
      // fonction changée à la main : notée aussi dans l'étude des assemblées (cycle le plus récent), pour rester la même partout
      if ((p.fonction || '') !== fAvant) { p.fctAt = Date.now(); if (p.id && App.circo?.setFonctions) App.circo.setFonctions([{p, v: p.fonction}]); }
      if (p.statut === 'PNB' && p.bapteme) { err.textContent = 'Un PNB n’est pas baptisé : retirez la date de baptême ou changez le statut.'; err.classList.remove('hidden'); return false; }
      if (p.naissance && p.bapteme && p.bapteme < p.naissance) { err.textContent = 'La date de baptême est antérieure à la date de naissance.'; err.classList.remove('hidden'); return false; }
      p.nom = p.nom.toUpperCase();
      if (!p.prenom && !p.nom) { err.textContent = 'Indiquez au moins un prénom ou un nom.'; err.classList.remove('hidden'); return false; }
      if (!emailOk(p.email)) { err.textContent = 'L’adresse mail semble mal formée (vérifiez les points et le @).'; err.classList.remove('hidden'); return false; }
      const dup = api.data.persons.find(x => x.id !== p.id && sameP(x, p));
      if (dup && !await api.confirm('Doublon possible', `${fullName(dup)} existe déjà dans l’annuaire (${dup.assemblee || 'sans assemblée'}). Enregistrer quand même ?`, 'Enregistrer')) return false;
      if (p.assemblee) { const c = correspondance(p.assemblee);
        if (c) p.assemblee = c;
        else { if (!await api.confirm('Assemblée inconnue', `« ${p.assemblee} » ne figure pas dans l’onglet « Assemblées ». L’y ajouter ?`, 'Ajouter')) { err.textContent = 'Choisissez une assemblée de l’onglet « Assemblées » (liste proposée en tapant).'; err.classList.remove('hidden'); return false; }
          p.assemblee = ensureCongregation(p.assemblee); } }
      if (isNew) api.data.persons.push(p); else Object.assign(person, p);
      if (photoChanged) await api.photos.set(p.id, photo);
      api.save(); api.toast(isNew ? 'Personne ajoutée' : 'Fiche enregistrée'); return 'saved';
    }});
    return api.modal({title: isNew ? 'Nouvelle personne' : fullName(p), body, actions, onMount: b => {
      api.$('[name=prenom]', b).focus();
      api.$('#pSwap', b)?.addEventListener('click', () => { const fp = api.$('[name=prenom]', b), fn = api.$('[name=nom]', b); [fp.value, fn.value] = [casse(fn.value), fp.value.toUpperCase()]; });
      // bouton ✕ : efface une date mal saisie (le champ date ne se vide pas facilement au clavier)
      api.$$('[data-clr]', b).forEach(x => x.addEventListener('click', e => { e.preventDefault(); const i = api.$(`[name=${x.dataset.clr}]`, b); i.value = ''; i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true})); }));
      const img = api.$('#pPhoto', b), del = api.$('#pPhotoDel', b), add = api.$('#pPhotoAdd', b);
      add.onclick = async () => { const [f] = await pickImages(false); if (!f) return; try { photo = await resizePhoto(f); photoChanged = true; img.src = photo; img.style.display = ''; del.style.display = ''; add.textContent = 'Changer la photo'; } catch { api.toast('Cette image n’a pas pu être lue.', 'error'); } };
      del.onclick = () => { photo = null; photoChanged = true; img.style.display = 'none'; del.style.display = 'none'; add.textContent = 'Ajouter une photo'; };
    }});
  }

  /* ---------- Doublons ---------- */
  async function showDuplicates() {
    const groups = {};
    for (const p of api.data.persons) (groups[keyOf(p)] ??= []).push(p);
    const dups = Object.values(groups).filter(g => g.length > 1 && new Set(g.map(p => p.naissance).filter(Boolean)).size <= 1);
    const render = () => dups.length ? dups.map((g, i) => `<div class="card" style="margin-bottom:10px"><div class="row" style="justify-content:space-between">
        <div>${g.map(p => `<div><strong>${api.esc(fullName(p))}</strong> <span class="small muted">${api.esc([p.assemblee, p.telephone, p.email].filter(Boolean).join(' · '))}</span></div>`).join('')}</div>
        <button class="btn small primary" data-merge="${i}">Fusionner</button></div></div>`).join('')
      : '<p>Aucun doublon détecté (comparaison sans accents ni majuscules).</p>';
    await api.modal({title: `Doublons (${dups.length})`, body: `<div id="dupList">${render()}</div>`, onMount: b => {
      b.addEventListener('click', e => {
        const btn = e.target.closest('[data-merge]'); if (!btn) return;
        const g = dups[btn.dataset.merge];
        const score = p => FIELDS.filter(f => p[f.key]).length;
        const keep = [...g].sort((a, b) => score(b) - score(a))[0];
        for (const p of g) if (p !== keep) for (const f of FIELDS) if (!keep[f.key] && p[f.key]) keep[f.key] = p[f.key];
        api.data.persons = api.data.persons.filter(p => p === keep || !g.includes(p));
        dups.splice(Number(btn.dataset.merge), 1); api.save();
        api.$('#dupList', b).innerHTML = render(); api.toast('Fiches fusionnées');
      });
    }});
  }

  /* ---------- Import Excel / CSV ---------- */
  const GUESS = [
    ['email', /mail|courriel/], ['nom_complet', /nom.*prenom|prenom.*nom|nom complet|participant/], ['prenom', /prenom/],
    ['nom', /^nom$|nom de famille/], ['civilite', /^(f s|f|civilite|frere soeur|titre)$/], ['fixe', /fixe|domicile/], ['telephone', /\btel\b|telephone|portable|mobile|gsm/],
    ['fonction', /^(fonction|fct|a ass|attribution|role|privilege)$/], ['resp', /^responsabilites?$/], ['assemblee', /assemblee|congregation/], ['naissance', /date de naiss|naissance|ne le/], ['bapteme', /jour bapt|date de bapt|date bapt|bapteme le/], ['bapteme', /bapteme|bapt/], ['cp', /^cp$|code postal/], ['ville', /^ville$|commune|localite/], ['adresse', /adresse/]
  ];
  // Fiches présentées à la verticale (« Nom : DUPONT » ou « Nom » | « DUPONT » sur deux colonnes, une fiche après l'autre) :
  // on les transforme en tableau classique, une ligne par personne.
  const LABELS = [['nom', /^nom( de famille)?$/], ['prenom', /^prenoms?$/], ['nom_complet', /^(nom et prenom|nom prenom|prenom nom|nom complet|proclamateur)$/], ['adresse', /^adresse$/], ['cp', /^(cp|code postal|cp ville|cp et ville|code postal ville|code postal et ville)$/], ['ville', /^(ville|commune)$/], ['fixe', /^(fixe|tel fixe|telephone fixe|domicile|tel domicile)$/], ['telephone', /^(tel|telephone|portable|mobile|gsm|tel portable)$/], ['email', /^(mail|e mail|email|courriel)$/], ['naissance', /^(date de naissance|naissance|ne le|nee le)$/], ['bapteme', /^(date de bapteme|bapteme|baptise le|baptisee le)$/], ['fonction', /^(fonction|privilege)$/], ['assemblee', /^(assemblee|congregation)$/]];
  const HEAD_OF = {nom: 'Nom', prenom: 'Prénom', nom_complet: 'Nom et prénom', adresse: 'Adresse', cp: 'Code postal', ville: 'Ville', telephone: 'Portable', fixe: 'Fixe', email: 'Mail', naissance: 'Date de naissance', bapteme: 'Date de baptême', fonction: 'Fonction', assemblee: 'Assemblée'};
  /* Responsabilités en blocs côte à côte (ex. « CCA » | « Secrétaire », chacun avec Nom, E-mail, Téléphone, une ligne par assemblée) :
     une ligne par personne, avec sa responsabilité et la fonction d'ancien. */
  const ROLE_OF = t => { const n = api.norm(t); return /coordinat|\bcca\b/.test(n) ? 'CCA' : /secretaire/.test(n) ? 'Secrétaire' : /predication/.test(n) ? 'Resp. Prédication' : /\bclh\b/.test(n) ? 'CLH' : String(t || '').trim(); };
  const ROLES_ANCIEN = ['CCA', 'Secrétaire', 'Resp. Prédication'];
  function rolesToTable(sheet) {
    const rows = sheet.rows, nn = c => api.norm(String(c ?? '')).trim();
    for (let h = 1; h < Math.min(rows.length, 20); h++) {
      const head = rows[h] || [], nomIdx = head.map((c, i) => nn(c) === 'nom' || nn(c) === 'nom et prenom' ? i : -1).filter(i => i >= 0);
      if (nomIdx.length < 2) continue;
      const up = rows[h - 1] || [], starts = up.map((c, i) => String(c ?? '').trim() && i >= nomIdx[0] - 1 ? i : -1).filter(i => i >= 0);
      if (starts.length < 2) continue;
      const blocks = starts.map((st, k) => ({role: ROLE_OF(up[st]), from: st, to: (starts[k + 1] ?? Math.max(head.length, ...rows.slice(h).map(r => r.length))) - 1}));
      const common = head.map((c, i) => i < blocks[0].from && String(c ?? '').trim() ? i : -1).filter(i => i >= 0);
      const w = blocks[0].to - blocks[0].from + 1;
      const outHead = [...common.map(i => head[i]), ...Array.from({length: w}, (_, k) => head[blocks[0].from + k]), 'Fonction', 'Responsabilité'];
      const out = [outHead];
      for (const r of rows.slice(h + 1)) for (const b of blocks) {
        const vals = Array.from({length: w}, (_, k) => b.from + k <= b.to ? r[b.from + k] ?? '' : '');
        if (!String(vals[head.slice(b.from, b.to + 1).findIndex(c => /^nom/.test(nn(c)))] ?? '').trim()) continue;
        out.push([...common.map(i => r[i] ?? ''), ...vals, ROLES_ANCIEN.includes(b.role) ? 'Ancien' : '', b.role]);
      }
      return {...sheet, rows: out};
    }
    return sheet;
  }
  function verticalToTable(sheet) {
    const cells = [];
    for (const r of sheet.rows) {
      const c = r.map(x => x ?? '').filter(x => String(x).trim() !== '');
      if (!c.length) { cells.push(null); continue; }
      let lab = String(c[0]).trim(), val = c[1];
      const m = /^([^:]{2,30}?)\s*:\s*(.*)$/.exec(lab); if (m && c.length === 1) { lab = m[1]; val = m[2]; } else lab = lab.replace(/\s*:$/, '');
      const key = (LABELS.find(([, re]) => re.test(api.norm(lab))) || [])[0];
      cells.push(key ? {key, val: val ?? ''} : {other: true});
    }
    const labelled = cells.filter(x => x && x.key).length, filled = cells.filter(Boolean).length;
    if (labelled < 6 || labelled / filled < 0.5) return sheet;   // pas une présentation en fiches
    const keys = [], recs = []; let cur = null;
    const first = cells.find(x => x && x.key)?.key;
    for (const x of cells) {
      if (!x || !x.key) continue;
      if (!cur || x.key === first || x.key in cur) { cur = {}; recs.push(cur); }
      cur[x.key] = x.val; if (!keys.includes(x.key)) keys.push(x.key);
    }
    return {name: sheet.name + ' (fiches)', rows: [keys.map(k => HEAD_OF[k]), ...recs.map(r => keys.map(k => r[k] ?? ''))]};
  }
  const TARGETS = [{key: 'nom_complet', label: 'Prénom et nom dans une seule colonne'}, ...FIELDS.filter(f => f.key !== 'notes'), {key: 'resp', label: 'Responsabilité (CCA, secrétaire…)'}];

  async function importFlow(onDone, mode = 'import') {
    const compare = mode === 'compare';
    const file = await api.pickFile('.xlsx,.xls,.xlsm,.csv,.tsv,.pdf,.docx,.txt'); if (!file) return;
    let sheets;
    try { sheets = await App.files.readTable(file); } catch (e) { return api.toast('Lecture impossible : ' + e.message, 'error'); }
    sheets = sheets.filter(s => s.rows.some(r => r.some(c => String(c).trim()))).map(verticalToTable).map(rolesToTable);
    if (!sheets.length) return api.toast('Le fichier ne contient aucune donnée.', 'error');
    // photos contenues dans la liste (Excel, Word, PDF), rattachées ensuite aux personnes par leur nom
    let photos = []; try { photos = await App.files.photosIn(file); } catch (e) { console.warn('Photos non lues', e); }
    // Ligne des titres = celle des 20 premières qui contient le plus de titres reconnus (pas d'@ ni de longs textes).
    const isTitle = c => { const t = String(c ?? '').trim(); return t && t.length < 40 && !/@|\d{4,}/.test(t) && GUESS.some(([, re]) => re.test(api.norm(t))); };
    const detectHeader = rows => { let best = -1, score = 0; for (let i = 0; i < Math.min(rows.length, 20); i++) { const n = rows[i].filter(isTitle).length; if (n > score) { score = n; best = i; } } return best; };

    const result = await api.modal({title: compare ? 'Mettre à jour l’annuaire depuis un fichier' : 'Importer dans l’annuaire', wide: true, body: `
      ${compare ? '<div class="notice small">Choisissez la feuille et vérifiez les colonnes : l’étape suivante compare le fichier avec l’annuaire et vous laisse valider chaque changement.</div>' : ''}
      <div class="stack"><p class="muted small" style="margin:0">Fichier : ${api.esc(file.name)}</p>
      <div class="form-grid"><label class="field"><span>${sheets.length > 1 && /\.(pdf|docx|txt)$/i.test(file.name) ? 'Méthode de lecture' : 'Feuille'}</span><select id="impSheet">${sheets.map((s, i) => { const base = file.name.replace(/\.[^.]+$/, ''), n = s.name.startsWith(base + ' — ') ? s.name.slice(base.length + 3) : s.name; return `<option value="${i}">${api.esc(n.charAt(0).toUpperCase() + n.slice(1))}${/\(\d+ (personnes|proclamateurs)\)/.test(n) ? '' : ` (${s.rows.length} lignes)`}</option>`; }).join('')}</select></label>
      <label class="field"><span>Ligne des titres de colonnes (0 = aucune)</span><input type="number" id="impHead" min="0"></label>
      <label class="field"><span>Assemblée à appliquer si elle manque</span><input type="text" id="impCong" list="impCongList" placeholder="(aucune)"><datalist id="impCongList">${api.data.congregations.map(c => `<option value="${api.esc(c.nom)}">`).join('')}</datalist></label></div>
      <div id="impMap" class="form-grid"></div><div id="impPrev"></div></div>`,
      actions: [{label: 'Annuler', value: null}, {label: compare ? 'Comparer…' : 'Importer', kind: 'primary', onClick: b => b._plan ? b._plan : false}],
      onMount: b => {
        const sheetSel = api.$('#impSheet', b), headIn = api.$('#impHead', b);
        const sheet = () => sheets[sheetSel.value];
        const setSheet = () => {
          headIn.value = detectHeader(sheet().rows) + 1;
          const sn = api.norm(sheet().name), known = api.data.congregations.find(c => api.norm(c.nom) === sn);
          api.$('#impCong', b).value = known ? known.nom : (sheets.length > 1 && /^[A-ZÀ-Þ' -]+$/.test(sheet().name.trim()) ? sheet().name.trim() : '');
          buildMap();
        };
        function buildMap() {
          const rows = sheet().rows, h = Math.max(-1, Number(headIn.value) - 1), head = h >= 0 ? rows[h] || [] : [];
          const data = rows.slice(h + 1, h + 61);
          const width = Math.max(...rows.slice(Math.max(h, 0), h + 60).map(r => r.length), 0);
          const letter = i => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
          const sample = i => data.map(r => String(r[i] ?? '').trim()).find(Boolean) || '';
          const cols = Array.from({length: width}, (_, i) => ({i, title: String(head[i] ?? '').trim(),
            label: String(head[i] ?? '').trim() || `Colonne ${letter(i)}${sample(i) ? ' (' + sample(i).slice(0, 24) + ')' : ''}`}));
          const used = new Set(), guess = {};
          for (const [k, re] of GUESS) { const c = cols.find(c => c.title && !used.has(c.i) && re.test(api.norm(c.title))); if (c && !(k in guess)) { guess[k] = c.i; used.add(c.i); } }
          // Colonnes sans titre reconnu : on regarde leur contenu.
          const vals = i => data.map(r => String(r[i] ?? '').replace(/\u00a0/g, ' ').trim()).filter(Boolean);
          const share = (i, test) => { const v = vals(i); return v.length >= 2 ? v.filter(test).length / v.length : 0; };
          const pick = (k, test, min = 0.6) => { if (k in guess) return; const c = cols.filter(c => !used.has(c.i)).map(c => [c.i, share(c.i, test)]).filter(x => x[1] >= min).sort((a, b) => b[1] - a[1])[0]; if (c) { guess[k] = c[0]; used.add(c[0]); } };
          pick('email', v => /^[^\s@]+@[^\s@]+$/.test(v));
          pick('telephone', v => /^(\+33\s?|0)[67]([ .-]?\d{2}){4}$/.test(v));
          pick('fixe', v => /^(\+33\s?|0)[1-59]([ .-]?\d{2}){4}$/.test(v));
          pick('telephone', v => /^(\+33\s?|0)[1-9]([ .-]?\d{2}){4}$/.test(v));
          // Dates sans titre reconnu : la plus ancienne est la naissance, l'autre le baptême
          if (!('naissance' in guess) || !('bapteme' in guess)) {
            const dc = cols.filter(c => !used.has(c.i) && share(c.i, v => !!parseDate(isNaN(v) ? v : Number(v))) >= 0.6)
              .map(c => { const ys = vals(c.i).map(v => parseDate(isNaN(v) ? v : Number(v))).filter(Boolean).map(d => +d.slice(0, 4)).sort((a, b) => a - b); return {i: c.i, med: ys[Math.floor(ys.length / 2)]}; })
              .filter(c => c.med > 1900).sort((a, b) => a.med - b.med);
            if (dc.length >= 2) { if (!('naissance' in guess)) { guess.naissance = dc[0].i; used.add(dc[0].i); } if (!('bapteme' in guess)) { guess.bapteme = dc[1].i; used.add(dc[1].i); } }
            else if (dc.length === 1 && ('bapteme' in guess) && !('naissance' in guess)) { guess.naissance = dc[0].i; used.add(dc[0].i); }
            else if (dc.length === 1 && ('naissance' in guess) && !('bapteme' in guess)) { guess.bapteme = dc[0].i; used.add(dc[0].i); }
          }
          if (h < 0) {
          pick('cp', v => /^\d{5}$/.test(v));
          pick('civilite', v => /^(frere|soeur|f|s|fr|sr)\.?$/.test(api.norm(v)));
          if (!('prenom' in guess) && !('nom' in guess)) pick('nom_complet', v => /^\S+(\s\S+)*$/.test(v) && /[a-zà-ÿ]/.test(v) && /(^|\s)[A-ZÀ-Þ'-]{2,}(\s|$)/.test(v) && !/\d|@/.test(v));
          pick('adresse', v => (/^\d+\s*(bis|ter)?,?\s+[a-zà-ÿ]{3,}/i.test(v) && !/^\d+\s*ans?\b/i.test(v)) || /\b(rue|route|chemin|impasse|avenue|allee|place|residence|boulevard|lotissement|hameau|lieu dit)\b/.test(api.norm(v)), 0.5);
          if ('cp' in guess && !('ville' in guess)) for (const i of [guess.cp + 1, guess.cp - 1]) if (i >= 0 && i < width && !used.has(i) && share(i, v => /[a-zA-Z]/.test(v) && !/\d|@/.test(v)) >= 0.6) { guess.ville = i; used.add(i); break; }
          const knownCongs = new Set(api.data.congregations.map(c => api.norm(c.nom)));
          pick('assemblee', v => knownCongs.has(api.norm(v)) || (v === v.toUpperCase() && /^[A-ZÀ-Þ' ’-]{4,}$/.test(v)), 0.7);
          }
          if (guess.nom_complet !== undefined && (guess.prenom !== undefined || guess.nom !== undefined)) delete guess.nom_complet;
          api.$('#impMap', b).innerHTML = TARGETS.map(t => `<label class="field"><span>${t.label}</span><select data-t="${t.key}"><option value="">— ignorer —</option>
            ${cols.map(c => `<option value="${c.i}" ${guess[t.key] === c.i ? 'selected' : ''}>${api.esc(c.label)}</option>`).join('')}</select></label>`).join('');
          preview();
        }
        function preview() {
          const rows = sheet().rows, h = Math.max(-1, Number(headIn.value) - 1);
          const map = {}; api.$$('[data-t]', b).forEach(s => { if (s.value !== '') map[s.dataset.t] = Number(s.value); });
          const people = []; let lastCong = '';
          const headKey = h >= 0 ? api.norm((rows[h] || []).join(' ')) : '';
          for (const r of rows.slice(h + 1)) {
            if (headKey && api.norm(r.join(' ')) === headKey) continue; // titres répétés en haut de chaque page
            const get = k => map[k] === undefined ? '' : String(r[map[k]] ?? '').replace(/\u00a0/g, ' ').trim();
            let prenom = get('prenom'), nom = get('nom');
            // prénom en capitales et nom en minuscules : les deux colonnes sont échangées sur cette ligne
            { const up = t => t && t === t.toUpperCase() && /[A-ZÀ-Þ]{2}/.test(t); if (map.prenom !== undefined && map.nom !== undefined && up(prenom) && !up(nom) && /[a-zà-ÿ]/.test(nom)) [prenom, nom] = [casse(nom), prenom]; }
            if (map.nom_complet !== undefined && !prenom && !nom) ({prenom, nom} = splitName(get('nom_complet')));
            // Une seule colonne « Nom » contenant « Prénom NOM » : on sépare automatiquement.
            else if (map.prenom === undefined && /\s/.test(nom) && /[a-zà-ÿ]/.test(nom)) ({prenom, nom} = splitName(nom));
            if (!prenom && !nom) continue;
            // Vous-même (profil dans Paramètres), souvent en tête des listes comme responsable de circonscription
            const me = api.data.settings?.profil || {};
            nom = nom.replace(/^RC\s+|\s+RC$/, ''); prenom = prenom.replace(/^RC\s+|\s+RC$/, '');
            if (me.nom && me.prenom && api.norm(nom) === api.norm(me.nom) && api.norm(prenom) === api.norm(me.prenom)) continue;
            // Titres et lignes de texte (« Assemblée de … – liste 2026 », « Total », « Page 2 ») : pas une personne
            if (/\b(liste|assemblee|congregation|page|total|groupe|mise a jour)\b/.test(api.norm(prenom + ' ' + nom)) || (prenom + ' ' + nom).length > 45) continue;
            // Lignes de totaux ou de titres (« Total », « Assistance »…) : un seul mot et aucune autre information.
            if ((!prenom || !nom) && !['telephone', 'email', 'adresse', 'naissance', 'bapteme'].some(k => map[k] !== undefined && String(r[map[k]] ?? '').trim())) continue;
            const raw = k => map[k] === undefined ? '' : r[map[k]];
            // Adresse complète dans une seule cellule (« 2 rue … 14123 Ifs », parfois sur plusieurs lignes), ou « CP Ville » ensemble
            let adr = get('adresse').replace(/\s*\n\s*/g, ' '), cpv = get('cp'), vil = get('ville');
            const mA = !cpv && /^(.*?)[,\s]*\b(\d{2}) ?(\d{3})\b\s*(.*)$/.exec(adr);
            if (mA && /[a-zà-ÿ]/i.test(mA[1])) { adr = mA[1].replace(/[,\s-]+$/, ''); cpv = mA[2] + mA[3]; if (!vil) vil = mA[4].replace(/\bcedex\b.*$/i, '').trim(); }
            const mC = /^(\d{2}) ?(\d{3})\s+(.+)$/.exec(cpv); if (mC) { cpv = mC[1] + mC[2]; if (!vil) vil = mC[3].trim(); }
            const mV = !cpv && /^(\d{2}) ?(\d{3})\s+(.+)$/.exec(vil); if (mV) { cpv = mV[1] + mV[2]; vil = mV[3].trim(); }
            // Assemblée laissée vide sous une cellule fusionnée : on reprend celle du dessus.
            let cong = get('assemblee'); if (map.assemblee !== undefined) { if (cong) lastCong = cong; else cong = lastCong; }
            // Portables (06, 07) et fixes rangés chacun à sa place, même s'ils sont mélangés dans une colonne
            const tl = App.files.telsIn(get('telephone') + ' ' + get('fixe'));
            const tel = tl.mob[0] || (!tl.fixe.length ? get('telephone') : ''), fixe = tl.fixe[0] || (!tl.mob.length && !tl.fixe.length ? get('fixe') : '');
            people.push({civilite: civ(get('civilite')), prenom, nom: nom.toUpperCase(), naissance: parseDate(raw('naissance')), bapteme: parseDate(raw('bapteme')), fonction: fct(get('fonction')), resp: get('resp') ? ROLE_OF(get('resp')) : undefined, assemblee: cong || api.$('#impCong', b).value.trim().toUpperCase(), telephone: tel, fixe,
              email: get('email').replace(/,/g, '.').replace(/\s+/g, ''), adresse: adr, cp: cpv, ville: vil ? vil.toUpperCase() : ''});
          }
          // colonnes Nom et Prénom échangées dans tout le fichier : la plupart des « noms » sont des prénoms courants
          { const env = people.filter(p => estPrenom(p.nom) && !estPrenom(p.prenom)).length, ok = people.filter(p => estPrenom(p.prenom) && !estPrenom(p.nom)).length;
            if (env >= 2 && env > ok * 2) for (const p of people) Object.assign(p, inverse(p)); }
          // Dédoublonnage dans le fichier lui-même puis contre l'annuaire.
          const unique = [];
          for (const p of people) { const q = unique.find(x => sameP(x, p)); if (q) { for (const f in p) if (!q[f] && p[f]) q[f] = p[f]; } else unique.push(p); }
          // chaque photo va à la seule personne du fichier dont le nom et le prénom figurent dans le texte qui l'entoure
          let nPh = 0;
          const w = x => api.norm(x).replace(/[^a-z0-9]+/g, ' ').trim();
          const cands = txt => { const t = ' ' + w(txt || '') + ' '; return unique.filter(p => p.nom && t.includes(' ' + w(p.nom) + ' ') && (!p.prenom || t.includes(' ' + w(p.prenom).split(' ')[0] + ' '))); };
          for (const ph of photos) { let c = cands(ph.text); if (c.length !== 1 && ph.alt) c = cands(ph.alt);
            if (c.length === 1 && !c[0].$photo) { Object.defineProperty(c[0], '$photo', {value: ph.blob, enumerable: false, configurable: true}); nPh++; } }
          const existing = indexOf(api.data.persons);
          const toAdd = unique.filter(p => !existing.has(p)), toMerge = unique.filter(p => existing.has(p));
          const badMail = unique.filter(p => !emailOk(p.email)).length;
          const mapped = new Set(Object.keys(map)); if (map.nom_complet !== undefined) mapped.add('prenom').add('nom');
          if (api.$('#impCong', b).value.trim()) mapped.add('assemblee');
          for (const k of ['cp', 'ville', 'telephone', 'fixe']) if (unique.some(p => p[k])) mapped.add(k);
          b._plan = unique.length ? {toAdd, toMerge, existing, unique, mapped} : null;
          api.$('#impPrev', b).innerHTML = `<div class="notice small">${photos.length ? `📷 ${nPh} photo(s) reconnue(s) sur ${photos.length} trouvée(s) dans le fichier. ` : ''}${unique.length} personne(s) lue(s) : <strong>${toAdd.length} nouvelle(s)</strong>, ${toMerge.length} déjà présente(s)${compare ? '' : ' (les champs vides seront complétés)'}${people.length > unique.length ? `, ${people.length - unique.length} doublon(s) dans le fichier fusionné(s)` : ''}${badMail ? `, <span style="color:var(--warn)">${badMail} mail(s) à vérifier</span>` : ''}.
              <br>Coordonnées trouvées : <strong>${unique.filter(p => p.email).length}</strong> mail(s) · <strong>${unique.filter(p => p.telephone).length}</strong> portable(s) · <strong>${unique.filter(p => p.fixe).length}</strong> fixe(s) · <strong>${unique.filter(p => p.adresse || p.cp).length}</strong> adresse(s).
              ${sheets.length > 1 ? `<br><span class="muted">Le résultat ne convient pas ? Essayez une autre ${/\.(pdf|docx|txt)$/i.test(file.name) ? 'méthode de lecture' : 'feuille ou la lecture par blocs'} dans la liste ci-dessus.</span>` : ''}</div>
            <div class="table-wrap" style="margin-top:10px;max-height:220px"><table class="list"><tr><th>Nom</th><th>Prénom</th><th>Naissance</th><th>Baptême</th><th>Fonction</th><th>Portable</th><th>Fixe</th><th>Mail</th><th>Adresse</th><th>CP</th><th>Ville</th></tr>
            ${unique.slice(0, 8).map(p => `<tr><td>${api.esc(p.nom)}</td><td>${api.esc(p.prenom)}</td><td>${fmtDate(p.naissance)}</td><td>${fmtDate(p.bapteme)}</td><td>${api.esc(p.fonction)}</td><td style="white-space:nowrap">${api.esc(p.telephone)}</td><td style="white-space:nowrap">${api.esc(p.fixe)}</td><td>${api.esc(p.email)}</td><td>${api.esc(p.adresse)}</td><td>${api.esc(p.cp)}</td><td>${api.esc(p.ville)}</td></tr>`).join('')}</table></div>
            ${unique.length > 8 ? `<p class="small muted">… et ${unique.length - 8} autre(s)</p>` : ''}`;
        }
        sheetSel.addEventListener('change', setSheet); headIn.addEventListener('change', buildMap); api.$('#impCong', b).addEventListener('input', preview);
        b.addEventListener('change', e => { if (e.target.dataset.t) preview(); });
        setSheet();
      }});
    if (!result) return;
    if (compare) { if (await compareFlow(result.unique, result.mapped, file.name) && onDone) onDone(); return; }
    const addRole = (q, role) => { if (role) q.resp = [...new Set([...(Array.isArray(q.resp) ? q.resp : []), role])]; };
    for (const {resp, ...p} of result.toAdd) { const q = {id: api.uid(), ...p}; if (q.assemblee) q.assemblee = ensureCongregation(q.assemblee); api.data.persons.push(q); addRole(q, resp); }
    const phMap = {};
    for (const src of result.toAdd) if (src.$photo) { const q = api.data.persons.find(x => x.nom === src.nom && x.prenom === src.prenom && x.assemblee === src.assemblee); if (q) phMap[q.id] = src.$photo; }
    for (const {resp, ...p} of result.toMerge) { const q = result.existing.find(p); for (const f in p) if (!q[f] && p[f]) q[f] = p[f]; addRole(q, resp); if (q.assemblee) q.assemblee = ensureCongregation(q.assemblee); }
    await api.photos.load();
    for (const src of result.toMerge) if (src.$photo) { const q = result.existing.find(src); if (q && !api.photos.get(q.id)) phMap[q.id] = src.$photo; }
    const nPhotos = await savePhotos(phMap);
    api.save(); api.toast(`${result.toAdd.length} ajout(s), ${result.toMerge.length} fiche(s) complétée(s)${nPhotos ? ` · ${nPhotos} photo(s)` : ''}`);
    if (onDone) onDone();
  }

  /* ---------- Mise à jour par comparaison ---------- */
  const COMPARED = ['civilite', 'naissance', 'bapteme', 'fonction', 'resp', 'statut', 'telephone', 'fixe', 'email', 'adresse', 'cp', 'ville', 'assemblee'];
  const labelOf = k => k === 'resp' ? 'Responsabilité' : (FIELDS.find(f => f.key === k) || {label: k}).label;
  const shown = (k, v) => Array.isArray(v) ? v.join(', ') : (k === 'naissance' || k === 'bapteme') ? fmtDate(v) : k === 'statut' ? (v ? v : 'Proclamateur') : (v || '');
  function same(k, a, b) {
    if (k === 'resp') return !b || (Array.isArray(a) ? a : []).includes(b);   // une responsabilité du fichier s'ajoute à celles de la fiche
    a = String(a || ''); b = String(b || '');
    if (k === 'telephone' || k === 'fixe') return a.replace(/\D/g, '').replace(/^33/, '0') === b.replace(/\D/g, '').replace(/^33/, '0');
    if (k === 'email') return a.trim().toLowerCase() === b.trim().toLowerCase();
    return api.norm(a) === api.norm(b);
  }

  async function compareFlow(unique, mapped, fileName, opts = {}) {
    // champs où une valeur vide du fichier est une vraie information (fiche S-21 : pas de case « Ancien » cochée = pas ancien)
    const explicit = opts.explicit || new Set();
    const fields = COMPARED.filter(k => mapped.has(k));
    const congs = [...new Set(unique.map(p => api.norm(p.assemblee)).filter(Boolean))];
    const byKey = indexOf(api.data.persons), fileIdx = indexOf(unique);
    const nouveaux = unique.filter(p => !byKey.has(p));
    const modifs = [];
    for (const p of unique) {
      const q = byKey.find(p); if (!q) continue;
      const changes = fields.filter(k => p[k] !== undefined && !same(k, q[k], p[k])).map(k => ({k, old: q[k] || '', val: p[k] || '', kind: k === 'resp' ? 'ajout' : !q[k] ? 'ajout' : !p[k] && !explicit.has(k) ? 'vide' : 'modif'}));
      if (changes.length) modifs.push({person: q, changes});
    }
    const inScope = q => !congs.length || congs.includes(api.norm(q.assemblee));
    const absents = api.data.persons.filter(q => inScope(q) && !fileIdx.has(q));
    await api.photos.load();
    const phList = unique.filter(p => p.$photo).map(p => { const q = byKey.find(p); return {p, q, has: q ? !!api.photos.get(q.id) : false, url: URL.createObjectURL(p.$photo)}; });
    const identiques = unique.length - nouveaux.length - modifs.length;
    const scopeTxt = congs.length ? `assemblée${congs.length > 1 ? 's' : ''} ${[...new Set(unique.map(p => p.assemblee).filter(Boolean))].join(', ')}` : 'tout l’annuaire';

    const kindTxt = {ajout: 'complété', modif: 'modifié', vide: 'absent du fichier'};
    const body = `<div class="stack">
      <div class="notice small">${api.esc(opts.what || `Fichier « ${fileName} »`)} comparé avec ${api.esc(scopeTxt)}.
        <strong>${nouveaux.length}</strong> nouvelle(s), <strong>${modifs.length}</strong> fiche(s) modifiée(s), <strong>${absents.length}</strong> absente(s) du fichier, ${identiques} identique(s).
        Cochez ce que vous voulez appliquer.</div>
      ${nouveaux.length ? `<h3 style="margin:8px 0 0;font-size:15px">Nouvelles personnes (${nouveaux.length})</h3>
        <div class="table-wrap"><table class="list"><tr><th></th><th>Nom</th><th>Prénom</th><th>Assemblée</th><th>Naissance</th><th>Portable</th></tr>
        ${nouveaux.map((p, i) => `<tr><td><input type="checkbox" data-new="${i}" checked></td><td><strong>${api.esc(p.nom)}</strong></td><td>${api.esc(p.prenom)}</td><td>${api.esc(p.assemblee)}</td><td>${fmtDate(p.naissance)}</td><td>${api.esc(p.telephone)}</td></tr>`).join('')}</table></div>` : ''}
      ${modifs.length ? `<h3 style="margin:8px 0 0;font-size:15px">Fiches modifiées (${modifs.length})</h3>
        <div class="table-wrap"><table class="list"><tr><th></th><th>Personne</th><th>Champ</th><th>Dans l’annuaire</th><th>Dans le fichier</th></tr>
        ${modifs.map((m, i) => m.changes.map((c, j) => `<tr><td><input type="checkbox" data-mod="${i}.${j}" ${c.kind === 'vide' ? '' : 'checked'}></td>
          <td>${j === 0 ? `<strong>${api.esc((m.person.nom || '').toUpperCase())}</strong> ${api.esc(m.person.prenom)}` : ''}</td>
          <td>${labelOf(c.k)} <span class="pill ${c.kind === 'vide' ? 'warn' : ''}">${kindTxt[c.kind]}</span></td>
          <td class="muted">${api.esc(shown(c.k, c.old)) || '—'}</td><td><strong>${api.esc(shown(c.k, c.val)) || (explicit.has(c.k) ? 'aucune' : '(vide)')}</strong></td></tr>`).join('')).join('')}</table></div>
        <p class="small muted" style="margin:0">Les champs vides dans le fichier ne sont pas cochés : par défaut, l’information de l’annuaire est conservée.</p>` : ''}
      ${phList.length ? `<h3 style="margin:8px 0 0;font-size:15px">Photos du fichier (${phList.length})</h3>
        <p class="small muted" style="margin:0">Cochées : les personnes sans photo dans l’annuaire et les nouvelles. Cochez les autres pour remplacer leur photo.</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px">${phList.map((x, i) => `<label style="width:96px;text-align:center;font-size:12px;cursor:pointer"><img src="${x.url}" style="width:72px;height:72px;object-fit:cover;border-radius:50%;display:block;margin:0 auto 4px;border:1px solid var(--line)">
          <input type="checkbox" data-ph="${i}" ${x.has ? '' : 'checked'}> ${api.esc(x.p.prenom || '')} ${api.esc((x.p.nom || '').toUpperCase())}${x.has ? '<div class="muted">a déjà une photo</div>' : !x.q ? '<div class="muted">nouvelle</div>' : ''}</label>`).join('')}</div>` : ''}
      ${absents.length ? `<h3 style="margin:8px 0 0;font-size:15px">${opts.absentTitle || 'Dans l’annuaire mais absentes du fichier'} (${absents.length})</h3>
        <p class="small muted" style="margin:0">${opts.absentNote || 'Elles ont peut-être déménagé ou changé d’assemblée.'} Cochez seulement celles à supprimer de l’annuaire.</p>
        <div class="table-wrap"><table class="list"><tr><th>Supprimer</th><th>Nom</th><th>Prénom</th><th>Assemblée</th><th>Portable</th></tr>
        ${absents.map((q, i) => `<tr><td><input type="checkbox" data-abs="${i}"></td><td><strong>${api.esc((q.nom || '').toUpperCase())}</strong></td><td>${api.esc(q.prenom)}</td><td>${api.esc(q.assemblee)}</td><td>${api.esc(q.telephone)}</td></tr>`).join('')}</table></div>` : ''}
      ${!nouveaux.length && !modifs.length && !absents.length ? '<p>L’annuaire est déjà à jour par rapport à ce fichier.</p>' : ''}
    </div>`;

    const report = () => {
      const rows = [['Type', 'Nom', 'Prénom', 'Assemblée', 'Champ', 'Dans l’annuaire', 'Dans le fichier']];
      for (const p of nouveaux) rows.push(['Nouvelle personne', p.nom, p.prenom, p.assemblee, '', '', '']);
      for (const m of modifs) for (const c of m.changes) rows.push(['Fiche modifiée', (m.person.nom || '').toUpperCase(), m.person.prenom, m.person.assemblee, labelOf(c.k), shown(c.k, c.old), shown(c.k, c.val)]);
      for (const q of absents) rows.push(['Absente du fichier', (q.nom || '').toUpperCase(), q.prenom, q.assemblee, '', '', '']);
      const csv = '\ufeff' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
      const d = new Date();
      api.download(`Comparaison annuaire ${d.toLocaleDateString('fr-FR').replace(/\//g, '-')}.csv`, new Blob([csv], {type: 'text/csv'}));
    };

    const plan = await api.modal({title: 'Comparaison avec l’annuaire', wide: true, body,
      actions: [{label: 'Télécharger le rapport', onClick: () => { report(); return false; }}, {label: 'Annuler', value: null},
        ...(nouveaux.length || modifs.length || absents.length || phList.length ? [{label: 'Appliquer les changements cochés', kind: 'primary', onClick: async b => {
          const sel = attr => api.$$(`input[${attr}]:checked`, b).map(i => i.getAttribute(attr));
          const plan = {add: sel('data-new').map(Number), mod: sel('data-mod'), del: sel('data-abs').map(Number), ph: sel('data-ph').map(Number)};
          if (plan.del.length && !await api.confirm('Suppressions', `${plan.del.length} personne(s) vont être supprimées de l’annuaire. Pensez à faire une sauvegarde avant. Continuer ?`, 'Continuer', true)) return false;
          return plan; }}] : [])]});
    if (!plan) return false;
    const addedP = [];
    // responsabilité unique dans une assemblée (CCA, secrétaire, resp. prédication) : retirée à celui qui l'avait
    const giveRole = (p, role) => { if (ROLES_ANCIEN.includes(role)) for (const q of api.data.persons) if (q !== p && api.norm(q.assemblee) === api.norm(p.assemblee) && (q.resp || []).includes(role)) q.resp = q.resp.filter(r => r !== role);
      p.resp = [...new Set([...(Array.isArray(p.resp) ? p.resp : []), role])]; };
    for (const i of plan.add) { const {resp, ...rest} = nouveaux[i]; const p = {id: api.uid(), ...rest}; if (p.assemblee) p.assemblee = ensureCongregation(p.assemblee); api.data.persons.push(p); addedP.push(p); if (resp) giveRole(p, resp); }
    for (const id of plan.mod) { const [i, j] = id.split('.').map(Number); const m = modifs[i], c = m.changes[j]; if (c.k === 'resp') { giveRole(m.person, c.val); continue; } m.person[c.k] = c.k === 'nom' ? c.val.toUpperCase() : c.val; if (c.k === 'assemblee') m.person.assemblee = ensureCongregation(c.val); if (c.k === 'fonction') m.person.fctAt = Date.now(); }
    // photos cochées : personne déjà dans l'annuaire, ou ajoutée à l'instant
    const phMap = {};
    for (const i of plan.ph || []) { const x = phList[i], q = x.q || addedP.find(a => a.nom === x.p.nom && a.prenom === x.p.prenom); if (q) phMap[q.id] = x.p.$photo; }
    const nPhotos = await savePhotos(phMap);
    for (const x of phList) URL.revokeObjectURL(x.url);
    const del = new Set(plan.del.map(i => absents[i]));
    if (del.size) api.data.persons = api.data.persons.filter(q => !del.has(q));
    const cyc = App.circo?.noteListChanges ? App.circo.noteListChanges(addedP, [...del], fileName) : 0;
    api.save();
    // fonctions venues du fichier : proposées aussi pour l'étude des assemblées (Circonscription, cycle le plus récent)
    const fcts = [...plan.mod.map(id => { const [i, j] = id.split('.').map(Number), m = modifs[i], c = m.changes[j]; return c.k === 'fonction' ? {p: m.person, v: c.val} : null; }).filter(Boolean),
      ...addedP.filter(p => p.fonction).map(p => ({p, v: p.fonction}))];
    const dc = App.circo?.dernierCycle?.();
    if (fcts.length && dc && await api.confirm('Fonctions', `${fcts.length} fonction(s) changée(s) par ce fichier (${fcts.slice(0, 6).map(({p, v}) => `${p.prenom || ''} ${(p.nom || '').toUpperCase()} : ${v || 'aucune'}`.trim()).join(' ; ')}${fcts.length > 6 ? ' ; …' : ''}). Les mettre à jour aussi dans Circonscription (étude du cycle ${dc}) ? Ainsi toute l’application affiche les mêmes fonctions.`, 'Mettre à jour partout')) {
      App.circo.setFonctions(fcts); api.toast(`${fcts.length} fonction(s) mise(s) à jour aussi dans le cycle ${dc}`); }
    api.toast(`${plan.add.length} ajout(s), ${plan.mod.length} changement(s), ${del.size} suppression(s)${nPhotos ? `, ${nPhotos} photo(s)` : ''}${cyc && (addedP.length || del.size) ? ` · noté dans l’analyse du cycle ${cyc}` : ''}`);
    return true;
  }

  /* ---------- Fiches S-21 (activité du proclamateur) ---------- */
  // Plusieurs fichiers, un dossier entier ou un ZIP : chaque fichier est copié en mémoire (Safari) avant lecture.
  function pickFiles(accept, dir) {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = accept; if (dir) { i.webkitdirectory = true; i.setAttribute('webkitdirectory', ''); }
      i.style.display = 'none'; document.body.appendChild(i);
      const done = v => { res(v); setTimeout(() => i.remove(), 0); };
      i.addEventListener('change', async () => { const out = [];
        for (const f of i.files) { if (!/\.(pdf|zip)$/i.test(f.name)) continue; try { out.push(new File([await f.arrayBuffer()], f.webkitRelativePath || f.name, {type: f.type})); } catch (e) { api.toast(`${f.name} illisible : ${e.message}`, 'error'); } }
        done(out); });
      i.addEventListener('cancel', () => done(null));
      i.click();
    });
  }
  async function s21Flow(onDone) {
    const dirOk = 'webkitdirectory' in document.createElement('input') && !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
    const how = await api.modal({title: 'Mettre à jour l’annuaire avec les fiches S-21', body: `<div class="stack">
      <p style="margin:0">Les fiches <strong>S-21 « Activité du proclamateur »</strong> donnent pour chaque proclamateur : frère ou sœur, date de naissance, date de baptême, ancien ou assistant, pionnier permanent ou spécial.</p>
      <p style="margin:0">Une date de naissance <strong>sans date de baptême</strong> indique un <strong>PNB</strong>.</p>
      <p class="small muted" style="margin:0">Choisissez ${dirOk ? 'le dossier qui contient les fiches, ou ' : ''}les fichiers PDF (vous pouvez en sélectionner plusieurs à la fois ; un fichier ZIP est accepté aussi). L’étape suivante compare avec l’annuaire et vous laisse valider chaque changement.</p></div>`,
      // Safari n'ouvre la fenêtre de choix que si elle est demandée pendant le clic lui-même : on l'ouvre donc ici, sans attendre.
      actions: [{label: 'Annuler', value: null},
        {label: dirOk ? 'Choisir des fichiers' : 'Choisir les fichiers', kind: dirOk ? '' : 'primary', onClick: () => ({p: pickFiles('.pdf,.zip,application/pdf,application/zip', false)})},
        ...(dirOk ? [{label: 'Choisir un dossier', kind: 'primary', onClick: () => ({p: pickFiles('', true)})}] : [])]});
    if (!how) return;
    const picked = await how.p;
    if (!picked || !picked.length) return api.toast('Aucun fichier PDF choisi.', 'error');
    // ZIP : on en sort les PDF
    const pdfs = [];
    for (const f of picked) {
      if (/\.zip$/i.test(f.name)) { try { const z = await App.files.unzip(await f.arrayBuffer()); for (const n of z.names.filter(n => /\.pdf$/i.test(n) && !/(^|\/)__MACOSX\//.test(n))) pdfs.push(new File([await z.bytes(n)], n.split('/').pop(), {type: 'application/pdf'})); } catch (e) { api.toast(`${f.name} : ${e.message}`, 'error'); } }
      else pdfs.push(f);
    }
    api.toast(`Lecture de ${pdfs.length} fichier(s)…`);
    const cards = [], ignored = [];
    for (const f of pdfs) {
      try { const c = await App.files.readS21(f); if (c.length) cards.push(...c); else ignored.push(f.name.split('/').pop()); }
      catch (e) { ignored.push(`${f.name.split('/').pop()} (${e.message})`); }
    }
    if (!cards.length) return api.modal({title: 'Fiches S-21', body: `<p>Aucune fiche S-21 reconnue dans ${pdfs.length} fichier(s).</p>${ignored.length ? `<p class="small muted">${ignored.map(api.esc).join('<br>')}</p>` : ''}`, actions: [{label: 'Fermer', kind: 'primary'}]});

    // Une personne peut avoir plusieurs fiches (plusieurs années) : la plus récente donne fonction et statut
    const byKey = new Map();
    for (const c of cards) {
      const k = api.norm(`${c.prenom} ${c.nom}`), prev = byKey.get(k);
      if (!prev) { byKey.set(k, {...c}); continue; }
      const newer = (c.annee || '0') >= (prev.annee || '0') ? c : prev, older = newer === c ? prev : c;
      byKey.set(k, {...older, ...newer, naissance: newer.naissance || older.naissance, bapteme: newer.bapteme || older.bapteme});
    }
    const list = [...byKey.values()].sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr'));
    // date écrite mais illisible (« mai 1957 », « été 1990 »…) : à vérifier, et pas de PNB déduit d'un baptême mal lu
    const brut = (c, k) => !c[k] && /[\dA-Za-z]/.test(c[k === 'naissance' ? 'naisBrut' : 'bapBrut'] || '') ? (c[k === 'naissance' ? 'naisBrut' : 'bapBrut']) : '';
    const statutS21 = c => c.ps ? 'PS' : c.pp ? 'PP' : brut(c, 'bapteme') ? undefined : c.naissance && !c.bapteme ? 'PNB' : c.bapteme ? '' : undefined;
    const showDate = (c, k) => c[k] ? api.esc(c[k]) : brut(c, k) ? `<span style="color:var(--warn)" title="Date non reconnue : à compléter dans la fiche">${api.esc(brut(c, k))} ⚠</span>` : '';
    const nIll = list.filter(c => brut(c, 'naissance') || brut(c, 'bapteme')).length;
    // Assemblée proposée : celle des personnes déjà connues, sinon le titre de la fiche
    const idx = indexOf(api.data.persons), votes = {};
    for (const c of list) { const q = idx.find({prenom: c.prenom, nom: c.nom}); const a = q?.assemblee || c.asm; if (a) votes[a] = (votes[a] || 0) + 1; }
    const guess = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    const act = c => c.participe == null ? '' : `${c.participe}/12 mois${c.pa ? ` · ${c.pa} PA` : ''}${c.heures ? ` · ${c.heures} h` : ''}${c.annee ? ` (${c.annee})` : ''}`;
    const nPNB = list.filter(c => statutS21(c) === 'PNB').length;

    const asm = await api.modal({title: `Fiches S-21 lues : ${list.length} proclamateur(s)`, wide: true, body: `<div class="stack">
      <div class="notice small"><strong>${list.length}</strong> fiche(s) lue(s) dans ${pdfs.length} fichier(s)${nPNB ? ` · <strong>${nPNB}</strong> PNB (date de naissance sans baptême)` : ''}${ignored.length ? ` · ${ignored.length} fichier(s) sans fiche S-21 ignoré(s)` : ''}.${nIll ? `<br><span style="color:var(--warn)">⚠ ${nIll} date(s) non reconnue(s) (jour manquant…) : elles ne sont pas reprises, complétez-les dans la fiche.</span>` : ''}</div>
      <label class="field"><span>Assemblée de ces proclamateurs</span><input type="text" id="s21Asm" list="s21AsmL" value="${api.esc(guess)}" placeholder="Nom de l’assemblée"><datalist id="s21AsmL">${api.data.congregations.map(c => `<option value="${api.esc(c.nom)}">`).join('')}</datalist></label>
      <div class="table-wrap" style="max-height:340px"><table class="list"><tr><th>Nom</th><th>Prénom</th><th></th><th>Naissance</th><th>Baptême</th><th>Statut</th><th>Fonction</th><th>Activité</th></tr>
      ${list.map(c => { const st = statutS21(c); return `<tr><td><strong>${api.esc(c.nom)}</strong></td><td>${api.esc(c.prenom)}</td><td>${c.homme ? 'Frère' : c.femme ? 'Sœur' : ''}</td><td>${showDate(c, 'naissance')}</td><td>${showDate(c, 'bapteme')}</td>
        <td>${st ? `<span class="pill ${st === 'PNB' ? 'warn' : ''}">${st}</span>` : st === '' ? 'Proclamateur' : '<span class="muted">?</span>'}</td><td>${c.ancien ? 'Ancien' : c.assistant ? 'Assistant' : ''}</td><td class="small">${act(c)}</td></tr>`; }).join('')}</table></div>
      ${ignored.length ? `<details class="small muted"><summary>Fichiers ignorés (${ignored.length})</summary>${ignored.map(api.esc).join('<br>')}</details>` : ''}</div>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Comparer avec l’annuaire…', kind: 'primary', onClick: b => { const v0 = api.$('#s21Asm', b).value.trim(); if (!v0) { api.toast('Indiquez l’assemblée.', 'error'); return false; } return correspondance(v0) || v0.toUpperCase(); }}]});
    if (!asm) return;
    const unique = list.map(c => ({civilite: c.homme ? 'Frère' : c.femme ? 'Sœur' : '', prenom: c.prenom, nom: c.nom.toUpperCase(), naissance: parseDate(c.naissance), bapteme: parseDate(c.bapteme),
      fonction: c.ancien ? 'Ancien' : c.assistant ? 'Assistant' : '', statut: statutS21(c), assemblee: asm}));
    const mapped = new Set(['civilite', 'naissance', 'bapteme', 'fonction', 'statut']);
    if (await compareFlow(unique, mapped, `${pdfs.length} fiche(s) S-21`, {what: `${list.length} fiche(s) S-21`, explicit: new Set(['fonction', 'statut']),
      absentTitle: 'Dans l’annuaire mais sans fiche S-21', absentNote: 'Leur fiche manque peut-être dans le dossier, ou elles ont quitté l’assemblée.'}) && onDone) onDone();
  }

  /* ---------- Assemblées ---------- */
  // Suppression : l'assemblée seule, les coordonnées de ses membres, ou l'assemblée avec toutes ses fiches.
  const CONTACT_FIELDS = ['adresse', 'cp', 'ville', 'telephone', 'fixe', 'email'];
  async function deleteCongregationFlow(c) {
    const members = api.data.persons.filter(p => api.norm(p.assemblee) === api.norm(c.nom));
    const n = members.length;
    const choice = await api.modal({title: `Supprimer — ${c.nom}`, body: `
      <div class="stack"><p style="margin:0">${n} personne(s) sont rattachées à cette assemblée. Que voulez-vous supprimer ?</p>
      <label class="row" style="align-items:flex-start"><input type="radio" name="del" value="cong" checked style="margin-top:4px"><span><strong>L’assemblée seulement</strong><br><span class="small muted">Les fiches des personnes sont conservées, avec leur assemblée inscrite.</span></span></label>
      <label class="row" style="align-items:flex-start"><input type="radio" name="del" value="contacts" ${n ? '' : 'disabled'} style="margin-top:4px"><span><strong>Les coordonnées des ${n} personne(s)</strong><br><span class="small muted">Efface l’adresse, le code postal, la ville, le portable et le mail. Les noms, dates, fonction et notes sont conservés. L’assemblée reste.</span></span></label>
      <label class="row" style="align-items:flex-start"><input type="radio" name="del" value="all" ${n ? '' : 'disabled'} style="margin-top:4px"><span><strong>L’assemblée et ses ${n} personne(s)</strong><br><span class="small muted">Supprime toutes les fiches. Utile pour réimporter une liste propre.</span></span></label>
      <div class="notice warn small">Action définitive. Faites une sauvegarde avant si vous avez un doute.</div></div>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Continuer', kind: 'danger', onClick: b => api.$('input[name=del]:checked', b).value}]});
    if (!choice) return false;
    if (choice !== 'cong') {
      const what = choice === 'all' ? `supprimer définitivement les ${n} fiche(s) de ${c.nom}` : `effacer les coordonnées des ${n} personne(s) de ${c.nom}`;
      const ok = await api.modal({title: 'Confirmation', body: `<p>Vous allez ${what}.</p><p>Tapez <strong>${api.esc(c.nom)}</strong> pour confirmer :</p><input type="text" id="cfTxt" autocomplete="off">`,
        actions: [{label: 'Annuler', value: false}, {label: 'Confirmer', kind: 'danger', onClick: b => api.norm(api.$('#cfTxt', b).value) === api.norm(c.nom) ? true : false}],
        onMount: b => api.$('#cfTxt', b).focus()});
      if (!ok) return false;
    }
    if (choice === 'contacts') {
      for (const p of members) for (const f of CONTACT_FIELDS) p[f] = '';
      api.toast(`Coordonnées effacées pour ${n} personne(s)`);
    } else {
      if (choice === 'all') { const ids = new Set(members.map(p => p.id)); api.data.persons = api.data.persons.filter(p => !ids.has(p.id)); }
      api.data.congregations = api.data.congregations.filter(x => x.id !== c.id);
      api.toast(choice === 'all' ? `${c.nom} et ses ${n} fiche(s) supprimées` : `Assemblée ${c.nom} supprimée`);
    }
    api.save(); return true;
  }

  async function editCongregation(c) {
    const isNew = !c; const v = c ? {...c} : {id: api.uid(), nom: '', numero: ''};
    return api.modal({title: isNew ? 'Nouvelle assemblée' : v.nom, body: `<form class="form-grid" onsubmit="return false">
      <label class="field"><span>Nom</span><input type="text" name="nom" value="${api.esc(v.nom)}"></label>
      <label class="field"><span>Numéro</span><input type="text" name="numero" value="${api.esc(v.numero)}"></label></form>`,
      actions: [...(isNew ? [] : [{label: 'Supprimer…', kind: 'danger', onClick: async () => {
        const r = await deleteCongregationFlow(c); return r ? 'ok' : false; }}]),
        {label: 'Annuler', value: null}, {label: 'Enregistrer', kind: 'primary', onClick: b => {
          const f = api.$('form', b); v.nom = f.nom.value.trim().toUpperCase(); v.numero = f.numero.value.trim();
          if (!v.nom) return false;
          if (isNew) api.data.congregations.push(v); else Object.assign(c, v);
          api.save(); return 'ok'; }}],
      onMount: b => api.$('[name=nom]', b).focus()});
  }

  /* ---------- Page ---------- */
  function mount(el) {
    try { const n = App.circoSyncFonctions?.(); if (n) api.toast(`${n} fonction(s) mise(s) à jour d’après l’étude des assemblées`); } catch (e) { console.warn(e); }
    // Filtres cumulables : plusieurs assemblées ; plusieurs critères (dans un même groupe = « ou », entre groupes = « et »)
    let tab = 'personnes', q = '', tri = {k: 'nom', dir: 1};
    // tri par adresse : ville (CP puis ville), puis nom de la voie, puis numéro (2 avant 10, 4 bis après 4)
    const voie = a => { const m = /^\s*(\d+)\s*(bis|ter|quater|[a-d](?![a-zà-ÿ]))?\s*,?\s*(.*)$/i.exec(a || '');
      return m ? {n: +m[1], s: (m[2] || '').toLowerCase(), r: api.norm(m[3]).replace(/^(?:(?:rue|route|chemin|impasse|avenue|allee|place|residence|boulevard|bd|lotissement|hameau|lieu dit|le|la|les|l|du|de|des|d)\b[\s']*)+/, '').trim() || api.norm(m[3])} : {n: Infinity, s: '', r: api.norm(a)}; };
    const CLES = {
      nom: (a, b) => (a.nom || '').localeCompare(b.nom || '', 'fr') || (a.prenom || '').localeCompare(b.prenom || '', 'fr'),
      prenom: (a, b) => (a.prenom || '').localeCompare(b.prenom || '', 'fr') || (a.nom || '').localeCompare(b.nom || '', 'fr'),
      naissance: (a, b) => (a.naissance || '9999').localeCompare(b.naissance || '9999'),
      bapteme: (a, b) => (a.bapteme || '9999').localeCompare(b.bapteme || '9999'),
      ville: (a, b) => api.norm(a.ville).localeCompare(api.norm(b.ville), 'fr') || CLES.adresse(a, b),
      cp: (a, b) => (a.cp || '').localeCompare(b.cp || '') || CLES.ville(a, b),
      adresse: (a, b) => { const vide = p => !(p.adresse || p.ville || p.cp); if (vide(a) !== vide(b)) return vide(a) ? 1 : -1;
        const x = voie(a.adresse), y = voie(b.adresse);
        return api.norm(a.ville).localeCompare(api.norm(b.ville), 'fr') || x.r.localeCompare(y.r, 'fr') || x.n - y.n || x.s.localeCompare(y.s) || CLES.nom(a, b); }};
    const fAsm = new Set(), fSel = new Set();
    const CRIT = [
      {g: 'Fonction', items: [...FONCTIONS.map(v => ['f:' + v, v + 's']), ['aucune', 'Sans fonction']]},
      {g: 'Statut', items: [['s:PNB', 'PNB (non baptisés)'], ['s:PP', 'PP (pionniers permanents)'], ['s:PS', 'PS (pionniers spéciaux)']]},
      {g: 'Responsabilités', items: [['comite', 'Comité de service (CCA, secrétaire, resp. prédication)'], ...['CCA', 'Secrétaire', 'Resp. Prédication', 'CLH'].map(v => ['r:' + v, v])]}];
    const groupOf = k => /^f:|^aucune$/.test(k) ? 'Fonction' : /^s:/.test(k) ? 'Statut' : 'Responsabilités';
    const critLib = k => CRIT.flatMap(c => c.items).find(x => x[0] === k)?.[1] || k;
    function render() {
      const d = api.data;
      el.innerHTML = `<div class="page-head"><div><h1>Annuaire</h1><p>Chaque personne est enregistrée une seule fois et sert à tous les skills.</p></div>
        <div class="row"><button class="btn" id="aImp" title="Excel, CSV, PDF, Word ou texte : noms, prénoms, mails, portables, fixes et adresses sont repérés automatiquement">Importer une liste</button><button class="btn" id="aCmp">Mettre à jour depuis un fichier</button><button class="btn" id="aS21" title="Dates de naissance et de baptême, PNB, ancien, assistant, pionnier : d'après un dossier de fiches S-21">Fiches S-21</button><button class="btn" id="aDup">Doublons</button><button class="btn" id="aPho" title="Ajouter des photos en nombre : fichiers nommés « NOM Prénom »">Photos</button>
        <button class="btn primary" id="aAdd">${tab === 'personnes' ? '+ Personne' : '+ Assemblée'}</button></div></div>
        <div class="tabs"><button data-tab="personnes" class="${tab === 'personnes' ? 'active' : ''}">Personnes (${d.persons.length})</button>
        <button data-tab="assemblees" class="${tab === 'assemblees' ? 'active' : ''}">Assemblées (${d.congregations.length})</button></div>
        <div id="aBody"></div>`;
      const body = api.$('#aBody', el);
      if (tab === 'personnes') {
        body.innerHTML = `<div class="row" style="margin-bottom:12px"><input type="search" id="aQ" placeholder="Rechercher (nom, assemblée, mail…)" value="${api.esc(q)}" style="max-width:340px">
          <details class="dd" id="ddAsm" style="position:relative"><summary class="btn">Assemblées <span id="nAsm"></span> ▾</summary>
            <div class="card" style="position:absolute;z-index:30;min-width:260px;max-height:60vh;overflow:auto;margin-top:4px;padding:10px">
            ${[...d.congregations].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(c => `<label style="display:block;padding:2px 0"><input type="checkbox" data-asm="${api.esc(c.nom)}" ${fAsm.has(c.nom) ? 'checked' : ''}> ${api.esc(c.nom)}</label>`).join('')}</div></details>
          <details class="dd" id="ddCrit" style="position:relative"><summary class="btn">Critères <span id="nCrit"></span> ▾</summary>
            <div class="card" style="position:absolute;z-index:30;min-width:320px;max-height:60vh;overflow:auto;margin-top:4px;padding:10px">
            ${CRIT.map(c => `<div class="small muted" style="margin:6px 0 2px;font-weight:600">${c.g}</div>${c.items.map(([k, l]) => `<label style="display:block;padding:2px 0"><input type="checkbox" data-crit="${k}" ${fSel.has(k) ? 'checked' : ''}> ${api.esc(l)}</label>`).join('')}`).join('')}
            <p class="small muted" style="margin:8px 0 0">Plusieurs cases d’un même groupe : l’une <em>ou</em> l’autre. Cases de groupes différents : les deux à la fois (ex. Anciens + PP = anciens pionniers permanents).</p></div></details>
          <button class="btn ghost" id="aRaz" style="display:none">✕ Effacer les filtres</button>
          <span class="small muted" id="aCount"></span></div>
          <div id="aChips" class="row" style="gap:6px;flex-wrap:wrap;margin:-4px 0 10px"></div>
          ${(() => { const E = ecartsAssemblees(), n = E.reduce((t, x) => t + x.nb, 0); return E.length ? `<div class="notice warn small" style="margin-bottom:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${n} personne${n > 1 ? 's ont' : ' a'} une assemblée écrite autrement que dans l’onglet « Assemblées » (${E.slice(0, 4).map(x => '« ' + api.esc(x.nom) + ' »').join(', ')}${E.length > 4 ? '…' : ''}).</span><button class="btn" id="aVerAsm">Vérifier l’orthographe</button></div>` : ''; })()}
          ${(() => { const L = inversions(); return L.length ? `<div class="notice warn small" style="margin-bottom:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span>${L.length} fiche${L.length > 1 ? 's semblent' : ' semble'} avoir le nom et le prénom inversés (${L.slice(0, 3).map(x => '« ' + api.esc(x.p.prenom + ' ' + x.p.nom) + ' »').join(', ')}${L.length > 3 ? '…' : ''}).</span><button class="btn" id="aVerInv">Vérifier</button></div>` : ''; })()}
          <div id="aComite" style="margin-bottom:10px"></div>
          <style>#aTable .cel{max-width:230px;overflow-wrap:break-word;word-break:normal} #aTable .cel.mail{min-width:150px;max-width:210px;overflow-wrap:anywhere}</style>
          <div class="table-wrap"><table class="list" id="aTable"><thead><tr><th style="width:48px"></th>${[['nom', 'Nom'], ['prenom', 'Prénom'], ['naissance', 'Naissance'], ['bapteme', 'Baptême'], ['', 'Fonction'], ['', 'Portable'], ['', 'Mail'], ['adresse', 'Adresse'], ['cp', 'CP'], ['ville', 'Ville']].map(([k, l]) => k ? `<th data-tri="${k}" title="${k === 'adresse' ? 'Trier par adresse : ville, puis rue, puis numéro' : 'Trier'}" style="cursor:pointer;white-space:nowrap;user-select:none">${l} <span class="tri-fl muted"></span></th>` : `<th>${l}</th>`).join('')}</tr></thead><tbody id="aRows"></tbody></table></div>`;
        // Photo (ou initiales) en tête de ligne
        const avatar = p => { const ph = api.photos.get(p.id);
          return ph ? `<img src="${ph}" alt="" loading="lazy" style="width:40px;height:40px;border-radius:50%;object-fit:cover;display:block">`
            : `<div style="width:40px;height:40px;border-radius:50%;background:var(--line,#e5e7eb);color:var(--muted,#6b7280);display:flex;align-items:center;justify-content:center;font-size:.8rem;font-weight:600">${api.esc(((p.prenom || '')[0] || '') + ((p.nom || '')[0] || '')).toUpperCase()}</div>`; };
        let statutOf = () => '';
        const draw = () => {
          const nq = api.norm(q);
          // statut de pionnier : le plus récent noté dans l'analyse de la circonscription
          const circ = api.moduleData('circonscription', {cycles: [], assemblees: [], fiches: {}}), cyc = [...(circ.cycles || [])].sort((a, b) => b.code.localeCompare(a.code));
          // à défaut, le statut de la fiche (lu sur les S-21)
          statutOf = p => { const st = (() => { for (const c of cyc) { const e = circ.suivi?.[c.id]?.[p.id]; if (e && e.statut !== undefined) return e.statut || ''; } return ['PNB', 'PP', 'PS'].includes(p.statut) ? p.statut : ''; })(); return st === 'PNB' && p.bapteme ? '' : st; };   // baptisé : plus PNB, même si le dernier cycle le notait encore
          const hit = (p, k) => k === 'aucune' ? !p.fonction : k.startsWith('f:') ? p.fonction === k.slice(2)
            : k.startsWith('s:') ? statutOf(p) === k.slice(2) : k.startsWith('r:') ? (p.resp || []).includes(k.slice(2)) : k === 'comite' ? COMITE.some(r => (p.resp || []).includes(r)) : true;
          const groups = {}; for (const k of fSel) (groups[groupOf(k)] ??= []).push(k);
          const okF = p => Object.values(groups).every(ks => ks.some(k => hit(p, k)));
          const asmN = new Set([...fAsm].map(api.norm)), comiteOn = fSel.has('comite');
          // fiches sans la donnée triée : toujours en bas, dans les deux sens
          const sansVal = p => ({adresse: !(p.adresse || p.ville || p.cp), cp: !p.cp, ville: !p.ville, naissance: !p.naissance, bapteme: !p.bapteme})[tri.k] ? 1 : 0;
          const rows = d.persons.filter(p => (!asmN.size || asmN.has(api.norm(p.assemblee))) && okF(p) && (!nq || api.norm(Object.values(p).join(' ')).includes(nq)))
            .sort((a, b) => (comiteOn ? (a.assemblee || '').localeCompare(b.assemblee || '', 'fr') || comRang(a) - comRang(b) : 0) || sansVal(a) - sansVal(b) || tri.dir * CLES[tri.k](a, b));
          for (const th of el.querySelectorAll('#aTable th[data-tri]')) { th.querySelector('.tri-fl').textContent = th.dataset.tri === tri.k ? (tri.dir > 0 ? '▲' : '▼') : ''; th.style.color = th.dataset.tri === tri.k ? 'var(--accent, #1f4e79)' : ''; }
          const cnt = api.$('#aCount', el); if (cnt) cnt.textContent = `${rows.length} personne(s)`;
          // Comité de service : assemblée par assemblée, les rôles qui manquent
          const cw = api.$('#aComite', el);
          if (cw) { const asms = (fAsm.size ? [...fAsm] : d.congregations.map(c => c.nom)).filter(Boolean);
            const manques = asms.map(a => [a, COMITE.filter(r => !d.persons.some(p => api.norm(p.assemblee) === api.norm(a) && (p.resp || []).includes(r)))]).filter(x => x[1].length);
            cw.innerHTML = comiteOn && manques.length ? `<div class="notice small">Comité de service incomplet : ${manques.map(([a, m]) => `<strong>${api.esc(a)}</strong> (${m.map(r => COM_LIB[r]).join(', ')} non renseigné${m.length > 1 ? 's' : ''})`).join(' · ')}.<br><span class="muted">Les responsabilités se renseignent dans la fiche de chaque frère, ou d’après l’organigramme de l’assemblée (Circonscription).</span></div>` : ''; }
          const age = iso => { const n = yearsSince(iso); return iso ? `${fmtDate(iso)}<div class="small muted">${n} an${n > 1 ? 's' : ''}</div>` : ''; };
          api.$('#aRows', el).innerHTML = rows.map(p => `<tr class="click" data-id="${p.id}"><td style="padding:4px 6px">${avatar(p)}</td><td><div class="cel"><strong>${api.esc((p.nom || '').toUpperCase())}</strong>${p.assemblee ? `<div class="small muted">${api.esc(p.assemblee)}</div>` : ''}</div></td>
            <td><div class="cel">${api.esc(p.prenom)}</div></td><td>${age(p.naissance)}</td><td>${age(p.bapteme)}</td><td>${p.fonction ? `<span class="pill ${p.fonction === 'Ancien' ? 'ok' : ''}">${api.esc(p.fonction)}</span>` : ''}${statutOf(p) ? ` <span class="pill ${statutOf(p) === 'PNB' ? 'warn' : ''}">${api.esc(statutOf(p))}</span>` : ''}${comiteOn ? COMITE.filter(r => (p.resp || []).includes(r)).map(r => ` <span class="pill ok">${api.esc(r)}</span>`).join('') : ''}</td><td style="white-space:nowrap">${api.esc(p.telephone)}${p.fixe ? `<div class="small muted">${api.esc(p.fixe)}</div>` : ''}</td>
            <td><div class="cel mail">${p.email ? `<a href="mailto:${api.esc(p.email)}" onclick="event.stopPropagation()">${api.esc(p.email)}</a>` : ''}${emailOk(p.email) ? '' : ' <span class="pill warn">à vérifier</span>'}</div></td>
            <td><div class="cel">${api.esc(p.adresse)}</div></td><td>${api.esc(p.cp)}</td><td><div class="cel">${api.esc(p.ville)}</div></td></tr>`).join('')
            || `<tr><td colspan="11" class="muted">${d.persons.length ? 'Aucun résultat.' : 'L’annuaire est vide. Ajoutez une personne ou importez un fichier Excel.'}</td></tr>`;
        };
        draw(); api.photos.load().then(() => { if (api.$('#aRows', el)) draw(); });   // les photos arrivent juste après (déchiffrement)
        api.$('#aQ', el).addEventListener('input', e => { q = e.target.value; draw(); });
        el.querySelectorAll('#aTable th[data-tri]').forEach(th => th.addEventListener('click', () => { const k = th.dataset.tri; tri = {k, dir: tri.k === k ? -tri.dir : 1}; draw(); }));
        // filtres : cases à cocher, pastilles des filtres actifs (✕ pour en retirer un)
        const syncF = () => {
          api.$('#nAsm', el).textContent = fAsm.size ? `(${fAsm.size})` : ''; api.$('#nCrit', el).textContent = fSel.size ? `(${fSel.size})` : '';
          api.$('#aRaz', el).style.display = fAsm.size || fSel.size ? '' : 'none';
          api.$('#aChips', el).innerHTML = [...[...fAsm].map(a => ['a', a, a]), ...[...fSel].map(k => ['c', k, critLib(k).replace(/ \(.*\)$/, '')])]
            .map(([t, k, l]) => `<span class="pill" style="display:inline-flex;gap:6px;align-items:center">${api.esc(l)}<button class="btn ghost" data-unf="${t}" data-k="${api.esc(k)}" style="padding:0 4px;min-height:0;line-height:1">✕</button></span>`).join('');
          for (const x of api.$$('[data-asm]', el)) x.checked = fAsm.has(x.dataset.asm);
          for (const x of api.$$('[data-crit]', el)) x.checked = fSel.has(x.dataset.crit);
          draw(); };
        el.querySelectorAll('[data-asm]').forEach(x => x.addEventListener('change', () => { x.checked ? fAsm.add(x.dataset.asm) : fAsm.delete(x.dataset.asm); syncF(); }));
        el.querySelectorAll('[data-crit]').forEach(x => x.addEventListener('change', () => { x.checked ? fSel.add(x.dataset.crit) : fSel.delete(x.dataset.crit); syncF(); }));
        api.$('#aChips', el).addEventListener('click', e => { const b = e.target.closest('[data-unf]'); if (!b) return; (b.dataset.unf === 'a' ? fAsm : fSel).delete(b.dataset.k); syncF(); });
        api.$('#aRaz', el).addEventListener('click', () => { fAsm.clear(); fSel.clear(); syncF(); });
        // un seul menu ouvert à la fois ; clic ailleurs = fermeture
        const dds = [api.$('#ddAsm', el), api.$('#ddCrit', el)];
        dds.forEach(dd => dd.addEventListener('toggle', () => { if (dd.open) dds.forEach(o => { if (o !== dd) o.open = false; }); }));
        const outside = e => { if (!el.isConnected) return document.removeEventListener('click', outside); if (!e.target.closest('details.dd')) dds.forEach(o => { o.open = false; }); };
        if (el._ddOutside) document.removeEventListener('click', el._ddOutside);
        el._ddOutside = outside; document.addEventListener('click', outside);
        syncF();
        api.$('#aRows', el).addEventListener('click', async e => { const tr = e.target.closest('tr[data-id]'); if (!tr) return; if (await editPerson(d.persons.find(p => p.id === tr.dataset.id))) render(); });
      } else {
        const count = n => d.persons.filter(p => api.norm(p.assemblee) === api.norm(n)).length;
        body.innerHTML = `<div class="table-wrap"><table class="list"><thead><tr><th>Assemblée</th><th>Numéro</th><th>Personnes</th></tr></thead><tbody>
          ${[...d.congregations].sort((a, b) => a.nom.localeCompare(b.nom)).map(c => `<tr class="click" data-id="${c.id}"><td><strong>${api.esc(c.nom)}</strong></td><td>${api.esc(c.numero)}</td><td>${count(c.nom)}</td></tr>`).join('')
          || '<tr><td colspan="3" class="muted">Aucune assemblée. Elles sont créées automatiquement quand vous ajoutez des personnes.</td></tr>'}</tbody></table></div>`;
        body.addEventListener('click', async e => { const tr = e.target.closest('tr[data-id]'); if (!tr) return; if (await editCongregation(d.congregations.find(c => c.id === tr.dataset.id))) render(); });
      }
      api.$$('[data-tab]', el).forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
      api.$('#aAdd', el).addEventListener('click', async () => { if (await (tab === 'personnes' ? editPerson() : editCongregation())) render(); });
      api.$('#aDup', el).addEventListener('click', async () => { await showDuplicates(); render(); });
      api.$('#aVerAsm', el)?.addEventListener('click', async () => { if (await verifierAssemblees()) render(); });
      api.$('#aVerInv', el)?.addEventListener('click', async () => { if (await verifierInversions()) render(); });
      api.$('#aPho', el).addEventListener('click', async () => { await photosMenu(); render(); });
      api.$('#aImp', el).addEventListener('click', () => importFlow(render));
      api.$('#aCmp', el).addEventListener('click', () => importFlow(render, 'compare'));
      api.$('#aS21', el).addEventListener('click', () => s21Flow(render));
    }
    render();
  }

  return {mount, verifierAssemblees, ecartsAssemblees, asmKey, correspondance, editPerson, resizePhoto, importPhotos, fullName, keyOf, findByName, splitName, ensureCongregation, emailOk, parseDate, fmtDate, yearsSince};
})();

App.registerSkill({
  id: 'annuaire', name: 'Annuaire', icon: '👥', group: 'socle', order: 1,
  description: 'Personnes et assemblées, partagées par tous les skills.',
  mount: el => App.annuaire.mount(el)
});
