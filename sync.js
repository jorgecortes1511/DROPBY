/* DROPBY sincronizado: funciona sin internet en cada dispositivo y, cuando hay conexión,
   sincroniza con tu base de datos de Firebase. Ofrece a app.js las mismas funciones de datos,
   fotos y descargas que la versión en línea. */
(() => {
  const CFG = window.DROPBY_FIREBASE || {};
  const FB = window.FB;

  /* ---------- fotos en este dispositivo (IndexedDB), servidas por sw.js en _blob/<id> ---------- */
  let dbp;
  const idb = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('dropby-local', 1);
    r.onupgradeneeded = () => { for (const s of ['productos', 'ventas', 'cuentas', 'abonos', 'recordatorios', 'config', 'fotos']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const fotoPut = async (id, blob) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('fotos', 'readwrite'); t.objectStore('fotos').put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); }); };
  const fotoKeys = async () => { const d = await idb(); return new Promise(res => { const q = d.transaction('fotos').objectStore('fotos').getAllKeys(); q.onsuccess = () => res(new Set(q.result)); q.onerror = () => res(new Set()); }); };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const aDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  const aBlob = async u => (await fetch(u)).blob();
  // Comprime la foto para que quepa en un documento de Firestore (límite 1 MB)
  function comprimir(blob){ return new Promise((res, rej) => { const u = URL.createObjectURL(blob), im = new Image();
    im.onload = async () => { URL.revokeObjectURL(u); let max = 1400, q = .82;
      for (let i = 0; i < 8; i++) { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); const d = c.toDataURL('image/jpeg', q);
        if (d.length < 850000) return res(d); max = Math.round(max * .85); q = Math.max(.6, q - .05); }
      rej(new Error('Foto demasiado grande')); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('imagen')); }; im.src = u; }); }

  /* ---------- estado de sincronización ---------- */
  let pendientes = 0; const pendCol = {};
  const estado = () => { const st = document.getElementById('status'); if (!st) return; const hay = pendientes > 0 || Object.values(pendCol).some(Boolean);
    st.textContent = !navigator.onLine ? (hay ? 'Sin conexión · cambios guardados, se suben al conectarte' : 'Sin conexión · todo guardado en este dispositivo')
      : hay ? 'Sincronizando…' : '✓ Sincronizado · Mac y iPhone'; };
  window.DROPBY_ESTADO = estado;
  addEventListener('online', estado); addEventListener('offline', estado);
  const seguir = p => { pendientes++; estado(); p.catch(e => { console.error(e); aviso('No se pudo guardar un cambio en la nube: ' + (e.code || e.message || e)); }).finally(() => { pendientes--; estado(); }); };
  function aviso(t){ const e = document.getElementById('toast'); if (!e) return; e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 4000); }

  /* ---------- descargas: hoja de compartir en el iPhone, descarga normal en la Mac ---------- */
  const MIME = {pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', json: 'application/json', ics: 'text/calendar', csv: 'text/csv'};
  const movil = matchMedia('(pointer:coarse)').matches;
  function descargar(blob, name) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000); }
  function botonCompartir(file) { return new Promise((res, rej) => {
    const d = document.createElement('dialog'); d.style.cssText = 'border:0;border-radius:14px;padding:20px;max-width:340px;text-align:center;font:15px -apple-system,sans-serif';
    d.innerHTML = '<p style="margin:0 0 14px"><b></b><br>está listo.</p><button style="width:100%;min-height:44px;border-radius:8px;border:0;background:#111827;color:#fff;font-weight:600;font-size:16px">Guardar o compartir</button><button style="width:100%;min-height:40px;margin-top:8px;border-radius:8px;border:1px solid #e5e7eb;background:#fff;font-size:15px">Cancelar</button>';
    d.querySelector('b').textContent = file.name; const [ok, no] = d.querySelectorAll('button');
    ok.onclick = async () => { d.close(); d.remove(); try { await navigator.share({files: [file]}); res({status: 'saved'}); } catch (e) { rej({code: e.name === 'AbortError' ? 'declined' : 'unavailable', message: String(e)}); } };
    no.onclick = () => { d.close(); d.remove(); rej({code: 'declined'}); };
    document.body.appendChild(d); d.showModal(); }); }
  const downloads = { async save({filename, data}) {
    const ext = filename.split('.').pop().toLowerCase(), type = MIME[ext] || 'application/octet-stream', blob = new Blob([data], {type}), file = new File([blob], filename, {type});
    if (movil && navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file]}); return {status: 'saved'}; } catch (e) { if (e.name === 'AbortError') throw {code: 'declined'}; return botonCompartir(file); } }
    descargar(blob, filename); return {status: 'saved'}; } };

  /* ---------- Firebase ---------- */
  let fs = null, auth = null, conocidas = new Set(), enCurso = new Set();
  const listo = {}; const ready = new Promise(r => { listo.r = r; });
  window.claude = {use: async n => { if (n === 'downloads') return downloads; const s = await ready; return s ? s[n] || null : null; }};
  window.DROPBY_SYNC = true;

  async function bajarFotos(docs) {
    const faltan = [];
    for (const d of docs) { const p = d.data() || {}; const ids = Array.isArray(p.imgs) ? p.imgs : (p.imgId ? [p.imgId] : []); for (const id of ids) if (id && !conocidas.has(id) && !enCurso.has(id)) faltan.push(id); }
    let nuevas = 0;
    const trabajar = async () => { while (faltan.length) { const id = faltan.shift(); enCurso.add(id);
      try { const s = await FB.getDoc(FB.doc(fs, 'fotos', id)); const d = s.exists() && s.data(); if (d && d.d) { await fotoPut(id, await aBlob(d.d)); conocidas.add(id); nuevas++; } }
      catch (e) { /* sin internet y aún no descargada: se intenta de nuevo luego */ } finally { enCurso.delete(id); } } };
    await Promise.all([trabajar(), trabajar(), trabajar()]);
    if (nuevas) { window.__fv = (window.__fv || 0) + 1; dispatchEvent(new Event('dropby-fotos')); }
  }
  addEventListener('online', () => { if (window.__ultProd) bajarFotos(window.__ultProd); });

  const meta = s => ({fromCache: false, hasPendingWrites: s.metadata.hasPendingWrites});
  const db = {
    collection(c) { return {onSnapshot(f, e) {
      return FB.onSnapshot(FB.collection(fs, c), {includeMetadataChanges: true}, s => {
        pendCol[c] = s.metadata.hasPendingWrites; estado();
        if (c === 'productos') { window.__ultProd = s.docs; bajarFotos(s.docs); }
        f({docs: s.docs.map(d => ({id: d.id, exists: true, data: () => d.data(), metadata: meta(s)})), metadata: meta(s)});
      }, x => e && e({code: 'unavailable', message: String(x)}));
    }}; },
    doc(p) { const [c, id] = p.split('/'), r = FB.doc(fs, c, id); return {
      set(d) { seguir(FB.setDoc(r, d)); return Promise.resolve(); },          // no se espera al servidor: sin internet queda en cola
      update(d) { seguir(FB.updateDoc(r, d)); return Promise.resolve(); },
      delete() { seguir(FB.deleteDoc(r)); return Promise.resolve(); },
      async get() { const s = await FB.getDoc(r); return {id, exists: s.exists(), data: () => s.data(), metadata: {fromCache: false}}; },
      onSnapshot(f, e) { return FB.onSnapshot(r, s => f({id, exists: s.exists(), data: () => s.data(), metadata: {fromCache: false}}), x => e && e({code: 'unavailable', message: String(x)})); },
    }; },
    // Stock por talla con incrementos: ventas hechas en dos dispositivos se suman bien al sincronizar
    incTalla(pid, talla, delta) { seguir(FB.updateDoc(FB.doc(fs, 'productos', pid), {['tallas.' + talla]: FB.increment(delta), stock: FB.increment(delta)})); },
  };
  const assets = {
    async upload(blob) { const id = uid(), d = await comprimir(blob); await fotoPut(id, await aBlob(d)); conocidas.add(id); seguir(FB.setDoc(FB.doc(fs, 'fotos', id), {d, t: Date.now()})); return {id, url: '_blob/' + id}; },
  };

  /* ---------- pantalla de acceso ---------- */
  function pantalla(html) {
    let o = document.getElementById('acceso'); if (!o) { o = document.createElement('div'); o.id = 'acceso'; document.body.appendChild(o); }
    o.style.cssText = 'position:fixed;inset:0;z-index:50;background:#111318;display:grid;place-items:center;padding:24px;padding-top:calc(24px + env(safe-area-inset-top))';
    o.innerHTML = '<div style="width:min(380px,100%);background:#fff;border-radius:16px;padding:24px;display:grid;gap:12px;font:15px -apple-system,BlinkMacSystemFont,sans-serif;color:#111827">'
      + '<img src="icon-192.png" alt="" style="width:64px;height:64px;border-radius:14px;justify-self:center">' + html + '</div>';
    return o; }
  const campo = 'min-height:44px;border:1px solid #e5e7eb;border-radius:8px;padding:0 12px;font-size:16px;width:100%';
  function pedirAcceso(msg) {
    const o = pantalla(`<h2 style="margin:0;text-align:center;font-size:20px">Entrar a DROPBY</h2><p style="margin:0;text-align:center;color:#6b7280;font-size:13.5px">Usa el correo y la contraseña que creaste en Firebase. Solo se pide la primera vez en cada dispositivo.</p>
      <form id="fAcc" style="display:grid;gap:10px"><input id="aMail" type="email" autocomplete="username" placeholder="Correo" required style="${campo}"><input id="aPass" type="password" autocomplete="current-password" placeholder="Contraseña" required style="${campo}">
      <button style="min-height:46px;border:0;border-radius:8px;background:#111827;color:#fff;font-weight:600;font-size:16px">Entrar</button></form>
      <p id="aMsg" style="margin:0;color:#b91c1c;font-size:13.5px;text-align:center"></p><button id="aOlv" style="border:0;background:none;color:#6b7280;font-size:13px;text-decoration:underline">Olvidé mi contraseña</button>`);
    if (msg) o.querySelector('#aMsg').textContent = msg;
    o.querySelector('#fAcc').onsubmit = async e => { e.preventDefault(); const m = o.querySelector('#aMsg'), b = o.querySelector('#fAcc button');
      if (!navigator.onLine) { m.textContent = 'La primera vez necesitas internet para entrar. Después funciona sin conexión.'; return; }
      b.disabled = true; b.textContent = 'Entrando…'; m.textContent = '';
      try { await FB.signInWithEmailAndPassword(auth, o.querySelector('#aMail').value.trim(), o.querySelector('#aPass').value); }
      catch (x) { const c = String(x.code || ''); m.textContent = /invalid-credential|wrong-password|user-not-found|invalid-email/.test(c) ? 'Correo o contraseña incorrectos.' : /network/.test(c) ? 'Sin conexión. Intenta con internet.' : /too-many/.test(c) ? 'Demasiados intentos. Espera unos minutos.' : 'No se pudo entrar: ' + c; b.disabled = false; b.textContent = 'Entrar'; } };
    o.querySelector('#aOlv').onclick = async () => { const mail = o.querySelector('#aMail').value.trim(), m = o.querySelector('#aMsg'); if (!mail) { m.textContent = 'Escribe tu correo arriba y vuelve a tocar aquí.'; return; }
      try { await FB.sendPasswordResetEmail(auth, mail); m.style.color = '#047857'; m.textContent = 'Te enviamos un correo para cambiar la contraseña.'; } catch (x) { m.textContent = 'No se pudo enviar: ' + (x.code || x); } };
  }
  window.DROPBY_SALIR = async () => { if (auth) { await FB.signOut(auth); location.reload(); } };

  /* ---------- arranque ---------- */
  async function iniciar() {
    if (!FB) { pantalla('<p style="margin:0;text-align:center">No cargó el componente de sincronización (firebase.js).</p>'); listo.r(null); return; }
    if (!CFG.apiKey || !CFG.projectId) { pantalla('<h2 style="margin:0;text-align:center;font-size:19px">Falta configurar Firebase</h2><p style="margin:0;color:#6b7280;text-align:center">Completa el archivo <b>config.js</b> con los datos de tu proyecto de Firebase.</p>'); listo.r(null); return; }
    const app = FB.initializeApp(CFG);
    fs = FB.initializeFirestore(app, {localCache: FB.persistentLocalCache({tabManager: FB.persistentMultipleTabManager()})});
    auth = FB.initializeAuth(app, {persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence]});
    if (CFG.emulador) { FB.connectFirestoreEmulator(fs, '127.0.0.1', 8080); FB.connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings: true}); }
    conocidas = await fotoKeys().catch(() => new Set());
    let resuelto = false;
    FB.onAuthStateChanged(auth, u => {
      if (u) { const o = document.getElementById('acceso'); if (o) o.remove(); if (!resuelto) { resuelto = true; listo.r({db, assets}); } estado(); }
      else if (!resuelto) pedirAcceso();
      else location.reload();
    });
  }
  if ('serviceWorker' in navigator) {
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(r => { r.update().catch(() => {}); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); }); }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habia) { if (!sessionStorage.getItem('dropby-r')) { sessionStorage.setItem('dropby-r', 1); location.reload(); } return; }
      // Hay una versión nueva de la app: recarga cuando no estés en medio de algo.
      const listo = () => !document.querySelector('dialog[open]') && !(document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName));
      const intentar = () => listo() ? location.reload() : setTimeout(intentar, 1500); intentar(); });
  }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  iniciar().catch(e => { pantalla('<p style="margin:0;text-align:center">No se pudo iniciar: ' + String(e.message || e).replace(/[<>&]/g, '') + '</p>'); listo.r(null); });
})();
