/* ============================================================================
   shot_admin.mjs · chụp màn hình giao diện quản trị (mockup) để rà bằng mắt
   ----------------------------------------------------------------------------
   Chỉ chạy trong CI (sandbox Arena không tải được Chromium, artifact cũng bị
   chặn host → workflow commit ảnh vào branch rà). Mở mockup tự chứa (cùng
   CSS/render với admin.html thật, có dữ liệu MẪU), chụp:
     · 15 route × 3 khổ: desktop 1366×900 · tablet 768×1024 · phone 390×844;
     · các TRẠNG THÁI MỞ: drawer, popover chuông + tài khoản, palette Ctrl+K,
       modal xác nhận mạnh, overlay trang Series, cổng Đăng nhập/nối Worker;
     · vòng STRESS tên dài: đổi bộ đầu thành tên/tác giả rất dài rồi chụp lại
       các tab hay tràn (thu-vien, chuong, hoi-vien, homepage-cms, dashboard).
   `state` là const — binding toàn cục, KHÔNG phải window.state ⇒ evaluate gọi
   thẳng định danh. Ảnh JPEG q70 cho nhẹ commit.
   ========================================================================== */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] || '/tmp/admin-shots';
const BASE = process.env.SHOT_BASE || 'http://127.0.0.1:8000';
mkdirSync(OUT, { recursive: true });

const ROUTES = ['dashboard', 'homepage-cms', 'thu-vien', 'them-bo', 'sua-bo', 'chuong',
  'the-loai', 'binh-luan', 'bao-loi', 'phieu-bau', 'hoi-vien', 'thong-ke',
  'kiem-tra-du-lieu', 'nhat-ky', 'cai-dat'];
const VIEWPORTS = [['desk', 1366, 900], ['tab', 768, 1024], ['phone', 390, 844]];
const LONG_T = 'Busaba lạc lối giữa đêm trăng — ngoại truyện đặc biệt mùa lễ hội hoa đăng (bản đầy đủ)';
const LONG_A = 'Wathinwanit Phattharanarumon × Chanthara Siriwadee';

const shot = (page, name, full = true) =>
  page.screenshot({ path: `${OUT}/${name}.jpg`, fullPage: full, type: 'jpeg', quality: 70 });

const browser = await chromium.launch();
for (const [tag, width, height] of VIEWPORTS) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(BASE + '/mockup/ssochuz-admin-mockup.html#/dashboard', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    /* eslint-disable no-undef */
    const b = (state.books || [])[0];
    if (b) { state.selectedBook = b.id; initEditModels(getBook(b.id)); }
    const st = document.createElement('style');
    st.textContent = '.demo,.demo-toggle{display:none !important}';   /* bảng demo che góc */
    document.head.appendChild(st);
  });
  for (const route of ROUTES) {
    await page.evaluate((r) => { navigate(r); }, route);               // eslint-disable-line no-undef
    await page.waitForTimeout(300);
    await shot(page, `${tag}-${route}`);
  }

  /* ---- trạng thái mở (viewport-size, không fullPage cho popover/palette) --- */
  await page.evaluate(() => { navigate('dashboard'); });               // eslint-disable-line no-undef
  await page.waitForTimeout(250);
  await page.evaluate(() => { state.notifOpen = true; renderTopbar(); });      // eslint-disable-line no-undef
  await shot(page, `${tag}-x-notif`, false);
  await page.evaluate(() => { state.notifOpen = false; state.accountOpen = true; renderTopbar(); }); // eslint-disable-line no-undef
  await shot(page, `${tag}-x-account`, false);
  await page.evaluate(() => { state.accountOpen = false; state.paletteOpen = true; render(); });     // eslint-disable-line no-undef
  await page.waitForTimeout(200);
  await shot(page, `${tag}-x-palette`, false);
  await page.evaluate(() => { state.paletteOpen = false; render(); openStrong('Xoá bộ khỏi KV', 'Thao tác mẫu để rà giao diện modal — gõ đúng cụm bên dưới để mở nút đỏ.', 'XOA BO', function () {}, 'Xoá vĩnh viễn'); }); // eslint-disable-line no-undef
  await page.waitForTimeout(200);
  await shot(page, `${tag}-x-modal`, false);
  await page.evaluate(() => { closeModal(); });                        // eslint-disable-line no-undef
  /* overlay trang Series (mở từ Homepage CMS) */
  await page.evaluate(() => { navigate('homepage-cms'); });            // eslint-disable-line no-undef
  await page.waitForTimeout(250);
  const sbtn = await page.$('[data-act="series-page"]');
  if (sbtn) { await sbtn.click(); await page.waitForTimeout(300); await shot(page, `${tag}-x-series`); await page.keyboard.press('Escape'); }
  /* cổng đăng nhập */
  await page.evaluate(() => { navigate('dang-nhap'); });               // eslint-disable-line no-undef
  await page.waitForTimeout(250);
  await shot(page, `${tag}-x-login`);

  /* ---- vòng stress TÊN DÀI: lộ lỗi tràn/bóp chữ với dữ liệu thật ---------- */
  await page.evaluate(([t, a]) => {
    const b = (state.books || [])[0];                                  // eslint-disable-line no-undef
    if (b) { b.t = t; b.a = a; }
  }, [LONG_T, LONG_A]);
  for (const route of ['thu-vien', 'chuong', 'hoi-vien', 'homepage-cms', 'dashboard']) {
    await page.evaluate((r) => { navigate(r); render(); }, route);     // eslint-disable-line no-undef
    await page.waitForTimeout(250);
    await shot(page, `${tag}-long-${route}`);
  }

  if (tag === 'phone') {
    await page.evaluate(() => { navigate('thu-vien'); state.drawer = true; render(); }); // eslint-disable-line no-undef
    await page.waitForTimeout(250);
    await shot(page, 'phone-drawer', false);
  }
  await page.close();
}
await browser.close();
console.log('Đã chụp xong vào', OUT);
