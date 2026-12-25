/** Lógica pura común: números, fechas, textos, categorías y tipos de producto. Sin API de Google. */

const FILAS_GASTO = {
  'RENT': 7, 'FURNITURE': 8, 'SUPERMARKET': 10, 'FASTFOOD': 11, 'FITNESS24SEVEN': 13, 'CLAUDE': 14,
  'VIDEOGAMES': 16, 'SMOKE': 17, 'DRINK': 18, 'BARBERSHOP': 20, 'CLOTHES': 21,
  'HIGIENE / FARMACIA': 22, 'BUS': 23, 'TAXI': 24
};
const CATEGORIAS = Object.keys(FILAS_GASTO);
const TIENDAS = ['Willys', 'ICA', 'Lidl'];
const TIPOS_PRODUCTO = ['carne', 'lácteos', 'fruta y verdura', 'panadería', 'bebidas', 'snacks', 'limpieza', 'higiene', 'otros'];

function redondear2(n) { return Math.round((Number(n) + Number.EPSILON * Math.sign(n || 0)) * 100) / 100; }

/** "1 234,50" | "1.234,50" | "39:90" | "39:-" | "-5,00" | "5,00-" → número. null si no es un número. */
function numeroSv(texto) {
  if (typeof texto === 'number') return isFinite(texto) ? texto : null;
  let s = String(texto == null ? '' : texto).replace(/[\s\u00a0]/g, '').replace(/[−–]/g, '-').replace(/(kr|sek)$/i, '');
  s = s.replace(/:-$/, '').replace(/^(-?\d+):(\d{2})$/, '$1,$2');
  let signo = 1;
  if (/^-/.test(s)) { signo = -1; s = s.slice(1); } else if (/-$/.test(s)) { signo = -1; s = s.slice(0, -1); }
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '');
  s = s.replace(',', '.');
  return /^\d+(\.\d+)?$/.test(s) ? signo * Number(s) : null;
}

function dosCifras(n) { return ('0' + n).slice(-2); }
function esISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3];
}
function diasEntre(a, b) { return Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000); }
function sumarDias(iso, n) { return new Date(Date.parse(iso.slice(0, 10)) + n * 86400000).toISOString().slice(0, 10); }
function lunesDe(iso) { const d = new Date(Date.parse(iso.slice(0, 10))).getUTCDay(); return sumarDias(iso, -((d + 6) % 7)); }
function fechaEs(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }

/** Minúsculas, sin signos y con un solo espacio. Conserva å, ä, ö y el resto de letras. */
function normalizar(s) {
  return String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}%,.]+/gu, ' ')
    .replace(/(^|\s)[.,]+|[.,]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
}
function sinAcentosEs(s) { return normalizar(s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function contienePalabra(texto, frase) {
  const f = normalizar(frase);
  return !!f && (' ' + normalizar(texto) + ' ').indexOf(' ' + f + ' ') >= 0;
}

/** Quita tarjetas, IBAN y números de cliente, y evita que un texto se interprete como fórmula. */
function limpiarTexto(s) {
  return String(s == null ? '' : s).normalize('NFC')
    .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, '[oculto]')
    .replace(/[*xX•]{4,}[ \d*xX•-]*\d{2,4}/g, '[oculto]')
    .replace(/\b(?:\d[ -]?){12,18}\d\b/g, '[oculto]')
    .replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+@]+/, '').slice(0, 300);
}

function detectarTienda(texto) {
  const t = normalizar(texto);
  if (/\bwillys?\b|\bwillys/.test(t)) return 'Willys';
  if (/(^| )lidl( |$)/.test(t)) return 'Lidl';
  if (/(^| )(ica|maxi ica)( |$)/.test(t)) return 'ICA';
  return '';
}

/** Reglas de fábrica. Las de la pestaña Reglas siempre mandan sobre estas. */
const REGLAS_COMERCIO = [
  ['pokerstars', 'IGNORAR'], ['ggpoker', 'IGNORAR'], ['winamax', 'IGNORAR'], ['888poker', 'IGNORAR'], ['partypoker', 'IGNORAR'],
  ['unibet', 'IGNORAR'], ['svenska spel', 'IGNORAR'], ['betsson', 'IGNORAR'], ['bet365', 'IGNORAR'], ['casino', 'IGNORAR'], ['poker', 'IGNORAR'],
  ['willys', 'SUPERMARKET'], ['ica', 'SUPERMARKET'], ['lidl', 'SUPERMARKET'], ['coop', 'SUPERMARKET'], ['hemköp', 'SUPERMARKET'],
  ['mcdonalds', 'FASTFOOD'], ['mcdonald s', 'FASTFOOD'], ['burger king', 'FASTFOOD'], ['max burgers', 'FASTFOOD'], ['max hamburgare', 'FASTFOOD'],
  ['kfc', 'FASTFOOD'], ['subway', 'FASTFOOD'], ['pizzeria', 'FASTFOOD'], ['foodora', 'FASTFOOD'], ['uber eats', 'FASTFOOD'], ['wolt', 'FASTFOOD'],
  ['fitness24seven', 'FITNESS24SEVEN'], ['anthropic', 'CLAUDE'], ['claude', 'CLAUDE'], ['claude.ai', 'CLAUDE'],
  ['steam', 'VIDEOGAMES'], ['steamgames', 'VIDEOGAMES'], ['playstation', 'VIDEOGAMES'], ['nintendo', 'VIDEOGAMES'], ['xbox', 'VIDEOGAMES'],
  ['systembolaget', 'DRINK'], ['ikea', 'FURNITURE'], ['jysk', 'FURNITURE'],
  ['h m', 'CLOTHES'], ['zara', 'CLOTHES'], ['zalando', 'CLOTHES'], ['frisör', 'BARBERSHOP'], ['barbershop', 'BARBERSHOP'], ['barber', 'BARBERSHOP'],
  ['apotek', 'HIGIENE / FARMACIA'], ['apoteket', 'HIGIENE / FARMACIA'], ['apotea', 'HIGIENE / FARMACIA'], ['kronans apotek', 'HIGIENE / FARMACIA'],
  ['sl', 'BUS'], ['storstockholms lokaltrafik', 'BUS'], ['ul', 'BUS'], ['taxi', 'TAXI'], ['uber', 'TAXI'], ['bolt', 'TAXI']
];

/** Categoría de un comercio, 'IGNORAR', o '' si no se sabe. Gana la regla del usuario más larga. */
function categoriaDeComercio(comercio, reglasUsuario) {
  const propias = (reglasUsuario || []).filter(r => r.clase === 'comercio' && contienePalabra(comercio, r.texto))
    .sort((a, b) => b.texto.length - a.texto.length);
  if (propias.length) return propias[0].valor;
  const f = REGLAS_COMERCIO.filter(r => contienePalabra(comercio, r[0])).sort((a, b) => b[0].length - a[0].length);
  // El juego se ignora aunque el nombre incluya otra palabra conocida.
  const juego = f.find(r => r[1] === 'IGNORAR');
  return juego ? 'IGNORAR' : (f.length ? f[0][1] : '');
}

const PISTAS_TIPO = [
  ['limpieza', /diskmedel|tvättmedel|sköljmedel|rengöring|hushållspapper|toalettpapper|toapapper|soppås|avfallspås|diskborste|disktabl|allrent|folie|bakplåt/],
  ['higiene', /schampo|shampoo|balsam|tandkräm|tandborst|tvål|deodorant|duschgel|duschkräm|rakhyvel|bindor|bomull|hudkräm/],
  ['snacks', /chips|choklad|godis|kex|nötter|popcorn|ostbåg|glass|kaka|kakor|bulle|lakrits/],
  ['bebidas', /läsk|cola|pepsi|juice|vatten|kaffe|(^| )te( |$)|öl( |$)|cider|saft|dryck|loka|ramlösa|energidr/],
  ['panadería', /bröd|limpa|fralla|baguette|tortilla|knäcke|toast|pita|bagel/],
  ['carne', /kyckling|köttfärs|blandfärs|nötfärs|fläsk|kotlett|korv|bacon|skinka|biff|(^| )kött|köttbull|salami|kalkon|lamm|entrecote/],
  ['lácteos', /mjölk|yoghurt|kvarg|(^| )ost|ost( |$)|smör|grädde|fil( |$)|gräddfil|fraiche|keso|bregott|skyr/],
  ['fruta y verdura', /banan|äpple|äpplen|apelsin|clementin|citron|lime|avokado|tomat|gurka|sallad|lök|potatis|morot|morötter|paprika|broccoli|blomkål|kål|spenat|svamp|champinjon|druvor|päron|jordgubb|blåbär|mango|squash|vitlök|ingefära/]
];
function tipoDeProducto(nombre, reglasUsuario) {
  const n = normalizar(nombre);
  const r = (reglasUsuario || []).find(x => x.clase === 'producto' && normalizar(x.texto) === n);
  if (r && r.tipo_producto) return r.tipo_producto;
  const p = PISTAS_TIPO.find(x => x[1].test(n));
  return p ? p[0] : 'otros';
}
function nombreNormalizado(nombre, reglasUsuario) {
  const n = normalizar(nombre);
  const r = (reglasUsuario || []).find(x => x.clase === 'producto' && normalizar(x.texto) === n);
  return r && r.valor ? r.valor : n;
}

/** "500 g" → {cantidad:0.5, unidad:'kg'}; "6 x 33 cl" → 1.98 l; "12-pack" → 12 st. Rango: el valor menor. */
function leerTamano(texto) {
  const t = String(texto || '').toLowerCase().replace(/[–—]/g, '-');
  const m = /(?:(\d+)\s*[x×*]\s*)?(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\s*(kg|hg|gram|g|liter|ltr|l|dl|cl|ml)(?![a-zåäö])/.exec(t);
  if (m) {
    const f = { kg: 1, hg: 0.1, gram: 0.001, g: 0.001, liter: 1, ltr: 1, l: 1, dl: 0.1, cl: 0.01, ml: 0.001 }[m[4]];
    const u = /^(kg|hg|gram|g)$/.test(m[4]) ? 'kg' : 'l';
    const v = +(Number(m[2].replace(',', '.')) * f * (m[1] ? +m[1] : 1)).toFixed(6);
    return v > 0 ? { cantidad: v, unidad: u } : null;
  }
  const s = /(\d+)\s*-?\s*(?:st|pack|p)(?![a-zåäö])/.exec(t);
  return s && +s[1] > 0 ? { cantidad: +s[1], unidad: 'st' } : null;
}

/** CSV con comillas, y separador coma, punto y coma o tabulador. */
function leerCsv(texto) {
  const t = String(texto).replace(/^\ufeff/, '');
  const cab = t.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => cab.split(b).length - cab.split(a).length)[0];
  const filas = []; let fila = [], campo = '', dentro = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (dentro) { if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else dentro = false; } else campo += c; }
    else if (c === '"') dentro = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo.replace(/\r$/, '')); filas.push(fila); fila = []; campo = ''; }
    else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo.replace(/\r$/, '')); filas.push(fila); }
  return filas.filter(f => f.some(x => x.trim() !== ''));
}
