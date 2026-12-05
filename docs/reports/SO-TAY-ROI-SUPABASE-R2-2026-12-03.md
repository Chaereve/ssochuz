# Rời Supabase sang Cloudflare R2 + Google — sổ tay vận hành

Cập nhật: 04/12/2026 · Trạng thái: **mã đã xong, chờ chủ trang bấm 3 lệnh + 1 lô mirror**

Tài liệu này là phần "làm gì tiếp" của báo cáo
[`PHAN-TICH-DANG-NHAP-SUPABASE-VA-TRAN-CLOUDFLARE-2026-12-03.md`](./PHAN-TICH-DANG-NHAP-SUPABASE-VA-TRAN-CLOUDFLARE-2026-12-03.md).
Báo cáo trả lời *vì sao*; tài liệu này trả lời *bấm gì, theo thứ tự nào, kiểm ra sao*.

---

## 1. Vì sao phải đi

Supabase đã dùng **8,9 GB / 5 GB egress** trong kỳ 14/11–14/12/2026. Thời gian
gia hạn kết thúc **02/01/2027**, sau đó project trả **402 cho mọi request** —
không xoá dữ liệu, nhưng không phục vụ. Với website thì 402 = ảnh vỡ, đăng nhập
mới hỏng. Dung lượng không phải vấn đề (storage 0,003/1 GB); **egress** mới là.

### 1a. Con số 8,9 GB sẽ KHÔNG biến mất — và điều đó không sao

Câu hỏi thật của chủ trang (03/12/2026): *"làm sao để phần dung lượng egress đã
tràn đó biến mất"*. Trả lời theo [tài liệu Supabase — Manage Egress][egress] và
[What happens when I go over my egress quota][kb-egress]:

> "Egress accumulates over the billing cycle and resets at the start of the next
> cycle. **Usage that has already been served cannot be reduced retroactively**,
> so the optimizations below lower future egress only."

Nghĩa là:

| Việc | Có làm con số 8,9 GB nhỏ lại? |
|---|---|
| Xoá ảnh / dữ liệu khỏi Supabase | **Không** — byte đã gửi đi rồi thì không thu lại được |
| Pause project | **Không** — tài liệu ghi rõ "does not remove usage that already occurred" |
| Nâng Pro rồi hạ lại | **Không** — chỉ mở khoá restriction, không xoá lịch sử |
| Chờ hết kỳ (14/12/2026) | **Có** — bộ đếm về 0 khi chu kỳ mới bắt đầu |

Và quan trọng nhất: **con số đó không gây hại gì cả.** Egress vượt mức **không
bị tính tiền trên gói Free** (không có thẻ, không có hoá đơn — cột "Over-Usage
per month" của gói Free là dấu `-`). Nó chỉ là một bộ đếm đã vượt ngưỡng.

Việc **duy nhất** còn phải lo là cái *hộp thư cảnh báo* trên dashboard: tài liệu
ghi "grace period doesn't renew right away" — nếu vượt lần nữa trước khi ở dưới
hạn vài chu kỳ thì bị chặn **không có gia hạn lần hai**. Nói cách khác: đừng để
vượt lần nữa. Đó chính là việc §2–§3 làm — chuyển ảnh sang R2 để các kỳ sau
không còn byte nào đi qua Supabase.

**Việc cần làm ngay: KHÔNG có.** Chỉ cần: (1) bấm sao lưu ảnh về R2 (§3a), và
(2) ngồi yên. Không xoá project, không pause, không đụng gì tới Supabase cho tới
khi cả ba điều kiện ở §5 đúng.

[egress]: https://supabase.com/docs/guides/platform/manage-your-usage/egress
[kb-egress]: https://supabase.com/kb/faqs/platform/exceed-egress-quota

Ba vai trò Supabase đang gánh, và nay thay bằng gì:

| Vai trò | Trước | Sau | Chi phí |
|---|---|---|---|
| Ảnh bìa + ảnh chương | Supabase Storage | **R2 `ssochuz-blobs`** | $0 (egress $0) |
| Dữ liệu tràn (book JSON) | Postgres `ssochuz_blobs` | **R2** | $0 |
| Đăng nhập | Supabase Auth (Google OAuth) | **Google `id_token` trực tiếp** | $0 |

Hạn mức R2 Free: 10 GB lưu, 1 triệu Class A, 10 triệu Class B, **egress không
tính tiền**. Kho hiện tại 27,5 MB + 1,97 MB ảnh ⇒ còn thừa hơn 9,7 GB.

---

## 2. Ba lệnh của chủ trang

Chạy trong thư mục `worker/`, sau khi `npx wrangler login`.

```bash
# 1) Tạo bucket (một lần trong đời project). Tên phải khớp wrangler.toml.
npx wrangler r2 bucket create ssochuz-blobs

# 2) Deploy Worker đã bật ràng buộc CZ_R2.
npm run worker:deploy

# 3) Đặt secret cho đăng nhập Google trực tiếp (nếu chưa có).
#    Giá trị lấy ở Google Cloud Console › OAuth client › Client secret.
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put SESSION_SECRET     # nếu chưa đặt; đổi là mọi phiên cũ hết hiệu lực
```

`GOOGLE_CLIENT_ID` phải **trùng** giá trị `CZ_GOOGLE_CLIENT_ID` trong
`cz-config.js`, và origin của site phải nằm trong "Authorized JavaScript
origins" của OAuth client.

Kiểm ngay sau khi deploy:

```bash
curl -s https://chuseoz-cms.kimtong1906.workers.dev/api/health | grep -o '"overflow":{[^}]*}'
# phải thấy "r2":true  — nếu false: chưa deploy lại sau khi bật [[r2_buckets]], hoặc sai tên bucket
```

---

## 3. Chép dữ liệu cũ sang R2

### 3a. ẢNH ĐANG NẰM TRONG SUPABASE — ưu tiên số một

Có **3 ảnh chương** (bộ *Cô Vợ Hờ Đanh Đá Của Tôi*, chương 6 và 14) nằm ở bucket
`images` của Supabase, cộng 6 bìa ở bucket `covers`. Đây là byte thật sự đi qua
Supabase mỗi lượt có người đọc — đúng thứ đã đẩy egress lên 179%.

Hai lỗi khiến chúng **không bao giờ** được sao lưu (đã sửa 03/12/2026):

| Lỗi | Hậu quả | Nay |
|---|---|---|
| `isOwnStorageUrl` coi `<SUPABASE_URL>/storage/…` là "ảnh của mình" | `mirror-images` bỏ qua vĩnh viễn | chỉ `/api/img/…` và `data:` mới là của mình |
| `mirror-images` chỉ quét 10 bộ ĐẦU registry | bộ ở vị trí **47/67** không bao giờ tới lượt; bấm bao nhiêu lần vẫn `scanned: 0` | con trỏ `mir:cur` đi tiếp mỗi lượt, quay vòng khi hết |

Chạy (lặp nhiều lần — mỗi lượt đi tiếp một đoạn danh sách):

```bash
# ảnh chương
curl -s -X POST https://chuseoz-cms.kimtong1906.workers.dev/api/admin/mirror-images \
  -H "x-admin-key: $ADMIN_KEY" -H 'content-type: application/json' \
  -d '{"only":"chapters","limit":25}'

# bìa (6 bìa Supabase + các link ngoài còn lại)
curl -s -X POST https://chuseoz-cms.kimtong1906.workers.dev/api/admin/mirror-images \
  -H "x-admin-key: $ADMIN_KEY" -H 'content-type: application/json' \
  -d '{"only":"covers","limit":25}'
```

Phản hồi có `next` (bộ bắt đầu lượt sau). Lặp tới khi `next` quay lại mốc đầu.
Muốn nhảy thẳng tới một bộ: thêm `"from":"<slug>"`. Muốn quét lại từ đầu:
`"reset":true`.

Kết quả đúng: HTML chương được viết lại thành `/api/img/…` (Worker trả 302 sang
R2), nên **không còn request nào tới Supabase** khi đọc truyện. Đây là thay đổi
dữ liệu thật — chạy xong mở thử chương 6 của bộ đó xem ảnh còn hiện không.

### 3b. Dữ liệu trong KV → R2

Endpoint có sẵn, chỉ chủ trang gọi được (admin key). Chạy theo lô, lặp tới khi
`done: true`:

```bash
curl -s -X POST https://chuseoz-cms.kimtong1906.workers.dev/api/admin/migrate-overflow \
  -H "x-admin-key: $ADMIN_KEY" -H 'content-type: application/json' \
  -d '{"limit":25}'
```

Thứ tự nên làm:

1. `{"limit":25}` lặp tới `done` — chép book + ảnh, mỗi lô ≤ 25 mục.
2. `{"limit":25,"only":"covers"}` — chỉ bìa, nếu muốn chắc chắn bìa xong trước.
3. `{"limit":25,"only":"images"}` — chỉ ảnh chương.

Đọc kỹ `moved` / `already` / `failed` trong phản hồi. `failed` rỗng mới là xong;
mục lỗi giữ nguyên base64 trong KV (không mất dữ liệu), chạy lại lô đó là được.

> **Đã sửa trong đợt này:** bản cũ của `migrateOverflow` chỉ chép bìa/ảnh chương
> khi `st.supabase` bật. Nếu chủ trang gỡ Supabase trước khi chép (đúng ý muốn),
> `moved.covers` luôn bằng 0 và ảnh không bao giờ sang R2. Nay nhánh chỉ-R2 cũng
> chép và **đếm đúng**. Bài kiểm `tests/t_r2_overflow.mjs` khoá lại.

---

## 4. Kiểm chứng không hồi quy trải nghiệm

| Việc | Cách kiểm | Kỳ vọng |
|---|---|---|
| Ảnh bìa cũ | mở vài trang truyện | ảnh hiện, URL `/api/img/…` hoặc R2, **không** còn `supabase.co` |
| Ảnh bìa mới | admin › tải bìa | 200, ảnh hiện ngay, KV chỉ còn stub `{"overflow":"r2",…}` |
| Đăng nhập | Google login | vào được, `/api/auth/me` trả `uid` **trùng** uid cũ |
| Bình luận cũ | đăng nhập rồi mở truyện đã bình luận | bình luận cũ vẫn gắn đúng tên mình |
| Thông báo theo tài khoản | bật thông báo | thành công (bản cũ hỏng khi rời Supabase) |
| Đọc truyện | mở 1 bộ bất kỳ | chương tải bình thường |

`uid` trùng là điều kiện sống còn, nhưng **`uid` cũ KHÔNG trùng `sub` Google**:
`userFromSupabase.uid = p.sub` là **UUID nội bộ** `auth.users`, còn
`userFromGoogle.uid` là `sub` Google. Hai giá trị khác nhau với cùng một người
(`tests/t_uid_switch.mjs` chứng minh) ⇒ chỉ sau khi chạy **§5a bước 1–3** thì
`uid` mới trùng, và khi đó bình luận/phiếu/đăng ký thông báo mới **không mồ côi**.
Dòng kiểm ở bảng trên ("`/api/auth/me` trả `uid` trùng uid cũ") chỉ đúng **sau**
khi chuyển, không phải trước.

---

## 5. Khi nào được gỡ Supabase

Chỉ sau khi **cả bốn** điều này đúng:

1. `/api/health` báo `overflow.r2: true`.
2. `migrate-overflow` trả `done: true` và `failed: []`.
3. Card **Chuyển dữ liệu** ở tab *Kiểm tra dữ liệu* đã chạy **đủ 4 bước**, mỗi
   bước báo `xong` / không còn `failed` / không còn `truncated`.
4. Đã mở thử vài trang có bìa cũ + đăng nhập thử một lần.

### 5a. Bốn bước chuyển dữ liệu (bấm trong /admin, không gõ lệnh)

Vào `/admin` → tab **Kiểm tra dữ liệu** → card **Chuyển dữ liệu** → bấm
**Chạy tất cả 4 bước**. Nút tự đi 1→2→3→4, tự lặp khi còn dở, tự dừng khi
vướng và nói lý do; dưới nút có nhật ký từng dòng. Dừng giữa chừng (đóng tab,
mất mạng) không sao — bấm lại là chạy tiếp từ chỗ đang dở. Chỉ khi nó báo
**XONG CẢ 4 BƯỚC** thì nút **Lưu cấu hình đăng nhập** mới bật (trước đó bị
khoá, vì đổi provider sớm là mất chủ bình luận vĩnh viễn).

Bốn bước bên dưới là để hiểu nó làm gì; bấm riêng từng nút vẫn được:

| Bước | Nút | Làm gì | Xong khi |
|---|---|---|---|
| 1 | Dựng bảng ánh xạ uid | hỏi Supabase danh sách người dùng Google, lưu `uidmap` | báo `sẵn sàng`, hoặc còn `missing` thì bảo người đó đăng nhập Google rồi bấm lại |
| 2 | Chép tủ truyện + tiến độ | `story_follows` + `reading_progress` → `pdata:<uid>` | báo `xong` (bấm lại khi báo còn dở) |
| 3 | Đổi chủ bình luận/phiếu | `cmt:` đổi uid + profileId, `rateagg.u`, `stats.voters`, `ownerId` của `push:` | báo `xong`, không có `failed` |
| 4 | Chuyển hồ sơ thành viên | Durable Object `/owner` cũ → mới | báo `xong` |

**Không bước nào ghi hay xoá gì trên Supabase** — chỉ đọc.

Ba điều cần biết trước khi bấm:

* **Chạy được nhiều lượt.** Mỗi lượt có trần (giới hạn của Worker một request),
  hết trần thì báo *còn dở, bấm lại* — bấm tiếp, không mất gì.
* **Người chưa ánh xạ bị bỏ qua, không bị bỏ rơi.** Bước 2–4 chỉ xử lý người đã
  có trong `uidmap`; dữ liệu của người chưa đăng nhập Google vẫn nằm nguyên ở
  Supabase. Bảng phụ thuộc sẽ còn ghi `personal: CÒN` cho tới khi họ vào.
* **Đổi nhầm thì lùi được.** Bước 3 ghi sổ `uidlog`; cạnh nút bước 3 có nút
  **Lùi đổi chủ**. Lùi được **chủ bình luận**; phiếu bầu và điểm đánh giá đã gộp
  khoá thì **không lùi tự động** (đã ghi rõ trong hộp xác nhận).

### 5b. Bảng phụ thuộc — khi nào thật sự hết Supabase

Card này liệt kê 7 mục và chỉ báo **sẵn sàng xoá project** khi cả 7 hết:

`images` (bìa còn trỏ Supabase) · `auth` (còn người dùng/phiên Supabase) ·
`personal` (tủ truyện/tiến độ) · `owners` (chủ bình luận/phiếu) · `spaces`
(hồ sơ thành viên) · `push` (thiết bị nhận thông báo) · `secrets` (khoá Worker).

Sau đó, gỡ theo thứ tự **đổi đăng nhập trước, secret sau, project cuối**:

**Bước 1 — đổi đường đăng nhập sang Google, bấm nút (không cần sửa mã):**

1. Mở `/admin` → tab **Cài đặt** → cuộn xuống card **Đăng nhập**.
2. Xem dòng trạng thái: nếu **Google** đang ghi *THIẾU* thì **đừng đổi** — cần
   đặt secret trước (một lệnh duy nhất, xem dưới).
3. Bấm nút **Google trực tiếp** → bấm **Lưu cấu hình đăng nhập**.
4. Mở trang chủ ở cửa sổ ẩn danh, đăng nhập thử một lần.

Cấu hình ghi vào KV (`registry.settings.auth`), `cz-auth.js` đọc lúc tải trang
⇒ **không phải deploy lại**. Bốn chốt an toàn đã cài:
nút **Lưu** tự tắt nếu Google chưa cấu hình; lệnh ghi từ chối `google` khi
`/api/health` báo `auth.google:false`; Client ID phải kết thúc
`.apps.googleusercontent.com`; và **lưu không xoá Client ID cũ** khi ô nhập để
trống (lỗi cũ: đổi provider xong là Client ID bị xoá, đăng nhập Google hỏng
ngay mà không báo gì).

> Nếu dòng trạng thái báo Google *THIẾU*, chạy một lần:
> `npx wrangler secret put GOOGLE_CLIENT_ID` rồi quay lại bấm **Đọc lại**.

### 5c. Bấm đăng nhập mà không được — kiểm bằng nút, đừng đoán

Card **Đăng nhập** có nút **Kiểm tra đăng nhập Google**. Nó mở đúng hộp đăng
nhập thật của Google rồi báo **lớp nào** hỏng, kèm cách sửa đúng lớp đó. Bốn
bệnh khác nhau, bốn cách sửa khác nhau — đoán sai là sửa mất thời gian:

| Trang báo | Nghĩa là | Sửa |
|---|---|---|
| *Không tải được thư viện Google* | mạng/tiện ích chặn quảng cáo/CSP chặn, **không phải** lỗi domain | tắt tiện ích chặn, thử mạng khác; nếu vẫn vậy thì mở DevTools → Console xem CSP |
| *Google KHÔNG hiện hộp chọn tài khoản* | trình duyệt chặn cookie bên thứ ba, hoặc Google chưa tin domain | thử tab **Ẩn danh**; Ẩn danh cũng vậy ⇒ khai domain (dưới) |
| *Google không phản hồi — nhiều khả năng domain chưa được khai* | đúng dấu hiệu `origin_mismatch` | khai domain (dưới) |
| *Worker TỪ CHỐI thẻ: sai audience* | `GOOGLE_CLIENT_ID` của Worker **khác** Client ID trang đang dùng | đặt lại secret Worker cho khớp, hoặc sửa Client ID trong ô |
| *CHẠY ĐƯỢC* | đăng nhập hoạt động | không sửa gì |

**Khai domain (khi cần):** Google Cloud Console → **APIs & Services** →
**Credentials** → mở OAuth client `164350528370-…apps.googleusercontent.com` →
mục **Authorized JavaScript origins** → **Add URI** → dán đúng:

```
https://ssochuz.pages.dev
```

Không có dấu `/` ở cuối. Nếu có tên miền riêng thì thêm một dòng nữa cho tên
miền đó. Bấm **Save**, đợi vài phút (Google có khi mất tới ~5 phút mới nhận),
rồi bấm lại **Kiểm tra đăng nhập Google**.

> Tại sao phải khai: cách "Google trực tiếp" cho trang tự hỏi Google lấy thẻ
> đăng nhập. Google chỉ phát thẻ cho domain đã khai trước, để không ai làm giả
> trang đăng nhập của bạn. Đây là chốt bảo mật của Google, không phải lỗi mã.
> Cách cũ (qua Supabase) không cần khai vì Supabase đứng giữa — nhưng đó chính
> là phần ta đang bỏ.

**Bước 2 — gỡ secret (vẫn bấm được trên trang Cloudflare: Worker → Settings →
Variables and Secrets → xoá từng secret):**

```bash
npx wrangler secret delete SUPABASE_SERVICE_ROLE   # Worker thôi đẩy ảnh lên Storage
npx wrangler secret delete SUPABASE_URL
npx wrangler secret delete SUPABASE_JWT_SECRET     # sau khi mọi người đã đăng nhập lại bằng Google
```

**Bước 3** — cuối cùng mới xoá project trên Supabase.

> Đừng xoá project Supabase trước bước 2. Nếu ảnh chưa chép xong mà project bị
> xoá thì ảnh đó **mất thật**, không cứu được.

---

## 6. Van thoát hiểm

- `OVERFLOW_BOTH="1"` — bật lại ghi kép R2 + Supabase trong lúc di trú. Mặc định
  tắt vì ghi kép chính là thứ đốt egress. Chỉ dùng khi cần chạy song song tạm thời.
- Storage Supabase từ chối (402/500) **vẫn ném lỗi** (POST `/api/img` → 502) —
  cố ý, xem chú thích trong `worker/overflow.js`. Nuốt lỗi rồi ghi KV sẽ khiến
  quản trị tưởng bìa đã lên Storage trong khi KV âm thầm đầy 1 GB.
- Muốn quay lại hoàn toàn: gỡ `[[r2_buckets]]` khỏi `wrangler.toml` là mọi thứ
  trở về đường cũ (đọc KV → Supabase Storage), dữ liệu R2 vẫn nằm đó.

---

## 7. Trang chủ khi Worker chết

Đã kiểm bằng trình duyệt thật (chặn toàn bộ `/api/**`): trang chủ vẫn hiện **57
thẻ truyện**, 0 lỗi JS. Đường rơi về `/data/registry.json` có từ trước và vẫn
chạy. Đợt này chỉ vá một lỗ: tệp đó **không nằm trong precache của service
worker**, nên máy chưa từng tải nó mà gặp sự cố ngay lần đầu thì thấy trang
trống. Nay đã thêm vào `PRECACHE` (65 kB, tải một lần lúc cài).

## 8. Việc còn lại

- ~~**Đo hạn mức toàn tài khoản**~~ → **ĐÃ CÓ CÔNG CỤ (04/12/2026)**:
  `npm run check:quota` (`tools/check_quota.mjs`) đo cả tài khoản qua GraphQL
  Analytics API, có workflow **Đo hạn mức Cloudflare** chạy 00:37 UTC mỗi ngày.
  Phần **không cần token** đã chạy ngay (dung lượng KV 2,69%, bìa đã sao lưu,
  **6 URL ảnh còn trỏ Supabase**); phần cần token chờ chủ trang đặt
  `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` — xem
  [`DO-HAN-MUC-CLOUDFLARE-2026-12-04.md`](./DO-HAN-MUC-CLOUDFLARE-2026-12-04.md)
  §1 (có bảng đối chiếu trần, §2).
- ~~**Giảm lượt gọi Auth**~~ → **XONG 03/12/2026** (`5f10855`): khách chưa đăng
  nhập không còn tải SDK 250 kB + gọi `auth/v1`; khoá bằng
  `tests/t_auth_lazy_supabase.mjs` (5 ca). `autoRefreshToken` vẫn `true` **có
  chủ đích**: chỉ người ĐÃ có phiên Supabase mới tạo client, người đó cần gia hạn
  token thật; tắt đi thì phiên Supabase chết sau 1 giờ và lần đồng bộ kế tiếp
  đá họ ra ngoài.
- ~~**Trang chủ rơi về tĩnh**~~ → **XONG**: `CZ.registry()` đã có đường rơi về
  `/data/registry.json` (chú thích “N13” trong `src/cz-app.js`, bài
  `tests/t_fallback.js` ca B/C/D khoá lại), và tệp đó nay nằm trong `PRECACHE`
  của `sw.js` (§7 ở trên). Ca “chặn toàn bộ `/api/**`” đo được 57 thẻ, 0 lỗi JS.

**Việc còn lại thật của đợt này (04/12/2026):**

1. **Chạy lô `mirror-images` cho 6 bộ còn ảnh Supabase** — §3a. `npm run
   check:quota` in ra đúng 6 slug; xong thì con số đó về 0 và egress Supabase
   đứng yên từ đây.
2. Đặt `CLOUDFLARE_API_TOKEN` (quyền *Account Analytics: Read*) +
   `CLOUDFLARE_ACCOUNT_ID` rồi bấm workflow **Đo hạn mức Cloudflare**.
3. Bật `schedule` cho workflow **Sao lưu bìa về repo** (đang comment sẵn, 1 dòng)
   để bìa mới thêm tự được sao lưu.
