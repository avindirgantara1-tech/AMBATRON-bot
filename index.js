/**
 * index.js
 * Entry point AMBATRON bot (Baileys).
 *
 * Jalankan dengan: npm install lalu npm start
 * Scan QR yang muncul di terminal pakai WhatsApp di HP kamu (Linked Devices).
 */

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const path = require('path');

const config = require('./config');
const db = require('./database');
const commands = require('./commands');
const { setupAnticall, isOwner, isSenderAdmin } = require('./features');
const moderation = require('./moderation');

const SESSION_DIR = path.join(__dirname, 'session');

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false, // kita tampilkan manual di bawah biar konsisten di semua versi Baileys
  });

  // Fitur 1: anticall
  setupAnticall(sock);

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\nScan QR code berikut dengan WhatsApp (Perangkat Tertaut):\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.log('Koneksi terputus.', shouldReconnect ? 'Menyambung ulang...' : 'Logout, scan ulang QR.');
      if (shouldReconnect) startBot();
    } else if (connection === 'open') {
      console.log(`✅ ${config.botName} tersambung ke WhatsApp!`);
    }
  });

  /* ================= Welcome & Goodbye ================= */
  sock.ev.on('group-participants.update', async (event) => {
    const { id: groupId, participants, action } = event;
    if (!db.isGroupAllowed(groupId)) return;

    const settings = db.getGroupSettings(groupId);
    try {
      const metadata = await sock.groupMetadata(groupId);

      if (action === 'add' && settings.welcome) {
        const template = settings.welcomeMessage || config.welcomeMessage;
        for (const user of participants) {
          const text = template
            .replace(/{user}/g, `@${user.split('@')[0]}`)
            .replace(/{group}/g, metadata.subject)
            .replace(/{desc}/g, metadata.desc || '(tidak ada deskripsi)')
            .replace(/{count}/g, metadata.participants.length);
          await sock.sendMessage(groupId, { text, mentions: [user] });
        }
      }

      if (action === 'remove' && settings.goodbye) {
        const template = settings.goodbyeMessage || config.goodbyeMessage;
        for (const user of participants) {
          const text = template
            .replace(/{user}/g, `@${user.split('@')[0]}`)
            .replace(/{group}/g, metadata.subject)
            .replace(/{desc}/g, metadata.desc || '(tidak ada deskripsi)')
            .replace(/{count}/g, metadata.participants.length);
          await sock.sendMessage(groupId, { text, mentions: [user] });
        }
      }
    } catch (err) {
      console.error('Gagal proses welcome/goodbye:', err.message);
    }
  });

  /* ================= Pesan masuk ================= */
  sock.ev.on('messages.upsert', async ({ messages }) => {
    let msg = messages[0];
    if (!msg?.message) return;

    // Pesan yang kamu ketik langsung dari HP (bukan dari koneksi bot script)
    // kadang dibungkus WhatsApp di dalam "deviceSentMessage". Buka bungkusnya
    // dulu di sini, supaya command tetap kebaca isinya.
    if (msg.message.deviceSentMessage?.message) {
      msg = { ...msg, message: msg.message.deviceSentMessage.message };
    }

    const groupId = msg.key.remoteJid;
    if (!groupId?.endsWith('@g.us')) return; // bot hanya aktif di grup

    const isFromMe = msg.key.fromMe;
    // Kalau pesan ini dikirim dari nomor bot sendiri, senderId-nya ya ID bot itu sendiri
    const senderId = isFromMe ? sock.user.id : (msg.key.participant || msg.key.remoteJid);
    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      msg.message.imageMessage?.caption ||
      '';

    if (!text) return;

    try {
      // Fitur 3 (whitelist) dicek di dalam handleCommand untuk command biasa,
      // tapi addgroup/delgroup harus tetap bisa dijalankan owner di grup manapun.
      const handled = await commands.handleCommand(sock, msg, groupId, senderId, text, isFromMe);
      if (handled) return;

      // Kalau bukan command, cek antilink & antispam (hanya berlaku kalau grup
      // di-whitelist, dan dikecualikan untuk pesan dari nomor bot sendiri).
      // Antitoxic BERLAKU UNTUK SEMUA ORANG tanpa kecuali, termasuk dari nomor
      // bot sendiri, sesuai permintaan: kata toxic harus selalu terhapus.
      if (db.isGroupAllowed(groupId)) {
        await moderation.checkAntitoxic(sock, msg, groupId, senderId, text);

        if (!isFromMe) {
          await commands.checkAntilink(sock, msg, groupId, senderId, text);
          const privileged = isOwner(senderId) || (await isSenderAdmin(sock, groupId, senderId));
          await moderation.checkAntispam(sock, msg, groupId, senderId, privileged);
        }
      }
    } catch (err) {
      console.error('Error memproses pesan:', err.message);
    }
  });
}

// Jaring pengaman global: kalau ada error yang somehow tidak tertangkap
// try/catch di bagian manapun, JANGAN biarkan bot mati total. Cukup catat
// ke log, bot tetap jalan seperti biasa.
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ Ada error yang tidak tertangani (diabaikan, bot tetap jalan):', reason?.message || reason);
});
process.on('uncaughtException', (err) => {
  console.error('⚠️ Ada error tak terduga (diabaikan, bot tetap jalan):', err.message);
});

startBot().catch((err) => console.error('Gagal start bot:', err));
