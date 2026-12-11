'use strict';
SIMS.push({
  id: 'pir', num: '08', group: 'Tinkercad', kanji: '動', nav: 'Датчик движения',
  title: 'ИК-датчик движения (PIR)',
  short: 'Пироэлектрический датчик на D2 зажигает светодиод D13 и пишет в порт, пока в зоне обнаружения есть движение.',
  desc: 'ЛР 8. PIR-датчик реагирует на изменение теплового излучения в зоне 110° и до 5 м, поэтому неподвижного человека он перестаёт «видеть» после времени удержания. Перетаскивайте человека мышью или включите автоматический маршрут.',
  tags: { 'Входы': 'D2 — выход PIR-датчика (вариант 1: X = −4,60, Y = −294,30, Z = −194,68)', 'Выходы': 'D13 — светодиод через 220 Ом, монитор порта' },
  tickMs: 100,
  code: ['labs/lab08_pir/lab08_pir.ino'],
  doc: `<h3>Принцип действия</h3>
<p>Пироэлектрический датчик за линзой Френеля видит несколько зон; когда тёплый объект переходит из одной зоны в другую, на выходе появляется высокий уровень, который держится заданное время удержания (у HC-SR501 регулируется от 0,3 с до нескольких минут). Неподвижный человек излучение не меняет, и датчик его не замечает.</p>
<h3>Скетч</h3>
<p>Каждые 10 мс скетч читает D2. При высоком уровне он включает встроенный светодиод D13 и печатает «Sensor activated!». Поэтому при движении в порт уходит около 100 строк в секунду. В доработанном варианте сообщение печатается один раз — по фронту сигнала, и отдельно сообщается окончание движения.</p>
<h3>Вариант 1</h3>
<p>Положение датчика в сцене Tinkercad: X = −4,60, Y = −294,30, Z = −194,68. В модели датчик стоит на верхней стене комнаты 8 × 5 м и смотрит внутрь помещения.</p>`,
  build(api) {
    const W = 8, H = 5, S = 70, SX = 4, SY = 0;
    let st, range = 5, hold = 1.5, auto = true, edge = false;
    const svg = s('svg', { viewBox: `0 0 ${W * S + 40} ${H * S + 40}`, class: 'scene', style: 'cursor:crosshair' });
    const cone = s('path', { fill: 'rgba(208,57,43,.05)', stroke: C.accent, 'stroke-dasharray': '4 4', 'clip-path': 'url(#pirclip)' });
    const man = s('g'), trail = s('polyline', { fill: 'none', stroke: C.ink4, 'stroke-dasharray': '2 3' });
    const sensor = s('circle', { cx: 20 + SX * S, cy: 20 + SY * S + 4, r: 7, fill: '#fff', stroke: C.ink, 'stroke-width': 1.5 });
    svg.append(s('defs', null, s('clipPath', { id: 'pirclip' }, s('rect', { x: 20, y: 20, width: W * S, height: H * S }))), s('rect', { x: 20, y: 20, width: W * S, height: H * S, fill: '#fff', stroke: C.ink, 'stroke-width': 1.5 }), cone, trail, sensor, man);
    for (let i = 1; i < W; i++) svg.append(s('line', { x1: 20 + i * S, y1: 20, x2: 20 + i * S, y2: 20 + H * S, stroke: C.line2 }));
    for (let i = 1; i < H; i++) svg.append(s('line', { x1: 20, y1: 20 + i * S, x2: 20 + W * S, y2: 20 + i * S, stroke: C.line2 }));
    svg.append(s('text', { x: 24, y: 14, 'font-size': 10.5, fill: C.ink3 }, 'комната 8 × 5 м, сетка 1 м'));
    const led = ui.led('D13');
    const r = { out: ui.read('Выход PIR (D2)', '', { big: true }), d: ui.read('Расстояние', 'м'), a: ui.read('Угол', '°'), v: ui.read('Скорость', 'м/с'), msg: ui.read('Строк в порт', ''), det: ui.read('Срабатываний', '') };
    const ser = ui.serial(80);
    const chart = api.chart({ height: 190, series: [{ label: 'Выход D2 ×5', color: C.accent, width: 1.5, step: true }, { label: 'Расстояние до датчика, м', color: C.ink, width: 1.3 }], xFormat: (x) => fmt(x, 0) + ' с', xSpan: 40, cap: 500 });
    const autoSw = ui.switch('Человек ходит сам', auto, (v) => { auto = v; });
    api.add(
      ui.panel('Вид сверху · перетащите человека мышью', 7, svg),
      h('div', { class: 'panel s5' }, h('div', { class: 'ptitle' }, 'Состояние'), ui.reads(r.out, r.d, r.a, r.v, r.msg, r.det), h('div', { class: 'hr' }), h('div', { class: 'leds' }, led),
        h('div', { class: 'hr' }), h('div', { class: 'ctl' }, autoSw,
          ui.slider('Дальность обнаружения', { min: 2, max: 7, step: 0.5, value: range, unit: 'м', onInput: (v) => { range = v; } }),
          ui.slider('Время удержания', { min: 0.3, max: 5, step: 0.1, value: hold, unit: 'с', onInput: (v) => { hold = v; } }),
          ui.switch('Сообщения только по фронту (доработка)', edge, (v) => { edge = v; }))),
      ui.panel('Сигналы', 7, chart.el),
      ui.panel('Монитор порта', 5, ser),
    );
    let drag = false;
    const toRoom = (e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [clamp((q.x - 20) / S, 0.2, W - 0.2), clamp((q.y - 20) / S, 0.3, H - 0.2)]; };
    svg.addEventListener('mousedown', (e) => { drag = true; auto = false; autoSw.checked = false; [st.x, st.y] = toRoom(e); });
    window.addEventListener('mousemove', (e) => { if (drag) [st.x, st.y] = toRoom(e); });
    window.addEventListener('mouseup', () => { drag = false; });
    function reset() { st = { t: 0, x: 1, y: 4, px: 1, py: 4, wx: 6, wy: 2, pause: 0, out: false, holdT: 0, msgs: 0, det: 0, v: 0, rng: Rng(8), trail: [] }; chart.clear(); ser.clear(); }
    function inZone() {
      const dx = st.x - SX, dy = st.y - SY, d = Math.hypot(dx, dy), a = Math.atan2(dx, dy) * 180 / Math.PI;
      return { d, a, ok: d <= range && Math.abs(a) <= 55 };
    }
    function tick() {
      const dt = 0.1, rr = st.rng;
      if (auto) {
        if (st.pause > 0) st.pause -= dt;
        else {
          const dx = st.wx - st.x, dy = st.wy - st.y, d = Math.hypot(dx, dy);
          if (d < 0.1) { st.wx = 0.5 + rr() * (W - 1); st.wy = 0.6 + rr() * (H - 1); if (rr() < 0.4) st.pause = 2 + rr() * 5; }
          else { st.x += dx / d * Math.min(d, 1.1 * dt); st.y += dy / d * Math.min(d, 1.1 * dt); }
        }
      }
      st.v = Math.hypot(st.x - st.px, st.y - st.py) / dt;
      st.px = st.x; st.py = st.y;
      const z = inZone();
      if (z.ok && st.v > 0.15) st.holdT = hold;
      else st.holdT = Math.max(0, st.holdT - dt);
      const was = st.out;
      st.out = st.holdT > 0;
      if (st.out && !was) st.det++;
      if (edge) { if (st.out && !was) { ser.print('Motion detected'); st.msgs++; } if (!st.out && was) { ser.print('Motion ended'); st.msgs++; } }
      else if (st.out) { st.msgs += 10; ser.print('Sensor activated!  (×10 за 100 мс)'); }
      st.trail.push([st.x, st.y]); if (st.trail.length > 60) st.trail.shift();
      chart.push(st.t, [st.out ? 5 : 0, z.d]);
      st.t += dt;
    }
    function render() {
      api.clock(`t = ${fmt(st.t, 1)} с`);
      const z = inZone();
      r.out.set(st.out ? 'HIGH' : 'LOW', st.out); r.d.set(fmt(z.d, 2)); r.a.set(fmt(z.a, 0)); r.v.set(fmt(st.v, 1)); r.msg.set(String(st.msgs)); r.det.set(String(st.det));
      led.set(st.out);
      const cx = 20 + SX * S, cy = 20 + SY * S + 4, R = range * S, a1 = (90 - 55) * Math.PI / 180, a2 = (90 + 55) * Math.PI / 180;
      cone.setAttribute('d', `M${cx} ${cy} L${cx + R * Math.cos(a1)} ${cy + R * Math.sin(a1)} A${R} ${R} 0 0 1 ${cx + R * Math.cos(a2)} ${cy + R * Math.sin(a2)} Z`);
      cone.setAttribute('fill', st.out ? 'rgba(208,57,43,.12)' : 'rgba(208,57,43,.04)');
      sensor.setAttribute('fill', st.out ? C.accent : '#fff');
      const x = 20 + st.x * S, y = 20 + st.y * S;
      man.innerHTML = '';
      man.append(s('circle', { cx: x, cy: y, r: 13, fill: z.ok ? C.ink : '#fff', stroke: C.ink, 'stroke-width': 1.5 }), s('circle', { cx: x, cy: y, r: 4, fill: z.ok ? '#fff' : C.ink }));
      trail.setAttribute('points', st.trail.map(([a, b]) => `${20 + a * S},${20 + b * S}`).join(' '));
      ser.flush();
    }
    reset();
    return { tick, render, reset };
  },
});
