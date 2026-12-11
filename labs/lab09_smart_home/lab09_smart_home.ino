/*
 * Лабораторная работа № 9. Концепт-проект «умный дом» в Tinkercad.
 * Вариант 1: потенциометр 250 кОм, лампа (светодиод) красная, резистор 220 Ом.
 * TMP36 -> A0, потенциометр (яркость) -> A1, лампа -> D13 через 220 Ом,
 * двигатель вентилятора -> D6, ЖКИ RS=12, E=11, D4..D7 = 5, 4, 3, 2.
 * Код из приложения методических указаний.
 */
/*данный умный дом имеет возможность управлять яркостью света
люстры, выводить температуру комнаты на дисплей и включать вентиля-
цию при высокой температуре */
#include <LiquidCrystal.h>
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
int t;
int l;
byte degree[8] = {
    B00111, B00101, B00111, B00000, B00000, B00000, B00000,
};
void setup() {
  lcd.createChar(1, degree);
  lcd.begin(16, 2);
  lcd.print("Temp = ");
  lcd.setCursor(0, 1);
  lcd.print("Ventilation");
  lcd.setCursor(10, 0);
  lcd.print("\1C");
  pinMode(13, OUTPUT);
  pinMode(6, OUTPUT);
}
void loop() {
  t = 0.488 * analogRead(A0) - 49.76;
  l = analogRead(A1);
  l = map(l, 0, 1023, 0, 255);
  analogWrite(13, l);
  lcd.setCursor(7, 0);
  lcd.print(t);
  if (t <= 25) {
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("Temp = ");
    lcd.setCursor(10, 0);
    lcd.print("\1C");
    lcd.setCursor(0, 1);
    lcd.print("Ventilation");
    lcd.setCursor(12, 1);
    lcd.print("OFF");
    digitalWrite(6, 0);
  } else {
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("Temp = ");
    lcd.setCursor(10, 0);
    lcd.print("\1C");
    lcd.setCursor(0, 1);
    lcd.print("Ventilation");
    lcd.setCursor(12, 1);
    lcd.print("ON");
    digitalWrite(6, 1);
  }
}
