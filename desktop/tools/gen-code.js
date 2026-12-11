// Собирает исходные коды из репозитория в renderer/js/code-data.js для вкладки «Код».
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const files = [
  'microclimate/controllers.py', 'microclimate/plant.py', 'microclimate/actuators.py',
  'firmware/microclimate_controller/microclimate_controller.ino',
  'labs/lab05_energy_meter/lab05_energy_meter.ino',
  'labs/lab06_i2c/master_meter/master_meter.ino', 'labs/lab06_i2c/slave_gateway/slave_gateway.ino',
  'labs/lab07_temperature/lab07_temperature.ino', 'labs/lab08_pir/lab08_pir.ino',
  'labs/lab09_smart_home/lab09_smart_home.ino', 'labs/lab10_smart_garden/lab10_smart_garden.ino',
  'labs/lab11_smart_city/lab11_smart_city.ino', 'labs/lab11_smart_city_light/lab11_smart_city_light.ino',
  'labs/lab12_smart_garage/lab12_smart_garage.ino', 'labs/lab13_anylogic/README.md',
  'labs/lab14_cupcarbon/step1_start_S16.csc', 'labs/lab14_cupcarbon/step1_other_nodes.csc',
  'labs/lab14_cupcarbon/step2_start_S16.csc', 'labs/lab14_cupcarbon/step2_other_nodes.csc',
  'labs/lab14_cupcarbon/flooding_model.py',
];
const out = {};
for (const f of files) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) { console.error('нет файла', f); process.exitCode = 1; continue; }
  const ext = path.extname(f).slice(1);
  out[f] = { lang: { py: 'py', ino: 'c', csc: 'csc', md: 'md' }[ext] || 'c', text: fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') };
}
fs.writeFileSync(path.join(__dirname, '..', 'renderer', 'js', 'code-data.js'),
  '// Файл создан tools/gen-code.js — не редактировать вручную.\nwindow.CODE = ' + JSON.stringify(out) + ';\n');
console.log('code-data.js:', Object.keys(out).length, 'файлов');
