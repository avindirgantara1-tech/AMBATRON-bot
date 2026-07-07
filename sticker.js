/**
 * sticker.js
 * Bikin stiker gaya "brat" (background putih, teks rata kiri-kanan/justified,
 * font tebal hitam) dari teks yang dikasih user, lalu dikonversi jadi webp
 * (format stiker WhatsApp).
 */

const sharp = require('sharp');

function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(text, maxCharsPerLine) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (test.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

// Perkiraan kasar lebar 1 kata untuk font Arial Bold
function estimateWordWidth(word, fontSize) {
  return word.length * fontSize * 0.58;
}

/**
 * @param {string} text - teks yang mau ditampilkan di stiker
 * @returns {Promise<Buffer>} buffer gambar webp siap dikirim sebagai stiker
 */
async function generateBratSticker(text) {
  const size = 512;
  const padding = 30;
  const boxWidth = size - padding * 2;
  const lowerText = (text || 'brat').toLowerCase().trim();

  // Sesuaikan ukuran font berdasarkan panjang teks biar tetap muat
  let fontSize = 64;
  if (lowerText.length > 20) fontSize = 54;
  if (lowerText.length > 40) fontSize = 44;
  if (lowerText.length > 70) fontSize = 36;
  if (lowerText.length > 100) fontSize = 28;

  const maxCharsPerLine = Math.max(6, Math.floor(boxWidth / (fontSize * 0.58)));
  const lines = wrapText(lowerText, maxCharsPerLine).slice(0, 8); // maksimal 8 baris

  const lineHeight = fontSize * 1.15;
  const totalHeight = lines.length * lineHeight;
  const startY = size / 2 - totalHeight / 2 + lineHeight * 0.8;

  const lineSvgs = lines
    .map((line, i) => {
      const words = line.split(/\s+/).filter(Boolean);
      const y = startY + i * lineHeight;
      const isLastLine = i === lines.length - 1;

      // Baris terakhir atau baris cuma 1 kata: rata kiri biasa, tidak dipaksa melebar
      if (words.length === 1 || isLastLine) {
        return `<text x="${padding}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fontSize}" fill="#0a0a0a" text-anchor="start">${escapeXml(line)}</text>`;
      }

      // Baris biasa: hitung jarak antar kata biar melebar rata kiri-kanan (justified)
      const wordWidths = words.map((w) => estimateWordWidth(w, fontSize));
      const totalWordsWidth = wordWidths.reduce((a, b) => a + b, 0);
      const gap = Math.max(fontSize * 0.3, (boxWidth - totalWordsWidth) / (words.length - 1));

      let x = padding;
      const tspans = words
        .map((w, idx) => {
          const span = `<tspan x="${x}" y="${y}">${escapeXml(w)}</tspan>`;
          x += wordWidths[idx] + gap;
          return span;
        })
        .join('');

      return `<text font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fontSize}" fill="#0a0a0a">${tspans}</text>`;
    })
    .join('');

  const svg = `
    <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${size}" height="${size}" fill="#ffffff"/>
      ${lineSvgs}
    </svg>
  `;

  const webpBuffer = await sharp(Buffer.from(svg)).webp({ quality: 90 }).toBuffer();
  return webpBuffer;
}

module.exports = { generateBratSticker };
