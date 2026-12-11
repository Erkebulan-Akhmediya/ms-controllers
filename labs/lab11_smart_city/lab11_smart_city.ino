/*
 * Лабораторная работа № 11. Разработка проекта «умный» город в Tinkercad.
 * Вариант 1: резистор № 1 - 11 кОм, резистор № 2 - 15 кОм, фоторезистор № 3 - 10 кОм.
 * HC-SR04: Trig -> D3, Echo -> D2, VCC -> 5 В, GND -> GND; лампа -> D4 через резистор № 1.
 * Код из приложения методических указаний (фоторезистор в нём не используется).
 */
// C++ code
//
int inches = 0;
int cm = 0;
int q = 0;
long readUltrasonicDistance(int triggerPin, int echoPin) {
  pinMode(triggerPin, OUTPUT);  // Clear the trigger
  digitalWrite(triggerPin, LOW);
  delayMicroseconds(2);
  // Sets the trigger pin to HIGH state for 10 microseconds
  digitalWrite(triggerPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(triggerPin, LOW);
  pinMode(echoPin, INPUT);
  // Reads the echo pin, and returns the sound wave travel time in microseconds
  return pulseIn(echoPin, HIGH);
}
void setup() {
  pinMode(4, OUTPUT);
}
void loop() {
  q = 0.01723 * readUltrasonicDistance(3, 2);
  if (q < 100) {
    digitalWrite(4, LOW);
  } else {
    digitalWrite(4, HIGH);
  }
  delay(10);  // Delay a little bit to improve simulation performance
}
