'use strict';
SIMS.push({
  id: 'city', num: '11', group: 'Tinkercad', kanji: '街', nav: 'Умный город',
  title: 'Умный город: уличный фонарь',
  short: 'Ультразвуковой дальномер HC-SR04 и фоторезистор управляют фонарём: свет горит только в темноте и только рядом с людьми.',
  desc: 'ЛР 11, вариант 1: резисторы 11 кОм (лампа), 15 кОм (делитель), фоторезистор 10 кОм. Сравниваются код из методических указаний и доработанный скетч, который учитывает освещённость и держит свет 5 секунд после ухода пешехода. Сутки в модели сжаты: одна минута — один шаг.',
  tags: { 'Входы': 'D3 — Trig, D2 — Echo (HC-SR04), A0 — фоторезистор', 'Выходы': 'D4 — лампа через резистор 11 кОм' },
  tickMs: 100,
  code: ['labs/lab11_smart_city_light/lab11_smart_city_light.ino', 'labs/lab11_smart_city/lab11_smart_city.ino'],
  doc: `<h3>Дальномер</h3>
<p>Скетч подаёт на Trig импульс 10 мкс и измеряет длительность импульса Echo функцией <code>pulseIn</code>. Расстояние в сантиметрах: <code>0,01723 · t</code> (скорость звука 343 м/с, путь туда и обратно). Рабочая дальность HC-SR04 — от 2 до 400 см.</p>
<h3>Код из методических указаний</h3>
<p>Лампа выключается (<code>LOW</code>), если расстояние меньше 100 см, и включается в остальных случаях. Фоторезистор в коде не используется. Если в зоне никого нет, эхо не приходит, <code>pulseIn</code> через 1 с возвращает 0, расстояние получается 0 см, и лампа гаснет. В итоге фонарь горит, только когда объект находится в 1–4 м, днём и ночью.</p>
<h3>Доработанный скетч</h3>
<p>Лампа горит, если темно (код АЦП фоторезистора меньше 400) <b>и</b> объект был ближе 100 см в последние 5 секунд. У <code>pulseIn</code> задан тайм-аут 30 мс: отсутствие эха считается расстоянием 999 см. Так фонарь не тратит энергию днём и в пустой улице, но освещает подходящего пешехода.</p>
<p>Показатель «прошли в темноте» считает объекты, которые оказались ближе 1 м к фонарю ночью при выключенном свете.</p>`,
  build(api) {
    const LAMP_X = 400, PX_CM = 2;
    let st, algo = 'improved', rate = 0.03;
    const scene = s('svg', { viewBox: '0 0 760 240', class: 'scene' });
    const skyBg = s('rect', { x: 0, y: 0, width: 760, height: 240, fill: '#fff' });
    const cone = s('path', { d: `M${LAMP_X - 6} 66 L${LAMP_X - 120} 196 L${LAMP_X + 80} 196 Z`, fill: C.accent, opacity: 0 });
    const bulb = s('circle', { cx: LAMP_X - 6, cy: 62, r: 7, fill: '#fff', stroke: C.ink });
    const beam = s('path', { fill: 'none', stroke: C.accent, 'stroke-dasharray': '3 4', 'stroke-width': 1 });
    const objs = s('g');
    const sunT = s('text', { x: 20, y: 30, 'font-size': 12, fill: C.ink3 });
    scene.append(skyBg, cone, s('line', { x1: 0, y1: 196, x2: 760, y2: 196, stroke: C.ink }), s('line', { x1: 0, y1: 216, x2: 760, y2: 216, stroke: C.line }),
      s('line', { x1: LAMP_X, y1: 196, x2: LAMP_X, y2: 50, stroke: C.ink, 'stroke-width': 3 }), s('path', { d: `M${LAMP_X} 50 q-6 0 -6 10`, fill: 'none', stroke: C.ink, 'stroke-width': 3 }), bulb,
      s('rect', { x: LAMP_X - 18, y: 150, width: 14, height: 10, fill: C.ink }), beam, objs, sunT,
      s('line', { x1: LAMP_X - 100 * PX_CM, y1: 226, x2: LAMP_X, y2: 226, stroke: C.accent }), s('text', { x: LAMP_X - 50 * PX_CM, y: 237, 'text-anchor': 'middle', 'font-size': 10, fill: C.accent }, '100 см'),
      s('text', { x: LAMP_X - 18, y: 144, 'font-size': 10, fill: C.ink3, 'text-anchor': 'end' }, 'HC-SR04'));
    const lampLed = ui.led('Лампа D4');
    const r = { dist: ui.read('Расстояние (скетч)', 'см', { big: true }), light: ui.read('Фоторезистор A0', ''), dark: ui.read('Темно', ''), on: ui.read('Лампа горела', '% ночи'),
      e: ui.read('Энергия', 'Вт·ч'), base: ui.read('Всю ночь включена', 'Вт·ч'), miss: ui.read('Прошли в темноте', ''), seen: ui.read('Объектов', '') };
    const ser = ui.serial(60);
    const chart = api.chart({ height: 180, series: [{ label: 'Лампа ×100', color: C.accent, width: 1.4, step: true }, { label: 'Фоторезистор / 10', color: C.ink3, width: 1.1 }, { label: 'Расстояние, см (до 400)', color: C.ink, width: 1.1 }],
      xFormat: (x) => hm(x), xSpan: 360, cap: 4000 });
    api.add(
      ui.panel('Улица', 12, scene),
      h('div', { class: 'panel s5' }, h('div', { class: 'ptitle' }, 'Показания'), ui.reads(r.dist, r.light, r.dark, r.on, r.e, r.base, r.miss, r.seen), h('div', { class: 'hr' }), h('div', { class: 'leds' }, lampLed)),
      ui.panel('Сигналы', 7, chart.el),
      h('div', { class: 'panel s5' }, h('div', { class: 'ptitle' }, 'Эксперимент'), h('div', { class: 'ctl' },
        ui.field('Скетч', ui.seg([['improved', 'Доработанный'], ['orig', 'Из методички']], algo, (v) => { algo = v; st.stats = newStats(); }, true)),
        ui.slider('Интенсивность движения', { min: 0.005, max: 0.1, step: 0.005, value: rate, format: (v) => fmt(v * 600, 0), unit: 'объектов/мин', onInput: (v) => { rate = v; } }),
        ui.btn('Пешеход сейчас', () => spawn('walk')))),
      ui.panel('Монитор порта', 7, ser),
    );
    const newStats = () => ({ night: 0, onNight: 0, wh: 0, base: 0, miss: 0, seen: 0 });
    function reset() { st = { t: 17 * 60, abs: 17 * 60, list: [], rng: Rng(21), last: -1e9, ms: 0, lamp: false, dist: 0, stats: newStats() }; chart.clear(); ser.clear(); }
    function spawn(kind) {
      const left = st.rng() < 0.5;
      st.list.push({ kind, x: left ? -20 : 780, v: (left ? 1 : -1) * (kind === 'car' ? 20 : 3) * (0.8 + st.rng() * 0.4), y: kind === 'car' ? 206 : 192, counted: false });
      st.stats.seen++;
    }
    function tick() {
      const rr = st.rng;
      st.ms += 100;
      st.abs++; st.t = st.abs % 1440;
      const hr = st.t / 60;
      const day = Math.max(0, Math.sin((hr - 6) / 12 * Math.PI));
      const light = Math.round(80 + 860 * day + rr.gauss(0, 6));
      if (rr() < rate) spawn(rr() < 0.3 ? 'car' : 'walk');
      for (const o of st.list) o.x += o.v;
      st.list = st.list.filter((o) => o.x > -40 && o.x < 800);
      // дальномер смотрит влево вдоль тротуара
      let best = Infinity;
      for (const o of st.list) { const d = (LAMP_X - o.x) * PX_CM; if (d >= 2 && d <= 400) best = Math.min(best, d); }
      let dist, lamp;
      const dark = light < 400;
      if (algo === 'orig') { dist = Number.isFinite(best) ? Math.trunc(best) : 0; lamp = !(dist < 100); }
      else { dist = Number.isFinite(best) ? Math.trunc(best) : 999; if (dist < 100) st.last = st.ms; lamp = dark && st.ms - st.last < 5000; }
      st.dist = dist; st.lamp = lamp; st.light = light; st.dark = dark;
      const S = st.stats;
      if (dark) { S.night++; S.base += 100 / 600; if (lamp) S.onNight++; }
      if (lamp) S.wh += 100 / 600;
      for (const o of st.list) { const d = Math.abs(LAMP_X - o.x) * PX_CM; if (d < 100 && !o.counted) { o.counted = true; if (dark && !lamp) S.miss++; } }
      if (st.t % 5 === 0) ser.print(algo === 'orig' ? `q=${dist} lamp=${lamp ? 'HIGH' : 'LOW'}` : `dist=${dist} cm light=${light} lamp=${lamp ? 'ON' : 'OFF'}`);
      chart.push(st.abs, [lamp ? 100 : 0, light / 10, Math.min(400, dist)]);
    }
    function render() {
      api.clock(hm(st.t));
      const S = st.stats;
      r.dist.set(String(st.dist)); r.light.set(String(st.light)); r.dark.set(st.dark ? 'да' : 'нет'); r.on.set(S.night ? fmt(100 * S.onNight / S.night, 0) : '—');
      r.e.set(fmt(S.wh, 0)); r.base.set(fmt(S.base, 0)); r.miss.set(String(S.miss), S.miss > 0); r.seen.set(String(S.seen));
      lampLed.set(st.lamp);
      const night = st.dark;
      skyBg.setAttribute('fill', night ? '#f1f1ed' : '#fff');
      cone.setAttribute('opacity', st.lamp ? 0.13 : 0);
      bulb.setAttribute('fill', st.lamp ? C.accent : '#fff');
      sunT.textContent = (night ? 'ночь' : 'день') + ' · ' + hm(st.t);
      beam.setAttribute('d', `M${LAMP_X - 18} 155 L${LAMP_X - 400 * PX_CM / 2 - 18} 175`);
      objs.innerHTML = '';
      for (const o of st.list) {
        if (o.kind === 'car') objs.append(s('rect', { x: o.x - 22, y: o.y - 12, width: 44, height: 14, rx: 4, fill: C.ink2 }));
        else objs.append(s('circle', { cx: o.x, cy: o.y - 22, r: 4, fill: 'none', stroke: C.ink }), s('line', { x1: o.x, y1: o.y - 18, x2: o.x, y2: o.y - 4, stroke: C.ink }), s('path', { d: `M${o.x - 4} ${o.y + 4} L${o.x} ${o.y - 4} L${o.x + 4} ${o.y + 4}`, fill: 'none', stroke: C.ink }));
      }
      ser.flush();
    }
    reset();
    return { tick, render, reset };
  },
});
