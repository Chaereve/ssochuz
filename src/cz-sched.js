/* ============================================================================
   ssochuz · LỊCH RA CHƯƠNG (khối #sched của trang chủ)
   ----------------------------------------------------------------------------
   Tách khỏi src/cz-home.js ngày 06/12/2026: khối này một mình chiếm ~6 kB sau
   khi rút gọn, đẩy cz-home.js lên 99% trần 35 kB ⇒ không còn chỗ sửa gì khác.
   Chỉ TRANG CHỦ nạp tệp này (index.html, ngay sau cz-home.js).

   Vì sao là IIFE riêng thay vì import: các tệp cz-*.js đều là script cổ điển
   (không phải module) và cz-home.js bị bọc trong IIFE nên không thể lấy hàm ra
   bằng tên. Tệp này gắn đúng BA hàm mà cz-home.js gọi vào CZ, tên giữ nguyên
   như bản cũ để mọi bài kiểm và lời gọi cũ không phải sửa.

   Hợp đồng (đừng đổi nếu không sửa cz-home.js):
     CZ.renderSched(sch|null)        vẽ lại khối lịch; null = dùng dữ liệu đã có
     CZ.refreshScheduleCounts(sch)   đối chiếu số chương thật rồi vẽ lại
     CZ.hasSchedData                 true khi đã có dữ liệu lịch
   ========================================================================== */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = CZ.esc, num = CZ.num;
  function parseDays(s) {
    s = String(s || '').trim();
    if (!s) return [];
    var parts = s.split(/[,/–—]+/).map(function (p) { return p.trim(); }).filter(Boolean);
    var out = [];
    parts.forEach(function (p) {
      if (/^\d+$/.test(p)) out.push('T' + p);
      else {
        var n = p.match(/(\d+)/);
        if (/chủ|\bcn\b/i.test(p)) out.push('CN');
        else if (n) out.push('T' + n[1]);
        else out.push(p);
      }
    });
    return out;
  }
  function schedFind(it) {
    if (it && it.slug) {
      var hit = CZ.findLib(it.slug);
      if (hit) return hit;
    }
    /* Không đoán theo title: các truyện có tên gần giống nhau từng khiến lịch
       hiển thị nhầm bìa/tựa. Dữ liệu mới bắt buộc dùng slug; title chỉ là
       fallback cho dữ liệu cũ và phải khớp tuyệt đối (không prefix match). */
    var want = String(it && it.title || '').trim().toLowerCase();
    if (!want) return null;
    return CZ.lib().find(function (x) {
      return String(x.title || '').trim().toLowerCase() === want;
    }) || null;
  }
  var WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  var WDL = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /* Lịch ra chương (30/10/2026 · phương án 3B đã chốt): MỘT tấm tiêu điểm bên trái
     + danh sách phần còn lại bên phải. Bìa dọc giữ nguyên tỉ lệ 2/3 nên không cắt
     mặt nhân vật; nền tấm tiêu điểm là chính bìa đó phóng to, làm mờ và tối đi.
     Hôm nay không có bộ nào thì lấy bộ gần nhất sắp ra và đổi nhãn cho đúng thứ.
     Mỗi mục vẫn mang lớp .sched (chỉ để đếm, không còn tạo kiểu) nên bài kiểm cũ
     không phải sửa. */
  var scheduleData = null, scheduleCountRefresh = 0;
  function refreshScheduleCounts(sch) {
    if (!CZ.toc || !CZ.forgetToc || !sch || !Array.isArray(sch.items)) return;
    var id = ++scheduleCountRefresh, slugs = [];
    sch.items.forEach(function (it) {
      var n = schedFind(it), slug = n && n.slug;
      if (!slug || n.locked || slugs.indexOf(slug) >= 0) return;
      slugs.push(slug);
    });
    /* Chỉ hỏi các bộ thực sự có trong lịch; chạy theo lô để không bắn hàng chục
       request cùng lúc. /toc đi thẳng mạng (cache:no-store) và được Worker purge
       khi lưu chương, nên đây là số chương đang hiện thật chứ không registry cũ. */
    var batches = [];
    for (var i = 0; i < slugs.length; i += 6) batches.push(slugs.slice(i, i + 6));
    return batches.reduce(function (chain, batch) {
      return chain.then(function () {
        return Promise.all(batch.map(function (slug) {
          CZ.forgetToc(slug);
          return CZ.toc(slug).then(function (toc) {
            var count = toc && Array.isArray(toc.chapters)
              ? (Number.isFinite(Number(toc.total)) ? Number(toc.total) : toc.chapters.length)
              : null;
            if (count != null && count >= 0) CZ.reconcileCount(slug, count);
          }).catch(function () {});
        })).then(function () {
          if (id === scheduleCountRefresh) renderSched(sch);
        });
      });
    }, Promise.resolve()).then(function () {
      if (id === scheduleCountRefresh) renderSched(sch);
    });
  }
  function renderSched(sch) {
    if (sch) scheduleData = sch;
    else if (scheduleData) sch = scheduleData;
    var el = $('#sched');
    if (!el) return;
    /* dòng lịch rác (null trong mảng) từng làm renderSched ném TypeError ngay
       giữa lúc dựng trang chủ ⇒ cả khối thư viện mất theo. Bỏ dòng không phải object. */
    var rowsOnly = function (list) {
      return (Array.isArray(list) ? list : []).filter(function (it) { return !!it && typeof it === 'object'; });
    };
    var items = rowsOnly(sch && sch.items);
    var local = rowsOnly(((CZ._memo.reg || {}).schedule || {}).items);
    var usable = function (list) {
      return list.filter(function (it) { return !!schedFind(it); });
    };
    if (local.length && usable(items).length < usable(local).length) {
      items = local;
      sch = (CZ._memo.reg || {}).schedule || sch;
    }
    if (!items.length) {
      el.innerHTML = '<div class="empty">Chưa có lịch ra chương.</div>';
      return;
    }
    /* tuần bắt đầu từ thứ 2 theo LỊCH VIỆT NAM (CZ.vnNow đã cộng +07:00): máy
       người đọc ở múi giờ khác từng thấy “hôm nay” rơi sang tuần sau/chủ nhật */
    var now = (CZ.vnNow ? CZ.vnNow() : new Date(Date.now() + 7 * 3600e3));
    /* vnNow() cộng +07:00 để lịch Việt Nam nằm trong UTC-fields; dùng riêng
       getUTC* ở đây để không cộng thêm múi giờ địa phương của trình duyệt. */
    var nowDay = now.getUTCDay(), nowDate = now.getUTCDate();
    var monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), nowDate - ((nowDay + 6) % 7)));
    var todayIdx = (nowDay + 6) % 7;
    /* Tuần đang xem bắt đầu từ THỨ 2, nên những thứ đứng TRƯỚC hôm nay trong
       tuần (vd hôm nay Thứ 3 mà xem Thứ 2) thực ra là của TUẦN SAU. Bản trước
       in thẳng monday + i ⇒ dòng cuối danh sách ghi “Thứ 2 · 16/11”, tức một
       ngày đã qua, trong khi đúng phải là 23/11. Lấy lần tới gần nhất. */
    var dayDate = function (i) {
      var d = new Date(monday.getTime() + i * 864e5);
      if (i < todayIdx) d = new Date(d.getTime() + 7 * 864e5);
      return pad2(d.getUTCDate()) + '/' + pad2(d.getUTCMonth() + 1);
    };
    var dated = items.map(function (it) { return { it: it, days: parseDays(it.days) }; });
    var dayIdx = function (x) { return x.days.length ? WD.indexOf(x.days[0]) : -1; };
    var unplaced = dated.filter(function (x) { return dayIdx(x) < 0; });

    /* Vòng 19 · ĐĂNG NHIỀU BỘ TRONG MỘT NGÀY.
       Ca thật: chủ trang muốn 2 bộ cùng ra một hôm. Bản cũ chọn ĐÚNG MỘT tấm
       tiêu điểm rồi tống mọi bộ còn lại xuống “Còn lại trong tuần” — bộ thứ hai
       ra hôm nay bị xếp ngang hàng với bộ ra thứ Sáu, và bộ ra nhiều thứ chỉ
       hiện ở thứ ĐẦU (days[0]) nên thứ kia mất hút.
       Nay:
         · gom MỌI bộ theo từng thứ trong tuần (bộ ra T3+T5 nằm ở cả hai);
         · hôm nay là một NHÓM riêng, hiện đủ số bộ của hôm nay;
         · tấm tiêu điểm lấy bộ đầu của hôm nay, phần còn lại của hôm nay nằm
           ngay dưới nó chứ không trộn xuống cuối tuần;
         · các thứ sau sắp theo NGÀY, kèm số bộ mỗi ngày. */
    var RANK = { T2: 0, T3: 1, T4: 2, T5: 3, T6: 4, T7: 5, CN: 6 };
    var byDay = [[], [], [], [], [], [], []];
    var seen = {};                       /* chống 1 bộ 2 dòng lịch cùng thứ → hiện 2 lần */
    dated.forEach(function (x) {
      var days = x.days.filter(function (d) { return RANK[d] != null; });
      if (!days.length) return;
      var slugKey = String((schedFind(x.it) || {}).slug || x.it.slug || x.it.title || '');
      days.forEach(function (d) {
        var i = RANK[d];
        var k = i + '|' + slugKey;
        if (seen[k]) return;
        seen[k] = 1;
        byDay[i].push(x);
      });
    });
    var todays = byDay[todayIdx];
    var hero = todays[0] || null;        /* chỉ lấy tiêu điểm khi HÔM NAY có bộ */
    var laterDays = [];
    for (var k = 1; k < 7; k++) {
      var di = (todayIdx + k) % 7;
      if (byDay[di].length) laterDays.push({ idx: di, rows: byDay[di] });
    }

    var row = function (x, forDay) {
      var n = schedFind(x.it);
      var im = n && CZ.coverSrc(n);
      var title = (n && n.title) || x.it.title || '';
      /* Vòng 16: ô "Ghi chú" của Lịch ra chương (schedule.items[].detail) do
         Homepage CMS ghi, nhưng bản cũ chỉ dùng khi KHÔNG tìm được bộ ⇒ với dữ
         liệu thật (có slug) ghi chú biến mất. Luôn ghép ghi chú vào dòng phụ. */
      var rowNote = String(x.it.detail || '').trim();
      var stat = n ? (n.canRead ? CZ.countText(n) : CZ.statusLabel(n.statusCls)) : '';
      var meta = rowNote && stat ? stat + ' · ' + rowNote : (rowNote || stat);
      var i = typeof forDay === 'number' ? forDay : dayIdx(x);
      var label = i === todayIdx ? 'Hôm nay' : (i >= 0 ? WDL[i] + ' · ' + dayDate(i) : 'Chưa hẹn');
      return '<a class="w3r sched' + (i === todayIdx ? ' now' : '') + '"' +
        (n ? ' href="' + esc(CZ.storyURL(n.slug)) + '"' : '') + '>' +
        '<span class="w3d">' + esc(i >= 0 ? WD[i] : '—') + '</span>' +
        (im ? '<img src="' + esc(im) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">'
            : '<span class="w3ph"></span>') +
        '<span class="w3t"><b>' + esc(title) + '</b><span>' + esc(label) +
          (meta ? ' · ' + esc(meta) : '') + '</span></span></a>';
    };

    /* Vòng 19b · NHIỀU BỘ CÙNG MỘT NGÀY NẰM NGAY TRONG KHỐI TIÊU ĐIỂM.
       Bản 19a để tấm tiêu điểm 1 bộ rồi nhét bộ thứ hai xuống danh sách ⇒ chủ
       trang nhìn ảnh thấy “vẫn chỉ 1 bộ to”. Nay khi hôm nay có ≥2 bộ, khối
       tiêu điểm giữ nguyên nền bìa mờ + veil nhưng chứa các tấm bìa xếp dọc,
       mỗi tấm là một liên kết riêng (bấm bộ nào sang bộ đó). Hai kiểu trình bày
       (đổi bằng window.__CZ_SCHED_HERO__ = 'b'):
         a) hai thẻ đứng cạnh nhau, mỗi thẻ bìa trái + chữ phải
         b) các hàng xếp dọc, bìa nhỏ bên trái, kẻ tóc ngăn cách (mặc định)
       Chỉ 1 bộ thì giữ nguyên hình thức cũ (một tấm lớn).

       24/11/2026 · Ô LỚN PHẢI ĐỦ SỐ BỘ CỦA NGÀY. Bản trước cắt `slice(0, 2)`:
       hôm nay ra 3 bộ thì khối tiêu điểm chỉ đựng 2, bộ thứ ba bị đẩy xuống cột
       phải dưới nhãn “1 bộ nữa · tổng 3” — chủ trang nhìn khối lớn thấy thiếu
       bộ (ảnh chụp 24/11). Nay khối tiêu điểm nhận TOÀN BỘ bộ của hôm nay;
       cột phải chỉ còn các thứ sau. */
    /* ĐÃ CHỐT kiểu B (xếp dọc, kẻ tóc) — xem ảnh chủ trang chọn ngày 17/11.
       Kiểu A vẫn để lại sau một biến toàn cục để đối chiếu nhanh khi cần, nhưng
       KHÔNG phải bản phát hành: bỏ biến là về B. */
    var heroStyle = (window.__CZ_SCHED_HERO__ === 'a') ? 'a' : 'b';
    el.setAttribute('data-hero-style', heroStyle);
    var heroPairs = todays.slice();
    var heroHTML = '';
    if (heroPairs.length) {
      var kicker = heroPairs.length > 1
        ? 'Hôm nay · ' + todays.length + ' bộ ra chương · ' + esc(WDL[todayIdx]) + ' ' + dayDate(todayIdx)
        : 'Ra hôm nay · ' + dayDate(todayIdx);
      var bgSrc = (function () {
        var n0 = schedFind(heroPairs[0].it);
        return n0 && CZ.coverSrc(n0) || '';
      })();

      if (heroPairs.length === 1) {
        var hn = schedFind(heroPairs[0].it);
        var him = hn && CZ.coverSrc(hn);
        var htitle = (hn && hn.title) || heroPairs[0].it.title || '';
        var hnote = String(heroPairs[0].it.detail || '').trim();
        var hstat = hn ? (hn.canRead ? CZ.countText(hn) : CZ.statusLabel(hn.statusCls)) : '';
        var hmeta = hnote && hstat ? hstat + ' · ' + hnote : (hnote || hstat);
        heroHTML = '<a class="w3feat v3b sched' + (hn ? '' : ' off') + '"' +
          (hn ? ' href="' + esc(CZ.storyURL(hn.slug)) + '"' : '') + '>' +
          (him ? '<img class="w3bg" src="' + esc(him) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' +
            '<span class="w3veil"></span>' +
            '<span class="w3poster"><img src="' + esc(him) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>' : '') +
          '<span class="w3txt"><span class="w3k">' + esc(kicker) + '</span>' +
            '<span class="w3n">' + esc(htitle) + '</span>' +
            (hmeta ? '<span class="w3m">' + esc(hmeta) + '</span>' : '') +
            (hn ? '<span class="w3go">Xem truyện</span>' : '') +
          '</span></a>';
      } else {
        /* Kiểu B: mỗi bộ một HÀNG — bìa trái, tên bộ to, dưới là tình trạng
           (số chương / sắp ra mắt), rồi ghi chú lịch (“Ra chương 3”) tách riêng
           vì đó là thứ chủ trang muốn báo, không phải status của truyện. */
        var cardOf = function (x) {
          var n = schedFind(x.it);
          var im = n && CZ.coverSrc(n);
          var title = (n && n.title) || x.it.title || '';
          var note = String(x.it.detail || '').trim();
          var stat = n ? (n.canRead ? CZ.countText(n) : CZ.statusLabel(n.statusCls)) : '';
          return '<a class="w3p' + (n ? '' : ' off') + '"' +
            (n ? ' href="' + esc(CZ.storyURL(n.slug)) + '"' : '') + '>' +
            '<span class="w3p-cv">' +
              (im ? '<img src="' + esc(im) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">'
                  : '<span class="w3p-ph" aria-hidden="true"></span>') +
            '</span>' +
            '<span class="w3p-tx">' +
              '<span class="w3p-n">' + esc(title) + '</span>' +
              (stat ? '<span class="w3p-st">' + esc(stat) + '</span>' : '') +
              (note ? '<span class="w3p-nt">' + esc(note) + '</span>' : '') +
            '</span>' +
            '<span class="w3p-arrow" aria-hidden="true">›</span>' +
          '</a>';
        };
        heroHTML = '<div class="w3feat w3feat-multi v3b sched" data-n="' + heroPairs.length + '">' +
          (bgSrc ? '<img class="w3bg" src="' + esc(bgSrc) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' +
            '<span class="w3veil"></span>' : '') +
          '<div class="w3m-hd"><span class="w3k">' + kicker + '</span></div>' +
          '<div class="w3pair">' + heroPairs.map(cardOf).join('') + '</div>' +
        '</div>';
      }
    }

    /* Danh sách bên phải. Nguyên tắc: chỉ tách NHÓM RIÊNG cho ngày có từ 2 bộ
       trở lên (ca “đăng 2 bộ trong một ngày” cần được nhìn thấy); những ngày chỉ
       có 1 bộ gom vào MỘT danh sách phẳng sắp theo tuần, mỗi dòng tự ghi thứ +
       ngày ở nhãn trái. Bản trước tách mỗi ngày một đầu mục nên lịch bình
       thường (6 ngày × 1 bộ) thành 6 tiêu đề cho 6 dòng — rối mà không thêm
       thông tin gì. */
    var listHTML = '';
    if (!todays.length) {
      listHTML += '<div class="w3lh w3lh-first"><span>Hôm nay · ' + esc(WDL[todayIdx]) + '</span><em>không có bộ</em></div>';
    }
    var multiGroups = laterDays.filter(function (g) { return g.rows.length > 1; });
    var singleRows = [];
    laterDays.forEach(function (g) {
      if (g.rows.length > 1) return;
      g.rows.forEach(function (x) { singleRows.push({ x: x, idx: g.idx }); });
    });
    multiGroups.forEach(function (g) {
      listHTML += '<div class="w3lh"><span>' + esc(WDL[g.idx]) + ' · ' + dayDate(g.idx) + '</span><em>' +
        g.rows.length + ' bộ</em></div>' +
        g.rows.map(function (x) { return row(x, g.idx); }).join('');
    });
    if (singleRows.length) {
      listHTML += '<div class="w3lh' + (listHTML ? '' : ' w3lh-first') + '"><span>Các ngày còn lại trong tuần</span><em>' +
        singleRows.length + ' bộ</em></div>' +
        singleRows.map(function (o) { return row(o.x, o.idx); }).join('');
    }
    if (!listHTML) listHTML = '<p class="w3none">Tuần này chưa có bộ nào khác.</p>';

    el.innerHTML = '<div class="w3grid">' +
      (heroHTML || '') +
      '<div class="w3list">' + listHTML + '</div></div>' +
      (unplaced.length
        ? '<div class="w3unplaced">Chưa hẹn ngày: ' +
          unplaced.map(function (x) {
            var n = schedFind(x.it);
            return esc((n && n.title) || x.it.title || '');
          }).join(' · ') + '</div>'
        : '');

    /* Ghi chú “lịch có thể thay đổi” không nằm trong lưới: nó là câu dẫn ngay
       dưới đầu mục (xem #lichNote trong index.html). */
    var note = $('#lichNote');
    if (note) {
      if (sch && sch.note) { note.textContent = sch.note; note.hidden = false; }
      else { note.textContent = ''; note.hidden = true; }
    }
    var todayLabel = $('#lichToday');
    if (todayLabel) todayLabel.textContent = WDL[todayIdx] + ', ' + dayDate(todayIdx);
  }
  /* gắn ra CZ — cz-home.js gọi qua đây (xem hợp đồng ở đầu tệp) */
  CZ.renderSched = renderSched;
  CZ.refreshScheduleCounts = refreshScheduleCounts;
  Object.defineProperty(CZ, 'hasSchedData', {
    configurable: true,
    get: function () { return !!scheduleData; }
  });
})();
