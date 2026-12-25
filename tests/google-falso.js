// Simulador mínimo de los servicios de Google que usa la app. Guarda la "hoja" en memoria.
const crypto = require('crypto');
module.exports = function (op = {}) {
  const reloj = { ahora: op.ahora || null };
  class Rango {
    constructor(h, f, c, nf = 1, nc = 1) { Object.assign(this, { h, f, c, nf, nc }); if (f < 1 || c < 1 || nf < 1 || nc < 1 || f + nf - 1 > h.max) throw new Error('Rango fuera de la hoja: ' + [f, c, nf, nc]); }
    _m(fn) { return Array.from({ length: this.nf }, (_, i) => Array.from({ length: this.nc }, (_, j) => fn(this.f + i, this.c + j))); }
    getValues() { return this._m((f, c) => { const v = this.h.get(f, c); return typeof v === 'string' && v[0] === '=' ? 0 : v; }); }
    getValue() { return this.getValues()[0][0]; }
    getFormulas() { return this._m((f, c) => { const v = this.h.get(f, c); return typeof v === 'string' && v[0] === '=' ? v : ''; }); }
    setValues(m) {
      if (m.length !== this.nf || m.some(x => x.length !== this.nc)) throw new Error('Tamaño distinto en setValues');
      m.forEach((r, i) => r.forEach((v, j) => {
        const fmt = this.h.fmt[(this.f + i) + ',' + (this.c + j)];
        if (v === undefined) throw new Error('undefined en setValues');
        // Como Sheets: un texto con forma de número se convierte salvo en celdas de texto.
        if (typeof v === 'string' && fmt !== '@' && /^\d+([.,]\d+)?$/.test(v)) v = Number(v.replace(',', '.'));
        this.h.set(this.f + i, this.c + j, v);
      })); return this;
    }
    setFormula(v) { this.h.set(this.f, this.c, v); return this; }
    setNumberFormats(m) { m.forEach((r, i) => r.forEach((v, j) => { this.h.fmt[(this.f + i) + ',' + (this.c + j)] = v; })); return this; }
    setFontWeight() { return this; }
    clearContent() { this._m((f, c) => this.h.set(f, c, '')); return this; }
  }
  class Hoja {
    constructor(n) { this.n = n; this.d = []; this.max = 1000; this.fmt = {}; }
    get(f, c) { const v = (this.d[f - 1] || [])[c - 1]; return v === undefined ? '' : v; }
    set(f, c, v) { (this.d[f - 1] = this.d[f - 1] || [])[c - 1] = v; }
    getLastRow() { for (let i = this.d.length; i > 0; i--) if ((this.d[i - 1] || []).some(v => v !== '' && v !== undefined)) return i; return 0; }
    getMaxRows() { return this.max; } insertRowsAfter(_, n) { this.max += n; } setFrozenRows() {}
    deleteRow(f) { this.d.splice(f - 1, 1); }
    getRange(a, b, c, d) { if (typeof a === 'string') { const m = /^([A-Z])(\d+)$/.exec(a); return new Rango(this, +m[2], m[1].charCodeAt(0) - 64); } return new Rango(this, a, b, c, d); }
  }
  const hojas = {}; const nueva = n => (hojas[n] = new Hoja(n));
  const h1 = nueva('Hoja 1'), eu = nueva('EUROS'); eu.set(36, 2, op.tipoCambio === undefined ? 11 : op.tipoCambio);
  ['', 'INCOME', 'INGRESO 1', 'INGRESO 2', 'INGRESO 3', 'HOME', 'RENT', 'FURNITURE', 'FOOD', 'SUPERMARKET', 'FASTFOOD', 'SUBSCRIPTIONS', 'FITNESS24SEVEN', 'CLAUDE', 'LEISURE', 'VIDEOGAMES', 'SMOKE', 'DRINK', 'OTHERS', 'BARBERSHOP', 'CLOTHES', 'HIGIENE / FARMACIA', 'BUS', 'TAXI'].forEach((v, i) => h1.set(i + 1, 1, v));
  ['OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE', 'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'].forEach((v, i) => h1.set(1, i + 2, v));
  h1.set(10, 4, 1234);
  const partes = (d, z) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(p => [p.type, p.value]));
  const props = {}, trig = [], correos = [], pedidas = [];
  const g = {
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: n => hojas[n] || null, insertSheet: n => nueva(n), getNumSheets: () => Object.keys(hojas).length, getUrl: () => 'https://docs.google.com/', getName: () => 'Hoja de prueba' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => k in props ? props[k] : null, setProperty: (k, v) => { if (v.length > 9000) throw new Error('Propiedad demasiado grande'); props[k] = v; } }) },
    ScriptApp: { WeekDay: { MONDAY: 1 }, getProjectTriggers: () => trig, getOAuthToken: () => 'x', newTrigger: n => { const b = { timeBased: () => b, onWeekDay: () => b, atHour: () => b, inTimezone: () => b, create: () => trig.push({ getHandlerFunction: () => n }) }; return b; } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'prueba@example.com' }) }, MailApp: { sendEmail: (a, s, c) => correos.push({ a, s, c }) },
    UrlFetchApp: { fetch: u => { pedidas.push(u); const r = op.web ? op.web(u) : null; return { getResponseCode: () => r === null ? 403 : 200, getContentText: () => r || '' }; } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, sleep() {}, getUuid: () => crypto.randomUUID(),
      computeDigest: (_, s) => [...crypto.createHash('sha256').update(s).digest()], base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'),
      base64Encode: b => Buffer.from(b).toString('base64'), base64Decode: s => [...Buffer.from(s, 'base64')],
      formatDate: (d, z, f) => { const p = partes(d, z); return f === 'yyyy-MM-dd' ? `${p.year}-${p.month}-${p.day}` : `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; },
      parseDate: (s, z) => { const t = Date.parse(s.replace(' ', 'T') + ':00Z'); const p = partes(new Date(t), z); return new Date(t - (Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - t)); }
    },
    DriveApp: { getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => ({ getId: () => 'c', getFiles: () => ({ hasNext: () => false }), getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => ({}) }), getFolderById: () => { throw new Error('no'); } },
    HtmlService: {}
  };
  if (reloj.ahora) g.Date = class extends Date { constructor(...a) { a.length ? super(...a) : super(reloj.ahora); } static now() { return Date.parse(reloj.ahora); } };
  return { g, hojas, props, trig, correos, pedidas, reloj };
};
