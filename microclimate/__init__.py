"""Интеллектуальная система управления микроклиматом помещения.

Пакет реализует принцип взаимодействия компонентов:

    объект управления -> датчики -> контроллер -> исполнительные устройства
                         ^                                   |
                         +------- воздействие на объект -----+
    имитационная модель (эксперименты и анализ) получает данные объекта и
    контроллера и по результатам экспериментов настраивает контроллер.
"""

from .config import ComfortSettings, RoomParams
from .plant import RoomModel, PlantState, PlantInputs
from .disturbances import Scenario, winter_workday, summer_workday
from .sensors import SensorSuite, Measurements, SensorFault
from .actuators import ActuatorBank, Commands
from .controllers import OnOffController, PIDController, IntelligentController, make_controller
from .simulation import simulate, SimResult

__all__ = [
    "ComfortSettings", "RoomParams", "RoomModel", "PlantState", "PlantInputs",
    "Scenario", "winter_workday", "summer_workday", "SensorSuite", "Measurements",
    "SensorFault", "ActuatorBank", "Commands", "OnOffController", "PIDController",
    "IntelligentController", "make_controller", "simulate", "SimResult",
]

__version__ = "1.0.0"
