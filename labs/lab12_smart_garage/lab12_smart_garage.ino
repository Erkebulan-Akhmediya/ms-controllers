/*
 * Лабораторная работа № 12. Разработка проекта «умный» гараж в Tinkercad.
 * Вариант 1: потенциометр 250 кОм (контраст ЖКИ), резистор 230 Ом (подсветка ЖКИ),
 * PIR-датчик 1 (въезд) - (X,Y,Z) = (-30, -234, -254), PIR-датчик 2 (выезд) - (31, -181, -189).
 * PIR 1 -> D8, PIR 2 -> D9, сервопривод шлагбаума -> D3, ЖКИ RS=1, E=2, D4..D7 = 4, 5, 6, 7.
 * Код из приложения методических указаний.
 */
#include <LiquidCrystal.h>  // initialize the library with the numbers of the interface pins
LiquidCrystal lcd(1, 2, 4, 5, 6, 7);
#include <Servo.h>  //includes the servo library
Servo myservo1;
int ir1 = 8;
int ir2 = 9;
int Total = 6;
int Space;
int x = 0;
int y = 0;
void setup() {
  pinMode(ir1, INPUT);
  pinMode(ir2, INPUT);
  myservo1.attach(3);
  myservo1.write(100);
  lcd.begin(16, 2);
  lcd.setCursor(0, 0);
  lcd.print(" Car Parking ");
  lcd.setCursor(0, 1);
  lcd.print(" System ");
  delay(2000);
  lcd.clear();
  Space = Total;
}
void loop() {
  if (digitalRead(ir1) == HIGH && x == 0) {
    if (Space > 0) {
      x = 1;
      if (y == 0) {
        myservo1.write(0);
        Space = Space - 1;
      }
    } else {
      lcd.setCursor(0, 0);
      lcd.print(" Sorry no Space ");
      lcd.setCursor(0, 1);
      lcd.print(" Available ");
      delay(3000);
      lcd.clear();
    }
  }
  if (digitalRead(ir2) == HIGH && y == 0) {
    y = 1;
    if (x == 0) {
      myservo1.write(0);
      Space = Space + 1;
    }
  }
  if (x == 1 && y == 1) {
    delay(1000);
    myservo1.write(100);
    x = 0, y = 0;
  }
  lcd.setCursor(0, 0);
  lcd.print("Total Space: ");
  lcd.print(Total);
  lcd.setCursor(0, 1);
  lcd.print("Have Space: ");
  lcd.print(Space);
}
