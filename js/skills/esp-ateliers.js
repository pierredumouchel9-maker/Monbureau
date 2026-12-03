'use strict';
/* École des pionniers — ateliers (démonstrations). Quatre ateliers, un par jour ; chaque démonstration a un cadre, des
   instructions et 1 à 4 participants (N°1 à N°4). Le programme, la liste des pionniers (âge, années de service) et le texte
   de la lettre d'attribution viennent des classeurs de l'utilisateur, importés dans ses données chiffrées : ce code ne
   contient aucun nom, aucune coordonnée, aucun texte de lettre personnel.
   Attribution automatique : chaque pionnier a autant de participations que possible (écart d'une au plus), une seule par
   atelier, autant de fois N°1 que les autres ; les deux premiers participants sont du même sexe, sauf un couple (exigé quand
   la scène met en jeu « un frère et sa femme ») ; un pionnier expérimenté est N°1 avec un nouveau quand la scène le demande,
   et les binômes mêlent l'expérience (années de service) ; mêmes binômes évités, même assemblée appréciée. */
App.espAteliers = (() => {
  const api = App.api, X = () => App.esp;
  const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const NEUTRE = {
    titre: 'ÉCOLE POUR LE SERVICE DE PIONNIER',
    salut: 'Cher(e) pionnier(e),',
    intro: 'Pendant les cours, tu prendras part à des ateliers. Tu trouveras ci-dessous des informations sur le devoir qui t’est attribué :',
    fin: 'Merci de me confirmer que tu acceptes le devoir qui t’est attribué par mail à l’adresse suivante : {{exp_email}} ({{exp_telephone}})',
    formule: 'Ton frère,', signe: '{{exp_prenom}} {{exp_nom}}', sig: true};

  /* ---------- Données ---------- */
  const data = E => { const a = E.at ??= {}; a.prog ??= []; a.cls ??= {}; a.lettre ??= {}; a.form ??= {}; return a; };
  const prog = E => [...data(E).prog].sort((a, b) => (a.at - b.at) || (a.ordre ?? 0) - (b.ordre ?? 0));
  const attrib = (E, C) => { const c = data(E).cls[C.id] ??= {}; c.a ??= {}; c.ok ??= {}; return c; };
  const lettre = E => ({...NEUTRE, ...data(E).lettre});
  const nombre = v => { const s = api.norm(String(v ?? '')).replace(/ /g, ' '); if (!s.trim()) return null; const m = /(\d+(?:[.,]\d+)?)/.exec(s); if (!m) return null;
    const x = parseFloat(m[1].replace(',', '.')); return /moins/.test(s) ? Math.max(0, x - .5) : x; };
  const agePers = p => { const n = X().person?.(p)?.naissance; if (!n) return null; const d = new Date(n), t = new Date(); return t.getFullYear() - d.getFullYear() - (t < new Date(t.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0); };
  const age = p => p.age != null && p.age !== '' ? Number(p.age) : agePers(p);
  const annees = p => p.annees != null && p.annees !== '' ? Number(p.annees) : null;
  const anTxt = v => v == null ? '' : v < 1 ? '< 1 an' : `${Math.round(v)} an${v >= 2 ? 's' : ''}`;
  const regleAuto = d => /fr[eè]re et sa femme|un couple|mari et (sa )?femme|[ée]poux/i.test(`${d.cadre} ${d.instr}`) ? 'couple'
    : /exp[ée]riment/i.test(`${d.cadre} ${d.instr}`) && /nouveau/i.test(`${d.cadre} ${d.instr}`) ? 'exp' : '';
  const regle = d => d.regle ?? regleAuto(d);
  const lecCourt = s => String(s || '').replace(/\s*-\s*ATELIER\s*\d+\s*-\s*/i, ' — ').replace(/\s+/g, ' ').trim();

  // Pionniers qui prennent part aux ateliers : ceux de la classe, sauf les absents (et, si demandé, ceux qui n'ont pas répondu)
  function participants(E, C) {
    const X0 = X(), seul = data(E).confirmes;
    return X0.actifs(E).filter(p => p.classe === C.id && X0.presence(p) !== 'non' && (!seul || X0.presence(p) === 'oui'))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || String(a.prenom).localeCompare(String(b.prenom), 'fr'));
  }
  const couple = (a, b) => a && b && X().soeur(a) !== X().soeur(b) && (a.conjoint === b.id || b.conjoint === a.id
    || (X().N(a.nom) && X().N(a.nom) === X().N(b.nom) && X().N(a.asm) === X().N(b.asm)));
  // Date d'un atelier pour une classe : le jour de la semaine indiqué, pendant la semaine de la classe
  function dateAt(C, jour) {
    const j = JOURS.indexOf(api.norm(String(jour || '')).trim()); if (j < 0 || !C?.debut) return '';
    const d = new Date(C.debut + 'T12:00'); for (let i = 0; i < 7; i++) { if (d.getDay() === j) return d.toISOString().slice(0, 10); d.setDate(d.getDate() + 1); }
    return '';
  }
  const jourDe = (E, at) => prog(E).find(d => d.at === at)?.jour || '';
  // Formateur d'un atelier : choisi dans la liste ; par défaut A aux ateliers 2 et 3, B aux ateliers 1 et 4
  const formIdx = (E, C, at) => { const v = data(E).form[C.id]?.[at]; if (v != null && v !== '') return +v; return (C.formateurs || []).filter(Boolean).length > 1 ? ({1: 1, 2: 0, 3: 0, 4: 1})[at] ?? null : null; };
  const FOND = {0: 'rgba(60,130,220,.11)', 1: 'rgba(240,150,40,.15)'}, FONDH = {0: 'rgba(60,130,220,.22)', 1: 'rgba(240,150,40,.28)'};
  const fonctionTxt = p => { const f = X().fonction(p); return [f === 'Ancien' ? 'Ancien' : f === 'Assistant' ? 'Assistant' : f, p.ps ? 'pionnier spécial' : ''].filter(Boolean); };

  /* ---------- Import (classeurs Excel) ---------- */
  const H = s => api.norm(String(s ?? '')).replace(/[^a-z0-9]/g, '');
  function trouverPersonne(E, nom) {
    const X0 = X(), n = X0.N(nom); if (!n) return null;
    return E.eleves.find(p => X0.N(`${p.prenom} ${p.nom}`) === n || X0.N(`${p.nom} ${p.prenom}`) === n) || null;
  }
  async function importer(E) {
    const file = await api.pickFile('.xlsx,.xlsm,.xls'); if (!file) return null;
    let sheets; try { sheets = await App.files.readXlsx(file); } catch (e) { api.toast('Lecture impossible : ' + e.message, 'error'); return null; }
    const D = data(E), bilan = []; D.init = true;
    // 1. Programme : onglet avec les colonnes Devoir et Instruction(s)
    for (const sh of sheets) {
      const hi = sh.rows.findIndex(r => r.some(c => H(c) === 'devoir') && r.some(c => /^instruction/.test(H(c)))); if (hi < 0) continue;
      const hd = sh.rows[hi].map(H), col = (...k) => hd.findIndex(h => k.some(x => x instanceof RegExp ? x.test(h) : h === x));
      const c = {at: col('at', 'atelier'), jour: col('jour'), lecon: col('lecon'), devoir: col('devoir'), duree: col('duree'), cadre: col('cadre'), instr: col(/^instruction/),
        p: [1, 2, 3, 4].map(i => col(`participant${i}`, `p${i}`))};
      const lignes = sh.rows.slice(hi + 1).filter(r => String(r[c.devoir] ?? '').trim());
      if (!lignes.length) continue;
      if (D.prog.length && !await api.confirm('Programme des ateliers', `Remplacer le programme actuel (${D.prog.length} démonstrations) par celui de l’onglet « ${sh.name} » (${lignes.length}) ? Les attributions de ces démonstrations seront refaites.`, 'Remplacer')) break;
      const T = v => String(v ?? '').replace(/ /g, ' ').replace(/\r/g, '').trim();
      D.prog = lignes.map((r, i) => {
        const noms = c.p.map(k => k >= 0 ? T(r[k]) : ''), n = Math.max(1, noms.reduce((m, x, k) => x ? k + 1 : m, 0)) || 2;
        let at = parseInt(T(r[c.at]), 10); if (!at) at = parseInt((/ATELIER\s*(\d+)/i.exec(T(r[c.lecon])) || [])[1], 10) || 1;
        return {id: api.uid(), ordre: i, at, jour: T(r[c.jour]), lecon: T(r[c.lecon]), devoir: T(r[c.devoir]).replace(/\s*:\s*$/, ''), duree: T(r[c.duree]), cadre: T(r[c.cadre]), instr: T(r[c.instr]), n, _noms: noms};
      });
      // attributions déjà faites dans le classeur : reprises pour la classe dont elles concernent les élèves
      const parC = {};
      for (const d of D.prog) d._noms.forEach(nm => { const p = trouverPersonne(E, nm); if (p?.classe) parC[p.classe] = (parC[p.classe] || 0) + 1; });
      const cid = Object.entries(parC).sort((a, b) => b[1] - a[1])[0]?.[0];
      D.cls = {};
      let pris = 0;
      if (cid) { const A = D.cls[cid] = {a: {}, ok: {}}; for (const d of D.prog) A.a[d.id] = d._noms.slice(0, d.n).map(nm => { const p = trouverPersonne(E, nm); if (p?.classe === cid) { pris++; return p.id; } return ''; }); }
      for (const d of D.prog) delete d._noms;
      bilan.push(`${D.prog.length} démonstrations (${new Set(D.prog.map(d => d.at)).size} ateliers)` + (pris ? `, ${pris} attributions reprises pour la classe ${X().libC(E.classes.find(x => x.id === cid))}` : ''));
      break;
    }
    // 2. Liste des pionniers : âge, années de service, fonction, remarques
    for (const sh of sheets) {
      const hi = sh.rows.findIndex(r => r.some(c => H(c) === 'nom') && r.some(c => /^(age|nbannees|annees)/.test(H(c)))); if (hi < 0) continue;
      const hd = sh.rows[hi].map(H), col = re => hd.findIndex(h => re.test(h));
      const c = {nom: hd.indexOf('nom'), age: col(/^age/), an: col(/annee/), fct: col(/^(fct|fonction)$/), rq: col(/^rq|^remarque/)};
      let n = 0;
      for (const r of sh.rows.slice(hi + 1)) {
        const p = trouverPersonne(E, r[c.nom]); if (!p) continue; n++;
        if (c.age >= 0 && nombre(r[c.age]) != null && agePers(p) == null) p.age = nombre(r[c.age]);
        if (c.an >= 0 && nombre(r[c.an]) != null) p.annees = nombre(r[c.an]);
        if (c.fct >= 0) { const f = String(r[c.fct] ?? '').toUpperCase(); if (/PS/.test(f)) p.ps = true;
          if (!X().fonction(p)) { if (/^A\b|^A\/|^ANC/.test(f)) p.fonction = 'Ancien'; else if (/^ASS|^AM/.test(f)) p.fonction = 'Assistant'; } }
        if (c.rq >= 0 && String(r[c.rq] ?? '').trim()) p.rq = String(r[c.rq]).trim();
      }
      if (n) { bilan.push(`âge et années de service de ${n} pionnier${n > 1 ? 's' : ''}`); break; }
    }
    // 3. Lettre d'attribution : onglet « Masque vierge » (titre, salutation, introduction, confirmation, formule, signataire)
    const mq = sheets.find(s => /masque|attribution/i.test(s.name) && s.rows.some(r => r.some(c => /^Jour\s*:/i.test(String(c ?? '').trim()))));
    if (mq) {
      const L = {}, txt = mq.rows.map(r => r.map(c => String(c ?? '').replace(/ /g, ' ').trim()).filter(Boolean).join(' ').trim());
      const iJour = txt.findIndex(t => /^Jour\s*:/i.test(t)), avant = txt.slice(0, iJour).filter(t => t && !/^\d+(\.\d+)?$/.test(t) && !/^=/.test(t));
      if (avant[0]) L.titre = avant[0];
      const iSal = avant.findIndex(t => /^(Cher|Chère)/i.test(t)); if (iSal >= 0) { L.salut = avant[iSal]; if (avant.slice(iSal + 1).join(' ')) L.intro = avant.slice(iSal + 1).join(' '); }
      const apres = txt.slice(txt.findIndex((t, i) => i > iJour && /^Participants?\s*:/i.test(t)) + 1).filter(t => t && !/^N°\s*\d/.test(t));
      const iF = apres.findIndex(t => /^(Ton|Ta|Votre|Fraternellement|Avec)/i.test(t));
      if (iF > 0) L.fin = apres.slice(0, iF).join(' '); if (iF >= 0) { L.formule = apres[iF]; if (apres[iF + 1]) L.signe = apres[iF + 1]; }
      const P = api.data.settings.profil || {};   // ses coordonnées deviennent des champs (mises à jour avec son profil)
      for (const k of Object.keys(L)) {
        if (P.email) L[k] = L[k].split(P.email).join('{{exp_email}}');
        if (P.telephone) { const t = String(P.telephone).replace(/\D/g, ''); if (t.length >= 9) L[k] = L[k].replace(new RegExp(t.split('').join('[ .\\-]?')), '{{exp_telephone}}'); }
      }
      data(E).lettre = {...data(E).lettre, ...L}; bilan.push('texte de la lettre d’attribution');
    }
    if (!bilan.length) { api.toast('Rien de reconnu : il faut un onglet avec les colonnes « Devoir » et « Instruction » (programme), « Nom » et « Age » (liste) ou le « Masque vierge ».', 'error'); return null; }
    api.save(); api.toast('Importé : ' + bilan.join(' ; ') + '. Tout est gardé, chiffré, dans l’application : vous pouvez supprimer le fichier de votre ordinateur.');
    return bilan;
  }

  /* ---------- Attribution automatique ---------- */
  // Recuit simulé sur les places libres : les places remplies à la main restent si « garder ».
  function attribuer(E, C, {garder = true, seule = null} = {}) {
    const P = participants(E, C), byId = Object.fromEntries(P.map(p => [p.id, p])), A = attrib(E, C), pr = prog(E);
    const slots = []; pr.forEach(d => { for (let k = 0; k < d.n; k++) slots.push({d, k}); });
    if (!P.length || !slots.length) return 0;
    const ids = P.map(p => p.id), cur = slots.map(s => A.a[s.d.id]?.[s.k] || '');
    const fixe = slots.map((s, i) => seule ? !(s.d.id === seule.d && s.k === seule.k) && !!byId[cur[i]] : garder && !!byId[cur[i]]);
    const inf = {}; for (const p of P) inf[p.id] = {s: X().soeur(p) ? 1 : 0, y: annees(p) ?? 3, p};
    const cp = {}; for (const a of P) for (const b of P) if (a.id < b.id && couple(a, b)) { cp[a.id + b.id] = 1; cp[b.id + a.id] = 1; }
    const tgt = slots.length / ids.length, tgt1 = pr.length / ids.length;
    const groupes = []; { let i = 0; for (const d of pr) { groupes.push({d, i0: i}); i += d.n; } }
    const score = x => {
      let s = 0; const cnt = {}, n1 = {}, jour = {}, paires = {};
      for (const {d, i0} of groupes) {
        const o = x.slice(i0, i0 + d.n);
        o.forEach((id, k) => { if (!id) { s += 3000; return; } cnt[id] = (cnt[id] || 0) + 1; if (!k) n1[id] = (n1[id] || 0) + 1;
          const j = d.at + '|' + id; jour[j] = (jour[j] || 0) + 1; if (jour[j] > 1) s += 1200;
          if (o.indexOf(id) !== k) s += 1e5; });
        const [a, b, c, e] = o, ia = inf[a], ib = inf[b];
        if (ia && ib) {
          const cpl = !!cp[a + b], r = regle(d);
          if (r === 'couple') { if (!cpl) s += 900; if (ia.s) s += 120; }
          else if (ia.s !== ib.s && !cpl) s += 600;
          if (r === 'exp') s += ia.y <= ib.y ? 400 : -Math.min(ia.y - ib.y, 20) * 2;
          else { if (ia.y < ib.y) s += 6; s -= Math.min(Math.abs(ia.y - ib.y), 15) * .6; }
          if (X().N(ia.p.asm) === X().N(ib.p.asm)) s -= 5;
          const pk = a < b ? a + b : b + a; paires[pk] = (paires[pk] || 0) + 1; if (paires[pk] > 1) s += 90;
        }
        if (inf[c] && inf[e] && inf[c].s !== inf[e].s && !cp[c + e]) s += 20;
      }
      if (iSeule >= 0 && /rempla/i.test(inf[x[iSeule]]?.p.rq || '')) s -= 40;   // « accord remplacement » : proposé d'abord
      for (const id of ids) { const c = cnt[id] || 0; s += (c - tgt) ** 2 * 160 + ((n1[id] || 0) - tgt1) ** 2 * 60; if (!c && tgt >= 1) s += 500; }
      return s;
    };
    const iSeule = seule ? slots.findIndex(sl => sl.d.id === seule.d && sl.k === seule.k) : -1;
    const libres = slots.map((_, i) => i).filter(i => !fixe[i]); if (!libres.length) return 0;
    let best = null, bestS = Infinity;
    for (let essai = 0; essai < 4; essai++) {
      // départ glouton : le moins sollicité, pas deux fois le même jour, du même sexe que le N°1
      const x = cur.map((v, i) => fixe[i] ? v : ''), cnt = {}; x.forEach(id => { if (id) cnt[id] = (cnt[id] || 0) + 1; });
      for (const i of libres) {
        const {d, k} = slots[i], g = groupes.find(g => g.d === d), dj = new Set(groupes.filter(g2 => g2.d.at === d.at).flatMap(g2 => x.slice(g2.i0, g2.i0 + g2.d.n)));
        const p1 = inf[x[g.i0]], c = ids.filter(id => !dj.has(id)).sort((a, b) => (cnt[a] || 0) - (cnt[b] || 0) + (k === 1 && p1 ? (inf[a].s !== p1.s) - (inf[b].s !== p1.s) : 0) + (Math.random() - .5) * .9);
        x[i] = c[0] || ids[Math.floor(Math.random() * ids.length)]; cnt[x[i]] = (cnt[x[i]] || 0) + 1;
      }
      let s = score(x), T = 60;
      const N = 26000;
      for (let it = 0; it < N; it++, T *= Math.pow(.4 / 60, 1 / N)) {
        const i = libres[Math.floor(Math.random() * libres.length)], old = x[i];
        if (Math.random() < .5 && libres.length > 1) {
          const j = libres[Math.floor(Math.random() * libres.length)]; if (x[j] === old) continue;
          x[i] = x[j]; x[j] = old; const s2 = score(x); if (s2 <= s || Math.random() < Math.exp((s - s2) / T)) s = s2; else { x[j] = x[i]; x[i] = old; }
        } else {
          const nv = ids[Math.floor(Math.random() * ids.length)]; if (nv === old) continue;
          x[i] = nv; const s2 = score(x); if (s2 <= s || Math.random() < Math.exp((s - s2) / T)) s = s2; else x[i] = old;
        }
      }
      if (s < bestS) { bestS = s; best = x.slice(); }
    }
    let n = 0;
    slots.forEach((sl, i) => { if (fixe[i]) return; const arr = A.a[sl.d.id] ??= []; if (arr[sl.k] !== best[i]) { if (arr[sl.k]) delete A.ok[sl.d.id + ':' + arr[sl.k]]; arr[sl.k] = best[i]; n++; } });
    for (const d of pr) A.a[d.id].length = d.n;
    return n;
  }

  // Points à revoir pour une démonstration
  function alertes(E, C, d) {
    const A = attrib(E, C), o = (A.a[d.id] || []).slice(0, d.n), P = new Set(participants(E, C).map(p => p.id)), out = [];
    const el = id => E.eleves.find(p => p.id === id);
    o.forEach((id, k) => { if (!id) return; const p = el(id); if (!p) out.push(`N°${k + 1} : élève supprimé`); else if (!P.has(id)) out.push(`N°${k + 1} : ${X().nomOf(p)} ne sera pas là`); });
    if (o.filter(Boolean).length < d.n) out.push(`${d.n - o.filter(Boolean).length} place${d.n - o.filter(Boolean).length > 1 ? 's' : ''} à pourvoir`);
    const autres = prog(E).filter(x => x.at === d.at && x.id !== d.id).flatMap(x => (A.a[x.id] || []).slice(0, x.n));
    for (const id of new Set(o.filter(Boolean))) if (autres.includes(id)) out.push(`${X().nomOf(el(id) || {})} a déjà une démonstration à l’atelier ${d.at}`);
    const [a, b] = o.map(el);
    if (a && b) {
      const r = regle(d), cpl = couple(a, b);
      if (r === 'couple' && !cpl) out.push('la scène demande un couple (un frère et sa femme)');
      else if (r !== 'couple' && X().soeur(a) !== X().soeur(b) && !cpl) out.push('N°1 et N°2 : un frère et une sœur qui ne sont pas mariés');
      if (r === 'exp' && (annees(a) ?? 0) <= (annees(b) ?? 0)) out.push('le N°1 doit être le plus expérimenté');
    }
    return out;
  }

  /* ---------- Compteurs (onglet « Liste ») ---------- */
  function compteurs(E, C) {
    const A = attrib(E, C), pr = prog(E), ats = [...new Set(pr.map(d => d.at))].sort((a, b) => a - b);
    const maxN = Object.fromEntries(ats.map(a => [a, Math.max(...pr.filter(d => d.at === a).map(d => d.n))])), nMax = Math.max(1, ...Object.values(maxN));
    const c = {};
    for (const d of pr) (A.a[d.id] || []).slice(0, d.n).forEach((id, k) => { if (!id) return; const x = c[id] ??= {}; x[d.at + '_' + k] = (x[d.at + '_' + k] || 0) + 1; x['t' + k] = (x['t' + k] || 0) + 1; x.tot = (x.tot || 0) + 1; });
    return {ats, maxN, nMax, c};
  }

  /* ---------- Lettre d'attribution (PDF, une par démonstration) ---------- */
  const champs = s => { const P = api.data.settings.profil || {}, v = {exp_email: P.email || '', exp_telephone: P.telephone || '', exp_prenom: P.prenom || '', exp_nom: (P.nom || '').toUpperCase(), exp_fonction: P.fonction || '', exp_entete: P.entete || ''};
    return String(s || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => v[k] ?? '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim(); };
  async function lettreDoc(E, C, ds, doc) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib; doc ??= await PDFDocument.create();
    const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold), I = await doc.embedFont(StandardFonts.HelveticaOblique);
    const L = lettre(E), W = 595.28, Hh = 841.89, M = 56, T = s => App.pdf.clean(String(s ?? '').replace(/ /g, ' '));
    const sig = L.sig !== false ? App.reunionPP?.signature?.() : '';
    let sigImg = null;
    if (sig) try { const b = Uint8Array.from(atob(sig.split(',')[1]), ch => ch.charCodeAt(0)); sigImg = /png/.test(sig) ? await doc.embedPng(b) : await doc.embedJpg(b); } catch (e) { sigImg = null; }
    const wrap = (txt, f, sz, w) => { const out = []; for (const par of String(txt ?? '').replace(/\r/g, '').split('\n')) { let l = ''; for (const m of T(par).split(' ')) { const t = l ? l + ' ' + m : m; if (l && f.widthOfTextAtSize(t, sz) > w) { out.push(l); l = m; } else l = t; } out.push(l); } return out; };
    const A = attrib(E, C), el = id => E.eleves.find(p => p.id === id);
    for (const d of ds) {
      const date = dateAt(C, d.jour), jour = date ? X().longDate(date).replace(/^./, c => c.toUpperCase()) : d.jour;
      const parts = (A.a[d.id] || []).slice(0, d.n).map(el);
      const rows = [['Jour', jour], ['Leçon', d.lecon], ['Devoir', d.devoir], ['Durée', d.duree], ['Cadre', d.cadre], ['Instructions', d.instr]];
      const LW = 96, VX = M + LW, VW = W - M - VX;
      // taille du texte : la plus grande qui tient sur une page
      let sz = 11, plan;
      for (; sz >= 7; sz -= .5) {
        const lh = sz * 1.3, intro = wrap(champs(L.intro), R, sz, W - 2 * M), fin = wrap(champs(L.fin), R, sz + .5, W - 2 * M);
        const rr = rows.map(([k, v]) => [k, wrap(v, k === 'Devoir' ? B : R, sz, VW)]);
        const pp = parts.map((p, k) => [`N°${k + 1}`, p ? wrap([X().nomOf(p), X().tel(p), X().mail(p)].filter(Boolean).join('  ·  '), R, sz, VW - 30) : ['']]);
        const h = 24 + 18 + 26 + lh + 6 + intro.length * lh + 14 + rr.reduce((t, [, l]) => t + l.length * lh + 5, 0) + pp.reduce((t, [, l]) => t + l.length * lh + 3, 0) + 18 + fin.length * lh * 1.05 + 18 + (sigImg ? 70 : 40);
        plan = {lh, intro, fin, rr, pp};
        if (h <= Hh - 2 * M) break;
      }
      const {lh, intro, fin, rr, pp} = plan, page = doc.addPage([W, Hh]), ink = rgb(.1, .1, .12);
      let y = Hh - M;
      const tw = B.widthOfTextAtSize(T(L.titre), 14); page.drawText(T(L.titre), {x: (W - tw) / 2, y: y - 14, size: 14, font: B, color: ink}); y -= 24;
      const dj = T(new Date().toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'})); page.drawText(dj, {x: (W - R.widthOfTextAtSize(dj, sz)) / 2, y: y - sz, size: sz, font: R, color: ink}); y -= 18 + 26;
      page.drawText(T(champs(L.salut)), {x: M, y: y - sz, size: sz, font: R, color: ink}); y -= lh + 6;
      for (const l of intro) { page.drawText(l, {x: M, y: y - sz, size: sz, font: R, color: ink}); y -= lh; }
      y -= 14;
      for (const [k, lines] of rr) {
        page.drawText(T(k + ' :'), {x: M, y: y - sz, size: sz, font: B, color: ink});
        lines.forEach((l, j) => page.drawText(l, {x: VX, y: y - sz - j * lh, size: sz, font: k === 'Devoir' ? B : R, color: ink})); y -= lines.length * lh + 5;
      }
      page.drawText(T('Participants :'), {x: M, y: y - sz, size: sz, font: B, color: ink});
      for (const [n, lines] of pp) { page.drawText(n, {x: VX, y: y - sz, size: sz, font: B, color: ink}); lines.forEach((l, j) => page.drawText(l, {x: VX + 30, y: y - sz - j * lh, size: sz, font: R, color: ink})); y -= lines.length * lh + 3; }
      y -= 18;
      for (const l of fin) { page.drawText(l, {x: M, y: y - sz - .5, size: sz + .5, font: R, color: ink}); y -= lh * 1.05; }
      y -= 18;
      const xs = M + (W - 2 * M) * .45;
      page.drawText(T(champs(L.formule)), {x: xs, y: y - sz, size: sz + .5, font: I, color: ink}); y -= lh + 4;
      if (sigImg) { const w = Math.min(190, sigImg.width), h = sigImg.height * w / sigImg.width, hh = Math.min(h, 64), ww = w * hh / h; page.drawImage(sigImg, {x: xs, y: y - hh, width: ww, height: hh}); }
      else page.drawText(T(champs(L.signe)), {x: xs, y: y - sz - 2, size: sz + 2, font: B, color: ink});
    }
    return doc;
  }
  const nomLettre = (E, C, d) => App.pdf.fileName(`ESP ${E.annee || ''} - ${X().libC(C)} - Atelier ${d.at} - ${d.devoir}`) + '.pdf';
  async function lettrePdf(E, C, d) { return (await lettreDoc(E, C, [d])).save(); }

  // Feuille des formateurs (sans les instructions) et tableau des participations : PDF paysage
  async function formateursPdf(E, C) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, doc = await PDFDocument.create(), R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    const T = s => App.pdf.clean(String(s ?? '').replace(/ /g, ' ').replace(/\n/g, ' ')), W = 841.89, Hh = 595.28, M = 30, A = attrib(E, C), el = id => E.eleves.find(p => p.id === id);
    const wrap = (s, f, sz, w) => { const out = []; let l = ''; for (const m of T(s).split(' ')) { const t = l ? l + ' ' + m : m; if (l && f.widthOfTextAtSize(t, sz) > w) { out.push(l); l = m; } else l = t; } out.push(l); return out; };
    const cols = [['Devoir', 120], ['Durée', 70], ['Cadre', 0], ['N°1', 105], ['N°2', 105], ['N°3', 95], ['N°4', 95]];
    cols[2][1] = W - 2 * M - cols.reduce((t, c) => t + c[1], 0);
    let page, y;
    // une page par formateur : ses ateliers, texte réduit s'il le faut pour tout faire tenir
    const lesAts = [...new Set(prog(E).map(d => d.at))].sort((a, b) => a - b), groupes = [];
    for (const at of lesAts) { const fi = formIdx(E, C, at), g = groupes.find(g => g.fi === fi) || (groupes.push({fi, ats: []}), groupes.at(-1)); g.ats.push(at); }
    groupes.sort((a, b) => (a.fi ?? 9) - (b.fi ?? 9));
    for (const g of groupes) {
      const f = String((C.formateurs || [])[g.fi] || '').replace(/\s*\([^)]*\)\s*$/, ''), lettreF = g.fi === 0 ? 'A' : g.fi === 1 ? 'B' : '';
      const fond = g.fi === 1 ? [rgb(.99, .88, .74), rgb(.99, .93, .85), rgb(1, .97, .93)] : g.fi === 0 ? [rgb(.82, .9, .98), rgb(.9, .94, .99), rgb(.95, .97, 1)] : [rgb(.9, .92, .95), rgb(.95, .96, .98), rgb(1, 1, 1)];
      const plan = sz => { let h = 30; const at = g.ats.map(n => { const ds = prog(E).filter(d => d.at === n); h += (sz + 9) + (sz + 4) + 8;
        const rows = ds.map(d => { const o = (A.a[d.id] || []).slice(0, d.n).map(el), vals = [d.devoir, d.duree, d.cadre, ...[0, 1, 2, 3].map(k => o[k] ? X().nomOf(o[k]) : '')];
          const L = vals.map((v, k) => wrap(v, k === 0 ? B : R, sz, cols[k][1] - 5)), rh = Math.max(...L.map(l => l.length)) * (sz + 2) + 3; h += rh; return {L, rh}; });
        return {n, ds, rows}; }); return {h, at}; };
      let sz = 8.5, P0 = plan(sz); while (P0.h > Hh - 2 * M && sz > 5.5) { sz -= .25; P0 = plan(sz); }
      page = doc.addPage([W, Hh]); y = Hh - M;
      page.drawText(T(`École pour le service de pionnier ${E.annee || ''} — Classe ${X().libC(C)} — ${f ? `Formateur${lettreF ? ' ' + lettreF : ''} : ${f}` : 'Ateliers sans formateur désigné'}`), {x: M, y: y - 13, size: 13, font: B, color: rgb(.12, .25, .4)}); y -= 26;
      for (const {n, ds, rows} of P0.at) {
        const date = dateAt(C, ds[0].jour);
        page.drawRectangle({x: M, y: y - sz - 7, width: W - 2 * M, height: sz + 8, color: fond[0]});
        page.drawText(T(`Atelier ${n} — ${date ? X().longDate(date) : ds[0].jour} — ${lecCourt(ds[0].lecon)}`).slice(0, 170), {x: M + 4, y: y - sz - 3, size: sz + 1, font: B}); y -= sz + 12;
        let x = M; for (const [h] of cols) { page.drawText(h, {x: x + 2, y: y - sz, size: sz, font: B}); x += cols.find(c => c[0] === h)[1]; } y -= sz + 4;
        rows.forEach(({L, rh}, i) => {
          page.drawRectangle({x: M, y: y - rh + 1, width: W - 2 * M, height: rh, color: fond[i % 2 ? 1 : 2]});
          let x2 = M; L.forEach((ls, k) => { ls.forEach((l, j) => page.drawText(l, {x: x2 + 2, y: y - sz - j * (sz + 2), size: sz, font: k === 0 ? B : R})); x2 += cols[k][1]; }); y -= rh;
        });
        y -= 8;
      }
    }
    // tableau des participations
    const P = participants(E, C), {ats, maxN, c} = compteurs(E, C);
    page = doc.addPage([W, Hh]); y = Hh - M;
    page.drawText(T(`Classe ${X().libC(C)} — participations aux ateliers`), {x: M, y: y - 13, size: 13, font: B, color: rgb(.12, .25, .4)}); y -= 26;
    const cc = [['Pionnier', 150], ['Âge', 34], ['Ans.', 40]]; ats.forEach(a => { for (let k = 0; k < maxN[a]; k++) cc.push([`A${a} P${k + 1}`, 34]); }); cc.push(['Total', 36]);
    let x = M; for (const [h, w] of cc) { page.drawText(h, {x: x + 2, y: y - 8, size: 7.5, font: B}); x += w; } y -= 13;
    P.forEach((p, i) => {
      if (y < M + 12) { page = doc.addPage([W, Hh]); y = Hh - M; }
      if (i % 2) page.drawRectangle({x: M, y: y - 10, width: cc.reduce((t, c2) => t + c2[1], 0), height: 11, color: rgb(.95, .96, .98)});
      const v = [X().nomOf(p), age(p) ?? '', anTxt(annees(p))]; ats.forEach(a => { for (let k = 0; k < maxN[a]; k++) v.push(c[p.id]?.[a + '_' + k] || ''); }); v.push(c[p.id]?.tot || 0);
      let x2 = M; v.forEach((t, k) => { page.drawText(T(t), {x: x2 + 2, y: y - 8, size: 8, font: k === 0 || k === v.length - 1 ? B : R}); x2 += cc[k][1]; }); y -= 11;
    });
    return doc.save();
  }

  /* ---------- Envoi (préparé, jamais automatique) ---------- */
  const demosDe = (E, C, p) => prog(E).filter(d => (attrib(E, C).a[d.id] || []).slice(0, d.n).includes(p.id));
  const nomPionnier = (E, C, p) => App.pdf.fileName(`ESP ${E.annee || ''} - ${X().libC(C)} - ateliers - ${p.nom} ${p.prenom}`) + '.pdf';
  async function pionnierPdf(E, C, p) { return (await lettreDoc(E, C, demosDe(E, C, p))).save(); }
  async function envoyer(E, C, p) {
    const ds = demosDe(E, C, p); if (!ds.length) return api.toast('Aucune démonstration attribuée à ce pionnier.', 'error');
    const nom = nomPionnier(E, C, p), blob = new Blob([await pionnierPdf(E, C, p)], {type: 'application/pdf'}), file = new File([blob], nom, {type: 'application/pdf'});
    const canShare = !!(navigator.canShare && navigator.canShare({files: [file]})), m0 = X().mail(p);
    const liste = ds.map(d => { const date = dateAt(C, d.jour); return `- atelier ${d.at} (${date ? X().longDate(date) : d.jour}) : ${d.devoir}`; }).join('\n');
    const subj = `École pour le service de pionnier — ${ds.length > 1 ? `tes ${ds.length} devoirs` : 'ton devoir'} pour les ateliers`;
    const body = `Bonjour ${p.prenom || ''},\n\nTu trouveras ci-joint ${ds.length > 1 ? 'les devoirs qui te sont attribués' : 'le devoir qui t’est attribué'} pour les ateliers de l’École pour le service de pionnier :\n${liste}\n\nMerci de me confirmer que tu ${ds.length > 1 ? 'les acceptes' : 'l’acceptes'}.\n\nFraternellement,\n${champs('{{exp_prenom}} {{exp_nom}}')}`;
    const mk = 'esp-at-lettres' + (ds.length > 1 ? '-plusieurs' : ''), mvars = {prenom: p.prenom || '', liste, signature: champs('{{exp_prenom}} {{exp_nom}}')}, origine = {subj, body}, ap = App.mailer.appliquer(mk, subj, body, mvars);
    const html = `<p class="small muted" style="margin-top:0">📕 <strong>${api.esc(nom)}</strong> (${ds.length} page${ds.length > 1 ? 's' : ''})</p>
      <label class="field"><span>À</span><input type="text" id="mTo" value="${api.esc(m0)}" placeholder="pas de mail pour ${api.esc(X().nomOf(p))}"></label>
      <label class="field"><span>Objet</span><input type="text" id="mSubj" value="${api.esc(ap.subj)}"></label>
      <label class="field"><span>Message</span><textarea id="mBody" rows="9">${api.esc(ap.body)}</textarea></label>${App.mailer.noteRetenu(ap)}
      <p class="small muted" style="margin:6px 0 0">Rien ne part sans vous : ${canShare ? '« Partager avec la pièce jointe » ouvre Mail ou Gmail avec les lettres jointes (l’adresse est copiée : collez-la dans « À »). ' : ''}« ${App.mailer.libelle()} » prépare le mail adressé et télécharge les lettres, à joindre.</p>`;
    const read = el => ({to: api.$('#mTo', el).value.split(/[,;\s]+/).filter(x => /@/.test(x)), subj: api.$('#mSubj', el).value, body: api.$('#mBody', el).value});
    return api.modal({title: `Lettres d’attribution — ${X().nomOf(p)}`, wide: true, body: html, actions: [
      {label: 'Annuler', value: null},
      App.mailer.actionOrigine(mk, origine),
      {label: App.mailer.libelle(), onClick: el => { const m = read(el); App.mailer.retenir(mk, m.subj, m.body, mvars, origine); App.mailer.envoyer({to: m.to, subj: m.subj, body: m.body, blob, fileName: nom}); return 'ok'; }},
      ...(canShare ? [{label: 'Partager avec la pièce jointe', kind: 'primary', onClick: async el => { const m = read(el); App.mailer.retenir(mk, m.subj, m.body, mvars, origine); try { await navigator.clipboard?.writeText(m.to.join(', ')); } catch (e) { /* rien */ }
        try { await navigator.share({files: [file], title: m.subj, text: m.body}); return 'ok'; } catch (e) { return false; } }}] : [])]});
  }

  /* ---------- Modifier une démonstration / la lettre ---------- */
  async function editDemo(E, d) {
    const nouveau = !d; d ??= {id: api.uid(), at: 1, jour: '', lecon: '', devoir: '', duree: '', cadre: '', instr: '', n: 2, ordre: data(E).prog.length};
    const v = k => api.esc(d[k] ?? '');
    const r = await api.modal({title: nouveau ? 'Nouvelle démonstration' : `Démonstration : ${d.devoir}`, wide: true, body: `<form class="form-grid" onsubmit="return false">
      <label class="field"><span>Atelier n°</span><input type="number" name="at" min="1" max="9" value="${v('at')}"></label>
      <label class="field"><span>Jour</span><select name="jour">${['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'].map(j => `<option ${api.norm(j) === api.norm(d.jour || '') ? 'selected' : ''}>${j}</option>`).join('')}</select></label>
      <label class="field wide"><span>Leçon</span><input type="text" name="lecon" value="${v('lecon')}"></label>
      <label class="field"><span>Devoir</span><input type="text" name="devoir" value="${v('devoir')}"></label>
      <label class="field"><span>Durée</span><input type="text" name="duree" value="${v('duree')}"></label>
      <label class="field wide"><span>Cadre</span><input type="text" name="cadre" value="${v('cadre')}"></label>
      <label class="field wide"><span>Instructions</span><textarea name="instr" rows="8">${v('instr')}</textarea></label>
      <label class="field"><span>Participants</span><select name="n">${[1, 2, 3, 4].map(n => `<option ${n === d.n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="field"><span>Règle pour les participants</span><select name="regle"><option value="auto">Automatique (d’après le texte : ${({couple: 'un couple', exp: 'expérimenté + nouveau', '': 'aucune'})[regleAuto(d)]})</option>
        <option value="" ${d.regle === '' ? 'selected' : ''}>Aucune (N°1 et N°2 du même sexe)</option><option value="couple" ${d.regle === 'couple' ? 'selected' : ''}>Un couple (frère N°1 et sa femme N°2)</option><option value="exp" ${d.regle === 'exp' ? 'selected' : ''}>N°1 expérimenté, N°2 nouveau</option></select></label></form>`,
      actions: [{label: 'Annuler', value: null}, ...(nouveau ? [] : [{label: 'Supprimer', kind: 'danger', value: 'del'}]), {label: 'Enregistrer', kind: 'primary', onClick: b => {
        const f = api.$('form', b); for (const k of ['jour', 'lecon', 'devoir', 'duree', 'cadre', 'instr']) d[k] = f[k].value.trim();
        d.at = Math.max(1, parseInt(f.at.value, 10) || 1); d.n = +f.n.value; if (f.regle.value === 'auto') delete d.regle; else d.regle = f.regle.value;
        if (!d.devoir) { api.toast('Indiquez le devoir (par exemple « N°1 Démonstration »).', 'error'); return false; } return 'ok'; }}]});
    if (r === 'del') { if (!await api.confirm('Supprimer', `Supprimer la démonstration « ${d.devoir} » et ses attributions ?`, 'Supprimer', true)) return false; data(E).prog = data(E).prog.filter(x => x !== d); for (const c of Object.values(data(E).cls)) delete c.a?.[d.id]; api.save(); return true; }
    if (r !== 'ok') return false;
    if (nouveau) data(E).prog.push(d);
    for (const c of Object.values(data(E).cls)) if (c.a?.[d.id]) c.a[d.id].length = d.n;
    api.save(); return true;
  }
  async function editLettre(E) {
    const L = lettre(E), v = k => api.esc(L[k] ?? '');
    const r = await api.modal({title: 'Lettre d’attribution (ateliers)', wide: true, body: `<form class="stack" onsubmit="return false">
      <label class="field"><span>Titre</span><input type="text" name="titre" value="${v('titre')}"></label>
      <label class="field"><span>Salutation</span><input type="text" name="salut" value="${v('salut')}"></label>
      <label class="field"><span>Introduction</span><textarea name="intro" rows="4">${v('intro')}</textarea></label>
      <p class="small muted" style="margin:0">Puis, pour chaque démonstration : jour (avec la date de la classe), leçon, devoir, durée, cadre, instructions et participants (nom, portable, mail).</p>
      <label class="field"><span>Conclusion</span><textarea name="fin" rows="3">${v('fin')}</textarea></label>
      <div class="row" style="gap:10px;flex-wrap:wrap"><label class="field" style="flex:1"><span>Formule</span><input type="text" name="formule" value="${v('formule')}"></label>
        <label class="field" style="flex:1"><span>Signataire (si pas de signature)</span><input type="text" name="signe" value="${v('signe')}"></label></div>
      <label class="row small"><input type="checkbox" name="sig" ${L.sig !== false ? 'checked' : ''}> Mettre ma signature (image de mon profil, réglée dans « Réunion des pionniers »)</label>
      <p class="small muted" style="margin:0">{{exp_email}}, {{exp_telephone}}, {{exp_prenom}}, {{exp_nom}} : remplacés par les informations de votre profil (Paramètres).</p></form>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Texte neutre', value: 'reset'}, {label: 'Enregistrer', kind: 'primary', onClick: b => { const f = api.$('form', b), o = {};
        for (const k of ['titre', 'salut', 'intro', 'fin', 'formule', 'signe']) o[k] = f[k].value.trim(); o.sig = f.sig.checked; return o; }}]});
    if (!r) return false;
    data(E).lettre = r === 'reset' ? {} : r; api.save(); return true;
  }

  /* ---------- Rotations : nettoyage de la salle et passage des micros ----------
     Nettoyage : chaque jour une équipe (5 par défaut), frères et sœurs mêlés, chacun au moins une fois ; dans chaque équipe un
     référent (★, « à consulter pour le nettoyage ») : le plus ancien dans le service. Micros : des frères, deux par demi-journée,
     chacun autant de fois que possible, jamais deux fois le même jour, sans refaire les mêmes binômes. */
  const JN = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const rot = (E, C) => { const r = (data(E).rot ??= {})[C.id] ??= {};
    r.net ??= {jours: JN.slice(0, 5), n: 5, taches: 'Toilettes\nAspirateur', notes: {}, a: {}, ref: {}};
    r.mic ??= {jours: JN.slice(0, 6), n: 2, a: {}}; return r; };
  // Recuit simulé générique : x = tableau d'ids par place, fixe = places à garder
  function recuit(x, fixe, ids, score, N = 15000) {
    const libres = x.map((_, i) => i).filter(i => !fixe[i]); if (!libres.length || !ids.length) return x;
    let best = null, bestS = Infinity;
    for (let e = 0; e < 3; e++) {
      const y = x.map((v, i) => fixe[i] ? v : ''), cnt = {}; y.forEach(v => { if (v) cnt[v] = (cnt[v] || 0) + 1; });
      for (const i of libres) { const c = [...ids].sort((a, b) => (cnt[a] || 0) - (cnt[b] || 0) + (Math.random() - .5) * .9); y[i] = c[0]; cnt[y[i]] = (cnt[y[i]] || 0) + 1; }
      let sc = score(y), T = 40;
      for (let it = 0; it < N; it++, T *= Math.pow(.3 / 40, 1 / N)) {
        const i = libres[Math.floor(Math.random() * libres.length)], old = y[i];
        if (Math.random() < .5) { const j = libres[Math.floor(Math.random() * libres.length)]; if (y[j] === old) continue; y[i] = y[j]; y[j] = old; const s2 = score(y); if (s2 <= sc || Math.random() < Math.exp((sc - s2) / T)) sc = s2; else { y[j] = y[i]; y[i] = old; } }
        else { const nv = ids[Math.floor(Math.random() * ids.length)]; if (nv === old) continue; y[i] = nv; const s2 = score(y); if (s2 <= sc || Math.random() < Math.exp((sc - s2) / T)) sc = s2; else y[i] = old; }
      }
      if (sc < bestS) { bestS = sc; best = y.slice(); }
    }
    return best;
  }
  function rotNettoyage(E, C, garder) {
    const R = rot(E, C).net, P = participants(E, C).filter(p => !(R.ageMax && age(p) != null && age(p) >= R.ageMax)), ids = P.map(p => p.id);
    const inf = Object.fromEntries(P.map(p => [p.id, {s: X().soeur(p) ? 1 : 0, y: annees(p) ?? 3, a: age(p)}]));
    const ages = P.map(p => age(p)).filter(v => v != null), moy = ages.length ? ages.reduce((t, v) => t + v, 0) / ages.length : null;
    const slots = R.jours.flatMap(j => Array.from({length: R.n}, (_, k) => ({j, k}))), cur = slots.map(sl => R.a[sl.j]?.[sl.k] || '');
    const fixe = cur.map(v => garder && ids.includes(v)), tgt = slots.length / (ids.length || 1);
    const score = x => { let sc = 0; const cnt = {};
      R.jours.forEach((j, d) => { const o = x.slice(d * R.n, d * R.n + R.n); const f = o.filter(id => inf[id] && !inf[id].s).length;
        sc += Math.abs(f - (o.length - f)) * 8; o.forEach((id, k) => { if (o.indexOf(id) !== k) sc += 1e5; cnt[id] = (cnt[id] || 0) + 1; });
        // âge : des équipes de même âge moyen, pas plus de deux pionniers de 70 ans ou plus ensemble
        const ag = o.map(id => inf[id]?.a).filter(v => v != null);
        if (moy != null && ag.length) sc += Math.abs(ag.reduce((t, v) => t + v, 0) / ag.length - moy) * 1.5;
        const ainés = ag.filter(v => v >= 70).length; if (ainés > 2) sc += (ainés - 2) * 60; });
      for (const id of ids) { const c = cnt[id] || 0; sc += (c - tgt) ** 2 * 120; if (!c) sc += 400; } return sc; };
    const y = recuit(cur, fixe, ids, score);
    R.jours.forEach((j, d) => { R.a[j] = y.slice(d * R.n, d * R.n + R.n); });
    // référent : le plus ancien dans le service de l'équipe, sans prendre deux fois le même si possible
    const deja = new Set();
    for (const j of R.jours) { if (garder && R.ref[j] && R.a[j].includes(R.ref[j])) { deja.add(R.ref[j]); continue; }
      const eq = R.a[j].filter(Boolean).sort((a, b) => (deja.has(a) - deja.has(b)) || (inf[b]?.y ?? 0) - (inf[a]?.y ?? 0)); R.ref[j] = eq[0] || ''; if (eq[0]) deja.add(eq[0]); }
  }
  function rotMicros(E, C, garder) {
    const R = rot(E, C).mic, P = participants(E, C).filter(p => !X().soeur(p)), ids = P.map(p => p.id);
    const cles = R.jours.flatMap(j => ['m', 'a'].map(h => j + '|' + h)), slots = cles.flatMap(c => Array.from({length: R.n}, (_, k) => ({c, k})));
    const cur = slots.map(sl => R.a[sl.c]?.[sl.k] || ''), fixe = cur.map(v => garder && ids.includes(v)), tgt = slots.length / (ids.length || 1);
    const G = prgOf(E, C), sonoJ = Object.fromEntries(R.jours.map(j => [j, P.find(p => X().nomOf(p) === G[j]?.s)?.id]));   // à la sono ce jour-là : pas aux micros
    const score = x => { let sc = 0; const cnt = {}, jour = {}, paires = {};
      cles.forEach((c, i) => { const o = x.slice(i * R.n, i * R.n + R.n), j = c.split('|')[0]; for (const id of o) if (id && id === sonoJ[j]) sc += 500;
        o.forEach((id, k) => { if (o.indexOf(id) !== k) sc += 1e5; cnt[id] = (cnt[id] || 0) + 1; const kj = j + id; jour[kj] = (jour[kj] || 0) + 1; if (jour[kj] > 1) sc += 300; });
        if (o.length > 1 && o[0] && o[1]) { const pk = o[0] < o[1] ? o[0] + o[1] : o[1] + o[0]; paires[pk] = (paires[pk] || 0) + 1; if (paires[pk] > 1) sc += 25; } });
      for (const id of ids) sc += ((cnt[id] || 0) - tgt) ** 2 * 120; return sc; };
    const y = recuit(cur, fixe, ids, score);
    cles.forEach((c, i) => { R.a[c] = y.slice(i * R.n, i * R.n + R.n); });
  }
  function rotCompte(E, C) {
    const r = rot(E, C), c = {};
    for (const j of r.net.jours) for (const id of (r.net.a[j] || []).slice(0, r.net.n)) if (id) (c[id] ??= {n: 0, m: 0}).n++;
    for (const j of r.mic.jours) for (const h of ['m', 'a']) for (const id of (r.mic.a[j + '|' + h] || []).slice(0, r.mic.n)) if (id) (c[id] ??= {n: 0, m: 0}).m++;
    return c;
  }
  function rotHtml(E, C) {
    const P = participants(E, C); if (!P.length) return '';
    const X0 = X(), r = rot(E, C), N0 = r.net, M0 = r.mic, el = id => E.eleves.find(p => p.id === id), c = rotCompte(E, C), fr = P.filter(p => !X0.soeur(p));
    const opt = (sel, liste, k) => `<option value="">—</option>${[...liste].sort((a, b) => (c[a.id]?.[k] || 0) - (c[b.id]?.[k] || 0) || a.nom.localeCompare(b.nom, 'fr')).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${api.esc(X0.nomOf(p))} (${c[p.id]?.[k] || 0})</option>`).join('')}${sel && !liste.some(p => p.id === sel) ? `<option value="${sel}" selected>⚠ ${api.esc(X0.nomOf(el(sel) || {prenom: '?', nom: ''}))}</option>` : ''}`;
    const date = j => { const d = dateAt(C, j); return d ? `<div class="small muted" style="font-weight:400">${X0.court(d).slice(0, 5)}</div>` : ''; };
    const jamais = P.filter(p => !c[p.id]?.n && !(N0.ageMax && age(p) != null && age(p) >= N0.ageMax)).length, frSans = fr.filter(p => !c[p.id]?.m).length;
    return `<div class="card stack" style="margin-top:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Rotations : nettoyage de la salle et micros</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="rComp" title="Remplit les places vides et celles des absents ; garde vos choix">Compléter</button><button class="btn primary" id="rAuto">↻ Tout répartir</button><button class="btn" id="rPdf">Rotations (PDF)</button></div></div>
      <p class="small muted" style="margin:0">Nettoyage : une équipe par jour, frères et sœurs mêlés, âges répartis (pas plus de deux pionniers de 70 ans ou plus ensemble), chacun au moins une fois ; ★ = référent de l’équipe (à consulter pour le nettoyage), le plus ancien dans le service. Micros : deux frères par demi-journée, chacun autant de fois que possible, jamais deux fois le même jour, jamais le jour où ils sont à la sono/vidéo. Entre parenthèses : nombre de fois déjà prévu.</p>
      <div class="row" style="gap:14px;flex-wrap:wrap;align-items:end">
        <label class="field" style="margin:0"><span>Nettoyage : personnes par jour</span><input type="number" id="rNn" min="1" max="12" value="${N0.n}" style="width:80px"></label>
        <label class="field" style="margin:0"><span>Dispensés du nettoyage à partir de</span><span class="row small" style="gap:4px"><input type="number" id="rAge" min="50" max="100" value="${N0.ageMax || ''}" placeholder="—" style="width:70px"> ans</span></label>
        <label class="field" style="margin:0"><span>Jours de nettoyage</span><span class="row small" style="gap:6px">${JN.map(j => `<label class="row"><input type="checkbox" data-rjn="${j}" ${N0.jours.includes(j) ? 'checked' : ''}> ${j.slice(0, 3)}.</label>`).join('')}</span></label>
        <label class="field" style="margin:0"><span>Micros : frères par demi-journée</span><input type="number" id="rMn" min="1" max="4" value="${M0.n}" style="width:80px"></label>
        <label class="field" style="margin:0"><span>Jours des micros</span><span class="row small" style="gap:6px">${JN.map(j => `<label class="row"><input type="checkbox" data-rjm="${j}" ${M0.jours.includes(j) ? 'checked' : ''}> ${j.slice(0, 3)}.</label>`).join('')}</span></label></div>
      ${jamais || frSans ? `<div class="notice warn small" style="margin:0">${jamais ? `${jamais} pionnier${jamais > 1 ? 's n’ont' : ' n’a'} pas de nettoyage. ` : ''}${frSans ? `${frSans} frère${frSans > 1 ? 's n’ont' : ' n’a'} pas de micros.` : ''}</div>` : ''}
      <div class="table-wrap"><table class="list zebra"><thead><tr><th>Nettoyage de la salle</th>${N0.jours.map(j => `<th>${j}${date(j)}</th>`).join('')}</tr></thead><tbody>
        ${Array.from({length: N0.n}, (_, k) => `<tr><td class="small muted">${k + 1}</td>${N0.jours.map(j => { const id = N0.a[j]?.[k] || ''; return `<td style="white-space:nowrap"><select data-rn="${j}|${k}" style="width:auto;max-width:190px">${opt(id, P, 'n')}</select>${id ? ` <button class="btn ghost" data-rref="${j}|${id}" title="Référent de l’équipe (à consulter pour le nettoyage)" style="padding:2px 5px;${N0.ref[j] === id ? 'color:#c88a00' : 'opacity:.35'}">★</button>` : ''}</td>`; }).join('')}</tr>`).join('')}
        <tr><td class="small muted">Tâches</td>${N0.jours.map(j => `<td><input type="text" data-rnote="${j}" value="${api.esc(N0.notes[j] || '')}" placeholder="+ tâche de ce jour" style="width:100%;min-width:120px"></td>`).join('')}</tr>
      </tbody></table></div>
      <label class="field" style="margin:0"><span>Tâches à effectuer chaque jour (une par ligne)</span><textarea id="rTach" rows="2" style="max-width:420px">${api.esc(N0.taches || '')}</textarea></label>
      <div class="table-wrap"><table class="list zebra"><thead><tr><th>Passage des micros</th>${M0.jours.map(j => `<th>${j}${date(j)}</th>`).join('')}</tr></thead><tbody>
        ${['m', 'a'].flatMap(h => Array.from({length: M0.n}, (_, k) => `<tr><td class="small ${k ? 'muted' : ''}">${k ? '' : h === 'm' ? '<strong>Matin</strong>' : '<strong>Après-midi</strong>'}</td>${M0.jours.map(j => `<td><select data-rm="${j}|${h}|${k}" style="width:auto;max-width:190px">${opt(M0.a[j + '|' + h]?.[k] || '', fr, 'm')}</select></td>`).join('')}</tr>`)).join('')}
      </tbody></table></div></div>`;
  }
  function rotBind(el, E, C, draw, busy) {
    const r = rot(E, C), save = () => api.save();
    api.$('#rAuto', el)?.addEventListener('click', e => busy(e.target, async () => {
      const deja = Object.values(r.net.a).some(a => a.some(Boolean)) || Object.values(r.mic.a).some(a => a.some(Boolean));
      if (deja && !await api.confirm('Tout répartir', 'Refaire les rotations de nettoyage et de micros de la classe ? Vos choix manuels seront remplacés. (« Compléter » les garde.)', 'Tout refaire')) return;
      rotNettoyage(E, C, false); rotMicros(E, C, false); save(); api.toast('Rotations faites : chaque place reste modifiable.'); draw(); }));
    api.$('#rComp', el)?.addEventListener('click', e => busy(e.target, () => { rotNettoyage(E, C, true); rotMicros(E, C, true); save(); draw(); }));
    api.$('#rNn', el)?.addEventListener('change', e => { r.net.n = Math.max(1, +e.target.value || 5); save(); draw(); });
    api.$('#rAge', el)?.addEventListener('change', e => { const v = +e.target.value; if (v) r.net.ageMax = v; else delete r.net.ageMax; save(); draw(); });
    api.$('#rMn', el)?.addEventListener('change', e => { r.mic.n = Math.max(1, +e.target.value || 2); save(); draw(); });
    for (const b of api.$$('[data-rjn]', el)) b.addEventListener('change', () => { r.net.jours = JN.filter(j => api.$(`[data-rjn="${j}"]`, el).checked); save(); draw(); });
    for (const b of api.$$('[data-rjm]', el)) b.addEventListener('change', () => { r.mic.jours = JN.filter(j => api.$(`[data-rjm="${j}"]`, el).checked); save(); draw(); });
    for (const s of api.$$('[data-rn]', el)) s.addEventListener('change', e => { const [j, k] = s.dataset.rn.split('|'); (r.net.a[j] ??= [])[+k] = e.target.value; if (r.net.ref[j] && !r.net.a[j].includes(r.net.ref[j])) r.net.ref[j] = ''; save(); draw(); });
    for (const s of api.$$('[data-rm]', el)) s.addEventListener('change', e => { const [j, h, k] = s.dataset.rm.split('|'); (r.mic.a[j + '|' + h] ??= [])[+k] = e.target.value; save(); draw(); });
    for (const b of api.$$('[data-rref]', el)) b.addEventListener('click', () => { const [j, id] = b.dataset.rref.split('|'); r.net.ref[j] = r.net.ref[j] === id ? '' : id; save(); draw(); });
    for (const i of api.$$('[data-rnote]', el)) i.addEventListener('change', e => { r.net.notes[i.dataset.rnote] = e.target.value.trim(); save(); });
    api.$('#rTach', el)?.addEventListener('change', e => { r.net.taches = e.target.value.trim(); save(); });
    api.$('#rPdf', el)?.addEventListener('click', e => busy(e.target, async () => api.download(App.pdf.fileName(`ESP ${E.annee || ''} - ${X().libC(C)} - nettoyage et micros`) + '.pdf', new Blob([await rotPdf(E, C)], {type: 'application/pdf'}))));
  }
  async function rotPdf(E, C) {
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, doc = await PDFDocument.create(), R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    const T = s => App.pdf.clean(String(s ?? '')), W = 841.89, Hh = 595.28, M = 36, r = rot(E, C), el = id => E.eleves.find(p => p.id === id), X0 = X();
    const fit = (s, f, sz, w) => { s = T(s); while (s.length > 1 && f.widthOfTextAtSize(s, sz) > w) s = s.slice(0, -2) + '…'; return s; };
    const wrap = (s, f, sz, w) => { const out = []; let l = ''; for (const m of T(s).split(' ')) { const t = l ? l + ' ' + m : m; if (l && f.widthOfTextAtSize(t, sz) > w) { out.push(l); l = m; } else l = t; } out.push(l); return out; };
    const tableau = (titre, jours, lignes, pied) => {
      const page = doc.addPage([W, Hh]); let y = Hh - M; const lw = 80, cw = (W - 2 * M - lw) / jours.length;
      page.drawText(T(`École pour le service de pionnier ${E.annee || ''} — Classe ${X0.libC(C)}`), {x: M, y: y - 10, size: 10, font: R, color: rgb(.35, .38, .45)}); y -= 18;
      page.drawText(T(titre), {x: M, y: y - 18, size: 18, font: B, color: rgb(.12, .25, .4)}); y -= 34;
      page.drawRectangle({x: M, y: y - 26, width: W - 2 * M, height: 26, color: rgb(.86, .91, .97)});
      jours.forEach((j, i) => { const d = dateAt(C, j); page.drawText(T(j), {x: M + lw + i * cw + 6, y: y - 12, size: 11, font: B}); if (d) page.drawText(T(X0.court(d)), {x: M + lw + i * cw + 6, y: y - 23, size: 8, font: R, color: rgb(.35, .38, .45)}); }); y -= 26;
      lignes.forEach((L, k) => { const h = Math.max(22, ...L.cells.map(c => (Array.isArray(c) ? c.length : 1) * 12 + 8));
        if (k % 2) page.drawRectangle({x: M, y: y - h, width: W - 2 * M, height: h, color: rgb(.95, .96, .98)});
        if (L.sep) page.drawLine({start: {x: M, y}, end: {x: W - M, y}, thickness: .8, color: rgb(.6, .65, .72)});
        page.drawText(T(L.lib || ''), {x: M + 4, y: y - 14, size: 10, font: B});
        L.cells.forEach((c, i) => (Array.isArray(c) ? c : [c]).forEach((t, n) => page.drawText(fit(t, L.bold?.[i] ? B : R, 10, cw - 10), {x: M + lw + i * cw + 6, y: y - 14 - n * 12, size: 10, font: L.bold?.[i] ? B : R})));
        y -= h; });
      if (pied) page.drawText(T(pied), {x: M, y: y - 18, size: 9, font: R, color: rgb(.35, .38, .45)});
    };
    const N0 = r.net, tach = String(N0.taches || '').split('\n').map(t => t.trim()).filter(Boolean);
    const lignesN = Array.from({length: N0.n}, (_, k) => { const ids = N0.jours.map(j => N0.a[j]?.[k]); return {lib: '', cells: ids.map((id, i) => id && el(id) ? X0.nomOf(el(id)) + (N0.ref[N0.jours[i]] === id ? ' *' : '') : ''), bold: ids.map((id, i) => id && N0.ref[N0.jours[i]] === id)}; });
    lignesN.push({lib: 'Tâches', sep: true, cells: N0.jours.map(j => [...tach, ...wrap(N0.notes[j] || '', R, 10, (W - 2 * M - 80) / N0.jours.length - 10)].filter(Boolean))});
    tableau('Nettoyage de la salle du Royaume', N0.jours, lignesN, '* à consulter pour le nettoyage');
    const M0 = r.mic, lignesM = ['m', 'a'].flatMap(h => Array.from({length: M0.n}, (_, k) => ({lib: k ? '' : h === 'm' ? 'Matin' : 'Après-midi', sep: !k && h === 'a', cells: M0.jours.map(j => { const id = M0.a[j + '|' + h]?.[k]; return id && el(id) ? X0.nomOf(el(id)) : ''; })})));
    tableau('Passage des micros', M0.jours, lignesM);
    return doc.save();
  }

  /* ---------- Répétitions des ateliers (Zoom) : programme à transmettre aux pionniers ----------
     Pour chaque atelier : date, heures, formateur (celui de l'atelier) ; les identifiants Zoom restent dans le coffre :
     chaque formateur est relié à une fiche Zoom du coffre, lue seulement au moment de faire le PDF. */
  const REP0 = {titre: 'Répétitions', salut: 'Cher pionnier,', intro: 'Tu as reçu une attribution de devoir à présenter dans le cadre des ateliers de cette École. Il est prévu que ces démonstrations soient répétées sur Zoom, selon le programme ci-dessous.', fin: 'En cas d’empêchement, merci de contacter directement (selon l’atelier) :'};
  const repOf = (E, C) => { const a = attrib(E, C); a.rep ??= {}; a.rep.at ??= {}; a.rep.zoom ??= {}; return a.rep; };
  const repTxt = E => ({...REP0, ...(data(E).repTxt || {})});
  const minutes = s => { const m = /(\d+)\s*min/.exec(String(s || '')); return m ? +m[1] : 0; };
  const hm = v => { const [h, m] = String(v || '').split(':').map(Number); return isNaN(h) ? null : h * 60 + (m || 0); };
  const hmTxt = n => `${Math.floor(n / 60)}h${String(n % 60).padStart(2, '0')}`;
  const dureeRep = (E, at) => Math.max(10, Math.ceil(prog(E).filter(d => d.at === at).reduce((t, d) => t + minutes(d.duree), 0) * 2 / 10) * 10);
  const numDevoir = d => (/(\d+)/.exec(d.devoir || '') || [])[1] || '';
  const nomForm = f => String(f || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const persForm = f => { const s = X().splitNom(nomForm(f)); return s.nom ? api.data.persons.find(p => X().sameNom(s, p)) : null; };
  const prenomForm = f => persForm(f)?.prenom || X().splitNom(nomForm(f)).prenom || nomForm(f);
  function repHtml(E, C) {
    const pr = prog(E); if (!pr.length) return '';
    const R = repOf(E, C), ats = [...new Set(pr.map(d => d.at))].sort((a, b) => a - b), F = (C.formateurs || []).map((f, i) => [f, i]).filter(([f]) => f);
    const zooms = api.vault.isOpen ? api.vault.entries.filter(v => v.categorie === 'Zoom') : null;
    return `<div class="card stack" style="margin-top:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Répétitions des ateliers (Zoom)</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="pTxt">Modifier le texte</button><button class="btn primary" id="pPdf">Programme des répétitions (PDF)</button><button class="btn" id="pMail" title="Préparer le mail à tous les participants (rien ne part sans vous)">✉ Aux participants</button></div></div>
      <p class="small muted" style="margin:0">Une lettre pour tous les pionniers de la classe : pour chaque atelier, les devoirs, le formateur, le jour et l’heure de la répétition, la réunion Zoom du formateur ; puis qui contacter en cas d’empêchement. Durée proposée : le double de la durée des démonstrations.</p>
      <div class="table-wrap"><table class="list zebra"><thead><tr><th>Atelier</th><th>Formateur</th><th>Date</th><th>De</th><th>À</th></tr></thead><tbody>
        ${ats.map(at => { const x = R.at[at] || {}, ds = pr.filter(d => d.at === at), fi = formIdx(E, C, at), f = (C.formateurs || [])[fi], deb = hm(x.debut), finAuto = deb != null ? hmTxt(deb + dureeRep(E, at)) : '';
          return `<tr data-rat="${at}"><td style="${FOND[fi] ? 'background:' + FOND[fi] : ''}"><strong>Atelier ${at}</strong> <span class="small muted">devoirs n°${numDevoir(ds[0])} à ${numDevoir(ds.at(-1))}</span></td><td style="${FOND[fi] ? 'background:' + FOND[fi] : ''}">${f ? api.esc(nomForm(f)) : '<span class="muted">—</span>'}</td>
            <td><input type="date" data-rk="date" value="${x.date || ''}"></td><td><input type="time" data-rk="debut" value="${x.debut || ''}"></td><td><input type="time" data-rk="fin" value="${x.fin || ''}" placeholder="${finAuto}" title="${finAuto ? 'Proposé : ' + finAuto : ''}"></td></tr>`; }).join('')}</tbody></table></div>
      <div class="stack" style="gap:6px"><span class="small"><strong>Réunion Zoom de chaque formateur</strong> <span class="muted">(fiches « Zoom » du coffre : les codes ne sont lus qu’au moment du PDF)</span></span>
        ${F.length ? F.map(([f, i]) => { const z = R.zoom[i]; return `<div class="row small" style="gap:8px;flex-wrap:wrap"><span style="min-width:180px;${FOND[i] ? 'background:' + FONDH[i] + ';padding:2px 6px;border-radius:4px' : ''}">${api.esc(nomForm(f))}</span>
          ${zooms ? `<select data-zf="${i}" style="width:auto"><option value="">— choisir une fiche Zoom —</option>${zooms.map(v => `<option value="${v.id}" ${z?.id === v.id ? 'selected' : ''}>${api.esc(v.titre)}</option>`).join('')}</select>${!zooms.length ? '<span class="muted">aucune fiche « Zoom » dans le coffre</span>' : ''}`
            : `<span>${z?.titre ? '🔐 ' + api.esc(z.titre) : '<span class="muted">aucune fiche choisie</span>'}</span>`}</div>`; }).join('') + (zooms ? '' : '<div><button class="btn" id="pVault">Ouvrir le coffre pour choisir les fiches Zoom</button></div>') : '<span class="small muted">Indiquez les formateurs de la classe (onglet « Classes et invitations »).</span>'}</div></div>`;
  }
  async function ouvrirCoffre() {
    if (api.vault.isOpen) return true;
    const pw = await api.askPassword('Coffre', 'Les identifiants Zoom sont dans le coffre : saisissez le mot de passe maître pour les lire.'); if (!pw) return false;
    try { await api.vault.open(pw); return true; } catch (e) { api.toast('Mot de passe incorrect.', 'error'); return false; }
  }
  async function repPdf(E, C) {
    const pr = prog(E), R = repOf(E, C), T0 = repTxt(E), ats = [...new Set(pr.map(d => d.at))].sort((a, b) => a - b);
    if (Object.values(R.zoom).some(z => z?.id) && !await ouvrirCoffre()) throw new Error('coffre fermé');
    const {PDFDocument, StandardFonts, rgb} = window.PDFLib, doc = await PDFDocument.create(), Rf = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
    const T = s => App.pdf.clean(String(s ?? '')), W = 595.28, Hh = 841.89, M = 64, page = doc.addPage([W, Hh]), ink = rgb(.1, .1, .12);
    const wrap = (s, f, sz, w) => { const out = []; let l = ''; for (const m of T(s).split(' ')) { const t = l ? l + ' ' + m : m; if (l && f.widthOfTextAtSize(t, sz) > w) { out.push(l); l = m; } else l = t; } out.push(l); return out; };
    let y = Hh - M;
    const ligne = (t, f = Rf, sz = 11.5, dy = 16) => { for (const l of wrap(t, f, sz, W - 2 * M)) { page.drawText(l, {x: M, y: y - sz, size: sz, font: f, color: ink}); y -= dy; } };
    const tw = B.widthOfTextAtSize(T(T0.titre), 18); page.drawText(T(T0.titre), {x: (W - tw) / 2, y: y - 18, size: 18, font: B, color: ink}); y -= 44;
    ligne(champs(T0.salut)); y -= 8; ligne(champs(T0.intro)); y -= 14;
    const contacts = new Map();
    for (const at of ats) {
      const ds = pr.filter(d => d.at === at), x = R.at[at] || {}, fi = formIdx(E, C, at), f = (C.formateurs || [])[fi], z = R.zoom[fi], v = z?.id ? api.vault.entries.find(e => e.id === z.id) : null;
      const deb = hm(x.debut), fin = x.fin ? hm(x.fin) : deb != null ? deb + dureeRep(E, at) : null;
      if (f) contacts.set(fi, f);
      ligne(`ATELIER ${at} (devoirs n°${numDevoir(ds[0])} à ${numDevoir(ds.at(-1))})${f ? ' — avec ' + prenomForm(f) : ''}`, B, 12, 17);
      ligne(`${x.date ? X().longDate(x.date).replace(/^./, c => c.toUpperCase()) : 'Date à préciser'}${deb != null ? `, de ${hmTxt(deb)} à ${hmTxt(fin)}` : ''}.`, B, 12, 17);
      if (v) ligne(`ID de réunion Zoom : ${v.identifiant || '—'}     Mot de passe : ${v.secret || '—'}`, Rf, 11, 16);
      y -= 14;
    }
    y -= 6; ligne(champs(T0.fin), B, 11.5, 16);
    const cs = [...contacts.values()].map(f => { const p = persForm(f); return `${prenomForm(f)}${p?.telephone ? ' (' + p.telephone + ')' : ''}`; });
    if (cs.length) ligne(cs.join(' ou '), B, 11.5, 16);
    return doc.save();
  }
  async function repEdit(E) {
    const L = repTxt(E), v = k => api.esc(L[k] ?? '');
    const r = await api.modal({title: 'Programme des répétitions', wide: true, body: `<form class="stack" onsubmit="return false">
      <label class="field"><span>Titre</span><input type="text" name="titre" value="${v('titre')}"></label><label class="field"><span>Salutation</span><input type="text" name="salut" value="${v('salut')}"></label>
      <label class="field"><span>Introduction</span><textarea name="intro" rows="3">${v('intro')}</textarea></label>
      <p class="small muted" style="margin:0">Puis, pour chaque atelier : devoirs, formateur, jour et heures, réunion Zoom.</p>
      <label class="field"><span>Avant les contacts des formateurs</span><input type="text" name="fin" value="${v('fin')}"></label></form>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Texte d’origine', value: 'reset'}, {label: 'Enregistrer', kind: 'primary', onClick: b => { const f = api.$('form', b), o = {}; for (const k of ['titre', 'salut', 'intro', 'fin']) o[k] = f[k].value.trim(); return o; }}]});
    if (!r) return false; data(E).repTxt = r === 'reset' ? {} : r; api.save(); return true;
  }
  function repBind(el, E, C, draw, busy) {
    const R = repOf(E, C), save = () => api.save();
    for (const tr of api.$$('tr[data-rat]', el)) for (const i of api.$$('[data-rk]', tr)) i.addEventListener('change', e => { (R.at[tr.dataset.rat] ??= {})[i.dataset.rk] = e.target.value; save(); if (i.dataset.rk === 'debut') draw(); });
    for (const s of api.$$('[data-zf]', el)) s.addEventListener('change', e => { const v = api.vault.entries.find(x => x.id === e.target.value); if (v) R.zoom[s.dataset.zf] = {id: v.id, titre: v.titre}; else delete R.zoom[s.dataset.zf]; save(); });
    api.$('#pVault', el)?.addEventListener('click', async () => { if (await ouvrirCoffre()) draw(); });
    api.$('#pTxt', el)?.addEventListener('click', async () => { if (await repEdit(E)) draw(); });
    const nom = () => App.pdf.fileName(`ESP ${E.annee || ''} - ${X().libC(C)} - répétitions des ateliers`) + '.pdf';
    api.$('#pPdf', el)?.addEventListener('click', e => busy(e.target, async () => { try { api.download(nom(), new Blob([await repPdf(E, C)], {type: 'application/pdf'})); } catch (err) { if (err.message !== 'coffre fermé') api.toast('PDF impossible : ' + err.message, 'error'); } }));
    api.$('#pMail', el)?.addEventListener('click', async () => {
      let bytes; try { bytes = await repPdf(E, C); } catch (err) { return; }
      const P = participants(E, C).filter(p => X().mail(p)), blob = new Blob([bytes], {type: 'application/pdf'}), file = new File([blob], nom(), {type: 'application/pdf'});
      const canShare = !!(navigator.canShare && navigator.canShare({files: [file]}));
      const subj = `École pour le service de pionnier — répétitions des ateliers`, body = `Bonjour,\n\nTu trouveras ci-joint le programme des répétitions des ateliers sur Zoom.\n\nFraternellement,\n${champs('{{exp_prenom}} {{exp_nom}}')}`;
      const mk = 'esp-at-repetitions', mvars = {signature: champs('{{exp_prenom}} {{exp_nom}}')}, origine = {subj, body}, ap = App.mailer.appliquer(mk, subj, body, mvars);
      await api.modal({title: 'Envoyer le programme des répétitions', wide: true, body: `<p class="small muted" style="margin-top:0">📕 <strong>${api.esc(nom())}</strong> · ${P.length} destinataire${P.length > 1 ? 's' : ''} (en copie cachée)</p>
        <label class="field"><span>Objet</span><input type="text" id="mSubj" value="${api.esc(ap.subj)}"></label><label class="field"><span>Message</span><textarea id="mBody" rows="6">${api.esc(ap.body)}</textarea></label>${App.mailer.noteRetenu(ap)}
        <p class="small muted" style="margin:6px 0 0">Rien ne part sans vous. ${canShare ? '« Partager » ouvre Mail ou Gmail avec le PDF joint ; les adresses sont copiées : collez-les en copie cachée. ' : ''}« ${App.mailer.libelle()} » prépare le mail (adresses en copie cachée) et télécharge le PDF, à joindre.</p>`,
        actions: [{label: 'Annuler', value: null}, App.mailer.actionOrigine(mk, origine),
          {label: App.mailer.libelle(), onClick: b => { App.mailer.retenir(mk, api.$('#mSubj', b).value, api.$('#mBody', b).value, mvars, origine); App.mailer.envoyer({to: [], bcc: P.map(p => X().mail(p)), subj: api.$('#mSubj', b).value, body: api.$('#mBody', b).value, blob, fileName: nom()}); return 'ok'; }},
          ...(canShare ? [{label: 'Partager avec la pièce jointe', kind: 'primary', onClick: async b => { App.mailer.retenir(mk, api.$('#mSubj', b).value, api.$('#mBody', b).value, mvars, origine); try { await navigator.clipboard?.writeText(P.map(p => X().mail(p)).join(', ')); } catch (e) { /* rien */ } try { await navigator.share({files: [file], title: api.$('#mSubj', b).value, text: api.$('#mBody', b).value}); return 'ok'; } catch (e) { return false; } }}] : [])]});
    });
  }

  /* ---------- Programme des cours : prières et sono/vidéo ----------
     Le programme des cours (Word) de l'utilisateur est importé une fois et gardé chiffré. Un programme déjà complété sert
     de modèle exact : seuls les noms après « Prière : » et « Sono/vidéo : » changent. Un programme vierge ressort complété :
     « Cantique … et prière » devient « Cantique … / Prière : … / Sono/vidéo : … », une ligne « Prière : … » s'ajoute
     avant la pause du repas, la prière de fin de journée va dans le dernier « Cantique … et prière ». */
  const prgOf = (E, C) => { const a = attrib(E, C); a.prg ??= {}; return a.prg; };
  // Prières : frères seulement ; première et dernière prière = le responsable de circonscription ; fin de la 1re journée et début de la dernière = formateur B ;
  // puis à tour de rôle les anciens, les assistants, les autres frères (personne deux fois le même jour).
  // Sono/vidéo : les frères qualifiés à tour de rôle, jamais le jour où ils passent les micros.
  const moiNom = () => { const P = api.data.settings.profil || {}; return [P.prenom, (P.nom || '').toUpperCase()].filter(Boolean).join(' '); };
  const surMicrosJ = (E, C, p, j) => ['m', 'a'].some(h => (rot(E, C).mic.a[j + '|' + h] || []).includes(p.id));
  function prgProposer(E, C, tout = false) {
    const G = prgOf(E, C), X0 = X(), fr = participants(E, C).filter(p => !X0.soeur(p));
    if (tout) for (const j of JN) if (G[j]) { delete G[j].p1; delete G[j].p2; delete G[j].p3; delete G[j].s; }
    const rang = p => ({Ancien: 0, Assistant: 1})[X0.fonction(p)] ?? 2;
    const set = (j, k, v) => { if (v && !G[j]?.[k]) (G[j] ??= {})[k] = v; };
    const fB = nomForm((C.formateurs || [])[1]), der = JN.at(-1);
    set('Lundi', 'p1', moiNom()); set(der, 'p3', moiNom());   // première et dernière prière : le responsable de circonscription
    set('Lundi', 'p3', fB); set(der, 'p1', fB);               // fin de la première journée et début de la dernière : le formateur B
    const file = [...fr].sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, 'fr'));
    const nb = new Map(); for (const j of JN) for (const k of ['p1', 'p2', 'p3']) { const v = G[j]?.[k]; if (v) nb.set(v, (nb.get(v) || 0) + 1); }
    let i = 0;
    for (const j of JN) for (const k of ['p1', 'p2', 'p3']) {
      if (G[j]?.[k] || !file.length) continue;
      const jour = [G[j]?.p1, G[j]?.p2, G[j]?.p3];
      // le suivant dans la file qui n'a pas encore prié autant que les autres et ne prie pas déjà ce jour-là
      const min = Math.min(...file.map(p => nb.get(X0.nomOf(p)) || 0));
      let c = null; for (let t = 0; t < file.length * 2 && !c; t++) { const p = file[(i + t) % file.length]; if ((nb.get(X0.nomOf(p)) || 0) <= min + (t >= file.length ? 1 : 0) && !jour.includes(X0.nomOf(p))) { c = p; i = (i + t + 1) % file.length; } }
      if (c) { (G[j] ??= {})[k] = X0.nomOf(c); nb.set(X0.nomOf(c), (nb.get(X0.nomOf(c)) || 0) + 1); }
    }
    const q = fr.filter(p => p.sono), ns = new Map(); for (const j of JN) if (G[j]?.s) ns.set(G[j].s, (ns.get(G[j].s) || 0) + 1);
    let r = 0;
    for (const j of JN) { if (G[j]?.s || !q.length) continue; const prie = p => [G[j]?.p1, G[j]?.p2, G[j]?.p3].includes(X0.nomOf(p)) ? 1 : 0;
      const ok = q.map((p, t) => q[(r + t) % q.length]).filter(p => !surMicrosJ(E, C, p, j)).sort((a, b) => (ns.get(X0.nomOf(a)) || 0) - (ns.get(X0.nomOf(b)) || 0) || prie(a) - prie(b));
      if (ok[0]) { (G[j] ??= {}).s = X0.nomOf(ok[0]); ns.set(X0.nomOf(ok[0]), (ns.get(X0.nomOf(ok[0])) || 0) + 1); r = (q.indexOf(ok[0]) + 1) % q.length; } }
  }
  function prgHtml(E, C) {
    const P = participants(E, C); if (!P.length) return '';
    const G = prgOf(E, C), X0 = X(), D = data(E), noms = [...new Set([...P.filter(p => !X0.soeur(p)).map(p => X0.nomOf(p)), ...(C.formateurs || []).filter(Boolean).map(nomForm)])];
    const date = j => { const d = dateAt(C, j); return d ? `<div class="small muted" style="font-weight:400">${X0.court(d).slice(0, 5)}</div>` : ''; };
    const inp = (j, k) => `<input type="text" data-pg="${j}|${k}" list="pgL" value="${api.esc(G[j]?.[k] || '')}" style="width:100%;min-width:130px">`;
    return `<div class="card stack" style="margin-top:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Programme des cours : prières et sono/vidéo</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="gProp" title="Remplit les cases vides ; garde vos choix">Compléter</button><button class="btn" id="gTout" title="Refait toute la rotation des prières et de la sono/vidéo">↻ Tout proposer</button><button class="btn" id="gImp">${D.prgDoc ? 'Remplacer le programme (Word)…' : 'Importer le programme (Word)…'}</button><button class="btn primary" id="gDocx" ${D.prgDoc ? '' : 'disabled'}>Programme complété (Word)</button></div></div>
      <p class="small muted" style="margin:0">Prières (frères seulement) : la première et la dernière pour le responsable de circonscription, celles de la fin de la première journée et du début de la dernière journée pour le formateur B, puis à tour de rôle les anciens, les assistants et les autres frères, personne deux fois le même jour. Sono/vidéo : les frères qualifiés (cochés ci-dessous) à tour de rôle, jamais le jour où ils passent les micros. Chaque case reste libre (un frère de l’assemblée locale, par exemple).${D.prgDoc ? '' : ' Importez d’abord votre programme des cours (Word) : de préférence un programme déjà complété, dont la présentation est reprise à l’identique (seuls les noms changent).'}</p>
      <div class="row small" style="gap:10px;flex-wrap:wrap;align-items:center"><strong>Qualifiés pour la sono/vidéo :</strong>${P.filter(p => !X0.soeur(p)).map(p => `<label class="row"><input type="checkbox" data-sono="${p.id}" ${p.sono ? 'checked' : ''}> ${api.esc(X0.nomOf(p))}</label>`).join('')}</div>
      ${(() => { const al = []; for (const j of JN) { const v = G[j]?.s; if (!v) continue; const p = P.find(x => X0.nomOf(x) === v); if (p && surMicrosJ(E, C, p, j)) al.push(`${j} : ${api.esc(v)} est aussi aux micros`); }
        if (!P.some(p => p.sono && !X0.soeur(p))) al.push('cochez les frères qualifiés pour la sono/vidéo');
        return al.length ? `<div class="notice warn small" style="margin:0">${al.join(' · ')}</div>` : ''; })()}
      <datalist id="pgL">${noms.map(n => `<option value="${api.esc(n)}">`).join('')}</datalist>
      <div class="table-wrap"><table class="list zebra"><thead><tr><th></th>${JN.map(j => `<th>${j}${date(j)}</th>`).join('')}</tr></thead><tbody>
        <tr><td class="small"><strong>Prière</strong><div class="muted">après le cantique</div></td>${JN.map(j => `<td>${inp(j, 'p1')}</td>`).join('')}</tr>
        <tr><td class="small"><strong>Prière</strong><div class="muted">avant le repas</div></td>${JN.map(j => `<td>${inp(j, 'p2')}</td>`).join('')}</tr>
        <tr><td class="small"><strong>Prière</strong><div class="muted">fin de journée</div></td>${JN.map(j => `<td>${inp(j, 'p3')}</td>`).join('')}</tr>
        <tr><td class="small"><strong>Sono / vidéo</strong></td>${JN.map(j => `<td>${inp(j, 's')}</td>`).join('')}</tr></tbody></table></div></div>`;
  }
  async function prgDocx(E, C) {
    const blob = await api.docs.blob(data(E).prgDoc); if (!blob) throw new Error('Le programme n’est plus disponible : importez-le de nouveau.');
    const G = prgOf(E, C), z = await App.files.unzip(await blob.arrayBuffer()); let x = await z.text('word/document.xml');
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const txt = s => (s.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('').replace(/&amp;/g, '&').replace(/ /g, ' ');
    const cells = r => r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || [], paras = c => c.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
    const sansIds = s => s.replace(/\s+w14:(?:paraId|textId)="[^"]*"/g, '');
    const rows = x.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || [];
    const head = rows.find(r => /Lundi/.test(txt(r)) && /Mardi/.test(txt(r))); if (!head) throw new Error('jours de la semaine introuvables dans le programme');
    const jours = cells(head).map(c => (JN.find(j => api.norm(txt(c)).includes(api.norm(j))) || ''));
    const para = (p0, t, after = 40) => { const pPr = ((/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(p0) || ['<w:pPr></w:pPr>'])[0]).replace(/<w:spacing[^>]*\/>/, '').replace('<w:pPr>', `<w:pPr><w:spacing w:before="0" w:after="${after}"/>`);
      const rPr = (/<w:r\b[^>]*>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/.exec(p0) || [, ''])[1]; return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`; };
    // Programme déjà complété pris comme modèle : sa présentation est gardée telle quelle, seuls les noms changent
    const tp = p => txt(p).replace(/\s+/g, ' ').trim();
    const modele = rows.some(r => cells(r).some(c => paras(c).some(p => /^(Prière|Sono\/vidéo)\s*:/i.test(tp(p)))));
    if (modele) {
      const cants = rows.filter(r => /Cantique/.test(txt(r)));
      const remplir = (p, v) => {   // garde « Prière : » (ou « Sono/vidéo : ») et sa mise en forme ; le nom prend celle de l'ancien nom
        const runs = p.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g) || []; let acc = '', i = -1;
        for (let k = 0; k < runs.length; k++) { acc += txt(runs[k]); if (acc.includes(':')) { i = k; break; } }
        if (i < 0) return p;
        const reste = runs.slice(i + 1), modeleNom = reste.find(r => txt(r).trim()) || runs[i];
        const rPr = (/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(modeleNom) || [''])[0], sep = /\s$/.test(acc) ? '' : ' ';
        let q = p; for (const r of reste) q = q.replace(r, '');
        return q.replace(runs[i], () => runs[i] + (v ? `<w:r>${rPr}<w:t xml:space="preserve">${sep}${esc(v)}</w:t></w:r>` : ''));
      };
      x = x.replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, r => {
        const role = cants[0] === r ? 'debut' : cants.length > 1 && cants.at(-1) === r ? 'fin' : 'autre';
        let k = 0;
        return r.replace(/<w:tc>[\s\S]*?<\/w:tc>/g, c => { const j = jours[k++]; if (!j) return c;
          return c.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, p => { const t = tp(p);
            if (/^Sono\/vidéo\s*:/i.test(t)) return remplir(p, G[j]?.s || '');
            if (/^Prière\s*:/i.test(t)) return remplir(p, G[j]?.[role === 'debut' ? 'p1' : role === 'fin' ? 'p3' : 'p2'] || '');
            return p; }); });
      });
    }
    const cant = modele ? null : rows.find(r => /Cantique/.test(txt(r)));
    if (cant) {
      let k = 0; const nv = cant.replace(/<w:tc>[\s\S]*?<\/w:tc>/g, c => { const j = jours[k++], g = G[j] || {}; if (!j) return c;
        let c2 = c.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (m, a, t, b) => a + t.replace(/\s*et\s+prière\s*/i, '') + b);
        const p0 = paras(c2)[0] || ''; const add = [g.p1 && `Prière : ${g.p1}`, g.s && `Sono/vidéo : ${g.s}`].filter(Boolean);
        return add.length ? c2.replace(/<\/w:tc>$/, add.map((t, i) => para(p0, t, i === add.length - 1 ? 120 : 20)).join('') + '</w:tc>') : c2; });
      x = x.replace(cant, () => nv);
      const pause = rows.find(r => /pause pour le repas/i.test(txt(r)));
      if (pause && JN.some(j => G[j]?.p2)) {
        let k2 = 0; const ligne = sansIds(cant.replace(/<w:tc>[\s\S]*?<\/w:tc>/g, c => { const j = jours[k2++], p0 = paras(c)[0] || '', tcPr = (/<w:tcPr>[\s\S]*?<\/w:tcPr>/.exec(c) || [''])[0];
          return `<w:tc>${tcPr}${G[j]?.p2 ? para(p0, `Prière : ${G[j].p2}`, 60).replace('w:before="0"', 'w:before="60"') : para(p0, '', 60)}</w:tc>`; }));
        x = x.replace(pause, () => ligne + pause);
      }
      // prière de fin de journée : dans la dernière ligne « Cantique … et prière » du programme
      const cants = rows.filter(r => /Cantique/.test(txt(r))), finR = cants.length > 1 ? cants.at(-1) : null;
      if (finR) { let k3 = 0; const nv3 = finR.replace(/<w:tc>[\s\S]*?<\/w:tc>/g, c => { const j = jours[k3++], v = G[j]?.p3; if (!j || !v) return c;
          const c2 = c.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (m, a1, t, b1) => a1 + t.replace(/\s*et\s+prière\s*/i, '') + b1);
          return c2.replace(/<\/w:tc>$/, para(paras(c2)[0] || '', `Prière : ${v}`, 120) + '</w:tc>'); });
        x = x.replace(finR, () => nv3); }
    }
    const entries = []; for (const name of z.names) entries.push({name, bytes: name === 'word/document.xml' ? new TextEncoder().encode(x) : await z.bytes(name)});
    return App.files.zip(entries);
  }
  function prgBind(el, E, C, draw, busy) {
    const G = prgOf(E, C), save = () => api.save();
    for (const i of api.$$('[data-pg]', el)) i.addEventListener('change', e => { const [j, k] = i.dataset.pg.split('|'); (G[j] ??= {})[k] = e.target.value.trim(); save(); });
    api.$('#gProp', el)?.addEventListener('click', () => { prgProposer(E, C); save(); draw(); });
    api.$('#gTout', el)?.addEventListener('click', async () => { if (JN.some(j => G[j]?.p1 || G[j]?.p2 || G[j]?.p3 || G[j]?.s) && !await api.confirm('Tout proposer', 'Refaire toute la rotation des prières et de la sono/vidéo ? Vos choix seront remplacés (« Compléter » les garde).', 'Tout refaire')) return; prgProposer(E, C, true); save(); draw(); });
    for (const b of api.$$('[data-sono]', el)) b.addEventListener('change', e => { const p = E.eleves.find(x => x.id === b.dataset.sono); if (!p) return; if (e.target.checked) p.sono = true; else delete p.sono; save(); draw(); });
    api.$('#gImp', el)?.addEventListener('click', async () => {
      const file = await api.pickFile('.docx'); if (!file) return;
      try { const D = data(E), old = D.prgDoc; D.prgDoc = await api.docs.add(file, {module: 'esp', kind: 'esp-programme'});
        if (old && !App.esp.store().ecoles.some(e => e !== E && e.at?.prgDoc === old)) { try { await api.docs.remove(old); } catch (err) { /* rien */ } }
        save(); api.toast('Programme importé et gardé, chiffré, dans l’application : vous pouvez supprimer le fichier de votre ordinateur.'); draw(); }
      catch (err) { api.toast('Import impossible : ' + err.message, 'error'); }
    });
    api.$('#gDocx', el)?.addEventListener('click', e => busy(e.target, async () => { try { api.download(App.pdf.fileName(`ESP ${E.annee || ''} - ${X().libC(C)} - programme des cours`) + '.docx', await prgDocx(E, C)); } catch (err) { api.toast(err.message, 'error'); } }));
  }

  /* ---------- Écran ---------- */
  // Nouvelle école : programme et texte de la lettre repris de l'école précédente (une seule fois)
  function reprendre(E) {
    const D = data(E); if (D.init) return null; D.init = true;
    if (D.prog.length) return null;
    const src = [...X().store().ecoles].filter(e => e !== E && e.at?.prog?.length).sort((a, b) => String(a.annee).localeCompare(String(b.annee))).at(-1); if (!src) return null;
    D.prog = src.at.prog.map(d => ({...d, id: api.uid()}));
    if (!Object.keys(D.lettre).length && src.at.lettre) D.lettre = {...src.at.lettre};
    if (!D.prgDoc && src.at.prgDoc) D.prgDoc = src.at.prgDoc;
    if (!D.repTxt && src.at.repTxt) D.repTxt = {...src.at.repTxt};
    api.save(); return src;
  }
  function view(E, st) {
    const src = reprendre(E); if (src) setTimeout(() => api.toast(`Programme des ateliers et texte de la lettre repris de l’École des pionniers ${src.annee || 'précédente'} : modifiez une démonstration avec ✏️ ou réimportez votre classeur si le programme change.`), 50);
    const X0 = X(), D = data(E), pr = prog(E);
    if (!E.classes.length) return `<div class="card"><p class="muted" style="margin:0">Créez d’abord les classes de l’école (onglet « Classes et invitations »).</p></div>`;
    const C = E.classes.find(c => c.id === st.atC) || E.classes[0]; st.atC = C.id;
    const A = attrib(E, C), P = participants(E, C), tous = X0.actifs(E).filter(p => p.classe === C.id);
    const sansRep = tous.filter(p => !p.rep).length, abs = tous.filter(p => X0.presence(p) === 'non').length;
    const ats = [...new Set(pr.map(d => d.at))].sort((a, b) => a - b), places = pr.reduce((t, d) => t + d.n, 0);
    const el = id => E.eleves.find(p => p.id === id), {maxN, c} = compteurs(E, C);
    const nbAlertes = pr.reduce((t, d) => t + alertes(E, C, d).length, 0);
    const tri = [...P].sort((a, b) => (c[a.id]?.tot || 0) - (c[b.id]?.tot || 0) || a.nom.localeCompare(b.nom, 'fr'));
    const opt = (sel, d) => `<option value="">—</option>${tri.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${api.esc(X0.nomOf(p))} (${c[p.id]?.tot || 0})</option>`).join('')}${sel && !P.some(p => p.id === sel) ? `<option value="${sel}" selected>⚠ ${api.esc(X0.nomOf(el(sel) || {prenom: '?', nom: ''}))}</option>` : ''}`;
    const L = lettre(E);
    return `
      <div class="row" style="gap:8px;margin-bottom:12px;flex-wrap:wrap;align-items:center">
        ${E.classes.length > 1 ? `<label class="row small">Classe <select id="aC" style="width:auto;font-weight:600">${E.classes.map(x => `<option value="${x.id}" ${x.id === C.id ? 'selected' : ''}>${api.esc(X0.libC(x))}</option>`).join('')}</select></label>` : `<strong>Classe ${api.esc(X0.libC(C))}</strong>`}
        <span class="small muted">${api.esc(X0.datesTxt(C.debut, C.fin))}</span><span style="flex:1"></span>
        <button class="btn" id="aImp" title="Votre classeur des ateliers : le programme (onglet avec les colonnes Devoir et Instruction), la liste des pionniers (âge, années de service) et le « Masque vierge » de la lettre">Importer depuis Excel…</button></div>

      <div class="card stack" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Pionniers de la classe</strong>
        <label class="row small"><input type="checkbox" id="aConf" ${D.confirmes ? 'checked' : ''}> Seulement ceux qui ont confirmé leur présence</label></div>
        <div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill" style="background:#e3f4e4;color:#1e6b25">${P.length} participant${P.length > 1 ? 's' : ''}</span>${abs ? `<span class="pill" style="background:#fde2e1;color:#a61b1b">${abs} absent${abs > 1 ? 's' : ''}</span>` : ''}${sansRep ? `<span class="pill" style="background:#fff4d6;color:#7a5600">${sansRep} sans réponse</span>` : ''}
          ${pr.length ? `<span class="pill" style="background:#eef4fb">${places} places pour ${P.length} → ${P.length ? (places / P.length).toLocaleString('fr-FR', {maximumFractionDigits: 1}) : '—'} participation${places / (P.length || 1) >= 2 ? 's' : ''} chacun</span>` : ''}</div>
        ${sansRep ? `<div class="notice warn small" style="margin:0">La liste n’est pas encore finalisée : ${sansRep} pionnier${sansRep > 1 ? 's n’ont' : ' n’a'} pas répondu à l’invitation. Vous pouvez préparer les ateliers ; refaites l’attribution quand tous auront répondu (les places des absents se libèrent).</div>` : ''}</div>

      <div class="card stack" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Programme et attributions${pr.length ? ` (${pr.length} démonstrations, ${ats.length} ateliers)` : ''}</strong>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="aAdd">+ Démonstration</button>
          ${pr.length ? `<button class="btn" id="aComp" title="Remplit les places vides et celles des absents ; garde vos choix">Compléter</button><button class="btn primary" id="aAuto" title="Refait toutes les attributions de la classe">↻ Tout attribuer</button>` : ''}</div></div>
        ${!pr.length ? `<p class="small muted" style="margin:0">Importez votre classeur des ateliers (onglet « Base de données » ou « Attributions ») ou ajoutez les démonstrations une à une. Chaque démonstration : atelier, jour, leçon, devoir, durée, cadre, instructions et nombre de participants (1 à 4).</p>`
          : `<p class="small muted" style="margin:0">Attribution automatique : même nombre de participations pour chacun (une de plus au plus), une seule démonstration par atelier, chacun N°1 à son tour ; N°1 et N°2 du même sexe sauf un couple ; couple exigé pour « un frère et sa femme » ; pionnier expérimenté en N°1 avec un nouveau quand la scène le dit, binômes qui mêlent l’expérience (années de service), sans refaire les mêmes binômes. Entre parenthèses : participations déjà attribuées. ✔ : le pionnier a accepté son devoir.</p>
          ${nbAlertes ? `<div class="notice warn small" style="margin:0">${nbAlertes} point${nbAlertes > 1 ? 's' : ''} à revoir (en orange ci-dessous).</div>` : ''}
          <div class="table-wrap"><table class="list zebra"><thead><tr><th>Devoir</th><th>Participants</th><th></th></tr></thead><tbody>
          ${ats.map(at => { const ds = pr.filter(d => d.at === at), date = dateAt(C, ds[0].jour), fi = formIdx(E, C, at), bg = FOND[fi] || '';
            return `<tr><td colspan="3" style="background:${FONDH[fi] || '#e9f1fb'}"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>Atelier ${at} — ${api.esc(date ? X0.longDate(date) : ds[0].jour || '')}</strong>
                <span class="small">${api.esc(lecCourt(ds[0].lecon))}</span>${(C.formateurs || []).filter(Boolean).length ? `<label class="row small">Formateur <select data-form="${at}" style="width:auto"><option value="">—</option>${(C.formateurs || []).map((f, i) => f ? `<option value="${i}" ${String(fi) === String(i) ? 'selected' : ''}>${api.esc(String(f).replace(/\s*\([^)]*\)\s*$/, ''))}</option>` : '').join('')}</select></label>` : ''}</div></td></tr>
              ${ds.map(d => { const al = alertes(E, C, d), o = A.a[d.id] || [], r = regle(d);
                return `<tr data-d="${d.id}"><td style="max-width:330px;${bg ? 'background:' + bg : ''}"><strong>${api.esc(d.devoir)}</strong> <span class="small muted">${api.esc(d.duree)}</span>${r ? ` <span class="pill" style="background:#f3ecfb;color:#5b2d91" title="Règle pour les participants">${r === 'couple' ? 'couple' : 'expérimenté → nouveau'}</span>` : ''}
                    <div class="small muted" title="${api.esc(d.instr)}">${api.esc(d.cadre)}</div>${al.length ? `<div class="small" style="color:#a85a00">⚠ ${al.map(api.esc).join(' · ')}</div>` : ''}</td>
                  <td style="${bg ? 'background:' + bg : ''}">${Array.from({length: d.n}, (_, k) => `<div class="row" style="gap:4px;margin:2px 0;flex-wrap:nowrap"><span class="small muted" style="width:28px">N°${k + 1}</span><select data-slot="${k}" style="width:auto;max-width:240px">${opt(o[k] || '', d)}</select>
                      ${o[k] ? `<label class="small" title="A accepté son devoir"><input type="checkbox" data-ok="${o[k]}" ${A.ok[d.id + ':' + o[k]] ? 'checked' : ''}> ✔</label><button class="btn ghost" data-rempl="${k}" title="Proposer quelqu’un d’autre pour cette place" style="padding:2px 6px">⟳</button>` : ''}</div>`).join('')}</td>
                  <td style="white-space:nowrap;${bg ? 'background:' + bg : ''}"><button class="btn ghost" data-ed title="Modifier la démonstration">✏️</button> <button class="btn" data-pdf ${o.slice(0, d.n).some(Boolean) ? '' : 'disabled'}>Lettre PDF</button></td></tr>`; }).join('')}`; }).join('')}
          </tbody></table></div>`}</div>

      ${pr.length ? `<div class="card stack" style="margin-bottom:14px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Participations par pionnier</strong><span class="small muted">${(C.formateurs || []).filter(Boolean).length > 1 ? `<span style="background:${FONDH[0]};padding:1px 6px;border-radius:4px">${api.esc(String(C.formateurs[0]).replace(/\s*\([^)]*\)\s*$/, ''))} (A)</span> <span style="background:${FONDH[1]};padding:1px 6px;border-radius:4px">${api.esc(String(C.formateurs[1]).replace(/\s*\([^)]*\)\s*$/, ''))} (B)</span> · ` : ''}Âge et années de service : modifiables, ils servent aux associations</span></div>
        <div class="table-wrap"><table class="list zebra"><thead><tr><th>Pionnier</th><th>Assemblée</th><th>Âge</th><th>Années de service</th>${ats.map(a => { const fi = formIdx(E, C, a), f = (C.formateurs || [])[fi]; return `<th colspan="${maxN[a]}" style="text-align:center;border-left:1px solid var(--line);${FONDH[fi] ? 'background:' + FONDH[fi] : ''}">Atelier ${a}${f ? `<div class="small" style="font-weight:400">${api.esc(String(f).replace(/\s*\([^)]*\)\s*$/, ''))}</div>` : ''}</th>`; }).join('')}<th style="border-left:1px solid var(--line)">P1</th><th>Total</th><th>Remarque</th><th>Lettres</th></tr>
          <tr><th></th><th></th><th></th><th></th>${ats.map(a => Array.from({length: maxN[a]}, (_, k) => `<th class="small" style="text-align:center;${k ? '' : 'border-left:1px solid var(--line);'}${FOND[formIdx(E, C, a)] ? 'background:' + FOND[formIdx(E, C, a)] : ''}">P${k + 1}</th>`).join('')).join('')}<th style="border-left:1px solid var(--line)"></th><th></th><th></th><th></th></tr></thead><tbody>
          ${P.map(p => { const x = c[p.id] || {}, tot = x.tot || 0, cible = places / (P.length || 1), loin = Math.abs(tot - cible) >= 1;
            return `<tr data-p="${p.id}"><td style="white-space:nowrap"><strong>${api.esc(X0.nomOf(p))}</strong> <span class="small muted">${X0.soeur(p) ? 'S' : 'F'}</span>${fonctionTxt(p).map(f => ` <span class="pill" style="${/^Ancien/.test(f) ? 'background:#e3ecf9;color:#1d4f91' : /^Assistant/.test(f) ? 'background:#e6f3ea;color:#1e6b25' : 'background:#f3ecfb;color:#5b2d91'}">${api.esc(f)}</span>`).join('')}</td><td class="small">${api.esc(p.asm || '')}</td>
              <td><input type="number" data-age min="10" max="110" value="${age(p) ?? ''}" style="width:62px" ${agePers(p) != null ? 'title="D’après la date de naissance de l’annuaire"' : ''}></td><td><input type="number" data-an min="0" max="80" step="0.5" value="${annees(p) ?? ''}" style="width:62px"></td>
              ${ats.map(a => Array.from({length: maxN[a]}, (_, k) => `<td style="text-align:center;${k ? '' : 'border-left:1px solid var(--line);'}${FOND[formIdx(E, C, a)] ? 'background:' + FOND[formIdx(E, C, a)] : ''}">${x[a + '_' + k] ? `<strong>${x[a + '_' + k]}</strong>` : '<span class="muted">0</span>'}</td>`).join('')).join('')}
              <td style="text-align:center;border-left:1px solid var(--line)">${x.t0 || 0}</td><td style="text-align:center"><span class="pill" style="${loin ? 'background:#fff4d6;color:#7a5600' : 'background:#e3f4e4;color:#1e6b25'}">${tot}</span></td>
              <td><input type="text" data-rq value="${api.esc(p.rq || '')}" placeholder="—" style="width:150px"></td>
              <td style="white-space:nowrap"><button class="btn" data-ppdf ${tot ? '' : 'disabled'} title="Ses lettres d’attribution dans un seul PDF (une page par démonstration)">PDF</button> <button class="btn" data-pmail ${tot ? '' : 'disabled'} title="Préparer le mail avec ses lettres (rien ne part sans vous)">✉</button></td></tr>`; }).join('')}
          </tbody></table></div></div>

      <div class="card stack"><strong>Lettres d’attribution</strong>
        <p class="small muted" style="margin:0">Chaque pionnier reçoit ses lettres dans un seul PDF, une page par démonstration (boutons PDF et ✉ du tableau ci-dessus) : jour et date de la classe, leçon, devoir, durée, cadre, instructions, puis les participants avec leur portable et leur mail. ${L.titre ? `Titre : « ${api.esc(L.titre)} ».` : ''}</p>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn" id="aLet">Modifier le texte de la lettre</button><button class="btn primary" id="aZip">Un PDF par pionnier (ZIP)</button><button class="btn" id="aUn">Tout dans un seul PDF (par pionnier)</button><button class="btn" id="aForm" title="Une page par formateur : ses ateliers avec les participants, sans les instructions ; puis le tableau des participations">Feuille des formateurs (PDF)</button></div></div>` : ''}` + repHtml(E, C) + rotHtml(E, C) + prgHtml(E, C);
  }

  function bind(el, E, st, draw) {
    const X0 = X(), C = E.classes.find(c => c.id === st.atC); if (!C) return;
    const A = attrib(E, C), save = () => api.save(), D = data(E);
    const busy = async (btn, f) => { const t = btn.textContent; btn.disabled = true; btn.textContent = '…'; await new Promise(r => setTimeout(r, 30)); try { await f(); } finally { btn.disabled = false; btn.textContent = t; } };
    api.$('#aC', el)?.addEventListener('change', e => { st.atC = e.target.value; draw(); });
    api.$('#aImp', el)?.addEventListener('click', async () => { if (await importer(E)) draw(); });
    api.$('#aConf', el)?.addEventListener('change', e => { D.confirmes = e.target.checked; save(); draw(); });
    api.$('#aAdd', el)?.addEventListener('click', async () => { if (await editDemo(E, null)) draw(); });
    api.$('#aComp', el)?.addEventListener('click', e => busy(e.target, () => { const n = attribuer(E, C, {garder: true}); save(); api.toast(n ? `${n} place${n > 1 ? 's' : ''} attribuée${n > 1 ? 's' : ''}.` : 'Toutes les places sont déjà attribuées.'); draw(); }));
    api.$('#aAuto', el)?.addEventListener('click', e => busy(e.target, async () => {
      const deja = Object.values(A.a).some(a => a.some(Boolean));
      if (deja && !await api.confirm('Tout attribuer', 'Refaire toutes les attributions de la classe ? Vos choix manuels et les confirmations seront remplacés. (« Compléter » garde vos choix.)', 'Tout refaire')) return;
      if (deja) A.ok = {};
      attribuer(E, C, {garder: false}); save(); api.toast('Attributions faites : vérifiez-les, chaque place reste modifiable.'); draw(); }));
    for (const s of api.$$('[data-form]', el)) s.addEventListener('change', e => { (D.form[C.id] ??= {})[s.dataset.form] = e.target.value === '' ? undefined : +e.target.value; save(); });
    for (const tr of api.$$('tr[data-d]', el)) {
      const d = D.prog.find(x => x.id === tr.dataset.d); if (!d) continue;
      for (const s of api.$$('select[data-slot]', tr)) s.addEventListener('change', e => { const arr = A.a[d.id] ??= []; const k = +s.dataset.slot; if (arr[k]) delete A.ok[d.id + ':' + arr[k]]; arr[k] = e.target.value; arr.length = Math.max(arr.length, d.n); save(); draw(); });
      for (const b of api.$$('[data-ok]', tr)) b.addEventListener('change', e => { if (e.target.checked) A.ok[d.id + ':' + b.dataset.ok] = true; else delete A.ok[d.id + ':' + b.dataset.ok]; save(); });
      for (const b of api.$$('[data-rempl]', tr)) b.addEventListener('click', () => {
        const k = +b.dataset.rempl, arr = A.a[d.id], avant = arr[k]; delete A.ok[d.id + ':' + avant];
        // autre candidat que l'actuel : on l'exclut le temps du calcul
        const sauf = E.eleves.find(p => p.id === avant), ex = sauf?.exclu; if (sauf) sauf.exclu = true;
        try { attribuer(E, C, {seule: {d: d.id, k}}); } finally { if (sauf) { if (ex) sauf.exclu = ex; else delete sauf.exclu; } }
        save(); const p = E.eleves.find(x => x.id === arr[k]); api.toast(p && arr[k] !== avant ? `Proposé : ${X0.nomOf(p)}` : 'Personne d’autre ne convient mieux.'); draw(); });
      api.$('[data-ed]', tr)?.addEventListener('click', async () => { if (await editDemo(E, d)) draw(); });
      api.$('[data-pdf]', tr)?.addEventListener('click', e => busy(e.target, async () => api.download(nomLettre(E, C, d), new Blob([await lettrePdf(E, C, d)], {type: 'application/pdf'}))));
    }
    for (const tr of api.$$('tr[data-p]', el)) {
      const p = E.eleves.find(x => x.id === tr.dataset.p); if (!p) continue;
      api.$('[data-age]', tr)?.addEventListener('change', e => { const v = e.target.value; if (v === '') delete p.age; else p.age = +v; save(); });
      api.$('[data-an]', tr)?.addEventListener('change', e => { const v = e.target.value; if (v === '') delete p.annees; else p.annees = +v; save(); });
      api.$('[data-ppdf]', tr)?.addEventListener('click', e => busy(e.target, async () => api.download(nomPionnier(E, C, p), new Blob([await pionnierPdf(E, C, p)], {type: 'application/pdf'}))));
      api.$('[data-pmail]', tr)?.addEventListener('click', () => envoyer(E, C, p));
      api.$('[data-rq]', tr)?.addEventListener('change', e => { p.rq = e.target.value.trim(); if (!p.rq) delete p.rq; save(); });
    }
    api.$('#aLet', el)?.addEventListener('click', async () => { if (await editLettre(E)) draw(); });
    const avecP = () => participants(E, C).filter(p => demosDe(E, C, p).length);
    api.$('#aZip', el)?.addEventListener('click', e => busy(e.target, async () => {
      const ps = avecP(); if (!ps.length) return api.toast('Aucune démonstration attribuée.', 'error');
      const files = []; for (const p of ps) files.push({name: nomPionnier(E, C, p), bytes: new Uint8Array(await pionnierPdf(E, C, p))});
      api.download(App.pdf.fileName(`ESP ${E.annee || ''} - ${X0.libC(C)} - lettres des ateliers`) + '.zip', App.files.zip(files));
    }));
    api.$('#aUn', el)?.addEventListener('click', e => busy(e.target, async () => {
      const ps = avecP(); if (!ps.length) return api.toast('Aucune démonstration attribuée.', 'error');
      let doc = null; for (const p of ps) doc = await lettreDoc(E, C, demosDe(E, C, p), doc);
      api.download(App.pdf.fileName(`ESP ${E.annee || ''} - ${X0.libC(C)} - lettres des ateliers`) + '.pdf', new Blob([await doc.save()], {type: 'application/pdf'}));
    }));
    api.$('#aForm', el)?.addEventListener('click', e => busy(e.target, async () => api.download(App.pdf.fileName(`ESP ${E.annee || ''} - ${X0.libC(C)} - ateliers (formateurs)`) + '.pdf', new Blob([await formateursPdf(E, C)], {type: 'application/pdf'}))));
    rotBind(el, E, C, draw, busy); repBind(el, E, C, draw, busy); prgBind(el, E, C, draw, busy);
  }

  return {view, bind, repPdf, prgDocx, prgProposer, rotNettoyage, rotMicros, rotCompte, rotPdf, importer, attribuer, alertes, compteurs, participants, dateAt, lettrePdf, lettreDoc, formateursPdf, prog, data, regle, couple, nombre};
})();
