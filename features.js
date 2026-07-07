/**
 * features.js
 * Logika inti 3 fitur utama:
 * 1. Anticall   -> auto-kick siapa pun yang melakukan panggilan (di grup / ke bot)
 * 2. Admin-only -> command bot cuma bisa dipakai admin grup (owner selalu boleh)
 * 3. Whitelist  -> bot cuma merespons di grup yang diizinkan owner
 */

const config = require('./config');
const db = require('./database');

// Ambil hanya bagian nomor dari JID, karena JID bisa berformat
// "628xxx@s.whatsapp.net" ATAU "628xxx:12@s.whatsapp.net" (ada suffix device)
function normalizeNumber(jid) {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0];
}

function isOwner(senderId) {
  const senderNum = normalizeNumber(senderId);
  if (senderNum === normalizeNumber(config.ownerNumber)) return true; // owner utama (permanen)
  return db.getOwners().some((o) => normalizeNumber(o) === senderNum); // owner tambahan
}

/**
 * WhatsApp kadang melaporkan akun YANG SAMA PERSIS dengan format ID yang
 * berbeda-beda tergantung dari sisi mana pesan itu dilihat: nomor asli
 * ("628xxx@s.whatsapp.net") atau ID privasi ("123xxx@lid"). Ini kuirk/bug
 * dari WhatsApp sendiri (juga sudah dilaporkan berkali-kali di isu resmi
 * Baileys), bukan sesuatu yang bisa "dipastikan konsisten" dari sisi bot.
 *
 * Fungsi ini kumpulkan SEMUA bentuk ID yang mewakili akun bot/owner (nomor
 * asli dari socket, ID privasi dari socket kalau ada, dan ID privasi yang
 * di-set manual di config.js), supaya perbandingan "apakah pesan ini dari
 * bot/owner sendiri" tetap benar walau WhatsApp melaporkannya pakai format
 * yang berbeda-beda antar pesan.
 */
function getBotIdentifiers(sock) {
  const ids = new Set();
  if (sock?.user?.id) ids.add(normalizeNumber(sock.user.id));
  if (sock?.user?.lid) ids.add(normalizeNumber(sock.user.lid));
  if (config.ownerNumber) ids.add(normalizeNumber(config.ownerNumber));
  return ids;
}

async function isSenderAdmin(sock, groupId, senderId) {
  try {
    const metadata = await sock.groupMetadata(groupId);
    const senderNum = normalizeNumber(senderId);
    const participant = metadata.participants.find((p) => normalizeNumber(p.id) === senderNum);
    if (!participant) return false;
    return participant.admin === 'admin' || participant.admin === 'superadmin';
  } catch (err) {
    console.error('Gagal cek admin:', err.message);
    return false;
  }
}

async function isBotAdmin(sock, groupId) {
  try {
    const metadata = await sock.groupMetadata(groupId);
    const botNum = normalizeNumber(sock.user.id);
    const participant = metadata.participants.find((p) => normalizeNumber(p.id) === botNum);
    return participant ? participant.admin === 'admin' || participant.admin === 'superadmin' : false;
  } catch (err) {
    return false;
  }
}

/**
 * Dipasang sekali di index.js: sock.ev.on('call', ...) sudah dihandle di sini.
 * Kalau ada yang call:
 *  - Kalau call itu terjadi di dalam grup tertentu (call.isGroup & call.chatId
 *    adalah grup) -> kick dari grup itu saja.
 *  - Kalau bukan (misal call langsung ke nomor bot, bukan lewat grup) -> kick
 *    dari semua grup whitelist tempat dia jadi member (fallback lama).
 */
function setupAnticall(sock) {
  sock.ev.on('call', async (calls) => {
    for (const call of calls) {
      try {
        if (call.status && call.status !== 'offer') continue; // hanya proses saat panggilan masuk

        const callerId = call.from;
        if (!callerId) continue;

        if (sock.rejectCall) {
          try {
            await sock.rejectCall(call.id, callerId);
          } catch (e) {
            // beberapa versi baileys tidak support rejectCall, abaikan saja
          }
        }

        const isSpecificGroup = call.isGroup && call.chatId?.endsWith('@g.us');
        const groupsToCheck = isSpecificGroup ? [call.chatId] : db.getAllowedGroups();

        for (const groupId of groupsToCheck) {
          if (!db.isGroupAllowed(groupId)) continue;
          if (!db.isFeatureEnabled(groupId, 'anticall')) continue;

          try {
            const metadata = await sock.groupMetadata(groupId);
            const callerNum = normalizeNumber(callerId);
            const isMember = metadata.participants.some((p) => normalizeNumber(p.id) === callerNum);
            if (isMember) {
              await sock.groupParticipantsUpdate(groupId, [callerId], 'remove');
              await sock.sendMessage(groupId, {
                text: `📵 @${callerId.split('@')[0]} otomatis dikeluarkan karena melakukan panggilan. Panggilan tidak diperbolehkan di grup ini.`,
                mentions: [callerId],
              });
            }
          } catch (err) {
            console.error(`Gagal proses anticall di grup ${groupId}:`, err.message);
          }
        }
      } catch (err) {
        console.error('Error anticall:', err.message);
      }
    }
  });
}

/* ================= Anti-toxic ================= */
/**
 * Cek apakah teks mengandung salah satu kata di config.toxicWords.
 * Pakai batas kata (word boundary) sederhana biar tidak salah tangkap
 * substring di tengah kata lain yang wajar.
 * @returns {string|null} kata yang match, atau null kalau tidak ada
 */
function containsToxicWord(text) {
  if (!text) return null;
  const lower = text.toLowerCase();
  const words = config.toxicWords || [];
  for (const word of words) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (re.test(lower)) return word;
  }
  return null;
}

/* ================= Anti-spam ================= */
// State rate-limit disimpan di memory proses (bukan file), reset kalau bot
// restart itu wajar untuk fitur rate-limiting seperti ini.
const spamState = new Map(); // key: `${groupId}:${senderId}` -> { timestamps, lastText, duplicateCount }

/**
 * Cek apakah sender sedang spam di grup tsb, berdasarkan:
 * 1. Terlalu banyak pesan dalam jendela waktu tertentu (opts.intervalMs / opts.maxMessages)
 * 2. Mengirim teks yang sama persis berturut-turut (opts.maxDuplicate)
 */
function checkSpam(groupId, senderId, text, opts) {
  const key = `${groupId}:${senderId}`;
  const now = Date.now();
  const state = spamState.get(key) || { timestamps: [], lastText: '', duplicateCount: 0 };

  // Buang catatan waktu yang sudah di luar jendela waktu
  state.timestamps = state.timestamps.filter((t) => now - t < opts.intervalMs);
  state.timestamps.push(now);

  const trimmed = (text || '').trim();
  if (trimmed && trimmed === state.lastText) {
    state.duplicateCount += 1;
  } else {
    state.duplicateCount = 0;
  }
  state.lastText = trimmed;

  spamState.set(key, state);

  const tooFast = state.timestamps.length > opts.maxMessages;
  const tooDuplicate = state.duplicateCount >= opts.maxDuplicate;

  return { isSpam: tooFast || tooDuplicate, tooFast, tooDuplicate };
}

function resetSpamState(groupId, senderId) {
  spamState.delete(`${groupId}:${senderId}`);
}

module.exports = {
  isOwner,
  isSenderAdmin,
  isBotAdmin,
  setupAnticall,
  containsToxicWord,
  checkSpam,
  resetSpamState,
  normalizeNumber,
  getBotIdentifiers,
};
