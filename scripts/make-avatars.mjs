import fs from "node:fs";
import path from "node:path";

const outDir = path.join(process.cwd(), "public", "demo", "avatars");
fs.mkdirSync(outDir, { recursive: true });

const people = [
  { file: "mina", bg: "#F4C84A", skin: "#E8B18B", hair: "#182033", shirt: "#2447F9", style: "bob", extra: "earring" },
  { file: "mara", bg: "#F3B562", skin: "#D99A6C", hair: "#2A1B16", shirt: "#1F7A68", style: "bun", extra: "earring" },
  { file: "theo", bg: "#B9D9C5", skin: "#6F4630", hair: "#17120F", shirt: "#D85B3E", style: "short", extra: "glasses" },
  { file: "june", bg: "#A9C3E8", skin: "#C98E64", hair: "#231815", shirt: "#F2E7D5", style: "long", extra: "camera" },
  { file: "olive", bg: "#E9D8A6", skin: "#E3AE86", hair: "#5B3523", shirt: "#5A6B3B", style: "curls", extra: "none" },
  { file: "nora", bg: "#F1A7B6", skin: "#B97A55", hair: "#241713", shirt: "#2447F9", style: "curls", extra: "glasses" },
  { file: "cityplot", bg: "#9DD0A8", skin: "#8E5B3D", hair: "#1A1310", shirt: "#F4C84A", style: "cap", extra: "none" },
  { file: "ines", bg: "#C7B9E8", skin: "#E0AB87", hair: "#3B241B", shirt: "#B3425A", style: "bob", extra: "none" },
  { file: "markus", bg: "#F0C38E", skin: "#E7B693", hair: "#7A4B2A", shirt: "#2E5A6B", style: "short", extra: "beard" },
  { file: "bookfair", bg: "#2447F9", skin: "#E7B693", hair: "#172033", shirt: "#F4C84A", style: "cap", extra: "glasses" },
  { file: "lena", bg: "#F6D2A8", skin: "#E2AE88", hair: "#151515", shirt: "#7A4FA3", style: "long", extra: "glasses" },
  { file: "ben", bg: "#B7DCE3", skin: "#C68B63", hair: "#2C1C14", shirt: "#D85B3E", style: "curls", extra: "beard" },
  { file: "rosa", bg: "#F3B7A5", skin: "#D99B73", hair: "#1D1614", shirt: "#3C7A5A", style: "bun", extra: "glasses" },
];

function hair(style, color) {
  switch (style) {
    case "bob":
      return `<path d="M51 101c0-37 21-59 49-59s49 22 49 59v31c-7-4-12-14-14-29-12 7-22 10-35 10s-23-3-35-10c-2 15-7 25-14 29z" fill="${color}"/>
      <path d="M62 68c11-15 24-21 41-21 19 0 33 8 42 25-13-6-27-9-43-9-15 0-28 2-40 5z" fill="${color}"/>`;
    case "bun":
      return `<circle cx="100" cy="39" r="21" fill="${color}"/>
      <path d="M55 100c0-34 19-54 45-54s45 20 45 54c-8-9-16-20-19-33-12 4-29 5-50 0-4 13-12 24-21 33z" fill="${color}"/>`;
    case "short":
      return `<path d="M54 93c0-31 18-50 46-50 28 0 46 19 46 50-8-10-16-18-23-23-10 7-27 11-47 8-6 4-14 9-22 15z" fill="${color}"/>`;
    case "long":
      return `<path d="M48 104c0-39 22-61 52-61s52 22 52 61v60c-9-3-15-12-17-28-2-19-1-35-6-48-12 7-24 10-31 10s-19-3-31-10c-5 13-4 29-6 48-2 16-8 25-17 28z" fill="${color}"/>
      <path d="M65 62c10-13 22-19 37-19 17 0 31 7 41 23-14-5-27-8-41-8-13 0-25 1-37 4z" fill="${color}"/>`;
    case "curls":
      return `<g fill="${color}"><circle cx="65" cy="66" r="20"/><circle cx="87" cy="49" r="23"/><circle cx="114" cy="49" r="23"/><circle cx="136" cy="68" r="20"/><circle cx="54" cy="88" r="14"/><circle cx="146" cy="88" r="14"/></g>
      <path d="M66 77c8-11 20-17 34-17s26 6 34 17c-11-5-22-8-34-8s-23 3-34 8z" fill="${color}"/>`;
    case "cap":
      return `<path d="M56 83c0-27 18-45 44-45s44 18 44 45v4H56z" fill="${color}"/><path d="M52 83h74c9 0 14 4 14 9H48c0-5 1-9 4-9z" fill="${color}"/><circle cx="100" cy="38" r="5" fill="${color}"/>`;
    default:
      return "";
  }
}

function extra(kind, skin, bg) {
  switch (kind) {
    case "earring":
      return `<circle cx="62" cy="112" r="5" fill="${bg}"/><circle cx="138" cy="112" r="5" fill="${bg}"/>`;
    case "glasses":
      return `<g fill="none" stroke="#182033" stroke-width="3.4" opacity=".9"><rect x="66" y="90" width="29" height="24" rx="9"/><rect x="105" y="90" width="29" height="24" rx="9"/><path d="M95 100h10M57 98l9 3M143 98l-9 3"/></g>`;
    case "beard":
      return `<path d="M64 104c2 27 17 43 36 43s34-16 36-43c-7 11-16 19-36 19s-29-8-36-19z" fill="#2A1B16" opacity=".92"/><path d="M80 111c6-4 14-4 20 0-6 6-14 6-20 0z" fill="#F1D6C2"/>`;
    case "camera":
      return `<g transform="translate(126 126)"><rect x="0" y="0" width="36" height="25" rx="5" fill="#182033"/><circle cx="18" cy="12.5" r="8" fill="#F4C84A"/><circle cx="18" cy="12.5" r="4" fill="#182033"/><rect x="6" y="-4" width="11" height="6" rx="2" fill="#182033"/></g>`;
    default:
      return "";
  }
}

function build(p) {
  const { bg, skin, hair: hairColor, shirt, style, extra: accessory } = p;
  const dark = "#2B1D18";
  const hasGlasses = accessory === "glasses";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
  <rect width="200" height="200" fill="${bg}"/>
  <circle cx="164" cy="42" r="30" fill="#ffffff" opacity=".22"/>
  <circle cx="28" cy="154" r="38" fill="#ffffff" opacity=".16"/>
  <path d="M24 200c3-35 31-56 76-56s73 21 76 56z" fill="${shirt}"/>
  <path d="M84 140h32v20c-8 10-24 10-32 0z" fill="${skin}"/>
  <path d="M81 140h38v10c-11 8-27 8-38 0z" fill="${skin}" opacity=".82"/>
  ${hair(style, hairColor)}
  <ellipse cx="100" cy="99" rx="37" ry="43" fill="${skin}"/>
  <path d="M62 97c0-27 16-46 38-46 20 0 36 15 38 40-10-10-22-16-38-16-14 0-27 8-38 22z" fill="${hairColor}"/>
  ${style === "cap" ? "" : `<path d="M63 91c1-25 16-43 37-43 9 0 16 2 22 6-10 0-24 4-38 19-7 7-14 13-21 18z" fill="${hairColor}"/>`}
  ${hasGlasses ? "" : `<circle cx="84" cy="101" r="3.6" fill="${dark}"/><circle cx="116" cy="101" r="3.6" fill="${dark}"/>`}
  <path d="M78 92c4-4 9-5 14-3M108 89c5-2 10-1 14 3" stroke="${hairColor}" stroke-width="3.2" stroke-linecap="round" fill="none" opacity=".8"/>
  <path d="M100 104c-1 5-3 8-5 10 2 2 5 3 8 2" stroke="${dark}" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".45"/>
  <path d="M88 122c7 6 17 6 24 0" stroke="${dark}" stroke-width="3.4" stroke-linecap="round" fill="none"/>
  <circle cx="73" cy="116" r="6" fill="#E8756A" opacity=".28"/>
  <circle cx="127" cy="116" r="6" fill="#E8756A" opacity=".28"/>
  ${extra(accessory, skin, bg)}
</svg>`;
}

for (const p of people) {
  fs.writeFileSync(path.join(outDir, `${p.file}.svg`), build(p));
}
console.log(`Wrote ${people.length} avatars to ${outDir}`);
