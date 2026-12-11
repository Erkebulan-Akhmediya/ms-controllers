'use strict';
SIMS.push({
  id: 'tmp36', num: '07', group: 'Tinkercad', kanji: '温', nav: 'Датчик температуры',
  title: 'Датчик температуры TMP36 и шкала светодиодов',
  short: 'Аналоговый датчик на A0, пересчёт в °C и °F, три светодиода включаются ступенями по 10 °C от порога 40 °C.',
  desc: 'ЛР 7. Скетч раз в секунду читает TMP36, переводит код АЦП в градусы функцией map() и зажигает 0–3 светодиода на D2–D4. Модель повторяет целочисленную арифметику Arduino, поэтому видны ступеньки и погрешность пересчёта.',
  tags: { 'Входы': 'A0 — TMP36 (10 мВ/°C, 0,5 В при 0 °C)', 'Выходы': 'D2, D3, D4 — светодиоды через 220 Ом; монитор порта 9600 бод' },
  tickMs: 1000,
  code: ['labs/lab07_temperature/lab07_temperature.ino'],
  doc: `<h3>Пересчёт</h3>
<p>Выход TMP36: U = 0,5 + 0,01·T В. Код АЦП (5 В, 10 бит) = U / 5 · 1023. Скетч считает температуру выражением <code>map((adc − 20) · 3,04, 0, 1023, −40, 125)</code>, в котором результат умножения отбрасывает дробную часть, а <code>map()</code> делит нацело. Поэтому показание меняется ступенями около 0,5 °C и отличается от истинной температуры на 0–1 °C.</p>
<h3>Шкала</h3>
<table class="t"><tr><th>Температура</th><th>D2</th><th>D3</th><th>D4</th></tr>
<tr><td>ниже 40 °C</td><td>—</td><td>—</td><td>—</td></tr><tr><td>40–49 °C</td><td>●</td><td>—</td><td>—</td></tr>
<tr><td>50–59 °C</td><td>●</td><td>●</td><td>—</td></tr><tr><td>60 °C и выше</td><td>●</td><td>●</td><td>●</td></tr></table>
<p>В коде из методических указаний последние два условия (≥ 60 и ≥ 70 °C) зажигают одинаковые светодиоды, то есть четвёртая ступень дублирует третью.</p>`,
  build(api) {
    let st, T = 25, auto = true;
    const conv = (t) => { const adc = Math.floor((t + 50) * 1023 / 500); const c = ard.map(((adc - 20) * 3.04), 0, 1023, -40, 125); return { adc, c, f: Math.trunc((c * 9) / 5 + 32) }; };
    const leds = [ui.led('D2'), ui.led('D3'), ui.led('D4')];
    const r = { t: ui.read('Истинная температура', '°C'), c: ui.read('Показание', '°C', { big: true }), f: ui.read('По Фаренгейту', '°F'), adc: ui.read('Код АЦП', ''), v: ui.read('Напряжение', 'В'), e: ui.read('Погрешность', '°C') };
    const ser = ui.serial(120);
    const thermo = s('svg', { viewBox: '0 0 140 320', class: 'scene', style: 'max-height:320px' });
    const col = s('rect', { x: 60, width: 20, fill: C.accent });
    thermo.append(s('rect', { x: 56, y: 20, width: 28, height: 250, rx: 14, fill: '#fff', stroke: C.ink }), col, s('circle', { cx: 70, cy: 282, r: 22, fill: C.accent, stroke: C.ink }));
    for (let t = -40; t <= 120; t += 20) { const y = 260 - (t + 40) / 165 * 230; thermo.append(s('line', { x1: 84, x2: 92, y1: y, y2: y, stroke: C.ink3 }), s('text', { x: 96, y: y + 4, 'font-size': 10, fill: C.ink3, 'font-family': 'PlexMono' }, String(t))); }
    for (const t of [40, 50, 60]) { const y = 260 - (t + 40) / 165 * 230; thermo.append(s('line', { x1: 30, x2: 56, y1: y, y2: y, stroke: C.accent, 'stroke-dasharray': '2 2' })); }
    const sl = ui.slider('Температура среды', { min: -40, max: 125, value: T, unit: '°C', onInput: (v) => { T = v; autoSw.checked = false; auto = false; } });
    const autoSw = ui.switch('Автосценарий: нагрев и остывание', auto, (v) => { auto = v; });
    const tf = api.chart({ height: 220, series: [{ label: 'Показание скетча', color: C.ink, width: 1.3, step: true }, { label: 'Идеальная прямая', color: C.ink4, dash: [4, 3] }], xFormat: (x) => fmt(x, 0) + '°', yUnit: '°C',
      marker: (g, X, Y) => { const c = conv(T).c; g.fillStyle = C.accent; g.beginPath(); g.arc(X(T), Y(c), 5, 0, 7); g.fill(); } });
    const xs = [], y1 = [], y2 = [];
    for (let t = -40; t <= 125; t += 0.25) { xs.push(t); y1.push(conv(t).c); y2.push(t); }
    tf.set(xs, [y1, y2]);
    const hist = api.chart({ height: 220, series: [{ label: 'Температура', color: C.ink3, width: 1.2 }, { label: 'Показание', color: C.ink, width: 1.4, step: true }, { label: 'Светодиодов ×10', color: C.accent, width: 1.2, step: true }],
      xFormat: (x) => fmt(x, 0) + ' с', xSpan: 180, cap: 300, hlines: [{ y: 40, label: 'порог 40 °C', color: C.accent }] });
    api.add(
      ui.panel('Термометр', 3, thermo),
      h('div', { class: 'panel s5' }, h('div', { class: 'ptitle' }, 'Показания'), ui.reads(r.c, r.t, r.f, r.adc, r.v, r.e), h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Светодиоды'), h('div', { class: 'leds' }, leds),
        h('div', { class: 'hr' }), h('div', { class: 'ctl' }, sl, autoSw)),
      ui.panel('Монитор порта', 4, ser),
      ui.panel('Передаточная характеристика', 6, tf.el),
      ui.panel('История', 6, hist.el),
    );
    function reset() { st = { t: 0 }; hist.clear(); ser.clear(); }
    function tick() {
      if (auto) { T = Math.round(42 + 32 * Math.sin(st.t / 30)); sl.value = T; }
      const { c, f } = conv(T);
      const n = c < 40 ? 0 : c < 50 ? 1 : c < 60 ? 2 : 3;
      st.n = n;
      ser.print(`${c} C, ${f} F`);
      hist.push(st.t, [T, c, n * 10]);
      st.t++;
    }
    function render() {
      api.clock(`t = ${st.t} с`);
      const { adc, c, f } = conv(T);
      r.t.set(String(T)); r.c.set(String(c), c >= 40); r.f.set(String(f)); r.adc.set(String(adc)); r.v.set(fmt((T + 50) / 100, 3)); r.e.set(fmt(c - T, 0));
      const n = st.n || 0;
      leds.forEach((l, i) => l.set(i < n));
      const y = 260 - clamp((T + 40) / 165, 0, 1) * 230;
      col.setAttribute('y', y); col.setAttribute('height', 275 - y);
      ser.flush(); tf.draw();
    }
    reset();
    return { tick, render, reset };
  },
});
