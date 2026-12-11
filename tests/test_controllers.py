from microclimate.controllers import PID, FuzzyVentilation, IntelligentController
from microclimate.sensors import Measurements


def test_pid_first_order_plant_converges():
    pid = PID(2.0, 50.0, 0.0, 0.0, 1.0)
    y = 0.0
    for _ in range(3000):
        u = pid.update(1.0, y, 0.1)
        y += 0.1 * (2.0 * u - y) / 5.0
    assert abs(y - 1.0) < 0.01


def test_pid_anti_windup_limits_integral():
    pid = PID(1.0, 10.0, 0.0, 0.0, 1.0)
    for _ in range(1000):
        pid.update(100.0, 0.0, 1.0)           # недостижимая уставка
    assert pid.i_term < 1.5


def test_fuzzy_ventilation_monotonic_in_co2():
    f = FuzzyVentilation()
    outs = [f.infer(c, 0.0, 0.0) for c in range(400, 1600, 50)]
    assert all(b >= a - 1e-9 for a, b in zip(outs, outs[1:]))
    assert outs[0] == 0.0 and outs[-1] == 1.0
    assert f.infer(900, 0.0, 2.0) < f.infer(900, 0.0, 0.0)   # в холодном помещении меньше


def test_intelligent_detects_open_window():
    c = IntelligentController(season="winter")
    t, temp = 0.0, 22.0
    for _ in range(60):
        c.update(Measurements(temp, 35.0, 800.0, -10.0, True), t, 10.0)
        t += 10.0
    for _ in range(30):                        # падение 1 °C/мин
        temp -= 1.0 / 6
        cmd = c.update(Measurements(temp, 35.0, 800.0, -10.0, True), t, 10.0)
        t += 10.0
    assert "WINDOW" in c.alarms and cmd.heater == 0.0 and cmd.fan == 0.0
