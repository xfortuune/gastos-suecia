/** Ofertas: lectura de cada web, precio comparable y coincidencias con favoritos (lógica pura). */

/** Extrae el array o el objeto que empieza en la posición i, respetando las comillas. */
function extraerBloque(t, i) {
  let nivel = 0, com = false, esc = false;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (com) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') com = false; continue; }
    if (c === '"') com = true;
    else if (c === '[' || c === '{') nivel++;
    else if (c === ']' || c === '}') { nivel--; if (!nivel) return t.slice(i, j + 1); }
  }
  throw new Error('Datos incompletos en la página.');
}
function decodificarHtml(s) {
  const e = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ', ouml: 'ö', auml: 'ä', aring: 'å', Ouml: 'Ö', Auml: 'Ä', Aring: 'Å', eacute: 'é', egrave: 'è' };
  return String(s).replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, c) => c[0] === '#' ?
    String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1)) : (e[c] !== undefined ? e[c] : m));
}
/** "162:50/kg" | "65:22-88:24/liter" | "99,80 kr/kg" → {valor, unidad}. En un rango, el valor más alto (el caso peor). */
function leerComparativo(texto) {
  const m = /(\d[\d ]*(?:[.,:]\d+)?)(?:\s*-\s*(\d[\d ]*(?:[.,:]\d+)?))?\s*(?:kr)?\s*\/\s*(kg|liter|l|st)\b/i.exec(String(texto || ''));
  if (!m) return null;
  const v = numeroSv((m[2] || m[1]).replace(':', ','));
  return v === null ? null : { valor: v, unidad: /^l/i.test(m[3]) ? 'l' : m[3].toLowerCase() };
}
function maximoDeRango(texto) {
  const v = String(texto || '').split('-').map(x => numeroSv(x.replace(':', ','))).filter(x => x !== null);
  return v.length ? Math.max.apply(null, v) : '';
}
function idOferta(o) { return [o.tienda, o.ref, o.valida_hasta].join('-').replace(/[^\w-]/g, ''); }

/** Completa el precio por unidad y el comparable cuando la tienda no lo da. */
function completarOferta(o) {
  const n = o.cantidad_minima || 1;
  o.precio_unidad = o.tipo === 'por kilo' ? '' : redondear2(o.precio / n);
  if (!o.comparativo) {
    if (o.tipo === 'por kilo') { o.comparativo = o.precio; o.comparativo_unidad = 'kg'; }
    else {
      const t = leerTamano(o.tamano);
      if (t && o.precio_unidad) { o.comparativo = redondear2(o.precio_unidad / t.cantidad); o.comparativo_unidad = t.unidad; }
    }
  }
  o.id = o.id || idOferta(o);
  return o;
}
function ofertaVacia(tienda, sucursal) {
  return { id: '', tienda: tienda, sucursal: sucursal, producto: '', marca: '', tamano: '', precio: 0, tipo: 'precio directo', cantidad_minima: 1,
    comparativo: '', comparativo_unidad: '', precio_anterior: '', maximo: '', socio: 'desconocido', valida_desde: '', valida_hasta: '', condiciones: '', precio_unidad: '', ref: '' };
}

function leerOfertasIca(html, sucursal) {
  const i = html.indexOf('"weeklyOffers":[');
  if (i < 0) throw new Error('La página de ICA ha cambiado y no encuentro la lista de ofertas.');
  const bruto = extraerBloque(html, i + 15).replace(/("(?:[^"\\]|\\.)*")|\bundefined\b/g, (m, s) => s || 'null');
  const lista = JSON.parse(bruto), fallos = [], salida = [];
  lista.forEach(x => {
    try {
      const d = x.details || {}, m = x.parsedMechanics || {}, s = (x.stores || [])[0] || {};
      if (s.storeInd === false) return; // solo venta por internet
      const o = ofertaVacia('ICA', sucursal);
      o.ref = String(x.id); o.producto = limpiarTexto(d.name); o.marca = limpiarTexto(d.brand); o.tamano = limpiarTexto(d.packageInformation);
      o.precio_anterior = maximoDeRango(s.regularPrice);
      const n = Math.max(1, m.quantity || 1);
      const k = /k[öo]p (\d+) betala f[öo]r (\d+)/i.exec(d.mechanicInfo || '');
      if (k) {
        if (!o.precio_anterior) throw new Error('sin precio normal');
        o.tipo = 'X för Y'; o.cantidad_minima = +k[1]; o.precio = redondear2(o.precio_anterior * +k[2]);
      } else {
        o.precio = numeroSv(m.value2);
        if (o.precio === null) throw new Error('precio ilegible: ' + d.mechanicInfo);
        o.tipo = /\/kg/i.test(m.value4 || '') ? 'por kilo' : (n > 1 ? 'X för Y' : 'precio directo'); o.cantidad_minima = n;
      }
      const c = leerComparativo(x.comparisonPrice); if (c) { o.comparativo = c.valor; o.comparativo_unidad = c.unidad; }
      const mx = /max (\d+) köp/i.exec(x.restriction || ''); if (mx) o.maximo = mx[1] + (mx[1] === '1' ? ' compra' : ' compras') + ' por hogar';
      o.socio = (x.traits || []).indexOf('Stammis') >= 0 ? 'sí' : 'desconocido';
      o.valida_hasta = String(x.validTo || '').slice(0, 10);
      if (!esISO(o.valida_hasta)) throw new Error('sin fecha de fin');
      o.condiciones = limpiarTexto([d.mechanicInfo, d.customerInformation, d.disclaimer, x.condition].filter(Boolean).join('. '));
      salida.push(completarOferta(o));
    } catch (e) { fallos.push(((x.details || {}).name || '?') + ': ' + e.message); }
  });
  return { ofertas: salida, total: lista.length, fallos: fallos };
}

/** Secciones de comida publicadas en la portada de Lidl (esta semana y la próxima). */
function seccionesLidl(html) {
  const no = /baby|leksak|koek|hushall|badrum|inredning|verktyg|traedgard|mode|accessoar|sport|fritid|blommor|djur/;
  const u = {}; let m; const re = /href="(\/c\/store\/([^"\/]+)\/a\d+)[^"]*"/g;
  while ((m = re.exec(html))) if (!no.test(m[2])) u[m[1]] = true;
  return Object.keys(u);
}
function fechaDeSegundos(s) { return s ? new Date((Number(s) + 7200) * 1000).toISOString().slice(0, 10) : ''; } // medianoche sueca (UTC+1 o +2)
function leerOfertasLidl(html, sucursal) {
  const salida = [], fallos = []; let total = 0, m; const re = /data-grid-data="([^"]*)"/g;
  while ((m = re.exec(html))) {
    total++;
    let d = {};
    try {
      d = JSON.parse(decodificarHtml(m[1]));
      const region = Object.values(d.regionsPrices || {})[0] || {};
      const plus = (d.lidlPlus || [])[0];
      const p = plus ? Object.assign({}, plus.price, { oldPrice: ((region.currentLidlPlusPrice || {}).price || {}).oldPrice }) : d.price;
      if (!p || typeof p.price !== 'number') throw new Error('sin precio');
      const desc = limpiarTexto(decodificarHtml((d.keyfacts || {}).description || '').replace(/<[^>]+>/g, ' '));
      const base = (p.basePrice || {}).text || '', kilo = /^\/kg/.test(base);
      const o = ofertaVacia('Lidl', sucursal);
      o.ref = String(d.productId); o.producto = limpiarTexto(d.title); o.marca = d.brand && !/lidla$/i.test(d.brand.name || '') ? limpiarTexto(d.brand.name) : '';
      o.tamano = limpiarTexto((p.packaging || {}).text || (/\((ca [^)]+)\)/i.exec(base) || [])[1] || '');
      o.precio = p.price; o.tipo = kilo ? 'por kilo' : 'precio directo'; o.precio_anterior = p.oldPrice || '';
      const c = kilo ? { valor: p.price, unidad: 'kg' } : leerComparativo(base); if (c) { o.comparativo = c.valor; o.comparativo_unidad = c.unidad; }
      o.socio = plus ? 'sí' : 'no';
      const mx = /max (\d+)\s*(förp\.?|kg|st)?\s*\/\s*(hushåll|kupong|köp|kund)/i.exec(desc);
      if (mx) o.maximo = mx[1] + ' ' + (/kg/i.test(mx[2] || '') ? 'kg' : 'envases') + (/kupong/i.test(mx[3]) ? ' por cupón' : ' por hogar');
      o.valida_desde = fechaDeSegundos(d.storeStartDate); o.valida_hasta = fechaDeSegundos((d.storeEndDate || 0) - 7200);
      if (!d.storeEndDate) throw new Error('sin fecha de fin');
      const cup = plus && /kupong/i.test(plus.highlightText || '') ? 'Hay que activar el cupón en Lidl Plus. ' : '';
      o.condiciones = (cup + desc).slice(0, 300);
      salida.push(completarOferta(o));
    } catch (e) { fallos.push((d.title || '?') + ': ' + e.message); }
  }
  return { ofertas: salida, total: total, fallos: fallos };
}
function unirOfertas(listas) {
  const v = {}; [].concat.apply([], listas).forEach(o => { v[o.id + o.precio] = o; }); return Object.values(v);
}

/** Plan B: texto de un folleto. Propone filas que el usuario revisa siempre antes de guardar. */
function leerFolleto(texto, tienda, desde, hasta) {
  const ls = String(texto || '').split(/\r?\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean), salida = [];
  let previas = [];
  ls.forEach((l, i) => {
    const xy = /(\d+)\s*f[öo]r\s*(\d+(?:[:.,]\d{2})?)\s*(?::-|kr)?/i.exec(l);
    const directo = /(?:^|\s)(\d{1,4}(?:[:.,]\d{2}|:-)|\d{1,4}(?=\s*kr))\s*(?:kr)?\s*(\/\s*(?:kg|st))?/i.exec(l);
    const jmf = /jmf|jfr|ord\.?\s*pris|tidigare|spara/i.test(l);
    if (!jmf && (xy || directo)) {
      const m = xy || directo, antes = l.slice(0, m.index).trim();
      const nombre = /\p{L}{3}/u.test(antes) ? antes : previas.filter(x => /\p{L}{3}/u.test(x)).slice(-2)[0];
      if (nombre) {
        const o = ofertaVacia(tienda, '');
        o.producto = limpiarTexto(nombre); o.precio = numeroSv(String(xy ? xy[2] : directo[1]).replace(/^(\d+):(\d\d)$/, '$1,$2'));
        o.cantidad_minima = xy ? +xy[1] : 1; o.tipo = xy ? 'X för Y' : (/kg/.test(directo[2] || '') ? 'por kilo' : 'precio directo');
        const cerca = previas.slice(-2).concat(ls.slice(i, i + 3)).join(' ');
        const tam = /(?:ca )?(?:\d+\s*x\s*)?\d+(?:[.,]\d+)?(?:-\d+)?\s*(?:kg|g|l|dl|cl|ml)(?![a-zåäö\/])/i.exec(cerca); o.tamano = tam ? tam[0] : '';
        o.valida_desde = desde; o.valida_hasta = hasta; o.ref = 'f' + i + normalizar(nombre).replace(/\W/g, '').slice(0, 12);
        if (o.precio > 0) salida.push(completarOferta(o));
      }
      previas = [];
    } else if (!jmf) previas.push(l);
  });
  return salida;
}

const NUNCA_COMIDA = ['kattmat', 'hundmat', 'kattfoder', 'hundfoder', 'våtfoder', 'torrfoder', 'katt', 'hund', 'kattgodis', 'hundgodis', 'djurfoder'];
function frasesDe(s) { return String(s || '').split(/[,;\n]/).map(normalizar).filter(Boolean); }

/** 'tuyo' | 'parecido' | '' para un texto de producto. No compara marca ni tamaño. */
function coincideNombre(fav, nombre, marca) {
  const todo = normalizar(nombre + ' ' + (marca || '')), pal = todo.split(' ');
  const busca = frasesDe(fav.busqueda), excl = frasesDe(fav.excluidas);
  if (excl.some(e => contienePalabra(todo, e) || (e.indexOf(' ') < 0 && e.length > 3 && pal.some(w => w.indexOf(e) >= 0)))) return '';
  if (NUNCA_COMIDA.some(x => pal.indexOf(x) >= 0 && !busca.some(b => contienePalabra(b, x)))) return '';
  let mejor = '';
  busca.forEach(f => {
    const n = normalizar(nombre), pos = (' ' + n + ' ').indexOf(' ' + f + ' ');
    if (pos >= 0) {
      // "korv med kycklingbröstfilé" lleva el ingrediente, pero no es el producto.
      const antes = n.slice(0, pos);
      // "smör & raps" es una mezcla, no mantequilla.
      const mezcla = new RegExp('(^|[^\\p{L}])' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*(&|\\+)', 'iu').test(nombre);
      if (mezcla || /(^| )(med|av|smak|i|till|på)( |$)/.test(antes)) mejor = mejor || 'parecido'; else mejor = 'tuyo';
      return;
    }
    // En sueco el final de la palabra compuesta dice qué es: "mellanmjölk" es mjölk; "mjölkchoklad" no.
    const partes = f.split(' ');
    if (f.length >= 4 && partes.every(p => pal.some(w => w === p || (p.length >= 4 && w.length > p.length && w.slice(-p.length) === p)))) mejor = mejor || 'parecido';
  });
  return mejor;
}
function coincideOferta(fav, o) {
  const c = coincideNombre(fav, o.producto, o.marca);
  if (!c) return '';
  if (fav.marca && normalizar(fav.marca) !== 'cualquiera' && !contienePalabra(o.marca + ' ' + o.producto, fav.marca)) return 'parecido';
  const t = leerTamano(o.tamano), min = Number(fav.tam_min) || 0, max = Number(fav.tam_max) || 0;
  if (min || max) {
    if (o.tipo === 'por kilo' && fav.unidad === 'kg') return c;
    if (!t || t.unidad !== fav.unidad || (min && t.cantidad < min - 1e-9) || (max && t.cantidad > max + 1e-9)) return 'parecido';
  }
  return c;
}

/** Precio por unidad de comparación de una línea de ticket, o null si no se puede comparar. */
function precioComparable(linea, unidad) {
  const cant = Number(linea.cantidad);
  if (!(cant > 0) || !(linea.importe > 0)) return null;
  if (linea.unidad === 'kg') return unidad === 'kg' ? linea.importe / cant : null;
  if (unidad === 'st') return linea.importe / cant;
  const t = leerTamano(linea.nombre_original);
  return t && t.unidad === unidad ? linea.importe / (cant * t.cantidad) : null;
}
function comprasDeFavorito(fav, productos) {
  return productos.filter(p => coincideNombre(fav, p.nombre_original, '') === 'tuyo' || coincideNombre(fav, p.nombre_normalizado, '') === 'tuyo')
    .map(p => ({ fecha: p.fecha, tienda: p.tienda, precio: precioComparable(p, fav.unidad) })).filter(x => x.precio)
    .sort((a, b) => a.fecha < b.fecha ? 1 : -1).slice(0, 10);
}

/** Compara siempre en la misma unidad. ahorro: fracción positiva si es más barato. */
function valorarOferta(fav, o, productos) {
  const precio = fav.unidad === 'st' ? (o.precio_unidad || null) : (o.comparativo_unidad === fav.unidad ? Number(o.comparativo) : null);
  const compras = comprasDeFavorito(fav, productos), r = { compras: compras.length, base: '', ahorro: null, texto: '', mejora: null, objetivo: false };
  if (precio && fav.objetivo) r.objetivo = precio <= Number(fav.objetivo) + 0.005;
  if (precio && compras.length) {
    const media = compras.reduce((s, c) => s + c.precio, 0) / compras.length;
    r.base = 'tus compras'; r.ahorro = 1 - precio / media; r.media = redondear2(media);
    const pc = Math.round(Math.abs(r.ahorro) * 100), n = compras.length + (compras.length === 1 ? ' compra' : ' compras');
    r.mejora = pc >= 1 && r.ahorro > 0;
    r.texto = r.mejora ? pc + ' % menos que tu media (' + n + ')' : 'No mejora lo que sueles pagar' + (pc >= 1 ? ': ' + pc + ' % más que tu media' : '') + ' (' + n + ')';
    return r;
  }
  const sin = compras.length ? 'No puedo comparar por ' + (fav.unidad === 'l' ? 'litro' : fav.unidad === 'kg' ? 'kilo' : 'unidad') : 'Sin compras tuyas para comparar';
  const antes = Number(o.precio_anterior), ahora = o.tipo === 'por kilo' ? o.precio : o.precio_unidad;
  if (antes > 0 && ahora) {
    r.base = 'precio anterior'; r.ahorro = 1 - ahora / antes; r.mejora = r.ahorro > 0.005;
    r.texto = sin + '. ' + (r.mejora ? Math.round(r.ahorro * 100) + ' % menos que el precio anterior que indica la tienda' : 'No baja del precio anterior que indica la tienda');
  } else r.texto = sin + ' ni precio anterior';
  return r;
}

function periodoOferta(o, hoy) {
  if (!o.valida_hasta || o.valida_hasta < hoy) return 'caducada';
  return o.valida_desde && o.valida_desde > hoy ? 'proxima' : 'actual';
}
function cruzarFavoritos(favoritos, ofertas, productos, hoy) {
  const salida = [];
  ofertas.forEach(o => {
    const per = periodoOferta(o, hoy); if (per === 'caducada') return;
    favoritos.filter(f => f.activo).forEach(f => {
      const c = coincideOferta(f, o); if (!c) return;
      salida.push({ favorito: f.id, nombre: f.nombre, oferta: o.id, clase: c, periodo: per, valor: valorarOferta(f, o, productos) });
    });
  });
  return salida.sort((a, b) => (b.valor.ahorro === null ? -9 : b.valor.ahorro) - (a.valor.ahorro === null ? -9 : a.valor.ahorro));
}
function sugerirFavoritos(productos, favoritos) {
  const g = {};
  productos.filter(p => p.importe > 0).forEach(p => { const k = p.nombre_normalizado; (g[k] = g[k] || { nombre: k, tickets: {}, unidad: p.unidad }).tickets[p.id_ticket] = 1; });
  return Object.values(g).map(x => ({ nombre: x.nombre, veces: Object.keys(x.tickets).length, unidad: x.unidad }))
    .filter(x => x.veces >= 2 && !favoritos.some(f => coincideNombre(f, x.nombre, '') === 'tuyo')).sort((a, b) => b.veces - a.veces).slice(0, 15);
}

const DICCIONARIO = {
  'pechuga de pollo': 'kycklingbröstfilé, kycklingbröst', 'pollo entero': 'hel kyckling', 'muslos de pollo': 'kycklinglårfilé, kycklinglår', 'pollo': 'kyckling, kycklingfilé',
  'carne picada': 'nötfärs, köttfärs, blandfärs', 'carne picada de ternera': 'nötfärs', 'cerdo': 'fläskfilé, fläskkarré', 'lomo de cerdo': 'fläskytterfilé, fläskkotlett', 'bacon': 'bacon', 'jamon': 'skinka', 'salchichas': 'korv, prinskorv', 'albondigas': 'köttbullar',
  'salmon': 'laxfilé, lax', 'salmon ahumado': 'kallrökt lax', 'atun': 'tonfisk', 'gambas': 'räkor', 'bacalao': 'torskfilé, torsk',
  'huevos': 'ägg', 'leche': 'mjölk', 'leche sin lactosa': 'laktosfri mjölk', 'mantequilla': 'smör', 'queso': 'ost, hushållsost', 'queso crema': 'färskost', 'mozzarella': 'mozzarella', 'yogur': 'yoghurt', 'yogur griego': 'grekisk yoghurt', 'nata': 'vispgrädde, grädde', 'queso batido': 'kvarg', 'requeson': 'keso',
  'pan': 'bröd', 'pan de molde': 'rostbröd, toast', 'tortillas': 'tortilla', 'arroz': 'ris', 'pasta': 'pasta', 'espaguetis': 'spaghetti', 'macarrones': 'makaroner', 'avena': 'havregryn', 'harina': 'vetemjöl', 'azucar': 'strösocker', 'aceite de oliva': 'olivolja', 'aceite': 'rapsolja', 'tomate triturado': 'krossade tomater', 'garbanzos': 'kikärter', 'lentejas': 'linser', 'alubias': 'bönor',
  'patatas': 'potatis', 'patatas fritas': 'pommes frites', 'cebolla': 'gul lök, lök', 'ajo': 'vitlök', 'tomates': 'tomater, tomat', 'pepino': 'gurka', 'lechuga': 'sallad, isbergssallad', 'pimiento': 'paprika', 'zanahorias': 'morötter', 'brocoli': 'broccoli', 'champinones': 'champinjoner', 'espinacas': 'spenat', 'calabacin': 'zucchini', 'aguacate': 'avokado',
  'platanos': 'bananer, banan', 'manzanas': 'äpplen, äpple', 'naranjas': 'apelsiner', 'mandarinas': 'clementiner, småcitrus', 'limon': 'citron, citroner', 'uvas': 'vindruvor', 'fresas': 'jordgubbar', 'arandanos': 'blåbär', 'peras': 'päron',
  'cafe': 'bryggkaffe, kaffe', 'te': 'te', 'agua con gas': 'kolsyrat vatten', 'zumo de naranja': 'apelsinjuice', 'refresco': 'läsk', 'cerveza': 'öl', 'chocolate': 'choklad', 'patatas de bolsa': 'chips', 'galletas': 'kex, kakor', 'frutos secos': 'nötter', 'helado': 'glass',
  'papel higienico': 'toalettpapper', 'papel de cocina': 'hushållspapper', 'detergente': 'tvättmedel', 'lavavajillas': 'diskmedel, maskindiskmedel', 'champu': 'schampo', 'gel de ducha': 'duschgel, duschkräm', 'pasta de dientes': 'tandkräm', 'desodorante': 'deodorant'
};
function proponerSueco(es) {
  const k = sinAcentosEs(es);
  if (DICCIONARIO[k]) return DICCIONARIO[k];
  const c = Object.keys(DICCIONARIO).filter(x => contienePalabra(k, x) || (k.length > 3 && contienePalabra(x, k))).sort((a, b) => b.length - a.length);
  return c.length ? DICCIONARIO[c[0]] : '';
}
