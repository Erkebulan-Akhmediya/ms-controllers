"""Сценарии внешних воздействий: погода, присутствие людей, открытое окно, отказы датчиков."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable

from .plant import Disturbance, p_sat
from .sensors import SensorFault

HOUR = 3600.0


def _occupancy_workday(t_h: float, peak: int) -> int:
    """Расписание аудитории: занятия 9:00-13:00 и 14:00-18:00, обед 13-14."""
    h = t_h % 24.0
    if 9.0 <= h < 13.0:
        return peak
    if 13.0 <= h < 14.0:
        return max(1, peak // 5)
    if 14.0 <= h < 18.0:
        return peak - 2
    return 0


@dataclass
class Scenario:
    """Сценарий имитационного эксперимента."""
    name: str
    duration_h: float
    t_out: Callable[[float], float]
    rh_out: Callable[[float], float]
    occupants: Callable[[float], int]
    solar: Callable[[float], float]
    co2_out: float = 420.0
    season: str = "winter"                 # winter | summer
    t0: float = 17.0                       # начальная температура помещения
    rh0: float = 35.0
    windows: list[tuple[float, float]] = field(default_factory=list)  # интервалы (ч)
    faults: list[SensorFault] = field(default_factory=list)
    schedule: list[tuple[float, float]] = field(default_factory=lambda: [(9.0, 18.0)])

    def at(self, t_s: float) -> Disturbance:
        t_h = t_s / HOUR
        window = any(a <= t_h < b for a, b in self.windows)
        return Disturbance(t_out=self.t_out(t_h), rh_out=self.rh_out(t_h), co2_out=self.co2_out,
                           occupants=self.occupants(t_h), solar_w=self.solar(t_h), window_open=window)

    def scheduled_start(self, t_s: float) -> float | None:
        """Время (с) начала ближайшего занятия по расписанию в пределах суток."""
        t_h = t_s / HOUR
        day = math.floor(t_h / 24.0) * 24.0
        for start, _ in self.schedule:
            for d in (day, day + 24.0):
                if d + start >= t_h:
                    return (d + start) * HOUR
        return None


def rh_from_dewpoint(t_c: float, dewpoint_c: float) -> float:
    """Относительная влажность наружного воздуха при постоянной точке росы."""
    return min(100.0, 100.0 * p_sat(dewpoint_c) / p_sat(t_c))


def _solar(t_h: float, peak: float) -> float:
    h = t_h % 24.0
    if 8.0 <= h <= 17.0:
        return peak * math.sin(math.pi * (h - 8.0) / 9.0)
    return 0.0


def winter_workday(peak_people: int = 20, windows=None, faults=None, duration_h: float = 24.0) -> Scenario:
    """Зимний рабочий день: от -17 °C ночью до -7 °C днём, точка росы -15 °C."""
    t_out = lambda h: -12.0 + 5.0 * math.sin(2 * math.pi * (h - 9.0) / 24.0)  # noqa: E731
    return Scenario(
        name="winter",
        duration_h=duration_h,
        t_out=t_out,
        rh_out=lambda h: rh_from_dewpoint(t_out(h), -15.0),
        occupants=lambda h: _occupancy_workday(h, peak_people),
        solar=lambda h: _solar(h, 500.0),
        season="winter", t0=17.0, rh0=35.0,
        windows=list(windows or []), faults=list(faults or []),
    )


def summer_workday(peak_people: int = 20, windows=None, faults=None, duration_h: float = 24.0) -> Scenario:
    """Летний рабочий день: от 22 °C ночью до 36 °C днём, точка росы +11 °C."""
    t_out = lambda h: 29.0 + 7.0 * math.sin(2 * math.pi * (h - 9.0) / 24.0)  # noqa: E731
    return Scenario(
        name="summer",
        duration_h=duration_h,
        t_out=t_out,
        rh_out=lambda h: rh_from_dewpoint(t_out(h), 11.0),
        occupants=lambda h: _occupancy_workday(h, peak_people),
        solar=lambda h: _solar(h, 1500.0),
        season="summer", t0=26.0, rh0=40.0,
        windows=list(windows or []), faults=list(faults or []),
    )


SCENARIOS = {"winter": winter_workday, "summer": summer_workday}
