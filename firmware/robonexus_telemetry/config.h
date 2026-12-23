// Change these to suit your robot, then upload again.
#pragma once

// ---- Wi-Fi network that the ESP32 makes ----
#define WIFI_NAME      "RoboNexus"
#define WIFI_PASSWORD  "change-me-now"   // 8 characters or more. Change it before you use it.
#define WIFI_CHANNEL   6                 // 1, 6 or 11

// ---- Pins (ESP32 DevKit V1). Every pin is an input. ----
#define PIN_WIFI_ON      4    // connect to GND to turn Wi-Fi on. Open = Wi-Fi off, for matches.
#define PIN_TLM_WEAPON   16   // telemetry wire of the weapon ESC
#define PIN_TLM_LEFT     17   // telemetry wire of the left drive ESC
#define PIN_TLM_RIGHT    18   // telemetry wire of the right drive ESC
#define PIN_PWM_WEAPON   25   // receiver channel that feeds the weapon ESC
#define PIN_PWM_LEFT     26   // receiver channel that feeds the left drive ESC
#define PIN_PWM_RIGHT    27   // receiver channel that feeds the right drive ESC
#define PIN_BATTERY      34   // middle of the battery divider

// ---- Battery divider: battery plus - R_TOP - pin - R_BOTTOM - GND ----
#define R_TOP      100000.0f  // ohm
#define R_BOTTOM    10000.0f  // ohm. 25.2 V gives 2.29 V at the pin (3.1 V is the most it can read)
#define BATTERY_TRIM  1.000f  // multimeter reading divided by the reading in the panel

// ---- Motors: number of magnets divided by two. Count the magnets to be sure. ----
#define POLE_PAIRS_WEAPON  7
#define POLE_PAIRS_DRIVE   7

#define SENDS_PER_SECOND  10
