"""Контроллеры (алгоритмы управления).

* OnOffController     - классический двухпозиционный регулятор (термостат с гистерезисом);
* PIDController       - ПИД-регулирование температуры, ПИ-регулирование CO2 и влажности;
* IntelligentController - интеллектуальный регулятор: ПИД + упреждение по модели
  объекта, нечёткая логика вентиляции, расписание и прогнозный прогрев,
  обнаружение открытого окна, диагностика датчиков и резервные режимы.
"""
from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field

from .actuators import Commands
from .config import CP_AIR, RHO_AIR, ComfortSettings, RoomParams
from .sensors import Measurements


def _valid(x: float) -> bool:
    return x is not None and not math.isnan(x)


class PID:
    """ПИД-регулятор: дифференцирование по измерению с фильтром, anti-windup (clamping)."""

    def __init__(self, kp: float, ti: float, td: float = 0.0, out_min: float = -1.0,
                 out_max: float = 1.0, reverse: bool = False, n_filter: float = 8.0):
        self.kp, self.ti, self.td = kp, ti, td
        self.out_min, self.out_max, self.reverse, self.n = out_min, out_max, reverse, n_filter
        self.reset()

    def reset(self):
        self.i_term = 0.0
        self.d_term = 0.0
        self._pv_prev: float | None = None
        self.output = 0.0

    def update(self, sp: float, pv: float, dt: float, ff: float = 0.0) -> float:
        if not _valid(pv):
            return self.output
        e = (pv - sp) if self.reverse else (sp - pv)
        sign = -1.0 if self.reverse else 1.0
        if self._pv_prev is not None and self.td > 0:
            tf = self.td / self.n
            raw = -sign * self.kp * self.td * (pv - self._pv_prev) / dt
            self.d_term += dt / (tf + dt) * (raw - self.d_term)
        self._pv_prev = pv
        i_new = self.i_term + (self.kp * dt / self.ti * e if self.ti > 0 else 0.0)
        u = self.kp * e + i_new + self.d_term + ff
        if (u > self.out_max and e > 0) or (u < self.out_min and e < 0):
            u = self.kp * e + self.i_term + self.d_term + ff      # интегрирование приостановлено
        else:
            self.i_term = i_new
        self.output = min(self.out_max, max(self.out_min, u))
        return self.output


class Controller:
    name = "base"

    def __init__(self, comfort: ComfortSettings | None = None, season: str = "winter"):
        self.c = comfort or ComfortSettings()
        self.season = season
        self.setpoint = self.comfort_setpoint
        self.mode = "auto"
        self.alarms: set[str] = set()
        self.events: list[tuple[float, str]] = []

    @property
    def comfort_setpoint(self) -> float:
        return self.c.t_comfort if self.season == "winter" else self.c.t_comfort_summer

    def log(self, t: float, msg: str):
        self.events.append((t, msg))

    def update(self, m: Measurements, t: float, dt: float) -> Commands:  # pragma: no cover
        raise NotImplementedError


class OnOffController(Controller):
    """Двухпозиционное регулирование с гистерезисом, постоянная уставка круглые сутки."""
    name = "onoff"

    def __init__(self, comfort=None, season="winter"):
        super().__init__(comfort, season)
        self.heat = self.cool = self.fan = self.hum = False

    def update(self, m, t, dt):
        sp = self.comfort_setpoint
        if _valid(m.t_air):
            if m.t_air < sp - 0.5:
                self.heat = True
            elif m.t_air > sp + 0.5:
                self.heat = False
            if m.t_air > sp + 1.0:
                self.cool = True
            elif m.t_air < sp:
                self.cool = False
        if _valid(m.co2):
            if m.co2 > self.c.co2_limit:
                self.fan = True
            elif m.co2 < self.c.co2_target:
                self.fan = False
        if _valid(m.rh):
            if m.rh < self.c.rh_min:
                self.hum = True
            elif m.rh > self.c.rh_target:
                self.hum = False
        self.setpoint = sp
        return Commands(float(self.heat), float(self.cool), float(self.fan), float(self.hum))


class PIDController(Controller):
    """ПИД по температуре (split-range нагрев/охлаждение), ПИ по CO2 и влажности."""
    name = "pid"

    def __init__(self, comfort=None, season="winter", kp=0.5, ti=900.0, td=60.0):
        super().__init__(comfort, season)
        self.t_pid = PID(kp, ti, td, -1.0, 1.0)
        self.co2_pi = PID(0.004, 600.0, 0.0, 0.0, 1.0, reverse=True)
        self.rh_pi = PID(0.08, 900.0, 0.0, 0.0, 1.0)

    def update(self, m, t, dt):
        sp = self.comfort_setpoint
        u = self.t_pid.update(sp, m.t_air, dt)
        fan = self.co2_pi.update(self.c.co2_target, m.co2, dt)
        hum = self.rh_pi.update(self.c.rh_target, m.rh, dt)
        self.setpoint = sp
        return Commands(heater=max(0.0, u), cooler=max(0.0, -u), fan=fan, humidifier=hum)


# --------------------------------------------------------------------------- нечёткая логика
def trap(x, a, b, c, d):
    """Трапециевидная функция принадлежности."""
    if x <= a or x >= d:
        return 1.0 if (x <= a and a == b) or (x >= d and c == d) else 0.0
    if b <= x <= c:
        return 1.0
    return (x - a) / (b - a) if x < b else (d - x) / (d - c)


def tri(x, a, b, c):
    return trap(x, a, b, b, c)


@dataclass
class FuzzyVentilation:
    """Нечёткий регулятор вентиляции типа Такаги-Сугено нулевого порядка.

    Входы: концентрация CO2 (ppm), скорость её изменения (ppm/мин), дефицит тепла в
    помещении (°C ниже уставки). Выход: производительность вентиляции 0..1.
    """
    levels: dict = field(default_factory=lambda: {"off": 0.0, "low": 0.25, "medium": 0.5,
                                                   "high": 0.75, "max": 1.0})
    scale: float = 1.0   # масштаб входа CO2 (настраивается имитационной моделью)

    def memberships(self, co2, trend, cold):
        k = self.scale
        co2_m = {
            "low": trap(co2, 0, 0, 600 * k, 750 * k),
            "medium": tri(co2, 650 * k, 800 * k, 950 * k),
            "high": tri(co2, 850 * k, 1000 * k, 1150 * k),
            "very_high": trap(co2, 1050 * k, 1200 * k, 1e9, 1e9),
        }
        trend_m = {
            "falling": trap(trend, -1e9, -1e9, -20, -4),
            "steady": tri(trend, -8, 0, 8),
            "rising": trap(trend, 4, 20, 1e9, 1e9),
        }
        cold_m = {"ok": trap(cold, -1e9, -1e9, 0.4, 1.2), "cold": trap(cold, 0.4, 1.2, 1e9, 1e9)}
        return co2_m, trend_m, cold_m

    RULES = [
        # (CO2, тренд, тепловое состояние, выход)
        ("low", "falling", "ok", "off"), ("low", "steady", "ok", "off"), ("low", "rising", "ok", "low"),
        ("medium", "falling", "ok", "low"), ("medium", "steady", "ok", "medium"),
        ("medium", "rising", "ok", "high"),
        ("high", "falling", "ok", "medium"), ("high", "steady", "ok", "high"), ("high", "rising", "ok", "max"),
        ("very_high", None, None, "max"),
        # в холодном помещении вентиляция снижается, пока CO2 не критичен
        ("low", None, "cold", "off"), ("medium", "falling", "cold", "off"),
        ("medium", "steady", "cold", "low"), ("medium", "rising", "cold", "medium"),
        ("high", "falling", "cold", "low"), ("high", "steady", "cold", "medium"),
        ("high", "rising", "cold", "high"),
    ]

    def infer(self, co2: float, trend: float, cold: float) -> float:
        co2_m, trend_m, cold_m = self.memberships(co2, trend, cold)
        num = den = 0.0
        for c_lbl, t_lbl, h_lbl, out in self.RULES:
            w = co2_m[c_lbl]
            if t_lbl is not None:
                w = min(w, trend_m[t_lbl])
            if h_lbl is not None:
                w = min(w, cold_m[h_lbl])
            num += w * self.levels[out]
            den += w
        return num / den if den > 1e-9 else 0.0


class IntelligentController(Controller):
    """Интеллектуальная система управления микроклиматом."""
    name = "intelligent"

    def __init__(self, comfort=None, season="winter", schedule=None, room: RoomParams | None = None,
                 kp=0.6, ti=900.0, td=60.0, ff_gain=0.8, fuzzy_scale=1.0, preheat_margin_s=900.0,
                 fault_handling=True):
        super().__init__(comfort, season)
        self.room = room or RoomParams()
        self.schedule = list(schedule or [(9.0, 18.0)])
        self.t_pid = PID(kp, ti, td, -1.0, 1.0)
        self.rh_pi = PID(0.08, 900.0, 0.0, 0.0, 1.0)
        self.fuzzy = FuzzyVentilation(scale=fuzzy_scale)
        self.ff_gain, self.preheat_margin, self.fault_handling = ff_gain, preheat_margin_s, fault_handling
        # оценка скорости прогрева (обучается в процессе работы), °C/с
        self.heat_rate = 2.0 / 3600.0
        self._heat_hist: deque = deque()
        self._t_hist: deque = deque()          # (t, T) за последние минуты
        self._co2_hist: deque = deque()
        self._last_presence = -1e9
        self._window_until = -1.0
        self._t_last_valid: float | None = None
        self._t_invalid_since: float | None = None
        self._co2_same_since: tuple[float, float] | None = None
        self._co2_fault = False
        self._t_fault = False
        self._cooling = False
        self._ff_bias = 0.0                  # поправка модели (внутренние теплопоступления)
        self._preheat_latched = False
        self._t_filt: float | None = None   # отфильтрованная температура (экспоненциальное сглаживание)
        self._co2_filt: float | None = None
        self.filter_tau = 30.0
        self.last_cmd = Commands()

    # ---------------------------------------------------------------- вспомогательные методы
    def _seconds_to_start(self, t: float) -> float:
        t_h = (t / 3600.0) % 24.0
        best = math.inf
        for start, end in self.schedule:
            if start <= t_h < end:
                return 0.0
            d = (start - t_h) % 24.0
            best = min(best, d * 3600.0)
        return best

    def _in_schedule(self, t: float) -> bool:
        t_h = (t / 3600.0) % 24.0
        return any(s <= t_h < e for s, e in self.schedule)

    def _slope(self, hist: deque, window_s: float, t: float) -> float:
        while hist and t - hist[0][0] > window_s:
            hist.popleft()
        if len(hist) < 3:
            return 0.0
        (t0, v0), (t1, v1) = hist[0], hist[-1]
        return (v1 - v0) / (t1 - t0) if t1 > t0 else 0.0

    def _validate_temperature(self, m: Measurements, t: float) -> float | None:
        v = m.t_air
        ok = _valid(v) and -10.0 <= v <= 50.0
        if ok and self._t_last_valid is not None and abs(v - self._t_last_valid) > 3.0:
            ok = False                       # скачок > 3 °C за такт - недостоверно
        if ok:
            self._t_last_valid = v
            self._t_invalid_since = None
            if self._t_fault:
                self._t_fault = False
                self.alarms.discard("T_SENSOR")
                self.log(t, "датчик температуры восстановлен")
            return v
        if self._t_invalid_since is None:
            self._t_invalid_since = t
        if t - self._t_invalid_since >= 30.0 and not self._t_fault and self.fault_handling:
            self._t_fault = True
            self.alarms.add("T_SENSOR")
            self.log(t, "отказ датчика температуры: переход на управление по модели")
        return None

    def _validate_co2(self, m: Measurements, t: float, occupied: bool) -> float | None:
        v = m.co2
        ok = _valid(v) and 300.0 <= v <= 5000.0
        if ok:
            if self._co2_same_since is None or self._co2_same_since[1] != v:
                self._co2_same_since = (t, v)
            elif occupied and t - self._co2_same_since[0] > 900.0:
                ok = False                   # значение не меняется 15 мин при людях - залипание
        if ok:
            if self._co2_fault:
                self._co2_fault = False
                self.alarms.discard("CO2_SENSOR")
                self.log(t, "датчик CO2 восстановлен")
            return v
        if not self._co2_fault and self.fault_handling:
            self._co2_fault = True
            self.alarms.add("CO2_SENSOR")
            self.log(t, "отказ датчика CO2: вентиляция по присутствию")
        return None if self.fault_handling else (v if _valid(v) else None)

    def _feedforward(self, sp: float, t_out: float) -> float:
        """Упреждение по модели объекта: требуемая мощность для компенсации потерь."""
        p = self.room
        ua_wall = 1.0 / (1.0 / p.ua_air_mass + 1.0 / p.ua_mass_out)
        infil = p.infiltration_ach * p.volume / 3600.0
        fan_flow = self.last_cmd.fan * 0.30
        ua = p.ua_air_out + ua_wall + RHO_AIR * CP_AIR * (infil + fan_flow * (1 - p.heat_recovery))
        q = ua * (sp - t_out)
        return self.ff_gain * q / (8000.0 if q > 0 else 7000.0)

    # ---------------------------------------------------------------- основной алгоритм
    def update(self, m: Measurements, t: float, dt: float) -> Commands:
        c = self.c
        t_out = m.t_out if _valid(m.t_out) else (-10.0 if self.season == "winter" else 30.0)
        if m.presence:
            self._last_presence = t
        occupied = (t - self._last_presence) < 600.0      # удержание 10 мин после последнего движения

        temp = self._validate_temperature(m, t)
        if temp is not None:
            a = dt / (self.filter_tau + dt)
            self._t_filt = temp if self._t_filt is None else self._t_filt + a * (temp - self._t_filt)
            temp = self._t_filt
            self._t_hist.append((t, temp))
        t_slope = self._slope(self._t_hist, 120.0, t)
        if self._t_hist and t - self._t_hist[0][0] < 90.0:
            t_slope = 0.0                                   # мало данных для оценки тренда

        # --- 1. режим и уставка: расписание + присутствие + прогнозный прогрев
        comfort_sp = self.comfort_setpoint
        eco_sp = c.t_eco_heat if self.season == "winter" else c.t_eco_cool
        to_start = self._seconds_to_start(t)
        t_now = temp if temp is not None else (self._t_last_valid or comfort_sp)
        need = max(0.0, comfort_sp - t_now) if self.season == "winter" else max(0.0, t_now - comfort_sp)
        lead = min(4 * 3600.0, need / max(self.heat_rate, 1e-5) + self.preheat_margin)
        if 0.0 < to_start <= lead:
            self._preheat_latched = True                    # прогрев, однажды начавшись, не прерывается
        if to_start == 0.0 or to_start > 4 * 3600.0 + self.preheat_margin:
            self._preheat_latched = False
        preparing = self._preheat_latched and to_start > 0.0
        if occupied or self._in_schedule(t) or preparing:
            sp, self.mode = comfort_sp, ("comfort" if not preparing else "preheat")
        else:
            sp, self.mode = eco_sp, "eco"
        if sp != self.setpoint:
            self.log(t, f"уставка {self.setpoint:.1f} -> {sp:.1f} °C ({self.mode})")
        self.setpoint = sp

        # --- 2. обнаружение открытого окна по резкому падению температуры
        if self.season == "winter" and t_slope < -0.3 / 60.0 and t_out < t_now - 5.0:
            if t >= self._window_until:
                self.log(t, "обнаружено открытое окно: нагрев и вентиляция приостановлены")
                self.alarms.add("WINDOW")
            self._window_until = t + 120.0
        window = t < self._window_until
        if not window:
            self.alarms.discard("WINDOW")

        # --- 3. вентиляция: нечёткая логика + резервный режим
        co2 = self._validate_co2(m, t, occupied)
        if co2 is not None:
            a = dt / (self.filter_tau + dt)
            self._co2_filt = co2 if self._co2_filt is None else self._co2_filt + a * (co2 - self._co2_filt)
            co2 = self._co2_filt
            self._co2_hist.append((t, co2))
            trend = self._slope(self._co2_hist, 300.0, t) * 60.0       # ppm/мин
            cold = (sp - t_now) if self.season == "winter" else 0.0
            fan = self.fuzzy.infer(co2, trend, cold)
        else:
            fan = 0.6 if occupied else 0.0
        if occupied:
            fan = max(fan, 0.10)                                       # гигиенический минимум
        elif preparing and co2 is not None and co2 > 600.0:
            fan = max(fan, 0.3)                                        # проветривание перед занятием

        # --- 4. температура: ПИД + упреждение, нагрев/охлаждение/свободное охлаждение
        ff = self._feedforward(sp, t_out)
        heater = cooler = 0.0
        if self.season == "summer":
            free_cooling = temp is not None and t_out < t_now - 1.5 and t_now > sp
            if free_cooling:
                fan = max(fan, 0.8)
            u = self.t_pid.update(sp, temp if temp is not None else math.nan, dt, ff=ff)
            if temp is not None:
                if not self._cooling and t_now > sp + 0.3:
                    self._cooling = True
                elif self._cooling and t_now < sp - 0.5:
                    self._cooling = False
            cooler = max(0.0, -u) if (self._cooling and not free_cooling) else 0.0
        else:
            if temp is None and self._t_fault:
                # управление по модели: упреждение + поправка, накопленная регулятором до отказа
                u = min(1.0, max(0.0, ff + self._ff_bias))
            else:
                u = self.t_pid.update(sp, temp if temp is not None else math.nan, dt, ff=ff)
                if temp is not None:
                    self._ff_bias += 0.01 * ((u - ff) - self._ff_bias)
            heater = max(0.0, u)
        if window:
            heater, fan = 0.0, 0.0

        # --- 5. влажность
        humid = 0.0
        if _valid(m.rh) and not window and (occupied or preparing):
            target = c.rh_target if self.season == "winter" else c.rh_min
            humid = self.rh_pi.update(target, m.rh, dt)
        else:
            self.rh_pi.reset()

        # --- 6. адаптация оценки скорости прогрева
        if heater > 0.95 and temp is not None:
            self._heat_hist.append((t, temp))
            if len(self._heat_hist) > 2 and t - self._heat_hist[0][0] > 900.0:
                rate = (self._heat_hist[-1][1] - self._heat_hist[0][1]) / (t - self._heat_hist[0][0])
                if rate > 0:
                    self.heat_rate = 0.7 * self.heat_rate + 0.3 * rate
                self._heat_hist.clear()
        else:
            self._heat_hist.clear()

        self.last_cmd = Commands(heater, cooler, fan, humid)
        return self.last_cmd


def make_controller(name: str, scenario=None, comfort: ComfortSettings | None = None, **kw) -> Controller:
    season = getattr(scenario, "season", "winter")
    if name == "onoff":
        return OnOffController(comfort, season)
    if name == "pid":
        return PIDController(comfort, season, **kw)
    if name == "intelligent":
        return IntelligentController(comfort, season, schedule=getattr(scenario, "schedule", None), **kw)
    raise ValueError(f"неизвестный контроллер: {name}")
