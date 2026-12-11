/*
 * Лабораторная работа № 10. Разработка «умного» сада в Tinkercad.
 * Вариант 1: резисторы № 1, 2 - 11 кОм; № 3, 4 - 15 кОм; № 5, 6 - 10 кОм.
 * Кнопки: влево A1, вправо A3, вверх A2, вниз A4 (подтягивающие к GND резисторы
 * № 1-4); TMP36 -> A0; фоторезистор -> A5 (делитель с резистором № 5);
 * сервопривод заслонки -> D3; реле насоса -> D2; реле освещения -> D10;
 * ЖКИ RS=12, E=11, D4..D7 = 7, 6, 5, 4 (резистор № 6 - контраст/подсветка).
 * Код из приложения методических указаний.
 */
#include <Servo.h>
#include <LiquidCrystal.h>
//input
const int button_l = A1;
const int button_r = A3;
const int button_u = A2;
const int button_d = A4;
const int temp_in = A0;
const int light_in = A5;
//output
Servo servo1;
const int pinservo = 3;
const int pump = 2;
const int lamp = 10;
LiquidCrystal lcd(12, 11, 7, 6, 5, 4);
//символ градуса
byte dgr[8] = {B01110, B10001, B10001, B01110, B00000, B00000, B00000, B00000};
//страница
int mode = 0;
int pgmode0 = 0;  // страница на mode 0
//время и температура
int h = 12;
int m = 0;
int s = 0;
int d_t = 0;
float temp = 0;
int temp_out = 0;
int flag = 0;
int TIME = 0;
//таймер для насоса
int h_on = 12;
int m_on = 0;
int h_off = 12;
int m_off = 0;
int flag2 = 0;
int flag3 = 0;
int state_wtr = 0;
int state_time = 0;
int state2 = 1;
//температура для насоса
int temp_on = 30;
int state_temp = 0;
//кнопки
int state_l = 0;
int state_r = 0;
int state_u = 0;
int state_d = 0;
void setup() {
  Serial.begin(9600);
  pinMode(button_l, INPUT);
  pinMode(button_r, INPUT);
  pinMode(button_u, INPUT);
  pinMode(button_d, INPUT);
  pinMode(temp_in, INPUT);
  pinMode(light_in, INPUT);
  lcd.begin(16, 2);
  lcd.createChar(1, dgr);
  pinMode(pinservo, OUTPUT);
  pinMode(pump, OUTPUT);
  pinMode(lamp, OUTPUT);
  servo1.attach(pinservo);
}
void loop() {
  //проверка условий работы помпы
  if (state_wtr == 1) {
    digitalWrite(pump, HIGH);
    servo1.write(90);
  } else {
    digitalWrite(pump, LOW);
    servo1.write(0);
  }
  //Отсчёт часов
  s = s + 1;
  if (s == 60) {
    s = 0;
    m = m + 1;
  }
  if (m == 60) {
    m = 0;
    h = h + 1;
    flag = flag + 1;
  }
  if (h == 13) {
    h = 1;
  }
  //Данные температуры
  d_t = analogRead(temp_in);
  temp = d_t * 0.004882814;
  temp = (temp - 0.5) * 100;
  temp_out = round(temp);
  //Проверка кнопок на смену страницы
  state_r = digitalRead(button_r);
  if (digitalRead(button_r) == 1) {
    mode++;
  }
  state_l = digitalRead(button_l);
  if (digitalRead(button_l) == 1) {
    mode--;
  }
  if (mode < 0) {
    mode = 4;
  }
  if (mode > 4) {
    mode = 0;
  }
  //вывод экрана и настройка времени, температуры на страницах
  if (mode == 0) {
    pgmode0 = pgmode0 + 1;
    if (pgmode0 == 10) {
      pgmode0 = 0;
    }
    if (pgmode0 < 7) {
      lcd.setCursor(0, 0);
      lcd.print("TIME|");
      lcd.print(h);
      lcd.print(":");
      lcd.print(m);
      lcd.print(":");
      lcd.print(s);
      if (flag < 12)
        lcd.print("AM");
      if (flag == 12)
        lcd.print("PM");
      if (flag > 12)
        lcd.print("PM");
      if (flag == 24)
        flag = 0;
      lcd.setCursor(0, 1);
      lcd.print("TEMP|");
      lcd.print(temp_out);
      lcd.write(1);
      lcd.print("C");
    } else if (pgmode0 >= 7) {
      lcd.setCursor(0, 0);
      lcd.print("Lighting ");
      if (analogRead(light_in) < 900) {
        lcd.print("ON");
      } else if (analogRead(light_in) >= 900) {
        lcd.print("OFF");
      }
      lcd.setCursor(0, 1);
      lcd.print("Watering ");
      if (state_wtr == 1) {
        lcd.print("ON");
      } else if (state_wtr == 0) {
        lcd.print("OFF");
      }
    }
    lcd.setCursor(13, 1);
    lcd.print("M:");
    lcd.print(mode);
    delay(1000);
    lcd.clear();
  } else if (mode == 1) {
    lcd.setCursor(0, 0);
    lcd.print("TIME|");
    lcd.print(h);
    lcd.print(":");
    lcd.print(m);
    lcd.print(":");
    lcd.print(s);
    if (flag < 12)
      lcd.print("AM");
    if (flag == 12)
      lcd.print("PM");
    if (flag > 12)
      lcd.print("PM");
    if (flag == 24)
      flag = 0;
    lcd.setCursor(0, 1);
    lcd.print("Set time");
    lcd.setCursor(13, 1);
    lcd.print("M:");
    lcd.print(mode);
    delay(1000);
    lcd.clear();
    state_u = digitalRead(button_u);
    if (state_u == 1) {
      h = h + 1;
      flag = flag + 1;
      if (flag == 24)
        flag = 0;
      if (h == 13)
        h = 1;
    }
    state_d = digitalRead(button_d);
    if (state_d == 1) {
      s = 0;
      m = m + 1;
    }
  } else if (mode == 2) {
    lcd.setCursor(0, 0);
    lcd.print("TIME|");
    lcd.print(h_on);
    lcd.print(":");
    lcd.print(m_on);
    if (flag2 < 12)
      lcd.print("AM");
    if (flag2 == 12)
      lcd.print("PM");
    if (flag2 > 12)
      lcd.print("PM");
    if (flag2 == 24)
      flag2 = 0;
    lcd.setCursor(0, 1);
    lcd.print("Set turn on");
    lcd.setCursor(13, 1);
    lcd.print("M:");
    lcd.print(mode);
    delay(1000);
    lcd.clear();
    state_u = digitalRead(button_u);
    if (state_u == 1) {
      h_on = h_on + 1;
      flag2 = flag2 + 1;
      if (flag2 == 24)
        flag2 = 0;
      if (h_on == 13)
        h_on = 1;
    }
    state_d = digitalRead(button_d);
    if (state_d == 1) {
      m_on = m_on + 1;
    }
  } else if (mode == 3) {
    lcd.setCursor(0, 0);
    lcd.print("TIME|");
    lcd.print(h_off);
    lcd.print(":");
    lcd.print(m_off);
    if (flag3 < 12)
      lcd.print("AM");
    if (flag3 == 12)
      lcd.print("PM");
    if (flag3 > 12)
      lcd.print("PM");
    if (flag3 == 24)
      flag3 = 0;
    lcd.setCursor(0, 1);
    lcd.print("Set turn off");
    lcd.setCursor(13, 1);
    lcd.print("M:");
    lcd.print(mode);
    delay(1000);
    lcd.clear();
    state_u = digitalRead(button_u);
    if (state_u == 1) {
      h_off = h_off + 1;
      flag3 = flag3 + 1;
      if (flag3 == 24)
        flag3 = 0;
      if (h_off == 13)
        h_off = 1;
    }
    state_d = digitalRead(button_d);
    if (state_d == 1) {
      m_off = m_off + 1;
    }
  } else if (mode == 4) {
    lcd.setCursor(0, 0);
    lcd.print("TEMP|");
    lcd.print(temp_on);
    lcd.write(1);
    lcd.print("C");
    lcd.setCursor(0, 1);
    lcd.print("Set temp on");
    lcd.setCursor(13, 1);
    lcd.print("M:");
    lcd.print(mode);
    delay(1000);
    lcd.clear();
    state_u = digitalRead(button_u);
    if (state_u == 1) {
      temp_on++;
    }
    state_d = digitalRead(button_d);
    if (state_d == 1) {
      temp_on--;
    }
  }
  //проверка условий времени для работы полива
  if (h == h_off && m == m_off) {
    state_time = 0;
  } else if (h == h_on && m == m_on) {
    state_time = 1;
  }
  //проверка условий температуры для работы полива
  if (temp_out >= temp_on) {
    state_temp = 1;
  } else if (temp_out < temp_on) {
    state_temp = 0;
  }
  //Включение или выключение полива
  if (state_time == 0 && state_temp == 1) {
    state_wtr = 1;
  } else if (state_time == 0 && state_temp == 0) {
    state_wtr = 0;
  } else if (state_time == 1 && state_temp == 0) {
    state_wtr = 1;
  } else if (state_time == 1 && state_temp == 1) {
    state_wtr = 1;
  }
  //Работа освещения
  if (analogRead(light_in) < 900) {
    digitalWrite(lamp, HIGH);
  } else if (analogRead(light_in) >= 900) {
    digitalWrite(lamp, LOW);
  }
}
