'use strict';
/* Общие компоненты интерфейса: построение DOM, графики, элементы управления,
   цикл имитации. Все имитаторы регистрируются в массиве SIMS. */

const SIMS = [];
const C = {
  ink: '#1c1c1b', ink2: '#5c5c58', ink3: '#9b9b96', ink4: '#c9c9c4',
  line: '#e3e3de', line2: '#eeeeea', wash: '#f1f1ed', accent: '#d0392b', accentSoft: '#fbe9e6',
};

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) el.setAttribute(k, attrs[k]);
  for (const k of kids.flat()) if (k != null) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const fmt = (x, d = 1) => (x == null || Number.isNaN(x) ? '—' : Number(x).toFixed(d).replace('-', '−'));
const pad = (n, w = 2) => String(n).padStart(w, '0');
const hm = (min) => { const m = Math.floor(((min % 1440) + 1440) % 1440); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };

/* Детерминированный генератор случайных чисел (mulberry32) */
function Rng(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.gauss = (m = 0, sd = 1) => {
    let u = 0, v = 0;
    while (u === 0) u = r();
    v = r();
    return m + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  r.int = (a2, b2) => a2 + Math.floor(r() * (b2 - a2 + 1));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.poisson = (lam) => { let L = Math.exp(-lam), k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; };
  return r;
}

/* ---------------------------------------------------------------- графики */
class Chart {
  constructor(opt) {
    this.o = Object.assign({ height: 190, cap: 400, yPad: 0.08, series: [], hlines: [], xFormat: (x) => fmt(x, 0), yFormat: null, step: false, shade: null }, opt);
    this.x = [];
    this.y = this.o.series.map(() => []);
    this.sh = [];
    this.canvas = h('canvas');
    const legend = h('div', { class: 'legend' }, this.o.series.filter((sr) => !sr.hidden).map((sr) =>
      h('span', null, h('i', { class: sr.dash ? 'dash' : '', style: `border-color:${sr.color}` }), sr.label)));
    if (this.o.shade) legend.append(h('span', null, h('i', { class: 'box', style: `background:${this.o.shade.color || C.wash}` }), this.o.shade.label));
    this.el = h('div', { class: 'chart' }, this.o.series.length > 1 || this.o.shade ? legend : null, this.canvas);
    this.canvas.style.height = this.o.height + 'px';
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.draw()).observe(this.canvas);
  }
  push(x, vals, shade) {
    this.x.push(x);
    vals.forEach((v, i) => this.y[i].push(v));
    this.sh.push(!!shade);
    if (this.x.length > this.o.cap) { this.x.shift(); this.y.forEach((a) => a.shift()); this.sh.shift(); }
  }
  set(xs, ys, shade) { this.x = xs.slice(); this.y = ys.map((a) => a.slice()); this.sh = shade ? shade.slice() : xs.map(() => false); }
  clear() { this.x = []; this.y = this.o.series.map(() => []); this.sh = []; this.draw(); }
  draw() {
    const cv = this.canvas, w = cv.clientWidth, hh = this.o.height;
    if (!w) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const L = 46, R = 10, T = 8, B = 24, pw = w - L - R, ph = hh - T - B;
    const xs = this.x;
    let x0 = this.o.xMin != null ? this.o.xMin : (xs.length ? xs[0] : 0);
    let x1 = this.o.xMax != null ? this.o.xMax : (xs.length ? xs[xs.length - 1] : 1);
    if (this.o.xSpan != null && xs.length) { x1 = Math.max(xs[xs.length - 1], x0 + this.o.xSpan); x0 = x1 - this.o.xSpan; }
    if (x1 <= x0) x1 = x0 + 1;
    let lo = Infinity, hi = -Infinity;
    this.y.forEach((a, i) => { if (this.o.series[i].noScale) return; for (const v of a) if (v != null && !Number.isNaN(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    for (const hl of this.o.hlines) { if (hl.scale !== false) { lo = Math.min(lo, hl.y); hi = Math.max(hi, hl.y); } }
    if (this.o.yMin != null) lo = this.o.yMin;
    if (this.o.yMax != null) hi = Math.max(this.o.yMax, this.o.yMaxFixed ? this.o.yMax : hi);
    if (this.o.yMaxFixed) hi = this.o.yMax;
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    if (hi - lo < (this.o.minSpan || 1e-9)) { const m = (hi + lo) / 2, d = (this.o.minSpan || 1) / 2; lo = m - d; hi = m + d; }
    if (this.o.yMin == null) lo -= (hi - lo) * this.o.yPad;
    if (this.o.yMax == null) hi += (hi - lo) * this.o.yPad;
    const ticks = niceTicks(lo, hi, Math.max(3, Math.floor(ph / 38)));
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    const X = (x) => L + (x - x0) / (x1 - x0) * pw, Y = (y) => T + ph - (y - lo) / (hi - lo) * ph;
    g.font = '11px PlexMono, Consolas, monospace';
    // затенение (присутствие людей, открытая дверь и т. п.)
    if (this.o.shade) {
      g.fillStyle = this.o.shade.color || C.wash;
      for (let i = 0; i < xs.length; i++) if (this.sh[i]) {
        const xa = X(xs[i]), xb = i + 1 < xs.length ? X(xs[i + 1]) : xa + 2;
        g.fillRect(Math.max(L, xa), T, Math.max(1, xb - xa + 0.5), ph);
      }
    }
    if (this.o.bands) for (const b of this.o.bands) { g.fillStyle = b.color || 'rgba(0,0,0,.035)'; g.fillRect(L, Y(Math.min(b.to, hi)), pw, Y(Math.max(b.from, lo)) - Y(Math.min(b.to, hi))); }
    g.strokeStyle = C.line2; g.lineWidth = 1; g.fillStyle = C.ink3; g.textAlign = 'right'; g.textBaseline = 'middle';
    const yf = this.o.yFormat || ((v) => tickFmt(v, ticks));
    for (const t of ticks) { const y = Math.round(Y(t)) + 0.5; g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.fillText(yf(t), L - 8, y); }
    // ось X
    g.textAlign = 'center'; g.textBaseline = 'top';
    const xt = this.o.xTicks ? this.o.xTicks(x0, x1) : niceTicks(x0, x1, Math.max(3, Math.floor(pw / 90)));
    g.strokeStyle = C.line;
    g.beginPath(); g.moveTo(L, T + ph + 0.5); g.lineTo(L + pw, T + ph + 0.5); g.stroke();
    for (const t of xt) { if (t < x0 - 1e-9 || t > x1 + 1e-9) continue; const x = Math.round(X(t)) + 0.5; g.beginPath(); g.moveTo(x, T + ph); g.lineTo(x, T + ph + 4); g.stroke(); g.fillText(this.o.xFormat(t), x, T + ph + 7); }
    for (const hl of this.o.hlines) {
      if (hl.y < lo || hl.y > hi) continue;
      const y = Math.round(Y(hl.y)) + 0.5;
      g.strokeStyle = hl.color || C.ink3; g.setLineDash(hl.dash || [3, 3]); g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.setLineDash([]);
      if (hl.label) { g.fillStyle = hl.color || C.ink3; g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillText(hl.label, L + pw - 2, y - 2); }
    }
    g.save(); g.beginPath(); g.rect(L, T - 2, pw, ph + 4); g.clip();
    this.o.series.forEach((sr, si) => {
      const a = this.y[si];
      if (sr.hidden) return;
      g.strokeStyle = sr.color; g.lineWidth = sr.width || 1.5; g.setLineDash(sr.dash || []); g.lineJoin = 'round';
      if (sr.dots) {
        g.fillStyle = sr.color;
        for (let i = 0; i < a.length; i++) if (a[i] != null && !Number.isNaN(a[i])) { g.beginPath(); g.arc(X(xs[i]), Y(a[i]), sr.dots, 0, 7); g.fill(); }
        return;
      }
      g.beginPath();
      let pen = false, py = 0;
      for (let i = 0; i < a.length; i++) {
        const v = a[i];
        if (v == null || Number.isNaN(v)) { if (!sr.skipNull) pen = false; continue; }
        const x = X(xs[i]), y = Y(v);
        if (!pen) { g.moveTo(x, y); pen = true; } else if (sr.step || this.o.step) { g.lineTo(x, py); g.lineTo(x, y); } else g.lineTo(x, y);
        py = y;
      }
      g.stroke();
      if (sr.fill && a.length) {
        g.lineTo(X(xs[xs.length - 1]), Y(Math.max(lo, 0))); g.lineTo(X(xs[0]), Y(Math.max(lo, 0))); g.closePath();
        g.fillStyle = sr.fill; g.fill();
      }
    });
    g.setLineDash([]);
    if (this.o.marker) this.o.marker(g, X, Y);
    g.restore();
    if (this.o.yUnit) { g.fillStyle = C.ink3; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(this.o.yUnit, 2, 0); }
  }
}
function niceTicks(lo, hi, n) {
  const span = hi - lo; if (!(span > 0)) return [lo];
  const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => span / k <= n) || 10 * mag;
  const out = [];
  for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi + step * 1e-9; t += step) out.push(+t.toFixed(10));
  return out;
}
function tickFmt(v, ticks) {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
  const d = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  return fmt(v, d);
}

/* ---------------------------------------------------------------- элементы интерфейса */
const ui = {
  panel(title, span, ...kids) {
    return h('div', { class: 'panel s' + (span || 12) }, title ? h('div', { class: 'ptitle' }, title) : null, ...kids);
  },
  read(label, unit, opt = {}) {
    const v = h('span'), u = unit ? h('small', null, unit) : null;
    const el = h('div', { class: 'read' + (opt.big ? ' big' : '') }, h('div', { class: 'l' }, label), h('div', { class: 'v' }, v, u));
    el.set = (val, warn) => { v.textContent = val; el.classList.toggle('warn', !!warn); return el; };
    el.set('—');
    return el;
  },
  reads(...items) { return h('div', { class: 'reads' }, items); },
  act(label, unit = '%') {
    const p = h('span', { class: 'p' }), bar = h('i');
    const el = h('div', { class: 'act' }, h('span', null, label), p, h('div', { class: 'm' }, bar));
    el.set = (frac, text) => {
      const f = clamp(frac || 0, 0, 1);
      bar.style.width = (f * 100).toFixed(1) + '%';
      p.textContent = text != null ? text : (f * 100).toFixed(0) + ' ' + unit;
      el.classList.toggle('on', f > 0.005);
    };
    el.set(0);
    return el;
  },
  led(label) {
    const el = h('span', { class: 'led' }, label);
    el.set = (on, text) => { el.classList.toggle('on', !!on); if (text != null) el.textContent = text; };
    return el;
  },
  slider(label, o) {
    const out = h('span');
    const inp = h('input', { type: 'range', min: o.min, max: o.max, step: o.step || 1, value: o.value });
    const show = () => { out.textContent = (o.format ? o.format(+inp.value) : inp.value) + (o.unit ? ' ' + o.unit : ''); };
    inp.addEventListener('input', () => { show(); o.onInput && o.onInput(+inp.value); });
    show();
    const el = h('label', { class: 'slider' }, h('div', { class: 't' }, h('span', null, label), out), inp);
    Object.defineProperty(el, 'value', { get: () => +inp.value, set: (v) => { inp.value = v; show(); } });
    return el;
  },
  switch(label, checked, onChange) {
    const inp = h('input', { type: 'checkbox' });
    inp.checked = !!checked;
    inp.addEventListener('change', () => onChange && onChange(inp.checked));
    const el = h('label', { class: 'switch' }, inp, h('i'), h('span', null, label));
    Object.defineProperty(el, 'checked', { get: () => inp.checked, set: (v) => { inp.checked = v; } });
    return el;
  },
  seg(options, value, onChange, small) {
    const el = h('div', { class: 'seg' + (small ? ' small' : '') });
    const btns = options.map(([v, label]) => {
      const b = h('button', { onclick: () => { el.value = v; onChange && onChange(v); } }, label);
      b.dataset.v = v;
      return b;
    });
    el.append(...btns);
    let cur;
    Object.defineProperty(el, 'value', { get: () => cur, set: (v) => { cur = v; btns.forEach((b) => b.classList.toggle('on', b.dataset.v === String(v))); } });
    el.value = value;
    return el;
  },
  btn(label, onClick, cls) { return h('button', { class: 'btn ' + (cls || ''), onclick: onClick }, label); },
  field(label, input) { return h('label', { class: 'field' }, h('span', null, label), input); },
  number(value, o = {}) {
    const el = h('input', { type: 'number', value, min: o.min, max: o.max, step: o.step || 1 });
    if (o.onChange) el.addEventListener('change', () => o.onChange(+el.value));
    return el;
  },
  log(max = 80) {
    const el = h('ul', { class: 'log' });
    el.add = (t, msg, hi) => {
      el.prepend(h('li', { class: hi ? 'hi' : '' }, h('span', { class: 't' }, t), h('span', null, msg)));
      while (el.children.length > max) el.lastChild.remove();
    };
    el.clear = () => { el.innerHTML = ''; };
    return el;
  },
  serial(max = 200) {
    const el = h('pre', { class: 'serial' });
    let lines = [];
    el.print = (text, err) => {
      lines.push([text, err]);
      if (lines.length > max) lines = lines.slice(-max);
      el.dirty = true;
    };
    el.flush = () => {
      if (!el.dirty) return;
      el.dirty = false;
      el.innerHTML = '';
      for (const [t, e] of lines) el.append(e ? h('span', { class: 'err' }, t + '\n') : t + '\n');
      el.scrollTop = el.scrollHeight;
    };
    el.clear = () => { lines = []; el.dirty = true; el.flush(); };
    return el;
  },
  lcd() {
    const cells = [];
    const el = h('div', { class: 'lcd' });
    for (let i = 0; i < 32; i++) { const c = h('span'); cells.push(c); el.append(c); }
    el.buf = [Array(16).fill(' '), Array(16).fill(' ')];
    el.cur = [0, 0];
    el.clear = () => { el.buf = [Array(16).fill(' '), Array(16).fill(' ')]; el.cur = [0, 0]; };
    el.setCursor = (c, r) => { el.cur = [c, r]; };
    el.print = (txt) => { for (const ch of String(txt)) { const [c, r] = el.cur; if (c < 16 && r < 2) el.buf[r][c] = ch; el.cur = [c + 1, r]; } };
    el.line = (r, txt) => { el.buf[r] = (String(txt) + ' '.repeat(16)).slice(0, 16).split(''); };
    el.flush = () => { for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) { const ch = el.buf[r][c]; if (cells[r * 16 + c].textContent !== ch) cells[r * 16 + c].textContent = ch; } };
    el.flush();
    return el;
  },
  table(head, rows) {
    return h('table', { class: 't' }, h('thead', null, h('tr', null, head.map((x) => h('th', null, x)))),
      h('tbody', null, rows.map((r) => h('tr', null, r.map((c) => (c && c.nodeType ? c : h('td', null, c)))))));
  },
  note(html) { return h('p', { class: 'note', html }); },
  chips(list) { return h('div', { class: 'chips' }, list.map(([t, on]) => h('span', { class: 'chip' + (on ? ' on' : '') }, t))); },
};

/* Arduino: функция map() с целочисленной арифметикой, печать double с 2 знаками */
const ard = {
  map: (x, a, b, c, d) => Math.trunc(((Math.trunc(x) - a) * (d - c)) / (b - a)) + c,
  f2: (v, d = 2) => (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d),
  adc: (volts) => clamp(Math.round(volts / 5 * 1023), 0, 1023),
};

/* Подсветка синтаксиса для вкладки «Код» (C/C++, Python, SenScript) */
function highlight(src, lang) {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const kw = {
    c: 'void int long float double bool char byte const unsigned uint8_t uint16_t uint32_t volatile static struct return if else for while do break continue true false HIGH LOW INPUT OUTPUT sizeof include define',
    py: 'def class return if elif else for while in not and or is None True False import from as with try except raise lambda yield pass break continue self',
    csc: 'loop send read rdata if end while print delay set getinfo mark atget stop wait inc dec int',
  }[lang] || '';
  const kws = new Set(kw.split(' '));
  const re = lang === 'py'
    ? /(#[^\n]*)|("""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d+(?:\.\d+)?(?:e-?\d+)?\b)|([A-Za-z_]\w*)/g
    : lang === 'csc'
      ? /(\/\/[^\n]*)|("(?:\\.|[^"\\\n])*")|(\b\d+(?:\.\d+)?\b)|(\$?[A-Za-z_]\w*)/g
      : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])')|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?[fFuUlL]*\b)|(#\w+|[A-Za-z_]\w*)/g;
  let out = '', last = 0, m;
  while ((m = re.exec(src))) {
    out += esc(src.slice(last, m.index));
    const t = esc(m[0]);
    if (m[1]) out += '<span class="c">' + t + '</span>';
    else if (m[2]) out += '<span class="s">' + t + '</span>';
    else if (m[3]) out += '<span class="n">' + t + '</span>';
    else if (kws.has(m[4].replace(/^#|^\$/, ''))) out += '<span class="k">' + t + '</span>';
    else if (m[4][0] === '#' || m[4][0] === '$') out += '<span class="p">' + t + '</span>';
    else out += t;
    last = re.lastIndex;
  }
  return out + esc(src.slice(last));
}

const ICON = {
  play: '<svg viewBox="0 0 12 12"><path d="M2 1l9 5-9 5z"/></svg>',
  pause: '<svg viewBox="0 0 12 12"><path d="M2 1h3v10H2zM7 1h3v10H7z"/></svg>',
  step: '<svg viewBox="0 0 12 12"><path d="M1 1l7 5-7 5zM9 1h2v10H9z"/></svg>',
  reset: '<svg viewBox="0 0 12 12"><path d="M6 2.2V0L2.6 3.2 6 6.4V4.2a2.8 2.8 0 1 1-2.8 2.8H1.2A4.8 4.8 0 1 0 6 2.2z"/></svg>',
};
