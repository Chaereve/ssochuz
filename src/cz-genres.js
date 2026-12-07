/* ============================================================================

   ssochuz · TRANG THỂ LOẠI (/the-loai/) — §42, 01/12/2026

   Mọi thể loại trong thư viện kèm số bộ, bấm vào một thể loại là về trang chủ
   ĐÃ LỌC (/?genre=<tên> — cz-home.js đọc tham số này). Trang này là lối vào cố
   định của hệ thể loại (sidebar mục “Thể loại”) và là URL máy tìm có thể index;
   trước đây thể loại chỉ với tới được từ nút lọc hay nhãn trên thẻ.

   · Danh sách LƯỢC in sẵn lúc build (tools/build_og.mjs ghi vào khối
     GENRES:START/END của the-loai/index.html) nên không có JS vẫn đọc được;
     JS ở đây chỉ vẽ lại cho đúng số liệu mới nhất và thêm 3 bìa mới nhất.
   · Gom theo khoá không dấu CZ.fold — “Học đường” / “học đường” là một thể loại,
     đúng cách trang chủ gộp ở menu Thể loại. Nhiều bộ xếp trước, rồi theo tên.
   · Chưa bộ nào có thể loại ⇒ một dòng nói rõ, không để lưới trống.
   ========================================================================== */
(function () {
  'use strict';
  var d = document;
  function esc(s) { return CZ.esc(s); }

  /* [{ k, name, c, newest: { u, t }, cover: { img, fb } | null }] — newest = bộ mới
     nhất (dù có bìa hay không) cho dòng chữ; cover = bìa của bộ CÓ ẢNH mới nhất */
  function group(lib) {
    var map = {}, order = [];
    lib.forEach(function (n) {
      var img = CZ.coverSrc(n), u = String(n.updated || '');
      CZ.genresOf(n).forEach(function (g) {
        var k = CZ.fold(g);
        if (!map[k]) { map[k] = { k: k, name: g, c: 0, newest: { u: '', t: '' }, cover: null, cu: '' }; order.push(map[k]); }
        var G = map[k];
        /* TÊN HIỂN THỊ = dạng viết hoa "đẹp nhất" trong các lần xuất hiện, KHÔNG
           phải lần đầu gặp. Registry có cả "Ngôn tình" lẫn "ngôn tình" (người
           nhập tay khác nhau); lấy lần đầu thì thứ tự sách trong thư viện quyết
           định thẻ hiện "ngôn tình" hay "Ngôn tình" — cùng một thể loại mà lúc
           hoa lúc thường, và đổi khi thêm/bớt truyện. Điểm theo: có chữ hoa đầu
           từ +3, mỗi chữ hoa thêm +1; hoà thì giữ cái đang có. */
        var better = g.trim();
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
        if (u >= G.newest.u) G.newest = { u: u, t: n.title };
        if (img && u >= G.cu) { G.cu = u; G.cover = { img: img, fb: CZ.coverFB(n, img) }; }
      });
    });
    return order.sort(function (a, b) { return (b.c - a.c) || a.name.localeCompare(b.name, 'vi'); });
  }

  /* markup y hệt .pcard của trang người (bìa .gth 40×60 + .gbody); bìa = bộ MỚI NHẤT
     thuộc thể loại có ảnh; không có ảnh thì khối đặc .gnoimg giữ chỗ cho cột chữ */
  function card(g, withCover) {
    var th = '';
    if (withCover && g.cover) th = '<img src="' + esc(g.cover.img) + '"' + (g.cover.fb ? ' data-fb="' + esc(g.cover.fb) + '"' : '') +
      '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="40" height="60">';
    else if (withCover) th = '<span class="gnoimg"></span>';
    return '<li><a class="gcard" href="/?genre=' + encodeURIComponent(g.name) + '" title="Xem ' + g.c + ' truyện thể loại ' + esc(g.name) + '">' +
      (th ? '<span class="gth" aria-hidden="true">' + th + '</span>' : '') +
      '<span class="gbody"><b>' + esc(g.name) + '</b><span class="gmeta"><span class="n">' + g.c + '</span> bộ' +
        (g.newest.t ? '<span class="sep" aria-hidden="true">·</span>mới nhất ' + esc(g.newest.t) : '') + '</span></span></a></li>';
  }

  function paint(lib) {
    var box = d.getElementById('genreList'), sub = d.getElementById('gSub');
    if (!box) return;
    var gs = group(lib || []);
    if (!gs.length) {
      box.innerHTML = '<li class="gempty">Chưa bộ nào được phân loại. Thể loại được nhập trong trang quản trị — quay lại sau nhé.</li>';
      if (sub) sub.textContent = 'Chưa có thể loại nào được phân loại';
      return;
    }
    box.innerHTML = gs.map(function (g) { return card(g, true); }).join('');
    if (sub) sub.textContent = gs.length + ' thể loại · ' + lib.length + ' bộ truyện — bấm vào thể loại để xem danh sách';
  }

  function init() {
    if (!d.getElementById('genreList') || typeof CZ === 'undefined') return;
    CZ.mountShell({ active: 'genres' });
    /* registry (KV → cache → file tĩnh) về mới có số liệu đúng; lỗi mạng thì giữ
       nguyên danh sách in sẵn (không đụng vào DOM) */
    CZ.registry().then(function () { paint(CZ.lib()); }).catch(function () {});
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init); else init();
})();
