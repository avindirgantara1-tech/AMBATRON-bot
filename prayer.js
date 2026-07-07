/**
 * prayer.js
 * Fitur pengingat waktu sholat otomatis + suara adzan.
 * Jadwal sholat diambil dari API gratis aladhan.com (tidak perlu API key).
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const config = require('./config');
const db = require('./database');

const PRAYER_LABELS = {
  Fajr: 'Subuh',
  Dhuhr: 'Dzuhur',
  Asr: 'Ashar',
  Maghrib: 'Maghrib',
  Isha: 'Isya',
};

let cachedTimings = null;
let cachedDate = null;
let lastFetchErrorLogged = 0; // biar tidak spam log tiap 30 detik kalau internet lagi down
const alreadyNotified = new Set(); // key: "YYYY-MM-DD:Fajr" dst, biar tidak dobel kirim

function fetchPrayerTimes() {
  return new Promise((resolve, reject) => {
    const { prayerCity, prayerCountry, prayerMethod } = config;
    const url =
      `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(prayerCity)}` +
      `&country=${encodeURIComponent(prayerCountry)}&method=${prayerMethod}`;

    const req = https.get(url, { timeout: 10000 }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) {
            reject(new Error(`API sholat balas status ${res.statusCode}`));
            return;
          }
          const json = JSON.parse(data);
          if (!json || json.code !== 200 || !json.data || !json.data.timings) {
            reject(new Error('Format balasan API sholat tidak sesuai (mungkin nama kota salah).'));
            return;
          }
          resolve(json.data.timings);
        } catch (err) {
          reject(err);
        }
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('Timeout mengambil jadwal sholat (internet lambat?).'));
    });

    req.on('error', reject);
  });
}

async function getTodayTimings() {
  const todayStr = new Date().toISOString().slice(0, 10);
  if (cachedDate === todayStr && cachedTimings) return cachedTimings;
  const timings = await fetchPrayerTimes();
  cachedTimings = timings;
  cachedDate = todayStr;
  return timings;
}

/**
 * Cek tiap 30 detik: apakah sekarang jam sholat? Kalau iya, kirim pengingat +
 * audio adzan ke semua grup whitelist yang mengaktifkan fitur prayerReminder.
 * Semua error di sini ditangkap dan dicatat ke log saja, TIDAK PERNAH bikin
 * bot berhenti/crash.
 */
function setupPrayerReminder(sock) {
  setInterval(() => {
    runPrayerCheck(sock).catch((err) => {
      // Jaring pengaman ekstra: kalau somehow ada error lolos dari try/catch di
      // dalam runPrayerCheck, tetap ditangkap di sini, tidak sampai bikin bot mati.
      console.error('Gagal proses pengingat sholat (diabaikan, bot tetap jalan):', err.message);
    });
  }, 30 * 1000); // cek tiap 30 detik
}

async function runPrayerCheck(sock) {
  let timings;
  try {
    timings = await getTodayTimings();
  } catch (err) {
    // Cukup log sekali per 10 menit biar tidak banjir log kalau internet lagi mati lama
    const now = Date.now();
    if (now - lastFetchErrorLogged > 10 * 60 * 1000) {
      console.error('Gagal ambil jadwal sholat (akan dicoba lagi otomatis):', err.message);
      lastFetchErrorLogged = now;
    }
    return; // lewati siklus ini, coba lagi 30 detik berikutnya
  }

  if (!timings) return;

  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5); // format "HH:MM"
  const todayStr = now.toISOString().slice(0, 10);

  for (const [key, label] of Object.entries(PRAYER_LABELS)) {
    try {
      const raw = timings[key];
      if (!raw || typeof raw !== 'string') continue;
      const time = raw.slice(0, 5); // ambil "HH:MM" saja (kadang API sertakan zona waktu di belakang)
      if (time !== hhmm) continue;

      const notifKey = `${todayStr}:${key}`;
      if (alreadyNotified.has(notifKey)) continue;
      alreadyNotified.add(notifKey);

      const groups = db.getAllowedGroups();
      for (const groupId of groups) {
        try {
          if (!db.isFeatureEnabled(groupId, 'prayerReminder')) continue;

          await sock.sendMessage(groupId, {
            text: `🕌 Waktu *${label}* telah masuk untuk wilayah ${config.prayerCity}. Yuk sholat dulu! 🤲`,
          });

          const audioPath = path.join(__dirname, config.adzanAudioPath);
          if (fs.existsSync(audioPath)) {
            try {
              await sock.sendMessage(groupId, {
                audio: fs.readFileSync(audioPath),
                mimetype: 'audio/mpeg',
                ptt: false,
              });
            } catch (audioErr) {
              console.error(`Gagal kirim audio adzan ke ${groupId}:`, audioErr.message);
            }
          }
        } catch (groupErr) {
          console.error(`Gagal kirim pengingat sholat ke ${groupId}:`, groupErr.message);
        }
      }
    } catch (prayerErr) {
      console.error(`Gagal proses waktu ${label}:`, prayerErr.message);
    }
  }
}

module.exports = { setupPrayerReminder };
