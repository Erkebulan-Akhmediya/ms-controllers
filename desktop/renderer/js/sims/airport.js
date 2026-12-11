'use strict';
SIMS.push({
  id: 'airport', num: '01', group: 'Концепт-проекты', kanji: '空', nav: 'Умный аэропорт',
  title: 'Умный аэропорт: зона досмотра',
  short: 'Расписание вылетов, 3D-счётчики очереди и прогноз пассажиропотока открывают и закрывают линии досмотра.',
  desc: 'ЛР 1, концепт-проект «умная планета». Пассажиры приходят на досмотр волнами перед каждым вылетом. Контроллер видит очередь по 3D-счётчикам людей, знает расписание и заранее вызывает персонал на дополнительные линии.',
  tags: { 'Датчики': '3D ToF-счётчики людей, камеры очереди, RFID-считыватели багажа', 'Исполнительные устройства': 'табло ожидания, линии досмотра (вызов персонала), сортировка багажа' },
  tickMs: 250,
  doc: `<h3>Что моделируется</h3>
<p>Зона предполётного досмотра международного аэропорта с восемью линиями. В расписании — около 40 вылетов с 06:00 до 23:00, на каждый рейс 120–220 пассажиров. Пассажиры приходят на досмотр в среднем за 95 минут до вылета, одна линия пропускает около 2,2 человека в минуту.</p>
<h3>Алгоритм «умного» режима</h3>
<ul><li>3D-счётчики над проходами дают длину очереди, по ней рассчитывается ожидаемое время ожидания, которое показывается на табло.</li>
<li>По расписанию вылетов строится прогноз потока на 30 минут вперёд.</li>
<li>Требуемое число линий = (очередь / целевое ожидание + прогноз потока) / производительность линии.</li>
<li>Новая линия начинает работать через 5 минут после вызова персонала; лишняя линия закрывается, только если она не нужна 10 минут подряд.</li></ul>
<h3>Показатели</h3>
<p>Среднее и максимальное ожидание, доля пассажиров, прошедших досмотр быстрее 10 минут (уровень обслуживания), и затраты в линие-часах. Сравните с фиксированным режимом, где весь день работает одинаковое число линий.</p>
<p>Багаж маркируется UHF RFID-бирками (IATA RP1740c): доля успешного считывания 99,5 % против ~95 % для штрихкодов, поэтому ручная обработка требуется в 10 раз реже.</p>`,
  build(api) {
    const MU = 2.2, MAXL = 8, START = 6 * 60 + 30;
    const CITIES = ['Астана', 'Шымкент', 'Актау', 'Атырау', 'Стамбул', 'Дубай', 'Ташкент', 'Бишкек', 'Москва', 'Сеул', 'Анталья', 'Тбилиси', 'Караганда', 'Усть-Каменогорск', 'Франкфурт', 'Пекин'];
    let st, mode = 'smart', fixedN = 4, target = 10;
    function mkFlights() {
      const r = Rng(11), f = [];
      for (let t = 6 * 60; t < 23 * 60; t += r.int(18, 36)) f.push({ t, no: 'Рейс ' + r.int(100, 999), city: r.pick(CITIES), pax: r.int(120, 220) });
      return f;
    }
    const flights = mkFlights();
    // интенсивность прихода пассажиров (чел/мин) по минутам суток
    const rate = new Float64Array(1440 + 240);
    for (const f of flights) for (let k = 40; k <= 180; k++) { const z = (k - 95) / 25; rate[f.t - k] += f.pax * Math.exp(-z * z / 2) / (25 * Math.sqrt(2 * Math.PI)); }

    const scene = s('svg', { viewBox: '0 0 640 300', class: 'scene' });
    const lanesG = s('g'), queueG = s('g'), boardT = s('text', { x: 320, y: 30, 'text-anchor': 'middle', 'font-size': 15, fill: C.ink }, '');
    scene.append(s('rect', { x: 0, y: 0, width: 640, height: 300, fill: '#fff' }), boardT,
      s('text', { x: 320, y: 48, 'text-anchor': 'middle', 'font-size': 11, fill: C.ink3 }, 'табло над входом в зону досмотра'),
      s('rect', { x: 40, y: 64, width: 560, height: 120, fill: C.paper || '#fafaf8', stroke: C.line }),
      s('text', { x: 46, y: 78, 'font-size': 10.5, fill: C.ink3 }, 'очередь (3D-счётчики)'), queueG, lanesG,
      s('text', { x: 320, y: 290, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'линии досмотра 1–8 · стерильная зона ниже'));
    const r = { wait: ui.read('Ожидание сейчас', 'мин', { big: true }), q: ui.read('В очереди', 'чел'), lanes: ui.read('Открыто линий', ''), avg: ui.read('Среднее ожидание', 'мин'),
      max: ui.read('Максимум', 'мин'), sla: ui.read('Быстрее 10 мин', '%'), served: ui.read('Прошли досмотр', 'чел'), cost: ui.read('Линие-часы', 'ч'),
      bags: ui.read('Багаж (RFID)', 'шт'), manual: ui.read('Ручная обработка', 'шт') };
    const board = h('div');
    const log = ui.log(60);
    const chart = api.chart({ height: 210, series: [{ label: 'Очередь, чел', color: C.ink, width: 1.5 }, { label: 'Открыто линий ×10', color: C.accent, width: 1.3, step: true }, { label: 'Прогноз потока ×10, чел/мин', color: C.ink4, dash: [4, 3] }],
      xFormat: (x) => hm(x), xSpan: 360, cap: 800 });
    const modeSeg = ui.seg([['smart', 'Умный'], ['fixed', 'Фиксированный']], mode, (v) => { mode = v; reset(); });
    api.add(
      ui.panel('Зона досмотра', 8, scene),
      ui.panel('Показатели', 4, ui.reads(r.wait, r.q, r.lanes, r.avg, r.max, r.sla, r.served, r.cost, r.bags, r.manual)),
      ui.panel('Очередь и линии', 8, chart.el),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Управление'), h('div', { class: 'ctl' },
        ui.field('Режим', modeSeg),
        ui.slider('Линий в фиксированном режиме', { min: 1, max: 8, value: fixedN, onInput: (v) => { fixedN = v; } }),
        ui.slider('Целевое ожидание', { min: 5, max: 20, value: target, unit: 'мин', onInput: (v) => { target = v; } }),
        ui.btn('Задержка рейса: +200 пассажиров сейчас', () => { st.q.push([st.t, 200]); log.add(hm(st.t), 'Задержка соседнего рейса: в зону досмотра пришли 200 пассажиров', true); }))),
      ui.panel('Табло вылетов', 6, board),
      ui.panel('Журнал', 6, log),
    );
    function reset() {
      st = { t: START, q: [], lanes: Array.from({ length: MAXL }, (_, i) => ({ on: i < 2, ready: 0 })), need0: 0, idle: 0, served: 0, waitSum: 0, waitMax: 0, sla: 0, laneMin: 0, bags: 0, manual: 0, rng: Rng(5) };
      if (mode === 'fixed') st.lanes.forEach((l, i) => { l.on = i < fixedN; });
      chart.clear(); log.clear();
      log.add(hm(st.t), mode === 'smart' ? 'Умный режим: линии по прогнозу и очереди' : `Фиксированный режим: ${fixedN} линий весь день`);
    }
    const qlen = () => st.q.reduce((a, x) => a + x[1], 0);
    const openN = () => st.lanes.filter((l) => l.on && l.ready <= st.t).length;
    function tick() {
      const t = st.t, rr = st.rng;
      const arr = rr.poisson(rate[t] || 0);
      if (arr) st.q.push([t, arr]);
      if (mode === 'fixed') st.lanes.forEach((l, i) => { if ((i < fixedN) !== l.on) { l.on = i < fixedN; l.ready = t; } });
      else {
        let fc = 0; for (let k = 0; k < 30; k++) fc += rate[t + k] || 0; fc /= 30;
        const need = clamp(Math.ceil((qlen() / target + fc) / MU), 1, MAXL);
        const on = st.lanes.filter((l) => l.on).length;
        if (need > on) { for (let i = 0, k = need - on; i < MAXL && k; i++) if (!st.lanes[i].on) { st.lanes[i].on = true; st.lanes[i].ready = t + 5; k--; log.add(hm(t), `Вызов персонала: линия ${i + 1} откроется через 5 мин`); } st.idle = 0; }
        else if (need < on) { if (++st.idle >= 10) { for (let i = MAXL - 1; i >= 0; i--) if (st.lanes[i].on) { st.lanes[i].on = false; log.add(hm(t), `Линия ${i + 1} закрыта: поток снизился`); break; } st.idle = 0; } }
        else st.idle = 0;
      }
      let cap = 0; for (let i = 0; i < openN(); i++) cap += rr.poisson(MU);
      while (cap > 0 && st.q.length) {
        const g = st.q[0], n = Math.min(cap, g[1]), w = t - g[0];
        g[1] -= n; cap -= n; st.served += n; st.waitSum += n * w; st.waitMax = Math.max(st.waitMax, w); if (w <= 10) st.sla += n;
        for (let k = 0; k < n; k++) { if (rr() < 0.8) { st.bags++; if (rr() > 0.995) st.manual++; } }
        if (!g[1]) st.q.shift();
      }
      st.laneMin += st.lanes.filter((l) => l.on).length;
      let fc = 0; for (let k = 0; k < 30; k++) fc += rate[t + k] || 0;
      chart.push(t, [qlen(), openN() * 10, fc / 3]);
      st.t++;
      if (st.t >= 24 * 60) { st.t = START; log.add('—', 'Новые сутки: статистика сохраняется'); }
    }
    function render() {
      const t = st.t, q = qlen(), n = openN(), est = n ? q / (n * MU) : 99;
      api.clock(hm(t));
      r.wait.set(fmt(est, 0), est > target); r.q.set(String(q)); r.lanes.set(n + ' / ' + MAXL);
      r.avg.set(fmt(st.served ? st.waitSum / st.served : 0, 1)); r.max.set(String(st.waitMax), st.waitMax > 20); r.sla.set(fmt(st.served ? 100 * st.sla / st.served : 100, 0));
      r.served.set(String(st.served)); r.cost.set(fmt(st.laneMin / 60, 0)); r.bags.set(String(st.bags)); r.manual.set(String(st.manual));
      boardT.textContent = `Время ожидания на досмотре: ${est >= 99 ? '—' : Math.ceil(est) + ' мин'}`;
      queueG.innerHTML = '';
      const dots = Math.min(q, 280);
      for (let i = 0; i < dots; i++) queueG.append(s('circle', { cx: 52 + (i % 40) * 13.6, cy: 92 + Math.floor(i / 40) * 13, r: 3.2, fill: i < 80 ? C.ink2 : C.ink4 }));
      if (q > 280) queueG.append(s('text', { x: 592, y: 178, 'text-anchor': 'end', 'font-size': 11, fill: C.accent }, `+${q - 280}`));
      lanesG.innerHTML = '';
      st.lanes.forEach((l, i) => {
        const x = 60 + i * 68, open = l.on && l.ready <= t, opening = l.on && l.ready > t;
        lanesG.append(s('rect', { x, y: 200, width: 50, height: 60, fill: open ? C.ink : '#fff', stroke: opening ? C.accent : open ? C.ink : C.ink4, 'stroke-dasharray': opening ? '4 3' : null }),
          s('text', { x: x + 25, y: 236, 'text-anchor': 'middle', 'font-size': 14, fill: open ? '#fff' : opening ? C.accent : C.ink4, 'font-family': 'PlexMono' }, String(i + 1)),
          s('text', { x: x + 25, y: 274, 'text-anchor': 'middle', 'font-size': 10, fill: opening ? C.accent : C.ink3 }, open ? 'работает' : opening ? `через ${l.ready - t} м` : 'закрыта'));
      });
      board.innerHTML = '';
      const next = flights.filter((f) => f.t > t - 15).slice(0, 7);
      board.append(ui.table(['Время', 'Рейс', 'Направление', 'Статус'], next.map((f) => {
        const d = f.t - t;
        const status = d < 0 ? 'вылетел' : d <= 10 ? 'посадка окончена' : d <= 40 ? 'посадка' : d <= 120 ? 'регистрация' : 'по расписанию';
        return [h('td', { class: 'mono' }, hm(f.t)), f.no, h('td', { style: 'text-align:left;font-family:var(--sans)' }, f.city), h('td', { class: d >= 0 && d <= 40 ? 'best' : '', style: 'font-family:var(--sans)' }, status)];
      })));
    }
    reset();
    return { tick, render, reset };
  },
});
