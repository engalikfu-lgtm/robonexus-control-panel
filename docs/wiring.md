# Wiring the ESP32

The ESP32 only listens. It has no output pins, so it cannot start the weapon or the wheels.

**You need:** an ESP32 DevKit with 4 MB flash, a small 5 V regulator that takes 30 V or more, six 1 kΩ resistors, one 100 kΩ, one 10 kΩ, one 100 nF capacitor and a jumper.

An ESP32-WROOM-32**U** with an external antenna works best. The shell is metal and blocks Wi-Fi, so bring the antenna out through a grommet like the receiver antennas.

| ESP32 pin | Goes to | Through |
|---|---|---|
| 5V (VIN) | its **own** 5 V regulator, fed after the master switch | |
| GND | common ground | |
| GPIO 16 | telemetry pad of the weapon ESC | 1 kΩ |
| GPIO 17 | telemetry pad of the left drive ESC | 1 kΩ |
| GPIO 18 | telemetry pad of the right drive ESC | 1 kΩ |
| GPIO 25 | receiver signal to the weapon ESC, joined to the wire already there | 1 kΩ |
| GPIO 26 | receiver signal to the left drive ESC, joined | 1 kΩ |
| GPIO 27 | receiver signal to the right drive ESC, joined | 1 kΩ |
| GPIO 34 | middle of the battery divider: battery plus, 100 kΩ, **pin**, 10 kΩ, GND | 100 nF from the pin to GND |
| GPIO 4 | jumper to GND | Fitted: Wi-Fi on. Removed: Wi-Fi off |

## Rules that keep it safe

- Do not power the ESP32 from the receiver's 5 V supply. Its Wi-Fi draws short bursts of current, and a dip there could cut the radio link.
- Check every signal with a meter first. It must stay at 3.3 V or below. More can destroy the ESP32.
- The 1 kΩ resistors matter: if the ESP32 fails, the receiver still controls the robot.
- Test the failsafe again after wiring. With the transmitter off, everything must stop.
- Take the jumper off before a match. The ESP32 shares the 2.4 GHz band with your FlySky radio. RoboNexus rule 15.3 makes your team responsible for interference, and rule 4.4 does not allow radios to be on in the main pit area without permission.

## Settings in the ESCs

The ESCs run AM32. In the AM32 configurator, turn on **30 ms telemetry** for each one. It then sends voltage, current, temperature and motor speed about 33 times a second.

Not checked yet: whether your RedHobby ESCs have a telemetry pad, and where it is. Look for a pad marked `T` or `TLM`. Without it, battery voltage and the stick positions still work.
