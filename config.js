module.exports = {
  // Nama bot, muncul di beberapa pesan
  botName: "AMBATRON",
  // Tagline/keterangan singkat bot, muncul di bawah nama di menu
  botTagline: "Penjaga grup • dev: Arvinshikki",

  // PENTING: ini ID owner bot. WhatsApp sekarang kadang memakai format ID privasi
  // "@lid" (bukan nomor telepon biasa "@s.whatsapp.net"). Kalau bot tidak mengenali
  // kamu sebagai owner, ketik .myid di grup untuk lihat ID persis kamu, lalu ganti
  // nilai di bawah ini dengan hasilnya persis (termasuk "@lid" atau "@s.whatsapp.net").
  ownerNumber: "231306034151524@lid",

  // Prefix perintah, contoh: .menu .kick .promote
  prefix: ".",

  // Template pesan selamat datang default (dipakai kalau grup belum set custom).
  // Variabel yang bisa dipakai: {user}, {group}, {desc}, {count}
  welcomeMessage:
    "👋 Selamat datang {user} di grup *{group}*!\n\n" +
    "Kamu adalah member ke-{count} di grup ini.\n" +
    "Baca deskripsi grup ya:\n{desc}\n\n" +
    "Jangan lupa perkenalkan diri 🙌",

  // Template pesan selamat tinggal default.
  goodbyeMessage:
    "👋 Selamat tinggal {user}...\n" +
    "Semoga sukses selalu di luar sana! 🙏",

  // Default fitur aktif/nonaktif saat bot pertama kali dijalankan di grup baru
  defaultSettings: {
    welcome: true,
    goodbye: true,
    antilink: false,
    antitoxic: false,
    antispam: false,
    anticall: true, // fitur anticall audio: auto-kick kalau ada yang telepon suara
    anticallvideo: true, // fitur anticall video: auto-kick kalau ada yang video call
    adminOnly: true, // fitur admin-only: cuma admin grup yang bisa pakai command bot
  },

  // Daftar kata kasar/toxic (kata DASAR saja) yang bakal auto-dihapus kalau fitur
  // antitoxic aktif. Sistem deteksinya (di moderation.js) otomatis juga menangkap:
  //  - Huruf yang diulang-ulang (misal "anjinggg" tetap kena)
  //  - Angka pengganti huruf/leetspeak umum (misal "b4bi", "g0blok")
  //  - Kata yang dipisah pakai titik/spasi/strip biar ngakalin filter (misal "a.n.j.i.n.g")
  // Silakan tambah/kurang/edit sesuai kebutuhan grup kamu (huruf kecil semua).
  badWords: [
    // anjing & variasi/singkatannya
    'anjing', 'anjg', 'anjr', 'anjrit', 'anjrot', 'anjay', 'anying', 'anjeng', 'ajg', 'anj',
    // kontol & variasinya
    'kontol', 'kntl', 'kntol', 'kontl', 'ktl',
    // memek/pepek
    'memek', 'meki', 'pepek', 'pepeq', 'ppek',
    // ngentot & variasinya
    'ngentot', 'ngentod', 'entot', 'entod', 'ngentong', 'ngewe',
    // goblok/tolol/idiot/bego/dungu
    'goblok', 'goblog', 'gblk', 'tolol', 'tll', 'idiot', 'bego', 'bgo', 'dungu', 'dongo', 'bodo amat',
    // bangsat
    'bangsat', 'bgst', 'bgsat', 'bansat',
    // babi/asu
    'babi', 'asu', 'asw',
    // jancok/jancuk & turunannya
    'jancok', 'jancuk', 'diancuk', 'jncok',
    // kampret
    'kampret', 'kamput', 'kampang',
    // tai/taik
    'tai', 'taik', 'tae',
    // pelacur/lonte/sundal/perek
    'pelacur', 'lonte', 'sundal', 'perek',
    // bajingan/brengsek/keparat/sialan/kunyuk
    'bajingan', 'brengsek', 'keparat', 'sialan', 'kunyuk',
    // monyet (dipakai buat ngatain orang)
    'monyet',
    // titit/burit
    'titit', 'burit',
    // versi Inggris yang sering ikut dipakai juga
    'fuck', 'fck', 'fuk', 'shit', 'bitch', 'btch', 'asshole',
  ],

  // Seed awal grup yang diizinkan (opsional). Setelah bot jalan, atur lewat
  // .addgroup / .delgroup — datanya akan disimpan otomatis di database.json.
  allowedGroups: [
    // "120363xxxxxxxxxx@g.us"
  ],
};
