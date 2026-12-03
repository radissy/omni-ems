/* ==========================================================
   OMNITEK EMS - MQTT Dashboard
   Data source : ESP32 MicroPython telemetry
   Broker      : broker.hivemq.com
   WebSocket   : wss://broker.hivemq.com:8884/mqtt
   Topic       : omnitek/ems/prototipe/telemetry
   ========================================================== */

const MQTT_CONFIG = {
  host: "broker.hivemq.com",
  port: 8884,
  path: "/mqtt",
  topic: "omnitek/ems/prototipe/telemetry",
  clientId: `omnitek_ems_web_${Math.random().toString(16).slice(2, 10)}`
};

// Ambang batas disamakan dengan program MicroPython di ESP32 (ems.py).
const THRESHOLDS = {
  waterSafeMax: 300,
  waterCritical: 600,
  gasSafeMax: 1500,
  gasCritical: 3400,
  tempSafeMin: 18.0,
  tempSafeMax: 27.0,
  tempCriticalMin: 15.0,
  tempCriticalMax: 32.0,
  humSafeMin: 40.0,
  humSafeMax: 60.0,
  humCriticalMin: 30.0,
  humCriticalMax: 70.0
};

const state = {
  client: null,
  chart: null,
  messageCount: 0,
  lastSignature: "",
  waterHistory: [],
  lastTelemetryAt: null
};

const $ = (id) => document.getElementById(id);

function currentTime() {
  return new Date().toLocaleTimeString("id-ID", { hour12: false });
}

function isNumber(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setChip(id, label, type) {
  const element = $(id);
  if (!element) return;
  element.textContent = label;
  element.className = `status-chip ${type}`;
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function setConnection(status, label) {
  const pill = $("connectionPill");
  pill.classList.remove("connected", "offline");
  if (status) pill.classList.add(status);
  setText("connectionText", label);
}

function addLog(eventName, detail, status = "INFO") {
  const body = $("eventLogBody");
  const placeholder = body.querySelector(".empty-state");
  if (placeholder) body.innerHTML = "";

  const row = document.createElement("tr");
  [currentTime(), eventName, detail, status].forEach((value) => {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.appendChild(cell);
  });

  body.prepend(row);
  while (body.children.length > 12) body.lastElementChild.remove();
}

function initializeClock() {
  const update = () => {
    const now = new Date();
    setText("systemClock", now.toLocaleTimeString("id-ID", { hour12: false }));
    setText("systemDate", now.toLocaleDateString("id-ID", {
      weekday: "short", day: "2-digit", month: "short", year: "numeric"
    }));
  };
  update();
  window.setInterval(update, 1000);
}

function initializeWaterChart() {
  const canvas = $("waterChart");
  if (!window.Chart || !canvas) return;

  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, 0, 190);
  gradient.addColorStop(0, "rgba(18, 74, 107, 0.28)");
  gradient.addColorStop(1, "rgba(18, 74, 107, 0)");

  state.chart = new Chart(context, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: "Water ADC",
          data: [],
          borderColor: "#124a6b",
          backgroundColor: gradient,
          fill: true,
          tension: 0.38,
          pointRadius: 2,
          pointHoverRadius: 5,
          borderWidth: 2
        },
        {
          label: "Threshold 600",
          data: [],
          borderColor: "#e8651a",
          borderDash: [5, 5],
          pointRadius: 0,
          borderWidth: 1.5
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 350 },
      plugins: { legend: { display: false } },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#a3adb4", font: { size: 9 }, maxTicksLimit: 6 }
        },
        y: {
          beginAtZero: true,
          suggestedMax: 4095,
          grid: { color: "#eaf0f4" },
          ticks: { color: "#a3adb4", font: { size: 9 } }
        }
      }
    }
  });
}

function updateWaterChart(value) {
  if (!state.chart || !isNumber(value)) return;

  state.waterHistory.push({ time: currentTime(), value: Number(value) });
  if (state.waterHistory.length > 30) state.waterHistory.shift();

  state.chart.data.labels = state.waterHistory.map((point) => point.time);
  state.chart.data.datasets[0].data = state.waterHistory.map((point) => point.value);
  state.chart.data.datasets[1].data = state.waterHistory.map(() => THRESHOLDS.waterCritical);
  state.chart.update("none");
}

function evaluateTemperature(value, flagAlert, levelFromDevice) {
  const level = String(levelFromDevice || "").toUpperCase();

  if (!isNumber(value) || level === "NO_DATA") {
    return {
      isCritical: false,
      chipLabel: "NO DATA",
      chipType: "planned",
      description: "Data suhu belum tersedia",
      dangerText: null
    };
  }

  const temp = Number(value);
  const isCritical =
    flagAlert === true ||
    level === "CRITICAL" ||
    temp > THRESHOLDS.tempCriticalMax ||
    temp < THRESHOLDS.tempCriticalMin;

  if (isCritical) {
    const reason = temp > THRESHOLDS.tempCriticalMax
      ? `Suhu terlalu panas (${temp.toFixed(1)}°C > ${THRESHOLDS.tempCriticalMax}°C)`
      : `Suhu terlalu dingin (${temp.toFixed(1)}°C < ${THRESHOLDS.tempCriticalMin}°C)`;
    return {
      isCritical: true,
      chipLabel: "DANGER",
      chipType: "danger",
      description: reason,
      dangerText: `Sensor Suhu DHT22 (${temp.toFixed(1)}°C)`
    };
  }

  if (level === "SAFE" || (temp >= THRESHOLDS.tempSafeMin && temp <= THRESHOLDS.tempSafeMax)) {
    return {
      isCritical: false,
      chipLabel: "AMAN",
      chipType: "safe",
      description: "Suhu ideal ruang server (18–27°C)",
      dangerText: null
    };
  }

  return {
    isCritical: false,
    chipLabel: "WASPADA",
    chipType: "planned",
    description: "Di luar zona ideal 18–27°C (batas bahaya <15°C / >32°C)",
    dangerText: null
  };
}

function evaluateHumidity(value, flagAlert, levelFromDevice) {
  const level = String(levelFromDevice || "").toUpperCase();

  if (!isNumber(value) || level === "NO_DATA") {
    return {
      isCritical: false,
      chipLabel: "NO DATA",
      chipType: "planned",
      description: "Data kelembapan belum tersedia",
      dangerText: null
    };
  }

  const rh = Number(value);
  const isCritical =
    flagAlert === true ||
    level === "CRITICAL" ||
    rh > THRESHOLDS.humCriticalMax ||
    rh < THRESHOLDS.humCriticalMin;

  if (isCritical) {
    const reason = rh > THRESHOLDS.humCriticalMax
      ? `Kelembapan terlalu tinggi (${rh.toFixed(1)}% > ${THRESHOLDS.humCriticalMax}%)`
      : `Kelembapan terlalu kering (${rh.toFixed(1)}% < ${THRESHOLDS.humCriticalMin}%)`;
    return {
      isCritical: true,
      chipLabel: "DANGER",
      chipType: "danger",
      description: reason,
      dangerText: `Sensor Kelembapan DHT22 (${rh.toFixed(1)}%)`
    };
  }

  if (level === "SAFE" || (rh >= THRESHOLDS.humSafeMin && rh <= THRESHOLDS.humSafeMax)) {
    return {
      isCritical: false,
      chipLabel: "AMAN",
      chipType: "safe",
      description: "Kelembapan ideal ruang server (40–60%)",
      dangerText: null
    };
  }

  return {
    isCritical: false,
    chipLabel: "WASPADA",
    chipType: "planned",
    description: "Di luar zona ideal 40–60% (bahaya <30% / >70%)",
    dangerText: null
  };
}

function updateTemperature(value, flagAlert, levelFromDevice) {
  const evalResult = evaluateTemperature(value, flagAlert, levelFromDevice);
  if (isNumber(value)) {
    setText("temperatureValue", Number(value).toFixed(1));
  } else {
    setText("temperatureValue", "—");
  }
  setText("temperatureDescription", evalResult.description);
  setChip("temperatureChip", evalResult.chipLabel, evalResult.chipType);
  return evalResult;
}

function updateHumidity(value, flagAlert, levelFromDevice) {
  const evalResult = evaluateHumidity(value, flagAlert, levelFromDevice);
  if (isNumber(value)) {
    setText("humidityValue", Number(value).toFixed(1));
  } else {
    setText("humidityValue", "—");
  }
  setText("humidityDescription", evalResult.description);
  setChip("humidityChip", evalResult.chipLabel, evalResult.chipType);
  return evalResult;
}

function updateIndicator(isCritical, isMuted) {
  // Disamakan dengan logika output pada program ESP32:
  // NORMAL                 : LED hijau ON
  // CRITICAL, belum mute   : LED merah ON, buzzer aktif
  // CRITICAL, sudah mute   : LED merah + kuning ON, buzzer mati
  $("redLamp").classList.toggle("on", isCritical);
  $("yellowLamp").classList.toggle("on", isCritical && isMuted);
  $("greenLamp").classList.toggle("on", !isCritical);

  const buzzerActive = isCritical && !isMuted;
  setText("indicatorStatus", isCritical
    ? (isMuted ? "ALARM ACKNOWLEDGED" : "CRITICAL ALERT")
    : "SYSTEM NORMAL");
  setText("indicatorDescription", isCritical
    ? (isMuted ? "Kondisi bahaya · buzzer di-mute melalui ACK" : "Sensor mendeteksi kondisi bahaya")
    : "Kondisi aman · indikator hijau menyala");
  setText("buzzerStatus", buzzerActive ? "ACTIVE" : "INACTIVE");
  setText("ackStatus", isMuted ? "MUTED / ACK" : "NOT MUTED");
  $("buzzerStatus").classList.toggle("alert", buzzerActive);
  $("ackStatus").classList.toggle("alert", isMuted);
}

function updateDashboard(data) {
  const fireDetected = data.fire === true;
  const waterValNum = isNumber(data.water_adc) ? Number(data.water_adc) : null;
  const gasValNum = isNumber(data.mq2_adc) ? Number(data.mq2_adc) : null;

  const waterLevel = String(data.water_level || "").toUpperCase();
  const gasLevel = String(data.gas_level || "").toUpperCase();

  const waterDetected =
    data.water_leak === true ||
    waterLevel === "CRITICAL" ||
    (waterValNum !== null && waterValNum > THRESHOLDS.waterCritical);
  const waterWarning =
    !waterDetected &&
    (waterLevel === "WARNING" || (waterValNum !== null && waterValNum > THRESHOLDS.waterSafeMax));

  const gasDetected =
    data.gas_alert === true ||
    gasLevel === "CRITICAL" ||
    (gasValNum !== null && gasValNum > THRESHOLDS.gasCritical);
  const gasWarning =
    !gasDetected &&
    (gasLevel === "WARNING" || (gasValNum !== null && gasValNum >= THRESHOLDS.gasSafeMax));

  const tempEval = updateTemperature(data.temperature_c, data.temp_alert, data.temp_level);
  const humEval = updateHumidity(data.humidity_rh, data.hum_alert, data.hum_level);

  const muted = data.muted === true;
  const reportedMode = String(data.mode || "").toUpperCase();

  const critical =
    fireDetected ||
    waterDetected ||
    gasDetected ||
    tempEval.isCritical ||
    humEval.isCritical ||
    reportedMode === "CRITICAL";

  const deviceName = data.device || "EMS-DC-PROTO";

  // Fire sensor (LOW / 0 = terdeteksi api, HIGH / 1 = aman)
  setText("fireValue", fireDetected ? "TERDETEKSI" : "AMAN");
  setText("fireDescription", fireDetected ? "Nyala api terdeteksi (LOW)" : "Tidak ada api (HIGH / aman)");
  setText("fireRaw", fireDetected ? "Digital input: LOW (0)" : "Digital input: HIGH (1)");
  setChip("fireChip", fireDetected ? "DANGER" : "AMAN", fireDetected ? "danger" : "safe");

  // Water sensor (Aman 0-300, Waspada 301-600, Bahaya >600)
  if (waterValNum !== null) {
    setText("waterValue", Math.round(waterValNum));
    updateWaterChart(waterValNum);
  }
  if (waterDetected) {
    setText("waterDescription", "Kebocoran air > 600 ADC terdeteksi");
    setChip("waterChip", "DANGER", "danger");
  } else if (waterWarning) {
    setText("waterDescription", "Waspada: kelembapan/percikan (301–600 ADC)");
    setChip("waterChip", "WASPADA", "planned");
  } else {
    setText("waterDescription", "Aman: kering (0–300 ADC)");
    setChip("waterChip", "AMAN", "safe");
  }

  // MQ-2 (Aman <1500, Waspada 1500-3400, Bahaya >3400)
  if (gasValNum !== null) {
    setText("gasValue", Math.round(gasValNum));
  }
  if (gasDetected) {
    setText("gasDescription", "Ambang bahaya MQ-2 (> 3400 ADC) terlampaui");
    setChip("gasChip", "DANGER", "danger");
  } else if (gasWarning) {
    setText("gasDescription", "Waspada: asap/gas terdeteksi (1500–3400 ADC)");
    setChip("gasChip", "WASPADA", "planned");
  } else {
    setText("gasDescription", "Aman: udara bersih (< 1500 ADC)");
    setChip("gasChip", "AMAN", "safe");
  }

  // Overall status & keterangan sensor bahaya di bawah status utama
  updateIndicator(critical, muted);
  const overall = $("overallStatus");
  overall.textContent = critical ? "CRITICAL" : "NORMAL";
  overall.className = critical ? "status-critical" : "";

  const dangerSensors = [];
  if (fireDetected) {
    dangerSensors.push("Sensor Api (Flame LOW)");
  }
  if (waterDetected) {
    dangerSensors.push(`Kebocoran Air${waterValNum !== null ? ` (${Math.round(waterValNum)} ADC > 600)` : ""}`);
  }
  if (gasDetected) {
    dangerSensors.push(`Gas/Asap MQ-2${gasValNum !== null ? ` (${Math.round(gasValNum)} ADC > 3400)` : ""}`);
  }
  if (tempEval.isCritical && tempEval.dangerText) {
    dangerSensors.push(tempEval.dangerText);
  }
  if (humEval.isCritical && humEval.dangerText) {
    dangerSensors.push(humEval.dangerText);
  }

  let overallDetail = "Tidak ada kondisi bahaya yang dilaporkan sensor aktif.";
  if (critical) {
    overallDetail = dangerSensors.length > 0
      ? `Bahaya terdeteksi pada: ${dangerSensors.join(", ")}.`
      : "Peringatan aktif. Mode CRITICAL terdeteksi pada perangkat.";
    if (muted) {
      overallDetail += " (Alarm sudah di-mute / ACK)";
    }
  }
  setText("overallMessage", overallDetail);

  // Device information
  setText("heroDevice", deviceName);
  setText("deviceId", deviceName);
  setText("operatingMode", data.mode || (critical ? "CRITICAL" : "NORMAL"));
  setText("lastMessage", currentTime());

  // System health
  setText("healthValue", critical ? "ALERT" : "OK");
  $("healthValue").style.color = critical ? "#df6b85" : "#155984";
  $("healthBar").style.width = "100%";
  $("healthBar").style.background = critical
    ? "linear-gradient(90deg, #efb45f, #e56e8a)"
    : "linear-gradient(90deg, #ea732e, #155984)";
  setText("healthDescription", critical
    ? "Sistem melaporkan kondisi kritis. Tinjau sensor yang aktif."
    : "Telemetry diterima dan tidak ada alarm sensor yang aktif.");

  // Log hanya saat status sensor berubah
  const signature = [
    data.mode,
    fireDetected,
    waterDetected,
    waterWarning,
    gasDetected,
    gasWarning,
    tempEval.chipLabel,
    humEval.chipLabel,
    muted
  ].join("|");

  if (signature !== state.lastSignature) {
    if (critical) {
      const activeSensors = [
        fireDetected && "Fire",
        waterDetected && "Water leak",
        gasDetected && "Gas",
        tempEval.isCritical && "Temperature",
        humEval.isCritical && "Humidity"
      ].filter(Boolean).join(", ");
      addLog("Alarm condition", `${activeSensors || "Critical mode"}${muted ? " · muted" : " · buzzer active"}`, "ALERT");
    } else if (state.lastSignature) {
      addLog("System recovered", "Semua alarm sensor kembali normal", "NORMAL");
    } else {
      addLog("Telemetry received", `Data awal diterima dari ${deviceName}`, "INFO");
    }
    state.lastSignature = signature;
  }
}

function handleTelemetry(topic, payload) {
  let data;
  try {
    data = JSON.parse(payload.toString());
  } catch (error) {
    addLog("Invalid payload", "Format JSON dari perangkat tidak valid", "ERROR");
    console.error("Gagal membaca JSON telemetry:", error);
    return;
  }

  if (!data || typeof data !== "object") {
    addLog("Invalid payload", "Payload bukan object JSON", "ERROR");
    return;
  }

  state.messageCount += 1;
  state.lastTelemetryAt = Date.now();
  setText("messageCount", `${state.messageCount} messages`);
  updateDashboard(data);
}

function connectMqtt() {
  if (!window.mqtt) {
    setConnection("offline", "Library MQTT tidak tersedia");
    addLog("MQTT library error", "Periksa koneksi internet atau CDN MQTT.js", "ERROR");
    return;
  }

  if (state.client) {
    try { state.client.end(true); } catch (error) { console.warn(error); }
  }

  setConnection("offline", "MQTT · Menghubungkan");
  const brokerUrl = `wss://${MQTT_CONFIG.host}:${MQTT_CONFIG.port}${MQTT_CONFIG.path}`;

  state.client = mqtt.connect(brokerUrl, {
    clientId: MQTT_CONFIG.clientId,
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 3000,
    keepalive: 30
  });

  state.client.on("connect", () => {
    state.client.subscribe(MQTT_CONFIG.topic, (error) => {
      if (error) {
        setConnection("offline", "MQTT · Subscribe gagal");
        addLog("Subscribe failed", error.message, "ERROR");
        return;
      }
      setConnection("connected", "MQTT · Connected");
      addLog("MQTT connected", `Subscribed: ${MQTT_CONFIG.topic}`, "NORMAL");
      showToast("Terhubung ke MQTT broker");
    });
  });

  state.client.on("reconnect", () => setConnection("offline", "MQTT · Reconnecting"));
  state.client.on("offline", () => setConnection("offline", "MQTT · Offline"));
  state.client.on("close", () => setConnection("offline", "MQTT · Disconnected"));
  state.client.on("error", (error) => console.error("MQTT error:", error.message));
  state.client.on("message", (topic, payload) => {
    if (topic === MQTT_CONFIG.topic) handleTelemetry(topic, payload);
  });
}

function initializeNavigation() {
  const sidebar = $("sidebar");
  $("menuButton").addEventListener("click", () => sidebar.classList.toggle("open"));

  document.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", () => {
      sidebar.classList.remove("open");
      document.querySelectorAll(".nav-link").forEach((item) => item.classList.remove("active"));
      link.classList.add("active");
    });
  });
}

function initializeControls() {
  $("reconnectButton").addEventListener("click", connectMqtt);
  $("clearLogsButton").addEventListener("click", () => {
    $("eventLogBody").innerHTML = '<tr><td colspan="4" class="empty-state">Log dibersihkan.</td></tr>';
    showToast("Event logs dibersihkan");
  });
}

// Inisialisasi seluruh komponen setelah struktur HTML siap.
document.addEventListener("DOMContentLoaded", () => {
  initializeClock();
  initializeWaterChart();
  initializeNavigation();
  initializeControls();
  connectMqtt();
});