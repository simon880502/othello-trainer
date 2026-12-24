// 用純 Node 畫 PNG 圖示（不需外部工具），內容同 icon.svg
const fs = require('fs'), zlib = require('zlib'), path = require('path');
function png(size, file) {
  const S = size / 100, px = Buffer.alloc(size * size * 4);
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const shapes = [];
  const set = (i, c, a) => { const o = i * 4; for (let k = 0; k < 3; k++) px[o + k] = Math.round(px[o + k] * (1 - a) + c[k] * a); px[o + 3] = Math.max(px[o + 3], Math.round(255 * a)); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, X = (x + .5) / S, Y = (y + .5) / S;
    // 圓角矩形（maskable 時保留全幅，用 rx 18）
    const rx = 18, dx = Math.max(rx - X, X - (100 - rx), 0), dy = Math.max(rx - Y, Y - (100 - rx), 0);
    const din = rx - Math.hypot(dx, dy);
    const a0 = Math.max(0, Math.min(1, din * S + .5)); if (!a0) continue;
    set(i, hex('#2f8a57'), a0);
    if ((Math.abs(X - 50) < 1.25 && Y > 14 && Y < 86) || (Math.abs(Y - 50) < 1.25 && X > 14 && X < 86)) set(i, hex('#1b5235'), 1);
    for (const [cx, cy, col] of [[32, 32, 'w'], [68, 68, 'w'], [68, 32, 'b'], [32, 68, 'b']]) {
      const d = Math.hypot(X - cx, Y - cy), a = Math.max(0, Math.min(1, (14.75 - d) * S + .5));
      if (!a) continue;
      if (col === 'b') set(i, hex('#151515'), a);
      else { set(i, hex('#222222'), a); const a2 = Math.max(0, Math.min(1, (13.25 - d) * S + .5)); if (a2) set(i, hex('#f7f7f4'), a2); }
    }
  }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(size, 0); ih.writeUInt32BE(size, 4); ih[8] = 8; ih[9] = 6;
  fs.writeFileSync(path.join(__dirname, '..', file), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
png(192, 'icon-192.png'); png(512, 'icon-512.png');
