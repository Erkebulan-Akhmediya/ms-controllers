'use strict';
SIMS.push({
  id: 'smarthome', num: '09', group: 'Tinkercad', kanji: '家', nav: 'Умный дом',
  title: 'Умный дом: температура, вентиляция, свет',
  short: 'TMP36 на A0, вентилятор на D6 включается выше 25 °C, яркость люстры задаётся потенциометром 250 кОм.',
  desc: 'ЛР 9, вариант 1: потенциометр 250 кОм, красная лампа, резистор 220 Ом. Скетч выводит температуру на ЖКИ, включает вентиляцию при t > 25 °C и регулирует яркость люстры ШИМ-сигналом. Модель позволяет сравнить код из методички с исправленным.',
  tags: { 'Входы': 'A0 — TMP36, A1 — потенциометр 250 кОм', 'Выходы': 'D13 — лампа, D6 — двигатель вентилятора, ЖКИ RS=12, E=11, D4–D7 = 5, 4, 3, 2' },
  tickMs: 200,
  code: ['labs/lab09_smart_home/lab09_smart_home.ino'],
  doc: `<h3>Алгоритм</h3>
<ul><li>Температура: <code>t = 0,488 · analogRead(A0) − 49,76</code> (результат записывается в int, дробная часть отбрасывается).</li>
<li>Яркость: <code>map(analogRead(A1), 0, 1023, 0, 255)</code> → <code>analogWrite(13, l)</code>.</li>
<li>Вентиляция: при t ≤ 25 °C выключена, иначе включена (D6), состояние выводится во второй строке ЖКИ.</li></ul>
<h3>Замечания к коду методических указаний</h3>
<ul><li>Температура печатается в позицию 7 первой строки, но сразу после этого <code>lcd.clear()</code> стирает экран и печатает только подписи — число на дисплее не видно. Исправление: печатать t после очистки.</li>
<li>Вывод 13 на Arduino Uno не поддерживает ШИМ: <code>analogWrite(13, l)</code> работает как <code>digitalWrite</code> (лампа горит полностью при l ≥ 128 и гаснет при меньших значениях). Для плавной регулировки лампу нужно подключить к выводу с ШИМ (3, 5, 6, 9, 10, 11).</li></ul>
<p>В модели помещение нагревается солнцем днём, вентилятор охлаждает его притоком наружного воздуха — видно, как вентиляция включается и выключается около порога 25 °C.</p>`,
  build(api) {
    let st, pot = 600, orig = false, pwmFix = true, auto = true, manualT = 24;
    const lcd = ui.lcd();
    const r = { t: ui.read('Температура (скетч)', '°C', { big: true }), adc: ui.read('Код АЦП A0', ''), pwm: ui.read('ШИМ лампы', '/255'), bright: ui.read('Яркость', '%'), fan: ui.read('Вентиляция', ''), out: ui.read('На улице', '°C') };
    const scene = s('svg', { viewBox: '0 0 420 300', class: 'scene' });
    const glow = s('circle', { cx: 210, cy: 92, r: 70, fill: C.accent });
    const lamp = s('circle', { cx: 210, cy: 78, r: 12, fill: '#fff', stroke: C.ink });
    const fan = s('g', { transform: 'translate(300 160)' }, [0, 1, 2].map((i) => s('ellipse', { cx: 0, cy: -14, rx: 5, ry: 13, fill: C.ink, transform: `rotate(${i * 120})` })));
    const tText = s('text', { x: 100, y: 200, 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 300, fill: C.ink, 'font-family': 'PlexMono' });
    scene.append(s('rect', { x: 0, y: 0, width: 420, height: 300, fill: '#fff' }), s('path', { d: 'M40 110 L210 20 L380 110', fill: 'none', stroke: C.ink, 'stroke-width': 1.5 }),
      s('rect', { x: 60, y: 110, width: 300, height: 170, fill: 'none', stroke: C.ink, 'stroke-width': 1.5 }), glow, s('line', { x1: 210, y1: 110, x2: 210, y2: 66, stroke: C.ink }),
      s('line', { x1: 210, y1: 30, x2: 210, y2: 66, stroke: C.ink }), lamp,
      s('circle', { cx: 300, cy: 160, r: 26, fill: '#fff', stroke: C.ink }), fan, s('text', { x: 300, y: 204, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'вентилятор D6'),
      tText, s('text', { x: 100, y: 220, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'TMP36'), s('text', { x: 210, y: 140, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'люстра'));
    let ang = 0;
    const tSl = ui.slider('Температура в комнате (ручной режим)', { min: 10, max: 40, value: manualT, unit: '°C', onInput: (v) => { manualT = v; auto = false; autoSw.checked = false; st.T = v; } });
    const autoSw = ui.switch('Автосценарий: солнечный день', auto, (v) => { auto = v; });
    const chart = api.chart({ height: 200, series: [{ label: 'Температура, °C', color: C.ink, width: 1.5 }, { label: 'Вентилятор ×10', color: C.accent, width: 1.2, step: true }, { label: 'На улице', color: C.ink4, width: 1.1 }],
      xFormat: (x) => hm(x), xSpan: 720, cap: 900, hlines: [{ y: 25, label: 'порог 25 °C', color: C.accent }] });
    api.add(
      ui.panel('Дом', 6, scene),
      h('div', { class: 'panel s6' }, h('div', { class: 'ptitle' }, 'Дисплей и показания'), lcd, h('div', { class: 'hr' }), ui.reads(r.t, r.adc, r.pwm, r.bright, r.fan, r.out)),
      ui.panel('Температура и вентиляция', 8, chart.el),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Управление'), h('div', { class: 'ctl' },
        ui.slider('Потенциометр 250 кОм (яркость)', { min: 0, max: 1023, value: pot, onInput: (v) => { pot = v; } }),
        autoSw, tSl,
        ui.switch('Код из методички (без исправлений)', orig, (v) => { orig = v; }),
        ui.switch('Лампа на D9 с ШИМ (исправление)', pwmFix, (v) => { pwmFix = v; }))),
    );
    function reset() { st = { t: 6 * 60, T: 22, tout: 14, fan: 0, rng: Rng(12) }; chart.clear(); }
    function tick() {
      const hour = (st.t / 60) % 24;
      st.tout = 20 + 9 * Math.sin((hour - 9) / 24 * 2 * Math.PI);
      if (auto) {
        const sun = hour > 7 && hour < 19 ? 0.06 * Math.sin((hour - 7) / 12 * Math.PI) : 0;
        st.T += 0.01 * (st.tout - st.T) + sun - (st.fan ? 0.05 * Math.max(0, st.T - st.tout + 2) : 0);
        tSl.value = Math.round(st.T);
      }
      const adc = Math.floor((st.T + 50) * 1023 / 500);
      const t = Math.trunc(0.488 * adc - 49.76);
      st.fan = t > 25 ? 1 : 0; st.adc = adc; st.ts = t;
      chart.push(st.t, [st.T, st.fan * 10, st.tout]);
      st.t++;
    }
    function render() {
      api.clock(hm(st.t));
      const t = st.ts, l = ard.map(pot, 0, 1023, 0, 255);
      const bright = pwmFix ? l / 255 : (l >= 128 ? 1 : 0);
      lcd.clear(); lcd.setCursor(0, 0); lcd.print('Temp = ');
      if (!orig) lcd.print(String(t));
      lcd.setCursor(10, 0); lcd.print('°C'); lcd.setCursor(0, 1); lcd.print('Ventilation'); lcd.setCursor(12, 1); lcd.print(st.fan ? 'ON' : 'OFF'); lcd.flush();
      r.t.set(String(t), t > 25); r.adc.set(String(st.adc)); r.pwm.set(String(l)); r.bright.set(fmt(bright * 100, 0)); r.fan.set(st.fan ? 'вкл' : 'выкл', st.fan); r.out.set(fmt(st.tout));
      glow.setAttribute('opacity', (bright * 0.22).toFixed(2)); glow.setAttribute('r', 40 + bright * 40);
      lamp.setAttribute('fill', bright > 0.02 ? C.accent : '#fff');
      tText.textContent = (orig ? '··' : t) + '°';
    }
    reset();
    return { tick, render, reset, idle: (dt) => { if (st.fan) { ang = (ang + dt * 0.6) % 360; fan.setAttribute('transform', `translate(300 160) rotate(${ang})`); } } };
  },
});
