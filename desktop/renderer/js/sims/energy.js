'use strict';
function blockDiagram(items, w = 1100) {
  // items: [{label, sub, accent}] — цепочка блоков слева направо
  const n = items.length, gap = 70, bw = (w - gap * (n - 1)) / n, H = 92;
  const svg = s('svg', { viewBox: `0 0 ${w} ${H}`, class: 'scene' });
  svg.append(s('defs', null, s('marker', { id: 'bd' + w + n, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, s('path', { d: 'M0 1L9 5L0 9', fill: 'none', stroke: C.ink2, 'stroke-width': 1.4 }))));
  items.forEach((it, i) => {
    const x = i * (bw + gap);
    svg.append(s('rect', { x: x + 0.5, y: 14.5, width: bw - 1, height: 58, fill: it.accent ? C.ink : '#fff', stroke: it.accent ? C.ink : C.ink4 }),
      s('text', { x: x + bw / 2, y: 40, 'text-anchor': 'middle', 'font-size': 13, fill: it.accent ? '#fff' : C.ink }, it.label),
      s('text', { x: x + bw / 2, y: 58, 'text-anchor': 'middle', 'font-size': 10.5, fill: it.accent ? '#cfcfca' : C.ink3 }, it.sub || ''));
    if (i < n - 1) svg.append(s('line', { x1: x + bw, y1: 43.5, x2: x + bw + gap - 3, y2: 43.5, stroke: C.ink2, 'marker-end': `url(#bd${w}${n})` }),
      it.wire ? s('text', { x: x + bw + gap / 2, y: 36, 'text-anchor': 'middle', 'font-size': 10, fill: C.ink3 }, it.wire) : null);
  });
  return svg;
}

SIMS.push({
  id: 'energy', num: '05', group: 'Tinkercad', kanji: '電', nav: 'Счётчик энергии',
  title: 'Счётчик электроэнергии на Arduino',
  short: 'Датчик тока на входе A1, расчёт действующего тока, мощности и энергии, вывод на ЖКИ 16×2.',
  desc: 'ЛР 5. Сигнал датчика тока имитирует генератор 15,1 Гц. Скетч делает 51 замер АЦП подряд, берёт максимум и считает действующий ток I = (max − 516)·0,707 / 11,8337, мощность P = 220·I и энергию. Модель показывает, почему 51 замера подряд не хватает, чтобы поймать пик синусоиды.',
  tags: { 'Входы': 'A1 — датчик тока (генератор 15,1 Гц, делитель 2×100 кОм)', 'Выходы': 'ЖКИ 16×2: RS=8, E=9, D4–D7=4–7' },
  tickMs: 2000, speed: 5, speeds: [1, 2, 5, 20, 100],
  code: ['labs/lab05_energy_meter/lab05_energy_meter.ino', 'labs/lab06_i2c/master_meter/master_meter.ino'],
  doc: `<h3>Схема (рис. 11 методических указаний)</h3>
<p>Функциональный генератор (синус 15,1 Гц, 10 В, смещение −5 В) через нагрузочные резисторы 56 и 200 Ом и делитель смещения 2×100 кОм с конденсатором 10 мкФ подключён к аналоговому входу A1. Без тока на входе АЦП держится середина шкалы — 516.</p>
<h3>Алгоритм скетча</h3>
<ul><li>51 раз подряд читает <code>analogRead(1)</code> и запоминает максимум и минимум;</li>
<li>действующий ток: <code>(max − 516) · 0,707 / 11,8337</code>, мощность при 220 В: <code>220 · I</code>;</li>
<li>энергия накапливается по времени между циклами, пиковая мощность запоминается;</li>
<li>после паузы 2 с значения выводятся на ЖКИ.</li></ul>
<h3>Ошибка выборки</h3>
<p>Один вызов <code>analogRead</code> на Arduino Uno занимает около 112 мкс, поэтому 51 замер покрывает всего ~5,7 мс — меньше 9 % периода сигнала 15,1 Гц (66 мс). Если в это окно не попал пик синусоиды, ток и мощность занижаются, и показания «прыгают» от цикла к циклу. В ЛР 6 это исправлено: замеры равномерно распределяются на целом периоде, и максимум находится с погрешностью меньше 1 %. Переключатель «Исправленный алгоритм» показывает разницу.</p>`,
  build(api) {
    let st, P = 2600, fixed = false, freq = 15.1;
    const lcd = ui.lcd();
    const r = { pt: ui.read('Истинная мощность', 'Вт'), pm: ui.read('Измерено', 'Вт', { big: true }), err: ui.read('Ошибка', '%'), it: ui.read('Ток (истинный)', 'А'),
      im: ui.read('Ток (измерен)', 'А'), cov: ui.read('Окно выборки', '% периода'), kwh: ui.read('Энергия', 'кВт·ч'), avgErr: ui.read('Средняя ошибка', '%') };
    const wave = api.chart({ height: 200, series: [{ label: 'Сигнал на A1', color: C.ink4, width: 1.3, skipNull: true }, { label: 'Отсчёты АЦП', color: C.accent, dots: 2.6 }], xFormat: (x) => fmt(x, 0) + ' мс', yMin: 0, yMax: 1023, yMaxFixed: true, hlines: [] });
    const hist = api.chart({ height: 200, series: [{ label: 'Истинная мощность', color: C.ink3, width: 1.2, dash: [4, 3] }, { label: 'Показание счётчика', color: C.ink, width: 1.5 }], xFormat: (x) => fmt(x, 0) + ' с', xSpan: 240, cap: 300, step: true });
    api.add(
      ui.panel('Схема', 12, blockDiagram([{ label: 'Генератор', sub: `${freq} Гц, 10 В`, wire: 'ток' }, { label: 'Делитель', sub: '2×100 кОм, 10 мкФ', wire: 'A1' }, { label: 'Arduino Uno', sub: 'АЦП 10 бит', accent: true, wire: 'D4–D9' }, { label: 'ЖКИ 16×2', sub: 'HD44780' }])),
      h('div', { class: 'panel s5' }, h('div', { class: 'ptitle' }, 'Дисплей'), lcd, h('div', { class: 'hr' }), ui.reads(r.pm, r.pt, r.err, r.it, r.im, r.cov, r.kwh, r.avgErr)),
      ui.panel('Один цикл loop(): период сигнала и 51 отсчёт', 7, wave.el, ui.note('Серая линия — синусоида тока на входе A1, красные точки — отсчёты, которые успевает сделать скетч. Пунктир — найденный максимум.')),
      ui.panel('Показания по циклам', 7, hist.el),
      h('div', { class: 'panel s5' }, h('div', { class: 'ptitle' }, 'Эксперимент'), h('div', { class: 'ctl' },
        ui.slider('Нагрузка (истинная мощность)', { min: 0, max: 4500, step: 50, value: P, unit: 'Вт', onInput: (v) => { P = v; } }),
        ui.field('Частота генератора', ui.seg([['15.1', '15,1 Гц'], ['50', '50 Гц']], String(freq), (v) => { freq = +v; }, true)),
        ui.switch('Исправленный алгоритм (отсчёты на всём периоде, ЛР 6)', fixed, (v) => { fixed = v; st.errs = []; }))),
    );
    function reset() { st = { t: 0, kilos: 0, peak: 0, rng: Rng(2), errs: [], last: null }; hist.clear(); lcd.clear(); lcd.line(0, 'Arduino'); lcd.line(1, 'Energy Meter'); lcd.flush(); }
    function tick() {
      const Irms = P / 220, A = Math.min(507, Irms * 11.8337 / 0.707), T = 1000 / freq;
      const phase = st.rng() * 2 * Math.PI, stepMs = fixed ? T / 50 : 0.112;
      const n = fixed ? 50 : 51;
      const samples = [];
      let mx = 0, mn = 1000;
      for (let i = 0; i < n; i++) {
        const tm = i * stepMs;
        const v = Math.round(516 + A * Math.sin(2 * Math.PI * tm / T + phase) + st.rng.gauss(0, 0.6));
        samples.push([tm, v]);
        if (v >= mx) mx = v; else if (v <= mn) mn = v;
      }
      if (mx <= 517) mx = 516;
      const I = ((mx - 516) * 0.707) / 11.8337, Pw = Math.trunc(220 * I);
      if (Pw > st.peak) st.peak = Pw;
      st.kilos += Pw * (2000 / 60 / 60 / 1000000);
      st.t += 2;
      st.last = { I, Pw, Irms, phase, samples, mx, T, A, cov: Math.min(100, (n - 1) * stepMs / T * 100) };
      if (P > 0) { st.errs.push(Math.abs(Pw - P) / P * 100); if (st.errs.length > 50) st.errs.shift(); }
      hist.push(st.t, [P, Pw]);
      lcd.clear(); lcd.setCursor(0, 0); lcd.print(ard.f2(I) + 'A'); lcd.setCursor(10, 0); lcd.print(Pw + 'W');
      lcd.setCursor(0, 1); lcd.print(ard.f2(st.kilos) + 'kWh'); lcd.setCursor(10, 1); lcd.print(st.peak + 'W');
    }
    function render() {
      api.clock(`t = ${st.t} с`);
      lcd.flush();
      const L = st.last;
      if (!L) return;
      r.pt.set(String(P)); r.pm.set(String(L.Pw)); const e = P ? (L.Pw - P) / P * 100 : 0; r.err.set(fmt(e, 1), Math.abs(e) > 5);
      r.it.set(fmt(L.Irms, 2)); r.im.set(ard.f2(L.I)); r.cov.set(fmt(L.cov, 1), L.cov < 50); r.kwh.set(fmt(st.kilos, 4));
      const ae = st.errs.length ? st.errs.reduce((a, x) => a + x, 0) / st.errs.length : 0; r.avgErr.set(fmt(ae, 1), ae > 5);
      const xs = [], ys = [], ds = [];
      const span = Math.max(L.T, 8);
      let si = 0;
      for (let k = 0; k <= 400; k++) {
        const tm = k / 400 * span;
        xs.push(tm); ys.push(516 + L.A * Math.sin(2 * Math.PI * tm / L.T + L.phase)); ds.push(null);
      }
      for (const [tm, v] of L.samples) { xs.push(tm); ys.push(null); ds.push(v); si++; }
      const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
      wave.set(order.map((i) => xs[i]), [order.map((i) => ys[i]), order.map((i) => ds[i])]);
      wave.o.hlines = [{ y: L.mx, label: 'max = ' + L.mx, color: C.accent }, { y: 516, label: '516', color: C.ink4 }];
    }
    reset();
    return { tick, render, reset };
  },
});
