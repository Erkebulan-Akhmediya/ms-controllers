// Минимальная эмуляция Arduino API для сборки прошивки на ПК (тест полунатурного режима).
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
using std::isnan; using std::max; using std::min;
typedef uint8_t byte;
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
enum { A0 = 14, A1, A2, A3, A4, A5 };
#define constrain(x, lo, hi) ((x) < (lo) ? (lo) : ((x) > (hi) ? (hi) : (x)))
inline unsigned long &fake_ms() { static unsigned long ms = 0; return ms; }
inline unsigned long millis() { return fake_ms() += 1; }
inline void delay(unsigned long d) { fake_ms() += d; }
inline void pinMode(int, int) {}
inline int digitalRead(int) { return LOW; }
inline int analogRead(int) { return 0; }
inline void digitalWrite(int, int) {}
inline void analogWrite(int, int) {}
struct HostSerial {
  std::string buf; size_t pos = 0;
  void begin(long) {}
  int available() {
    if (pos < buf.size()) return (int)(buf.size() - pos);
    char line[256];
    if (!fgets(line, sizeof line, stdin)) exit(0);
    buf = line; pos = 0;
    return (int)buf.size();
  }
  int read() { return pos < buf.size() ? (unsigned char)buf[pos++] : -1; }
  void print(const char *s) { fputs(s, stdout); }
  void print(char c) { fputc(c, stdout); }
  void print(int v) { printf("%d", v); }
  void print(long v) { printf("%ld", v); }
  void print(double v, int d = 2) { printf("%.*f", d, v); }
  void println(const char *s) { puts(s); fflush(stdout); }
  void println() { puts(""); fflush(stdout); }
};
static HostSerial Serial;
void setup();
void loop();
