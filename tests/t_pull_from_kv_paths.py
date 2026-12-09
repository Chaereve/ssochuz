# -*- coding: utf-8 -*-
"""Khoá hợp đồng ĐƯỜNG DẪN của tools/pull_from_kv.py (finding slug path-join, low).

Mirror công khai data/book/*.json là dữ liệu script TỰ SINH, nhưng thư mục đó
vẫn nằm trong repo — ai đó (hoặc công cụ khác) có thể đặt nhầm tệp lạ/symlink
vào đó. Script phải:

  1. slug hợp lệ = [a-z0-9][a-z0-9._-]{0,79} — '..', '/', chữ HOA, khoảng trắng đều loại;
  2. list_mirror() chỉ trả tệp THƯỜNG, đúng khuôn tên slug, và KHÔNG theo symlink
     (symlink lạ trong thư mục mirror không được coi là "bản cũ" rồi bị xoá);
  3. mirror_path() chặn vượt ra ngoài thư mục đích kể cả khi filename lạ
     lọt tới lớp ghép đường dẫn.

Chạy: python3 tests/t_pull_from_kv_paths.py  (hoặc npm test)
"""
import importlib.util
import io
import json
import os
import sys
import contextlib
import tempfile
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('cz_pull_from_kv', os.path.join(ROOT, 'tools', 'pull_from_kv.py'))
pull = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pull)

bad = []
checks = 0


def ok(cond, msg):
    global checks
    checks += 1
    if not cond:
        bad.append(msg)


# 1. SLUG_RE: chặn mọi biến thể thoát thư mục / sai khuôn.
for slug in ('..', '...', '.a', 'a/b', 'a\\b', '/abs', 'UPPER', 'a b', 'éx', '',
             '..%2f', '..json', '-abc', '_abc', '.hidden', 'a' * 81):
    ok(not pull.SLUG_RE.fullmatch(slug), 'slug phải bị loại: %r' % slug)
for slug in ('a', 'bo-khoa', 'pl_1', 'v2.1.3', 'y' * 80, 'cha.com-1', 'n2'):
    ok(bool(pull.SLUG_RE.fullmatch(slug)), 'slug phải được nhận: %r' % slug)

# 2. mirror_path: đường dẫn hợp lệ được trả về; filename thoát thư mục ⇒ dừng tiến trình.
with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp) / 'books'
    p = pull.mirror_path(base, 'good-slug.json')
    ok(str(p).endswith(os.path.join('books', 'good-slug.json')), 'mirror_path hợp lệ phải trả đường dẫn trong books/: %s' % p)
    for fname in ('../evil.json', '..\\evil.json', '/tmp/evil.json', 'a/../../b.json'):
        try:
            pull.mirror_path(base, fname)
            bad.append('mirror_path không chặn: %r' % fname)
        except SystemExit:
            checks += 1
        except ValueError:
            checks += 1

# 3. list_mirror: tệp thường đúng khuôn được giữ; symlink / tên lạ bị bỏ qua.
with tempfile.TemporaryDirectory() as tmp:
    books = Path(tmp) / 'books'
    books.mkdir()
    (books / 'good-book.json').write_text('{}', encoding='utf-8')
    (books / 'good.two-part_ok.json').write_text('{}', encoding='utf-8')
    # tên không phải slug (chữ HOA / khoảng trắng) ⇒ bỏ qua
    (books / 'Bad Name.json').write_text('{}', encoding='utf-8')
    # thư mục con có tên giống slug ⇒ không phải tệp thường, bỏ qua
    (books / 'subdir.json').mkdir()
    # symlink ra ngoài thư mục ⇒ bỏ qua kể cả khi tên hợp lệ
    outside = Path(tmp) / 'outside-secret.json'
    outside.write_text('{}', encoding='utf-8')
    link = books / 'linked.json'
    try:
        link.symlink_to(outside)
        no_symlink_check = False
    except (OSError, NotImplementedError):
        no_symlink_check = True   # Windows không cho tạo symlink
    out = {}
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        out = pull.list_mirror(books)
    ok(set(out) == {'good-book', 'good.two-part_ok'}, 'list_mirror phải giữ đúng tệp thường hợp lệ, nhận: %s' % sorted(out))
    if not no_symlink_check:
        ok('linked' not in out, 'list_mirror KHÔNG được theo symlink')
    ok('bỏ qua' in buf.getvalue(), 'list_mirror phải in cảnh báo khi bỏ qua tệp lạ')

# 4. PINYIN KHÔNG FONT NÀO PHỦ phải bị bỏ dấu NGAY TRONG BƯỚC GHI (08/12/2026).
# Sự cố thật: bản sửa tay data/book (07/12/2026) bị chính workflow đồng bộ ghi
# đè lại ở lần chạy 08/12 — KV là bản gốc nên bot trả 'ǔ' (U+01D4) / 'ǒ' (U+01D2)
# về repo mỗi đêm, và tests/t_fonts.js (CAM) đỏ lại y nguyên. Sửa ở nguồn dữ liệu
# là việc của chủ trang; việc của script là KHÔNG ghi ra tệp ký tự mà không font
# nào trong assets/fonts phủ được.
ok(pull.strip_uncovered_pinyin('Dàn yuàn yǔ qíngláng, cháng xiàng shǒu.')
   == 'Dàn yuàn yu qíngláng, cháng xiàng shou.',
   'strip_uncovered_pinyin phải bỏ dấu thanh trên ǔ/ǒ: %r' % pull.strip_uncovered_pinyin('yǔ shǒu'))
# dạng TỔ HỢP (u + U+030C) cũng phải ra 'u' — nếu chỉ vá dạng dựng sẵn thì một
# bản KV khác dạng là ký tự lọt lại
ok(pull.strip_uncovered_pinyin('yu\u030c shou') == 'yu shou',
   'strip_uncovered_pinyin phải xử lý cả dạng tổ hợp U+030C: %r' % pull.strip_uncovered_pinyin('yu\u030c shou'))
# dấu HUYỀN trên o (U+0300) là tiếng Việt bình thường — không được bỏ
ok(pull.strip_uncovered_pinyin('sho\u0300u') == 'sho\u0300u',
   'strip_uncovered_pinyin chỉ được bỏ dấu MÓC (U+030C), không đụng dấu khác')
# KHÔNG được đụng chữ Việt bình thường (dấu thanh tiếng Việt là U+0300-U+0309 khác)
for s_ in ('Càng Thêm Oán Hận', 'nhà văn mộng mơ', 'Đừng hỏi — ổn cả'):
    ok(pull.strip_uncovered_pinyin(s_) == s_, 'strip_uncovered_pinyin không được đổi chữ Việt: %r' % s_)
ok(pull.strip_uncovered_pinyin('') == '' and pull.strip_uncovered_pinyin(None) is None,
   'strip_uncovered_pinyin phải chịu được rỗng/None')
# book_text() là đường DUY NHẤT ghi data/book ⇒ ký tự cấm không được sống sót
text = pull.book_text({'title': 'Bộ \u01d4', 'chapters': [{'t': 'Ch\u01b0\u01a1ng', 'html': '<p>y\u01d4</p>'}]})
ok('\u01d4' not in text and '\u01d2' not in text,
   'book_text phải bỏ ký tự pinyin cấm ở MỌI trường (kể cả html chương): %r' % text[:120])
book = json.loads(text)
ok(book['title'] == 'Bộ u' and book['chapters'][0]['html'] == '<p>yu</p>',
   'book_text phải giữ nguyên phần còn lại: %r' % book)

print(json.dumps({'pull_from_kv_paths': 'ok' if not bad else 'fail', 'checks': checks, 'errors0': bad},
                 ensure_ascii=False, indent=1))
sys.exit(1 if bad else 0)
