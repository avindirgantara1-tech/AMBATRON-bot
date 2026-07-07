/**
 * database.js
 * Helper sederhana untuk membaca/menulis database.json.
 * Menyimpan:
 *  - allowedGroups : daftar id grup yang boleh pakai bot (whitelist, diatur owner)
 *  - groups        : pengaturan per grup (welcome/goodbye/antilink/anticall/adminOnly,
 *                    plus custom welcome & goodbye message kalau di-set admin)
 */

const fs = require('fs');
const path = require('path');
const config = require('./config');

const DB_PATH = path.join(__dirname, 'database.json');

function ensureDb() {
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(
      DB_PATH,
      JSON.stringify({ allowedGroups: config.allowedGroups || [], groups: {}, owners: [] }, null, 2)
    );
  }
}

function load() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
}

function save(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

/* ---------------- Whitelist grup ---------------- */

function isGroupAllowed(groupId) {
  const db = load();
  return db.allowedGroups.includes(groupId);
}

function addAllowedGroup(groupId) {
  const db = load();
  if (!db.allowedGroups.includes(groupId)) {
    db.allowedGroups.push(groupId);
    save(db);
    return true;
  }
  return false;
}

function removeAllowedGroup(groupId) {
  const db = load();
  const idx = db.allowedGroups.indexOf(groupId);
  if (idx !== -1) {
    db.allowedGroups.splice(idx, 1);
    save(db);
    return true;
  }
  return false;
}

function getAllowedGroups() {
  return load().allowedGroups;
}

/* ---------------- Owner tambahan ---------------- */

function getOwners() {
  const db = load();
  return db.owners || [];
}

function addOwner(ownerJid) {
  const db = load();
  if (!db.owners) db.owners = [];
  if (!db.owners.includes(ownerJid)) {
    db.owners.push(ownerJid);
    save(db);
    return true;
  }
  return false;
}

function removeOwner(ownerJid) {
  const db = load();
  if (!db.owners) db.owners = [];
  const idx = db.owners.indexOf(ownerJid);
  if (idx !== -1) {
    db.owners.splice(idx, 1);
    save(db);
    return true;
  }
  return false;
}

/* ---------------- Pengaturan per grup ---------------- */

function getGroupSettings(groupId) {
  const db = load();
  if (!db.groups[groupId]) {
    db.groups[groupId] = {
      ...config.defaultSettings,
      welcomeMessage: null, // null = pakai default dari config.js
      goodbyeMessage: null,
      prayerCity: null, // null = pakai defaultPrayerCity dari config.js
      prayerCountry: null, // null = pakai defaultPrayerCountry dari config.js
      customToxicWords: [], // kata toxic tambahan khusus grup ini (di luar config.badWords)
    };
    save(db);
  } else {
    // Grup lama (sudah ada sebelum fitur baru ditambahkan) mungkin belum
    // punya key setting terbaru (misal antitoxic, prayerReminder). Isi otomatis
    // dari default supaya fitur baru langsung aktif tanpa perlu edit database.json manual.
    let changed = false;
    for (const key of Object.keys(config.defaultSettings)) {
      if (!(key in db.groups[groupId])) {
        db.groups[groupId][key] = config.defaultSettings[key];
        changed = true;
      }
    }
    if (!('prayerCity' in db.groups[groupId])) {
      db.groups[groupId].prayerCity = null;
      changed = true;
    }
    if (!('prayerCountry' in db.groups[groupId])) {
      db.groups[groupId].prayerCountry = null;
      changed = true;
    }
    if (!('customToxicWords' in db.groups[groupId])) {
      db.groups[groupId].customToxicWords = [];
      changed = true;
    }
    if (changed) save(db);
  }
  return db.groups[groupId];
}

function setGroupSetting(groupId, key, value) {
  const db = load();
  if (!db.groups[groupId]) {
    db.groups[groupId] = { ...config.defaultSettings, welcomeMessage: null, goodbyeMessage: null };
  }
  db.groups[groupId][key] = value;
  save(db);
}

function isFeatureEnabled(groupId, featureName) {
  const settings = getGroupSettings(groupId);
  return settings[featureName];
}

/* ---------------- Kata toxic custom per grup ---------------- */
// Ini TERPISAH dari config.badWords (yang berlaku global buat semua grup).
// Kata di sini cuma berlaku untuk grup yang bersangkutan, diatur lewat
// .addtoxic / .deltoxic / .listtoxic.

function getCustomToxicWords(groupId) {
  const settings = getGroupSettings(groupId); // otomatis migrasi grup lama kalau perlu
  return settings.customToxicWords || [];
}

function addCustomToxicWord(groupId, word) {
  const lower = (word || '').toLowerCase().trim();
  if (!lower) return false;
  getGroupSettings(groupId); // pastikan grup & field customToxicWords sudah ada
  const db = load();
  if (!db.groups[groupId].customToxicWords) db.groups[groupId].customToxicWords = [];
  if (db.groups[groupId].customToxicWords.includes(lower)) return false;
  db.groups[groupId].customToxicWords.push(lower);
  save(db);
  return true;
}

function removeCustomToxicWord(groupId, word) {
  const lower = (word || '').toLowerCase().trim();
  if (!lower) return false;
  getGroupSettings(groupId);
  const db = load();
  const list = db.groups[groupId]?.customToxicWords || [];
  const idx = list.indexOf(lower);
  if (idx === -1) return false;
  list.splice(idx, 1);
  save(db);
  return true;
}

/* ---------------- Peringatan antitoxic ---------------- */
// Disimpan persist di database.json supaya tidak hilang kalau bot restart.
// Struktur: db.warnings[groupId][senderId] = jumlah peringatan

function getWarning(groupId, senderId) {
  const db = load();
  return db.warnings?.[groupId]?.[senderId] || 0;
}

function addWarning(groupId, senderId) {
  const db = load();
  if (!db.warnings) db.warnings = {};
  if (!db.warnings[groupId]) db.warnings[groupId] = {};
  db.warnings[groupId][senderId] = (db.warnings[groupId][senderId] || 0) + 1;
  save(db);
  return db.warnings[groupId][senderId];
}

function resetWarning(groupId, senderId) {
  const db = load();
  if (db.warnings?.[groupId]?.[senderId] !== undefined) {
    delete db.warnings[groupId][senderId];
    save(db);
  }
}

module.exports = {
  isGroupAllowed,
  addAllowedGroup,
  removeAllowedGroup,
  getAllowedGroups,
  getOwners,
  addOwner,
  removeOwner,
  getGroupSettings,
  setGroupSetting,
  isFeatureEnabled,
  getCustomToxicWords,
  addCustomToxicWord,
  removeCustomToxicWord,
  getWarning,
  addWarning,
  resetWarning,
};
