# OMNITEK EMS - Data Center Monitoring Dashboard

Dashboard web monitoring untuk prototipe EMS Data Center berbasis ESP32 MicroPython dan MQTT.

## Isi folder

- `index.html` - struktur halaman dashboard.
- `style.css` - desain, layout responsif, warna, animasi, dan indikator visual.
- `app.js` - koneksi MQTT, pemrosesan telemetry, grafik, event log, dan status indikator.

## Menjalankan di VS Code

1. Ekstrak file ZIP.
2. Buka folder `OMNITEK_EMS_Monitoring` di Visual Studio Code.
3. Pastikan ekstensi **Live Server** sudah terpasang.
4. Klik kanan `index.html` lalu pilih **Open with Live Server**.
5. Pastikan komputer memiliki koneksi internet karena MQTT.js, Chart.js, dan Google Fonts dimuat dari CDN.
6. Nyalakan ESP32 dan pastikan ESP32 berhasil terhubung ke Wi-Fi serta broker MQTT.

Jangan membuka `index.html` dengan cara mengetik path `file:///...` jika ingin menguji koneksi browser. Gunakan alamat Live Server, biasanya `http://127.0.0.1:5500/`.

## Konfigurasi MQTT

Dashboard berlangganan (subscribe) menggunakan MQTT melalui WebSocket:

- Broker: `broker.hivemq.com`
- WebSocket URL: `wss://broker.hivemq.com:8884/mqtt`
- Topic: `omnitek/ems/prototipe/telemetry`

Program ESP32 yang diberikan mengirim data melalui MQTT TCP port `1883`. Browser menggunakan WebSocket port `8884`. Keduanya dapat bertukar data melalui broker dan topic yang sama.

## Format telemetry yang dibaca

Dashboard membaca key JSON yang dipublikasikan fungsi `publish_telemetry()` pada program MicroPython:

```json
{
  "device": "EMS-DC-PROTO",
  "mode": "NORMAL",
  "fire": false,
  "water_adc": 0,
  "water_leak": false,
  "mq2_adc": 0,
  "gas_alert": false,
  "temperature_c": 27.5,
  "humidity_rh": 60.0,
  "muted": false
}
```

Contoh di atas hanya menjelaskan struktur payload. Nilai yang tampil di dashboard berasal dari telemetry ESP32 yang diterima, bukan data contoh tersebut.

## Pemetaan sensor dan output

| JSON key | Tampilan dashboard |
|---|---|
| `fire` | Fire Detection |
| `water_adc` | Nilai ADC Water Sensor dan grafik |
| `water_leak` | Status Water Leak |
| `mq2_adc` | Nilai ADC MQ-2 |
| `gas_alert` | Status Gas Alert |
| `temperature_c` | Temperature |
| `humidity_rh` | Humidity |
| `mode` | Overall System Condition |
| `muted` | Status ACK/MUTE dan logika indikator |

Ambang batas mengikuti kode ESP32 yang diberikan: sensor air `600 ADC` dan MQ-2 `3400 ADC`.

## Logika Indicator

Logika visual mengikuti output LED dan buzzer pada program ESP32:

| Kondisi | LED hijau | LED kuning | LED merah | Buzzer |
|---|---|---|---|---|
| Normal | ON | OFF | OFF | OFF |
| Critical, belum ACK/MUTE | OFF | OFF | ON | ON / berpola |
| Critical, sudah ACK/MUTE | OFF | ON | ON | OFF |

Status LED dan buzzer dihitung dari `mode`, flag alarm sensor, dan `muted`. Program ESP32 saat ini belum mengirim status pin LED dan buzzer secara terpisah.

## Catatan penting

- Suhu dan kelembapan akan ditampilkan jika `temperature_c` dan `humidity_rh` berisi angka. Jika nilainya `null`, dashboard menampilkan `NO DATA`.
- Kartu gas tetap tersedia dan akan membaca `mq2_adc` serta `gas_alert` dari ESP32.
- Tampilan OLED tidak dimasukkan ke dashboard karena OLED merupakan display lokal pada perangkat.
- Broker HiveMQ publik cocok untuk prototipe/pengujian. Untuk penggunaan produksi, gunakan broker privat dengan autentikasi, ACL topic, dan koneksi yang aman.
- Jangan memasukkan SSID/password Wi-Fi ESP32 ke file web. Jika kredensial Wi-Fi pernah dibagikan, pertimbangkan menggantinya.
