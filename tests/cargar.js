// Carga los archivos de Apps Script en un contexto aislado, como hace Google (todo global).
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function cargar(archivos, globales) {
  const ctx = vm.createContext(Object.assign({ console }, globales));
  const cod = archivos.map(a => fs.readFileSync(path.join(__dirname, '..', 'src', a + '.js'), 'utf8')).join('\n');
  const nombres = [...cod.matchAll(/^(?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
  vm.runInContext(cod + '\n;globalThis.__x={' + [...new Set(nombres)].join(',') + '};', ctx);
  return ctx.__x;
};
