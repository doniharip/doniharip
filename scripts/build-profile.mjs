// Mengambil data publik GitHub lalu membuat README.md dan assets/profile/*.svg.
// Jalankan: node scripts/build-profile.mjs   (GITHUB_TOKEN opsional)
import { mkdirSync, writeFileSync } from "node:fs";

const USER = "doniharip";
const SKIP = [`${USER}/${USER}`, `${USER}/custom-github-profile`]; // repo profil ini sendiri
const W = 840;
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif`;
const themes = {
  light: { text: "#1f2328", muted: "#59636e", line: "#d1d9e0", levels: ["#ebedf0", "#f6d3c5", "#eba98f", "#d97757", "#a34a2c"], eye: "#1f1a18" },
  dark: { text: "#f0f6fc", muted: "#9198a1", line: "#3d444d", levels: ["#1c2128", "#53301f", "#8a4a33", "#d97757", "#f5b59d"], eye: "#1f1a18" },
};
const LANG = { TypeScript: "#3178c6", JavaScript: "#f1e05a", HTML: "#e34c26", CSS: "#663399", Python: "#3572a5", Solidity: "#aa6746", Go: "#00add8", Rust: "#dea584", PHP: "#4f5d95", Java: "#b07219" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const num = (n) => n.toLocaleString("id-ID");
const tgl = (iso, year = true) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${+d} ${MONTHS[m - 1]}${year ? ` ${y}` : ""}`; };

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

async function topRepos() {
  const tally = {};
  for (let page = 1; page <= 10; page++) { // pencarian GitHub dibatasi 1000 hasil
    const { items } = await get(`https://api.github.com/search/commits?q=author:${USER}&sort=author-date&per_page=100&page=${page}`);
    for (const c of items) tally[c.repository.full_name] = (tally[c.repository.full_name] ?? 0) + 1;
    if (items.length < 100) break;
  }
  for (const s of SKIP) delete tally[s];
  const repos = await Promise.all(Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(async ([full, commits]) => ({ ...(await get(`https://api.github.com/repos/${full}`)), commits })));
  // Jumlah sama: yang paling baru aktif menang.
  return repos.sort((a, b) => b.commits - a.commits || b.pushed_at.localeCompare(a.pushed_at)).slice(0, 3);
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
const CLAWD_CSS = `
.arm{animation:flap .36s step-end infinite}
.la{animation:kick .7s step-end infinite}.lb{animation:kick .7s step-end -.35s infinite}
.eye{transform-box:fill-box;transform-origin:center;animation:blink 4.2s step-end infinite}
@keyframes flap{50%{transform:translateY(-2px)}}
@keyframes kick{50%{transform:translateY(-1px)}}
@keyframes blink{94%{transform:scaleY(.25)}98%{transform:none}}`;

// Terbang di lintasan melengkung tertutup (fx, fy = jumlah ayunan), badan miring mengikuti arah gerak.
function flyer(t, id, { cx, cy, ax, ay, size, dur, at = 0, fx = 1, fy = 2 }) {
  const N = 60;
  let kf = "";
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * 2 * Math.PI;
    const x = cx + ax * Math.sin(fx * a), y = cy + ay * Math.sin(fy * a + 0.6), tilt = 14 * Math.cos(fx * a);
    kf += `${+((i / N) * 100).toFixed(3)}%{transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg)}`;
  }
  return {
    css: `\n.${id}{animation:${id} ${dur}s linear ${(-dur * at).toFixed(2)}s infinite}@keyframes ${id}{${kf}}`,
    svg: `<g class="${id}"><g transform="scale(${size})">${clawd(t)}</g></g>`,
  };
}

const text = (x, y, size, fill, s, extra = "") => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}"${extra && ` ${extra}`}>${esc(s)}</text>`;
const svg = (h, label, css, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" font-family="${FONT}" role="img" aria-label="${esc(label)}"><style>${css}</style>${body}</svg>\n`;

// ---------- gambar ----------
function overview(t, c, label) {
  const top = 156, cell = 12, first = new Date(c.days[0].date + "T00:00Z");
  const col = (d) => Math.floor(((new Date(d + "T00:00Z") - first) / 864e5 + first.getUTCDay()) / 7);
  const cols = col(c.days.at(-1).date) + 1, pitch = (W - cell - 2) / (cols - 1);
  let grid = "", months = "", lastX = -99;
  for (const d of c.days) {
    const x = 1 + col(d.date) * pitch, dow = new Date(d.date + "T00:00Z").getUTCDay();
    grid += `<rect x="${x.toFixed(1)}" y="${(top + dow * pitch).toFixed(1)}" width="${cell}" height="${cell}" rx="2" fill="${t.levels[d.level]}"/>`;
    if (d.date.endsWith("-01") && x - lastX > 40 && x < W - 30) { months += text(x.toFixed(1), top - 12, 15, t.muted, MONTHS[+d.date.slice(5, 7) - 1]); lastX = x; }
  }
  const stats = [
    [num(c.active), "hari aktif"],
    [`${num(c.current)} hari`, "streak saat ini"],
    [`${num(c.longest)} hari`, "streak terpanjang"],
    [num(c.best.count), `terbanyak, ${tgl(c.best.date, false)}`],
  ].map(([v, l], i) => text(1 + i * 212, 324, 26, t.text, v, 'font-weight="600"') + text(1 + i * 212, 348, 16, t.muted, l)).join("");
  // Lima karakter kecil yang menjelajahi seluruh gambar, di belakang teks.
  const f = [
    flyer(t, "a", { cx: 600, cy: 70, ax: 215, ay: 48, size: 2.2, dur: 16, at: 0.1 }),
    flyer(t, "b", { cx: 420, cy: 180, ax: 395, ay: 150, size: 1.8, dur: 34, at: 0.4, fx: 2, fy: 3 }),
    flyer(t, "c", { cx: 420, cy: 210, ax: 390, ay: 62, size: 2.2, dur: 24, at: 0.3, fy: 3 }),
    flyer(t, "d", { cx: 420, cy: 175, ax: -395, ay: 150, size: 1.6, dur: 30, at: 0.85 }),
    flyer(t, "e", { cx: 560, cy: 190, ax: -250, ay: 145, size: 2, dur: 28, at: 0.6, fx: 2, fy: 1 }),
  ];
  return svg(362, label, CLAWD_CSS + f.map((x) => x.css).join(""),
    months + grid + f.map((x) => x.svg).join("") +
    text(0, 52, 38, t.text, `Halo, aku ${USER}`, 'font-weight="600"') +
    text(1, 86, 20, t.muted, `${num(c.total)} kontribusi dalam setahun terakhir`) + stats);
}

function repoRow(t, r, max, label) {
  const name = r.owner.login === USER ? r.name : r.full_name;
  const meta = [r.language, `aktif ${tgl(r.pushed_at)}`].filter(Boolean).join("  ·  ");
  const dot = r.language ? `<circle cx="7" cy="59" r="6" fill="${LANG[r.language] ?? t.muted}"/>` : "";
  return svg(100, label, "",
    `<rect width="${W}" height="1" fill="${t.line}"/>` +
    text(0, 38, 24, t.text, name, 'font-weight="600"') + dot + text(r.language ? 21 : 0, 65, 17, t.muted, meta) +
    text(W, 38, 28, t.text, num(r.commits), 'font-weight="600" text-anchor="end"') + text(W, 63, 16, t.muted, "commit", 'text-anchor="end"') +
    `<rect y="82" width="${W}" height="6" rx="3" fill="${t.levels[0]}"/><rect y="82" width="${Math.max(6, (W * r.commits) / max).toFixed(1)}" height="6" rx="3" fill="#d97757"/>`);
}

// ---------- tulis ----------
const [c, repos] = await Promise.all([contributions(), topRepos()]);
const out = new URL("../assets/profile/", import.meta.url);
mkdirSync(out, { recursive: true });
const picture = (name, alt) => `<picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/profile/${name}-dark.svg">
    <img src="./assets/profile/${name}-light.svg" width="100%" alt="${esc(alt)}">
  </picture>`;

const label = `${num(c.total)} kontribusi dalam setahun terakhir, ${c.active} hari aktif, streak saat ini ${c.current} hari, streak terpanjang ${c.longest} hari`;
const rows = repos.map((r) => `${r.full_name}: ${num(r.commits)} commit`);
for (const [name, t] of Object.entries(themes)) {
  writeFileSync(new URL(`overview-${name}.svg`, out), overview(t, c, label));
  repos.forEach((r, i) => writeFileSync(new URL(`repo-${i + 1}-${name}.svg`, out), repoRow(t, r, repos[0].commits, rows[i])));
}
writeFileSync(new URL("../README.md", import.meta.url), `<!-- Dibuat oleh scripts/build-profile.mjs. Ubah skripnya, bukan file ini. -->
<p>
  ${picture("overview", label)}
</p>

### Repo dengan kontribusi terbanyak

${repos.map((r, i) => `<a href="${r.html_url}">
  ${picture(`repo-${i + 1}`, rows[i])}
</a>`).join("\n")}

<sub>Commit publik sepanjang waktu. Diperbarui ${tgl(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" }))}.</sub>
`);
console.log(label + "\n" + rows.join("\n"));
