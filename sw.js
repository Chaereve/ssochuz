/* 31/12/2026 (a158): khung chờ tĩnh trong HTML mọi trang công khai + preload font Be Vietnam Pro 400/600; trang thể loại mở lớp sớm khi có slug. Tem cz-genres.js g1->g2. */
/* 31/12/2026 (a157): khao sat — phieu chi cho tai khoan da dang nhap (Worker chan 401 login-required, dinh danh theo uid); topbar co nut Dang nhap, trang nap cz-auth. Tem poll js p22->p23. */
/* 31/12/2026 (a156): khao sat — phieu daily theo gio VN: moi ngay gui 1 lan toi da so phieu/ngay (mac dinh 3), 0h VN co phieu moi; voterCount dem nguoi duy nhat. Tem poll js p21->p22, css p26->p27. */
/* 31/12/2026 (a155): audit bao mat — SW khong luu cache phan hoi private/no-store o nhanh netFirst (registry), va request mang x-admin-key di thang mang nhu request co Authorization. */
/* 31/12/2026 (a154): trang khao sat — neo dong ho dem nguoc trong o co dinh 148px (do theo Literata 13px, chuoi dai nhat ~140px), chu don ve dau phan cach: giay nhay, so ngay doi so chu so hay dinh dang <24h deu khong day duoc dau '/' va cum nguoi da chon; chu so giu Literata tabular (tnum) vi Be Vietnam Pro khong co tnum. Tem css p25->p26. */
/* 31/12/2026 (a152): trang khao sat theo mau cai thien UI — topbar: nut tro giup vuong bo goc 8px chu ? tran, bo vong tron long; hero: ten dot thanh eyebrow rieng, dong trang thai gon 'Con ... / N nguoi da chon' (bo cham tron + icon dong ho, khong bao gio rot dau thua), sua cau phu bi thieu chu 'phieu', giam padding hero; toolbar 2 tang tren mobile (tab loc + nut De xuat tren duong ke day 1px, tim kiem + layout o duoi), 1 hang tren desktop; popup Cach binh chon theo Phuong an A: badge so phieu/doi, 3 buoc co chip stepper minh hoa, khoi De xuat tach rieng (bam mo thang hop de xuat), nut Da hieu rounded-lg full-width tren mobile. Tem css p23->p24, js p20->p21. */
/* 31/12/2026 (a150): trang khao sat — dong ho dem nguoc thanh pill gon co icon, trang thai <24h doi mau do; nut ? tren topbar mo hop huong dan binh chon (7 buoc so danh sach); sua loi dong ho ve 0 dung yen o man hinh dang binh chon (tu tai lai /current de chuyen man ket qua), tab an tam dung ghi DOM moi giay (hien lai tu dong dong bo), token phieu co token du phong theo phien khi localStorage bi chan, bat Tab giu focus trong modal, man loi tai co nut Thu tai lai va giu nguyen man hinh dang co du lieu. Tem css p21->p22, js p19->p20. */
/* 31/12/2026 (a149): go han tinh nang khoa truyen bang mat ma (A) tren toan he thong — Worker (/api/lock, /api/lock/set, /api/admin/lockfail, khoi PBKDF2/token, cac cong o book/toc/chapter/comment), frontend (cong nhap mat ma, token ssochuz-lock-*, huy hieu/nhan nut khoa), admin (panel dat mat ma, badge/bo loc da khoa). Sach cu tu doc mo thang; truong lock cu trong KV bi boc khoi moi dap ung public. Giu nguyen PrivateBooks (private-*) va khoa VIP tung chuong. Xoay tem: cz-app v2->v3, cz-home h1->h2, cz-hero tactile6->tactile7, cz-sched s1->s2, cz-story s2->s3, cz.css+cz-reader.css t7->t8. */
/* 01/01/2027 (a148): chot banner MebMarket duoi luoi truyen trang khao sat; doi "Xem van an" thanh "Xem tom tat" dong bo (nhan bia, aria, modal). Tem js p18->p19. */
/* 01/01/2027 (a147): thu nghiem 3 vi tri link MebMarket — banner .meb-banner duoi luoi truyen (thay dong rieng o a146); tem css p20->p21. Chua chot. */
/* 01/01/2027 (a146): thu nghiem 2 vi tri link MebMarket — tach thanh dong rieng .meb-suggest-line duoi nom-prompt (dong tren nguyen ban); tem css p19->p20. Chua chot, cho duyet vi tri. */
/* 01/01/2027 (a145): gan thu link "De xuat truyen tren MebMarket" trong khoi nom-prompt cua trang khao sat (thay cho footer da go o a144); tem css p18->p19. */
/* 01/01/2027 (a144): dong bo cau chu trang khao sat theo ten "Khao sat truyen" (title/meta/footer ca cz-app lan trang tinh), bo MebMarket khoi footer khao sat (vi tri link moi cho y sau), placeholder tim kiem chuan site chinh, Gui han->Gui phieu, Admin->ssochuz trong mo ta de xuat. Tem js p17->p18, cz-app v1->v2. */
/* 01/01/2027 (a143): idle co luu tru hien giong trang chot (hero ket qua + Top 5 tu dot gan nhat), bo ke luu tru; wishlist xuong duoi ket qua; chua co luu tru van dung san khau cho. Tem p17/p18. */
/* 01/01/2027 (a142): idle tach khoi main thanh section hero-stage rieng (glow + vien duoi), luu tru o idle-archivewrap rieng, padding chuan mockup; tem p16/p17. */
/* 01/01/2027 (a141): chot + idle theo mockup (2) — hero chot nut Copy, badge sc-badge/rank 28px, spotlight/2 the/Top 4-5 phang gon, idle ke 3 bia truc tiep; tem p15/p16. */
/* 01/01/2027 (a140): trang chốt theo mockup — hero da chot, spotlight hang 1 + the 2-3 + hang 4-5, thanh phieu cua ban, copy ket qua; trang chua co dot: san khau idle + goi y wishlist + khung luu tru archived; tem p14/p15. */
/* 01/01/2027 (a139): hết hạn làm lại Top 5 một danh sách duy nhất — bỏ huy chương trùng số 1, bỏ nút to trong thẻ quán quân, số hạng serif trần, hạng 1 nổi bật bằng bìa lớn + nền hồng rất nhạt; tem p13/p14. */
/* 01/01/2027 (a138): hết hạn một mạch kết quả duy nhất — hero thống kê, nhãn công bố, thẻ quán quân Top 1 (huy chương + đọc ngay + copy công bố) rồi hạng 2-5; bỏ thẻ công bố trùng lặp; tem p12/p13. */
/* 01/01/2027 (a137): hết hạn chỉ hiện Top 5 + công bố biên tập hai cột, ẩn danh sách bình chọn, hero đổi thành Kết quả đợt bình chọn, bỏ lưới Top3 cũ; tem p11/p12. */
/* 01/01/2027 (a136): làm lại khối công bố theo dáng gala — khung viền đôi, ruy-băng Hạng 1 trên bìa, tên truyện serif lớn gradient, hàng thống kê, vệt sáng quét khung; tem p10/p11. */
/* 01/01/2027 (a135): giao diện công bố kết quả khi đợt hết hạn — banner chúc mừng hạng 1 + đọc ngay + copy công bố, Top 3 ghi thứ tự lên kệ, ẩn nút đề xuất khi kết thúc; tem p9/p10. */
/* 01/01/2027 (a134): rà soát toàn diện khảo sát — giữ sửa dở ứng viên khi tìm/lọc + cảnh báo mất sửa đổi, báo khôi phục nháp phiếu, Escape xoá tìm kiếm, đề xuất điền sẵn từ khoá, chuyển động mượt + skeleton nhẹ máy; tem p8/p9. */
/* 01/01/2027 (a133): sửa chip đếm trống hiện ô rỗng ở tab admin; MebMarket (Girl Love/Yuri) chỉ còn ở trang bình chọn, bỏ khỏi footer toàn site + trang quản trị; cz-poll.css tem p8. */
/* 01/01/2027 (a132): cải tiến khảo sát — hộp xác nhận gửi phiếu, lưu nháp + nhớ layout, khung xương tải, nút chia sẻ; footer toàn site trỏ /khao-sat + MebMarket; tem p7. */
/* 01/01/2027 (a131): rà soát giao diện bình chọn — modal/dock visibility, bìa lỗi tải vẫn hiện tên, chip admin mobile, dock chừa chỗ footer; tem p6. */
/* 01/01/2027 (a130): làm lại giao diện quản trị khảo sát (tab + hàng ứng viên thu gọn + wizard tạo đợt); cz-poll.css/js-quản-trị tem p5. */
/* 01/01/2027 (a129): tinh gọn ghi chú file bình chọn + dùng chung khoá ADMIN_KEY với admin chính; tem p4. */
/* 01/01/2027 (a128): hạn đợt mặc định 2 tuần + chốt Top 3; cz-poll.js/css 20261231p3. */
/* 31/12/2026 (a127): logo + footer trang Bình chọn theo chuẩn site; cz-poll.css 20261231p2. */
/* 31/12/2026 (a126, 1.30.0): thêm trang Bình chọn (/khao-sat) vào PRECACHE. */
/* 31/12/2026 (a125): trang chủ hiện số chương CŨ cả tuần — số thật đã đối chiếu
   lưu trong máy (`ssochuz-realcounts`, bản cũ là số trơn không mốc giờ) đè
   registry mới mãi mãi; phải bấm vào truyện đối chiếu lại mới đúng. Nay lưu
   {n,t} và chỉ thắng khi đối chiếu muộn hơn mốc lên chương mới nhất; bản trơn
   cũ hết hạn ngay. Trang chủ cũng tự hỏi lại registry khi quay lại tab/Back
   (bfcache) thay vì giữ bản cũ trong bộ nhớ. ?v: cz-app 20261230v4->20261231v1 ·
   cz-home 20261219h1->20261231h1. a124->a125. */
/* 31/12/2026 (a124): VÁ LỖI SW — chú thích phát hành a123 chứa cụm ký tự
   đóng khối chú thích ngay giữa tên tệp (kiểu “cz-…-đóng”) ⇒ sw.js lỗi cú
   pháp, service worker mới không cài được trên máy người đọc. Cùng đợt
   (PR #230): ngày cập nhật chỉ còn được ghi khi có chương mới lên sóng
   (recount/heal/“Sửa bộ” không bịa ngày); VAN-AN-22-BO.md bị chặn khỏi
   Pages bằng luật _redirects; t_updated chốt đúng source mới. KHÔNG đổi
   tệp cz- nào, không đổi ?v=, admin.html vẫn ngoài PRECACHE. a123→a124. */
/* 30/12/2026 (đợt 4): cz.css đổi (thêm `body { overflow-x: clip }` — lưới an toàn
   chống thanh cuộn ngang toàn trang; clip không phá sticky); xoay ?v= cz.css +
   cz-reader.css 20261230t6→20261230t7 trên mọi trang; CZ_SW_VER a121→a122. */
/* 30/12/2026 (đợt 3): cz.css đổi (kẹp animation-delay của .rankbox .rank về
   ≤160ms / .bar ≤200ms — --d = i*55ms không còn làm dòng hạng dưới vào trễ cả
   giây; gỡ @keyframes paneIn chết); xoay ?v= cz.css + cz-reader.css
   20261230t5→20261230t7 trên mọi trang; cz-app.js 20261229v3→20261230v4
   (3 <img> avatar Google + mã QR MoMo thêm decoding="async"); CZ_SW_VER a120→a121. */
/* 30/12/2026 (đợt 2): cz.css đổi (--rd-line 1.8 -> 1.85 cho khớp RD_DEF,
   nhịp dàn trang nhỏ ở lần vẽ đầu mỗi trang đọc); xoay ?v= cz.css + cz-reader.css
   20261230t4->20261230t5 trên mọi trang; CZ_SW_VER a119->a120. */
/* 30/12/2026: cz-reader.css đổi (.rtext > .sc-chat:first-child{margin-top:.75em} —
   khối hộp thoại chat ở đầu chương không còn dính sát dòng “Tác giả · …”); xoay
   ?v= cz.css + cz-reader.css 20261230t3→20261230t4 trên mọi trang (t_css_split
   khoá hai ?v= này bằng nhau); CZ_SW_VER a118→a119 để trình duyệt bỏ kho shell
   cũ và lấy đúng CSS mới. */
/* ============================================================================
   sw.js · service worker của ssochuz library (PWA + đọc offline)
   ----------------------------------------------------------------------------
   · Precache app shell để mở web offline vẫn lên.
   · API đọc (registry/book/stats/schedule) + /data/*.json: stale-while-revalidate
     → thư viện và các chương ĐÃ MỞ đều đọc được offline, online thì tự mới.
   · Ảnh bìa (kể cả host ngoài): cache-first, tối đa 200 ảnh, tự dọn ảnh cũ nhất.
   · KHÔNG BAO GIỜ cache request ghi (POST/PUT/DELETE). Ngược lại: ghi xong thì
     xoá cache API liên quan để /admin không đọc phải số cũ.
   · Trang đã vào (kể cả /truyen/<slug>/) được lưu lại → offline vẫn mở được.

   ⚠ MỖI LẦN ĐỔI ?v= TĨNH (cz.css/cz-*.js): sửa cả PRECACHE dưới đây + tăng
   CZ_SW_VER → trình duyệt tự tải SW mới, hiện “Đã có bản cập nhật — tải lại”.
   ========================================================================== */
/* v45: nội dung cz.css + cz-people.js build đổi lần nữa trong §1.42 (bốn thẻ og: không
   đổi bundle, nhưng nhãn nhóm <div> → <h2>, #ppEmpty bỏ style.gridColumn, và .plead thêm
   năm khai báo inherit). ?v= TĨNH vẫn giữ 20261121r131 theo lệ §1.40–§1.41 nên PRECACHE
   không đổi — chỉ tăng version để trình duyệt bỏ kho shell cũ. */
/* v54 (1.23.0 — cổng mật mã): đổi ?v= của cz-app.js (token ghi nhớ 30 ngày),
   cz-story.js (gợi ý, ô ghi nhớ, trim) và cz-reader.css (.lg-tip/.lg-rem/.lg-lrow);
   đồng thời PRECACHE chốt URL `token=` đi thẳng mạng — xem fetch handler. */
/* v55: “Mới cập nhật”/“Đọc tiếp” gọi đúng ngoại truyện (cz-home.js + cz-app.js
   mang CZ.chapLabel) — đổi ?v= của hai tệp đó. */
/* v56: popup ủng hộ MoMo (.dn-*) hết màu literal + hết cỡ chữ lửng (t_v16,
   t_skeleton xanh lại) — cz.css đổi nên ?v= cz.css + cz-reader.css đổi theo
   (t_css_split khoá hai ?v= này bằng nhau). */
/* v57 (01/12/2026): dọn CSS chết (200+ luật admin/thẻ dọc di sản, ~12 kB gz) +
   trang tác giả/couple đổi sang THẺ CÓ KHUNG (cz-people.js + cz.css) + cz-story.js
   bỏ hai hàm chết → đổi ?v= cz.css, cz-reader.css (t_css_split khoá bằng nhau),
   cz-people.js, cz-story.js. */
/* v58 (01/12/2026): đợt đánh giá UI/UX — nav 9 mục gom 2 nhóm (cz-app.js), ⌘K +
   ô tìm thư viện khớp không dấu/tóm tắt/thẻ + lối đi khi trống (cz-app.js,
   cz-home.js, cz.css), ẩn khối xếp hạng khi chưa có số liệu (cz-home.js, cz.css),
   hero fallback 1 bộ mới nhất (cz-app.js), index.html bỏ cz-stickers.js (tệp vẫn
   precache: /truyen, khối bình luận còn nạp). Đổi ?v= cz-app.js,
   cz-home.js, cz.css, cz-reader.css (t_css_split khoá hai ?v= css bằng nhau). */
/* v59 (01/12/2026): mục 2.1 — thẻ truyện in dòng “năm • thể loại” (.card .meta,
   cz-app.js cardMeta + cz.css), thanh thư viện đổi sang ba nút lọc TÁCH BIỆT
   Tình trạng · Thể loại · Năm, mỗi nút một menu chọn-nhiều (cz-home.js, index.html,
   cz.css). Đổi ?v= cz-app.js, cz-home.js, cz.css, cz-reader.css (bằng nhau). */
/* v60 (01/12/2026): trả lại SẠP BÁO cho hero chưa cấu hình slide (fallback 8 bộ
   mới nhất như trước — 1 bộ làm hero ẩn quạt bìa), token --star cho sao đã chấm
   (trang truyện từng fill đen vì --rd-star chỉ có ở trang đọc). Đổi ?v= cz-app.js,
   cz.css, cz-reader.css (bằng nhau). */
/* v61 (07/12/2026): SIDEBAR — chữa lỗi "mục bị bóp dẹt": <nav> là flex column nên
   các nhóm là flex item, flex-shrink mặc định 1 ⇒ danh sách dài hơn khung thì
   trình duyệt CO nhóm thay vì cho cuộn; nhóm cuối còn vài pixel, các mục Tác
   giả/Couple/Thể loại/Chuyển thể Series biến mất. Kèm: bỏ khung cuộn LỒNG NHAU
   (panel overflow-y:auto + nav overflow-y:auto), nhãn "KHÁM PHÁ" bị nuốt
   (lastGrp null), dải mờ báo còn nội dung, vạch accent bị cắt khi cuộn.
   cz.css đổi ⇒ ?v= cz.css + cz-reader.css đổi theo (t_css_split khoá hai ?v=
   này bằng nhau). KHÔNG quên bước này: thiếu nó thì trình duyệt giữ cz.css cũ
   trong kho SW và chủ trang mở lên vẫn thấy y nguyên bản lỗi. */
/* 12/12/2026: Ranking báo số liệu lưu tạm khi Worker chưa phản hồi, và trang đọc
   giải thích rõ cách đếm lượt đọc. Đổi hai URL script + shell để người dùng PWA
   không bị kẹt bundle cũ sau khi deploy. */
/* 15/12/2026: CHỮA ĐÁNH GIÁ SAO KẸT “Đang lưu đánh giá…” — cz-app.js gọi hash31()
   mà hàm này CHƯA TỪNG được định nghĩa ⇒ người ĐANG ĐĂNG NHẬP bấm sao là
   ReferenceError ngay trong CZ.rate(), lời hứa bị từ chối nên giao diện kẹt
   loading vĩnh viễn và POST /api/rate không bao giờ rời khỏi trình duyệt (điểm
   không lưu nên tải lại cũng không hiện “đã đánh giá”); cz-story.js bọc lời hứa
   + nốt .catch cho nạp điểm cũ để không bao giờ kẹt trạng thái loading. Đổi ?v=
   hai tệp + CZ_SW_VER để người dùng PWA không nhận bản lỗi từ kho shell. */
/* 15/12/2026 (lần 2 — audit giao diện 3 trang chi tiết): trang thể loại bấm menu
   xổ (Sắp xếp/Tình trạng/Năm) là menu tràn mép phải màn hình vì cz-genres.js
   KHÔNG có placePop() như trang chủ (data-w cũng không được đọc ⇒ menu to hơn
   thiết kế); trang một người (?q=) khung chờ vẽ 12 hàng .psk của danh sách người
   trong khi lưới thật là bìa truyện (nhảy bố cục lúc tải) và ô trạng thái trống
   thiếu lớp .wide (nằm gọn một cột 154px). Chủ trang chọn gộp thanh điều khiển
   trang thể loại trên máy hẹp (≤860px: bộ lọc trái · Sắp xếp phải cùng một hàng)
   ⇒ cz.css đổi, ?v= cz.css + cz-reader.css theo lệ t_css_split. Đổi ?v=
   cz-genres.js, cz-people.js, cz.css, cz-reader.css + CZ_SW_VER; vỏ the-loai
   sinh lại kèm </div> còn thiếu của #gOneWrap. */
/* 15/12/2026 (lần 3 — “Chương kết” không được rơi vào Ghi chú): parser dùng
   chung từng ném mọi tiêu đề “Chương …” KHÔNG đánh số vào nhóm 'note' — trang
   truyện hiện chúng trong khối “Ghi chú”, tiêu đề xám (.cha.k-note .nm) và
   mục lục không đếm vào “N chương”; thêm nữa CHAP_NUM_RE nuốt chữ “c” của
   “cuôi/cuối” thành số La Mã 100 (nhãn “100” oan). Sửa src/shared/chapters.js
   (nhánh CHAP_WORD_RE + \b sau La Mã + CHAP_TAIL_RE cho .txt), cz-story.js
   (quy group 'chap' về lớp k-main), worker/cms.js (import giữ nguyên “Chương
   kết”) và bản copy trong admin-real.js. Đổi ?v= cz-app.js + cz-story.js +
   CZ_SW_VER. */
/* 15/12/2026 (lần 4 — tinh chỉnh motion/skeleton cho “giảm chuyển động” chuẩn):
   (a) My Space để opacity:0 ở style gốc của .space-shelf/.space-book-cell và
   animation bị reduce tắt bằng none ⇒ người bật giảm chuyển động thấy ô tủ và
   ô truyện MẤT vĩnh viễn (style gốc = vô hình). Nay gốc thấy được, keyframe
   from-loại lo phần ẩn, fill both giữ --space-delay. (b) sheen của khung chờ
   cũng rơi về gradient .1 nguyên bản khi reduce tắt animation → sọc chéo đứng
   yên trên mọi khối chờ; nay display:none đúng như luật forced-colors. Khoá bằng
   t_motion_ui (7b) + t_skeleton. Đổi ?v= cz.css + cz-reader.css (luật bằng nhau
   của t_css_split) + CZ_SW_VER. */
/* 15/12/2026 (lần 5 — đầu trang chủ “lúc chưa hiện lịch sử đọc”): khối Đọc tiếp
   từng trơ đầu mục trên khoảng trắng từ lúc HTML tới khi registry về, và người
   đang đồng bộ tài khoản còn bị thấy “Bắt đầu từ đâu?” (sai thông điệp) rồi mới
   đổi lại “Đọc tiếp”. Nay có khung chờ riêng #resumeSk (CZ.skel(3,'prsk'), đúng
   hình .personal-card) dựng ngay lúc script nạp; nhánh loading giữ nguyên đầu
   mục “Đọc tiếp” + khung chờ, starter chỉ ra khi SẴN mà không có gì. Đổi ?v=
   cz-home.js + cz.css + cz-reader.css (bằng nhau) + CZ_SW_VER. */
/* 15/12/2026 (lần 6 — hiệu ứng CHẠM cho máy cảm ứng): chủ trang báo “animation
   trên mobile không hiển thị”. Đo code: entrance/shimmer/menu CHẠY bình thường
   trên mobile — thứ thật sự thiếu là hover (màn cảm ứng không có chuột) mà
   hover:none lại tắt hover-transform mà không có bản :active tương ứng ⇒ chạm
   card hoàn toàn tĩnh. Nay: trong lúc chạm, .card:active .th lên đúng trạng
   thái desktop thấy khi trỏ (nhấc2px + vòng accent + bóng, cùng khai báo với
   .card:hover .th); hàng chương .cha:active nháy màu ngay (hover trên touch
   phải đợi và dính). Không đụng prefers-reduced-motion — máy đang bật “Giảm
   chuyển động” vẫn tắt animation theo cài đặt hệ thống (chuẩn WCAG, test khoá).
   Đổi ?v= cz.css + cz-reader.css (bằng nhau) + CZ_SW_VER. */
/* v62 (15/12/2026): Đợt “nợ còn lại” 8 mục chủ trang duyệt (PR #172) —
   (1) Wake Lock giữ màn hình khi đọc (cz-story.js), (2) tìm kiếm trong Lịch
   sử đọc ở My Space (cz-space.js + cz.css), (3) nhãn rail “Mới cập nhật”
   chấp nhận đầu tiêu đề ngoại truyện (chỉ sửa bài kiểm t_home), (4) trang
   truyện 0 chương không còn TypeError (cz-story.js), (6) JSON-LD ba trang
   (html tĩnh — không cần ?v=), (7) toast reader cộng safe-area iPhone
   (cz-reader.css), (8) ⌘K tìm cả TÊN CHƯƠNG (cz-app.js). Đổi ?v=:
   cz-app.js b2→b3, cz-story.js b1→b2, cz.css + cz-reader.css c5→c6 (bằng
   nhau), cz-space.js 20261012n→20261215n; CZ_SW_VER a7→a8. */
/* v63 (15/12/2026): “Mới cập nhật” — bộ nhẹ chủ trang duyệt: cờ “Mới” chỉ còn
   ở thẻ nêu bật (7 dòng gọn đã có “N giờ trước”, cờ bên cạnh là trùng thông
   tin và tuần không có gì lên chương thì8 bộ cũ vẫn bị gắn cờ); huy hiệu
   “18+” cho bộ18+ trong dòng meta (khớp nhãn thư viện); tooltip thêm giờ
   tuyệt đối “— HH:MM dd/MM/yyyy”. Mã ở cz-home.js, luật .nmeta .b18 ở
   cz.css. Đổi ?v=: cz-home f2→f3, cz.css + cz-reader.css c6→c7 (bằng nhau);
   CZ_SW_VER a8→a9. */
/* 15/12/2026: Firebase Auth/Firestore + phiên Worker, cập nhật shell và cz-auth.js?v=20261226vip2. */
/* 23/12/2026: làm lại My Space theo bản mẫu mới — thêm tab 04 Hội viên (thẻ hạn
   dùng, chọn gói, công tắc huy hiệu, lịch sử thanh toán, khu Admin) ngay trong
   trang, hero gọn lại với con dấu Hội viên cạnh tên. Đổi ?v=: cz-space.js
   20261215n→20261223m8; CZ_SW_VER a82→a91. */
/* 24/12/2026: đồng bộ giao diện phần còn lại của My Space theo mockup — giấu
   thanh cuộn thanh tab (cz.css), thanh cuộn tự vẽ trong hộp "Thêm truyện vào
   tủ", huy hiệu VIP kiểu con dấu dùng chung, tab Hồ sơ 2 cột + thẻ xem trước
   công khai, thống kê kiểu thẻ; cửa sổ VietQR 3 bước nằm ở membership-ui.*
   (no-cache, không precache). Đổi ?v=: cz.css + cz-reader.css 20261219r1→
   20261224r1 (bằng nhau), cz-space.css r10→r11 (my-space/profile) và
   20261219r1→20261224r1 (trang truyện), cz-space.js m8→m9; CZ_SW_VER a91→a92. */
/* 24/12/2026 (đợt 2): menu "Chuyển sang tủ" hết tràn mép trái (lật neo .is-left),
   hộp danh mục thành bottom-sheet + nút chân chữ thường trên màn hẹp, thanh
   cuộn tự vẽ áp dụng được trên Chrome (bỏ scrollbar-width khỏi phần tử có
   ::-webkit-scrollbar — Chrome bỏ qua pseudo khi có thuộc tính chuẩn), huy
   hiệu VIP con dấu HAI TÔNG đúng mockup, tab Hồ sơ thêm mục Hiển thị & quyền
   riêng tư + nhãn "Đã sửa" + dán ảnh Ctrl+V + tab Chỉnh sửa/Xem công khai
   trên mobile. Đổi ?v=: cz-space.css r11→r12 (my-space/profile) và
   20261224r1→r2 (trang truyện), cz-space.js m9→m10; CZ_SW_VER a92→a93. */
/* 24/12/2026 (đợt F): tab Hồ sơ dựng lại theo mockup (panel kẻ mảnh + thẻ Hồ sơ
   công khai có tag Bản nháp + bình luận cỡ nhỏ), nút trên trang Không gian bỏ
   IN HOA, hộp Hội viên đổi tông ấm + import membership-ui.js có ?v (hết kẹt
   bản cũ), chip lọc danh mục to như mockup, huy hiệu VIP khoá kích thước.
   Đổi ?v=: cz-space.css r12→r13 / 20261224r2→r3, cz-space.js m10→m11,
   cz-story.js reader8→reader9, membership-ui vietqr-r2→r4; a93→a94.
   Cùng đợt (F2): vá tràn ngang tab Hồ sơ (grid implicit bị slug nowrap banh
   rộng), huỷ hộp cắt = giữ ảnh cũ (bỏ autoCrop256), bỏ 2 nút dư đầu tab Hồ sơ,
   Lịch sử đọc thành panel kẻ mảnh, Thống kê thêm cột chuyển sắc, modal Hội
   viên: ✕ hết lệch hàng + CTA "Tiếp tục thanh toán" + animation chuyển bước. */
/* 24/12/2026 (đợt F3, theo 8 ảnh góp ý): hộp Thêm truyện gọn phần đầu, menu
   Chuyển sang tủ hết bị thẻ kế đè/cắt (.pop-host), nút Đọc tiếp/Xóa ở Lịch sử
   phân màu, nút + huy hiệu VIP canh giữa lại, modal Hội viên bỏ kicker lặp
   chữ + giãn dòng thời gian + icon ✓ ở biên lai, tinh gọn câu chữ.
   ?v: css r13→r14/r3→r4, js m11→m12, story reader9→10, membership r4→r5. */
/* 24/12/2026 (đợt F4): huy hiệu VIP cạnh tên hạ đúng tâm, bật huy hiệu ⇒
   avatar viền chuyển sắc hồng (hero mask-ring + các vòng tab Hồ sơ), chip
   Xem trước về cuối hàng, ghi chú hộp cắt ảnh chuyển sr-only cho popup gọn.
   ?v: cz-space.css r14→r15/r4→r5, cz-auth fb1→fb2; a95→a96. */
/* 24/12/2026 (đợt F5): sửa GỐC vụ huy hiệu VIP lệch tên (margin-top của h1
   trong flex), viền VIP ôm sát avatar + pha từ --acc hết lạc tông, chân form
   hồ sơ hết dòng thừa (trạng thái chỉ hiện khi có nháp, lưu xong chỉ toast),
   hàng Lịch sử vào trang có nhịp so le, gọn thêm câu chữ.
   ?v: cz-space.css r15→r16/r5→r6, cz-space.js m12→m13; a96→a97. */
/* 24/12/2026 (đợt F5b): menu Chuyển sang tủ ở thẻ LƯỚI hết bị bìa cắt cụt —
   menu từng nằm trong .shelf-gcover (overflow:hidden bo góc bìa); nay là con
   trực tiếp của .shelf-gcard, neo dưới hàng nút. ?v: css r16→r17/r6→r7,
   js m13→m14; a97→a98. */
/* 24/12/2026 (đợt F6): huy hiệu VIP đổi sang icon sparkle 4 cánh theo SVG
   chủ trang đưa (hero/pill/preview/thẻ Hội viên/header); sửa pill header đè
   avatar — dưới 1280px .authbtn bị khóa width nên có huy hiệu thì nở theo
   nội dung. ?v: css r17→r18/r7→r8, js m14→m15, membership r5→r6; a98→a99. */
/* 24/12/2026 (đợt F7): bình luận của Hội viên — Worker gắn cờ vip theo
   member_badge (tôn trọng công tắc ẩn/hiện, gương qua /api/member-space);
   client vẽ viền lụa chuyển sắc + khe thở tối quanh avatar, tên hồng nhạt
   #f4c8d5 + sao sparkle. Viền avatar VIP ở hero/tab Hồ sơ đổi cùng kiểu lụa.
   ?v: cz.css r1→r2, cz-app cmt2→cmt3, cz-space.css r18→r19/r8→r9; a99→a100. */
/* 26/12/2026: khách mở My Space bị treo "Đang kiểm tra phiên đăng nhập…" —
   loadAccount lần hai rơi vào early-return không xoá status; boot() cz-auth
   thêm nhánh bắt lỗi để chuỗi Firebase hỏng vẫn chốt phiên ngay.
   ?v: cz-auth/cz-space vip1→vip2; a103→a104. */
/* 26/12/2026 (đợt 2): khu Quản trị Hội viên full-width (danh bạ + thanh cấp
   gói nêu rõ người nhận, hạn mới dự kiến) + link hồ sơ ngắn ?id=<12 hex>.
   ?v: cz-space.js vip2→vip3, cz-space.css vip1→vip3, member-admin-ui vip3;
   a104→a105. */
/* 26/12/2026 (đợt 3): bàn Quản trị Hội viên thêm chế độ "Chỉnh hạn · Thu hồi"
   (đặt đúng ngày hết hạn — lùi được khi cấp nhầm; thu hồi 2 bước) + ghi chú
   bù ngày lỗi ở chế độ Cộng ngày. ?v: cz-space vip3→vip4, member-admin-ui
   vip4; a105→a106. */
/* 26/12/2026 (đợt 4): SỬA LỖI ĐĂNG NHẬP "báo thành công mà không vô" —
   iPhone/iPad bị ép signInWithRedirect (Safari 16.1+ chặn bộ nhớ bên thứ ba
   nên redirect qua *.firebaseapp.com không mang phiên về) → đổi sang popup
   cho mọi máy; và onAuthStateChanged(null) lúc khởi động không được xoá
   phiên Worker 30 ngày còn hạn. ?v: cz-auth vip2→vip3; a106→a107. */
/* 23/12/2026 (soát toàn hệ thống): tủ truyện/tiến độ không được đòi
   client.auth.currentUser của SDK Firebase (phiên Worker là căn cứ) — hết
   "Phiên Firebase hết hạn" với người đang đăng nhập hợp lệ; đồng bộ D1 lỗi
   thì giữ cache uid thay vì tủ trống; chặn provider 'google' rác trong KV
   (không Client ID) tắt đăng nhập cả trang. ?v: cz-auth vip3→vip4,
   cz-personal 20261013notif1→20261223fix1; a107→a108. */
/* 29/12/2026 (a115): chuông thông báo v2 theo mockup notifications-v2 được duyệt —
   dòng “Chương X–Y”, nút × bỏ qua từng truyện, “Đánh dấu đã xem” + Hoàn tác,
   skeleton/khôi phục trống-lỗi, toast gộp (desktop đáy-phải · mobile đáy-giữa,
   thanh PWA nhấc lên), hộp push 3 lợi ích + “Không hỏi lại nữa” + trả focus.
   ?v: cz-app vip1→v2 · cz.css/cz-reader.css s1→t1 · cz-auth self1→a1 ·
   cz-story reader13→s1. Kèm sửa lỗi: toast không in chuỗi thô “Firebase: Error
   (auth/internal-error).” — dịch sang hướng dẫn tiếng Việt ở mọi đường đăng
   nhập/lượt lưu, và có CA4 khoá hành vi. a114→a115. */
/* 29/12/2026 (b115): CSP production chặn script đăng nhập thật — thêm
   apis.google.com + www.gstatic.com (Firebase Auth iframe/gapi) và beacon
   static.cloudflareinsights.com để console sạch; service worker tăng version
   để PWA đang cài nhận được bản có sửa lỗi đăng nhập từ PR #222. a115→b115. */
/* 29/12/2026 (b116): chuông thông báo đẩy hết kẹt trạng thái — footer trước nay suy
   “Bật/Tắt” từ Notification.permission (ở lại granted sau khi tắt) ⇒ từng tắt xong
   vẫn hiện “Bật” và bấm lại thành no-op, không bao giờ bật lại được từ chuông.
   Nay footer/nút bấm suy từ subscription THẬT (serviceWorker.pushManager.
   getSubscription), tự kiểm và vẽ lại khi chưa biết; unsubscribe/subscribe cập
   nhật trạng thái ngay. ?v cz-app v2→v3. b115→b116. */
/* 30/12/2026 (a117): cz-reader.css đổi màu khối .sc-chat (đợt màu: khung .045 /
   viền .095 / bong bóng .09 / tên Trái .78 · tên Phải hồng + bóng khung nhẹ),
   nên xoay ?v= của cz.css + cz-reader.css 20261229t1→20261230t1 trên mọi trang
   + PRECACHE (hai ?v= luôn bằng nhau — t_css_split khoá). b116→a117. */
/* 30/12/2026 (a118): hết chương làm lại kiểu colophon (phương án B duyệt qua
   preview) — sparkle hồng làm dấu mở, wordmark “Hết truyện”/“Còn tiếp” Literata
   nghiêng 400 nét thật (hết lỗi dấu tiếng Việt), rule dày–mỏng của sách in ngay
   dưới chữ, CTA thành pill outline lặng có mũi tên trượt khi hover; gỡ toàn bộ
   lớp ghi đè chồng nhau trên .rend/.endline/.endmark/.endsub. Vạch tiến độ đầu
   chương về 0 đúng nghĩa “phần chương đã đọc” (hết hiện 1/N khi chưa cuộn).
   cz-story.js s1→s2, cz.css/cz-reader.css t1→t2. a117→a118. */
/* 31/12/2026 (a124): vá sw.js lỗi cú pháp do chú thích a123 (cụm ký tự
   đóng khối chú thích nằm ngay giữa một tên tệp) — service worker mới
   không cài được. Cùng đợt (PR #230): ngày cập nhật chỉ ghi khi có chương
   mới lên sóng (/api/recount chỉ chép số chương; heal “thieu-ngay” chỉ
   backfill khi bản lưu đủ cũ; “Sửa bộ” không gán ngày cho bộ cũ thiếu
   ngày); VAN-AN-22-BO.md bị chặn khỏi Pages; t_updated chốt regex mới.
   KHÔNG đổi tệp cz-*, không đổi ?v=, admin.html vẫn ngoài PRECACHE.
   a123→a124. */
var CZ_SW_VER = '20261231a158';

/* kho shell theo version (update là thay kho mới, xoá kho cũ);
   kho trang/API/ảnh KHÔNG theo version để dữ liệu offline còn lại sau update */
var C_SHELL = 'ssochuz-shell-' + CZ_SW_VER;
var C_PAGES = 'ssochuz-pages';
var C_API = 'ssochuz-api';
var C_IMG = 'ssochuz-img';
var IMG_MAX = 200;
/* SW có được phép gọi mạng ra host ngoài không (đọc từ CSP của chính sw.js):
   null = chưa biết, true = được, false = bị chặn */
var IMG_REMOTE_OK = null;
var imgProbeAt = 0;
/* host ngoài bị chặn khi ĐANG offline (mạng đứt, không phải CSP) → nhớ riêng từng host */
var IMG_HOST_OFF = {};
/* URL đã nhường cho trình duyệt → đừng chặn lại lần nữa (chặn lại là thành vòng lặp) */
var IMG_HANDOFF = {};

var PRECACHE = [
  '/',
  '/truyen/',
  '/tac-gia/',
  '/couple/',
  '/the-loai/',
  '/my-space',
  '/profile',
  '/cz-space.js?v=20261229vip5',
  '/assets/brand/momo-logo.webp',
  '/cz.css?v=20261231t8',
  /* 2026-11-26: CSS riêng của trang truyện (tách khỏi cz.css). /truyen/ đã nằm
     trong shell nên giữ tệp này để đọc offline không mất kiểu. */
  '/cz-reader.css?v=20261231t8',
  '/cz-app.js?v=20261231v3',
  '/cz-home.js?v=20261231h2',
  '/cz-sched.js?v=20261206s2',
  '/cz-story.js?v=20261230s3',
  '/cz-people.js?v=20261219crumb',
  '/cz-genres.js?v=20261231g2',
  /* 31/12/2026 (1.30.0): trang Bình chọn (/khao-sat) + CSS của nó. Script quản trị cố ý KHÔNG precache như admin.html. */
  '/cz-poll.js?v=20261231p23',
  '/cz-poll.css?v=20261231p27',
  '/cz-config.js?v=20261228self1',
  /* 03/12/2026: trang chủ rơi về bản TĨNH khi Worker lỗi (/api/registry hỏng,
     Worker chạm trần 100k request/ngày rồi trả 1027, hoặc Supabase trả 402 từ
     02/01/2027). Bản tĩnh đó nằm ở /data/registry.json, mà tệp này TRƯỚC ĐÂY
     không precache ⇒ máy chưa từng tải thì lần đầu gặp sự cố vẫn thấy trang
     trống. 65 kB, tải một lần lúc cài, sau đó đọc offline được luôn. */
  '/data/registry.json',
  '/cz-stickers.js?v=20261012n',
  '/cz-auth.js?v=20261229a1',
  '/cz-personal.js?v=20261223fix1',
  /* bộ tính năng tương tác — giữ trong shell để đọc offline vẫn có
     vòng bốc bài. (cz-react.js đã bỏ khỏi PRECACHE: khối cảm xúc gỡ từ r90,
     không trang nào nạp tệp đó nữa ⇒ precache chỉ tốn 17 kB mỗi lần cài) */
  /* 2026-10-29: hero banner dùng chung (component của khối “Nổi bật hôm nay”) */
  '/cz-hero.js?v=20261215tactile7',
  /* vòng 16: trang Chuyển thể Series (nút Xem thêm) + script dựng trang đó */
  '/chuyen-the',
  '/cz-series.js?v=20261121r131',
  '/stickers/sso/full/sso-brick.webp',
  '/stickers/sso/full/sso-love-it.webp',
  '/stickers/sso/full/sso-cry-flood.webp',
  '/stickers/sso/full/sso-plot-twist.webp',
  '/stickers/sso/full/sso-popcorn-spy.webp',
  '/stickers/sso/full/sso-more.webp',
  '/stickers/sso/thumb/sso-brick.webp',
  '/stickers/sso/thumb/sso-love-it.webp',
  '/stickers/sso/thumb/sso-cry-flood.webp',
  '/stickers/sso/thumb/sso-plot-twist.webp',
  '/stickers/sso/thumb/sso-popcorn-spy.webp',
  '/stickers/sso/thumb/sso-more.webp',
  '/ssochuz.png?v=1'
];

/* §1.40 — FONT (assets/fonts/*.woff2) CỐ Ý KHÔNG nằm trong PRECACHE.
   Vì sao: hai họ chữ tự host nặng 248 kB (Literata 116 + Be Vietnam Pro 132). Nhét
   vào PRECACHE là MỖI lần cài và MỖI lần tăng CZ_SW_VER (kho shell bị thay mới)
   người đọc phải tải lại chừng đó — đúng thứ byte mà vòng trước đã cắt cz-react.js
   ra khỏi PRECACHE để tiết kiệm 17 kB.
   Offline vẫn có chữ đẹp, không cần precache, nhờ hai lớp sẵn có:
     1. mọi GET cùng origin đi qua swr() (dưới này) ⇒ font được lưu vào C_SHELL ngay
        lần vẽ đầu tiên, lần sau và khi đứt mạng thì đọc từ kho đó;
     2. _headers cho /assets/fonts/* `max-age=31536000, immutable` ⇒ lúc kho shell bị
        thay theo version, fetch() vẫn lấy font từ kho đệm HTTP của trình duyệt chứ
        không ra mạng lại.
   Còn lần ĐẦU chưa kịp tải thì `font-display: swap` cho chữ hiện ngay bằng font hệ
   thống trong stack dự phòng của --font / --font-head.
   §1.41 — admin-fonts.css (bản @font-face bóc từ src/cz.css cho riêng /admin) cũng
   KHÔNG vào PRECACHE, và lần này là đương nhiên: /admin vốn không nằm trong danh
   sách trên (trang quản trị cần mạng để đọc KV, _headers đặt no-store). Tệp 4,6 kB
   đó đi qua swr() như mọi GET cùng origin nên vẫn được giữ trong C_SHELL sau lần
   mở đầu; woff2 thì hưởng đúng hai lớp kể trên. */

/* API đọc của Worker — khớp theo ĐƯỜNG DẪN nên CZ_API đặt host nào cũng trúng */
function isApiRead(path) {
  return path === '/api/registry' || path === '/api/stats' || path === '/api/schedule' ||
    path === '/api/book' || path.indexOf('/api/book/') === 0 || path.indexOf('/api/book?') === 0;
}
function isApiWrite(path) {
  return path === '/api/view' || path === '/api/vote' || path === '/api/rate' || path === '/api/report' ||
    path.indexOf('/api/comments') === 0 || path === '/api/book' || path.indexOf('/api/book/') === 0 ||
    path === '/api/registry' || path === '/api/stats' || path === '/api/schedule' ||
    path.indexOf('/api/stats/') === 0 || path.indexOf('/api/admin/') === 0 || path.indexOf('/api/auth/') === 0 ||
    path === '/api/seed' || path === '/api/sync' || path === '/api/import' || path === '/api/recount' ||
    path === '/api/community/reactions' || path === '/api/community/brick' || path.indexOf('/api/membership/') === 0;
}

self.addEventListener('install', function (e) {
  /* precache “cố gắng hết sức”: 1 URL lỗi (vd môi trường dev không có rewrite
     /truyen/) cũng không được làm hỏng cả lần cài */
  e.waitUntil(caches.open(C_SHELL).then(function (cache) {
    return Promise.all(PRECACHE.map(function (u) {
      return cache.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
  }));
});

self.addEventListener('activate', function (e) {
  imgProbe();      /* biết chắc CSP của mình trước khi đứng ra tải hộ ảnh bìa */
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      /* chỉ dọn kho shell CŨ — kho trang/API/ảnh giữ lại để còn đọc offline */
      if (k.indexOf('ssochuz-shell-') === 0 && k !== C_SHELL) return caches.delete(k);
      return null;
    }));
  }).then(function () { return self.clients.claim(); }));
});

/* trang mới bấm “Tải lại” trong thanh cập nhật → SW mới chiếm quyền ngay */
self.addEventListener('message', function (e) {
  if (e && e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/* Đường GHI làm đổi NỘI DUNG (bộ truyện, chương, registry, lịch, seed/import).
   Phân biệt với đường ghi “tương tác” (/api/view, /api/vote, /api/rate,
   /api/comments…) — chỉ đổi số liệu/bình luận, không đổi mục lục. */
function isContentWrite(path) {
  return path === '/api/registry' || path === '/api/schedule' || path === '/api/book' ||
    path === '/api/seed' || path === '/api/sync' || path === '/api/import' ||
    path === '/api/recount' ||
    path.indexOf('/api/book/') === 0 || path.indexOf('/api/admin/') === 0;
}
/* ghi dữ liệu xong (PUT/POST/DELETE /api/*) → xoá cache API để lần đọc sau mới.
   `path` là đường vừa ghi: nội dung đổi thì xoá sạch; tương tác thì chỉ xoá
   đúng nhóm số liệu/bình luận. Vì sao phải discriminate: mỗi lượt ĐỌC một
   chương là một POST /api/view — bản cũ xoá TOÀN BỘ kho api theo mỗi lượt đọc
   nên mục lục vừa lưu bị mất ngay, lần mở trang sau lại đi mạng từ đầu (một
   phần cảm giác “load lâu” mà chủ trang báo 24/11). */
function invalidateApi(path) {
  var content = isContentWrite(String(path || ''));
  caches.open(C_API).then(function (cache) {
    cache.keys().then(function (keys) {
      keys.forEach(function (k) {
        if (content) { cache.delete(k); return; }
        var u = String((k && k.url) || k || '');
        if (u.indexOf('/api/stats') >= 0 || u.indexOf('/api/comments') >= 0) cache.delete(k);
      });
    });
  }).catch(function () {});
}

/* báo mọi tab của web (kể cả tab KHÔNG bị SW này điều khiển) rằng dữ liệu vừa
   đổi. Trang nhận được thì tự dọn memo + đọc lại phần của mình — xem
   CZ.onDataChanged() trong cz-app.js. Chỉ gọi sau khi Worker xác nhận ghi
   thành công, để một lần lưu hỏng không làm các tab khác reload vô ích. */
function notifyDataChanged(path) {
  try {
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (list) {
        (list || []).forEach(function (c) {
          try { c.postMessage({ type: 'CZ_DATA_CHANGED', path: String(path || '') }); }
          catch (e) {}
        });
      }).catch(function () {});
  } catch (e) {}
}

function netThenCache(req, cacheName, okOnly) {
  return fetch(req).then(function (res) {
    if (res && (okOnly ? res.ok : (res.ok || res.type === 'opaque'))) {
      var copy = res.clone();
      caches.open(cacheName).then(function (cache) { cache.put(req, copy); }).catch(function () {});
    }
    return res;
  });
}

/* network-first cho vài khoá NHỎ mà tính tươi là cả ý nghĩa: trả bản mạng khi
   có (và lưu lại), mất mạng mới dùng bản cũ để còn đọc offline.
   Vì sao registry cần: stale-while-revalidate trả bản CŨ trước rồi mới cập nhật
   cho lần sau ⇒ đăng chương xong, đúng lần mở trang đầu tiên người đọc vẫn thấy
   số liệu/NGÀY CẬP NHẬT của lần trước (“đăng hôm nay mà vẫn hiện ngày cũ”).
   Registry chỉ ~64 KB nên tải lại mỗi lần mở trang không đáng kể. */
function netFirst(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return fetch(req).then(function (res) {
      if (res && res.ok) {
        var cc = String(res.headers.get('cache-control') || '').toLowerCase();
        if (cc.indexOf('no-store') >= 0 || cc.indexOf('private') >= 0) {
          cache.delete(req).catch(function () {});
        } else {
          var copy = res.clone();
          cache.put(req, copy).catch(function () {});
        }
      }
      return res;
    }).catch(function () {
      return cache.match(req).then(function (hit) { return hit || Response.error(); });
    });
  });
}

/* Thứ trang chủ/trang truyện đọc để vẽ số chương + NGÀY CẬP NHẬT */
function isTinyFresh(path) {
  return path === '/api/registry' || path === '/data/registry.json';
}

/* Mục lục / chương / lịch / số liệu: dữ liệu đổi NGAY khi chủ trang bấm Lưu.
   `swr` (bên dưới) trả bản CŨ trước rồi mới đi lấy bản mới cho LẦN SAU ⇒ đăng
   xong chương mà mở trang truyện vẫn thấy danh sách cũ, phải refresh lần nữa
   (lỗi “cập nhật trễ” chủ trang báo 24/11). `netFirst` thì lần nào cũng đợi
   mạng, kể cả khi bản trong kho vừa mới được ghi cách đây vài giây.

   `freshFirst` ghép hai cái: bản trong kho còn “tươi” (dưới FRESH_MS) thì trả
   NGAY cho nhanh; quá hạn thì đợi mạng nhưng chỉ tới NET_WAIT_MS — mạng chậm
   quá vẫn trả bản cũ trước (coi như update nền) để trang không trắng. Mất mạng
   thì dùng bản cũ, đọc offline vẫn như cũ. */
var FRESH_MS = 60000;
var NET_WAIT_MS = 3500;
/* fetch rồi chép vào kho kèm mốc giờ `x-cz-cached-at` — freshFirst dựa vào mốc
   đó để biết bản trong kho còn tươi không. Trả về phản hồi GỐC cho trang; bản
   trong kho là bản sao nên body của phản hồi gốc chưa bị ai đọc. */
function netAndStore(req, cacheName) {
  return fetch(req).then(function (res) {
    if (res && res.ok) {
      var cc=String(res.headers.get('cache-control')||'').toLowerCase();
      if(cc.indexOf('no-store')>=0||cc.indexOf('private')>=0){caches.open(cacheName).then(function(cache){cache.delete(req).catch(function(){})});return res;}
      try {
        var copy = res.clone();
        var h = new Headers(copy.headers);
        h.set('x-cz-cached-at', String(Date.now()));
        caches.open(cacheName).then(function (cache) {
          cache.put(req, new Response(copy.body, {
            status: copy.status, statusText: copy.statusText, headers: h
          })).catch(function () {});
        }).catch(function () {});
      } catch (e) {}
    }
    return res;
  });
}
function freshFirst(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var cachedAt = 0;
      try { cachedAt = parseInt((hit && hit.headers.get('x-cz-cached-at')) || '0', 10) || 0; } catch (e) {}
      if (hit && cachedAt && Date.now() - cachedAt < FRESH_MS) return hit;
      var net = netAndStore(req, cacheName).catch(function () { return null; });
      if (!hit) return net.then(function (r) { return r || Response.error(); });
      return Promise.race([net, new Promise(function (done) {
        setTimeout(function () { done(null); }, NET_WAIT_MS);
      })]).then(function (res) {
        if (res) return res;
        net.catch(function () {});      /* mạng cứ chạy nốt trong nền, kho tự mới */
        return hit;
      });
    });
  });
}

/* stale-while-revalidate: có cache thì trả ngay, đồng thời tải mới cho lần sau */
function swr(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var net = netThenCache(req, cacheName, true).catch(function () { return hit || Response.error(); });
      return hit || net;
    });
  });
}

/* ===================== ẢNH BÌA ==============================================
   Bìa truyện phần lớn nằm ở host NGOÀI: cdn-local.mebmarket.com, pbs.twimg.com,
   m.media-amazon.com, i.mydramalist.com, image.tmdb.org… Service worker là một
   “văn bản” riêng, nên nó chịu **CSP của chính tệp sw.js** (xem `_headers`),
   không phải CSP của trang. connect-src trong đó chỉ mở 'self' + workers.dev/
   supabase/e2b → mọi lần SW đứng ra `fetch()` ảnh ở host ngoài đều bị chặn
   ngay, và bản cũ trả về ảnh lỗi ⇒ trang gỡ bìa đi.
   Triệu chứng đúng như người dùng báo: LẦN ĐẦU mở trang thì bìa hiện (SW chưa
   nắm quyền, trình duyệt tự tải), tới lúc F5 — SW đã nắm quyền — là mất sạch bìa.

   Nay, ba lớp theo thứ tự:
   1. TỰ ĐỌC CSP CỦA CHÍNH MÌNH — đọc header `connect-src` của phản hồi sw.js.
      Chỉ khi CSP thật sự cho ra ngoài thì SW mới đứng ra tải hộ bìa (⇒ cache
      được, đọc offline có bìa). Chưa biết / bị chặn ⇒ **để trình duyệt tải**:
      bìa vẫn hiện, không có request lỗi nào trong console.
   2. Nếu đang tải hộ mà bị chặn (CSP đổi sau khi SW đã cài, mạng đứt…) ⇒ trả
      **302 về đúng URL** để TRÌNH DUYỆT tự đi lấy, và nhớ lại (URL vừa nhường,
      host ngoài đang offline) ⇒ lần sau SW đứng ngoài luôn: không lặp chuyển
      hướng, không rác console.
   3. KHÔNG BAO GIỜ trả ảnh lỗi cho bìa (không `Response.error()`).
   `_headers` đã mở riêng `connect-src *` cho /sw.js nên bình thường SW vẫn tải
   hộ được — bìa vẫn nằm trong kho offline như thiết kế.
   ========================================================================= */
function isRemote(url) { return url.origin !== self.location.origin; }
/* CSP có cho gọi mạng ra host ngoài không (đọc đúng dòng connect-src).
   Chỉ nhận khi CSP mở cho MỌI nơi: `*` hoặc nguồn theo giao thức (`https:`).
   Kể cả khi CSP có `https://*.workers.dev` — vẫn KHÔNG tính là mở, vì host ảnh
   bìa (mebmarket, twimg, amazon…) không nằm trong danh sách đó. Có CSP mà không
   đọc được gì ⇒ coi như chặn (thà để trình duyệt tải bìa còn hơn thử rồi lỗi). */
function cspAllowsRemote(csp) {
  if (!csp) return true;                          /* không có CSP ⇒ không ai chặn */
  var m = /connect-src([^;]*)/i.exec(csp) || /default-src([^;]*)/i.exec(csp);
  var parts = (m ? m[1] : '').toLowerCase().split(/\s+/);
  for (var i = 0; i < parts.length; i++) {
    if (parts[i] === '*' || parts[i] === 'https:' || parts[i] === 'http:') return true;
  }
  return false;
}
/* hỏi chính phản hồi sw.js xem CSP đang áp cho mình là gì.
   Dùng cache: 'force-cache' — bản sw.js trong cache trình duyệt chính là phản hồi
   đã cài SW này (đúng CSP đang áp cho nó), lại không tốn request mỗi lần SW khởi
   động. Không đọc được (chưa có cache, mạng lỗi) ⇒ null = chưa biết. */
function imgProbeNow() {
  return fetch(self.location.href, { cache: 'force-cache' }).then(function (res) {
    return cspAllowsRemote((res && res.headers.get('content-security-policy')) || '');
  }).catch(function () { return null; });
}
/* dò một lần cho mỗi lần SW khởi động (thử lại cách nhau 60 giây nếu chưa ra kết quả) */
function imgProbe() {
  if (IMG_REMOTE_OK !== null) return;
  var now = Date.now();
  if (imgProbeAt && now - imgProbeAt < 60000) return;
  imgProbeAt = now;
  imgProbeNow().then(function (v) { if (v !== null) IMG_REMOTE_OK = v; }).catch(function () {});
}
/* đã nhường cho trình duyệt rồi thì đừng chặn lại */
function imgSkip(url) {
  if (IMG_HANDOFF[url.href] === 1) return true;
  return isRemote(url) && IMG_HOST_OFF[url.host] === 1;   /* host ngoài hỏng khi đang offline */
}
/* chỉ lưu ảnh thật: vài CDN trả trang HTML 200 khi chặn hotlink — lưu vào là hỏng bìa mãi */
function isImgRes(res) {
  if (!res) return false;
  if (res.type === 'opaque') return true;      /* không đọc được header → cứ thử lưu */
  if (!res.ok) return false;
  var ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct === '' || ct.indexOf('image/') === 0;
}
/* 302 về đúng URL: lần này để trình duyệt đi lấy ảnh, không qua CSP của sw.js */
function imgHandoff(req) {
  IMG_HANDOFF[req.url] = 1;
  try {
    var u = new URL(req.url);
    IMG_HANDOFF[u.href] = 1;
    if (!isRemote(u)) return handOffRes(req.url);
    var nav = self.navigator || {};
    /* Đang có mạng mà fetch vẫn bị từ chối ⇒ gần như chắc chắn CSP chặn host ngoài,
       không phải mạng hỏng. Từ đây thôi đứng ra tải hộ ảnh host ngoài, để không
       phải nếm lại lỗi đó cho từng tên miền ảnh một (rác console).
       Nếu đang OFFLINE thì chỉ nhớ riêng host đó — mở lại web là thử lại. */
    if (nav.onLine === false) IMG_HOST_OFF[u.host] = 1;
    else IMG_REMOTE_OK = false;
  } catch (e) {}
  return handOffRes(req.url);
}
function handOffRes(url) {
  return new Response('', { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } });
}

/* ảnh: cache-first + giới hạn 200 mục (xoá ảnh cũ nhất khi đầy) */
function imgFirst(req) {
  return caches.open(C_IMG).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) {
        /* chạm lại để ảnh hay xem không bị dọn (keys() trả theo thứ tự chèn) */
        /* Cache.put() consumes its Response. Clone before re-inserting so the
           response returned to the page remains readable and Chrome does not log
           “Response body is already used”. */
        cache.delete(req).then(function () { cache.put(req, hit.clone()); }).catch(function () {});
        return hit;
      }
      return fetch(req).then(function (res) {
        if (isImgRes(res)) {
          var copy = res.clone();
          cache.put(req, copy).then(function () {
            cache.keys().then(function (keys) {
              var extra = keys.length - IMG_MAX, i = 0;
              (function next() {
                if (i < extra) cache.delete(keys[i++]).then(next, next);
              })();
            });
          }).catch(function () {});
        }
        return res;
      }).catch(function () {
        /* bị CSP chặn (hoặc mạng đứt): TUYỆT ĐỐI không trả ảnh lỗi nữa — mất bìa */
        return imgHandoff(req);
      });
    });
  });
}

/* chuyển trang: online thì lưu lại bản mới; offline thì mở bản đã lưu */
function navFallback(req) {
  return netThenCache(req, C_PAGES, true).catch(function () {
    return caches.match(req).then(function (hit) {
      if (hit) return hit;
      var path = '/';
      try { path = new URL(req.url).pathname; } catch (e) {}
      /* truyện chưa từng mở mà offline: ít nhất cũng lên được shell + báo rõ */
      if (path.indexOf('/truyen/') === 0 || path.indexOf('/reader') === 0) return caches.match('/truyen/');
      return caches.match('/');
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request, url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  /* /__/auth/* + /__/firebase/* (23/12/2026): các trang handler đăng nhập
     Firebase phục vụ cùng nguồn qua functions/__/[[path]].js. SW tuyệt đối
     không cache/không fallback shell cho các URL này — dính cache là luồng
     đăng nhập nhận trang cũ/sai và đứt giữa chừng. */
  if (url.origin === self.location.origin && url.pathname.indexOf('/__/') === 0) {
    e.respondWith(fetch(req, { cache: 'no-store' })); return;
  }

  // Never persist authenticated/profile responses, including public shelf visibility.
  /* /api/personal* (05/12/2026): tủ truyện + tiến độ đọc trên KV — dữ liệu
     RIÊNG của từng người. Phải chặn dứt khoát theo ĐƯỜNG DẪN, không chỉ dựa
     vào header authorization: khi phiên hết hạn, request không có header, và
     nếu rơi vào nhánh cache thì người này có thể đọc được tủ của người trước
     trên cùng máy. */
  if ((req.headers && (req.headers.has('authorization') || req.headers.has('x-admin-key'))) ||
      /^\/api\/(me\/|profiles\/|rate\/me|personal($|\/))/.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-store' })); return;
  }

  /* ---- KHÔNG cache request ghi; ghi API xong thì xoá cache API ---- */
  if (req.method !== 'GET') {
    if (isApiWrite(url.pathname)) {
      e.respondWith(fetch(req).then(function (res) {
        invalidateApi(url.pathname);
        /* Ghi NỘI DUNG xong ⇒ báo mọi tab đang mở của web (trang chủ, trang
           truyện, trang đọc) tự đọc lại dữ liệu. Không có bước này thì chủ
           trang đăng chương xong vẫn phải tự refresh tab kia mới thấy (lỗi
           24/11). Riêng /api/view (đếm lượt đọc) không báo — mỗi lượt đọc một
           lần là các tab refresh lia lịa. */
        if (res && res.ok && isContentWrite(url.pathname)) notifyDataChanged(url.pathname);
        return res;
      }));
    }
    return;   /* POST/PUT khác: để trình duyệt tự xử, SW không động vào */
  }

  /* Trang chủ động đòi bản mới nhất (mục lục/chương vừa đăng). Vẫn đi thẳng
     mạng, nhưng lưu lại kho để lần sau và offline có bản dùng được — bản cũ
     của nhánh này chỉ fetch() rồi bỏ, nên kho không bao giờ được lấp.
     ⚠ KHÔNG lưu khi request mang khoá quản trị: GET /api/registry của /admin
     trả registry đầy đủ (kể cả trường riêng), cất vào kho chung là người đọc
     sau đó trên cùng máy có thể nhận nhầm bản đó. */
  /* URL mang `token=` là truyện khoá mật mã ĐÃ MỞ (1.23.0): nội dung chỉ dành cho
     người vừa nhập đúng mật mã — KHÔNG chép vào kho, mạng trực tiếp. Bản cũ gộp
     theo ĐƯỜNG DẪN nên /api/book/<slug>?token=… đi vào freshFirst và bị lưu vào
     ssochuz-api: sau khi chủ web đổi mật mã, bản đầy đủ vẫn nằm trong Cache
     Storage của máy; offline lại đọc được nội dung không cần token. Worker nay
     cũng trả cache-control: private, no-store cho các phản hồi này. */
  if (url.searchParams.has('token') || url.pathname.indexOf('/api/membership/') === 0) { e.respondWith(fetch(req, { cache: 'no-store' })); return; }

  if (req.cache === 'no-store') {
    var keyed = !!(req.headers && (req.headers.has('authorization') || req.headers.has('x-admin-key')));
    e.respondWith(isApiRead(url.pathname) && !keyed ? netAndStore(req, C_API) : fetch(req));
    return;
  }

  if (req.mode === 'navigate') { e.respondWith(navFallback(req)); return; }
  if (isApiRead(url.pathname)) {
    /* registry: bản mạng trước (xem netFirst) để ngày cập nhật không trễ một lượt */
    e.respondWith(isTinyFresh(url.pathname) ? netFirst(req, C_API)
      : freshFirst(req, C_API));
    return;
  }
  if (url.origin === self.location.origin && url.pathname.indexOf('/data/') === 0) {
    e.respondWith(isTinyFresh(url.pathname) ? netFirst(req, C_API)
      : freshFirst(req, C_API));
    return;
  }
  /* ảnh bìa có khi không gắn destination (trình duyệt cũ) → bắt thêm theo đuôi */
  if (req.destination === 'image' || /\.(png|jpe?g|gif|webp|svg|ico|avif)(\?|#|$)/i.test(url.pathname)) {
    /* bìa ở host NGOÀI: chỉ đứng ra tải hộ khi CHẮC CHẮN được phép (xem khối ẢNH BÌA).
       Chưa biết thì kịp dò CSP và lần này để trình duyệt tự tải — bìa luôn hiện. */
    if (isRemote(url) && IMG_REMOTE_OK !== true) { imgProbe(); return; }
    /* URL/host vừa nhường cho trình duyệt: đi thẳng, không chặn lại (chặn lại là mất bìa) */
    if (!imgSkip(url)) e.respondWith(imgFirst(req));
    return;
  }
  /* tệp tĩnh cùng host (js/css/manifest/icon): có mới dùng mới, offline dùng cũ */
  if (url.origin === self.location.origin) { e.respondWith(swr(req, C_SHELL)); return; }
  /* còn lại (Giscus, Supabase, Google…): mạng trực tiếp, không cache */
});

/* ================= THÔNG BÁO ĐẨY "RA CHƯƠNG MỚI" =====================
   Worker gửi payload {title, body, url, tag} đã mã hoá; SW hiện notification,
   bấm vào thì mở thẳng URL chương (ưu tiên tab đang mở của web). */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  var title = d.title || 'ssochuz library';
  var opt = {
    body: d.body || 'Có chương mới!',
    icon: '/ssochuz.png',
    badge: '/ssochuz.png',
    tag: d.tag || 'chuong-moi',
    renotify: true,
    lang: 'vi',
    data: { url: d.url || '/' }
  };
  e.waitUntil(self.registration.showNotification(title, opt));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    /* ưu tiên tab đang mở của web: chuyển thẳng tới chương rồi focus */
    for (var i = 0; i < list.length; i++) {
      try {
        if (new URL(list[i].url).origin === self.location.origin && 'focus' in list[i]) {
          var c = list[i];
          return ('navigate' in c ? c.navigate(url) : Promise.resolve(c)).then(function (x) { return x.focus(); });
        }
      } catch (err) { /* url lạ thì bỏ qua tab này */ }
    }
    if (clients.openWindow) return clients.openWindow(url);
  }));
});
