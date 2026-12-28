/* ============================================================================
   shot_admin.mjs · chụp màn hình mọi tab của giao diện quản trị (mockup)
   ----------------------------------------------------------------------------
   Chỉ chạy trong CI (sandbox Arena không tải được Chromium). Mở mockup tự chứa
   (cùng CSS/render với admin.html thật, có dữ liệu MẪU nên thấy đủ nội dung),
   duyệt từng route trong NAV ở 2 khổ: desktop 1366×900 và điện thoại 390×844.
   Ảnh ghi vào thư mục đối số 1 (mặc định /tmp/admin-shots) để workflow
   admin-shots.yml đẩy lên artifact. Xong việc rà giao diện thì xoá workflow;
   script giữ lại được (vô hại, không ai nạp).
   ========================================================================== */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] || '/tmp/admin-shots';
const BASE = process.env.SHOT_BASE || 'http://127.0.0.1:8000';
mkdirSync(OUT, { recursive: true });

const ROUTES = ['dashboard', 'homepage-cms', 'thu-vien', 'them-bo', 'sua-bo', 'chuong',
  'the-loai', 'binh-luan', 'bao-loi', 'phieu-bau', 'hoi-vien', 'thong-ke',
  'kiem-tra-du-lieu', 'nhat-ky', 'cai-dat'];
const VIEWPORTS = [['desk', 1366, 900], ['phone', 390, 844]];

const browser = await chromium.launch();
for (const [tag, width, height] of VIEWPORTS) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(BASE + '/mockup/ssochuz-admin-mockup.html#/dashboard', { waitUntil: 'networkidle' });
  /* 'sua-bo' đòi selectedBook — chọn sẵn một bộ mẫu để tab không đá về Thư viện.
     `state` là const (binding toàn cục, KHÔNG phải window.state) nên evaluate
     gọi thẳng định danh. */
  await page.evaluate(() => {
    /* eslint-disable no-undef */
    const b = (state.books || [])[0];
    if (b) { state.selectedBook = b.id; initEditModels(getBook(b.id)); }
    /* bảng demo che góc: CHE bằng CSS (renderDemo() vẫn cần phần tử tồn tại) */
    const st = document.createElement('style');
    st.textContent = '.demo,.demo-toggle{display:none !important}';
    document.head.appendChild(st);
  });
  for (const route of ROUTES) {
    await page.evaluate((r) => { navigate(r); }, route);                   // eslint-disable-line no-undef
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${OUT}/${tag}-${route}.jpg`, fullPage: true, type: 'jpeg', quality: 70 });
  }
  /* điện thoại: chụp thêm drawer điều hướng đang mở */
  if (tag === 'phone') {
    await page.evaluate(() => { state.drawer = true; render(); });         // eslint-disable-line no-undef
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${tag}-drawer.jpg`, fullPage: false, type: 'jpeg', quality: 70 });
  }
  await page.close();
}
await browser.close();
console.log('Đã chụp xong vào', OUT);
