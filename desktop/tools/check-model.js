// Проверка JS-модели микроклимата: сутки зимой и летом для трёх регуляторов.
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { console, Math, Number, Set, Array, Object, String, Infinity, NaN };
vm.createContext(ctx);
for (const f of ['renderer/js/core.js', 'renderer/js/sims/climate-model.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8') + '\n;globalThis.MC = typeof MC !== "undefined" ? MC : undefined;', ctx);
for (const season of ['winter', 'summer']) {
  for (const name of ['onoff', 'pid', 'intelligent']) {
    const L = new ctx.MC.Loop(name, season, 20);
    for (let k = 0; k < 8640; k++) L.step();
    const m = L.metrics();
    console.log(season, name.padEnd(12), 'комфорт', m.all.toFixed(1), 'T', m.t.toFixed(1), 'RH', m.rh.toFixed(1), 'CO2', m.co2.toFixed(1),
      'кВт·ч', m.kwh.toFixed(1), 'нагрев', m.hstarts, 'компр', m.cstarts, 'CO2max', m.co2max.toFixed(0));
  }
}
