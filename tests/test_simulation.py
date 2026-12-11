import pytest

from microclimate import simulate, summer_workday, winter_workday
from microclimate.controllers import make_controller
from microclimate.sensors import SensorFault


@pytest.fixture(scope="module")
def winter_results():
    sc = winter_workday()
    return {n: simulate(sc, make_controller(n, sc)) for n in ("onoff", "pid", "intelligent")}


def test_intelligent_keeps_comfort_in_winter(winter_results):
    m = winter_results["intelligent"].metrics
    assert m["comfort_all_pct"] > 95.0
    assert m["co2_max_ppm"] < 1000.0


def test_intelligent_saves_energy(winter_results):
    e = {k: r.metrics["energy_kwh"] for k, r in winter_results.items()}
    assert e["intelligent"] < 0.9 * e["onoff"]
    assert e["intelligent"] < 0.9 * e["pid"]


def test_summer_cooling_comfort():
    sc = summer_workday()
    m = simulate(sc, make_controller("intelligent", sc)).metrics
    assert m["comfort_t_pct"] > 95.0 and m["energy_heater_kwh"] == 0.0


def test_fault_handling_keeps_co2_bounded():
    sc = winter_workday(faults=[SensorFault("co2", "stuck", 9.1, 13.0)])
    m = simulate(sc, make_controller("intelligent", sc)).metrics
    assert m["co2_max_ppm"] < 1200.0
