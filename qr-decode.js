/* Pure JS ISO/IEC 18004 QR decoder (Versions 1-6, L/M/Q/H) for Pill Relay.
 * Reuses QrCore Reed-Solomon, mask & zigzag tables from qr.js (MIT). Zero external deps.
 */
(function (root) {
  'use strict';

  const ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  const FORMAT_MASK = 0x5412;
  const ECC_BY_BITS = { 1: 'low', 0: 'medium', 3: 'quartile', 2: 'high' };

  function getCore() {
    if (root.QrCore) return root.QrCore;
    if (typeof require === 'function') return require('./qr.js').QrCore;
    throw new Error('QrCore not loaded');
  }

  // Precompute all 32 valid BCH(15,5) format codewords (unmasked).
  const FORMAT_TABLE = (() => {
    const out = [];
    for (let i = 0; i < 32; i++) {
      let d = i;
      for (let b = 0; b < 10; b++) {
        d = (d << 1) ^ ((d >> 9) * 0b10100110111);
      }
      out.push({ bits: ((i << 10) | d) ^ FORMAT_MASK, ecBits: (i >> 3) & 3, mask: i & 7 });
    }
    return out;
  })();

  function popcount15(n) {
    let c = 0;
    let x = n & 0x7fff;
    while (x) {
      x &= x - 1;
      c++;
    }
    return c;
  }

  function decodeFormatBits(raw) {
    let best = null;
    let bestDist = 4; // allow up to 3 bit flips
    for (const entry of FORMAT_TABLE) {
      const dist = popcount15(raw ^ entry.bits);
      if (dist < bestDist) {
        bestDist = dist;
        best = entry;
      }
    }
    return best ? { ecc: ECC_BY_BITS[best.ecBits], mask: best.mask, dist: bestDist } : null;
  }

  function toGrayscale(rgba, w, h, rx, ry, rw, rh) {
    const gray = new Uint8Array(rw * rh);
    for (let y = 0; y < rh; y++) {
      const srcRow = (ry + y) * w;
      const dstRow = y * rw;
      for (let x = 0; x < rw; x++) {
        const i = (srcRow + rx + x) * 4;
        gray[dstRow + x] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
      }
    }
    return gray;
  }

  function otsuThreshold(gray) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    const total = gray.length;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0;
    let wB = 0;
    let bestVar = -1;
    let threshold = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > bestVar) {
        bestVar = between;
        threshold = t;
      }
    }
    return threshold;
  }

  function binarizeOtsu(gray, bias) {
    const th = otsuThreshold(gray) + (bias || 0);
    const out = new Uint8Array(gray.length);
    for (let i = 0; i < gray.length; i++) out[i] = gray[i] <= th ? 1 : 0;
    return out;
  }

  function binarizeAdaptive(gray, w, h, ratio) {
    const win = Math.max(15, (Math.min(w, h) / 14) | 1);
    const half = win >> 1;
    const iw = w + 1;
    const integral = new Uint32Array(iw * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const srcIdx = y * w;
      const cur = (y + 1) * iw;
      const prev = y * iw;
      for (let x = 0; x < w; x++) {
        rowSum += gray[srcIdx + x];
        integral[cur + x + 1] = integral[prev + x + 1] + rowSum;
      }
    }
    const out = new Uint8Array(w * h);
    const factor = ratio || 0.90;
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - half);
      const y1 = Math.min(h, y + half + 1);
      const rows = y1 - y0;
      const r0 = y0 * iw;
      const r1 = y1 * iw;
      const dst = y * w;
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - half);
        const x1 = Math.min(w, x + half + 1);
        const sum = integral[r1 + x1] - integral[r0 + x1] - integral[r1 + x0] + integral[r0 + x0];
        const count = rows * (x1 - x0);
        out[dst + x] = gray[dst + x] * count < sum * factor ? 1 : 0;
      }
    }
    return out;
  }

  function foundRatio(c0, c1, c2, c3, c4) {
    const total = c0 + c1 + c2 + c3 + c4;
    if (total < 7) return false;
    const mod = total / 7;
    const tol = mod * 0.52;
    return (
      Math.abs(mod - c0) < tol &&
      Math.abs(mod - c1) < tol &&
      Math.abs(3 * mod - c2) < 3 * tol * 0.92 &&
      Math.abs(mod - c3) < tol &&
      Math.abs(mod - c4) < tol
    );
  }

  function centerFromEnd(counts, end) {
    return end - counts[4] - counts[3] - counts[2] / 2;
  }

  function crossCheckAxis(bin, w, h, cx, cy, dx, dy, maxCount, origTotal) {
    let ix = Math.round(cx);
    let iy = Math.round(cy);
    if (ix < 0 || ix >= w || iy < 0 || iy >= h) return null;
    const counts = [0, 0, 0, 0, 0];
    let step = 0;
    while (ix >= 0 && ix < w && iy >= 0 && iy < h && bin[iy * w + ix] === 1) {
      counts[2]++;
      ix -= dx;
      iy -= dy;
      if (++step > maxCount) return null;
    }
    if (counts[2] === 0) return null;
    while (ix >= 0 && ix < w && iy >= 0 && iy < h && bin[iy * w + ix] === 0) {
      counts[1]++;
      ix -= dx;
      iy -= dy;
      if (counts[1] > maxCount) return null;
    }
    if (counts[1] === 0) return null;
    while (ix >= 0 && ix < w && iy >= 0 && iy < h && bin[iy * w + ix] === 1) {
      counts[0]++;
      ix -= dx;
      iy -= dy;
      if (counts[0] > maxCount) return null;
    }
    if (counts[0] === 0) return null;

    ix = Math.round(cx) + dx;
    iy = Math.round(cy) + dy;
    step = 0;
    while (ix >= 0 && ix < w && iy >= 0 && iy < h && bin[iy * w + ix] === 1) {
      counts[2]++;
      ix += dx;
      iy += dy;
      if (++step > maxCount) return null;
    }
    while (ix >= 0 && ix < w && iy >= 0 && iy < h && bin[iy * w + ix] === 0) {
      counts[3]++;
      ix += dx;
      iy += dy;
      if (counts[3] > maxCount) return null;
    }
    if (counts[3] === 0) return null;
    while (ix >= 0 && ix < w && iy >= 0 && iy < h && bin[iy * w + ix] === 1) {
      counts[4]++;
      ix += dx;
      iy += dy;
      if (counts[4] > maxCount) return null;
    }
    if (counts[4] === 0) return null;

    const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
    if (origTotal && Math.abs(total - origTotal) * 5 >= origTotal * 2) return null;
    if (!foundRatio(counts[0], counts[1], counts[2], counts[3], counts[4])) return null;
    const distFromStart = counts[0] + counts[1] + counts[2] / 2;
    const half = counts[2] / 2;
    const back = counts[0] + counts[1];
    // Compute precise center along scan direction starting from (cx, cy)
    let bx = Math.round(cx);
    let by = Math.round(cy);
    while (bx >= 0 && bx < w && by >= 0 && by < h && bin[by * w + bx] === 1) {
      bx -= dx;
      by -= dy;
    }
    bx += dx;
    by += dy;
    let fx = Math.round(cx) + dx;
    let fy = Math.round(cy) + dy;
    while (fx >= 0 && fx < w && fy >= 0 && fy < h && bin[fy * w + fx] === 1) {
      fx += dx;
      fy += dy;
    }
    const cMidX = (bx + fx - dx) / 2;
    const cMidY = (by + fy - dy) / 2;
    void distFromStart; void half; void back;
    return { x: cMidX, y: cMidY, modSize: total / 7, total };
  }

  function findFinders(bin, w, h) {
    const candidates = [];
    const skipRows = Math.max(1, Math.min(4, Math.floor(h / 180)));
    for (let y = 0; y < h; y += skipRows) {
      const counts = [0, 0, 0, 0, 0];
      let cur = 0;
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (bin[row + x] === 1) {
          if ((cur & 1) === 1) cur++;
          counts[cur]++;
        } else {
          if ((cur & 1) === 0) {
            if (cur === 4) {
              if (foundRatio(counts[0], counts[1], counts[2], counts[3], counts[4])) {
                const total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
                const cx = centerFromEnd(counts, x);
                const maxC = Math.ceil(counts[2] * 1.6) + 2;
                const vCheck = crossCheckAxis(bin, w, h, cx, y, 0, 1, maxC, total);
                if (vCheck) {
                  const hCheck = crossCheckAxis(bin, w, h, cx, vCheck.y, 1, 0, maxC, vCheck.total);
                  if (hCheck) {
                    const dCheck = crossCheckAxis(bin, w, h, hCheck.x, vCheck.y, 1, 1, Math.ceil(maxC * 1.45), 0);
                    if (dCheck) {
                      const modSize = (vCheck.modSize + hCheck.modSize) / 2;
                      let merged = false;
                      for (const c of candidates) {
                        const dist = Math.hypot(c.x - hCheck.x, c.y - vCheck.y);
                        if (dist < Math.max(modSize * 2.5, c.modSize * 2.5) &&
                            Math.abs(c.modSize - modSize) <= Math.max(1.2, c.modSize * 0.45)) {
                          const n = c.count + 1;
                          c.x = (c.x * c.count + hCheck.x) / n;
                          c.y = (c.y * c.count + vCheck.y) / n;
                          c.modSize = (c.modSize * c.count + modSize) / n;
                          c.count = n;
                          merged = true;
                          break;
                        }
                      }
                      if (!merged) {
                        candidates.push({ x: hCheck.x, y: vCheck.y, modSize, count: 1 });
                      }
                    }
                  }
                }
                counts[0] = counts[2];
                counts[1] = counts[3];
                counts[2] = counts[4];
                counts[3] = 1;
                counts[4] = 0;
                cur = 3;
              } else {
                counts[0] = counts[2];
                counts[1] = counts[3];
                counts[2] = counts[4];
                counts[3] = 1;
                counts[4] = 0;
                cur = 3;
              }
            } else {
              cur++;
              counts[cur]++;
            }
          } else {
            counts[cur]++;
          }
        }
      }
    }
    // Sort by confirmation count descending, keeping top 10.
    candidates.sort((a, b) => b.count - a.count);
    return candidates.slice(0, 10);
  }

  function orderThreePatterns(p0, p1, p2) {
    const d01 = Math.hypot(p0.x - p1.x, p0.y - p1.y);
    const d02 = Math.hypot(p0.x - p2.x, p0.y - p2.y);
    const d12 = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    let a, b, tl;
    if (d12 >= d01 && d12 >= d02) {
      tl = p0; a = p1; b = p2;
    } else if (d02 >= d01 && d02 >= d12) {
      tl = p1; a = p0; b = p2;
    } else {
      tl = p2; a = p0; b = p1;
    }
    // Cross product in image coordinates (y down): (TR - TL) x (BL - TL) > 0
    const cross = (a.x - tl.x) * (b.y - tl.y) - (a.y - tl.y) * (b.x - tl.x);
    return cross >= 0 ? { tl, tr: a, bl: b } : { tl, tr: b, bl: a };
  }

  function findAlignment(bin, w, h, estX, estY, modSize) {
    const radius = Math.max(4, Math.ceil(modSize * 3.8));
    let bestX = estX;
    let bestY = estY;
    let bestScore = -1;
    const xMin = Math.max(1, Math.floor(estX - radius));
    const xMax = Math.min(w - 2, Math.ceil(estX + radius));
    const yMin = Math.max(1, Math.floor(estY - radius));
    const yMax = Math.min(h - 2, Math.ceil(estY + radius));

    function checkLine(cx, cy, dx, dy) {
      let c1 = 0, c0a = 0, c0b = 0, c2a = 0, c2b = 0;
      const maxM = Math.max(3, Math.ceil(modSize * 2.2));
      let x = cx, y = cy;
      while (x >= 0 && x < w && y >= 0 && y < h && bin[y * w + x] === 1 && c1 < maxM) { c1++; x -= dx; y -= dy; }
      while (x >= 0 && x < w && y >= 0 && y < h && bin[y * w + x] === 0 && c0a < maxM) { c0a++; x -= dx; y -= dy; }
      while (x >= 0 && x < w && y >= 0 && y < h && bin[y * w + x] === 1 && c2a < maxM) { c2a++; x -= dx; y -= dy; }
      x = cx + dx; y = cy + dy;
      while (x >= 0 && x < w && y >= 0 && y < h && bin[y * w + x] === 1 && c1 < maxM * 2) { c1++; x += dx; y += dy; }
      while (x >= 0 && x < w && y >= 0 && y < h && bin[y * w + x] === 0 && c0b < maxM) { c0b++; x += dx; y += dy; }
      while (x >= 0 && x < w && y >= 0 && y < h && bin[y * w + x] === 1 && c2b < maxM) { c2b++; x += dx; y += dy; }
      if (!c1 || !c0a || !c0b || !c2a || !c2b) return 0;
      const sum = c1 + c0a + c0b + c2a + c2b;
      const m = sum / 5;
      if (Math.abs(m - modSize) > modSize * 0.55) return 0;
      const err = Math.abs(c1 - m) + Math.abs(c0a - m) + Math.abs(c0b - m) + Math.abs(c2a - m) + Math.abs(c2b - m);
      return err < m * 2.4 ? (1 / (0.2 + err / m)) : 0;
    }

    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        if (bin[y * w + x] !== 1) continue;
        const sh = checkLine(x, y, 1, 0);
        if (!sh) continue;
        const sv = checkLine(x, y, 0, 1);
        if (!sv) continue;
        const distPen = 1 / (1 + Math.hypot(x - estX, y - estY) / (modSize * 3));
        const score = (sh + sv) * distPen;
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
          bestY = y;
        }
      }
    }
    return bestScore > 0 ? { x: bestX, y: bestY } : null;
  }

  function solveHomography(src, dst) {
    // Solve 8x8 linear system A*h = b for homography src(u,v) -> dst(x,y)
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = src[i];
      const [x, y] = dst[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(y);
    }
    const n = 8;
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
      }
      if (Math.abs(A[pivot][col]) < 1e-10) return null;
      [A[col], A[pivot]] = [A[pivot], A[col]];
      [b[col], b[pivot]] = [b[pivot], b[col]];
      const div = A[col][col];
      for (let j = col; j < n; j++) A[col][j] /= div;
      b[col] /= div;
      for (let row = 0; row < n; row++) {
        if (row === col) continue;
        const factor = A[row][col];
        for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
        b[row] -= factor * b[col];
      }
    }
    return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
  }

  function sampleGrid(bin, w, h, H, dim) {
    const grid = new Array(dim);
    for (let y = 0; y < dim; y++) {
      const row = new Array(dim);
      const v = y + 0.5;
      for (let x = 0; x < dim; x++) {
        const u = x + 0.5;
        const denom = H[6] * u + H[7] * v + H[8];
        if (Math.abs(denom) < 1e-9) return null;
        const px = Math.round((H[0] * u + H[1] * v + H[2]) / denom);
        const py = Math.round((H[3] * u + H[4] * v + H[5]) / denom);
        if (px < 0 || px >= w || py < 0 || py >= h) {
          row[x] = false;
        } else {
          row[x] = bin[py * w + px] === 1;
        }
      }
      grid[y] = row;
    }
    return grid;
  }

  function readFormatInfo(grid, dim) {
    let f1 = 0;
    for (let i = 0; i <= 5; i++) f1 = (f1 << 1) | (grid[8][i] ? 1 : 0);
    f1 = (f1 << 1) | (grid[8][7] ? 1 : 0);
    f1 = (f1 << 1) | (grid[8][8] ? 1 : 0);
    f1 = (f1 << 1) | (grid[7][8] ? 1 : 0);
    for (let i = 5; i >= 0; i--) f1 = (f1 << 1) | (grid[i][8] ? 1 : 0);

    let f2 = 0;
    for (let i = dim - 1; i >= dim - 7; i--) f2 = (f2 << 1) | (grid[i][8] ? 1 : 0);
    for (let i = dim - 8; i < dim; i++) f2 = (f2 << 1) | (grid[8][i] ? 1 : 0);

    // Note: QrCore's formatBits stores LSB first along the opposite direction.
    // Standard ISO bit order matches reversing f1 / f2:
    const rev1 = reverse15(f1);
    const rev2 = reverse15(f2);
    const a = decodeFormatBits(f1);
    const b = decodeFormatBits(f2);
    const c = decodeFormatBits(rev1);
    const d = decodeFormatBits(rev2);
    const hits = [a, b, c, d].filter(Boolean);
    if (!hits.length) return null;
    hits.sort((x, y) => x.dist - y.dist);
    return hits[0];
  }

  function reverse15(n) {
    let out = 0;
    for (let i = 0; i < 15; i++) out = (out << 1) | ((n >> i) & 1);
    return out;
  }

  function parsePayload(bytes, ver) {
    const core = getCore();
    const bits = [];
    for (let i = 0; i < bytes.length; i++) {
      for (let b = 7; b >= 0; b--) bits.push((bytes[i] >> b) & 1);
    }
    let pos = 0;
    const readBits = count => {
      if (pos + count > bits.length) return null;
      let val = 0;
      for (let i = 0; i < count; i++) val = (val << 1) | bits[pos++];
      return val;
    };
    let text = '';
    const outBytes = [];
    let sawMode = false;
    while (pos + 4 <= bits.length) {
      const mode = readBits(4);
      if (mode === 0) break; // terminator
      if (mode === 1) { // numeric
        sawMode = true;
        const count = readBits(core.info.lengthBits(ver, 'numeric'));
        if (count === null) return null;
        let rem = count;
        while (rem >= 3) {
          const v = readBits(10);
          if (v === null || v >= 1000) return null;
          text += String(v).padStart(3, '0');
          rem -= 3;
        }
        if (rem === 2) {
          const v = readBits(7);
          if (v === null || v >= 100) return null;
          text += String(v).padStart(2, '0');
        } else if (rem === 1) {
          const v = readBits(4);
          if (v === null || v >= 10) return null;
          text += String(v);
        }
      } else if (mode === 2) { // alphanumeric
        sawMode = true;
        const count = readBits(core.info.lengthBits(ver, 'alphanumeric'));
        if (count === null) return null;
        let rem = count;
        while (rem >= 2) {
          const v = readBits(11);
          if (v === null) return null;
          const c1 = Math.floor(v / 45);
          const c2 = v % 45;
          if (c1 >= ALPHANUMERIC.length || c2 >= ALPHANUMERIC.length) return null;
          text += ALPHANUMERIC[c1] + ALPHANUMERIC[c2];
          rem -= 2;
        }
        if (rem === 1) {
          const v = readBits(6);
          if (v === null || v >= ALPHANUMERIC.length) return null;
          text += ALPHANUMERIC[v];
        }
      } else if (mode === 4) { // byte
        sawMode = true;
        const count = readBits(core.info.lengthBits(ver, 'byte'));
        if (count === null) return null;
        for (let i = 0; i < count; i++) {
          const v = readBits(8);
          if (v === null) return null;
          outBytes.push(v);
        }
      } else if (mode === 7) { // ECI skip
        const eciFirst = readBits(8);
        if (eciFirst === null) return null;
        if (eciFirst & 0x80) {
          const need = (eciFirst & 0x40) ? 16 : 8;
          if (readBits(need) === null) return null;
        }
      } else {
        return null;
      }
    }
    if (!sawMode) return null;
    if (outBytes.length) {
      try {
        text += new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(outBytes));
      } catch {
        text += outBytes.map(b => String.fromCharCode(b)).join('');
      }
    }
    return text || null;
  }

  function decodeGrid(grid, ver) {
    const core = getCore();
    const dim = 17 + 4 * ver;
    const fmt = readFormatInfo(grid, dim);
    if (!fmt) return null;
    const { ecc, mask } = fmt;
    const tpl = core.drawTemplate(ver, ecc, mask, false);
    const bytes = [];
    let cur = 0;
    let bitCount = 0;
    core.zigzag(tpl, mask, (x, y, m) => {
      const bit = grid[y][x] !== m ? 1 : 0;
      cur = (cur << 1) | bit;
      bitCount++;
      if (bitCount === 8) {
        bytes.push(cur);
        cur = 0;
        bitCount = 0;
      }
    });
    const cap = core.info.capacity(ver, ecc);
    const codewords = new Uint8Array(bytes.slice(0, cap.total));
    if (codewords.length !== cap.total) return null;
    let decoded;
    try {
      decoded = core.interleave(ver, ecc).decode(codewords);
    } catch {
      return null;
    }
    return parsePayload(decoded, ver);
  }

  function tryDecodeBinary(bin, w, h) {
    const finders = findFinders(bin, w, h);
    if (finders.length < 3) return null;
    for (let i = 0; i < finders.length; i++) {
      for (let j = i + 1; j < finders.length; j++) {
        for (let k = j + 1; k < finders.length; k++) {
          const p0 = finders[i], p1 = finders[j], p2 = finders[k];
          const minM = Math.min(p0.modSize, p1.modSize, p2.modSize);
          const maxM = Math.max(p0.modSize, p1.modSize, p2.modSize);
          if (maxM / minM > 1.85) continue;
          const { tl, tr, bl } = orderThreePatterns(p0, p1, p2);
          const modAvg = (tl.modSize + tr.modSize + bl.modSize) / 3;
          const dTop = Math.hypot(tr.x - tl.x, tr.y - tl.y);
          const dLeft = Math.hypot(bl.x - tl.x, bl.y - tl.y);
          if (dTop < modAvg * 10 || dLeft < modAvg * 10) continue;
          if (Math.max(dTop, dLeft) / Math.min(dTop, dLeft) > 1.65) continue;
          const estVer = Math.round(((dTop / modAvg + dLeft / modAvg) / 2 - 10) / 4);
          const vers = [estVer, estVer - 1, estVer + 1].filter((v, idx, arr) => v >= 1 && v <= 6 && arr.indexOf(v) === idx);
          for (const ver of vers) {
            const dim = 17 + 4 * ver;
            const span = dim - 7;
            const estBrX = tr.x + bl.x - tl.x;
            const estBrY = tr.y + bl.y - tl.y;
            let srcPts, dstPts;
            if (ver === 1) {
              srcPts = [[3.5, 3.5], [dim - 3.5, 3.5], [3.5, dim - 3.5], [dim - 3.5, dim - 3.5]];
              dstPts = [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y], [estBrX, estBrY]];
            } else {
              const apCoord = dim - 6.5;
              const t = (apCoord - 3.5) / span;
              const estApX = tl.x + (tr.x - tl.x) * t + (bl.x - tl.x) * t;
              const estApY = tl.y + (tr.y - tl.y) * t + (bl.y - tl.y) * t;
              const found = findAlignment(bin, w, h, estApX, estApY, (dTop + dLeft) / (2 * span));
              srcPts = [[3.5, 3.5], [dim - 3.5, 3.5], [3.5, dim - 3.5], [apCoord, apCoord]];
              dstPts = [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y], found ? [found.x, found.y] : [estApX, estApY]];
            }
            const H = solveHomography(srcPts, dstPts);
            if (!H) continue;
            const grid = sampleGrid(bin, w, h, H, dim);
            if (!grid) continue;
            const text = decodeGrid(grid, ver);
            if (text) return text;
            // Fallback for version >= 2 if alignment detection slipped: use parallelogram BR
            if (ver >= 2) {
              const H2 = solveHomography(
                [[3.5, 3.5], [dim - 3.5, 3.5], [3.5, dim - 3.5], [dim - 3.5, dim - 3.5]],
                [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y], [estBrX, estBrY]]
              );
              if (H2) {
                const g2 = sampleGrid(bin, w, h, H2, dim);
                const t2 = g2 && decodeGrid(g2, ver);
                if (t2) return t2;
              }
            }
          }
        }
      }
    }
    return null;
  }

  function decodeRegion(rgba, w, h, rx, ry, rw, rh) {
    if (rw < 40 || rh < 40) return null;
    const gray = toGrayscale(rgba, w, h, rx, ry, rw, rh);
    const passes = [
      () => binarizeOtsu(gray, 0),
      () => binarizeAdaptive(gray, rw, rh, 0.90),
      () => binarizeAdaptive(gray, rw, rh, 0.80),
      () => binarizeOtsu(gray, -25),
      () => binarizeOtsu(gray, 25)
    ];
    for (const makeBin of passes) {
      const bin = makeBin();
      const text = tryDecodeBinary(bin, rw, rh);
      if (text) return text;
    }
    return null;
  }

  function QrDecode(imageData) {
    if (!imageData || !imageData.data || !imageData.width || !imageData.height) return null;
    const { data, width: w, height: h } = imageData;
    // Try full image first
    let result = decodeRegion(data, w, h, 0, 0, w, h);
    if (result) return result;
    // Try bottom-right quadrant & bottom half (SOP Relay Card layout!)
    const hw = Math.floor(w * 0.45);
    const hh = Math.floor(h * 0.55);
    result = decodeRegion(data, w, h, w - hw, h - hh, hw, hh);
    if (result) return result;
    const bh = Math.floor(h * 0.45);
    result = decodeRegion(data, w, h, 0, h - bh, w, bh);
    if (result) return result;
    return null;
  }

  root.QrDecode = QrDecode;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { QrDecode, decodeGrid, parsePayload };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
