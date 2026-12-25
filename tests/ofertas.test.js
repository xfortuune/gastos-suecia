const test = require('node:test'), assert = require('node:assert/strict');
const O = require('./cargar')(['Logica', 'OfertasLogica']);
const ica = (o) => ({ id: '1', details: { brand: 'Marca', packageInformation: '500 g', name: 'Smör', mechanicInfo: '40 kr/st', customerInformation: '' }, validTo: '2026-12-27T00:00:00', comparisonPrice: '80:00/kg', restriction: '', parsedMechanics: { quantity: 1, value2: '40', value4: '/st' }, stores: [{ regularPrice: '59,50-70,50', storeInd: true }], traits: ['Butiksunikt'], ...o });
const pag = l => 'x"weeklyOffers":' + JSON.stringify(l).replace('"id"', '"usesLeft":undefined,"id"') + ',"otro":[]';
test('ICA: precio directo, X för Y, por kilo y paga 2 lleva 3', () => {
  const r = O.leerOfertasIca(pag([ica(), ica({ id: '2', parsedMechanics: { quantity: 2, value2: '75', value4: '' }, restriction: 'Max 1 köp/hushåll', comparisonPrice: '250:00/kg' }),
    ica({ id: '3', parsedMechanics: { quantity: 0, value2: '69', value4: '/kg' }, comparisonPrice: '', traits: ['Stammis'] }),
    ica({ id: '4', details: { name: 'Sill', packageInformation: '220-245 g', mechanicInfo: 'Köp 3 betala för 2' }, parsedMechanics: { quantity: 3 }, comparisonPrice: '', stores: [{ regularPrice: '27,00' }] })]), 'X');
  assert.equal(r.fallos.length, 0); const [a, b, c, d] = r.ofertas;
  assert.equal(a.precio, 40); assert.equal(a.comparativo, 80); assert.equal(a.precio_anterior, 70.5); assert.equal(a.valida_hasta, '2026-12-27');
  assert.equal(b.tipo, 'X för Y'); assert.equal(b.precio_unidad, 37.5); assert.equal(b.maximo, '1 compra por hogar');
  assert.equal(c.tipo, 'por kilo'); assert.equal(c.comparativo, 69); assert.equal(c.socio, 'sí');
  assert.equal(d.precio, 54); assert.equal(d.precio_unidad, 18); assert.equal(d.cantidad_minima, 3);
});
test('ICA: si la página cambia, falla en vez de inventar', () => assert.throws(() => O.leerOfertasIca('<html></html>', ''), /ha cambiado/));
const esc = o => '<div data-grid-data="' + JSON.stringify(o).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"></div>';
const lidl = { productId: 7, title: 'Vispgrädde', storeStartDate: 1797807600, storeEndDate: 1798412399, keyfacts: { description: '<ul><li>Max 4 f&ouml;rp./hush&aring;ll</li></ul>' }, price: { price: 19.9, oldPrice: 25.65, basePrice: { text: '39,80 kr/l' }, packaging: { text: '500 ml' } } };
test('Lidl: precio normal, precio Lidl Plus, fechas y máximo', () => {
  const plus = { ...lidl, productId: 8, price: {}, lidlPlus: [{ price: { price: 7.9, basePrice: { text: '/kg' } }, highlightText: '-38%' }], regionsPrices: { 1: { currentLidlPlusPrice: { price: { oldPrice: 12.9 } } } } };
  const r = O.leerOfertasLidl(esc(lidl) + esc(plus), 'X'); assert.deepEqual([...r.fallos], []); const [a, b] = r.ofertas;
  assert.equal(a.comparativo, 39.8); assert.equal(a.comparativo_unidad, 'l'); assert.equal(a.socio, 'no'); assert.equal(a.maximo, '4 envases por hogar');
  assert.equal(a.valida_desde, '2026-12-21'); assert.equal(a.valida_hasta, '2026-12-27');
  assert.equal(b.tipo, 'por kilo'); assert.equal(b.socio, 'sí'); assert.equal(b.precio_anterior, 12.9);
});
test('Lidl: solo secciones de comida', () => assert.deepEqual([...O.seccionesLidl('<a href="/c/store/mandag-soendag/a1?x=1"><a href="/c/store/badrum/a2"><a href="/c/store/mandag-soendag/a1">')], ['/c/store/mandag-soendag/a1']));
test('tamaños', () => {
  for (const [t, c, u] of [['500 g', 0.5, 'kg'], ['6 x 33 cl', 1.98, 'l'], ['ca 1,2 kg', 1.2, 'kg'], ['220-245 g', 0.22, 'kg'], ['12-pack', 12, 'st'], ['1,5L', 1.5, 'l']]) { const r = O.leerTamano(t); assert.equal(r.cantidad, c, t); assert.equal(r.unidad, u, t); }
  assert.equal(O.leerTamano('Klass 1'), null);
});
const fav = x => ({ id: 'f', nombre: 'Pechuga', busqueda: 'kycklingbröstfilé', excluidas: '', marca: '', tam_min: '', tam_max: '', unidad: 'kg', objetivo: '', activo: true, ...x });
const of = x => ({ id: 'o', tienda: 'ICA', producto: 'Kycklingbröstfilé', marca: 'Kronfågel', tamano: '900 g', precio: 90, tipo: 'precio directo', cantidad_minima: 1, precio_unidad: 90, comparativo: 100, comparativo_unidad: 'kg', precio_anterior: 120, valida_desde: '2026-12-21', valida_hasta: '2026-12-27', ...x });
test('coincidencias: ni salchicha ni comida de gato', () => {
  assert.equal(O.coincideOferta(fav(), of()), 'tuyo'); assert.equal(O.coincideOferta(fav(), of({ producto: 'Kycklingkorv' })), '');
  assert.equal(O.coincideOferta(fav(), of({ producto: 'Kattmat kycklingbröstfilé' })), ''); assert.equal(O.coincideOferta(fav(), of({ producto: 'Korv med kycklingbröstfilé' })), 'parecido');
  assert.equal(O.coincideOferta(fav({ busqueda: 'mjölk' }), of({ producto: 'Mjölkchoklad' })), ''); assert.equal(O.coincideOferta(fav({ busqueda: 'mjölk' }), of({ producto: 'Mellanmjölk' })), 'parecido');
});
test('una mezcla no es el producto', () => { assert.equal(O.coincideOferta(fav({ busqueda: 'smör' }), of({ producto: 'Havssalt smör & raps' })), 'parecido'); assert.equal(O.coincideOferta(fav({ busqueda: 'smör' }), of({ producto: 'Smör' })), 'tuyo'); });
test('otra marca o tamaño es "parecido", y "no es esto" se recuerda', () => {
  assert.equal(O.coincideOferta(fav({ marca: 'Guldfågeln' }), of()), 'parecido'); assert.equal(O.coincideOferta(fav({ tam_min: 1 }), of()), 'parecido'); assert.equal(O.coincideOferta(fav({ tam_min: 0.5, tam_max: 1 }), of()), 'tuyo');
  const f = fav({ excluidas: 'Kycklingbröstfilé Kronfågel' }); assert.equal(O.coincideOferta(f, of()), ''); assert.equal(O.coincideOferta(f, of({ marca: 'ICA' })), 'tuyo');
});
const compra = (imp, n) => ({ nombre_original: n || 'KYCKLINGBRÖSTFILÉ 900G', nombre_normalizado: '', cantidad: 1, unidad: 'st', importe: imp, fecha: '2026-12-01', tienda: 'Willys' });
test('valora por kilo contra mis compras, y lo dice si no mejora', () => {
  let v = O.valorarOferta(fav(), of(), [compra(108), compra(108), compra(108)]); assert.equal(v.texto, '17 % menos que tu media (3 compras)');
  v = O.valorarOferta(fav(), of(), [compra(81)]); assert.equal(v.mejora, false); assert.match(v.texto, /^No mejora/);
  v = O.valorarOferta(fav(), of(), []); assert.match(v.texto, /Sin compras tuyas.*25 %/);
});
test('no compara unidades distintas', () => assert.equal(O.valorarOferta(fav({ unidad: 'l' }), of({ precio_anterior: '' }), [compra(50)]).ahorro, null));
test('nunca muestra ofertas caducadas y separa la próxima semana', () => {
  assert.equal(O.periodoOferta(of(), '2026-12-28'), 'caducada'); assert.equal(O.periodoOferta(of(), '2026-12-20'), 'proxima'); assert.equal(O.periodoOferta(of(), '2026-12-27'), 'actual');
  assert.equal(O.cruzarFavoritos([fav()], [of()], [], '2026-12-28').length, 0);
});
test('traducción propuesta', () => { assert.match(O.proponerSueco('Pechuga de pollo'), /kycklingbröstfilé/); assert.equal(O.proponerSueco('xyz'), ''); });
test('folleto: propone filas para revisar', () => { const r = O.leerFolleto('Smör\nArla 500 g\n39:90\nJmfpris 79:80/kg\nLäsk 2 för 45 kr', 'Willys', '2026-12-28', '2027-01-03'); assert.equal(r.length, 2); assert.equal(r[0].precio, 39.9); assert.equal(r[1].precio_unidad, 22.5); });
