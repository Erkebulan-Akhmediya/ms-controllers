/*
 * Лабораторная работа № 8. Изучение принципов функционирования IoT.
 * PIR-датчик: питание -> 5 В, земля -> GND, сигнал -> D2. Светодиод: анод -> D13,
 * катод через резистор 220 Ом -> GND. Код из приложения методических указаний.
 * Вариант 1: положение датчика X = -4.60, Y = -294.30, Z = -194.68.
 */
// C++ code
//
int sensorState = 0;
void setup() {
  pinMode(2, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  // read the state of the sensor/digital input
  sensorState = digitalRead(2);
  // check if sensor pin is HIGH. if it is, set the
  // LED on.
  if (sensorState == HIGH) {
    digitalWrite(LED_BUILTIN, HIGH);
    Serial.println("Sensor activated!");
  } else {
    digitalWrite(LED_BUILTIN, LOW);
  }
  delay(10);  // Delay a little bit to improve simulation performance
}
