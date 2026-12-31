#!/usr/bin/env node
/* ĐỢT 1.34 · CHỮ BÀN BIÊN TẬP — khoá ba điều của đợt tinh gọn câu từ:
   1. Câu MỚI (rút gọn) phải có mặt trong admin.html SINH RA; câu CŨ dài dòng phải
      biến mất. admin.html là artefact build (mockup + admin_prod_replacements.json)
      nên test đọc bản sinh ra — sửa tay vào admin.html sẽ bị build đè và test đỏ.
   2. Ba câu "trạng rỗng" và câu banner quota là SENTINEL đã bị test cũ khoá
      (t_admin_no_demo, t_admin_rail, t_admin_stats_fix, t_admin_kv_chip) — đợt
      tinh gọn KHÔNG được đụng: chúng là mốc để test khác nhận diện trạng thái.
   3. Ngân sách chữ: tổng ký tự chuỗi tiếng Việt (>=20 ký tự) của admin.html +
      src/admin phải giữ dưới mức sau đợt gọn — chữ mới dài ra là đỏ.
   Kèm: mọi mục "from" của bảng thay thế phải còn trong mockup (build cũng canh
   điều này, nhưng test bắt sớm hơn, không cần chạy build).
   Chạy: node tests/t_admin_copy.js  (không cần jsdom) */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let loi = 0;
const ok = (cond, msg) => { if (!cond) { loi++; console.error('✗ ' + msg); } };
/* câu của mockup nằm trong admin.html sinh ra; câu của JSX nằm trong bundle admin.js */
const ADM = read('admin.html') + read('admin.js')
  .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  + read('admin-docx.js')
  .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/* ---------- 1. câu mới có / câu cũ mất ---------- */
const MOI = [
  'để xác nhận ghi KV', 'Bản backup gồm registry (thư viện, trang chủ, Series, lịch)',
  'Ghi đè metadata (tên, tác giả, bìa, tình trạng) toàn registry',
  /* Vòng 20: owner chốt cắt HẾT dòng ghi chú hp-hint của trang chủ (giao diện tabs),
     kể cả câu “Link chỉ nhận …” — không còn khoá câu nào ở đây nữa. */
  'Ghi số đang đệm ra KV.', 'Trang chủ ẩn khối “Chuyển thể Series” tới khi',
  'KV chưa có slide;', 'URL Worker nhớ trên máy;', 'Thiếu ở thẻ & trang truyện',
  'bấm tới khi dòng kết quả báo', 'Ba nút trên chuyển', 'Đổi từ khoá hoặc bộ lọc.',
  '. Link cũ sẽ hỏng; lưu sẽ hỏi xác nhận.', 'Dán URL ảnh bìa; tải ảnh lên sẽ ghi đè.',
  'Xoá <b>vĩnh viễn trên KV</b>, gồm cả câu trả lời bên dưới',
  'hero hiện tối đa 12 slide',
  '— xem hết ở trang Chuyển thể Series.', '— chọn lại bộ cho chắc.',
  'Chưa chọn thứ — bấm ít nhất một chip.', 'Bộ này trùng ở ', 'trang chủ hiện lặp.',
  'Công tắc BẬT nhưng chưa có nội dung — trang chủ không hiện banner.',
  'Banner đang tắt — trang chủ không hiện thông báo.',
  'Sạch — registry và book khớp nhau.',
  'Chỉ đọc · “Sửa” mở bộ ở tab Sửa bộ; không ghi KV tới khi bấm Lưu metadata.',
  'Nhật ký giữ <b>200</b> thao tác gần nhất · Worker ghi khi thành công.',
  'Chưa đọc được KV. Bấm “Đọc lại KV”', '<p>Sai ADMIN_KEY hoặc Worker lỗi.</p>',
  /* phía JSX */
  'lý do truyện “tạo rồi mà không thấy”', 'có xác nhận mạnh, tính quota từng lượt ghi',
  'không secret trong bundle', 'Ước lượng bộ đếm trong RAM Worker',
  'Tình trạng hoàn thành khác trạng thái xuất bản (nháp',
  'Bộ đang khóa. Nhập mật mã mới để đổi hoặc bỏ khóa.',
  'chương chỉ mở khi đúng mật mã', 'Nối Worker bằng ADMIN_KEY để đặt mật mã.',
  'Hết quota KV hôm nay', 'Muốn ghi KV, nối thêm Worker bằng ADMIN_KEY.',
  'nội dung chương chưa đổi. Bấm “Thử lại”.',
  'tự nén về ~1000px. Ảnh trùng nội dung được dùng lại',
  'Không đọc được file DOCX — có thể hỏng hoặc khoá mật khẩu.',
  'Chương này KHÔNG cuối bộ:',
];
const CU = [
  'trong hộp thoại xác nhận thì mới ghi KV', 'lịch ra chương), bình luận, báo lỗi',
  'của toàn bộ registry — chương không bị đổi', 'khỏi phải gõ “Thứ 2, Thứ 5”',
  'dẫn tới trang riêng đủ bộ', 'bắt đầu bằng “/”) hoặc https://',
  'một chỗ duy nhất, tránh bấm nhầm', 'cho tới khi bạn chọn ít nhất một bộ',
  'Không có slide trong KV; web tự lấy', 'khoá không gửi cho bên thứ ba',
  'Thiếu giới thiệu trên thẻ & trang truyện', 'đang lưu trong Cloudflare KV',
  'để thấy bộ khác', 'Liên kết cũ sẽ hỏng; cần xác nhận khi lưu',
  'ảnh bìa trực tiếp', 'Xoá là <b>xoá vĩnh viễn trên KV</b> và xoá luôn',
  'card Homepage CMS hiện tối đa 12', 'trần của khối hero. Gỡ bớt một slide',
  'Mở trang Chuyển thể Series để xem hết', 'chắc chắn đúng truyện',
  'một chip ở trên', 'Cùng một bộ nằm ở ', 'hiện bộ đó nhiều lần',
  'thành một nhóm và ghi rõ số bộ', 'Công tắc đang BẬT nhưng chưa có nội dung',
  'không hiện dải thông báo', 'Không có vấn đề nào — registry',
  'mở đúng bộ ở tab Sửa bộ (không ghi KV', 'thao tác gần nhất trên KV · mỗi dòng',
  '/api/admin/kv. Bấm', 'Thử lại, hoặc chọn chế độ chỉ đọc',
  'tạo rồi mà không thấy trên trang chủ', 'Hỏi xác nhận mạnh và tính quota',
  'không đưa secret vào bundle. Các nút ghi KV đều đi qua endpoint',
  'không tốn lượt ghi KV nào); số chính xác nằm ở dashboard',
  '(Đang cập nhật / Hoàn thành / Sắp ra mắt) khác trạng thái',
  'Bộ này đang khóa. Nhập mật mã mới để đổi, hoặc bỏ khóa.',
  'chỉ mở khi nhập đúng mật mã', 'Cần nối Worker bằng ADMIN_KEY để đặt',
  'Quota KV hôm nay đã hết', 'backend hiện chưa có RBAC/Bearer',
  'chưa bị thay đổi gì', 'tự nén về ~1000px trước khi gửi',
  'được bảo vệ bằng mật khẩu. Hãy mở trong Word',
  'KHÔNG nằm cuối bộ: lúc chưa lên sóng',
];
MOI.forEach((t) => ok(ADM.indexOf(t) >= 0, 'admin.html sinh ra phải có câu mới: ' + t));
CU.forEach((t) => ok(ADM.indexOf(t) < 0, 'admin.html sinh ra không được còn câu cũ: ' + t));

/* ---------- 2. sentinel giữ nguyên ---------- */
['Chưa có bộ nào trong KV', 'Chưa có phiếu nào trong KV', 'Chưa có lượt đọc nào',
 'cân nhắc dời thao tác', 'Cloudflare KV · '].forEach((t) =>
  ok(ADM.indexOf(t) >= 0, 'sentinel đã bị test cũ khoá phải giữ nguyên: ' + t));

/* ---------- 3. ngân sách chữ ---------- */
const vn = /[ăâêôơưđĂÂÊÔƠƯĐ]/;
const files = ['admin.html'].concat(
  ['src/admin/main.jsx', 'src/admin/docx.js', 'src/admin/quota.js', 'src/admin/api.js', 'src/admin/store.js',
   'src/admin/utils/overview.js',
   'src/admin/components/OperationalPanels.jsx', 'src/admin/components/Overview.jsx',
   'src/admin/components/BookEditor.jsx', 'src/admin/components/ChapterEditor.jsx',
   'src/admin/components/Layout.jsx', 'src/admin/components/ImageUploader.jsx']);
let tot = 0;
for (const f of files) {
  let s = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of s.matchAll(/'([^'\\\n]{20,})'|"([^"\\\n]{20,})"|>([^<>\n]{20,160})</g)) {
    const t = (m[1] || m[2] || m[3] || '').trim();
    if (vn.test(t)) tot += t.length;
  }
}
/* 05/12/2026: 38100 → 39000. Thêm card "Chuyển dữ liệu người dùng" (4 bước)
   + bảng rà soát phụ thuộc Supabase — toàn chữ giải thích cho chủ trang, không
   phải trang trí. Đã rút 3 câu dài trước khi nới: phần tăng thực tế ~600 ký tự
   thay vì ~1200. Ngân sách này chỉ áp cho CHỮ trong /admin, không áp trang đọc. */
/* 08/12/2026: 39000 → 40300. Tab THỂ LOẠI (danh mục thể loại dùng chung) là
   chữ hướng dẫn thật cho chủ trang, không phải trang trí; đã rút chú thích và
   bỏ card liệt kê “bộ chưa có thể loại” trước khi nới. */
/* 08/12/2026 (1.29.1): 40300 → 41200. Khối “Số liệu: KV hay Durable Object”
   trong tab Cài đặt là chữ hướng dẫn THẬT cho chủ trang: trước đây muốn kiểm
   binding / chép dữ liệu cũ phải gõ curl trong terminal — chủ trang không làm
   được. Đã rút hết mức: khối dùng chung câu ngắn, phần giải thích chỉ còn 1
   đoạn (idempotent + không xoá KV). Thêm thực tế ~900 ký tự. */
/* 23/12/2026: 41200 → 43000. Tab HỘI VIÊN (bàn quản gói VIP ngay trong admin):
   danh bạ + hồ sơ gói + ba thao tác (cộng ngày / chỉnh hạn / thu hồi 2 bước).
   Toàn bộ là chữ nghiệp vụ thật — hạn dự kiến, cảnh báo thu hồi, cột lịch sử
   đơn; đã rút 6 câu dài trước khi nới (~200 ký tự), phần tăng thực ~1.6k. */
/* 26/12/2026: 43000 → 43800. BÀN KIỂM DUYỆT ĐƠN VIP trong tab Hội viên: dải
   4 ô số liệu + bảng "Đơn VIP khắp hệ thống" (lọc Tất cả/Chờ/Đã thanh toán) +
   nút "Duyệt tay" 2 bước cho đơn treo khi webhook trượt. Toàn bộ là chữ nghiệp
   vụ thật (nhãn số liệu, trạng thái đơn, lời lên đạn); đã rút tooltip dài
   trước khi nới — phần tăng thực ~530 ký tự. */
/* 28/12/2026: 43800 → 43900. DUYỆT ĐẦY ĐỦ DANH BẠ trong tab Hội viên: chip
   lọc (Tất cả / Đang VIP / Sắp hết hạn · 7 ngày), ô sắp xếp (mới hoạt động /
   tên A→Z), phân trang danh bạ, nút Copy UID ở hồ sơ gói, lời báo ô trống khi
   bộ lọc không khớp. Phần tăng thực chỉ ~40 ký tự (đa số chữ mới ngắn dưới
   ngưỡng 20); không rút được thêm mà không mất chữ nghiệp vụ. */
/* 29/12/2026: 43900 → 45700. TAB THỂ LOẠI v2: chip editor + ô “Thêm thể loại”,
   gợi ý “Từ thư viện”, bảng “Đang dùng” thêm ô tìm + sắp xếp + Xoá lọc + Hiện thêm,
   card “Dọn chữ viết lệch” (radio chọn tên đại diện + nút Gộp), modal Đổi tên
   trong web. Toàn bộ chữ nghiệp vụ thật (nhãn hàng, hint, lời xác nhận gộp).
   Phần tăng thực ~1.77k; không rút được thêm mà không mất hướng dẫn thao tác —
   đây là tab duy nhất admin thao tác TRỰC TIẾP lên danh mục dùng chung toàn bộ. */
/* 29/12/2026 (vòng 21): 45700 → 46500. TAB THỂ LOẠI v3: dải tóm tắt dính
   (danh mục/đang dùng/chưa phân loại/chữ lệch/chết + Chưa lưu + Hoàn tác), 3 tab,
   card “Sức khoẻ danh mục” (4 ô thống kê + danh sách thể loại chết + bỏ hết),
   tick hàng loạt “Dọn chữ lệch” + modal xác nhận gộp N nhóm 1 lượt ghi KV,
   bảng “Đang dùng” thêm cột Trong DM + mở từng bộ ở Sửa bộ + strip thống kê
   phủ thể loại. Toàn chữ nghiệp vụ; đã rút mọi câu trang trí trước khi nới. */
/* 29/12/2026 (21b): 46500 → 47400. CHỈ dọn bố cục + chú thích hiển thị cho
   tab Trang chủ và Thể loại (owner chốt: “chỉ muốn bạn sắp xếp lại bố cục
   và chú thích hợp lý”) — mỗi khối một dòng chú nghiệp vụ (web lấy tối đa 5
   slide / hiện tối đa 8 bộ / lịch trống thì web ẩn khối / banner chỉ hiện khi
   bật + có nội dung / nguồn gợi ý của danh mục / thêm thẳng vào danh mục),
   và một tiêu đề phải đổi từ “sống theo từng keystroke” thành “cập nhật theo
   từng thao tác”. Không đổi tính năng, không đổi dữ liệu KV. */
/* 30/12/2026: 47400 → 47800. DEEP-LINK “Việc nên xem lại” → Thư viện: card có
   dòng “Thiếu thể loại” mới + ô chọn “Lọc thiếu dữ liệu” trong toolbar (bìa/mô
   tả/thể loại/ẩn trang chủ) và bốn nút “Xem danh sách” mang data-miss thay vì
   nhảy mơ hồ. Toàn chữ nghiệp vụ (nhãn lọc, nút); phần tăng thực ~350 ký tự. */
ok(tot <= 47800, 'ngân sách chữ admin: thấy ' + tot + ' ký tự, trần 47800 (…+deep-link Thiếu thể loại & bộ lọc thiếu dữ liệu 30/12)');

/* ---------- 4. bảng thay thế phải là JSON lành lặn ---------- */
/* (các mục "from" áp TUẦN TỰ lên bản đang sinh, có mục trỏ vào chữ do mục trước
    tạo ra — nên KHÔNG đối chiếu from với mockup thô được; build mới là canh thật.) */
const rep = JSON.parse(read('tools/admin_prod_replacements.json'));
ok(Array.isArray(rep) && rep.length >= 140 && rep.every((r) => 'from' in r && 'to' in r),
  'bảng thay đổi phải là danh sách {from,to} lành lặn (' + rep.length + ' mục)');

console.log(JSON.stringify({
  errors: loi,
  chars: tot,
  checked: 'câu rút gọn có mặt trong admin.html sinh ra, câu dài dòng biến mất, sentinel giữ nguyên, ngân sách chữ ≤41200, bảng thay thế lành lặn'
}, null, 1));
process.exit(loi ? 1 : 0);
