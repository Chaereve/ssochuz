#!/usr/bin/env node
/* ============================================================================
   gen.mjs — dựng index.html tĩnh 100% cho mockup “Mới cập nhật” vòng 127.
   Chạy:  node gen.mjs > index.html
   -----------------------------------------------------------------------------
   Vòng 127: chốt hướng “Kiểu 2 · cờ MỚI inline” (r126) nhưng bản trước còn THÔ
   (cờ nhấc lệch dòng bằng translate, chữ 8px quá nhỏ, chấm ngăn cách dính chữ,
   khoảng cách không đều). Vòng này tinh chỉnh thành 3 bản hoàn thiện:
   2a cờ son đặc · 2b chấm sáng (đề xuất) · 2c viền mềm.
   Vẫn tĩnh 100% — một tệp HTML, không iframe, không fetch.
   ========================================================================== */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');

/* ---- dữ liệu thật -------------------------------------------------------- */
const reg = JSON.parse(readFileSync(join(ROOT, 'data', 'registry.json'), 'utf8'));

/* FNV-1a 32-bit — cùng thuật toán với src/shared/cover-mirror.js */
function coverKey(url) {
  const s = String(url == null ? '' : url);
  const bytes = new TextEncoder().encode(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}
function coverUrl(n) {
  const t = String(n.thumb || '');
  return /^https?:\/\//i.test(t) ? '/assets/covers/' + coverKey(t) + '.webp' : t;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}
/* y hệt src/cz-app.js */
function dateShort(s) {
  if (!s) return '—';
  const x = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s);
  if (isNaN(x)) return String(s);
  return x.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}
function timeAgo(s) {
  const x = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s).getTime();
  if (!x || isNaN(x)) return '—';
  const diff = Date.now() - x, day = 864e5;
  if (diff < 3600e3) return 'vừa xong';
  if (diff < day) return Math.floor(diff / 3600e3) + ' giờ trước';
  if (diff < 30 * day) return Math.floor(diff / day) + ' ngày trước';
  return dateShort(s);
}
const chOf = (n) => parseInt(n.chapters, 10) || 0;
const whoOf = (n) => n.author || n.couple || '';

/* “vừa lên chương” ⇒ chỉ lấy bộ đã có chương, mới nhất trước — luật renderNew() */
const pick = (reg.lib || [])
  .filter((n) => n && n.slug && chOf(n) > 0)
  .sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')) || (chOf(b) - chOf(a)))
  .slice(0, 8);
const feat = pick[0], side = pick.slice(1);

/* ---- mảnh HTML ----------------------------------------------------------- */
const imgTag = (n) => {
  const src = coverUrl(n);
  return src
    ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`
    : '';
};

/* badge — b = 1 | 2 | 3 — ba BẢN TINH CHỈNH của “cờ MỚI inline”:
   2a · cờ son đặc (chip nhỏ, dứt khoát)
   2b · chấm sáng + chữ (tinh tế, hiện đại) — đề xuất
   2c · viền mềm (nhẹ nhàng, thanh lịch)                                          */
function badge(b, num) {
  const flag = b === 1 ? '<i class="f-s">Mới</i>'
    : b === 2 ? '<i class="f-d">Mới</i>'
    : '<i class="f-p">Mới</i>';
  return `<b class="chap">Chương ${num}</b>${flag}`;
}
const stamp = () => '';

function metaOf(n, b) {
  return `<div class="meta">${badge(b, chOf(n))}<span class="sep"></span><span class="tm">${esc(timeAgo(n.updated))}</span></div>`;
}

function featCard(n, b, opt = {}) {
  return `<a class="feat" href="#" onclick="return false">
    <span class="cv">${imgTag(n)}${stamp(b)}</span>
    <span class="tx">${opt.tag === false ? '' : '<span class="tag">Vừa cập nhật</span>'}
      <h3>${esc(n.title)}</h3>
      <span class="who">${esc(whoOf(n))}</span>
      ${opt.syn && n.syn ? `<span class="syn">${esc(n.syn)}</span>` : ''}
      ${metaOf(n, b)}
    </span></a>`;
}
function sideRow(n, b) {
  return `<a class="srow" href="#" onclick="return false">
    <span class="cv">${imgTag(n)}${stamp(b)}</span>
    <span class="tx"><b>${esc(n.title)}</b>
      <span class="who">${esc(whoOf(n))}</span>
      ${metaOf(n, b)}
    </span></a>`;
}

/* bố cục C · tạp chí — dùng cho khung thiết bị */
function magSection(b) {
  return `<div class="wrap"><section class="fsec">
    <div class="sechead"><h2>Mới cập nhật</h2><span class="cnt">${pick.length} bộ · 1 nêu bật</span>
      <a class="more" href="#" onclick="return false">Cả thư viện ›</a></div>
    <div class="mag">
      ${featCard(feat, b, { syn: true })}
      <div class="side">${side.map((n) => sideRow(n, b)).join('')}</div>
    </div>
  </section></div>`;
}

/* khung thiết bị — .dev-canvas là “viewport” thật cho container queries */
function device(name, w, inner) {
  return `<figure class="dev" data-w="${w}">
    <figcaption class="dev-cap"><span class="dev-name">${name}</span><span class="dev-w">${w} px</span></figcaption>
    <div class="dev-screen"><div class="dev-canvas" style="width:${w}px">${inner}</div></div>
  </figure>`;
}

/* bảng so badge — mẫu to, không qua khung thiết bị */
function specCol(no, name, rec, desc, b, points) {
  return `<article class="spec${rec ? ' spec-rec' : ''}">
    <header class="spec-h">
      <span class="spec-no">Bản ${no}</span>
      ${rec ? '<span class="spec-tag">đề xuất</span>' : ''}
      <h3>${name}</h3>
    </header>
    <p class="spec-desc">${desc}</p>
    <div class="spec-stage">
      <p class="spec-lab">Thẻ nêu bật</p>
      <div class="spec-card">
        <span class="cv">${imgTag(feat)}${stamp(b)}</span>
        <span class="tx"><b class="t">${esc(feat.title)}</b>
          <span class="who">${esc(whoOf(feat))}</span>
          ${metaOf(feat, b)}</span>
      </div>
      <p class="spec-lab">Dòng gọn</p>
      <div class="spec-row">
        <span class="cv">${imgTag(side[0])}${stamp(b)}</span>
        <span class="tx"><b class="t">${esc(side[0].title)}</b>
          ${metaOf(side[0], b)}</span>
      </div>
    </div>
    <ul class="spec-k">${points.map((p, i) =>
      `<li><span class="n">${String(i + 1).padStart(2, '0')}</span><span>${p}</span></li>`).join('')}</ul>
  </article>`;
}

/* ---- CSS ----------------------------------------------------------------- */
const CSS = `/* ===== tokens lấy đúng từ src/cz.css ===== */
:root {
  --bg: #14110e; --bg2: #1a1613; --surf: #1e1915; --surf2: #262019; --surf3: #322a20;
  --txt: #f2ebe0; --mut: #a89d8d; --dim: #8a8174;
  --acc: #e0859b; --acc-soft: rgba(224, 133, 155, .12); --ok: #74c69b;
  --bd: rgba(255, 240, 220, .13); --bd2: rgba(255, 240, 220, .3); --bd-soft: rgba(255, 240, 220, .07);
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, "Times New Roman", serif;
  --sans: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --r-sm: 4px; --r: 6px; --r-lg: 10px; --r-xl: 14px;
  --ease: cubic-bezier(.22, 1, .36, 1); --t-fast: .15s;
}
*, *::before, *::after { box-sizing: border-box; }
html { background: var(--bg); }
body { margin: 0; color: var(--txt); font: 15px/1.6 var(--sans); }

/* ===== khung trang mockup ===== */
.page { max-width: 1280px; margin: 0 auto; padding: 46px 28px 90px; }
.kick { margin: 0 0 14px; font: 700 11px/1 var(--mono); letter-spacing: .16em;
  text-transform: uppercase; color: var(--acc); }
h1 { margin: 0 0 14px; font: 700 40px/1.12 var(--serif); letter-spacing: -.015em; }
.lede { margin: 0 0 22px; max-width: 78ch; color: var(--mut); font-size: 15.5px; }
.lede b { color: var(--txt); font-weight: 650; }

.status { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; }
.pill { display: inline-flex; align-items: center; gap: 7px; padding: 6px 13px;
  border: 1px solid var(--bd); border-radius: 999px; background: var(--surf);
  color: var(--mut); font-size: 12.5px; font-weight: 600; }
.pill.ok { border-color: rgba(116, 198, 155, .4); color: var(--ok); }
.pill.ask { border-color: rgba(224, 133, 155, .5); color: var(--acc); }
.pill::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }

.shead { display: flex; align-items: baseline; gap: 16px; flex-wrap: wrap;
  margin: 58px 0 6px; padding-top: 22px; border-top: 1px solid var(--bd); }
.shead .no { font: 700 12px/1 var(--mono); letter-spacing: .14em; color: var(--acc); }
.shead h2 { margin: 0; font: 700 25px/1.2 var(--serif); letter-spacing: -.012em; }
.shead .pick { margin-left: auto; font: 600 11px/1 var(--mono); letter-spacing: .1em;
  text-transform: uppercase; color: var(--dim); }
.sub { margin: 0 0 26px; color: var(--mut); font-size: 14px; max-width: 86ch; }
.sub b { color: var(--txt); font-weight: 650; }

/* ===== khung thiết bị ===== */
.devs { display: grid; gap: 18px; }
.devs.g3 { grid-template-columns: minmax(0, 1.55fr) minmax(0, .9fr) 390px; }
.devs.g2 { grid-template-columns: minmax(0, 1.7fr) 390px; }
@media (max-width: 1180px) { .devs.g3 { grid-template-columns: minmax(0, 1.4fr) 360px; }
  .devs.g3 .dev:last-child { grid-column: 1 / -1; max-width: 390px; } }
@media (max-width: 860px) { .devs.g3, .devs.g2 { grid-template-columns: minmax(0, 1fr); }
  .devs.g3 .dev:last-child { max-width: none; } }
.dev { margin: 0; min-width: 0; border: 1px solid var(--bd); border-radius: var(--r-xl);
  background: var(--bg2); overflow: hidden; }
.dev-cap { display: flex; align-items: center; gap: 10px; padding: 9px 14px;
  border-bottom: 1px solid var(--bd); }
.dev-name { font: 700 10.5px/1 var(--mono); letter-spacing: .12em; text-transform: uppercase;
  color: var(--mut); }
.dev-w { margin-left: auto; font: 600 10px/1 var(--mono); letter-spacing: .08em; color: var(--dim);
  border: 1px solid var(--bd); border-radius: 4px; padding: 3px 7px; }
.dev-screen { overflow-x: auto; overflow-y: hidden; background: var(--bg); }
.dev-canvas { transform-origin: top left; }

/* ===== bảng so badge (mẫu to) ===== */
.cmp { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
@media (max-width: 1020px) { .cmp { grid-template-columns: minmax(0, 1fr); } }
.spec { display: flex; flex-direction: column; min-width: 0;
  border: 1px solid var(--bd); border-radius: var(--r-xl); background: var(--surf); overflow: hidden; }
.spec-rec { border-color: rgba(224, 133, 155, .5); box-shadow: 0 0 0 1px rgba(224, 133, 155, .18); }
.spec-h { display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 16px 18px 0; }
.spec-no { font: 700 10.5px/1 var(--mono); letter-spacing: .12em; text-transform: uppercase;
  color: var(--acc); }
.spec-tag { margin-left: auto; padding: 3px 8px; border-radius: 999px;
  background: var(--acc-soft); color: var(--acc); font: 700 10px/1.6 var(--mono);
  letter-spacing: .08em; text-transform: uppercase; }
.spec-h h3 { flex-basis: 100%; margin: 8px 0 0; font: 700 19px/1.25 var(--serif); }
.spec-desc { margin: 8px 18px 0; color: var(--mut); font-size: 13px; line-height: 1.6; }
.spec-stage { margin: 16px 0 0; padding: 18px; background: var(--bg2);
  border-top: 1px solid var(--bd); border-bottom: 1px solid var(--bd); }
.spec-lab { margin: 14px 0 8px; font: 700 9.5px/1 var(--mono); letter-spacing: .12em;
  text-transform: uppercase; color: var(--dim); }
.spec-lab:first-child { margin-top: 0; }
.spec-card { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 14px;
  align-items: start; }
.spec-card .cv { position: relative; width: 84px; aspect-ratio: 2 / 3; border-radius: 8px;
  overflow: hidden; border: 1px solid var(--bd); background: var(--surf2); }
.spec-card .cv img { width: 100%; height: 100%; object-fit: cover; display: block; }
.spec-card .t { display: block; font: 700 16px/1.3 var(--serif); letter-spacing: -.01em; }
.spec-card .who { display: block; margin-top: 4px; font-size: 12px; color: var(--mut); }
.spec-row { display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 12px;
  align-items: center; }
.spec-row .cv { position: relative; width: 52px; aspect-ratio: 2 / 3; border-radius: 6px;
  overflow: hidden; border: 1px solid var(--bd); background: var(--surf2); }
.spec-row .cv img { width: 100%; height: 100%; object-fit: cover; display: block; }
.spec-row .t { display: block; font-size: 14px; font-weight: 650; line-height: 1.35;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spec-k { margin: 0; padding: 14px 18px 18px; list-style: none; display: grid; gap: 8px;
  margin-top: auto; }
.spec-k li { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 8px;
  color: var(--mut); font-size: 12.5px; line-height: 1.55; }
.spec-k .n { font: 700 10px/1.8 var(--mono); color: var(--acc); }

/* ===== dòng meta + cờ MỚI (em-based ⇒ mẫu to nhỏ đều đẹp) ===== */
.meta { display: flex; align-items: center; gap: .55em; margin-top: .8em; min-width: 0;
  font-size: 13px; line-height: 1; }
.spec-stage .meta { font-size: 17px; margin-top: 12px; }
.meta .tm { font-size: .8em; color: var(--dim); font-variant-numeric: tabular-nums;
  white-space: nowrap; }
.meta .sep { width: 3px; height: 3px; border-radius: 50%; background: var(--bd2); flex: none; }

/* link chương — màu nhấn, gạch chân mềm khi trỏ */
.chap { color: var(--acc); font-weight: 650; letter-spacing: .005em; text-decoration: none;
  border-bottom: 1px solid transparent; transition: border-color var(--t-fast) var(--ease); }
.feat:hover .chap, .srow:hover .chap, .spec-card:hover .chap, .spec-row:hover .chap {
  border-bottom-color: color-mix(in srgb, var(--acc) 55%, transparent); }

/* 2a · CỜ SON ĐẶC — chip nhỏ, dứt khoát */
.f-s { font-style: normal; display: inline-flex; align-items: center; height: 1.28em;
  padding: 0 .62em; border-radius: 4px; color: #fff;
  font-size: .68em; font-weight: 800; letter-spacing: .12em; text-transform: uppercase;
  background: linear-gradient(180deg, #d9728a, #b23a52);
  box-shadow: 0 1px 5px rgba(178, 58, 82, .42); }

/* 2b · CHẤM SÁNG + CHỮ — tinh tế, hiện đại (đề xuất) */
.f-d { font-style: normal; display: inline-flex; align-items: center; gap: .52em;
  color: var(--acc); font-size: .68em; font-weight: 800; letter-spacing: .15em;
  text-transform: uppercase; }
.f-d::before { content: ""; width: .52em; height: .52em; border-radius: 50%;
  background: var(--acc); box-shadow: 0 0 6px rgba(224, 133, 155, .9);
  animation: mPulse 2.4s var(--ease) infinite; }
@keyframes mPulse { 0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: .55; transform: scale(.72); } }
@media (prefers-reduced-motion: reduce) { .f-d::before { animation: none; } }

/* 2c · VIỀN MỀM — pill viền nhẹ, nền trong suốt */
.f-p { font-style: normal; display: inline-flex; align-items: center; height: 1.55em;
  padding: 0 .72em; border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--acc) 38%, var(--bd));
  background: color-mix(in srgb, var(--acc) 9%, transparent);
  color: var(--acc); font-size: .66em; font-weight: 700; letter-spacing: .12em;
  text-transform: uppercase; }

.cv { font-size: 13px; position: relative; }
.spec-card .cv, .spec-row .cv { font-size: 16px; }

/* ===== nội dung mô phỏng trang thật (bên trong khung thiết bị) ===== */
.wrap { padding: 24px 28px 32px; }
.sechead { display: flex; align-items: baseline; gap: 12px; margin-bottom: 20px;
  padding-bottom: 12px; border-bottom: 1px solid var(--bd); }
.sechead h2 { margin: 0; font: 700 20px/1.2 var(--serif); letter-spacing: -.012em; }
.sechead .cnt { font: 600 10px/1 var(--mono); letter-spacing: .11em; text-transform: uppercase;
  color: var(--dim); }
.sechead .more { margin-left: auto; color: var(--mut); font-size: 12.5px; text-decoration: none; }
.sechead .more:hover { color: var(--acc); }

.mag { display: grid; grid-template-columns: 1.05fr 1fr; gap: 16px 36px; align-items: start; }
.feat { display: grid; grid-template-columns: 172px minmax(0, 1fr); gap: 18px;
  text-decoration: none; color: inherit; padding: 2px 0; }
.feat .cv { width: 172px; aspect-ratio: 2 / 3; border-radius: var(--r-lg);
  overflow: hidden; border: 1px solid var(--bd); background: var(--surf2); }
.feat .cv img { width: 100%; height: 100%; object-fit: cover; display: block;
  transition: transform .4s var(--ease); }
.feat:hover .cv img { transform: scale(1.04); }
.feat .tag { display: inline-block; margin: 1px 0 8px; padding: 2px 8px;
  border: 1px solid var(--acc); border-radius: var(--r-sm); color: var(--acc);
  font: 700 9px/1.6 var(--mono); letter-spacing: .13em; text-transform: uppercase; }
.feat h3 { margin: 0; font: 700 21px/1.25 var(--serif); letter-spacing: -.012em;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
  transition: color var(--t-fast) var(--ease); }
.feat:hover h3 { color: var(--acc); }
.feat .who { display: block; margin-top: 6px; font-size: 12px; color: var(--mut); }
.feat .syn { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden; margin: 10px 0 0; font-size: 12.5px; line-height: 1.6; color: var(--dim); }

.side { display: grid; }
.srow { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 13px;
  align-items: center; padding: 10px 6px 10px 2px; border-bottom: 1px solid var(--bd-soft);
  border-radius: 8px; text-decoration: none; color: inherit;
  transition: background-color var(--t-fast) var(--ease); }
.srow:hover { background: rgba(255, 240, 220, .03); }
.srow .cv { width: 40px; aspect-ratio: 2 / 3; border-radius: 5px; overflow: hidden;
  border: 1px solid var(--bd); background: var(--surf2); }
.srow .cv img { width: 100%; height: 100%; object-fit: cover; display: block; }
.srow b { display: block; font-size: 13px; font-weight: 650; line-height: 1.35;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: color var(--t-fast) var(--ease); }
.srow:hover b { color: var(--acc); }
.srow .who { display: block; margin-top: 1px; font-size: 11px; color: var(--dim);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.srow .meta { margin-top: 4px; }

/* breakpoint THẬT của site — container queries bám bề ngang từng khung */
.dev-canvas { container-type: inline-size; }
@container (max-width: 880px) {
  .mag { grid-template-columns: minmax(0, 1fr); gap: 18px; }
}
@container (max-width: 430px) {
  .wrap { padding: 16px 14px 24px; }
  .feat { grid-template-columns: 122px minmax(0, 1fr); gap: 14px; }
  .feat .cv { width: 122px; }
  .feat h3 { font-size: 17px; }
  .feat .syn { display: none; }
  .sechead h2 { font-size: 18px; }
}

/* ===== nguyên tắc chung + footer ===== */
.rules { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px;
  grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (max-width: 860px) { .rules { grid-template-columns: minmax(0, 1fr); } }
.rules li { display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 10px;
  padding: 13px 15px; background: var(--surf); border: 1px solid var(--bd); border-radius: var(--r-lg); }
.rules .n { font: 700 10.5px/1.8 var(--mono); color: var(--acc); }
.rules b { display: block; font-size: 13.5px; margin-bottom: 2px; }
.rules span.t { color: var(--mut); font-size: 12.5px; line-height: 1.55; }

footer { margin-top: 60px; padding-top: 22px; border-top: 1px solid var(--bd);
  color: var(--dim); font-size: 13.5px; line-height: 1.7; }
footer b { color: var(--txt); }
footer code { font: 400 12px/1 var(--mono); color: var(--txt); background: var(--surf2);
  padding: 2px 6px; border-radius: 4px; }`;

/* ---- JS tùy chọn: co khung thiết bị cho vừa màn hình --------------------- */
const JS = `(function () {
  try {
    function fit(dev) {
      var w = +dev.getAttribute('data-w') || 1180;
      var screen = dev.querySelector('.dev-screen');
      var canvas = dev.querySelector('.dev-canvas');
      if (!screen || !canvas) return;
      var avail = screen.clientWidth;
      if (!avail) return;
      var k = Math.min(1, avail / w);
      canvas.style.transform = 'scale(' + k + ')';
      screen.style.height = Math.round(canvas.offsetHeight * k) + 'px';
    }
    function fitAll() {
      var ds = document.querySelectorAll('.dev');
      for (var i = 0; i < ds.length; i++) fit(ds[i]);
    }
    fitAll();
    window.addEventListener('resize', fitAll);
    window.addEventListener('load', fitAll);
    setTimeout(fitAll, 120);
    setTimeout(fitAll, 600);
  } catch (e) {}
})();`;

/* ---- ghép trang ---------------------------------------------------------- */
const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mới cập nhật · mockup vòng 127</title>
<style>
${CSS}
</style>
</head>
<body>
<div class="page">

  <p class="kick">Mockup vòng 127 · tinh chỉnh kiểu 2 — cờ MỚI inline</p>
  <h1>“Mới cập nhật” — gọt cho hết thô</h1>
  <p class="lede">Bạn chốt hướng <b>“Chương N” link màu nhấn + cờ MỚI cạnh bên</b> (Kiểu 2, vòng 126)
    nhưng còn thô. Bản này gọt lại cho mượt: cờ canh giữa theo dòng (bỏ kiểu nhấc lệch), cỡ chữ
    chuẩn hoá, chấm ngăn cách tách riêng, hover gạch chân mềm. Còn <b>3 bản tinh chỉnh</b> để bạn
    chọn hình dáng cờ ưng nhất.</p>
  <div class="status">
    <span class="pill ok">Bố cục C · kiểu tạp chí — đã chọn</span>
    <span class="pill ok">Kiểu 2 · cờ MỚI inline — đã chốt hướng</span>
    <span class="pill ask">Hình dáng cờ 2a / 2b / 2c — đang chọn</span>
  </div>

  <section>
    <div class="shead"><span class="no">01</span><h2>Bố cục C trên ba kích thước</h2>
      <span class="pick">cờ đề xuất · 2b chấm sáng</span></div>
    <p class="sub">Cùng một nội dung ở <b>Desktop 1180 · Tablet 768 · Mobile 390</b> — tự đổi theo
      đúng breakpoint của site (từ 881px hai cột, từ 880px xếp dọc, từ 430px bìa nhỏ).</p>
    <div class="devs g3">
      ${device('Desktop', 1180, magSection(1))}
      ${device('Tablet', 768, magSection(1))}
      ${device('Mobile', 390, magSection(1))}
    </div>
  </section>

  <section>
    <div class="shead"><span class="no">02</span><h2>Ba bản tinh chỉnh cờ MỚI — so trực tiếp</h2>
      <span class="pick">cùng bộ · cùng cỡ chữ</span></div>
    <p class="sub">Đúng hướng bạn chốt (<b>“Chương N” link màu nhấn + cờ MỚI cạnh bên</b>), nhưng gọt
      hết phần thô của bản trước: cờ không còn nhấc lệch dòng, cỡ chữ chuẩn hoá, chấm ngăn cách tách
      riêng cho thoáng, canh giữa theo dòng. Ba bản chỉ khác <b>hình dáng cờ</b>.</p>
    <div class="cmp">
      ${specCol('2a', 'Cờ son đặc', false,
        'Cờ “MỚI” chip nhỏ nền son đậm, chữ trắng in hoa — dứt khoát, thấy ngay, cùng nhà với huy hiệu “Mới” đang chạy trên site.',
        1,
        ['Rõ ràng nhất trong ba bản.',
         'Đánh đổi: khối màu đậm hơn — “nặng” hơn hai bản còn lại.'])}
      ${specCol('2b', 'Chấm sáng', true,
        'Một chấm son nhấp nháy nhẹ + chữ “MỚI” in hoa thưa — không nền, không viền, chỉ một điểm sáng nhỏ cạnh link chương.',
        2,
        ['Tinh tế nhất — như đèn “trực tiếp” của các app hiện đại.',
         'Đánh đổi: kín đáo, phải nhìn gần mới thấy cờ.'])}
      ${specCol('2c', 'Viền mềm', false,
        'Cờ “MỚI” pill viền son mờ, nền trong suốt — nằm giữa hai bản trên: đủ rõ mà vẫn nhẹ.',
        3,
        ['Cân bằng nhất giữa rõ ràng và thanh lịch.',
         'Đánh đổi: không có điểm nhấn thật sự nào nổi lên.'])}
    </div>

    <div class="shead" style="margin-top:44px"><span class="no">02b</span>
      <h2>Ba bản trong danh sách thật</h2>
      <span class="pick">desktop + mobile</span></div>
    <p class="sub">Mỗi bản xem ở cả hai khổ: desktop 1180 và mobile 390.</p>

    <p class="spec-lab" style="margin:0 0 10px">2a · Cờ son đặc</p>
    <div class="devs g2">
      ${device('Desktop', 1180, magSection(1))}
      ${device('Mobile', 390, magSection(1))}
    </div>

    <p class="spec-lab" style="margin:34px 0 10px">2b · Chấm sáng — đề xuất</p>
    <div class="devs g2">
      ${device('Desktop', 1180, magSection(2))}
      ${device('Mobile', 390, magSection(2))}
    </div>

    <p class="spec-lab" style="margin:34px 0 10px">2c · Viền mềm</p>
    <div class="devs g2">
      ${device('Desktop', 1180, magSection(3))}
      ${device('Mobile', 390, magSection(3))}
    </div>
  </section>

  <section>
    <div class="shead"><span class="no">03</span><h2>Nguyên tắc chung</h2></div>
    <p class="sub">Áp dụng cho cả ba kiểu badge.</p>
    <ul class="rules">
      <li><span class="n">A</span><span><b>“vừa lên Chương N”</b><span class="t">Thay cho “Ch. N” — phần thông tin bạn đã chốt.</span></span></li>
      <li><span class="n">B</span><span><b>Chỉ lấy bộ đã có chương</b><span class="t">Bộ chưa ra chương nào đã có chỗ riêng ở “Sắp ra mắt”.</span></span></li>
      <li><span class="n">C</span><span><b>Dữ liệu thật</b><span class="t">${pick.length} bộ mới cập nhật nhất của registry, bìa sao lưu, đúng thứ tự site.</span></span></li>
      <li><span class="n">D</span><span><b>Không thêm màu mới</b><span class="t">Số chương dùng đúng màu nhấn son đỏ; vẫn chỉ chữ, bìa, đường kẻ tóc.</span></span></li>
      <li><span class="n">E</span><span><b>Mobile cùng cấu trúc</b><span class="t">Cùng bố cục, đổi theo breakpoint thật — không tràn ngang ở 390px.</span></span></li>
      <li><span class="n">F</span><span><b>Trang này là bản tĩnh</b><span class="t">Không iframe, không fetch — những lỗi “không thấy gì” của bản trước không còn đường xảy ra.</span></span></li>
    </ul>
  </section>

  <footer>
    Chốt giúp mình bản <b>2a / 2b / 2c</b> (hoặc trộn — ví dụ “2b nhưng bỏ nhấp nháy”,
    “2a đổi màu nhạt hơn”, “2c bo tròn hơn”).
    Chốt xong mình ghép vào <code>renderNew()</code> trong <code>src/cz-home.js</code> + CSS
    <code>src/cz.css</code>, chạy test trang chủ rồi build. <b>Site thật chưa đụng tới.</b>
  </footer>
</div>
<script>
${JS}
</script>
</body>
</html>
`;

process.stdout.write(html);
