// Original Pill Relay icon: 2x2 apothecary pillbox compartments with capsule & checkmark.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function hex(c) {
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

function insideRoundRect(x, y, rx, ry, rw, rh, rad) {
  const cx = Math.max(rx + rad, Math.min(rx + rw - rad, x));
  const cy = Math.max(ry + rad, Math.min(ry + rh - rad, y));
  return Math.hypot(x - cx, y - cy) <= rad;
}

function insideCapsule(x, y, cx, cy, halfLen, r, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const lx = (x - cx) * cos + (y - cy) * sin;
  const ly = -(x - cx) * sin + (y - cy) * cos;
  const px = Math.max(-halfLen, Math.min(halfLen, lx));
  return { inside: Math.hypot(lx - px, ly) <= r, lx };
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const BG = hex(0x1f5c4b);
const CREAM = hex(0xf6f4ee);
const SOFT = hex(0xebe6d9);
const AMBER = hex(0xd97706);
const TEAL = hex(0x0f766e);
const BLUE = hex(0x1d4ed8);
const CHECK = hex(0x1f5c4b);
const WHITE = hex(0xffffff);

function sample(u, v) {
  // Outer pillbox card
  if (!insideRoundRect(u, v, 0.14, 0.14, 0.72, 0.72, 0.13)) return BG;
  // 2x2 compartment rects
  const cells = [
    { x: 0.21, y: 0.21, w: 0.26, h: 0.26, color: AMBER, type: 'pill' },
    { x: 0.53, y: 0.21, w: 0.26, h: 0.26, color: TEAL, type: 'cap' },
    { x: 0.21, y: 0.53, w: 0.26, h: 0.26, color: BLUE, type: 'check' },
    { x: 0.53, y: 0.53, w: 0.26, h: 0.26, color: SOFT, type: 'dot' }
  ];
  for (const c of cells) {
    if (!insideRoundRect(u, v, c.x, c.y, c.w, c.h, 0.065)) continue;
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    if (c.type === 'pill') {
      const d = Math.hypot(u - cx, v - cy);
      if (d <= 0.075) {
        if (Math.abs((u - cx) * 0.707 + (v - cy) * 0.707) < 0.011 && d < 0.062) return c.color;
        return WHITE;
      }
      return c.color;
    }
    if (c.type === 'cap') {
      const cap = insideCapsule(u, v, cx, cy, 0.042, 0.044, -Math.PI / 4);
      if (cap.inside) return cap.lx < 0 ? WHITE : CREAM;
      return c.color;
    }
    if (c.type === 'check') {
      const d1 = distToSegment(u, v, cx - 0.068, cy + 0.002, cx - 0.016, cy + 0.054);
      const d2 = distToSegment(u, v, cx - 0.016, cy + 0.054, cx + 0.072, cy - 0.048);
      if (Math.min(d1, d2) <= 0.021) return WHITE;
      return c.color;
    }
    if (c.type === 'dot') {
      // subtle dark relay QR dots in bottom-right compartment
      const qx = u - (c.x + 0.052), qy = v - (c.y + 0.052);
      const s = 0.052;
      const gx = Math.floor(qx / s), gy = Math.floor(qy / s);
      if (gx >= 0 && gx < 3 && gy >= 0 && gy < 3) {
        const fx = (qx - gx * s) / s, fy = (qy - gy * s) / s;
        if (fx > 0.14 && fx < 0.86 && fy > 0.14 && fy < 0.86) {
          if (!((gx === 1 && gy === 1) || (gx === 2 && gy === 0))) return CHECK;
        }
      }
      return c.color;
    }
  }
  return CREAM;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const sub = n <= 192 ? 3 : 2;
  for (let y = 0; y < n; y++) {
    const row = y * (n * 3 + 1);
    data[row] = 0;
    for (let x = 0; x < n; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const rgb = sample((x + (sx + 0.5) / sub) / n, (y + (sy + 0.5) / sub) / n);
          r += rgb[0];
          g += rgb[1];
          b += rgb[2];
        }
      }
      const div = sub * sub;
      data[row + 1 + x * 3] = Math.round(r / div);
      data[row + 2 + x * 3] = Math.round(g / div);
      data[row + 3 + x * 3] = Math.round(b / div);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated pill-relay icons (180, 192, 512)');
