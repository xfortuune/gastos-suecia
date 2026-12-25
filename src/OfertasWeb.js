/** Lectura de las páginas públicas de ofertas. Cada tienda es independiente. */
const MAX_LECTURAS_SEMANA = 2;

function bajar_(url) {
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  const c = r.getResponseCode(); if (c !== 200) throw new Error('la web respondió con el código ' + c);
  return r.getContentText('UTF-8');
}
const LECTORES = {
  ICA: t => leerOfertasIca(bajar_(t.url), t.nombre),
  Lidl: t => {
    const s = seccionesLidl(bajar_(t.url)).slice(0, 14);
    if (!s.length) throw new Error('la portada ha cambiado y no encuentro las ofertas');
    const r = s.map(u => { Utilities.sleep(2000); return leerOfertasLidl(bajar_('https://www.lidl.se' + u), t.nombre); });
    return { ofertas: unirOfertas(r.map(x => x.ofertas)), total: r.reduce((n, x) => n + x.total, 0), fallos: [].concat.apply([], r.map(x => x.fallos)) };
  }
  // Willys: sin lectura automática hasta conocer el número de tienda y ver su página dentro del horario
  // que pide su robots.txt (04:00-08:45 UTC). Mientras tanto se sube el folleto.
};

function leerTienda_(tienda) {
  const l = prop_('lecturas', {}), sem = lunesDe(hoy_()), a = l[tienda] && l[tienda].semana === sem ? l[tienda] : { semana: sem, n: 0 };
  if (!LECTORES[tienda]) { l[tienda] = { semana: sem, n: 0, ok: false, manual: true, mensaje: 'Sin lectura automática. Sube el folleto.' }; guardarProp_('lecturas', l); return; }
  if (a.n >= MAX_LECTURAS_SEMANA) return;
  a.n++; a.fecha = ahora_();
  try {
    const cfg = (personal_().tiendas || {})[tienda]; if (!cfg || !cfg.url) throw new Error('falta configurar la tienda');
    const r = LECTORES[tienda](cfg);
    if (!r.ofertas.length) throw new Error('la página no trae ofertas');
    guardarOfertas_(tienda, r.ofertas, cfg.url);
    a.ok = true; a.mensaje = r.ofertas.length + ' ofertas leídas' + (r.fallos.length ? ', ' + r.fallos.length + ' sin poder leer' : '');
  } catch (e) { a.ok = false; a.mensaje = 'No se pudo leer: ' + e.message; }
  const n = prop_('lecturas', {}); n[tienda] = a; guardarProp_('lecturas', n);
}
/** Sustituye las ofertas vigentes de esa tienda y conserva 90 días de historial. */
function guardarOfertas_(tienda, nuevas, fuente) {
  const hoy = hoy_(), lim = sumarDias(hoy, -90), f = ahora_();
  nuevas.forEach(o => { o.fuente = fuente; o.fecha_lectura = f; });
  const quedan = leer_('Ofertas').filter(o => o.valida_hasta >= lim && !(o.tienda === tienda && o.valida_hasta >= hoy));
  reescribir_('Ofertas', quedan.concat(nuevas));
}
function apiActualizarOfertas() {
  prepararSiHaceFalta_();
  const l = prop_('lecturas', {}), sem = lunesDe(hoy_());
  const quedan = Object.keys(LECTORES).filter(t => !l[t] || l[t].semana !== sem || l[t].n < MAX_LECTURAS_SEMANA);
  if (!quedan.length) throw new Error('Ya se han hecho las dos lecturas de esta semana. La próxima es el lunes.');
  return conBloqueo_(() => { TIENDAS.forEach(leerTienda_); return responder_(); });
}

/** Lunes entre las 6 y las 7. */
function lecturaSemanal() {
  prepararSiHaceFalta_();
  conBloqueo_(() => TIENDAS.forEach(leerTienda_));
  if (ajustes_().aviso) enviarAviso_();
}
function enviarAviso_() {
  const d = datos_(), of = {}; d.ofertas.forEach(o => { of[o.id] = o; });
  const c = d.coincidencias.filter(x => x.clase === 'tuyo' && x.periodo === 'actual' && x.valor.mejora === true);
  const destino = Session.getEffectiveUser().getEmail();
  if (!c.length || !destino) return false;
  const l = c.map(x => { const o = of[x.oferta]; return '- ' + x.nombre + ' en ' + o.tienda + ': ' + textoPrecio_(o) + ' (' + o.producto + (o.marca ? ', ' + o.marca : '') + '). ' + x.valor.texto + '. Hasta el ' + fechaEs(o.valida_hasta) + (o.socio === 'sí' ? '. Exige ser socio' : '') + '.'; });
  MailApp.sendEmail(destino, 'Tus productos rebajados esta semana: ' + c.length, 'Estos productos que sueles comprar están de oferta:\n\n' + l.join('\n') + '\n\nPuedes desactivar este aviso en Ajustes.');
  return true;
}
function textoPrecio_(o) { const n = Number(o.precio).toFixed(2).replace('.', ','); return o.tipo === 'X för Y' ? o.cantidad_minima + ' por ' + n + ' kr' : n + (o.tipo === 'por kilo' ? ' kr/kg' : ' kr'); }

// ---------- Plan B: folleto ----------
function apiLeerFolleto(texto, tienda, desde, hasta) {
  if (TIENDAS.indexOf(tienda) < 0) throw new Error('Elige la tienda.');
  if (!esISO(desde) || !esISO(hasta) || hasta < desde) throw new Error('Revisa las fechas del folleto.');
  return JSON.stringify(leerFolleto(texto, tienda, desde, hasta));
}
function apiGuardarFolleto(json) {
  const e = JSON.parse(json);
  return conBloqueo_(() => {
    const filas = e.filas.map((x, i) => {
      const o = ofertaVacia(e.tienda, nombresTienda_()[e.tienda]);
      o.producto = limpiarTexto(x.producto); o.marca = limpiarTexto(x.marca); o.tamano = limpiarTexto(x.tamano); o.precio = numeroSv(x.precio);
      o.cantidad_minima = Math.max(1, numeroSv(x.cantidad_minima) || 1); o.tipo = x.tipo === 'por kilo' ? 'por kilo' : (o.cantidad_minima > 1 ? 'X för Y' : 'precio directo');
      if (!o.producto || !(o.precio > 0)) throw new Error('Revisa el nombre y el precio de la fila ' + (i + 1) + '.');
      if (!esISO(e.desde) || !esISO(e.hasta)) throw new Error('Revisa las fechas del folleto.');
      o.valida_desde = e.desde; o.valida_hasta = e.hasta; o.ref = 'f' + nuevoId_(); return completarOferta(o);
    });
    if (!filas.length) throw new Error('No hay ofertas que guardar.');
    filas.forEach(o => { o.fuente = 'folleto'; o.fecha_lectura = ahora_(); });
    const igual = o => o.tienda === e.tienda && o.fuente === 'folleto' && o.valida_desde === e.desde;
    reescribir_('Ofertas', leer_('Ofertas').filter(o => !igual(o)).concat(filas));
    const l = prop_('lecturas', {}); l[e.tienda] = Object.assign({}, l[e.tienda], { semana: lunesDe(hoy_()), n: (l[e.tienda] || {}).n || 0, ok: true, fecha: ahora_(), mensaje: filas.length + ' ofertas del folleto' }); guardarProp_('lecturas', l);
    return responder_();
  });
}
