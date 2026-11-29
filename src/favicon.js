const GLYPHS = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "*": ["00100", "10101", "01110", "11111", "01110", "10101", "00100"]
};

function color(value) {
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(String(value || ""));
  if (!match) return [49, 95, 74];
  const hex = match[1].length === 3 ? [...match[1]].map((part) => part + part).join("") : match[1];
  return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

export function createFaviconIco(site = {}, themeTokens = {}) {
  const size = 32;
  const pixels = Buffer.alloc(size * size * 4);
  const [red, green, blue] = color(themeTokens["--ep-color-brand"]);
  const sourceMark = String(site.faviconGlyph || site.brandMark || site.title || "*").trim().charAt(0).toUpperCase();
  const glyph = GLYPHS[sourceMark] || GLYPHS["*"];
  const scale = 3, startX = Math.floor((size - 5 * scale) / 2), startY = Math.floor((size - 7 * scale) / 2);
  const opaque = (x, y) => {
    const dx = Math.max(4 - x, 0, x - 27), dy = Math.max(4 - y, 0, y - 27);
    const tile = x >= 2 && x <= 29 && y >= 2 && y <= 29 && dx * dx + dy * dy <= 36;
    const gx = Math.floor((x - startX) / scale), gy = Math.floor((y - startY) / scale);
    const mark = gx >= 0 && gx < 5 && gy >= 0 && gy < 7 && glyph[gy][gx] === "1";
    return { visible: tile, mark };
  };
  const bmp = Buffer.alloc(40 + size * size * 4 + size * 4);
  bmp.writeUInt32LE(40, 0);
  bmp.writeInt32LE(size, 4);
  bmp.writeInt32LE(size * 2, 8);
  bmp.writeUInt16LE(1, 12);
  bmp.writeUInt16LE(32, 14);
  bmp.writeUInt32LE(size * size * 4 + size * 4, 20);
  const pixelOffset = 40;
  const maskOffset = pixelOffset + size * size * 4;
  bmp.fill(0xff, maskOffset);
  for (let y = 0; y < size; y++) {
    const bitmapY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const { visible, mark } = opaque(x, y);
      const offset = pixelOffset + (bitmapY * size + x) * 4;
      if (visible) {
        bmp[offset] = mark ? 248 : blue;
        bmp[offset + 1] = mark ? 246 : green;
        bmp[offset + 2] = mark ? 236 : red;
        bmp[offset + 3] = 255;
        const maskByte = maskOffset + bitmapY * 4 + (x >>> 3);
        bmp[maskByte] &= ~(1 << (7 - (x & 7)));
      }
    }
  }
  const directory = Buffer.alloc(22);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(1, 4);
  directory[6] = size;
  directory[7] = size;
  directory.writeUInt16LE(1, 10);
  directory.writeUInt16LE(32, 12);
  directory.writeUInt32LE(bmp.length, 14);
  directory.writeUInt32LE(directory.length, 18);
  return Buffer.concat([directory, bmp]);
}
