#!/usr/bin/env python3
"""Sinh `sitemap.xml` + `robots.txt` từ data/registry.json + data/book/*.json.

    python3 tools/build_sitemap.py                          # dùng https://ssochuz.pages.dev
    python3 tools/build_sitemap.py --base https://ten-mien-cua-ban
    python3 tools/build_sitemap.py --base https://abc.pages.dev --dry   # chỉ in, không ghi

Gồm trang chủ + các trang danh sách tĩnh (/the-loai/, /tac-gia/, /couple/,
/chuyen-the, /boc-bai/ — §42, để Google index được trang Thể loại) + từng truyện +
từng chương (/truyen/<slug>/chuong-<n>/).
Chạy lại mỗi khi thêm bộ/chương mới (hoặc sau khi đổi tên miền).
"""
import argparse
import json
import os
import sys
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_BASE = 'https://ssochuz.pages.dev'

# Trang tĩnh dành cho người đọc (có <title>, không noindex). (đường dẫn, priority, changefreq)
STATIC_PAGES = [
    ('/the-loai/', '0.7', 'weekly'),     # §42 — danh sách thể loại, Google index được
    ('/tac-gia/', '0.5', 'monthly'),
    ('/couple/', '0.4', 'monthly'),
    ('/chuyen-the', '0.5', 'weekly'),
    ('/boc-bai/', '0.4', 'monthly'),
]


def esc(s):
    return (str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
            .replace('"', '&quot;').replace("'", '&apos;'))


def genre_pages():
    """Mỗi thể loại trong registry là MỘT trang /the-loai/<slug>/ (tools/build_og.mjs
    sinh tệp). Phải đưa vào sitemap: đó là những trang duy nhất của hệ thể loại mà
    Google cần index; bản cũ chỉ có /?genre=<tên> (một tham số của trang chủ) nên
    "thể loại" gần như vô hình với máy tìm.

    Dùng ĐÚNG công thức slug của CZ.slugify (cz-app.js) và slugify trong
    build_og.mjs — lệch một chỗ là sitemap trỏ 404.
    """
    def fold(x):
        s = str(x or '').lower().replace('đ', 'd')
        import unicodedata
        s = unicodedata.normalize('NFD', s)
        return ''.join(c for c in s if unicodedata.category(c) != 'Mn')

    def slug(x):
        s = fold(x)
        out, dash = [], False
        for c in s:
            if ('a' <= c <= 'z') or ('0' <= c <= '9'):
                if dash and out:
                    out.append('-')
                dash = False
                out.append(c)
            else:
                dash = True
        return ''.join(out)

    reg_path = os.path.join(ROOT, 'data', 'registry.json')
    try:
        with open(reg_path, encoding='utf-8') as f:
            lib = json.load(f).get('lib', [])
    except (OSError, ValueError):
        return []
    seen, out = set(), []
    for b in lib:
        g = b.get('genre')
        arr = g if isinstance(g, list) else (str(g).split(',') if g else [])
        for name in arr:
            name = ' '.join(str(name or '').split())
            if not name:
                continue
            sl = slug(name)
            if sl and sl not in seen:
                seen.add(sl)
                out.append(sl)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default=DEFAULT_BASE, help='tên miền gốc, không có dấu / ở cuối')
    ap.add_argument('--dry', action='store_true', help='chỉ in ra màn hình')
    args = ap.parse_args()
    base = args.base.rstrip('/')

    reg_path = os.path.join(ROOT, 'data', 'registry.json')
    with open(reg_path, encoding='utf-8') as f:
        reg = json.load(f)
    lib = reg.get('lib', [])
    today = date.today().isoformat()

    def book_chapters(slug):
        """Đếm số chương đọc được của một bộ (thiếu file thì coi như 0)."""
        try:
            with open(os.path.join(ROOT, 'data', 'book', slug + '.json'), encoding='utf-8') as f:
                return len(json.load(f).get('chapters', []))
        except (OSError, ValueError):
            return 0

    # Trang danh sách tĩnh vẽ từ registry: lastmod theo nội dung (bộ mới nhất), KHÔNG
    # theo hôm nay — nếu dùng hôm nay thì max(lastmod) luôn "tươi" và check_sitemap.mjs
    # không còn phát hiện được nightly sync chết.
    content_day = max([str(b.get('updated') or '') for b in lib] + [''])[:10] or today
    urls = [(base + '/', today, '1.0', 'daily')]
    for path, pri, freq in STATIC_PAGES:
        urls.append((base + path, content_day, pri, freq))
    # 09/12/2026: một URL cho MỖI thể loại (/the-loai/<slug>/) — trang thật, có
    # tiêu đề + danh sách truyện riêng; xem genre_pages() và tools/build_og.mjs.
    for sl in genre_pages():
        urls.append((base + '/the-loai/' + sl + '/', content_day, '0.6', 'weekly'))
    for b in lib:
        slug = b.get('slug')
        if not slug:
            continue
        updated = b.get('updated') or today
        urls.append((base + '/truyen/' + slug + '/', updated, '0.8', 'weekly'))
        # URL từng chương (NV6): /truyen/<slug>/chuong-<n>/ — chương cũ ít đổi
        # nên monthly; dữ liệu không có ngày từng chương nên lấy ngày của truyện.
        for i in range(1, book_chapters(slug) + 1):
            urls.append((base + '/truyen/' + slug + '/chuong-' + str(i) + '/', updated, '0.6', 'monthly'))

    body = ['<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for loc, last, pri, freq in urls:
        body.append('  <url><loc>%s</loc><lastmod>%s</lastmod><changefreq>%s</changefreq><priority>%s</priority></url>'
                    % (esc(loc), esc(last), freq, pri))
    body.append('</urlset>\n')
    xml = '\n'.join(body)
    robots = 'User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: %s/sitemap.xml\n' % base

    if args.dry:
        print(xml)
        print(robots)
        return 0
    with open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8') as f:
        f.write(xml)
    with open(os.path.join(ROOT, 'robots.txt'), 'w', encoding='utf-8') as f:
        f.write(robots)
    print('Đã ghi sitemap.xml (%d đường dẫn) và robots.txt — gốc: %s' % (len(urls), base))
    return 0


if __name__ == '__main__':
    sys.exit(main())
