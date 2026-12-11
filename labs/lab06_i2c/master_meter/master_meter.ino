/*
 * Лабораторная работа № 6. Изучение принципов работы IoT в программе Tinkercad.
 * ВЕДУЩАЯ плата: счётчик электроэнергии (ЛР № 5) + передача данных шлюзу по I2C.
 *
 * Вариант 1: U = 220 В, f = 50 Гц, циклов регистрации max/min тока - 50,
 * (отсчёты распределены на одном периоде сети; генератор в Tinkercad - 50 Гц),
 * задержка вывода на дисплей - 1000 мкс, скорость I2C - 10 кбит/с,
 * адрес ведомой платы - 1, задержка отправки данных - 1000 мкс.
 *
 * Подключение I2C: A4 (SDA) - A4, A5 (SCL) - A5, GND - GND (рис. 12).
 * Дробные значения передаются в формате с фиксированной точкой (целые числа,
 * умноженные на 1000) и восстанавливаются на ведомой плате.
 */
#include <Wire.h>
#include <LiquidCrystal.h>

const uint8_t SLAVE_ADDR = 1;            // адрес ведомой платы
const float VOLTAGE = 220.0;             // напряжение сети, В
const float FREQUENCY = 50.0;            // частота переменного тока, Гц
const int CYCLES = 50;                   // циклов регистрации max/min тока
const unsigned int LCD_DELAY_US = 1000;  // задержка вывода на дисплей, мкс
const unsigned int SEND_DELAY_US = 1000; // задержка отправки данных, мкс
const long I2C_SPEED_HZ = 10000;         // скорость передачи, бит/с
const int CURRENT_PIN = 1;               // вход датчика тока A1

LiquidCrystal lcd(8, 9, 4, 5, 6, 7);
double kilos = 0;                        // накопленная энергия, кВт*ч
int peakPower = 0;                       // пиковая мощность, Вт
unsigned long startMillis;

// Установка частоты SCL. Wire.setClock() на AVR не поддерживает частоты ниже
// ~31 кГц (регистр TWBR 8-битный), поэтому для 10 кГц включается предделитель 4:
// f_SCL = F_CPU / (16 + 2 * TWBR * 4^TWPS) = 16 МГц / (16 + 2*198*4) = 10 кГц.
void setI2CSpeed(long hz) {
  uint8_t ps = 0;
  long twbr = (F_CPU / hz - 16) / 2;
  while (twbr > 255 && ps < 3) {
    ps++;
    twbr = (F_CPU / hz - 16) / (2L << (2 * ps));
  }
  TWSR = (TWSR & ~0x03) | ps;
  TWBR = (uint8_t)twbr;
}

// Пакет данных: 5 полей + контрольная сумма = 15 байт (буфер Wire - 32 байта)
struct Packet {
  uint16_t current_mA;   // ток, мА (A * 1000)
  uint16_t power_W;      // мощность, Вт
  uint32_t energy_mWh;   // энергия, мВт*ч (кВт*ч * 1 000 000)
  uint16_t peak_W;       // пиковая мощность, Вт
  uint32_t seq;          // номер пакета
  uint8_t crc;           // контрольная сумма XOR
};

uint8_t checksum(const uint8_t *p, uint8_t n) {
  uint8_t c = 0;
  for (uint8_t i = 0; i < n; i++) c ^= p[i];
  return c;
}

void setup() {
  Wire.begin();                 // ведущее устройство
  setI2CSpeed(I2C_SPEED_HZ);
  Serial.begin(9600);
  lcd.begin(16, 2);
  lcd.print("Arduino");
  lcd.setCursor(0, 1);
  lcd.print("Energy Meter");
  startMillis = millis();
}

void loop() {
  static uint32_t seq = 0;
  int maxCurrent = 0, minCurrent = 1000;
  // CYCLES отсчётов равномерно распределены на одном периоде 1/FREQUENCY (20 мс при 50 Гц),
  // поэтому максимум синусоиды гарантированно попадает в выборку (шаг 400 мкс = 7,2 градуса).
  const unsigned long stepUs = (unsigned long)(1000000.0 / FREQUENCY / CYCLES);
  unsigned long t0 = micros();
  for (int i = 0; i < CYCLES; i++) {             // регистрация max и min тока
    while (micros() - t0 < (unsigned long)i * stepUs) {}
    int current = analogRead(CURRENT_PIN);
    if (current >= maxCurrent) maxCurrent = current;
    else if (current <= minCurrent) minCurrent = current;
  }
  if (maxCurrent <= 517) maxCurrent = 516;
  double rmsCurrent = ((maxCurrent - 516) * 0.707) / 11.8337;  // действующий ток, А
  int rmsPower = VOLTAGE * rmsCurrent;                          // активная мощность, Вт
  if (rmsPower > peakPower) peakPower = rmsPower;
  unsigned long now = millis();
  kilos += (double)rmsPower * ((double)(now - startMillis) / 60 / 60 / 1000000);  // кВт*ч
  startMillis = now;

  delayMicroseconds(LCD_DELAY_US);
  lcd.setCursor(0, 0);                            // вывод без lcd.clear() - нет мерцания
  lcd.print(rmsCurrent); lcd.print("A    ");
  lcd.setCursor(10, 0);
  lcd.print(rmsPower); lcd.print("W    ");
  lcd.setCursor(0, 1);
  lcd.print(kilos, 4); lcd.print("kWh ");
  lcd.setCursor(10, 1);
  lcd.print(peakPower); lcd.print("W    ");

  Packet p;
  p.current_mA = (uint16_t)(rmsCurrent * 1000.0 + 0.5);
  p.power_W = (uint16_t)rmsPower;
  p.energy_mWh = (uint32_t)(kilos * 1000000.0 + 0.5);
  p.peak_W = (uint16_t)peakPower;
  p.seq = ++seq;
  p.crc = checksum((const uint8_t *)&p, sizeof(Packet) - 1);

  delayMicroseconds(SEND_DELAY_US);
  Wire.beginTransmission(SLAVE_ADDR);
  Wire.write((const uint8_t *)&p, sizeof(Packet));
  uint8_t err = Wire.endTransmission();
  if (err != 0) {
    Serial.print("I2C error ");
    Serial.println(err);
  }
}
