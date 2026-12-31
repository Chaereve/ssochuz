/* ============================================================================
   ssochuz · TRANG CHỦ (bố cục hero landing)
   ----------------------------------------------------------------------------
   Thứ tự trang: hero → dải số liệu → My Space (đang đọc dở / tủ truyện) →
   Mới cập nhật → Thư viện → Bình chọn nhiều nhất → Lịch ra chương.
   Mỗi mục là MỘT KHỐI RIÊNG (không gom vào tab “Khám phá” như trước) nên cuộn
   là thấy hết, bấm menu là nhảy đúng khối, và mỗi khối tự đứng một mình.
   Số liệu đọc/bình chọn lấy từ Worker (KV); không đọc được thì KHÔNG hiện số nào.
   ========================================================================== */
(function () {
  'use strict';
  if (location.hash === '#ban-doc') { location.replace('/my-space'); return; }
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = CZ.esc, ic = CZ.icon, num = CZ.num;
  /* Swipe/trackpad vẫn cuộn tự nhiên; trên desktop có thể kéo trực tiếp rail
     bằng chuột. Không dùng nút phủ ảnh hay thanh cuộn riêng gây rối. */
  function bindRailScroll(rail) {
    if (!rail || rail.dataset.railBound) return;
    rail.dataset.railBound = '1';
    var drag = null, suppressClick = false;
    rail.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, scroll: rail.scrollLeft, moved: false };
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 5) return;
      drag.moved = true;
      rail.classList.add('is-dragging');
      rail.scrollLeft = drag.scroll - dx;
      e.preventDefault();
    }, { passive: false });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      if (drag.moved) {
        suppressClick = true;
        window.setTimeout(function () { suppressClick = false; }, 0);
      }
      drag = null;
      rail.classList.remove('is-dragging');
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    rail.addEventListener('click', function (e) {
      if (!suppressClick) return;
      e.preventDefault(); e.stopPropagation();
    }, true);
    /* Bỏ native image drag: nếu không, Chromium chiếm pointer sau 1 frame và
       người dùng chỉ kéo được ảnh, không kéo được dải thẻ. */
    rail.addEventListener('dragstart', function (e) { e.preventDefault(); });
    rail.addEventListener('wheel', function (e) {
      if (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      var dx = e.shiftKey ? e.deltaY : e.deltaX;
      if (!dx || rail.scrollWidth <= rail.clientWidth) return;
      rail.scrollLeft += dx; e.preventDefault();
    }, { passive: false });
  }

  /* icon cho các ô <span data-ic="..."> viết trong HTML */
  function paintIcons(root) {
    $$('[data-ic]', root || document).forEach(function (el) {
      el.outerHTML = ic(el.dataset.ic, el.dataset.icsz || '');
    });
  }
  paintIcons();

  /* 01/12/2026 (mục 2.1): tình trạng / thể loại / năm là MẢNG (mỗi menu chọn-nhiều);
     trong một nhóm = HOẶC, giữa các nhóm = VÀ. Lọc “chỉ 18+” của bản popover cũ
     không còn trong thanh đã duyệt (ảnh bìa vẫn có cờ 18+ và cổng tuổi vẫn chặn). */
  /* 09/12/2026 — BỘ NHIỀU COUPLE (chủ trang báo): một số bộ có 2–4 cặp
     (wathinwanit-memory có 4, oxytoxin có 2). Nhãn trên thẻ/hero trước đây in cả
     chuỗi "Waifah x Tonkhaw, Yoghurt x Pang" ⇒ dài, xuống dòng, và trên thẻ hẹp
     thì bị cắt giữa tên. Nay: một cặp → in tên; nhiều cặp → "N cặp" (danh sách
     đầy đủ nằm ở title=, và trang truyện in từng cặp thành link riêng). */
  function coupleCount(n) { return (CZ.couplesOf ? CZ.couplesOf(n) : []).length; }
  function coupleValue(n) { return coupleCount(n) > 1 ? coupleCount(n) + ' cặp' : (n.couple || ''); }
  function coupleMeta(n) { return { label: coupleValue(n), title: coupleCount(n) > 1 ? CZ.couplesOf(n).join(' · ') : 'Couple' }; }
  var state = { status: [], genre: [], year: [], author: '', couple: '', q: '', sort: 'new', page: 1, per: 24 };
  /* Thanh lọc không còn ô chọn tác giả/couple (mỗi couple tối đa 2 bộ), nhưng
     liên kết chia sẻ ?author=… / ?couple=… vẫn phải lọc được — nhận cả tên
     nguyên bản lẫn dạng slug trong /tac-gia/?q=… · /couple/?q=… */
  /* ?genre=<tên> (01/12): nhãn thể loại trên thẻ / ở trang truyện dẫn về đây;
     THỂ LOẠI chỉ áp được khi danh sách thể loại đã dựng từ registry (buildFilters)
     nên cất tạm — không khớp thể loại nào thì bỏ qua, không để lưới trống oan. */
  var wantGenre = '';
  (function () {
    try {
      var qp = new URLSearchParams(location.search);
      if (qp.get('author')) state.author = qp.get('author');
      if (qp.get('couple')) state.couple = qp.get('couple');
      if (qp.get('genre')) wantGenre = qp.get('genre');
    } catch (e) {}
  })();

  /* ======================= HERO (banner dùng chung) ===================== */
  /* VÁ (2026-10-29): trang chủ KHÔNG tự vẽ hero nữa. Nó chỉ đổi dữ liệu truyện
     sang đúng hợp đồng HeroBannerItem rồi giao cho `CZ.heroBanner`
     (src/cz-hero.js) — markup, chuyển slide, bàn phím, vuốt và live region chỉ
     tồn tại ở MỘT chỗ, nên khối “Nổi bật hôm nay” và mọi banner nổi bật sau này
     dùng chung đúng một component.
     Dữ liệu truyền vào vẫn là dữ liệu thật: tình trạng, số chương, tác giả,
     couple, ngày cập nhật, tiến độ đang đọc, CTA đọc/thông tin và “Lưu vào tủ”. */
  var heroApi = null;
  function heroItem(n, i) {
    var pg = CZ.progress(n), tot = n.chapters || 0;
    var pct = tot && pg ? Math.min(100, Math.round(pg / tot * 100)) : 0;
    var img = CZ.coverSrc(n) || '';
    /* bìa NGANG cho lớp nền: chỉ dùng khi registry có ảnh khác bìa dọc; thiếu thì
       component tự lấy gradient từ chính bìa dọc (canvas) — xem cz-hero.js */
    var wide = (n.slide && n.slide !== n.thumb) ? (CZ.coverSrc(n, n.slide) || '') : '';
    var badges = [{ label: CZ.statusLabel(n.statusCls || n.status), tone: n.statusCls || 'run', dot: true }];
    if (n.locked) badges.push({ label: 'Có mật mã', tone: 'lock', icon: 'lock' });
    if (n.is18) badges.push({ label: '18+', tone: 'bad' });
    if (n.fresh) badges.push({ label: 'MỚI', tone: 'acc' });
    /* Vòng 16: Homepage CMS có ô "Lý do giới thiệu" cho từng slide, ghi vào
       slides[].reason; CZ.slides() gắn thành n._reason. Trước đây heroItem bỏ
       qua hoàn toàn ⇒ ô nhập liệu vô tác dụng, web không bao giờ hiện lý do.
       Hiện thành viên nhãn accent cạnh tình trạng, cắt 60 ký tự cho gọn. */
    if (n._reason) badges.push({ label: String(n._reason).slice(0, 60), tone: 'acc' });
    /* Một hàng meta KHÔNG icon: chỉ còn chữ, cách nhau bằng dấu chấm mảnh (CSS lo). */
    var meta = [{ label: CZ.countText(n), strong: true, title: 'Số chương' }];
    if (n.author) meta.push({ label: n.author, title: 'Tác giả' });
    if (n.couple) meta.push(coupleMeta(n));
    if (n.updated) meta.push({ label: CZ.timeAgo(n.updated), title: 'Cập nhật gần nhất' });
    /* “KỆ NHÃN” của hero: 4 ô, ô nào không có dữ liệu thì KHÔNG dựng.
       Couple ẩn ở điện thoại (hideSm) — đó là thông tin phụ nhất trong bốn ô. */
    /* `slot` ghim ô vào ĐÚNG một cột của lưới (ch/au/cp/up): số chương dài
       ngắn khác nhau giữa các truyện nên nếu để lưới tự co thì mỗi lần đổi
       truyện cả hàng nhãn lại nhảy ngang. Ghim cột ⇒ nhãn đứng im. */
    var facts = [{ label: 'Chương', value: tot > 0 ? String(tot) : '—', num: true, slot: 'ch' }];
    if (n.author) facts.push({ label: 'Tác giả', value: n.author, soft: true, slot: 'au' });
    if (n.couple) facts.push({ label: 'Couple', value: coupleValue(n), soft: true, hideSm: true, slot: 'cp',
      title: CZ.couplesOf(n).join(' · ') });
    if (n.updated) facts.push({ label: 'Cập nhật', value: CZ.timeAgo(n.updated), num: true, slot: 'up' });

    var primary = n.canRead
      ? (n.locked
        /* truyện khoá mật mã: dẫn về trang truyện (có chốt nhập mật mã),
           không dẫn thẳng vào chương — mở chương là lộ nội dung */
        /* nhãn ngắn "Mở khóa": mật mã là chuyện của trang truyện, nhồi cả câu
           giải thích vào nút chỉ làm nút dài và nặng hơn hành động. Lời giải
           thích đầy đủ nằm ở title (rê chuột) chứ không chiếm mặt nút. */
        ? { label: 'Mở khóa', href: CZ.storyURL(n.slug), icon: 'lock',
            title: 'Truyện có mật mã — mở trang truyện để nhập mật mã' }
        : { label: pg ? 'Đọc tiếp' : 'Đọc từ đầu', href: CZ.readURL(n.slug, pg || 1), icon: 'play',
            title: pg ? 'Mở đúng chỗ bạn đang đọc dở' : 'Bắt đầu từ chương đầu' })
      : { label: 'Sắp ra mắt', icon: 'clock', disabled: true };
    return {
      id: n.slug,
      title: n.title,
      href: CZ.storyURL(n.slug),
      description: n.syn || n.synFull || '',
      genres: CZ.genresOf(n).slice(0, 2),
      inlineMeta: [n.author || '', CZ.countText(n), n.updated ? CZ.timeAgo(n.updated) : ''].filter(Boolean),
      thumbnail: { src: img, alt: n.title },    /* bìa cho quạt — có alt để dự phòng */
      caption: n.author || '',                  /* dòng mono dưới bìa đang chọn */
      backdrop: wide ? { src: wide } : null,     /* bìa ngang cho nền (nếu có) */
      badges: badges,
      facts: facts,
      meta: meta,
      progress: pg ? {
        current: pg, total: tot, percent: pct,
        label: 'đang đọc <b>chương ' + pg + '</b>' + (tot ? ' / ' + tot : '') + ' · ' + pct + '%'
      } : null,
      primaryCta: primary,
      /* CTA phụ là nút ICON TRÒN 44px “i” (thông tin truyện) thay cho nút lưu:
         lưu vào tủ đã có ở trang truyện + thẻ truyện, còn ở đây người đọc cần
         một lối tắt sang trang thông tin (tác giả, thể loại, mục lục). */
      secondaryCtas: [
        { label: CZ.inShelf(n) ? 'Đã lưu vào tủ' : 'Lưu vào tủ', icon: CZ.inShelf(n) ? 'check' : 'bookmark', variant: 'outline',
          pressed: CZ.inShelf(n), title: 'Lưu truyện vào tủ của bạn',
          onClick: function (btn) {
            var saved = CZ.toggleShelf(n);
            if (heroApi && heroApi.actionLabel) heroApi.actionLabel(btn, saved ? 'Đã lưu vào tủ' : 'Lưu vào tủ', saved);
          } }
      ]
    };
  }
  function mountHero(list) {
    var root = $('#hero');
    if (!root) return;
    if (!CZ.heroBanner) {
      if (window.console && console.warn) console.warn('[ssochuz] thiếu cz-hero.js — không dựng được hero banner');
      return;
    }
    /* dựng lại (ví dụ khi quay lại tab) thì giữ đúng mục người đọc đang xem */
    var keep = heroApi && typeof heroApi.index === 'number' ? heroApi.index : 0;
    if (heroApi && heroApi.destroy) heroApi.destroy();
    heroApi = CZ.heroBanner(root, { items: (list || []).map(heroItem), autoPlay: false, initialIndex: keep });
  }

  /* ======================= MỚI CẬP NHẬT ================================ */
  /* Vòng 19 (21/11/2026): đổi sang bố cục TẠP CHÍ (đã duyệt qua mockup
     r124–r128): một thẻ NÊU BẬT (bìa 2:3 lớn · tóm tắt 2 dòng) + danh sách
     gọn 7 dòng bên phải. Thông tin mỗi mục theo chuẩn các nền tảng đọc truyện
     (Kakao Webtoon/Asura/NovelUpdates): “Chương N” là link màu nhấn, cạnh bên
     là cờ “MỚI” hộp viền mảnh 3px (kiểu 2c-i), chấm ngăn cách, ngày mờ.
     Chỉ lấy bộ ĐÃ CÓ CHƯƠNG (mục tên là “vừa lên chương”), mới nhất trước.
     SẮP XẾP THEO GIỜ LÊN SÓNG THẬT (CZ.byRecent → upMs = updatedAt của Worker,
     thiếu thì lấy ngày `updated`): vừa bấm Xuất bản là mục nhảy lên ĐẦU ngay,
     cùng ngày không còn cảnh nhảy theo số chương; giờ in ra cũng là “vừa xong /
     N giờ trước / hôm nay” đúng mốc (CZ.timeAgo(CZ.upAt(n))), không còn “ngày
     này kia”.
     Căn chỉnh: mọi cột đều min-width:0 + cắt “…” để KHÔNG tràn/đè; bìa giữ
     đúng tỷ lệ 2:3 (aspect-ratio + object-fit:cover) nên không méo; dòng meta
     là flex canh giữa một đường cơ sở duy nhất nên cờ không bị lệch. */
  /* Nhãn chương trong mục “Mới cập nhật” phải là chương MỚI NHẤT ĐANG HIỆN,
     không phải tổng số chương. Vì sao: mục này trả lời “vừa lên chương nào?” —
     bộ “Mở đầu + Chương 1” có 2 chương đang hiện, in “Chương 2” là sai, và
     đúng lúc người viết vừa tạo chương 2 NHÁP thì câu đó đọc thành “nháp đã
     lọt ra Mới cập nhật” (trang truyện vẫn chỉ có 2 chương để đọc — lỗi chủ
     trang báo 23/11). Worker ghi `lastChapter` (tên + số của chương đang hiện
     mới nhất) vào registry mỗi lần lưu chương / đếm lại; dữ liệu cũ chưa có
     trường này thì in “N chương” — một LƯỢNG, không phải một số chương, để
     không bao giờ bị hiểu nhầm thành chương vừa ra. */
  function railChapLabel(n) {
    var last = n && n.lastChapter;
    var t = last && String(last.t || '').trim();
    if (t) {
      /* CZ.chapLabel (src/shared/chapters.js): chương chính in “Chương 12”;
         ngoại truyện / mở đầu / lời kết in đúng đầu tiêu đề (“Ngoại truyện 2”).
         Bản cũ chỉ hỏi `has` nên “Ngoại truyện 2” (số của ngoại truyện) in thành
         “Chương 2” — chủ trang báo 01/12. */
      if (CZ.chapLabel) return CZ.chapLabel(t);
      var info = CZ.chapInfo ? CZ.chapInfo(t) : null;
      return info && info.has && info.kind === 'main' ? ('Chương ' + info.no) : t;
    }
    var c = parseInt((n && n.chapters) || 0, 10) || 0;
    return c > 0 ? (c + ' chương') : '';
  }
  function renderNew() {
    var box = $('#newRail');
    if (!box) return;
    var pick = CZ.lib().filter(function (n) { return parseInt(n.chapters, 10) > 0; })
      .sort(CZ.byRecent).slice(0, 10);
    if (!pick.length) { box.innerHTML = ''; return; }

    /* Giờ TUYẾT ĐỐI (múi giờ VN = UTC+7, không có DST) cho tooltip: chuỗi có
       giờ (updatedAt ISO của Worker) → “HH:MM dd/MM/yyyy”; chỉ có ngày →
       “dd/MM/yyyy”. Bổ trợ cho dòng thời gian tương đối (“N giờ trước”) —
       chuột lên thẻ là biết đúng lúc nào lên sóng. */
    function absWhen(s) {
      s = String(s || '').trim();
      if (!s) return '';
      var p = function (x) { return (x < 10 ? '0' : '') + x; };
      if (s.length > 10) {
        var ms = Date.parse(s);
        if (ms) {
          var d = new Date(ms + 7 * 3600e3);
          return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' '
            + p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
        }
      }
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
      return m ? (m[3] + '/' + m[2] + '/' + m[1]) : s;
    }
    /* metaHTML(n, feat): cờ “Mới” CHỈ ở thẻ nêu bật — 7 dòng gọn chỉ còn
       nhãn chương + thời gian, vì “Mới” bên cạnh “N giờ trước” là trùng thông
       tin và dễ thành lỗi thời (tuần không có gì lên chương thì8 bộ cũ vẫn
       gắn cờ). Huy hiệu 18+ xuất hiện CẢ hai chỗ, khớp nhãn18+ ở thư viện. */
    function metaHTML(n, feat) {
      var lbl = railChapLabel(n);
      var full = n && n.lastChapter && String(n.lastChapter.t || '').trim();
      var when = CZ.upAt(n);
      var abs = absWhen(when);
      return '<span class="nmeta"><b class="nchap"'
        + (full ? ' title="' + esc('Chương mới nhất: ' + full + (abs ? ' — ' + abs : '')) + '"' : '') + '>'
        + esc(lbl) + '</b>'
        + (feat ? '<i class="nflag">Mới</i><span class="nsep"></span>' : '')
        + '<span class="ntm">' + esc(CZ.timeAgo(when)) + '</span>'
        + (n && n.is18 ? '<b class="b18">18+</b>' : '') + '</span>';
    }
    /* W1 (chốt 15/12/2026, tinh chỉnh): 3 poster đầu + rail 10 truyện mới nhất,
       kéo ngang để xem thêm. Bỏ chip “Vừa cập nhật” và “Mới” trên
       poster vì cả tiêu đề section lẫn mốc thời gian đã nói đủ; giữ nhãn chương,
       18+ (phân loại) và thời gian. Rail dưới vẫn dùng chip chương chuẩn. */
    function footHTML(n) {
      var lbl = railChapLabel(n);
      if (!lbl) return '';
      return '<span class="foot"><b class="ch">' + esc(lbl) + '</b></span>';
    }
    function ageBadgeHTML(n) {
      return n && n.is18 ? '<b class="b18 cover-age">18+</b>' : '';
    }
    function railCard(n) {
      var src = CZ.coverSrc(n);
      return '<a class="hr" href="' + esc(CZ.storyURL(n.slug)) + '">' +
        '<span class="ncv"' + (src ? '' : ' aria-hidden="true"') + '>' +
        (src ? '<img src="' + esc(src) + '"' + CZ.coverFB(n, src) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') +
        ageBadgeHTML(n) + footHTML(n) + '</span>' +
        '<b class="hr-tt">' + esc(n.title) + '</b>' +
        '<span class="ntm">' + esc(CZ.timeAgo(CZ.upAt(n))) + '</span></a>';
    }
    var slides = pick.slice(0, 5);
    var pt = $('#postTop');
    if (pt) {
      pt.innerHTML = slides.map(function (f, i) {
        /* Poster ngang ưu tiên ảnh slide/ảnh dải nếu khác ảnh bìa thumbnail —
           nhiều thumbnail chỉ 400×600, kéo full chiều rộng desktop sẽ nhòe. */
        var src = CZ.coverSrc(f, f.slide || f.thumb);
        return '<div class="poster5' + (i ? '' : ' is-active') + '" data-slide="' + i + '"' + (i ? ' hidden' : '') + '>' +
          (src ? '<img class="pbg" src="' + esc(src) + '"' + CZ.coverFB(f, src) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') +
          '<span class="pscrim" aria-hidden="true"></span>' +
          '<div class="pcontent">' +
          '<a class="ptt" href="' + esc(CZ.storyURL(f.slug)) + '">' + esc(f.title) + '</a>' +
          '<span class="nwho">' + esc(f.author || f.couple || '') + '</span>' +
          (f.syn ? '<span class="nsyn">' + esc(f.syn) + '</span>' : '') +
          metaHTML(f, false) + '</div></div>';
      }).join('') +
      (slides.length > 1 ? '<span class="pdots" role="group" aria-label="Chọn poster">' +
        slides.map(function (_, i) {
          return '<button type="button" data-dot="' + i + '"' + (i ? '' : ' class="on"') +
            ' aria-label="Poster ' + (i + 1) + '" aria-pressed="' + (i === 0) + '"></button>';
        }).join('') + '</span>' : '');
      pt.hidden = false;
    }
    box.innerHTML = pick.map(railCard).join('');
    bindRailScroll(box);
  }

  /* ===================== KHÔNG GIAN CÁ NHÂN ============================ */
  var personalRenderId = 0;
  function personalCard(n, title, href, progressPct, badge, opts) {
    opts = opts || {};
    var image = CZ.coverSrc(n);
    var percent = Math.max(0, Math.min(100, Number(progressPct) || 0));
    var unseen = Number(opts.unseen) || 0;
    var cta = opts.cta || 'Đọc tiếp';
    var ctaLabel = opts.ctaLabel || title;
    return '<article class="personal-card">' +
      '<a class="personal-cover" href="' + esc(href) + '" aria-label="' + esc(ctaLabel) + '">' +
      (image ? '<img src="' + esc(image) + '"' + CZ.coverFB(n, image) + ' alt="' + esc(n.title) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '<span class="personal-cover-fallback" aria-hidden="true">' + CZ.icon('book') + '</span>') +
      (unseen > 0 ? '<span class="personal-new">+' + unseen + ' mới</span>' : '') +
      '</a><div class="personal-card-body"><a class="personal-card-title" href="' + esc(href) + '">' + esc(n.title) + '</a>' +
      (badge ? '<span class="personal-card-badge"' + (opts.badgeTitle ? ' title="' + esc(opts.badgeTitle) + '"' : '') + '>' + esc(badge) + '</span>' : '') +
      (progressPct == null ? '' : '<span class="personal-progress"><i style="width:' + percent.toFixed(0) + '%"></i></span>') +
      '<div class="personal-card-actions"><a class="btn primary sm" href="' + esc(href) + '" aria-label="' + esc(ctaLabel) + '">' + esc(cta) + '</a>' +
      CZ.followBtn(n, 'personal-follow') + '</div></div></article>';
  }
  /* Khung chờ RIÊNG của khối Đọc tiếp: hiện từ lúc script nạp tới khi có quyết
     định thật (lịch sử về hay “Bắt đầu từ đâu?”). Trước đây đoạn này trơ đầu
     mục “Đọc tiếp” trên khoảng trắng, và người đang đồng bộ tài khoản còn bị thấy
     “Bắt đầu từ đâu?” lúc lịch sử chưa về — sai thông điệp, rồi lại phải đổi
     ngược lại. Cùng từ vựng với các khối khác: CZ.skel + biến thể .prsk (đúng
     hình .personal-card, xem cz.css). */
  function resumeSkeleton(show) {
    var sk = $('#resumeSk');
    if (!sk) return;
    if (show) {
      if (!sk.childElementCount) sk.innerHTML = '<div class="personal-rail">' + CZ.skel(3, 'prsk') + '</div>';
      sk.hidden = false;
    } else {
      sk.hidden = true;
    }
  }
  /* Ô “Đọc tiếp”: gộp chung truyện đang đọc dở và truyện theo dõi có chương mới
     vào một dải duy nhất; rỗng hoàn toàn thì đổi thành “Bắt đầu từ đâu?”;
     loading = khung chờ (tham số thứ ba). */
  function setPersonalParts(hasItems, showStarter, loading) {
    var r = $('#resumeSec'), st = $('#starterBox');
    if (r) r.hidden = !hasItems;
    if (st) { st.hidden = !showStarter; if (showStarter) renderStarter(); }
    resumeSkeleton(!!loading);
    var dt = $('#doc-tiep');
    if (dt) dt.classList.toggle('is-starter', !!showStarter);
    var t = $('#resumeTitle'), a = $('#doc-tiep .sechead a.btm');
    if (t) t.textContent = showStarter ? 'Bắt đầu từ đâu?' : 'Đọc tiếp';
    if (a) {
      a.textContent = showStarter ? 'Thư viện ›' : 'My Space ›';
      a.setAttribute('href', showStarter ? '#thu-vien' : '/my-space');
    }
  }
  var starterDone = false;
  function renderStarter() {
    var box = $('#starterBox');
    if (!box || starterDone) return;
    starterDone = true;
    var lib = CZ.lib();
    var done = lib.filter(function (n) { return n.statusCls === 'done' && n.chapters > 0; });
    var longest = done.slice().sort(function (a, b) { return b.chapters - a.chapters; })[0];
    var shortest = done.slice().sort(function (a, b) { return a.chapters - b.chapters; })[0];
    var freshest = lib.filter(function (n) { return n.chapters > 0; })
      .sort(CZ.byRecent)[0];
    var picks = [
      { n: longest, k: 'Đọc trọn một mạch' },
      { n: shortest, k: 'Ngắn, đọc một tối' },
      { n: freshest, k: 'Mới lên kệ' }
    ].filter(function (x, i, all) { return x.n && all.findIndex(function (y) { return y.n === x.n; }) === i; });
    if (!picks.length) { box.hidden = true; return; }
    /* Không lặp lại “Bắt đầu từ đâu?” ở đây nữa — đầu mục của khối đã là câu đó
       (xem setPersonalParts). */
    box.innerHTML =
      picks.map(function (x, i) {
        var img = CZ.coverSrc(x.n);
        return '<a class="s" href="' + esc(CZ.storyURL(x.n.slug)) + '">' +
          '<span class="s-th">' + (img ? '<img src="' + esc(img) + '"' + CZ.coverFB(x.n, img) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') + '</span>' +
          '<span class="s-bd"><span class="s-n">0' + (i + 1) + ' · ' + esc(x.k) + '</span>' +
          '<b>' + esc(x.n.title) + '</b><span class="s-m">' + esc(CZ.countText(x.n)) + '</span></span></a>';
      }).join('');
  }
  /* hiện khung chờ NGAY khi script nạp (trước cả registry) — cùng nhịp với
     homeSkel() ở dưới: trang không bao giờ có đoạn đầu mục “Đọc tiếp” trơ
     trên khoảng trắng */
  resumeSkeleton(true);
  function renderPersonalBlocks() {
    var service = window.CZPersonal;
    var resumeSection = $('#resumeSec');
    if (!resumeSection) return;
    if (!service) { setPersonalParts(false, true); return; }
    var requestId = ++personalRenderId;
    var mode = service.mode();
    var resumeRail = $('#resumeRail');
    /* Đang đồng bộ: giữ KHUNG CHỜ (đầu mục “Đọc tiếp” đúng với thứ sẽ hiện) —
       không được phơi “Bắt đầu từ đâu?” cho người đang có lịch sử, rồi lại đổi
       ngược khi server về. Lỗi: vẫn hiện “bắt đầu từ đâu” — đó là nội dung thật
       còn dùng được, hơn một ô trống chỉ có cái nhãn. */
    if (mode === 'loading') { setPersonalParts(false, false, true); return; }
    if (mode === 'error') { setPersonalParts(false, true); return; }
    var library = CZ.lib();
    var known = Object.create(null);
    library.forEach(function (story) { known[story.slug] = story; });
    var progressRows = service.progressRows().filter(function (row) {
      return row && row.chapterIndex > 0 && known[row.storyId];
    }).sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); }).slice(0, 3);
    function renderMerged(updateList) {
      var updateBySlug = Object.create(null);
      (updateList || []).forEach(function (item) { updateBySlug[item.story.slug] = item; });
      var seen = Object.create(null);
      var cards = progressRows.map(function (row) {
        var story = known[row.storyId];
        seen[story.slug] = true;
        var upd = updateBySlug[story.slug];
        var url = CZ.readURL(story.slug, row.chapterIndex);
        var progress = Number(row.scrollPercent) || 0;
        var baseLabel = 'Chương ' + row.chapterIndex + (row.completedAt ? ' · đã đọc' : '');
        var badge = upd ? ('Chương ' + row.chapterIndex + ' · ' + upd.unseen + ' chương mới') : baseLabel;
        return personalCard(story, baseLabel, url, progress, badge, {
          unseen: upd ? upd.unseen : 0,
          cta: 'Đọc tiếp',
          ctaLabel: 'Đọc tiếp ' + story.title
        });
      });
      (updateList || []).forEach(function (item) {
        if (seen[item.story.slug] || cards.length >= 6) return;
        seen[item.story.slug] = true;
        var last = item.toc.chapters && item.toc.chapters.length ? item.toc.chapters[item.toc.chapters.length - 1] : null;
        var index = Math.max(1, Number(last && last.index) || item.count);
        var rawTitle = last && String(last.title || '').trim();
        /* nhãn chương mới nhất: ngoại truyện in “Ngoại truyện 2”, không in “Chương 2” */
        var chapLabel = rawTitle && CZ.chapLabel ? CZ.chapLabel(rawTitle) : (rawTitle || ('Chương ' + index));
        var url = item.story.locked ? CZ.storyURL(item.story.slug) : CZ.readURL(item.story.slug, index);
        var badge = chapLabel + ' · ' + item.unseen + ' chương mới';
        cards.push(personalCard(item.story, chapLabel, url, null, badge, {
          unseen: item.unseen,
          cta: item.story.locked ? 'Mở khóa' : 'Đọc mới',
          ctaLabel: (item.story.locked ? 'Mở khóa ' : 'Đọc chương mới · ') + item.story.title,
          badgeTitle: rawTitle ? ('Chương mới nhất: ' + rawTitle) : ''
        }));
      });
      resumeRail.innerHTML = cards.join('');
      setPersonalParts(cards.length > 0, !cards.length);
    }
    var follows = service.followRows().filter(function (row) { return row && known[row.storyId]; });
    renderMerged([]);
    if (!follows.length) return;
    service.fetchTocs(follows.map(function (row) { return row.storyId; })).then(function (tocRows) {
      if (requestId !== personalRenderId) return;
      var bySlug = Object.create(null);
      var tocList = Array.isArray(tocRows) ? tocRows : Object.keys(tocRows || {}).map(function (key) { return tocRows[key]; });
      tocList.forEach(function (toc) {
        if (toc && (toc.slug || toc.storyId)) bySlug[toc.slug || toc.storyId] = toc;
      });
      var updates = follows.map(function (row) {
        var story = known[row.storyId], toc = bySlug[row.storyId] || {};
        var count = Number(toc.chapterCount);
        if (!Number.isFinite(count) || count < 0) count = CZ.realCount(story.slug, story);
        if (!Number.isFinite(count) || count < 0) count = story.chapters;
        var unseen = service.newChapters(story.slug, count);
        return { story: story, toc: toc, count: count, unseen: unseen };
      }).filter(function (item) { return item.unseen > 0; })
        .sort(function (a, b) { return b.unseen - a.unseen || String(b.toc.updatedAt || '').localeCompare(String(a.toc.updatedAt || '')); });
      renderMerged(updates.slice(0, 3));
    }).catch(function () {
      if (requestId === personalRenderId) renderMerged([]);
    });
  }
  var personalRenderTimer = 0;
  window.addEventListener('cz:personal', function () {
    clearTimeout(personalRenderTimer);
    personalRenderTimer = setTimeout(renderPersonalBlocks, 60);
  });

  /* navCounts removed per request - badges caused overlap and clutter */
  function navCounts() {
    // intentionally empty - no count badges in header
  }

  /* BXH toàn trang luôn xếp theo counter trọn đời; chỉ chuyển giữa lượt đọc
     và lượt thích. Không có bộ lọc theo tháng hay cửa sổ thời gian. */
  function statsOn() { return !!(CZ._memo.stats && CZ._memo.stats.on); }
  /* Explicit visual-only fixture: add ?demoRanking=1 to preview the ranking UI.
     The fixture never writes to stats/cache/API and is visibly marked in-page. */
  /* Bản xem trước có dữ liệu mẫu để kiểm tra tương tác; production chỉ bật khi
     chủ động thêm ?demoRanking=1, không trộn số giả vào thống kê thật. */
  var rankDemo = new URLSearchParams(window.location.search).get('demoRanking') === '1' ||
    /(^localhost$|^127\.0\.0\.1$|\.e2b\.app$)/i.test(window.location.hostname);
  var rankDemoValues = {
    views: [98500, 120300, 44200, 187600, 81300, 29100, 56300, 23100],
    votes: [4100, 7200, 3500, 2300, 1900, 6800, 1200, 560]
  };
  function rankDemoStat(n, key) {
    var i = CZ.lib().findIndex(function (item) { return item.slug === n.slug; });
    var values = rankDemoValues[key];
    return i >= 0 && i < values.length ? values[i] : 0;
  }
  var rankMode = 'views';
  function positive(value) { var n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; }
  function compactRankCount(value) {
    var n = positive(value), units = [[1e9, 'Tỷ'], [1e6, 'Tr'], [1e3, 'K']];
    for (var i = 0; i < units.length; i++) if (n >= units[i][0]) {
      return (n / units[i][0]).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + units[i][1];
    }
    return num(n);
  }
  function renderRecommended() {
    var rail = $('#worthRail');
    if (!rail) return;
    var rows = statsOn() ? CZ.lib().map(function (n) {
      var s = CZ.statsOf(n) || {};
      return { n: n, rating: positive(s.rating), count: positive(s.ratingCount) };
    }).filter(function (r) { return r.rating > 0 && r.rating <= 5 && r.count > 0; })
      .sort(function (a, b) { return b.rating - a.rating || b.count - a.count || a.n.slug.localeCompare(b.n.slug); }).slice(0, 10) : [];
    var box = rail.closest('.worth-section');
    if (!rows.length) {
      rail.innerHTML = statsOn() ? '<p class="empty">Chưa có truyện được đánh giá sao.</p>' : '';
      if (box) box.hidden = true;
      return;
    }
    if (box) box.hidden = false;
    /* Hai bên cùng một nhịp: cột trái là hàng xếp hạng, cột phải là hàng đáng xem —
       cùng cỡ số, cùng cỡ bìa, cùng chỗ đặt điểm số, chỉ khác đơn vị (lượt / ★). */
    var top = rows[0] ? rows[0].rating : 0;
    rail.innerHTML = rows.map(function (row, i) {
      var n = row.n, src = CZ.coverSrc(n), ratio = top ? Math.max(.12, row.rating / top) : 0;
      return '<a class="rank wrank" href="' + esc(CZ.storyURL(n.slug)) + '" style="--d:' + (i * 55) + 'ms;--w:' + ratio.toFixed(3) + '">' +
        '<span class="n' + (i < 3 ? ' top t' + (i + 1) : '') + '">' + (i + 1) + '</span>' +
        '<span class="rk-th' + (src ? '' : ' noimg') + '">' +
        (src ? '<img src="' + esc(src) + '"' + CZ.coverFB(n, src) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') + '</span>' +
        '<span class="tt"><b>' + esc(n.title) + '</b><span>' + num(row.count) + ' đánh giá</span></span>' +
        '<span class="v">★<b>' + row.rating.toFixed(1) + '</b></span><i class="bar" aria-hidden="true"></i></a>';
    }).join('');
    if (CZ.inkAll) CZ.inkAll();
  }
  function renderRank() {
    var on = statsOn() || rankDemo;
    var demoNotice = $('#rankDemoNotice');
    if (demoNotice) demoNotice.hidden = !rankDemo;
    /* Luôn giữ tab BXH hiện diện. Khi Worker chưa bật số liệu hoặc tải lỗi,
       không giấu mục Ranking nữa: giữ nguyên thanh lọc để vị trí không “biến
       mất”, và nói rõ trạng thái ngay trong panel thay vì để một tab trống. */
    $('#bxh').hidden = false;
    document.body.classList.remove('rank-off');
    /* dải “Đáng xem” (cuối hàm này) vẫn phải được vẽ lại để tự ẩn/hiện theo số liệu */
    if (!on) {
      var rankLabel = rankMode === 'views' ? 'Đọc nhiều nhất' : 'Yêu thích nhất';
      $('#rank').innerHTML = '<p class="empty rank-unavailable" role="status">Bảng “' + rankLabel + '” hiện chưa có số liệu. Vui lòng quay lại sau.</p>';
      $('#rankSummary').textContent = 'Bảng ' + rankLabel + ' hiện chưa có số liệu';
      bindRailScroll($('#rank'));
      renderRecommended(); return;
    }
    /* Chỉ dùng bộ đếm trọn đời từ Worker: views / votes. */
    var key = rankMode;
    var rows = on ? CZ.lib().map(function (n) {
      var score = rankDemo ? rankDemoStat(n, key) : positive((CZ.statsOf(n) || {})[key]);
      return { n: n, score: score };
    }).filter(function (r) { return r.score > 0; })
      .sort(function (a, b) { return b.score - a.score || a.n.slug.localeCompare(b.n.slug); }).slice(0, 10) : [];
    /* Chưa bật số liệu (máy chủ chưa có /api/stats) thì khối chỉ còn tiêu đề +
       2 hàng tab, trông như hỏng. Nói rõ ở phụ đề cạnh tiêu đề (#rankSummary,
       .sr-only nên đây là chỗ DUY NHẤT đọc được lý do — không bịa con số nào và
       không chèn chữ vào #rank, bài kiểm t_ranking canh đúng chỗ đó). */
    var stale = !!(CZ._memo.stats && CZ._memo.stats.stale);
    $('#rankSummary').textContent = on
      ? 'Xếp theo ' + (rankMode === 'views' ? 'lượt đọc' : 'lượt thích') + ' nhiều nhất toàn trang' + (stale ? ' · Số liệu lưu tạm' : '')
      : 'Chưa có số liệu để xếp hạng';
    /* Rail BXH (chốt 15/12/2026 · đồng bộ rail tab “Mới cập nhật”): thẻ bìa
       2:3 + số rose góc bìa + tên + “N lượt đọc/thích”. KHÔNG chip chương
       (chủ trang: nhãn chương thừa trong BXH), giữ 18+ vì là nhãn phân loại.
       Không có số liệu thì KHÔNG bịa gì trong #rank (bài kiểm canh đúng chỗ
       này); trạng thái “chưa có số” nói ở #rankSummary. Cache Worker lỗi →
       báo rõ (staleNote) để người đọc không tưởng đây là số vừa cập nhật. */
    var staleNote = stale ? '<p class="empty rank-stale" role="status">Số liệu lưu tạm · máy chủ chưa phản hồi.</p>' : '';
    $('#rank').innerHTML = staleNote + (rows.map(function (row, i) {
      var n = row.n, src = CZ.coverSrc(n);
      return '<a class="hr rk" href="' + esc(CZ.storyURL(n.slug)) + '">' +
        '<span class="ncv"' + (src ? '' : ' aria-hidden="true"') + '>' +
        (src ? '<img src="' + esc(src) + '"' + CZ.coverFB(n, src) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') +
        (n.is18 ? '<b class="b18 hr18">18+</b>' : '') + '</span>' +
        '<span class="sr-only">Hạng ' + (i + 1) + '</span>' +
        '<b class="hr-tt">' + esc(n.title) + '</b>' +
        '<span class="ntm rank-metric"><b title="' + num(row.score) + ' ' + (rankMode === 'views' ? 'lượt đọc' : 'lượt thích') + '">' + compactRankCount(row.score) + '</b> ' +
        (rankMode === 'views' ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.3-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.3 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.6"/></svg><span class="sr-only">lượt đọc</span>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.7c0 5.1-8.8 10.3-8.8 10.3S3.2 13.8 3.2 8.7A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z"/></svg><span class="sr-only">lượt thích</span>') + '</span></a>';
    }).join('') || (on ? '<p class="empty">Chưa có hoạt động trong khoảng thời gian này.</p>' : ''));
    bindRailScroll($('#rank'));
    renderRecommended();
    if (CZ.inkAll) CZ.inkAll();
  }
  /* Chọn mode tại tab lớn trong “Khám phá truyện”; không lặp thêm một tab con. */

  /* ================== W1 · TAB + POSTER (chốt 15/12/2026) ================ */
  /* Tab “Mới cập nhật / Bảng xếp hạng”: đổi panel, giữ .on + aria-selected.
     Bấm bằng .click() cũng chạy (renderRank tự quay về đây khi số liệu tắt). */
  var homeTabs = $('#homeTabs');
  function updateHomeRailControls() {
    if (!homeTabs) return;
    var rail = $('#hp-rank:not([hidden]) #rank') || $('#hp-new:not([hidden]) #newRail');
    var max = rail ? Math.max(0, rail.scrollWidth - rail.clientWidth) : 0;
    homeTabs.querySelectorAll('[data-rail-dir]').forEach(function (button) {
      button.disabled = !rail || max < 2 || (button.dataset.railDir === '-1' ? rail.scrollLeft <= 1 : rail.scrollLeft >= max - 1);
    });
  }
  if (homeTabs) homeTabs.addEventListener('click', function (e) { if (e.target.closest('[data-panel]')) window.requestAnimationFrame(updateHomeRailControls); });
  ['#newRail', '#rank'].forEach(function (selector) {
    var rail = $(selector); if (!rail) return;
    rail.addEventListener('scroll', updateHomeRailControls, { passive: true });
    new MutationObserver(updateHomeRailControls).observe(rail, { childList: true });
  });
  function scrollRailBy(rail, amount) {
    if (!rail) return;
    if (typeof rail.scrollBy === 'function') rail.scrollBy({ left: amount, behavior: 'smooth' });
    else rail.scrollLeft = Math.max(0, rail.scrollLeft + amount);
  }
  function updateSeriesRailControls() {
    var rail = $('#editRail'), controls = document.querySelectorAll('.series-rail-controls [data-rail-dir]');
    if (!rail) return;
    var max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    controls.forEach(function (button) {
      button.disabled = max < 2 || (button.dataset.railDir === '-1' ? rail.scrollLeft <= 1 : rail.scrollLeft >= max - 1);
    });
  }
  document.addEventListener('click', function (e) {
    var button = e.target.closest('[data-rail-target="editRail"]'); if (!button) return;
    var rail = $('#editRail');
    if (rail) scrollRailBy(rail, Number(button.dataset.railDir) * Math.max(240, rail.clientWidth * 0.78));
  });
  var seriesRail = $('#editRail');
  if (seriesRail) {
    seriesRail.addEventListener('scroll', updateSeriesRailControls, { passive: true });
    new MutationObserver(updateSeriesRailControls).observe(seriesRail, { childList: true });
  }
  var seriesSection = $('#bien-tap');
  if (seriesSection) new MutationObserver(updateSeriesRailControls).observe(seriesSection, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', function () { updateHomeRailControls(); updateSeriesRailControls(); }, { passive: true });
  if (homeTabs) homeTabs.addEventListener('click', function (e) {
    var railControl = e.target.closest('[data-rail-dir]');
    if (railControl) {
      var rail = $('#hp-rank:not([hidden]) #rank') || $('#hp-new:not([hidden]) #newRail');
      if (rail) scrollRailBy(rail, Number(railControl.dataset.railDir) * Math.max(240, rail.clientWidth * 0.78));
      return;
    }
    var b = e.target.closest('[data-panel]'); if (!b || !b.dataset.panel) return;
    if (b.dataset.mode) rankMode = b.dataset.mode;
    homeTabs.querySelectorAll('.ht[data-panel]').forEach(function (t) {
      var on = t === b;
      t.classList.toggle('on', on);
      t.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('.hpanel').forEach(function (p) {
      p.hidden = (p.id !== b.dataset.panel);
    });
    if (b.dataset.mode) renderRank();
  });
  /* Các rail nằm sẵn trong DOM; gắn drag chuột + shift/trackpad-wheel. */
  ['#newRail', '#rank', '#editRail'].forEach(function (selector) {
    bindRailScroll($(selector));
  });
  /* Chấm + tự chuyển poster: fade/slide nhẹ (CSS), mỗi 7 giây; dừng khi tab
     trình duyệt ẩn hoặc người dùng đang hover/focus để không giành quyền điều
     khiển. Bấm chấm đặt lại chu kỳ; aria-pressed luôn phản ánh poster hiện tại. */
  var postTop = $('#postTop'), posterTimer = 0;
  function showPoster(index) {
    if (!postTop) return;
    var slides = postTop.querySelectorAll('.poster5');
    if (!slides.length) return;
    index = (index + slides.length) % slides.length;
    slides.forEach(function (s, i) {
      s.hidden = i !== index;
      s.classList.toggle('is-active', i === index);
    });
    postTop.querySelectorAll('.pdots [data-dot]').forEach(function (x, i) {
      var on = i === index;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
    });
  }
  function advancePoster() {
    if (!postTop || document.hidden || postTop.matches(':hover') || postTop.contains(document.activeElement)) return;
    var active = postTop.querySelector('.poster5:not([hidden])');
    showPoster(active ? Number(active.dataset.slide || 0) + 1 : 0);
  }
  if (postTop) {
    postTop.addEventListener('click', function (e) {
      var d = e.target.closest('[data-dot]'); if (!d) return;
      showPoster(Number(d.dataset.dot));
      window.clearInterval(posterTimer);
      posterTimer = window.setInterval(advancePoster, 7000);
    });
    /* Vuốt trái/phải trên điện thoại để đổi poster; ngưỡng vừa đủ tránh bắt
       nhầm thao tác chạm/scroll dọc, và không chặn click link trong poster. */
    var pointerStart = null;
    postTop.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' || e.target.closest('button,a')) return;
      pointerStart = { x: e.clientX, y: e.clientY };
    }, { passive: true });
    postTop.addEventListener('pointerup', function (e) {
      if (!pointerStart) return;
      var dx = e.clientX - pointerStart.x, dy = e.clientY - pointerStart.y;
      pointerStart = null;
      if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
      var active = postTop.querySelector('.poster5:not([hidden])');
      showPoster((active ? Number(active.dataset.slide || 0) : 0) + (dx < 0 ? 1 : -1));
      window.clearInterval(posterTimer);
      posterTimer = window.setInterval(advancePoster, 7000);
    }, { passive: true });
    postTop.addEventListener('pointercancel', function () { pointerStart = null; }, { passive: true });
    posterTimer = window.setInterval(advancePoster, 7000);
  }
  /* Deep-link #bxh (link cũ từ trang khác / bookmark): mở tab Bảng xếp hạng
     thay vì cuộn vào panel đang ẩn. Lắng nghe cả hashchange. */
  function openRankFromHash() {
    if (location.hash !== '#bxh') return;
    var t = $('#homeTabs .ht[data-panel="hp-rank"]');
    if (t && !t.classList.contains('on')) t.click();
  }
  window.addEventListener('hashchange', openRankFromHash);
  openRankFromHash();

  /* ======================= LỊCH RA CHƯƠNG ============================== */
  /* Lịch ra chương (parseDays/schedFind/renderSched/refreshScheduleCounts) đã
     CHUYỂN sang src/cz-sched.js ngày 06/12/2026 — khối đó một mình ~6 kB sau
     khi rút gọn nên cz-home.js chạm 99% trần 35 kB, không còn chỗ sửa. Tệp mới
     được nạp ngay sau tệp này trong index.html; hợp đồng giữ nguyên tên
     (CZ.renderSched / CZ.refreshScheduleCounts / CZ.hasSchedData). */
  function renderEditorChoice() {
    var el = $('#bien-tap'), rail = $('#editRail');
    if (!el || !rail) return;
    var list = [];
    try { list = CZ.editorChoice ? CZ.editorChoice() : []; } catch(e) { list = []; }
    if (!list || !list.length) {
      // Try fallback from registry raw
      try {
        var reg = CZ._memo && CZ._memo.reg;
        var raw = (reg && (reg.editorChoice || (reg.settings && reg.settings.editorChoice))) || [];
        if (raw && raw.length) {
          var by = {};
          (reg.lib || []).forEach(function(n){ by[n.slug]=n; });
          list = raw.map(function(x){ var sl = typeof x==='string'?x:(x&&x.slug); return by[sl]; }).filter(Boolean).map(CZ.norm);
        }
      } catch(e) {}
    }
    if (!list || !list.length) { el.hidden = true; return; }
    el.hidden = false;
    /* Chuyển thể Series dùng cùng rail/thẻ/nhãn với Mới cập nhật: bìa dọc
       2:3, chip phân loại ở chân bìa, tên + thông tin ngắn bên dưới. */
    rail.innerHTML = list.slice(0, 10).map(function (n) {
      var src = CZ.coverSrc(n), meta = [];
      if (n.chapters) meta.push(n.chapters + ' chương');
      var badge = n.is18 ? '<b class="b18 cover-age">18+</b>' : '';
      /* Section title đã nói “Chuyển thể Series”; không lặp cụm này ở từng
         bìa. Chip chỉ còn năm (ngắn, không ellipsis), meta dưới tên chỉ số chương. */
      var chip = n.year ? String(n.year) : '';
      return '<a class="hr" href="' + esc(CZ.storyURL(n.slug)) + '">' +
        '<span class="ncv"' + (src ? '' : ' aria-hidden="true"') + '>' +
        (src ? '<img src="' + esc(src) + '"' + CZ.coverFB(n, src) + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '') +
        badge + '<span class="foot">' + (chip ? '<b class="ch" title="Năm ' + esc(chip) + '">' + esc(chip) + '</b>' : '') + '</span></span>' +
        '<b class="hr-tt">' + esc(n.title) + '</b>' +
        '<span class="ntm">' + esc(meta.join(' · ')) + '</span></a>';
    }).join('');
    bindRailScroll(rail);
  }

  /* ======================= THƯ VIỆN ==================================== */
  var yearList = [];          /* [{ v: '2026', c: 18 }] — menu Năm dựng từ đây */
  var genreList = [];         /* [{ k: 'ngon tinh', l: 'Ngôn tình', c: 31 }] — menu Thể loại */
  var sortList = [['new', 'Mới nhất']];   /* [[khoá, nhãn]] — menu sắp xếp dựng từ đây */
  function buildFilters() {
    var lib = CZ.lib(), years = [], yearCount = {}, gc = {}, gl = {};
    lib.forEach(function (n) {
      if (n.year) { if (!yearCount[n.year]) years.push(n.year); yearCount[n.year] = (yearCount[n.year] || 0) + 1; }
      CZ.genresOf(n).forEach(function (g) { var k = CZ.fold(g); gc[k] = (gc[k] || 0) + 1; if (!gl[k]) gl[k] = g; });
    });
    /* Năm kèm số bộ: chọn năm nào là biết ngay còn bao nhiêu truyện, không phải
       bấm rồi mới thấy lưới trống. */
    yearList = years.sort(function (a, b) { return b - a; }).map(function (y) { return { v: String(y), c: yearCount[y] }; });
    /* Thể loại (mục 2.1): khoá là tên KHÔNG DẤU để “Học đường” / “học đường”
       trong registry gộp làm một; nhãn lấy bản gặp trước. Nhiều bộ xếp trước,
       rồi theo tên. Registry chưa có thể loại nào ⇒ danh sách rỗng ⇒ nút ẩn. */
    genreList = Object.keys(gc).map(function (k) { return { k: k, l: gl[k], c: gc[k] }; })
      .sort(function (a, b) { return (b.c - a.c) || a.l.localeCompare(b.l, 'vi'); });
    if (wantGenre) {
      var wk = CZ.fold(wantGenre);
      if (genreList.some(function (g) { return g.k === wk; }) && state.genre.indexOf(wk) < 0) state.genre.push(wk);
      wantGenre = '';
      /* xoá khỏi thanh địa chỉ: bỏ chip “Ngôn tình ×” rồi tải lại trang không bị
         dán lại điều kiện cũ */
      try { var u = new URL(location.href); u.searchParams.delete('genre'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } catch (e) {}
    }
    var sorts = [['new', 'Mới nhất'], ['year-desc', 'Năm mới nhất'], ['year-asc', 'Năm cũ nhất'],
      ['chap-desc', 'Nhiều chương nhất'], ['az', 'Tên A → Z']];
    if (statsOn()) sorts.push(['views', 'Đọc nhiều nhất']);   /* chỉ khi có số thật */
    sortList = sorts;
    renderSort();
    renderMenus();
  }
  /* Ba menu lọc (Tình trạng · Thể loại · Năm, 01/12/2026): mỗi dòng là ô vuông
     CHỌN-NHIỀU (role=menuitemcheckbox) + số đếm tính trên TOÀN thư viện — số
     không co theo bộ lọc đang bật để người đọc không bị đếm trượt. Trong một
     menu = HOẶC (Ngôn tình ∨ Học đường), ghép giữa các menu = VÀ. Chưa bộ nào
     có thể loại thì nút Thể loại được ẩn khỏi thanh (không để nút chết). */
  function renderMenus() {
    var row = function (g, k, label, c) {
      return '<button class="opt" type="button" role="menuitemcheckbox" aria-checked="false" data-g="' + g + '" data-k="' + esc(k) + '">' +
        '<span class="bx" aria-hidden="true">' + ic('check') + '</span>' + esc(label) +
        (c == null ? '' : ' <span class="c">' + c + '</span>') + '</button>';
    };
    var fill = function (box, html) {
      if (!box || box.dataset.sig === html) return;     /* số liệu đọc về sau chỉ đổi số đếm */
      box.dataset.sig = html;
      box.innerHTML = html;
    };
    var st = tabDefs().filter(function (t) { return t.k !== 'all'; }).map(function (t) { return row('status', t.k, t.l, t.c); }).join('');
    fill($('#fPopStatusB'), st);
    fill($('#fPopGenreB'), genreList.map(function (g) { return row('genre', g.k, g.l, g.c); }).join(''));
    fill($('#fPopYearB'), yearList.map(function (y) { return row('year', y.v, y.v, y.c); }).join(''));
    var gb = $('#fGenre');
    if (gb && gb.parentNode) gb.parentNode.hidden = !genreList.length;
    syncFilterUI();
  }
  /* Menu sắp xếp tự vẽ: danh sách xổ của <select> do hệ điều hành vẽ nên không
     theo được nền tối — thay bằng listbox cùng ngôn ngữ với các menu lọc. */
  function renderSort() {
    var box = $('#fSortBody');
    if (!box) return;
    box.innerHTML = sortList.map(function (o) {
      return '<button class="opt" type="button" role="option" aria-selected="false" data-v="' + o[0] +
        '"><span class="tick">' + ic('check') + '</span>' + esc(o[1]) + '</button>';
    }).join('');
  }
  function sortLabel(k) {
    var hit = sortList.filter(function (o) { return o[0] === k; })[0];
    return hit ? hit[1] : 'Mới nhất';
  }
  function statusLabel(k) {
    var hit = tabDefs().filter(function (t) { return t.k === k; })[0];
    return hit ? hit.l : k;
  }
  function tabDefs() {
    var lib = CZ.lib();
    var byStatus = function (k) { return lib.filter(function (n) { return n.statusCls === k; }).length; };
    var TABS = [
      { k: 'all', l: 'Tất cả', c: lib.length },
      { k: 'done', l: 'Hoàn thành', c: byStatus('done') },
      { k: 'run', l: 'Đang cập nhật', c: byStatus('run') },
      { k: 'soon', l: 'Sắp ra mắt', c: byStatus('soon') }
    ];
    return TABS.filter(function (t) { return t.k === 'all' || t.c > 0; });
  }
  function filtered() {
    var lib = CZ.lib().slice();
    /* ba nhóm chọn-nhiều: TRONG nhóm là HOẶC, GIỮA các nhóm (và với từ khoá,
       tác giả/couple) là VÀ — xem renderMenus() */
    if (state.status.length) lib = lib.filter(function (n) { return state.status.indexOf(n.statusCls) >= 0; });
    if (state.year.length) lib = lib.filter(function (n) { return state.year.indexOf(String(n.year)) >= 0; });
    if (state.genre.length) lib = lib.filter(function (n) {
      return CZ.genresOf(n).some(function (g) { return state.genre.indexOf(CZ.fold(g)) >= 0; });
    });
    if (state.author) {
      var auWant = CZ.slugify(state.author);
      lib = lib.filter(function (n) {
        return n.author === state.author || CZ.slugify(n.author) === auWant;
      });
    }
    if (state.couple) {
      var cpWant = CZ.slugify(state.couple);
      lib = lib.filter(function (n) {
        if (n.couple === state.couple) return true;
        var cs = CZ.couplesOf ? CZ.couplesOf(n) : [];
        return cs.some(function (c) { return c === state.couple || CZ.slugify(c) === cpWant; });
      });
    }
    if (state.q) {
      /* 01/12/2026 (mục 2.2): ô tìm kiếm khớp thêm TÓM TẮT (n.syn) và thể loại/tag
         khi registry có (n.genre / n.tags), và khớp KHÔNG DẤU nhờ CZ.fold — gõ
         "vo hoanh hon" vẫn ra “Vợ Hoanh Hôn”. Tên/tác giả vẫn là các khớp chính;
         thêm tóm tắt chỉ để cụm "hôn nhân hợp đồng" không ra 0 kết quả. */
      /* Luôn so cả bản fold của CHUỖI NGUỒN: cụm gõ vào có thể đã không dấu sẵn
         (“thuong”) trong khi tóm tắt có dấu (“thưởng”) — lúc đó qf === q nhưng vẫn
         phải khớp, nên không được lấy “q đổi sau fold” làm điều kiện. */
      var q = state.q.toLowerCase(), qf = CZ.fold ? CZ.fold(q) : q;
      var hitTxt = function (v) { var t = String(v || '').toLowerCase(); return t.indexOf(q) >= 0 || (CZ.fold && CZ.fold(t).indexOf(qf) >= 0); };
      lib = lib.filter(function (n) {
        var tags = Array.isArray(n.genre) ? n.genre.join(' ') : (n.genre || '');
        if (Array.isArray(n.tags)) tags += ' ' + n.tags.join(' ');
        return hitTxt(n.title) || hitTxt(n.author) || hitTxt(n.couple) || String(n.year || '').indexOf(q) >= 0 ||
          hitTxt(n.syn) || hitTxt(tags);
      });
    }
    var so = state.sort;
    lib.sort(function (a, b) {
      if (so === 'az') return a.title.localeCompare(b.title, 'vi');
      if (so === 'year-desc') return (b.year - a.year) || a.title.localeCompare(b.title, 'vi');
      if (so === 'year-asc') return (a.year - b.year) || a.title.localeCompare(b.title, 'vi');
      if (so === 'chap-desc') return (b.chapters - a.chapters) || a.title.localeCompare(b.title, 'vi');
      if (so === 'views') {
        var sa = CZ.statsOf(a) || {}, sb = CZ.statsOf(b) || {};
        return ((sb.views || 0) - (sa.views || 0)) || (b.chapters - a.chapters);
      }
      return CZ.byRecent(a, b);
    });
    return lib;
  }
  function pageList(total, cur) {
    var out = [];
    if (total <= 7) { for (var i = 1; i <= total; i++) out.push(i); return out; }
    out.push(1); if (cur > 3) out.push('…');
    for (var j = Math.max(2, cur - 1); j <= Math.min(total - 1, cur + 1); j++) out.push(j);
    if (cur < total - 2) out.push('…');
    out.push(total);
    return out;
  }
  function render() {
    syncFilterUI();                      /* dãy tab phải chạy theo trạng thái lọc */
    var list = filtered();
    var total = Math.max(1, Math.ceil(list.length / state.per));
    if (state.page > total) state.page = 1;
    var slice = list.slice((state.page - 1) * state.per, state.page * state.per);
    var grid = $('#grid');
    grid.className = 'grid';
    grid.innerHTML =
      (slice.length ? slice.map(function (n) { return CZ.card(n); }).join('')
      /* trạng thái trống (01/12/2026): nói rõ CỤM đang tìm, và chỉ lối đi tiếp —
         cụm ấy có thể là tên tác giả/couple (hai trang danh sách có ô lọc ?q=),
         Không có cụm tìm thì vẫn chỉ nhắc bỏ lọc. */
      : '<div class="empty wide"><div class="big">Không có truyện nào khớp' + (state.q ? ' “' + esc(state.q) + '”' : '') + '</div>' +
        (state.q
          ? 'Thử ngắn cụm từ, hoặc tìm tên này ở <a href="/tac-gia/?q=' + encodeURIComponent(CZ.slugify(state.q)) + '">Tác giả</a> · <a href="/couple/?q=' + encodeURIComponent(CZ.slugify(state.q)) + '">Couple</a>.'
          : 'Thử bỏ một vài tiêu chí lọc.') +
        '<div class="mt"><button class="btn ghost" id="clrAll">Xoá tất cả lọc</button></div></div>');
    stagger(grid);
    $('#pager').innerHTML = total > 1
      ? '<button class="pg ' + (state.page === 1 ? 'off' : '') + '" data-go="' + (state.page - 1) + '"' +
          (state.page === 1 ? ' aria-disabled="true"' : '') + '>' + ic('left', 'i-s') + 'Trước</button>' +
        pageList(total, state.page).map(function (p) {
          return p === '…' ? '<span class="pg dots">…</span>'
            : '<button class="pg' + (p === state.page ? ' on' : '') + '" data-go="' + p + '"' +
              (p === state.page ? ' aria-current="page"' : '') + '>' + p + '</button>';
        }).join('') +
        '<button class="pg ' + (state.page === total ? 'off' : '') + '" data-go="' + (state.page + 1) + '"' +
          (state.page === total ? ' aria-disabled="true"' : '') + '>Sau' + ic('right', 'i-s') + '</button>'
      : '';
    /* 4.1.2 / 2.4.1: trang đang xem phải nói ra được, và nút "Trước/Sau" đã tới
       biên thì phải báo là không dùng được. Trước nay cả hai chỉ có LỚP CSS
       (.on / .off) — mắt thấy mà trình đọc màn hình thì không: nó rao một dãy nút
       số giống hệt nhau, không biết đang ở đâu. Nút biên vẫn focus được và hàm xử
       lý đã chặn sẵn (p < 1 || p > total) nên dùng aria-disabled chứ không phải
       disabled: người dùng vẫn đọc được nút đó tồn tại và vì sao không bấm được.
       Landmark navigation chỉ gắn khi THẬT SỰ có phân trang — để role="navigation"
       trên một khối rỗng là thêm nhiễu cho người điều hướng bằng landmark. */
    var pager = $('#pager');
    if (pager) {
      if (total > 1) { pager.setAttribute('role', 'navigation'); pager.setAttribute('aria-label', 'Trang thư viện'); }
      else { pager.removeAttribute('role'); pager.removeAttribute('aria-label'); }
    }
    /* Hàng chip dưới thanh công cụ = câu trả lời “tôi đang xem cái gì”: MỖI điều
       kiện đang bật một chip (từng tình trạng, từng thể loại, từng năm, 18+, từ
       khoá, tác giả/couple vào bằng liên kết chia sẻ), xoá được từng chip, cuối
       hàng là “Xoá tất cả”. Trước đây nút lọc còn gắn số điều kiện — bỏ, một
       điều kiện chỉ báo ở MỘT chỗ cho đỡ rối (01/12/2026). */
    var picked = [];
    state.status.forEach(function (k) { picked.push(['status', k, statusLabel(k)]); });
    state.genre.forEach(function (k) {
      var g = genreList.filter(function (x) { return x.k === k; })[0];
      picked.push(['genre', k, g ? g.l : k]);
    });
    state.year.forEach(function (y) { picked.push(['year', y, 'Năm: ' + y]); });
    if (state.q) picked.push(['q', state.q, '“' + state.q + '”']);
    if (state.author) picked.push(['author', state.author, 'Tác giả: ' + state.author]);
    if (state.couple) picked.push(['couple', state.couple, 'Couple: ' + state.couple]);
    $('#fpick').innerHTML = !picked.length ? '' :
      '<span class="cl">Đang lọc</span>' + picked.map(function (p, i) {
        return '<span class="fchip">' + esc(p[2]) +
          '<span data-rm="' + i + '" role="button" tabindex="0" title="Bỏ lọc" aria-label="Bỏ lọc ' +
          esc(p[2]) + '">' + ic('x', 'i-s') + '</span></span>';
      }).join('') + '<button class="lnk" id="clrAll2" type="button">Xoá tất cả</button>' +
      /* lọc theo tác giả/couple (vào bằng liên kết chia sẻ) thì dẫn sang trang riêng
         của người đó. */
      (state.author ? '<a class="lnk" href="/tac-gia/?q=' + encodeURIComponent(CZ.slugify(state.author)) +
        '">Xem tất cả truyện của ' + esc(state.author) + '</a>' : '') +
      (state.couple ? '<a class="lnk" href="/couple/?q=' + encodeURIComponent(CZ.slugify(state.couple)) +
        '">Xem tất cả truyện của ' + esc(state.couple) + '</a>' : '');
    $('#qClr').classList.toggle('hide', !state.q);
    /* “1–24 / 67”: đang xem bao nhiêu trên tổng bao nhiêu, gọn hơn câu
       “67 truyện · đang lọc 2 tiêu chí · trang 1/3” mà vẫn đủ thông tin. */
    var from = list.length ? (state.page - 1) * state.per + 1 : 0;
    var to = Math.min(list.length, state.page * state.per);
    $('#fcount').innerHTML = list.length ? '<b>' + from + '–' + to + '</b> / ' + list.length : '0 / 0';
    $$('[data-rm]', $('#fpick')).forEach(function (b) {
      var drop = function () {
        var p = picked[+b.dataset.rm], k = p[0];
        if (k === 'q') { state.q = ''; $('#q').value = ''; }
        else if (k === 'author' || k === 'couple') state[k] = '';
        else state[k] = state[k].filter(function (x) { return x !== p[1]; });   /* bỏ đúng MỘT giá trị trong nhóm */
        state.page = 1; render();
      };
      b.addEventListener('click', drop);
      b.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop(); }
      });
    });
    /* hai chỗ đều có “xoá tất cả”: cuối hàng chip, và trong ô trống */
    ['#clrAll2', '#clrAll'].forEach(function (id) { var c = $(id); if (c) c.addEventListener('click', clearAll); });
    $$('#pager [data-go]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = +b.dataset.go;
        if (p < 1 || p > total || p === state.page) return;
        state.page = p; render();
        $('#thu-vien').scrollIntoView({ behavior: CZ.reduce ? 'auto' : 'smooth', block: 'start' });
      });
    });
  }
  /* thẻ mới hiện ra lần lượt — nhịp 22ms, dừng ở thẻ thứ 14 cho khỏi chờ lâu */
  function stagger(root) {
    if (CZ.reduce || !root) return;
    Array.prototype.forEach.call(root.querySelectorAll('.cardwrap'), function (c, i) {
      c.style.setProperty('--d', Math.min(i, 14) * 22 + 'ms');   /* --d kế thừa xuống .card và .meta */
    });
  }
  function clearAll() {
    state.status = []; state.genre = []; state.year = []; state.author = state.couple = state.q = '';
    $('#q').value = ''; closeMenus(null); state.page = 1; render();
    if ($('#fStatus')) $('#fStatus').focus({ preventScroll: true });
  }
  /* nút lọc đang có điều kiện thì chữ sáng + mũi tên son (không gắn số); ô
     vuông trong menu chạy theo trạng thái; nhãn sắp xếp chỉ đổi khi lựa chọn
     đang giữ còn tồn tại, tránh hiện một kiểu đã bị gỡ */
  function syncFilterUI() {
    $$('.fpop-b .opt[data-g]').forEach(function (b) {
      b.setAttribute('aria-checked', state[b.dataset.g].indexOf(b.dataset.k) >= 0 ? 'true' : 'false');
    });
    [['#fStatus', state.status], ['#fGenre', state.genre], ['#fYear', state.year]].forEach(function (p) {
      var el = $(p[0]); if (el) el.classList.toggle('on', p[1].length > 0);
    });
    if (sortList.some(function (o) { return o[0] === state.sort; })) {
      var sv = $('#fSortVal');
      if (sv) sv.textContent = sortLabel(state.sort);
    }
    $$('#fSortBody .opt').forEach(function (b) {
      b.setAttribute('aria-selected', b.dataset.v === state.sort ? 'true' : 'false');
    });
  }
  var qTimer = null;
  $('#q').addEventListener('input', function (e) {
    clearTimeout(qTimer);
    var v = e.target.value;
    qTimer = setTimeout(function () { state.q = v.trim(); state.page = 1; render(); }, 160);
  });
  $('#q').addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.target.value = ''; state.q = ''; state.page = 1; render(); } });
  /* ---- bốn menu (Tình trạng · Thể loại · Năm · Sắp xếp): cùng cách bung ra, cùng cách đóng ---- */
  var MENUS = [['#fStatus', '#fPopStatus'], ['#fGenre', '#fPopGenre'], ['#fYear', '#fPopYear'], ['#fSort', '#fSortList']]
    .map(function (m) { return { btn: $(m[0]), pop: $(m[1]) }; }).filter(function (m) { return m.btn && m.pop; });
  /* Bung ra đúng dưới nút: mép phải menu thẳng với mép phải nút, nhưng luôn kẹp
     trong khung nhìn — nút sát lề phải thì menu trượt sang trái, máy hẹp thì
     căn trái theo nút. */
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
  function setMenu(m, open, focusSel) {
    if (open) placePop(m.pop, m.btn);
    m.pop.hidden = !open;
    m.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && focusSel) {
      var cur = m.pop.querySelector('[aria-checked="true"], [aria-selected="true"]') || m.pop.querySelector('.opt');
      if (cur) cur.focus({ preventScroll: true });
    }
  }
  function closeMenus(except) {
    MENUS.forEach(function (m) { if (m.pop !== except && !m.pop.hidden) setMenu(m, false); });
  }
  function menuOf(el) {
    for (var i = 0; i < MENUS.length; i++) {
      if (MENUS[i].btn.contains(el) || MENUS[i].pop.contains(el)) return MENUS[i];
    }
    return null;
  }
  /* focusSel: chỉ dồn focus vào mục đang chọn khi mở bằng BÀN PHÍM — mở bằng
     chuột mà cướp focus sẽ hiện vòng son như đang tab tới */
  window.addEventListener('resize', function () {
    MENUS.forEach(function (m) { if (!m.pop.hidden) placePop(m.pop, m.btn); });
  });
  MENUS.forEach(function (m) {
    m.btn.addEventListener('click', function () { closeMenus(m.pop); setMenu(m, m.pop.hidden, false); });
    m.btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); closeMenus(m.pop); setMenu(m, true, true); }
    });
    /* chân menu: “Xoá” chỉ xoá NHÓM của menu đó (tình trạng hay thể loại vẫn
       giữ), “Xong” và nút × đóng menu rồi trả focus về nút */
    $$('[data-close], [data-clr]', m.pop).forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.clr) { state[b.dataset.clr] = []; state.page = 1; render(); }
        else { setMenu(m, false); m.btn.focus({ preventScroll: true }); }
      });
    });
  });
  /* ba menu lọc: dòng nào cũng là ô vuông tích/bỏ — menu giữ nguyên trạng thái
     mở để tích tiếp như Linear; chọn xong bấm “Xong” hay bấm ra ngoài */
  MENUS.forEach(function (m) {
    if (m.btn.id === 'fSort') return;
    m.pop.addEventListener('click', function (e) {
      var b = e.target.closest('.opt'); if (!b || !b.dataset.g) return;
      var g = b.dataset.g, i = state[g].indexOf(b.dataset.k);
      if (i < 0) state[g].push(b.dataset.k); else state[g].splice(i, 1);
      state.page = 1; render();
    });
  });
  /* ---- sắp xếp: nút chữ mở listbox tự vẽ, chọn xong tự đóng ---- */
  var sortM = MENUS.filter(function (m) { return m.btn.id === 'fSort'; })[0];
  if (sortM) $('#fSortBody').addEventListener('click', function (e) {
    var b = e.target.closest('.opt'); if (!b) return;
    state.sort = b.dataset.v; state.page = 1;
    setMenu(sortM, false);
    sortM.btn.focus({ preventScroll: true });
    render();
  });
  /* nhãn thể loại trên thẻ (CZ.cardMeta) là link /?genre=… — ở trang chủ bắt
     click để lọc TẠI CHỖ (không tải lại trang), cùng đường với tích trong menu:
     cộng vào nhóm HOẶC, về trang 1, kéo thanh lọc lên đầu khung nhìn để thấy chip
     vừa thêm. Giữ chuột giữa/Ctrl/Shift ⇒ trình duyệt mở tab mới như link thường. */
  function applyGenre(name) {
    var k = CZ.fold(String(name || ''));
    if (!genreList.some(function (g) { return g.k === k; })) return false;
    if (state.genre.indexOf(k) < 0) state.genre.push(k);
    state.page = 1; closeMenus(null); render();
    return true;
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('.cardwrap .meta a.tag[data-genre]') : null;
    if (!a) return;
    e.preventDefault();
    if (applyGenre(a.dataset.genre)) $('#thu-vien').scrollIntoView({ behavior: CZ.reduce ? 'auto' : 'smooth', block: 'start' });
  });
  /* điều hướng bằng bàn phím: Esc/Tab đóng menu ĐANG MỞ (bất kể focus ở đâu,
     vì phím Esc thường bắn trên document); mũi tên/Home/End đi trong menu đang
     có focus. Chỉ một menu mở tại một thời điểm nên bắt menu đầu tiên là đủ. */
  function menuKey(e) {
    var open = MENUS.filter(function (m) { return !m.pop.hidden; })[0];
    if (!open) return false;
    if (e.key === 'Escape' || e.key === 'Tab') {
      setMenu(open, false);
      if (e.key === 'Escape') { e.preventDefault(); open.btn.focus({ preventScroll: true }); }
      return true;
    }
    if (e.target === open.btn || !open.pop.contains(e.target)) return false;   /* phím mở menu do nút xử lý */
    var items = $$('.opt', open.pop);
    var i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0]).focus(); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); return true; }
    if (e.key === 'Home') { e.preventDefault(); items[0].focus(); return true; }
    if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); return true; }
    return false;
  }
  document.addEventListener('keydown', function (e) { menuKey(e); });
  document.addEventListener('click', function (e) {
    /* bấm vào nút thì handler của nút lo (đừng đóng ngay sau khi mở); bấm trong
       một menu thì chỉ đóng các menu KHÁC; bấm nơi khác thì đóng hết */
    var m = menuOf(e.target);
    if (m) { if (m.btn.contains(e.target)) return; closeMenus(m.pop); return; }
    closeMenus(null);
  });
  $('#qClr').addEventListener('click', function () {
    $('#q').value = ''; state.q = ''; state.page = 1; render();
    $('#q').focus();
  });

  /* ======================= KHỞI ĐỘNG ================================== */
  /* khung xám chờ: hiện ngay khi mở trang, dữ liệu về là thay bằng thẻ thật */
  function skeleton(n) {
    var grid = $('#grid');
    if (!grid) return;
    var one = CZ.skel(1);
    grid.innerHTML = new Array(n + 1).join(one);
    $('#pager').innerHTML = '';
    $('#fcount').textContent = 'đang tải dữ liệu…';
  }
  function fail(msg, err) {
    if (window.console && console.warn) console.warn('[ssochuz]', msg, err || '');
    var grid = $('#grid');
    if (grid) grid.innerHTML = '<div class="empty wide"><div class="big">Chưa tải được dữ liệu truyện</div>' +
      'Kiểm tra mạng rồi tải lại trang. Dữ liệu vẫn còn nguyên trong kho.</div>';
  }
  CZ.mountShell({ active: 'home' });          /* đầu trang hiện ngay, không chờ dữ liệu */
  /* KHUNG XÂM CHỜ CHO BỐN KHỐI ĐẦU TRANG (đợt 1.28): trước đây chỉ lưới thư viện
     có skeleton, nên mạng chậm thì nửa trên trang chủ là các đầu mục đứng trên
     khoảng trống — trông như trang hỏng chứ không như đang tải. Mỗi khối chờ
     đúng hình dạng hàng thật của nó (magazine hai cột, lưới thẻ, hàng mảnh) để
     dữ liệu về thay vào không nhảy bố cục. */
  function homeSkel() {
    /* Match the live card-stack hero: copy left + only the three visible covers
       on desktop; on phones the fan moves above the copy, exactly like .hb-deck. */
    var hero = $('#hero');
    if (hero && !hero.childElementCount) {
      var cover = '<span class="skel hsk-hcover"></span>';
      hero.innerHTML = '<div class="hsk-hero" aria-hidden="true">' +
        '<div class="hsk-hcol"><span class="skel hsk-htag"></span><span class="skel hsk-htitle"></span>' +
        '<span class="hsk-htags"><i class="skel"></i><i class="skel"></i></span>' +
        '<span class="skel hsk-hmeta"></span><span class="hsk-hspec"><i class="skel"></i><i class="skel"></i></span>' +
        '<span class="hsk-hexcerpt"><i class="skel"></i><i class="skel"></i></span>' +
        '<span class="hsk-hctas"><span class="skel hsk-hbtn"></span><span class="skel hsk-hbtn rnd"></span></span></div>' +
        '<div class="hsk-hfan">' + cover + cover + cover + '</div></div>';
    }

    /* The live “Mới cập nhật” and Ranking panels are horizontal .hr poster rails,
       not the retired magazine feature/list layout. */
    var railCard = '<span class="hr hr-skel"><span class="ncv rskel"></span><span class="rskel hrail-title"></span><span class="rskel hrail-meta"></span></span>';
    var mag = $('#newRail');
    if (mag && !mag.childElementCount) mag.innerHTML = new Array(11).join(railCard);
    var rk = $('#rank');
    if (rk && !rk.childElementCount) {
      rk.innerHTML = new Array(6).join('<span class="hr-skel rank-skel"><span class="ncv rskel"><i class="rank-no rskel"></i></span><span class="rskel hrail-title"></span><span class="rskel hrail-meta"></span></span>');
    }

    /* “Đáng xem” is a vertical ranking list, matching .rank.wrank (index, cover,
       text and score), not a grid of book cards. */
    var wr = $('#worthRail');
    if (wr && !wr.childElementCount) {
      var worthRow = '<span class="rank-skel-row"><i class="rank-index rskel"></i><i class="rank-cover rskel"></i><span class="rank-copy"><i class="rskel rank-title"></i><i class="rskel rank-sub"></i></span><i class="rank-score rskel"></i></span>';
      wr.innerHTML = new Array(4).join(worthRow);
    }

    /* Weekly schedule has one featured 2:3 cover plus a stack of cover+copy rows. */
    var sc = $('#sched');
    if (sc && !sc.childElementCount) {
      var scheduleRow = '<span class="schedule-sk-row"><i class="schedule-sk-cover rskel"></i><span class="schedule-sk-copy"><i class="rskel"></i><i class="rskel"></i><i class="rskel"></i></span></span>';
      sc.innerHTML = '<div class="schedule-sk-grid" aria-hidden="true"><div class="schedule-sk-feature"><i class="schedule-sk-poster rskel"></i><span class="schedule-sk-copy"><i class="rskel"></i><i class="rskel"></i><i class="rskel"></i><i class="rskel"></i></span></div><div class="schedule-sk-list">' + new Array(4).join(scheduleRow) + '</div></div>';
    }
  }
  homeSkel();

  /* Vòng 16 · THÔNG BÁO THẬT TỪ HOMEPAGE CMS --------------------------------
     Admin đã ghi settings.announcement (enabled / text / href) lên KV từ vòng 14,
     nhưng trang chủ chưa từng đọc khoá này ⇒ công tắc "Bật banner" vô tác dụng.
     Chỉ hiện khi bật VÀ có chữ; không có nội dung mẫu. Link lạ (javascript:,
     data:, //host…) bị bỏ để không mở ra ngoài ý chủ trang. */
  function renderAnnouncement(reg) {
    var el = $('#announce');
    if (!el) return;
    var a = (reg && reg.settings && reg.settings.announcement) || {};
    var text = String(a.text || '').trim();
    if (!a.enabled || !text) { el.hidden = true; el.innerHTML = ''; return; }
    var href = String(a.href || '').trim();
    var safe = /^\/(?!\/)|^https?:\/\//i.test(href) ? href : '';
    el.innerHTML = '<span class="an-dot" aria-hidden="true"></span>' +
      '<span class="an-tx">' + esc(text) + '</span>' +
      (safe ? '<a class="an-link" href="' + esc(safe) + '">Xem chi tiết ›</a>' : '');
    el.hidden = false;
  }

  /* ---- TỰ LÀM MỚI KHI QUAY LẠI TRANG --------------------------------------
     Trang chủ mở treo cả ngày (PWA trên điện thoại hay để tab mở): registry
     trong bộ nhớ là bản lúc mở trang. Trước đây quay lại tab / bấm Back
     (bfcache khôi phục nguyên trạng cũ) chỉ dựng lại hero từ bản cũ ⇒ truyện
     vừa lên chương ở nơi khác vẫn hiện số cũ tới khi tải lại trang. Nay:
     lõi dùng chung (cz-app.js) vốn đã tự hỏi lại registry mỗi lần tab hiện
     lại (refreshNotifications — chuông đầu trang, throttle 60 giây) và phát
     sự kiện `cz:registry` khi có bản mới; trang chủ nghe sự kiện đó và vẽ
     lại các khối ăn theo registry — MỘT lượt tải duy nhất cho cả hai, không
     bắn thêm request nào. Khôi phục từ bfcache (pageshow persisted) thì ở
     dưới gọi thẳng CZ.refreshNotifications(). */
  function renderHomeFromReg(reg) {
    CZ._setLib();
    renderAnnouncement(reg);
    mountHero(CZ.slides(reg).slice(0, 8));
    renderNew(); renderPersonalBlocks(); renderRank(); render();
    CZ.schedule().then(function (sch) { CZ.renderSched(sch); CZ.refreshScheduleCounts(sch); }).catch(function () { CZ.renderSched(null); });
  }
  window.addEventListener('cz:registry', function () {
    if (CZ._memo.reg) renderHomeFromReg(CZ._memo.reg);
  });

  function boot(reg) {
    try {
      CZ._setLib();
      renderAnnouncement(reg);
      var lib = CZ.lib();
      CZ.mountShell({ active: 'home' });       /* dựng lại để chân trang có rev mới */
      mountHero(CZ.slides(reg).slice(0, 8));
      renderNew();
      renderPersonalBlocks();
      renderRank();
      if (rankDemo) $('#tab-views').click();
      renderEditorChoice();
      CZ.schedule().then(function (sch) { CZ.renderSched(sch); CZ.refreshScheduleCounts(sch); }).catch(function () { CZ.renderSched(null); });
      buildFilters();
      render();
      CZ.reveal();
      navCounts();
      /* số liệu KV về sau thì vẽ lại phần xếp hạng */
      CZ.onStats(function () { renderRank(); buildFilters(); render(); });
      /* bấm Thích (ở trang này hoặc vừa quay lại) → BXH phải nhảy lên ngay */
      window.addEventListener('cz:stats', function () { renderRank(); });
      /* một bộ vừa được đối chiếu số chương thật → vẽ lại thẻ cho đúng */
      window.addEventListener('cz:count', function () {
        try { CZ._setLib(); } catch (e) {}
        renderNew(); renderPersonalBlocks(); renderRank(); render();
        if (CZ.hasSchedData) CZ.renderSched(null);
      });
      /* 24/11/2026 · dữ liệu đổi ở tab khác (admin vừa đăng/xuất bản chương):
         service worker báo về ⇒ đọc lại registry rồi vẽ lại các khối ăn theo
         registry (Mới cập nhật, xếp hạng, thư viện, lịch). Chủ trang không còn
         phải refresh tay mới thấy bộ mới lên đầu “Mới cập nhật”. */
      CZ.onDataChanged(function () {
        try {
          CZ.purgeRegistry().then(function () { return CZ.registry(true); }).then(function (r) {
            if (r && r.reg) renderHomeFromReg(r.reg);
          }).catch(function () {});
        } catch (e) {}
      });
    } catch (e) { fail('lỗi dựng trang chủ', e); }
  }
  /* quay lại tab (hoặc bấm Back) → dựng lại bàn đọc cho khớp dữ liệu trong máy */
  /* quay lại tab/Back: dựng lại hero để nhãn “Đã lưu” khớp tủ trong máy */
  /* bfcache khôi phục (bấm Back sau khi vào truyện): số chương có thể vừa đổi
     trong máy (trang truyện đối chiếu) hoặc trên Worker ⇒ dựng lại hero từ
     dữ liệu hiện có, rồi nhờ lõi hỏi lại registry (khi sự kiện cz:registry
     về, khối trên tự vẽ lại). pageshow lần đầu không có persisted nên không
     bắn thêm request nào. */
  window.addEventListener('pageshow', function (e) {
    if (CZ._memo.reg) mountHero(CZ.slides().slice(0, 8));
    if (e && e.persisted && CZ.refreshNotifications) CZ.refreshNotifications(true);
  });
  skeleton(12);
  CZ.registry().then(function (r) { boot(r.reg); })
    .catch(function (e) { fail('lỗi tải registry', e); });
})();
