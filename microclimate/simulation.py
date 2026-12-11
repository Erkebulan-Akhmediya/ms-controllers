"""Имитационная модель: замкнутый контур «объект - датчики - контроллер - исполнительные устройства».

Модель выполняет эксперимент по сценарию, протоколирует все сигналы и вычисляет
показатели качества управления и энергоэффективности.
"""
from __future__ import annotations

import csv
import math
from dataclasses import dataclass, field

from .actuators import ActuatorBank
from .config import ComfortSettings, RoomParams
from .disturbances import Scenario
from .plant import RoomModel
from .sensors import SensorSuite

LOG_KEYS = ("t_h", "t_air", "t_mass", "rh", "co2", "t_out", "occupants", "window",
            "m_t", "m_rh", "m_co2", "setpoint", "heater", "cooler", "fan", "humidifier", "power_w")


@dataclass
class SimResult:
    scenario: str
    controller: str
    log: dict = field(default_factory=dict)
    metrics: dict = field(default_factory=dict)
    events: list = field(default_factory=list)

    def to_csv(self, path):
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(LOG_KEYS)
            for i in range(len(self.log["t_h"])):
                w.writerow([round(self.log[k][i], 4) for k in LOG_KEYS])


def compute_metrics(log: dict, dt: float, comfort: ComfortSettings, season: str, bank: ActuatorBank) -> dict:
    sp = comfort.t_comfort if season == "winter" else comfort.t_comfort_summer
    occ = [i for i, n in enumerate(log["occupants"]) if n > 0]
    n = max(1, len(occ))
    t_ok = sum(1 for i in occ if abs(log["t_air"][i] - sp) <= comfort.t_band)
    rh_ok = sum(1 for i in occ if comfort.rh_min <= log["rh"][i] <= comfort.rh_max)
    co2_ok = sum(1 for i in occ if log["co2"][i] <= comfort.co2_limit)
    all_ok = sum(1 for i in occ if abs(log["t_air"][i] - sp) <= comfort.t_band
                 and comfort.rh_min <= log["rh"][i] <= comfort.rh_max and log["co2"][i] <= comfort.co2_limit)
    dh = sum(max(0.0, abs(log["t_air"][i] - sp) - comfort.t_band) for i in occ) * dt / 3600.0
    iae = sum(abs(log["t_air"][i] - sp) for i in occ) * dt / 3600.0
    energy = bank.energy_kwh()
    return {
        "comfort_t_pct": 100.0 * t_ok / n,
        "comfort_rh_pct": 100.0 * rh_ok / n,
        "comfort_co2_pct": 100.0 * co2_ok / n,
        "comfort_all_pct": 100.0 * all_ok / n,
        "discomfort_deg_h": dh,
        "iae_deg_h": iae,
        "co2_max_ppm": max((log["co2"][i] for i in occ), default=0.0),
        "co2_mean_ppm": sum(log["co2"][i] for i in occ) / n,
        "t_min_occ": min((log["t_air"][i] for i in occ), default=math.nan),
        "t_max_occ": max((log["t_air"][i] for i in occ), default=math.nan),
        "energy_kwh": sum(energy.values()),
        **{f"energy_{k}_kwh": v for k, v in energy.items()},
        "peak_power_kw": max(log["power_w"]) / 1000.0,
        "heater_starts": bank.heater.starts,
        "cooler_starts": bank.cooler.starts,
        "fan_starts": bank.fan.starts,
    }


def simulate(scenario: Scenario, controller, room: RoomParams | None = None,
             comfort: ComfortSettings | None = None, dt: float = 10.0, seed: int = 1,
             log_every: int = 3) -> SimResult:
    """Выполнить имитационный эксперимент."""
    room = room or RoomParams()
    comfort = comfort or controller.c
    plant = RoomModel(room, t0=scenario.t0, rh0=scenario.rh0, co2_0=450.0)
    sensors = SensorSuite(seed=seed, faults=scenario.faults)
    bank = ActuatorBank()
    log = {k: [] for k in LOG_KEYS}
    full = {k: [] for k in ("t_air", "rh", "co2", "occupants", "power_w")}
    steps = int(scenario.duration_h * 3600.0 / dt)
    for k in range(steps):
        t = k * dt
        dist = scenario.at(t)
        meas = sensors.read(plant.state, dist, t, dt)
        cmd = controller.update(meas, t, dt).clipped()
        u = bank.apply(cmd, dt)
        s = plant.step(u, dist, dt)
        power = bank.power_w()
        for key, val in (("t_air", s.t_air), ("rh", s.rh), ("co2", s.co2),
                         ("occupants", dist.occupants), ("power_w", power)):
            full[key].append(val)
        if k % log_every == 0:
            row = (t / 3600.0, s.t_air, s.t_mass, s.rh, s.co2, dist.t_out, dist.occupants,
                   float(dist.window_open), meas.t_air, meas.rh, meas.co2, controller.setpoint,
                   cmd.heater, cmd.cooler, cmd.fan, cmd.humidifier, power)
            for key, val in zip(LOG_KEYS, row):
                log[key].append(val)
    metrics = compute_metrics(full, dt, comfort, scenario.season, bank)
    return SimResult(scenario.name, controller.name, log, metrics, list(controller.events))
