'use strict';
/* Генератор Mersenne Twister, совместимый с random.Random(seed) из Python:
   координаты узлов совпадают с labs/lab14_cupcarbon/flooding_model.py. */
function PyRandom(seed) {
  const N = 624, M = 397, mt = new Uint32Array(N);
  let mti = N + 1;
  const mul = (a, b) => Math.imul(a, b) >>> 0;
  function initGenrand(s0) { mt[0] = s0 >>> 0; for (mti = 1; mti < N; mti++) mt[mti] = (mul(1812433253, (mt[mti - 1] ^ (mt[mti - 1] >>> 30)) >>> 0) + mti) >>> 0; }
  function initByArray(key) {
    initGenrand(19650218);
    let i = 1, j = 0, k = Math.max(N, key.length);
    for (; k; k--) {
      mt[i] = ((mt[i] ^ mul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j) >>> 0;
      i++; j++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
      if (j >= key.length) j = 0;
    }
    for (k = N - 1; k; k--) {
      mt[i] = ((mt[i] ^ mul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0;
      i++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
    }
    mt[0] = 0x80000000;
  }
  function genrand() {
    let y;
    if (mti >= N) {
      let kk = 0;
      for (; kk < N - M; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + M] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); }
      for (; kk < N - 1; kk++) { y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff); mt[kk] = mt[kk + (M - N)] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); }
      y = (mt[N - 1] & 0x80000000) | (mt[0] & 0x7fffffff); mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      mti = 0;
    }
    y = mt[mti++];
    y ^= y >>> 11; y = (y ^ ((y << 7) & 0x9d2c5680)) >>> 0; y = (y ^ ((y << 15) & 0xefc60000)) >>> 0; y ^= y >>> 18;
    return y >>> 0;
  }
  initByArray([seed >>> 0]);
  const random = () => { const a = genrand() >>> 5, b = genrand() >>> 6; return (a * 67108864 + b) / 9007199254740992; };
  return { random, uniform: (a, b) => a + (b - a) * random() };
}

SIMS.push({
  id: 'cupcarbon', num: '14', group: 'Моделирование', kanji: '網', nav: 'Сеть CupCarbon',
  title: 'Беспроводная сенсорная сеть: поиск узла',
  short: '100 узлов, широковещательный запрос «A 93» от S16 и ответ «B x y» по обратному маршруту — сценарий CupCarbon.',
  desc: 'ЛР 14, вариант 1: начальный узел S16, искомый S93. Каждый узел пересылает запрос A один раз и запоминает соседа, от которого запрос пришёл первым. Найденный узел отвечает сообщением B со своими координатами, и ответ возвращается по цепочке запомненных соседей. Раскладка узлов совпадает с проверочной моделью на Python (seed 7).',
  tags: { 'Сеть': '100 узлов на площадке 1000 × 700 м, радиус связи 120 м', 'Сообщения': 'A — запрос (flooding), B — ответ с координатами' },
  tickMs: 400, speed: 1, speeds: [0.5, 1, 2, 5, 20],
  code: ['labs/lab14_cupcarbon/step2_start_S16.csc', 'labs/lab14_cupcarbon/step2_other_nodes.csc', 'labs/lab14_cupcarbon/step1_start_S16.csc', 'labs/lab14_cupcarbon/step1_other_nodes.csc', 'labs/lab14_cupcarbon/flooding_model.py'],
  doc: `<h3>Алгоритм (SenScript)</h3>
<ul><li>Узел S16 отправляет широковещательное сообщение <code>A 93</code>.</li>
<li>Остальные узлы ждут сообщение. Получив A впервые, узел запоминает отправителя (<code>prev</code>), пересылает A всем соседям и больше на A не отвечает — так запрос волной расходится по сети (flooding), а каждый узел передаёт его ровно один раз.</li>
<li>Узел с номером 93 отмечается, A дальше не пересылает и отправляет <code>B x y</code> своему <code>prev</code>.</li>
<li>Каждый узел, получивший B, пересылает его своему <code>prev</code>, пока ответ не придёт в S16.</li></ul>
<h3>Результат для варианта 1</h3>
<p>Сообщений A — 96, маршрут ответа B: S93 → S99 → S30 → S32 → S19 → S16, пять переходов, координаты S93 — (956,5; 313,1). Маршрут B — это кратчайший путь по числу переходов, потому что запрос распространяется волной, и первым до каждого узла доходит самый короткий путь.</p>
<h3>Что попробовать</h3>
<p>Щелчок по узлу делает его искомым, щелчок с Shift — начальным. Уменьшите радиус связи: при радиусе меньше ~95 м сеть распадается на части, и некоторые узлы становятся недостижимы.</p>`,
  build(api) {
    const W = 1000, H = 700;
    let net, radius = 120, seed = 7, start = 16, target = 93, st;
    function build() {
      const rng = PyRandom(seed), pos = {};
      for (let i = 1; i <= 100; i++) { const x = rng.uniform(0, W), y = rng.uniform(0, H); pos[i] = [x, y]; }
      const nb = {};
      for (let i = 1; i <= 100; i++) { nb[i] = []; for (let j = 1; j <= 100; j++) if (j !== i && Math.hypot(pos[i][0] - pos[j][0], pos[i][1] - pos[j][1]) <= radius) nb[i].push(j); }
      net = { pos, nb };
    }
    const svg = s('svg', { viewBox: `-20 -20 ${W + 40} ${H + 40}`, class: 'scene', style: 'cursor:pointer' });
    const linksG = s('g'), treeG = s('g'), routeG = s('g'), nodesG = s('g');
    svg.append(s('defs', null, s('marker', { id: 'cc', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto' }, s('path', { d: 'M0 0L10 5L0 10z', fill: C.accent }))),
      s('rect', { x: -20, y: -20, width: W + 40, height: H + 40, fill: '#fff' }), linksG, treeG, routeG, nodesG);
    const r = { a: ui.read('Сообщений A', '', { big: true }), b: ui.read('Сообщений B', '', { big: true }), hops: ui.read('Переходов', ''), reached: ui.read('Узлов получили A', ''),
      wave: ui.read('Волна (шаг)', ''), xy: ui.read(`Координаты цели`, 'м') };
    const route = h('div', { class: 'mono', style: 'font-size:14px;line-height:1.7;margin-top:6px' });
    const con = ui.serial(300);
    const startIn = ui.number(start, { min: 1, max: 100, onChange: (v) => { start = clamp(Math.round(v), 1, 100); reset(); } });
    const targetIn = ui.number(target, { min: 1, max: 100, onChange: (v) => { target = clamp(Math.round(v), 1, 100); reset(); } });
    api.add(
      ui.panel('Сеть · щелчок — искомый узел, Shift + щелчок — начальный', 8, svg),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Результат'), ui.reads(r.a, r.b, r.hops, r.reached, r.wave, r.xy), h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Маршрут ответа B'), route,
        h('div', { class: 'hr' }), h('div', { class: 'ctl' },
          ui.field('Начальный узел', startIn), ui.field('Искомый узел', targetIn),
          ui.slider('Радиус связи', { min: 60, max: 200, step: 5, value: radius, unit: 'м', onInput: (v) => { radius = v; build(); reset(); } }),
          ui.field('Случайное размещение, seed', ui.number(seed, { min: 1, max: 9999, onChange: (v) => { seed = Math.round(v); build(); reset(); } })))),
      ui.panel('Консоль CupCarbon', 12, con),
    );
    svg.addEventListener('click', (e) => {
      const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      const q = p.matrixTransform(svg.getScreenCTM().inverse());
      let best = null, bd = 30;
      for (let i = 1; i <= 100; i++) { const d = Math.hypot(net.pos[i][0] - q.x, net.pos[i][1] - q.y); if (d < bd) { bd = d; best = i; } }
      if (!best) return;
      if (e.shiftKey) { start = best; startIn.value = best; } else { target = best; targetIn.value = best; }
      reset();
    });
    function reset() {
      st = { phase: 'A', level: 0, prev: { [start]: null }, frontier: [start], got: new Set([start]), sentA: 0, sentB: 0, path: null, bAt: -1, bIdx: 0, done: false };
      con.clear();
      con.print(`S${start}: send A ${target}`);
      drawStatic(); render();
    }
    function tick() {
      if (st.done) return;
      if (st.phase === 'A') {
        const next = [];
        for (const u of st.frontier) {
          if (u === target) continue;
          st.sentA++;
          for (const v of net.nb[u]) if (!(v in st.prev)) { st.prev[v] = u; next.push(v); st.got.add(v); con.print(`S${v}: received A ${target} from S${u}` + (v === target ? '  ← найден, mark' : '  → send A')); }
        }
        st.level++;
        st.frontier = next;
        if (!next.length) {
          if (!(target in st.prev)) { con.print(`Узел S${target} недостижим: сеть несвязна при радиусе ${radius} м`, true); st.done = true; return; }
          const path = []; let v = target; while (v != null) { path.push(v); v = st.prev[v]; }
          st.path = path; st.phase = 'B'; st.bIdx = 0;
          const [x, y] = net.pos[target];
          con.print(`S${target}: send B ${Math.round(x)} ${Math.round(y)} to S${path[1]}`);
        }
      } else if (st.phase === 'B') {
        st.bIdx++; st.sentB++;
        const v = st.path[st.bIdx];
        if (st.bIdx >= st.path.length - 1) { const [x, y] = net.pos[target]; con.print(`S${start}: received B ${Math.round(x)} ${Math.round(y)} — узел S${target} найден`); st.done = true; }
        else con.print(`S${v}: received B → send to S${st.path[st.bIdx + 1]}`);
      }
    }
    function drawStatic() {
      linksG.innerHTML = '';
      for (let i = 1; i <= 100; i++) for (const j of net.nb[i]) if (i < j) linksG.append(s('line', { x1: net.pos[i][0], y1: net.pos[i][1], x2: net.pos[j][0], y2: net.pos[j][1], stroke: C.line, 'stroke-width': 1 }));
    }
    function render() {
      con.flush();
      api.clock(st.done ? 'завершено' : st.phase === 'A' ? `волна A, шаг ${st.level}` : `ответ B, переход ${st.bIdx}`);
      treeG.innerHTML = ''; routeG.innerHTML = ''; nodesG.innerHTML = '';
      for (const v in st.prev) { const u = st.prev[v]; if (u != null) treeG.append(s('line', { x1: net.pos[u][0], y1: net.pos[u][1], x2: net.pos[v][0], y2: net.pos[v][1], stroke: C.ink3, 'stroke-width': 1.4 })); }
      const onPath = new Set();
      if (st.path) {
        for (let k = 0; k < Math.min(st.bIdx, st.path.length - 1); k++) {
          const a = net.pos[st.path[k]], b = net.pos[st.path[k + 1]];
          const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
          routeG.append(s('line', { x1: a[0] + ux * 12, y1: a[1] + uy * 12, x2: b[0] - ux * 14, y2: b[1] - uy * 14, stroke: C.accent, 'stroke-width': 4, 'marker-end': 'url(#cc)' }));
        }
        st.path.forEach((v) => onPath.add(v));
      }
      const front = new Set(st.phase === 'A' ? st.frontier : []);
      for (let i = 1; i <= 100; i++) {
        const [x, y] = net.pos[i], got = st.got.has(i), isT = i === target, isS = i === start;
        const fill = isS || isT ? C.accent : front.has(i) ? C.accentSoft : got ? C.ink : '#fff';
        nodesG.append(s('circle', { cx: x, cy: y, r: isS || isT ? 11 : 7.5, fill, stroke: isS || isT ? C.accent : front.has(i) ? C.accent : C.ink, 'stroke-width': 1.5 }),
          s('text', { x: x + 11, y: y - 9, 'font-size': isS || isT ? 17 : 13, fill: isS || isT ? C.accent : C.ink3, 'font-family': 'PlexMono' }, 'S' + i));
      }
      r.a.set(String(st.sentA)); r.b.set(String(st.sentB)); r.hops.set(st.path ? String(st.path.length - 1) : '—'); r.reached.set(String(st.got.size)); r.wave.set(String(st.level));
      const [x, y] = net.pos[target]; r.xy.set(`${fmt(x, 1)}; ${fmt(y, 1)}`);
      route.innerHTML = '';
      if (st.path) route.append(h('span', null, st.path.map((v, k) => (k <= st.bIdx ? 'S' + v : '·')).join(' → ')));
      else route.append(h('span', { class: 'muted' }, 'появится после завершения волны A'));
    }
    build(); reset();
    return { tick, render, reset };
  },
});
