#!/usr/bin/env node
/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Deterministic, zero-dependency procedural Dark Gothic texture & normal-map synthesizer.
 *
 * Outputs:
 *   public/assets/tilesets/gothic_stone_32.png    (256x128, 8x4 grid of 32x32 gothic tiles)
 *   public/assets/tilesets/gothic_stone_32_n.png  (256x128, tangent-space normal map)
 *   public/assets/sprites/particle_shard_gold.png (32x32)
 *   public/assets/sprites/particle_spark_cyan.png (24x24)
 *   public/assets/sprites/particle_ember.png      (16x16)
 *   public/assets/sprites/particle_rain.png       (16x48)
 *   public/assets/sprites/fog_gate.png            (64x192)
 *   public/assets/sprites/altar_brazier.png       (64x96)
 *   public/assets/sprites/relay_anchor.png        (64x96)
 *   public/assets/sprites/seraph_halo.png         (128x128)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const TILESET_DIR = path.join(ROOT, 'public', 'assets', 'tilesets');
const SPRITE_DIR = path.join(ROOT, 'public', 'assets', 'sprites');

fs.mkdirSync(TILESET_DIR, { recursive: true });
fs.mkdirSync(SPRITE_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Deterministic CRC32 & PNG RGBA8 Encoder (zero external dependencies)
// ---------------------------------------------------------------------------
const CRC32_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    const srcStart = y * stride;
    raw.set(rgba.subarray(srcStart, srcStart + stride), rowStart + 1);
  }

  const idatData = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idatData),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function writePng(filePath, width, height, rgba) {
  const png = encodePngRgba(width, height, rgba);
  fs.writeFileSync(filePath, png);
  return png.length;
}

// ---------------------------------------------------------------------------
// Deterministic Noise & Math Helpers
// ---------------------------------------------------------------------------
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2d(x, y, seed = 1337) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, seed = 1337) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const aa = hash2d(xi, yi, seed);
  const ba = hash2d(xi + 1, yi, seed);
  const ab = hash2d(xi, yi + 1, seed);
  const bb = hash2d(xi + 1, yi + 1, seed);
  return lerp(lerp(aa, ba, u), lerp(ab, bb, u), v);
}

function fbm(x, y, seed = 1337, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

function mixRgb(c1, c2, t) {
  const k = clamp(t, 0, 1);
  return [
    Math.round(lerp(c1[0], c2[0], k)),
    Math.round(lerp(c1[1], c2[1], k)),
    Math.round(lerp(c1[2], c2[2], k)),
  ];
}

function shadeRgb(rgb, factor) {
  return [
    clamp(Math.round(rgb[0] * factor), 0, 255),
    clamp(Math.round(rgb[1] * factor), 0, 255),
    clamp(Math.round(rgb[2] * factor), 0, 255),
  ];
}

// ---------------------------------------------------------------------------
// Pixel + Heightfield Surface
// ---------------------------------------------------------------------------
class Surface {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.rgba = new Uint8ClampedArray(width * height * 4);
    this.heightMap = new Float32Array(width * height);
    this.heightMap.fill(0.5);
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  setPixel(x, y, r, g, b, a = 255, h = null) {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (!this.inBounds(xi, yi)) return;
    const idx = (yi * this.width + xi) * 4;
    this.rgba[idx] = clamp(Math.round(r), 0, 255);
    this.rgba[idx + 1] = clamp(Math.round(g), 0, 255);
    this.rgba[idx + 2] = clamp(Math.round(b), 0, 255);
    this.rgba[idx + 3] = clamp(Math.round(a), 0, 255);
    if (h !== null) {
      this.heightMap[yi * this.width + xi] = clamp(h, 0, 1);
    }
  }

  blendPixel(x, y, r, g, b, a = 255, h = null) {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (!this.inBounds(xi, yi) || a <= 0) return;
    const idx = (yi * this.width + xi) * 4;
    const sa = clamp(a / 255, 0, 1);
    const da = this.rgba[idx + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 1e-5) return;
    this.rgba[idx] = clamp(Math.round((r * sa + this.rgba[idx] * da * (1 - sa)) / outA), 0, 255);
    this.rgba[idx + 1] = clamp(Math.round((g * sa + this.rgba[idx + 1] * da * (1 - sa)) / outA), 0, 255);
    this.rgba[idx + 2] = clamp(Math.round((b * sa + this.rgba[idx + 2] * da * (1 - sa)) / outA), 0, 255);
    this.rgba[idx + 3] = clamp(Math.round(outA * 255), 0, 255);
    if (h !== null) {
      const pIdx = yi * this.width + xi;
      this.heightMap[pIdx] = clamp(lerp(this.heightMap[pIdx], h, sa), 0, 1);
    }
  }

  addGlowPixel(x, y, r, g, b, intensity = 1) {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (!this.inBounds(xi, yi) || intensity <= 0) return;
    const idx = (yi * this.width + xi) * 4;
    const k = clamp(intensity, 0, 1);
    this.rgba[idx] = clamp(Math.round(this.rgba[idx] + r * k), 0, 255);
    this.rgba[idx + 1] = clamp(Math.round(this.rgba[idx + 1] + g * k), 0, 255);
    this.rgba[idx + 2] = clamp(Math.round(this.rgba[idx + 2] + b * k), 0, 255);
    this.rgba[idx + 3] = clamp(Math.round(Math.max(this.rgba[idx + 3], k * 255)), 0, 255);
  }

  fillRect(x, y, w, h, rgb, a = 255, heightVal = null) {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.blendPixel(x + dx, y + dy, rgb[0], rgb[1], rgb[2], a, heightVal);
      }
    }
  }

  drawLine(x0, y0, x1, y1, rgb, a = 255, thickness = 1, heightVal = null) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 1.5));
    const r = (thickness - 1) * 0.5;
    for (let i = 0; i <= steps; i += 1) {
      const px = x0 + (dx * i) / steps;
      const py = y0 + (dy * i) / steps;
      if (thickness <= 1.2) {
        this.blendPixel(px, py, rgb[0], rgb[1], rgb[2], a, heightVal);
      } else {
        const minX = Math.floor(px - r - 0.5);
        const maxX = Math.ceil(px + r + 0.5);
        const minY = Math.floor(py - r - 0.5);
        const maxY = Math.ceil(py + r + 0.5);
        for (let yy = minY; yy <= maxY; yy += 1) {
          for (let xx = minX; xx <= maxX; xx += 1) {
            const dist = Math.hypot(xx - px, yy - py);
            if (dist <= r + 0.65) {
              const edgeAlpha = dist <= r ? 1 : clamp(1 - (dist - r) / 0.65, 0, 1);
              this.blendPixel(xx, yy, rgb[0], rgb[1], rgb[2], a * edgeAlpha, heightVal);
            }
          }
        }
      }
    }
  }

  fillCircle(cx, cy, radius, rgb, a = 255, feather = 1.0, heightVal = null) {
    const minX = Math.floor(cx - radius - 1);
    const maxX = Math.ceil(cx + radius + 1);
    const minY = Math.floor(cy - radius - 1);
    const maxY = Math.ceil(cy + radius + 1);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= radius) {
          const k = feather > 0 ? smoothstep(radius, Math.max(0, radius - feather), d) : 1;
          this.blendPixel(x, y, rgb[0], rgb[1], rgb[2], a * k, heightVal);
        }
      }
    }
  }

  fillRadialGlow(cx, cy, radius, innerRgb, outerRgb, peakAlpha = 255, power = 1.6) {
    const minX = Math.floor(cx - radius);
    const maxX = Math.ceil(cx + radius);
    const minY = Math.floor(cy - radius);
    const maxY = Math.ceil(cy + radius);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const d = Math.hypot(x - cx, y - cy) / radius;
        if (d >= 1) continue;
        const falloff = Math.pow(1 - d, power);
        const rgb = mixRgb(outerRgb, innerRgb, Math.pow(1 - d, 0.8));
        this.blendPixel(x, y, rgb[0], rgb[1], rgb[2], peakAlpha * falloff);
      }
    }
  }

  fillPolygon(points, colorFn, heightVal = null) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [px, py] of points) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(this.height - 1, Math.ceil(maxY));
    const x0 = Math.max(0, Math.floor(minX));
    const x1 = Math.min(this.width - 1, Math.ceil(maxX));

    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        // Point-in-polygon ray cast
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
          const xi = points[i][0];
          const yi = points[i][1];
          const xj = points[j][0];
          const yj = points[j][1];
          const intersect =
            yi > y + 0.5 !== yj > y + 0.5 &&
            x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi + 1e-9) + xi;
          if (intersect) inside = !inside;
        }
        if (inside) {
          const res = colorFn(x, y);
          if (res) {
            this.blendPixel(x, y, res[0], res[1], res[2], res[3] ?? 255, res[4] ?? heightVal);
          }
        }
      }
    }
  }

  blitTile(tileSurf, tileCol, tileRow, tileSize = 32) {
    const ox = tileCol * tileSize;
    const oy = tileRow * tileSize;
    for (let y = 0; y < tileSize; y += 1) {
      for (let x = 0; x < tileSize; x += 1) {
        const sIdx = (y * tileSize + x) * 4;
        const dIdx = ((oy + y) * this.width + (ox + x)) * 4;
        this.rgba[dIdx] = tileSurf.rgba[sIdx];
        this.rgba[dIdx + 1] = tileSurf.rgba[sIdx + 1];
        this.rgba[dIdx + 2] = tileSurf.rgba[sIdx + 2];
        this.rgba[dIdx + 3] = tileSurf.rgba[sIdx + 3];
        this.heightMap[(oy + y) * this.width + (ox + x)] = tileSurf.heightMap[y * tileSize + x];
      }
    }
  }
}

/**
 * Generates a tile-clamped Sobel tangent-space normal map so tile borders never bleed into neighbors.
 */
function buildTilesetNormalMap(sheetSurf, cols, rows, tileSize = 32, strength = 2.6) {
  const normalRgba = new Uint8ClampedArray(sheetSurf.width * sheetSurf.height * 4);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const ox = col * tileSize;
      const oy = row * tileSize;
      const sampleH = (lx, ly) => {
        const cx = clamp(lx, 0, tileSize - 1);
        const cy = clamp(ly, 0, tileSize - 1);
        return sheetSurf.heightMap[(oy + cy) * sheetSurf.width + (ox + cx)];
      };

      for (let ly = 0; ly < tileSize; ly += 1) {
        for (let lx = 0; lx < tileSize; lx += 1) {
          const tl = sampleH(lx - 1, ly - 1);
          const t = sampleH(lx, ly - 1);
          const tr = sampleH(lx + 1, ly - 1);
          const l = sampleH(lx - 1, ly);
          const r = sampleH(lx + 1, ly);
          const bl = sampleH(lx - 1, ly + 1);
          const b = sampleH(lx, ly + 1);
          const br = sampleH(lx + 1, ly + 1);

          const gx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
          const gy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
          // Standard Phaser/WebGL tangent-space normal (Y-up/down compatible with top-left screen lighting)
          let nx = -gx;
          let ny = gy;
          let nz = 1.0;
          const invLen = 1 / Math.hypot(nx, ny, nz);
          nx *= invLen;
          ny *= invLen;
          nz *= invLen;

          const idx = ((oy + ly) * sheetSurf.width + (ox + lx)) * 4;
          const alpha = sheetSurf.rgba[idx + 3];
          if (alpha === 0) {
            normalRgba[idx] = 128;
            normalRgba[idx + 1] = 128;
            normalRgba[idx + 2] = 255;
            normalRgba[idx + 3] = 0;
          } else {
            normalRgba[idx] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
            normalRgba[idx + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
            normalRgba[idx + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
            normalRgba[idx + 3] = alpha;
          }
        }
      }
    }
  }
  return normalRgba;
}

// ---------------------------------------------------------------------------
// Palette Constants (Dark Medieval Gothic + Subtle Relic Brass & Telemetry Cyan)
// ---------------------------------------------------------------------------
const PAL = {
  obsidian: [13, 16, 22],
  mortar: [20, 23, 30],
  stoneShadow: [41, 46, 54],
  stoneMid: [66, 73, 82],
  stoneLight: [98, 106, 114],
  stoneWarm: [89, 86, 79],
  mossDark: [44, 62, 46],
  mossBright: [78, 104, 68],
  brickDark: [30, 32, 40],
  brickMid: [45, 48, 58],
  brickWarm: [58, 51, 52],
  ironDark: [28, 32, 39],
  ironMid: [58, 66, 76],
  ironHi: [112, 124, 138],
  rust: [98, 56, 38],
  brassDark: [94, 68, 28],
  brassMid: [158, 118, 48],
  brassBright: [224, 184, 96],
  goldGlow: [248, 218, 134],
  amberDeep: [164, 88, 24],
  amberBright: [246, 178, 64],
  crimsonDeep: [116, 24, 34],
  crimsonBright: [188, 46, 58],
  waterDark: [22, 34, 46],
  waterMid: [44, 68, 86],
  waterHighlight: [114, 152, 176],
  cyanDeep: [16, 78, 112],
  cyanMid: [56, 189, 248],
  cyanBright: [178, 238, 255],
  radDark: [36, 58, 42],
  radMid: [86, 146, 82],
  radGlow: [154, 226, 128],
};

// ---------------------------------------------------------------------------
// 32 Procedural Gothic Tiles (32x32 each, 8 cols x 4 rows)
// ---------------------------------------------------------------------------
function drawAshlarBlock(surf, x, y, w, h, seed, baseMid = PAL.stoneMid, baseShadow = PAL.stoneShadow, baseLight = PAL.stoneLight) {
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const px = x + dx;
      const py = y + dy;
      const n = fbm(px * 0.28, py * 0.28, seed, 3);
      const grain = (hash2d(px, py, seed + 51) - 0.5) * 0.14;
      const topBevel = dy === 0 ? 0.22 : dy === 1 ? 0.1 : 0;
      const leftBevel = dx === 0 ? 0.12 : 0;
      const bottomShade = dy === h - 1 ? -0.26 : dy === h - 2 ? -0.1 : 0;
      const rightShade = dx === w - 1 ? -0.16 : 0;
      const bevel = topBevel + leftBevel + bottomShade + rightShade;

      let rgb = mixRgb(baseShadow, baseMid, clamp(n + 0.15 + grain, 0, 1));
      if (bevel > 0) {
        rgb = mixRgb(rgb, baseLight, clamp(bevel * 1.9, 0, 1));
      } else if (bevel < 0) {
        rgb = mixRgb(rgb, PAL.obsidian, clamp(-bevel * 1.8, 0, 1));
      }
      // Subtle vertical rainwater stain
      const streak = smoothstep(0.62, 0.88, valueNoise(px * 0.45, py * 0.08, seed + 201));
      rgb = mixRgb(rgb, PAL.stoneWarm, streak * 0.16);

      const height = clamp(0.62 + n * 0.22 + bevel * 0.45 + grain * 0.3, 0.15, 0.98);
      surf.setPixel(px, py, rgb[0], rgb[1], rgb[2], 255, height);
    }
  }
}

function addCrack(surf, startX, startY, steps, dxBias, seed, darkRgb = PAL.obsidian) {
  let cx = startX;
  let cy = startY;
  for (let i = 0; i < steps; i += 1) {
    surf.blendPixel(cx, cy, darkRgb[0], darkRgb[1], darkRgb[2], 215, 0.12);
    surf.blendPixel(cx + 1, cy, PAL.stoneLight[0], PAL.stoneLight[1], PAL.stoneLight[2], 65, 0.68);
    cx += dxBias + (hash2d(i, seed, 991) > 0.5 ? 1 : -1) * 0.65;
    cy += 0.8 + hash2d(seed, i, 773) * 0.5;
  }
}

function makeTile(gid) {
  const s = new Surface(32, 32);

  switch (gid) {
    // 1: Solid weathered ashlar stone
    case 1: {
      s.fillRect(0, 0, 32, 32, PAL.mortar, 255, 0.12);
      drawAshlarBlock(s, 1, 1, 18, 14, 101);
      drawAshlarBlock(s, 20, 1, 11, 14, 102);
      drawAshlarBlock(s, 1, 16, 10, 15, 103);
      drawAshlarBlock(s, 12, 16, 19, 15, 104);
      addCrack(s, 9, 4, 8, 0.2, 105);
      break;
    }

    // 2: Stone top ledge w/ moss & chiselled bevel
    case 2: {
      s.fillRect(0, 0, 32, 32, PAL.mortar, 255, 0.12);
      // Coping slab across top 10px
      drawAshlarBlock(s, 0, 2, 15, 9, 201, PAL.stoneLight, PAL.stoneMid, [132, 140, 146]);
      drawAshlarBlock(s, 16, 2, 16, 9, 202, PAL.stoneLight, PAL.stoneMid, [132, 140, 146]);
      // Deep shadow groove under overhanging lip
      s.fillRect(0, 11, 32, 2, PAL.obsidian, 230, 0.08);
      // Lower ashlar blocks
      drawAshlarBlock(s, 1, 13, 11, 18, 203);
      drawAshlarBlock(s, 13, 13, 18, 18, 204);
      // Organic gothic moss tufts draping over top ledge
      for (let x = 0; x < 32; x += 1) {
        const mossDepth = Math.floor(2 + fbm(x * 0.35, 1.2, 209, 3) * 7.5);
        for (let y = 0; y < mossDepth; y += 1) {
          const n = fbm(x * 0.4, y * 0.4, 211, 2);
          if (y < 2 || n > 0.36) {
            const c = mixRgb(PAL.mossDark, PAL.mossBright, smoothstep(0.25, 0.85, n - y * 0.06));
            s.blendPixel(x, y, c[0], c[1], c[2], y === mossDepth - 1 ? 185 : 245, 0.86 - y * 0.04);
          }
        }
      }
      break;
    }

    // 3: Dark brick wall backdrop
    case 3: {
      s.fillRect(0, 0, 32, 32, [15, 17, 23], 255, 0.18);
      for (let row = 0; row < 4; row += 1) {
        const y = row * 8;
        const offset = (row % 2) * 8;
        for (let col = -1; col < 3; col += 1) {
          const bx = col * 16 + offset;
          const x0 = Math.max(0, bx + 1);
          const x1 = Math.min(32, bx + 15);
          if (x1 <= x0) continue;
          const warmShift = hash2d(col + 10, row + 10, 303) > 0.72;
          const mid = warmShift ? PAL.brickWarm : PAL.brickMid;
          drawAshlarBlock(s, x0, y + 1, x1 - x0, 6, 300 + row * 17 + col, mid, PAL.brickDark, PAL.stoneShadow);
        }
      }
      break;
    }

    // 4: Gothic pointed arch stone (transparent center arch cutout for foreground/midground framing)
    case 4: {
      for (let y = 0; y < 32; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          const nx = (x - 15.5) / 15.5; // -1..1
          // Pointed gothic lancet arch profile
          const archCurveY = 3 + Math.pow(Math.abs(nx), 1.45) * 24;
          const inSolid = y < archCurveY || Math.abs(nx) > 0.84;
          if (!inSolid) continue;
          const distEdge = Math.min(archCurveY - y, (Math.abs(nx) - 0.84) * 16);
          const isRim = y >= archCurveY - 3.6 || Math.abs(nx) <= 0.92;
          const n = fbm(x * 0.3, y * 0.3, 404, 3);
          let rgb = mixRgb(PAL.stoneShadow, PAL.stoneMid, n);
          let h = 0.65 + n * 0.18;
          if (isRim && distEdge < 3.5) {
            rgb = mixRgb(rgb, PAL.stoneLight, 0.45);
            h = 0.88;
          }
          // Voussoir stone joints radiating along arch
          const angle = Math.atan2(y - 28, x - 15.5);
          const joint = Math.abs(((angle * 7.5) % 1 + 1) % 1 - 0.5) < 0.045;
          if (joint) {
            rgb = mixRgb(rgb, PAL.obsidian, 0.75);
            h = 0.2;
          }
          s.setPixel(x, y, rgb[0], rgb[1], rgb[2], 255, h);
        }
      }
      // Subtle keystone accent at apex
      s.fillRect(14, 1, 4, 6, PAL.stoneLight, 150, 0.92);
      break;
    }

    // 5: Iron grate / one-way catwalk platform (top 11px solid-looking riveted deck + gothic brackets)
    case 5: {
      // Top steel flange
      for (let y = 0; y < 9; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          const n = fbm(x * 0.45, y * 0.45, 505, 2);
          const isTopBar = y <= 2;
          const isBottomBar = y >= 7;
          const isSlot = !isTopBar && !isBottomBar && x % 4 >= 2;
          if (isSlot) {
            s.setPixel(x, y, PAL.obsidian[0], PAL.obsidian[1], PAL.obsidian[2], 140, 0.1);
            continue;
          }
          let rgb = mixRgb(PAL.ironDark, PAL.ironMid, n * 0.8 + (isTopBar ? 0.35 : 0));
          if (y === 0) rgb = mixRgb(rgb, PAL.ironHi, 0.6);
          if (y === 8) rgb = mixRgb(rgb, PAL.obsidian, 0.55);
          // Subtle rust patina
          if (n > 0.66) rgb = mixRgb(rgb, PAL.rust, 0.42);
          const h = isTopBar ? 0.92 : isBottomBar ? 0.78 : 0.66;
          s.setPixel(x, y, rgb[0], rgb[1], rgb[2], 255, h);
        }
      }
      // Rivets along top bar
      for (const rx of [3, 11, 19, 27]) {
        s.setPixel(rx, 1, PAL.brassMid[0], PAL.brassMid[1], PAL.brassMid[2], 255, 0.98);
      }
      // Ornate underside gothic support trusses
      s.drawLine(2, 9, 8, 16, PAL.ironDark, 240, 2, 0.55);
      s.drawLine(29, 9, 23, 16, PAL.ironDark, 240, 2, 0.55);
      s.drawLine(15, 9, 15, 14, PAL.ironMid, 220, 2, 0.6);
      break;
    }

    // 6: Stained glass lancet window (amber/gold glowing gothic lead tracery)
    case 6: {
      // Stone outer jambs on left & right 4px
      drawAshlarBlock(s, 0, 0, 4, 32, 601);
      drawAshlarBlock(s, 28, 0, 4, 32, 602);
      // Glowing stained glass panes
      for (let y = 0; y < 32; y += 1) {
        for (let x = 4; x < 28; x += 1) {
          const cx = (x - 15.5) / 12;
          const cy = (y - 15.5) / 16;
          const radial = Math.hypot(cx, cy * 0.75);
          const n = fbm(x * 0.3, y * 0.3, 606, 3);
          // Diamond leaded quarry lattice
          const d1 = Math.abs(((x + y) % 8) - 4);
          const d2 = Math.abs(((x - y + 64) % 8) - 4);
          const isLead = d1 === 0 || d2 === 0 || x === 15 || x === 16 || y === 15;
          if (isLead) {
            s.setPixel(x, y, 22, 20, 24, 255, 0.78);
            continue;
          }
          // Warm amber/gold center with crimson border jewels
          const isBorderPane = x < 8 || x > 23;
          let glassRgb;
          if (isBorderPane) {
            glassRgb = mixRgb(PAL.crimsonDeep, PAL.crimsonBright, clamp(0.8 - radial * 0.5 + n * 0.4, 0, 1));
          } else {
            glassRgb = mixRgb(PAL.amberDeep, PAL.goldGlow, clamp(1.05 - radial * 0.65 + n * 0.25, 0, 1));
          }
          s.setPixel(x, y, glassRgb[0], glassRgb[1], glassRgb[2], 255, 0.35 + n * 0.12);
        }
      }
      break;
    }

    // 7: Cracked stone pillar shaft (cylindrical heightfield for dramatic 2.5D lighting!)
    case 7: {
      for (let y = 0; y < 32; y += 1) {
        for (let x = 4; x < 28; x += 1) {
          const u = (x - 15.5) / 12; // -1..1
          const cyl = Math.sqrt(Math.max(0, 1 - u * u));
          // 4 vertical gothic flutes
          const flute = Math.sin(u * Math.PI * 4) * 0.08;
          const n = fbm(x * 0.32, y * 0.24, 707, 3);
          const shade = clamp(0.38 + cyl * 0.58 + flute + (n - 0.5) * 0.2, 0.18, 1.05);
          let rgb = shadeRgb(PAL.stoneMid, shade * 1.28);
          // Horizontal masonry seam at y=16
          if (y === 16) rgb = mixRgb(rgb, PAL.obsidian, 0.72);
          const h = clamp(0.25 + cyl * 0.68 + flute * 0.6, 0.1, 0.98);
          s.setPixel(x, y, rgb[0], rgb[1], rgb[2], 255, h);
        }
      }
      addCrack(s, 11, 5, 16, 0.35, 709);
      addCrack(s, 20, 18, 11, -0.3, 711);
      break;
    }

    // 8: Brass floor conduit rail (glowable for Auriel P2!)
    case 8: {
      drawAshlarBlock(s, 0, 0, 32, 32, 801);
      // Recessed channel trench across top/middle of floor slab
      s.fillRect(0, 3, 32, 9, PAL.obsidian, 255, 0.14);
      // Twin tarnished brass conductor rails + riveted cross-ties
      for (let x = 0; x < 32; x += 1) {
        const n = fbm(x * 0.35, 4, 804, 2);
        const railC = mixRgb(PAL.brassDark, PAL.brassBright, 0.45 + n * 0.45);
        s.setPixel(x, 4, railC[0], railC[1], railC[2], 255, 0.88);
        s.setPixel(x, 5, PAL.brassDark[0], PAL.brassDark[1], PAL.brassDark[2], 255, 0.76);
        // Subtle dormant rune glow line in center groove
        const pulse = 0.3 + 0.25 * Math.sin(x * 0.4);
        const grooveC = mixRgb(PAL.brassDark, PAL.amberBright, pulse);
        s.setPixel(x, 7, grooveC[0], grooveC[1], grooveC[2], 255, 0.22);
        s.setPixel(x, 9, railC[0], railC[1], railC[2], 255, 0.88);
        s.setPixel(x, 10, PAL.brassDark[0], PAL.brassDark[1], PAL.brassDark[2], 255, 0.76);
      }
      // Cross insulator clamps
      for (const cx of [4, 15, 26]) {
        s.fillRect(cx, 2, 3, 11, PAL.ironMid, 255, 0.94);
        s.setPixel(cx + 1, 7, PAL.brassBright[0], PAL.brassBright[1], PAL.brassBright[2], 255, 0.98);
      }
      break;
    }

    // 9: Puddle water surface (electrifiable for SkyAlert!)
    case 9: {
      for (let y = 18; y < 32; y += 1) {
        const depthT = (y - 18) / 14;
        for (let x = 0; x < 32; x += 1) {
          const wave = Math.sin(x * 0.55 + y * 0.3) * 0.5 + 0.5;
          const n = fbm(x * 0.35, y * 0.45, 909, 3);
          let rgb = mixRgb(PAL.waterMid, PAL.waterDark, depthT * 0.85);
          if (y === 18 || y === 19) {
            rgb = mixRgb(rgb, PAL.waterHighlight, 0.45 + wave * 0.4);
          } else if (wave > 0.74 && n > 0.45) {
            rgb = mixRgb(rgb, PAL.waterHighlight, 0.38);
          }
          const alpha = y === 18 ? 175 : 225;
          s.setPixel(x, y, rgb[0], rgb[1], rgb[2], alpha, 0.48 + wave * 0.08);
        }
      }
      break;
    }

    // 10: Iron ladder rung (vertical twin rails + riveted rungs)
    case 10: {
      for (let y = 0; y < 32; y += 1) {
        // Left & right rails
        for (const railX of [5, 24]) {
          s.setPixel(railX, y, PAL.ironDark[0], PAL.ironDark[1], PAL.ironDark[2], 255, 0.65);
          s.setPixel(railX + 1, y, PAL.ironMid[0], PAL.ironMid[1], PAL.ironMid[2], 255, 0.88);
          s.setPixel(railX + 2, y, PAL.ironDark[0], PAL.ironDark[1], PAL.ironDark[2], 255, 0.55);
        }
      }
      // 4 forged rungs
      for (const ry of [3, 11, 19, 27]) {
        for (let x = 6; x <= 25; x += 1) {
          const n = hash2d(x, ry, 1010);
          const hi = mixRgb(PAL.ironMid, PAL.ironHi, 0.35 + n * 0.35);
          const lo = mixRgb(PAL.ironDark, PAL.rust, n * 0.25);
          s.setPixel(x, ry, hi[0], hi[1], hi[2], 255, 0.92);
          s.setPixel(x, ry + 1, lo[0], lo[1], lo[2], 255, 0.65);
        }
      }
      break;
    }

    // 11: Weathered stone slab wall (tall vertical slabs)
    case 11: {
      s.fillRect(0, 0, 32, 32, PAL.mortar, 255, 0.14);
      drawAshlarBlock(s, 1, 1, 14, 30, 1101, PAL.stoneWarm, PAL.stoneShadow, PAL.stoneLight);
      drawAshlarBlock(s, 16, 1, 15, 19, 1102, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);
      drawAshlarBlock(s, 16, 21, 15, 10, 1103, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);
      // Carved liturgical groove
      s.drawLine(7, 4, 7, 27, PAL.obsidian, 175, 1, 0.25);
      s.drawLine(8, 4, 8, 27, PAL.stoneLight, 95, 1, 0.72);
      break;
    }

    // 12: Cathedral altar plinth (carved marble/stone with gold filigree & crimson runner)
    case 12: {
      drawAshlarBlock(s, 0, 0, 32, 7, 1201, PAL.stoneLight, PAL.stoneMid, [146, 142, 132]);
      drawAshlarBlock(s, 2, 7, 28, 20, 1202, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);
      drawAshlarBlock(s, 0, 27, 32, 5, 1203, PAL.stoneShadow, PAL.obsidian, PAL.stoneMid);
      // Gold trim molding
      s.fillRect(0, 6, 32, 2, PAL.brassMid, 255, 0.92);
      s.fillRect(0, 6, 32, 1, PAL.brassBright, 200, 0.96);
      // Crimson liturgical cloth draped down center
      for (let y = 7; y < 25; y += 1) {
        for (let x = 11; x < 21; x += 1) {
          const fold = Math.sin((x - 11) * 1.1) * 0.18;
          const c = shadeRgb(PAL.crimsonDeep, 1.0 + fold + (y < 10 ? 0.2 : 0));
          s.setPixel(x, y, c[0], c[1], c[2], 255, 0.75 + fold * 0.25);
        }
      }
      // Gold cross embroidery on cloth
      s.fillRect(15, 10, 2, 10, PAL.brassBright, 255, 0.92);
      s.fillRect(13, 13, 6, 2, PAL.brassBright, 255, 0.92);
      break;
    }

    // 13: Sealed iron portcullis gate (heavy crossed wrought-iron lattice + spikes)
    case 13: {
      // Heavy horizontal crossbeams
      for (const y of [2, 15, 26]) {
        s.fillRect(0, y, 32, 4, PAL.ironDark, 255, 0.72);
        s.fillRect(0, y, 32, 1, PAL.ironHi, 210, 0.94);
      }
      // Vertical spears
      for (const x of [3, 11, 19, 27]) {
        s.fillRect(x, 0, 3, 32, PAL.ironMid, 255, 0.85);
        s.fillRect(x, 0, 1, 32, PAL.ironHi, 220, 0.94);
        s.fillRect(x + 2, 0, 1, 32, PAL.obsidian, 220, 0.45);
        // Bottom portcullis spike tip
        s.setPixel(x + 1, 31, PAL.ironHi[0], PAL.ironHi[1], PAL.ironHi[2], 255, 0.96);
        // Brass lock studs at intersections
        s.setPixel(x + 1, 3, PAL.brassMid[0], PAL.brassMid[1], PAL.brassMid[2], 255, 0.98);
        s.setPixel(x + 1, 16, PAL.brassMid[0], PAL.brassMid[1], PAL.brassMid[2], 255, 0.98);
      }
      break;
    }

    // 14: Cursed radiation grate (leaden steel frame + eerie verdigris-green backlit vent)
    case 14: {
      // Backlit cursed glow cavity
      for (let y = 0; y < 32; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          const d = Math.hypot((x - 15.5) / 16, (y - 15.5) / 16);
          const n = fbm(x * 0.35, y * 0.35, 1414, 3);
          const glow = mixRgb(PAL.radDark, PAL.radGlow, clamp(0.85 - d * 0.6 + (n - 0.5) * 0.35, 0, 1));
          s.setPixel(x, y, glow[0], glow[1], glow[2], 255, 0.22);
        }
      }
      // Heavy leaden steel outer frame & grate slats
      s.fillRect(0, 0, 32, 4, PAL.ironDark, 255, 0.9);
      s.fillRect(0, 28, 32, 4, PAL.ironDark, 255, 0.9);
      s.fillRect(0, 0, 4, 32, PAL.ironDark, 255, 0.9);
      s.fillRect(28, 0, 4, 32, PAL.ironDark, 255, 0.9);
      for (const sx of [8, 14, 20, 25]) {
        s.fillRect(sx, 3, 2, 26, PAL.ironMid, 255, 0.82);
      }
      s.fillRect(3, 15, 26, 2, PAL.ironMid, 255, 0.86);
      // Hazard lead-brass corner rivets
      for (const [rx, ry] of [
        [2, 2],
        [29, 2],
        [2, 29],
        [29, 29],
      ]) {
        s.setPixel(rx, ry, PAL.radMid[0], PAL.radMid[1], PAL.radMid[2], 255, 0.98);
      }
      break;
    }

    // 15: Lift cage steel frame (industrial gothic elevator deck & scissor lattice)
    case 15: {
      // Heavy floor beam (top 6px) + bottom beam
      s.fillRect(0, 0, 32, 5, PAL.ironMid, 255, 0.92);
      s.fillRect(0, 0, 32, 1, PAL.brassBright, 210, 0.98);
      s.fillRect(0, 4, 32, 2, PAL.obsidian, 240, 0.3);
      // Diagonal gothic scissor lattice
      s.drawLine(2, 6, 15, 28, PAL.ironMid, 240, 2, 0.78);
      s.drawLine(15, 6, 2, 28, PAL.ironDark, 240, 2, 0.68);
      s.drawLine(16, 6, 29, 28, PAL.ironMid, 240, 2, 0.78);
      s.drawLine(29, 6, 16, 28, PAL.ironDark, 240, 2, 0.68);
      // Side steel stanchions
      s.fillRect(0, 0, 3, 32, PAL.ironDark, 255, 0.86);
      s.fillRect(29, 0, 3, 32, PAL.ironDark, 255, 0.86);
      s.fillRect(0, 28, 32, 4, PAL.ironDark, 255, 0.84);
      break;
    }

    // 16: Torch / brazier wall bracket (forged iron wall mount + glowing ember cup)
    case 16: {
      // Back wall mount plate
      s.fillRect(13, 14, 6, 15, PAL.ironDark, 255, 0.72);
      s.fillRect(14, 15, 4, 13, PAL.ironMid, 255, 0.82);
      // Curved bracket arms
      s.drawLine(16, 26, 10, 14, PAL.ironMid, 255, 2, 0.85);
      s.drawLine(16, 26, 22, 14, PAL.ironMid, 255, 2, 0.85);
      // Iron brazier cup
      s.fillRect(9, 11, 14, 5, PAL.ironDark, 255, 0.88);
      s.fillRect(10, 11, 12, 2, PAL.brassMid, 255, 0.95);
      // Warm flame & embers inside cup
      s.fillRadialGlow(16, 8, 9, PAL.goldGlow, PAL.amberDeep, 235, 1.5);
      s.fillCircle(16, 10, 4, PAL.amberBright, 245, 1.5, 0.9);
      s.fillCircle(16, 8, 2.2, [255, 246, 204], 255, 0.8, 0.96);
      break;
    }

    // 17: Cracked solid ashlar stone variant
    case 17: {
      s.fillRect(0, 0, 32, 32, PAL.mortar, 255, 0.12);
      drawAshlarBlock(s, 1, 1, 12, 15, 1701);
      drawAshlarBlock(s, 14, 1, 17, 15, 1702);
      drawAshlarBlock(s, 1, 17, 20, 14, 1703);
      drawAshlarBlock(s, 22, 17, 9, 14, 1704);
      addCrack(s, 6, 2, 16, 0.45, 1705);
      addCrack(s, 22, 7, 14, -0.35, 1706);
      break;
    }

    // 18: Stone top ledge left end-cap with moss
    case 18: {
      const base = makeTile(2);
      for (let y = 0; y < 32; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          if (x < 2 && y < 2) continue; // chamfered left corner
          const idx = (y * 32 + x) * 4;
          let r = base.rgba[idx];
          let g = base.rgba[idx + 1];
          let b = base.rgba[idx + 2];
          let h = base.heightMap[y * 32 + x];
          if (x === 0 || x === 1) {
            r = clamp(r + 22, 0, 255);
            g = clamp(g + 22, 0, 255);
            b = clamp(b + 20, 0, 255);
            h = clamp(h + 0.14, 0, 1);
          }
          s.setPixel(x, y, r, g, b, base.rgba[idx + 3], h);
        }
      }
      break;
    }

    // 19: Stone top ledge right end-cap with moss
    case 19: {
      const base = makeTile(2);
      for (let y = 0; y < 32; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          if (x > 29 && y < 2) continue; // chamfered right corner
          const idx = (y * 32 + x) * 4;
          let r = base.rgba[idx];
          let g = base.rgba[idx + 1];
          let b = base.rgba[idx + 2];
          let h = base.heightMap[y * 32 + x];
          if (x === 30 || x === 31) {
            r = Math.round(r * 0.72);
            g = Math.round(g * 0.72);
            b = Math.round(b * 0.76);
            h = clamp(h - 0.18, 0, 1);
          }
          s.setPixel(x, y, r, g, b, base.rgba[idx + 3], h);
        }
      }
      break;
    }

    // 20: Recessed gothic wall panel backdrop
    case 20: {
      drawAshlarBlock(s, 0, 0, 32, 32, 2001, PAL.brickMid, PAL.brickDark, PAL.stoneShadow);
      s.fillRect(5, 4, 22, 24, PAL.obsidian, 165, 0.22);
      drawAshlarBlock(s, 7, 6, 18, 20, 2002, PAL.brickDark, [18, 20, 27], PAL.brickMid);
      // Subtle pointed gothic relief inside panel
      s.drawLine(16, 8, 10, 17, PAL.stoneShadow, 210, 1, 0.65);
      s.drawLine(16, 8, 22, 17, PAL.stoneShadow, 210, 1, 0.65);
      break;
    }

    // 21: Stained glass pointed lancet crown / rose top
    case 21: {
      drawAshlarBlock(s, 0, 0, 32, 32, 2101);
      for (let y = 4; y < 32; y += 1) {
        for (let x = 4; x < 28; x += 1) {
          const nx = (x - 15.5) / 11.5;
          const archY = 5 + Math.pow(Math.abs(nx), 1.45) * 20;
          if (y < archY) continue;
          const distRose = Math.hypot(x - 15.5, y - 19);
          const isLead = Math.abs(distRose - 6.5) < 0.8 || x === 15 || x === 16;
          if (isLead) {
            s.setPixel(x, y, 22, 20, 26, 255, 0.8);
          } else {
            const c =
              distRose < 6.5
                ? mixRgb(PAL.goldGlow, PAL.amberBright, distRose / 6.5)
                : mixRgb(PAL.amberDeep, PAL.crimsonBright, clamp((y - archY) / 20, 0, 1));
            s.setPixel(x, y, c[0], c[1], c[2], 255, 0.36);
          }
        }
      }
      break;
    }

    // 22: Cathedral stone pillar plinth base
    case 22: {
      const shaft = makeTile(7);
      for (let y = 0; y < 18; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          const idx = (y * 32 + x) * 4;
          s.setPixel(x, y, shaft.rgba[idx], shaft.rgba[idx + 1], shaft.rgba[idx + 2], shaft.rgba[idx + 3], shaft.heightMap[y * 32 + x]);
        }
      }
      drawAshlarBlock(s, 2, 18, 28, 6, 2201, PAL.stoneLight, PAL.stoneMid, [132, 138, 144]);
      drawAshlarBlock(s, 0, 24, 32, 8, 2202, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);
      break;
    }

    // 23: Cathedral stone pillar carved capital
    case 23: {
      const shaft = makeTile(7);
      for (let y = 14; y < 32; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          const idx = (y * 32 + x) * 4;
          s.setPixel(x, y, shaft.rgba[idx], shaft.rgba[idx + 1], shaft.rgba[idx + 2], shaft.rgba[idx + 3], shaft.heightMap[y * 32 + x]);
        }
      }
      drawAshlarBlock(s, 0, 0, 32, 7, 2301, PAL.stoneLight, PAL.stoneMid, [138, 144, 150]);
      drawAshlarBlock(s, 2, 7, 28, 7, 2302, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);
      // Gold relief band
      s.fillRect(3, 12, 26, 2, PAL.brassMid, 220, 0.9);
      break;
    }

    // 24: Energized brass conduit rail (Auriel Phase 2 active glowing surge state)
    case 24: {
      const base = makeTile(8);
      s.rgba.set(base.rgba);
      s.heightMap.set(base.heightMap);
      for (let y = 3; y <= 11; y += 1) {
        const dist = Math.abs(y - 7);
        for (let x = 0; x < 32; x += 1) {
          const flicker = 0.78 + 0.22 * Math.sin(x * 0.7);
          const k = clamp((1 - dist / 4.5) * flicker, 0, 1);
          const glowC = dist < 1.5 ? PAL.goldGlow : PAL.cyanMid;
          s.addGlowPixel(x, y, glowC[0], glowC[1], glowC[2], k * 0.92);
        }
      }
      break;
    }

    // 25: Electrified puddle water surface (SkyAlert gaze/pruning state)
    case 25: {
      const base = makeTile(9);
      s.rgba.set(base.rgba);
      s.heightMap.set(base.heightMap);
      // Cyan electrical arcs crackling across puddle surface
      s.drawLine(1, 21, 9, 18, PAL.cyanBright, 240, 1.4, 0.95);
      s.drawLine(9, 18, 16, 23, PAL.cyanMid, 235, 1.4, 0.9);
      s.drawLine(16, 23, 24, 19, PAL.cyanBright, 240, 1.4, 0.95);
      s.drawLine(24, 19, 30, 22, PAL.cyanMid, 220, 1.2, 0.9);
      s.fillRadialGlow(16, 20, 12, PAL.cyanBright, PAL.cyanDeep, 145, 1.8);
      break;
    }

    // 26: Hanging iron chain vertical link
    case 26: {
      for (let link = 0; link < 4; link += 1) {
        const cy = link * 8 + 4;
        if (link % 2 === 0) {
          // Broad front oval link
          s.fillRect(13, cy - 3, 6, 7, PAL.ironDark, 255, 0.75);
          s.fillRect(14, cy - 2, 4, 5, [0, 0, 0], 0);
          // Clear inner hole cleanly
          for (let yy = cy - 1; yy <= cy + 1; yy += 1) {
            for (let xx = 15; xx <= 16; xx += 1) {
              s.setPixel(xx, yy, 0, 0, 0, 0, 0.5);
            }
          }
          s.setPixel(13, cy - 2, PAL.ironHi[0], PAL.ironHi[1], PAL.ironHi[2], 255, 0.95);
          s.setPixel(13, cy - 1, PAL.ironMid[0], PAL.ironMid[1], PAL.ironMid[2], 255, 0.88);
        } else {
          // Narrow edge-on connecting link
          s.fillRect(15, cy - 3, 2, 7, PAL.ironMid, 255, 0.9);
          s.setPixel(15, cy - 2, PAL.ironHi[0], PAL.ironHi[1], PAL.ironHi[2], 255, 0.96);
        }
      }
      break;
    }

    // 27: Wet flagstone floor slab
    case 27: {
      drawAshlarBlock(s, 0, 0, 32, 32, 2701, [54, 62, 74], [32, 38, 48], [108, 124, 142]);
      // Specular wet sheen band across top
      for (let x = 0; x < 32; x += 1) {
        const sheen = smoothstep(0.35, 0.85, fbm(x * 0.25, 0.5, 2710, 2));
        s.addGlowPixel(x, 1, PAL.waterHighlight[0], PAL.waterHighlight[1], PAL.waterHighlight[2], sheen * 0.55);
        s.addGlowPixel(x, 2, PAL.waterMid[0], PAL.waterMid[1], PAL.waterMid[2], sheen * 0.4);
      }
      break;
    }

    // 28: Gothic spire parapet / battlement crest
    case 28: {
      drawAshlarBlock(s, 0, 16, 32, 16, 2801);
      // Crenellations
      drawAshlarBlock(s, 1, 4, 9, 13, 2802, PAL.stoneLight, PAL.stoneMid, [132, 138, 144]);
      drawAshlarBlock(s, 22, 4, 9, 13, 2803, PAL.stoneLight, PAL.stoneMid, [132, 138, 144]);
      // Pointed finial tips
      s.fillRect(3, 1, 5, 3, PAL.stoneLight, 255, 0.88);
      s.fillRect(24, 1, 5, 3, PAL.stoneLight, 255, 0.88);
      break;
    }

    // 29: Cathedral vaulted rib stone ceiling
    case 29: {
      drawAshlarBlock(s, 0, 0, 32, 24, 2901, PAL.stoneShadow, PAL.obsidian, PAL.stoneMid);
      drawAshlarBlock(s, 0, 24, 32, 8, 2902, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);
      s.drawLine(0, 24, 16, 31, PAL.stoneLight, 220, 2, 0.9);
      s.drawLine(31, 24, 16, 31, PAL.stoneLight, 220, 2, 0.9);
      break;
    }

    // 30: Iron cloister bars backdrop
    case 30: {
      for (const x of [4, 12, 20, 28]) {
        s.fillRect(x, 0, 2, 32, PAL.ironDark, 235, 0.72);
        s.fillRect(x, 0, 1, 32, PAL.ironMid, 220, 0.85);
      }
      s.fillRect(0, 15, 32, 2, PAL.ironDark, 245, 0.78);
      break;
    }

    // 31: Industrial brass vent grating (hidden-tech cathedral wall detail)
    case 31: {
      drawAshlarBlock(s, 0, 0, 32, 32, 3101, PAL.brickMid, PAL.brickDark, PAL.stoneShadow);
      s.fillRect(4, 4, 24, 24, PAL.obsidian, 255, 0.15);
      s.fillRect(4, 4, 24, 2, PAL.brassDark, 255, 0.85);
      s.fillRect(4, 26, 24, 2, PAL.brassDark, 255, 0.85);
      s.fillRect(4, 4, 2, 24, PAL.brassDark, 255, 0.85);
      s.fillRect(26, 4, 2, 24, PAL.brassDark, 255, 0.85);
      for (let ly = 8; ly <= 23; ly += 3) {
        s.fillRect(6, ly, 20, 2, PAL.brassMid, 255, 0.75);
        s.fillRect(6, ly, 20, 1, PAL.brassBright, 180, 0.88);
      }
      break;
    }

    // 32: Engraved liturgical floor rune seal
    case 32: {
      drawAshlarBlock(s, 0, 0, 32, 32, 3201);
      // Concentric astrolabe brass inlay etched into stone
      for (let y = 0; y < 32; y += 1) {
        for (let x = 0; x < 32; x += 1) {
          const d = Math.hypot(x - 15.5, y - 15.5);
          if (Math.abs(d - 11) < 1.1 || Math.abs(d - 5.5) < 0.9) {
            s.blendPixel(x, y, PAL.brassBright[0], PAL.brassBright[1], PAL.brassBright[2], 220, 0.84);
          }
        }
      }
      s.drawLine(15, 3, 15, 28, PAL.brassMid, 195, 1, 0.82);
      s.drawLine(3, 15, 28, 15, PAL.brassMid, 195, 1, 0.82);
      s.fillCircle(15.5, 15.5, 2.2, PAL.goldGlow, 235, 0.8, 0.92);
      break;
    }

    default:
      break;
  }
  return s;
}

function generateTileset() {
  const cols = 8;
  const rows = 4;
  const tileSize = 32;
  const sheet = new Surface(cols * tileSize, rows * tileSize);

  for (let i = 0; i < cols * rows; i += 1) {
    const gid = i + 1;
    const tile = makeTile(gid);
    sheet.blitTile(tile, i % cols, Math.floor(i / cols), tileSize);
  }

  const diffusePath = path.join(TILESET_DIR, 'gothic_stone_32.png');
  const normalPath = path.join(TILESET_DIR, 'gothic_stone_32_n.png');
  const diffuseBytes = writePng(diffusePath, sheet.width, sheet.height, sheet.rgba);
  const normalRgba = buildTilesetNormalMap(sheet, cols, rows, tileSize, 2.8);
  const normalBytes = writePng(normalPath, sheet.width, sheet.height, normalRgba);

  return [
    { file: diffusePath, bytes: diffuseBytes, w: sheet.width, h: sheet.height },
    { file: normalPath, bytes: normalBytes, w: sheet.width, h: sheet.height },
  ];
}

// ---------------------------------------------------------------------------
// 8 Procedural Gothic Sprites & Decals
// ---------------------------------------------------------------------------
function makeParticleShardGold() {
  const s = new Surface(32, 32);
  // Subtle radiant halo behind shard
  s.fillRadialGlow(16, 16, 14, PAL.goldGlow, PAL.amberDeep, 110, 2.0);
  // Faceted polygonal golden glass shard (Veil-Break signature!)
  const poly = [
    [16, 2],
    [25, 11],
    [21, 29],
    [11, 25],
    [7, 13],
  ];
  s.fillPolygon(poly, (x, y) => {
    const facet = x + y * 0.45 < 24 ? 1 : 0;
    const t = clamp((y - 2) / 27, 0, 1);
    const rgb = facet
      ? mixRgb([255, 248, 210], PAL.brassBright, t * 0.75)
      : mixRgb(PAL.brassMid, PAL.brassDark, t * 0.85);
    return [rgb[0], rgb[1], rgb[2], 245];
  });
  // Sharp glass specular edge highlight
  s.drawLine(16, 3, 24, 11, [255, 252, 232], 255, 1.5);
  s.drawLine(16, 3, 8, 13, [255, 240, 182], 230, 1.2);
  s.drawLine(16, 4, 18, 26, [255, 246, 200], 180, 1);
  return s;
}

function makeParticleSparkCyan() {
  const s = new Surface(24, 24);
  s.fillRadialGlow(12, 12, 11, PAL.cyanBright, PAL.cyanDeep, 200, 1.8);
  // Crisp 4-point optical spark cross
  s.drawLine(12, 1, 12, 22, PAL.cyanBright, 255, 2.0);
  s.drawLine(1, 12, 22, 12, PAL.cyanBright, 255, 2.0);
  s.drawLine(5, 5, 18, 18, PAL.cyanMid, 190, 1.2);
  s.drawLine(18, 5, 5, 18, PAL.cyanMid, 190, 1.2);
  s.fillCircle(12, 12, 3.2, [242, 253, 255], 255, 1.2);
  return s;
}

function makeParticleEmber() {
  const s = new Surface(16, 16);
  s.fillRadialGlow(8, 8, 7.5, PAL.goldGlow, PAL.crimsonDeep, 235, 1.6);
  s.fillCircle(8, 8, 2.8, [255, 242, 188], 255, 1.1);
  return s;
}

function makeParticleRain() {
  const s = new Surface(16, 48);
  // Diagonal silver-blue storm streak
  for (let i = 0; i <= 42; i += 1) {
    const t = i / 42;
    const x = lerp(12, 3, t);
    const y = lerp(2, 45, t);
    const alpha = Math.round(Math.sin(t * Math.PI) * 235 * (0.35 + t * 0.65));
    const rgb = mixRgb([128, 158, 188], [220, 238, 255], t);
    s.blendPixel(x, y, rgb[0], rgb[1], rgb[2], alpha);
    s.blendPixel(x + 1, y, rgb[0], rgb[1], rgb[2], Math.round(alpha * 0.55));
  }
  return s;
}

function makeFogGate() {
  const s = new Surface(64, 192);
  // Ornate stone arch side rails (outer 5px) + eerie swirling dark-gold gothic mist core
  for (let y = 0; y < 192; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const edgeDist = Math.min(x, 63 - x) / 32; // 0 at border, 1 at center
      const vFade = Math.sin((y / 191) * Math.PI);
      const swirl1 = fbm(x * 0.09, y * 0.045 + Math.sin(x * 0.14) * 1.4, 5101, 4);
      const swirl2 = fbm(x * 0.16 + 12, y * 0.08, 5109, 3);
      const wisp = clamp(swirl1 * 0.65 + swirl2 * 0.35, 0, 1);

      // Subtle gilded mist core fading softly at edges
      const mask = smoothstep(0.05, 0.55, edgeDist) * (0.35 + 0.65 * Math.pow(vFade, 0.35));
      const alpha = clamp(Math.round((0.35 + wisp * 0.65) * mask * 235), 0, 255);
      if (alpha < 6) continue;

      let rgb = mixRgb([34, 30, 28], [156, 134, 92], smoothstep(0.28, 0.78, wisp));
      if (wisp > 0.68) {
        rgb = mixRgb(rgb, PAL.goldGlow, (wisp - 0.68) * 2.2);
      }
      // Subtle vertical liturgical veil filaments
      const filament = Math.abs(Math.sin((x - 32) * 0.45 + swirl1 * 4.5));
      if (filament > 0.94) {
        rgb = mixRgb(rgb, [245, 232, 196], 0.55);
      }
      s.setPixel(x, y, rgb[0], rgb[1], rgb[2], alpha);
    }
  }
  return s;
}

function makeAltarBrazier() {
  const s = new Surface(64, 96);
  // Warm ambient glow halo around flame
  s.fillRadialGlow(32, 28, 30, PAL.goldGlow, PAL.amberDeep, 170, 1.9);

  // Carved stone & iron stepped pedestal base
  drawAshlarBlock(s, 14, 84, 36, 10, 6101, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);
  drawAshlarBlock(s, 18, 76, 28, 8, 6102, PAL.stoneMid, PAL.stoneShadow, PAL.stoneLight);

  // Fluted iron-brass central stem
  for (let y = 50; y < 76; y += 1) {
    const halfW = y < 56 ? 6 + (56 - y) * 0.8 : y > 70 ? 6 + (y - 70) * 0.7 : 5;
    for (let x = Math.round(32 - halfW); x <= Math.round(32 + halfW); x += 1) {
      const u = (x - 32) / Math.max(1, halfW);
      const cyl = Math.sqrt(Math.max(0, 1 - u * u));
      const c = mixRgb(PAL.ironDark, PAL.ironHi, cyl * 0.75);
      s.setPixel(x, y, c[0], c[1], c[2], 255);
    }
  }
  // Ornate gothic collar ring
  s.fillRect(24, 60, 16, 4, PAL.brassMid, 255);
  s.fillRect(25, 60, 14, 1, PAL.brassBright, 255);

  // Sculpted wide iron & brass brazier bowl
  const bowlPoly = [
    [12, 38],
    [52, 38],
    [46, 51],
    [18, 51],
  ];
  s.fillPolygon(bowlPoly, (x, y) => {
    const u = (x - 32) / 20;
    const cyl = Math.sqrt(Math.max(0, 1 - u * u));
    let rgb = mixRgb(PAL.ironDark, PAL.ironMid, cyl * 0.9);
    if (y <= 40) rgb = mixRgb(PAL.brassDark, PAL.brassBright, cyl * 0.95);
    // Glowing coal vents cut into bowl sides
    if (y >= 43 && y <= 47 && (Math.abs(x - 22) < 2 || Math.abs(x - 32) < 2 || Math.abs(x - 42) < 2)) {
      rgb = PAL.amberBright;
    }
    return [rgb[0], rgb[1], rgb[2], 255];
  });

  // Glowing ember bed + layered sculpted gothic flame tongues
  s.fillCircle(32, 38, 13, PAL.amberDeep, 230, 3);
  for (let y = 10; y <= 39; y += 1) {
    const hT = clamp((39 - y) / 29, 0, 1); // 0 at base, 1 at tip
    const sway = Math.sin(hT * 5.2) * 2.5 * hT;
    const width = (1 - Math.pow(hT, 0.85)) * 13;
    for (let x = 16; x <= 48; x += 1) {
      const dx = Math.abs(x - (32 + sway));
      const tongue = fbm(x * 0.22, y * 0.16, 6112, 3);
      if (dx < width * (0.72 + tongue * 0.55)) {
        const core = 1 - dx / Math.max(1, width);
        const rgb = mixRgb(
          PAL.crimsonBright,
          mixRgb(PAL.amberBright, [255, 248, 214], clamp(core * 1.15 - hT * 0.35, 0, 1)),
          clamp(core + 0.2, 0, 1),
        );
        const alpha = clamp(Math.round((0.55 + core * 0.45) * (1 - hT * 0.3) * 255), 0, 255);
        s.blendPixel(x, y, rgb[0], rgb[1], rgb[2], alpha);
      }
    }
  }
  return s;
}

function makeRelayAnchor() {
  const s = new Surface(64, 96);
  // Faint cool cyan + warm brass aura around astrolabe core
  s.fillRadialGlow(32, 34, 26, PAL.cyanMid, PAL.cyanDeep, 125, 2.0);
  s.fillRadialGlow(32, 34, 16, PAL.goldGlow, PAL.brassDark, 90, 1.8);

  // Heavy grounded stone/iron obelisk base
  drawAshlarBlock(s, 14, 82, 36, 12, 7101, PAL.stoneShadow, PAL.obsidian, PAL.stoneMid);
  drawAshlarBlock(s, 20, 68, 24, 14, 7102, PAL.ironDark, PAL.obsidian, PAL.ironMid);

  // Brass spool column & cable windings (Relay Spool / Emergency Anchor motif)
  for (let y = 48; y < 70; y += 1) {
    const isCoil = y >= 54 && y <= 65 && y % 2 === 0;
    for (let x = 26; x <= 38; x += 1) {
      const u = (x - 32) / 6;
      const cyl = Math.sqrt(Math.max(0, 1 - u * u));
      const base = isCoil ? PAL.brassMid : PAL.ironMid;
      const rgb = mixRgb(PAL.ironDark, base, 0.35 + cyl * 0.65);
      s.setPixel(x, y, rgb[0], rgb[1], rgb[2], 255);
    }
  }
  s.fillRect(22, 51, 20, 3, PAL.brassBright, 255);
  s.fillRect(22, 66, 20, 3, PAL.brassMid, 255);

  // Twin gothic brass cradle prongs holding the astrolabe rings
  s.drawLine(25, 51, 16, 36, PAL.brassMid, 255, 2.5);
  s.drawLine(39, 51, 48, 36, PAL.brassMid, 255, 2.5);

  // Interlocking brass astrolabe rings
  for (let deg = 0; deg < 360; deg += 1.5) {
    const rad = (deg * Math.PI) / 180;
    // Outer ring
    const ox = 32 + Math.cos(rad) * 18;
    const oy = 32 + Math.sin(rad) * 18;
    const rimShade = Math.sin(rad - 0.8) * 0.5 + 0.5;
    const ringC = mixRgb(PAL.brassDark, PAL.brassBright, rimShade);
    s.blendPixel(ox, oy, ringC[0], ringC[1], ringC[2], 255);
    s.blendPixel(ox + 0.6, oy, ringC[0], ringC[1], ringC[2], 210);

    // Tilted inner elliptical gimbal ring
    const ix = 32 + Math.cos(rad) * 13 * Math.cos(0.5) - Math.sin(rad) * 6 * Math.sin(0.5);
    const iy = 32 + Math.cos(rad) * 13 * Math.sin(0.5) + Math.sin(rad) * 6 * Math.cos(0.5);
    s.blendPixel(ix, iy, PAL.goldGlow[0], PAL.goldGlow[1], PAL.goldGlow[2], 235);
  }

  // Top spire needle
  s.drawLine(32, 6, 32, 14, PAL.brassBright, 255, 2);
  // Glowing cyan optical core crystal suspended inside rings
  s.fillCircle(32, 32, 6.2, PAL.cyanDeep, 240, 1.5);
  s.fillCircle(32, 32, 4.2, PAL.cyanMid, 255, 1.2);
  s.fillCircle(31, 31, 2.0, [242, 254, 255], 255, 0.8);
  return s;
}

function makeSeraphHalo() {
  const s = new Surface(128, 128);
  const cx = 64;
  const cy = 64;

  // Soft radiant golden bloom
  s.fillRadialGlow(cx, cy, 60, PAL.goldGlow, PAL.amberDeep, 95, 2.2);

  // Concentric astrolabe-angelic golden rings
  for (let y = 0; y < 128; y += 1) {
    for (let x = 0; x < 128; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);

      // Primary ornate golden ring (r=42) + secondary inner filigree ring (r=31)
      const outerBand = Math.abs(r - 42);
      const innerBand = Math.abs(r - 31);
      if (outerBand < 2.6) {
        const k = 1 - outerBand / 2.6;
        const filigree = 0.72 + 0.28 * Math.cos(a * 16);
        const rgb = mixRgb(PAL.brassMid, [255, 246, 206], k * filigree);
        s.blendPixel(x, y, rgb[0], rgb[1], rgb[2], Math.round(k * 255));
      }
      if (innerBand < 1.5) {
        const k = 1 - innerBand / 1.5;
        const tick = Math.cos(a * 24) > 0.25 ? 1 : 0.45;
        const rgb = mixRgb(PAL.brassDark, PAL.goldGlow, k);
        s.blendPixel(x, y, rgb[0], rgb[1], rgb[2], Math.round(k * tick * 225));
      }
    }
  }

  // 12 Gothic spiked sun rays radiating outward from outer ring
  for (let i = 0; i < 12; i += 1) {
    const angle = (i * Math.PI * 2) / 12 - Math.PI / 2;
    const isMajor = i % 3 === 0;
    const rStart = 42;
    const rTip = isMajor ? 62 : 54;
    const halfSpread = isMajor ? 0.085 : 0.055;
    const poly = [
      [cx + Math.cos(angle - halfSpread) * rStart, cy + Math.sin(angle - halfSpread) * rStart],
      [cx + Math.cos(angle) * rTip, cy + Math.sin(angle) * rTip],
      [cx + Math.cos(angle + halfSpread) * rStart, cy + Math.sin(angle + halfSpread) * rStart],
    ];
    s.fillPolygon(poly, (x, y) => {
      const dist = clamp((Math.hypot(x - cx, y - cy) - rStart) / (rTip - rStart), 0, 1);
      const rgb = mixRgb(PAL.brassBright, [255, 250, 224], 1 - dist * 0.5);
      return [rgb[0], rgb[1], rgb[2], Math.round((1 - dist * 0.25) * 245)];
    });
  }

  return s;
}

function generateSprites() {
  const specs = [
    ['particle_shard_gold.png', makeParticleShardGold],
    ['particle_spark_cyan.png', makeParticleSparkCyan],
    ['particle_ember.png', makeParticleEmber],
    ['particle_rain.png', makeParticleRain],
    ['fog_gate.png', makeFogGate],
    ['altar_brazier.png', makeAltarBrazier],
    ['relay_anchor.png', makeRelayAnchor],
    ['seraph_halo.png', makeSeraphHalo],
  ];

  const results = [];
  for (const [name, builder] of specs) {
    const surf = builder();
    const outPath = path.join(SPRITE_DIR, name);
    const bytes = writePng(outPath, surf.width, surf.height, surf.rgba);
    results.push({ file: outPath, bytes, w: surf.width, h: surf.height });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Main Execution + Genuine PNG Magic Header Verification
// ---------------------------------------------------------------------------
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const allOutputs = [...generateTileset(), ...generateSprites()];

for (const out of allOutputs) {
  const buf = fs.readFileSync(out.file);
  if (buf.length < 32 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error(`PNG verification failed for ${out.file}`);
  }
  const ihdrW = buf.readUInt32BE(16);
  const ihdrH = buf.readUInt32BE(20);
  if (ihdrW !== out.w || ihdrH !== out.h) {
    throw new Error(`PNG dimension mismatch for ${out.file}: got ${ihdrW}x${ihdrH}, expected ${out.w}x${out.h}`);
  }
  console.log(`[GEN OK] ${path.relative(ROOT, out.file)} (${ihdrW}x${ihdrH}, ${buf.length} bytes)`);
}
console.log(`Generated and verified ${allOutputs.length} procedural gothic PNG assets.`);
