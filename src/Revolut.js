/** Importación de Revolut y cruce con tickets (lógica pura). */
const COLUMNAS_REVOLUT = {
  tipo: ['type', 'tipo', 'typ'], producto: ['product', 'producto', 'produkt'],
  inicio: ['started date', 'fecha de inicio', 'startdatum', 'date started utc'],
  fin: ['completed date', 'fecha de finalizacion', 'slutdatum', 'fecha de fin', 'date completed utc'],
  descripcion: ['description', 'descripcion', 'beskrivning'], importe: ['amount', 'importe', 'cantidad', 'belopp'],
  comision: ['fee', 'comision', 'tarifa', 'avgift'], moneda: ['currency', 'divisa', 'moneda', 'valuta'],
  estado: ['state', 'estado', 'status']
};

function numeroRevolut(s) {
  const t = String(s == null ? '' : s).trim();
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return numeroSv(t);
}
function fechaRevolut(s) {
  let m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?/.exec(s || '');
  if (m) return m[1] + 'T' + (m[2] || '00:00');
  m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})(?:[ ,]+(\d{1,2}:\d{2}(?::\d{2})?))?/.exec(s || '');
  return m ? m[3] + '-' + dosCifras(m[2]) + '-' + dosCifras(m[1]) + 'T' + (m[4] || '00:00') : '';
}

function leerRevolut(texto) {
  const filas = leerCsv(texto);
  if (filas.length < 1) throw new Error('El archivo está vacío.');
  const cab = filas[0].map(sinAcentosEs), col = {};
  Object.keys(COLUMNAS_REVOLUT).forEach(k => { col[k] = cab.findIndex(c => COLUMNAS_REVOLUT[k].indexOf(c) >= 0); });
  const faltan = ['tipo', 'inicio', 'descripcion', 'importe', 'moneda', 'estado'].filter(k => col[k] < 0);
  if (faltan.length) throw new Error('No parece un CSV de Revolut. No encuentro estas columnas: ' + faltan.join(', ') + '.');
  const veces = {}, salida = [], errores = [];
  filas.slice(1).forEach((f, i) => {
    const v = k => col[k] >= 0 ? (f[col[k]] || '').trim() : '';
    const r = { tipo: v('tipo'), producto: v('producto'), inicio: fechaRevolut(v('inicio')), descripcion: limpiarTexto(v('descripcion')),
      importe: numeroRevolut(v('importe')), comision: numeroRevolut(v('comision')) || 0, moneda: v('moneda').toUpperCase(), estado: v('estado') };
    if (!r.inicio || r.importe === null || !r.moneda) { errores.push('Fila ' + (i + 2) + ': fecha, importe o moneda ilegible'); return; }
    // Clave estable: no usa estado, saldo ni fecha de fin, que cambian entre exportaciones.
    const base = [r.inicio, normalizar(r.tipo), normalizar(r.descripcion), r.importe.toFixed(2), r.moneda].join('|');
    veces[base] = (veces[base] || 0) + 1;
    r.clave = base + '|' + veces[base];
    salida.push(r);
  });
  return { filas: salida, errores: errores };
}

/** Decide qué es cada fila. Devuelve {estado, categoria, importe, motivo}; importe positivo = gasto. */
function clasificarRevolut(r, reglas) {
  const tipo = sinAcentosEs(r.tipo).replace(/_/g, ' '), desc = sinAcentosEs(r.descripcion), est = sinAcentosEs(r.estado);
  const gasto = redondear2(-(r.importe - Math.abs(r.comision)));
  const ign = motivo => ({ estado: 'ignorado', categoria: '', importe: gasto, motivo: motivo });
  if (!/^(completed|completad[oa]|slutford|genomford|klar|finalizad[oa])$/.test(est)) return ign('no completada');
  if (/exchange|cambio|vaxling|valutavaxl/.test(tipo) || /^(exchanged|cambiado|convertido|vaxlat)\b/.test(desc)) return ign('cambio de divisa');
  const cat = categoriaDeComercio(r.descripcion, reglas);
  if (cat === 'IGNORAR') return ign('póker o juego (o regla tuya)');
  if (/^(to|from|a|de|till|fran) (your |tu |mi |ditt )?(sek|eur|pocket|savings|ahorro|instant access|sparkonto|main|principal)\b/.test(desc) || /savings|deposit|ahorro|sparande/.test(sinAcentosEs(r.producto))) return ign('entre tus cuentas');
  const reembolso = /refund|reembolso|devolucion|aterbetal|chargeback|revert/.test(tipo);
  const tarjeta = /card|tarjeta|kort/.test(tipo);
  if (/top ?up|recarga|insattning|pafyllning|interest|interes|cashback|reward/.test(tipo)) return ign('ingreso');
  if (/transfer|transferencia|overforing/.test(tipo)) {
    if (r.importe > 0) return ign('ingreso');
    return { estado: 'por revisar', categoria: '', importe: gasto, motivo: 'transferencia a una persona' };
  }
  if (r.importe > 0 && !reembolso && !tarjeta) return ign('ingreso');
  if (gasto === 0) return ign('importe cero');
  if (/atm|cajero|uttag|cash withdrawal/.test(tipo)) return { estado: 'por revisar', categoria: '', importe: gasto, motivo: 'retirada de efectivo' };
  const motivo = r.importe > 0 ? 'reembolso' : '';
  if (!cat) return { estado: 'por revisar', categoria: '', importe: gasto, motivo: motivo ? 'reembolso de comercio sin categoría' : 'comercio sin categoría' };
  return { estado: 'confirmado', categoria: cat, importe: gasto, motivo: motivo };
}

function aSek(importe, moneda, tipoCambio) {
  if (moneda === 'SEK') return redondear2(importe);
  if (moneda === 'EUR' && tipoCambio > 0) return redondear2(importe * tipoCambio);
  return null;
}

/** ¿Este pago puede ser el de este ticket? pago: {comercio, fecha, importe (positivo), moneda} */
function pagoEncaja(ticket, pago, tipoCambio) {
  if (!(pago.importe > 0) || detectarTienda(pago.comercio) !== ticket.tienda) return false;
  if (Math.abs(diasEntre(ticket.fecha_hora, pago.fecha)) > 3) return false;
  if (pago.moneda === 'SEK') return Math.abs(pago.importe - ticket.total) < 0.005;
  if (pago.moneda === 'EUR' && tipoCambio > 0 && ticket.total > 0) return Math.abs(pago.importe * tipoCambio / ticket.total - 1) <= 0.03;
  return false;
}

/** Une solo cuando la pareja es única en los dos sentidos. Lo demás queda como duda. */
function cruzar(tickets, pagos, tipoCambio) {
  const porPago = pagos.map(p => tickets.filter(t => pagoEncaja(t, p, tipoCambio)));
  const parejas = [], dudas = [];
  pagos.forEach((p, i) => {
    if (!porPago[i].length) return;
    const t = porPago[i][0];
    const rivales = porPago.filter(l => l.indexOf(t) >= 0).length;
    if (porPago[i].length === 1 && rivales === 1) parejas.push({ ticket: t, pago: p });
    else dudas.push({ pago: p, tickets: porPago[i] });
  });
  return { parejas: parejas, dudas: dudas };
}
