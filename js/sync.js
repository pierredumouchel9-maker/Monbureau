'use strict';
/* Synchronisation par Dropbox.
   Seuls des enregistrements DÉJÀ CHIFFRÉS (base, coffre, photos) sont envoyés : Dropbox ne peut pas les lire.
   L'application n'a accès qu'à son propre dossier (Applications › <nom de l'app Dropbox>).
   Connexion OAuth « PKCE » sans serveur : on colle le code affiché par Dropbox.
   État local (non secret, propre à l'appareil) : kv 'syncState' ; autorisation Dropbox : kv 'syncAuth'. */
App.dropbox = (() => {
  const api = App.api, FILE = '/monbureau.sync';
  const AUTH = 'https://www.dropbox.com/oauth2/authorize', TOKEN = 'https://api.dropboxapi.com/oauth2/token';
  let access = null, pushTimer = null, busy = null;

  const getAuth = async () => (await App.kvGet('syncAuth')) || {};
  const setAuth = a => App.kvSet('syncAuth', a);
  const getState = async () => (await App.kvGet('syncState')) || {};
  const setState = async patch => { const s = {...(await getState()), ...patch}; await App.kvSet('syncState', s); return s; };
  const device = () => /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone / iPad' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'Ordinateur';
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  async function connected() { const a = await getAuth(); return !!(a.appKey && a.refresh); }

  /* ----- Connexion ----- */
  // Doit être appelé pendant le clic (ouverture d'un nouvel onglet)
  function authStart(appKey) {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const win = window.open('about:blank', '_blank');
    return (async () => {
      const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      await setAuth({...(await getAuth()), appKey: appKey.trim(), verifier});
      const url = `${AUTH}?client_id=${encodeURIComponent(appKey.trim())}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256&token_access_type=offline`;
      if (win) win.location = url; else location.assign(url);
    })();
  }
  async function authFinish(code) {
    const a = await getAuth();
    const r = await fetch(TOKEN, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({code: code.trim(), grant_type: 'authorization_code', code_verifier: a.verifier, client_id: a.appKey})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.refresh_token) throw new Error(j.error_description || j.error || 'code refusé par Dropbox');
    access = {token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000};
    await setAuth({appKey: a.appKey, refresh: j.refresh_token, account: j.account_id || ''});
    await setState({rev: undefined, dirty: true, error: ''});
  }
  async function disconnect() { access = null; await setAuth({}); await setState({rev: undefined, error: '', lastSync: null}); }

  async function token() {
    if (access && access.exp > Date.now()) return access.token;
    const a = await getAuth(); if (!a.refresh) throw new Error('Dropbox n’est pas connecté');
    const r = await fetch(TOKEN, {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type: 'refresh_token', refresh_token: a.refresh, client_id: a.appKey})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || 'connexion Dropbox expirée : reconnectez Dropbox');
    access = {token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000};
    return access.token;
  }

  /* ----- Appels Dropbox ----- */
  async function remoteMeta() {
    const r = await fetch('https://api.dropboxapi.com/2/files/get_metadata', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify({path: FILE})});
    if (r.status === 409) return null;   // pas encore de fichier
    if (!r.ok) throw new Error('Dropbox : ' + r.status);
    return r.json();
  }
  async function download() {
    const r = await fetch('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Dropbox-API-Arg': JSON.stringify({path: FILE})}});
    if (!r.ok) throw new Error('Dropbox (lecture) : ' + r.status);
    return JSON.parse(await r.text());
  }
  async function upload(rev) {
    const b = await App.getBoxes();
    const file = {format: 'mon-bureau-sync', version: 1, updatedAt: new Date().toISOString(), device: device(), app: App.VERSION,
      meta: {salt: b.meta.salt, vaultSalt: b.meta.vaultSalt, iterations: b.meta.iterations}, data: b.data, vault: b.vault, photos: b.photos};
    const mode = rev ? {'.tag': 'update', update: rev} : 'add';
    const r = await fetch('https://content.dropboxapi.com/2/files/upload', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(),
      'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': JSON.stringify({path: FILE, mode, mute: true})}, body: JSON.stringify(file)});
    if (r.status === 409) return {conflict: true};
    if (!r.ok) throw new Error('Dropbox (envoi) : ' + r.status);
    const j = await r.json(); return {rev: j.rev};
  }

  /* ----- Documents joints : un fichier Dropbox par document (/docs/<id>.bin), envoyé une seule fois ----- */
  const docPath = id => `/docs/${id}.bin`;
  async function uploadDoc(id) {
    const box = await App.docBox(id); if (!box) return false;
    const r = await fetch('https://content.dropboxapi.com/2/files/upload', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(),
      'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': JSON.stringify({path: docPath(id), mode: 'overwrite', mute: true})}, body: JSON.stringify(box)});
    if (!r.ok) throw new Error('Dropbox (envoi d’un document) : ' + r.status);
    return true;
  }
  async function downloadDoc(id) {
    const r = await fetch('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Dropbox-API-Arg': JSON.stringify({path: docPath(id)})}});
    if (r.status === 409) return null;   // pas encore envoyé par l'autre appareil
    if (!r.ok) throw new Error('Dropbox (lecture d’un document) : ' + r.status);
    return JSON.parse(await r.text());
  }
  async function deleteDoc(id) {
    const r = await fetch('https://api.dropboxapi.com/2/files/delete_v2', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify({path: docPath(id)})});
    if (!r.ok && r.status !== 409) throw new Error('Dropbox (suppression d’un document) : ' + r.status);
  }
  // Documents réellement présents dans Dropbox (on vérifie à chaque fois, sans se fier à un état local)
  async function listDocs() {
    const out = new Set(); let r = await fetch('https://api.dropboxapi.com/2/files/list_folder', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify({path: '/docs'})});
    if (r.status === 409) return out;                       // dossier pas encore créé
    for (;;) {
      if (!r.ok) throw new Error('Dropbox (liste des documents) : ' + r.status);
      const j = await r.json(); for (const e of j.entries || []) if (e['.tag'] === 'file' && /\.bin$/.test(e.name)) out.add(e.name.replace(/\.bin$/, ''));
      if (!j.has_more) return out;
      r = await fetch('https://api.dropboxapi.com/2/files/list_folder/continue', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify({cursor: j.cursor})});
    }
  }
  // Avant la base : envoyer tout document présent ici et absent de Dropbox (pour qu'il y soit quand la base arrive ailleurs)
  async function pushDocs() {
    const docs = api.data?.docs || {}, removed = api.data?.docsRemoved || {}, remote = await listDocs();
    for (const id of await App.docKeys()) if (docs[id] && !removed[id] && !remote.has(id)) await uploadDoc(id);
    return remote;
  }
  // Après accord sur la base : récupérer les documents manquants ; n'effacer que ceux retirés exprès (jamais par simple absence)
  async function pullDocs() {
    const docs = api.data?.docs || {}, removed = api.data?.docsRemoved || {}, local = new Set(await App.docKeys()), remote = await listDocs();
    for (const id of Object.keys(docs)) if (!local.has(id) && remote.has(id)) { const box = await downloadDoc(id); if (box) await App.putDocBox(id, box); }
    for (const id of Object.keys(removed)) { if (local.has(id)) await App.delDocBox(id); if (remote.has(id)) await deleteDoc(id); }
    for (const id of await App.docKeys()) if (docs[id] && !remote.has(id) && !removed[id]) await uploadDoc(id);   // rattrapage
  }
  // État des documents pour la carte des Paramètres
  async function docsStatus() {
    const docs = Object.keys(api.data?.docs || {}), local = new Set(await App.docKeys());
    return {total: docs.length, missing: docs.filter(id => !local.has(id)).map(id => api.data.docs[id])};
  }

  /* ----- Sauvegarde hebdomadaire : une sauvegarde complète (chiffrée) par semaine dans /sauvegardes, les 8 dernières gardées.
     La date de la dernière est dans les réglages (synchronisés) : un seul appareil la fait chaque semaine. ----- */
  const GARDER = 8, SEMAINE = 7 * 864e5;
  let hebdoEnCours = false;
  const hebdoReglage = () => (api.data.settings.dropboxHebdo ??= {on: true});
  async function sauvegardeDropbox() {
    const {file, name} = await App.backup.buildBackup();
    const path = `/sauvegardes/${name}`;
    const r = await fetch('https://content.dropboxapi.com/2/files/upload', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(),
      'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': JSON.stringify({path, mode: 'overwrite', mute: true})}, body: JSON.stringify(file)});
    if (!r.ok) throw new Error('Dropbox (sauvegarde) : ' + r.status);
    // on ne garde que les plus récentes
    const l = await fetch('https://api.dropboxapi.com/2/files/list_folder', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify({path: '/sauvegardes'})});
    if (l.ok) { const j = await l.json(), f = (j.entries || []).filter(e => e['.tag'] === 'file' && /\.monbureau$/.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
      for (const e of f.slice(GARDER)) await fetch('https://api.dropboxapi.com/2/files/delete_v2', {method: 'POST', headers: {Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify({path: e.path_lower})}).catch(() => {}); }
    const R = hebdoReglage(); R.last = file.exportedAt; R.fichier = name; delete R.erreur; api.save();
    return name;
  }
  async function hebdo() {
    if (hebdoEnCours || !api.data || !(await connected())) return;
    const R = hebdoReglage(); if (R.on === false) return;
    if (R.last && Date.now() - new Date(R.last) < SEMAINE) return;
    hebdoEnCours = true;
    try { const n = await sauvegardeDropbox(); api.toast(`Sauvegarde de la semaine enregistrée dans Dropbox (${n})`); }
    catch (e) { hebdoReglage().erreur = e.message; api.save(); }
    finally { hebdoEnCours = false; }
  }
  // Carte de la page Sauvegarde
  async function carteHebdo(el) {
    if (!el) return;
    const on = await connected(), R = hebdoReglage(), fmt = d => d ? new Date(d).toLocaleDateString('fr-FR') + ' à ' + new Date(d).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : 'jamais';
    const proch = R.last ? new Date(new Date(R.last).getTime() + SEMAINE) : null;
    el.innerHTML = `<strong>Sauvegarde automatique chaque semaine sur Dropbox</strong>
      ${on ? `<label class="row small"><input type="checkbox" id="hOn" ${R.on !== false ? 'checked' : ''}> Une sauvegarde complète par semaine, dans le dossier « sauvegardes » de Mon Bureau sur Dropbox (les ${GARDER} dernières sont gardées)</label>
        <p class="small" style="margin:0">Dernière : <strong>${fmt(R.last)}</strong>${R.fichier ? ` <span class="muted">(${api.esc(R.fichier)})</span>` : ''}${R.on !== false && proch ? ` · prochaine à partir du ${proch.toLocaleDateString('fr-FR')}, à l’ouverture de l’application` : ''}${R.erreur ? `<br><span style="color:var(--danger)">Dernier problème : ${api.esc(R.erreur)}</span>` : ''}</p>
        <p class="small muted" style="margin:0">Fichiers chiffrés, comme une sauvegarde téléchargée : restaurez-les avec « Restaurer une sauvegarde » et le mot de passe en vigueur ce jour-là.</p>
        <div class="row"><button class="btn" id="hNow">Sauvegarder maintenant sur Dropbox</button></div>`
      : `<p class="small muted" style="margin:0">Connectez d’abord Dropbox dans Paramètres › Synchronisation : une sauvegarde complète et chiffrée s’y enregistrera ensuite chaque semaine.</p>`}`;
    if (!on) return;
    api.$('#hOn', el).onchange = e => { hebdoReglage().on = e.target.checked; api.save(); carteHebdo(el); if (e.target.checked) hebdo().then(() => carteHebdo(el)); };
    api.$('#hNow', el).onclick = async e => { e.target.disabled = true; e.target.textContent = 'Envoi…';
      try { const n = await sauvegardeDropbox(); api.toast(`Sauvegarde enregistrée dans Dropbox (${n})`); } catch (err) { api.toast('Sauvegarde impossible : ' + err.message, 'error'); }
      carteHebdo(el); };
  }

  /* ----- Synchronisation ----- */
  function sync(opts = {}) { return busy ??= run(opts).finally(() => { busy = null; }); }
  async function run({quiet = false} = {}) {
    if (!(await connected())) return;
    let st = await getState();
    try {
      await pushDocs();
      const rm = await remoteMeta();
      if (!rm) {                                   // premier envoi
        const up = await upload(null); if (up.conflict) return run({quiet});
        st = await setState({rev: up.rev, dirty: false, lastSync: new Date().toISOString(), error: ''});
      } else if (rm.rev === st.rev) {             // Dropbox n'a pas changé
        if (st.dirty) { const up = await upload(st.rev); if (up.conflict) return run({quiet}); await setState({rev: up.rev, dirty: false, lastSync: new Date().toISOString(), error: ''}); }
        else await setState({lastSync: new Date().toISOString(), error: ''});
      } else {                                     // Dropbox a changé depuis la dernière synchronisation
        const file = await download();
        if (file.meta.salt !== App.meta.salt) return otherPassword(file, rm.rev);
        if (st.dirty || st.rev === undefined) {
          const choice = await conflict(file, st);
          if (choice === 'local') { const up = await upload(rm.rev); if (up.conflict) return run({quiet}); await setState({rev: up.rev, dirty: false, lastSync: new Date().toISOString(), error: ''}); }
          else if (choice === 'remote') { await App.adoptRemote(file); await setState({rev: rm.rev, dirty: false, lastSync: new Date().toISOString(), error: ''}); api.toast('Données reçues de Dropbox'); }
          if (choice) await pullDocs();
          return;
        }
        await App.adoptRemote(file);
        await setState({rev: rm.rev, dirty: false, lastSync: new Date().toISOString(), error: ''});
        if (!quiet) api.toast(`Données mises à jour depuis ${file.device || 'un autre appareil'}`);
      }
      await pullDocs();
      if (!quiet) api.toast('Synchronisé avec Dropbox');
      setTimeout(hebdo, 3000);   // après une synchronisation réussie : la sauvegarde de la semaine, si elle est due
    } catch (e) {
      await setState({error: e.message});
      if (!quiet) api.toast('Synchronisation impossible : ' + e.message, 'error');
    }
  }
  async function conflict(file, st) {
    const fmt = d => d ? api.dateCourte(d) + ' ' + new Date(d).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : '—';
    return api.modal({title: 'Deux versions différentes', actions: [{label: 'Plus tard', value: null}, {label: 'Garder cet appareil', value: 'local'}, {label: 'Prendre la version Dropbox', kind: 'primary', value: 'remote'}],
      body: `<p>Les données ont été modifiées <strong>sur cet appareil</strong> et <strong>sur ${api.esc(file.device || 'un autre appareil')}</strong> depuis la dernière synchronisation.</p>
        <ul class="small"><li>Version Dropbox : envoyée le ${fmt(file.updatedAt)} depuis ${api.esc(file.device || '—')}</li><li>Cet appareil : dernière synchronisation le ${fmt(st.lastSync)}</li></ul>
        <p class="small">Choisissez la version à garder : l’autre sera remplacée. Pour ne rien perdre, faites d’abord une sauvegarde (menu Sauvegarde).</p>`});
  }
  // Les données Dropbox ont été chiffrées avec un autre mot de passe (autre appareil configuré à part, ou mot de passe changé)
  async function otherPassword(file, rev) {
    const pw = await api.askPassword('Données Dropbox', `Les données de Dropbox (envoyées depuis ${file.device || 'un autre appareil'}) utilisent un autre mot de passe. Saisissez ce mot de passe pour les récupérer sur cet appareil : elles remplaceront les données actuelles, et ce mot de passe deviendra celui de cet appareil.`);
    if (!pw) return;
    try { const k = await App.deriveKey(pw, App.unb64(file.meta.salt), file.meta.iterations); await App.open(k, file.data); }
    catch { return api.toast('Mot de passe incorrect pour les données Dropbox.', 'error'); }
    const meta = {...App.meta, salt: file.meta.salt, vaultSalt: file.meta.vaultSalt, iterations: file.meta.iterations};
    const auth = await getAuth();
    await App.replaceAll({meta, data: file.data, vault: file.vault, ...(file.photos ? {photos: file.photos} : {}), syncAuth: auth, syncState: {rev, dirty: false, lastSync: new Date().toISOString()}});
    api.toast('Données Dropbox récupérées'); setTimeout(() => location.reload(), 600);
  }

  // Envoi automatique quelques secondes après chaque enregistrement, et à la mise en arrière-plan
  App.on('saved', async () => {
    if (!(await connected())) return;
    await setState({dirty: true});
    clearTimeout(pushTimer); pushTimer = setTimeout(() => sync({quiet: true}), 8000);
  });
  App.on('unlocked', () => { setTimeout(() => sync({quiet: true}), 500); });
  App.on('locking', () => { clearTimeout(pushTimer); sync({quiet: true}); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(pushTimer); getState().then(s => { if (s.dirty) sync({quiet: true}); }); } });

  /* ----- Carte « Synchronisation » des Paramètres ----- */
  async function card(el) {
    const a = await getAuth(), st = await getState(), on = !!(a.appKey && a.refresh);
    const fmt = d => d ? api.dateCourte(d) + ' à ' + new Date(d).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : 'jamais';
    el.innerHTML = `<strong>Synchronisation entre vos appareils (Dropbox)</strong>
      <p class="small muted" style="margin:0">Les données sont envoyées <strong>déjà chiffrées</strong> avec votre mot de passe : Dropbox ne peut pas les lire. L’application n’accède qu’à son propre dossier dans votre Dropbox.</p>
      ${on ? `<p class="small" style="margin:0">✅ Connecté · dernière synchronisation : <strong>${fmt(st.lastSync)}</strong>${st.dirty ? ' · modifications en attente d’envoi' : ''}${st.error ? `<br><span style="color:var(--danger)">Dernier problème : ${api.esc(st.error)}</span>` : ''}</p>
        <p class="small" style="margin:0" id="dbDocs"></p>
        <div class="row"><button class="btn primary" id="dbSync">Synchroniser maintenant</button><button class="btn" id="dbOff">Déconnecter</button></div>`
      : `<details class="small"><summary style="cursor:pointer"><strong>Créer l’accès Dropbox (une seule fois, sur un ordinateur)</strong></summary><ol style="margin:6px 0 0 18px;padding:0">
          <li>Ouvrez <strong>dropbox.com/developers/apps</strong> et connectez-vous à votre compte Dropbox.</li>
          <li>« Create app » : <strong>Scoped access</strong>, puis <strong>App folder</strong>, nom libre (ex. « MonBureau-Pierre »).</li>
          <li>Onglet <strong>Permissions</strong> : cochez <code>files.metadata.read</code>, <code>files.content.write</code> et <code>files.content.read</code>, puis « Submit ».</li>
          <li>Onglet <strong>Settings</strong> : copiez l’<strong>App key</strong> et collez-la ci-dessous.</li></ol></details>
        <label class="field" style="max-width:360px"><span>App key Dropbox</span><input id="dbKey" value="${api.esc(a.appKey || '')}" autocomplete="off" spellcheck="false"></label>
        <div class="row"><button class="btn primary" id="dbGo">1. Autoriser dans Dropbox</button></div>
        <label class="field" style="max-width:360px"><span>2. Code affiché par Dropbox</span><input id="dbCode" autocomplete="off" spellcheck="false"></label>
        <div class="row"><button class="btn" id="dbOk">Valider le code</button></div>
        <p class="small muted" style="margin:0">Sur chaque autre appareil (iPhone, Android…), restaurez d’abord une sauvegarde, puis connectez Dropbox avec la même App key.</p>`}`;
    if (on) {
      api.$('#dbSync', el).onclick = async () => { await sync(); card(el); };
      docsStatus().then(d => { const p = api.$('#dbDocs', el); if (!p || !d.total) return;
        p.innerHTML = !d.missing.length ? `📎 Documents joints : ${d.total}, tous présents sur cet appareil.`
          : `<span style="color:var(--danger)">📎 ${d.missing.length} document${d.missing.length > 1 ? 's' : ''} sur ${d.total} pas encore sur cet appareil (${d.missing.map(m => api.esc((m.asm || '') + ' – ' + (m.name || ''))).join(', ')}). Ouvrez Mon Bureau sur l’appareil où ils ont été importés et touchez « Synchroniser maintenant ».</span>`; });
      api.$('#dbOff', el).onclick = async () => { if (await api.confirm('Déconnecter Dropbox', 'Cet appareil ne se synchronisera plus. Le fichier reste dans votre Dropbox.', 'Déconnecter', true)) { await disconnect(); card(el); } };
    } else {
      api.$('#dbGo', el).onclick = () => { const k = api.$('#dbKey', el).value.trim(); if (!k) return api.toast('Collez d’abord l’App key', 'error'); authStart(k); };
      api.$('#dbOk', el).onclick = async () => {
        const c = api.$('#dbCode', el).value.trim(); if (!c) return api.toast('Collez le code affiché par Dropbox', 'error');
        try { await authFinish(c); api.toast('Dropbox connecté'); await sync(); card(el); }
        catch (e) { api.toast('Connexion refusée : ' + e.message, 'error'); }
      };
    }
  }
  return {sync, card, connected, authStart, authFinish, disconnect, hebdo, carteHebdo, sauvegardeDropbox};
})();
