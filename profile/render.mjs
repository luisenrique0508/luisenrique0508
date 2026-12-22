import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import * as simpleIcons from "simple-icons";
import subsetFont from "subset-font";

const ROOT = path.resolve(import.meta.dirname, "..");
const CONFIG_PATH = path.join(ROOT, "profile", "config.json");
const DATA_PATH = path.join(ROOT, "profile", "data", "github.json");
const CARDS_DIR = path.join(ROOT, "profile", "cards");
const README_PATH = path.join(ROOT, "README.md");

const FONT_DIR = path.join(ROOT, "node_modules", "@fontsource", "jetbrains-mono", "files");
const FONT_REGULAR = fs.readFileSync(path.join(FONT_DIR, "jetbrains-mono-latin-400-normal.woff2"));
const FONT_BOLD = fs.readFileSync(path.join(FONT_DIR, "jetbrains-mono-latin-700-normal.woff2"));

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));

// ---------------------------------------------------------------------------
// Sample Data Fallback (used only when profile/data/github.json does not exist)
// ---------------------------------------------------------------------------
function buildSampleData() {
  // Deterministic 53-week sample contribution calendar ending today
  const weeks = [];
  const endDate = new Date();
  endDate.setHours(0, 0, 0, 0);
  // Align to Saturday so 53 full weeks end cleanly
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - 53 * 7 + 1);

  let seed = 420508;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let total = 0;
  let dayIdx = 0;
  for (let w = 0; w < 53; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(startDate);
      dt.setDate(startDate.getDate() + dayIdx);
      const iso = dt.toISOString().slice(0, 10);
      // Plant a realistic 21-day longest streak around week 34-36 and a 6-day current streak
      let count = 0;
      if (dayIdx >= 238 && dayIdx <= 258) {
        count = 2 + Math.floor(rand() * 10);
      } else if (dayIdx >= 365 && dayIdx <= 370) {
        count = 1 + Math.floor(rand() * 7);
      } else {
        const r = rand();
        if (r > 0.42) count = Math.floor(Math.pow(rand(), 1.6) * 11) + 1;
      }
      total += count;
      week.push({ date: iso, count });
      dayIdx++;
    }
    weeks.push(week);
  }

  const flat = weeks.flat();
  return {
    isSample: true,
    stats: {
      commits: 842,
      prs: 64,
      issues: 38,
      stars: 47,
      repos: 27,
      followers: 12,
    },
    languages: [
      { name: "TypeScript", percent: 36 },
      { name: "Go", percent: 18 },
      { name: "Rust", percent: 14 },
      { name: "Dart", percent: 12 },
      { name: "PHP", percent: 11 },
      { name: "Other", percent: 9 },
    ],
    contributions: {
      total,
      weeks,
      longestStreak: {
        length: 21,
        start: flat[238].date,
        end: flat[258].date,
      },
      currentStreak: {
        length: 6,
        start: flat[365].date,
        end: flat[370].date,
      },
    },
  };
}

function loadGithubData() {
  if (fs.existsSync(DATA_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
    return { ...parsed, isSample: false };
  }
  return buildSampleData();
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
function esc(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function shortHash(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 7);
}

function formatNum(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function formatShortDate(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[m - 1]} ${d}`;
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = text.trim().split(/\s+/);
  const lines = [];
  let current = "";
  let truncated = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = word;
    } else {
      truncated = true;
      break;
    }
  }
  if (current) lines.push(current);
  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = (last.length >= maxChars ? last.slice(0, maxChars - 1) : last) + "…";
  }
  return lines;
}

// Font subset cache keyed by weight + sorted unique chars
const fontSubsetCache = new Map();

async function getFontFaceCss(regularChars, boldChars) {
  const blocks = [];

  const buildFace = async (weight, rawBuffer, chars) => {
    const unique = [...new Set(chars)].sort().join("");
    if (!unique) return;
    const key = `${weight}:${unique}`;
    let b64 = fontSubsetCache.get(key);
    if (!b64) {
      const sub = await subsetFont(rawBuffer, unique, { targetFormat: "woff2" });
      b64 = Buffer.from(sub).toString("base64");
      fontSubsetCache.set(key, b64);
    }
    blocks.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:${weight};src:url(data:font/woff2;base64,${b64}) format('woff2');}`
    );
  };

  await buildFace(400, FONT_REGULAR, regularChars);
  await buildFace(700, FONT_BOLD, boldChars);
  return blocks.join("\n");
}

// ---------------------------------------------------------------------------
// 5x7 Pixel Font (A-Z, 0-9, space, -, .)
// ---------------------------------------------------------------------------
const PIXEL_FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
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
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

// ---------------------------------------------------------------------------
// Icons (simple-icons with clean custom fallbacks for AWS, LinkedIn, Hexacore, Email)
// ---------------------------------------------------------------------------
const SIMPLE_ICON_MAP = {
  nestjs: "siNestjs",
  angular: "siAngular",
  astro: "siAstro",
  vue: "siVuedotjs",
  svelte: "siSvelte",
  go: "siGo",
  rust: "siRust",
  java: "siOpenjdk",
  postgresql: "siPostgresql",
  mongodb: "siMongodb",
  supabase: "siSupabase",
  firebase: "siFirebase",
  graphql: "siGraphql",
  kubernetes: "siKubernetes",
  podman: "siPodman",
  flutter: "siFlutter",
  kotlin: "siKotlin",
  laravel: "siLaravel",
  typescript: "siTypescript",
  javascript: "siJavascript",
  react: "siReact",
  nextjs: "siNextdotjs",
  nodejs: "siNodedotjs",
  python: "siPython",
  docker: "siDocker",
  redis: "siRedis",
  bun: "siBun",
  github: "siGithub",
  whatsapp: "siWhatsapp",
  instagram: "siInstagram",
  gmail: "siGmail",
};

const ICONS_DIR = path.join(ROOT, "profile", "icons");
const customIconCache = new Map();

function loadCustomIconSvg(iconKey) {
  if (customIconCache.has(iconKey)) return customIconCache.get(iconKey);
  const filePath = path.join(ICONS_DIR, `${iconKey}.svg`);
  if (!fs.existsSync(filePath)) {
    customIconCache.set(iconKey, null);
    return null;
  }
  const raw = fs.readFileSync(filePath, "utf8").trim();
  const vbMatch = raw.match(/viewBox=["']([^"']+)["']/i);
  const [minX, minY, vbW, vbH] = vbMatch
    ? vbMatch[1].trim().split(/[\s,]+/).map(Number)
    : [0, 0, 24, 24];
  const inner = raw
    .replace(/^[\s\S]*?<svg[^>]*>/i, "")
    .replace(/<\/svg>\s*$/i, "")
    .trim();
  const parsed = { minX, minY, vbW, vbH, inner };
  customIconCache.set(iconKey, parsed);
  return parsed;
}

function renderIconSvg(iconKey, x, y, size, color, mode = "dark") {
  const custom = loadCustomIconSvg(iconKey);
  if (custom) {
    const scale = Math.min(size / custom.vbW, size / custom.vbH);
    const dx = Number(x) + (size - custom.vbW * scale) / 2 - custom.minX * scale;
    const dy = Number(y) + (size - custom.vbH * scale) / 2 - custom.minY * scale;
    const prefix = `ic_${iconKey}_${mode}_`;
    let body = custom.inner
      .replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
      .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
      .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`);
    // Ensure dark-ink wordmarks stay legible on dark cards
    if (mode === "dark") {
      if (iconKey === "aws") {
        body = body.replaceAll("#222f3e", "#F1F5F9");
      }
      if (iconKey === "astro") {
        body = body.replaceAll("#17191e", "#F1F5F9");
      }
      if (iconKey === "rust") {
        body = body.replace(/fill="#000(?:000)?"/gi, 'fill="#F1F5F9"').replace(/stroke="#000(?:000)?"/gi, 'stroke="#F1F5F9"');
      }
    }
    return `<g transform="translate(${dx.toFixed(2)}, ${dy.toFixed(2)}) scale(${scale.toFixed(4)})">${body}</g>`;
  }

  const siExport = SIMPLE_ICON_MAP[iconKey];
  if (siExport && simpleIcons[siExport]) {
    const icon = simpleIcons[siExport];
    const scale = size / 24;
    return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})"><path d="${icon.path}" fill="${color}"/></g>`;
  }

  // Custom clean line/vector icons (24x24 viewBox)
  const scale = size / 24;
  switch (iconKey) {
    case "aws":
      return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6.5 14.5h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 6.4 3.5 3.5 0 0 0 6.5 14.5Z"/>
        <path d="M4.5 18.2c4.5 2.4 10.5 2.4 15 0"/>
        <path d="M17.5 17.2l2.4 0.8-1 2.2"/>
      </g>`;
    case "linkedin":
      return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="3"/>
        <line x1="8" y1="11" x2="8" y2="16"/>
        <circle cx="8" cy="8" r="0.8" fill="${color}" stroke="none"/>
        <path d="M12 16v-5m0 2a2.5 2.5 0 0 1 5 0v3"/>
      </g>`;
    case "hexacore":
      return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="12 2.5 20.2 7.25 20.2 16.75 12 21.5 3.8 16.75 3.8 7.25"/>
        <polygon points="12 7.5 15.9 9.75 15.9 14.25 12 16.5 8.1 14.25 8.1 9.75" fill="${color}" fill-opacity="0.22"/>
      </g>`;
    case "restful":
      return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 5H6a2 2 0 0 0-2 2v3a2 2 0 0 1-1.5 2A2 2 0 0 1 4 14v3a2 2 0 0 0 2 2h2"/>
        <path d="M16 5h2a2 2 0 0 1 2 2v3a2 2 0 0 0 1.5 2A2 2 0 0 0 20 14v3a2 2 0 0 1-2 2h-2"/>
        <path d="M9 10h6m-2-2 2 2-2 2"/>
        <path d="M15 14H9m2 2-2-2 2-2"/>
      </g>`;
    case "email":
      return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="2.5" y="5" width="19" height="14" rx="2.5"/>
        <polyline points="3.5 6.5 12 13 20.5 6.5"/>
      </g>`;
    default:
      return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="4" y="4" width="16" height="16" rx="3"/>
        <polyline points="9 9 6.5 12 9 15"/>
        <polyline points="15 9 17.5 12 15 15"/>
      </g>`;
  }
}

// ---------------------------------------------------------------------------
// Portrait NxN Processor (sharp -> 7 shades + smart background masking)
// ---------------------------------------------------------------------------
export async function processPortraitGrid(
  avatarRelPath = config.avatar,
  cropCfg = config.avatarCrop ?? { left: 0.04, top: 0.04, size: 0.92 },
  gridSize = config.portraitGrid ?? 40
) {
  const avatarPath = path.join(ROOT, avatarRelPath);
  const meta = await sharp(avatarPath).metadata();
  const minDim = Math.min(meta.width, meta.height);
  const cropSize = Math.round(minDim * cropCfg.size);
  const left = Math.max(0, Math.min(meta.width - cropSize, Math.round(meta.width * cropCfg.left)));
  const top = Math.max(0, Math.min(meta.height - cropSize, Math.round(meta.height * cropCfg.top)));

  const W = gridSize;
  const H = gridSize;
  const { data } = await sharp(avatarPath)
    .extract({ left, top, width: cropSize, height: cropSize })
    .sharpen({ sigma: 1.0, m1: 1.1, m2: 2.0 })
    .resize(W, H, { kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgbAt = (x, y) => {
    const i = (y * W + x) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };

  // Sample outer top & upper-side border pixels to detect plain background RGB
  const borderSamples = [];
  for (let x = 0; x < W; x++) borderSamples.push(rgbAt(x, 0));
  for (let y = 1; y < Math.floor(H * 0.6); y++) {
    borderSamples.push(rgbAt(0, y), rgbAt(W - 1, y));
  }
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const bgR = median(borderSamples.map((p) => p[0]));
  const bgG = median(borderSamples.map((p) => p[1]));
  const bgB = median(borderSamples.map((p) => p[2]));
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const bgIsNavy = bgB - bgR > 10 && bgLum < 80;

  const isBgColor = (x, y) => {
    const [r, g, b] = rgbAt(x, y);
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    if (bgIsNavy) {
      // Distinguish dark navy backdrop from pure black hair (where B ≈ R)
      const blueTint = b - r;
      return (dist < 44 && blueTint >= 8) || dist < 24;
    }
    return dist < 38;
  };

  // BFS flood-fill from top & upper-side edges so interior clothes/eyes are untouched
  const isBg = new Uint8Array(W * H);
  const queue = [];
  const enqueue = (x, y) => {
    const idx = y * W + x;
    if (isBg[idx]) return;
    if (isBgColor(x, y)) {
      isBg[idx] = 1;
      queue.push([x, y]);
    }
  };
  for (let x = 0; x < W; x++) enqueue(x, 0);
  for (let y = 0; y < Math.floor(H * 0.8); y++) {
    enqueue(0, y);
    enqueue(W - 1, y);
  }
  let head = 0;
  while (head < queue.length) {
    const [cx, cy] = queue[head++];
    if (cx > 0) enqueue(cx - 1, cy);
    if (cx < W - 1) enqueue(cx + 1, cy);
    if (cy > 0) enqueue(cx, cy - 1);
    if (cy < H - 1) enqueue(cx, cy + 1);
  }

  // Compute luminance for foreground pixels; normalize using face zone (upper 75%)
  // so bright white clothing at the bottom never compresses facial contrast
  const lums = new Float32Array(W * H);
  const faceLums = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const [r, g, b] = rgbAt(x, y);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      lums[idx] = lum;
      if (!isBg[idx] && y < Math.floor(H * 0.75)) faceLums.push(lum);
    }
  }
  faceLums.sort((a, b) => a - b);
  const lo = faceLums[Math.floor(faceLums.length * 0.04)] ?? 10;
  const hi = faceLums[Math.floor(faceLums.length * 0.96)] ?? 210;
  const span = Math.max(1, hi - lo);

  // Return normalized [0..1] foreground brightness (or -1 for background)
  const grid = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (isBg[idx]) {
        row.push(-1);
      } else {
        const norm = Math.max(0, Math.min(1, (lums[idx] - lo) / span));
        row.push(norm);
      }
    }
    grid.push(row);
  }
  return grid;
}

// ---------------------------------------------------------------------------
// Shared SVG Shell & Header Helper
// ---------------------------------------------------------------------------
function cardChrome(w, h, p) {
  return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="16" fill="${p.card}" stroke="${p.border}" stroke-width="1"/>`;
}

function sectionHeader(p, title, subtitle, w, isSample = false) {
  let out = `
  <rect x="36" y="28" width="11" height="11" rx="2.5" fill="${p.accent}"/>
  <text x="56" y="38.5" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="16" fill="${p.text}">${esc(title)}</text>
  <text x="${56 + title.length * 10 + 18}" y="38.5" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="13.5" fill="${p.secondary}">${esc(subtitle)}</text>`;

  if (isSample) {
    const bw = 104;
    const bx = w - 36 - bw;
    out += `
  <rect x="${bx}" y="21" width="${bw}" height="24" rx="6" fill="${p.tile}" stroke="${p.border}" stroke-width="1"/>
  <text x="${bx + bw / 2}" y="36.5" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="11" fill="${p.secondary}">Sample data</text>`;
  }
  return out;
}

const REDUCED_MOTION_CSS = `
@media (prefers-reduced-motion: reduce) {
  * {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
    stroke-dashoffset: 0 !important;
  }
}`;

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280 x 420)
// ---------------------------------------------------------------------------
async function renderHeaderCard(mode, portraitGrid) {
  const w = 1280;
  const h = 420;
  const p = config.palette[mode];
  const isDark = mode === "dark";

  // Left: NxN portrait grid (40x40 or 48x48 inside the same 342.6px frame)
  const gridN = portraitGrid.length;
  const frameSize = 342.6;
  const pGap = gridN >= 46 ? 1.15 : 1.4;
  const pSize = Number(((frameSize - pGap * (gridN - 1)) / gridN).toFixed(2));
  const pPitch = pSize + pGap;
  const pOriginX = 36;
  const pOriginY = 39;

  // Background grid + foreground squares grouped into 22 diagonal wave classes
  let portraitBgRects = "";
  let portraitFgRects = "";
  const rxVal = gridN >= 46 ? "1.3" : "1.6";
  for (let y = 0; y < gridN; y++) {
    for (let x = 0; x < gridN; x++) {
      const rx = (pOriginX + x * pPitch).toFixed(1);
      const ry = (pOriginY + y * pPitch).toFixed(1);
      portraitBgRects += `<rect x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="${rxVal}" fill="${p.portrait[0]}"/>`;
      const v = portraitGrid[y][x];
      if (v >= 0) {
        // Flip luminance-to-shade between dark & light so face reads cleanly in both modes
        const shadeIdx = isDark
          ? 1 + Math.round(Math.pow(v, 0.82) * 6)
          : 1 + Math.round(Math.pow(1 - v, 0.88) * 6);
        const wave = Math.min(21, Math.floor(((x + y) / (gridN * 2)) * 22));
        portraitFgRects += `<rect class="pw w${wave}" x="${rx}" y="${ry}" width="${pSize}" height="${pSize}" rx="${rxVal}" fill="${p.portrait[shadeIdx]}"/>`;
      }
    }
  }

  // Right: 5x7 Pixel Name Matrix
  const name = config.shortName.toUpperCase().slice(0, 8);
  const letterCols = name.length * 5 + Math.max(0, name.length - 1);
  const padCols = 2;
  const totalCols = letterCols + padCols * 2;
  const totalRows = 9; // 1 row pad top/bottom + 7 rows glyph

  const letterSet = new Set();
  for (let i = 0; i < name.length; i++) {
    const glyph = PIXEL_FONT[name[i]] ?? PIXEL_FONT[" "];
    const colOffset = padCols + i * 6;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === "1") {
          letterSet.add(`${colOffset + c},${r + 1}`);
        }
      }
    }
  }

  const mOriginX = 414;
  const mAvailW = w - mOriginX - 36; // 830px
  const mPitch = mAvailW / totalCols;
  const mGap = Math.max(2.6, mPitch * 0.2);
  const mSize = mPitch - mGap;
  const mOriginY = 48;

  // Deterministic pseudo-random contribution levels for initial noise state
  let seed = 918273;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let matrixRects = "";
  const sweepHighlight = p.sweep ?? (isDark ? "#B3CAFF" : "#3B71F0");
  const nameColor = p.nameColor ?? p.accent;

  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      const rx = (mOriginX + c * mPitch).toFixed(1);
      const ry = (mOriginY + r * mPitch).toFixed(1);
      const key = `${c},${r}`;
      const rv = nextRand();
      const randLevel = rv < 0.45 ? 0 : rv < 0.72 ? 1 : rv < 0.9 ? 2 : 3;

      // Always draw empty base square
      matrixRects += `<rect x="${rx}" y="${ry}" width="${mSize.toFixed(1)}" height="${mSize.toFixed(1)}" rx="3" fill="${p.squares[0]}"/>`;

      if (letterSet.has(key)) {
        const colBucket = Math.min(20, Math.floor((c / totalCols) * 21));
        matrixRects += `<rect class="nl c${colBucket}" x="${rx}" y="${ry}" width="${mSize.toFixed(1)}" height="${mSize.toFixed(1)}" rx="3" fill="${nameColor}"/>`;
      } else if (randLevel > 0) {
        const nBucket = Math.floor(nextRand() * 6);
        matrixRects += `<rect class="nr n${nBucket}" x="${rx}" y="${ry}" width="${mSize.toFixed(1)}" height="${mSize.toFixed(1)}" rx="3" fill="${p.squares[randLevel]}"/>`;
      }
    }
  }

  // Wave CSS rules
  const waveRules = Array.from({ length: 22 }, (_, i) => `.w${i}{animation-delay:${(i * 0.065).toFixed(3)}s;}`).join("");
  const colRules = Array.from({ length: 21 }, (_, i) => `.c${i}{animation-delay:${(i * 0.06).toFixed(3)}s;}`).join("");
  const noiseRules = Array.from({ length: 6 }, (_, i) => `.n${i}{animation-delay:${(i * 0.05).toFixed(2)}s;}`).join("");

  const roleY = Math.round(mOriginY + totalRows * mPitch + 62);
  const locY = roleY + 42;
  const roleFontSize = config.role.length > 56 ? 17.5 : 20.5;

  const fontCss = await getFontFaceCss(config.location, config.role);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(config.shortName)} — ${esc(config.role)}">
  <style>
    ${fontCss}
    .pw { transform-box: fill-box; transform-origin: center; animation: pPop 13s ease-out infinite backwards; }
    ${waveRules}
    @keyframes pPop {
      0% { opacity: 0; transform: scale(0.35); }
      4% { opacity: 1; transform: scale(1.06); }
      6% { opacity: 1; transform: scale(1); }
      82% { opacity: 1; transform: scale(1); }
      88% { opacity: 0; transform: scale(0.45); }
      100% { opacity: 0; transform: scale(0.45); }
    }
    .nr { animation: noiseFade 13s ease-in-out infinite both; }
    ${noiseRules}
    @keyframes noiseFade {
      0% { opacity: 0.78; }
      9% { opacity: 0.78; }
      17% { opacity: 0; }
      87% { opacity: 0; }
      93% { opacity: 0.78; }
      100% { opacity: 0.78; }
    }
    .nl { transform-box: fill-box; transform-origin: center; animation: nameLight 13s ease-in-out infinite backwards; }
    ${colRules}
    @keyframes nameLight {
      0% { opacity: 0.2; transform: scale(0.85); fill: ${p.squares[1]}; }
      7% { opacity: 0.25; transform: scale(0.88); fill: ${p.squares[2]}; }
      14% { opacity: 1; transform: scale(1.05); fill: ${nameColor}; }
      17% { opacity: 1; transform: scale(1); fill: ${nameColor}; }
      31% { opacity: 1; fill: ${nameColor}; }
      36% { opacity: 1; fill: ${sweepHighlight}; }
      42% { opacity: 1; fill: ${nameColor}; }
      83% { opacity: 1; transform: scale(1); fill: ${nameColor}; }
      89% { opacity: 0; transform: scale(0.6); fill: ${p.squares[1]}; }
      100% { opacity: 0; transform: scale(0.6); fill: ${p.squares[1]}; }
    }
    .meta { animation: metaIn 13s ease-out infinite backwards; }
    @keyframes metaIn {
      0%, 10% { opacity: 0; transform: translateY(8px); }
      18%, 85% { opacity: 1; transform: translateY(0); }
      91%, 100% { opacity: 0; transform: translateY(4px); }
    }
    ${REDUCED_MOTION_CSS}
    @media (prefers-reduced-motion: reduce) {
      .nr { opacity: 0 !important; }
      .nl { fill: ${nameColor} !important; }
    }
  </style>
  ${cardChrome(w, h, p)}
  <g>${portraitBgRects}</g>
  <g>${portraitFgRects}</g>
  <g>${matrixRects}</g>
  <g class="meta">
    <text x="${mOriginX}" y="${roleY}" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="${roleFontSize}" fill="${p.text}">${esc(config.role)}</text>
    <rect x="${mOriginX}" y="${locY - 12}" width="10" height="10" rx="2" fill="${p.accent}"/>
    <text x="${mOriginX + 20}" y="${locY - 2}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="16" fill="${p.secondary}">${esc(config.location)}</text>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (1280 x dynamic height) — git log --graph
// ---------------------------------------------------------------------------
async function renderAboutCard(mode) {
  const w = 1280;
  const rows = config.about;
  const rowH = 42;
  const startY = 92;
  const h = startY + rows.length * rowH + 22;
  const p = config.palette[mode];

  const lineX = 52;
  const lineStartY = startY - 4;
  const lineEndY = startY + (rows.length - 1) * rowH - 4;
  const lineLen = Math.max(1, lineEndY - lineStartY);

  let regularChars = "git log --graph (HEAD -> main) ";
  let boldChars = "about";

  let itemsSvg = "";
  rows.forEach((row, idx) => {
    const cy = startY + idx * rowH - 4;
    const hash = shortHash(row.message + row.date);
    const isHead = idx === 0;
    const headTag = isHead ? "(HEAD -> main) " : "";
    regularChars += hash + row.message + row.date;

    const hashX = 82;
    const msgX = hashX + 76 + (isHead ? 132 : 0);

    itemsSvg += `
  <g class="row r${idx}">
    <circle cx="${lineX}" cy="${cy}" r="${isHead ? 6.5 : 5}" fill="${isHead ? p.accent : p.card}" stroke="${p.accent}" stroke-width="${isHead ? 2 : 2.2}"/>
    ${isHead ? `<circle cx="${lineX}" cy="${cy}" r="10.5" fill="none" stroke="${p.accent}" stroke-opacity="0.35" stroke-width="1.5"/>` : ""}
    <text x="${hashX}" y="${cy + 5}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="14" fill="${p.secondary}">${esc(hash)}</text>
    ${isHead ? `<text x="${hashX + 76}" y="${cy + 5}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="14" fill="${p.accent}">${esc(headTag.trim())}</text>` : ""}
    <text x="${msgX}" y="${cy + 5}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="14.5" fill="${p.text}">${esc(row.message)}</text>
    <text x="${w - 36}" y="${cy + 5}" text-anchor="end" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="13.5" fill="${p.secondary}">${esc(row.date)}</text>
  </g>`;
  });

  const rowDelays = rows.map((_, i) => `.r${i}{animation-delay:${(i * 0.22).toFixed(2)}s;}`).join("");
  const fontCss = await getFontFaceCss(regularChars, boldChars);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="About — git log">
  <style>
    ${fontCss}
    .branch {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch 12s ease-out infinite;
    }
    @keyframes drawBranch {
      0% { stroke-dashoffset: ${lineLen}; }
      14%, 85% { stroke-dashoffset: 0; }
      92%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    .row { animation: rowIn 12s ease-out infinite backwards; }
    ${rowDelays}
    @keyframes rowIn {
      0% { opacity: 0; transform: translateX(-10px); }
      7%, 82% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(-6px); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  ${sectionHeader(p, "about", "git log --graph", w)}
  <line class="branch" x1="${lineX}" y1="${lineStartY}" x2="${lineX}" y2="${lineEndY}" stroke="${p.accent}" stroke-width="2.4" stroke-linecap="round"/>
  ${itemsSvg}
</svg>`;
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (1280 x 356) — 8 square tiles per row, flipping in one by one
// ---------------------------------------------------------------------------
async function renderStackCard(mode) {
  const w = 1280;
  const cols = 8;
  const tools = config.stack;
  const numRows = Math.ceil(tools.length / cols);
  const gap = 14;
  const tileW = (w - 72 - gap * (cols - 1)) / cols; // 138.75px
  const tileH = 118;
  const startY = 74;
  const h = startY + numRows * tileH + (numRows - 1) * gap + 32;
  const p = config.palette[mode];
  const isDark = mode === "dark";

  const subtitle = `ls ~/stack | wc -l  ${tools.length}`;
  let regularChars = subtitle;
  let boldChars = "stack";

  let tilesSvg = "";
  tools.forEach((tool, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const itemsInRow = row === numRows - 1 ? tools.length - row * cols : cols;
    const rowWidth = itemsInRow * tileW + (itemsInRow - 1) * gap;
    const rowStartX = (w - rowWidth) / 2;
    const tx = rowStartX + col * (tileW + gap);
    const ty = startY + row * (tileH + gap);
    const iconColor = (isDark ? tool.colorDark : tool.colorLight) ?? tool.color ?? p.accent;
    boldChars += tool.name;

    const iconSize = 36;
    const iconX = (tx + (tileW - iconSize) / 2).toFixed(1);
    const iconY = (ty + 24).toFixed(1);

    tilesSvg += `
  <g class="tile t${idx}">
    <rect x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${tileW.toFixed(1)}" height="${tileH}" rx="12" fill="${p.tile}" stroke="${p.border}" stroke-width="1"/>
    ${renderIconSvg(tool.icon, iconX, iconY, iconSize, iconColor, mode)}
    <text x="${(tx + tileW / 2).toFixed(1)}" y="${(ty + 94).toFixed(1)}" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="13" fill="${p.text}">${esc(tool.name)}</text>
  </g>`;
  });

  const tileDelays = tools.map((_, i) => `.t${i}{animation-delay:${(i * 0.065).toFixed(3)}s;}`).join("");
  const fontCss = await getFontFaceCss(regularChars, boldChars);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Tech stack — ${tools.map((t) => t.name).join(", ")}">
  <style>
    ${fontCss}
    .tile { transform-box: fill-box; transform-origin: center; animation: flipTile 12s ease-out infinite backwards; }
    ${tileDelays}
    @keyframes flipTile {
      0% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
      5% { opacity: 1; transform: scaleX(1.04) scaleY(1); }
      7%, 81% { opacity: 1; transform: scaleX(1) scaleY(1); }
      87%, 100% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  ${sectionHeader(p, "stack", subtitle, w)}
  ${tilesSvg}
</svg>`;
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (630 x 360, half width) — Dropping square towers (log scale)
// ---------------------------------------------------------------------------
async function renderStatsCard(mode, data) {
  const w = 630;
  const h = 360;
  const p = config.palette[mode];

  const metrics = [
    { label: "Commits", value: data.stats.commits },
    { label: "PRs", value: data.stats.prs },
    { label: "Issues", value: data.stats.issues },
    { label: "Stars", value: data.stats.stars },
    { label: "Repos", value: data.stats.repos },
  ];

  const maxBlocks = 8;
  const blockSize = 20;
  const blockGap = 4;
  const baseY = 286;
  const colW = (w - 72) / metrics.length; // 111.6px

  let regularChars = "github --summary Sample data ";
  let boldChars = "stats0123456789k.";

  let towersSvg = "";
  let blockCounter = 0;

  metrics.forEach((m, colIdx) => {
    const cx = 36 + colIdx * colW + colW / 2;
    const valStr = formatNum(m.value);
    regularChars += m.label;
    boldChars += valStr;

    // Log scale so small numbers still visibly stack
    const count =
      m.value <= 0
        ? 1
        : Math.min(maxBlocks, Math.max(1, Math.round(Math.log10(m.value + 1) * 2.55)));

    // Subtle empty guide squares behind the tower
    for (let b = 0; b < maxBlocks; b++) {
      const by = baseY - (b + 1) * (blockSize + blockGap);
      towersSvg += `<rect x="${(cx - blockSize / 2).toFixed(1)}" y="${by}" width="${blockSize}" height="${blockSize}" rx="4" fill="${p.squares[0]}"/>`;
    }

    // Active dropping squares
    for (let b = 0; b < count; b++) {
      const by = baseY - (b + 1) * (blockSize + blockGap);
      const shadeIdx =
        m.value === 0
          ? 1
          : Math.min(4, Math.max(1, 1 + Math.floor(((b + 1) / maxBlocks) * 3.8)));
      const delay = (colIdx * 0.14 + b * 0.07).toFixed(2);
      towersSvg += `<rect class="blk" style="animation-delay:${delay}s" x="${(cx - blockSize / 2).toFixed(1)}" y="${by}" width="${blockSize}" height="${blockSize}" rx="4" fill="${p.squares[shadeIdx]}"/>`;
      blockCounter++;
    }

    const numY = baseY - count * (blockSize + blockGap) - 10;
    const numDelay = (colIdx * 0.14 + count * 0.07 + 0.05).toFixed(2);

    towersSvg += `
  <text class="val" style="animation-delay:${numDelay}s" x="${cx.toFixed(1)}" y="${numY}" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="16" fill="${p.text}">${esc(valStr)}</text>
  <text x="${cx.toFixed(1)}" y="${baseY + 26}" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="13" fill="${p.secondary}">${esc(m.label)}</text>`;
  });

  const fontCss = await getFontFaceCss(regularChars, boldChars);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="GitHub Stats">
  <style>
    ${fontCss}
    .blk { animation: dropBlk 11s cubic-bezier(0.22, 1, 0.36, 1) infinite backwards; }
    @keyframes dropBlk {
      0% { opacity: 0; transform: translateY(-34px); }
      6% { opacity: 1; transform: translateY(2px); }
      8%, 81% { opacity: 1; transform: translateY(0); }
      88%, 100% { opacity: 0; transform: translateY(10px); }
    }
    .val { animation: valPop 11s ease-out infinite backwards; }
    @keyframes valPop {
      0% { opacity: 0; transform: translateY(-6px); }
      5%, 80% { opacity: 1; transform: translateY(0); }
      87%, 100% { opacity: 0; transform: translateY(4px); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  ${sectionHeader(p, "stats", "github --summary", w, data.isSample)}
  ${towersSvg}
</svg>`;
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD (630 x 360, half width) — 10x10 grid (1 square = 1%)
// ---------------------------------------------------------------------------
async function renderLanguagesCard(mode, data) {
  const w = 630;
  const h = 360;
  const p = config.palette[mode];
  const isDark = mode === "dark";

  // Consolidate into top 5 + Other, summing to exactly 100 squares
  const raw = (data.languages ?? []).filter((l) => l.percent > 0);
  const top = raw.slice(0, 5);
  const restPct = raw.slice(5).reduce((sum, l) => sum + l.percent, 0);
  const entries = [...top];
  if (restPct >= 0.5) entries.push({ name: "Other", percent: restPct });

  const sumPct = entries.reduce((s, e) => s + e.percent, 0) || 100;
  const exact = entries.map((e) => ({ name: e.name, exact: (e.percent / sumPct) * 100 }));
  const floored = exact.map((e) => ({ ...e, squares: Math.floor(e.exact), rem: e.exact % 1 }));
  let remaining = 100 - floored.reduce((s, e) => s + e.squares, 0);
  [...floored]
    .sort((a, b) => b.rem - a.rem)
    .slice(0, remaining)
    .forEach((e) => {
      e.squares += 1;
    });

  // Cohesive monotonic palette shades for the 6 language buckets
  const langColors = p.languages ?? (isDark
    ? ["#3B71F0", "#8FB2FF", "#2549A8", "#B3CAFF", "#1B3470", "#4A5A7D"]
    : ["#0A1A3C", "#1E3A8A", "#2F5FD0", "#5F89E8", "#9BB8F7", "#8D9AB5"]);

  const squareColors = [];
  floored.forEach((e, idx) => {
    const col = langColors[idx % langColors.length];
    for (let k = 0; k < e.squares; k++) squareColors.push(col);
  });

  const gOriginX = 36;
  const gOriginY = 78;
  const sq = 21;
  const gap = 4;

  let gridSvg = "";
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gOriginX + c * (sq + gap);
    const y = gOriginY + r * (sq + gap);
    const delay = (i * 0.022).toFixed(3);
    gridSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${p.squares[0]}"/>`;
    gridSvg += `<rect class="lsq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${squareColors[i] ?? p.squares[1]}"/>`;
  }

  let regularChars = "top --percent Sample data 0123456789%";
  let boldChars = "languages";

  const legX = 316;
  const legStartY = 92;
  const legRowH = 40;
  let legendSvg = "";

  floored.forEach((e, idx) => {
    const ly = legStartY + idx * legRowH;
    const col = langColors[idx % langColors.length];
    boldChars += e.name;
    const pctStr = `${e.squares}%`;
    const delay = (0.25 + idx * 0.14).toFixed(2);
    legendSvg += `
  <g class="leg" style="animation-delay:${delay}s">
    <rect x="${legX}" y="${ly - 12}" width="14" height="14" rx="3.5" fill="${col}"/>
    <text x="${legX + 24}" y="${ly}" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="14" fill="${p.text}">${esc(e.name)}</text>
    <text x="${w - 36}" y="${ly}" text-anchor="end" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="14" fill="${p.secondary}">${esc(pctStr)}</text>
    ${idx < floored.length - 1 ? `<line x1="${legX}" y1="${ly + 15}" x2="${w - 36}" y2="${ly + 15}" stroke="${p.border}" stroke-width="1"/>` : ""}
  </g>`;
  });

  const fontCss = await getFontFaceCss(regularChars, boldChars);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Top Languages">
  <style>
    ${fontCss}
    .lsq { transform-box: fill-box; transform-origin: center; animation: sqFill 12s ease-out infinite backwards; }
    @keyframes sqFill {
      0% { opacity: 0; transform: scale(0.3); }
      4% { opacity: 1; transform: scale(1.08); }
      6%, 80% { opacity: 1; transform: scale(1); }
      87%, 100% { opacity: 0; transform: scale(0.35); }
    }
    .leg { animation: legIn 12s ease-out infinite backwards; }
    @keyframes legIn {
      0% { opacity: 0; transform: translateX(8px); }
      6%, 82% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(6px); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  ${sectionHeader(p, "languages", "top --percent", w, data.isSample)}
  ${gridSvg}
  ${legendSvg}
</svg>`;
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (1280 x 284) — Full year graph + longest streak lighting up
// ---------------------------------------------------------------------------
async function renderStreakCard(mode, data) {
  const w = 1280;
  const h = 284;
  const p = config.palette[mode];
  const isDark = mode === "dark";

  const contrib = data.contributions;
  const weeks = contrib.weeks.slice(-53);
  const longestStart = contrib.longestStreak?.start;
  const longestEnd = contrib.longestStreak?.end;

  // Build ordered index of longest streak dates so they light up day-by-day!
  const flatDays = weeks.flat();
  const longestOrder = new Map();
  let seq = 0;
  for (const day of flatDays) {
    if (longestStart && longestEnd && day.date >= longestStart && day.date <= longestEnd) {
      longestOrder.set(day.date, seq++);
    }
  }

  const maxDayCount = Math.max(4, ...flatDays.map((d) => d.count));
  const levelFor = (c) => {
    if (c <= 0) return 0;
    const ratio = c / maxDayCount;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  const gX = 36;
  const gY = 98;
  const sq = 12;
  const gap = 3.2;
  const pitch = sq + gap;

  let monthLabels = "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let lastMonth = -1;
  let calSvg = "";

  const streakGlowColor = p.streakGlow ?? (isDark ? "#8FB2FF" : "#12275C");
  const streakStroke = p.streakStroke ?? (isDark ? "#F1F5F9" : "#050D1F");

  weeks.forEach((week, wi) => {
    const wx = gX + wi * pitch;
    const firstDate = week[0]?.date;
    if (firstDate) {
      const m = Number(firstDate.split("-")[1]) - 1;
      if (m !== lastMonth && wi < weeks.length - 2) {
        lastMonth = m;
        monthLabels += `<text x="${wx.toFixed(1)}" y="${gY - 12}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="11.5" fill="${p.secondary}">${months[m]}</text>`;
      }
    }

    week.forEach((day, di) => {
      const dy = gY + di * pitch;
      const lvl = levelFor(day.count);
      calSvg += `<rect x="${wx.toFixed(1)}" y="${dy.toFixed(1)}" width="${sq}" height="${sq}" rx="2.5" fill="${p.squares[0]}"/>`;

      if (lvl > 0) {
        const weekDelay = (wi * 0.025).toFixed(3);
        calSvg += `<rect class="csq" style="animation-delay:${weekDelay}s" x="${wx.toFixed(1)}" y="${dy.toFixed(1)}" width="${sq}" height="${sq}" rx="2.5" fill="${p.squares[lvl]}"/>`;
      }

      if (longestOrder.has(day.date)) {
        const order = longestOrder.get(day.date);
        const sDelay = (1.65 + order * 0.075).toFixed(3);
        calSvg += `<rect class="ssq" style="animation-delay:${sDelay}s" x="${(wx - 0.5).toFixed(1)}" y="${(dy - 0.5).toFixed(1)}" width="${sq + 1}" height="${sq + 1}" rx="3" fill="${streakGlowColor}" stroke="${streakStroke}" stroke-width="1"/>`;
      }
    });
  });

  // Legend below graph
  const legY = gY + 7 * pitch + 24;
  let legendSvg = `<text x="${gX}" y="${legY + 10}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="11.5" fill="${p.secondary}">Less</text>`;
  p.squares.forEach((col, i) => {
    legendSvg += `<rect x="${gX + 38 + i * 16}" y="${legY}" width="11" height="11" rx="2.5" fill="${col}"/>`;
  });
  legendSvg += `<text x="${gX + 38 + 5 * 16 + 6}" y="${legY + 10}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="11.5" fill="${p.secondary}">More</text>`;

  // Highlight legend item
  const hiX = gX + 190;
  legendSvg += `<rect x="${hiX}" y="${legY}" width="11" height="11" rx="2.5" fill="${streakGlowColor}" stroke="${streakStroke}" stroke-width="1"/>`;
  legendSvg += `<text x="${hiX + 18}" y="${legY + 10}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="11.5" fill="${p.secondary}">Longest streak highlight</text>`;

  // Right side summary panel
  const panelX = 876;
  const panelW = w - panelX - 36;
  const totalStr = String(contrib.total);
  const longestLen = `${contrib.longestStreak?.length ?? 0} days`;
  const longestRange =
    contrib.longestStreak?.length > 0
      ? `${formatShortDate(longestStart)} – ${formatShortDate(longestEnd)}`
      : "No streak yet";
  const currentLen = `${contrib.currentStreak?.length ?? 0} days`;
  const currentRange =
    contrib.currentStreak?.length > 0
      ? `${formatShortDate(contrib.currentStreak.start)} – ${formatShortDate(contrib.currentStreak.end)}`
      : "Start today";

  const statsPanel = `
  <line x1="${panelX - 20}" y1="74" x2="${panelX - 20}" y2="${h - 28}" stroke="${p.border}" stroke-width="1"/>
  <g class="statRow" style="animation-delay:0.5s">
    <text x="${panelX}" y="94" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="12" fill="${p.secondary}">TOTAL CONTRIBUTIONS</text>
    <text x="${panelX}" y="124" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="26" fill="${p.text}">${esc(totalStr)}</text>
    <text x="${panelX + panelW}" y="120" text-anchor="end" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="12" fill="${p.secondary}">past 12 months</text>
  </g>
  <line x1="${panelX}" y1="142" x2="${panelX + panelW}" y2="142" stroke="${p.border}" stroke-width="1"/>
  <g class="statRow" style="animation-delay:1.6s">
    <text x="${panelX}" y="164" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="12" fill="${p.secondary}">LONGEST STREAK</text>
    <text x="${panelX}" y="192" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="22" fill="${p.accent}">${esc(longestLen)}</text>
    <text x="${panelX + panelW}" y="190" text-anchor="end" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="12" fill="${p.secondary}">${esc(longestRange)}</text>
  </g>
  <line x1="${panelX}" y1="208" x2="${panelX + panelW}" y2="208" stroke="${p.border}" stroke-width="1"/>
  <g class="statRow" style="animation-delay:1.9s">
    <text x="${panelX}" y="230" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="12" fill="${p.secondary}">CURRENT STREAK</text>
    <text x="${panelX}" y="256" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="20" fill="${p.text}">${esc(currentLen)}</text>
    <text x="${panelX + panelW}" y="254" text-anchor="end" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="12" fill="${p.secondary}">${esc(currentRange)}</text>
  </g>`;

  const regularChars =
    "contributions --year Sample data Less More Longest streak highlight TOTAL CONTRIBUTIONS LONGEST STREAK CURRENT STREAK past 12 months JanFebMarAprMayJunJulAugSepOctNovDec0123456789–—NoStarttodaye " +
    longestRange +
    currentRange;
  const boldChars = "streak0123456789 days" + totalStr + longestLen + currentLen;
  const fontCss = await getFontFaceCss(regularChars, boldChars);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Contribution Streak — ${esc(totalStr)} contributions">
  <style>
    ${fontCss}
    .csq { transform-box: fill-box; transform-origin: center; animation: calIn 14s ease-out infinite backwards; }
    @keyframes calIn {
      0% { opacity: 0; transform: scale(0.4); }
      4%, 83% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.4); }
    }
    .ssq { transform-box: fill-box; transform-origin: center; animation: streakLit 14s ease-out infinite backwards; }
    @keyframes streakLit {
      0% { opacity: 0; transform: scale(0.5); }
      3% { opacity: 1; transform: scale(1.25); }
      6%, 82% { opacity: 1; transform: scale(1); }
      88%, 100% { opacity: 0; transform: scale(0.5); }
    }
    .statRow { animation: rowFade 14s ease-out infinite backwards; }
    @keyframes rowFade {
      0% { opacity: 0; transform: translateY(6px); }
      5%, 83% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(4px); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  ${sectionHeader(p, "streak", "contributions --year", w, data.isSample)}
  ${monthLabels}
  ${calSvg}
  ${legendSvg}
  ${statsPanel}
</svg>`;
}

// ---------------------------------------------------------------------------
// 7. PROJECTS HEADER (1280 x 68) + 4 PROJECT CARDS (630 x 210 each)
// ---------------------------------------------------------------------------
async function renderProjectsHeaderCard(mode) {
  const w = 1280;
  const h = 68;
  const p = config.palette[mode];

  let squaresSvg = "";
  for (let i = 0; i < 8; i++) {
    const sx = w - 36 - (8 - i) * 16 + 4;
    const shade = p.squares[1 + (i % 4)];
    squaresSvg += `<rect class="ph" style="animation-delay:${(i * 0.08).toFixed(2)}s" x="${sx}" y="28" width="12" height="12" rx="2.5" fill="${shade}"/>`;
  }

  const fontCss = await getFontFaceCss("ls ~/projects", "projects");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Projects">
  <style>
    ${fontCss}
    .ph { transform-box: fill-box; transform-origin: center; animation: phPop 11s ease-out infinite backwards; }
    @keyframes phPop {
      0% { opacity: 0; transform: scale(0.3); }
      5%, 82% { opacity: 1; transform: scale(1); }
      88%, 100% { opacity: 0; transform: scale(0.3); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  ${sectionHeader(p, "projects", "ls ~/projects", w)}
  ${squaresSvg}
</svg>`;
}

async function renderProjectCard(mode, project, idx) {
  const w = 630;
  const h = 210;
  const p = config.palette[mode];

  const descLines = wrapText(project.description, 52, 2);
  const tags = (project.tags ?? []).slice(0, 3);

  let regularChars = project.language + " " + descLines.join("") + tags.join("") + "->";
  let boldChars = project.name;

  // Top-right 4-square pixel motif
  let miniSq = "";
  for (let i = 0; i < 4; i++) {
    const mx = w - 32 - (4 - i) * 14;
    const delay = (idx * 0.11 + i * 0.08).toFixed(2);
    miniSq += `<rect class="psq" style="animation-delay:${delay}s" x="${mx}" y="30" width="10" height="10" rx="2" fill="${p.squares[i + 1]}"/>`;
  }

  // Tags on bottom-right
  let tagsSvg = "";
  let cursorX = w - 32;
  for (let i = tags.length - 1; i >= 0; i--) {
    const tag = tags[i];
    const tw = Math.max(54, tag.length * 7.6 + 22);
    cursorX -= tw;
    tagsSvg += `
    <rect x="${cursorX.toFixed(1)}" y="152" width="${tw.toFixed(1)}" height="26" rx="6" fill="${p.tile}" stroke="${p.border}" stroke-width="1"/>
    <text x="${(cursorX + tw / 2).toFixed(1)}" y="169" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="11.5" fill="${p.secondary}">${esc(tag)}</text>`;
    cursorX -= 8;
  }

  const baseDelay = (idx * 0.11).toFixed(2);
  const fontCss = await getFontFaceCss(regularChars, boldChars);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(project.name)} — ${esc(project.description)}">
  <style>
    ${fontCss}
    .pc { animation: pcIn 12s ease-out infinite backwards; animation-delay: ${baseDelay}s; }
    @keyframes pcIn {
      0% { opacity: 0; transform: translateY(10px); }
      7%, 82% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(6px); }
    }
    .psq { transform-box: fill-box; transform-origin: center; animation: psqPop 12s ease-out infinite backwards; }
    @keyframes psqPop {
      0% { opacity: 0; transform: scale(0.2); }
      6%, 82% { opacity: 1; transform: scale(1); }
      88%, 100% { opacity: 0; transform: scale(0.2); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  <g class="pc">
    <rect x="32" y="30" width="12" height="12" rx="3" fill="${p.accent}"/>
    <text x="54" y="41.5" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="18.5" fill="${p.text}">${esc(project.name)}</text>
    ${miniSq}
    ${descLines
      .map(
        (line, li) =>
          `<text x="32" y="${88 + li * 24}" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="14" fill="${p.secondary}">${esc(line)}</text>`
      )
      .join("\n    ")}
    <line x1="32" y1="138" x2="${w - 32}" y2="138" stroke="${p.border}" stroke-width="1"/>
    <rect x="32" y="159" width="11" height="11" rx="3" fill="${project.languageColor ?? p.accent}"/>
    <text x="52" y="169" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="13" fill="${p.text}">${esc(project.language)}</text>
    ${tagsSvg}
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// 8. LINKS CARDS (4 x 305 x 92)
// ---------------------------------------------------------------------------
async function renderLinkCard(mode, link, idx) {
  const w = 305;
  const h = 92;
  const p = config.palette[mode];
  const delay = (idx * 0.14).toFixed(2);

  const fontCss = await getFontFaceCss(link.handle, link.label);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(link.label)} — ${esc(link.handle)}">
  <style>
    ${fontCss}
    .lk { transform-box: fill-box; transform-origin: center; animation: lkIn 11s ease-out infinite backwards; animation-delay: ${delay}s; }
    @keyframes lkIn {
      0% { opacity: 0; transform: scale(0.92) translateY(6px); }
      7%, 82% { opacity: 1; transform: scale(1) translateY(0); }
      89%, 100% { opacity: 0; transform: scale(0.94) translateY(4px); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  <g class="lk">
    <rect x="18" y="20" width="52" height="52" rx="12" fill="${p.tile}" stroke="${p.border}" stroke-width="1"/>
    ${renderIconSvg(link.icon, 31, 33, 26, p.accent, mode)}
    <text x="86" y="42" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="16" fill="${p.text}">${esc(link.label)}</text>
    <text x="86" y="64" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="12" fill="${p.secondary}">${esc(link.handle)}</text>
    <rect x="${w - 26}" y="18" width="8" height="8" rx="2" fill="${p.squares[3]}"/>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD (1280 x 116) — git push origin main + square bar + Everything up-to-date
// ---------------------------------------------------------------------------
async function renderFooterCard(mode) {
  const w = 1280;
  const h = 116;
  const p = config.palette[mode];

  const totalSquares = 38;
  const sq = 16;
  const gap = 4.5;
  const barX = 36;
  const barY = 68;

  let barSvg = "";
  for (let i = 0; i < totalSquares; i++) {
    const x = barX + i * (sq + gap);
    const shadeIdx = Math.min(4, 1 + Math.floor((i / totalSquares) * 3.8));
    const delay = (0.35 + i * 0.045).toFixed(3);
    barSvg += `<rect x="${x.toFixed(1)}" y="${barY}" width="${sq}" height="${sq}" rx="3.5" fill="${p.squares[0]}"/>`;
    barSvg += `<rect class="fb" style="animation-delay:${delay}s" x="${x.toFixed(1)}" y="${barY}" width="${sq}" height="${sq}" rx="3.5" fill="${p.squares[shadeIdx]}"/>`;
  }

  const cmd = "$ git push origin main";
  const status = "Everything up-to-date";
  const fontCss = await getFontFaceCss(status, cmd);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="git push origin main — Everything up-to-date">
  <style>
    ${fontCss}
    .fb { transform-box: fill-box; transform-origin: center; animation: barFill 11s ease-out infinite backwards; }
    @keyframes barFill {
      0% { opacity: 0; transform: scale(0.3); }
      4% { opacity: 1; transform: scale(1.08); }
      6%, 81% { opacity: 1; transform: scale(1); }
      88%, 100% { opacity: 0; transform: scale(0.35); }
    }
    .done { animation: doneIn 11s ease-out infinite backwards; animation-delay: 2.15s; }
    @keyframes doneIn {
      0% { opacity: 0; transform: translateX(8px); }
      5%, 78% { opacity: 1; transform: translateX(0); }
      85%, 100% { opacity: 0; transform: translateX(4px); }
    }
    ${REDUCED_MOTION_CSS}
  </style>
  ${cardChrome(w, h, p)}
  <text x="36" y="45" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="16" fill="${p.text}"><tspan fill="${p.accent}">$</tspan> git push origin main</text>
  ${barSvg}
  <g class="done">
    <rect x="${w - 252}" y="${barY + 2}" width="12" height="12" rx="3" fill="${p.accent}"/>
    <text x="${w - 36}" y="${barY + 13}" text-anchor="end" font-family="'JetBrains Mono', monospace" font-weight="400" font-size="14.5" fill="${p.text}">${esc(status)}</text>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// README.md Writer (uses <picture> with prefers-color-scheme)
// ---------------------------------------------------------------------------
function pictureTag(name, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img alt="${esc(alt)}" src="profile/cards/${name}-dark.svg" width="${width}"></picture>`;
}

function writeReadme() {
  const projects = config.projects;
  const links = config.links.slice(0, 4);

  const projectLink = (i) =>
    `<a href="${esc(projects[i].url)}">${pictureTag(`project-${i}`, `${projects[i].name} — ${projects[i].description}`, "49%")}</a>`;

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = [projectLink(i)];
    if (i + 1 < projects.length) pair.push(projectLink(i + 1));
    projectRows.push(`<p align="center">\n  ${pair.join("\n  ")}\n</p>`);
  }

  const socialLink = (i) =>
    `<a href="${esc(links[i].url)}">${pictureTag(`link-${i}`, `${links[i].label} (${links[i].handle})`, "23%")}</a>`;

  const md = `<p align="center">
  ${pictureTag("header", `${config.shortName} — ${config.role}`, "100%")}
</p>

<p align="center">
  ${pictureTag("about", `About ${config.shortName} — git log`, "100%")}
</p>

<p align="center">
  ${pictureTag("stack", `Tech stack — ${config.stack.map((s) => s.name).join(", ")}`, "100%")}
</p>

<p align="center">
  ${pictureTag("stats", `${config.username} GitHub stats`, "49%")}
  ${pictureTag("languages", `${config.username} top programming languages`, "49%")}
</p>

<p align="center">
  ${pictureTag("streak", `${config.username} GitHub contribution calendar and streak`, "100%")}
</p>

<p align="center">
  ${pictureTag("projects-header", "Featured projects", "100%")}
</p>

${projectRows.join("\n\n")}

<p align="center">
  ${links.map((_, i) => socialLink(i)).join("\n  ")}
</p>

<p align="center">
  ${pictureTag("footer", "git push origin main — Everything up-to-date", "100%")}
</p>
`;

  fs.writeFileSync(README_PATH, md, "utf8");
}

// ---------------------------------------------------------------------------
// Main Build Pipeline
// ---------------------------------------------------------------------------
async function main() {
  fs.mkdirSync(CARDS_DIR, { recursive: true });
  const data = loadGithubData();
  const portraitGrid = await processPortraitGrid();

  const modes = ["dark", "light"];
  const generated = [];

  for (const mode of modes) {
    const writes = [
      ["header", await renderHeaderCard(mode, portraitGrid)],
      ["about", await renderAboutCard(mode)],
      ["stack", await renderStackCard(mode)],
      ["stats", await renderStatsCard(mode, data)],
      ["languages", await renderLanguagesCard(mode, data)],
      ["streak", await renderStreakCard(mode, data)],
      ["projects-header", await renderProjectsHeaderCard(mode)],
      ["footer", await renderFooterCard(mode)],
    ];

    for (let i = 0; i < config.projects.length; i++) {
      writes.push([`project-${i}`, await renderProjectCard(mode, config.projects[i], i)]);
    }
    for (let i = 0; i < Math.min(4, config.links.length); i++) {
      writes.push([`link-${i}`, await renderLinkCard(mode, config.links[i], i)]);
    }

    for (const [name, svg] of writes) {
      const filePath = path.join(CARDS_DIR, `${name}-${mode}.svg`);
      fs.writeFileSync(filePath, svg, "utf8");
      generated.push(filePath);
    }
  }

  writeReadme();
  console.log(
    `Rendered ${generated.length} SVG cards (${data.isSample ? "sample data" : "live GitHub data"}) and updated README.md.`
  );
}

if (import.meta.main) {
  await main();
}
