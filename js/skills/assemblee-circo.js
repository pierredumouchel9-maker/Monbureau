'use strict';
/* Assemblées de circonscription (deux par an : avec le responsable de circonscription, avec le représentant de la filiale).
   Programme officiel (PDF « CA-copgm… » : thème, horaires, cantiques) + plans des discours (PDF « CA-cotk… » : titres,
   orateur attendu, durées, interviews et démonstrations) ; attribution des sujets aux orateurs (anciens de l'annuaire),
   présidents des sessions et prières ; programme des sessions en PDF ; lettres de participation (7 modèles : prière,
   présidence, discours, partie d'exposé, discours de baptême, étude de La Tour de Garde) ; répétitions sur Zoom.
   Les textes des lettres viennent du classeur de l'utilisateur (importé, donc chiffré) : le code n'a que des modèles neutres.
   Les identifiants Zoom restent dans le coffre. */
App.fields.register('ac', 'Assemblée de circonscription', [
  {key: 'ac_theme', label: 'Thème de l’assemblée'}, {key: 'ac_date', label: 'Date de l’assemblée'}, {key: 'ac_lieu', label: 'Lieu'},
  {key: 'ac_repet', label: 'Répétition (date et lieu)'}, {key: 'ac_repet_heure', label: 'Heure de répétition (orateur)'}, {key: 'ac_zoom', label: 'N° Zoom'}, {key: 'ac_code', label: 'Code secret Zoom'},
  {key: 'ac_discours', label: 'Discours (titre)'}, {key: 'ac_expose', label: 'Exposé en plusieurs parties (titre)'}, {key: 'ac_partie', label: 'Partie d’exposé'},
  {key: 'ac_participation', label: 'Interviews / démonstrations'}, {key: 'ac_priere', label: 'Prière (session)'}, {key: 'ac_session', label: 'Session présidée'}, {key: 'ac_doc', label: 'Document du plan (TG)'}
], ({ac}) => ac ? App.ac.values(ac.A, ac.ctx) : {});

App.ac = (() => {
  const api = App.api, RP = () => App.reunionPP;
  const store = () => api.moduleData('ac', {assemblees: []});
  const N = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[«»"“”'’.:,!?;]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const TALK = ['discours', 'partie', 'bapteme', 'public', 'tg'];
  const ROLES = {rc: 'Responsable de circonscription', rf: 'Représentant de la filiale', ancien: 'Ancien de la circonscription', 'ancien-pionnier': 'Ancien qui est pionnier', '': ''};
  const LETTRES = {priere: 'Prière', presidence: 'Présidence', discours: 'Discours', partie: 'Discours en plusieurs parties', bapteme: 'Discours de baptême', tg: 'Étude de La Tour de Garde'};
  const PRIERES = {am: 'de la session du matin.', pm: 'du début de la session de l’après-midi.', fin: 'finale.'};
  const toMin = hm => { const m = /(\d{1,2})\s*[h:.]\s*(\d{2})/.exec(String(hm || '')); return m ? +m[1] * 60 + +m[2] : null; };
  const fmt = m => m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const fmtH = m => m == null ? '' : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
  const longDate = iso => { if (!iso) return ''; const t = new Date(iso + 'T12:00').toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}); return t.charAt(0).toUpperCase() + t.slice(1); };
  const isoOf = txt => { const d = App.files.datesIn(String(txt || ''))[0]; if (d) { const [j, m, y] = d.split('/'); return `${y}-${m}-${j}`; }
    const M = {janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12}, x = /(\d{1,2})(?:er)?\s+([a-zéû]+)\s+(\d{4})/i.exec(N(txt).replace(/\s+/g, ' '));
    return x && M[x[2]] ? `${x[3]}-${String(M[x[2]]).padStart(2, '0')}-${x[1].padStart(2, '0')}` : ''; };
  const nomOf = p => [p?.prenom, (p?.nom || '').toUpperCase()].filter(Boolean).join(' ');
  const isMe = p => { const P = api.data.settings.profil || {}; return !!(p?.nom && P.nom && N(p.nom) === N(P.nom) && (!P.prenom || N(p.prenom) === N(P.prenom))); };
  const moi = () => { const P = api.data.settings.profil || {}, code = api.data.settings.circo?.code || ''; return P.nom ? {nom: P.nom.toUpperCase(), prenom: P.prenom || '', asm: code ? `RC ${code}` : 'Responsable de circonscription'} : null; };
  const partTxt = it => (it.parts || []).map(x => `${x.type}${x.duree ? ` ${x.duree} min.` : ''}${x.note ? ` (${x.note})` : ''}`).join(' + ');

  /* ---------- Horaires : chaque session commence à son heure ; un discours est suivi d'une minute de transition ---------- */
  function timed(A, sess) {
    const L = A.items.filter(x => x.session === sess); let t = toMin(A.debut?.[sess]) ?? (sess === 'am' ? 580 : 800); const out = [];
    for (const it of L) { if (it.h && toMin(it.h) != null && it.type !== 'partie') t = toMin(it.h); out.push({it, h: t}); t += (Number(it.duree) || 0) + (TALK.includes(it.type) ? 1 : 0); }
    return {rows: out, fin: t};
  }

  /* ---------- Plans des discours (PDF « CA-cotk… ») ---------- */
  const lignes = cells => { const rows = []; for (const c of [...cells].sort((a, b) => a.y - b.y || a.x - b.x)) { const r = rows.find(r => Math.abs(r.y - c.y) < Math.max(3, c.h * .5)); r ? r.cells.push(c) : rows.push({y: c.y, cells: [c]}); }
    return rows.sort((a, b) => a.y - b.y).map(r => r.cells.sort((a, b) => a.x - b.x).map(c => c.text).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean); };
  const RX_ROLE = /\s*\((responsable de circonscription|repr[ée]sentant de la filiale|ancien[^)]*)\)\s*$/i;
  function parsePlans(pages) {
    const talks = []; let cur = null, code = '';
    for (const cells of pages) {
      const L = lignes(cells); if (!L.length) continue;
      const m = /^N\s*o\s*(\d+)\s+(.*)$/.exec(L[0]); if (!m) continue;
      code ||= (/(C[AO]-(?:co)?tk\d+)/i.exec(L.join(' ')) || [])[1] || '';
      if (/\bPage\s+\d+\s*$/.test(L[0]) && cur && cur.no === +m[1]) { cur.lines.push(...L.slice(1)); continue; }   // suite du même plan
      let t = m[2], k = 1;
      while (!RX_ROLE.test(t) && k < L.length && !/^(REMARQUE|Avec l.aide)/i.test(L[k]) && !/\(\d+ min\)\s*$/.test(L[k])) t += ' ' + L[k++];
      cur = {no: +m[1], titre: t.trim(), lines: L.slice(k)}; talks.push(cur);
    }
    return {code, talks: talks.map(c => {
      const roleTxt = (RX_ROLE.exec(c.titre) || [])[1] || '', titre = c.titre.replace(RX_ROLE, '').trim(), txt = c.lines.join('\n');
      const role = /responsable/i.test(roleTxt) ? 'rc' : /filiale/i.test(roleTxt) ? 'rf' : /pionnier/i.test(roleTxt) ? 'ancien-pionnier' : roleTxt ? 'ancien' : '';
      const ser = /^(.*?)\s*\(\s*expos[ée] en (\w+) parties\s*\)\s*:\s*(.+)$/i.exec(titre);
      const type = ser ? 'partie' : /^discours de bapt/i.test(titre) ? 'bapteme' : /^discours public/i.test(titre) ? 'public' : /^[ée]tude de la tour de garde/i.test(titre) ? 'tg' : 'discours';
      const parts = []; for (const x of txt.matchAll(/^(INTERVIEWS?|D[ÉE]MONSTRATIONS?)\s*\((\d+)\s*min\)/gim)) parts.push({type: /^I/i.test(x[1]) ? (/S$/i.test(x[1]) ? 'Interviews' : 'Interview') : (/S$/i.test(x[1]) ? 'Démonstrations' : 'Démonstration'), duree: +x[2]});
      if (/d[ée]monstration dont le texte est fourni/i.test(txt)) parts.filter(x => /^D/.test(x.type)).forEach(x => x.note = 'texte fourni');
      return {no: c.no, type, titre: ser ? ser[3].trim() : titre, expose: ser ? ser[1].trim() : '', role: type === 'bapteme' && !role ? 'ancien' : role, duree: +((/TEMPS IMPARTI\s*:\s*(\d+)/i.exec(txt) || [])[1] || 0), parts};
    })};
  }
  /* ---------- Programme officiel (PDF « CA-copgm… ») ---------- */
  function parseProgramme(pages) {
    const L = pages.flatMap(lignes), out = {items: [], theme: '', verset: '', type: '', annee: ''}; let sess = 'am', serie = null, last = null;
    const i0 = L.findIndex(l => /^[A-ZÉ]+\s+\d+:\d+/.test(l)); if (i0 > 0) { out.theme = L.slice(0, i0).join(' ').replace(/\s+/g, ' ').trim(); out.verset = L[i0].replace(/^(\S+)/, w => w.charAt(0) + w.slice(1).toLowerCase()); }
    const typ = L.find(l => /^AVEC LE/i.test(l)) || ''; out.type = /filiale/i.test(typ) ? 'RF' : 'RC'; out.annee = (/(\d{4}-\d{4})/.exec(typ) || [])[1] || '';
    for (const l of L) {
      if (/^MATIN$/i.test(l)) { sess = 'am'; continue; } if (/^APR[EÈ]S-?MIDI$/i.test(l)) { sess = 'pm'; continue; }
      if (/^Soyez attentifs/i.test(l)) break; if (/^o$/.test(l)) continue;
      const m = /^(\d{1,2})[.h:](\d{2})\s+(.*)$/.exec(l);
      if (m) { const h = `${m[1].padStart(2, '0')}:${m[2]}`, t = m[3].trim(); serie = null;
        if (/^Musique/i.test(t)) last = {type: 'musique', session: sess, h, titre: 'Musique'};
        else if (/^Cantique/i.test(t)) { const num = (/(\d+)/.exec(t) || [])[1] || ''; last = {type: 'cantique', session: sess, h, num, suite: /pri[eè]re/i.test(t) ? 'priere' : /communication/i.test(t) ? 'communications' : ''}; }
        else if (/^Expos[ée] en/i.test(t)) { serie = {session: sess, h, titre: t.replace(/^Expos[ée] en \w+ parties\s*:\s*/i, '')}; last = null; continue; }
        else last = {type: 'talk', session: sess, h, titre: t};
        out.items.push(last); continue; }
      if (serie && !/^\d/.test(l)) { if (!serie.type) { serie.type = 'serie'; serie.parts = []; out.items.push(serie); }
        if (!serie.titre.trim()) serie.titre = l; else if (!serie.parts.length && /[a-zé,]$/.test(serie.titre) && /^[a-zé]/.test(l)) serie.titre += ' ' + l; else serie.parts.push(l.replace(/^[˙•·]\s*/, '')); continue; }
      if (last && last.type === 'talk') last.titre += ' ' + l;
    }
    return out;
  }
  // Fusion : structure et horaires du programme, titres, rôles, durées et participations des plans
  function fusionner(A) {
    const P = A.pgm, T = A.plans?.talks || [];
    // programme d'une autre assemblée (autre thème) : les orateurs, présidents et dates de l'ancienne ne sont pas repris
    if (P?.theme && A.theme && !N(A.theme).includes(N(P.theme))) { A.items = []; A.pres = {am: {}, pm: {}}; A.prieres = {}; A.date = ''; A.repetDate = ''; delete A.orateursClasseur; }
    const ancien = new Map(A.items.filter(x => TALK.includes(x.type) && x.nom).map(x => [x.no || N(x.titre), x]));
    const items = []; let k = 0;
    const talk = (sess, h, raw) => { const t = T[k++] || {type: 'discours', titre: raw || '', role: '', duree: 15, parts: []}, o = ancien.get(t.no) || ancien.get(N(t.titre));
      return {id: api.uid(), session: sess, h: h || '', type: t.type, titre: t.titre, expose: t.expose || '', no: t.no || '', plan: t.no ? `Plan ${t.no}` : '', role: t.role, duree: t.duree || 15, parts: t.parts || [],
        nom: o?.nom || '', prenom: o?.prenom || '', asm: o?.asm || '', retour: !!o?.retour, repet: o?.repet || '', remarque: o?.remarque || ''}; };
    if (P?.items?.length) {
      P.items.forEach((x, i) => {
        const nx = P.items.slice(i + 1).find(y => y.session === x.session), dur = nx ? toMin(nx.h) - toMin(x.h) : 5;
        if (x.type === 'musique') items.push({id: api.uid(), session: x.session, h: x.h, type: 'musique', titre: 'Musique', duree: dur});
        else if (x.type === 'cantique') items.push({id: api.uid(), session: x.session, h: x.h, type: 'cantique', num: x.num, suite: x.suite, titre: `Cantique ${x.num}${x.suite === 'priere' ? ' et prière' : x.suite === 'communications' ? ' et communications' : ''}`, duree: nx ? dur : 5});
        else if (x.type === 'serie') x.parts.forEach((_, j) => items.push(talk(x.session, j ? '' : x.h)));
        else items.push(talk(x.session, x.h, x.titre));
      });
    } else T.forEach(t => items.push(talk(t.no <= 6 ? 'am' : 'pm', '')));
    while (k < T.length) items.push(talk('pm', ''));
    // prière finale : après le dernier cantique (« … et prière ») de l'après-midi
    A.items = items;
    if (P?.theme) { const th = T.find(t => N(t.titre) === N(P.theme)); A.theme = (th ? th.titre : P.theme).replace(/^«\s*/, '« ').replace(/\s*»$/, ' »'); if (P.verset) A.theme += ' ' + P.verset; }
    if (P?.type) A.type = P.type; if (P?.annee) A.annee = P.annee;
    const am = P?.items?.find(x => x.session === 'am'), pm = P?.items?.find(x => x.session === 'pm');
    A.debut = {am: am?.h || A.debut?.am || '09:40', pm: pm?.h || A.debut?.pm || '13:20'};
  }
  async function lirePdf(A, quoi) {
    const file = await api.pickFile('.pdf'); if (!file) return false;
    let pages; try { pages = await App.files.readLayout(file); } catch (e) { api.toast('Lecture impossible : ' + e.message, 'error'); return false; }
    const plans = parsePlans(pages), prog = parseProgramme(pages);
    if (plans.talks.length >= 3) { A.plans = plans; fusionner(A); api.save(); api.toast(`Plans des discours lus : ${plans.talks.length} sujets (titres, orateur attendu, durées, interviews et démonstrations)${A.pgm ? '' : '. Importez aussi le programme (CA-copgm…) pour les horaires et les cantiques.'}`); return true; }
    if (prog.items.filter(x => x.type !== 'cantique').length >= 3) { A.pgm = prog; fusionner(A); api.save(); api.toast(`Programme lu : thème, horaires et cantiques${A.plans ? '' : '. Importez aussi les plans des discours (CA-cotk…) pour les titres exacts, les durées et les interviews.'}`); return true; }
    api.toast(quoi === 'plans' ? 'Ce PDF ne ressemble pas aux plans des discours (« No 1 … TEMPS IMPARTI »).' : 'Ce PDF ne ressemble pas au programme de l’assemblée (horaires « 9.40 Musique »…).', 'error'); return false;
  }

  /* ---------- Valeurs des champs des lettres ---------- */
  function values(A, ctx = {}) {
    const it = ctx.it || {}, zv = ctx.zoom || {}, lieu = A.repetLieu || 'Zoom';
    return {ac_theme: A.theme || '', ac_date: longDate(A.date), ac_lieu: A.lieu || '',
      ac_repet: A.repetDate ? `le ${longDate(A.repetDate).replace(/^./, c => c.toLowerCase())} ${/zoom/i.test(lieu) ? 'par Zoom' : 'à ' + lieu}` : '', ac_repet_heure: it.repet ? 'à ' + String(it.repet).replace(/^à\s*/i, '') : '',
      ac_zoom: zv.identifiant ? `N° Zoom : ${zv.identifiant}` : '', ac_code: zv.secret ? `Code secret : ${zv.secret}` : '',
      ac_discours: it.type === 'bapteme' ? String(it.titre || '').replace(/^Discours de bapt[êe]me\s*:\s*/i, '') : it.type === 'public' ? String(it.titre || '').replace(/^Discours public\s*:\s*/i, '') : it.type === 'partie' ? it.expose || '' : it.titre || '',
      ac_expose: it.expose || '', ac_partie: it.type === 'partie' ? it.titre || '' : '', ac_participation: partTxt(it),
      ac_priere: PRIERES[ctx.priere] || '', ac_session: ctx.session === 'pm' ? 'de l’après-midi' : 'du matin',
      ac_doc: A.plans?.code && it.no ? `${A.plans.code}_F_${String(it.no).padStart(3, '0')}` : ''};
  }

  /* ---------- Modèles de lettres ---------- */
  const tete = '<p style="text-align:right">{{exp_entete}}</p><p style="text-align:right">Le {{date_jour}}</p><p>Objet : Participation à l’assemblée de circonscription</p><p>F. {{prenom}} {{nom}}</p><p>{{ac_date}}</p><p>{{ac_lieu}}</p><p><br></p><p>Cher {{prenom}},</p><p>Tu participeras à la prochaine assemblée de circonscription, qui a pour thème :</p><p>{{ac_theme}}</p>';
  const pied = '<p>Je te remercie de me confirmer par mail que tu acceptes ce privilège.</p><p><br></p><p>Ton frère,</p><p>{{exp_prenom}} {{exp_nom}}</p>';
  const repet = '<p>Une répétition est prévue : {{ac_repet}} {{ac_repet_heure}}</p><p>• {{ac_zoom}}</p><p>• {{ac_code}}</p>';
  const NEUTRE = {
    priere: tete + '<p>Tu feras la prière {{ac_priere}}</p>' + pied,
    presidence: tete + '<p>Tu présideras la session {{ac_session}}.</p>' + pied,
    discours: tete + '<p>Tu présenteras le discours :</p><p>{{ac_discours}}</p><p>{{ac_participation}}</p>' + repet + pied,
    partie: tete + '<p>Tu présenteras une partie de l’exposé :</p><p>{{ac_expose}}</p><p>Partie :</p><p>{{ac_partie}}</p><p>{{ac_participation}}</p>' + repet + pied,
    bapteme: tete + '<p>Tu présenteras le discours de baptême :</p><p>{{ac_discours}}</p>' + repet + pied,
    tg: tete + '<p>Tu conduiras l’étude de La Tour de Garde (document {{ac_doc}}).</p>' + repet + pied
  };
  const modele = (A, k) => (A.lettres || {})[k] || NEUTRE[k];
  // Informations de l'assemblée écrites dans un onglet du classeur → champs
  function fieldify(html, A, src) {
    const rep = [], add = (val, f) => { val = String(val || '').trim(); if (val.length >= 3) rep.push([val, `{{${f}}}`]); };
    add(src.theme, 'ac_theme'); add(src.dateTexte, 'ac_date'); add(src.lieu, 'ac_lieu'); add(src.repetTexte, 'ac_repet'); add(src.zoom, 'ac_zoom'); add(src.code, 'ac_code');
    for (const x of src.titres || []) add(x[0], x[1]);
    rep.sort((a, b) => b[0].length - a[0].length);
    const re = s => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gi');
    for (const [a, b] of rep) html = html.replace(re(a), b);
    return html.replace(/CA-cotk\d+_F_\d+/g, '{{ac_doc}}');
  }
  function sheetToHtml(rows, A, src, k) {
    const out = [];
    rows.forEach((r, i) => {
      const cells = r.map(c => String(c ?? '').normalize('NFC').replace(/\u00a0/g, ' ').trim()).filter(Boolean);
      if (!cells.length) { out.push('<p><br></p>'); return; }
      if (/^Le$/i.test(cells[0])) return out.push('<p style="text-align:right">Le {{date_jour}}</p>');
      let t = cells.join(' ');
      if (/^(À\s*:\s*)?(«\s*F\s*»|Frère\s|F\.)/i.test(t) && i < 15) t = 'F. {{prenom}} {{nom}}';
      t = t.replace(/^Cher\s+[^,]+,$/i, 'Cher {{prenom}},').replace(/«\s*Prénom\s*»/gi, '{{prenom}}').replace(/«\s*Nom\s*»/gi, '{{nom}}')
        .replace(/^"Discours en plusieurs parties"$/i, k === 'partie' ? '{{ac_expose}}' : '{{ac_discours}}').replace(/^"Discours"$/i, '{{ac_discours}}').replace(/^"Partie de discours"$/i, '{{ac_partie}}')
        .replace(/faire la prière\s*(\.\.\.|…)/i, 'faire la prière {{ac_priere}}').replace(/présider la session (du matin|de l.apr[eè]s-midi)\./i, 'présider la session {{ac_session}}.')
        .replace(/^[⚫●•]️?\s*/, '• ');
      if (/^Une répétition est prévue/i.test(t)) t = t.replace(/\s+\d{1,2}h\d{2}\s*$/, '') + ' {{ac_repet_heure}}';
      const esc = t.replace(/&(?!amp;)/g, '&amp;').replace(/</g, '&lt;');
      out.push(`<p${i < 1 || /^Ton frère|^Ta sœur/i.test(t) ? ' style="text-align:right"' : ''}>${esc}</p>`);
    });
    let html = fieldify(out.join('\n'), A, src);
    if (k === 'bapteme') html = html.replace(/(discours de baptême[^<]*<\/p>\s*<p[^>]*>)[^<{]+(<\/p>)/i, '$1{{ac_discours}}$2');
    if (k === 'discours' && !/\{\{ac_discours\}\}/.test(html)) html = html.replace(/(intitulé\s*:\s*<\/p>\s*<p[^>]*>)[^<]+(<\/p>)/i, '$1{{ac_discours}}$2');
    return RP().styleLetter(html.replace(/(<p[^>]*>\s*<br>\s*<\/p>\s*){2,}/g, '<p><br></p>\n'), A.presentation);
  }

  /* ---------- Classeur « Publipostage Participations » ---------- */
  async function importClasseur(A) {
    const file = await api.pickFile('.xlsm,.xlsx'); if (!file) return false;
    let sheets; try { sheets = await App.files.readXlsx(file); } catch (e) { api.toast('Lecture impossible : ' + e.message, 'error'); return false; }
    const sh = n => sheets.find(s => N(s.name) === N(n)), base = sh('Base de données'); if (!base) { api.toast('Onglet « Base de données » introuvable.', 'error'); return false; }
    const val = lab => { const r = base.rows.find(r => N(r[0]).startsWith(N(lab))); return r ? String(r.slice(1).find(c => String(c ?? '').trim()) ?? '').trim() : ''; };
    const src = {theme: val('THÈME'), dateTexte: val('DATE'), lieu: val('LIEU'), repetTexte: val('RÉPÉTITIONS'), zoom: val('CODE ZOOM'), code: val('CODE SECRET'), titres: []};
    const H = base.rows.findIndex(r => r.some(c => N(c) === 'nom') && /plan/.test(N(r[0]))), hd = (base.rows[H] || []).map(N), col = k => hd.findIndex(c => c.startsWith(N(k)));
    const C = {nom: col('Nom'), prenom: col('Prénom'), asm: col('Assemblée'), disc: col('Discours'), exp: col('Discours en plusieurs'), part: col('Parties'), pri: hd.findIndex(c => /^p[ri]+[eè]res?$/.test(c) || /^prieres?$/.test(c)), partic: col('Partic'), rep: col('Répétitions'), ret: col('Retours'), rem: col('Remarques')};
    const people = base.rows.slice(H + 1).filter(r => String(r[C.nom] ?? '').trim() && /^(plan|pri)/i.test(String(r[0] ?? ''))).map(r => {
      const v = i => i >= 0 ? String(r[i] ?? '').replace(/ /g, ' ').trim() : '';
      return {plan: v(0), nom: v(C.nom).toUpperCase(), prenom: v(C.prenom), asm: v(C.asm), disc: v(C.disc), exp: v(C.exp), part: v(C.part), pri: v(C.pri), partic: v(C.partic), repet: v(C.rep), remarque: v(C.rem), retour: r[C.ret] === true || /^(true|vrai)$/i.test(v(C.ret))}; });
    for (const p of people) { if (p.disc) src.titres.push([p.disc, /bapt/i.test(p.remarque) ? 'ac_discours' : 'ac_discours']); if (p.exp) src.titres.push([p.exp, 'ac_expose']); if (p.part) src.titres.push([p.part, 'ac_partie']); }
    // lettres (onglets du classeur)
    A.lettres ??= {}; let n = 0;
    for (const [k, names] of Object.entries({priere: ['Prière'], presidence: ['Présidence AM', 'Présidence'], discours: ['Discours'], partie: ['Discours en plusieurs parties'], bapteme: ['Discours de Baptême'], tg: ['Tour de Garde']})) {
      const s = names.map(sh).find(Boolean); if (s) { A.lettres[k] = sheetToHtml(s.rows, A, src, k); n++; } }
    // assemblée déjà préparée dans le classeur : informations et orateurs repris si l'assemblée est vide
    const vide = !A.items.some(x => x.nom) && (!A.theme || N(A.theme).includes(N(src.theme)) || N(src.theme).includes(N(A.theme)));
    if (vide) {
      A.theme ||= src.theme; A.date ||= isoOf(src.dateTexte); A.lieu ||= src.lieu; A.repetDate ||= isoOf(src.repetTexte);
      const pres = lab => { const r = base.rows.find(r => N(r[0]).startsWith(N(lab))); return r ? {nom: String(r[2] ?? '').trim().toUpperCase(), prenom: String(r[3] ?? '').trim(), asm: String(r[4] ?? '').trim(), retour: r[5] === true} : null; };
      A.pres = {am: pres('PRESIDENT AM') || {}, pm: pres('PRESIDENT PM') || {}};
      const pr = people.filter(p => /^pri/i.test(p.plan)); A.prieres = {};
      for (const p of pr) A.prieres[/matin/i.test(p.pri) ? 'am' : /apr[eè]s/i.test(p.pri) ? 'pm' : 'fin'] = {nom: p.nom, prenom: p.prenom, asm: p.asm, retour: p.retour};
      // orateurs : ils seront rattachés aux sujets de même titre (ou de même n° de plan) quand les plans seront importés
      A.orateursClasseur = people.filter(p => /^plan/i.test(p.plan));
      if (!A.items.length) A.items = A.orateursClasseur.map(p => ({id: api.uid(), session: +(/(\d+)/.exec(p.plan) || [])[1] <= 6 ? 'am' : 'pm', type: p.exp ? 'partie' : /bapt/i.test(p.remarque) ? 'bapteme' : /tour de garde/i.test(p.disc) ? 'tg' : /public/i.test(p.remarque) ? 'public' : 'discours',
        titre: p.part || p.disc, expose: p.exp, no: +(/(\d+)/.exec(p.plan) || [])[1] || '', plan: p.plan, role: isMe(p) ? 'rc' : 'ancien', duree: 15, parts: p.partic ? [{type: p.partic.replace(/\s*\d+\s*min\.?/i, '').trim() || 'Participation', duree: +((/(\d+)\s*min/i.exec(p.partic) || [])[1] || 0)}] : [],
        nom: p.nom, prenom: p.prenom, asm: p.asm, retour: p.retour, repet: p.repet, remarque: /^(discours|etude|étude)/i.test(p.remarque) ? '' : p.remarque}));
    }
    api.save();
    api.toast(`Classeur importé : ${n} modèle${n > 1 ? 's' : ''} de lettre${vide ? ', informations, présidents, prières et orateurs' : ' (les orateurs du classeur concernent une autre assemblée : non repris)'}. Il est gardé, chiffré, dans l’application : vous pouvez supprimer le fichier de votre ordinateur.`);
    return {zoom: src.zoom, code: src.code};
  }

  /* ---------- Lettres ---------- */
  // destinataires : présidents, prières, orateurs (sauf le responsable de circonscription lui-même)
  function destinataires(A) {
    const out = [];
    for (const s of ['am', 'pm']) { const p = A.pres?.[s]; if (p?.nom && !isMe(p)) out.push({k: 'presidence', p, ctx: {session: s}, lib: `Présidence ${s === 'am' ? 'du matin' : 'de l’après-midi'}`, cle: 'pres-' + s}); }
    for (const s of ['am', 'pm', 'fin']) { const p = A.prieres?.[s]; if (p?.nom && !isMe(p)) out.push({k: 'priere', p, ctx: {priere: s}, lib: `Prière ${PRIERES[s].replace(/\.$/, '')}`, cle: 'pri-' + s}); }
    for (const it of A.items.filter(x => TALK.includes(x.type) && x.nom && !isMe(x))) out.push({k: it.type === 'public' ? 'discours' : it.type, p: it, ctx: {it}, lib: it.type === 'partie' ? `${it.expose} : ${it.titre}` : it.titre, cle: it.id});
    return out;
  }
  async function zoomVals(A) {
    if (!A.zoom?.id) return {};
    if (!api.vault.isOpen) { const pw = await api.askPassword('Coffre', 'Les identifiants Zoom des répétitions sont dans le coffre : saisissez le mot de passe maître.'); if (!pw) throw new Error('coffre fermé'); await api.vault.open(pw); }
    return api.vault.entries.find(e => e.id === A.zoom.id) || {};
  }
  async function lettreBytes(A, d, zoom) {
    const html = App.pdf.merge(RP().styleLetter(modele(A, d.k).replace(/<!--mf1-->/, '').replace(/ ?<img src="data:image[^>]+>/, ''), A.presentation),
      App.fields.values({person: {prenom: d.p.prenom, nom: d.p.nom, assemblee: d.p.asm, civilite: 'Frère'}, ac: {A, ctx: {...d.ctx, zoom}}}));
    return RP().onePage(html.replace(/<p[^>]*>\s*(•\s*)?<\/p>/g, ''), `Assemblée de circonscription — ${nomOf(d.p)}`);
  }
  const lettreNom = (A, d) => App.pdf.fileName(`AC-${A.type || 'RC'} ${A.annee || ''} - ${d.p.plan ? d.p.plan + ' - ' : ''}${LETTRES[d.k]} - ${d.p.nom} ${d.p.prenom}`) + '.pdf';

  /* ---------- Programme des sessions (PDF) ---------- */
  async function programmePdf(A) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, T = t => App.pdf.clean(String(t ?? ''));
    const doc = await PDFDocument.create(), Rf = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    const W = 595.28, H = 841.89, M = 40, ink = rgb(.1, .12, .15), mute = rgb(.42, .45, .5), blue = rgb(.12, .25, .45), band = rgb(.9, .94, .99);
    const wrap = (t, f, s, w) => { const out = []; let c = ''; for (const wd of T(t).split(' ')) { const nx = c ? c + ' ' + wd : wd; if (f.widthOfTextAtSize(nx, s) > w && c) { out.push(c); c = wd; } else c = nx; } if (c) out.push(c); return out; };
    const cH = M, cT = M + 50, cD = W - M - 190, cO = W - M - 150, wT = cD - cT - 8;
    for (const sess of ['am', 'pm']) {
      const page = doc.addPage([W, H]); let y = H - M;
      const center = (t, f, s, c = ink) => { for (const l of wrap(t, f, s, W - 2 * M)) { page.drawText(l, {x: (W - f.widthOfTextAtSize(l, s)) / 2, y: y - s, size: s, font: f, color: c}); y -= s * 1.4; } };
      center('ASSEMBLÉE DE CIRCONSCRIPTION', B, 16, blue); y -= 4; center(A.theme || '', B, 13); y -= 2; center(longDate(A.date), Rf, 11.5, mute); y -= 12;
      page.drawRectangle({x: M, y: y - 24, width: W - 2 * M, height: 24, color: blue}); const st = sess === 'am' ? 'SESSION DU MATIN' : 'SESSION DE L’APRÈS-MIDI';
      page.drawText(T(st), {x: (W - B.widthOfTextAtSize(T(st), 12)) / 2, y: y - 16.5, size: 12, font: B, color: rgb(1, 1, 1)}); y -= 36;
      const pres = A.pres?.[sess] || {}, {rows} = timed(A, sess); let serie = null, n = 0;
      const ligne = (h, titre, sub, duree, p, opts = {}) => {
        const tl = wrap(titre, B, 11, wT - (opts.ind || 0)), sl = sub ? wrap(sub, Rf, 9, wT - (opts.ind || 0)) : [], hh = Math.max(tl.length * 15 + sl.length * 12, p?.asm ? 28 : 16) + 14;
        if (opts.fond) page.drawRectangle({x: M, y: y - hh + 4, width: W - 2 * M, height: hh, color: band});
        const y0 = y - 7;
        if (h != null) page.drawText(fmt(h), {x: cH, y: y0 - 11, size: 11, font: B, color: ink});
        tl.forEach((l, k) => page.drawText(l, {x: cT + (opts.ind || 0), y: y0 - 11 - k * 15, size: 11, font: B, color: ink}));
        sl.forEach((l, k) => page.drawText(l, {x: cT + (opts.ind || 0), y: y0 - 13 - tl.length * 15 - k * 12, size: 9, font: Rf, color: mute}));
        if (duree) page.drawText(`${duree} min`, {x: cD, y: y0 - 11, size: 10, font: Rf, color: mute});
        if (p?.nom) { page.drawText(T(nomOf(p)), {x: cO, y: y0 - 11, size: 10.5, font: B, color: ink}); if (p.asm) page.drawText(T(p.asm), {x: cO, y: y0 - 24, size: 9, font: Rf, color: mute}); }
        y -= hh; page.drawLine({start: {x: M, y: y + 4}, end: {x: W - M, y: y + 4}, thickness: .4, color: rgb(.85, .87, .9)});
      };
      for (const {it, h} of rows) {
        if (it.type === 'partie') { if (!serie || N(serie) !== N(it.expose)) { serie = it.expose; n = 0; y -= 10; for (const l of wrap(`Exposé en ${['', 'une', 'deux', 'trois', 'quatre', 'cinq'][A.items.filter(x => x.type === 'partie' && N(x.expose) === N(it.expose)).length] || 'plusieurs'} parties : ${it.expose}`, B, 11, W - 2 * M - 50)) { page.drawText(l, {x: cT, y: y - 11, size: 11, font: B, color: blue}); y -= 16; } }
          ligne(h, `${++n}. ${it.titre}`, [it.plan, partTxt(it), it.remarque].filter(Boolean).join(' · '), it.duree, it, {ind: 14}); continue; }
        serie = null;
        if (it.type === 'musique') { ligne(h, 'Musique', '', it.duree, pres, {fond: true}); continue; }
        if (it.type === 'cantique') { const premier = it === rows.find(r => r.it.type === 'cantique')?.it, pri = it.suite === 'priere' ? (premier ? sess : 'fin') : null;
          ligne(h, it.titre, '', it.duree, pres, {fond: true});
          if (pri && A.prieres?.[pri]?.nom) ligne(null, 'Prière', '', 0, A.prieres[pri], {ind: 14});
          continue; }
        const titre = it.type === 'tg' ? 'Étude de La Tour de Garde' : it.titre;
        ligne(h, titre, [it.plan, partTxt(it), it.remarque].filter(Boolean).join(' · '), it.duree, it);
      }
      page.drawText(T(`Mon Bureau${App.circoPied()} · mis à jour le ${api.dateLongue()}`), {x: M, y: 18, size: 7, font: Rf, color: mute});
    }
    return doc.save();
  }

  /* ---------- Répétitions : un créneau par sujet avec interview ou démonstration (le double s'il y en a plusieurs) ---------- */
  const aRepeter = A => A.items.filter(it => TALK.includes(it.type) && it.type !== 'tg' && (it.parts || []).length && !isMe(it));
  // l'étude de La Tour de Garde se répète en premier, pendant une heure ; puis un créneau par sujet avec interview ou démonstration
  function planRepet(A) {
    let t = toMin(A.repetDebut); if (t == null) return 0; const pas = Number(A.repetPas) || 10, L = aRepeter(A);
    const tg = A.items.find(it => it.type === 'tg' && it.nom && !isMe(it)); if (tg) { tg.repet = fmtH(t); t += 60; }
    for (const it of L) { it.repet = fmtH(t); t += ((it.parts || []).length > 1 || /s$/.test(it.parts?.[0]?.type || '') ? 2 : 1) * pas; }
    return L.length + (tg ? 1 : 0);
  }
  // Un frère n'est utilisé qu'une fois par assemblée (sauf le responsable de circonscription) : rôles de chacun
  function emplois(A) {
    const m = new Map(), add = (p, lib) => { if (!p?.nom || isMe(p)) return; const k = N(`${p.nom} ${p.prenom}`); (m.get(k) || m.set(k, []).get(k)).push(lib); };
    add(A.pres?.am, 'président du matin'); add(A.pres?.pm, 'président de l’après-midi');
    add(A.prieres?.am, 'prière du matin'); add(A.prieres?.pm, 'prière de l’après-midi'); add(A.prieres?.fin, 'prière finale');
    for (const it of A.items.filter(x => TALK.includes(x.type))) add(it, it.plan || it.titre);
    return m;
  }
  const doublon = (A, p, moiLib) => { if (!p?.nom || isMe(p)) return ''; const l = emplois(A).get(N(`${p.nom} ${p.prenom}`)) || []; return l.length > 1 ? 'aussi : ' + l.filter(x => x !== moiLib).join(', ') : ''; };
  return {store, emplois, doublon, timed, parsePlans, parseProgramme, fusionner, lirePdf, values, modele, NEUTRE, importClasseur, destinataires, zoomVals, lettreBytes, lettreNom, programmePdf, planRepet, aRepeter,
    TALK, ROLES, LETTRES, PRIERES, nomOf, isMe, moi, longDate, fmt, fmtH, toMin, partTxt, N};
})();

App.registerSkill({
  id: 'ac', name: 'Assemblées de circonscription', icon: '🏟️', group: 'metier', order: 13, version: '1.0',
  description: 'Assemblées de circonscription : programme officiel, attribution des sujets, présidents et prières, lettres de participation, répétitions.',
  mount(el, api) {
    const X = App.ac, S = X.store(), st = App.acState ??= {id: null}, draw = () => this.mount(el, api);
    const A = S.assemblees.find(a => a.id === st.id) || S.assemblees.at(-1); if (A) st.id = A.id;
    const head = `<div class="page-head"><div><h1>Assemblées de circonscription</h1><p>Programme, orateurs, présidents et prières, lettres de participation et répétitions.</p></div></div>`;
    const nouvelle = (type, from) => { const a = {id: api.uid(), type, annee: '', theme: '', date: '', lieu: from?.lieu || '', debut: {am: '09:40', pm: '13:20'}, items: [], pres: {am: {}, pm: {}}, prieres: {},
      repetLieu: from?.repetLieu || 'Zoom', zoom: from?.zoom || null, presentation: from?.presentation || 'officielle', lettres: from?.lettres ? JSON.parse(JSON.stringify(from.lettres)) : {}}; S.assemblees.push(a); st.id = a.id; api.save(); return a; };
    if (!A) {
      el.innerHTML = `${head}<div class="card stack" style="max-width:760px"><strong>Commencer</strong>
        <p class="small muted" style="margin:0">Créez l’assemblée, puis importez le programme officiel (PDF « CA-copgm… » : thème, horaires, cantiques) et les plans des discours (PDF « CA-cotk… » : titres, orateur attendu, durées, interviews et démonstrations). Votre classeur « Publipostage Participations » apporte les textes de vos lettres.</p>
        <div class="row"><button class="btn primary" data-new="RC">+ Assemblée avec le responsable de circonscription</button><button class="btn" data-new="RF">+ Assemblée avec le représentant de la filiale</button></div></div>`;
      el.querySelectorAll('[data-new]').forEach(b => b.addEventListener('click', () => { nouvelle(b.dataset.new); draw(); }));
      return;
    }
    A.items ??= []; A.pres ??= {am: {}, pm: {}}; A.prieres ??= {}; A.lettres ??= {}; A.debut ??= {am: '09:40', pm: '13:20'};
    for (const k of Object.keys(X.LETTRES)) if (!A.lettres[k]) { const src = S.assemblees.filter(a => a !== A && a.lettres?.[k]).at(-1); if (src) { A.lettres[k] = src.lettres[k]; api.save(); } }
    // orateurs du classeur rattachés aux sujets de même titre ou de même n° de plan
    if (A.orateursClasseur?.length && A.plans) { for (const p of A.orateursClasseur) { const it = A.items.find(x => X.TALK.includes(x.type) && !x.nom && (X.N(x.titre) === X.N(p.part || p.disc) || String(x.no) === String((/(\d+)/.exec(p.plan) || [])[1])));
      if (it) Object.assign(it, {nom: p.nom, prenom: p.prenom, asm: p.asm, retour: p.retour, repet: p.repet}); } delete A.orateursClasseur; api.save(); }
    const persons = api.data.persons, statut = p => App.reunionPP.statutOf(p), M0 = X.moi();
    const anciens = persons.filter(p => p.fonction === 'Ancien' && !statut(p).gone).sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr'));
    const ancienOf = it => anciens.find(p => api.norm(`${p.nom} ${p.prenom}`) === api.norm(`${it.nom} ${it.prenom}`));
    const pionnier = p => ['PP', 'PS'].includes(statut(p).st);
    const alerte = it => { const d = X.doublon(A, it, it.plan || it.titre); if (d) return 'déjà utilisé à cette assemblée (' + d.replace(/^aussi : /, '') + ')'; if (!it.nom || X.isMe(it)) return it.role === 'rc' && it.nom && !X.isMe(it) ? 'sujet du responsable de circonscription' : '';
      const a = ancienOf(it); if (!a) return anciens.length ? 'pas ancien dans l’annuaire' : ''; if (it.role === 'ancien-pionnier' && !pionnier(a)) return 'le plan demande un ancien qui est pionnier'; if (it.role === 'rc') return 'sujet du responsable de circonscription'; return ''; };
    const D = X.destinataires(A), nRet = D.filter(d => d.p.retour).length;
    const pers = (k, p) => `<input type="text" data-p="${k}" list="acPers" value="${api.esc([(p?.nom || '').toUpperCase(), p?.prenom].filter(Boolean).join(' '))}" placeholder="NOM Prénom" style="min-width:150px">`;
    const LIB = {'pres:am': 'président du matin', 'pres:pm': 'président de l’après-midi', 'pri:am': 'prière du matin', 'pri:pm': 'prière de l’après-midi', 'pri:fin': 'prière finale'};
    const dbl = (k, p) => { const d = X.doublon(A, p, LIB[k]); return d ? `<div class="small" style="color:#a85a00">⚠ déjà utilisé (${api.esc(d.replace(/^aussi : /, ''))})</div>` : ''; };
    const ret = (k, p) => p?.nom && !X.isMe(p) ? `<label class="small" style="display:inline-flex;gap:4px;align-items:center;${p.retour ? 'color:var(--ok,#2e7d32);font-weight:600' : ''}"><input type="checkbox" data-r="${k}" ${p.retour ? 'checked' : ''}>${p.retour ? 'Accepte' : 'En attente'}</label>` : '';
    const zooms = api.vault.isOpen ? api.vault.entries.filter(v => v.categorie === 'Zoom') : null;
    const lignesSess = sess => { const {rows} = X.timed(A, sess); let serie = null;
      return rows.map(({it, h}) => {
        if (!X.TALK.includes(it.type)) { serie = null; return `<tr data-id="${it.id}" style="background:#f3f5f8"><td style="font-weight:600">${X.fmt(h)}</td><td colspan="2">${api.esc(it.titre)}</td><td>${it.duree || ''}</td><td colspan="6" class="small muted">${it.type === 'musique' || it.suite === 'communications' || it.type === 'cantique' ? 'Président de la session' : ''}</td></tr>`; }
        const head2 = it.type === 'partie' && X.N(serie) !== X.N(it.expose) ? `<tr><td></td><td colspan="9"><strong style="color:#1f4e79">Exposé en plusieurs parties : ${api.esc(it.expose)}</strong></td></tr>` : ''; serie = it.type === 'partie' ? it.expose : null;
        const al = alerte(it);
        return head2 + `<tr data-id="${it.id}"><td style="font-weight:600;white-space:nowrap">${X.fmt(h)}</td>
          <td style="min-width:260px">${it.type === 'partie' ? '<span class="small muted">• </span>' : ''}<strong>${api.esc(it.type === 'tg' ? 'Étude de La Tour de Garde' : it.titre)}</strong><div class="small muted">${[it.plan, X.ROLES[it.role]].filter(Boolean).map(api.esc).join(' · ')}</div></td>
          <td class="small">${(it.parts || []).map(x => `<span class="pill">${api.esc(x.type)} ${x.duree || ''} min</span>`).join(' ')}</td>
          <td><input type="number" data-c="duree" min="0" value="${it.duree || ''}" style="width:64px"></td>
          <td>${pers('it:' + it.id, it)}${al ? `<div class="small" style="color:#a85a00">⚠ ${al}</div>` : ''}</td>
          <td>${ret('it:' + it.id, it)}</td><td><input type="text" data-c="asm" value="${api.esc(it.asm || '')}" style="min-width:110px"></td>
          <td><input type="text" data-c="repet" value="${api.esc(it.repet || '')}" placeholder="—" style="width:70px"></td><td><input type="text" data-c="remarque" value="${api.esc(it.remarque || '')}" style="min-width:120px"></td>
          <td style="white-space:nowrap">${it.nom && !X.isMe(it) ? `<button class="btn" data-pdf="${it.id}" title="Lettre (PDF)">📄</button><button class="btn" data-mail="${it.id}" title="Préparer le mail">✉</button>` : ''}</td></tr>`; }).join(''); };
    el.innerHTML = `${head}
      <div class="row" style="margin-bottom:12px;flex-wrap:wrap;gap:8px">
        <select id="aSel" style="width:auto;font-weight:600">${S.assemblees.map(a => `<option value="${a.id}" ${a.id === A.id ? 'selected' : ''}>AC-${a.type} ${api.esc(a.annee || '')}${a.date ? ' — ' + api.esc(X.longDate(a.date)) : ''}</option>`).join('')}</select>
        <button class="btn" data-new="RC">+ AC-RC</button><button class="btn" data-new="RF">+ AC-RF</button><span style="flex:1"></span>
        <button class="btn" id="aPgm" title="Programme officiel « CA-copgm… » : thème, horaires, cantiques">Programme (PDF)…</button><button class="btn" id="aTk" title="Plans « CA-cotk… » : titres, orateur attendu, durées, interviews et démonstrations">Plans des discours (PDF)…</button><button class="btn" id="aXls">Classeur Excel…</button></div>
      ${App.attrib.bandeau(A.date, A, api)}
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:12px;align-items:start">
        <div class="card stack" id="aInfo"><strong>Assemblée ${A.type === 'RF' ? 'avec le représentant de la filiale' : 'avec le responsable de circonscription'}</strong>
          <div class="form-grid">
            <label class="field"><span>Année de service</span><input type="text" data-f="annee" value="${api.esc(A.annee || '')}" placeholder="2026-2027"></label>
            <label class="field"><span>Date</span><input type="date" data-f="date" value="${api.esc(A.date || '')}"></label>
            <label class="field wide"><span>Thème</span><input type="text" data-f="theme" value="${api.esc(A.theme || '')}"></label>
            <label class="field wide"><span>Lieu</span><input type="text" data-f="lieu" value="${api.esc(A.lieu || '')}"></label>
            <label class="field"><span>Début du matin</span><input type="time" data-d="am" value="${api.esc(A.debut.am || '')}"></label><label class="field"><span>Début de l’après-midi</span><input type="time" data-d="pm" value="${api.esc(A.debut.pm || '')}"></label></div>
          <strong class="small">Présidents et prières</strong>
          <table class="list"><tbody>
            <tr><td class="small">Président du matin</td><td>${pers('pres:am', A.pres.am)}${dbl('pres:am', A.pres.am)}</td><td>${ret('pres:am', A.pres.am)}</td></tr>
            <tr><td class="small">Président de l’après-midi</td><td>${pers('pres:pm', A.pres.pm)}${dbl('pres:pm', A.pres.pm)}</td><td>${ret('pres:pm', A.pres.pm)}</td></tr>
            <tr><td class="small">Prière du matin</td><td>${pers('pri:am', A.prieres.am)}${dbl('pri:am', A.prieres.am)}</td><td>${ret('pri:am', A.prieres.am)}</td></tr>
            <tr><td class="small">Prière du début de l’après-midi</td><td>${pers('pri:pm', A.prieres.pm)}${dbl('pri:pm', A.prieres.pm)}</td><td>${ret('pri:pm', A.prieres.pm)}</td></tr>
            <tr><td class="small">Prière finale</td><td>${pers('pri:fin', A.prieres.fin)}${dbl('pri:fin', A.prieres.fin)}</td><td>${ret('pri:fin', A.prieres.fin)}</td></tr></tbody></table></div>
        <div class="card stack" id="aRep"><strong>Répétitions</strong>
          <div class="form-grid">
            <label class="field"><span>Date</span><input type="date" data-f="repetDate" value="${api.esc(A.repetDate || '')}"></label><label class="field"><span>Lieu</span><input type="text" data-f="repetLieu" value="${api.esc(A.repetLieu || 'Zoom')}"></label>
            <label class="field"><span>Première répétition</span><input type="time" data-f="repetDebut" value="${api.esc(A.repetDebut || '')}"></label><label class="field"><span>Créneau (min)</span><input type="number" min="5" max="60" data-f="repetPas" value="${api.esc(A.repetPas || 10)}" title="Le double s’il y a plusieurs interviews ou démonstrations"></label></div>
          <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="aRepCalc">↻ Calculer les horaires</button><span class="small muted">${X.aRepeter(A).length} sujet(s) avec interview ou démonstration ; l’étude de La Tour de Garde est répétée en premier, pendant une heure.</span></div>
          <div class="row small" style="gap:8px;flex-wrap:wrap;align-items:center"><strong>Zoom :</strong>${zooms ? `<select id="aZoom" style="width:auto"><option value="">— fiche « Zoom » du coffre —</option>${zooms.map(v => `<option value="${v.id}" ${A.zoom?.id === v.id ? 'selected' : ''}>${api.esc(v.titre)}</option>`).join('')}</select>` : `<span>${A.zoom?.titre ? '🔐 ' + api.esc(A.zoom.titre) : '<span class="muted">aucune fiche choisie</span>'}</span><button class="btn" id="aVault">Ouvrir le coffre…</button>`}</div>
          <p class="small muted" style="margin:0">Les identifiants Zoom restent dans le coffre ; ils ne sont lus qu’au moment de produire les lettres.</p></div>
        <div class="card stack"><strong>Lettres de participation</strong>
          ${Object.entries(X.LETTRES).map(([k, l]) => `<div class="row small"><span style="flex:1">${l} ${A.lettres[k] ? '<span class="pill ok">votre modèle</span>' : '<span class="pill">modèle neutre</span>'}</span><button class="btn" data-edit="${k}">Modifier</button></div>`).join('')}
          <div class="row small"><label style="flex:1;display:flex;gap:8px;align-items:center">Présentation <select id="aPres" style="width:auto">${Object.entries(App.reunionPP.PRESENTATIONS).map(([k, p]) => `<option value="${k}" ${(A.presentation || 'officielle') === k ? 'selected' : ''}>${p.label}</option>`).join('')}</select></label></div>
          <div class="row"><button class="btn primary" id="aZip">Toutes les lettres (ZIP)</button><button class="btn" id="aProg">Programme des sessions (PDF)</button></div>
          <p class="small muted" style="margin:0">${D.length} lettre(s) : présidents, prières et orateurs ; vos propres sujets n’en ont pas. Retours : ${nRet} / ${D.length} ont accepté.</p></div>
      </div>
      ${(() => { const d = [...X.emplois(A).entries()].filter(([, l]) => l.length > 1); return d.length ? `<div class="notice warn small" style="margin-top:12px">Un frère ne doit être utilisé qu’une fois par assemblée : ${d.length} frère${d.length > 1 ? 's sont utilisés' : ' est utilisé'} plusieurs fois (signalé${d.length > 1 ? 's' : ''} ⚠ ci-dessous).</div>` : ''; })()}
      <div class="card stack" style="margin-top:12px"><strong>Programme et orateurs</strong>
        ${A.items.length ? `<div class="table-wrap"><table class="list zebra" id="aTab"><thead><tr><th>Heure</th><th>Sujet</th><th>Interviews / démos</th><th>Min.</th><th>Orateur</th><th>Retour</th><th>Assemblée</th><th>Répétition</th><th>Remarque</th><th></th></tr></thead><tbody>
          <tr><td colspan="10" style="background:#e9f1fb"><strong>Session du matin</strong></td></tr>${lignesSess('am')}
          <tr><td colspan="10" style="background:#e9f1fb"><strong>Session de l’après-midi</strong></td></tr>${lignesSess('pm')}</tbody></table></div>`
          : '<p class="small muted" style="margin:0">Importez le programme officiel et les plans des discours (boutons en haut) : le programme, les durées et les sujets se remplissent.</p>'}
        <datalist id="acPers">${M0 ? `<option value="${api.esc(M0.nom + ' ' + M0.prenom)}">Responsable de circonscription</option>` : ''}${(() => { const E = X.emplois(A); return anciens.filter(p => !M0 || !X.isMe(p)).sort((a, b) => (E.has(X.N(`${a.nom} ${a.prenom}`)) ? 1 : 0) - (E.has(X.N(`${b.nom} ${b.prenom}`)) ? 1 : 0)).map(p => { const u = E.get(X.N(`${p.nom} ${p.prenom}`)); return `<option value="${api.esc((p.nom || '').toUpperCase() + ' ' + (p.prenom || ''))}">${u ? '✖ déjà : ' + api.esc(u.join(', ')) + ' · ' : ''}${pionnier(p) ? statut(p).st + ' · ' : ''}${api.esc(p.assemblee || '')}</option>`; }).join(''); })()}</datalist>
        <p class="small muted" style="margin:0">Orateurs proposés : vous-même et les anciens de l’annuaire (PP ou PS indiqués). Le plan précise l’orateur attendu (responsable de circonscription, ancien, ancien qui est pionnier) : un choix qui ne correspond pas est signalé.</p></div>`;

    const save = () => api.save();
    api.$('#aSel', el).addEventListener('change', e => { st.id = e.target.value; draw(); });
    el.querySelectorAll('[data-new]').forEach(b => b.addEventListener('click', async () => { if (!await api.confirm('Nouvelle assemblée', `Créer une assemblée ${b.dataset.new === 'RF' ? 'avec le représentant de la filiale' : 'avec le responsable de circonscription'} ? Le lieu, la présentation et vos modèles de lettres sont repris.`, 'Créer')) return; nouvelle(b.dataset.new, A); draw(); }));
    api.$('#aPgm', el).addEventListener('click', async () => { if (await X.lirePdf(A, 'pgm')) draw(); });
    api.$('#aTk', el).addEventListener('click', async () => { if (await X.lirePdf(A, 'plans')) draw(); });
    api.$('#aXls', el).addEventListener('click', async () => {
      const r = await X.importClasseur(A); if (!r) return;
      if (r.zoom && !A.zoom && await api.confirm('Zoom des répétitions', 'Le classeur contient un numéro Zoom et son code secret. Les enregistrer dans le coffre (fiche « Zoom ») pour les lettres ? Ils ne seront pas gardés ailleurs.', 'Enregistrer dans le coffre')) {
        try { if (!api.vault.isOpen) { const pw = await api.askPassword('Coffre', 'Mot de passe maître :'); if (pw) await api.vault.open(pw); }
          if (api.vault.isOpen) { const v = {id: api.uid(), titre: 'Zoom assemblée de circonscription', categorie: 'Zoom', identifiant: r.zoom.replace(/^N°\s*Zoom\s*:\s*/i, ''), secret: r.code.replace(/^Code secret\s*:\s*/i, '')}; api.vault.entries.push(v); await api.vault.save(); A.zoom = {id: v.id, titre: v.titre}; save(); } } catch (e) { api.toast('Coffre : ' + e.message, 'error'); } }
      draw(); });
    api.$('#aInfo', el).addEventListener('change', e => { const f = e.target.dataset.f, d = e.target.dataset.d; if (f) { A[f] = e.target.value.trim(); save(); if (f === 'date' || f === 'annee') draw(); } if (d) { A.debut[d] = e.target.value; for (const it of A.items) if (it.session === d) it.h = ''; save(); draw(); } });
    api.$('#aRep', el).addEventListener('change', e => { const f = e.target.dataset.f; if (f) { A[f] = e.target.value.trim(); save(); } });
    api.$('#aRepCalc', el).addEventListener('click', () => { const v = api.$('[data-f=repetDebut]', el).value; if (v) A.repetDebut = v; if (!A.repetDebut) return api.toast('Indiquez l’heure de la première répétition.', 'error'); const n = X.planRepet(A); save(); draw(); api.toast(`Horaires de répétition proposés pour ${n} sujet(s)`); });
    api.$('#aZoom', el)?.addEventListener('change', e => { const v = api.vault.entries.find(x => x.id === e.target.value); A.zoom = v ? {id: v.id, titre: v.titre} : null; save(); });
    api.$('#aVault', el)?.addEventListener('click', async () => { const pw = await api.askPassword('Coffre', 'Mot de passe maître :'); if (!pw) return; try { await api.vault.open(pw); draw(); } catch (e) { api.toast('Mot de passe incorrect.', 'error'); } });
    api.$('#aPres', el).addEventListener('change', e => { A.presentation = e.target.value; save(); api.toast('Présentation appliquée aux lettres'); });
    el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => App.reunionPP.editLettre({get lettres() { return A.lettres; }, set lettres(v) { A.lettres = v; }}, b.dataset.edit, draw, {titre: X.LETTRES[b.dataset.edit], modele: X.modele(A, b.dataset.edit), groupe: 'ac'})));
    // personnes (présidents, prières, orateurs)
    const cible = k => { const [t, id] = k.split(':'); if (t === 'it') return A.items.find(x => x.id === id); if (t === 'pres') return (A.pres[id] ??= {}); return (A.prieres[id] ??= {}); };
    el.querySelectorAll('[data-p]').forEach(i => i.addEventListener('change', e => { const o = cible(i.dataset.p), v = e.target.value.trim(), m = /^([A-ZÀ-Ý'’\- ]{2,}?)\s+([A-ZÀ-Ý][^A-Z].*)$/.exec(v);
      if (!v) { o.nom = ''; o.prenom = ''; o.asm = ''; o.retour = false; } else if (m) { o.nom = m[1].trim(); o.prenom = m[2].trim(); } else { const [a, ...b] = v.split(' '); o.nom = (a || '').toUpperCase(); o.prenom = b.join(' '); }
      if (X.isMe(o) && M0) o.asm = M0.asm; else { const p = ancienOf(o); if (p) o.asm = p.assemblee || o.asm; }
      const lib = i.dataset.p.startsWith('it:') ? (o.plan || o.titre) : LIB[i.dataset.p], d = X.doublon(A, o, lib); if (d) api.toast(`${X.nomOf(o)} est déjà utilisé à cette assemblée (${d.replace(/^aussi : /, '')}) : un frère ne doit être utilisé qu’une fois.`, 'error');
      save(); draw(); }));
    el.querySelectorAll('[data-r]').forEach(i => i.addEventListener('change', e => { cible(i.dataset.r).retour = e.target.checked; save(); draw(); }));
    api.$('#aTab', el)?.addEventListener('change', e => { const tr = e.target.closest('tr[data-id]'), c = e.target.dataset.c; if (!tr || !c) return; const it = A.items.find(x => x.id === tr.dataset.id);
      it[c] = c === 'duree' ? Math.max(0, Number(e.target.value) || 0) : e.target.value.trim(); save(); if (c === 'duree') draw(); });
    const dOf = id => D.find(d => d.cle === id);
    el.querySelectorAll('[data-pdf]').forEach(b => b.addEventListener('click', async () => { const d = dOf(b.dataset.pdf); try { api.download(X.lettreNom(A, d), new Blob([await X.lettreBytes(A, d, await X.zoomVals(A))], {type: 'application/pdf'})); } catch (err) { if (err.message !== 'coffre fermé') api.toast('Erreur PDF : ' + err.message, 'error'); } }));
    el.querySelectorAll('[data-mail]').forEach(b => b.addEventListener('click', async () => {
      const d = dOf(b.dataset.mail); let bytes; try { bytes = await X.lettreBytes(A, d, await X.zoomVals(A)); } catch (err) { return; }
      const p = persons.find(x => api.norm(`${x.nom} ${x.prenom}`) === api.norm(`${d.p.nom} ${d.p.prenom}`)), nom = X.lettreNom(A, d), blob = new Blob([bytes], {type: 'application/pdf'});
      const sig = [api.data.settings.profil?.prenom, api.data.settings.profil?.nom].filter(Boolean).join(' '), mk = 'ac-lettre', mv = {prenom: d.p.prenom || '', sujet: d.lib || '', date: X.longDate(A.date), signature: sig};
      const origine = {subj: `Assemblée de circonscription du ${X.longDate(A.date)} — ta participation`, body: `Bonjour ${d.p.prenom || ''},\n\nTu trouveras ci-joint ta lettre de participation à l’assemblée de circonscription du ${X.longDate(A.date)} : ${d.lib}.\n\nMerci de me confirmer que tu acceptes ce privilège.\n\nFraternellement,\n${sig}`};
      const ap = App.mailer.appliquer(mk, origine.subj, origine.body, mv);
      await api.modal({title: `Lettre de participation — ${X.nomOf(d.p)}`, wide: true, body: `<p class="small muted" style="margin-top:0">📕 <strong>${api.esc(nom)}</strong></p>
        <label class="field"><span>À</span><input type="text" id="mTo" value="${api.esc(p?.email || '')}" placeholder="adresse mail"></label>
        <label class="field"><span>Objet</span><input type="text" id="mSubj" value="${api.esc(ap.subj)}"></label><label class="field"><span>Message</span><textarea id="mBody" rows="8">${api.esc(ap.body)}</textarea></label>${App.mailer.noteRetenu(ap)}
        <p class="small muted" style="margin:6px 0 0">Rien ne part sans vous : « ${App.mailer.libelle()} » prépare le mail et télécharge la lettre, à joindre.</p>`,
        actions: [{label: 'Annuler', value: null}, App.mailer.actionOrigine(mk, origine), {label: App.mailer.libelle(), kind: 'primary', onClick: bx => { const m = {to: api.$('#mTo', bx).value.split(/[,;\s]+/).filter(x => /@/.test(x)), subj: api.$('#mSubj', bx).value, body: api.$('#mBody', bx).value};
          App.mailer.retenir(mk, m.subj, m.body, mv, origine); App.mailer.envoyer({...m, blob, fileName: nom}); return 'ok'; }}]});
    }));
    api.$('#aZip', el).addEventListener('click', async e => {
      if (!D.length) return api.toast('Aucun destinataire : renseignez les orateurs, présidents et prières.', 'error');
      { const d = [...X.emplois(A).values()].filter(l => l.length > 1).length; if (d && !await api.confirm('Frères utilisés plusieurs fois', `${d} frère(s) sont utilisés plusieurs fois à cette assemblée (signalés ⚠). Produire quand même les lettres ?`, 'Produire')) return; }
      e.target.disabled = true; try { const z = await X.zoomVals(A), files = []; for (const d of D) files.push({name: X.lettreNom(A, d), bytes: new Uint8Array(await X.lettreBytes(A, d, z))});
        api.download(App.pdf.fileName(`Lettres AC-${A.type} ${A.annee || ''}`) + '.zip', App.files.zip(files)); api.toast(`${files.length} lettre(s) dans le ZIP`); }
      catch (err) { if (err.message !== 'coffre fermé') api.toast('Erreur PDF : ' + err.message, 'error'); } finally { e.target.disabled = false; } });
    api.$('#aProg', el).addEventListener('click', async () => { try { api.download(App.pdf.fileName(`Programme AC-${A.type} ${A.annee || ''}`) + '.pdf', new Blob([await X.programmePdf(A)], {type: 'application/pdf'})); } catch (err) { console.error(err); api.toast('Erreur PDF : ' + err.message, 'error'); } });
    App.attrib.bind(el, A, api, draw);
  }
});
