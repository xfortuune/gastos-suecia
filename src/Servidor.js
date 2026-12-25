/** Entrada de la web app y funciones que llama la pantalla (api*). Todo viaja como texto JSON. */
const PRESUPUESTO_VACIO = { total: 0, comida: 0, alquiler: 0, suscripciones: 0, transporte: 0, otros: 0 };
function personal_() { return typeof PERSONAL === 'undefined' ? { presupuesto: PRESUPUESTO_VACIO, tiendas: {} } : PERSONAL; }

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate().setTitle('Gastos Suecia')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}
function incluir(n) { return HtmlService.createHtmlOutputFromFile(n).getContent(); }

/** Primera vez: pestañas, fórmulas de 2027 y lectura de los lunes. */
function prepararSiHaceFalta_() {
  if (prop_('base', 0) === 1) return;
  conBloqueo_(() => {
    asegurarPestanas_();
    guardarProp_('avisosFormulas', ponerFormulas_().avisos);
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'lecturaSemanal'))
      ScriptApp.newTrigger('lecturaSemanal').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(6).inTimezone(ZONA).create();
    guardarProp_('base', 1);
  });
}

function datos_() {
  const hoy = hoy_(), tickets = leer_('Tickets'), porId = {}; tickets.forEach(t => { porId[t.id] = t; });
  const productos = leer_('Productos').map(p => { const t = porId[p.id_ticket] || {}; p.fecha = (t.fecha_hora || '').slice(0, 10); p.tienda = t.tienda || ''; return p; });
  const ofertas = leer_('Ofertas').filter(o => periodoOferta(o, hoy) !== 'caducada').map(o => { o.periodo = periodoOferta(o, hoy); return o; });
  const favoritos = leer_('Favoritos');
  return {
    hoy: hoy, categorias: CATEGORIAS, tiposProducto: TIPOS_PRODUCTO, tiendas: TIENDAS,
    movimientos: leer_('Movimientos'), tickets: tickets, productos: productos, reglas: leer_('Reglas'), favoritos: favoritos, ofertas: ofertas,
    coincidencias: cruzarFavoritos(favoritos, ofertas, productos, hoy), sugeridos: sugerirFavoritos(productos, favoritos),
    lista: leer_('Lista compra'), lecturas: prop_('lecturas', {}), nombresTienda: nombresTienda_(),
    ajustes: ajustes_(), avisosFormulas: prop_('avisosFormulas', []), tipoCambio: tipoCambio_(), urlHoja: hoja_().getUrl(), nombreHoja: hoja_().getName()
  };
}
function nombresTienda_() { const r = {}; TIENDAS.forEach(t => { r[t] = ((personal_().tiendas || {})[t] || {}).nombre || t; }); return r; }
function ajustes_() { return Object.assign({ presupuesto: personal_().presupuesto, aviso: true }, prop_('ajustes', {})); }
function apiDatos() { prepararSiHaceFalta_(); return JSON.stringify(datos_()); }
function responder_(extra) { return JSON.stringify(Object.assign({ datos: datos_() }, extra || {})); }

function buscar_(n, id) { const o = leer_(n).find(x => x.id === id); if (!o) throw new Error('Ya no existe. Recarga la app.'); return o; }
function exigirCategoria_(c) { if (CATEGORIAS.indexOf(c) < 0) throw new Error('Elige una categoría.'); }
function reglaNueva_(clase, texto, valor, tipo) {
  const t = normalizar(texto); if (t.length < 2) throw new Error('El texto de la regla es demasiado corto.');
  const r = leer_('Reglas').find(x => x.clase === clase && normalizar(x.texto) === t);
  if (r) { r.valor = valor; r.tipo_producto = tipo || ''; actualizar_('Reglas', r); }
  else anadir_('Reglas', [{ id: nuevoId_(), clase: clase, texto: t, valor: valor, tipo_producto: tipo || '' }]);
}

/** Alta manual y edición. m.recordar: guarda la categoría para ese comercio. */
function apiGuardarMovimiento(json) {
  const m = JSON.parse(json);
  return conBloqueo_(() => {
    const importe = redondear2(numeroSv(m.importe_sek));
    if (numeroSv(m.importe_sek) === null || importe === 0) throw new Error('Escribe un importe válido.');
    if (!esISO(m.fecha)) throw new Error('Elige una fecha válida.');
    if (m.estado !== 'ignorado') exigirCategoria_(m.categoria);
    if (!m.id) {
      const nuevo = { id: nuevoId_(), fecha: m.fecha, comercio: limpiarTexto(m.comercio), descripcion: limpiarTexto(m.descripcion), importe_sek: importe, categoria: m.categoria, origen: 'manual', importe_original: importe, moneda_original: 'SEK', estado: 'confirmado', notas: limpiarTexto(m.notas) };
      anadir_('Movimientos', [nuevo]);
    } else {
      const v = buscar_('Movimientos', m.id);
      if (v.id_ticket && Math.abs(v.importe_sek - importe) > 0.004) throw new Error('El importe de este gasto lo marca su ticket.');
      Object.assign(v, { fecha: m.fecha, comercio: limpiarTexto(m.comercio), descripcion: limpiarTexto(m.descripcion), importe_sek: importe, categoria: m.categoria || '', notas: limpiarTexto(m.notas), estado: m.estado === 'ignorado' ? 'ignorado' : 'confirmado' });
      actualizar_('Movimientos', v);
      if (m.recordar && v.comercio) {
        reglaNueva_('comercio', v.comercio, v.estado === 'ignorado' ? 'IGNORAR' : v.categoria);
        aplicarReglas_();
      }
    }
    return responder_();
  });
}
/** Las reglas nuevas resuelven también lo que ya estaba pendiente por falta de categoría. */
function aplicarReglas_() {
  const reglas = leer_('Reglas');
  leer_('Movimientos').filter(m => m.estado === 'por revisar' && /sin categoría/.test(m.notas) && m.importe_sek !== '').forEach(m => {
    const c = categoriaDeComercio(m.comercio, reglas); if (!c) return;
    m.estado = c === 'IGNORAR' ? 'ignorado' : 'confirmado'; m.categoria = c === 'IGNORAR' ? '' : c; m.notas = ''; actualizar_('Movimientos', m);
  });
}

// ---------- Tickets ----------
function carpetas_() {
  const id = prop_('carpeta', ''); let c = null;
  if (id) { try { c = DriveApp.getFolderById(id); if (c.isTrashed()) c = null; } catch (e) { c = null; } }
  if (!c) { const it = DriveApp.getFoldersByName('Tickets supermercado'); c = it.hasNext() ? it.next() : DriveApp.createFolder('Tickets supermercado'); guardarProp_('carpeta', c.getId()); }
  const s = c.getFoldersByName('Procesados');
  return { entrada: c, hechos: s.hasNext() ? s.next() : c.createFolder('Procesados') };
}
function apiTicketsNuevos() {
  const it = carpetas_().entrada.getFiles(), r = [];
  while (it.hasNext() && r.length < 50) { const f = it.next(), m = f.getMimeType(); if (/pdf|image\//.test(m) && f.getSize() < 15e6) r.push({ id: f.getId(), nombre: f.getName(), mime: m }); }
  return JSON.stringify(r);
}
/** Solo entrega archivos que estén dentro de la carpeta de tickets. */
function archivoDeEntrada_(id) {
  const c = carpetas_(), f = DriveApp.getFileById(id), p = f.getParents();
  while (p.hasNext()) if (p.next().getId() === c.entrada.getId()) return { archivo: f, hechos: c.hechos };
  throw new Error('Ese archivo ya no está en la carpeta de tickets.');
}
function apiLeerArchivo(id) { const b = archivoDeEntrada_(id).archivo.getBlob(); return JSON.stringify({ nombre: b.getName(), mime: b.getContentType(), base64: Utilities.base64Encode(b.getBytes()) }); }

/** OCR de Google Drive. El documento temporal se borra siempre. */
function apiOcr(base64, mime, nombre) {
  if (!/^(application\/pdf|image\/(png|jpe?g|webp|gif|bmp|heic|heif))$/.test(mime)) throw new Error('Formato no admitido. Usa PDF, JPG o PNG.');
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), mime, 'ocr-temporal');
  let id = '';
  try {
    id = Drive.Files.create({ name: 'ocr-temporal', mimeType: 'application/vnd.google-apps.document' }, blob, { ocrLanguage: 'sv', fields: 'id' }).id;
    const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/plain', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
    return r.getContentText('UTF-8');
  } finally { if (id) { try { Drive.Files.remove(id); } catch (e) { DriveApp.getFileById(id).setTrashed(true); } } }
}
function duplicado_(t, hash) { return leer_('Tickets').find(x => (hash && x.hash === hash) || mismoTicket(x_(x), t)); }
function x_(x) { return { tienda: x.tienda, fecha_hora: x.fecha_hora, total: x.total_sek }; }

function apiAnalizarTicket(texto, tienda, hash) {
  const t = leerTicket(texto, tienda || ''), reglas = leer_('Reglas');
  t.productos.forEach(p => { p.normalizado = nombreNormalizado(p.nombre, reglas); p.tipo = tipoDeProducto(p.nombre, reglas); });
  t.duplicado = !!duplicado_({ tienda: t.tienda, fecha_hora: t.fecha_hora, total: t.total }, hash);
  return JSON.stringify(t);
}

/** Pagos que podrían ser este ticket: los de Revolut y los apuntados a mano. */
function pagosLibres_() {
  return leer_('Movimientos').filter(m => !m.id_ticket && m.estado !== 'ignorado' && (m.origen === 'revolut' || m.categoria === 'SUPERMARKET'))
    .map(m => ({ id: m.id, comercio: m.comercio + ' ' + m.descripcion, fecha: m.fecha, importe: m.importe_original, moneda: m.moneda_original, mov: m }));
}
function apiGuardarTicket(json) {
  const e = JSON.parse(json), t = e.ticket;
  return conBloqueo_(() => {
    if (TIENDAS.indexOf(t.tienda) < 0) throw new Error('Elige la tienda.');
    if (!esISO(String(t.fecha_hora).slice(0, 10))) throw new Error('Falta la fecha del ticket.');
    t.total = numeroSv(t.total);
    if (t.total === null) throw new Error('Falta el total del ticket.');
    ['pant', 'redondeo', 'sin_asignar', 'descuentos'].forEach(k => { t[k] = numeroSv(t[k] || 0) || 0; });
    t.productos.forEach(p => { p.importe = numeroSv(p.importe); p.cantidad = numeroSv(p.cantidad); if (p.importe === null || !(p.cantidad > 0)) throw new Error('Revisa la cantidad y el importe de "' + p.nombre + '".'); });
    if (duplicado_({ tienda: t.tienda, fecha_hora: t.fecha_hora, total: t.total }, e.hash)) throw new Error('Este ticket ya está guardado. No lo he duplicado.');
    const v = validarTicket(t), id = nuevoId_(), tc = tipoCambio_();
    const cand = pagosLibres_().filter(p => pagoEncaja({ tienda: t.tienda, fecha_hora: t.fecha_hora, total: t.total }, p, tc));
    let pago = null;
    if (e.pago && e.pago !== 'ninguno') { pago = cand.find(p => p.id === e.pago); if (!pago) throw new Error('Ese pago ya no está libre.'); }
    else if (!e.pago && cand.length === 1) pago = cand[0];
    else if (!e.pago && cand.length > 1) return JSON.stringify({ elegir: cand.map(p => p.mov) });

    anadir_('Tickets', [{ id: id, tienda: t.tienda, sucursal: limpiarTexto(t.sucursal), fecha_hora: t.fecha_hora, total_sek: t.total, descuentos: t.descuentos, pant: t.pant, archivo: limpiarTexto(e.archivo), hash: e.hash || '', estado: v.cuadra ? 'confirmado' : 'por revisar', redondeo: t.redondeo, diferencia: v.diferencia }]);
    const reglas = leer_('Reglas');
    anadir_('Productos', t.productos.map(p => ({ id_ticket: id, nombre_original: limpiarTexto(p.nombre), nombre_normalizado: p.normalizado || nombreNormalizado(p.nombre, reglas), cantidad: p.cantidad, unidad: p.unidad === 'kg' ? 'kg' : 'st', precio_unitario: numeroSv(p.precio_unitario), descuento: numeroSv(p.descuento) || 0, importe: p.importe, tipo: TIPOS_PRODUCTO.indexOf(p.tipo) >= 0 ? p.tipo : tipoDeProducto(p.nombre, reglas) })));
    t.productos.filter(p => p.corregido).forEach(p => reglaNueva_('producto', p.nombre, p.normalizado || normalizar(p.nombre), p.tipo));
    if (pago) Object.assign(pago.mov, { importe_sek: t.total, categoria: 'SUPERMARKET', id_ticket: id, estado: 'confirmado', notas: '' }), actualizar_('Movimientos', pago.mov);
    else anadir_('Movimientos', [{ id: nuevoId_(), fecha: t.fecha_hora.slice(0, 10), comercio: t.tienda, descripcion: limpiarTexto(t.sucursal), importe_sek: t.total, categoria: 'SUPERMARKET', origen: 'ticket', id_ticket: id, importe_original: t.total, moneda_original: 'SEK', estado: 'confirmado' }]);
    let aviso = '';
    if (e.drive) { try { const a = archivoDeEntrada_(e.drive); a.archivo.moveTo(a.hechos); } catch (x) { aviso = 'Guardado, pero no he podido mover el archivo a Procesados.'; } }
    return responder_({ cruzado: !!pago, cuadra: v.cuadra, aviso: aviso });
  });
}
function apiDarTicketPorBueno(id) { return conBloqueo_(() => { const t = buscar_('Tickets', id); t.estado = 'confirmado'; actualizar_('Tickets', t); return responder_(); }); }
function apiCorregirProducto(nombre, normalizado, tipo) {
  if (TIPOS_PRODUCTO.indexOf(tipo) < 0) throw new Error('Tipo de producto desconocido.');
  return conBloqueo_(() => {
    const n = limpiarTexto(normalizado) || normalizar(nombre); reglaNueva_('producto', nombre, n, tipo);
    leer_('Productos').filter(p => normalizar(p.nombre_original) === normalizar(nombre)).forEach(p => { p.nombre_normalizado = n; p.tipo = tipo; actualizar_('Productos', p); });
    return responder_();
  });
}

// ---------- Revolut ----------
function claveHash_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)).slice(0, 24); }

function apiImportarRevolut(csv) {
  const leido = leerRevolut(csv);
  return conBloqueo_(() => {
    const reglas = leer_('Reglas'), tc = tipoCambio_(), movs = leer_('Movimientos'), vistos = {};
    movs.forEach(m => { if (m.id_revolut) vistos[m.id_revolut] = m; });
    const r = { nuevos: 0, repetidos: 0, ignorados: 0, revisar: 0, cruzados: 0, errores: leido.errores.slice(0, 10) }, nuevos = [];
    leido.filas.forEach(f => {
      const clave = claveHash_(f.clave), previo = vistos[clave], c = clasificarRevolut(f, reglas);
      if (previo && !(/^no completada/.test(previo.notas) && c.motivo !== 'no completada')) { r.repetidos++; return; }
      const sek = aSek(c.importe, f.moneda, tc);
      const m = previo || { id: nuevoId_() };
      Object.assign(m, { fecha: f.inicio.slice(0, 10), comercio: f.descripcion, descripcion: f.tipo, importe_sek: sek === null ? '' : sek, categoria: c.categoria, origen: 'revolut', id_revolut: clave, importe_original: c.importe, moneda_original: f.moneda, estado: c.estado, notas: c.motivo, tipo_cambio: f.moneda === 'EUR' ? tc || '' : '' });
      if (sek === null && c.estado !== 'ignorado') { m.estado = 'por revisar'; m.notas = 'falta el tipo de cambio de ' + f.moneda; }
      vistos[clave] = m; nuevos.push(m);
    });
    // Tickets cuyo movimiento todavía no tiene pago.
    const movTicket = {}; movs.filter(m => m.id_ticket && !m.id_revolut && m.estado !== 'ignorado' && m.origen === 'ticket').forEach(m => { movTicket[m.id_ticket] = m; });
    const tickets = leer_('Tickets').filter(t => movTicket[t.id]).map(t => ({ id: t.id, tienda: t.tienda, fecha_hora: t.fecha_hora, total: t.total_sek }));
    const pagos = nuevos.filter(m => m.estado !== 'ignorado' && m.importe_original > 0).map(m => ({ m: m, comercio: m.comercio, fecha: m.fecha, importe: m.importe_original, moneda: m.moneda_original }));
    const x = cruzar(tickets, pagos, tc), fuera = {};
    x.parejas.forEach(p => { unirPago_(movTicket[p.ticket.id], p.pago.m); fuera[p.pago.m.id] = true; r.cruzados++; });
    x.dudas.forEach(d => Object.assign(d.pago.m, { estado: 'por revisar', categoria: '', notas: 'cruce:' + d.tickets.map(t => t.id).join(',') }));
    // Un gasto ya apuntado a mano con el mismo importe y fecha cercana podría ser el mismo.
    const manuales = movs.filter(m => m.origen === 'manual' && m.estado !== 'ignorado');
    nuevos.filter(m => !fuera[m.id] && m.estado === 'confirmado' && m.importe_sek > 0).forEach(m => {
      if (manuales.some(a => Math.abs(a.importe_sek - m.importe_sek) < 0.005 && a.categoria === m.categoria && Math.abs(diasEntre(a.fecha, m.fecha)) <= 1)) { m.notas = 'posible repetido de un gasto manual|' + m.categoria; m.estado = 'por revisar'; m.categoria = ''; }
    });
    nuevos.forEach(m => { if (fuera[m.id]) return; r.nuevos++; if (m.estado === 'ignorado') r.ignorados++; if (m.estado === 'por revisar') r.revisar++; });
    nuevos.filter(m => m._fila && !fuera[m.id]).forEach(m => actualizar_('Movimientos', m));
    anadir_('Movimientos', nuevos.filter(m => !m._fila && !fuera[m.id]));
    nuevos.filter(m => m._fila && fuera[m.id]).sort((a, b) => b._fila - a._fila).forEach(m => borrarFila_('Movimientos', m));
    return responder_({ resumen: r });
  });
}
/** El movimiento del ticket absorbe el pago. Manda el total en SEK del ticket. */
function unirPago_(mov, pago) {
  Object.assign(mov, { id_revolut: pago.id_revolut, importe_original: pago.importe_original, moneda_original: pago.moneda_original, tipo_cambio: pago.tipo_cambio });
  actualizar_('Movimientos', mov);
}
function apiResolverCruce(idMov, idTicket) {
  return conBloqueo_(() => {
    const pago = buscar_('Movimientos', idMov);
    if (idTicket === 'ninguno') { pago.estado = 'confirmado'; pago.categoria = 'SUPERMARKET'; pago.notas = ''; actualizar_('Movimientos', pago); return responder_(); }
    const mov = leer_('Movimientos').find(m => m.id_ticket === idTicket && !m.id_revolut);
    if (!mov) throw new Error('Ese ticket ya tiene su pago.');
    unirPago_(mov, pago); borrarFila_('Movimientos', pago);
    return responder_();
  });
}

// ---------- Ajustes, reglas, favoritos y lista ----------
function apiGuardarAjustes(json) {
  const a = JSON.parse(json), p = {};
  Object.keys(PRESUPUESTO_VACIO).forEach(k => { const n = numeroSv(a.presupuesto[k]); if (n === null || n < 0) throw new Error('Revisa el presupuesto de ' + k + '.'); p[k] = n; });
  guardarProp_('ajustes', { presupuesto: p, aviso: a.aviso === true }); return responder_();
}
function apiBorrar(tabla, id) {
  if (['Reglas', 'Favoritos', 'Lista compra'].indexOf(tabla) < 0) throw new Error('No se puede borrar.');
  return conBloqueo_(() => { borrarFila_(tabla, buscar_(tabla, id)); return responder_(); });
}
function apiProponerSueco(es) { return proponerSueco(es); }
function apiGuardarFavorito(json) {
  const f = JSON.parse(json);
  return conBloqueo_(() => {
    if (!limpiarTexto(f.nombre)) throw new Error('Escribe el nombre del producto.');
    if (!frasesDe(f.busqueda).length) throw new Error('Escribe al menos una palabra en sueco.');
    if (['kg', 'l', 'st'].indexOf(f.unidad) < 0) throw new Error('Elige cómo comparar.');
    ['tam_min', 'tam_max', 'objetivo'].forEach(k => { const n = numeroSv(f[k]); if (f[k] !== '' && n === null) throw new Error('Revisa los números.'); f[k] = n === null ? '' : n; });
    const o = f.id ? buscar_('Favoritos', f.id) : { id: nuevoId_() };
    Object.assign(o, { nombre: limpiarTexto(f.nombre), busqueda: limpiarTexto(f.busqueda), excluidas: limpiarTexto(f.excluidas), marca: limpiarTexto(f.marca), tam_min: f.tam_min, tam_max: f.tam_max, unidad: f.unidad, objetivo: f.objetivo, activo: f.activo !== false });
    if (o._fila) actualizar_('Favoritos', o); else anadir_('Favoritos', [o]);
    return responder_();
  });
}
function apiNoEsEsto(idFav, idOferta) {
  return conBloqueo_(() => {
    const f = buscar_('Favoritos', idFav), o = buscar_('Ofertas', idOferta), frase = normalizar(o.producto + ' ' + o.marca).replace(/,/g, ' ').replace(/\s+/g, ' ');
    // Se guarda tal como se compara, para que la próxima semana tampoco salga.
    f.excluidas = frasesDe(f.excluidas).concat(frase).join(', '); actualizar_('Favoritos', f); return responder_();
  });
}
function apiLista(texto, tienda) { return conBloqueo_(() => { const t = limpiarTexto(texto); if (!t) throw new Error('Escribe qué quieres comprar.'); anadir_('Lista compra', [{ id: nuevoId_(), texto: t, tienda: TIENDAS.indexOf(tienda) >= 0 ? tienda : '', hecho: false }]); return responder_(); }); }
function apiListaHecho(id, hecho) { return conBloqueo_(() => { const o = buscar_('Lista compra', id); o.hecho = hecho === true; actualizar_('Lista compra', o); return responder_(); }); }
