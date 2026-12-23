// Plain C++ with no Arduino code in it, so it can be tested on a computer (see test/test_telemetry.cpp).
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <string.h>

// One reading from an ESC. AM32 and BLHeli_32 send this as a 10 byte KISS frame at 115200 baud.
struct EscReading {
  float volts = 0, amps = 0;
  int celsius = 0, mah = 0;
  long erpm = 0;          // electrical rpm. Divide by the pole pairs for the motor shaft.
  uint32_t at = 0;        // when it came in, ms
  bool seen = false;
};

inline uint8_t kissCrc(const uint8_t *d, int n) {
  uint8_t c = 0;
  for (int i = 0; i < n; i++) {
    c ^= d[i];
    for (int b = 0; b < 8; b++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1);
  }
  return c;
}

// Feed it one byte at a time. It finds the start of a frame by itself, using the checksum.
class KissParser {
  uint8_t b[10];
  int n = 0;
 public:
  bool push(uint8_t v, EscReading &out, uint32_t now) {
    b[n++] = v;
    if (n < 10) return false;
    if (kissCrc(b, 9) != b[9]) {      // not a frame: drop the oldest byte and keep looking
      memmove(b, b + 1, 9);
      n = 9;
      return false;
    }
    n = 0;
    float volts = (b[1] << 8 | b[2]) / 100.0f;
    if (b[0] > 200 || volts > 70) return false;   // ten zero bytes pass the checksum, nonsense does not
    if (b[0] == 0 && volts == 0) return false;
    out.celsius = b[0];
    out.volts = volts;
    out.amps = (b[3] << 8 | b[4]) / 100.0f;
    out.mah = b[5] << 8 | b[6];
    out.erpm = (long)(b[7] << 8 | b[8]) * 100;
    out.at = now;
    out.seen = true;
    return true;
  }
};

// Pulse from the receiver, 1000 to 2000 microseconds. No pulse for 100 ms means the signal is gone.
struct Stick {
  uint32_t us = 0, at = 0;
};
inline bool fresh(uint32_t at, uint32_t now, uint32_t ms) { return at != 0 && now - at < ms; }
inline float weaponStick(uint32_t us) { float v = (us - 1000.0f) / 1000.0f; return v < 0 ? 0 : v > 1 ? 1 : v; }
inline float driveStick(uint32_t us) { float v = (us - 1500.0f) / 500.0f; return v < -1 ? -1 : v > 1 ? 1 : v; }

struct Snapshot {
  uint32_t now = 0;
  float battery = 0;                 // volts, from the divider. Under 3 V counts as "not wired".
  EscReading weapon, left, right;
  Stick sWeapon, sLeft, sRight;
  int polesWeapon = 7, polesDrive = 7;
};

inline int escJson(char *p, size_t n, const char *name, const EscReading &e, int poles, uint32_t now) {
  if (!e.seen || now - e.at > 1000) return snprintf(p, n, "\"%s\":null", name);
  return snprintf(p, n, "\"%s\":{\"v\":%.2f,\"a\":%.2f,\"c\":%d,\"rpm\":%ld,\"mah\":%d}", name, e.volts, e.amps,
                  e.celsius, e.erpm / poles, e.mah);
}

// The message that goes to the control panel. docs/protocol.md explains each field.
inline int toJson(char *p, size_t n, const Snapshot &s) {
  int k = snprintf(p, n, "{\"p\":1,\"t\":%lu,", (unsigned long)s.now);
  k += s.battery > 3 ? snprintf(p + k, n - k, "\"bat\":%.2f,", s.battery) : snprintf(p + k, n - k, "\"bat\":null,");
  k += escJson(p + k, n - k, "weapon", s.weapon, s.polesWeapon, s.now);
  p[k++] = ',';
  k += escJson(p + k, n - k, "left", s.left, s.polesDrive, s.now);
  p[k++] = ',';
  k += escJson(p + k, n - k, "right", s.right, s.polesDrive, s.now);
  bool link = fresh(s.sWeapon.at, s.now, 100) || fresh(s.sLeft.at, s.now, 100) || fresh(s.sRight.at, s.now, 100);
  if (link)
    k += snprintf(p + k, n - k, ",\"stick\":{\"weapon\":%.2f,\"left\":%.2f,\"right\":%.2f}}", weaponStick(s.sWeapon.us),
                  driveStick(s.sLeft.us), driveStick(s.sRight.us));
  else
    k += snprintf(p + k, n - k, ",\"stick\":null}");
  return k;
}
