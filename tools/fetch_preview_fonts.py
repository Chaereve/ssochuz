#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fetch_preview_fonts.py · tải font cho BẢN XEM TRƯỚC mockup/ssochuz-font-mockup.html

Vì sao có tệp này: mockup so font cần woff2 thật để trình duyệt vẽ thử, nhưng nhét
~700 kB font "chỉ để xem" vào git thì phí — nên `mockup/fonts/` nằm trong .gitignore
và được tải lại bằng script này. Font mà TRANG PHÁT HÀNH thật thì nằm ở
`assets/fonts/` và CÓ trong git (Be Vietnam Pro đang ở đó).

Nguồn: gói `@fontsource/<tên>` trên registry.npmjs.org — đúng bản Google Fonts đã
tách subset sẵn (vietnamese / latin) và nén woff2, giấy phép OFL-1.1. Không gọi
fonts.googleapis.com, khớp việc kho này đã bỏ @import ra host ngoài từ r94.

Chạy:  python3 tools/fetch_preview_fonts.py           # tải + đo phủ dấu
       python3 tools/fetch_preview_fonts.py --check    # chỉ đo, không tải

Cần fontTools + brotli để đọc cmap của woff2 (pip install fonttools brotli). Thiếu
hai gói đó thì vẫn tải font, chỉ bỏ qua bước đo.
"""
import json, os, re, sys, tarfile, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, 'mockup', 'fonts')
REG = 'https://registry.npmjs.org/@fontsource%2F{p}/latest'
TAR = 'https://registry.npmjs.org/@fontsource/{p}/-/{p}-{v}.tgz'

FAMILIES = [('lora', 'Lora'), ('literata', 'Literata'), ('newsreader', 'Newsreader'),
            ('source-serif-4', 'Source Serif 4'), ('fraunces', 'Fraunces'),
            ('inter', 'Inter'), ('lexend', 'Lexend')]
WEIGHTS = [('400', 'normal'), ('600', 'normal'), ('700', 'normal'), ('400', 'italic')]

def vn_codepoints():
    """Dải mã tiếng Việt lấy ĐÚNG từ unicode-range mà src/cz.css khai cho Be Vietnam
    Pro — tức đúng những ký tự trang này thật sự cần, không đoán."""
    cps = []
    for a, b in [(0x0102, 0x0103), (0x0110, 0x0111), (0x0128, 0x0129), (0x0168, 0x0169),
                 (0x01A0, 0x01A1), (0x01AF, 0x01B0), (0x1EA0, 0x1EF9)]:
        cps += list(range(a, b + 1))
    cps.append(0x20AB)   # ₫
    return cps

# Latin-1 bỏ U+00AD (soft hyphen): ký tự điều khiển vô hình, font nào cũng có thể
# không vẽ — đếm nó là thiếu thì Lora/Inter bị báo động oan.
LATIN = list(range(0x20, 0x7F)) + [c for c in range(0xA0, 0x100) if c != 0x00AD]

def fetch(pkg):
    ver = json.load(urllib.request.urlopen(REG.format(p=pkg)))['version']
    tmp = os.path.join(DST, pkg + '.tgz')
    urllib.request.urlretrieve(TAR.format(p=pkg, v=ver), tmp)
    want = re.compile(r'package/files/%s-(vietnamese|latin)-(\d+)-(normal|italic)\.woff2$' % re.escape(pkg))
    n = 0
    with tarfile.open(tmp) as t:
        for m in t.getmembers():
            mo = want.search(m.name)
            if not mo or (mo.group(2), mo.group(3)) not in WEIGHTS:
                continue
            with t.extractfile(m) as src, open(os.path.join(DST, os.path.basename(m.name)), 'wb') as out:
                out.write(src.read())
            n += 1
    os.remove(tmp)
    return ver, n

def cmap(path):
    from fontTools.ttLib import TTFont
    f = TTFont(path, lazy=True)
    s = set()
    for t in f['cmap'].tables:
        s |= set(t.cmap.keys())
    f.close()
    return s

def report():
    VN = vn_codepoints()
    print('font                 | phủ dấu VIỆT | Latin | dung lượng 4 độ đậm (vietnamese+latin)')
    for pkg, fam in FAMILIES + [('be-vietnam-pro', 'Be Vietnam Pro (đang host)')]:
        thu = DST if pkg != 'be-vietnam-pro' else os.path.join(ROOT, 'assets', 'fonts')
        wn = [w for w in WEIGHTS if w[0] != '400' or True]
        kb, thieu, lat = 0.0, set(), True
        co = 0
        for w, st in wn:
            for sub in ('vietnamese', 'latin'):
                p = os.path.join(thu, '%s-%s-%s-%s.woff2' % (pkg, sub, w, st))
                if not os.path.exists(p):
                    continue
                co += 1
                kb += os.path.getsize(p) / 1024
                try:
                    s = cmap(p)
                except ImportError:
                    continue
                if sub == 'vietnamese':
                    thieu |= {c for c in VN if c not in s}
                elif not all(c in s for c in LATIN):
                    lat = False
        if not co:
            print('%-20s | (chưa tải — chạy không có --check)' % fam)
            continue
        try:
            cmap(os.path.join(thu, '%s-vietnamese-400-normal.woff2' % pkg))
            t = 'ĐỦ %d/%d' % (len(VN) - len(thieu), len(VN)) if not thieu else \
                'thiếu %s' % ''.join(chr(c) for c in sorted(thieu))
        except ImportError:
            t = '(cần fontTools)'
        print('%-20s | %-12s | %-5s | %d tệp · %.0f kB' % (fam, t, 'đủ' if lat else 'THIẾU', co, kb))

def main():
    os.makedirs(DST, exist_ok=True)
    if '--check' not in sys.argv:
        for pkg, fam in FAMILIES:
            ver, n = fetch(pkg)
            print('tải %-16s v%-7s → %2d woff2 vào mockup/fonts/' % (fam, ver, n))
    report()

if __name__ == '__main__':
    main()
