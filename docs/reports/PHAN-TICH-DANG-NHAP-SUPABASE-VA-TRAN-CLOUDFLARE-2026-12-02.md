# Đăng nhập Google qua Supabase + phòng trần Cloudflare: phân tích và kế hoạch

Ngày: 2026-12-02 · Người soạn: Arena agent · Nối tiếp `PHAN-TICH-SUPABASE-TRAN-EGRESS-2026-12-02.md`

> **ĐÍNH CHÍNH 05/12/2026:** §1.2 hàng cuối (bảng rủi ro) từng viết *"`uid` = `sub`
> của Google ⇒ đổi sang Google không mất dữ liệu"*. Câu đó **sai**: `sub` trong
> `access_token` của Supabase là **UUID nội bộ** `auth.users`, không phải `sub`
> Google. Đã sửa tại chỗ. Kết luận §1.3 (giữ Supabase, không cần đổi ngay) vẫn
> đúng, nhưng **lý do** phải là *"chưa cần đổi"* + *"đổi phải kèm chuyển dữ liệu"*,
> không phải *"đổi dễ, không mất gì"*.

> Hai câu hỏi của chủ trang:
> **(1)** "Hệ thống đang đăng nhập bằng Gmail qua Supabase — xem thử."
> **(2)** "Lo vượt mốc limit của acc free Cloudflare — làm sao cho hợp lý."

---

## PHẦN 1 · Đăng nhập Google qua Supabase: chính xác nó tốn gì

### 1.1 · Luồng thật, đọc từ mã

```
Người dùng bấm "Đăng nhập Google"
  → cz-auth.js: signInWithOAuth({ provider:'google', queryParams:{access_type:'offline', prompt:'select_account'} })
  → TRÌNH DUYỆT chuyển hướng sang Supabase:  <project>.supabase.co/auth/v1/authorize?provider=google
  → Supabase đứng ra làm trung gian với Google (đổi code → token)
  → quay về web kèm ?code=… ; cz-auth.js: exchangeCodeForSession()
  → có access_token ⇒ POST <Worker>/api/auth/supabase { accessToken }
  → Worker: verifySupabaseToken()  ← KIỂM CỤC BỘ, KHÔNG gọi Supabase
  → Worker cấp session riêng (HMAC, SESSION_SECRET, sống 30 ngày)
```

Thư viện `supabase-js` nạp từ **`/vendor/supabase-js-2.119.2.min.js`** (nội bộ repo, không phải CDN) — tốt, không phụ thuộc mạng ngoài.

### 1.2 · Ba điều quan trọng, đã kiểm bằng mã

**① Egress của Supabase Auth KHÔNG phải nơi chứa 8,9 GB.**
Supabase Auth trả JSON ~1–2 KB mỗi lượt. Muốn ra 8,9 GB thì cần **~4,5 triệu lượt** đăng nhập/refresh trong một kỳ — với 33 MAU là bất khả thi. Nếu egress đến từ Auth thì biểu đồ sẽ phẳng lì ở mức vài chục MB.

**② Khi Supabase chặn 402, web KHÔNG chết.**
- `verifySupabaseToken()` xác minh chữ ký **bằng `crypto.subtle`** với JWT secret (HS256) hoặc JWKS đã cache (`_sbKeys`). Không có `fetch` nào tới Supabase trong đường xác thực.
- Worker cấp **session riêng 30 ngày** (`exp = now + 30×24×3600`).
- ⇒ Người đã đăng nhập **vẫn bình luận, bình chọn, dùng My Space bình thường** trong 30 ngày kể cả khi Supabase trả 402.
- Cái mất khi 402: **chỉ người đăng nhập MỚI** (bấm nút Google sẽ thất bại), và `getSession()` của SDK có thể lỗi (nhưng khi đó Worker session vẫn còn).

**③ Rủi ro thật của việc phụ thuộc Supabase Auth — không phải egress, mà là 3 thứ khác:**

| Rủi ro | Thực tế |
|---|---|
| **Project bị *pause* sau 7 ngày vắng** | Web vẫn chạy (session Worker), nhưng không ai đăng nhập mới được. Đã ghi ở `docs/free-tier-verification.md` §3.3 |
| **402 sau 02/01/2027** nếu vẫn trên hạn mức | Như trên: chỉ chặn đăng nhập mới |
| **Khoá `uid` gắn với Supabase** | ~~`uid` = `sub` của Google nên đổi sang Google vẫn khớp~~ **SAI — đã sửa 05/12/2026**: `access_token` của Supabase mang `sub` = **UUID nội bộ trong `auth.users`**, còn `sub` Google chỉ nằm ở `user_metadata.sub`. Hai giá trị **khác nhau** với cùng một người ⇒ đổi provider mà không chuyển dữ liệu là bình luận mất chủ. Xem `SO-TAY-ROI-SUPABASE-R2-2026-12-03.md` §5a (4 bước chuyển) và `tests/t_uid_switch.mjs` |

### 1.3 · Kết luận phần 1

**Đăng nhập Google qua Supabase hiện tại là lựa chọn hợp lý** — nó không đốt egress đáng kể, và đường xác thực ở Worker đã tách khỏi Supabase. **Không cần đổi ngay.** Việc cần làm là **giảm số lượt gọi `auth/v1`** (xem §3.2) chứ không phải thay nhà cung cấp.

---

## PHẦN 2 · Hạn mức Cloudflare: đang ở đâu, và trần nào mới là nguy hiểm

### 2.1 · Trần thật (xác minh 02/12/2026, tài liệu Cloudflare)

| Hạng mục | Free / ngày | Ghi chú |
|---|---|---|
| Worker requests | **100.000** | **dùng CHUNG toàn tài khoản** — gồm cả `community-worker`! Vượt ⇒ **Error 1027** |
| CPU time | **10 ms / request** | vượt ⇒ Error 1102. Đọc KV/`fetch` **không** tính |
| KV đọc | 100.000 | |
| KV ghi / xoá / LIST | **1.000 mỗi loại** | trần mỏng nhất |
| KV dung lượng | 1 GB | |
| Durable Objects | 100.000 request · 13.000 GB-s · 5 tr dòng đọc · 100.000 dòng ghi | |
| D1 | 5 tr dòng đọc · 100.000 dòng ghi | reaction/gạch ở `community` |
| R2 | 10 GB lưu · 1 M Class A · 10 M Class B / **tháng** | **egress $0** |
| Cron Trigger | tối đa **5 / tài khoản** | hiện dùng 1 (`*/10`) |
| Subrequest / request | **50** | |

### 2.2 · Mức dùng THẬT của repo (đo hôm nay)

```
bộ: 67 · chương: 1.283
data/book tổng: 27,5 MB  → 2,7 % trần KV 1 GB        ✅ rất an toàn
assets/covers:  1,97 MB, 71 tệp (Pages, không tính băng thông)
worker/cms.bundle.js: 247 KB (giới hạn Worker 64 MiB)  ✅
```

**Dung lượng không phải vấn đề.** Vấn đề là **số lượt** (request + lượt đọc KV), vốn phụ thuộc lưu lượng chứ không phụ thuộc repo.

### 2.3 · Ba trần có thể chạm, xếp theo xác suất

**① Worker request 100.000/ngày — NGUY HIỂM NHẤT, vì dùng chung tài khoản.**
Tài khoản có **ít nhất 2 Worker**: `chuseoz-cms` và `ssochuz-community`. Cả hai ăn chung 100.000. Cache biên (`s-maxage`) **không** giúp: request vẫn đi qua Worker trước khi cache được kiểm tra. Một bài đăng nổi / bị crawler quét có thể đốt sạch cả ngày của **mọi** worker.

**② KV đọc 100.000/ngày.** Đã có bộ đếm ước lượng (`noteKvRead`, A2) + cache biên. Trang chủ 1 lượt ≈ 1 đọc `registry`; mở chương ≈ 1–2 đọc. Nghĩa là **cần cỡ 30.000–50.000 lượt xem/ngày** mới chạm. Khó, nhưng không loại trừ được.

**③ KV ghi 1.000/ngày.** Đã có ngân sách cứng (`STATS_WRITE_BUDGET` 240 + đệm); §46 vừa giảm mạnh (phiếu `_vq`, sao gộp 1 khoá). **An toàn.**

### 2.4 · Điều làm tôi yên tâm nhất

**Free plan không bao giờ tự tính tiền.** Vượt trần ⇒ **lỗi 1027/1102 cho tới 00:00 UTC**, không có hoá đơn. Đây là lý do ADR 0001 đặt ngân sách $0 là *bất biến*: rủi ro là **gián đoạn**, không phải **chi phí**.

---

## PHẦN 3 · Kế hoạch "không bao giờ chạm trần" — 5 việc, xếp theo hiệu quả/công sức

### 3.1 · ⭐ Việc quan trọng nhất: theo dõi CẢ tài khoản, không chỉ từng Worker

Hiện `/api/health` chỉ biết số của **chính nó** (và đó là ước lượng trong RAM isolate). Không có chỗ nào trả lời câu "hôm nay tài khoản đã dùng bao nhiêu trong 100.000?"

**Đề xuất:** Cloudflare **GraphQL Analytics API** (miễn phí) → một script `tools/check_quota.mjs` chạy tay hoặc theo cron trong GitHub Actions, đọc `workersInvocationsAdaptive` + KV ops của **toàn tài khoản**, in ra bảng và **cảnh báo khi > 70 %**.

Vì sao đây là ưu tiên 1: mọi biện pháp khác đều mù nếu không biết mình đang ở đâu. Và chi phí bằng 0 (Actions miễn phí cho repo public).

### 3.2 · Giảm lượt gọi `auth/v1` (vừa giúp Supabase, vừa giúp Workers)

`cz-auth.js` đang bật `autoRefreshToken: true` ⇒ **mỗi lần mở trang** có phiên là một lượt gọi Supabase (qua Worker thì không, nhưng request trình duyệt vẫn sinh). Ba thay đổi rẻ:

1. **Chỉ khởi tạo Supabase client khi thật cần** (bấm đăng nhập, mở My Space) — hiện `W()` được gọi sớm ở `G()`.
2. **`autoRefreshToken: false`** — vì Worker session đã sống 30 ngày; Supabase token chỉ dùng để lấy `uid` một lần.
3. **Không gọi `auth/v1/user` khi đã có Worker session hợp lệ** (đã có `de()` kiểm hạn).

Ước tính: cắt 80–95 % lượt gọi Supabase Auth ⇒ egress Auth gần như bằng 0, và giảm request Worker.

### 3.3 · Bịt lỗ hổng "Fail closed" của Worker

Với route `workers.dev`, khi vượt 100.000 request Cloudflare trả **Error 1027** — không có gì phía sau để rơi về. Nhưng web **có** bản tĩnh (`/data/*.json` + `assets/covers/`).

**Đề xuất:** trang chủ và trang truyện **không phụ thuộc Worker để hiện**: nếu `/api/*` lỗi (1027/1102/5xx) thì rơi về `/data/registry.json` + `/data/book/<slug>.json`. Một phần đã có (A1 cho chương); phần **trang chủ** thì cần kiểm.

Đây là việc biến "sập toàn bộ" thành "chỉ mất tính năng động (bình luận, phiếu)".

### 3.4 · Chuyển `community-worker` sang chung đường khi cần

`community-worker` (D1, reaction/gạch) cũng ăn 100.000 request. Nếu cần giải phóng, có thể gộp vào `cms` qua service binding — nhưng **không nên làm khi chưa có số đo** (§3.1). Trần D1 rows-written 100.000/ngày là mức khá rộng cho reaction.

### 3.5 · Đặt giới hạn cứng cho cron (đã ổn, chỉ cần ghi)

Cron `*/10` = 144 lượt/ngày, không đáng kể. **Nhưng** mỗi lượt cron `publishDueChapters` đọc `registry` + N bộ ⇒ §46 đã gộp còn **1 lượt đọc registry/lần cron** (144 lượt/ngày thay vì 144×N). Giữ nguyên.

---

## PHẦN 4 · Trả lời thẳng hai câu hỏi

**"Đăng nhập Gmail qua Supabase có ổn không?"**
→ **Có.** Không đốt egress; Worker xác thực cục bộ nên Supabase chết vẫn dùng được 30 ngày. Chỉ cần giảm lượt gọi `auth/v1` (§3.2). Việc chuyển sang Google trực tiếp chỉ nên làm **nếu** Supabase 402 thật sự chặn đăng nhập mới, hoặc nếu bạn muốn bỏ hẳn một nhà cung cấp.

**"Làm sao không vượt limit Cloudflare?"**
→ **Không thể bảo đảm tuyệt đối** (lưu lượng là biến số ngoài tầm kiểm soát), nhưng có thể:
1. **Biết mình đang ở đâu** — script đọc Analytics toàn tài khoản (§3.1). *Đây là việc phải làm trước tiên.*
2. **Để web vẫn đọc được khi Worker chết** — rơi về bản tĩnh (§3.3). Khi đó 1027 chỉ mất tính năng động, không mất truyện.
3. **Không tự tính tiền** — đã đúng (Free plan chỉ chặn, không bill).

Nếu vượt trần **thật** và thường xuyên, phương án dự phòng duy nhất đã ghi trong ADR 0001 là **Workers Paid $5/tháng** — nhưng đó là quyết định của chủ trang, và chỉ sau khi có số đo.

---

## PHẦN 5 · Cần chủ trang quyết (3 câu)

1. **Cho phép tôi viết `tools/check_quota.mjs`** (đọc Cloudflare Analytics API, cần một API token quyền *Account Analytics: Read*)? Đây là việc duy nhất tôi **không thể tự làm** vì cần quyền tài khoản.
2. **Có đồng ý sửa `cz-auth.js` để giảm lượt gọi `auth/v1`** (§3.2) không? Không đổi hành vi người dùng, chỉ đổi *khi nào* gọi.
3. **Có đồng ý làm bản rơi tĩnh cho trang chủ** (§3.3) — để 1027 không làm sập trang đọc?

---

## Phụ lục · Công cụ đã viết kèm

`tools/do_supabase.mjs` — đo nguồn egress Supabase **không cần secret**:

```bash
node tools/do_supabase.mjs                                   # đo từ repo
node tools/do_supabase.mjs --origin https://<domain-của-bạn>  # + kiểm endpoint thật
GUESS_VIEWS_PER_DAY=300 node tools/do_supabase.mjs           # + ước lượng MB/tháng
```

Kết quả chạy hôm nay trên repo:

```
Bộ còn trỏ Supabase        : 6 / 67
URL Supabase riêng biệt    : 6
URL đã có bản tĩnh trong repo: 6/6  ✅ phủ 100%
Bìa tĩnh sẵn có            : 71 tệp · 1,97 MB  (Pages: không tính băng thông)
```

⇒ **Storage không còn là nguồn egress thật** (trình duyệt nhận URL tệp tĩnh). Chỉ còn hai nguồn khả dĩ: `auth/v1` và overflow.
