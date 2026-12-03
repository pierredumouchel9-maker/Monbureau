'use strict';
/* Préparation d'un mail avec pièce jointe : rien ne part sans l'utilisateur.
   « Partager » ouvre Mail/Gmail avec le PDF joint (adresses copiées dans le presse-papiers) ;
   « Ouvrir la messagerie » prépare le mail adressé et télécharge le PDF à joindre. */
App.mailer = (() => {
  const api = App.api;
  const KEY = ['CCA', 'Secrétaire', 'Resp. Prédication'];
  /* ----- Messages retenus comme modèles : un message modifié avant l'envoi devient le modèle de ce type de mail.
     Les parties qui changent d'un envoi à l'autre (assemblée, dates, prénom, liste des devoirs, signature…) sont
     repérées par leur valeur et remplacées par un champ ; le reste du texte est gardé tel que l'utilisateur l'a écrit. ----- */
  const modeles = () => (api.data.settings.mailModeles ??= {});
  const versModele = (t, vars) => { let x = String(t || ''); for (const [k, v] of Object.entries(vars || {}).filter(([, v]) => v && String(v).length >= 2).sort((a, b) => String(b[1]).length - String(a[1]).length)) x = x.split(String(v)).join(`{{${k}}}`); return x; };
  const depuisModele = (t, vars) => String(t || '').replace(/\{\{(\w+)\}\}/g, (m, k) => vars?.[k] ?? '');
  // message à proposer : le modèle retenu s'il existe, sinon le message d'origine
  function appliquer(kind, subj, body, vars) {
    const M = kind && modeles()[kind]; if (!M) return {subj, body, retenu: false};
    return {subj: M.subj != null ? depuisModele(M.subj, vars) : subj, body: M.body != null ? depuisModele(M.body, vars) : body, retenu: true};
  }
  // au moment d'envoyer : si le message a été modifié, il devient le modèle (revenir au message d'origine efface le modèle)
  function retenir(kind, subj, body, vars, origine) {
    if (!kind) return;
    const ts = versModele(subj, vars), tb = versModele(body, vars), os = versModele(origine?.subj, vars), ob = versModele(origine?.body, vars), M = modeles();
    if (ts === os && tb === ob) { if (M[kind]) { delete M[kind]; api.save(); } return; }
    if (M[kind]?.subj === ts && M[kind]?.body === tb) return;
    M[kind] = {subj: ts, body: tb, le: new Date().toISOString()}; api.save();
    api.toast('Message retenu : il servira de modèle pour les prochains mails de ce type.');
  }
  // bouton « Message d'origine » pour les fenêtres d'envoi (champs #mSubj et #mBody)
  const actionOrigine = (kind, origine) => ({label: 'Message d’origine', onClick: el => { const s1 = api.$('#mSubj', el), b1 = api.$('#mBody', el); if (s1) s1.value = origine.subj; if (b1) b1.value = origine.body;
    if (modeles()[kind]) { delete modeles()[kind]; api.save(); } api.toast('Message d’origine remis'); return false; }});
  const noteRetenu = r => r?.retenu ? '<p class="small muted" style="margin:4px 0 0">✎ Message repris de votre dernière modification (modèle retenu).</p>' : '';

  // asm : assemblée ; defaults : responsabilités cochées par défaut ; modele : {kind, vars} pour retenir le message modifié
  async function open({asm, blob, fileName, subject, body, defaults = ['CCA'], modele}) {
    const origine = {subj: subject, body}, ap = appliquer(modele?.kind, subject, body, modele?.vars); subject = ap.subj; body = ap.body;
    const ck = s => api.norm(s).replace(/\bst\b/g, 'saint').replace(/[^a-z0-9]/g, '');
    const fn = p => `${p.prenom || ''} ${(p.nom || '').toUpperCase()}`.trim();
    const rank = p => { const i = KEY.findIndex(r => (p.resp || []).includes(r)); return i < 0 ? 9 : i; };
    const cand = api.data.persons.filter(p => p.email && ck(p.assemblee || '') === ck(asm || '') && (rank(p) < 9 || p.fonction === 'Ancien'))
      .sort((a, b) => rank(a) - rank(b) || String(a.nom).localeCompare(String(b.nom), 'fr'));
    const file = new File([blob], fileName, {type: blob.type || 'application/pdf'});
    const canShare = !!(navigator.canShare && navigator.canShare({files: [file]}));
    const html = `<p class="small muted" style="margin-top:0">📕 <strong>${api.esc(fileName)}</strong></p>
      <div class="small" style="margin-bottom:4px"><strong>Destinataires</strong> (adresses de l’annuaire)</div>
      ${cand.length ? `<div style="max-height:180px;overflow:auto;border:1px solid var(--line,#e2e4e8);border-radius:6px;padding:4px 8px">${cand.map(p => `<label class="row small" style="gap:6px;padding:2px 0"><input type="checkbox" data-to="${api.esc(p.email)}" ${(p.resp || []).some(r => defaults.includes(r)) ? 'checked' : ''}> ${api.esc(fn(p))} <span class="muted">${api.esc((p.resp || []).filter(r => KEY.includes(r)).join(', ') || p.fonction || '')} · ${api.esc(p.email)}</span></label>`).join('')}</div>`
        : `<p class="small muted">Aucun ancien de ${api.esc(asm || '')} n’a d’adresse mail dans l’annuaire.</p>`}
      <label class="field" style="margin-top:8px"><span>Autres adresses (séparées par des virgules)</span><input type="text" id="mOther"></label>
      <label class="field"><span>Objet</span><input type="text" id="mSubj" value="${api.esc(subject)}"></label>
      <label class="field"><span>Message</span><textarea id="mBody" rows="6">${api.esc(body)}</textarea></label>${noteRetenu(ap)}
      <p class="small muted" style="margin:6px 0 0">${canShare ? '« Partager avec la pièce jointe » ouvre Mail ou Gmail avec le PDF joint ; les adresses sont copiées : collez-les dans « À ». ' : ''}« ${libelle()} » prépare le mail et télécharge le PDF : joignez-le avant d’envoyer.</p>`;
    const read = el => ({to: [...api.$$('input[data-to]:checked', el).map(i => i.dataset.to), ...api.$('#mOther', el).value.split(/[,;\s]+/).filter(x => /@/.test(x))],
      subj: api.$('#mSubj', el).value, body: api.$('#mBody', el).value});
    return api.modal({title: 'Envoyer par mail', body: html, wide: true, actions: [
      {label: 'Annuler', value: null},
      ...(modele?.kind ? [actionOrigine(modele.kind, origine)] : []),
      {label: libelle(), onClick: el => { const m = read(el); retenir(modele?.kind, m.subj, m.body, modele?.vars, origine); return envoyer({to: m.to, subj: m.subj, body: m.body, blob, fileName}); }},
      ...(canShare ? [{label: 'Partager avec la pièce jointe', kind: 'primary', onClick: el => { const m = read(el); retenir(modele?.kind, m.subj, m.body, modele?.vars, origine);
        if (m.to.length && navigator.clipboard) navigator.clipboard.writeText(m.to.join(', ')).catch(() => {});
        navigator.share({files: [file], title: m.subj, text: m.body}).then(() => api.toast(m.to.length ? 'Adresses copiées : collez-les dans « À » avant d’envoyer.' : 'Partage ouvert'))
          .catch(e => { if (e.name !== 'AbortError') api.toast('Partage impossible : ' + e.message, 'error'); });
        return 'share'; }}] : [])]});
  }
  /* ----- Envoi : application Mail de l'appareil (mailto) ou messagerie web choisie dans les Paramètres.
     Messagerie web : la pièce jointe est téléchargée, la messagerie s'ouvre dans un nouvel onglet et un panneau
     permet de copier destinataires, objet et message, à coller dans le nouveau message. Rien n'est envoyé par l'application. ----- */
  const reglage = () => api.data.settings.messagerie || {};
  const webmail = () => reglage().mode === 'webmail' && /^https:\/\//.test(reglage().url || '');
  const libelle = () => webmail() ? 'Ouvrir ma messagerie sécurisée' : 'Ouvrir la messagerie';
  // À appeler pendant le clic (ouverture d'onglet) : {to: [], bcc: [], subj, body, blob?, fileName?, files?: [{blob, fileName}]}
  function envoyer(m) {
    const pj = [...(m.files || []), ...(m.blob ? [{blob: m.blob, fileName: m.fileName}] : [])];
    if (!webmail()) {
      pj.forEach(f => api.download(f.fileName, f.blob));
      const q = [m.bcc?.length && `bcc=${m.bcc.map(encodeURIComponent).join(',')}`, `subject=${encodeURIComponent(m.subj || '')}`, `body=${encodeURIComponent(m.body || '')}`].filter(Boolean).join('&');
      setTimeout(() => location.href = `mailto:${(m.to || []).map(encodeURIComponent).join(',')}?${q}`, 600);
      return 'mailto';
    }
    api.autoriserAbsence(20);   // 20 minutes pour écrire le mail dans la messagerie sans que l'application se verrouille
    window.open(reglage().url, '_blank', 'noopener');
    pj.forEach(f => api.download(f.fileName, f.blob));
    const copie = async (t, lib) => { try { await navigator.clipboard.writeText(t); api.toast(`${lib} copié${/s$/.test(lib) ? 's' : ''} : collez dans le nouveau message`); } catch (e) { api.toast('Copie impossible : sélectionnez le texte à la main.', 'error'); } };
    const ligne = (lib, id, val, rows) => val ? `<div class="stack" style="gap:4px"><div class="row" style="justify-content:space-between"><strong class="small">${lib}</strong><button class="btn" data-cp="${id}">Copier</button></div>
      ${rows ? `<textarea id="${id}" rows="${rows}" readonly style="width:100%">${api.esc(val)}</textarea>` : `<input id="${id}" readonly value="${api.esc(val)}" style="width:100%">`}</div>` : '';
    setTimeout(() => api.modal({title: 'Envoyer avec ma messagerie sécurisée', wide: true, body: `<div class="stack">
      <p class="small muted" style="margin:0">Votre messagerie s’ouvre dans un nouvel onglet (sinon : <a href="${api.esc(reglage().url)}" target="_blank" rel="noopener">${api.esc(reglage().url)}</a>) (connectez-vous si elle le demande), créez un nouveau message, puis copiez et collez chaque élément. Mon Bureau ne se verrouille pas pendant 20 minutes, le temps d’écrire le mail ; cliquez sur « Terminé » une fois le mail envoyé.${pj.length ? ` ${pj.length > 1 ? 'Les pièces jointes ont été téléchargées' : 'La pièce jointe a été téléchargée'} (${pj.map(f => api.esc(f.fileName)).join(', ')}) : joignez-${pj.length > 1 ? 'les' : 'la'} depuis vos téléchargements.` : ''}</p>
      ${ligne('À', 'wTo', (m.to || []).join(', '))}${ligne('Copie cachée (Cci)', 'wBcc', (m.bcc || []).join(', '))}${ligne('Objet', 'wSubj', m.subj)}${ligne('Message', 'wBody', m.body, 8)}</div>`,
      onMount: b => api.$$('[data-cp]', b).forEach(x => x.addEventListener('click', () => { const id = x.dataset.cp; copie(api.$('#' + id, b).value, {wTo: 'Destinataires', wBcc: 'Destinataires', wSubj: 'Objet', wBody: 'Message'}[id]); })),
      actions: [{label: 'Terminé', kind: 'primary', value: null}]}).then(() => api.autoriserAbsence(0)), 300);
    return 'webmail';
  }
  return {open, envoyer, webmail, libelle, appliquer, retenir, actionOrigine, noteRetenu};
})();
