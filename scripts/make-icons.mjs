// Genera icone PWA, apple-touch-icon e schermate di avvio iPhone da un SVG originale (piani impilati).
// Uso: node scripts/make-icons.mjs   (riscrive public/icons, public/splash e il blocco splash di index.html)
import sharp from "sharp";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const BLUE = "#0b4ea2";
const BG = "#f4f3ef";

/** Glifo: tre piani isometrici impilati con un segnaposto, centrato in un riquadro 100×100. */
const glyph = (scale = 1) => `
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)">
    <path d="M50 66 L82 52 L50 38 L18 52 Z" fill="#fff" opacity="0.45"/>
    <path d="M50 56 L82 42 L50 28 L18 42 Z" fill="#fff" opacity="0.7"/>
    <path d="M50 46 L82 32 L50 18 L18 32 Z" fill="#fff"/>
    <path d="M50 84 C50 84 40 74 40 68 A10 10 0 0 1 60 68 C60 74 50 84 50 84 Z" fill="#fff"/>
    <circle cx="50" cy="68" r="3.6" fill="${BLUE}"/>
  </g>`;

const iconSvg = ({ rounded = true, scale = 0.82 } = {}) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" ${rounded ? 'rx="22"' : ""} fill="${BLUE}"/>${glyph(scale)}</svg>`);

mkdirSync("public/icons", { recursive: true });
mkdirSync("public/splash", { recursive: true });

const icons = [
  ["icons/icon-192.png", 192, { rounded: false }],
  ["icons/icon-512.png", 512, { rounded: false }],
  ["icons/maskable-512.png", 512, { rounded: false, scale: 0.62 }], // contenuto nella zona sicura (80%)
  ["icons/apple-touch-icon-180.png", 180, { rounded: false }], // iOS applica da solo gli angoli arrotondati
  ["icons/favicon-64.png", 64, { rounded: true }],
];
for (const [file, size, opt] of icons) {
  await sharp(iconSvg(opt), { density: 300 }).resize(size, size).png().toFile(`public/${file}`);
}
writeFileSync("public/icons/favicon.svg", iconSvg({ rounded: true }).toString());

// Schermate di avvio iOS (solo verticale). Dimensioni in pixel fisici e media query per dispositivo.
const DEVICES = [
  { name: "iPhone 15 Pro / 14 Pro / 16", w: 393, h: 852, dpr: 3 },
  { name: "iPhone 15 Pro Max / 14 Pro Max / 16 Plus", w: 430, h: 932, dpr: 3 },
  { name: "iPhone 16 Pro", w: 402, h: 874, dpr: 3 },
  { name: "iPhone 16 Pro Max", w: 440, h: 956, dpr: 3 },
  { name: "iPhone 12–14 / 13 Pro", w: 390, h: 844, dpr: 3 },
  { name: "iPhone 11 / XR", w: 414, h: 896, dpr: 2 },
  { name: "iPhone X / XS / 11 Pro / 12 mini", w: 375, h: 812, dpr: 3 },
  { name: "iPhone SE / 8", w: 375, h: 667, dpr: 2 },
];
const tags = [];
for (const d of DEVICES) {
  const W = d.w * d.dpr;
  const H = d.h * d.dpr;
  const s = Math.round(W * 0.28);
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="100%" height="100%" fill="${BG}"/>
    <svg x="${(W - s) / 2}" y="${(H - s) / 2 - H * 0.04}" width="${s}" height="${s}" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="22" fill="${BLUE}"/>${glyph(0.82)}
    </svg></svg>`);
  const file = `splash/splash-${W}x${H}.png`;
  await sharp(svg).png({ compressionLevel: 9 }).toFile(`public/${file}`);
  tags.push(
    `    <link rel="apple-touch-startup-image" href="${file}" media="(device-width: ${d.w}px) and (device-height: ${d.h}px) and (-webkit-device-pixel-ratio: ${d.dpr}) and (orientation: portrait)" /><!-- ${d.name} -->`,
  );
}

const html = readFileSync("index.html", "utf-8");
const start = "<!-- splash:start -->";
const end = "<!-- splash:end -->";
const block = `${start}\n${tags.join("\n")}\n    ${end}`;
const next = html.includes(start) ? html.replace(new RegExp(`${start}[\\s\\S]*?${end}`), block) : html.replace("</head>", `    ${block}\n  </head>`);
writeFileSync("index.html", next);
console.log(`icone: ${icons.length + 1}, splash: ${DEVICES.length}`);
