/* Chạy toàn bộ kiểm thử giao diện (jsdom).
   Cài 1 lần:   cd tests && npm i
   Chạy:        node tests/run.js
   Mỗi bài in ra JSON; mọi khoá "errors*" phải là [] thì mới coi là đạt.
     t_config.js       cấu hình Worker (thiếu https://, thừa /, để trống)
     check_csp.mjs        CSP script-src khớp đúng inline script đang có (bỏ unsafe-inline)
     check_sitemap.mjs    sitemap.xml ≤ 90 ngày trôi (nightly KV sync)
     t_vendor_supabase.mjs supabase-js phục vụ từ vendor/, ghim 2.119.2,
                       SHA-384 khớp; CSP trang không còn jsDelivr/unpkg
     t_seed_sanitize.mjs /api/seed sanitize HTML chương như putBook
     t_deploy_config.mjs  worker/wrangler.toml + workflow deploy (biến phải nằm trong
                       [vars]; có tự deploy sau CI xanh) — lỗi chỉ lộ ra lúc deploy
     t_ci_triggers.mjs mọi workflow tự `git push` phải gọi lại `Kiểm thử` (sự kiện do
                       GITHUB_TOKEN sinh ra KHÔNG chạy workflow khác ⇒ đúng chuỗi
                       66b80e8 → 5ae5d5b → 1d9b852 vào main mà không làn nào kiểm)
     t_html.js         HTML tĩnh + _redirects (đích .html ⇒ vòng lặp ERR_TOO_MANY_REDIRECTS)
     t_space_hero.js   MY SPACE: hero "Hồ sơ của bạn" phải CĂN ĐÚNG — vòng tròn là
                       con của hộp ảnh (đồng tâm theo cấu trúc, không neo left/top cứng),
                       mọi cỡ ảnh đi qua --sp-ava, không còn .space-hero trong @media đặt
                       cột lưới; hộp thoại tủ truyện có head/body/foot (nút lưu luôn thấy
                       được) và không đặt display ngoài [open]
     t_mobile.js       MÁY NHỎ: menu mở được cả khi máy bật “giảm chuyển động”, công tắc
                       sáng/tối đổi đúng một nhịp, bộ icon Tabler được chuẩn hoá
     t_css_split.js    cz.css ↔ cz-reader.css (tách 2026-11-26): chỉ trang truyện
                       nạp tệp riêng và nạp SAU cz.css, luật chỉ-trang-truyện không
                       quay lại cz.css, 3 nhóm “gương thứ tự tầng” còn nguyên,
                       token --rd-* một nguồn, chú thích không hở
     t_wcag_tokens.js  KHOÁ SỐ ĐO TRỢ NĂNG (báo cáo WCAG 2.2): token mới phải có
                       mặt, token ma (--fg/--mono/--rd-dim) không được quay lại,
                       và TỰ TÍNH tương phản theo công thức WCAG từ src/cz.css —
                       13 cặp chữ ≥ 4.5:1, 3 cặp chữ trắng trên nền đậm ≥ 4.5:1,
                       8 cặp mép điều khiển/vòng focus ≥ 3:1 (kể cả mép hover đo
                       trên nền --surf3), 3 cặp token trang đọc ≥ 4.5:1,
                       prefers-contrast: more phải nâng thật, --fs-min ≥ 10px
     t_drag_free.js    SC 2.5.7 Dragging Movements: hộp cắt ảnh đại diện phải có
                       lối KHÔNG kéo (mũi tên dời ảnh, Shift dời nhanh, +/− thu
                       phóng, 0/Home căn giữa, khung focus được, gợi ý có nói tới
                       phím, pointerdown tự focus), thanh trượt + nút −/+ còn
                       nguyên; ô thả ảnh My Space vẫn có input type=file và
                       bấm-để-chọn; bàn biên tập 0 chỗ kéo-thả
     t_menu_keys.js    ARIA APG Menu Button cho hai menu đầu trang (#czAuthMenu
                       tài khoản, #czNotifMenu chuông): mở là focus vào mục đầu,
                       ↑/↓ vòng quanh, Home/End hai đầu, Esc đóng VÀ trả focus về
                       nút mở, Tab đóng nhưng không giữ focus; ArrowDown có
                       preventDefault; chuồng role="status" của menu chuông còn;
                       8 ô nhập hết cảnh chỉ-có-placeholder (4.1.2 / 3.3.2)
     t_dialog_apg.js   APG Dialog (Modal) cho cả 8 hộp thoại đi qua CZ.modal():
                       .box phải có aria-labelledby trỏ đúng .mh h4 (4.1.2), Tab và
                       Shift+Tab bị giam trong hộp (2.4.3 — aria-modal là lời hứa),
                       Tab giữa danh sách KHÔNG bị chặn, focus lọt ra ngoài thì kéo
                       về, Esc đóng và trả focus về nút mở; phân trang phải có
                       aria-current="page" / aria-disabled / landmark navigation;
                       1.3.5 ô tên khách có autocomplete="nickname" còn ô nội dung
                       bình luận thì KHÔNG; 3.3.1 lỗi tên trống gắn aria-invalid vào
                       ô + aria-describedby, gõ lại là bỏ đánh dấu
     t_motion_ui.js    CHUYỂN ĐỘNG & PARITY BÀN PHÍM (đợt tham khảo Open Props +
                       animate.css, đều MIT): MỌI selector .card:hover phải có bản
                       .card:focus-visible y hệt trong cùng danh sách (trừ
                       @media (hover: none) — máy chạm tắt hover nhưng GIỮ focus);
                       vòng tiến trình #toTop phải bám bo góc vuông bằng 2 lớp mask
                       với mask-composite:exclude chứ không phải border-radius:50%;
                       khung CUỐI của ndotPing/toTopLift phải là trạng thái nghỉ an
                       toàn (luật reduce ép duration .001ms và GIỮ fill-mode nên
                       khung cuối thành thứ hiện vĩnh viễn); ping là CSS thuần móc
                       vào [hidden] — JS không được tự thêm lớp hay đặt timer;
                       không token spring mới (khối Quiet motion đã làm dịu
                       --ease-spring); 0 mã màu thẳng trừ khai báo mask; và hành vi
                       --pg thật trong jsdom (50/100/0 + ngưỡng 700px)
     t_motion_ui.js    CHUYỂN ĐỘNG & PARITY BÀN PHÍM (đợt tham khảo Open Props +
                       animate.css, đều MIT): MỌI selector .card:hover phải có bản
                       .card:focus-visible y hệt trong cùng danh sách (trừ
                       @media (hover: none) — máy chạm tắt hover nhưng GIỮ focus);
                       viền #toTop kiêm đồng hồ tiến trình, MŨI TÊN ↑ không được
                       mất (từng bị xoá và 123 bài vẫn xanh); chuông gật một lần;
                       khung CUỐI keyframe phải là trạng thái nghỉ an toàn; hành vi
                       --pg thật trong jsdom
     t_chap_nopager.js DANH SÁCH CHƯƠNG KHÔNG PHÂN TRANG: 0 dấu vết
                       #chapPager/chState.page/per trong HTML·JS·CSS; gõ tìm khớp
                       300 chương thì phải in đủ 300 dòng (đo ĐÚNG nhánh phẳng —
                       nhánh từng bị cắt 24); content-visibility:auto của .cha phải
                       có contain-intrinsic-size TRÙNG KHÍT tập height kể cả trong
                       media query, lệch là thanh cuộn nhảy theo số chương
     t_lock_gate.js    CỔNG NHẬP MẬT MÃ làm lại: aria-describedby nối ô với thông
                       báo + lời nhắc; nút hiện/ẩn nằm TRONG ô nhập; ô trống phải
                       CÓ thông báo (bản cũ im lặng); mật mã sai thì ICON nút phải
                       CÒN (bản cũ gán textContent nên nuốt svg vĩnh viễn) và
                       không dùng disabled thật; lời nhắc Caps Lock; mở khoá được
     t_rd_scroll_only.js TRANG CHỈ CÒN CUỘN LIÊN TỤC: bộ máy phân trang chương (PAGES/paintPage/repaginate/rdAvail/rdPaged) và mọi nhánh mode="paged" gone khỏi nguồn; phím PageDown/PageUp không bị bắt; ngăn cài đặt mất ĐÚNG hàng "Kiểu xem" (bốn hàng kia còn); rdGet() xoá mode khỏi cấu hình lưu sẵn; CSS hết .rd-paged/.rd-scroll/#rd.cut-in; bản build hết chữ "Phân trang"
     t_people_uiux.js TRANG LỌC THEO TÁC GIẢ ĐỢT 1.42: /tac-gia/ hết là trang công
                       khai DUY NHẤT nền sáng (data-theme + theme-color khớp 7 trang
                       kia, kể cả /couple/ dùng chung cz-people.js); bỏ script đọc
                       theme và #sprog chết (vòng hero-banner đã bỏ #sprog khỏi 73
                       tệp, tệp này sót); bỏ khối <style> nội tuyến dán ở cả hai shell
                       từng ĐÈ cz.css — 1120px thắng 1180px nên bốn luật .people
                       trong stylesheet là chết — và bỏ breadcrumb --dim lệch ba trang
                       cùng dùng .crumb toàn cục; #ppSub có aria-live/aria-atomic; ba
                       nút sắp xếp aria-pressed + ?sort=az|most|new GHI LÊN URL (không
                       localStorage) kể cả link chia sẻ và ?sort= rác; tách nhóm theo
                       NGƯỠNG DỮ LIỆU nên /couple/ (không ai tới 3 bộ) tự phẳng, tiêu
                       đề nhóm ẩn khi cả nhóm bị lọc hết; bìa xếp lớp min(3, số bộ)
                       thay vì 1 bìa cho cả 40 thẻ; thẻ MỘT bộ nêu TÊN bộ đó thay vì
                       “1 truyện · 1 hoàn thành”; ?q= lạ hiện đúng chuỗi trong ô lọc,
                       có nút xoá, và không còn hai thông báo ngược nhau cùng lúc;
                       ⌘K/Ctrl K và “/” bắt ở pha CAPTURE trên window nên trỏ vào ô
                       lọc của trang chứ không mở ô tìm kiếm toàn site, còn chữ trong
                       <kbd> để mountShell() viết lại theo nền tảng chứ KHÔNG tự đoán
                       lại (đoán lại là nguồn sự thật thứ hai, lệch cả regex lẫn thứ tự
                       chạy); đổi hash sang một người phải ẩn lại cả ô lọc lẫn nhóm sắp
                       xếp và hiện <h2> “Truyện” làm nhãn vùng lưới — vá heading-order
                       h1 → h3 mà axe bắt ngay khi hai trang người LẦN ĐẦU được quét;
                       nhãn nhóm cũng là <h2> thật kèm 6 khai báo triệt luật reset
                       h1..h4 để không đổi hình dạng; 4 thẻ og: cho mỗi shell
                       (index.html có mà hai trang này từng thiếu); lọc ra
                       0 kết quả thì #ppEmpty mang .empty wide chứ không dán
                       grid-column bằng style nội tuyến (36/36 đột biến bị bắt)
     t_rd_measure.js ĐỘ DÀI DÒNG TRANG ĐỌC ĐỢT 1.41: cột mặc định 680px nhất quán ở
                       12 chỗ (token --rd-w, fallback var() của cz.css/cz-reader.css,
                       chặn trên .rnav, RD_DEF, ba nhánh mặc định của cz-story, khung
                       xem trước của admin) và ở năm bản build; ~73 ký tự/dòng nằm
                       trong dải 60–75 tính từ --rd-size + lề .rtext + advance 0,479em
                       ĐÃ ĐO của Literata (Hẹp ~69, Rộng ~90 ≤ trần 95, 720px cũ ~78);
                       rdGet() dời width:720 đã lưu về mặc định mới, đặt trước
                       Object.assign và không đụng ba mức Hẹp/Vừa/Rộng
     t_skeleton.js QUÉT CHỖ CHƯA ĐẸP ĐỢT 1.39: CZ.skel() dùng chung (tác giả · couple · chuyển thể hết trắng lúc chờ registry); khung chờ lưới người khớp bìa 44/66×66px qua data-kind; My Space + Hồ sơ báo tải TRƯỚC khi await registry; 0 cỡ chữ lửng trong cz.css/cz-reader.css/9 trang công khai (chỉ giữ --fs-kick 10.5px); nền khung chờ --surf3 + pha token trang đọc; 9 trang công khai chạy 0 lỗi JS khi fetch chậm
     t_nav_drawer.js NGĂN ĐIỀU HƯỚNG ĐỢT 1.38: drawer là hộp thoại thật (role/aria-modal + bẫy Tab, kể cả giảm chuyển động); vuốt trái ≥60px mới đóng, không cướp cuộn; safe-area; vùng chạm ≥44px; khối danh tính
     t_home_palette.js TRANG CHỦ + BẢNG TÌM ĐỢT 1.37: hero có khung chờ khớp số đo .hb-grid; bảng tìm ⌘K nhóm kiểu cmdk (gần đây · đọc tiếp · tất cả); 5 nút thanh đọc có aria-label; scanner xét TEXTAREA/SELECT
     t_admin_polish.js MÀI THẨM MỸ BÀN BIÊN TẬP ĐỢT 1.36 (1.39 mở rộng phạm vi): không cỡ chữ lửng .5px trong src+build+admin.html+mockup; .btn transition bằng token; bo góc điều khiển hết literal 4/5/6px
     t_admin_copy.js CHỮ BÀN BIÊN TẬP ĐỢT 1.34: câu rút gọn có mặt trong admin.html/admin.js sinh ra, câu dài dòng biến mất, sentinel trạng rỗng giữ nguyên, ngân sách chữ ≤38100, bảng thay thế khớp mockup
     t_adult_gate.js CỔNG 18+ ĐỢT 1.32: tiêu điểm mở hộp rơi vào nút an toàn (data-autofocus trên "Quay lại"), ba cửa vào (nút đọc / push URL / enterReader) đều chặn, nhớ có hạn 12 tháng, huy hiệu 18+ dùng --tx-inv
     t_status_tags.js TAG TRẠNG THÁI ĐỢT 1.30: màu tag về token --st-* (gộp sắc tím lệch #d8d4ea), băng góc thẻ viết "MỚI" chứ không "NEW", mực trắng --tx-inv, STATUS_LABEL khớp stOpts của bàn biên tập, pill.lock + hb-st đủ luật màu
     t_icons.js ĐỒNG BỘ ICON ĐỢT 1.29: mọi icon(...)/ic(...)/data-ic phải có trong bảng P (bệnh cũ: 'database' bị gọi mà không có — icon() âm thầm rơi về P.info); nút chỉ-icon dùng svg chứ không ✕ chữ; bìa dự phòng là svg book chứ không emoji 📖
     t_focus_parity.js PARITY FOCUS ĐỢT 1.27: 12 selector công khai + 7 selector trang đọc có :focus-visible (hàng chương focus sáng nền như hover); empty-state/lỗi hết style inline, thành .empty.wide/.bare/.err dùng token
     t_sheet_modal.js ĐỢT "COI TỪNG TRANG": ngăn kéo là modal thật (aria-modal, focus vào panel, bẫy Tab hai chiều, trả focus về nút mở, không còn removeAttribute role); lightbox là hộp thoại có tabindex và trả focus; bốn nút icon thanh đọc có aria-keyshortcuts; menu mobile hết <a href="#">; cz-reader.css hết mã màu literal (dồn vào token --rd-*)
     t_frame_budget.js ĐỘ MƯỢT & ỔN ĐỊNH: cả hai handler cuộn phải ĐỌC trước VIẾT
                       sau (so vị trí lệnh trên nguồn ĐÃ BÓC CHÚ THÍCH — không bóc
                       thì chữ "scrollHeight" trong chú thích làm phép so đúng mãi),
                       { passive: true }, dồn về một rAF; resize không gọi thẳng
                       paintInk; fetch cổng mật mã có AbortController + mốc thời gian
     t_home.js         trang chủ: hero, thư viện, lọc/tìm, kệ đọc tiếp, tủ truyện
     t_new_rail.js     “Mới cập nhật” in ĐÚNG chương mới nhất đang hiện (registry
                       lastChapter), không in tổng số chương — bộ “Mở đầu +
                       Chương 1” không được hiện “Chương 2” như chương nháp vừa
                       tạo; dữ liệu cũ chưa có lastChapter thì in “N chương”
     t_hero.js         hero banner dùng chung (cz-hero.js): ảnh nền full-bleed +
                       gradient, thumbnail/dot, bàn phím ← →, live region “Mục x/y”,
                       “Lưu vào tủ”, và fallback khi props rỗng / chỉ 1 mục
     t_stats.js        số liệu Firebase thật: BXH theo lượt đọc/bình chọn, sắp xếp “đọc nhiều nhất”
     t_story.js        trang truyện + trang đọc: chuyển chương, cài đặt, truyện 0 chương
     t_reader.js       yêu cầu của chủ trang: thích theo chương, BXH nhảy số, bình luận
                       trong trang đọc (khách cũng gửi được), icon tủ/thẻ khác nhau,
                       số chương tự sửa, nút đăng nhập ở trang chủ, ẩn mục Quản trị
     t_flows.js        luồng thật: cài đặt đọc, đánh dấu, ảnh chương; admin: tự nối
                       phiên đã lưu + không có phím tắt toàn cục
     t_mystats.js      thống kê cá nhân cũ ở máy; reader progress mới vào Supabase,
                       chỉ phát sinh summary community POST dạng read-only khi cần.
     t_rating.js       N11 đánh giá sao (chỉ trang truyện, retry 1 lần khi ghi trượt)
     t_giam_ghi.js     “phần 3” giảm nhu cầu ghi: lượt xem theo PHIÊN, phiếu bầu
                       không gửi lại ý định đã gửi, đánh giá gộp cú bấm lia và
                       không gửi khi bấm đúng số sao đang có — đo bằng số request
                       thật, vẫn giữ số trên nút đổi ngay (16/12/2026)
     t_preload_next.js trang đọc tải trước ĐÚNG 1 chương kế (HTML ngay khi vẽ, ảnh khi
                       qua 50%) — khoá hành vi có sẵn từ 1.16.0 (đánh giá UI/UX 2.5),
                       không hỏi lại chương đã tải khi bấm Tiếp, không tải xa hơn 1 chương
     t_login_copy.js   hộp thoại Đăng nhập + title nút trên thanh đầu đặt lợi ích đồng bộ
                       tủ truyện & tiến độ đọc lên đầu (đánh giá UI/UX 2.6)
     t_adult.js        N12 vá giao diện: nhãn hero, BXH phụ số liệu, chốt 18+
     t_fallback.js     N13 phao cứu sinh: bỏ preconnect Firestore, retry 1 lần rồi rớt tĩnh
     t_people_data.js  DỮ LIỆU trang tác giả/couple: người đọc có theo dõi truyện
                       (ssochuz-follow khác rỗng) thì registry về SAU init() —
                       libCache không được đóng băng ở bản rỗng; cache/localStorage
                       nhiễm bản rỗng vẫn tự lành; mất sạch nguồn thì báo lỗi kèm
                       nút “Thử lại” chạy thật chứ không đứng ở “Đang tải…”
     t_sweep.js        bấm hết mọi nút trong trang xem có lỗi JS nào không
     t_react.js        trang đọc KHÔNG tải cz-react.js nữa (khối cảm xúc bỏ từ r89e/r90),
                       không còn #rdReact/.rreact, hàng hành động cuối chương vẫn nguyên
     t_sw_precache.js  PRECACHE của sw.js chỉ chứa shell THẬT: mỗi cz-*.js/cz.css
                       có tệp, có trang nạp đúng ?v= đó, và CZ_SW_VER khớp C_SHELL
                       (cz-react.js từng nằm lại trong precache suốt 17 kB chết)
     t_genres.js       /the-loai/: danh sách thể loại + số bộ, link /?genre=, dòng trống, in sẵn lúc build
     t_jsonld.js       JSON-LD: WebSite ở trang chủ + CollectionPage ở /tac-gia/ và /the-loai/
                       (trước đây chỉ trang truyện có) — parse được, có url https
     t_jump_chapters.js ⌘K tìm tên CHƯƠNG của bộ đang đọc: nhóm “Chương” trỏ đúng
                       /chuong-<vị trí>/, khớp không dấu, token chống trộn cụm cũ
     t_updated.js      NGÀY CẬP NHẬT hiện trên trang: đăng chương thì ngày phải
                       nhảy sang HÔM NAY (trước: chỉ đường nhập từ Blogger ghi
                       ngày, lưu chương từ /admin thì không ⇒ “up truyện hôm qua
                       mà web vẫn hiện ngày cũ”); mọi chỗ in ngày dùng giờ Việt
                       Nam (UTC+7) chứ không lấy UTC rồi để máy người đọc tự
                       quyết — máy đặt múi giờ khác từng thấy lùi 1 ngày; “hôm
                       nay”/“hôm qua” thay vì “x ngày trước” lệch nửa ngày
     t_admin_updated_guard.js  ADMIN KHÔNG ĐƯỢC KÉO LÙI NGÀY: registry trong RAM
                       của /admin là bản chụp lúc mở trang, Worker lại bump
                       `updated` khi chương lên sóng ⇒ ghi thẳng bản RAM (Lưu
                       trang chủ, lưu metadata, mốc lịch…) là đẩy ngày cũ trở
                       lại KV. Ca kiểm: KV hôm nay, RAM 15/01 → body PUT phải
                       gửi ngày MỚI, ngày chỉ tiến, sửa nhãn tay không bị đè
     t_comment_chapter.js  BÌNH LUẬN THEO CHƯƠNG: bình luận chung của bộ (gửi ở
                       trang truyện, ch:0) phải hiện ngay ở tab chương đang đọc
                       (trước: chỉ thấy khi bấm “Tất cả” ⇒ “sao ở chương không
                       hiện mà qua Tất cả lại thấy”); con số cạnh tiêu đề đếm
                       đúng số dòng đang hiện; gửi lên SỐ TRÊN TIÊU ĐỀ chứ không
                       phải vị trí trong kho (bộ mở màn bằng “Lời Mở Đầu” lệch
                       1 đơn vị); lật chương thì nhãn đổi theo
     t_comment_anchor.js  MỎ NEO CHƯƠNG (chTitle): kho chương đổi thứ tự (chương
                       hẹn giờ lên sóng giữa danh sách, admin xoá/đảo/chèn) thì
                       bình luận cũ không được dính sang chương hàng xóm — ưu tiên
                       tìm chương đúng tên đã lưu; chương đã xoá chỉ hiện ở
                       “Tất cả” với đúng tên cũ; trả lời kế thừa neo của cha;
                       gửi bình luận phải kèm chTitle
     t_schedule.mjs    HẸN GIỜ CHƯƠNG + LƯU 1 CHƯƠNG + DUNG LƯỢNG ẢNH: chương hẹn
                       giờ tương lai KHÔNG lọt ra /api/book công khai, RSS, số chương;
                       cron tới mốc tự cập nhật registry + báo đẩy; PUT /api/book/<slug>/chapter
                       (lưu/xoá/đổi thứ tự 1 chương — nút Lưu chương); ảnh có ID theo
                       nội dung không ghi thêm bản sao, ảnh chương đi Supabase Storage
     t_chapter_draft.js  NHÁP = CHƯA XUẤT BẢN: chương mới / chương nhập từ tệp
                       mặc định là Nháp (trước: published ⇒ bấm Lưu là lên sóng);
                       “+ Thêm” gửi status=draft, có nút Xuất bản ngay ghi 1 lượt
                       KV, chương nháp không lọt ra /api/book công khai, RSS,
                       registry — chương cũ không có status vẫn hiện bình thường
     t_worker.mjs      CHẠY THẬT worker/cms.js (KV giả trong RAM): kênh đăng, sync
                       Blogger, đăng nhập Google, bình luận, đếm lượt đọc/bình chọn
                       + nhóm BẢO MẬT (CORS đúng ranh giới tên miền, chặn dò khoá,
                       link javascript:, ảnh đại diện lạ, HTML nhập từ Blogger)
     t_registry_guard.mjs  CHẶN GHI ĐÈ MẤT DỮ LIỆU: PUT registry rỗng đè lên kho
                       đang có sách → 400; kèm force:true (xoá bộ cuối) → ok
     t_data_audit.py   AUDIT DỮ LIỆU: truyện khóa mật mã (lock:1/true) thiếu
                       data/book/<slug>.json là ĐÚNG chính sách (không sync nội
                       dung khóa ra mirror công khai); còn file cũ là lỗi bảo mật;
                       bộ mở khóa thiếu file / số liệu tự đặt vẫn báo lỗi như cũ
     t_pull_from_kv_paths.py  pull_from_kv: slug phải đúng khuôn
                       (a-z0-9 + ._-), list_mirror bỏ qua symlink/tệp lạ,
                       mirror_path chặn vượt thư mục đích
     t_check_quota.mjs HẠN MỨC CẢ TÀI KHOẢN (tools/check_quota.mjs): số trần + ngưỡng
                       70% trong công cụ phải khớp docs/free-tier-verification.md;
                       cộng request mọi Worker theo scriptName, 4 loại thao tác KV,
                       R2 Class A/B (tên lạ KHÔNG cộng vào Class A); ngày theo UTC
                       (chạy lại dưới TZ=Pacific/Honolulu); phần không cần token
                       khớp phép đếm độc lập (có bao nhiêu bộ còn ảnh Supabase)
     t_auth_docs.mjs   TÀI LIỆU ĐĂNG NHẬP KHÔNG được nói sai: ba báo cáo 02/12 từng
                       khẳng định "uid = sub Google ⇒ đổi provider không mất dữ
                       liệu" (SAI: uid cũ là UUID nội bộ auth.users, sub Google chỉ
                       ở user_metadata) ⇒ nay không còn câu đó ở dạng khẳng định,
                       và tài liệu phải trỏ t_uid_switch.mjs + 4 bước chuyển
     t_og_cover_static.mjs  THẺ CHIA SẺ KHÔNG tải ảnh từ Supabase: og:image /
                       twitter:image / JSON-LD image của MỌI bộ phải trỏ tệp tĩnh
                       /assets/covers/… (bot Zalo/FB không chạy JS ⇒ đây là chỗ rò
                       egress mà nhìn web không thấy); tệp được nêu phải có thật;
                       bộ chưa sao lưu vẫn dùng link gốc; build_og dùng CHUNG
                       cover-mirror.js + covers-manifest.json với cz-app
     t_stats_do.mjs    SỐ LIỆU TRÊN DURABLE OBJECT (1.29.0): chạy lớp StatsHub THẬT
                       (node:sqlite đóng vai SQL của DO) + worker/cms.js thật —
                       lượt xem/phiếu/sao/bình luận đi qua DO mà KHÔNG tốn lượt
                       ghi KV; hình dạng /api/stats không đổi; luật cũ giữ nguyên;
                       DO chết thì tự lùi về KV (không mất dữ liệu người dùng);
                       nhập dữ liệu cũ từ KV không nhân đôi, điểm sao không tụt
     t_kv_quota.mjs    HẠN MỨC KV (thư cảnh báo 90% của Cloudflare): nhịp ghi khoá
                       `stats` tự giãn theo ngân sách ngày (bản cũ ghi mỗi 10 giây
                       = 8.640 lượt/ngày > 1.000 lượt miễn phí), 500 lượt xem /
                       60 lần gửi bình luận không đốt lượt ghi, tổng đánh giá gộp
                       về 1 khoá `rateagg` (hết LIST mỗi lần /api/stats trượt cache)
     check_src.js      bản phát hành ở gốc (đã rút gọn) có khớp src/ không
     check_secrets.js  không dán nhầm secret/email riêng vào tệp public
     check_headers.js  _headers áp theo THỨ TỰ trong tệp: /sw.js phải được gọi mạng
                       ra ngoài (tải hộ ảnh bìa host ngoài), trang vẫn giữ CSP nghiêm
     t_sw_fresh.mjs    chạy THẬT sw.js trong hộp cát: mục lục/chương hết bị phục vụ
                       bản cũ (bản lưu tươi → trả ngay; cũ → đợi mạng, chậm quá thì
                       trả bản cũ; mất mạng → bản cũ); ghi xong thì báo các tab
     t_fresh_toc.js    24/11 “cập nhật trễ”: mục lục xin bằng no-store + trang tự
                       đọc lại khi admin vừa đăng chương (không cần refresh)
     t_sw_img.js       chạy THẬT sw.js trong phạm vi giả: tự đọc CSP của mình — CSP mở
                       thì tải hộ + cache ảnh bìa, CSP chặn thì để trình duyệt tải (không
                       request lỗi nào), bị chặn bất ngờ thì nhường 302 — không bao giờ
                       trả ảnh lỗi (đúng lỗi "vào trang lần đầu còn bìa, F5 là mất bìa")
     t_devserver.js    bật THẬT tools/dev_server.py rồi gọi HTTP: /truyen, /truyen/,
                       /truyen/<slug>/, /reader/<slug>/, /admin, /admin-v2,
                       /admin-legacy, /admin.html (308)… phải giống Cloudflare Pages
                       (không 404/508), và bộ bắt vòng lặp _redirects vẫn phải trả 508
                       khi luật sai
     t_admin_chapter.js  khung sửa chương: nháp localStorage ghi NGAY khi đổi chương
                       (không mất chữ đang gõ), ô ngày/giờ cho “Hẹn giờ” + nút
                       +1 ngày, và “Lưu chương” chỉ PUT 1 chương (không gửi lại
                       cả bộ, không ghi lại registry từ admin)
     t_admin_chapter_state.js  G3: khung soạn chương tách "tải lỗi" (role=alert
                       + Thử lại gọi lại API thật) khỏi "bộ chưa có dữ liệu" (404);
                       mở 1 bộ chỉ GET /api/book đúng 1 lần (trước là 3 lần song song)
     t_admin_book_integrity.js  G3b: lỗi TẢI book (500) không bao giờ bị coi là
                       "không có book": đổi slug / nhân bản không ghi gì; quét toàn vẹn
                       ghi dòng "lỗi tải" riêng; Sửa "Thiếu book" đọc lại Worker, chỉ
                       tạo book trống khi đúng 404 (trước đây: ghi đè bộ rỗng = mất chương)
     t_admin_editor_lazy.js  trình soạn thảo (Tiptap ≈ 315 KB) tách sang admin-editor.js,
                       tải khi mở khung soạn chương: admin.js không chứa Tiptap; ?v= = sha1
                       tự sinh; tải lỗi ⇒ role=alert + Thử lại (tải lại thật), không ghi gì;
                       đổi bộ giữa lúc tải ⇒ đúng 1 trình soạn thảo
     t_cover_mirror.mjs  G7 bìa sao lưu tĩnh ($0): khoá FNV ổn định; manifest ↔ tệp
                       assets/covers ↔ cz-app.js đã build khớp nhau; bìa đã sao lưu dùng tệp
                       tĩnh + data-fb = link gốc; mirror_covers.mjs chạy thật (bỏ qua nếu
                       thiếu ImageMagick), chỉ GET, dọn tệp thừa, không tải lại
     t_chapter_mirror.mjs  Z7 ảnh chương sao lưu tĩnh ($0, không cần thẻ R2): khoá FNV ổn
                       định; đổi src chỉ khi ảnh đã có tệp, luôn kèm data-fb; cz-story.js
                       PHẢI bundle (bundle:false ⇒ tệp phát hành còn `import` ⇒ SyntaxError
                       ⇒ chết cả trang đọc) và tệp đã build phải mang đủ khoá; manifest ↔
                       assets/chapters ↔ cz-story.js khớp nhau; mirror_chapters.mjs chạy
                       thật (bỏ qua nếu thiếu ImageMagick): 1 ảnh dùng ở 2 bộ chỉ tải MỘT
                       lần, ảnh chết vào `failed`, tệp thừa bị dọn
     ../tools/check_og.mjs  G6: truyen/<slug>/index.html + _redirects + the-loai/ phải khớp byte
                       với bản build_og sinh lại từ registry (quên npm run og là đỏ)
     ../tools/check_version.mjs  G10: phiên bản đồng bộ giữa src/shared/version.js,
                       package.json, package-lock.json, worker/cms.js và worker/README.md
     ../tools/check_homepage_css.mjs  Vòng 17: mọi lớp mới của trang chủ PHẢI có
                       luật CSS (không ô trống vô hình), không màu literal ngoài
                       :root, chip đang chọn đủ tương phản, có nhánh hẹp ≤1240px,
                       không còn CSS chết và không lọt chữ “mẫu” sang admin.html
     ../tools/audit_a11y.mjs  D3 (Milestone C): axe-core 0 lỗi trợ năng trên 24 màn
                       công khai + quản trị, kèm kiểm tra Lighthouse tĩnh & gzip payload
     t_admin_editor_keyboard.js  Milestone C + D2: điều hướng bàn phím trọn vẹn trong
                       trình soạn chương (danh sách chương, tiêu đề, toolbar, Tiptap 3)
     t_admin_upload.js  nén ảnh theo hạn mức dung lượng (bìa ≤ 120 KB) + ID theo
                       nội dung để KHÔNG lưu thêm bản sao ảnh trùng
     t_admin_real.js  Vòng 10: mở ĐÚNG admin.html mới + admin-real.js, Worker giả
                       có KV RAM; bấm thật Thêm bộ / đổi slug / Lưu chương / xử lý
                       báo lỗi / xoá bình luận / Lưu trang chủ ⇒ phải ghi KV thật;
                       không có ADMIN_KEY thì chỉ đọc; prototype mockup vẫn MẪU
     t_admin_flow.mjs  Hồi kiểm hồi quy các lỗi tab Chương + tham chiếu registry:
                       Tạo bộ / Đổi slug ⇒ tab Chương tự trỏ bộ MỚI (không cần
                       chọn lại) và Lưu chương ghi đúng đích (không nhầm lib[0],
                       không PUT slug cũ); xoá bộ dọn sạch lib / lịch /
                       editorChoice / settings.editorChoice + state trỏ sang bộ
                       thay thế, không PUT vào bộ đã xoá; đổi slug bộ ở lịch và
                       đổi slug Series cập nhật cả 2 mảng editorChoice.
     t_nav_parity.js  NAV ADMIN = NAV TRANG CHỦ (09/12/2026): đọc số đo trong
                      src/cz.css và mockup/ssochuz-admin-mockup.html, bắt hai nav
                      cùng một hệ (nhãn 11px/700/.12em in hoa + kẻ ::after sau
                      chữ, hàng 44px chữ 15px/500 icon 17px, đang xem = son +
                      vạch 2px, nhịp dòng 2px, không kẻ dưới hàng mục)
     t_admin_rail.js  Vòng 11: rail sidebar THU GỌN của admin.html mới — chấm
                       thương hiệu/burger không bị đẩy về 2 mép, thanh cuộn không
                       làm lệch trục 13 icon (tính toán trục + jsdom bấm thật),
                       bỏ đuôi "· KV" dính vào slug/eyebrow, đồng hồ thay số giả,
                       Thống kê/Kiểm tra dữ liệu hết số liệu bịa; prototype vẫn MẪU
     t_admin_sidebar.js  sidebar admin: thu gọn menu phải là rail CHỈ-ICON vẫn bấm
                       được (luật cũ ẩn cả span.admin-nav-icon ⇒ cột trắng trống, mà
                       trạng thái dính localStorage nên F5 vẫn hỏng); drawer ≤900px
                       không bao giờ bị trạng thái thu gọn làm trống
     t_admin_drawer.js   ngăn kéo mobile: luật hiện lớp tối (scrim) phải nằm trong
                       khổ ≤820px / sim360 (global thì xoay máy/resize màn hình vẫn
                       bị lớp tối phủ kín, nút ☰ không còn bấm được); khổ màn vượt
                       820px ngăn kéo tự đóng (matchMedia); ☰/Esc/scrim đều đóng được
     t_admin_no_demo.js  Vòng 12: rà TOÀN BỘ /admin sau khi owner báo "chỉ mới
                       khắc phục đc sidebar à … sao vẫn còn vài chỗ tạo lúc demo
                       mockup". Khoá 3 tầng: mã nguồn admin.html (ngoài khối tài
                       liệu lịch sử) không còn bảng điều khiển demo / 13 mảng
                       SAMPLE_* / số liệu cứng / placeholder "mẫu" / mã chết mô
                       phỏng; DOM render thật ở CẢ HAI chế độ (chưa cấu hình
                       Worker và online 67 bộ KV) quét 14 tab × 3 trạng thái ×
                       5 mode đăng nhập × popover × palette × modal với 0 lỗi JS;
                       prototype mockup vẫn là bản MẪU offline, bảng thay thế
                       tools/admin_prod_replacements.json có fail-fast
     t_admin_kv_chip.js  Vòng 13: 2 pill topbar gộp thành 1 chip KV, chấm icon
                       canh cùng trục, số quota lấy writesToday thật từ
                       /api/admin/kv (xoá hằng 120/1000), banner tự sinh,
                       render đầu tiên không tự nhận Online, nhãn gọn lại.
                       121 kiểm × 4 DOM (online / quota cao / chưa cấu hình /
                       parse-time).
     t_admin_do.js      1.29.0: hai việc của kho số liệu mới nằm trong tab Cài
                       đặt (trước đây phải gõ curl): “Kiểm tra DO” gọi
                       /api/admin/do-health và nói rõ chưa bật binding ⇒ vẫn ở
                       KV; “Chép dữ liệu cũ KV → DO” PHẢI qua hộp thoại xác
                       nhận rồi mới gọi /api/admin/import-to-do, báo con số đã
                       chép. Khoá cả ca bẫy: do-health trả ok:false (đường lùi)
                       không được biến thành “Không đọc được trạng thái”.
     t_admin_full_data.js  Vòng 14: rà TOÀN BỘ 14 tab — mọi ô chọn bộ
                       phải đủ 67 bộ, Homepage CMS hiện đúng 6 slug lịch
                       và 12 editorChoice, Lưu trang chủ hết lỗi khi
                       slides=[], banner/ghi chú đọc đúng KV, ảnh bìa thật
                       có fallback; soi body PUT /api/registry. 144 kiểm.
     t_admin_homepage_ux.js  Vòng 17: trang chỉnh trang chủ sửa TẠI CHỖ —
                       cột “Xem trước” dựng từ state đang sửa, thanh tóm tắt
                       dính + ● Chưa lưu + Hoàn tác, chip thứ thay ô gõ tay,
                       tìm bộ khi thêm slide; thao tác KHÔNG ghi KV, Lưu chỉ
                       PUT đúng 1 lần, lịch thiếu thứ bị chặn kèm số dòng.
                       71 kiểm.
     t_admin_homepage_audit.js  Vòng 17b: 15 LỖI THẬT đã bắt và vá — Lưu ở
                       pagehead trùng nút trong tóm tắt; gõ dở rồi bấm Lưu mất
                       chữ; preview lấy sai 5 bộ hero khi KV rỗng slide; dòng
                       lịch mới không có thứ nên bị chặn lưu; đủ 8 slide thì ô
                       thêm bộ biến mất; “Đọc lại” xoá bản nháp không hỏi;
                       LƯU Ở TRANG SERIES ghi kèm cả bản nháp trang chủ chưa
                       duyệt (nặng nhất) và nút trong overlay bị capture chặn;
                       thiếu lối tắt Sửa bộ; không cảnh báo lịch trùng bộ và
                       banner bật-mà-rỗng.
     t_admin_stats_fix.js   Vòng 18: tab Thống kê — “Phiếu theo chương” đọc đúng
                       st.chapters thay vì luôn rỗng, KPI “Bộ có số liệu” không
                       còn đếm 67 bộ demo, bảng không đệm dòng “—”, có xu hướng
                       lượt đọc theo ngày
     t_admin_doctor_fix.js  Vòng 18b: tab Kiểm tra dữ liệu — nút “Sửa” mở ĐÚNG bộ
                       ở tab Sửa bộ (trước chỉ hiện toast), cột Book hiện số chương
                       THẬT đọc từ /api/book + ghi chú khi registry lệch book, nút
                       sửa cả nhóm cùng loại, ô lọc/tìm theo mức độ
     t_admin_settings.js   Vòng 18c: tab Cài đặt — backup chứa ĐỦ (registry + settings
                       + schedule + bình luận + báo lỗi + số liệu, trước chỉ có
                       registry nên khôi phục tưởng đủ mà mất 3 khoản); câu
                       “gõ KHÔI PHỤC” trỏ đúng hộp thoại; hộp thoại đồng bộ
                       Blogger nêu số bộ bị ghi đè + nhắc backup; có khối Sức
                       khoẻ KV (khoá/byte theo tiền tố)
     t_admin_moderation.js Vòng 18d: ba tab kiểm duyệt — bộ lọc bình luận đủ thư
                       viện (trước chỉ 8 bộ đầu) và hộp thoại xoá nêu rõ NGƯỜI
                       GỬI + NỘI DUNG + BỘ; báo lỗi lọc theo bộ, đọc được nội
                       dung dài và có nút “Mở bộ”; Phiếu bầu gỡ/reset theo ĐÚNG
                       bộ của dòng phiếu chứ không lấy selectedBook ở tab Sửa bộ
     t_admin_lock_hint.js 1.23.0 gợi ý mật mã phải đến được ADMIN THẬT (admin.html
                       + admin-real.js, không phải bundle Preact di sản): thẻ Khóa
                       mật mã có ô #eb-hint (maxlength 120) khởi từ KV; Đặt/đổi gửi
                       {slug,password,hint}; “Lưu gợi ý” gửi {slug,hint} KHÔNG
                       password (rỗng = bỏ khóa); bộ chưa khóa không POST; nút lượt
                       sai đọc /api/admin/lockfail
                       (slug rỗng từng bị Worker hiểu là reset MỌI BỘ), thêm cột
                       “Phạm vi” (Cả bộ / Chương n) và ô chọn bộ để thao tác
     t_sched_all_today.js    24/11: ô lớn “Lịch ra chương” đựng ĐỦ mọi bộ của hôm
                              nay (3 bộ ⇒ 3 thẻ), cột phải chỉ còn các thứ sau
     t_kv_edge.mjs     24/11 (thư Cloudflare “50% hạn mức KV”): lắp cache biên giả
                       rồi đo /api/schedule, /api/stats, /api/registry gọi 5 lần
                       chỉ 1 lượt đọc KV; /api/health hết tốn LIST; heal không
                       còn ghi con trỏ; bộ đếm đọc báo theo TỪNG KHOÁ
     t_schedule_two_books.js  Vòng 19: ĐĂNG 2 BỘ TRONG MỘT NGÀY — trang chủ gom
                       mọi bộ cùng ngày thành một nhóm có số bộ (trước: chỉ 1 tấm
                       tiêu điểm, bộ thứ hai bị đẩy xuống “còn lại trong tuần”),
                       bộ ra nhiều thứ hiện ở ĐỦ các ngày (trước chỉ thứ đầu), nhóm
                       ngày sắp theo tuần kể từ hôm nay; admin có số bộ trên từng
                       chip thứ, bảng đếm theo ngày, cảnh báo trùng lịch và nút
                       “+” thêm nhanh một bộ nữa cho đúng thứ đó
     t_admin_series_page.js Vòng 15 (cập nhật vòng 17): ô tick Series không
                       render lại khi vừa bấm, sau khi lưu ● Chưa lưu tắt. 97 kiểm.
     t_v16.js          Vòng 16: sạp báo nhỏ lại CHỈ ở desktop, Ranking /
                       Đáng xem thành 2 ô, nút Xem thêm public mở trang
                       /chuyen-the hiện toàn bộ editorChoice, và 4 dữ liệu
                       Homepage CMS (banner / lý do slide / ghi chú lịch /
                       Series > 8) phải hiện đúng trên web; SW + _redirects.
*/
const path = require('path'), { spawnSync } = require('child_process');
/* jsdom chỉ còn ở tests/node_modules (bản ^24 — hai bài kiểm phụ thuộc ngữ nghĩa
   Selection/focus của jsdom 24; với jsdom 30 chúng đỏ). Gốc KHÔNG còn jsdom để
   không ai nhầm hai bản. Cài: npm ci --prefix tests */
const cands = (process.env.CZ_TEST_MODULES || '').split(path.delimiter).filter(Boolean)
  .concat([path.join(__dirname, 'node_modules')]);
const env = Object.assign({}, process.env, { NODE_PATH: cands.join(path.delimiter) });
const files = [path.join('..', 'tools', 'check_src.js'), path.join('..', 'tools', 'check_version.mjs'), path.join('..', 'tools', 'check_secrets.js'), path.join('..', 'tools', 'check_headers.js'), path.join('..', 'tools', 'check_csp.mjs'), 't_vendor_supabase.mjs', 't_seed_sanitize.mjs', 't_vip_redact.mjs', 't_mirror_vip.mjs', path.join('..', 'tools', 'check_chapter_html.mjs'), path.join('..', 'tools', 'check_chapter_routes.mjs'), path.join('..', 'tools', 'check_og.mjs'), path.join('..', 'tools', 'audit_a11y.mjs'), path.join('..', 'tools', 'check_homepage_css.mjs'), 't_worker.mjs', 't_poll_do.mjs', 't_poll_api.mjs', 't_poll_page.mjs', 't_firebase_auth.mjs', 't_firebase_membership_uid.mjs', 't_firebase_migration.mjs', 't_firebase_bulk_complete.mjs', 't_firebase_dryrun_workflow.mjs', 't_d1_personal_migration.mjs', 't_d1_personal_workflow.mjs', 't_community.mjs', 't_community_sql.mjs', 't_stats_do.mjs', 't_membership_do.mjs', 't_member_admin.mjs', 't_member_admin_ui.js', 't_admin_vip_desk.js', 't_membership_e2e.cjs', 't_membership_header_badge.js', 't_vietqr_webhook.mjs', 't_kv_quota.mjs', 't_kv_edge.mjs', 't_sanitize.mjs', 't_schedule.mjs', 't_chapter_draft.js', 't_registry_guard.mjs',
    't_registry_validate.mjs',
    't_vote_queue.mjs',
    't_rate_one_write.mjs',
    't_cron_health.mjs',
    't_genre_suggest.js', 't_data_audit.py', 't_pull_from_kv_paths.py', 't_public_mirror.mjs', 't_private.mjs', 't_member_spaces.mjs', 't_space.js',
  't_space_guest_checking.js', 't_firebase_login_fix.js', 't_firebase_popup_block.js', 't_personal_worker_session.js', 't_auth_settings_guard.js', 't_space_hero.js', 't_auth_flow.js', 't_personal_firebase.js', 't_rating_withdraw.js', 't_private_ui.js', 't_config.js', 't_deploy_config.mjs', 't_ci_triggers.mjs', 't_html.js', 't_follow.js', 't_personal.js', 't_updated.js', 't_comment_chapter.js', 't_comment_anchor.js', 't_comment_sticker.js', 't_feed.js', 't_push.js', 't_people.js', 't_people_data.js', 't_people_uiux.js', 't_notif.js', 't_notification_refresh.js', 't_push_audience.mjs', 't_push_scope_ui.js', 't_follow_only.js', 't_pwa.js', 't_sw_img.js', 't_sw_fresh.mjs', 't_devserver.js', 't_preload.js', 't_chapter_light.mjs', 't_view.js', 't_giam_ghi.js', 't_chapter_url.js',
  't_chapters.js', 't_preload_next.js', 't_home.js', 't_new_rail.js', 't_fresh_toc.js', 't_hero.js', 't_login_copy.js', 't_mobile.js', 't_css_split.js', 't_fonts.js', 't_wcag_tokens.js', 't_drag_free.js', 't_menu_keys.js', 't_dialog_apg.js', 't_motion_ui.js', 't_chap_nopager.js', 't_lock_gate.js', 't_rd_scroll_only.js', 't_rd_measure.js', 't_sheet_modal.js', 't_focus_parity.js', 't_icons.js', 't_icons_scale.js', 't_status_tags.js', 't_adult_gate.js', 't_admin_copy.js', 't_admin_ui.js', 't_admin_polish.js', 't_home_palette.js', 't_nav_drawer.js', 't_skeleton.js', 't_frame_budget.js', 't_stats.js', 't_ranking.js', 't_quiet_home.js', 't_ranking_worker.mjs', 't_synopsis.js', 't_story.js', 't_reader.js', 't_flows.js', 't_sweep.js', 't_mystats.js', 't_rating.js', 't_adult.js', 't_fallback.js', 't_registry_dirty.js', 't_lock.mjs', 't_lock_ui.js', 't_admin_core.js', 't_admin_online.js', 't_admin_writes.js', 't_admin_chapter.js', 't_admin_chapter_state.js', 't_admin_book_integrity.js', 't_admin_editor_lazy.js', 't_admin_editor_keyboard.js', 't_cover_mirror.mjs', 't_chapter_mirror.mjs', 't_admin_upload.js', 't_admin_budget.js', 't_admin_features.js', 't_admin_docx.js', 't_docx_content.js', 't_admin_sidebar.js', 't_admin_drawer.js',
  't_admin_autocomplete.mjs', 't_admin_mirror.mjs', 't_admin_auth_provider.mjs', 't_uid_switch.mjs', 't_uid_migrate.mjs', 't_personal_kv.mjs', 't_switch_google.js', 't_admin_runtime.js', 't_admin_runall.js', 't_admin_googleprobe.js', 't_kv_writes.js', 't_kv_null.mjs', 't_check_quota.mjs', 't_og_cover_static.mjs', 't_auth_docs.mjs', 't_genre_labels.js', 't_neo_thong_tin.js', 't_admin_real.js', 't_admin_updated_guard.js', 't_admin_flow.mjs', 't_admin_dirty_registry.js', 't_admin_rail.js', 't_nav_parity.js', 't_admin_no_demo.js', 't_admin_kv_chip.js',
  't_admin_do.js', 't_admin_full_data.js', 't_admin_stats_fix.js', 't_admin_doctor_fix.js', 't_admin_settings.js', 't_admin_moderation.js', 't_admin_lock_hint.js', 't_schedule_two_books.js', 't_sched_all_today.js', 't_admin_series_page.js', 't_admin_homepage_ux.js', 't_admin_homepage_audit.js', 't_admin_chapter_editor.js', 't_admin_chat_composer.js', 't_admin_chapter_safety.js', 't_v16.js', 't_react.js', 't_genres.js', 't_jsonld.js', 't_jump_chapters.js', 't_reader_endmark.js', 't_sw_precache.js'];
let bad = 0;
for (const f of files) {
  const isPy = f.endsWith('.py');
  const cmd = isPy ? (process.env.PYTHON || 'python3') : process.execPath;
  const args = isPy ? [path.join(__dirname, f)]
    : ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', path.join(__dirname, f)];
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 180000, env });
  const out = (r.stdout || '').trim();
  const err = (r.stderr || '').trim().split('\n').slice(0, 3).join(' | ');
  const badErr = (out.match(/"errors\d*":\s*\[[^\]]/g) || []).length;
  const ok = r.status === 0 && !badErr;
  if (!ok) bad++;
  console.log((ok ? '✓ ĐẠT  ' : '✗ LỖI  ') + f + (err ? '  → ' + err : ''));
  if (!ok) console.log((out + '\n' + err).slice(0, 1200));
}
console.log(bad ? '\n' + bad + ' bài lỗi' : '\nTất cả bài kiểm thử đều đạt');
process.exit(bad ? 1 : 0);
