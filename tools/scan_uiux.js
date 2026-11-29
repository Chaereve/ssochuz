#!/usr/bin/env node
/* Quét nội bộ: mở từng trang công khai bằng jsdom và liệt kê điểm mù UI/UX mà
   axe-core KHÔNG bắt: tên truy cập rỗng/mượn title, id trùng, link chết #,
   ảnh thiếu alt, nút icon-only, heading nhảy bậc, ô nhập không nhãn. */
const { page, dataFetch } = require('../tests/mk');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const URLS = [
  ['home', 'https://ssochuz.pages.dev/'],
  ['truyen', 'https://ssochuz.pages.dev/truyen/third-person/'],
  ['boc-bai', 'https://ssochuz.pages.dev/boc-bai/'],
  ['my-space', 'https://ssochuz.pages.dev/my-space/'],
  ['tac-gia', 'https://ssochuz.pages.dev/tac-gia/'],
  ['404', 'https://ssochuz.pages.dev/khong-co-trang-nay/'],
];

function nameOf(el, doc) {
  const t = (el.getAttribute('aria-label') || '').trim();
  if (t) return 'aria:' + t;
  const lb = el.getAttribute('aria-labelledby');
  if (lb) return 'labelledby:' + lb;
  const txt = (el.textContent || '').trim().replace(/\s+/g, ' ');
  if (txt) return 'text:' + txt.slice(0, 40);
  /* Ô nhập không chỉ có INPUT: TEXTAREA và SELECT cũng lấy tên từ <label for>,
     label bọc ngoài, hoặc placeholder. Bản cũ chỉ xét INPUT nên báo "KHÔNG TÊN"
     cho <textarea#shelfDescription> DÙ my-space.html có <label for="shelfDescription">
     ngay dòng trên — báo động giả khiến người rà đi sửa thứ không hỏng. */
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
    const id = el.id;
    const lab = id && doc.querySelector('label[for="' + id + '"]');
    if (lab && (lab.textContent || '').trim()) return 'label-for';
    const wrap = el.closest('label');
    if (wrap && (wrap.textContent || '').trim()) return 'label-wrap';
    const ph = el.getAttribute('placeholder');
    if (ph) return 'placeholder:' + ph;
    return '';
  }
  const img = el.querySelector('img[alt], svg title');
  if (img) return 'img-alt';
  const ti = (el.getAttribute('title') || '').trim();
  if (ti) return 'TITLE-ONLY:' + ti;
  return '';
}

(async () => {
  for (const [tag, url] of URLS) {
    const p = page(url.startsWith('http') ? (tag === 'truyen' ? 'truyen.html' : tag === 'home' ? 'index.html' : tag === 'boc-bai' ? 'boc-bai/index.html' : tag === 'my-space' ? 'my-space.html' : tag === 'tac-gia' ? 'tac-gia/index.html' : '404.html') : 'index.html',
      { url, fetch: dataFetch({ apiBase: 'https://cms.test', log: [] }) });
    const { win, doc } = p;
    await wait(1400);
    const out = { tag, issues: [] };
    const seen = {};
    doc.querySelectorAll('button, a, input, select, textarea, [role="button"], summary').forEach((el) => {
      if (el.closest('[hidden]') || el.closest('.nodisplay')) return;
      const nm = nameOf(el, doc);
      if (!nm) out.issues.push('KHÔNG TÊN: <' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '') + '>');
      else if (nm.startsWith('TITLE-ONLY')) out.issues.push('chỉ title: <' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '> "' + nm.slice(11) + '"');
      else if (nm.startsWith('placeholder:')) out.issues.push('nhãn mượn placeholder: #' + (el.id || '?') + ' "' + nm.slice(12) + '"');
    });
    doc.querySelectorAll('[id]').forEach((el) => {
      seen[el.id] = (seen[el.id] || 0) + 1;
    });
    Object.keys(seen).forEach((id) => { if (seen[id] > 1) out.issues.push('id trùng ×' + seen[id] + ': #' + id); });
    doc.querySelectorAll('a[href="#"], a[href=""], a:not([href])').forEach((el) => {
      out.issues.push('link chết: "' + (el.textContent || '').trim().slice(0, 30) + '"');
    });
    doc.querySelectorAll('img:not([alt])').forEach((el) => out.issues.push('img thiếu alt: ' + (el.getAttribute('src') || '').slice(-40)));
    let last = 0;
    doc.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
      const lv = +h.tagName[1];
      if (last && lv > last + 1 && h.offsetParent !== null) out.issues.push('heading nhảy bậc h' + last + '→h' + lv + ': "' + (h.textContent || '').trim().slice(0, 30) + '"');
      last = lv;
    });
    const uniq = [...new Set(out.issues)];
    console.log('== ' + tag + ' (' + uniq.length + ') ==');
    uniq.slice(0, 24).forEach((i) => console.log('   ' + i));
    win.close && win.close();
  }
  process.exit(0);
})();
