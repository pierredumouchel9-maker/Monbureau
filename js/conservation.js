/* Mon Bureau — conservation des données personnelles.
   Règles appliquées (règles de protection des données des Témoins de Jéhovah, France) :
   - fiches des proclamateurs : l'année de service en cours et la précédente ;
   - proclamateurs inactifs : seulement leur dernière année de service active ;
   - personnes qui ne sont plus Témoins de Jéhovah : rien n'est conservé ;
   - activités (écoles, réunions, assemblées) : le temps nécessaire, ici jusqu'à la fin de l'année de service précédente.
   Les chiffres par assemblée (totaux, pourcentages, territoires) restent : ils ne désignent personne.
   Rien n'est effacé sans que la liste ait été montrée et validée. */
'use strict';
(() => {
  const iso = d => d.toISOString().slice(0, 10);
  // une année de service va de septembre à août ; on garde l'année en cours et la précédente
  const debutAS = (d = new Date()) => (d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1);
  const limite = (d = new Date()) => `${debutAS(d) - 1}-09-01`;
  const asDe = date => { const [y, m] = date.split('-').map(Number); return m >= 9 ? y : y - 1; };   // année de service d'une date
  const libAS = y => `${y}-${y + 1}`;

  // dernière date (aaaa-mm-jj) trouvée dans un objet : date d'une école, d'une réunion, d'une assemblée…
  const IGNORE = new Set(['imported', 'cree', 'exportedAt', 'updatedAt', 'createdAt', 'limite', 'envoye', 'envoyeLe']);
  function derniereDate(o, prof = 0) {
    let max = '';
    if (!o || prof > 6) return max;
    if (typeof o === 'string') { const m = /^(\d{4}-\d{2}-\d{2})/.exec(o); return m ? m[1] : ''; }
    if (Array.isArray(o)) { for (const x of o) { const d = derniereDate(x, prof + 1); if (d > max) max = d; } return max; }
    if (typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (IGNORE.has(k)) continue; const d = derniereDate(v, prof + 1); if (d > max) max = d; }
    return max;
  }
  // documents joints cités dans un objet (identifiants présents dans l'index des documents)
  function docsDe(o, docs, acc = new Set(), prof = 0) {
    if (!o || prof > 8) return acc;
    if (typeof o === 'string') { if (docs[o]) acc.add(o); return acc; }
    if (Array.isArray(o)) { for (const x of o) docsDe(x, docs, acc, prof + 1); return acc; }
    if (typeof o === 'object') for (const v of Object.values(o)) docsDe(v, docs, acc, prof + 1);
    return acc;
  }

  const EVENEMENTS = [
    {mod: 'emr', cle: 'ecoles', nom: E => `École du ministère du Royaume ${E.annee || ''}`.trim()},
    {mod: 'esp', cle: 'ecoles', nom: E => `École des pionniers ${E.annee || ''}`.trim()},
    {mod: 'reunionpp', cle: 'reunions', nom: R => `Réunion des pionniers${R.theme ? ' « ' + R.theme + ' »' : ''}`},
    {mod: 'ac', cle: 'assemblees', nom: A => `Assemblée de circonscription${A.theme ? ' « ' + A.theme + ' »' : ''}`}
  ];

  // Ce qui peut être effacé aujourd'hui, par catégorie
  function plan(now = new Date()) {
    const api = App.api, d = api.data, M = d.modules || {}, lim = limite(now), out = [];
    const C = M.circonscription || {}, cycles = (C.cycles || []).slice(), per = c => App.circo?.cyclePeriode?.(c);
    // 1. cycles terminés avant la limite : suivi des proclamateurs, mouvements de liste et remarques
    const vieux = cycles.filter(c => { const p = per(c); return p && p[1] < lim; });
    const nbSuivi = vieux.reduce((t, c) => t + Object.keys(C.suivi?.[c.id] || {}).length, 0), nbMv = vieux.reduce((t, c) => t + (c.mouvements || []).length, 0);
    if (vieux.length && (nbSuivi || nbMv || vieux.some(c => Object.keys(c.notes || {}).length)))
      out.push({id: 'cycles', titre: `Suivi des proclamateurs des cycles ${vieux.map(c => c.code).join(', ')}`, detail: `${nbSuivi} ligne(s) de suivi, ${nbMv} mouvement(s) de liste et les remarques. Les chiffres par assemblée du tableau de bord restent.`, cycles: vieux.map(c => c.id)});
    // 2. proclamateurs inactifs : seulement la dernière année de service active
    const tri = cycles.filter(c => per(c)).sort((a, b) => per(a)[0].localeCompare(per(b)[0]));
    const dernier = tri.at(-1), inactifs = [];
    if (dernier) for (const p of d.persons) {
      const e = C.suivi?.[dernier.id]?.[p.id]; if (e?.statut !== 'IN') continue;
      const actif = [...tri].reverse().find(c => { const x = C.suivi?.[c.id]?.[p.id]; return x && x.statut !== 'IN'; }); if (!actif) continue;
      const y = asDe(per(actif)[0]), avant = tri.filter(c => asDe(per(c)[0]) < y && C.suivi?.[c.id]?.[p.id] && !vieux.includes(c));
      if (avant.length) inactifs.push({p, cycles: avant.map(c => c.id), y});
    }
    if (inactifs.length) out.push({id: 'inactifs', titre: `Proclamateurs inactifs : historique avant leur dernière année active`, detail: inactifs.map(x => `${x.p.prenom || ''} ${x.p.nom || ''} (garde ${libAS(x.y)})`.trim()).join(', '), inactifs: inactifs.map(x => ({pid: x.p.id, cycles: x.cycles}))});
    // 3. baptêmes anciens : les noms des baptisés (le nombre par assemblée reste)
    const bapt = (C.baptemes || []).filter(a => a.date && a.date < lim && (a.baptises || []).some(x => x.nom || x.prenom || x.pid));
    if (bapt.length) out.push({id: 'baptemes', titre: `Noms des baptisés avant le ${new Date(lim + 'T12:00').toLocaleDateString('fr-FR')}`, detail: `${bapt.reduce((t, a) => t + (a.baptises || []).length, 0)} baptisé(s) dans ${bapt.length} assemblée(s) de circonscription. Le nombre de baptêmes par assemblée reste.`, ids: bapt.map(a => a.id)});
    // 4. écoles, réunions et assemblées terminées avant la limite
    for (const ev of EVENEMENTS) {
      const L = (M[ev.mod]?.[ev.cle] || []).filter(x => { const dd = derniereDate(x); return dd && dd < lim; });
      if (L.length) out.push({id: 'ev-' + ev.mod, titre: L.map(ev.nom).join(' · '), detail: 'Participants, attributions, lettres et documents joints.', mod: ev.mod, cle: ev.cle, ids: L.map(x => x.id)});
    }
    return {limite: lim, garde: `${libAS(debutAS(now) - 1)} et ${libAS(debutAS(now))}`, items: out};
  }

  async function appliquer(items) {
    const api = App.api, d = api.data, M = d.modules || {}, C = M.circonscription || {}; let n = 0;
    for (const it of items) {
      if (it.id === 'cycles') for (const c of (C.cycles || []).filter(c => it.cycles.includes(c.id))) {
        if (C.suivi) delete C.suivi[c.id]; c.mouvements = []; c.notes = {}; n++;
      }
      if (it.id === 'inactifs') for (const x of it.inactifs) for (const cid of x.cycles) { if (C.suivi?.[cid]) { delete C.suivi[cid][x.pid]; n++; } }
      if (it.id === 'baptemes') for (const a of (C.baptemes || []).filter(a => it.ids.includes(a.id))) { a.baptises = (a.baptises || []).map(x => ({asm: x.asm || '', sexe: x.sexe || ''})); n++; }
      if (it.mod) {
        const L = M[it.mod]?.[it.cle] || [], suppr = L.filter(x => it.ids.includes(x.id));
        for (const x of suppr) for (const id of docsDe(x, d.docs || {})) await api.docs.remove(id);
        M[it.mod][it.cle] = L.filter(x => !it.ids.includes(x.id)); n += suppr.length;
      }
    }
    (d.settings ??= {}).conservationLe = iso(new Date());
    api.save(); return n;
  }

  // Personne qui n'est plus Témoin de Jéhovah : on n'en garde rien
  function traces(p) {
    const api = App.api, d = api.data, M = d.modules || {}, N = s => api.norm(s || '').replace(/[\s'’-]+/g, ' ').trim();
    const memeNom = o => o && typeof o === 'object' && !Array.isArray(o) && o.nom && N(o.nom) === N(p.nom) && N(o.prenom) === N(p.prenom) && (!o.asm || !p.assemblee || N(o.asm) === N(p.assemblee));
    const out = [];
    const visit = (o, chemin, prof = 0) => {
      if (!o || typeof o !== 'object' || prof > 9) return;
      if (Array.isArray(o)) { o.forEach((x, i) => visit(x, chemin, prof + 1)); return; }
      if (o.pid === p.id || memeNom(o)) out.push({o, chemin});
      for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') visit(v, chemin, prof + 1);
    };
    for (const [mod, v] of Object.entries(M)) visit(v, mod);
    return out;
  }
  async function oublier(p) {
    const api = App.api, d = api.data, C = d.modules?.circonscription;
    if (C?.suivi) for (const cid of Object.keys(C.suivi)) delete C.suivi[cid][p.id];
    for (const {o} of traces(p)) {
      delete o.pid; delete o.prev;
      for (const k of ['nom', 'prenom', 'tel', 'mail', 'email', 'adresse', 'naissance']) if (k in o) o[k] = '';
    }
    for (const [k, v] of Object.entries(d.modules || {})) if (v && typeof v === 'object') for (const kk of Object.keys(v)) {   // listes d'identifiants (rôles, sélections…)
      if (Array.isArray(v[kk]) && v[kk].includes(p.id)) v[kk] = v[kk].filter(x => x !== p.id);
    }
    d.persons = d.persons.filter(x => x.id !== p.id);
    try { await api.photos.set(p.id, null); } catch (e) { console.warn(e); }
    api.save();
  }

  // Carte des Paramètres
  function carte(el) {
    const api = App.api, s = api.data.settings || {};
    const P = plan();
    el.innerHTML = `<strong>Conservation des données</strong>
      <p class="small muted" style="margin:0">Selon les règles de protection des données des Témoins de Jéhovah (France), on garde les fiches des proclamateurs de l’année de service en cours et de la précédente (${P.garde}). Pour un proclamateur inactif, on garde seulement sa dernière année active. Pour une personne qui n’est plus Témoin de Jéhovah, on ne garde rien : utilisez le bouton « N’est plus Témoin de Jéhovah » de sa fiche dans l’annuaire. Les chiffres par assemblée, qui ne désignent personne, restent.</p>
      <div class="row small" style="gap:10px;flex-wrap:wrap;align-items:center"><span>${P.items.length ? `<strong style="color:#b35c00">${P.items.length} élément${P.items.length > 1 ? 's' : ''} à effacer</strong>` : '<span style="color:#1e6b2c">Rien à effacer pour le moment.</span>'}${s.conservationLe ? ` · dernier nettoyage le ${new Date(s.conservationLe + 'T12:00').toLocaleDateString('fr-FR')}` : ''}</span>
        ${P.items.length ? '<button class="btn" id="cvVoir">Voir et effacer…</button>' : ''}</div>`;
    const b = el.querySelector('#cvVoir'); if (b) b.onclick = async () => { if (await revue()) carte(el); };
  }
  async function revue() {
    const api = App.api, P = plan(); if (!P.items.length) { api.toast('Rien à effacer.'); return false; }
    const r = await api.modal({title: 'Conservation des données', wide: true, body: `<p class="small muted" style="margin-top:0">On garde ${P.garde}. Voici ce qui est plus ancien. Décochez ce que vous voulez garder encore. Pensez à faire une sauvegarde avant : l’effacement est définitif.</p>
      <div class="stack">${P.items.map((it, i) => `<label class="row" style="align-items:flex-start;gap:8px"><input type="checkbox" data-i="${i}" checked style="margin-top:4px"><span><strong>${api.esc(it.titre)}</strong><br><span class="small muted">${api.esc(it.detail)}</span></span></label>`).join('')}</div>`,
      actions: [{label: 'Annuler', value: null}, {label: 'Effacer', kind: 'danger', onClick: b => P.items.filter((_, i) => b.querySelector(`[data-i="${i}"]`).checked)}]});
    if (!r || !r.length) return false;
    const n = await appliquer(r); api.toast(`Données anciennes effacées (${n}).`); return true;
  }

  App.conservation = {plan, appliquer, oublier, traces, carte, revue, limite};
})();
