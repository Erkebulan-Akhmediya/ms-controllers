/*
 * Интеллектуальный контроллер микроклимата помещения (Arduino Uno).
 *
 * Принцип: объект -> датчики -> контроллер -> исполнительные устройства -> объект.
 * Режимы работы:
 *   1) автономный - измерения с датчиков на плате (Tinkercad или макет);
 *   2) полунатурный (HIL) - измерения приходят по UART от имитационной модели на ПК
 *      (python -m microclimate hil --port COM3), команды отправляются обратно.
 *
 * Подключение (совместимо с Tinkercad Circuits):
 *   A0 - датчик температуры TMP36        7  - реле нагревателя (светодиод красный)
 *   A1 - датчик влажности (потенциометр) 8  - реле кондиционера (светодиод синий)
 *   A2 - датчик CO2/газа (MQ-135 / пот.) 9  - вентилятор, ШИМ (двигатель через транзистор)
 *   A3 - ИК-датчик движения HC-SR501     10 - увлажнитель, ШИМ (светодиод белый)
 *   ЖКИ 16x2: RS=12, E=11, D4=5, D5=4, D6=3, D7=2;  6 - зуммер аварии; 13 - индикатор HIL
 */
#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2);

const uint8_t PIN_TEMP = A0, PIN_RH = A1, PIN_CO2 = A2, PIN_PIR = A3;
const uint8_t PIN_HEATER = 7, PIN_COOLER = 8, PIN_FAN = 9, PIN_HUMID = 10;
const uint8_t PIN_BUZZER = 6, PIN_LED = 13;

// ---------------------------------------------------------------- требования к микроклимату
const float T_COMFORT = 22.0, T_ECO = 17.0, T_COOL_ON = 1.0;  // °C
const float RH_TARGET = 35.0;                                // %
const float CO2_LIMIT = 1000.0;                              // ppm
const unsigned long PRESENCE_HOLD_S = 600;                   // удержание присутствия, с
// параметры модели объекта для упреждающего управления
const float RHO_CP = 1206.0;      // объёмная теплоёмкость воздуха, Дж/(м3*К)
const float FAN_MAX_M3S = 0.30;   // производительность приточно-вытяжной установки, м3/с
const float HR_EFF = 0.7;         // КПД рекуператора
const float DT_DESIGN = 30.0;     // расчётная разность температур внутри/снаружи, К
const float HEATER_W = 8000.0;    // мощность нагревателя, Вт

struct Meas { float t, rh, co2; bool presence; };
struct Cmd  { float heater, cooler, fan, humid; };

// ---------------------------------------------------------------- состояние регулятора
float iTerm = 0.0, tFilt = NAN, co2Filt = NAN, rhI = 0.0;
float tHist[12];  uint8_t tHistN = 0;   // температура каждые 10 с за 2 мин
float co2Hist[6]; uint8_t co2HistN = 0; // CO2 каждые 10 с за 1 мин
float histTimer = 0.0, sinceMotion = 1e9, windowTimer = 0.0;
bool cooling = false, tFault = false, co2Fault = false;
float ffBias = 0.0, lastFan = 0.0;
Cmd cmd = {0, 0, 0, 0};
const char *mode = "ECO";

bool hil = false;
unsigned long lastHilMs = 0, lastStepMs = 0, lastPrintMs = 0;
float relayPhase = 0.0;                  // фаза время-импульсной модуляции реле (период 10 с)
char rxBuf[48]; uint8_t rxLen = 0;

// ---------------------------------------------------------------- функции принадлежности
float trap(float x, float a, float b, float c, float d) {
  if (x <= a) return (a == b) ? 1.0 : 0.0;
  if (x >= d) return (c == d) ? 1.0 : 0.0;
  if (x >= b && x <= c) return 1.0;
  return (x < b) ? (x - a) / (b - a) : (d - x) / (d - c);
}
float tri(float x, float a, float b, float c) { return trap(x, a, b, b, c); }

// Нечёткий регулятор вентиляции (Такаги-Сугено): CO2, тренд CO2, дефицит тепла -> 0..1
float fuzzyFan(float co2, float trend, float cold) {
  float c[4] = { trap(co2, 0, 0, 600, 750), tri(co2, 650, 800, 950),
                 tri(co2, 850, 1000, 1150), trap(co2, 1050, 1200, 1e9, 1e9) };
  float tr[3] = { trap(trend, -1e9, -1e9, -20, -4), tri(trend, -8, 0, 8), trap(trend, 4, 20, 1e9, 1e9) };
  float ok = trap(cold, -1e9, -1e9, 0.4, 1.2), cl = trap(cold, 0.4, 1.2, 1e9, 1e9);
  // таблица правил: выход для [CO2][тренд] при «тепло в норме» и при «холодно»
  const float outOk[3][3]   = { {0.0, 0.0, 0.25}, {0.25, 0.5, 0.75}, {0.5, 0.75, 1.0} };
  const float outCold[3][3] = { {0.0, 0.0, 0.0},  {0.0, 0.25, 0.5},  {0.25, 0.5, 0.75} };
  float num = c[3] * 1.0, den = c[3];               // «очень высокий CO2» -> максимум
  for (uint8_t i = 0; i < 3; i++)
    for (uint8_t j = 0; j < 3; j++) {
      float w1 = min(min(c[i], tr[j]), ok), w2 = min(min(c[i], tr[j]), cl);
      num += w1 * outOk[i][j] + w2 * outCold[i][j];
      den += w1 + w2;
    }
  return den > 1e-6 ? num / den : 0.0;
}

// ---------------------------------------------------------------- измерения
Meas readSensors() {
  Meas m;
  float v = analogRead(PIN_TEMP) * 5.0 / 1023.0;
  m.t = (v - 0.5) * 100.0;                              // TMP36: 10 мВ/°C, 0,5 В при 0 °C
  m.rh = analogRead(PIN_RH) * 100.0 / 1023.0;           // эмуляция датчика влажности
  m.co2 = 400.0 + analogRead(PIN_CO2) * 4600.0 / 1023.0; // 400..5000 ppm
  m.presence = digitalRead(PIN_PIR) == HIGH;
  return m;
}

// ---------------------------------------------------------------- алгоритм управления
void controlStep(Meas m, float dt) {
  // 1. Диагностика датчиков
  bool tOk = !isnan(m.t) && m.t > -10.0 && m.t < 50.0;
  bool co2Ok = !isnan(m.co2) && m.co2 >= 300.0 && m.co2 <= 5000.0;
  tFault = !tOk; co2Fault = !co2Ok;

  // 2. Фильтрация (экспоненциальное сглаживание, постоянная 30 с)
  float a = dt / (30.0 + dt);
  if (tOk) tFilt = isnan(tFilt) ? m.t : tFilt + a * (m.t - tFilt);
  if (co2Ok) co2Filt = isnan(co2Filt) ? m.co2 : co2Filt + a * (m.co2 - co2Filt);

  // 3. История для оценки трендов (раз в 10 с)
  histTimer += dt;
  if (histTimer >= 10.0) {
    histTimer = 0.0;
    if (tOk) { memmove(tHist, tHist + 1, sizeof(float) * 11); tHist[11] = tFilt; if (tHistN < 12) tHistN++; }
    if (co2Ok) { memmove(co2Hist, co2Hist + 1, sizeof(float) * 5); co2Hist[5] = co2Filt; if (co2HistN < 6) co2HistN++; }
  }
  float tSlope = (tHistN >= 10) ? (tHist[11] - tHist[12 - tHistN]) / (10.0 * (tHistN - 1)) * 60.0 : 0.0; // °C/мин
  float co2Trend = (co2HistN >= 4) ? (co2Hist[5] - co2Hist[6 - co2HistN]) / (10.0 * (co2HistN - 1)) * 60.0 : 0.0;

  // 4. Режим по присутствию
  sinceMotion = m.presence ? 0.0 : sinceMotion + dt;
  bool occupied = sinceMotion < PRESENCE_HOLD_S;
  float sp = occupied ? T_COMFORT : T_ECO;
  mode = occupied ? "CMF" : "ECO";

  // 5. Обнаружение открытого окна (падение > 0,3 °C/мин)
  if (tSlope < -0.3) windowTimer = 120.0;
  else if (windowTimer > 0) windowTimer -= dt;
  bool window = windowTimer > 0;

  // 6. Вентиляция: нечёткая логика или резервный режим
  float fan;
  if (!co2Fault && !isnan(co2Filt)) fan = fuzzyFan(co2Filt, co2Trend, sp - tFilt);
  else fan = occupied ? 0.6 : 0.0;
  if (occupied && fan < 0.1) fan = 0.1;

  // 7. Температура: ПИ + упреждение по потерям через вентиляцию (модель объекта)
  float ff = 0.8 * RHO_CP * FAN_MAX_M3S * lastFan * (1.0 - HR_EFF) * DT_DESIGN / HEATER_W;
  float u;
  if (!tFault && !isnan(tFilt)) {
    float e = sp - tFilt, kp = 0.6, ti = 900.0;
    float iNew = iTerm + kp * dt / ti * e;
    u = kp * e + iNew + ff;
    if (!((u > 1.0 && e > 0) || (u < -1.0 && e < 0))) iTerm = iNew;   // anti-windup
    u = constrain(kp * e + iTerm + ff, -1.0, 1.0);
    ffBias += 0.01 * ((u - ff) - ffBias);
  } else {
    u = constrain(ff + ffBias, 0.0, 1.0);                               // управление по модели
  }
  float heater = max(u, 0.0f);
  if (!tFault && tFilt > sp + T_COOL_ON) cooling = true;
  if (tFault || tFilt < sp - 0.5) cooling = false;
  float cooler = cooling ? constrain(-u, 0.3, 1.0) : 0.0;
  if (cooling) heater = 0.0;
  if (window) { heater = 0.0; fan = 0.0; mode = "WIN"; }

  // 8. Влажность: ПИ-регулятор в присутствии людей
  float humid = 0.0;
  if (!isnan(m.rh) && occupied && !window) {
    float e = RH_TARGET - m.rh;
    rhI = constrain(rhI + 0.08 * dt / 900.0 * e, 0.0, 1.0);
    humid = constrain(0.08 * e + rhI, 0.0, 1.0);
  } else rhI = 0.0;

  lastFan = fan;
  cmd.heater = heater; cmd.cooler = cooler; cmd.fan = fan; cmd.humid = humid;
}

// ---------------------------------------------------------------- исполнительные устройства
void applyOutputs(float dt) {
  relayPhase += dt; if (relayPhase >= 10.0) relayPhase = 0.0;
  digitalWrite(PIN_HEATER, relayPhase < cmd.heater * 10.0 ? HIGH : LOW); // время-импульсное управление
  digitalWrite(PIN_COOLER, cmd.cooler > 0.0 ? HIGH : LOW);
  analogWrite(PIN_FAN, (int)(cmd.fan * 255.0));
  analogWrite(PIN_HUMID, (int)(cmd.humid * 255.0));
  bool alarm = tFault || co2Fault || (!isnan(co2Filt) && co2Filt > CO2_LIMIT + 500.0);
  digitalWrite(PIN_BUZZER, alarm ? HIGH : LOW);
}

void showLcd() {
  lcd.setCursor(0, 0);
  lcd.print("T"); lcd.print(tFilt, 1); lcd.print(" H"); lcd.print((int)analogRead(PIN_RH) * 100L / 1023);
  lcd.print(" C"); lcd.print((int)co2Filt); lcd.print("   ");
  lcd.setCursor(0, 1);
  lcd.print("N"); lcd.print((int)(cmd.heater * 100)); lcd.print(" V"); lcd.print((int)(cmd.fan * 100));
  lcd.print(" "); lcd.print(mode); lcd.print(tFault || co2Fault ? " ERR" : "    ");
}

void sendCommands() {
  Serial.print("A,"); Serial.print((int)(cmd.heater * 100)); Serial.print(',');
  Serial.print((int)(cmd.cooler * 100)); Serial.print(','); Serial.print((int)(cmd.fan * 100));
  Serial.print(','); Serial.print((int)(cmd.humid * 100)); Serial.print(','); Serial.println(mode);
}

// Разбор строки «S,dt,T,RH,CO2,occ» от имитационной модели
bool parseHil(char *line, Meas &m, float &dt) {
  if (line[0] != 'S') return false;
  float v[5]; uint8_t n = 0;
  char *tok = strtok(line, ",");
  while ((tok = strtok(NULL, ",")) != NULL && n < 5) {
    v[n++] = (tok[0] == 'n') ? NAN : atof(tok);
  }
  if (n < 5) return false;
  dt = v[0]; m.t = v[1]; m.rh = v[2]; m.co2 = v[3]; m.presence = v[4] > 0.5;
  return true;
}

void setup() {
  Serial.begin(9600);
  pinMode(PIN_PIR, INPUT);
  pinMode(PIN_HEATER, OUTPUT); pinMode(PIN_COOLER, OUTPUT); pinMode(PIN_FAN, OUTPUT);
  pinMode(PIN_HUMID, OUTPUT); pinMode(PIN_BUZZER, OUTPUT); pinMode(PIN_LED, OUTPUT);
  lcd.begin(16, 2);
  lcd.print("Microclimate");
  lcd.setCursor(0, 1); lcd.print("controller v1.0");
  delay(1500);
  lcd.clear();
  lastStepMs = millis();
}

void loop() {
  // приём пакетов имитационной модели
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n' || rxLen >= sizeof(rxBuf) - 1) {
      rxBuf[rxLen] = 0; rxLen = 0;
      Meas m; float dt;
      if (parseHil(rxBuf, m, dt)) {
        hil = true; lastHilMs = millis();
        controlStep(m, dt);
        applyOutputs(dt);
        sendCommands();
      }
    } else if (ch != '\r') {
      rxBuf[rxLen++] = ch;
    }
  }
  if (hil && millis() - lastHilMs > 5000) hil = false;     // модель отключилась
  digitalWrite(PIN_LED, hil ? HIGH : LOW);

  // автономный режим: такт управления 1 с
  unsigned long now = millis();
  if (!hil && now - lastStepMs >= 1000) {
    float dt = (now - lastStepMs) / 1000.0;
    lastStepMs = now;
    controlStep(readSensors(), dt);
    applyOutputs(dt);
    if (now - lastPrintMs >= 5000) { lastPrintMs = now; sendCommands(); }
  }
  static unsigned long lcdMs = 0;
  if (now - lcdMs >= 500) { lcdMs = now; showLcd(); }
}
