// ==========================================
// KONFIGURASI AWAL & STATE APLIKASI
// ==========================================
const WORKER_URL = "https://kalorisnap-api.sultanfix-rs.workers.dev";

// ID Iklan Uji Coba Resmi Google AdMob (Android)
// Ganti dengan Ad Unit ID asli dari akun AdMob Anda saat siap rilis ke Play Store
const ADMOB_CONFIG = {
  bannerId: "ca-app-pub-3940256099942544/6300978111",
  rewardedId: "ca-app-pub-3940256099942544/5224354917",
  isTesting: true
};

let appState = {
  targetCalories: 1800,
  scanQuota: 3,
  isPro: false,
  dailyLogs: [],
  currentImageDataUrl: null,
  currentImageBase64: null,
  currentImageMimeType: "image/jpeg",
  currentBaseFood: null,
  portionMultiplier: 1
};

window.onload = async () => {
  try {
    const saved = localStorage.getItem("kalorisnap_data");
    if (saved) {
      const parsed = JSON.parse(saved);
      const today = new Date().toDateString();
      if (parsed.date === today) {
        appState.dailyLogs = Array.isArray(parsed.dailyLogs) ? parsed.dailyLogs : [];
        appState.scanQuota = typeof parsed.scanQuota === "number" ? parsed.scanQuota : 3;
        appState.isPro = Boolean(parsed.isPro);
        appState.targetCalories = Number(parsed.targetCalories) || 1800;
      }
    }
  } catch (err) {
    console.warn("Gagal memuat data lokal, menggunakan pengaturan awal:", err);
  }

  document.getElementById("diet-goal").value = appState.targetCalories;
  renderDashboard();
  await initAdMob();
};

// Mendukung tombol Back fisik/gestur pada Android agar kembali ke Beranda jika sedang di Halaman Hasil
window.addEventListener("popstate", () => {
  const resultPage = document.getElementById("page-result");
  if (!resultPage.hidden) {
    switchPage("home", false);
  }
});

function saveState() {
  try {
    localStorage.setItem("kalorisnap_data", JSON.stringify({
      date: new Date().toDateString(),
      dailyLogs: appState.dailyLogs,
      scanQuota: appState.scanQuota,
      isPro: appState.isPro,
      targetCalories: appState.targetCalories
    }));
  } catch (err) {
    console.warn("Gagal menyimpan data ke localStorage:", err);
  }
}

// ==========================================
// INTEGRASI GOOGLE ADMOB (BANNER & REWARDED)
// ==========================================
function getAdMobPlugin() {
  return window.Capacitor?.Plugins?.AdMob || null;
}

async function initAdMob() {
  const AdMob = getAdMobPlugin();
  if (!AdMob) {
    console.info("Plugin AdMob native tidak terdeteksi (mode browser).");
    return;
  }

  try {
    await AdMob.initialize({
      initializeForTesting: ADMOB_CONFIG.isTesting
    });

    if (!appState.isPro) {
      await showBannerAd();
    }
  } catch (err) {
    console.warn("Gagal inisialisasi AdMob:", err);
  }
}

async function showBannerAd() {
  const AdMob = getAdMobPlugin();
  if (!AdMob || appState.isPro) return;

  try {
    await AdMob.showBanner({
      adId: ADMOB_CONFIG.bannerId,
      adSize: "ADAPTIVE_BANNER",
      position: "BOTTOM_CENTER",
      margin: 0,
      isTesting: ADMOB_CONFIG.isTesting
    });

    const placeholder = document.getElementById("admob-banner");
    if (placeholder) {
      placeholder.style.background = "transparent";
      placeholder.innerHTML = "";
    }
  } catch (err) {
    console.warn("Gagal menampilkan Banner AdMob:", err);
  }
}

async function hideBannerAd() {
  const AdMob = getAdMobPlugin();
  if (!AdMob) return;

  try {
    await AdMob.hideBanner();
  } catch (err) {
    console.warn("Gagal menyembunyikan Banner AdMob:", err);
  }
}

async function watchRewardedAd() {
  const AdMob = getAdMobPlugin();

  // Fallback jika dijalankan di browser PC tanpa Capacitor native
  if (!AdMob) {
    const ok = confirm("Simulasi Browser: Tonton iklan reward untuk mendapatkan +1 Scan Gratis?");
    if (ok) {
      appState.scanQuota += 1;
      saveState();
      renderDashboard();
    }
    return;
  }

  const btn = document.getElementById("btn-analyze");
  btn.disabled = true;
  btn.innerText = "⏳ Memuat iklan hadiah...";

  let rewardGranted = false;
  let rewardListener = null;
  let dismissListener = null;

  try {
    rewardListener = await AdMob.addListener("onRewardedVideoAdReward", () => {
      rewardGranted = true;
    });

    await new Promise(async (resolve, reject) => {
      dismissListener = await AdMob.addListener("onRewardedVideoAdDismissed", () => {
        resolve();
      });

      AdMob.addListener("onRewardedVideoAdFailedToShow", (err) => {
        reject(new Error(err?.message || "Iklan gagal ditampilkan."));
      });

      await AdMob.prepareRewardVideoAd({
        adId: ADMOB_CONFIG.rewardedId,
        isTesting: ADMOB_CONFIG.isTesting
      });

      await AdMob.showRewardVideoAd();
    });

    if (rewardGranted) {
      appState.scanQuota += 1;
      saveState();
      renderDashboard();
      alert("Terima kasih! Anda mendapatkan +1 Kuota Scan Gratis.");
    } else {
      alert("Iklan ditutup sebelum selesai sehingga kuota scan belum ditambahkan.");
    }
  } catch (err) {
    console.error("Error Rewarded Ad:", err);
    alert(`Gagal memuat iklan hadiah: ${err?.message || "Periksa koneksi internet Anda."}`);
  } finally {
    if (rewardListener && typeof rewardListener.remove === "function") {
      await rewardListener.remove();
    }
    if (dismissListener && typeof dismissListener.remove === "function") {
      await dismissListener.remove();
    }
    btn.disabled = false;
    btn.innerText = "Hitung Kalori & Info Diet →";
  }
}

// ==========================================
// NAVIGASI ANTAR HALAMAN (BERANDA <-> HASIL)
// ==========================================
function switchPage(target, pushHistory = true) {
  const homePage = document.getElementById("page-home");
  const resultPage = document.getElementById("page-result");

  if (target === "result") {
    homePage.hidden = true;
    resultPage.hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (pushHistory) {
      history.pushState({ page: "result" }, "");
    }
  } else {
    resultPage.hidden = true;
    homePage.hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function showResultPage() {
  if (!appState.currentBaseFood) return;
  renderFoodResult();
  switchPage("result");
}

function showHomePage() {
  switchPage("home", false);
}

// ==========================================
// 1. FUNGSI KAMERA & UPLOAD GAMBAR
// ==========================================
function openCameraPicker() {
  const input = document.getElementById("camera-input");
  if (!input) return;
  input.value = "";
  input.click();
}

function openGalleryPicker() {
  const input = document.getElementById("gallery-input");
  if (!input) return;
  input.value = "";
  input.click();
}

function handleImageUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onerror = function () {
    alert("Gagal membaca file gambar dari perangkat. Coba pilih foto lain.");
  };
  reader.onload = function (e) {
    const dataUrl = e.target.result;
    if (typeof dataUrl !== "string" || !dataUrl.includes(",")) {
      alert("Format data gambar tidak dikenali.");
      return;
    }

    const img = new Image();
    img.onerror = function () {
      alert("Gambar tidak dapat diproses. Pastikan file adalah foto yang valid.");
    };
    img.onload = function () {
      const maxWidth = 640;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.65);
      const [, base64Part] = compressedDataUrl.split(",");

      if (!base64Part) {
        alert("Gagal mengompresi gambar menjadi JPEG.");
        return;
      }

      const previewImg = document.getElementById("food-preview");
      previewImg.src = compressedDataUrl;
      previewImg.hidden = false;
      document.getElementById("upload-placeholder").hidden = true;

      appState.currentImageDataUrl = compressedDataUrl;
      appState.currentImageMimeType = "image/jpeg";
      appState.currentImageBase64 = base64Part;
      document.getElementById("btn-analyze").disabled = false;
    };
    img.src = dataUrl;
  };
  reader.readAsDataURL(file);
}

// ==========================================
// 2. FUNGSI ANALISIS FOTO MAKANAN (AI VISION)
// ==========================================
async function analyzeFood() {
  if (!appState.currentImageBase64) {
    alert("Silakan ambil atau pilih foto makanan terlebih dahulu.");
    return;
  }

  if (!appState.isPro && appState.scanQuota <= 0) {
    const wantAd = confirm(
      "Kuota scan gratis hari ini sudah habis (0/3).\n\nTonton iklan singkat sekarang untuk mendapatkan +1 Scan Gratis?"
    );
    if (wantAd) {
      await watchRewardedAd();
    }
    return;
  }

  const btn = document.getElementById("btn-analyze");
  btn.disabled = true;
  btn.innerText = "⏳ Sedang menganalisis makanan...";

  try {
    let rawFoodData;

    if (WORKER_URL) {
      const goalSelect = document.getElementById("diet-goal");
      const goalText = goalSelect.selectedOptions?.[0]?.text || "Defisit Kalori";

      const response = await fetch(WORKER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: appState.currentImageBase64,
          mimeType: appState.currentImageMimeType,
          dietGoal: goalText
        })
      });

      const resultJson = await response.json().catch(() => null);
      if (!response.ok || !resultJson || resultJson.error) {
        throw new Error(resultJson?.error || "Respon server tidak valid");
      }
      rawFoodData = resultJson;
    } else {
      await new Promise((r) => setTimeout(r, 1000));
      rawFoodData = {
        name: "Nasi Ayam Bakar + Lalapan & Sambal",
        calories: 540,
        protein: 34,
        carbs: 62,
        fat: 16,
        score: 84,
        advice: "Tinggi protein dari dada ayam bakar! Kurangi porsi nasi sekitar 3 sendok jika sedang fokus defisit kalori."
      };
    }

    const foodData = {
      name: String(rawFoodData.name || "Makanan Terdeteksi"),
      calories: Math.max(0, Number(rawFoodData.calories) || 0),
      protein: Math.max(0, Number(rawFoodData.protein) || 0),
      carbs: Math.max(0, Number(rawFoodData.carbs) || 0),
      fat: Math.max(0, Number(rawFoodData.fat) || 0),
      score: Math.min(100, Math.max(0, Number(rawFoodData.score) || 75)),
      advice: String(rawFoodData.advice || "Perhatikan porsi dan komposisi gizi seimbang sesuai target diet Anda.")
    };

    if (!appState.isPro) {
      appState.scanQuota = Math.max(0, appState.scanQuota - 1);
    }

    appState.currentBaseFood = foodData;
    appState.portionMultiplier = 1;
    document.querySelectorAll(".portion-buttons button").forEach((b) => {
      b.classList.toggle("active", b.innerText.startsWith("1x"));
    });

    document.getElementById("btn-last-result").hidden = false;

    saveState();
    renderDashboard();
    renderFoodResult();
    switchPage("result");
  } catch (err) {
    console.error("Error analisis makanan:", err);
    alert(`Gagal menganalisis gambar: ${err.message || "Periksa koneksi internet atau konfigurasi Worker."}`);
  } finally {
    btn.disabled = false;
    btn.innerText = "Hitung Kalori & Info Diet →";
  }
}

// ==========================================
// 3. PENYESUAIAN PORSI & TAMPILAN HALAMAN HASIL
// ==========================================
function setPortion(multiplier) {
  appState.portionMultiplier = Number(multiplier) || 1;
  document.querySelectorAll(".portion-buttons button").forEach((btn) => {
    btn.classList.toggle("active", btn.innerText.startsWith(appState.portionMultiplier + "x"));
  });
  renderFoodResult();
}

function renderFoodResult() {
  const food = appState.currentBaseFood;
  if (!food) return;

  const m = appState.portionMultiplier;
  const thumb = document.getElementById("result-thumb");
  if (appState.currentImageDataUrl) {
    thumb.src = appState.currentImageDataUrl;
    thumb.hidden = false;
  } else {
    thumb.hidden = true;
  }

  const scoreBadge = document.getElementById("health-score");
  scoreBadge.innerText = `Skor Diet: ${food.score}/100`;
  if (food.score >= 75) {
    scoreBadge.style.background = "#dcfce7";
    scoreBadge.style.color = "#166534";
  } else if (food.score >= 50) {
    scoreBadge.style.background = "#fef3c7";
    scoreBadge.style.color = "#92400e";
  } else {
    scoreBadge.style.background = "#fee2e2";
    scoreBadge.style.color = "#991b1b";
  }

  document.getElementById("food-name").innerText = food.name;
  document.getElementById("res-calories").innerText = Math.round(food.calories * m).toLocaleString("id-ID");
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
  switchPage("home", false);
}

function scanAnotherFood() {
  switchPage("home", false);
  openCameraPicker();
}

function deleteLogItem(index) {
  appState.dailyLogs.splice(index, 1);
  saveState();
  renderDashboard();
}

function updateDietGoal() {
  appState.targetCalories = Number(document.getElementById("diet-goal").value) || 1800;
  saveState();
  renderDashboard();
}

async function upgradeToPro() {
  if (appState.isPro) {
    alert("Anda sudah menggunakan paket KaloriSnap PRO (Tanpa Iklan & Scan Unlimited).");
    return;
  }
  const buy = confirm("Upgrade ke KaloriSnap PRO (Rp 29.000/bulan)?\n\n• Scan makanan tanpa batas\n• Bebas iklan banner\n• Rekomendasi diet lengkap");
  if (buy) {
    appState.isPro = true;
    saveState();
    renderDashboard();
    await hideBannerAd();
    alert("Selamat! Status PRO aktif dan iklan banner telah dinonaktifkan.");
  }
}

function renderDashboard() {
  const totals = appState.dailyLogs.reduce(
    (acc, item) => {
      acc.cal += Number(item.calories) || 0;
      acc.pro += Number(item.protein) || 0;
      acc.carb += Number(item.carbs) || 0;
      acc.fat += Number(item.fat) || 0;
      return acc;
    },
    { cal: 0, pro: 0, carb: 0, fat: 0 }
  );

  const safeTarget = Math.max(1, Number(appState.targetCalories) || 1800);
  const pct = Math.min(100, Math.round((totals.cal / safeTarget) * 100));

  document.getElementById("calories-display").innerHTML =
    `${totals.cal.toLocaleString("id-ID")} <small>/ ${safeTarget.toLocaleString("id-ID")} kkal</small>`;
  document.getElementById("progress-percent").innerText = `${pct}%`;
  document.getElementById("progress-bar-fill").style.width = `${pct}%`;

  document.getElementById("total-protein").innerText = `${totals.pro}g`;
  document.getElementById("total-carbs").innerText = `${totals.carb}g`;
  document.getElementById("total-fat").innerText = `${totals.fat}g`;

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

  const logList = document.getElementById("food-log-list");
  document.getElementById("log-count").innerText = `${appState.dailyLogs.length} item`;

  if (appState.dailyLogs.length === 0) {
    logList.innerHTML = `<li class="empty-log">Belum ada makanan yang dicatat hari ini.</li>`;
  } else {
    logList.innerHTML = appState.dailyLogs
      .map(
        (item, idx) => `
        <li>
          <div class="log-item-info">
            <strong>${item.name}</strong>
            <span class="log-item-macro">P: ${item.protein}g • K: ${item.carbs}g • L: ${item.fat}g</span>
          </div>
          <div class="log-item-right">
            <span class="log-cal-pill">${item.calories} kkal</span>
            <button class="btn-del-log" onclick="deleteLogItem(${idx})" title="Hapus">×</button>
          </div>
        </li>`
      )
      .join("");
  }
}
