/* ============================================================================
   ssochuz · TRANG TÁC GIẢ (/tac-gia/) + TRANG COUPLE (/couple/)
   ----------------------------------------------------------------------------
   Hai shell tĩnh dùng chung file này (gọi CZPeople.init('author' | 'couple')).
   Dữ liệu lấy từ CZ.registry() ĐÃ fetch sẵn — không thêm API mới.
   · /tac-gia/?q=Snow%20Leopard (hoặc slug snow-leopard, hoặc #snow-leopard)
     → tên, số truyện, trạng thái + lưới truyện giống thư viện
   · /tac-gia/ (không slug) → danh sách mọi tác giả kèm số truyện
   · /tac-gia/?sort=most|new (hoặc không có = A–Z) → đổi thứ tự danh sách
   ========================================================================== */
(function () {
  'use strict';
  var KIND = 'author';   /* 'author' | 'couple' */
  function esc(s) { return CZ.esc(s); }
  function field(n) { return KIND === 'author' ? (n.author || '') : (n.couple || ''); }
  function fields(n) {
    if (!n) return [];
    if (KIND === 'author') {
      var a = String(n.author || '').trim();
      return a ? [a] : [];
    }
    if (CZ.couplesOf) return CZ.couplesOf(n);
    var c = String(n.couple || '').trim();
    return c ? [c] : [];
  }
  function kindLabel() { return KIND === 'author' ? 'Tác giả' : 'Couple'; }
  function kindPath() { return KIND === 'author' ? '/tac-gia/' : '/couple/'; }
  function az(a, b) { return String(a).localeCompare(String(b), 'vi'); }
  /* slug đọc từ ?q= (tên hoặc slug), ?slug=, hoặc #hash */
  function readQ() {
    var q = CZ.qs('q') || CZ.qs('slug') || '';
    if (!q && location.hash) {
      try { q = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { q = ''; }
    }
    return String(q || '').trim();
  }
  /* ---- SẮP XẾP (§1.42) ------------------------------------------------------
     Danh sách 40 tác giả từng chỉ có một thứ tự A–Z cố định, trong khi 26/40 người
     chỉ có đúng 1 bộ — tức “ai viết nhiều” và “ai đang hoạt động” đều không nhìn
     thấy được. Ba thứ tự dưới đây phủ đúng ba câu hỏi đó.
     URL là nguồn sự thật (?sort=), KHÔNG ghi localStorage: link chia sẻ mở ra đúng
     thứ tự người gửi đang xem, và không đẻ thêm một khoá lưu trữ phải di cư sau này.
     Nhãn ngắn cho vừa nút .seg; nghĩa đầy đủ nằm ở title= trong shell. */
  var SORTS = ['az', 'most', 'new'];
  var SUB_ALL = '';      /* dòng đếm của cả danh sách, bindFilter() dùng lại */
  function readSort() {
    var s = String(CZ.qs('sort') || '').trim();
    return SORTS.indexOf(s) >= 0 ? s : 'az';
  }
  function writeSort(v) {
    try {
      var u = new URL(location.href);
      if (v === 'az') u.searchParams.delete('sort'); else u.searchParams.set('sort', v);
      /* giữ nguyên ?q= và #hash: đổi thứ tự không được xoá mất ngữ cảnh đang có */
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) {}
  }
  function allNames(lib) {
    var seen = {}, out = [];
    lib.forEach(function (n) {
      fields(n).forEach(function (v) {
        if (v && !seen[v]) { seen[v] = 1; out.push(v); }
      });
    });
    return out.sort(az);
  }
  /* so khớp "không còn dấu phân cách": waifah_x_tonkhaw = waifah-x-tonkhaw */
  function compact(s) { return CZ.slugify(s).replace(/-/g, ''); }
  /* Tên ứng với ?q= (tên nguyên bản · slug · dạng bỏ hết dấu phân cách).
     10/12/2026 — link cũ/ngoài site còn dùng ?q=<ghép cả nhóm couple của một
     bộ>, vd “waifah-x-tonkhaw-yoghurt-x-pang” (đúng ảnh chủ trang báo). Trang
     KHÔNG được gộp hai couple làm một tiêu đề: couple là đơn vị để LỌC, mỗi
     couple một trang riêng. Nên q ghép như vậy được quy về MỘT couple trong
     nhóm — couple có nhiều bộ nhất (hoà thì theo tên) — và đưa về đúng địa chỉ
     của nó; không khớp nổi couple nào thì trả '' để trang hiện danh sách. */
  function findName(lib, q) {
    var names = allNames(lib), ql = q.toLowerCase(), qs = CZ.slugify(q), qc = compact(q);
    var hit = names.filter(function (x) { return x.toLowerCase() === ql; })[0]
      || names.filter(function (x) { return CZ.slugify(x) === qs; })[0]
      || names.filter(function (x) { return compact(x) === qc; })[0];
    if (hit) return hit;
    var best = '', bestN = -1;
    lib.forEach(function (n) {
      var cs = fields(n), joined = compact(cs.join(' '));
      if (cs.length < 2 || joined !== qc) return;
      /* q là slug ghép của cả nhóm — ưu tiên couple xuất hiện ở nhiều bộ nhất
         (Yoghurt x Pang có 2 bộ, Waifah x Tonkhaw có 1 ⇒ vào Yoghurt x Pang) */
      cs.forEach(function (c) {
        var cnt = lib.filter(function (m) { return fields(m).indexOf(c) >= 0; }).length;
        if (cnt > bestN) { bestN = cnt; best = c; }
      });
    });
    return best;
  }
  function personURL(name) { return kindPath() + '?q=' + encodeURIComponent(CZ.slugify(name)); }
  /* "3 truyện · 2 hoàn thành · 1 đang cập nhật" */
  function statusLine(rows) {
    var c = { done: 0, run: 0, soon: 0, other: 0 };
    rows.forEach(function (n) {
      if (c[n.statusCls] == null) c.other++;
      else c[n.statusCls]++;
    });
    var bits = [rows.length + ' truyện'];
    ['done', 'run', 'soon'].forEach(function (k) {
      if (c[k]) bits.push(c[k] + ' ' + CZ.statusLabel(k).toLowerCase());
    });
    if (c.other) bits.push(c.other + ' khác');
    return bits.join(' · ');
  }
  /* dòng con của thẻ — MỘT dòng, cắt bằng ellipsis (nguyên văn nằm ở title= của thẻ):
     nhiều bộ → “N truyện · tên bộ mới nhất”; một bộ → “tên bộ · trạng thái”.
     01/12/2026: chủ trang chọn phương án “Thẻ có khung” sau khi xem bốn cách vẽ
     thử bốn cách vẽ — mockup đã xoá sau khi chọn). Bản cũ ở đây là hàng chip đếm (`.n` + `.sp` +
     chấm `.d`), tên truyện một bộ thì bọc trong ngoặc kép — nhiều màu, nhiều kích
     thước, thêm 1–3 bìa chồng lấn nên 40 thẻ trông rối. Nay chỉ chữ mờ một dòng:
     tên bộ là chữ trần trong .pmeta (cả dòng cắt ellipsis), chỉ .n/.sep/.st cần lớp. */
  function metaHTML(rows) {
    var latest = rows[0] || {}, t = String(latest.title || '');
    if (rows.length === 1) {
      var k = (latest.statusCls === 'done' || latest.statusCls === 'run' || latest.statusCls === 'soon') ? latest.statusCls : '';
      var st = String(latest.status || (k ? CZ.statusLabel(k) : ''));
      return esc(t) + (st ? '<span class="sep">·</span><span class="st">' + esc(st) + '</span>' : '');
    }
    return '<span class="n">' + rows.length + ' truyện</span><span class="sep">·</span>' + esc(t);
  }
  function setHead(title, desc) {
    try { document.title = title + ' · ssochuz library'; } catch (e) {}
    var md = document.querySelector('meta[name="description"]');
    if (md) { try { md.setAttribute('content', desc); } catch (e) {} }
  }
  /* ô lọc tên (chỉ ở trang danh sách): gõ có/không dấu đều khớp nhờ slugify */
  function bindFilter(total, missQ) {
    var w = document.querySelector('#ppQWrap'), q = document.querySelector('#ppQ');
    if (!w || !q) return;
    w.removeAttribute('hidden');
    /* ?q= lạ thì ô lọc hiện ĐÚNG chuỗi chưa khớp. Trước đây ô để trống trong khi
       trang báo “Không tìm thấy “xyz””, thành ra không biết xyz là gì để sửa. */
    q.value = missQ || '';
    var clr = document.querySelector('#ppQClr');
    function syncClr() { if (clr) clr.classList.toggle('hide', !q.value); }
    syncClr();
    if (clr) clr.onclick = function () { q.value = ''; syncClr(); if (q.oninput) q.oninput(); q.focus(); };
    q.oninput = function () {
      var needle = CZ.slugify(q.value), shown = 0;
      Array.prototype.forEach.call(document.querySelectorAll('#ppGrid .pcard'), function (c) {
        var hit = !needle || (c.getAttribute('data-name') || '').indexOf(needle) !== -1;
        c.style.display = hit ? '' : 'none';
        if (hit) shown++;
      });
      /* tiêu đề nhóm: ẩn khi cả nhóm bị lọc hết, kẻo trơ mỗi nhãn “Từ 3 truyện trở
         lên” phía trên một khoảng trống */
      Array.prototype.forEach.call(document.querySelectorAll('#ppGrid .plead'), function (h) {
        var el = h.nextElementSibling, n = 0;
        while (el && !el.classList.contains('plead')) {
          if (el.classList.contains('pcard') && el.style.display !== 'none') n++;
          el = el.nextElementSibling;
        }
        h.style.display = n ? '' : 'none';
      });
      var em = document.querySelector('#ppEmpty');
      if (!em) {
        /* `.empty wide` chứ không phải style="grid-column:1/-1": lớp .wide sinh ra đúng
           cho việc đó (chú thích của nó trong cz.css ghi “hai biến thể từng viết bằng
           style="" inline trong JS”), mọi nơi khác trong src/*.js đều dùng lớp, và đây
           là chỗ DUY NHẤT còn sót — style nội tuyến thì token không với tới được. */
        em = document.createElement('div');
        em.className = 'empty wide'; em.id = 'ppEmpty';
        document.querySelector('#ppGrid').appendChild(em);
      }
      em.style.display = shown ? 'none' : '';
      em.textContent = 'Không có ' + kindLabel().toLowerCase() + ' nào khớp “' + q.value.trim() + '”.';
      /* Đang lọc thì THÔI nhắc “không tìm thấy ?q=…”. Hai dòng đó nói ngược nhau —
         một bên “hiện tất cả tác giả”, một bên “thấy 0” — và từng hiện ra cùng lúc
         (đo bằng jsdom: /tac-gia/?q=<lạ> rồi gõ tiếp thì lưới chứa cả hai). */
      var miss = document.querySelector('#ppMiss');
      if (miss) miss.style.display = needle ? 'none' : '';
      document.querySelector('#ppSub').textContent = needle
        ? ('Tìm thấy ' + shown + ' / ' + total + ' ' + kindLabel().toLowerCase())
        : SUB_ALL;
      syncClr();
    };
    /* KHÔNG tự chạy oninput() khi missQ có giá trị: chuỗi đó vốn không khớp ai, lọc
       theo nó sẽ giấu cả 40 thẻ trong khi trang đang hứa “hiện tất cả”. */
  }
  /* nhóm nút sắp xếp: .on + aria-pressed cho trạng thái, bấm thì ghi ?sort= lên URL
     rồi vẽ lại (renderAll đọc thứ tự từ URL nên chỉ có một nguồn sự thật) */
  function bindSort() {
    var box = document.querySelector('#ppSort');
    if (!box) return;
    box.removeAttribute('hidden');
    var cur = readSort();
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      var on = b.getAttribute('data-v') === cur;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.onclick = function () {
        var v = b.getAttribute('data-v');
        if (v === readSort()) return;
        writeSort(v);
        /* giữ nguyên chuỗi đang lọc: đổi THỨ TỰ không phải đổi NỘI DUNG đang tìm */
        var q = document.querySelector('#ppQ'), gi = q ? q.value : '';
        paint();
        if (q && gi && q.oninput) { q.value = gi; q.oninput(); }
      };
    });
  }
  function renderOne(name) {
    /* trang một người thì cả ô lọc lẫn nút sắp xếp đều vô nghĩa (danh sách dưới này
       là truyện, không phải người) — ẩn cả hai, để dành chỗ cho dòng trạng thái */
    var w = document.querySelector('#ppQWrap'), s = document.querySelector('#ppSort');
    if (w) w.setAttribute('hidden', '');
    if (s) s.setAttribute('hidden', '');
    /* lưới dưới là TRUYỆN nên cần nhãn riêng: thẻ truyện dùng <h3>, mà trang chỉ có
       <h1> là tên người ⇒ bậc tiêu đề nhảy h1 → h3 (axe heading-order) và vùng lưới
       không có tên. Chữ "Truyện" thôi, không nhắc lại tên người vì h1 ngay bên trên. */
    var h2 = document.querySelector('#ppListTitle');
    if (h2) h2.removeAttribute('hidden');
    var g1 = document.querySelector('#ppGrid');
    if (g1) g1.classList.remove('pgrid');
    var lib = CZ.lib().filter(function (n) { return fields(n).indexOf(name) >= 0 || field(n) === name; });
    lib.sort(function (a, b) { return String(b.updated || '').localeCompare(String(a.updated || '')); });
    document.querySelector('#crumb').innerHTML = '<a href="/">Trang chủ</a> <span>›</span> ' +
      '<a href="/#thu-vien">Thư viện</a> <span>›</span> ' +
      '<a href="' + kindPath() + '">Tất cả ' + kindLabel().toLowerCase() + '</a> <span>›</span> <b>' + esc(name) + '</b>';
    document.querySelector('#ppTitle').textContent = name;
    document.querySelector('#ppSub').textContent = statusLine(lib);
    document.querySelector('#ppGrid').innerHTML = lib.length
      ? lib.map(function (n) { return CZ.card(n, { view: 'grid' }); }).join('')
      /* `.empty wide` chứ không phải `.empty`: lưới đang auto-fill nên ô trống
         không span sẽ nằm MỘT CÔNG 154px bên trái, co lại như hộp lỗi — `.wide`
         (grid-column: 1/-1) trải hết hàng như mọi trạng thái trống trong lưới. */
      : '<div class="empty wide">Chưa có truyện nào.</div>';
    setHead(name + ' · ' + kindLabel(), statusLine(lib) + ' của ' + name + ' trên ssochuz library.');
    if (CZ.reveal) CZ.reveal();
  }
  function renderAll(missQ) {
    var lib = CZ.lib(), names = allNames(lib);
    var g0 = document.querySelector('#ppGrid');
    if (g0) g0.classList.add('pgrid');
    /* chế độ danh sách: h1 "Tất cả …" đã là nhãn của lưới, và tên người trong lưới là
       <b> chứ không phải heading nên không cần <h2> — ẩn lại (đường hashchange có thể
       đi từ chế độ một người sang đây mà không nạp lại trang). */
    var h2 = document.querySelector('#ppListTitle');
    if (h2) h2.setAttribute('hidden', '');
    var by = {};
    lib.forEach(function (n) {
      fields(n).forEach(function (v) {
        if (v) (by[v] = by[v] || []).push(n);
      });
    });
    /* mỗi người một mục: các bộ đã xếp mới nhất trước (bìa + dòng con lấy bộ
       đầu; mốc “mới hoạt động” cũng lấy từ đó) */
    var ents = names.map(function (name) {
      var rows = (by[name] || []).sort(function (a, b) {
        return String(b.updated || '').localeCompare(String(a.updated || ''));
      });
      return { name: name, rows: rows, latest: rows.length ? String(rows[0].updated || '') : '' };
    });
    var sort = readSort();
    if (sort === 'most') {
      ents.sort(function (a, b) { return b.rows.length - a.rows.length || az(a.name, b.name); });
    } else if (sort === 'new') {
      ents.sort(function (a, b) {
        return String(b.latest).localeCompare(String(a.latest)) || az(a.name, b.name);
      });
    } /* 'az': allNames() đã xếp A–Z bằng localeCompare 'vi' */
    /* Dòng đếm nêu cả hai vế: bao nhiêu người và bao nhiêu bộ có gắn nhãn đó. Vế sau
       không lấy lib.length vì couple chỉ phủ một phần thư viện. */
    var soBo = lib.filter(function (n) { return fields(n).length > 0; }).length;
    SUB_ALL = names.length + ' ' + kindLabel().toLowerCase() + ' · ' + soBo + ' truyện';
    document.querySelector('#crumb').innerHTML = '<a href="/">Trang chủ</a> <span>›</span> ' +
      '<a href="/#thu-vien">Thư viện</a> <span>›</span> <b>Tất cả ' + kindLabel().toLowerCase() + '</b>';
    document.querySelector('#ppTitle').textContent = 'Tất cả ' + kindLabel().toLowerCase();
    document.querySelector('#ppSub').textContent = SUB_ALL;
    /* Nhóm khi sắp xếp “nhiều truyện”: danh sách phẳng 40 thẻ trông giống hệt nhau
       nên không thấy ai viết nhiều. Ngưỡng lấy THEO DỮ LIỆU chứ không theo KIND:
       couple nhiều nhất 2 bộ nên điều kiện tự tắt và /couple/ vẫn là danh sách phẳng,
       không cần rẽ nhánh. */
    var NGUONG = 3, nhieu = [], it = [];
    ents.forEach(function (e) { (e.rows.length >= NGUONG ? nhieu : it).push(e); });
    var groups = (sort === 'most' && nhieu.length && it.length)
      ? [[nhieu, 'Từ ' + NGUONG + ' truyện trở lên'], [it, 'Dưới ' + NGUONG + ' truyện']]
      : [[ents, '']];
    /* <h2> chứ không phải <div> — xem chú thích `.plead` trong cz.css: để <div> thì hai
       nhóm chỉ là hai nhãn bằng mắt, đọc màn hình không nhảy được giữa chúng theo đề mục. */
    function leadHTML(label, n) {
      return '<h2 class="plead"><b>' + esc(label) + '</b><span class="c">' + n + ' ' +
        esc(kindLabel().toLowerCase()) + '</span><i aria-hidden="true"></i></h2>';
    }
    function cardHTML(e) {
      var rows = e.rows, name = e.name, latest = rows[0] || {}, im = latest.thumb || latest.slide || '';
      /* MỘT bìa 40×60 của bộ MỚI NHẤT. Bản cũ xếp tối đa 3 bìa chồng lấn −22px:
         ô bìa lúc 44px lúc 88px nên cột chữ của các thẻ không thẳng hàng, mà tên
         bộ mới nhất đã nằm ở dòng con rồi — số bộ thì có ở title= (statusLine). */
      var thumb = im
        ? '<img src="' + esc(im) + '"' + CZ.coverFB(latest, im) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">'
        : '<span class="pnoimg" aria-hidden="true"></span>';
      var full = statusLine(rows) + (latest.title ? ' · mới nhất: ' + latest.title : '');
      return '<a class="pcard" href="' + personURL(name) + '" data-name="' + esc(CZ.slugify(name)) +
        '" title="' + esc(full) + '">' +
        '<span class="pth">' + thumb + '</span>' +
        '<span class="pbody"><b>' + esc(name) + '</b>' +
        '<span class="pmeta">' + metaHTML(rows) + '</span></span></a>';
    }
    document.querySelector('#ppGrid').innerHTML =
      (missQ ? '<div class="empty wide" id="ppMiss">Không tìm thấy “' + esc(missQ) + '” — hiện tất cả ' + kindLabel().toLowerCase() + '.</div>' : '') +
      groups.map(function (g) {
        return (g[1] ? leadHTML(g[1], g[0].length) : '') + g[0].map(cardHTML).join('');
      }).join('');
    bindFilter(names.length, missQ);
    bindSort();
    setHead('Tất cả ' + kindLabel().toLowerCase(), 'Danh sách ' + kindLabel().toLowerCase() + ' trên ssochuz library.');
    if (CZ.reveal) CZ.reveal();
  }
  /* Registry về mà thư viện vẫn TRẮNG: đừng báo lỗi ngay, cũng đừng để trang đứng
     ở “Đang tải…”. Máy từng dính lỗi còn giữ bản {lib: []} ở ba chỗ (localStorage,
     cờ cấm Worker 10 phút, cache của service worker) nên đọc lại suông vẫn ra
     trắng — phải DỌN cả ba rồi đọc lại. Tự làm đúng 1 lần; vẫn trắng mới báo lỗi,
     và báo kèm nút “Thử lại” chạy thật. */
  var healed = false;
  function reloadData() {
    var sub = document.querySelector('#ppSub');
    if (sub) sub.textContent = 'Đang đọc lại dữ liệu…';
    var grid = document.querySelector('#ppGrid');
    if (grid) grid.innerHTML = '';
    var go = CZ.purgeRegistry ? CZ.purgeRegistry() : Promise.resolve();
    return go.then(function () { return CZ.registry(true); }, function () { return CZ.registry(true); })
      .then(paint, paint);
  }
  function paintFail() {
    if (!healed) { healed = true; return reloadData(); }
    var sub = document.querySelector('#ppSub');
    if (sub) sub.textContent = 'Chưa đọc được thư viện (nguồn dữ liệu: ' + (window.CZ_SRC || 'không rõ') + ').';
    var grid = document.querySelector('#ppGrid');
    if (grid) grid.innerHTML = '<div class="empty wide">' +
      'Chưa tải được dữ liệu — kiểm tra kết nối rồi bấm Thử lại.' +
      '<div style="margin-top:14px"><button class="btn pri" id="ppRetry" type="button">Thử lại</button></div></div>';
    var b = document.querySelector('#ppRetry');
    if (b) b.onclick = function () { b.disabled = true; return reloadData(); };
  }
  function paint() {
    var lib = CZ.lib(), q = readQ();
    if (!lib.length) { paintFail(); return; }
    healed = false;
    if (!q) { renderAll(''); return; }
    var name = findName(lib, q);
    if (name) {
      /* ?q= ghép nhiều couple (link cũ) ⇒ đổi địa chỉ về ĐÚNG couple đang mở:
         thanh địa chỉ không được khoe một trang “hai couple” không tồn tại, và
         chia sẻ lại link là chia sẻ đúng trang lọc của couple đó. */
      if (CZ.slugify(q) !== CZ.slugify(name)) {
        try { history.replaceState(null, '', personURL(name) + location.hash); } catch (e) {}
      }
      renderOne(name);
    } else renderAll(q);
  }
  function init(kind) {
    KIND = kind === 'couple' ? 'couple' : 'author';
    CZ.mountShell({ active: KIND === 'couple' ? 'couples' : 'authors' });
    /* Gợi ý phím tắt <kbd id="ppQKbd"> để tĩnh là “⌘K” trong shell và KHÔNG tự đổi
       ở đây: mountShell() của cz-app.js đã quét MỌI <kbd> có chữ ⌘K / Ctrl K / Ctrl+K
       và ghi lại theo MODK của nền tảng — cùng một luật đang nuôi nhãn ⌘K của ô tìm
       kiếm trên đầu trang. Tự đoán lại ở file này (regex riêng, chỉ đọc userAgent trong
       khi cz-app đọc navigator.platform trước) là đẻ ra nguồn sự thật thứ HAI: hai nơi
       có thể lệch nhau, và lệch thì trang hứa một phím tắt khác với phím tắt thật. */
    /* ⌘K/Ctrl K và “/” vốn mở ô tìm kiếm TOÀN SITE (cz-app.js gắn listener bubble
       trên document). Ngay trên trang lọc này thì ô đó trùng chức năng với #ppQ, nên
       phím tắt trỏ thẳng vào ô lọc của trang: bắt ở pha CAPTURE trên window để chạy
       trước, rồi stopPropagation() cho listener của cz-app không chạy nữa. Nút tìm
       kiếm trên đầu trang vẫn bấm được như thường. */
    window.addEventListener('keydown', function (e) {
      var q = document.querySelector('#ppQ');
      if (!q || (q.closest && q.closest('[hidden]'))) return;
      var t = e.target, isForm = !!(t && /^(INPUT|TEXTAREA|SELECT)$/.test(String(t.tagName || '')));
      var k = String(e.key || '').toLowerCase();
      if (!((e.ctrlKey || e.metaKey) && k === 'k') && !(k === '/' && !isForm)) return;
      e.preventDefault(); e.stopPropagation();
      q.focus();
      try { q.select(); } catch (ex) {}
    }, true);
    /* KHUNG CHỜ (§1.39) — một chỗ này chữa cả HAI trang (Tác giả và Couple) vì cả
       hai đều do CZPeople.init() vẽ vào #ppGrid. Đo bằng jsdom với fetch trễ 1,2s:
       <main> của hai trang chỉ còn 35–37 ký tự chữ, tức mảng trắng đúng chỗ đáng lẽ
       là lưới thẻ người. `.psk` là biến thể NẰM NGANG (bìa trái + hai dòng)
       vì .pcard thật xếp hàng ngang chứ không dựng đứng như thẻ truyện. */
    var g = document.querySelector('#ppGrid');
    if (g) {
      /* data-kind: từ §1.42 CSS không còn đổi --skw theo nó nữa (khung chờ của cả
         hai trang đều dành 44px = một bìa, đúng trường hợp phổ biến đã đo: 26/40 tác
         giả và 24/26 couple chỉ có 1 bộ). Thuộc tính vẫn gắn để làm móc soát lỗi và
         để tests/t_skeleton.js biết lưới này do trang người vẽ. */
      g.setAttribute('data-kind', KIND);
      /* KHUNG CHỜ THEO HÌNH DẢI SẮP HIỆN: không ?q= thì đây là danh sách người
         (thẻ ngang) ⇒ 12 hàng .psk như cũ; có ?q= thì trang một người sẽ vẽ lưới
         BÌA truyện nên khung chờ cũng phải là bìa (CZ.skel(12) dựng đứng) — khung
         chờ 12 hàng nằm ngang rồi bung thành lưới bìa là cả lưới nhảy chỗ và lúc
         chờ trông như trang danh sách bị lỗi (audit giao diện 15/12/2026). t_skeleton 6a chỉ
         khoá nhánh KHÔNG có ?q=. */
      if (!g.childElementCount) g.innerHTML = readQ() ? CZ.skel(12) : CZ.skel(12, 'psk');
    }
    /* registry (KV → cache → file tĩnh) về mới có dữ liệu để vẽ */
    CZ.registry().then(function () { paint(); }).catch(function () { paint(); });
    /* đổi hash tay thì vẽ lại (link ?q= thường tải lại trang nên không cần popstate) */
    window.addEventListener('hashchange', paint);
  }
  window.CZPeople = { init: init };
})();
