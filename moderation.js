/**
 * moderation.js
 * Fitur antitoxic (auto-hapus kata kasar, termasuk plesetan/singkatan) dan
 * antispam (auto-hapus pesan yang dikirim kebanyakan/kecepetan). Dipanggil
 * dari index.js untuk SETIAP pesan teks yang masuk di grup (bukan cuma command).
 */

const config = require('./config');
const db = require('./database');

// Substitusi leetspeak umum: angka/simbol yang sering dipakai gantiin huruf
const LEET_SUBS = { '4': 'a', '@': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', '5': 's', '$': 's', '7': 't' };

/**
 * Normalisasi teks: huruf kecil, ganti leetspeak, kompres huruf yang diulang
 * berlebihan (mis. "anjinggg" -> "anjingg"). Spasi/tanda baca TETAP disimpan
 * (biar bisa dicek per kata & per frasa).
 */
function normalize(str) {
  let s = str.toLowerCase();
  s = s.replace(/[4@31!05$7]/g, (ch) => LEET_SUBS[ch] || ch);
  s = s.replace(/(.)\1{2,}/g, '$1$1'); // 3+ huruf sama berturut-turut -> jadi 2
  return s;
}

/**
 * Versi "rapat": semua karakter selain huruf/angka dibuang total. Ini buat
 * nangkep orang yang sengaja kasih spasi/titik/strip di antar huruf biar lolos
 * filter, misalnya "a.n.j.i.n.g" atau "an-jing".
 */
function compact(str) {
  return normalize(str).replace(/[^a-z0-9]/g, '');
}

function containsBadWord(text, groupId) {
  const normalizedFull = normalize(text);
  const words = normalizedFull.split(/\s+/).filter(Boolean);
  const compactFull = compact(text);
  // Gabungkan kata bawaan bot (config.badWords) dengan kata custom khusus grup ini
  const customWords = groupId ? db.getCustomToxicWords(groupId) : [];
  const badWords = [...(config.badWords || []), ...customWords];

  for (const bad of badWords) {
    const badNorm = normalize(bad);

    if (badNorm.includes(' ')) {
      // Badword berupa frasa (ada spasi di dalamnya), cek sebagai substring teks penuh
      if (normalizedFull.includes(badNorm)) return true;
      continue;
    }

    if (badNorm.length <= 4) {
      // Kata pendek: cocokkan utuh per kata, biar tidak salah tangkap kata lain
      // yang kebetulan mengandung huruf sama (misal "cok" vs "coklat")
      if (words.includes(badNorm)) return true;
    } else {
      // Kata lebih panjang: boleh dicek sebagai substring per kata, biar
      // nangkep imbuhan/pengulangan (misal "goblokk", "kontolan")
      if (words.some((w) => w.includes(badNorm))) return true;
    }
  }

  // Cek versi "rapat" (anti pemisah simbol/spasi buat ngakalin filter)
  for (const bad of badWords) {
    const badCompact = compact(bad);
    if (badCompact.length >= 5 && compactFull.includes(badCompact)) return true;
  }

  return false;
}

/**
 * Antitoxic berlaku untuk SEMUA orang tanpa kecuali (termasuk admin/owner),
 * sesuai permintaan: kata toxic harus selalu terhapus, siapa pun pengirimnya.
 */
async function checkAntitoxic(sock, msg, groupId, senderId, text) {
  const settings = db.getGroupSettings(groupId);
  if (!settings.antitoxic) return false;
  if (!containsBadWord(text, groupId)) return false;

  try {
    await sock.sendMessage(groupId, {
      delete: {
        remoteJid: groupId,
        fromMe: msg.key.fromMe,
        id: msg.key.id,
        participant: msg.key.fromMe ? undefined : senderId,
      },
    });
    await sock.sendMessage(groupId, {
      text: `🤬 @${senderId.split('@')[0]}, tolong jaga bahasa di grup ini ya.`,
      mentions: [senderId],
    });
  } catch (err) {
    console.error('Gagal hapus pesan toxic:', err.message);
  }
  return true;
}

// Lacak jumlah pesan per orang per grup di memori (reset kalau bot direstart,
// tidak perlu disimpan permanen).
const spamTracker = new Map(); // key: "groupId:senderId" -> { timestamps: number[] }
const SPAM_WINDOW_MS = 7000; // jendela waktu 7 detik
const SPAM_MAX_MESSAGES = 5; // lebih dari 5 pesan dalam 7 detik dianggap spam

/**
 * @param {boolean} isPrivileged - true kalau pengirim owner/admin
 */
async function checkAntispam(sock, msg, groupId, senderId, isPrivileged) {
  const settings = db.getGroupSettings(groupId);
  if (!settings.antispam) return false;
  if (isPrivileged) return false;

  const key = `${groupId}:${senderId}`;
  const now = Date.now();
  const entry = spamTracker.get(key) || { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < SPAM_WINDOW_MS);
  entry.timestamps.push(now);
  spamTracker.set(key, entry);

  if (entry.timestamps.length > SPAM_MAX_MESSAGES) {
    try {
      await sock.sendMessage(groupId, {
        delete: {
          remoteJid: groupId,
          fromMe: msg.key.fromMe,
          id: msg.key.id,
          participant: msg.key.fromMe ? undefined : senderId,
        },
      });
      if (entry.timestamps.length === SPAM_MAX_MESSAGES + 1) {
        await sock.sendMessage(groupId, {
          text: `🚫 @${senderId.split('@')[0]}, tolong jangan kirim pesan kebanyakan/kecepetan (terdeteksi spam).`,
          mentions: [senderId],
        });
      }
    } catch (err) {
      console.error('Gagal hapus pesan spam:', err.message);
    }
    return true;
  }
  return false;
}

module.exports = { checkAntitoxic, checkAntispam };
