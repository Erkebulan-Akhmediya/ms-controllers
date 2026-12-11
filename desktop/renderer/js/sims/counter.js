'use strict';
SIMS.push({
  id: 'counter', num: '13', group: 'Моделирование', kanji: '数', nav: 'Счётчик AnyLogic',
  title: 'Дискретно-событийная модель цифрового счётчика',
  short: 'Генератор импульсов и каскад десятичных разрядов, соединённых портами, — модель DCounter из AnyLogic со всеми модификациями.',
  desc: 'ЛР 13. Активный объект Gen по циклическому событию с периодом 1/frequency отправляет сообщение в порт tick. Каждый Counter при получении сообщения увеличивает свою цифру, а при переходе 9 → 0 передаёт сообщение через порт overflow следующему разряду. Модификации из практических вопросов включаются переключателями.',
  tags: { 'Классы': 'Model (корневой), Gen, Counter, Divider', 'Связи': 'gen.tick → counter0.tick, counterN.overflow → counterN+1.tick' },
  tickMs: 10, speed: 1, speeds: [0.25, 0.5, 1, 5, 20],
  code: ['labs/lab13_anylogic/README.md'],
  doc: `<h3>Структура модели</h3>
<ul><li><b>Gen</b>: параметр <code>frequency</code> (по умолчанию 2), событие <code>event</code> (Timeout, Cyclic, период <code>1/frequency</code>), порт <code>tick</code>; действие события — <code>tick.send(new Object())</code>.</li>
<li><b>Counter</b>: параметр <code>n</code>, порты <code>tick</code> и <code>overflow</code>; при получении сообщения: <code>if (n != 9) n++; else { n = 0; overflow.send(msg); }</code>.</li>
<li><b>Model</b>: генератор, три счётчика, бегунок частоты 0,5–50 Гц.</li></ul>
<h3>Модификации (практические вопросы)</h3>
<ul><li>начало счёта с произвольного числа (п. 1) и переменная <code>value</code> (п. 2);</li>
<li>счёт на убывание с заёмом и остановкой на нуле через <code>gen.event.reset()</code> (п. 3, 12);</li>
<li>чётные и нечётные цифры разным цветом (п. 4), красный фон при нуле (п. 7), мигание с заданной частотой (п. 6);</li>
<li>второй счётчик каждого k-го импульса через класс <code>Divider</code> (п. 5 — k = 7, п. 8 — k = 2);</li>
<li>шестнадцатеричный и двоичный счётчики с параметром <code>base</code> (п. 9, 10).</li></ul>
<p>Модельное время в AnyLogic не связано с реальным: здесь его можно ускорять и замедлять кнопками скорости. Полный код модификаций — на вкладке «Код».</p>`,
  build(api) {
    let st, freq = 2, base = 10, down = false, start = 0, stopZero = true, div = 0, parity = false, zeroRed = true, blink = false, blinkF = 1;
    const genBox = s('g'), digitsG = s('g'), divG = s('g'), wires = s('g');
    const svg = s('svg', { viewBox: '0 0 760 300', class: 'scene' }, s('rect', { x: 0, y: 0, width: 760, height: 300, fill: '#fff' }), wires, genBox, digitsG, divG);
    svg.prepend(s('defs', null, s('marker', { id: 'cm', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }, s('path', { d: 'M0 1L9 5L0 9', fill: 'none', stroke: C.ink2, 'stroke-width': 1.5 }))));
    const r = { v: ui.read('value', '', { big: true }), t: ui.read('Модельное время', 'с'), ev: ui.read('Событий', ''), f: ui.read('Частота', 'Гц'), b: ui.read('Второй счётчик', '') };
    const log = ui.log(40);
    const chart = api.chart({ height: 190, series: [{ label: 'value', color: C.ink, width: 1.4, step: true }, { label: 'второй счётчик', color: C.accent, width: 1.2, step: true }], xFormat: (x) => fmt(x, 0) + ' с', xSpan: 30, cap: 3000 });
    const startIn = ui.number(start, { min: 0, max: 999, onChange: (v) => { start = clamp(Math.round(v), 0, 999); reset(); } });
    api.add(
      ui.panel('Модель · Model', 8, svg),
      ui.panel('Переменные', 4, ui.reads(r.v, r.t, r.ev, r.f, r.b), h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Журнал событий'), log),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Параметры'), h('div', { class: 'ctl' },
        ui.slider('Бегунок frequency', { min: 0.5, max: 50, step: 0.5, value: freq, unit: 'Гц', onInput: (v) => { freq = v; } }),
        ui.field('Основание base', ui.seg([['10', '10'], ['16', '16'], ['2', '2']], String(base), (v) => { base = +v; reset(); }, true)),
        ui.field('Начальное число start', startIn),
        ui.switch('Счёт на убывание (п. 3, 12)', down, (v) => { down = v; reset(); }),
        ui.switch('Остановка на нуле: gen.event.reset()', stopZero, (v) => { stopZero = v; }))),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Отображение и Divider'), h('div', { class: 'ctl' },
        ui.switch('Чётные и нечётные цифры разным цветом (п. 4)', parity, (v) => { parity = v; }),
        ui.switch('Красный фон при нуле (п. 7)', zeroRed, (v) => { zeroRed = v; }),
        ui.switch('Мигание цифр (п. 6)', blink, (v) => { blink = v; }),
        ui.slider('Частота мигания blinkFreq', { min: 0.5, max: 10, step: 0.5, value: blinkF, unit: 'Гц', onInput: (v) => { blinkF = v; } }),
        ui.field('Divider, k', ui.seg([['0', 'нет'], ['2', '2 (п. 8)'], ['7', '7 (п. 5)']], String(div), (v) => { div = +v; reset(); }, true)))),
      ui.panel('Значение во времени', 4, chart.el),
    );
    function digitsFor(b) { return b === 2 ? 8 : 3; }
    function reset() {
      const nd = digitsFor(base), max = Math.pow(base, nd);
      let v = clamp(start, 0, max - 1);
      const d = []; for (let i = 0; i < nd; i++) { d.push(v % base); v = Math.floor(v / base); }
      st = { t: 0, next: 1 / freq, ev: 0, d, b: [0, 0, 0], cnt: 0, running: true, flash: 0, flashB: 0 };
      chart.clear(); log.clear();
      log.add('0.000', `On startup: counter0..${nd - 1} = ${start % max} (base ${base})`);
      drawStatic();
    }
    const value = (d, b) => d.reduce((a, x, i) => a + x * Math.pow(b, i), 0);
    function pulse() {
      st.ev++; st.flash = 1;
      const msgs = [];
      let i = 0;
      while (i < st.d.length) {
        const old = st.d[i];
        if (!down) { if (st.d[i] < base - 1) { st.d[i]++; msgs.push(`counter${i}: ${old.toString(base)}→${st.d[i].toString(base)}`); break; } st.d[i] = 0; msgs.push(`counter${i}: ${old.toString(base)}→0, overflow`); }
        else { if (st.d[i] !== 0) { st.d[i]--; msgs.push(`counter${i}: ${old.toString(base)}→${st.d[i].toString(base)}`); break; } st.d[i] = base - 1; msgs.push(`counter${i}: 0→${(base - 1).toString(base)}, заём`); }
        i++;
      }
      if (div && ++st.cnt === div) {
        st.cnt = 0; st.flashB = 1;
        for (let k = 0; k < 3; k++) { if (st.b[k] < 9) { st.b[k]++; break; } st.b[k] = 0; }
        msgs.push(`divider → counterB = ${value(st.b, 10)}`);
      }
      if (st.ev <= 400 || st.ev % 20 === 0) log.add(st.t.toFixed(3), 'gen.tick → ' + msgs.join(' → '));
      if (down && stopZero && value(st.d, base) === 0) { st.running = false; log.add(st.t.toFixed(3), 'value == 0: gen.event.reset() — генератор остановлен', true); }
    }
    function tick() {
      st.t += 0.01;
      if (st.running) while (st.t >= st.next) { pulse(); st.next += 1 / freq; if (!st.running) break; }
      st.flash = Math.max(0, st.flash - 0.08); st.flashB = Math.max(0, st.flashB - 0.08);
      if (Math.round(st.t * 100) % 5 === 0) chart.push(st.t, [value(st.d, base), div ? value(st.b, 10) : null]);
    }
    function drawStatic() {
      wires.innerHTML = '';
      const nd = st.d.length, bw = nd > 3 ? 56 : 80, gap = nd > 3 ? 10 : 40, x0 = 740 - nd * bw - (nd - 1) * gap;
      st.layout = { nd, bw, gap, x0 };
      // соединения: генератор → младший разряд (справа), overflow — справа налево
      const xLow = x0 + (nd - 1) * (bw + gap);
      wires.append(s('path', { d: `M150 90 H190 V30 H${xLow + bw / 2} V44`, fill: 'none', stroke: C.ink2, 'marker-end': 'url(#cm)' }),
        s('text', { x: 200, y: 24, 'font-size': 10.5, fill: C.ink3 }, 'gen.tick → counter0.tick'));
      for (let i = 0; i < nd - 1; i++) {
        const xa = x0 + (nd - 1 - i) * (bw + gap), xb = xa - gap;
        wires.append(s('line', { x1: xa, y1: 100, x2: xb + 2, y2: 100, stroke: C.ink2, 'marker-end': 'url(#cm)' }));
      }
      wires.append(s('text', { x: x0, y: 204, 'font-size': 10.5, fill: C.ink3 }, `overflow → tick: справа налево, от counter0 к counter${nd - 1}`));
      if (div) wires.append(s('path', { d: 'M90 140 V236 H180', fill: 'none', stroke: C.ink2, 'marker-end': 'url(#cm)' }), s('text', { x: 96, y: 230, 'font-size': 10.5, fill: C.ink3 }, 'tick'));
    }
    function render() {
      api.clock(`t = ${st.t.toFixed(2)} с`);
      const v = value(st.d, base);
      r.v.set(String(v)); r.t.set(fmt(st.t, 2)); r.ev.set(String(st.ev)); r.f.set(fmt(freq, 1)); r.b.set(div ? String(value(st.b, 10)) : '—');
      genBox.innerHTML = '';
      genBox.append(s('rect', { x: 30, y: 46, width: 120, height: 92, fill: st.flash > 0.5 ? C.accentSoft : '#fff', stroke: st.running ? C.accent : C.ink4, 'stroke-width': 1.5 }),
        s('path', { d: 'M46 112 h16 v-30 h22 v30 h22 v-30 h22 v30', fill: 'none', stroke: C.ink, 'stroke-width': 1.5 }),
        s('text', { x: 90, y: 64, 'text-anchor': 'middle', 'font-size': 11, fill: C.ink3 }, 'gen'),
        s('text', { x: 90, y: 130, 'text-anchor': 'middle', 'font-size': 11, fill: C.ink2, 'font-family': 'PlexMono' }, st.running ? `${fmt(freq, 1)} Гц` : 'reset()'));
      digitsG.innerHTML = '';
      const { nd, bw, gap, x0 } = st.layout;
      const visible = !blink || Math.floor(st.t * 2 * blinkF) % 2 === 0;
      for (let k = 0; k < nd; k++) {
        const i = nd - 1 - k, x = x0 + k * (bw + gap), n = st.d[i];
        const bg = zeroRed && n === 0 ? C.accent : C.ink;
        const col = parity ? (n % 2 === 0 ? '#ffffff' : '#f4b7ae') : '#ffffff';
        digitsG.append(s('rect', { x, y: 44, width: bw, height: 112, fill: bg }),
          visible ? s('text', { x: x + bw / 2, y: 124, 'text-anchor': 'middle', 'font-size': nd > 3 ? 46 : 72, 'font-weight': 300, fill: col, 'font-family': 'PlexMono' }, n.toString(base).toUpperCase()) : null,
          s('text', { x: x + bw / 2, y: 172, 'text-anchor': 'middle', 'font-size': 10, fill: C.ink3 }, `counter${i}`));
      }
      divG.innerHTML = '';
      if (div) {
        divG.append(s('rect', { x: 180, y: 206, width: 110, height: 60, fill: st.flashB > 0.5 ? C.accentSoft : '#fff', stroke: C.ink }),
          s('text', { x: 235, y: 232, 'text-anchor': 'middle', 'font-size': 12, fill: C.ink }, `Divider k=${div}`),
          s('text', { x: 235, y: 252, 'text-anchor': 'middle', 'font-size': 11, fill: C.ink3, 'font-family': 'PlexMono' }, `cnt = ${st.cnt}`),
          s('line', { x1: 290, y1: 236, x2: 318, y2: 236, stroke: C.ink2, 'marker-end': 'url(#cm)' }));
        for (let k = 0; k < 3; k++) {
          const i = 2 - k, x = 324 + k * 52, n = st.b[i];
          divG.append(s('rect', { x, y: 206, width: 44, height: 60, fill: zeroRed && n === 0 ? C.accent : C.ink }),
            s('text', { x: x + 22, y: 248, 'text-anchor': 'middle', 'font-size': 32, 'font-weight': 300, fill: '#fff', 'font-family': 'PlexMono' }, String(n)));
        }
        divG.append(s('text', { x: 324, y: 282, 'font-size': 10, fill: C.ink3 }, 'counterB2 … counterB0'));
      }
    }
    reset();
    return { tick, render, reset };
  },
});
