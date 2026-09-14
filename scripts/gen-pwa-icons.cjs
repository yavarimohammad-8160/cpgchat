const fs = require("fs");
const path = require("path");
const { createCanvas } = (() => {
  try { return require("canvas"); } catch { return {}; }
})();

async function makePng(size, out) {
  // Prefer pure PNG without canvas: minimal valid PNG via zlib-less approach using sharp if present, else raw uncompressed PNG
  try {
    const sharp = require("sharp");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <rect width="100%" height="100%" rx="${Math.round(size*0.18)}" fill="#0b2a4a"/>
      <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle"
        font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${Math.round(size*0.28)}" fill="#ffffff">CPG</text>
    </svg>`;
    await sharp(Buffer.from(svg)).png().toFile(out);
    console.log("sharp", out);
    return;
  } catch { /* fall through */ }

  // Manual PNG writer (RGB, no deps)
  const { deflateSync } = require("zlib");
  const w = size, h = size;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  const navy = [0x0b, 0x2a, 0x4a, 0xff];
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const i = y * (w * 4 + 1) + 1 + x * 4;
      raw[i] = navy[0]; raw[i+1] = navy[1]; raw[i+2] = navy[2]; raw[i+3] = navy[3];
    }
  }
  // Draw crude white "CPG" using block glyphs
  const glyphs = {
    C: ["01110","10001","10000","10000","10000","10001","01110"],
    P: ["11110","10001","10001","11110","10000","10000","10000"],
    G: ["01110","10001","10000","10111","10001","10001","01110"]
  };
  const letters = ["C","P","G"];
  const cell = Math.floor(size / 18);
  const totalW = letters.length * 6 * cell + (letters.length - 1) * cell;
  let startX = Math.floor((w - totalW) / 2);
  const startY = Math.floor((h - 7 * cell) / 2);
  function setPix(x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * (w * 4 + 1) + 1 + x * 4;
    raw[i] = 255; raw[i+1] = 255; raw[i+2] = 255; raw[i+3] = 255;
  }
  for (const ch of letters) {
    const g = glyphs[ch];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (g[gy][gx] === "1") {
          for (let dy = 0; dy < cell; dy++)
            for (let dx = 0; dx < cell; dx++)
              setPix(startX + gx * cell + dx, startY + gy * cell + dy);
        }
      }
    }
    startX += 6 * cell;
  }
  function crc32(buf) {
    let c = ~0;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const t = Buffer.from(type);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  }
  const sig = Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  fs.writeFileSync(out, png);
  console.log("png", out, png.length);
}

(async () => {
  const dir = "D:/Projects/cpgchat/web/public/icons";
  fs.mkdirSync(dir, { recursive: true });
  await makePng(192, path.join(dir, "icon-192.png"));
  await makePng(512, path.join(dir, "icon-512.png"));
})();
