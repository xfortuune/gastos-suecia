/** Acceso a la hoja: pestañas propias, lectura y escritura en bloque, y fórmulas de Hoja 1. */
const ZONA = 'Europe/Stockholm';
const PESTANAS = {
  'Movimientos': ['id', 'fecha', 'comercio', 'descripcion', 'importe_sek', 'categoria', 'origen', 'id_ticket', 'id_revolut', 'importe_original', 'moneda_original', 'estado', 'notas', 'tipo_cambio'],
  'Tickets': ['id', 'tienda', 'sucursal', 'fecha_hora', 'total_sek', 'descuentos', 'pant', 'archivo', 'hash', 'estado', 'redondeo', 'diferencia'],
  'Productos': ['id_ticket', 'nombre_original', 'nombre_normalizado', 'cantidad', 'unidad', 'precio_unitario', 'descuento', 'importe', 'tipo'],
  'Reglas': ['id', 'clase', 'texto', 'valor', 'tipo_producto'],
  'Favoritos': ['id', 'nombre', 'busqueda', 'excluidas', 'marca', 'tam_min', 'tam_max', 'unidad', 'objetivo', 'activo'],
  'Ofertas': ['id', 'tienda', 'sucursal', 'producto', 'marca', 'tamano', 'precio', 'tipo', 'cantidad_minima', 'comparativo', 'comparativo_unidad', 'precio_unidad', 'precio_anterior', 'maximo', 'socio', 'valida_desde', 'valida_hasta', 'condiciones', 'fuente', 'fecha_lectura'],
  'Lista compra': ['id', 'texto', 'tienda', 'hecho']
};
const COL_FECHA = ['fecha', 'valida_desde', 'valida_hasta'];
const COL_FECHA_HORA = ['fecha_hora', 'fecha_lectura'];
const COL_NUMERO = ['importe_sek', 'importe_original', 'tipo_cambio', 'total_sek', 'descuentos', 'pant', 'redondeo', 'diferencia', 'cantidad', 'precio_unitario', 'descuento', 'importe', 'precio', 'cantidad_minima', 'comparativo', 'precio_unidad', 'precio_anterior', 'tam_min', 'tam_max', 'objetivo'];
const COL_LOGICA = ['activo', 'hecho'];

function hoja_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function hoy_() { return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd'); }
function ahora_() { return Utilities.formatDate(new Date(), ZONA, "yyyy-MM-dd'T'HH:mm"); }
function nuevoId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function conBloqueo_(fn) {
  const l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw new Error('La app está guardando otra cosa. Espera unos segundos y repite.');
  try { const r = fn(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); }
}

function aCelda_(col, v) {
  if (v === null || v === undefined) return '';
  if (COL_NUMERO.indexOf(col) >= 0) return v === '' || !isFinite(v) ? '' : Number(v);
  if (COL_LOGICA.indexOf(col) >= 0) return v === true;
  if (COL_FECHA.indexOf(col) >= 0 || COL_FECHA_HORA.indexOf(col) >= 0) {
    if (!v) return '';
    if (!esISO(String(v).slice(0, 10))) throw new Error('Fecha no válida: ' + v);
    const h = COL_FECHA_HORA.indexOf(col) >= 0 && v.length >= 16 ? v.slice(11, 16) : '00:00';
    return Utilities.parseDate(v.slice(0, 10) + ' ' + h, ZONA, 'yyyy-MM-dd HH:mm');
  }
  return String(v).replace(/^[=+@]+/, '');
}
function deCelda_(col, v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, ZONA, COL_FECHA_HORA.indexOf(col) >= 0 ? "yyyy-MM-dd'T'HH:mm" : 'yyyy-MM-dd');
  if (COL_LOGICA.indexOf(col) >= 0) return v === true || v === 'TRUE' || v === 'VERDADERO';
  if (COL_NUMERO.indexOf(col) >= 0) return v === '' ? '' : Number(v);
  return String(v);
}
function tab_(n) { const h = hoja_().getSheetByName(n); if (!h) throw new Error('Falta la pestaña ' + n + '.'); return h; }
function leer_(n) {
  const h = tab_(n), cols = PESTANAS[n], u = h.getLastRow();
  if (u < 2) return [];
  return h.getRange(2, 1, u - 1, cols.length).getValues().map((f, i) => {
    const o = { _fila: i + 2 }; cols.forEach((c, j) => { o[c] = deCelda_(c, f[j]); }); return o;
  }).filter(o => cols.some(c => o[c] !== '' && o[c] !== false));
}
function aFila_(n, o) { return PESTANAS[n].map(c => aCelda_(c, o[c])); }
function anadir_(n, objs) {
  if (!objs.length) return;
  const h = tab_(n), desde = h.getLastRow() + 1, falta = desde + objs.length - 1 - h.getMaxRows();
  if (falta > 0) h.insertRowsAfter(h.getMaxRows(), falta + 200);
  const r = h.getRange(desde, 1, objs.length, PESTANAS[n].length);
  r.setNumberFormats(objs.map(() => formatos_(n)));
  r.setValues(objs.map(o => aFila_(n, o)));
}
function actualizar_(n, o) { tab_(n).getRange(o._fila, 1, 1, PESTANAS[n].length).setValues([aFila_(n, o)]); }
function borrarFila_(n, o) { tab_(n).deleteRow(o._fila); }
function reescribir_(n, objs) {
  const h = tab_(n), u = h.getLastRow(), filas = objs.map(o => aFila_(n, o)); // convierte antes de borrar nada
  if (u > 1) h.getRange(2, 1, u - 1, PESTANAS[n].length).clearContent();
  if (filas.length) anadir_(n, objs);
}
function formatos_(n) {
  return PESTANAS[n].map(c => COL_FECHA.indexOf(c) >= 0 ? 'dd/mm/yyyy' : COL_FECHA_HORA.indexOf(c) >= 0 ? 'dd/mm/yyyy hh:mm' :
    c === 'cantidad' ? '0.###' : COL_NUMERO.indexOf(c) >= 0 ? '#,##0.00' : COL_LOGICA.indexOf(c) >= 0 ? 'General' : '@');
}

function prop_(k, defecto) { const v = PropertiesService.getScriptProperties().getProperty(k); return v ? JSON.parse(v) : defecto; }
function guardarProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, JSON.stringify(v)); }

/** Crea lo que falte. Nunca toca Hoja 1 ni EUROS. */
function asegurarPestanas_() {
  const ss = hoja_();
  Object.keys(PESTANAS).forEach(n => {
    const cols = PESTANAS[n]; let h = ss.getSheetByName(n);
    if (!h) {
      h = ss.insertSheet(n, ss.getNumSheets());
      h.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      h.setFrozenRows(1);
    } else {
      const cab = h.getRange(1, 1, 1, cols.length).getValues()[0];
      if (cab.every(x => x === '')) h.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      else if (cols.some((c, i) => cab[i] !== c)) throw new Error('La pestaña ' + n + ' tiene otras columnas. No la toco para no estropear nada.');
    }
  });
}

/** Fórmula de una celda de gasto. Columna 5 (E) = enero de 2027. */
function formulaGasto(fila, columna) {
  const mes = columna - 4, sig = mes === 12 ? 'DATE(2028;1;1)' : 'DATE(2027;' + (mes + 1) + ';1)';
  return '=SUMIFS(Movimientos!$E:$E;Movimientos!$F:$F;$A' + fila + ';Movimientos!$B:$B;">="&DATE(2027;' + mes + ';1);Movimientos!$B:$B;"<"&' + sig + ';Movimientos!$L:$L;"<>ignorado")';
}
function igualFormula_(a, b) { return String(a).replace(/[\s']/g, '').replace(/,/g, ';').toUpperCase() === String(b).replace(/[\s']/g, '').replace(/,/g, ';').toUpperCase(); }

/** Pone las fórmulas de E a P solo en celdas de gasto vacías. Devuelve los avisos. */
function ponerFormulas_() {
  const h = hoja_().getSheetByName('Hoja 1'), avisos = []; let puestas = 0;
  if (!h) return { puestas: 0, avisos: ['No encuentro la pestaña Hoja 1.'] };
  const rotulos = h.getRange(1, 1, 24, 1).getValues().map(f => String(f[0]));
  const meses = h.getRange(1, 5, 1, 12).getValues()[0].map(x => String(x).trim().toUpperCase());
  const esperados = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
  if (esperados.some((m, i) => meses[i] !== m) || CATEGORIAS.some(c => rotulos[FILAS_GASTO[c] - 1] !== c))
    return { puestas: 0, avisos: ['Hoja 1 no tiene las filas o los meses esperados. No he puesto ninguna fórmula.'] };
  const rango = h.getRange(1, 5, 24, 12), val = rango.getValues(), form = rango.getFormulas();
  // Primero una sola, y se comprueba que la hoja la acepta.
  const orden = [['SUPERMARKET', 0]];
  CATEGORIAS.forEach(c => { for (let m = 0; m < 12; m++) if (!(c === 'SUPERMARKET' && m === 0)) orden.push([c, m]); });
  for (let i = 0; i < orden.length; i++) {
    const c = orden[i][0], m = orden[i][1], fila = FILAS_GASTO[c], f = formulaGasto(fila, m + 5);
    if (form[fila - 1][m]) { if (!igualFormula_(form[fila - 1][m], f)) avisos.push(c + ', ' + meses[m].toLowerCase() + ' de 2027: tiene otra fórmula. No la he cambiado.'); continue; }
    if (val[fila - 1][m] !== '') { avisos.push(c + ', ' + meses[m].toLowerCase() + ' de 2027: hay un valor escrito a mano. No lo he sobrescrito.'); continue; }
    const celda = h.getRange(fila, m + 5);
    celda.setFormula(f); puestas++;
    if (i === 0) {
      SpreadsheetApp.flush();
      if (typeof celda.getValue() !== 'number') { celda.clearContent(); return { puestas: 0, avisos: ['La hoja no acepta la fórmula de prueba. No he puesto ninguna.'] }; }
    }
  }
  return { puestas: puestas, avisos: avisos };
}

function tipoCambio_() {
  const h = hoja_().getSheetByName('EUROS'), v = h ? h.getRange('B36').getValue() : 0;
  return typeof v === 'number' && v > 5 && v < 20 ? v : 0;
}
