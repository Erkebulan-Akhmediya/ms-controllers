/*
 * Лабораторная работа № 6. ВЕДОМАЯ плата - модель шлюза IoT.
 * Принимает пакеты счётчика электроэнергии по I2C и выводит значения
 * в монитор последовательного порта (Serial, 9600 бод).
 *
 * Вариант 1: адрес ведомой платы - 1, задержка приёма данных - 1000 мкс.
 */
#include <Wire.h>

const uint8_t MY_ADDR = 1;                 // адрес этой платы на шине I2C
const unsigned int RECEIVE_DELAY_US = 1000;

struct Packet {
  uint16_t current_mA;
  uint16_t power_W;
  uint32_t energy_mWh;
  uint16_t peak_W;
  uint32_t seq;
  uint8_t crc;
};

volatile uint8_t rx[sizeof(Packet)];
volatile uint8_t rxLen = 0;
volatile bool ready = false;

// Обработчик прерывания I2C: только копирует байты, вывод - в loop()
void receiveEvent(int bytes) {
  uint8_t n = 0;
  while (Wire.available()) {
    uint8_t b = Wire.read();
    if (n < sizeof(Packet)) rx[n++] = b;
  }
  rxLen = n;
  ready = true;
}

void setup() {
  Wire.begin(MY_ADDR);                     // ведомое устройство с адресом 1
  Wire.onReceive(receiveEvent);
  Serial.begin(9600);
  Serial.println("IoT gateway: waiting for energy meter data...");
}

void loop() {
  if (!ready) return;
  Packet p;
  noInterrupts();
  memcpy(&p, (const void *)rx, sizeof(Packet));
  uint8_t len = rxLen;
  ready = false;
  interrupts();
  delayMicroseconds(RECEIVE_DELAY_US);

  uint8_t c = 0;
  for (uint8_t i = 0; i < sizeof(Packet) - 1; i++) c ^= ((uint8_t *)&p)[i];
  if (len != sizeof(Packet) || c != p.crc) {
    Serial.println("Packet error");
    return;
  }
  Serial.print("#"); Serial.print(p.seq);
  Serial.print(" I="); Serial.print(p.current_mA / 1000.0, 3); Serial.print(" A");
  Serial.print(" P="); Serial.print(p.power_W); Serial.print(" W");
  Serial.print(" E="); Serial.print(p.energy_mWh / 1000000.0, 6); Serial.print(" kWh");
  Serial.print(" Pmax="); Serial.print(p.peak_W); Serial.println(" W");
}
