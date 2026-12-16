// FMS-200 dashboard: reads the latest ESP32 records from Firebase Realtime Database.
const FIREBASE_READINGS_URL =
  "https://fms209-temperature-monitoring-default-rtdb.asia-southeast1.firebasedatabase.app/readings.json";

const SENSOR_NAMES = ["left", "centre", "right", "top"];
const DISPLAY_NAMES = { left: "Left", centre: "Centre", right: "Right", top: "Top" };
const MAX_POINTS = 60;
const POLL_INTERVAL_MS = 5000;
let chart;
let lastRecordKey = null;

function setConnection(connected, message) {
  document.getElementById("connectionDot").style.background = connected ? "#2eaa62" : "#d04444";
  document.getElementById("connectionText").textContent = message;
}

function setAlert(message, type = "") {
  const el = document.getElementById("statusAlert");
  el.textContent = message;
  el.className = "alert" + (type ? " " + type : "");
}

function formatTime(record) {
  const raw = record && record.ts;
  let date = null;
  if (typeof raw === "number") date = new Date(raw);
  else if (raw && typeof raw === "object" && typeof raw[".sv"] === "string") date = new Date();
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function validRecord(record) {
  return record && SENSOR_NAMES.every(name => Number.isFinite(Number(record[name])));
}

function renderCurrent(record, timeLabel) {
  SENSOR_NAMES.forEach(name => {
    document.getElementById(name + "Value").textContent = Number(record[name]).toFixed(1) + "°C";
    document.getElementById(name + "Time").textContent = "Updated " + timeLabel;
  });

  const values = SENSOR_NAMES.map(name => ({ name, value: Number(record[name]) }));
  const highest = values.reduce((a, b) => b.value > a.value ? b : a);
  const lowest = values.reduce((a, b) => b.value < a.value ? b : a);
  const average = values.reduce((sum, item) => sum + item.value, 0) / values.length;

  document.getElementById("highestValue").textContent = highest.value.toFixed(1) + "°C";
  document.getElementById("highestName").textContent = DISPLAY_NAMES[highest.name];
  document.getElementById("lowestValue").textContent = lowest.value.toFixed(1) + "°C";
  document.getElementById("lowestName").textContent = DISPLAY_NAMES[lowest.name];
  document.getElementById("averageValue").textContent = average.toFixed(1) + "°C";

  const lowSensors = values.filter(item => item.value < 30);
  const highSensors = values.filter(item => item.value > 39);
  if (highSensors.length) {
    setAlert("OVERHEAT WARNING: " + highSensors.map(item => DISPLAY_NAMES[item.name] + " " + item.value.toFixed(1) + "°C").join(", "), "error");
  } else if (lowSensors.length) {
    setAlert("Below 30°C: " + lowSensors.map(item => DISPLAY_NAMES[item.name] + " " + item.value.toFixed(1) + "°C").join(", "), "warning");
  } else {
    setAlert("Temperature readings are within the configured 30°C–39°C range.");
  }
}

function initChart() {
  const colors = { left: "#c65d50", centre: "#3984ce", right: "#4c9560", top: "#d59b37" };
  const datasets = SENSOR_NAMES.map(name => ({
    label: DISPLAY_NAMES[name], data: [], borderColor: colors[name],
    backgroundColor: colors[name], borderWidth: 2, pointRadius: 0, tension: 0.25
  }));
  chart = new Chart(document.getElementById("temperatureChart"), {
    type: "line",
    data: { labels: [], datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "top" } },
      scales: {
        x: { title: { display: true, text: "Time" } },
        y: { title: { display: true, text: "Temperature (°C)" } }
      }
    }
  });
}

function updateChart(records) {
  const entries = Object.entries(records || {})
    .filter(([, value]) => validRecord(value))
    .sort((a, b) => {
      const ta = Number(a[1].ts) || 0;
      const tb = Number(b[1].ts) || 0;
      return ta - tb;
    })
    .slice(-MAX_POINTS);

  chart.data.labels = entries.map(([, value]) => formatTime(value));
  SENSOR_NAMES.forEach((name, index) => {
    chart.data.datasets[index].data = entries.map(([, value]) => Number(value[name]));
  });
  chart.update("none");

  if (entries.length) {
    const [key, latest] = entries[entries.length - 1];
    const time = formatTime(latest);
    renderCurrent(latest, time);
    lastRecordKey = key;
  }
}

async function loadReadings() {
  try {
    const response = await fetch(FIREBASE_READINGS_URL + "?_=" + Date.now(), { cache: "no-store" });
    if (!response.ok) throw new Error("Firebase HTTP " + response.status);
    const records = await response.json();
    if (!records || typeof records !== "object") throw new Error("No readings found in Firebase.");
    updateChart(records);
    setConnection(true, "Connected to Firebase");
  } catch (error) {
    console.error(error);
    setConnection(false, "Firebase connection failed");
    setAlert("Unable to load Firebase data. Check internet access and Firebase database read permissions.", "error");
  }
}

initChart();
loadReadings();
setInterval(loadReadings, POLL_INTERVAL_MS);
