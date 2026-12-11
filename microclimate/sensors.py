"""Датчики (сбор информации): модели реальных измерительных преобразователей.

Каждый датчик учитывает инерционность (апериодическое звено), шум, дискретность
(разрешение), период опроса и возможные отказы: залипание, дрейф, обрыв связи.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass


@dataclass
class SensorFault:
    """Отказ датчика: kind = stuck | drift | dropout | offset."""
    sensor: str          # temperature | humidity | co2 | presence
    kind: str
    start_h: float
    end_h: float = 1e9
    value: float = 0.0   # дрейф в ед./ч или постоянное смещение

    def active(self, t_h: float) -> bool:
        return self.start_h <= t_h < self.end_h


class Sensor:
    def __init__(self, name: str, noise: float, resolution: float, tau_s: float, period_s: float,
                 lo: float, hi: float, rng: random.Random):
        self.name, self.noise, self.res = name, noise, resolution
        self.tau, self.period, self.lo, self.hi, self.rng = tau_s, period_s, lo, hi, rng
        self._filtered: float | None = None
        self._held: float | None = None
        self._last_sample = -1e9

    def measure(self, true_value: float, t_s: float, dt: float, faults: list[SensorFault]) -> float:
        # инерционность чувствительного элемента
        if self._filtered is None:
            self._filtered = true_value
        else:
            a = dt / (self.tau + dt)
            self._filtered += a * (true_value - self._filtered)
        t_h = t_s / 3600.0
        fault = next((f for f in faults if f.sensor == self.name and f.active(t_h)), None)
        if t_s - self._last_sample >= self.period - 1e-9:
            self._last_sample = t_s
            v = self._filtered + self.rng.gauss(0.0, self.noise)
            if fault is not None and fault.kind == "drift":
                v += fault.value * (t_h - fault.start_h)
            if fault is not None and fault.kind == "offset":
                v += fault.value
            v = round(v / self.res) * self.res
            v = min(self.hi, max(self.lo, v))
            if fault is not None and fault.kind == "stuck" and self._held is not None:
                v = self._held
            self._held = v
        if fault is not None and fault.kind == "dropout":
            return math.nan
        return self._held if self._held is not None else true_value


@dataclass
class Measurements:
    """Результаты измерений, передаваемые контроллеру."""
    t_air: float
    rh: float
    co2: float
    t_out: float
    presence: bool


class SensorSuite:
    """Набор датчиков: DHT22 (T, RH), MH-Z19B (CO2), DS18B20 (T нар.), HC-SR501 (присутствие)."""

    def __init__(self, seed: int = 1, faults: list[SensorFault] | None = None):
        self.rng = random.Random(seed)
        self.faults = list(faults or [])
        self.temperature = Sensor("temperature", 0.1, 0.1, 10.0, 2.0, -40.0, 80.0, self.rng)
        self.humidity = Sensor("humidity", 0.6, 0.1, 8.0, 2.0, 0.0, 100.0, self.rng)
        self.co2 = Sensor("co2", 10.0, 1.0, 60.0, 5.0, 0.0, 5000.0, self.rng)
        self.t_outdoor = Sensor("t_out", 0.1, 0.0625, 30.0, 10.0, -55.0, 125.0, self.rng)

    def read(self, state, dist, t_s: float, dt: float) -> Measurements:
        presence = dist.occupants > 0
        f = next((x for x in self.faults if x.sensor == "presence" and x.active(t_s / 3600.0)), None)
        if f is not None:
            presence = bool(f.value)
        elif presence and self.rng.random() < 0.02:   # пропуск срабатывания ИК-датчика
            presence = False
        return Measurements(
            t_air=self.temperature.measure(state.t_air, t_s, dt, self.faults),
            rh=self.humidity.measure(state.rh, t_s, dt, self.faults),
            co2=self.co2.measure(state.co2, t_s, dt, self.faults),
            t_out=self.t_outdoor.measure(dist.t_out, t_s, dt, self.faults),
            presence=presence,
        )
