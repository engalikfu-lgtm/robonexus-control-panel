# RoboNexus V3 control panel

One page that shows a combat robot live over Wi-Fi, and works out its weight, speed and electrical load. Made for the RoboNexus V3 robot of team ROBOKFU, King Faisal University.

**[Try it in your browser](https://engalikfu-lgtm.github.io/robonexus-control-panel/)** (demo with made-up readings)

![Live readings on a line drawing of the robot](docs/live.png)

*Made-up readings, to show a warning.*

## Use it

Download [`dist/index.html`](dist/index.html) and open it in Chrome, Edge, Firefox or Safari. It needs no install and no internet.

| Tab | What it does |
|---|---|
| Live | Readings from the ESP32: spinner speed, currents, temperatures, battery, receiver. Records to a CSV file |
| Design | Change a size or setting and see what it does to weight, energy and speed |
| Electrical | Peak load on every part, and four wiring sheets |
| Measure | Click the 3D model for sizes and weights |
| As built | Check the real robot against the design |
| Fights | 480 simulated fights, with and without the front ramp |
| All numbers | Every setting, result and check |

![Design tab](docs/design.png)

## Connect it to the robot

1. Wire the ESP32: [docs/wiring.md](docs/wiring.md).
2. Open `firmware/robonexus_telemetry` in the Arduino IDE with the esp32 boards package, version 3. Set your own Wi-Fi password in `config.h`.
3. Choose **ESP32 Dev Module** and the partition scheme **Custom**. Upload.
4. Fit the Wi-Fi jumper and power the board. Join the Wi-Fi network **RoboNexus**.
5. Open the page and press **Connect**.

To open the page straight from the board at `http://192.168.4.1`, also upload the `data` folder. With PlatformIO: `cd firmware`, then `pio run -t upload` and `pio run -t uploadfs`.

No robot at hand? Press **Try it with a simulated robot** on the Live tab.

## Safety

The Wi-Fi link only reads. The page cannot start, steer or stop anything: that stays with the transmitter, as the rules require. **It is not an emergency stop.** The spinner stores about 8 kJ at full speed, so run it only in a closed test box.

## What has been tested

- The page, the Wi-Fi link and lost connections: tested in Chrome against a stand-in for the board.
- The firmware: compiles and links with Arduino core 3.1.1, and its message code passes its tests. **It has not run on a real ESP32 or with real ESCs yet.** The PlatformIO setup has not been tried.
- Weight, speed and energy come from the CAD and the parts list, not from measurements.
- The fights are a simplified MuJoCo simulation in which nothing bends or breaks.

## Change it

```
npm install
npm test
npm run build         # writes dist/index.html and the copy for the ESP32
npm run fake-esp32    # a stand-in board on http://localhost:8080
```

| Folder | Holds |
|---|---|
| `src/calc.js` | the formulas and limits |
| `src/link.js` | the Wi-Fi link and the simulated robot |
| `src/drawing.js` | the line drawing |
| `src/main.js` | the page |
| `firmware/` | the ESP32 program |
| `docs/` | wiring and message format |

## Made by

**V** ([@engalikfu-lgtm](https://github.com/engalikfu-lgtm)), team ROBOKFU, King Faisal University. Built with help from Claude.

The typeface is Barlow Semi Condensed, under the SIL Open Font License (`fonts/OFL.txt`). The 3D engine is three.js, under the MIT licence.
