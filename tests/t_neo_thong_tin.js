/* ============================================================================
   ĐÍCH NEO #thong-tin — nhãn "+N" trên thẻ phải THẬT SỰ đưa người đọc tới
   ----------------------------------------------------------------------------
   Lỗi tìm ra 05/12/2026 khi rà toàn trang trước khi merge:

     Nhãn "+N" trên thẻ trang chủ dẫn tới /truyen/<slug>/#thong-tin, và chú
     thích trong mã ghi "nơi này là đích của nhãn +N". Nhưng KHÔNG có phần tử
     nào mang id "thong-tin" — mã chỉ đọc location.hash để MỞ TAB, còn trình
     duyệt thì không có đích neo nên KHÔNG CUỘN. Người bấm "+N" được hứa "xem
     ở phần Thông tin" nhưng bị thả ở đầu trang.

   Vì sao khó thấy: trang truyện có hai lớp.
     1. truyen.html — vỏ dùng chung.
     2. truyen/<slug>/index.html — 67 trang vỏ SINH SẴN bởi `npm run og`
        (chép nội dung truyen.html, chỉ đổi <head> cho SEO/OG).
   Sửa mỗi truyen.html là CHƯA ĐỦ: Pages phục vụ đúng tệp tĩnh
   truyen/<slug>/index.html cho URL /truyen/<slug>/, nên trên trang thật người
   đọc vẫn gặp bản không có neo. Bài này khoá CẢ HAI lớp.

   Chạy: node tests/t_neo_thong_tin.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

let bad = 0;
const fail = (m) => { console.error('✗ ' + m); bad++; };
const ok = (c, m) => { if (!c) fail(m); };

const doc = fs.readFileSync(path.join(ROOT, 'truyen.html'), 'utf8');

/* ── 1. vỏ dùng chung phải có neo NGAY TRONG HTML TĨNH ─────────────────────
   Không được gắn id bằng JS: trình duyệt chỉ cuộn tới neo có sẵn lúc tải,
   gắn id sau khi JS chạy thì đã quá muộn (đã thử, không chạy). */
ok(/id="thong-tin"/.test(doc),
  'truyen.html phải có phần tử id="thong-tin" NGAY TRONG HTML TĨNH — gắn bằng JS thì trình duyệt không kịp cuộn');

/* neo phải nằm trong #pane-info, nếu không cuộn tới là cuộn vào chỗ trống */
const paneIdx = doc.indexOf('id="pane-info"');
const neoIdx = doc.indexOf('id="thong-tin"');
ok(paneIdx > 0 && neoIdx > paneIdx,
  'neo #thong-tin phải nằm TRONG khối #pane-info (sau thẻ mở của nó)');
ok(neoIdx - paneIdx < 1200, 'neo #thong-tin phải ở ngay đầu #pane-info, không lạc xuống cuối khối');

/* id #pane-info KHÔNG được đổi tên — 3 chỗ trong cz-story.js đang dùng nó */
ok(/id="pane-info"/.test(doc), 'KHÔNG được đổi tên #pane-info — cz-story.js dùng nó ở 3 chỗ (tabPane, khung lỗi, đổi trang)');

/* ── 2. 67 trang vỏ sinh sẵn cũng phải có neo ─────────────────────────────
   Đây là lớp THẬT SỰ được phục vụ cho /truyen/<slug>/ trên Pages. */
const thuMuc = path.join(ROOT, 'truyen');
const slugs = fs.readdirSync(thuMuc).filter((d) => {
  const f = path.join(thuMuc, d, 'index.html');
  return fs.existsSync(f);
});
ok(slugs.length > 0, 'không thấy trang vỏ nào trong truyen/ — npm run og chưa chạy?');

const thieu = slugs.filter((s) => !/id="thong-tin"/.test(fs.readFileSync(path.join(thuMuc, s, 'index.html'), 'utf8')));
ok(thieu.length === 0,
  `${thieu.length}/${slugs.length} trang vỏ THIẾU neo #thong-tin ⇒ phải chạy lại \`npm run og\` ` +
  `(trang thật phục vụ đúng tệp này, sửa truyen.html thôi là chưa đủ). Thiếu: ` +
  thieu.slice(0, 5).join(', '));

/* trang vỏ phải khớp truyen.html về phần thân — nếu lệch nghĩa là đã cũ */
{
  const mot = fs.readFileSync(path.join(thuMuc, slugs[0], 'index.html'), 'utf8');
  const than = (s) => (s.split('<body')[1] || '').length;
  ok(Math.abs(than(mot) - than(doc)) < 200,
    'trang vỏ lệch thân so với truyen.html ⇒ đã cũ, chạy lại `npm run og`');
}

/* ── 3. mã phải XỬ LÝ hash, cả lúc tải lẫn khi hashchange ─────────────────
   Bấm "+N" khi đang ở trang truyện thì trình duyệt chỉ đổi hash, KHÔNG tải
   lại trang ⇒ thiếu hashchange là tab không mở. */
{
  const js = fs.readFileSync(path.join(ROOT, 'src', 'cz-story.js'), 'utf8');
  ok(/function cuonToiThongTin/.test(js), 'cz-story.js phải có hàm cuonToiThongTin() xử lý hash #thong-tin');
  ok(/addEventListener\('hashchange', cuonToiThongTin\)/.test(js),
    'phải nghe hashchange — bấm "+N" khi ĐANG ở trang truyện không tải lại trang');
  ok(/cuonToiThongTin\(\)/.test(js), 'phải gọi cuonToiThongTin() lúc tải trang (link chia sẻ #thong-tin)');
  ok(/showTab\('info'\)/.test(js.slice(js.indexOf('function cuonToiThongTin'), js.indexOf('function cuonToiThongTin') + 600)),
    'hàm phải MỞ tab Thông tin, không thì cuộn tới một khối đang ẩn');
  ok(/scrollIntoView/.test(js), 'phải thật sự cuộn tới, không chỉ mở tab');
}

/* ── 4. CSS neo: không chiếm chỗ, và không bị thanh trên che ────────────── */
{
  const css = fs.readFileSync(path.join(ROOT, 'src', 'cz-reader.css'), 'utf8');
  const m = /\.anchor \{[^}]*\}/.exec(css);
  ok(!!m, 'cz-reader.css phải có luật .anchor cho neo');
  ok(m && /height:\s*0/.test(m[0]), 'neo phải cao 0 (không chiếm chỗ, không đẩy bố cục)');
  ok(m && /scroll-margin-top/.test(m[0]),
    'neo cần scroll-margin-top — không thì thanh đầu trang che mất hàng "Thể loại" khi tự cuộn');
}

if (bad) process.exit(1);
console.log(
  `ĐẠT: nhãn "+N" có đích thật — truyen.html có neo #thong-tin trong HTML tĩnh (nằm trong #pane-info, không đổi tên #pane-info), ` +
  `cả ${slugs.length} trang vỏ sinh sẵn đều có neo, mã mở tab + cuộn cả lúc tải lẫn khi bấm (hashchange), CSS neo cao 0 và không bị thanh trên che.`
);
