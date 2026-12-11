'use strict';
SIMS.push({
  id: 'watch', num: '04', group: 'Концепт-проекты', kanji: '時', nav: 'Умные часы',
  title: 'Умные часы: мониторинг здоровья',
  short: 'Пульс по фотоплетизмограмме, SpO₂, шаги, обнаружение падения с вызовом помощи и выявление нерегулярного ритма.',
  desc: 'ЛР 4, концепт-проект «умная жизнь». Оптический датчик снимает пульсовую волну, акселерометр считает шаги и замечает падение. Если пользователь не отвечает 30 секунд, часы сами отправляют вызов с координатами.',
  tags: { 'Датчики': 'MAX86141 (PPG, SpO₂), BMI270 (IMU), BMP390, MAX30208, GNSS', 'Исполнительные устройства': 'AMOLED-дисплей, вибромотор, динамик, модем LTE-M' },
  tickMs: 1000,
  speeds: [1, 2, 5, 20, 60],
  doc: `<h3>Сигналы</h3>
<p>Пульс вычисляется по фотоплетизмограмме (PPG) — изменению отражения зелёного света от кожи с каждым ударом сердца. Насыщение крови кислородом SpO₂ — по отношению красного и ИК-сигналов. Акселерометр BMI270 считает шаги и определяет вид активности; удар с ускорением больше 3g и последующая неподвижность означают падение.</p>
<h3>Алгоритмы</h3>
<ul><li><b>Падение</b>: часы вибрируют и спрашивают «Вы в порядке?». Если ответа нет 30 секунд, по LTE-M отправляются вызов 112 и SMS доверенным контактам с координатами GNSS.</li>
<li><b>Нерегулярный ритм</b>: если интервалы между ударами (RR) меняются больше чем на 15 % дольше минуты, приходит уведомление записать ЭКГ (одно отведение, MAX30003).</li>
<li><b>Высокий пульс в покое</b>: больше 110 уд/мин дольше 10 минут без активности.</li>
<li><b>Энергосбережение</b>: GNSS включается только при беге, экран — по жесту поднятия руки, данные передаются на смартфон по BLE пакетами раз в 15 минут.</li></ul>`,
  build(api) {
    let st, act = 'walk', arr = false;
    const HR = { sleep: 55, rest: 72, walk: 104, run: 152 }, CAD = { sleep: 0, rest: 0, walk: 1.75, run: 2.7 }, STRIDE = { walk: 0.74, run: 1.1 };
    const r = { hr: ui.read('Пульс', 'уд/мин', { big: true }), spo2: ui.read('SpO₂', '%'), steps: ui.read('Шаги', ''), dist: ui.read('Дистанция', 'км'),
      kcal: ui.read('Энергия', 'ккал'), bat: ui.read('Аккумулятор', '%'), skin: ui.read('Температура кожи', '°C'), link: ui.read('Связь', '') };
    const face = s('svg', { viewBox: '0 0 260 260', class: 'scene', style: 'max-width:300px;margin:0 auto' });
    const ring = s('path', { fill: 'none', stroke: C.accent, 'stroke-width': 6, 'stroke-linecap': 'round' });
    const tTime = s('text', { x: 130, y: 112, 'text-anchor': 'middle', 'font-size': 40, 'font-weight': 300, fill: C.ink, 'font-family': 'PlexMono' });
    const tHr = s('text', { x: 130, y: 146, 'text-anchor': 'middle', 'font-size': 16, fill: C.ink2, 'font-family': 'PlexMono' });
    const tSteps = s('text', { x: 130, y: 170, 'text-anchor': 'middle', 'font-size': 12, fill: C.ink3 });
    const tMsg = s('text', { x: 130, y: 196, 'text-anchor': 'middle', 'font-size': 12, fill: C.accent });
    const tMsg2 = s('text', { x: 130, y: 212, 'text-anchor': 'middle', 'font-size': 11, fill: C.accent });
    face.append(s('circle', { cx: 130, cy: 130, r: 124, fill: '#fff', stroke: C.ink, 'stroke-width': 2 }), s('circle', { cx: 130, cy: 130, r: 106, fill: 'none', stroke: C.line2, 'stroke-width': 6 }),
      ring, tTime, tHr, tSteps, tMsg, tMsg2);
    const okBtn = ui.btn('Я в порядке', () => { if (st.fall > 0) { st.fall = 0; log.add(hm(st.t / 60), 'Пользователь подтвердил, что всё в порядке'); } }, 'accent');
    okBtn.disabled = true;
    const log = ui.log(60);
    const ppg = api.chart({ height: 150, series: [{ label: 'PPG', color: C.ink, width: 1.4 }], xFormat: (x) => fmt(x % 60, 0) + ' с', xSpan: 8, cap: 260, yPad: 0.15 });
    const hrc = api.chart({ height: 150, series: [{ label: 'Пульс', color: C.accent, width: 1.5 }, { label: 'SpO₂', color: C.ink3, width: 1.2 }], xFormat: (x) => hm(x / 60), xSpan: 900, cap: 1000 });
    const actSeg = ui.seg([['sleep', 'Сон'], ['rest', 'Покой'], ['walk', 'Ходьба'], ['run', 'Бег']], act, (v) => { act = v; log.add(hm(st.t / 60), 'Активность: ' + { sleep: 'сон', rest: 'покой', walk: 'ходьба', run: 'бег (GNSS включён)' }[v]); });
    api.add(
      ui.panel('Циферблат', 4, face, h('div', { class: 'row', style: 'justify-content:center;margin-top:10px' }, okBtn)),
      ui.panel('Показатели', 8, ui.reads(r.hr, r.spo2, r.steps, r.dist, r.kcal, r.bat, r.skin, r.link)),
      ui.panel('Пульсовая волна (PPG), 8 с', 6, ppg.el),
      ui.panel('Пульс и SpO₂, 15 мин', 6, hrc.el),
      h('div', { class: 'panel s5' }, h('div', { class: 'ptitle' }, 'Сценарий'), h('div', { class: 'ctl' },
        ui.field('Активность', actSeg),
        ui.switch('Нерегулярный сердечный ритм', arr, (v) => { arr = v; st.irr = 0; }),
        h('div', { class: 'row' }, ui.btn('Падение', () => fall(), 'primary'), ui.btn('Зарядить', () => { st.bat = 100; log.add(hm(st.t / 60), 'Часы заряжены'); })))),
      ui.panel('Уведомления', 7, log),
    );
    function reset() {
      st = { t: 7.5 * 3600, hr: 72, spo2: 97, steps: 0, dist: 0, kcal: 0, bat: 84, skin: 33.2, phase: 0, rng: Rng(4), fall: 0, irr: 0, irrSent: false, highHr: 0, rr: 0.8, sos: false };
      ppg.clear(); hrc.clear(); log.clear();
      act = 'walk'; actSeg.value = act;
    }
    function fall() {
      st.fall = 30; act = 'rest'; actSeg.value = 'rest'; st.sos = false;
      log.add(hm(st.t / 60), 'Акселерометр: удар 4,2g и неподвижность — подозрение на падение', true);
    }
    function tick() {
      const rr = st.rng;
      const target = HR[act] + (st.fall > 0 ? 25 : 0);
      st.hr += (target - st.hr) / 20 + rr.gauss(0, 0.8);
      st.spo2 += ((act === 'sleep' ? 95 : 97.5) - st.spo2) / 30 + rr.gauss(0, 0.15);
      st.skin += ((act === 'run' ? 34.6 : act === 'sleep' ? 34 : 33.2) - st.skin) / 300;
      const cad = CAD[act] * (st.fall > 0 ? 0 : 1);
      const stepNow = cad ? rr.poisson(cad) : 0;
      st.steps += stepNow; st.dist += stepNow * (STRIDE[act] || 0) / 1000;
      st.kcal += Math.max(0.018, (st.hr - 60) * 0.0028);
      st.bat = Math.max(0, st.bat - (act === 'run' ? 0.0028 : 0.00056) - (st.sos ? 0.003 : 0));
      // пульсовая волна: 25 отсчётов в секунду
      for (let k = 0; k < 25; k++) {
        const t = st.t + k / 25;
        st.phase += 1 / 25 / st.rr;
        if (st.phase >= 1) { st.phase -= 1; const base = 60 / st.hr; st.rr = arr ? base * (1 + rr.gauss(0, 0.22)) : base * (1 + rr.gauss(0, 0.02)); st.rr = clamp(st.rr, 0.3, 2); }
        const ph = st.phase;
        const wave = Math.exp(-Math.pow((ph - 0.15) / 0.07, 2)) + 0.35 * Math.exp(-Math.pow((ph - 0.45) / 0.1, 2)) + (act === 'run' ? rr.gauss(0, 0.06) : rr.gauss(0, 0.015));
        ppg.push(t, [wave]);
      }
      // алгоритмы
      if (arr) { if (++st.irr === 60 && !st.irrSent) { st.irrSent = true; log.add(hm(st.t / 60), 'Обнаружен нерегулярный ритм дольше минуты — запишите ЭКГ (одно отведение)', true); } } else st.irrSent = false;
      if ((act === 'rest' || act === 'sleep') && st.hr > 110) { if (++st.highHr === 600) log.add(hm(st.t / 60), 'Высокий пульс в покое дольше 10 минут', true); } else st.highHr = 0;
      if (st.fall > 0) { st.fall--; if (st.fall === 0) { st.sos = true; log.add(hm(st.t / 60), 'Нет ответа 30 с: вызов 112 и SMS контактам, координаты 43.2389° N, 76.8897° E', true); } }
      if (st.bat < 15 && !st.lowBat) { st.lowBat = true; log.add(hm(st.t / 60), 'Заряд ниже 15 %: включён режим энергосбережения'); }
      if (st.bat > 20) st.lowBat = false;
      if (st.t % 900 === 0) log.add(hm(st.t / 60), 'Синхронизация со смартфоном по BLE: отправлено 15 минут данных');
      if (st.t % 5 === 0) hrc.push(st.t, [st.hr, st.spo2]);
      st.t++;
    }
    function render() {
      api.clock(hm(st.t / 60) + ':' + pad(Math.floor(st.t % 60)));
      r.hr.set(fmt(st.hr, 0), st.hr > 140); r.spo2.set(fmt(st.spo2, 0), st.spo2 < 94); r.steps.set(String(st.steps)); r.dist.set(fmt(st.dist, 2)); r.kcal.set(fmt(st.kcal, 0));
      r.bat.set(fmt(st.bat, 0), st.bat < 15); r.skin.set(fmt(st.skin)); r.link.set(st.sos ? 'LTE · SOS' : act === 'run' ? 'BLE + GNSS' : 'BLE', st.sos);
      tTime.textContent = hm(st.t / 60);
      tHr.textContent = `♥ ${fmt(st.hr, 0)}   SpO₂ ${fmt(st.spo2, 0)}%`;
      tSteps.textContent = `${st.steps} / 10 000 шагов · ${fmt(st.bat, 0)} %`;
      const frac = clamp(st.steps / 10000, 0, 0.9999), a = frac * 2 * Math.PI - Math.PI / 2;
      ring.setAttribute('d', `M130 24 A106 106 0 ${frac > 0.5 ? 1 : 0} 1 ${130 + 106 * Math.cos(a)} ${130 + 106 * Math.sin(a)}`);
      tMsg.textContent = st.fall > 0 ? `Вы упали? Вызов через ${st.fall} с` : st.sos ? 'Помощь вызвана' : arr && st.irr >= 60 ? 'Нерегулярный ритм' : '';
      tMsg2.textContent = st.sos ? 'координаты отправлены' : '';
      okBtn.disabled = !(st.fall > 0);
    }
    reset();
    return { tick, render, reset };
  },
});
