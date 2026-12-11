'use strict';
/* Каркас приложения: навигация, главная страница, страницы имитаторов и общий цикл. */

const GROUPS = ['Проект', 'Концепт-проекты', 'Tinkercad', 'Моделирование'];
const REPO = 'https://github.com/Erkebulan-Akhmediya/ms-controllers';
const pages = {};
let active = null;

function buildNav() {
  const list = h('div', { class: 'navlist' });
  list.append(navItem({ id: 'home', num: '··', title: 'Обзор', kanji: '総' }));
  for (const g of GROUPS) {
    list.append(h('div', { class: 'navgroup' }, g));
    for (const sim of SIMS.filter((x) => x.group === g)) list.append(navItem(sim));
  }
  const nav = h('aside', { id: 'nav' },
    h('div', { class: 'brand', onclick: () => go('home') },
      h('div', { class: 'hanko' }, '制御'),
      h('div', null, h('b', null, 'Контроллеры', h('br'), 'и имитаторы'), h('small', null, 'IoT · вариант 1'))),
    list,
    h('div', { class: 'navfoot' }, 'Пробел — пуск/пауза · → — шаг · R — сброс'));
  document.body.prepend(nav);
}
function navItem(sim) {
  return h('div', { class: 'navitem', 'data-id': sim.id, onclick: () => go(sim.id) },
    h('span', { class: 'n' }, sim.num), h('span', null, sim.nav || sim.title), h('span', { class: 'k' }, sim.kanji));
}

function go(id) {
  if (active === id) return;
  if (active && pages[active] && pages[active].stop) pages[active].stop();
  active = id;
  document.querySelectorAll('.navitem').forEach((n) => n.classList.toggle('on', n.dataset.id === id));
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('on'));
  if (!pages[id]) pages[id] = id === 'home' ? buildHome() : buildSimPage(SIMS.find((x) => x.id === id));
  pages[id].el.classList.add('on');
  document.getElementById('view').scrollTop = 0;
  if (pages[id].start) pages[id].start();
}

/* ---------------------------------------------------------------- главная */
function buildHome() {
  const el = h('section', { class: 'page' });
  document.getElementById('view').append(el);
  const main = SIMS[0];
  el.append(
    h('div', { class: 'hero' },
      h('div', null,
        h('div', { class: 'mono muted', style: 'font-size:12px;letter-spacing:.12em;margin-bottom:18px' }, 'КОНТРОЛЛЕРЫ И ИМИТАТОРЫ · ИНТЕРНЕТ ВЕЩЕЙ'),
        h('h1', null, 'Интеллектуальная система', h('br'), 'управления микроклиматом'),
        h('p', null, 'Проект по схеме «объект — датчики — контроллер — исполнительные устройства — имитационная модель» и 14 лабораторных работ. ' +
          'Каждый раздел — живая модель: меняйте параметры, вносите возмущения и наблюдайте, как отвечает система управления.'),
        h('div', { class: 'stats' },
          h('div', null, h('b', null, '15'), 'интерактивных моделей'),
          h('div', null, h('b', null, '−18 %'), 'энергии зимой'),
          h('div', null, h('b', null, '−27 %'), 'энергии летом'),
          h('div', null, h('b', null, '100 %'), 'времени в комфорте'))),
      h('div', { class: 'kv' }, '制御')),
    h('div', { class: 'sect' }, 'Архитектура проекта'),
    h('div', { class: 'panel' }, archSvg()),
    h('div', { class: 'sect' }, 'Разделы'),
  );
  const cards = h('div', { class: 'cards' });
  for (const sim of SIMS) {
    cards.append(h('div', { class: 'card' + (sim === main ? ' main' : ''), onclick: () => go(sim.id) },
      h('div', { class: 'top' }, h('span', { class: 'n' }, sim.num + ' · ' + sim.group), h('span', { class: 'k' }, sim.kanji)),
      h('div', null, h('h3', null, sim.title), h('p', null, sim.short)),
      h('div')));
  }
  el.append(cards,
    h('div', { class: 'sect' }, 'Исходные материалы'),
    h('div', { class: 'panel' },
      h('div', { class: 'doc', style: 'max-width:none' },
        h('p', null, 'Исходный код проекта (Python-модель, прошивка Arduino, скетчи лабораторных, сценарии CupCarbon) и это приложение размещены в репозитории ',
          h('a', { href: REPO, target: '_blank' }, 'github.com/Erkebulan-Akhmediya/ms-controllers'), '.'),
        h('p', null, 'Модели в приложении повторяют алгоритмы из репозитория: тепловлажностная модель помещения и три регулятора перенесены из пакета ',
          h('code', null, 'microclimate'), ', логика лабораторных — из скетчей Arduino (вариант 1). Исходный код каждого раздела открывается на вкладке «Код».'))));
  return { el };
}

function archSvg() {
  const W = 1200, H = 250;
  const box = (x, y, w, hh, title, sub, accent) => [
    s('rect', { x, y, width: w, height: hh, fill: accent ? C.ink : '#fff', stroke: accent ? C.ink : C.ink4 }),
    s('text', { x: x + w / 2, y: y + hh / 2 - 6, 'text-anchor': 'middle', 'font-size': 15, fill: accent ? '#fff' : C.ink }, title),
    s('text', { x: x + w / 2, y: y + hh / 2 + 15, 'text-anchor': 'middle', 'font-size': 11.5, fill: accent ? '#cfcfca' : C.ink3 }, sub),
  ];
  const arrow = (x1, y1, x2, y2, accent, label) => {
    const g = [s('line', { x1, y1, x2, y2, stroke: accent ? C.accent : C.ink2, 'stroke-width': 1.2, 'marker-end': accent ? 'url(#ah2)' : 'url(#ah)' })];
    if (label) g.push(s('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 8, 'text-anchor': 'middle', 'font-size': 11, fill: accent ? C.accent : C.ink3 }, label));
    return g;
  };
  const y = 40, bh = 74, bw = 190, gap = (W - 5 * bw) / 4;
  const xs = [0, 1, 2, 3, 4].map((i) => i * (bw + gap));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'arch' },
    s('defs', null,
      s('marker', { id: 'ah', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, s('path', { d: 'M0 1L9 5L0 9', fill: 'none', stroke: C.ink2, 'stroke-width': 1.4 })),
      s('marker', { id: 'ah2', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, s('path', { d: 'M0 1L9 5L0 9', fill: 'none', stroke: C.accent, 'stroke-width': 1.4 }))),
    box(xs[0], y, bw, bh, 'Объект', 'помещение 60 м²'),
    box(xs[1], y, bw, bh, 'Датчики', 'T, RH, CO₂, присутствие'),
    box(xs[2], y, bw, bh, 'Контроллер', 'ПИД + нечёткая логика', true),
    box(xs[3], y, bw, bh, 'Исполнительные', 'нагрев, сплит, ПВУ, пар'),
    box(xs[4], y, bw, bh, 'Имитационная', 'модель и настройка'),
    arrow(xs[0] + bw, y + bh / 2, xs[1] - 4, y + bh / 2, false, 'измерение'),
    arrow(xs[1] + bw, y + bh / 2, xs[2] - 4, y + bh / 2, false, 'сигналы'),
    arrow(xs[2] + bw, y + bh / 2, xs[3] - 4, y + bh / 2, false, 'команды'),
    arrow(xs[3] + bw, y + bh / 2, xs[4] - 4, y + bh / 2, false, 'мощность'),
    // обратные связи
    s('path', { d: `M${xs[3] + bw / 2} ${y + bh} V${y + bh + 48} H${xs[0] + bw / 2} V${y + bh + 4}`, fill: 'none', stroke: C.accent, 'stroke-width': 1.2, 'marker-end': 'url(#ah2)' }),
    s('text', { x: (xs[0] + xs[3] + bw) / 2, y: y + bh + 42, 'text-anchor': 'middle', 'font-size': 11.5, fill: C.accent }, 'воздействие на объект: тепло, холод, воздух, пар'),
    s('path', { d: `M${xs[4] + bw / 2} ${y} V${y - 22} H${xs[2] + bw / 2} V${y - 4}`, fill: 'none', stroke: C.ink2, 'stroke-width': 1.2, 'stroke-dasharray': '4 3', 'marker-end': 'url(#ah)' }),
    s('text', { x: (xs[2] + xs[4] + bw) / 2, y: y - 28, 'text-anchor': 'middle', 'font-size': 11.5, fill: C.ink3 }, 'настроенные параметры регулятора'),
    s('text', { x: 0, y: H - 18, 'font-size': 12, fill: C.ink3 }, 'Погода, люди, открытое окно и отказы датчиков — возмущения, которые подаются на объект в имитационной модели.'),
  );
  return svg;
}

/* ---------------------------------------------------------------- страница имитатора */
function buildSimPage(sim) {
  const el = h('section', { class: 'page' });
  document.getElementById('view').append(el);
  const tags = h('div', { class: 'tags' });
  for (const k in sim.tags || {}) tags.append(h('span', null, h('b', null, k + ': '), sim.tags[k]));
  el.append(h('div', { class: 'head' },
    h('div', { class: 'num' }, sim.num),
    h('div', null, h('h1', null, sim.title), h('p', null, sim.desc), tags),
    h('div', { class: 'kv' }, sim.kanji)));

  const views = { sim: h('div', { class: 'grid' }) };
  const tabDefs = [['sim', 'Имитация']];
  if (sim.code && sim.code.length) { tabDefs.push(['code', 'Код']); views.code = h('div'); }
  if (sim.doc) { tabDefs.push(['doc', 'Справка']); views.doc = h('div', { class: 'panel' }, h('div', { class: 'doc', html: sim.doc })); }
  const tabs = h('div', { class: 'tabs' });
  const tabBtns = tabDefs.map(([k, label]) => h('button', { class: 'tab', onclick: () => showTab(k) }, label));
  tabs.append(...tabBtns);
  let codeBuilt = false;
  function showTab(k) {
    tabBtns.forEach((b, i) => b.classList.toggle('on', tabDefs[i][0] === k));
    for (const v in views) views[v].style.display = v === k ? '' : 'none';
    if (k === 'code' && !codeBuilt) { codeBuilt = true; buildCode(views.code, sim.code); }
    if (k === 'sim') requestAnimationFrame(() => api.redraw());
  }

  const clock = h('span', { class: 'clock' });
  const playBtn = h('button', { class: 'btn accent icon', title: 'Пуск / пауза (пробел)', html: ICON.pause });
  const stepBtn = h('button', { class: 'btn icon', title: 'Один шаг (→)', html: ICON.step });
  const resetBtn = h('button', { class: 'btn icon', title: 'Сброс (R)', html: ICON.reset });
  const speeds = sim.speeds || [0.5, 1, 2, 5, 20];
  let speed = sim.speed || 1;
  const speedSeg = ui.seg(speeds.map((v) => [v, '×' + v]), speed, (v) => { speed = +v; }, true);
  speedSeg.classList.add('speed');
  const bar = h('div', { class: 'bar' }, tabs, clock, playBtn, stepBtn, resetBtn, speedSeg);
  el.append(bar, ...Object.values(views));

  const charts = [];
  const api = {
    grid: views.sim,
    add: (...p) => views.sim.append(...p),
    chart: (opt) => { const c = new Chart(opt); charts.push(c); return c; },
    clock: (t) => { clock.textContent = t; },
    redraw: () => charts.forEach((c) => c.draw()),
    pause: () => setRunning(false),
    get running() { return running; },
  };
  const inst = sim.build(api);
  showTab('sim');

  let running = sim.autostart !== false, raf = 0, last = 0, acc = 0;
  function setRunning(v) { running = v; playBtn.innerHTML = running ? ICON.pause : ICON.play; playBtn.classList.toggle('accent', running); playBtn.classList.toggle('primary', !running); }
  setRunning(running);
  playBtn.onclick = () => setRunning(!running);
  stepBtn.onclick = () => { setRunning(false); inst.tick(); inst.render(); api.redraw(); };
  resetBtn.onclick = () => { inst.reset(); inst.render(); api.redraw(); };
  const maxPerFrame = sim.maxPerFrame || 400;
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(250, ts - (last || ts));
    last = ts;
    if (!running) { if (inst.idle) inst.idle(dt); return; }
    acc += dt * speed;
    let n = 0;
    while (acc >= sim.tickMs && n < maxPerFrame) { inst.tick(); acc -= sim.tickMs; n++; }
    if (n >= maxPerFrame) acc = 0;
    if (n) { inst.render(); api.redraw(); }
    if (inst.idle) inst.idle(dt);
  }
  inst.render();
  return {
    el,
    start() { last = 0; acc = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); requestAnimationFrame(() => api.redraw()); },
    stop() { cancelAnimationFrame(raf); },
    key(e) {
      if (e.code === 'Space') { setRunning(!running); return true; }
      if (e.code === 'ArrowRight') { stepBtn.onclick(); return true; }
      if (e.code === 'KeyR') { resetBtn.onclick(); return true; }
      return false;
    },
  };
}

function buildCode(root, files) {
  const pre = h('pre', { class: 'code' });
  const path = h('span', { class: 'path' });
  const show = (key) => {
    const f = (window.CODE || {})[key];
    path.textContent = key;
    pre.innerHTML = f ? highlight(f.text, f.lang) : 'Файл не найден в сборке: ' + key;
    pre.scrollTop = 0;
  };
  const seg = files.length > 1 ? ui.seg(files.map((f) => [f, f.split('/').pop()]), files[0], show, true) : null;
  root.append(h('div', { class: 'codebar' }, seg, path), pre);
  show(files[0]);
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input, select, textarea')) return;
  const p = pages[active];
  if (p && p.key && p.key(e)) e.preventDefault();
});

window.addEventListener('DOMContentLoaded', () => {
  buildNav();
  go('home');
});
