# Kích hoạt thanh toán Hội viên

Worker membership ledger đã deploy được thì vẫn cần cấu hình VietQR/SePay riêng; deploy code một mình không thể tự biết tài khoản nhận tiền. Nếu thiếu cấu hình, `POST /api/membership/order` phải trả HTTP 503 thay vì tạo một đơn pending vô dụng.

## Cấu hình an toàn

Trong Cloudflare dashboard (Workers & Pages → `chuseoz-cms` → Settings → Variables and Secrets → **Secrets**) thêm:

- `BANK_BIN`: mã BIN ngân hàng nhận tiền (ví dụ MB Bank `970422`). Có thể dùng `VIETQR_BANK_NAME` thay thế.
- `BANK_ACCOUNT_NO`: số tài khoản nhận tiền.
- `VIETQR_ACCOUNT_NAME`: tên chủ tài khoản (tùy chọn, chỉ để hiển thị).
- `VIETQR_WEBHOOK_SECRET`: secret tự tạo, dài và ngẫu nhiên. Không dùng chung mật khẩu; không commit hoặc gửi secret qua chat.

Dùng **Secret**, không thêm bank values thành biến thường trong Dashboard: mỗi `wrangler deploy` áp dụng lại `[vars]` trong `wrangler.toml` và xóa biến thường không khai ở đó. Secrets được giữ qua deploy.

## SePay webhook

Trong SePay tạo webhook nhận giao dịch chuyển khoản vào, URL:

`https://chuseoz-cms.kimtong1906.workers.dev/api/webhooks/vietqr`

Cấu hình header xác thực gửi cùng secret trên theo một trong hai dạng mà Worker chấp nhận:

- `Authorization: Apikey <VIETQR_WEBHOOK_SECRET>`
- `x-webhook-secret: <VIETQR_WEBHOOK_SECRET>`

Webhook cần gửi mã giao dịch, số tiền, loại giao dịch và nội dung chuyển khoản (SePay payload `id`, `transferAmount`, `transferType`, `content`). Worker chỉ xử lý giao dịch vào có `transferType: in` (hoặc `incoming`), mã tham chiếu đúng alphabet/ranh giới và số tiền nguyên hợp lệ đủ với đơn. Giao dịch ra, không rõ chiều, thiếu tiền, mã đơn không khớp, payload quá lớn hoặc mã giao dịch đã dùng sẽ không kích hoạt. Thanh toán lặp cùng đơn là idempotent, không cộng thêm ngày lần hai.

Màn hình checkout hiển thị chủ tài khoản (nếu đã cấu hình), số tiền, số tài khoản và nội dung chuyển khoản; bộ đếm 10 phút chỉ là thời gian chờ dự kiến, không làm dừng kiểm tra SePay khi người dùng còn mở màn hình. Worker vẫn đối soát trạng thái đơn ở Durable Object, không tin trạng thái từ trình duyệt.

## Kiểm tra sau khi cấu hình

1. Đăng nhập web → menu tài khoản → Hội viên → chọn gói → tạo QR.
2. Quét QR và chuyển đúng số tiền, giữ nguyên nội dung bắt đầu bằng `SSO`.
3. Trạng thái phải chuyển sang đã thanh toán; badge Hội viên và hạn dùng hiện trên My Space. Nếu chưa, kiểm tra lịch sử webhook SePay và response của `/api/membership/order` — không chuyển tiền thử khi chưa thấy QR có đúng ngân hàng/tài khoản.
