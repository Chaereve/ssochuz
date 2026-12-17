/* ============================================================================
   ssochuz · BÓC TÊN CHƯƠNG — bản DÙNG CHUNG duy nhất cho 3 nơi:
     · src/cz-app.js   → window.CZ.chapInfo  (web ngưới đọc: chủ / truyện / đọc)
     · src/admin/…     → import trực tiếp   (trang quản trị, bundle esbuild)
     · worker/cms.js   → import trực tiếp   (Cloudflare Worker nhập chương)
   Vì sao phải là một file: ba nơi từng có 3 bộ regex khác nhau nên truyện có
   “Lời mở đầu”, “Giới thiệu nhân vật” hay “Chương 0” bị mỗi nơi hiểu một kiểu
   (nơi thì gọi là Chương 1, nơi gộp sai nhóm, Worker thì đánh số mới trật).
   ============================================================================ */

/* La Mã hỗ trợ tới 499 (I..CDXCIX) — đủ cho mọi bộ truyện thực tế. */
const ROMAN_DIGIT = { m: 1000, d: 500, c: 100, l: 50, x: 10, v: 5, i: 1 };
export function romanToInt(s) {
  const t = String(s || '').toLowerCase().trim();
  if (!/^[ivxlcdm]{1,8}$/.test(t)) return 0;
  let sum = 0;
  for (let i = 0; i < t.length; i++) {
    const cur = ROMAN_DIGIT[t[i]] || 0;
    const nxt = ROMAN_DIGIT[t[i + 1]] || 0;
    sum += cur < nxt ? -cur : cur;
  }
  return sum >= 1 && sum <= 499 ? sum : 0;
}

/* Nhận dạng số chương: "12" / "12.5" / "12,5" / La Mã "iv" — trả 0 khi hỏng. */
function numOf(raw) {
  const t = String(raw || '').trim().replace(',', '.');
  if (!t) return 0;
  if (/^\d+(?:\.\d+)?$/.test(t)) return parseFloat(t) || 0;
  return romanToInt(t);
}

/* “Chương 12”, “Chap 3.5”, “Chapter iv”, “Hồi 2”, “Quyển 1”, “Tập 7”, “EP 9”…
   \b sau nhóm La Mã là BẮT BUỘC: không có nó thì “Chương cuối” nuốt chữ “c”
   thành La Mã c = 100 (no=100, nhãn “100” trên danh sách) thay vì nhận ra đây
   là từ “cuối” không đánh số (CHAP_WORD_RE phía dưới). */
const CHAP_NUM_RE = /^(?:chương|chuong|chap|chapter|quyển|quyen|khổ|kho|hồi|hoi|tập|tap|ep(?:isode)?)\b\s*[-–—.]?\s*(\d+(?:[.,]\d+)?|[ivxlcdm]+\b)\s*[:.\-–—]?\s*(.*)$/i;

/* “Chương kết”, “Chương cuối”, “Chap cuoi” — TỪ “chương” đứng đầu KHÔNG kèm số.
   Vẫn là CHƯƠNG (chương cuối cùng thường không đánh số), không phải ghi chú:
   thiếu nhánh này thì fallback của trang truyện (`group || (no ? 'chap' :
   'note')`) đẩy chúng vào nhóm “Ghi chú”, tiêu đề xám như ghi chú và “N chương”
   không đếm (chủ trang báo 15/12: “một số truyện có chương kết mà ghi vậy thì
   nó tính vô ghi chú”). CHỈ chạy khi CHAP_NUM_RE phía trên đã fail — “Chương
   12” vẫn là số, “Chương 0” vẫn là mở đầu. */
const CHAP_WORD_RE = /^(chương|chuong|chap|chapter)\b\s*[:.\-–—]?\s*(.*)$/i;

/* Bốn loại phụ, TÁCH RIÊNG vì mục lục phải gom thành bốn nhóm khác nhau:
     ends    — lời kết / lời bạt / epilogue      → nhóm “Lời kết”
     authors — lời tác giả / đôi lời / thông báo → nhóm “Lời tác giả”
     extras  — ngoại truyện / phụ chương         → nhóm “Ngoại truyện”
     opens   — lời mở đầu / prologue / gtnv      → nhóm “Lời mở đầu truyện”
   Bản cũ gộp cả bốn vào hai regex nên mục lục chỉ có “Mở đầu / lời tác giả”
   và “Ngoại truyện / đặc biệt”; người đọc không phân biệt được lời tác giả
   với lời mở đầu truyện, hay lời kết với ngoại truyện. */

/* Lời kết: đứng sau chương cuối, KHÔNG phải ngoại truyện */
const END_RE = /^(lời\s*kết|loi\s*ket|kết\s*truyện|ket\s*truyen|lời\s*bạt|loi\s*bat|bạt\s*truyện|bat\s*truyen|epilogue|hậu\s*truyện|hau\s*truyen)\s*(\d+(?:[.,]\d+)?)?\s*[:.\-–—]?\s*(.*)$/i;

/* Lời tác giả: tác giả nói với người đọc (không thuộc nội dung truyện) */
const AUTHOR_RE = /^(lời\s*tác\s*giả|loi\s*tac\s*gia|đôi\s*lời|doi\s*loi|lời\s*ngõ|loi\s*ngo|author'?s?\s*note|ghi\s*chú\s*của\s*tác\s*giả|ghi\s*chu\s*cua\s*tac\s*gia|lời\s*cảm\s*ơn|loi\s*cam\s*on|trò\s*chuyện\s*cùng\s*tác\s*giả|tro\s*chuyen\s*cung\s*tac\s*gia|thông\s*báo|thong\s*bao|notice|announcement|credits?)\s*(\d+(?:[.,]\d+)?)?\s*[:.\-–—]?\s*(.*)$/i;

/* Ngoại truyện/phụ chương — có thể kèm số: “Ngoại truyện 2”, “Side story: …” */
const EXTRA_RE = /^(ngoại\s*truyện|ngoai\s*truyen|phụ\s*chương|phu\s*chuong|phiên\s*ngoại|phien\s*ngoai|side\s*story|extra|đặc\s*biệt|dac\s*biet)\s*(\d+(?:[.,]\d+)?|[ivxlcdm]+)?\s*[:.\-–—]?\s*(.*)$/i;

/* Phần mở đầu của TRUYỆN — “Lời mở đầu”, “Prologue”, “Giới thiệu nhân vật”… */
const OPEN_RE = /^(lời\s*mở\s*đầu|loi\s*mo\s*dau|mở\s*đầu|mo\s*dau|prologue|giới\s*thiệu|gioi\s*thieu(\s*\S+)?|nhân\s*vật|nhan\s*vat)\s*(\d+(?:[.,]\d+)?)?\s*[:.\-–—]?\s*(.*)$/i;

/* Test nguyên câu (khi tên chương đã kèm số nhưng nội dung vẫn là mở đầu/ngoại
   truyện, vd “Chương 15: Ngoại truyện Tết”) — bước chẩn lỏng, từ khoá chắc.
   “đặc biệt” KHÔNG còn ở đây: nó là tính từ thường trong tên chương
   (“Chương 8: Summer Đặc Biệt Và Ấm”) nên trước đây kéo cả chương chính
   sang nhóm ngoại truyện. Chỉ còn tác dụng khi đứng đầu tiêu đề (EXTRA_RE). */
const END_ANY_RE = /(lời\s*kết|loi\s*ket|lời\s*bạt|loi\s*bat|bạt\s*truyện|bat\s*truyen|\bepilogue\b|hậu\s*truyện|hau\s*truyen)/i;
const AUTHOR_ANY_RE = /(lời\s*tác\s*giả|loi\s*tac\s*gia|đôi\s*lời|doi\s*loi|lời\s*ngõ|loi\s*ngo|author'?s?\s*note|trò\s*chuyện\s*cùng\s*tác\s*giả|tro\s*chuyen\s*cung\s*tac\s*gia|thông\s*báo|thong\s*bao|\bnotice\b|\bannouncement\b|\bcredits?\b)/i;
const OPEN_ANY_RE = /(lời\s*mở\s*đầu|loi\s*mo\s*dau|mở\s*đầu|mo\s*dau|prologue|giới\s*thiệu\s*nhân\s*vật|gioi\s*thieu\s*nhan\s*vat)/i;
const EXTRA_ANY_RE = /(ngoại\s*truyện|ngoai\s*truyen|phụ\s*chương|phu\s*chuong|phiên\s*ngoại|phien\s*ngoai|side\s*story|\bextra\b)/i;

export function chapterKind(t) {
  const s = String(t || '').toLowerCase();
  if (END_ANY_RE.test(s)) return 'extra';
  if (EXTRA_ANY_RE.test(s)) return 'extra';
  if (AUTHOR_ANY_RE.test(s)) return 'open';
  if (OPEN_ANY_RE.test(s) || OPEN_RE.test(String(t || '').trim())) return 'open';
  return 'main';
}

/* Nhóm để MỤC LỤC gom hàng: 'prologue' | 'author' | 'extra' | 'end' | ''
   (rỗng = chương thường). Hàm này KHÔNG trả 'chap' — parseChapterTitle tự gán
   'chap' cho tiêu đề từ-“chương” không có số (CHAP_WORD_RE, xem trên).
   `kind` giữ nguyên ba giá trị cũ để trang quản trị và
   Worker đang dùng không phải sửa; đây chỉ là tầng hiển thị chi tiết hơn. */
export function chapterGroup(t) {
  const full = String(t || '').replace(/\s+/g, ' ').trim();
  if (!full) return '';
  if (END_RE.test(full) || END_ANY_RE.test(full)) return 'end';
  if (AUTHOR_RE.test(full) || AUTHOR_ANY_RE.test(full)) return 'author';
  if (EXTRA_RE.test(full) || EXTRA_ANY_RE.test(full)) return 'extra';
  if (OPEN_RE.test(full) || OPEN_ANY_RE.test(full)) return 'prologue';
  return '';
}

/* Phân tích tiêu đề chương →
   { no, has, kind, group, name, full }
   · no   : số chương bóc được (0 khi không có / không đọc được; “Chương 0” →
            no = 0 nhưng has = true — hai chuyện khác nhau, đừng gộp)
   · has  : tiêu đề CÓ ghi số tường minh hay không
   · kind : 'open' (lời mở đầu / giới thiệu nhân vật / chương 0 …)
          | 'extra' (ngoại truyện / phụ chương / epilogue …)
          | 'main'  (chương chính; số nguyên hoặc thập phân như 12.5)
   · group: 'prologue' | 'author' | 'extra' | 'end' — hoặc 'chap' cho tiêu đề
            “Chương …” KHÔNG có số (“Chương kết”, “Chương cuối”), hoặc '' cho
            chương đánh số thường (cz-story tự gom chúng thành nhóm 'chap')
   · name : phần tên riêng còn lại sau số chương (hoặc toàn bộ tiêu đề)
   · full : tiêu đề nguyên gốc (đã chuẩn hoá khoảng trắng) */
export function parseChapterTitle(title) {
  const full = String(title || '').replace(/\s+/g, ' ').trim();
  if (!full) return { no: 0, has: false, kind: 'main', group: '', name: '', full: '' };
  /* Tiêu đề KHÔNG có dấu ngăn (“Giới Thiệu Nhân Vật”, “Đôi lời từ tác giả”):
     phần sau từ khoá là phần còn lại của chính cái tên, không phải tên riêng.
     Bản cũ cắt đi nên danh sách hiện “Nhân Vật”, “từ tác giả”. */
  const sep = /[:.\-–—]/.test(full);

  /* Lời kết đứng TRƯỚC: “Epilogue: …” từng bị regex ngoại truyện tóm nhầm
     (“ep” + số La Mã “il”), còn “Lời bạt” từng bị xếp vào ngoại truyện. */
  let m = END_RE.exec(full);
  if (m) {
    const no = numOf(m[2]);
    const name = (sep && String(m[3] || '').trim()) || full;
    return { no, has: no > 0, kind: 'extra', group: 'end', name, full };
  }
  m = AUTHOR_RE.exec(full);
  if (m) {
    const no = numOf(m[2]);
    const name = (sep && String(m[3] || '').trim()) || full;
    return { no, has: no > 0, kind: 'open', group: 'author', name, full };
  }
  /* Ngoại truyện/bạt thử TRƯỚC chương-số: “Epilogue: …”, “Side story: …” */
  m = EXTRA_RE.exec(full);
  if (m) {
    const no = numOf(m[2]);
    const name = (sep && String(m[3] || '').trim()) || full;
    return { no, has: no > 0, kind: 'extra', group: 'extra', name, full };
  }
  m = CHAP_NUM_RE.exec(full);
  if (m) {
    const no = numOf(m[1]);
    /* “Chương 0” tính là phần mở đầu, KHÔNG được đếm là Chương 1 */
    const kind = no === 0 ? 'open' : chapterKind(full);
    const name = String(m[2] || '').trim() || full;
    const grp = chapterGroup(full) || (kind === 'open' ? 'prologue' : '');
    return { no, has: true, kind, group: grp, name, full };
  }
  /* “Chương kết” / “Chương cuối” — chương KHÔNG đánh số nhưng vẫn là CHƯƠNG
     (xem CHAP_WORD_RE ở trên). Từ khoá phụ trong tên vẫn thắng: “Chương: Ngoại
     truyện” ra group 'extra', “Chương Lời kết” ra 'end' — chỉ khi không có từ
     khoá nào thì mới gán 'chap'. */
  m = CHAP_WORD_RE.exec(full);
  if (m) {
    const name = (sep && String(m[2] || '').trim()) || full;
    return { no: 0, has: false, kind: chapterKind(full), group: chapterGroup(full) || 'chap', name, full };
  }
  m = OPEN_RE.exec(full);
  if (m) {
    const name = (sep && String(m[m.length - 1] || '').trim()) || full;
    return { no: 0, has: false, kind: 'open', group: 'prologue', name, full };
  }
  const kind = chapterKind(full);
  return { no: 0, has: false, kind, group: chapterGroup(full), name: full, full };
}

/* Nhãn NGẮN để nói “vừa lên chương nào” ở các danh sách ngoài trang truyện
   (Mới cập nhật, thẻ Đọc tiếp). Khác parseChapterTitle: đây là chữ để ĐỌC.
     · chương chính có số  → “Chương 12” / “Chương 12.5” (bỏ tên riêng cho ngắn)
     · chương chính không số, mở đầu, lời kết, lời tác giả, ngoại truyện
                            → giữ nguyên ĐẦU tiêu đề có từ khoá (“Ngoại truyện 2”,
                              “Lời mở đầu”, “Side story”), cắt phần tên riêng sau
                              dấu ngăn để nhãn không dài.
   Vì sao tách hàm: bản cũ của rail chỉ nhìn `has` — “Ngoại truyện 2” có số
   (của ngoại truyện) nên in thành “Chương 2”, trùng tên chương chính và sai
   hẳn loại chương (chủ trang báo 01/12: “up ngoại truyện mà nó để chương
   bình thường”). */
export function chapterShortLabel(title) {
  const p = parseChapterTitle(title);
  const full = String(p.full || '').trim();
  if (!full) return '';
  if (p.kind === 'main') return p.has ? ('Chương ' + p.no) : full;
  /* “Chương 15: Ngoại truyện Tết” là chương chính mang số — vẫn in “Chương 15” */
  if (p.has && CHAP_NUM_RE.test(full)) return 'Chương ' + p.no;
  const head = full.split(/[:.\-–—]/)[0].replace(/\s+/g, ' ').trim();
  return head.length <= 40 ? head : full.slice(0, 40);
}

/* Số chương CHÍNH tiếp theo để gợi ý khi thêm chương:
   · Bộ có “Lời mở đầu”/giới thiệu rồi mới tới chương số → lấy số chính lơn
     nhất + 1 (không tính phần mở đầu, không tính ngoại truyện).
   · Bộ chỉ có mở đầu/ngoại truyện (chưa có chương chính nào) → bắt đầu từ 1.
   · Bộ không đánh số chương nào → đếm số chương chính + 1 (giống hành vi cũ). */
export function nextMainChapterNo(chapters) {
  const arr = Array.isArray(chapters) ? chapters : [];
  let maxMain = 0, mainCount = 0;
  arr.forEach((c) => {
    const t = (c && (c.t != null ? c.t : (c.title != null ? c.title : c.name))) || '';
    const p = parseChapterTitle(String(t));
    if (p.kind !== 'main') return;
    mainCount++;
    if (p.has && p.no > maxMain) maxMain = p.no;
  });
  if (maxMain > 0) return Math.floor(maxMain) + 1;
  return mainCount + 1;
}

export function suggestChapterTitle(chapters) {
  return 'Chương ' + nextMainChapterNo(chapters);
}

/* “Chương kết” / “Chương cuối” trong .txt — chương không số nhưng là chương
   thật (cùng nhánh CHAP_WORD_RE của parseChapterTitle). KHÉP CHẶT hơn CHAP_WORD_RE
   vì đầu vào là TỆP NỘI DUNG: sau từ “kết/cuối” chỉ được tới cuối dòng hoặc một
   dấu ngăn có tên riêng — “Chương kết thúc bằng mưa…” (câu cảm xúc ≤90 ký tự)
   không được tách oan thành chương mới. */
const CHAP_TAIL_RE = /^(chương|chuong|chap|chapter)\s*(kết|ket|cuối|cuoi)(\s+cùng|\s+cuoi\s+cung)?([:.\-–—].*)?$/i;
/* Dòng tiêu đề khi tách file .txt: “Chương X …” (kể cả “Hồi”, “Quyển”, số La
   Mã, số thập phân) + phần mở đầu/ngoại truyện; hoặc tiêu đề markdown (# …).
   Chỉ đếm tiêu đề MARKDOWN khi ngắn gọn, không phải mọi dòng ngắn. */
export function isChapterHeading(line) {
  const t = String(line || '').trim();
  if (!t || t.length > 90) return false;
  const bare = t.replace(/^#{1,3}\s+/, '');
  if (CHAP_NUM_RE.test(bare) || CHAP_TAIL_RE.test(bare) || EXTRA_RE.test(bare) || OPEN_RE.test(bare)) return true;
  return /^#{1,3}\s+\S/.test(t) && t.length <= 60;
}

/* Một chương rỗng thực sự: KHÔNG chữ và KHÔNG media. Chương chỉ có hình ảnh
   (truyện tranh/webtoon, bìa nội dung…) PHĨ được tính là có nội dung. */
export function chapterHasMedia(html) {
  return /<(img|video|audio|iframe|embed|object|figure|table|canvas|svg|picture|hr)\b/i.test(String(html || ''));
}

export function chapterTextOf(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function chapterIsEmpty(html) {
  const raw = String(html || '');
  if (chapterTextOf(raw)) return false;
  return !chapterHasMedia(raw);
}
