/*
 * Лабораторная работа № 5. Моделирование микроконтроллеров IoT в программе Tinkercad.
 * Модель счётчика электроэнергии (код из приложения методических указаний).
 *
 * Схема (рис. 11): ЖКИ 16x2 RS=8, E=9, D4..D7=4..7; сигнал тока - аналоговый вход A1;
 * генератор 15,1 Гц, 10 В, синус, смещение -5 В; делитель смещения 2x100 кОм + 10 мкФ,
 * нагрузочный резистор 56 Ом, 200 Ом; потенциометр контраста 10 кОм.
 * Из исходного кода убраны неиспользуемые библиотеки IRremote и EEPROM и повторный
 * #include <LiquidCrystal.h>; алгоритм не изменён.
 */
#include <Wire.h>
#include <LiquidCrystal.h>
int x = 0;
int currentPin = 1;  //Assign CT input to pin 1
double kilos = 0;
int peakPower = 0;
unsigned long startMillis;
unsigned long endMillis;
LiquidCrystal lcd(8, 9, 4, 5, 6, 7);  // Assign LCD screen pins, as per LCD shield requirements
void setup() {
  Wire.begin();
  lcd.begin(16, 2);  // columns, rows. use 16,2 for a 16x2 LCD, etc.
  lcd.clear();
  lcd.setCursor(0, 0);  // set cursor to column 0, row 0 (the first row)
  lcd.print("Arduino");
  lcd.setCursor(0, 1);  // set cursor to column 0, row 1 (the second row)
  lcd.print("Energy Meter");
  startMillis = millis();
}
void loop() {
  int current = 0;
  int maxCurrent = 0;
  int minCurrent = 1000;
  for (int i = 0; i <= 50;
       i++)  //Monitors and logs the current input for 200 cycles to determine max and min current
  {
    current = analogRead(currentPin);  //Reads current input and records maximum and minimum current
    if (current >= maxCurrent)
      maxCurrent = current;
    else if (current <= minCurrent)
      minCurrent = current;
  }
  if (maxCurrent <= 517) {
    maxCurrent = 516;
  }
  double RMSCurrent = ((maxCurrent - 516) * 0.707) / 11.8337;  //Calculates RMS current based on maximum value
  int RMSPower =
      220 * RMSCurrent;  //Calculates RMS Power Assuming Voltage 220VAC, change to 110VAC accordingly
  if (RMSPower > peakPower) {
    peakPower = RMSPower;
  }
  endMillis = millis();
  unsigned long time = endMillis - startMillis;
  kilos = kilos + ((double)RMSPower * ((double)time / 60 / 60 / 1000000));
  //Calculate kilowatt hours used
  startMillis = millis();
  delay(2000);
  lcd.clear();
  lcd.setCursor(0, 0);  // Displays all current data
  lcd.print(RMSCurrent);
  lcd.print("A");
  lcd.setCursor(10, 0);
  lcd.print(RMSPower);
  lcd.print("W");
  lcd.setCursor(0, 1);
  lcd.print(kilos);
  lcd.print("kWh");
  lcd.setCursor(10, 1);
  lcd.print(peakPower);
  lcd.print("W");
}
