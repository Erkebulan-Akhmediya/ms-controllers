"""Объект управления: тепловлажностная модель помещения и модель CO2.

Модель двухузловая по теплу (воздух + ограждающие конструкции), однокомпонентная
по влаге (плотность водяного пара) и по углекислому газу:

    C_a dT_a/dt = UA_am (T_m - T_a) + UA_ao (T_o - T_a) + Q_вент + Q_нагр - Q_охл + Q_люди + Q_солн
    C_m dT_m/dt = UA_am (T_a - T_m) + UA_mo (T_o - T_m)
    V_w dρ_v/dt = G_люди + G_увл - G_осуш + L (ρ_v,o - ρ_v)
    V dC/dt     = 1e6 * n * g_CO2 + L (C_o - C)
"""
from __future__ import annotations

import math
from dataclasses import dataclass, replace

from .config import CP_AIR, R_VAPOR, RHO_AIR, RoomParams


def p_sat(t_c: float) -> float:
    """Давление насыщенного пара над водой (формула Магнуса), Па."""
    return 610.94 * math.exp(17.625 * t_c / (t_c + 243.04))


def vapor_density(t_c: float, rh_percent: float) -> float:
    """Плотность водяного пара, кг/м3, по температуре и относительной влажности."""
    return rh_percent / 100.0 * p_sat(t_c) / (R_VAPOR * (t_c + 273.15))


def relative_humidity(t_c: float, rho_v: float) -> float:
    """Относительная влажность, %, по температуре и плотности пара."""
    return 100.0 * rho_v * R_VAPOR * (t_c + 273.15) / p_sat(t_c)


@dataclass
class PlantState:
    t_air: float = 18.0     # температура воздуха, °C
    t_mass: float = 18.0    # температура стен, °C
    rho_v: float = 0.0      # плотность пара, кг/м3 (0 -> задаётся из rh0)
    co2: float = 450.0      # концентрация CO2, ppm

    @property
    def rh(self) -> float:
        return relative_humidity(self.t_air, self.rho_v)


@dataclass
class PlantInputs:
    """Физические воздействия исполнительных устройств на объект."""
    q_heat_w: float = 0.0       # тепловая мощность нагревателя, Вт
    q_cool_w: float = 0.0       # холодопроизводительность кондиционера, Вт
    vent_m3s: float = 0.0       # расход приточно-вытяжной вентиляции, м3/с
    humid_kgs: float = 0.0      # подача пара увлажнителем, кг/с
    dehumid_kgs: float = 0.0    # осушение кондиционером, кг/с


@dataclass
class Disturbance:
    """Внешние возмущения в момент времени t."""
    t_out: float
    rh_out: float
    co2_out: float
    occupants: int
    solar_w: float
    window_open: bool = False


class RoomModel:
    """Виртуальный объект управления - помещение."""

    def __init__(self, params: RoomParams | None = None, t0: float = 18.0, rh0: float = 35.0,
                 co2_0: float = 450.0):
        self.p = params or RoomParams()
        self.state = PlantState(t_air=t0, t_mass=t0, rho_v=vapor_density(t0, rh0), co2=co2_0)

    def airflow(self, u: PlantInputs, d: Disturbance) -> tuple[float, float]:
        """Возвращает (суммарный воздухообмен, расход без рекуперации), м3/с."""
        infil = self.p.infiltration_ach * self.p.volume / 3600.0
        window = self.p.window_flow_m3s if d.window_open else 0.0
        return infil + window + u.vent_m3s, infil + window

    def derivatives(self, s: PlantState, u: PlantInputs, d: Disturbance):
        p = self.p
        flow, flow_no_hr = self.airflow(u, d)
        q_vent = RHO_AIR * CP_AIR * (flow_no_hr + u.vent_m3s * (1.0 - p.heat_recovery)) * (d.t_out - s.t_air)
        q_people = d.occupants * p.person_heat_w
        dta = (p.ua_air_mass * (s.t_mass - s.t_air) + p.ua_air_out * (d.t_out - s.t_air) + q_vent
               + u.q_heat_w - u.q_cool_w + q_people + d.solar_w) / p.c_air
        dtm = (p.ua_air_mass * (s.t_air - s.t_mass) + p.ua_mass_out * (d.t_out - s.t_mass)) / p.c_mass
        rho_v_out = vapor_density(d.t_out, d.rh_out)
        drho = (d.occupants * p.person_vapor_kgs + u.humid_kgs - u.dehumid_kgs
                + flow * (rho_v_out - s.rho_v)) / (p.volume * p.moisture_buffer)
        dco2 = (1e6 * d.occupants * p.person_co2_m3s + flow * (d.co2_out - s.co2)) / p.volume
        return dta, dtm, drho, dco2

    def step(self, u: PlantInputs, d: Disturbance, dt: float) -> PlantState:
        """Шаг интегрирования (метод Рунге-Кутты 2-го порядка)."""
        s = self.state
        k1 = self.derivatives(s, u, d)
        mid = PlantState(s.t_air + 0.5 * dt * k1[0], s.t_mass + 0.5 * dt * k1[1],
                         s.rho_v + 0.5 * dt * k1[2], s.co2 + 0.5 * dt * k1[3])
        k2 = self.derivatives(mid, u, d)
        new = PlantState(s.t_air + dt * k2[0], s.t_mass + dt * k2[1],
                         max(0.0, s.rho_v + dt * k2[2]), max(0.0, s.co2 + dt * k2[3]))
        # конденсация: относительная влажность не может превышать 100 %
        rho_sat = vapor_density(new.t_air, 100.0)
        if new.rho_v > rho_sat:
            new = replace(new, rho_v=rho_sat)
        self.state = new
        return new
