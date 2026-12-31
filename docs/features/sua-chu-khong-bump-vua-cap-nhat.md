# Sửa chữ chương cũ / sửa thông tin bộ KHÔNG được làm bộ nhảy vào "Vừa cập nhật"

> Yêu cầu chủ trang: “nhiều lúc t vô tình sửa j đó trong chương/thông tin truyện
> cũ, làm cách nào để cái đó không rơi vào vừa cập nhật”.

## Nguyên tắc chốt

`updated` (ngày) và `updatedAt` (ISO giờ, chỉ tiến) trong registry **chỉ được
ghi khi có chương mới thực sự lên sóng cho độc giả**:

1. `putChapter` / `putBook` → `syncCountToRegistry` — chỉ khi số chương **đang
   hiện** tăng thực sự (`liveBefore`, lấy từ bản cũ trên KV) hoặc chương
   nháp/ẩn/hẹn giờ chuyển sang hiện (`wentLive`);
2. Cron chương hẹn giờ tới mốc (`publishDueChapters`, cần đôi bằng chứng
   `schedNext` đã qua **và** số chương tăng);
3. Nhập chương từ Blogger (` nov.updated = vnDay()`);
4. Heal `chuong-moi-hon` (chương mang mốc `at` mới hơn ngày đang ghi).

Sửa chữ chương cũ, đổi thứ tự, lưu nháp, sửa metadata/mô tả/bìa — **không bao
giờ** ghi ngày vì bất kỳ lý do nào trong 4 đường trên.

## Các "cửa hở" đã bịt (31/12/2026)

1. **`/api/recount` (`applyRealCounts`)**: trước đây coi `real > was` (số chương
   thật so với registry) là "có chương mới" → `bumpUpdated(now)`. Registry là
   bản chép tay nên dễ lệch sau khôi phục/đối chiếu sổ — bấm lại là bộ lên đầu
   "Mới cập nhật" dù không ai đăng chương. Nay recount chỉ sửa số chương/nhãn/
   `countLabel`/`lastChapter`, **không đụng ngày**.
2. **Cron heal `thieu-ngay` (`healStaleUpdated`)**: bản thiếu ngày trước đây
   được gán `updated = vnDay(metadata.saved)` — mà `metadata.saved` bump ở MỌI
   lần lưu sách, kể cả cú sửa lỗi chính tả. Ghi chú trong code hứa "chỉ khi
   bản lưu đủ cũ" nhưng không có kiểm tra nào. Nay chỉ backfill khi
   `Date.now() - savedMs ≥ HEAL.minLagMs` (20h); bản lưu mới ⇒ bỏ qua lượt
   cron này.
3. **Admin “Sửa bộ” (`metaFromForm`) và `syncMetaCounts`**: bộ **cũ** thiếu
   ngày trước đây bị gán `today()` khi lưu metadata/số chương → nhảy lên đầu.
   Nay chỉ **bộ mới** (base rỗng) ghi ngày hôm nay; bộ cũ thiếu ngày thì để
   thiếu — web xếp xuống cuối; ngày được Worker ghi khi chương mới lên sóng.

## Hành vi ngoài web

- `upMs = max(updatedAt, dayMs(updated))` (src/cz-app.js): bộ thiếu cả hai xếp
  xuống cuối mục “Mới cập nhật” — đúng ý “không rõ thì không đẩy lên đầu”.
- Front-end không đổi.

## Kiểm thử

- `tests/t_worker.mjs` khối **11d** ca (f): recount thấy số chương tăng → số
  chương/nhãn được sửa đúng, `updated` **giữ nguyên**, không bịa `updatedAt`.
  Ca (b, c, d, e, g, h, j) và khối **11e** giữ nguyên (đường publish thật).
