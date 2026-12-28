#!/usr/bin/env bash
# ============================================================================
# LÀM SẠCH LỊCH SỬ GIT — chạy TAY bởi CHỦ REPO (cần quyền force-push lên main)
# ----------------------------------------------------------------------------
# Vì sao (28/12/2026): repo PUBLIC từng commit nguyên văn chương Hội viên (VIP).
# Main đã được ép về 1 commit gốc (db5cf4a) nhưng chính commit đó lại dính 11
# file data/book chưa rửa (sync KV đè — đã vá bằng PR #215). Script này:
#   1) Ép main về MỘT commit gốc MỚI từ tree hiện tại (tree nay đã rửa sạch);
#   2) Xoá toàn bộ branch arena/* cũ — chúng vẫn giữ nguyên lịch sử cũ có VIP.
#
# ⚠️ TRƯỚC KHI CHẠY:
#   · Đợi mọi PR arena/* đang mở được merge/đóng xong (hỏi agent nếu không chắc).
#   · Sau khi chạy, các phiên Arena cũ không mở lại được (branch đã xoá) — phiên
#     mới vẫn hoạt động bình thường trên lịch sử mới.
#   · Nếu main có branch protection chặn force-push: tắt tạm trong
#     Settings → Branches, chạy xong bật lại.
#   · GIỚI HẠN: GitHub còn giữ refs/pull/* của các PR cũ (không tự xoá được).
#     Muốn sạch TUYỆT ĐỐI: nhờ GitHub Support chạy gc, hoặc chuyển repo private,
#     hoặc tạo repo mới từ bản sạch. Mức này do chủ repo quyết.
set -euo pipefail

echo '— Bước 1: ép main về một commit gốc sạch'
git fetch origin main
NEW=$(git commit-tree 'origin/main^{tree}' -m 'ssochuz library')
git push --force origin "$NEW:refs/heads/main"
echo "   main → $NEW (1 commit, tree giữ nguyên như bản đang chạy)"

echo '— Bước 2: xoá toàn bộ branch arena/* cũ'
git ls-remote --heads origin 'refs/heads/arena/*' | awk '{print $2}' | sed 's#refs/heads/##' \
  | xargs -r -n 50 git push origin --delete

echo 'XONG. Máy nào còn bản clone cũ thì clone lại (lịch sử đã thay đổi).'
