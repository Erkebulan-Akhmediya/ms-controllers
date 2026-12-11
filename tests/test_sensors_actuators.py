import math

from microclimate.actuators import ActuatorBank, Commands
from microclimate.plant import Disturbance, PlantState
from microclimate.sensors import SensorFault, SensorSuite


def _d(occ=0):
    return Disturbance(t_out=-10.0, rh_out=80.0, co2_out=420.0, occupants=occ, solar_w=0.0)


def test_sensor_noise_and_resolution():
    s = SensorSuite(seed=3)
    st = PlantState(t_air=22.0, t_mass=22.0, rho_v=0.007, co2=800.0)
    vals = [s.read(st, _d(), k * 2.0, 2.0).t_air for k in range(200)]
    assert all(abs(v - 22.0) < 0.6 for v in vals)
    assert all(abs(v * 10 - round(v * 10)) < 1e-6 for v in vals)


def test_sensor_faults():
    faults = [SensorFault("co2", "stuck", 0.01), SensorFault("temperature", "dropout", 0.0, 1.0)]
    s = SensorSuite(seed=1, faults=faults)
    st = PlantState(t_air=22.0, t_mass=22.0, rho_v=0.007, co2=800.0)
    first = s.read(st, _d(), 0.0, 5.0)
    assert math.isnan(first.t_air)
    st.co2 = 1500.0
    vals = {s.read(st, _d(), 100.0 + k * 5.0, 5.0).co2 for k in range(50)}
    assert len(vals) == 1                     # залипшее значение не меняется


def test_actuator_energy_and_compressor_protection():
    bank = ActuatorBank()
    for _ in range(360):                       # 1 ч нагрева на полную мощность
        bank.apply(Commands(heater=1.0), 10.0)
    assert 7.5 < bank.energy_kwh()["heater"] <= 8.0
    starts = 0
    for k in range(60):                        # команда «вкл/выкл» каждые 10 с
        bank.apply(Commands(cooler=float(k % 2)), 10.0)
    starts = bank.cooler.starts
    assert starts <= 2                         # минимальное время работы/простоя 3 мин
