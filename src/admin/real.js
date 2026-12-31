/* admin-real.js · Lớp dữ liệu thật KV cho giao diện quản trị mới (admin.html) */
(function () {
  'use strict';
  var M = window.CZ_MOCKUP;
  if (!M) return;
  var S = M.state, D = document;
  var REG = { lib: [], slides: [], schedule: { items: [] }, settings: {} };
  var BOOK = null, BOOK_SLUG = '', WRITES = 0, READS = 0, KVINFO = null;
  var CFG = { base: '', key: '' };
  var STARTED = false;

  /* ---------------- 1 · tiện ích ---------------- */
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function norm(v) { v = String(v || '').trim().replace(/\/+$/, ''); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v; return v; }
  function clone(o) { return JSON.parse(JSON.stringify(o || { lib: [] })); }
  /* Ngày “hôm nay” theo GIỜ VIỆT NAM (UTC+7) — khớp vnDay() của worker/cms.js.
     Bản cũ lấy toISOString() (UTC) nên từ 0h tới 7h sáng giờ VN vẫn ra ngày
     HÔM QUA: tạo bộ / lưu ngày cập nhật lúc 1 giờ sáng là web ghi ngày cũ. */
  function today() { return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10); }
  function nowStamp() { return new Date().toISOString().slice(0, 16).replace('T', ' '); }
  function teaser(t, n) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, n || 220); }
  function textToHtml(t) {
    var raw = String(t || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return '';
    return raw.split(/\n+/).map(function (ln) { return ln.trim(); }).filter(Boolean).map(function (ln) {
      return '<p>' + ln.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</p>';
    }).join('');
  }
  function slugify(v) {
    return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  /* khoá thể loại: thường + bỏ dấu (đ→d) + gộp khoảng trắng — “Học đường”,
     “học đường”, “Hoc duong” cùng một khoá, giống CZ.fold ở cz-app.js */
  function genreKey(x) {
    return String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
  }
  /* Thể loại đã có trong thư viện (01/12, mục 2.1): [{ k, name, c }] — nhiều bộ
     xếp trước, rồi theo tên. Dùng để (1) gợi ý trong ô nhập qua datalist
     #dl-genre, (2) sửa lại chữ khi lưu: gõ “học đường” mà thư viện đã có “Học
     đường” thì lưu đúng “Học đường”, nếu không bộ lọc ở trang chủ sẽ hiện hai
     thể loại nhìn giống hệt nhau. exceptSlug = bộ đang sửa (không tự làm chuẩn
     theo chính nó cũng chẳng sao, bỏ đi cho gọn). */
  function genreCatalog(exceptSlug) {
    /* mỗi khoá nhớ MỌI cách viết gặp được kèm số lần; tên đại diện = cách viết
       gặp nhiều nhất, hoà thì ưu tiên bản có chữ hoa (“Ngôn tình” > “ngôn tình”),
       vẫn hoà thì lấy bản gặp trước */
    var map = {}, out = [];
    (S.books || []).forEach(function (b) {
      if (exceptSlug && b.id === exceptSlug) return;
      String(b.genre || '').split(/[,;]+/).forEach(function (x) {
        x = x.replace(/\s+/g, ' ').trim();
        if (!x) return;
        var k = genreKey(x);
        if (!map[k]) { map[k] = { k: k, c: 0, seen: 0, vars: {} }; out.push(map[k]); }
        map[k].c++;
        if (!map[k].vars[x]) map[k].vars[x] = { n: 0, first: map[k].seen++ };
        map[k].vars[x].n++;
      });
    });
    return out.map(function (g) {
      g.name = Object.keys(g.vars).sort(function (a, b) {
        var va = g.vars[a], vb = g.vars[b];
        return (vb.n - va.n) || ((b.match(/[A-Z]/g) || []).length - (a.match(/[A-Z]/g) || []).length) || (va.first - vb.first);
      })[0];
      return g;
    }).sort(function (a, b) { return (b.c - a.c) || a.name.localeCompare(b.name, 'vi'); });
  }
  function fillGenreDatalist() {
    var dl = D.getElementById('dl-genre');
    if (!dl) return;
    /* danh mục chủ trang (settings.genres) đứng trước, rồi tới thể loại đang
       dùng trong thư viện — cùng một khoá thì giữ cách viết đang dùng. */
    var seen = {}, names = [];
    function add(x) {
      x = String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
      if (!x) return;
      var k = genreKey(x);
      if (seen[k]) return;
      seen[k] = 1; names.push(x);
    }
    var st = (typeof REG !== 'undefined' && REG && REG.settings && Array.isArray(REG.settings.genres)) ? REG.settings.genres : [];
    var used = {};
    genreCatalog().forEach(function (g) { used[g.k] = g.name; });
    st.forEach(function (x) { add(used[genreKey(x)] || x); });
    genreCatalog().forEach(function (g) { add(g.name); });
    var html = names.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
    if (dl.dataset.sig !== html) { dl.dataset.sig = html; dl.innerHTML = html; }
  }
  /* ĐỀ XUẤT THỂ LOẠI (§43, 01/12/2026) — “nhập lẹ”: ô Thể loại có nút “Đề xuất” ở góc
     nhãn; bấm ra BẢNG POPUP bên dưới ô với ba hàng nút: “Đã chọn” (đang có trong ô),
     “Đã dùng trong thư viện” (lấy từ dữ liệu thật, nhiều bộ trước, kèm số) và “Gợi ý”
     (danh sách sẵn, chỉ tên chưa có trong thư viện). Bấm một nút = THÊM vào ô (hoặc BỎ
     nếu đang có) — không phải gõ; gõ vẫn có datalist. Ô vẫn là nguồn thật (lưu qua
     metaFromForm), nút chỉ đổi giá trị ô rồi bắn 'change' như người gõ. Các phần người
     đang gõ dở được giữ nguyên, chỉ thêm/bớt theo khoá genreKey. Bảng đóng khi gõ chữ
     (tránh chồng với datalist), khi rời ô, khi bấm ngoài hoặc Esc. Hàng dài hơn 10 nút
     thu gọn còn “＋N khác”. Bảng mở khi vào ô (focus) hoặc bấm nút “Đề xuất”. */
  /* Kho gợi ý cho web Girl Love (29/12/2026) — thay 30 gợi ý chung chung.
     4 nhóm: Girl Love cốt lõi · bối cảnh/phản diện ma thuật · quan hệ & cảm
     xúc · kết thúc · chủ đề. Cùng bộ này được nhúng ở nút “Kho Girl Love”
     trong tab Thể loại của mockup — đổi một bên là phải đổi bên kia. */
  var GENRE_PRESETS = [
    'Girl Love', 'Yuri', 'Bách hợp', 'Đồng tính nữ',
    'Học đường', 'Đại học', 'Văn phòng', 'Đô thị', 'Cổ trang', 'Hiện đại', 'Huyền huyễn', 'Ma thuật', 'Tương lai', 'Mạt thế', 'Hệ thống', 'Trùng sinh', 'Xuyên không',
    'Ngôn tình', 'Lãng mạn', 'Kịch tính', 'Thanh mai trúc mã', 'Yêu thầm', 'Cưới trước yêu sau', 'Giả vờ yêu', 'Hôn nhân hợp đồng', 'Age gap', 'Ngọt sủng', 'Sủng', 'Ngược', 'Healing', 'Tâm lý', 'Nữ cường', 'Tổng tài',
    'HEA', 'BE', 'OE',
    'Hài hước', 'Gia đình', 'Tình bạn', 'Showbiz', 'Thể thao', 'Ẩm thực', 'Âm nhạc', 'Nghệ thuật', 'Bí ẩn', 'Trinh thám', 'Kinh dị', 'Hành động', 'Phiêu lưu', 'Không tưởng'
  ];
  var SG_CAP = 10;
  function genreFieldOf(el) { return el && el.id && /^(nb|eb)-genre$/.test(el.id) && el.tagName === 'INPUT' ? el : null; }
  function splitGenres(v) {
    return String(v == null ? '' : v).split(/[,;]+/).map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  }
  function genreSuggestBox(input, create) {
    var field = input.closest('.field'); if (!field) return null;
    var box = field.querySelector('.sg');
    if (!box && create) {
      field.style.position = 'relative';
      box = D.createElement('div'); box.className = 'sg'; box.id = 'sg-' + input.id; box.dataset.for = input.id; box.hidden = true;
      field.appendChild(box);
      var btn = D.createElement('button'); btn.type = 'button'; btn.className = 'sgt'; btn.dataset.for = input.id;
      btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', box.id);
      btn.innerHTML = (typeof CZ !== 'undefined' && CZ.icon ? CZ.icon('tag') : '') + 'Đề xuất';
      btn.title = 'Đề xuất thể loại — bấm để thêm/bỏ khỏi ô';
      field.appendChild(btn);
    }
    return box;
  }
  function genreSuggestOpen(input, open) {
    var box = genreSuggestBox(input, false); if (!box) return;
    var show = !!open && !!box.innerHTML;
    box.hidden = !show;
    var btn = box.closest('.field').querySelector('.sgt');
    if (btn) btn.setAttribute('aria-expanded', show ? 'true' : 'false');
  }
  /* §43+ (02/12/2026) · hai hàng lấy từ DỮ LIỆU THẬT, không tốn lượt đọc KV:
     · coOccur: thể loại thường ĐI CÙNG những gì đang có trong ô (đếm trên
       S.books, bỏ chính bộ đang sửa);
     · nearMiss: phần gõ chưa khớp thư viện → gợi ý chữ đúng (“Hoc duong” →
       “Học đường”, ≤2 phép sửa trên khoá bỏ dấu). */
  /* slug của BỘ ĐANG SỬA (#eb-genre) để coOccur bỏ chính nó khi đếm */
  function genreFieldSlug(input) {
    if (!input) return '';
    if (input.id === 'eb-genre') return String((S.models && S.models['eb-slug']) || '');
    return input.dataset && input.dataset.slug ? String(input.dataset.slug) : '';
  }
  function coOccur(input) {
    var cur = splitGenres(input.value).map(genreKey);
    if (!cur.length) return [];                 /* ô trống ⇒ rỗng (xem ghi chú đầu mục) */
    var self = genreFieldSlug(input), have = {};
    (S.books || []).forEach(function (b) {
      if (!b || (self && (b.id === self || b.slug === self))) return;
      var gs = splitGenres(b.genre), gk = gs.map(genreKey);
      if (!gk.some(function (k) { return cur.indexOf(k) >= 0; })) return;
      gk.forEach(function (k, i) {
        if (cur.indexOf(k) >= 0) return;
        if (!have[k]) have[k] = { k: k, name: gs[i], c: 0 };
        have[k].c++;
      });
    });
    return Object.keys(have).map(function (k) { return have[k]; })
      .sort(function (a, b) { return (b.c - a.c) || a.name.localeCompare(b.name, 'vi'); });
  }
  function editDist(a, b, max) {                 /* Levenshtein trên chuỗi bỏ dấu */
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var p = [], c, i, j;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      c = [i];
      for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  function nearMiss(input) {
    var names = splitGenres(input.value), used = genreCatalog(), out = [];
    names.forEach(function (n) {
      var k = genreKey(n), best = null;
      if (used.some(function (g) { return g.name === n; })) return;   /* đúng chữ rồi */
      used.forEach(function (g) {
        /* cùng khoá, khác chữ ⇒ gợi ý một bấm cho đúng chữ thư viện */
        if (g.k === k) { if (g.name !== n && (!best || best.d > 0)) best = { d: 0, g: g, kind: 'chữ' }; return; }
        var d = editDist(k, g.k, 2);
        if (d <= 2 && (!best || d < best.d || (d === best.d && !best.kind && g.c > best.g.c))) best = { d: d, g: g, kind: 'typo' };
      });
      if (best) out.push({ from: n, to: best.g.name, d: best.d, kind: best.kind });
    });
    return out;
  }
  /* 09/12/2026 — BẢNG GỢI Ý LÀM LẠI (chủ trang: “còn quá sơ sài và khó xài”).
     Bản cũ chỉ đổ 30 từ vào một hàng chip, KHÔNG tận dụng dữ liệu thật, không
     tìm được, và bảng rộng 620px đè lên các ô phía dưới.
     Bốn việc đã sửa:
       1. Ô TÌM trong bảng (gõ không dấu vẫn khớp) — 30+ chip vẫn tìm được;
       2. hàng “Nổi bật” = thể loại dùng nhiều nhất trong thư viện thật, để bấm;
       3. mỗi chip mang con số số bộ đang dùng, và chip đã chọn hiện “✓”;
       4. bảng hẹp bằng đúng ô nhập (max 420px) và chỉ CAO TỐI ĐA 300px nên
          không che hết ô Couple/18+ bên dưới.
     DÙNG ĐƯỢC KHI THƯ VIỆN TRỐNG: 32 thể loại dưới đây đã phủ đúng thể loại
     truyện của web (ngôn tình · học đường · cổ trang…) nên vẫn bấm chọn được
     ngay từ bộ đầu tiên, không phải gõ tay. */
  function renderGenreSuggest(input) {
    var box = genreSuggestBox(input, true); if (!box) return;
    var opened = String(box.dataset.open || '').split('|');
    var cur = splitGenres(input.value), curK = cur.map(genreKey);
    var used = genreCatalog();
    var usedK = used.map(function (g) { return g.k; });
    /* ô tìm của chính bảng — giữ nguyên chữ đang gõ khi vẽ lại */
    var qEl = box.querySelector('.sgq');
    var query = String((qEl && qEl.value) || '').trim();
    var qk = genreKey(query);
    var hit = function (name) { return !qk || genreKey(name).indexOf(qk) >= 0; };
    /* 08/12/2026 — hàng “Gợi ý” = DANH MỤC CỦA CHỦ TRANG (registry.settings.genres,
       tab Thể loại) đứng trước, rồi tới 32 tên sẵn có. Bản trước chỉ có 32 tên
       cứng ⇒ thể loại chủ trang tự khai (vd “Trinh thám”, “Đam mỹ”) không bao
       giờ xuất hiện để bấm. Danh mục rỗng thì vẫn còn 32 tên, không bao giờ
       trống trơn. */
    var custom = (function () {
      var st = REG.settings && Array.isArray(REG.settings.genres) ? REG.settings.genres : [];
      var out = [], seen = {};
      st.forEach(function (x) {
        x = String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
        if (!x) return;
        var k = genreKey(x);
        if (seen[k] || usedK.indexOf(k) >= 0 || curK.indexOf(k) >= 0) return;
        seen[k] = 1; out.push(x);
      });
      return out;
    })();
    var presets = custom.concat(GENRE_PRESETS.filter(function (p) {
      var k = genreKey(p);
      return usedK.indexOf(k) < 0 && curK.indexOf(k) < 0 && custom.every(function (c) { return genreKey(c) !== k; });
    }));
    var chip = function (name, c, on) {
      return '<button type="button" class="sgc' + (on ? ' on' : '') + '" data-g="' + esc(name) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
        (on ? ' title="Bấm để bỏ khỏi ô"' : ' title="Bấm để thêm vào ô"') + '>' + esc(name) + (c ? '<span class="c">' + c + '</span>' : '') + '</button>';
    };
    var row = function (label, chips) {
      if (!chips.length) return '';
      var isOpen = opened.indexOf(label) >= 0;
      var shown = chips.length > SG_CAP && !isOpen ? chips.slice(0, SG_CAP) : chips;
      var more = chips.length - shown.length;
      return '<div class="sgr" data-row="' + esc(label) + '"><span class="sgl">' + label + (chips.length > SG_CAP ? ' · ' + chips.length : '') + '</span><span class="sgb">' +
        shown.join('') + (chips.length > SG_CAP ? '<button type="button" class="sgx" data-x="' + esc(label) + '" aria-expanded="' + (isOpen ? 'true' : 'false') + '">' +
          (isOpen ? 'Thu gọn' : '＋' + more + ' khác') + '</button>' : '') + '</span></div>';
    };
    /* “Cùng xuất hiện” đứng đầu để bấm tiếp */
    /* lọc theo KHOÁ (bỏ dấu): “ngôn tình” đã chọn thì “Ngôn tình” không gợi lại */
    var co = coOccur(input).filter(function (g) { return curK.indexOf(g.k) < 0; });
    var coK = co.map(function (g) { return g.k; });            /* tránh một tên nằm hai hàng */
    var near = nearMiss(input), nearTo = near.map(function (x) { return genreKey(x.to); });
    /* hàng “Có thể là…”: chỉ hiện khi người gõ CÓ gì đó chưa trùng thư viện */
    var typoRow = near.length
      ? '<div class="sgr" data-row="Có thể là…"><span class="sgl">Có thể là…</span><span class="sgb">' +
        near.map(function (x) {
          return '<button type="button" class="sgf" data-from="' + esc(x.from) + '" data-g="' + esc(x.to) +
            '"><s>' + esc(x.from) + '</s><span class="ar">→</span>' + esc(x.to) + '</button>';
        }).join('') + '</span></div>'
      : '';
    /* 09/12/2026 — ĐẦU BẢNG CHỈ DỰNG MỘT LẦN, phần thân thay riêng.
       Bản vừa rồi gán box.innerHTML cho cả bảng ⇒ mỗi lần gõ trong ô tìm, ô
       input bị xoá và tạo lại ⇒ mất tiêu điểm ⇒ handler focusout đóng bảng ngay
       sau ký tự đầu (đo được: gõ “xyz” là bảng tắt). Nay ô tìm sống ngoài phần
       được vẽ lại. */
    if (!box.querySelector('.sgbody')) {
      box.innerHTML = '<div class="sghead">' +
        '<input class="sgq" type="search" placeholder="Tìm thể loại…" aria-label="Tìm thể loại" autocomplete="off">' +
        '<button type="button" class="sgd" data-act="sg-close" aria-label="Đóng bảng gợi ý">×</button>' +
        '</div><div class="sgbody"></div>';
    }
    var qBox = box.querySelector('.sgq');
    if (qBox && D.activeElement !== qBox && qBox.value !== query) qBox.value = query;
    /* chip đã chọn luôn hiện (kể cả khi đang tìm) để bỏ được ngay */
    var html = row('Đã chọn', cur.map(function (n) { return chip(n, 0, true); }));
    /* 09/12/2026: đếm nút của các hàng GỢI Ý (trừ “Đã chọn”) để biết có gì
       khớp. Bản trước dò cả chuỗi html ⇒ chip “Đã chọn” luôn làm hàm tưởng
       “có khớp”, nên đang chọn sẵn một thể loại mà tìm chữ lạ thì KHÔNG bao
       giờ hiện nút thêm (đo được: tìm “zzzznope” chỉ còn chip đã chọn). */
    var suggestCount = 0;
    html += typoRow; suggestCount += near.length;
    var coShown = co.filter(function (g) { return hit(g.name); });
    suggestCount += coShown.length;
    html += row('Cùng xuất hiện', coShown.map(function (g) { return chip(g.name, g.c, false); }));
    /* 09/12/2026 — BỎ hàng “Nổi bật”: nó là cùng một danh sách với “Đã dùng
       trong thư viện”, chỉ khác cách cắt ⇒ hai hàng gần giống nhau, bảng dài
       mà không thêm thông tin (ảnh chụp cho thấy “Cổ trang 1 / Hài hước 1 /
       Thanh xuân 1” nằm ở cả hai hàng). Nay MỘT hàng, xếp theo số bộ giảm dần
       — thể loại nhiều bộ nhất đứng đầu, đúng ý “nổi bật”. */
    var usedShown = used.filter(function (g) {
      return curK.indexOf(g.k) < 0 && hit(g.name) && coK.indexOf(g.k) < 0 && nearTo.indexOf(g.k) < 0;
    });
    suggestCount += usedShown.length;
    html += row('Đã dùng trong thư viện', usedShown.map(function (g) { return chip(g.name, g.c, false); }));
    var presetShown = presets.filter(hit);
    suggestCount += presetShown.length;
    html += row('Gợi ý', presetShown.map(function (p) { return chip(p, 0, false); }));  /* presets đã loại used+cur */
    if (qk && !suggestCount) {
      html += '<div class="sgr"><span class="sgl">Không có thể loại nào khớp “' + esc(query) + '”</span>' +
        '<span class="sgb"><button type="button" class="sgc" data-g="' + esc(query) + '" title="Thêm đúng chữ đang tìm">＋ Thêm “' + esc(query) + '”</button></span></div>';
    }
    var body = box.querySelector('.sgbody');
    if (body && box.dataset.sig !== html) {
      box.dataset.sig = html;
      body.innerHTML = html || '<div class="sgr"><span class="sgl">Chưa có thể loại nào — gõ để thêm.</span></div>';
    }
    if (box.hidden && box.dataset.show) genreSuggestOpen(input, true);
  }
  /* bấm gợi ý sửa chính tả: thay đúng phần sai, giữ phần khác */
  function fixGenreInField(input, from, to) {
    var fk = genreKey(from), parts = String(input.value || '').split(/[,;]+/);
    var out = [], seen = {};
    parts.forEach(function (x) {
      var t = x.replace(/\s+/g, ' ').trim();
      if (!t) return;
      if (genreKey(t) === fk) t = to;
      var k = genreKey(t);
      if (seen[k]) return;
      seen[k] = 1; out.push(t);
    });
    input.value = out.join(', ');
    renderGenreSuggest(input);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function toggleGenreInField(input, name) {
    var k = genreKey(name), parts = String(input.value || '').split(/[,;]+/).map(function (x) { return x.trim(); });
    /* giữ nguyên các phần người gõ dở (không trùng khoá), bỏ phần trùng, rồi thêm mới vào CUỐI */
    var keep = parts.filter(function (x) { return x && genreKey(x) !== k; });
    if (!parts.some(function (x) { return x && genreKey(x) === k; })) keep.push(name);
    input.value = keep.join(', ');
    renderGenreSuggest(input);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function genreSuggestToggle(input, force) {
    var box = genreSuggestBox(input, true); if (!box) return;
    var open = force == null ? !!box.hidden : !!force;   /* tính TRƯỚC khi vẽ lại (vẽ lại có thể tự mở) */
    box.dataset.show = open ? '1' : '';
    renderGenreSuggest(input);
    genreSuggestOpen(input, open);
  }
  window.__czGenreCatalog = genreCatalog;
  window.__czMetaFromForm = metaFromForm;
  function touch(reg, note) {
    reg.rev = nowStamp();
    reg.source = { synced: new Date().toISOString(), note: note || 'sửa từ admin ssochuz (giao diện mới)' };
    return reg;
  }
  function replaceArr(a, items) { a.length = 0; items.forEach(function (x) { a.push(x); }); }
  function esc(s) { return M.esc(s); }
  function val(id) { var e = D.getElementById(id); return e ? String(e.value || '') : ''; }
  function checked(id) { var e = D.getElementById(id); return !!(e && e.checked); }
  function say(msg, kind) { M.toast(msg, kind || 'ok'); }
  function fail(e) { say('Lỗi: ' + ((e && e.message) || String(e)), 'bad'); }
  function go(route) { M.navigate(route); }
  function guard(fn) { return function () { Promise.resolve().then(fn).catch(fail); }; }
  var WRAPPED = false;
  var SAMPLE_CLEARED = false;

  /* Vòng 12: dọn sạch seed prototype ngay tại boot() trước render đầu tiên. */
  function clearPrototypeSeed() {
    if (SAMPLE_CLEARED) return;
    SAMPLE_CLEARED = true;
    S.books = []; S.chapters = []; S.activeChapter = 0; S.editorSeed = '<p></p>';
    S.votes = []; S.comments = []; S.reports = []; S.slides = []; S.schedule = [];
    S.picked = []; S.selectedBook = null; S.chapterBook = null;
    S.savedAt = ''; S.chapterAt = ''; S.hpNote = ''; S.hpText = ''; S.hpHref = '';
    S.migrateResult = ''; S.demoOpen = false;
    /* Vòng 13: counter KV thật, renderTopbar() đọc để vẽ chip. */
    S.kvWrites = 0; S.kvReads = 0;
    S.couples = { nb: [''], eb: [''] };
    /* Vòng 21: seed danh mục mẫu (7 tên Girl Love…) chỉ để prototype mockup
       có nội dung — bản thật boot bằng dữ liệu KV, không mang theo 7 tên giả. */
    S.genreList = []; S.genreVariants = 0; S.genreVarSel = new Set();
    delete S.models['gf-new'];
    var zeroRows = [['—', 0], ['—', 0], ['—', 0], ['—', 0], ['—', 0]];
    ['reads', 'likes', 'voters', 'today'].forEach(function (k) {
      replaceArr(M.SAMPLE_STATS[k], zeroRows.map(function (r) { return r.slice(); }));
    });
    replaceArr(M.SAMPLE_METRICS, [
      { n: '0', k: 'Bộ truyện', s: 'KV' },
      { n: '0', k: 'Chương đã đăng', s: 'KV' },
      { n: '0', k: 'Gắn 18+', s: 'KV' },
      { n: '0', k: 'Thiếu thông tin', s: 'KV' },
      { n: '0', k: 'Quota ghi hôm nay', s: 'KV' },
      { n: '0', k: 'Lượt đọc KV hôm nay', s: 'KV' }
    ]);
    replaceArr(M.SAMPLE_ISSUES, []);
    replaceArr(M.SAMPLE_LOGS, []);
    replaceArr(M.SAMPLE_NOTIFS, []);
    replaceArr(M.SAMPLE_READS, [0]);
  }

  /* Mỗi lần render: ép bảng demo luôn ĐÓNG + RỖNG. Dù còn sót một
     data-act="demo" nào đó trong tương lai, panel không bao giờ hiện. */
  function redraw() {
    S.demoOpen = false;
    /* Chip KV phải hiện writesToday thật, không phải hằng 120/1000 của prototype. */
    S.kvWrites = WRITES; S.kvReads = READS;
    var demo = D.getElementById('demo');
    if (demo) { demo.hidden = true; if (demo.innerHTML) demo.innerHTML = ''; }
    if (WRAPPED) window.render(); else M.render();
  }
  function findMeta(slug) {
    return (Array.isArray(REG.lib) ? REG.lib : []).find(function (m) { return !!m && m.slug === slug; });
  }
  function titleOf(slug) { var m = findMeta(slug); return m ? (m.title || slug) : slug; }
  function couplesOf(m) { return Array.isArray(m.couples) && m.couples.length ? m.couples.join(', ') : (m.couple || ''); }
  function metaToBook(m, i) {
    return {
      id: m.slug, slug: m.slug, t: m.title || m.slug || '', a: m.author || '', c: couplesOf(m),
      st: m.status || 'Đang cập nhật', pub: m.pubStatus || 'published', vis: m.visibility || 'public',
      lock: !!m.lock, adult: !!m.is18, ch: Number(m.chapters) || 0, d: m.updated || '',
      cv: (i % 6) + 1, miss: !m.thumb, thumb: m.thumb || '', year: m.year || '',
      genre: Array.isArray(m.genre) ? m.genre.join(', ') : (m.genre || ''),
      syn: m.synFull || m.syn || ''
    };
  }

  /* ---------------- 2 · Worker API (theo src/admin/api.js) ---------------- */
  CFG.base = norm(lsGet('cz_kv_api'));
  CFG.key = ssGet('cz_kv_key');

  function classify(e) {
    var st = e && (e.status || e.httpStatus);
    var msg = String((e && e.message) || e || '');
    if (st === 401 || st === 403 || /unauthor|forbidden|admin_key|sai.*kho/i.test(msg)) return 'badkey';
    return 'workererr';
  }
  function setConn(c) { if (S.conn === c) return; S.conn = c; try { redraw(); } catch (e) {} }
  function setQuota() {
    S.quota = WRITES >= 1000 ? 'blocked' : WRITES >= 950 ? 'bad' : WRITES >= 800 ? 'warn' : 'ok';
    S.kvWrites = WRITES; S.kvReads = READS;
  }
  function ensureOnline() {
    if (S.conn !== 'online' || !CFG.key) {
      say('Cần nối Worker bằng ADMIN_KEY để ghi dữ liệu thật.', 'bad');
      return false;
    }
    return true;
  }

  async function apiCall(path, opts) {
    opts = opts || {};
    if (!CFG.base) throw new Error('Chưa có URL Worker — vào Đăng nhập / nối Worker.');
    /* Chỉ gửi header nằm trong access-control-allow-headers của worker/cms.js; dùng cache:'no-store'. */
    var headers = {};
    var hasBody = opts.body !== undefined && opts.body !== null;
    if (hasBody && !(opts.body instanceof FormData)) headers['content-type'] = 'application/json';
    if (opts.auth !== false && CFG.key) headers['x-admin-key'] = CFG.key;
    if (opts.importMode) headers['x-import-mode'] = opts.importMode;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var ms = opts.timeout || 12000, timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms) : null;
    try {
      var res = await fetch(CFG.base + path, {
        method: opts.method || 'GET', headers: headers, cache: 'no-store', mode: 'cors',
        signal: ctrl ? ctrl.signal : undefined,
        body: !hasBody ? undefined : (headers['content-type'] === 'application/json' ? JSON.stringify(opts.body) : opts.body)
      });
      var ct = res.headers && res.headers.get ? (res.headers.get('content-type') || '') : '';
      var data = ct.indexOf('application/json') >= 0 ? await res.json().catch(function () { return {}; }) : await res.text().catch(function () { return ''; });
      if (!res.ok || (data && data.ok === false)) {
        var err = new Error((data && data.error) || ('HTTP ' + res.status));
        err.status = res.status; err.payload = data;
        throw err;
      }
      return data;
    } catch (e) {
      if (e && e.name === 'AbortError') { e = new Error('Hết thời gian chờ Worker tại ' + CFG.base); e.kind = 'network'; }
      else if (/Failed to fetch|NetworkError|Load failed/i.test(String((e && e.message) || e))) {
        e = new Error('Không nối được Worker tại ' + CFG.base + ' — trình duyệt chặn request (preflight CORS / CSP connect-src), URL sai hoặc Worker chưa deploy. Mở tab Network để thấy lý do cụ thể.');
        e.kind = 'network';
      }
      throw e;
    } finally { if (timer) clearTimeout(timer); }
  }

  /* ---------------- 3 · đổ dữ liệu thật vào state ---------------- */
  function hydrate(reg) {
    REG = reg || { lib: [] };
    /* Bỏ dòng rác (null/không slug): metaToBook(null), findMeta() từng ném TypeError khi mở /admin. */
    var lib = (Array.isArray(REG.lib) ? REG.lib : []).filter(function (m) {
      return !!m && typeof m === 'object' && !Array.isArray(m) && String(m.slug || '').trim() !== '';
    });
    REG.lib = lib;      /* findMeta/titleOf đọc REG.lib — để nguyên dòng rác là ném lỗi */
    S.books = lib.map(metaToBook);
    /* đổi bộ/thư viện ⇒ danh mục thể loại cũng phải vẽ lại (tab Thể loại) */
    try { syncGenreState(); } catch (e) { fillGenreDatalist(); }
    var choice = (Array.isArray(REG.editorChoice) && REG.editorChoice.length)
      ? REG.editorChoice
      : ((REG.settings && Array.isArray(REG.settings.editorChoice)) ? REG.settings.editorChoice : []);
    S.picked = choice.map(function (x) { return typeof x === 'string' ? x : ((x && x.slug) || ''); })
      .filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    clearPrototypeSeed();
    if (!S.selectedBook || !S.books.some(function (b) { return b.id === S.selectedBook; }))
      S.selectedBook = S.books.length ? S.books[0].id : null;
    if (S.selectedBook) window.initEditModels(M.getBook(S.selectedBook));
    S.models['st-slug'] = S.books.length ? S.books[0].id : '';
    S.chapterBook = BOOK_SLUG || S.selectedBook;

    var slides = Array.isArray(REG.slides) ? REG.slides : [];
    S.slides = slides.filter(function (x) { return !!x && (typeof x === 'string' || typeof x === 'object'); }).slice(0, 8).map(function (x) {
      return { b: (typeof x === 'string' ? x : (x && x.slug) || ''), r: (x && (x.reason || x.note)) || '' };
    });
    var sch = (REG.schedule && Array.isArray(REG.schedule.items)) ? REG.schedule.items : [];
    /* dòng lịch rác (null, số, object rỗng) không dẫn được tới bộ nào, lại làm
       realSaveHomepage() từ chối lưu (“thiếu thứ hoặc bộ”) ⇒ bỏ ngay từ hydrate.
       Dòng CHỈ có title là dạng syncBlogger ghi ra (trang chủ ghép bộ theo tên),
       giữ lại kèm title để bấm Lưu không xoá mất lịch cũ. */
    S.schedule = sch.filter(function (x) {
      return !!x && typeof x === 'object' &&
        (String(x.slug || '').trim() !== '' || String(x.title || '').trim() !== '');
    }).map(function (x) {
      /* detail là GHI CHÚ (thường rỗng); title là TÊN BỘ — trước đây gộp
         title vào ô ghi chú rồi ghi ngược lại vào KV. */
      return { d: x.days || x.day || '', b: x.slug || '', c: x.detail || x.note || '',
        t: x.slug ? '' : (x.title || '') };
    });
    window.hpSortSchedule(S.schedule); // Lấy mốc hoàn tác sau khi xếp lịch cũ theo thứ.
    var ann = (REG.settings && REG.settings.announcement) || {};
    S.hpNote = (REG.schedule && REG.schedule.note) || '';
    S.hpText = ann.text || ''; S.hpHref = ann.href || '';
    /* Gán SAU khi đã đọc ann: trước đây gán trước nên 2 ô luôn rỗng dù KV có
       nội dung thông báo, và công tắc banner luôn tắt. */
    S.models['hp-text'] = S.hpText;
    S.models['hp-href'] = S.hpHref;
    S.models['hp-banner'] = !!ann.enabled;
    S.models['hp-note'] = S.hpNote;
    /* Vòng 17: trang chủ sửa tại chỗ rồi lưu MỘT lần, nên cần mốc “đã lưu”
       để biết khi nào có thay đổi chưa ghi và nút Hoàn tác quay về đâu.
       `hpKeep` là bản sao của đúng dữ liệu KV vừa nạp. */
    try {
      S.hpBase = window.hpSnapshot ? window.hpSnapshot() : null;
      S.hpKeep = S.hpBase ? JSON.parse(S.hpBase) : null;
    } catch (e) { S.hpBase = null; S.hpKeep = null; }
    S.migrateResult = '';

    var totalCh = lib.reduce(function (n, m) { return n + (Number(m.chapters) || 0); }, 0);
    var adult = lib.filter(function (m) { return !!m.is18; }).length;
    var missing = lib.filter(function (m) { return !m.thumb || !(m.synFull || m.syn); }).length;
    replaceArr(M.SAMPLE_METRICS, [
      { n: String(lib.length), k: 'Bộ truyện', s: 'KV' },
      { n: String(totalCh), k: 'Chương đã đăng', s: 'KV' },
      { n: String(adult), k: 'Gắn 18+', s: 'KV' },
      { n: String(missing), k: 'Thiếu thông tin', s: 'KV' },
      { n: String(WRITES), k: 'Quota ghi hôm nay', s: 'KV' },
      { n: String(READS), k: 'Lượt đọc KV hôm nay', s: 'KV' }
    ]);
    var issues = [], seen = Object.create(null);
    lib.forEach(function (m) {
      if (seen[m.slug]) issues.push({ t: 'Slug trùng', b: m.title, slug: m.slug, d: m.slug, reg: '', lv: 'bad' });
      seen[m.slug] = 1;
      if (!m.thumb) issues.push({ t: 'Thiếu bìa', b: m.title, slug: m.slug, d: 'chưa có thumb', reg: '', lv: 'warn' });
      if (!(m.synFull || m.syn)) issues.push({ t: 'Thiếu mô tả', b: m.title, slug: m.slug, d: 'chưa có syn', reg: '', lv: 'warn' });
      if (!(Number(m.chapters) > 0)) issues.push({ t: 'Chưa có chương', b: m.title, slug: m.slug, d: '0 chương', reg: '', lv: 'warn' });
    });
    /* Vòng 18b: mỗi dòng phải mang SLUG (để nút “Sửa” mở đúng bộ) và ô
       registry/book TÁCH RIÊNG — trước đây nhồi một chuỗi “chapters = 0” rồi
       tách bằng dấu “·” nên cột Book luôn “—”, người quản lý không biết
       registry ghi 0 hay book thật sự 0 chương. */
    issues.forEach(function (x) { x.reg = x.d; x.book = ''; });
    replaceArr(M.SAMPLE_ISSUES, issues.slice(0, 60));
    /* Nạp số chương THẬT của book ngay sau khi có registry (nền, không chặn vẽ
       màn hình) — trước đây cột Book luôn “—” nên không ai thấy lệch. */
    try { setTimeout(function () { loadIssueBooks(); }, 0); } catch (e) {}
  }

  /* Đối chiếu registry ↔ book thật: chỉ hỏi những bộ ĐANG có vấn đề, chạy nền
     để bảng hiện ngay. Kết quả ghi vào issues.book rồi vẽ lại bảng. */
  var ISSUE_BOOKS = {};      /* slug → số chương thật | 'missing' */
  function loadIssueBooks() {
    var slugs = [];
    (M.SAMPLE_ISSUES || []).forEach(function (x) { if (x.slug && slugs.indexOf(x.slug) < 0) slugs.push(x.slug); });
    if (!slugs.length) return Promise.resolve();
    return Promise.allSettled(slugs.slice(0, 24).map(function (slug) {
      return apiCall('/api/book/' + encodeURIComponent(slug)).then(function (b) {
        var n = b && Array.isArray(b.chapters) ? b.chapters.length : (b && Number(b.count)) || 0;
        ISSUE_BOOKS[slug] = n;
        (M.SAMPLE_ISSUES || []).forEach(function (x) {
          if (x.slug !== slug) return;
          x.book = n + ' chương';
          if (n > 0 && x.t === 'Chưa có chương') x.note = 'registry ghi 0 nhưng book có ' + n;
        });
      }).catch(function (e) {
        ISSUE_BOOKS[slug] = 'missing';
        (M.SAMPLE_ISSUES || []).forEach(function (x) { if (x.slug === slug) x.book = 'chưa có book'; });
      });
    })).then(function () { try { redraw(); } catch (e) {} });
  }
  window.__czIssueBooks = function () { return ISSUE_BOOKS; };
  /* Tab Cài đặt cần thấy tình trạng kho KV ngay (khối “Sức khoẻ KV”). */
  window.__czKv = function () { return KVINFO; };
  /* 1.29.0 — số liệu đang nằm ở KV hay Durable Object. Khối “Số liệu: KV hay
     Durable Object” trong tab Cài đặt đọc state này; null = chưa hỏi lần nào. */
  var DOINFO = null;
  window.__czDo = function () { return DOINFO; };
  function loadDo() {
    /* CÁI BẪY: /api/admin/do-health trả HTTP 200 kèm ok:false khi CHƯA bật
       binding hoặc DO không trả lời — đó là câu trả lời HỢP LỆ (đường lùi),
       không phải lỗi. apiCall lại ném khi data.ok === false, nên .catch cũ
       biến “chưa bật DO” thành null ⇒ nút “Kiểm tra DO” báo “Không đọc được
       trạng thái”, và khối Cài đặt không bao giờ thấy bound:false. Vì vậy:
       đọc payload của lỗi nếu có, và chỉ coi là null khi thật sự không có. */
    return apiCall('/api/admin/do-health').then(function (r) {
      DOINFO = r || null;
      return DOINFO;
    }).catch(function (e) {
      var p = e && e.payload;
      if (p && typeof p === 'object' && (p.bound === false || p.bound === true)) {
        DOINFO = p;
        return DOINFO;
      }
      DOINFO = null;
      return null;
    });
  }

  window.__CZ_REAL_EDITOR__ = true;
  var FORCE_EDITOR_SEED = false;
  /* PUT chương đang bay ⇒ chặn bấm lần nữa: hai PUT chồng nhau ghi đè nhau
     và đốt quota (1.000 lượt/ngày) vô ích. */
  var CH_PUT_BUSY = false;
  function chPutBusy() {
    if (!CH_PUT_BUSY) return false;
    say('Đang ghi lên KV — chờ thao tác trước hoàn tất rồi bấm lại.', 'info');
    return true;
  }
  /* PUT đang bay ⇒ khóa nút bấm (giao diện nói thật). Nút đang disabled
     sẵn (hết chương để xoá…) giữ nguyên. */
  var CH_PUT_LOCK_ACTS = ['save-chapter', 'publish-chapter', 'chapter-add', 'chapter-delete', 'chapter-move', 'import-yes'];
  function setChapterPutLock(on) {
    CH_PUT_BUSY = !!on;
    CH_PUT_LOCK_ACTS.forEach(function (act) {
      var list = D.querySelectorAll('[data-act="' + act + '"]');
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (on) {
          if (!b.disabled) { b.disabled = true; b.setAttribute('data-ch-lock', '1'); }
        } else if (b.getAttribute('data-ch-lock') === '1') {
          b.disabled = false; b.removeAttribute('data-ch-lock');
        }
      }
    });
  }
  var DIRTY_CHAPTER = false;
  var DRAFT_SAVED_AT = '';
  var LAST_EDITOR_RANGE = null;
  var EDITOR_AUTOSAVE_TIMER = null;
  var PENDING_IMPORT = null;
  /* Trạng thái TẢI BỘ cho tab Chương. Trước đây loadBook() chỉ reject rồi im
     lặng: bộ 404/500 vẫn hiện khung soạn của bộ CŨ (hoặc rỗng) nên người sửa
     tưởng đang sửa đúng bộ. Giờ mỗi lần tải đều ghi lại kết quả để khung
     chương dựng được thông báo + nút Thử lại. */
  var CHAPTER_LOAD = { slug: '', status: 'idle', error: '', missing: false, at: '' };
  window.__czChapterLoad = function () { return CHAPTER_LOAD; };

  /* ==========================================================================
     TRÌNH SOẠN CHƯƠNG & XEM TRƯỚC ĐỘC GIẢ (chuẩn truyen.html + sanitize.js)
     ========================================================================== */
  function toSetMap(csv) {
    var m = {};
    csv.split(',').forEach(function (k) { m[k] = 1; });
    return m;
  }
  function boxFromHtml(html) {
    var tmpl = D.createElement('template');
    tmpl.innerHTML = String(html || '');
    var box = D.createElement('div');
    box.appendChild(tmpl.content.cloneNode(true));
    return box;
  }
  var SAFE_EDITOR_TAGS = toSetMap('p,div,span,br,hr,b,strong,i,em,u,s,strike,del,ins,mark,small,sub,sup,code,pre,q,cite,abbr,time,blockquote,ul,ol,li,dl,dt,dd,a,img,figure,figcaption,picture,source,video,audio,table,caption,thead,tbody,tfoot,tr,th,td,h1,h2,h3,h4,h5,h6,details,summary');
  var DROP_EDITOR_TAGS = toSetMap('script,style,template,iframe,frame,frameset,noframes,noscript,object,embed,applet,param,form,input,button,select,option,optgroup,textarea,label,fieldset,legend,link,meta,base,title,head,html,body,svg,math,dialog,marquee,blink,portal');
  /* aria-hidden+spellcheck (30/12/2026): đúng 2 attr của .sc-chat mà worker/src/shared/sanitize.js đã giữ từ a118 — cho icon `‹` và trình soạn; KHÔNG mở thêm gì. */
  var SAFE_EDITOR_ATTRS = toSetMap('class,style,title,dir,lang,align,href,target,rel,src,srcset,sizes,alt,width,height,loading,decoding,colspan,rowspan,scope,start,reversed,type,cite,datetime,controls,poster,open,aria-hidden,spellcheck,data-original-height,data-original-width');
  var WIDGET_CLS_RE = /(^|\s)(pagination-container|pagination|page-nav|pagenav|pager|paging)(\s|$)/i;
  var BLOCK_CHILD_SEL = 'div,p,ul,ol,blockquote,table,figure,h1,h2,h3,h4,h5,h6,pre,hr,details';

  function safeEditorUrl(raw) {
    var v = String(raw == null ? '' : raw).replace(/[\u0000-\u001F\u007F\s]+/g, '').trim();
    if (!v) return '';
    if (/^(https?:|mailto:|tel:|\/\/)/i.test(v)) return String(raw).trim();
    if (/^[#/?]/.test(v) || /^\.{0,2}\//.test(v)) return String(raw).trim();
    return '';
  }
  function safeEditorSrcset(raw) {
    return String(raw == null ? '' : raw).split(',').map(function (p) {
      var piece = String(p).trim();
      var m = piece.match(/^(\S+)(\s+[\d.]+[wx])?$/);
      if (!m || !safeEditorUrl(m[1])) return '';
      return m[1] + (m[2] || '');
    }).filter(Boolean).join(', ');
  }
  function safeEditorStyle(raw, fromPaste) {
    var v = String(raw == null ? '' : raw).replace(/\/\*[\s\S]*?\*\//g, ' ');
    if (!v.trim()) return '';
    if (/expression\s*\(|javascript:|vbscript:|-moz-binding|behaviou?r\s*:|@import|@charset/i.test(v)) return '';
    if (fromPaste) {
      var align = v.match(/text-align\s*:\s*(center|right|left|justify)/i);
      return align ? ('text-align: ' + align[1].toLowerCase()) : '';
    }
    v = v.replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, function (_, q, u) {
      var ok = safeEditorUrl(u);
      return ok ? ('url(' + q + ok + q + ')') : '';
    });
    v = v.replace(/\bposition\s*:\s*fixed/gi, 'position:static').replace(/[\u0000-\u001F\u007F]/g, ' ');
    return v.replace(/\s+/g, ' ').trim();
  }
  function cleanInertNode(parent, opts) {
    opts = opts || {};
    Array.prototype.slice.call(parent.childNodes).forEach(function (ch) {
      if (ch.nodeType === 8) { ch.remove(); return; }
      if (ch.nodeType !== 1) return;
      var tag = (ch.tagName || '').toLowerCase();
      if (DROP_EDITOR_TAGS[tag]) { ch.remove(); return; }
      var cls = ch.getAttribute('class') || '';
      if (WIDGET_CLS_RE.test(cls)) { ch.remove(); return; }
      if (opts.fromPaste && (tag === 'b' || tag === 'strong')) {
        var bSt = ch.getAttribute('style') || '';
        if (/font-weight\s*:\s*(normal|400)\b/i.test(bSt) || /^docs-internal-guid/i.test(ch.getAttribute('id') || '')) {
          cleanInertNode(ch, opts);
          while (ch.firstChild) parent.insertBefore(ch.firstChild, ch);
          ch.remove();
          return;
        }
      }
      if (opts.fromPaste && tag === 'span') {
        var spSt = ch.getAttribute('style') || '';
        cleanInertNode(ch, opts);
        var wrapTags = [];
        if (/font-weight\s*:\s*(bold|[6-9]00)\b/i.test(spSt)) wrapTags.push('strong');
        if (/font-style\s*:\s*italic\b/i.test(spSt)) wrapTags.push('em');
        if (/text-decoration[^;]*underline/i.test(spSt)) wrapTags.push('u');
        if (/text-decoration[^;]*line-through/i.test(spSt)) wrapTags.push('s');
        if (wrapTags.length) {
          var outer = D.createElement(wrapTags[0]), inner = outer;
          for (var wi = 1; wi < wrapTags.length; wi++) {
            var nxt = D.createElement(wrapTags[wi]);
            inner.appendChild(nxt); inner = nxt;
          }
          while (ch.firstChild) inner.appendChild(ch.firstChild);
          parent.replaceChild(outer, ch);
        } else {
          while (ch.firstChild) parent.insertBefore(ch.firstChild, ch);
          ch.remove();
        }
        return;
      }
      if (tag === 'center') {
        var cp = D.createElement('p');
        cp.setAttribute('style', 'text-align: center');
        while (ch.firstChild) cp.appendChild(ch.firstChild);
        parent.replaceChild(cp, ch);
        ch = cp; tag = 'p';
      } else if (tag === 'font') {
        var sp = D.createElement('span');
        while (ch.firstChild) sp.appendChild(ch.firstChild);
        parent.replaceChild(sp, ch);
        ch = sp; tag = 'span';
      }
      cleanInertNode(ch, opts);
      if (!SAFE_EDITOR_TAGS[tag]) {
        while (ch.firstChild) parent.insertBefore(ch.firstChild, ch);
        ch.remove();
        return;
      }
      Array.prototype.slice.call(ch.attributes).forEach(function (at) {
        var n = at.name.toLowerCase(), v = at.value;
        if (n.indexOf('on') === 0 || !SAFE_EDITOR_ATTRS[n]) { ch.removeAttribute(at.name); return; }
        if (n === 'href' || n === 'src' || n === 'poster' || n === 'cite') {
          var u = safeEditorUrl(v);
          if (!u) ch.removeAttribute(at.name); else ch.setAttribute(n, u);
          return;
        }
        if (n === 'srcset') {
          var ss = safeEditorSrcset(v);
          if (!ss) ch.removeAttribute(at.name); else ch.setAttribute('srcset', ss);
          return;
        }
        if (n === 'style') {
          var stv = safeEditorStyle(v, opts.fromPaste);
          if (!stv) ch.removeAttribute('style'); else ch.setAttribute('style', stv);
          return;
        }
        if (n === 'target') {
          if (!/^_(blank|self|parent|top)$/i.test(v)) ch.removeAttribute('target');
          else ch.setAttribute('target', v.toLowerCase());
          return;
        }
        if (n === 'align' && !/^(left|center|right|justify)$/i.test(v)) ch.removeAttribute('align');
      });
      if (tag === 'a' && ch.getAttribute('target') === '_blank' && !ch.getAttribute('rel')) {
        ch.setAttribute('rel', 'noopener noreferrer');
      }
    });
  }
  function realSanitizeEditorHtml(html, opts) {
    var src = String(html == null ? '' : html);
    if (!src) return '';
    var tmpl = D.createElement('template');
    tmpl.innerHTML = src;
    cleanInertNode(tmpl.content, opts);
    var holder = D.createElement('div');
    holder.appendChild(tmpl.content.cloneNode(true));
    return holder.innerHTML;
  }
  function rewriteImgForEditor(html) {
    var out = String(html || '');
    if (!CFG.base) return out;
    return out.replace(/(\bsrc\s*=\s*['"])\/api\/img\//gi, '$1' + CFG.base + '/api/img/');
  }
  function rewriteImgForStorage(html) {
    var out = String(html || '');
    if (CFG.base) out = out.split(CFG.base + '/api/img/').join('/api/img/');
    return out;
  }
  var KEEP_MEDIA_SEL = 'img,picture,source,video,audio,hr,table,figure,ul,ol,blockquote,pre,details,h1,h2,h3,h4,h5,h6';
  var DOUBLE_BR_RE = /(?:<br\s*\/?>(?:\s|&nbsp;|\u00a0)*){2,}/i;
  var DOUBLE_BR_SPLIT = /(?:<br\s*\/?>(?:\s|&nbsp;|\u00a0)*){2,}/gi;
  var BLK_TAG_RE = /^(div|p|ul|ol|li|blockquote|table|figure|h[1-6]|pre|hr|details)$/i;
  function isWsNode(n) {
    return !!(n && n.nodeType === 3 && !String(n.nodeValue || '').replace(/[\s\u00a0\u200b\ufeff]+/g, ''));
  }
  /* Khối chat (.sc-chat) do composer dựng — coi như MỘT phần tử không thể tách:
     mọi nhánh chuẩn hoá (div→p, bỏ spacer, tách <br>…) phải bỏ qua nó và mọi
     thứ bên trong, đúng tinh thần cz-story.js đã làm ở trang đọc. */
  function inChatBlock(el) { return !!(el && el.closest && el.closest('.sc-chat')); }
  function isSpacerBlock(el) {
    if (!el || el.nodeType !== 1) return false;
    var tg = (el.tagName || '').toLowerCase();
    if (tg !== 'p' && tg !== 'div') return false;
    if (inChatBlock(el)) return false;
    if (el.classList && (el.classList.contains('ch-sep') || el.classList.contains('chat-container') || el.classList.contains('msg'))) return false;
    if (el.querySelector(KEEP_MEDIA_SEL)) return false;
    return !String(el.textContent || '').replace(/[\s\u00a0\u200b\ufeff]+/g, '');
  }
  function copyBlockAttrs(srcEl, dstEl) {
    if (srcEl.className) dstEl.className = srcEl.className;
    var st = srcEl.getAttribute('style');
    if (st) dstEl.setAttribute('style', st);
    var al = srcEl.getAttribute('align');
    if (al) dstEl.setAttribute('align', al);
  }
  function normalizeBlocksInContainer(box) {
    Array.prototype.slice.call(box.querySelectorAll('hr')).forEach(function (hr) {
      if (!hr.parentNode) return;
      var sp = D.createElement('p');
      sp.className = 'ch-sep';
      sp.textContent = '✦';
      hr.parentNode.replaceChild(sp, hr);
    });
    if (!box.querySelector(BLOCK_CHILD_SEL) && DOUBLE_BR_RE.test(box.innerHTML)) {
      box.innerHTML = box.innerHTML.split(DOUBLE_BR_SPLIT).map(function (s) { return s.trim(); }).filter(Boolean)
        .map(function (s) { return '<p>' + s + '</p>'; }).join('');
    }
    Array.prototype.slice.call(box.querySelectorAll('p,div')).forEach(function (el) {
      if (!el.parentNode) return;
      if (inChatBlock(el)) return;
      if (el.classList && (el.classList.contains('chat-container') || el.classList.contains('msg') || el.classList.contains('ch-sep'))) return;
      if (el.querySelector(BLOCK_CHILD_SEL) || el.querySelector('img,video,audio,picture,figure,table')) return;
      if (DOUBLE_BR_RE.test(el.innerHTML)) {
        var frag = D.createDocumentFragment();
        el.innerHTML.split(DOUBLE_BR_SPLIT).map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (part) {
          var p = D.createElement('p');
          copyBlockAttrs(el, p);
          p.innerHTML = part;
          frag.appendChild(p);
        });
        el.parentNode.replaceChild(frag, el);
      }
    });
    Array.prototype.slice.call(box.querySelectorAll('div')).reverse().forEach(function (d) {
      if (!d.parentNode) return;
      if (inChatBlock(d)) return;
      if (d.classList && (d.classList.contains('chat-container') || d.classList.contains('msg'))) return;
      if (isSpacerBlock(d)) { d.remove(); return; }
      if (!d.querySelector(BLOCK_CHILD_SEL)) {
        var p = D.createElement('p');
        copyBlockAttrs(d, p);
        while (d.firstChild) p.appendChild(d.firstChild);
        d.parentNode.replaceChild(p, d);
      } else if (!d.getAttribute('class') && !d.getAttribute('style') && !d.getAttribute('align')) {
        var onlyBlk = Array.prototype.every.call(d.childNodes, function (c) {
          return isWsNode(c) || (c.nodeType === 1 && (c.tagName === 'BR' || BLK_TAG_RE.test(c.tagName)));
        });
        if (onlyBlk) {
          var par = d.parentNode;
          while (d.firstChild) par.insertBefore(d.firstChild, d);
          d.remove();
        }
      }
    });
    Array.prototype.slice.call(box.querySelectorAll('br')).forEach(function (br) {
      if (!br.parentNode) return;
      if (inChatBlock(br)) return;
      var prev = br.previousSibling; while (prev && isWsNode(prev)) prev = prev.previousSibling;
      var next = br.nextSibling; while (next && isWsNode(next)) next = next.nextSibling;
      if ((prev && prev.nodeType === 1 && BLK_TAG_RE.test(prev.tagName)) || (next && next.nodeType === 1 && BLK_TAG_RE.test(next.tagName))) br.remove();
    });
    Array.prototype.slice.call(box.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6')).forEach(function (el) {
      if (inChatBlock(el)) return;
      while (el.firstChild && (isWsNode(el.firstChild) || (el.firstChild.nodeType === 1 && el.firstChild.tagName === 'BR'))) {
        if (isWsNode(el.firstChild) && el.firstChild.nextSibling && el.firstChild.nextSibling.tagName !== 'BR') break;
        el.removeChild(el.firstChild);
      }
      while (el.lastChild && (isWsNode(el.lastChild) || (el.lastChild.nodeType === 1 && el.lastChild.tagName === 'BR'))) {
        if (isWsNode(el.lastChild) && el.lastChild.previousSibling && el.lastChild.previousSibling.tagName !== 'BR') break;
        el.removeChild(el.lastChild);
      }
    });
    Array.prototype.slice.call(box.querySelectorAll('p,div')).reverse().forEach(function (el) {
      if (isSpacerBlock(el)) el.remove();
    });
    var hasBlock = !!box.querySelector(BLOCK_CHILD_SEL);
    if (!hasBlock && (box.textContent || '').trim()) {
      var wrap = D.createElement('p');
      while (box.firstChild) wrap.appendChild(box.firstChild);
      box.appendChild(wrap);
    }
    var sepRawRe = /^(?:(?:\*(?:\s*\*){2,})|(?:•(?:\s*•){2,})|(?:·(?:\s*·){2,})|(?:[-–―−─━_~=](?:\s*[-–―−─━_~=]){2,})|(?:[—⸺](?:\s*[—⸺])+)|⸻+|✦)$/u;
    var sepDefRe = /^(?:(?:•(?:\s*•)*)|(?:·(?:\s*·)*)|(?:\*(?:\s*\*){2,})|(?:[-–―−─━_~=](?:\s*[-–―−─━_~=]){2,})|(?:[—⸺](?:\s*[—⸺])+)|⸻+|✦)?$/u;
    Array.prototype.slice.call(box.querySelectorAll('p')).forEach(function (p) {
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
  }
  function htmlForEditor(rawHtml) {
    var box = boxFromHtml(realSanitizeEditorHtml(rewriteImgForEditor(rawHtml)));
    normalizeBlocksInContainer(box);
    return box.innerHTML.trim() || '<p><br></p>';
  }
  function htmlForStorage(rawHtml) {
    var box = boxFromHtml(realSanitizeEditorHtml(rewriteImgForStorage(rawHtml)));
    normalizeBlocksInContainer(box);
    return box.innerHTML.trim() || '<p></p>';
  }
  /* Dựng HTML xem trước khớp 1:1 với cleanHTML() của src/cz-story.js trên truyen.html */
  function renderReaderHtml(rawHtml) {
    var tmp = boxFromHtml(realSanitizeEditorHtml(rewriteImgForEditor(rawHtml)));
    Array.prototype.slice.call(tmp.querySelectorAll('a')).forEach(function (a) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener nofollow');
    });
    Array.prototype.slice.call(tmp.querySelectorAll('img')).forEach(function (im) {
      im.setAttribute('loading', 'lazy');
      im.setAttribute('decoding', 'async');
      im.removeAttribute('width');
      im.removeAttribute('height');
    });
    normalizeBlocksInContainer(tmp);
    return tmp.innerHTML.trim() || '<p class="mut"><em>Chương chưa có nội dung văn bản.</em></p>';
  }

  /* Đếm từ / ký tự / thời gian đọc & hẹn giờ chuẩn ISO <-> datetime-local */
  function chapterPlainStats(html) {
    var tmpl = D.createElement('template');
    tmpl.innerHTML = String(html || '').replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '</$1> ').replace(/<br\s*\/?>/gi, ' ');
    var text = (tmpl.content.textContent || '').replace(/\s+/g, ' ').trim();
    var words = text ? text.split(' ').filter(Boolean).length : 0;
    var chars = text.length;
    var mins = Math.max(1, Math.round(words / 240));
    return { words: words, chars: chars, mins: words ? mins : 0 };
  }
  function formatChapterStats(html) {
    var st = chapterPlainStats(html);
    if (!st.words) return '0 từ · 0 ký tự';
    return st.words.toLocaleString('vi-VN') + ' từ · ' + st.chars.toLocaleString('vi-VN') + ' ký tự · ~' + st.mins + ' phút đọc';
  }
  function parseAtMs(valStr) {
    var s = String(valStr == null ? '' : valStr).trim();
    if (!s) return 0;
    var t = Date.parse(s);
    if (isNaN(t)) t = Date.parse(s.replace(' ', 'T'));
    return isNaN(t) ? 0 : t;
  }
  function isoToLocalInput(iso) {
    var t = parseAtMs(iso);
    if (!t) return '';
    var d = new Date(t - new Date(t).getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  }
  function localInputToIso(valStr) {
    var s = String(valStr == null ? '' : valStr).trim();
    if (!s) return '';
    var t = Date.parse(s);
    return isNaN(t) ? '' : new Date(t).toISOString();
  }
  function localInputPlusHours(hours) {
    var base = Date.now() + Number(hours || 1) * 3600000;
    return isoToLocalInput(new Date(base).toISOString());
  }
  function defaultScheduleLocalInput() {
    var d = new Date();
    d.setHours(20, 0, 0, 0);
    var ms = d.getTime() > Date.now() ? d.getTime() : (Date.now() + 3600000);
    return isoToLocalInput(new Date(ms).toISOString());
  }
  /* Mốc Date ĐÃ CỘNG +07:00 — đọc getDate()/getHours() ra LỊCH/ GIỜ Việt Nam
     trên mọi máy. Admin mở ở múi giờ khác từng thấy nhãn hẹn giờ lệch 7 tiếng
     so với lúc chương thật sự lên sóng. */
  function vnDate(ms) { return new Date((Number(ms) || Date.now()) + 7 * 3600000); }
  function vnStamp(ms) {
    var d = vnDate(ms);
    var z = function (n) { return ('0' + n).slice(-2); };
    return z(d.getUTCDate()) + '/' + z(d.getUTCMonth() + 1) + ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes());
  }
  function chapterRowBadge(c) {
    if (!c) return '';
    var st = String(c.s || 'published').toLowerCase();
    var out = '';
    if (st === 'scheduled') {
      var ms = parseAtMs(c.d);
      if (!ms) out += M.badge ? '' : '';
      var lbl = 'Hẹn giờ';
      if (ms > Date.now()) lbl = 'Hẹn ' + vnStamp(ms);
      out += '<span class="badge tone-info">' + esc(lbl) + '</span>';
    } else if (st === 'hidden') {
      out += '<span class="badge tone-slate">Ẩn</span>';
    } else if (st === 'draft') {
      out += '<span class="badge tone-warn">Nháp</span>';
    }
    if (c._dirty) out += '<span class="badge tone-warn">Chưa lưu</span>';
    return out;
  }

  /* Bản nháp cục bộ theo từng (slug, index) trong localStorage */
  function draftStorageKey(slug, idx) {
    return slug ? ('cz_chapter_draft:' + slug + ':' + Number(idx || 0)) : '';
  }
  function readChapterDraft(slug, idx) {
    var k = draftStorageKey(slug, idx);
    if (!k) return null;
    var raw = lsGet(k);
    if (!raw) return null;
    try {
      var obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch (e) { return null; }
  }
  function writeChapterDraft(slug, idx, payload) {
    var k = draftStorageKey(slug, idx);
    if (!k) return;
    lsSet(k, JSON.stringify({
      t: String(payload.t || ''),
      html: String(payload.html || ''),
      s: String(payload.s || 'published'),
      d: String(payload.d || ''),
      savedAt: payload.savedAt || new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    }));
  }
  function clearChapterDraft(slug, idx) {
    var k = draftStorageKey(slug, idx);
    if (!k) return;
    try { localStorage.removeItem(k); } catch (e) {}
  }
  /* Nháp theo (slug, index): danh sách đổi index ⇒ DỜI nháp theo, nếu không
     "Khôi phục nháp" sẽ nạp nội dung của chương SAI vị trí. */
  function chapterDraftKeys(slug) {
    var prefix = 'cz_chapter_draft:' + slug + ':';
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) keys.push(k);
      }
    } catch (e) {}
    return keys;
  }
  function rekeyChapterDraftsAfterDelete(slug, idx) {
    var prefix = 'cz_chapter_draft:' + slug + ':';
    var moves = [];
    chapterDraftKeys(slug).forEach(function (k) {
      var n = Number(k.slice(prefix.length));
      if (!isFinite(n)) return;
      var v = null;
      try { v = localStorage.getItem(k); } catch (e) {}
      try { localStorage.removeItem(k); } catch (e) {}
      if (v == null || n === idx) return;   /* nháp của chính chương bị xoá — bỏ */
      moves.push({ n: n > idx ? n - 1 : n, v: v });
    });
    moves.forEach(function (m) {
      try { localStorage.setItem(prefix + m.n, m.v); } catch (e) {}
    });
  }
  function swapChapterDrafts(slug, a, b) {
    if (a === b) return;
    var ka = 'cz_chapter_draft:' + slug + ':' + a;
    var kb = 'cz_chapter_draft:' + slug + ':' + b;
    var va = null, vb = null;
    try { va = localStorage.getItem(ka); } catch (e) {}
    try { vb = localStorage.getItem(kb); } catch (e) {}
    try {
      if (vb != null) localStorage.setItem(ka, vb); else localStorage.removeItem(ka);
      if (va != null) localStorage.setItem(kb, va); else localStorage.removeItem(kb);
    } catch (e) {}
  }
  function clearChapterDrafts(slug) {
    chapterDraftKeys(slug).forEach(function (k) {
      try { localStorage.removeItem(k); } catch (e) {}
    });
  }
  function updateSaveNoteDom() {
    var n = D.getElementById('saveNote');
    if (!n) return;
    var slug = BOOK_SLUG || S.chapterBook || S.selectedBook || '';
    var draft = DIRTY_CHAPTER ? null : readChapterDraft(slug, S.activeChapter);
    if (S.conn === 'static') {
      n.textContent = 'Chế độ đọc tĩnh · chỉ đọc';
    } else if (DIRTY_CHAPTER) {
      n.textContent = '● Chưa lưu KV' + (DRAFT_SAVED_AT ? ' · giữ nháp ' + DRAFT_SAVED_AT : '');
    } else if (S.savedAt) {
      n.innerHTML = window.icon('check', 'xs') + ' Đã lưu KV lúc ' + esc(S.savedAt);
    } else if (draft && draft.savedAt) {
      n.textContent = '● Có nháp cục bộ lúc ' + draft.savedAt;
    } else {
      n.innerHTML = window.icon('check', 'xs') + ' Đã đồng bộ KV';
    }
  }
  function updateChapterStatsDom(html) {
    var el = D.getElementById('chapterStats');
    if (el) el.textContent = formatChapterStats(html);
  }
  function snapshotLiveEditor() {
    var ed = D.getElementById('editor');
    var curSlug = String(BOOK_SLUG || S.chapterBook || S.selectedBook || '');
    if (!ed || ed.getAttribute('data-book') !== curSlug) return;
    var idx = Number(ed.getAttribute('data-ch-idx'));
    if (isNaN(idx) || idx !== S.activeChapter) return;
    var rawStorage = htmlForStorage(ed.innerHTML);
    var tEl = D.getElementById('chapterTitle');
    var curTitle = tEl ? String(tEl.value || '') : ((S.chapters[idx] || {}).t || '');
    S.editorSeed = htmlForEditor(rawStorage);
    if (DIRTY_CHAPTER && S.chapters[idx]) {
      S.chapters[idx].t = curTitle;
      S.chapters[idx].html = rawStorage;
      S.chapters[idx].s = S.chapterStatus || 'published';
      S.chapters[idx].d = S.chapterStatus === 'scheduled' ? localInputToIso(S.chapterAt) : '';
      S.chapters[idx]._dirty = true;
      var stamp = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      DRAFT_SAVED_AT = stamp;
      writeChapterDraft(curSlug, idx, { t: curTitle, html: rawStorage, s: S.chapters[idx].s, d: S.chapters[idx].d, savedAt: stamp });
    }
  }

  /* redraw() dựng lại #view ⇒ Ctrl+S giữa lúc đang gõ đá con trỏ ra body.
     Chụp vị trí đang đứng rồi trả lại sau khi vẽ. */
  function captureFocusCap() {
    try {
      var a = D.activeElement;
      if (!a || a === D.body || a === D.documentElement) return null;
      var cap = { id: a.id || '', act: a.getAttribute ? (a.getAttribute('data-act') || '') : '', edOff: -1, selStart: null };
      var ed = D.getElementById('editor');
      if (ed && (a === ed || (a.closest && a.closest('#editor')))) {
        cap.id = '';
        cap.edOff = editorTextOffset();
      } else {
        try { if (typeof a.selectionStart === 'number') cap.selStart = a.selectionStart; } catch (e) {}
      }
      return cap;
    } catch (e) { return null; }
  }
  function editorTextOffset() {
    try {
      var ed = D.getElementById('editor');
      var sel = window.getSelection && window.getSelection();
      if (!ed || !sel || !sel.rangeCount) return -1;
      var r = sel.getRangeAt(0);
      if (!ed.contains(r.startContainer)) return -1;
      var pre = r.cloneRange();
      pre.selectNodeContents(ed);
      pre.setEnd(r.startContainer, r.startOffset);
      return pre.toString().length;
    } catch (e) { return -1; }
  }
  function setEditorTextOffset(off) {
    try {
      var ed = D.getElementById('editor');
      var sel = window.getSelection && window.getSelection();
      if (!ed || !sel || off < 0) return;
      var walker = D.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null);
      var n, acc = 0;
      while ((n = walker.nextNode())) {
        var len = n.nodeValue.length;
        if (acc + len >= off) {
          var r = D.createRange();
          r.setStart(n, off - acc);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
          return;
        }
        acc += len;
      }
      /* offset vượt nội dung mới (chuẩn hoá cắt bớt thẻ) ⇒ cuối vùng soạn */
      var r2 = D.createRange();
      r2.selectNodeContents(ed);
      r2.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r2);
    } catch (e) {}
  }
  function restoreFocusCap(cap) {
    if (!cap) return;
    try {
      var ed = D.getElementById('editor');
      if (cap.edOff >= 0 && ed) {
        ed.focus();
        setEditorTextOffset(cap.edOff);
        return;
      }
      var el = null;
      if (cap.id) el = D.getElementById(cap.id);
      if (!el && cap.act) el = D.querySelector('[data-act="' + cap.act + '"]');
      if (!el) return;
      el.focus();
      if (cap.selStart != null && typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(cap.selStart, cap.selStart); } catch (e) {}
      }
    } catch (e) {}
  }

  /* Tách tên chương & tách nhiều chương .txt / .docx (khớp src/shared/chapters.js + docxChapters.js) */
  var CHAP_NUM_RE = /^(?:chương|chuong|chap|chapter|quyển|quyen|khổ|kho|hồi|hoi|tập|tap|ep(?:isode)?)\b\s*[-–—.]?\s*(\d+(?:[.,]\d+)?|[ivxlcdm]+\b)\s*[:.\-–—]?\s*(.*)$/i;
  var END_RE = /^(lời\s*kết|loi\s*ket|kết\s*truyện|ket\s*truyen|lời\s*bạt|loi\s*bat|bạt\s*truyện|bat\s*truyen|epilogue|hậu\s*truyện|hau\s*truyen)\s*(\d+(?:[.,]\d+)?)?\s*[:.\-–—]?\s*(.*)$/i;
  var AUTHOR_RE = /^(lời\s*tác\s*giả|loi\s*tac\s*gia|đôi\s*lời|doi\s*loi|lời\s*ngõ|loi\s*ngo|author'?s?\s*note|thông\s*báo|thong\s*bao|notice|credits?)\s*(\d+(?:[.,]\d+)?)?\s*[:.\-–—]?\s*(.*)$/i;
  var EXTRA_RE = /^(ngoại\s*truyện|ngoai\s*truyen|phụ\s*chương|phu\s*chuong|phiên\s*ngoại|phien\s*ngoai|side\s*story|extra|đặc\s*biệt|dac\s*biet)\s*(\d+(?:[.,]\d+)?|[ivxlcdm]+)?\s*[:.\-–—]?\s*(.*)$/i;
  var OPEN_RE = /^(lời\s*mở\s*đầu|loi\s*mo\s*dau|mở\s*đầu|mo\s*dau|prologue|giới\s*thiệu|gioi\s*thieu(\s*\S+)?|nhân\s*vật|nhan\s*vat)\s*(\d+(?:[.,]\d+)?)?\s*[:.\-–—]?\s*(.*)$/i;
  /* “Chương kết” / “Chương cuối” — chương không số nhưng thật (khớp
     CHAP_WORD_RE/CHAP_TAIL_RE của src/shared/chapters.js); sau “kết/cuối” chỉ
     được tới cuối dòng hoặc dấu ngăn — “Chương kết thúc…” không tách oan. */
  var CHAP_TAIL_RE = /^(chương|chuong|chap|chapter)\s*(kết|ket|cuối|cuoi)(\s+cùng|\s+cuoi\s+cung)?([:.\-–—].*)?$/i;
  function isChapHeadingLine(line) {
    var t = String(line || '').trim();
    if (!t || t.length > 90) return false;
    var bare = t.replace(/^#{1,3}\s+/, '');
    if (CHAP_NUM_RE.test(bare) || CHAP_TAIL_RE.test(bare) || EXTRA_RE.test(bare) || OPEN_RE.test(bare) || END_RE.test(bare) || AUTHOR_RE.test(bare)) return true;
    return /^#{1,3}\s+\S/.test(t) && t.length <= 60;
  }
  function suggestNextChapTitle(list) {
    var arr = Array.isArray(list) ? list : [];
    var maxMain = 0, mainCount = 0;
    arr.forEach(function (c) {
      var full = String((c && c.t) || '').trim();
      if (!full) return;
      if (EXTRA_RE.test(full) || END_RE.test(full) || OPEN_RE.test(full) || AUTHOR_RE.test(full)) return;
      var m = CHAP_NUM_RE.exec(full);
      if (m) {
        var n = parseFloat(String(m[1] || '').replace(',', '.')) || 0;
        if (n === 0) return;
        mainCount++;
        if (n > maxMain) maxMain = n;
        return;
      }
      mainCount++;
    });
    return 'Chương ' + (maxMain > 0 ? (Math.floor(maxMain) + 1) : (mainCount + 1));
  }
  function splitTxtIntoChapters(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var out = [], cur = null;
    function flush() {
      if (!cur) return;
      var body = cur.lines.join('\n').trim();
      if (body) out.push({ t: cur.t || suggestNextChapTitle(out), html: textToHtml(body) });
      cur = null;
    }
    lines.forEach(function (line) {
      if (isChapHeadingLine(line)) {
        flush();
        cur = { t: line.trim().replace(/^#{1,3}\s*/, ''), lines: [] };
      } else {
        if (!cur) cur = { t: '', lines: [] };
        cur.lines.push(line);
      }
    });
    flush();
    return out;
  }
  function splitDocxHtmlIntoChapters(html) {
    var BLOCKS = toSetMap('p,div,h1,h2,h3,h4,h5,h6,blockquote,li,ul,ol,table,tr,td,th');
    var DROP = toSetMap('script,style,iframe,object,embed,svg,math,template,img,video,audio,input,button');
    var MARKS = { b: 'strong', strong: 'strong', i: 'em', em: 'em', u: 'u', s: 's', strike: 's', del: 's', sub: 'sub', sup: 'sup' };
    var ORDER = ['strong', 'em', 'u', 's', 'sub', 'sup'];
    var root = D.createElement('template');
    root.innerHTML = String(html || '');
    var out = [], cur = null, runs = [], paragraph = [], hasText = false;
    function flushCh() { if (cur && cur.body.length) out.push({ t: cur.t || suggestNextChapTitle(out), html: cur.body.join('') }); cur = null; }
    function flushP() { if (hasText) { if (!cur) cur = { t: '', body: [] }; cur.body.push('<p>' + paragraph.join('<br>') + '</p>'); } paragraph = []; hasText = false; }
    function flushLn() {
      var text = runs.map(function (r) { return r.text.join(''); }).join('');
      if (isChapHeadingLine(text)) { flushP(); flushCh(); cur = { t: text.trim().replace(/^#{1,3}\s*/, ''), body: [] }; }
      else {
        paragraph.push(runs.map(function (r) {
          var s = esc(r.text.join(''));
          return r.marks.map(function (m) { return '<' + m + '>'; }).join('') + s + r.marks.slice().reverse().map(function (m) { return '</' + m + '>'; }).join('');
        }).join(''));
        if (text.trim()) hasText = true;
      }
      runs = [];
    }
    function boundary() { if (runs.length) flushLn(); flushP(); }
    var stack = [{ node: root.content, marks: [] }];
    while (stack.length) {
      var item = stack.pop();
      if (item.end) { boundary(); continue; }
      var node = item.node, marks = item.marks;
      if (node.nodeType === 3) {
        if (!node.nodeValue) continue;
        var key = marks.join(','), last = runs[runs.length - 1];
        if (last && last.key === key) last.text.push(node.nodeValue);
        else runs.push({ key: key, marks: marks, text: [node.nodeValue] });
        continue;
      }
      if (node.nodeType !== 1 && node.nodeType !== 11) continue;
      var tag = (node.localName || '').toLowerCase();
      if (DROP[tag]) continue;
      if (tag === 'br') { flushLn(); continue; }
      if (BLOCKS[tag]) { boundary(); stack.push({ end: true }); }
      var mark = MARKS[tag];
      var nextMarks = (mark && marks.indexOf(mark) < 0) ? ORDER.filter(function (m) { return m === mark || marks.indexOf(m) >= 0; }) : marks;
      for (var ch = node.lastChild; ch; ch = ch.previousSibling) stack.push({ node: ch, marks: nextMarks });
    }
    boundary(); flushCh();
    return out;
  }
  function convertDocxBuffer(arrayBuffer) {
    return new Promise(function (resolve, reject) {
      if (typeof Worker === 'undefined') {
        reject(new Error('Trình duyệt không hỗ trợ đọc file Word (.docx).'));
        return;
      }
      var worker, timer, settled = false;
      function done(err, data) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (worker) worker.terminate();
        if (err) reject(err); else resolve(data);
      }
      try {
        worker = new Worker('/admin-docx.js');
        worker.onmessage = function (ev) {
          var d = ev && ev.data;
          if (!d || typeof d.html !== 'string') done(new Error((d && d.error) || 'Không đọc được nội dung file DOCX.'));
          else done(null, d);
        };
        worker.onerror = function (ev) {
          if (ev && ev.preventDefault) ev.preventDefault();
          done(new Error('Không khởi chạy được bộ đọc Word (/admin-docx.js).'));
        };
        timer = setTimeout(function () { done(new Error('Đọc file Word quá 90 giây. Hãy chia nhỏ file.')); }, 90000);
        worker.postMessage(arrayBuffer, [arrayBuffer]);
      } catch (err) {
        done(new Error('Không đọc được file DOCX: ' + (err.message || err)));
      }
    });
  }

  /* Worker là nguồn sự thật của số chương VÀ NGÀY CẬP NHẬT (xem
     syncCountToRegistry trong worker/cms.js): nó ghi `updated` khi có chương
     mới lên sóng. Bản registry admin đang giữ trong bộ nhớ thì cũ, nên phải vá
     theo đúng phản hồi vừa nhận — nếu không, lần bấm “Lưu trang chủ” kế tiếp
     (ghi CẢ registry) sẽ đẩy ngày cũ trở lại KV, xoá mất việc Worker vừa làm.
     Ngày chỉ TIẾN: phản hồi cũ/vắng thì giữ nguyên ngày đang có. */
  /* Trước khi ghi registry từ trang Sửa bộ: số chương + nhãn của bộ đang sửa
     phải lấy theo BẢN LƯU, không lấy bản trong RAM. Ca thật: mở admin (RAM có
     18 chương) → đăng thêm 6 chương (bản lưu 24) → bấm Lưu bộ ⇒ đường cũ ghi
     \`chapters: 18\` trở lại KV, web lại hiện số cũ. Hàm này trả về bản meta của
     bộ đang sửa đã đắp số chương thật; lỗi đọc thì trả null (giữ nguyên). */
  /* đếm chương ĐANG HIỆN của bộ đang mở trong admin (khớp isChapterPending của
     web/admin); bộ khác hoặc chưa tải thì trả -1 = “không biết, đừng sửa” */
  function liveCountOfBook(slug) {
    if (!slug || BOOK_SLUG !== slug || !BOOK || !Array.isArray(BOOK.chapters)) return -1;
    var live = 0;
    BOOK.chapters.forEach(function (c) {
      var st = String((c && (c.status || c.s)) || 'published').toLowerCase();
      var at = parseAtMs(c && (c.at || c.d));
      if (!(st === 'hidden' || st === 'draft' || (st === 'scheduled' && at > Date.now()))) live++;
    });
    return live;
  }
  /* vá meta của MỘT bộ trong bản registry sắp ghi: số chương lấy từ bản lưu,
     nhãn tính lại. KHÔNG đặt ngày cập nhật ở đây: sửa bộ (mô tả, bìa, tình
     trạng…) không phải “chương mới lên sóng” — gán ngày hôm nay cho bộ thiếu
     ngày là bịa “vừa cập nhật” (Worker ghi ngày đúng lúc chương mới lên sóng). */
  function syncMetaCounts(reg, slug, live) {
    if (!reg || !Array.isArray(reg.lib) || !slug || !(live >= 0)) return false;
    var m = null;
    for (var i = 0; i < reg.lib.length; i++) { if (reg.lib[i] && reg.lib[i].slug === slug) { m = reg.lib[i]; break; } }
    if (!m) return false;
    var changed = false;
    if (Number(m.chapters) !== live) { m.chapters = live; changed = true; }
    var raw = String(m.countLabel || '');
    var plannedRaw = raw.split('/')[1] || '';
    var planned = plannedRaw.trim() === '—' ? 0 : (parseInt(plannedRaw, 10) || 0);
    var label = live ? (live + '/' + Math.max(planned, live)) : (planned > 0 ? '0/' + planned : '0/—');
    if (String(m.countLabel || '') !== label) { m.countLabel = label; changed = true; }
    /* bộ thiếu ngày giữ nguyên thiếu — web xếp xuống cuối, không lên đầu
       mục “Mới cập nhật” chỉ vì ai đó vừa sửa metadata. Ngày sẽ được Worker
       ghi khi chương mới lên sóng (putChapter); sau đó applySyncMeta chép lên. */
    return changed;
  }

  function applySyncMeta(m, sync) {
    if (!m || !sync) return false;
    var changed = false;
    /* số chương + nhãn: chép đúng con số Worker vừa tính (cả tăng lẫn giảm —
       xoá chương là giảm thật, không được giữ số cũ) */
    if (Number.isFinite(Number(sync.now)) && Number(m.chapters) !== Number(sync.now)) { m.chapters = Number(sync.now); changed = true; }
    if (sync.labelNow && String(m.countLabel || '') !== String(sync.labelNow)) { m.countLabel = String(sync.labelNow); changed = true; }
    var upd = String(sync.updated || '').slice(0, 10);
    if (upd && upd > String(m.updated || '').slice(0, 10)) { m.updated = upd; changed = true; }
    if (sync.pending) { m.pending = sync.pending; if (sync.schedNext) m.schedNext = sync.schedNext; else delete m.schedNext; }
    else { delete m.pending; delete m.schedNext; }
    return changed;
  }

  function syncBookCountsInState(slug, chaptersArr) {
    var list = Array.isArray(chaptersArr) ? chaptersArr : [];
    var now = Date.now();
    var pending = 0, visible = 0;
    list.forEach(function (c) {
      var st = String((c && (c.status || c.s)) || 'published').toLowerCase();
      var at = parseAtMs(c && (c.at || c.d));
      /* phải khớp isChapterPending() của src/shared/schedule.js: nháp cũng là
         “chưa lên sóng”, nếu không admin đếm 3 chương còn web chỉ thấy 2. */
      var held = st === 'hidden' || st === 'draft' || (st === 'scheduled' && at > now);
      if (held) pending++; else visible++;
    });
    var b = (S.books || []).find(function (x) { return x.id === slug; });
    if (b) { b.ch = visible; b.pending = pending; }
    var m = findMeta(slug);
    if (m) { m.chapters = visible; m.pending = pending; }
  }

  function applyBook(slug, book, keepIdx) {
    BOOK_SLUG = slug; BOOK = book || { chapters: [] };
    var arr = Array.isArray(BOOK.chapters) ? BOOK.chapters : [];
    S.chapters = arr.map(function (c, i) {
      return { t: c.t || c.title || ('Chương ' + (i + 1)), b: titleOf(slug), s: c.status || c.s || 'published', d: c.at || c.d || '', html: c.html || '', _dirty: false };
    });
    S.activeChapter = keepIdx
      ? Math.max(0, Math.min(S.activeChapter || 0, Math.max(0, S.chapters.length - 1)))
      : 0;
    S.chapterBook = slug;
    delete S.models['chapter-title'];
    /* gợi ý mật mã của bộ đang mở Sửa bộ: lấy từ bản trọn vừa tải (KV), không
       phải từ registry (registry chỉ có cờ lock, không có gợi ý) */
    if (slug === S.selectedBook) S.models['eb-hint'] = bookHint(slug);
    S.savedAt = '';
    syncChaptersToState();
    syncBookCountsInState(slug, arr);
  }
  function loadBook(slug, quiet, keepIdx) {
    if (!slug) return Promise.resolve(null);
    CHAPTER_LOAD = { slug: slug, status: 'loading', error: '', missing: false, at: '' };
    return apiCall('/api/book/' + encodeURIComponent(slug)).then(function (r) {
      var b = (r && r.book && Array.isArray(r.book.chapters)) ? r.book : r;
      applyBook(slug, b, keepIdx);
      CHAPTER_LOAD = { slug: slug, status: 'ok', error: '', missing: false, at: '' };
      if (!quiet) redraw();
      return b;
    }).catch(function (e) {
      /* 404 = bộ chưa có dữ liệu chương (không phải lỗi hệ thống) — vẫn mở được
         khung soạn để tạo chương đầu. 500/mạng = lỗi tải, phải hiện Thử lại. */
      var st = e && e.status;
      CHAPTER_LOAD = {
        slug: slug, status: 'error',
        error: String((e && e.message) || 'Không rõ lỗi'),
        code: st || 0,
        missing: st === 404, at: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      };
      if (!quiet) redraw();
      throw e;
    });
  }
  function loadStaticBook(slug) {
    if (!slug) return Promise.resolve(null);
    CHAPTER_LOAD = { slug: slug, status: 'loading', error: '', missing: false, at: '' };
    return fetch('/data/book/' + encodeURIComponent(slug) + '.json', { cache: 'no-store' })
      .then(function (r) {
        if (r.ok) return r.json();
        CHAPTER_LOAD = { slug: slug, status: 'error', error: 'Không thấy tệp /data/book/' + slug + '.json', code: r.status, missing: r.status === 404, at: '' };
        redraw();
        return null;
      })
      .then(function (b) { if (b) { applyBook(slug, b); CHAPTER_LOAD = { slug: slug, status: 'ok', error: '', missing: false, at: '' }; } redraw(); return b; })
      .catch(function (e) {
        CHAPTER_LOAD = { slug: slug, status: 'error', error: String((e && e.message) || 'Không đọc được tệp'), missing: false, at: '' };
        redraw();
        return null;
      });
  }

  function loadComments() {
    return apiCall('/api/admin/comments?limit=800').then(function (r) {
      var list = r.comments || r.items || [];
      S.comments = list.map(function (c, i) {
        return {
          id: c.id || ('c' + i), r: c.name || c.uid || 'Bạn đọc', b: titleOf(c.slug),
          /* giữ số chương: trước bị bỏ nên mọi bình luận của một bộ trông giống
             nhau, không biết đang nói về chương nào */
          ch: Number(c.ch) || 0,
          /* chTitle: tên chương lúc gửi — hiện TÊN CHƯƠNG THẬT thay cho vị trí
             (“chương 4” trong khi chương có tên “Chương 3”). Bình luận cũ chưa
             có chTitle thì giữ “chương <vị trí>” như trước. */
          ct: String(c.chTitle || '').replace(/\s+/g, ' ').trim().slice(0, 200),
          txt: c.text || '', d: String(c.createdAt || '').slice(0, 16).replace('T', ' '),
          spam: /https?:\/\/|kiếm tiền|inbox|kiếm thêm/i.test(String(c.text || '')),
          done: false, slug: c.slug || ''
        };
      });
    });
  }
  function loadReports() {
    return apiCall('/api/admin/reports').then(function (r) {
      var list = r.items || r.reports || [];
      S.reports = list.map(function (x, i) {
        return {
          id: x.id || ('r' + i), b: titleOf(x.slug), ch: x.ch ? ('Chương ' + x.ch) : (x.title || ''),
          txt: x.text || x.title || '', by: x.name || x.email || x.by || 'Độc giả',
          /* vòng 18d: giữ slug để nút “Mở bộ” trên dòng báo lỗi đi đúng chỗ */
          slug: x.slug || '',
          date: String(x.createdAt || x.at || '').slice(0, 16).replace('T', ' '), done: !!x.done
        };
      });
      var open = S.reports.filter(function (x) { return !x.done; }).length;
      var spam = S.comments.filter(function (x) { return x.spam; }).length;
      replaceArr(M.SAMPLE_NOTIFS, [
        { t: open + ' báo lỗi chưa xử lý', s: 'Cộng đồng · KV' },
        { t: spam + ' bình luận nghi spam', s: 'Kiểm duyệt · KV' },
        { t: (REG.lib || []).length + ' bộ trong registry', s: 'Cloudflare KV' }
      ]);
    });
  }
  function fmtLogTime(at) {
    var d = new Date(at);
    if (!at || isNaN(d.getTime())) return String(at || '').slice(0, 16).replace('T', ' ');
    /* giờ Việt Nam: Worker ghi log bằng ISO UTC, đọc theo giờ máy thì người mở
       admin ở múi giờ khác thấy lệch (và lệch cả ngày khi qua nửa đêm) */
    var v = vnDate(d.getTime());
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(v.getUTCDate()) + '/' + p(v.getUTCMonth() + 1) + '/' + v.getUTCFullYear() + ' ' + p(v.getUTCHours()) + ':' + p(v.getUTCMinutes());
  }
  function guessLogKind(text) {
    var t = String(text || '');
    if (/chương|chapter/i.test(t)) return 'chuong';
    if (/xoá bộ|lưu bộ|tạo bộ|bộ /.test(t)) return 'bo';
    if (/registry|homepage/i.test(t)) return 'registry';
    if (/bình luận/i.test(t)) return 'binh-luan';
    if (/báo lỗi/i.test(t)) return 'bao-loi';
    if (/phiếu/i.test(t)) return 'phieu';
    if (/ảnh|bìa/i.test(t)) return 'anh';
    if (/khóa|mật mã|đăng nhập|đăng xuất/i.test(t)) return 'bao-mat';
    return 'he-thong';
  }
  function loadLog() {
    return apiCall('/api/admin/log').then(function (r) {
      var list = r.items || r.log || [];
      replaceArr(M.SAMPLE_LOGS, list.slice(0, 200).map(function (x) {
        /* Bản ghi cũ (trước 18/11) chỉ có {at,text,who}: kind suy từ tiền tố
           câu chữ để bộ lọc vẫn dùng được; target để trống chứ KHÔNG lặp lại
           nguyên câu “Thao tác” ở cột Đối tượng như trước. */
        return {
          t: fmtLogTime(x.at),
          a: x.who || 'admin-key',
          k: x.kind || guessLogKind(x.text || ''),
          x: x.text || x.action || 'Thao tác',
          o: x.target || ''
        };
      }));
    });
  }
  function loadKv() {
    return apiCall('/api/admin/kv').then(function (r) {
      KVINFO = r;
      WRITES = Number(r.writesToday || 0); READS = Number(r.readsToday || 0);
      setQuota();
      var m = M.SAMPLE_METRICS[4], m2 = M.SAMPLE_METRICS[5];
      if (m) m.n = String(WRITES);
      if (m2) m2.n = String(READS);
    });
  }
  var STATS_ITEMS = {};   /* /api/admin/stats · dùng để biết bộ nào CÓ phiếu */
  /* Toàn bộ dữ liệu tab Thống kê, giữ đúng những gì Worker trả về. */
  var STATS = { items: {}, days: [], chapters: [], top: 0, votes: 0 };
  function loadStats() {
    return apiCall('/api/admin/stats').then(function (r) {
      var items = r.items || {}, days = r.days || [];
      STATS_ITEMS = items;
      var all = Object.keys(items).map(function (slug) {
        var it = items[slug] || {};
        return { slug: slug, name: titleOf(slug), views: Number(it.views || 0),
          votes: Number(it.votes || 0), voters: Number(it.voters || 0),
          today: Number(it.viewsDay || 0), chap: it.chapVotes || {} };
      });
      var pairs = all.filter(function (x) { return x.views || x.votes; })
        .sort(function (a, b) { return b.views - a.views; }).slice(0, 5);
      /* KHÔNG đệm dòng “—” cho đủ 5: dòng tên “—” với 0 lượt đọc trông y như
         một bộ thật tên “—” trong KV. Ít dữ liệu thì hiện ít dòng. */
      replaceArr(M.SAMPLE_STATS.reads, pairs.map(function (p) { return [p.name, p.views]; }));
      replaceArr(M.SAMPLE_STATS.likes, pairs.map(function (p) { return [p.name, p.votes]; }));
      replaceArr(M.SAMPLE_STATS.voters, pairs.map(function (p) { return [p.name, p.voters]; }));
      replaceArr(M.SAMPLE_STATS.today, pairs.map(function (p) { return [p.name, p.today]; }));

      /* S1: “Phiếu theo chương” phải đọc chapVotes của Worker. Bản trước đọc
         state.votes (danh sách NGƯỜI bầu) nên luôn rỗng dù KV có phiếu. */
      var chapters = [];
      all.forEach(function (x) {
        Object.keys(x.chap || {}).forEach(function (ch) {
          var n = Number(x.chap[ch] || 0);
          if (n > 0) chapters.push({ book: x.name, ch: String(ch), n: n });
        });
      });
      chapters.sort(function (a, b) { return b.n - a.n; });
      STATS = {
        items: items, days: days,
        chapters: chapters.slice(0, 12),
        top: all.filter(function (x) { return x.views || x.votes; }).length,
        votes: pairs.reduce(function (a, x) { return a + x.votes; }, 0),
        views: pairs.reduce(function (a, x) { return a + x.views; }, 0),
      };
      replaceArr(M.SAMPLE_READS, days.slice(-30).map(function (d) { return Number(d.views || 0); }));
      if (!M.SAMPLE_READS.length) replaceArr(M.SAMPLE_READS, [0]);
    });
  }
  window.__czStats = function () { return STATS; };
  function loadVoters() {
    var all = (REG.lib || []).map(function (m) { return m.slug; }).filter(Boolean);
    var hot = all.filter(function (sl) {
      var it = STATS_ITEMS[sl] || {};
      return (Number(it.voters) || 0) > 0 ||
        (it.chapVotes && Object.keys(it.chapVotes).length > 0);
    });
    var slugs = (hot.length ? hot : all.slice(0, 12)).slice(0, 40);
    return Promise.all(slugs.map(function (slug) {
      return apiCall('/api/admin/voters?slug=' + encodeURIComponent(slug))
        .then(function (r) {
          var book = (r && (r.book || r.items)) || [];
          var list = Array.isArray(book) ? book : (Array.isArray(book.voters) ? book.voters : []);
          var rows = list.map(function (v) {
            return {
              k: v.key || v.id || v.name || 'Độc giả', b: titleOf(slug), d: String(v.at || v.t || '').slice(0, 10),
              /* giữ bộ + chương của CHÍNH phiếu: trước đây gỡ/reset phiếu lấy
                 S.selectedBook (bộ đang sửa) nên rất dễ ghi sai bộ. */
              s: slug, ch: Number(v.ch) || 0, kind: v.kindLabel || ''
            };
          });
          /* phiếu từng chương nằm ở r.chapters, không ở book.voters */
          Object.keys((r && r.chapters) || {}).forEach(function (n) {
            (((r.chapters || {})[n] || {}).voters || []).forEach(function (v) {
              rows.push({
                k: v.key || v.id || 'Độc giả', b: titleOf(slug), d: String(v.at || v.t || '').slice(0, 10),
                s: slug, ch: Number(n) || 0, kind: v.kindLabel || ''
              });
            });
          });
          return rows;
        }).catch(function () { return []; });
    })).then(function (groups) {
      var flat = []; groups.forEach(function (g) { flat = flat.concat(g); });
      S.votes = flat.slice(0, 200);
    });
  }

  /* ---------------- 3b · HỘI VIÊN (23/12/2026) ----------------
     Bàn quản gói VIP ngay trong admin.html. Worker nhận x-admin-key trên các
     route /api/membership/admin/* (trước chỉ nhận phiên đăng nhập My Space),
     nên mọi thao tác ở đây đi cùng một đường xác thực với các tab còn lại. */
  function memFmtVn(ms) {
    if (!ms) return '—';
    var d = new Date(Number(ms)), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  /* 28/12/2026 — PHÂN TRANG + LỌC + XẾP cho bàn Hội viên: trước đây Worker
     cắt 12 người đầu mới nhất và admin không có cách duyệt hết danh bạ.
     opts = {offset, limit, filter, sort}; mặc định đọc trạng thái đang có. */
  function loadMembers(q, opts) {
    opts = opts || {};
    var offset = Number(opts.offset != null ? opts.offset : (S.memOffset || 0));
    if (!isFinite(offset) || offset < 0) offset = 0;
    var limit = Number(opts.limit != null ? opts.limit : (S.memLimit || 25));
    if (!isFinite(limit) || limit < 1) limit = 25;
    limit = Math.min(50, Math.floor(limit));
    var filter = String(opts.filter != null ? opts.filter : (S.memFilter || 'all'));
    var sort = String(opts.sort != null ? opts.sort : (S.memSort || 'recent'));
    var p = '/api/membership/admin/users?limit=' + limit + '&offset=' + offset;
    if (q) p += '&q=' + encodeURIComponent(q);
    if (filter && filter !== 'all') p += '&filter=' + encodeURIComponent(filter);
    if (sort && sort !== 'recent') p += '&sort=' + encodeURIComponent(sort);
    return apiCall(p).then(function (r) {
      S.members = (r.users || []).map(function (u) {
        return { uid: String(u.uid || ''), name: String(u.name || ''), email: String(u.email || ''), vip: !!u.vip, until: Number(u.until || 0) };
      });
      S.memTotal = Number(r.total || S.members.length);
      S.memOffset = offset; S.memLimit = limit; S.memFilter = filter; S.memSort = sort;
      S.memHasMore = !!r.hasMore;
      return r;
    });
  }
  /* vẽ lại nhưng giữ con trỏ cho ô đang gõ (ô tìm danh bạ) */
  function redrawKeepingRole(role, caret) {
    redraw();
    try {
      var n = D.querySelector('[data-role="' + role + '"]');
      if (n) {
        n.focus();
        if (typeof caret === 'number' && n.setSelectionRange) n.setSelectionRange(caret, caret);
      }
    } catch (e) {}
  }
  var MEM_SEARCH_TIMER = 0, MEM_COMPOSE = false;
  function memSearchFromBox() {
    if (MEM_COMPOSE) return;
    var box = D.querySelector('[data-role="mem-q"]');
    var q = box ? String(box.value || '') : String(S.memQ || '');
    var caret = (box && D.activeElement === box && typeof box.selectionStart === 'number') ? box.selectionStart : null;
    S.memQ = q; S.memOffset = 0;
    if (S.conn === 'online' && CFG.key) realMemSearch(q);
    else redrawKeepingRole('mem-q', caret);
  }
  function loadMemberDetail(ident) {
    return apiCall('/api/membership/admin/detail?u=' + encodeURIComponent(ident)).then(function (r) {
      S.memDetail = { until: Number(r.until || 0), active: !!r.active, orders: Array.isArray(r.orders) ? r.orders : [], memberUid: String(r.memberUid || '') };
      /* đồng bộ dòng danh bạ để cờ VIP ngoài danh sách không nói dối */
      (S.members || []).forEach(function (m) {
        if (m.uid === r.uid || m.uid === S.memSel) { m.until = Number(r.until || 0); m.vip = !!r.active; }
      });
      return r;
    });
  }
  /* Bàn kiểm duyệt đơn (26/12/2026): đơn mới nhất TOÀN hệ thống + số liệu —
     webhook trượt thì admin thấy đơn treo ngay ở đây và “Duyệt tay” được. */
  function loadMemOrders() {
    return apiCall('/api/membership/admin/orders?limit=50').then(function (r) {
      S.memOrders = (r.orders || []).map(function (o) {
        return {
          referenceCode: String(o.referenceCode || ''), orderId: String(o.orderId || ''),
          uid: String(o.uid || ''), ownerUid: String(o.ownerUid || o.uid || ''),
          name: String(o.name || ''), email: String(o.email || ''),
          amount: Number(o.amount || 0), durationDays: Number(o.durationDays || 30),
          status: String(o.status || ''), createdAt: Number(o.createdAt || 0),
          settledAt: Number(o.settledAt || 0), manual: !!o.manual
        };
      });
      return r;
    });
  }
  function loadMemStats() {
    return apiCall('/api/membership/admin/stats').then(function (r) {
      S.memStats = { vipActive: Number(r.vipActive || 0), pending: Number(r.pending || 0), paid30: Number(r.paid30 || 0), revenue30: Number(r.revenue30 || 0) };
      return r;
    });
  }
  function realMemSearch(q) {
    S.memQ = String(q || '');
    S.memMsg = ''; S.memMsgTone = '';
    S.memOffset = 0;
    /* 26/12/2026: dán mã chuyển khoản (ssoxxxxxx gõ thường cũng nhận) — Worker
       tra đơn theo ref, trả đúng chủ đơn trong r.order; tự mở luôn hồ sơ gói
       thay vì bắt admin bấm thêm một lần. */
    var qt = S.memQ.trim();
    if (/^sso[a-z0-9]{6}$/i.test(qt)) qt = qt.toUpperCase();
    var box = D.querySelector('[data-role="mem-q"]');
    var keepFocus = !!box && D.activeElement === box;
    var caret = keepFocus && typeof box.selectionStart === 'number' ? box.selectionStart : null;
    return loadMembers(qt, { offset: 0 }).then(function (r) {
      if (r && r.order && r.users && r.users[0]) {
        var who = r.users[0];
        say('Đơn ' + r.order.referenceCode + ' (' + (r.order.status === 'paid' ? 'đã thanh toán' : 'chờ thanh toán') + ') — của ' + (who.name || who.email || who.uid) + '.');
        openMemberProfile(who.uid);
        return;
      }
      if (r && r.refMiss) say('Không có đơn nào mang mã ' + r.refMiss + '.', 'warn');
      redrawKeepingRole('mem-q', keepFocus ? caret : null);
    }).catch(function (e) {
      say('Không đọc được danh bạ bạn đọc: ' + ((e && e.message) || e), 'bad');
    });
  }
  function openMemberProfile(ident) {
    ident = String(ident || '').trim();
    if (!ident) return;
    S.memSel = ident; S.memArm = 0; S.memMsg = ''; S.memMsgTone = ''; S.memDetail = null;
    redraw();
    loadMemberDetail(ident).then(function (r) {
      /* dán email/uid tay: detail trả uid thật — chuyển lựa chọn sang uid đó và
         bảo đảm danh bạ có dòng tương ứng để card hiện tên/email */
      if (r && r.uid && r.uid !== S.memSel) {
        var has = (S.members || []).some(function (m) { return m.uid === r.uid; });
        if (!has) S.members.unshift({ uid: r.uid, name: '', email: ident.indexOf('@') > 0 ? ident : '', vip: !!r.active, until: Number(r.until || 0) });
        S.memSel = r.uid;
      }
      redraw();
    }).catch(function (e) {
      S.memMsg = 'Không đọc được hồ sơ gói: ' + ((e && e.message) || e); S.memMsgTone = 'bad';
      S.memDetail = { until: 0, active: false, orders: [] };
      redraw();
    });
  }
  function memAfterWrite(okMsg, ident) {
    return function (r) {
      WRITES += 1; setQuota();
      S.memMsg = okMsg + (r && r.until ? ' · hạn mới: ' + memFmtVn(r.until) : ''); S.memMsgTone = '';
      loadMemStats().catch(function () {});
      return loadMemberDetail(ident).catch(function () {});
    };
  }

  function loadAll(regP) {
    var first = regP || apiCall('/api/registry').then(function (reg) {
      hydrate(reg); redraw();
    });
    return first.then(function () {
      return Promise.allSettled([
        loadComments(), loadReports(),
        loadStats() /* voters gắn sau loadStats — cần STATS_ITEMS */.then(function () { return loadVoters().catch(function () {}); }),
        loadLog(), loadKv(), loadDo(), loadBook(S.selectedBook, true),
        loadMembers(S.memQ ? S.memQ.trim() : ''),
        loadMemOrders(), loadMemStats()
      ]);
    }).then(function () { setQuota(); redraw(); });
  }
  function loadStatic() {
    return fetch('/data/registry.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('Không đọc được /data/registry.json');
      return r.json();
    }).then(function (reg) {
      hydrate(reg);
      S.comments = []; S.reports = []; S.votes = [];
      S.members = []; S.memTotal = 0; S.memSel = ''; S.memDetail = null;
      S.memOrders = []; S.memStats = null; S.memSettleArm = '';
      replaceArr(M.SAMPLE_LOGS, []); replaceArr(M.SAMPLE_NOTIFS, [{ t: 'Chế độ đọc tĩnh · chỉ đọc', s: '/data/registry.json' }]);
      replaceArr(M.SAMPLE_READS, [0]);
      redraw();
      return loadStaticBook(S.selectedBook);
    });
  }
  function reload() {
    /* Nạp lại dữ liệu thì trang chủ lấy bản mới làm mốc “đã lưu” (nếu không
       sẽ báo ● Chưa lưu oan cho mọi thay đổi của người khác). */
    if (typeof window.hpClear === 'function') window.hpClear();
    if (S.conn === 'static') return loadStatic().catch(fail);
    if (!S.conn || S.conn === 'badkey' || S.conn === 'workererr') { go('dang-nhap'); return Promise.resolve(); }
    return loadAll().then(function () { say('Đã đọc lại dữ liệu thật từ KV.'); }).catch(function (e) { setConn(classify(e)); fail(e); });
  }

  /* ---------------- 4 · ghi dữ liệu thật ---------------- */
  function metaFromForm(base, m, couples) {
    var out = Object.assign({}, base || {});
    var cp = (couples || []).filter(function (x) { return String(x || '').trim(); });
    out.title = m.title || out.title || '';
    out.slug = m.slug || out.slug || '';
    out.author = m.author || '';
    out.couple = cp.join(', ');
    if (cp.length > 1) out.couples = cp.slice(); else delete out.couples;
    out.year = m.year || '';
    out.status = m.status || 'Đang cập nhật';
    out.countLabel = m.countLabel || out.countLabel || '0/—';
    out.is18 = !!m.is18;
    /* `updated` = NGÀY CÓ CHƯƠNG MỚI (worker tự ghi khi số chương đọc được
       tăng). Sửa mô tả / ảnh bìa / tình trạng mà gán lại hôm nay là bịa “vừa
       cập nhật”: trang chủ nhảy ngày dù độc giả chẳng có chương nào mới. Chỉ
       BỘ MỚI (base rỗng) mới ghi ngày hôm nay; bộ cũ thiếu ngày thì để thiếu —
       web xếp xuống cuối, ngày được Worker ghi khi chương mới lên sóng. */
    out.updated = m.updated || out.updated || ((base && base.slug) ? '' : today());
    if (!out.updated) delete out.updated;
    out.thumb = m.thumb === undefined ? (out.thumb || '') : m.thumb;
    out.slide = out.thumb;
    out.synFull = m.synopsis || '';
    out.syn = teaser(m.synopsis || out.synFull || out.syn || '', 220);
    /* Thể loại (01/12/2026, mục 2.1): form là MỘT ô chữ “Ngôn tình, Học đường”
       nhưng registry lưu MẢNG chuỗi. Rỗng ⇒ bỏ khoá (không ghi [] cho cả thư
       viện); cắt khoảng trắng thừa, bỏ trùng, giữ thứ tự nhập (chính đứng đầu). */
    var graw = m.genre != null ? m.genre : (out.genre != null ? out.genre : '');
    if (Array.isArray(graw)) graw = graw.join(', ');
    /* chữ hoa/thường của tên thể loại lấy theo bản đã có trong thư viện (cùng
       khoá genreKey) — xem genreCatalog(); trùng khoá thì chỉ giữ lần đầu */
    var canon = {}, gl = [];
    genreCatalog(base && base.slug).forEach(function (g) { canon[g.k] = g.name; });
    String(graw).split(/[,;]+/).forEach(function (x) {
      x = x.replace(/\s+/g, ' ').trim();
      if (!x) return;
      x = canon[genreKey(x)] || x;
      if (!gl.some(function (y) { return genreKey(y) === genreKey(x); })) gl.push(x);
    });
    if (gl.length) out.genre = gl; else delete out.genre;
    out.pubStatus = m.pubStatus || out.pubStatus || 'published';
    out.visibility = m.visibility || out.visibility || 'public';
    out.publishedAt = m.publishedAt || out.publishedAt || '';
    if (out.pubStatus !== 'scheduled' && out.pubStatus === 'published' && !out.publishedAt) out.publishedAt = today();
    delete out.tags;
    return out;
  }
  /* --------------------------------------------------------------------------
     CHẶN GHI ĐÈ NGÀY CẬP NHẬT Ở TẦNG GHI (đừng bỏ, rất dễ tái phát)
     --------------------------------------------------------------------------
     REG là ẢNH CHỤP registry lúc mở /admin. Worker thì tự bump `updated` của
     một bộ ngay khi có chương mới lên sóng (syncCountToRegistry). Admin ghi lại
     cả registry (Lưu trang chủ, lưu metadata, mốc lịch, xoá bộ, nhân bản…) mà
     dùng bản trong RAM là mỗi lần lưu lại đẩy NGÀY CŨ trở lại KV — đăng chương
     xong trang chủ vẫn hiện ngày cũ (đúng lỗi chủ trang báo 20/11).
     Nên: đọc bản mới nhất từ KV rồi hợp nhất NGÀY (chỉ tiến). Chỉ trường
     `updated` được lấy từ KV; `chapters`/`countLabel` giữ nguyên bản admin vì
     chủ trang có thể vừa sửa tay. Đọc lỗi thì ghi như cũ (không chặn thao tác).
  ------------------------------------------------------------------------- */
  /* TRƯỚC KHI GHI registry: chép lại những gì KV đang có mà bản trong RAM
     KHÔNG biết. Bản RAM là ảnh chụp lúc mở /admin (hoặc lúc nạp xong), nên nó
     thiếu mọi thứ đã xảy ra sau đó — kể cả chương vừa đăng từ tab khác.

     Sự cố 19–21/11: admin mở (RAM: bộ 6 chương, ngày 15/11) → đăng chương thứ
     7 (Worker ghi đúng: 7 chương, ngày 21/11) → bấm **Lưu bộ** ⇒ ghi đè bằng
     bản RAM ⇒ số chương về 6, NGÀY VỀ 15/11. Người dùng thấy "ngày vẫn sai"
     dù Worker thừa sự đúng. Bản cũ chỉ cứu `updated`, nên số chương vẫn lùi —
     và ngày cũng lùi theo vì bộ không còn "có chương mới".

     Nay chép lại ĐỦ: ngày (chỉ tiến), số chương + nhãn, trạng thái chờ, và cờ
     xuất bản. Số chương lấy theo bản GHI của Worker (đếm từ bản lưu chương),
     không theo con số trong RAM. */
  function mergeNewerUpdated(next, current) {
    if (!next || !current || !Array.isArray(next.lib) || !Array.isArray(current.lib)) return false;
    var fresh = {};
    current.lib.forEach(function (m) { if (m && m.slug) fresh[String(m.slug)] = m; });
    var touched = false;
    next.lib.forEach(function (m) {
      if (!m || !m.slug) return;
      var kv = fresh[String(m.slug)];
      if (!kv) return;
      /* ngày cập nhật: chỉ tiến */
      var kvDay = String(kv.updated || '').slice(0, 10);
      if (kvDay && kvDay > String(m.updated || '').slice(0, 10)) { m.updated = kvDay; touched = true; }
      /* số chương: Worker đếm từ BẢN LƯU CHƯƠNG nên nó là sự thật. Nhận cả
         tăng lẫn giảm (xoá chương là giảm thật) — RAM không được kéo lùi. */
      if (Number.isFinite(Number(kv.chapters)) && Number(m.chapters) !== Number(kv.chapters)) {
        m.chapters = Number(kv.chapters); touched = true;
      }
      if (kv.countLabel && String(m.countLabel || '') !== String(kv.countLabel)) { m.countLabel = String(kv.countLabel); touched = true; }
      if (Number.isFinite(Number(kv.pending)) && Number(m.pending) !== Number(kv.pending)) { m.pending = Number(kv.pending); touched = true; }
      /* cờ xuất bản / riêng tư: đổi ở tab khác thì cũng phải giữ */
      ['pubStatus', 'visibility', 'lock'].forEach(function (k) {
        if (kv[k] !== undefined && String(m[k] === undefined ? '' : m[k]) !== String(kv[k])) { m[k] = kv[k]; touched = true; }
      });
    });
    return touched;
  }
  function putRegistryLatest(next) {
    return apiCall('/api/registry').then(function (current) {
      /* chỉ nhận object registry hợp lệ; lỗi/khác kiểu thì bỏ qua */
      if (current && Array.isArray(current.lib)) mergeNewerUpdated(next, current);
      return null;
    }, function () { return null; }).then(function () {
      return apiCall('/api/registry', { method: 'PUT', body: next });
    });
  }
  function writeRegistry(reg, force) {
    var next = touch(clone(reg), 'ghi registry từ admin ssochuz');
    if (force) next.force = true;
    return putRegistryLatest(next).then(function () {
      REG = next; WRITES += 1; setQuota(); hydrate(next); redraw();
      return next;
    });
  }

  /* ---------------- 6b · DANH MỤC THỂ LOẠI (tab Thể loại, 08/12/2026) --------
     Danh mục = registry.settings.genres (mảng chuỗi). Đây là GỢI Ý, không phải
     hàng rào: ô Thể loại của từng bộ vẫn nhận tên mới tuỳ ý ("tuỳ chỉnh thêm
     genre ngoài đề xuất"). */
  function genreCatalogNames() {
    var out = [], seen = {};
    function push(x) {
      x = String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
      if (!x) return;
      var k = genreKey(x);
      if (seen[k]) return;
      seen[k] = 1; out.push(x);
    }
    var st = REG.settings && Array.isArray(REG.settings.genres) ? REG.settings.genres : [];
    st.forEach(push);
    /* mọi thể loại ĐANG DÙNG trong thư viện cũng thuộc danh mục, kể cả khi
       settings.genres chưa có (dữ liệu cũ, hoặc nhập từ form bộ). */
    (S.books || []).forEach(function (b) { splitGenres(b.genre).forEach(push); });
    return out;
  }
  /* đẩy danh mục + số cách viết lệch vào state để tab Thể loại vẽ */
  function syncGenreState() {
    var list = genreCatalogNames();
    S.genreList = list;
    /* số thể loại có >1 cách viết trong thư viện (cùng genreKey khác chuỗi) */
    var vars = {}, n = 0;
    (S.books || []).forEach(function (b) {
      splitGenres(b.genre).forEach(function (x) {
        var k = genreKey(x);
        vars[k] = vars[k] || {};
        vars[k][x.trim()] = 1;
      });
    });
    Object.keys(vars).forEach(function (k) { if (Object.keys(vars[k]).length > 1) n++; });
    S.genreVariants = n;
    /* ô nhập của tab: giữ bản đang gõ nếu có, chưa có thì lấy danh mục */
    if (S.models['gf-new'] == null) S.models['gf-new'] = list.join(', ');
    fillGenreDatalist();
  }
  function parseGenreList(v) {
    var out = [], seen = {};
    splitGenres(v).forEach(function (x) {
      var k = genreKey(x);
      if (!k || seen[k]) return;
      seen[k] = 1; out.push(x);
    });
    return out;
  }
  function saveGenreCatalog(list, done) {
    if (!ensureOnline()) return;
    var next = clone(REG);
    next.settings = Object.assign({}, next.settings || {});
    if (list.length) next.settings.genres = list; else delete next.settings.genres;
    writeRegistry(next).then(function () {
      if (done) done();
      say('Đã lưu ' + list.length + ' thể loại trong danh mục lên KV.');
    }).catch(fail);
  }
  /* Đổi tên/gộp = ghi lại genre của MỌI bộ đang mang một tên cùng genreKey.
     Dùng chung cho “Đổi tên” (rename) và “Gộp về tên đã chọn” (variants).
     Trả về số bộ bị ghi lại. settings.genres cũng đổi theo. */
  function rewriteGenreEverywhere(next, fromKey, to, listRef) {
    var touched = 0;
    (next.lib || []).forEach(function (m) {
      if (!m || !m.genre) return;
      var arr = (Array.isArray(m.genre) ? m.genre.slice() : String(m.genre).split(/[,;]+/))
        .map(function (x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); })
        .filter(Boolean);
      var out = [];
      arr.forEach(function (x) {
        var y = genreKey(x) === fromKey ? to : x;
        if (!out.some(function (z) { return genreKey(z) === genreKey(y); })) out.push(y);
      });
      if (out.join('\u0001') !== arr.join('\u0001')) touched++;
      if (out.length) m.genre = out; else delete m.genre;
    });
    next.settings = Object.assign({}, next.settings || {});
    /* Gộp hàng loạt gọi hàm này N lượt nối tiếp nhau, không render() ở giữa nên
       val('gf-new') vẫn là chữ gốc trên DOM — đọc lại nó mỗi lượt sẽ làm mất
       phần chuẩn hoá của các lượt trước (bug vòng 21: settings.genres chỉ giữ
       được lượt gộp cuối). listRef là danh sách cộng dồn xuyên suốt các lượt. */
    var list = (Array.isArray(listRef) ? listRef.slice() : parseGenreList(val('gf-new')))
      .map(function (x) { return genreKey(x) === fromKey ? to : x; });
    if (!list.some(function (x) { return genreKey(x) === genreKey(to); })) list.push(to);
    next.settings.genres = parseGenreList(list.join(', '));
    if (!next.settings.genres.length) delete next.settings.genres;
    S.models['gf-new'] = (next.settings.genres || []).join(', ');
    if (Array.isArray(listRef)) { listRef.length = 0; (next.settings.genres || []).forEach(function (x) { listRef.push(x); }); }
    return touched;
  }
  function applyGenreRewrite(fromKey, to, note) {
    var next = clone(REG);
    var touched = rewriteGenreEverywhere(next, fromKey, to);
    return writeRegistry(next).then(function () {
      say(note + ' — ' + touched + ' bộ đã được ghi lại theo “' + to + '”.');
    });
  }
  function realGenreSave() {
    var list = parseGenreList(val('gf-new'));
    /* ghi luôn vào ô đang gõ để hiện đúng dạng đã chuẩn hoá (bỏ trùng) */
    S.models['gf-new'] = list.join(', ');
    saveGenreCatalog(list);
  }
  function realGenreDrop(el) {
    if (!ensureOnline()) return;
    var name = String(el.dataset.id || '');
    var k = genreKey(name);
    var list = parseGenreList(val('gf-new')).filter(function (x) { return genreKey(x) !== k; });
    var used = (S.books || []).filter(function (b) {
      return splitGenres(b.genre).some(function (x) { return genreKey(x) === k; });
    }).length;
    if (used) {
      say('“' + name + '” đang được ' + used + ' bộ dùng — bỏ khỏi danh mục thì bộ vẫn giữ thể loại này. Dùng “Đổi tên” nếu muốn gộp.', 'warn');
    }
    S.models['gf-new'] = list.join(', ');
    saveGenreCatalog(list);
  }
  /* Đổi tên = gộp: mọi bộ đang mang tên cũ (cùng genreKey) được ghi thành tên
     mới, và danh mục thay chỗ. Đúng ca "học đường" ↔ "Học đường".
     29/12/2026: thay prompt() của trình duyệt bằng modal trong web (ô nhập
     sẵn chữ hiện tại, Enter xác nhận, hiện rõ số bộ sẽ bị ghi lại). */
  function realGenreRename(el) {
    if (!ensureOnline()) return;
    var from = String(el.dataset.id || ''), k = genreKey(from);
    if (!from) return;
    var hit = (S.books || []).filter(function (b) {
      return splitGenres(b.genre).some(function (x) { return genreKey(x) === k; });
    }).length;
    M.openGenreRename(from, hit, function (to) {
      to = String(to || '').replace(/\s+/g, ' ').trim();
      if (!to || to === from) return;
      if (genreKey(to) === k) { say('Hai tên chỉ khác chữ hoa/thường — sửa ở ô danh mục là đủ.', 'info'); return; }
      applyGenreRewrite(k, to, 'Đã đổi “' + from + '” → “' + to + '”').catch(fail);
    });
  }
  /* Gộp các cách viết lệch về tên đại diện admin đã chọn trong nhóm
     (radio data-to). Cùng lõi rewriteGenreEverywhere với Đổi tên. */
  function realGenreMerge(el) {
    if (!ensureOnline()) return;
    var grp = el.closest ? el.closest('.gvar-group') : null;
    var checked = grp ? grp.querySelector('input[type=radio]:checked') : null;
    var to = checked ? String(checked.dataset.to || '') : '';
    var k = String(el.dataset.key || '');
    if (!k) return;
    if (!to) { say('Chọn tên đại diện cho nhóm này trước đã.', 'warn'); return; }
    var hit = (S.books || []).filter(function (b) {
      return splitGenres(b.genre).some(function (x) { return genreKey(x) === k; });
    }).length;
    M.openSimple('Gộp thể loại thành “' + to + '”',
      'Mọi cách viết lệch của nhóm này trong thư viện (' + hit + ' bộ) và trong danh mục sẽ được ghi lại theo “' + to + '”. Không hoàn tác được.',
      function () { applyGenreRewrite(k, to, 'Đã gộp thành “' + to + '”').catch(fail); },
      'Gộp', true);
  }
  /* Gộp HÀNG LOẠT chữ lệch (vòng 21 · Tab Thể loại v3): admin tick nhiều nhóm
     trong tab “Dọn chữ lệch”, mỗi nhóm giữ tên đại diện cạnh radio giống gộp lẻ.
     Ghi lại MỌI bộ + danh mục trong MỘT lượt writeRegistry (1 PUT), không phải
     N lượt như gộp lẻ nối tiếp nhau. */
  function realGenreMergeBulk(items) {
    if (!ensureOnline()) return;
    items = (items || []).filter(function (x) { return x && x.key && x.to; });
    if (!items.length) { say('Chưa chọn nhóm nào.', 'warn'); return; }
    var next = clone(REG);
    var touchedTotal = 0, names = [];
    var listRef = parseGenreList(val('gf-new'));
    items.forEach(function (it) {
      touchedTotal += rewriteGenreEverywhere(next, it.key, it.to, listRef);
      names.push(it.to);
    });
    writeRegistry(next).then(function () {
      say('Đã gộp ' + items.length + ' nhóm (' + names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '') + ') — ' + touchedTotal + ' bộ đã ghi lại.');
    }).catch(fail);
  }
  window.__czGenreMergeBulk = realGenreMergeBulk;

  function realGenreRebuild() {
    /* "Dùng lại danh mục thư viện": lấy mọi thể loại ĐANG DÙNG, thêm vào danh mục
       (giữ tên đang có trong danh mục nếu cùng khoá). Không xoá tên nào. */
    var list = genreCatalogNames();
    S.models['gf-new'] = list.join(', ');
    saveGenreCatalog(list);
  }

  function realSubmitNew() {
    if (!ensureOnline()) return;
    var t = val('nb-t').trim(), sl = slugify(val('nb-slug') || t), a = val('nb-a').trim();
    M.clearErrors(['nb-t', 'nb-slug', 'nb-a']);
    if (!t) M.setErr('nb-t', 'Tên bộ không được để trống.');
    if (!sl) M.setErr('nb-slug', 'Slug không được để trống.');
    else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sl)) M.setErr('nb-slug', 'Slug chỉ gồm chữ thường, số và gạch ngang.');
    if (!a) M.setErr('nb-a', 'Tác giả gốc không được để trống.');
    if (S.errors['nb-t'] || S.errors['nb-slug'] || S.errors['nb-a']) { M.focusFirst(['nb-t', 'nb-slug', 'nb-a']); say('Form còn lỗi.', 'bad'); return; }
    if ((REG.lib || []).some(function (m) { return m.slug === sl; })) { say('Slug đã tồn tại: ' + sl, 'bad'); return; }
    var couples = (S.couples.nb || []).filter(function (x) { return String(x || '').trim(); });
    var first = val('nb-chapter').trim();
    /* Chương đầu tiên của bộ mới cũng là NHÁP: bộ vừa tạo chưa ai đọc lại.
       countLabel đếm theo chương ĐANG HIỆN nên bộ mới = 0/1, không phải 1/1. */
    var chapters = first ? [{ t: 'Chương 1', html: textToHtml(first), status: 'draft' }] : [];
    var meta = metaFromForm({}, {
      title: t, slug: sl, author: a, year: val('nb-year') || String(new Date().getFullYear()), genre: val('nb-genre'),
      status: S.models['nb-st'] || 'Đang cập nhật', countLabel: chapters.length ? '0/1' : '0/—',
      is18: checked('nb-18'), synopsis: val('nb-sum'), pubStatus: S.models['nb-pub'] || 'draft',
      visibility: S.models['nb-vis'] || 'public', thumb: S.models['nb-cover'] || ''
    }, couples);
    meta.chapters = 0;
    var book = { title: t, slug: sl, author: a, couple: meta.couple, chapters: chapters };
    if (meta.couples && meta.couples.length > 1) book.couples = meta.couples.slice();
    var next = clone(REG); next.lib = (next.lib || []).concat([meta]);
    apiCall('/api/book/' + encodeURIComponent(sl), { method: 'PUT', body: book, timeout: 120000 })
      .then(function () { WRITES += 1; return writeRegistry(next); })
      .then(function () {
        Object.keys(S.models).forEach(function (k) { if (k.indexOf('nb-') === 0) delete S.models[k]; });
        S.couples.nb = ['']; S.selectedBook = sl;
        applyBook(sl, book);
        say('Đã tạo bộ “' + t + '” và ghi lên KV.'); go('thu-vien');
      }).catch(fail);
  }

  function realSaveEdit() {
    if (!ensureOnline()) return;
    var oldSlug = S.selectedBook;
    if (!oldSlug) { say('Chọn một bộ trong Thư viện trước.', 'bad'); return; }
    var base = findMeta(oldSlug);
    if (!base) { say('Không tìm thấy bộ trong registry.', 'bad'); return; }
    var t = val('eb-t').trim(), sl = slugify(val('eb-slug') || t), a = val('eb-a').trim();
    M.clearErrors(['eb-t', 'eb-slug', 'eb-a']);
    if (!t) M.setErr('eb-t', 'Tên bộ không được để trống.');
    if (!sl) M.setErr('eb-slug', 'Slug không được để trống.');
    else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sl)) M.setErr('eb-slug', 'Slug chỉ gồm chữ thường, số và gạch ngang.');
    if (!a) M.setErr('eb-a', 'Tác giả gốc không được để trống.');
    if (S.errors['eb-t'] || S.errors['eb-slug'] || S.errors['eb-a']) { M.focusFirst(['eb-t', 'eb-slug', 'eb-a']); say('Form còn lỗi.', 'bad'); return; }
    if (sl !== oldSlug && (REG.lib || []).some(function (m) { return m.slug === sl; })) { say('Slug mới đã tồn tại: ' + sl, 'bad'); return; }
    var couples = (S.couples.eb || []).filter(function (x) { return String(x || '').trim(); });
    /* Chỉ dự phòng lấy couple cũ khi form CHƯA nạp couple (S.couples.eb chưa là mảng).
       Khi đã nạp — kể cả chọn "Không có couple" ⇒ mảng rỗng — phải tôn trọng giá trị
       form, không quay lại couple cũ, nếu không clear couple không生效. */
    if (!couples.length && !Array.isArray(S.couples.eb)) couples = String(base.couple || '').split(/,\s*/).filter(Boolean);
    var meta = metaFromForm(base, {
      title: t, slug: sl, author: a, year: val('eb-year') || base.year || '', genre: val('eb-genre'),
      status: S.models['eb-st'] || base.status, countLabel: base.countLabel,
      is18: checked('eb-18'), synopsis: val('eb-sum'), pubStatus: S.models['eb-pub'] || base.pubStatus || 'published',
      visibility: S.models['eb-vis'] || base.visibility || 'public', thumb: S.models['eb-cover'] || base.thumb || '',
      publishedAt: base.publishedAt || ''
    }, couples);
    meta.chapters = Number(base.chapters) || 0;
    var next = clone(REG);
    var idx = (next.lib || []).findIndex(function (m) { return m.slug === oldSlug; });
    if (idx < 0) { say('Registry không còn bộ này.', 'bad'); return; }
    next.lib[idx] = meta;
    /* số chương/nhãn của bộ ĐANG SỬA lấy theo bản lưu đã tải (nguồn sự thật),
       không theo con số cũ trong RAM — xem syncMetaCounts(). */
    try { syncMetaCounts(next, oldSlug, liveCountOfBook(oldSlug)); } catch (e) {}
    function renameRefs(reg, from, to) {
      if (from === to) return;
      function ren(list) {
        return list.map(function (x) {
          var s = typeof x === 'string' ? x : (x && x.slug);
          if (s !== from) return x;
          return typeof x === 'string' ? to : Object.assign({}, x, { slug: to });
        });
      }
      ['slides', 'editorChoice'].forEach(function (key) {
        if (Array.isArray(reg[key])) reg[key] = ren(reg[key]);
      });
      if (reg.settings && Array.isArray(reg.settings.editorChoice)) {
        reg.settings.editorChoice = ren(reg.settings.editorChoice);
      }
      if (reg.schedule && Array.isArray(reg.schedule.items)) {
        reg.schedule.items = reg.schedule.items.map(function (x) {
          return (x && x.slug === from) ? Object.assign({}, x, { slug: to }) : x;
        });
      }
    }
    var chain, moved = null;
    if (sl !== oldSlug) {
      chain = apiCall('/api/book/' + encodeURIComponent(oldSlug))
        .then(function (b) {
          moved = Object.assign({}, b, { slug: sl, title: t, author: a, couple: meta.couple });
          if (meta.couples && meta.couples.length > 1) moved.couples = meta.couples.slice();
          return apiCall('/api/book/' + encodeURIComponent(sl), { method: 'PUT', body: moved, timeout: 120000 });
        })
        .then(function () { WRITES += 1; renameRefs(next, oldSlug, sl); return writeRegistry(next); })
        .then(function () { return apiCall('/api/book/' + encodeURIComponent(oldSlug), { method: 'DELETE' }).catch(function () {
          /* Bản cũ không xoá được ⇒ 2 quyển trùng slug — báo để xoá tay, đừng nuốt lỗi. */
          say('Đã lưu slug mới nhưng chưa xoá được bản cũ “' + oldSlug + '” trên KV — xoá tay trong Thư viện để tránh trùng lặp.', 'warn');
        }); })
        .then(function () { WRITES += 1; });
    } else chain = writeRegistry(next);
    chain.then(function () {
      S.selectedBook = sl; window.initEditModels(M.getBook(sl));
      if (sl !== oldSlug && moved && (BOOK_SLUG === oldSlug || !BOOK_SLUG)) {
        applyBook(sl, moved, true);
      }
      say('Đã lưu metadata “' + t + '” lên KV.'); redraw();
    }).catch(fail);
  }

  function dropBookRefs(reg, slug) {
    function keep(x) {
      var s = typeof x === 'string' ? x : x && x.slug;
      return s !== slug;
    }
    ['slides', 'editorChoice'].forEach(function (key) {
      if (Array.isArray(reg[key])) reg[key] = reg[key].filter(keep);
    });
    if (reg.settings && Array.isArray(reg.settings.editorChoice)) {
      reg.settings.editorChoice = reg.settings.editorChoice.filter(keep);
    }
    if (reg.schedule && Array.isArray(reg.schedule.items)) {
      reg.schedule.items = reg.schedule.items.filter(function (x) { return !(x && x.slug === slug); });
    }
  }
  function realDeleteBook(id) {
    if (!ensureOnline()) return;
    var slug = id || S.selectedBook;
    var b = (REG.lib || []).find(function (m) { return m.slug === slug; });
    if (!b) { say('Không tìm thấy bộ.', 'bad'); return; }
    M.openStrong('Xoá bộ truyện khỏi KV', 'Gõ đúng slug để xoá vĩnh viễn bộ và toàn bộ chương trên KV.', slug, function () {
      var next = clone(REG);
      next.lib = (next.lib || []).filter(function (m) { return m.slug !== slug; });
      dropBookRefs(next, slug);
      apiCall('/api/book/' + encodeURIComponent(slug), { method: 'DELETE' })
        .then(function () { WRITES += 1; return writeRegistry(next, !next.lib.length); })
        .then(function () {
          S.sel.delete(slug);
          if (S.selectedBook === slug) S.selectedBook = (S.books[0] || {}).id || null;
          if (BOOK_SLUG === slug) {
            BOOK_SLUG = ''; BOOK = null; S.chapters = []; S.activeChapter = 0;
            delete S.models['chapter-title']; syncChaptersToState();
            S.chapterBook = S.selectedBook;
            if (S.selectedBook) loadBook(S.selectedBook).catch(function () {});
          } else if (S.chapterBook === slug) {
            S.chapterBook = BOOK_SLUG || S.selectedBook;
          }
          say('Đã xoá “' + b.title + '” khỏi KV.'); redraw();
        }).catch(fail);
    }, 'Xoá vĩnh viễn');
  }

  /* Gợi ý mật mã đang lưu trên KV của bộ đang mở (GET /api/book với ADMIN_KEY
     đọc trọn bộ, gồm lock.hint). Chưa tải bộ / bộ khác / chưa khóa ⇒ ''. */
  function bookHint(slug) {
    return (BOOK && BOOK_SLUG === slug && BOOK.lock && BOOK.lock.hint) ? String(BOOK.lock.hint) : '';
  }
  function setLocalLock(slug, locked, hint) {
    if (!BOOK || BOOK_SLUG !== slug) return;
    if (!locked) { delete BOOK.lock; return; }
    if (!BOOK.lock || typeof BOOK.lock !== 'object') BOOK.lock = {};
    if (hint) BOOK.lock.hint = hint; else delete BOOK.lock.hint;
  }
  function realSetLock(v) {
    if (!ensureOnline()) return;
    var slug = S.selectedBook;
    if (!slug) return;
    var b = M.getBook(slug);
    if (v === 1) {
      var p1 = val('eb-pass'), p2 = val('eb-pass2'), hint = val('eb-hint');
      /* công tắc "Đang khóa bộ này" cũng gọi đường này: sai validate phải vẽ lại
         để công tắc bật nhấp nháy trả về đúng trạng thái KV (nó không có data-model) */
      if (p1.length < 8 || p1 !== p2) { say('Mật mã tối thiểu 8 ký tự và phải khớp nhau.', 'bad'); redraw(); return; }
      if (hint.length > 120) { say('Gợi ý tối đa 120 ký tự (hiện ' + hint.length + ').', 'bad'); redraw(); return; }
      /* gửi kèm `hint`: Worker lưu gợi ý cùng lúc với mật mã; ô để trống = xoá gợi ý cũ */
      M.openStrong('Đặt / đổi mật mã', 'Ghi mật mã mới lên KV cho bộ này.' + (hint ? ' Gợi ý khi quên: “' + hint + '”.' : ''), 'ĐẶT KHOÁ', function () {
        apiCall('/api/lock/set', { method: 'POST', body: { slug: slug, password: p1, hint: hint } })
          .then(function () {
            b.lock = true; setLocalLock(slug, true, hint); S.models['eb-hint'] = hint;
            say('Đã đặt mật mã trên KV.' + (hint ? ' Đã lưu gợi ý.' : '')); redraw();
          }).catch(fail);
      }, 'Đặt khoá');
    } else {
      M.openStrong('Bỏ khoá mật mã', 'Gỡ mật mã khỏi KV. Gõ đúng slug để xác nhận.', slug, function () {
        apiCall('/api/lock/set', { method: 'POST', body: { slug: slug, password: '' } })
          .then(function () {
            b.lock = false; setLocalLock(slug, false, ''); S.models['eb-hint'] = '';
            say('Đã bỏ khoá trên KV.'); redraw();
          }).catch(fail);
      }, 'Bỏ khoá');
    }
  }
  /* Chỉ sửa gợi ý, KHÔNG đổi mật mã: body {slug, hint} KHÔNG có trường password —
     Worker 1.23.0 coi "thiếu password + có hint + bộ đang khóa" là sửa gợi ý.
     Gửi password rỗng sẽ là BỎ KHÓA, nên không bao giờ thêm trường đó vào đây.
     Bộ chưa khóa thì từ chối tại máy (Worker sẽ hiểu là bỏ khóa + ghi nhật ký oan). */
  function realSaveLockHint() {
    if (!ensureOnline()) return;
    var slug = S.selectedBook;
    if (!slug) return;
    var b = M.getBook(slug);
    if (!b.lock) { say('Bộ này chưa khóa — đặt mật mã trước, gợi ý lưu kèm lần đó.', 'bad'); return; }
    var hint = val('eb-hint');
    if (hint.length > 120) { say('Gợi ý tối đa 120 ký tự (hiện ' + hint.length + ').', 'bad'); return; }
    apiCall('/api/lock/set', { method: 'POST', body: { slug: slug, hint: hint } })
      .then(function (r) {
        var h = (r && typeof r.hint === 'string') ? r.hint.replace(/\s+/g, ' ').trim() : hint;
        setLocalLock(slug, true, h); S.models['eb-hint'] = h;
        say(h ? 'Đã lưu gợi ý mật mã.' : 'Đã xoá gợi ý mật mã.');
      })
      .catch(fail);
  }
  /* Lượt nhập sai mật mã của bộ đang mở trong cửa sổ 15 phút (Worker ghi KV từ
     lần sai thứ 2, nên 0 = chưa ghi nhận). Toạ độ lấy từ /api/admin/lockfail. */
  function realLockFail() {
    if (!ensureOnline()) return;
    var slug = S.selectedBook;
    if (!slug) return;
    apiCall('/api/admin/lockfail')
      .then(function (r) {
        var items = (r && Array.isArray(r.items)) ? r.items : [];
        var it = items.find(function (x) { return !!x && x.slug === slug; });
        var n = it ? (Number(it.n) || 0) : 0;
        var lim = (r && r.limit) ? Number(r.limit) : 40;
        var win = (r && r.windowSec) ? Math.max(1, Math.round(Number(r.windowSec) / 60)) : 15;
        var span = win + ' phút qua';
        if (n >= lim) say('ĐANG TẠM CHẶN: ' + n + '/' + lim + ' lần nhập sai trong ' + span + '.', 'bad');
        else if (n > 0) say(n + '/' + lim + ' lần nhập sai trong ' + span + '.', 'warn');
        else say('Chưa ghi nhận lần nhập sai nào của bộ này trong ' + span + '.', 'ok');
      })
      .catch(fail);
  }

  function realCloneBook() {
    if (!ensureOnline()) return;
    var src = M.getBook(S.selectedBook);
    var slug = slugify(String(src.slug || '') + '-ban-sao');
    M.openStrong('Nhân bản bộ', 'Tạo bản sao thật trên KV: ' + (src.t || ''), 'NHÂN BẢN', function () {
      apiCall('/api/book/' + encodeURIComponent(src.slug)).then(function (book) {
        var moved = Object.assign({}, book, { slug: slug, title: (src.t || '') + ' (bản sao)' });
        var meta = Object.assign({}, findMeta(src.slug) || {}, { slug: slug, title: moved.title, chapters: (moved.chapters || []).length });
        var next = clone(REG); next.lib = (next.lib || []).concat([meta]);
        return apiCall('/api/book/' + encodeURIComponent(slug), { method: 'PUT', body: moved, timeout: 120000 })
          .then(function () { WRITES += 1; return writeRegistry(next); });
      }).then(function () { say('Đã nhân bản lên KV.'); go('thu-vien'); }).catch(fail);
    }, 'Nhân bản');
  }

  function realSaveChapter(forceStatus) {
    if (!ensureOnline()) return;
    if (chPutBusy()) return;
    var slug = BOOK_SLUG;
    if (!slug) { say('Chưa nạp dữ liệu chương — chọn bộ rồi bấm Quản lý chương.', 'bad'); return; }
    var idx = Math.max(0, Math.min(S.activeChapter || 0, S.chapters.length));
    var titleEl = D.getElementById('chapterTitle');
    var title = String(titleEl ? titleEl.value : ((S.chapters[idx] || {}).t || '')).trim() || suggestNextChapTitle(S.chapters.slice(0, idx));
    var ed = D.getElementById('editor');
    var rawDom = ed ? ed.innerHTML : (S.editorSeed || '');
    if (/\bsrc\s*=\s*['"]?\s*(?:blob:|data:)/i.test(rawDom)) {
      say('Còn ảnh tạm (blob:/data:) chưa tải lên Worker — hãy dùng nút Ảnh vào chương.', 'bad');
      return;
    }
    var html = htmlForStorage(rawDom);
    /* Không có trạng thái đang chọn (chương hoàn toàn mới) ⇒ NHÁP, không phải
       xuất bản: bản cũ mặc định 'published' nên bấm Lưu là lên sóng luôn. */
    var status = forceStatus || S.chapterStatus || (S.chapters[idx] && S.chapters[idx].s) || 'draft';
    S.chapterStatus = status;
    /* Hẹn giờ thiếu mốc giờ ⇒ cấm PUT: Worker nhận at rỗng sẽ xoá mốc hẹn
       mà status vẫn 'scheduled' — chương treo chờ vô hạn. Đọc ô đang hiển
       thị (WYSIWYG) vì state có thể lệch nếu gán giá trị không bắn event. */
    var atIso = '';
    if (status === 'scheduled') {
      var atEl = D.getElementById('chapterAt');
      var atRaw = (atEl && String(atEl.value || '').trim()) || String(S.chapterAt || '').trim();
      atIso = localInputToIso(atRaw);
      if (!atIso) {
        say('Chương hẹn giờ cần mốc “Chương lên sóng lúc” — hãy chọn ngày giờ rồi lưu lại.', 'bad');
        return;
      }
      S.chapterAt = atRaw;
    }
    var body = { index: idx, chapter: { t: title, html: html, status: status, at: atIso } };
    setChapterPutLock(true);
    apiCall('/api/book/' + encodeURIComponent(slug) + '/chapter', { method: 'PUT', body: body, timeout: 120000 })
      .then(function (res) {
        WRITES += 1; setQuota();
        /* vá số chương + NGÀY CẬP NHẬT theo Worker (nó vừa ghi ngày mới) */
        applySyncMeta(findMeta(slug), res && res.registry);
        if (!BOOK || typeof BOOK !== 'object') BOOK = { chapters: [] };
        if (!Array.isArray(BOOK.chapters)) BOOK.chapters = [];
        BOOK.chapters[idx] = body.chapter;
        var row = { t: title, b: titleOf(slug), s: status, d: atIso, html: html, _dirty: false };
        if (S.chapters[idx]) S.chapters[idx] = row;
        else S.chapters.push(row);
        S.activeChapter = idx;
        delete S.models['chapter-title'];
        clearChapterDraft(slug, idx);
        DIRTY_CHAPTER = false; DRAFT_SAVED_AT = '';
        S.editorSeed = htmlForEditor(html);
        FORCE_EDITOR_SEED = true;
        S.savedAt = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        syncBookCountsInState(slug, BOOK.chapters);
        say(status === 'draft'
          ? ('Đã lưu NHÁP "' + title + '" · độc giả chưa thấy — bấm Xuất bản khi soạn xong.')
          : status === 'published'
            ? ('Đã xuất bản "' + title + '" · độc giả đọc được ngay.')
            : status === 'scheduled'
              ? ('Đã lưu "' + title + '" · chương lên sóng đúng mốc giờ đã đặt.')
              : ('Đã lưu "' + title + '" ở trạng thái Ẩn · độc giả không thấy.'));
        var saveCap = captureFocusCap();
        redraw();
        restoreFocusCap(saveCap);
      }).catch(fail).then(function () { setChapterPutLock(false); });
  }
  function realChapterAdd() {
    if (!ensureOnline()) return;
    if (chPutBusy()) return;
    var slug = BOOK_SLUG;
    if (!slug) { say('Chưa nạp dữ liệu chương — chọn bộ rồi bấm Quản lý chương.', 'bad'); return; }
    snapshotLiveEditor();
    var idx = S.chapters.length;
    var nextTitle = suggestNextChapTitle(S.chapters);
    /* Chương mới LUÔN vào dạng nháp: nội dung còn trống, chưa ai biên tập.
       Bản cũ để 'published' nên vừa bấm Thêm là độc giả đã thấy một chương
       rỗng ngoài web. */
    var ch = { t: nextTitle, html: '<p>' + esc(nextTitle) + '</p>', status: 'draft' };
    setChapterPutLock(true);
    apiCall('/api/book/' + encodeURIComponent(slug) + '/chapter', { method: 'PUT', body: { index: idx, chapter: ch } })
      .then(function (res) {
        WRITES += 1; setQuota();
        applySyncMeta(findMeta(slug), res && res.registry);
        if (!BOOK || typeof BOOK !== 'object') BOOK = { chapters: [] };
        if (!Array.isArray(BOOK.chapters)) BOOK.chapters = [];
        BOOK.chapters[idx] = ch;
        S.chapters.push({ t: ch.t, b: titleOf(slug), s: 'draft', d: '', html: ch.html, _dirty: false });
        S.activeChapter = idx;
        S.editorPreview = false;
        delete S.models['chapter-title'];
        syncChaptersToState();
        syncBookCountsInState(slug, BOOK.chapters);
        /* Thêm chương mới phải THẤY ngay: đang lọc/tìm thì chương mới (Nháp)
           dễ bị lọc trôi mất — bỏ lọc */
        S.chapterFilter = 'all';
        S.chapterQuery = '';
        say('Đã thêm "' + ch.t + '" ở dạng NHÁP · độc giả chưa thấy. Soạn xong bấm Xuất bản.', 'info');
        redraw();
        var tInp = D.getElementById('chapterTitle');
        if (tInp) { tInp.focus(); try { tInp.select(); } catch (e) {} }
      }).catch(fail).then(function () { setChapterPutLock(false); });
  }
  function realChapterDelete(idx) {
    if (!ensureOnline()) return;
    var slug = BOOK_SLUG;
    if (!slug) { say('Chưa nạp dữ liệu chương — chọn bộ rồi bấm Quản lý chương.', 'bad'); return; }
    if (!S.chapters[idx]) return;
    var victimTitle = S.chapters[idx].t || ('Chương ' + (idx + 1));
    M.openStrong('Xoá chương khỏi KV', 'Xoá "' + victimTitle + '" · không hoàn tác.', 'XOÁ', function () {
      if (chPutBusy()) return;
      setChapterPutLock(true);
      apiCall('/api/book/' + encodeURIComponent(slug) + '/chapter', { method: 'PUT', body: { index: idx, remove: true } })
        .then(function (res) {
          WRITES += 1; setQuota();
          applySyncMeta(findMeta(slug), res && res.registry);
          /* Nháp theo index: xoá i ⇒ bỏ nháp i, nháp sau i lùi 1 theo danh sách */
          rekeyChapterDraftsAfterDelete(slug, idx);
          if (BOOK && Array.isArray(BOOK.chapters)) BOOK.chapters.splice(idx, 1);
          S.chapters.splice(idx, 1);
          S.activeChapter = Math.max(0, Math.min(idx, Math.max(0, S.chapters.length - 1)));
          delete S.models['chapter-title'];
          syncChaptersToState();
          syncBookCountsInState(slug, BOOK ? BOOK.chapters : []);
          say('Đã xoá chương "' + victimTitle + '" trên KV.');
          redraw();
          /* Trả focus về nút chương sau khi dựng lại — không thì Tab bị văng khỏi danh sách */
          var delFocus = D.querySelector('#chapterListBody [data-act="chapter-select"][data-idx="' + S.activeChapter + '"]');
          if (delFocus && delFocus.focus) delFocus.focus();
        }).catch(fail).then(function () { setChapterPutLock(false); });
    }, 'Xoá chương');
  }
  function realChapterMove(idx, dir) {
    moveChapterTo(idx, idx + dir);
  }
  /* Cung cấp cho cả nút Lên/Xuống lẫn kéo-thả: đưa chương từ idx sang to */
  function moveChapterTo(idx, to) {
    if (!ensureOnline()) return;
    var slug = BOOK_SLUG;
    if (!slug) { say('Chưa nạp dữ liệu chương — chọn bộ rồi bấm Quản lý chương.', 'bad'); return; }
    if (idx === to || to < 0 || to >= S.chapters.length || idx < 0) return;
    if (chPutBusy()) return;
    snapshotLiveEditor();
    setChapterPutLock(true);
    apiCall('/api/book/' + encodeURIComponent(slug) + '/chapter', { method: 'PUT', body: { from: idx, to: to } })
      .then(function (res) { applySyncMeta(findMeta(slug), res && res.registry); return res; })
      .then(function () {
        WRITES += 1; setQuota();
        if (BOOK && Array.isArray(BOOK.chapters)) { var t = BOOK.chapters[idx]; BOOK.chapters[idx] = BOOK.chapters[to]; BOOK.chapters[to] = t; }
        var tmp = S.chapters[idx]; S.chapters[idx] = S.chapters[to]; S.chapters[to] = tmp;
        if (S.activeChapter === idx) S.activeChapter = to;
        else if (S.activeChapter === to) S.activeChapter = idx;
        /* Nháp đi theo chương: đổi 2 index ⇒ đổi 2 khoá nháp tương ứng */
        swapChapterDrafts(slug, idx, to);
        delete S.models['chapter-title'];
        syncChaptersToState();
        say('Đã đổi thứ tự chương trên KV.');
        redraw();
        var mvFocus = D.querySelector('#chapterListBody [data-act="chapter-select"][data-idx="' + to + '"]');
        if (mvFocus && mvFocus.focus) mvFocus.focus();
      }).catch(fail).then(function () { setChapterPutLock(false); });
  }
  /* Xuất bản ngay — dùng cho nút BẤM và phím tắt Ctrl/Cmd+Enter */
  function realPublishChapter() {
    if (chPutBusy()) return;
    S.chapterStatus = 'published';
    DIRTY_CHAPTER = true;
    realSaveChapter('published');
  }
  /* Nhân bản: append rồi move về sau bản gốc (Worker {index<len} = GHI ĐÈ,
     không phải chèn). Bản sao luôn là Nháp. */
  function realChapterDup() {
    if (!ensureOnline()) return;
    if (chPutBusy()) return;
    var slug = BOOK_SLUG;
    var from = S.activeChapter;
    var src = S.chapters[from];
    if (!src) { say('Chưa có chương để nhân bản.', 'warn'); return; }
    snapshotLiveEditor();
    var copy = { t: (src.t || 'Chương') + ' (bản sao)', html: src.html || '<p><br></p>', status: 'draft' };
    var len = S.chapters.length;
    setChapterPutLock(true);
    apiCall('/api/book/' + encodeURIComponent(slug) + '/chapter', { method: 'PUT', body: { index: len, chapter: copy } })
      .then(function (res) {
        WRITES += 1; setQuota();
        applySyncMeta(findMeta(slug), res && res.registry);
        var appended = (res && typeof res.index === 'number') ? res.index : len;
        /* Chương cuối: bản sao append đã nằm ngay đúng vị trí — bỏ qua move
           (Worker chặn from===to bằng 400) */
        if (appended === from + 1) return null;
        return apiCall('/api/book/' + encodeURIComponent(slug) + '/chapter', { method: 'PUT', body: { from: appended, to: from + 1 } })
          .then(function (res2) { WRITES += 1; setQuota(); applySyncMeta(findMeta(slug), res2 && res2.registry); });
      })
      .then(function () { return loadBook(slug, true, true); })
      .then(function () {
        S.activeChapter = Math.min(from + 1, S.chapters.length - 1);
        S.chapterFilter = 'all';
        S.chapterQuery = '';
        say('Đã nhân bản “' + (src.t || '') + '” thành NHÁP ngay sau bản gốc.');
        redraw();
      }).catch(fail).then(function () { setChapterPutLock(false); });
  }
  /* Bỏ nháp = quên bản nháp cục bộ, KV giữ nguyên. Chặn khi đang dở chưa
     lưu (không thì autosave sẽ ghi nháp lại ngay). */
  function realDropDraft() {
    var slug = BOOK_SLUG, idx = S.activeChapter;
    if (!readChapterDraft(slug, idx)) { say('Chương này không có nháp cục bộ.', 'info'); return; }
    if (DIRTY_CHAPTER) { say('Đang có chỉnh sửa chưa lưu — Lưu chương trước rồi hãy bỏ nháp.', 'warn'); return; }
    M.openStrong('Bỏ nháp cục bộ', 'Xoá bản nháp đã gõ của chương này — nội dung trên KV giữ nguyên.', 'BỎ NHÁP', function () {
      var k = draftStorageKey(slug, idx);
      if (k) { try { localStorage.removeItem(k); } catch (e) {} }
      DRAFT_SAVED_AT = '';
      say('Đã bỏ nháp cục bộ — soạn tiếp từ bản trên KV.');
      redraw();
    }, 'Bỏ nháp');
  }
  function syncChaptersToState() {
    var cur = S.chapters[S.activeChapter] || null;
    S.editorSeed = htmlForEditor(cur ? cur.html : '');
    /* Chưa có chương nào để mở ⇒ đang viết chương MỚI ⇒ mặc định Nháp.
       Chương đã có luôn mang trạng thái của chính nó (dữ liệu cũ không có
       trường status được applyBook quy về 'published'). */
    S.chapterStatus = (cur && cur.s) || 'draft';
    S.chapterAt = cur && cur.d ? isoToLocalInput(cur.d) : '';
    DIRTY_CHAPTER = !!(cur && cur._dirty);
    DRAFT_SAVED_AT = '';
    FORCE_EDITOR_SEED = true;
  }

  function realDeleteComment(id) {
    if (!ensureOnline()) return;
    var c = S.comments.find(function (x) { return x.id === id; });
    if (!c) return;
    /* Vòng 18d: xoá 2 bước mà hộp thoại chỉ nói “xoá bình luận” thì người quản
       lý không biết mình đang xoá bình luận NÀO — phải thấy người gửi, nội
       dung và bộ. */
    var who = c.r || 'Bạn đọc';
    var excerpt = String(c.txt || '').slice(0, 140) + (String(c.txt || '').length > 140 ? '…' : '');
    var about = '"' + excerpt + '" — ' + who + ' · ' + (c.b || '') + (c.date ? ' · ' + c.date : '');
    M.openSimple('Xác nhận lần 1 · xoá bình luận', 'Bình luận: ' + about + '\n\nBước 2 sẽ yêu cầu gõ XOÁ.', function () {
      M.openStrong('Xác nhận lần 2 · xoá bình luận', 'Xoá vĩnh viễn khỏi KV: ' + about, 'XOÁ', function () {
        apiCall('/api/comments/' + encodeURIComponent(c.slug || '') + '/' + encodeURIComponent(id), { method: 'DELETE' })
          .then(function () { WRITES += 1; S.comments = S.comments.filter(function (x) { return x.id !== id; }); say('Đã xoá bình luận trên KV.'); redraw(); })
          .catch(fail);
      }, 'Xoá vĩnh viễn');
    }, 'Tiếp tục', true);
  }
  function realToggleReport(id) {
    if (!ensureOnline()) return;
    var r = S.reports.find(function (x) { return x.id === id; });
    if (!r) return;
    apiCall('/api/admin/reports', { method: 'PATCH', body: { id: id, done: !r.done } })
      .then(function () { WRITES += 1; r.done = !r.done; say(r.done ? 'Đã đánh dấu xử lý trên KV.' : 'Đã mở lại báo lỗi trên KV.'); redraw(); })
      .catch(fail);
  }
  /* Vòng 18d — lỗi nặng nhất của tab Phiếu bầu: cả “Gỡ phiếu đã chọn” lẫn
     “Reset phiếu bộ này” đều gửi `S.selectedBook`, tức bộ đang chọn ở tab SỬA
     BỘ, chứ không phải bộ của dòng phiếu người quản lý đang nhìn. Đứng ở tab
     Phiếu bầu mà selectedBook trỏ bộ khác (hoặc rỗng) là reset/gỡ phiếu của
     SAI BỘ — slug rỗng còn bị Worker hiểu là reset MỌI BỘ. Nay khoá theo bộ
     của chính dòng phiếu (mỗi dòng đã mang `s`), và từ chối khi trộn nhiều bộ. */
  function voteSlugOf(v) {
    return (v && (v.s || v.slug)) || '';
  }
  function realRemoveVotes() {
    if (!ensureOnline()) return;
    if (!S.voteSel.size) { say('Chọn ít nhất một phiếu.', 'warn'); return; }
    var chosen = []; S.voteSel.forEach(function (i) { if (S.votes[i]) chosen.push(S.votes[i]); });
    var slugs = [];
    chosen.forEach(function (v) { var sl = voteSlugOf(v); if (sl && slugs.indexOf(sl) < 0) slugs.push(sl); });
    if (slugs.length !== 1) {
      say(slugs.length ? 'Các phiếu đang chọn thuộc ' + slugs.length + ' bộ khác nhau — chọn phiếu của MỘT bộ mỗi lần.'
        : 'Các phiếu này không rõ thuộc bộ nào; bấm “Đọc lại KV” rồi thử lại.', 'warn');
      return;
    }
    var slug = slugs[0];
    var names = chosen.map(function (v) { return v.k + ' · Chương ' + (Number(v.ch) || 0); }).slice(0, 6).join(', ');
    M.openStrong('Gỡ phiếu đã chọn',
      'Bộ “' + titleOf(slug) + '” · gỡ ' + chosen.length + ' phiếu: ' + names + (chosen.length > 6 ? '…' : '') + ' · không hoàn tác.',
      'GỠ PHIẾU', function () {
        apiCall('/api/admin/vote-remove', { method: 'POST', body: { slug: slug, ch: 0, keys: chosen.map(function (v) { return v.k; }) } })
          .then(function () { WRITES += 1; S.votes = S.votes.filter(function (v, i) { return !S.voteSel.has(i); }); S.voteSel.clear(); say('Đã gỡ ' + chosen.length + ' phiếu của “' + titleOf(slug) + '”.'); redraw(); })
          .catch(fail);
      }, 'Gỡ phiếu');
  }
  function realResetVotes() {
    if (!ensureOnline()) return;
    var rc = D.querySelector('[data-role="reset-ch"]');
    var ch = rc ? String(rc.value || '') : '';
    /* Bộ để reset: bộ đang lọc ở bảng phiếu (state.voteBook) → bộ của dòng
       được chọn → bộ đang mở ở Sửa bộ. Không bao giờ rơi về chuỗi rỗng, vì
       Worker hiểu slug rỗng là reset TOÀN BỘ bộ. */
    /* Bộ đang chọn đọc THẲNG từ ô select trên màn hình: nextTick/render có thể
       chưa kịp ghi `S.voteBook` (cùng lý do như collectHomepageDraft). */
    var box = D.querySelector('[data-role="vote-book"]');
    var fromBox = box && box.value ? String(box.value) : '';
    var picked = null;
    S.voteSel.forEach(function (i) { if (!picked && S.votes[i]) picked = S.votes[i]; });
    var slug = fromBox || S.voteBook || voteSlugOf(picked) || '';
    if (!slug) { say('Chọn bộ cần reset phiếu ở ô lọc phía trên trước.', 'warn'); return; }
    if (!/^\d+$/.test(ch) && ch !== '') { say('Số chương phải là số (để trống nếu reset cả bộ).', 'warn'); return; }
    M.openStrong('Reset phiếu bộ “' + titleOf(slug) + '”',
      'Phiếu về 0' + (ch ? ' ở chương ' + ch : ' (cả bộ + mọi chương, giữ lượt đọc)') + ' · không hoàn tác.',
      'RESET', function () {
        apiCall('/api/admin/votes/reset', { method: 'POST', body: { slug: slug, ch: ch } })
          .then(function () { WRITES += 1; S.votes = S.votes.filter(function (v) { return voteSlugOf(v) !== slug; }); S.voteSel.clear(); S.votePage = 1; say('Đã reset phiếu của “' + titleOf(slug) + '” trên KV.'); redraw(); })
          .catch(fail);
      }, 'Reset phiếu');
  }

  /* Vòng 17b: giá trị NGƯỜI DÙNG ĐANG GÕ chưa chắc đã vào state — handler
     ‘input’ chỉ chạy khi trình duyệt phát sự kiện, còn bấm Lưu bằng chuột ngay
     sau khi gõ (chưa blur) vẫn có thể lệch một nhịp. Trước khi dựng registry,
     đọc thẳng những ô đang có trên màn hình. */
  function collectHomepageDraft() {
    var each = function (sel, fn) { Array.prototype.forEach.call(D.querySelectorAll(sel), fn); };
    each('[data-role="slide-reason"]', function (el) {
      var x = S.slides[Number(el.dataset.idx)];
      if (x) x.r = el.value;
    });
    each('[data-role="sched-ch"]', function (el) {
      var x = S.schedule[Number(el.dataset.idx)];
      if (x) x.c = el.value;
    });
    each('[data-role="sched-book"]', function (el) {
      var x = S.schedule[Number(el.dataset.idx)];
      if (x && el.value) x.b = el.value;
    });
    var note = D.getElementById('hp-note'); if (note) S.models['hp-note'] = S.hpNote = note.value;
    var tx = D.getElementById('hp-text'); if (tx) S.models['hp-text'] = tx.value;
    var href = D.getElementById('hp-href'); if (href) S.models['hp-href'] = href.value;
    var sw = D.getElementById('hp-banner'); if (sw) S.models['hp-banner'] = !!sw.checked;
  }

  function currentRegistryFromState() {
    collectHomepageDraft();
    var next = clone(REG);
    var origSlides = Array.isArray(REG.slides) ? REG.slides : [];
    var origSlug = function (o) { return typeof o === 'string' ? o : (o && o.slug) || ''; };
    next.slides = S.slides.map(function (x) {
      /* Khớp bản cũ theo SLUG, không theo vị trí: đổi thứ tự hay chèn slide thì
         bản cũ vẫn ôm nhầm khoá lạ (`reason` của bộ khác) sang dòng mới. */
      var base = origSlides.filter(function (o) { return origSlug(o) === x.b; })[0];
      if (typeof base === 'string') return x.r ? { slug: x.b, reason: x.r } : x.b;
      var out = Object.assign({}, base || {}, { slug: x.b });
      if (x.r) out.reason = x.r; else delete out.reason;
      return out;
    });
    var origItems = (REG.schedule && Array.isArray(REG.schedule.items)) ? REG.schedule.items : [];
    var nextItems = S.schedule.map(function (x, i) {
      /* Khớp dòng theo slug/ngày thay vì theo vị trí: xoá hay chèn một dòng
         không còn làm “base” của các dòng sau lệch sang dòng khác (bản cũ dùng
         origItems[i], tức là đọc nhầm title của dòng khác). */
      var base = origItems.filter(function (o) {
        return o && ((x.b && o.slug === x.b) || (!x.b && o.slug == null && String(o.days || '') === String(x.d || '')));
      })[0] || {};
      var out = Object.assign({}, base, { days: x.d, detail: x.c });
      if (x.b) out.slug = x.b; else delete out.slug;
      var t = x.b ? (titleOf(x.b) || base.title || '') : (x.t || base.title || '');
      if (t) out.title = t; else delete out.title;
      return out;
    });
    next.schedule = Object.assign({}, REG.schedule || {}, {
      items: nextItems,
      note: val('hp-note') || S.hpNote || '',
      updated: today()
    });
    /* Vòng 14: checkbox "Chuyển thể Series" phải ghi ra editorChoice, nếu không
       bấm xong chuyển tab là mất sạch lựa chọn thật của chủ trang (vòng 15 bỏ
       trần 12 nên ghi nguyên vẹn, có thể hơn 12). */
    var picked = S.picked.slice();
    next.editorChoice = picked;
    next.settings = next.settings || {};
    next.settings.editorChoice = picked.slice();
    next.settings.announcement = Object.assign({}, next.settings.announcement || {}, {
      enabled: !!(checked('hp-banner') || S.models['hp-banner']),
      text: val('hp-text') || S.hpText || '',
      href: val('hp-href') || S.hpHref || ''
    });
    return next;
  }
  /* Vòng 17b: overlay “Chuyển thể Series” là một TRANG RIÊNG có nút Lưu riêng.
     Bản trước nó gọi saveHomepage() ⇒ ghi TOÀN BỘ registry, kéo theo cả bản
     nháp trang chủ mà người dùng đang sửa dở nhưng CHƯA bấm Lưu (banner, ghi
     chú, lịch…). Nay chỉ ghi đúng thứ trang đó quản lý: editorChoice +
     settings.editorChoice; các phần khác giữ nguyên bản đang có trên KV. */
  function realSaveSeriesOnly() {
    if (!ensureOnline()) return;
    var next = clone(REG);
    var picked = S.picked.slice();
    next.editorChoice = picked;
    next.settings = Object.assign({}, next.settings || {});
    next.settings.editorChoice = picked.slice();
    writeRegistry(next).then(function () {
      say('Đã lưu ' + picked.length + ' bộ Chuyển thể Series lên KV.');
      /* Lưu xong thì đóng trang Series (nút “Đóng”/Esc vẫn dùng được), và
         phần trang chủ trong state vẫn là bản nháp: giữ nguyên ● Chưa lưu. */
      if (typeof window.closeSeriesPage === 'function') { try { window.closeSeriesPage(); } catch (e) {} }
      else redraw();
    }).catch(fail);
  }
  window.realSaveSeriesOnly = realSaveSeriesOnly;

  function realSaveHomepage() {
    if (!ensureOnline()) return;
    /* registry thật có slides:[] là HỢP LỆ (web tự lấy 5 bộ mới nhất). Bắt
       phải có >=1 slide khiến nút Lưu trang chủ luôn báo lỗi dù chỉ muốn sửa
       lịch / Series / thông báo — đó là lỗi owner gặp ở Homepage CMS. */
    /* Chặn MỀM có chỉ đích: báo rõ dòng nào thiếu gì, không chỉ “còn dòng
       thiếu thứ hoặc bộ”. Vẫn cho lưu phần còn lại — nhưng lịch thiếu thứ thì
       trang chủ xếp vào nhóm “Chưa hẹn”, nên nói thẳng ra. */
    var bad = [];
    (S.schedule || []).forEach(function (x, i) {
      if (!x) return;
      if (!String(x.d || '').trim()) bad.push('dòng ' + (i + 1) + ' thiếu thứ');
      else if (!x.b && !String(x.t || '').trim()) bad.push('dòng ' + (i + 1) + ' chưa chọn bộ');
    });
    if (bad.length) { say('Lịch ra chương: ' + bad.join(' · ') + '.', 'bad'); return; }
    writeRegistry(currentRegistryFromState()).then(function () {
      /* Mốc sạch mới: hydrate() đã nạp lại dữ liệu vừa ghi, nên “Chưa lưu”
         phải tắt và nút Hoàn tác quay về đúng bản vừa lưu. */
      try { S.hpBase = window.hpSnapshot ? window.hpSnapshot() : null; S.hpKeep = S.hpBase ? JSON.parse(S.hpBase) : null; } catch (e) {}
      redraw();
      say(S.slides.length ? 'Đã lưu trang chủ lên KV.'
        : 'Đã lưu lịch, Series và thông báo lên KV · không có slide, web tự lấy 5 bộ mới nhất.');
    }).catch(fail);
  }
  /* Vòng 17: mọi thao tác trên trang chủ chỉ đổi STATE, không ghi KV.
     Bản cũ gọi writeRegistry() sau TỪNG lần bấm ⇒ mỗi lần thêm/nhích slide là
     một lượt ghi quota, và vì registry vừa ghi lại được hydrate() nạp đè lên
     state nên người dùng mất luôn phần đang sửa dở ở các card khác. Nay:
     sửa → thấy ngay ở cột “Xem trước” → bấm Lưu trang chủ (một lượt ghi). */
  function realSlideChange(kind, idx, dir, el) {
    var changed = true;
    if (kind === 'add') {
      var sel = D.getElementById('addSlideSel');
      if (!sel || !sel.value) { say('Chọn một bộ trước khi thêm slide.', 'warn'); return; }
      if (S.slides.length >= 8) { say('Tối đa 8 slide.', 'warn'); return; }
      if (S.slides.some(function (x) { return x.b === sel.value; })) { say('Bộ này đã có trong hero.', 'warn'); return; }
      S.slides.push({ b: sel.value, r: '' });
    } else if (kind === 'move') {
      var j = idx + dir;
      if (j < 0 || j >= S.slides.length) changed = false;
      else { var t = S.slides[idx]; S.slides[idx] = S.slides[j]; S.slides[j] = t; }
    } else if (kind === 'remove') S.slides.splice(idx, 1);
    else if (kind === 'sched-add') {
      /* Vòng 17b: dòng mới phải DÙNG ĐƯỢC NGAY. Bản trước tạo dòng không có
         thứ ⇒ bấm Lưu bị chặn ngay (“dòng N thiếu thứ”), người dùng phải tự đi
         bấm chip. Nay mặc định lấy thứ HÔM NAY (vẫn đổi được bằng chip), chọn
         bộ đang có ở Series hoặc bộ đầu thư viện. */
      var wd = (typeof window.HP_DAYS !== 'undefined' && window.HP_DAYS)
        ? window.HP_DAYS[(new Date().getDay() + 6) % 7][0] : 'T2';
      S.schedule.push({
        d: window.hpDaysText ? window.hpDaysText([wd]) : 'Thứ 2',
        b: (S.picked[0] || (S.books[0] || {}).id || ''), c: '', t: ''
      });
    } else if (kind === 'sched-remove') S.schedule.splice(idx, 1);
    if (!changed) return;
    redraw();
    /* Báo rõ là CHƯA ghi, để không ai tưởng thao tác đã lên KV. */
    if (kind === 'sched-add') say('Đã thêm dòng lịch cho hôm nay — đổi thứ bằng chip rồi bấm Lưu trang chủ.', 'info');
    else say('Đã đổi trang chủ trong bản nháp — bấm Lưu trang chủ để ghi KV.', 'info');
  }

  function realBulkApply(el) {
    if (!ensureOnline()) return;
    var act = S.bulkAction;
    if (!act) { say('Chọn một thao tác hàng loạt.', 'warn'); return; }
    if (!S.sel.size) { say('Chọn ít nhất một bộ.', 'warn'); return; }
    var next = clone(REG);
    (next.lib || []).forEach(function (m) {
      if (!S.sel.has(m.slug)) return;
      if (act.indexOf('st:') === 0) m.status = act.slice(3);
      else if (act.indexOf('pub:') === 0) m.pubStatus = act.slice(4);
      else if (act === '18:1') m.is18 = true;
      else if (act === '18:0') m.is18 = false;
    });
    writeRegistry(next).then(function () { say('Đã ghi ' + S.sel.size + ' bộ lên KV.'); }).catch(fail);
  }

  function realRecount() {
    if (!ensureOnline()) return;
    M.openStrong('Đếm lại số chương từ KV', 'Worker sẽ ghi lại registry nếu số chương lệch.', 'ĐẾM LẠI', function () {
      apiCall('/api/recount', { method: 'POST' }).then(function (r) {
        WRITES += 1; setQuota();
        say('Đã đếm lại: ' + ((r && (r.updated || r.fixed || r.count)) || 'xong') + '.');
        return Promise.resolve(reload()).then(function () { return loadIssueBooks(); });
      }).catch(fail);
    }, 'Đếm lại');
  }
  /* Trạng thái kho ảnh THẬT — /api/health đã trả `overflow`. */
  /* MỘT lần đọc /api/health cho cả ba card (Kho ảnh, Đăng nhập, Sức khoẻ) —
     trước đây gọi 2–3 lần mỗi lượt mở trang. */
  var healthAt = 0;
  function applyHealth(h) {
    S.overflow = (h && h.overflow) || null;
    S.healthAuth = (h && h.auth) || null;
    S.lastHealth = h || null;
    healthAt = Date.now();
  }
  function loadHealth(force) {
    if (!CFG.base) return Promise.resolve(null);
    if (!force && S.lastHealth && (Date.now() - healthAt) < 30000) {
      return Promise.resolve(S.overflow);
    }
    return apiCall('/api/health', { auth: false }).then(function (h) {
      applyHealth(h);
      redraw();
      return S.overflow;
    }).catch(function () { return null; });
  }
  /* Nút "Sao lưu bìa/ảnh chương về R2": server dừng trước hạn 50 subrequest
     (SUB_BUDGET) nên client phải lặp tới `done`. Bấm chồng thì bỏ qua. */
  var mirrorBusy = false;
  function realMirrorImages(only, label) {
    if (!ensureOnline()) return;
    if (mirrorBusy) { say('Đang sao lưu ' + label + ' — chờ lượt này xong đã.', 'warn'); return; }
    /* openSimple (KHÔNG phải openStrong: cái đó bắt gõ cụm xác nhận). */
    M.openSimple('Sao lưu ' + label + ' về R2',
      'Chép ' + label + ' đang nằm ở Supabase (hoặc host ngoài) về kho R2 của mình, '
      + 'rồi viết lại link trong dữ liệu sang /api/img. Xong thì người đọc KHÔNG còn '
      + 'tải byte nào từ Supabase — đây là bước dọn egress. Ảnh đã sao lưu rồi thì '
      + 'không tải lại, nên bấm nhiều lần cũng không nhân bản.',
      function () {
        mirrorBusy = true;
        var rounds = 0, totMirror = 0, totRewrite = 0, failed = [], stopped = '';
        /* Trần lượt phải nằm TRONG vòng lặp: bản đầu kiểm sau khi thoát nên
           server trả `done` falsy là lặp vô hạn (đo được 40 lượt/6 giây). */
        var MAX_ROUNDS = 8;
        function oneRound() {
          if (rounds >= MAX_ROUNDS) return Promise.resolve(null);
          rounds += 1;
          return apiCall('/api/admin/mirror-images', {
            method: 'POST', body: { only: only }, timeout: 29000
          }).then(function (r) {
            totMirror += (r && r.mirrored) || 0;
            totRewrite += (r && r.rewrites) || 0;
            if (r && Array.isArray(r.failed) && r.failed.length) failed = failed.concat(r.failed);
            S.mirrorResult = 'Lượt ' + rounds + ': +' + ((r && r.mirrored) || 0) + ' ảnh · '
              + ((r && r.subs) || 0) + '/' + ((r && r.budget) || 40) + ' subrequest'
              + ((r && r.done) ? ' · đã xong' : ' · còn nữa');
            redraw();
            if (r && r.done) return null;
            /* 0 ảnh + 0 lỗi + 0 viết lại ⇒ không tiến triển, dừng hẳn. */
            if (r && !r.mirrored && !r.rewrites && !(r.failed && r.failed.length)) return null;
            /* Chưa xong ⇒ còn ảnh. Nghỉ ngắn rồi lượt kế. */
            return new Promise(function (res) { setTimeout(res, (r && r.stopped === 'budget') ? 700 : 150); })
              .then(function () { return oneRound(); });
          });
        }
        oneRound().then(function () {
          mirrorBusy = false;
          if (rounds >= MAX_ROUNDS) stopped = ' (đã dừng ở ' + MAX_ROUNDS + ' lượt — bấm lại để làm tiếp)';
          S.mirrorResult = 'Xong ' + rounds + ' lượt: sao lưu ' + totMirror + ' ' + label
            + ', viết lại ' + totRewrite + ' link'
            + (failed.length ? ', ' + failed.length + ' lỗi' : '') + stopped + '.';
          say('Sao lưu ' + label + ' xong: ' + totMirror + ' ảnh về R2.', failed.length ? 'warn' : 'ok');
          redraw();
          return loadHealth(); /* cập nhật "còn N ảnh ở Supabase" ngay */
        }).catch(function (e) {
          mirrorBusy = false;
          S.mirrorResult = 'Dừng ở lượt ' + rounds + ' — đã sao lưu ' + totMirror + ' ' + label + '. ' + (e && e.message ? e.message : '');
          redraw();
          fail(e);
        });
      }, 'Sao lưu');
  }
  /* ================= KHỐI ĐĂNG NHẬP ======================================
     Ghi registry.settings.auth; cz-auth.js đọc bằng applySettings().
     CHỐT AN TOÀN: không lưu provider='google' khi Worker chưa có
     GOOGLE_CLIENT_ID — lọt là mọi khách bấm đăng nhập đều hỏng. Trạng thái
     lấy từ /api/health (auth.google), tức lời khai của chính Worker. */
  function loadAuthCfg() {
    if (!CFG.base) return Promise.resolve(null);
    /* Dùng lại kết quả /api/health đã đọc (xem loadHealth) — không gọi lần nữa. */
    return Promise.resolve(S.lastHealth).then(function (h) {
      var a = (h && h.auth) || S.healthAuth || null;
      var cfg = (REG && REG.settings && REG.settings.auth) || {};
      S.healthAuth = a;
      S.authCfg = {
        /* 23/12/2026: KV chưa lưu provider thì phải hiện ĐÚNG cái web đang
           chạy. Bản cũ mặc định 'google' (thời chuyển nhà 05/12) ⇒ sau khi đã
           lên Firebase, tab Cài đặt tô sáng "Google trực tiếp" — chủ trang bấm
           Lưu là ghi 'google' vào KV và TẮT đăng nhập Firebase của cả trang. */
        provider: String(cfg.provider || (window.CZ_FIREBASE_CONFIG ? 'firebase' : (a && a.supabase ? 'supabase' : 'google')) || 'supabase'),
        googleClientId: String(cfg.googleClientId || window.CZ_GOOGLE_CLIENT_ID || '')
      };
      redraw();
      return S.authCfg;
    });
  }
  function realAuthProvider(id) {
    if (!S.authCfg) S.authCfg = { provider: 'supabase', googleClientId: '' };
    S.authCfg.provider = (id === 'google' || id === 'firebase') ? id : 'supabase';
    redraw();
  }
  /* ── KIỂM TRA ĐĂNG NHẬP GOOGLE (05/12/2026) ─────────────────────────────
     Vì sao cần: lỗi chặn đường phổ biến nhất khi bỏ Supabase là Google từ chối
     domain (`origin_mismatch`: "Access blocked: Authorization Error") và lỗi
     đó KHÔNG hiện trong /admin — nó hiện trong popup Google, hoặc chỉ trong
     Console trình duyệt. Người không rành kỹ thuật thấy "bấm đăng nhập không
     được" mà không biết là domain hay Client ID hay mạng.

     Nút này kiểm ba lớp THEO THỨ TỰ, và nói rõ lớp nào hỏng:
       1. Tải được thư viện Google không            (mạng / chặn CSP / chặn quốc gia)
       2. Mở được hộp chọn tài khoản của Google không (origin có đúng không)
       3. Worker có nhận thẻ đăng nhập không         (GOOGLE_CLIENT_ID khớp)
     Đây cũng chính là luồng thật của khách, không phải mô phỏng.

     Ghi rõ: KHÔNG đăng nhập hộ, KHÔNG ghi gì vào KV. Chỉ kiểm rồi báo. */
  function realAuthProbe() {
    var cid = String((S.authCfg && S.authCfg.googleClientId) || window.CZ_GOOGLE_CLIENT_ID || '').trim();
    var out = [];
    function done(msg, bad) {
      S.authProbe = { ok: !bad, lines: out, at: Date.now() };
      S.pending = false;
      say(msg, bad ? 'bad' : 'ok');
      redraw();
    }
    if (!cid) return done('Chưa có Google Client ID để kiểm — dán Client ID rồi bấm Đọc lại.', true);
    if (!/\.apps\.googleusercontent\.com$/.test(cid)) {
      return done('Client ID sai dạng: phải kết thúc bằng .apps.googleusercontent.com', true);
    }
    var O = window.location.origin;
    out.push('Domain đang chạy: ' + O);
    out.push('Client ID: ' + cid.slice(0, 28) + '…');
    S.pending = true; S.authProbe = { ok: null, lines: out }; redraw();

    /* lớp 1 — tải thư viện Google */
    var loading = new Promise(function (resolve, reject) {
      if (window.google && window.google.accounts && window.google.accounts.id) return resolve();
      var sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client';
      sc.async = true; sc.defer = true;
      var settled = false;
      function no() {
        if (settled) return; settled = true;
        reject(new Error('Không tải được thư viện Google (accounts.google.com/gsi/client). '
          + 'Thường do mạng chặn Google, tiện ích chặn quảng cáo, hoặc CSP chặn script — KHÔNG phải lỗi domain.'));
      }
      sc.onload = function () { if (settled) return; settled = true; resolve(); };
      sc.onerror = no;
      /* Giới hạn 8 giây: mạng chặn Google có thể treo request chứ không báo lỗi
         ngay (jsdom, mạng di động yếu, DNS bị chặn). Không có trần này thì nút
         Kiểm tra đứng im mãi và người dùng không biết đang chờ cái gì. */
      setTimeout(no, 8000);
      document.head.appendChild(sc);
    });

    loading.then(function () {
      out.push('✓ Tải được thư viện Google');
      redraw();
      /* lớp 2 — mở hộp chọn tài khoản. Nếu origin chưa khai, Google gọi
         callback với error='invalid_request' / hiện "Access blocked" và
         KHÔNG có credential. Đó là dấu hiệu chắc nhất của origin_mismatch. */
      return new Promise(function (resolve) {
        var settled = false;
        function finish(res) { if (settled) return; settled = true; resolve(res); }
        try {
          window.google.accounts.id.initialize({
            client_id: cid,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: function (resp) {
              if (resp && resp.credential) finish({ credential: resp.credential });
              else finish({ error: (resp && resp.error) || 'Google không trả thẻ đăng nhập' });
            },
          });
          window.google.accounts.id.prompt(function (notice) {
            /* hộp không hiện được ⇒ KHÔNG phải lỗi origin; là do trình duyệt chặn
               third-party cookie / người dùng đã tắt "One Tap". Nói đúng bệnh. */
            if (notice && ((notice.isNotDisplayed && notice.isNotDisplayed()) || (notice.isSkipped && notice.isSkipped()))) {
              finish({ suppressed: true, reason: (notice.getNotDisplayedReason && notice.getNotDisplayedReason()) || (notice.getSkippedReason && notice.getSkippedReason()) || 'không rõ' });
            } else if (notice && notice.isDismissed && notice.isDismissed()) {
              finish({ dismissed: true });
            }
          });
          /* người dùng có thể bỏ qua hộp — coi như "chưa kết luận", không phải lỗi */
          setTimeout(function () { finish({ timeout: true }); }, 12000);
        } catch (e) {
          finish({ error: String((e && e.message) || e) });
        }
      });
    }).then(function (r) {
      if (r.credential) {
        out.push('✓ Google đã trả thẻ đăng nhập ⇒ domain ' + O + ' ĐƯỢC KHAI trong Google Console');
        out.push('… đang nhờ Worker kiểm thẻ…');
        redraw();
        return apiCall('/api/auth/google', { method: 'POST', body: { credential: r.credential }, auth: false, timeout: 20000 })
          .then(function (j) {
            out.push('✓ Worker nhận thẻ, đăng nhập được: ' + ((j && j.user && (j.user.email || j.user.name)) || '(không rõ)'));
            done('Đăng nhập Google CHẠY ĐƯỢC. Không cần sửa gì.', false);
          })
          .catch(function (e) {
            out.push('✗ Worker TỪ CHỐI thẻ: ' + ((e && e.message) || e));
            out.push('⇒ Thường là GOOGLE_CLIENT_ID của Worker KHÁC Client ID trang đang dùng.');
            out.push('Sửa: xem Client ID Worker đang có ở /api/health, so với ô bên dưới.');
            done('Đăng nhập Google hỏng ở phía Worker — xem 3 dòng trên.', true);
          });
      }
      if (r.suppressed) {
        out.push('Google KHÔNG hiện hộp chọn tài khoản. Lý do nó báo: ' + r.reason);
        out.push('⇒ Đây KHÔNG phải lỗi domain. Thường là trình duyệt chặn cookie bên thứ ba,');
        out.push('  hoặc Google chưa tin domain này. Thử: mở web ở tab Ẩn danh rồi bấm Đăng nhập.');
        out.push('  Nếu Ẩn danh cũng vậy ⇒ khai ' + O + ' vào Google Console (mục JavaScript origins).');
        return done('Google không hiện hộp đăng nhập — xem 4 dòng trên.', true);
      }
      if (r.dismissed) { out.push('Bạn đã đóng hộp Google ⇒ chưa kết luận được.'); return done('Đã đóng hộp kiểm tra — bấm lại nếu muốn kiểm.', false); }
      if (r.timeout) { out.push('Hộp Google không hiện trong 12 giây ⇒ coi như domain CHƯA được khai.'); out.push('⇒ Khai ' + O + ' vào Google Console → Authorized JavaScript origins.'); return done('Google không phản hồi — nhiều khả năng domain chưa được khai.', true); }
      out.push('✗ Google báo lỗi: ' + r.error);
      if (/invalid|origin|blocked|400/i.test(String(r.error))) {
        out.push('⇒ Đúng dấu hiệu sai domain (origin_mismatch). Cần khai: ' + O);
      }
      done('Google từ chối — xem 2 dòng trên.', true);
    }).catch(function (e) {
      out.push('✗ ' + ((e && e.message) || e));
      done('Không kiểm tra được đăng nhập Google.', true);
    });
  }

  function realAuthSave() {
    if (!ensureOnline()) return;
    var a = S.authCfg || {};
    var gid = String(val('auth-gid') || '').trim();
    var h = S.healthAuth || {};
    if (a.provider === 'firebase' && !window.CZ_FIREBASE_CONFIG) {
      say('Chưa lưu: thiếu cấu hình Firebase web trong cz-config.js.', 'bad');
      return;
    }
    if (a.provider === 'firebase' && !(S.uidRemain && S.uidRemain.xong)) {
      say('Chưa lưu: hoàn tất di trú UID trước khi bật Firebase.', 'bad');
      return;
    }
    if (a.provider === 'google' && !h.google) {
      /* Chặn cứng: nói ĐÚNG việc cần làm, không chỉ "không lưu được". */
      say('Chưa lưu: Worker chưa có GOOGLE_CLIENT_ID. Đặt "npx wrangler secret put GOOGLE_CLIENT_ID" rồi bấm Đọc lại.', 'bad');
      return;
    }
    if (a.provider === 'google' && !/\.apps\.googleusercontent\.com$/.test(gid)) {
      say('Google Client ID phải kết thúc bằng .apps.googleusercontent.com', 'bad');
      return;
    }
    var next = clone(REG);
    next.settings = next.settings || {};
    /* LỖI ĐÃ SỬA (05/12/2026): trước đây gán ĐÈ cả cụm `auth`, nên khi ô Client
       ID để trống (người dùng không gõ lại) thì googleClientId đã lưu bị XOÁ —
       đổi provider xong là đăng nhập Google hỏng ngay, không có thông báo.
       Nay: giữ nguyên các trường cũ, chỉ ghi cái đang có. */
    var prevAuth = next.settings.auth || {};
    next.settings.auth = {
      provider: a.provider,
      googleClientId: gid || prevAuth.googleClientId || ''
    };
    if (!next.settings.auth.googleClientId) delete next.settings.auth.googleClientId;
    if (prevAuth.supabaseUrl) next.settings.auth.supabaseUrl = prevAuth.supabaseUrl;
    if (prevAuth.supabaseAnonKey) next.settings.auth.supabaseAnonKey = prevAuth.supabaseAnonKey;
    writeRegistry(next).then(function () {
      say('Đã lưu: đăng nhập bằng ' + (a.provider === 'firebase' ? 'Firebase + Google' : a.provider === 'google' ? 'Google trực tiếp' : 'Supabase') + '. Web nhận ở lần tải kế tiếp, không cần deploy lại.');
      return loadAuthCfg();
    }).catch(fail);
  }
  /* 4 bước ở worker/uid-migrate.js */

  function loadUidStatus() {
    if (!CFG.base) return Promise.resolve(null);
    /* uid-remain đi CÙNG lượt: nút Lưu provider cần nó để biết khoá hay mở.
       Không đọc được thì để nguyên (null = chưa biết ⇒ nút Lưu tắt, an toàn hơn
       là cho bấm khi chưa rõ). */
    var pRemain = apiCall('/api/admin/uid-remain', { auth: true })
      .catch(function () { return null; })
      .then(function (r) { if (r && r.ok !== false) S.uidRemain = r; redraw(); return r; });
    var pMap = apiCall('/api/admin/uidmap', { auth: true }).catch(function () { return null; }).then(function (r) {
      if (r && r.deps) S.uidDeps = r.deps;
      if (r && r.status) S.uidStatus = r.status;
      else if (r && r.uidmap === undefined && r.status === undefined) S.uidStatus = r;
      redraw();
      return S.uidStatus;
    });
    return Promise.all([pMap, pRemain]).then(function () { return S.uidStatus; });
  }
  function uidSay(r, fallback) {
    S.uidResult = (r && r.error) ? ('Chưa làm được: ' + r.error) : fallback;
    redraw();
  }
  function realUidMap() {
    if (!ensureOnline()) return;
    say('Đang dựng bảng ánh xạ uid…');
    apiCall('/api/admin/uidmap', { method: 'POST', body: { dryRun: false }, timeout: 29000 })
      .then(function (r) {
        if (!r || r.ok === false) return uidSay(r, '');
        S.uidStatus = null;
        uidSay(r, 'Ánh xạ ' + r.mapped + '/' + r.total + ' người'
          + (r.missing && r.missing.length
            ? '. Còn ' + r.missing.length + ' UID chưa ghép. Chạy dry-run: npm run migrate:supabase-firebase; xử lý identity thiếu/trùng trước khi áp dụng.'
            : '. Xong bước 1 — bấm bước 2.'));
        return loadUidStatus();
      }).catch(fail);
  }
  function realUidMigrate() {
    if (!ensureOnline()) return;
    say('Đang chép tủ truyện + tiến độ…');
    apiCall('/api/admin/uid-migrate', { method: 'POST', body: { limit: 40 }, timeout: 29000 })
      .then(function (r) {
        if (!r || r.ok === false) return uidSay(r, '');
        uidSay(r, 'Đã chép ' + r.written + ' người mới, gộp ' + r.merged + ' người'
          + (r.upcoming ? '. Còn ' + r.upcoming + ' — bấm tiếp.' : '. Xong bước 2 — bấm bước 3.'));
        return loadUidStatus();
      }).catch(fail);
  }
  function realUidRewrite() {
    if (!ensureOnline()) return;
    apiCall('/api/admin/uid-rewrite', { method: 'POST', body: { dryRun: true }, timeout: 29000 })
      .then(function (d) {
        if (!d || d.ok === false) return uidSay(d, '');
        var line = 'Sẽ đổi: ' + d.comments + ' bình luận, ' + d.rates + ' điểm đánh giá, ' + d.voters + ' phiếu.';
        M.openSimple('Đổi chủ dữ liệu cũ', line + ' Không xoá gì ở Supabase. Bấm để làm thật.', function () {
          apiCall('/api/admin/uid-rewrite', { method: 'POST', body: { dryRun: false }, timeout: 29000 })
            .then(function (r) {
              if (!r || r.ok === false) return uidSay(r, '');
              uidSay(r, 'Đã đổi chủ ' + r.comments + ' bình luận, ' + r.rates + ' điểm, ' + r.voters + ' phiếu'
                + (r.pushSubs ? ', ' + r.pushSubs + ' thiết bị nhận thông báo' : '')
                + (r.truncated ? '. Còn nhiều khoá chưa xử lý — bấm lại bước 3 để làm tiếp.' : '. Xong bước 3.'));
              return loadUidStatus();
            }).catch(fail);
        });
      }).catch(fail);
  }
  function realUidSpaces() {
    if (!ensureOnline()) return;
    apiCall('/api/admin/uid-spaces', { method: 'POST', body: { dryRun: true }, timeout: 29000 })
      .then(function (d) {
        if (!d || d.ok === false) return uidSay(d, '');
        M.openSimple('Chuyển hồ sơ thành viên', 'Sẽ chuyển ' + d.moved + ' hồ sơ (tên, ảnh, tủ sách công khai) sang tài khoản mới. Không xoá bản cũ.', function () {
          apiCall('/api/admin/uid-spaces', { method: 'POST', body: { limit: 40 }, timeout: 29000 })
            .then(function (r) {
              if (!r || r.ok === false) return uidSay(r, '');
              uidSay(r, 'Đã chuyển ' + r.moved + ' hồ sơ'
                + (r.empty ? ', ' + r.empty + ' người chưa tạo hồ sơ' : '')
                + (r.done ? '. Xong bước 4.' : '. Còn ' + r.upcoming + ' — bấm tiếp.'));
              return loadUidStatus();
            }).catch(fail);
        });
      }).catch(fail);
  }
  /* CHẠY TẤT CẢ: tự đi 1→2→3→4, tự lặp, dừng & nói lý do khi vướng. */
  var allBusy = false;
  function realUidAll() {
    if (!ensureOnline() || allBusy) return;
    allBusy = true;
    S.uidRunLog = [];
    var total = 0;
    function log(msg) {
      S.uidRunLog.push(msg);
      S.uidRunLog = S.uidRunLog.slice(-8);
      redraw();
    }
    /* apiCall NÉM lỗi khi HTTP không ok (401/500/hết giờ/CORS). Không bắt ở
       đây thì chuỗi promise bị ngắt và trang vẫn kết luận "XONG" (đã tái hiện
       thật: bước 3 trả 500 mà vẫn báo xong). Đổi lỗi thành {ok:false}. */
    function call(path, body) {
      return apiCall(path, { method: 'POST', body: body || {}, timeout: 29000 })
        .catch(function (e) {
          return { ok: false, error: (e && e.message) || 'không nối được Worker', netError: true };
        });
    }
    /* trần cứng: 20 lượt/bước, 60 request cả lượt */
    var guard = 0, noProgress = 0;
    function step1(n) {
      if (n > 20 || ++guard > 60) return finish('Dừng: quá nhiều lượt — có gì đó không tiến triển. Bấm lại sau, hoặc bấm riêng từng bước để xem nó báo gì.');
      log('Bước 1 (lượt ' + n + '): dựng bảng ánh xạ uid…');
      return call('/api/admin/uidmap').then(function (r) {
        if (!r || r.ok === false) return finish('Bước 1 lỗi: ' + ((r && r.error) || 'không rõ lý do'));
        total = r.total || 0;
        if (r.missing && r.missing.length) {
          var names = r.missing.slice(0, 3).map(function (m) { return m.email || m.name || '(không tên)'; }).join(', ');
          return finish('Bước 1 xong một phần: ' + r.mapped + '/' + r.total + ' UID ghép được. Còn ' + r.missing.length + ' tài khoản (' + names + (r.missing.length > 3 ? '…' : '') + '). Dùng dry-run npm run migrate:supabase-firebase; nếu thiếu Google identity hoặc email trùng, dừng để xử lý chứ không ép map. Dữ liệu nguồn vẫn an toàn ở Supabase.');
        }
        log('Bước 1 xong: ' + r.mapped + '/' + r.total + ' người.');
        return step2(1);
      }, errFinish);
    }
    function step2(n) {
      if (n > 20 || ++guard > 60) return finish('Bước 2 dừng: quá nhiều lượt. Bấm lại sau.');
      log('Bước 2 (lượt ' + n + '): chép tủ truyện + tiến độ…');
      return call('/api/admin/uid-migrate', { limit: 40 }).then(function (r) {
        if (!r || r.ok === false) return finish('Bước 2 lỗi: ' + ((r && r.error) || 'không rõ lý do'));
        if (r.failed && r.failed.length) return finish('Bước 2 có ' + r.failed.length + ' người lỗi — dừng để bạn xem: ' + JSON.stringify(r.failed.slice(0, 2)) + '. Không mất gì, bấm lại sau.');
        if (!r.done) {
          var made = (r.written || 0) + (r.merged || 0);
          /* 3 lượt liền không chép thêm ai ⇒ DỪNG, đừng lặp 20 lần vô ích */
          if (made === 0) { noProgress = (noProgress || 0) + 1; } else { noProgress = 0; }
          if (noProgress >= 3) return finish('Bước 2 dừng: 3 lượt liền không chép thêm được ai. Có thể Worker chưa ghi xong chỉ dấu "personalFinished", hoặc mọi người đã chép rồi. Bấm lại sau ít phút; nếu vẫn vậy, bấm riêng nút 2 để xem phản hồi đầy đủ.');
          log('Bước 2: đã chép ' + made + ', còn tiếp…');
          return step2(n + 1);
        }
        log('Bước 2 xong: ' + (r.written || 0) + ' người mới, ' + (r.merged || 0) + ' gộp.');
        return step3(1);
      }, errFinish);
    }
    function step3(n) {
      if (n > 20 || ++guard > 60) return finish('Bước 3 dừng: quá nhiều lượt. Bấm lại sau.');
      log('Bước 3 (lượt ' + n + '): đổi chủ bình luận/phiếu…');
      return call('/api/admin/uid-rewrite', { dryRun: false }).then(function (r) {
        if (!r || r.ok === false) return finish('Bước 3 lỗi: ' + ((r && r.error) || 'không rõ lý do'));
        if (r.failed && r.failed.length) return finish('Bước 3 ghi hỏng ' + r.failed.length + ' bộ — dừng, đã giữ nguyên các bộ đó. Bấm lại nút này để làm tiếp: ' + JSON.stringify(r.failed.slice(0, 2)));
        log('Bước 3: ' + (r.comments || 0) + ' bình luận, ' + (r.rates || 0) + ' điểm, ' + (r.voters || 0) + ' phiếu.');
        if (r.truncated) return step3(n + 1);
        return step4(1);
      }, errFinish);
    }
    function step4(n) {
      if (n > 20 || ++guard > 60) return finish('Bước 4 dừng: quá nhiều lượt. Bấm lại sau.');
      log('Bước 4 (lượt ' + n + '): chuyển hồ sơ thành viên…');
      return call('/api/admin/uid-spaces', { limit: 40 }).then(function (r) {
        if (!r || r.ok === false) return finish('Bước 4 lỗi: ' + ((r && r.error) || 'không rõ lý do'));
        if (r.failed && r.failed.length) return finish('Bước 4 có ' + r.failed.length + ' hồ sơ lỗi — dừng để bạn xem: ' + JSON.stringify(r.failed.slice(0, 2)));
        log('Bước 4: ' + (r.moved || 0) + ' hồ sơ, ' + (r.empty || 0) + ' người chưa tạo hồ sơ.');
        if (!r.done && (r.upcoming || 0) > 0) return step4(n + 1);
        return verify();
      }, errFinish);
    }
    /* kiểm lại bằng sự thật của Worker, không tin chuỗi vừa chạy */
    function verify() {
      log('Kiểm tra lại trạng thái…');
      return apiCall('/api/admin/uid-remain', { auth: true }).then(function (r) {
        if (!r || r.ok === false) return finish('Chạy xong 4 bước nhưng không kiểm tra lại được: ' + ((r && r.error) || ''));
        if (r.xong) {
          return finish('XONG CẢ 4 BƯỚC. ' + (r.lyDo || '') + ' Giờ mới có thể đổi provider sang Firebase trong card Đăng nhập.');
        }
        return finish('Kiểm tra lại thấy còn dở ở bước ' + r.buoc + ': ' + (r.lyDo || '') + ' Bấm lại nút này — không mất gì.');
      }, errFinish);
    }
    function finish(msg) {
      allBusy = false;
      S.uidResult = msg;
      redraw();
      return loadUidStatus();
    }
    function errFinish(e) {
      allBusy = false;
      S.uidResult = 'Dừng vì lỗi kết nối: ' + (e && e.message ? e.message : e) + '. Không mất gì — bấm lại nút này, nó chạy tiếp từ chỗ đang dở.';
      redraw();
      return loadUidStatus();
    }
    step1(1);
  }

  /* lùi bước 3 — chỉ lùi được CHỦ BÌNH LUẬN (phiếu/điểm đã gộp khoá) */
  function realUidUndo() {
    if (!ensureOnline()) return;
    M.openStrong('Lùi đổi chủ bình luận', 'Chỉ lùi được CHỦ BÌNH LUẬN, không lùi được phiếu bầu và điểm đánh giá (khoá đã gộp). Gõ chữ LÙI để xác nhận.', 'LÙI', function () {
      apiCall('/api/admin/uid-undo', { method: 'POST', body: {}, timeout: 29000 })
        .then(function (r) {
          if (!r || r.ok === false) return uidSay(r, '');
          uidSay(r, 'Đã lùi ' + r.undone + ' bình luận về chủ cũ.'
            + ((r.failed || []).length ? ' ' + r.failed.length + ' bộ lỗi — bấm lại.' : '') + ' ' + (r.note || ''));
          return loadUidStatus();
        }).catch(fail);
    });
  }
  function realMigrate(only, label) {
    if (!ensureOnline()) return;
    M.openSimple('Chuyển ' + label + ' sang Supabase/R2', 'KV chỉ còn stub; bản đầy đủ nằm ở Supabase/R2.', function () {
      apiCall('/api/admin/migrate-overflow', { method: 'POST', body: { only: only }, timeout: 29000 })
        .then(function (r) {
          S.migrateResult = 'Đã chuyển: ' + (r.books || 0) + ' book · ' + (r.covers || 0) + ' bìa · ' + (r.images || 0) + ' ảnh chương — KV chỉ còn stub.';
          say('Đã chạy migration overflow.'); redraw();
        }).catch(fail);
    }, 'Chuyển');
  }
  function realBlogSync() {
    if (!ensureOnline()) return;
    /* K3: nói rõ nó ghi đè cái gì, bao nhiêu bộ, và nhắc backup trước — trước
       đây chỉ có một câu “KV vẫn là nguồn thắng” rồi ghi ngay. */
    var n = (REG.lib || []).length;
    M.openStrong('Đồng bộ metadata Blogger',
      'Ghi đè metadata của ' + n + ' bộ trong registry bằng list-novel lấy từ Blogger '
      + '(tên, tác giả, bìa, tình trạng). Chương và nội dung KHÔNG bị đổi. '
      + 'Nên tải backup JSON ở cột bên trái trước khi đồng bộ — thao tác này không hoàn tác được.',
      'ĐỒNG BỘ', function () {
        apiCall('/api/sync', { method: 'POST' }).then(function () { say('Đã đồng bộ metadata của ' + n + ' bộ từ Blogger.'); return reload(); }).catch(fail);
      }, 'Đồng bộ');
  }
  function realBloggerImport() {
    if (!ensureOnline()) return;
    M.clearErrors(['st-blogger-url']);
    var u = val('st-blogger-url');
    if (!u) M.setErr('st-blogger-url', 'Cần URL bài Blogger.');
    else if (!/^https?:\/\//.test(u)) M.setErr('st-blogger-url', 'URL phải bắt đầu bằng http:// hoặc https://');
    if (S.errors['st-blogger-url']) { M.focusFirst(['st-blogger-url']); say('Kiểm tra URL Blogger.', 'bad'); return; }
    var slug = val('st-slug') || S.selectedBook;
    apiCall('/api/import', { method: 'POST', body: { slug: slug, url: u }, importMode: val('st-mode') || 'append' })
      .then(function () { WRITES += 1; say('Đã nhập chương từ Blogger lên KV.'); return loadBook(slug, true); })
      .then(function () { redraw(); }).catch(fail);
  }
  /* Vòng 18c: trang này registry LÀ toàn bộ dữ liệu (thông báo trang chủ,
     editorChoice, lịch ra chương nằm trong registry.settings/schedule) nhưng
     bình luận, báo lỗi, số liệu đọc/phiếu nằm ở khoá RIÊNG trên KV. Bản backup
     cũ chỉ có `registry` ⇒ khôi phục lại tưởng đã đủ mà mất sạch 3 thứ đó.
     Nay gom thêm comments/reports/stats/settings/schedule từ Worker. */
  var BACKUP_PARTS = ['registry', 'comments', 'reports', 'stats', 'settings', 'schedule'];
  function realBackup() {
    say('Đang gom dữ liệu để sao lưu…', 'info');
    var jobs = [
      apiCall('/api/admin/comments').then(function (r) { return { k: 'comments', v: (r && r.comments) || [] }; }).catch(function () { return { k: 'comments', v: [] }; }),
      apiCall('/api/admin/reports').then(function (r) { return { k: 'reports', v: (r && r.reports) || [] }; }).catch(function () { return { k: 'reports', v: [] }; }),
      apiCall('/api/stats').then(function (r) { return { k: 'stats', v: { items: (r && r.items) || {}, votes: (r && r.votes) || {} } }; }).catch(function () { return { k: 'stats', v: { items: {}, votes: {} } }; })
    ];
    return Promise.all(jobs).then(function (parts) {
      var payload = {
        note: 'Sao lưu thật từ Cloudflare KV · ' + new Date().toISOString(),
        parts: BACKUP_PARTS.slice(),
        registry: REG,
        settings: (REG && REG.settings) || {},
        schedule: (REG && REG.schedule) || {}
      };
      parts.forEach(function (x) { payload[x.k] = x.v; });
      M.download('ssochuz-backup-' + today() + '.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
      var rc = payload.comments.length, rr = payload.reports.length, rv = Object.keys(payload.stats.items || {}).length;
      say('Đã tải backup: registry ' + ((REG.lib || []).length) + ' bộ · ' + rc + ' bình luận · ' + rr + ' báo lỗi · ' + rv + ' bộ có số liệu.');
    }).catch(fail);
  }
  function realExport(type) {
    var arr = S.books.filter(function (b) { return S.sel.has(b.id); });
    if (!arr.length) { say('Chọn ít nhất một bộ để xuất.', 'warn'); return; }
    if (type === 'csv') {
      var head = 'title,slug,author,couple,status,pubStatus,visibility,year,genre,is18,chapters,updated';
      var rows = arr.map(function (b) {
        return [b.t, b.slug, b.a, b.c, b.st, b.pub, b.vis, b.year, b.genre, b.adult ? 1 : 0, b.ch, b.d]
          .map(function (x) { return '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; }).join(',');
      });
      M.download('ssochuz-thu-vien-' + today() + '.csv', [head].concat(rows).join('\n'), 'text/csv;charset=utf-8');
    } else M.download('ssochuz-thu-vien-' + today() + '.json', JSON.stringify(arr, null, 2), 'application/json;charset=utf-8');
    say('Đã xuất ' + arr.length + ' bộ từ dữ liệu thật.');
  }

  /* ---------------- 4b · công cụ soạn thảo, chèn link/ảnh, nhập file ---------------- */
  var EXTRA_ICONS = {
    underline: '<path d="M6 4v7a6 6 0 0 0 12 0V4M4 20h16"/>',
    h3: '<path d="M4 5v14M12 5v14M4 12h8M16 10h4l-2.2 3.8a2.6 2.6 0 1 1-1.3 4.6"/>',
    alignLeft: '<path d="M4 6h16M4 12h10M4 18h14"/>',
    alignCenter: '<path d="M4 6h16M7 12h10M5 18h14"/>',
    hr: '<path d="M4 12h16"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'
  };
  var origIcon = window.icon;
  if (typeof origIcon === 'function') {
    window.icon = function (name, cls) {
      if (EXTRA_ICONS[name]) {
        return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + EXTRA_ICONS[name] + '</svg>';
      }
      return origIcon(name, cls);
    };
  }
  var origRenderModal = window.renderModal;
  if (typeof origRenderModal === 'function') {
    window.renderModal = function () {
      var c = S.modal;
      if (c && c.kind === 'custom') {
        var root = D.getElementById('modalRoot');
        if (!root) return;
        root.innerHTML = '<div class="modal-scrim" data-act="close-modal">' + c.html + '</div>';
        if (typeof window.hydrateIcons === 'function') window.hydrateIcons(root);
        if (S.modalJustOpened) {
          S.modalJustOpened = false;
          var f = (c.focusSel && root.querySelector(c.focusSel)) || root.querySelector('input,select,button');
          if (f && f.focus) try { f.focus(); } catch (e) {}
        }
        return;
      }
      return origRenderModal();
    };
  }
  function openCustomModal(html, focusSel) {
    S.lastFocus = D.activeElement;
    S.modal = { kind: 'custom', html: html, focusSel: focusSel || '' };
    S.modalJustOpened = true;
    window.renderModal();
  }

  function saveEditorSelection() {
    var ed = D.getElementById('editor');
    if (!ed || !window.getSelection) return;
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    if (ed.contains(r.commonAncestorContainer)) LAST_EDITOR_RANGE = r.cloneRange();
  }
  function restoreEditorSelection(ed) {
    if (!ed || !window.getSelection) return null;
    ed.focus();
    var sel = window.getSelection();
    if (!sel) return null;
    if (LAST_EDITOR_RANGE && ed.contains(LAST_EDITOR_RANGE.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(LAST_EDITOR_RANGE);
      return LAST_EDITOR_RANGE;
    }
    var r = D.createRange();
    r.selectNodeContents(ed);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
    LAST_EDITOR_RANGE = r.cloneRange();
    return r;
  }
  function placeCaretAfter(node) {
    if (!node || !node.parentNode) return;
    var after = D.createRange();
    if (node.nodeType === 1 && node.childNodes.length) {
      after.selectNodeContents(node);
      after.collapse(false);
    } else {
      after.setStartAfter(node);
      after.collapse(true);
    }
    var sel = window.getSelection && window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(after); }
    LAST_EDITOR_RANGE = after.cloneRange();
  }
  function insertHtmlAtEditorCursor(ed, htmlSnippet) {
    if (!ed) return;
    var isBlkSnippet = /<(p|div|h[1-6]|blockquote|ul|ol|table|figure|hr)\b/i.test(htmlSnippet);
    if (isBlkSnippet && !String(ed.textContent || '').replace(/[\s\u00a0\u200b\ufeff]+/g, '') && !ed.querySelector('img,video,hr,table,figure')) {
      ed.innerHTML = htmlSnippet;
      if (ed.lastChild) placeCaretAfter(ed.lastChild);
      saveEditorSelection();
      return;
    }
    var r = restoreEditorSelection(ed);
    /* Chèn KHỐI (vd. “Ngăn cách”) không được xoá chữ đang bôi đen:
       execCommand('insertHTML') thay cả vùng chọn ⇒ bôi đen Ctrl+A rồi bấm
       Ngăn cách là mất trắng cả chương (chủ trang báo mới 30/12/2026).
       Rút vùng chọn về điểm cuối rồi mới chèn như bình thường. */
    if (isBlkSnippet && r && !r.collapsed) {
      r.collapse(false);
      var selBlk = window.getSelection && window.getSelection();
      if (selBlk) { selBlk.removeAllRanges(); selBlk.addRange(r); }
      LAST_EDITOR_RANGE = r.cloneRange();
    }
    if (isBlkSnippet && r) {
      var blkAnc = r.startContainer;
      while (blkAnc && blkAnc !== ed && blkAnc.parentNode !== ed) blkAnc = blkAnc.parentNode;
      if (blkAnc && blkAnc !== ed && isSpacerBlock(blkAnc)) {
        var tmpl0 = D.createElement('template');
        tmpl0.innerHTML = htmlSnippet;
        var last0 = tmpl0.content.lastChild;
        blkAnc.parentNode.replaceChild(tmpl0.content, blkAnc);
        placeCaretAfter(last0);
        saveEditorSelection();
        return;
      }
    }
    var before = ed.innerHTML, done = false;
    try {
      if (D.execCommand) done = D.execCommand('insertHTML', false, htmlSnippet);
    } catch (e) { done = false; }
    if (!done || ed.innerHTML === before) {
      var tmpl = D.createElement('template');
      tmpl.innerHTML = htmlSnippet;
      var frag = tmpl.content;
      var lastNode = frag.lastChild;
      if (r) {
        r.deleteContents();
        var topBlk = isBlkSnippet ? r.startContainer : null;
        while (topBlk && topBlk !== ed && topBlk.parentNode !== ed) topBlk = topBlk.parentNode;
        if (topBlk && topBlk !== ed && /^(P|H[1-6])$/.test(topBlk.tagName || '')) {
          var tail = r.cloneRange();
          tail.selectNodeContents(topBlk);
          tail.setStart(r.endContainer, r.endOffset);
          var tailFrag = tail.extractContents();
          var refNext = topBlk.nextSibling;
          ed.insertBefore(frag, refNext);
          if (String(tailFrag.textContent || '').trim() || (tailFrag.querySelector && tailFrag.querySelector('img,br'))) {
            var tailP = D.createElement(topBlk.tagName.toLowerCase());
            copyBlockAttrs(topBlk, tailP);
            tailP.appendChild(tailFrag);
            if (!isSpacerBlock(tailP)) ed.insertBefore(tailP, refNext);
          }
          if (isSpacerBlock(topBlk)) topBlk.remove();
        } else {
          r.insertNode(frag);
        }
        placeCaretAfter(lastNode);
      } else {
        ed.insertAdjacentHTML('beforeend', htmlSnippet);
      }
    }
    saveEditorSelection();
  }
  function findAncestorInEditor(ed, tagNames) {
    var sel = window.getSelection && window.getSelection();
    var node = sel && sel.rangeCount ? sel.anchorNode : (LAST_EDITOR_RANGE ? LAST_EDITOR_RANGE.startContainer : null);
    while (node && node !== ed) {
      if (node.nodeType === 1) {
        var tg = node.tagName.toLowerCase();
        if (tagNames[tg]) return node;
      }
      node = node.parentNode;
    }
    return null;
  }
  function updateToolbarActiveState() {
    var ed = D.getElementById('editor');
    var bar = D.querySelector('.ed-toolbar');
    if (!ed || !bar) return;
    var sel = window.getSelection && window.getSelection();
    /* Nút Gỡ liên kết: chỉ bật khi con trỏ thật sự nằm trong <a> */
    var unlinkBtn = bar.querySelector('[data-act="unlink-editor"]');
    if (unlinkBtn) {
      var inLink = false;
      if (sel && sel.rangeCount && ed.contains(sel.anchorNode)) {
        var ln = sel.getRangeAt(0).startContainer;
        while (ln && ln !== ed) { if (ln.nodeType === 1 && ln.tagName === 'A') { inLink = true; break; } ln = ln.parentNode; }
      }
      unlinkBtn.disabled = !inLink;
    }
    if (!sel || !sel.rangeCount || !ed.contains(sel.anchorNode)) return;
    var block = findAncestorInEditor(ed, { p: 1, div: 1, h1: 1, h2: 1, h3: 1, h4: 1, blockquote: 1, li: 1 });
    var inQuote = !!findAncestorInEditor(ed, { blockquote: 1 });
    var align = block ? String(block.style.textAlign || block.getAttribute('align') || '').toLowerCase() : '';
    function qState(cmd) { try { return !!(D.queryCommandState && D.queryCommandState(cmd)); } catch (e) { return false; } }
    var activeMap = {
      bold: qState('bold') || !!findAncestorInEditor(ed, { b: 1, strong: 1 }),
      italic: qState('italic') || !!findAncestorInEditor(ed, { i: 1, em: 1 }),
      underline: qState('underline') || !!findAncestorInEditor(ed, { u: 1 }),
      quote: inQuote,
      'align-center': align === 'center',
      'align-left': align === 'left'
    };
    Array.prototype.slice.call(bar.querySelectorAll('[data-act="format"]')).forEach(function (btn) {
      var c = btn.dataset.cmd;
      if (!(c in activeMap)) return;
      var on = !!activeMap[c];
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function markEditorDirtyAndAutosave() {
    var ed = D.getElementById('editor');
    if (!ed) return;
    DIRTY_CHAPTER = true;
    updateSaveNoteDom();
    clearTimeout(EDITOR_AUTOSAVE_TIMER);
    EDITOR_AUTOSAVE_TIMER = setTimeout(function () {
      var e2 = D.getElementById('editor');
      if (e2) updateChapterStatsDom(e2.innerHTML);
      snapshotLiveEditor();
      updateSaveNoteDom();
    }, 550);
  }
  function ensureEditingMode() {
    if (!S.editorPreview) return;
    S.editorPreview = false;
    var ed = D.getElementById('editor');
    var pv = D.getElementById('readerPreview');
    var btn = D.querySelector('[data-act="toggle-preview"]');
    if (ed) ed.hidden = false;
    if (pv) pv.remove();
    if (btn) btn.innerHTML = window.icon('eye', 's') + 'Xem trước độc giả';
  }
  function toggleBlockquote(ed) {
    restoreEditorSelection(ed);
    var bq = findAncestorInEditor(ed, { blockquote: 1 });
    if (bq && bq.parentNode) {
      var p = D.createElement('p');
      while (bq.firstChild) {
        var fc = bq.firstChild;
        if (fc.nodeType === 1 && (fc.tagName.toLowerCase() === 'p' || fc.tagName.toLowerCase() === 'div')) {
          while (fc.firstChild) p.appendChild(fc.firstChild);
          fc.remove();
        } else {
          p.appendChild(fc);
        }
      }
      if (!p.childNodes.length) p.appendChild(D.createElement('br'));
      bq.parentNode.replaceChild(p, bq);
      var r = D.createRange();
      r.selectNodeContents(p);
      r.collapse(false);
      var sel = window.getSelection && window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(r); }
      LAST_EDITOR_RANGE = r.cloneRange();
      return;
    }
    var ok = false;
    try { if (D.execCommand) ok = D.execCommand('formatBlock', false, 'blockquote'); } catch (e) { ok = false; }
    if (!ok) {
      var cur = findAncestorInEditor(ed, { p: 1, div: 1, h2: 1, h3: 1 });
      if (cur && cur !== ed) {
        var q = D.createElement('blockquote');
        cur.parentNode.insertBefore(q, cur);
        q.appendChild(cur);
      }
    }
  }
  function setBlockAlign(ed, align) {
    restoreEditorSelection(ed);
    var block = findAncestorInEditor(ed, { p: 1, div: 1, h1: 1, h2: 1, h3: 1, h4: 1, blockquote: 1 });
    if (!block || block === ed) {
      if (!ed.firstElementChild) ed.innerHTML = '<p><br></p>';
      block = ed.firstElementChild;
    }
    if (!block) return;
    var cur = String(block.style.textAlign || block.getAttribute('align') || '').toLowerCase();
    block.removeAttribute('align');
    if (align === 'left' || cur === align) block.style.removeProperty('text-align');
    else block.style.textAlign = align;
    if (!block.getAttribute('style')) block.removeAttribute('style');
  }
  function execEditorFormat(cmd) {
    ensureEditingMode();
    var ed = D.getElementById('editor');
    if (!ed) return;
    restoreEditorSelection(ed);
    if (cmd === 'quote') toggleBlockquote(ed);
    else if (cmd === 'align-left') setBlockAlign(ed, 'left');
    else if (cmd === 'align-center') setBlockAlign(ed, 'center');
    else if (cmd === 'undo' || cmd === 'redo') {
      try { if (D.execCommand) D.execCommand(cmd, false, null); } catch (e) {}
    } else {
      var ok = false;
      try { if (D.execCommand) ok = D.execCommand(cmd, false, null); } catch (e) { ok = false; }
      if (!ok && LAST_EDITOR_RANGE && !LAST_EDITOR_RANGE.collapsed) {
        var wrapMap = { bold: 'strong', italic: 'em', underline: 'u' };
        if (wrapMap[cmd]) {
          var w = D.createElement(wrapMap[cmd]);
          w.appendChild(LAST_EDITOR_RANGE.extractContents());
          LAST_EDITOR_RANGE.insertNode(w);
        }
      }
    }
    saveEditorSelection();
    markEditorDirtyAndAutosave();
    updateToolbarActiveState();
  }
  /* Chèn liên kết / ảnh từ link — không cần tải tệp */
  function editorCaretRange(ed) {
    var sel = D.getSelection && D.getSelection();
    if (sel && sel.rangeCount) {
      var r = sel.getRangeAt(0);
      if (ed.contains(r.commonAncestorContainer)) return r;
    }
    if (LAST_EDITOR_RANGE && ed.contains(LAST_EDITOR_RANGE.commonAncestorContainer)) return LAST_EDITOR_RANGE;
    var end = D.createRange();
    end.selectNodeContents(ed); end.collapse(false);
    return end;
  }
  function placeCaretAfterNode(node, sel) {
    var r = D.createRange();
    r.setStartAfter(node); r.collapse(true);
    if (sel) { sel.removeAllRanges(); sel.addRange(r); }
    LAST_EDITOR_RANGE = r;
  }
  function insertEditorLink(ed, url) {
    var sel = D.getSelection && D.getSelection();
    var range = editorCaretRange(ed);
    var a = D.createElement('a');
    a.href = url; a.rel = 'noopener'; a.target = '_blank';
    try {
      if (!range.collapsed && ed.contains(range.commonAncestorContainer)) {
        a.appendChild(range.extractContents());
        range.insertNode(a);
      } else {
        a.appendChild(D.createTextNode(url));
        range.insertNode(a);
      }
      placeCaretAfterNode(a, sel);
      return true;
    } catch (e) { return false; }
  }
  function insertEditorImg(ed, url) {
    var sel = D.getSelection && D.getSelection();
    var range = editorCaretRange(ed);
    var img = D.createElement('img');
    img.src = url; img.alt = ''; img.loading = 'lazy';
    try {
      range.deleteContents();
      range.insertNode(img);
      placeCaretAfterNode(img, sel);
      return true;
    } catch (e) { return false; }
  }
  /* Tìm trong bài: tô sáng match bằng Selection, không sửa nội dung */
  var FIND_CURSOR = { q: '', idx: -1 };
  function editorTextNodes(ed, out) {
    out = out || [];
    for (var n = ed.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { if (n.nodeValue) out.push(n); }
      else if (n.nodeType === 1) editorTextNodes(n, out);
    }
    return out;
  }
  function findInEditor(step) {
    var ed = D.getElementById('editor');
    var input = D.getElementById('chapterFind');
    if (!ed || !input) return;
    var q = String(input.value || '').trim();
    var sel = D.getSelection && D.getSelection();
    var countEl = D.getElementById('chapterFindCount');
    if (!q) {
      if (sel) sel.removeAllRanges();
      FIND_CURSOR = { q: '', idx: -1 };
      if (countEl) countEl.textContent = '';
      return;
    }
    var lower = q.toLowerCase();
    var hits = [];
    editorTextNodes(ed).forEach(function (node) {
      var lt = node.nodeValue.toLowerCase(), from = 0, at;
      while ((at = lt.indexOf(lower, from)) >= 0) {
        hits.push({ node: node, off: at, len: q.length });
        from = at + (lower.length || 1);
      }
    });
    if (!hits.length) {
      FIND_CURSOR = { q: q, idx: -1 };
      if (countEl) countEl.textContent = '0/0';
      say('Không thấy “' + q + '” trong bài.', 'warn');
      return;
    }
    var idx;
    if (FIND_CURSOR.q !== q || FIND_CURSOR.idx < 0) idx = step < 0 ? hits.length - 1 : 0;
    else idx = (FIND_CURSOR.idx + (step || 1) + hits.length) % hits.length;
    FIND_CURSOR = { q: q, idx: idx };
    var h = hits[idx];
    try {
      var r = D.createRange();
      r.setStart(h.node, h.off); r.setEnd(h.node, h.off + h.len);
      if (sel) { sel.removeAllRanges(); sel.addRange(r); }
    } catch (e) {}
    if (countEl) countEl.textContent = (idx + 1) + '/' + hits.length;
  }
  /* Nhóm nút trong menu "Chèn" (mũi tên xuống): bấm món nào thì đóng menu */
  function closeInsertMenu() {
    var m = D.getElementById('insertMenu'), b = D.getElementById('insertMenuBtn');
    if (m && !m.hidden) {
      m.hidden = true;
      if (b) b.setAttribute('aria-expanded', 'false');
    }
  }
  /* Thay chữ đang tô sáng (= đúng chữ đang tìm); chưa tô thì chọn chỗ khớp
     đầu tiên giúp */
  function replaceInEditor() {
    var ed = D.getElementById('editor');
    var input = D.getElementById('chapterFind');
    var rep = D.getElementById('chapterReplace');
    if (!ed || !input || !rep) return;
    var q = String(input.value || '').trim();
    var r = String(rep.value || '');
    if (!q) { say('Nhập chữ cần tìm trước.', 'warn'); return; }
    var sel = D.getSelection && D.getSelection();
    if (!sel || !sel.rangeCount || String(sel) !== q) {
      findInEditor(0);
      say('Đã chọn chỗ khớp đầu tiên — bấm Thay để thay.', 'info');
      return;
    }
    var range = sel.getRangeAt(0);
    if (!ed.contains(range.commonAncestorContainer)) { findInEditor(0); return; }
    try {
      range.deleteContents();
      var node = r ? D.createTextNode(r) : null;
      if (node) range.insertNode(node);
      var after = D.createRange();
      if (node) after.setStartAfter(node);
      else after.setStart(range.startContainer, Math.min(range.startOffset, range.startContainer.length || 0));
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
      LAST_EDITOR_RANGE = after;
      markEditorDirtyAndAutosave();
      say(r ? 'Đã thay bằng “' + r + '”.' : 'Đã xoá chữ tìm.');
      findInEditor(0);
    } catch (e) { say('Không thay được — thử lại.', 'bad'); }
  }
  var PENDING_IMG_URL = '';
  function openImagePreviewModal(url) {
    PENDING_IMG_URL = url;
    var html = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="imgPrevTitle" style="max-width:460px">' +
      '<div class="modal-hd">' + window.icon('image', 's') + '<h3 id="imgPrevTitle">Xem trước ảnh</h3>' +
        '<button class="btn icon ghost sm" data-act="close-modal" aria-label="Đóng">' + window.icon('x', 's') + '</button></div>' +
      '<div class="modal-bd" style="text-align:center">' +
        '<img src="' + esc(url) + '" alt="Ảnh xem trước" style="max-width:100%;max-height:260px;border-radius:8px;display:block;margin:0 auto">' +
        '<p class="xs mut mt" style="word-break:break-all">' + esc(url) + '</p>' +
      '</div>' +
      '<div class="modal-ft">' +
        '<button class="btn sm" data-act="close-modal">Huỷ</button>' +
        '<button class="btn pri sm" data-act="img-preview-ok">Chèn ảnh</button>' +
      '</div></div>';
    openCustomModal(html, '[data-act="img-preview-ok"]');
  }
  function realInsertSeparator() {
    closeInsertMenu();
    ensureEditingMode();
    var ed = D.getElementById('editor');
    var sep = '<p class="ch-sep">✦</p><p><br></p>';
    if (!ed) {
      S.editorSeed = htmlForEditor((S.editorSeed || '') + sep);
      FORCE_EDITOR_SEED = true;
      redraw();
      return;
    }
    insertHtmlAtEditorCursor(ed, sep);
    markEditorDirtyAndAutosave();
    say('Đã chèn dấu ngăn cách cảnh.');
  }
  /* ============ Hộp thoại chat (.sc-chat) — nút “Hộp thoại” ============
     Bấm nút để soạn khối nhắn tin rồi chèn vào CUỐI chương (kèm một dòng
     trống <p><br></p> để gõ tiếp); bấm thẳng vào khối .sc-chat — hoặc khối
     .chat-container/.msg cũ — trong #editor để mở lại composer sửa tại chỗ.
     Khối luôn ra dạng phẳng, escape toàn bộ chữ người dùng; nội dung lưu KV
     qua realSanitizeEditorHtml nên contenteditable/tabindex không bao giờ
     thoát ra bản phục vụ. Old .chat-container: đọc ngược → composer, bấm
     “Lưu thay đổi” thay khối cũ bằng .sc-chat.
     30/12/2026 (bản 6, làm lại theo góp ý của chủ trang — “khó dùng, sai ý
     định”): “Thu hồi” và “Chặn” KHÔNG còn là loại tin xoay vòng.
     · “↩ Thu hồi” là NÚT TRÊN MỖI DÒNG: bấm ⇒ tự chèn MỘT DÒNG THÔNG BÁO
       (giữa khung, “<tên> đã thu hồi một tin nhắn” / “Bạn đã thu hồi một tin
       nhắn”) NGAY SAU tin đó — tin gốc GIỮ NGUYÊN.
     · “🚫 Chặn” là NÚT riêng trên thanh công cụ composer: bấm ⇒ chèn DÒNG
       THÔNG BÁO “🚫 Bạn đã chặn <tên ở đầu khung>” vào cuối đoạn chat
       (tên lấy từ ô “Tên ở đầu khung”; ô trống thì chữ “🚫 Bạn đã chặn”).
     · Loại tin theo dòng chỉ còn Chữ ⇄ Sticker (nút Aa/☺ xoay vòng).
     · Dòng thông báo (.sc-notice) tự do sửa chữ, xoá, chuyển lên/xuống.
     · Bỏ hẳn công tắc “Nút Thu hồi” trang trí (nút hover không làm gì — gây
       hiểu nhầm) và loại tin “Đã thu hồi”/“Thông báo” khỏi nút xoay vòng.
     · Đọc ngược khối cũ: .sc-bubble--revoked ⇒ coi như DÒNG THÔNG BÁO với
       đúng chữ hiển thị; .sc-mact trong khối cũ bị lờ đi (ẩn bằng CSS).
     Sticker có hàng emoji gỡ nhanh. “Đã xem” dưới bong bóng cuối phía phải
     giữ nguyên — công tắc riêng (tin cuối là thông báo thì không hiện). */
  var CHAT = null; /* { editingEl|null, mode:'rows'|'quick', headerTitle, showRightName, showSeen, messages[], lastSenderIn, lastSenderOut } */

  function kindOf(m) {
    var k = m && m.kind;
    return (k === 'sticker' || k === 'notice') ? k : 'text';
  }
  /* Dựng body theo ĐÚNG thứ tự: chuỗi tin thường gộp thành nhóm in/out;
     “thông báo” cắt nhóm, tự thành một dòng giữa khung */
  function groupHtml(g) {
    var showSender = g.sender !== '' && !(g.side === 'out' && CHAT && !CHAT.showRightName);
    var senderHtml = showSender ? '\n      <span class="sc-sender">' + esc(g.sender) + '</span>' : '';
    var bubbles = g.items.map(function (it) { return bubbleHtml(g, it); }).join('\n');
    return '    <div class="sc-group sc-group--' + g.side + '">' + senderHtml + '\n      <div class="sc-bubbles">\n' + bubbles + '\n      </div>\n    </div>';
  }
  function chatBodyHtml(list) {
    var parts = [], cur = null;
    var flush = function () { if (cur) { parts.push(groupHtml(cur)); cur = null; } };
    (list || []).forEach(function (m) {
      if (!m) return;
      var kind = kindOf(m);
      var text = String(m.text || '').trim();
      if (kind === 'notice') {
        if (!text) return;
        flush();
        parts.push('    <div class="sc-notice">' + esc(text) + '</div>');
        return;
      }
      if (!text) return;
      var side = m.side === 'out' ? 'out' : 'in';
      var sender = String(m.sender || '').trim();
      var item = { kind: kind, text: text, sender: sender };
      if (cur && cur.side === side && cur.sender === sender) cur.items.push(item);
      else { flush(); cur = { side: side, sender: sender, items: [item] }; }
    });
    flush();
    return parts.join('\n');
  }
  /* true nếu khối có ít nhất một phần tử hiển thị được */
  function chatHasContent(list) {
    return (list || []).some(function (m) {
      return !!String((m && m.text) || '').trim();
    });
  }
  function lastBubbleSide(list) {
    for (var i = (list || []).length - 1; i >= 0; i--) {
      if (kindOf(list[i]) !== 'notice') return list[i].side === 'out' ? 'out' : 'in';
    }
    return '';
  }
  /* Dòng thông báo “đã thu hồi” chèn SAU một tin — tin gốc giữ nguyên */
  function recallNoticeText(item) {
    var s = String((item && item.sender) || '').trim();
    if (item && item.side === 'out') return 'Bạn đã thu hồi một tin nhắn';
    return s ? s + ' đã thu hồi một tin nhắn' : 'Tin nhắn đã được thu hồi';
  }
  /* Dòng thông báo “🚫 Bạn đã chặn …” — tên lấy từ ô “Tên ở đầu khung” */
  function blockNoticeText() {
    var t = String((CHAT && CHAT.headerTitle) || '').trim();
    return t ? '🚫 Bạn đã chặn ' + t : '🚫 Bạn đã chặn';
  }
  /* Hàng emoji gỡ nhanh cho dòng Sticker — sticker là emoji gõ từ bàn phím nên dán 1 chạm là xong */
  var STICKER_EMOJIS = ['😂', '🤣', '😭', '❤️', '👍', '😎', '🥲', '💔', '😡', '😱', '🎉', '👏', '🙏', '😤'];
  function bubbleHtml(g, it) {
    if (it.kind === 'sticker') {
      return '        <div class="sc-bubble sc-bubble--sticker">' + esc(it.text) + '</div>';
    }
    return '        <div class="sc-bubble">' + esc(it.text) + '</div>';
  }
  function chatHeadHtml(ht) {
    return '  <div class="sc-chat__head">\n' +
      '    <span class="sc-chat__back" aria-hidden="true">‹</span>\n    <span class="sc-chat__title">' + esc(ht) + '</span>\n  </div>\n';
  }
  function chatBuildHtml(list) {
    var ht = CHAT && CHAT.headerTitle ? String(CHAT.headerTitle).trim() : '';
    var head = ht ? chatHeadHtml(ht) : '';   /* không có tên ⇒ không cần thanh đầu khung */
    if (!chatHasContent(list)) {
      return '<div class="sc-chat" contenteditable="false" spellcheck="false">\n' + head +
        '  <div class="sc-chat__body"><div style="text-align:center;color:rgba(239,234,232,0.4);font-size:.85em">Chưa có tin nhắn nào</div></div>\n</div>';
    }
    var showSeen = !CHAT || CHAT.showSeen !== false;
    var seenHtml = (showSeen && lastBubbleSide(list) === 'out') ? '\n    <div class="sc-seen">Đã xem</div>' : '';
    return '<div class="sc-chat" contenteditable="false" spellcheck="false">\n' + head +
      '  <div class="sc-chat__body">\n' + chatBodyHtml(list) + seenHtml + '\n  </div>\n</div>';
  }
  function chatToQuickText(list) {
    var lines = [];
    var ht = CHAT && CHAT.headerTitle ? String(CHAT.headerTitle).trim() : '';
    if (ht) lines.push('@ ' + ht);
    (list || []).forEach(function (m) {
      if (!m) return;
      var kind = kindOf(m);
      var s = String(m.sender || '').trim();
      var text = String(m.text || '').trim();
      if (kind === 'notice') { lines.push('= ' + text); return; }
      var pre = m.side === 'out' ? '>' : '<';
      if (kind === 'sticker') { lines.push(pre + ' ~' + (s ? ' ' + s + ': ' : ' ') + m.text); return; }
      lines.push(s ? pre + ' ' + s + ': ' + m.text : pre + ' ' + m.text);
    });
    return lines.join('\n');
  }
  function chatParseQuickText(raw) {
    var foundHeader = null, result = [];
    String(raw || '').split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      if (t.charAt(0) === '@') { foundHeader = t.slice(1).trim(); return; }
      /* “= chữ” = dòng thông báo giữa khung (vd: “= 🚫 Bạn đã chặn Wunter”) */
      if (t.charAt(0) === '=') {
        var nt = t.slice(1).trim();
        if (nt) result.push({ side: '', sender: '', text: nt, kind: 'notice' });
        return;
      }
      var side = 'in', rest = t;
      if (t.charAt(0) === '>') { side = 'out'; rest = t.slice(1).trim(); }
      else if (t.charAt(0) === '<') { side = 'in'; rest = t.slice(1).trim(); }
      /* “~” ngay sau ký hiệu bên = sticker (chỉ còn chữ ⇄ sticker) */
      var kind = 'text';
      if (rest.charAt(0) === '~') { kind = 'sticker'; rest = rest.slice(1).trim(); }
      var ci = rest.indexOf(':');
      if (ci > 0 && ci <= 28) {
        var sender = rest.slice(0, ci).trim(), text = rest.slice(ci + 1).trim();
        if (text) result.push({ side: side, sender: sender, text: text, kind: kind });
      } else if (rest) {
        result.push({ side: side, sender: '', text: rest, kind: kind });
      }
    });
    return { header: foundHeader, messages: result };
  }
  /* Đọc ngược khối có sẵn trong #editor (mới .sc-chat hoặc cũ .chat-container) */
  function chatFromBlock(el) {
    var out = { editingEl: el || null, mode: 'rows', headerTitle: '', showRightName: true, showSeen: true, messages: [], lastSenderIn: '', lastSenderOut: '' };
    if (!el) return out;
    if (el.classList && el.classList.contains('chat-container')) {
      out.showSeen = false;   /* khối cũ không có “Đã xem” — không tự bật cho người đọc */
      Array.prototype.forEach.call(el.querySelectorAll('.msg'), function (m) {
        var side = m.classList.contains('right') ? 'out' : 'in';
        var b = m.querySelector('b,strong');
        var sender = b ? String(b.textContent).trim() : '';
        var clone = m.cloneNode(true);
        var cb = clone.querySelector('b,strong');
        if (cb) cb.parentNode.removeChild(cb);
        var text = String(clone.textContent || '').trim();
        if (text) out.messages.push({ side: side, sender: sender, text: text, kind: 'text' });
      });
    } else {
      var tEl = el.querySelector('.sc-chat__title');
      out.headerTitle = tEl ? String(tEl.textContent).trim() : '';
      out.showSeen = !!el.querySelector('.sc-seen');
      /* mact trong khối cũ bị lờ đi — nút “Thu hồi” giờ là hành động chèn dòng thông báo */
      /* duyệt body THEO THỨ TỰ: nhóm bong bóng + dòng thông báo */
      var bodyEl = el.querySelector('.sc-chat__body');
      var pushBubble = function (side, sender, bub) {
        var kind = bub.classList.contains('sc-bubble--revoked') ? 'revoked'
          : (bub.classList.contains('sc-bubble--sticker') ? 'sticker' : 'text');
        var text = String(bub.textContent || '').trim();
        if (kind === 'revoked') { out.messages.push({ side: '', sender: '', text: recallNoticeText({ side: side, sender: sender }), kind: 'notice' }); return; }
        if (text) out.messages.push({ side: side, sender: sender, text: text, kind: kind });
      };
      var pushGroup = function (g) {
        var side = g.classList.contains('sc-group--out') ? 'out' : 'in';
        var sEl = g.querySelector('.sc-sender');
        var sender = sEl ? String(sEl.textContent).trim() : '';
        Array.prototype.forEach.call(g.querySelectorAll('.sc-bubble'), function (bub) { pushBubble(side, sender, bub); });
      };
      if (bodyEl) {
        Array.prototype.forEach.call(bodyEl.children, function (child) {
          if (child.classList && child.classList.contains('sc-group')) { pushGroup(child); return; }
          if (child.classList && child.classList.contains('sc-notice')) {
            var nt = String(child.textContent || '').trim();
            if (nt) out.messages.push({ side: '', sender: '', text: nt, kind: 'notice' });
          }
        });
      } else {
        Array.prototype.forEach.call(el.querySelectorAll('.sc-group'), pushGroup);
      }
    }
    out.messages.forEach(function (m) {
      if (!m.sender) return;
      if (m.side === 'in' && !out.lastSenderIn) out.lastSenderIn = m.sender;
      if (m.side === 'out' && !out.lastSenderOut) out.lastSenderOut = m.sender;
    });
    return out;
  }
  function tagChatBlock(el) {
    if (!el || el.nodeType !== 1) return;
    el.setAttribute('contenteditable', 'false');
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Sửa hộp thoại chat');
  }
  /* Gọi sau MỖI window.render(): dựng lại editor ⇒ khối chat phải được gắn lại
     contenteditable=false/tabindex (thuộc tính chỉ sống trong RAM, không lưu KV) */
  function tagChatBlocksInEditor() {
    var ed = D.getElementById('editor');
    if (!ed) return;
    Array.prototype.forEach.call(ed.querySelectorAll('.sc-chat,.chat-container'), tagChatBlock);
  }
  function chatRefreshPreview() {
    var mount = D.getElementById('chatPreviewMount');
    if (mount) mount.innerHTML = chatBuildHtml((CHAT && CHAT.messages) || []);
  }
  function chatRenderComposer() {
    var mount = D.getElementById('chatComposerMount');
    if (!mount || !CHAT) return;
    var mode = CHAT.mode;
    mount.innerHTML =
      '<div class="row wrap" style="justify-content:space-between;gap:8px;margin-bottom:10px">' +
        '<div class="tabs" role="group" aria-label="Chế độ nhập">' +
          '<button type="button" class="tab' + (mode === 'rows' ? ' on' : '') + '" data-cmode="rows">Từng dòng</button>' +
          '<button type="button" class="tab' + (mode === 'quick' ? ' on' : '') + '" data-cmode="quick">Quick-Paste</button>' +
        '</div>' +
        (mode === 'rows'
          ? '<div class="row" style="gap:6px">' +
              '<button type="button" class="btn ghost sm" data-add-side="in">+ Trái</button>' +
              '<button type="button" class="btn ghost sm" data-add-side="out">+ Phải</button>' +
              '<button type="button" class="btn ghost sm" data-block="1" title="Chèn dòng “🚫 Bạn đã chặn …” vào cuối đoạn chat">🚫 Chặn</button>' +
            '</div>'
          : '') +
      '</div>' +
      '<div class="cc-composer-body"></div>';
    var body = mount.querySelector('.cc-composer-body');
    Array.prototype.forEach.call(mount.querySelectorAll('[data-cmode]'), function (btn) {
      btn.addEventListener('click', function () { CHAT.mode = btn.getAttribute('data-cmode') === 'quick' ? 'quick' : 'rows'; chatRenderComposer(); });
    });
    if (mode === 'rows') {
      Array.prototype.forEach.call(mount.querySelectorAll('[data-add-side]'), function (btn) {
        btn.addEventListener('click', function () {
          var side = btn.getAttribute('data-add-side') === 'out' ? 'out' : 'in';
          var sender = side === 'out' ? CHAT.lastSenderOut : CHAT.lastSenderIn;
          CHAT.messages.push({ side: side, sender: sender || '', text: '' });
          chatRenderComposer();
          chatRefreshPreview();
          /* query lại từ mount vì body cũ đã bị thay */
          var inputs = mount.querySelectorAll('.cc-text');
          if (inputs.length) inputs[inputs.length - 1].focus();
        });
      });
      var blockBtn = mount.querySelector('[data-block]');
      if (blockBtn) blockBtn.addEventListener('click', function () {
        CHAT.messages.push({ side: '', sender: '', text: blockNoticeText(), kind: 'notice' });
        chatRenderComposer();
        chatRefreshPreview();
        var rows = mount.querySelectorAll('.cc-row--notice .cc-text');
        if (rows.length) rows[rows.length - 1].focus();
      });
      var list = D.createElement('div');
      list.className = 'cc-rows';
      /* cụm nút lên/xuống/Xoá dùng chung cho mọi dòng */
      var rowActions = function (i, total) {
        return '<div class="cc-actions">' +
          '<button type="button" class="btn icon ghost sm" data-mv="-1" title="Đưa lên" aria-label="Đưa tin lên"' + (i === 0 ? ' disabled' : '') + '>' + window.icon('up', 'xs') + '</button>' +
          '<button type="button" class="btn icon ghost sm" data-mv="1" title="Đưa xuống" aria-label="Đưa tin xuống"' + (i === total - 1 ? ' disabled' : '') + '>' + window.icon('down', 'xs') + '</button>' +
          '<button type="button" class="btn icon ghost sm" data-del="1" title="Xoá dòng" aria-label="Xoá dòng">' + window.icon('x', 'xs') + '</button>' +
        '</div>';
      };
      CHAT.messages.forEach(function (item, idx) {
        var row = D.createElement('div');
        var kind = kindOf(item);

        /* ---- dòng “thông báo giữa khung”: không bên/tên — sửa chữ, xoá, lên/xuống ---- */
        if (kind === 'notice') {
          row.className = 'cc-row cc-row--notice';
          row.innerHTML =
            '<span class="cc-notice-ico" aria-hidden="true" title="Dòng thông báo giữa khung">ⓘ</span>' +
            '<input type="text" class="inp cc-in cc-text" placeholder="Nội dung thông báo… (vd: 🚫 Bạn đã chặn Wunter)" spellcheck="false" autocomplete="off" aria-label="Nội dung thông báo" value="' + esc(item.text) + '">' +
            rowActions(idx, CHAT.messages.length);
          row.querySelector('.cc-text').addEventListener('input', function (e) {
            item.text = e.target.value;
            chatRefreshPreview();
          });
          Array.prototype.forEach.call(row.querySelectorAll('[data-mv]'), function (mb) {
            mb.addEventListener('click', function () {
              var j = idx + Number(mb.getAttribute('data-mv'));
              if (j < 0 || j >= CHAT.messages.length) return;
              var tmp = CHAT.messages[idx]; CHAT.messages[idx] = CHAT.messages[j]; CHAT.messages[j] = tmp;
              chatRenderComposer();
              chatRefreshPreview();
            });
          });
          row.querySelector('[data-del]').addEventListener('click', function () {
            CHAT.messages.splice(idx, 1);
            chatRenderComposer();
            chatRefreshPreview();
          });
          list.appendChild(row);
          return;
        }

        /* ---- dòng tin thường: bên / Chữ⇄Sticker / tên / nội dung ---- */
        row.className = 'cc-row';
        var kindMeta = {
          text:    { icon: 'Aa', title: 'Loại tin: Chữ (bấm để đổi → Sticker)' },
          sticker: { icon: '☺',  title: 'Loại tin: Sticker (bấm để đổi → Chữ)' },
        }[kind];
        var textPh = kind === 'sticker' ? 'Emoji sticker… (dán: 😂 ❤️ 👍)' : 'Nội dung tin nhắn…';
        row.innerHTML =
          '<button type="button" class="cc-pill' + (item.side === 'out' ? ' is-out' : '') + '" data-side="1" title="Bấm để đổi bên" aria-label="Đổi bên Trái hoặc Phải">' + (item.side === 'out' ? 'Phải' : 'Trái') + '</button>' +
          '<button type="button" class="cc-kind cc-kind--' + kind + '" data-kind="1" title="' + esc(kindMeta.title) + '" aria-label="Đổi loại tin (chữ hoặc sticker)">' + kindMeta.icon + '</button>' +
          '<input type="text" class="inp cc-in cc-sender" placeholder="Tên (trống = ẩn)" spellcheck="false" autocomplete="off" maxlength="60" aria-label="Tên người gửi" value="' + esc(item.sender) + '">' +
          '<input type="text" class="inp cc-in cc-text" placeholder="' + esc(textPh) + '" spellcheck="false" autocomplete="off" aria-label="Nội dung tin nhắn" value="' + esc(item.text) + '">' +
          '<div class="cc-actions">' +
            '<button type="button" class="btn icon ghost sm" data-mv="-1" title="Đưa lên" aria-label="Đưa tin lên"' + (idx === 0 ? ' disabled' : '') + '>' + window.icon('up', 'xs') + '</button>' +
            '<button type="button" class="btn icon ghost sm" data-mv="1" title="Đưa xuống" aria-label="Đưa tin xuống"' + (idx === CHAT.messages.length - 1 ? ' disabled' : '') + '>' + window.icon('down', 'xs') + '</button>' +
            '<button type="button" class="btn icon ghost sm" data-revoke="1" title="Chèn dòng “đã thu hồi” NGAY SAU tin này (tin gốc giữ nguyên)" aria-label="Chèn dòng đã thu hồi sau tin này"><span aria-hidden="true" style="font-size:14px;line-height:1">↩</span></button>' +
            '<button type="button" class="btn icon ghost sm" data-del="1" title="Xoá dòng" aria-label="Xoá dòng">' + window.icon('x', 'xs') + '</button>' +
          '</div>' +
          (kind === 'sticker'
            ? '<div class="cc-emoji" role="group" aria-label="Chèn emoji nhanh">' + STICKER_EMOJIS.map(function (em) {
                return '<button type="button" class="cc-emoji__btn" data-emoji="' + em + '" aria-label="Chèn ' + em + '">' + em + '</button>';
              }).join('') + '</div>'
            : '');
        row.querySelector('[data-side]').addEventListener('click', function () {
          item.side = item.side === 'out' ? 'in' : 'out';
          chatRenderComposer();
          chatRefreshPreview();
        });
        row.querySelector('[data-kind]').addEventListener('click', function () {
          /* chỉ còn chữ ⇄ sticker */
          item.kind = kindOf(item) === 'text' ? 'sticker' : 'text';
          chatRenderComposer();
          chatRefreshPreview();
        });
        row.querySelector('[data-revoke]').addEventListener('click', function () {
          CHAT.messages.splice(idx + 1, 0, { side: '', sender: '', text: recallNoticeText(item), kind: 'notice' });
          chatRenderComposer();
          chatRefreshPreview();
          var rows = mount.querySelectorAll('.cc-rows .cc-row');
          var target = rows[idx + 1];
          var ti = target && target.querySelector('.cc-text');
          if (ti) ti.focus();
        });
        Array.prototype.forEach.call(row.querySelectorAll('[data-emoji]'), function (eb) {
          eb.addEventListener('click', function () {
            item.text = (item.text || '') + eb.getAttribute('data-emoji');
            var ti = row.querySelector('.cc-text');
            if (ti) { ti.value = item.text; ti.dispatchEvent(new Event('input', { bubbles: true })); }
          });
        });
        row.querySelector('.cc-sender').addEventListener('input', function (e) {
          item.sender = e.target.value;
          if (item.side === 'out') CHAT.lastSenderOut = item.sender; else CHAT.lastSenderIn = item.sender;
          chatRefreshPreview();
        });
        row.querySelector('.cc-text').addEventListener('input', function (e) {
          item.text = e.target.value;
          chatRefreshPreview();
        });
        Array.prototype.forEach.call(row.querySelectorAll('[data-mv]'), function (mb) {
          mb.addEventListener('click', function () {
            var j = idx + Number(mb.getAttribute('data-mv'));
            if (j < 0 || j >= CHAT.messages.length) return;
            var tmp = CHAT.messages[idx]; CHAT.messages[idx] = CHAT.messages[j]; CHAT.messages[j] = tmp;
            chatRenderComposer();
            chatRefreshPreview();
          });
        });
        row.querySelector('[data-del]').addEventListener('click', function () {
          CHAT.messages.splice(idx, 1);
          chatRenderComposer();
          chatRefreshPreview();
        });
        list.appendChild(row);
      });
      if (CHAT.messages.length) {
        body.appendChild(list);
      } else {
        body.innerHTML = '<p class="hint">Chưa có dòng nào — bấm “+ Trái”, “+ Phải” hoặc “🚫 Chặn” để thêm.</p>';
      }
    } else {
      body.innerHTML =
        '<textarea class="cc-quick" spellcheck="false" aria-label="Dán nhanh nhiều tin" placeholder="@ Wunter&#10;< Wunter: chào bà nha&#10;> Ngovanh: chào bà&#10;> ~ 😂&#10;= 🚫 Bạn đã chặn Wunter">' + esc(chatToQuickText(CHAT.messages)) + '</textarea>' +
        '<p class="cc-hint">Cú pháp: <code>@ Tên</code> đầu khung · <code>&lt; Tên: chữ</code> trái · <code>&gt; Tên: chữ</code> phải · <code>&gt; ~ 😂</code> = sticker · <code>= chữ</code> = thông báo giữa khung</p>';
      var ta = body.querySelector('.cc-quick');
      ta.addEventListener('input', function () {
        var parsed = chatParseQuickText(ta.value);
        CHAT.headerTitle = parsed.header === null ? '' : parsed.header;
        var hi = D.getElementById('chatHeadInput');
        if (hi) hi.value = CHAT.headerTitle;
        CHAT.messages = parsed.messages;
        chatRefreshPreview();
      });
    }
  }
  function chatOpenModal(editingEl) {
    CHAT = chatFromBlock(editingEl || null);
    var editing = !!CHAT.editingEl;
    var html = '<div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="chatModalTitle">' +
      '<div class="modal-hd">' + window.icon('chat', 's') + '<h3 id="chatModalTitle">' + (editing ? 'Sửa hộp thoại' : 'Thêm hộp thoại') + '</h3>' +
        '<button class="btn icon ghost sm" data-act="close-modal" aria-label="Đóng">' + window.icon('x', 's') + '</button></div>' +
      '<div class="modal-bd cc-body">' +
        '<div class="cc-left">' +
          '<div class="field mb"><label for="chatHeadInput">Tên ở đầu khung</label>' +
            '<input class="inp" id="chatHeadInput" maxlength="60" autocomplete="off" spellcheck="false" placeholder="VD: Wunter (trống = ẩn)" value="' + esc(CHAT.headerTitle) + '"></div>' +
          '<div class="lb" style="margin:2px 0 8px">Tuỳ chọn hiển thị</div>' +
          '<div class="cc-opts">' +
            '<label class="sw"><input type="checkbox" id="chatRightName"' + (CHAT.showRightName ? ' checked' : '') + '><span class="track"></span><span>Tên bên phải</span></label>' +
            '<label class="sw"><input type="checkbox" id="chatSeen"' + (CHAT.showSeen !== false ? ' checked' : '') + '><span class="track"></span><span>“Đã xem” dưới tin cuối</span></label>' +
          '</div>' +
          '<p class="xs dim mb" style="margin-top:-2px">“↩” trên từng dòng ⇒ chèn dòng “đã thu hồi” <b>ngay sau tin đó</b> (tin gốc giữ nguyên) · “🚫 Chặn” ⇒ chèn dòng chặn ở cuối đoạn chat</p>' +
          '<div id="chatComposerMount"></div>' +
        '</div>' +
        '<div class="cc-right"><span class="lb">Xem trước</span>' +
          '<div class="cc-preview" id="chatPreviewMount" role="region" aria-label="Xem trước hộp thoại"></div></div>' +
      '</div>' +
      '<div class="modal-ft"><span class="xs dim cc-foot-note">' + (editing ? 'Thay khối đang chọn' : 'Chèn ở cuối chương') + '</span>' +
        '<button class="btn sm" data-act="close-modal">Huỷ</button>' +
        '<button class="btn pri sm" data-act="chat-save">' + (editing ? 'Lưu thay đổi' : 'Chèn hộp thoại') + '</button>' +
      '</div></div>';
    openCustomModal(html, '#chatHeadInput');
    var hi = D.getElementById('chatHeadInput');
    if (hi) hi.addEventListener('input', function () { CHAT.headerTitle = hi.value; chatRefreshPreview(); });
    var rn = D.getElementById('chatRightName');
    if (rn) rn.addEventListener('change', function () { CHAT.showRightName = !!rn.checked; chatRefreshPreview(); });
    var sn = D.getElementById('chatSeen');
    if (sn) sn.addEventListener('change', function () { CHAT.showSeen = !!sn.checked; chatRefreshPreview(); });
    chatRenderComposer();
    chatRefreshPreview();
  }
  function chatSave() {
    if (!CHAT) return;
    var hasText = CHAT.messages.some(function (m) { return !!String((m && m.text) || '').trim(); });
    if (!hasText) { say('Chưa có tin nào — thêm ít nhất một dòng có nội dung.', 'warn'); return; }
    var html = chatBuildHtml(CHAT.messages);
    if (CHAT.editingEl && CHAT.editingEl.parentNode) {
      var tmpl = D.createElement('template');
      tmpl.innerHTML = html.trim();
      var newBlk = tmpl.content.firstChild;
      var parent = CHAT.editingEl.parentNode;
      var next = CHAT.editingEl.nextSibling;
      parent.replaceChild(newBlk, CHAT.editingEl);
      tagChatBlock(newBlk);
      /* đảm bảo sau khối luôn có một đoạn trống để gõ tiếp (như đường chèn mới) */
      if (!next || next.nodeType !== 1 || next.tagName !== 'P') {
        var sp = D.createElement('p');
        sp.innerHTML = '<br>';
        if (newBlk.nextSibling) parent.insertBefore(sp, newBlk.nextSibling); else parent.appendChild(sp);
      }
      placeCaretAfter(newBlk);
      say('Đã cập nhật hộp thoại · bấm Lưu chương để ghi KV.');
    } else {
      var ed = D.getElementById('editor');
      if (!ed) { say('Không thấy vùng soạn — lưu trước rồi mở lại.', 'bad'); return; }
      ed.insertAdjacentHTML('beforeend', html + '<p><br></p>');
      var blocks = ed.querySelectorAll('.sc-chat');
      var last = blocks.length ? blocks[blocks.length - 1] : null;
      if (last) { tagChatBlock(last); placeCaretAfter(last); }
      say('Đã chèn hộp thoại chat · bấm Lưu chương để ghi KV.');
    }
    markEditorDirtyAndAutosave();
    CHAT = null;
    if (window.closeModal) window.closeModal();
  }
  function renderPreviewCardHtml(bookSlug, idx, curTitle, curHtml) {
    var b = M.getBook(bookSlug) || {};
    var bookTitle = b.t || titleOf(bookSlug) || 'Truyện';
    var author = b.a || (findMeta(bookSlug) || {}).author || 'Tác giả';
    var total = Math.max(1, S.chapters.length);
    var st = chapterPlainStats(curHtml);
    var statTxt = st.words ? (st.words.toLocaleString('vi-VN') + ' từ · ~' + st.mins + ' phút đọc') : '0 từ';
    var bodyHtml = renderReaderHtml(curHtml);
    return '<div class="reader-preview" id="readerPreview">' +
      '<div class="rd-preview-bar">' +
        '<span class="lb">' + window.icon('eye', 'xs') + ' Xem trước giao diện độc giả · truyen.html</span>' +
        '<div class="row" style="gap:10px"><span class="xs mut">' + esc(statTxt) + '</span>' +
        '<button class="btn sm" data-act="toggle-preview">Quay lại chỉnh sửa</button></div>' +
      '</div>' +
      '<div class="rd-stage" tabindex="0" role="region" aria-label="Bản xem trước chương">' +
        '<header class="rdhead">' +
          '<div class="rd-crumb">Thư viện › ' + esc(bookTitle) + ' › Chương ' + (idx + 1) + ' / ' + total + '</div>' +
          '<h3 class="rd-title">' + esc(curTitle || ('Chương ' + (idx + 1))) + '</h3>' +
          '<div class="rd-meta"><span>✎ ' + esc(author) + '</span><span>·</span><span>' + esc(statTxt) + '</span></div>' +
        '</header>' +
        '<article class="rtext">' + bodyHtml + '</article>' +
      '</div></div>';
  }
  function realTogglePreview() {
    var ed = D.getElementById('editor');
    if (ed) saveEditorSelection();
    S.editorPreview = !S.editorPreview;
    if (ed) {
      var slug = BOOK_SLUG || S.chapterBook || S.selectedBook || '';
      var tEl = D.getElementById('chapterTitle');
      var curTitle = tEl ? tEl.value : ((S.chapters[S.activeChapter] || {}).t || '');
      var oldPv = D.getElementById('readerPreview');
      if (oldPv) oldPv.remove();
      if (S.editorPreview) {
        ed.hidden = true;
        ed.insertAdjacentHTML('afterend', renderPreviewCardHtml(slug, S.activeChapter || 0, curTitle, ed.innerHTML));
        var pvRoot = D.getElementById('readerPreview');
        if (pvRoot && typeof window.hydrateIcons === 'function') window.hydrateIcons(pvRoot);
      } else {
        ed.hidden = false;
        restoreEditorSelection(ed);
      }
      var btn = D.querySelector('.ed-toolbar [data-act="toggle-preview"]');
      if (btn) btn.innerHTML = window.icon('eye', 's') + (S.editorPreview ? 'Đóng xem trước' : 'Xem trước độc giả');
      return;
    }
    redraw();
  }
  function realRestoreDraft() {
    var slug = BOOK_SLUG || S.chapterBook || S.selectedBook;
    var idx = S.activeChapter || 0;
    var draft = readChapterDraft(slug, idx);
    if (!draft) {
      /* Nút ghi “Nạp lại từ KV” ⇒ PHẢI đọc KV thật (trước đây chỉ chép từ
         RAM — nói một đằng làm một nằng). Gõ dở được snapshot giữ lại trước. */
      snapshotLiveEditor();
      if (!ensureOnline()) {
        syncChaptersToState();
        var noCap = captureFocusCap();
        redraw();
        restoreFocusCap(noCap);
        return;
      }
      say('Đang đọc lại bản trên KV…', 'info');
      loadBook(slug, true, true).then(function (b) {
        if (!b) return;
        redraw();
        say('Đã nạp lại bản trên KV' + (readChapterDraft(slug, idx) ? ' · gõ dở (nếu có) còn ở Khôi phục nháp' : '') + '.', 'info');
      }).catch(function () {
        redraw();   /* loadBook đã ghi lỗi vào khung — dựng lại để thấy nút Thử lại */
      });
      return;
    }
    if (S.chapters[idx]) {
      if (draft.t) S.chapters[idx].t = draft.t;
      S.chapters[idx].html = draft.html || '';
      S.chapters[idx].s = draft.s || S.chapters[idx].s || 'published';
      S.chapters[idx].d = draft.d || '';
      S.chapters[idx]._dirty = true;
    }
    delete S.models['chapter-title'];
    S.editorPreview = false;
    syncChaptersToState();
    DIRTY_CHAPTER = true;
    DRAFT_SAVED_AT = draft.savedAt || '';
    say('Đã khôi phục bản nháp cục bộ' + (draft.savedAt ? ' lúc ' + draft.savedAt : '') + ' · bấm Lưu chương để ghi lên KV.');
    redraw();
    /* Khôi phục xong ⇒ soạn tiếp ngay, không để con trỏ rơi ra body */
    var resEd = D.getElementById('editor');
    if (resEd) resEd.focus();
  }

  /* ---------------- 5 · chặn action ghi (capture phase) ---------------- */
  var REAL_CLICK = {
    'delete-book': function (el) { realDeleteBook(el.dataset.id); },
    'clone-book': realCloneBook,
    'bulk-apply': realBulkApply,
    'chapter-add': realChapterAdd,
    'chapter-move': function (el) { realChapterMove(Number(el.dataset.idx), Number(el.dataset.dir)); },
    'chapter-delete': function (el) { realChapterDelete(Number(el.dataset.idx)); },
    'chapter-select': function (el) {
      var i = Number(el.dataset.idx);
      if (isNaN(i) || !S.chapters[i]) return;
      snapshotLiveEditor();
      S.activeChapter = i;
      S.editorPreview = false;
      delete S.models['chapter-title'];
      S.savedAt = '';
      syncChaptersToState();
      redraw();
      var ce = D.getElementById('editor');
      if (ce) ce.focus();
    },
    'chapter-pick-book': function (el) { openChapterBook(el.dataset.id, false); },
    /* Từ Thư viện / Dashboard: mở đúng bộ đó ở tab Chương (1 cú bấm, không phải
       nhớ slug rồi sang tab kia chọn lại). */
    'open-chapters': function (el) { openChapterBook(el.dataset.id, true); },
    'log-kind': function (el) {
      S.logKind = String((el && el.dataset && el.dataset.k) || 'all');
      S.logPage = 1;
      redraw();
    },
    /* ----- Hội viên: thao tác THẬT trên sổ cái membership (23/12/2026) ----- */
    'mem-search': function () {
      if (!ensureOnline()) return;
      realMemSearch(String(((D.querySelector('[data-role="mem-q"]') || {}).value) || ''));
    },
    'mem-pick': function (el) {
      if (!ensureOnline()) return;
      openMemberProfile(el.dataset.id);
    },
    'mem-pick-q': function () {
      if (!ensureOnline()) return;
      var q = String(((D.querySelector('[data-role="mem-q"]') || {}).value) || '').trim();
      if (!q) { say('Dán email hoặc UID vào ô tìm trước đã.', 'warn'); return; }
      S.memQ = q;
      openMemberProfile(q);
    },
    /* 28/12/2026 — duyệt hết danh bạ: lọc chip + xếp trang (Worker phân trang) */
    'mem-filter': function (el) {
      var f = String(el.dataset.id || 'all');
      if (S.memFilter === f) return;
      S.memFilter = f; S.memOffset = 0;
      if (!ensureOnline()) { redraw(); return; }
      loadMembers(String(S.memQ || '').trim(), { offset: 0, filter: f }).then(redraw).catch(function (e) {
        say('Không đọc được danh bạ bạn đọc: ' + ((e && e.message) || e), 'bad');
      });
    },
    'mem-page': function (el) {
      var page = Math.max(1, Number(el.dataset.page) || 1);
      var limit = Number(S.memLimit || 25);
      var offset = (page - 1) * limit;
      if (!ensureOnline()) { S.memOffset = offset; redraw(); return; }
      loadMembers(String(S.memQ || '').trim(), { offset: offset, limit: limit }).then(function () {
        redraw();
        /* đổi trang thì đưa ô tìm vào tầm nhìn — đỡ phải cuộn ngược trên máy mobile */
        try { var hd = D.querySelector('[data-role="mem-q"]'); if (hd && hd.scrollIntoView) hd.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      }).catch(function (e) {
        say('Không đọc được danh bạ bạn đọc: ' + ((e && e.message) || e), 'bad');
      });
    },
    'mem-copy': function (el) {
      var t = String(el.dataset.id || ''); if (!t) return;
      var ok = function () { say('Đã copy UID ' + t, 'info'); };
      var bad = function () { say('Không copy được — bôi đen UID rồi Ctrl+C.', 'warn'); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(ok, bad); return; }
      } catch (e) {}
      try {
        var ta = D.createElement('textarea');
        ta.value = t; ta.readOnly = true; ta.style.cssText = 'position:fixed;opacity:0;left:-9999px';
        D.body.appendChild(ta); ta.select(); D.execCommand('copy'); ta.remove(); ok();
      } catch (e) { bad(); }
    },
    'mem-grant': function () {
      if (!ensureOnline() || S.memBusy) return;
      var ident = String(S.memSel || ''); if (!ident) return;
      var free = Math.floor(Number(((D.querySelector('[data-role="mem-days-free"]') || {}).value)));
      var days = (Number.isFinite(free) && free >= 1 && free <= 3650) ? free : (Number(S.memDays) || 30);
      S.memDays = days;
      S.memBusy = true; S.memMsg = 'Đang cộng ' + days + ' ngày…'; S.memMsgTone = ''; redraw();
      apiCall('/api/membership/admin/grant', { method: 'POST', body: { uid: ident, durationDays: days } })
        .then(memAfterWrite('Đã cộng ' + days + ' ngày VIP', ident))
        .catch(function (e) { S.memMsg = 'Cộng ngày lỗi: ' + ((e && e.message) || e); S.memMsgTone = 'bad'; })
        .then(function () { S.memBusy = false; redraw(); });
    },
    'mem-setdate': function () {
      if (!ensureOnline() || S.memBusy) return;
      var ident = String(S.memSel || ''); if (!ident) return;
      var v = String(((D.querySelector('[data-role="mem-date"]') || {}).value) || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { S.memMsg = 'Chọn một ngày trước đã.'; S.memMsgTone = 'bad'; redraw(); return; }
      S.memDate = v;
      var parts = v.split('-');
      /* hết CUỐI ngày đã chọn theo giờ máy admin — khớp bàn VIP bên My Space */
      var until = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 23, 59, 59, 999).getTime();
      S.memBusy = true; S.memMsg = 'Đang đặt hạn…'; S.memMsgTone = ''; redraw();
      apiCall('/api/membership/admin/adjust', { method: 'POST', body: { uid: ident, until: until } })
        .then(memAfterWrite(until > Date.now() ? 'Đã đặt hạn đến 23:59 ' + memFmtVn(until) : 'Mốc đã qua — gói hết hạn ngay', ident))
        .catch(function (e) { S.memMsg = 'Chỉnh hạn lỗi: ' + ((e && e.message) || e); S.memMsgTone = 'bad'; })
        .then(function () { S.memBusy = false; redraw(); });
    },
    'mem-revoke': function () {
      if (!ensureOnline() || S.memBusy) return;
      var ident = String(S.memSel || ''); if (!ident) return;
      /* 2 bước: cú đầu chỉ lên đạn (KHÔNG gọi API), quá 4s tự nguội */
      if (!(S.memArm && Date.now() - S.memArm < 4000)) {
        S.memArm = Date.now(); redraw();
        setTimeout(function () { if (S.memArm && Date.now() - S.memArm >= 4000) { S.memArm = 0; try { redraw(); } catch (e) {} } }, 4200);
        return;
      }
      S.memArm = 0;
      S.memBusy = true; S.memMsg = 'Đang thu hồi…'; S.memMsgTone = ''; redraw();
      apiCall('/api/membership/admin/adjust', { method: 'POST', body: { uid: ident, revoke: true } })
        .then(function (r) { WRITES += 1; setQuota(); S.memMsg = 'Đã thu hồi gói Hội viên — hết hạn ngay.'; S.memMsgTone = ''; return loadMemberDetail(ident).catch(function () {}); })
        .catch(function (e) { S.memMsg = 'Thu hồi lỗi: ' + ((e && e.message) || e); S.memMsgTone = 'bad'; })
        .then(function () { S.memBusy = false; redraw(); });
    },
    /* Bàn kiểm duyệt đơn (26/12/2026) */
    'mem-ordreload': function () {
      if (!ensureOnline()) return;
      say('Đang đọc lại đơn và số liệu từ sổ cái…', 'info');
      Promise.allSettled([loadMemOrders(), loadMemStats()]).then(function () { say('Đã đọc lại đơn VIP + số liệu.'); redraw(); });
    },
    'mem-settle': function (el) {
      if (!ensureOnline() || S.memBusy) return;
      var ref = String(el.dataset.id || ''); if (!ref) return;
      /* 2 bước như Thu hồi: cú đầu chỉ lên đạn (KHÔNG gọi API), 4s tự nguội */
      if (!(S.memSettleArm === ref && Date.now() - S.memSettleArmAt < 4000)) {
        S.memSettleArm = ref; S.memSettleArmAt = Date.now(); redraw();
        setTimeout(function () { if (S.memSettleArm === ref && Date.now() - S.memSettleArmAt >= 4000) { S.memSettleArm = ''; try { redraw(); } catch (e) {} } }, 4200);
        return;
      }
      S.memSettleArm = '';
      S.memBusy = true; say('Đang duyệt tay đơn ' + ref + '…', 'info'); redraw();
      apiCall('/api/membership/admin/settle', { method: 'POST', body: { id: ref } })
        .then(function (r) {
          WRITES += 1; setQuota();
          say(r && r.duplicate ? 'Đơn ' + ref + ' vốn đã thanh toán rồi — không cộng thêm.' : 'Đã duyệt tay đơn ' + ref + (r && r.until ? ' · hạn mới: ' + memFmtVn(r.until) : '') + '.');
          return Promise.allSettled([loadMemOrders(), loadMemStats(), S.memSel ? loadMemberDetail(S.memSel) : Promise.resolve()]);
        })
        .catch(function (e) { say('Duyệt tay lỗi: ' + ((e && e.message) || e), 'bad'); })
        .then(function () { S.memBusy = false; redraw(); });
    },
    'retry-chapter': function () {
      var slug = String(BOOK_SLUG || S.chapterBook || '');
      if (!slug) { say('Chưa chọn bộ để tải chương.', 'warn'); return; }
      say('Đang tải lại chương của “' + (titleOf(slug) || slug) + '”…', 'info');
      var p = (S.conn === 'static' ? loadStaticBook(slug) : loadBook(slug, true));
      p.then(function (b) {
        if (b) { say('Đã tải lại ' + (S.chapters.length) + ' chương của “' + (titleOf(slug) || slug) + '”.'); redraw(); }
        else { say('Vẫn chưa tải được chương của bộ này.', 'bad'); }
      }).catch(function () { say('Vẫn chưa tải được chương của “' + (titleOf(slug) || slug) + '” — xem chi tiết trong khung.', 'bad'); });
    },
    'chapter-filter': function (el) {
      snapshotLiveEditor();
      S.chapterFilter = String((el && el.dataset && el.dataset.f) || 'all');
      /* Chỉ dựng lại danh sách: dựng cả trang đá focus ra ô soạn đang gõ
         và tốn ~12ms mỗi lần bấm lọc */
      renderChapterListOnly();
    },
    'lib-pub-filter': function (el) {
      var pub = String((el && el.dataset && el.dataset.pub) || '');
      S.lib = S.lib || { q: '', status: 'all', pub: '', vis: '', lock: '', adult: '', sort: 'new', page: 1 };
      S.lib.pub = pub; S.lib.page = 1;
      go('thu-vien');
      say(pub === 'draft' ? 'Thư viện · đang lọc bộ Nháp.' : 'Thư viện · đang lọc bộ ' + (PUB_LABEL[pub] || pub) + '.', 'info');
    },
    'format': function (el) { execEditorFormat(el.dataset.cmd); },
    'insert-separator': realInsertSeparator,
    'insert-chat': function () { ensureEditingMode(); saveEditorSelection(); chatOpenModal(null); },
    'chat-save': chatSave,
    'toggle-preview': realTogglePreview,
    'import-confirm': function () { confirmMultiImport(); },
    'sched-plus': function (el) {
      S.chapterStatus = 'scheduled';
      S.chapterAt = localInputPlusHours(Number(el.dataset.hours || 1));
      var inp = D.getElementById('chapterAt');
      if (inp) inp.value = S.chapterAt;
      DIRTY_CHAPTER = true;
      updateSaveNoteDom();
      say('Đã đặt mốc hẹn giờ · bấm Lưu chương để ghi lên KV.', 'info');
    },
    'save-chapter': function () { realSaveChapter(); },
    /* Xuất bản = ghi 1 lượt: lưu nội dung hiện tại + đặt trạng thái Xuất bản.
       Không bắt người sửa phải Lưu rồi đổi trạng thái rồi Lưu lần nữa (2 lượt
       ghi KV mà người dùng quota chỉ có 1.000 lượt/ngày). */
    'publish-chapter': function () {
      /* Chặn trước khi đổi state: bấm bị chặn không được làm lệch PUT đang bay */
      if (chPutBusy()) return;
      S.chapterStatus = 'published';
      DIRTY_CHAPTER = true;
      realSaveChapter('published');
    },
    'schedule-chapter': function () {
      snapshotLiveEditor();
      S.chapterStatus = 'scheduled';
      if (!S.chapterAt) S.chapterAt = defaultScheduleLocalInput();
      DIRTY_CHAPTER = true;
      say('Đã chọn Hẹn giờ · đặt mốc rồi bấm Lưu chương để ghi KV.');
      redraw();
    },
    'delete-comment': function (el) { realDeleteComment(el.dataset.id); },
    'toggle-report': function (el) { realToggleReport(el.dataset.id); },
    'remove-votes': realRemoveVotes,
    /* “Đọc lại KV” ở trạng thái rỗng của bảng phiếu: nạp lại thư viện + phiếu
       thay vì đứng yên như trước. */
    'vote-reload': function () {
      if (!ensureOnline()) return;
      say('Đang đọc lại phiếu từ KV…', 'info');
      reload().then(function () { say('Đã đọc lại phiếu bầu từ KV.'); }).catch(fail);
    },
    'reset-votes': realResetVotes,
    'slide-add': function (el) { realSlideChange('add', 0, 0, el); },
    /* Lối tắt “Sửa bộ” ngay trên dòng slide: chọn bộ rồi sang tab Sửa bộ với
       đúng bộ đó, khỏi phải nhớ slug rồi quay lại Thư viện tìm. */
    'hp-edit-book': function (el) {
      var id = el.dataset.id;
      if (!id) return;
      S.selectedBook = id;
      go('sua-bo');
      say('Đang sửa bộ: ' + (titleOf(id) || id));
    },
    'hp-day': function (el) {
      /* Chip thứ của dòng lịch: đổi state rồi vẽ lại đúng card đó, KHÔNG ghi KV
         (xem realSlideChange). */
      if (!window.hpToggleDay) return;
      window.hpToggleDay(Number(el.dataset.idx), el.dataset.day);
      redraw();
    },
    'hp-reset': function () {
      if (!window.hpResetAll) return;
      window.hpResetAll();
      redraw();
      say('Đã hoàn tác về dữ liệu đang lưu trên KV.', 'info');
    },
    'slide-move': function (el) { realSlideChange('move', Number(el.dataset.idx), Number(el.dataset.dir), el); },
    'slide-remove': function (el) { realSlideChange('remove', Number(el.dataset.idx), 0, el); },
    'sched-add': function (el) { realSlideChange('sched-add', 0, 0, el); },
    'sched-remove': function (el) { realSlideChange('sched-remove', Number(el.dataset.idx), 0, el); },
    /* Vòng 19: thêm MỘT BỘ NỮA cho đúng thứ của dòng đang xem — ca “đăng 2 bộ
       trong một ngày”. Trước đây muốn vậy phải Thêm dòng rồi bấm lại đúng chip
       thứ và tự nhớ mình đã chọn thứ nào. Chép nguyên chuỗi thứ của dòng gốc,
       chọn sẵn một bộ CHƯA có trong lịch để không tạo hai dòng y hệt. */
    'sched-dup-day': function (el) {
      var i = Number(el && el.dataset && el.dataset.idx);
      var it = S.schedule[i];
      if (!it) { say('Không tìm thấy dòng lịch để nhân bản.', 'warn'); return; }
      var used = {};
      (S.schedule || []).forEach(function (x) { if (x && x.b) used[x.b] = 1; });
      var pick = ((S.books || []).filter(function (b) { return !used[b.id]; })[0] || S.books[0] || {}).id || '';
      var days = window.hpDaysOf ? window.hpDaysOf(it.d) : [];
      S.schedule.push({
        d: it.d,
        b: pick, c: '', t: ''
      });
      var dayTxt = days.length ? days.join(', ') : (it.d || 'cùng ngày');
      var title = titleOf(pick) || pick || 'bộ mới';
      redraw();
      say('Đã thêm “' + title + '” vào ' + dayTxt + ' — giờ ngày đó có 2 bộ. Chọn bộ khác nếu cần rồi bấm Lưu trang chủ.', 'info');
    },
    'series-save': function (e) {
      /* overlay chặn nổi bọt ⇒ phải bắt ở capture (xem capture click cuối file) */
      realSaveSeriesOnly();
    },
    'series-page': function () {
      /* Overlay dựng bằng mã của mockup và nằm NGOÀI #view nên render() không
         xoá. Lớp KV chỉ cần MỞ nó và đồng bộ bộ đếm — trước đây hàm này chỉ
         đồng bộ mà không mở, nên nút Xem thêm im lặng. */
      if (typeof window.openSeriesPage === 'function') { try { window.openSeriesPage(); } catch (e) { fail(e); } }
      if (typeof window.syncSeriesCount === 'function') { try { window.syncSeriesCount(); } catch (e) {} }
    },
    'recount': realRecount,
    'uid-map': realUidMap,
    'uid-migrate': realUidMigrate,
    'uid-rewrite': realUidRewrite,
    'uid-spaces': realUidSpaces,
    'uid-undo': realUidUndo,
    'auth-probe': realAuthProbe,
    'uid-all': realUidAll,
    'auth-provider': function (el) { realAuthProvider(String(el.dataset.id || '')); },
    'auth-save': realAuthSave,
    'load-auth': function () { loadAuthCfg(); },
    'mirror-images': function (el) {
      var ch = el.dataset.only === 'chapters';
      realMirrorImages(ch ? 'chapters' : 'covers', ch ? 'ảnh chương' : 'bìa');
    },
    'migrate': function (el) {
      var only = el.dataset.only || '';
      realMigrate(only, only === 'books' ? 'chỉ book' : only === 'covers' ? 'chỉ bìa' : 'book + bìa + ảnh chương');
    },
    'blogger-sync': realBlogSync,
    'backup': realBackup,
    'genre-save': realGenreSave,
    'genre-drop': realGenreDrop,
    'genre-rename': realGenreRename,
    'genre-merge': realGenreMerge,
    'genre-rebuild': realGenreRebuild,
    'export': function (el) { realExport(el.dataset.type); },
    'refresh': function () {
      /* Vòng 17b: trang chủ giữ bản nháp trong state. Nạp lại dữ liệu là XOÁ
         bản nháp đó, nên phải hỏi trước — bản trước xoá im lặng, ai đang sửa
         dở mất trắng mà không hiểu vì sao. */
      var draft = false;
      try { draft = typeof window.hpDirty === 'function' && window.hpDirty(); } catch (e) { draft = false; }
      if (draft && !window.confirm('Trang chủ đang có thay đổi CHƯA lưu.\nĐọc lại dữ liệu sẽ bỏ các thay đổi đó. Tiếp tục?')) return;
      reload();
    },
    /* “Quét book” trước đây chỉ báo lại đúng những gì registry đã có — quét mà
       không đọc gì cả. Nay đọc số chương THẬT của từng bộ đang có vấn đề để
       cột Book trên bảng có số, và nêu rõ bao nhiêu bộ lệch. */
    'scan': function () {
      if (!ensureOnline()) return;
      say('Đã quét ' + (REG.lib || []).length + ' bộ từ registry KV · ' + M.SAMPLE_ISSUES.length + ' vấn đề.');
      loadIssueBooks().then(function () {
        var diff = (M.SAMPLE_ISSUES || []).filter(function (x) { return x.note; }).length;
        say('Đối chiếu book thật: ' + Object.keys(ISSUE_BOOKS).length + ' bộ đã đọc · ' + diff + ' bộ lệch registry.', diff ? 'warn' : 'ok');
      }).catch(function () {});
    },
    /* 1.29.0 — hai việc chỉ làm một lần khi chuyển kho số liệu. Nói rõ kết quả
       bằng con số (schema, số bộ, số bình luận) thay vì “thành công” chung
       chung: người bấm cần biết ĐÃ chép được bao nhiêu để đối chiếu. */
    'do-health': function () {
      if (!ensureOnline()) return;
      loadDo().then(function (r) {
        if (!r) { say('Không đọc được trạng thái DO. Kiểm tra URL Worker + ADMIN_KEY.', 'bad'); return; }
        if (!r.bound) { say('Chưa bật Durable Object: số liệu vẫn nằm ở KV (đúng đường lùi).', 'info'); }
        else if (!r.ok) { say('Có binding STATS_DO nhưng DO không trả lời — ' + (r.hint || 'kiểm tra migration stats-hub-v1.'), 'warn'); }
        else { say('DO sống · ' + (r.schema || 'statshub-v1') + ' · ' + (r.statRows || 0) + ' bộ có số liệu · ' + (r.commentRows || 0) + ' bình luận.', 'ok'); }
        redraw();
      }).catch(fail);
    },
    'do-import': function () {
      if (!ensureOnline()) return;
      M.openSimple('Chép dữ liệu số liệu cũ sang Durable Object',
        'Đọc stats + rateagg + mọi cmt:* trong KV rồi ghi sang DO. Chạy lại không nhân đôi, không xoá gì trong KV.',
        function () {
          say('Đang chép dữ liệu số liệu sang DO…', 'info');
          apiCall('/api/admin/import-to-do', { method: 'POST', timeout: 120000 }).then(function (r) {
            say('Đã chép ' + (r.statRows || 0) + ' bộ + ' + (r.cmtRows || 0) + ' bình luận sang DO'
              + (r.rateagg ? (' · điểm sao: ' + r.rateagg.books + ' bộ / ' + r.rateagg.people + ' người') : '')
              + '. Dữ liệu KV vẫn còn nguyên.', 'ok');
            return loadDo().then(function () { return loadStats(); }).then(function () { redraw(); });
          }).catch(function (e) {
            say('Chép dữ liệu lỗi: ' + ((e && e.message) || e) + ' — xem nút “Kiểm tra DO”.', 'bad');
          });
        }, 'Chép dữ liệu');
    },
    'kv-audit': function () {
      if (!ensureOnline()) return;
      apiCall('/api/admin/kv').then(function (r) {
        KVINFO = r; WRITES = Number(r.writesToday || 0); READS = Number(r.readsToday || 0); setQuota();
        var g = r.groups || {};
        /* 24/11/2026: nói rõ THỨ GÌ đang ăn hạn mức — trước đây chỉ có tổng số,
           Cloudflare báo 50% hạn mức mà không biết đường nào để mà sửa. */
        var top = (r.byKey || []).slice(0, 3).map(function (x) { return x.key + ' ' + x.n; }).join(' · ');
        say('Audit KV: ' + (r.keys || r.totalKeys || 0) + ' khoá · ' + (Array.isArray(g) ? g.length : Object.keys(g).length)
          + ' prefix · ' + (r.bytes || r.totalBytes || 0) + ' byte · đọc nhiều nhất: ' + (top || '—')
          + (r.listsToday ? ' · list ' + r.listsToday : '') + '.');
        redraw();
      }).catch(fail);
    },
    /* Vòng 18b: đây là bảng ĐỂ SỬA — nút “Sửa” phải mở đúng bộ, không phải
       toast rồi đứng yên. */
    'fix-row': function (el) {
      var slug = (el && el.dataset && el.dataset.id) || '';
      if (!slug) { say('Dòng này không có slug để mở bộ.', 'warn'); return; }
      S.selectedBook = slug;
      go('sua-bo');
      say('Đang sửa bộ: ' + (titleOf(slug) || slug));
    },
    /* Sửa cả nhóm cùng một loại vấn đề: mở bộ đầu tiên và nêu rõ còn bao nhiêu
       bộ nữa, kèm danh sách slug trong toast để không phải dò lại từ đầu. */
    'fix-all': function (el) {
      var type = (el && el.dataset && el.dataset.type) || '';
      var list = (M.SAMPLE_ISSUES || []).filter(function (x) { return !type || x.t === type; });
      if (!list.length) { say('Không còn dòng nào thuộc nhóm này.', 'info'); return; }
      var first = list[0];
      if (first.slug) S.selectedBook = first.slug;
      say('Nhóm “' + (type || 'vấn đề') + '”: ' + list.length + ' bộ — đang mở “' + (first.b || '') + '”. Còn lại: '
        + list.slice(1, 4).map(function (x) { return x.b; }).join(', ') + (list.length > 4 ? '…' : ''));
      if (first.slug) go('sua-bo');
    },
    'flush-stats': function () {
      if (!ensureOnline()) return;
      M.openSimple('Flush stats cache', 'Đẩy cache stats vào KV.', function () {
        apiCall('/api/stats/refresh', { method: 'POST' }).then(function () { WRITES += 1; say('Đã flush stats cache trên KV.'); return loadStats(); }).catch(fail);
      }, 'Flush stats', true);
    },
    'login-supabase': function () {
      say('Supabase chỉ dành cho độc giả. Quản trị: nhập URL Worker + ADMIN_KEY.', 'info');
    },
    'static-mode': function () {
      CFG.key = ''; delete S.models['gate-key']; setConn('static');
      loadStatic().then(function () { say('Chế độ đọc tĩnh · /data/registry.json (chỉ đọc).'); go('dashboard'); }).catch(fail);
    },
    'view-web': function () { window.open('/', '_blank', 'noopener'); },
    'restore-draft': realRestoreDraft,
    'save-draft': function () {
      DIRTY_CHAPTER = true;
      snapshotLiveEditor();
      updateSaveNoteDom();
      say('Đã lưu nháp cục bộ · bấm Lưu chương để ghi lên KV.');
    },
    'manage-chapters': function () {
      snapshotLiveEditor();
      var selEl = D.querySelector('[data-role="chapter-book"]');
      var cb = (selEl && selEl.value) || S.chapterBook || S.selectedBook || (S.books[0] || {}).id;
      if (!cb) return;
      S.chapterBook = cb; S.selectedBook = cb; S.editorPreview = false;
      var p = (cb !== BOOK_SLUG) ? (S.conn === 'static' ? loadStaticBook(cb) : loadBook(cb)) : Promise.resolve('ok');
      p.then(function (b) {
        if (!b) { say('Không tải được dữ liệu chương của bộ này — xem thông báo trong khung.', 'bad'); return; }
        redraw();
        var mc = D.getElementById('editorCard') || D.getElementById('chapterLoadError');
        if (mc && mc.scrollIntoView) mc.scrollIntoView({ behavior: 'smooth', block: 'start' });
        say('Đang quản lý chương của ' + titleOf(cb) + '.');
      }).catch(function () {
        /* Không revert: quay về bộ cũ sẽ GIẤU lỗi và người sửa tưởng đang ở bộ
           mình vừa chọn. Khung chương dựng thông báo + nút Thử lại. */
        say('Không tải được chương của “' + (titleOf(cb) || cb) + '” — bấm Thử lại trong khung.', 'bad');
        redraw();
      });
    },
    'focus-editor': function () {
      ensureEditingMode();
      var card = D.getElementById('editorCard'), ed = D.getElementById('editor');
      if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (ed) ed.focus();
    },
    'insert-image': function () {
      closeInsertMenu();
      ensureEditingMode();
      /* D.querySelector — $ không tồn tại ở scope admin-real (ReferenceError
         từng làm nút "đơ"; fail() chỉ hiện toast nên test khó bắt) */
      var img = D.querySelector('[data-role="chapter-image"]');
      if (img) img.click();
    },
    'insert-image-url': function () {
      closeInsertMenu();
      ensureEditingMode();
      var ed = D.getElementById('editor');
      if (!ed) { say('Bấm vào vùng nội dung trước khi chèn ảnh.', 'warn'); return; }
      restoreEditorSelection(ed);
      var url = '';
      try { url = window.prompt('Dán địa chỉ ảnh (http:// hoặc https://):', 'https://'); } catch (e) { return; }
      url = String(url == null ? '' : url).trim();
      if (!url) return;
      if (!/^https?:\/\/\S+$/i.test(url)) { say('Cần link ảnh bắt đầu bằng http:// hoặc https://.', 'bad'); return; }
      openImagePreviewModal(url);
    },
    'link-editor': function () {
      ensureEditingMode();
      var ed = D.getElementById('editor');
      if (!ed) { say('Bấm vào vùng nội dung trước khi chèn liên kết.', 'warn'); return; }
      restoreEditorSelection(ed);
      var url = '';
      try { url = window.prompt('Dán địa chỉ liên kết (http:// hoặc https://):', 'https://'); } catch (e) { return; }
      url = String(url == null ? '' : url).trim();
      if (!url) return;
      if (!/^https?:\/\/\S+$/i.test(url)) { say('Liên kết phải bắt đầu bằng http:// hoặc https://.', 'bad'); return; }
      if (!insertEditorLink(ed, url)) { say('Không chèn được liên kết — thử lại.', 'bad'); return; }
      markEditorDirtyAndAutosave();
      updateToolbarActiveState();
      say('Đã chèn liên kết · bấm Lưu chương để ghi KV.');
    },
    'unlink-editor': function () {
      ensureEditingMode();
      var ed = D.getElementById('editor');
      if (!ed) return;
      restoreEditorSelection(ed);
      var sel = D.getSelection && D.getSelection();
      var a = null;
      if (sel && sel.rangeCount) {
        var n = sel.getRangeAt(0).startContainer;
        while (n && n !== ed) { if (n.nodeType === 1 && n.tagName === 'A') { a = n; break; } n = n.parentNode; }
      }
      if (!a) { say('Con trỏ chưa ở trong liên kết nào.', 'warn'); return; }
      var parent = a.parentNode;
      while (a.firstChild) parent.insertBefore(a.firstChild, a);
      parent.removeChild(a);
      if (parent.normalize) try { parent.normalize(); } catch (e) {}
      markEditorDirtyAndAutosave();
      updateToolbarActiveState();
      say('Đã gỡ liên kết · bấm Lưu chương để ghi KV.');
    },
    'toggle-insert-menu': function () {
      var m = D.getElementById('insertMenu'), b = D.getElementById('insertMenuBtn');
      if (!m) return;
      m.hidden = !m.hidden;
      if (b) b.setAttribute('aria-expanded', m.hidden ? 'false' : 'true');
    },
    'find-toggle': function () {
      var bar = D.getElementById('findBar');
      if (!bar) return;
      bar.hidden = !bar.hidden;
      if (!bar.hidden) { var fi = D.getElementById('chapterFind'); if (fi && fi.focus) fi.focus(); }
    },
    'find-replace': function () { replaceInEditor(); },
    'chapter-dup': function () { realChapterDup(); },
    'drop-draft': function () { realDropDraft(); },
    'img-preview-ok': function () {
      var url = PENDING_IMG_URL;
      if (typeof window.closeModal === 'function') window.closeModal();
      if (!url) return;
      ensureEditingMode();
      var ed = D.getElementById('editor');
      if (!ed) { say('Không thấy vùng soạn.', 'bad'); return; }
      restoreEditorSelection(ed);
      if (!insertEditorImg(ed, url)) { say('Không chèn được ảnh — thử lại.', 'bad'); return; }
      PENDING_IMG_URL = '';
      markEditorDirtyAndAutosave();
      say('Đã chèn ảnh · bấm Lưu chương để ghi KV.');
    },
    'toggle-note': function (el) {
      var extra = D.getElementById('noteExtra');
      if (!extra) return;
      extra.hidden = !extra.hidden;
      if (el) {
        el.setAttribute('aria-expanded', extra.hidden ? 'false' : 'true');
        el.textContent = extra.hidden ? 'Thêm ▾' : 'Bớt ▴';
      }
    },
    'reset-demo': function () { reload(); },
    'toast-demo': function () { say('Dữ liệu thật · Cloudflare KV.'); },
    'confirm-demo': function () {
      M.openStrong('Xác nhận mạnh', 'Ví dụ design system: gõ tên bộ. Thao tác thật gõ cụm hoặc slug.', 'VÍ DỤ', function () { say('Đã xác nhận.'); }, 'Xác nhận');
    },
    'set-mode': function (el) { S.modes[S.route] = el.dataset.mode; redraw(); },
    'connect': function () { realConnect(); }
  };

  /* ---------------- 6 · override hàm gọi tên trong switch ---------------- */
  function realConnect() {
    var api = val('gate-api'), key = val('gate-key'), staticMode = checked('gate-static');
    M.clearErrors(['gate-api', 'gate-key']);
    if (!api) M.setErr('gate-api', 'Cần địa chỉ Worker.');
    else if (!/^https:\/\//i.test(api)) M.setErr('gate-api', 'Địa chỉ Worker phải dùng https://');
    if (!staticMode && !key) M.setErr('gate-key', 'Cần ADMIN_KEY để ghi dữ liệu thật.');
    if (S.errors['gate-api'] || S.errors['gate-key']) { M.focusFirst(['gate-api', 'gate-key']); say('Kiểm tra thông tin kết nối.', 'bad'); return; }
    delete S.models['gate-key'];
    if (staticMode) {
      CFG.key = ''; setConn('static');
      loadStatic().then(function () { say('Đã mở dữ liệu tĩnh, chỉ đọc.'); go('dashboard'); }).catch(fail);
      return;
    }
    CFG.base = norm(api); CFG.key = key;
    setConn('checking');
    apiCall('/api/health', { auth: false })
      .then(function (h) {
        /* Dùng LUÔN kết quả này cho ba card — đừng gọi lại lần nữa. */
        applyHealth(h);
        return apiCall('/api/whoami');
      })
      .then(function () {
        lsSet('cz_kv_api', CFG.base); ssSet('cz_kv_key', CFG.key);
        setConn('online');
        try { loadAuthCfg(); } catch (e) {}
        try { loadUidStatus(); } catch (e) {}
        return loadAll();
      })
      .then(function () { say('Đã nối Worker · dữ liệu thật từ Cloudflare KV.'); go('dashboard'); })
      .catch(function (e) { setConn(classify(e)); fail(e); });
  }

  window.__CZ_SANITIZE__ = realSanitizeEditorHtml;
  M.sanitizeEditorHtml = realSanitizeEditorHtml;
  window.sanitizeEditorHtml = realSanitizeEditorHtml;
  window.sanitizeEditorDom = function () {};
  window.insertSeparator = realInsertSeparator;
  window.editorHtml = function () {
    var curSlug = String(BOOK_SLUG || S.chapterBook || S.selectedBook || '');
    var el = D.getElementById('editor');
    if (!FORCE_EDITOR_SEED && el && el.getAttribute('data-book') === curSlug && Number(el.getAttribute('data-ch-idx')) === S.activeChapter) {
      return realSanitizeEditorHtml(el.innerHTML);
    }
    return S.editorSeed || '<p><br></p>';
  };
  var CH_STATUS_LABELS = { published: 'Xuất bản', scheduled: 'Hẹn giờ', hidden: 'Ẩn', draft: 'Nháp' };
  var CH_STATUS_HINTS = {
    published: 'Xuất bản — độc giả đọc được ngay sau khi lưu.',
    scheduled: 'Chương chỉ hiện khi tới mốc giờ đã đặt.',
    hidden: 'Chương nằm trong bộ nhưng độc giả không thấy.',
    draft: 'Nháp — chỉ admin thấy, độc giả CHƯA đọc được cho tới khi bấm Xuất bản.'
  };
  /* ---------------- Tab Chương · chọn bộ + tìm/lọc chương ---------------- */
  var CH_FILTERS = [
    ['all', 'Tất cả'], ['draft', 'Nháp'], ['published', 'Xuất bản'], ['scheduled', 'Hẹn giờ'], ['hidden', 'Ẩn']
  ];
  var PUB_LABEL = { draft: 'Nháp', pending_review: 'Chờ duyệt', approved: 'Đã duyệt', scheduled: 'Hẹn giờ', published: 'Xuất bản', rejected: 'Từ chối', archived: 'Lưu trữ' };
  /* Mở 1 bộ ở tab Chương. Dùng chung cho chip “mới cập nhật”, nút “Chương” ở
     Thư viện và nút Quản lý chương — một đường, một cách báo lỗi. */
  function openChapterBook(slug, nav) {
    if (!slug) return;
    snapshotLiveEditor();
    S.chapterBook = slug; S.selectedBook = slug; S.editorPreview = false;
    if (nav) go('chuong');
    var p = (S.conn === 'static' ? loadStaticBook(slug) : loadBook(slug));
    p.then(function (b) {
      if (!b) { say('Không tải được dữ liệu chương của bộ này — xem thông báo trong khung.', 'bad'); return; }
      say('Đang quản lý chương của “' + (titleOf(slug) || slug) + '”.');
      var card = D.getElementById(nav ? 'chapterListBody' : 'editorCard');
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () {
      say('Không tải được chương của “' + (titleOf(slug) || slug) + '” — bấm Thử lại trong khung.', 'bad');
    });
  }
  function chapterStatusKey(c) { return String((c && c.s) || 'published').toLowerCase(); }
  function chapterCounts() {
    var n = { all: (S.chapters || []).length, draft: 0, published: 0, scheduled: 0, hidden: 0 };
    (S.chapters || []).forEach(function (c) { var k = chapterStatusKey(c); n[k] = (n[k] || 0) + 1; });
    return n;
  }
  function chapterVisibleRows() {
    var q = String(S.chapterQuery || '').trim().toLowerCase().replace(/^#/, '');
    var f = String(S.chapterFilter || 'all').toLowerCase();
    var out = [];
    (S.chapters || []).forEach(function (c, i) {
      if (f !== 'all' && chapterStatusKey(c) !== f) return;
      if (q) {
        var hit = String((c && c.t) || '').toLowerCase().indexOf(q) >= 0 || String(i + 1) === q;
        if (!hit) return;
      }
      out.push({ c: c, i: i });
    });
    return out;
  }
  /* Bộ mới cập nhật trước — chuyển bộ bằng 1 cú bấm thay vì mở select 67 dòng. */
  function chapterRecentBooks(n) {
    var lib = (REG.lib || []).slice();
    lib.sort(function (a, b) {
      var d = String(b && b.updated || '').localeCompare(String(a && a.updated || ''));
      return d !== 0 ? d : String(a && a.title || '').localeCompare(String(b && b.title || ''));
    });
    return lib.slice(0, n || 6);
  }
  function chapterPickerHtml(curSlug) {
    var books = S.books || [];
    var inList = books.some(function (b) { return b.id === curSlug; });
    var opts = books.map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (b.id === curSlug ? ' selected' : '') + '>' + esc(b.t || b.id) + '</option>';
    }).join('');
    if (curSlug && !inList) opts = '<option value="' + esc(curSlug) + '" selected>' + esc(titleOf(curSlug) || curSlug) + '</option>' + opts;
    var recent = chapterRecentBooks(6).filter(function (m) { return m && m.slug; });
    var chips = recent.length
      ? '<div class="ch-recent" role="group" aria-label="Bộ mới cập nhật">' +
          '<span class="lb">Mới cập nhật:</span>' +
          recent.map(function (m) {
            var on = m.slug === curSlug;
            return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-act="chapter-pick-book" data-id="' + esc(m.slug) + '"' +
              (on ? ' aria-current="true"' : '') + ' data-tip="' + esc(m.title || m.slug) + '">' +
              esc(String(m.title || m.slug).slice(0, 26)) + '</button>';
          }).join('') +
        '</div>'
      : '';
    var q = chapterCounts();
    var books_ = S.books || [];
    var qDraft = books_.filter(function (b) { return String(b.pub || '') === 'draft'; }).length;
    var qPending = books_.filter(function (b) { return String(b.pub || '') === 'pending_review'; }).length;
    var qSched = books_.filter(function (b) { return String(b.pub || '') === 'scheduled'; }).length;
    var qWait = books_.filter(function (b) { return Number(b.pending) > 0; }).length;
    var queue = '<div class="ch-queue" aria-label="Hàng đợi xuất bản">' +
      '<span class="lb">Hàng đợi:</span>' +
      '<button type="button" class="chip ' + (qDraft ? 't-slate' : '') + '" data-act="lib-pub-filter" data-pub="draft" data-tip="Xem các bộ đang là nháp ở Thư viện">Nháp <b>' + qDraft + '</b></button>' +
      '<button type="button" class="chip ' + (qPending ? 't-warn' : '') + '" data-act="lib-pub-filter" data-pub="pending_review" data-tip="Xem các bộ chờ duyệt ở Thư viện">Chờ duyệt <b>' + qPending + '</b></button>' +
      '<button type="button" class="chip ' + (qSched ? 't-info' : '') + '" data-act="lib-pub-filter" data-pub="scheduled" data-tip="Xem các bộ hẹn giờ ở Thư viện">Hẹn giờ <b>' + qSched + '</b></button>' +
      '<span class="chip ' + (qWait ? 't-warn' : '') + '" data-tip="Số bộ còn chương nháp / hẹn giờ / ẩn chưa lên sóng">Chưa lên sóng <b>' + qWait + '</b></span>' +
      '</div>';
    return '<div class="card"><div class="card-hd"><h3>Chọn bộ để quản lý chương</h3>' +
      '<span class="right">' + books.length + ' bộ</span></div>' +
      '<div class="card-bd ch-picker">' +
        '<div class="row wrap" style="gap:8px">' +
          '<span class="sel" style="flex:1 1 260px"><select class="inp" data-role="chapter-book" aria-label="Chọn bộ cần quản lý chương">' + opts + '</select></span>' +
          '<button class="btn sm" data-act="manage-chapters">' + window.icon('list', 's') + 'Quản lý chương</button>' +
        '</div>' +
        chips + queue +
      '</div></div>';
  }
  function chapterLoadErrorHtml(load) {
    var name = titleOf(load.slug) || load.slug || 'bộ này';
    var denied = load.code === 403 || load.code === 401;
    if (load.missing) {
      return '<div class="card" id="chapterLoadError"><div class="card-hd"><h3>Bộ này chưa có dữ liệu chương</h3>' +
        '<span class="right">404 · ' + esc(load.slug) + '</span></div><div class="card-bd">' +
        '<div class="state" style="min-height:150px;border:0" role="status">' + window.icon('inbox') +
          '<h3>Chưa có tệp chương</h3>' +
          '<p>Registry có “' + esc(name) + '” nhưng KV chưa có nội dung bộ. Mở tab Sửa bộ để tạo bộ trống rồi quay lại viết chương đầu.</p>' +
          '<div class="row wrap" style="gap:8px;justify-content:center">' +
            '<button class="btn sm" data-act="retry-chapter">' + window.icon('refresh', 's') + 'Thử lại</button>' +
            '<button class="btn sm ghost" data-act="go" data-id="sua-bo">Mở Sửa bộ</button>' +
          '</div></div></div></div>';
    }
    return '<div class="card" id="chapterLoadError" role="alert"><div class="card-hd"><h3>Không tải được dữ liệu chương</h3>' +
      '<span class="right">' + esc(load.at || '') + '</span></div><div class="card-bd">' +
      '<div class="state bad" style="min-height:150px;border:0">' + window.icon('alert') +
        '<h3>' + (denied ? 'Worker từ chối quyền đọc (HTTP ' + load.code + ')' : 'Lỗi tải dữ liệu chương') + '</h3>' +
        '<p>' + (denied
          ? 'ADMIN_KEY sai hoặc Worker không cho đọc bộ này — mở Cài đặt điền lại khóa rồi bấm Thử lại. Chưa có gì bị ghi lên KV.'
          : '“' + esc(name) + '” · ' + esc(load.error || 'Không rõ lỗi') + '. Chưa có gì bị ghi lên KV — thử lại trước khi sửa.') + '</p>' +
        '<div class="row wrap" style="gap:8px;justify-content:center">' +
          '<button class="btn pri sm" data-act="retry-chapter">' + window.icon('refresh', 's') + 'Thử lại</button>' +
          '<button class="btn sm ghost" data-act="go" data-id="thu-vien">Về Thư viện</button>' +
          '<button class="btn sm ghost" data-act="go" data-id="cai-dat">Mở Cài đặt</button>' +
        '</div></div></div></div>';
  }
  /* Đếm từ theo chương — cached theo html: mỗi lần dựng danh sách chỉ đếm
     lại chương nào thật sự đổi nội dung (tránh parse cả bộ mỗi render). */
  var WORD_CACHE_HTML = [];
  var WORD_CACHE_N = [];
  function chapterWordCount(i, html) {
    if (WORD_CACHE_HTML[i] === html) return WORD_CACHE_N[i];
    var st = chapterPlainStats(html || '');
    WORD_CACHE_HTML[i] = html;
    WORD_CACHE_N[i] = st.words || 0;
    return WORD_CACHE_N[i];
  }
  function chapterRowHtml(c, i) {
    var isAct = i === S.activeChapter;
    var viTri = i === 0 ? -1 : i;
    var wc = chapterWordCount(i, c.html);
    return '<div class="list-item ch' + (isAct ? ' active' : '') + '" draggable="true" data-drag-idx="' + i + '" style="gap:6px">' +
      '<button class="btn ghost sm" style="flex:1;min-width:0;text-align:left;justify-content:flex-start;overflow:hidden" data-act="chapter-select" data-idx="' + i + '">' +
        '<span class="mono xs dim" style="flex:none">#' + (i + 1) + '</span>' +
        '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap' + (isAct ? ';color:var(--acc);font-weight:600' : '') + '">' + esc(c.t || ('Chương ' + (i + 1))) + '</span>' +
      '</button>' +
      '<span class="ch-meta">' +
        '<span class="xs dim" style="white-space:nowrap" title="Số từ ước tính">' + wc.toLocaleString('vi-VN') + ' từ</span>' +
        chapterRowBadge(c) +
      '</span>' +
      '<button class="btn icon ghost sm" data-act="chapter-move" data-dir="-1" data-idx="' + i + '"' + (viTri < 0 ? ' disabled' : '') + ' aria-label="Di chuyển lên">' + window.icon('arrowup', 's') + '</button>' +
      '<button class="btn icon ghost sm" data-act="chapter-move" data-dir="1" data-idx="' + i + '"' + (i === S.chapters.length - 1 ? ' disabled' : '') + ' aria-label="Di chuyển xuống">' + window.icon('arrowdown', 's') + '</button>' +
      '<button class="btn icon ghost sm" data-act="chapter-delete" data-idx="' + i + '" aria-label="Xóa chương">' + window.icon('trash', 's') + '</button>' +
    '</div>';
  }
  function chapterListBodyHtml() {
    if (!S.chapters.length) {
      return '<div class="state" style="min-height:110px;border:0"><p>Bộ này chưa có chương nào · bấm <b>+ Thêm</b> hoặc nhập tiêu đề và nội dung bên dưới rồi bấm <b>Lưu chương</b>.</p></div>';
    }
    var rows = chapterVisibleRows();
    if (!rows.length) {
      return '<div class="state" style="min-height:110px;border:0" role="status"><p>Không có chương nào khớp “' + esc(S.chapterQuery || '') + '”. ' +
        '<button class="btn ghost sm" data-act="chapter-filter" data-f="all">Xoá lọc</button></p></div>';
    }
    return rows.map(function (r) { return chapterRowHtml(r.c, r.i); }).join('');
  }
  function chapterListCountText() {
    var n = chapterCounts();
    var rows = chapterVisibleRows().length;
    var head = rows === S.chapters.length ? (S.chapters.length + ' chương') : (rows + '/' + S.chapters.length + ' chương');
    return head + (n.draft ? ' · ' + n.draft + ' nháp' : '');
  }
  function renderChapterListOnly() {
    var body = D.getElementById('chapterListBody');
    if (body) body.innerHTML = chapterListBodyHtml();
    var count = D.getElementById('chapterListCount');
    if (count) count.textContent = chapterListCountText();
    var tabs = D.querySelectorAll('[data-act="chapter-filter"]');
    Array.prototype.forEach.call(tabs, function (b) {
      var on = String(b.dataset.f || 'all') === String(S.chapterFilter || 'all');
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-pressed', 'true'); else b.setAttribute('aria-pressed', 'false');
    });
    updateSaveNoteDom();
  }

  window.__CZ_CHAPTER_VIEW__ = window.chapterEditorHTML = function () {
    /* Ưu tiên bộ ĐANG CHỌN ở tab Chương: khi tải lỗi, ô chọn vẫn phải chỉ đúng
       bộ người dùng vừa bấm (nếu lấy BOOK_SLUG trước, lỗi sẽ hiện dưới tên bộ cũ
       và nút “Thử lại” tải nhầm bộ). */
    var curSlug = String(S.chapterBook || BOOK_SLUG || S.selectedBook || (S.books[0] || {}).id || '');
    var curBookTitle = titleOf(curSlug) || 'Chưa chọn bộ';
    var active = S.chapters[S.activeChapter] || { t: '', s: 'draft', d: '', html: '' };
    var statusNow = String(S.chapterStatus || (active && active.s) || 'draft').toLowerCase();
    var curHtml = window.editorHtml();
    var curTitle = S.models['chapter-title'] != null ? S.models['chapter-title'] : (active.t || '');
    var draft = readChapterDraft(curSlug, S.activeChapter);
    var saveNoteHtml = S.conn === 'static'
      ? 'Chế độ đọc tĩnh · chỉ đọc'
      : DIRTY_CHAPTER
        ? ('● Chưa lưu KV' + (DRAFT_SAVED_AT ? ' · giữ nháp ' + esc(DRAFT_SAVED_AT) : ''))
        : S.savedAt
          ? (window.icon('check', 'xs') + ' Đã lưu KV lúc ' + esc(S.savedAt))
          : (draft && draft.savedAt ? ('● Có nháp cục bộ lúc ' + esc(draft.savedAt)) : (window.icon('check', 'xs') + ' Đã đồng bộ KV'));

    var counts = chapterCounts();
    var chFilter = String(S.chapterFilter || 'all');
    var filterBar = '<div class="ch-tools mb">' +
      '<div class="search">' + window.icon('search', 'xs') +
        '<input class="inp" type="search" id="chapterQuery" data-role="chapter-q" value="' + esc(S.chapterQuery || '') + '" placeholder="Tìm chương theo tên hoặc số…" autocomplete="off" aria-label="Tìm chương">' +
      '</div>' +
      '<div class="tabs" role="group" aria-label="Lọc chương theo trạng thái">' +
        CH_FILTERS.map(function (f) {
          var on = f[0] === chFilter;
          return '<button class="tab' + (on ? ' on' : '') + '" type="button" data-act="chapter-filter" data-f="' + f[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
            f[1] + (counts[f[0]] ? ' <span class="mono xs dim">' + counts[f[0]] + '</span>' : '') + '</button>';
        }).join('') +
      '</div>' +
      '</div>';

    var left = '<div class="card"><div class="card-hd"><h3>Danh sách chương · ' + esc(curBookTitle) + '</h3>' +
      '<span class="right" id="chapterListCount">' + esc(chapterListCountText()) + '</span>' +
      '<button class="btn sm" data-act="chapter-add">' + window.icon('plus', 's') + 'Thêm</button></div>' +
      '<div class="card-bd" style="padding:12px 12px 0">' + filterBar + '</div>' +
      '<div class="card-bd tight ch-list-scroll" id="chapterListBody" style="padding:6px 10px" tabindex="0" role="region" aria-label="Danh sách chương">' + chapterListBodyHtml() + '</div></div>';

    var tools = [
      ['bold', 'bold', 'In đậm (Ctrl+B)'],
      ['italic', 'italic', 'In nghiêng (Ctrl+I)'],
      ['underline', 'underline', 'Gạch chân (Ctrl+U)'],
      '|',
      ['quote', 'quote', 'Trích dẫn'],
      ['alignLeft', 'align-left', 'Căn trái'],
      ['alignCenter', 'align-center', 'Căn giữa'],
      '|',
      ['undo', 'undo', 'Hoàn tác (Ctrl+Z)'],
      ['redo', 'redo', 'Làm lại (Ctrl+Y)']
    ];
    /* data-keep-sel: chặn mousedown lấy focus khỏi #editor (mockup cũ đã làm
       vậy với [data-keep-sel]) — giữ nguyên vùng chọn/caret tiếng Việt (IME)
       cho các nút định dạng & chèn, nếu không execCommand('insertHTML') rơi
       vào vùng chọn đã mất ⇒ chèn “Ngăn cách” không ăn hoặc chèn sai chỗ. */
    var toolbarHtml = '<div class="ed-toolbar mb" data-keep-sel role="toolbar" aria-label="Định dạng nội dung chương">' +
      tools.map(function (t) {
        if (t === '|') return '<span class="ed-sep" aria-hidden="true"></span>';
        return '<button class="btn icon sm" type="button" data-act="format" data-cmd="' + t[1] + '" data-tip="' + esc(t[2]) + '" aria-label="' + esc(t[2]) + '">' + window.icon(t[0], 's') + '</button>';
      }).join('') +
      '<button class="btn icon sm" type="button" data-act="link-editor" data-tip="Chèn liên kết vào chữ đang chọn" aria-label="Chèn liên kết">' + window.icon('link', 's') + '</button>' +
      '<button class="btn icon sm" type="button" data-act="unlink-editor" data-tip="Gỡ liên kết (khi con trỏ đang ở trong link)" aria-label="Gỡ liên kết" disabled>' + window.icon('x', 's') + '</button>' +
      '<span class="ed-menu-wrap">' +
        '<button class="btn sm" type="button" id="insertMenuBtn" data-act="toggle-insert-menu" aria-haspopup="true" aria-expanded="false">' + window.icon('plus', 's') + 'Chèn ▾</button>' +
        '<div class="ed-menu" id="insertMenu" hidden role="menu">' +
          '<button class="btn sm" type="button" role="menuitem" data-act="insert-image">' + window.icon('image', 's') + 'Ảnh từ máy</button>' +
          '<button class="btn sm" type="button" role="menuitem" data-act="insert-image-url">' + window.icon('external', 's') + 'Ảnh từ link</button>' +
        '</div>' +
      '</span>' +
      '<button class="btn sm" type="button" data-act="insert-separator" data-tip="Chèn dấu ngăn cách cảnh (─── ✦ ───)" aria-label="Chèn dấu ngăn cách nội dung">' + window.icon('separator', 's') + 'Ngăn cách</button>' +
      '<button class="btn sm" type="button" data-act="insert-chat" data-tip="Chèn hộp thoại chat (nhắn tin)" aria-label="Chèn hộp thoại chat">' + window.icon('chat', 's') + 'Hộp thoại</button>' +
      '<span class="grow"></span>' +
      '<button class="btn icon sm" type="button" data-act="find-toggle" data-tip="Tìm / thay thế trong bài" aria-label="Mở ô tìm trong bài">' + window.icon('search', 's') + '</button>' +
      '<span id="findBar" hidden style="display:inline-flex;gap:5px;align-items:center;flex-wrap:wrap">' +
        '<input class="inp" id="chapterFind" data-role="chapter-find" placeholder="Tìm trong bài…" aria-label="Tìm trong nội dung chương" style="max-width:150px" autocomplete="off">' +
        '<input class="inp" id="chapterReplace" data-role="chapter-replace" placeholder="Thay bằng…" aria-label="Chữ thay thế" style="max-width:130px" autocomplete="off">' +
        '<button class="btn sm" type="button" data-act="find-replace">Thay</button>' +
        '<span class="xs dim" id="chapterFindCount" aria-live="polite"></span>' +
      '</span>' +
      '<button class="btn sm" type="button" data-act="toggle-preview">' + window.icon('eye', 's') + (S.editorPreview ? 'Đóng xem trước' : 'Xem trước độc giả') + '</button>' +
      '</div>';

    var schedExtra = S.chapterStatus === 'scheduled'
      ? '<div class="field mb"><label for="chapterAt">Chương lên sóng lúc</label>' +
          '<div class="row wrap" style="gap:8px"><input class="inp" id="chapterAt" data-role="chapter-at" type="datetime-local" style="max-width:260px" value="' + esc(S.chapterAt || defaultScheduleLocalInput()) + '">' +
          '<button class="btn ghost sm" type="button" data-act="sched-plus" data-hours="1">+1 giờ</button>' +
          '<button class="btn ghost sm" type="button" data-act="sched-plus" data-hours="24">+1 ngày</button>' +
          '<button class="btn ghost sm" type="button" data-act="sched-plus" data-hours="168">+1 tuần</button></div>' +
          '<span class="hint">Độc giả chỉ thấy chương khi tới mốc giờ đã đặt.</span></div>'
      : '';

    var imports = [
      ['single', 'Import .txt/.html', '.txt,.html,.htm'],
      ['multi', 'Nhập nhiều chương .txt/.docx', '.txt,.docx']
    ];

    var editor = '<div class="card" id="editorCard"><div class="card-hd"><h3>Trình soạn chương</h3>' +
      '<span class="right" id="saveNote" aria-live="polite">' + saveNoteHtml + '</span></div><div class="card-bd">' +
      '<div class="field mb"><label for="chapterTitle">Tên chương</label>' +
        '<div class="row title-case"><input class="inp" id="chapterTitle" data-role="chapter-title" value="' + esc(curTitle) + '" placeholder="Chương 1: Tiêu đề chương…" autocomplete="off">' +
          '<span class="sel"><select class="inp" data-role="case-mode" aria-label="Đổi kiểu chữ tên chương">' +
          '<option value="">Đổi kiểu chữ tên…</option><option value="upper">CHỮ HOA</option><option value="lower">chữ thường</option>' +
          '<option value="title">Chữ Hoa Mỗi Từ</option><option value="sentence">Định dạng câu</option></select></span></div>' +
        '<span class="hint">Chỉ đổi kiểu chữ tên chương, không chạm nội dung truyện.</span></div>' +
      '<div class="grid2 mb" style="gap:10px">' +
        '<div class="field"><label for="chapterStatus">Trạng thái chương</label>' +
          '<span class="sel"><select class="inp" id="chapterStatus" data-role="chapter-status">' +
          Object.keys(CH_STATUS_LABELS).map(function (k) { return '<option value="' + k + '"' + (k === statusNow ? ' selected' : '') + '>' + esc(CH_STATUS_LABELS[k]) + '</option>'; }).join('') +
          '</select></span>' +
          '<span class="hint" id="chapterStatusHint">' + esc(CH_STATUS_HINTS[statusNow] || CH_STATUS_HINTS.draft) + '</span></div>' +
        '<div class="field"><span class="lb">Số liệu chương</span><span class="sm mut" id="chapterStats">' + esc(formatChapterStats(curHtml)) + '</span></div>' +
      '</div>' +
      schedExtra +
      toolbarHtml +
      '<div id="editor" class="inp" data-role="editor" data-book="' + esc(curSlug) + '" data-ch-idx="' + (S.activeChapter || 0) + '" data-placeholder="Nhập hoặc dán nội dung chương tại đây…" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Nội dung chương"' + (S.editorPreview ? ' hidden' : '') + '>' + curHtml + '</div>' +
      (S.editorPreview ? renderPreviewCardHtml(curSlug, S.activeChapter || 0, curTitle, curHtml) : '') +
      '<div class="row wrap mt" style="gap:8px"><span class="lb">Nhập tệp:</span>' + imports.map(function (im) {
        return '<label class="btn sm">' + esc(im[1]) + '<input type="file" class="sr-only" accept="' + esc(im[2]) + '" data-role="import-file" data-kind="' + im[0] + '" aria-label="Nhập ' + esc(im[1]) + '"></label>';
      }).join('') + '<label class="btn sm">' + window.icon('image', 's') + 'Ảnh vào chương<input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp,image/*" data-role="chapter-image" aria-label="Tải ảnh vào chương"></label></div>' +
      '<div class="row wrap mt" style="gap:8px"><span class="grow"></span>' +
        '<button class="btn sm" type="button" data-act="restore-draft">' + (draft ? 'Khôi phục nháp cục bộ' : 'Nạp lại từ KV') + '</button>' +
        (draft ? '<button class="btn sm" type="button" data-act="drop-draft" data-tip="Xoá bản nháp cục bộ (KV giữ nguyên)">Bỏ nháp</button>' : '') +
        '<button class="btn pri sm" type="button" data-act="save-chapter">' + window.icon('save', 's') + 'Lưu chương</button>' +
        (statusNow === 'published' ? '' : '<button class="btn sm" type="button" data-act="publish-chapter" data-tip="Lưu và cho độc giả đọc ngay (Ctrl/Cmd+Enter)">' + window.icon('upload', 's') + 'Xuất bản ngay</button>') +
        '<button class="btn sm" type="button" data-act="chapter-dup" data-tip="Tạo bản sao NHÁP ngay sau chương này">' + window.icon('copy', 's') + 'Nhân bản</button>' +
        '<button class="btn danger sm" type="button" data-act="chapter-delete" data-idx="' + (S.activeChapter || 0) + '"' + (S.chapters.length ? '' : ' disabled') + '>' + window.icon('trash', 's') + 'Xoá chương</button></div>' +
      '<div class="state-note mt">' + window.icon('info', 's') + ' Nháp chưa hiện với độc giả · Ctrl/Cmd+S lưu · Ctrl/Cmd+Enter xuất bản · Ctrl/Cmd+Alt+N thêm chương · Alt+↑/↓ đổi thứ tự ' +
        '<button class="btn ghost sm" type="button" data-act="toggle-note" id="noteToggle" aria-expanded="false" style="height:20px;padding:0 6px;font-size:11px">Thêm ▾</button>' +
        '<span id="noteExtra" hidden> · Enter ở ô Tên chương = vào soạn · Dán từ Word/Google Docs giữ nguyên định dạng · Kéo-thả hàng trong danh sách để đổi thứ tự · Bỏ nháp = quên bản nháp cục bộ (KV giữ nguyên)</span></div>' +
      '</div></div>';

    var load = (CHAPTER_LOAD && CHAPTER_LOAD.slug === curSlug && CHAPTER_LOAD.status === 'error') ? CHAPTER_LOAD : null;
    return chapterPickerHtml(curSlug) + (load
      ? '<div class="mt">' + chapterLoadErrorHtml(load) + '</div>'
      : '<div class="mt">' + left + '</div><div class="mt">' + editor + '</div>');
  };

  window.connect = realConnect;
  window.submitNew = realSubmitNew;
  window.saveEdit = realSaveEdit;
  /* xuất để bài kiểm gọi trực tiếp (không có UI nào chạm tới hàm này) */
  window.mergeNewerUpdated = mergeNewerUpdated;
  window.setLock = realSetLock;
  window.saveLockHint = realSaveLockHint;
  window.lockFail = realLockFail;
  window.saveHomepage = realSaveHomepage;
  window.bloggerImport = realBloggerImport;
  window.exportBooks = realExport;
  window.resetDemo = function () { reload(); };
  window.selectBook = function (id) {
    snapshotLiveEditor();
    S.selectedBook = id; S.chapterBook = id; window.initEditModels(M.getBook(id));
    say('Đã chọn ' + (M.getBook(id).t || id) + ' · dữ liệu KV.', 'info');
    if (CFG.base) {
      (S.conn === 'static' ? loadStaticBook(id) : loadBook(id))
        .then(function (b) {
          if (!b) say('Không tải được dữ liệu chương của bộ này — xem thông báo trong khung.', 'bad');
        })
        .catch(function () {
          say('Không tải được chương của “' + (titleOf(id) || id) + '” — bấm Thử lại trong khung.', 'bad');
        });
    }
  };
  window.initEditModels = function (b) {
    if (!b) return;                       /* không có bộ đang chọn — đừng ném TypeError */
    var meta = findMeta(b.id) || {};
    S.models['eb-t'] = b.t; S.models['eb-slug'] = b.slug || b.id;
    S.models['eb-a'] = b.a; S.models['eb-c'] = b.c;
    S.models['eb-st'] = b.st; S.models['eb-pub'] = b.pub;
    S.models['eb-year'] = meta.year || '';
    S.models['eb-genre'] = Array.isArray(meta.genre) ? meta.genre.join(', ') : (meta.genre || '');
    S.models['eb-vis'] = b.vis || 'public'; S.models['eb-18'] = !!b.adult;
    S.models['eb-sum'] = meta.synFull || meta.syn || b.syn || '';
    S.models['eb-cover'] = meta.thumb || b.thumb || '';
    S.models['eb-pass'] = ''; S.models['eb-pass2'] = '';
    S.models['eb-hint'] = bookHint(b.slug || b.id);
    S.couples.eb = String(b.c || '').split(/,\s*/).filter(Boolean);
    if (!S.couples.eb.length) S.couples.eb = [''];
  };
  if (typeof window.shortcutSave === 'function') window.shortcutSave = function () {
    if (S.route === 'chuong') realSaveChapter();
    else if (S.route === 'sua-bo') realSaveEdit();
    else if (S.route === 'them-bo') realSubmitNew();
    else say('Không có gì để lưu ở màn này.', 'info');
  };
  if (typeof window.shortcutNewChapter === 'function') window.shortcutNewChapter = function () {
    if (S.route === 'chuong' || S.route === 'sua-bo') {
      if (S.route !== 'chuong') go('chuong');
      realChapterAdd();
    } else say('Vào tab Chương để thêm chương.', 'info');
  };

  /* ---------------- 7 · nhãn giao diện: THẬT thay vì MẪU ---------------- */
  var origToast = M.toast;
  window.toast = function (msg, kind) {
    msg = String(msg || '')
      .replace(/\s*\(mô phỏng\)/g, '').replace(/mô phỏng/g, '')
      .replace(/DỮ LIỆU MẪU/g, 'DỮ LIỆU THẬT')
      .replace(/\s*·\s*MẪU/g, ' · KV').replace(/\s+MẪU/g, ' KV')
      .replace(/\s*\(mẫu\)/g, ' (KV)');
    return origToast(msg, kind);
  };
  window.sampleNote = function () {
    var host = CFG.base ? CFG.base.replace(/^https?:\/\//, '') : 'chưa nối Worker';
    return '<p class="sample-note">DỮ LIỆU THẬT · CLOUDFLARE KV · ' + esc(host) + '</p>';
  };
  var origCover = M.cover;
  window.cover = function (b, cls) {
    var u = b && String(b.thumb || '').trim();
    if (u && /^https?:\/\//i.test(u))
      return '<img class="cover ' + (cls || '') + '" src="' + esc(u) + '" alt="Bìa ' + esc(b.t || '') +
        '" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-cover="1" data-fb-text="' +
        esc(String(b.t || '').slice(0, 3)) + '">';
    return origCover(b, cls);
  };
  var st = D.createElement('style');
  st.textContent = 'img.cover{object-fit:cover;display:block;padding:0}';
  D.head.appendChild(st);

  var origRender = M.render;
  /* Tab vừa dựng cuối cùng — để window.render() biết có đang RỜI tab Chương
     hay không: rời tab lúc đang gõ dở thì #editor sắp bị phá đi và autosave
     550ms sẽ bắn SAU khi nó biến mất (tự bỏ qua) ⇒ mất nguyên đoạn vừa gõ,
     nên phải snapshot NGAY trước khi dựng lại. Render trong CHÍNH tab (nhập
     file, khôi phục nháp…) phải giữ nguyên seed — không được snapshot. */
  var LAST_RENDER_ROUTE = '';
  /* đồng hồ trên thanh quản trị = giờ VIỆT NAM (chủ trang người Việt), không
     phải giờ của máy đang mở admin */
  var CLOCK = (function () {
    function z(n) { return ('0' + n).slice(-2); }
    var d = vnDate();
    return z(d.getUTCDate()) + '/' + z(d.getUTCMonth() + 1) + ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes());
  })();
  window.render = function () {
    if (DIRTY_CHAPTER && LAST_RENDER_ROUTE === 'chuong' && S.route !== 'chuong') { try { snapshotLiveEditor(); } catch (e) {} }
    S.kvWrites = WRITES; S.kvReads = READS;
    origRender();
    try { tagChatBlocksInEditor(); } catch (e) {}
    LAST_RENDER_ROUTE = S.route;
    FORCE_EDITOR_SEED = false;
    try {
      var clock = D.getElementById('czClock');
      if (clock) clock.textContent = 'LÚC ' + CLOCK;
      S.demoOpen = false;
      var panel = D.getElementById('demo');
      if (panel) { panel.hidden = true; if (panel.innerHTML) panel.innerHTML = ''; }
      var inDocs = !!D.getElementById('docsTitle');
      ['view', 'login', 'topbar', 'sidebar', 'quotaBanner',
       inDocs ? null : 'modalRoot', 'toasts']
        .forEach(function (id) { if (id) scrub(D.getElementById(id)); });
      if (S.route === 'chuong') {
        var actRow = D.querySelector('.ch-list-scroll .list-item.ch.active');
        if (actRow && actRow.scrollIntoView) actRow.scrollIntoView({ block: 'nearest' });
      }
    } catch (e) {}
  };
  WRAPPED = true;
  function scrub(root) {
    if (!root || !window.NodeFilter) return;
    var tw = D.createTreeWalker(root, window.NodeFilter.SHOW_TEXT, null, false), n;
    while ((n = tw.nextNode())) {
      var t = n.nodeValue;
      if (!/MẪU|mô phỏng|\(mẫu\)/i.test(t)) continue;
      n.nodeValue = t
        .replace(/DỮ LIỆU MẪU/g, 'DỮ LIỆU THẬT')
        .replace(/\s*·\s*MẪU/g, '')
        .replace(/\s*\(mô phỏng\)/g, '')
        .replace(/mô phỏng/g, 'thật')
        .replace(/\s*\(mẫu\)/g, '')
        .replace(/\bMẪU\b/g, 'THẬT');
    }
  }

  /* ---------------- 5b · upload, import, restore ---------------- */
  function readAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(new Error('Không đọc được file.')); };
      fr.readAsDataURL(file);
    });
  }
  function readAsText(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(new Error('Không đọc được file.')); };
      fr.readAsText(file);
    });
  }
  function readAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('Không đọc được file nhị phân.')); };
      fr.readAsArrayBuffer(file);
    });
  }
  function prepareImagePayload(file, maxDim) {
    return readAsDataURL(file).then(function (dataUrl) {
      var fallbackType = (file && file.type && /^image\/(jpeg|png|webp)$/i.test(file.type)) ? file.type : 'image/png';
      if (typeof Image === 'undefined' || !file || file.size < 180 * 1024) {
        return { data: dataUrl, type: fallbackType, id: '' };
      }
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width || 0, h = img.naturalHeight || img.height || 0;
            if (!w || !h) { resolve({ data: dataUrl, type: fallbackType, id: '' }); return; }
            var lim = maxDim || 1400;
            if (w > lim || h > lim) {
              var sc = lim / Math.max(w, h);
              w = Math.max(1, Math.round(w * sc));
              h = Math.max(1, Math.round(h * sc));
            }
            var cv = D.createElement('canvas');
            cv.width = w; cv.height = h;
            var ctx = cv.getContext && cv.getContext('2d');
            if (!ctx) { resolve({ data: dataUrl, type: fallbackType, id: '' }); return; }
            ctx.drawImage(img, 0, 0, w, h);
            var webp = cv.toDataURL('image/webp', 0.85);
            if (webp && webp.indexOf('data:image/webp') === 0 && webp.length < dataUrl.length) {
              resolve({ data: webp, type: 'image/webp', id: '' });
            } else {
              resolve({ data: dataUrl, type: fallbackType, id: '' });
            }
          } catch (e) {
            resolve({ data: dataUrl, type: fallbackType, id: '' });
          }
        };
        img.onerror = function () { resolve({ data: dataUrl, type: fallbackType, id: '' }); };
        img.src = dataUrl;
      });
    });
  }
  function realRestoreFile(el) {
    if (!ensureOnline() || !(el.files && el.files.length)) return;
    var file = el.files[0]; el.value = '';
    readAsText(file).then(function (raw) {
      var payload = JSON.parse(raw);
      var reg = payload.registry || (payload.lib ? payload : null);
      if (!reg || !Array.isArray(reg.lib)) throw new Error('File backup không có registry.lib hợp lệ.');
      M.openStrong('Khôi phục từ JSON', 'Ghi đè registry và toàn bộ book lên KV · không hoàn tác.', 'KHÔI PHỤC', function () {
        writeRegistry(reg, true).then(function () {
          say('Đã khôi phục registry lên KV (' + reg.lib.length + ' bộ).');
          return reload();
        }).catch(fail);
      }, 'Khôi phục');
    }).catch(fail);
  }
  function parseSingleImportFile(file) {
    if (/\.docx$/i.test(file.name || '')) {
      return readAsArrayBuffer(file).then(convertDocxBuffer).then(function (d) {
        var parts = splitDocxHtmlIntoChapters(d.html);
        if (!parts.length) return { t: '', html: htmlForEditor(d.html) };
        if (parts.length === 1) return { t: parts[0].t, html: htmlForEditor(parts[0].html) };
        return {
          t: parts[0].t,
          html: htmlForEditor(parts.map(function (p) { return (p.t ? '<h2>' + esc(p.t) + '</h2>' : '') + p.html; }).join(''))
        };
      });
    }
    return readAsText(file).then(function (raw) {
      if (/\.html?$/i.test(file.name || '') || /<(p|div|br|h[1-6]|blockquote|img|strong|em|b|i)\b/i.test(raw)) {
        var bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
        var inner = bodyMatch ? bodyMatch[1] : raw;
        return { t: '', html: htmlForEditor(inner) };
      }
      var lines = String(raw || '').replace(/\r\n?/g, '\n').split('\n');
      var firstNonEmpty = '';
      var startIdx = 0;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].trim()) { firstNonEmpty = lines[i].trim(); startIdx = i; break; }
      }
      if (firstNonEmpty && isChapHeadingLine(firstNonEmpty)) {
        return { t: firstNonEmpty.replace(/^#{1,3}\s*/, ''), html: htmlForEditor(textToHtml(lines.slice(startIdx + 1).join('\n'))) };
      }
      return { t: '', html: htmlForEditor(textToHtml(raw)) };
    });
  }
  function parseMultiImportFile(file) {
    if (!/\.(txt|docx)$/i.test(file.name || '')) {
      return Promise.reject(new Error('Chỉ hỗ trợ tệp .txt hoặc .docx cho nhập nhiều chương.'));
    }
    if (file.size > 20 * 1024 * 1024) {
      return Promise.reject(new Error('Tệp quá lớn (tối đa 20 MB). Hãy chia nhỏ tệp.'));
    }
    if (/\.docx$/i.test(file.name || '')) {
      return readAsArrayBuffer(file).then(convertDocxBuffer).then(function (res) {
        var parts = splitDocxHtmlIntoChapters(res.html);
        return { file: file.name, bytes: file.size, parts: parts, imagesSkipped: res.imagesSkipped || 0 };
      });
    }
    return readAsText(file).then(function (txt) {
      var parts = splitTxtIntoChapters(txt);
      return { file: file.name, bytes: file.size, parts: parts, imagesSkipped: 0 };
    });
  }
  function openMultiImportModal(info, slug) {
    PENDING_IMPORT = { slug: slug, parts: info.parts, file: info.file };
    var kbLabel = info.bytes >= 1048576
      ? (info.bytes / 1048576).toFixed(2) + ' MB'
      : Math.max(1, Math.round(info.bytes / 1024)) + ' KB';
    var previewList = info.parts.slice(0, 12).map(function (p, i) {
      return '<li style="padding:3px 0;border-bottom:1px solid var(--bd)"><span class="mono xs dim">#' + (i + 1) + '</span> ' + esc(p.t) + '</li>';
    }).join('');
    var more = info.parts.length > 12 ? '<p class="xs dim mt">… và ' + (info.parts.length - 12) + ' chương nữa.</p>' : '';
    var imgWarn = info.imagesSkipped ? '<p class="xs mut mt">Đã bỏ qua ' + info.imagesSkipped + ' ảnh nhúng trong Word để tránh lưu base64 nặng.</p>' : '';
    var html = '<div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="importModalTitle">' +
      '<div class="modal-hd">' + window.icon('upload', 's') + '<h3 id="importModalTitle">Xem trước nhập nhiều chương</h3>' +
        '<button class="btn icon ghost sm" data-act="close-modal" aria-label="Đóng">' + window.icon('x', 's') + '</button></div>' +
      '<div class="modal-bd">' +
        '<p class="sm">Phát hiện <b>' + info.parts.length + ' chương</b> từ tệp <b>' + esc(info.file) + '</b> (' + esc(kbLabel) + ') cho bộ <b>' + esc(titleOf(slug)) + '</b>.</p>' +
        imgWarn +
        '<ul style="max-height:200px;overflow-y:auto;margin:10px 0;padding:0;list-style:none">' + previewList + '</ul>' +
        more +
        '<div class="field mt"><label for="importModeSel">Cách ghi vào bộ</label>' +
          '<span class="sel"><select class="inp" id="importModeSel">' +
            '<option value="append">Nối thêm vào cuối bộ (' + S.chapters.length + ' + ' + info.parts.length + ' chương)</option>' +
            '<option value="replace">Thay thế toàn bộ chương hiện có (' + info.parts.length + ' chương)</option>' +
          '</select></span></div>' +
      '</div>' +
      '<div class="modal-ft">' +
        '<button class="btn sm" data-act="close-modal">Huỷ</button>' +
        '<button class="btn pri sm" data-act="import-confirm">Xác nhận ghi lên KV</button>' +
      '</div></div>';
    openCustomModal(html, '#importModeSel');
  }
  function confirmMultiImport() {
    if (!PENDING_IMPORT || !ensureOnline()) return;
    if (chPutBusy()) return;   /* PUT khác đang bay — giữ modal, bấm lại khi rảnh */
    var job = PENDING_IMPORT;
    var modeEl = D.getElementById('importModeSel');
    var mode = modeEl ? modeEl.value : 'append';
    PENDING_IMPORT = null;
    if (typeof window.closeModal === 'function') window.closeModal();
    var slug = job.slug;
    /* Nhập từ tệp = nội dung thô vừa đọc vào, chưa ai đọc lại ⇒ NHÁP. Xuất
       bản từng chương (hoặc cả bộ) sau khi đã soát. */
    var incoming = job.parts.map(function (p) {
      return { t: p.t, html: htmlForStorage(p.html), status: 'draft' };
    });
    var ensureBook = (BOOK_SLUG === slug && BOOK && Array.isArray(BOOK.chapters))
      ? Promise.resolve(BOOK)
      : apiCall('/api/book/' + encodeURIComponent(slug)).catch(function () { return { slug: slug, title: titleOf(slug), chapters: [] }; });
    setChapterPutLock(true);
    ensureBook.then(function (baseBook) {
      var nextBook = clone(baseBook || {});
      nextBook.slug = slug;
      nextBook.title = nextBook.title || titleOf(slug);
      var existing = Array.isArray(nextBook.chapters) ? nextBook.chapters : [];
      nextBook.chapters = mode === 'replace' ? incoming : existing.concat(incoming);
      return apiCall('/api/book/' + encodeURIComponent(slug), { method: 'PUT', body: nextBook, timeout: 120000 })
        .then(function () {
          WRITES += 1; setQuota();
          /* Nhập thay thế xóa danh sách cũ ⇒ nháp theo index cũ vô nghĩa
             (nạp lại lấy nhầm chương) — dọn hết, nội dung PUT lên KV đã chính thức */
          if (mode === 'replace') { clearChapterDrafts(slug); DIRTY_CHAPTER = false; DRAFT_SAVED_AT = ''; }
          applyBook(slug, nextBook);
          S.activeChapter = mode === 'replace' ? 0 : Math.max(0, nextBook.chapters.length - incoming.length);
          syncChaptersToState();
          /* Nhập xong phải THẤY ngay chương vừa nhập — bỏ lọc/tìm đang giữ */
          S.chapterFilter = 'all';
          S.chapterQuery = '';
          say('Đã nhập ' + incoming.length + ' chương từ "' + job.file + '" vào dạng NHÁP · độc giả chưa thấy. Soát xong rồi xuất bản.', 'info');
          redraw();
        });
    }).catch(fail).then(function () { setChapterPutLock(false); });
  }
  function realImportFile(el) {
    if (!(el.files && el.files.length)) return;
    var file = el.files[0];
    var kind = el.dataset.kind;
    var slug = BOOK_SLUG;
    el.value = '';
    if (!slug) { say('Chưa nạp dữ liệu chương — chọn bộ rồi bấm Quản lý chương.', 'bad'); return; }
    if (kind === 'multi') {
      if (!ensureOnline()) return;
      say('Đang đọc và tách chương từ "' + file.name + '"…', 'info');
      parseMultiImportFile(file).then(function (info) {
        if (!info.parts.length) throw new Error('Không tìm thấy nội dung chương hợp lệ trong tệp này.');
        openMultiImportModal(info, slug);
      }).catch(fail);
      return;
    }
    parseSingleImportFile(file).then(function (parsed) {
      S.editorPreview = false;
      S.editorSeed = parsed.html || '<p><br></p>';
      FORCE_EDITOR_SEED = true;
      var cur = S.chapters[S.activeChapter];
      if (parsed.t && cur) {
        cur.t = parsed.t;
        delete S.models['chapter-title'];
      }
      DIRTY_CHAPTER = true;
      redraw();
      snapshotLiveEditor();
      updateSaveNoteDom();
      say('Đã nạp "' + file.name + '" vào trình soạn · bấm Lưu chương để ghi KV.');
    }).catch(fail);
  }
  function realInsertImageFile(file) {
    if (!file || !ensureOnline()) return Promise.resolve();
    ensureEditingMode();
    var ed = D.getElementById('editor');
    if (ed) saveEditorSelection();
    say('Đang tối ưu và tải ảnh lên Worker…', 'info');
    return prepareImagePayload(file, 1400).then(function (img) {
      return apiCall('/api/img', { method: 'POST', body: { type: img.type, data: img.data, kind: 'chapter', id: img.id || '' }, timeout: 30000 });
    }).then(function (r) {
      var rawSrc = (r && (r.url || (r.id ? '/api/img/' + r.id : ''))) || '';
      if (!rawSrc) throw new Error('Worker không trả URL ảnh.');
      var editorSrc = rewriteImgForEditor('src="' + rawSrc + '"').slice(5, -1);
      var altText = String(file.name || '').replace(/\.[^.]+$/, '');
      var snippet = '<p><img class="story-inline-image" src="' + esc(editorSrc) + '" alt="' + esc(altText) + '"></p><p><br></p>';
      var liveEd = D.getElementById('editor');
      if (liveEd) {
        insertHtmlAtEditorCursor(liveEd, snippet);
        markEditorDirtyAndAutosave();
      } else {
        S.editorSeed = htmlForEditor((S.editorSeed || '') + snippet);
        FORCE_EDITOR_SEED = true;
        DIRTY_CHAPTER = true;
        redraw();
      }
      say('Đã tải ảnh lên Worker và chèn tại vị trí con trỏ.');
    }).catch(fail);
  }
  function realInsertImage(el) {
    if (!(el.files && el.files.length)) return;
    var file = el.files[0]; el.value = '';
    realInsertImageFile(file);
  }
  function realCoverUpload(el) {
    if (!ensureOnline() || !(el.files && el.files.length)) return;
    var file = el.files[0]; el.value = '';
    prepareImagePayload(file, 1200).then(function (img) {
      return apiCall('/api/img', { method: 'POST', body: { type: img.type, data: img.data, kind: 'cover' }, timeout: 30000 });
    }).then(function (r) {
      var src = r.url || ('/api/img/' + r.id);
      if (/^\/api\/img\//i.test(src) && CFG.base) src = CFG.base + src;
      if (el.dataset.target === 'nb-cover-preview') {
        S.models['nb-cover'] = src;
        var pv = D.getElementById('nb-cover-preview');
        if (pv) pv.innerHTML = '<img class="cover lg" src="' + esc(src) + '" alt="Ảnh bìa xem trước">';
        var nu = D.getElementById('nb-cover'); if (nu) nu.value = src;
        say('Đã tải ảnh — sẽ ghi cùng lúc tạo bộ.');
        return;
      }
      var meta = findMeta(S.selectedBook || BOOK_SLUG);
      if (!meta) throw new Error('Chọn bộ trước khi tải bìa.');
      var next = clone(REG);
      var hit = (next.lib || []).find(function (m) { return m.slug === meta.slug; });
      hit.thumb = src; hit.slide = src;
      S.models['eb-cover'] = src;
      var eu = D.getElementById('eb-cover'); if (eu) eu.value = src;
      var ep = D.getElementById('eb-cover-preview');
      if (ep) ep.innerHTML = '<img class="cover lg" src="' + esc(src) + '" alt="Ảnh bìa xem trước">';
      /* Tạo bộ đã báo riêng */
      return writeRegistry(next).then(function () { say('Đã lưu ảnh bìa lên KV.'); });
    }).catch(fail);
  }

  /* Dán nội dung thông minh vào #editor: giữ đậm/nghiêng/gạch chân/tiêu đề/đoạn văn
     từ Word/Google Docs/HTML qua <template> trơ (chặn mọi script & onerror),
     hoặc tải ảnh nếu dán ảnh từ clipboard. */
  D.addEventListener('paste', function (e) {
    var t = e.target;
    var ed = t && t.closest ? t.closest('#editor') : null;
    if (!ed) return;
    var cd = e.clipboardData || window.clipboardData;
    if (!cd) return;
    var items = cd.items ? Array.prototype.slice.call(cd.items) : [];
    var htmlData = String(cd.getData('text/html') || '');
    var textData = String(cd.getData('text/plain') || '');
    var imgItem = items.find(function (it) { return it && it.kind === 'file' && /^image\//i.test(it.type || ''); });
    if (imgItem && !textData.trim() && !htmlData.trim()) {
      var imgFile = imgItem.getAsFile && imgItem.getAsFile();
      if (imgFile) {
        e.preventDefault(); e.stopPropagation();
        realInsertImageFile(imgFile);
        return;
      }
    }
    e.preventDefault(); e.stopPropagation();
    saveEditorSelection();
    var toInsert = '';
    if (!e.shiftKey && htmlData && /<[a-z][\s\S]*>/i.test(htmlData)) {
      var bodyM = htmlData.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      var rawFrag = (bodyM ? bodyM[1] : htmlData).replace(/<!--StartFragment-->|<!--EndFragment-->/g, '');
      var box = boxFromHtml(realSanitizeEditorHtml(rewriteImgForEditor(rawFrag), { fromPaste: true }));
      normalizeBlocksInContainer(box);
      toInsert = box.innerHTML.trim();
    }
    if (!toInsert) {
      var normalizedTxt = textData.replace(/\r\n?/g, '\n');
      toInsert = /\n/.test(normalizedTxt) ? textToHtml(normalizedTxt) : esc(normalizedTxt);
    }
    if (toInsert) {
      insertHtmlAtEditorCursor(ed, toInsert);
      markEditorDirtyAndAutosave();
      updateToolbarActiveState();
    }
  }, true);

  D.addEventListener('focusin', function (e) {
    var gi = genreFieldOf(e.target);
    if (gi) {
      fillGenreDatalist();   /* gợi ý luôn mới nhất */
      genreSuggestToggle(gi, true);   /* vào ô là mở bảng (bấm chuột vào ô rỗng Chrome không bật datalist; gõ chữ thì đóng bảng bên dưới) */
    }
    var ed = e.target && e.target.id === 'editor' ? e.target : null;
    if (!ed) return;
    try { if (D.execCommand) D.execCommand('defaultParagraphSeparator', false, 'p'); } catch (err) {}
    saveEditorSelection(); updateToolbarActiveState();
  });
  /* ô Thể loại: gõ thì tô lại nút đang khớp (và đóng bảng — datalist lo phần gõ);
     nút “Đề xuất” mở/đóng; nút trong bảng thêm/bỏ khỏi ô; “＋N khác” mở rộng hàng */
  D.addEventListener('input', function (e) {
    var gi = genreFieldOf(e.target); if (!gi) return;
    var gb = genreSuggestBox(gi, false);
    if (gb && gi.value.trim()) gb.dataset.show = '';   /* đang gõ ⇒ datalist lo, bảng đóng hẳn */
    renderGenreSuggest(gi);
    if (gi.value.trim()) genreSuggestOpen(gi, false);
  });
  D.addEventListener('mousedown', function (e) {
    var sg = e.target && e.target.closest ? e.target.closest('.sg') : null;
    if (sg) e.preventDefault();   /* giữ tiêu điểm trong ô (không nháy off) */
  });
  D.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    /* đóng bảng gợi ý bằng nút × trong bảng */
    var sd = t.closest('.sg .sgd');
    if (sd) {
      var di = D.getElementById(sd.closest('.sg').dataset.for); if (!di) return;
      e.preventDefault();
      di.closest('.field').querySelector('.sg').dataset.show = '';
      genreSuggestOpen(di, false);
      di.focus({ preventScroll: true });
      return;
    }
    var tb = t.closest('.sgt[data-for]');
    if (tb) { var ti = D.getElementById(tb.dataset.for); if (ti) { e.preventDefault(); genreSuggestToggle(ti); } return; }
    var xb = t.closest('.sg .sgx[data-x]');
    if (xb) {
      var xi = D.getElementById(xb.closest('.sg').dataset.for); if (!xi) return;
      e.preventDefault();
      var xb2 = genreSuggestBox(xi, false), lab = xb.dataset.x, op = String(xb2.dataset.open || '').split('|').filter(Boolean);
      xb2.dataset.open = op.indexOf(lab) >= 0 ? op.filter(function (l) { return l !== lab; }).join('|') : op.concat(lab).join('|');
      renderGenreSuggest(xi); genreSuggestOpen(xi, true);
      return;
    }
    /* gợi ý sửa chính tả (.sgf) phải xử lý TRƯỚC .sgc vì cùng mang data-g */
    var fb = t.closest('.sg .sgf[data-from]');
    if (fb) {
      var fi = D.getElementById(fb.closest('.sg').dataset.for); if (!fi) return;
      e.preventDefault();
      fixGenreInField(fi, fb.dataset.from, fb.dataset.g);
      fi.focus({ preventScroll: true });
      return;
    }
    var b = t.closest('.sg .sgc[data-g]');
    if (!b) return;
    var input = D.getElementById(b.closest('.sg').dataset.for);
    if (!input) return;
    e.preventDefault();
    toggleGenreInField(input, b.dataset.g);
    input.focus({ preventScroll: true });
  });
  D.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    /* Ô Tìm trong bài: Escape dọn tìm và bỏ tô sáng */
    if (e.target && e.target.dataset && e.target.dataset.role === 'chapter-find') {
      e.target.value = '';
      findInEditor(0);
      e.preventDefault();
      return;
    }
    var inSg = e.target && e.target.closest ? e.target.closest('.sg') : null;
    var gi = genreFieldOf(e.target) || (inSg ? D.getElementById(inSg.dataset.for) : null);
    if (gi && !genreSuggestBox(gi, false).hidden) { genreSuggestOpen(gi, false); gi.focus({ preventScroll: true }); e.stopPropagation(); }
  });
  D.addEventListener('focusout', function (e) {
    var gi = genreFieldOf(e.target); if (!gi) return;
    var box = genreSuggestBox(gi, false); if (!box || box.hidden) return;
    var rel = e.relatedTarget, field = gi.closest('.field');
    setTimeout(function () { if (!rel || !(box.contains(rel) || field.contains(rel))) { box.dataset.show = ''; genreSuggestOpen(gi, false); } }, 0);
  });
  D.addEventListener('pointerdown', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var sg = t.closest('.sg'), fd = t.closest('.field');
    D.querySelectorAll('.sg:not([hidden])').forEach(function (box) {
      var gi = D.getElementById(box.dataset.for); if (!gi) return;
      if (sg === box || (fd && fd === gi.closest('.field'))) return;
      box.dataset.show = ''; genreSuggestOpen(gi, false);
    });
  }, true);
  ['keyup', 'mouseup'].forEach(function (evName) {
    D.addEventListener(evName, function (e) {
      if (e.target && e.target.closest && e.target.closest('#editor')) { saveEditorSelection(); updateToolbarActiveState(); }
    });
  });
  D.addEventListener('input', function (e) {
    var el = e.target;
    if (!el) return;
    if (el.dataset && el.dataset.role === 'mem-q') {
      /* Hội viên: gõ là tìm — debounce 220ms, giữ con trỏ; IME tiếng Việt
         (composition) thì chờ gõ xong mới gọi. stopPropagation để bản mẫu
         (mockup) không chạy chồng lên và đè danh bạ thật bằng dữ liệu mẫu. */
      e.preventDefault(); e.stopPropagation();
      S.memQ = String(el.value || ''); S.memOffset = 0;
      clearTimeout(MEM_SEARCH_TIMER);
      MEM_SEARCH_TIMER = setTimeout(memSearchFromBox, 220);
      return;
    }
    /* ô tìm của bảng gợi ý: vẽ lại bảng theo từ khoá, KHÔNG đóng bảng */
    if (el.classList && el.classList.contains('sgq')) {
      var qi = D.getElementById(el.closest('.sg').dataset.for);
      if (qi) { renderGenreSuggest(qi); genreSuggestOpen(qi, true); }
      return;
    }
    if (el.id === 'editor' || (el.closest && el.closest('#editor'))) {
      saveEditorSelection();
      markEditorDirtyAndAutosave();
      return;
    }
    if (el.dataset && (el.dataset.role === 'chapter-title' || el.dataset.role === 'chapter-at')) {
      DIRTY_CHAPTER = true;
      if (el.dataset.role === 'chapter-at') S.chapterAt = el.value;
      clearTimeout(EDITOR_AUTOSAVE_TIMER);
      EDITOR_AUTOSAVE_TIMER = setTimeout(function () { snapshotLiveEditor(); updateSaveNoteDom(); }, 550);
      updateSaveNoteDom();
    }
  }, true);
  D.addEventListener('keydown', function (e) {
    /* Ctrl/Cmd+Enter = Xuất bản ngay (trên tab Chương, khi không có modal) */
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      if (S.route === 'chuong' && D.getElementById('editor') && !S.modal && !S.paletteOpen) {
        e.preventDefault();
        realPublishChapter();
      }
      return;
    }
    /* Ô Tìm trong bài: Enter = match kế, Shift+Enter = match trước */
    if (e.target && e.target.dataset && e.target.dataset.role === 'chapter-find') {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      findInEditor(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key !== 'Enter' || e.shiftKey) return;
    /* Enter ở ô Tên chương ⇒ nhảy thẳng vào vùng soạn (đồng phím admin cũ) */
    if (e.target && e.target.dataset && e.target.dataset.role === 'chapter-title') {
      e.preventDefault();
      var ted = D.getElementById('editor');
      if (ted) ted.focus();
      return;
    }
    var ed = e.target && e.target.closest ? e.target.closest('#editor') : null;
    if (!ed) return;
    var sepEl = findAncestorInEditor(ed, { p: 1, div: 1 });
    if (sepEl && sepEl.classList && sepEl.classList.contains('ch-sep') && sepEl.parentNode) {
      e.preventDefault();
      var nextP = D.createElement('p');
      nextP.appendChild(D.createElement('br'));
      sepEl.parentNode.insertBefore(nextP, sepEl.nextSibling);
      placeCaretAfter(nextP.firstChild);
      markEditorDirtyAndAutosave();
    }
  });

  /* Ô tìm chương: cập nhật TẠI CHỖ danh sách (không redraw toàn trang) để
     không mất focus / không rơi chữ đang gõ trong trình soạn. */
  D.addEventListener('input', function (e) {
    var el = e.target;
    if (!el || !el.dataset) return;
    if (el.dataset.role === 'cover-url') {
      /* Đường dẫn ảnh bìa (URL): xem trước trực tiếp khi gõ, không cần đợi lưu. */
      var v = String(el.value || '').trim();
      var pv = D.getElementById(String(el.id || '').replace('-cover', '-cover-preview'));
      if (pv && v) pv.innerHTML = '<img class="cover lg" src="' + esc(v) + '" alt="Ảnh bìa xem trước">';
      return;
    }
    if (el.dataset.role === 'chapter-find') { findInEditor(0); return; }
    if (el.dataset.role !== 'chapter-q') return;
    S.chapterQuery = String(el.value || '');
    renderChapterListOnly();
  });

  D.addEventListener('compositionstart', function (e) {
    var el = e.target; if (el && el.dataset && el.dataset.role === 'mem-q') MEM_COMPOSE = true;
  }, true);
  D.addEventListener('compositionend', function (e) {
    var el = e.target; if (!el || !el.dataset || el.dataset.role !== 'mem-q') return;
    MEM_COMPOSE = false;
    clearTimeout(MEM_SEARCH_TIMER);
    MEM_SEARCH_TIMER = setTimeout(memSearchFromBox, 60);
  }, true);
  D.addEventListener('change', function (e) {
    var el = e.target; if (!el || !el.dataset) return;
    var r = el.dataset.role;
    if (r === 'mem-sort') {
      e.preventDefault(); e.stopPropagation();
      S.memSort = String(el.value || 'recent'); S.memOffset = 0;
      if (S.conn === 'online' && CFG.key) realMemSearch(String(S.memQ || ''));
      else redraw();
      return;
    }
    if (r === 'restore-file') { e.preventDefault(); e.stopPropagation(); realRestoreFile(el); }
    else if (r === 'import-file') { e.preventDefault(); e.stopPropagation(); realImportFile(el); }
    else if (r === 'chapter-image') { e.preventDefault(); e.stopPropagation(); realInsertImage(el); }
    else if (r === 'cover-upload') { e.preventDefault(); e.stopPropagation(); realCoverUpload(el); }
    else if (r === 'chapter-status') {
      e.preventDefault(); e.stopPropagation();
      snapshotLiveEditor();
      S.chapterStatus = el.value;
      if (S.chapterStatus === 'scheduled' && !S.chapterAt) S.chapterAt = defaultScheduleLocalInput();
      DIRTY_CHAPTER = true;
      /* redraw dựng lại <select> ⇒ trả focus để đổi trạng thái liên tiếp được */
      var statusCap = captureFocusCap();
      redraw();
      restoreFocusCap(statusCap);
    }
    else if (r === 'case-mode') {
      if (el.value && typeof window.applyCase === 'function') {
        e.preventDefault(); e.stopPropagation();
        window.applyCase(el.value);
        el.value = '';
        DIRTY_CHAPTER = true;
        snapshotLiveEditor();
        updateSaveNoteDom();
      }
    }
    else if (r === 'mem-q') {
      /* Enter / rời ô tìm Hội viên: hỏi Worker (case của mockup chỉ lọc mảng
         mẫu — mảng này RỖNG ở bản phát hành nên sẽ xoá sạch danh bạ thật). */
      e.preventDefault(); e.stopPropagation();
      S.memQ = String(el.value || ''); S.memOffset = 0;
      if (S.conn === 'online' && CFG.key) realMemSearch(S.memQ);
      else redraw();
    }
    else if (r === 'log-q') {
      /* Tìm trong nhật ký: chạy ở 'change' (Enter / rời ô) để không dựng lại
         cả trang sau từng phím — dựng lại sẽ cướp focus khỏi ô đang gõ. */
      e.preventDefault(); e.stopPropagation();
      S.logQ = String(el.value || ''); S.logPage = 1;
      redraw();
    }
    else if (r === 'chapter-book') {
      /* Đổi bộ qua ô chọn: đi CÙNG một đường với chip/nút “Chương” để lỗi tải
         hiện đúng khung + Thử lại, không lặng lẽ quay về bộ cũ. */
      e.preventDefault(); e.stopPropagation();
      openChapterBook(el.value, false);
    }
    else if (r === 'picked') {
      e.preventDefault(); e.stopPropagation();
      var pid = el.dataset.id, at = S.picked.indexOf(pid);
      if (el.checked && at < 0) S.picked.push(pid);
      else if (!el.checked && at >= 0) S.picked.splice(at, 1);
      ['hpPickedCount', 'seriesPageCount', 'seriesPageFootCount'].forEach(function (id) {
        var n = D.getElementById(id); if (n) n.textContent = String(S.picked.length);
      });
    }
  }, true);

  /* CSP có script-src-attr 'none' nên KHÔNG dùng onerror inline. Ảnh bìa lỗi:
     ẩn <img> để lộ chữ dự phòng (cover() luôn đặt sẵn .cv-fb bên dưới). */
  D.addEventListener('error', function (e) {
    var im = e.target;
    if (!im || im.tagName !== 'IMG' || !im.getAttribute('data-cover')) return;
    im.removeAttribute('data-cover');
    var out = D.createElement('span');
    out.className = 'cover cv-miss ' + String(im.className || '').replace(/\bcover\b/g, '').trim();
    out.setAttribute('aria-label', 'Bìa bị thiếu');
    out.textContent = im.getAttribute('data-fb-text') || '—';
    if (im.parentNode) im.parentNode.replaceChild(out, im);
  }, true);

  /* capture: chặn trước khi listener bubble của mockup chạy */
  D.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var fn = REAL_CLICK[el.dataset.act];
    if (!fn) return;
    /* Vòng 17b: overlay #seriesPage gắn listener RIÊNG ở chính nó và tự
       stopPropagation. Nếu ta chặn ở capture với mọi data-act thì nút
       “Lưu lựa chọn” trong overlay bị chặn luôn trước khi tới listener đó ⇒
       bấm không có gì xảy ra. Chỉ nhường những act overlay thật sự xử lý. */
    var OVERLAY = { 'series-close': 1, 'series-all': 1, 'series-none': 1 };
    if (el.closest('#seriesPage') && OVERLAY[el.dataset.act]) return;
    e.preventDefault(); e.stopPropagation();
    try { fn(el); } catch (err) { fail(err); }
  }, true);

  /* Đóng/ẩn tab giữa hai lần autosave (550ms) ⇒ mất đoạn vừa gõ — ghi nháp
     NGAY khi trang ẩn (snapshotLiveEditor tự no-op nếu chưa có gì đổi). */
  function flushChapterDraftNow() {
    if (DIRTY_CHAPTER) { try { snapshotLiveEditor(); } catch (e) {} }
  }
  window.addEventListener('pagehide', flushChapterDraftNow);
  D.addEventListener('visibilitychange', function () {
    if (D.visibilityState === 'hidden') flushChapterDraftNow();
  });

  /* Kéo-thả hàng đổi thứ tự (bổ trợ Alt+↑/↓) — delegation vì danh sách
     dựng lại sau mỗi render */
  var DRAG_FROM = -1;
  function dragRowOf(e) {
    var t = e.target;
    return t && t.closest ? t.closest('.list-item.ch[data-drag-idx]') : null;
  }
  function clearDragHints() {
    Array.prototype.forEach.call(D.querySelectorAll('.list-item.ch.drag-over'), function (el) { el.classList.remove('drag-over'); });
    Array.prototype.forEach.call(D.querySelectorAll('.list-item.ch.dragging'), function (el) { el.classList.remove('dragging'); });
  }
  D.addEventListener('dragstart', function (e) {
    var row = dragRowOf(e);
    if (!row) return;
    DRAG_FROM = parseInt(row.dataset.dragIdx, 10);
    row.classList.add('dragging');
    if (e.dataTransfer) { try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(DRAG_FROM)); } catch (err) {} }
  });
  D.addEventListener('dragend', function () { DRAG_FROM = -1; clearDragHints(); });
  D.addEventListener('dragover', function (e) {
    var row = dragRowOf(e);
    if (!row || DRAG_FROM < 0) return;
    e.preventDefault();
    if (e.dataTransfer) { try { e.dataTransfer.dropEffect = 'move'; } catch (err) {} }
    row.classList.add('drag-over');
  });
  D.addEventListener('dragleave', function (e) {
    var row = dragRowOf(e);
    if (row) row.classList.remove('drag-over');
  });
  D.addEventListener('drop', function (e) {
    var row = dragRowOf(e);
    if (!row || DRAG_FROM < 0) return;
    e.preventDefault();
    var to = parseInt(row.dataset.dragIdx, 10);
    var from = DRAG_FROM;
    DRAG_FROM = -1;
    clearDragHints();
    if (isNaN(to) || from === to) return;
    moveChapterTo(from, to);
  });
  /* Bấm (hoặc Enter/Space) vào khối chat trong #editor ⇒ mở composer sửa tại chỗ.
     Capture + stopPropagation: không cho contenteditable đặt caret vào trong khối
     (khối là contenteditable=false nên trình duyệt vốn cũng không đặt caret). */
  D.addEventListener('click', function (e) {
    var t = e.target;
    var blk = t && t.closest ? (t.closest('.sc-chat') || t.closest('.chat-container')) : null;
    if (!blk) return;
    var ed = D.getElementById('editor');
    if (!ed || !ed.contains(blk)) return;
    e.preventDefault();
    e.stopPropagation();
    chatOpenModal(blk);
  }, true);
  D.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = e.target;
    if (!t || !t.classList) return;
    if (!t.classList.contains('sc-chat') && !t.classList.contains('chat-container')) return;
    var ed = D.getElementById('editor');
    if (!ed || !ed.contains(t)) return;
    e.preventDefault();
    e.stopPropagation();
    chatOpenModal(t);
  }, true);
  /* Bấm ngoài menu "Chèn" ⇒ tự đóng */
  D.addEventListener('click', function (e) {
    var m = D.getElementById('insertMenu');
    if (!m || m.hidden) return;
    var wrap = e.target && e.target.closest ? e.target.closest('.ed-menu-wrap') : null;
    if (!wrap) closeInsertMenu();
  }, true);
  /* Thả tệp ẢNH vào ô soạn ⇒ chèn như dán (lối phụ nút tải ảnh). Tệp có dải
     "Files" — khác hẳn kéo-hàng, không đụng DRAG_FROM. */
  D.addEventListener('dragover', function (e) {
    var ed = e.target && e.target.closest ? e.target.closest('#editor') : null;
    if (!ed) return;
    var dt = e.dataTransfer;
    if (dt && dt.types && Array.prototype.indexOf.call(dt.types, 'Files') >= 0) {
      e.preventDefault();
      try { dt.dropEffect = 'copy'; } catch (err) {}
    }
  });
  D.addEventListener('drop', function (e) {
    var ed = e.target && e.target.closest ? e.target.closest('#editor') : null;
    if (!ed) return;
    var dt = e.dataTransfer;
    if (!dt || !dt.types || Array.prototype.indexOf.call(dt.types, 'Files') < 0) return;
    e.preventDefault();
    var f = dt.files && dt.files[0];
    if (f && /^image\//i.test(f.type || '')) realInsertImageFile(f);
    else say('Chỉ thả được tệp ảnh vào ô soạn.', 'warn');
  });

  /* Alt+↑/↓ đổi thứ tự chương khi đứng trong danh sách (đồng phím admin cũ).
     Chỉ chặn khi focus trong #chapterListBody — gõ trong ô soạn dính Alt+↑
     sẽ không xoá nhầm thứ tự; Alt+↑/↓ trình duyệt không dùng nên không conflict. */
  D.addEventListener('keydown', function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (e.repeat) return;   /* giữ phím = lặp keydown ⇒ mỗi lần 1 PUT KV, đốt quota */
    if (S.route !== 'chuong') return;
    var list = e.target && e.target.closest ? e.target.closest('#chapterListBody') : null;
    if (!list) return;
    var row = e.target.closest('[data-act="chapter-select"]');
    var idx = row ? Number(row.dataset.idx) : Number(S.activeChapter || 0);
    if (isNaN(idx)) return;
    e.preventDefault();
    realChapterMove(idx, e.key === 'ArrowUp' ? -1 : 1);
  });

  /* ---------------- 8 · khởi động ---------------- */
  function boot() {
    if (STARTED) return; STARTED = true;
    clearPrototypeSeed();
    window.render();
    if (CFG.base && CFG.key) {
      setConn('checking');
      var regP = apiCall('/api/registry').then(function (reg) { hydrate(reg); redraw(); });
      regP.catch(function () {});
      apiCall('/api/whoami').then(function () {
        setConn('online');
        /* LỖI ĐÃ SỬA: nhánh này (mở /admin khi đã lưu key — đường đi thường
           ngày) thiếu phần đọc trạng thái mà realConnect() có ⇒ ba card đứng ở
           "Đang đọc trạng thái…" mãi, không báo lỗi. */
        apiCall('/api/health', { auth: false })
          .then(function (h) { applyHealth(h); redraw(); })
          .catch(function () {});
        try { loadAuthCfg(); } catch (e) {}
        try { loadUidStatus(); } catch (e) {}
        return loadAll(regP);
      })
        .then(function () { say('Đã nối Worker · dữ liệu thật từ KV.'); })
        .catch(function (e) {
          setConn(classify(e)); fail(e);
          go('dang-nhap');
        });
    } else if (CFG.base) {
      setConn('static');
      loadStatic().then(function () { go('dashboard'); }).catch(fail);
    } else {
      setConn('static');
      go('dang-nhap');
      say('Nhập URL Worker + ADMIN_KEY để đọc và ghi dữ liệu thật.', 'info');
    }
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
