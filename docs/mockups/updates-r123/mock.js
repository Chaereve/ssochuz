/* ============================================================================
   “Mới cập nhật” — 4 khung (vòng 123). Dữ liệu THẬT từ data/registry.json,
   bìa thật từ /assets/covers (bản sao lưu), đúng thứ tự sắp xếp của site.
   Khung: ?o=now | a | b | c
   Thông tin mỗi mục (chốt với chủ trang): “vừa lên Chương N” thay vì “Ch. N”.
   ========================================================================== */
(function () {
  /* cùng thuật toán với src/shared/cover-mirror.js */
  function coverKey(url) {
    var s = String(url == null ? '' : url);
    var bytes = new TextEncoder().encode(s);
    var h = 0x811c9dc5;
    for (var i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function cover(n) {
    if (!n.thumb) return '';
    return /^https?:\/\//i.test(n.thumb) ? '/assets/covers/' + coverKey(n.thumb) + '.webp' : n.thumb;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  /* y hệt src/cz-app.js: dateShort + timeAgo */
  function dateShort(s) {
    if (!s) return '—';
    var x = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s);
    if (isNaN(x)) return String(s);
    return x.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  }
  function timeAgo(s) {
    var x = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s).getTime();
    if (!x || isNaN(x)) return '—';
    var diff = Date.now() - x, day = 864e5;
    if (diff < 3600e3) return 'vừa xong';
    if (diff < day) return Math.floor(diff / 3600e3) + ' giờ trước';
    if (diff < 30 * day) return Math.floor(diff / day) + ' ngày trước';
    return dateShort(s);
  }
  function ch(n) { return parseInt(n.chapters, 10) || 0; }
  /* kiểu badge: ?b=1 (nhãn + số) · 2 (chữ nhẹ) · 3 (tem trên bìa) */
  var B = (new URLSearchParams(location.search).get('b') || '1');
  if (['1', '2', '3'].indexOf(B) < 0) B = '1';
  /* badge đặt trong dòng meta (kiểu 1, 2); kiểu 3 trả rỗng vì nằm trên bìa */
  function badge(num) {
    if (B === '1') return '<span class="b-ns"><i>vừa lên Chương</i><b>' + num + '</b></span>';
    if (B === '2') return '<span class="b-plain">vừa lên Chương <b>' + num + '</b></span>';
    return '';
  }
  /* tem số chương dán trên bìa — chỉ kiểu 3 */
  function coverChip(num) {
    return B === '3' ? '<span class="b-cv">Chương ' + num + '</span>' : '';
  }
  /* bìa có onerror để ảnh hỏng không vỡ khung — lộ khối nền --surf2 */
  function img(src) {
    return src
      ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.classList.add(\'miss\')">'
      : '';
  }
  function tm(n) { return '<span class="mtime">' + esc(timeAgo(n.updated)) + '</span>'; }

  var O = (new URLSearchParams(location.search).get('o') || 'now').toLowerCase();
  var CLS = { now: 'vNow', a: 'vA', b: 'vB', c: 'vC', cmp: 'vC' };
  if (!CLS[O]) O = 'now';
  document.body.classList.add(CLS[O]);

  fetch('/data/registry.json', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      var lib = (data.lib || []).filter(function (n) { return n && n.slug; });
      /* “vừa lên chương” thì chỉ lấy bộ đã có chương — đúng luật renderNew() */
      var rows = lib.filter(function (n) { return ch(n) > 0; })
        .sort(function (a, b) {
          return String(b.updated || '').localeCompare(String(a.updated || '')) || (b.chapters - a.chapters);
        });
      var pick = rows.slice(0, 12);
      var html;

      if (O === 'now') {
        /* đúng như renderNew() đang chạy — để đối chiếu */
        html = '<div class="mlist">' + pick.map(function (n) {
          var src = cover(n), num = ch(n);
          return '<a class="mrow" href="#">' +
            (src ? img(src) : '<span class="mrow-ph" aria-hidden="true"></span>') +
            '<span class="mt"><b>' + esc(n.title) + '</b><span>' + esc(n.author || n.couple || '') + '</span></span>' +
            '<span class="mn"><b><i>Ch.</i>' + num + '</b><span class="tm">' + esc(timeAgo(n.updated)) + '</span></span></a>';
        }).join('') + '</div>';
      } else if (O === 'a') {
        /* A · lưới thẻ bài — 6 cột, bìa 2/3 là chủ thể */
        html = '<div class="cgrid">' + pick.map(function (n) {
          var src = cover(n);
          return '<a class="mc" href="#">' +
            '<span class="cv">' + img(src) + coverChip(ch(n)) + '</span>' +
            '<b>' + esc(n.title) + '</b>' +
            '<span class="who">' + esc(n.author || n.couple || '') + '</span>' +
            '<span class="meta">' + badge(ch(n)) + tm(n) + '</span></a>';
        }).join('') + '</div>';
      } else if (O === 'b') {
        /* B · danh sách hàng to — 2 cột, meta gom dưới tên */
        html = '<div class="rgrid">' + pick.map(function (n) {
          var src = cover(n);
          return '<a class="mrow2" href="#">' +
            '<span class="cv">' + img(src) + coverChip(ch(n)) + '</span>' +
            '<span class="tx"><b>' + esc(n.title) + '</b>' +
            '<span class="who">' + esc(n.author || n.couple || '') + '</span>' +
            '<span class="meta">' + badge(ch(n)) + tm(n) + '</span></span></a>';
        }).join('') + '</div>';
      } else if (O === 'cmp') {
        /* đối chiếu badge — 3 khối, mỗi khối 1 mẫu nêu bật + 1 dòng gọn,
           cùng một bộ truyện để so đúng phần badge */
        var s = pick[0], keepB = B, out = '';
        [['1', 'Nhãn + số · đề xuất'], ['2', 'Chữ nhẹ'], ['3', 'Tem trên bìa']].forEach(function (pr) {
          B = pr[0];
          out += '<div class="blk"><p class="lab">Kiểu ' + pr[0] + ' <span>' + pr[1] + '</span></p>' +
            '<a class="feat" href="#">' +
              '<span class="cv">' + img(cover(s)) + coverChip(ch(s)) + '</span>' +
              '<span class="tx"><span class="tag">Vừa cập nhật</span>' +
              '<h3>' + esc(s.title) + '</h3>' +
              '<span class="who">' + esc(s.author || s.couple || '') + '</span>' +
              '<span class="meta">' + badge(ch(s)) + tm(s) + '</span></span></a>' +
            '<div class="row2"><a class="mrow2" href="#">' +
              '<span class="cv">' + img(cover(s)) + coverChip(ch(s)) + '</span>' +
              '<span class="tx"><b>' + esc(s.title) + '</b>' +
              '<span class="who">' + esc(s.author || s.couple || '') + '</span>' +
              '<span class="meta">' + badge(ch(s)) + tm(s) + '</span></span></a></div></div>';
        });
        B = keepB;
        html = '<div class="cmp">' + out + '</div>';
      } else {
        /* C · tạp chí — 1 nêu bật + 7 dòng gọn */
        var f = pick[0], rest = pick.slice(1, 8);
        html = '<div class="mag">' +
          '<a class="feat" href="#">' +
            '<span class="cv">' + img(cover(f)) + coverChip(ch(f)) + '</span>' +
            '<span class="tx"><span class="tag">Vừa cập nhật</span>' +
            '<h3>' + esc(f.title) + '</h3>' +
            '<span class="who">' + esc(f.author || f.couple || '') + '</span>' +
            (f.syn ? '<span class="syn">' + esc(f.syn) + '</span>' : '') +
            '<span class="meta">' + badge(ch(f)) + tm(f) + '</span></span></a>' +
          '<div class="side">' + rest.map(function (n) {
            var src = cover(n);
            return '<a class="mrow2" href="#">' +
              '<span class="cv">' + img(src) + coverChip(ch(n)) + '</span>' +
              '<span class="tx"><b>' + esc(n.title) + '</b>' +
              '<span class="who">' + esc(n.author || n.couple || '') + '</span>' +
              '<span class="meta">' + badge(ch(n)) + tm(n) + '</span></span></a>';
          }).join('') + '</div></div>';
      }

      var box = document.getElementById('newRail');
      box.innerHTML = html;
      var sub = document.getElementById('newSub');
      if (sub) sub.textContent = O === 'c' ? '8 bộ · 1 nêu bật'
        : O === 'cmp' ? 'cùng 1 bộ · 3 kiểu badge' : pick.length + ' bộ vừa lên chương';
      /* index.html đọc cờ này để đo lại iframe */
      document.documentElement.setAttribute('data-ready', '1');
    });
})();
