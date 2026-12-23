// RoboNexus V3 telemetry for an ESP32.
// It only listens. It has no output pins, so it cannot move the wheels or the weapon.
// The transmitter and receiver stay in charge of the robot.
#include <Arduino.h>
#include <LittleFS.h>
#include <WiFi.h>
#include <ESPmDNS.h>
#include <esp_http_server.h>
#include "config.h"
#include "telemetry.h"

constexpr bool same(const char *a, const char *b) { return *a == *b && (*a == 0 || same(a + 1, b + 1)); }
static_assert(sizeof(WIFI_PASSWORD) > 8, "WIFI_PASSWORD needs 8 characters or more");
static_assert(!same(WIFI_PASSWORD, "change-me-now"), "Choose your own WIFI_PASSWORD in config.h first");

HardwareSerial &tlmWeapon = Serial1, &tlmLeft = Serial2;   // UART 1 and 2
HardwareSerial tlmRight(0);                                // UART 0 listens on another pin. USB text still goes out.
KissParser pWeapon, pLeft, pRight;
Snapshot snap;
httpd_handle_t server = nullptr;

// ---- receiver pulses ----
volatile uint32_t riseAt[3], width[3], seenAt[3];
template <int I, int PIN> void IRAM_ATTR onEdge() {
  uint32_t now = micros();
  if (digitalRead(PIN)) riseAt[I] = now;
  else {
    uint32_t w = now - riseAt[I];
    if (w > 700 && w < 2300) { width[I] = w; seenAt[I] = millis(); }
  }
}

// ---- web server: the control panel page, and live readings on /ws ----
esp_err_t sendPage(httpd_req_t *req) {
  File f = LittleFS.open("/index.html.gz", "r");
  if (!f) {
    httpd_resp_set_type(req, "text/plain");
    return httpd_resp_sendstr(req, "The board works. The control panel page is not on it yet: upload the data folder, or open the page from your computer.");
  }
  httpd_resp_set_type(req, "text/html");
  httpd_resp_set_hdr(req, "Content-Encoding", "gzip");
  static char buf[4096];
  while (size_t n = f.readBytes(buf, sizeof buf))
    if (httpd_resp_send_chunk(req, buf, n) != ESP_OK) { f.close(); return ESP_FAIL; }
  f.close();
  return httpd_resp_send_chunk(req, nullptr, 0);
}

// Browsers may only open the connection. Anything they send is read and thrown away.
esp_err_t onSocket(httpd_req_t *req) {
  if (req->method == HTTP_GET) return ESP_OK;
  uint8_t junk[128];
  httpd_ws_frame_t f = {};
  esp_err_t e = httpd_ws_recv_frame(req, &f, 0);
  if (e != ESP_OK || f.len == 0) return e;
  if (f.len > sizeof junk) return ESP_FAIL;
  f.payload = junk;
  return httpd_ws_recv_frame(req, &f, sizeof junk);
}

void sendToAll(const char *text, size_t len) {
  int fds[8];
  size_t n = 8;
  if (!server || httpd_get_client_list(server, &n, fds) != ESP_OK) return;
  httpd_ws_frame_t f = {};
  f.type = HTTPD_WS_TYPE_TEXT;
  f.payload = (uint8_t *)text;
  f.len = len;
  for (size_t i = 0; i < n; i++)
    if (httpd_ws_get_fd_info(server, fds[i]) == HTTPD_WS_CLIENT_WEBSOCKET &&
        httpd_ws_send_data(server, fds[i], &f) != ESP_OK) httpd_sess_trigger_close(server, fds[i]);
}

void startWifi() {
  WiFi.mode(WIFI_AP);
  WiFi.softAP(WIFI_NAME, WIFI_PASSWORD, WIFI_CHANNEL, 0, 4);
  MDNS.begin("robonexus");
  httpd_config_t c = HTTPD_DEFAULT_CONFIG();
  c.max_open_sockets = 7;
  c.lru_purge_enable = true;
  c.stack_size = 8192;
  if (httpd_start(&server, &c) != ESP_OK) { Serial.println("The web server did not start"); return; }
  httpd_uri_t page = {};
  page.uri = "/"; page.method = HTTP_GET; page.handler = sendPage;
  httpd_register_uri_handler(server, &page);
  httpd_uri_t ws = {};
  ws.uri = "/ws"; ws.method = HTTP_GET; ws.handler = onSocket; ws.is_websocket = true;
  httpd_register_uri_handler(server, &ws);
  Serial.printf("Wi-Fi on. Join \"%s\" and open http://%s\n", WIFI_NAME, WiFi.softAPIP().toString().c_str());
}

void setup() {
  tlmRight.begin(115200, SERIAL_8N1, PIN_TLM_RIGHT, 1);
  tlmWeapon.begin(115200, SERIAL_8N1, PIN_TLM_WEAPON, -1);
  tlmLeft.begin(115200, SERIAL_8N1, PIN_TLM_LEFT, -1);
  pinMode(PIN_WIFI_ON, INPUT_PULLUP);
  pinMode(PIN_PWM_WEAPON, INPUT_PULLDOWN);
  pinMode(PIN_PWM_LEFT, INPUT_PULLDOWN);
  pinMode(PIN_PWM_RIGHT, INPUT_PULLDOWN);
  attachInterrupt(digitalPinToInterrupt(PIN_PWM_WEAPON), onEdge<0, PIN_PWM_WEAPON>, CHANGE);
  attachInterrupt(digitalPinToInterrupt(PIN_PWM_LEFT), onEdge<1, PIN_PWM_LEFT>, CHANGE);
  attachInterrupt(digitalPinToInterrupt(PIN_PWM_RIGHT), onEdge<2, PIN_PWM_RIGHT>, CHANGE);
  analogSetPinAttenuation(PIN_BATTERY, ADC_11db);
  snap.polesWeapon = POLE_PAIRS_WEAPON;
  snap.polesDrive = POLE_PAIRS_DRIVE;
  if (!LittleFS.begin(true)) Serial.println("No file storage");
  delay(20);
  if (digitalRead(PIN_WIFI_ON) == LOW) startWifi();
  else { WiFi.mode(WIFI_OFF); Serial.println("Wi-Fi is off. Connect the Wi-Fi pin to GND and restart to turn it on."); }
}

void loop() {
  uint32_t now = millis();
  while (tlmWeapon.available()) pWeapon.push(tlmWeapon.read(), snap.weapon, now);
  while (tlmLeft.available()) pLeft.push(tlmLeft.read(), snap.left, now);
  while (tlmRight.available()) pRight.push(tlmRight.read(), snap.right, now);

  static uint32_t last = 0;
  if (now - last < 1000 / SENDS_PER_SECOND) { delay(1); return; }
  last = now;
  snap.now = now;
  float mv = 0;
  for (int i = 0; i < 16; i++) mv += analogReadMilliVolts(PIN_BATTERY);
  snap.battery = mv / 16 / 1000 * (R_TOP + R_BOTTOM) / R_BOTTOM * BATTERY_TRIM;
  Stick *s[3] = {&snap.sWeapon, &snap.sLeft, &snap.sRight};
  for (int i = 0; i < 3; i++) { s[i]->us = width[i]; s[i]->at = seenAt[i]; }
  static char msg[640];
  int n = toJson(msg, sizeof msg, snap);
  sendToAll(msg, n);
}
