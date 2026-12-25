// Abre la app en local con el simulador de Google y datos inventados: node tests/servidor-local.js
const http = require('http'), fs = require('fs'), path = require('path');
const cargar = require('./cargar'), falso = require('./google-falso');
const src = n => fs.readFileSync(path.join(__dirname, '..', 'src', n), 'utf8');
const web = process.env.OFERTAS_DIR ? u => { const f = path.join(process.env.OFERTAS_DIR, /ica\.se/.test(u) ? 'ica.html' : u === 'https://www.lidl.se/' ? 'lidlhome.html' : /mandag-soendag\/a10109167/.test(u) ? 'l_mandag-soendag.html' : 'l_lidl-plus-erbjudanden.html'); return fs.readFileSync(f, 'utf8'); } : null;
const PERSONAL = { presupuesto: { total: 9000, comida: 3500, alquiler: 4000, suscripciones: 300, transporte: 200, otros: 1000 }, tiendas: { ICA: { nombre: 'ICA Testby', url: 'https://www.ica.se/' }, Willys: { nombre: 'Willys Testby', url: 'x' }, Lidl: { nombre: 'Lidl', url: 'https://www.lidl.se/' } } };
const f = falso({ web }), s = cargar(['Logica', 'Tickets', 'Revolut', 'OfertasLogica', 'Hoja', 'Servidor', 'OfertasWeb'], { ...f.g, PERSONAL });
const puente = `<script>window.google={script:{get run(){let ok=()=>{},mal=()=>{};const p=new Proxy({},{get:(_,k)=>k==='withSuccessHandler'?f=>(ok=f,p):k==='withFailureHandler'?f=>(mal=f,p):(...a)=>{fetch('/api/'+k,{method:'POST',body:JSON.stringify(a)}).then(async r=>r.ok?ok(await r.json()):mal(new Error(await r.text())))}});return p}}}</script>`;
http.createServer((q, r) => {
  if (q.url.startsWith('/api/')) { let b = ''; q.on('data', x => b += x).on('end', () => { try { const n = q.url.slice(5); if (!/^api\w+$/.test(n) || !s[n]) throw new Error('No existe ' + n); const v = s[n](...JSON.parse(b)); r.end(JSON.stringify(v === undefined ? null : v)); } catch (e) { r.statusCode = 500; r.end('Error: ' + e.message); } }); return; }
  r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(src('Index.html').replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">').replace(/<\?!= incluir\('(\w+)'\) \?>/g, (_, n) => (n === 'App' ? puente : '') + src(n + '.html')));
}).listen(8123, '127.0.0.1', () => console.log('http://localhost:8123'));
