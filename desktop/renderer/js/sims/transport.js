'use strict';
SIMS.push({
  id: 'transport', num: '02', group: 'Концепт-проекты', kanji: '道', nav: 'Умный транспорт',
  title: 'Умный городской транспорт: кольцевой маршрут',
  short: 'GNSS-трекеры, удержание интервала на остановках и приоритет на светофорах против «сбивания» автобусов в пачки.',
  desc: 'ЛР 2, концепт-проект «умный город». Автобусы на кольцевом маршруте без управления постепенно сбиваются в пачки: опаздывающий собирает больше пассажиров и опаздывает сильнее. Система по данным GNSS выравнивает интервалы и запрашивает приоритет на перекрёстках.',
  tags: { 'Датчики': 'GNSS-трекеры, счётчики пассажиров в дверях, детекторы на перекрёстках', 'Исполнительные устройства': 'табло остановок, команды водителю (удержание), контроллеры светофоров (TSP)' },
  tickMs: 120,
  doc: `<h3>Модель</h3>
<p>Кольцевой маршрут из 10 остановок и 4 регулируемых перекрёстков, полный круг около 33 минут без задержек. Пассажиры приходят на остановки случайно (поток Пуассона); время стоянки автобуса — 20 с плюс 3 с на каждого входящего, вместимость автобуса — 80 человек.</p>
<h3>Функции системы</h3>
<ul><li><b>Удержание по интервалу.</b> Диспетчерская по GNSS знает расстояние до впереди идущего автобуса. Если интервал меньше 80 % планового, водитель получает команду постоять на остановке (не более 60 с).</li>
<li><b>Приоритет на светофорах (TSP).</b> При подъезде автобуса контроллер перекрёстка продлевает зелёный или досрочно включает его, задержка на красном сокращается до 10 с.</li>
<li><b>Табло остановок</b> показывают время прибытия ближайшего автобуса по его текущему положению.</li></ul>
<h3>Показатели</h3>
<p>Среднее время ожидания пассажира (по формуле Литтла), коэффициент вариации интервалов (0 — идеально ровные интервалы, больше 0,5 — автобусы идут пачками) и максимальная заполненность автобуса.</p>`,
  build(api) {
    const LEN = 100, STOPS = 10, LIGHTS = [5, 27, 55, 78], SPEED = 0.5, CAPA = 80;
    let st, nBus = 6, lam = 0.35, hold = true, tsp = true;
    const r = { wait: ui.read('Среднее ожидание', 'мин', { big: true }), cv: ui.read('Неравномерность интервалов', 'CV'), load: ui.read('Макс. заполненность', '%'),
      board: ui.read('Перевезено', 'пасс.'), waiting: ui.read('Ждут на остановках', 'чел'), hold: ui.read('Удержаний', '') };
    const scene = s('svg', { viewBox: '0 0 640 340', class: 'scene' });
    const CX = 320, CY = 170, RX = 250, RY = 125;
    const pos = (p) => { const a = (p / LEN) * 2 * Math.PI - Math.PI / 2; return [CX + RX * Math.cos(a), CY + RY * Math.sin(a)]; };
    const dyn = s('g');
    scene.append(s('rect', { x: 0, y: 0, width: 640, height: 340, fill: '#fff' }), s('ellipse', { cx: CX, cy: CY, rx: RX, ry: RY, fill: 'none', stroke: C.ink4, 'stroke-width': 6 }),
      s('ellipse', { cx: CX, cy: CY, rx: RX, ry: RY, fill: 'none', stroke: '#fff', 'stroke-width': 1, 'stroke-dasharray': '6 6' }));
    for (const l of LIGHTS) { const [x, y] = pos(l); scene.append(s('rect', { x: x - 5, y: y - 5, width: 10, height: 10, fill: '#fff', stroke: C.ink, id: 'tl' + l })); }
    scene.append(dyn);
    const boardSel = ui.seg([...Array(STOPS)].map((_, i) => [i, String(i + 1)]), 0, () => render(), true);
    const boardBox = h('div', { class: 'mono', style: 'font-size:15px;margin-top:12px;line-height:1.8' });
    const chart = api.chart({ height: 200, series: [{ label: 'Ожидают на остановках', color: C.ink, width: 1.5 }, { label: 'Неравномерность интервалов ×100', color: C.accent, width: 1.3 }], xFormat: (x) => hm(x / 6 + 360), xSpan: 900, cap: 1000 });
    const busSl = ui.slider('Автобусов на маршруте', { min: 3, max: 10, value: nBus, onInput: (v) => { nBus = v; reset(); } });
    api.add(
      ui.panel('Маршрут · кружки — автобусы, цифры — пассажиры в салоне', 8, scene),
      ui.panel('Показатели', 4, ui.reads(r.wait, r.cv, r.load, r.board, r.waiting, r.hold),
        h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Табло остановки'), boardSel, boardBox),
      ui.panel('Динамика', 8, chart.el),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Управление'), h('div', { class: 'ctl' },
        ui.switch('Удержание по интервалу (GNSS)', hold, (v) => { hold = v; }),
        ui.switch('Приоритет на светофорах (TSP)', tsp, (v) => { tsp = v; }),
        busSl, ui.slider('Поток пассажиров на остановку', { min: 0.1, max: 0.8, step: 0.05, value: lam, unit: 'чел/10 с', onInput: (v) => { lam = v; } }),
        ui.btn('Сбить интервалы (авария на линии)', () => { st.buses[0].delay = 40; }))),
    );
    function reset() {
      st = { t: 0, rng: Rng(3), wait: Array(STOPS).fill(0), paxTicks: 0, boarded: 0, maxLoad: 0, holds: 0, cvs: [] };
      st.buses = [...Array(nBus)].map((_, i) => ({ p: (LEN / nBus) * i + 0.01, load: 10, dwell: 0, held: 0, delay: 0, stopAt: -1, id: 12 + i }));
      chart.clear();
    }
    const lightGreen = (l, t) => ((t + l * 3) % 18) < 9;
    function gap(b) { let best = LEN; for (const o of st.buses) if (o !== b) { const d = (o.p - b.p + LEN) % LEN; if (d > 0 && d < best) best = d; } return best; }
    function tick() {
      const t = st.t, rr = st.rng;
      for (let i = 0; i < STOPS; i++) st.wait[i] += rr.poisson(lam);
      for (const b of st.buses) {
        if (b.delay > 0) { b.delay--; continue; }
        if (b.dwell > 0) { b.dwell--; continue; }
        if (b.stopAt >= 0) {
          if (hold && b.held < 6 && gap(b) < 0.8 * LEN / nBus) { b.held++; st.holds += b.held === 1; continue; }
          b.stopAt = -1; b.held = 0; b.p = (b.p + SPEED) % LEN; continue;
        }
        const np = b.p + SPEED;
        const crosses = (x) => (b.p < x && x <= np) || (b.p < x + LEN && x + LEN <= np);
        const light = LIGHTS.find(crosses);
        if (light != null && !lightGreen(light, t) && !(tsp && rr() < 0.5)) continue;
        let sIdx = -1;
        for (let i = 0; i < STOPS; i++) if (crosses(i * LEN / STOPS)) sIdx = i;
        b.p = np % LEN;
        if (sIdx >= 0) {
          b.p = sIdx * LEN / STOPS;
          const off = Math.round(b.load * 0.3); b.load -= off;
          const on = Math.min(st.wait[sIdx], CAPA - b.load); st.wait[sIdx] -= on; b.load += on; st.boarded += on;
          st.maxLoad = Math.max(st.maxLoad, b.load);
          b.dwell = 2 + Math.round(on * 0.3); b.stopAt = sIdx;
        }
      }
      const waiting = st.wait.reduce((a, x) => a + x, 0);
      st.paxTicks += waiting;
      const ps = st.buses.map((b) => b.p).sort((a, b) => a - b), hs = ps.map((p, i) => ((ps[(i + 1) % ps.length] - p) + LEN) % LEN || LEN);
      const mean = LEN / nBus, cv = Math.sqrt(hs.reduce((a, x) => a + (x - mean) ** 2, 0) / hs.length) / mean;
      st.cv = cv; st.cvs.push(cv); if (st.cvs.length > 360) st.cvs.shift();
      chart.push(t, [waiting, cv * 100]);
      st.t++;
    }
    function render() {
      api.clock(hm(st.t / 6 + 360));
      const waiting = st.wait.reduce((a, x) => a + x, 0);
      r.wait.set(fmt(st.boarded ? st.paxTicks / st.boarded / 6 : 0, 1));
      const cvAvg = st.cvs.length ? st.cvs.reduce((a, x) => a + x, 0) / st.cvs.length : 0;
      r.cv.set(fmt(cvAvg, 2), cvAvg > 0.5); r.load.set(fmt(100 * st.maxLoad / CAPA, 0), st.maxLoad >= CAPA); r.board.set(String(st.boarded)); r.waiting.set(String(waiting)); r.hold.set(String(st.holds));
      dyn.innerHTML = '';
      for (let i = 0; i < STOPS; i++) {
        const [x, y] = pos(i * LEN / STOPS), sel = +boardSel.value === i;
        const dx = (x - CX) / RX, dy = (y - CY) / RY;
        dyn.append(s('line', { x1: x, y1: y, x2: x + dx * 18, y2: y + dy * 18, stroke: sel ? C.accent : C.ink2 }),
          s('text', { x: x + dx * 32, y: y + dy * 30 + 4, 'text-anchor': 'middle', 'font-size': 11, fill: sel ? C.accent : C.ink2, 'font-family': 'PlexMono' }, `${i + 1}·${st.wait[i]}`));
      }
      for (const l of LIGHTS) { const el = scene.querySelector('#tl' + l); el.setAttribute('fill', lightGreen(l, st.t) ? '#fff' : C.ink); }
      for (const b of st.buses) {
        const [x, y] = pos(b.p), held = b.held > 0;
        dyn.append(s('circle', { cx: x, cy: y, r: 13, fill: held ? '#fff' : b.delay ? C.ink3 : C.accent, stroke: C.accent, 'stroke-width': held ? 2 : 0 }),
          s('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 10.5, fill: held ? C.accent : '#fff', 'font-family': 'PlexMono' }, String(b.load)));
      }
      dyn.append(s('text', { x: CX, y: CY - 6, 'text-anchor': 'middle', 'font-size': 13, fill: C.ink2 }, `${nBus} автобусов · ${hold ? 'удержание вкл.' : 'без удержания'}`),
        s('text', { x: CX, y: CY + 14, 'text-anchor': 'middle', 'font-size': 12, fill: C.ink3 }, tsp ? 'светофоры с приоритетом' : 'светофоры без приоритета'),
        s('text', { x: CX, y: CY + 40, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, '■ — красный сигнал перекрёстка, ○ — автобус удерживается'));
      // табло выбранной остановки
      const sp = +boardSel.value * LEN / STOPS;
      const etas = st.buses.map((b) => ({ b, d: (sp - b.p + LEN) % LEN })).sort((a, b) => a.d - b.d).slice(0, 2);
      boardBox.innerHTML = '';
      boardBox.append(h('div', { class: 'muted', style: 'font-size:12px;font-family:var(--sans)' }, `Остановка ${+boardSel.value + 1}, ждут ${st.wait[+boardSel.value]} чел.`),
        ...etas.map(({ b, d }) => h('div', null, `Автобус ${b.id}  ${d < 0.6 ? 'прибывает' : 'через ' + Math.max(1, Math.round(d / SPEED / 6)) + ' мин'}  ·  ${b.load}/${CAPA}`)));
    }
    reset();
    return { tick, render, reset };
  },
});
