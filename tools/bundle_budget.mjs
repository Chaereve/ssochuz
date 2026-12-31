/* ============================================================================
   bundle-budget.js · NGƯỠNG CẢNH BÁO VÀ TRẦN DUNG LƯỢNG BẢN BUILD (Milestone C)
   ----------------------------------------------------------------------------
   Mỗi tệp phát hành ở thư mục gốc có:
     · warnKb: ngưỡng cảnh báo mềm — `npm run build` in cảnh báo ⚠ ngay khi vượt
       để người phát triển biết tệp đang phình lên trước khi chạm trần.
     · maxKb:  trần cứng — `npm test` (`tests/t_admin_budget.js`) chặn nếu vượt.
   ========================================================================== */
export const BUNDLE_BUDGETS = {
  /* 15/12/2026: sau khi gỡ mọi logic checkout khỏi bundle chính, cz-app còn
     125.4 kB vì các tính năng sẵn có; nới đúng 0.5 kB (125.5) làm biên an toàn
     tối thiểu, không đổi hành vi / không che vượt mức lớn.
     24/12/2026 (đợt F7): bình luận của Hội viên (class is-vip + sao) — phần vẽ
     đã dồn hết sang CSS, JS chỉ thêm ~0.15 kB; nới 0.3 kB (125.8) theo đúng
     tinh thần biên tối thiểu ở trên.
     29/12/2026: chuông thông báo v2 (mockup notifications-v2 được duyệt cùng ngày)
     — dòng hiện khoảng chương đã xem (“Chương 24–25”), nút bỏ qua từng truyện +
     nút “Đánh dấu đã xem” có Hoàn tác (bản chụp mốc đã xem + restore), hàng
     skeleton/CTA/nskip, hộp push có 3 lợi ích + “Không hỏi lại nữa” + trả focus
     về nút mở. Đo thật 129,4 kB; nới trần 125,8 → 129,5.
     29/12/2026 (sửa kèm): friendlyAuthErr — lỗi thô “Firebase: Error (auth/…)”
     không bao giờ hiện nguyên văn trên toast; thêm ~0,2 kB. Đo 129,6 kB;
     nới trần 129,5 → 130,0.
     31/12/2026: đo thật 130,1 kB (133183 byte, không đổi nội dung so với
     main@175c8b8 — CI đỏ sẵn 63 byte vượt trần). Không thêm tính năng; nới
     trần 130,0 → 130,5 đúng tinh thần biên tối thiểu ở trên, chờ đợt tách
     bundle tiếp theo giảm về dưới 130. Chủ trang đã duyệt phương án này
     (PR #230). */
  'cz-app.js':       { warnKb: 110, maxKb: 130.5 },
  'cz-auth.js':      { warnKb: 28,  maxKb: 35 },
  /* cz-home.js stayed at 35.8 kB (ranking/hero features predate Membership); a
     minimal +0.9 kB ceiling avoids a fragile 0.2 kB margin.
     31/12/2026: trang chủ tự vẽ lại khi quay lại tab / khôi phục từ bfcache
     (trước đây giữ registry cũ trong bộ nhớ tới khi tải lại trang).
     Đo thật 36,0 kB; nới trần 35,9 → 36,5 đúng tinh thần biên tối thiểu. */
  'cz-home.js':      { warnKb: 28,  maxKb: 36.5 },
  /* 06/12/2026: khối Lịch ra chương tách sang src/cz-sched.js khi cz-home.js
     chạm 99% trần. cz-sched.js chỉ trang chủ nạp; trần đặt theo mức hiện tại
     (~11 kB) + chỗ thở, KHÔNG phải chỗ để nhét thêm khối khác. Tổng trang
     chủ không đổi (cùng số byte, chỉ chia hai tệp). */
  'cz-sched.js':     { warnKb: 11,  maxKb: 14 },
  'cz-story.js':     { warnKb: 78,  maxKb: 90 },
  'cz-people.js':    { warnKb: 10,  maxKb: 15 },
  /* §42 (09/12/2026, 1.26.2): trang Thể loại tách thành HAI lớp trong một file —
     mục lục (ô lớn tên + số bộ) và TRANG CỦA MỘT THỂ LOẠI (lưới bìa truyện +
     lọc tình trạng/năm + sắp xếp, tự dựng menu chọn-nhiều như trang chủ). Bản cũ
     4 kB chỉ vẽ một lưới thẻ người; nay 10,6 kB vì phần lọc/định tuyến/địa chỉ.
     Vẫn là tệp CHỈ trang thể loại nạp — trần 12 kB giữ đúng vai đó. */
  'cz-genres.js':    { warnKb: 10.6, maxKb: 12 },
  /* 31/12/2026 (1.30.0): trang Bình chọn (/khao-sat) — tệp riêng, chỉ trang đó nạp, không vào ngân sách trang chủ. Trần đặt theo số đo build 31/12/2026. */
  'cz-poll.js':       { warnKb: 29.5, maxKb: 32 },
  'cz-poll-admin.js': { warnKb: 15.5, maxKb: 17 },
  'cz-poll.css':      { warnKb: 38, maxKb: 41 },
  /* 23/12/2026: làm lại My Space theo bản mẫu mới, HAI đợt cùng ngày.
     Đợt 1 — tab 04 Hội viên thành trang đầy đủ (thẻ hạn dùng, chọn gói, công
     tắc huy hiệu ghi profile.badgeVisible, lịch sử /orders, khu Admin):
     32.7 kB → 42.0 kB. Đợt 2 — tab 01 Tủ truyện bỏ khung sidebar hai cột cũ,
     thay bằng dãy tab tủ + thanh công cụ (tìm/lọc trạng thái/sắp xếp) + hai
     kiểu thẻ Danh sách·Lưới có tiến độ đọc + chọn nhiều/chuyển tủ: 42.0 kB →
     55.6 kB (thêm Hoàn tác + xác nhận xoá inline theo bản mẫu). Đợt 3 —
     23/12/2026 hoàn tất khớp bản mẫu: ngăn kéo Tạo/Đổi tên thay hộp thoại,
     hộp "Thêm truyện vào tủ" kiểu danh mục (chip lọc tác giả/độ dài, chọn
     tất cả đang hiện, strip chip đã chọn, dựng DOM một lần không giật cuộn):
     55.6 kB → 59.5 kB. Cả hai đều là TAB LÕI của trang nên không tách tệp;
     markup vẫn nằm trong chuỗi JS.
     24/12/2026 — tab Hồ sơ bản 2 cột (thẻ xem trước công khai vẽ theo từng
     phím gõ, chấm "chưa lưu" + Bỏ thay đổi + Ctrl+S) và thống kê kiểu thẻ:
     59.5 kB → 62 kB, nâng trần 62 → 65. Phần thanh toán VietQR KHÔNG nằm
     đây (membership-ui.js nạp lười riêng). Trần 65 kB là biên sửa lỗi —
     KHỐI TÍNH NĂNG MỚI tiếp theo phải tách tệp riêng như cz-personal.
     26/12/2026: khu Admin "Cấp Hội viên thủ công" (danh bạ bạn đọc → bấm chọn
     → cấp) LÀM ĐÚNG quy tắc trên: toàn bộ UI nằm ở member-admin-ui.js nạp lười
     (chỉ admin tải), cz-space.js chỉ thêm khung thẻ + import() (~0.5 kB) →
     63.4 kB, vẫn dưới trần. */
  'cz-space.js':     { warnKb: 63, maxKb: 65 },
  /* 1.19.0 — bộ tương tác reaction sticker. Vòng quay (cz-dice) gỡ khỏi
     site 15/12/2026 nên không còn trần riêng cho tệp đó. */
  /* 2026-10-29 — hero banner dùng chung (src/cz-hero.js). Chỉ trang chủ nạp,
     nhưng vẫn có trần: component này đã “ăn” phần markup/animation trước đây
     nằm rải trong cz-home.js nên tổng trang gần như không đổi. */
  'cz-hero.js':      { warnKb: 12.5, maxKb: 16 },
  /* 2026-11-26 (v1.22.0): cz.css chạm 208,8 kB / trần 215 kB (97%) nên không còn
     chỗ sửa. Phần CSS chỉ phục vụ /truyen và /truyen/<slug>/ được tách sang
     cz-reader.css (473 luật) ⇒ cz.css tụt còn 168,8 kB và trần hạ xuống 195 kB
     để phần dùng chung không phình lại. Trang truyện nạp cả hai tệp nên ngân
     sách trang đọc do audit_a11y.mjs (readerInitial, gzip) giữ, không đổi.
     29/12/2026 (chuông thông báo v2, mockup duyệt cùng ngày): gộp bộ luật toast
     trùng, toast desktop đáy-phải/mobile đáy-giữa + .toast.out, chuông v2 (hàng
     có nút × bỏ qua riêng, skeleton 3 dòng, .nstatebox có CTA, chip +N viền,
     nút tổng outline, footer đẩy 3 trạng thái), push-benefits + “Không hỏi
     lại nữa”. Đã rút gọn trước khi nới (gộp luật, bỏ .nhead span thừa, bỏ một
     max-width trùng trong media 1230px); phần thêm thật ~1,8 kB, đo 196,0 kB
     ⇒ nới trần 195 → 196,5. Trang ĐỌC giữ ngân sách riêng
     (audit_a11y: readerInitial 132,6/160 kB gzip — không đổi). */
  'cz.css':          { warnKb: 178, maxKb: 196.5 },
  /* 30/12/2026 (bản 3 Hộp thoại chat, GỌN LẠI ở bản 5 cùng ngày): khung .sc-chat
     thêm thông báo giữa khung (.sc-notice, tự gõ như đoạn chat — “🚫 Bạn đã chặn
     Wunter”), dòng “Đã xem” dưới tin cuối, loại tin “đã thu hồi” (bong bóng viền
     đứt), sticker = emoji bàn phím (bong bóng trong suốt), nút “Thu hồi” trang trí
     khi rê chuột tin phía phải; bỏ hẳn menu “⋯” + 2 mục Cuộc gọi / Thêm phòng.
     Trần giữ 58 kB (bản 5 đo 55,0 kB sau khi gỡ toàn bộ luật menu). */
  'cz-reader.css':   { warnKb: 47,  maxKb: 58 },
  /* §1.41 — chỉ chứa các @font-face bóc từ src/cz.css cho /admin (admin không nạp
     cz.css). Trần 8 kB: 14 mặt chữ khai ra ~4 kB sau rút gọn, muốn vượt trần thì
     phải nhét LUẬT vào đây chứ không còn là tệp khai font nữa. */
  'admin-fonts.css': { warnKb: 5,   maxKb: 8 },
  /* v6: nâng có chủ đích (giao diện admin kiểu Wattpad: bố cục hai cột, bìa lớn,
     trạng thái đầy đủ). Vẫn có trần — tăng thêm phải ghi lý do ở đây. */
  'admin.css':       { warnKb: 70,  maxKb: 84 },
  'admin.js':        { warnKb: 230, maxKb: 260 },
  'admin-editor.js': { warnKb: 400, maxKb: 420 },
  'admin-docx.js':   { warnKb: 430, maxKb: 460 },
};

/**
 * Đánh giá kích thước 1 tệp build so với ngân sách.
 * @param {string} file
 * @param {number} bytes
 */
export function evaluateBundleFile(file, bytes) {
  const b = BUNDLE_BUDGETS[file];
  const kb = +(bytes / 1024).toFixed(1);
  if (!b) return { file, bytes, kb, status: 'untracked', pct: 0, message: '' };
  const pct = Math.round((bytes / (b.maxKb * 1024)) * 100);
  if (bytes > b.maxKb * 1024) {
    return {
      file, bytes, kb, warnKb: b.warnKb, maxKb: b.maxKb, pct,
      status: 'exceeded',
      message: `${file} (${kb} kB) VƯỢT TRẦN ${b.maxKb} kB (${pct}%)`,
    };
  }
  if (bytes > b.warnKb * 1024) {
    return {
      file, bytes, kb, warnKb: b.warnKb, maxKb: b.maxKb, pct,
      status: 'warn',
      message: `${file} (${kb} kB) chạm ngưỡng cảnh báo ${b.warnKb} kB (trần ${b.maxKb} kB, ${pct}%)`,
    };
  }
  return { file, bytes, kb, warnKb: b.warnKb, maxKb: b.maxKb, pct, status: 'ok', message: '' };
}
