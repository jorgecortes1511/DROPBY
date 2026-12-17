{
/* ================================================================ utilidades */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = new Intl.NumberFormat('es-MX', {style:'currency', currency:'MXN', maximumFractionDigits:0});
const money = v => fmt.format(Math.round(+v || 0));
const pct = v => (v == null || !isFinite(v)) ? '—' : Math.round(v * 100) + '%';
const num = (v, d = 0) => { const n = parseFloat(String(v ?? '').replace(/[$,\s]/g, '')); return isFinite(n) ? n : d; };
const pad = n => String(n).padStart(2, '0');
const isoDate = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => isoDate(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
const fmtF = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || ''); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const margen = (p, c) => (+p > 0 ? (+p - +c) / +p : null);
const TALLAS = ['XS', 'S', 'M', 'L', 'XL', 'UNITALLA'];
const tNom = t => t === 'UNITALLA' ? 'Unitalla' : t;
const GENEROS = ['Hombre', 'Mujer', 'Unisex'];
const TIPO = {menudeo:'Menudeo', mayoreo:'Mayoreo', plazos:'A pagos'};
const MARCAS_BASE = ['GYMSHARK', 'YOUNGLA', 'CONTROL INSANITY', 'Genérica'];
const CATS_BASE = ['Playera', 'Tank top', 'Top deportivo', 'Legging', 'Short', 'Pants', 'Sudadera', 'Chamarra', 'Accesorios'];
const SIN = {CH:'S',CHICA:'S',SMALL:'S',MED:'M',MEDIANA:'M',MEDIUM:'M',G:'L',GRANDE:'L',LARGE:'L',EG:'XL',XG:'XL',XXL:'XL','2XL':'XL',U:'UNITALLA',UNI:'UNITALLA',UNICA:'UNITALLA','ÚNICA':'UNITALLA',OS:'UNITALLA',UNITALLA:'UNITALLA'};

let S = {P:[], V:[], C:[], A:[], R:[]};
let CFG = {desc:15, min:6, marg:25, cont:'', marcas:null, categorias:null, portada:null};
let db = null, assets = null, downloads = null, vista = 'catalogo', sTipo = 'menudeo', sgSel = null;

function toast(t){ const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2800); }
function ask(title, msg, ok = 'Sí, continuar'){ return new Promise(r => { const d = $('#dcf'); $('#dcfT').textContent = title; $('#dcfM').textContent = msg; $('#dcfY').textContent = ok;
  const done = v => { d.close(); $('#dcfY').onclick = $('#dcfN').onclick = null; r(v); }; $('#dcfY').onclick = () => done(true); $('#dcfN').onclick = () => done(false); d.oncancel = () => done(false); d.showModal(); }); }

/* tallas y fotos */
function tallasTexto(txt){ const t = String(txt || '').toUpperCase().replace(/TALLA [ÚU]NICA|ONE SIZE/g, 'UNITALLA'); const out = [];
  for (let k of t.split(/[,/;|\s]+/)) { k = k.replace(/[.\-]/g, ''); k = TALLAS.includes(k) ? k : SIN[k]; if (k && !out.includes(k)) out.push(k); }
  return TALLAS.filter(x => out.includes(x)); }
function tallasDe(p){ const d = p.tallas && typeof p.tallas === 'object' ? p.tallas : null; const o = {};
  if (d) { for (const t of TALLAS) if (t in d) o[t] = Math.max(0, Math.round(+d[t] || 0)); if (Object.keys(o).length) return o; }
  const ts = tallasTexto(p.talla); const s = Math.max(0, Math.round(+p.stock || 0));
  (ts.length ? ts : ['UNITALLA']).forEach((t, i) => o[t] = i === 0 ? s : 0); return o; }
const stockDe = p => Object.values(tallasDe(p)).reduce((a, b) => a + b, 0);
const tallasTxt = (p, conPz, soloDisp) => Object.entries(tallasDe(p)).filter(([, n]) => n > 0 || !soloDisp).map(([t, n]) => conPz ? `${tNom(t)} ${n}` : tNom(t)).join(' · ');
const fotosDe = p => Array.isArray(p.imgs) ? p.imgs.filter(Boolean) : (p.imgId ? [p.imgId] : []);
const imgUrl = id => '_blob/' + encodeURIComponent(id) + (window.__fv ? '?v=' + window.__fv : '');
const may = p => +p.precioMayoreo > 0 ? +p.precioMayoreo : Math.round((+p.precio || 0) * (1 - (+CFG.desc || 0) / 100));
const estado = m => m == null ? '' : m < 0 ? 'bad' : m < (+CFG.marg || 0) / 100 ? 'warn' : 'ok';
const genDe = p => GENEROS.includes(p.genero) ? p.genero : 'Unisex';
const ordenP = () => [...S.P].sort((a, b) => (a.marca || '').localeCompare(b.marca || '') || (a.nombre || '').localeCompare(b.nombre || ''));
function lista(k){ const campo = k === 'marcas' ? 'marca' : 'categoria'; const v = [...(CFG[k] || (k === 'marcas' ? MARCAS_BASE : CATS_BASE))];
  for (const p of S.P) if (p[campo] && !v.includes(p[campo])) v.push(p[campo]); return v; }

/* ================================================================ datos compartidos */
async function put(col, o){ const i = S[col].findIndex(x => x.id === o.id); i >= 0 ? S[col][i] = o : S[col].push(o);
  if (!db) return; const {id, ...d} = o; try { await db.doc(COLS[col] + '/' + id).set(JSON.parse(JSON.stringify(d))); } catch (e) { falla(e); } }
async function del(col, id){ S[col] = S[col].filter(x => x.id !== id); if (!db) return; try { await db.doc(COLS[col] + '/' + id).delete(); } catch (e) { falla(e); } }
const COLS = {P:'productos', V:'ventas', C:'cuentas', A:'abonos', R:'recordatorios'};
function falla(e){ const c = e && e.code; toast(c === 'quota_exceeded' ? 'Se llenó el espacio de datos: borra registros viejos' : c === 'invalid_argument' ? 'No tienes permiso para guardar cambios aquí' : 'No se pudo guardar; revisa tu conexión'); }
let cfgT; function saveCfg(){ clearTimeout(cfgT); cfgT = setTimeout(async () => { if (db) try { await db.doc('config/general').set(JSON.parse(JSON.stringify(CFG))); } catch (e) { falla(e); } }, 500); }
async function setTallas(p, d){ const q = {...p, tallas:{...d}}; q.stock = stockDe(q); q.talla = Object.keys(d).map(tNom).join(', '); await put('P', q); return q; }
async function moverTalla(pid, t, delta){ const p = S.P.find(x => x.id === pid); if (!p) return; const d = tallasDe(p); if (!(t in d)) { t = Object.keys(d)[0] || 'UNITALLA'; d[t] = d[t] || 0; }
  const guardado = p.tallas && typeof p.tallas === 'object' && t in p.tallas;
  if (db && db.incTalla && guardado && d[t] + delta >= 0) { // suma/resta exacta aunque se venda en dos dispositivos sin internet
    d[t] = d[t] + delta; const q = {...p, tallas:{...d}}; q.stock = stockDe(q); const i = S.P.findIndex(x => x.id === pid); S.P[i] = q; db.incTalla(pid, t, delta); return; }
  d[t] = Math.max(0, d[t] + delta); await setTallas(p, d); }

/* ================================================================ render general */
let rT; function render(){ cancelAnimationFrame(rT); rT = requestAnimationFrame(renderNow); }
function renderNow(){
  const ae = document.activeElement; const enInput = ae && /INPUT|SELECT|TEXTAREA/.test(ae.tagName) && ae.closest('main');
  $('#kPz').textContent = S.P.reduce((s, p) => s + stockDe(p), 0);
  $('#kVal').textContent = money(S.P.reduce((s, p) => s + stockDe(p) * (+p.precio || 0), 0));
  const mes = S.V.filter(v => (v.fecha || '').slice(0, 7) === today().slice(0, 7));
  $('#kVm').textContent = money(mes.reduce((s, v) => s + (+v.total || 0), 0)); $('#kGm').textContent = money(mes.reduce((s, v) => s + (+v.ganancia || 0), 0));
  fillSelects(enInput ? ae : null);
  if (vista === 'catalogo') rCat(); if (vista === 'inventario' && !(enInput && ae.closest('#invB'))) rInv(); if (vista === 'ventas') { rVentas(); if (ae !== $('#sT')) tallasVenta(); if (!$('#sU').value) precioSug(); }
  if (vista === 'seguimiento') rSeg(); if (vista === 'mayoreo') rMay(enInput ? ae : null); if (vista === 'marcas') rMarcas();
}
function opts(sel, vals, first){ const e = $(sel), cur = e.value; e.innerHTML = (first ? `<option value="">${esc(first)}</option>` : '') + vals.map(v => `<option>${esc(v)}</option>`).join('');
  if ([...e.options].some(o => o.value === cur)) e.value = cur; }
function fillSelects(skip){
  if (skip !== $('#fGen')) opts('#fGen', GENEROS, 'Todos'); if (skip !== $('#fMarca')) opts('#fMarca', lista('marcas'), 'Todas');
  if (skip !== $('#fCat')) opts('#fCat', lista('categorias'), 'Todas'); if (skip !== $('#bmMarca')) opts('#bmMarca', lista('marcas'), 'Todas');
  const ps = ordenP(); const et = ps.map(p => `<option value="${esc(p.id)}">${esc(p.marca)} · ${esc(p.nombre)}${p.color ? ' · ' + esc(p.color) : ''} — ${stockDe(p)} pzas</option>`).join('');
  for (const s of ['#sP', '#mP']) { const e = $(s); if (e === skip) continue; const cur = e.value; e.innerHTML = et || '<option value="">Agrega prendas primero</option>'; if (ps.some(p => p.id === cur)) e.value = cur; }
}
function route(){ const h = location.hash.slice(1); vista = ['catalogo','inventario','ventas','seguimiento','mayoreo','marcas'].includes(h) ? h : 'catalogo';
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + vista));
  document.querySelectorAll('#nav a').forEach(a => a.getAttribute('href') === '#' + vista ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  renderNow(); if (vista === 'ventas') { tallasVenta(); precioSug(); } }
addEventListener('hashchange', route);
addEventListener('dropby-fotos', () => render());

/* ================================================================ catálogo */
function rCat(){
  const q = $('#q').value.trim().toLowerCase(), fg = $('#fGen').value, fm = $('#fMarca').value, fc = $('#fCat').value;
  const ps = ordenP().filter(p => (!fg || genDe(p) === fg) && (!fm || p.marca === fm) && (!fc || p.categoria === fc) && (!q || [p.nombre, p.marca, p.color, p.categoria].join(' ').toLowerCase().includes(q)));
  $('#cat').innerHTML = ps.length ? ps.map(p => { const s = stockDe(p), f = fotosDe(p)[0], tt = tallasTxt(p, false, true);
    return `<button class="pc" data-id="${esc(p.id)}"><div class="ph">${f ? `<img src="${esc(imgUrl(f))}" alt="${esc(p.nombre)}" loading="lazy">` : `<span class="ini">${esc((p.marca || '?').slice(0, 2).toUpperCase())}</span>`}
      <span class="tag ${s === 0 ? 'out' : s <= 3 ? 'low' : ''}">${s === 0 ? 'Agotado' : s + ' en stock'}</span></div>
      <div class="tx"><span class="br">${esc([genDe(p), p.marca, p.categoria].filter(Boolean).join(' · '))}</span><span class="nm">${esc(p.nombre)}</span>
      <span class="note">${esc([tt && 'Tallas ' + tt.replace(/ · /g, ', '), p.color].filter(Boolean).join(' · '))}</span>
      <div class="pr"><b>${money(p.precio)}</b><small>Mayoreo ${money(may(p))}</small></div></div></button>`; }).join('')
    : `<div class="empty" style="grid-column:1/-1">${S.P.length ? 'Nada coincide con la búsqueda.' : 'Aún no hay prendas. Agrega la primera con “Nueva prenda”, o carga tu respaldo de la Mac en “Respaldo”.'}</div>`;
}
['#q', '#fGen', '#fMarca', '#fCat'].forEach(s => $(s).addEventListener('input', rCat));
$('#cat').addEventListener('click', e => { const b = e.target.closest('.pc'); if (b) dlgPrenda(b.dataset.id); });
$('#bAdd').onclick = $('#bAdd2').onclick = () => dlgPrenda();

/* ================================================================ inventario */
function rInv(){
  $('#invB').innerHTML = ordenP().map(p => { const m = margen(p.precio, p.costo), st = estado(m), f = fotosDe(p)[0];
    return `<tr data-id="${esc(p.id)}"><td>${f ? `<img src="${esc(imgUrl(f))}" alt="" loading="lazy">` : '<span class="mini"></span>'}</td>
    <td><button class="lnk" data-edit>${esc(p.nombre)}</button><div class="note">${esc([p.marca, p.categoria, p.color].filter(Boolean).join(' · '))}</div></td>
    <td>${esc(genDe(p))}</td><td><button class="lnk" data-edit style="font-weight:500">${esc(tallasTxt(p, true)) || '—'}</button></td>
    <td class="num"><input type="number" min="0" step="0.01" data-f="costo" value="${esc(+p.costo || 0)}" aria-label="Costo"></td>
    <td class="num"><input type="number" min="0" step="0.01" data-f="precio" value="${esc(+p.precio || 0)}" aria-label="Precio menudeo"></td>
    <td class="num"><input type="number" min="0" step="0.01" data-f="precioMayoreo" value="${+p.precioMayoreo > 0 ? esc(+p.precioMayoreo) : ''}" placeholder="${esc(may(p))}" aria-label="Precio mayoreo"></td>
    <td class="num"><span class="mg ${st}">${pct(m)}</span></td><td class="num">${stockDe(p)}</td></tr>`; }).join('') || '<tr><td colspan="9" class="note">Sin prendas registradas.</td></tr>';
}
$('#invB').addEventListener('change', async e => { const i = e.target.closest('input[data-f]'); if (!i) return; const p = S.P.find(x => x.id === i.closest('tr').dataset.id); if (!p) return;
  await put('P', {...p, [i.dataset.f]: num(i.value)}); const tr = i.closest('tr'), q = S.P.find(x => x.id === p.id), m = margen(q.precio, q.costo), s = tr.querySelector('.mg');
  s.className = 'mg ' + estado(m); s.textContent = pct(m); tr.querySelector('[data-f=precioMayoreo]').placeholder = may(q); toast('Guardado'); });
$('#invB').addEventListener('click', e => { if (e.target.closest('[data-edit]')) dlgPrenda(e.target.closest('tr').dataset.id); });
$('#bmGo').onclick = async () => { const mk = $('#bmMarca').value, k = num($('#bmPct').value), rd = $('#bmRound').checked; const ps = S.P.filter(p => !mk || p.marca === mk);
  if (!ps.length || !k) return toast('Nada que cambiar');
  if (!await ask('Cambiar precios', `${k > 0 ? 'Subir' : 'Bajar'} ${Math.abs(k)}% el precio de menudeo de ${ps.length} prendas${mk ? ' de ' + mk : ''}.`)) return;
  for (const p of ps) { let n = (+p.precio || 0) * (1 + k / 100); n = rd ? Math.round(n / 5) * 5 : Math.round(n * 100) / 100; await put('P', {...p, precio:n}); }
  render(); toast('Precios actualizados'); };

/* ================================================================ diálogo de prenda */
const dlg = $('#dlg');
function abrirDlg(html){ dlg.oncancel = null; dlg.innerHTML = html; dlg.showModal(); dlg.scrollTop = 0; return dlg; }
function selLista(k, val, vacio){ const vals = lista(k); if (val && !vals.includes(val)) vals.push(val); vacio = vacio || 'Elige una marca';
  return `<option value="" ${val ? '' : 'selected'}>${esc(vacio)}</option>` + vals.map(v => `<option ${v === val ? 'selected' : ''}>${esc(v)}</option>`).join('') + `<option value="__nuevo">+ Añadir…</option>`; }
function dlgPrenda(pid){
  const p = S.P.find(x => x.id === pid) || {}; const t0 = pid ? tallasDe(p) : {};
  let fotos = fotosDe(p).map(id => ({id})), gen = genDe(p);
  const d = abrirDlg(`<form method="dialog" id="fP"><div class="dlg">
    <h3>${pid ? 'Editar prenda' : 'Nueva prenda'}</h3>
    <label>Nombre<input id="pN" required value="${esc(p.nombre || '')}"></label>
    <label>Para<div class="seg" id="pGen">${GENEROS.map(g => `<button type="button" data-g="${g}" aria-pressed="${g === gen}">${g}</button>`).join('')}</div></label>
    <label>Marca<span class="row" style="flex-wrap:nowrap"><select id="pM">${selLista('marcas', p.marca)}</select><button type="button" class="sm dang" data-quitar="marcas" title="Quitar de la lista">−</button></span></label>
    <label>Categoría<span class="row" style="flex-wrap:nowrap"><select id="pCa">${selLista('categorias', p.categoria, 'Sin categoría')}</select><button type="button" class="sm dang" data-quitar="categorias" title="Quitar de la lista">−</button></span></label>
    <label>Color<input id="pCo" value="${esc(p.color || '')}"></label>
    <label>Costo (lo que pagas)<input id="pCost" type="number" min="0" step="0.01" inputmode="decimal" value="${p.costo ?? ''}"></label>
    <label>Precio menudeo<input id="pPr" type="number" min="0" step="0.01" inputmode="decimal" value="${p.precio ?? ''}"></label>
    <label>Precio mayoreo (opcional)<input id="pMy" type="number" min="0" step="0.01" inputmode="decimal" value="${+p.precioMayoreo > 0 ? p.precioMayoreo : ''}" placeholder="Usa el descuento base"></label>
    <div class="full"><label style="margin-bottom:4px">Tallas y piezas en stock</label><div class="sizes">${TALLAS.map(t => `<div><label class="ck"><input type="checkbox" data-t="${t}" ${t in t0 ? 'checked' : ''}> ${tNom(t)}</label>
      <input type="number" min="0" step="1" inputmode="numeric" data-q="${t}" value="${t0[t] || 0}" ${t in t0 ? '' : 'disabled'}></div>`).join('')}</div>
      <p class="note" id="pTot" style="margin:6px 0 0"></p></div>
    <div class="full"><label style="margin-bottom:4px">Fotos (hasta 4; la primera es la principal)</label><div class="fotos" id="pF"></div></div>
  </div><div class="dact">${pid ? '<button type="button" class="dang l" id="pDel">Eliminar</button>' : ''}<button type="button" id="pCan">Cancelar</button><button class="pri" id="pSave">Guardar</button></div></form>`);
  const tot = () => { const sel = TALLAS.filter(t => d.querySelector(`[data-t="${t}"]`).checked), n = sel.reduce((s, t) => s + Math.max(0, Math.round(num(d.querySelector(`[data-q="${t}"]`).value))), 0);
    $('#pTot').textContent = (sel.length ? `Total: ${n} pieza${n !== 1 ? 's' : ''} (${sel.map(tNom).join(', ')}).` : 'Marca al menos una talla.') + ' Las piezas por talla no salen en el PDF.'; };
  d.querySelector('.sizes').addEventListener('change', e => { const t = e.target.dataset.t; if (t) { if (e.target.checked) TALLAS.forEach(o => { if ((t === 'UNITALLA') !== (o === 'UNITALLA')) d.querySelector(`[data-t="${o}"]`).checked = false; });
    TALLAS.forEach(o => d.querySelector(`[data-q="${o}"]`).disabled = !d.querySelector(`[data-t="${o}"]`).checked); } tot(); });
  d.querySelector('.sizes').addEventListener('input', tot); tot();
  $('#pGen').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; gen = b.dataset.g; $('#pGen').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
  for (const [sel, k] of [['#pM', 'marcas'], ['#pCa', 'categorias']]) $(sel).addEventListener('change', async e => { if (e.target.value !== '__nuevo') return;
    const v = await pedirTexto(k === 'marcas' ? 'Nueva marca' : 'Nueva categoría'); const lst = CFG[k] || (CFG[k] = [...lista(k)]);
    if (v && !lst.some(x => x.toLowerCase() === v.toLowerCase())) { lst.push(v); saveCfg(); }
    const val = v ? lst.find(x => x.toLowerCase() === v.toLowerCase()) : ''; e.target.innerHTML = selLista(k, val, k === 'categorias' ? 'Sin categoría' : null); e.target.value = val; });
  d.querySelectorAll('[data-quitar]').forEach(b => b.onclick = async () => { const k = b.dataset.quitar, s = $(k === 'marcas' ? '#pM' : '#pCa'), v = s.value;
    if (!v || v === '__nuevo') return; if (await quitarValor(k, v)) { s.innerHTML = selLista(k, '', k === 'categorias' ? 'Sin categoría' : null); s.value = ''; } });
  const pinta = () => { $('#pF').innerHTML = fotos.map((f, i) => `<div class="ft ${i ? '' : 'p'}"><img src="${esc(f.url || imgUrl(f.id))}" alt=""><div>${i ? `<button type="button" class="sm" data-pri="${i}" style="min-height:24px;padding:0 6px;font-size:11px">Poner 1ª</button>` : '<span class="pp">Principal</span>'}<button type="button" class="x" data-del="${i}">✕</button></div></div>`).join('')
    + (fotos.length < 4 ? '<div class="addf" id="pAdd" role="button" tabindex="0">+<br>Agregar<br>fotos</div>' : ''); };
  pinta();
  $('#pF').onclick = e => { const a = e.target.closest('[data-pri]'), x = e.target.closest('[data-del]');
    if (a) { fotos.unshift(fotos.splice(+a.dataset.pri, 1)[0]); pinta(); } else if (x) { fotos.splice(+x.dataset.del, 1); pinta(); }
    else if (e.target.closest('#pAdd')) { const fi = $('#fileIn'); fi.value = ''; fi.onchange = async () => { for (const f of [...fi.files].slice(0, 4 - fotos.length)) {
      try { const b = await reducir(f, 1800, .86); fotos.push({blob:b, url:URL.createObjectURL(b)}); } catch { toast('No se pudo leer una imagen'); } } pinta(); }; fi.click(); } };
  const ini = JSON.stringify(estadoP()); function estadoP(){ return [$('#pN').value, gen, $('#pM').value, $('#pCa').value, $('#pCo').value, $('#pCost').value, $('#pPr').value, $('#pMy').value,
    TALLAS.map(t => d.querySelector(`[data-t="${t}"]`).checked + d.querySelector(`[data-q="${t}"]`).value), fotos.map(f => f.id || f.url)]; }
  const cerrar = async () => { if (JSON.stringify(estadoP()) !== ini) { const g = await ask('Cambios sin guardar', '¿Quieres guardar los cambios de esta prenda?', 'Guardar'); if (g) return guardar(); } d.close(); };
  $('#pCan').onclick = cerrar; d.oncancel = e => { e.preventDefault(); cerrar(); };
  if (pid) $('#pDel').onclick = async () => { if (!await ask('Eliminar prenda', `Se borrará “${p.nombre}”. Las ventas registradas se conservan.`)) return; d.close(); await del('P', pid); render(); toast('Prenda eliminada'); };
  async function guardar(){
    const nombre = $('#pN').value.trim(), marca = $('#pM').value; if (!nombre || !marca || marca === '__nuevo') return toast('Escribe el nombre y elige una marca');
    const tl = {}; TALLAS.forEach(t => { if (d.querySelector(`[data-t="${t}"]`).checked) tl[t] = Math.max(0, Math.round(num(d.querySelector(`[data-q="${t}"]`).value))); });
    if (!Object.keys(tl).length) return toast('Marca al menos una talla (o Unitalla)');
    const b = $('#pSave'); b.disabled = true; b.textContent = 'Guardando…';
    try { const ids = []; for (const f of fotos) { if (f.id) ids.push(f.id); else if (assets) { try { ids.push((await assets.upload(f.blob)).id); } catch { toast('No se pudo subir una foto'); } } else toast('Las fotos solo se pueden subir con permiso de edición'); }
      const q = {...p, id: pid || uid(), nombre, marca, genero: gen, categoria: $('#pCa').value === '__nuevo' ? '' : $('#pCa').value, color: $('#pCo').value.trim(),
        costo: num($('#pCost').value), precio: num($('#pPr').value), precioMayoreo: num($('#pMy').value), imgs: ids, creado: p.creado || Date.now()}; delete q.imgId; delete q.img;
      await setTallas(q, tl); d.close(); render(); toast('Prenda guardada'); }
    finally { b.disabled = false; b.textContent = 'Guardar'; } }
  $('#fP').onsubmit = e => { e.preventDefault(); guardar(); };
}
function pedirTexto(titulo){ return new Promise(r => { const d = $('#dcf'); $('#dcfT').textContent = titulo; $('#dcfM').innerHTML = '<input id="dcfIn" style="margin-top:4px">'; $('#dcfY').textContent = 'Añadir';
  const done = v => { d.close(); r(v); }; $('#dcfY').onclick = () => done(($('#dcfIn').value || '').trim()); $('#dcfN').onclick = () => done(''); d.oncancel = () => done('');
  d.showModal(); setTimeout(() => $('#dcfIn').focus(), 30); $('#dcfIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#dcfY').click(); } }; }); }
function reducir(file, max, q){ return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
  c.toBlob(b => b ? res(b) : rej(), 'image/jpeg', q); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('imagen')); }; im.src = u; }); }

/* ================================================================ ventas */
function tallasVenta(){ const p = S.P.find(x => x.id === $('#sP').value), d = p ? tallasDe(p) : {}, cur = $('#sT').value;
  $('#sT').innerHTML = Object.entries(d).map(([t, n]) => `<option value="${t}">${tNom(t)} · ${n} disp.</option>`).join('');
  const mismo = $('#sT').dataset.p === (p ? p.id : ''); $('#sT').dataset.p = p ? p.id : '';
  if (mismo && cur in d) $('#sT').value = cur; else { const c = Object.entries(d).find(([, n]) => n > 0); if (c) $('#sT').value = c[0]; } }
function precioSug(){ const p = S.P.find(x => x.id === $('#sP').value); if (p && document.activeElement !== $('#sU') && $('#sU').dataset.m !== '1') $('#sU').value = sugerido(p, sTipo); calcV(); }
let carrito = [];
const sugerido = (p, tipo) => tipo === 'mayoreo' ? may(p) : (+p.precio || 0);
const piezasDe = its => its.reduce((s, x) => s + (+x.cantidad || 0), 0);
const totalDe = its => its.reduce((s, x) => s + (+x.cantidad || 0) * (+x.precioUnit || 0), 0);
function itemActual(){ const p = S.P.find(x => x.id === $('#sP').value); if (!p) return null; const t = $('#sT').value || Object.keys(tallasDe(p))[0] || 'UNITALLA';
  return {productoId:p.id, nombre:p.nombre, marca:p.marca || '', color:p.color || '', talla:t, cantidad:Math.max(1, Math.round(num($('#sQ').value, 1))), precioUnit:num($('#sU').value), costoUnit:+p.costo || 0, manual:document.activeElement === $('#sU') || $('#sU').dataset.m === '1'}; }
function calcV(){
  const its = carrito.length ? carrito : [itemActual()].filter(Boolean), tot = totalDe(its), gan = its.reduce((s, x) => s + x.cantidad * (x.precioUnit - x.costoUnit), 0), n = piezasDe(its);
  $('#sTot').textContent = money(tot); $('#sG').textContent = 'Ganancia ' + money(gan); $('#sTotL').textContent = carrito.length ? `Total · ${n} ${n === 1 ? 'pieza' : 'piezas'}` : 'Total';
  $('#sGo').textContent = carrito.length ? `Guardar venta (${carrito.length} ${carrito.length === 1 ? 'prenda' : 'prendas'})` : 'Guardar venta';
  $('#sCart').innerHTML = carrito.map((x, i) => `<div class="li"><span class="grow">${x.cantidad} × ${esc(x.nombre)} <span class="note">${esc([x.marca, tNom(x.talla), money(x.precioUnit) + ' c/u'].filter(Boolean).join(' · '))}</span></span><b>${money(x.cantidad * x.precioUnit)}</b><button type="button" class="x" data-qc="${i}" aria-label="Quitar">✕</button></div>`).join(''); }
function setTipo(t){ sTipo = t; $('#sSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t));
  for (const x of carrito) { const p = S.P.find(y => y.id === x.productoId); if (p && !x.manual) x.precioUnit = sugerido(p, t); }
  $('#sU').dataset.m = ''; $('#sU').blur(); precioSug(); }
const autoMay = () => { const it = itemActual(); if (sTipo === 'menudeo' && piezasDe(carrito) + (it ? it.cantidad : 0) >= +CFG.min && +CFG.min > 0) setTipo('mayoreo'); };
$('#sSeg').onclick = e => { const b = e.target.closest('[data-t]'); if (b) setTipo(b.dataset.t); };
$('#sP').onchange = () => { tallasVenta(); $('#sU').dataset.m = ''; $('#sU').blur(); precioSug(); };
$('#sT').onchange = calcV;
$('#sQ').oninput = () => { autoMay(); calcV(); }; $('#sU').oninput = () => { $('#sU').dataset.m = '1'; calcV(); };
$('#sAdd').onclick = () => { const it = itemActual(); if (!it) return toast('Elige una prenda');
  const igual = carrito.find(x => x.productoId === it.productoId && x.talla === it.talla && x.precioUnit === it.precioUnit);
  if (igual) igual.cantidad += it.cantidad; else carrito.push(it);
  $('#sQ').value = 1; $('#sU').dataset.m = ''; autoMay(); precioSug(); toast(`Agregado: ${it.cantidad} × ${it.nombre}`); };
$('#sCart').onclick = e => { const b = e.target.closest('[data-qc]'); if (!b) return; carrito.splice(+b.dataset.qc, 1); if (!carrito.length && sTipo === 'mayoreo') setTipo('menudeo'); else calcV(); };
function nuevoFolio(){ const f = today().slice(2).replace(/-/g, ''), hoy = new Set(S.V.filter(v => v.folio && v.folio.startsWith(f)).map(v => v.folio)); let n = hoy.size + 1; while (hoy.has(f + '-' + pad(n))) n++; return f + '-' + pad(n); }
async function registrarVenta(items, tipo, cliente){
  if (!items.length) { toast('Agrega al menos una prenda'); return null; }
  const pide = {}; for (const x of items) { const k = x.productoId + '|' + x.talla; pide[k] = (pide[k] || 0) + x.cantidad; }
  const falta = Object.entries(pide).map(([k, q]) => { const [pid, t] = k.split('|'), p = S.P.find(y => y.id === pid), hay = p ? tallasDe(p)[t] || 0 : 0; return q > hay ? `${p ? p.nombre : '?'} (${tNom(t)}): pides ${q}, hay ${hay}` : null; }).filter(Boolean);
  if (falta.length && !await ask('Stock insuficiente', 'No alcanza el inventario de:\n' + falta.join('\n') + '\n\n¿Registrar la venta de todos modos?')) return null;
  const grupo = uid(), folio = nuevoFolio(), ts = Date.now(), fecha = today();
  for (const [i, x] of items.entries()) {
    await put('V', {id:uid(), fecha, ts:ts + i, productoId:x.productoId, nombre:x.nombre, marca:x.marca, categoria:(S.P.find(y => y.id === x.productoId) || {}).categoria || '', color:(S.P.find(y => y.id === x.productoId) || {}).color || '', talla:tNom(x.talla), tipo, cantidad:x.cantidad, precioUnit:x.precioUnit, costoUnit:x.costoUnit, total:x.cantidad * x.precioUnit, ganancia:x.cantidad * (x.precioUnit - x.costoUnit), cliente, grupo, folio});
    await moverTalla(x.productoId, x.talla, -x.cantidad); }
  return {grupo, folio, total:totalDe(items)}; }
$('#fSale').onsubmit = async e => { e.preventDefault();
  const its = carrito.length ? carrito : [itemActual()].filter(Boolean); if (!its.length) return toast('Elige una prenda');
  const r = await registrarVenta(its.map(x => ({...x})), sTipo, $('#sC').value.trim()); if (!r) return;
  carrito = []; $('#sQ').value = 1; $('#sC').value = ''; $('#sU').dataset.m = ''; setTipo('menudeo'); tallasVenta(); render(); toast('Venta registrada: ' + money(r.total));
  dlgTicket(ticketDeGrupo(r.grupo)); };
const enPer = (v, per = $('#per').value) => { const f = v.fecha || ''; return per === 'todo' || (per === 'hoy' ? f === today() : per === 'mes' ? f.slice(0, 7) === today().slice(0, 7) : f >= addDays(-6)); };
$('#per').onchange = () => rVentas();
function rVentas(){
  $('#dlCliV').innerHTML = clientes().map(c => `<option value="${esc(c)}">`).join(''); calcV();
  const vs = S.V.filter(v => enPer(v)).sort((a, b) => (b.ts || 0) - (a.ts || 0)), tot = vs.reduce((s, v) => s + (+v.total || 0), 0), gan = vs.reduce((s, v) => s + (+v.ganancia || 0), 0);
  $('#sk').innerHTML = [['Vendido', money(tot)], ['Ganancia', money(gan)], ['Margen', pct(tot ? gan / tot : null)], ['Piezas', vs.reduce((s, v) => s + (+v.cantidad || 0), 0)],
    ['De mayoreo', pct(tot ? vs.filter(v => v.tipo === 'mayoreo').reduce((s, v) => s + (+v.total || 0), 0) / tot : null)]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  const by = {}; vs.forEach(v => { const k = v.marca || 'Sin marca'; by[k] = (by[k] || 0) + (+v.ganancia || 0); }); const arr = Object.entries(by).sort((a, b) => b[1] - a[1]), mx = Math.max(1, ...arr.map(x => Math.abs(x[1])));
  $('#gBars').innerHTML = arr.length ? arr.map(([k, g]) => `<div class="brow"><span>${esc(k)}</span><div class="btrack"><div class="bfill" style="width:${Math.max(2, Math.abs(g) / mx * 100)}%${g < 0 ? ';background:var(--bad)' : ''}"></div></div><b class="num">${money(g)}</b></div>`).join('') : '<p class="note">Sin ventas en este periodo.</p>';
  $('#vB').innerHTML = vs.map(v => `<tr><td>${fmtF(v.fecha)}</td><td>${esc(v.nombre)}<div class="note">${esc(v.marca)}</div></td><td>${esc(v.talla)}</td><td>${TIPO[v.tipo] || 'Menudeo'}</td><td class="num">${+v.cantidad || 0}</td>
    <td class="num">${money(v.total)}</td><td class="num">${money(v.ganancia)}</td><td>${esc(v.cliente)}</td><td style="white-space:nowrap"><button class="sm" data-tk="${esc(v.id)}">Ticket</button> <button class="sm dang" data-dv="${esc(v.id)}">Borrar</button></td></tr>`).join('') || '<tr><td colspan="9" class="note">Sin ventas en este periodo.</td></tr>';
}
$('#vB').onclick = async e => { const tk = e.target.closest('[data-tk]'); if (tk) { const v = S.V.find(x => x.id === tk.dataset.tk); if (v) dlgTicket(v.cuentaId && S.C.some(c => c.id === v.cuentaId) ? ticketDeCuenta(S.C.find(c => c.id === v.cuentaId)) : ticketDeGrupo(v.grupo || v.id)); return; }
  const b = e.target.closest('[data-dv]'); if (!b) return; const v = S.V.find(x => x.id === b.dataset.dv); if (!v) return;
  if (v.cuentaId) return ask('Venta a pagos', 'Esta venta se registró al liquidarse una cuenta de Seguimiento de ventas. Para cambiarla, borra el abono o la cuenta desde ahí.', 'Entendido');
  if (!await ask('Borrar venta', `Se borrará la venta de ${v.cantidad} × ${v.nombre} y las piezas regresan al stock.`)) return;
  await del('V', v.id); const t = String(v.talla || '').toUpperCase(); await moverTalla(v.productoId, TALLAS.includes(t) ? t : '', +v.cantidad || 0); render(); toast('Venta borrada'); };

/* ================================================================ seguimiento de ventas */
const itemsDe = c => Array.isArray(c.items) ? c.items : (() => { try { return JSON.parse(c.items || '[]'); } catch { return []; } })();
const abonosDe = cid => S.A.filter(a => a.cuentaId === cid).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.ts || 0) - (b.ts || 0));
const recsDe = cid => S.R.filter(r => r.cuentaId === cid).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
function infoC(c){ const ab = abonosDe(c.id).reduce((s, a) => s + (+a.monto || 0), 0); const pend = recsDe(c.id).filter(r => !r.hecho); return {ab, saldo:(+c.total || 0) - ab, prox:pend[0]}; }
const EST = {abierta:['Pendiente', 'var(--warn)', 'var(--warnS)'], liquidada:['Liquidada', 'var(--ok)', 'var(--okS)'], cancelada:['Cancelada', 'var(--mut)', 'var(--soft)']};
$('#sgF').onchange = () => rSeg();
function rSeg(){
  const ab = S.C.filter(c => c.estado === 'abierta'), lim = addDays(7);
  $('#sgK').innerHTML = [['Cuentas abiertas', ab.length], ['Por cobrar', money(ab.reduce((s, c) => s + Math.max(0, infoC(c).saldo), 0))],
    ['Cobrado este mes', money(S.A.filter(a => (a.fecha || '').slice(0, 7) === today().slice(0, 7)).reduce((s, a) => s + (+a.monto || 0), 0))],
    ['Recordatorios (7 días)', S.R.filter(r => !r.hecho && r.fecha <= lim && (S.C.find(c => c.id === r.cuentaId) || {}).estado === 'abierta').length]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  const f = {Abiertas:'abierta', Liquidadas:'liquidada', Canceladas:'cancelada'}[$('#sgF').value];
  const cs = S.C.filter(c => !f || c.estado === f).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.creado || 0) - (a.creado || 0));
  if (sgSel && !cs.some(c => c.id === sgSel)) sgSel = null; if (!sgSel && cs.length && innerWidth > 900) sgSel = cs[0].id;
  $('#sgL').innerHTML = cs.map(c => { const i = infoC(c), e = EST[c.estado] || EST.abierta, venc = c.estado === 'abierta' && i.prox && i.prox.fecha < today();
    return `<button class="ac" data-c="${esc(c.id)}" aria-current="${c.id === sgSel}"><span class="n">${esc(c.cliente)}</span><span class="s" style="color:${c.estado === 'abierta' ? 'var(--bad)' : 'var(--ok)'}">${c.estado === 'abierta' ? money(Math.max(0, i.saldo)) : money(c.total)}</span>
      <span class="m">${fmtF(c.fecha)} · ${money(i.ab)} de ${money(c.total)}${c.estado === 'abierta' && i.prox ? ` · <b style="color:${venc ? 'var(--bad)' : 'inherit'}">cobro ${fmtF(i.prox.fecha)}</b>` : ''}</span>
      <span class="pill" style="color:${e[1]};background:${e[2]}">${e[0]}</span></button>`; }).join('') || `<div class="empty">${S.C.length ? 'No hay cuentas en esta vista.' : 'Registra una “Nueva venta a pagos” para llevar los abonos de tus clientes.'}</div>`;
  rDet();
}
$('#sgL').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; sgSel = b.dataset.c; rSeg(); if (innerWidth <= 900) $('#sgD').scrollIntoView({behavior:'smooth'}); };
function rDet(){
  const c = S.C.find(x => x.id === sgSel), box = $('#sgD');
  if (!c) { box.innerHTML = '<p class="note" style="margin:0">Elige un cliente para ver sus abonos y recordatorios.</p>'; return; }
  const i = infoC(c), e = EST[c.estado] || EST.abierta, fr = +c.total > 0 ? Math.min(1, Math.max(0, i.ab / +c.total)) : 0, ab = c.estado === 'abierta';
  box.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h3 style="font-size:20px">${esc(c.cliente)}</h3><span class="row" style="gap:8px;align-items:center"><button class="sm" id="bTkC">Ticket</button><span class="pill" style="color:${e[1]};background:${e[2]}">${e[0]}</span></span></div>
    <p class="note" style="margin:2px 0 10px">${esc([c.telefono, 'Desde ' + fmtF(c.fecha)].filter(Boolean).join(' · '))}</p>
    <div class="tot" style="display:block"><div class="row" style="justify-content:space-between;align-items:baseline"><span>Abonado ${money(i.ab)} de ${money(c.total)}</span><b style="color:${ab && i.saldo > .005 ? 'var(--bad)' : 'var(--ok)'}">Saldo ${money(Math.max(0, i.saldo))}</b></div>
    <div class="prog" style="margin-top:8px"><i style="width:${fr * 100}%"></i></div></div>
    <h4>Prendas</h4>${itemsDe(c).map(it => `<div class="li"><span class="grow">${+it.cantidad} × ${esc(it.nombre)}${it.talla ? ` (${esc(it.talla)})` : ''}</span><span class="note">${money(+it.precioUnit * +it.cantidad)}</span></div>`).join('')}
    ${c.notas ? `<p class="note" style="margin:4px 0 0">${esc(c.notas)}</p>` : ''}
    <h4>Abonos ${ab ? '<button class="sm pri" id="bAbono">Registrar abono</button>' : ''}</h4>
    ${abonosDe(c.id).map(a => `<div class="li"><span class="note" style="width:84px">${fmtF(a.fecha)}</span><b>${money(a.monto)}</b><span class="grow note">${esc(a.nota)}</span>${c.estado !== 'cancelada' ? `<button class="x" data-da="${esc(a.id)}" aria-label="Borrar abono">✕</button>` : ''}</div>`).join('') || '<p class="note">Sin abonos todavía.</p>'}
    <h4>Recordatorios de cobro ${ab ? '<button class="sm pri" id="bRec">Nuevo recordatorio</button>' : ''}</h4>
    ${recsDe(c.id).map(r => { const v = !r.hecho && r.fecha < today(); return `<div class="li"><input type="checkbox" data-hr="${esc(r.id)}" ${r.hecho ? 'checked' : ''} aria-label="Hecho">
      <span class="grow" style="color:${r.hecho ? 'var(--mut)' : v ? 'var(--bad)' : 'inherit'}">${fmtF(r.fecha)} ${esc(r.hora)} · ${esc(r.texto)}</span>
      <button class="sm" data-cal="${esc(r.id)}" title="Agregar al calendario">📅</button><button class="x" data-dr="${esc(r.id)}" aria-label="Borrar">✕</button></div>`; }).join('') || '<p class="note">Sin recordatorios. Crea uno y agrégalo a tu calendario.</p>'}
    <div class="row" style="justify-content:space-between;margin-top:20px">${ab ? '<button id="bCanC">Cancelar venta</button>' : '<span></span>'}<button class="dang" id="bDelC">Eliminar</button></div>`;
  if (ab) { $('#bAbono').onclick = () => dlgAbono(c.id); $('#bRec').onclick = () => dlgRec(c.id); $('#bCanC').onclick = () => cancelarC(c.id); }
  $('#bDelC').onclick = () => eliminarC(c.id); $('#bTkC').onclick = () => dlgTicket(ticketDeCuenta(c));
}
$('#sgD').addEventListener('click', async e => {
  const a = e.target.closest('[data-da]'), r = e.target.closest('[data-dr]'), k = e.target.closest('[data-cal]');
  if (a) { const x = S.A.find(y => y.id === a.dataset.da); if (x && await ask('Borrar abono', `¿Borrar el abono de ${money(x.monto)} del ${fmtF(x.fecha)}?`)) { await del('A', x.id); await revisarLiq(x.cuentaId); render(); } }
  if (r && await ask('Borrar recordatorio', '¿Borrar este recordatorio? Si ya lo agregaste a tu calendario, bórralo también ahí.')) { await del('R', r.dataset.dr); render(); }
  if (k) { const x = S.R.find(y => y.id === k.dataset.cal); if (x) dlgCalendario(x); } });
$('#sgD').addEventListener('change', async e => { const h = e.target.closest('[data-hr]'); if (!h) return; const x = S.R.find(y => y.id === h.dataset.hr); if (x) { await put('R', {...x, hecho: h.checked ? 1 : 0}); render(); } });
async function revisarLiq(cid){
  const c = S.C.find(x => x.id === cid); if (!c || c.estado === 'cancelada') return; const i = infoC(c);
  if (c.estado === 'abierta' && i.saldo <= .005) {
    const fecha = abonosDe(cid).map(a => a.fecha).sort().pop() || today(), its = itemsDe(c), bruto = its.reduce((s, x) => s + +x.precioUnit * +x.cantidad, 0), fac = bruto > 0 ? (+c.total || 0) / bruto : 0;
    for (const x of its) { const pu = Math.round(+x.precioUnit * fac * 100) / 100, q = +x.cantidad, co = +x.costoUnit || 0;
      await put('V', {id:uid(), fecha, ts:Date.now(), productoId:x.productoId, nombre:x.nombre, marca:x.marca || '', talla:x.talla || '', tipo:'plazos', cantidad:q, precioUnit:pu, costoUnit:co, total:pu * q, ganancia:(pu - co) * q, cliente:c.cliente, cuentaId:cid}); }
    await put('C', {...c, estado:'liquidada', liquidada:fecha}); for (const r of recsDe(cid)) if (!r.hecho) await put('R', {...r, hecho:1});
    toast(`¡${c.cliente} liquidó! La venta ya cuenta en Ventas`);
  } else if (c.estado === 'liquidada' && i.saldo > .005) { for (const v of S.V.filter(v => v.cuentaId === cid)) await del('V', v.id); await put('C', {...c, estado:'abierta', liquidada:null}); }
}
async function regresarStock(c){ if (!c.descontado) return; for (const x of itemsDe(c)) { const t = String(x.talla || '').toUpperCase(); if (S.P.some(p => p.id === x.productoId)) await moverTalla(x.productoId, TALLAS.includes(t) ? t : '', +x.cantidad); } }
async function cancelarC(cid){ const c = S.C.find(x => x.id === cid), i = infoC(c);
  if (!await ask('Cancelar venta', `¿Cancelar la venta a pagos de ${c.cliente}?${c.descontado ? '\n\nLas prendas regresan al inventario.' : ''}${i.ab ? `\n\nYa abonó ${money(i.ab)}: los abonos quedan anotados para que sepas cuánto devolver.` : ''}`)) return;
  await regresarStock(c); await put('C', {...c, estado:'cancelada', descontado:0}); render(); toast('Venta cancelada'); }
async function eliminarC(cid){ const c = S.C.find(x => x.id === cid);
  if (!await ask('Eliminar', `¿Eliminar por completo la cuenta de ${c.cliente}, con sus abonos y recordatorios?${c.estado === 'abierta' && c.descontado ? '\n\nLas prendas regresan al inventario.' : ''}${c.estado === 'liquidada' ? '\n\nTambién se quita de Ventas la venta registrada al liquidarse.' : ''}`)) return;
  if (c.estado === 'abierta') await regresarStock(c);
  for (const x of abonosDe(cid)) await del('A', x.id); for (const x of recsDe(cid)) await del('R', x.id); for (const v of S.V.filter(v => v.cuentaId === cid)) await del('V', v.id);
  await del('C', cid); sgSel = null; render(); toast('Cuenta eliminada'); }
const parseF = t => { t = (t || '').trim(); let m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; } return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null; };
function clientes(){ return [...new Set([...S.C.map(c => c.cliente), ...S.V.map(v => v.cliente)].filter(Boolean))].sort((a, b) => a.localeCompare(b)); }
$('#bCta').onclick = () => dlgCuenta();
function dlgCuenta(){
  if (!S.P.length) return toast('Primero agrega prendas al inventario');
  const ps = ordenP(), items = []; let manual = false;
  const d = abrirDlg(`<form method="dialog" id="fC"><div class="dlg"><h3>Nueva venta a pagos</h3>
    <label>Cliente<input id="cCli" list="dlCli" required autocomplete="off"><datalist id="dlCli">${clientes().map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <label>Teléfono (opcional)<input id="cTel" inputmode="tel"></label><label>Fecha<input id="cFec" type="date" value="${today()}"></label><span></span>
    <div class="full panel" style="margin:0;background:var(--soft)"><h3 style="font-size:14px">Agregar prendas <span class="note" style="font-weight:400">· elige una, dale a Agregar y repite con todas las que quieras</span></h3><div class="g2">
      <label class="full">Prenda<select id="cP">${ps.map(p => `<option value="${esc(p.id)}">${esc(p.marca)} · ${esc(p.nombre)}${p.color ? ' · ' + esc(p.color) : ''}</option>`).join('')}</select></label>
      <label>Talla<select id="cT"></select></label><label>Cantidad<input id="cQ" type="number" min="1" value="1" inputmode="numeric"></label>
      <label>Precio c/u<input id="cU" type="number" min="0" step="0.01" inputmode="decimal"></label><button type="button" class="pri" id="cAdd" style="align-self:end">+ Agregar a la lista</button></div></div>
    <p class="full note" id="cCnt" style="margin:0 0 -6px;font-weight:600">Prendas de esta venta</p><div class="full card scroll"><table><thead><tr><th>Prenda</th><th>Talla</th><th class="num">Cant.</th><th class="num">Subtotal</th><th></th></tr></thead><tbody id="cIt"></tbody></table></div>
    <label>Total acordado<input id="cTot" type="number" min="0" step="0.01" inputmode="decimal"></label><label>Enganche / primer abono<input id="cEng" type="number" min="0" step="0.01" inputmode="decimal"></label>
    <label class="full">Notas (opcional)<input id="cNota" placeholder="Paga cada quincena, etc."></label>
    <label class="ck full"><input type="checkbox" id="cDesc" checked> Descontar las prendas del inventario (quedan apartadas para el cliente)</label>
    <label class="ck full"><input type="checkbox" id="cRec" checked> Programar recordatorio de cobro al guardar</label>
  </div><div class="dact"><button type="button" id="cCan">Cancelar</button><button class="pri">Guardar</button></div></form>`);
  const tallasP = () => { const p = ps.find(x => x.id === $('#cP').value), dd = tallasDe(p); $('#cT').innerHTML = Object.entries(dd).map(([t, n]) => `<option value="${t}">${tNom(t)} · ${n} disp.</option>`).join('');
    const c = Object.entries(dd).find(([, n]) => n > 0); if (c) $('#cT').value = c[0]; $('#cU').value = +p.precio || 0; };
  $('#cP').onchange = tallasP; tallasP();
  const pinta = () => { $('#cIt').innerHTML = items.map((x, i) => `<tr><td>${esc(x.nombre)}</td><td>${esc(x.talla)}</td><td class="num">${x.cantidad}</td><td class="num">${money(x.precioUnit * x.cantidad)}</td><td><button type="button" class="x" data-q="${i}">✕</button></td></tr>`).join('') || '<tr><td colspan="5" class="note">Agrega al menos una prenda.</td></tr>';
    $('#cCnt').textContent = items.length ? `Prendas de esta venta: ${items.length} (${piezasDe(items)} piezas)` : 'Prendas de esta venta';
    if (!manual) $('#cTot').value = items.reduce((s, x) => s + x.precioUnit * x.cantidad, 0); };
  pinta();
  $('#cAdd').onclick = () => { const p = ps.find(x => x.id === $('#cP').value), t = $('#cT').value || 'UNITALLA';
    items.push({productoId:p.id, nombre:p.nombre, marca:p.marca, talla:tNom(t), cantidad:Math.max(1, Math.round(num($('#cQ').value, 1))), precioUnit:num($('#cU').value), costoUnit:+p.costo || 0}); pinta(); $('#cQ').value = 1; toast(`Agregado: ${p.nombre}. Puedes agregar otra prenda`); };
  $('#cIt').onclick = e => { const b = e.target.closest('[data-q]'); if (b) { items.splice(+b.dataset.q, 1); pinta(); } };
  $('#cTot').oninput = () => manual = true; $('#cCan').onclick = () => d.close();
  $('#fC').onsubmit = async e => { e.preventDefault(); const nombre = $('#cCli').value.trim(), fecha = $('#cFec').value || today(), total = num($('#cTot').value);
    if (!nombre) return toast('Escribe el nombre del cliente'); if (!items.length) return toast('Agrega al menos una prenda con “Agregar”'); if (total <= 0) return toast('El total debe ser mayor a cero');
    const desc = $('#cDesc').checked;
    if (desc) { const falta = items.filter(x => x.cantidad > (tallasDe(S.P.find(p => p.id === x.productoId) || {})[x.talla.toUpperCase()] || 0)).map(x => `${x.nombre} (${x.talla})`);
      if (falta.length && !await ask('Stock insuficiente', 'No alcanza el inventario de:\n' + falta.join('\n') + '\n\n¿Guardar de todos modos?')) return; }
    const cid = uid(); await put('C', {id:cid, cliente:nombre, telefono:$('#cTel').value.trim(), fecha, items, total, notas:$('#cNota').value.trim(), estado:'abierta', descontado:desc ? 1 : 0, creado:Date.now()});
    if (desc) for (const x of items) await moverTalla(x.productoId, x.talla.toUpperCase(), -x.cantidad);
    const eng = num($('#cEng').value); if (eng > 0) await put('A', {id:uid(), cuentaId:cid, fecha, monto:eng, nota:'Enganche', ts:Date.now()});
    await revisarLiq(cid); const rec = $('#cRec').checked; d.close(); sgSel = cid; $('#sgF').value = 'Abiertas'; location.hash = 'seguimiento'; render(); toast('Venta a pagos guardada');
    if (rec && S.C.find(x => x.id === cid).estado === 'abierta') setTimeout(() => dlgRec(cid), 60); };
}
function dlgAbono(cid){ const c = S.C.find(x => x.id === cid), saldo = infoC(c).saldo;
  const d = abrirDlg(`<form method="dialog" id="fA"><div class="dlg"><h3>Abono de ${esc(c.cliente)}</h3><p class="note full" style="margin:0">Saldo pendiente: <b>${money(saldo)}</b></p>
    <label>Monto<input id="aM" type="number" min="0" step="0.01" inputmode="decimal" required></label><label>Fecha<input id="aF" type="date" value="${today()}"></label>
    <div class="full"><button type="button" class="sm" id="aLiq">Liquidar (${money(saldo)})</button></div><label class="full">Nota (efectivo, transferencia…)<input id="aN"></label>
  </div><div class="dact"><button type="button" id="aCan">Cancelar</button><button class="pri">Guardar abono</button></div></form>`);
  $('#aLiq').onclick = () => $('#aM').value = Math.round(saldo * 100) / 100; $('#aCan').onclick = () => d.close(); setTimeout(() => $('#aM').focus(), 30);
  $('#fA').onsubmit = async e => { e.preventDefault(); const m = num($('#aM').value); if (m <= 0) return toast('Escribe cuánto abonó');
    if (m > saldo + .005 && !await ask('Abono mayor al saldo', `El abono (${money(m)}) es mayor al saldo (${money(saldo)}). ¿Guardarlo así?`)) return;
    await put('A', {id:uid(), cuentaId:cid, fecha:$('#aF').value || today(), monto:m, nota:$('#aN').value.trim(), ts:Date.now()}); d.close(); await revisarLiq(cid); render();
    if (S.C.find(x => x.id === cid).estado === 'abierta') toast(`Abono de ${money(m)} registrado`); }; }
const AVISOS = [['1 hora antes', 60], ['1 día antes', 1440], ['15 minutos antes', 15], ['A la hora', 0], ['Sin aviso', -1]];
function dlgRec(cid){ const c = S.C.find(x => x.id === cid);
  const d = abrirDlg(`<form method="dialog" id="fR"><div class="dlg"><h3>Recordatorio de cobro</h3>
    <label>Fecha<input id="rF" type="date" value="${addDays(7)}"></label><label>Hora<input id="rH" type="time" value="10:00"></label>
    <div class="full row">${[['En 1 semana', 7], ['En 15 días', 15], ['En 1 mes', 30]].map(([t, n]) => `<button type="button" class="sm" data-d="${n}">${t}</button>`).join('')}</div>
    <label class="full">Texto<input id="rT" value="${esc('Cobrar abono a ' + c.cliente)}"></label><label>Aviso<select id="rA">${AVISOS.map(([t, m]) => `<option value="${m}">${t}</option>`).join('')}</select></label>
  </div><div class="dact"><button type="button" id="rCan">Cancelar</button><button class="pri">Guardar y agregar al calendario</button></div></form>`);
  d.querySelectorAll('[data-d]').forEach(b => b.onclick = () => $('#rF').value = addDays(+b.dataset.d)); $('#rCan').onclick = () => d.close();
  $('#fR').onsubmit = async e => { e.preventDefault(); const r = {id:uid(), cuentaId:cid, fecha:$('#rF').value || addDays(7), hora:$('#rH').value || '10:00', texto:$('#rT').value.trim() || 'Cobrar abono a ' + c.cliente, aviso:+$('#rA').value, hecho:0};
    await put('R', r); d.close(); render(); dlgCalendario(r); }; }
function icsDe(r){ const c = S.C.find(x => x.id === r.cuentaId) || {}, [h, mi] = (r.hora || '10:00').split(':'), ini = r.fecha.replace(/-/g, '') + 'T' + pad(h) + pad(mi) + '00';
  const f = new Date(r.fecha + 'T' + pad(h) + ':' + pad(mi) + ':00'); f.setMinutes(f.getMinutes() + 30); const fin = isoDate(f).replace(/-/g, '') + 'T' + pad(f.getHours()) + pad(f.getMinutes()) + '00';
  const tx = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'), notas = `Cliente: ${c.cliente || ''}${c.telefono ? ' · Tel. ' + c.telefono : ''}\nSaldo: ${money(infoC(c).saldo)}\n(DROPBY · Seguimiento de ventas)`;
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DROPBY//Seguimiento//ES', 'BEGIN:VEVENT', 'UID:' + r.id + '@dropby', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
    'DTSTART:' + ini, 'DTEND:' + fin, 'SUMMARY:' + tx('DROPBY · ' + r.texto), 'DESCRIPTION:' + tx(notas)];
  if (+r.aviso >= 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + tx(r.texto), 'TRIGGER:-PT' + (+r.aviso) + 'M', 'END:VALARM'); L.push('END:VEVENT', 'END:VCALENDAR');
  return {ics:L.join('\r\n') + '\r\n', ini, fin, notas}; }
function dlgCalendario(r){ const {ini, fin, notas} = icsDe(r);
  const g = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('DROPBY · ' + r.texto) + '&dates=' + ini + '/' + fin + '&details=' + encodeURIComponent(notas);
  abrirDlg(`<div class="dlg"><h3>Agregar al calendario</h3><p class="full" style="margin:0">${fmtF(r.fecha)} a las ${esc(r.hora)} · ${esc(r.texto)}</p>
    <p class="note full" style="margin:0"><b>Calendario de Apple:</b> toca el botón y elige Calendario (en el iPhone, o Guardar en Archivos y ábrelo); se agrega con su aviso incluido.</p>
    <button class="pri full" id="kIcs">Agregar a Calendario</button>
    <p class="note full" style="margin:0"><b>Google Calendar:</b> se abre con el evento listo para guardar.</p>
    <a class="full" href="${esc(g)}" target="_blank" rel="noopener" style="text-align:center;font-weight:650;color:var(--ink)">Abrir en Google Calendar</a></div>
    <div class="dact"><button id="kOk">Listo</button></div>`);
  $('#kIcs').onclick = () => bajar('recordatorio-' + r.fecha + '.ics', icsDe(r).ics); $('#kOk').onclick = () => dlg.close(); }

/* ================================================================ mayoreo */
function rMay(skip){
  for (const [id, k] of [['#cDesc', 'desc'], ['#cMin', 'min'], ['#cMarg', 'marg'], ['#cCont', 'cont']]) if ($(id) !== skip) $(id).value = CFG[k] ?? '';
  if ($('#mD') !== skip && !$('#mD').dataset.t) $('#mD').value = CFG.desc;
  const cnt = {ok:0, warn:0, bad:0};
  $('#mB').innerHTML = ordenP().map(p => { const w = may(p), m = margen(w, p.costo), st = estado(m); if (st) cnt[st]++;
    return `<tr><td>${esc(p.nombre)}<div class="note">${esc(p.marca)}</div></td><td class="num">${money(p.costo)}</td><td class="num">${money(p.precio)}</td><td class="num">${money(w)}${+p.precioMayoreo > 0 ? '<div class="note">propio</div>' : ''}</td>
      <td class="num">${money(w - (+p.costo || 0))}</td><td class="num"><span class="mg ${st}">${pct(m)}</span></td><td><span class="mg ${st}">${{ok:'Rentable', warn:'Margen bajo', bad:'Pérdida'}[st] || '—'}</span></td></tr>`; }).join('') || '<tr><td colspan="7" class="note">Sin prendas.</td></tr>';
  const t = Math.max(1, cnt.ok + cnt.warn + cnt.bad);
  $('#mBars').innerHTML = [['Rentables', cnt.ok, 'var(--ok)'], ['Margen bajo', cnt.warn, 'var(--warn)'], ['Con pérdida', cnt.bad, 'var(--bad)']].map(([a, n, c]) => `<div class="brow"><span>${a}</span><div class="btrack"><div class="bfill" style="width:${n / t * 100}%;background:${c}"></div></div><b class="num">${n}</b></div>`).join('')
    + `<p class="note" style="margin:0">Margen mínimo aceptable: ${+CFG.marg}%. Mayoreo desde ${+CFG.min} piezas.</p>`;
  tallasMay(); rPedido(); sim(); }
function sim(){ const p = S.P.find(x => x.id === $('#mP').value); if (!p) { $('#mOut').innerHTML = ''; return; }
  const q = Math.max(1, num($('#mQ').value, 1)), dd = num($('#mD').value), u = Math.round((+p.precio || 0) * (1 - dd / 100)), m = margen(u, p.costo), st = estado(m), brk = +p.costo > 0 && +p.precio > 0 ? Math.floor((1 - p.costo / p.precio) * 100) : null;
  $('#mOut').innerHTML = `<div class="sk" style="margin:0;grid-template-columns:repeat(2,minmax(0,1fr))"><div><span>Precio por pieza</span><b>${money(u)}</b></div><div><span>Total del pedido</span><b>${money(u * q)}</b></div>
    <div><span>Tu ganancia</span><b style="color:var(--${st || 'ink'})">${money((u - (+p.costo || 0)) * q)}</b></div><div><span>Margen</span><b style="color:var(--${st || 'ink'})">${pct(m)}</b></div></div>
    <p class="note">${q < +CFG.min ? `Por debajo del mínimo de mayoreo (${+CFG.min} pzas). ` : ''}${q > stockDe(p) ? `Solo hay ${stockDe(p)} en stock. ` : ''}${brk != null ? `El descuento máximo antes de perder dinero es ${brk}%.` : ''}</p>`; }
for (const [id, k, n] of [['#cDesc', 'desc', 1], ['#cMin', 'min', 1], ['#cMarg', 'marg', 1], ['#cCont', 'cont', 0]]) $(id).addEventListener('input', e => { CFG[k] = n ? num(e.target.value) : e.target.value; saveCfg(); if (k !== 'cont') rMay(e.target); });
$('#mP').onchange = () => { tallasMay(); sim(); }; $('#mQ').oninput = sim; $('#mD').oninput = e => { e.target.dataset.t = 1; sim(); };

/* ================================================================ tickets */
const MOVIL = matchMedia('(pointer:coarse)').matches;
function horaDe(ts){ if (!ts) return ''; const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function ticketDeGrupo(g){ const vs = S.V.filter(v => (v.grupo || v.id) === g).sort((a, b) => (a.ts || 0) - (b.ts || 0)); const v = vs[0] || {};
  return {titulo:'Ticket de venta', folio:v.folio || '', fecha:v.fecha, hora:horaDe(v.ts), cliente:v.cliente, tipo:TIPO[v.tipo] || 'Menudeo',
    items:vs.map(x => ({productoId:x.productoId, categoria:x.categoria, color:x.color, nombre:x.nombre, marca:x.marca, talla:x.talla, cantidad:+x.cantidad || 0, precioUnit:+x.precioUnit || 0})), total:vs.reduce((s, x) => s + (+x.total || 0), 0), pie:'¡Gracias por tu compra!'}; }
function ticketDeCuenta(c){ const i = infoC(c), its = itemsDe(c);
  return {titulo:{abierta:'Nota de venta a pagos', liquidada:'Ticket de venta · Liquidada', cancelada:'Venta cancelada'}[c.estado] || 'Nota de venta', folio:c.folio || 'P-' + String(c.id).slice(0, 6).toUpperCase(),
    fecha:c.fecha, cliente:c.cliente, telefono:c.telefono, tipo:'A pagos', items:its.map(x => ({productoId:x.productoId, categoria:x.categoria, color:x.color, nombre:x.nombre, marca:x.marca, talla:x.talla, cantidad:+x.cantidad || 0, precioUnit:+x.precioUnit || 0})),
    total:+c.total || 0, abonos:abonosDe(c.id).map(a => ({fecha:a.fecha, monto:+a.monto || 0})), abonado:i.ab, saldo:Math.max(0, i.saldo), cancelada:c.estado === 'cancelada',
    pie:c.estado === 'abierta' ? '¡Gracias por tu preferencia!' : '¡Gracias por tu compra!'}; }
async function fotoTk(it){ const p = S.P.find(x => x.id === it.productoId), id = p && fotosDe(p)[0]; if (!id) return null;
  try { const b = await blobUrl(id), u = URL.createObjectURL(b); return await new Promise(r => { const im = new Image(); im.onload = () => { URL.revokeObjectURL(u); r(im); }; im.onerror = () => { URL.revokeObjectURL(u); r(null); }; im.src = u; }); } catch { return null; } }
const nomTk = it => { const m = String(it.marca || '').trim(); return (m && !/^gen[eé]ric[oa]s?$/i.test(m) ? m + ' - ' : '') + (it.nombre || ''); };
function detalleTk(it){ const p = S.P.find(x => x.id === it.productoId) || {};
  return [it.categoria || p.categoria, it.color || p.color, it.talla ? tNom(it.talla) : ''].map(v => String(v || '').trim()).filter(Boolean).join('-').toLowerCase(); }
async function ticketPng(t){
  const W = 820, P = 56, SC = 2, F = '"Helvetica Neue",Helvetica,Arial,sans-serif', bruto = totalDe(t.items), n = piezasDe(t.items);
  const c = document.createElement('canvas'); c.width = W * SC; c.height = (900 + t.items.length * 116 + (t.abonos || []).length * 32) * SC;
  const x = c.getContext('2d'); x.scale(SC, SC); x.fillStyle = '#fff'; x.fillRect(0, 0, W, c.height); x.textBaseline = 'alphabetic';
  const txt = (s, X, Y, o = {}) => { x.font = `${o.w || 400} ${o.s || 20}px ${F}`; x.fillStyle = o.c || '#111'; x.textAlign = o.a || 'left'; x.fillText(s, X, Y); };
  const fit = (s, max, font) => { x.font = font; s = String(s ?? ''); if (x.measureText(s).width <= max) return s; while (s.length > 1 && x.measureText(s + '…').width > max) s = s.slice(0, -1); return s + '…'; };
  const corte = Y => { x.strokeStyle = '#c7c9cf'; x.lineWidth = 1.5; x.setLineDash([7, 6]); x.beginPath(); x.moveTo(P, Y); x.lineTo(W - P, Y); x.stroke(); x.setLineDash([]); };
  const fila = (a, b, Y, o = {}) => { txt(a, P, Y, {s:o.s || 20, c:o.lc || '#6b7280', w:o.lw}); txt(b, W - P, Y, {s:o.s || 20, w:o.w || 600, a:'right', c:o.c}); };
  let y = 44;
  try { const L = await logo('#111111'), im = await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = L.d; }); const h = 96, w = h * L.ar; x.drawImage(im, (W - w) / 2, y, w, h); y += h + 46; }
  catch { txt('DROPBY', W / 2, y + 60, {s:56, w:800, a:'center'}); y += 110; }
  txt(t.titulo, W / 2, y, {s:30, w:700, a:'center', c:t.cancelada ? '#b42318' : '#111'}); y += 36;
  txt([t.folio ? 'Folio ' + t.folio : '', fmtF(t.fecha || today()) + (t.hora ? ' · ' + t.hora : '')].filter(Boolean).join('   ·   '), W / 2, y, {s:19, c:'#6b7280', a:'center'}); y += 34;
  corte(y); y += 40;
  for (const [a, b] of [['Cliente', t.cliente], ['Teléfono', t.telefono], ['Tipo de venta', t.tipo]]) if (b) { fila(a, fit(b, W - 2 * P - 200, `600 20px ${F}`), y); y += 32; }
  if (t.cliente || t.telefono || t.tipo) { y += 4; corte(y); y += 40; }
  const TH = 92, fotos = await Promise.all(t.items.map(it => fotoTk(it)));
  for (const [k, it] of t.items.entries()) { const sub = money(it.cantidad * it.precioUnit), X = P + TH + 22, top = y - 22, im = fotos[k];
    x.save(); x.beginPath(); x.roundRect ? x.roundRect(P, top, TH, TH, 12) : x.rect(P, top, TH, TH); x.clip();
    if (im) { const r = Math.max(TH / im.width, TH / im.height), dw = im.width * r, dh = im.height * r; x.drawImage(im, P + (TH - dw) / 2, top + (TH - dh) * .4, dw, dh); }
    else { x.fillStyle = '#f1f2f4'; x.fillRect(P, top, TH, TH); x.font = `600 13px ${F}`; x.fillStyle = '#9ca3af'; x.textAlign = 'center'; x.fillText('Sin foto', P + TH / 2, top + TH / 2 + 5); }
    x.restore(); x.strokeStyle = '#e5e7eb'; x.lineWidth = 1; x.beginPath(); x.roundRect ? x.roundRect(P, top, TH, TH, 12) : x.rect(P, top, TH, TH); x.stroke();
    x.font = `600 22px ${F}`; const sw = x.measureText(sub).width, ty = top + TH / 2 - 6;
    txt(fit(`${it.cantidad} × ${nomTk(it)}`, W - P - X - sw - 24, `600 22px ${F}`), X, ty, {s:22, w:600}); txt(sub, W - P, ty, {s:22, w:600, a:'right'});
    txt(fit(detalleTk(it), W - P - X, `400 18px ${F}`), X, ty + 30, {s:18, c:'#6b7280'}); y += TH + 20; }
  corte(y - 6); y += 32;
  fila('Piezas', String(n), y); y += 32;
  if (bruto - t.total > .5) { fila('Subtotal', money(bruto), y); y += 32; fila('Descuento', '−' + money(bruto - t.total), y, {c:'#067647'}); y += 32; }
  y += 10; txt('TOTAL', P, y, {s:26, w:700}); txt(money(t.total), W - P, y, {s:38, w:800, a:'right'}); y += 30;
  if (t.abonos) { y += 8; corte(y); y += 40; txt('Abonos', P, y, {s:21, w:700}); y += 34;
    if (!t.abonos.length) { txt('Sin abonos todavía', P, y, {s:19, c:'#6b7280'}); y += 32; }
    for (const a of t.abonos) { fila(fmtF(a.fecha), money(a.monto), y, {s:19, w:500, c:'#111'}); y += 30; }
    y += 6; fila('Total abonado', money(t.abonado), y); y += 40;
    if (t.cancelada) { txt('Esta venta fue cancelada', W / 2, y, {s:22, w:700, a:'center', c:'#b42318'}); y += 20; }
    else if (t.saldo > .005) { txt('Saldo pendiente', P, y, {s:24, w:700, c:'#b42318'}); txt(money(t.saldo), W - P, y, {s:32, w:800, a:'right', c:'#b42318'}); y += 20; }
    else { txt('Pagado por completo ✓', W / 2, y, {s:24, w:700, a:'center', c:'#067647'}); y += 20; } }
  if (t.nota) { y += 34; x.font = `400 18px ${F}`; let lin = ''; for (const w of String(t.nota).split(' ')) { if (x.measureText(lin + ' ' + w).width > W - 2 * P && lin) { txt(lin, W / 2, y, {s:18, c:'#6b7280', a:'center'}); y += 26; lin = w; } else lin = lin ? lin + ' ' + w : w; } if (lin) { txt(lin, W / 2, y, {s:18, c:'#6b7280', a:'center'}); y += 6; } }
  y += 30; corte(y); y += 50;
  txt(t.pie || '¡Gracias!', W / 2, y, {s:24, w:700, a:'center'}); y += 34;
  if (CFG.cont) { txt(fit(CFG.cont, W - 2 * P, `400 19px ${F}`), W / 2, y, {s:19, c:'#6b7280', a:'center'}); y += 30; }
  y += 30;
  const o = document.createElement('canvas'); o.width = W * SC; o.height = Math.ceil(y * SC); o.getContext('2d').drawImage(c, 0, 0);
  return {blob:await new Promise(r => o.toBlob(r, 'image/png')), url:o.toDataURL('image/png'), w:o.width, h:o.height}; }
function textoTicket(t){ return [`*DROPBY · ${t.titulo}*`, [t.folio ? 'Folio ' + t.folio : '', fmtF(t.fecha || today())].filter(Boolean).join(' · '), t.cliente ? 'Cliente: ' + t.cliente : '', '',
  ...t.items.map(i => `${i.cantidad} × ${nomTk(i)} — ${money(i.cantidad * i.precioUnit)}${detalleTk(i) ? '\n   ' + detalleTk(i) : ''}`), '', `*Total: ${money(t.total)}*`,
  ...(t.abonos ? [`Abonado: ${money(t.abonado)}`, t.cancelada ? 'Venta cancelada' : t.saldo > .005 ? `*Saldo pendiente: ${money(t.saldo)}*` : 'Pagado por completo ✓'] : []),
  t.nota ? '\n' + t.nota : '', '', t.pie || ''].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n').trim(); }
async function dlgTicket(t){
  if (!t || !t.items.length) return toast('No hay prendas para el ticket');
  const d = abrirDlg(`<div class="dlg"><h3>${esc(t.titulo)}</h3><div class="tkv" id="tkV"><p class="note">Generando ticket…</p></div></div>
    <div class="dact"><button class="l" id="tkX">Cerrar</button><button id="tkW">WhatsApp (texto)</button><button id="tkPdf">PDF</button>${!MOVIL && window.ClipboardItem ? '<button id="tkC">Copiar imagen</button>' : ''}<button class="pri" id="tkS">${MOVIL ? 'Compartir imagen' : 'Descargar imagen'}</button></div>`);
  $('#tkX').onclick = () => d.close();
  const nom = 'ticket-dropby-' + (t.folio || t.fecha || today()).replace(/[^\w-]+/g, '-');
  let img; try { img = await ticketPng(t); } catch (e) { $('#tkV').innerHTML = '<p class="note">No se pudo crear el ticket.</p>'; return; }
  if (!d.open) return; $('#tkV').innerHTML = `<img src="${img.url}" alt="Ticket">`;
  $('#tkS').onclick = () => bajar(nom + '.png', img.blob);
  if ($('#tkC')) $('#tkC').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({'image/png': img.blob})]); toast('Ticket copiado: pégalo en WhatsApp con ⌘V'); } catch { toast('No se pudo copiar; usa Descargar imagen'); } };
  $('#tkPdf').onclick = async () => { try { const J = (await lib('jspdf.min.js', 'jspdf')).jsPDF, w = 80, h = w * img.h / img.w, doc = new J({unit:'mm', format:[w, h], orientation:'portrait'});
    doc.addImage(img.url, 'PNG', 0, 0, w, h); await bajar(nom + '.pdf', doc.output('blob')); } catch (e) { toast('No se pudo crear el PDF'); } };
  $('#tkW').onclick = () => { let tel = String(t.telefono || '').replace(/\D/g, ''); if (tel.length === 10) tel = '52' + tel;
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(textoTicket(t))}`, '_blank'); }; }

/* ================================================================ cotización de mayoreo */
let pedido = [];
function tallasMay(){ const p = S.P.find(x => x.id === $('#mP').value), dd = p ? tallasDe(p) : {}, cur = $('#mT').value;
  $('#mT').innerHTML = Object.entries(dd).map(([t, n]) => `<option value="${t}">${tNom(t)} · ${n} disp.</option>`).join('');
  const mismo = $('#mT').dataset.p === (p ? p.id : ''); $('#mT').dataset.p = p ? p.id : '';
  if (mismo && cur in dd) $('#mT').value = cur; else { const c = Object.entries(dd).find(([, n]) => n > 0); if (c) $('#mT').value = c[0]; } }
function rPedido(){ const n = piezasDe(pedido);
  $('#mCart').innerHTML = pedido.length ? pedido.map((x, i) => `<div class="li"><span class="grow">${x.cantidad} × ${esc(x.nombre)} <span class="note">${esc([x.marca, tNom(x.talla), money(x.precioUnit) + ' c/u'].filter(Boolean).join(' · '))}</span></span><b>${money(x.cantidad * x.precioUnit)}</b><button type="button" class="x" data-qm="${i}" aria-label="Quitar">✕</button></div>`).join('')
    + `<div class="li"><span class="grow"><b>Pedido: ${n} piezas</b>${n < +CFG.min ? ` <span class="note" style="color:var(--warn)">(mínimo de mayoreo: ${+CFG.min})</span>` : ''}</span><b>${money(totalDe(pedido))}</b><span style="width:28px"></span></div>` : '';
  $('#mTk').disabled = $('#mGo').disabled = !pedido.length; }
$('#mAdd').onclick = () => { const p = S.P.find(x => x.id === $('#mP').value); if (!p) return toast('Elige una prenda');
  const q = Math.max(1, Math.round(num($('#mQ').value, 1))), u = Math.round((+p.precio || 0) * (1 - num($('#mD').value) / 100)), t = $('#mT').value || Object.keys(tallasDe(p))[0] || 'UNITALLA';
  const igual = pedido.find(x => x.productoId === p.id && x.talla === t && x.precioUnit === u);
  if (igual) igual.cantidad += q; else pedido.push({productoId:p.id, nombre:p.nombre, marca:p.marca || '', talla:t, cantidad:q, precioUnit:u, costoUnit:+p.costo || 0});
  rPedido(); toast(`Agregado al pedido: ${q} × ${p.nombre}`); };
$('#mCart').onclick = e => { const b = e.target.closest('[data-qm]'); if (b) { pedido.splice(+b.dataset.qm, 1); rPedido(); } };
$('#mTk').onclick = () => dlgTicket({titulo:'Cotización de mayoreo', fecha:today(), cliente:$('#mC').value.trim(), tipo:'Mayoreo', items:pedido, total:totalDe(pedido),
  nota:'Precios de mayoreo sujetos a disponibilidad de stock.', pie:'¡Gracias por tu preferencia!'});
$('#mGo').onclick = async () => { const r = await registrarVenta(pedido.map(x => ({...x})), 'mayoreo', $('#mC').value.trim()); if (!r) return;
  pedido = []; $('#mC').value = ''; rPedido(); render(); toast('Venta de mayoreo registrada: ' + money(r.total)); dlgTicket(ticketDeGrupo(r.grupo)); };

/* ================================================================ marcas y categorías */
function rMarcas(){
  $('#lists').innerHTML = [['marcas', 'Marcas', 'marca'], ['categorias', 'Categorías', 'categoria']].map(([k, t, campo]) => { const v = CFG[k] || lista(k);
    return `<div class="card"><div class="card-h"><h3>${t}</h3></div><div class="card-b"><form class="row" data-add="${k}" style="flex-wrap:nowrap;margin-bottom:10px"><input placeholder="Nueva ${t === 'Marcas' ? 'marca' : 'categoría'}"><button class="pri">Añadir</button></form>
      <ul class="lst">${v.map((x, i) => { const n = S.P.filter(p => p[campo] === x).length; return `<li><span>${esc(x)} ${n ? `<small>· ${n} prenda${n !== 1 ? 's' : ''}</small>` : ''}</span>
        <button data-k="${k}" data-i="${i}" data-a="up" aria-label="Subir">↑</button><button data-k="${k}" data-i="${i}" data-a="ren">Renombrar</button><button class="dang" data-k="${k}" data-i="${i}" data-a="del">Eliminar</button></li>`; }).join('')}</ul></div></div>`; }).join('')
    + `<div class="card"><div class="card-h"><h3>Respaldo</h3></div><div class="card-b"><p class="note" style="margin-top:0">Todo se guarda solo y se sincroniza entre tu Mac y tu iPhone. Sin internet sigue funcionando y sube los cambios al conectarte. El respaldo es una copia de seguridad, compatible con la app de Python.</p><div class="row"><button id="bBk3">Guardar o cargar respaldo</button></div></div></div>`;
  $('#bBk3').onclick = dlgRespaldo; }
$('#lists').addEventListener('submit', e => { e.preventDefault(); const f = e.target.closest('[data-add]'); if (!f) return; const k = f.dataset.add, inp = f.querySelector('input'), v = inp.value.trim(); if (!v) return;
  const l = CFG[k] || (CFG[k] = [...lista(k)]); if (l.some(x => x.toLowerCase() === v.toLowerCase())) return toast('Ya existe'); l.push(v); saveCfg(); inp.value = ''; rMarcas(); fillSelects(); toast(`“${v}” añadida`); });
$('#lists').addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; const k = b.dataset.k, i = +b.dataset.i, l = CFG[k] || (CFG[k] = [...lista(k)]), v = l[i], campo = k === 'marcas' ? 'marca' : 'categoria';
  if (b.dataset.a === 'up' && i > 0) { [l[i - 1], l[i]] = [l[i], l[i - 1]]; saveCfg(); rMarcas(); }
  if (b.dataset.a === 'ren') { const n = await pedirTexto(`Renombrar “${v}”`); if (n && n !== v) { l[i] = n; saveCfg(); for (const p of S.P.filter(p => p[campo] === v)) await put('P', {...p, [campo]:n}); render(); toast('Renombrada; las prendas se actualizaron'); } }
  if (b.dataset.a === 'del') { await quitarValor(k, v); render(); } });
async function quitarValor(k, v){ const campo = k === 'marcas' ? 'marca' : 'categoria', usan = S.P.filter(p => p[campo] === v);
  if (!await ask('Eliminar', `¿Eliminar ${k === 'marcas' ? 'la marca' : 'la categoría'} “${v}”?${usan.length ? `\n\n${usan.length} prenda${usan.length !== 1 ? 's la usan y se quedarán' : ' la usa y se quedará'} sin ${campo} hasta que le asignes otra.` : ''}`)) return false;
  const l = CFG[k] || (CFG[k] = [...lista(k)]); CFG[k] = l.filter(x => x !== v); saveCfg(); for (const p of usan) await put('P', {...p, [campo]:''}); toast(`“${v}” eliminada`); return true; }

/* ================================================================ descargas, PDF, Excel, respaldo */
async function bajar(nombre, data){ if (!downloads) return toast('Las descargas no están disponibles en esta vista');
  try { await downloads.save({filename:nombre, data}); } catch (e) { if (!e || e.code !== 'declined') toast(e && e.code === 'host_unavailable' ? 'Esta app no puede guardar archivos: ábrela en el navegador' : 'No se pudo descargar'); } }
const libs = {}; function lib(src, glob){ return libs[src] || (libs[src] = new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = () => r(window[glob]); s.onerror = () => { delete libs[src]; j(new Error('No cargó ' + src)); }; document.head.appendChild(s); })); }
function blobUrl(id){ return fetch(imgUrl(id)).then(r => { if (!r.ok) throw new Error('foto'); return r.blob(); }); }
function recorte(blob, w, h, cy = .42){ return new Promise((res) => { const u = URL.createObjectURL(blob), im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  const s = Math.max(w / im.width, h / im.height), dw = im.width * s, dh = im.height * s; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(im, (w - dw) / 2, (h - dh) * cy, dw, dh); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', .86)); };
  im.onerror = () => { URL.revokeObjectURL(u); res(null); }; im.src = u; }); }
let logoData = null; async function logo(color){ if (!logoData) logoData = await new Promise(r => { const im = new Image(); im.onload = () => r(im); im.src = $('#logo').src; });
  const c = document.createElement('canvas'); c.width = logoData.naturalWidth; c.height = logoData.naturalHeight; const x = c.getContext('2d'); x.drawImage(logoData, 0, 0);
  if (color) { x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); } return {d:c.toDataURL('image/png'), ar:c.width / c.height}; }

$('#bPdf').onclick = () => {
  const todas = []; for (const p of ordenP()) for (const id of fotosDe(p)) todas.push({id, n:p.nombre});
  let cov = CFG.portada && todas.some(f => f.id === CFG.portada) ? CFG.portada : (todas[0] || {}).id;
  const d = abrirDlg(`<form method="dialog" id="fX"><div class="dlg"><h3>Catálogo en PDF</h3><p class="note full" style="margin:0">Portada, una página por prenda con sus fotos y contraportada con tu contacto.</p>
    <label>Marca<select id="xM"><option value="">Todas</option>${lista('marcas').map(v => `<option>${esc(v)}</option>`).join('')}</select></label>
    <label>Categoría<select id="xC"><option value="">Todas</option>${lista('categorias').map(v => `<option>${esc(v)}</option>`).join('')}</select></label>
    <label>Para<select id="xG"><option value="">Todos</option>${GENEROS.map(v => `<option>${v}</option>`).join('')}</select></label><label>Título de la portada<input id="xT" value="Catálogo"></label>
    <label class="ck full"><input type="checkbox" id="xS" checked> Solo prendas con stock</label><label class="ck full"><input type="checkbox" id="xY" checked> Mostrar precio de mayoreo</label>
    <label class="ck full"><input type="checkbox" id="xP" checked> Incluir portada y contraportada</label>
    ${CFG.cont ? '' : '<p class="note full" style="margin:0;color:var(--warn)">Tip: escribe tu WhatsApp o Instagram en Mayoreo → Contacto para que salga en el catálogo.</p>'}
    <div class="full"><label style="margin-bottom:4px">Foto de portada</label><div class="cov" id="xCov">${todas.map(f => `<img src="${esc(imgUrl(f.id))}" data-id="${esc(f.id)}" alt="${esc(f.n)}" class="${f.id === cov ? 'on' : ''}">`).join('') || '<p class="note">Aún no hay fotos: la portada saldrá negra con tu logo.</p>'}</div></div>
    <p class="note full" id="xMsg" style="margin:0"></p></div><div class="dact"><button type="button" id="xCan">Cancelar</button><button class="pri" id="xGo">Generar PDF</button></div></form>`);
  $('#xM').value = $('#fMarca').value; $('#xC').value = $('#fCat').value; $('#xG').value = $('#fGen').value;
  $('#xCov').onclick = e => { const im = e.target.closest('img[data-id]'); if (!im) return; cov = im.dataset.id; $('#xCov').querySelectorAll('img').forEach(x => x.classList.toggle('on', x === im)); };
  $('#xCan').onclick = () => d.close();
  $('#fX').onsubmit = async e => { e.preventDefault(); const mk = $('#xM').value, ca = $('#xC').value, ge = $('#xG').value, oc = lista('categorias');
    const ps = S.P.filter(p => (!mk || p.marca === mk) && (!ca || p.categoria === ca) && (!ge || genDe(p) === ge) && (!$('#xS').checked || stockDe(p) > 0))
      .sort((a, b) => GENEROS.indexOf(genDe(a)) - GENEROS.indexOf(genDe(b)) || ((oc.indexOf(a.categoria) + 1 || 99) - (oc.indexOf(b.categoria) + 1 || 99)) || (a.marca || '').localeCompare(b.marca || '') || (a.nombre || '').localeCompare(b.nombre || ''));
    if (!ps.length) return $('#xMsg').textContent = 'No hay prendas con esos filtros.';
    const go = $('#xGo'); go.disabled = true; if (cov) { CFG.portada = cov; saveCfg(); }
    try { const sub = [ge, mk, ca].filter(Boolean).join(' · '); const blob = await pdfCatalogo(ps, {titulo:$('#xT').value.trim() || 'Catálogo', sub, may:$('#xY').checked, portada:$('#xP').checked, cov}, t => go.textContent = t);
      await bajar(`catalogo-dropby${sub ? '-' + sub.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : ''}-${today()}.pdf`, blob); d.close(); }
    catch (err) { $('#xMsg').textContent = 'No se pudo crear el PDF: ' + (err.message || err); } finally { go.disabled = false; go.textContent = 'Generar PDF'; } };
};
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function cajas(n, x, y, w, h, g){ if (n <= 1) return [[x, y, w, h]]; if (n === 2) { const cw = (w - g) / 2; return [[x, y, cw, h], [x + cw + g, y, cw, h]]; }
  const lw = w * (n === 3 ? .6 : .62), rw = w - lw - g, k = n - 1, rh = (h - g * (k - 1)) / k; return [[x, y, lw, h], ...Array.from({length:k}, (_, i) => [x + lw + g, y + i * (rh + g), rw, rh])]; }
async function pdfCatalogo(ps, o, prog){
  const J = (await lib('jspdf.min.js', 'jspdf')).jsPDF, doc = new J({unit:'mm', format:'a4'}), W = 210, H = 297, M = 14, PX = 7.5;
  const INK = [17, 17, 17], RED = [227, 52, 47], BG = [246, 245, 243], MUT = [117, 117, 117], lw = await logo(null), lk = await logo('#111111');
  const f = new Date(), fecha = MESES[f.getMonth()][0].toUpperCase() + MESES[f.getMonth()].slice(1) + ' ' + f.getFullYear(), cont = String(CFG.cont || '').trim(), mn = +CFG.min || 0;
  const T = (x, y, s, size = 10, bold = false, col = INK, al = 'left') => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...col); doc.text(String(s), x, y, {align:al}); };
  const foto = async (id, w, h, cy) => { try { return await recorte(await blobUrl(id), Math.round(w * PX), Math.round(h * PX), cy); } catch { return null; } };
  if (o.portada) {
    const hero = o.cov || ps.map(p => fotosDe(p)[0]).find(Boolean), img = hero ? await foto(hero, W, H, .35) : null;
    if (img) { doc.addImage(img, 'JPEG', 0, 0, W, H); const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, 'rgba(0,0,0,.18)'); gr.addColorStop(.4, 'rgba(0,0,0,.2)'); gr.addColorStop(1, 'rgba(0,0,0,.8)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 256); doc.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, W, H); }
    else { doc.setFillColor(...INK); doc.rect(0, 0, W, H, 'F'); }
    doc.addImage(lw.d, 'PNG', M, M, 82, 82 / lw.ar, 'lw', 'FAST');
    T(M, H - 70, o.titulo, o.titulo.length <= 10 ? 60 : 44, true, [255, 255, 255]); doc.setFillColor(...RED); doc.rect(M, H - 62, 28, 2.2, 'F');
    T(M, H - 50, 'Ropa deportiva' + (o.sub ? '  ·  ' + o.sub : ''), 15, false, [255, 255, 255]); T(M, H - 42, fecha, 11, false, [205, 205, 205]);
    if (cont) T(M, H - 14, cont, 10, true, [255, 255, 255]); T(W - M, H - 14, `${ps.length} prenda${ps.length !== 1 ? 's' : ''}`, 10, false, [205, 205, 205], 'right'); doc.addPage();
  }
  for (let k = 0; k < ps.length; k++) { const p = ps[k]; prog(`Generando ${k + 1}/${ps.length}…`);
    doc.setFillColor(...BG); doc.rect(0, 0, W, H, 'F'); doc.addImage(lk.d, 'PNG', M, M, 9 * lk.ar, 9, 'lk', 'FAST');
    T(W - M, M + 6, [genDe(p), p.categoria, p.marca].filter(Boolean).join(' · ').toUpperCase(), 8.5, true, MUT, 'right');
    const ids = fotosDe(p).slice(0, 4), bx = cajas(Math.max(1, ids.length), M, 30, W - 2 * M, 175, 3.5);
    if (ids.length) for (let i = 0; i < ids.length; i++) { const [x, y, w, h] = bx[i], im = await foto(ids[i], w, h); if (im) doc.addImage(im, 'JPEG', x, y, w, h); else { doc.setFillColor(232, 232, 230); doc.rect(x, y, w, h, 'F'); } }
    else { const [x, y, w, h] = bx[0]; doc.setFillColor(232, 232, 230); doc.rect(x, y, w, h, 'F'); doc.setGState(new doc.GState({opacity:.12})); doc.addImage(lk.d, 'PNG', x + (w - 90) / 2, y + (h - 90 / lk.ar) / 2, 90, 90 / lk.ar, 'lk', 'FAST'); doc.setGState(new doc.GState({opacity:1})); }
    if (stockDe(p) <= 0) { const [x, y] = bx[0]; doc.setFillColor(...INK); doc.rect(x, y, 30, 10, 'F'); T(x + 15, y + 6.6, 'AGOTADO', 9, true, [255, 255, 255], 'center'); }
    const y0 = H - 80; T(M, y0, (p.marca || '').toUpperCase(), 9, true, RED);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(26); const ln = doc.splitTextToSize(p.nombre || '', 112).slice(0, 2); let yy = y0 + 11; for (const l of ln) { T(M, yy, l, 26, true); yy += 10; }
    if (p.color) T(M, yy - 2.5, p.color, 11, false, MUT);
    const dt = tallasDe(p), ts = (Object.entries(dt).filter(([, n]) => n > 0).map(([t]) => tNom(t))); const tl = ts.length ? ts : Object.keys(dt).map(tNom);
    if (tl.length) { T(M, H - 37, 'TALLAS', 7.5, true, MUT); let x = M; doc.setDrawColor(...INK); doc.setLineWidth(.3);
      for (const t of tl) { doc.setFont('helvetica', 'bold'); doc.setFontSize(9); const tw = Math.max(10, doc.getTextWidth(t.toUpperCase()) + 6); doc.roundedRect(x, H - 33.5, tw, 7.5, 1.2, 1.2, 'S'); T(x + tw / 2, H - 28.6, t.toUpperCase(), 9, true, INK, 'center'); x += tw + 2.5; } }
    T(W - M, y0, 'PRECIO', 7.5, true, MUT, 'right'); T(W - M, y0 + 13, money(p.precio), 34, true, INK, 'right');
    if (o.may) { T(W - M, y0 + 22, 'Mayoreo ' + money(may(p)), 13, true, RED, 'right'); T(W - M, y0 + 27.5, `desde ${mn} piezas`, 9, false, MUT, 'right'); }
    doc.setDrawColor(217, 217, 214); doc.setLineWidth(.2); doc.line(M, H - 18, W - M, H - 18);
    T(M, H - 12, cont ? 'Pedidos: ' + cont : 'DROPBY · ropa deportiva', 8.5, false, MUT); T(W - M, H - 12, `${pad(k + 1)} / ${pad(ps.length)}`, 8.5, true, INK, 'right');
    if (k < ps.length - 1 || o.portada) doc.addPage(); }
  if (o.portada) { doc.setFillColor(...INK); doc.rect(0, 0, W, H, 'F'); doc.addImage(lw.d, 'PNG', (W - 120) / 2, H * .45 - 120 / lw.ar, 120, 120 / lw.ar, 'lw', 'FAST');
    T(W / 2, H * .56, 'Haz tu pedido', 24, true, [255, 255, 255], 'center'); if (cont) T(W / 2, H * .56 + 12, cont, 16, false, [255, 255, 255], 'center');
    doc.setFillColor(...RED); doc.rect(W / 2 - 14, H * .56 + 20, 28, 1.6, 'F'); if (o.may) T(W / 2, H * .56 + 32, `Precio de mayoreo a partir de ${mn} piezas`, 11, false, [200, 200, 200], 'center');
    T(W / 2, H - 16, 'Precios sujetos a cambio · ' + fecha, 8.5, false, [140, 140, 140], 'center'); }
  doc.setProperties({title:o.titulo + ' DROPBY', author:'DROPBY'}); return doc.output('blob');
}

const MON = '"$"#,##0.00;-"$"#,##0.00;"-"';
async function xlsBase(titulo, headers, widths, hoja){ const EJ = await lib('exceljs.min.js', 'ExcelJS'), wb = new EJ.Workbook(), ws = wb.addWorksheet(hoja);
  ws.getCell('A1').value = titulo; ws.getCell('A1').font = {name:'Arial', size:14, bold:true}; ws.getCell('A2').value = 'Generado el ' + fmtF(today()); ws.getCell('A2').font = {name:'Arial', size:9, color:{argb:'FF6B7280'}};
  const r = ws.getRow(4); headers.forEach((h, i) => { const c = r.getCell(i + 1); c.value = h; c.font = {name:'Arial', size:10, bold:true, color:{argb:'FFFFFFFF'}}; c.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FF111827'}}; c.alignment = {horizontal:'center', vertical:'middle', wrapText:true}; ws.getColumn(i + 1).width = widths[i]; });
  r.height = 30; ws.views = [{state:'frozen', ySplit:4}]; ws.pageSetup = {orientation:'landscape', fitToPage:true, fitToWidth:1, fitToHeight:0}; return {wb, ws}; }
const col = n => { let s = ''; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; };
$('#bXlsInv').onclick = async () => { try {
  const H_ = ['Marca', 'Prenda', 'Para', 'Categoría', 'Color', ...TALLAS.map(tNom), 'Total piezas', 'Costo', 'Precio menudeo', 'Precio mayoreo', 'Margen menudeo', 'Valor a costo', 'Valor a venta'];
  const {wb, ws} = await xlsBase('DROPBY · Inventario', H_, [22, 30, 10, 14, 14, 8, 8, 8, 8, 8, 9, 11, 12, 13, 13, 11, 14, 14], 'Inventario'); const t0 = 6, t1 = 5 + TALLAS.length, cT = t1 + 1, cC = cT + 1, cP = cC + 1, cM = cP + 1, cG = cM + 1, cVC = cG + 1, cVV = cVC + 1;
  const f = {name:'Arial', size:10}, ps = ordenP(); let r = 5;
  for (const p of ps) { const d = tallasDe(p), row = ws.getRow(r); [p.marca, p.nombre, genDe(p), p.categoria || '', p.color || '', ...TALLAS.map(t => t in d ? d[t] : null)].forEach((v, i) => row.getCell(i + 1).value = v);
    row.getCell(cT).value = {formula:`SUM(${col(t0)}${r}:${col(t1)}${r})`}; row.getCell(cC).value = +p.costo || 0; row.getCell(cP).value = +p.precio || 0; row.getCell(cM).value = may(p);
    row.getCell(cG).value = {formula:`IFERROR((${col(cP)}${r}-${col(cC)}${r})/${col(cP)}${r},0)`}; row.getCell(cVC).value = {formula:`${col(cT)}${r}*${col(cC)}${r}`}; row.getCell(cVV).value = {formula:`${col(cT)}${r}*${col(cP)}${r}`};
    row.eachCell({includeEmpty:true}, c => c.font = f); r++; }
  const tr = ws.getRow(r), ult = r - 1; tr.getCell(1).value = 'TOTAL';
  if (ult >= 5) { for (let c = t0; c <= cT; c++) tr.getCell(c).value = {formula:`SUM(${col(c)}5:${col(c)}${ult})`}; for (const c of [cVC, cVV]) tr.getCell(c).value = {formula:`SUM(${col(c)}5:${col(c)}${ult})`}; tr.getCell(cG).value = {formula:`IFERROR(1-${col(cVC)}${r}/${col(cVV)}${r},0)`}; }
  for (let c = 1; c <= cVV; c++) { const x = tr.getCell(c); x.font = {name:'Arial', size:10, bold:true}; x.border = {top:{style:'thin', color:{argb:'FF111827'}}}; }
  for (let rr = 5; rr <= r; rr++) { for (const c of [cC, cP, cM, cVC, cVV]) ws.getRow(rr).getCell(c).numFmt = MON; ws.getRow(rr).getCell(cG).numFmt = '0%'; for (let c = t0; c <= cT; c++) ws.getRow(rr).getCell(c).alignment = {horizontal:'center'}; }
  ws.autoFilter = {from:'A4', to:col(cVV) + Math.max(ult, 5)};
  ws.getCell('A' + (r + 2)).value = 'Celdas vacías en las tallas = la prenda no maneja esa talla. Margen = (precio − costo) / precio.'; ws.getCell('A' + (r + 2)).font = {name:'Arial', size:9, italic:true, color:{argb:'FF6B7280'}};
  await bajar(`inventario-dropby-${today()}.xlsx`, new Blob([await wb.xlsx.writeBuffer()])); } catch (e) { toast('No se pudo crear el Excel: ' + (e.message || e)); } };
$('#bXlsV').onclick = async () => { try {
  const vs = S.V.filter(v => enPer(v)).sort((a, b) => (a.ts || 0) - (b.ts || 0)), per = $('#per').selectedOptions[0].textContent.toLowerCase();
  const {wb, ws} = await xlsBase(`DROPBY · Ventas (${per})`, ['Fecha', 'Marca', 'Prenda', 'Talla', 'Tipo', 'Cliente', 'Cantidad', 'Precio unitario', 'Costo unitario', 'Total', 'Ganancia'], [12, 18, 30, 10, 11, 18, 10, 14, 14, 14, 14], 'Ventas');
  let r = 5; for (const v of vs) { const row = ws.getRow(r), [y, m, d] = (v.fecha || today()).split('-').map(Number);
    [new Date(Date.UTC(y, m - 1, d)), v.marca || '', v.nombre || '', v.talla || '', TIPO[v.tipo] || 'Menudeo', v.cliente || '', +v.cantidad || 0, +v.precioUnit || 0, +v.costoUnit || 0, {formula:`G${r}*H${r}`}, {formula:`G${r}*(H${r}-I${r})`}].forEach((x, i) => row.getCell(i + 1).value = x);
    row.eachCell(c => c.font = {name:'Arial', size:10}); row.getCell(1).numFmt = 'dd/mm/yyyy'; for (const c of [8, 9, 10, 11]) row.getCell(c).numFmt = MON; r++; }
  const ult = r - 1, tr = ws.getRow(r); tr.getCell(1).value = vs.length ? 'TOTAL' : 'Sin ventas en este periodo.'; if (ult >= 5) for (const c of [7, 10, 11]) tr.getCell(c).value = {formula:`SUM(${col(c)}5:${col(c)}${ult})`};
  for (let c = 1; c <= 11; c++) { const x = tr.getCell(c); x.font = {name:'Arial', size:10, bold:true}; x.border = {top:{style:'thin', color:{argb:'FF111827'}}}; if (c >= 10) x.numFmt = MON; }
  ws.autoFilter = {from:'A4', to:'K' + Math.max(ult, 5)};
  const rs = wb.addWorksheet('Por marca'); ['Marca', 'Piezas', 'Vendido', 'Ganancia', 'Margen'].forEach((h, i) => { const c = rs.getRow(1).getCell(i + 1); c.value = h; c.font = {name:'Arial', bold:true, color:{argb:'FFFFFFFF'}}; c.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FF111827'}}; rs.getColumn(i + 1).width = [22, 10, 15, 15, 10][i]; });
  const R = c => `Ventas!$${c}$5:$${c}$${Math.max(ult, 5)}`; let k = 2;
  for (const m of [...new Set(vs.map(v => v.marca || ''))].sort()) { const row = rs.getRow(k), crit = m ? `A${k}` : '""'; row.getCell(1).value = m || '(sin marca)';
    row.getCell(2).value = {formula:`SUMIFS(${R('G')},${R('B')},${crit})`}; row.getCell(3).value = {formula:`SUMIFS(${R('J')},${R('B')},${crit})`}; row.getCell(4).value = {formula:`SUMIFS(${R('K')},${R('B')},${crit})`}; row.getCell(5).value = {formula:`IFERROR(D${k}/C${k},0)`};
    row.getCell(3).numFmt = row.getCell(4).numFmt = MON; row.getCell(5).numFmt = '0%'; k++; }
  await bajar(`ventas-dropby-${today()}.xlsx`, new Blob([await wb.xlsx.writeBuffer()])); } catch (e) { toast('No se pudo crear el Excel: ' + (e.message || e)); } };

/* respaldo compatible con la app de la Mac */
$('#bBk').onclick = $('#bBk2').onclick = () => dlgRespaldo();
function dlgRespaldo(){ abrirDlg(`<div class="dlg"><h3>Respaldo</h3><p class="full" style="margin:0">Todo se guarda solo y se sincroniza entre tu Mac y tu iPhone; sin internet sigue funcionando. El respaldo es una copia de seguridad (.json, compatible con la app de Python). Cargar uno reemplaza todo, también en tus otros dispositivos.</p>
  <button class="pri full" id="kSave">Guardar respaldo (.json, con fotos)</button><button class="full" id="kLoad">Cargar respaldo… (reemplaza todo lo actual)</button><p class="note full" id="kMsg" style="margin:0"></p></div><div class="dact">${window.DROPBY_SALIR ? '<button class="l dang" id="kOut">Cerrar sesión</button>' : ''}<button id="kOk">Cerrar</button></div>`);
  if ($('#kOut')) $('#kOut').onclick = async () => { if (await ask('Cerrar sesión', 'Para volver a entrar necesitarás internet y tu contraseña. Tus datos quedan guardados en la nube.')) window.DROPBY_SALIR(); };
  $('#kOk').onclick = () => dlg.close();
  $('#kSave').onclick = async () => { const b = $('#kSave'); b.disabled = true; try { const prods = [];
    for (const [i, p] of ordenP().entries()) { b.textContent = `Preparando fotos ${i + 1}/${S.P.length}…`; const q = {...p}; delete q.imgs; delete q.imgId; q.tallas = tallasDe(p); q.stock = stockDe(p); const uris = [];
      for (const id of fotosDe(p)) { try { const bl = await blobUrl(id); uris.push(await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(bl); })); } catch {} }
      if (uris.length) { q.img = uris[0]; q.imgs = uris; } prods.push(q); }
    const data = {app:'dropby', version:2, fecha:new Date().toISOString(), config:{desc:CFG.desc, min:CFG.min, marg:CFG.marg, cont:CFG.cont, marcas:lista('marcas'), categorias:lista('categorias')},
      productos:prods, ventas:S.V, cuentas:S.C.map(c => ({...c, items:JSON.stringify(itemsDe(c))})), abonos:S.A, recordatorios:S.R};
    await bajar(`respaldo-dropby-${today()}.json`, JSON.stringify(data)); } finally { b.disabled = false; b.textContent = 'Guardar respaldo (.json, con fotos)'; } };
  $('#kLoad').onclick = () => { const fi = $('#jsonIn'); fi.value = ''; fi.onchange = () => cargarRespaldo(fi.files[0]); fi.click(); }; }
const pausa = () => new Promise(r => setTimeout(r, 60)); // no saturar la base de datos al cargar muchos registros
async function cargarRespaldo(file){ if (!file) return; let d; try { d = JSON.parse(await file.text()); } catch { return toast('El archivo no es un respaldo válido'); }
  if (!d || d.app !== 'dropby' || !Array.isArray(d.productos) || !Array.isArray(d.ventas)) return toast('El archivo no es un respaldo de DROPBY');
  if (!await ask('Cargar respaldo', `Se reemplazará todo lo actual por ${d.productos.length} prendas, ${d.ventas.length} ventas y ${(d.cuentas || []).length} cuentas a pagos del respaldo.`)) return;
  if (!assets && d.productos.some(p => p.img || p.imgs)) toast('Sin permiso para subir fotos: se cargan los datos sin fotos');
  const msg = t => { const m = $('#kMsg'); if (m) m.textContent = t; else toast(t); };
  msg('Borrando datos anteriores…'); for (const k of ['P', 'V', 'C', 'A', 'R']) for (const x of [...S[k]]) { await del(k, x.id); await pausa(); }
  let i = 0; for (const p of d.productos) { msg(`Cargando prendas ${++i}/${d.productos.length}…`); const uris = Array.isArray(p.imgs) ? p.imgs : (p.img ? [p.img] : []), ids = [];
    if (assets) for (const u of uris) if (typeof u === 'string' && u.startsWith('data:image/')) { try { ids.push((await assets.upload(await (await fetch(u)).blob())).id); } catch {} }
    const q = {...p, id:String(p.id || uid()), imgs:ids}; delete q.img; delete q.imgId; q.genero = GENEROS.includes(q.genero) ? q.genero : 'Unisex';
    let t = q.tallas; if (typeof t === 'string') { try { t = JSON.parse(t); } catch { t = null; } } q.tallas = t && typeof t === 'object' && Object.keys(t).length ? t : null; q.tallas = tallasDe(q); q.stock = stockDe(q); await put('P', q); await pausa(); }
  for (const [k, arr] of [['V', d.ventas], ['C', d.cuentas || []], ['A', d.abonos || []], ['R', d.recordatorios || []]]) { i = 0; for (const x of arr) { if (!x || !x.id) continue; if (++i % 10 === 0) msg(`Cargando ${COLS[k]} ${i}/${arr.length}…`);
    const y = {...x, id:String(x.id)}; if (k === 'C') y.items = itemsDe(y); if (k === 'R') y.hecho = y.hecho ? 1 : 0; await put(k, y); await pausa(); } }
  const c = d.config || {}; for (const k of ['desc', 'min', 'marg', 'cont', 'marcas', 'categorias']) if (c[k] != null) CFG[k] = c[k]; saveCfg();
  render(); msg(`Listo: ${d.productos.length} prendas, ${d.ventas.length} ventas y ${(d.cuentas || []).length} cuentas cargadas.`); toast('Respaldo cargado'); }

/* ================================================================ arranque */
route();
(async () => {
  const st = $('#status'); const timer = setTimeout(() => { if (/Conectando/.test(st.textContent)) st.textContent = 'No se alcanza la base de datos todavía'; }, 10000);
  try { downloads = await claude.use('downloads'); } catch {} try { assets = await claude.use('assets'); } catch {}
  try { db = await claude.use('db'); } catch { db = null; }
  if (!db) { clearTimeout(timer); st.textContent = 'Inicia sesión para usar DROPBY'; return; }
  let listos = 0; const ok = s => { if (!s.metadata || !s.metadata.fromCache) { if (++listos >= 6) { clearTimeout(timer); window.DROPBY_ESTADO ? window.DROPBY_ESTADO() : (st.textContent = '✓ Guardado'); } } };
  const err = e => { clearTimeout(timer); st.textContent = e && e.code === 'revoked' ? 'Se perdió el acceso a los datos' : 'Error al leer los datos'; };
  for (const [k, c] of Object.entries(COLS)) db.collection(c).onSnapshot(s => { S[k] = s.docs.map(x => ({...x.data(), id:x.id})); ok(s); render(); }, err);
  db.doc('config/general').onSnapshot(s => { if (s.exists) CFG = {...CFG, ...s.data()}; ok(s); render(); }, err);
})();
}
