"""Настройка контроллера на имитационной модели («воздействие на объект»).

Имитационная модель перебирает параметры интеллектуального регулятора, оценивает
каждый вариант по интегральному критерию J и возвращает лучший набор параметров,
который затем загружается в контроллер, управляющий объектом.
"""
from __future__ import annotations

import itertools
from dataclasses import dataclass

from .controllers import IntelligentController
from .simulation import simulate


def objective(metrics: dict) -> float:
    """J = энергия (кВт*ч) + 10 * дискомфорт (°C*ч) + 0.5 * (100 - доля комфорта, %)."""
    return metrics["energy_kwh"] + 10.0 * metrics["discomfort_deg_h"] + 0.5 * (100.0 - metrics["comfort_all_pct"])


@dataclass
class TuningResult:
    best_params: dict
    best_j: float
    table: list   # [(params, J, metrics)]


def tune(scenario, grid: dict | None = None, dt: float = 20.0, seed: int = 1) -> TuningResult:
    grid = grid or {"kp": [0.3, 0.6, 1.0, 1.5], "ti": [300.0, 900.0, 1800.0], "fuzzy_scale": [0.9, 1.0, 1.1]}
    keys = list(grid)
    table = []
    for values in itertools.product(*(grid[k] for k in keys)):
        params = dict(zip(keys, values))
        ctrl = IntelligentController(season=scenario.season, schedule=scenario.schedule, **params)
        res = simulate(scenario, ctrl, dt=dt, seed=seed)
        table.append((params, objective(res.metrics), res.metrics))
    table.sort(key=lambda row: row[1])
    return TuningResult(table[0][0], table[0][1], table)
