'use strict';
SIMS.push({
  id: 'climate', num: '00', group: 'Проект', kanji: '気', nav: 'Микроклимат',
  title: 'Интеллектуальная система управления микроклиматом',
  short: 'Помещение 60 м², четыре датчика, четыре исполнительных устройства и три регулятора: двухпозиционный, ПИД и интеллектуальный.',
  desc: 'Замкнутый контур «объект — датчики — контроллер — исполнительные устройства». Модель помещения, датчики и регуляторы перенесены из пакета microclimate: шаг интегрирования 10 с, одна секунда на экране — 10 минут модельного времени.',
  tags: { 'Датчики': 'DHT22 (T, RH), MH-Z19B (CO₂), DS18B20 (T нар.), HC-SR501 (присутствие)', 'Исполнительные устройства': 'конвектор 8 кВт, сплит-система 7 кВт, ПВУ с рекуператором, паровой увлажнитель' },
  tickMs: 100,
  speeds: [0.5, 1, 2, 5, 20],
  code: ['microclimate/controllers.py', 'microclimate/plant.py', 'microclimate/actuators.py', 'firmware/microclimate_controller/microclimate_controller.ino'],
  doc: `<h3>Постановка задачи</h3>
<p>Объект управления — учебная аудитория 60 м² (180 м³). Занятия идут с 9:00 до 18:00 с перерывом на обед, в аудитории до 20 человек. Система должна держать температуру 22 ± 1 °C зимой (24 ± 1 °C летом), относительную влажность 30–60 % и концентрацию CO₂ не выше 1000 ppm по ГОСТ 30494-2011 и при этом тратить как можно меньше электроэнергии.</p>
<h3>Модель объекта</h3>
<p>Двухузловая тепловая модель (воздух и ограждающие конструкции), баланс водяного пара и баланс CO₂. Учитываются теплопотери через окна и стены, инфильтрация, рекуперация тепла в приточно-вытяжной установке, тепло и влага от людей и солнечная радиация. Интегрирование — методом Рунге — Кутты 2-го порядка.</p>
<h3>Регуляторы</h3>
<ul><li><b>Двухпозиционный</b> — термостат с гистерезисом ±0,5 °C и постоянной уставкой круглые сутки.</li>
<li><b>ПИД</b> — ПИД по температуре (нагрев и охлаждение на разных диапазонах), ПИ по CO₂ и влажности.</li>
<li><b>Интеллектуальный</b> — ПИД с упреждением по модели объекта, нечёткая логика вентиляции (Такаги — Сугено, 17 правил), эконом-режим вне занятий, прогнозный прогрев к началу занятий с самообучением скорости прогрева, обнаружение открытого окна, диагностика датчиков и управление по модели при отказе датчика температуры.</li></ul>
<h3>Результаты (сутки, 20 человек)</h3>
<p>Зимой интеллектуальный регулятор держит комфорт 100 % времени занятий и экономит около 18 % электроэнергии относительно двухпозиционного, нагреватель включается 6–12 раз в сутки вместо 94–211. Летом экономия около 27 %, компрессор кондиционера запускается 4 раза вместо 50–160. Сравнение можно повторить кнопкой «Сравнить регуляторы» на вкладке «Имитация».</p>
<h3>Что попробовать</h3>
<ul><li>Откройте окно во время занятий: интеллектуальный регулятор заметит резкое падение температуры и остановит нагрев и вентиляцию.</li>
<li>Включите залипание датчика CO₂: через 15 минут без изменений показаний при людях датчик признаётся неисправным, вентиляция переходит на работу по присутствию.</li>
<li>Включите обрыв датчика температуры: регулятор продолжит нагрев по модели объекта с поправкой, накопленной до отказа.</li></ul>`,
  build(api) {
    const COL = { onoff: C.ink3, pid: C.ink2, intelligent: C.accent };
    const NAMES = { onoff: 'Двухпозиционный', pid: 'ПИД', intelligent: 'Интеллектуальный' };
    let season = 'winter', ctlName = 'intelligent', peak = 20, L, hist, fanAngle = 0, steam = 0, metric = 'T', lastEv = 0;

    /* ---------- сцена ---------- */
    const g = {};
    const scene = s('svg', { viewBox: '0 0 680 360', class: 'scene' });
    (function drawScene() {
      scene.append(
        s('rect', { x: 0, y: 0, width: 680, height: 360, fill: '#fff' }),
        s('line', { x1: 0, y1: 330, x2: 680, y2: 330, stroke: C.ink4 }),
        // помещение
        s('rect', { x: 110, y: 40, width: 520, height: 290, fill: 'none', stroke: C.ink, 'stroke-width': 1.5 }),
        s('rect', { x: 104, y: 34, width: 532, height: 296, fill: 'none', stroke: C.ink4 }),
        // окно в левой стене
        s('rect', { x: 102, y: 120, width: 16, height: 110, fill: '#fff', stroke: 'none' }),
        s('line', { x1: 110, y1: 120, x2: 110, y2: 230, stroke: C.ink4, 'stroke-width': 1 }),
        s('line', { x1: 104, y1: 120, x2: 116, y2: 120, stroke: C.ink }),
        s('line', { x1: 104, y1: 230, x2: 116, y2: 230, stroke: C.ink }),
      );
      g.sash = s('line', { x1: 110, y1: 120, x2: 110, y2: 230, stroke: C.ink, 'stroke-width': 2 });
      g.draft = s('g', { opacity: 0 }, [0, 1, 2].map((i) => s('path', { d: `M60 ${145 + i * 30} q30 -8 70 0 t60 0`, fill: 'none', stroke: C.accent, 'stroke-width': 1.2, 'stroke-dasharray': '5 4' })));
      scene.append(g.sash, g.draft);
      // улица
      g.sun = s('circle', { cx: 50, cy: 70, r: 14, fill: 'none', stroke: C.ink3 });
      g.tout = s('text', { x: 50, y: 112, 'text-anchor': 'middle', 'font-size': 15, fill: C.ink, 'font-family': 'PlexMono' }, '');
      scene.append(g.sun, g.tout, s('text', { x: 50, y: 128, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'на улице'));
      // нагреватель под окном
      g.heatWaves = s('g', null, [0, 1, 2, 3].map((i) => s('path', { d: `M${138 + i * 18} 262 q-5 -8 0 -16 t0 -16`, fill: 'none', stroke: C.accent, 'stroke-width': 1.3 })));
      scene.append(s('rect', { x: 128, y: 270, width: 76, height: 40, fill: '#fff', stroke: C.ink }),
        ...[0, 1, 2, 3, 4, 5].map((i) => s('line', { x1: 138 + i * 11, y1: 276, x2: 138 + i * 11, y2: 304, stroke: C.ink4 })),
        g.heatWaves, s('text', { x: 166, y: 324, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'конвектор'));
      // сплит-система
      g.coldWaves = s('g', null, [0, 1, 2].map((i) => s('path', { d: `M${500 + i * 28} 86 l-8 18 m8 -18 l8 18`, fill: 'none', stroke: C.accent, 'stroke-width': 1.2 })));
      scene.append(s('rect', { x: 480, y: 54, width: 120, height: 30, fill: '#fff', stroke: C.ink, rx: 3 }),
        s('line', { x1: 488, y1: 76, x2: 592, y2: 76, stroke: C.ink4 }), g.coldWaves,
        s('text', { x: 540, y: 48, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'сплит-система'));
      // вентиляция
      g.fan = s('g', { transform: 'translate(330 40)' }, [0, 1, 2, 3].map((i) => s('path', { d: 'M0 0 q4 -7 0 -12 q-6 3 0 12', fill: C.ink, transform: `rotate(${i * 90})` })));
      g.airIn = s('g', null, [0, 1].map((i) => s('path', { d: `M${280 + i * 100} 58 v26 m-5 -7 l5 7 l5 -7`, fill: 'none', stroke: C.accent, 'stroke-width': 1.2 })));
      scene.append(s('rect', { x: 230, y: 40, width: 200, height: 14, fill: C.wash, stroke: C.ink4 }), s('circle', { cx: 330, cy: 40, r: 14, fill: '#fff', stroke: C.ink }), g.fan, g.airIn,
        s('text', { x: 330, y: 22, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'приточно-вытяжная установка'));
      // увлажнитель
      g.steam = s('g');
      scene.append(s('rect', { x: 556, y: 276, width: 46, height: 34, fill: '#fff', stroke: C.ink, rx: 2 }), s('rect', { x: 572, y: 270, width: 14, height: 6, fill: C.ink }), g.steam,
        s('text', { x: 579, y: 324, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'увлажнитель'));
      // датчики и контроллер
      g.sensorDot = s('circle', { cx: 618, cy: 160, r: 3, fill: C.accent });
      scene.append(s('rect', { x: 604, y: 140, width: 22, height: 40, fill: '#fff', stroke: C.ink }), g.sensorDot,
        s('text', { x: 598, y: 152, 'text-anchor': 'end', 'font-size': 10.5, fill: C.ink3 }, 'датчики'));
      g.sens = s('text', { x: 598, y: 170, 'text-anchor': 'end', 'font-size': 12, fill: C.ink, 'font-family': 'PlexMono' }, '');
      g.ctl = s('rect', { x: 604, y: 196, width: 22, height: 30, fill: C.ink });
      g.ctlText = s('text', { x: 598, y: 214, 'text-anchor': 'end', 'font-size': 10.5, fill: C.ink3 }, 'контроллер');
      scene.append(g.sens, g.ctl, g.ctlText);
      // люди
      g.people = s('g');
      g.mode = s('text', { x: 128, y: 70, 'font-size': 12, fill: C.ink2 }, '');
      g.alarm = s('text', { x: 128, y: 88, 'font-size': 12, fill: C.accent }, '');
      scene.append(g.people, g.mode, g.alarm);
      g.tbig = s('text', { x: 370, y: 150, 'text-anchor': 'middle', 'font-size': 44, 'font-weight': 300, fill: C.ink, 'font-family': 'PlexMono' }, '');
      g.tsub = s('text', { x: 370, y: 174, 'text-anchor': 'middle', 'font-size': 12, fill: C.ink3 }, '');
      scene.append(g.tbig, g.tsub);
    })();
    function person(x, y) {
      return s('g', { transform: `translate(${x} ${y})` }, s('circle', { cx: 0, cy: -20, r: 5, fill: 'none', stroke: C.ink2 }), s('path', { d: 'M-7 2 v-8 q0 -8 7 -8 q7 0 7 8 v8', fill: 'none', stroke: C.ink2 }));
    }
    let shownPeople = -1;

    /* ---------- показания ---------- */
    const r = {
      t: ui.read('Температура воздуха', '°C', { big: true }), sp: ui.read('Уставка', '°C'), rh: ui.read('Влажность', '%'), co2: ui.read('CO₂', 'ppm'),
      tout: ui.read('На улице', '°C'), occ: ui.read('Людей', ''), p: ui.read('Мощность', 'кВт'), e: ui.read('Энергия', 'кВт·ч'), comf: ui.read('Комфорт', '%'),
    };
    const a = { h: ui.act('Нагрев'), c: ui.act('Охлаждение'), f: ui.act('Вентиляция'), u: ui.act('Увлажнение') };
    /* ---------- управление ---------- */
    const log = ui.log(120);
    const seasonSeg = ui.seg([['winter', 'Зима'], ['summer', 'Лето']], season, (v) => { season = v; reset(); });
    const ctlSeg = ui.seg([['onoff', 'Двухпоз.'], ['pid', 'ПИД'], ['intelligent', 'Интеллект.']], ctlName, (v) => { ctlName = v; reset(); });
    const peopleSl = ui.slider('Людей на занятиях', { min: 0, max: 30, value: peak, onInput: (v) => { peak = v; L.sc.peak = v; } });
    const winBtn = ui.btn('Открыть окно на 15 мин', () => {
      const th = L.t / 3600;
      L.sc.windows.push([th, th + 0.25]);
      log.add(hm(L.t / 60), 'Окно открыто на 15 минут (возмущение)', true);
    });
    const fCO2 = ui.switch('Залипание датчика CO₂', false, (on) => toggleFault('co2', 'stuck', on, 'залипание датчика CO₂'));
    const fT = ui.switch('Обрыв датчика температуры', false, (on) => toggleFault('temperature', 'dropout', on, 'обрыв датчика температуры'));
    function toggleFault(sensor, kind, on, label) {
      const th = L.t / 3600, f = L.sc.faults.find((x) => x.sensor === sensor && x.end > th);
      if (on && !f) L.sc.faults.push({ sensor, kind, start: th, end: 1e9 });
      if (!on && f) f.end = th;
      log.add(hm(L.t / 60), (on ? 'Внесена неисправность: ' : 'Устранена неисправность: ') + label, true);
    }
    const metricSeg = ui.seg([['T', 'Температура'], ['RH', 'Влажность'], ['CO2', 'CO₂'], ['P', 'Мощность']], metric, (v) => { metric = v; setChart(); }, true);
    const chartDefs = {
      T: { series: [{ label: 'Воздух', color: C.ink, width: 1.6 }, { label: 'Уставка', color: C.accent, dash: [5, 4], width: 1.2 }, { label: 'Улица', color: C.ink4, width: 1.2, noScale: true }], unit: '°C' },
      RH: { series: [{ label: 'Влажность', color: C.ink, width: 1.6 }], unit: '%', hl: [{ y: 30, label: '30 %' }, { y: 60, label: '60 %' }] },
      CO2: { series: [{ label: 'CO₂', color: C.ink, width: 1.6 }], unit: 'ppm', hl: [{ y: 1000, label: '1000 ppm', color: C.accent }] },
      P: { series: [{ label: 'Мощность', color: C.ink, width: 1.2, fill: 'rgba(28,28,27,.06)' }], unit: 'кВт' },
    };
    const xFormat = (x) => hm(x * 60);
    const xTicks = (x0, x1) => { const out = []; for (let t = Math.ceil(x0 / 3) * 3; t <= x1; t += 3) out.push(t); return out; };
    const holder = h('div');
    let chart;
    function setChart() {
      const d = chartDefs[metric];
      chart = new Chart({ height: 230, series: d.series, hlines: d.hl || [], yUnit: d.unit, xFormat, xTicks, xSpan: 24, cap: 1500, shade: { label: 'занятия (люди в аудитории)', color: '#f3f3ef' }, minSpan: metric === 'T' ? 4 : 1 });
      holder.innerHTML = '';
      holder.append(chart.el);
      if (hist) {
        const ys = metric === 'T' ? [hist.t, hist.sp, hist.tout] : metric === 'RH' ? [hist.rh] : metric === 'CO2' ? [hist.co2] : [hist.p];
        chart.set(hist.x, ys, hist.occ);
      }
      requestAnimationFrame(() => chart.draw());
    }

    const cmpBox = h('div', null, ui.note('Сравнение выполняет три полных суточных эксперимента для текущего сезона и числа людей (8640 шагов по 10 с на каждый регулятор).'));
    const cmpBtn = ui.btn('Сравнить регуляторы за сутки', () => compare(), 'primary');

    api.add(
      ui.panel('Помещение', 8, scene),
      ui.panel('Показания датчиков', 4, ui.reads(r.t, r.sp, r.rh, r.co2, r.tout, r.occ, r.p, r.e, r.comf)),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Исполнительные устройства'), h('div', { class: 'acts' }, a.h, a.c, a.f, a.u),
        h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Режим и возмущения'),
        h('div', { class: 'ctl' }, ui.field('Сезон', seasonSeg), ui.field('Регулятор', ctlSeg), peopleSl, winBtn, fCO2, fT)),
      h('div', { class: 'panel s8' }, h('div', { class: 'ptitle' }, 'Графики за сутки', h('span', { class: 'r' }, metricSeg)), holder),
      ui.panel('Журнал контроллера', 5, log),
      h('div', { class: 'panel s7' }, h('div', { class: 'ptitle' }, 'Сравнение регуляторов', h('span', { class: 'r' }, cmpBtn)), cmpBox),
    );

    function reset() {
      L = new MC.Loop(ctlName, season, peak);
      hist = { x: [], t: [], sp: [], tout: [], rh: [], co2: [], p: [], occ: [] };
      lastEv = 0;
      fCO2.checked = false; fT.checked = false;
      log.clear();
      log.add('00:00', `Старт: ${season === 'winter' ? 'зимний' : 'летний'} рабочий день, регулятор — ${NAMES[ctlName].toLowerCase()}`);
      shownPeople = -1;
      sample();
      setChart();
    }
    function sample() {
      const st = L.plant.s;
      hist.x.push(L.t / 3600); hist.t.push(st.ta); hist.sp.push(L.ctl.sp); hist.tout.push(L.d.t_out); hist.rh.push(L.plant.rh);
      hist.co2.push(st.co2); hist.p.push(L.bank.power() / 1000); hist.occ.push(L.d.occupants > 0);
      for (const k in hist) if (hist[k].length > 1500) hist[k].shift();
      if (chart) {
        const ys = metric === 'T' ? [st.ta, L.ctl.sp, L.d.t_out] : metric === 'RH' ? [L.plant.rh] : metric === 'CO2' ? [st.co2] : [L.bank.power() / 1000];
        chart.push(L.t / 3600, ys, L.d.occupants > 0);
      }
    }
    function tick() {
      for (let i = 0; i < 6; i++) L.step();
      sample();
      const ev = L.ctl.events;
      while (lastEv < ev.length) { const [t, msg] = ev[lastEv++]; log.add(hm(t / 60), msg, /окн|отказ|восстан/.test(msg)); }
    }
    function render() {
      const st = L.plant.s, m = L.metrics(), d = L.d, b = L.bank, meas = L.meas;
      const day = Math.floor(L.t / 86400) + 1;
      api.clock(`день ${day} · ${hm(L.t / 60)}`);
      r.t.set(fmt(st.ta), Math.abs(st.ta - L.ctl.comfortSp) > 1 && d.occupants > 0);
      r.sp.set(fmt(L.ctl.sp)); r.rh.set(fmt(L.plant.rh, 0), L.plant.rh < 30 || L.plant.rh > 60); r.co2.set(fmt(st.co2, 0), st.co2 > 1000);
      r.tout.set(fmt(d.t_out)); r.occ.set(String(d.occupants)); r.p.set(fmt(b.power() / 1000, 2)); r.e.set(fmt(m.kwh, 1)); r.comf.set(m.all ? fmt(m.all, 0) : (L.m.occ ? '0' : '—'));
      a.h.set(b.heater.level, fmt(b.heater.level * 8, 1) + ' кВт');
      a.c.set(b.cooler.level, fmt(b.cooler.level * 7, 1) + ' кВт');
      a.f.set(b.fan.level, fmt(b.fan.level * 1080, 0) + ' м³/ч');
      a.u.set(b.hum.level, fmt(b.hum.level * 2.5, 2) + ' кг/ч');
      // сцена
      g.tout.textContent = fmt(d.t_out) + '°';
      const sunUp = d.solar > 1;
      g.sun.setAttribute('fill', sunUp ? C.accentSoft : 'none'); g.sun.setAttribute('stroke', sunUp ? C.accent : C.ink4);
      const open = d.window;
      g.sash.setAttribute('x2', open ? 70 : 110); g.sash.setAttribute('y2', open ? 200 : 230);
      g.draft.setAttribute('opacity', open ? 1 : 0);
      g.heatWaves.setAttribute('opacity', b.heater.level.toFixed(2));
      g.coldWaves.setAttribute('opacity', b.cooler.level.toFixed(2));
      g.airIn.setAttribute('opacity', Math.min(1, b.fan.level * 1.5).toFixed(2));
      const tm = meas.t, hm2 = meas.rh, cm = meas.co2;
      g.sens.textContent = `${Number.isNaN(tm) ? 'обрыв' : fmt(tm) + '°'}  ${fmt(hm2, 0)}%  ${fmt(cm, 0)}ppm`;
      g.sensorDot.setAttribute('fill', L.ctl.alarms.size ? C.accent : C.ink);
      g.mode.textContent = 'режим: ' + L.ctl.mode;
      const al = [...L.ctl.alarms].map((x) => ({ T: 'датчик T', CO2: 'датчик CO₂', WINDOW: 'открыто окно' }[x]));
      g.alarm.textContent = al.length ? 'тревога: ' + al.join(', ') : '';
      g.tbig.textContent = fmt(st.ta) + '°';
      g.tsub.textContent = `уставка ${fmt(L.ctl.sp)} °C · ${hm(L.t / 60)}`;
      if (d.occupants !== shownPeople) {
        shownPeople = d.occupants;
        g.people.innerHTML = '';
        const n = Math.min(20, d.occupants);
        for (let i = 0; i < n; i++) g.people.append(person(240 + (i % 10) * 30, 268 + Math.floor(i / 10) * 44 - (i % 2) * 4));
        if (d.occupants > 20) g.people.append(s('text', { x: 545, y: 256, 'font-size': 11, fill: C.ink3 }, `+${d.occupants - 20}`));
      }
      if (chart) chart.draw();
    }
    function idle(dt) {
      if (!L) return;
      fanAngle = (fanAngle + L.bank.fan.level * dt * 0.9) % 360;
      g.fan.setAttribute('transform', `translate(330 40) rotate(${fanAngle.toFixed(1)})`);
      steam += dt * 0.03;
      const lv = L.bank.hum.level;
      if (lv > 0.02) {
        if (!g.steam.childNodes.length) for (let i = 0; i < 6; i++) g.steam.append(s('circle', { r: 2.2, fill: 'none', stroke: C.accent }));
        g.steam.childNodes.forEach((c, i) => { const ph = (steam + i * 7) % 42; c.setAttribute('cx', 579 + Math.sin((steam + i) / 5) * 4); c.setAttribute('cy', 266 - ph); c.setAttribute('opacity', (lv * (1 - ph / 42)).toFixed(2)); });
      } else g.steam.innerHTML = '';
    }
    function compare() {
      const res = {};
      for (const n of ['onoff', 'pid', 'intelligent']) {
        const loop = new MC.Loop(n, season, peak);
        for (let k = 0; k < 8640; k++) loop.step();
        res[n] = loop.metrics();
      }
      const rows = [
        ['Комфорт по всем параметрам, %', 'all', 1, 'max'], ['Температура в норме, %', 't', 1, 'max'], ['Влажность в норме, %', 'rh', 1, 'max'],
        ['CO₂ ≤ 1000 ppm, %', 'co2', 1, 'max'], ['Макс. CO₂, ppm', 'co2max', 0, 'min'], ['Электроэнергия за сутки, кВт·ч', 'kwh', 1, 'min'],
        ['Пиковая мощность, кВт', 'peakKw', 1, 'min'], ['Включений нагревателя', 'hstarts', 0, 'min'], ['Пусков компрессора', 'cstarts', 0, 'min'],
      ];
      const keys = ['onoff', 'pid', 'intelligent'];
      const body = rows.map(([label, k, d, best]) => {
        const vals = keys.map((n) => res[n][k]);
        const bv = best === 'max' ? Math.max(...vals) : Math.min(...vals);
        return [label, ...keys.map((n) => h('td', { class: res[n][k] === bv ? 'best' : '' }, fmt(res[n][k], d)))];
      });
      const save = (x) => fmt(100 * (1 - res.intelligent.kwh / res[x].kwh), 1);
      // столбцы энергии
      const maxE = Math.max(...keys.map((k) => res[k].kwh));
      const bars = h('div', { style: 'display:grid;gap:8px;margin-top:16px' }, keys.map((k) =>
        h('div', { style: 'display:grid;grid-template-columns:130px 1fr 70px;gap:10px;align-items:center;font-size:12.5px' },
          h('span', { class: 'muted' }, NAMES[k]),
          h('div', { style: 'height:10px;background:' + C.line2 }, h('div', { style: `height:10px;width:${(res[k].kwh / maxE * 100).toFixed(1)}%;background:${COL[k]}` })),
          h('span', { class: 'mono', style: 'text-align:right' }, fmt(res[k].kwh, 1) + ' кВт·ч'))));
      cmpBox.innerHTML = '';
      cmpBox.append(ui.table(['Показатель (' + (season === 'winter' ? 'зима' : 'лето') + ', ' + peak + ' чел.)', ...keys.map((k) => NAMES[k])], body), bars,
        ui.note(`Экономия электроэнергии интеллектуального регулятора: <b>${save('onoff')} %</b> относительно двухпозиционного и <b>${save('pid')} %</b> относительно ПИД.`));
    }
    reset();
    return { tick, render, reset: () => { reset(); }, idle };
  },
});
