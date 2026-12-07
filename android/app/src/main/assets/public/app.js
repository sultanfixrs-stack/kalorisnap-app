// ==========================================
// KONFIGURASI AWAL & STATE APLIKASI
// ==========================================
const WORKER_URL = "https://kalorisnap-api.<akun-anda>.workers.dev"; // Kosongkan jika ingin mode simulasi lokal

let appState = {
  targetCalories: 1800,
  scanQuota: 3,
  isPro: false,
  dailyLogs: [],
  currentImageBase64: null,
  currentBaseFood: null, // Menyimpan data nutrisi porsi 1x
  portionMultiplier: 1
};

// Muat data tersimpan dari memori HP (localStorage) saat aplikasi dibuka
window.onload = () => {
  const saved = localStorage.getItem("kalorisnap_data");
  if (saved) {
    const parsed = JSON.parse(saved);
    const today = new Date().toDateString();
    // Reset log harian & kuota jika sudah ganti hari
    if (parsed.date === today) {
      appState.dailyLogs = parsed.dailyLogs || [];
      appState.scanQuota = parsed.scanQuota ?? 3;
      appState.isPro = parsed.isPro || false;
      appState.targetCalories = parsed.targetCalories || 1800;
    }
  }
  document.getElementById("diet-goal").value = appState.targetCalories;
  renderDashboard();
};

function saveState() {
  localStorage.setItem("kalorisnap_data", JSON.stringify({
    date: new Date().toDateString(),
    dailyLogs: appState.dailyLogs,
    scanQuota: appState.scanQuota,
    isPro: appState.isPro,
    targetCalories: appState.targetCalories
  }));
}

// ==========================================
// 1. FUNGSI KAMERA & UPLOAD GAMBAR
// ==========================================
function triggerCamera() {
  document.getElementById("food-input").click();
}

function handleImageUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    const previewImg = document.getElementById("food-preview");
    previewImg.src = e.target.result;
    previewImg.hidden = false;
    document.getElementById("upload-placeholder").hidden = true;

    // Simpan data Base64 murni (tanpa prefix data:image/...) untuk dikirim ke AI
    appState.currentImageBase64 = e.target.result.split(",")[1];
    document.getElementById("btn-analyze").disabled = false;
  };
  reader.readAsDataURL(file);
}

// ==========================================
// 2. FUNGSI ANALISIS FOTO MAKANAN (AI VISION)
// ==========================================
async function analyzeFood() {
  // Cek kuota monetisasi sebelum memproses
  if (!appState.isPro && appState.scanQuota <= 0) {
    const watchAd = confirm(
      "Kuota scan gratis hari ini habis!\n\nKlik OK untuk simulasi menonton Iklan Reward (+1 Scan Gratis), atau upgrade ke PRO."
    );
    if (watchAd) {
      appState.scanQuota += 1;
      saveState();
      renderDashboard();
    }
    return;
  }

  const btn = document.getElementById("btn-analyze");
  btn.disabled = true;
  btn.innerText = "Menganalisis nutrisi makanan...";

  try {
    let foodData;

    if (WORKER_URL) {
  const goalText = document.getElementById("diet-goal").selectedOptions[0].text;
  const response = await fetch(WORKER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64: appState.currentImageBase64,
      mimeType: "image/jpeg",
      dietGoal: goalText
    })
  });

  if (!response.ok) {
    throw new Error("Respon server tidak valid");
  }
  foodData = await response.json();
}
      // MODE SIMULASI OTOMATIS (Agar aplikasi langsung jalan saat diuji tanpa API Key)
      await new Promise((r) => setTimeout(r, 1000));
      foodData = {
        name: "Nasi Ayam Bakar + Lalapan & Sambal",
        calories: 540,
        protein: 34,
        carbs: 62,
        fat: 16,
        score: 84,
        advice: "Tinggi protein dari dada ayam bakar! Kurangi porsi nasi sekitar 3 sendok jika sedang fokus defisit kalori."
      };
    }

    // Kurangi kuota jika pengguna gratis
    if (!appState.isPro) {
      appState.scanQuota -= 1;
    }

    appState.currentBaseFood = foodData;
    appState.portionMultiplier = 1;
    saveState();
    renderDashboard();
    renderFoodResult();
  } catch (err) {
    alert("Gagal menganalisis gambar. Pastikan koneksi internet aktif.");
    console.error(err);
  } finally {
    btn.disabled = false;
    btn.innerText = "Hitung Kalori & Info Diet";
  }
}

// ==========================================
// 3. PENYESUAIAN PORSI & TAMPILAN HASIL
// ==========================================
function setPortion(multiplier) {
  appState.portionMultiplier = multiplier;
  document.querySelectorAll(".portion-buttons button").forEach((btn) => {
    btn.classList.toggle("active", btn.innerText.startsWith(multiplier + "x"));
  });
  renderFoodResult();
}

function renderFoodResult() {
  const food = appState.currentBaseFood;
  if (!food) return;

  const m = appState.portionMultiplier;
  document.getElementById("result-section").hidden = false;
  document.getElementById("food-name").innerText = food.name;
  document.getElementById("health-score").innerText = `Skor Diet: ${food.score}/100`;
  document.getElementById("res-calories").innerText = Math.round(food.calories * m);
  document.getElementById("res-protein").innerText = Math.round(food.protein * m) + "g";
  document.getElementById("res-carbs").innerText = Math.round(food.carbs * m) + "g";
  document.getElementById("res-fat").innerText = Math.round(food.fat * m) + "g";
  document.getElementById("res-advice").innerText = food.advice;
}

// ==========================================
// 4. JURNAL HARIAN, TARGET DIET & MONETISASI
// ==========================================
function saveToDailyLog() {
  const food = appState.currentBaseFood;
  const m = appState.portionMultiplier;
  if (!food) return;

  appState.dailyLogs.push({
    name: `${food.name} (${m}x)`,
    calories: Math.round(food.calories * m),
    protein: Math.round(food.protein * m),
    carbs: Math.round(food.carbs * m),
    fat: Math.round(food.fat * m)
  });

  saveState();
  renderDashboard();
  document.getElementById("result-section").hidden = true;
}

function updateDietGoal() {
  appState.targetCalories = Number(document.getElementById("diet-goal").value);
  saveState();
  renderDashboard();
}

function upgradeToPro() {
  if (appState.isPro) {
    alert("Anda sudah menggunakan paket KaloriSnap PRO (Tanpa Iklan & Scan Unlimited).");
    return;
  }
  const buy = confirm("Upgrade ke KaloriSnap PRO (Rp 29.000/bulan)?\n\n• Scan makanan tanpa batas\n• Bebas iklan banner\n• Rekomendasi diet lengkap");
  if (buy) {
    appState.isPro = true;
    saveState();
    renderDashboard();
    alert("Selamat! Status PRO aktif.");
  }
}

function renderDashboard() {
  // Hitung total asupan hari ini
  const totals = appState.dailyLogs.reduce(
    (acc, item) => {
      acc.cal += item.calories;
      acc.pro += item.protein;
      acc.carb += item.carbs;
      acc.fat += item.fat;
      return acc;
    },
    { cal: 0, pro: 0, carb: 0, fat: 0 }
  );

  const pct = Math.min(100, Math.round((totals.cal / appState.targetCalories) * 100));
  document.getElementById("calories-display").innerHTML =
    `${totals.cal.toLocaleString("id-ID")} <small>/ ${appState.targetCalories.toLocaleString("id-ID")} kkal</small>`;
  document.getElementById("progress-percent").innerText = `${pct}%`;
  document.getElementById("progress-bar-fill").style.width = `${pct}%`;

  document.getElementById("total-protein").innerText = `${totals.pro}g`;
  document.getElementById("total-carbs").innerText = `${totals.carb}g`;
  document.getElementById("total-fat").innerText = `${totals.fat}g`;

  // Update status kuota & banner iklan
  const quotaBadge = document.getElementById("quota-badge");
  const adBanner = document.getElementById("admob-banner");
  if (appState.isPro) {
    quotaBadge.innerText = "PRO Unlimited";
    quotaBadge.style.background = "#fef3c7";
    quotaBadge.style.color = "#b45309";
    adBanner.style.display = "none";
  } else {
    quotaBadge.innerText = `Sisa Scan: ${appState.scanQuota}/3`;
    adBanner.style.display = "flex";
  }

  // Render daftar jurnal harian
  const logList = document.getElementById("food-log-list");
  if (appState.dailyLogs.length === 0) {
    logList.innerHTML = `<li class="empty-log">Belum ada makanan yang dicatat hari ini.</li>`;
  } else {
    logList.innerHTML = appState.dailyLogs
      .map((item) => `<li><span>${item.name}</span><strong>${item.calories} kkal</strong></li>`)
      .join("");
  }
}