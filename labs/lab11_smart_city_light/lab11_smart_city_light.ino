/*
 * Лабораторная работа № 11 (доработанная версия). «Умный» уличный фонарь.
 * Лампа включается только в тёмное время суток (фоторезистор) и только когда
 * к фонарю приближается пешеход или автомобиль (ультразвуковой дальномер),
 * затем горит ещё HOLD_MS после ухода объекта.
 *
 * Вариант 1: резистор № 1 (лампа) - 11 кОм, резистор № 2 (делитель
 * фоторезистора) - 15 кОм, фоторезистор № 3 - 10 кОм.
 * HC-SR04: Trig -> D3, Echo -> D2; фоторезистор: 5 В - фоторезистор - A0 - 15 кОм - GND;
 * лампа -> D4.
 */
const int TRIG = 3, ECHO = 2, LAMP = 4, LIGHT = A0;
const int DIST_CM = 100;          // порог обнаружения, см
const int DARK_LEVEL = 400;       // ниже - темно (значение АЦП 0..1023)
const unsigned long HOLD_MS = 5000;

unsigned long lastSeen = 0;

long readDistanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);       // импульс запуска 10 мкс
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);   // тайм-аут 30 мс (~5 м)
  return us == 0 ? 999 : us * 0.01723;    // скорость звука 343 м/с, путь туда и обратно
}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(LAMP, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  long cm = readDistanceCm();
  int light = analogRead(LIGHT);
  bool dark = light < DARK_LEVEL;
  if (cm < DIST_CM) lastSeen = millis();
  bool on = dark && (millis() - lastSeen < HOLD_MS);
  digitalWrite(LAMP, on ? HIGH : LOW);
  Serial.print("dist="); Serial.print(cm);
  Serial.print(" cm light="); Serial.print(light);
  Serial.print(" lamp="); Serial.println(on ? "ON" : "OFF");
  delay(100);
}
