'use strict';
/* Перенос пакета microclimate (Python) на JavaScript: объект управления, датчики,
   исполнительные устройства и три регулятора. Структура и коэффициенты совпадают
   с репозиторием, поэтому результаты близки к docs/results.md. */
const MC = (() => {
  const RHO = 1.2, CP = 1005, RV = 461.5;
  const room = {
    area: 60, height: 3, c_air: 1.2e6, c_mass: 2.5e7, ua_air_out: 45, ua_air_mass: 450, ua_mass_out: 55,
    infil_ach: 0.3, heat_recovery: 0.7, moisture_buffer: 4, window_flow: 0.25,
    person_heat: 100, person_vapor: 50e-3 / 3600, person_co2: 5.2e-6,
  };
  room.volume = room.area * room.height;
  const comfort = { t: 22, t_summer: 24, eco_heat: 17, eco_cool: 28, band: 1, rh_min: 30, rh_max: 60, rh_target: 35, co2_target: 800, co2_limit: 1000 };

  const psat = (t) => 610.94 * Math.exp(17.625 * t / (t + 243.04));
  const vdens = (t, rh) => rh / 100 * psat(t) / (RV * (t + 273.15));
  const relh = (t, rv) => 100 * rv * RV * (t + 273.15) / psat(t);
  const valid = (x) => x != null && !Number.isNaN(x);

  /* ---------- сценарии (погода, люди, солнце) ---------- */
  function occupancy(th, peak) {
    const hh = th % 24;
    if (hh >= 9 && hh < 13) return peak;
    if (hh >= 13 && hh < 14) return Math.max(1, Math.floor(peak / 5));
    if (hh >= 14 && hh < 18) return Math.max(0, peak - 2);
    return 0;
  }
  const solar = (th, peak) => { const hh = th % 24; return hh >= 8 && hh <= 17 ? peak * Math.sin(Math.PI * (hh - 8) / 9) : 0; };
  function scenario(season, peak) {
    const winter = season === 'winter';
    const tout = winter ? (th) => -12 + 5 * Math.sin(2 * Math.PI * (th - 9) / 24) : (th) => 29 + 7 * Math.sin(2 * Math.PI * (th - 9) / 24);
    const dew = winter ? -15 : 11;
    return {
      season, peak, windows: [], faults: [],
      t0: winter ? 17 : 26, rh0: winter ? 35 : 40,
      at(ts) {
        const th = ts / 3600;
        const to = tout(th);
        return {
          t_out: to, rh_out: Math.min(100, 100 * psat(dew) / psat(to)), co2_out: 420,
          occupants: occupancy(th, this.peak), solar: solar(th, winter ? 500 : 1500),
          window: this.windows.some(([a, b]) => th >= a && th < b),
        };
      },
    };
  }

  /* ---------- объект управления: помещение ---------- */
  class Plant {
    constructor(t0, rh0) { this.s = { ta: t0, tm: t0, rv: vdens(t0, rh0), co2: 450 }; }
    get rh() { return relh(this.s.ta, this.s.rv); }
    der(s, u, d) {
      const p = room;
      const infil = p.infil_ach * p.volume / 3600, win = d.window ? p.window_flow : 0;
      const flow = infil + win + u.vent, flowNoHr = infil + win;
      const qv = RHO * CP * (flowNoHr + u.vent * (1 - p.heat_recovery)) * (d.t_out - s.ta);
      const dta = (p.ua_air_mass * (s.tm - s.ta) + p.ua_air_out * (d.t_out - s.ta) + qv + u.heat - u.cool + d.occupants * p.person_heat + d.solar) / p.c_air;
      const dtm = (p.ua_air_mass * (s.ta - s.tm) + p.ua_mass_out * (d.t_out - s.tm)) / p.c_mass;
      const drv = (d.occupants * p.person_vapor + u.hum - u.dehum + flow * (vdens(d.t_out, d.rh_out) - s.rv)) / (p.volume * p.moisture_buffer);
      const dco2 = (1e6 * d.occupants * p.person_co2 + flow * (d.co2_out - s.co2)) / p.volume;
      return [dta, dtm, drv, dco2];
    }
    step(u, d, dt) {
      const s = this.s, k1 = this.der(s, u, d);
      const mid = { ta: s.ta + 0.5 * dt * k1[0], tm: s.tm + 0.5 * dt * k1[1], rv: s.rv + 0.5 * dt * k1[2], co2: s.co2 + 0.5 * dt * k1[3] };
      const k2 = this.der(mid, u, d);
      const n = { ta: s.ta + dt * k2[0], tm: s.tm + dt * k2[1], rv: Math.max(0, s.rv + dt * k2[2]), co2: Math.max(0, s.co2 + dt * k2[3]) };
      n.rv = Math.min(n.rv, vdens(n.ta, 100));
      this.s = n;
    }
  }

  /* ---------- датчики ---------- */
  class Sensor {
    constructor(name, noise, res, tau, period, lo, hi, rng) { Object.assign(this, { name, noise, res, tau, period, lo, hi, rng }); this.f = null; this.held = null; this.last = -1e9; }
    measure(v, t, dt, faults) {
      if (this.f == null) this.f = v; else this.f += dt / (this.tau + dt) * (v - this.f);
      const th = t / 3600;
      const fault = faults.find((f) => f.sensor === this.name && th >= f.start && th < f.end);
      if (t - this.last >= this.period - 1e-9) {
        this.last = t;
        let x = this.f + this.rng.gauss(0, this.noise);
        x = Math.round(x / this.res) * this.res;
        x = clamp(x, this.lo, this.hi);
        if (fault && fault.kind === 'stuck' && this.held != null) x = this.held;
        this.held = x;
      }
      if (fault && fault.kind === 'dropout') return NaN;
      return this.held != null ? this.held : v;
    }
  }
  class Sensors {
    constructor(seed, faults) {
      const r = Rng(seed);
      this.rng = r; this.faults = faults;
      this.t = new Sensor('temperature', 0.1, 0.1, 10, 2, -40, 80, r);
      this.h = new Sensor('humidity', 0.6, 0.1, 8, 2, 0, 100, r);
      this.c = new Sensor('co2', 10, 1, 60, 5, 0, 5000, r);
      this.o = new Sensor('t_out', 0.1, 0.0625, 30, 10, -55, 125, r);
    }
    read(plant, d, t, dt) {
      let presence = d.occupants > 0;
      if (presence && this.rng() < 0.02) presence = false;
      return { t: this.t.measure(plant.s.ta, t, dt, this.faults), rh: this.h.measure(plant.rh, t, dt, this.faults),
        co2: this.c.measure(plant.s.co2, t, dt, this.faults), tout: this.o.measure(d.t_out, t, dt, this.faults), presence };
    }
  }

  /* ---------- исполнительные устройства ---------- */
  class Act {
    constructor(name, max, tau, minOn = 0, minOff = 0, thr = 0.02, power) { Object.assign(this, { name, max, tau, minOn, minOff, thr, power }); this.level = 0; this.on = false; this.since = 1e9; this.starts = 0; this.energy = 0; }
    apply(cmd, dt) {
      this.since += dt;
      const want = !this.on ? cmd > this.thr : cmd >= 0.5 * this.thr;
      if (want !== this.on && this.since >= (want ? this.minOff : this.minOn)) { this.on = want; this.since = 0; if (want) this.starts++; }
      let target = this.on ? cmd : 0;
      if (this.on && target < this.thr) target = this.thr;
      this.level += dt / (this.tau + dt) * (target - this.level);
      this.energy += this.power(this.level, this.on) * dt;
      return this.level * this.max;
    }
    get kwh() { return this.energy / 3.6e6; }
  }
  class Bank {
    constructor() {
      this.heater = new Act('heater', 8000, 60, 0, 0, 0.02, (l) => l * 8000);
      this.cooler = new Act('cooler', 7000, 90, 180, 180, 0.05, (l, on) => l * 7000 / 3 + (on ? 25 : 0));
      this.fan = new Act('fan', 0.3, 20, 0, 0, 0.02, (l, on) => 420 * l * l * l + (on ? 8 : 0));
      this.hum = new Act('humidifier', 2.5 / 3600, 120, 0, 0, 0.02, (l) => l * 2.5 * 720);
      this.all = [this.heater, this.cooler, this.fan, this.hum];
    }
    apply(c, dt) {
      const cl = (x) => (Number.isNaN(x) ? 0 : clamp(x, 0, 1));
      const cool = this.cooler.apply(cl(c.cooler), dt);
      return { heat: this.heater.apply(cl(c.heater), dt), cool, vent: this.fan.apply(cl(c.fan), dt), hum: this.hum.apply(cl(c.hum), dt), dehum: 0.12 * cool / 2.45e6 };
    }
    power() { return this.all.reduce((a, x) => a + x.power(x.level, x.on), 0); }
    kwh() { return this.all.reduce((a, x) => a + x.kwh, 0); }
  }

  /* ---------- регуляторы ---------- */
  class PID {
    constructor(kp, ti, td = 0, lo = -1, hi = 1, reverse = false, n = 8) { Object.assign(this, { kp, ti, td, lo, hi, reverse, n }); this.reset(); }
    reset() { this.i = 0; this.d = 0; this.prev = null; this.out = 0; }
    update(sp, pv, dt, ff = 0) {
      if (!valid(pv)) return this.out;
      const e = this.reverse ? pv - sp : sp - pv, sign = this.reverse ? -1 : 1;
      if (this.prev != null && this.td > 0) { const tf = this.td / this.n, raw = -sign * this.kp * this.td * (pv - this.prev) / dt; this.d += dt / (tf + dt) * (raw - this.d); }
      this.prev = pv;
      const iNew = this.i + (this.ti > 0 ? this.kp * dt / this.ti * e : 0);
      let u = this.kp * e + iNew + this.d + ff;
      if ((u > this.hi && e > 0) || (u < this.lo && e < 0)) u = this.kp * e + this.i + this.d + ff; else this.i = iNew;
      this.out = clamp(u, this.lo, this.hi);
      return this.out;
    }
  }
  class Base {
    constructor(season) { this.season = season; this.sp = this.comfortSp; this.mode = 'auto'; this.alarms = new Set(); this.events = []; }
    get comfortSp() { return this.season === 'winter' ? comfort.t : comfort.t_summer; }
    log(t, msg) { this.events.push([t, msg]); }
  }
  class OnOff extends Base {
    constructor(season) { super(season); this.name = 'onoff'; this.heat = this.cool = this.fan = this.hum = false; }
    update(m) {
      const sp = this.comfortSp;
      if (valid(m.t)) { if (m.t < sp - 0.5) this.heat = true; else if (m.t > sp + 0.5) this.heat = false; if (m.t > sp + 1) this.cool = true; else if (m.t < sp) this.cool = false; }
      if (valid(m.co2)) { if (m.co2 > comfort.co2_limit) this.fan = true; else if (m.co2 < comfort.co2_target) this.fan = false; }
      if (valid(m.rh)) { if (m.rh < comfort.rh_min) this.hum = true; else if (m.rh > comfort.rh_target) this.hum = false; }
      this.sp = sp; this.mode = 'постоянная уставка';
      return { heater: +this.heat, cooler: +this.cool, fan: +this.fan, hum: +this.hum };
    }
  }
  class PIDCtl extends Base {
    constructor(season) { super(season); this.name = 'pid'; this.tp = new PID(0.5, 900, 60); this.cp = new PID(0.004, 600, 0, 0, 1, true); this.hp = new PID(0.08, 900, 0, 0, 1); }
    update(m, t, dt) {
      const sp = this.comfortSp, u = this.tp.update(sp, m.t, dt);
      this.sp = sp; this.mode = 'постоянная уставка';
      return { heater: Math.max(0, u), cooler: Math.max(0, -u), fan: this.cp.update(comfort.co2_target, m.co2, dt), hum: this.hp.update(comfort.rh_target, m.rh, dt) };
    }
  }
  const trap = (x, a, b, c, d) => { if (x <= a || x >= d) return ((x <= a && a === b) || (x >= d && c === d)) ? 1 : 0; if (x >= b && x <= c) return 1; return x < b ? (x - a) / (b - a) : (d - x) / (d - c); };
  const tri = (x, a, b, c) => trap(x, a, b, b, c);
  const LEVELS = { off: 0, low: 0.25, medium: 0.5, high: 0.75, max: 1 };
  const RULES = [
    ['low', 'falling', 'ok', 'off'], ['low', 'steady', 'ok', 'off'], ['low', 'rising', 'ok', 'low'],
    ['medium', 'falling', 'ok', 'low'], ['medium', 'steady', 'ok', 'medium'], ['medium', 'rising', 'ok', 'high'],
    ['high', 'falling', 'ok', 'medium'], ['high', 'steady', 'ok', 'high'], ['high', 'rising', 'ok', 'max'],
    ['very_high', null, null, 'max'],
    ['low', null, 'cold', 'off'], ['medium', 'falling', 'cold', 'off'], ['medium', 'steady', 'cold', 'low'], ['medium', 'rising', 'cold', 'medium'],
    ['high', 'falling', 'cold', 'low'], ['high', 'steady', 'cold', 'medium'], ['high', 'rising', 'cold', 'high'],
  ];
  function fuzzy(co2, trend, cold, k = 1) {
    const cm = { low: trap(co2, 0, 0, 600 * k, 750 * k), medium: tri(co2, 650 * k, 800 * k, 950 * k), high: tri(co2, 850 * k, 1000 * k, 1150 * k), very_high: trap(co2, 1050 * k, 1200 * k, 1e9, 1e9) };
    const tm = { falling: trap(trend, -1e9, -1e9, -20, -4), steady: tri(trend, -8, 0, 8), rising: trap(trend, 4, 20, 1e9, 1e9) };
    const hm2 = { ok: trap(cold, -1e9, -1e9, 0.4, 1.2), cold: trap(cold, 0.4, 1.2, 1e9, 1e9) };
    let num = 0, den = 0;
    for (const [c, tr, hh, out] of RULES) { let w = cm[c]; if (tr) w = Math.min(w, tm[tr]); if (hh) w = Math.min(w, hm2[hh]); num += w * LEVELS[out]; den += w; }
    return den > 1e-9 ? num / den : 0;
  }
  class Smart extends Base {
    constructor(season, o = {}) {
      super(season);
      this.name = 'intelligent';
      this.schedule = [[9, 18]];
      this.tp = new PID(o.kp || 0.6, o.ti || 900, 60); this.hp = new PID(0.08, 900, 0, 0, 1);
      this.ffGain = 0.8; this.margin = 900; this.faultHandling = o.faultHandling !== false;
      this.heatRate = 2 / 3600; this.heatHist = []; this.tHist = []; this.cHist = [];
      this.lastPresence = -1e9; this.windowUntil = -1; this.tLast = null; this.tInvalidSince = null;
      this.cSame = null; this.cFault = false; this.tFault = false; this.cooling = false; this.ffBias = 0; this.latched = false;
      this.tF = null; this.cF = null; this.tau = 30; this.last = { heater: 0, cooler: 0, fan: 0, hum: 0 };
    }
    toStart(t) { const th = (t / 3600) % 24; let best = Infinity; for (const [a, b] of this.schedule) { if (th >= a && th < b) return 0; best = Math.min(best, (((a - th) % 24) + 24) % 24 * 3600); } return best; }
    inSched(t) { const th = (t / 3600) % 24; return this.schedule.some(([a, b]) => th >= a && th < b); }
    slope(hist, win, t) { while (hist.length && t - hist[0][0] > win) hist.shift(); if (hist.length < 3) return 0; const [t0, v0] = hist[0], [t1, v1] = hist[hist.length - 1]; return t1 > t0 ? (v1 - v0) / (t1 - t0) : 0; }
    validT(m, t) {
      const v = m.t;
      let ok = valid(v) && v >= -10 && v <= 50;
      if (ok && this.tLast != null && Math.abs(v - this.tLast) > 3) ok = false;
      if (ok) {
        this.tLast = v; this.tInvalidSince = null;
        if (this.tFault) { this.tFault = false; this.alarms.delete('T'); this.log(t, 'датчик температуры восстановлен'); }
        return v;
      }
      if (this.tInvalidSince == null) this.tInvalidSince = t;
      if (t - this.tInvalidSince >= 30 && !this.tFault && this.faultHandling) { this.tFault = true; this.alarms.add('T'); this.log(t, 'отказ датчика температуры: управление по модели'); }
      return null;
    }
    validC(m, t, occ) {
      const v = m.co2;
      let ok = valid(v) && v >= 300 && v <= 5000;
      if (ok) { if (!this.cSame || this.cSame[1] !== v) this.cSame = [t, v]; else if (occ && t - this.cSame[0] > 900) ok = false; }
      if (ok) { if (this.cFault) { this.cFault = false; this.alarms.delete('CO2'); this.log(t, 'датчик CO₂ восстановлен'); } return v; }
      if (!this.cFault && this.faultHandling) { this.cFault = true; this.alarms.add('CO2'); this.log(t, 'отказ датчика CO₂ (залипание): вентиляция по присутствию'); }
      return this.faultHandling ? null : (valid(v) ? v : null);
    }
    ff(sp, tout) {
      const p = room, uaWall = 1 / (1 / p.ua_air_mass + 1 / p.ua_mass_out), infil = p.infil_ach * p.volume / 3600;
      const ua = p.ua_air_out + uaWall + RHO * CP * (infil + this.last.fan * 0.3 * (1 - p.heat_recovery));
      const q = ua * (sp - tout);
      return this.ffGain * q / (q > 0 ? 8000 : 7000);
    }
    update(m, t, dt) {
      const tout = valid(m.tout) ? m.tout : (this.season === 'winter' ? -10 : 30);
      if (m.presence) this.lastPresence = t;
      const occ = t - this.lastPresence < 600;
      let temp = this.validT(m, t);
      if (temp != null) { const a = dt / (this.tau + dt); this.tF = this.tF == null ? temp : this.tF + a * (temp - this.tF); temp = this.tF; this.tHist.push([t, temp]); }
      let ts = this.slope(this.tHist, 120, t);
      if (this.tHist.length && t - this.tHist[0][0] < 90) ts = 0;
      const csp = this.comfortSp, esp = this.season === 'winter' ? comfort.eco_heat : comfort.eco_cool;
      const toS = this.toStart(t);
      const tNow = temp != null ? temp : (this.tLast != null ? this.tLast : csp);
      const need = this.season === 'winter' ? Math.max(0, csp - tNow) : Math.max(0, tNow - csp);
      const lead = Math.min(4 * 3600, need / Math.max(this.heatRate, 1e-5) + this.margin);
      if (toS > 0 && toS <= lead) this.latched = true;
      if (toS === 0 || toS > 4 * 3600 + this.margin) this.latched = false;
      const prep = this.latched && toS > 0;
      let sp, mode;
      if (occ || this.inSched(t) || prep) { sp = csp; mode = prep ? 'прогрев' : 'комфорт'; } else { sp = esp; mode = 'эконом'; }
      if (sp !== this.sp) this.log(t, `уставка ${fmt(this.sp)} → ${fmt(sp)} °C (${mode})`);
      this.sp = sp; this.mode = mode;
      if (this.season === 'winter' && ts < -0.3 / 60 && tout < tNow - 5) {
        if (t >= this.windowUntil) { this.log(t, 'обнаружено открытое окно: нагрев и вентиляция приостановлены'); this.alarms.add('WINDOW'); }
        this.windowUntil = t + 120;
      }
      const win = t < this.windowUntil;
      if (!win) this.alarms.delete('WINDOW');
      let co2 = this.validC(m, t, occ), fan;
      if (co2 != null) {
        const a = dt / (this.tau + dt); this.cF = this.cF == null ? co2 : this.cF + a * (co2 - this.cF); co2 = this.cF; this.cHist.push([t, co2]);
        fan = fuzzy(co2, this.slope(this.cHist, 300, t) * 60, this.season === 'winter' ? sp - tNow : 0);
      } else fan = occ ? 0.6 : 0;
      if (occ) fan = Math.max(fan, 0.1); else if (prep && co2 != null && co2 > 600) fan = Math.max(fan, 0.3);
      const f = this.ff(sp, tout);
      let heater = 0, cooler = 0;
      if (this.season === 'summer') {
        const free = temp != null && tout < tNow - 1.5 && tNow > sp;
        if (free) fan = Math.max(fan, 0.8);
        const u = this.tp.update(sp, temp != null ? temp : NaN, dt, f);
        if (temp != null) { if (!this.cooling && tNow > sp + 0.3) this.cooling = true; else if (this.cooling && tNow < sp - 0.5) this.cooling = false; }
        cooler = this.cooling && !free ? Math.max(0, -u) : 0;
      } else {
        let u;
        if (temp == null && this.tFault) u = clamp(f + this.ffBias, 0, 1);
        else { u = this.tp.update(sp, temp != null ? temp : NaN, dt, f); if (temp != null) this.ffBias += 0.01 * ((u - f) - this.ffBias); }
        heater = Math.max(0, u);
      }
      if (win) { heater = 0; fan = 0; }
      let hum = 0;
      if (valid(m.rh) && !win && (occ || prep)) hum = this.hp.update(this.season === 'winter' ? comfort.rh_target : comfort.rh_min, m.rh, dt); else this.hp.reset();
      if (heater > 0.95 && temp != null) {
        this.heatHist.push([t, temp]);
        if (this.heatHist.length > 2 && t - this.heatHist[0][0] > 900) {
          const r = (this.heatHist[this.heatHist.length - 1][1] - this.heatHist[0][1]) / (t - this.heatHist[0][0]);
          if (r > 0) this.heatRate = 0.7 * this.heatRate + 0.3 * r;
          this.heatHist = [];
        }
      } else this.heatHist = [];
      this.last = { heater, cooler, fan, hum };
      return this.last;
    }
  }
  const make = (name, season, o) => (name === 'onoff' ? new OnOff(season) : name === 'pid' ? new PIDCtl(season) : new Smart(season, o));

  /* ---------- замкнутый контур ---------- */
  class Loop {
    constructor(ctlName, season, peak, seed = 1) {
      this.sc = scenario(season, peak);
      this.plant = new Plant(this.sc.t0, this.sc.rh0);
      this.sensors = new Sensors(seed, this.sc.faults);
      this.bank = new Bank();
      this.ctl = make(ctlName, season);
      this.t = 0; this.dt = 10;
      this.m = { occ: 0, ok: 0, tok: 0, rhok: 0, cok: 0, dh: 0, co2max: 0, peakKw: 0 };
      this.d = this.sc.at(0); this.meas = {}; this.cmd = { heater: 0, cooler: 0, fan: 0, hum: 0 };
    }
    step() {
      const t = this.t, dt = this.dt;
      const d = this.sc.at(t);
      const meas = this.sensors.read(this.plant, d, t, dt);
      const cmd = this.ctl.update(meas, t, dt);
      const u = this.bank.apply(cmd, dt);
      this.plant.step(u, d, dt);
      this.d = d; this.meas = meas; this.cmd = cmd; this.t = t + dt;
      const s = this.plant.s, rh = this.plant.rh, sp = this.ctl.comfortSp, m = this.m;
      const p = this.bank.power();
      m.peakKw = Math.max(m.peakKw, p / 1000);
      if (d.occupants > 0) {
        m.occ++;
        const tok = Math.abs(s.ta - sp) <= comfort.band, hok = rh >= comfort.rh_min && rh <= comfort.rh_max, cok = s.co2 <= comfort.co2_limit;
        m.tok += tok; m.rhok += hok; m.cok += cok; m.ok += tok && hok && cok;
        m.dh += Math.max(0, Math.abs(s.ta - sp) - comfort.band) * dt / 3600;
        m.co2max = Math.max(m.co2max, s.co2);
      }
    }
    metrics() {
      const m = this.m, n = Math.max(1, m.occ), b = this.bank;
      return { all: 100 * m.ok / n, t: 100 * m.tok / n, rh: 100 * m.rhok / n, co2: 100 * m.cok / n, dh: m.dh, co2max: m.co2max,
        kwh: b.kwh(), heat: b.heater.kwh, cool: b.cooler.kwh, fan: b.fan.kwh, hum: b.hum.kwh, hstarts: b.heater.starts, cstarts: b.cooler.starts, peakKw: m.peakKw };
    }
  }
  return { Loop, comfort, room, fuzzy };
})();
