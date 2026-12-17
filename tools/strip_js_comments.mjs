/* ============================================================================
   strip_js_comments.mjs · bỏ chú thích JS mà GIỮ NGUYÊN từng byte của mã
   ----------------------------------------------------------------------------
   Lý do tồn tại: ngân sách /admin (audit_a11y.mjs) từng chạm 151,3/152 kB
   gzip — gần như hết chỗ để lớn thêm. Đo bằng esbuild: chú thích trong
   admin-real.js (~18 kB gzip) và trong script inline của admin.html (~7 kB
   gzip) là phần LỚN nhất cắt được mà không đụng tới logic.

   Mã nguồn không dùng được esbuild trực tiếp vì esbuild IN LẠI mã từ AST:
   đổi nháy ( ' → " ) và khoảng trắng giữa các token — làm các bài kiểm bám
   mẫu nguồn (t_admin_full_data, t_admin_do…) đỏ oan. Bộ tách này đi theo
   BYTE: chỉ cắt hai kiểu chú thích (khối và dòng), mọi thứ còn lại — kể cả
   khoảng trắng, newline, chuỗi, template, regex — giữ nguyên y hệt.

   An toàn:
     · State machine phân biệt code / chuỗi ' " / template ` (kể cả lồng
       ${…}) / regex / chú thích — chú thích KHÔNG được cắt từ trong chuỗi
       và chuỗi KHÔNG bị nuốt khi gặp // (url https://…) hay /* (accept=
       "image/*").
     · Sau khi cắt, mã bắt buộc phải parse được qua esbuild — fail ngay
       build nếu stripper làm hỏng cú pháp (lưới an toàn thứ nhất).
     · Lưới thứ hai: cả bộ bài kiểm admin (eval + bám mẫu nguồn).

   Dùng: build_admin.mjs (admin-real.js) và build_admin_html.mjs
   (script inline của admin.html).
   ========================================================================== */
import { transformSync } from 'esbuild';

const KEYWORDS_BEFORE_REGEX = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'case', 'do', 'else', 'yield', 'await',
]);

export function stripJsComments(src) {
  let out = '';
  let cut = 0;
  let i = 0;
  const n = src.length;
  /* prev = token ký tự cuối cùng đã xuất hiện (dùng để phân biệt regex với
     phép chia). prevWord = chữ ký tự gần nhất (để bắt keyword kiểu return). */
  let prev = '';
  let prevWord = '';
  let lastWordEnd = -1; /* vị trí kết thúc chữ gần nhất trong src */

  const isIdStart = c => /[A-Za-z_$]/.test(c);
  const isIdPart = c => /[A-Za-z0-9_$]/.test(c);

  /* Có bắt đầu regex tại vị trí i không? Gọi NGAY khi thấy '/' ở chế độ code. */
  const regexAllowed = () => {
    if (prev === '') return true;
    if ('(,=:[!&|?{};+-*%~^<>'.includes(prev)) return true;
    if (prev === ')' || prev === ']') return false;
    if (prev === '"' || prev === "'" || prev === '`') return false;
    if (/[0-9]/.test(prev)) return false;
    /* identifier: keyword thì được, còn lại là phép chia */
    if (isIdPart(prev)) {
      /* prevWord là chữ ĐANG kết thúc ngay tại đây? (lastWordEnd === i-1) */
      return KEYWORDS_BEFORE_REGEX.has(prevWord);
    }
    return true; /* trường hợp khác (đầu file, sau newline…) */
  };

  while (i < n) {
    const c = src[i];
    const c2 = src[i + 1];

    /* ---- chuỗi đơn / kép ---- */
    if (c === "'" || c === '"') {
      const quote = c;
      out += c; i++;
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        if (src[i] === quote) { out += quote; i++; break; }
        if (src[i] === '\n') { /* chuỗi chưa đóng — giữ nguyên, không đoán bừa */ }
        out += src[i]; i++;
      }
      prev = quote; prevWord = ''; lastWordEnd = i - 1;
      continue;
    }

    /* ---- template literal (lồng ${} — trong đó code bình thường) ---- */
    if (c === '`') {
      out += c; i++;
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        if (src[i] === '`') { out += '`'; i++; break; }
        if (src[i] === '$' && src[i + 1] === '{') {
          out += '${'; i += 2;
          /* đọc code tới dấu } khớp — gọi đệ quy kiểu stack */
          let depth = 1;
          while (i < n && depth > 0) {
            const d = src[i];
            if (d === "'" || d === '"') {
              const q = d; out += d; i++;
              while (i < n) {
                if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
                if (src[i] === q) { out += q; i++; break; }
                out += src[i]; i++;
              }
              prev = q; continue;
            }
            if (d === '`') { /* template lồng — gọi lại chính nó bằng cách nhảy: đơn giản hóa — đọc tới ` khớp */ 
              /* xử lý bằng vòng lồng con */
              out += d; i++;
              while (i < n) {
                if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
                if (src[i] === '`') { out += '`'; i++; break; }
                if (src[i] === '$' && src[i + 1] === '{') {
                  /* lồng sâu — đọc cân bằng curly đơn giản có chuỗi */
                  out += '${'; i += 2; let dd = 1;
                  while (i < n && dd > 0) {
                    const e = src[i];
                    if (e === "'" || e === '"') {
                      const q2 = e; out += e; i++;
                      while (i < n) {
                        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
                        if (src[i] === q2) { out += q2; i++; break; }
                        out += src[i]; i++;
                      }
                      continue;
                    }
                    if (e === '{') dd++;
                    else if (e === '}') dd--;
                    if (dd > 0 || e !== '}') { out += e; i++; }
                    else { out += '}'; i++; }
                  }
                  continue;
                }
                out += src[i]; i++;
              }
              continue;
            }
            if (d === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
            if (d === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
            if (d === '{') depth++;
            if (d === '}') depth--;
            if (depth > 0 || d !== '}') { out += d; i++; }
            else { out += '}'; i++; }
          }
          prev = '}'; prevWord = '';
          continue;
        }
        out += src[i]; i++;
      }
      prev = '`'; prevWord = ''; lastWordEnd = i - 1;
      continue;
    }

    /* ---- regex vs phép chia ---- */
    if (c === '/') {
      if (c2 === '/') {
        /* line comment — chỉ là comment nếu regexAllowed() KHÔNG? không:
           // luôn là comment ở chế độ code (phép chia hai lần liên tiếp
           gần như không tồn tại và // sau chuỗi đã bị prev chặn). */
        while (i < n && src[i] !== '\n') { i++; cut++; }
        continue;
      }
      if (c2 === '*') {
        const start = i;
        i += 2;
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
        if (i >= n) { /* comment không đóng — cắt tới cuối như esbuild */ }
        else i += 2;
        cut += i - start;
        continue;
      }
      if (regexAllowed()) {
        /* regex literal: đọc tới / không escape, có class [ ] */
        out += c; i++;
        let inClass = false;
        while (i < n) {
          if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
          if (src[i] === '[') inClass = true;
          else if (src[i] === ']') inClass = false;
          else if (src[i] === '/' && !inClass) { out += '/'; i++; break; }
          else if (src[i] === '\n') { break; } /* regex không newline — dừng (cú pháp sai sẵn) */
          out += src[i]; i++;
        }
        /* flags */
        while (i < n && /[a-z]/.test(src[i])) { out += src[i]; i++; }
        prev = '/'; prevWord = ''; lastWordEnd = i - 1;
        continue;
      }
      /* phép chia */
      out += c; i++; prev = '/'; prevWord = '';
      continue;
    }

    /* ---- identifier / số ---- */
    if (isIdStart(c)) {
      const start = i;
      while (i < n && isIdPart(src[i])) i++;
      const word = src.slice(start, i);
      out += word;
      prev = word[word.length - 1];
      prevWord = word;
      lastWordEnd = i - 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      const start = i;
      while (i < n && /[0-9a-fA-FxXoObBeE._+-]/.test(src[i])) {
        /* tránh nuốt toán tử sau số: 1+2 — chỉ nuốt phần tiếp của số */
        if (/[+-]/.test(src[i]) && !/[eE]/.test(src[i - 1])) break;
        i++;
      }
      out += src.slice(start, i);
      prev = src[i - 1];
      prevWord = '';
      lastWordEnd = i - 1;
      continue;
    }

    /* ---- khoảng trắng & ký tự khác ---- */
    out += c;
    if (!/\s/.test(c)) { prev = c; if (!isIdPart(c)) { prevWord = ''; } }
    i++;
  }

  if (cut > 0) {
    /* Lưới an toàn: mã sau khi cắt phải parse được — nếu stripper làm hỏng
       cú pháp, fail NGAY thay vì trả file vỡ cho build. */
    try {
      transformSync(out, { loader: 'js' });
    } catch (e) {
      throw new Error('strip_js_comments: mã sau khi cắt chú thích không parse được — ' + e.message);
    }
  }
  return { code: out, cut };
}
