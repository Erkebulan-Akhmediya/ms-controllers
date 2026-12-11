'use strict';
SIMS.push({
  id: 'garden', num: '10', group: 'Tinkercad', kanji: '庭', nav: 'Умный сад',
  title: 'Умный сад: полив по расписанию и температуре',
  short: 'Часы на Arduino, пять режимов меню на четырёх кнопках, насос и заслонка-сервопривод, освещение по фоторезистору.',
  desc: 'ЛР 10, вариант 1: резисторы 11, 11, 15, 15, 10, 10 кОм. Скетч ведёт часы, по кнопкам переключает режимы меню (часы, время включения и выключения полива, порог температуры), включает насос с заслонкой по расписанию или при жаре и зажигает свет в темноте.',
  tags: { 'Входы': 'кнопки A1 (←), A3 (→), A2 (↑), A4 (↓); A0 — TMP36; A5 — фоторезистор', 'Выходы': 'D2 — реле насоса, D3 — сервопривод заслонки, D10 — реле освещения, ЖКИ RS=12, E=11, D4–D7 = 7, 6, 5, 4' },
  tickMs: 1000, speed: 5, speeds: [1, 5, 20, 60, 300],
  code: ['labs/lab10_smart_garden/lab10_smart_garden.ino'],
  doc: `<h3>Меню (кнопки ← и → переключают режим M)</h3>
<table class="t"><tr><th>M</th><th>Экран</th><th>↑</th><th>↓</th></tr>
<tr><td>0</td><td>часы и температура, затем состояние света и полива</td><td>—</td><td>—</td></tr>
<tr><td>1</td><td>установка часов</td><td>час +1</td><td>минута +1</td></tr>
<tr><td>2</td><td>время включения полива</td><td>час +1</td><td>минута +1</td></tr>
<tr><td>3</td><td>время выключения полива</td><td>час +1</td><td>минута +1</td></tr>
<tr><td>4</td><td>порог температуры полива</td><td>+1 °C</td><td>−1 °C</td></tr></table>
<h3>Логика полива</h3>
<p>В момент h:m = время включения флаг расписания становится 1, в момент времени выключения — 0. Насос работает, если установлен флаг расписания <b>или</b> температура не ниже порога (по умолчанию 30 °C). При поливе сервопривод открывает заслонку на 90°. Свет включается, когда код АЦП фоторезистора меньше 900.</p>
<h3>Замечания к коду методических указаний</h3>
<ul><li>В режимах 2 и 3 минуты увеличиваются без ограничения (60, 61, …), а сравнение часов не учитывает AM/PM — полив с 7:00 сработает и утром, и вечером.</li>
<li>Кнопка ↓ в режимах 1–3 тоже увеличивает значение, уменьшить время нельзя.</li>
<li>Опрос кнопок идёт один раз в секунду (после <code>delay(1000)</code>), поэтому короткое нажатие может быть пропущено. В модели нажатие запоминается до следующего цикла.</li></ul>
<p>Переключатель «Исправить переполнение минут» добавляет перенос минут через 59, как в режиме часов.</p>`,
  build(api) {
    let st, T = 24, autoLight = true, light = 950, fix = true;
    const lcd = ui.lcd();
    const r = { time: ui.read('Время', '', { big: true }), temp: ui.read('Температура', '°C'), soil: ui.read('Влажность почвы', '%'), light: ui.read('Фоторезистор A5', ''),
      on: ui.read('Включение полива', ''), off: ui.read('Выключение', ''), thr: ui.read('Порог температуры', '°C'), mode: ui.read('Режим M', '') };
    const pump = ui.led('Насос D2'), lamp = ui.led('Свет D10'), servo = ui.led('Заслонка D3');
    const scene = s('svg', { viewBox: '0 0 420 240', class: 'scene' });
    const sky = s('circle', { cx: 360, cy: 46, r: 16, fill: 'none', stroke: C.ink3 });
    const drops = s('g'), glow = s('circle', { cx: 80, cy: 70, r: 50, fill: C.accent, opacity: 0 });
    const damper = s('line', { x1: 200, y1: 92, x2: 220, y2: 92, stroke: C.ink, 'stroke-width': 3 });
    const soilRect = s('rect', { x: 30, y: 196, width: 360, height: 30, fill: C.ink4 });
    scene.append(s('rect', { x: 0, y: 0, width: 420, height: 240, fill: '#fff' }), sky, glow, s('line', { x1: 80, y1: 70, x2: 80, y2: 196, stroke: C.ink }), s('circle', { cx: 80, cy: 66, r: 8, fill: '#fff', stroke: C.ink, id: 'lampc' }),
      s('path', { d: 'M150 92 H360', stroke: C.ink, 'stroke-width': 2, fill: 'none' }), s('rect', { x: 130, y: 82, width: 20, height: 22, fill: '#fff', stroke: C.ink }), damper, drops, soilRect,
      ...[0, 1, 2, 3, 4, 5].map((i) => s('path', { d: `M${180 + i * 34} 196 v-34 m0 12 q-12 -4 -14 -16 m14 10 q12 -4 14 -14`, fill: 'none', stroke: C.ink2, 'stroke-width': 1.5 })),
      s('text', { x: 140, y: 120, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'насос'), s('text', { x: 210, y: 82, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'заслонка'));
    const btn = (label, key) => h('button', { class: 'btn icon', style: 'font-size:15px', onclick: () => { st.press[key] = true; } }, label);
    const pad4 = h('div', { style: 'display:grid;grid-template-columns:repeat(3,32px);gap:6px;justify-content:start' },
      h('span'), btn('↑', 'u'), h('span'), btn('←', 'l'), btn('↓', 'd'), btn('→', 'r'));
    const chart = api.chart({ height: 200, series: [{ label: 'Влажность почвы, %', color: C.ink, width: 1.5 }, { label: 'Насос ×20', color: C.accent, width: 1.2, step: true }, { label: 'Температура, °C', color: C.ink4, width: 1.1 }],
      xFormat: (x) => hm(x / 60), xSpan: 3 * 3600, cap: 2000 });
    const lightSl = ui.slider('Освещённость (код АЦП)', { min: 0, max: 1023, value: light, onInput: (v) => { light = v; autoLight = false; lightSw.checked = false; } });
    const lightSw = ui.switch('Освещённость по времени суток', autoLight, (v) => { autoLight = v; });
    api.add(
      ui.panel('Сад', 6, scene),
      h('div', { class: 'panel s6' }, h('div', { class: 'ptitle' }, 'Дисплей и кнопки'), h('div', { class: 'row', style: 'gap:24px;align-items:center' }, lcd, pad4),
        h('div', { class: 'hr' }), h('div', { class: 'leds' }, pump, servo, lamp), h('div', { class: 'hr' }), ui.reads(r.time, r.temp, r.soil, r.light, r.on, r.off, r.thr, r.mode)),
      ui.panel('Полив', 8, chart.el),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Условия'), h('div', { class: 'ctl' },
        ui.slider('Температура воздуха (TMP36)', { min: -10, max: 45, value: T, unit: '°C', onInput: (v) => { T = v; } }),
        lightSw, lightSl,
        ui.btn('Задать полив 7:00–7:20 (через меню)', () => { Object.assign(st, { h_on: 7, m_on: 0, flag2: 7, h_off: 7, m_off: 20, flag3: 7 }); }),
        ui.switch('Исправить переполнение минут', fix, (v) => { fix = v; }))),
    );
    function reset() {
      st = { h: 6, m: 50, s: 0, flag: 6, mode: 0, pg: 0, h_on: 12, m_on: 0, flag2: 0, h_off: 12, m_off: 0, flag3: 0, state_wtr: 0, state_time: 0, temp_on: 30, soil: 45, press: {}, t: 6 * 3600 + 50 * 60, lamp: 0 };
      chart.clear();
    }
    const ampm = (f) => (f < 12 ? 'AM' : 'PM');
    function tick() {
      const p = st.press; st.press = {};
      st.s++;
      if (st.s === 60) { st.s = 0; st.m++; }
      if (st.m === 60) { st.m = 0; st.h++; st.flag++; }
      if (st.h === 13) st.h = 1;
      if (st.flag === 24) st.flag = 0;
      const adc = Math.floor((T + 50) * 1023 / 500), temp_out = Math.round((adc * 0.004882814 - 0.5) * 100);
      if (p.r) st.mode++;
      if (p.l) st.mode--;
      if (st.mode < 0) st.mode = 4;
      if (st.mode > 4) st.mode = 0;
      const lightV = autoLight ? (st.flag >= 6 && st.flag < 20 ? 980 : 300) : light;
      if (autoLight) lightSl.value = lightV;
      lcd.clear();
      const timeStr = (hh, mm, f) => `${hh}:${mm}${ampm(f)}`;
      if (st.mode === 0) {
        st.pg = (st.pg + 1) % 10;
        if (st.pg < 7) { lcd.setCursor(0, 0); lcd.print(`TIME|${st.h}:${st.m}:${st.s}${ampm(st.flag)}`); lcd.setCursor(0, 1); lcd.print(`TEMP|${temp_out}°C`); }
        else { lcd.setCursor(0, 0); lcd.print('Lighting ' + (lightV < 900 ? 'ON' : 'OFF')); lcd.setCursor(0, 1); lcd.print('Watering ' + (st.state_wtr ? 'ON' : 'OFF')); }
        lcd.setCursor(13, 1); lcd.print('M:' + st.mode);
      } else if (st.mode === 1) {
        lcd.setCursor(0, 0); lcd.print(`TIME|${st.h}:${st.m}:${st.s}${ampm(st.flag)}`); lcd.setCursor(0, 1); lcd.print('Set time'); lcd.setCursor(13, 1); lcd.print('M:1');
        if (p.u) { st.h++; st.flag = (st.flag + 1) % 24; if (st.h === 13) st.h = 1; }
        if (p.d) { st.s = 0; st.m++; if (fix && st.m >= 60) st.m = 0; }
      } else if (st.mode === 2 || st.mode === 3) {
        const on = st.mode === 2, hk = on ? 'h_on' : 'h_off', mk = on ? 'm_on' : 'm_off', fk = on ? 'flag2' : 'flag3';
        lcd.setCursor(0, 0); lcd.print(`TIME|${timeStr(st[hk], st[mk], st[fk])}`); lcd.setCursor(0, 1); lcd.print(on ? 'Set turn on' : 'Set turn off'); lcd.setCursor(13, 1); lcd.print('M:' + st.mode);
        if (p.u) { st[hk]++; st[fk] = (st[fk] + 1) % 24; if (st[hk] === 13) st[hk] = 1; }
        if (p.d) { st[mk]++; if (fix && st[mk] >= 60) st[mk] = 0; }
      } else {
        lcd.setCursor(0, 0); lcd.print(`TEMP|${st.temp_on}°C`); lcd.setCursor(0, 1); lcd.print('Set temp on'); lcd.setCursor(13, 1); lcd.print('M:4');
        if (p.u) st.temp_on++;
        if (p.d) st.temp_on--;
      }
      if (st.h === st.h_off && st.m === st.m_off) st.state_time = 0;
      else if (st.h === st.h_on && st.m === st.m_on) st.state_time = 1;
      const state_temp = temp_out >= st.temp_on ? 1 : 0;
      st.state_wtr = st.state_time || state_temp ? 1 : 0;
      st.lamp = lightV < 900; st.lightV = lightV; st.temp_out = temp_out;
      st.soil = clamp(st.soil - (0.0012 + 0.0001 * Math.max(0, T - 20)) + (st.state_wtr ? 0.02 : 0), 0, 100);
      st.t++;
      if (st.t % 20 === 0) chart.push(st.t, [st.soil, st.state_wtr * 20, T]);
    }
    function render() {
      api.clock(`${pad(st.flag)}:${pad(st.m)}:${pad(st.s)}`);
      lcd.flush();
      r.time.set(`${st.h}:${pad(st.m)} ${ampm(st.flag)}`); r.temp.set(String(st.temp_out ?? '—'), st.temp_out >= st.temp_on); r.soil.set(fmt(st.soil, 1), st.soil < 25);
      r.light.set(String(st.lightV ?? '—')); r.on.set(`${st.h_on}:${pad(st.m_on)}`); r.off.set(`${st.h_off}:${pad(st.m_off)}`); r.thr.set(String(st.temp_on)); r.mode.set(String(st.mode));
      pump.set(st.state_wtr); servo.set(st.state_wtr, st.state_wtr ? 'Заслонка D3: 90°' : 'Заслонка D3: 0°'); lamp.set(st.lamp);
      const night = st.lightV < 900;
      sky.setAttribute('fill', night ? C.ink : C.accentSoft); sky.setAttribute('stroke', night ? C.ink : C.accent);
      glow.setAttribute('opacity', st.lamp ? 0.16 : 0);
      scene.querySelector('#lampc').setAttribute('fill', st.lamp ? C.accent : '#fff');
      damper.setAttribute('x2', st.state_wtr ? 210 : 220); damper.setAttribute('y2', st.state_wtr ? 72 : 92);
      drops.innerHTML = '';
      if (st.state_wtr) for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) drops.append(s('line', { x1: 186 + i * 34, x2: 186 + i * 34, y1: 104 + k * 26 + (st.t * 7 % 26), y2: 112 + k * 26 + (st.t * 7 % 26), stroke: C.accent, 'stroke-width': 1.5 }));
      soilRect.setAttribute('fill', st.soil > 50 ? C.ink2 : st.soil > 25 ? C.ink3 : C.ink4);
    }
    reset();
    return { tick, render, reset };
  },
});
