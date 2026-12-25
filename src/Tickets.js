/**
 * Lectores de tickets (lógica pura). Un perfil por tienda sobre un motor común.
 * AVISO: escritos sin tickets reales. La validación contra el total impreso es la red de seguridad.
 */
const IMPORTE_FINAL = /(-\s?\d{1,3}(?:[ .\u00a0]\d{3})*[.,]\d{2}|\d{1,3}(?:[ .\u00a0]\d{3})*[.,]\d{2}-|\d{1,6}[.,]\d{2}-?|\d{1,3}(?:[ .\u00a0]\d{3})+[.,]\d{2})\s*(?:kr|sek)?\s*[A-D*]?$/i;

const PERFILES = {
  Willys: { total: /^(?:totalt|att betala|summa)(?!\s+\d+\s+(?:varor|vara))\b/i },
  ICA: { total: /^(?:betalat|att betala|totalt?|summa)(?!\s*\(|\s+\d+\s+(?:varor|vara))\b/i, codigo: true },
  Lidl: { total: /^(?:att betala|totalt|summa)\b/i }
};
const NO_ES_PRODUCTO = /^(moms|varav|netto|brutto|kort\b|kontokort|mottaget|bankkort|mastercard|visa|swish|kontant|växel|tillbaka|org\.?\s?nr|tel|kvitto|kassa|datum|tid\b|start sj|slut sj|beskrivning|artikel|antal|delsumma|total rabatt|din rabatt|du har sparat|erhållen rabatt|totalt \d+ var|öppet|bonus|ref|butik|terminal|aid|tvr|tsi|kontroll|spara|välkommen|tack)/i;
const ES_DESCUENTO = /rabatt|prisneds|nedsatt|kampanj|kupong|erbjudande|extrapris|lidl plus|willys plus|stammis|\d+\s*för\s*\d+|köp \d+ betala/i;

function importeAlFinal(linea) {
  const m = IMPORTE_FINAL.exec(linea);
  if (!m) return null;
  return { valor: numeroSv(m[1]), resto: linea.slice(0, m.index).trim() };
}

function fechaDeTicket(texto) {
  let f = '', h = '';
  let m = /(20\d{2})[-.\/](\d{2})[-.\/](\d{2})/.exec(texto);
  if (m) f = m[1] + '-' + m[2] + '-' + m[3];
  if (!esISO(f)) {
    m = /(?:^|\D)(\d{2})[.\/-](\d{2})[.\/-](20\d{2}|\d{2})(?!\d)/.exec(texto);
    if (m) f = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2] + '-' + m[1];
  }
  if (!esISO(f)) return '';
  const pos = m ? m.index : 0;
  const hora = /(?:^|[^\d:,.])([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?![\d:])/;
  const hm = hora.exec(texto.slice(pos)) || hora.exec(texto);
  if (hm) h = hm[1] + ':' + hm[2];
  return f + 'T' + (h || '00:00');
}

/** Separa cantidad y precio de "BANAN 0,932kg*24,90kr/kg" o "MJÖLK 2st*15,90". */
function cantidadEnNombre(nombre) {
  let m = /\s*(\d+[.,]\d+)\s*kg\s*[x*×à]\s*(\d+[.,]\d{2})\s*(?:kr|sek)?\s*(?:\/\s*kg)?\s*$/i.exec(nombre);
  if (m) return { nombre: nombre.slice(0, m.index).trim(), cantidad: numeroSv(m[1]), unidad: 'kg', precio: numeroSv(m[2]) };
  m = /\s*(\d+)\s*(?:st)?\s*[x*×à]\s*(\d+[.,]\d{2})\s*(?:kr|sek)?\s*(?:\/\s*st)?\s*$/i.exec(nombre);
  if (m) return { nombre: nombre.slice(0, m.index).trim(), cantidad: +m[1], unidad: 'st', precio: numeroSv(m[2]) };
  return null;
}
/** Fila de ICA: nombre, código, precio, cantidad y unidad. */
function filaConCodigo(resto) {
  const m = /^\*?\s*(.+?)\s+(\d{4,14})\s+(-?\d+[.,]\d{2})\s+(-?\d+(?:[.,]\d+)?)\s*(st|kg)$/i.exec(resto);
  return m ? { nombre: m[1].trim(), precio: numeroSv(m[3]), cantidad: numeroSv(m[4]), unidad: m[5].toLowerCase() } : null;
}

function leerTicket(texto, tiendaElegida) {
  const lineas = String(texto || '').split(/\r?\n/).map(l => l.replace(/[\u00a0\t ]+/g, ' ').trim()).filter(Boolean);
  const cabecera = lineas.slice(0, 8).join('\n');
  const tienda = tiendaElegida || detectarTienda(cabecera) || detectarTienda(lineas.join('\n'));
  const perfil = PERFILES[tienda] || PERFILES.Willys;
  const t = { tienda: tienda, sucursal: '', fecha_hora: fechaDeTicket(lineas.join('\n')), total: null, productos: [], descuentos: 0, pant: 0, redondeo: 0, avisos: [] };
  const suc = lineas.slice(0, 8).find(l => tienda && detectarTienda(l) === tienda && !importeAlFinal(l));
  if (suc) t.sucursal = limpiarTexto(suc);
  let ultimo = null, pendiente = '';

  for (const linea of lineas) {
    const imp = importeAlFinal(linea);
    if (/avrundning/i.test(linea)) { if (imp) t.redondeo = redondear2(t.redondeo + imp.valor); continue; }
    if (perfil.total.test(linea) && imp) {
      // Tras el primer total solo se acepta otro si es el mismo ya redondeado (así no entran los totales de IVA o de pago parcial).
      if (!/moms/i.test(linea) && (t.total === null || Math.abs(imp.valor - t.total) < 1)) t.total = imp.valor;
      pendiente = ''; continue;
    }
    if (t.total !== null) continue;

    // Línea que solo detalla la cantidad del producto anterior o del siguiente importe.
    const soloCant = cantidadEnNombre(' ' + linea);
    if (soloCant && !soloCant.nombre) {
      if (pendiente) { continue; }
      if (ultimo) { ultimo.cantidad = soloCant.cantidad; ultimo.unidad = soloCant.unidad; ultimo.precio_unitario = soloCant.precio; }
      continue;
    }
    if (!imp) { pendiente = (!NO_ES_PRODUCTO.test(linea) && /^[*\p{L}]/u.test(linea) && linea.length < 45) ? linea : ''; continue; }
    if (NO_ES_PRODUCTO.test(linea)) { pendiente = ''; continue; }

    let resto = imp.resto, valor = imp.valor;
    const cant = filaConCodigo(resto) || cantidadEnNombre(' ' + resto);
    if (cant && !cant.nombre) {
      if (pendiente) { cant.nombre = pendiente; }
      else if (ultimo && Math.abs(ultimo.importe - valor) < 0.005) {
        ultimo.cantidad = cant.cantidad; ultimo.unidad = cant.unidad; ultimo.precio_unitario = cant.precio; continue;
      }
    }
    const nombre = limpiarTexto((cant ? cant.nombre : resto).replace(/^\*\s*/, ''));
    pendiente = '';
    if (!nombre) { t.avisos.push('Importe sin nombre: ' + valor.toFixed(2)); continue; }

    if (/(^|[^\p{L}])\+?(retur)?pant(retur)?($|[^\p{L}])/iu.test(nombre)) {
      const v = /retur/i.test(nombre) ? -Math.abs(valor) : valor;
      t.pant = redondear2(t.pant + v); continue;
    }
    const esRetorno = /(^|\s)(retur|återköp)/i.test(nombre);
    if (!esRetorno && (ES_DESCUENTO.test(nombre) || (valor < 0 && ultimo))) {
      const d = -Math.abs(valor);
      t.descuentos = redondear2(t.descuentos + d);
      if (ultimo) { ultimo.descuento = redondear2(ultimo.descuento + d); ultimo.importe = redondear2(ultimo.importe + d); }
      else t.sin_asignar = redondear2((t.sin_asignar || 0) + d);
      continue;
    }
    ultimo = {
      nombre: nombre, cantidad: cant ? cant.cantidad : 1, unidad: cant ? cant.unidad : 'st',
      precio_unitario: cant ? cant.precio : valor, descuento: 0, importe: valor
    };
    if (esRetorno && ultimo.importe > 0) ultimo.importe = -ultimo.importe;
    t.productos.push(ultimo);
  }
  if (!t.tienda) t.avisos.push('No he reconocido la tienda');
  if (!t.fecha_hora) t.avisos.push('No he encontrado la fecha');
  return Object.assign(t, validarTicket(t));
}

/** Suma de líneas (ya con su descuento) + descuentos sin asignar + pant + redondeo frente al total impreso. */
function validarTicket(t) {
  const lineas = (t.productos || []).reduce((s, p) => s + Number(p.importe || 0), 0);
  const suma = redondear2(lineas + Number(t.sin_asignar || 0) + Number(t.pant || 0) + Number(t.redondeo || 0));
  const hay = t.total !== null && t.total !== '' && isFinite(t.total);
  const diferencia = hay ? redondear2(Number(t.total) - suma) : null;
  return { suma: suma, diferencia: diferencia, cuadra: hay && (t.productos || []).length > 0 && Math.abs(diferencia) < 0.005 };
}

function mismoTicket(a, b) {
  return a.tienda === b.tienda && String(a.fecha_hora).slice(0, 16) === String(b.fecha_hora).slice(0, 16) && Math.abs(a.total - b.total) < 0.005;
}
