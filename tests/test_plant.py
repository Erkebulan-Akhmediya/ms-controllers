import pytest

from microclimate.config import RoomParams
from microclimate.plant import Disturbance, PlantInputs, RoomModel, relative_humidity, vapor_density


def dist(**kw):
    base = dict(t_out=20.0, rh_out=50.0, co2_out=420.0, occupants=0, solar_w=0.0)
    base.update(kw)
    return Disturbance(**base)


def test_humidity_conversion_roundtrip():
    for t in (-10.0, 0.0, 22.0, 35.0):
        for rh in (20.0, 50.0, 90.0):
            assert relative_humidity(t, vapor_density(t, rh)) == pytest.approx(rh, rel=1e-9)


def test_equilibrium_without_inputs():
    m = RoomModel(t0=20.0, rh0=50.0, co2_0=420.0)
    for _ in range(360):
        m.step(PlantInputs(), dist(), 10.0)
    assert m.state.t_air == pytest.approx(20.0, abs=1e-6)
    assert m.state.co2 == pytest.approx(420.0, abs=1e-6)


def test_heater_raises_temperature_and_steady_state_matches_ua():
    p = RoomParams()
    m = RoomModel(p, t0=0.0, rh0=50.0)
    for _ in range(int(1500 * 3600 / 300)):     # постоянная времени стен ~140 ч
        m.step(PlantInputs(q_heat_w=2000.0), dist(t_out=0.0), 300.0)
    ua_wall = 1 / (1 / p.ua_air_mass + 1 / p.ua_mass_out)
    ua = p.ua_air_out + ua_wall + 1.2 * 1005 * p.infiltration_ach * p.volume / 3600
    assert m.state.t_air == pytest.approx(2000.0 / ua, rel=0.02)


def test_people_raise_co2_and_ventilation_lowers_it():
    m = RoomModel(co2_0=420.0)
    for _ in range(180):
        m.step(PlantInputs(), dist(occupants=20), 10.0)
    high = m.state.co2
    assert high > 1000.0
    for _ in range(180):
        m.step(PlantInputs(vent_m3s=0.3), dist(occupants=20), 10.0)
    assert m.state.co2 < high


def test_rh_never_exceeds_100():
    m = RoomModel(t0=20.0, rh0=95.0)
    for _ in range(100):
        m.step(PlantInputs(humid_kgs=0.01), dist(), 10.0)
    assert m.state.rh <= 100.0 + 1e-9
