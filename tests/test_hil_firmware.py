"""Полунатурный тест: прошивка Arduino, собранная для ПК, управляет моделью помещения."""
import shutil
import subprocess
from pathlib import Path

import pytest

from microclimate import simulate, winter_workday
from microclimate.hil import SerialController, decode_commands, encode_measurements
from microclimate.sensors import Measurements

ROOT = Path(__file__).resolve().parents[1]


def test_protocol_roundtrip():
    line = encode_measurements(Measurements(21.5, 34.2, 812.0, -10.0, True), 10.0)
    assert line == "S,10,21.50,34.2,812,1\n"
    cmd, mode = decode_commands("A,45,0,60,100,CMF\r\n")
    assert (cmd.heater, cmd.fan, cmd.humidifier, mode) == (0.45, 0.6, 1.0, "CMF")
    assert decode_commands("garbage") is None


@pytest.fixture(scope="module")
def firmware_binary(tmp_path_factory):
    if shutil.which("g++") is None:
        pytest.skip("нет компилятора g++")
    out = tmp_path_factory.mktemp("fw") / "fw"
    host = ROOT / "tests" / "host_arduino"
    subprocess.run(["g++", "-O2", "-std=c++17", f"-I{host}", "-x", "c++", "-include", "Arduino.h",
                    str(ROOT / "firmware" / "microclimate_controller" / "microclimate_controller.ino"),
                    "-x", "c++", str(host / "main.cpp"), "-o", str(out)], check=True)
    return out


class PipePort:
    def __init__(self, proc):
        self.proc = proc

    def write(self, data):
        self.proc.stdin.write(data)
        self.proc.stdin.flush()

    def readline(self):
        return self.proc.stdout.readline()


def test_firmware_controls_virtual_room(firmware_binary):
    proc = subprocess.Popen([str(firmware_binary)], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        res = simulate(winter_workday(), SerialController(PipePort(proc)))
    finally:
        proc.stdin.close()
        proc.wait(timeout=10)
    m = res.metrics
    assert m["comfort_t_pct"] > 90.0
    assert m["co2_max_ppm"] < 1100.0
