const test = require('node:test'), assert = require('node:assert/strict');
const cargar = require('./cargar'), falso = require('./google-falso');
const ARCH = ['Logica', 'Tickets', 'Revolut', 'OfertasLogica', 'Hoja', 'Servidor', 'OfertasWeb'];
const PERSONAL = { presupuesto: { total: 1, comida: 1, alquiler: 1, suscripciones: 1, transporte: 1, otros: 1 }, tiendas: { ICA: { nombre: 'ICA Testby', url: 'https://ica.test/' }, Lidl: { nombre: 'Lidl', url: 'https://lidl.test/' } } };
const app = op => { const f = falso({ ahora: '2026-12-25T18:00:00Z', ...op }); const s = cargar(ARCH, { ...f.g, PERSONAL }); s.apiDatos(); return { f, s, d: () => JSON.parse(s.apiDatos()) }; };
const J = JSON.stringify, P = JSON.parse;
const tk = (o = {}) => J({ hash: o.hash || 'h' + (o.total || 100), archivo: 'a.pdf', pago: o.pago, ticket: { tienda: 'Willys', sucursal: 'Willys Testby', fecha_hora: o.fecha || '2026-12-20T17:33', total: o.total || 100, pant: 0, redondeo: 0, descuentos: 0, productos: [{ nombre: 'MJÖLK 1L', cantidad: 1, unidad: 'st', precio_unitario: o.linea || o.total || 100, descuento: 0, importe: o.linea || o.total || 100 }] } });
const cab = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n';
const pago = (imp, o = {}) => `${o.tipo || 'CARD_PAYMENT'},Current,${o.fecha || '2026-12-20 17:34:00'},x,${o.quien || 'Willys Testby'},${imp},0.00,${o.moneda || 'SEK'},${o.estado || 'COMPLETED'},1\n`;
const suma = d => Math.round(d.movimientos.filter(m => m.estado !== 'ignorado' && m.categoria === 'SUPERMARKET').reduce((s, m) => s + m.importe_sek, 0) * 100) / 100;

test('la base crea pestañas y 168 fórmulas, sin tocar 2026 ni celdas escritas', () => {
  const { f, s } = app(); const h = f.hojas['Hoja 1'];
  let n = 0; for (let r = 1; r <= 24; r++) for (let c = 5; c <= 16; c++) if (String(h.get(r, c))[0] === '=') n++;
  assert.equal(n, 168); assert.equal(h.get(10, 4), 1234); assert.equal(h.get(9, 5), ''); assert.equal(h.get(3, 5), ''); assert.equal(f.trig.length, 1);
  assert.match(h.get(10, 16), /DATE\(2027;12;1\).*DATE\(2028;1;1\)/);
  h.set(10, 6, 777); h.set(11, 5, ''); f.props.base = '0'; const d = P(s.apiDatos());
  assert.equal(h.get(10, 6), 777); assert.match(d.avisosFormulas[0], /SUPERMARKET, febrero.*a mano/); assert.equal(f.trig.length, 1);
});
test('si Hoja 1 no es la esperada, no escribe nada', () => {
  const f = falso(); f.hojas['Hoja 1'].set(10, 1, 'OTRA'); const s = cargar(ARCH, { ...f.g, PERSONAL }); s.apiDatos(); assert.equal(f.hojas['Hoja 1'].get(10, 5), '');
});
test('añadir y editar un gasto; la regla recordada resuelve los pendientes', () => {
  const { s, d } = app(); s.apiGuardarMovimiento(J({ importe_sek: '45,50', fecha: '2027-01-02', categoria: 'BUS', comercio: '123' }));
  let m = d().movimientos[0]; assert.equal(m.importe_sek, 45.5); assert.equal(m.fecha, '2027-01-02'); assert.equal(m.comercio, '123');
  assert.throws(() => s.apiGuardarMovimiento(J({ importe_sek: '5', fecha: '2027-01-02', categoria: 'INVENTADA' })), /categoría/); assert.throws(() => s.apiGuardarMovimiento(J({ importe_sek: 'x', fecha: '2027-01-02', categoria: 'BUS' })), /importe/);
  s.apiImportarRevolut(cab + pago(-10, { quien: 'Raro' }) + pago(-20, { quien: 'Raro', fecha: '2026-12-22 10:00:00' }));
  m = d().movimientos.find(x => x.comercio === 'Raro'); s.apiGuardarMovimiento(J({ ...m, categoria: 'CLOTHES', recordar: true }));
  assert.deepEqual(d().movimientos.filter(x => x.comercio === 'Raro').map(x => x.categoria + x.estado), ['CLOTHESconfirmado', 'CLOTHESconfirmado']);
});
test('subir un ticket dos veces no lo duplica (por hash y por datos)', () => {
  const { s, d } = app(); s.apiGuardarTicket(tk()); assert.throws(() => s.apiGuardarTicket(tk()), /ya está guardado/); assert.throws(() => s.apiGuardarTicket(tk({ hash: 'otro' })), /ya está guardado/);
  assert.throws(() => s.apiGuardarTicket(tk({ hash: 'h100', total: 5 })), /ya está/); assert.equal(d().tickets.length, 1); assert.equal(suma(d()), 100);
});
test('ticket que no cuadra: por revisar, con diferencia, y manda el total impreso', () => {
  const { s, d } = app(); const r = P(s.apiGuardarTicket(tk({ linea: 90 }))); assert.equal(r.cuadra, false); assert.equal(d().tickets[0].estado, 'por revisar'); assert.equal(d().tickets[0].diferencia, 10); assert.equal(suma(d()), 100);
  s.apiDarTicketPorBueno(d().tickets[0].id); assert.equal(d().tickets[0].estado, 'confirmado');
});
for (const [n, imp, mon] of [['SEK', -100, 'SEK'], ['EUR', -9.2, 'EUR']]) {
  test('ticket y pago en ' + n + ' cuentan una vez, llegue antes uno u otro', () => {
    let a = app(); a.s.apiGuardarTicket(tk()); a.s.apiImportarRevolut(cab + pago(imp, { moneda: mon })); assert.equal(suma(a.d()), 100); assert.equal(a.d().movimientos.length, 1); assert.equal(a.d().movimientos[0].moneda_original, mon);
    a.s.apiImportarRevolut(cab + pago(imp, { moneda: mon })); assert.equal(suma(a.d()), 100, 'reimportar tras cruzar');
    a = app(); a.s.apiImportarRevolut(cab + pago(imp, { moneda: mon })); assert.equal(suma(a.d()), mon === 'EUR' ? 101.2 : 100); a.s.apiGuardarTicket(tk()); assert.equal(suma(a.d()), 100); assert.equal(a.d().movimientos.length, 1);
  });
}
test('importar dos veces no duplica, y un pendiente se completa después', () => {
  const { s, d } = app(); s.apiImportarRevolut(cab + pago(-50, { quien: 'ICA', estado: 'PENDING' })); assert.equal(suma(d()), 0);
  const c = cab + pago(-50, { quien: 'ICA' }); s.apiImportarRevolut(c); const r = P(s.apiImportarRevolut(c)).resumen; assert.equal(r.repetidos, 1); assert.equal(r.nuevos, 0); assert.equal(suma(d()), 50); assert.equal(d().movimientos.length, 1);
});
test('varios tickets posibles: pregunta y no suma dos veces', () => {
  const { s, d } = app(); s.apiGuardarTicket(tk()); s.apiGuardarTicket(tk({ hash: 'b', fecha: '2026-12-21T10:00' }));
  s.apiImportarRevolut(cab + pago(-100)); let m = d().movimientos.find(x => /^cruce:/.test(x.notas)); assert.ok(m); assert.equal(suma(d()), 200);
  s.apiResolverCruce(m.id, d().tickets[0].id); assert.equal(suma(d()), 200); assert.equal(d().movimientos.length, 2);
});
test('varios pagos posibles al subir el ticket: pregunta antes de guardar', () => {
  const { s, d } = app(); s.apiImportarRevolut(cab + pago(-100) + pago(-100, { fecha: '2026-12-21 10:00:00' }));
  const r = P(s.apiGuardarTicket(tk())); assert.equal(r.elegir.length, 2); assert.equal(d().tickets.length, 0);
  s.apiGuardarTicket(tk({ pago: r.elegir[0].id })); assert.equal(suma(d()), 200); assert.equal(d().movimientos.length, 2);
});
test('gasto manual y luego Revolut: avisa de posible repetido', () => {
  const { s, d } = app(); s.apiGuardarMovimiento(J({ importe_sek: '43', fecha: '2026-12-20', categoria: 'BUS' })); s.apiImportarRevolut(cab + pago(-43, { quien: 'SL' }));
  assert.equal(d().movimientos.filter(m => m.categoria === 'BUS').length, 1); assert.match(d().movimientos[1].notas, /^posible repetido/);
});
test('EUR sin tipo de cambio queda por revisar, sin importe inventado', () => { const { s, d } = app({ tipoCambio: '#N/A' }); s.apiImportarRevolut(cab + pago(-10, { moneda: 'EUR', quien: 'Zara' })); const m = d().movimientos[0]; assert.equal(m.estado, 'por revisar'); assert.equal(m.importe_sek, ''); });
test('corregir un producto se recuerda', () => {
  const { s, d } = app(); s.apiGuardarTicket(tk()); s.apiCorregirProducto('MJÖLK 1L', 'leche', 'lácteos'); assert.equal(d().productos[0].nombre_normalizado, 'leche'); s.apiGuardarTicket(tk({ total: 7 })); assert.equal(d().productos[1].nombre_normalizado, 'leche');
});
const ica = '"weeklyOffers":' + J([{ id: '1', details: { brand: 'Arla', name: 'Smör', packageInformation: '500 g', mechanicInfo: '40 kr/st' }, validTo: '2026-12-27T00:00:00', comparisonPrice: '80:00/kg', parsedMechanics: { quantity: 1, value2: '40', value4: '/st' }, stores: [{ regularPrice: '59,50' }], traits: [] }]);
test('una tienda que falla no afecta a las demás; aviso, límite semanal y "no es esto"', () => {
  const { f, s, d } = app({ web: u => /ica/.test(u) ? ica : null });
  s.apiGuardarFavorito(J({ nombre: 'Mantequilla', busqueda: 'smör', excluidas: '', marca: '', tam_min: '', tam_max: '', unidad: 'kg', objetivo: '' }));
  s.lecturaSemanal(); let x = d(); assert.equal(x.ofertas.length, 1); assert.equal(x.lecturas.ICA.ok, true); assert.match(x.lecturas.Lidl.mensaje, /403/); assert.equal(x.lecturas.Willys.manual, true); assert.ok(!f.pedidas.some(u => /willys/.test(u)));
  assert.equal(f.correos.length, 1); assert.match(f.correos[0].c, /33 % menos/);
  s.apiActualizarOfertas(); assert.throws(() => s.apiActualizarOfertas(), /dos lecturas/); assert.equal(d().ofertas.length, 1);
  s.apiNoEsEsto(x.favoritos[0].id, x.ofertas[0].id); assert.equal(d().coincidencias.length, 0); s.lecturaSemanal(); assert.equal(f.correos.length, 1);
  f.reloj.ahora = '2026-12-28T06:00:00Z'; assert.equal(d().ofertas.length, 0, 'las caducadas no salen');
});
test('folleto: guarda lo revisado y volver a subirlo no duplica', () => {
  const { s, d } = app(); const x = J({ tienda: 'Willys', desde: '2026-12-21', hasta: '2026-12-27', filas: [{ producto: 'Läsk', precio: '45', cantidad_minima: '2', tamano: '1,5 l' }] });
  s.apiGuardarFolleto(x); s.apiGuardarFolleto(x); const o = d().ofertas; assert.equal(o.length, 1); assert.equal(o[0].comparativo, 15);
});
test('lista de la compra', () => { const { s, d } = app(); s.apiLista('Smör', 'ICA'); s.apiListaHecho(d().lista[0].id, true); assert.equal(d().lista[0].hecho, true); s.apiBorrar('Lista compra', d().lista[0].id); assert.equal(d().lista.length, 0); assert.throws(() => s.apiBorrar('Movimientos', 'x')); });
