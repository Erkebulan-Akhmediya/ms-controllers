'use strict';
SIMS.push({
  id: 'i2c', num: '06', group: 'Tinkercad', kanji: '通', nav: 'Шлюз I2C',
  title: 'Счётчик и шлюз IoT на шине I2C',
  short: 'Ведущая плата-счётчик передаёт ведомой плате-шлюзу пакет из 15 байт с контрольной суммой: адрес 1, 10 кбит/с.',
  desc: 'ЛР 6, вариант 1: U = 220 В, f = 50 Гц, 50 отсчётов на периоде, адрес ведомой 1, скорость 10 кбит/с. Модель показывает каждый бит кадра I2C, проверку контрольной суммы на ведомой плате и реакцию на помехи и отключение шлюза. Скорость передачи замедлена для наглядности.',
  tags: { 'Ведущая': 'счётчик: A1 — ток, ЖКИ, A4/A5 — SDA/SCL', 'Ведомая': 'шлюз: адрес 1, вывод в монитор порта 9600 бод' },
  tickMs: 1000, speed: 1, speeds: [0.5, 1, 2, 5, 20],
  code: ['labs/lab06_i2c/master_meter/master_meter.ino', 'labs/lab06_i2c/slave_gateway/slave_gateway.ino'],
  doc: `<h3>Пакет данных</h3>
<p>Дробные значения передаются как целые числа с фиксированной точкой. Структура <code>Packet</code> — 15 байт в порядке little-endian:</p>
<ul><li><code>current_mA</code> (2 байта) — ток × 1000;</li><li><code>power_W</code> (2) — мощность, Вт;</li><li><code>energy_mWh</code> (4) — энергия × 10⁶ (мВт·ч);</li>
<li><code>peak_W</code> (2) — пиковая мощность;</li><li><code>seq</code> (4) — номер пакета, по пропускам видно потерянные пакеты;</li><li><code>crc</code> (1) — XOR всех предыдущих байтов.</li></ul>
<h3>Кадр I2C</h3>
<p>START, байт адреса <code>0x02</code> (адрес 1, сдвинутый влево, бит записи 0), подтверждение ACK от ведомой, 15 байт данных с ACK после каждого, STOP. Каждый байт занимает 9 тактов SCL, весь кадр — 146 тактов: при 10 кбит/с это ≈ 14,6 мс. Частоту 10 кГц нельзя задать через <code>Wire.setClock()</code> (регистр TWBR 8-битный), поэтому в скетче включается предделитель: TWPS = 1, TWBR = 198.</p>
<h3>Обработка ошибок</h3>
<p>Если ведомая не отвечает на адрес, <code>Wire.endTransmission()</code> возвращает 2 (NACK на адрес), и ведущая выводит «I2C error 2». Если байт исказился помехой, ведомая плата пересчитывает XOR, видит несовпадение и пишет «Packet error», а пакет отбрасывается.</p>`,
  build(api) {
    let st, P = 2600, khz = 10, noise = 0, online = true;
    const cv = h('canvas', { style: 'width:100%;height:170px;display:block' });
    const dump = h('div');
    const mSer = ui.serial(80), sSer = ui.serial(120);
    const r = { sent: ui.read('Отправлено', 'пакетов'), ok: ui.read('Принято верно', ''), crc: ui.read('Ошибки CRC', ''), nack: ui.read('NACK', ''),
      frame: ui.read('Длительность кадра', 'мс'), load: ui.read('Загрузка шины', '%') };
    let cursor = 0;
    api.add(
      ui.panel('Схема', 12, blockDiagram([{ label: 'Датчик тока', sub: '50 Гц', wire: 'A1' }, { label: 'Ведущая плата', sub: 'счётчик, ЖКИ', accent: true, wire: 'SDA/SCL' }, { label: 'Шина I2C', sub: 'A4–A4, A5–A5, GND', wire: 'адрес 1' }, { label: 'Ведомая плата', sub: 'шлюз IoT', accent: true, wire: 'USART' }, { label: 'Монитор порта', sub: '9600 бод' }])),
      h('div', { class: 'panel s12' }, h('div', { class: 'ptitle' }, 'Последний кадр на шине', h('span', { class: 'r mono' }, 'SCL — верхняя линия, SDA — нижняя')), cv),
      ui.panel('Содержимое пакета', 6, dump),
      ui.panel('Статистика', 6, ui.reads(r.sent, r.ok, r.crc, r.nack, r.frame, r.load), h('div', { class: 'hr' }), h('div', { class: 'ctl' },
        ui.slider('Нагрузка счётчика', { min: 0, max: 4500, step: 50, value: P, unit: 'Вт', onInput: (v) => { P = v; } }),
        ui.field('Скорость шины', ui.seg([['10', '10 кГц'], ['100', '100 кГц'], ['400', '400 кГц']], String(khz), (v) => { khz = +v; }, true)),
        ui.slider('Помехи: вероятность искажения бита', { min: 0, max: 1, step: 0.05, value: noise, unit: '%', format: (v) => fmt(v, 2), onInput: (v) => { noise = v / 100; } }),
        ui.switch('Ведомая плата подключена', online, (v) => { online = v; }))),
      ui.panel('Монитор порта ведущей', 4, mSer),
      ui.panel('Монитор порта ведомой (шлюз)', 8, sSer),
    );
    function reset() {
      st = { seq: 0, kilos: 0, peak: 0, sent: 0, ok: 0, crc: 0, nack: 0, rng: Rng(6), frame: null, lastSeq: 0, t: 0 };
      mSer.clear(); sSer.clear(); sSer.print('IoT gateway: waiting for energy meter data...'); sSer.flush();
    }
    const le = (v, n) => [...Array(n)].map((_, i) => (v >>> (8 * i)) & 255);
    function tick() {
      const rr = st.rng;
      const I = Math.max(0, P / 220 * (1 + rr.gauss(0, 0.004)));
      const Pw = Math.trunc(220 * I);
      if (Pw > st.peak) st.peak = Pw;
      st.kilos += Pw * (40 / 3.6e9);
      st.t += 0.04;
      const p = { current_mA: Math.round(I * 1000) & 0xffff, power_W: Pw & 0xffff, energy_mWh: Math.round(st.kilos * 1e6) >>> 0, peak_W: st.peak & 0xffff, seq: ++st.seq };
      const bytes = [...le(p.current_mA, 2), ...le(p.power_W, 2), ...le(p.energy_mWh, 4), ...le(p.peak_W, 2), ...le(p.seq, 4)];
      bytes.push(bytes.reduce((a, b) => a ^ b, 0));
      // передача: искажения битов
      const sent = [0x02, ...bytes], recv = sent.slice(), flips = [];
      for (let bi = 0; bi < sent.length; bi++) for (let k = 0; k < 8; k++) if (rr() < noise) { recv[bi] ^= 1 << (7 - k); flips.push(bi * 8 + k); }
      const addrOk = online && recv[0] === 0x02;
      st.sent++;
      st.frame = { sent, recv, flips, addrOk, p };
      if (!addrOk) {
        st.nack++;
        mSer.print('I2C error 2', true);
      } else {
        const data = recv.slice(1), c = data.slice(0, 14).reduce((a, b) => a ^ b, 0);
        if (c !== data[14]) { st.crc++; sSer.print('Packet error', true); }
        else {
          st.ok++;
          const rd = (o, n) => data.slice(o, o + n).reduce((a, b, i) => a + b * Math.pow(256, i), 0);
          const line = `#${rd(10, 4)} I=${(rd(0, 2) / 1000).toFixed(3)} A P=${rd(2, 2)} W E=${(rd(4, 4) / 1e6).toFixed(6)} kWh Pmax=${rd(8, 2)} W`;
          if (st.lastSeq && rd(10, 4) !== st.lastSeq + 1) sSer.print(`(пропущено пакетов: ${rd(10, 4) - st.lastSeq - 1})`, true);
          st.lastSeq = rd(10, 4);
          sSer.print(line);
        }
      }
      cursor = 0;
    }
    function drawFrame() {
      const g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, w = cv.clientWidth, hh = 170;
      if (!w) return;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh);
      const F = st.frame;
      if (!F) return;
      const nbits = 2 + F.sent.length * 9 + 2, bw = (w - 20) / nbits, x0 = 10;
      const ySclH = 30, ySclL = 58, ySdaH = 96, ySdaL = 124;
      g.lineWidth = 1.4; g.font = '11px PlexMono, Consolas, monospace'; g.textAlign = 'center';
      // SCL
      g.strokeStyle = C.ink; g.beginPath(); g.moveTo(x0, ySclH);
      let x = x0 + 2 * bw;
      g.lineTo(x, ySclH);
      for (let i = 0; i < F.sent.length * 9; i++) { g.lineTo(x, ySclL); g.lineTo(x + bw / 2, ySclL); g.lineTo(x + bw / 2, ySclH); g.lineTo(x + bw, ySclH); x += bw; }
      g.lineTo(w - 10, ySclH); g.stroke();
      // SDA
      g.beginPath(); g.moveTo(x0, ySdaH); g.lineTo(x0 + bw, ySdaH); g.lineTo(x0 + bw, ySdaL);
      x = x0 + 2 * bw;
      let level = ySdaL;
      const seps = [];
      const flipSet = new Set(F.flips);
      for (let bi = 0; bi < F.sent.length; bi++) {
        const byte = F.recv[bi];
        g.save(); g.fillStyle = bi === 0 ? C.ink3 : C.ink2; g.fillText(bi === 0 ? 'адрес ' + hex(F.sent[0]) : hex(byte), x + 4 * bw, 16); g.restore();
        for (let k = 0; k < 9; k++) {
          const bit = k < 8 ? (byte >> (7 - k)) & 1 : (bi === 0 && !F.addrOk ? 1 : 0);
          const y = bit ? ySdaH : ySdaL;
          if (y !== level) { g.lineTo(x, level); g.lineTo(x, y); level = y; }
          g.lineTo(x + bw, y);
          if (k === 8) { g.save(); g.fillStyle = bit ? C.accent : C.accentSoft; g.globalAlpha = 0.9; g.fillRect(x + 0.5, ySdaL + 6, bw - 1, 6); g.restore(); }
          if (k < 8 && flipSet.has(bi * 8 + k)) { g.save(); g.fillStyle = C.accent; g.fillRect(x + 0.5, ySdaH - 8, bw - 1, 4); g.restore(); }
          x += bw;
        }
        seps.push(x);
      }
      g.lineTo(x, level); g.lineTo(x, ySdaL); g.lineTo(x + bw, ySdaL); g.lineTo(x + bw, ySdaH); g.lineTo(w - 10, ySdaH); g.stroke();
      g.save(); g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); for (const sx of seps) { g.moveTo(sx + 0.5, 20); g.lineTo(sx + 0.5, ySdaL + 14); } g.stroke(); g.restore();
      g.fillStyle = C.ink3; g.textAlign = 'left';
      g.fillText('S', x0 + bw * 0.3, ySdaL + 26); g.fillText('P', x + bw * 0.3, ySdaL + 26);
      g.fillText('■ ACK/NACK   ▬ искажённый бит', x0, hh - 6);
      // курсор передачи
      const cx = x0 + 2 * bw + cursor * (nbits - 4) * bw;
      g.strokeStyle = C.accent; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, 22); g.lineTo(cx, ySdaL + 4); g.stroke();
      g.textAlign = 'right'; g.fillStyle = F.addrOk ? C.ink3 : C.accent;
      g.fillText(F.addrOk ? `seq ${F.p.seq} · ${khz} кГц` : 'NACK: ведомая не ответила на адрес 1', w - 10, hh - 6);
    }
    const hex = (b) => '0x' + b.toString(16).toUpperCase().padStart(2, '0');
    function render() {
      api.clock(`пакет ${st.sent}`);
      mSer.flush(); sSer.flush();
      const bits = 2 + 16 * 9 + 2, ms = bits / (khz * 1000) * 1000;
      r.sent.set(String(st.sent)); r.ok.set(String(st.ok)); r.crc.set(String(st.crc), st.crc > 0); r.nack.set(String(st.nack), st.nack > 0);
      r.frame.set(fmt(ms, 2)); r.load.set(fmt(Math.min(100, ms / (ms + 25) * 100), 0));
      if (st.frame) {
        const b = st.frame.sent.slice(1), names = [['current_mA', 0, 2], ['power_W', 2, 2], ['energy_mWh', 4, 4], ['peak_W', 8, 2], ['seq', 10, 4], ['crc', 14, 1]];
        dump.innerHTML = '';
        dump.append(ui.table(['Поле', 'Байты (LE)', 'Значение'], names.map(([n, o, k]) => [h('td', { class: 'mono', style: 'font-family:var(--mono)' }, n), b.slice(o, o + k).map(hex).join(' '),
          k === 1 ? hex(b[o]) : String(b.slice(o, o + k).reduce((a, x, i) => a + x * Math.pow(256, i), 0))])));
      }
      drawFrame();
    }
    reset();
    return { tick, render, reset, idle: (dt) => { if (!api.running || !st.frame) return; cursor = Math.min(1, cursor + dt / 900); drawFrame(); } };
  },
});
