'use strict';
SIMS.push({
  id: 'garage', num: '12', group: 'Tinkercad', kanji: '車', nav: 'Умный гараж',
  title: 'Умный гараж: учёт мест и шлагбаум',
  short: 'Два PIR-датчика определяют направление движения, сервопривод поднимает шлагбаум, ЖКИ показывает свободные места.',
  desc: 'ЛР 12, вариант 1: потенциометр 250 кОм, резистор 230 Ом, PIR 1 (въезд) и PIR 2 (выезд). Порядок срабатывания датчиков определяет, въезжает машина или выезжает. Модель выполняет код скетча буквально, вместе с его задержками delay(), поэтому видно и работу системы, и её слабые места.',
  tags: { 'Входы': 'D8 — PIR 1 (въезд), D9 — PIR 2 (выезд)', 'Выходы': 'D3 — сервопривод шлагбаума, ЖКИ RS=1, E=2, D4–D7 = 4, 5, 6, 7' },
  tickMs: 100,
  code: ['labs/lab12_smart_garage/lab12_smart_garage.ino'],
  doc: `<h3>Алгоритм скетча</h3>
<ul><li>Сработал PIR 1 и флаг x = 0: если есть места — x = 1, и если машина не выезжает (y = 0), шлагбаум открывается (<code>servo.write(0)</code>), мест становится на одно меньше. Если мест нет — 3 секунды на экране «Sorry no Space Available».</li>
<li>Сработал PIR 2 и y = 0: y = 1, и если машина не въезжает (x = 0), шлагбаум открывается, мест становится больше.</li>
<li>Когда сработали оба датчика (x = 1 и y = 1), через 1 с шлагбаум закрывается (<code>servo.write(100)</code>), флаги сбрасываются.</li></ul>
<h3>Слабые места</h3>
<ul><li>Счётчик ведётся только по последовательности датчиков. Если машина остаётся в зоне датчика дольше секунды после закрытия шлагбаума, датчик срабатывает повторно и счётчик сбивается. Попробуйте уменьшить скорость машин.</li>
<li>Пока на экране сообщение «нет мест», <code>delay(3000)</code> блокирует программу: выезжающую машину скетч не замечает до конца задержки.</li>
<li>ЖКИ подключён к выводам 1 и 2, а вывод D1 — это TX аппаратного UART: монитор порта использовать нельзя, а загрузка скетча может мешать дисплею.</li></ul>`,
  build(api) {
    const P1 = 220, GATE = 285, P2 = 350, LOT = 430, TOTAL = 6;
    let st, rate = 0.015, park = 300, speed = 5;
    const scene = s('svg', { viewBox: '0 0 760 260', class: 'scene' });
    const arm = s('line', { x1: GATE, y1: 150, stroke: C.accent, 'stroke-width': 4, 'stroke-linecap': 'round' });
    const pir1 = s('circle', { cx: P1, cy: 112, r: 7, fill: '#fff', stroke: C.ink }), pir2 = s('circle', { cx: P2, cy: 112, r: 7, fill: '#fff', stroke: C.ink });
    const cars = s('g'), spots = s('g');
    scene.append(s('rect', { x: 0, y: 0, width: 760, height: 260, fill: '#fff' }),
      s('line', { x1: 0, y1: 130, x2: LOT, y2: 130, stroke: C.ink }), s('line', { x1: 0, y1: 190, x2: LOT, y2: 190, stroke: C.ink }),
      s('rect', { x: LOT, y: 20, width: 310, height: 220, fill: 'none', stroke: C.ink }),
      s('rect', { x: P1 - 15, y: 130, width: 30, height: 60, fill: 'rgba(0,0,0,.025)' }), s('rect', { x: P2 - 15, y: 130, width: 30, height: 60, fill: 'rgba(0,0,0,.025)' }),
      pir1, pir2, s('text', { x: P1, y: 100, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'PIR 1'), s('text', { x: P2, y: 100, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'PIR 2'),
      s('rect', { x: GATE - 6, y: 144, width: 12, height: 12, fill: C.ink }), arm, spots, cars,
      s('text', { x: 20, y: 120, 'font-size': 10.5, fill: C.ink3 }, 'въезд →'), s('text', { x: LOT + 10, y: 36, 'font-size': 10.5, fill: C.ink3 }, 'стоянка, 6 мест'));
    const lcd = ui.lcd();
    const r = { space: ui.read('Свободно по счётчику', '', { big: true }), real: ui.read('Свободно на самом деле', ''), inn: ui.read('Въехало', ''), out: ui.read('Выехало', ''),
      ref: ui.read('Не дождались', ''), cyc: ui.read('Циклов шлагбаума', ''), x: ui.read('Флаг x', ''), y: ui.read('Флаг y', '') };
    const chart = api.chart({ height: 180, series: [{ label: 'Занято на самом деле', color: C.ink, width: 1.5, step: true }, { label: 'Занято по счётчику', color: C.accent, width: 1.3, step: true, dash: [5, 3] }], xFormat: (x) => fmt(x, 0) + ' с', xSpan: 300, cap: 4000, yMin: 0, yMax: 7 });
    const log = ui.log(60);
    api.add(
      ui.panel('Въезд в гараж', 8, scene),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Дисплей'), lcd, h('div', { class: 'hr' }), ui.reads(r.space, r.real, r.inn, r.out, r.ref, r.cyc, r.x, r.y)),
      ui.panel('Занятые места', 8, chart.el),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Поток машин'), h('div', { class: 'ctl' },
        ui.slider('Прибытие машин', { min: 0, max: 0.05, step: 0.0025, value: rate, format: (v) => fmt(v * 600, 1), unit: 'в минуту', onInput: (v) => { rate = v; } }),
        ui.slider('Время стоянки', { min: 50, max: 900, step: 10, value: park, format: (v) => fmt(v / 10, 0), unit: 'с', onInput: (v) => { park = v; } }),
        ui.slider('Скорость машин', { min: 1, max: 8, step: 0.5, value: speed, unit: 'пикс/шаг', onInput: (v) => { speed = v; } }),
        ui.btn('Машина на въезде', () => arrive())), h('div', { class: 'hr' }), log),
    );
    function reset() {
      st = { t: 0, x: 0, y: 0, space: TOTAL, servo: 100, block: 0, closeIn: 0, sorry: 0, cars: [], spots: Array(TOTAL).fill(null), inn: 0, out: 0, ref: 0, cyc: 0, rng: Rng(17), id: 0 };
      chart.clear(); log.clear();
      lcd.clear(); lcd.line(0, ' Car Parking '); lcd.line(1, ' System '); lcd.flush();
      st.block = 20;
    }
    function arrive() { st.cars.push({ id: ++st.id, x: -30, dir: 1, state: 'in', wait: 0, spot: -1 }); }
    const inZone = (c, p) => Math.abs(c.x - p) < 15;
    const gateOpen = () => st.servo === 0;
    function tick() {
      const rr = st.rng;
      st.t++;
      if (rr() < rate) arrive();
      // движение машин
      const busy = st.cars.some((c) => c.x > P1 - 25 && c.x < P2 + 25 && (c.state === 'in' || c.state === 'out'));
      for (const c of st.cars) {
        if (c.state === 'parked') { if (--c.left <= 0) { c.state = 'out'; c.x = LOT + 10; c.dir = -1; st.spots[c.spot] = null; } continue; }
        const next = c.x + c.dir * speed;
        const ahead = st.cars.find((o) => o !== c && o.dir === c.dir && o.state === c.state && (o.x - c.x) * c.dir > 0 && (o.x - c.x) * c.dir < 50);
        if (ahead) continue;
        if (c.dir === 1 && c.x <= P1 - 25 && next > P1 - 25 && busy) continue;           // ждём, пока проезд свободен
        if (c.dir === -1 && c.x >= P2 + 25 && next < P2 + 25 && busy) continue;
        // перед закрытым шлагбаумом машина останавливается в зоне своего датчика
        if (!gateOpen()) {
          if (c.dir === 1 && c.x <= P1 + 8 && next > P1 + 8) { c.wait++; if (c.wait > 150) { c.state = 'gone'; st.ref++; log.add(fmt(st.t / 10, 0) + ' с', `Машина ${c.id} уехала: мест нет`, true); } continue; }
          if (c.dir === -1 && c.x >= P2 - 8 && next < P2 - 8) continue;
        }
        c.x = next;
        if (c.dir === 1 && c.x >= LOT + 20) {
          const free = st.spots.indexOf(null);
          if (free < 0) { c.state = 'gone'; log.add(fmt(st.t / 10, 0) + ' с', `Машина ${c.id}: внутри нет свободного места`, true); continue; }
          st.spots[free] = c.id; c.spot = free; c.state = 'parked'; c.left = Math.round(park * (0.5 + rr())); st.inn++;
        }
        if (c.dir === -1 && c.x < -40) { c.state = 'gone'; st.out++; }
      }
      st.cars = st.cars.filter((c) => c.state !== 'gone');
      // скетч
      const ir1 = st.cars.some((c) => (c.state === 'in' || c.state === 'out') && inZone(c, P1)), ir2 = st.cars.some((c) => (c.state === 'in' || c.state === 'out') && inZone(c, P2));
      st.ir1 = ir1; st.ir2 = ir2;
      if (st.block > 0) { st.block--; if (st.block === 0 && st.closeIn) { st.servo = 100; st.x = 0; st.y = 0; st.closeIn = 0; } }
      else {
        if (ir1 && st.x === 0) {
          if (st.space > 0) { st.x = 1; if (st.y === 0) { st.servo = 0; st.space--; st.cyc++; } }
          else { lcd.clear(); lcd.line(0, ' Sorry no Space '); lcd.line(1, ' Available '); st.block = 30; st.sorry = 30; }
        }
        if (st.block === 0 && ir2 && st.y === 0) { st.y = 1; if (st.x === 0) { st.servo = 0; st.space++; st.cyc++; } }
        if (st.block === 0 && st.x === 1 && st.y === 1) { st.block = 10; st.closeIn = 1; }
        if (st.block === 0 || st.closeIn) { lcd.clear(); lcd.setCursor(0, 0); lcd.print('Total Space: ' + TOTAL); lcd.setCursor(0, 1); lcd.print('Have Space: ' + st.space); }
      }
      const real = st.spots.filter((x) => x == null).length;
      if (st.space !== real && !st.mismatch) { st.mismatch = true; log.add(fmt(st.t / 10, 0) + ' с', `Счётчик разошёлся с реальностью: ${st.space} вместо ${real}`, true); }
      if (st.space === real) st.mismatch = false;
      chart.push(st.t / 10, [TOTAL - real, TOTAL - st.space]);
    }
    function render() {
      api.clock(`t = ${fmt(st.t / 10, 0)} с`);
      lcd.flush();
      const real = st.spots.filter((x) => x == null).length;
      r.space.set(String(st.space), st.space !== real); r.real.set(String(real)); r.inn.set(String(st.inn)); r.out.set(String(st.out)); r.ref.set(String(st.ref), st.ref > 0); r.cyc.set(String(st.cyc));
      r.x.set(String(st.x)); r.y.set(String(st.y));
      pir1.setAttribute('fill', st.ir1 ? C.accent : '#fff'); pir2.setAttribute('fill', st.ir2 ? C.accent : '#fff');
      const a = (st.servo === 0 ? 80 : 0) * Math.PI / 180;
      arm.setAttribute('x2', GATE + 0); arm.setAttribute('y2', 150);
      arm.setAttribute('x2', GATE + 58 * Math.cos(-a)); arm.setAttribute('y2', 150 + 58 * Math.sin(-a));
      spots.innerHTML = ''; cars.innerHTML = '';
      st.spots.forEach((id, i) => {
        const x = LOT + 30 + (i % 3) * 95, y = 50 + Math.floor(i / 3) * 100;
        spots.append(s('rect', { x, y, width: 70, height: 60, fill: 'none', stroke: C.line, 'stroke-dasharray': '4 3' }), s('text', { x: x + 35, y: y + 76, 'text-anchor': 'middle', 'font-size': 10, fill: C.ink3 }, 'P' + (i + 1)));
        if (id != null) cars.append(s('rect', { x: x + 12, y: y + 12, width: 46, height: 36, rx: 5, fill: C.ink2 }), s('text', { x: x + 35, y: y + 34, 'text-anchor': 'middle', 'font-size': 11, fill: '#fff', 'font-family': 'PlexMono' }, String(id)));
      });
      for (const c of st.cars) if (c.state !== 'parked') cars.append(s('rect', { x: c.x - 22, y: c.dir === 1 ? 140 : 162, width: 44, height: 22, rx: 5, fill: c.dir === 1 ? C.ink : C.ink3 }),
        s('text', { x: c.x, y: c.dir === 1 ? 155 : 177, 'text-anchor': 'middle', 'font-size': 10.5, fill: '#fff', 'font-family': 'PlexMono' }, String(c.id)));
    }
    reset();
    return { tick, render, reset };
  },
});
