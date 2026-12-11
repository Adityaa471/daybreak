// Generates the Daybreak app icons as PNGs with no external dependencies.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const MASTER = 1536;
const buf = new Float32Array(MASTER * MASTER * 4);

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const hex = (h) => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

function blend(x, y, [r, g, b], a = 1) {
  if (x < 0 || y < 0 || x >= MASTER || y >= MASTER) return;
  const i = (y * MASTER + x) * 4;
  const sa = clamp(a);
  const da = buf[i + 3];
  const oa = sa + da * (1 - sa);
  if (oa <= 0) return;
  buf[i] = (r * sa + buf[i] * da * (1 - sa)) / oa;
  buf[i + 1] = (g * sa + buf[i + 1] * da * (1 - sa)) / oa;
  buf[i + 2] = (b * sa + buf[i + 2] * da * (1 - sa)) / oa;
  buf[i + 3] = oa;
}

function insideRoundedRect(x, y, left, top, right, bottom, radius) {
  const cx = clamp(x, left + radius, right - radius);
  const cy = clamp(y, top + radius, bottom - radius);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function fillShape(test, colorFn) {
  for (let y = 0; y < MASTER; y++) {
    for (let x = 0; x < MASTER; x++) {
      if (test(x + 0.5, y + 0.5)) blend(x, y, colorFn(x + 0.5, y + 0.5));
    }
  }
}

function lineDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy));
  const x = x1 + dx * t;
  const y = y1 + dy * t;
  return Math.hypot(px - x, py - y);
}

function drawLine(x1, y1, x2, y2, width, color, alpha = 1) {
  const half = width / 2;
  fillShape(
    (x, y) => lineDistance(x, y, x1, y1, x2, y2) <= half,
    () => [...color, alpha]
  );
}

function radial(x, y, cx, cy, radius, inner, outer) {
  const t = clamp((Math.hypot(x - cx, y - cy) - radius * 0.15) / (radius * 1.25));
  const e = t * t;
  return [
    mix(inner[0], outer[0], e),
    mix(inner[1], outer[1], e),
    mix(inner[2], outer[2], e),
  ];
}

function makeIcon({ maskable = false } = {}) {
  buf.fill(0);
  const S = MASTER;
  const pad = maskable ? 0 : S * 0.012;
  const radius = maskable ? 0 : S * 0.225;
  const bgTop = hex("#1d2130");
  const bgBottom = hex("#08090d");

  // Background with a soft vertical gradient and a warm bloom behind the sun.
  fillShape(
    (x, y) => insideRoundedRect(x, y, pad, pad, S - pad, S - pad, radius),
    (x, y) => {
      const t = y / S;
      const base = [
        mix(bgTop[0], bgBottom[0], t),
        mix(bgTop[1], bgBottom[1], t),
        mix(bgTop[2], bgBottom[2], t),
      ];
      const bloom = Math.max(0, 1 - Math.hypot(x - S * 0.5, y - S * 0.47) / (S * 0.48));
      const b = bloom * bloom * bloom * 0.32;
      return [
        clamp(base[0] + 0.33 * b),
        clamp(base[1] + 0.19 * b),
        clamp(base[2] + 0.07 * b),
      ];
    }
  );

  // Outer orbit.
  const cx = S * 0.5;
  const cy = S * (maskable ? 0.49 : 0.482);
  const ringR = S * (maskable ? 0.345 : 0.369);
  const ringW = S * 0.0055;
  fillShape(
    (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - ringR) <= ringW,
    () => [1, 0.69, 0.39, 0.14]
  );

  // Sun rays.
  const rayInner = S * (maskable ? 0.266 : 0.292);
  const rayOuter = S * (maskable ? 0.318 : 0.346);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    drawLine(
      cx + cos * rayInner,
      cy + sin * rayInner,
      cx + cos * rayOuter,
      cy + sin * rayOuter,
      S * 0.012,
      hex("#ffc083"),
      i % 3 === 0 ? 0.95 : 0.55
    );
  }

  // Glow around the disc.
  const discR = S * (maskable ? 0.196 : 0.222);
  fillShape(
    (x, y) => {
      const d = Math.hypot(x - cx, y - cy);
      return d > discR * 0.85 && d <= discR * 1.55;
    },
    (x, y) => {
      const d = Math.hypot(x - cx, y - cy);
      const a = clamp(1 - (d - discR * 0.85) / (discR * 0.7)) * 0.18;
      return [1, 0.56, 0.22, a];
    }
  );

  // Golden clock face.
  fillShape(
    (x, y) => Math.hypot(x - cx, y - cy) <= discR,
    (x, y) => radial(x, y, cx, cy, discR, hex("#ffe6b7"), hex("#ff9449"))
  );

  // A small specular arc of light on the face.
  fillShape(
    (x, y) => {
      const d = Math.hypot(x - cx, y - cy);
      return d > discR * 0.58 && d < discR * 0.94 && y < cy - discR * 0.1;
    },
    (x, y) => {
      const d = Math.hypot(x - cx, y - cy);
      const a = clamp(1 - Math.abs(d - discR * 0.79) / (discR * 0.15)) * 0.22;
      return [1, 0.99, 0.9, a];
    }
  );

  const ink = hex("#25160d");

  // Quarter-hour markers.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const r = discR * 0.78;
    const mx = cx + Math.cos(angle) * r;
    const my = cy + Math.sin(angle) * r;
    fillShape(
      (x, y) => Math.hypot(x - mx, y - my) <= S * 0.0085,
      () => [...ink, 0.85]
    );
  }

  // Hands set to 7:00. Hour hand points down-left, minute hand straight up.
  const handW = S * 0.018;
  const hourAngle = (7 / 12) * Math.PI * 2 - Math.PI / 2;
  drawLine(
    cx,
    cy,
    cx + Math.cos(hourAngle) * discR * 0.46,
    cy + Math.sin(hourAngle) * discR * 0.46,
    handW * 1.25,
    ink,
    0.92
  );
  drawLine(cx, cy, cx, cy - discR * 0.65, handW, ink, 0.92);
  fillShape(
    (x, y) => Math.hypot(x - cx, y - cy) <= S * 0.016,
    () => [...ink, 0.95]
  );

  // Tiny stars for a pre-dawn feel.
  const stars = [
    [0.24, 0.26, 0.0045, 0.55],
    [0.75, 0.31, 0.0035, 0.4],
    [0.31, 0.7, 0.003, 0.32],
  ];
  for (const [sx, sy, sr, sa] of stars) {
    fillShape(
      (x, y) => Math.hypot(x - sx * S, y - sy * S) <= sr * S,
      () => [1, 0.9, 0.75, sa]
    );
  }
}

function downsample(size) {
  const out = Buffer.alloc(size * size * 4);
  const factor = MASTER / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      const x0 = Math.floor(x * factor);
      const x1 = Math.floor((x + 1) * factor);
      const y0 = Math.floor(y * factor);
      const y1 = Math.floor((y + 1) * factor);
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * MASTER + sx) * 4;
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
          a += buf[i + 3];
          n++;
        }
      }
      const o = (y * size + x) * 4;
      out[o] = Math.round((r / n) * 255);
      out[o + 1] = Math.round((g / n) * 255);
      out[o + 2] = Math.round((b / n) * 255);
      out[o + 3] = Math.round((a / n) * 255);
    }
  }
  return out;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([len, typeBytes, data, crc]);
}

function encodePNG(rgba, size) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync("assets/icons", { recursive: true });

makeIcon();
for (const size of [512, 192, 180, 32]) {
  writeFileSync(`assets/icons/icon-${size}.png`, encodePNG(downsample(size), size));
}
makeIcon({ maskable: true });
writeFileSync("assets/icons/maskable-512.png", encodePNG(downsample(512), 512));

console.log("Icons generated in assets/icons");
