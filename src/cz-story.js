/* ============================================================================
   ssochuz · TRANG TRUYỆN + TRANG ĐỌC  (một trang, hai chế độ)
   ----------------------------------------------------------------------------
   URL:  /truyen/<slug>/            → thông tin truyện + danh sách chương
         /truyen/<slug>/chuong-12/   → mở thẳng chương 12 (pushState, không tải lại;
                                       tải trực tiếp link này cũng vào đúng chương)
         /truyen/<slug>/#chuong-12  → link cũ, vẫn chạy (tự chuẩn hoá về URL chương)
         /truyen/<slug>/#page-12    → link cũ, vẫn chạy
   Vì sao gộp: người đọc bấm “Đọc chương 5” là chữ hiện ngay (sách đã nằm trong máy),
   không phải chờ tải trang mới; và nút Back của trình duyệt trả về đúng danh sách chương.
   ========================================================================== */
import CHAPTER_MANIFEST from './shared/chapters-manifest.json';
import { rewriteImageSrcs } from './shared/static-images.js';

(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = CZ.esc, ic = CZ.icon, num = CZ.num;

  /* ======================= 0b. ẢNH CHƯƠNG → TỆP TĨNH (Z7) ================
     Supabase free 5 GB egress/tháng, web đã vượt ⇒ 02/01/2027 trả 402 và ảnh
     trong chương thành khung trống. R2 cần thẻ (chủ trang không muốn), còn
     Pages KHÔNG cần thẻ và không tính băng thông tĩnh.
     Manifest là danh sách khoá 8 ký tự của những ảnh ĐÃ chép về assets/chapters/.
     Ảnh chưa chép ⇒ `src` giữ nguyên URL gốc, hành vi y như trước — nên tính
     năng này bật được từng ảnh một, không cần "bật cả kho".
     Ảnh đã chép ⇒ src = tệp tĩnh + data-fb = URL gốc để ảnh tĩnh lỗi còn đường
     lui (imgSettle trong cz-app.js đọc data-fb). */
  var CH_KEYS = (CHAPTER_MANIFEST && CHAPTER_MANIFEST.keys) || [];
  function staticImgs(html) {
    if (!CH_KEYS.length) return html;
    try { return rewriteImageSrcs(html, CH_KEYS).html; } catch (e) { return html; }
  }

  function paintIcons(root) {
    $$('[data-ic]', root || document).forEach(function (el) { el.outerHTML = ic(el.dataset.ic); });
  }
  paintIcons();
  /* Nếu trạng thái số liệu đổi sau khi trang đọc đã dựng (vd. refresh API rơi về
     cache), cập nhật nhãn riêng mà không dựng lại các nút tương tác đang mở. */
  function syncStatsStale(s) {
    var acts = $('#rdActs');
    if (!acts) return;
    var mark = acts.querySelector('.stats-stale');
    if (s && s.stale) {
      if (mark) return;
      var row = acts.querySelector('.racts-nums');
      if (!row) {
        row = document.createElement('p');
        row.className = 'racts-nums';
        acts.insertBefore(row, acts.firstChild);
      }
      mark = document.createElement('span');
      mark.className = 'n stats-stale';
      mark.setAttribute('role', 'status');
      mark.textContent = 'Số liệu lưu tạm';
      row.appendChild(mark);
    } else if (mark) mark.remove();
  }
  CZ.onStatsChange(syncStatsStale);

  /* ======================= 0. ĐỌC URL ==================================== */
  function safeDec(s) {
    try { return decodeURIComponent(s); } catch (e) { try { return decodeURI(s); } catch (e2) { return s; } }
  }
  function slugFromURL() {
    /* ưu tiên query trước để tránh lỗi path */
    var qSlug = CZ.qs('slug') || CZ.qs('truyen') || '';
    if (qSlug) return qSlug.trim();
    var raw = location.pathname || '';
    var rawParts = raw.split('/').filter(Boolean);
    var p = rawParts.map(safeDec);
    var reserved = { 'truyen': 1, 'reader': 1, 'admin': 1, 'api': 1, 'index': 1, 'guide': 1, 'data': 1 };
    /* /truyen/<slug>/ và /reader/<slug>/ — tên truyện nằm ngay sau */
    for (var i = 0; i < p.length; i++) {
      if (p[i] === 'truyen' || p[i] === 'reader') {
        var cand = p[i + 1] || '';
        cand = String(cand).trim();
        if (cand) {
          cand = cand.replace(/\.html?$/i, '');
          if (cand && !reserved[cand] && cand.indexOf('.') < 0) return cand;
        }
        break;
      }
    }
    /* nếu không có tiền tố truyen/reader, thử lấy segment cuối cùng không phải reserved */
    if (p.length) {
      var last = String(p[p.length - 1] || '').trim().replace(/\.html?$/i, '');
      if (last && !reserved[last] && last.length >= 2 && last.indexOf('.') < 0) {
        /* tránh nhầm file css/js */
        if (!/\.(js|css|json|png|jpg|jpeg|svg|ico)$/i.test(last)) return last;
      }
      /* thử từ cuối lên */
      for (var j = p.length - 1; j >= 0; j--) {
        var seg = String(p[j] || '').trim().replace(/\.html?$/i, '');
        if (seg && !reserved[seg] && seg.length >= 2 && seg.indexOf('.') < 0) {
          if (!/\.(js|css|json|png|jpg|jpeg|svg|ico)$/i.test(seg)) return seg;
        }
      }
    }
    return '';
  }
  function chapterFromHash() {
    var m = /^#(?:chuong|page|chapter)-(\d+)$/i.exec(location.hash || '');
    return m ? parseInt(m[1], 10) : 0;
  }
  /* URL chương dạng /truyen/<slug>/chuong-<n>/ (chuẩn từ NV6) */
  function chapterFromPath() {
    var m = /\/chuong-(\d+)\/?$/i.exec(location.pathname || '');
    return m ? parseInt(m[1], 10) : 0;
  }
  /* link cũ kiểu /reader?slug=x&ch=5 hoặc ?chuong=5 vẫn mở đúng chương */
  function chapterFromQuery() {
    var q = parseInt(CZ.qs('ch') || CZ.qs('chuong') || '0', 10);
    return q > 0 ? q : 0;
  }
  function storyPath() { return '/truyen/' + encodeURIComponent(SLUG) + '/'; }
  function chapterPath(ch) { return storyPath() + 'chuong-' + ch + '/'; }
  /* đưa thanh địa chỉ về đúng URL chương (không thêm mục lịch sử) — dùng sau khi
     vào bằng link cũ (#chuong-5, ?ch=5) để copy URL là được link chuẩn */
  function syncChapterURL(ch) {
    if (chapterFromPath() === ch) return;
    try { history.replaceState({ ch: ch }, '', chapterPath(ch)); } catch (e) {}
  }
  /* chuyển tới chương bằng pushState để Back/Forward mượt; môi trường lạ không
     pushState được (vd mở file trực tiếp) thì rớt về cơ chế hash cũ */
  function navChapterURL(ch) {
    try { history.pushState({ ch: ch }, '', chapterPath(ch)); return true; }
    catch (e) { location.hash = '#chuong-' + ch; return false; }
  }
  /* mở chương: đẩy URL chương vào lịch sử rồi vẽ nội dung (pushState không tự
     kích hoạt sự kiện nên phải gọi enterReader trực tiếp; còn rớt về hash thì
     hashchange sẽ gọi route() → enterReader, khỏi gọi nữa) */
  function openChapterURL(ch) {
    /* 18+ chưa xác nhận: chặn ngay, KHÔNG đổi URL (khỏi push chương vào lịch sử) */
    if (isAdult() && !confirmed18()) { modal18(); return; }
    if (navChapterURL(ch)) enterReader(ch);
  }
  var SLUG = slugFromURL();

  /* ======================= 1. TRẠNG THÁI ================================= */
  var BOOK = null;         /* {title, slug, author, couple, chapters:[{t,html}]} */
  var N = null;            /* mục trong registry (đã chuẩn hoá) */
  var CHS = [];            /* danh sách chương */
  /* 25/12: Worker nay tính khoá Hội viên tại máy chủ (cờ locked trên từng
     chương + freeLimit trong /toc và /api/book) — có số liệu thật thì dùng
     thẳng, vì luật máy chủ biết free_limit_override/expected_main_chapters
     mà client không thấy. Thiếu (Worker cũ/offline) mới rơi về phép đoán. */
  var srvLockKnown = false, srvFreeLimit = 0;
  var PEND = 0;            /* số chương ĐANG HẸN GIỜ/ẨN của bộ (chặn bản lưu — A1) */
  var cur = 0;             /* chương đang đọc (1-based) */
  var reading = false;
  var tocLoadedAt = 0, tocVip = false, tocMembershipBound = false;     /* mục lục + trạng thái thành viên */
  var storyScroll = 0;
  var progressSavedAt = 0, progressSavedPct = 0, progressSavedCh = 0;
  var chState = { q: '', sort: 'old' };

  /* ======================= 1b. CHẶN 18+ (N12) ============================
     Truyện is18 hỏi xác nhận MỘT lần (không vội khi người đọc tắt tab). Xác nhận
     xong ghi `ssochuz-confirmed18` (có hạn 12 tháng) và mở khoá nội dung. Chưa
     xác nhận: mọi nút đọc/điều hướng đều chặn lại bằng modal, không nạp nội dung. */
  var LS18 = 'ssochuz-confirmed18';
  function confirmed18() {
    try {
      var v = parseInt(localStorage.getItem(LS18) || '0', 10);
      if (!v) return false;
      return (Date.now() - v) < 365 * 86400000;
    } catch (e) { return false; }
  }
  function confirm18() {
    try { localStorage.setItem(LS18, String(Date.now())); } catch (e) {}
  }
  function isAdult() { return !!(N && N.is18); }
  /* bấm Đọc/next… mà chưa xác nhận độ tuổi → chặn, hiện modal */
  function adultGuard(go) {
    if (!isAdult() || confirmed18()) return go();
    modal18(go);
  }
  function modal18(after) {
    CZ.modal('cz18plus', '' +
      '<div class="mh"><span class="b18" aria-hidden="true">18+</span><h4>Nội dung dành cho người trưởng thành</h4></div>' +
      '<div class="mb"><p>“' + esc(String((N && N.title) || 'Truyện này')) + '” có nội dung <b>18+</b> — chỉ dành cho người từ 18 tuổi trở lên.</p>' +
      '<p class="m18-note">Xác nhận một lần, nhớ trên máy này 12 tháng.</p></div>' +
      '<div class="mf"><button class="btn ghost" data-close data-autofocus>Quay lại</button>' +
      '<button class="btn pri" id="cz18ok">' + ic('check', 'i-s') + 'Tôi đã đủ 18 tuổi</button></div>');
    var ok = document.getElementById('cz18ok');
    if (ok) ok.addEventListener('click', function () {
      confirm18();
      var m18 = document.getElementById('cz18plus');
      if (m18 && m18._close) m18._close();
      if (after) setTimeout(after, 80);   /* đợi hộp thoại đóng rồi mới mở đọc */
    });
  }
  /* ======================= 2. DỌN HTML CHƯƠNG ===========================
     Nội dung lấy từ kho chương trên web nên vẫn giữ in đậm/nghiêng/ảnh/link, nhưng bỏ
     mọi thứ nguy hiểm (script, iframe, thuộc tính on*, link javascript:).      */
  function cleanHTML(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = String(html || '');
    /* allowlist như src/shared/sanitize.js của Worker: svg/math bị bỏ cả cụm
       (mọi biến thể xlink:href javascript: đều chết theo), và các phần còn lại
       qua lưới thuộc tính bên dưới. cleanHTML chỉ là LỚP THỨ HAI — dữ liệu thật
       đã được Worker sanitize lúc ghi (putBook/putChapter/seed). */
    $$('script,style,iframe,form,object,embed,link,meta,input,button,svg,math,.pagination-container', tmp).forEach(function (el) { el.remove(); });
    $$('*', tmp).forEach(function (el) {
      /* menu “⋯” trong .sc-chat: không bao giờ mở sẵn cho mọi người đọc */
      if (el.tagName === 'DETAILS' && /(^|\s)sc-menu(\s|$)/.test(el.getAttribute('class') || '')) el.removeAttribute('open');
      Array.prototype.slice.call(el.attributes || []).forEach(function (a) {
        var n = String(a.name || '').toLowerCase(), v = String(a.value || '');
        if (n.indexOf('on') === 0) { el.removeAttribute(a.name); return; }
        if (n.indexOf('xlink:') === 0) { el.removeAttribute(a.name); return; }
        if (n === 'href' || n === 'src' || n === 'formaction' || n === 'poster' || n === 'cite' || n === 'xlink:href') {
          if (/^\s*(javascript|data|vbscript):/i.test(v)) el.removeAttribute(a.name);
          return;
        }
        if (n === 'srcset') {
          /* giữ từng mục "url 2x" có URL hợp lệ; URL javascript:/data: thì bỏ mục đó */
          var keep = [];
          String(v).split(',').forEach(function (piece) {
            var m = String(piece).trim().match(/^(\S+)(\s+[\d.]+[wx])?$/);
            if (!m) return;
            var u = m[1].replace(/[\u0000-\u001F\s]+/g, '');
            /* chỉ cho http(s), //, nội bộ (#, ?, /, ./) — y hệt safeUrlValue của Worker */
            if (/^(https?:|mailto:|tel:|\/\/|[#/?]|\.{0,2}\/)/i.test(u)) keep.push(u + (m[2] || ''));
          });
          var nv = keep.join(', ');
          if (nv) el.setAttribute('srcset', nv); else el.removeAttribute('srcset');
          return;
        }
        if (n === 'contenteditable') { el.removeAttribute('contenteditable'); return; }
        if (n === 'style') {
          var st = String(v);
          if (/expression\s*\(|javascript:|vbscript:|-moz-binding|behaviou?r\s*:|@import|@charset/i.test(st)) { el.removeAttribute('style'); return; }
          st = st.replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, function (all, q, u) {
            return /^\s*(javascript|data|vbscript):/i.test(u) ? '' : all;
          });
          st = st.replace(/\bposition\s*:\s*fixed/gi, 'position:static');
          el.setAttribute('style', st.replace(/\s+/g, ' ').trim());
          return;
        }
      });
      if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener nofollow'); }
      if (el.tagName === 'IMG') {
        el.setAttribute('loading', 'lazy'); el.setAttribute('decoding', 'async'); el.removeAttribute('width'); el.removeAttribute('height');
        /* ảnh từ trang quản trị sống trên Worker (KV), không nằm trong site
           tĩnh — đường dẫn tương đối /api/img/… phải trỏ về đúng Worker */
        var src = String(el.getAttribute('src') || '');
        if (CZ.API && /^\s*\/api\/img\//i.test(src)) el.setAttribute('src', CZ.API + src.replace(/^\s+/, ''));
      }
    });
    /* Chuẩn hoá nhịp đoạn & bỏ toàn bộ khối rỗng thừa để cách dòng giữ đúng 1.05em chuẩn */
    try {
      var BLK_SEL = 'div,p,ul,ol,blockquote,table,figure,h1,h2,h3,h4,h5,h6,pre,hr,details';
      var MEDIA_SEL = 'img,picture,source,video,audio,iframe,hr,table,figure,ul,ol,blockquote,pre,details,h1,h2,h3,h4,h5,h6';
      var DBL_BR = /(?:<br\s*\/?>(?:\s|&nbsp;|\u00a0)*){2,}/i;
      var DBL_BR_G = /(?:<br\s*\/?>(?:\s|&nbsp;|\u00a0)*){2,}/gi;
      var blkRe = /^(div|p|ul|ol|li|blockquote|table|figure|h[1-6]|pre|hr|details)$/i;
      function isWs(n) {
        return !!(n && n.nodeType === 3 && !String(n.nodeValue || '').replace(/[\s\u00a0\u200b\ufeff]+/g, ''));
      }
      function isSpacer(el) {
        if (!el || el.nodeType !== 1) return false;
        var tag = el.tagName ? el.tagName.toLowerCase() : '';
        if (tag !== 'p' && tag !== 'div') return false;
        if (el.closest && el.closest('.sc-chat')) return false;
        if (el.classList && (el.classList.contains('ch-sep') || el.classList.contains('chat-container') || el.classList.contains('msg'))) return false;
        if (el.querySelector(MEDIA_SEL)) return false;
        return !String(el.textContent || '').replace(/[\s\u00a0\u200b\ufeff]+/g, '');
      }
      function copyAlign(srcEl, dstEl) {
        if (srcEl.className) dstEl.className = srcEl.className;
        var st = srcEl.getAttribute('style');
        if (st && /text-align\s*:\s*(center|right|left|justify)/i.test(st)) {
          var m = st.match(/text-align\s*:\s*(center|right|left|justify)/i);
          if (m) dstEl.style.textAlign = m[1].toLowerCase();
        }
        var al = srcEl.getAttribute('align');
        if (al && /^(center|right|left|justify)$/i.test(al)) dstEl.setAttribute('align', al.toLowerCase());
      }
      /* .sc-chat: khối chat do admin dựng (contenteditable=false trong #editor) —
         KHÔNG chuẩn hoá div→p / tách đôi <br> bên trong; bước lọc thuộc tính ở
         trên vẫn chạy đủ, nên chặn XSS không hề bị nới. */
      var inScChat = function (el) { return !!(el && el.closest && el.closest('.sc-chat')); };
      $$('hr', tmp).forEach(function (hr) {
        if (!hr.parentNode || inScChat(hr)) return;
        var sp = document.createElement('p');
        sp.className = 'ch-sep';
        sp.textContent = '✦';
        hr.parentNode.replaceChild(sp, hr);
      });
      if (!tmp.querySelector(BLK_SEL) && DBL_BR.test(tmp.innerHTML)) {
        tmp.innerHTML = tmp.innerHTML.split(DBL_BR_G).map(function (s) { return s.trim(); }).filter(Boolean)
          .map(function (s) { return '<p>' + s + '</p>'; }).join('');
      }
      $$('p,div', tmp).forEach(function (el) {
        if (!el.parentNode || inScChat(el)) return;
        if (el.classList && (el.classList.contains('chat-container') || el.classList.contains('msg') || el.classList.contains('ch-sep'))) return;
        if (el.querySelector(BLK_SEL) || el.querySelector('img,video,audio,picture,figure,table')) return;
        if (DBL_BR.test(el.innerHTML)) {
          var frag = document.createDocumentFragment();
          el.innerHTML.split(DBL_BR_G).map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (part) {
            var p = document.createElement('p');
            copyAlign(el, p);
            p.innerHTML = part;
            frag.appendChild(p);
          });
          el.parentNode.replaceChild(frag, el);
        }
      });
      $$('div', tmp).reverse().forEach(function (d) {
        if (!d.parentNode || inScChat(d)) return;
        if (d.classList && (d.classList.contains('chat-container') || d.classList.contains('msg'))) return;
        if (isSpacer(d)) { d.remove(); return; }
        if (!d.querySelector(BLK_SEL)) {
          var p = document.createElement('p');
          copyAlign(d, p);
          p.innerHTML = d.innerHTML;
          d.parentNode.replaceChild(p, d);
        } else if (!d.getAttribute('class') && !d.getAttribute('style') && !d.getAttribute('align')) {
          var onlyBlk = Array.prototype.every.call(d.childNodes, function (c) {
            return isWs(c) || (c.nodeType === 1 && (c.tagName === 'BR' || blkRe.test(c.tagName)));
          });
          if (onlyBlk) {
            var par = d.parentNode;
            while (d.firstChild) par.insertBefore(d.firstChild, d);
            d.remove();
          }
        }
      });
      $$('br', tmp).forEach(function (br) {
        if (!br.parentNode) return;
        var prev = br.previousSibling; while (prev && isWs(prev)) prev = prev.previousSibling;
        var next = br.nextSibling; while (next && isWs(next)) next = next.nextSibling;
        if ((prev && prev.nodeType === 1 && blkRe.test(prev.tagName)) || (next && next.nodeType === 1 && blkRe.test(next.tagName))) br.remove();
      });
      $$('p,li,h1,h2,h3,h4,h5,h6', tmp).forEach(function (el) {
        while (el.firstChild && (isWs(el.firstChild) || (el.firstChild.nodeType === 1 && el.firstChild.tagName === 'BR'))) {
          if (isWs(el.firstChild) && el.firstChild.nextSibling && el.firstChild.nextSibling.tagName !== 'BR') break;
          el.removeChild(el.firstChild);
        }
        while (el.lastChild && (isWs(el.lastChild) || (el.lastChild.nodeType === 1 && el.lastChild.tagName === 'BR'))) {
          if (isWs(el.lastChild) && el.lastChild.previousSibling && el.lastChild.previousSibling.tagName !== 'BR') break;
          el.removeChild(el.lastChild);
        }
      });
      $$('p,div', tmp).reverse().forEach(function (el) {
        if (inScChat(el)) return;
        if (isSpacer(el)) el.remove();
      });
      if (!tmp.querySelector(BLK_SEL) && String(tmp.textContent || '').trim()) {
        tmp.innerHTML = '<p>' + tmp.innerHTML + '</p>';
      }
      var sepRawRe = /^(?:(?:\*(?:\s*\*){2,})|(?:•(?:\s*•){2,})|(?:·(?:\s*·){2,})|(?:[-–―−─━_~=](?:\s*[-–―−─━_~=]){2,})|(?:[—⸺](?:\s*[—⸺])+)|⸻+|✦)$/u;
      var sepDefRe = /^(?:(?:•(?:\s*•)*)|(?:·(?:\s*·)*)|(?:\*(?:\s*\*){2,})|(?:[-–―−─━_~=](?:\s*[-–―−─━_~=]){2,})|(?:[—⸺](?:\s*[—⸺])+)|⸻+|✦)?$/u;
      $$('p', tmp).forEach(function (p) {
        if (inScChat(p)) return;
        var stxt = String(p.textContent || '').replace(/[\s\u00a0\u200b\ufeff]+/g, ' ').trim();
        if (p.classList && p.classList.contains('ch-sep')) {
          if (sepDefRe.test(stxt)) p.textContent = '✦';
          p.removeAttribute('style'); p.removeAttribute('align');
        } else if (!(p.classList && (p.classList.contains('chat-container') || p.classList.contains('msg'))) && !p.querySelector('img,video,audio,a,table,figure,br') && sepRawRe.test(stxt)) {
          p.className = 'ch-sep';
          p.removeAttribute('style'); p.removeAttribute('align');
          p.textContent = '✦';
        }
      });
    } catch (e) {}
    return tmp.innerHTML;
  }

  /* ---- số chương lấy từ CHÍNH tiêu đề ----------------------------------
     Nhiều bộ mở đầu bằng “Lời Mở Đầu”, nên số thứ tự trong danh
     sách lệch với số ghi trên tiêu đề (“Chương 1”, “Chương 2”…). Chỗ nào
     người đọc thấy thì dùng số trong tiêu đề; chương không ghi số thì gọi
     bằng đúng tên của nó. */
  function chapSplit(c) {
    /* bóc tên chương tập trung ở CZ.chapInfo (src/shared/chapters.js): một bộ
       quy tắc duy nhất cho trang đọc, mục lục, trang quản trị và Worker nhập
       chương: “Lời mở đầu”, “Giới thiệu nhân vật”, “Chương 0” tính là
       phần MỞ ĐẦU chứ không phải Chương 1; “Ngoại truyện 2” mang
       ký hiệu S2. Chương không ghi số thì gọi bằng đúng tên của nó. */
    var t = String((c && c.t) || '').trim();
    var p = CZ.chapInfo ? CZ.chapInfo(t) : { no: 0, has: false, kind: 'main', name: t, full: t };
    if (!p.name) p.name = 'Chương';
    if (p.no == null) p.no = 0;
    if (!p.kind) p.kind = 'main';
    if (!p.full) p.full = t;
    return p;
  }
  /* BẢNG NHÃN CHƯƠNG: vị trí trong kho → đúng chữ người đọc thấy (“Chương 3”,
     “S1”, “Lời Mở Đầu”). Bình luận lưu `ch` = VỊ TRÍ (cùng đơn vị với phiếu
     thích), nhưng nhãn dưới mỗi câu phải là số trên tiêu đề — bộ mở màn bằng
     “Lời mở đầu” thì vị trí 5 là “Chương 4”, hiện “chương 5” là sai.
     Dựng MỘT lần cho cả bộ, tra theo số nên rẻ. */
  var CH_LABELS = null, CH_LABELS_FOR = -1;
  function chLabels() {
    if (CH_LABELS && CH_LABELS_FOR === CHS.length) return CH_LABELS;
    var map = {};
    for (var i = 1; i <= CHS.length; i++) map[i] = chapLabel(i);
    CH_LABELS = map; CH_LABELS_FOR = CHS.length;
    return map;
  }
  /* BẢNG TÊN CHƯƠNG ĐẦY ĐỦ: vị trí → nguyên tiêu đề. Bình luận mang theo tên
     này (chTitle) làm MỎ NEO — khi kho chương đổi thứ tự (chương hẹn giờ lên
     sóng, admin xoá/đảo/chèn chương) bình luận vẫn tìm về đúng chương cũ thay
     vì dính vào chương hàng xóm. */
  var CH_TITLES = null, CH_TITLES_FOR = -1;
  function chTitles() {
    if (CH_TITLES && CH_TITLES_FOR === CHS.length) return CH_TITLES;
    var map = {};
    for (var i = 1; i <= CHS.length; i++) map[i] = chapTitle(i);
    CH_TITLES = map; CH_TITLES_FOR = CHS.length;
    return map;
  }
  function chapTitle(i) {
    var c = CHS[i - 1];
    return String((c && c.t) || '').replace(/\s+/g, ' ').trim();
  }
  /* bộ đã HOÀN THÀNH chưa — quyết định chữ cuối chương mới nhất là "Hết truyện"
     hay "Còn tiếp" (N.statusCls do CZ.norm điền; phòng hờ meta thô thì tự quy) */
  function storyDone() {
    if (!N) return false;
    return (N.statusCls || CZ.statusCls(N.status)) === 'done';
  }
  function chapLabel(i) {                     /* i: vị trí 1-based trong sách */
    var c = CHS[i - 1];
    if (!c) return 'Chương ' + i;
    var x = chapSplit(c);
    /* ngoại truyện phải gọi bằng ký hiệu S (S1, S2…) — bản cũ gọi bừa “Chương 2”
       nên trùng tên với chương chính và làm sai cả thanh đọc lẫn bình luận */
    if ((x.kind || 'main') === 'extra') return x.no ? 'S' + x.no : (x.name || ('Chương ' + i));
    return x.no ? 'Chương ' + x.no : (x.name || ('Chương ' + i));
  }
  /* Ký hiệu ngắn ở cột trái danh sách chương và mục lục: mở đầu là 0, chương là số
     thật, ngoại truyện là S1/S2, mục không đánh số (lời kết, ghi chú) để trống. */
  function chapToken(sp) {
    var g = sp.group || '';
    if (g === 'prologue') return '0';
    if (g === 'extra') return sp.no ? 'S' + sp.no : 'S';
    return sp.no ? String(sp.no) : '';
  }
  /* hàng không đánh số: “ghi chú” chứ không phải chương đánh số.
     “Chương kết”/“Chương cuối” mang group 'chap' (parser) — quy về 'main' để
     tiêu đề CHỮ TRẮN như mọi chương, không dính luật .cha.k-note .nm { --mut }
     từng làm chúng xám như ghi chú. */
  function chapKindCls(sp) {
    if (sp.group === 'chap') return 'main';
    return sp.group || (sp.no ? 'main' : 'note');
  }
  function chapTotal() {
    var mx = 0;
    for (var i = 0; i < CHS.length; i++) mx = Math.max(mx, chapSplit(CHS[i]).no);
    return mx || CHS.length;
  }

  /* ======================= 3. TRANG TRUYỆN ============================== */
  /* Hai tab: Thông tin · Danh sách chương. Phần Đánh giá & bình luận (#pane-cmt)
     nằm cố định phía dưới khung thả cảm xúc (#storyLab), tương tự bình luận chương. */
  var TAB = { cur: 'chap', loaded: {} };
  function tabPane(k) { return k === 'info' ? $('#pane-info') : $('#chapSec'); }
  function paintInk() {
    var bar = $('#storyTabs'), ink = $('#stInk');
    if (!bar || !ink) return;
    var on = bar.querySelector('.stab.on');
    if (!on) { ink.style.opacity = '0'; return; }
    /* .storytabs .ink có nền 100px: scaleX(w/100), không animate width */
    ink.style.transform = 'translateX(' + on.offsetLeft + 'px) scaleX(' + (on.offsetWidth / 100) + ')';
    ink.style.opacity = '1';
  }
  function showTab(k, scroll) {
    var goCmt = k === 'cmt';
    var nextTab = k === 'info' ? 'info' : 'chap';
    TAB.cur = nextTab;
    ['info', 'chap'].forEach(function (x) {
      var p = tabPane(x);
      if (p) p.hidden = x !== nextTab;
    });
    $$('#storyTabs .stab').forEach(function (b) {
      var on = b.dataset.tab === nextTab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var pane = goCmt ? $('#pane-cmt') : tabPane(nextTab);
    if (!goCmt && pane && !CZ.reduce) {
      pane.classList.remove('pin');
      void pane.offsetWidth;
      pane.classList.add('pin');
    }
    if (!TAB.loaded.cmt) { TAB.loaded.cmt = true; mountComments(); }
    paintInk();
    if ((scroll || goCmt) && pane) {
      var y = pane.getBoundingClientRect().top + window.scrollY - 76;
      window.scrollTo({ top: y, behavior: CZ.reduce ? 'auto' : 'smooth' });
    }
  }
  function progressPct(n, ch) {
    var tot = n.chapters || 0;
    if (!tot || !ch) return 0;
    return Math.max(1, Math.min(100, Math.round(ch / tot * 100)));
  }
  function readBtn(n, ch) {
    /* truyện khóa mật mã chưa mở: nút Đọc thành chốt dẫn tới hộp nhập mật mã */
    if (n.locked && !CHS.length) {
      return '<button class="btn pri lg" id="lockBtn" type="button" title="Cần mật mã để đọc truyện này">' + ic('lock', 'i-s') + 'Mở khóa</button>';
    }
    if (!n.canRead) return '<button class="btn pri lg off" disabled>' + ic('clock', 'i-s') + 'Sắp ra mắt</button>';
    /* truyện 18+ chưa xác nhận: nút thành chốt chặn, không đi thẳng vào chương */
    if (isAdult() && !confirmed18()) {
      return '<button class="btn pri lg" id="adultGate" type="button" title="Cần xác nhận độ tuổi để đọc">' +
        ic('lock', 'i-s') + 'Xác nhận 18+</button>';
    }
    return '<a class="btn pri lg" href="' + chapterPath(ch || 1) + '" title="' +
      (ch > 1 ? 'Mở đúng chỗ bạn đang đọc dở' : 'Bắt đầu từ chương đầu') + '">' + ic('play', 'i-s') +
      (ch > 1 ? 'Đọc tiếp' : 'Đọc từ đầu') + '</a>';
  }
  /* Editable rating with an adjacent value, matching the requested Rating API.
     Keep the native JS stack and persist changes through the existing Worker. */
  var myStars = 0, ratingBusy = false, ratingKey = '', ratingSeq = 0;
  function ratingTag() {
    var st = CZ.statsOf(N) || {}, avg = Number(st.rating) || 0, count = Number(st.ratingCount) || 0;
    return '<div class="rating editable-rating" aria-label="Đánh giá truyện">' +
      '<div class="rating-main">' +
      '<div class="rating-control"><div class="stars act" role="radiogroup" aria-label="Số sao của bạn">' + [1,2,3,4,5].map(function(s){
        return '<button type="button" role="radio" aria-checked="' + (s === myStars) + '" aria-label="' + s + ' sao" tabindex="' + (s === (myStars || 1) ? '0' : '-1') + '" data-star="' + s + '" class="st' + (s <= myStars ? ' on' : '') + '"' + (!CZ.API || ratingBusy ? ' disabled' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1Z"/></svg></button>';
      }).join('') + '</div>' +
      /* thứ tự đọc: sao của bạn → điểm → số lượt. Nhãn “Đánh giá:” thừa (hàng sao
         đã nói điều đó), dòng gợi ý cũng bỏ: cùng một ý không được nói ba lần. */
      '<span class="rating-value" id="ratingValue" aria-label="Đánh giá của bạn"><b>' + (myStars || (count ? avg.toFixed(1).replace('.', ',') : '0')) + '</b><span> / 5</span></span>' +
      '<span class="rl">' + (count ? num(count) + ' lượt' : 'chưa có đánh giá') + '</span></div><button class="rating-remove" type="button" id="removeRating"' + (!myStars ? ' hidden' : '') + (ratingBusy || !CZ.API ? ' disabled' : '') + '>Rút đánh giá</button></div><span class="rating-own" id="ratingOwn" role="status"></span></div>';
  }
  function repaintRating(message) {
    var old = $('#shero .rating'); if (!old) return;
    // Update in place: replacing the SVGs restarted every transition and lost focus.
    var st = CZ.statsOf(N) || {}, avg = Number(st.rating) || 0, count = Number(st.ratingCount) || 0;
    old.querySelector('.rl').textContent = count ? num(count) + ' lượt' : 'chưa có đánh giá';
    old.querySelector('.stars').setAttribute('aria-busy', String(ratingBusy));
    old.querySelector('#ratingValue b').textContent = String(myStars || (count ? avg.toFixed(1).replace('.', ',') : '0'));
    old.querySelectorAll('[data-star]').forEach(function (button) {
      var value = Number(button.dataset.star);
      button.classList.toggle('on', value <= myStars);
      button.setAttribute('aria-checked', String(value === myStars));
      button.tabIndex = value === (myStars || 1) ? 0 : -1;
      button.disabled = !CZ.API;      /* KHÔNG disable theo ratingBusy: xem submit() */
    });
    var remove = old.querySelector('#removeRating');
    remove.hidden = !myStars; remove.disabled = !CZ.API;
    var own = old.querySelector('#ratingOwn');
    own.textContent = message || (myStars ? 'Bạn đã chọn ' + myStars + '/5 sao.' : '');
    own.classList.toggle('vis', !!message);
  }
  function loadMyRating(force) {
    var u = window.CZ_AUTH && CZ_AUTH.current(), key = (u ? u.uid : 'guest') + ':' + SLUG;
    if (!N || !CZ.API || (!force && key === ratingKey)) return;
    ratingKey = key; myStars = 0; var seq = ++ratingSeq;
    repaintRating();
    CZ.myRating(SLUG).then(function(r){if(seq !== ratingSeq)return;myStars = r && r.ok ? Number(r.rating) || 0 : 0;repaintRating(r && r.ok ? '' : 'Không tải được đánh giá. Bạn vẫn chấm điểm được.');})
      /* 15/12/2026 — nốt chặn cuối: lời hứa này từ chối thì cũng phải vẽ lại,
         không để im lặng (trước đây không có .catch). */
      .catch(function(){if(seq !== ratingSeq)return;myStars = 0;repaintRating('Không tải được đánh giá. Bạn vẫn chấm điểm được.');});
  }
  function bindRating() {
    var buttons = $$('#shero [data-star]');
    async function submit(value) {
      /* 16/12/2026 — KHÔNG chặn cú bấm trong lúc đang lưu. Bản cũ đặt
         `ratingBusy` rồi `await` tới khi máy chủ trả lời; nay cz-app gộp cú bấm
         lia (chờ 600 ms sau cú bấm CUỐI mới gửi) nên cửa sổ đó rộng 600 ms —
         giữ chặn thì bấm 1→2→3→4→5 chỉ cú ĐẦU được gửi và người dùng thấy điểm
         mình vừa chọn bị kéo về 1. Nay: sao đổi NGAY khi bấm (lạc quan), cú bấm
         sau thắng, chỉ cú cuối cùng mới nhận kết quả từ máy chủ. */
      if (!CZ.API) return;
      var old = myStars, seq = ++ratingSeq; ratingBusy = true;
      myStars = value;
      repaintRating('Đang lưu đánh giá…');
      /* 15/12/2026 — BỌC LỜI HỨA: trước đây `await CZ.rate(...)` trần truồng —
         một lỗi đồng bộ trong đó (đúng bệnh hash31 chưa định nghĩa) làm lời hứa
         TỪ CHỐI ngay, dòng `ratingBusy = false` bên dưới không bao giờ chạy ⇒
         giao diện kẹt “Đang lưu đánh giá…” vĩnh viễn, không lỗi nào hiện ra.
         Lỗi nào cũng phải rơi về nhánh “không lưu được” bên dưới. */
      var result = null;
      try { result = await CZ.rate(SLUG, value); } catch (e) { result = null; }
      ratingBusy = false;
      if (seq !== ratingSeq) return;      /* đã có cú bấm mới hơn ⇒ cú đó quyết định */
      myStars = result && result.ok ? value : old;
      /* máy chủ từ chối phiên đăng nhập (Worker chưa ghim project Supabase…):
         nói đúng bệnh thay vì chỉ báo "chưa lưu được" chung chung */
      var authBlocked = !result && value && window.CZ_AUTH && CZ_AUTH.current() && CZ_AUTH._verify && CZ_AUTH._verify.error;
      repaintRating(result && result.ok ? (value ? 'Đã lưu ' + value + '/5 sao.' : 'Đã rút đánh giá của bạn.')
        : (authBlocked ? 'Máy chủ chưa xác nhận phiên đăng nhập nên chưa lưu điểm. Đăng xuất rồi đăng nhập lại ở đầu trang, hoặc thử lại khi chưa đăng nhập.' : 'Không lưu được. Đánh giá cũ vẫn giữ nguyên.'));
      if (result && result.ok) CZ.toast(value ? 'Đã chấm ' + value + '/5 sao' : 'Đã rút đánh giá', 'ok');
      var focus = value ? $('#shero [data-star="'+value+'"]') : $('#shero [data-star="1"]');
      if (focus) focus.focus({preventScroll:true});
    }
    buttons.forEach(function(b){
      b.onclick=function(){submit(Number(b.dataset.star));};
      b.onkeydown=function(e){
        var n=Number(b.dataset.star), next;
        if(e.key==='ArrowRight'||e.key==='ArrowUp')next=n===5?1:n+1;
        if(e.key==='ArrowLeft'||e.key==='ArrowDown')next=n===1?5:n-1;
        if(e.key==='Home')next=1;if(e.key==='End')next=5;
        if(next){e.preventDefault();submit(next);}
      };
    });
    var remove=$('#removeRating');if(remove)remove.onclick=function(){submit(0);};
  }
  var synopsisOpen = false;
  function syncSynopsis(wrap) {
    var inner = wrap && wrap.querySelector('.synin');
    if (!inner) return;
    /* Inline state is deliberate: the hero is repainted after stats/votes and
       some layouts retain the old measured max-height for one frame. */
    if (synopsisOpen) inner.style.setProperty('max-height', 'none');
    else inner.style.removeProperty('max-height');
  }
  function renderStory() {
    var n = N, ch = CZ.progress(n);
    var im = CZ.coverSrc(n);
    var syn = String(n.synFull || n.syn || '').trim();
    /* mô tả lấy từ blog xuống có nhiều đoạn; giữ nguyên ranh giới đoạn thay vì
       đổ thành một bức tường chữ */
    var paras = syn.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (!paras.length) paras = ['Bộ này chưa có mô tả.'];
    /* Khối danh tính dưới tiêu đề — HAI TẦNG, khác nhau cả về cỡ lẫn kiểu ngăn:
       · tầng 1: tác giả (đậm, sáng) rồi cặp đôi (mờ hơn), ngăn bằng dấu “·”;
       · tầng 2: năm · số chương · ngày cập nhật, nhỏ hơn và ngăn bằng gạch dọc do
         CSS vẽ, nên mắt tách hai nhóm ngay chứ không đọc thành hai chuỗi giống nhau.
       Tình trạng KHÔNG nằm ở đây (và cũng không còn trên bìa): nó chỉ ở tab
       Thông tin, hàng “Tình trạng” — mỗi dữ kiện hiện đúng một lần. */
    var whoBits = [];
    if (n.author) whoBits.push('<a class="u" href="/tac-gia/?q=' + encodeURIComponent(CZ.slugify(n.author)) + '" title="Xem mọi truyện của ' + esc(n.author) + '"><b>' + esc(n.author) + '</b></a>' + (n.couple ? '<i>·</i>' : ''));
    /* 09/12/2026 — BỘ NHIỀU COUPLE: mỗi cặp là MỘT link riêng. Bản cũ gộp cả
       chuỗi ("Apple x Mim, Engfa x Charlotte, …") thành một href ⇒ slugify ra
       một chuỗi không khớp couple nào ⇒ trang /couple/ rơi về chế độ "Tất cả
       couple" (chủ trang gặp đúng lỗi này ở bộ wathinwanit-memory, 4 cặp). */
    CZ.couplesOf(n).forEach(function (cp, ci) {
      if (ci) whoBits.push('<i>·</i>');
      whoBits.push('<a class="u" href="/couple/?q=' + encodeURIComponent(CZ.slugify(cp)) + '" title="Xem mọi truyện của ' + esc(cp) + '">' + esc(cp) + '</a>');
    });
    var whoRow = whoBits.length
      ? '<p class="who">' + whoBits.join('') +
        (n.locked ? '<span class="pill lock" title="Truyện được bảo vệ bằng mật mã — thẻ và giới thiệu công khai, chương cần mật mã">' + ic('lock', 'i-s') + 'Có mật mã</span>' : '') +
        '</p>'
      : '';
    /* Số liệu = hai cụm NHÃN + GIÁ TRỊ. Năm đứng riêng thì vô nghĩa, nên nó nằm
       luôn trong ngày cập nhật; nhãn in hoa cỡ nhỏ, giá trị sáng và to hơn một
       bậc — mắt tách được đâu là tên dữ kiện, đâu là số, không cần gạch ngăn. */
    var cnt = String(CZ.countText(n)).replace(/\s*chương$/, '');
    var upd = CZ.dateVN(n.updated) || '';
    var statRow = '<p class="stat">' +
      '<span class="p"><i>Chương</i><b>' + esc(cnt) + '</b></span>' +
      (upd ? '<span class="p"><i>Cập nhật</i><b>' + esc(upd) + '</b></span>' : '') +
      '</p>';
    var pct = progressPct(n, ch);
    $('#shero').innerHTML =
      '<div class="hC">' +
        '<div class="in">' +
          '<div class="cover" data-t="' + esc(n.title) + '">' + (im ? '<img src="' + esc(im) + '"' + CZ.coverFB(n, im) + ' alt="Bìa ' + esc(n.title) + '" width="300" height="450" fetchpriority="high" referrerpolicy="no-referrer">' : '') +
            (n.is18 ? '<span class="b18" title="Dành cho 18 tuổi trở lên">18+</span>' : '') +
            (n.locked ? '<span class="lock-cover" title="Truyện có mật mã — cần mật mã để đọc" aria-label="Truyện có mật mã">' + ic('lock', 'i-s') + '</span>' : '') +
            (n.fresh ? '<span class="nw-bookmark"><span>MỚI</span></span>' : '') +
            '</div>' +
          '<div class="txtW">' +
          '<h1>' + esc(n.title) + '</h1>' +
          '<div class="txtC">' + whoRow + statRow + ratingTag() + '</div>' +
          '<div class="rest">' +
            '<div class="synwrap' + (syn ? ' clamp' : '') + (synopsisOpen ? ' open' : '') + '" id="synWrap">' +
              '<div class="synin" id="synIn">' +
                paras.map(function (x, i) {
                  return '<p class="syn"' + (i ? '' : ' id="synBox"') + '>' + esc(x) + '</p>';
                }).join('') +
              '</div></div>' +
            (syn
              ? '<button class="synbtn" id="synToggle" type="button" aria-controls="synIn" aria-expanded="' + synopsisOpen + '"><span class="syn-label">' + (synopsisOpen ? 'Thu gọn' : 'Đọc giới thiệu đầy đủ') + '</span>' + ic('right', 'i-s') + '</button>'
              : '') +
          '</div>' +
          '</div>' +
        '</div>' +
        /* THANH ĐÁY: điểm bên trái, việc cần làm dồn về mép phải. Chỉ một nút có
           chữ; “Theo dõi” là chữ + chuông trên nền thẻ, “Tủ truyện” là ô icon. */
        '<div class="bar">' +
          '<div class="btn-row">' + readBtn(n, ch) +
            '<button class="btn tx' + (CZ.isFollowed(n) ? ' on' : '') + '" data-followbtn="' + esc(n.slug) + '" aria-pressed="' + CZ.isFollowed(n) + '" title="' + (CZ.isFollowed(n) ? 'Bỏ theo dõi (không báo chương mới nữa)' : 'Theo dõi — báo khi có chương mới') + '" aria-label="' + (CZ.isFollowed(n) ? 'Bỏ theo dõi ' : 'Theo dõi ') + esc(n.title) + '">' + ic('bell', 'i-s') +
              '<span class="lbl">' + (CZ.isFollowed(n) ? 'Đã theo dõi' : 'Theo dõi') + '</span></button>' +
            '<button class="btn ic' + (CZ.inShelf(n) ? ' on' : '') + '" id="shelfBtn" aria-pressed="' + CZ.inShelf(n) + '" title="' + (CZ.inShelf(n) ? 'Bỏ khỏi tủ truyện' : 'Lưu vào tủ truyện') + '" aria-label="' + (CZ.inShelf(n) ? 'Bỏ khỏi tủ truyện ' : 'Lưu vào tủ truyện ') + esc(n.title) + '">' + ic('shelf', 'i-s') +
              '<span class="lbl" hidden>' + (CZ.inShelf(n) ? 'Đã lưu' : 'Tủ truyện') + '</span></button>' +
          '</div>' +
          (ch && n.chapters ? '<div class="mini"><div class="ln"><span>Đang đọc ' + ch + ' / ' + n.chapters + '</span><b>' + pct + '%</b></div>' +
            '<div class="tk"><i style="width:' + pct + '%"></i></div></div>' : '') +
        '</div>' +
      '</div>';
    /* bìa hỏng / chưa có ảnh: khung vẫn có tên truyện thay vì để trống trơn */
    var cw = $('#shero .cover'), cim = cw ? cw.querySelector('img') : null;
    if (cim) cim.addEventListener('error', function () { if (cw && cw.isConnected) cw.classList.add('noimg'); });
    if (cw && (!cim || (cim.complete && !cim.naturalWidth))) cw.classList.add('noimg');
    var cbg = $('#shero .hBg');
    if (cbg) cbg.addEventListener('error', function () { cbg.remove(); });
    // Keep the control available: measuring before fonts/layout settle used to
    // delete it permanently. Preserve expansion when votes/stats repaint hero.
    var sw = $('#synWrap'), tg = $('#synToggle');
    syncSynopsis(sw);
    if (tg) tg.addEventListener('click', function () {
      synopsisOpen = !synopsisOpen;
      sw.classList.toggle('open', synopsisOpen);
      syncSynopsis(sw);
      tg.setAttribute('aria-expanded', String(synopsisOpen));
      tg.querySelector('.syn-label').textContent = synopsisOpen ? 'Thu gọn' : 'Đọc giới thiệu đầy đủ';
    });
    var sh = $('#shelfBtn');
    if (sh) sh.addEventListener('click', function () {
      openShelfModal(n);
    });
    /* Nút Thích ở TRANG TRUYỆN đã bỏ — chỉ còn thích từng chương trong trang đọc;
       mã cũ giữ lại để HTML đang cache còn nút thì vẫn chạy. */
    var lb = $('#likeBtn');
    if (lb) lb.addEventListener('click', function () {
      var on = CZ.toggleLike(n, 0);
      var before = CZ.likeCount(n, 0);
      function paint(v) {
        lb.classList.toggle('on', on);
        lb.setAttribute('aria-pressed', on);
        var sp = lb.querySelector('span');
        if (sp) sp.textContent = (on ? 'Đã thích' : 'Thích') + (v ? ' · ' + num(v) : '');
      }
      /* số nhảy NGAY khi bấm (bệnh cũ: chờ Worker trả về nên bỏ thích không thấy giảm) */
      paint(Math.max(0, before + (on ? 1 : -1)));
      CZ.pop(lb);
      CZ.vote(n.slug, on, 0).then(function (r) {
        if (r && r.ok) {
          paint(r.total != null ? r.total : r.votes);
          CZ.toast(on ? 'Đã thích · ' + num(r.total != null ? r.total : r.votes) + ' phiếu' : 'Đã bỏ thích');
        } else CZ.toast(on ? 'Đã thích. Lưu trên máy này.' : 'Đã bỏ thích');
      });
    });
    /* khóa mật mã: nút Đọc dẫn xuống hộp nhập mật mã ở phần chương */
    var lk = $('#lockBtn');
    if (lk) lk.addEventListener('click', function () {
      var g = $('#lockGate');
      if (g) g.scrollIntoView({ behavior: CZ.reduce ? 'auto' : 'smooth', block: 'center' });
      var inp = $('#unlockPw');
      if (inp) setTimeout(function () { inp.focus({ preventScroll: true }); }, 250);
    });
    /* chốt 18+: nút Đọc thành modal xác nhận, xác nhận xong mở thẳng chương */
    var ag = $('#adultGate');
    if (ag) ag.addEventListener('click', function () {
      adultGuard(function () {
        renderStory();
        var want = CZ.progress(n) || 1;
        enterReader(Math.max(1, Math.min(CHS.length, want)));
      });
    });
    /* Nút “Đặt lại xác nhận 18+” đã bỏ: muốn xoá ghi nhớ thì xoá dữ liệu trang
       trong trình duyệt. */
    bindRating();
    renderInfo();
    var ct = $('#tabChapCt');
    if (ct) ct.textContent = n.canRead ? n.chapters : '';
    $('#crumb').innerHTML = '<a href="/">Trang chủ</a> ' + ic('right', 'i-s') + ' <a href="/#thu-vien">Thư viện</a> ' +
      ic('right', 'i-s') + ' <b>' + esc(n.title) + '</b>';
    /* Số chương KHÔNG nhắc lại ở đây nữa: tab “Danh sách chương” đã mang sẵn con
       số, thêm một dòng “Đang có N chương” chỉ làm loãng thanh công cụ. */
    var ccount = $('#chapCount');
    if (ccount) ccount.textContent = '';
    /* mở truyện là đã biết hết chương hiện có → huy hiệu “N chương mới” tắt */
    if (CZ.markFollowSeen) CZ.markFollowSeen(n);
    /* góc tương tác của trang truyện: hàng reaction sticker (tính năng được
       giữ lại của bộ 1.19.0 — luôn hiện, không còn công tắc bật/tắt). */
  }

  /* Tab Thông tin chỉ chứa metadata; tóm tắt nằm ở đầu trang. */
  function renderInfo() {
    var n = N, ch = CZ.progress(n), st = CZ.statsOf(n);
    /* Bố cục vòng 78 (phương án A): mỗi mục là NHÃN in hoa cỡ nhỏ nằm trên,
       giá trị ngay bên dưới — mắt không phải nhảy sang mép phải của khung
       1032px như bảng hai cột cũ. Lưới ba cột, không kẻ ngang giữa các mục;
       chỉ một đường kẻ mảnh đóng phần dữ liệu. Tác giả và couple tự là link. */
    var chPct = ch && n.chapters ? progressPct(n, ch) : 0;
    /* Tác giả và couple là ĐÍCH ĐẾN, không chỉ là chữ: bấm vào ô là sang danh
       sách của người đó. Dùng lại hai route có sẵn (/tac-gia/, /couple/) nên
       không thêm trang mới; toàn bộ ô bấm được, không chỉ chữ. */
    var authorURL = n.author ? '/tac-gia/?q=' + encodeURIComponent(CZ.slugify(n.author)) : '';
    /* mỗi couple một đích — xem chú thích ở khối danh tính phía trên */
    var coupleCells = CZ.couplesOf(n).map(function (cp) {
      return { t: cp, u: '/couple/?q=' + encodeURIComponent(CZ.slugify(cp)) };
    });
    /* Thể loại (01/12, mục 2.1): mỗi tên là link về thư viện đã lọc /?genre=… —
       nơi này cũng là đích của nhãn “+N” trên thẻ (hash #thong-tin). Nhiều link
       trong một ô nên KHÔNG dùng lớp phủ cả ô (.has-lnk) của Tác giả/Couple. */
    var genres = CZ.genresOf(n);
    var cells = [
      ['Tác giả', n.author || '—', '', authorURL],
      ['Couple', coupleCells.length ? coupleCells : '—', ''],
      ['Năm', n.year || '—', ''],
      ['Thể loại', genres.length ? genres.map(function (g) {
        /* 10/12/2026: chip thể loại về TRANG THỂ LOẠI (/the-loai/<slug>/) thay
           vì /?genre=… — trang chủ lọc tại chỗ nhưng người đọc không thấy gì
           xảy ra (lưới nằm dưới hero), nên bấm xong như không ăn. */
        return { t: g, u: '/the-loai/' + encodeURIComponent(CZ.slugify(g)) + '/' };
      }) : '—', ''],
      ['Tình trạng', CZ.statusLabel(n.statusCls || n.status), ''],
      /* nhãn đã nói “chương” nên giá trị chỉ còn con số (bản cũ in “39 chương”) */
      ['Số chương', n.canRead ? String(n.chapters) : '0', 'num'],
      ['Đã đọc', ch && n.chapters ? ch + '/' + n.chapters + ' · ' + chPct + '%' : 'chưa đọc',
        ch && n.chapters ? 'acc' : 'dim'],
      ['Cập nhật', n.updated ? String(CZ.dateVN(n.updated)) : '—', 'num']
    ];
    if (st && st.views) cells.push(['Lượt đọc', num(st.views), 'num']);
    if (st && st.votes) cells.push(['Phiếu', num(st.votes), 'num']);
    var info = $('#storyInfo');
    if (!info) return;
    info.innerHTML = '<dl class="igrid">' + cells.map(function (c) {
      /* Thể loại (05/12/2026): trước là các chữ gạch chân chấm nối bằng "·" —
         trong ô lưới hẹp (>1 loại) nó xuống dòng lộn xộn và trông như chữ thường
         bị gạch. Nay mỗi thể loại là CHIP nhỏ cùng kiểu nhãn trên thẻ, xuống
         hàng gọn; vẫn là link thật về /?genre=… (bấm được, bàn phím tới được). */
      var val = Array.isArray(c[1]) ? c[1].map(function (l) {
        return '<a class="gchip" href="' + esc(l.u) + '" title="Xem mọi truyện thể loại ' + esc(l.t) + '">' + esc(l.t) + '</a>';
      }).join('') : esc(String(c[1]));
      if (c[3] && c[1] !== '—') {
        val = '<a class="lnk" href="' + esc(c[3]) + '" title="Xem mọi truyện của ' +
          esc(String(c[1])) + '">' + val + ic('right', 'i-s') + '</a>';
      }
      return '<div class="ikv' + (c[3] && c[1] !== '—' ? ' has-lnk' : '') + '"><dt>' + esc(c[0]) +
        '</dt><dd' + (c[2] ? ' class="' + c[2] + '"' : '') + '>' + val + '</dd></div>';
    }).join('') + '</dl>';
  }
  /* một dòng chương: số · tên (tô sáng khi tìm) · dấu đã đọc / đã đánh dấu.
     Ký hiệu ngoại truyện là S (S1, S2…; S khi không ghi số) — gọn hơn NT cũ
     và khớp với nhãn trong mục lục, trang đọc, bình luận. */
  /* 24/12/2026 (đợt F8) — KHOÁ CHƯƠNG HỘI VIÊN, dùng chung cho Mục lục trang
     đọc (#tocList) và tab Danh sách chương (#chapGrid): cùng một phép tính
     freeLimit, cùng một luật khoá (ngoại truyện khoá, lời mở đầu miễn phí,
     chương chính quá ngưỡng thì khoá), cùng một đường phân ngưỡng tối giản
     .toc-vip-divider thay cho banner đóng khung cũ. CSS ở cz-reader.css. */
  /* đ không phải dấu tổ hợp — NFD không tách, phải tự đổi (đồng bộ Worker). */
  function vipNorm(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd'); }
  function vipFreeLimit() {
    if (srvLockKnown) return srvFreeLimit;
    var mains = CHS.filter(function (x) { return !/(lời mở đầu|mở đầu|prologue|mở màn|văn án|giới thiệu|ngoại truyện|phiên ngoại|extra|special|bonus)/i.test(String(x.t || '')); });
    return mains.length <= 2 ? mains.length : Math.max(2, Math.floor(mains.length / 3));
  }
  function chapVipLocked(i, limit) {
    if (tocVip) return false;
    if (srvLockKnown) return !!(CHS[i] && CHS[i].locked);
    var t = vipNorm(CHS[i] && CHS[i].t);
    if (/ngoai truyen|phien ngoai|extra|special|bonus/.test(t)) return true;
    if (/loi mo dau|mo dau|prologue|mo man|van an|gioi thieu/.test(t)) return false;
    var n = 0;
    for (var k = 0; k <= i; k++) {
      var q2 = vipNorm(CHS[k].t);
      if (!/loi mo dau|mo dau|prologue|mo man|van an|gioi thieu|ngoai truyen|phien ngoai|extra|special|bonus/.test(q2)) n++;
    }
    return n > limit;
  }
  function vipDividerHtml(limit) {
    return '<div class="toc-vip-divider"><span>Từ đây dành cho Hội viên · đọc thử ' + limit + ' chương đầu miễn phí</span><button type="button" class="cz-toc-join">Hội viên 10k/tháng →</button></div>';
  }
  function ensureMembershipCss() {
    if (document.querySelector('#czMembershipCss')) return;
    var l = document.createElement('link'); l.id = 'czMembershipCss'; l.rel = 'stylesheet';
    l.href = '/membership-ui.css?v=20261228s1'; document.head.appendChild(l);
  }
  var vipStatusAsked = false;
  /* nạp CSS + gắn listener một lần + hỏi trạng thái Hội viên một lần — gọi từ
     cả hai chỗ vẽ danh sách, chỗ nào chạy trước cũng đủ. */
  function vipChapterSetup() {
    ensureMembershipCss();
    if (!tocMembershipBound) {
      tocMembershipBound = true;
      document.addEventListener('cz:membership-updated', function (e) { tocVip = !!(e.detail && e.detail.active); paintTOC(); renderChapters(); });
      document.addEventListener('click', function (e) {
        var b = e.target.closest('.cz-toc-join');
        if (!b) return;
        import('/membership-ui.js?v=20261224-vietqr-r7').then(function (m) { m.open(); }).catch(function () { CZ.toast('Không mở được thanh toán.'); });
      });
    }
    if (!vipStatusAsked) {
      var token = window.CZ_AUTH && CZ_AUTH.token ? CZ_AUTH.token() : '';
      if (token && CZ.API) {
        vipStatusAsked = true;
        fetch(CZ.API + '/api/membership/status', { headers: { authorization: 'Bearer ' + token }, cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (v) { if (v && v.active && !tocVip) { tocVip = true; paintTOC(); renderChapters(); } })
          .catch(function () {});
      }
    }
  }
  function chapLink(x, prog, marks, q, locked) {
    var on = x.i === prog ? ' now' : '';
    var sp = chapSplit(x.c);
    var no = chapToken(sp);
    return '<a class="cha toc-row k-' + chapKindCls(sp) + on + (locked ? ' is-locked' : '') + '" href="' + chapterPath(x.i) + '" data-ch="' + x.i + '" title="' + esc(x.c.t) + '">' +
      '<span class="no">' + no + '</span><span class="nm toc-title">' + hl(sp.name, q) + '</span>' +
      (marks.indexOf(x.i) >= 0 ? '<span class="done marked" title="Chương đã đánh dấu">' + ic('bookmark', 'i-s') + '</span>'
        : x.i < prog ? '<span class="done" title="Đã đọc">' + ic('check', 'i-s') + '</span>'
        : locked ? '<span class="toc-lock" aria-label="Cần Hội viên" title="Chương dành cho Hội viên">' + ic('lock', 'i-s toc-lock-icon') + '</span>' : '') + '</a>';
  }
  function hl(t, q) {
    if (!q) return esc(t);
    try { return esc(t).replace(new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark class="hit">$1</mark>'); }
    catch (e) { return esc(t); }
  }
  /* bộ nhiều chương: gom thành từng nhóm 24 chương, mở nhóm đang đọc, các nhóm khác gấp lại
     (mở/đóng bằng grid-template-rows nên chiều cao chạy mượt, không giật) */
  function renderChapters() {
    if (!N || !N.canRead) {
      /* Bộ chưa đăng chương: KHÔNG lặp lại câu “chưa có chương nào / Sắp ra mắt”
         (nhãn trạng thái ở đầu trang đã nói) — nhưng tab “Danh sách chương” khi
         đó chỉ còn ô tìm + 2 nút, trống trơn như hỏng (ảnh 01/12: Love Me To Hurt
         Me). Vì vậy ẨN cả ô tìm/sắp xếp/Tới chương, chỉ để một dòng mời theo dõi. */
      $('#chapGrid').innerHTML = '<p class="chnone">Chương đầu chưa lên sóng. Theo dõi truyện để nhận thông báo khi có chương mới.</p>';
      var cb = $('#chapBar'); if (cb) cb.hidden = true;   /* không để ô tìm/2 nút rỗng trên đầu lời nhắn */
      return;
    }
    var cb0 = $('#chapBar'); if (cb0) cb0.hidden = false;
    vipChapterSetup();
    var prog = CZ.progress(N);
    var marks = CZ.marks(N);
    var q = chState.q.toLowerCase();
    /* khoá Hội viên: tính ngưỡng một lần cho cả lượt vẽ; đường phân ngưỡng chỉ
       chèn khi danh sách còn theo thứ tự đăng (đảo "mới trước" thì ranh giới
       miễn phí/Hội viên không còn là một điểm). */
    var lockCtx = { limit: vipFreeLimit(), divider: chState.sort !== 'new', divDone: tocVip };
    function chapRow(x) {
      var locked = chapVipLocked(x.i - 1, lockCtx.limit);
      var div = '';
      if (locked && lockCtx.divider && !lockCtx.divDone) { lockCtx.divDone = true; div = vipDividerHtml(lockCtx.limit); }
      return div + chapLink(x, prog, marks, q, locked);
    }
    var list = CHS.map(function (c, i) { return { c: c, i: i + 1 }; })
      .filter(function (x) { return !q || x.c.t.toLowerCase().indexOf(q) >= 0 || String(x.i) === q || String(chapSplit(x.c).no) === q; });
    if (chState.sort === 'new') list.reverse();
    var gopen = chState.gopen || (chState.gopen = {});
    function bindVols() {
      $$('#chapGrid .cvol').forEach(function (b) {
        b.addEventListener('click', function () {
          var gi = b.dataset.g;
          var grp = $('#chapGrid .cgroup[data-g="' + gi + '"]');
          if (!grp) return;
          var open = !grp.classList.contains('on');
          grp.classList.toggle('on', open);
          b.classList.toggle('on', open);
          b.setAttribute('aria-expanded', open ? 'true' : 'false');
          gopen[gi] = open;
        });
      });
    }
    function volBlock(key, title, rows, autoOpen) {
      if (!rows.length) return '';
      var open = gopen[key] == null ? autoOpen : !!gopen[key];
      gopen[key] = open;
      /* số mục: chỉ in khi nhóm có từ 2 mục và không phải nhóm chương (nhãn
         “Chương 25–36” đã là con số rồi). Đặt NGAY SAU nhãn, không đẩy ra mép
         phải khung 1000px — để xa thế mắt không nối được số với nhãn. */
      /* khoá của nhóm chương có dạng “main0” / “m0_0” — nhãn đã là con số rồi */
      var isChap = /^(?:main|m)\d/.test(key);
      var cnt = (isChap || rows.length < 2) ? '' :
        '<span class="cv-n">' + rows.length + '</span>';
      return '<button class="cvol' + (open ? ' on' : '') + '" data-g="' + key + '" type="button" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          ic('right', 'i-s') + '<span class="cv-lbl">' + title + '</span>' + cnt +
          '</button>' +
        '<div class="cgroup' + (open ? ' on' : '') + '" data-g="' + key + '"><div class="chapgrid">' +
          rows.map(chapRow).join('') + '</div></div>';
    }
    if (!q) {
      /* Gom theo CỤM LIỀN NHAU, không gom theo loại: thứ tự đăng là bất khả
         xâm phạm. Nếu một loại xuất hiện ở hai chỗ (lời tác giả vừa mở đầu vừa
         kết), gom theo loại sẽ dồn cả hai về chỗ xuất hiện đầu tiên — tức là
         dời bài. Ở đây mỗi cụm giữ nguyên vị trí của nó; cùng một loại xuất
         hiện hai lần thì thành hai nhóm, đúng như tác giả đăng. */
      var GNAME = {
        prologue: 'Lời mở đầu truyện',
        author: 'Lời tác giả',
        end: 'Lời kết',
        extra: 'Ngoại truyện',
        note: 'Ghi chú',
        chap: 'Chương'
      };
      var runs = [], lastKey = null;
      list.forEach(function (x) {
        var sp = chapSplit(x.c);
        var key = sp.group || (sp.no ? 'chap' : 'note');
        if (!runs.length || key !== lastKey) { runs.push({ key: key, rows: [] }); lastKey = key; }
        runs[runs.length - 1].rows.push(x);
      });
      var chapCount = runs.reduce(function (n, r) { return n + (r.key === 'chap' ? r.rows.length : 0); }, 0);
      if (runs.length > 1 || chapCount > 24) {
        var hasCur = list.some(function (x) { return x.i === prog; });
        var opened = false;
        var html = '';
        runs.forEach(function (run, ri) {
          var auto = !opened && (run.rows.some(function (x) { return x.i === prog; }) || !hasCur) && run.rows.length;
          if (auto) opened = true;
          if (run.key !== 'chap') {
            /* khoá DOM kèm chỉ số cụm: cùng một loại ở hai chỗ thì hai khoá khác
               nhau, không đè lên nhau khi gấp/mở */
            html += volBlock(run.key + ri, GNAME[run.key], run.rows, !!auto);
            return;
          }
          if (run.rows.length > 24) {
            var per = 24;
            for (var gi = 0; gi * per < run.rows.length; gi++) {
              var chunk = run.rows.slice(gi * per, gi * per + per);
              /* nhãn lấy số chương THẬT ở hai đầu nhóm, không lấy vị trí */
              var a = 0, z = 0;
              chunk.forEach(function (x) {
                var n = chapSplit(x.c).no;
                if (n) { if (!a) a = n; z = n; }
              });
              if (!a) a = chunk[0].i;
              if (!z) z = chunk[chunk.length - 1].i;
              var cauto = !opened && (chunk.some(function (x) { return x.i === prog; }) || !hasCur);
              if (cauto) opened = true;
              html += volBlock('m' + ri + '_' + gi, 'Chương ' + a + '–' + z, chunk, cauto);
            }
          } else {
            html += volBlock('main' + ri, GNAME.chap, run.rows, !!auto);
          }
        });
        $('#chapGrid').innerHTML = html;
        bindVols();
        return;
      }
    }
    /* BỎ PHÂN TRANG: in ra HẾT kết quả. Nhánh này chỉ chạy khi ĐANG TÌM/LỌC —
       không có q thì danh sách đã được gộp theo cụm và in đủ ở nhánh trên rồi.
       Nên bệnh cũ là: vừa gõ tìm là kết quả bị cắt còn 24 mục kèm cụm
       Trước · "Trang 2/9" · Sau, trong khi toàn bộ danh sách đã nằm sẵn trong bộ
       nhớ và ô "Tới chương" ngay phía trên đã biết chính xác số cần tới. Lọc là
       để THU hẹp, không phải để chia nhỏ cái vừa thu được. Chi phí của việc in
       hết nằm ở số nút DOM, nên mỗi dòng .cha mang content-visibility:auto (xem
       cz-reader.css): hàng chưa lăn tới thì trình duyệt bỏ qua dàn trang và vẽ. */
    $('#chapGrid').innerHTML = list.length
      ? list.map(chapRow).join('')
      : '<div class="empty wide">Không tìm thấy chương nào khớp.</div>';
  }
  var chapQT = null;
  $('#chapQ').addEventListener('input', function (e) {
    clearTimeout(chapQT);
    var v = e.target.value;
    chapQT = setTimeout(function () { chState.q = v.trim(); renderChapters(); }, 150);
  });
  /* Thứ tự chương: MỘT nút, bấm là đảo giữa cũ/mới. Nhãn + mũi tên đổi theo trạng
     thái; không còn hai khối tô trắng để mắt phải đọc cả cặp. */
  function paintSort() {
    var b = $('#chapSort'); if (!b) return;
    var isNew = chState.sort === 'new';
    b.dataset.sort = chState.sort;
    b.setAttribute('aria-label', 'Thứ tự chương: ' + (isNew ? 'mới nhất trước' : 'cũ nhất trước') + ' — bấm để đổi');
    var lbl = b.querySelector('.lbl'); if (lbl) lbl.textContent = isNew ? 'Mới nhất' : 'Cũ nhất';
    /* data-ic được thay bằng <svg class="i"> lúc khởi động, nên đổi icon bằng cách
       thay chính thẻ svg đó (không dựa vào lớp bọc). */
    var box = b.querySelector('.i'); if (box) box.outerHTML = ic(isNew ? 'down' : 'up', 'i-s');
  }
  paintSort();
  $('#chapSort').addEventListener('click', function () {
    chState.sort = chState.sort === 'new' ? 'old' : 'new';
    paintSort();
    renderChapters();
  });
  /* người đọc gõ số chương nhìn thấy trên danh sách — số đó lấy từ tên chương nên
     có thể lệch vị trí (truyện có “Lời Mở Đầu”), vì vậy dò theo nhãn trước */
  function gotoChapter(want) {
    if (!want || !CHS.length) return;
    var pos = 0;
    for (var i = 0; i < CHS.length; i++) {
      if (chapSplit(CHS[i]).no === want) { pos = i + 1; break; }
    }
    if (!pos) pos = Math.max(1, Math.min(CHS.length, want));
    openChapterURL(pos);
  }
  function jumpFrom(el) {
    var want = parseInt(el.value, 10);
    if (!want) return;
    el.value = '';
    gotoChapter(want);
  }
  $('#chapJump').addEventListener('change', function (e) { jumpFrom(e.target); });
  $('#chapJump').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); jumpFrom(e.target); }
  });
  var goBtn = $('#chapGo');
  if (goBtn) goBtn.addEventListener('click', function () { jumpFrom($('#chapJump')); });

  /* ======================= 3b. BÌNH LUẬN =================================
     Dùng chung khung bình luận của CZ.comments (cz-app.js) cho CẢ HAI nơi:
       · tab "Đánh giá" của trang truyện   → bình luận chung của bộ (ch = 0)
       · ngay trong TRANG ĐỌC              → bình luận theo từng chương
     Vì vậy người đọc không phải thoát trang đọc mới góp ý được.               */
  var CMT_STORY = null, CMT_READER = null;
  function mountComments() {
    var box = $('#giscus');
    /* N = null trên trang “Không tìm thấy truyện” (showError trả về trước khi
       gán N) — bấm tab/khối bình luận lúc đó không được ném TypeError (sweep
       từng bắt: đọc slug của null). Trang đọc có sẵng guard này ở mountReaderComments. */
    if (!box || !N) return;
    CMT_STORY = CZ.comments.mount(box, {
      slug: N.slug, ch: 0, title: 'Đánh giá & bình luận', chapterFilter: false, hint: '',
      chLabels: chLabels(), chTitles: chTitles(),
      onChanged: function (n) { bumpTabCount(n, true); }
    });
    /* đăng nhập xong (quay về từ Supabase) thì vẽ lại khung để hiện ô viết */
    if (window.CZ_AUTH && window.CZ_AUTH.onAuth) window.CZ_AUTH.onAuth(function () { if (CMT_STORY && TAB.loaded.cmt) CMT_STORY.reload(); });
  }
  /* khung bình luận TRONG TRANG ĐỌC — gắn theo chương đang mở */
  function mountReaderComments() {
    var box = $('#rdCmts');
    if (!box || !N) return;
    if (!CMT_READER) {
      CMT_READER = CZ.comments.mount(box, {
        slug: N.slug, ch: cur, chLabel: chapLabel(cur), chLabels: chLabels(),
        chTitle: chapTitle(cur), chTitles: chTitles(), compact: true,
        title: 'Bình luận',
        hint: '',
        /* số ở tab lọc/tiêu đề phải đổi ngay sau khi người đọc gửi hoặc xoá —
           không có chỗ này thì con số đứng yên ở giá trị lúc mở chương */
        onChanged: function () { syncReaderTab(box); }
      });
    } else {
      CMT_READER.setChapter(cur, chapLabel(cur), chapTitle(cur));
      /* tiêu đề giữ nguyên “Bình luận”; số chương đã hiện ở tab lọc bên dưới,
         không lặp lại thành “Bình luận Chương 3” mỗi lần lật chương */
    }
  }
  /* tab “Bình luận” của trang đọc mang số bình luận của CẢ BỘ (bấm vào là thấy
     đủ, kể cả bình luận chung). Trước đây nó đứng yên ở số cũ nên người đọc
     tưởng bình luận vừa gửi/xoá không được tính. */
  function syncReaderTab(box) {
    var btn = document.querySelector('#rdActs [data-cmt-count]');
    if (!btn) return;
    var w = box && box.querySelector('.cmt-filters .tab[data-f="all"] .ct');
    var n = parseInt(String((w && w.textContent) || '').replace(/[^0-9]/g, '') || '0', 10) || 0;
    var lbl = btn.querySelector('.lbl');
    if (lbl) lbl.textContent = n ? 'Bình luận (' + num(n) + ')' : 'Bình luận';
    btn.setAttribute('data-cmt-count', String(n));
    btn.setAttribute('title', n ? n + ' bình luận trong bộ này' : 'Bình luận');
  }
  function bumpTabCount(delta, set) {
    var tab = $('#storyTabs .stab[data-tab="cmt"]');
    if (!tab) return;
    var cur = parseInt(tab.getAttribute('data-count') || '0', 10) || 0;
    var n = set ? Math.max(0, delta) : Math.max(0, cur + delta);
    tab.setAttribute('data-count', n);
    tab.innerHTML = 'Đánh giá' + (n ? ' <span class="ct">' + n + '</span>' : '');
  }
  function timeAgo(iso) {
    var t = Date.parse(iso);
    if (!t) return '';
    var s = Math.floor((Date.now() - t) / 1000);
    if (s < 60) return 'vừa xong';
    if (s < 3600) return Math.floor(s / 60) + ' phút trước';
    if (s < 86400) return Math.floor(s / 3600) + ' giờ trước';
    if (s < 604800) return Math.floor(s / 86400) + ' ngày trước';
    return new Date(t).toLocaleDateString('vi-VN');
  }

  /* ======================= 4. TRANG ĐỌC ================================= */
  var FONTS = [
    { k: 'serif', l: 'Serif' },
    { k: 'sans', l: 'Sans' }
  ];
  /* §1.41 — ba mức đo lại theo ký tự/dòng THẬT của Literata trên data/book
     (0,479 em/ký tự, cột = k − 48px lề, --rd-size 18px): 640 → ~69, 680 → ~73,
     820 → ~90. 'Vừa' 720 cũ ra ~78 (ngoài dải 60–75); 'Rộng' 900 cũ ra ~99 —
     quá dài tới mức mắt mất chỗ quay về đầu dòng, nên rút còn 820 vẫn rộng hơn
     'Vừa' mà không phá bố cục điện thoại. tests/t_rd_measure.js tính lại ba con
     số này từ token mỗi lần chạy, và khoá mức 'Rộng' dưới trần 95. */
  var WIDTHS = [{ k: 640, l: 'Hẹp' }, { k: 680, l: 'Vừa' }, { k: 820, l: 'Rộng' }];

  /* ======================= 4b. TƯƠNG TÁC ĐỌC ============================
     Chỉ còn hàng reaction sticker cuối chương — LUÔN bật, không có công tắc.
     ====================================================================== */

  function applyRD() {
    var s = CZ.rdGet();
    /* nền đọc chỉ còn TỐI — gán cứng để cấu hình cũ trong máy không kéo về kem/trắng */
    document.body.dataset.rd = 'toi';
    document.body.dataset.rdFont = s.font || 'serif';
    var el = $('#rdText');
    if (el) {
      el.classList.remove('nofont');
      el.classList.toggle('just', !!Number(s.justify));
    }
    document.documentElement.style.setProperty('--rd-size', (s.size||18) + 'px');
    document.documentElement.style.setProperty('--rd-line', s.line || 1.85);
    document.documentElement.style.setProperty('--rd-para', (s.para||1.05) + 'em');
    document.documentElement.style.setProperty('--rd-w', (s.width||680) + 'px');
    /* đảm bảo font family được áp ngay cả khi CSS cũ còn cache */
    if (el) {
      var fontMap = {
        'serif': 'var(--font-head)',
        'sans': '"Be Vietnam Pro", var(--font)'
      };
      var fam = fontMap[s.font] || 'var(--font-head)';
      el.style.fontFamily = fam;
    }
    /* nền đọc đổi thì thanh trình duyệt đổi theo, không ở lại màu của nền giấy */
    if (CZ.themeMeta) CZ.themeMeta();
  }
  function paintSettings() {
    var s = CZ.rdGet();
    function row(label, key, opts) {
      return '<div class="srow2"><span>' + label + '</span><div class="opts">' + opts.map(function (o) {
        var on = String(s[key]) === String(o.k);
        return '<button data-set="' + key + '" data-v="' + o.k + '" class="' + (on ? 'on' : '') + '">' + o.l + '</button>';
      }).join('') + '</div></div>';
    }
    function grp(title, body) {
      return '<div class="sgrp"><h5>' + title + '</h5>' + body + '</div>';
    }
    function sliderRow(label, key, min, max, step, unit) {
      var v = s[key] != null ? s[key] : (key==='size'?18:key==='line'?1.85:key==='para'?1.05:680);
      return '<div class="srow2 sl"><div class="sl-head"><span>' + label + '</span><b id="sl-'+key+'">' + v + (unit||'') + '</b></div>' +
        '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '" data-range="' + key + '" aria-label="' + label + '">' +
        '</div>';
    }
    $('#setBody').innerHTML =
      '<div class="rdset-preview"><span class="rdset-preview-mark" aria-hidden="true">Aa</span>' +
        '<div class="rdset-preview-copy"><div><b>Mẫu chữ</b><span id="rdsetPreviewMeta"></span></div>' +
        '<p id="rdsetPreviewText">Một dòng mẫu để xem trước cách bạn sẽ đọc.</p></div></div>' +
      grp('Cách hiển thị', row('Độ rộng cột chữ', 'width', WIDTHS)) +
      grp('Chữ',
        sliderRow('Cỡ chữ', 'size', 14, 28, 1, 'px') +
        row('Kiểu chữ', 'font', FONTS) +
        sliderRow('Giãn dòng', 'line', 1.4, 2.4, 0.05, '') +
        sliderRow('Giãn đoạn', 'para', 0.6, 1.8, 0.05, 'em') +
        row('Căn đều hai bên', 'justify', [{ k: 0, l: 'Tắt' }, { k: 1, l: 'Bật' }])) +
      /* Bỏ nhóm “Tương tác & kiểu đọc” (Bionic/Terminal/Zen/âm thanh/góp gạch)
         — sticker là tính năng được giữ lại nên luôn hiện, không còn công tắc. */
      '<div class="srow2" style="border:0"><span></span>' +
      '<button class="btn ghost sm" id="setReset">Về mặc định</button></div>';
    function syncSettingsPreview(pref) {
      var sample = $('#rdsetPreviewText'), meta = $('#rdsetPreviewMeta');
      if (!sample) return;
      var font = pref.font === 'sans' ? '"Be Vietnam Pro", var(--font)' : 'var(--font-head)';
      sample.style.fontFamily = font;
      sample.style.fontSize = (Number(pref.size) || 18) + 'px';
      sample.style.lineHeight = String(Number(pref.line) || 1.85);
      if (meta) meta.textContent = (pref.font === 'sans' ? 'Sans' : 'Serif') + ' · ' +
        (Number(pref.size) || 18) + 'px · dòng ' + (Number(pref.line) || 1.85);
    }
    syncSettingsPreview(s);
    $$('#setBody [data-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.dataset.set, v = b.dataset.v;
        var patch = {};
        patch[key] = (key === 'size' || key === 'width' || key === 'line' || key === 'para') ? Number(v) : (key === 'justify' ? Number(v) : v);
        CZ.rdSet(patch);
        applyRD(); paintSettings(); relayout();
      });
    });
    $$('#setBody [data-range]').forEach(function (r) {
      var key = r.dataset.range;
      function update(val) {
        var patch = {}; patch[key] = Number(val);
        CZ.rdSet(patch);
        applyRD(); relayout();
        syncSettingsPreview(CZ.rdGet());
        var lab = document.getElementById('sl-'+key);
        if (lab) lab.textContent = val + (key==='size'?'px':key==='para'?'em':'');
      }
      r.addEventListener('input', function () { update(this.value); });
      r.addEventListener('change', function () { update(this.value); });
    });
    $('#setReset').addEventListener('click', function () {
      CZ.rdSet({ size: 18, font: 'serif', line: 1.85, para: 1.05, theme: 'toi', width: 680, justify: 0 });
      applyRD(); paintSettings(); relayout(); CZ.toast('Đã đặt lại mặc định.');
    });
  }
  /* Nhãn nhóm của mục lục — cùng tên với danh sách chương để hai nơi khớp nhau */
  var GNAME_TOC = {
    chap: 'Chương',
    prologue: 'Lời mở đầu truyện',
    author: 'Lời tác giả',
    end: 'Lời kết',
    extra: 'Ngoại truyện',
    note: 'Ghi chú'
  };
  function paintTOC() {
    $('#tocName').textContent = 'Mục lục';
    var pr = CZ.progress(N);
    var chapN = 0;
    CHS.forEach(function (c) {
      var sp = chapSplit(c);
      if ((sp.group || (sp.no ? 'chap' : 'note')) === 'chap') chapN++;
    });
    var otherN = CHS.length - chapN;
    $('#tocSub').textContent = chapN + ' chương' + (otherN ? ' · ' + otherN + ' mục khác' : '');
    var q = ($('#tocQ').value || '').trim().toLowerCase();
    var marks = CZ.marks(N);
    /* lọc trước, rồi mới gom cụm — thứ tự đăng giữ nguyên, không dời mục nào */
    var freeLimit = vipFreeLimit();
    var rows = [];
    CHS.forEach(function (c, i) {
      var n = i + 1, sp = chapSplit(c);
      var hit = !q || c.t.toLowerCase().indexOf(q) >= 0 || String(n) === q || String(sp.no) === q;
      if (hit) rows.push({ i: i, n: n, sp: sp, key: sp.group || (sp.no ? 'chap' : 'note') });
    });
    var parts = [], run = [], lastKey = null;
    function flush() {
      if (!run.length) return;
      parts.push('<div class="toc-grp"><span>' + (GNAME_TOC[lastKey] || 'Khác') + '</span><i>' + run.length + '</i></div>');
      Array.prototype.push.apply(parts, run);
      run = [];
    }
    var tocDivDone = tocVip;
    rows.forEach(function (r) {
      if (r.key !== lastKey) { flush(); lastKey = r.key; }
      var on = r.n === cur;
      var locked = chapVipLocked(r.i, freeLimit);
      if (locked && !tocDivDone) { tocDivDone = true; run.push(vipDividerHtml(freeLimit)); }
      run.push('<a href="' + chapterPath(r.n) + '" data-ch="' + r.n + '" class="toc-row' + (on ? ' on' : '') +
        (r.n < pr ? ' read' : '') + (locked ? ' is-locked' : '') + '">' +
        '<span class="no">' + chapToken(r.sp) + '</span>' +
        '<span class="nm toc-title">' + esc(r.sp.name || r.sp.t || '') + '</span>' +
        (on ? '<span class="now">đang đọc</span>'
          : marks.indexOf(r.n) >= 0 ? '<span class="ck">' + ic('bookmark', 'i-s') + '</span>'
          : r.n < pr ? '<span class="ck">' + ic('check', 'i-s') + '</span>'
          : locked ? '<span class="toc-lock" aria-label="Cần Hội viên" title="Chương dành cho Hội viên">' + ic('lock', 'i-s toc-lock-icon') + '</span>' : '<span></span>') +
        '</a>');
    });
    flush();
    /* đợt F8: banner đóng khung #czTocMembership bị thay bằng đường phân
       ngưỡng .toc-vip-divider nằm NGAY TRONG danh sách — gỡ vỏ cũ nếu còn. */
    vipChapterSetup();
    var legacySummary = document.getElementById('czTocMembership');
    if (legacySummary) legacySummary.remove();
    $('#tocList').innerHTML = parts.join('') || '<div class="empty bare">Không có chương nào khớp.</div>';
    paintTOCFoot();
  }
  /* chân khung: vị trí + thanh tiến độ + tên chương đang đọc */
  function paintTOCFoot() {
    var host = $('#tocFoot');
    if (!host || !CHS.length) return;
    var sp = chapSplit(CHS[cur - 1] || {});
    var total = chapTotal();
    var no = sp.no || 0;
    var pct = total ? Math.round(no / total * 100) : 0;
    host.innerHTML = '<span class="pos">' + (no ? no + '/' + total : (GNAME_TOC[sp.group] || 'Mục lục').toLowerCase()) + '</span>' +
      '<span class="bar"><i style="width:' + pct + '%"></i></span>' +
      '<b>' + esc(sp.name || chapLabel(cur)) + '</b>';
  }
  function tocScrollToCur(center) {
    var pan = $('#tocSheet .pb');
    var on = $('#tocList a.on');
    if (!pan || !on) return;
    var r = on.getBoundingClientRect(), pr2 = pan.getBoundingClientRect();
    if (center) pan.scrollTop += (r.top - pr2.top) - (pr2.height / 2 - r.height / 2);
    else if (r.top < pr2.top || r.bottom > pr2.bottom) pan.scrollTop += (r.top - pr2.top) - 12;
  }
  $('#tocQ').addEventListener('input', paintTOC);
  /* Ngăn kéo (mục lục, cài đặt đọc) là MODAL THẬT: khoá cuộn và có tấm phủ chặn
     bấm ra ngoài. Bản trước khai role="dialog" trong HTML rồi JS lại GỠ role ra
     (#tocSheet .pan removeAttribute) — nửa vời như thế còn tệ hơn im lặng: trình
     đọc màn hình không hề biết lớp phủ tồn tại, còn người bấm Tab thì đi tuột ra
     trang sau lưng lớp phủ. Nay trả role về chỗ cũ, thêm aria-modal khi mở, đem
     focus vào ngăn kéo và TRẢ focus về nút mở khi đóng — cùng một lớp bệnh với tám
     hộp thoại đã sửa ở mục 1.21, chỉ khác là chỗ này từng bị chữa ngược. */
  var sheetReturn = null;
  function sheet(id, on) {
    var el = $(id);
    var pan = el && el.querySelector('.pan');
    if (on) {
      if (!sheetReturn) sheetReturn = document.activeElement;
      el.classList.remove('closing');
      el.classList.add('on');
      if (pan) {
        pan.setAttribute('aria-modal', 'true');
        pan.setAttribute('tabindex', '-1');
        try { pan.focus({ preventScroll: true }); } catch (e) { pan.focus(); }
      }
    } else if (el.classList.contains('on')) {
      el.classList.add('closing');                                      /* trượt ra rồi mới ẩn */
      setTimeout(function () {
        el.classList.remove('on'); el.classList.remove('closing');
      }, CZ.msWait ? CZ.msWait() : 150);
      if (pan) pan.removeAttribute('aria-modal');
      if (sheetReturn && sheetReturn.focus) {
        try { sheetReturn.focus({ preventScroll: true }); } catch (e) {}
      }
      sheetReturn = null;
    }
    document.body.classList.toggle('noscroll', on);
  }
  /* Bẫy Tab trong ngăn kéo đang mở: Tab ở mục cuối quay về mục đầu và ngược lại.
     Nghe trên document vì focus có thể rơi ra ngoài đúng lúc người dùng bấm Tab —
     chính là lỗi mà t_dialog_apg đã bắt cho hộp thoại ở mục 1.21. */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var open = $('#tocSheet.on') || $('#setSheet.on');
    if (!open) return;
    var pan = open.querySelector('.pan');
    if (!pan) return;
    /* lọc bằng disabled/hidden thay vì offsetParent: ngăn kéo đang mở thì mọi thứ
       trong nó đều thấy được, còn offsetParent thì bằng 0 trong môi trường không
       bố cục (jsdom) — lấy nó làm điều kiện là bẫy Tab chết im lặng trong test. */
    var f = Array.prototype.filter.call(
      pan.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (x) { return !x.disabled && !x.hidden; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (!pan.contains(a)) { e.preventDefault(); first.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (a === first || a === pan)) { e.preventDefault(); last.focus(); }
  });
  $$('[data-shut]').forEach(function (el) { el.addEventListener('click', function () { sheet('#tocSheet', false); sheet('#setSheet', false); }); });
  $$('#tocSheet .ibo, #setSheet .ibo').forEach(function (b) { b.innerHTML = ic('x', 'i-s'); });
  /* Tấm phủ chuyển chương (r94): một lớp CỠ MÀN HÌNH chỉ đổi opacity, dựng một
     lần ở đây thay vì nhét vào 68 trang tĩnh. Nhờ nó mà cột chữ — phần tử cao
     nhất trang — không phải animate gì khi lật chương. */
  (function makeVeil() {
    if ($('#rdVeil')) return;
    var rd = $('#rd');
    if (!rd) return;
    var v = document.createElement('div');
    v.id = 'rdVeil'; v.className = 'rdveil'; v.setAttribute('aria-hidden', 'true');
    rd.appendChild(v);
  })();
  $$('#tocSheet .ph h4, #setSheet .ph h4').forEach(function (h) { h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '2'); });
  if ($('#rdCrumb')) $('#rdCrumb').setAttribute('aria-label', 'Đường dẫn chương');
  if ($('#rdNav')) $('#rdNav').setAttribute('aria-label', 'Chuyển chương');
  if ($('#lightbox')) { $('#lightbox').setAttribute('role', 'dialog'); $('#lightbox').setAttribute('aria-label', 'Xem ảnh chương'); }
  /* hai nút chuyển chương nhanh ngay trên thanh đọc (khỏi cuộn xuống cuối) */
  (function topNav() {
    var pv = $('#rdPrev'), nx = $('#rdNext');
    if (!pv || !nx) return;
    pv.innerHTML = ic('left', 'i-s');
    nx.innerHTML = ic('right', 'i-s');
    pv.addEventListener('click', function () { go(cur - 1); });
    nx.addEventListener('click', function () { go(cur + 1); });
  })();
  function paintTopNav() {
    var pv = $('#rdPrev'), nx = $('#rdNext');
    if (!pv) return;
    pv.disabled = cur <= 1;
    nx.disabled = cur >= CHS.length;
  }

  function toast(msg) {
    var t = $('#rdToast');
    t.innerHTML = msg; t.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('on'); }, 2800);
  }
  /* Chế độ đọc "phân trang kiểu sách" — cắt chương thành từng trang theo chiều cao
     màn hình rồi lật bằng nút, phím hay vuốt — ĐÃ BỎ theo yêu cầu người dùng. Nay
     chỉ còn một kiểu đọc duy nhất là cuộn liên tục; đổi cỡ chữ hay nền giữa chừng
     không phải đo lại gì, chỉ vẽ lại cặp nút chuyển chương. */
  function relayout() {
    renderNav();
  }
  function renderNav() {
    var prev = cur > 1, next = cur < CHS.length;
    function navName(i) {
      var c = CHS[i - 1];
      if (!c) return '';
      var sp = chapSplit(c);
      return sp.name || chapLabel(i);
    }
    var left = prev ? navName(cur - 1) : 'Đây là chương đầu';
    var right = next ? navName(cur + 1) : (storyDone() ? 'Hết truyện' : 'Còn tiếp');
    /* nhãn: chương có số thì ghi số, mục không số thì ghi "Mục trước/Mục tiếp"
       — tránh trường hợp nhãn và tên trùng nhau ("Lời Mở Đầu" hai lần) */
    function navKind(i) {
      var c = CHS[i - 1];
      if (!c) return '';
      return chapSplit(c).no ? chapLabel(i) : '';
    }
    var leftK = prev ? (navKind(cur - 1) || 'Mục trước') : 'Chương trước';
    var rightK = next ? (navKind(cur + 1) || 'Mục tiếp') : 'Chương tiếp theo';
    /* hai khối trái/phải, không khung: nhãn nhỏ ở trên, tên chương ở dưới.
       Mục lục đã có trên thanh đọc nên bỏ nút giữa cho khỏi ba cỡ chữ tranh nhau. */
    $('#rdNav').innerHTML =
      '<button id="navPrev" class="pv' + (!prev ? ' off' : '') + '"' +
        (!prev ? ' disabled' : '') + '>' +
        '<span class="k">' + ic('left', 'i-s') + ' ' + esc(leftK) + '</span>' +
        '<span class="v">' + esc(left) + '</span></button>' +
      '<button id="navNext" class="nx' + (!next ? ' off' : '') + '"' +
        (!next ? ' disabled' : '') + '>' +
        '<span class="k">' + ic('right', 'i-s') + ' ' + esc(rightK) + '</span>' +
        '<span class="v">' + esc(right) + '</span></button>';
    $('#navPrev').addEventListener('click', function () { turn(-1); });
    $('#navNext').addEventListener('click', function () { turn(1); });
  }
  function turn(dir) {
    return go(cur + dir);
  }
  function go(ch) {
    if (ch < 1) return toast('Đây là chương đầu tiên.');
    if (ch > CHS.length) return toast('Bạn đã ở chương cuối.');
    /* Bấm Chương tiếp theo đồng nghĩa đã đọc xong chương hiện tại. Chỉ ghi
       một lần theo thao tác chương, không phụ thuộc số lần scroll event. */
    if (ch === cur + 1 && N) {
      if (CZ.myReadAdd) CZ.myReadAdd(N.slug, cur);
      CZ.setProgress(N, cur, 100, true);
      progressSavedCh = cur; progressSavedPct = 100; progressSavedAt = Date.now();
    }
    openChapterURL(ch);
  }
  /* đổi chương: nội dung cũ mờ dần rồi trượt sang trái, chương mới trượt vào từ phải.
     Vạch tiến độ trên thanh đọc chạy qua lại trong lúc chờ để mắt biết trang đang đổi. */
  var swapping = false;
  function renderCur(keepScroll, dir) {
    if (!CHS[cur - 1]) return;
    var box = $('#rd'), bar = $('#rdBar');
    /* chuyển chương: chữ cũ mờ dần + vệt quét rồi chữ mới hiện ra, KHÔNG xê dịch
       ngang — mắt đang ở giữa trang nên mọi dịch chuyển ngang đều bắt mắt dò lại. */
    if (dir && !keepScroll && !CZ.reduce && box && !swapping) {
      swapping = true;
      var veil = $('#rdVeil');
      if (veil) veil.classList.add('on');          /* .12s: phủ kín trước khi thay chữ */
      if (bar) bar.classList.add('loading');
      setTimeout(function () {
        paintChapter(keepScroll);
        swapping = false;
        if (veil) veil.classList.remove('on');     /* .14s: chữ mới hiện ra dưới tấm phủ đang tan */
        box.classList.add('cut-in-soft');
        if (bar) setTimeout(function () { bar.classList.remove('loading'); }, 120);
        setTimeout(function () { box.classList.remove('cut-in-soft'); }, 260);
      }, 120);
      return;
    }
    paintChapter(keepScroll);
  }
  /* số lượt đọc trên chip: cộng thêm ngay sau khi Worker xác nhận đã đếm */
  function bumpViews(d) {
    var el = $('#rdViews');
    if (!el) return;
    var lab = el.querySelector('.lbl');
    var cur = parseInt(String(lab ? lab.textContent : '').replace(/[^0-9]/g, '') || '0', 10);
    if (lab) lab.textContent = num(cur + d) + ' lượt đọc';
  }
  /* ---- CHƯƠNG CHƯA CÓ CHỮ TRONG MÁY (đường nhẹ 1.16.0) ------------------
     Trang đọc không còn giữ sẵn cả bộ trong RAM: mở tới chương nào thì tải
     đúng chương đó (trung bình 18 KB thay vì 334 KB cả bộ), chương kế bên được
     tải trước nên bấm “Tiếp” vẫn hiện ngay. Đã tải rồi thì nằm lại trong phiên. */
    /* ---- A1: BẢN LƯU TĨNH — đường lui khi Worker/KV lỗi ---------------------
     KV lỗi thì đường nhẹ trả `null`; đọc tạm /data/book/<slug>.json.
     BA LUẬT KHÔNG ĐƯỢC PHÁ:
       1. truyện riêng tư / KHOÁ MẬT MÃ: không đọc bản lưu (đủ chữ ⇒ lộ nội dung);
       2. bộ có chương HẸN GIỜ/ẨN: bản lưu không mang `status`/`at` ⇒ bỏ;
       3. bản lưu phải khớp SỐ CHƯƠNG đang hiện, lệch là sai vị trí ⇒ bỏ.
     Chỉ tải 1 lần mỗi bộ trong phiên, nhớ trong RAM, KHÔNG ghi localStorage. */
  var SNAP = { slug: '', p: null };
  function snapshotBook() {
    if (SNAP.slug === SLUG) return SNAP.p;
    SNAP = { slug: SLUG, p: null };
    var meta = CZ.findLib(SLUG) || {};
    if (String(SLUG).indexOf('private-') === 0 || meta.locked) { SNAP.p = Promise.resolve(null); return SNAP.p; }
    SNAP.p = fetch('/data/book/' + encodeURIComponent(SLUG) + '.json', { credentials: 'omit' })
      .then(function (r) { return (r && r.ok) ? r.json().catch(function () { return null; }) : null; })
      .catch(function () { return null; });
    return SNAP.p;
  }
  function snapshotChapter(pos) {
    if (PEND > 0) return Promise.resolve(null);
    return snapshotBook().then(function (bk) {
      if (!bk || !Array.isArray(bk.chapters) || bk.chapters.length !== CHS.length) return null;
      var c = bk.chapters[pos - 1];
      if (!c || typeof c.html !== 'string') return null;
      /* 25/12: bản lưu tĩnh đã redact chương Hội viên (chỉ còn 3 đoạn đầu +
         locked) — mang cờ theo để trang đọc vẫn dựng tường chắn, không hiện
         đoạn xem thử cụt lủn như chương đầy đủ. */
      return { t: String(c.t || ''), html: c.html, locked: !!c.locked };
    }).catch(function () { return null; });
  }
  /* dải nhãn "đang đọc bản lưu" + nút thử nối lại — nằm ngay dưới tiêu đề chương */
  function snapNoteHTML() {
    return '<span class="rd-snap" role="status">' + ic('database', 'i-s') +
      '<span>Đang đọc bản lưu — nội dung có thể chậm hơn bản mới nhất</span>' +
      '<button class="btn ghost sm" id="rdSnapRetry" type="button">' + ic('refresh', 'i-s') + 'Thử kết nối lại</button></span>';
  }
  function retryFromKv(c) {
    if (c) { c.html = null; c.src = ''; c.loading = false; c.fail = false; }
    CZ.forgetChapter(SLUG, cur);
    paintChapter(true);
  }
  function ensureChapter(pos, cb) {
    var c = CHS[pos - 1];
    if (!c) { if (typeof cb === 'function') cb(); return; }
    if (typeof cb === 'function') {
      if (c.html != null || c.fail) { cb(); return; }
      c.waiters.push(cb);
      if (c.loading) return;
    } else if (c.html != null || c.fail || c.loading) { return; }
    c.loading = true; c.fail = false;
    CZ.chapter(SLUG, pos).then(function (r) {
      if (r && r.chapter && typeof r.chapter.html === 'string') {
        c.html = r.chapter.html;
        c.locked = !!r.locked; c.freeLimit = Number(r.freeLimit)||0;
        if (r.chapter.t) c.t = String(r.chapter.t);
        c.src = 'kv';
        return null;
      }
      /* A1: máy chủ lỗi/hết hạn mức đọc → thử bản lưu tĩnh trước khi bỏ cuộc */
      return snapshotChapter(pos).then(function (hit) {
        if (hit) {
          c.html = hit.html;
          c.locked = !!hit.locked;
          if (hit.t) c.t = hit.t;
          c.src = 'snapshot';
        } else {
          /* mất mạng, Worker cũ chưa có đường này, hoặc bản lưu không dùng được
             → đánh dấu để hiện nút thử lại, KHÔNG coi như chương rỗng */
          c.fail = true;
        }
      });
    }).catch(function () { c.fail = true; }).then(function () {
      c.loading = false;
      var ws = c.waiters.splice(0);
      ws.forEach(function (f) { try { f(); } catch (e) {} });
    });
  }
  /* khung chờ khi chương đang tải (giữ nguyên đầu chương + thanh điều hướng) */
  function paintChapterWait(c) {
    $('#rdTitle').textContent = N.title;
    $('#rdSub').textContent = chapLabel(cur) + (chapTotal() ? ' / ' + chapTotal() : '');
    $('#rdHead').textContent = c.t;
    var box = $('#rdText');
    if (box) box.innerHTML = '<p class="muted" role="status">Đang tải ' + esc(chapLabel(cur)) + '…</p>';
    var bar = $('#rdBar');
    if (bar) bar.classList.add('loading');
    renderNav(false);
  }
  /* chương tải hỏng: nói rõ và cho bấm thử lại (không im lặng trắng trang) */
  function paintChapterFail(c) {
    var box = $('#rdText');
    if (!box) return;
    box.innerHTML = '<p class="muted">Không tải được ' + esc(chapLabel(cur)) + '. Có thể mạng đang chập hoặc máy chủ bận.</p>' +
      '<p><button class="btn ghost" id="rdRetry" type="button">Thử lại</button></p>';
    var b = $('#rdRetry');
    if (b) b.addEventListener('click', function () {
      c.fail = false;
      CZ.forgetChapter(SLUG, cur);
      paintChapter(true);
    });
  }

  /* ---- PRELOAD chương kế: chữ cả bộ đã nằm sẵn trong máy (CHS), chỉ còn ẢNH
     trong chương là phải chờ mạng. Cuộn quá nửa chương (hoặc sau 5 giây) thì
     tải trước ảnh + dựng sẵn HTML sạch của ĐÚNG 1 chương kế (N+1) — SW tự giữ
     ảnh vào cache. Bấm next là hiện ngay, không chờ. */
  var PRE = { ch: 0, html: '', timer: null, done: false };
  function preNextReset() {
    PRE.ch = 0; PRE.html = ''; PRE.done = false;
    if (PRE.timer) { try { clearTimeout(PRE.timer); } catch (e) {} PRE.timer = null; }
  }
  function preNextImgs(html) {
    /* máy bật tiết kiệm dữ liệu thì thôi, không tải trước ảnh */
    try { if (navigator.connection && navigator.connection.saveData) return; } catch (e) {}
    var tags = String(html || '').match(/<img[^>]+src="[^"]+"/gi) || [];
    tags.slice(0, 12).forEach(function (t) {
      var u = (t.match(/src="([^"]+)"/i) || [])[1] || '';
      if (!u || u.indexOf('data:') === 0 || u.indexOf('blob:') === 0) return;
      try {
        /* no-cors để ảnh ngoài host không lỗi CORS — SW vẫn cache được (opaque) */
        fetch(u, { mode: 'no-cors', credentials: 'omit' }).catch(function () {});
      } catch (e) {}
    });
  }
  function preNextFire() {
    if (PRE.done) return;
    PRE.done = true;
    if (PRE.timer) { try { clearTimeout(PRE.timer); } catch (e) {} PRE.timer = null; }
    var nx = cur + 1;
    /* CHỈ đúng 1 chương kế — không preload xa hơn */
    if (nx < 1 || nx > CHS.length || !CHS[nx - 1]) return;
    PRE.ch = nx;
    var next = CHS[nx - 1];
    if (next.html == null) {
      /* đường nhẹ: chữ chương kế chưa nằm trong máy → tải trước đúng nó */
      ensureChapter(nx, function () {
        if (next.html == null) { PRE.ch = 0; return; }
        try { PRE.html = staticImgs(cleanHTML(next.html)); } catch (e) { PRE.html = ''; }
        preNextImgs(next.html);
      });
      return;
    }
    try { PRE.html = staticImgs(cleanHTML(next.html || '')); } catch (e) { PRE.html = ''; }
    preNextImgs(next.html || '');
  }
  function preNextArm() {
    preNextReset();
    try { PRE.timer = setTimeout(preNextFire, 5000); } catch (e) {}
  }
  function paintChapter(keepScroll) {
    var c = CHS[cur - 1];
    if (!c) return;
    var savedRead = window.CZPersonal && window.CZPersonal.progressFor
      ? window.CZPersonal.progressFor(N && N.slug) : null;
    var sameSavedChapter = !!(savedRead && Number(savedRead.chapterIndex) === cur);
    var restorePercent = sameSavedChapter ? Math.max(0, Math.min(100, Number(savedRead.scrollPercent) || 0)) : 0;
    if (c.html == null) {
      /* chưa có chữ trong máy (đường nhẹ 1.16.0): hiện khung chờ rồi tải đúng
         chương này. Callback chỉ vẽ lại nếu người đọc CÒN đang ở chương đó. */
      if (c.fail) { paintChapterFail(c); return; }
      paintChapterWait(c);
      var want = cur;
      ensureChapter(cur, function () {
        if (cur !== want) return;
        var bar = $('#rdBar');
        if (bar) bar.classList.remove('loading');
        paintChapter(keepScroll);
      });
      return;
    }
    var s = CZ.rdGet();
    var txt = $('#rdText');
    $('#rdTitle').textContent = N.title;
    $('#rdSub').textContent = chapLabel(cur) + (chapTotal() ? ' / ' + chapTotal() : '');
    $('#rdCrumb').innerHTML = '<a href="/#thu-vien">Thư viện</a> ' + ic('right', 'i-s') +
      ' <a href="' + esc(CZ.storyURL(N.slug)) + '" id="crumbStory">' + esc(N.title) + '</a> ' + ic('right', 'i-s') +
      ' <b>' + esc(chapLabel(cur)) + '</b>';
    $('#rdHead').textContent = c.t;
    // reading time & word count removed per request
    $('#rdMeta').innerHTML = [
      N.author ? '<span>' + ic('pen', 'i-s') + ' ' + esc(N.author) + '</span>' : '',
      /* A1: chương này lấy từ bản lưu tĩnh (máy chủ lỗi) — nói rõ, kèm nút thử lại */
      c.src === 'snapshot' ? snapNoteHTML() : ''
    ].filter(Boolean).join('');
    var snapBtn = $('#rdSnapRetry');
    if (snapBtn) snapBtn.addEventListener('click', function () { retryFromKv(c); });
    /* chương kế đã preload thì dùng luôn HTML dựng sẵn — lật trang tức thì */
    txt.innerHTML = (PRE.ch === cur && PRE.html) ? PRE.html : staticImgs(cleanHTML(c.html));
    if(c.locked){
      if(!document.querySelector('#czMembershipCss')){var memberCss=document.createElement('link');memberCss.id='czMembershipCss';memberCss.rel='stylesheet';memberCss.href='/membership-ui.css?v=20261228s1';document.head.appendChild(memberCss)}
      var wall=document.createElement('section');wall.className='cz-membership-wall';wall.innerHTML='<div class="cz-member-fade"></div><div class="cz-member-card"><h3>Tiếp tục đọc trọn bộ '+esc(N.title)+'</h3><p>10.000đ/tháng · không tự gia hạn</p><button type="button" class="btn pri" id="czMemberStart">Đăng ký hội viên →</button></div>';txt.appendChild(wall);
      var openMembership=function(){import('/membership-ui.js?v=20261224-vietqr-r7').then(function(m){m.open({onPaid:function(){c.html=null;c.locked=false;CZ.forgetChapter(SLUG,cur);ensureChapter(cur,function(){paintChapter(true)})}})}).catch(function(){CZ.toast('Không tải được cửa sổ Hội viên.')})};
      var start=document.getElementById('czMemberStart');if(start)start.onclick=openMembership;
    }
    /* Resume a membership CTA after Google login even when the reader returned
       to a free chapter (the locked-chapter branch above is not entered). */
    try{var pendingMembership=sessionStorage.getItem('cz-membership-pending');if(pendingMembership===location.pathname+location.search&&window.CZ_AUTH&&CZ_AUTH.token&&CZ_AUTH.token()){sessionStorage.removeItem('cz-membership-pending');setTimeout(function(){import('/membership-ui.js?v=20261224-vietqr-r7').then(function(m){m.open({onPaid:function(){if(c.locked){c.html=null;c.locked=false;CZ.forgetChapter(SLUG,cur);ensureChapter(cur,function(){paintChapter(true)})}}})}).catch(function(){CZ.toast('Không mở được cửa sổ Hội viên.')})},200)}}catch(e){}
    preNextArm();
    /* đếm lượt đọc thật (Worker ghi lên KV); 1 máy · 1 bộ · 1 ngày = 1 lượt */
    CZ.reportView(N.slug, cur).then(function (r) { if (r && r.counted) bumpViews(1); });
    if (cur >= N.chapters && CZ.markFollowSeen) CZ.markFollowSeen(N);
    renderNav();
    /* tải trước 2 chương kề (~18 KB mỗi chương) để bấm Tiếp/Trước là hiện ngay */
    if (CHS[cur]) ensureChapter(cur + 1);
    if (cur > 1) ensureChapter(cur - 1);
    try { paintChapterMeta(); } catch (e) {}
    /* ---- dải nút cuối chương: THÍCH tính riêng cho TỪNG CHƯƠNG -------------
       Mỗi chương một phiếu, số phiếu hiện trên nút; tổng phiếu của bộ vẫn cộng lên
       bảng xếp hạng. */
    var st = CZ.statsOf(N);
    function actBtn(id, ico, label, on, extra) {
      var followAttr = id === 'actFollow' ? ' data-followbtn="' + esc(N.slug) + '" aria-pressed="' + (!!on) + '"' : '';
      var spokenLabel = id === 'actLike' && on ? label + ' lượt thích' : label;
      return '<button id="' + id + '" class="' + (on ? 'on' : '') + '"' + followAttr + (extra || '') +
        ' title="' + esc(spokenLabel) + '" aria-label="' + esc(spokenLabel) + '">' +
        ic(ico, 'i-s') + '<span class="lbl">' + esc(label) + '</span></button>';
    }
    var liked = CZ.isLiked(N, cur);
    var chapVotes = CZ.likeCount(N, cur);
    var likeL = liked ? num(chapVotes) : 'Thích';
    var saveL = CZ.inShelf(N) ? 'Đã lưu' : 'Lưu vào tủ';
    var marked = CZ.marks(N).indexOf(cur) >= 0;
    /* nhãn nút bình luận mang SỐ bình luận của bộ: người đọc thấy ngay là có
       người đã viết, khỏi phải mò xuống cuối chương. Số này cập nhật lại sau
       mỗi lần gửi/xoá (xem syncReaderTab). */
    var cmtN = CMT_READER ? CMT_READER.count() : 0;
    var cmtL = 'Bình luận' + (cmtN ? ' (' + num(cmtN) + ')' : '');
    var acts = [
      actBtn('actLike', 'heart', likeL, liked),
      actBtn('actSave', 'shelf', saveL, CZ.inShelf(N)),          /* icon TỦ SÁCH */
      actBtn('actFollow', 'bell', CZ.isFollowed(N) ? 'Đã theo dõi' : 'Theo dõi', CZ.isFollowed(N)),
      actBtn('actComment', 'chat', cmtL, false, ' data-cmt-count="' + cmtN + '"'),
      actBtn('actReport', 'alert', 'Báo lỗi', false)
    ];
    /* số liệu không chen vào hàng nút nữa: một dòng chữ nhỏ phía trên */
    var nums = [];
    if (st && st.views) nums.push('<span class="n" id="rdViews" title="Lượt đọc ước tính theo mã trình duyệt; khử trùng lặp theo truyện mỗi ngày. Lưu trên Worker.">' + num(st.views) + ' lượt đọc</span>');
    if (st && st.votes) nums.push('<span class="n" id="rdVotes" title="tổng phiếu thích của bộ (mọi chương)">' + num(st.votes) + ' phiếu</span>');
    if (CZ._memo.stats && CZ._memo.stats.stale) nums.push('<span class="n" role="status">Số liệu lưu tạm</span>');
    $('#rdActs').innerHTML = (nums.length ? '<p class="racts-nums">' + nums.join('<span class="dot">·</span>') + '</p>' : '') +
      '<div class="racts-row">' + acts.join('') + '</div>';
    paintMark();
    $('#actLike').addEventListener('click', function () {
      var btn = this;
      var on = CZ.toggleLike(N, cur);                 /* theo CHƯƠNG đang đọc */
      var before = CZ.likeCount(N, cur);
      var stNow = CZ.statsOf(N) || {};
      function paint(votes, total) {
        var lab = on ? num(votes) : 'Thích';
        btn.classList.toggle('on', on);
        var sp = btn.querySelector('.lbl') || btn.querySelector('span');
        if (sp) sp.textContent = lab;
        btn.setAttribute('title', on ? lab + ' lượt thích · ' + chapLabel(cur) : lab + ' · ' + chapLabel(cur));
        btn.setAttribute('aria-label', on ? lab + ' lượt thích' : lab);
        var tv = $('#rdVotes');
        if (tv && total != null) {
          var l2 = tv.querySelector('.lbl');
          if (l2) l2.textContent = num(total) + ' phiếu';
        }
      }
      /* số nhảy NGAY khi bấm, kể cả lúc bỏ thích; số chuẩn sẽ được Worker chỉnh lại */
      var optTotal = stNow.votes != null ? Math.max(0, Number(stNow.votes) + (on ? 1 : -1)) : null;
      paint(Math.max(0, before + (on ? 1 : -1)), optTotal);
      CZ.pop(btn);
      CZ.vote(N.slug, on, cur).then(function (r) {
        if (r && r.ok) {
          paint(r.votes, r.total != null ? r.total : r.votes);
          toast(on ? ('Đã thích ' + chapLabel(cur) + ' · ' + num(r.votes) + ' phiếu') : ('Đã bỏ thích ' + chapLabel(cur)));
        } else {
          toast(on ? 'Đã thích. Lưu trên máy này.' : 'Đã bỏ thích');
        }
      });
    });
    $('#actSave').addEventListener('click', function () {
      openShelfModal(N);
    });
    $('#actFollow').addEventListener('click', function () {
      var on = CZ.toggleFollow(N);
      var lab = on ? 'Đã theo dõi' : 'Theo dõi';
      this.classList.toggle('on', on);
      var sp = this.querySelector('.lbl') || this.querySelector('span');
      if (sp) sp.textContent = lab;
      this.setAttribute('title', lab);
      this.setAttribute('aria-label', lab);
      CZ.refreshFollowUI(N.slug);   /* nút hero + huy hiệu đổi theo */
      CZ.pop(this);
      toast(on ? 'Đã theo dõi. Chương mới sẽ hiện ở chuông.' : 'Đã bỏ theo dõi');
      if (CZ.followPushHook) CZ.followPushHook(on);   /* hỏi bật thông báo đẩy */
    });
    /* Bình luận ngay trong trang đọc: cuộn xuống khung cuối chương (không thoát trang) */
    $('#actComment').addEventListener('click', function () {
      mountReaderComments();
      var box = $('#rdCmts');
      if (box) {
        box.classList.add('on');
        box.scrollIntoView({ behavior: CZ.reduce ? 'auto' : 'smooth', block: 'start' });
        var ta = box.querySelector('[data-text]');
        if (ta) setTimeout(function () { try { ta.focus(); } catch (e) {} }, 420);
      }
    });
    var rp = $('#actReport');
    if (rp) rp.addEventListener('click', function () {
      var head = 'Báo lỗi · ' + N.title + ' · ' + chapLabel(cur);
      var link = location.origin + chapterPath(cur);
      var text = head + '\n' + link + '\n\nChỗ cần sửa: ';
      var m = CZ.modal('czReport',
        '<div class="mh"><h4>Báo lỗi chữ</h4></div>' +
        '<div class="mb"><p class="sm muted">Ghi rõ chỗ sai rồi bấm <b>Gửi báo lỗi</b>. Tên bộ, chương và liên kết đã có sẵn trong nội dung gửi đi.</p>' +
        '<textarea class="inp ta" id="rpText" rows="6" maxlength="4000" spellcheck="false" aria-label="Nội dung báo lỗi">' + esc(text) + '</textarea>' +
        '<label class="sm muted" for="rpImage">Ảnh chụp màn hình (tuỳ chọn)</label>' +
        '<input class="inp" id="rpImage" type="file" accept="image/jpeg,image/png,image/webp">' +
        '<div class="sm muted" id="rpImageNote">Ảnh được nén trước khi gửi. Tối đa 12 MB.</div>' +
        '<div class="sm muted rpcount" id="rpCount" aria-live="off"></div>' +
        '<div class="mt row" id="rpFall" style="display:none">' +
          '<button class="btn ghost sm" id="rpCopy" type="button">' + ic('copy', 'i-s') + ' Sao chép</button>' +
        '</div></div>' +
        '<div class="mf"><span class="sm muted" id="rpNote" role="status" aria-live="polite"></span>' +
        '<button class="btn ghost" data-close>Đóng</button>' +
        '<button class="btn pri" id="rpSend">' + ic('mail', 'i-s') + ' Gửi báo lỗi</button></div>');
      var ta = m.querySelector('#rpText'), imageInput = m.querySelector('#rpImage'), imageNote = m.querySelector('#rpImageNote'), note = m.querySelector('#rpNote'), send = m.querySelector('#rpSend');
      /* Đếm ký tự: máy chủ chỉ nhận 4000 ký tự, hiện sẵn cho người viết biết mình còn bao nhiêu */
      var cbox = m.querySelector('#rpCount');
      function paintCount() {
        if (!cbox) return;
        var left = 4000 - ta.value.length;
        cbox.textContent = left <= 200 ? 'còn ' + left + ' ký tự' : '';
        cbox.classList.toggle('warn', left <= 200);
      }
      if (cbox) { paintCount(); ta.addEventListener('input', paintCount); }
      function fallback(why) {
        note.textContent = why + ' Sao chép nội dung và gửi qua kênh liên hệ công khai.';
        var f = m.querySelector('#rpFall');
        if (f) f.style.display = '';
      }
      m.querySelector('#rpCopy').addEventListener('click', function () {
        CZ.copy(ta.value, 'Đã copy nội dung báo lỗi');
      });
      send.addEventListener('click', function () {
        var body = ta.value.trim();
        /* mẫu tin có sẵn tên bộ + link nên phải đòi thêm phần người đọc tự ghi, không cho gửi trống */
        var added = body.replace(text.trim(), '').trim();
        if (body.length < 20 || added.length < 3) {
          note.textContent = 'Ghi rõ chỗ cần sửa giúp mình.';
          try { ta.focus(); } catch (e) {}
          return;
        }
        send.disabled = true;
        var old = send.innerHTML;
        send.innerHTML = 'Đang gửi…';
        note.textContent = '';
        var imageJob = imageInput && imageInput.files && imageInput.files[0]
          ? CZ.uploadReportImage(imageInput.files[0])
          : Promise.resolve('');
        if (imageNote && imageInput && imageInput.files[0]) imageNote.textContent = 'Đang nén và tải ảnh lên…';
        imageJob.then(function (image) {
          return CZ.sendReport({ slug: N.slug, title: N.title, ch: cur, url: link, text: body, image: image || '', vid: CZ.vid() });
        }).then(function (r) {
            send.disabled = false;
            send.innerHTML = old;
            if (r && r.ok) {
              var okBox = document.createElement('div');
              okBox.className = 'okbox';
              okBox.innerHTML = '<b>Đã gửi báo lỗi — cảm ơn bạn!</b><span class="sm muted">' +
                (r.mailed ? 'Ban biên tập đã nhận được email và sẽ sửa sớm nhất có thể.'
                          : esc(r.note || 'Báo lỗi đã được lưu lại cho ban biên tập.')) + '</span>';
              m.querySelector('.mb').appendChild(okBox);
              ta.style.display = 'none';
              m.querySelector('#rpFall').style.display = 'none';
              send.style.display = 'none';
              note.textContent = '';
              CZ.toast('Đã gửi báo lỗi — cảm ơn bạn!');
            } else {
              fallback((r && r.error === 'offline') ? 'Chưa nối được máy chủ để gửi tự động.'
                : ('Chưa gửi tự động được' + (r && r.error ? ' (' + r.error + ')' : '') + '.'));
            }
          });
      });
    });
    /* cuối chương: đã bỏ dòng Hết chương / Chương kế tiếp theo yêu cầu */
    var last = cur >= CHS.length;
    /* 24/12/2026 — LỖI NGƯỜI DÙNG CHỤP MÀN HÌNH: bộ ĐANG CẬP NHẬT mà cuối
       chương mới nhất in chữ to "HẾT TRUYỆN", ngay cạnh câu "Bộ này đang cập
       nhật…" — hai vế đá nhau chan chát, người đọc tưởng truyện đã hết thật.
       "Hết truyện" chỉ dành cho bộ HOÀN THÀNH; bộ còn ra thì là "Còn tiếp". */
    /* Phương án B (duyệt qua preview): wordmark Literata nghiêng 400 + một hàng
       ngăn cách duy nhất: hairline — sparkle hồng — hairline. SVG inline để chủ động
       kiểu dáng — textContent của .endmark vẫn là đúng “Hết truyện”/“Còn tiếp”. */
    var endrule = '<span class="endrule" aria-hidden="true"><i></i><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5 14.9 9.1 21.5 12 14.9 14.9 12 21.5 9.1 14.9 2.5 12 9.1 9.1Z"/></svg><i></i></span>';
    $('#rdEnd').innerHTML = last
      ? '<div class="endline">' + endrule + '<span class="endmark">' + (storyDone() ? 'Hết truyện' : 'Còn tiếp') + '</span>' +
        '<span class="endsub">' +
        (storyDone() ? 'Bạn đã đọc trọn bộ — ghé trang truyện để đánh giá hoặc tìm bộ mới nhé.'
                     : 'Bộ này đang cập nhật. Lưu vào tủ để quay lại khi có chương mới.') +
        '</span></div><a class="endlink" href="' + esc(CZ.storyURL(N.slug)) + '" id="endInfo">Thông tin truyện<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>'
      : '<div class="endline">' + endrule + '<span class="endmark">Hết ' + esc(chapLabel(cur)) + '</span></div>';
    var scrollMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    var currentScrollPercent = keepScroll && scrollMax > 0
      ? Math.max(0, Math.min(100, ((window.scrollY || 0) / scrollMax) * 100))
      : restorePercent;
    var savedPosition = currentScrollPercent;
    if (!keepScroll) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (restorePercent > 0) {
        /* Nội dung đã được dựng trước khi đo; chờ hai frame để bố cục ổn định,
           rồi khôi phục vị trí mà không tạo animation khi người đọc quay lại. */
        requestAnimationFrame(function () { requestAnimationFrame(function () {
          if (!reading || cur !== Number((savedRead && savedRead.chapterIndex) || cur)) return;
          var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          window.scrollTo({ top: Math.round(max * restorePercent / 100), behavior: 'auto' });
        }); });
      }
    }
    /* Đầu mỗi chương: vạch + phần trăm chỉ theo VỊ TRÍ CUỘN TRONG CHƯƠNG (
       “phần chương đã đọc”), nên mở chương mới phải về 0 — bản cũ ghi cur/N
       cho vạch và 1/N cho chữ, mở chương cuối thấy “3%” dù chưa cuộn dòng nào.
       Thanh cuộn dưới (scroll handler) ghi đè ngay khi có sự kiện cuộn. */
    $('#rdProgFill').style.transform = 'scaleX(0)';
    var pct = $('#rdPct');
    if (pct) pct.textContent = '0%';
    CZ.setProgress(N, cur, savedPosition, sameSavedChapter ? undefined : false);
    progressSavedCh = cur;
    progressSavedPct = savedPosition;
    progressSavedAt = Date.now();
    try { document.title = c.t + ' · ' + N.title + ' — ssochuz library'; } catch (e) {}
    paintTOC(); paintTopNav();
    /* bình luận theo chương, nằm cuối trang đọc — dựng TRƯỚC hàng nút để nhãn
       “Bình luận (N)” có sẵn con số của bộ ngay từ khung hình đầu */
    mountReaderComments();
    var cr = $('#crumbStory');
    if (cr) cr.addEventListener('click', function (e) { e.preventDefault(); exitReader(); });
  }
  function paintMark() {
    var on = CZ.marks(N).indexOf(cur) >= 0;
    $('#rdMark').classList.toggle('on', on);
    $('#rdMark').title = on ? 'Bỏ đánh dấu chương này (B)' : 'Đánh dấu chương này (B)';
    /* title chỉ là tooltip: tên ĐỌC LÊN phải đổi theo trạng thái, và không kèm
       "(B)" vì phím tắt đã khai ở aria-keyshortcuts (đọc trùng là nhiễu). */
    $('#rdMark').setAttribute('aria-label', on ? 'Bỏ đánh dấu chương này' : 'Đánh dấu chương này');
  }
  /* ---- thẻ meta theo chương (SEO + tab trình duyệt) -----------------------
     Khối JSON-LD tĩnh của trang truyện được giữ nguyên khi xem thông tin;
     vào chương thì thay bằng khối Chapter, ra khỏi thì trả lại bản gốc. */
  var ldNode = null, ldOriginal = '', canonOriginal = '', ldCreated = false;
  (function cacheStoryMeta() {
    try {
      ldNode = document.querySelector('script[type="application/ld+json"]');
      if (ldNode) ldOriginal = ldNode.textContent || '';
      var cn = document.querySelector('link[rel="canonical"]');
      if (cn) canonOriginal = cn.getAttribute('href') || '';
    } catch (e) {}
  })();
  function paintChapterMeta() {
    if (!N) return;
    try {
      var chapURL = location.origin + chapterPath(cur);
      document.title = chapLabel(cur) + ' · ' + N.title + ' · ssochuz library';
      var cn = document.querySelector('link[rel="canonical"]');
      if (cn) cn.setAttribute('href', chapURL);
      var c = CHS[cur - 1] || {};
      var txt = String(c.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      var md = document.querySelector('meta[name="description"]');
      if (md && txt) md.setAttribute('content', (chapLabel(cur) + ' — ' + txt).slice(0, 180));
      var ld = {
        '@context': 'https://schema.org', '@type': 'Chapter', position: cur,
        name: chapSplit(c).full || chapLabel(cur), url: chapURL,
        isPartOf: {
          '@type': 'Book', name: N.title, url: location.origin + storyPath(),
          author: N.author ? { '@type': 'Person', name: N.author } : undefined
        }
      };
      var node = ldNode || document.querySelector('script[type="application/ld+json"]');
      if (!node) {
        node = document.createElement('script');
        node.setAttribute('type', 'application/ld+json');
        document.head.appendChild(node);
        ldNode = node; ldCreated = true;
      }
      node.textContent = JSON.stringify(ld);
    } catch (e) {}
  }
  function restoreStoryMeta() {
    if (!N) return;
    try {
      var cn = document.querySelector('link[rel="canonical"]');
      var md = document.querySelector('meta[name="description"]');
      if (md) md.setAttribute('content', (N.syn || N.title).slice(0, 180));
      if (cn) cn.setAttribute('href', canonOriginal || (location.origin + storyPath()));
      var node = ldNode || document.querySelector('script[type="application/ld+json"]');
      if (!node) return;
      if (ldOriginal) node.textContent = ldOriginal;
      else if (ldCreated) { node.remove(); ldNode = null; ldCreated = false; }
    } catch (e) {}
  }
  /* ---- vào / ra chế độ đọc --------------------------------------------- */
  function enterReader(ch) {
    if (!CHS.length) return;
    /* truyện 18+ chưa xác nhận: hộp thoại thay cho việc nạp nội dung */
    if (isAdult() && !confirmed18()) { modal18(); return; }
    ch = Math.max(1, Math.min(CHS.length, ch || 1));
    var dir = reading && ch !== cur ? (ch > cur ? 1 : -1) : 0;
    cur = ch;
    if (!reading) { storyScroll = window.scrollY; reading = true; document.body.classList.add('reading'); }
    $('#rdBack').innerHTML = ic('left', 'i-s');
    $('#rdToc').innerHTML = ic('list', 'i-s');
    $('#rdMark').innerHTML = ic('bookmark', 'i-s');
    $('#rdSet').innerHTML = ic('gear', 'i-s');
    applyRD();
    renderCur(false, dir);
    paintChapterMeta();
    wake();
  }
  function exitReader(toComments) {
    reading = false;
    preNextReset();
    document.body.classList.remove('reading');
    /* ra khỏi trang đọc thì thanh trình duyệt phải về màu nền của trang, không
       giữ lại màu nền đọc (kem/tối) vừa dùng */
    if (CZ.themeMeta) CZ.themeMeta();
    try { history.replaceState(null, '', storyPath() + location.search); } catch (e) {}
    try { document.title = N.title + ' · ssochuz library'; } catch (e) {}
    restoreStoryMeta();
    if (toComments) showTab('cmt', true);
    else window.scrollTo({ top: storyScroll, behavior: 'auto' });
    renderStory(); renderChapters();
  }
  /* ---- ảnh phóng to (lightbox): đóng thì trả focus về chỗ mở -------------- */
  var lbFocusReturn = null;
  function lbClose() {
    var lb = $('#lightbox');
    if (!lb.classList.contains('on')) return;
    lb.classList.remove('on');
    if (lbFocusReturn && lbFocusReturn.focus) {
      try { lbFocusReturn.focus({ preventScroll: true }); } catch (e) {}
    }
    lbFocusReturn = null;
  }

  /* ---- thanh công cụ tự ẩn sau 3 giây ---------------------------------- */
  var idleT = null, rdLock = 0, idleAt = 0;
  var rdCounted = 0;
  /* tham chiếu + mốc so sánh của vạch tiến độ: chỉ ghi khi giá trị thật sự đổi
     (đổi chương thì ép ghi lại một lần vì thanh được vẽ theo tỉ lệ chương). */
  var rdFill = null, rdPctEl = null, rdFillAt = -1, rdFillCh = 0;
  function sleep() {
    if ($('#setSheet').classList.contains('on') || $('#tocSheet').classList.contains('on')) return;
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    document.body.classList.add('rd-hide');
  }
  function wake() {
    if (rdLock) return;
    /* Chỉ ghi class + hẹn giờ khi thật sự cần: pointermove bắn hàng chục sự kiện mỗi
       giây, mỗi lần là một lượt tính lại kiểu dáng cho cả <body>. */
    if (document.body.classList.contains('rd-hide')) document.body.classList.remove('rd-hide');
    var now = Date.now();
    if (idleT && now - idleAt < 2200) return;
    idleAt = now;
    clearTimeout(idleT);
    idleT = setTimeout(sleep, 3000);
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (!reading) return;
      rdLock = 0;
      wake();
    }, { passive: true });
  });
  /* Pointer drift over the text while reading is not intent to reopen the toolbar.
     Only reveal it when a mouse deliberately reaches the very top edge. */
  document.addEventListener('pointermove', function (e) {
    if (!reading || e.pointerType !== 'mouse' || e.clientY > 10) return;
    rdLock = 0;
    wake();
  }, { passive: true });
  function recordReadPosition(percent, completed) {
    if (!reading || !N) return;
    var now = Date.now();
    var value = Math.max(0, Math.min(100, Number(percent) || 0));
    var newChapter = progressSavedCh !== cur;
    var completedNow = completed === true && (newChapter || progressSavedPct < 90);
    var meaningful = now - progressSavedAt >= 15000 && Math.abs(value - progressSavedPct) >= 8;
    if (!newChapter && !completedNow && !meaningful) return;
    CZ.setProgress(N, cur, value, completedNow ? true : undefined);
    progressSavedCh = cur;
    progressSavedPct = value;
    progressSavedAt = now;
  }
  var rdLastY = 0, rdTick = false;
  window.addEventListener('scroll', function () {
    /* sự kiện cuộn có thể bắn nhiều lần trong một khung hình; dồn về một lần
       đọc-ghi duy nhất để không tính lại bố cục thừa. */
    if (!reading || rdTick) return;
    rdTick = true;
    requestAnimationFrame(function () {
      rdTick = false;
      var y = window.scrollY || 0, dy = y - rdLastY;
      /* ĐỌC TRƯỚC, VIẾT SAU trong cùng một khung hình. Chú thích đầu hàm đã nói ý
         là "dồn về một lần đọc-ghi duy nhất để không tính lại bố cục thừa", nhưng
         mã cũ lại thêm class rd-hide (VIẾT) rồi mới đọc scrollHeight (ĐỌC) — đọc
         ngay sau ghi buộc trình duyệt dàn trang lại tại chỗ để trả lời, tức đúng
         thứ muốn tránh. Kéo việc đọc lên trước mọi lệnh ghi thì mỗi khung hình chỉ
         dàn trang một lần. */
      var h = document.documentElement.scrollHeight - window.innerHeight;
      /* Khi đang lướt đọc, ẩn thanh theo CẢ HAI hướng; chỉ chạm/bấm hoặc đưa
         chuột sát mép trên mới gọi thanh lại, tránh nó bật theo từng nhịp cuộn lên. */
      if (Math.abs(dy) > 6) {
        if (y > 100 && !document.body.classList.contains('rd-focus')) {
          document.body.classList.add('rd-hide');
          rdLock = 1;
          clearTimeout(idleT);
          clearTimeout(wake._ul);
          wake._ul = setTimeout(function () { rdLock = 0; }, 320);
        } else if (y <= 100) {
          document.body.classList.remove('rd-hide');
          rdLock = 0;
        }
        rdLastY = y;
      }
      /* tiến độ đọc trong chương (theo vị trí cuộn) */
      if (h > 0) {
        var f = Math.min(1, Math.max(0, y / h));
        rdFill = rdFill || $('#rdProgFill');
        if (rdFill && (rdFillCh !== cur || Math.abs(f - rdFillAt) > .0005)) {
          rdFillCh = cur; rdFillAt = f;
          rdFill.style.transform = 'scaleX(' + f + ')';
        }
        rdPctEl = rdPctEl || $('#rdPct');
        var pct = Math.round(f * 100) + '%';
        /* so với chữ đang có trong DOM (không phải biến nhớ) — chỗ khác trong
           trang cũng ghi #rdPct, so sánh kiểu này tự khớp lại, khỏi lệch. */
        if (rdPctEl && rdPctEl.textContent !== pct) rdPctEl.textContent = pct;
        if (f >= 0.5) preNextFire();
        /* Thống kê local khi tới ≥90% — ĐÚNG MỘT lần cho mỗi chương (bản trước
           gọi ở mọi khung hình đã qua 90%, mà mỗi lần gọi là một lượt đọc +
           parse localStorage). Tiến độ Supabase chỉ flush theo ngưỡng 15 giây +
           thay đổi ≥8%, không ghi ở mỗi scroll event. */
        if (f >= 0.9 && N && CZ.myReadAdd && rdCounted !== cur) { rdCounted = cur; CZ.myReadAdd(N.slug, cur); }
        recordReadPosition(f * 100, f >= 0.9);
      }
    });
  }, { passive: true });

  $('#storyTabs').addEventListener('click', function (e) {
    var b = e.target.closest('.stab');
    if (b) showTab(b.dataset.tab);
  });
  $('#storyTabs').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var bs = $$('#storyTabs .stab'), i = bs.indexOf(e.target.closest('.stab'));
    if (i < 0) return;
    e.preventDefault();
    var to = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length];
    showTab(to.dataset.tab);
    to.focus();
  });
  /* resize bắn hàng chục lần trong một lượt kéo cửa sổ, mà paintInk ĐỌC offsetLeft
     /offsetWidth rồi VIẾT transform — gọi thẳng thì lượt đọc của lần sau nối tiếp
     lượt ghi của lần trước, thành ra dàn trang lại liên tục (layout thrash). Dồn về
     một lần mỗi khung hình. Các chỗ khác vẫn gọi thẳng paintInk vì ở đó cần đúng
     vị trí ngay sau khi đổi tab, không phải đang kéo cửa sổ. */
  var inkTick = false;
  window.addEventListener('resize', function () {
    if (inkTick) return; inkTick = true;
    requestAnimationFrame(function () { inkTick = false; paintInk(); });
  });
  if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(paintInk);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && reading) return;      /* Esc trong trang đọc do phần đọc lo */
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
    if (!reading) {
      if (e.key === '1' && !e.ctrlKey && !e.metaKey) showTab('info');
      if (e.key === '2' && !e.ctrlKey && !e.metaKey) showTab('chap');
      if (e.key === '3' && !e.ctrlKey && !e.metaKey) showTab('cmt');
    }
  });
  /* Wake Lock (mục rà soát đã duyệt15/12/2026): giữ màn hình không tối trong lúc
     trang truyện/đọc đang thấy — tab lật sang nền là nhả ngay (trình duyệt cũng
     tự nhả khi tab ẩn). Không có API (jsdom, trình duyệt cũ) thì bỏ qua im lặng;
     quyền bị từ chối (chế độ tiết kiệm pin…) cũng vậy — đọc vẫn bình thường. */
  var wakeLock = null;
  function wakeAsk() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible') return;
    try {
      navigator.wakeLock.request('screen').then(function (l) {
        wakeLock = l;
        l.addEventListener('release', function () { if (wakeLock === l) wakeLock = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  function wakeDrop() {
    if (!wakeLock) return;
    try { wakeLock.release(); } catch (e) {}
    wakeLock = null;
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') wakeAsk(); else wakeDrop();
  });
  wakeAsk();
  $('#rdBack').addEventListener('click', function () { exitReader(); });
  $('#rdSet').addEventListener('click', function () { sheet('#setSheet', true); paintSettings(); });
  $('#rdToc').addEventListener('click', function () {
    sheet('#tocSheet', true); paintTOC();
    requestAnimationFrame(function () { tocScrollToCur(true); });
    setTimeout(function () { $('#tocQ').focus(); }, 50);
  });
  $('#rdMark').addEventListener('click', function () {
    var on = CZ.toggleMark(N, cur);
    paintMark(); paintTOC();
    toast(on ? 'Đã đánh dấu ' + chapLabel(cur) : 'Đã bỏ đánh dấu ' + chapLabel(cur));
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('#tocList a[data-ch]');
    if (a) { sheet('#tocSheet', false); }
  });
  /* ảnh trong chương: bấm để xem lớn */
  document.addEventListener('click', function (e) {
    var img = e.target.closest('#rdText img');
    if (img) {
      var lb = $('#lightbox');
      lb.querySelector('img').src = img.src;
      lb.classList.add('on');
      /* ảnh phóng to là một lớp phủ chặn trang: khai hẳn hộp thoại để trình đọc
         màn hình biết, và đem focus vào để Esc có chỗ mà quay về. */
      if (!lbFocusReturn) lbFocusReturn = document.activeElement;
      try { lb.focus({ preventScroll: true }); } catch (e2) {}
      return;
    }
    if (e.target.id === 'lightbox' || e.target.closest('#lightbox')) lbClose();
  });
  document.addEventListener('keydown', function (e) {
    if (!reading) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
    if (e.key === 'Escape') {
      if ($('#lightbox').classList.contains('on')) { lbClose(); return; }
      if ($('#setSheet').classList.contains('on') || $('#tocSheet').classList.contains('on')) { sheet('#setSheet', false); sheet('#tocSheet', false); return; }
      exitReader(); return;
    }
    if (e.key === 'ArrowRight') { e.preventDefault(); turn(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); turn(-1); }
    else if (e.key === 'b' || e.key === 'B') $('#rdMark').click();
    else if (e.key === 'l' || e.key === 'L') $('#rdToc').click();
    else if (e.key === '?') toast('← → chuyển chương · B đánh dấu · L mục lục · Esc về trang thông tin');
  });
  /* vuốt ngang để chuyển chương */
  (function () {
    var x0 = null, y0 = null;
    document.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (x0 == null || !reading) { x0 = null; return; }
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) turn(dx < 0 ? 1 : -1);
      x0 = y0 = null;
    }, { passive: true });
  })();
  window.addEventListener('resize', function () {
    clearTimeout(window.__rdRT);
    window.__rdRT = setTimeout(function () { if (reading) relayout(); }, 180);
  });

  /* ---- định tuyến: URL chương là chuẩn, hash/query cũ vẫn chạy ------------
     hashchange (vừa có hash mới) thì tin hash; popstate/tải trang thì tin path.
     Vào bằng link cũ là chuẩn hoá ngay về URL chương để copy được link chuẩn. */
  function route(trust) {
    var ch = trust === 'hash'
      ? (chapterFromHash() || chapterFromPath() || chapterFromQuery())
      : (chapterFromPath() || chapterFromHash() || chapterFromQuery());
    if (ch) { enterReader(ch); syncChapterURL(ch); }
    else if (reading) exitReader();
  }
  window.addEventListener('hashchange', function () { route('hash'); });
  window.addEventListener('popstate', function () { route('path'); });
  /* bấm link chương thì đi bằng pushState (nhanh, không tải lại); bấm giữa,
     Ctrl/⌘/Shift/Alt thì để trình duyệt tự mở tab mới như thường */
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var m = /\/chuong-(\d+)\/?$/i.exec(href) || /^#(?:chuong|page|chapter)-(\d+)$/i.exec(href);
    if (!m) return;
    if (href.charAt(0) !== '#' && a.origin && a.origin !== location.origin) return;
    var ch = parseInt((a.getAttribute('data-ch') || m[1]), 10);
    if (!ch || !CHS.length) return;
    e.preventDefault();
    openChapterURL(Math.max(1, Math.min(CHS.length, ch)));
  });

  /* ======================= 5. KHỞI ĐỘNG ================================= */
  function showError(title, html, reload) {
    $('#shero').innerHTML = '<div class="in" style="grid-template-columns:1fr"><div>' +
      '<h1>' + esc(title) + '</h1>' + html +
      '<div class="btn-row mt"><a class="btn pri" href="/">Về thư viện</a>' +
      (reload ? '<button class="btn ghost" type="button" id="errReload">Tải lại trang</button>' : '') +
      '</div></div></div>';
    var rb = $('#errReload');
    if (rb) rb.addEventListener('click', function () { location.reload(); });
    try { document.title = title + ' · ssochuz library'; } catch (e) {}
    $('#chapSec').style.display = 'none';
    $('#pane-cmt').style.display = 'none';
    $('#pane-info').style.display = 'none';
    $('#storyTabs').style.display = 'none';
    $('#rd').style.display = 'none';
  }
  /* khung xám chờ: hiện ngay khi mở trang, nội dung thật về là thay */
  function skeletonStory() {
    var hero = $('#shero');
    if (hero && !hero.innerHTML) {
      hero.innerHTML = '<div class="skhero" aria-hidden="true">' +
        '<span class="cv rskel"></span>' +
        '<div><span class="ln big rskel"></span><span class="ln mid rskel"></span><span class="ln sm rskel"></span>' +
        '<span class="ln mid rskel"></span><span class="bx rskel"></span></div></div>';
    }
    var grid = $('#chapGrid');
    if (grid && !grid.innerHTML) {
      var one = '<span class="skchap rskel" aria-hidden="true"></span>';
      grid.innerHTML = new Array(9).join(one);
    }
  }
  CZ.mountShell({ active: 'library' });          /* đầu trang hiện ngay */
  skeletonStory();
  /* ======================= 3b. CHỐT MẬT MÃ (bản 1.10.0) ===================
     Truyện có `lock:1` trong registry: hero + giới thiệu VẪN công khai (thẻ ở
     trang chủ cũng vậy), nhưng phần chương thay bằng hộp nhập mật mã. Nhập
     đúng → Worker cấp token 6 giờ (sessionStorage, đóng tab là hết) — hoặc 30
     ngày + localStorage khi độc giả tick "Ghi nhớ trên thiết bị này" (1.23.0)
     → loadBook lại và trang tự biến về bản đọc bình thường, kể cả đang đứng ở
     URL chương. `hint` = gợi ý chủ web đặt (công khai), chỉ để nhớ lại mật mã. */
  function renderLockGate(meta, hint) {
    hint = String(hint || '').trim();
    /* vẽ cổng = KHÔNG có token hợp lệ: token hết hạn/bị đổi mật mã vô hiệu thì
       xoá luôn (kể cả bản ghi nhớ 30 ngày trong localStorage) để lần sau không
       gửi đi gửi lại một token chết. */
    CZ.clearLockToken(SLUG);
    N = CZ.norm(Object.assign({}, meta || {}, { title: (meta && meta.title) || SLUG, slug: SLUG }));
    N.url = CZ.storyURL(SLUG);
    N.canRead = false;
    try { document.title = N.title + ' · ssochuz library'; } catch (e) {}
    renderStory();
    var sec = $('#chapSec');
    if (sec) {
      /* KHÔNG thay innerHTML của #chapSec — các nút tìm/sắp/xếp chương đã
         BIND từ boot; phá DOM là lần render kế tiếp chết (lỗi chapCount null).
         Chỉ thêm class .lockon (CSS ẩn các khối) + chèn hộp khóa vào đầu. */
      sec.classList.add('lockon');
      var oldGate = $('#lockGate');
      if (oldGate) oldGate.remove();
      sec.insertAdjacentHTML('afterbegin',
        '<div class="lockgate" id="lockGate">' +
          /* KHÔNG huy hiệu tròn, KHÔNG chữ căn giữa: bộ đôi ấy là thứ làm cổng trông
             như khuôn mẫu dựng sẵn. Ổ khoá nhỏ nằm cùng dòng tiêu đề, mọi chữ căn
             trái như phần còn lại của kho. */
          '<h3>' + ic('lock', 'i-s') + 'Truyện này cần mật mã</h3>' +
          '<p class="lg-sub">Mật mã do chủ web cấp. Giới thiệu vẫn mở công khai.</p>' +
          (CZ.API ? '' : '<p class="lg-warn">Chưa có mạng nên chưa kiểm tra được mật mã.</p>') +
          '<form id="unlockForm" novalidate>' +
            /* hàng nhãn: "Mật mã" bên trái, "Quên mật mã?" bên phải — chỉ khi chủ
               web có đặt gợi ý; bấm mới hiện gợi ý (#unlockTip), không hiện sẵn. */
            '<div class="lg-lrow"><label class="fl" for="unlockPw">Mật mã</label>' +
              (hint ? '<button class="lg-forgot" type="button" id="unlockForgot">Quên mật mã?</button>' : '') +
            '</div>' +
            /* ô nhập + nút hiện/ẩn + nút Mở là MỘT thanh (.lg-bar): mắt không phải
               tự nối hai hộp rời nhau thành một hành động. */
            '<div class="lg-bar">' +
              '<span class="lg-field">' +
                '<input class="inp" id="unlockPw" type="password" placeholder="Nhập mật mã" autocomplete="off" spellcheck="false" required maxlength="256" aria-describedby="unlockMsg unlockHint unlockTip">' +
                '<button class="lg-eye" type="button" id="unlockReveal" aria-pressed="false" title="Hiện mật mã để dò lại trước khi bấm Mở">' + ic('eye', 'i-s') + '<span class="lg-eye-t">Hiện</span></button>' +
              '</span>' +
              /* icon và nhãn TÁCH HAI span: bản cũ gán btn.textContent = 'Đang mở…'
                 nên nuốt mất svg ổ khoá, và khi báo lỗi thì gán lại 'Mở truyện' —
                 nghĩa là sau lần bấm hụt ĐẦU TIÊN icon biến mất vĩnh viễn. */
              '<button class="lg-go" type="submit" id="unlockGo"><span class="lg-ico">' + ic('lock_open', 'i-s') + '</span><span class="lg-lbl">Mở truyện</span></button>' +
            '</div>' +
            /* 1.23.0: tick thì token sống 30 ngày (localStorage), không tick thì 6 giờ
               (đóng tab là mất). Mặc định KHÔNG tick — máy dùng chung đừng để lộ. */
            '<label class="lg-rem"><input type="checkbox" id="unlockRem"><span>Ghi nhớ trên thiết bị này <span class="lg-rem-t">· 30 ngày</span></span></label>' +
            '<p class="lg-hint" id="unlockHint" hidden></p>' +
          '</form>' +
          /* gợi ý mật mã (chủ web đặt): hiện sau lần sai đầu hoặc khi bấm "Quên mật mã?" */
          '<p class="lg-tip" id="unlockTip" hidden></p>' +
          '<p class="lg-msg" id="unlockMsg" role="status"></p>' +
        '</div>');
      bindGate(hint);
    }
    /* bình luận chưa được xem trước khi mở khóa — tránh lộ nội dung qua comment */
    var cmtTab = $('#storyTabs [data-tab="cmt"]');
    if (cmtTab) cmtTab.style.display = 'none';
    showTab('chap');
    var cmtPane = $('#pane-cmt');
    if (cmtPane) cmtPane.hidden = true;
    CZ.reveal();
    try { document.querySelector('meta[name="description"]').setAttribute('content', (N.syn || N.title).slice(0, 180)); } catch (e) {}
  }
  function bindGate(hint) {
    var form = $('#unlockForm');
    if (!form) return;
    var inp = $('#unlockPw'), msgEl = $('#unlockMsg'), hintEl = $('#unlockHint');
    var go = $('#unlockGo'), goLbl = go && go.querySelector('.lg-lbl');
    var rv = $('#unlockReveal'), rvLbl = rv && rv.querySelector('.lg-eye-t');
    var rem = $('#unlockRem'), tip = $('#unlockTip'), forgot = $('#unlockForgot');
    var busy = false;

    /* gợi ý mật mã: chỉ là chữ CÔNG KHAI chủ web đặt (tên nhân vật, ngày ra mắt…),
       không bao giờ là mật mã — vẽ bằng textContent nên không thể chèn HTML. */
    function showTip(text) {
      if (!tip || !text) return;
      tip.textContent = 'Gợi ý từ chủ web: ' + text;
      tip.removeAttribute('hidden');
    }
    if (forgot && hint) forgot.addEventListener('click', function () {
      showTip(hint);
      if (inp) inp.focus();
    });

    /* GẮN LỖI VÀO Ô (WCAG 3.3.1). Bản cũ chỉ ghi chữ vào #unlockMsg — đó là
       live region, đọc một lần lúc lỗi xảy ra; người dùng Tab quay lại ô nhập
       thì KHÔNG nghe thấy gì nữa, nên không biết ô nào sai. aria-describedby nối
       sẵn từ đầu, còn aria-invalid chỉ bật khi thật sự có lỗi và gỡ ngay khi gõ.
       Lỗi cổng mật mã này cùng lớp với lỗi ô tên ở My Space đã sửa ở mục 1.21,
       chỉ khác là nó nằm trong mã sinh động nên rà bằng grep không ra. */
    function fail(text, blameField) {
      if (msgEl) { msgEl.textContent = text; msgEl.className = 'lg-msg err'; }
      if (inp && blameField) inp.setAttribute('aria-invalid', 'true');
      /* Chỉ rung khi lỗi THUỘC VỀ người nhập (sai mật mã / bỏ trống). Mất mạng
         hay chưa kết nối máy chủ không phải lỗi của họ — rung lúc đó thành chế
         giễu. Tắt hẳn khi người dùng bật giảm chuyển động. */
      var gate = $('#lockGate');
      if (gate && blameField && !CZ.reduce) {
        gate.classList.remove('shake'); void gate.offsetWidth; gate.classList.add('shake');
      }
    }
    function unfail() {
      if (inp && inp.getAttribute('aria-invalid')) inp.removeAttribute('aria-invalid');
      if (msgEl && msgEl.className !== 'lg-msg') { msgEl.textContent = ''; msgEl.className = 'lg-msg'; }
    }
    function setBusy(on) {
      busy = on;
      /* aria-disabled chứ KHÔNG disabled thật: disabled đẩy nút ra khỏi thứ tự
         Tab, người dùng bàn phím mất luôn chỗ bấm và không biết chuyện gì vừa
         xảy ra. Cờ `busy` mới là thứ chặn bấm đúp. */
      if (go) { if (on) go.setAttribute('aria-disabled', 'true'); else go.removeAttribute('aria-disabled'); }
      if (goLbl) goLbl.textContent = on ? 'Đang mở…' : 'Mở truyện';
    }

    /* 3.3.8 Accessible Authentication (WCAG 2.2): gõ lại đúng từng ký tự của một
       mật mã là "bài kiểm tra nhận thức". Tiêu chí này cho phép khi có cơ chế hỗ
       trợ — dán thì vốn không bị chặn, nhưng chữ đang gõ bị che kín nên sai một
       ký tự cũng không biết sai ở đâu. Nút có aria-pressed (chứ không đổi nhãn để
       đọc màn hình khỏi mất trạng thái) và trả focus về ô nhập để gõ tiếp. */
    if (rv) rv.addEventListener('click', function () {
      if (!inp) return;
      var mo = inp.type === 'password';
      inp.type = mo ? 'text' : 'password';
      rv.setAttribute('aria-pressed', mo ? 'true' : 'false');
      if (rvLbl) rvLbl.textContent = mo ? 'Ẩn' : 'Hiện';
      inp.focus();
    });
    if (inp) inp.addEventListener('input', unfail);

    /* Caps Lock: mật mã phân biệt hoa/thường mà chữ thì bị che kín — đây là lý do
       gõ sai mật mã phổ biến nhất, và cũng là lý do người ta bấm đi bấm lại mãi.
       Chỉ BÁO là Caps Lock đang bật, không tiết lộ ký tự nào nên không hại gì. */
    if (inp && hintEl) ['keydown', 'keyup'].forEach(function (ev) {
      inp.addEventListener(ev, function (e) {
        var on = false;
        try { on = !!(e.getModifierState && e.getModifierState('CapsLock')); } catch (err) { on = false; }
        hintEl.textContent = on ? 'Caps Lock đang bật — mật mã phân biệt chữ hoa và chữ thường.' : '';
        if (on) hintEl.removeAttribute('hidden'); else hintEl.setAttribute('hidden', '');
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      if (!CZ.API) { fail('Chưa kết nối máy chủ. Chưa mở khoá được.', false); return; }
      /* 1.23.0: TRIM hai đầu — dán từ Zalo/Telegram hay kèm một xuống dòng mà
         báo "không đúng" là lỗi người đọc không tài nào tự phát hiện. Worker
         cũng trim, nhưng bỏ trống sau khi trim thì phải báo tại đây. */
      var pw = inp ? String(inp.value || '').trim() : '';
      /* bản cũ: mật mã trống thì chỉ inp.focus() rồi return — KHÔNG nói gì cả.
         Với người nhìn thì còn đoán được, với người dùng đọc màn hình đó là một
         cú bấm rơi vào im lặng tuyệt đối. */
      if (!pw) { fail('Nhập mật mã để mở truyện.', true); if (inp) inp.focus(); return; }
      var remember = !!(rem && rem.checked);
      setBusy(true);
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'lg-msg'; }
      if (inp) inp.removeAttribute('aria-invalid');

      /* Mốc 15 giây: bản cũ không có, nên một yêu cầu treo (mất mạng giữa chừng,
         máy chủ không trả lời) để nút ở "Đang mở…" VÀ disabled thật mãi mãi —
         người đọc chỉ còn cách tải lại trang. Đó là lỗi ổn định, không phải thẩm mỹ. */
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (err) {} }, 15000) : null;
      function stop() { if (timer) { clearTimeout(timer); timer = null; } }

      fetch(CZ.API + '/api/lock', {
        method: 'POST', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug: SLUG, password: pw, remember: remember })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
      }).then(function (o) {
        if (!o.ok || !o.j || !o.j.ok || !o.j.token) {
          var bad = new Error((o.j && o.j.error) || 'Không mở được — kiểm tra lại mật mã.');
          bad.data = o.j || null;          /* để catch lấy hint / retryAfter */
          throw bad;
        }
        CZ.setLockToken(SLUG, o.j.token, o.j.exp, remember);
        CZ.forgetBook(SLUG);
        CZ.toast(remember
          ? 'Đã mở khoá · đã ghi nhớ trên thiết bị này trong 30 ngày.'
          : 'Đã mở khoá · hết hạn sau 6 giờ hoặc khi đóng tab.', 'ok');
        loadBook();
      }).catch(function (err) {
        stop(); setBusy(false);
        var d = err && err.data;
        var msg = (err && err.message) || 'Không mở được — kiểm tra lại mật mã.';
        /* bị chặn tạm (429): nói rõ còn bao lâu, đừng để người đọc bấm mò */
        if (d && Number(d.retryAfter) > 0) msg += ' (còn khoảng ' + Math.max(1, Math.round(Number(d.retryAfter) / 60)) + ' phút)';
        fail(msg, true);
        /* sai mật mã mà chủ web có đặt gợi ý → hiện ngay, khỏi phải bấm "Quên mật mã?" */
        if (d && d.hint) showTip(d.hint);
        if (inp) inp.focus();
      });
    });
  }

  function boot(reg) {
    CZ.mountShell({ active: 'library' });
    if (!SLUG) { showError('Không rõ truyện nào', '<p class="muted">Đường dẫn thiếu tên truyện. Chọn một bộ trong thư viện để bắt đầu đọc.</p>'); return; }
    if (reg && (!CZ._memo.reg)) CZ._memo.reg = reg;
    loadBook();
  }
  /* tải chương của bộ đang mở. Bộ khóa mật mã chưa mở → vẽ chốt nhập mật mã
     (renderLockGate); mở thành công (token trong sessionStorage) → vẽ thường.
     loadBook() gọi lại được nên sau khi mở khóa không cần tải lại trang. */
  function loadBook() {
    var meta = CZ.findLib(SLUG);
    var isLocked = !!(meta && meta.locked);
    /* Kho truyện riêng tư đời cũ (Durable Object) — luồng riêng, giữ nguyên.
       Bộ khoá mật mã chưa mở khoá: không gọi API, vẽ chốt nhập mật mã luôn. */
    if (window.czPrivateBook || (isLocked && !CZ.lockToken(SLUG))) return loadFull(meta, isLocked, window.czPrivateBook || null);
    /* ĐƯỜNG NHẸ (1.16.0): mục lục vài KB + đúng 1 chương cho mỗi lượt mở, thay
       vì tải cả bộ 334 KB. Worker cũ chưa có /toc → rớt về đường cũ y như trước. */
    CZ.toc(SLUG).then(function (head) {
      if (head && head.locked) { renderLockGate(meta, head.hint); return; }
      if (!head || !head.ok || !Array.isArray(head.chapters)) return loadFull(meta, isLocked, null);
      BOOK = null;
      srvLockKnown = typeof head.freeLimit === 'number';
      srvFreeLimit = Number(head.freeLimit) || 0;
      CHS = head.chapters.map(function (c, i) {
        return {
          t: String((c && c.t) || '').trim() || ('Chương ' + (i + 1)),
          html: null,          /* chưa tải — tải khi mở tới chương đó */
          locked: !!(c && c.locked),
          loading: false, fail: false, waiters: [],
        };
      });
      mountStory(meta, head);
    }).catch(function () { loadFull(meta, isLocked, null); });
  }
  /* Đường cũ: tải CẢ bộ (vẫn dùng khi Worker cũ, mất mạng, hoặc khoá mật mã) */
  function loadFull(meta, isLocked, privateBook) {
    (privateBook ? Promise.resolve(privateBook) : CZ.book(SLUG)).then(function (bk) {
      if (bk && bk.locked && !bk.chapters && !isLocked && SLUG.indexOf('private-') === 0) {
        /* kho truyện riêng tư đời cũ (Durable Object) — luồng riêng, giữ nguyên */
        showError('Truyện riêng tư', '<p>Nội dung chỉ được tải sau khi xác minh mật khẩu. Không hỗ trợ đọc ngoại tuyến.</p><form id="unlockBook"><label for="bookPassword">Mật khẩu truyện</label><input class="inp" id="bookPassword" type="password" autocomplete="off" required maxlength="256"><button class="btn pri" type="submit">Mở truyện</button><p id="unlockMessage" role="status"></p></form>');
        $('#unlockBook').onsubmit = async function (event) {
          event.preventDefault();
          var button = this.querySelector('button'); button.disabled = true;
          try {
            if (!CZ.API) throw new Error('Chưa kết nối kho riêng tư.');
            var response = await fetch(CZ.API + '/api/private/' + encodeURIComponent(SLUG), { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: $('#bookPassword').value }) });
            $('#bookPassword').value = '';
            var data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Không mở được truyện.');
            ['chapSec', 'pane-cmt', 'pane-info', 'storyTabs', 'rd'].forEach(function (id) { $('#' + id).style.display = ''; });
            window.czPrivateBook = data; loadBook(); window.czPrivateBook = null;
          } catch (error) { $('#unlockMessage').textContent = error.message; button.disabled = false; }
        };
        return;
      }
      /* truyện khóa mật mã mà chưa có token hợp lệ: CZ.book trả về vỏ
         {locked:true, chapters:[], hint} (không rớt về file tĩnh) → chốt nhập
         mật mã. vỏ không có API (không token → không gọi) thì không có hint —
         gợi ý chỉ hiện sau lần sai đầu (403 kèm hint). */
      if (isLocked && !(bk && bk.chapters && bk.chapters.length)) {
        renderLockGate(meta, bk && bk.hint);
        return;
      }
      if (!bk || !bk.chapters) {
        if (meta) {
          N = meta;
          showError(meta.title, '<p class="muted">Chưa tải được nội dung bộ này — thử tải lại trang sau ít phút.</p>', true);
        } else {
          showError('Không tìm thấy truyện “' + SLUG + '”', '<p class="muted">Bộ này không có trong thư viện. Xem danh sách đầy đủ ở trang chủ.</p>');
        }
        return;
      }
      BOOK = bk;
      /* bộ đầy đủ nay đã redact: chương khoá chỉ còn đoạn xem thử → để html
         null cho ensureChapter hỏi lại API từng chương (nơi có kiểm Hội viên);
         Hội viên nhận đủ chữ, người thường nhận tường chắn. */
      srvLockKnown = typeof bk.freeLimit === 'number';
      srvFreeLimit = Number(bk.freeLimit) || 0;
      CHS = bk.chapters.map(function (c) { return { t: String(c.t || '').trim() || 'Chương', html: c.locked ? null : (c.html || ''), locked: !!c.locked, loading: false, fail: false, waiters: [] }; });
      mountStory(meta, bk);
    }).catch(function (e) {
      showError('Lỗi tải truyện', '<p class="muted">' + esc(e && e.message || e) + '</p>', true);
    });
  }
  /* Phần DÙNG CHUNG của cả 2 đường đọc: dựng N từ registry + đầu sách, vẽ trang
     truyện / danh sách chương / tab, rồi mở đúng chương trên URL. */
  function mountStory(meta, bk) {
    tocLoadedAt = Date.now();
    {
      /* mở khóa xong (hoặc bộ thường): gỡ chốt mật mã khỏi phần chương */
      var secUn = $('#chapSec');
      if (secUn) secUn.classList.remove('lockon');
      var gateOut = $('#lockGate');
      if (gateOut) gateOut.remove();
      /* trả lại phần bình luận bị ẩn lúc đang khóa */
      var cmtBack = $('#storyTabs [data-tab="cmt"]');
      if (cmtBack) cmtBack.style.display = '';
      var cmtPane = $('#pane-cmt');
      if (cmtPane) cmtPane.hidden = false;
      /* Nhãn "x/y" chỉ được tin khi registry KHỚP số chương thật của kho chương.
         Registry treo "30/30" trong khi bộ chỉ còn 29 chương thì bỏ nhãn cũ đi,
         không để con số 30 hiện ra ở trang chủ / trang truyện / mục lục nữa.
         Truyện chưa ra (0 chương) thì nhãn là "0/—" hoặc "0/planned" nếu có planned. */
      var labOld = String((meta && meta.countLabel) || '').trim();
      var mLab = /^(\d+)\s*\/\s*(\d+|—)$/.exec(labOld);
      var planned = parseInt((meta && (meta.planned || meta.declared)) || 0, 10) || 0;
      if (mLab && mLab[2] !== '—') {
        var first = parseInt(mLab[1], 10) || 0;
        var second = parseInt(mLab[2], 10) || 0;
        if (first === CHS.length) planned = Math.max(planned, second);
      }
      var labelNow;
      if (CHS.length === 0) {
        labelNow = planned > 0 ? ('0/' + planned) : '0/—';
      } else {
        planned = Math.max(planned, CHS.length);
        labelNow = CHS.length + '/' + planned;
      }
      CZ.reconcileCount(SLUG, CHS.length);       /* ghi nhớ số thật để mọi trang dùng chung */
      /* A1: PEND > 0 ⇒ bộ có chương đang hẹn giờ/ẩn, mà bản lưu tĩnh KHÔNG mang
         trường status/at nên không thể biết chương nào chưa tới mốc → cấm dùng
         bản lưu cho bộ này (xem snapshotChapter). */
      PEND = Math.max(0, parseInt(String(
        (bk && (bk.pending != null ? bk.pending : bk.pendingChapters)) || 0), 10) || 0);
      N = CZ.norm(Object.assign({}, meta || {}, {
        title: (meta && meta.title) || bk.title || SLUG, slug: SLUG,
        author: (meta && meta.author) || bk.author || '', couple: (meta && meta.couple) || bk.couple || '',
        /* mô tả ĐẦY ĐỦ nằm trong tệp chương (data/book/<slug>.json) để registry —
           thứ mọi trang phải tải — khỏi phình gấp 2,6 lần. Bản sửa trong trang
           quản trị nằm ở registry nên được ưu tiên. */
        synFull: String((meta && meta.synFull) || '').trim() || String(bk.synFull || '').trim() || String(bk.syn || '').trim() || (meta && meta.syn) || '',
        chapters: CHS.length, countLabel: labelNow, planned: planned
      }));
      N.url = CZ.storyURL(SLUG);
      N.canRead = CHS.length > 0;
      try { document.title = N.title + ' · ssochuz library'; } catch (e) {}
      var md = document.querySelector('meta[name="description"]');
      if (md) md.setAttribute('content', (N.syn || N.title) .slice(0, 180));
      /* shell chung không có canonical tĩnh — tạo và trỏ về URL truyện */
      var cn = document.querySelector('link[rel="canonical"]');
      if (!cn) {
        try {
          cn = document.createElement('link');
          cn.setAttribute('rel', 'canonical');
          document.head.appendChild(cn);
        } catch (e) { cn = null; }
      }
      if (cn) { try { cn.setAttribute('href', location.origin + storyPath()); } catch (e) {} }
      renderStory(); renderChapters(); loadMyRating(false);
      /* 05/12/2026 — nhãn "+N" trên thẻ dẫn tới /truyen/<slug>/#thong-tin với lời
         hứa "xem ở phần Thông tin". Nhưng KHÔNG có phần tử nào mang id
         "thong-tin": mã chỉ đọc hash để MỞ TAB, trình duyệt thì không có đích neo
         nên KHÔNG CUỘN — người bấm bị thả ở đầu trang. Nay gắn id lên khối
         Thông tin, mở tab, rồi tự cuộn (rAF để đợi tab hiện ra rồi mới đo). */
      function cuonToiThongTin() {
        if (!/thong-tin/.test(location.hash)) return;
        showTab('info');
        /* Neo #thong-tin nằm SẴN trong truyen.html (trình duyệt chỉ cuộn tới neo
           có sẵn lúc tải — gắn id bằng JS thì đã quá muộn). Tab đang ẩn nên
           trình duyệt không cuộn được; phải tự cuộn SAU khi tab hiện ra, nên
           để trong rAF. */
        var dich = document.getElementById('thong-tin') || $('#storyInfo');
        if (!dich) return;
        requestAnimationFrame(function () {
          try { dich.scrollIntoView({ behavior: CZ.reduce ? 'auto' : 'smooth', block: 'start' }); } catch (e) {}
        });
      }
      showTab(/danh-gia|binh-luan/.test(location.hash) ? 'cmt' : (/gioi-thieu|thong-tin/.test(location.hash) ? 'info' : 'chap'));
      /* 05/12/2026 — nhãn "+N" trên thẻ dẫn tới /truyen/<slug>/#thong-tin với lời
         hứa "xem ở phần Thông tin". Nhưng KHÔNG có phần tử nào mang id
         "thong-tin": mã chỉ đọc hash để MỞ TAB, còn trình duyệt thì không có
         đích neo nên KHÔNG CUỘN — người bấm bị thả ở đầu trang, không thấy
         thông tin mình vừa được hứa. Nay gắn id lên chính khối Thông tin và
         tự cuộn tới sau khi mở tab (dùng rAF để đợi tab hiện ra rồi mới đo). */
      cuonToiThongTin();
      /* bấm "+N" khi ĐANG ở trang truyện thì trình duyệt chỉ đổi hash, không tải
         lại trang ⇒ phải nghe hashchange, không thì tab không mở và không cuộn */
      if (!window.__czHashInfo) {
        window.__czHashInfo = 1;
        window.addEventListener('hashchange', cuonToiThongTin);
      }
      CZ.reveal();
      route(chapterFromHash() ? 'hash' : 'path');
      CZ.onStats(function () { renderStory(); if (reading) renderCur(true); });
    }
  }
  /* Đọc lại MỤC LỤC khi dữ liệu vừa đổi ở tab khác (CZ.onDataChanged) hoặc khi
     người đọc quay lại tab. Chỉ vẽ lại khi danh sách chương THẬT SỰ đổi — không
     làm giật trang đang đọc; đang đọc thì giữ nguyên chương hiện tại và chỉ nạp
     lại nội dung nếu chính chương đó bị thay. */
  var tocBusy = false;
  function refreshToc() {
    if (!SLUG || tocBusy || window.czPrivateBook) return Promise.resolve(false);
    var meta0 = CZ.findLib(SLUG);
    if (meta0 && meta0.locked && !CZ.lockToken(SLUG)) return Promise.resolve(false);
    tocBusy = true;
    CZ.forgetToc(SLUG);
    return CZ.toc(SLUG).then(function (head) {
      tocBusy = false;
      if (!head || !head.ok || !Array.isArray(head.chapters)) return false;
      var names = head.chapters.map(function (c, i) {
        return String((c && c.t) || '').trim() || ('Chương ' + (i + 1));
      });
      var same = names.length === CHS.length &&
        names.every(function (t, i) { return CHS[i] && CHS[i].t === t; });
      if (same) return false;
      /* chương giữ nguyên vị trí + giữ nguyên tên thì giữ luôn chữ đã tải */
      CHS = names.map(function (t, i) {
        var prev = CHS[i];
        return (prev && prev.t === t) ? prev : { t: t, html: null, loading: false, fail: false, waiters: [] };
      });
      if (cur > CHS.length) cur = Math.max(1, CHS.length);
      return CZ.registry(true).catch(function () { return null; }).then(function () {
        /* N là bản đã chuẩn hoá của mục registry — số chương/tình trạng có thể
           đã đổi theo lần đăng vừa rồi, nên lấy lại trước khi vẽ. */
        var fresh = CZ.findLib(SLUG);
        if (fresh) N = fresh;
        renderStory(); renderChapters();
        if (reading) renderCur(true);
        return true;
      });
    }).catch(function () { tocBusy = false; return false; });
  }
  function syncShelfButtons(isSaved) {
    var sh = $('#shelfBtn');
    if (sh) {
      sh.setAttribute('aria-pressed', String(!!isSaved));
      sh.classList.toggle('on', !!isSaved);
      var sp = sh.querySelector('span');
      if (sp) sp.textContent = isSaved ? 'Đã lưu' : 'Tủ truyện';
      CZ.pop(sh);
    }
    var act = $('#actSave');
    if (act) {
      var lab = isSaved ? 'Đã lưu' : 'Lưu vào tủ';
      act.classList.toggle('on', !!isSaved);
      var sp2 = act.querySelector('.lbl') || act.querySelector('span');
      if (sp2) sp2.textContent = lab;
      act.setAttribute('title', lab);
      act.setAttribute('aria-label', lab);
      CZ.pop(act);
    }
  }

  async function openShelfModal(n) {
    if (!n || !n.slug) return;
    var u = window.CZ_AUTH && CZ_AUTH.current();
    var token = window.CZ_AUTH && CZ_AUTH.token();

    if (!u || !token || !CZ.API) {
      var on = CZ.toggleShelf(n);
      syncShelfButtons(on);
      toast(on ? 'Đã thêm vào tủ truyện' : 'Đã bỏ khỏi tủ truyện');
      return;
    }

    var dlg = $('#storyShelfDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'storyShelfDialog';
      dlg.className = 'space-dialog';
      dlg.setAttribute('aria-label', 'Chọn tủ truyện');
      document.body.appendChild(dlg);
    }

    /* Cùng một khung head/body/foot với hộp thoại tủ truyện bên My Space để hai
       nơi trông như một sản phẩm: nút đóng cùng kiểu, tiêu đề bên trái – nút bên
       phải, thân tự cuộn, chân hộp luôn thấy được. Không dùng .ibo vì lớp đó tô
       màu bằng biến --rd-* chỉ có trên body[data-rd] của trang đọc. */
    dlg.innerHTML = '<div class="space-dialog-head">' +
      '<div><p class="section-eyebrow">TỦ TRUYỆN CỦA BẠN</p><h2>Chọn tủ lưu truyện</h2></div>' +
      '<button class="space-dialog-close" type="button" data-close-shelf-modal title="Đóng" aria-label="Đóng">' + ic('x', 'i-s') + '</button>' +
      '</div>' +
      '<div class="space-dialog-body">' +
      '<p class="space-note space-dialog-lead">Lưu <b>' + esc(n.title) + '</b> vào tủ của bạn để tìm đọc lại bất kỳ lúc nào.</p>' +
      '<div id="storyShelfModalBody"><p class="empty">Đang tải danh sách tủ…</p></div>' +
      '</div>' +
      '<div class="space-dialog-foot">' +
      '<button class="btn pri" type="button" data-close-shelf-modal>Xong</button>' +
      '</div>';

    dlg.querySelectorAll('[data-close-shelf-modal]').forEach(function (b) { b.onclick = function () { dlg.close(); }; });
    dlg.onclick = function (e) { if (e.target === dlg) dlg.close(); };

    dlg.showModal();

    try {
      var res = await fetch(CZ.API + '/api/me/space', {
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        cache: 'no-store'
      });
      if (!res.ok) throw new Error('Không tải được danh sách tủ');
      var space = await res.json();
      var shelves = (space && space.shelves) || [];

      var bodyEl = $('#storyShelfModalBody');
      if (!bodyEl) return;

      if (!shelves.length) {
        bodyEl.innerHTML = '<div class="shelf-detail-empty">' +
          '<p>Bạn chưa tạo tủ truyện nào trên tài khoản.</p>' +
          '<a class="btn pri sm" href="/my-space.html#shelves">Tạo tủ trong My Space ↗</a>' +
          '</div>';
        return;
      }

      function renderChoices() {
        bodyEl.innerHTML = '<div class="shelf-choice-list">' + shelves.map(function (s) {
          var has = Array.isArray(s.books) && s.books.indexOf(n.slug) >= 0;
          return '<button type="button" class="shelf-choice-item' + (has ? ' on' : '') + '" data-toggle-shelf-id="' + esc(s.id) + '">' +
            '<div class="shelf-choice-main">' +
            '<span class="shelf-choice-name">' + esc(s.name) + '</span>' +
            '<span class="shelf-choice-meta">' + CZ.num((s.books || []).length) + ' truyện · ' + (s.visibility === 'public' ? 'Công khai' : 'Riêng tư') + '</span>' +
            '</div>' +
            '<span class="shelf-choice-status">' + (has ? '✓ Đã lưu' : '+ Lưu vào tủ') + '</span>' +
            '</button>';
        }).join('') + '</div>';
        /* Nút "Xong" nằm ở chân hộp (.space-dialog-foot) — dựng một lần khi mở,
           không ghép lại theo danh sách, nên không bị nhảy chỗ khi bấm lưu. */
      }

      renderChoices();

      bodyEl.onclick = async function (e) {
        var item = e.target.closest('[data-toggle-shelf-id]');
        if (!item || item.disabled) return;
        var sid = item.dataset.toggleShelfId;
        var s = shelves.find(function (x) { return x.id === sid; });
        if (!s) return;

        var curBooks = Array.isArray(s.books) ? s.books.slice() : [];
        var idx = curBooks.indexOf(n.slug);
        var willAdd = idx < 0;
        if (willAdd) curBooks.push(n.slug); else curBooks.splice(idx, 1);

        item.disabled = true;
        try {
          var putRes = await fetch(CZ.API + '/api/me/space', {
            method: 'PUT',
            headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
            body: JSON.stringify({
              version: space.version,
              shelf: { id: s.id, name: s.name, description: s.description, visibility: s.visibility, books: curBooks }
            })
          });
          if (!putRes.ok) {
            var errData = await putRes.json().catch(function () { return {}; });
            throw new Error(errData.error || 'Lỗi khi cập nhật tủ');
          }
          var updatedSpace = await putRes.json();
          if (updatedSpace && updatedSpace.version) space.version = updatedSpace.version;
          s.books = curBooks;

          // Cập nhật tủ lưu trên máy (local shelf) để đồng bộ trạng thái nút
          var anySaved = shelves.some(function (x) { return Array.isArray(x.books) && x.books.indexOf(n.slug) >= 0; });
          var localIds = CZ.shelfIds();
          var locIdx = localIds.indexOf(n.slug);
          if (anySaved && locIdx < 0) {
            localIds.push(n.slug);
            localStorage.setItem('ssochuz-shelf', JSON.stringify(localIds));
          } else if (!anySaved && locIdx >= 0) {
            localIds.splice(locIdx, 1);
            localStorage.setItem('ssochuz-shelf', JSON.stringify(localIds));
          }
          syncShelfButtons(anySaved);

          toast(willAdd ? ('Đã thêm vào tủ “' + s.name + '”') : ('Đã bỏ khỏi tủ “' + s.name + '”'));
          renderChoices();
        } catch (err) {
          var rawMsg = String((err && err.message) || '');
          /* lỗi thô Firebase SDK không bao giờ hiện nguyên văn cho người đọc */
          if (/^Firebase: Error/i.test(rawMsg) || /auth\//.test(rawMsg) || /^auth\//.test(String((err && err.code) || ''))) rawMsg = '';
          if (/^(failed to fetch|load failed|networkerror)/i.test(rawMsg) || /^HTTP \d{3}/i.test(rawMsg)) rawMsg = '';
          toast(rawMsg || 'Không thể lưu vào tủ lúc này', 'err');
          renderChoices();
        }
      };

    } catch (err) {
      var body = $('#storyShelfModalBody');
      if (body) {
        var loadMsg = String((err && err.message) || '');
        if (/^Firebase: Error/i.test(loadMsg) || /auth\//.test(loadMsg) || /^(failed to fetch|load failed|networkerror)/i.test(loadMsg) || /^HTTP \d{3}/i.test(loadMsg)) loadMsg = '';
        body.innerHTML = '<p class="empty err">' + esc(loadMsg || 'Không tải được danh sách tủ') + '</p>' +
          '<div style="text-align:right;margin-top:12px"><button class="btn sm ghost" type="button" data-close-shelf-modal>Đóng</button></div>';
        var cBtn2 = body.querySelector('[data-close-shelf-modal]');
        if (cBtn2) cBtn2.onclick = function () { dlg.close(); };
      }
    }
  }

  window.addEventListener('cz:personal', function (event) {
    var info = (event && event.detail) || {};
    if (info.type !== 'ready' || !N) return;
    if (!reading) {
      try { renderStory(); renderInfo(); renderChapters(); } catch (e) {}
      return;
    }
    var saved = window.CZPersonal && window.CZPersonal.progressFor(N.slug);
    if (!saved || Number(saved.chapterIndex) !== cur) return;
    var pos = Math.max(0, Math.min(100, Number(saved.scrollPercent) || 0));
    if (pos > 0) {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        if (!reading || Number(saved.chapterIndex) !== cur) return;
        var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        window.scrollTo({ top: Math.round(max * pos / 100), behavior: 'auto' });
      }); });
    }
    progressSavedCh = cur; progressSavedPct = pos; progressSavedAt = Date.now();
  });
  if (window.CZ_AUTH) CZ_AUTH.onAuth(function () { loadMyRating(false); });
  /* 24/11/2026 · dữ liệu đổi ở tab khác (admin vừa đăng/xuất bản chương) ⇒ đọc
     lại mục lục luôn, khỏi bắt người đọc refresh (lỗi “cập nhật trễ”). Quay lại
     tab cũng đọc lại nếu đã quá 45 giây — trường hợp service worker trên máy
     còn là bản cũ, không báo được. */
  CZ.onDataChanged(function () { refreshToc(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || tocBusy) return;
    if (!CHS.length) return;
    if (Date.now() - tocLoadedAt < 45000) return;
    tocLoadedAt = Date.now();
    refreshToc();
  });
  /* Mục lục không phụ thuộc registry ⇒ xin NGAY từ đầu, chạy song song với
     registry thay vì đợi registry xong mới bắt đầu (trang truyện bớt một lượt
     đi-về khi mở — một phần cảm giác “load lâu” mà chủ trang báo). CZ.toc nhớ
     promise theo slug nên lần gọi trong loadBook() nhận lại đúng promise này,
     không thành hai request. */
  try { CZ.toc(SLUG); } catch (e) {}
  CZ.registry().then(function (r) {
    var ready = window.CZPersonal && window.CZPersonal.whenReady ? window.CZPersonal.whenReady(1200) : Promise.resolve();
    return ready.then(function () { boot(r.reg); });
  }).catch(function () { boot(null); });
})();
