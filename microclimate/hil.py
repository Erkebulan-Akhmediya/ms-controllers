"""Полунатурное моделирование (Hardware-in-the-Loop).

Виртуальный объект (модель помещения) работает на ПК, а алгоритм управления - на
реальном контроллере Arduino (firmware/microclimate_controller). Обмен по UART:

    ПК -> Arduino:  S,<dt_s>,<T_°C>,<RH_%>,<CO2_ppm>,<присутствие 0/1>\\n
    Arduino -> ПК:  A,<нагрев_%>,<охлаждение_%>,<вентиляция_%>,<увлажнение_%>,<режим>\\n
"""
from __future__ import annotations

import time

from .actuators import Commands
from .controllers import Controller
from .sensors import Measurements


def encode_measurements(m: Measurements, dt: float) -> str:
    def f(x, fmt):
        return "nan" if x != x else format(x, fmt)
    return f"S,{dt:.0f},{f(m.t_air, '.2f')},{f(m.rh, '.1f')},{f(m.co2, '.0f')},{int(m.presence)}\n"


def decode_commands(line: str) -> tuple[Commands, str] | None:
    parts = line.strip().split(",")
    if len(parts) < 6 or parts[0] != "A":
        return None
    try:
        h, c, fan, hum = (int(p) / 100.0 for p in parts[1:5])
    except ValueError:
        return None
    return Commands(h, c, fan, hum), parts[5]


class SerialController(Controller):
    """Контроллер-заместитель: передаёт измерения на Arduino и получает команды."""
    name = "arduino"

    def __init__(self, port, season="winter", timeout=2.0):
        super().__init__(season=season)
        self.port, self.timeout = port, timeout
        self.last = Commands()

    def update(self, m, t, dt):
        self.port.write(encode_measurements(m, dt).encode("ascii"))
        deadline = time.monotonic() + self.timeout
        while time.monotonic() < deadline:
            line = self.port.readline().decode("ascii", "ignore")
            res = decode_commands(line)
            if res:
                self.last, self.mode = res
                break
        else:
            self.log(t, "нет ответа контроллера - сохраняются прежние команды")
        return self.last


def run_hil(port_name: str, scenario, speed: float = 60.0, dt: float = 10.0):
    """Запуск полунатурного эксперимента. Требуется пакет pyserial."""
    import serial  # pyserial

    from .simulation import simulate

    with serial.Serial(port_name, 9600, timeout=0.5) as port:
        time.sleep(2.0)                      # перезапуск Arduino после открытия порта
        ctrl = SerialController(port, season=scenario.season)

        class Paced:
            name, c = ctrl.name, ctrl.c

            @property
            def setpoint(self):
                return ctrl.setpoint

            @property
            def events(self):
                return ctrl.events

            def update(self, m, t, dt_):
                cmd = ctrl.update(m, t, dt_)
                time.sleep(dt_ / speed)
                if int(t) % 600 == 0:
                    print(f"{t / 3600:6.2f} ч  T={m.t_air:5.2f}  CO2={m.co2:5.0f}  -> {cmd} [{ctrl.mode}]")
                return cmd

        res = simulate(scenario, Paced(), dt=dt)
    for k, v in res.metrics.items():
        print(k, v)
    return res
