# -*- coding: utf-8 -*-
"""Kéo dữ liệu từ Cloudflare KV về repo — chiều ngược của tools/push_to_kv.py.

KV là bản gốc. Repo chỉ giữ ảnh chụp CÔNG KHAI cho Pages, không phải
bản sao khôi phục đầy đủ. Không dùng ADMIN_KEY: lấy đúng dữ liệu mà khách đọc
được, không kéo chương nháp/ẩn/hẹn giờ chưa tới hoặc nội dung khóa.

  python3 tools/pull_from_kv.py                       # kéo registry + mọi bộ
  python3 tools/pull_from_kv.py --dry                 # chỉ xem, không ghi
  python3 tools/pull_from_kv.py --only beside-dragon  # chỉ thêm bộ này;
                                                     # vẫn rà mọi bản sao cũ
  python3 tools/pull_from_kv.py --derived             # sinh sitemap/robots + OG

Chương không còn công khai phải biến mất khỏi bản tĩnh, kể cả khi số chương
giảm. Không dùng bản mirror này để phục hồi dữ liệu riêng hoặc bản nháp.

Khuôn file giữ đúng y hệt hiện trạng repo nên bộ nào không đổi thì không sinh
diff: data/book/<slug>.json = JSON nén 1 dòng, KHÔNG xuống dòng cuối;
data/registry.json = thụt 2 khoảng, có xuống dòng cuối.
"""
import argparse, json, os, re, subprocess, sys, tempfile, urllib.request, urllib.error, uuid
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SLUG_RE = re.compile(r'[a-z0-9][a-z0-9._-]{0,79}')


def mirror_path(base, filename):
    """Ghép đường dẫn trong bản mirror và chặn vượt ra ngoài thư mục đích.
    SLUG_RE đã chặn '/' nhưng lớp này giữ vỏ bọc defense-in-depth nếu ai sửa
    lại validate_slug sau này thành dạng yếu hơn."""
    if not filename or '/' in filename or '\\' in filename:
        sys.exit('Tên tệp mirror không hợp lệ (chứa dấu phân tách đường dẫn): %r — dừng, không ghi gì.' % filename)
    base_r = Path(base).resolve()
    p = (base_r / filename).resolve()
    try:
        p.relative_to(base_r)
    except ValueError:
        sys.exit('Đường dẫn mirror vượt ra ngoài %s — dừng, không ghi gì.' % base_r)
    return p


def list_mirror(books):
    """Liệt kê bản sao tĩnh data/book/*.json mà ta coi là của mình.
    Bỏ qua: symlink (không theo/không xoá qua link), tệp không phải file thường,
    và tên không phải slug hợp lệ — một tệp lạ rơi vào data/book/ (vd .DS_Store.json,
    symlink ai đó tạo tay) KHÔNG được bị coi là "bản cũ" rồi xoá nhầm."""
    out = {}
    books = Path(books)
    if not books.is_dir():
        return out
    for p in books.glob('*.json'):
        if p.is_symlink():
            print('  ⚠ bỏ qua symlink trong thư mục mirror: %s' % p.name)
            continue
        if not p.is_file():
            continue
        if not SLUG_RE.fullmatch(p.stem):
            print('  ⚠ bỏ qua tệp tên không phải slug hợp lệ: %s' % p.name)
            continue
        out[p.stem] = p
    return out


def call(api, path, timeout=120):
    url = api.rstrip('/') + path
    req = urllib.request.Request(url, method='GET')
    req.add_header('User-Agent', 'Mozilla/5.0 (compatible; ssochuz-sync/1.0; +https://github.com/Chaereve/ssochuz)')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        raw_body = ''
        try:
            raw_body = e.read().decode(errors='replace')
            return e.code, json.loads(raw_body)
        except Exception:
            clean_body = re.sub(r'<[^>]+>', ' ', raw_body).strip()
            return e.code, {'error': ' '.join(clean_body.split())[:300] if clean_body else ('HTTP ' + str(e.code))}
    except (urllib.error.URLError, OSError) as e:
        # Không nối được Worker (DNS, TLS, hết giờ, runner bị chặn ra Internet…).
        # Trước đây văng traceback urllib — đọc trong log Actions không biết lỗi gì,
        # dễ nhầm với "khoá sai". Báo 1 dòng rõ ràng rồi dừng, không ghi gì cả.
        sys.exit('Không nối được Worker %s (%s) — kiểm tra window.CZ_API trong cz-config.js, '
                 'Worker đã deploy chưa, và máy chạy script có ra được Internet không.'
                 % (api, getattr(e, 'reason', e)))


def api_from_config():
    """Lấy URL Worker từ cz-config.js (window.CZ_API) khi không truyền --api."""
    try:
        src = open(os.path.join(ROOT, 'cz-config.js'), encoding='utf-8').read()
    except OSError:
        return ''
    m = re.search(r"window\.CZ_API\s*=\s*'([^']*)'", src)
    host = (m.group(1).strip() if m else '')
    if host and not host.startswith(('http://', 'https://')):
        host = 'https://' + host
    return host.rstrip('/')


# --- BỎ DẤU THANH PINYIN MÀ KHÔNG FONT NÀO PHỦ (08/12/2026) -------------------
# Vì sao phải làm Ở ĐÂY: bản sửa tay trong data/book (07/12/2026) bị chính
# workflow này ghi đè ngay lần chạy sau — KV là bản gốc, mỗi đêm bot kéo về và
# trả lại 'ǔ' (U+01D4) / 'ǒ' (U+01D2). Hai ký tự đó KHÔNG có trong bộ vietnamese
# của Literata lẫn Be Vietnam Pro (chỉ bộ latin-ext, 41,7 kB, mới có) ⇒ chữ nhảy
# font ngay giữa từ ở câu pinyin "Dàn yuàn yǔ qíngláng, cháng xiàng shǒu."; và
# tests/t_fonts.js (CAM) đỏ đúng như mong đợi. Bỏ dấu thanh trên nguyên âm đó
# vẫn đọc đúng theo quy ước La-tinh hoá pinyin, giá 0 byte.
# Dạng tổ hợp cũng phải ra nguyên âm gốc: 'u' + U+030C (dấu móc) ⇒ 'u'.
_PINYIN_CAM = {0x01D4: 'u', 0x01D2: 'o'}
_COMBINING_CARON = 0x030C


def strip_uncovered_pinyin(text):
    """Đổi ký tự pinyin ngoài bộ font về nguyên âm gốc — CHỈ trên chuỗi văn bản.

    KHÔNG chuẩn hoá NFC toàn chuỗi: repo đang lưu đúng dạng hiện có, chuẩn hoá
    cả câu sẽ tạo diff ở mọi bộ (và đổi byte của chương không liên quan). Chỉ
    đụng đúng hai ký tự cấm cùng dạng tổ hợp của chúng.
    """
    if not isinstance(text, str) or not text:
        return text
    if not any(ord(c) in _PINYIN_CAM or ord(c) == _COMBINING_CARON for c in text):
        return text
    out = []
    for c in text:
        cp = ord(c)
        if cp in _PINYIN_CAM:
            out.append(_PINYIN_CAM[cp])
        elif cp == _COMBINING_CARON and out and out[-1] in 'uUoO':
            continue                      # bỏ dấu móc, giữ nguyên âm
        else:
            out.append(c)
    return ''.join(out)


def clean_book(book):
    """Chuẩn hoá mọi chuỗi trong một bộ (tên chương + html/nội dung) trước khi ghi.

    Đệ quy cả dict/list vì nội dung chương nằm ở nhiều dạng (html/text/content)
    và bản KV có thể còn trường khác về sau — bỏ sót một trường là ký tự lọt lại.
    """
    if isinstance(book, str):
        return strip_uncovered_pinyin(book)
    if isinstance(book, list):
        return [clean_book(v) for v in book]
    if isinstance(book, dict):
        return {k: clean_book(v) for k, v in book.items()}
    return book


def book_text(book):
    """Khuôn file data/book/<slug>.json: JSON nén 1 dòng, không xuống dòng cuối."""
    return json.dumps(clean_book(book), ensure_ascii=False, separators=(',', ':'))


def registry_text(reg):
    """Khuôn file data/registry.json: thụt 2 khoảng + xuống dòng cuối."""
    return json.dumps(reg, ensure_ascii=False, indent=2) + '\n'


def drop_stale_book(path, dry, why):
    """Xoá bản sao tĩnh không còn được phép công khai (bộ khóa / riêng tư).
    Trả True nếu có file bị (sẽ bị) xoá — đường vòng đọc nội dung bị đóng."""
    if not os.path.lexists(path):
        return False
    if dry:
        print('  (nháp) sẽ xoá %s — %s' % (os.path.basename(path), why))
        return True
    os.remove(path)
    print('  ✗ xoá bản sao cũ %s — %s' % (os.path.basename(path), why))
    return True


def write_if_changed(path, text, dry):
    """Chỉ ghi khi nội dung khác — trả về True nếu file (sẽ) đổi."""
    try:
        with open(path, encoding='utf-8') as f:
            if f.read() == text:
                return False
    except OSError:
        pass                                            # chưa có file → chắc chắn ghi
    if not dry:
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
    return True


def fetch_bytes(api, path, timeout=120):
    """Tải NHỊ PHÂN (ảnh) — theo redirect 302 nên ảnh đang nằm trên Supabase
    Storage cũng tải được y như ảnh còn trong KV."""
    req = urllib.request.Request(api.rstrip('/') + path, method='GET')
    req.add_header('User-Agent', 'Mozilla/5.0 (compatible; ssochuz-sync/1.0)')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(), (r.headers.get('Content-Type') or '')
    except urllib.error.HTTPError as e:
        return e.code, b'', ''
    except (urllib.error.URLError, OSError) as e:
        return 0, b'', str(getattr(e, 'reason', e))


def sniff_ext(data, ctype=''):
    """Đuôi tệp theo magic bytes — không tin Content-Type (vài CDN trả
    application/octet-stream). Trả '' nếu không phải ảnh ta giữ."""
    if data[:3] == b'\xff\xd8\xff':
        return 'jpg'
    if data[:4] == b'\x89PNG':
        return 'png'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'webp'
    if data[:6] in (b'GIF87a', b'GIF89a'):
        return 'gif'
    ct = (ctype or '').lower()
    for k, v in (('jpeg', 'jpg'), ('png', 'png'), ('webp', 'webp'), ('gif', 'gif')):
        if k in ct:
            return v
    return ''


IMG_REF_RE = re.compile(r'/api/img/([A-Za-z0-9_-]{8,64})')


def collect_img_ids(reg, books):
    """Mọi /api/img/<id> mà web thật đang dùng: bìa trong registry (thumb/slide/
    cover) + ảnh trong HTML chương. Sao lưu đúng tập này là đủ — ảnh không ai
    trỏ tới thì không tốn chỗ trong bản sao lưu."""
    ids = []

    def add(u):
        m = IMG_REF_RE.search(str(u or ''))
        if m and m.group(1) not in ids:
            ids.append(m.group(1))

    for n in (reg.get('lib') or []):
        if not n:
            continue
        for f in ('thumb', 'slide', 'cover'):
            add(n.get(f))
    for b in books:
        for c in (b.get('chapters') or []):
            for m in IMG_REF_RE.finditer(str((c or {}).get('html') or '')):
                if m.group(1) not in ids:
                    ids.append(m.group(1))
    return ids


def backup_images(api, ids, out_dir, dry):
    """Tải từng ảnh về máy (mặc định _backup/img/). Có sẵn và ĐÚNG BẰNG byte thì
    bỏ qua — chạy lại mỗi ngày không ghi lại cả kho."""
    if not ids:
        print('ảnh: không thấy /api/img/<id> nào trong registry/HTML chương — không có gì để sao lưu.')
        return 0, 0, 0
    if not dry:
        os.makedirs(out_dir, exist_ok=True)
    n_new = n_same = n_err = 0
    for i, img_id in enumerate(ids, 1):
        st, data, ctype = fetch_bytes(api, '/api/img/' + img_id)
        if st != 200 or not data:
            print('  ✗ %s HTTP %s %s' % (img_id, st, ctype[:60])); n_err += 1; continue
        ext = sniff_ext(data, ctype)
        if not ext:
            print('  ✗ %s không phải JPEG/PNG/WebP/GIF — bỏ qua' % img_id); n_err += 1; continue
        path = os.path.join(out_dir, img_id + '.' + ext)
        try:
            with open(path, 'rb') as f:
                if f.read() == data:
                    n_same += 1; continue
        except OSError:
            pass
        if not dry:
            with open(path, 'wb') as f:
                f.write(data)
        n_new += 1
        print('  ✓ %s.%s  %.1f KB' % (img_id, ext, len(data) / 1024))
        if i % 25 == 0:
            print('  … %d/%d ảnh' % (i, len(ids)))
    print('ảnh: %s%d mới/đổi · %d không đổi · %d lỗi  → %s' %
          ('(NHÁP) ' if dry else '', n_new, n_same, n_err, out_dir))
    return n_new, n_same, n_err


def public_snapshot(api, registry, books, only=None, dry=False):
    # Tham số không phải tracking -> bỏ qua Cache API của Worker. Dùng giá trị
    # riêng mỗi lần chạy để không lấy lại bản cũ từ cache trung gian.
    query = '?mirror=' + uuid.uuid4().hex
    st, reg = call(api, '/api/registry' + query)
    if st != 200 or not isinstance(reg, dict) or not isinstance(reg.get('lib'), list):
        sys.exit('Không đọc được registry công khai (HTTP %s).' % st)
    entries = {}
    for entry in reg['lib']:
        slug = entry.get('slug') if isinstance(entry, dict) else None
        if not isinstance(slug, str) or not SLUG_RE.fullmatch(slug) or slug in entries:
            sys.exit('Registry công khai chứa slug lỗi hoặc trùng — dừng đồng bộ.')
        entries[slug] = entry
    existing = list_mirror(books)
    if only and only not in entries and only not in existing:
        sys.exit('Registry công khai không có slug ' + only + ' — chạy lại không có --only để rà toàn bộ.')
    selected = set(entries) if not only else ({only} | set(existing)) & entries.keys()
    stale = set(existing) - entries.keys()
    n_write = n_remove = 0
    # Kiểm tra mọi phản hồi trước khi sửa mirror; không để một lỗi giữa chừng
    # sinh registry mới cùng các bản book cũ, cũng không giữ cả kho trong RAM.
    with tempfile.TemporaryDirectory(prefix='cz-public-mirror-') as tmp:
        staged = Path(tmp)
        for slug in sorted(selected):
            if entries[slug].get('lock'):
                stale.add(slug)
                continue
            st, book = call(api, '/api/book/' + urllib.request.quote(slug, safe='') + query)
            # Worker có thể chưa xoá entry registry dù book đã bị xoá. Chỉ
            # coi 404 đúng dạng của Worker là xác nhận không còn bản công khai.
            if st == 404 and isinstance(book, dict) and book.get('error') == 'chưa có dữ liệu cho khoá book:' + slug:
                stale.add(slug)
                continue
            if st != 200 or not isinstance(book, dict) or not isinstance(book.get('chapters'), list):
                sys.exit('Không đọc được sách công khai %s (HTTP %s) — chưa ghi gì.' % (slug, st))
            if book.get('locked') or book.get('lock'):
                stale.add(slug)
                continue
            if any(not isinstance(c, dict) or str(c.get('status', '')).strip().lower() in ('draft', 'hidden')
                   for c in book['chapters']):
                sys.exit('Sách công khai %s chứa chương lỗi/không công khai — chưa ghi gì.' % slug)
            for field in ('lock', 'lockUntil'):
                book.pop(field, None)
            mirror_path(staged, slug + '.json').write_text(book_text(book), encoding='utf-8')

        if not dry:
            books.mkdir(parents=True, exist_ok=True)
        for slug in sorted(stale & existing.keys()):
            n_remove += drop_stale_book(existing[slug], dry, 'không còn công khai hoặc đang khóa')
        for src in sorted(staged.iterdir()):
            if write_if_changed(mirror_path(books, src.name), src.read_text(encoding='utf-8'), dry):
                n_write += 1
                print('  ✓ %s' % src.name)
        reg_changed = write_if_changed(registry, registry_text(reg), dry)
    print('%s %d bộ cập nhật · %d bản cũ bị xoá · registry %s' %
          ('NHÁP:' if dry else 'Xong:', n_write, n_remove, 'đổi' if reg_changed else 'không đổi'))
    return reg


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--api', default=api_from_config(), help='URL Worker (mặc định: CZ_API)')
    ap.add_argument('--registry', type=Path, default=Path(ROOT) / 'data/registry.json')
    ap.add_argument('--books', type=Path, default=Path(ROOT) / 'data/book')
    ap.add_argument('--only', help='chỉ thêm 1 slug; vẫn làm mới và rà mọi bản cũ')
    ap.add_argument('--dry', action='store_true', help='chỉ in ra, không ghi file')
    ap.add_argument('--images', action='store_true', help='sao lưu ảnh công khai về máy')
    ap.add_argument('--images-into', default=os.path.join(ROOT, '_backup', 'img'))
    ap.add_argument('--images-only', action='store_true', help='chỉ tải ảnh từ mirror trên đĩa, không sửa mirror')
    ap.add_argument('--derived', action='store_true', help='sinh lại sitemap/robots + OG sau khi đồng bộ')
    a = ap.parse_args()
    if not a.api:
        ap.error('Thiếu --api (và không đọc được window.CZ_API trong cz-config.js)')
    if a.only is not None and not SLUG_RE.fullmatch(a.only):
        ap.error('--only phải là slug hợp lệ (1–80 ký tự a-z, 0-9, dấu chấm/gạch)')
    if a.derived and (a.registry.resolve() != Path(ROOT) / 'data/registry.json' or a.books.resolve() != Path(ROOT) / 'data/book'):
        ap.error('--derived chỉ dùng với đường dẫn mirror mặc định')

    if a.images_only:
        reg = json.loads(a.registry.read_text(encoding='utf-8'))
    else:
        reg = public_snapshot(a.api, a.registry, a.books, a.only, a.dry)
        if a.derived and not a.dry:
            subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'build_sitemap.py')], check=True, cwd=ROOT)
            subprocess.run(['node', os.path.join(ROOT, 'tools', 'build_og.mjs')], check=True, cwd=ROOT)

    if a.images or a.images_only:
        entries = [n for n in reg['lib'] if n and SLUG_RE.fullmatch(str(n.get('slug') or ''))
                   and not n.get('lock') and (not a.only or n['slug'] == a.only)]
        books_for_imgs = []
        for n in entries:
            path = mirror_path(a.books, n['slug'] + '.json')
            try:
                books_for_imgs.append(json.loads(path.read_text(encoding='utf-8')))
            except (OSError, ValueError):
                pass
        ids = collect_img_ids({'lib': entries}, books_for_imgs)
        backup_images(a.api, ids, a.images_into, a.dry)


if __name__ == '__main__':
    main()
