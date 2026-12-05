/* ============================================================================ */
/* tests/t_genres.js — §42: TRANG THỂ LOẠI (/the-loai/)                          */
/*   · shell tĩnh có khối GENRES:START/END (in sẵn lúc build) + dòng phụ #gSub   */
/*     khớp registry thật; sidebar (NAV cz-app) có mục “Thể loại” nhóm Danh sách */
/*   · registry KHÔNG có thể loại ⇒ một dòng “chưa bộ nào được phân loại”        */
/*   · registry có thể loại ⇒ mỗi thể loại một thẻ: tên, ĐÚNG số bộ (gộp chữ     */
/*     hoa/thường theo CZ.fold), link /?genre=<tên>, bìa bộ mới nhất, “mới nhất”  */
/*     là bộ mới nhất; nhiều bộ xếp trước; mục nav đang active                    */
/* ============================================================================ */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { page, dataFetch } = require('./mk');
const ROOT = path.join(__dirname, '..');
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const ok = (c, m) => { if (!c) errors.push(m); };

(async () => {
  const out = {};
  const shell = fs.readFileSync(path.join(ROOT, 'the-loai/index.html'), 'utf8');
  const LIB = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/registry.json'), 'utf8')).lib;
  const hasGenre = LIB.some(n => n.genre && (Array.isArray(n.genre) ? n.genre.length : String(n.genre).trim()));

  /* ---------- 1. shell tĩnh ---------- */
  const m = /<!--GENRES:START-->\n([\s\S]*?)\n<!--GENRES:END-->/.exec(shell);
  out.shell = {
    moc: !!m,
    sub: (/id="gSub"[^>]*>([^<]*)</.exec(shell) || [, ''])[1],
    khoi: m ? m[1].trim().slice(0, 80) : '',
    title: /<title>Thể loại · ssochuz library<\/title>/.test(shell),
    desc: /name="description" content="[^"]*thể loại/i.test(shell),
    canonical: /rel="canonical" href="https:\/\/ssochuz\.pages\.dev\/the-loai\/"/.test(shell),
    css: /href="\/cz\.css\?v=\d+[a-z]\d"/.test(shell),
    js: /src="\/cz-genres\.js\?v=\d+[a-z]\d"/.test(shell),
    lang: /<html lang="vi"/.test(shell)
  };
  ok(out.shell.moc, 'the-loai/index.html phải có khối <!--GENRES:START-->…<!--GENRES:END--> (build_og in sẵn vào đây)');
  ok(out.shell.title && out.shell.desc && out.shell.canonical && out.shell.lang, 'shell thiếu title/description/canonical/lang');
  ok(out.shell.css && out.shell.js, 'shell phải nạp /cz.css và /cz-genres.js với ?v=');
  if (!hasGenre) ok(/chưa bộ nào được phân loại/i.test(out.shell.khoi) && /chưa có thể loại nào/i.test(out.shell.sub),
    'registry thật chưa có thể loại ⇒ khối tĩnh phải là dòng trống + #gSub “Chưa có thể loại nào…” (chạy npm run og) — thấy ' + JSON.stringify(out.shell));
  else ok(/class="gcard"/.test(out.shell.khoi), 'registry đã có thể loại ⇒ khối tĩnh phải in sẵn thẻ (chạy npm run og)');

  /* ---------- 2. registry thật (hiện chưa có thể loại) ---------- */
  const p0 = page('the-loai/index.html', { url: 'https://ssochuz.pages.dev/the-loai/', fetch: dataFetch() });
  await wait(900);
  const d0 = p0.doc;
  out.rong = {
    loi: p0.errors.slice(0, 3),
    dong: [...d0.querySelectorAll('#genreList li')].map(li => li.className + '|' + li.textContent.trim().replace(/\s+/g, ' ')).slice(0, 3),
    sub: (d0.querySelector('#gSub') || {}).textContent,
    nav: !!d0.querySelector('#czNav a[data-k="genres"][href="/the-loai/"]'),
    navNhom: ((d0.querySelector('#czNav a[data-k="genres"]') || {}).closest ? d0.querySelector('#czNav a[data-k="genres"]').closest('.nav-grp') : null) ? (d0.querySelector('#czNav a[data-k="genres"]').closest('.nav-grp').querySelector('.nav-cap') || {}).textContent : '',
    navOn: !!d0.querySelector('#czNav a[data-k="genres"].on[aria-current="page"]'),
    hdr: !!d0.querySelector('#hdr nav, #hdr [role="banner"], #hdr a'),
    ftr: !!d0.querySelector('#ftr a'),
    h1: (d0.querySelector('h1') || {}).textContent
  };
  ok(out.rong.loi.length === 0, 'trang chạy không lỗi JS: ' + out.rong.loi.join(' | '));
  ok(out.rong.nav && out.rong.navOn, 'sidebar phải có mục “Thể loại” → /the-loai/ và đang active (aria-current) ở chính trang này');
  ok(out.rong.navNhom === 'Danh sách', 'mục Thể loại thuộc nhóm “Danh sách” (thấy “' + out.rong.navNhom + '”)');
  ok(out.rong.hdr && out.rong.ftr && out.rong.h1 === 'Thể loại', 'có header/footer từ mountShell và đúng một h1 “Thể loại”');
  if (!hasGenre) ok(out.rong.dong.length === 1 && /^gempty\|/.test(out.rong.dong[0]) && /chưa có thể loại nào/i.test(out.rong.sub || ''),
    'chưa có thể loại ⇒ một dòng trống, không lưới ô rỗng (thấy ' + JSON.stringify(out.rong.dong) + ')');
  p0.win.close();

  /* ---------- 3. registry trồng thể loại ---------- */
  const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/registry.json'), 'utf8'));
  const byNew = reg.lib.filter(n => parseInt(n.chapters, 10) > 0).sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
  const pick = i => byNew[i] || reg.lib[i];
  /* “Học đường” và “học đường” phải gộp làm một; “Ngôn tình” 3 bộ xếp trước “Hài hước” 1 bộ */
  pick(0).genre = ['Ngôn tình', 'Học đường'];
  pick(1).genre = ['ngôn tình', 'học đường'];
  pick(2).genre = 'Ngôn tình, Hài hước';
  pick(3).genre = ['Hài hước'];
  pick(4).genre = '';
  const base = dataFetch({ slides: 2 });
  const fetchG = (url, opt) => String(url).includes('/data/registry.json')
    ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(reg), text: () => Promise.resolve(JSON.stringify(reg)) })
    : base(url, opt);
  const p1 = page('the-loai/index.html', { url: 'https://ssochuz.pages.dev/the-loai/', fetch: fetchG });
  await wait(900);
  const d1 = p1.doc;
  const cards = [...d1.querySelectorAll('#genreList a.gcard')];
  out.co = {
    loi: p1.errors.slice(0, 3),
    sub: (d1.querySelector('#gSub') || {}).textContent,
    the: cards.map(a => ({
      ten: (a.querySelector('b') || {}).textContent,
      n: ((a.querySelector('.gmeta .n') || {}).textContent || ''),
      meta: ((a.querySelector('.gmeta') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
      href: a.getAttribute('href'),
      bia: !!a.querySelector('.gth img'),
      khoi: !!a.querySelector('.gnoimg'),
      title: a.getAttribute('title')
    }))
  };
  const t = out.co.the;
  ok(out.co.loi.length === 0, 'trang (có thể loại) chạy không lỗi JS: ' + out.co.loi.join(' | '));
  ok(t.length === 3, 'ba thể loại sau khi gộp chữ hoa/thường (thấy ' + t.length + '): ' + t.map(x => x.ten).join('|'));
  ok(t[0] && t[0].ten === 'Ngôn tình' && t[0].n === '3', '“Ngôn tình” (3 bộ, kể cả “ngôn tình”) xếp trước, đúng số: ' + JSON.stringify(t[0]));
  const byName = n => t.find(x => x.ten === n);
  ok(byName('Học đường') && byName('Học đường').n === '2', '“Học đường” gộp với “học đường” thành 2 bộ: ' + JSON.stringify(byName('Học đường')));
  ok(byName('Hài hước') && byName('Hài hước').n === '2', '“Hài hước” 2 bộ (mảng lẫn chuỗi “A, B”): ' + JSON.stringify(byName('Hài hước')));
  ok(t.map(x => x.ten).join('|') === 'Ngôn tình|Hài hước|Học đường', 'nhiều bộ xếp trước, cùng số thì theo tên tiếng Việt: ' + t.map(x => x.ten).join('|'));
  ok(t.every(x => x.href === '/?genre=' + encodeURIComponent(x.ten)), 'mỗi thẻ là link /?genre=<tên>: ' + t.map(x => x.href).join(' '));
  ok(t.every(x => /mới nhất /.test(x.meta)), 'dòng phụ phải kèm “mới nhất <bộ mới nhất>”: ' + t.map(x => x.meta).join(' | '));
  ok(t[0] && t[0].bia && /mới nhất /.test(t[0].meta) && (t[0].meta.indexOf(pick(0).title) >= 0 || t[0].meta.indexOf(pick(1).title) >= 0 || t[0].meta.indexOf(pick(2).title) >= 0),
    'thẻ có bìa 40×60 của bộ mới nhất có ảnh + “mới nhất” là tên bộ mới nhất: ' + JSON.stringify(t[0]));
  ok(/^3 thể loại · \d+ bộ truyện/.test(out.co.sub || ''), '#gSub đếm “3 thể loại · N bộ truyện…” (thấy ' + out.co.sub + ')');
  ok(d1.querySelectorAll('#genreList .gempty').length === 0, 'có thể loại thì không còn dòng trống');
  p1.win.close();

  out.errors = errors.slice(0, 8);
  console.log(JSON.stringify(out, null, 1));
  assert.ok(errors.length === 0, errors.join('\n - '));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
