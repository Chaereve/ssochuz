#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Khôi phục văn án ĐẦY ĐỦ từ chuseoz.blogspot.com — CHỈ ĐỌC blog, tạo file patch.

VÌ SAO CẦN: hồi dựng web, mô tả đầy đủ từng bộ bị cắt còn một đoạn teaser
(57 bộ kết thúc bằng "…", 4 bộ quá ngắn, 5 bộ trống). Văn án gốc vẫn còn
nguyên trên các trang giới thiệu của blog. Tool này:

  1) tải feeds/pages/default (mọi trang tĩnh của blog, kèm HTML gốc),
  2) trích văn án đầy đủ bằng ĐÚNG bộ cắt của tools/sync_blogger.py
     (syn_full_from_page — giữ ranh giới đoạn, dừng ở "DANH SÁCH CHƯƠNG"),
  3) ghép registry ↔ trang blog HAI CHIỀU, không bao giờ tự đoán mù:
       (a) slug trong URL trang  (…/p/<slug>.html)  == slug registry,
       (b) norm_key(tiêu đề trang) == norm_key(tiêu đề registry).
     Cả hai khớp nhưng ra HAI trang khác nhau ⇒ cờ XUNG_DOT  → bỏ, xem tay.
     Chỉ một khớp                                  ⇒ dùng khớp đó (ghi rõ).
     Không khớp                                   ⇒ cờ KHONG_TIM_THAY → bỏ.
  4) đối chiếu hai bên lần nữa (chống ghép nhầm bộ): phần cắt trong registry
     PHẢI là phần đầu của văn án lấy từ blog (sau khi chuẩn hoá khoảng trắng,
     dấu ba chấm cuối, kiểu nháy). Lệch đáng kể ⇒ cờ LECH_VAN_AN → bỏ, xem tay.
  5) in báo cáo chi tiết + ghi patch JSON (đúng khuôn data/patch-syn-fe22-*.json).

TUYỆT ĐỐI KHÔNG ghi KV / không PUT gì ở đây. Việc áp lên KV là của
tools/merge_syn_patch.py qua workflow riêng, CHỈ sau khi con người duyệt
báo cáo này. Log chỉ in slug + số ký tự + phán quyết, KHÔNG in nội dung.

Cách dùng:
  python3 tools/lay_van_an_tu_blog.py                       # tải blog, ghi data/patch-van-an-day-du-<ngày>.json
  python3 tools/lay_van_an_tu_blog.py --pages-file trang.json   # dùng feed đã tải sẵn (thử offline)
  python3 tools/lay_van_an_tu_blog.py --out /tmp/patch.json --report /tmp/bao-cao.md
"""
import argparse, datetime, hashlib, json, os, re, sys, unicodedata, urllib.request, urllib.error

TOOLS = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, TOOLS)
from sync_blogger import syn_full_from_page, syn_teaser, norm_key  # noqa: E402

BLOG = 'https://chuseoz.blogspot.com'
FEED = BLOG + '/feeds/pages/default?alt=json&max-results=150&start-index=%d'
UA = 'Mozilla/5.0 (compatible; ssochuz-van-an-blog/1.0)'
ELLIPSIS_END = ('…', '...', ' …', ' . . .')
MIN_FULL = 40          # văn án trích được dưới mức này coi như không có
TEASER_LEN = 300       # registry bản tốt thường >= mức này


def http_get_json(url, tries=4):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode('utf-8', errors='replace'))
        except Exception as e:  # mạng chập chờn trên runner là chuyện thường
            last = e
    raise SystemExit('Tải feed thất bại (%s): %s' % (url, last))


def fetch_pages(max_pages=1000):
    """Tải TOÀN BỘ trang tĩnh của blog qua feed JSON (có phân trang)."""
    pages, start, total = [], 1, None
    while len(pages) < max_pages:
        doc = http_get_json(FEED % start)
        feed = (doc or {}).get('feed') or {}
        entries = feed.get('entry') or []
        if total is None:
            try:
                total = int((feed.get('openSearch$totalResults') or {}).get('$t') or 0)
            except (TypeError, ValueError):
                total = None
        if not entries:
            break
        for e in entries:
            url = next((l.get('href') for l in e.get('link', [])
                        if l.get('rel') == 'alternate'), '')
            content = e.get('content') or e.get('summary') or {}
            pages.append({'title': re.sub(r'\s+', ' ', (e.get('title') or {}).get('$t') or '').strip(),
                          'url': url,
                          'html': content.get('$t') or '',
                          'updated': (e.get('updated') or {}).get('$t', '')[:10]})
        got = start + len(entries) - 1
        if total is not None and got >= total:
            break
        if len(entries) < 150:
            break
        start += len(entries)
    return pages, total


def page_slug(url):
    u = (url or '').rstrip('/')
    m = re.search(r'/p/([^/]+?)(\.html)?$', u, re.I)
    return m.group(1) if m else None


def canon_text(t):
    """Chuẩn hoá để SO SÁNH hai bên (không dùng để hiển thị): khoảng trắng,
    dấu ba chấm cuối, kiểu nháy, dấu gạch nối mềm."""
    t = unicodedata.normalize('NFC', str(t or ''))
    for a, b in (('‘', "'"), ('’', "'"), ('“', '"'), ('”', '"'), ('–', '-'), ('—', '-'),
                 ('﻿', ''), ('\u00ad', '')):
        t = t.replace(a, b)
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'(\.\s*){2,}$|(…\s*)+$', '', t).strip()
    return t


def prefix_verdict(old_clipped, full_new):
    """Văn án cắt trong registry có phải phần đầu của văn án lấy từ blog không?"""
    o, n = canon_text(old_clipped), canon_text(full_new)
    if not o:
        return True, 'registry trống — không có gì để đối chiếu'
    if n.startswith(o):
        return True, 'prefix khớp 100%% (%d ký tự)' % len(o)
    k = 0
    for a, b in zip(o, n):
        if a == b:
            k += 1
        else:
            break
    ratio = k / max(len(o), 1)
    if k >= 24 and ratio >= 0.85:
        return True, 'prefix gần khớp (%d/%d ký tự, %.0f%%)' % (k, len(o), ratio * 100)
    return False, 'LỆCH: chỉ trùng %d/%d ký tự đầu (%.0f%%)' % (k, len(o), ratio * 100)


def needs_full(lib_entry):
    """Bộ này có đang thiếu văn án đầy đủ không? (lý do để vào patch)"""
    full = (lib_entry.get('synFull') or '').strip()
    syn = (lib_entry.get('syn') or '').strip()
    if not full:
        return True, 'văn án TRỐNG trong registry'
    tail = full.rstrip()
    if tail.endswith('…') or tail.endswith('...'):
        return True, 'bị cắt: kết thúc bằng “…” (%d ký tự)' % len(full)
    if len(full) < TEASER_LEN:
        return True, 'quá ngắn (%d ký tự)' % len(full)
    if syn and full == syn:
        return True, 'synFull chép lại teaser (%d ký tự)' % len(full)
    return False, ''


def main():
    ap = argparse.ArgumentParser(description='Khôi phục văn án đầy đủ từ blog (chỉ đọc, tạo patch).')
    ap.add_argument('--registry', default='data/registry.json')
    ap.add_argument('--pages-file', help='đọc feed đã tải sẵn thay vì tải mạng (để thử)')
    ap.add_argument('--exclude-from', default='data/patch-syn-fe22-2026-12-31.json',
                    help='file patch JSON có sẵn — bỏ qua các slug trong đó (đã áp)')
    ap.add_argument('--out', default=None, help='đường dẫn patch JSON ghi ra')
    ap.add_argument('--report', default=None, help='đường dẫn báo cáo Markdown ghi ra')
    a = ap.parse_args()

    today = datetime.date.today().isoformat()
    out_path = a.out or ('data/patch-van-an-day-du-%s.json' % today)

    with open(a.registry, encoding='utf-8') as f:
        registry = json.load(f)
    lib = registry.get('lib') or []
    print('registry: %s bộ (rev=%s)' % (len(lib), registry.get('rev')))

    excluded = []
    if a.exclude_from and os.path.exists(a.exclude_from):
        with open(a.exclude_from, encoding='utf-8') as f:
            excluded = [u.get('slug') for u in (json.load(f).get('updates') or []) if u.get('slug')]
    excluded = set(excluded)
    print('loại trừ (đã áp trước): %d bộ' % len(excluded))

    if a.pages_file:
        with open(a.pages_file, encoding='utf-8') as f:
            pages = json.load(f)
        total = len(pages)
        print('đọc feed từ file: %s (%d trang)' % (a.pages_file, len(pages)))
    else:
        pages, total = fetch_pages()
        print('blog: tải %d trang%s' % (len(pages), ' (tổng %s)' % total if total else ''))

    by_slug, by_title = {}, {}
    dupes = []
    for p in pages:
        s = page_slug(p['url'])
        if s:
            by_slug.setdefault(s, []).append(p)
        k = norm_key(p['title'])
        if k:
            by_title.setdefault(k, []).append(p)

    updates, rows, flags = [], [], []
    for e in lib:
        slug, title = e.get('slug'), e.get('title') or ''
        rec = {'slug': slug, 'title': title, 'reason': '', 'match': '', 'old': 0,
               'new': 0, 'verdict': '', 'action': '', 'hash': ''}
        need, why = needs_full(e)
        rec['reason'] = why
        if slug in excluded:
            rec['action'] = 'BỎ QUA (đã áp trong patch trước)'
            rows.append(rec)
            continue
        if not need:
            rec['action'] = 'ĐỦ (giữ nguyên)'
            rows.append(rec)
            continue
        old_full = (e.get('synFull') or '').strip()
        rec['old'] = len(old_full)

        slug_hits = by_slug.get(slug) or []
        title_hits = by_title.get(norm_key(title)) or []
        slug_page = slug_hits[0] if len(slug_hits) == 1 else None
        title_page = title_hits[0] if len(title_hits) == 1 else None
        if slug_hits and len(slug_hits) > 1:
            slug_page = None  # nhiều trang cùng slug — không tự chọn
        if title_hits and len(title_hits) > 1:
            title_page = None

        if slug_page is not None and title_page is not None and slug_page is not title_page:
            rec['verdict'] = 'XUNG_DOT: slug trỏ tới %r còn tiêu đề trỏ tới %r' % (
                slug_page['url'], title_page['url'])
            rec['action'] = 'BỎ — cần người xem tay'
            flags.append(rec)
            rows.append(rec)
            continue
        page = slug_page or title_page
        if page is None:
            rec['verdict'] = 'KHONG_TIM_THAY trang giới thiệu tương ứng trên blog'
            rec['action'] = 'BỎ — cần người xem tay'
            flags.append(rec)
            rows.append(rec)
            continue
        rec['match'] = 'slug' if page is slug_page else 'title (%s)' % page['url']

        full = syn_full_from_page(page.get('html') or '')
        if len(full) < MIN_FULL:
            rec['verdict'] = 'TRICH_HONG: chỉ thu được %d ký tự từ %s' % (len(full), page['url'])
            rec['action'] = 'BỎ — cần người xem tay'
            flags.append(rec)
            rows.append(rec)
            continue
        ok, why2 = prefix_verdict(old_full, full)
        rec['new'] = len(full)
        rec['hash'] = hashlib.sha1(full.encode('utf-8')).hexdigest()[:10]
        if not ok:
            rec['verdict'] = 'LECH_VAN_AN: ' + why2 + ' — NGHI GHÉP NHẦM BỘ'
            rec['action'] = 'BỎ — cần người xem tay'
            flags.append(rec)
            rows.append(rec)
            continue
        rec['verdict'] = 'OK: ' + why2
        rec['action'] = 'ĐƯA VÀO PATCH'
        updates.append({'slug': slug, 'syn': syn_teaser(full), 'synFull': full})
        rows.append(rec)

    # ---- patch JSON ------------------------------------------------------
    note = [
        'Khôi phục văn án đầy đủ từ chuseoz.blogspot.com/feeds/pages/default (tạo %s).' % today,
        'Văn án lấy NGUYÊN VĂN trang giới thiệu trên blog (syn_full_from_page, tools/sync_blogger.py) — không sửa chữ.',
        'Ghép 2 chiều: slug URL trang ↔ slug registry, hoặc norm_key(tiêu đề) ↔ norm_key(tiêu đề); xung đột/lệch đầu thì BỎ, không tự chọn.',
        'syn là bản rút gọn cho thẻ/meta (syn_teaser 200 ký tự), synFull là bản đầy đủ giữ ranh giới đoạn (cz-story.js tách theo \\n\\n).',
        'Đã loại trừ %d bộ trong data/patch-syn-fe22-2026-12-31.json (đã áp lên KV). Không đụng slug ngoài registry live.' % len(excluded),
        'CHỈ syn/synFull của đúng các slug trong "updates" — mọi trường khác giữ nguyên (tools/merge_syn_patch.py).',
    ]
    if flags:
        note.append('%d bộ bị loại khỏi patch (xem báo cáo): %s' % (
            len(flags), ', '.join(r['slug'] for r in flags)))
    patch = {'_note': note, 'rev_of_backup': registry.get('rev'), 'updates': updates}
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(json.dumps(patch, ensure_ascii=False, indent=2))
    print('patch -> %s (%d bộ)' % (out_path, len(updates)))

    # ---- báo cáo ----------------------------------------------------------
    lines = ['# Khôi phục văn án từ blog — %s' % today, '',
             'Registry: rev=%s · %d bộ · loại trừ %d bộ (FE22, đã áp)' % (registry.get('rev'), len(lib), len(excluded)), '',
             '| Bộ | Ghép qua | Cũ→Mới | Phán quyết | Hành động |',
             '|---|---|---|---|---|']
    for r in rows:
        lines.append('| %s | %s | %d→%d | %s | %s |' % (
            r['slug'], r['match'] or '—', r['old'], r['new'], r['verdict'] or '—', r['action']))
    lines += ['', 'Đưa vào patch: **%d bộ** · Bị loại (xem tay): **%d bộ**' % (len(updates), len(flags))]
    report = '\n'.join(lines) + '\n'
    if a.report:
        with open(a.report, 'w', encoding='utf-8') as f:
            f.write(report)
    print('\n== TÓM TẮT ==')
    for r in rows:
        print('%-46s %-28s %4d→%-5d %s' % (
            r['slug'], (r['match'] or '—')[:28], r['old'], r['new'],
            r['verdict'] if 'BỎ' in r['action'] or 'xung' in (r['verdict'] or '') else r['action']))
    if flags:
        print('\n!! %d bộ KHÔNG vào patch — cần xem tay:' % len(flags))
        for r in flags:
            print('  - %s: %s' % (r['slug'], r['verdict']))
    return 0


if __name__ == '__main__':
    sys.exit(main())
