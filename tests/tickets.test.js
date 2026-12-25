// Tickets INVENTADOS: imitan el estilo de cada tienda. No demuestran que lea los tuyos.
const test = require('node:test'), assert = require('node:assert/strict');
const L = require('./cargar')(['Logica', 'Tickets']);
const plano = x => JSON.parse(JSON.stringify(x));

test('números suecos', () => {
  for (const [a, b] of [['1 234,50', 1234.5], ['1.234,50', 1234.5], ['39:90', 39.9], ['39:-', 39], ['-5,00', -5], ['5,00-', -5], ['12.90', 12.9], ['abc', null], ['', null]]) assert.equal(L.numeroSv(a), b, a);
});
const willys = `Willys Testby
Org nr 556000-0000
2026-12-20 17:33
Start Självscanning
BANAN KLASS 1 0,932kg*24,90kr/kg 23,21
MJÖLK 3% 1,5L 2st*15,90 31,80
KYCKLINGBRÖSTFILÉ 900G 109,00
Rabatt: Kyckling -20,00
COLA ZERO 2st*18,00 36,00
2 för 30 -6,00
+PANT 2,00
Totalt 6 varor
Totalt 176,01 SEK
Mottaget Kontokort 176,01
Moms% Moms Netto Brutto
12,00 18,64 155,37 174,01`;
test('Willys: peso, varias unidades, descuentos y pant cuadran', () => {
  const t = L.leerTicket(willys);
  assert.equal(t.tienda, 'Willys'); assert.equal(t.fecha_hora, '2026-12-20T17:33'); assert.equal(t.total, 176.01);
  assert.equal(t.productos.length, 4); assert.equal(t.descuentos, -26); assert.equal(t.pant, 2);
  assert.deepEqual(plano(t.productos[0]), { nombre: 'BANAN KLASS 1', cantidad: 0.932, unidad: 'kg', precio_unitario: 24.9, descuento: 0, importe: 23.21 });
  assert.equal(t.productos[2].importe, 89); assert.equal(t.cuadra, true, 'diferencia ' + t.diferencia);
});
test('ICA: columnas con código de artículo, descuento y redondeo', () => {
  const t = L.leerTicket(`ICA Kvantum Testby
Datum 2026-12-21 Tid 18:05
Beskrivning Artikelnummer Pris Mängd Summa(SEK)
*Smör 500g 7310865000000 59,50 1,00 st 59,50
Smörrabatt -19,50
Tomat kvist 4085 39,90 0,52 kg 20,75
Loka 150cl 7310070000000 11,60 3,00 st 34,80
Loka 3 för 25 -9,80
Pant 2,00 3,00 st 6,00
Öresavrundning 0,25
Betalat 92,00
Moms % Moms Netto Brutto`);
  assert.equal(t.tienda, 'ICA'); assert.equal(t.fecha_hora, '2026-12-21T18:05');
  assert.equal(t.productos.length, 3); assert.equal(t.pant, 6); assert.equal(t.redondeo, 0.25);
  assert.equal(t.productos[1].unidad, 'kg'); assert.equal(t.cuadra, true, 'diferencia ' + t.diferencia);
});
test('Lidl: cantidad en la línea siguiente, pant devuelto y devolución', () => {
  const t = L.leerTicket(`Lidl Sverige
Testby
Mellanmjölk 31,80 B
2 x 15,90
Äpplen 14,95 B
0,500 kg x 29,90 SEK/kg
Lidl Plus rabatt -5,00
Pantretur -4,00
Retur Bröd -20,00
Att betala 17,75
22.12.2026 09:14`);
  assert.equal(t.tienda, 'Lidl'); assert.equal(t.fecha_hora, '2026-12-22T09:14');
  assert.equal(t.productos[0].cantidad, 2); assert.equal(t.productos[1].cantidad, 0.5); assert.equal(t.productos[1].unidad, 'kg');
  assert.equal(t.pant, -4); assert.equal(t.productos[2].importe, -20); assert.equal(t.cuadra, true, 'diferencia ' + t.diferencia);
});
test('si no cuadra lo dice, con la diferencia y sin inventar', () => {
  const t = L.leerTicket(willys.replace('MJÖLK 3% 1,5L 2st*15,90 31,80\n', ''));
  assert.equal(t.cuadra, false); assert.equal(t.diferencia, 31.8); assert.equal(t.total, 176.01);
});
test('sin total o sin productos nunca cuadra', () => {
  assert.equal(L.leerTicket('hola').cuadra, false); assert.equal(L.leerTicket('Willys\nTotalt 10,00').cuadra, false);
});
test('duplicado por tienda, fecha y hora, y total', () => {
  const t = L.leerTicket(willys);
  assert.ok(L.mismoTicket(t, { ...t })); assert.ok(!L.mismoTicket(t, { ...t, total: 176 })); assert.ok(!L.mismoTicket(t, { ...t, fecha_hora: '2026-12-20T17:34' }));
});
test('no guarda tarjetas ni IBAN y neutraliza fórmulas', () => {
  assert.equal(L.limpiarTexto('Kort ************1234'), 'Kort [oculto]'); assert.ok(!/\d{6}/.test(L.limpiarTexto('SE45 5000 0000 0583 9825 7466')));
  assert.ok(!/\d{5}/.test(L.limpiarTexto('kort 5555 4444 3333 1111'))); assert.equal(L.limpiarTexto('=IMPORTXML("x")')[0], 'I');
});
