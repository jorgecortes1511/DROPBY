/* DROPBY sin internet: guarda todo en este dispositivo (IndexedDB) y ofrece a app.js
   las mismas funciones de datos, fotos y descargas que usa la versión en línea. */
(() => {
  const DBN = 'dropby-local', STORES = ['productos', 'ventas', 'cuentas', 'abonos', 'recordatorios', 'config', 'fotos'];
  let dbp;
  const idb = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (s, mode, fn) => { const d = await idb(); return new Promise((res, rej) => {
    const t = d.transaction(s, mode), rq = fn(t.objectStore(s)); let out;
    if (rq) rq.onsuccess = () => { out = rq.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  const todos = async s => { const d = await idb(); return new Promise((res, rej) => {
    const t = d.transaction(s), st = t.objectStore(s), ks = st.getAllKeys(), vs = st.getAll();
    t.oncomplete = () => res(ks.result.map((k, i) => [k, vs.result[i]])); t.onerror = () => rej(t.error); }); };

  const L = {};
  const meta = {fromCache: false, hasPendingWrites: false};
  const snapCol = async c => ({docs: (await todos(c)).map(([id, d]) => ({id, exists: true, data: () => d, metadata: meta})), metadata: meta});
  const snapDoc = async (c, id) => { const d = await tx(c, 'readonly', st => st.get(id)); return {id, exists: d !== undefined, data: () => d, metadata: meta}; };
  let pend = {};
  const avisar = c => { clearTimeout(pend[c]); pend[c] = setTimeout(async () => { const s = await snapCol(c); for (const f of L[c] || []) f(s); }, 120); };
  const avisarDoc = async (c, id) => { const k = c + '/' + id; if (!L[k]) return; const s = await snapDoc(c, id); for (const f of L[k]) f(s); };
  const err = e => x => e && e({code: 'unavailable', message: String(x)});

  const db = {
    collection(c) { return {onSnapshot(f, e) { (L[c] = L[c] || []).push(f); snapCol(c).then(f).catch(err(e)); return () => { L[c] = L[c].filter(g => g !== f); }; }}; },
    doc(p) { const [c, id] = p.split('/'); return {
      async set(d) { await tx(c, 'readwrite', st => st.put(d, id)); avisar(c); avisarDoc(c, id); },
      async update(d) { const cur = await tx(c, 'readonly', st => st.get(id)); await tx(c, 'readwrite', st => st.put({...cur, ...d}, id)); avisar(c); avisarDoc(c, id); },
      async delete() { await tx(c, 'readwrite', st => st.delete(id)); avisar(c); avisarDoc(c, id); },
      async get() { return snapDoc(c, id); },
      onSnapshot(f, e) { const k = c + '/' + id; (L[k] = L[k] || []).push(f); snapDoc(c, id).then(f).catch(err(e)); return () => { L[k] = L[k].filter(g => g !== f); }; },
    }; },
  };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const assets = {
    async upload(blob) { const id = uid(); await tx('fotos', 'readwrite', st => st.put(blob, id)); return {id, url: '_blob/' + id}; },
    async delete(id) { await tx('fotos', 'readwrite', st => st.delete(id)); },
  };

  // Guardar archivos: en iPhone abre la hoja de compartir (Guardar en Archivos, AirDrop, Calendario…); en la Mac, descarga normal.
  const MIME = {pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', json: 'application/json', ics: 'text/calendar', csv: 'text/csv'};
  const movil = matchMedia('(pointer:coarse)').matches;
  function descargar(blob, name) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000); }
  function botonCompartir(file) { return new Promise((res, rej) => {
    const d = document.createElement('dialog'); d.style.cssText = 'border:0;border-radius:14px;padding:20px;max-width:340px;text-align:center;font:15px -apple-system,sans-serif';
    d.innerHTML = '<p style="margin:0 0 14px"><b>' + file.name.replace(/[<>&]/g, '') + '</b><br>está listo.</p><button style="width:100%;min-height:44px;border-radius:8px;border:0;background:#111827;color:#fff;font-weight:600;font-size:16px">Guardar o compartir</button><button style="width:100%;min-height:40px;margin-top:8px;border-radius:8px;border:1px solid #e5e7eb;background:#fff;font-size:15px">Cancelar</button>';
    const [ok, no] = d.querySelectorAll('button');
    ok.onclick = async () => { d.close(); d.remove(); try { await navigator.share({files: [file]}); res({status: 'saved'}); } catch (e) { rej({code: e.name === 'AbortError' ? 'declined' : 'unavailable', message: String(e)}); } };
    no.onclick = () => { d.close(); d.remove(); rej({code: 'declined'}); };
    document.body.appendChild(d); d.showModal(); }); }
  const downloads = {
    async save({filename, data}) {
      const ext = filename.split('.').pop().toLowerCase(), type = MIME[ext] || 'application/octet-stream';
      const blob = data instanceof Blob ? new Blob([data], {type}) : new Blob([data], {type});
      const file = new File([blob], filename, {type});
      if (movil && navigator.canShare && navigator.canShare({files: [file]})) {
        try { await navigator.share({files: [file]}); return {status: 'saved'}; }
        catch (e) { if (e.name === 'AbortError') throw {code: 'declined'}; return botonCompartir(file); } // el permiso del toque ya expiró: pide otro toque
      }
      descargar(blob, filename); return {status: 'saved'};
    },
  };

  window.DROPBY_LOCAL = true;
  window.claude = {use: async n => ({db, assets, downloads})[n] || null};

  // Funciona sin internet: el service worker guarda la app y sirve las fotos desde este dispositivo
  if ('serviceWorker' in navigator) {
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!habia && !sessionStorage.getItem('dropby-r')) { sessionStorage.setItem('dropby-r', 1); location.reload(); } });
  }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
})();
