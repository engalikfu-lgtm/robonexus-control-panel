# Messages from the ESP32

WebSocket at `ws://192.168.4.1/ws`. One JSON text message, 10 times a second. The page never sends anything back.

```json
{"p":1,"t":1000,"bat":24.80,
 "weapon":{"v":24.62,"a":35.20,"c":41,"rpm":7714,"mah":120},
 "left":null,"right":null,
 "stick":{"weapon":0.50,"left":0.50,"right":-0.50}}
```

| Field | Meaning |
|---|---|
| `p` | version of this format. The page ignores any other number |
| `t` | time since the board started, ms |
| `bat` | battery voltage from the divider, or `null` when it is not wired |
| `weapon`, `left`, `right` | one speed controller each, or `null` after 1 s without a reading |
| `v`, `a`, `c` | volts, amps, ESC temperature in °C |
| `rpm` | speed of the motor shaft. The page works out the spinner speed from the pulleys |
| `mah` | charge used since power-on |
| `stick` | what the receiver is asking for: weapon 0 to 1, drive −1 to 1. `null` when no pulses arrive |
