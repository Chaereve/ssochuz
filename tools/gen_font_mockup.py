#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gen_font_mockup.py · sinh mockup/ssochuz-font-mockup.html (bản so font §1.40)

Vì sao giữ công cụ này: mockup là BẰNG CHỨNG của quyết định đổi chữ (§1.40 —
Literata cho tiêu đề + trang đọc, Be Vietnam Pro cho giao diện). Nó dựng trên NỘI
DUNG THẬT (tên truyện trong data/registry.json, văn chương 1 trong data/book) chứ
không phải lorem, nên sinh lại được thì quyết định mới kiểm lại được.

Hai bước:
  1. python3 tools/fetch_preview_fonts.py    # tải font ỨNG VIÊN vào mockup/fonts/
                                             # (thư mục đó nằm trong .gitignore)
  2. python3 tools/gen_font_mockup.py        # sinh lại trang so sánh

Hai họ ĐÃ CHỌN thì nạp thẳng từ ../assets/fonts (tệp đang phát hành thật, có trong
git) — kể cả bản VARIABLE của Literata — nên mở mockup bằng double-click hay qua
dev server đều thấy đúng chữ mà người đọc thật đang thấy. Mọi đường dẫn trong
trang đều TƯƠNG ĐỐI vì iframe xem trước không có mạng và mockup phải mở được từ
file://.
"""
import json, os, re, html as H

VN_RANGE = ("U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,"
            "U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB")
LAT_RANGE = ("U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+0152,U+02DA,U+02DC,U+0304,U+0308,"
             "U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD")
FACES = [('400','normal'), ('600','normal'), ('700','normal'), ('400','italic')]

# (tệp, tên CSS, thư mục font)
SERIF = [
 ('__baseline_serif__', 'Iowan Old Style, "Palatino Linotype", Palatino, "Book Antiqua", Georgia, "Times New Roman", serif', None),
 ('lora', "'Lora', Georgia, serif", 'lora'),
 ('literata', "'Literata', Georgia, serif", '../assets/fonts/'),
 ('newsreader', "'Newsreader', Georgia, serif", 'newsreader'),
 ('source-serif-4', "'Source Serif 4', Georgia, serif", 'source-serif-4'),
 ('fraunces', "'Fraunces', Georgia, serif", 'fraunces'),
]
SANS = [
 ('__baseline_sans__', 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', None),
 ('be-vietnam-pro', '"Be Vietnam Pro", system-ui, sans-serif', '../assets/fonts/'),
 ('inter', "'Inter', system-ui, sans-serif", 'inter'),
 ('lexend', "'Lexend', system-ui, sans-serif", 'lexend'),
]
NHAN = {
 '__baseline_serif__': ('TRƯỚC §1.40 — serif hệ thống', 'Iowan Old Style (macOS/iOS) → Palatino Linotype (Windows) → Georgia → Times. <b>Mỗi máy một font khác nhau</b>, và các font hệ này <b>không đủ bộ dấu tiếng Việt</b> nên chữ thiếu nét bị vay từ font khác ngay giữa từ.'),
 '__baseline_sans__': ('TRƯỚC §1.40 — system-ui', 'Stack hệ thống: đúng chất "app", 0 byte, nhưng mỗi máy một kiểu chữ và một thư viện truyện thì không có bản sắc riêng.'),
 'lora': ('Lora', 'Serif đương đại, nét mềm hơi hướng thư pháp, thân chữ rộng — rất phổ biến cho đọc dài. Thiếu mỗi ký tự <code>₫</code> (trang không dùng ₫ lần nào).'),
 'literata': ('Literata', 'TypeTogether vẽ riêng cho <b>Google Play Books</b> — tối ưu đọc dài trên màn hình, x-height cao, dấu tiếng Việt đủ 103/103 và được chỉnh khoảng cách kỹ. Đang phát hành bằng bản <b>VARIABLE trục wght 200–900</b>: 62 kB cho CẢ trục, rẻ hơn 79 kB của ba độ đậm tĩnh mà còn vẽ đúng các cỡ 650/750 đang dùng 48 lần trong CSS.'),
 'newsreader': ('Newsreader', 'Serif báo chí của Google, tương phản nét đậm-nhạt rõ, hợp với phong cách "tạp chí in" mà `cz.css` đang theo. Đủ 103/103.'),
 'source-serif-4': ('Source Serif 4', 'Serif chuyển tiếp của Adobe: trung tính, gọn, dễ đọc ở cả cỡ nhỏ lẫn tiêu đề. Đủ 103/103.'),
 'fraunces': ('Fraunces', 'Serif "mềm" có trục optical-size và nét lạ (wonk) — cá tính nhất trong nhóm, rất hợp tiêu đề; kho này từng dùng Fraunces cho logo. Đủ 103/103.'),
 'be-vietnam-pro': ('Be Vietnam Pro', 'Vẽ riêng cho tiếng Việt: dấu móc và dấu thanh được đặt vị trí riêng nên không chồng lên nhau như font latin ghép dấu. Trước §1.40 họ này <b>đã nằm trên đĩa</b> (400/500/600) mà chỉ tùy chọn “Sans” của trang đọc dùng tới; nay nó là chữ giao diện của cả trang, và thêm nét 700 thật (34 kB) vì CSS có 59 chỗ font-weight:700.'),
 'inter': ('Inter', 'Sans trung tính chuẩn UI hiện đại, bộ chữ Việt đầy đủ, nhiều độ đậm; nét đều nên hơi "công nghệ", ít chất tạp chí.'),
 'lexend': ('Lexend', 'Sans thiết kế cho <b>khả năng đọc hiểu</b> (research của Bonnie Shaver-Troup): chữ rộng, hở; rất dễ đọc nhưng cá tính nhẹ.'),
}

DISK = {'fonts/': 'mockup/fonts', '../assets/fonts/': 'assets/fonts'}

SHIPPED = {
 'literata': [('literata-vietnamese-wght-normal.woff2', 'normal', '200 900'),
              ('literata-latin-wght-normal.woff2', 'normal', '200 900'),
              ('literata-vietnamese-400-italic.woff2', 'italic', '400'),
              ('literata-latin-400-italic.woff2', 'italic', '400'),
              ('literata-vietnamese-700-italic.woff2', 'italic', '700'),
              ('literata-latin-700-italic.woff2', 'italic', '700')],
 'be-vietnam-pro': [('%s-%s-%s-normal.woff2' % ('be-vietnam-pro', sub, w), 'normal', w)
                    for w in ('400', '500', '600', '700') for sub in ('vietnamese', 'latin')],
}

def faces(pkg, base):
    """base: '/mockup/fonts/' hoặc '/assets/fonts/'.
    CHỈ khai tệp có thật trên đĩa: Be Vietnam Pro trong assets/fonts chỉ có
    400/500/600 normal (không italic, không 700) và Lexend không có italic —
    khai thiếu tệp là trình duyệt ăn 404 rồi rơi xuống font khác, tức bản xem
    trước so SAI font."""
    that = DISK[base]
    out = []
    if pkg in SHIPPED:
        # đúng bộ đang phát hành, kể cả trục variable
        for ten, st, w in SHIPPED[pkg]:
            if not os.path.exists(os.path.join(that, ten)): continue
            fam = pkg if pkg != 'be-vietnam-pro' else 'Be Vietnam Pro'
            rng = VN_RANGE if 'vietnamese' in ten else LAT_RANGE
            out.append("@font-face{font-family:'%s';font-style:%s;font-weight:%s;font-display:swap;"
                       "src:url('%s%s') format('woff2');unicode-range:%s;}" % (fam, st, w, base, ten, rng))
        return '\n'.join(out)
    for w, st in FACES:
        ten_v = '%s-vietnamese-%s-%s.woff2' % (pkg, w, st)
        ten_l = '%s-latin-%s-%s.woff2' % (pkg, w, st)
        if not (os.path.exists(os.path.join(that, ten_v)) and os.path.exists(os.path.join(that, ten_l))):
            continue
        fam = pkg if pkg != 'be-vietnam-pro' else 'Be Vietnam Pro'
        for ten, rng in ((ten_v, VN_RANGE), (ten_l, LAT_RANGE)):
            out.append(
              "@font-face{font-family:'%s';font-style:%s;font-weight:%s;font-display:swap;"
              "src:url('%s%s') format('woff2');unicode-range:%s;}"
              % (fam, st, w, base, ten, rng))
    return '\n'.join(out)

css_faces = []
for pkg, _fam, dirf in SERIF + SANS:
    if dirf is None: continue
    base = dirf if dirf.startswith('.') else 'fonts/'
    css_faces.append(faces(pkg, base))
FACES_CSS = '\n'.join(css_faces)

# ---- nội dung mẫu: tiêu đề THẬT (tiếng Anh) + văn bản THẬT (tiếng Việt) ----
reg = json.load(open('data/registry.json', encoding='utf-8'))
lib = reg['lib'] if isinstance(reg, dict) and 'lib' in reg else reg
def ten(n): return H.escape(str(n.get('t') or n.get('title') or ''))
def tg(n):  return H.escape(str(n.get('a') or n.get('author') or ''))
the = [n for n in lib if (n.get('t') or n.get('title'))][:3]

d = json.load(open('data/book/bake-love-feelings.json', encoding='utf-8'))
ch = (d.get('chapters') or d.get('ch'))[0]
raw = ch.get('content') or ch.get('html') or ch.get('text') or ''
van = re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', str(raw)))).strip()
DOAN = H.escape(van[:430])
DOAN2 = H.escape(van[430:820])

CHON = {'literata': 'ĐÃ CHỌN · chữ tiêu đề + trang đọc', 'be-vietnam-pro': 'ĐÃ CHỌN · chữ giao diện'}

def block(idc, css_fam, loai, kind):
    nhan, mo = NHAN[idc]
    hieu = ('<span class="chon">%s</span>' % CHON[idc]) if idc in CHON else ''
    var = '--font-head' if loai == 'serif' else '--font'
    cls = 'demo ' + ('dserif' if loai == 'serif' else 'dsans') + (' chond' if idc in CHON else '')
    style = '%s:%s;' % (var, css_fam)
    if loai == 'sans':
        # giữ serif hệ thống cho tiêu đề để chỉ mình chữ giao diện đổi
        style = ('%s:%s;--font-head:Iowan Old Style, "Palatino Linotype", Palatino, '
                 '"Book Antiqua", Georgia, serif;') % (var, css_fam)
    cards = ''.join(
      '<a class="card" href="#"><span class="th"><i>%s</i></span><h3>%s</h3>'
      '<span class="au">%s</span><span class="meta"><b>24</b> chương · <b>1.204</b> lượt đọc · Đang ra</span></a>'
      % (chr(0x1F4D6), ten(n), tg(n) or 'Snow Leopard') for n in the)
    return f'''
<section class="{cls}" id="{idc}" style="{style}">
  <header class="dhead">
    <h2>{nhan}{hieu}</h2>
    <p class="mo">{mo}</p>
  </header>
  <div class="cols">
    <div class="col">
      <span class="lb">1 · Tiêu đề trang truyện</span>
      <h1 class="ttl">{ten(the[0])}</h1>
      <p class="sub">{tg(the[0]) or 'Purple Moon'} · <b>24</b> chương · Đang ra · Cập nhật 2 ngày trước</p>
      <span class="pill done"><i class="d"></i>Hoàn thành</span>
      <span class="pill run"><i class="d"></i>Đang ra</span>
      <span class="pill bad">18+</span>
      <span class="pill acc">MỚI</span>
      <span class="lb" style="margin-top:18px">2 · Lưới thẻ truyện</span>
      <div class="grid">{cards}</div>
      <span class="lb" style="margin-top:18px">3 · Chữ giao diện</span>
      <div class="ui">
        <span class="btn pri">Đọc chương 1</span><span class="btn">Theo dõi</span><span class="btn gh">Bỏ theo dõi</span>
        <nav class="nav"><a href="#">Trang chủ</a><a href="#">Thư viện</a><a href="#">Tác giả</a><a href="#">Couple</a><a href="#" class="on">Bốc bài</a></nav>
        <label class="fld"><span class="fl">Tên hiển thị</span><span class="inp">Nguyễn Minh Thư</span><span class="hint">Xuất hiện trên hồ sơ công khai của bạn.</span></label>
      </div>
    </div>
    <div class="col">
      <span class="lb">4 · Đoạn văn đọc thử (18px/1,85 · rộng 680px ⇒ ~73 ký tự/dòng — đúng số đo trang đọc thật từ §1.41; trước đó 720px/1,8 ra ~78, ngoài dải 60–75)</span>
      <div class="doc"><p>{DOAN}</p><p><i>{DOAN2}</i></p>
      <p class="chu">Chương 1 · “Chương mở đầu: những rắc rối ập đến” — 3.885 ký tự</p></div>
    </div>
  </div>
</section>'''

serif_html = ''.join(block(p, f, 'serif', 0) for p, f, _d in SERIF)
sans_html = ''.join(block(p, f, 'sans', 1) for p, f, _d in SANS)

TOC_S = ''.join('<a href="#%s">%s</a>' % (p, NHAN[p][0].split(' — ')[0]) for p, _f, _d in SERIF)
TOC_N = ''.join('<a href="#%s">%s</a>' % (p, NHAN[p][0].split(' — ')[0]) for p, _f, _d in SANS)

page = f'''<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>ssochuz · So font cho trang (mockup)</title>
<style>
{FACES_CSS}
:root {{
  --bg:#14110e; --bg2:#1a1613; --surf:#1e1915; --surf2:#262019; --surf3:#322a20;
  --txt:#f2ebe0; --mut:#a89d8d; --dim:#8a8174; --acc:#e0859b; --ok:#74c69b; --warn:#dcae6a; --bad:#e58b8b;
  --bd:rgba(255,240,220,.13); --bd2:rgba(255,240,220,.3);
  --font: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-head: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, "Times New Roman", serif;
  --r:6px; --r-lg:10px;
}}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--txt); font:400 15px/1.62 var(--font); }}
main {{ max-width:1180px; margin:0 auto; padding:28px 20px 80px; }}
h1,h2,h3 {{ font-family:var(--font-head); margin:0; line-height:1.2; letter-spacing:-.012em; }}
.lede {{ color:var(--mut); max-width:74ch; }}
.lede b {{ color:var(--txt); }}
code {{ background:var(--surf2); padding:1px 5px; border-radius:4px; font-size:13px; }}
.toc {{ display:flex; flex-wrap:wrap; gap:6px; margin:14px 0 8px; }}
.toc a {{ color:var(--mut); text-decoration:none; border:1px solid var(--bd); border-radius:999px; padding:5px 11px; font-size:13px; }}
.toc a:hover {{ color:var(--acc); border-color:var(--acc); }}
.hdrbar {{ border-bottom:1px solid var(--bd); padding-bottom:18px; margin-bottom:8px; }}
.kick {{ font:700 10px/1 var(--font); letter-spacing:.16em; text-transform:uppercase; color:var(--dim); }}
.chon {{ display:inline-block; vertical-align:middle; margin-left:10px; padding:4px 10px;
  border:1px solid var(--ok); border-radius:999px; color:var(--ok); background:rgba(116,198,155,.1);
  font:700 10px/1 var(--font); letter-spacing:.12em; text-transform:uppercase; }}
section.demo.chond {{ border-color:rgba(116,198,155,.4); }}
section.demo {{ border:1px solid var(--bd); border-radius:var(--r-lg); background:var(--bg2); padding:20px; margin:26px 0; scroll-margin-top:14px; }}
.dhead h2 {{ font-size:24px; }}
.dhead .mo {{ color:var(--mut); margin:6px 0 0; max-width:90ch; font-size:14px; }}
.cols {{ display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:26px; margin-top:18px; }}
@media (max-width:900px) {{ .cols {{ grid-template-columns:1fr; }} }}
.lb {{ display:block; font:700 10px/1 var(--font); letter-spacing:.14em; text-transform:uppercase; color:var(--dim); margin:0 0 9px; }}
.ttl {{ font-size:38px; font-weight:700; }}
.sub {{ color:var(--mut); font-size:13px; margin:8px 0 12px; }}
.pill {{ display:inline-flex; align-items:center; gap:6px; min-height:24px; padding:3px 9px; margin:0 6px 6px 0;
  border:1px solid var(--bd); border-radius:999px; font-size:11px; font-weight:700; letter-spacing:.02em; background:var(--surf); }}
.pill .d {{ width:6px; height:6px; border-radius:50%; background:currentColor; }}
.pill.done {{ color:var(--ok); }} .pill.run {{ color:var(--warn); }} .pill.bad {{ color:var(--bad); }} .pill.acc {{ color:var(--acc); }}
.grid {{ display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }}
@media (max-width:640px) {{ .grid {{ grid-template-columns:repeat(2,minmax(0,1fr)); }} }}
.card {{ display:block; text-decoration:none; color:inherit; border:1px solid var(--bd); border-radius:var(--r);
  background:var(--surf); padding:9px; }}
.card:hover {{ border-color:var(--acc); }}
.card .th {{ display:block; aspect-ratio:2/3; border-radius:4px; background:linear-gradient(160deg,var(--surf3),var(--surf2));
  display:grid; place-items:center; margin-bottom:9px; }}
.card .th i {{ font-style:normal; font-size:20px; opacity:.5; }}
.card h3 {{ font-size:14px; font-weight:600; line-height:1.4; min-height:2.8em; }}
.card:hover h3 {{ color:var(--acc); }}
.card .au {{ display:block; color:var(--mut); font-size:12px; margin-top:2px; }}
.card .meta {{ display:block; color:var(--dim); font-size:11px; margin-top:6px; }}
.card .meta b {{ color:var(--txt); }}
.ui {{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; }}
.btn {{ display:inline-flex; align-items:center; min-height:36px; padding:0 14px; border-radius:var(--r);
  border:1px solid var(--bd2); background:var(--surf); color:var(--txt); font:600 13px/1 var(--font); }}
.btn.pri {{ background:var(--acc); border-color:var(--acc); color:#1a1113; }}
.btn.gh {{ background:transparent; color:var(--mut); }}
.nav {{ display:flex; gap:14px; flex-wrap:wrap; width:100%; margin-top:6px; padding-top:10px; border-top:1px solid var(--bd); }}
.nav a {{ color:var(--mut); text-decoration:none; font-size:13px; }}
.nav a.on {{ color:var(--txt); font-weight:600; border-bottom:2px solid var(--acc); padding-bottom:2px; }}
.fld {{ display:block; width:100%; margin-top:10px; }}
.fld .fl {{ display:block; font:700 10px/1 var(--font); letter-spacing:.12em; text-transform:uppercase; color:var(--dim); margin-bottom:6px; }}
.fld .inp {{ display:block; border:1px solid var(--bd2); background:var(--surf); border-radius:var(--r); padding:9px 11px; font:400 14px/1.4 var(--font); }}
.fld .hint {{ display:block; color:var(--dim); font-size:12px; margin-top:5px; }}
/* §1.41 — số đo trang đọc thật đổi: cột --rd-w 720 → 680px (đo lại bằng ký tự/dòng),
   và line-height trang đọc ÁP là 1.85 (RD_DEF.line; token --rd-line 1.8 trong cz.css chỉ
   là giá trị trước khi JS chạy). Khối này tự nhận là "đúng số đo trang đọc thật" nên
   phải theo, không thì bản so chữ đo dòng dài hơn trang thật ~6%. */
.doc {{ background:#121110; border:1px solid var(--bd); border-radius:var(--r); padding:22px 24px; max-width:680px; }}
.doc p {{ margin:0 0 1.05em; font-family:var(--font-head); font-size:18px; line-height:1.85; color:#d9d5cf; }}
.doc i {{ font-style:italic; }}
.doc .chu {{ font-family:var(--font); font-size:12px; color:var(--dim); border-top:1px solid var(--bd); padding-top:10px; margin:0; }}
table {{ border-collapse:collapse; width:100%; font-size:13px; }}
th,td {{ text-align:left; padding:8px 10px; border-bottom:1px solid var(--bd); vertical-align:top; }}
th {{ font:700 10px/1.4 var(--font); letter-spacing:.12em; text-transform:uppercase; color:var(--dim); }}
.note {{ border-left:2px solid var(--acc); padding:2px 0 2px 14px; color:var(--mut); font-size:14px; margin:14px 0; }}
</style>
</head>
<body>
<main>
  <div class="hdrbar">
    <span class="kick">ssochuz · mockup chọn font</span>
    <h1 style="font-size:34px;margin-top:10px">Đổi font cho trang — so trên nội dung thật</h1>
    <p class="lede">Mỗi khối dưới đây dùng <b>đúng một nội dung</b>: tiêu đề truyện thật trong <code>data/registry.json</code>, đoạn văn thật trong chương 1 của <i>Bake Love Feelings</i> (văn tiếng Việt đậm dấu), và các nhãn/nút/huy hiệu thật của giao diện. Chỉ có font là đổi, nên so sánh là ngang giá.</p>
    <p class="lede"><b>Vì sao đáng đổi:</b> trang đang để tiêu đề và trang đọc rơi vào font serif <b>của hệ điều hành</b> — macOS ra Iowan Old Style, Windows ra Palatino Linotype/Georgia, Android ra Noto Serif. Ba máy ba kiểu chữ, và mấy font hệ đó <b>không đủ bộ dấu tiếng Việt</b>, nên ký tự thiếu sẽ bị vay từ font khác ngay giữa từ (chữ nhảy nét, lệch chân chữ). Trong khi đó nội dung chương là văn tiếng Việt: riêng đoạn mẫu 430 ký tự đã có <b>hàng trăm</b> chữ cái mang dấu.</p>
    <p class="lede">Đã đo bằng <code>fontTools</code> trên chính tệp woff2 sẽ phát hành: mọi ứng viên dưới đây phủ <b>103/103</b> mã tiếng Việt mà trang cần (Lora thiếu mỗi ký tự <code>₫</code> — trang không dùng ₫ lần nào). Tất cả đều giấy phép <b>OFL-1.1</b>, tự host như Be Vietnam Pro đang làm, không gọi ra Google Fonts.</p>
    <div class="toc"><span class="lb" style="width:100%">Chữ tiêu đề + trang đọc (serif)</span>{TOC_S}</div>
    <div class="toc"><span class="lb" style="width:100%">Chữ giao diện (sans)</span>{TOC_N}</div>
  </div>

  <h2 style="font-size:22px;margin:34px 0 4px">A · Chữ tiêu đề và trang đọc</h2>
  <p class="lede">Token đổi là <code>--font-head</code> — nó quyết tiêu đề trang, tên truyện trong thẻ, và <b>toàn bộ chữ trong trang đọc</b> (<code>--rd-font: var(--font-head)</code>).</p>
  {serif_html}

  <h2 style="font-size:22px;margin:40px 0 4px">B · Chữ giao diện</h2>
  <p class="lede">Token đổi là <code>--font</code> — nhãn, nút, meta, ô nhập, menu. Tiêu đề trong các khối này vẫn giữ serif hệ thống để anh thấy cặp đôi của chúng.</p>
  {sans_html}

  <h2 style="font-size:22px;margin:40px 0 4px">Bảng so sánh</h2>
  <table>
    <tr><th>Font</th><th>Vai</th><th>Phủ dấu Việt</th><th>Tải thêm (400+600+700+italic, đã tách bộ việt/latin)</th><th>Chất chữ</th></tr>
    <tr><td>Serif hệ thống (hiện tại)</td><td>tiêu đề + đọc</td><td><b>thiếu</b> — vay font giữa từ</td><td>0 kB</td><td>đổi theo máy, không kiểm soát được</td></tr>
    <tr><td>Lora</td><td>tiêu đề + đọc</td><td>102/103 (thiếu ₫)</td><td>106 kB</td><td>ấm, hơi thư pháp, đọc dài tốt</td></tr>
    <tr><td>Literata</td><td>tiêu đề + đọc</td><td>103/103</td><td>104 kB</td><td>vẽ riêng cho sách điện tử, x-height cao</td></tr>
    <tr><td>Newsreader</td><td>tiêu đề + đọc</td><td>103/103</td><td>114 kB</td><td>báo chí, tương phản rõ, hợp "tạp chí in"</td></tr>
    <tr><td>Source Serif 4</td><td>tiêu đề + đọc</td><td>103/103</td><td>106 kB</td><td>trung tính, gọn, an toàn</td></tr>
    <tr><td>Fraunces</td><td>tiêu đề (đọc được)</td><td>103/103</td><td>100 kB</td><td>cá tính nhất, soft-serif có optical size</td></tr>
    <tr><td>system-ui (hiện tại)</td><td>giao diện</td><td>đủ trên Win/mac/Android</td><td>0 kB</td><td>đúng "app", không có bản sắc riêng</td></tr>
    <tr><td>Be Vietnam Pro</td><td>giao diện</td><td>103/103 + ₫</td><td><b>0 kB</b> (đã host sẵn)</td><td>vẽ riêng cho tiếng Việt, dấu không chạm nhau</td></tr>
    <tr><td>Inter</td><td>giao diện</td><td>103/103</td><td>115 kB</td><td>chuẩn UI, nét đều, hơi lạnh</td></tr>
    <tr><td>Lexend</td><td>giao diện</td><td>103/103</td><td>59 kB (không có italic)</td><td>rộng, dễ đọc hiểu nhất</td></tr>
  </table>
  <p class="note">Số kB là dung lượng woff2 THẬT đã đo trên tệp tải về từ <code>@fontsource</code> (npm), cộng cả bộ <code>vietnamese</code> lẫn <code>latin</code>. Máy Việt chỉ tải bộ vietnamese (~12 kB/độ đậm) nếu chữ không có ký tự latin lạ — cơ chế <code>unicode-range</code> y hệt Be Vietnam Pro đang chạy. Font <b>không</b> bị tính vào ngân sách payload của <code>audit_a11y.mjs</code> (chỉ đếm HTML/CSS/JS), nhưng vẫn là byte người đọc phải tải nên ghi rõ ở đây.</p>
  <h2 style="font-size:22px;margin:40px 0 4px">Đã chốt (2026-11-26)</h2>
  <p class="lede"><b>--font-head = Literata</b> · <b>--font = Be Vietnam Pro</b> · áp dụng cả trang công khai lẫn trang đọc (đổi token trong <code>src/cz.css</code> nên mọi trang hưởng cùng lúc). Hai khối có huy hiệu xanh ở trên nạp thẳng tệp đang phát hành trong <code>assets/fonts/</code>, tức anh đang nhìn đúng chữ người đọc sẽ thấy.</p>
  <table>
    <tr><th>Quyết định</th><th>Số đo</th><th>Vì sao</th></tr>
    <tr><td>Literata bản VARIABLE thay vì 3 độ đậm tĩnh</td><td>62 kB thay vì 79 kB</td><td>rẻ hơn mà còn vẽ ĐÚNG 650/750 (48 lần trong CSS); bản tĩnh thì 650 bị làm tròn lên 700</td></tr>
    <tr><td>Nghiêng chỉ lấy nét tĩnh 400 + 700</td><td>54 kB thay vì 64 kB (nghiêng variable)</td><td>trang chỉ dùng hai cỡ nghiêng đó: <code>&lt;em&gt;</code> trong văn 250 lần, <code>&lt;strong&gt;&lt;em&gt;</code> 26 lần — đo trên 1.283 chương</td></tr>
    <tr><td>Thêm nét 700 cho Be Vietnam Pro</td><td>+34 kB</td><td>59 chỗ font-weight:700 của chữ giao diện; không có nét thật thì chữ bị hạ nét hoặc bị vẽ đậm giả</td></tr>
    <tr><td>KHÔNG tải nét 800</td><td>tiết kiệm 34 kB</td><td>luật ghép font của CSS với đích 800 chọn nét 700 THẬT; khác biệt 700/800 ở nhãn 10px không đáng tiền</td></tr>
    <tr><td>KHÔNG tải bộ latin-ext</td><td>tiết kiệm 42 kB</td><td>chỉ để phủ <code>ā</code> (U+0101) — đúng 1 lần trong 1.283 chương, ở tên bính âm “Luó Hàng Guān”; ký tự đó rơi về Georgia/Palatino trong stack dự phòng</td></tr>
    <tr><td>Font KHÔNG vào PRECACHE của sw.js</td><td>tiết kiệm 248 kB mỗi lần cài</td><td>mọi GET cùng origin đã đi qua <code>swr()</code> nên font được cất vào kho shell ở lần vẽ đầu; cộng <code>immutable</code> trong <code>_headers</code> thì lúc tăng CZ_SW_VER vẫn không phải tải lại</td></tr>
    <tr><td>Be Vietnam Pro 500 có đáng giữ?</td><td>34 kB</td><td>giữ: 10 chỗ font-weight:500, và tệp đã nằm trên đĩa từ trước</td></tr>
  </table>
  <p class="note">Tổng dung lượng font nay là <b>248 kB</b> (Literata 116 + Be Vietnam Pro 132), trước đó 99 kB. <code>tests/t_fonts.js</code> giữ mười một điều của quyết định này thành kiểm thử, trong đó có việc <b>unicode-range phải phủ mọi ký tự văn bản thật trong data/book</b> — thêm một chương dùng dấu lạ mà quên bộ ký tự là đỏ ngay.</p>
  <p class="note"><b>§1.41 đã làm nốt phần trang quản trị.</b> Bản mockup này từng ghi rằng <code>/admin</code> KHÔNG đổi trong đợt chọn font: nó không nạp <code>cz.css</code> mà tự định nghĩa <code>--font:'Inter'</code>, <code>--head:'Fraunces'</code> và vẫn nạp CSS của Google Fonts — tức còn một request ra host ngoài, ngược với lý do r94 bỏ <code>@import</code> ở trang công khai. Nay admin dùng đúng hai họ đã chốt ở trên, khai trong <code>admin-fonts.css</code> — bản <code>@font-face</code> mà <code>tools/build_site.mjs</code> bóc từ <code>src/cz.css</code> lúc build, nên chỉ có MỘT nguồn chữ, đổi font bên trang công khai là admin tự theo. Nhờ đó web không còn tài nguyên chữ nào bên ngoài và CSP bỏ được hai host của Google; <code>tests/t_fonts.js</code> nhóm 6 quét cả cây để giữ điều đó.</p>
  <p class="note">Tệp font ỨNG VIÊN trong <code>mockup/fonts/</code> là bản xem trước, không nằm trong git (<code>.gitignore</code>); tải lại bằng <code>python3 tools/fetch_preview_fonts.py</code> rồi sinh lại trang này bằng <code>python3 tools/gen_font_mockup.py</code>. Không tải thì các khối ứng viên hiện bằng font dự phòng, còn hai khối đã chốt vẫn đúng.</p>
</main>
</body>
</html>
'''
open('mockup/ssochuz-font-mockup.html', 'w', encoding='utf-8').write(page)
print('đã sinh mockup/ssochuz-font-mockup.html ·', len(page)//1024, 'kB ·',
      page.count('@font-face'), '@font-face ·', page.count(chr(34)+'chon'+chr(34)), 'huy hiệu ĐÃ CHỌN')
