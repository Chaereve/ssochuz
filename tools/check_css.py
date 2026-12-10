#!/usr/bin/env python3
"""Đối chiếu lớp CSS với lớp thật sự dùng trong HTML/JS.

    python3 tools/check_css.py

In ra HAI bảng, mỗi bảng một cặp "tệp CSS ↔ những nơi nạp nó":
  · CSS công khai     cz.css + cz-reader.css  ↔  mọi trang công khai + bundle admin cũ
  · CSS bàn biên tập  admin.css + <style> nội tuyến của admin.html ↔ admin.html + bundle admin
Mỗi bảng gồm:
  · lớp dùng trong HTML/JS mà KHÔNG tệp CSS nào định nghĩa  (dễ gây giao diện vỡ)
  · lớp của CHÍNH bảng đó không còn ai dùng (rác, cân nhắc xoá)
Chỉ mang tính nhắc việc — vài lớp do JS ghép chuỗi nên có thể báo nhầm, và luôn
thoát 0 để không chặn build.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 2026-11-26: trước đây chỉ soi 3 trang (index/truyen/admin) + 4 script và gộp
# chung CSS công khai với CSS admin, nên vừa bỏ sót trang vừa ngập báo nhầm:
# lớp ma như .brand/.mark sống sót nhiều năm vì trang dùng nó (my-space, profile,
# chuyen-the, 404, /boc-bai/, /couple/, /tac-gia/) không nằm trong danh sách,
# còn lớp của admin.css thì bị đếm vào "chưa định nghĩa" của cz.css.
# Nay: liệt kê ĐỦ nơi nạp (đọc bản đã build ở thư mục gốc, cùng chỗ với cz.css),
# tách hai bảng, và mỗi bảng chỉ báo "chưa định nghĩa" khi KHÔNG tệp CSS nào
# của trang đó có luật — nhờ vậy danh sách còn lại là việc thật, không phải nhiễu.
# KHÔNG thêm docs/mockups hay tests/fixtures: chúng tự định nghĩa lớp bằng CSS
# nội tuyến riêng, đưa vào sẽ làm ngập cả hai danh sách.
PUBLIC_PAGES = [
    'index.html', 'truyen.html', 'my-space.html', 'profile.html', 'chuyen-the.html',
    '404.html', 'boc-bai/index.html', 'couple/index.html', 'tac-gia/index.html',
    # 11/12/2026: trang thể loại (mục lục + một thể loại) cũng là trang công khai,
    # nhưng vỏ của nó do build_og sinh ra nên trước đây không nằm trong danh sách
    # ⇒ mọi lớp .genres/.gindex/.gtile/.gh-* bị báo “không ai dùng” (báo nhầm,
    # đúng loại nhiễu làm người ta bỏ qua cả bảng).
    'the-loai/index.html', 'the-loai-thu-muc.html', 'the-loai/lang-man/index.html',
]
PUBLIC_JS = [
    'cz-app.js', 'cz-home.js', 'cz-hero.js', 'cz-story.js', 'cz-space.js',
    'cz-personal.js', 'cz-people.js', 'cz-dice.js', 'cz-auth.js',
    'cz-stickers.js', 'cz-series.js', 'cz-config.js',
    # cz-react.js đã XOÁ khỏi kho ngày 01/12/2026 (khối cảm xúc gỡ từ r89e/r90,
    # không trang nào nạp, tests/t_react.js khoá điều đó) — không còn gì để soi.
    # Trước đó tệp này CỐ Ý không nằm ở đây: đưa vào sẽ báo 14 lớp .rx-*/.pop-* "chưa định
    # nghĩa" trong khi chúng là mã chết của tính năng đã tháo — nhiễu khiến người
    # ta bỏ qua cả bảng. cz-dice.js thì vẫn được /boc-bai/ nạp thật.
]
# cz.css vẫn là stylesheet của bàn biên tập CŨ (tests/fixtures/admin-legacy.html
# nạp /cz.css + /admin.css + /admin.js), nên lớp admin trong cz.css không phải rác.
ADMIN_SRC = ['admin.html', 'admin.js', 'admin-real.js', 'admin-editor.js', 'admin-docx.js']

TABLES = [
    {
        'title': 'CSS CÔNG KHAI · cz.css + cz-reader.css',
        'own': ['cz.css', 'cz-reader.css'],
        'own_inline': [],
        # admin.html định nghĩa phần lớn kiểu bằng <style> nội tuyến (sinh từ
        # mockup/ssochuz-admin-mockup.html) nên phải đọc khối đó, nếu không mọi
        # lớp admin đều bị báo "chưa định nghĩa".
        'inline': ['admin.html'],
        'other': ['admin.css'],
        # mỗi trang công khai còn một khối <style> nội tuyến riêng (index.html,
        # /couple/, /tac-gia/…) định nghĩa lớp của chính nó — không đọc thì .phead
        # hay .pname bị báo "chưa định nghĩa" oan.
        'inline': PUBLIC_PAGES + ['admin.html'],
        # build_og.mjs sinh vỏ trang thể loại (ul.gstat, .gtile in sẵn) nên nó
        # cũng là nơi DÙNG lớp của cz.css — không tính thì .gstat bị báo oan.
        'src': PUBLIC_PAGES + PUBLIC_JS + ADMIN_SRC + ['tools/build_og.mjs', 'tools/the-loai-shell.html'],
    },
    {
        'title': 'CSS BÀN BIÊN TẬP · admin.css + style nội tuyến của admin.html',
        'own': ['admin.css'],
        'own_inline': ['admin.html'],
        'inline': ['admin.html'],
        'other': ['cz.css', 'cz-reader.css'],
        'src': ADMIN_SRC,
    },
]


def css_classes(text):
    out = set()
    text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
    for block in re.findall(r'([^{}]+)\{', text):
        for m in re.finditer(r'\.(-?[_a-zA-Z][\w-]*)', block):
            out.add(m.group(1))
    return out


def used_classes(text, is_html=False):
    # lớp xuất hiện trong CHÚ THÍCH HTML không phải lớp đang dùng: 404.html còn
    # giữ đoạn ghi chú "bản cũ dùng <a class=brand>" mà nếu đếm thì .brand thành
    # một "lớp thiếu định nghĩa" giả.
    if is_html:
        text = re.sub(r'<!--[\s\S]*?-->', ' ', text)
    out = set()
    for m in re.finditer(r'class=\\?["\']([^"\'\\]+)', text):
        for c in m.group(1).split():
            out.add(c)
    # Preact/JSX trong bundle admin: t("div", { class: "card2 row" })
    # 11/12/2026: JS hay GHÉP tên lớp — '<ul class="gstat">' trong chuỗi, hoặc
    # .replace('class="gstat"', ...) — nên chỉ bắt `class="` cũng đã đủ; trước
    # đây chỉ dò class=\" với nháy kép nằm NGOÀI chuỗi nên .gstat (build_og sinh
    # ra) bị báo oan "chưa định nghĩa", trong khi trang thể loại dùng nó thật.
    for m in re.finditer(r'class=\\*?["\']([\w-]+)', text):
        # chỉ nhận tên lớp viết THƯỜNG: HTML dán từ Word trong admin-docx có
        # class="MsoNormal" nằm trong chuỗi, không phải lớp của web.
        if m.group(1)[:1].islower():
            out.add(m.group(1))
    for m in re.finditer(r'class:\s*["\']([^"\']+)', text):
        for c in m.group(1).split():
            out.add(c)
    for m in re.finditer(r"classList\.(?:add|remove|toggle|contains)\(\s*'([\w-]+)'", text):
        out.add(m.group(1))
    for m in re.finditer(r"(?:^|\s)(?:add|remove|toggle)\(\s*'([\w-]+)'", text):
        out.add(m.group(1))
    # §1.39: helper vẽ khung chờ nhận TÊN LỚP làm tham số — CZ.skel(12, 'psk') sinh ra
    # class="skcard psk" mà trong nguồn không chỗ nào viết chữ class=, nên .psk từng bị
    # đếm oan thành "lớp định nghĩa mà không ai dùng".
    for m in re.finditer(r'CZ\.skel\(\s*\d+\s*,\s*["\']([\w-]+)["\']', text):
        out.add(m.group(1))
    return out


def read(path):
    return open(os.path.join(ROOT, path), encoding='utf-8').read()


def inline_css(path):
    return '\n'.join(re.findall(r'<style[^>]*>([\s\S]*?)</style>', read(path), flags=re.I))


def defined(files, inline_files):
    out = set()
    for f in files:
        out |= css_classes(read(f))
    for f in inline_files:
        out |= css_classes(inline_css(f))
    return out


def report(t):
    own = defined(t['own'], t['own_inline'])
    anywhere = own | defined(t['other'], t['inline'])
    used = set()
    for f in t['src']:
        used |= used_classes(read(f), f.endswith('.html'))
    # tên lớp hợp lệ theo CSS: lọc rác bắt được từ chuỗi ghép/regex trong bundle
    # (admin-docx.js có 'class=Mso[^"]*' → mảnh "Mso[^" không phải lớp)
    used = {c for c in used if re.fullmatch(r'-?[_a-zA-Z][\w-]*', c or '')}
    used = {c for c in used if not c.startswith('i-')}
    # JS hay ghép lớp kiểu 'st-' + trạng thái → bỏ những mảnh kết thúc bằng '-'
    used = {c for c in used if not c.endswith('-')}

    missing = sorted(used - anywhere)
    unused = sorted(own - used)

    print('\n%s' % ('=' * 78))
    print('%s  (%d nơi nạp)' % (t['title'], len(t['src'])))
    print('=' * 78)
    print('Lớp dùng trong HTML/JS mà KHÔNG tệp CSS nào định nghĩa (%d):' % len(missing))
    for c in missing:
        print('  ·', c)
    print('\nLớp của bảng này không thấy dùng ở đâu (%d):' % len(unused))
    print('  ' + ', '.join(unused))
    return len(missing), len(unused)


def main():
    res = [report(t) for t in TABLES]
    print('\nTóm tắt: ' + ' · '.join(
        '%s → %d lớp thiếu định nghĩa, %d lớp không ai dùng' % (t['title'].split(' · ')[0], m, u)
        for t, (m, u) in zip(TABLES, res)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
