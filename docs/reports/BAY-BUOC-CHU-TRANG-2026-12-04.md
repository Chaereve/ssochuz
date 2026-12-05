# Ba việc chỉ chủ trang làm được — bấm ở đâu, thấy gì

Ngày: 2026-12-04 · Nối tiếp
[`DO-HAN-MUC-CLOUDFLARE-2026-12-04.md`](./DO-HAN-MUC-CLOUDFLARE-2026-12-04.md) §3
và [`SO-TAY-ROI-SUPABASE-R2-2026-12-03.md`](./SO-TAY-ROI-SUPABASE-R2-2026-12-03.md) §3a.

> **Vì sao có tệp này:** ba việc dưới đây cần quyền mà máy làm việc KHÔNG có
> (`ADMIN_KEY` của Worker, token Cloudflare, quyền cài đặt repo). Máy đã làm
> xong phần của nó; còn lại là ba thao tác tay. Mỗi việc ghi theo đúng thứ tự
> bấm, kèm **thấy gì là đúng** và **thấy gì là sai** — để không phải đoán.
>
> Việc ③ (bật lịch chạy) đã được máy làm luôn trong repo, không cần bạn bấm gì;
> ghi lại ở đây để biết nó đã bật và tắt lại ở đâu.

---

## ① Sao lưu 6 bộ còn bìa ở Supabase (≈2 phút, quan trọng nhất)

**Vì sao trước tiên:** Supabase đã vượt egress (8,9/5 GB) và trả **402 từ
02/01/2027** — nghĩa là ảnh chết hẳn. Mỗi lượt xem/ chia sẻ một thẻ có ảnh đó
hôm nay vẫn tính vào egress. Đây là việc duy nhất **đang** gây hại thật.

### Bấm ở đâu

1. Mở **`/admin`** của trang (bản thật, không phải bản xem thử) → đăng nhập.
   Cần `ADMIN_KEY` — chìa mà **chỉ bạn** có.
2. Vào tab **“Kiểm tra dữ liệu”**.
3. Kéo xuống thẻ **“Kho ảnh & lưu trữ tràn”**, phụ đề *“dọn Supabase → R2”*.
   Trong thẻ có dòng *“Kho ảnh R2: đang dùng · Supabase: đang dùng”* và 2 nút
   **xanh**:
   - **“Sao lưu bìa về R2”** ← bấm cái này trước (6 bộ đang thiếu đều là **bìa**)
   - “Sao lưu ảnh chương về R2” ← chỉ cần khi dòng dưới báo còn **ảnh chương**
4. Bấm **“Sao lưu bìa về R2”**. Nút tự chạy từng lượt và tự dừng trước hạn 50
   subrequest/ngày của Cloudflare Free. Dòng kết quả dưới thẻ đổi theo từng lượt:

   ```
   Lượt 1: +8 ảnh · 24/40 subrequest · còn nữa
   Lượt 2: +8 ảnh · 24/40 subrequest · còn nữa
   ...
   Xong 2 lượt: sao lưu 12 bìa, viết lại 12 link.
   ```

   Thấy chữ **“đã xong”** hoặc **“Xong … lượt”** là hết việc. Nếu dòng ghi
   *“đã dừng ở 8 lượt — bấm lại để làm tiếp”* thì **bấm lại** sau vài giây.
5. Kiểm lại bằng đúng một lệnh, ở máy có repo:

   ```bash
   npm run check:quota
   ```

   Đúng khi thấy:

   ```
   ✓ Không còn ảnh nào trỏ Supabase (bìa + ảnh chương).
   ```

   (Trước khi làm, dòng đó đọc: *“BÌA còn trỏ Supabase (6 bộ: buy-my-boss, pls-love,
   juliet-n-juliet, nguoi-chong-lanh-lung-cua-co-vo-beo…)”*.)

### Ba điều dễ hiểu nhầm

- **Bấm nhiều lần không nhân bản.** Ảnh đã có thì máy đếm `already`, không tải
  lại, không sinh bản sao (khoá là băm URL).
- **6 bộ này là bìa, không phải ảnh chương.** Nhưng repo vẫn còn **3 ảnh chương
  của bộ `co-vo-ho-danh-da-cua-toi`** trỏ Supabase. Ba chỗ khác nhau, xử lý khác
  nhau — `npm run check:quota` in đúng 3 dòng này:
  - bản tĩnh trong repo (`data/book/*.json`) → chạy `npm run og` sau khi sửa;
  - bản trên **KV** (người đọc thật) → nút **“Sao lưu ảnh chương về R2”**;
  - **bài gốc trên Blogger** → phải thay ảnh ngay trong bài viết; Worker **không
    được cấp quyền ghi lên Blogger**, nên không lô nào sửa hộ được.
- **Nút bị mờ (khoá):** thẻ ghi *“Đang khoá · chưa nối Worker hoặc hết quota”* ⇒
  trang chưa nối được Worker (xem chip trạng thái ở đầu trang), không phải lỗi nút.

### Máy đã làm sẵn phần nào

- **Thẻ chia sẻ (`og:image`) của cả 67 bộ giờ trỏ bìa tĩnh `/assets/covers/…`**
  thay vì link gốc. Trước đây bot Zalo/Facebook tải nguyên ảnh từ Supabase mỗi
  lần có người chia sẻ link (bot không chạy JS, nên nhìn web không thấy). Nay
  băng thông $0 và ảnh không chết khi Supabase trả 402. Bài kiểm
  `tests/t_og_cover_static.mjs` khoá điều này, kể cả trường hợp "tệp được nêu
  nhưng không có thật".

---

## ② Đặt token để đo hạn mức CẢ TÀI KHOẢN (≈1 phút)

**Vì sao:** trần nguy hiểm nhất — **100.000 request/ngày** — là trần **dùng
chung** cho `chuseoz-cms`, `ssochuz-community` và mọi Worker trong tài khoản.
Chưa có token thì `npm run check:quota` chỉ đo được phần của repo và **không biết
mình đang ở 12% hay 94%**.

### Cần đúng MỘT thứ: token

Mã tài khoản **không phải bí mật** nên đã nằm sẵn trong `worker/wrangler.toml`
(dòng `CLOUDFLARE_ACCOUNT_ID`, cạnh `SUPABASE_URL`). Đặt ở đó là cố ý: mỗi lần
`npx wrangler deploy`, Cloudflare thay **toàn bộ** biến thường bằng đúng khối
`[vars]` của tệp — biến đặt tay trên dashboard sẽ biến mất (đúng sự cố 23/09 đã
làm mất `SUPABASE_URL`). Vì vậy máy đã điền sẵn; tự đọc từ tệp.

### Tạo token (Cloudflare)

1. Mở <https://dash.cloudflare.com/profile/api-tokens> (đăng nhập tài khoản
   Cloudflare của trang).
2. **Create Token** → **Create Custom Token**.
3. Name: `ssochuz-quota-read`.
4. **Permissions**: `Account` · `Account Analytics` · **Read**. Đúng một dòng này.
5. **Account Resources**: chọn tài khoản của bạn.
6. **Continue to summary** → **Create Token** → **Copy**.
   Token chỉ hiện **một lần**; không copy được nữa thì tạo token mới.

> Token này **chỉ đọc**. Nó không deploy, không sửa KV, không đổi cấu hình.
> Đừng dán vào tệp trong repo: `npm test` có bài `check_secrets` sẽ báo đỏ —
> đúng như mong muốn.

### Đặt vào GitHub

1. Repo → **Settings** → **Secrets and variables** → **Actions**.
2. Tab **Secrets** → **New repository secret**
   - Name: **`CLOUDFLARE_API_TOKEN`**
   - Secret: dán token vừa copy → **Add secret**
3. (Không bắt buộc) Tab **Variables** → `CLOUDFLARE_ACCOUNT_ID`: chỉ cần nếu bạn
   muốn đo một tài khoản **khác** với mã trong `wrangler.toml`. Để trống là bình
   thường — máy tự đọc mã trong tệp.

> Đã có sẵn secret `CLOUDFLARE_API_TOKEN` cho workflow deploy? Có hai cách, cả
> hai đều đúng: (a) sửa token đó, thêm quyền **Account Analytics · Read** — quyền
> này không ảnh hưởng việc deploy; (b) tạo token riêng ở trên rồi cập nhật secret
> — cùng một tên, nên workflow deploy dùng luôn token này.

### Chạy thử

1. Repo → tab **Actions** → chọn **“Đo hạn mức Cloudflare”** → **Run workflow**
   → **Run workflow** (nhánh `main`).
2. Mở run vừa chạy → khối **Summary**. Đúng khi thấy bảng:

   ```
   === A · DỮ LIỆU CỦA REPO (không cần token) ===   ← luôn có
   === B · CẢ TÀI KHOẢN · ngày … (UTC) ===          ← chỉ có khi token đúng
     Worker chuseoz-cms          … request · … lỗi
       ok   Request Worker (cả tài khoản)  ███·…   13.6%  13.579/100.000 · ngày
   ```

- Chỉ có phần **A** ⇒ token chưa đúng/thiếu quyền. Run vẫn **xanh** (cố ý):
  thiếu quyền đọc Analytics không phải lỗi của repo, và một bài đỏ mãi sẽ bị tắt.
  Đọc dòng cảnh báo `::warning::` ở đầu tệp tóm tắt để biết thiếu gì.
- Dòng nào có **⚠** ⇒ mục đó đã ≥ **70%** trần. Gửi lại bảng cho máy để tính
  bước giảm tải (bước ③ trong báo cáo hạn mức).
- Ngày trong bảng là **ngày UTC** (hạn mức Cloudflare reset 00:00 UTC = 07:00
  giờ VN), không phải ngày máy bạn.

Chạy tay ở máy cũng được, một lệnh:

```bash
CLOUDFLARE_API_TOKEN=… npm run check:quota
```

---

## ③ Lịch tự chạy — đã bật, không cần bấm

Máy đã bật trong repo, bạn chỉ cần biết nó tồn tại và tắt ở đâu:

- **“Sao lưu bìa về repo”** (`.github/workflows/mirror-covers.yml`): nay
  `schedule:` đã bỏ comment ⇒ **18:37 UTC Chủ nhật = 01:37 thứ Hai giờ VN**.
  Mỗi lần chỉ commit khi **thật sự** có bìa mới/đổi; không có gì đổi thì để
  nguyên repo. Tốn 0 đồng, 0 request tới Supabase (bìa đã có không tải lại).
  Tắt: comment lại hai dòng `schedule:` / `- cron:` trong tệp đó.
- **“Đo hạn mức Cloudflare”** (`quota.yml`): **00:37 UTC mỗi ngày = 07:37 giờ
  VN**, ngay sau mốc reset hạn mức ⇒ số trên bảng là của ngày mới. Chỉ có
  `contents: read` — workflow này **không thể** commit hay sửa cấu hình.

Bài kiểm `tests/t_deploy_config.mjs` khoá cả hai điều trên: lịch bị tắt lại, hoặc
`quota.yml` bị cấp quyền ghi, hay ai đó dán `CLOUDFLARE_API_TOKEN` vào
`wrangler.toml` ⇒ **đỏ ngay trong CI**.

---

## Thứ tự làm, và làm xong thì biết ở đâu

| # | Việc | Thời gian | Xong khi |
| --- | --- | --- | --- |
| ① | Bấm **“Sao lưu bìa về R2”** ở `/admin` → Kiểm tra dữ liệu | ~2 phút | `npm run check:quota` in *“✓ Không còn ảnh nào trỏ Supabase”* (bìa); 3 ảnh chương còn lại xử theo 3 dòng hướng dẫn ở mục ① |
| ② | Tạo token **Account Analytics · Read** → đặt secret `CLOUDFLARE_API_TOKEN` → chạy workflow | ~1 phút | Run có **phần B** với bảng % trần |
| ③ | *(đã xong trong repo)* | 0 | `mirror-covers.yml` có `schedule:`, `quota.yml` chỉ `contents: read` — CI khoá lại |

Sau khi có ① và ②, bước tiếp theo là của máy: nếu request Worker ≥ 70% thì tính
phương án giảm tải (gộp `/api/stats` vào registry, tăng `s-maxage`) — **chỉ sau
khi có số**, vì tối ưu trước khi đo là đoán.
Không việc nào ở trên tốn tiền, thêm dịch vụ, hay đổi trải nghiệm người đọc.
