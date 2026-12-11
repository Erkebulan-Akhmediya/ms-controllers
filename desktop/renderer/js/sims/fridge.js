'use strict';
SIMS.push({
  id: 'fridge', num: '03', group: 'Концепт-проекты', kanji: '冷', nav: 'Умный холодильник',
  title: 'Умный холодильник',
  short: 'Инверторный компрессор с ПИ-регулированием, контроль двери, весы на полках, сроки годности и датчик газов порчи.',
  desc: 'ЛР 3, концепт-проект «умный дом». Две камеры, один инверторный компрессор и заслонка. Тензодатчики полок и камеры ведут учёт продуктов, датчик летучих органических соединений замечает порчу, приложение получает уведомления и список покупок.',
  tags: { 'Датчики': 'DS18B20 в камерах, SHT31, SGP40 (газы), датчики Холла дверей, тензодатчики + HX711', 'Исполнительные устройства': 'инверторный компрессор, воздушная заслонка, вентиляторы, зуммер, дисплей' },
  tickMs: 100,
  doc: `<h3>Модель</h3>
<p>Холодильная камера (уставка +4 °C) и морозильная (−18 °C) теряют холод через стенки пропорционально разнице с температурой кухни, открытая дверь многократно ускоряет теплообмен. Компрессор охлаждает морозильную камеру, часть холодного воздуха через заслонку подаётся в холодильную.</p>
<h3>Режимы управления</h3>
<ul><li><b>Обычный термостат</b>: компрессор работает на полной скорости, включается при +5,5 °C и выключается при +2,5 °C, заслонка открыта постоянно на 35 %.</li>
<li><b>Умный</b>: ПИ-регулятор по морозильной камере задаёт частоту инверторного компрессора (20–100 %), второй ПИ-регулятор управляет заслонкой по холодильной камере. После закрытия двери и загрузки тёплых продуктов включается кратковременное усиленное охлаждение.</li></ul>
<p>Мощность компрессора P = 8 + 112·u<sup>1,5</sup> Вт: на низкой скорости инверторный компрессор тратит меньше энергии на единицу холода, а каждый пуск обычного компрессора добавляет потери на разгон.</p>
<h3>Учёт продуктов</h3>
<p>Масса продуктов на полках известна по тензодатчикам, сроки годности — из чеков или по распознаванию камерами. Если продукт закончился (осталось меньше 20 %), он попадает в список покупок; если истёк срок — приходит уведомление, а датчик газов SGP40 подтверждает порчу ростом индекса VOC. При нагреве камеры выше +6 °C срок годности расходуется вдвое быстрее.</p>`,
  build(api) {
    let st, mode = 'smart', troom = 24, family = true;
    const PRODUCTS = [['Молоко', 1000, 72], ['Кефир', 900, 60], ['Сыр', 400, 240], ['Йогурт', 500, 30], ['Курица', 1200, 40], ['Овощи', 1500, 120], ['Масло', 200, 400], ['Яйца', 600, 300]];
    const r = { tf: ui.read('Холодильная', '°C', { big: true }), tz: ui.read('Морозильная', '°C', { big: true }), comp: ui.read('Компрессор', '%'), damp: ui.read('Заслонка', '%'),
      p: ui.read('Мощность', 'Вт'), e: ui.read('Энергия за сутки', 'кВт·ч'), door: ui.read('Дверь', ''), voc: ui.read('Индекс VOC', ''), starts: ui.read('Пусков компрессора', '') };
    const scene = s('svg', { viewBox: '0 0 300 420', class: 'scene', style: 'max-height:440px' });
    const shelves = s('g'), doorG = s('g'), fan = s('g');
    scene.append(s('rect', { x: 0, y: 0, width: 300, height: 420, fill: '#fff' }),
      s('rect', { x: 50, y: 10, width: 200, height: 400, fill: '#fff', stroke: C.ink, 'stroke-width': 1.5, rx: 6 }),
      s('line', { x1: 50, y1: 130, x2: 250, y2: 130, stroke: C.ink, 'stroke-width': 1.5 }), shelves, doorG, fan);
    const shopping = h('div', { class: 'chips' });
    const inv = h('div');
    const log = ui.log(60);
    const chart = api.chart({ height: 220, series: [{ label: 'Холодильная камера', color: C.ink, width: 1.5 }, { label: 'Морозильная камера', color: C.ink3, width: 1.3 }, { label: 'Компрессор, % / 10', color: C.accent, width: 1 }],
      xFormat: (x) => hm(x), xSpan: 720, cap: 1500, shade: { label: 'дверь открыта', color: C.accentSoft }, hlines: [{ y: 4, label: '+4 °C' }, { y: -18, label: '−18 °C' }] });
    const modeSeg = ui.seg([['smart', 'Умный (инвертор)'], ['simple', 'Термостат']], mode, (v) => { mode = v; reset(); });
    const doorBtn = ui.btn('Открыть дверь', () => { st.door = st.door ? 0 : 999; st.doorManual = !!st.door; });
    api.add(
      ui.panel('Холодильник', 4, scene),
      h('div', { class: 'panel s8' }, h('div', { class: 'ptitle' }, 'Состояние'), ui.reads(r.tf, r.tz, r.comp, r.damp, r.p, r.e, r.door, r.voc, r.starts),
        h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Продукты (тензодатчики полок)'), inv,
        h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Список покупок в приложении'), shopping),
      ui.panel('Температура в камерах', 8, chart.el),
      h('div', { class: 'panel s4' }, h('div', { class: 'ptitle' }, 'Управление'), h('div', { class: 'ctl' },
        ui.field('Режим', modeSeg),
        ui.slider('Температура на кухне', { min: 16, max: 35, value: troom, unit: '°C', onInput: (v) => { troom = v; } }),
        ui.switch('Семья пользуется холодильником', family, (v) => { family = v; }),
        h('div', { class: 'row' }, doorBtn, ui.btn('Положить покупки', () => restock()))),
        h('div', { class: 'hr' }), h('div', { class: 'ptitle' }, 'Уведомления'), log),
    );
    function reset() {
      st = { t: 6 * 60, tf: 4, tz: -18, u: 0.2, d: 0.3, on: true, door: 0, doorManual: false, iz: 0.15, idmp: 0.3, boost: 0, energy: 0, starts: 0, dayE: [], rng: Rng(9), alarm: false, voc: 50,
        items: PRODUCTS.map(([n, w, hrs]) => ({ n, w0: w, w, hrs, warned: false })), heatLoad: 0 };
      chart.clear(); log.clear();
    }
    function restock() {
      for (const it of st.items) if (it.w < 0.2 * it.w0 || it.hrs <= 0) { it.w = it.w0; it.hrs = PRODUCTS.find((p) => p[0] === it.n)[2]; it.warned = false; }
      st.heatLoad += 3; st.door = Math.max(st.door, 2);
      log.add(hm(st.t), 'Загружены покупки: камера нагреется, включено усиленное охлаждение', true);
      if (mode === 'smart') st.boost = 30;
    }
    function tick() {
      const rr = st.rng, hour = (st.t / 60) % 24;
      // открывания двери членами семьи
      if (family && !st.doorManual && !st.door && hour >= 7 && hour < 23 && rr() < 0.05) st.door = rr.int(1, 3);
      if ([8, 13, 19].includes(Math.floor(hour)) && st.t % 60 === 0 && family) for (const it of st.items) if (rr() < 0.5) it.w = Math.max(0, it.w - it.w0 * (0.1 + rr() * 0.25));
      const open = st.door > 0;
      // управление
      let u, d;
      if (mode === 'smart') {
        const ez = st.tz - (-18) + (st.boost ? 1.5 : 0), ef = st.tf - 4 + (st.boost ? 1 : 0);
        st.iz = clamp(st.iz + 0.004 * ez, 0, 1); st.idmp = clamp(st.idmp + 0.01 * ef, 0.05, 1);
        u = clamp(0.25 * ez + st.iz, 0, 1); d = clamp(0.4 * ef + st.idmp, 0.05, 1);
        if (!st.on && u > 0.25) { st.on = true; st.starts++; } else if (st.on && u < 0.12) st.on = false;
        u = st.on ? Math.max(0.2, u) : 0;
        if (st.boost) st.boost--;
      } else {
        if (!st.on && st.tf > 5.5) { st.on = true; st.starts++; } else if (st.on && st.tf < 2.5) st.on = false;
        u = st.on ? 1 : 0; d = 0.35;
      }
      st.u = u; st.d = d;
      // объект
      const kd = open ? 0.12 : 0;
      st.tf += 0.004 * (troom - st.tf) + kd * (troom - st.tf) - 0.8 * u * d + st.heatLoad * 0.1;
      st.tz += 0.003 * (troom - st.tz) + (open ? 0.01 : 0) * (troom - st.tz) - 1.2 * u * (1 - 0.5 * d);
      st.heatLoad *= 0.9;
      const p = st.on ? 8 + 112 * Math.pow(u, 1.5) : 0;
      st.energy += p / 60 / 1000 + (mode === 'simple' && st.on && st.prevOn === false ? 0.0005 : 0);
      st.prevOn = st.on; st.p = p;
      // продукты, газы, тревоги
      for (const it of st.items) {
        if (it.w <= 0) continue;
        it.hrs -= (st.tf > 6 ? 2 : 1) / 60;
        if (it.hrs <= 0 && !it.warned) { it.warned = true; log.add(hm(st.t), `${it.n}: истёк срок годности`, true); }
      }
      const spoiled = st.items.filter((it) => it.hrs <= 0 && it.w > 0).length;
      st.voc += ((50 + 120 * spoiled) - st.voc) * 0.02;
      if (open) {
        st.door--;
        if (st.door === 2 && st.doorManual) log.add(hm(st.t), 'Дверь открыта больше 2 мин: зуммер и уведомление на телефон', true);
      } else st.doorManual = false;
      if (st.tf > 8 && !st.alarm) { st.alarm = true; log.add(hm(st.t), `Холодильная камера нагрелась до ${fmt(st.tf)} °C`, true); }
      if (st.tf < 6) st.alarm = false;
      chart.push(st.t, [st.tf, st.tz, u * 10], open);
      st.t++;
      if (st.t % 1440 === 0) { st.dayE.push(st.energy); }
    }
    function render() {
      const days = (st.t - 6 * 60) / 1440;
      api.clock(`день ${Math.floor(st.t / 1440) + 1} · ${hm(st.t)}`);
      r.tf.set(fmt(st.tf), st.tf > 6 || st.tf < 0); r.tz.set(fmt(st.tz), st.tz > -15);
      r.comp.set(st.on ? fmt(st.u * 100, 0) : 'выкл'); r.damp.set(fmt(st.d * 100, 0)); r.p.set(fmt(st.p, 0));
      r.e.set(days > 0.05 ? fmt(st.energy / days, 2) : '—'); r.door.set(st.door > 0 ? 'открыта' : 'закрыта', st.door > 0); r.voc.set(fmt(st.voc, 0), st.voc > 150); r.starts.set(String(st.starts));
      // сцена
      shelves.innerHTML = '';
      const pos = [[70, 160], [130, 160], [190, 160], [70, 240], [130, 240], [190, 240], [70, 320], [130, 320]];
      shelves.append(...[200, 280, 360].map((y) => s('line', { x1: 56, y1: y, x2: 244, y2: y, stroke: C.ink4 })));
      st.items.forEach((it, i) => {
        const [x, y] = pos[i], hgt = 34 * clamp(it.w / it.w0, 0, 1), bad = it.hrs <= 0 && it.w > 0;
        shelves.append(s('rect', { x, y: y + 38 - hgt, width: 42, height: Math.max(1, hgt), fill: bad ? C.accent : it.w < 0.2 * it.w0 ? C.line : C.ink2 }),
          s('text', { x: x + 21, y: y + 2, 'text-anchor': 'middle', 'font-size': 9.5, fill: bad ? C.accent : C.ink3 }, it.n));
      });
      shelves.append(s('text', { x: 150, y: 60, 'text-anchor': 'middle', 'font-size': 26, 'font-weight': 300, fill: C.ink, 'font-family': 'PlexMono' }, fmt(st.tz) + '°'),
        s('text', { x: 150, y: 80, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, 'морозильная'),
        s('text', { x: 150, y: 396, 'text-anchor': 'middle', 'font-size': 10.5, fill: C.ink3 }, `холодильная ${fmt(st.tf)}°`));
      doorG.innerHTML = '';
      if (st.door > 0) doorG.append(s('path', { d: 'M250 130 L292 150 L292 400 L250 410', fill: 'rgba(208,57,43,.06)', stroke: C.accent, 'stroke-width': 1.5 }),
        s('text', { x: 286, y: 124, 'text-anchor': 'end', 'font-size': 11, fill: C.accent }, 'дверь открыта'));
      fan.innerHTML = '';
      if (st.on) fan.append(s('text', { x: 236, y: 30, 'text-anchor': 'end', 'font-size': 10.5, fill: C.accent }, `компрессор ${fmt(st.u * 100, 0)} %`));
      inv.innerHTML = '';
      inv.append(ui.table(['Продукт', 'Масса, г', 'Осталось', 'Срок, ч'], st.items.map((it) => [it.n, fmt(it.w, 0), fmt(100 * it.w / it.w0, 0) + ' %',
        h('td', { class: it.hrs <= 0 && it.w > 0 ? 'best' : '' }, it.w <= 0 ? '—' : it.hrs <= 0 ? 'истёк' : fmt(it.hrs, 0))])));
      shopping.innerHTML = '';
      const need = st.items.filter((it) => it.w < 0.2 * it.w0 || (it.hrs <= 0 && it.w > 0));
      if (!need.length) shopping.append(h('span', { class: 'muted', style: 'font-size:12.5px' }, 'Пусто — всё есть'));
      for (const it of need) shopping.append(h('span', { class: 'chip on' }, it.n));
    }
    reset();
    return { tick, render, reset };
  },
});
