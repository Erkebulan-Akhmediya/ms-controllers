"""Исполнительные устройства (выполнение действий).

Команды контроллера (0..1) преобразуются в физические воздействия на объект с
учётом инерционности, насыщения, минимального времени работы/простоя компрессора
и учётом потребляемой электроэнергии.
"""
from __future__ import annotations

from dataclasses import dataclass

from .plant import PlantInputs


@dataclass
class Commands:
    """Управляющие команды контроллера, доли от максимума 0..1."""
    heater: float = 0.0
    cooler: float = 0.0
    fan: float = 0.0
    humidifier: float = 0.0

    def clipped(self) -> "Commands":
        c = lambda x: 0.0 if x != x else min(1.0, max(0.0, x))  # noqa: E731 (NaN -> 0)
        return Commands(c(self.heater), c(self.cooler), c(self.fan), c(self.humidifier))


class Actuator:
    def __init__(self, name: str, max_output: float, tau_s: float, min_on_s: float = 0.0,
                 min_off_s: float = 0.0, on_threshold: float = 0.02):
        self.name, self.max_output, self.tau = name, max_output, tau_s
        self.min_on, self.min_off, self.on_thr = min_on_s, min_off_s, on_threshold
        self.level = 0.0          # текущая доля мощности 0..1
        self.on = False
        self._since_switch = 1e9
        self.starts = 0
        self.energy_j = 0.0

    def electrical_power(self, level: float) -> float:
        raise NotImplementedError

    def apply(self, cmd: float, dt: float) -> float:
        self._since_switch += dt
        # гистерезис включения: вкл. при cmd > порога, выкл. при cmd < 0.5*порога
        want_on = cmd > self.on_thr if not self.on else cmd >= 0.5 * self.on_thr
        if want_on != self.on:
            allowed = self._since_switch >= (self.min_off if want_on else self.min_on)
            if allowed:
                self.on = want_on
                self._since_switch = 0.0
                if want_on:
                    self.starts += 1
        target = cmd if self.on else 0.0
        if self.on and target < self.on_thr:
            target = self.on_thr            # удержание минимальной мощности до истечения min_on
        a = dt / (self.tau + dt)
        self.level += a * (target - self.level)
        self.energy_j += self.electrical_power(self.level) * dt
        return self.level * self.max_output

    @property
    def energy_kwh(self) -> float:
        return self.energy_j / 3.6e6


class Heater(Actuator):
    """Электрический конвектор/калорифер 8 кВт (симисторное управление)."""
    def __init__(self):
        super().__init__("heater", 8000.0, 60.0)

    def electrical_power(self, level):
        return level * self.max_output


class Cooler(Actuator):
    """Сплит-система 7 кВт по холоду, COP = 3, защита компрессора 3 мин."""
    COP = 3.0

    def __init__(self):
        super().__init__("cooler", 7000.0, 90.0, min_on_s=180.0, min_off_s=180.0, on_threshold=0.05)

    def electrical_power(self, level):
        return level * self.max_output / self.COP + (25.0 if self.on else 0.0)


class Fan(Actuator):
    """Приточно-вытяжная установка с рекуператором, до 0,3 м3/с (1080 м3/ч)."""
    def __init__(self):
        super().__init__("fan", 0.30, 20.0)

    def electrical_power(self, level):
        return 420.0 * level ** 3 + (8.0 if self.on else 0.0)


class Humidifier(Actuator):
    """Паровой увлажнитель 2,5 кг/ч (0,72 кВт*ч на 1 кг пара)."""
    def __init__(self):
        super().__init__("humidifier", 2.5 / 3600.0, 120.0)

    def electrical_power(self, level):
        return level * 2.5 * 720.0


class ActuatorBank:
    def __init__(self):
        self.heater, self.cooler, self.fan, self.humidifier = Heater(), Cooler(), Fan(), Humidifier()

    @property
    def all(self):
        return (self.heater, self.cooler, self.fan, self.humidifier)

    def apply(self, cmd: Commands, dt: float) -> PlantInputs:
        cmd = cmd.clipped()
        q_cool = self.cooler.apply(cmd.cooler, dt)
        return PlantInputs(
            q_heat_w=self.heater.apply(cmd.heater, dt),
            q_cool_w=q_cool,
            vent_m3s=self.fan.apply(cmd.fan, dt),
            humid_kgs=self.humidifier.apply(cmd.humidifier, dt),
            dehumid_kgs=0.12 * q_cool / 2.45e6,   # скрытая составляющая холода ~12 %
        )

    def power_w(self) -> float:
        return sum(a.electrical_power(a.level) for a in self.all)

    def energy_kwh(self) -> dict:
        return {a.name: a.energy_kwh for a in self.all}
