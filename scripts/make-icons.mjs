import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const outDir = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(outDir, { recursive: true });

function iconSvg({ inset = 0, rounded = false } = {}) {
  const s = 512;
  const radius = rounded ? 112 : 0;
  const scale = (s - inset * 2) / s;
  const tx = inset;
  const ty = inset;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
    <rect width="512" height="512" rx="${radius}" fill="#2845E8"/>
    <circle cx="430" cy="88" r="170" fill="#3A56F0" opacity=".55"/>
    <circle cx="64" cy="456" r="130" fill="#1F36BF" opacity=".65"/>
    <g transform="translate(${tx} ${ty}) scale(${scale})">
      <path d="M132 362V162L256 290L380 162V362" fill="none" stroke="#F8F6EF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="398" cy="116" r="48" fill="#FF5A3C" stroke="#111A2C" stroke-width="14"/>
      <rect x="92" y="414" width="140" height="18" rx="9" fill="#F6C445"/>
    </g>
  </svg>`;
}

const master = iconSvg({ rounded: false });
const maskable = iconSvg({ inset: 86 });
const favicon = iconSvg({ rounded: true });
fs.writeFileSync(path.join(outDir, "icon.svg"), master);
fs.writeFileSync(path.join(outDir, "favicon.svg"), favicon);

await sharp(Buffer.from(master)).resize(192, 192).png().toFile(path.join(outDir, "icon-192.png"));
await sharp(Buffer.from(master)).resize(512, 512).png().toFile(path.join(outDir, "icon-512.png"));
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile(path.join(outDir, "maskable-512.png"));
await sharp(Buffer.from(master)).resize(180, 180).png().toFile(path.join(outDir, "apple-touch-icon.png"));
await sharp(Buffer.from(favicon)).resize(32, 32).png().toFile(path.join(outDir, "favicon-32.png"));
console.log("Icons written to", outDir);
