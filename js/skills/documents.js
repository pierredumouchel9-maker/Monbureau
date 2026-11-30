'use strict';
/* Classeurs de documents : formations (département du Service…), dossiers personnels.
   Chaque document est chiffré dans l'application (api.docs) et rangé dans un classeur et une catégorie.
   Les classeurs ne dépendent pas de la circonscription : ils restent visibles après un changement de circonscription. */
App.registerSkill({
  id: 'documents', name: 'Classeurs', icon: '🗂️', group: 'metier', order: 16, version: '1.0',
  description: 'Vos documents rangés par classeur et par catégorie : lettres d’information, programmes, plannings…',
  mount(el, api) {
    const D = api.moduleData('documents', {classeurs: []}), st = App.docState ??= {id: null, q: ''};
    const draw = () => this.mount(el, api), save = () => api.save();
    const MODELES = {
      formation: {nom: 'Formation au département du Service', cats: ['Lettres d’information', 'Programme', 'Plannings', 'Notes et documents de cours', 'Autres']},
      vide: {nom: '', cats: ['Documents']}};
    const docsOf = C => api.docs.list({module: 'documents', classeur: C.id});
    const fmtSize = n => n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`;
    const icon = d => /pdf/.test(d.type) ? '📕' : /image/.test(d.type) ? '🖼️' : /word|docx?$/.test(d.type + d.name) ? '📘' : /sheet|excel|xlsx?$|csv/.test(d.type + d.name) ? '📗' : /presentation|pptx?$/.test(d.type + d.name) ? '📙' : '📄';
    const frDate = iso => iso ? new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', year: 'numeric'}) : '';
    const head = `<div class="page-head"><div><h1>🗂️ Classeurs</h1><p>Vos documents rangés par classeur et par catégorie, chiffrés dans l’application.</p></div></div>`;

    const newClasseur = async () => {
      const r = await api.modal({title: 'Nouveau classeur', body: `<div class="stack" style="gap:10px">
        <label class="field"><span>Modèle</span><select id="cM"><option value="formation">Formation au département du Service (lettres, programme, plannings…)</option><option value="vide">Classeur vide</option></select></label>
        <label class="field"><span>Nom du classeur</span><input id="cN" value="${api.esc(MODELES.formation.nom)}"></label>
        <label class="field"><span>Description (facultatif)</span><input id="cD" placeholder="ex. dates, lieu, remarques"></label></div>`,
        actions: [{label: 'Annuler', value: null}, {label: 'Créer', kind: 'primary', onClick: b => {
          const nom = api.$('#cN', b).value.trim(); if (!nom) { api.toast('Donnez un nom au classeur', 'error'); return false; }
          return {nom, description: api.$('#cD', b).value.trim(), cats: [...MODELES[api.$('#cM', b).value].cats]}; }}],
        onMount: b => api.$('#cM', b).addEventListener('change', e => { const n = api.$('#cN', b); if (!n.value || Object.values(MODELES).some(m => m.nom === n.value)) n.value = MODELES[e.target.value].nom; })});
      if (!r) return;
      const C = {id: api.uid(), ...r, cree: new Date().toISOString()}; D.classeurs.push(C); st.id = C.id; save(); draw();
    };
    const ouvrir = async (d, telecharger) => {
      const win = !telecharger && /pdf|image|text/.test(d.type) ? window.open('about:blank', '_blank') : null;
      const b = await api.docs.blob(d.id);
      if (!b) { win?.close(); return api.toast('Document pas encore reçu sur cet appareil : synchronisez puis réessayez.', 'error'); }
      if (win) win.location = URL.createObjectURL(b); else api.download(d.name, b);
    };
    const ajouter = async (C, files, cat) => {
      if (!files.length) return;
      if (!cat) cat = await api.modal({title: `Ajouter ${files.length} document${files.length > 1 ? 's' : ''}`, body: `<label class="field"><span>Catégorie</span><select id="aC">${C.cats.map(c => `<option>${api.esc(c)}</option>`).join('')}</select></label>
        <p class="small muted">${files.map(f => api.esc(f.name)).join('<br>')}</p>`, actions: [{label: 'Annuler', value: null}, {label: 'Ajouter', kind: 'primary', onClick: b => api.$('#aC', b).value}]});
      if (!cat) return;
      let n = 0;
      for (const f of files) { try { const file = new File([await f.arrayBuffer()], f.name, {type: f.type}); await api.docs.add(file, {module: 'documents', classeur: C.id, categorie: cat, titre: f.name.replace(/\.[^.]+$/, ''), docDate: f.lastModified ? new Date(f.lastModified).toISOString().slice(0, 10) : ''}); n++; }
        catch (e) { api.toast(`« ${f.name} » illisible : ${e.message}`, 'error'); } }
      save(); draw(); if (n) api.toast(`${n} document${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} dans « ${cat} »`);
    };
    const pickMany = () => new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.style.display = 'none'; document.body.appendChild(i);
      i.addEventListener('change', async () => { const out = []; for (const f of i.files) { try { out.push(new File([await f.arrayBuffer()], f.name, {type: f.type, lastModified: f.lastModified})); } catch (e) { api.toast(`« ${f.name} » illisible : téléchargez-le d’abord sur l’appareil.`, 'error'); } } res(out); setTimeout(() => i.remove(), 0); });
      i.addEventListener('cancel', () => { res([]); i.remove(); }); i.click(); });

    const C = D.classeurs.find(c => c.id === st.id);
    // ---------- Liste des classeurs ----------
    if (!C) {
      el.innerHTML = `${head}
        <div class="row" style="margin-bottom:12px"><button class="btn primary" id="dNew">+ Nouveau classeur</button></div>
        ${D.classeurs.length ? `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">
          ${D.classeurs.map(c => { const L = docsOf(c); return `<button class="card" data-open="${c.id}" style="text-align:left;cursor:pointer;border:1px solid var(--line)">
            <div style="font-size:1.6rem">🗂️</div><strong style="font-size:1.05rem">${api.esc(c.nom)}</strong>
            ${c.description ? `<div class="small muted">${api.esc(c.description)}</div>` : ''}
            <div class="small muted" style="margin-top:6px">${L.length} document${L.length > 1 ? 's' : ''} · ${c.cats.length} catégorie${c.cats.length > 1 ? 's' : ''}</div></button>`; }).join('')}</div>`
          : `<div class="notice">Aucun classeur. Créez par exemple « Formation au département du Service » : il est prêt avec les catégories Lettres d’information, Programme, Plannings, Notes et documents de cours.</div>`}`;
      api.$('#dNew', el).onclick = newClasseur;
      el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { st.id = b.dataset.open; st.q = ''; draw(); });
      return;
    }
    // ---------- Un classeur ----------
    const L = docsOf(C), q = api.norm(st.q || '');
    const vis = L.filter(d => !q || api.norm(`${d.titre} ${d.name} ${d.note || ''} ${d.categorie}`).includes(q));
    const orphelins = vis.filter(d => !C.cats.includes(d.categorie));
    const row = d => `<tr data-d="${d.id}"><td style="font-size:1.2rem;width:30px">${icon(d)}</td>
      <td><input type="text" data-t value="${api.esc(d.titre || d.name)}" style="font-weight:600;min-width:220px">
        <div class="small muted">${api.esc(d.name)} · ${fmtSize(d.size || 0)} · ajouté le ${frDate(d.date)}</div>
        <input type="text" data-n value="${api.esc(d.note || '')}" placeholder="Remarque (facultatif)" class="small" style="margin-top:3px;min-width:220px"></td>
      <td><input type="date" data-dd value="${d.docDate || ''}" title="Date du document" style="width:auto"></td>
      <td><select data-c style="width:auto">${[...new Set([...C.cats, d.categorie])].map(c => `<option ${c === d.categorie ? 'selected' : ''}>${api.esc(c)}</option>`).join('')}</select></td>
      <td style="white-space:nowrap"><button class="btn" data-o>Ouvrir</button> <button class="btn ghost" data-dl title="Télécharger">⬇</button> <button class="btn ghost" data-x title="Supprimer">🗑</button></td></tr>`;
    const section = (cat, docs) => `<div class="card" data-cat="${api.esc(cat)}" style="margin-bottom:12px">
      <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:6px"><strong>${api.esc(cat)} <span class="pill">${docs.length}</span></strong>
        <div class="row" style="gap:6px"><button class="btn" data-add>+ Ajouter ici</button>${C.cats.includes(cat) ? `<button class="btn ghost" data-ren title="Renommer la catégorie">✎</button>${docs.length ? '' : '<button class="btn ghost" data-cdel title="Supprimer la catégorie (vide)">🗑</button>'}` : ''}</div></div>
      ${docs.length ? `<div class="table-wrap"><table class="list"><tbody>${docs.sort((a, b) => (b.docDate || b.date).localeCompare(a.docDate || a.date)).map(row).join('')}</tbody></table></div>` : '<p class="small muted" style="margin:6px 0 0">Aucun document. Glissez des fichiers ici ou cliquez sur « + Ajouter ici ».</p>'}</div>`;
    el.innerHTML = `${head}
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center">
        <button class="btn" id="dBack">← Tous les classeurs</button><strong style="font-size:1.15rem">🗂️ ${api.esc(C.nom)}</strong>
        <span style="flex:1"></span><input type="search" id="dQ" value="${api.esc(st.q || '')}" placeholder="Rechercher un document…" style="max-width:240px">
        <button class="btn primary" id="dAdd">+ Ajouter des documents</button><button class="btn" id="dCat">+ Catégorie</button><button class="btn ghost" id="dEdit" title="Renommer ou supprimer le classeur">⚙</button></div>
      ${C.description ? `<p class="small muted" style="margin:-4px 0 12px">${api.esc(C.description)}</p>` : ''}
      <div id="dDrop" class="small muted" style="border:2px dashed var(--line);border-radius:10px;padding:10px;text-align:center;margin-bottom:12px">Glissez-déposez des fichiers ici (PDF, Word, Excel, images…) — ils sont chiffrés dans l’application</div>
      ${C.cats.map(c => section(c, vis.filter(d => d.categorie === c))).join('')}
      ${orphelins.length ? section('Sans catégorie', orphelins) : ''}
      <p class="small muted">${L.length} document${L.length > 1 ? 's' : ''} dans ce classeur. Les classeurs ne dépendent pas de la circonscription.</p>`;
    api.$('#dBack', el).onclick = () => { st.id = null; draw(); };
    const qi = api.$('#dQ', el); qi.oninput = () => { st.q = qi.value; const pos = qi.selectionStart; draw(); const n = api.$('#dQ', el); n.focus(); n.setSelectionRange(pos, pos); };
    api.$('#dAdd', el).onclick = async () => ajouter(C, await pickMany());
    api.$('#dCat', el).onclick = async () => { const n = await api.modal({title: 'Nouvelle catégorie', body: '<label class="field"><span>Nom</span><input id="nC"></label>', actions: [{label: 'Annuler', value: null}, {label: 'Ajouter', kind: 'primary', onClick: b => api.$('#nC', b).value.trim() || false}]});
      if (n && !C.cats.includes(n)) { C.cats.push(n); save(); draw(); } };
    api.$('#dEdit', el).onclick = async () => {
      const r = await api.modal({title: 'Classeur', body: `<div class="stack" style="gap:10px"><label class="field"><span>Nom</span><input id="eN" value="${api.esc(C.nom)}"></label><label class="field"><span>Description</span><input id="eD" value="${api.esc(C.description || '')}"></label></div>`,
        actions: [{label: 'Supprimer le classeur', value: 'del'}, {label: 'Annuler', value: null}, {label: 'Enregistrer', kind: 'primary', onClick: b => ({nom: api.$('#eN', b).value.trim() || C.nom, description: api.$('#eD', b).value.trim()})}]});
      if (r === 'del') { if (!await api.confirm('Supprimer le classeur', `Supprimer « ${C.nom} » et ses ${L.length} document(s) ? C’est définitif.`, 'Supprimer', true)) return;
        for (const d of L) await api.docs.remove(d.id); D.classeurs.splice(D.classeurs.indexOf(C), 1); st.id = null; save(); draw(); return; }
      if (r) { Object.assign(C, r); save(); draw(); } };
    // glisser-déposer (zone et sections)
    const dropOn = (zone, cat) => { zone.addEventListener('dragover', e => { e.preventDefault(); zone.style.background = '#eef4fb'; });
      zone.addEventListener('dragleave', () => { zone.style.background = ''; });
      zone.addEventListener('drop', e => { e.preventDefault(); zone.style.background = ''; ajouter(C, [...e.dataTransfer.files], cat); }); };
    dropOn(api.$('#dDrop', el), null);
    for (const sec of el.querySelectorAll('[data-cat]')) {
      const cat = sec.dataset.cat; dropOn(sec, C.cats.includes(cat) ? cat : null);
      api.$('[data-add]', sec).onclick = async () => ajouter(C, await pickMany(), C.cats.includes(cat) ? cat : null);
      const ren = api.$('[data-ren]', sec); if (ren) ren.onclick = async () => {
        const n = await api.modal({title: 'Renommer la catégorie', body: `<label class="field"><span>Nom</span><input id="rC" value="${api.esc(cat)}"></label>`, actions: [{label: 'Annuler', value: null}, {label: 'Renommer', kind: 'primary', onClick: b => api.$('#rC', b).value.trim() || false}]});
        if (!n || n === cat) return; C.cats[C.cats.indexOf(cat)] = n; for (const d of L) if (d.categorie === cat) api.data.docs[d.id].categorie = n; save(); draw(); };
      const cdel = api.$('[data-cdel]', sec); if (cdel) cdel.onclick = () => { C.cats.splice(C.cats.indexOf(cat), 1); save(); draw(); };
    }
    for (const tr of el.querySelectorAll('[data-d]')) {
      const d = L.find(x => x.id === tr.dataset.d), meta = api.data.docs[d.id];
      api.$('[data-t]', tr).onchange = e => { meta.titre = e.target.value.trim() || d.name; save(); };
      api.$('[data-n]', tr).onchange = e => { meta.note = e.target.value.trim(); save(); };
      api.$('[data-dd]', tr).onchange = e => { meta.docDate = e.target.value; save(); draw(); };
      api.$('[data-c]', tr).onchange = e => { meta.categorie = e.target.value; save(); draw(); };
      api.$('[data-o]', tr).onclick = () => ouvrir(d, false);
      api.$('[data-dl]', tr).onclick = () => ouvrir(d, true);
      api.$('[data-x]', tr).onclick = async () => { if (!await api.confirm('Supprimer', `Supprimer « ${d.titre || d.name} » ?`, 'Supprimer', true)) return; await api.docs.remove(d.id); draw(); };
    }
  }
});
