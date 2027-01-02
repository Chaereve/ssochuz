/* ============================================================================

   ssochuz · TRANG THỂ LOẠI (/the-loai/) — viết lại 09/12/2026 (1.26.2)

   MỘT file, HAI chế độ, cùng một dữ liệu (CZ.lib()):

   · /the-loai/            → MỤC LỤC: mỗi thể loại một ô lớn CHỈ CÓ TÊN +
                             số bộ. Không bìa, không dòng phụ dài: đây là
                             mục lục để chọn, không phải danh sách truyện.
   · /the-loai/<slug>/     → TRANG CỦA MỘT THỂ LOẠI: tiêu đề = tên thể loại,
                             số bộ, rồi lưới bìa truyện GIỐNG trang chủ
                             (CZ.card) + hàng lọc Tình trạng / Năm / sắp xếp.

   VÌ SAO ĐỔI (chủ trang báo 09/12/2026):
   1. “Chưa hoạt động khi nhấn vào” — ô cũ trỏ /?genre=<tên>: bộ lọc CÓ áp
      nhưng người đọc về tới ĐẦU trang chủ, còn lưới nằm tít dưới sau hero,
      mục Mới cập nhật, My Space… nên bấm xong không thấy gì đổi. Nay bấm là
      sang MỘT TRANG riêng: tiêu đề, số bộ, lưới truyện ngay dưới.
   2. “Giao diện không phù hợp và xấu” — trang cũ chép nguyên thẻ ngang
      .pcard của /tac-gia/ (bìa 40×60 của một bộ + “N bộ · mới nhất …”):
      đọc như danh sách TÁC GIẢ, và với 14 thể loại thì thành 14 cái hộp
      giống hệt nhau. Nay mục lục là lưới ô lớn kiểu chỉ mục sách; trang
      thể loại thì dùng lại đúng thẻ truyện của thư viện.

   ĐỊA CHỈ: slug KHÔNG DẤU của tên thể loại (CZ.slugify) — “Lãng mạn” →
   /the-loai/lang-man/. Tên gốc vẫn là thứ hiển thị và là thứ dùng để khớp
   (CZ.fold), nên “học đường” và “Học đường” là một trang. Địa chỉ cũ
   /?genre=<tên> vẫn lọc đúng ở trang chủ (cz-home.js) và vẫn được in trên
   nhãn của thẻ: không có link nào chết.
   Trang này KHÔNG nằm trong sitemap từng thể loại: script sinh sitemap thấy
   thể loại nào thì thêm dòng cho thể loại đó, còn trang mục lục đã có sẵn.
   ========================================================================== */
(function () {
  'use strict';
  var d = document, w = window;
  function esc(s) { return CZ.esc(s); }
  function num(n) { return CZ.num ? CZ.num(n) : String(n); }
  /* slug của thể loại — cùng hàm với /tac-gia/ và /couple/ nên một tên chỉ có
     MỘT địa chỉ, gõ tay hay bấm link đều ra cùng trang */
  function slugOf(name) { return CZ.slugify(name); }
  function genreURL(name) { return '/the-loai/' + slugOf(name) + '/'; }

  /* Phần đường dẫn sau /the-loai/ — '' = mục lục, '<slug>' = trang một thể loại.
     Nhận cả /the-loai/<slug> (thiếu dấu / cuối) để link gõ tay vẫn đúng. */
  function readSlug() {
    var p = String(location.pathname || '');
    var m = /\/the-loai(?:\/|$)([^/]*)/.exec(p);
    var s = m ? String(m[1] || '') : '';
    if (!s) s = String(CZ.qs('g') || '');       /* /the-loai/?g=<slug> — dạng dự phòng */
    try { s = decodeURIComponent(s); } catch (e) {}
    return s.trim().toLowerCase();
  }

  /* [{ k, name, slug, c, rows }] — gom theo khoá KHÔNG DẤU (CZ.fold) đúng cách
     trang chủ gộp ở menu Thể loại: “Học đường” / “học đường” là một. Tên hiển
     thị = dạng viết hoa “đẹp nhất” trong các lần xuất hiện (chú thích cũ giữ
     nguyên lý do: lấy lần gặp đầu thì thứ tự sách trong registry quyết định
     thẻ hiện hoa hay thường). Nhiều bộ xếp trước, rồi theo tên tiếng Việt. */
  function group(lib) {
    var map = {}, order = [];
    (lib || []).forEach(function (n) {
      CZ.genresOf(n).forEach(function (g) {
        var k = CZ.fold(g);
        if (!map[k]) { map[k] = { k: k, name: g, c: 0, rows: [] }; order.push(map[k]); }
        var G = map[k];
        var better = String(g || '').trim();
        if (better && better !== G.name) {
          var score = function (v) {
            var s = 0, parts = v.split(/\s+/);
            if (parts[0] && parts[0][0] === parts[0][0].toUpperCase()) s += 3;
            for (var ci = 0; ci < v.length; ci++) if (v[ci] !== v[ci].toLowerCase()) s += 1;
            return s;
          };
          if (score(better) > score(G.name)) G.name = better;
        }
        G.c++;
        G.rows.push(n);
      });
    });
    order.forEach(function (G) { G.slug = slugOf(G.name); });
    return order.sort(function (a, b) { return (b.c - a.c) || a.name.localeCompare(b.name, 'vi'); });
  }

  /* ô của MỤC LỤC: tên + số bộ. Không bìa, không “mới nhất …” (chủ trang chọn
     kiểu “ô lớn chỉ có tên + số bộ”). Số bộ là .n để CSS in nó to hơn phần chữ
     còn lại — mắt quét được ngay thể loại nào nhiều truyện. */
  /* 11/12/2026 — TÔNG CỦA Ô: 12 tông cố định trong cz.css (--gh-0…--gh-11), gán
     VÒNG theo thứ tự đang xếp. Vì sao không gán theo tên thể loại: bảng tra tên
     → màu phải viết tay và sẽ hết màu khi chủ trang nhập thể loại mới (hôm nay
     23, mai 40); còn `i % 12` thì thể loại thứ 24, 60, 200 vẫn tự có tông, không
     phải sửa CSS. 12 > 4 cột nên hai ô cạnh nhau — và hai ô cùng cột ở hai hàng
     liền nhau — không bao giờ trùng tông. Màu chỉ để NHẬN Ô; nghĩa của thể loại
     luôn nằm ở chữ (WCAG 1.4.1). */
  var HUES = 12;
  function tile(G, i) {
    return '<li class="gh-' + (i % HUES) + '"><a class="gtile" href="' + esc(genreURL(G.name)) + '"' +
      ' title="Xem ' + G.c + ' truyện thể loại ' + esc(G.name) + '">' +
      /* con số đặt TRƯỚC tên trong DOM nhưng CSS đẩy nó ra sau (position
         absolute): trình đọc màn hình đọc “64 bộ Lãng mạn” — đúng thứ tự người
         ta nói; nếu để sau thì nhiều trình đọc bỏ qua span cuối khi đọc link. */
      '<span class="n" aria-hidden="true">' + G.c + '</span>' +
      '<b>' + esc(G.name) + '</b>' +
      '<span class="c">' + G.c + ' bộ</span></a></li>';
  }

  var SORTS = [['new', 'Mới cập nhật'], ['az', 'Tên A → Z'], ['chap', 'Nhiều chương nhất'], ['year', 'Năm mới nhất']];
  function readSort() {
    var s = String(CZ.qs('sort') || '');
    return SORTS.some(function (o) { return o[0] === s; }) ? s : 'new';
  }

  /* 10/12: gỡ ul.gstat (lỗi hiện hai lần) + nút xoá lọc trong khối trống. */
  function dropSan() {
    var us = d.querySelectorAll('#gOneWrap ul.gstat');
    for (var i = 0; i < us.length; i++) us[i].parentNode && us[i].parentNode.removeChild(us[i]);
  }

  /* ---------------------------- MỤC LỤC ---------------------------------- */
  function paintIndex(lib) {
    var box = d.getElementById('genreList'), sub = d.getElementById('gSub');
    setHead('Thể loại', 'Mọi thể loại truyện trên ssochuz library kèm số bộ.');
    if (!box) return;
    var gs = group(lib);
    var total = (lib || []).filter(function (n) { return CZ.genresOf(n).length; }).length;
    if (!gs.length) {
      box.innerHTML = '<li class="gempty">Chưa bộ nào được phân loại. Thể loại được nhập trong trang quản trị — quay lại sau nhé.</li>';
      if (sub) sub.textContent = 'Chưa có thể loại nào được phân loại';
      return;
    }
    box.innerHTML = gs.map(tile).join('');

    if (sub) sub.textContent = gs.length + ' thể loại · ' + total + ' bộ truyện — bấm vào thể loại để xem danh sách';
  }

  /* tiêu đề trang DÙNG CHUNG cho hai lớp (#gTitle + #gSub) — đổi chữ, không đổi
     khối; nhờ vậy mỗi trang chỉ có MỘT <h1> và bố cục tiêu đề chỉ có một chỗ. */
  function setHead(title, sub) {
    var h = d.getElementById('gTitle'), s = d.getElementById('gSub'), c = d.getElementById('gCrumb');
    if (h) h.textContent = title;
    if (s) s.textContent = sub;
    if (c) c.textContent = title;
  }

  /* ------------------------ TRANG MỘT THỂ LOẠI --------------------------- */
  /* `lib` đã lọc theo thể loại; `state` là tình trạng + năm + thứ tự đang chọn.
     Mọi thứ vẽ lại tại chỗ (không tải trang) và ghi lên địa chỉ để tải lại /
     chia sẻ vẫn ra đúng khung đang xem. */
  function paintOne(G, lib) {
    dropSan();                       /* lỗi 1 — xem chú thích ở hàm dropSan */
    var st = { status: [], year: [], sort: readSort() };
    var box = d.getElementById('ppGrid'), pick = d.getElementById('pfPick'),
      stat = d.getElementById('pfStatus'), yearB = d.getElementById('pfYearB'),
      sortV = d.getElementById('pfSortVal'), sortB = d.getElementById('pfSortBody');

    document.title = G.name + ' · Thể loại · ssochuz library';
    var md = d.querySelector('meta[name="description"]');
    if (md) { try { md.setAttribute('content', G.c + ' bộ truyện thể loại ' + G.name + ' trên ssochuz library.'); } catch (e) {} }
    setHead(G.name, G.c + ' bộ truyện · đang tải…');
    var crumb = d.getElementById('crumb');
    if (crumb && crumb.innerHTML.indexOf('ppCrumbName') < 0) {
      crumb.innerHTML = '<a href="/">Trang chủ</a> <span aria-hidden="true">›</span> ' +
        '<a href="/the-loai/">Thể loại</a> <span aria-hidden="true">›</span> ' +
        '<b id="ppCrumbName">' + esc(G.name) + '</b>';
    }

    /* tình trạng: đếm trên CHÍNH các bộ của thể loại này (không đếm toàn thư
       viện) — người đang xem thể loại chỉ quan tâm trong thể loại đó còn bao
       nhiêu bộ mỗi tình trạng. Chỉ hiện tình trạng có ít nhất 1 bộ. */
    var TABS = [
      { k: '', l: 'Tất cả', c: lib.length },
      { k: 'done', l: 'Hoàn thành', c: 0 },
      { k: 'run', l: 'Đang cập nhật', c: 0 },
      { k: 'soon', l: 'Sắp ra mắt', c: 0 }
    ];
    lib.forEach(function (n) {
      var c = n.statusCls || CZ.statusCls(n.status);
      TABS.forEach(function (t) { if (t.k === c) t.c++; });
    });
    var tabs = TABS.filter(function (t) { return t.k === '' || t.c > 0; });
    if (stat) {
      stat.innerHTML = tabs.map(function (t) {
        return '<button type="button" class="opt" role="menuitemcheckbox" aria-checked="false"' +
          ' data-g="status" data-k="' + t.k + '"' + (t.k === '' ? ' data-all="1"' : '') + '>' +
          '<span class="bx" aria-hidden="true"></span>' + esc(t.l) + ' <span class="c">' + t.c + '</span></button>';
      }).join('');
    }
    /* năm: cùng cách — chỉ năm có trong thể loại này */
    var years = {};
    lib.forEach(function (n) { if (n.year) years[n.year] = (years[n.year] || 0) + 1; });
    var yl = Object.keys(years).sort(function (a, b) { return b - a; });
    if (yearB) {
      yearB.innerHTML = yl.length ? yl.map(function (y) {
        return '<button type="button" class="opt" role="menuitemcheckbox" aria-checked="false" data-g="year" data-k="' + esc(y) + '">' +
          '<span class="bx" aria-hidden="true"></span>' + esc(y) + ' <span class="c">' + years[y] + '</span></button>';
      }).join('') : '<p class="fnote">Chưa bộ nào trong thể loại này ghi năm ra mắt.</p>';
    }
    if (sortB) {
      sortB.innerHTML = SORTS.map(function (o) {
        return '<button class="opt" type="button" role="option" aria-selected="false" data-v="' + o[0] + '">' +
          '<span class="tick" aria-hidden="true"></span>' + esc(o[1]) + '</button>';
      }).join('');
    }

    function list() {
      var out = lib.slice();
      if (st.status.length) out = out.filter(function (n) { return st.status.indexOf(n.statusCls || CZ.statusCls(n.status)) >= 0; });
      if (st.year.length) out = out.filter(function (n) { return st.year.indexOf(String(n.year)) >= 0; });
      var so = st.sort;
      out.sort(function (a, b) {
        if (so === 'az') return String(a.title).localeCompare(String(b.title), 'vi');
        if (so === 'chap') return ((b.chapters || 0) - (a.chapters || 0)) || String(a.title).localeCompare(String(b.title), 'vi');
        if (so === 'year') return ((b.year || 0) - (a.year || 0)) || CZ.byRecent(a, b);
        return CZ.byRecent(a, b);
      });
      return out;
    }
    /* hàng chip “đang lọc”: MỖI điều kiện một chip, bỏ được từng cái, cuối hàng
       là “Xoá tất cả” — cùng ngôn ngữ với hàng chip của thư viện ở trang chủ. */
    var picked = [];
    function chips() {
      if (!pick) return;
      pick.innerHTML = !picked.length ? '' :
        '<span class="cl">Đang lọc</span>' + picked.map(function (p, i) {
          return '<span class="fchip">' + esc(p[2]) +
            '<span data-rm="' + i + '" role="button" tabindex="0" title="Bỏ lọc" aria-label="Bỏ lọc ' + esc(p[2]) + '">' +
            CZ.icon('x', 'i-s') + '</span></span>';
        }).join('') + '<button class="lnk" id="pfClr" type="button">Xoá tất cả</button>';
    }
    function render() {
      var rows = list();
      /* nhãn đang chọn trên hai nút lọc (chỉ đổi CHỮ, không đổi số đếm) */
      var setBtn = function (id, n, label) {
        var b = d.getElementById(id);
        if (!b) return;
        b.classList.toggle('on', n > 0);
        var s = b.querySelector('span[data-lab]');
        if (s) s.textContent = n > 0 ? label + ' · ' + n : label;
      };
      setBtn('pfStatusBtn', st.status.length, 'Tình trạng');
      setBtn('pfYearBtn', st.year.length, 'Năm');
      Array.prototype.forEach.call(d.querySelectorAll('#pfStatus .opt'), function (b) {
        var on = (b.dataset.all ? !st.status.length : st.status.indexOf(b.dataset.k) >= 0);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      Array.prototype.forEach.call(d.querySelectorAll('#pfYearB .opt'), function (b) {
        b.setAttribute('aria-checked', st.year.indexOf(b.dataset.k) >= 0 ? 'true' : 'false');
      });
      Array.prototype.forEach.call(d.querySelectorAll('#pfSortBody .opt'), function (b) {
        b.setAttribute('aria-selected', b.dataset.v === st.sort ? 'true' : 'false');
      });
      if (sortV) sortV.textContent = (SORTS.filter(function (o) { return o[0] === st.sort; })[0] || SORTS[0])[1];

      picked = [];
      st.status.forEach(function (k) { picked.push(['status', k, (TABS.filter(function (t) { return t.k === k; })[0] || {}).l || k]); });
      st.year.forEach(function (y) { picked.push(['year', y, 'Năm ' + y]); });
      chips();

      if (box) {
        var cls = box.className.replace(/\s*\bpgrid\b/g, '');
        box.className = cls;
        box.innerHTML = rows.length ? rows.map(function (n) { return CZ.card(n); }).join('')
          : '<div class="empty wide"><div class="big">Chưa có truyện nào khớp bộ lọc này</div>' +
            'Thử bỏ một tiêu chí lọc.<div class="mt"><button class="btn ghost" id="pfClr2" type="button">Xoá tất cả lọc</button></div></div>';
      }
      var subEl = d.getElementById('gSub');
      if (subEl) {
        subEl.textContent = rows.length === lib.length
          ? G.c + ' bộ truyện · ' + yl.length + ' năm ra mắt'
          : rows.length + ' / ' + lib.length + ' bộ trong thể loại này';
      }
      if (pick) {
        Array.prototype.forEach.call(pick.querySelectorAll('[data-rm]'), function (b) {
          var drop = function () {
            var p = picked[+b.dataset.rm];
            if (!p) return;
            st[p[0]] = st[p[0]].filter(function (x) { return x !== p[1]; });
            render();
          };
          b.addEventListener('click', drop);
          b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop(); } });
        });
        var clear = d.getElementById('pfClr');
        if (clear) clear.addEventListener('click', function () { st.status = []; st.year = []; render(); });
      }
    /* nút xoá lọc bị dựng lại mỗi lần lọc ⇒ uỷ quyền trên #ppGrid */
    if (box && !box.__czClr) {
      box.__czClr = true;
      box.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('#pfClr2') : null;
        if (b) { st.status = []; st.year = []; render(); }
      });
    }
      /* địa chỉ phản ánh khung đang xem: tải lại trang là ra đúng thứ tự này */
      try {
        var u = new URL(location.href);
        if (st.sort === 'new') u.searchParams.delete('sort'); else u.searchParams.set('sort', st.sort);
        if (st.status.length) u.searchParams.set('status', st.status.join(',')); else u.searchParams.delete('status');
        if (st.year.length) u.searchParams.set('year', st.year.join(',')); else u.searchParams.delete('year');
        history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
      } catch (e) {}
      if (CZ.reveal) CZ.reveal();
    }

    /* đọc khung đang xem từ địa chỉ (chia sẻ link có ?status=done&sort=az) */
    (function () {
      var s = String(CZ.qs('status') || ''), y = String(CZ.qs('year') || '');
      var okS = {}, okY = {};
      TABS.forEach(function (t) { if (t.k) okS[t.k] = 1; });
      yl.forEach(function (v) { okY[v] = 1; });
      st.status = s ? s.split(',').filter(function (k) { return okS[k]; }) : [];
      st.year = y ? y.split(',').filter(function (k) { return okY[k]; }) : [];
    })();

    /* ---- menu xổ: cùng cơ chế với trang chủ (một menu mở một lúc, Esc đóng) ---- */
    var MENUS = [];
    /* BUNG RA ĐÚNG DƯỚI NÚT + LUÔN KẸP TRONG KHUNG NHÌN (15/12/2026).
       CHÉP NGUYÊN placePop() của trang chủ (cz-home.js) — trang này KHÔNG nạp
       cz-home.js nên thiếu nó là tự hỏng: CSS để .fpop { left: 0 } theo nút, mà
       nút “Sắp xếp” ở mép phải ⇒ menu 232px tràn ra ngoài màn hình (máy ~1120px
       và điện thoại đều bị, cuộn ngang mới thấy hết); trên điện thoại nút “Năm”
       đứng khá sâu vào trong nên menu 320px của nó cũng vượt mép phải. Hơn nữa
       data-w (280/240/240) CHỈ có placePop mới đọc — thiếu nó thì cả ba menu đều
       lấy width:320px mặc định của CSS, to hơn thiết kế ngay cả trên máy to.
       Đặt lại cả khi resize: đang mở mà thu nhỏ cửa sổ là menu trôi ra mép. */
    function placePop(pop, btn) {
      var vw = document.documentElement.clientWidth;
      var w = Math.min(+(pop.dataset.w || 320), vw - 32);
      var r = btn.getBoundingClientRect();
      var l = Math.min(0, r.width - w);
      l = Math.max(l, 16 - r.left);
      if (r.left + l + w > vw - 16) l = vw - 16 - w - r.left;
      pop.style.width = w + 'px';
      pop.style.left = Math.round(l) + 'px';
    }
    window.addEventListener('resize', function () {
      MENUS.forEach(function (x) { if (!x.pop.hidden) placePop(x.pop, x.btn); });
    });
    /* setMenu nhận NÚT (không nhận object) rồi tự tìm mục trong MENUS: so sánh
       danh tính một object literal vừa tạo thì không bao giờ khớp — lỗi từng làm
       bấm “Sắp xếp” không mở được menu nào. */
    function setMenu(btn, open) {
      MENUS.forEach(function (x) {
        var on = open && x.btn === btn;
        if (on) placePop(x.pop, x.btn);
        x.pop.hidden = !on;
        x.btn.setAttribute('aria-expanded', on ? 'true' : 'false');
      });
    }
    function closeAll(focusBack) {
      MENUS.forEach(function (x) { if (!x.pop.hidden) { setMenu(x.btn, false); if (focusBack) x.btn.focus({ preventScroll: true }); } });
    }
    [['pfStatusBtn', 'pfStatusPop'], ['pfYearBtn', 'pfYearPop'], ['pfSort', 'pfSortPop']].forEach(function (p) {
      var btn = d.getElementById(p[0]), pop = d.getElementById(p[1]);
      if (!btn || !pop) return;
      MENUS.push({ btn: btn, pop: pop });
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        setMenu(btn, pop.hidden);
      });
      Array.prototype.forEach.call(pop.querySelectorAll('[data-close]'), function (b) {
        b.addEventListener('click', function () { setMenu(btn, false); btn.focus({ preventScroll: true }); });
      });
    });
    d.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.lbwrap')) closeAll(false);
    });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var had = MENUS.some(function (x) { return !x.pop.hidden; }); closeAll(true); if (had) e.preventDefault(); } });

    /* bấm một dòng trong menu: cập nhật state rồi vẽ lại.
       QUAN TRỌNG: `render()` dựng lại .fpop-b (số đếm đổi theo thể loại) nên mọi
       listener phải gắn TRÊN KHUNG CHỨA (.fpop-b / .fpop-b của sắp xếp), KHÔNG gắn
       lên từng dòng — gắn lên dòng thì ngay sau lần vẽ đầu tiên các dòng cũ bị
       thay và mọi cú bấm sau đó rơi vào khoảng không (đúng lỗi “bấm không ăn”
       mà bản này từng dính). Chọn xong KHÔNG tự đóng menu với tình trạng/năm
       (chọn nhiều trong một lần mở, đúng như trang chủ). */
    if (stat) stat.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opt') : null; if (!b) return;
      if (b.dataset.all) st.status = [];
      else {
        var k = b.dataset.k, i = st.status.indexOf(k);
        if (i < 0) st.status.push(k); else st.status.splice(i, 1);
      }
      render();
    });
    if (yearB) yearB.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opt') : null; if (!b) return;
      var k = b.dataset.k, i = st.year.indexOf(k);
      if (i < 0) st.year.push(k); else st.year.splice(i, 1);
      render();
    });
    if (sortB) sortB.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opt') : null; if (!b) return;
      st.sort = b.dataset.v;
      setMenu(d.getElementById('pfSort'), false);
      render();
    });

    render();
  }

  /* 11/12/2026 — ĐỊA CHỈ THỂ LOẠI KHÔNG TỒN TẠI ⇒ VỀ ĐÚNG /the-loai/.
     Bệnh cũ: bản 1.26.2 có luật `301 /the-loai/ → /the-loai/thu-muc`, và 301 là
     thứ TRÌNH DUYỆT NHỚ VĨNH VIỄN. Luật đã bỏ từ 1.27.0 nhưng máy nào từng mở
     bản cũ thì bấm “Thể loại” trên thanh điều hướng vẫn bị nhảy thẳng sang
     /the-loai/thu-muc/ (ảnh chủ trang gửi 10/12 và 11/12). Bản 1.27.1 đã vẽ mục
     lục ở địa chỉ đó, nhưng vẫn còn: thanh địa chỉ sai, tiêu đề tab “Không tìm
     thấy thể loại”, một băng nhắn lỗi — người đọc tưởng web hỏng.
     Nay: nhận ra slug không khớp thể loại nào ⇒ SỬA LUÔN THANH ĐỊA CHỈ về
     /the-loai/ bằng history.replaceState (thay bản ghi, không thêm vào lịch sử
     nên nút Back vẫn về đúng trang trước), rồi vẽ mục lục bình thường: tiêu đề
     “Thể loại”, không băng nhắn, không noindex. Tải lại trang là ra đúng
     /the-loai/ — chỗ 301 cũ không còn chỗ để xen vào.
     Vì sao replaceState chứ không location.replace: location.replace tải lại
     trang (thêm một vòng mạng, nháy trắng); replaceState đổi địa chỉ tại chỗ và
     chỉ chạy khi trang đã có nội dung đúng để hiện. */
  function goIndex() {
    var lib = [];
    try { lib = CZ.lib() || []; } catch (e) { lib = []; }
    try {
      if (String(location.pathname || '') !== '/the-loai/') {
        history.replaceState(history.state, '', '/the-loai/');
      }
    } catch (e) { /* trình duyệt chặn history (file://, sandbox) — vẫn vẽ mục lục */ }
    show('index');
    paintIndex(lib);
    document.title = 'Thể loại · ssochuz library';
    /* canonical về đúng địa chỉ thật: địa chỉ cũ có thể đã được chia sẻ/index */
    try {
      var c = d.querySelector('link[rel="canonical"]');
      if (c) c.setAttribute('href', 'https://ssochuz.pages.dev/the-loai/');
    } catch (e) {}
  }

  /* hiện đúng MỘT lớp của vỏ chung: mục lục (gIndexWrap) hay một thể loại
     (gOneWrap). Vỏ do build sinh từ tools/the-loai-shell.html nên cả hai lớp
     luôn có mặt trong HTML; ẩn/hiện bằng [hidden] để không có khung trống. */
  function show(which) {
    var ix = d.getElementById('gIndexWrap'), one = d.getElementById('gOneWrap');
    if (ix) ix.hidden = which !== 'index';
    if (one) one.hidden = which !== 'one';
  }

  function init() {
    if (typeof CZ === 'undefined') return;
    var slug = readSlug();
    if (!d.getElementById('ppGrid')) return;
    CZ.mountShell({ active: 'genres' });
    /* KHUNG CHỜ HIỆN NGAY (§1.43): trang một thể loại thì mở lớp #gOneWrap và
       vẽ khung chờ lưới truyện TRƯỚC khi registry về — trước đây phải chờ dữ
       liệu xong mới thoát khỏi khung mục lục bị ẩn. Vỏ HTML đã có sẵn 12 thẻ
       chờ tĩnh; JS chỉ lo phần mở lớp + dự phòng khi vỏ bị sửa mất khung. */
    if (slug) {
      show('one');
      var pg0 = d.getElementById('ppGrid');
      if (pg0 && !pg0.childElementCount && typeof CZ.skel === 'function') pg0.innerHTML = CZ.skel(12);
    }
    /* registry (KV → cache → file tĩnh) về mới có số liệu đúng; lỗi mạng thì giữ
       nguyên danh sách in sẵn (mục lục) hoặc lưới trống kèm lời nhắn (trang thể
       loại) — không bao giờ để khung trắng im lặng. */
    CZ.registry().then(function () {
      var lib = CZ.lib();
      if (!slug) { show('index'); paintIndex(lib); return; }
      var gs = group(lib);
      var G = gs.filter(function (x) { return x.slug === slug || x.k === CZ.fold(slug); })[0];
      show('one');
      if (!G) { goIndex(); return; }
      paintOne(G, G.rows);
    }).catch(function () {
      if (!slug) {
        show('index');
        var emp = d.getElementById('genreList');
        if (emp && !emp.querySelector('.gtile')) {
          emp.innerHTML = '<li class="gempty">Chưa đọc được thư viện — kiểm tra kết nối rồi tải lại trang.</li>';
        }
        var sub0 = d.getElementById('gSub');
        if (sub0) sub0.textContent = 'Chưa đọc được thư viện — kiểm tra kết nối rồi tải lại trang.';
        return;
      }
      show('one');
      setHead(d.getElementById('gTitle') ? d.getElementById('gTitle').textContent : 'Thể loại',
        'Chưa đọc được thư viện — kiểm tra kết nối rồi tải lại trang.');
    });
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init); else init();
})();
