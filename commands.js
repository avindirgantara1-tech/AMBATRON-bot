/**
 * commands.js
 * Semua command bot ada di sini, dipanggil dari index.js lewat handleCommand().
 */

const config = require('./config');
const db = require('./database');
const { isOwner, isSenderAdmin, isBotAdmin, normalizeNumber, getBotIdentifiers } = require('./features');
const { generateBratSticker } = require('./sticker');

function getMentioned(msg) {
  return msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
}

function getQuotedParticipant(msg) {
  return msg.message?.extendedTextMessage?.contextInfo?.participant || null;
}

/**
 * Ambil target: prioritaskan yang di-tag (mention), kalau tidak ada,
 * pakai orang yang pesannya di-reply.
 */
function getTargets(msg) {
  const mentioned = getMentioned(msg);
  if (mentioned.length > 0) return mentioned;
  const quoted = getQuotedParticipant(msg);
  return quoted ? [quoted] : [];
}

function reply(sock, groupId, text, msg, extra = {}) {
  return sock.sendMessage(groupId, { text, ...extra }, { quoted: msg });
}

/* ================= MENU ================= */
function buildMenu() {
  return (
    `*${config.botName}*\n` +
    `${config.botTagline}\n\n` +
    `*Fitur Umum*\n` +
    `${config.prefix}menu - Tampilkan menu ini\n` +
    `${config.prefix}groupinfo - Info detail grup\n` +
    `${config.prefix}brat [teks] - Bikin stiker gaya brat dari teks\n\n` +
    `*Pengaturan Welcome/Goodbye*\n` +
    `${config.prefix}welcome on/off - Aktifkan/matikan ucapan selamat datang\n` +
    `${config.prefix}goodbye on/off - Aktifkan/matikan ucapan selamat tinggal\n` +
    `${config.prefix}setwelcome [teks] - Atur pesan selamat datang sendiri\n` +
    `${config.prefix}setbye [teks] - Atur pesan selamat tinggal sendiri\n` +
    `${config.prefix}getmsg - Lihat pesan welcome/goodbye yang aktif sekarang\n` +
    `Placeholder: {user} {group} {desc} {count}\n\n` +
    `*Moderasi (khusus admin)*\n` +
    `${config.prefix}kick @user - Keluarkan member dari grup\n` +
    `${config.prefix}add 628xxxx - Tambah member ke grup\n` +
    `${config.prefix}promote @user - Jadikan admin\n` +
    `${config.prefix}demote @user - Turunkan dari admin\n` +
    `${config.prefix}mute - Kunci grup (hanya admin yg bisa chat)\n` +
    `${config.prefix}unmute - Buka kunci grup\n` +
    `${config.prefix}del - Reply pesan lalu ketik ini untuk hapus (pesan sendiri: siapa saja bisa, pesan orang lain: khusus admin)\n` +
    `${config.prefix}tagall [pesan] - Mention semua member\n` +
    `${config.prefix}hidetag [pesan] - Kirim pesan sebunyi mention semua member\n\n` +
    `*Anti Fitur*\n` +
    `${config.prefix}antilink on/off - Hapus otomatis pesan berisi link grup WA lain\n` +
    `${config.prefix}antitoxic on/off - Hapus otomatis pesan mengandung kata kasar\n` +
    `${config.prefix}addtoxic [kata] - Tambah kata toxic khusus grup ini (pisah koma buat banyak kata)\n` +
    `${config.prefix}deltoxic [kata] - Hapus kata toxic khusus grup ini\n` +
    `${config.prefix}listtoxic - Lihat semua kata toxic yang aktif (bawaan + custom)\n` +
    `${config.prefix}antispam on/off - Hapus otomatis pesan kebanyakan/kecepetan\n` +
    `${config.prefix}anticall on/off - Auto-kick nomor yang telepon suara di grup ini\n` +
    `${config.prefix}anticallvideo on/off - Auto-kick nomor yang video call di grup ini\n\n` +
    `*Khusus Owner*\n` +
    `${config.prefix}addgroup - Izinkan grup ini pakai bot\n` +
    `${config.prefix}delgroup - Cabut izin grup ini pakai bot\n` +
    `${config.prefix}addowner 628xxxx - Tambah owner baru\n` +
    `${config.prefix}delowner 628xxxx - Hapus owner tambahan\n` +
    `${config.prefix}listowner - Lihat daftar owner bot`
  );
}

/* ================= ROUTER ================= */
/**
 * @returns {boolean} true kalau command dikenali & sudah diproses
 */
async function handleCommand(sock, msg, groupId, senderId, text, isFromMe) {
  const prefix = config.prefix;
  if (!text.startsWith(prefix)) return false;

  const body = text.slice(prefix.length).trim();
  const [cmdRaw, ...args] = body.split(/\s+/);
  const cmd = cmdRaw.toLowerCase();
  const argText = body.slice(cmdRaw.length).trim();

  // Pesan yang dikirim dari nomor bot itu sendiri (misal kamu ketik langsung
  // dari HP yang sama dipakai bot) otomatis dianggap owner, tanpa perlu
  // konfigurasi ownerNumber cocok persis.
  const owner = isFromMe || isOwner(senderId);

  /* ---- Command khusus owner: atur whitelist grup ---- */
  if (cmd === 'addgroup') {
    if (!owner) {
      await reply(sock, groupId, '❌ Hanya owner bot yang bisa mengatur whitelist grup.', msg);
      return true;
    }
    const added = db.addAllowedGroup(groupId);
    await reply(sock, groupId, added
      ? `✅ Grup ini berhasil ditambahkan ke whitelist ${config.botName}.`
      : 'ℹ️ Grup ini sudah ada di whitelist.', msg);
    return true;
  }

  if (cmd === 'delgroup') {
    if (!owner) {
      await reply(sock, groupId, '❌ Hanya owner bot yang bisa mengatur whitelist grup.', msg);
      return true;
    }
    const removed = db.removeAllowedGroup(groupId);
    await reply(sock, groupId, removed
      ? `✅ Grup ini dihapus dari whitelist ${config.botName}.`
      : 'ℹ️ Grup ini tidak ada di whitelist.', msg);
    return true;
  }

  /* ---- Command khusus owner: kelola owner lain ---- */
  if (cmd === 'addowner') {
    if (!owner) {
      await reply(sock, groupId, '❌ Hanya owner bot yang bisa menambah owner baru.', msg);
      return true;
    }
    const number = args[0]?.replace(/\D/g, '');
    if (!number) {
      await reply(sock, groupId, `Gunakan: ${prefix}addowner 628xxxxxxxxxx`, msg);
      return true;
    }
    const jid = `${number}@s.whatsapp.net`;
    const added = db.addOwner(jid);
    await reply(sock, groupId, added
      ? `✅ ${number} berhasil ditambahkan sebagai owner ${config.botName}.`
      : 'ℹ️ Nomor itu sudah jadi owner.', msg);
    return true;
  }

  if (cmd === 'delowner') {
    if (!owner) {
      await reply(sock, groupId, '❌ Hanya owner bot yang bisa menghapus owner.', msg);
      return true;
    }
    const number = args[0]?.replace(/\D/g, '');
    if (!number) {
      await reply(sock, groupId, `Gunakan: ${prefix}delowner 628xxxxxxxxxx`, msg);
      return true;
    }
    const jid = `${number}@s.whatsapp.net`;
    const removed = db.removeOwner(jid);
    await reply(sock, groupId, removed
      ? `✅ ${number} dihapus dari daftar owner.`
      : 'ℹ️ Nomor itu bukan owner tambahan (atau memang tidak ada di daftar).', msg);
    return true;
  }

  if (cmd === 'listowner') {
    if (!owner) {
      await reply(sock, groupId, '❌ Hanya owner bot yang bisa lihat daftar owner.', msg);
      return true;
    }
    const ownerMain = config.ownerNumber.split('@')[0];
    const extraOwners = db.getOwners().map((o) => o.split('@')[0]);
    const list =
      `*Daftar Owner ${config.botName}*\n\n` +
      `👑 ${ownerMain} (owner utama, permanen)\n` +
      (extraOwners.length
        ? extraOwners.map((n) => `➕ ${n}`).join('\n')
        : '_(belum ada owner tambahan)_');
    await reply(sock, groupId, list, msg);
    return true;
  }

  if (cmd === 'myid') {
    await reply(sock, groupId, `🆔 ID kamu persis:\n${senderId}`, msg);
    return true;
  }

  /* ---- Mulai dari sini, command butuh grup ada di whitelist ---- */
  if (!db.isGroupAllowed(groupId)) return false; // bot diam total di grup tak diizinkan

  /* ---- Cek admin-only (kecuali owner selalu boleh, dan kecuali .del yang
     dicek terpisah di dalam case-nya sendiri: hapus pesan sendiri = boleh
     siapa saja, hapus pesan orang lain = tetap wajib admin) ---- */
  const settings = db.getGroupSettings(groupId);
  if (settings.adminOnly && !owner && cmd !== 'del') {
    const admin = await isSenderAdmin(sock, groupId, senderId);
    if (!admin) {
      await reply(sock, groupId, '❌ Command ini hanya untuk admin grup.', msg);
      return true;
    }
  }

  switch (cmd) {
    case 'menu': {
      await reply(sock, groupId, buildMenu(), msg);
      return true;
    }

    case 'brat': {
      if (!argText) {
        await reply(sock, groupId, `Gunakan: ${prefix}brat [teks]\n\nContoh:\n${prefix}brat pusing`, msg);
        return true;
      }
      try {
        const sticker = await generateBratSticker(argText);
        await sock.sendMessage(groupId, { sticker }, { quoted: msg });
      } catch (err) {
        console.error('Gagal bikin stiker brat:', err.message);
        await reply(sock, groupId, '❌ Gagal bikin stiker, coba lagi.', msg);
      }
      return true;
    }

    case 'groupinfo': {
      const metadata = await sock.groupMetadata(groupId);
      const info =
        `*Info Grup*\n` +
        `Nama: ${metadata.subject}\n` +
        `ID: ${metadata.id}\n` +
        `Jumlah member: ${metadata.participants.length}\n` +
        `Deskripsi: ${metadata.desc || '(tidak ada)'}\n` +
        `Status di whitelist: ✅ diizinkan`;
      await reply(sock, groupId, info, msg);
      return true;
    }

    case 'welcome': {
      const val = args[0]?.toLowerCase();
      if (val !== 'on' && val !== 'off') {
        await reply(sock, groupId, `Gunakan: ${prefix}welcome on / ${prefix}welcome off`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'welcome', val === 'on');
      await reply(sock, groupId, `✅ Fitur welcome sekarang: *${val.toUpperCase()}*`, msg);
      return true;
    }

    case 'goodbye': {
      const val = args[0]?.toLowerCase();
      if (val !== 'on' && val !== 'off') {
        await reply(sock, groupId, `Gunakan: ${prefix}goodbye on / ${prefix}goodbye off`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'goodbye', val === 'on');
      await reply(sock, groupId, `✅ Fitur goodbye sekarang: *${val.toUpperCase()}*`, msg);
      return true;
    }

    case 'antilink': {
      const val = args[0]?.toLowerCase();
      if (val !== 'on' && val !== 'off') {
        await reply(sock, groupId, `Gunakan: ${prefix}antilink on / ${prefix}antilink off`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'antilink', val === 'on');
      await reply(sock, groupId, `✅ Fitur antilink sekarang: *${val.toUpperCase()}*`, msg);
      return true;
    }

    case 'antitoxic': {
      const val = args[0]?.toLowerCase();
      if (val !== 'on' && val !== 'off') {
        await reply(sock, groupId, `Gunakan: ${prefix}antitoxic on / ${prefix}antitoxic off`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'antitoxic', val === 'on');
      await reply(sock, groupId, `✅ Fitur antitoxic sekarang: *${val.toUpperCase()}*`, msg);
      return true;
    }

    case 'addtoxic': {
      if (!argText) {
        await reply(sock, groupId, `Gunakan: ${prefix}addtoxic [kata]\n\nContoh:\n${prefix}addtoxic norak\n\nKata ini cuma berlaku di grup ini saja. Bisa lebih dari 1 kata sekaligus dipisah koma, contoh: ${prefix}addtoxic norak, lebay`, msg);
        return true;
      }
      const wordsToAdd = argText.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
      const added = [];
      const already = [];
      for (const w of wordsToAdd) {
        if (db.addCustomToxicWord(groupId, w)) added.push(w);
        else already.push(w);
      }
      let response = '';
      if (added.length) response += `✅ Kata berhasil ditambahkan ke daftar toxic grup ini: ${added.join(', ')}\n`;
      if (already.length) response += `ℹ️ Sudah ada sebelumnya: ${already.join(', ')}`;
      await reply(sock, groupId, response.trim(), msg);
      return true;
    }

    case 'deltoxic': {
      if (!argText) {
        await reply(sock, groupId, `Gunakan: ${prefix}deltoxic [kata]\n\nContoh:\n${prefix}deltoxic norak`, msg);
        return true;
      }
      const wordsToRemove = argText.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
      const removed = [];
      const notFound = [];
      for (const w of wordsToRemove) {
        if (db.removeCustomToxicWord(groupId, w)) removed.push(w);
        else notFound.push(w);
      }
      let response = '';
      if (removed.length) response += `✅ Kata dihapus dari daftar toxic grup ini: ${removed.join(', ')}\n`;
      if (notFound.length) response += `ℹ️ Tidak ditemukan di daftar custom grup ini (kata bawaan bot dari config.js tidak bisa dihapus lewat command, edit langsung filenya): ${notFound.join(', ')}`;
      await reply(sock, groupId, response.trim(), msg);
      return true;
    }

    case 'listtoxic': {
      const customWords = db.getCustomToxicWords(groupId);
      const defaultWords = config.badWords || [];
      const list =
        `*Daftar Kata Toxic - ${config.botName}*\n\n` +
        `*Bawaan bot* (${defaultWords.length} kata, berlaku di semua grup):\n` +
        defaultWords.join(', ') +
        `\n\n*Tambahan khusus grup ini* (${customWords.length} kata):\n` +
        (customWords.length
          ? customWords.join(', ')
          : `_(belum ada, tambah pakai ${prefix}addtoxic [kata])_`) +
        `\n\nAtur pakai ${prefix}addtoxic [kata] dan ${prefix}deltoxic [kata]`;
      await reply(sock, groupId, list, msg);
      return true;
    }

    case 'antispam': {
      const val = args[0]?.toLowerCase();
      if (val !== 'on' && val !== 'off') {
        await reply(sock, groupId, `Gunakan: ${prefix}antispam on / ${prefix}antispam off`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'antispam', val === 'on');
      await reply(sock, groupId, `✅ Fitur antispam sekarang: *${val.toUpperCase()}*`, msg);
      return true;
    }

    case 'anticall': {
      const val = args[0]?.toLowerCase();
      if (val !== 'on' && val !== 'off') {
        await reply(sock, groupId, `Gunakan: ${prefix}anticall on / ${prefix}anticall off`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'anticall', val === 'on');
      await reply(sock, groupId, `✅ Fitur anticall (panggilan suara) sekarang: *${val.toUpperCase()}*`, msg);
      return true;
    }

    case 'anticallvideo': {
      const val = args[0]?.toLowerCase();
      if (val !== 'on' && val !== 'off') {
        await reply(sock, groupId, `Gunakan: ${prefix}anticallvideo on / ${prefix}anticallvideo off`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'anticallvideo', val === 'on');
      await reply(sock, groupId, `✅ Fitur anticall (video call) sekarang: *${val.toUpperCase()}*`, msg);
      return true;
    }

    case 'setwelcome': {
      if (!argText) {
        await reply(sock, groupId, `Gunakan: ${prefix}setwelcome [teks], placeholder: {user} {group} {desc} {count}`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'welcomeMessage', argText);
      await reply(sock, groupId, '✅ Pesan welcome berhasil diubah.', msg);
      return true;
    }

    case 'setbye': {
      if (!argText) {
        await reply(sock, groupId, `Gunakan: ${prefix}setbye [teks], placeholder: {user} {group} {desc} {count}`, msg);
        return true;
      }
      db.setGroupSetting(groupId, 'goodbyeMessage', argText);
      await reply(sock, groupId, '✅ Pesan goodbye berhasil diubah.', msg);
      return true;
    }

    case 'getmsg': {
      const s = db.getGroupSettings(groupId);
      const wMsg = s.welcomeMessage || config.welcomeMessage;
      const bMsg = s.goodbyeMessage || config.goodbyeMessage;
      await reply(
        sock,
        groupId,
        `*Pesan Welcome aktif:*\n${wMsg}\n\n*Pesan Goodbye aktif:*\n${bMsg}`,
        msg
      );
      return true;
    }

    case 'kick': {
      const targets = getTargets(msg);
      if (targets.length === 0) {
        await reply(sock, groupId, `Tag atau reply pesan member yang mau dikick. Contoh: ${prefix}kick @628xxxx`, msg);
        return true;
      }
      try {
        const result = await sock.groupParticipantsUpdate(groupId, targets, 'remove');
        const gagal = result.every((r) => r.status !== '200');
        if (gagal) {
          await reply(sock, groupId, '❌ Gagal kick. Pastikan bot benar-benar admin di grup ini (cek di Info Grup).', msg);
          return true;
        }
        await reply(sock, groupId, `✅ Berhasil kick ${targets.length} member.`, msg);
      } catch (err) {
        await reply(sock, groupId, '❌ Gagal kick. Pastikan bot benar-benar admin di grup ini (cek di Info Grup).', msg);
      }
      return true;
    }

    case 'add': {
      const number = args[0]?.replace(/\D/g, '');
      if (!number) {
        await reply(sock, groupId, `Gunakan: ${prefix}add 628xxxxxxxxxx`, msg);
        return true;
      }
      const jid = `${number}@s.whatsapp.net`;
      try {
        const result = await sock.groupParticipantsUpdate(groupId, [jid], 'add');
        const status = result[0]?.status;
        if (status === '200') {
          await reply(sock, groupId, `✅ Berhasil menambahkan ${number}.`, msg);
        } else if (status === '403') {
          await reply(sock, groupId, `❌ Gagal menambah ${number}. Nomor ini mengatur privasinya supaya tidak bisa langsung ditambahkan ke grup — kirim link grup ke dia secara manual saja.`, msg);
        } else if (status === '408') {
          await reply(sock, groupId, `❌ Gagal menambah ${number}. Bot sepertinya belum benar-benar admin di grup ini (cek lagi di Info Grup).`, msg);
        } else if (status === '409') {
          await reply(sock, groupId, `ℹ️ ${number} sudah ada di grup ini.`, msg);
        } else {
          await reply(sock, groupId, `❌ Gagal menambah ${number}. Kode status: ${status || 'tidak diketahui'}.`, msg);
        }
      } catch (err) {
        await reply(sock, groupId, '❌ Gagal menambah member. Pastikan bot sudah admin di grup ini.', msg);
      }
      return true;
    }

    case 'promote': {
      const targets = getTargets(msg);
      if (targets.length === 0) {
        await reply(sock, groupId, `Tag atau reply pesan member yang mau dipromote. Contoh: ${prefix}promote @628xxxx`, msg);
        return true;
      }
      try {
        const result = await sock.groupParticipantsUpdate(groupId, targets, 'promote');
        const gagal = result.every((r) => r.status !== '200');
        if (gagal) {
          await reply(sock, groupId, '❌ Gagal promote. Pastikan bot benar-benar admin di grup ini.', msg);
          return true;
        }
        await reply(sock, groupId, `✅ Berhasil promote ${targets.length} member jadi admin.`, msg);
      } catch (err) {
        await reply(sock, groupId, '❌ Gagal promote. Pastikan bot benar-benar admin di grup ini.', msg);
      }
      return true;
    }

    case 'demote': {
      const targets = getTargets(msg);
      if (targets.length === 0) {
        await reply(sock, groupId, `Tag atau reply pesan member yang mau didemote. Contoh: ${prefix}demote @628xxxx`, msg);
        return true;
      }
      try {
        const result = await sock.groupParticipantsUpdate(groupId, targets, 'demote');
        const gagal = result.every((r) => r.status !== '200');
        if (gagal) {
          await reply(sock, groupId, '❌ Gagal demote. Pastikan bot benar-benar admin di grup ini.', msg);
          return true;
        }
        await reply(sock, groupId, `✅ Berhasil demote ${targets.length} admin jadi member biasa.`, msg);
      } catch (err) {
        await reply(sock, groupId, '❌ Gagal demote. Pastikan bot benar-benar admin di grup ini.', msg);
      }
      return true;
    }

    case 'mute': {
      try {
        await sock.groupSettingUpdate(groupId, 'announcement');
        await reply(sock, groupId, '🔒 Grup dikunci, hanya admin yang bisa chat.', msg);
      } catch (err) {
        await reply(sock, groupId, '❌ Gagal mengunci grup. Pastikan bot benar-benar admin di grup ini.', msg);
      }
      return true;
    }

    case 'unmute': {
      try {
        await sock.groupSettingUpdate(groupId, 'not_announcement');
        await reply(sock, groupId, '🔓 Grup dibuka, semua member bisa chat lagi.', msg);
      } catch (err) {
        await reply(sock, groupId, '❌ Gagal membuka grup. Pastikan bot benar-benar admin di grup ini.', msg);
      }
      return true;
    }

    case 'del': {
      const quotedId = msg.message?.extendedTextMessage?.contextInfo?.stanzaId;
      const quotedParticipant = getQuotedParticipant(msg);
      if (!quotedId) {
        await reply(sock, groupId, `Reply pesan yang mau dihapus, lalu ketik ${prefix}del.`, msg);
        return true;
      }

      const senderNumber = normalizeNumber(senderId);
      const quotedNumber = normalizeNumber(quotedParticipant);
      // Semua bentuk ID yang mewakili akun bot/owner (nomor asli & @lid),
      // biar perbandingan identitas tetap benar walau WhatsApp melaporkan
      // pesan yang sama pakai format ID yang beda-beda (lihat catatan di
      // features.js -> getBotIdentifiers).
      const myIds = getBotIdentifiers(sock);

      // Pesan yang di-reply itu punya si pengirim command sendiri? Dicek
      // dua arah: cocok persis, ATAU dua-duanya sama-sama "aku" (owner/bot)
      // walau format ID-nya beda.
      const isSelfDelete =
        quotedNumber === senderNumber ||
        (myIds.has(senderNumber) && myIds.has(quotedNumber));

      // Hapus pesan sendiri = boleh siapa saja. Hapus pesan orang lain = tetap wajib admin/owner.
      if (!isSelfDelete && settings.adminOnly && !owner) {
        const admin = await isSenderAdmin(sock, groupId, senderId);
        if (!admin) {
          await reply(sock, groupId, '❌ Kamu cuma bisa hapus pesan kamu sendiri. Untuk hapus pesan orang lain, harus admin.', msg);
          return true;
        }
      }

      // Kalau pesan yang di-reply itu dari bot sendiri, fromMe harus true,
      // kalau dari orang lain fromMe harus false (baru boleh dihapus kalau bot admin).
      // Dicocokkan ke SEMUA bentuk ID bot (bukan cuma satu format saja).
      const isOwnMessage = myIds.has(quotedNumber);

      try {
        await sock.sendMessage(groupId, {
          delete: {
            remoteJid: groupId,
            fromMe: isOwnMessage,
            id: quotedId,
            participant: isOwnMessage ? undefined : quotedParticipant,
          },
        });
      } catch (err) {
        await reply(sock, groupId, '❌ Gagal menghapus pesan. Bot harus admin dulu untuk hapus pesan orang lain.', msg);
        return true;
      }

      // Setelah pesan targetnya berhasil dihapus, hapus juga pesan ".del" ini sendiri
      try {
        await sock.sendMessage(groupId, {
          delete: {
            remoteJid: groupId,
            fromMe: msg.key.fromMe,
            id: msg.key.id,
            participant: msg.key.fromMe ? undefined : msg.key.participant,
          },
        });
      } catch (err) {
        // abaikan kalau gagal hapus command-nya sendiri, yang penting pesan targetnya sudah terhapus
      }
      return true;
    }

    case 'tagall': {
      const metadata = await sock.groupMetadata(groupId);
      const mentions = metadata.participants.map((p) => p.id);
      const message = argText || 'Mention semua member';
      const listText = mentions.map((m) => `@${m.split('@')[0]}`).join(' ');
      await sock.sendMessage(groupId, { text: `${message}\n\n${listText}`, mentions }, { quoted: msg });
      return true;
    }

    case 'hidetag': {
      const metadata = await sock.groupMetadata(groupId);
      const mentions = metadata.participants.map((p) => p.id);
      const message = argText || '\u200B'; // zero-width kalau tidak ada pesan
      await sock.sendMessage(groupId, { text: message, mentions }, { quoted: msg });
      return true;
    }

    default:
      return false;
  }
}

/**
 * Cek antilink: hapus pesan kalau mengandung link grup WA lain (chat.whatsapp.com)
 * dan fitur antilink aktif di grup itu. Dipanggil dari index.js untuk SETIAP pesan
 * teks yang masuk (bukan cuma command).
 */
async function checkAntilink(sock, msg, groupId, senderId, text) {
  const settings = db.getGroupSettings(groupId);
  if (!settings.antilink) return false;
  if (!/chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(text)) return false;

  const owner = isOwner(senderId);
  const admin = await isSenderAdmin(sock, groupId, senderId);
  if (owner || admin) return false; // admin & owner boleh kirim link

  try {
    await sock.sendMessage(groupId, {
      delete: {
        remoteJid: groupId,
        fromMe: false,
        id: msg.key.id,
        participant: senderId,
      },
    });
    await sock.sendMessage(groupId, {
      text: `🚫 @${senderId.split('@')[0]}, link grup lain tidak diizinkan di sini.`,
      mentions: [senderId],
    });
  } catch (err) {
    console.error('Gagal hapus link:', err.message);
  }
  return true;
}

module.exports = {
  handleCommand,
  checkAntilink,
  buildMenu,
};
