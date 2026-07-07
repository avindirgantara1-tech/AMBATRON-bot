# AMBATRON Bot

Bot WhatsApp penjaga grup berbasis [Baileys](https://github.com/WhiskeySockets/Baileys).

## Fitur

- Welcome & goodbye otomatis (bisa custom teks per grup: `.setwelcome` / `.setbye`)
- Moderasi: kick, add, promote, demote, mute, unmute, del, tagall, hidetag
- Antilink: hapus otomatis pesan berisi link grup WA lain
- **Antitoxic**: hapus otomatis pesan yang mengandung kata kasar (daftar kata bawaan bisa diedit di `config.js`, dan tiap grup juga bisa tambah/lihat kata sendiri lewat `.addtoxic` / `.deltoxic` / `.listtoxic`)
- **Antispam**: hapus otomatis pesan yang dikirim kebanyakan/kecepetan
- **Anticall & Anticallvideo**: auto-kick nomor yang telepon suara / video call di grup
- **Pengingat sholat + adzan**: kirim pengingat otomatis pas masuk waktu sholat, plus suara adzan (kalau file disediakan)
- **Admin-only**: SEMUA command bot (termasuk `.menu`) hanya bisa dipakai admin grup (owner selalu bisa)
- **Whitelist grup**: bot hanya aktif di grup yang diizinkan owner (`.addgroup` / `.delgroup`)
- **Multi-owner**: bisa tambah owner lain (`.addowner` / `.delowner` / `.listowner`)
- Perintah dari nomor bot sendiri otomatis dianggap owner (tidak perlu HP terpisah)

## Instalasi

```bash
npm install
npm start
```

Scan QR yang muncul di terminal dari HP kamu: **WhatsApp > Perangkat Tertaut > Tautkan Perangkat**.

## Setup awal (WAJIB, urutkan seperti ini)

1. Buka `config.js`, pastikan `ownerNumber` sudah nomor WhatsApp kamu sendiri
   (format: `62812xxxxxxx@s.whatsapp.net`, atau format `@lid` kalau WhatsApp kamu
   pakai ID privasi baru — cek pakai `.myid`).
2. Jalankan bot (`npm start`), scan QR dari nomor yang sama dengan `ownerNumber`.
3. Masukkan bot ke grup yang mau dipakai, lalu **jadikan admin** (fitur moderasi tidak akan
   jalan kalau bot bukan admin).
4. **Penting:** di grup itu, ketik `.addgroup`. Kalau kamu ketik dari HP yang sama dengan
   nomor bot, ini otomatis dianggap owner tanpa syarat apapun. Tanpa langkah ini,
   bot akan diam total di grup manapun, tidak akan merespon perintah apapun termasuk `.menu`.
5. Setelah itu ketik `.menu` untuk lihat semua perintah — sekarang seharusnya sudah bisa dipakai
   oleh admin grup manapun (bukan cuma owner).

## Setup fitur pengingat sholat (opsional)

1. Buka `config.js`, ganti `prayerCity` dan `prayerCountry` sesuai lokasi kamu.
2. Taruh file suara adzan kamu (format mp3) di folder `assets/`, dengan nama persis
   `adzan.mp3` (jadi lokasinya: `assets/adzan.mp3`). Kalau file ini tidak ada, bot tetap
   kirim pengingat teks, cuma tanpa suara.
3. Di grup, ketik `.prayer on` untuk mengaktifkan.
4. Bot bakal cek tiap 30 detik dan otomatis kirim pengingat + adzan pas masuk waktu
   Subuh/Dzuhur/Ashar/Maghrib/Isya, berdasarkan jadwal dari API gratis aladhan.com.

## Kalau bot tidak merespon sama sekali di grup

Cek 2 hal ini:
- Sudah jalankan `.addgroup` (dari nomor owner, atau dari nomor bot sendiri)?
- Kamu (yang ketik command) statusnya admin grup? (Cek di Info Grup WhatsApp — kalau bukan
  owner, admin-only akan memblokir semua perintah untuk non-admin.)

## Struktur file

| File             | Fungsi                                                     |
|------------------|-------------------------------------------------------------|
| `index.js`       | Entry point, koneksi WhatsApp, welcome/goodbye, wiring       |
| `config.js`      | Pengaturan nama bot, owner, prefix, template pesan, sholat   |
| `database.js`    | Helper baca/tulis `database.json`                            |
| `database.json`  | Data whitelist grup & pengaturan per grup (auto-generated)   |
| `features.js`    | Logika anticall, cek admin, cek owner                        |
| `moderation.js`  | Logika antitoxic & antispam                                   |
| `prayer.js`      | Logika pengingat sholat + adzan                               |
| `commands.js`    | Semua command bot                                             |
| `assets/`        | Taruh file `adzan.mp3` kamu di sini                           |
| `session/`       | Sesi login WhatsApp (jangan dihapus/dishare ke siapa pun)    |

## Catatan

- Data `session/` berisi kredensial login WA kamu — **jangan pernah dibagikan**.
- Bot harus dijadikan **admin grup** supaya fitur kick/promote/demote/mute/del/anticall bisa jalan.
- Ini automasi tidak resmi (bukan API resmi WhatsApp). Gunakan wajar, idealnya dengan nomor
  cadangan bukan nomor utama, untuk menghindari risiko limit/banned dari WhatsApp.
