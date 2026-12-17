#!/usr/bin/env node
/* ==========================================================================
   t_motion_ui.js — KHOÁ đợt cải thiện chuyển động tham khảo thư viện mở.
   --------------------------------------------------------------------------
   Bối cảnh: đợt này mượn từ vựng của hai thư viện MIT — Open Props (easing &
   animation) và animate.css (vòng ping toả) — nhưng phần lớn những gì hai thư
   viện đó gợi ý repo ĐÃ có rồi (36 @keyframes, .btn:active, zoom bìa, #toTop,
   reveal bằng IntersectionObserver…). Thứ thật sự thiếu và đáng khoá nằm ở chỗ
   khác, và đều là bất biến dễ mất khi sửa tay:

     1. THẺ SÁCH — bàn phím phải được đối xử như chuột. Trước đây .card:hover
        nâng bìa + viền son + đổi màu tiêu đề + zoom ảnh, còn :focus-visible chỉ
        có mỗi lớp phủ ::after/::before: người dùng Tab qua thư viện thấy thẻ
        "chết" hơn hẳn. Bài này khoá parity ở mức TỔNG QUÁT — quét MỌI selector
        chứa .card:hover rồi đòi bản .card:focus-visible y hệt trong CÙNG danh
        sách selector, nên sau này thêm hiệu ứng hover mới mà quên bàn phím là
        đỏ ngay, không phải sửa test. Ngoại lệ duy nhất: @media (hover: none) —
        máy chạm không có hover thì tắt hover, nhưng KHÔNG được tắt focus (bàn
        phím rời cắm vào điện thoại vẫn phải thấy vòng focus).
     2. VIỀN nút "lên đầu" kiêm đồng hồ tiến trình. Bản đầu đeo một vòng
        inset:-3px quanh nút bằng 2 lớp mask: nhìn ra HAI đường viền lồng nhau
        lệch 3px và nút phình thành 46×46 — xấu. Nay vẽ conic-gradient ngay lên
        viền THẬT (padding-box + border-box, border trong suốt) nên không phình,
        không lệch, và phần chưa sạc dùng đúng màu viền cũ.
        Quan trọng hơn: bản đầu còn XOÁ MẤT #toTop::before (mũi tên ↑) khi thay
        cả khối luật — nút thành một cái HỘP RỖNG có vòng tròn, và 123 bài kiểm
        vẫn xanh vì không bài nào khoá glyph. Nay khoá cứng: ::before phải tồn tại
        và có content khác rỗng, còn ::after thì CẤM (để vòng lơ lửng không quay lại).
     3. TRẠNG THÁI NGHỈ phải an toàn. Luật prefers-reduced-motion của repo không
        dùng animation:none mà ép animation-duration:.001ms + giữ fill-mode, nghĩa
        là khung "to" trở thành thứ người dùng thấy VĨNH VIỄN. Nên khung cuối của
        mỗi keyframe mới phải là trạng thái nghỉ đúng: ndotPing phải opacity:0
        (nếu không vòng son đọng lại trên đầu trang), toTopLift phải trùng vị trí
        mà #toTop:hover vốn đứng.
     4. TÍN HIỆU "VỪA CÓ TIN" phải nằm TRONG nút. .hbtn mang overflow:hidden để
        cắt gợn sóng .rip (nở tới scale(2.4)), còn chấm .ndot chỉ cách mép nút
        2px — nên mọi vòng toả ra từ chấm đều bị cắt thành NỬA vòng. Đợt này đã
        mắc đúng lỗi đó rồi gỡ. Khoá thành bất biến CÓ ĐIỀU KIỆN: chừng nào .hbtn
        còn cắt thì không được vẽ vòng toả từ .ndot; và chuông gật phải bám vào
        .hasnew (JS toggle đúng một lần mỗi đợt tin) chứ không nhờ timer.
     5. Không token spring mới. Khối "Quiet motion" CUỐI tệp là baseline toàn cục
        (không nằm trong @media nào) và cố tình khai báo lại --ease-spring thành
        đường cong không nảy. Thêm --ease-spring-2 kiểu Open Props vào là hoặc bị
        khối đó ghi đè (thành token chết) hoặc phá thẩm mỹ đã chốt. Độ nảy của
        đợt này nằm TRONG keyframe, không nằm trong easing.
     6. Không mã màu thẳng trong luật mới (quy tắc từ VÒNG 17) — NGOẠI TRỪ khai
        báo mask, vì mask chỉ dùng kênh alpha nên #000 ở đó không phải là màu.
     7. Bản build ở thư mục gốc phải còn đủ (build không được làm rơi).
     8. HÀNH VI THẬT trong jsdom: cuộn trang thì --pg phải ra đúng phần trăm,
        trang không cuộn được (h ≤ 0) phải cho 0 chứ không NaN, nút bật/tắt đúng
        ngưỡng 700px.
   Chạy: node tests/t_motion_ui.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const { page, dataFetch, read } = require('./mk.js');

const errors0 = [];
const ok = (cond, msg) => { if (!cond) errors0.push(msg); };

const SRC = read('src/cz.css');
/* Bóc chú thích của JS trước khi so vị trí lệnh: chú thích giải thích trong
   scrollUI có chứa chữ "scrollHeight", nên indexOf sẽ khớp vào chú thích (luôn
   đứng trước lệnh ghi) và phép so "đọc trước viết sau" thành đúng mãi mãi. */
const stripJs = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ');
const APP = stripJs(read('src/cz-app.js'));
const BUILT = read('cz.css');
const bare = SRC.replace(/\/\*[\s\S]*?\*\//g, ' ');

/* ---------- bóc luật CSS thành {sel, body, ctx} — ctx giữ @media bao ngoài ---------- */
function rules(css, ctx) {
  ctx = ctx || '';
  const out = [];
  let i = 0;
  while (i < css.length) {
    const ob = css.indexOf('{', i);
    if (ob < 0) break;
    let d = 1, j = ob + 1;
    while (j < css.length && d > 0) {
      if (css[j] === '{') d++;
      else if (css[j] === '}') d--;
      j++;
    }
    const sel = css.slice(i, ob).trim().replace(/\s+/g, ' ');
    const body = css.slice(ob + 1, j - 1);
    if (sel.charAt(0) === '@') out.push(...rules(body, ctx + ' | ' + sel));
    else if (sel) out.push({ sel, body, ctx });
    i = j;
  }
  return out;
}
const R = rules(bare, '');
const selOf = (s) => R.filter((r) => r.sel === s);
const keyOf = (name) => R.filter((r) => r.ctx.indexOf('@keyframes ' + name) >= 0);
const decls = (b) => b.split(';').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);

/* ============ 1. thẻ sách: parity hover ↔ focus-visible ============ */
const pair = [];
for (const r of R) {
  if (/hover:\s*none/.test(r.ctx)) continue;      /* máy chạm: tắt hover, GIỮ focus */
  const parts = r.sel.split(',').map((s) => s.trim());
  parts.forEach((p) => {
    if (p.indexOf('.card:hover') < 0) return;
    const twin = p.replace('.card:hover', '.card:focus-visible');
    pair.push({ p, twin, has: parts.indexOf(twin) >= 0 });
  });
}
ok(pair.length >= 10, 'chỉ thấy ' + pair.length + ' selector .card:hover — bộ bóc luật CSS hỏng chứ không phải web hỏng');
pair.filter((x) => !x.has).forEach((x) => ok(false,
  'hiệu ứng .card:hover thiếu bản bàn phím (thêm "' + x.twin + '" vào cùng danh sách): ' + x.p));

/* ==== 2. viền #toTop kiêm đồng hồ tiến trình + MŨI TÊN không được mất ==== */
const toTop = selOf('#toTop');
ok(toTop.length >= 1, 'thiếu luật #toTop trong src/cz.css');
const tt = toTop.map((r) => r.body.replace(/\s+/g, ' ')).join(' ');
ok(/conic-gradient\(/.test(tt), 'tiến trình phải vẽ bằng conic-gradient (quét theo góc, không phải thanh thẳng)');
ok(/var\(--pg/.test(tt), 'phải đọc var(--pg) do JS ghi, không hard-code một giá trị');
ok(/padding-box/.test(tt) && /border-box/.test(tt),
  'phải ghép 2 lớp nền padding-box + border-box — đó là cách biến viền THẬT của nút thành đồng hồ thay vì đeo vòng lơ lửng bên ngoài');
ok(/border:\s*2px solid transparent/.test(tt), 'viền phải trong suốt thì lớp conic-gradient ở border-box mới lọt ra được');
ok(/--pg-track:\s*var\(--bd\)/.test(tt),
  'phần chưa sạc phải là --pg-track = --bd, tức đúng màu viền cũ: chưa cuộn thì nút trông y như trước, không thành vòng màu lạ');
/* MŨI TÊN — đây là lỗi nặng nhất đợt này và 123 bài kiểm cũ không bắt được */
const arrow = selOf('#toTop::before');
ok(arrow.length === 1,
  '#toTop::before phải có ĐÚNG 1 luật, thấy ' + arrow.length + ' — nút này không có chữ, mất ::before là thành HỘP RỖNG (đã xảy ra khi thay cả khối luật để thêm vòng tiến trình)');
if (arrow.length === 1) {
  ok(/content:\s*("↑"|"\\2191")/.test(arrow[0].body),
    'mũi tên phải có content khác rỗng: ' + JSON.stringify(arrow[0].body.trim()));
  ok(/font-size/.test(arrow[0].body), 'mũi tên phải khai font-size — để trần thì nó co giãn theo chữ của nút');
}
ok(selOf('#toTop::after').length === 0,
  'CẤM quay lại vòng tiến trình ở #toTop::after: đeo vòng inset âm quanh nút là có hai đường viền lồng nhau lệch vài px và nút phình ra khỏi khổ 40×40');
/* JS phải ghi --pg, chỉ ghi khi đổi, và ĐỌC TRƯỚC VIẾT SAU */
ok(/setProperty\('--pg'/.test(APP), 'cz-app.js không ghi --pg thì đồng hồ đứng yên ở 0');
ok(/if \(p !== pg\)/.test(APP), 'phải cache phần trăm và chỉ ghi style khi nó ĐỔI — ghi mỗi khung hình là lý do luật cũ cấm');
const suAt = APP.indexOf('function scrollUI()');
ok(suAt >= 0, 'không thấy function scrollUI() trong src/cz-app.js');
if (suAt >= 0) {
  const endAt = APP.indexOf('CHUYỂN ĐỘNG TƯƠNG TÁC', suAt);
  const su = APP.slice(suAt, endAt > suAt ? endAt : suAt + 2000);
  const iRead = su.indexOf('scrollHeight');
  const iWrite = su.indexOf("classList.toggle('on'");
  const iStyle = su.indexOf("setProperty('--pg'");
  ok(iRead >= 0 && iWrite >= 0 && iRead < iWrite,
    'scrollUI phải ĐỌC scrollHeight TRƯỚC khi toggle class: đọc ngay sau ghi buộc trình duyệt dàn trang lại tại chỗ (forced synchronous layout) mỗi khung hình đang cuộn');
  ok(iRead >= 0 && iStyle >= 0 && iRead < iStyle, 'scrollUI phải đọc chiều cao trang trước khi ghi --pg, cùng lý do dàn trang');
  ok(/\(top && on\)\s*\?/.test(su), 'chỉ đọc chiều cao trang khi nút thật sự hiện — người đang đứng ở đầu trang không phải trả một lượt dàn trang');
}

/* ============ 3. trạng thái nghỉ của keyframe mới phải an toàn ============ */
/* (khung cuối của bellNudge kiểm ở mục 4 — cùng một nguyên tắc trạng thái nghỉ) */
const tl = keyOf('toTopLift');
ok(tl.length >= 2, '@keyframes toTopLift phải có ít nhất 2 mốc, thấy ' + tl.length);
if (tl.length) {
  const all = tl.map((r) => r.body.replace(/\s+/g, ' ')).join(' ');
  ok(/scale\(1\.0[0-9]\)/.test(all),
    'độ nảy phải nằm TRONG keyframe (phóng quá đích rồi hạ về) — không nằm trong easing');
  const last = tl[tl.length - 1].body.replace(/\s+/g, ' ');
  ok(/translateY\(-2px\)/.test(last) && /scale\(1\)/.test(last),
    'khung cuối toTopLift phải trùng vị trí #toTop:hover vốn đứng (translateY(-2px) scale(1)), nếu không người bật reduce thấy nút đứng sai chỗ');
}
const hoverTop = selOf('#toTop:hover').map((r) => r.body.replace(/\s+/g, ' ')).join(' ');
ok(/animation:\s*toTopLift[^;}]*var\(--ease-spring\)/.test(hoverTop),
  '#toTop:hover phải chạy toTopLift bằng token --ease-spring SẴN CÓ của repo');
ok(/--pg-track:\s*var\(--txt\)/.test(hoverTop),
  'rê vào thì phần viền chưa sạc phải sáng lên theo chữ — đổi mỗi --pg-track, không viết lại cả background');
ok(!/border-color/.test(hoverTop),
  '#toTop:hover không được đổi border-color nữa: viền giờ là transparent để conic-gradient lọt ra, đổi màu viền là vô nghĩa và đè mất đồng hồ');
ok(SRC.indexOf('--ease-spring-2') < 0,
  'không được thêm token spring mới: khối "Quiet motion" cuối tệp là baseline toàn cục và đã cố tình đổi --ease-spring sang đường cong KHÔNG nảy');

/* ==== 4. tín hiệu tin mới phải nằm TRONG nút (không bị overflow:hidden cắt) ==== */
const hbtnClip = R.filter((r) => /(^|,)\s*\.hbtn\s*(,|$)/.test(r.sel) && /overflow:\s*hidden/.test(r.body));
ok(hbtnClip.length >= 1, '.hbtn phải còn overflow:hidden — đó là thứ cắt gợn sóng .rip khi bấm');
ok(keyOf('rip').some((r) => /scale\(2/.test(r.body)),
  '@keyframes rip phải nở quá khổ nút (scale > 2) — đó là LÝ DO .hbtn cần overflow:hidden');
if (hbtnClip.length) {
  const ringOnDot = R.filter((r) => /\.ndot[^{},]*::(before|after)/.test(r.sel));
  ok(ringOnDot.length === 0,
    '.hbtn đang overflow:hidden mà lại vẽ pseudo-element trên .ndot: chấm cách mép nút 2px nên vòng toả ra sẽ bị cắt thành nửa vòng. Muốn có vòng thì bỏ overflow:hidden trước, hoặc chuyển chỗ bám sang .hnotif (không cắt)');
}
const nudge = R.filter((r) => /\.hbtn\.hasnew\s+\.i/.test(r.sel));
ok(nudge.length === 1, '.hnotif .hbtn.hasnew .i phải có đúng 1 luật, thấy ' + nudge.length);
if (nudge.length === 1) {
  const b = nudge[0].body.replace(/\s+/g, ' ');
  ok(/animation:\s*bellNudge/.test(b), 'chuông phải gật bằng @keyframes bellNudge');
  ok(/bellNudge[^;}]*\b1\b/.test(b), 'chuông phải gật ĐÚNG MỘT lần — lắc lặp vô hạn trên đầu trang là thứ người ta tắt tab vì nó');
  ok(/transform-origin:\s*50%\s*0/.test(b), 'trục lắc phải ở ĐỈNH chuông (50% 0) để nó đung đưa như treo trên móc, không quay quanh tâm');
  ok(!/inset:\s*-/.test(b) && !/position:\s*absolute/.test(b), 'tín hiệu phải là transform trên icon sẵn có, không phải phần tử nở ra ngoài nút');
}
const bn = keyOf('bellNudge');
ok(bn.length >= 4, '@keyframes bellNudge phải có đủ mốc lắc qua lại, thấy ' + bn.length);
if (bn.length) {
  const last = bn[bn.length - 1].body.replace(/\s+/g, ' ');
  ok(/rotate\(0/.test(last),
    'khung cuối bellNudge phải rotate(0) — luật reduce ép duration .001ms và GIỮ fill-mode nên khung cuối là tư thế chuông đứng vĩnh viễn');
}
ok(/classList\.toggle\('hasnew'/.test(APP),
  'chuông gật bám vào .hasnew: mất dòng toggle này thì tín hiệu tin mới chết hẳn (không còn gì kích hoạt one-shot)');
ok(!/'ping'|"ping"/.test(APP),
  'không được quay lại cách tự thêm lớp + timer cho tín hiệu tin mới: paint chồng nhau sẽ kẹt lớp');

/* ============ 5. luật reduce phải phủ pseudo-element ============ */
const law = R.filter((r) => r.sel === '*, *::before, *::after' && /prefers-reduced-motion/.test(r.ctx));
ok(law.length >= 1, 'luật prefers-reduced-motion phải nhắm "*, *::before, *::after" — cả hai hiệu ứng mới đều là pseudo-element nên luật chỉ nhắm * sẽ bỏ sót');
if (law.length) {
  const b = law.map((r) => r.body.replace(/\s+/g, ' ')).join(' ');
  ok(/animation-delay:\s*0ms\s*!important/.test(b), 'luật phải triệt cả animation-delay (bài học §1.18)');
  ok(/transition-delay:\s*0ms\s*!important/.test(b), 'luật phải triệt cả transition-delay');
}

/* ============ 6. không mã màu thẳng (trừ khai báo mask) ============ */
[['#toTop', toTop], ['.hnotif .hbtn.hasnew .i', nudge]].forEach((g) => {
  g[1].forEach((r) => decls(r.body).forEach((dc) => {
    if (/^(-webkit-)?mask:/.test(dc)) return;      /* mask chỉ dùng kênh alpha — #000 ở đó không phải màu */
    ok(!/#[0-9a-fA-F]{3,8}\b/.test(dc) && !/rgba?\(/.test(dc),
      'mã màu thẳng trong ' + g[0] + ' — phải dùng token (quy tắc từ VÒNG 17): ' + dc);
  }));
});

/* ============ 7. bản build ở thư mục gốc còn đủ ============ */
const flat = BUILT.replace(/\s+/g, '');
['bellNudge', 'toTopLift', 'conic-gradient', '--pg-track', '.card:focus-visible']
  .forEach((k) => ok(flat.indexOf(k.replace(/\s+/g, '')) >= 0, 'bản build rơi mất ' + k));
ok(flat.indexOf('ndotPing') < 0, 'bản build còn ndotPing — vòng toả bị overflow:hidden cắt chưa được gỡ hết');
ok(flat.indexOf('mask-composite') < 0, 'bản build còn mask-composite — kỹ thuật vòng lơ lửng đã bỏ phải biến mất hẳn');
ok(/#toTop:before\{content:"\\2191"/.test(BUILT) || BUILT.indexOf('#toTop::before') >= 0,
  'BẢN BUILD RƠI MẤT MŨI TÊN ↑ của #toTop — đây chính là lỗi làm nút thành hộp rỗng, minifier đổi ::before thành :before nên phải soi cả hai dạng');

/* ============ 7b. trạng thái NGHỈ của animation dưới reduce ============ */
/* Luật reduce của repo tắt animation bằng none (khối Quiet motion ghi đè luật
   .001ms đầu tệp) nên phần tử rơi về style GỐC: entrance nào để opacity:0 ở
   gốc thì người bật “giảm chuyển động” mất hẳn nội dung — My Space từng trắng
   ô tủ/ô truyện. Bắt buộc: gốc phải là trạng thái THẤY ĐƯỢC, keyframe from-loại
   lo phần ẩn, fill both giữ --space-delay (forwards từng để hở gốc thấy nháy). */
['.space-shelf', '.space-book-cell'].forEach((sel) => {
  const hit = R.filter((r) => r.sel === sel && /animation:/.test(r.body));
  ok(hit.length >= 1, 'thiếu luật ' + sel + ' có animation trong src/cz.css');
  hit.forEach((r) => {
    ok(!/opacity:\s*0(?:;|\s|$)/.test(r.body),
      sel + ' không được opacity:0 ở style gốc — reduce tắt animation là mất nội dung vĩnh viễn: ' + r.body.slice(0, 100));
    ok(/\bboth\b/.test(r.body),
      sel + ' phải fill both để giữ --space-delay trước khi vào: ' + r.body.slice(0, 100));
  });
});
/* sheen của khung chờ phải bị TẮT hẳn dưới reduce — không thì gradient .1 đứng
   yên thành sọc chéo trên mọi khối chờ (xem luật mới sau @keyframes shimmer). */
ok(R.some((r) => r.sel === '.skel::before, .skcard .skth::before, .skcard .skl::before, .rskel::before'
  && /display:\s*none/.test(r.body) && /prefers-reduced-motion/.test(r.ctx)),
  'luật reduce phải display:none lớp sheen khung chờ — animation:none để lại sọc trắng đóng băng');

/* ============ 8. hành vi thật trong jsdom ============ */
async function behaviour() {
  const p = page('index.html', { fetch: dataFetch(), url: 'https://ssochuz.pages.dev/' });
  const w = p.win, d = p.doc;
  const raf = () => new Promise((res) => w.requestAnimationFrame(() => w.requestAnimationFrame(res)));
  const set = (sh, ih, sy) => {
    Object.defineProperty(d.documentElement, 'scrollHeight', { value: sh, configurable: true });
    Object.defineProperty(w, 'innerHeight', { value: ih, configurable: true });
    Object.defineProperty(w, 'scrollY', { value: sy, configurable: true });
    w.dispatchEvent(new w.Event('scroll'));
  };
  const t = d.querySelector('#toTop');
  ok(!!t, 'index.html thiếu #toTop — vòng tiến trình không có chỗ bám');
  await raf();
  if (t) {
    ok(!t.classList.contains('on'), 'mới vào trang (scrollY 0) mà nút "lên đầu" đã bật');
    const pg = () => t.style.getPropertyValue('--pg');

    set(5000, 1000, 2000); await raf();
    ok(t.classList.contains('on'), 'cuộn quá ngưỡng 700px mà nút không bật');
    ok(pg() === '50', 'ở 2000/(5000-1000) thì --pg phải là 50, thấy ' + JSON.stringify(pg()));

    set(5000, 1000, 4000); await raf();
    ok(pg() === '100', 'sát đáy thì --pg phải chạm đúng 100, thấy ' + JSON.stringify(pg()));

    set(1000, 1000, 800); await raf();
    ok(pg() === '0', 'trang không cuộn được (h ≤ 0) thì --pg phải là "0" chứ không NaN/rỗng, thấy ' + JSON.stringify(pg()));

    set(5000, 1000, 0); await raf();
    ok(!t.classList.contains('on'), 'về đầu trang mà nút vẫn bật');
  }
  ok(p.errors.length === 0, 'jsdom báo lỗi khi chạy scrollUI: ' + p.errors.join(' · '));
}

behaviour().then(() => {
  const out = {
    errors0,
    checked: 'chuyển động & parity bàn phím: ' + pair.length + ' selector .card:hover có bản :focus-visible,'
      + ' viền #toTop kiêm đồng hồ tiến trình (padding-box + border-box, không vòng lơ lửng),'
      + ' MŨI TÊN ↑ của #toTop còn đó,'
      + ' khung cuối bellNudge/toTopLift là trạng thái nghỉ an toàn,'
      + ' tín hiệu tin mới nằm TRONG nút (0 pseudo nở ra ngoài, 0 timer),'
      + ' không token spring mới, luật reduce phủ ::before/::after,'
      + ' 0 mã màu thẳng (trừ mask), bản build còn đủ,'
      + ' hành vi --pg thật trong jsdom (50/100/0 + ngưỡng 700px)',
  };
  console.log(JSON.stringify(out, null, 1));
  if (errors0.length) { errors0.forEach((e) => console.error('✗ ' + e)); process.exit(1); }
  process.exit(0);
}).catch((e) => { console.error('✗ bài kiểm dừng giữa chừng: ' + (e && e.stack || e)); process.exit(1); });
