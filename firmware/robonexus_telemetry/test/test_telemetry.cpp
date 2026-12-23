// g++ -std=c++17 -Wall -Wextra test/test_telemetry.cpp -o t && ./t
#include "../telemetry.h"
#include <cassert>
#include <cmath>
#include <string>
static void frame(uint8_t *f, int c, int cv, int ca, int mah, int erpm100) {
  uint8_t d[10] = {(uint8_t)c, (uint8_t)(cv >> 8), (uint8_t)cv, (uint8_t)(ca >> 8), (uint8_t)ca, (uint8_t)(mah >> 8), (uint8_t)mah, (uint8_t)(erpm100 >> 8), (uint8_t)erpm100, 0};
  d[9] = kissCrc(d, 9);
  memcpy(f, d, 10);
}
int main() {
  // checksum: CRC-8, polynomial 0x07, start 0. Its published check value for "123456789" is 0xF4.
  assert(kissCrc((const uint8_t *)"123456789", 9) == 0xF4);
  uint8_t f[10];
  KissParser p;
  EscReading e;
  frame(f, 41, 2462, 3520, 120, 540);
  int got = 0;
  uint8_t noise[] = {0x12, 0xFF, 0x00};                 // starts in the middle of rubbish
  for (uint8_t b : noise) got += p.push(b, e, 5);
  for (uint8_t b : f) got += p.push(b, e, 5);
  for (uint8_t b : f) got += p.push(b, e, 6);
  assert(got == 2);
  assert(e.celsius == 41 && fabs(e.volts - 24.62) < 1e-3 && fabs(e.amps - 35.2) < 1e-3 && e.mah == 120 && e.erpm == 54000);
  f[4] ^= 1;                                            // one wrong bit: must be refused
  EscReading bad;
  KissParser q;
  for (uint8_t b : f) assert(!q.push(b, bad, 7));
  assert(!bad.seen);
  for (int i = 0; i < 40; i++) assert(!q.push(0, bad, 8));   // a dead wire reads as zeros
  Snapshot s;
  s.now = 1000; s.battery = 24.8f; s.weapon = e; s.weapon.at = 990; s.sWeapon = {1500, 980}; s.sLeft = {1750, 980}; s.sRight = {1250, 980};
  char m[640];
  int n = toJson(m, sizeof m, s);
  assert(n == (int)strlen(m));
  assert(std::string(m) == "{\"p\":1,\"t\":1000,\"bat\":24.80,\"weapon\":{\"v\":24.62,\"a\":35.20,\"c\":41,\"rpm\":7714,\"mah\":120},\"left\":null,\"right\":null,\"stick\":{\"weapon\":0.50,\"left\":0.50,\"right\":-0.50}}");
  s.now = 3000;                                         // old readings must not be shown as live
  toJson(m, sizeof m, s);
  assert(std::string(m) == "{\"p\":1,\"t\":3000,\"bat\":24.80,\"weapon\":null,\"left\":null,\"right\":null,\"stick\":null}");
  puts("telemetry tests pass");
}
