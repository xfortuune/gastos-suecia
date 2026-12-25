const test = require('node:test'), assert = require('node:assert/strict');
const R = require('./cargar')(['Logica', 'Revolut']);
const cab = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n';
const csv = cab + `CARD_PAYMENT,Current,2026-12-20 17:34:02,2026-12-21 10:00:00,Willys Testby,-176.01,0.00,SEK,COMPLETED,1000.00
CARD_PAYMENT,Current,2026-12-19 12:00:00,,Okänd Butik,-50.00,0.00,SEK,PENDING,
EXCHANGE,Current,2026-12-18 12:00:00,2026-12-18 12:00:00,Exchanged to SEK,-100.00,0.00,EUR,COMPLETED,5
TRANSFER,Current,2026-12-17 12:00:00,2026-12-17 12:00:00,"To Persona, Prueba",-4000.00,0.00,SEK,COMPLETED,5
TOPUP,Current,2026-12-16 12:00:00,2026-12-16 12:00:00,Top-up,500.00,0.00,SEK,COMPLETED,5
CARD_PAYMENT,Current,2026-12-15 12:00:00,2026-12-15 12:00:00,PokerStars,-200.00,0.00,SEK,COMPLETED,5
CARD_REFUND,Current,2026-12-14 12:00:00,2026-12-14 12:00:00,Zara,300.00,0.00,SEK,COMPLETED,5
CARD_PAYMENT,Current,2026-12-13 12:00:00,2026-12-13 12:00:00,Comercio Raro,-10.00,1.00,SEK,COMPLETED,5`;
test('clasifica cada tipo de fila', () => {
  const r = R.leerRevolut(csv); assert.equal(r.errores.length, 0);
  const c = r.filas.map(f => R.clasificarRevolut(f, []));
  assert.deepEqual([...c.map(x => x.estado)], ['confirmado', 'ignorado', 'ignorado', 'por revisar', 'ignorado', 'ignorado', 'confirmado', 'por revisar']);
  assert.equal(c[0].categoria, 'SUPERMARKET'); assert.equal(c[6].importe, -300); assert.equal(c[6].categoria, 'CLOTHES'); assert.equal(c[7].importe, 11);
  assert.equal(r.filas[3].descripcion, 'To Persona, Prueba');
});
test('cabeceras en español, con otro orden y punto y coma', () => {
  const r = R.leerRevolut('Descripción;Tipo;Producto;Fecha de inicio;Fecha de finalización;Importe;Comisión;Divisa;Estado;Saldo\nLidl;Pago con tarjeta;Actual;2026-12-20 10:00:00;;-12,50;0,00;EUR;COMPLETADO;3');
  assert.equal(r.filas[0].importe, -12.5); assert.equal(R.clasificarRevolut(r.filas[0], []).estado, 'confirmado');
});
test('la clave no cambia al completarse ni al exportar otro periodo, y distingue repetidos', () => {
  const l = 'CARD_PAYMENT,Current,2026-12-19 12:00:00,,SL,-43.00,0.00,SEK,PENDING,\n', m = 'CARD_PAYMENT,Current,2026-12-19 12:00:00,2026-12-20 01:00:00,SL,-43.00,0.00,SEK,COMPLETED,99\n';
  assert.equal(R.leerRevolut(cab + l).filas[0].clave, R.leerRevolut(cab + m).filas[0].clave);
  const d = R.leerRevolut(cab + m + m).filas; assert.notEqual(d[0].clave, d[1].clave);
});
test('rechaza un CSV que no es de Revolut', () => assert.throws(() => R.leerRevolut('a,b\n1,2'), /No parece/));
test('la regla del usuario manda y las palabras son completas', () => {
  assert.equal(R.categoriaDeComercio('Willys Testby', [{ clase: 'comercio', texto: 'willys', valor: 'FASTFOOD' }]), 'FASTFOOD');
  assert.equal(R.categoriaDeComercio('Musica Shop', []), ''); assert.equal(R.categoriaDeComercio('ICA Kvantum', []), 'SUPERMARKET');
});
const T = (id, total, f) => ({ id, tienda: 'Willys', total, fecha_hora: f || '2026-12-20T17:33' });
const P = (id, importe, moneda, fecha) => ({ id, comercio: 'WILLYS TESTBY', importe, moneda, fecha: fecha || '2026-12-20' });
test('cruce en SEK exacto y con margen de 3 días', () => {
  assert.equal(R.cruzar([T(1, 100)], [P('a', 100, 'SEK', '2026-12-23')], 11).parejas.length, 1);
  assert.equal(R.cruzar([T(1, 100)], [P('a', 100, 'SEK', '2026-12-24')], 11).parejas.length, 0);
  assert.equal(R.cruzar([T(1, 100)], [P('a', 100.01, 'SEK')], 11).parejas.length, 0);
});
test('cruce en EUR con ±3 %', () => {
  assert.equal(R.cruzar([T(1, 110)], [P('a', 10.25, 'EUR')], 11).parejas.length, 1);
  assert.equal(R.cruzar([T(1, 110)], [P('a', 10.4, 'EUR')], 11).parejas.length, 0);
});
test('con varios candidatos pregunta, en los dos sentidos', () => {
  let r = R.cruzar([T(1, 100), T(2, 100)], [P('a', 100, 'SEK')], 11); assert.equal(r.parejas.length, 0); assert.equal(r.dudas[0].tickets.length, 2);
  r = R.cruzar([T(1, 100)], [P('a', 100, 'SEK'), P('b', 100, 'SEK')], 11); assert.equal(r.parejas.length, 0); assert.equal(r.dudas.length, 2);
});
test('conversión de moneda', () => { assert.equal(R.aSek(10, 'EUR', 11.234), 112.34); assert.equal(R.aSek(10, 'SEK', 11), 10); assert.equal(R.aSek(10, 'USD', 11), null); assert.equal(R.aSek(10, 'EUR', 0), null); });
