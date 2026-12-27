// Mengambil data publik GitHub lalu membuat README.md dan assets/profile/*.svg.
// Jalankan: node scripts/build-profile.mjs   (GITHUB_TOKEN opsional)
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { LOGOS } from "./logos.mjs";

const USER = "doniharip";
const SKIP = [`${USER}/${USER}`, `${USER}/custom-github-profile`]; // repo profil ini sendiri
const W = 840;
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif`;
// levels: warna kalender kontribusi bawaan GitHub
const themes = {
  light: { text: "#1f2328", muted: "#59636e", line: "#d1d9e0", levels: ["#eff2f5", "#aceebb", "#4ac26b", "#2da44e", "#116329"], eye: "#1f1a18" },
  dark: { text: "#f0f6fc", muted: "#9198a1", line: "#3d444d", levels: ["#151b23", "#033a16", "#196c2e", "#2ea043", "#56d364"], eye: "#1f1a18" },
};
const LANG = { TypeScript: "#3178c6", JavaScript: "#f1e05a", HTML: "#e34c26", CSS: "#663399", Python: "#3572a5", Solidity: "#aa6746", Go: "#00add8", Rust: "#dea584", PHP: "#4f5d95", Java: "#b07219" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const num = (n) => n.toLocaleString("en-US");
const tgl = (iso, year = true) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${MONTHS[m - 1]} ${+d}${year ? `, ${y}` : ""}`; };
const plural = (n, word) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;

// ---------- data ----------
async function get(url, json = true) {
  const headers = { "User-Agent": "profile-readme-builder" };
  if (json && process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return json ? res.json() : res.text();
}

async function contributions() {
  const html = await get(`https://github.com/users/${USER}/contributions`, false);
  const counts = {};
  for (const [, id, label] of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)</g))
    counts[id] = parseInt(label.replace(/,/g, ""), 10) || 0; // "No contributions" -> 0
  const days = [...html.matchAll(/<td[^>]*data-date="[^"]+"[^>]*>/g)].map(([td]) => {
    const a = (k) => td.match(new RegExp(`\\b${k}="([^"]*)"`))[1];
    if (!(a("id") in counts)) throw new Error(`Jumlah kontribusi ${a("data-date")} tidak ditemukan`);
    return { date: a("data-date"), level: +a("data-level"), count: counts[a("id")] };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (days.length < 360) throw new Error("Format halaman kontribusi GitHub berubah");

  let run = 0, longest = 0;
  for (const d of days) longest = Math.max(longest, (run = d.count ? run + 1 : 0));
  // Hari ini yang masih kosong belum memutus streak.
  let i = days.length - 1, current = 0;
  if (!days[i].count) i--;
  while (i >= 0 && days[i--].count) current++;
  return {
    days, longest, current,
    total: days.reduce((s, d) => s + d.count, 0),
    active: days.filter((d) => d.count).length,
    best: days.reduce((a, b) => (b.count > a.count ? b : a)),
  };
}

// Bahasa teratas: porsi bahasa di tiap repo, dibobot jumlah commit-ku di repo itu.
async function topTech() {
  const tally = {};
  for (let page = 1; page <= 10; page++) { // pencarian GitHub dibatasi 1000 hasil
    const { items } = await get(`https://api.github.com/search/commits?q=author:${USER}&sort=author-date&per_page=100&page=${page}`);
    for (const c of items) tally[c.repository.full_name] = (tally[c.repository.full_name] ?? 0) + 1;
    if (items.length < 100) break;
  }
  for (const s of SKIP) delete tally[s];
  const score = {};
  let total = 0;
  await Promise.all(Object.entries(tally).map(async ([full, commits]) => {
    const langs = await get(`https://api.github.com/repos/${full}/languages`);
    const bytes = Object.values(langs).reduce((a, b) => a + b, 0);
    if (!bytes) return;
    total += commits;
    for (const [l, b] of Object.entries(langs)) score[l] = (score[l] ?? 0) + (commits * b) / bytes;
  }));
  return Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, v]) => ({ name, pct: Math.round((100 * v) / total) }));
}

// Kalau API GitHub gagal (misalnya kena batas 60 permintaan per jam), pakai hasil terakhir.
async function techOrLast() {
  const file = new URL("./tech-stack.json", import.meta.url);
  try {
    const tech = await topTech();
    writeFileSync(file, JSON.stringify(tech) + "\n");
    return tech;
  } catch (e) {
    console.warn(`Tech stack memakai data terakhir: ${e.message}`);
    return JSON.parse(readFileSync(file, "utf8"));
  }
}

// ---------- karakter Claude ----------
// x = badan, e = mata. Satu piksel berukuran 1 x 2, seperti versi terminalnya.
const BODY = ["..xxxxxxxxxxxx..", "..xxexxxxxxexx..", "..xxxxxxxxxxxx..", "..xxxxxxxxxxxx.."];
function clawd(t) {
  const r = (x, y, w, h, f, c = "") => `<rect${c && ` class="${c}"`} x="${x - 8}" y="${y - 5}" width="${w}" height="${h}" fill="${f}"/>`;
  const o = "#d97757";
  let s = r(2, 0, 12, 8, o);
  BODY.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "e") s += r(x, y * 2, 1, 2, t.eye, "eye"); }));
  s += r(0, 4, 2, 2, o, "arm") + r(14, 4, 2, 2, o, "arm");
  s += r(3, 8, 1, 2, o, "la") + r(5, 8, 1, 2, o, "lb") + r(10, 8, 1, 2, o, "la") + r(12, 8, 1, 2, o, "lb");
  return s;
}
// Logo bahasa; yang belum ada di logos.mjs memakai lingkaran berinisial.
function logo(name) {
  const l = LOGOS[name], color = LANG[name] ?? "#59636e";
  if (!l) return `<circle r="12" fill="${color}"/><text y="5" font-size="14" font-weight="600" text-anchor="middle" fill="#ffffff">${esc(name[0])}</text>`;
  const [fill, m] = l.back ?? [];
  const back = fill ? `<rect x="${m}" y="${m}" width="${24 - 2 * m}" height="${24 - 2 * m}" fill="${fill}"/>` : "";
  return `<g transform="translate(-12 -12)">${back}<path fill="${color}" d="${l.d}"/></g>`;
}
const CLAWD_CSS = `
.arm{animation:flap .36s step-end infinite}
.la{animation:kick .7s step-end infinite}.lb{animation:kick .7s step-end -.35s infinite}
.eye{transform-box:fill-box;transform-origin:center;animation:blink 4.2s step-end infinite}
@keyframes flap{50%{transform:translateY(-2px)}}
@keyframes kick{50%{transform:translateY(-1px)}}
@keyframes blink{94%{transform:scaleY(.25)}98%{transform:none}}`;

// Terbang di lintasan melengkung tertutup (fx, fy = jumlah ayunan), badan miring mengikuti arah gerak.
function flyer(art, id, { cx, cy, ax, ay, size, dur, at = 0, fx = 1, fy = 2 }) {
  const N = 60;
  let kf = "";
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * 2 * Math.PI;
    const x = cx + ax * Math.sin(fx * a), y = cy + ay * Math.sin(fy * a + 0.6), tilt = 14 * Math.cos(fx * a);
    kf += `${+((i / N) * 100).toFixed(3)}%{transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg)}`;
  }
  return {
    css: `\n.${id}{animation:${id} ${dur}s linear ${(-dur * at).toFixed(2)}s infinite}@keyframes ${id}{${kf}}`,
    svg: `<g class="${id}"><g transform="scale(${size})">${art}</g></g>`,
  };
}

const text = (x, y, size, fill, s, extra = "") => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}"${extra && ` ${extra}`}>${esc(s)}</text>`;
const svg = (h, label, css, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" font-family="${FONT}" role="img" aria-label="${esc(label)}"><style>${css}</style>${body}</svg>\n`;

// ---------- gambar ----------
function header(t, c, tech, label) {
  const colW = 260, gap = 30;
  const stack = tech.map(({ name, pct }, i) => {
    const x = i * (colW + gap), color = LANG[name] ?? t.muted;
    return `<circle cx="${x + 7}" cy="163" r="6" fill="${color}"/>` + text(x + 22, 170, 21, t.text, name, 'font-weight="600"') +
      text(x + colW, 170, 17, t.muted, `${pct}%`, 'text-anchor="end"') +
      `<rect x="${x}" y="184" width="${colW}" height="6" rx="3" fill="${t.line}"/><rect x="${x}" y="184" width="${Math.max(6, (colW * pct) / 100).toFixed(1)}" height="6" rx="3" fill="${color}"/>`;
  }).join("");
  const f = [
    flyer(clawd(t), "a", { cx: 600, cy: 60, ax: 215, ay: 40, size: 2.2, dur: 16, at: 0.1 }),
    flyer(logo(tech[0].name), "b", { cx: 420, cy: 105, ax: 395, ay: 82, size: 1.15, dur: 34, at: 0.4, fx: 2, fy: 3 }),
    flyer(logo(tech[1].name), "c", { cx: 500, cy: 100, ax: -315, ay: 80, size: 1.15, dur: 26, at: 0.7, fy: 3 }),
  ];
  return svg(200, label, CLAWD_CSS + f.map((x) => x.css).join(""), f.map((x) => x.svg).join("") +
    text(0, 52, 38, t.text, `Hi, I'm ${USER}`, 'font-weight="600"') +
    text(1, 86, 20, t.muted, `${plural(c.total, "contribution")} in the last year`) +
    text(1, 134, 16, t.muted, "My most used tech stack") + stack);
}

function statsRow(t, c, tech, label) {
  const stats = [
    [num(c.active), "active days"],
    [plural(c.current, "day"), "current streak"],
    [plural(c.longest, "day"), "longest streak"],
    [num(c.best.count), `busiest day, ${tgl(c.best.date, false)}`],
  ].map(([v, l], i) => text(1 + i * 212, 42, 26, t.text, v, 'font-weight="600"') + text(1 + i * 212, 66, 16, t.muted, l)).join("");
  const f = [
    flyer(clawd(t), "a", { cx: 420, cy: 45, ax: 395, ay: 28, size: 2.2, dur: 24, at: 0.2, fy: 3 }),
    flyer(logo(tech[2].name), "b", { cx: 420, cy: 45, ax: -395, ay: 27, size: 1.15, dur: 30, at: 0.55, fy: 5 }),
  ];
  return svg(90, label, CLAWD_CSS + f.map((x) => x.css).join(""), f.map((x) => x.svg).join("") + stats);
}

// README tidak boleh berisi JavaScript, jadi tiap hari adalah gambar sendiri:
// title = tooltip saat hover, link = halaman detail hari itu di GitHub.
function weeks(days) {
  if (new Date(days[0].date + "T00:00Z").getUTCDay()) throw new Error("Kalender GitHub tidak lagi mulai hari Minggu");
  return Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7));
}
function monthsRow(t, cols) {
  let out = "", last = -9;
  cols.forEach((week, i) => {
    const first = week.find((d) => d?.date.endsWith("-01"));
    if (first && i - last > 2 && i < cols.length - 2) { out += text(((i * W) / cols.length + 2).toFixed(1), 13, 13, t.muted, MONTHS[+first.date.slice(5, 7) - 1]); last = i; }
  });
  return svg(17, "Months", "", out);
}
const cellSvg = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 17" width="16" height="17"><rect x="1.5" y="2" width="13" height="13" rx="2.5" fill="${fill}"/></svg>\n`;

// ---------- tulis ----------
const [c, tech] = await Promise.all([contributions(), techOrLast()]);
const out = new URL("../assets/profile/", import.meta.url);
rmSync(out, { recursive: true, force: true }); // seluruh isi folder ini hasil build
mkdirSync(out, { recursive: true });
const DIR = "./assets/profile/";
const picture = (name, attrs) => `<picture><source media="(prefers-color-scheme: dark)" srcset="${DIR}${files[name]}-dark.svg"><img src="${DIR}${files[name]}-light.svg" ${attrs}></picture>`;

const cols = weeks(c.days);
const headLabel = `Hi, I'm ${USER}. ${plural(c.total, "contribution")} in the last year. Tech stack: ${tech.map((x) => `${x.name} ${x.pct}%`).join(", ")}`;
const statLabel = `${plural(c.active, "active day")}, current streak ${plural(c.current, "day")}, longest streak ${plural(c.longest, "day")}, busiest day ${c.best.count} on ${tgl(c.best.date)}`;
// Nama file memuat hash isinya, supaya browser tidak menampilkan versi lama dari cache.
const files = {};
function save(key, draw) {
  const svgs = Object.entries(themes).map(([theme, t]) => [theme, draw(t)]);
  const hash = createHash("sha256").update(svgs.map(([, data]) => data).join("")).digest("hex").slice(0, 8);
  files[key] = `${key}-${hash}`;
  for (const [theme, data] of svgs) writeFileSync(new URL(`${files[key]}-${theme}.svg`, out), data);
}
save("header", (t) => header(t, c, tech, headLabel));
save("months", (t) => monthsRow(t, cols));
save("stats", (t) => statsRow(t, c, tech, statLabel));
themes.light.levels.forEach((_, i) => save(`l${i}`, (t) => cellSvg(t.levels[i])));

const width = `${Math.floor(1e5 / cols.length) / 1e3}%`;
const cell = (d) => {
  if (!d) return "";
  const tip = `${d.count ? plural(d.count, "contribution") : "No contributions"} on ${tgl(d.date)}`;
  return `<a href="https://github.com/${USER}?tab=overview&amp;from=${d.date}&amp;to=${d.date}#js-contribution-activity" title="${tip}">${picture(`l${d.level}`, `width="${width}" align="top" alt="${tip}"`)}</a>`;
};
// h6 dipakai karena tinggi barisnya (17px) pas dengan tinggi kotak.
const grid = Array.from({ length: 7 }, (_, y) => cols.map((w) => cell(w[y])).join("")).join("<br>\n");
const profile = `https://github.com/${USER}`;
writeFileSync(new URL("../README.md", import.meta.url), `<!-- Dibuat oleh scripts/build-profile.mjs. Ubah skripnya, bukan file ini. -->
<a href="${profile}">${picture("header", `width="100%" alt="${esc(headLabel)}"`)}</a>

<h6><a href="${profile}">${picture("months", 'width="100%" align="top" alt=""')}</a><br>
${grid}</h6>

<a href="${profile}">${picture("stats", `width="100%" alt="${esc(statLabel)}"`)}</a>

<sub>Hover a square to see its count, click it for that day's activity. Updated ${tgl(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" }))}.</sub>
`);
console.log(headLabel + "\n" + statLabel);
